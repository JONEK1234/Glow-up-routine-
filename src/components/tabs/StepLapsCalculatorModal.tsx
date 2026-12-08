import React, { useEffect, useState } from 'react';
import {
  X,
  Footprints,
  Plus,
  Minus,
  RotateCcw,
  Bookmark,
  Trash2,
  Check
} from 'lucide-react';
import { StepLapPreset, StepLapsState } from '../../types';
import { storageHelper } from '../../utils/storage';
import { notifyAppDataUpdated } from '../../utils/fullAppBackup';

interface StepLapsCalculatorModalProps {
  isOpen: boolean;
  onClose: () => void;
  onStateChange?: (nextState: StepLapsState) => void;
}

const QUICK_TARGETS = [5000, 7500, 10000, 12000];

export const StepLapsCalculatorModal: React.FC<StepLapsCalculatorModalProps> = ({
  isOpen,
  onClose,
  onStateChange
}) => {
  const [state, setState] = useState<StepLapsState>(() => storageHelper.getStepLapsState());
  const [targetDraft, setTargetDraft] = useState<string>(() =>
    String(storageHelper.getStepLapsState().targetSteps)
  );
  const [lapStepsDraft, setLapStepsDraft] = useState<string>(() =>
    String(storageHelper.getStepLapsState().stepsPerLap)
  );

  const [newPresetName, setNewPresetName] = useState('');
  const [newPresetSteps, setNewPresetSteps] = useState('');
  const [presetError, setPresetError] = useState<string | null>(null);

  useEffect(() => {
    const syncState = () => {
      const latest = storageHelper.getStepLapsState();
      setState(latest);
      setTargetDraft(String(latest.targetSteps));
      setLapStepsDraft(String(latest.stepsPerLap));
    };
    window.addEventListener('glowup-data-restored', syncState);
    window.addEventListener('storage', syncState);
    return () => {
      window.removeEventListener('glowup-data-restored', syncState);
      window.removeEventListener('storage', syncState);
    };
  }, []);

  useEffect(() => {
    if (isOpen) {
      const latest = storageHelper.getStepLapsState();
      setState(latest);
      setTargetDraft(String(latest.targetSteps));
      setLapStepsDraft(String(latest.stepsPerLap));
      setPresetError(null);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const commitState = (next: StepLapsState) => {
    setState(next);
    storageHelper.saveStepLapsState(next);
    notifyAppDataUpdated();
    onStateChange?.(next);
  };

  const safeStepsPerLap = Math.max(1, state.stepsPerLap);
  const safeTargetSteps = Math.max(100, state.targetSteps);
  const totalLapsRequired = Math.ceil(safeTargetSteps / safeStepsPerLap);
  const accumulatedSteps = state.lapsDone * safeStepsPerLap;
  const remainingSteps = Math.max(0, safeTargetSteps - accumulatedSteps);
  const remainingLaps = Math.max(0, totalLapsRequired - state.lapsDone);
  const progressPercent = Math.min(100, Math.round((accumulatedSteps / safeTargetSteps) * 100));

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

  const handleIncrementLap = (delta: number) => {
    const nextLaps = Math.max(0, Math.min(50000, state.lapsDone + delta));
    commitState({ ...state, lapsDone: nextLaps });
  };

  const handleResetLaps = () => {
    commitState({ ...state, lapsDone: 0 });
  };

  const handleSelectPreset = (preset: StepLapPreset) => {
    setLapStepsDraft(String(preset.steps));
    commitState({
      ...state,
      stepsPerLap: preset.steps,
      activePresetId: preset.id
    });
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

    if (!cleanName) {
      setPresetError('Inserisci un nome per il predefinito (es. Giro cortile).');
      return;
    }
    if (Number.isNaN(parsedSteps) || parsedSteps < 1 || parsedSteps > 50000) {
      setPresetError('Inserisci un numero valido di passi per giro (min 1).');
      return;
    }

    const newPreset: StepLapPreset = {
      id: `preset_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: cleanName,
      steps: parsedSteps,
      createdAtIso: new Date().toISOString()
    };

    const nextPresets = [...state.presets, newPreset];
    setPresetError(null);
    setNewPresetName('');
    setNewPresetSteps('');
    setLapStepsDraft(String(parsedSteps));
    commitState({
      ...state,
      stepsPerLap: parsedSteps,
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
                Calcolatore occasionale giri → passi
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
          <p className="text-xs text-gray-300 leading-relaxed">
            Inserisci quanti passi vale <strong className="text-white">1 giro</strong> e il{' '}
            <strong className="text-white">target</strong>: vedi subito quanti giri ti servono e
            sommi i passi toccando ogni volta che finisci un giro.
          </p>

          {/* Configurazione Target + Passi per giro */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="p-3.5 rounded-2xl bg-[#15181E] border border-white/10 space-y-2">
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
              <div className="grid grid-cols-4 gap-1.5 pt-0.5">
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
                      className={`min-h-[34px] rounded-lg text-[11px] font-bold tabular-nums transition-colors cursor-pointer ${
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

            <div className="p-3.5 rounded-2xl bg-[#15181E] border border-white/10 space-y-2">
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
                giri per arrivare a{' '}
                <strong className="text-cyan-300">
                  {safeTargetSteps.toLocaleString('it-IT')}
                </strong>
              </div>
            </div>
          </div>

          {/* Pannello Calcolo & Somma Giri */}
          <div className="p-4 rounded-2xl bg-black/55 border border-cyan-500/35 space-y-3.5">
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
              </div>
              <div className="text-right tabular-nums">
                <span className="text-lg font-black text-emerald-300">{progressPercent}%</span>
                <span className="block text-[11px] text-gray-400">
                  Mancano {remainingSteps.toLocaleString('it-IT')} passi
                </span>
              </div>
            </div>

            <div className="w-full h-2.5 bg-white/10 rounded-full overflow-hidden">
              <div
                className="h-full bg-emerald-400 transition-all duration-300"
                style={{ width: `${progressPercent}%` }}
              />
            </div>

            <div className="grid grid-cols-3 gap-2 text-center pt-0.5">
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
                  Giri totali
                </span>
                <span className="text-base font-black text-white tabular-nums">
                  {totalLapsRequired}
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
            </div>

            {/* Controlli Tattili */}
            <div className="space-y-2 pt-1">
              <button
                type="button"
                onClick={() => handleIncrementLap(1)}
                className="w-full min-h-[52px] px-4 py-3 rounded-2xl bg-emerald-500 hover:bg-emerald-400 active:scale-[0.98] text-black font-black text-sm flex items-center justify-center gap-2 transition-all cursor-pointer shadow-lg shadow-emerald-500/20 tabular-nums"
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
                  disabled={state.lapsDone <= 0}
                  onClick={handleResetLaps}
                  className={`min-h-[44px] px-3 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 border transition-colors ${
                    state.lapsDone <= 0
                      ? 'bg-white/[0.02] border-white/5 text-gray-600 cursor-not-allowed'
                      : 'bg-rose-500/10 hover:bg-rose-500/20 border-rose-500/30 text-rose-200 cursor-pointer'
                  }`}
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Azzera giri</span>
                </button>
              </div>
            </div>
          </div>

          {/* Predefiniti Salvati (Illimitati) */}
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
                        <span className="text-xs font-bold text-cyan-300 tabular-nums shrink-0">
                          {preset.steps.toLocaleString('it-IT')} passi · {lapsForPreset} giri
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
                  placeholder="Nome (es. Giro cortile)"
                  value={newPresetName}
                  onChange={(e) => {
                    setNewPresetName(e.target.value);
                    if (presetError) setPresetError(null);
                  }}
                  className="sm:col-span-6 min-h-[42px] px-3 rounded-xl bg-black/50 border border-white/15 text-white text-xs focus:outline-none focus:border-cyan-400"
                />
                <input
                  type="text"
                  inputMode="numeric"
                  placeholder="Passi (es. 120)"
                  value={newPresetSteps}
                  onChange={(e) => {
                    setNewPresetSteps(e.target.value.replace(/[^\d]/g, ''));
                    if (presetError) setPresetError(null);
                  }}
                  className="sm:col-span-3 min-h-[42px] px-3 rounded-xl bg-black/50 border border-white/15 text-white text-xs tabular-nums focus:outline-none focus:border-cyan-400"
                />
                <button
                  type="submit"
                  className="sm:col-span-3 min-h-[42px] px-3 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-black font-black text-xs flex items-center justify-center gap-1 transition-colors cursor-pointer"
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
