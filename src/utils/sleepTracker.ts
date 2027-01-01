import { SleepEntry, SleepLogState } from '../types';
import { addDaysIso, getTodayLocalIso, parseIsoParts } from './habitTracker';

export const DEFAULT_SLEEP_TARGET_MINUTES = 480; // 8 ore
export const MIN_AUTO_SLEEP_MINUTES = 180; // 3 ore minimo per rilevare automaticamente un sonno notturno
export const MAX_AUTO_SLEEP_MINUTES = 16 * 60; // 16 ore massimo plausibile
export const MAX_SLEEP_ENTRIES = 1500;

export function formatDurationHm(totalMinutes: number): string {
  const safe = Math.max(0, Math.round(totalMinutes));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${String(m).padStart(2, '0')}m`;
}

export function formatClockFromMs(epochMs: number): string {
  const d = new Date(epochMs);
  if (Number.isNaN(d.getTime())) return '--:--';
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function formatClockFromMinutesOfDay(minutesOfDay: number): string {
  const normalized = ((Math.round(minutesOfDay) % 1440) + 1440) % 1440;
  const h = Math.floor(normalized / 60);
  const m = normalized % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function getLocalDateIsoFromMs(epochMs: number): string {
  const d = new Date(epochMs);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function isSleepFromPreviousDay(entry: SleepEntry): boolean {
  const startIso = getLocalDateIsoFromMs(entry.sleepStartMs);
  return startIso < entry.dateIso;
}

export function buildSleepEntryFromTimes(
  dateIso: string,
  bedTimeStr: string,
  bedIsPrevDay: boolean,
  wakeTimeStr: string,
  options?: { isManual?: boolean; isAutoDetected?: boolean }
): SleepEntry | null {
  const wakeParts = parseIsoParts(dateIso);
  if (!wakeParts) return null;

  const bedMatch = /^(\d{1,2}):(\d{2})$/.exec(bedTimeStr.trim());
  const wakeMatch = /^(\d{1,2}):(\d{2})$/.exec(wakeTimeStr.trim());
  if (!bedMatch || !wakeMatch) return null;

  const bedH = Math.min(23, Math.max(0, Number(bedMatch[1])));
  const bedM = Math.min(59, Math.max(0, Number(bedMatch[2])));
  const wakeH = Math.min(23, Math.max(0, Number(wakeMatch[1])));
  const wakeM = Math.min(59, Math.max(0, Number(wakeMatch[2])));

  const bedDateIso = bedIsPrevDay ? addDaysIso(dateIso, -1) : dateIso;
  const bedParts = parseIsoParts(bedDateIso);
  if (!bedParts) return null;

  const sleepStartDate = new Date(bedParts.year, bedParts.month - 1, bedParts.day, bedH, bedM, 0, 0);
  const wakeDate = new Date(wakeParts.year, wakeParts.month - 1, wakeParts.day, wakeH, wakeM, 0, 0);

  let diffMin = Math.round((wakeDate.getTime() - sleepStartDate.getTime()) / 60000);
  // Safety: if user picked same-day bedTime later than wakeTime, assume bedtime was the previous evening
  if (diffMin <= 0 && !bedIsPrevDay) {
    const prevDateIso = addDaysIso(dateIso, -1);
    const prevParts = parseIsoParts(prevDateIso);
    if (!prevParts) return null;
    const prevStart = new Date(prevParts.year, prevParts.month - 1, prevParts.day, bedH, bedM, 0, 0);
    diffMin = Math.round((wakeDate.getTime() - prevStart.getTime()) / 60000);
    if (diffMin <= 0 || diffMin > 24 * 60) return null;
    return {
      dateIso,
      sleepStartMs: prevStart.getTime(),
      wakeAtMs: wakeDate.getTime(),
      durationMinutes: diffMin,
      isAutoDetected: options?.isAutoDetected ?? false,
      isManual: options?.isManual ?? true,
      updatedAtMs: Date.now()
    };
  }

  if (diffMin <= 0 || diffMin > 24 * 60) return null;

  return {
    dateIso,
    sleepStartMs: sleepStartDate.getTime(),
    wakeAtMs: wakeDate.getTime(),
    durationMinutes: diffMin,
    isAutoDetected: options?.isAutoDetected ?? false,
    isManual: options?.isManual ?? true,
    updatedAtMs: Date.now()
  };
}

/**
 * Checks whether the gap between the previous app activity (lastSeenAtMs) and nowMs
 * looks like an overnight sleep window (e.g. closed at 22:00 / 23:00 / 00:00 / 01:00 and
 * reopened in the morning at 07:00 / 10:00 / 12:00).
 * Never overwrites a manually edited entry for todayIso.
 */
export function detectOvernightSleepCandidate(
  prevSeenMs: number | null,
  nowMs: number,
  existingTodayEntry: SleepEntry | undefined,
  todayIso: string = getTodayLocalIso()
): SleepEntry | null {
  if (!prevSeenMs || !Number.isFinite(prevSeenMs) || prevSeenMs <= 0) return null;
  if (nowMs <= prevSeenMs) return null;
  if (existingTodayEntry?.isManual) return null;

  const gapMinutes = Math.round((nowMs - prevSeenMs) / 60000);
  if (gapMinutes < MIN_AUTO_SLEEP_MINUTES || gapMinutes > MAX_AUTO_SLEEP_MINUTES) {
    return null;
  }

  const prevDate = new Date(prevSeenMs);
  const nowDate = new Date(nowMs);
  const prevIso = getLocalDateIsoFromMs(prevSeenMs);
  const nowIso = getLocalDateIsoFromMs(nowMs);
  if (nowIso !== todayIso) return null;

  const prevHour = prevDate.getHours();
  const nowHour = nowDate.getHours();

  const crossesMidnight = prevIso < nowIso;
  const sameDayNightSleep = prevIso === nowIso && prevHour >= 0 && prevHour <= 5 && nowHour >= 5 && nowHour <= 16;

  // For cross-midnight, avoid recording a late-evening nap as overnight wake-up (must wake between 04:00 and 18:00)
  if (crossesMidnight && (nowHour < 4 || nowHour > 18)) {
    return null;
  }

  if (!crossesMidnight && !sameDayNightSleep) {
    return null;
  }

  // If we already auto-detected a LONGER sleep session today (e.g. user opened briefly at 03:00? No, then woke at 07:00),
  // keep the longer auto-detected duration unless this new gap is longer.
  if (existingTodayEntry && existingTodayEntry.isAutoDetected && gapMinutes <= existingTodayEntry.durationMinutes) {
    return null;
  }

  return {
    dateIso: todayIso,
    sleepStartMs: prevSeenMs,
    wakeAtMs: nowMs,
    durationMinutes: gapMinutes,
    isAutoDetected: true,
    isManual: false,
    updatedAtMs: nowMs
  };
}

/**
 * Circular average for clock times across midnight (e.g. 23:30 and 00:30 -> 00:00, not 12:00).
 */
export function computeCircularAverageMinutes(minutesList: number[]): number | null {
  if (minutesList.length === 0) return null;
  let sinSum = 0;
  let cosSum = 0;
  for (const mins of minutesList) {
    const angle = (((mins % 1440) + 1440) % 1440) * ((2 * Math.PI) / 1440);
    sinSum += Math.sin(angle);
    cosSum += Math.cos(angle);
  }
  const avgAngle = Math.atan2(sinSum / minutesList.length, cosSum / minutesList.length);
  const avgMinutes = (avgAngle * 1440) / (2 * Math.PI);
  return ((Math.round(avgMinutes) % 1440) + 1440) % 1440;
}

export interface SleepSummaryStats {
  totalLogged: number;
  avgAllMinutes: number | null;
  avg7Minutes: number | null;
  avg30Minutes: number | null;
  avgBedtimeMinutes: number | null;
  avgWakeMinutes: number | null;
  targetHitCount: number;
  targetHitPercent: number;
  bestEntry: SleepEntry | null;
  worstEntry: SleepEntry | null;
  entries7Count: number;
  entries30Count: number;
}

export function getSleepStats(
  state: SleepLogState,
  todayIso: string = getTodayLocalIso()
): SleepSummaryStats {
  const target = state.targetMinutes > 0 ? state.targetMinutes : DEFAULT_SLEEP_TARGET_MINUTES;
  const allEntries = Object.values(state.entries)
    .filter((e) => e && e.dateIso <= todayIso && e.durationMinutes > 0)
    .sort((a, b) => a.dateIso.localeCompare(b.dateIso));

  if (allEntries.length === 0) {
    return {
      totalLogged: 0,
      avgAllMinutes: null,
      avg7Minutes: null,
      avg30Minutes: null,
      avgBedtimeMinutes: null,
      avgWakeMinutes: null,
      targetHitCount: 0,
      targetHitPercent: 0,
      bestEntry: null,
      worstEntry: null,
      entries7Count: 0,
      entries30Count: 0
    };
  }

  const cutoff7 = addDaysIso(todayIso, -6);
  const cutoff30 = addDaysIso(todayIso, -29);
  const entries7 = allEntries.filter((e) => e.dateIso >= cutoff7);
  const entries30 = allEntries.filter((e) => e.dateIso >= cutoff30);

  const avg = (list: SleepEntry[]) =>
    list.length > 0
      ? Math.round(list.reduce((acc, e) => acc + e.durationMinutes, 0) / list.length)
      : null;

  const bedMinutes = allEntries.map((e) => {
    const d = new Date(e.sleepStartMs);
    return d.getHours() * 60 + d.getMinutes();
  });
  const wakeMinutes = allEntries.map((e) => {
    const d = new Date(e.wakeAtMs);
    return d.getHours() * 60 + d.getMinutes();
  });

  const targetHitCount = allEntries.filter((e) => e.durationMinutes >= target).length;
  const bestEntry = allEntries.reduce((best, cur) =>
    cur.durationMinutes > best.durationMinutes ? cur : best
  );
  const worstEntry = allEntries.reduce((worst, cur) =>
    cur.durationMinutes < worst.durationMinutes ? cur : worst
  );

  return {
    totalLogged: allEntries.length,
    avgAllMinutes: avg(allEntries),
    avg7Minutes: avg(entries7),
    avg30Minutes: avg(entries30),
    avgBedtimeMinutes: computeCircularAverageMinutes(bedMinutes),
    avgWakeMinutes: computeCircularAverageMinutes(wakeMinutes),
    targetHitCount,
    targetHitPercent: Math.round((targetHitCount / allEntries.length) * 100),
    bestEntry,
    worstEntry,
    entries7Count: entries7.length,
    entries30Count: entries30.length
  };
}

export function sanitizeSleepEntry(raw: any, fallbackDateIso?: string): SleepEntry | null {
  if (!raw || typeof raw !== 'object') return null;
  const dateIso =
    typeof raw.dateIso === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.dateIso)
      ? raw.dateIso
      : fallbackDateIso && /^\d{4}-\d{2}-\d{2}$/.test(fallbackDateIso)
      ? fallbackDateIso
      : null;
  if (!dateIso) return null;

  const sleepStartMs = typeof raw.sleepStartMs === 'number' && Number.isFinite(raw.sleepStartMs) ? Math.round(raw.sleepStartMs) : 0;
  const wakeAtMs = typeof raw.wakeAtMs === 'number' && Number.isFinite(raw.wakeAtMs) ? Math.round(raw.wakeAtMs) : 0;
  const durationMinutes =
    typeof raw.durationMinutes === 'number' && Number.isFinite(raw.durationMinutes)
      ? Math.max(1, Math.min(1440, Math.round(raw.durationMinutes)))
      : 0;
  if (sleepStartMs <= 0 || wakeAtMs <= 0 || durationMinutes <= 0) return null;

  return {
    dateIso,
    sleepStartMs,
    wakeAtMs,
    durationMinutes,
    isAutoDetected: Boolean(raw.isAutoDetected),
    isManual: Boolean(raw.isManual),
    updatedAtMs:
      typeof raw.updatedAtMs === 'number' && Number.isFinite(raw.updatedAtMs)
        ? Math.max(0, Math.round(raw.updatedAtMs))
        : 0
  };
}

export function sanitizeSleepLogState(raw: any): SleepLogState {
  const targetMinutes =
    raw && typeof raw.targetMinutes === 'number' && Number.isFinite(raw.targetMinutes)
      ? Math.max(180, Math.min(840, Math.round(raw.targetMinutes)))
      : DEFAULT_SLEEP_TARGET_MINUTES;

  const entries: Record<string, SleepEntry> = {};
  if (raw && raw.entries && typeof raw.entries === 'object' && !Array.isArray(raw.entries)) {
    const valid = Object.entries(raw.entries)
      .filter(([k]) => /^\d{4}-\d{2}-\d{2}$/.test(k))
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-MAX_SLEEP_ENTRIES);
    for (const [k, v] of valid) {
      const clean = sanitizeSleepEntry(v, k);
      if (clean) entries[k] = clean;
    }
  }

  return { targetMinutes, entries };
}
