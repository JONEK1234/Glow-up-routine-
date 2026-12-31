import { ChecklistItem, HabitHistoryMap } from '../types';

export const DEFAULT_ROUTINE_START_ISO = '2026-09-14';
export const TARGET_MARCH_2027_ISO = '2027-03-14';
export const TARGET_JUNE_2027_ISO = '2027-06-01';

export const GYM_ACTIVE_DAYS = [1, 3, 5]; // 1 = Lun, 3 = Mer, 5 = Ven

export const WEEKDAY_SHORT_IT = ['D', 'L', 'M', 'M', 'G', 'V', 'S'];
export const WEEKDAY_FULL_IT = [
  'Domenica',
  'Lunedì',
  'Martedì',
  'Mercoledì',
  'Giovedì',
  'Venerdì',
  'Sabato'
];

export const MONTHS_IT = [
  'Gennaio',
  'Febbraio',
  'Marzo',
  'Aprile',
  'Maggio',
  'Giugno',
  'Luglio',
  'Agosto',
  'Settembre',
  'Ottobre',
  'Novembre',
  'Dicembre'
];

export const MONTHS_SHORT_IT = [
  'Gen',
  'Feb',
  'Mar',
  'Apr',
  'Mag',
  'Giu',
  'Lug',
  'Ago',
  'Set',
  'Ott',
  'Nov',
  'Dic'
];

export function formatLocalIso(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getTodayLocalIso(): string {
  return formatLocalIso(new Date());
}

export function parseIsoParts(iso: string): { year: number; month: number; day: number } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!m) return null;
  return {
    year: parseInt(m[1], 10),
    month: parseInt(m[2], 10), // 1..12
    day: parseInt(m[3], 10)
  };
}

export function parseIsoToLocalDate(iso: string): Date {
  const p = parseIsoParts(iso);
  if (!p) return new Date();
  const d = new Date(p.year, p.month - 1, p.day);
  d.setHours(0, 0, 0, 0);
  return d;
}

export function getUtcMidnightMs(iso: string): number {
  const p = parseIsoParts(iso);
  if (!p) return Date.now();
  return Date.UTC(p.year, p.month - 1, p.day);
}

export function diffDaysIso(fromIso: string, toIso: string): number {
  const msPerDay = 86400000;
  return Math.round((getUtcMidnightMs(toIso) - getUtcMidnightMs(fromIso)) / msPerDay);
}

