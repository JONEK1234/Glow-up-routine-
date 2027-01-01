import React, { useState, useMemo, useRef, useEffect } from 'react';
import { ChecklistItem, HabitHistoryMap } from '../../types';
import {
  MONTHS_IT,
  MONTHS_SHORT_IT,
  WEEKDAY_SHORT_IT,
  getDaysInMonth,
  getDayOfWeekFromIso,
  isHabitScheduledForIso,
  getDayCompletionStats,
  getHabitMonthlyPercent,
  getTodayLocalIso
} from '../../utils/habitTracker';
import { ChevronLeft, ChevronRight, Check, BarChart3, CalendarDays, Dumbbell, ShowerHead, BookOpen, Languages } from 'lucide-react';

interface ChecklistMonthlySectionProps {
  habits: ChecklistItem[];
  history: HabitHistoryMap;
  onToggleCell: (dateIso: string, habitId: string) => void;
  onSelectDateForTodayView: (dateIso: string) => void;
}

type BottomSubTab = 'chart' | 'calendar';

export const ChecklistMonthlySection: React.FC<ChecklistMonthlySectionProps> = ({
  habits,
  history,
  onToggleCell,
  onSelectDateForTodayView
}) => {
  const [todayIso, setTodayIso] = useState<string>(() => getTodayLocalIso());
  const prevTodayIsoRef = useRef<string>(todayIso);
  const todayParts = useMemo(() => {
    const [y, m, d] = todayIso.split('-').map((n) => parseInt(n, 10));
    return { year: y, month0: m - 1, day: d };
  }, [todayIso]);

  const [viewYear, setViewYear] = useState<number>(todayParts.year);
  const [viewMonth0, setViewMonth0] = useState<number>(todayParts.month0);
  const [bottomTab, setBottomTab] = useState<BottomSubTab>('chart');
  const [selectedDayIso, setSelectedDayIso] = useState<string>(todayIso);
  const [chartHabitId, setChartHabitId] = useState<string>('all');

  useEffect(() => {
    const handleDayRollover = () => {
      const fresh = getTodayLocalIso();
      if (fresh !== prevTodayIsoRef.current) {
        const oldIso = prevTodayIsoRef.current;
        const [oldY, oldM] = oldIso.split('-').map((n) => parseInt(n, 10));
        const [newY, newM] = fresh.split('-').map((n) => parseInt(n, 10));
        prevTodayIsoRef.current = fresh;
        setTodayIso(fresh);
        setSelectedDayIso((curr) => (curr === oldIso ? fresh : curr));
        setViewYear((currY) => (currY === oldY && newY !== oldY ? newY : currY));
        setViewMonth0((currM) => (currM === oldM - 1 && newM - 1 !== oldM - 1 ? newM - 1 : currM));
      }
    };
    window.addEventListener('glowup-day-changed', handleDayRollover);
    window.addEventListener('glowup-data-restored', handleDayRollover);
    return () => {
      window.removeEventListener('glowup-day-changed', handleDayRollover);
      window.removeEventListener('glowup-data-restored', handleDayRollover);
    };
  }, []);

  const matrixScrollRef = useRef<HTMLDivElement>(null);
  const chartScrollRef = useRef<HTMLDivElement>(null);

  const daysInMonth = useMemo(() => getDaysInMonth(viewYear, viewMonth0), [viewYear, viewMonth0]);

  const dayList = useMemo(() => {
    const list: {
      day: number;
      iso: string;
      dow: number;
      weekdayLetter: string;
      isToday: boolean;
      isFuture: boolean;
      isGymDay: boolean;
    }[] = [];
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${viewYear}-${String(viewMonth0 + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const dow = getDayOfWeekFromIso(iso);
      list.push({
        day: d,
        iso,
        dow,
        weekdayLetter: WEEKDAY_SHORT_IT[dow],
        isToday: iso === todayIso,
        isFuture: iso > todayIso,
        isGymDay: dow === 1 || dow === 3 || dow === 5
      });
    }
    return list;
  }, [daysInMonth, viewYear, viewMonth0, todayIso]);

  // Auto-scroll matrix & chart near today when viewing current month
  useEffect(() => {
    const isCurrentMonth = viewYear === todayParts.year && viewMonth0 === todayParts.month0;
    const targetDay = isCurrentMonth ? Math.max(1, todayParts.day - 4) : 1;
    const scrollPx = Math.max(0, (targetDay - 1) * 30);

    if (matrixScrollRef.current) {
      matrixScrollRef.current.scrollTo({ left: scrollPx, behavior: 'smooth' });
    }
    if (chartScrollRef.current) {
      chartScrollRef.current.scrollTo({ left: Math.max(0, (targetDay - 1) * 28), behavior: 'smooth' });
    }
  }, [viewYear, viewMonth0, todayParts]);

  const handlePrevMonth = () => {
    if (viewMonth0 === 0) {
      setViewYear((y) => y - 1);
      setViewMonth0(11);
    } else {
      setViewMonth0((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth0 === 11) {
      setViewYear((y) => y + 1);
      setViewMonth0(0);
    } else {
      setViewMonth0((m) => m + 1);
    }
  };

  const handleJumpToday = () => {
    setViewYear(todayParts.year);
    setViewMonth0(todayParts.month0);
    setSelectedDayIso(todayIso);
  };

  // Monthly habit stats
  const habitStatsMap = useMemo(() => {
    const map: Record<string, { completedDays: number; scheduledElapsedDays: number; percent: number }> = {};
    for (const h of habits) {
      map[h.id] = getHabitMonthlyPercent(h, viewYear, viewMonth0, history, todayIso);
    }
    return map;
  }, [habits, viewYear, viewMonth0, history, todayIso]);

  // Daily series for the smooth line chart
  const dailySeries = useMemo(() => {
    return dayList.map((d) => {
      if (chartHabitId === 'all') {
        const stats = getDayCompletionStats(d.iso, habits, history, todayIso);
        return {
          ...d,
          percent: stats.percent,
          completedCount: stats.completedCount,
          activeCount: stats.activeCount,
          applicable: true
        };
      }
      const targetHabit = habits.find((h) => h.id === chartHabitId);
      if (!targetHabit) {
        return { ...d, percent: 0, completedCount: 0, activeCount: 0, applicable: true };
      }
      const applicable = isHabitScheduledForIso(targetHabit, d.iso);
      const done = !d.isFuture && applicable && Boolean(history[d.iso]?.[targetHabit.id]);
      return {
        ...d,
        percent: done ? 100 : 0,
        completedCount: done ? 1 : 0,
        activeCount: applicable ? 1 : 0,
        applicable
      };
    });
  }, [dayList, habits, history, todayIso, chartHabitId]);

  // Overall monthly summary across elapsed days
  const monthlySummary = useMemo(() => {
    let totalDone = 0;
    let totalPossible = 0;
    for (const d of dayList) {
      if (d.isFuture) continue;
      const stats = getDayCompletionStats(d.iso, habits, history, todayIso);
      totalDone += stats.completedCount;
      totalPossible += stats.activeCount;
    }
    const percent =
      totalPossible > 0 ? Math.min(100, Math.round((totalDone / totalPossible) * 100)) : 0;
    return { totalDone, totalPossible, percent };
  }, [dayList, habits, history, todayIso]);

  // Build smooth SVG path (Catmull-Rom -> cubic Bezier clamped [0..100])
  const chartGeometry = useMemo(() => {
    const colWidth = 28;
    const padLeft = 18;
    const padRight = 18;
    const width = Math.max(360, padLeft + padRight + (dailySeries.length - 1) * colWidth);
    const padTop = 20;
    const padBottom = 26;
    const plotHeight = 148;
    const height = padTop + plotHeight + padBottom;

    // 120% top scale just like the screenshot (0%, 30%, 60%, 90%, 120%)
    const valueToY = (pct: number) => {
      const clamped = Math.max(0, Math.min(120, pct));
      return padTop + plotHeight * (1 - clamped / 120);
    };

    const points = dailySeries.map((pt, idx) => ({
      x: padLeft + idx * colWidth,
      y: valueToY(pt.percent),
      ...pt
    }));

    let linePath = '';
    if (points.length > 0) {
      linePath = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
      for (let i = 0; i < points.length - 1; i++) {
        const p0 = points[Math.max(0, i - 1)];
        const p1 = points[i];
        const p2 = points[i + 1];
        const p3 = points[Math.min(points.length - 1, i + 2)];

        const cp1x = p1.x + (p2.x - p0.x) / 6;
        const cp1y = Math.max(valueToY(104), Math.min(valueToY(0), p1.y + (p2.y - p0.y) / 6));
        const cp2x = p2.x - (p3.x - p1.x) / 6;
        const cp2y = Math.max(valueToY(104), Math.min(valueToY(0), p2.y - (p3.y - p1.y) / 6));

        linePath += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
      }
    }

    const baseY = valueToY(0);
    const areaPath =
      points.length > 0
        ? `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${baseY.toFixed(1)} L ${points[0].x.toFixed(1)} ${baseY.toFixed(1)} Z`
        : '';

    return { width, height, padTop, plotHeight, baseY, valueToY, points, linePath, areaPath };
  }, [dailySeries]);

  // Calendar grid (Monday-first)
  const calendarCells = useMemo(() => {
    const firstDow = getDayOfWeekFromIso(`${viewYear}-${String(viewMonth0 + 1).padStart(2, '0')}-01`);
    // Convert Sunday=0..Saturday=6 into Monday=0..Sunday=6
    const offset = (firstDow + 6) % 7;
    const blanks = Array.from({ length: offset }, () => null);
    return [...blanks, ...dayList];
  }, [dayList, viewYear, viewMonth0]);

  const inspectedStats = useMemo(
    () => getDayCompletionStats(selectedDayIso, habits, history, todayIso),
    [selectedDayIso, habits, history, todayIso]
  );

  return (
    <div className="space-y-4">
      {/* Month Navigator Header */}
      <div className="p-3.5 rounded-2xl bg-[#15181E] border border-white/10 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handlePrevMonth}
            aria-label="Mese precedente"
            className="min-w-[40px] min-h-[40px] rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 flex items-center justify-center text-gray-200 active:scale-95 transition-all cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          <div className="px-2">
            <h3 className="text-sm font-bold text-white tracking-tight">
              {MONTHS_IT[viewMonth0]} {viewYear}
            </h3>
            <p className="text-[11px] text-gray-400 tabular-nums">
              Media mese: <span className="text-blue-400 font-semibold">{monthlySummary.percent}%</span> · {monthlySummary.totalDone}/{monthlySummary.totalPossible}
            </p>
          </div>

          <button
            type="button"
            onClick={handleNextMonth}
            aria-label="Mese successivo"
            className="min-w-[40px] min-h-[40px] rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 flex items-center justify-center text-gray-200 active:scale-95 transition-all cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        <button
          type="button"
          onClick={handleJumpToday}
          className="px-3 py-2 rounded-xl bg-blue-500/15 hover:bg-blue-500/25 border border-blue-400/40 text-blue-300 text-xs font-semibold whitespace-nowrap shrink-0 active:scale-95 transition-all cursor-pointer"
        >
          Oggi
        </button>
      </div>

      {/* =================================================================== */}
      {/* NOTION-STYLE HABIT MATRIX TABLE (Blue Squares + Right % Rings)      */}
      {/* =================================================================== */}
      <div className="rounded-2xl bg-[#12161F] border border-white/10 overflow-hidden">
        <div className="px-3.5 py-2.5 border-b border-white/10 flex items-center justify-between gap-2 bg-[#161B26]">
          <div className="text-xs font-semibold text-white">
            Matrice Mensile Quadratini
          </div>
          <span className="text-[11px] text-gray-400">
            Tocca un quadratino per completarlo
          </span>
        </div>

        <div ref={matrixScrollRef} className="overflow-x-auto relative">
          <div className="inline-block min-w-full align-top">
            {/* Header Row: Habit Name | Days 1..31 | % Ring */}
            <div className="flex items-center border-b border-white/10 bg-[#141822]">
              <div className="sticky left-0 z-20 w-[124px] shrink-0 px-3 py-2 bg-[#141822] border-r border-white/10 text-[11px] font-semibold text-gray-400">
                Abitudine
              </div>

              <div className="flex items-center px-1.5 py-1.5 gap-1">
                {dayList.map((d) => (
                  <button
                    key={d.iso}
                    type="button"
                    onClick={() => setSelectedDayIso(d.iso)}
                    title={`${d.day} ${MONTHS_SHORT_IT[viewMonth0]}`}
                    className={`w-[26px] shrink-0 py-1 rounded-lg flex flex-col items-center justify-center transition-colors cursor-pointer ${
                      d.isToday
                        ? 'bg-blue-500 text-white font-bold'
                        : d.iso === selectedDayIso
                        ? 'bg-white/15 text-white'
                        : d.isFuture
                        ? 'text-gray-600'
                        : 'text-gray-300 hover:bg-white/5'
                    }`}
                  >
                    <span className="text-[9px] leading-none opacity-80">{d.weekdayLetter}</span>
                    <span className="text-[11px] leading-tight tabular-nums font-semibold mt-0.5">
                      {d.day}
                    </span>
                  </button>
                ))}
              </div>

              <div className="sticky right-0 z-20 w-[62px] shrink-0 px-2 py-2 bg-[#141822] border-l border-white/10 text-right text-[11px] font-semibold text-gray-400">
                Progr.
              </div>
            </div>

            {/* Rows per Habit */}
            {habits.map((habit) => {
              const isGym = Boolean(habit.activeDaysOfWeek && habit.activeDaysOfWeek.length > 0);
              const isEnglishMini = habit.id === 'h_english_immersion';
              const isRead = habit.id === 'h_read_10_pages';
              const isOptional = Boolean(
                habit.isOptional || habit.id === 'h_cold_shower' || isEnglishMini
              );
              const rowStat = habitStatsMap[habit.id] || { completedDays: 0, scheduledElapsedDays: 0, percent: 0 };
              const ringCircumference = 44; // r=7 => 2*pi*7 ~= 43.98
              const ringOffset = ringCircumference - (ringCircumference * rowStat.percent) / 100;

              return (
                <div
                  key={habit.id}
                  className="flex items-center border-b border-white/5 last:border-b-0 hover:bg-white/[0.02]"
                >
                  {/* Sticky Habit Label */}
                  <div className="sticky left-0 z-10 w-[124px] shrink-0 px-3 py-2.5 bg-[#12161F] border-r border-white/10">
                    <div className="flex items-center gap-1.5">
                      {isGym && <Dumbbell className="w-3 h-3 text-blue-400 shrink-0" />}
                      {isRead && <BookOpen className="w-3 h-3 text-amber-300 shrink-0" />}
                      {isEnglishMini ? (
                        <Languages className="w-3 h-3 text-cyan-300 shrink-0" />
                      ) : (
                        isOptional && <ShowerHead className="w-3 h-3 text-cyan-300 shrink-0" />
                      )}
                      <span
                        className={`text-[11px] font-semibold leading-tight truncate ${
                          isGym ? 'text-blue-300' : isOptional ? 'text-cyan-200' : 'text-gray-100'
                        }`}
                        title={habit.title}
                      >
                        {habit.title}
                      </span>
                    </div>
                    {isGym && (
                      <span className="text-[9px] text-blue-400/80 block leading-tight mt-0.5">
                        Lun · Mer · Ven
                      </span>
                    )}
                    {isOptional && (
                      <span className="text-[9px] text-cyan-300/80 block leading-tight mt-0.5">
                        Extra opzionale
                      </span>
                    )}
                  </div>

                  {/* Day Squares */}
                  <div className="flex items-center px-1.5 py-2 gap-1">
                    {dayList.map((d) => {
                      const scheduled = isHabitScheduledForIso(habit, d.iso);
                      const checked = scheduled && Boolean(history[d.iso]?.[habit.id]);

                      if (!scheduled) {
                        return (
                          <div
                            key={d.iso}
                            className="w-[26px] h-[26px] shrink-0 flex items-center justify-center"
                            title="Giorno di riposo (valido solo Lun · Mer · Ven)"
                          >
                            <span className="w-1.5 h-0.5 rounded-full bg-gray-700" />
                          </div>
                        );
                      }

                      return (
                        <button
                          key={d.iso}
                          type="button"
                          disabled={d.isFuture}
                          onClick={() => {
                            setSelectedDayIso(d.iso);
                            onToggleCell(d.iso, habit.id);
                          }}
                          aria-label={`${habit.title} ${d.day} ${MONTHS_IT[viewMonth0]}`}
                          className={`w-[26px] h-[26px] shrink-0 rounded-[6px] border flex items-center justify-center transition-all ${
                            d.isFuture
                              ? 'bg-[#0E1219] border-white/10 opacity-40 cursor-not-allowed'
                              : checked
                              ? 'bg-[#3B82F6] border-[#60A5FA] text-white shadow-[0_0_8px_rgba(59,130,246,0.35)] cursor-pointer active:scale-90'
                              : isGym
                              ? 'bg-[#172133] border-blue-500/40 hover:border-blue-400 cursor-pointer active:scale-90'
                              : 'bg-[#171C26] border-white/20 hover:border-blue-400/70 cursor-pointer active:scale-90'
                          }`}
                        >
                          {checked && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                        </button>
                      );
                    })}
                  </div>

                  {/* Sticky Right % + Mini Green Progress Ring (just like screenshot) */}
                  <div className="sticky right-0 z-10 w-[62px] shrink-0 px-2 py-2 bg-[#12161F] border-l border-white/10 flex items-center justify-end gap-1.5">
                    <span className="text-[11px] font-bold text-gray-200 tabular-nums">
                      {rowStat.percent}%
                    </span>
                    <svg className="w-4 h-4 -rotate-90 shrink-0" viewBox="0 0 18 18">
                      <circle
                        cx="9"
                        cy="9"
                        r="7"
                        stroke="rgba(255,255,255,0.12)"
                        strokeWidth="2.4"
                        fill="transparent"
                      />
                      <circle
                        cx="9"
                        cy="9"
                        r="7"
                        stroke={isGym ? '#3B82F6' : '#22C55E'}
                        strokeWidth="2.4"
                        strokeDasharray={ringCircumference}
                        strokeDashoffset={ringOffset}
                        strokeLinecap="round"
                        fill="transparent"
                      />
                    </svg>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* =================================================================== */}
      {/* BOTTOM SECTION: CHART (Spline Curve 0%-120%) + CALENDAR             */}
      {/* =================================================================== */}
      <div className="rounded-2xl bg-[#12161F] border border-white/10 p-3.5 space-y-3.5">
        {/* Sub-tab Switcher (Chart | Calendar) & Monthly Summary Ring */}
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-1 p-1 rounded-xl bg-black/40 border border-white/10">
            <button
              type="button"
              onClick={() => setBottomTab('chart')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                bottomTab === 'chart'
                  ? 'bg-[#2563EB] text-white'
                  : 'text-gray-400 hover:text-white'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5" />
              <span>Grafico Mensile</span>
            </button>
            <button
              type="button"
              onClick={() => setBottomTab('calendar')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                bottomTab === 'calendar'
                  ? 'bg-[#2563EB] text-white'
                  : 'text-gray-400 hover:text-white'
              }`}
            >
              <CalendarDays className="w-3.5 h-3.5" />
              <span>Calendario</span>
            </button>
          </div>

          <div className="flex items-center gap-2 text-xs">
            <span className="text-gray-400">Media:</span>
            <span className="font-bold text-blue-300 tabular-nums">{monthlySummary.percent}%</span>
          </div>
        </div>

        {bottomTab === 'chart' ? (
          <div className="space-y-3">
            {/* Habit Filter for the Chart */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              <button
                type="button"
                onClick={() => setChartHabitId('all')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold whitespace-nowrap shrink-0 border transition-colors cursor-pointer ${
                  chartHabitId === 'all'
                    ? 'bg-blue-500/20 border-blue-400 text-blue-200'
                    : 'bg-white/5 border-white/10 text-gray-400 hover:text-white'
                }`}
              >
                Tutte (%)
              </button>
              {habits.map((h) => (
                <button
                  key={h.id}
                  type="button"
                  onClick={() => setChartHabitId(h.id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold whitespace-nowrap shrink-0 border transition-colors cursor-pointer ${
                    chartHabitId === h.id
                      ? 'bg-blue-500/20 border-blue-400 text-blue-200'
                      : 'bg-white/5 border-white/10 text-gray-400 hover:text-white'
                  }`}
                >
                  {h.title}
                </button>
              ))}
            </div>

            {/* Fixed Y-axis + Scrollable SVG Spline Chart */}
            <div className="flex items-stretch bg-[#0E121A] rounded-xl border border-white/5 p-2">
              {/* Y-Axis Labels (0%, 30%, 60%, 90%, 120%) */}
              <div className="w-9 shrink-0 relative text-[10px] text-gray-500 tabular-nums select-none">
                {[120, 90, 60, 30, 0].map((tick) => {
                  const topPct =
                    ((chartGeometry.valueToY(tick)) / chartGeometry.height) * 100;
                  return (
                    <span
                      key={tick}
                      style={{ top: `${topPct}%` }}
                      className="absolute right-1.5 -translate-y-1/2"
                    >
                      {tick}%
                    </span>
                  );
                })}
              </div>

              {/* Scrollable Curve Viewport */}
              <div ref={chartScrollRef} className="flex-1 overflow-x-auto">
                <svg
                  width={chartGeometry.width}
                  height={chartGeometry.height}
                  className="block overflow-visible"
                >
                  <defs>
                    <linearGradient id="habitAreaGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#3B82F6" stopOpacity="0.32" />
                      <stop offset="100%" stopColor="#3B82F6" stopOpacity="0.01" />
                    </linearGradient>
                  </defs>

                  {/* Horizontal Gridlines at 0%, 30%, 60%, 90%, 120% */}
                  {[0, 30, 60, 90, 120].map((tick) => {
                    const y = chartGeometry.valueToY(tick);
                    return (
                      <line
                        key={tick}
                        x1={0}
                        y1={y}
                        x2={chartGeometry.width}
                        y2={y}
                        stroke={tick === 0 ? 'rgba(255,255,255,0.16)' : 'rgba(255,255,255,0.06)'}
                        strokeWidth="1"
                      />
                    );
                  })}

                  {/* Smooth Area + Spline Curve */}
                  {chartGeometry.areaPath && (
                    <path d={chartGeometry.areaPath} fill="url(#habitAreaGrad)" />
                  )}
                  {chartGeometry.linePath && (
                    <path
                      d={chartGeometry.linePath}
                      fill="none"
                      stroke="#3B82F6"
                      strokeWidth="2.4"
                      strokeLinecap="round"
                    />
                  )}

                  {/* Points, % Labels & X-axis Day Markers */}
                  {chartGeometry.points.map((pt, idx) => {
                    const isSelected = pt.iso === selectedDayIso;
                    const showLabel =
                      !pt.isFuture &&
                      (pt.percent > 0 || idx === 0 || pt.isToday || isSelected);
                    const showXTick = idx % 2 === 0 || pt.isToday;

                    return (
                      <g
                        key={pt.iso}
                        onClick={() => setSelectedDayIso(pt.iso)}
                        className="cursor-pointer"
                      >
                        {isSelected && (
                          <line
                            x1={pt.x}
                            y1={chartGeometry.padTop}
                            x2={pt.x}
                            y2={chartGeometry.baseY}
                            stroke="rgba(96,165,250,0.45)"
                            strokeDasharray="3 3"
                          />
                        )}

                        <circle
                          cx={pt.x}
                          cy={pt.y}
                          r={isSelected || pt.isToday ? 4.2 : 2.8}
                          fill={
                            pt.isFuture
                              ? '#334155'
                              : isSelected
                              ? '#60A5FA'
                              : '#3B82F6'
                          }
                          stroke="#0E121A"
                          strokeWidth="1.5"
                        />

                        {/* Larger invisible hit target */}
                        <circle cx={pt.x} cy={pt.y} r={12} fill="transparent" />

                        {showLabel && (
                          <text
                            x={pt.x}
                            y={pt.y - 8}
                            textAnchor="middle"
                            fontSize="9"
                            fontWeight="700"
                            fill={isSelected ? '#93C5FD' : '#E2E8F0'}
                          >
                            {pt.percent}%
                          </text>
                        )}

                        {pt.isFuture && idx % 3 === 0 && (
                          <text
                            x={pt.x}
                            y={chartGeometry.baseY - 7}
                            textAnchor="middle"
                            fontSize="8.5"
                            fill="#64748B"
                          >
                            0%
                          </text>
                        )}

                        {showXTick && (
                          <text
                            x={pt.x}
                            y={chartGeometry.height - 6}
                            textAnchor="middle"
                            fontSize="9"
                            fontWeight={pt.isToday ? '700' : '500'}
                            fill={pt.isToday ? '#60A5FA' : '#94A3B8'}
                          >
                            {pt.day} {MONTHS_SHORT_IT[viewMonth0]}
                          </text>
                        )}
                      </g>
                    );
                  })}
                </svg>
              </div>
            </div>
          </div>
        ) : (
          /* Calendar View */
          <div className="space-y-2">
            <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-semibold text-gray-400">
              {['Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab', 'Dom'].map((w) => (
                <div key={w} className="py-1">
                  {w}
                </div>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-1.5">
              {calendarCells.map((cell, i) => {
                if (!cell) {
                  return <div key={`blank_${i}`} className="aspect-square" />;
                }
                const stats = getDayCompletionStats(cell.iso, habits, history, todayIso);
                const isSelected = cell.iso === selectedDayIso;

                let bgClass = 'bg-[#171C26] border-white/10 text-gray-300';
                if (cell.isFuture) {
                  bgClass = 'bg-[#0E1219] border-white/5 text-gray-600';
                } else if (stats.percent === 100) {
                  bgClass = 'bg-[#2563EB] border-blue-400 text-white';
                } else if (stats.percent >= 65) {
                  bgClass = 'bg-blue-500/40 border-blue-400/50 text-white';
                } else if (stats.percent > 0) {
                  bgClass = 'bg-blue-500/15 border-blue-500/30 text-blue-200';
                }

                return (
                  <button
                    key={cell.iso}
                    type="button"
                    onClick={() => setSelectedDayIso(cell.iso)}
                    className={`aspect-square rounded-xl border p-1 flex flex-col items-center justify-between transition-all cursor-pointer ${bgClass} ${
                      isSelected ? 'ring-2 ring-cyan-300' : ''
                    }`}
                  >
                    <span className="text-[11px] font-bold tabular-nums leading-none mt-0.5">
                      {cell.day}
                    </span>
                    <span className="text-[9px] tabular-nums opacity-90 leading-none mb-0.5">
                      {cell.isFuture ? '—' : `${stats.percent}%`}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Selected Day Quick Summary + Jump to Day Edit */}
        <div className="pt-2 border-t border-white/10 flex items-center justify-between gap-2 text-xs">
          <div>
            <span className="text-gray-400">Giorno selezionato: </span>
            <strong className="text-white tabular-nums">
              {selectedDayIso.split('-').reverse().join('/')}
            </strong>
            <span className="text-gray-400"> · </span>
            <strong className="text-blue-300 tabular-nums">
              {inspectedStats.isFuture
                ? 'Futuro'
                : `${inspectedStats.completedCount}/${inspectedStats.activeCount} (${inspectedStats.percent}%)`}
            </strong>
          </div>

          {selectedDayIso <= todayIso && (
            <button
              type="button"
              onClick={() => onSelectDateForTodayView(selectedDayIso)}
              className="px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] font-semibold text-cyan-300 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Apri giorno →
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
