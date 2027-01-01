import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  ActiveRoutineTimer,
  FreeTimeActivity,
  FreeTimeDayFilter,
  RoutinePlannerState,
  RoutineScheduleBlock,
  RoutineTargetSlot,
  WeekdayIndex
} from '../types';
import {
  WEEKLY_DAY_ORDER,
  WEEKLY_ROUTINE_BY_DAY,
  WEEKLY_SUMMARY_ROWS,
  SUNDAY_SLEEP_IMPACT_POINTS,
  MORNING_EVENING_WHEEL,
  PILLOWCASE_ROTATION_CYCLE,
  computeAutoScheduledSubSlots,
  computeEarlyUnlockBonusMinutes,
  computeLiveDayStatus,
  formatMinutesAsClock,
  formatMinutesAsDuration,
  formatSecondsClock,
  getActivityTargetSlot,
  getBlockTargetSlot,
  getFreeTimeFilterLabel,
  getTargetSlotLabel,
  matchesFreeTimeDayFilter
} from '../data/weeklyRoutineData';
import { formatLocalIso, getTodayLocalIso } from '../utils/habitTracker';
import {
  X,
  Clock,
  Play,
  Pause,
  RotateCcw,
  Plus,
  Trash2,
  Check,
  Sparkles,
  Dumbbell,
  Moon,
  Sun,
  Calendar,
  Timer,
  Zap,
  Edit3,
  CheckCircle2,
  ChevronRight,
  Droplets,
  RefreshCw,
  Sunrise
} from 'lucide-react';
import { MorningRoutineSection } from './MorningRoutineSection';

interface WeeklyRoutineOverlayProps {
  isOpen: boolean;
  onClose: () => void;
  planner: RoutinePlannerState;
  onChangePlanner: (next: RoutinePlannerState) => void;
  nowMs: number;
  focusCurrentToken?: number;
}

type OverlaySectionTab = 'day' | 'freetime' | 'summary';

const DAY_FILTER_OPTIONS: { value: FreeTimeDayFilter; label: string }[] = [
  { value: 'all', label: 'Tutti i giorni' },
  { value: 'weekdays', label: 'Lun – Ven' },
  { value: 'gym_days', label: 'Lun · Mer · Ven' },
  { value: 'rest_days', label: 'Mar · Gio' },
  { value: 'weekend', label: 'Sab · Dom' },
  { value: 1, label: 'Solo Lunedì' },
  { value: 2, label: 'Solo Martedì' },
  { value: 3, label: 'Solo Mercoledì' },
  { value: 4, label: 'Solo Giovedì' },
  { value: 5, label: 'Solo Venerdì' },
  { value: 6, label: 'Solo Sabato' },
  { value: 0, label: 'Solo Domenica' }
];

const QUICK_DURATION_PRESETS = [10, 15, 20, 30, 45, 60];

type SlotFilterValue = 'all' | RoutineTargetSlot;

const TARGET_SLOT_OPTIONS: { value: RoutineTargetSlot; shortLabel: string; label: string }[] = [
  {
    value: 'free_time',
    shortLabel: 'Tempo Libero',
    label: 'Tempo Libero / Riposo'
  },
  {
    value: 'morning_mewing',
    shortLabel: '06:00 Mewing',
    label: 'Mattina 06:00–06:45 (Mewing & Viso)'
  },
  {
    value: 'afternoon_posture',
    shortLabel: '16:15 Postura',
    label: 'Pomeriggio 16:15 (Stretching & Postura)'
  }
];

export function playSoftTimerChime() {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const notes = [523.25, 659.25, 783.99];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.001, ctx.currentTime + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.12, ctx.currentTime + idx * 0.14 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + idx * 0.14 + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + idx * 0.14);
      osc.stop(ctx.currentTime + idx * 0.14 + 0.38);
    });
  } catch {
    // Audio playback blocked or unavailable
  }
}

export function getResolvedTimerRemainingSec(
  timer: ActiveRoutineTimer | null,
  nowMs: number
): number {
  if (!timer) return 0;
  if (!timer.isRunning || !timer.endAtMs) {
    return Math.max(0, Math.round(timer.remainingSec));
  }
  return Math.max(0, Math.ceil((timer.endAtMs - nowMs) / 1000));
}

