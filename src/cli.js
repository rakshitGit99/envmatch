import { readFileSync, existsSync, writeFileSync, appendFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { parseEnv } from './parse.js';
import { compareEnv } from './compare.js';
import { formatValue } from './format.js';
import { suggestKeys } from './suggest.js';

const HELP = `envmatch - check that your .env matches .env.example

Usage:
  envmatch [options]

Options:
  -e, --env <file>       env file to check            (default: .env)
  -x, --example <file>   example file to check against (default: .env.example)
  -s, --strict           also fail on extra keys and empty values
  -f, --fix              add missing keys to the env file, using the
                         example's values (creates the env file if needed)
  -j, --json           print the result as JSON
  -q, --quiet            print nothing, only set the exit code
  -h, --help             show this help
  -v, --version          show the version

Exit codes:
  0  everything matches
  1  keys are missing (or, with --strict, extra or empty keys found)
  2  usage error or a file could not be read
`;

export function run(argv, { stdout = process.stdout, stderr = process.stderr, version = '0.0.0' } = {}) {
  let args;
  try {
    ({ values: args } = parseArgs({
      args: argv,
      options: {
        env: { type: 'string', short: 'e', default: '.env' },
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

  const files = {};
  const envExists = existsSync(args.env);
  for (const [label, path] of [['env', args.env], ['example', args.example]]) {
    if (label === 'env' && !envExists && args.fix) {
      // --fix on a fresh checkout: start from an empty env file.
      files.env = { vars: new Map(), invalid: [] };
      continue;
    }
    if (!existsSync(path)) {
      stderr.write(`envmatch: cannot find ${path}\n`);
      return 2;
    }
    try {
      files[label] = parseEnv(readFileSync(path, 'utf8'));
    } catch (err) {
      stderr.write(`envmatch: cannot read ${path}: ${err.message}\n`);
      return 2;
    }
  }

  let result = compareEnv(files.env.vars, files.example.vars);

  let fixed = [];
  if (args.fix && (result.missing.length > 0 || !envExists)) {
    const lines = result.missing.map(
      (k) => `${k}=${formatValue(files.example.vars.get(k))}`,
    );
    try {
      if (envExists) {
        const current = readFileSync(args.env, 'utf8');
        const sep = current === '' ? '' : current.endsWith('\n') ? '\n' : '\n\n';
        appendFileSync(
          args.env,
          `${sep}# Added by envmatch from ${args.example}\n${lines.join('\n')}\n`,
        );
      } else {
        writeFileSync(
          args.env,
          `# Created by envmatch from ${args.example}\n${lines.join('\n')}${lines.length ? '\n' : ''}`,
        );
      }
    } catch (err) {
      stderr.write(`envmatch: cannot write ${args.env}: ${err.message}\n`);
      return 2;
    }
    for (const k of result.missing) files.env.vars.set(k, files.example.vars.get(k));
    fixed = result.missing;
    result = compareEnv(files.env.vars, files.example.vars);
  }
  const failed =
    result.missing.length > 0 ||
    (args.strict && (result.extra.length > 0 || result.empty.length > 0));
  const code = failed ? 1 : 0;

  if (args.quiet) return code;

  const suggestions = suggestKeys(result.missing, result.extra);

  if (args.json) {
    stdout.write(
      JSON.stringify(
        {
          ok: !failed,
          env: args.env,
          example: args.example,
          ...result,
          fixed,
          suggestions,
          // Line numbers only: an invalid line may still contain a secret.
          invalid: {
            env: files.env.invalid.map(({ line }) => ({ line })),
            example: files.example.invalid.map(({ line }) => ({ line })),
          },
        },
        null,
        2,
      ) + '\n',
    );
    return code;
  }

  const useColor = stdout.isTTY && !process.env.NO_COLOR;
  const c = (code, s) => (useColor ? `\x1b[${code}m${s}\x1b[0m` : s);
  const red = (s) => c(31, s);
  const yellow = (s) => c(33, s);
  const green = (s) => c(32, s);
  const dim = (s) => c(2, s);

  const lines = [];
  const section = (title, keys, color, hintFor) => {
    if (keys.length === 0) return;
    lines.push(color(`${title} (${keys.length}):`));
    for (const k of keys) {
      const hint = hintFor?.(k);
      lines.push(hint ? `  - ${k}   ${dim(`(did you mean ${hint}?)`)}` : `  - ${k}`);
    }
  };

  if (args.fix && !envExists) lines.push(green(`Created ${args.env} from ${args.example}`));
  section(`Added to ${args.env}`, fixed, green);
  if (fixed.length > 0) {
    lines.push(dim(`  Values were copied from ${args.example}: replace any placeholders.`));
  }
  section(`Missing in ${args.env}`, result.missing, red, (k) => suggestions[k]);
  section(`Not in ${args.example}`, result.extra, args.strict ? red : yellow);
  section(`Empty in ${args.env}`, result.empty, args.strict ? red : yellow);

  for (const [label, path] of [['env', args.env], ['example', args.example]]) {
    for (const { line } of files[label].invalid) {
      lines.push(yellow(`Warning: ${path}:${line} is not a valid KEY=value line`));
    }
  }

  if (!failed) {
    const total = files.example.vars.size;
    lines.push(green(`✓ ${args.env} matches ${args.example}`) + dim(` (${total} keys)`));
  }

  stdout.write(lines.join('\n') + '\n');
  return code;
}
