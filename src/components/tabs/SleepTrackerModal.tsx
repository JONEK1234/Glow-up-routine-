import React, { useEffect, useMemo, useState } from 'react';
import { SleepEntry, SleepLogState } from '../../types';
import {
  DEFAULT_SLEEP_TARGET_MINUTES,
  buildSleepEntryFromTimes,
  formatClockFromMinutesOfDay,
  formatClockFromMs,
  formatDurationHm,
  getSleepStats,
  isSleepFromPreviousDay
} from '../../utils/sleepTracker';
import {
  MONTHS_IT,
  MONTHS_SHORT_IT,
  WEEKDAY_SHORT_IT,
  addDaysIso,
  formatFullDateIt,
  formatShortDateIt,
  getDaysInMonth,
  getDayOfWeekFromIso,
  getTodayLocalIso,
  parseIsoParts
} from '../../utils/habitTracker';
import {
  BarChart3,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Moon,
  Sparkles,
  Sun,
  Trash2,
  X
} from 'lucide-react';

interface SleepTrackerModalProps {
  isOpen: boolean;
  onClose: () => void;
  sleepLog: SleepLogState;
  initialDateIso?: string;
  onSaveEntry: (entry: SleepEntry) => void;
  onDeleteEntry: (dateIso: string) => void;
}

