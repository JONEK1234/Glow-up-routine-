import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  Footprints,
  Plus,
  Minus,
  RotateCcw,
  Bookmark,
  Trash2,
  Check,
  Timer,
  Play,
  Pause,
  Clock,
  Bell
} from 'lucide-react';
import { StepLapPreset, StepLapsState } from '../../types';
import { storageHelper } from '../../utils/storage';
import { notifyAppDataUpdated } from '../../utils/fullAppBackup';

interface StepLapsCalculatorModalProps {
  isOpen: boolean;
  onClose: () => void;
  onStateChange?: (nextState: StepLapsState) => void;
}

interface StepTimerLocalState {
  mode: 'countdown' | 'stopwatch';
  countdownTotalSec: number;
  isRunning: boolean;
  startedAtMs: number | null;
  accumulatedMs: number;
  autoAddLapOnFinish: boolean;
  completedHandledForRun: boolean;
}

const STEP_TIMER_STORAGE_KEY = 'glowup_step_laps_timer_v1';
const QUICK_TARGETS = [1000, 5000, 7500, 10000, 12000];
const QUICK_BLOCK_SIZES = [10, 20, 50, 100];
const QUICK_LAP_DURATIONS_SEC = [0, 60, 180, 300, 360, 600];
const QUICK_TIMER_PRESETS_SEC = [10, 30, 60, 180, 360];

function formatDurationItalian(totalSeconds: number): string {
  const secs = Math.max(0, Math.round(totalSeconds));
  if (secs === 0) return '0 min';
  const hours = Math.floor(secs / 3600);
  const mins = Math.floor((secs % 3600) / 60);
  const remSecs = secs % 60;

  if (hours === 0) {
    if (mins === 0) return `${remSecs} sec`;
    if (remSecs === 0) return `${mins} min`;
    return `${mins} min ${remSecs} sec`;
  }

  const hourLabel = hours === 1 ? '1 ora' : `${hours} ore`;
  if (mins === 0) return hourLabel;
  return `${hourLabel} e ${mins} min`;
}

function formatClockDisplay(totalSeconds: number): string {
  const safe = Math.max(0, Math.round(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (hours > 0) {
    return `${hours}:${pad(mins)}:${pad(secs)}`;
  }
  return `${pad(mins)}:${pad(secs)}`;
}

function formatClockHHMM(timestampMs: number): string {
  return new Date(timestampMs).toLocaleTimeString('it-IT', {
    hour: '2-digit',
    minute: '2-digit'
  });
}

function loadTimerLocalState(defaultSecondsPerLap: number): StepTimerLocalState {
  const fallback: StepTimerLocalState = {
    mode: 'countdown',
    countdownTotalSec: defaultSecondsPerLap > 0 ? defaultSecondsPerLap : 60,
    isRunning: false,
    startedAtMs: null,
    accumulatedMs: 0,
    autoAddLapOnFinish: false,
    completedHandledForRun: false
  };
  try {
    const raw = localStorage.getItem(STEP_TIMER_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      return {
        mode: parsed.mode === 'stopwatch' ? 'stopwatch' : 'countdown',
        countdownTotalSec:
          typeof parsed.countdownTotalSec === 'number' && Number.isFinite(parsed.countdownTotalSec)
            ? Math.max(1, Math.min(86400, Math.round(parsed.countdownTotalSec)))
            : fallback.countdownTotalSec,
        isRunning: Boolean(parsed.isRunning),
        startedAtMs:
          typeof parsed.startedAtMs === 'number' && Number.isFinite(parsed.startedAtMs)
            ? parsed.startedAtMs
            : null,
        accumulatedMs:
          typeof parsed.accumulatedMs === 'number' && Number.isFinite(parsed.accumulatedMs)
            ? Math.max(0, parsed.accumulatedMs)
            : 0,
        autoAddLapOnFinish: Boolean(parsed.autoAddLapOnFinish),
        completedHandledForRun: Boolean(parsed.completedHandledForRun)
      };
    }
  } catch (e) {}
  return fallback;
}

function playGentleChime() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (AudioCtx) {
      const ctx = new AudioCtx();
      const now = ctx.currentTime;
      const playTone = (freq: number, startOffset: number, duration: number) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + startOffset);
        gain.gain.setValueAtTime(0.001, now + startOffset);
        gain.gain.exponentialRampToValueAtTime(0.18, now + startOffset + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, now + startOffset + duration);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + startOffset);
        osc.stop(now + startOffset + duration + 0.02);
      };
      playTone(659.25, 0, 0.22);
      playTone(880, 0.2, 0.35);
      setTimeout(() => {
        ctx.close().catch(() => {});
      }, 900);
    }
  } catch (e) {}

  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate([140, 80, 140]);
    }
  } catch (e) {}
}

