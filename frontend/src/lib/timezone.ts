const LOCAL_DATETIME_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/;

function getZonedParts(date: Date, timeZone: string) {
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  const parts = fmt.formatToParts(date);
  const lookup = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? '0');
  return {
    year: lookup('year'),
    month: lookup('month'),
    day: lookup('day'),
    hour: lookup('hour') % 24,
    minute: lookup('minute'),
    second: lookup('second'),
  };
}

/**
 * Converts a `YYYY-MM-DDTHH:mm` string interpreted in `timeZone` into a UTC ISO-8601 timestamp.
 */
export function zonedLocalToUtcIso(localDatetime: string, timeZone: string): string | null {
  const match = LOCAL_DATETIME_RE.exec(localDatetime.trim());
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6] ?? '0');

  const targetUtc = Date.UTC(year, month - 1, day, hour, minute, second, 0);
  if (Number.isNaN(targetUtc)) return null;

  try {
    // Pass 1
    const guess1 = new Date(targetUtc);
    const p1 = getZonedParts(guess1, timeZone);
    const asUtc1 = Date.UTC(p1.year, p1.month - 1, p1.day, p1.hour, p1.minute, p1.second, 0);
    const corrected1 = targetUtc - (asUtc1 - targetUtc);

    // Pass 2 (handles DST transitions accurately)
    const guess2 = new Date(corrected1);
    const p2 = getZonedParts(guess2, timeZone);
    const asUtc2 = Date.UTC(p2.year, p2.month - 1, p2.day, p2.hour, p2.minute, p2.second, 0);
    const finalMs = corrected1 + (targetUtc - asUtc2);

    return new Date(finalMs).toISOString();
  } catch {
    return null;
  }
}

/**
 * Formats a UTC ISO-8601 timestamp into `YYYY-MM-DDTHH:mm` in the specified `timeZone`.
 */
export function utcIsoToZonedLocal(iso: string, timeZone: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  try {
    const p = getZonedParts(date, timeZone);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${p.year}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}`;
  } catch {
    return '';
  }
}

/**
 * Returns `YYYY-MM-DD` for an instant or Date in the specified `timeZone`.
 */
export function zonedDateKey(input: string | Date, timeZone: string): string {
  const date = typeof input === 'string' ? new Date(input) : input;
  if (Number.isNaN(date.getTime())) return '';
  try {
    const p = getZonedParts(date, timeZone);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
  } catch {
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  }
}

/**
 * Returns every `YYYY-MM-DD` day key in `timeZone` spanned by `[startIso, endIso)`.
 */
export function eachZonedDayKeyInRange(startIso: string, endIso: string, timeZone: string): string[] {
  const startMs = new Date(startIso).getTime();
  const endMs = new Date(endIso).getTime();
  if (Number.isNaN(startMs) || Number.isNaN(endMs)) return [];

  const startKey = zonedDateKey(new Date(startMs), timeZone);
  const inclusiveEndMs = endMs > startMs ? endMs - 1 : startMs;
  const endKey = zonedDateKey(new Date(inclusiveEndMs), timeZone);
  if (!startKey || !endKey) return [];

  const keys: string[] = [];
  const [sy, sm, sd] = startKey.split('-').map(Number);
  const [ey, em, ed] = endKey.split('-').map(Number);
  const cursor = new Date(Date.UTC(sy, sm - 1, sd));
  const limit = new Date(Date.UTC(ey, em - 1, ed));

  let guard = 0;
  while (cursor <= limit && guard < 366) {
    const pad = (n: number) => String(n).padStart(2, '0');
    keys.push(`${cursor.getUTCFullYear()}-${pad(cursor.getUTCMonth() + 1)}-${pad(cursor.getUTCDate())}`);
    cursor.setUTCDate(cursor.getUTCDate() + 1);
    guard += 1;
  }
  return keys;
}