export const SleepTrackerModal: React.FC<SleepTrackerModalProps> = ({
  isOpen,
  onClose,
  sleepLog,
  initialDateIso,
  onSaveEntry,
  onDeleteEntry
}) => {
  const todayIso = getTodayLocalIso();
  const [selectedDateIso, setSelectedDateIso] = useState<string>(initialDateIso || todayIso);
  const [chartWindow, setChartWindow] = useState<14 | 30>(14);

  const selectedParts = parseIsoParts(selectedDateIso) || { year: 2027, month: 1, day: 1 };
  const [viewYear, setViewYear] = useState<number>(selectedParts.year);
  const [viewMonth0, setViewMonth0] = useState<number>(selectedParts.month - 1);

  const [bedTimeDraft, setBedTimeDraft] = useState<string>('23:30');
  const [bedIsPrevDayDraft, setBedIsPrevDayDraft] = useState<boolean>(true);
  const [wakeTimeDraft, setWakeTimeDraft] = useState<string>('07:30');
  const [savedFeedback, setSavedFeedback] = useState<string | null>(null);

  const targetMinutes = sleepLog.targetMinutes || DEFAULT_SLEEP_TARGET_MINUTES;

  // Reset selected date when opening
  useEffect(() => {
    if (!isOpen) return;
    const targetIso = initialDateIso || todayIso;
    setSelectedDateIso(targetIso);
    const p = parseIsoParts(targetIso);
    if (p) {
      setViewYear(p.year);
      setViewMonth0(p.month - 1);
    }
    setSavedFeedback(null);
  }, [isOpen, initialDateIso, todayIso]);

  // Sync draft form fields with selected day's entry
  useEffect(() => {
    const entry = sleepLog.entries[selectedDateIso];
    if (entry) {
      setBedTimeDraft(formatClockFromMs(entry.sleepStartMs));
      setBedIsPrevDayDraft(isSleepFromPreviousDay(entry));
      setWakeTimeDraft(formatClockFromMs(entry.wakeAtMs));
    } else {
      setBedTimeDraft('23:30');
      setBedIsPrevDayDraft(true);
      setWakeTimeDraft('07:30');
    }
  }, [selectedDateIso, sleepLog.entries]);

  const stats = useMemo(() => getSleepStats(sleepLog, todayIso), [sleepLog, todayIso]);
  const selectedEntry = sleepLog.entries[selectedDateIso];

  const previewEntry = useMemo(
    () =>
      buildSleepEntryFromTimes(selectedDateIso, bedTimeDraft, bedIsPrevDayDraft, wakeTimeDraft, {
        isManual: true,
        isAutoDetected: false
      }),
    [selectedDateIso, bedTimeDraft, bedIsPrevDayDraft, wakeTimeDraft]
  );

  // Bar chart days (last 14 or 30 days up to todayIso)
  const chartDays = useMemo(() => {
    const list: { iso: string; label: string; dayNum: number; entry?: SleepEntry }[] = [];
    for (let i = chartWindow - 1; i >= 0; i--) {
      const iso = addDaysIso(todayIso, -i);
      const p = parseIsoParts(iso);
      list.push({
        iso,
        label: p ? `${p.day} ${MONTHS_SHORT_IT[p.month - 1]}` : iso,
        dayNum: p ? p.day : 0,
        entry: sleepLog.entries[iso]
      });
    }
    return list;
  }, [chartWindow, todayIso, sleepLog.entries]);

  // Monthly heatmap squares ("quadratini")
  const monthGrid = useMemo(() => {
    const totalDays = getDaysInMonth(viewYear, viewMonth0);
    const items: {
      iso: string;
      day: number;
      weekdayLabel: string;
      entry?: SleepEntry;
      isFuture: boolean;
      isToday: boolean;
    }[] = [];
    let loggedCount = 0;
    let sumMin = 0;
    let hitCount = 0;

    for (let d = 1; d <= totalDays; d++) {
      const iso = `${viewYear}-${String(viewMonth0 + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const dow = getDayOfWeekFromIso(iso);
      const entry = sleepLog.entries[iso];
      if (entry && iso <= todayIso) {
        loggedCount += 1;
        sumMin += entry.durationMinutes;
        if (entry.durationMinutes >= targetMinutes) hitCount += 1;
      }
      items.push({
        iso,
        day: d,
        weekdayLabel: WEEKDAY_SHORT_IT[dow],
        entry,
        isFuture: iso > todayIso,
        isToday: iso === todayIso
      });
    }

    return {
      items,
      loggedCount,
      avgMinutes: loggedCount > 0 ? Math.round(sumMin / loggedCount) : null,
      hitCount
    };
  }, [viewYear, viewMonth0, sleepLog.entries, todayIso, targetMinutes]);

  const recentEntries = useMemo(() => {
    const entries: SleepEntry[] = Object.values(sleepLog.entries);
    return entries
      .filter((e) => e && e.dateIso <= todayIso)
      .sort((a, b) => b.dateIso.localeCompare(a.dateIso))
      .slice(0, 14);
  }, [sleepLog.entries, todayIso]);

  if (!isOpen) return null;

  const shiftMonth = (delta: number) => {
    const d = new Date(viewYear, viewMonth0 + delta, 1);
    setViewYear(d.getFullYear());
    setViewMonth0(d.getMonth());
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!previewEntry) return;
    onSaveEntry(previewEntry);
    const hitsGoal = previewEntry.durationMinutes >= targetMinutes;
    setSavedFeedback(
      hitsGoal
        ? `Salvato (${formatDurationHm(previewEntry.durationMinutes)}) · Spunta 8+ ore attivata`
        : `Salvato (${formatDurationHm(previewEntry.durationMinutes)}) · Sotto le 8 ore`
    );
    window.setTimeout(() => setSavedFeedback(null), 3200);
  };

  const handleSelectDate = (iso: string) => {
    setSelectedDateIso(iso);
    const p = parseIsoParts(iso);
    if (p) {
      setViewYear(p.year);
      setViewMonth0(p.month - 1);
    }
    setSavedFeedback(null);
  };

  const maxChartMin = 11 * 60; // 11h scale ceiling
  const targetLineBottomPct = Math.round((targetMinutes / maxChartMin) * 100);

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex justify-center animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md h-full bg-[#0B0F17] border-x border-white/10 flex flex-col overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 pt-3.5 pb-3 border-b border-white/10 bg-[#0B0F17]/95 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-indigo-500/20 border border-indigo-400/40 flex items-center justify-center shrink-0">
              <Moon className="w-5 h-5 text-indigo-300" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-extrabold text-white tracking-tight truncate">
                Log del Sonno
              </h2>
              <p className="text-[11px] font-semibold text-indigo-300 truncate">
                Obiettivo: 8+ ore · Tracciamento auto &amp; manuale
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Chiudi Log del Sonno"
            className="w-10 h-10 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 flex items-center justify-center text-gray-300 hover:text-white cursor-pointer shrink-0 active:scale-95 transition-all"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 py-4 space-y-4 pb-20">
          {/* 1. DAY SELECTOR & EDITABLE SLEEP CARD */}
          <section className="p-4 rounded-3xl bg-[#15181E] border border-indigo-500/30 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => handleSelectDate(addDaysIso(selectedDateIso, -1))}
                aria-label="Giorno precedente"
                className="w-9 h-9 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 flex items-center justify-center text-gray-200 cursor-pointer shrink-0"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>

              <div className="text-center min-w-0">
                <div className="text-xs font-extrabold text-white truncate">
                  {selectedDateIso === todayIso ? 'Sonno di Oggi' : `Sonno · ${formatShortDateIt(selectedDateIso)}`}
                </div>
                <div className="text-[10px] text-indigo-300 font-medium truncate">
                  {formatFullDateIt(selectedDateIso)}
                </div>
              </div>

              <button
                type="button"
                disabled={selectedDateIso >= todayIso}
                onClick={() => handleSelectDate(addDaysIso(selectedDateIso, 1))}
                aria-label="Giorno successivo"
                className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${
                  selectedDateIso >= todayIso
                    ? 'bg-white/[0.02] border-white/5 text-gray-600 cursor-not-allowed'
                    : 'bg-white/5 hover:bg-white/10 border-white/10 text-gray-200 cursor-pointer'
                }`}
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            {/* Duration Summary Banner */}
            <div
              className={`p-3 rounded-2xl border flex items-center justify-between gap-3 ${
                selectedEntry
                  ? selectedEntry.durationMinutes >= targetMinutes
                    ? 'bg-emerald-500/10 border-emerald-400/40'
                    : selectedEntry.durationMinutes >= 420
                    ? 'bg-cyan-500/10 border-cyan-400/35'
                    : 'bg-amber-500/10 border-amber-400/35'
                  : 'bg-black/40 border-white/10'
              }`}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span
                    className={`text-2xl font-black tabular-nums leading-none ${
                      selectedEntry
                        ? selectedEntry.durationMinutes >= targetMinutes
                          ? 'text-emerald-300'
                          : selectedEntry.durationMinutes >= 420
                          ? 'text-cyan-300'
                          : 'text-amber-300'
                        : 'text-gray-400'
                    }`}
                  >
                    {selectedEntry ? formatDurationHm(selectedEntry.durationMinutes) : '--'}
                  </span>
                  {selectedEntry && (
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-md border ${
                        selectedEntry.durationMinutes >= targetMinutes
                          ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/40'
                          : 'bg-amber-500/20 text-amber-200 border-amber-400/40'
                      }`}
                    >
                      {selectedEntry.durationMinutes >= targetMinutes ? '✓ ≥ 8h' : '< 8h'}
                    </span>
                  )}
                </div>

                <div className="text-[11px] text-gray-300 mt-1 flex items-center gap-1.5">
                  {selectedEntry ? (
                    <>
                      <Clock className="w-3 h-3 text-indigo-300 shrink-0" />
                      <span className="tabular-nums">
                        {formatClockFromMs(selectedEntry.sleepStartMs)} →{' '}
                        {formatClockFromMs(selectedEntry.wakeAtMs)}
                      </span>
                      <span className="text-[10px] text-gray-400">
                        · {selectedEntry.isManual ? 'Manuale' : 'Auto'}
                      </span>
                    </>
                  ) : (
                    <span className="text-gray-400">
                      Nessun orario registrato — inserisci o modifica qui sotto
                    </span>
                  )}
                </div>
              </div>

              {selectedEntry && (
                <button
                  type="button"
                  onClick={() => onDeleteEntry(selectedDateIso)}
                  title="Elimina registrazione"
                  className="p-2 rounded-xl bg-white/5 hover:bg-rose-500/15 border border-white/10 text-gray-400 hover:text-rose-300 cursor-pointer shrink-0"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>

            {/* Edit Form (always ready so you can override auto time anytime) */}
            <form onSubmit={handleSave} className="space-y-2.5">
              <div className="grid grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <label className="text-[10px] font-bold uppercase tracking-wider text-gray-400 flex items-center gap-1">
                    <Moon className="w-3 h-3 text-indigo-300" />
                    <span>Addormentato</span>
                  </label>
                  <input
                    type="time"
                    value={bedTimeDraft}
                    onChange={(e) => setBedTimeDraft(e.target.value)}
                    className="w-full py-2 px-2.5 rounded-xl bg-black/50 border border-white/15 text-white text-sm font-bold tabular-nums focus:outline-none focus:border-indigo-400"
                  />
                  <div className="grid grid-cols-2 gap-1">
                    <button
                      type="button"
                      onClick={() => setBedIsPrevDayDraft(true)}
                      className={`py-1 rounded-lg text-[9px] font-bold border transition-all cursor-pointer ${
                        bedIsPrevDayDraft
                          ? 'bg-indigo-500/25 border-indigo-400/50 text-indigo-200'
                          : 'bg-white/[0.03] border-white/10 text-gray-400'
                      }`}
                    >
                      Sera prima
                    </button>
                    <button
                      type="button"
                      onClick={() => setBedIsPrevDayDraft(false)}
                      className={`py-1 rounded-lg text-[9px] font-bold border transition-all cursor-pointer ${
                        !bedIsPrevDayDraft
                          ? 'bg-indigo-500/25 border-indigo-400/50 text-indigo-200'
                          : 'bg-white/[0.03] border-white/10 text-gray-400'
                      }`}
                    >
                      Notte/Oggi
                    </button>
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-bold uppercase tracking-wider text-gray-400 flex items-center gap-1">
                    <Sun className="w-3 h-3 text-amber-300" />
                    <span>Sveglia</span>
                  </label>
                  <input
                    type="time"
                    value={wakeTimeDraft}
                    onChange={(e) => setWakeTimeDraft(e.target.value)}
                    className="w-full py-2 px-2.5 rounded-xl bg-black/50 border border-white/15 text-white text-sm font-bold tabular-nums focus:outline-none focus:border-amber-400"
                  />
                  <div className="py-1 px-2 rounded-lg bg-black/40 border border-white/5 text-center text-[10px] font-bold text-gray-300 tabular-nums">
                    Totale:{' '}
                    <span
                      className={
                        previewEntry
                          ? previewEntry.durationMinutes >= targetMinutes
                            ? 'text-emerald-300'
                            : 'text-amber-300'
                          : 'text-gray-500'
                      }
                    >
                      {previewEntry ? formatDurationHm(previewEntry.durationMinutes) : '--'}
                    </span>
                  </div>
                </div>
              </div>

              <button
                type="submit"
                disabled={!previewEntry}
                className="w-full min-h-[40px] rounded-xl bg-indigo-500 hover:bg-indigo-400 disabled:opacity-40 text-white font-extrabold text-xs flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.98] transition-all"
              >
                <Check className="w-4 h-4 stroke-[2.5]" />
                <span>
                  Salva Orario {previewEntry ? `(${formatDurationHm(previewEntry.durationMinutes)})` : ''}
                </span>
              </button>

              {savedFeedback && (
                <div className="text-center text-[11px] font-bold text-emerald-300 animate-in fade-in duration-150">
                  {savedFeedback}
                </div>
              )}
            </form>
          </section>

          {/* 2. SUMMARY STATS & AVERAGES */}
          <section className="grid grid-cols-2 gap-2.5">
            <div className="p-3 rounded-2xl bg-[#15181E] border border-white/10">
              <span className="text-[10px] font-semibold text-gray-400 block">
                Media 7 giorni
              </span>
              <strong className="text-lg font-black text-indigo-300 tabular-nums">
                {stats.avg7Minutes !== null ? formatDurationHm(stats.avg7Minutes) : '--'}
              </strong>
              <span className="text-[10px] text-gray-500 block mt-0.5 tabular-nums">
                su {stats.entries7Count} {stats.entries7Count === 1 ? 'notte' : 'notti'}
              </span>
            </div>

            <div className="p-3 rounded-2xl bg-[#15181E] border border-white/10">
              <span className="text-[10px] font-semibold text-gray-400 block">
                Media 30 giorni
              </span>
              <strong className="text-lg font-black text-cyan-300 tabular-nums">
                {stats.avg30Minutes !== null ? formatDurationHm(stats.avg30Minutes) : '--'}
              </strong>
              <span className="text-[10px] text-gray-500 block mt-0.5 tabular-nums">
                su {stats.entries30Count} {stats.entries30Count === 1 ? 'notte' : 'notti'}
              </span>
            </div>

            <div className="p-3 rounded-2xl bg-[#15181E] border border-white/10">
              <span className="text-[10px] font-semibold text-gray-400 block">
                Orari Medi
              </span>
              <div className="text-xs font-extrabold text-white tabular-nums mt-1 flex items-center gap-1">
                <span className="text-indigo-300">
                  {stats.avgBedtimeMinutes !== null
                    ? formatClockFromMinutesOfDay(stats.avgBedtimeMinutes)
                    : '--:--'}
                </span>
                <span className="text-gray-500">→</span>
                <span className="text-amber-300">
                  {stats.avgWakeMinutes !== null
                    ? formatClockFromMinutesOfDay(stats.avgWakeMinutes)
                    : '--:--'}
                </span>
              </div>
              <span className="text-[10px] text-gray-500 block mt-0.5 tabular-nums">
                Media totale:{' '}
                {stats.avgAllMinutes !== null ? formatDurationHm(stats.avgAllMinutes) : '--'}
              </span>
            </div>

            <div className="p-3 rounded-2xl bg-[#15181E] border border-white/10">
              <span className="text-[10px] font-semibold text-gray-400 block">
                Notti ≥ 8 ore
              </span>
              <strong className="text-lg font-black text-emerald-300 tabular-nums">
                {stats.targetHitPercent}%
              </strong>
              <span className="text-[10px] text-gray-500 block mt-0.5 tabular-nums">
                {stats.targetHitCount} / {stats.totalLogged} notti loggate
              </span>
            </div>
          </section>

          {/* Best / Worst compact row */}
          {stats.bestEntry && stats.worstEntry && (
            <div className="px-3 py-2.5 rounded-2xl bg-[#15181E] border border-white/10 flex items-center justify-between gap-2 text-[11px]">
              <button
                type="button"
                onClick={() => handleSelectDate(stats.bestEntry!.dateIso)}
                className="flex items-center gap-1.5 text-emerald-300 font-bold cursor-pointer hover:underline"
              >
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                <span className="tabular-nums">
                  Migliore: {formatDurationHm(stats.bestEntry.durationMinutes)} (
                  {formatShortDateIt(stats.bestEntry.dateIso)})
                </span>
              </button>
              <button
                type="button"
                onClick={() => handleSelectDate(stats.worstEntry!.dateIso)}
                className="text-amber-300 font-semibold cursor-pointer hover:underline tabular-nums truncate"
              >
                Min: {formatDurationHm(stats.worstEntry.durationMinutes)}
              </button>
            </div>
          )}

          {/* 3. BAR CHART (14 / 30 NIGHTS) WITH 8H TARGET LINE */}
          <section className="p-4 rounded-2xl bg-[#15181E] border border-white/10 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-bold text-white flex items-center gap-1.5">
                <BarChart3 className="w-4 h-4 text-indigo-400" />
                <span>Andamento Ore di Sonno</span>
              </h3>
              <div className="flex items-center gap-1 bg-black/50 p-0.5 rounded-lg border border-white/10">
                <button
                  type="button"
                  onClick={() => setChartWindow(14)}
                  className={`px-2 py-1 rounded-md text-[10px] font-bold cursor-pointer ${
                    chartWindow === 14 ? 'bg-indigo-500 text-white' : 'text-gray-400 hover:text-white'
                  }`}
                >
                  14 gg
                </button>
                <button
                  type="button"
                  onClick={() => setChartWindow(30)}
                  className={`px-2 py-1 rounded-md text-[10px] font-bold cursor-pointer ${
                    chartWindow === 30 ? 'bg-indigo-500 text-white' : 'text-gray-400 hover:text-white'
                  }`}
                >
                  30 gg
                </button>
              </div>
            </div>

            <div className="relative h-28 pt-2 flex items-end gap-1">
              {/* Horizontal dashed 8h target line */}
              <div
                className="absolute left-0 right-0 border-t border-dashed border-emerald-400/50 pointer-events-none z-10 flex justify-end"
                style={{ bottom: `${targetLineBottomPct}%` }}
              >
                <span className="text-[8px] font-bold text-emerald-300 bg-[#15181E]/90 px-1 -mt-2 rounded">
                  8h
                </span>
              </div>

              {chartDays.map((d) => {
                const isSelected = d.iso === selectedDateIso;
                const mins = d.entry?.durationMinutes ?? 0;
                const heightPct = d.entry ? Math.min(100, Math.max(8, (mins / maxChartMin) * 100)) : 3;
                const barColor = !d.entry
                  ? 'bg-white/10'
                  : mins >= targetMinutes
                  ? 'bg-emerald-400'
                  : mins >= 420
                  ? 'bg-cyan-400'
                  : 'bg-amber-400';

                return (
                  <button
                    key={d.iso}
                    type="button"
                    onClick={() => handleSelectDate(d.iso)}
                    title={`${d.label}: ${d.entry ? formatDurationHm(mins) : 'Non registrato'}`}
                    className={`flex-1 h-full flex items-end justify-center cursor-pointer group ${
                      isSelected ? 'opacity-100' : 'opacity-85 hover:opacity-100'
                    }`}
                  >
                    <div
                      className={`w-full rounded-t-[4px] transition-all ${barColor} ${
                        isSelected ? 'ring-1 ring-white' : ''
                      }`}
                      style={{ height: `${heightPct}%` }}
                    />
                  </button>
                );
              })}
            </div>

            <div className="flex items-center justify-between text-[10px] text-gray-500 tabular-nums">
              <span>{chartDays[0]?.label}</span>
              <div className="flex items-center gap-2.5 text-[9px] font-semibold">
                <span className="flex items-center gap-1 text-emerald-300">
                  <span className="w-2 h-2 rounded-sm bg-emerald-400 inline-block" /> ≥8h
                </span>
                <span className="flex items-center gap-1 text-cyan-300">
                  <span className="w-2 h-2 rounded-sm bg-cyan-400 inline-block" /> 7–8h
                </span>
                <span className="flex items-center gap-1 text-amber-300">
                  <span className="w-2 h-2 rounded-sm bg-amber-400 inline-block" /> &lt;7h
                </span>
              </div>
              <span>{chartDays[chartDays.length - 1]?.label}</span>
            </div>
          </section>

          {/* 4. MONTHLY QUADRATINI HEATMAP */}
          <section className="p-4 rounded-2xl bg-[#15181E] border border-white/10 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => shiftMonth(-1)}
                aria-label="Mese precedente"
                className="w-8 h-8 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 flex items-center justify-center text-gray-200 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>

              <div className="text-center">
                <div className="text-xs font-extrabold text-white">
                  {MONTHS_IT[viewMonth0]} {viewYear}
                </div>
                <div className="text-[10px] text-gray-400 tabular-nums">
                  {monthGrid.loggedCount} notti · Media:{' '}
                  {monthGrid.avgMinutes !== null ? formatDurationHm(monthGrid.avgMinutes) : '--'} ·{' '}
                  {monthGrid.hitCount} ≥8h
                </div>
              </div>

              <button
                type="button"
                onClick={() => shiftMonth(1)}
                aria-label="Mese successivo"
                className="w-8 h-8 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 flex items-center justify-center text-gray-200 cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-7 gap-1.5">
              {monthGrid.items.map((item) => {
                const isSelected = item.iso === selectedDateIso;
                const mins = item.entry?.durationMinutes ?? 0;
                let tileStyle = 'bg-[#0F131B] border-white/10 text-gray-500';
                if (item.isFuture) {
                  tileStyle = 'bg-[#0B0E14] border-white/5 text-gray-700 opacity-50 cursor-default';
                } else if (item.entry) {
                  if (mins >= targetMinutes) {
                    tileStyle = 'bg-emerald-500/25 border-emerald-400/60 text-emerald-100';
                  } else if (mins >= 420) {
                    tileStyle = 'bg-cyan-500/20 border-cyan-400/50 text-cyan-100';
                  } else {
                    tileStyle = 'bg-amber-500/20 border-amber-400/50 text-amber-100';
                  }
                }

                return (
                  <button
                    key={item.iso}
                    type="button"
                    disabled={item.isFuture}
                    onClick={() => handleSelectDate(item.iso)}
                    title={
                      item.entry
                        ? `${item.day} ${MONTHS_SHORT_IT[viewMonth0]}: ${formatDurationHm(mins)} (${formatClockFromMs(
                            item.entry.sleepStartMs
                          )}→${formatClockFromMs(item.entry.wakeAtMs)})`
                        : `${item.day} ${MONTHS_SHORT_IT[viewMonth0]}`
                    }
                    className={`aspect-square rounded-lg border flex flex-col items-center justify-center leading-none transition-transform active:scale-95 ${
                      item.isFuture ? '' : 'cursor-pointer'
                    } ${tileStyle} ${item.isToday ? 'ring-1 ring-indigo-300' : ''} ${
                      isSelected ? 'ring-2 ring-white' : ''
                    }`}
                  >
                    <span className="text-[10px] font-extrabold tabular-nums">{item.day}</span>
                    {item.entry && (
                      <span className="text-[7px] font-bold opacity-90 mt-0.5 tabular-nums">
                        {Math.floor(mins / 60)}h{mins % 60 >= 30 ? '½' : ''}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </section>

          {/* 5. RECENT ENTRIES LIST */}
          {recentEntries.length > 0 && (
            <section className="p-4 rounded-2xl bg-[#15181E] border border-white/10 space-y-2">
              <h3 className="text-xs font-bold text-gray-200">Ultime Notti Registrate</h3>
              <div className="space-y-1.5">
                {recentEntries.map((e) => {
                  const hits = e.durationMinutes >= targetMinutes;
                  return (
                    <button
                      key={e.dateIso}
                      type="button"
                      onClick={() => handleSelectDate(e.dateIso)}
                      className={`w-full px-3 py-2 rounded-xl border flex items-center justify-between gap-2 text-left cursor-pointer transition-colors ${
                        e.dateIso === selectedDateIso
                          ? 'bg-indigo-500/15 border-indigo-400/50'
                          : 'bg-black/40 border-white/5 hover:border-white/20'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-[11px] font-bold text-white tabular-nums">
                          {formatShortDateIt(e.dateIso)}{' '}
                          <span className="text-[10px] font-normal text-gray-400">
                            · {e.isManual ? 'Manuale' : 'Auto'}
                          </span>
                        </div>
                        <div className="text-[10px] text-gray-400 tabular-nums">
                          {formatClockFromMs(e.sleepStartMs)} → {formatClockFromMs(e.wakeAtMs)}
                        </div>
                      </div>
                      <span
                        className={`text-xs font-black tabular-nums shrink-0 ${
                          hits ? 'text-emerald-300' : 'text-amber-300'
                        }`}
                      >
                        {formatDurationHm(e.durationMinutes)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
};