export const StepLapsCalculatorModal: React.FC<StepLapsCalculatorModalProps> = ({
  isOpen,
  onClose,
  onStateChange
}) => {
  const initialState = useMemo(() => storageHelper.getStepLapsState(), []);
  const [state, setState] = useState<StepLapsState>(initialState);
  const [targetDraft, setTargetDraft] = useState<string>(() => String(initialState.targetSteps));
  const [lapStepsDraft, setLapStepsDraft] = useState<string>(() => String(initialState.stepsPerLap));
  const [blockStepsDraft, setBlockStepsDraft] = useState<string>(() =>
    String(initialState.blockSteps ?? 20)
  );
  const [lapMinDraft, setLapMinDraft] = useState<string>(() =>
    String(Math.floor((initialState.secondsPerLap ?? 0) / 60))
  );
  const [lapSecDraft, setLapSecDraft] = useState<string>(() =>
    String((initialState.secondsPerLap ?? 0) % 60)
  );
  const [manualStepsDraft, setManualStepsDraft] = useState<string>('');

  const [newPresetName, setNewPresetName] = useState('');
  const [newPresetSteps, setNewPresetSteps] = useState('');
  const [newPresetMinutes, setNewPresetMinutes] = useState('');
  const [presetError, setPresetError] = useState<string | null>(null);

  const [timerState, setTimerState] = useState<StepTimerLocalState>(() =>
    loadTimerLocalState(initialState.secondsPerLap ?? 0)
  );
  const [timerMinDraft, setTimerMinDraft] = useState<string>(() =>
    String(Math.floor(loadTimerLocalState(initialState.secondsPerLap ?? 0).countdownTotalSec / 60))
  );
  const [timerSecDraft, setTimerSecDraft] = useState<string>(() =>
    String(loadTimerLocalState(initialState.secondsPerLap ?? 0).countdownTotalSec % 60)
  );
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [timerFinishedBanner, setTimerFinishedBanner] = useState(false);

  const stateRef = useRef(state);
  stateRef.current = state;

  const commitState = useCallback(
    (next: StepLapsState) => {
      setState(next);
      stateRef.current = next;
      storageHelper.saveStepLapsState(next);
      notifyAppDataUpdated();
      onStateChange?.(next);
    },
    [onStateChange]
  );

  const saveTimerLocal = useCallback((next: StepTimerLocalState) => {
    setTimerState(next);
    try {
      localStorage.setItem(STEP_TIMER_STORAGE_KEY, JSON.stringify(next));
    } catch (e) {}
  }, []);

  const syncDraftsFromState = useCallback((latest: StepLapsState) => {
    setState(latest);
    stateRef.current = latest;
    setTargetDraft(String(latest.targetSteps));
    setLapStepsDraft(String(latest.stepsPerLap));
    setBlockStepsDraft(String(latest.blockSteps ?? 20));
    const sec = Math.max(0, latest.secondsPerLap ?? 0);
    setLapMinDraft(String(Math.floor(sec / 60)));
    setLapSecDraft(String(sec % 60));
  }, []);

  useEffect(() => {
    const onExternalSync = () => {
      syncDraftsFromState(storageHelper.getStepLapsState());
    };
    window.addEventListener('glowup-data-restored', onExternalSync);
    window.addEventListener('storage', onExternalSync);
    return () => {
      window.removeEventListener('glowup-data-restored', onExternalSync);
      window.removeEventListener('storage', onExternalSync);
    };
  }, [syncDraftsFromState]);

  useEffect(() => {
    if (isOpen) {
      const latest = storageHelper.getStepLapsState();
      syncDraftsFromState(latest);
      const latestTimer = loadTimerLocalState(latest.secondsPerLap ?? 0);
      setTimerState(latestTimer);
      setTimerMinDraft(String(Math.floor(latestTimer.countdownTotalSec / 60)));
      setTimerSecDraft(String(latestTimer.countdownTotalSec % 60));
      setPresetError(null);
      setNowMs(Date.now());
    }
  }, [isOpen, syncDraftsFromState]);

  // Live clock & timer tick
  useEffect(() => {
    if (!isOpen) return;
    const intervalMs = timerState.isRunning ? 250 : 1000;
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [isOpen, timerState.isRunning]);

  // Detect countdown completion cleanly
  useEffect(() => {
    if (!isOpen) return;
    if (timerState.mode !== 'countdown' || !timerState.isRunning || !timerState.startedAtMs) return;

    const totalMs = Math.max(1, timerState.countdownTotalSec) * 1000;
    const elapsedMs = timerState.accumulatedMs + Math.max(0, nowMs - timerState.startedAtMs);
    if (elapsedMs >= totalMs && !timerState.completedHandledForRun) {
      const completedState: StepTimerLocalState = {
        ...timerState,
        isRunning: false,
        startedAtMs: null,
        accumulatedMs: totalMs,
        completedHandledForRun: true
      };
      saveTimerLocal(completedState);
      setTimerFinishedBanner(true);
      playGentleChime();

      if (timerState.autoAddLapOnFinish) {
        const cur = stateRef.current;
        commitState({
          ...cur,
          lapsDone: Math.min(50000, cur.lapsDone + 1)
        });
      }
    }
  }, [isOpen, nowMs, timerState, saveTimerLocal, commitState]);

  if (!isOpen) return null;

  const safeStepsPerLap = Math.max(1, state.stepsPerLap);
  const safeTargetSteps = Math.max(100, state.targetSteps);
  const safeExtraSteps = Math.max(0, state.extraSteps ?? 0);
  const safeBlockSteps = Math.max(1, state.blockSteps ?? 20);
  const safeSecondsPerLap = Math.max(0, state.secondsPerLap ?? 0);

  const lapAccumulatedSteps = state.lapsDone * safeStepsPerLap;
  const accumulatedSteps = lapAccumulatedSteps + safeExtraSteps;
  const remainingSteps = Math.max(0, safeTargetSteps - accumulatedSteps);
  const totalLapsRequired = Math.ceil(safeTargetSteps / safeStepsPerLap);
  const remainingLaps = remainingSteps > 0 ? Math.ceil(remainingSteps / safeStepsPerLap) : 0;
  const progressPercent = Math.min(100, Math.round((accumulatedSteps / safeTargetSteps) * 100));

  // Timer derived values
  const timerElapsedMs =
    timerState.accumulatedMs +
    (timerState.isRunning && timerState.startedAtMs
      ? Math.max(0, nowMs - timerState.startedAtMs)
      : 0);
  const countdownTotalMs = Math.max(1, timerState.countdownTotalSec) * 1000;
  const countdownRemainingMs = Math.max(0, countdownTotalMs - timerElapsedMs);
  const countdownRemainingSec = Math.ceil(countdownRemainingMs / 1000);
  const stopwatchElapsedSec = Math.floor(timerElapsedMs / 1000);
  const countdownProgressPct =
    timerState.mode === 'countdown'
      ? Math.min(100, Math.max(0, Math.round((countdownRemainingMs / countdownTotalMs) * 100)))
      : 0;
  const isCountdownFinished =
    timerState.mode === 'countdown' && countdownRemainingMs === 0 && timerElapsedMs > 0;

  // Duration & automatic finish time math
  const targetFullDurationSec = totalLapsRequired * safeSecondsPerLap;
  const usingLiveLapCountdown =
    safeSecondsPerLap > 0 &&
    remainingLaps > 0 &&
    timerState.mode === 'countdown' &&
    timerState.countdownTotalSec === safeSecondsPerLap &&
    (timerState.isRunning || timerState.accumulatedMs > 0) &&
    countdownRemainingSec > 0;

  const remainingTotalSec =
    safeSecondsPerLap <= 0 || remainingLaps === 0
      ? 0
      : usingLiveLapCountdown
      ? (remainingLaps - 1) * safeSecondsPerLap + countdownRemainingSec
      : remainingLaps * safeSecondsPerLap;

  const nowClockStr = formatClockHHMM(nowMs);
  const finishTimestampMs = nowMs + remainingTotalSec * 1000;
  const finishClockStr =
    safeSecondsPerLap > 0
      ? remainingSteps === 0
        ? 'Completato'
        : formatClockHHMM(finishTimestampMs)
      : '—:—';
  const finishIsTomorrow =
    safeSecondsPerLap > 0 &&
    remainingSteps > 0 &&
    new Date(finishTimestampMs).toDateString() !== new Date(nowMs).toDateString();

  // Config handlers
  const handleTargetChange = (raw: string) => {
    const digitsOnly = raw.replace(/[^\d]/g, '');
    setTargetDraft(digitsOnly);
    const num = parseInt(digitsOnly, 10);
    if (!Number.isNaN(num) && num >= 100 && num <= 200000) {
      commitState({ ...state, targetSteps: num });
    }
  };

  const handleTargetBlur = () => {
    const num = parseInt(targetDraft, 10);
    const clamped = Number.isNaN(num)
      ? state.targetSteps
      : Math.max(100, Math.min(200000, num));
    setTargetDraft(String(clamped));
    if (clamped !== state.targetSteps) {
      commitState({ ...state, targetSteps: clamped });
    }
  };

  const handleStepsPerLapChange = (raw: string) => {
    const digitsOnly = raw.replace(/[^\d]/g, '');
    setLapStepsDraft(digitsOnly);
    const num = parseInt(digitsOnly, 10);
    if (!Number.isNaN(num) && num >= 1 && num <= 50000) {
      const matchingPreset = state.presets.find((p) => p.steps === num);
      commitState({
        ...state,
        stepsPerLap: num,
        activePresetId: matchingPreset ? matchingPreset.id : null
      });
    }
  };

  const handleStepsPerLapBlur = () => {
    const num = parseInt(lapStepsDraft, 10);
    const clamped = Number.isNaN(num) ? state.stepsPerLap : Math.max(1, Math.min(50000, num));
    setLapStepsDraft(String(clamped));
    if (clamped !== state.stepsPerLap) {
      const matchingPreset = state.presets.find((p) => p.steps === clamped);
      commitState({
        ...state,
        stepsPerLap: clamped,
        activePresetId: matchingPreset ? matchingPreset.id : null
      });
    }
  };

  const applyLapDurationSeconds = (totalSec: number) => {
    const clamped = Math.max(0, Math.min(86400, Math.round(totalSec)));
    setLapMinDraft(String(Math.floor(clamped / 60)));
    setLapSecDraft(String(clamped % 60));
    commitState({ ...state, secondsPerLap: clamped });

    // If countdown is idle at 0 elapsed, conveniently sync it to new lap duration when > 0
    if (
      clamped > 0 &&
      timerState.mode === 'countdown' &&
      !timerState.isRunning &&
      timerState.accumulatedMs === 0
    ) {
      setTimerMinDraft(String(Math.floor(clamped / 60)));
      setTimerSecDraft(String(clamped % 60));
      saveTimerLocal({
        ...timerState,
        countdownTotalSec: clamped,
        completedHandledForRun: false
      });
    }
  };

  const handleLapDurationDraftCommit = (minStr: string, secStr: string) => {
    const m = Math.max(0, Math.min(1440, parseInt(minStr || '0', 10) || 0));
    const s = Math.max(0, Math.min(59, parseInt(secStr || '0', 10) || 0));
    applyLapDurationSeconds(m * 60 + s);
  };

  const handleBlockStepsChange = (raw: string) => {
    const digitsOnly = raw.replace(/[^\d]/g, '');
    setBlockStepsDraft(digitsOnly);
    const num = parseInt(digitsOnly, 10);
    if (!Number.isNaN(num) && num >= 1 && num <= 50000) {
      commitState({ ...state, blockSteps: num });
    }
  };

  const handleBlockStepsBlur = () => {
    const num = parseInt(blockStepsDraft, 10);
    const clamped = Number.isNaN(num) ? safeBlockSteps : Math.max(1, Math.min(50000, num));
    setBlockStepsDraft(String(clamped));
    if (clamped !== safeBlockSteps) {
      commitState({ ...state, blockSteps: clamped });
    }
  };

  // Lap & block actions
  const handleIncrementLap = (delta: number) => {
    const nextLaps = Math.max(0, Math.min(50000, state.lapsDone + delta));
    commitState({ ...state, lapsDone: nextLaps });
  };

  const handleAddBlockSteps = (delta: number) => {
    const nextExtra = Math.max(0, Math.min(200000, safeExtraSteps + delta));
    commitState({ ...state, extraSteps: nextExtra });
  };

  const handleManualAdd = () => {
    const num = parseInt(manualStepsDraft.replace(/[^\d]/g, ''), 10);
    if (Number.isNaN(num) || num <= 0) return;
    const nextExtra = Math.min(200000, safeExtraSteps + num);
    commitState({ ...state, extraSteps: nextExtra });
    setManualStepsDraft('');
  };

  const handleManualSetTotal = () => {
    const num = parseInt(manualStepsDraft.replace(/[^\d]/g, ''), 10);
    if (Number.isNaN(num) || num < 0) return;
    const clamped = Math.min(200000, num);
    commitState({ ...state, lapsDone: 0, extraSteps: clamped });
    setManualStepsDraft('');
  };

  const handleResetAllSteps = () => {
    commitState({ ...state, lapsDone: 0, extraSteps: 0 });
  };

  // Timer handlers
  const handleStartPauseTimer = () => {
    setTimerFinishedBanner(false);
    const now = Date.now();
    if (timerState.isRunning && timerState.startedAtMs) {
      const elapsed = timerState.accumulatedMs + Math.max(0, now - timerState.startedAtMs);
      saveTimerLocal({
        ...timerState,
        isRunning: false,
        startedAtMs: null,
        accumulatedMs: elapsed
      });
    } else {
      const shouldResetFinished =
        timerState.mode === 'countdown' &&
        timerState.accumulatedMs >= Math.max(1, timerState.countdownTotalSec) * 1000;
      saveTimerLocal({
        ...timerState,
        isRunning: true,
        startedAtMs: now,
        accumulatedMs: shouldResetFinished ? 0 : timerState.accumulatedMs,
        completedHandledForRun: false
      });
    }
    setNowMs(now);
  };

  const handleResetTimer = () => {
    setTimerFinishedBanner(false);
    saveTimerLocal({
      ...timerState,
      isRunning: false,
      startedAtMs: null,
      accumulatedMs: 0,
      completedHandledForRun: false
    });
  };

  const handleRestartCountdownWithAction = (kind: 'lap' | 'block') => {
    setTimerFinishedBanner(false);
    const now = Date.now();
    if (kind === 'lap') {
      commitState({ ...state, lapsDone: Math.min(50000, state.lapsDone + 1) });
    } else {
      commitState({ ...state, extraSteps: Math.min(200000, safeExtraSteps + safeBlockSteps) });
    }
    saveTimerLocal({
      ...timerState,
      mode: 'countdown',
      isRunning: true,
      startedAtMs: now,
      accumulatedMs: 0,
      completedHandledForRun: false
    });
    setNowMs(now);
  };

  const applyCountdownSeconds = (sec: number) => {
    const clamped = Math.max(1, Math.min(86400, Math.round(sec)));
    setTimerFinishedBanner(false);
    setTimerMinDraft(String(Math.floor(clamped / 60)));
    setTimerSecDraft(String(clamped % 60));
    saveTimerLocal({
      ...timerState,
      mode: 'countdown',
      countdownTotalSec: clamped,
      isRunning: false,
      startedAtMs: null,
      accumulatedMs: 0,
      completedHandledForRun: false
    });
  };

  const handleTimerDurationBlur = () => {
    const m = Math.max(0, Math.min(1440, parseInt(timerMinDraft || '0', 10) || 0));
    const s = Math.max(0, Math.min(59, parseInt(timerSecDraft || '0', 10) || 0));
    const total = Math.max(1, m * 60 + s);
    setTimerMinDraft(String(Math.floor(total / 60)));
    setTimerSecDraft(String(total % 60));
    if (total !== timerState.countdownTotalSec) {
      saveTimerLocal({
        ...timerState,
        countdownTotalSec: total,
        isRunning: false,
        startedAtMs: null,
        accumulatedMs: 0,
        completedHandledForRun: false
      });
    }
  };

  const handleSaveStopwatchAsLapDuration = () => {
    if (stopwatchElapsedSec < 1) return;
    applyLapDurationSeconds(stopwatchElapsedSec);
  };

  // Preset handlers
  const handleSelectPreset = (preset: StepLapPreset) => {
    setLapStepsDraft(String(preset.steps));
    const presetDuration =
      typeof preset.secondsPerLap === 'number' && preset.secondsPerLap > 0
        ? preset.secondsPerLap
        : safeSecondsPerLap;

    setLapMinDraft(String(Math.floor(presetDuration / 60)));
    setLapSecDraft(String(presetDuration % 60));
    commitState({
      ...state,
      stepsPerLap: preset.steps,
      secondsPerLap: presetDuration,
      activePresetId: preset.id
    });

    if (
      presetDuration > 0 &&
      timerState.mode === 'countdown' &&
      !timerState.isRunning &&
      timerState.accumulatedMs === 0
    ) {
      setTimerMinDraft(String(Math.floor(presetDuration / 60)));
      setTimerSecDraft(String(presetDuration % 60));
      saveTimerLocal({
        ...timerState,
        countdownTotalSec: presetDuration,
        completedHandledForRun: false
      });
    }
  };

  const handleDeletePreset = (id: string) => {
    const nextPresets = state.presets.filter((p) => p.id !== id);
    commitState({
      ...state,
      activePresetId: state.activePresetId === id ? null : state.activePresetId,
      presets: nextPresets
    });
  };

  const handleAddPreset = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = newPresetName.trim().slice(0, 80);
    const parsedSteps = parseInt(newPresetSteps.replace(/[^\d]/g, ''), 10);
    const parsedMinutes = parseInt(newPresetMinutes.replace(/[^\d]/g, ''), 10);

    if (!cleanName) {
      setPresetError('Inserisci un nome per il predefinito (es. Giro cortile).');
      return;
    }
    if (Number.isNaN(parsedSteps) || parsedSteps < 1 || parsedSteps > 50000) {
      setPresetError('Inserisci un numero valido di passi per giro (min 1).');
      return;
    }

    const presetSec =
      !Number.isNaN(parsedMinutes) && parsedMinutes > 0
        ? Math.min(86400, parsedMinutes * 60)
        : undefined;

    const newPreset: StepLapPreset = {
      id: `preset_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: cleanName,
      steps: parsedSteps,
      secondsPerLap: presetSec,
      createdAtIso: new Date().toISOString()
    };

    const nextPresets = [...state.presets, newPreset];
    setPresetError(null);
    setNewPresetName('');
    setNewPresetSteps('');
    setNewPresetMinutes('');
    setLapStepsDraft(String(parsedSteps));
    const nextLapSec = presetSec ?? safeSecondsPerLap;
    setLapMinDraft(String(Math.floor(nextLapSec / 60)));
    setLapSecDraft(String(nextLapSec % 60));

    commitState({
      ...state,
      stepsPerLap: parsedSteps,
      secondsPerLap: nextLapSec,
      activePresetId: newPreset.id,
      presets: nextPresets
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-150"
      role="dialog"
      aria-modal="true"
      aria-labelledby="step-laps-modal-title"
    >
      <div className="w-full sm:max-w-lg max-h-[92vh] bg-[#111622] border border-white/15 rounded-t-3xl sm:rounded-3xl flex flex-col overflow-hidden shadow-2xl">
        {/* Sticky Header */}
        <div className="flex items-center justify-between gap-3 px-4 py-3.5 border-b border-white/10 bg-[#15181E] shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-cyan-500/15 border border-cyan-400/35 flex items-center justify-center text-cyan-300 shrink-0">
              <Footprints className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 id="step-laps-modal-title" className="text-sm font-black text-white truncate">
                Calcolo giri passi
              </h2>
              <p className="text-[11px] text-gray-400 truncate">
                Giri, contapassi a blocchi, orario fine e timer
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Chiudi calcolo giri passi"
            className="min-w-[44px] min-h-[44px] rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 flex items-center justify-center text-gray-300 hover:text-white cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="overflow-y-auto p-4 space-y-4">
          {/* 1. Hero Riepilogo & Orario Fine */}
          <div className="p-4 rounded-2xl bg-black/55 border border-cyan-500/35 space-y-3">
            <div className="flex items-end justify-between gap-2">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-gray-400 block">
                  Passi accumulati
                </span>
                <div className="text-2xl font-black text-white tabular-nums leading-tight mt-0.5">
                  {accumulatedSteps.toLocaleString('it-IT')}{' '}
                  <span className="text-sm font-bold text-gray-400">
                    / {safeTargetSteps.toLocaleString('it-IT')}
                  </span>
                </div>
                {(state.lapsDone > 0 || safeExtraSteps > 0) && (
                  <p className="text-[11px] text-gray-400 mt-0.5 tabular-nums">
                    {state.lapsDone} giri ({lapAccumulatedSteps.toLocaleString('it-IT')}) +{' '}
                    {safeExtraSteps.toLocaleString('it-IT')} extra
                  </p>
                )}
              </div>
              <div className="text-right tabular-nums shrink-0">
                <span className="text-lg font-black text-emerald-300">{progressPercent}%</span>
                <span className="block text-[11px] text-gray-400">
                  Mancano {remainingSteps.toLocaleString('it-IT')}
                </span>
              </div>
            </div>

            <div className="w-full h-2.5 bg-white/10 rounded-full overflow-hidden">
              <div
                className="h-full bg-emerald-400 transition-all duration-300"
                style={{ width: `${progressPercent}%` }}
              />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center pt-0.5">
              <div className="p-2.5 rounded-xl bg-white/[0.04] border border-white/10">
                <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400 block">
                  Giri fatti
                </span>
                <span className="text-base font-black text-emerald-300 tabular-nums">
                  {state.lapsDone}
                </span>
              </div>
              <div className="p-2.5 rounded-xl bg-white/[0.04] border border-white/10">
                <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400 block">
                  Giri mancanti
                </span>
                <span className="text-base font-black text-cyan-300 tabular-nums">
                  {remainingLaps}
                </span>
              </div>
              <div className="p-2.5 rounded-xl bg-white/[0.04] border border-white/10">
                <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400 block">
                  Tempo rimasto
                </span>
                <span className="text-xs sm:text-sm font-black text-amber-300 tabular-nums leading-6">
                  {safeSecondsPerLap > 0
                    ? remainingSteps === 0
                      ? '0 min'
                      : formatDurationItalian(remainingTotalSec)
                    : '—'}
                </span>
              </div>
              <div className="p-2.5 rounded-xl bg-white/[0.04] border border-white/10">
                <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400 block">
                  Finisci alle
                </span>
                <span className="text-sm sm:text-base font-black text-white tabular-nums leading-6">
                  {finishClockStr}
                  {finishIsTomorrow ? ' (+1g)' : ''}
                </span>
              </div>
            </div>

            {safeSecondsPerLap > 0 ? (
              <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-amber-500/10 border border-amber-400/25 text-[11px] text-amber-100 tabular-nums">
                <span className="flex items-center gap-1.5 font-semibold">
                  <Clock className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                  <span>
                    Target intero ({totalLapsRequired} giri × {formatDurationItalian(safeSecondsPerLap)}):{' '}
                    <strong className="text-white">
                      {formatDurationItalian(targetFullDurationSec)}
                    </strong>
                  </span>
                </span>
                <span className="text-amber-300 font-bold">Adesso {nowClockStr}</span>
              </div>
            ) : (
              <p className="text-[11px] text-gray-400 text-center">
                Imposta la <strong className="text-gray-200">durata di 1 giro</strong> qui sotto
                per vedere tempo totale e orario di fine automatico.
              </p>
            )}
          </div>

          {/* 2. Controlli Giri & Contapassi a Blocchi */}
          <div className="p-4 rounded-2xl bg-[#15181E] border border-white/10 space-y-3.5">
            {/* Somma Giri */}
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => handleIncrementLap(1)}
                className="w-full min-h-[50px] px-4 py-3 rounded-2xl bg-emerald-500 hover:bg-emerald-400 active:scale-[0.98] text-black font-black text-sm flex items-center justify-center gap-2 transition-all cursor-pointer shadow-lg shadow-emerald-500/20 tabular-nums"
              >
                <Plus className="w-5 h-5 stroke-[2.5]" />
                <span>Giro fatto (+{safeStepsPerLap.toLocaleString('it-IT')} passi)</span>
              </button>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={state.lapsDone <= 0}
                  onClick={() => handleIncrementLap(-1)}
                  className={`min-h-[44px] px-3 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 border transition-colors ${
                    state.lapsDone <= 0
                      ? 'bg-white/[0.02] border-white/5 text-gray-600 cursor-not-allowed'
                      : 'bg-white/5 hover:bg-white/10 border-white/10 text-gray-200 cursor-pointer'
                  }`}
                >
                  <Minus className="w-3.5 h-3.5" />
                  <span>Togli 1 giro</span>
                </button>

                <button
                  type="button"
                  disabled={accumulatedSteps <= 0}
                  onClick={handleResetAllSteps}
                  className={`min-h-[44px] px-3 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 border transition-colors ${
                    accumulatedSteps <= 0
                      ? 'bg-white/[0.02] border-white/5 text-gray-600 cursor-not-allowed'
                      : 'bg-rose-500/10 hover:bg-rose-500/20 border-rose-500/30 text-rose-200 cursor-pointer'
                  }`}
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Azzera tutto</span>
                </button>
              </div>
            </div>

            {/* Contapassi a blocchi personalizzato */}
            <div className="pt-3 border-t border-white/10 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-black uppercase tracking-wider text-cyan-300">
                    Contapassi a blocchi
                  </h3>
                  <p className="text-[11px] text-gray-400">
                    Conti fino al blocco (es. {safeBlockSteps}) e premi il tasto per sommare
                  </p>
                </div>
                <input
                  type="text"
                  inputMode="numeric"
                  aria-label="Passi per blocco"
                  value={blockStepsDraft}
                  onChange={(e) => handleBlockStepsChange(e.target.value)}
                  onBlur={handleBlockStepsBlur}
                  className="w-20 min-h-[40px] px-2.5 rounded-xl bg-black/60 border border-cyan-500/40 text-white font-black text-sm text-center tabular-nums focus:outline-none focus:border-cyan-400 shrink-0"
                />
              </div>

              <div className="grid grid-cols-4 gap-1.5">
                {QUICK_BLOCK_SIZES.map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => {
                      setBlockStepsDraft(String(sz));
                      commitState({ ...state, blockSteps: sz });
                    }}
                    className={`min-h-[36px] rounded-lg text-xs font-bold tabular-nums transition-colors cursor-pointer ${
                      safeBlockSteps === sz
                        ? 'bg-cyan-500 text-black'
                        : 'bg-white/5 hover:bg-white/10 text-gray-300 border border-white/10'
                    }`}
                  >
                    +{sz}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => handleAddBlockSteps(safeBlockSteps)}
                className="w-full min-h-[48px] px-4 py-2.5 rounded-2xl bg-cyan-500 hover:bg-cyan-400 active:scale-[0.98] text-black font-black text-sm flex items-center justify-center gap-2 transition-all cursor-pointer tabular-nums"
              >
                <Plus className="w-4 h-4 stroke-[2.5]" />
                <span>+{safeBlockSteps.toLocaleString('it-IT')} passi</span>
              </button>

              <div className="flex items-center justify-between gap-2 text-[11px] text-gray-400 tabular-nums">
                <span>
                  Extra attuali:{' '}
                  <strong className="text-white">
                    {safeExtraSteps.toLocaleString('it-IT')} passi
                  </strong>
                  {safeExtraSteps >= safeBlockSteps
                    ? ` (${Math.floor(safeExtraSteps / safeBlockSteps)}×${safeBlockSteps}${
                        safeExtraSteps % safeBlockSteps > 0
                          ? ` + ${safeExtraSteps % safeBlockSteps}`
                          : ''
                      })`
                    : ''}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={safeExtraSteps <= 0}
                    onClick={() => handleAddBlockSteps(-safeBlockSteps)}
                    className={`min-h-[32px] px-2.5 rounded-lg font-bold border ${
                      safeExtraSteps <= 0
                        ? 'border-white/5 text-gray-600 cursor-not-allowed'
                        : 'border-white/15 bg-white/5 hover:bg-white/10 text-gray-200 cursor-pointer'
                    }`}
                  >
                    -{safeBlockSteps}
                  </button>
                  <button
                    type="button"
                    disabled={safeExtraSteps <= 0}
                    onClick={() => commitState({ ...state, extraSteps: 0 })}
                    className={`min-h-[32px] px-2.5 rounded-lg font-bold border ${
                      safeExtraSteps <= 0
                        ? 'border-white/5 text-gray-600 cursor-not-allowed'
                        : 'border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 text-rose-200 cursor-pointer'
                    }`}
                  >
                    Azzera extra
                  </button>
                </div>
              </div>
            </div>

            {/* Inserimento libero passi già fatti */}
            <div className="pt-3 border-t border-white/10 space-y-2">
              <span className="text-[11px] font-bold text-gray-300 block">
                Hai già contato dei passi a mente? (es. 500)
              </span>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  inputMode="numeric"
                  placeholder="Passi (es. 500)"
                  value={manualStepsDraft}
                  onChange={(e) => setManualStepsDraft(e.target.value.replace(/[^\d]/g, ''))}
                  className="flex-1 min-w-0 min-h-[42px] px-3 rounded-xl bg-black/50 border border-white/15 text-white text-xs font-bold tabular-nums focus:outline-none focus:border-cyan-400"
                />
                <button
                  type="button"
                  onClick={handleManualAdd}
                  className="min-h-[42px] px-3 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-white font-bold text-xs whitespace-nowrap cursor-pointer"
                >
                  + Aggiungi
                </button>
                <button
                  type="button"
                  onClick={handleManualSetTotal}
                  className="min-h-[42px] px-3 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/35 text-emerald-200 font-bold text-xs whitespace-nowrap cursor-pointer"
                >
                  Imposta tot.
                </button>
              </div>
            </div>
          </div>

          {/* 3. Timer & Cronometro integrato */}
          <div className="p-4 rounded-2xl bg-[#15181E] border border-white/10 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Timer className="w-4 h-4 text-amber-300 shrink-0" />
                <h3 className="text-xs font-black uppercase tracking-wider text-white">
                  Timer &amp; Cronometro
                </h3>
              </div>

              <div className="grid grid-cols-2 p-0.5 rounded-xl bg-black/60 border border-white/10">
                <button
                  type="button"
                  onClick={() => {
                    setTimerFinishedBanner(false);
                    saveTimerLocal({
                      ...timerState,
                      mode: 'countdown',
                      isRunning: false,
                      startedAtMs: null,
                      accumulatedMs: 0,
                      completedHandledForRun: false
                    });
                  }}
                  className={`min-h-[32px] px-3 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                    timerState.mode === 'countdown'
                      ? 'bg-amber-400 text-black'
                      : 'text-gray-400 hover:text-white'
                  }`}
                >
                  Timer
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTimerFinishedBanner(false);
                    saveTimerLocal({
                      ...timerState,
                      mode: 'stopwatch',
                      isRunning: false,
                      startedAtMs: null,
                      accumulatedMs: 0,
                      completedHandledForRun: false
                    });
                  }}
                  className={`min-h-[32px] px-3 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                    timerState.mode === 'stopwatch'
                      ? 'bg-amber-400 text-black'
                      : 'text-gray-400 hover:text-white'
                  }`}
                >
                  Cronometro
                </button>
              </div>
            </div>

            {timerState.mode === 'countdown' ? (
              <div className="space-y-3">
                {/* Impostazione rapida Min / Sec (supporta anche 10 sec) */}
                <div className="flex items-center gap-2">
                  <div className="flex-1 flex items-center gap-1.5 bg-black/50 border border-white/15 rounded-xl px-2.5 min-h-[42px]">
                    <input
                      type="text"
                      inputMode="numeric"
                      aria-label="Minuti timer"
                      value={timerMinDraft}
                      onChange={(e) => setTimerMinDraft(e.target.value.replace(/[^\d]/g, ''))}
                      onBlur={handleTimerDurationBlur}
                      className="w-full bg-transparent text-white font-bold text-sm text-center tabular-nums focus:outline-none"
                    />
                    <span className="text-[11px] text-gray-400 font-semibold shrink-0">min</span>
                  </div>
                  <span className="text-gray-500 font-black">:</span>
                  <div className="flex-1 flex items-center gap-1.5 bg-black/50 border border-white/15 rounded-xl px-2.5 min-h-[42px]">
                    <input
                      type="text"
                      inputMode="numeric"
                      aria-label="Secondi timer"
                      value={timerSecDraft}
                      onChange={(e) => setTimerSecDraft(e.target.value.replace(/[^\d]/g, ''))}
                      onBlur={handleTimerDurationBlur}
                      className="w-full bg-transparent text-white font-bold text-sm text-center tabular-nums focus:outline-none"
                    />
                    <span className="text-[11px] text-gray-400 font-semibold shrink-0">sec</span>
                  </div>
                </div>

                {/* Preset veloci Timer (inclusi 10s e Durata giro) */}
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_TIMER_PRESETS_SEC.map((sec) => {
                    const label = sec < 60 ? `${sec}s` : `${sec / 60}m`;
                    const isActive = timerState.countdownTotalSec === sec;
                    return (
                      <button
                        key={sec}
                        type="button"
                        onClick={() => applyCountdownSeconds(sec)}
                        className={`min-h-[34px] px-2.5 rounded-lg text-[11px] font-bold tabular-nums transition-colors cursor-pointer ${
                          isActive
                            ? 'bg-amber-400 text-black'
                            : 'bg-white/5 hover:bg-white/10 text-gray-300 border border-white/10'
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                  {safeSecondsPerLap > 0 && (
                    <button
                      type="button"
                      onClick={() => applyCountdownSeconds(safeSecondsPerLap)}
                      className={`min-h-[34px] px-2.5 rounded-lg text-[11px] font-bold tabular-nums transition-colors cursor-pointer ${
                        timerState.countdownTotalSec === safeSecondsPerLap
                          ? 'bg-emerald-400 text-black'
                          : 'bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-200 border border-emerald-400/30'
                      }`}
                    >
                      Giro ({formatDurationItalian(safeSecondsPerLap)})
                    </button>
                  )}
                </div>

                {/* Display Countdown */}
                <div
                  className={`p-3.5 rounded-2xl border text-center space-y-2 transition-colors ${
                    timerFinishedBanner || isCountdownFinished
                      ? 'bg-emerald-500/15 border-emerald-400/50'
                      : 'bg-black/50 border-white/10'
                  }`}
                >
                  <div className="text-4xl font-black text-white tabular-nums tracking-tight">
                    {formatClockDisplay(countdownRemainingSec)}
                  </div>
                  <div className="w-full h-1.5 bg-white/10 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-amber-400 transition-all duration-200"
                      style={{ width: `${countdownProgressPct}%` }}
                    />
                  </div>
                  <div className="text-[11px] font-bold flex items-center justify-center gap-1.5">
                    {timerFinishedBanner || isCountdownFinished ? (
                      <span className="text-emerald-300 flex items-center gap-1">
                        <Bell className="w-3.5 h-3.5" />
                        Tempo scaduto!
                      </span>
                    ) : timerState.isRunning ? (
                      <span className="text-amber-300">Timer attivo</span>
                    ) : timerElapsedMs > 0 ? (
                      <span className="text-gray-300">In pausa</span>
                    ) : (
                      <span className="text-gray-400">
                        Pronto ({formatDurationItalian(timerState.countdownTotalSec)})
                      </span>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={handleStartPauseTimer}
                    className={`min-h-[46px] px-3 rounded-xl font-black text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                      timerState.isRunning
                        ? 'bg-amber-400 hover:bg-amber-300 text-black'
                        : 'bg-emerald-500 hover:bg-emerald-400 text-black'
                    }`}
                  >
                    {timerState.isRunning ? (
                      <>
                        <Pause className="w-4 h-4" />
                        <span>Pausa</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-4 h-4" />
                        <span>{timerElapsedMs > 0 && !isCountdownFinished ? 'Riprendi' : 'Avvia'}</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={handleResetTimer}
                    className="min-h-[46px] px-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-gray-200 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Ripristina</span>
                  </button>
                </div>

                {/* Azione rapida 1 tap: segna + riavvia subito */}
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => handleRestartCountdownWithAction('lap')}
                    className="min-h-[42px] px-2.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/35 text-emerald-200 font-bold text-[11px] flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5 shrink-0" />
                    <span>Giro &amp; Riavvia</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRestartCountdownWithAction('block')}
                    className="min-h-[42px] px-2.5 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/35 text-cyan-200 font-bold text-[11px] flex items-center justify-center gap-1 cursor-pointer tabular-nums whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5 shrink-0" />
                    <span>+{safeBlockSteps} &amp; Riavvia</span>
                  </button>
                </div>

                <label className="flex items-center justify-between gap-3 pt-1 text-xs text-gray-300 cursor-pointer select-none">
                  <span>Aggiungi +1 giro in automatico allo scadere</span>
                  <input
                    type="checkbox"
                    checked={timerState.autoAddLapOnFinish}
                    onChange={(e) =>
                      saveTimerLocal({
                        ...timerState,
                        autoAddLapOnFinish: e.target.checked
                      })
                    }
                    className="w-4 h-4 accent-emerald-400 rounded cursor-pointer"
                  />
                </label>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="p-4 rounded-2xl bg-black/50 border border-white/10 text-center space-y-1">
                  <div className="text-4xl font-black text-white tabular-nums tracking-tight">
                    {formatClockDisplay(stopwatchElapsedSec)}
                  </div>
                  <p className="text-[11px] text-gray-400">
                    Cronometra 1 giro reale e poi salvalo come durata giro
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={handleStartPauseTimer}
                    className={`min-h-[46px] px-3 rounded-xl font-black text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                      timerState.isRunning
                        ? 'bg-amber-400 hover:bg-amber-300 text-black'
                        : 'bg-emerald-500 hover:bg-emerald-400 text-black'
                    }`}
                  >
                    {timerState.isRunning ? (
                      <>
                        <Pause className="w-4 h-4" />
                        <span>Ferma</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-4 h-4" />
                        <span>{stopwatchElapsedSec > 0 ? 'Riprendi' : 'Avvia'}</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={handleResetTimer}
                    className="min-h-[46px] px-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-gray-200 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Azzera</span>
                  </button>
                </div>

                {stopwatchElapsedSec >= 1 && (
                  <button
                    type="button"
                    onClick={handleSaveStopwatchAsLapDuration}
                    className="w-full min-h-[42px] px-3 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/35 text-cyan-200 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer tabular-nums"
                  >
                    <Clock className="w-3.5 h-3.5" />
                    <span>
                      Usa {formatDurationItalian(stopwatchElapsedSec)} come durata di 1 giro
                    </span>
                  </button>
                )}
              </div>
            )}
          </div>

          {/* 4. Configurazione Target, Passi per giro & Durata giro */}
          <div className="p-4 rounded-2xl bg-[#15181E] border border-white/10 space-y-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-2">
                <label
                  htmlFor="step-laps-target"
                  className="block text-[11px] font-bold uppercase tracking-wider text-cyan-300"
                >
                  Target passi
                </label>
                <input
                  id="step-laps-target"
                  type="text"
                  inputMode="numeric"
                  value={targetDraft}
                  onChange={(e) => handleTargetChange(e.target.value)}
                  onBlur={handleTargetBlur}
                  placeholder="10000"
                  className="w-full min-h-[44px] px-3 rounded-xl bg-black/50 border border-white/15 text-white font-bold text-base tabular-nums focus:outline-none focus:border-cyan-400"
                />
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  {QUICK_TARGETS.map((val) => {
                    const isActive = state.targetSteps === val;
                    return (
                      <button
                        key={val}
                        type="button"
                        onClick={() => {
                          setTargetDraft(String(val));
                          commitState({ ...state, targetSteps: val });
                        }}
                        className={`min-h-[34px] px-2.5 rounded-lg text-[11px] font-bold tabular-nums transition-colors cursor-pointer ${
                          isActive
                            ? 'bg-cyan-500 text-black'
                            : 'bg-white/5 hover:bg-white/10 text-gray-300 border border-white/10'
                        }`}
                      >
                        {val.toLocaleString('it-IT')}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2">
                <label
                  htmlFor="step-laps-per-lap"
                  className="block text-[11px] font-bold uppercase tracking-wider text-emerald-300"
                >
                  Passi per 1 giro
                </label>
                <input
                  id="step-laps-per-lap"
                  type="text"
                  inputMode="numeric"
                  value={lapStepsDraft}
                  onChange={(e) => handleStepsPerLapChange(e.target.value)}
                  onBlur={handleStepsPerLapBlur}
                  placeholder="50"
                  className="w-full min-h-[44px] px-3 rounded-xl bg-black/50 border border-white/15 text-white font-bold text-base tabular-nums focus:outline-none focus:border-emerald-400"
                />
                <div className="text-[11px] text-gray-400 font-medium pt-0.5 tabular-nums">
                  Servono{' '}
                  <strong className="text-white">{totalLapsRequired.toLocaleString('it-IT')}</strong>{' '}
                  giri per{' '}
                  <strong className="text-cyan-300">
                    {safeTargetSteps.toLocaleString('it-IT')}
                  </strong>
                </div>
              </div>
            </div>

            {/* Durata 1 giro */}
            <div className="pt-3 border-t border-white/10 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                  Durata 1 giro (per tempo e orario)
                </span>
                <span className="text-[11px] font-bold text-white tabular-nums">
                  {safeSecondsPerLap > 0 ? formatDurationItalian(safeSecondsPerLap) : 'Non impostata'}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <div className="flex-1 flex items-center gap-1.5 bg-black/50 border border-white/15 rounded-xl px-2.5 min-h-[42px]">
                  <input
                    type="text"
                    inputMode="numeric"
                    aria-label="Minuti per giro"
                    value={lapMinDraft}
                    onChange={(e) => {
                      const val = e.target.value.replace(/[^\d]/g, '');
                      setLapMinDraft(val);
                    }}
                    onBlur={() => handleLapDurationDraftCommit(lapMinDraft, lapSecDraft)}
                    className="w-full bg-transparent text-white font-bold text-sm text-center tabular-nums focus:outline-none"
                  />
                  <span className="text-[11px] text-gray-400 font-semibold shrink-0">min</span>
                </div>
                <span className="text-gray-500 font-black">:</span>
                <div className="flex-1 flex items-center gap-1.5 bg-black/50 border border-white/15 rounded-xl px-2.5 min-h-[42px]">
                  <input
                    type="text"
                    inputMode="numeric"
                    aria-label="Secondi per giro"
                    value={lapSecDraft}
                    onChange={(e) => {
                      const val = e.target.value.replace(/[^\d]/g, '');
                      setLapSecDraft(val);
                    }}
                    onBlur={() => handleLapDurationDraftCommit(lapMinDraft, lapSecDraft)}
                    className="w-full bg-transparent text-white font-bold text-sm text-center tabular-nums focus:outline-none"
                  />
                  <span className="text-[11px] text-gray-400 font-semibold shrink-0">sec</span>
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {QUICK_LAP_DURATIONS_SEC.map((sec) => {
                  const isActive = safeSecondsPerLap === sec;
                  const label = sec === 0 ? 'Nessuna' : `${sec / 60}m`;
                  return (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => applyLapDurationSeconds(sec)}
                      className={`min-h-[34px] px-2.5 rounded-lg text-[11px] font-bold tabular-nums transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-amber-400 text-black'
                          : 'bg-white/5 hover:bg-white/10 text-gray-300 border border-white/10'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* 5. Predefiniti Salvati (Illimitati) */}
          <div className="p-4 rounded-2xl bg-[#15181E] border border-white/10 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Bookmark className="w-4 h-4 text-cyan-400 shrink-0" />
                <h3 className="text-xs font-black uppercase tracking-wider text-white">
                  Predefiniti salvati ({state.presets.length})
                </h3>
              </div>
              <span className="text-[11px] text-gray-400">Tocca per usare</span>
            </div>

            {state.presets.length === 0 ? (
              <p className="text-xs text-gray-400 py-1">
                Nessun predefinito salvato. Aggiungine uno qui sotto.
              </p>
            ) : (
              <div className="space-y-1.5">
                {state.presets.map((preset) => {
                  const isSelected =
                    state.activePresetId === preset.id || state.stepsPerLap === preset.steps;
                  const lapsForPreset = Math.ceil(safeTargetSteps / Math.max(1, preset.steps));
                  const presetSec = preset.secondsPerLap ?? 0;
                  return (
                    <div
                      key={preset.id}
                      className={`flex items-center justify-between gap-2 p-2 rounded-xl border transition-colors ${
                        isSelected
                          ? 'bg-cyan-500/15 border-cyan-400/45'
                          : 'bg-black/40 border-white/10 hover:bg-white/5'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => handleSelectPreset(preset)}
                        className="flex-1 min-h-[40px] px-2 text-left flex items-center justify-between gap-2 cursor-pointer min-w-0"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className={`w-5 h-5 rounded-md flex items-center justify-center shrink-0 ${
                              isSelected
                                ? 'bg-cyan-400 text-black'
                                : 'bg-white/5 text-gray-400 border border-white/10'
                            }`}
                          >
                            {isSelected ? (
                              <Check className="w-3 h-3 stroke-[3]" />
                            ) : (
                              <Footprints className="w-3 h-3" />
                            )}
                          </span>
                          <span className="text-xs font-bold text-white truncate">
                            {preset.name}
                          </span>
                        </div>
                        <span className="text-[11px] font-bold text-cyan-300 tabular-nums shrink-0 text-right">
                          {preset.steps.toLocaleString('it-IT')} passi
                          {presetSec > 0 ? ` · ${formatDurationItalian(presetSec)}` : ''} ·{' '}
                          {lapsForPreset} giri
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDeletePreset(preset.id)}
                        aria-label={`Elimina ${preset.name}`}
                        className="min-w-[38px] min-h-[38px] rounded-lg bg-white/5 hover:bg-rose-500/20 text-gray-400 hover:text-rose-300 flex items-center justify-center cursor-pointer shrink-0 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Form Aggiungi Nuovo Predefinito */}
            <form
              onSubmit={handleAddPreset}
              className="pt-2.5 border-t border-white/10 space-y-2"
            >
              <span className="text-[11px] font-bold text-gray-300 block">
                Salva nuovo predefinito
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                <input
                  type="text"
                  placeholder="Nome (es. Giro villa)"
                  value={newPresetName}
                  onChange={(e) => {
                    setNewPresetName(e.target.value);
                    if (presetError) setPresetError(null);
                  }}
                  className="sm:col-span-5 min-h-[42px] px-3 rounded-xl bg-black/50 border border-white/15 text-white text-xs focus:outline-none focus:border-cyan-400"
                />
                <input
                  type="text"
                  inputMode="numeric"
                  placeholder="Passi"
                  value={newPresetSteps}
                  onChange={(e) => {
                    setNewPresetSteps(e.target.value.replace(/[^\d]/g, ''));
                    if (presetError) setPresetError(null);
                  }}
                  className="sm:col-span-3 min-h-[42px] px-3 rounded-xl bg-black/50 border border-white/15 text-white text-xs tabular-nums focus:outline-none focus:border-cyan-400"
                />
                <input
                  type="text"
                  inputMode="numeric"
                  placeholder="Min (opz.)"
                  value={newPresetMinutes}
                  onChange={(e) => {
                    setNewPresetMinutes(e.target.value.replace(/[^\d]/g, ''));
                    if (presetError) setPresetError(null);
                  }}
                  className="sm:col-span-2 min-h-[42px] px-2.5 rounded-xl bg-black/50 border border-white/15 text-white text-xs tabular-nums focus:outline-none focus:border-cyan-400"
                />
                <button
                  type="submit"
                  className="sm:col-span-2 min-h-[42px] px-3 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-black font-black text-xs flex items-center justify-center gap-1 transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
                  <span>Salva</span>
                </button>
              </div>
              {presetError && (
                <p className="text-[11px] font-semibold text-rose-300">{presetError}</p>
              )}
            </form>
          </div>
        </div>
      </div>
    </div>
  );
};
