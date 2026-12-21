# envmatch

[![CI](https://github.com/rakshitGit99/envmatch/actions/workflows/ci.yml/badge.svg)](https://github.com/rakshitGit99/envmatch/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/@rakshitgit99/envmatch.svg)](https://www.npmjs.com/package/@rakshitgit99/envmatch)
[![license](https://img.shields.io/github/license/rakshitGit99/envmatch.svg)](LICENSE)

**Check that your `.env` matches `.env.example`.** Catch missing, extra and empty environment variables before they break your app: on your machine, in a git hook, or in CI.

- Zero dependencies
- Understands real dotenv syntax: `export`, quotes, inline comments, multi-line values
- `--fix` adds missing keys for you, or creates `.env` on a fresh checkout
- Optional type checks (`# type: number`, `url`, `boolean`, …) catch `PORT=abc` typos
- Checks several env files at once
- Clear exit codes for scripts and CI, plus a ready-made GitHub Action
- JSON output for tooling

```console
$ npx @rakshitgit99/envmatch
Missing in .env (2):
  - STRIPE_SECRET_KEY
  - REDIS_URL
Not in .env.example (1):
  - OLD_API_TOKEN
```

## Why

Someone adds `REDIS_URL` to `.env.example` and the app needs it. Your teammate pulls, runs the app, and gets a confusing crash 20 minutes later. `envmatch` tells them right away which variables are missing.

## Install

Run it without installing:

```bash
npx @rakshitgit99/envmatch
```

Or add it to your project as a dev dependency:

```bash
npm install --save-dev @rakshitgit99/envmatch
```

Then run `npx envmatch` inside that project (the command is just `envmatch`).

Requires Node.js 18.11 or newer.

## Usage

```bash
envmatch                              # compare .env with .env.example
envmatch -e .env.local                # check a different env file
envmatch -e .env -e .env.test         # check several env files at once
envmatch -x config/.env.template      # use a different example file
envmatch --strict                     # also fail on extra and empty keys
envmatch --fix                        # add missing keys to .env (or create it)
envmatch --json                       # machine-readable output
```

| Option | Short | Description | Default |
|---|---|---|---|
| `--env <file>` | `-e` | env file to check; repeat to check several files | `.env` |
| `--example <file>` | `-x` | example file to check against | `.env.example` |
| `--strict` | `-s` | also fail on extra keys and empty values | off |
| `--fix` | `-f` | add missing keys to the env file using the example's values; creates the file if needed | off |
| `--json` | `-j` | print the result as JSON | off |
| `--quiet` | `-q` | print nothing, only set the exit code | off |
| `--help` | `-h` | show help | |
| `--version` | `-v` | show version | |

### What it checks

| Check | Meaning | Fails by default? |
|---|---|---|
| **Missing** | key is in `.env.example` but not in `.env` | yes |
| **Extra** | key is in `.env` but not in `.env.example` | only with `--strict` |
| **Empty** | key is empty in `.env` but has a value in `.env.example` | only with `--strict` |
| **Wrong type** | value doesn't match a `# type:` hint in `.env.example` | yes |

Lines that aren't valid `KEY=value` assignments are reported as warnings, with their line numbers.

### Exit codes

| Code | Meaning |
|---|---|
| `0` | everything matches |
| `1` | keys are missing or have the wrong type in any file (or, with `--strict`, extra or empty keys were found) |
| `2` | usage error, or a file could not be found or read |

### Checking value types

Add a type hint as a comment after a value in `.env.example`:

```bash
PORT=3000                     # type: number
DEBUG=false                   # type: boolean
API_URL=https://example.com   # type: url
ADMIN_EMAIL=admin@example.com # type: email
WORKERS=4                     # how many workers, type: integer
```

```console
$ npx @rakshitgit99/envmatch
Wrong type in .env (2):
  - PORT (expected number)
  - DEBUG (expected boolean)
```

| Type | Accepts |
|---|---|
| `number` | `3000`, `-1`, `3.14`, `1e3` |
| `integer` | `42`, `-7` |
| `boolean` | `true`/`false`, `1`/`0`, `yes`/`no`, `on`/`off` (any case) |
| `url` | anything with a scheme, like `https://…`, `postgres://…`, `redis://…` |
| `email` | `name@domain.tld` |

Only keys with a hint are checked, so existing files keep working. Empty values are left to the **Empty** check. envmatch never prints the value itself, because it may be a secret. An unknown type (like `# type: colour`) is reported as a warning.

### Checking several env files

```console
$ npx @rakshitgit99/envmatch -e .env -e .env.test
✓ .env matches .env.example (3 keys)

Missing in .env.test (1):
  - API_KEY
```

Each file gets its own report, and the exit code is `1` if any file has missing keys. `--fix` fixes every file. With `--json`, the output has a `files` array with one result per file (with a single file, the JSON shape is the same as before).

### Fixing a stale `.env`

```console
$ npx @rakshitgit99/envmatch --fix
Added to .env (2):
  - STRIPE_SECRET_KEY
  - REDIS_URL
  Values were copied from .env.example: replace any placeholders.
✓ .env matches .env.example (6 keys)
```

`--fix` only **appends** missing keys (under a `# Added by envmatch` comment). It never changes or removes the values you already have. On a fresh clone with no `.env`, it creates one from `.env.example`.

## GitHub Action

```yaml
- uses: actions/checkout@v4
- uses: rakshitGit99/envmatch@v0.4.0
  with:
    env: .env.ci            # default: .env (several files: one per line)
    example: .env.example   # default: .env.example
    strict: 'true'          # default: 'false'
```

The step fails if any key is missing (or, with `strict`, if there are extra or empty keys). It uses the Node.js that GitHub runners already have.

## Recipes

**Check before starting your app** (`package.json`):

```json
{
  "scripts": {
    "predev": "envmatch",
    "dev": "node server.js"
  }
}
```

**Make sure `.env.example` lists every variable your CI uses** (GitHub Actions):

```yaml
- run: printenv | grep -E '^(DATABASE_URL|REDIS_URL|API_KEY)=' > .env.ci
- run: npx @rakshitgit99/envmatch -e .env.ci --strict
```

**Git hook** (with husky or similar):

```bash
npx envmatch --quiet || echo "Your .env is out of date with .env.example"
```

## Use it as a library

```js
import { readFileSync } from 'node:fs';
import { parseEnv, compareEnv, typeHints, checkTypes } from '@rakshitgit99/envmatch';

const env = parseEnv(readFileSync('.env', 'utf8')).vars;
const example = parseEnv(readFileSync('.env.example', 'utf8'));

const { missing, extra, empty } = compareEnv(env, example.vars);

const { hints } = typeHints(example.comments);
const wrongType = checkTypes(env, hints); // [{ key, expected }]
```

## Contributing

Issues and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md). To run the tests:

```bash
npm test
```

## License

[MIT](LICENSE)
