import React, { useState, useEffect } from 'react';
import { Download, Share, PlusSquare, X, CheckCircle2, WifiOff, RefreshCw } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import {
  CORE_LOCAL_OFFLINE_ASSETS,
  getOfflineCacheSummary,
  warmOfflineAssets
} from '../utils/offlineCache';

export const PWAInstallButton: React.FC = () => {
  const { isInstalled, isIos, canInstallNatively, promptInstall } = usePWAInstall();
  const isOnline = useOnlineStatus();
  const [showGuideModal, setShowGuideModal] = useState(false);
  const [isCaching, setIsCaching] = useState(false);
  const [cacheProgress, setCacheProgress] = useState<{ done: number; total: number } | null>(null);
  const [cacheSummary, setCacheSummary] = useState<{
    swActive: boolean;
    cachedLocalCount: number;
    cachedRemoteCount: number;
  } | null>(null);

  useEffect(() => {
    if (!showGuideModal) return;
    void getOfflineCacheSummary().then(setCacheSummary);
  }, [showGuideModal]);

  const handleClick = async () => {
    if (canInstallNatively) {
      const result = await promptInstall();
      if (result === 'unavailable') {
        setShowGuideModal(true);
      }
      return;
    }
    setShowGuideModal(true);
  };

  const handleWarmCache = async () => {
    if (isCaching || !isOnline) return;
    setIsCaching(true);
    setCacheProgress({ done: 0, total: CORE_LOCAL_OFFLINE_ASSETS.length });
    try {
      await warmOfflineAssets(CORE_LOCAL_OFFLINE_ASSETS, (done, total) => {
        setCacheProgress({ done, total });
      });
      const updated = await getOfflineCacheSummary();
      setCacheSummary(updated);
    } finally {
      setIsCaching(false);
    }
  };

  if (isInstalled) {
    return null;
  }

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        aria-label="Installa App sul telefono per uso offline"
        title="Installa sul telefono (funziona anche offline)"
        className="relative flex items-center justify-center p-2 rounded-xl bg-[#00FFD1]/10 border border-[#00FFD1]/35 text-[#00FFD1] hover:bg-[#00FFD1]/20 transition-all active:scale-95 cursor-pointer"
      >
        <Download className="w-4 h-4" />
      </button>

      {showGuideModal && (
        <div
          className="fixed inset-0 z-50 bg-black/90 backdrop-blur-md flex items-center justify-center p-4 animate-in zoom-in-95 fade-in duration-200"
          onClick={() => setShowGuideModal(false)}
        >
          <div
            className="w-full max-w-sm glass-card p-5 rounded-3xl border border-[#00FFD1]/40 shadow-2xl relative space-y-4 text-left"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setShowGuideModal(false)}
              aria-label="Chiudi finestra installazione"
              className="absolute top-3 right-3 p-2 rounded-full bg-white/10 text-gray-300 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="flex items-center gap-3 pr-8">
              <div className="w-11 h-11 rounded-2xl bg-[#00FFD1]/15 border border-[#00FFD1]/40 flex items-center justify-center text-[#00FFD1] shrink-0">
                <Download className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-black text-white leading-tight">
                  Installa GlowUp
                </h3>
                <p className="text-[11px] text-gray-300">
                  Apri come app anche senza internet
                </p>
              </div>
            </div>

            {isIos ? (
              <div className="p-3.5 rounded-2xl bg-black/50 border border-white/10 space-y-2.5 text-xs text-gray-200">
                <p className="font-bold text-white">Su iPhone / iPad (Safari):</p>
                <div className="flex items-center gap-2.5">
                  <span className="w-6 h-6 rounded-lg bg-white/10 flex items-center justify-center text-[#00FFD1] shrink-0">
                    <Share className="w-3.5 h-3.5" />
                  </span>
                  <span>1. Tocca il pulsante <strong>Condividi</strong> in basso</span>
                </div>
                <div className="flex items-center gap-2.5">
                  <span className="w-6 h-6 rounded-lg bg-white/10 flex items-center justify-center text-[#00FFD1] shrink-0">
                    <PlusSquare className="w-3.5 h-3.5" />
                  </span>
                  <span>2. Scegli <strong>Aggiungi alla schermata Home</strong></span>
                </div>
              </div>
            ) : (
              <div className="p-3.5 rounded-2xl bg-black/50 border border-white/10 space-y-2 text-xs text-gray-200">
                <p className="font-bold text-white">Su Android / Chrome:</p>
                <p className="text-gray-300 leading-relaxed">
                  Apri il menu del browser (⋮) e tocca <strong>Installa app</strong> oppure{' '}
                  <strong>Aggiungi a schermata Home</strong>.
                </p>
              </div>
            )}

            <div className="p-3.5 rounded-2xl bg-[#00FFD1]/5 border border-[#00FFD1]/25 space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-bold text-[#00FFD1]">
                {isOnline ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                ) : (
                  <WifiOff className="w-4 h-4 text-amber-300 shrink-0" />
                )}
                <span>
                  {isOnline
                    ? 'Modalità offline pronta sul dispositivo'
                    : 'Sei offline: l’app usa i dati locali'}
                </span>
              </div>
              <p className="text-[11px] text-gray-300 leading-relaxed">
                Note, checklist, sonno, routine settimanale, timer e cambio giorno funzionano
                internamente anche in modalità aereo.
              </p>

              {cacheSummary && (
                <div className="flex items-center justify-between text-[10px] text-gray-400 font-mono">
                  <span>Foto locali salvate: {cacheSummary.cachedLocalCount}</span>
                  <span>Foto esterne: {cacheSummary.cachedRemoteCount}</span>
                </div>
              )}

              {isOnline && (
                <button
                  type="button"
                  onClick={handleWarmCache}
                  disabled={isCaching}
                  className="w-full py-2 px-3 rounded-xl bg-[#00FFD1]/15 hover:bg-[#00FFD1]/25 border border-[#00FFD1]/45 text-[#00FFD1] text-xs font-black flex items-center justify-center gap-2 transition-all active:scale-95 disabled:opacity-60 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isCaching ? 'animate-spin' : ''}`} />
                  <span>
                    {isCaching && cacheProgress
                      ? `Salvataggio foto... ${cacheProgress.done}/${cacheProgress.total}`
                      : 'Salva tutte le foto guida offline'}
                  </span>
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => setShowGuideModal(false)}
              className="w-full py-2.5 px-4 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold transition-all cursor-pointer"
            >
              Chiudi
            </button>
          </div>
        </div>
      )}
    </>
  );
};
