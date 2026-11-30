/** Pure rules of digital reports. */
import crypto from 'node:crypto';

export const MAX_PHOTOS = 40;
export const MAX_PHOTO_BYTES = 30 * 1024 * 1024;

/** Used when the preparer leaves the statement of conformity blank. It claims nothing beyond the listed tests. */
export function defaultStatement(conclusion: string | null): string {
  switch (conclusion) {
    case 'PASS': return 'Based on the results of the tests listed in this report, the sample tested complies with the requirements.';
    case 'FAIL': return 'Based on the results of the tests listed in this report, the sample tested does not comply with one or more requirements.';
    case 'OBSERVATION': return 'See the observations and remarks in this report.';
    case 'NA': return 'No statement of conformity is made.';
    default: return 'Not decided';
  }
}

/** JSON with sorted object keys, so equal data always gives equal text. */
export function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined).sort(([a], [b]) => (a < b ? -1 : 1));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableJson(v)}`).join(',')}}`;
  }
  return JSON.stringify(value ?? null);
}

export const fingerprint = (data: unknown) => crypto.createHash('sha256').update(stableJson(data)).digest('hex');
