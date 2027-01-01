import React, { useState, useEffect, useRef } from 'react';
import { NavTab, LogEntry, RoutinePlannerState, WeekdayIndex } from './types';
import { logger } from './utils/logger';
import { storageHelper } from './utils/storage';
import { shavingPhotoDb } from './utils/shavingPhotoDb';
import { initCloudSync } from './utils/cloudSync';
import { ErrorBoundary } from './components/ErrorBoundary';
import { HeaderBar } from './components/HeaderBar';
import { BottomNav } from './components/BottomNav';
import { DebugConsole } from './components/DebugConsole';
import {
  WeeklyRoutineOverlay,
  getResolvedTimerRemainingSec,
  playSoftTimerChime
} from './components/WeeklyRoutineOverlay';
import { HomeRoutineTab } from './components/tabs/HomeRoutineTab';
import { DailyChecklistTab } from './components/tabs/DailyChecklistTab';
import { LookmaxingTab } from './components/tabs/LookmaxingTab';
import { NoteTab } from './components/tabs/NoteTab';
import { scrollToTop } from './utils/scrollHelper';
import {
  WEEKLY_ROUTINE_BY_DAY,
  computeAutoScheduledSubSlots,
  computeLiveDayStatus,
  formatMinutesAsClock,
  formatMinutesAsDuration,
  formatSecondsClock,
  getBlockTargetSlot
} from './data/weeklyRoutineData';
import { calculateConsecutiveStreak, formatLocalIso } from './utils/habitTracker';
import { detectOvernightSleepCandidate } from './utils/sleepTracker';
import { notifyAppDataUpdated } from './utils/fullAppBackup';
import { Clock, Moon, Pause, Play, Timer } from 'lucide-react';

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('home');
  const [streak, setStreak] = useState<number>(() => storageHelper.getStreak());
  const [dataRefreshKey, setDataRefreshKey] = useState<number>(0);
  const [isConsoleOpen, setIsConsoleOpen] = useState<boolean>(false);
  const [isWeeklyRoutineOpen, setIsWeeklyRoutineOpen] = useState<boolean>(false);
  const [focusCurrentToken, setFocusCurrentToken] = useState<number>(0);

  const openWeeklyRoutineAtCurrent = () => {
    setFocusCurrentToken((prev) => prev + 1);
    setIsWeeklyRoutineOpen(true);
  };
  const [routinePlanner, setRoutinePlanner] = useState<RoutinePlannerState>(() =>
    storageHelper.getRoutinePlannerState()
  );
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [logs, setLogs] = useState<LogEntry[]>(() => logger.getLogs());

  // Initialize offline-first Firebase cloud sync
  useEffect(() => {
    initCloudSync({
      getAllSessions: () => shavingPhotoDb.getAllSessions(),
      importSessions: (sessions) => shavingPhotoDb.importSessions(sessions),
      deleteSession: (id) => shavingPhotoDb.deleteSession(id)
    });
  }, []);

  const nowDateObj = new Date(nowMs);
  const todayIso = formatLocalIso(nowDateObj);
  const prevTodayIsoRef = useRef<string>(todayIso);

  // Global 1-second clock tick for live schedule tracking, timers & offline midnight rollover
  useEffect(() => {
    const syncClock = () => setNowMs(Date.now());
    const id = window.setInterval(syncClock, 1000);
    window.addEventListener('focus', syncClock);
    document.addEventListener('visibilitychange', syncClock);
    return () => {
      window.clearInterval(id);
      window.removeEventListener('focus', syncClock);
      document.removeEventListener('visibilitychange', syncClock);
    };
  }, []);

  // Automatic local day rollover (works 100% offline whenever crossing midnight or waking next day)
  useEffect(() => {
    if (prevTodayIsoRef.current !== todayIso) {
      prevTodayIsoRef.current = todayIso;
      const rolledChecklist = storageHelper.getChecklist();
      const latestHistory = storageHelper.getHabitHistory();
      const routineStart = storageHelper.getChecklistRoutineStartDate();
      const nextStreak = calculateConsecutiveStreak(
        rolledChecklist.items,
        latestHistory,
        todayIso,
        routineStart
      );
      storageHelper.saveStreak(Math.max(1, nextStreak));
      setStreak(Math.max(1, nextStreak));
      window.dispatchEvent(new CustomEvent('glowup-day-changed', { detail: { todayIso } }));
      notifyAppDataUpdated();
    }
  }, [todayIso]);

  // Automatic sleep detection from last app open/activity timestamp (local-only heartbeat -> zero quota waste)
  useEffect(() => {
    const checkSleepAndTouchLastSeen = (allowDetect: boolean) => {
      const now = Date.now();
      if (allowDetect) {
        const prevSeen = storageHelper.getSleepLastSeenMs();
        const sleepLog = storageHelper.getSleepLog();
        const currentTodayIso = formatLocalIso(new Date(now));
        const candidate = detectOvernightSleepCandidate(
          prevSeen,
          now,
          sleepLog.entries[currentTodayIso],
          currentTodayIso
        );
        if (candidate) {
          const nextSleepLog = {
            ...sleepLog,
            entries: {
              ...sleepLog.entries,
              [currentTodayIso]: candidate
            }
          };
          storageHelper.saveSleepLog(nextSleepLog);

          const meetsTarget = candidate.durationMinutes >= sleepLog.targetMinutes;
          if (meetsTarget) {
            const history = storageHelper.getHabitHistory();
            const todayRecord = history[currentTodayIso] || {};
            if (!todayRecord.h_sleep) {
              const nextHistory = {
                ...history,
                [currentTodayIso]: {
                  ...todayRecord,
                  h_sleep: true
                }
              };
              storageHelper.saveHabitHistory(nextHistory);

              const checklist = storageHelper.getChecklist();
              const nextItems = checklist.items.map((item) =>
                item.id === 'h_sleep' ? { ...item, completed: true } : item
              );
              storageHelper.saveChecklist(nextItems);
            }
          }
          notifyAppDataUpdated();
        }
      }
      storageHelper.setSleepLastSeenMs(now);
    };

    checkSleepAndTouchLastSeen(true);

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        checkSleepAndTouchLastSeen(true);
      } else {
        checkSleepAndTouchLastSeen(false);
      }
    };
    const handlePageHide = () => {
      storageHelper.setSleepLastSeenMs(Date.now());
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', handlePageHide);
    const heartbeatId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        storageHelper.setSleepLastSeenMs(Date.now());
      }
    }, 60000);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', handlePageHide);
      window.clearInterval(heartbeatId);
    };
  }, []);

  // Sync streak & routine planner when remote updates or manual restores arrive
  useEffect(() => {
    const syncAll = () => {
      setStreak(storageHelper.getStreak());
      setRoutinePlanner(storageHelper.getRoutinePlannerState());
    };
    window.addEventListener('glowup-data-restored', syncAll);
    window.addEventListener('storage', syncAll);
    return () => {
      window.removeEventListener('glowup-data-restored', syncAll);
      window.removeEventListener('storage', syncAll);
    };
  }, []);

  const updateRoutinePlanner = (next: RoutinePlannerState) => {
    setRoutinePlanner(next);
    storageHelper.saveRoutinePlannerState(next);
  };

  // Manual countdown completion & automatic sleep-boundary guard
  useEffect(() => {
    const active = routinePlanner.activeTimer;
    if (!active) return;

    const tickDateObj = new Date(nowMs);
    const tickTodayIdx = tickDateObj.getDay() as WeekdayIndex;
    const tickTodayIso = formatLocalIso(tickDateObj);
    const live = computeLiveDayStatus(
      WEEKLY_ROUTINE_BY_DAY[tickTodayIdx],
      tickDateObj,
      routinePlanner.earlyUnlocks[tickTodayIso]
    );

    // Clear auto_free timer if free time window already ended (e.g. past 21:30)
    if (active.sourceType === 'auto_free' && !live.isInFreeTimeNow) {
      updateRoutinePlanner({
        ...routinePlanner,
        activeTimer: null
      });
      return;
    }

    if (active.isRunning) {
      const rem = getResolvedTimerRemainingSec(active, nowMs);
      if (rem <= 0) {
        playSoftTimerChime();
        updateRoutinePlanner({
          ...routinePlanner,
          activeTimer: null
        });
      }
    }
  }, [nowMs, routinePlanner]);

  // Subscribe to live log updates
  useEffect(() => {
    const unsubscribe = logger.subscribe((updatedLogs) => {
      setLogs(updatedLogs);
    });
    return unsubscribe;
  }, []);

  // Sync streak & scroll to top when changing tab
  useEffect(() => {
    const current = storageHelper.getStreak();
    setStreak(current);
    scrollToTop();
  }, [activeTab]);

  const handleDataRestored = () => {
    setStreak(storageHelper.getStreak());
    setRoutinePlanner(storageHelper.getRoutinePlannerState());
    setDataRefreshKey((prev) => prev + 1);
  };

  const floatingTimer = routinePlanner.activeTimer;
  const floatingRemainingSec = getResolvedTimerRemainingSec(floatingTimer, nowMs);

  const todayIdx = nowDateObj.getDay() as WeekdayIndex;
  const todayProfile = WEEKLY_ROUTINE_BY_DAY[todayIdx];
  const liveTodayStatus = computeLiveDayStatus(
    todayProfile,
    nowDateObj,
    routinePlanner.earlyUnlocks[todayIso]
  );

  const currentBlockSlot = liveTodayStatus.isInFreeTimeNow
    ? 'free_time'
    : getBlockTargetSlot(todayProfile, liveTodayStatus.currentBlock);
  const autoSlotSchedule = currentBlockSlot
    ? computeAutoScheduledSubSlots(
        todayProfile,
        routinePlanner.activities,
        currentBlockSlot,
        nowDateObj,
        routinePlanner.earlyUnlocks[todayIso]
      )
    : null;

  const toggleFloatingTimer = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!floatingTimer) return;
    if (floatingTimer.isRunning) {
      updateRoutinePlanner({
        ...routinePlanner,
        activeTimer: {
          ...floatingTimer,
          isRunning: false,
          remainingSec: floatingRemainingSec,
          startedAtMs: null,
          endAtMs: null
        }
      });
    } else {
      const rem = Math.max(1, floatingRemainingSec);
      const now = Date.now();
      updateRoutinePlanner({
        ...routinePlanner,
        activeTimer: {
          ...floatingTimer,
          isRunning: true,
          remainingSec: rem,
          startedAtMs: now,
          endAtMs: now + rem * 1000
        }
      });
    }
  };

  return (
    <ErrorBoundary>
      <div className="min-h-screen bg-[#0B0F17] text-white flex justify-center selection:bg-[#00FFD1] selection:text-black">
        {/* Mobile Frame Container */}
        <div className="w-full max-w-md min-h-screen bg-[#0B0F17] border-x border-white/10 shadow-2xl flex flex-col relative overflow-x-hidden">
          {/* Header */}
          <HeaderBar streak={streak} dataRefreshKey={dataRefreshKey} />

          {/* Compact Manual Timer Bar (only when explicitly started) */}
          {!isWeeklyRoutineOpen && floatingTimer && (
            <div className="px-4 pt-2">
              <div
                onClick={openWeeklyRoutineAtCurrent}
                className="p-2.5 pl-3 rounded-2xl bg-[#00FFD1]/10 border border-[#00FFD1]/40 flex items-center justify-between gap-2 cursor-pointer hover:bg-[#00FFD1]/15 transition-all"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Timer className="w-4 h-4 text-[#00FFD1] shrink-0" />
                  <div className="min-w-0">
                    <p className="text-[11px] font-extrabold text-white truncate">
                      {floatingTimer.label}
                    </p>
                    <span className="font-mono tabular-nums text-xs font-black text-[#00FFD1]">
                      {formatSecondsClock(floatingRemainingSec)}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={toggleFloatingTimer}
                  aria-label={floatingTimer.isRunning ? 'Pausa timer' : 'Riprendi timer'}
                  className="w-9 h-9 rounded-xl bg-[#00FFD1] text-black flex items-center justify-center shrink-0 cursor-pointer"
                >
                  {floatingTimer.isRunning ? (
                    <Pause className="w-4 h-4" />
                  ) : (
                    <Play className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>
          )}

          {/* Always-Live Automatic Time-Slot Strip (no clicks needed) */}
          {!isWeeklyRoutineOpen && !floatingTimer && (
            <div className="px-4 pt-2">
              <button
                type="button"
                onClick={openWeeklyRoutineAtCurrent}
                className={`w-full text-left p-2.5 px-3 rounded-2xl border flex items-center justify-between gap-2 cursor-pointer transition-all ${
                  liveTodayStatus.isInFreeTimeNow
                    ? 'bg-emerald-500/10 border-emerald-400/40 hover:bg-emerald-500/15'
                    : liveTodayStatus.isSleepingNow
                    ? 'bg-indigo-950/35 border-indigo-400/35 hover:bg-indigo-950/50'
                    : 'bg-white/[0.04] border-white/10 hover:bg-white/[0.07]'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  {liveTodayStatus.isSleepingNow ? (
                    <Moon className="w-4 h-4 text-indigo-300 shrink-0" />
                  ) : (
                    <Clock
                      className={`w-4 h-4 shrink-0 ${
                        liveTodayStatus.isInFreeTimeNow ? 'text-emerald-300' : 'text-[#00FFD1]'
                      }`}
                    />
                  )}
                  <div className="min-w-0">
                    <p
                      className={`text-[11px] font-extrabold truncate ${
                        liveTodayStatus.isInFreeTimeNow
                          ? 'text-emerald-200'
                          : liveTodayStatus.isSleepingNow
                          ? 'text-indigo-200'
                          : 'text-white'
                      }`}
                    >
                      {liveTodayStatus.isInFreeTimeNow
                        ? `Riposo ORA · ti restano ${formatMinutesAsDuration(
                            liveTodayStatus.remainingMinutesRightNow
                          )}`
                        : liveTodayStatus.isSleepingNow
                        ? `Sonno & Recupero (${liveTodayStatus.currentBlock?.timeLabel || '21:30–06:00'})`
                        : autoSlotSchedule?.activeItem
                        ? autoSlotSchedule.activeItem.activity.title
                        : liveTodayStatus.currentBlock?.title || 'Routine Attiva'}
                    </p>
                    <p className="text-[10px] text-gray-300 truncate">
                      {liveTodayStatus.isInFreeTimeNow
                        ? `${
                            routinePlanner.earlyUnlocks[todayIso]
                              ? `Avviato alle ${routinePlanner.earlyUnlocks[todayIso]} · `
                              : ''
                          }${
                            autoSlotSchedule?.activeItem
                              ? `Ora: ${autoSlotSchedule.activeItem.activity.title} · `
                              : ''
                          }fino alle ${formatMinutesAsClock(
                            liveTodayStatus.currentFreeEndMin ?? todayProfile.freeTimeWindowEndMin
                          )}`
                        : liveTodayStatus.isSleepingNow
                        ? `Tempo libero concluso alle ${formatMinutesAsClock(
                            todayProfile.freeTimeWindowEndMin
                          )} · riposa fino alle ${formatMinutesAsClock(
                            todayProfile.blocks[0]?.startMin ?? 360
                          )}`
                        : autoSlotSchedule?.activeItem
                        ? `Fascia ${autoSlotSchedule.activeItem.timeRangeLabel} · restano ${autoSlotSchedule.activeItem.remainingMinutes} min`
                        : `Fascia ${liveTodayStatus.currentBlock?.timeLabel || '--:--'}`}
                    </p>
                  </div>
                </div>
                <span
                  className={`font-mono tabular-nums text-xs font-black shrink-0 ${
                    liveTodayStatus.isInFreeTimeNow
                      ? 'text-emerald-300'
                      : liveTodayStatus.isSleepingNow
                      ? 'text-indigo-300'
                      : 'text-[#00FFD1]'
                  }`}
                >
                  -
                  {formatSecondsClock(
                    liveTodayStatus.isInFreeTimeNow &&
                      liveTodayStatus.secondsRemainingInFreeTime !== null
                      ? liveTodayStatus.secondsRemainingInFreeTime
                      : autoSlotSchedule?.activeItem
                      ? autoSlotSchedule.activeItem.remainingSeconds
                      : liveTodayStatus.secondsRemainingInCurrentBlock
                  )}
                </span>
              </button>
            </div>
          )}

          {/* Main Content Area */}
          <main className="flex-1 px-4 py-2">
            {activeTab === 'home' && (
              <HomeRoutineTab
                onDataRestored={handleDataRestored}
                onOpenWeeklyRoutine={openWeeklyRoutineAtCurrent}
              />
            )}
            {activeTab === 'checklist' && <DailyChecklistTab key={dataRefreshKey} />}
            {activeTab === 'lookmaxing' && <LookmaxingTab key={dataRefreshKey} />}
            {activeTab === 'note' && <NoteTab key={dataRefreshKey} />}
          </main>

          {/* Bottom Navigation */}
          <BottomNav
            activeTab={activeTab}
            onSelectTab={setActiveTab}
            onLongPressHome={openWeeklyRoutineAtCurrent}
          />

          {/* Weekly Routine & Free-Time Hub (Hold Routine Tab) */}
          <WeeklyRoutineOverlay
            isOpen={isWeeklyRoutineOpen}
            onClose={() => setIsWeeklyRoutineOpen(false)}
            planner={routinePlanner}
            onChangePlanner={updateRoutinePlanner}
            nowMs={nowMs}
            focusCurrentToken={focusCurrentToken}
          />

          {/* Live Debug Console Modal */}
          <DebugConsole
            isOpen={isConsoleOpen}
            onClose={() => setIsConsoleOpen(false)}
            logs={logs}
            onClear={() => logger.clear()}
          />
        </div>
      </div>
    </ErrorBoundary>
  );
}
