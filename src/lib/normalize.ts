export function normalizeLocationName(name: string): string {
  const cleaned = name
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '');
  return cleaned || name.trim().toLowerCase();
}

export function normalizeItemPart(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

export function parseSerialsOrMacs(input?: string | string[]): string[] {
  if (!input) return [];
  const rawList = Array.isArray(input) ? input : input.split(/[\n,;]+/);
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of rawList) {
    const val = raw.trim();
    if (val && !seen.has(val)) {
      seen.add(val);
      result.push(val);
    }
  }
  return result;
}

export function sanitizeCsvCell(value: unknown): string {
  const str = value == null ? '' : String(value);
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}
