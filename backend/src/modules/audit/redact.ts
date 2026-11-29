const SECRET = /password|token|secret/i;
const SAFE = new Set(['mustChangePassword']);

/** Converts a value to JSON-safe form and removes secrets before it is audited. */
export function redact(value: unknown): any {
  return JSON.parse(
    JSON.stringify(value, (key, v) => {
      if (SECRET.test(key) && !SAFE.has(key)) return undefined;
      return typeof v === 'bigint' ? Number(v) : v;
    }),
  );
}
