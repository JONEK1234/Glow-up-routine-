import React, { useState, useEffect, useMemo } from 'react';
import {
  Flame,
  Calendar,
  Clock,
  Rocket,
  Zap,
  PartyPopper,
  RotateCcw,
  X,
  AlertTriangle,
  Check,
  Edit3,
  Cloud,
  CloudOff,
  RefreshCw,
  LogOut,
  Smartphone
} from 'lucide-react';
import { storageHelper } from '../utils/storage';
import {
  calcDaysElapsedFromIso,
  calcStartIsoFromDaysElapsed,
  notifyAppDataUpdated,
  parseLocalDateFromIso
} from '../utils/fullAppBackup';
import {
  forceSyncNow,
  getSyncStatusSnapshot,
  signInWithGoogleForSync,
  signOutFromSync,
  subscribeSyncStatus,
  SyncStatusSnapshot
} from '../utils/cloudSync';

interface HeaderBarProps {
  streak: number;
  dataRefreshKey?: number;
}

export const HeaderBar: React.FC<HeaderBarProps> = ({ dataRefreshKey = 0 }) => {
  const [startDate, setStartDate] = useState<string | null>(() => storageHelper.getOrdineStartDate());
  const [showStartModal, setShowStartModal] = useState<boolean>(false);
  const [showInfoModal, setShowInfoModal] = useState<boolean>(false);
  const [showResetConfirm, setShowResetConfirm] = useState<boolean>(false);
  const [justReset, setJustReset] = useState<boolean>(false);
  const [manualDayInput, setManualDayInput] = useState<string>('');
  const [manualDateInput, setManualDateInput] = useState<string>('');
  const [manualSavedNotice, setManualSavedNotice] = useState<string | null>(null);
  const [syncState, setSyncState] = useState<SyncStatusSnapshot>(() => getSyncStatusSnapshot());
  const [showSyncModal, setShowSyncModal] = useState<boolean>(false);
  const [isSyncBusy, setIsSyncBusy] = useState<boolean>(false);
  const [syncActionError, setSyncActionError] = useState<string | null>(null);
  const [hideConnectBanner, setHideConnectBanner] = useState<boolean>(false);

  useEffect(() => {
    return subscribeSyncStatus(setSyncState);
  }, []);

  const handleGoogleSyncSignIn = async () => {
    setIsSyncBusy(true);
    setSyncActionError(null);
    const res = await signInWithGoogleForSync();
    setIsSyncBusy(false);
    if (!res.ok && res.error) {
      setSyncActionError(res.error);
    }
  };

  const handleForceSync = async () => {
    setIsSyncBusy(true);
    setSyncActionError(null);
    try {
      await forceSyncNow();
    } catch (e: any) {
      setSyncActionError(e?.message || 'Errore durante la sincronizzazione.');
    } finally {
      setIsSyncBusy(false);
    }
  };

  const handleSignOutSync = async () => {
    setIsSyncBusy(true);
    await signOutFromSync();
    setIsSyncBusy(false);
  };

  // Sync start date on same-tab restores, cross-tab storage changes, and prop refresh keys
  useEffect(() => {
    const syncStartDate = () => {
      setStartDate(storageHelper.getOrdineStartDate());
    };
    syncStartDate();
    window.addEventListener('storage', syncStartDate);
    window.addEventListener('glowup-data-restored', syncStartDate);
    return () => {
      window.removeEventListener('storage', syncStartDate);
      window.removeEventListener('glowup-data-restored', syncStartDate);
    };
  }, [dataRefreshKey]);

  // Today formatted text
  const todayFormatted = useMemo(() => {
    return new Date().toLocaleDateString('it-IT', {
      weekday: 'short',
      day: 'numeric',
      month: 'short'
    });
  }, []);

  const todayFullText = useMemo(() => {
    return new Date().toLocaleDateString('it-IT', {
      day: 'numeric',
      month: 'long',
      year: 'numeric'
    });
  }, []);

  // Calculate elapsed days starting from 1D
  const daysElapsed = useMemo(() => {
    return calcDaysElapsedFromIso(startDate);
  }, [startDate]);

  useEffect(() => {
    if (showInfoModal) {
      setManualDayInput(String(daysElapsed));
      const parsed = parseLocalDateFromIso(startDate);
      if (parsed) {
        const y = parsed.getFullYear();
        const m = String(parsed.getMonth() + 1).padStart(2, '0');
        const d = String(parsed.getDate()).padStart(2, '0');
        setManualDateInput(`${y}-${m}-${d}`);
      } else {
        setManualDateInput(getTodayIso());
      }
      setManualSavedNotice(null);
    }
  }, [showInfoModal, daysElapsed, startDate]);

  const formatStartDateText = (startIso: string | null): string => {
    if (!startIso) return 'Non ancora avviato';
    const dateObj = parseLocalDateFromIso(startIso);
    if (!dateObj) return 'Non ancora avviato';
    return dateObj.toLocaleDateString('it-IT', {
      day: 'numeric',
      month: 'long',
      year: 'numeric'
    });
  };

  function getTodayIso() {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  const handle1DClick = () => {
    if (!startDate) {
      const todayIso = getTodayIso();
      storageHelper.saveOrdineStartDate(todayIso);
      setStartDate(todayIso);
      notifyAppDataUpdated();
    }
    setJustReset(false);
    setShowStartModal(true);
  };

  const handleConfirmReset = () => {
    const todayIso = getTodayIso();
    storageHelper.saveOrdineStartDate(todayIso);
    setStartDate(todayIso);
    setShowResetConfirm(false);
    setShowInfoModal(false);
    setJustReset(true);
    setShowStartModal(true);
    notifyAppDataUpdated();
  };

  const handleApplyManualDay = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedDay = parseInt(manualDayInput, 10);
    if (Number.isNaN(parsedDay) || parsedDay < 1) return;
    const computedStartIso = calcStartIsoFromDaysElapsed(parsedDay);
    storageHelper.saveOrdineStartDate(computedStartIso);
    setStartDate(computedStartIso);
    setManualDateInput(computedStartIso);
    setManualSavedNotice(`Giorno impostato su ${parsedDay}D!`);
    notifyAppDataUpdated();
  };

  const handleApplyManualDate = () => {
    if (!manualDateInput) return;
    storageHelper.saveOrdineStartDate(manualDateInput);
    setStartDate(manualDateInput);
    const updatedDays = calcDaysElapsedFromIso(manualDateInput);
    setManualDayInput(String(updatedDays));
    setManualSavedNotice(`Data salvata! Contatore: ${updatedDays}D`);
    notifyAppDataUpdated();
  };

  return (
    <>
      <header className="sticky top-0 z-30 glass border-b border-white/10 px-4 py-3 max-w-md mx-auto">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-2.5">
            <div className="w-8 h-8 rounded-full bg-[#00FFD1]/10 flex items-center justify-center border border-[#00FFD1]/30 shadow-neon">
              <div className="w-2.5 h-2.5 rounded-full bg-neon animate-pulse" />
            </div>
            <div>
              <h1 className="text-sm font-bold text-white tracking-wide leading-none flex items-center gap-1.5">
                Glow-Up Routine
              </h1>
              <p className="text-[10px] text-[#00FFD1] uppercase tracking-widest font-semibold mt-1">
                {todayFormatted}
              </p>
            </div>
          </div>

          <div className="flex items-center space-x-2">
            {/* 1D / DAY COUNTER BADGE BUTTON */}
            <button
              type="button"
              onClick={handle1DClick}
              className="flex items-center space-x-1.5 px-3 py-1.5 rounded-full bg-black/80 border border-[#00FFD1]/60 text-[#00FFD1] hover:bg-[#00FFD1]/10 text-xs font-black font-mono shadow-neon transition-all active:scale-95 cursor-pointer"
              title="Clicca per iniziare o vedere il progresso 1D"
            >
              <Flame className="w-3.5 h-3.5 text-[#00FFD1] animate-pulse" />
              <span>{daysElapsed}D</span>
            </button>

            {/* CLOUD SYNC STATUS BUTTON */}
            <button
              type="button"
              onClick={() => {
                setSyncActionError(null);
                setShowSyncModal(true);
              }}
              className={`flex items-center gap-1 px-2.5 py-1.5 rounded-xl border text-[11px] font-bold transition-all active:scale-95 cursor-pointer ${
                syncState.status === 'synced'
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                  : syncState.status === 'offline_queued' || syncState.status === 'offline_ready'
                  ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                  : syncState.status === 'syncing'
                  ? 'bg-sky-500/15 border-sky-500/40 text-sky-300'
                  : syncState.status === 'error'
                  ? 'bg-rose-500/15 border-rose-500/40 text-rose-300'
                  : 'bg-cyan-500/15 border-cyan-400/40 text-cyan-200'
              }`}
              title="Stato sincronizzazione tra telefoni"
            >
              {syncState.status === 'offline_queued' || syncState.status === 'offline_ready' ? (
                <CloudOff className="w-3.5 h-3.5 shrink-0" />
              ) : syncState.status === 'syncing' ? (
                <RefreshCw className="w-3.5 h-3.5 shrink-0 animate-spin" />
              ) : (
                <Cloud className="w-3.5 h-3.5 shrink-0" />
              )}
              <span className="inline whitespace-nowrap">
                {syncState.status === 'synced'
                  ? 'Sync'
                  : syncState.status === 'offline_queued'
                  ? syncState.pendingChangesCount > 0
                    ? `Coda (${syncState.pendingChangesCount})`
                    : 'In coda'
                  : syncState.status === 'offline_ready'
                  ? 'Offline'
                  : syncState.status === 'syncing'
                  ? 'Sync...'
                  : 'Collega'}
              </span>
            </button>

            {/* START DATE INFO BUTTON */}
            <button
              type="button"
              onClick={() => setShowInfoModal(true)}
              className="relative flex items-center justify-center p-2 rounded-xl bg-white/5 border border-white/10 text-gray-300 hover:text-[#00FFD1] hover:border-[#00FFD1]/40 transition-all active:scale-95 cursor-pointer"
              title="Visualizza Data di Inizio Percorso"
            >
              <Calendar className="w-4 h-4 text-[#00FFD1]" />
            </button>
          </div>
        </div>

        {/* Slim 1-tap connect banner when not yet connected on this phone */}
        {syncState.status === 'local_only' && !hideConnectBanner && (
          <div className="mt-2.5 p-2 rounded-2xl bg-cyan-950/40 border border-cyan-500/30 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Smartphone className="w-4 h-4 text-cyan-300 shrink-0" />
              <span className="text-[11px] text-cyan-100 font-medium truncate">
                {syncState.pendingChangesCount > 0
                  ? `Hai ${syncState.pendingChangesCount} modifiche offline: collega Google per inviarle all'altro telefono`
                  : 'Collega Google su entrambi i telefoni (salva anche offline)'}
              </span>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={handleGoogleSyncSignIn}
                disabled={isSyncBusy}
                className="px-2.5 py-1 rounded-lg bg-[#00FFD1] text-black font-extrabold text-[11px] cursor-pointer active:scale-95 whitespace-nowrap"
              >
                {isSyncBusy ? 'Attendi...' : 'Sincronizza'}
              </button>
              <button
                type="button"
                onClick={() => setHideConnectBanner(true)}
                aria-label="Nascondi avviso sync"
                className="p-1 text-gray-400 hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </header>

      {/* MODAL 1: 1D CLICK ACTIVATION / PROGRESS ANIMATION */}
      {showStartModal && (
        <div className="fixed inset-0 z-50 bg-black/90 backdrop-blur-md flex items-center justify-center p-4 animate-in zoom-in-95 fade-in duration-200">
          <div className="w-full max-w-sm glass-card p-6 rounded-3xl border-2 border-[#00FFD1] shadow-neon-lg text-center relative overflow-hidden space-y-4">
            <button
              onClick={() => setShowStartModal(false)}
              className="absolute top-3 right-3 p-2 rounded-full bg-white/10 text-gray-300 hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>

            {/* Background Glow */}
            <div className="absolute -top-12 -right-12 w-40 h-40 bg-[#00FFD1]/20 rounded-full blur-3xl pointer-events-none animate-pulse" />

            <div className="relative inline-flex items-center justify-center p-4 rounded-3xl bg-[#00FFD1]/20 border border-[#00FFD1] text-[#00FFD1] shadow-neon animate-bounce">
              <Rocket className="w-10 h-10" />
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-center space-x-1 text-[#00FFD1] text-[10px] font-black uppercase tracking-widest">
                <PartyPopper className="w-3.5 h-3.5" />
                <span>{justReset ? 'Percorso Riavviato da Oggi!' : 'Routine Quotidiana Attiva'}</span>
                <PartyPopper className="w-3.5 h-3.5" />
              </div>
              <h3 className="text-xl font-black text-white uppercase tracking-wide">
                Giorno {daysElapsed}D
              </h3>
            </div>

            <div className="py-3 px-6 rounded-2xl bg-black/80 border border-[#00FFD1]/60 inline-block shadow-neon">
              <span className="text-3xl font-black font-mono text-[#00FFD1] tracking-wider">
                {daysElapsed}D
              </span>
            </div>

            <p className="text-xs text-gray-200 font-medium leading-relaxed">
              {justReset ? (
                <span>Hai riavviato con successo il percorso da oggi (<strong className="text-white">{todayFullText}</strong>). Il contatore è ripartito da <strong className="text-[#00FFD1]">1D</strong>!</span>
              ) : (
                <span>Il tuo percorso è attivo! Oggi è <strong className="text-white">{todayFullText}</strong>. Ogni giorno il contatore avanzerà automaticamente (<strong className="text-[#00FFD1]">1D, 2D, 3D... 365D</strong>).</span>
              )}
            </p>

            <div className="p-3 rounded-2xl bg-white/5 border border-white/10 text-left text-[11px] space-y-1.5">
              <div className="flex justify-between items-center text-gray-300">
                <span>🗓️ Data Inizio:</span>
                <strong className="text-white font-bold">{formatStartDateText(startDate)}</strong>
              </div>
              <div className="flex justify-between items-center text-gray-300">
                <span>⚡ Giorni Trascorsi:</span>
                <strong className="text-[#00FFD1] font-bold">{daysElapsed} {daysElapsed === 1 ? 'Giorno' : 'Giorni'}</strong>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowStartModal(false)}
              className="w-full py-3 px-4 rounded-2xl bg-[#00FFD1] hover:bg-[#00FFD1]/90 text-black font-black text-xs uppercase tracking-wider flex items-center justify-center space-x-2 shadow-neon transition-all active:scale-95 cursor-pointer"
            >
              <Zap className="w-4 h-4" />
              <span>Continua la Routine</span>
            </button>

            {!justReset && (
              <button
                type="button"
                onClick={() => {
                  setShowStartModal(false);
                  setShowResetConfirm(true);
                  setShowInfoModal(true);
                }}
                className="text-[11px] text-gray-400 hover:text-rose-300 transition-colors flex items-center justify-center gap-1 mx-auto pt-1 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Riavvia percorso da oggi</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* MODAL 2: START DATE INFO MODAL (Replaces Console) */}
      {showInfoModal && (
        <div className="fixed inset-0 z-50 bg-black/90 backdrop-blur-md flex items-center justify-center p-4 animate-in zoom-in-95 fade-in duration-200">
          <div className="w-full max-w-sm max-h-[90vh] overflow-y-auto glass-card p-5 rounded-3xl border border-[#00FFD1]/40 shadow-2xl relative space-y-4">
            <button
              onClick={() => setShowInfoModal(false)}
              className="absolute top-3 right-3 p-2 rounded-full bg-white/10 text-gray-300 hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="flex items-center space-x-3 text-left">
              <div className="p-3 rounded-2xl bg-[#00FFD1]/15 text-[#00FFD1] border border-[#00FFD1]/30 shadow-neon">
                <Calendar className="w-6 h-6" />
              </div>
              <div>
                <span className="text-[10px] text-[#00FFD1] font-black uppercase tracking-widest block">
                  Informazioni Percorso
                </span>
                <h3 className="text-base font-black text-white">
                  Giorno di Inizio
                </h3>
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-black/60 border border-white/10 space-y-3 text-left">
              <div className="space-y-1">
                <span className="text-[10px] text-gray-400 uppercase font-bold tracking-wider flex items-center gap-1">
                  <Clock className="w-3 h-3 text-cyan-300" /> Data Inizio Percorso:
                </span>
                <p className="text-base font-black text-[#00FFD1]">
                  {formatStartDateText(startDate)}
                </p>
              </div>

              <div className="space-y-1 pt-2 border-t border-white/10">
                <span className="text-[10px] text-gray-400 uppercase font-bold tracking-wider flex items-center gap-1">
                  <Calendar className="w-3 h-3 text-cyan-400" /> Data Odierna:
                </span>
                <p className="text-sm font-bold text-white">
                  {todayFullText}
                </p>
              </div>

              <div className="space-y-1 pt-2 border-t border-white/10">
                <span className="text-[10px] text-gray-400 uppercase font-bold tracking-wider flex items-center gap-1">
                  <Flame className="w-3 h-3 text-orange-400" /> Stato Progresso:
                </span>
                <p className="text-sm font-extrabold text-[#00FFD1] font-mono">
                  {daysElapsed}D ({daysElapsed} {daysElapsed === 1 ? 'giorno completato' : 'giorni completati'})
                </p>
              </div>
            </div>

            {/* MANUAL ANCHOR EDITOR: IMPOSTA GIORNO (ES. 61D) O DATA INIZIO */}
            <div className="p-3.5 rounded-2xl bg-cyan-950/25 border border-cyan-500/30 space-y-3 text-left">
              <div className="flex items-center gap-1.5 text-[11px] font-black text-cyan-300 uppercase tracking-wider">
                <Edit3 className="w-3.5 h-3.5" />
                <span>Modifica Giorno o Data Inizio</span>
              </div>

              <form onSubmit={handleApplyManualDay} className="space-y-1.5">
                <label className="text-[10px] text-gray-300 font-semibold block">
                  Imposta giorno attuale (es. 61 per 61D):
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={1}
                    max={36500}
                    value={manualDayInput}
                    onChange={(e) => setManualDayInput(e.target.value)}
                    placeholder="Es. 61"
                    className="flex-1 min-w-0 py-2 px-3 rounded-xl bg-black/60 border border-white/15 text-white text-xs font-mono font-bold focus:outline-none focus:border-[#00FFD1]"
                  />
                  <button
                    type="submit"
                    className="py-2 px-3 rounded-xl bg-[#00FFD1] hover:bg-[#00FFD1]/90 text-black font-black text-xs transition-all active:scale-95 cursor-pointer shrink-0 min-h-[38px]"
                  >
                    Imposta
                  </button>
                </div>
              </form>

              <div className="space-y-1.5 pt-2 border-t border-white/10">
                <label className="text-[10px] text-gray-300 font-semibold block">
                  Oppure scegli la data di inizio esatta:
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="date"
                    value={manualDateInput}
                    max={getTodayIso()}
                    onChange={(e) => setManualDateInput(e.target.value)}
                    className="flex-1 min-w-0 py-2 px-2.5 rounded-xl bg-black/60 border border-white/15 text-white text-xs focus:outline-none focus:border-[#00FFD1]"
                  />
                  <button
                    type="button"
                    onClick={handleApplyManualDate}
                    className="py-2 px-3 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-200 border border-cyan-400/40 font-black text-xs transition-all active:scale-95 cursor-pointer shrink-0 min-h-[38px]"
                  >
                    Salva Data
                  </button>
                </div>
              </div>

              {manualSavedNotice && (
                <div className="flex items-center gap-1.5 text-[11px] font-bold text-emerald-300 bg-emerald-950/60 border border-emerald-500/40 rounded-xl px-2.5 py-1.5">
                  <Check className="w-3.5 h-3.5 shrink-0" />
                  <span>{manualSavedNotice}</span>
                </div>
              )}
            </div>

            <div className="space-y-2 pt-1">
              {showResetConfirm ? (
                <div className="p-3.5 rounded-2xl bg-rose-500/15 border border-rose-500/40 text-left space-y-2.5 animate-in fade-in duration-200">
                  <div className="flex items-center space-x-2 text-rose-300 font-bold text-xs">
                    <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                    <span>Confermi di voler riavviare il percorso?</span>
                  </div>
                  <p className="text-[11px] text-gray-200 leading-relaxed font-medium">
                    La data d'inizio verrà impostata su oggi (<strong className="text-white">{todayFullText}</strong>) e il contatore tornerà a <strong className="text-[#00FFD1] font-mono">1D</strong>.
                  </p>
                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={handleConfirmReset}
                      className="flex-1 py-2 px-3 rounded-xl bg-rose-500 hover:bg-rose-600 text-white font-black text-xs transition-all active:scale-95 cursor-pointer shadow-md flex items-center justify-center space-x-1.5"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Sì, Riavvia da Oggi</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowResetConfirm(false)}
                      className="py-2 px-3 rounded-xl bg-white/10 hover:bg-white/20 text-gray-300 text-xs font-semibold transition-all cursor-pointer"
                    >
                      Annulla
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowResetConfirm(true)}
                  className="w-full py-2.5 px-3 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 hover:text-rose-200 border border-rose-500/40 text-xs font-bold transition-all cursor-pointer flex items-center justify-center space-x-1.5 active:scale-95 shadow-sm"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-rose-400" />
                  <span>Riavvia Percorso da Oggi (1D)</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setShowResetConfirm(false);
                  setShowInfoModal(false);
                }}
                className="w-full py-2.5 px-3 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold transition-all cursor-pointer"
              >
                Chiudi
              </button>
            </div>
          </div>
        </div>
      )}
      {/* MODAL 3: MULTI-PHONE CLOUD & OFFLINE SYNC */}
      {showSyncModal && (
        <div className="fixed inset-0 z-50 bg-black/90 backdrop-blur-md flex items-center justify-center p-4 animate-in zoom-in-95 fade-in duration-200">
          <div className="w-full max-w-sm glass-card p-5 rounded-3xl border border-cyan-400/40 shadow-2xl relative space-y-4">
            <button
              type="button"
              onClick={() => setShowSyncModal(false)}
              className="absolute top-3 right-3 p-2 rounded-full bg-white/10 text-gray-300 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="flex items-center gap-3">
              <div
                className={`p-3 rounded-2xl border ${
                  syncState.userUid
                    ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                    : 'bg-cyan-500/15 border-cyan-500/35 text-cyan-300'
                }`}
              >
                {syncState.isOnline ? (
                  <Cloud className="w-6 h-6" />
                ) : (
                  <CloudOff className="w-6 h-6 text-amber-300" />
                )}
              </div>
              <div>
                <span className="text-[10px] text-cyan-300 font-black uppercase tracking-widest block">
                  Cloud & Offline Sync
                </span>
                <h3 className="text-base font-black text-white">
                  Sincronia Tra i Tuoi Telefoni
                </h3>
              </div>
            </div>

            {syncState.userUid ? (
              <div className="space-y-3">
                <div className="p-3.5 rounded-2xl bg-black/50 border border-white/10 space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-gray-400">Account collegato:</span>
                    <span className="font-bold text-white truncate max-w-[190px]">
                      {syncState.userEmail}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-gray-400">Stato attuale:</span>
                    <span
                      className={`font-bold ${
                        syncState.status === 'synced'
                          ? 'text-emerald-300'
                          : syncState.status === 'offline_queued' || syncState.status === 'offline_ready'
                          ? 'text-amber-300'
                          : syncState.status === 'error'
                          ? 'text-rose-300'
                          : 'text-sky-300'
                      }`}
                    >
                      {syncState.status === 'synced'
                        ? 'Sincronizzato su entrambi i telefoni'
                        : syncState.status === 'offline_queued'
                        ? `Offline (${syncState.pendingChangesCount || 1} modifiche in coda)`
                        : syncState.status === 'offline_ready'
                        ? 'Offline (memoria locale pronta)'
                        : syncState.status === 'error'
                        ? 'Errore sync'
                        : 'Sincronizzazione in corso...'}
                    </span>
                  </div>
                  {syncState.lastSyncedAtIso && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-gray-400">Ultimo invio:</span>
                      <span className="text-gray-200 font-mono text-[11px] tabular-nums">
                        {new Date(syncState.lastSyncedAtIso).toLocaleTimeString('it-IT', {
                          hour: '2-digit',
                          minute: '2-digit',
                          second: '2-digit'
                        })}
                      </span>
                    </div>
                  )}
                </div>

                <p className="text-[11px] text-gray-300 leading-relaxed">
                  Accedi con lo stesso account Google sull&apos;altro telefono: ogni spunta su Checklist, Cura, Acqua, Note e Foto si salva anche offline e si aggiorna sull&apos;altro telefono appena torna la rete.
                </p>

                {syncActionError && (
                  <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/35 text-[11px] text-rose-200">
                    {syncActionError}
                  </div>
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleForceSync}
                    disabled={isSyncBusy || !syncState.isOnline}
                    className="flex-1 min-h-[42px] py-2 px-3 rounded-xl bg-[#2563EB] hover:bg-blue-500 disabled:opacity-50 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isSyncBusy ? 'animate-spin' : ''}`} />
                    <span>Sincronizza Ora</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleSignOutSync}
                    disabled={isSyncBusy}
                    className="min-h-[42px] py-2 px-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-gray-300 text-xs font-bold flex items-center justify-center gap-1 cursor-pointer"
                    title="Scollega account"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Esci</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="p-3.5 rounded-2xl bg-black/50 border border-white/10 space-y-2 text-xs text-gray-200 leading-relaxed">
                  <p>
                    1. Premi il tasto qui sotto e accedi con il tuo account Google su questo telefono.
                  </p>
                  <p>
                    2. Apri il sito sull&apos;altro telefono e accedi con lo <strong className="text-white">stesso account Google</strong>.
                  </p>
                  <p className="text-cyan-200">
                    Anche senza internet le spunte si salvano in memoria e si trasmettono appena torni online.
                  </p>
                </div>

                {syncActionError && (
                  <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/35 text-[11px] text-rose-200">
                    {syncActionError}
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleGoogleSyncSignIn}
                  disabled={isSyncBusy}
                  className="w-full min-h-[44px] py-2.5 px-4 rounded-xl bg-[#00FFD1] hover:bg-[#00FFD1]/90 text-black font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer active:scale-95"
                >
                  <Cloud className="w-4 h-4" />
                  <span>{isSyncBusy ? 'Connessione...' : 'Accedi con Google per Sincronizzare'}</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
};



