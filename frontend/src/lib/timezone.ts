const LOCAL_DATETIME_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/;
const DATE_KEY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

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
 * Returns all valid UTC ISO-8601 timestamps for a `YYYY-MM-DDTHH:mm[:ss]` local datetime in `timeZone`,
 * sorted earliest-first: `[]` for DST gaps, `[iso]` for normal times, `[earlierIso, laterIso]` for DST fall-back repeats.
 */
export function resolveZonedLocalOccurrences(localDatetime: string, timeZone: string): string[] {
  const match = LOCAL_DATETIME_RE.exec(localDatetime.trim());
  if (!match) return [];

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6] ?? '0');

  const targetUtc = Date.UTC(year, month - 1, day, hour, minute, second, 0);
  if (Number.isNaN(targetUtc)) return [];

  const matchesTarget = (ms: number) => {
    const verify = getZonedParts(new Date(ms), timeZone);
    return (
      verify.year === year &&
      verify.month === month &&
      verify.day === day &&
      verify.hour === hour &&
      verify.minute === minute &&
      verify.second === second
    );
  };

  try {
    const found = new Set<number>();
    // Probe offsets across all global UTC offsets [-14h, +14h] to find every valid occurrence (e.g. DST fall-back repeats)
    for (let offsetHours = -14; offsetHours <= 14; offsetHours += 1) {
      const probeMs = targetUtc + offsetHours * 3600_000;
      const guess1 = new Date(probeMs);
      const p1 = getZonedParts(guess1, timeZone);
      const asUtc1 = Date.UTC(p1.year, p1.month - 1, p1.day, p1.hour, p1.minute, p1.second, 0);
      const corrected1 = probeMs - (asUtc1 - targetUtc);

      const guess2 = new Date(corrected1);
      const p2 = getZonedParts(guess2, timeZone);
      const asUtc2 = Date.UTC(p2.year, p2.month - 1, p2.day, p2.hour, p2.minute, p2.second, 0);
      const finalMs = corrected1 + (targetUtc - asUtc2);

      if (matchesTarget(finalMs)) {
        found.add(finalMs);
      }
    }
    return Array.from(found)
      .sort((a, b) => a - b)
      .map((ms) => new Date(ms).toISOString());
  } catch {
    return [];
  }
}

/**
 * Converts a `YYYY-MM-DDTHH:mm[:ss]` string interpreted in `timeZone` into a UTC ISO-8601 timestamp.
 * Returns `null` if the format is invalid, `timeZone` is invalid, or the local time does not exist (e.g. DST spring-forward gap).
 */
export function zonedLocalToUtcIso(
  localDatetime: string,
  timeZone: string,
  occurrence: 'earlier' | 'later' = 'earlier'
): string | null {
  const occurrences = resolveZonedLocalOccurrences(localDatetime, timeZone);
  if (occurrences.length === 0) return null;
  if (occurrence === 'later' && occurrences.length > 1) {
    return occurrences[occurrences.length - 1];
  }
  return occurrences[0];
}

/**
 * Formats a UTC ISO-8601 timestamp into `YYYY-MM-DDTHH:mm` in the specified `timeZone`.
 */
export function utcIsoToZonedLocal(iso: string, timeZone: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  try {
    const p = getZonedParts(date, timeZone);
    return `${p.year}-${pad2(p.month)}-${pad2(p.day)}T${pad2(p.hour)}:${pad2(p.minute)}`;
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
    return `${p.year}-${pad2(p.month)}-${pad2(p.day)}`;
  } catch {
    return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
  }
}

export function parseDateKey(key: string): { year: number; month: number; day: number } {
  const match = DATE_KEY_RE.exec(key.trim());
  if (!match) {
    const now = new Date();
    return { year: now.getUTCFullYear(), month: now.getUTCMonth() + 1, day: now.getUTCDate() };
  }
  return { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) };
}

