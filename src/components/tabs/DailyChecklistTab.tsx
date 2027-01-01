import React, { useState, useEffect, useMemo, useRef } from 'react';
import { ChecklistItem, HabitHistoryMap, SleepEntry, SleepLogState, StepLapsState } from '../../types';
import { storageHelper } from '../../utils/storage';
import { notifyAppDataUpdated } from '../../utils/fullAppBackup';
import {
  getTodayLocalIso,
  addDaysIso,
  formatFullDateIt,
  isHabitScheduledForIso,
  getDayCompletionStats,
  calculateConsecutiveStreak
} from '../../utils/habitTracker';
import { formatClockFromMs, formatDurationHm } from '../../utils/sleepTracker';
import { ChecklistMonthlySection } from './ChecklistMonthlySection';
import { ChecklistAnnualSection } from './ChecklistAnnualSection';
import { ChecklistCuraSection } from './ChecklistCuraSection';
import { StepLapsCalculatorModal } from './StepLapsCalculatorModal';
import { SleepTrackerModal } from './SleepTrackerModal';
import {
  CheckSquare,
  Plus,
  RotateCcw,
  Check,
  Flame,
  Trash2,
  ChevronLeft,
  ChevronRight,
  BarChart3,
  Calendar,
  Dumbbell,
  Moon,
  Droplets,
  Sparkles,
  Footprints,
  Utensils,
  Sun,
  Pill,
  Activity,
  Snowflake,
  Target,
  ShowerHead,
  BookOpen,
  Languages
} from 'lucide-react';

type ChecklistSubView = 'oggi' | 'mensile' | 'annuale' | 'cura';

function getHabitIcon(habit: ChecklistItem) {
  if (habit.id === 'h_ice_routine') {
    return <Snowflake className="w-4 h-4 text-cyan-300 shrink-0" />;
  }
  if (habit.id === 'h_chewing_gum') {
    return <Target className="w-4 h-4 text-amber-300 shrink-0" />;
  }
  if (habit.id === 'h_cold_shower') {
    return <ShowerHead className="w-4 h-4 text-cyan-300 shrink-0" />;
  }
  if (habit.id === 'h_read_10_pages') {
    return <BookOpen className="w-4 h-4 text-amber-300 shrink-0" />;
  }
  if (habit.id === 'h_english_immersion') {
    return <Languages className="w-3.5 h-3.5 text-cyan-300 shrink-0" />;
  }
  switch (habit.category) {
    case 'sleep':
      return <Moon className="w-4 h-4 text-indigo-300 shrink-0" />;
    case 'hydration':
      return <Droplets className="w-4 h-4 text-cyan-300 shrink-0" />;
    case 'routine':
      return <Sun className="w-4 h-4 text-amber-300 shrink-0" />;
    case 'skincare':
      return <Sparkles className="w-4 h-4 text-emerald-300 shrink-0" />;
    case 'face':
      return <Sparkles className="w-4 h-4 text-teal-300 shrink-0" />;
    case 'posture':
      return <Activity className="w-4 h-4 text-emerald-300 shrink-0" />;
    case 'steps':
      return <Footprints className="w-4 h-4 text-lime-300 shrink-0" />;
    case 'diet':
      return <Utensils className="w-4 h-4 text-orange-300 shrink-0" />;
    case 'fitness':
      return <Dumbbell className="w-4 h-4 text-blue-400 shrink-0" />;
    default:
      return <CheckSquare className="w-4 h-4 text-blue-300 shrink-0" />;
  }
}

