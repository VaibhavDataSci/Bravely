// Which calendar day a moment falls on for a person. The browser sends its time zone with every request.
// Worked out here and not in SQL: Postgres does not always know the zone names browsers send, such as Asia/Calcutta.
export const ZONE_HEADER = 'x-time-zone';

const formats = new Map();

function formatFor(zone) {
  if (formats.has(zone)) return formats.get(zone);
  const format = new Intl.DateTimeFormat('en-US', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' });
  // Only real, normally spelled names are remembered, so made-up spellings cannot fill the memory.
  if (format.resolvedOptions().timeZone === zone) formats.set(zone, format);
  return format;
}

/** The zone when it is a real one, otherwise null. */
export function validZone(zone) {
  if (typeof zone !== 'string' || !/^[A-Za-z][A-Za-z0-9_+\-/]{1,63}$/.test(zone)) return null;
  try { return formatFor(zone).resolvedOptions().timeZone; } catch { return null; }
}

/** The zone this request was made from, or undefined when the browser did not send a real one. */
export const zoneOf = (request) => validZone(request.headers[ZONE_HEADER]) ?? undefined;

/** The day as YYYY-MM-DD on a clock in `zone`. */
export function dayKey(date, zone = 'UTC') {
  const p = Object.fromEntries(formatFor(zone).formatToParts(new Date(date)).map(({ type, value }) => [type, value]));
  return `${p.year}-${p.month}-${p.day}`;
}

/** Rows grouped by the person's own day, oldest first, as [day, rows] pairs. */
export function byDay(rows, zone) {
  const days = new Map();
  for (const row of rows) {
    const day = dayKey(row.createdAt, zone);
    if (!days.has(day)) days.set(day, []);
    days.get(day).push(row);
  }
  return [...days].sort(([a], [b]) => (a < b ? -1 : 1));
}
