import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChecklistItem, HabitHistoryMap } from '../../types';
import {
  DEFAULT_ROUTINE_START_ISO,
  TARGET_MARCH_2027_ISO,
  TARGET_JUNE_2027_ISO,
  MONTHS_IT,
  MONTHS_SHORT_IT,
  getTodayLocalIso,
  parseIsoParts,
  diffDaysIso,
  addDaysIso,
  getDayCompletionStats,
  isHabitScheduledForIso,
  calcMonthsWeeksDaysRemaining,
  formatBreakdownItalian,
  formatShortDateIt
} from '../../utils/habitTracker';
import { Calendar, Flag, TrendingUp, Edit3, Check } from 'lucide-react';

interface ChecklistAnnualSectionProps {
  habits: ChecklistItem[];
  history: HabitHistoryMap;
  routineStartIso: string;
  onChangeRoutineStartIso: (nextIso: string) => void;
  onSelectDateForTodayView: (dateIso: string) => void;
}

type YearScope = 'all' | number;

export const ChecklistAnnualSection: React.FC<ChecklistAnnualSectionProps> = ({
  habits,
  history,
  routineStartIso,
  onChangeRoutineStartIso,
  onSelectDateForTodayView
}) => {
  const [todayIso, setTodayIso] = useState<string>(() => getTodayLocalIso());
  const prevTodayIsoRef = useRef<string>(todayIso);
  const todayParts = parseIsoParts(todayIso) || { year: 2026, month: 12, day: 31 };
  const startParts = parseIsoParts(routineStartIso) || { year: 2026, month: 9, day: 14 };

  // Include both the routine start year (e.g. 2026) and the upcoming/current new year (e.g. 2027)
  const startYear = startParts.year;
  const targetLatestYear = useMemo(() => {
    const endOfTodayYear = `${todayParts.year}-12-31`;
    const rollingYear = todayIso >= endOfTodayYear ? todayParts.year + 1 : todayParts.year;
    return Math.max(startYear + 1, rollingYear, 2027);
  }, [startYear, todayIso, todayParts.year]);

  const availableYears = useMemo(() => {
    const list: number[] = [];
    for (let y = startYear; y <= targetLatestYear; y++) {
      list.push(y);
    }
    return list;
  }, [startYear, targetLatestYear]);

  // Default to 'all' so both 2026 and 2027 are counted together immediately
  const [yearScope, setYearScope] = useState<YearScope>('all');
  const [isEditingStart, setIsEditingStart] = useState(false);
  const [draftStartIso, setDraftStartIso] = useState(routineStartIso);
  const [selectedMapDayIso, setSelectedMapDayIso] = useState<string>(todayIso);

  useEffect(() => {
    const handleDayRollover = () => {
      const fresh = getTodayLocalIso();
      if (fresh !== prevTodayIsoRef.current) {
        const oldIso = prevTodayIsoRef.current;
        prevTodayIsoRef.current = fresh;
        setTodayIso(fresh);
        setSelectedMapDayIso((curr) => (curr === oldIso ? fresh : curr));
      }
    };
    window.addEventListener('glowup-day-changed', handleDayRollover);
    window.addEventListener('glowup-data-restored', handleDayRollover);
    return () => {
      window.removeEventListener('glowup-day-changed', handleDayRollover);
      window.removeEventListener('glowup-data-restored', handleDayRollover);
    };
  }, []);

  const periodRange = useMemo(() => {
    if (yearScope === 'all') {
      return {
        startIso: routineStartIso,
        endIso: `${targetLatestYear}-12-31`,
        label: `${formatShortDateIt(routineStartIso)} → 31 Dic ${targetLatestYear}`,
        shortLabel: `${startYear}–${targetLatestYear}`
      };
    }
    const startIso = yearScope === startYear ? routineStartIso : `${yearScope}-01-01`;
    const endIso = `${yearScope}-12-31`;
    return {
      startIso,
      endIso,
      label: `${formatShortDateIt(startIso)} → 31 Dic ${yearScope}`,
      shortLabel: String(yearScope)
    };
  }, [yearScope, routineStartIso, startYear, targetLatestYear]);

  // Active countdown always points to the current/next unfinished year-end when viewing 'all'
  const countdownYear = useMemo(() => {
    if (yearScope !== 'all') return yearScope;
    const endOfCurrentYear = `${todayParts.year}-12-31`;
    return todayIso >= endOfCurrentYear ? todayParts.year + 1 : todayParts.year;
  }, [yearScope, todayIso, todayParts.year]);

  const countdownEndIso = `${countdownYear}-12-31`;

  // 1. Journey math for the active scope (supports multi-year: 2026 + 2027+)
  const annualMetrics = useMemo(() => {
    const totalPeriodDays = Math.max(1, diffDaysIso(periodRange.startIso, periodRange.endIso) + 1);
    const rawElapsed = diffDaysIso(periodRange.startIso, todayIso) + 1;
    const elapsedDays = Math.max(0, Math.min(totalPeriodDays, rawElapsed));
    const periodProgressPct = Math.min(
      100,
      Math.max(0, Math.round((elapsedDays / totalPeriodDays) * 100))
    );

    const isScopeFinished = todayIso >= periodRange.endIso;
    const isScopeNotStarted = todayIso < periodRange.startIso;

    const remainingToCountdownEnd = Math.max(0, diffDaysIso(todayIso, countdownEndIso));
    const countdownBreakdown = calcMonthsWeeksDaysRemaining(todayIso, countdownEndIso);

    // Aggregate completion from periodRange.startIso up to min(todayIso, periodRange.endIso)
    const endAggregateIso = todayIso < periodRange.endIso ? todayIso : periodRange.endIso;
    let totalDone = 0;
    let totalPossible = 0;
    let perfectDays = 0;
    let activeDaysCount = 0;

    if (endAggregateIso >= periodRange.startIso) {
      let cursor = periodRange.startIso;
      for (let guard = 0; guard < 4000; guard++) {
        const stats = getDayCompletionStats(cursor, habits, history, todayIso);
        totalDone += stats.completedCount;
        totalPossible += stats.activeCount;
        activeDaysCount += 1;
        if (stats.activeCount > 0 && stats.percent === 100) {
          perfectDays += 1;
        }
        if (cursor >= endAggregateIso) break;
        cursor = addDaysIso(cursor, 1);
      }
    }

    const overallPeriodPercent =
      totalPossible > 0 ? Math.min(100, Math.round((totalDone / totalPossible) * 100)) : 0;

    // Year-specific quick summary when viewing both years
    const prevYearEndIso = `${startYear}-12-31`;
    const isPrevYearEnded = todayIso >= prevYearEndIso;
    const prevYearTotalDays = Math.max(1, diffDaysIso(routineStartIso, prevYearEndIso) + 1);

    return {
      totalPeriodDays,
      elapsedDays,
      periodProgressPct,
      isScopeFinished,
      isScopeNotStarted,
      remainingToCountdownEnd,
      countdownBreakdown,
      totalDone,
      totalPossible,
      perfectDays,
      activeDaysCount,
      overallPeriodPercent,
      isPrevYearEnded,
      prevYearTotalDays
    };
  }, [periodRange, todayIso, countdownEndIso, habits, history, routineStartIso, startYear]);

  // 2. Month-by-month blocks spanning the selected period (e.g. Set 2026 -> Dic 2027)
  const annualMonths = useMemo(() => {
    const startP = parseIsoParts(periodRange.startIso) || { year: startYear, month: 9, day: 14 };
    const endP = parseIsoParts(periodRange.endIso) || { year: targetLatestYear, month: 12, day: 31 };

    const blocks: {
      key: string;
      year: number;
      shortYear: string;
      month0: number;
      name: string;
      shortName: string;
      isFirstMonthOfRoutine: boolean;
      isYearStart: boolean;
      days: { iso: string; day: number; percent: number; isFuture: boolean; isToday: boolean }[];
      avgPercent: number;
      completedChecks: number;
      possibleChecks: number;
    }[] = [];

    for (let y = startP.year; y <= endP.year; y++) {
      const mStart = y === startP.year ? startP.month - 1 : 0;
      const mEnd = y === endP.year ? endP.month - 1 : 11;

      for (let m0 = mStart; m0 <= mEnd; m0++) {
        const daysInM = new Date(y, m0 + 1, 0).getDate();
        const firstDay = y === startP.year && m0 === startP.month - 1 ? startP.day : 1;
        const lastDay = y === endP.year && m0 === endP.month - 1 ? endP.day : daysInM;

        const days: {
          iso: string;
          day: number;
          percent: number;
          isFuture: boolean;
          isToday: boolean;
        }[] = [];
        let completedChecks = 0;
        let possibleChecks = 0;

        for (let d = firstDay; d <= lastDay; d++) {
          const iso = `${y}-${String(m0 + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
          const stats = getDayCompletionStats(iso, habits, history, todayIso);
          days.push({
            iso,
            day: d,
            percent: stats.percent,
            isFuture: stats.isFuture,
            isToday: iso === todayIso
          });
          if (!stats.isFuture) {
            completedChecks += stats.completedCount;
            possibleChecks += stats.activeCount;
          }
        }

        blocks.push({
          key: `${y}-${m0}`,
          year: y,
          shortYear: `'${String(y).slice(-2)}`,
          month0: m0,
          name: MONTHS_IT[m0],
          shortName: MONTHS_SHORT_IT[m0],
          isFirstMonthOfRoutine: y === startParts.year && m0 === startParts.month - 1,
          isYearStart: m0 === 0,
          days,
          avgPercent:
            possibleChecks > 0 ? Math.min(100, Math.round((completedChecks / possibleChecks) * 100)) : 0,
          completedChecks,
          possibleChecks
        });
      }
    }
    return blocks;
  }, [periodRange, startYear, targetLatestYear, startParts, habits, history, todayIso]);

  // 3. Per-habit consistency across the selected period (up to todayIso)
  const perHabitAnnualStats = useMemo(() => {
    const endCursor = todayIso < periodRange.endIso ? todayIso : periodRange.endIso;
    return habits.map((habit) => {
      let done = 0;
      let scheduled = 0;
      if (endCursor >= periodRange.startIso) {
        let cursor = periodRange.startIso;
        for (let guard = 0; guard < 4000; guard++) {
          if (isHabitScheduledForIso(habit, cursor)) {
            scheduled += 1;
            if (history[cursor]?.[habit.id]) done += 1;
          }
          if (cursor >= endCursor) break;
          cursor = addDaysIso(cursor, 1);
        }
      }
      const percent = scheduled > 0 ? Math.round((done / scheduled) * 100) : 0;
      return { habit, done, scheduled, percent };
    });
  }, [habits, history, periodRange, todayIso]);

  // 4. Future Milestone Countdowns (14 Marzo 2027 & 1 Giugno 2027)
  const milestoneCards = useMemo(() => {
    const buildMilestone = (
      id: string,
      title: string,
      subtitle: string,
      targetIso: string,
      accentBorder: string,
      accentText: string,
      barColor: string
    ) => {
      const remaining = calcMonthsWeeksDaysRemaining(todayIso, targetIso);
      const totalSpanFromStart = Math.max(1, diffDaysIso(routineStartIso, targetIso));
      const elapsedFromStart = Math.max(
        0,
        Math.min(totalSpanFromStart, diffDaysIso(routineStartIso, todayIso))
      );
      const journeyPct = Math.min(100, Math.round((elapsedFromStart / totalSpanFromStart) * 100));
      const totalWeeks = Math.floor(remaining.totalDays / 7);
      const extraDaysAfterWeeks = remaining.totalDays % 7;

      return {
        id,
        title,
        subtitle,
        targetIso,
        targetFormatted: formatShortDateIt(targetIso),
        remaining,
        formattedExact: formatBreakdownItalian(remaining),
        totalWeeks,
        extraDaysAfterWeeks,
        journeyPct,
        accentBorder,
        accentText,
        barColor
      };
    };

    return [
      buildMilestone(
        'march2027',
        '14 Marzo 2027',
        'Traguardo 6 mesi dalla partenza del 14 Settembre',
        TARGET_MARCH_2027_ISO,
        'border-blue-500/40',
        'text-blue-300',
        'bg-blue-500'
      ),
      buildMilestone(
        'june2027',
        '1 Giugno 2027',
        'Avvio Fase Massa & Crescita Muscolare',
        TARGET_JUNE_2027_ISO,
        'border-emerald-500/40',
        'text-emerald-300',
        'bg-emerald-500'
      )
    ];
  }, [todayIso, routineStartIso]);

  const selectedDayStats = useMemo(
    () => getDayCompletionStats(selectedMapDayIso, habits, history, todayIso),
    [selectedMapDayIso, habits, history, todayIso]
  );

  const handleSaveStart = (e: React.FormEvent) => {
    e.preventDefault();
    if (/^\d{4}-\d{2}-\d{2}$/.test(draftStartIso)) {
      onChangeRoutineStartIso(draftStartIso);
    }
    setIsEditingStart(false);
  };

  return (
    <div className="space-y-4">
      {/* =================================================================== */}
      {/* COUNTDOWN TRAGUARDI: 14 MARZO 2027 & 1 GIUGNO 2027                  */}
      {/* =================================================================== */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between px-0.5">
          <h3 className="text-xs font-bold uppercase tracking-wider text-gray-300 flex items-center gap-1.5">
            <Flag className="w-3.5 h-3.5 text-blue-400" />
            <span>Quanto Tempo Rimane Ai Tuoi Traguardi</span>
          </h3>
          <span className="text-[11px] text-gray-400 tabular-nums">
            Da oggi ({formatShortDateIt(todayIso)})
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3">
          {milestoneCards.map((m) => (
            <div
              key={m.id}
              className={`p-4 rounded-2xl bg-[#15181E] border ${m.accentBorder} space-y-3`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className={`text-base font-black ${m.accentText}`}>{m.title}</div>
                  <p className="text-[11px] text-gray-400 mt-0.5">{m.subtitle}</p>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-lg font-black text-white tabular-nums leading-none">
                    {m.remaining.totalDays}
                  </div>
                  <div className="text-[10px] text-gray-400 mt-1">giorni totali</div>
                </div>
              </div>

              {/* Explicit Mesi / Settimane / Giorni 3-column breakdown */}
              <div className="grid grid-cols-3 gap-2">
                <div className="p-2.5 rounded-xl bg-black/45 border border-white/5 text-center">
                  <div className={`text-xl font-black tabular-nums ${m.accentText}`}>
                    {m.remaining.months}
                  </div>
                  <div className="text-[10px] text-gray-400 font-medium">
                    {m.remaining.months === 1 ? 'Mese' : 'Mesi'}
                  </div>
                </div>
                <div className="p-2.5 rounded-xl bg-black/45 border border-white/5 text-center">
                  <div className={`text-xl font-black tabular-nums ${m.accentText}`}>
                    {m.remaining.weeks}
                  </div>
                  <div className="text-[10px] text-gray-400 font-medium">
                    {m.remaining.weeks === 1 ? 'Settimana' : 'Settimane'}
                  </div>
                </div>
                <div className="p-2.5 rounded-xl bg-black/45 border border-white/5 text-center">
                  <div className={`text-xl font-black tabular-nums ${m.accentText}`}>
                    {m.remaining.days}
                  </div>
                  <div className="text-[10px] text-gray-400 font-medium">
                    {m.remaining.days === 1 ? 'Giorno' : 'Giorni'}
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] text-gray-300 tabular-nums">
                  <span>
                    Mancano: <strong className="text-white">{m.formattedExact}</strong>
                  </span>
                  <span className="text-gray-400">
                    ({m.totalWeeks} sett. + {m.extraDaysAfterWeeks} gg)
                  </span>
                </div>

                <div className="h-2 rounded-full bg-black/60 border border-white/5 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${m.barColor} transition-all duration-500`}
                    style={{ width: `${m.journeyPct}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-[10px] text-gray-500 tabular-nums">
                  <span>Partenza {formatShortDateIt(routineStartIso)}</span>
                  <span>{m.journeyPct}% completato</span>
                  <span>{m.targetFormatted}</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* =================================================================== */}
      {/* PERCORSO ANNUALE: CONTA SIA IL 2026 CHE IL 2027 (E ANNI SUCCESSIVI) */}
      {/* =================================================================== */}
      <div className="p-4 rounded-2xl bg-[#15181E] border border-white/10 space-y-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-white flex items-center gap-1.5">
              <Calendar className="w-4 h-4 text-blue-400 shrink-0" />
              <span>Percorso Annuale ({periodRange.label})</span>
            </h3>
            <p className="text-[11px] text-gray-400 mt-0.5 tabular-nums">
              Periodo totale di {annualMetrics.totalPeriodDays} giorni
              {yearScope === 'all' ? ` (include ${availableYears.join(' + ')})` : ''}
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              setDraftStartIso(routineStartIso);
              setIsEditingStart((v) => !v);
            }}
            className="px-2.5 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] text-gray-300 flex items-center gap-1 cursor-pointer shrink-0"
            title="Modifica data di inizio routine"
          >
            <Edit3 className="w-3 h-3" />
            <span>Inizio</span>
          </button>
        </div>

        {/* Year Scope Switcher: Tutto (2026+2027) | 2026 | 2027 */}
        <div className="grid grid-cols-3 gap-1.5 bg-black/45 p-1 rounded-xl border border-white/10">
          <button
            type="button"
            onClick={() => setYearScope('all')}
            className={`min-h-[34px] rounded-lg text-[11px] font-bold transition-all cursor-pointer tabular-nums ${
              yearScope === 'all'
                ? 'bg-blue-500 text-white shadow-sm'
                : 'text-gray-400 hover:text-white'
            }`}
          >
            Tutto ({startYear}–{targetLatestYear})
          </button>
          {availableYears.slice(-2).map((y) => (
            <button
              key={y}
              type="button"
              onClick={() => setYearScope(y)}
              className={`min-h-[34px] rounded-lg text-[11px] font-bold transition-all cursor-pointer tabular-nums ${
                yearScope === y
                  ? 'bg-blue-500 text-white shadow-sm'
                  : 'text-gray-400 hover:text-white'
              }`}
            >
              {y}
            </button>
          ))}
        </div>

        {isEditingStart && (
          <form
            onSubmit={handleSaveStart}
            className="p-3 rounded-xl bg-black/50 border border-white/10 flex items-center gap-2 flex-wrap"
          >
            <input
              type="date"
              value={draftStartIso}
              onChange={(e) => setDraftStartIso(e.target.value)}
              className="flex-1 min-w-[140px] py-1.5 px-2.5 rounded-lg bg-[#15181E] border border-white/15 text-white text-xs focus:outline-none focus:border-blue-400"
            />
            <button
              type="submit"
              className="px-3 py-1.5 rounded-lg bg-blue-500 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              <span>Salva</span>
            </button>
            {routineStartIso !== DEFAULT_ROUTINE_START_ISO && (
              <button
                type="button"
                onClick={() => {
                  onChangeRoutineStartIso(DEFAULT_ROUTINE_START_ISO);
                  setIsEditingStart(false);
                }}
                className="px-2.5 py-1.5 rounded-lg bg-white/5 text-gray-300 text-xs cursor-pointer"
              >
                14 Set 2026
              </button>
            )}
          </form>
        )}

        {/* Key Annual Stats */}
        <div className="grid grid-cols-2 gap-2.5">
          <div className="p-3 rounded-xl bg-black/45 border border-white/5">
            <span className="text-[10px] text-gray-400 block">
              {yearScope !== 'all' && annualMetrics.isScopeFinished
                ? `Anno ${yearScope} Completato`
                : `Fine Anno ${countdownYear}`}
            </span>
            <strong className="text-xl font-black text-amber-300 tabular-nums">
              {yearScope !== 'all' && annualMetrics.isScopeFinished
                ? `${annualMetrics.elapsedDays} gg`
                : `${annualMetrics.remainingToCountdownEnd} giorni`}
            </strong>
            <span className="text-[10px] text-gray-400 block mt-0.5 tabular-nums">
              {yearScope !== 'all' && annualMetrics.isScopeFinished
                ? `Fino al 31 Dic ${yearScope}`
                : formatBreakdownItalian(annualMetrics.countdownBreakdown)}
            </span>
          </div>

          <div className="p-3 rounded-xl bg-black/45 border border-white/5">
            <span className="text-[10px] text-gray-400 block">
              {yearScope === 'all'
                ? `Giorni Trascorsi (${startYear}–${targetLatestYear})`
                : `Giorni Trascorsi (${yearScope})`}
            </span>
            <strong className="text-xl font-black text-blue-300 tabular-nums">
              {annualMetrics.elapsedDays} / {annualMetrics.totalPeriodDays}
            </strong>
            <span className="text-[10px] text-gray-400 block mt-0.5 tabular-nums">
              Media: {annualMetrics.overallPeriodPercent}% · 100% in {annualMetrics.perfectDays} gg
            </span>
          </div>
        </div>

        {/* Period Progress Bar */}
        <div className="space-y-1">
          <div className="flex justify-between text-[11px] text-gray-300 tabular-nums">
            <span>
              Avanzamento {yearScope === 'all' ? `${startYear} + ${targetLatestYear}` : yearScope}
              {yearScope === 'all' && annualMetrics.isPrevYearEnded
                ? ` (${startYear} concluso: ${annualMetrics.prevYearTotalDays} gg)`
                : ''}
            </span>
            <strong className="text-white">{annualMetrics.periodProgressPct}%</strong>
          </div>
          <div className="h-2.5 rounded-full bg-black/60 border border-white/5 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-blue-500 to-cyan-400 transition-all duration-500"
              style={{ width: `${annualMetrics.periodProgressPct}%` }}
            />
          </div>
        </div>

        {/* Monthly Trend Bar Comparison */}
        <div className="space-y-2 pt-2 border-t border-white/10">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-gray-200 flex items-center gap-1.5">
              <TrendingUp className="w-3.5 h-3.5 text-blue-400" />
              <span>Grafico Mensile ({periodRange.shortLabel})</span>
            </span>
            <span className="text-[10px] text-gray-400">Media per mese</span>
          </div>

          <div className="grid grid-cols-4 gap-2 pt-1">
            {annualMonths.map((m) => (
              <div
                key={m.key}
                className={`p-2 rounded-xl bg-black/45 border flex flex-col items-center gap-1 ${
                  m.year === todayParts.year ? 'border-white/10' : 'border-cyan-500/20'
                }`}
              >
                <span className="text-[11px] font-bold text-blue-300 tabular-nums">
                  {m.avgPercent}%
                </span>
                <div className="w-full h-14 bg-white/5 rounded-lg flex items-end overflow-hidden p-0.5">
                  <div
                    className={`w-full rounded-md transition-all duration-500 ${
                      m.year >= 2027
                        ? 'bg-gradient-to-t from-cyan-600 to-emerald-400'
                        : 'bg-gradient-to-t from-blue-600 to-cyan-400'
                    }`}
                    style={{ height: `${Math.max(4, m.avgPercent)}%` }}
                  />
                </div>
                <span className="text-[10px] font-semibold text-gray-200 whitespace-nowrap">
                  {m.shortName}{' '}
                  <span className="text-gray-500 font-normal">{m.shortYear}</span>
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Multi-Year Day-by-Day Heatmap */}
        <div className="space-y-3 pt-2 border-t border-white/10">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-gray-200">
              Mappa Giorno per Giorno ({periodRange.shortLabel})
            </span>
            <span className="text-[10px] text-gray-400">Tocca un quadratino</span>
          </div>

          <div className="space-y-2.5">
            {annualMonths.map((m, idx) => (
              <React.Fragment key={m.key}>
                {yearScope === 'all' && (idx === 0 || m.isYearStart) && (
                  <div className="flex items-center gap-2 pt-1">
                    <span className="text-[10px] font-black uppercase tracking-wider text-cyan-300">
                      Anno {m.year}
                    </span>
                    <div className="h-px flex-1 bg-white/10" />
                  </div>
                )}

                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-semibold text-gray-300">
                      {m.name} {m.year}
                      {m.isFirstMonthOfRoutine ? ` (dal ${startParts.day})` : ''}
                    </span>
                    <span className="text-gray-400 tabular-nums">
                      {m.completedChecks}/{m.possibleChecks} ({m.avgPercent}%)
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-1">
                    {m.days.map((d) => {
                      const isSelected = d.iso === selectedMapDayIso;
                      let colorClass = 'bg-[#171C26] border-white/10';
                      if (d.isFuture) {
                        colorClass = 'bg-[#0E1219] border-white/5 opacity-45';
                      } else if (d.percent === 100) {
                        colorClass = 'bg-[#3B82F6] border-[#60A5FA]';
                      } else if (d.percent >= 70) {
                        colorClass = 'bg-blue-500/65 border-blue-400/60';
                      } else if (d.percent >= 35) {
                        colorClass = 'bg-blue-500/35 border-blue-400/40';
                      } else if (d.percent > 0) {
                        colorClass = 'bg-blue-500/15 border-blue-400/25';
                      }

                      return (
                        <button
                          key={d.iso}
                          type="button"
                          onClick={() => setSelectedMapDayIso(d.iso)}
                          title={`${d.day} ${m.shortName} ${m.year}: ${
                            d.isFuture ? 'Futuro' : `${d.percent}%`
                          }`}
                          className={`w-5 h-5 rounded-[5px] border text-[8px] font-bold tabular-nums flex items-center justify-center cursor-pointer transition-transform active:scale-90 ${colorClass} ${
                            d.isToday ? 'ring-1 ring-cyan-300' : ''
                          } ${isSelected ? 'ring-2 ring-white' : ''}`}
                        >
                          <span className={d.isFuture ? 'text-gray-600' : 'text-white/80'}>
                            {d.day}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </React.Fragment>
            ))}
          </div>

          {/* Selected Heatmap Day Footer */}
          <div className="p-2.5 rounded-xl bg-black/50 border border-white/10 flex items-center justify-between gap-2 text-xs">
            <div>
              <span className="text-gray-400">Giorno: </span>
              <strong className="text-white tabular-nums">
                {formatShortDateIt(selectedMapDayIso)}
              </strong>
              <span className="text-gray-400"> · </span>
              <strong className="text-blue-300 tabular-nums">
                {selectedDayStats.isFuture
                  ? 'Futuro'
                  : `${selectedDayStats.completedCount}/${selectedDayStats.activeCount} (${selectedDayStats.percent}%)`}
              </strong>
            </div>

            {selectedMapDayIso <= todayIso && (
              <button
                type="button"
                onClick={() => onSelectDateForTodayView(selectedMapDayIso)}
                className="px-2.5 py-1 rounded-lg bg-blue-500/20 border border-blue-400/40 text-blue-200 text-[11px] font-semibold cursor-pointer whitespace-nowrap shrink-0"
              >
                Modifica giorno →
              </button>
            )}
          </div>
        </div>

        {/* Per-Habit Consistency */}
        <div className="space-y-2 pt-2 border-t border-white/10">
          <div className="text-xs font-semibold text-gray-200">
            Costanza Per Abitudine ({periodRange.shortLabel})
          </div>
          <div className="space-y-2">
            {perHabitAnnualStats.map(({ habit, done, scheduled, percent }) => {
              const isGym = Boolean(habit.activeDaysOfWeek && habit.activeDaysOfWeek.length > 0);
              return (
                <div key={habit.id} className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className={`font-medium ${isGym ? 'text-blue-300' : 'text-gray-200'}`}>
                      {habit.title} {isGym ? '(Lun·Mer·Ven)' : ''}
                    </span>
                    <span className="text-gray-400 tabular-nums">
                      {done}/{scheduled} gg · <strong className="text-white">{percent}%</strong>
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-black/60 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${isGym ? 'bg-blue-400' : 'bg-emerald-400'}`}
                      style={{ width: `${percent}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