export const DailyChecklistTab: React.FC = () => {
  const [todayIso, setTodayIso] = useState<string>(() => getTodayLocalIso());
  const prevTodayIsoRef = useRef<string>(todayIso);

  const [subView, setSubView] = useState<ChecklistSubView>('oggi');
  const [activeDateIso, setActiveDateIso] = useState<string>(todayIso);
  const [items, setItems] = useState<ChecklistItem[]>(() => storageHelper.getChecklist().items);
  const [history, setHistory] = useState<HabitHistoryMap>(() => storageHelper.getHabitHistory());
  const [routineStartIso, setRoutineStartIso] = useState<string>(() =>
    storageHelper.getChecklistRoutineStartDate()
  );

  const [newTitle, setNewTitle] = useState('');
  const [showAddModal, setShowAddModal] = useState(false);
  const [showStepLapsModal, setShowStepLapsModal] = useState(false);
  const [stepLapsState, setStepLapsState] = useState<StepLapsState>(() =>
    storageHelper.getStepLapsState()
  );
  const [showSleepModal, setShowSleepModal] = useState(false);
  const [sleepLog, setSleepLog] = useState<SleepLogState>(() => storageHelper.getSleepLog());
  const [isHoldingSleep, setIsHoldingSleep] = useState(false);
  const sleepHoldTimerRef = useRef<number | null>(null);
  const sleepLongPressFiredRef = useRef(false);

  // Sync if backup restored externally or when offline local clock crosses midnight
  useEffect(() => {
    const syncAll = () => {
      const freshToday = getTodayLocalIso();
      if (freshToday !== prevTodayIsoRef.current) {
        const oldToday = prevTodayIsoRef.current;
        prevTodayIsoRef.current = freshToday;
        setTodayIso(freshToday);
        setActiveDateIso((curr) => (curr === oldToday ? freshToday : curr));
      }
      setItems(storageHelper.getChecklist().items);
      setHistory(storageHelper.getHabitHistory());
      setRoutineStartIso(storageHelper.getChecklistRoutineStartDate());
      setStepLapsState(storageHelper.getStepLapsState());
      setSleepLog(storageHelper.getSleepLog());
    };
    window.addEventListener('glowup-data-restored', syncAll);
    window.addEventListener('glowup-day-changed', syncAll);
    window.addEventListener('storage', syncAll);
    return () => {
      window.removeEventListener('glowup-data-restored', syncAll);
      window.removeEventListener('glowup-day-changed', syncAll);
      window.removeEventListener('storage', syncAll);
    };
  }, []);

  // Recompute consecutive streak from habitHistory + persist checklist & history
  const streak = useMemo(
    () => calculateConsecutiveStreak(items, history, todayIso, routineStartIso),
    [items, history, todayIso, routineStartIso]
  );

  const persistChecklistMutation = (
    nextHistory: HabitHistoryMap,
    nextItems: ChecklistItem[],
    opts?: { saveHistory?: boolean; saveItems?: boolean }
  ) => {
    const saveHist = opts?.saveHistory ?? true;
    const saveList = opts?.saveItems ?? true;

    const todayRecord = nextHistory[todayIso] || {};
    const syncedItems = nextItems.map((item) => ({
      ...item,
      completed: Boolean(todayRecord[item.id])
    }));

    if (saveHist) {
      storageHelper.saveHabitHistory(nextHistory);
    }
    if (saveList) {
      storageHelper.saveChecklist(syncedItems);
    }
    const nextStreak = calculateConsecutiveStreak(
      syncedItems,
      nextHistory,
      todayIso,
      routineStartIso
    );
    storageHelper.saveStreak(Math.max(1, nextStreak));
  };

  const handleToggleHabit = (dateIso: string, habitId: string) => {
    const targetHabit = items.find((h) => h.id === habitId);
    if (!targetHabit) return;
    if (dateIso > todayIso) return;
    if (!isHabitScheduledForIso(targetHabit, dateIso)) return;

    const prevDay = history[dateIso] || {};
    const nextVal = !prevDay[habitId];
    const nextHistory: HabitHistoryMap = {
      ...history,
      [dateIso]: { ...prevDay, [habitId]: nextVal }
    };
    setHistory(nextHistory);

    let nextItems = items;
    if (dateIso === todayIso) {
      nextItems = items.map((item) => {
        if (item.id !== habitId) return item;
        return {
          ...item,
          completed: nextVal,
          timeCompleted: nextVal
            ? new Date().toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })
            : undefined
        };
      });
      setItems(nextItems);
    }

    persistChecklistMutation(nextHistory, nextItems, {
      saveHistory: true,
      saveItems: dateIso === todayIso
    });
  };

  const handleAddItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;

    const newItem: ChecklistItem = {
      id: `custom_${Date.now()}`,
      title: newTitle.trim(),
      subtitle: 'Abitudine personalizzata',
      category: 'routine',
      completed: false,
      isCustom: true
    };

    const nextItems = [...items, newItem];
    setItems(nextItems);
    persistChecklistMutation(history, nextItems, { saveHistory: false, saveItems: true });
    setNewTitle('');
    setShowAddModal(false);
  };

  const deleteCustomItem = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const nextItems = items.filter((i) => i.id !== id);
    setItems(nextItems);
    persistChecklistMutation(history, nextItems, { saveHistory: false, saveItems: true });
  };

  const resetActiveDay = () => {
    const nextHistory = { ...history };
    delete nextHistory[activeDateIso];
    setHistory(nextHistory);

    let nextItems = items;
    if (activeDateIso === todayIso) {
      nextItems = items.map((i) => ({ ...i, completed: false, timeCompleted: undefined }));
      setItems(nextItems);
    }

    persistChecklistMutation(nextHistory, nextItems, {
      saveHistory: true,
      saveItems: activeDateIso === todayIso
    });
  };

  const handleChangeRoutineStart = (nextIso: string) => {
    setRoutineStartIso(nextIso);
    storageHelper.saveChecklistRoutineStartDate(nextIso);
    notifyAppDataUpdated();
  };

  const handleJumpToDayFromOverview = (dateIso: string) => {
    setActiveDateIso(dateIso);
    setSubView('oggi');
  };

  const cancelSleepHold = () => {
    if (sleepHoldTimerRef.current !== null) {
      window.clearTimeout(sleepHoldTimerRef.current);
      sleepHoldTimerRef.current = null;
    }
    setIsHoldingSleep(false);
  };

  const handleSleepPointerDown = () => {
    cancelSleepHold();
    sleepLongPressFiredRef.current = false;
    setIsHoldingSleep(true);
    sleepHoldTimerRef.current = window.setTimeout(() => {
      sleepHoldTimerRef.current = null;
      sleepLongPressFiredRef.current = true;
      setIsHoldingSleep(false);
      try {
        navigator.vibrate?.(18);
      } catch {
        // ignore vibration errors
      }
      setShowSleepModal(true);
    }, 420);
  };

  const applySleepCheckmarkForDate = (dateIso: string, shouldBeChecked: boolean) => {
    const currentDayRecord = history[dateIso] || {};
    const nextDayRecord = { ...currentDayRecord, h_sleep: shouldBeChecked };
    const nextHistory: HabitHistoryMap = { ...history, [dateIso]: nextDayRecord };
    setHistory(nextHistory);

    let nextItems = items;
    if (dateIso === todayIso) {
      const nowTime = new Date().toLocaleTimeString('it-IT', {
        hour: '2-digit',
        minute: '2-digit'
      });
      nextItems = items.map((i) =>
        i.id === 'h_sleep'
          ? {
              ...i,
              completed: shouldBeChecked,
              timeCompleted: shouldBeChecked ? nowTime : undefined
            }
          : i
      );
      setItems(nextItems);
    }

    persistChecklistMutation(nextHistory, nextItems, {
      saveHistory: true,
      saveItems: dateIso === todayIso
    });
  };

  const handleSaveSleepEntry = (entry: SleepEntry) => {
    const nextSleepLog: SleepLogState = {
      ...sleepLog,
      entries: {
        ...sleepLog.entries,
        [entry.dateIso]: entry
      }
    };
    setSleepLog(nextSleepLog);
    storageHelper.saveSleepLog(nextSleepLog);
    // Auto-check/uncheck h_sleep based on 8h goal (or configured target)
    applySleepCheckmarkForDate(entry.dateIso, entry.durationMinutes >= nextSleepLog.targetMinutes);
  };

  const handleDeleteSleepEntry = (dateIso: string) => {
    const nextEntries = { ...sleepLog.entries };
    delete nextEntries[dateIso];
    const nextSleepLog: SleepLogState = {
      ...sleepLog,
      entries: nextEntries
    };
    setSleepLog(nextSleepLog);
    storageHelper.saveSleepLog(nextSleepLog);
    notifyAppDataUpdated();
  };

  const activeDayStats = useMemo(
    () => getDayCompletionStats(activeDateIso, items, history, todayIso),
    [activeDateIso, items, history, todayIso]
  );

  const isViewingToday = activeDateIso === todayIso;
  const activeDateRecord = history[activeDateIso] || {};
  const circleCircumference = 138;
  const circleOffset =
    circleCircumference - (circleCircumference * activeDayStats.percent) / 100;

  const stepLapsAccumulated =
    stepLapsState.lapsDone * Math.max(1, stepLapsState.stepsPerLap) +
    Math.max(0, stepLapsState.extraSteps ?? 0);

  return (
    <div className="space-y-4 pb-24 pt-2 animate-in fade-in duration-200">
      {/* Tasto occasionale "Calcolo giri passi" sopra la colonna di Cura */}
      <div className="flex items-center justify-end">
        <button
          type="button"
          onClick={() => setShowStepLapsModal(true)}
          className="min-h-[40px] px-3.5 py-2 rounded-2xl bg-[#15181E] hover:bg-white/10 border border-cyan-500/35 text-cyan-200 text-xs font-bold flex items-center gap-2 transition-all active:scale-95 cursor-pointer"
        >
          <Footprints className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
          <span>Calcolo giri passi</span>
          {stepLapsAccumulated > 0 && (
            <span className="text-[11px] font-extrabold text-emerald-300 tabular-nums">
              · {stepLapsAccumulated.toLocaleString('it-IT')}
            </span>
          )}
        </button>
      </div>

      {/* Top Workspace Segmented Bar (Oggi | Mensile | Annuale | Cura) */}
      <div className="grid grid-cols-4 gap-1 p-1 rounded-2xl bg-[#15181E] border border-white/10">
        <button
          type="button"
          onClick={() => setSubView('oggi')}
          className={`min-h-[42px] px-1.5 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1 transition-all cursor-pointer whitespace-nowrap ${
            subView === 'oggi'
              ? 'bg-[#2563EB] text-white shadow-sm'
              : 'text-gray-400 hover:text-white'
          }`}
        >
          <CheckSquare className="w-3.5 h-3.5 shrink-0" />
          <span>Oggi</span>
        </button>

        <button
          type="button"
          onClick={() => setSubView('mensile')}
          className={`min-h-[42px] px-1.5 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1 transition-all cursor-pointer whitespace-nowrap ${
            subView === 'mensile'
              ? 'bg-[#2563EB] text-white shadow-sm'
              : 'text-gray-400 hover:text-white'
          }`}
        >
          <BarChart3 className="w-3.5 h-3.5 shrink-0" />
          <span>Mensile</span>
        </button>

        <button
          type="button"
          onClick={() => setSubView('annuale')}
          className={`min-h-[42px] px-1.5 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1 transition-all cursor-pointer whitespace-nowrap ${
            subView === 'annuale'
              ? 'bg-[#2563EB] text-white shadow-sm'
              : 'text-gray-400 hover:text-white'
          }`}
        >
          <Calendar className="w-3.5 h-3.5 shrink-0" />
          <span>Annuale</span>
        </button>

        <button
          type="button"
          onClick={() => setSubView('cura')}
          className={`min-h-[42px] px-1.5 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1 transition-all cursor-pointer whitespace-nowrap ${
            subView === 'cura'
              ? 'bg-emerald-600 text-white shadow-sm'
              : 'text-gray-400 hover:text-white'
          }`}
        >
          <Pill className="w-3.5 h-3.5 shrink-0" />
          <span>Cura</span>
        </button>
      </div>

      {/* ================================================================= */}
      {/* TAB 1: OGGI (DAILY CHECKLIST)                                     */}
      {/* ================================================================= */}
      {subView === 'oggi' && (
        <div className="space-y-4">
          {/* Date Selector & Progress Header */}
          <div className="p-4 rounded-3xl bg-[#15181E] border border-white/10 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <button
                  type="button"
                  onClick={() => setActiveDateIso(addDaysIso(activeDateIso, -1))}
                  aria-label="Giorno precedente"
                  className="min-w-[38px] min-h-[38px] rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 flex items-center justify-center text-gray-200 cursor-pointer shrink-0"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>

                <div className="min-w-0 px-1">
                  <h2 className="text-sm font-bold text-white truncate">
                    {isViewingToday ? 'Checklist di Oggi' : 'Checklist Giorno'}
                  </h2>
                  <p className="text-[11px] text-blue-300 font-medium truncate">
                    {formatFullDateIt(activeDateIso)}
                  </p>
                </div>

                <button
                  type="button"
                  disabled={isViewingToday}
                  onClick={() => setActiveDateIso(addDaysIso(activeDateIso, 1))}
                  aria-label="Giorno successivo"
                  className={`min-w-[38px] min-h-[38px] rounded-xl border flex items-center justify-center shrink-0 ${
                    isViewingToday
                      ? 'bg-white/[0.02] border-white/5 text-gray-600 cursor-not-allowed'
                      : 'bg-white/5 hover:bg-white/10 border-white/10 text-gray-200 cursor-pointer'
                  }`}
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {!isViewingToday && (
                  <button
                    type="button"
                    onClick={() => setActiveDateIso(todayIso)}
                    className="px-2.5 py-1.5 rounded-xl bg-blue-500/20 border border-blue-400/40 text-blue-200 text-[11px] font-bold cursor-pointer"
                  >
                    Oggi
                  </button>
                )}
                <div className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-orange-500/10 border border-orange-500/25 text-orange-300 font-bold text-xs tabular-nums">
                  <Flame className="w-3.5 h-3.5 text-orange-400 fill-orange-400" />
                  <span>{streak}d</span>
                </div>
              </div>
            </div>

            {/* Progress Ring Card */}
            <div className="p-3.5 rounded-2xl bg-black/45 border border-white/5 flex items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="text-[11px] text-gray-400 font-medium">
                  {isViewingToday ? 'Progresso di Oggi' : 'Completamento del Giorno'}
                </div>
                <div className="text-lg font-extrabold text-white tabular-nums">
                  {activeDayStats.completedCount} su {activeDayStats.activeCount} completati
                </div>
                {activeDayStats.optionalCompletedCount > 0 && (
                  <div className="text-[11px] font-semibold text-cyan-300">
                    Include +{activeDayStats.optionalCompletedCount} extra
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => setSubView('mensile')}
                  className="text-[11px] font-semibold text-blue-400 hover:text-blue-300 underline cursor-pointer text-left"
                >
                  Vedi quadratini e grafico del mese →
                </button>
              </div>

              <div className="relative w-14 h-14 flex items-center justify-center shrink-0">
                <svg className="w-14 h-14 -rotate-90" viewBox="0 0 56 56">
                  <circle
                    cx="28"
                    cy="28"
                    r="22"
                    stroke="rgba(255,255,255,0.1)"
                    strokeWidth="4.5"
                    fill="transparent"
                  />
                  <circle
                    cx="28"
                    cy="28"
                    r="22"
                    stroke={activeDayStats.percent === 100 ? '#22C55E' : '#3B82F6'}
                    strokeWidth="4.5"
                    className="transition-all duration-300"
                    fill="transparent"
                    strokeDasharray={circleCircumference}
                    strokeDashoffset={circleOffset}
                    strokeLinecap="round"
                  />
                </svg>
                <span className="absolute text-xs font-extrabold text-white tabular-nums">
                  {activeDayStats.percent}%
                </span>
              </div>
            </div>

            {/* Actions: Add & Reset */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowAddModal(true)}
                className="flex-1 min-h-[42px] py-2 px-3 rounded-xl bg-[#2563EB] hover:bg-blue-500 text-white font-bold text-xs flex items-center justify-center gap-1.5 transition-all active:scale-95 cursor-pointer"
              >
                <Plus className="w-4 h-4 stroke-[2.5]" />
                <span>Aggiungi Voce</span>
              </button>
              <button
                type="button"
                onClick={resetActiveDay}
                className="min-h-[42px] py-2 px-3.5 rounded-xl bg-white/5 hover:bg-white/10 text-gray-300 font-semibold text-xs flex items-center justify-center gap-1.5 border border-white/10 transition-colors cursor-pointer"
                title="Azzera spunte per questo giorno"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
            </div>
          </div>

          {/* Habit Rows */}
          <div className="space-y-2">
            {items.map((item) => {
              const isScheduledToday = isHabitScheduledForIso(item, activeDateIso);
              const isGym = Boolean(item.activeDaysOfWeek && item.activeDaysOfWeek.length > 0);
              const isEnglishMini = item.id === 'h_english_immersion';
              const isOptional = Boolean(
                item.isOptional || item.id === 'h_cold_shower' || isEnglishMini
              );
              const isChecked = isScheduledToday && Boolean(activeDateRecord[item.id]);

              // Special ultra-compact mini extra row tucked right under "Leggere almeno 10 pagine"
              if (isEnglishMini) {
                return (
                  <div key={item.id} className="pl-5 -mt-1">
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => handleToggleHabit(activeDateIso, item.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          handleToggleHabit(activeDateIso, item.id);
                        }
                      }}
                      className={`px-2.5 py-1.5 rounded-xl border transition-all cursor-pointer flex items-center justify-between gap-2 select-none active:scale-[0.99] ${
                        isChecked
                          ? 'bg-cyan-500/15 border-cyan-400/50 text-white'
                          : 'bg-[#121922]/90 border-cyan-500/20 text-gray-200 hover:border-cyan-400/45'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <div
                          className={`w-4 h-4 rounded-md border flex items-center justify-center transition-all shrink-0 ${
                            isChecked
                              ? 'bg-cyan-500 border-cyan-300 text-white'
                              : 'border-cyan-400/50 bg-cyan-950/30'
                          }`}
                        >
                          {isChecked && <Check className="w-3 h-3 stroke-[3]" />}
                        </div>
                        <Languages className="w-3 h-3 text-cyan-300 shrink-0" />
                        <div className="min-w-0">
                          <span
                            className={`text-[11px] font-bold block truncate leading-tight ${
                              isChecked ? 'text-cyan-200' : 'text-gray-200'
                            }`}
                          >
                            {item.title}
                          </span>
                          <span className="text-[10px] text-gray-400 block truncate leading-tight">
                            {isChecked && isViewingToday && item.timeCompleted
                              ? `Completato alle ${item.timeCompleted} (Extra)`
                              : item.subtitle}
                          </span>
                        </div>
                      </div>
                      <span className="text-[9px] font-semibold text-cyan-300/80 shrink-0">
                        Extra
                      </span>
                    </div>
                  </div>
                );
              }

              // Special disabled appearance for Palestra on Tue/Thu/Sat/Sun
              if (isGym && !isScheduledToday) {
                return (
                  <div
                    key={item.id}
                    className="p-3.5 rounded-2xl border border-blue-500/20 bg-[#111622] flex items-center justify-between gap-3 opacity-75 select-none"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-7 h-7 rounded-lg border border-blue-500/25 bg-black/40 flex items-center justify-center shrink-0">
                        <span className="w-2.5 h-0.5 rounded-full bg-blue-400/50" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <Dumbbell className="w-3.5 h-3.5 text-blue-400/70 shrink-0" />
                          <span className="text-sm font-bold text-blue-200/80 truncate">
                            {item.title}
                          </span>
                        </div>
                        <span className="text-[11px] text-gray-400 block">
                          Giorno di riposo · Valido solo Lun · Mer · Ven
                        </span>
                      </div>
                    </div>

                    <span className="text-[10px] font-semibold text-blue-300/70 shrink-0">
                      Riposo
                    </span>
                  </div>
                );
              }

              const isSleep = item.id === 'h_sleep';
              const activeSleepEntry = isSleep ? sleepLog.entries[activeDateIso] : undefined;

              return (
                <div
                  key={item.id}
                  role="button"
                  tabIndex={0}
                  onPointerDown={isSleep ? handleSleepPointerDown : undefined}
                  onPointerUp={isSleep ? cancelSleepHold : undefined}
                  onPointerLeave={isSleep ? cancelSleepHold : undefined}
                  onPointerCancel={isSleep ? cancelSleepHold : undefined}
                  onContextMenu={isSleep ? (e) => e.preventDefault() : undefined}
                  onClick={() => {
                    if (isSleep && sleepLongPressFiredRef.current) {
                      sleepLongPressFiredRef.current = false;
                      return;
                    }
                    handleToggleHabit(activeDateIso, item.id);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      handleToggleHabit(activeDateIso, item.id);
                    }
                  }}
                  className={`min-h-[58px] p-3.5 rounded-2xl border transition-all cursor-pointer flex items-center justify-between gap-3 select-none active:scale-[0.99] ${
                    isSleep && isHoldingSleep
                      ? 'bg-indigo-500/25 border-indigo-400/70 scale-[0.98]'
                      : isGym
                      ? isChecked
                        ? 'bg-blue-600/20 border-blue-400/60 text-white'
                        : 'bg-blue-950/35 border-blue-500/45 text-white hover:border-blue-400'
                      : isOptional
                      ? isChecked
                        ? 'bg-cyan-500/15 border-cyan-400/55 text-white'
                        : 'bg-[#121922] border-cyan-500/25 text-gray-200 hover:border-cyan-400/50'
                      : isChecked
                      ? 'bg-[#3B82F6]/15 border-[#3B82F6]/50 text-white'
                      : 'bg-[#15181E] border-white/10 text-gray-200 hover:border-white/25'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {/* Blue / Cyan Checkbox */}
                    <div
                      className={`w-7 h-7 rounded-lg border-2 flex items-center justify-center transition-all shrink-0 ${
                        isChecked
                          ? isOptional
                            ? 'bg-cyan-500 border-cyan-300 text-white shadow-[0_0_12px_rgba(34,211,238,0.4)]'
                            : 'bg-[#3B82F6] border-[#60A5FA] text-white shadow-[0_0_12px_rgba(59,130,246,0.45)]'
                          : isGym
                          ? 'border-blue-400/70 bg-blue-950/50'
                          : isOptional
                          ? 'border-cyan-400/50 bg-cyan-950/30'
                          : 'border-white/25 bg-black/40'
                      }`}
                    >
                      {isChecked && <Check className="w-4 h-4 stroke-[3]" />}
                    </div>

                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        {getHabitIcon(item)}
                        <span
                          className={`text-sm font-bold truncate ${
                            isChecked
                              ? isOptional
                                ? 'text-cyan-200'
                                : 'text-blue-200'
                              : 'text-white'
                          }`}
                        >
                          {item.title}
                        </span>
                      </div>

                      {isGym ? (
                        <span
                          className={`text-[11px] block mt-0.5 ${
                            isChecked ? 'text-blue-200 font-medium' : 'text-blue-300/90'
                          }`}
                        >
                          {isChecked
                            ? 'Palestra completata (Lun · Mer · Ven)'
                            : 'Valido oggi (Lun · Mer · Ven) — se non spunti = non andato'}
                        </span>
                      ) : isSleep ? (
                        <span
                          className={`text-[11px] block mt-0.5 truncate tabular-nums ${
                            activeSleepEntry
                              ? activeSleepEntry.durationMinutes >= sleepLog.targetMinutes
                                ? 'text-emerald-300 font-medium'
                                : 'text-amber-300'
                              : 'text-gray-400'
                          }`}
                        >
                          {activeSleepEntry
                            ? `${formatDurationHm(activeSleepEntry.durationMinutes)} (${formatClockFromMs(
                                activeSleepEntry.sleepStartMs
                              )}→${formatClockFromMs(activeSleepEntry.wakeAtMs)}) · tieni premuto`
                            : 'Tieni premuto per Log del sonno'}
                        </span>
                      ) : (
                        item.subtitle && (
                          <span className="text-[11px] text-gray-400 block mt-0.5 truncate">
                            {isChecked && isViewingToday && item.timeCompleted
                              ? `Completato alle ${item.timeCompleted}${isOptional ? ' (Extra)' : ''}`
                              : item.subtitle}
                          </span>
                        )
                      )}
                    </div>
                  </div>

                  {isSleep && activeSleepEntry && (
                    <span className="text-[10px] font-bold text-indigo-300 shrink-0 tabular-nums">
                      {formatDurationHm(activeSleepEntry.durationMinutes)}
                    </span>
                  )}

                  {isOptional && !item.isCustom && (
                    <span className="text-[10px] font-semibold text-cyan-300/80 shrink-0">
                      Extra
                    </span>
                  )}

                  {item.isCustom && (
                    <button
                      type="button"
                      onClick={(e) => deleteCustomItem(item.id, e)}
                      className="p-2 rounded-xl bg-white/5 text-gray-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors shrink-0 cursor-pointer"
                      title="Elimina voce personalizzata"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 2: MENSILE & GRAFICO (TABELLA QUADRATINI + LINEA + CALENDARIO) */}
      {/* ================================================================= */}
      {subView === 'mensile' && (
        <ChecklistMonthlySection
          habits={items}
          history={history}
          onToggleCell={handleToggleHabit}
          onSelectDateForTodayView={handleJumpToDayFromOverview}
        />
      )}

      {/* ================================================================= */}
      {/* TAB 3: ANNUALE & TRAGUARDI (14 SET -> FINE ANNO + 2027 COUNTDOWN) */}
      {/* ================================================================= */}
      {subView === 'annuale' && (
        <ChecklistAnnualSection
          habits={items}
          history={history}
          routineStartIso={routineStartIso}
          onChangeRoutineStartIso={handleChangeRoutineStart}
          onSelectDateForTodayView={handleJumpToDayFromOverview}
        />
      )}

      {/* ================================================================= */}
      {/* TAB 4: CHECKLIST CURA (TERAPIA & MEDICINALI IN ORDINE)            */}
      {/* ================================================================= */}
      {subView === 'cura' && <ChecklistCuraSection />}

      {/* Modal to add custom habit */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4">
          <div className="bg-[#15181E] border border-white/15 rounded-3xl p-5 w-full max-w-sm space-y-4 shadow-2xl">
            <h3 className="text-sm font-bold text-white">Aggiungi Nuova Abitudine</h3>
            <form onSubmit={handleAddItem} className="space-y-3">
              <input
                type="text"
                placeholder="Es. Stretching 10 minuti..."
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                className="w-full py-2.5 px-3 rounded-xl bg-black/50 border border-white/15 text-white text-sm focus:outline-none focus:border-blue-400"
                autoFocus
              />
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="flex-1 min-h-[42px] py-2 rounded-xl bg-white/5 text-gray-300 font-bold text-xs hover:bg-white/10 transition-colors cursor-pointer"
                >
                  Annulla
                </button>
                <button
                  type="submit"
                  className="flex-1 min-h-[42px] py-2 rounded-xl bg-[#2563EB] text-white font-bold text-xs hover:bg-blue-500 transition-colors cursor-pointer"
                >
                  Salva
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <StepLapsCalculatorModal
        isOpen={showStepLapsModal}
        onClose={() => setShowStepLapsModal(false)}
        onStateChange={setStepLapsState}
      />

      <SleepTrackerModal
        isOpen={showSleepModal}
        onClose={() => setShowSleepModal(false)}
        sleepLog={sleepLog}
        initialDateIso={activeDateIso}
        onSaveEntry={handleSaveSleepEntry}
        onDeleteEntry={handleDeleteSleepEntry}
      />
    </div>
  );
};