export function formatDateKey(year: number, month: number, day: number): string {
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

export function addDaysToDateKey(key: string, deltaDays: number): string {
  const { year, month, day } = parseDateKey(key);
  const d = new Date(Date.UTC(year, month - 1, day + deltaDays));
  return formatDateKey(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
}

export function stepMonthDateKey(key: string, deltaMonths: number): string {
  const { year, month } = parseDateKey(key);
  const d = new Date(Date.UTC(year, month - 1 + deltaMonths, 1));
  return formatDateKey(d.getUTCFullYear(), d.getUTCMonth() + 1, 1);
}

export function startOfWeekMondayKey(key: string): string {
  const { year, month, day } = parseDateKey(key);
  const d = new Date(Date.UTC(year, month - 1, day));
  const dow = d.getUTCDay(); // 0=Sun..6=Sat
  const diff = dow === 0 ? -6 : 1 - dow;
  return addDaysToDateKey(key, diff);
}

export function getZonedWeekKeys(anchorKey: string): string[] {
  const monday = startOfWeekMondayKey(anchorKey);
  return Array.from({ length: 7 }, (_, i) => addDaysToDateKey(monday, i));
}

export function getZonedMonthCells(
  anchorKey: string
): { key: string; dayNumber: number; inMonth: boolean }[] {
  const { year, month } = parseDateKey(anchorKey);
  const firstOfMonthKey = formatDateKey(year, month, 1);
  const lastOfMonthDate = new Date(Date.UTC(year, month, 0));
  const lastOfMonthKey = formatDateKey(
    lastOfMonthDate.getUTCFullYear(),
    lastOfMonthDate.getUTCMonth() + 1,
    lastOfMonthDate.getUTCDate()
  );

  const gridStartKey = startOfWeekMondayKey(firstOfMonthKey);
  const lastDow = lastOfMonthDate.getUTCDay(); // 0=Sun..6=Sat
  const trailing = lastDow === 0 ? 0 : 7 - lastDow;
  const gridEndKey = addDaysToDateKey(lastOfMonthKey, trailing);

  const cells: { key: string; dayNumber: number; inMonth: boolean }[] = [];
  let cursorKey = gridStartKey;
  let guard = 0;
  while (cursorKey <= gridEndKey && guard < 42) {
    const parsed = parseDateKey(cursorKey);
    cells.push({
      key: cursorKey,
      dayNumber: parsed.day,
      inMonth: parsed.year === year && parsed.month === month,
    });
    cursorKey = addDaysToDateKey(cursorKey, 1);
    guard += 1;
  }
  return cells;
}

export function getZonedFetchRange(
  anchorKey: string,
  mode: 'MONTH' | 'WEEK' | 'AGENDA',
  timeZone: string
): { from: string; to: string } {
  let startKey: string;
  let endKey: string;
  if (mode === 'WEEK') {
    startKey = startOfWeekMondayKey(anchorKey);
    endKey = addDaysToDateKey(startKey, 6);
  } else if (mode === 'AGENDA') {
    startKey = anchorKey;
    endKey = addDaysToDateKey(startKey, 13);
  } else {
    const cells = getZonedMonthCells(anchorKey);
    startKey = cells[0].key;
    endKey = cells[cells.length - 1].key;
  }

  const fromIso =
    zonedLocalToUtcIso(`${startKey}T00:00:00`, timeZone) ??
    new Date(`${startKey}T00:00:00.000Z`).toISOString();
  const nextDayKey = addDaysToDateKey(endKey, 1);
  const endExclusiveIso =
    zonedLocalToUtcIso(`${nextDayKey}T00:00:00`, timeZone) ??
    new Date(`${nextDayKey}T00:00:00.000Z`).toISOString();
  const toIso = new Date(new Date(endExclusiveIso).getTime() - 1).toISOString();
  return { from: fromIso, to: toIso };
}

export function formatZonedDateKeyLabel(
  key: string,
  timeZone: string,
  options: Intl.DateTimeFormatOptions,
  locale = 'en-US'
): string {
  const iso = zonedLocalToUtcIso(`${key}T12:00:00`, timeZone);
  if (!iso) return key;
  try {
    return new Intl.DateTimeFormat(locale, { ...options, timeZone }).format(new Date(iso));
  } catch {
    return key;
  }
}

export function formatZonedInstantLabel(
  iso: string,
  timeZone: string,
  options: Intl.DateTimeFormatOptions,
  locale = 'en-US'
): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  try {
    return new Intl.DateTimeFormat(locale, { ...options, timeZone }).format(date);
  } catch {
    return iso;
  }
}

/**
 * Formats a free-slot window in `zoneId`, displaying both start and end dates when the interval crosses midnight.
 */
export function formatSlotWindow(startIso: string, endIso: string, zoneId: string): string {
  const tz = zoneId || 'Asia/Colombo';
  try {
    const startDate = new Date(startIso);
    const endDate = new Date(endIso);
    const dateFmt = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      weekday: 'short',
      month: 'short',
      day: 'numeric',
    });
    const timeFmt = new Intl.DateTimeFormat('en-GB', {
      timeZone: tz,
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    });
    const startKey = zonedDateKey(startDate, tz);
    const endKey = zonedDateKey(endDate, tz);
    if (startKey && endKey && startKey !== endKey) {
      return `${dateFmt.format(startDate)}, ${timeFmt.format(startDate)} – ${dateFmt.format(endDate)}, ${timeFmt.format(endDate)}`;
    }
    return `${dateFmt.format(startDate)} • ${timeFmt.format(startDate)} – ${timeFmt.format(endDate)}`;
  } catch {
    return `${new Date(startIso).toLocaleString()} – ${new Date(endIso).toLocaleString()}`;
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
  const { year: sy, month: sm, day: sd } = parseDateKey(startKey);
  const { year: ey, month: em, day: ed } = parseDateKey(endKey);
  const cursor = new Date(Date.UTC(sy, sm - 1, sd));
  const limit = new Date(Date.UTC(ey, em - 1, ed));

  let guard = 0;
  while (cursor <= limit && guard < 366) {
    keys.push(formatDateKey(cursor.getUTCFullYear(), cursor.getUTCMonth() + 1, cursor.getUTCDate()));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
    guard += 1;
  }
  return keys;
}
