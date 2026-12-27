/**
 * Parses SQLite UTC timestamps ("YYYY-MM-DD HH:MM:SS") and ISO-8601 strings safely across all browsers
 * including Safari (which rejects space-separated timestamps with a trailing "Z").
 */
export function parseUtcDate(raw: string | null | undefined): Date | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const normalized = trimmed.includes('T')
    ? /(?:Z|[+-]\d{2}:?\d{2})$/i.test(trimmed)
      ? trimmed
      : `${trimmed}Z`
    : `${trimmed.replace(' ', 'T')}Z`;
  const parsed = new Date(normalized);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function formatUtcDateTime(raw: string | null | undefined, locale = 'ru-RU'): string {
  const parsed = parseUtcDate(raw);
  return parsed ? parsed.toLocaleString(locale) : '—';
}

export function formatUtcDate(raw: string | null | undefined, locale = 'ru-RU'): string {
  const parsed = parseUtcDate(raw);
  return parsed ? parsed.toLocaleDateString(locale) : '—';
}
