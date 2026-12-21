import { readFileSync, existsSync, writeFileSync, appendFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { parseEnv } from './parse.js';
import { compareEnv } from './compare.js';
import { formatValue } from './format.js';
import { typeHints, checkTypes, TYPES } from './types.js';

const HELP = `envmatch - check that your .env matches .env.example

Usage:
  envmatch [options]

Options:
  -e, --env <file>       env file to check (default: .env); repeat the
                         option to check several files: -e .env -e .env.test
  -x, --example <file>   example file to check against (default: .env.example)
  -s, --strict           also fail on extra keys and empty values
  -f, --fix              add missing keys to the env file(s), using the
                         example's values (creates a file if needed)
  -j, --json             print the result as JSON
  -q, --quiet            print nothing, only set the exit code
  -h, --help             show this help
  -v, --version          show the version

Type hints:
  Add "# type: <type>" after a value in the example file to check it:
    PORT=3000  # type: number
  Types: ${TYPES.join(', ')}. Values with the wrong type fail the check.

Exit codes:
  0  everything matches
  1  keys are missing or have the wrong type in any file
     (or, with --strict, extra or empty keys found)
  2  usage error or a file could not be read
`;

class CliError extends Error {}

function readEnvFile(path) {
  try {
    return parseEnv(readFileSync(path, 'utf8'));
  } catch (err) {
    throw new CliError(`cannot read ${path}: ${err.message}`);
  }
}

// Append the missing keys to an env file (or create it) and return the keys added.
function fixFile(path, exists, missing, example, examplePath) {
  const lines = missing.map((k) => `${k}=${formatValue(example.get(k))}`);
  try {
    if (exists) {
      const current = readFileSync(path, 'utf8');
      const sep = current === '' ? '' : current.endsWith('\n') ? '\n' : '\n\n';
      appendFileSync(path, `${sep}# Added by envmatch from ${examplePath}\n${lines.join('\n')}\n`);
    } else {
      writeFileSync(
        path,
        `# Created by envmatch from ${examplePath}\n${lines.join('\n')}${lines.length ? '\n' : ''}`,
      );
    }
  } catch (err) {
    throw new CliError(`cannot write ${path}: ${err.message}`);
  }
}

function checkFile(path, example, hints, args) {
  const exists = existsSync(path);
  if (!exists && !args.fix) throw new CliError(`cannot find ${path}`);

  const parsed = exists ? readEnvFile(path) : { vars: new Map(), invalid: [] };
  let result = compareEnv(parsed.vars, example.vars);
  let fixed = [];

  if (args.fix && (result.missing.length > 0 || !exists)) {
    fixFile(path, exists, result.missing, example.vars, args.example);
    for (const k of result.missing) parsed.vars.set(k, example.vars.get(k));
    fixed = result.missing;
    result = compareEnv(parsed.vars, example.vars);
  }

  const wrongType = checkTypes(parsed.vars, hints);
  const failed =
    result.missing.length > 0 ||
    wrongType.length > 0 ||
    (args.strict && (result.extra.length > 0 || result.empty.length > 0));

  return {
    env: path,
    created: !exists,
    ok: !failed,
    ...result,
    wrongType,
    fixed,
    invalid: parsed.invalid,
  };
}

// Line numbers only: an invalid line may still contain a secret.
const safeInvalid = (invalid) => invalid.map(({ line }) => ({ line }));

export function run(argv, { stdout = process.stdout, stderr = process.stderr, version = '0.0.0' } = {}) {
  let args;
  try {
    ({ values: args } = parseArgs({
      args: argv,
      options: {
        env: { type: 'string', short: 'e', multiple: true, default: ['.env'] },
        example: { type: 'string', short: 'x', default: '.env.example' },
        strict: { type: 'boolean', short: 's', default: false },
        fix: { type: 'boolean', short: 'f', default: false },
        json: { type: 'boolean', short: 'j', default: false },
        quiet: { type: 'boolean', short: 'q', default: false },
        help: { type: 'boolean', short: 'h', default: false },
        version: { type: 'boolean', short: 'v', default: false },
      },
      strict: true,
    }));
  } catch (err) {
    stderr.write(`envmatch: ${err.message}\n\n${HELP}`);
    return 2;
  }

  if (args.help) {
    stdout.write(HELP);
    return 0;
  }
  if (args.version) {
    stdout.write(`${version}\n`);
    return 0;
  }

  const envPaths = [...new Set(args.env)];
  let example;
  let types;
  const results = [];
  try {
    if (!existsSync(args.example)) throw new CliError(`cannot find ${args.example}`);
    example = readEnvFile(args.example);
    types = typeHints(example.comments);
    // Check every file exists first, so a typo fails before anything is written.
    if (!args.fix) {
      for (const p of envPaths) if (!existsSync(p)) throw new CliError(`cannot find ${p}`);
    }
    for (const p of envPaths) results.push(checkFile(p, example, types.hints, args));
  } catch (err) {
    if (!(err instanceof CliError)) throw err;
    stderr.write(`envmatch: ${err.message}\n`);
    return 2;
  }

  const allOk = results.every((r) => r.ok);
  const code = allOk ? 0 : 1;

  if (args.quiet) return code;

  if (args.json) {
    const fileJson = (r) => ({
      env: r.env,
      ok: r.ok,
      missing: r.missing,
      extra: r.extra,
      empty: r.empty,
      wrongType: r.wrongType,
      fixed: r.fixed,
    });
    const out =
      results.length === 1
        ? // Same shape as earlier versions when checking one file.
          {
            ok: allOk,
            env: results[0].env,
            example: args.example,
            missing: results[0].missing,
            extra: results[0].extra,
            empty: results[0].empty,
            wrongType: results[0].wrongType,
            fixed: results[0].fixed,
            invalid: { env: safeInvalid(results[0].invalid), example: safeInvalid(example.invalid) },
            unknownTypes: types.unknown,
          }
        : {
            ok: allOk,
            example: args.example,
            files: results.map((r) => ({ ...fileJson(r), invalid: safeInvalid(r.invalid) })),
            invalid: { example: safeInvalid(example.invalid) },
            unknownTypes: types.unknown,
          };
    stdout.write(JSON.stringify(out, null, 2) + '\n');
    return code;
  }

  const useColor = stdout.isTTY && !process.env.NO_COLOR;
  const c = (n, s) => (useColor ? `\x1b[${n}m${s}\x1b[0m` : s);
  const red = (s) => c(31, s);
  const yellow = (s) => c(33, s);
  const green = (s) => c(32, s);
  const dim = (s) => c(2, s);

  const blocks = results.map((r) => {
    const lines = [];
    const section = (title, keys, color) => {
      if (keys.length === 0) return;
      lines.push(color(`${title} (${keys.length}):`));
      for (const k of keys) lines.push(`  - ${k}`);
    };

    if (r.created) lines.push(green(`Created ${r.env} from ${args.example}`));
    section(`Added to ${r.env}`, r.fixed, green);
    if (r.fixed.length > 0) {
      lines.push(dim(`  Values were copied from ${args.example}: replace any placeholders.`));
    }
    section(`Missing in ${r.env}`, r.missing, red);
    section(`Not in ${args.example}`, r.extra, args.strict ? red : yellow);
    section(`Empty in ${r.env}`, r.empty, args.strict ? red : yellow);
    // The value itself is never printed: it may be a secret.
    section(
      `Wrong type in ${r.env}`,
      r.wrongType.map(({ key, expected }) => `${key} (expected ${expected})`),
      red,
    );
    for (const { line } of r.invalid) {
      lines.push(yellow(`Warning: ${r.env}:${line} is not a valid KEY=value line`));
    }
    if (r.ok) {
      lines.push(green(`✓ ${r.env} matches ${args.example}`) + dim(` (${example.vars.size} keys)`));
    }
    return lines.join('\n');
  });

  const tail = [
    ...example.invalid.map(({ line }) =>
      yellow(`Warning: ${args.example}:${line} is not a valid KEY=value line`),
    ),
    ...types.unknown.map(({ line, type }) =>
      yellow(`Warning: ${args.example}:${line} has unknown type "${type}" (known: ${TYPES.join(', ')})`),
    ),
  ];

  stdout.write([blocks.join('\n\n'), ...tail].join('\n') + '\n');
  return code;
}
