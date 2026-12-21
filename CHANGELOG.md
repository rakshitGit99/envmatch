# Changelog

## 0.4.0

- Type checks: add `# type: number` (or `integer`, `boolean`, `url`, `email`) after a value in `.env.example`, and envmatch fails when the value in `.env` has the wrong type. Values are never printed. Unknown types are reported as warnings ([#2](https://github.com/rakshitGit99/envmatch/issues/2))
- `--json` output has new `wrongType` and `unknownTypes` fields
- Library: new `typeHints`, `checkTypes`, `checkValue` and `TYPES` exports; `parseEnv` also returns the inline `comments`
- Fix: `KEY= # comment` is now read as an empty value (like dotenv), not as the comment text

## 0.3.0

- Check several env files at once: repeat `--env` (`-e .env -e .env.test`). Each file gets its own report; the exit code is 1 if any file has missing keys; `--fix` fixes each file; `--json` returns a `files` array (single-file JSON output is unchanged) ([#1](https://github.com/rakshitGit99/envmatch/issues/1))
- GitHub Action: the `env` input accepts several files, one per line

## 0.2.1

- Security: `--json` output no longer includes the text of invalid lines (it could contain a secret); only line numbers are reported
- Added Code of Conduct, security policy and pull request template

## 0.2.0

- New `--fix` (`-f`) option: appends missing keys to the env file using the example's values, or creates the env file if it doesn't exist. Existing values are never changed.
- New GitHub Action (`uses: rakshitGit99/envmatch@v0.2.0`)
- Parser: `\\` inside double-quoted values now reads as a single backslash
- `--json` output includes a `fixed` list
- Added CONTRIBUTING guide and issue templates

## 0.1.0

- First release: compare `.env` with `.env.example` and report missing, extra and empty keys
- `--strict`, `--json` and `--quiet` modes
- Parser supports `export`, quoted and multi-line values, and inline comments