export function addDaysIso(iso: string, deltaDays: number): string {
  const p = parseIsoParts(iso);
  if (!p) return iso;
  const d = new Date(Date.UTC(p.year, p.month - 1, p.day + deltaDays));
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getDaysInMonth(year: number, monthIndex0: number): number {
  return new Date(year, monthIndex0 + 1, 0).getDate();
}

export function getDayOfWeekFromIso(iso: string): number {
  const p = parseIsoParts(iso);
  if (!p) return 0;
  return new Date(Date.UTC(p.year, p.month - 1, p.day)).getUTCDay();
}

export function isHabitScheduledForIso(habit: ChecklistItem, iso: string): boolean {
  if (!habit.activeDaysOfWeek || habit.activeDaysOfWeek.length === 0) {
    return true;
  }
  const dow = getDayOfWeekFromIso(iso);
  return habit.activeDaysOfWeek.includes(dow);
}

export interface DayCompletionStats {
  iso: string;
  activeCount: number;
  completedCount: number;
  requiredCompletedCount: number;
  optionalCompletedCount: number;
  percent: number;
  isFuture: boolean;
}

export function isOptionalHabit(habit: ChecklistItem): boolean {
  return Boolean(
    habit.isOptional || habit.id === 'h_cold_shower' || habit.id === 'h_english_immersion'
  );
}

export function getDayCompletionStats(
  iso: string,
  habits: ChecklistItem[],
  history: HabitHistoryMap,
  todayIso: string = getTodayLocalIso()
): DayCompletionStats {
  const isFuture = iso > todayIso;
  const dayRecord = history[iso] || {};
  const scheduledHabits = habits.filter((h) => isHabitScheduledForIso(h, iso));
  const requiredHabits = scheduledHabits.filter((h) => !isOptionalHabit(h));
  const optionalHabits = scheduledHabits.filter((h) => isOptionalHabit(h));

  const requiredCompletedCount = requiredHabits.filter((h) => Boolean(dayRecord[h.id])).length;
  const optionalCompletedCount = optionalHabits.filter((h) => Boolean(dayRecord[h.id])).length;
  const completedCount = requiredCompletedCount + optionalCompletedCount;
  const activeCount = requiredHabits.length;
  const percent =
    !isFuture && activeCount > 0
      ? Math.min(100, Math.round((completedCount / activeCount) * 100))
      : 0;

  return {
    iso,
    activeCount,
    completedCount,
    requiredCompletedCount,
    optionalCompletedCount,
    percent,
    isFuture
  };
}

export function getHabitMonthlyPercent(
  habit: ChecklistItem,
  year: number,
  monthIndex0: number,
  history: HabitHistoryMap,
  todayIso: string = getTodayLocalIso()
): { completedDays: number; scheduledElapsedDays: number; percent: number } {
  const daysInMonth = getDaysInMonth(year, monthIndex0);
  let scheduledElapsedDays = 0;
  let completedDays = 0;

  for (let day = 1; day <= daysInMonth; day++) {
    const iso = `${year}-${String(monthIndex0 + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    if (iso > todayIso) continue;
    if (!isHabitScheduledForIso(habit, iso)) continue;
    scheduledElapsedDays += 1;
    if (history[iso]?.[habit.id]) {
      completedDays += 1;
    }
  }

  const percent =
    scheduledElapsedDays > 0 ? Math.round((completedDays / scheduledElapsedDays) * 100) : 0;

  return { completedDays, scheduledElapsedDays, percent };
}

export interface MonthsWeeksDaysBreakdown {
  months: number;
  weeks: number;
  days: number;
  totalDays: number;
  isPastOrReached: boolean;
}

function addCalendarMonthsClamped(
  year: number,
  month1: number,
  day: number,
  monthsToAdd: number
): string {
  const totalMonths = year * 12 + (month1 - 1) + monthsToAdd;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonth0 = ((totalMonths % 12) + 12) % 12;
  const maxDay = getDaysInMonth(targetYear, targetMonth0);
  const clampedDay = Math.min(day, maxDay);
  return `${targetYear}-${String(targetMonth0 + 1).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
}

export function calcMonthsWeeksDaysRemaining(
  fromIso: string,
  targetIso: string
): MonthsWeeksDaysBreakdown {
  const totalDays = diffDaysIso(fromIso, targetIso);
  if (totalDays <= 0) {
    return { months: 0, weeks: 0, days: 0, totalDays: 0, isPastOrReached: true };
  }

  const p = parseIsoParts(fromIso);
  if (!p) {
    return {
      months: 0,
      weeks: Math.floor(totalDays / 7),
      days: totalDays % 7,
      totalDays,
      isPastOrReached: false
    };
  }

  let months = 0;
  while (true) {
    const candidate = addCalendarMonthsClamped(p.year, p.month, p.day, months + 1);
    if (candidate <= targetIso) {
      months += 1;
    } else {
      break;
    }
  }

  const afterMonthsIso = addCalendarMonthsClamped(p.year, p.month, p.day, months);
  const leftoverDays = Math.max(0, diffDaysIso(afterMonthsIso, targetIso));
  const weeks = Math.floor(leftoverDays / 7);
  const days = leftoverDays % 7;

  return {
    months,
    weeks,
    days,
    totalDays,
    isPastOrReached: false
  };
}

export function formatBreakdownItalian(b: MonthsWeeksDaysBreakdown): string {
  if (b.isPastOrReached) return 'Traguardo raggiunto!';
  const parts: string[] = [];
  parts.push(`${b.months} ${b.months === 1 ? 'mese' : 'mesi'}`);
  parts.push(`${b.weeks} ${b.weeks === 1 ? 'settimana' : 'settimane'}`);
  parts.push(`${b.days} ${b.days === 1 ? 'giorno' : 'giorni'}`);
  return parts.join(', ');
}

export function calculateConsecutiveStreak(
  habits: ChecklistItem[],
  history: HabitHistoryMap,
  todayIso: string = getTodayLocalIso(),
  earliestIso: string = DEFAULT_ROUTINE_START_ISO
): number {
  const todayStats = getDayCompletionStats(todayIso, habits, history, todayIso);
  let cursor = todayStats.percent === 100 ? todayIso : addDaysIso(todayIso, -1);
  let streak = 0;

  for (let guard = 0; guard < 1000; guard++) {
    if (cursor < earliestIso) break;
    const stats = getDayCompletionStats(cursor, habits, history, todayIso);
    if (stats.activeCount > 0 && stats.percent === 100) {
      streak += 1;
      cursor = addDaysIso(cursor, -1);
    } else {
      break;
    }
  }

  return streak;
}

export function formatShortDateIt(iso: string): string {
  const p = parseIsoParts(iso);
  if (!p) return iso;
  return `${p.day} ${MONTHS_SHORT_IT[p.month - 1]} ${p.year}`;
}

export function formatFullDateIt(iso: string): string {
  const p = parseIsoParts(iso);
  if (!p) return iso;
  const dow = getDayOfWeekFromIso(iso);
  return `${WEEKDAY_FULL_IT[dow]} ${p.day} ${MONTHS_IT[p.month - 1]} ${p.year}`;
}

export function normalizeChecklistBuiltInHabits(
  items: ChecklistItem[],
  habitHistory: HabitHistoryMap,
  todayIso: string = getTodayLocalIso(),
  options?: { preserveTodayFromSaved?: boolean; savedDate?: string | null }
): ChecklistItem[] {
  if (!Array.isArray(items) || items.length === 0) return [];

  const todayRecord = habitHistory?.[todayIso] || {};
  const preserveToday = Boolean(
    options?.preserveTodayFromSaved && options?.savedDate === todayIso
  );

  const seen = new Set<string>();
  const synced: ChecklistItem[] = [];
  for (const rawItem of items) {
    if (!rawItem || !rawItem.id || seen.has(rawItem.id)) continue;
    seen.add(rawItem.id);

    let migratedItem = rawItem;
    if (
      rawItem.id === 'h_routine' &&
      (rawItem.title.trim() === 'Routine' ||
        !rawItem.subtitle ||
        rawItem.subtitle === 'Postura lingua, deglutizione & abitudini' ||
        rawItem.subtitle === 'Lingua sul palato, cervicale, chin tucks & deglutizione')
    ) {
      migratedItem = {
        ...rawItem,
        title: 'Routine Mewing',
        subtitle: '25 min · Lingua sul palato, cervicale, chin tucks & deglutizione'
      };
    } else if (
      rawItem.id === 'h_posture_stretch' &&
      (!rawItem.subtitle ||
        rawItem.subtitle.toLowerCase().includes('cervicale') ||
        rawItem.subtitle.toLowerCase().includes('chin tucks'))
    ) {
      migratedItem = {
        ...rawItem,
        subtitle: 'Schiena dritta, spalle aperte & mobilità'
      };
    }

    const isDone = preserveToday
      ? Boolean(todayRecord[migratedItem.id] ?? migratedItem.completed)
      : Boolean(todayRecord[migratedItem.id]);

    const baseItem = {
      ...migratedItem,
      completed: isDone
    };
    if (isDone && migratedItem.timeCompleted) {
      baseItem.timeCompleted = migratedItem.timeCompleted;
    } else {
      delete baseItem.timeCompleted;
    }
    synced.push(baseItem);
  }

  const extractOrCreate = (
    id: string,
    defaults: Omit<ChecklistItem, 'completed'>
  ): ChecklistItem => {
    const idx = synced.findIndex((item) => item.id === id);
    if (idx !== -1) {
      const [existing] = synced.splice(idx, 1);
      const isDone = preserveToday
        ? Boolean(todayRecord[id] ?? existing.completed)
        : Boolean(todayRecord[id]);
      const result: ChecklistItem = {
        ...defaults,
        ...existing,
        completed: isDone
      };
      if (isDone && existing.timeCompleted) {
        result.timeCompleted = existing.timeCompleted;
      } else {
        delete result.timeCompleted;
      }
      return result;
    }
    const isDone = Boolean(todayRecord[id]);
    return {
      ...defaults,
      completed: isDone
    };
  };

  // 1. Gomma da masticare — sempre subito sotto Routine Mewing (h_routine)
  const chewingGumHabit = extractOrCreate('h_chewing_gum', {
    id: 'h_chewing_gum',
    title: 'Gomma da masticare',
    subtitle: 'Sessione max 10–15 min · focus 65% lato sinistro',
    category: 'routine'
  });
  const routineIdx = synced.findIndex((item) => item.id === 'h_routine');
  if (routineIdx !== -1) {
    synced.splice(routineIdx + 1, 0, chewingGumHabit);
  } else {
    const skinIdx = synced.findIndex((item) => item.id === 'h_skincare');
    if (skinIdx !== -1) {
      synced.splice(skinIdx, 0, chewingGumHabit);
    } else {
      synced.push(chewingGumHabit);
    }
  }

  // 2. Routine ghiaccio — sempre subito sotto Massaggio linfatico (h_lymph)
  const iceHabit = extractOrCreate('h_ice_routine', {
    id: 'h_ice_routine',
    title: 'Routine ghiaccio',
    subtitle: 'Bottiglia fredda o cubo nel panno per sgonfiare',
    category: 'face'
  });
  const lymphIdx = synced.findIndex((item) => item.id === 'h_lymph');
  if (lymphIdx !== -1) {
    synced.splice(lymphIdx + 1, 0, iceHabit);
  } else {
    const postureIdx = synced.findIndex((item) => item.id === 'h_posture_stretch');
    if (postureIdx !== -1) {
      synced.splice(postureIdx, 0, iceHabit);
    } else {
      synced.push(iceHabit);
    }
  }

  // 3. Postura + Stretching — sempre subito sotto Routine ghiaccio / Massaggio linfatico
  const postureHabit = extractOrCreate('h_posture_stretch', {
    id: 'h_posture_stretch',
    title: 'Postura + Stretching',
    subtitle: 'Schiena dritta, spalle aperte & mobilità',
    category: 'posture'
  });
  const iceIdx = synced.findIndex((item) => item.id === 'h_ice_routine');
  const lymphAfterIdx = synced.findIndex((item) => item.id === 'h_lymph');
  if (iceIdx !== -1) {
    synced.splice(iceIdx + 1, 0, postureHabit);
  } else if (lymphAfterIdx !== -1) {
    synced.splice(lymphAfterIdx + 1, 0, postureHabit);
  } else {
    const stepsIdx = synced.findIndex((item) => item.id === 'h_steps');
    if (stepsIdx !== -1) {
      synced.splice(stepsIdx, 0, postureHabit);
    } else {
      synced.push(postureHabit);
    }
  }

  // 4. Doccia fredda — sempre subito sotto Palestra (h_gym), opzionale extra
  const coldShowerHabit = extractOrCreate('h_cold_shower', {
    id: 'h_cold_shower',
    title: 'Doccia fredda',
    subtitle: 'Opzionale (extra) · Non aumenta il totale, ma se spuntata conta',
    category: 'routine',
    isOptional: true,
    accent: 'cyan'
  });
  coldShowerHabit.isOptional = true;
  coldShowerHabit.accent = 'cyan';
  const gymIdx = synced.findIndex((item) => item.id === 'h_gym');
  if (gymIdx !== -1) {
    synced.splice(gymIdx + 1, 0, coldShowerHabit);
  } else {
    synced.push(coldShowerHabit);
  }

  // 5. Leggere almeno 10 pagine — subito dopo Doccia fredda / Palestra
  const readHabit = extractOrCreate('h_read_10_pages', {
    id: 'h_read_10_pages',
    title: 'Leggere almeno 10 pagine',
    subtitle: 'Lettura quotidiana (libro o testo)',
    category: 'routine'
  });
  const coldShowerIdx = synced.findIndex((item) => item.id === 'h_cold_shower');
  const gymAfterIdx = synced.findIndex((item) => item.id === 'h_gym');
  if (coldShowerIdx !== -1) {
    synced.splice(coldShowerIdx + 1, 0, readHabit);
  } else if (gymAfterIdx !== -1) {
    synced.splice(gymAfterIdx + 1, 0, readHabit);
  } else {
    synced.push(readHabit);
  }

  // 6. Inglese (video, lettura, ecc.) — piccolo extra opzionale subito sotto Leggere almeno 10 pagine
  const englishHabit = extractOrCreate('h_english_immersion', {
    id: 'h_english_immersion',
    title: 'Inglese (video, lettura, ecc.)',
    subtitle: 'Guardare video, leggere libri e contenuti in lingua inglese',
    category: 'routine',
    isOptional: true,
    accent: 'cyan'
  });
  englishHabit.isOptional = true;
  englishHabit.accent = 'cyan';
  const readIdx = synced.findIndex((item) => item.id === 'h_read_10_pages');
  if (readIdx !== -1) {
    synced.splice(readIdx + 1, 0, englishHabit);
  } else {
    synced.push(englishHabit);
  }

  return synced;
}