export const WeeklyRoutineOverlay: React.FC<WeeklyRoutineOverlayProps> = ({
  isOpen,
  onClose,
  planner,
  onChangePlanner,
  nowMs,
  focusCurrentToken = 0
}) => {
  const nowDate = useMemo(() => new Date(nowMs), [nowMs]);
  const todayIndex = nowDate.getDay() as WeekdayIndex;
  const todayIso = formatLocalIso(nowDate);
  const prevTodayIndexRef = useRef<WeekdayIndex>(todayIndex);

  const [selectedDay, setSelectedDay] = useState<WeekdayIndex>(todayIndex);
  const [sectionTab, setSectionTab] = useState<OverlaySectionTab>('day');
  const [slotFilter, setSlotFilter] = useState<SlotFilterValue>('free_time');

  useEffect(() => {
    const prevIdx = prevTodayIndexRef.current;
    if (prevIdx !== todayIndex) {
      prevTodayIndexRef.current = todayIndex;
      setSelectedDay((curr) => (curr === prevIdx ? todayIndex : curr));
    }
  }, [todayIndex]);

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const [jumpSeq, setJumpSeq] = useState<number>(0);
  const [pendingScrollMode, setPendingScrollMode] = useState<'auto' | 'timer'>('auto');
  const [flashTargetKey, setFlashTargetKey] = useState<string | null>(null);

  // Activity form state
  const [isAddFormOpen, setIsAddFormOpen] = useState(false);
  const [editingActivityId, setEditingActivityId] = useState<string | null>(null);
  const [formTitle, setFormTitle] = useState('');
  const [formDuration, setFormDuration] = useState(30);
  const [formDayFilter, setFormDayFilter] = useState<FreeTimeDayFilter>('all');
  const [formTargetSlot, setFormTargetSlot] = useState<RoutineTargetSlot>('free_time');
  const [formNotes, setFormNotes] = useState('');
  const [showOtherDaysActivities, setShowOtherDaysActivities] = useState(false);
  const [isMorningOpen, setIsMorningOpen] = useState(false);

  const jumpToCurrentActivity = (mode: 'auto' | 'timer' = 'auto') => {
    const openDate = new Date();
    const openDay = openDate.getDay() as WeekdayIndex;
    const openIso = getTodayLocalIso();
    const openProfile = WEEKLY_ROUTINE_BY_DAY[openDay];
    const openLive = computeLiveDayStatus(
      openProfile,
      openDate,
      planner.earlyUnlocks[openIso]
    );
    const activeSlot = openLive.isInFreeTimeNow
      ? 'free_time'
      : getBlockTargetSlot(openProfile, openLive.currentBlock);

    setSelectedDay(openDay);
    setSlotFilter(activeSlot ?? 'free_time');

    const currentTimer = planner.activeTimer;
    if (mode === 'timer' && currentTimer?.sourceType === 'activity') {
      const slotItems = activeSlot
        ? computeAutoScheduledSubSlots(
            openProfile,
            planner.activities,
            activeSlot,
            openDate,
            planner.earlyUnlocks[openIso]
          ).items
        : [];
      const foundInDay = slotItems.some((item) => item.activity.id === currentTimer.sourceId);
      if (foundInDay) {
        setSectionTab('day');
      } else {
        const matchedAct = planner.activities.find((a) => a.id === currentTimer.sourceId);
        if (matchedAct) {
          setSlotFilter(getActivityTargetSlot(matchedAct));
        } else {
          setSlotFilter('all');
        }
        setSectionTab('freetime');
      }
    } else {
      setSectionTab('day');
    }

    setPendingScrollMode(mode);
    setJumpSeq((seq) => seq + 1);
  };

  // Sync selectedDay to today & jump directly to current activity when opened
  useEffect(() => {
    if (isOpen) {
      jumpToCurrentActivity(planner.activeTimer ? 'timer' : 'auto');
    } else {
      setFlashTargetKey(null);
      setIsMorningOpen(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, focusCurrentToken]);

  // Smoothly scroll directly to the active block / sub-activity card after view updates
  useEffect(() => {
    if (!isOpen || jumpSeq === 0) return;

    let rafId = 0;
    let timeoutId = 0;
    let verifyTimeoutId = 0;
    let clearFlashId = 0;

    const executeScroll = () => {
      const container = scrollContainerRef.current;
      if (!container) return;

      const curDate = new Date();
      const curDay = curDate.getDay() as WeekdayIndex;
      const curIso = getTodayLocalIso();
      const curProfile = WEEKLY_ROUTINE_BY_DAY[curDay];
      const curLive = computeLiveDayStatus(curProfile, curDate, planner.earlyUnlocks[curIso]);
      const curSlot: RoutineTargetSlot | null = curLive.isInFreeTimeNow
        ? 'free_time'
        : getBlockTargetSlot(curProfile, curLive.currentBlock);
      const curAuto = curSlot
        ? computeAutoScheduledSubSlots(
            curProfile,
            planner.activities,
            curSlot,
            curDate,
            planner.earlyUnlocks[curIso]
          )
        : null;

      let targetEl: HTMLElement | null = null;
      let targetKey: string | null = null;
      const nodes = Array.from(
        container.querySelectorAll('[data-subslot-id], [data-activity-id], [data-block-id]')
      ) as HTMLElement[];

      const curTimer = planner.activeTimer;
      if (pendingScrollMode === 'timer' && curTimer) {
        if (curTimer.sourceType === 'activity') {
          targetEl =
            nodes.find((n) => n.getAttribute('data-subslot-id') === curTimer.sourceId) ||
            nodes.find((n) => n.getAttribute('data-activity-id') === curTimer.sourceId) ||
            null;
          targetKey = targetEl ? curTimer.sourceId : null;
        } else {
          targetEl =
            nodes.find((n) => n.getAttribute('data-block-id') === curTimer.sourceId) || null;
          targetKey = targetEl ? curTimer.sourceId : null;
        }
      }

      if (!targetEl) {
        const activeSubId = curAuto?.activeItem?.activity.id;
        if (activeSubId) {
          targetEl = nodes.find((n) => n.getAttribute('data-subslot-id') === activeSubId) || null;
          if (targetEl) targetKey = activeSubId;
        }
      }

      if (!targetEl) {
        const freeBlockId = curLive.isInFreeTimeNow
          ? curProfile.blocks.find((b) => b.isFreeTime)?.id
          : undefined;
        const blockIdToFind = curLive.currentBlock?.id || freeBlockId;
        if (blockIdToFind) {
          targetEl =
            nodes.find((n) => n.getAttribute('data-block-id') === blockIdToFind) ||
            (freeBlockId
              ? nodes.find((n) => n.getAttribute('data-block-id') === freeBlockId) || null
              : null);
          if (targetEl) targetKey = targetEl.getAttribute('data-block-id');
        }
      }

      if (targetEl) {
        const computeTopAlign = () => {
          const containerRect = container.getBoundingClientRect();
          const elRect = targetEl!.getBoundingClientRect();
          const offsetInside = elRect.top - containerRect.top + container.scrollTop;
          const maxScroll = Math.max(0, container.scrollHeight - container.clientHeight);
          return Math.min(maxScroll, Math.max(0, offsetInside - 8));
        };

        const desiredTop = computeTopAlign();
        container.scrollTo({
          top: desiredTop,
          behavior: 'smooth'
        });

        verifyTimeoutId = window.setTimeout(() => {
          const updatedTop = computeTopAlign();
          if (Math.abs(container.scrollTop - updatedTop) > 24) {
            container.scrollTop = updatedTop;
          }
        }, 220);

        if (targetKey) {
          setFlashTargetKey(targetKey);
          clearFlashId = window.setTimeout(() => {
            setFlashTargetKey(null);
          }, 2000);
        }
      }
    };

    rafId = window.requestAnimationFrame(() => {
      timeoutId = window.setTimeout(executeScroll, 50);
    });

    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(timeoutId);
      window.clearTimeout(verifyTimeoutId);
      window.clearTimeout(clearFlashId);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, jumpSeq]);

  if (!isOpen) return null;

  const profile = WEEKLY_ROUTINE_BY_DAY[selectedDay];
  const todayProfile = WEEKLY_ROUTINE_BY_DAY[todayIndex];
  const isViewingToday = selectedDay === todayIndex;

  const todayEarlyUnlockHhMm = isViewingToday ? planner.earlyUnlocks[todayIso] : undefined;
  const earlyBonusMinutes = isViewingToday
    ? computeEarlyUnlockBonusMinutes(profile, todayEarlyUnlockHhMm)
    : 0;
  const totalAvailableFreeMinutes = profile.baseFreeTimeMinutes + earlyBonusMinutes;

  const liveStatus = computeLiveDayStatus(
    todayProfile,
    nowDate,
    planner.earlyUnlocks[todayIso]
  );

  const heroTargetSlot: RoutineTargetSlot | null = liveStatus.isInFreeTimeNow
    ? 'free_time'
    : getBlockTargetSlot(todayProfile, liveStatus.currentBlock);
  const heroAutoSlotData = heroTargetSlot
    ? computeAutoScheduledSubSlots(
        todayProfile,
        planner.activities,
        heroTargetSlot,
        nowDate,
        planner.earlyUnlocks[todayIso]
      )
    : null;

  const selectedDayAutoBySlot = {
    morning_mewing: computeAutoScheduledSubSlots(
      profile,
      planner.activities,
      'morning_mewing',
      nowDate,
      todayEarlyUnlockHhMm
    ),
    afternoon_posture: computeAutoScheduledSubSlots(
      profile,
      planner.activities,
      'afternoon_posture',
      nowDate,
      todayEarlyUnlockHhMm
    ),
    free_time: computeAutoScheduledSubSlots(
      profile,
      planner.activities,
      'free_time',
      nowDate,
      todayEarlyUnlockHhMm
    )
  };

  // Timer controls
  const activeTimer = planner.activeTimer;
  const resolvedRemainingSec = getResolvedTimerRemainingSec(activeTimer, nowMs);
  const timerProgressPct = activeTimer
    ? Math.min(
        100,
        Math.max(
          0,
          Math.round(
            ((activeTimer.durationSec - resolvedRemainingSec) /
              Math.max(1, activeTimer.durationSec)) *
              100
          )
        )
      )
    : 0;

  const startNewTimer = (
    label: string,
    minutes: number,
    sourceType: ActiveRoutineTimer['sourceType'],
    sourceId: string,
    exactSeconds?: number
  ) => {
    const durationSec = Math.max(
      1,
      exactSeconds !== undefined ? Math.round(exactSeconds) : Math.round(minutes * 60)
    );
    const startedAtMs = Date.now();
    const newTimer: ActiveRoutineTimer = {
      id: `tm_${startedAtMs}`,
      label,
      sourceType,
      sourceId,
      durationSec,
      remainingSec: durationSec,
      isRunning: true,
      startedAtMs,
      endAtMs: startedAtMs + durationSec * 1000
    };
    onChangePlanner({
      ...planner,
      activeTimer: newTimer
    });
  };

  const togglePauseActiveTimer = () => {
    if (!activeTimer) return;
    if (activeTimer.isRunning) {
      const rem = getResolvedTimerRemainingSec(activeTimer, Date.now());
      onChangePlanner({
        ...planner,
        activeTimer: {
          ...activeTimer,
          isRunning: false,
          remainingSec: rem,
          startedAtMs: null,
          endAtMs: null
        }
      });
    } else {
      const rem = Math.max(1, getResolvedTimerRemainingSec(activeTimer, Date.now()));
      const now = Date.now();
      onChangePlanner({
        ...planner,
        activeTimer: {
          ...activeTimer,
          isRunning: true,
          remainingSec: rem,
          startedAtMs: now,
          endAtMs: now + rem * 1000
        }
      });
    }
  };

  const addMinutesToActiveTimer = (deltaMinutes: number) => {
    if (!activeTimer) return;
    const currentRem = getResolvedTimerRemainingSec(activeTimer, Date.now());
    const nextRem = Math.max(60, Math.min(86400, currentRem + deltaMinutes * 60));
    const nextDuration = Math.max(activeTimer.durationSec, nextRem);
    const now = Date.now();
    onChangePlanner({
      ...planner,
      activeTimer: {
        ...activeTimer,
        durationSec: nextDuration,
        remainingSec: nextRem,
        startedAtMs: activeTimer.isRunning ? now : null,
        endAtMs: activeTimer.isRunning ? now + nextRem * 1000 : null
      }
    });
  };

  const resetActiveTimer = () => {
    if (!activeTimer) return;
    onChangePlanner({
      ...planner,
      activeTimer: {
        ...activeTimer,
        isRunning: false,
        remainingSec: activeTimer.durationSec,
        startedAtMs: null,
        endAtMs: null
      }
    });
  };

  const clearActiveTimer = () => {
    onChangePlanner({
      ...planner,
      activeTimer: null
    });
  };

  // Universal "Inizia Riposo" early-rest handler (works on any day up to bedtime)
  const realTodayUnlockHhMm = planner.earlyUnlocks[todayIso];
  const nowHhMmStr = `${String(nowDate.getHours()).padStart(2, '0')}:${String(
    nowDate.getMinutes()
  ).padStart(2, '0')}`;
  const potentialEarlyBonusMinutes = computeEarlyUnlockBonusMinutes(todayProfile, nowHhMmStr);
  const todayEarlyRestBonusMinutes = computeEarlyUnlockBonusMinutes(
    todayProfile,
    realTodayUnlockHhMm
  );

  const handleStartEarlyUnlock = () => {
    const freshNow = new Date();
    const freshTodayIso = getTodayLocalIso();
    // Never overwrite if today's early rest was already started
    if (planner.earlyUnlocks[freshTodayIso]) return;
    const hh = String(freshNow.getHours()).padStart(2, '0');
    const mm = String(freshNow.getMinutes()).padStart(2, '0');
    onChangePlanner({
      ...planner,
      earlyUnlocks: {
        ...planner.earlyUnlocks,
        [freshTodayIso]: `${hh}:${mm}`
      }
    });
  };

  const handleCancelEarlyUnlock = () => {
    const freshTodayIso = getTodayLocalIso();
    if (!planner.earlyUnlocks[freshTodayIso]) return;
    const nextUnlocks = { ...planner.earlyUnlocks };
    delete nextUnlocks[freshTodayIso];
    onChangePlanner({
      ...planner,
      earlyUnlocks: nextUnlocks,
      activeTimer:
        planner.activeTimer?.sourceType === 'auto_free' ? null : planner.activeTimer
    });
  };

  // Activities filtering & free-time budget (morning/posture slots do not subtract from evening free time)
  const dayActivities = planner.activities.filter((a) =>
    matchesFreeTimeDayFilter(a.dayFilter, selectedDay)
  );
  const freeTimeDayActivities = dayActivities.filter(
    (a) => getActivityTargetSlot(a) === 'free_time'
  );
  const visibleSlotActivities =
    slotFilter === 'all'
      ? dayActivities
      : dayActivities.filter((a) => getActivityTargetSlot(a) === slotFilter);
  const otherActivities = planner.activities.filter(
    (a) => !matchesFreeTimeDayFilter(a.dayFilter, selectedDay)
  );
  const plannedMinutesToday = freeTimeDayActivities.reduce(
    (sum, a) => sum + a.durationMinutes,
    0
  );
  const effectiveAvailableFreeMinutes = isViewingToday
    ? liveStatus.totalRemainingFreeMinutesToday
    : totalAvailableFreeMinutes;
  const remainingUnbookedMinutes = effectiveAvailableFreeMinutes - plannedMinutesToday;

  const isActivityCompletedToday = (act: FreeTimeActivity) =>
    Boolean(act.completedDates?.includes(todayIso));

  const toggleActivityDoneToday = (actId: string) => {
    const nextActivities = planner.activities.map((a) => {
      if (a.id !== actId) return a;
      const currentDates = Array.isArray(a.completedDates) ? a.completedDates : [];
      const exists = currentDates.includes(todayIso);
      const updatedDates = exists
        ? currentDates.filter((d) => d !== todayIso)
        : [...currentDates, todayIso].slice(-60);
      return { ...a, completedDates: updatedDates };
    });
    onChangePlanner({ ...planner, activities: nextActivities });
  };

  const openCreateActivityForm = (overrideSlot?: RoutineTargetSlot) => {
    const initialSlot: RoutineTargetSlot =
      overrideSlot ?? (slotFilter === 'all' ? 'free_time' : slotFilter);
    setEditingActivityId(null);
    setFormTitle('');
    setFormDuration(initialSlot === 'free_time' ? 30 : 15);
    setFormDayFilter(initialSlot === 'morning_mewing' ? 'all' : selectedDay);
    setFormTargetSlot(initialSlot);
    setFormNotes('');
    setIsAddFormOpen(true);
  };

  const openEditActivityForm = (act: FreeTimeActivity) => {
    setEditingActivityId(act.id);
    setFormTitle(act.title);
    setFormDuration(act.durationMinutes);
    setFormDayFilter(act.dayFilter);
    setFormTargetSlot(getActivityTargetSlot(act));
    setFormNotes(act.notes || '');
    setIsAddFormOpen(true);
  };

  const handleSaveActivity = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = formTitle.trim();
    if (!cleanTitle) return;
    const safeMinutes = Math.max(5, Math.min(720, Math.round(formDuration) || 15));

    let nextActivities: FreeTimeActivity[];
    if (editingActivityId) {
      nextActivities = planner.activities.map((a) => {
        if (a.id === editingActivityId) {
          return {
            ...a,
            title: cleanTitle.slice(0, 140),
            durationMinutes: safeMinutes,
            dayFilter: formDayFilter,
            targetSlot: formTargetSlot,
            notes: formNotes.trim().slice(0, 500),
            autoStartWhenFreeOpens: false
          };
        }
        return a;
      });
    } else {
      const newActivity: FreeTimeActivity = {
        id: `ft_${Date.now()}`,
        title: cleanTitle.slice(0, 140),
        durationMinutes: safeMinutes,
        dayFilter: formDayFilter,
        targetSlot: formTargetSlot,
        notes: formNotes.trim().slice(0, 500),
        autoStartWhenFreeOpens: false,
        completedDates: []
      };
      nextActivities = [...planner.activities, newActivity];
    }

    onChangePlanner({
      ...planner,
      activities: nextActivities
    });
    setSlotFilter(formTargetSlot);
    setIsAddFormOpen(false);
    setEditingActivityId(null);
  };

  const handleDeleteActivity = (actId: string) => {
    onChangePlanner({
      ...planner,
      activities: planner.activities.filter((a) => a.id !== actId)
    });
  };

  const getBlockCategoryStyle = (block: RoutineScheduleBlock, isCurrent: boolean) => {
    if (block.isFreeTime) {
      return isCurrent
        ? 'bg-emerald-500/15 border-emerald-400/60 shadow-lg shadow-emerald-500/10'
        : 'bg-emerald-950/25 border-emerald-500/35';
    }
    if (block.category === 'gym') {
      return isCurrent
        ? 'bg-sky-500/15 border-sky-400/60 shadow-lg shadow-sky-500/10'
        : 'bg-sky-950/25 border-sky-500/30';
    }
    if (block.category === 'posture') {
      return isCurrent
        ? 'bg-cyan-500/15 border-cyan-400/60 shadow-lg shadow-cyan-500/10'
        : 'bg-cyan-950/20 border-cyan-500/30';
    }
    if (isCurrent) {
      return 'bg-[#00FFD1]/10 border-[#00FFD1]/50 shadow-lg shadow-[#00FFD1]/10';
    }
    return 'bg-white/[0.03] border-white/10';
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex justify-center animate-in fade-in duration-150">
      <div className="w-full max-w-md h-full bg-[#0B0F17] border-x border-white/10 flex flex-col overflow-hidden shadow-2xl">
        {/* Top Bar */}
        <div className="px-4 pt-3.5 pb-3 border-b border-white/10 bg-[#0B0F17]/95 flex items-center justify-between gap-2 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#00FFD1] uppercase tracking-wider">
              <Calendar className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">
                Oggi: {WEEKLY_ROUTINE_BY_DAY[todayIndex].fullLabel} ·{' '}
                <span className="font-mono tabular-nums">
                  {nowDate.toLocaleTimeString('it-IT', {
                    hour: '2-digit',
                    minute: '2-digit',
                    second: '2-digit'
                  })}
                </span>
              </span>
            </div>
            <h2 className="text-base font-extrabold text-white tracking-tight truncate">
              Routine &amp; Tempo Libero
            </h2>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setIsMorningOpen(true)}
              aria-label="Apri sezione Mattina"
              className="h-11 min-w-[52px] px-2 rounded-2xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/40 flex flex-col items-center justify-center gap-0.5 text-amber-200 hover:text-amber-100 active:scale-95 transition-all cursor-pointer shrink-0"
            >
              <Sunrise className="w-4 h-4 shrink-0" />
              <span className="text-[9px] font-extrabold leading-none tracking-wide">
                Mattina
              </span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Chiudi Routine Settimanale"
              className="w-11 h-11 rounded-2xl bg-white/5 hover:bg-white/10 border border-white/10 flex items-center justify-center text-gray-300 hover:text-white active:scale-95 transition-all cursor-pointer shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* 7-Day Selector Strip */}
        <div className="px-3 py-2.5 border-b border-white/10 bg-black/30 shrink-0">
          <div className="grid grid-cols-7 gap-1">
            {WEEKLY_DAY_ORDER.map((dayIdx) => {
              const dProfile = WEEKLY_ROUTINE_BY_DAY[dayIdx];
              const isSelected = selectedDay === dayIdx;
              const isRealToday = todayIndex === dayIdx;
              const hasGym = dayIdx === 1 || dayIdx === 3 || dayIdx === 5;
              return (
                <button
                  key={dayIdx}
                  type="button"
                  onClick={() => {
                    setSelectedDay(dayIdx);
                    setFlashTargetKey(null);
                    window.requestAnimationFrame(() => {
                      scrollContainerRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
                    });
                  }}
                  className={`min-h-[46px] rounded-xl flex flex-col items-center justify-center transition-all cursor-pointer relative px-1 ${
                    isSelected
                      ? 'bg-[#00FFD1]/15 text-[#00FFD1] border border-[#00FFD1]/50 shadow-neon'
                      : isRealToday
                      ? 'bg-white/10 text-white border border-white/25'
                      : 'bg-white/[0.03] text-gray-400 border border-white/5 hover:bg-white/[0.07] hover:text-white'
                  }`}
                >
                  <span className="text-[11px] font-extrabold tracking-wide">
                    {dProfile.shortLabel}
                  </span>
                  <span className="text-[9px] font-semibold opacity-80">
                    {isRealToday ? 'Oggi' : hasGym ? 'Gym' : dayIdx === 6 || dayIdx === 0 ? 'Wknd' : 'Rip'}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Live Automatic Schedule & Active Timer Banner */}
        <div className="px-4 py-3 border-b border-white/10 bg-gradient-to-br from-slate-900/90 via-[#0B0F17] to-cyan-950/30 shrink-0 space-y-2.5">
          {activeTimer ? (
            <div className="p-3 rounded-2xl bg-black/50 border border-[#00FFD1]/40 space-y-2.5">
              <button
                type="button"
                onClick={() => jumpToCurrentActivity('timer')}
                className="w-full text-left flex items-start justify-between gap-2 cursor-pointer group"
              >
                <div className="min-w-0">
                  <div className="text-[10px] font-bold text-[#00FFD1] uppercase tracking-wider flex items-center gap-1.5">
                    <Timer className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {resolvedRemainingSec === 0
                        ? 'Timer Completato'
                        : activeTimer.isRunning
                        ? 'Timer in Corso · Tocca per andare'
                        : 'Timer in Pausa · Tocca per andare'}
                    </span>
                  </div>
                  <p className="text-xs font-extrabold text-white truncate mt-0.5 group-hover:text-[#00FFD1] transition-colors">
                    {activeTimer.label}
                  </p>
                </div>
                <span
                  className={`font-mono tabular-nums text-xl font-black shrink-0 ${
                    resolvedRemainingSec === 0 ? 'text-emerald-400' : 'text-[#00FFD1]'
                  }`}
                >
                  {formatSecondsClock(resolvedRemainingSec)}
                </span>
              </button>

              <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
                <div
                  className="h-full bg-[#00FFD1] transition-all duration-300"
                  style={{ width: `${timerProgressPct}%` }}
                />
              </div>

              <div className="grid grid-cols-4 gap-1.5">
                <button
                  type="button"
                  onClick={togglePauseActiveTimer}
                  className="min-h-[38px] rounded-xl bg-[#00FFD1] text-black font-extrabold text-[11px] flex items-center justify-center gap-1 cursor-pointer active:scale-95 transition-all"
                >
                  {activeTimer.isRunning ? (
                    <>
                      <Pause className="w-3.5 h-3.5" />
                      <span>Pausa</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-3.5 h-3.5" />
                      <span>Avvia</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => addMinutesToActiveTimer(5)}
                  className="min-h-[38px] rounded-xl bg-white/10 hover:bg-white/15 text-white font-bold text-[11px] cursor-pointer active:scale-95 transition-all"
                >
                  +5 min
                </button>
                <button
                  type="button"
                  onClick={resetActiveTimer}
                  aria-label="Reset timer"
                  className="min-h-[38px] rounded-xl bg-white/10 hover:bg-white/15 text-gray-200 font-bold text-[11px] flex items-center justify-center gap-1 cursor-pointer active:scale-95 transition-all"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset</span>
                </button>
                <button
                  type="button"
                  onClick={clearActiveTimer}
                  className="min-h-[38px] rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 font-bold text-[11px] cursor-pointer active:scale-95 transition-all"
                >
                  Stop
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => jumpToCurrentActivity('auto')}
              className={`w-full text-left p-3 rounded-2xl border space-y-2 cursor-pointer transition-all active:scale-[0.99] ${
                liveStatus.isInFreeTimeNow
                  ? 'bg-emerald-500/10 border-emerald-400/45 hover:bg-emerald-500/15'
                  : liveStatus.isSleepingNow
                  ? 'bg-indigo-950/35 border-indigo-400/35 hover:bg-indigo-950/50'
                  : 'bg-white/[0.04] border-white/10 hover:bg-white/[0.07]'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div
                    className={`text-[10px] font-bold uppercase tracking-wider flex items-center gap-1.5 ${
                      liveStatus.isInFreeTimeNow
                        ? 'text-emerald-300'
                        : liveStatus.isSleepingNow
                        ? 'text-indigo-300'
                        : 'text-gray-400'
                    }`}
                  >
                    {liveStatus.isSleepingNow ? (
                      <Moon className="w-3.5 h-3.5 text-indigo-300 shrink-0" />
                    ) : (
                      <Clock className="w-3.5 h-3.5 text-[#00FFD1] shrink-0" />
                    )}
                    <span className="truncate">
                      {liveStatus.isInFreeTimeNow
                        ? `${
                            realTodayUnlockHhMm
                              ? `Riposo attivo dalle ${realTodayUnlockHhMm}`
                              : 'Tempo Libero ORA'
                          } · fino alle ${formatMinutesAsClock(
                            liveStatus.currentFreeEndMin ?? todayProfile.freeTimeWindowEndMin
                          )}`
                        : liveStatus.isSleepingNow
                        ? `Sonno & Recupero (${liveStatus.currentBlock?.timeLabel || '21:30–06:00'})`
                        : heroAutoSlotData?.activeItem
                        ? `Automatico ORA · ${heroAutoSlotData.activeItem.timeRangeLabel}`
                        : `Fascia Attuale (${liveStatus.currentBlock?.timeLabel || '--:--'})`}
                    </span>
                  </div>
                  <p className="text-xs font-extrabold text-white truncate mt-0.5">
                    {liveStatus.isInFreeTimeNow
                      ? heroAutoSlotData?.activeItem
                        ? `Restano ${formatMinutesAsDuration(
                            liveStatus.remainingMinutesRightNow
                          )} · ${heroAutoSlotData.activeItem.activity.title}`
                        : `Riposo attivo · restano ${formatMinutesAsDuration(
                            liveStatus.remainingMinutesRightNow
                          )}`
                      : liveStatus.isSleepingNow
                      ? `Tempo libero terminato alle ${formatMinutesAsClock(
                          todayProfile.freeTimeWindowEndMin
                        )} · 0 min restanti`
                      : heroAutoSlotData?.activeItem
                      ? heroAutoSlotData.activeItem.activity.title
                      : liveStatus.currentBlock?.title || 'Routine Giornaliera'}
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <span
                    className={`font-mono tabular-nums text-sm font-black block ${
                      liveStatus.isInFreeTimeNow
                        ? 'text-emerald-300'
                        : liveStatus.isSleepingNow
                        ? 'text-indigo-300'
                        : 'text-[#00FFD1]'
                    }`}
                  >
                    -
                    {formatSecondsClock(
                      liveStatus.isInFreeTimeNow && liveStatus.secondsRemainingInFreeTime !== null
                        ? liveStatus.secondsRemainingInFreeTime
                        : heroAutoSlotData?.activeItem
                        ? heroAutoSlotData.activeItem.remainingSeconds
                        : liveStatus.secondsRemainingInCurrentBlock
                    )}
                  </span>
                  <span className="text-[10px] text-gray-400 font-semibold">
                    {liveStatus.isInFreeTimeNow
                      ? `alle ${formatMinutesAsClock(
                          liveStatus.currentFreeEndMin ?? todayProfile.freeTimeWindowEndMin
                        )}`
                      : liveStatus.isSleepingNow
                      ? `sveglia ${formatMinutesAsClock(todayProfile.blocks[0]?.startMin ?? 360)}`
                      : heroAutoSlotData?.activeItem
                      ? `alle ${formatMinutesAsClock(heroAutoSlotData.activeItem.endMin)}`
                      : 'al prossimo'}
                  </span>
                </div>
              </div>

              <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
                <div
                  className={`h-full transition-all duration-300 ${
                    liveStatus.isInFreeTimeNow
                      ? 'bg-gradient-to-r from-emerald-400 to-[#00FFD1]'
                      : liveStatus.isSleepingNow
                      ? 'bg-gradient-to-r from-indigo-400 to-indigo-300'
                      : 'bg-gradient-to-r from-[#00FFD1] to-sky-400'
                  }`}
                  style={{ width: `${liveStatus.currentBlockProgressPct}%` }}
                />
              </div>

              <div className="flex items-center justify-between gap-2 pt-0.5 text-[11px] font-semibold text-gray-300">
                <span className="truncate">
                  {liveStatus.isInFreeTimeNow && liveStatus.secondsRemainingInFreeTime !== null ? (
                    heroAutoSlotData?.nextItem ? (
                      <span className="text-emerald-200">
                        Dopo ({heroAutoSlotData.nextItem.timeRangeLabel}):{' '}
                        <strong>{heroAutoSlotData.nextItem.activity.title}</strong>
                      </span>
                    ) : liveStatus.totalRemainingFreeMinutesToday >
                      liveStatus.remainingMinutesRightNow ? (
                      <span className="text-emerald-200 font-bold">
                        Totale restante oggi:{' '}
                        {formatMinutesAsDuration(liveStatus.totalRemainingFreeMinutesToday)}
                      </span>
                    ) : (
                      <span className="text-emerald-200">
                        Automatico sull&apos;ora reale · poi sonno alle{' '}
                        {formatMinutesAsClock(
                          liveStatus.currentFreeEndMin ?? todayProfile.freeTimeWindowEndMin
                        )}
                      </span>
                    )
                  ) : heroAutoSlotData?.nextItem ? (
                    <span>
                      Prossimo ({heroAutoSlotData.nextItem.timeRangeLabel}):{' '}
                      <strong className="text-white">{heroAutoSlotData.nextItem.activity.title}</strong>
                    </span>
                  ) : liveStatus.secondsUntilFreeTimeStarts !== null ? (
                    <span>
                      Tempo libero alle{' '}
                      <strong className="text-white font-mono">
                        {formatMinutesAsClock(
                          liveStatus.nextFreeStartMin ?? todayProfile.freeTimeWindowStartMin
                        )}
                      </strong>{' '}
                      · tra{' '}
                      <strong className="text-emerald-300 font-mono tabular-nums">
                        {formatSecondsClock(liveStatus.secondsUntilFreeTimeStarts)}
                      </strong>
                    </span>
                  ) : (
                    <span>
                      {liveStatus.hasFreeTimePassedToday
                        ? 'Fascia serale conclusa · Riposo notturno attivo'
                        : `Tempo libero oggi: ${todayProfile.freeTimeSummary}`}
                    </span>
                  )}
                </span>

                <span className="text-[10px] font-bold text-[#00FFD1] shrink-0">
                  Vai ora ↓
                </span>
              </div>
            </button>
          )}

          {/* Universal "Inizia Riposo" Action (works independently of fixed slots until bedtime) */}
          {!liveStatus.isSleepingNow &&
            !liveStatus.hasFreeTimePassedToday &&
            (!liveStatus.isInFreeTimeNow || Boolean(realTodayUnlockHhMm)) && (
              <div className="flex items-center gap-2">
                {realTodayUnlockHhMm ? (
                  <div className="w-full px-3 py-2 rounded-xl bg-emerald-500/15 border border-emerald-400/40 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[11px] font-extrabold text-emerald-200 truncate">
                        Riposo già attivo oggi (dalle {realTodayUnlockHhMm}) · fino alle{' '}
                        {formatMinutesAsClock(todayProfile.freeTimeWindowEndMin)}
                      </p>
                      <p className="text-[10px] font-semibold text-emerald-300/90">
                        {todayEarlyRestBonusMinutes > 0
                          ? `+${formatMinutesAsDuration(
                              todayEarlyRestBonusMinutes
                            )} aggiunti · restano ${formatMinutesAsDuration(
                              liveStatus.remainingMinutesRightNow
                            )}`
                          : `Restano ${formatMinutesAsDuration(liveStatus.remainingMinutesRightNow)}`}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleCancelEarlyUnlock}
                      className="min-h-[44px] px-3 rounded-lg bg-white/10 hover:bg-white/20 border border-white/15 text-[11px] font-bold text-white shrink-0 cursor-pointer active:scale-95 transition-all"
                    >
                      Disattiva
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={handleStartEarlyUnlock}
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black font-black text-xs flex items-center justify-center gap-2 shadow-lg shadow-emerald-500/20 active:scale-95 transition-all cursor-pointer"
                  >
                    <Zap className="w-4 h-4 shrink-0" />
                    <span className="truncate">
                      Inizia Riposo ORA · fino alle{' '}
                      {formatMinutesAsClock(todayProfile.freeTimeWindowEndMin)}
                      {potentialEarlyBonusMinutes > 0
                        ? ` (+${formatMinutesAsDuration(potentialEarlyBonusMinutes)})`
                        : ''}
                    </span>
                  </button>
                )}
              </div>
            )}

          {/* Section Switcher Tabs */}
          <div className="grid grid-cols-3 gap-1.5">
            <button
              type="button"
              onClick={() => {
                setSectionTab('day');
                setFlashTargetKey(null);
                window.requestAnimationFrame(() => {
                  scrollContainerRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
                });
              }}
              className={`min-h-[40px] rounded-xl text-[11px] font-extrabold transition-all cursor-pointer ${
                sectionTab === 'day'
                  ? 'bg-white text-black shadow-md'
                  : 'bg-white/5 text-gray-300 hover:bg-white/10'
              }`}
            >
              Giornata
            </button>
            <button
              type="button"
              onClick={() => setSectionTab('freetime')}
              className={`min-h-[40px] rounded-xl text-[11px] font-extrabold transition-all cursor-pointer ${
                sectionTab === 'freetime'
                  ? 'bg-white text-black shadow-md'
                  : 'bg-white/5 text-gray-300 hover:bg-white/10'
              }`}
            >
              Fasce &amp; Libero ({dayActivities.length})
            </button>
            <button
              type="button"
              onClick={() => setSectionTab('summary')}
              className={`min-h-[40px] rounded-xl text-[11px] font-extrabold transition-all cursor-pointer ${
                sectionTab === 'summary'
                  ? 'bg-white text-black shadow-md'
                  : 'bg-white/5 text-gray-300 hover:bg-white/10'
              }`}
            >
              Settimana &amp; 4h
            </button>
          </div>
        </div>

        {/* Scrollable Content Area */}
        <div
          ref={scrollContainerRef}
          className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 py-3.5 space-y-3.5 pb-32"
        >
          {/* TAB 1: SCHEDULE OF SELECTED DAY */}
          {sectionTab === 'day' && (
            <>
              {/* Day Overview Summary Card */}
              <div className="p-3.5 rounded-2xl bg-white/[0.04] border border-white/10 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-base font-black text-white">{profile.fullLabel}</h3>
                    <p className="text-[11px] font-semibold text-cyan-300">
                      {profile.groupTag}
                      {profile.gymFocus ? ` · ${profile.gymFocus}` : ''}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400 block">
                      {isViewingToday && liveStatus.isInFreeTimeNow
                        ? `Rimasti fino ${formatMinutesAsClock(
                            liveStatus.currentFreeEndMin ?? profile.freeTimeWindowEndMin
                          )}`
                        : isViewingToday && liveStatus.hasFreeTimePassedToday
                        ? 'Rimasti Oggi'
                        : 'Tempo Libero'}
                    </span>
                    <span className="text-sm font-black text-emerald-300 font-mono tabular-nums">
                      {isViewingToday && liveStatus.isInFreeTimeNow
                        ? formatMinutesAsDuration(liveStatus.remainingMinutesRightNow)
                        : isViewingToday && liveStatus.hasFreeTimePassedToday
                        ? '0 min'
                        : formatMinutesAsDuration(effectiveAvailableFreeMinutes)}
                    </span>
                  </div>
                </div>

                <p className="text-xs text-gray-300 leading-relaxed">{profile.freeTimeSummary}</p>

                {profile.pillowcaseRule && (
                  <div
                    className={`p-2.5 rounded-xl border space-y-1 ${
                      profile.pillowcaseRule.isChangeDay
                        ? 'bg-cyan-500/12 border-cyan-400/45'
                        : 'bg-black/35 border-white/10'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <RefreshCw
                          className={`w-3.5 h-3.5 shrink-0 ${
                            profile.pillowcaseRule.isChangeDay ? 'text-[#00FFD1]' : 'text-cyan-300'
                          }`}
                        />
                        <span className="text-[11px] font-extrabold text-white truncate">
                          {profile.pillowcaseRule.pillowcaseName} · {profile.pillowcaseRule.nightProgress}
                        </span>
                      </div>
                      <span
                        className={`text-[10px] font-bold shrink-0 ${
                          profile.pillowcaseRule.isChangeDay ? 'text-[#00FFD1]' : 'text-gray-400'
                        }`}
                      >
                        {profile.pillowcaseRule.durationLabel}
                      </span>
                    </div>
                    <p className="text-[11px] text-gray-200 leading-snug">
                      {profile.pillowcaseRule.actionText}
                    </p>
                  </div>
                )}

                {earlyBonusMinutes > 0 && (
                  <div className="p-2.5 rounded-xl bg-emerald-500/15 border border-emerald-400/40 text-[11px] text-emerald-200 font-bold flex items-center justify-between">
                    <span>
                      Riposo avviato alle {todayEarlyUnlockHhMm}: +{formatMinutesAsDuration(earlyBonusMinutes)}{' '}
                      aggiunti fino alle {formatMinutesAsClock(profile.freeTimeWindowEndMin)}!
                    </span>
                  </div>
                )}
              </div>

              {/* Chronological Blocks */}
              <div className="space-y-2.5">
                {profile.blocks.map((block) => {
                  const isCurrent = isViewingToday && liveStatus.currentBlock?.id === block.id;
                  const blockSlot = getBlockTargetSlot(profile, block);
                  const blockSubSlots = blockSlot
                    ? computeAutoScheduledSubSlots(
                        profile,
                        planner.activities,
                        blockSlot,
                        nowDate,
                        todayEarlyUnlockHhMm
                      )
                    : null;
                  return (
                    <div
                      key={block.id}
                      data-block-id={block.id}
                      className={`p-3.5 rounded-2xl border transition-all space-y-2 ${getBlockCategoryStyle(
                        block,
                        isCurrent
                      )} ${
                        flashTargetKey === block.id
                          ? 'ring-2 ring-[#00FFD1] shadow-lg shadow-[#00FFD1]/25'
                          : ''
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center flex-wrap gap-x-2 gap-y-0.5 text-[11px] font-bold">
                            <span
                              className={`font-mono tabular-nums ${
                                isCurrent
                                  ? 'text-[#00FFD1]'
                                  : block.isFreeTime
                                  ? 'text-emerald-300'
                                  : 'text-cyan-300'
                              }`}
                            >
                              {block.timeLabel}
                            </span>
                            <span className="text-gray-500">·</span>
                            <span className="text-gray-400">{block.durationLabel}</span>
                            {isCurrent && (
                              <>
                                <span className="text-gray-500">·</span>
                                <span className="text-[#00FFD1] uppercase tracking-wider text-[10px]">
                                  Ora in corso
                                </span>
                              </>
                            )}
                          </div>
                          <h4 className="text-sm font-extrabold text-white mt-0.5 flex items-center gap-1.5">
                            {block.category === 'gym' && (
                              <Dumbbell className="w-4 h-4 text-sky-400 shrink-0" />
                            )}
                            {block.category === 'sleep' && (
                              <Moon className="w-4 h-4 text-indigo-300 shrink-0" />
                            )}
                            {block.isFreeTime && (
                              <Sparkles className="w-4 h-4 text-emerald-400 shrink-0" />
                            )}
                            {block.category === 'morning' && (
                              <Sun className="w-4 h-4 text-amber-400 shrink-0" />
                            )}
                            <span>{block.title}</span>
                          </h4>
                          {block.focusBadge && (
                            <p className="text-[11px] font-bold text-amber-300 mt-0.5">
                              {block.focusBadge}
                            </p>
                          )}
                        </div>
                      </div>

                      <p className="text-xs text-gray-300 leading-relaxed">{block.notes}</p>

                      {block.highlights && block.highlights.length > 0 && (
                        <div className="text-[11px] text-gray-300 space-y-0.5 pt-0.5">
                          {block.highlights.map((h, i) => (
                            <div key={i} className="flex items-center gap-1.5">
                              <ChevronRight className="w-3 h-3 text-[#00FFD1] shrink-0" />
                              <span>{h}</span>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Automatic Sub-Slots inside 06:00-06:45 Mewing, 16:15 Stretching & Postura, or Free Time */}
                      {blockSubSlots && blockSubSlots.items.length > 0 && (
                        <div className="pt-1.5 space-y-1.5 border-t border-white/10">
                          <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-gray-400">
                            <span>Programma automatico nella fascia</span>
                            <button
                              type="button"
                              onClick={() => {
                                setSlotFilter(blockSlot as RoutineTargetSlot);
                                setSectionTab('freetime');
                              }}
                              className="text-[#00FFD1] hover:underline cursor-pointer"
                            >
                              Modifica
                            </button>
                          </div>
                          {blockSubSlots.items.map((item) => {
                            const doneToday = isActivityCompletedToday(item.activity);
                            const isSubActive = isViewingToday && item.status === 'active_now';
                            const isSubPast = isViewingToday && item.status === 'completed_by_clock';
                            return (
                              <div
                                key={item.activity.id}
                                data-subslot-id={item.activity.id}
                                className={`px-2.5 py-2 rounded-xl border flex items-center justify-between gap-2 transition-all ${
                                  isSubActive
                                    ? 'bg-[#00FFD1]/15 border-[#00FFD1]/50'
                                    : isSubPast
                                    ? 'bg-black/30 border-white/5 opacity-65'
                                    : 'bg-black/40 border-white/10'
                                } ${
                                  flashTargetKey === item.activity.id
                                    ? 'ring-2 ring-[#00FFD1] shadow-lg shadow-[#00FFD1]/25'
                                    : ''
                                }`}
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <button
                                    type="button"
                                    onClick={() => toggleActivityDoneToday(item.activity.id)}
                                    aria-label={`Segna ${item.activity.title} completata`}
                                    className={`w-6 h-6 rounded-lg border flex items-center justify-center shrink-0 cursor-pointer ${
                                      doneToday
                                        ? 'bg-emerald-500 border-emerald-400 text-black'
                                        : 'bg-black/40 border-white/25 text-transparent hover:border-[#00FFD1]'
                                    }`}
                                  >
                                    <Check className="w-3.5 h-3.5" />
                                  </button>
                                  <div className="min-w-0">
                                    <p
                                      className={`text-xs font-bold truncate ${
                                        doneToday
                                          ? 'line-through text-emerald-200'
                                          : isSubActive
                                          ? 'text-white'
                                          : 'text-gray-200'
                                      }`}
                                    >
                                      {item.activity.title}
                                    </p>
                                    <p className="text-[10px] font-mono tabular-nums text-gray-400">
                                      {item.timeRangeLabel} · {item.activity.durationMinutes} min
                                    </p>
                                  </div>
                                </div>

                                <div className="text-right shrink-0">
                                  {isSubActive ? (
                                    <span className="text-[10px] font-black font-mono tabular-nums text-[#00FFD1] block">
                                      ORA -{formatSecondsClock(item.remainingSeconds)}
                                    </span>
                                  ) : isSubPast ? (
                                    <span className="text-[10px] font-semibold text-gray-500">
                                      Passata
                                    </span>
                                  ) : (
                                    <span className="text-[10px] font-semibold text-cyan-300">
                                      Auto
                                    </span>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {/* Quick Start Preset Timers on this block */}
                      {block.presetTimers && block.presetTimers.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {block.presetTimers.map((preset) => (
                            <button
                              key={preset.label}
                              type="button"
                              onClick={() =>
                                startNewTimer(
                                  `${block.title} (${preset.label})`,
                                  preset.minutes,
                                  block.isFreeTime ? 'auto_free' : 'block',
                                  block.id
                                )
                              }
                              className={`min-h-[36px] px-3 rounded-xl text-[11px] font-extrabold flex items-center gap-1.5 border cursor-pointer active:scale-95 transition-all ${
                                block.isFreeTime
                                  ? 'bg-emerald-500/20 hover:bg-emerald-500/30 border-emerald-400/40 text-emerald-200'
                                  : 'bg-white/5 hover:bg-white/15 border-white/15 text-cyan-200'
                              }`}
                            >
                              <Play className="w-3 h-3 shrink-0" />
                              <span>Avvia {preset.label}</span>
                            </button>
                          ))}
                        </div>
                      )}

                      {/* Direct CTA on Free Time block to jump to Free Time planner */}
                      {block.isFreeTime && (
                        <button
                          type="button"
                          onClick={() => {
                            setSlotFilter('free_time');
                            setSectionTab('freetime');
                          }}
                          className="w-full min-h-[40px] rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/40 text-emerald-200 text-[11px] font-extrabold flex items-center justify-center gap-1.5 cursor-pointer transition-all"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>
                            Scegli cosa fare nel Tempo Libero ({freeTimeDayActivities.length})
                          </span>
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              {profile.importantNote && (
                <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-400/30 text-xs text-amber-100 leading-relaxed">
                  <strong className="text-amber-300 block mb-0.5">Nota della giornata:</strong>
                  {profile.importantNote}
                </div>
              )}
            </>
          )}

          {/* TAB 2: CUSTOM FREE-TIME PLANNER */}
          {sectionTab === 'freetime' && (
            <>
              {/* Free Time Budget Meter */}
              <div className="p-3.5 rounded-2xl bg-emerald-950/25 border border-emerald-500/35 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-300 block">
                      {isViewingToday && liveStatus.isInFreeTimeNow
                        ? `Riposo rimasto ORA (fino alle ${formatMinutesAsClock(
                            liveStatus.currentFreeEndMin ?? profile.freeTimeWindowEndMin
                          )})`
                        : isViewingToday && liveStatus.hasFreeTimePassedToday
                        ? `Tempo Libero Oggi (${profile.fullLabel})`
                        : `Tempo Libero · ${profile.fullLabel}`}
                    </span>
                    <h3 className="text-base font-black text-white font-mono tabular-nums">
                      {isViewingToday && liveStatus.isInFreeTimeNow
                        ? `${formatMinutesAsDuration(
                            liveStatus.remainingMinutesRightNow
                          )} (${formatSecondsClock(liveStatus.secondsRemainingInFreeTime ?? 0)})`
                        : isViewingToday && liveStatus.hasFreeTimePassedToday
                        ? '0 min rimasti (ora sonno)'
                        : `${formatMinutesAsDuration(effectiveAvailableFreeMinutes)} disponibili`}
                    </h3>
                  </div>
                  <div className="text-right">
                    <span className="text-[10px] font-bold text-gray-400 block">Pianificato</span>
                    <span
                      className={`text-sm font-black font-mono tabular-nums ${
                        remainingUnbookedMinutes < 0 ? 'text-amber-300' : 'text-[#00FFD1]'
                      }`}
                    >
                      {formatMinutesAsDuration(plannedMinutesToday)}
                    </span>
                  </div>
                </div>

                <div className="w-full h-2 rounded-full bg-black/50 overflow-hidden">
                  <div
                    className={`h-full transition-all duration-300 ${
                      remainingUnbookedMinutes < 0 ? 'bg-amber-400' : 'bg-emerald-400'
                    }`}
                    style={{
                      width: `${Math.min(
                        100,
                        Math.round(
                          (plannedMinutesToday / Math.max(1, effectiveAvailableFreeMinutes)) * 100
                        )
                      )}%`
                    }}
                  />
                </div>

                <div className="flex items-center justify-between gap-2 text-[11px] font-semibold">
                  <span className="text-gray-300">
                    {isViewingToday && liveStatus.hasFreeTimePassedToday
                      ? 'Finestra serale conclusa · Riparte domani'
                      : remainingUnbookedMinutes >= 0
                      ? `Restano ${formatMinutesAsDuration(remainingUnbookedMinutes)} liberi`
                      : `Supera di ${formatMinutesAsDuration(
                          Math.abs(remainingUnbookedMinutes)
                        )} il tempo rimasto`}
                  </span>
                  {effectiveAvailableFreeMinutes > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        if (
                          isViewingToday &&
                          liveStatus.isInFreeTimeNow &&
                          liveStatus.secondsRemainingInFreeTime !== null
                        ) {
                          startNewTimer(
                            `Riposo fino alle ${formatMinutesAsClock(
                              liveStatus.currentFreeEndMin ?? profile.freeTimeWindowEndMin
                            )}`,
                            liveStatus.remainingMinutesRightNow,
                            'auto_free',
                            `free_${profile.dayIndex}`,
                            liveStatus.secondsRemainingInFreeTime
                          );
                        } else {
                          startNewTimer(
                            `Tempo Libero ${profile.fullLabel}`,
                            effectiveAvailableFreeMinutes,
                            'auto_free',
                            `free_${profile.dayIndex}`
                          );
                        }
                      }}
                      className="text-emerald-300 hover:text-emerald-200 font-extrabold cursor-pointer flex items-center gap-1 shrink-0"
                    >
                      <Play className="w-3 h-3" />
                      <span>
                        {isViewingToday && liveStatus.isInFreeTimeNow
                          ? `Avvia ${liveStatus.remainingMinutesRightNow} min restanti`
                          : 'Avvia tutto il blocco'}
                      </span>
                    </button>
                  )}
                </div>
              </div>

              {/* Slot Filter Bar (Tempo Libero vs 06:00 Mewing vs 16:15 Postura) */}
              <div className="grid grid-cols-4 gap-1">
                {[
                  {
                    value: 'free_time' as SlotFilterValue,
                    label: `Libero (${freeTimeDayActivities.length})`
                  },
                  {
                    value: 'morning_mewing' as SlotFilterValue,
                    label: `06:00 (${
                      dayActivities.filter((a) => getActivityTargetSlot(a) === 'morning_mewing')
                        .length
                    })`
                  },
                  {
                    value: 'afternoon_posture' as SlotFilterValue,
                    label: `16:15 (${
                      dayActivities.filter((a) => getActivityTargetSlot(a) === 'afternoon_posture')
                        .length
                    })`
                  },
                  {
                    value: 'all' as SlotFilterValue,
                    label: `Tutte (${dayActivities.length})`
                  }
                ].map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setSlotFilter(opt.value)}
                    className={`min-h-[38px] px-1.5 rounded-xl text-[10px] font-extrabold border transition-all cursor-pointer ${
                      slotFilter === opt.value
                        ? 'bg-[#00FFD1]/15 border-[#00FFD1]/50 text-[#00FFD1]'
                        : 'bg-white/[0.03] border-white/10 text-gray-400 hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              {/* Add Button or Form */}
              {!isAddFormOpen ? (
                <button
                  type="button"
                  onClick={() => openCreateActivityForm()}
                  className="w-full min-h-[46px] rounded-2xl bg-[#00FFD1] hover:bg-cyan-300 text-black font-black text-xs flex items-center justify-center gap-2 shadow-lg shadow-[#00FFD1]/20 active:scale-95 transition-all cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>
                    {slotFilter === 'morning_mewing'
                      ? 'Aggiungi esercizio fascia 06:00–06:45'
                      : slotFilter === 'afternoon_posture'
                      ? 'Aggiungi esercizio fascia 16:15'
                      : 'Aggiungi attività nella fascia oraria'}
                  </span>
                </button>
              ) : (
                <form
                  onSubmit={handleSaveActivity}
                  className="p-3.5 rounded-2xl bg-white/[0.05] border border-[#00FFD1]/40 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-extrabold text-[#00FFD1] uppercase tracking-wider">
                      {editingActivityId ? 'Modifica Attività' : 'Nuova Attività Automatica'}
                    </h4>
                    <button
                      type="button"
                      onClick={() => setIsAddFormOpen(false)}
                      className="text-xs font-bold text-gray-400 hover:text-white cursor-pointer"
                    >
                      Annulla
                    </button>
                  </div>

                  <div>
                    <label className="text-[11px] font-bold text-gray-300 block mb-1">
                      Fascia oraria automatica
                    </label>
                    <select
                      value={formTargetSlot}
                      onChange={(e) => setFormTargetSlot(e.target.value as RoutineTargetSlot)}
                      className="w-full min-h-[44px] px-3 rounded-xl bg-black/60 border border-white/15 text-xs font-bold text-white focus:outline-none focus:border-[#00FFD1]"
                    >
                      {TARGET_SLOT_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="text-[11px] font-bold text-gray-300 block mb-1">
                      Cosa vuoi fare?
                    </label>
                    <input
                      type="text"
                      value={formTitle}
                      onChange={(e) => setFormTitle(e.target.value)}
                      placeholder="Es: Esercizi Mewing / Stretching / Tempo col fratello..."
                      required
                      maxLength={140}
                      className="w-full min-h-[44px] px-3 rounded-xl bg-black/60 border border-white/15 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-[#00FFD1]"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-[11px] font-bold text-gray-300 block">
                      Durata (minuti)
                    </label>
                    <div className="flex flex-wrap gap-1.5">
                      {QUICK_DURATION_PRESETS.map((mins) => (
                        <button
                          key={mins}
                          type="button"
                          onClick={() => setFormDuration(mins)}
                          className={`px-2.5 py-1.5 rounded-xl text-xs font-extrabold border cursor-pointer transition-all ${
                            formDuration === mins
                              ? 'bg-[#00FFD1] text-black border-[#00FFD1]'
                              : 'bg-black/40 text-gray-300 border-white/10 hover:border-white/30'
                          }`}
                        >
                          {mins}&apos;
                        </button>
                      ))}
                      <input
                        type="number"
                        min={5}
                        max={720}
                        value={formDuration}
                        onChange={(e) => setFormDuration(parseInt(e.target.value, 10) || 15)}
                        className="w-20 px-2.5 py-1.5 rounded-xl bg-black/60 border border-white/15 text-xs font-mono text-white text-center focus:outline-none focus:border-[#00FFD1]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="text-[11px] font-bold text-gray-300 block mb-1">
                      Giorni attivi
                    </label>
                    <select
                      value={String(formDayFilter)}
                      onChange={(e) => {
                        const raw = e.target.value;
                        const parsed = Number(raw);
                        setFormDayFilter(
                          !Number.isNaN(parsed) && raw !== '' && /^\d$/.test(raw)
                            ? (parsed as WeekdayIndex)
                            : (raw as FreeTimeDayFilter)
                        );
                      }}
                      className="w-full min-h-[44px] px-3 rounded-xl bg-black/60 border border-white/15 text-xs font-bold text-white focus:outline-none focus:border-[#00FFD1]"
                    >
                      {DAY_FILTER_OPTIONS.map((opt) => (
                        <option key={String(opt.value)} value={String(opt.value)}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="text-[11px] font-bold text-gray-300 block mb-1">
                      Nota (opzionale)
                    </label>
                    <input
                      type="text"
                      value={formNotes}
                      onChange={(e) => setFormNotes(e.target.value)}
                      placeholder="Dettagli o obiettivo..."
                      maxLength={300}
                      className="w-full min-h-[40px] px-3 rounded-xl bg-black/60 border border-white/15 text-xs text-white placeholder-gray-500 focus:outline-none focus:border-[#00FFD1]"
                    />
                  </div>

                  <button
                    type="submit"
                    className="w-full min-h-[44px] rounded-xl bg-[#00FFD1] hover:bg-cyan-300 text-black font-black text-xs cursor-pointer transition-all"
                  >
                    {editingActivityId ? 'Salva Modifiche' : 'Salva nella Fascia'}
                  </button>
                </form>
              )}

              {/* Activities for Selected Day & Slot */}
              <div className="space-y-2.5">
                {visibleSlotActivities.length === 0 ? (
                  <div className="p-4 rounded-2xl bg-white/[0.03] border border-white/10 text-center space-y-1">
                    <p className="text-xs font-bold text-gray-300">
                      Nessuna attività in questa fascia per {profile.fullLabel}.
                    </p>
                    <p className="text-[11px] text-gray-500">
                      Premi il pulsante qui sopra per inserirla e verrà avviata automaticamente
                      all&apos;orario giusto.
                    </p>
                  </div>
                ) : (
                  visibleSlotActivities.map((act) => {
                    const doneToday = isActivityCompletedToday(act);
                    const actSlot = getActivityTargetSlot(act);
                    const scheduledItem = selectedDayAutoBySlot[actSlot]?.items.find(
                      (i) => i.activity.id === act.id
                    );
                    const isActiveByClock =
                      isViewingToday && scheduledItem?.status === 'active_now';
                    const isPastByClock =
                      isViewingToday && scheduledItem?.status === 'completed_by_clock';
                    const isThisRunning =
                      activeTimer?.sourceId === act.id && activeTimer.isRunning;

                    return (
                      <div
                        key={act.id}
                        data-activity-id={act.id}
                        className={`p-3.5 rounded-2xl border transition-all space-y-2.5 ${
                          doneToday
                            ? 'bg-emerald-500/10 border-emerald-500/35'
                            : isActiveByClock || isThisRunning
                            ? 'bg-[#00FFD1]/10 border-[#00FFD1]/50'
                            : isPastByClock
                            ? 'bg-white/[0.02] border-white/10 opacity-75'
                            : 'bg-white/[0.04] border-white/10'
                        } ${
                          flashTargetKey === act.id
                            ? 'ring-2 ring-[#00FFD1] shadow-lg shadow-[#00FFD1]/25'
                            : ''
                        }`}
                      >
                        <div className="flex items-start gap-2.5">
                          <button
                            type="button"
                            onClick={() => toggleActivityDoneToday(act.id)}
                            aria-label={`Segna ${act.title} completata`}
                            className={`w-11 h-11 rounded-xl border flex items-center justify-center shrink-0 cursor-pointer transition-all ${
                              doneToday
                                ? 'bg-emerald-500 border-emerald-400 text-black'
                                : 'bg-black/40 border-white/20 text-transparent hover:border-[#00FFD1]'
                            }`}
                          >
                            <Check className="w-5 h-5" />
                          </button>

                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between gap-2">
                              <h4
                                className={`text-sm font-extrabold leading-snug ${
                                  doneToday ? 'text-emerald-200 line-through' : 'text-white'
                                }`}
                              >
                                {act.title}
                              </h4>
                              <span className="font-mono tabular-nums text-xs font-black text-[#00FFD1] shrink-0">
                                {act.durationMinutes} min
                              </span>
                            </div>

                            <div className="flex items-center flex-wrap gap-x-2 gap-y-0.5 text-[11px] text-gray-400 font-semibold mt-0.5">
                              {scheduledItem && (
                                <>
                                  <span className="font-mono text-cyan-300 font-bold">
                                    {scheduledItem.timeRangeLabel}
                                  </span>
                                  <span>·</span>
                                </>
                              )}
                              <span>{getTargetSlotLabel(actSlot)}</span>
                              <span>·</span>
                              <span>{getFreeTimeFilterLabel(act.dayFilter)}</span>
                              {isActiveByClock && scheduledItem && (
                                <>
                                  <span>·</span>
                                  <span className="text-[#00FFD1] font-mono font-black">
                                    In corso ORA (-{formatSecondsClock(scheduledItem.remainingSeconds)})
                                  </span>
                                </>
                              )}
                              {isPastByClock && (
                                <>
                                  <span>·</span>
                                  <span className="text-gray-500">Conclusa per orario</span>
                                </>
                              )}
                            </div>

                            {act.notes && (
                              <p className="text-xs text-gray-300 mt-1 leading-relaxed">
                                {act.notes}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              startNewTimer(act.title, act.durationMinutes, 'activity', act.id)
                            }
                            className="flex-1 min-w-[110px] min-h-[40px] px-3 rounded-xl bg-[#00FFD1]/15 hover:bg-[#00FFD1]/25 border border-[#00FFD1]/40 text-[#00FFD1] text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 transition-all"
                          >
                            <Play className="w-3.5 h-3.5" />
                            <span>Timer Manuale ({act.durationMinutes}&apos;)</span>
                          </button>

                          {actSlot === 'free_time' &&
                            isViewingToday &&
                            liveStatus.isInFreeTimeNow &&
                            liveStatus.remainingMinutesRightNow > 0 &&
                            act.durationMinutes > liveStatus.remainingMinutesRightNow &&
                            liveStatus.secondsRemainingInFreeTime !== null && (
                              <button
                                type="button"
                                onClick={() =>
                                  startNewTimer(
                                    `${act.title} (fino alle ${formatMinutesAsClock(
                                      liveStatus.currentFreeEndMin ?? profile.freeTimeWindowEndMin
                                    )})`,
                                    liveStatus.remainingMinutesRightNow,
                                    'activity',
                                    act.id,
                                    liveStatus.secondsRemainingInFreeTime ?? undefined
                                  )
                                }
                                className="min-h-[40px] px-2.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/45 text-emerald-200 text-[11px] font-extrabold cursor-pointer active:scale-95 transition-all"
                              >
                                Adatta {liveStatus.remainingMinutesRightNow}&apos;
                              </button>
                            )}

                          <button
                            type="button"
                            onClick={() => openEditActivityForm(act)}
                            aria-label="Modifica attività"
                            className="w-10 h-10 rounded-xl bg-white/5 hover:bg-white/15 border border-white/10 text-gray-300 flex items-center justify-center cursor-pointer"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>

                          <button
                            type="button"
                            onClick={() => handleDeleteActivity(act.id)}
                            aria-label="Elimina attività"
                            className="w-10 h-10 rounded-xl bg-rose-500/10 hover:bg-rose-500/25 border border-rose-500/20 text-rose-300 flex items-center justify-center cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {otherActivities.length > 0 && (
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => setShowOtherDaysActivities((prev) => !prev)}
                    className="text-xs font-bold text-gray-400 hover:text-white cursor-pointer"
                  >
                    {showOtherDaysActivities
                      ? 'Nascondi attività degli altri giorni'
                      : `Mostra anche ${otherActivities.length} attività di altri giorni`}
                  </button>

                  {showOtherDaysActivities && (
                    <div className="mt-2 space-y-2">
                      {otherActivities.map((act) => (
                        <div
                          key={act.id}
                          className="p-3 rounded-xl bg-white/[0.02] border border-white/10 flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-gray-200 truncate">{act.title}</p>
                            <p className="text-[10px] text-gray-400">
                              {act.durationMinutes} min · {getFreeTimeFilterLabel(act.dayFilter)}
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => openEditActivityForm(act)}
                              className="p-2 rounded-lg bg-white/5 text-gray-300 hover:text-white cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteActivity(act.id)}
                              className="p-2 rounded-lg bg-rose-500/10 text-rose-300 hover:bg-rose-500/20 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </>
          )}

          {/* TAB 3: WEEKLY SUMMARY & 4-HOUR SUNDAY SLEEP */}
          {sectionTab === 'summary' && (
            <>
              <div className="p-4 rounded-2xl bg-white/[0.04] border border-white/10 space-y-3">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#00FFD1] block">
                    Bilancio Riposo Settimanale
                  </span>
                  <h3 className="text-base font-black text-white">
                    ~28–32 ore di Tempo Libero a Settimana
                  </h3>
                  <p className="text-xs text-gray-300 mt-0.5">
                    7h 30m feriali fissi (~9–9,5h con il margine di Martedì e Giovedì), più il
                    weekend completo.
                  </p>
                </div>

                <div className="space-y-2">
                  {WEEKLY_SUMMARY_ROWS.map((row) => (
                    <div
                      key={row.days}
                      className="p-3 rounded-xl bg-black/40 border border-white/10 space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-extrabold text-white">{row.days}</span>
                        <span className="text-xs font-black font-mono text-emerald-300 shrink-0">
                          {row.weeklySubtotal}
                        </span>
                      </div>
                      <p className="text-[11px] font-bold text-cyan-300">{row.perDay}</p>
                      <p className="text-[11px] text-gray-400 leading-relaxed">{row.notes}</p>
                    </div>
                  ))}
                </div>
              </div>

              {/* 4-Hour Sunday Night Note */}
              <div className="p-4 rounded-2xl bg-indigo-950/30 border border-indigo-400/35 space-y-3">
                <div className="flex items-start gap-2.5">
                  <Moon className="w-5 h-5 text-indigo-300 shrink-0 mt-0.5" />
                  <div>
                    <h3 className="text-sm font-black text-white">
                      Notte Domenica → Lunedì da 4 ore (02:00 – 06:00)
                    </h3>
                    <p className="text-xs text-indigo-200 mt-0.5 leading-relaxed">
                      Se capita solo 1 volta a settimana mentre gli altri giorni resti su 7,5–8,5
                      ore e mantieni dieta, passi e palestra, non rovina muscoli né perdita di grasso.
                    </p>
                  </div>
                </div>

                <div className="space-y-2">
                  {SUNDAY_SLEEP_IMPACT_POINTS.map((pt) => (
                    <div
                      key={pt.title}
                      className="p-3 rounded-xl bg-black/40 border border-white/10 space-y-1"
                    >
                      <div className="text-xs font-extrabold text-white flex items-center gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5 text-indigo-300 shrink-0" />
                        <span>{pt.title}</span>
                      </div>
                      <p className="text-[11px] text-gray-300 leading-relaxed">{pt.detail}</p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Morning & Evening Wheel */}
              <div className="p-4 rounded-2xl bg-amber-950/20 border border-amber-500/35 space-y-3">
                <div className="flex items-start gap-2.5">
                  <Sun className="w-5 h-5 text-amber-300 shrink-0 mt-0.5" />
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-amber-300 block">
                      Regola Pratica Mattina &amp; Sera
                    </span>
                    <h3 className="text-sm font-black text-white">
                      La &ldquo;Ruota&rdquo; Mattina (06:00–08:00) &amp; Doccia Sera
                    </h3>
                    <p className="text-xs text-amber-100/80 mt-0.5 leading-relaxed">
                      Zero docce al mattino, vestizione pesante immediata, esercizi in piedi e
                      passi fin da subito; doccia solo la sera per dormire caldo e pulito.
                    </p>
                  </div>
                </div>

                <div className="space-y-2">
                  {MORNING_EVENING_WHEEL.map((step) => (
                    <div
                      key={step.title}
                      className={`p-3 rounded-xl border space-y-1 ${
                        step.phase === 'evening'
                          ? 'bg-cyan-950/25 border-cyan-500/30'
                          : 'bg-black/40 border-white/10'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-extrabold text-white flex items-center gap-1.5">
                          {step.phase === 'evening' ? (
                            <Droplets className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
                          ) : (
                            <Clock className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                          )}
                          <span>{step.title}</span>
                        </span>
                        <span className="text-[10px] font-mono font-bold text-[#00FFD1] shrink-0">
                          {step.timeTag}
                        </span>
                      </div>
                      <p className="text-[11px] text-gray-300 leading-relaxed">{step.detail}</p>
                    </div>
                  ))}
                </div>
              </div>

              {/* 3-Pillowcase Weekly Rotation */}
              <div className="p-4 rounded-2xl bg-cyan-950/25 border border-cyan-400/35 space-y-3">
                <div className="flex items-start gap-2.5">
                  <RefreshCw className="w-5 h-5 text-[#00FFD1] shrink-0 mt-0.5" />
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[#00FFD1] block">
                      Igiene Viso &amp; Capelli · Ciclo 2–3 Notti
                    </span>
                    <h3 className="text-sm font-black text-white">
                      Giro Federe Settimanale (3 Federe · 7 Notti)
                    </h3>
                    <p className="text-xs text-cyan-100/80 mt-0.5 leading-relaxed">
                      Ogni federa dura al massimo 2–3 notti e si cambia sempre dopo la doccia
                      serale di Domenica, Mercoledì (post-Pull) e Venerdì (post-Gambe).
                    </p>
                  </div>
                </div>

                <div className="space-y-2">
                  {PILLOWCASE_ROTATION_CYCLE.map((entry) => (
                    <div
                      key={entry.pillowcase}
                      className="p-3 rounded-xl bg-black/40 border border-white/10 space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-extrabold text-white">
                          {entry.pillowcase}
                        </span>
                        <span className="text-[11px] font-bold text-[#00FFD1]">
                          {entry.nightsCount}
                        </span>
                      </div>
                      <p className="text-[11px] font-bold text-cyan-300">{entry.daysCovered}</p>
                      <p className="text-[11px] text-gray-300 leading-relaxed">
                        {entry.changeTiming}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {isMorningOpen && (
        <MorningRoutineSection
          onBack={() => setIsMorningOpen(false)}
          onCloseAll={() => {
            setIsMorningOpen(false);
            onClose();
          }}
        />
      )}
    </div>
  );
};
