// Optional type checks, driven by hints in the example file:
//
//   PORT=3000                  # type: number
//   DEBUG=false                # type: boolean
//   API_URL=https://example.com  # type: url
//
// Only keys with a hint are checked, so files without hints behave as before.

const CHECKS = {
  number: (v) => /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(v),
  integer: (v) => /^[+-]?\d+$/.test(v),
  boolean: (v) => /^(true|false|1|0|yes|no|on|off)$/i.test(v),
  url: (v) => {
    if (!/^[A-Za-z][A-Za-z0-9+.-]*:\/\/\S/.test(v)) return false;
    try {
      new URL(v);
      return true;
    } catch {
      return false;
    }
  },
  email: (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v),
};

export const TYPES = Object.keys(CHECKS);

const HINT_RE = /(?:^|[\s,;(])type:\s*([A-Za-z]+)/;

// Does `value` match `type`? (`type` must be one of TYPES.)
export function checkValue(type, value) {
  return CHECKS[type](value.trim());
}

// Read type hints from a parsed example file's comments.
// Returns { hints: Map key -> type, unknown: [{ key, type, line }] }.
export function typeHints(comments) {
  const hints = new Map();
  const unknown = [];
  for (const [key, { text, line }] of comments) {
    const m = HINT_RE.exec(text);
    if (!m) continue;
    const type = m[1].toLowerCase();
    if (Object.hasOwn(CHECKS, type)) hints.set(key, type);
    else unknown.push({ key, type: m[1], line });
  }
  return { hints, unknown };
}

// Keys in `vars` whose non-empty value doesn't match its hinted type.
// Empty values are left to the "empty" check. Values are never returned,
// because they may be secrets.
export function checkTypes(vars, hints) {
  const wrong = [];
  for (const [key, type] of hints) {
    if (!vars.has(key)) continue;
    const value = vars.get(key);
    if (value.trim() === '') continue;
    if (!checkValue(type, value)) wrong.push({ key, expected: type });
  }
  return wrong;
}
