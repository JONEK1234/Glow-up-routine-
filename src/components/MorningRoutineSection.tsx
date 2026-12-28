import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Droplets,
  ExternalLink,
  FileText,
  Flame,
  Maximize2,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Sun,
  Sunrise,
  Timer,
  Wind,
  X,
  Zap
} from 'lucide-react';
import { playSoftTimerChime } from './WeeklyRoutineOverlay';

interface MorningRoutineSectionProps {
  onBack: () => void;
  onCloseAll: () => void;
}

interface MorningExerciseStep {
  id: string;
  order: number;
  startSec: number;
  endSec: number;
  timeRange: string;
  durationLabel: string;
  title: string;
  isJump?: boolean;
  howTo: string;
  why: string;
  image?: {
    src: string;
    alt: string;
    externalUrl: string;
    caption: string;
  };
}

const PRE_ACTIVATION_STEPS = [
  {
    id: 'light',
    order: 1,
    title: 'Luce forte',
    subtitle: 'Appena apri gli occhi',
    description:
      'Una luce viva (o una lampada/LED caldo-arancio all’inizio, poi luce più chiara) è il segnale più pulito per il cervello per chiudere la coda di melatonina e ridurre l’inerzia del sonno.',
    icon: Sun,
    accent: 'text-amber-300 bg-amber-500/15 border-amber-400/35'
  },
  {
    id: 'breath',
    order: 2,
    title: 'Respiri',
    subtitle: 'Solo seduto o sdraiato',
    description:
      'Fai qualche respiro lento e nasale (inspirazione dal naso, espirazione un po’ più lunga) per stabilizzare pressione e ritmo senza stordirti. Se fai Wim Hof, mai in piedi o durante i salti.',
    icon: Wind,
    accent: 'text-cyan-300 bg-cyan-500/15 border-cyan-400/35'
  },
  {
    id: 'water',
    order: 3,
    title: 'Acqua',
    subtitle: '1 bicchiere',
    description:
      'Reidratati subito con un po’ d’acqua a temperatura ambiente per recuperare lucidità dopo la notte.',
    icon: Droplets,
    accent: 'text-sky-300 bg-sky-500/15 border-sky-400/35'
  },
  {
    id: 'friction',
    order: 4,
    title: 'Frizione rapida',
    subtitle: 'Calore immediato',
    description:
      'Strofina energicamente mani, avambracci, collo e viso (o passa acqua fredda solo su viso/polsi se cerchi lo shock termico) per un feedback sensoriale immediato senza caricare la schiena.',
    icon: Flame,
    accent: 'text-orange-300 bg-orange-500/15 border-orange-400/35'
  },
  {
    id: 'rotations',
    order: 5,
    title: 'Rotazioni e “scrollate” dinamiche',
    subtitle: '30–90 s in piedi',
    description:
      'Oscillazioni morbide delle braccia, circonduzioni delle spalle e marcia vigorosa sul posto con braccia attive: alzano la temperatura più in fretta di quanto sembri e preparano i tendini ai saltelli.',
    icon: RefreshCw,
    accent: 'text-emerald-300 bg-emerald-500/15 border-emerald-400/35'
  }
] as const;

const MORNING_EXERCISES: MorningExerciseStep[] = [
  {
    id: 'squat',
    order: 1,
    startSec: 0,
    endSec: 30,
    timeRange: '0:00 – 0:30',
    durationLabel: '30 s',
    title: 'Squat parziali / air squat ritmati',
    howTo:
      'Piedi poco più larghi delle spalle, scendi solo fino a mezza altezza (senza "sederti" o arrotondare la bassa schiena), risali deciso spingendo dai piedi.',
    why: 'Accende la massa muscolare più grande e fa salire subito temperatura e battito.',
    image: {
      src: '/assets/aistudio/mattina_1.jpg',
      alt: 'Scheda Squat parziali / air squat ritmati (0:00 - 0:30)',
      externalUrl: 'https://ibb.co/nNDvSDCF',
      caption: 'Posizione di partenza e discesa parziale a mezza altezza.'
    }
  },
  {
    id: 'hops_1',
    order: 2,
    startSec: 30,
    endSec: 45,
    timeRange: '0:30 – 0:45',
    durationLabel: '15 s',
    title: 'Saltelli leggeri #1 (micro-blocco)',
    isJump: true,
    howTo:
      'Piccoli rimbalzi sull’avampiede, ginocchia morbide, zero altezza e zero atterraggi sui talloni.',
    why: 'Dà il primo "colpo" elastico e sveglia il sistema nervoso senza allungare troppo l’impatto.'
  },
  {
    id: 'march_circles',
    order: 3,
    startSec: 45,
    endSec: 75,
    timeRange: '0:45 – 1:15',
    durationLabel: '30 s',
    title: 'Circonduzioni braccia + marcia attiva',
    howTo:
      'Marcia sul posto con braccia a 90° che spingono in sincronia; contemporaneamente fai cerchi ampi e decisi con le braccia (15 s indietro, 15 s avanti), scapole leggermente richiamate.',
    why: 'Distribuisce il sangue verso spalle, dorso e parte alta mantenendo alto il ritmo.',
    image: {
      src: '/assets/aistudio/mattina_2.jpg',
      alt: 'Scheda Marcia a ginocchia alte + circonduzioni braccia (0:45 - 1:15)',
      externalUrl: 'https://ibb.co/4RSvVk3H',
      caption: 'Evoluzione energica: marcia a ginocchia alte e circonduzioni ampie (15 s indietro + 15 s avanti).'
    }
  },
  {
    id: 'hops_2',
    order: 4,
    startSec: 75,
    endSec: 90,
    timeRange: '1:15 – 1:30',
    durationLabel: '15 s',
    title: 'Saltelli leggeri #2 (micro-blocco)',
    isJump: true,
    howTo:
      'Identici al primo blocco, brevi e controllati, mantenendo il core tenuto.',
    why: 'Rifinisce l’attivazione neuromuscolare prima di passare al controllo posturale.'
  },
  {
    id: 'inchworm',
    order: 5,
    startSec: 90,
    endSec: 120,
    timeRange: '1:30 – 2:00',
    durationLabel: '30 s',
    title: '“Inchworm” corto o aperture toraciche in piedi',
    howTo:
      'Piegati leggermente in avanti con ginocchia morbide, cammina con le mani fino a mezza plank (se la schiena regge), poi torna su e apri bene il petto; in alternativa fai rotazioni/aperture del busto in piedi.',
    why: 'Collega parte alta, core e respirazione per farti entrare già "in asse" nella routine di collo, stretching e schiena.',
    image: {
      src: '/assets/aistudio/mattina_3.jpg',
      alt: 'Scheda Inchworm corto o aperture toraciche in piedi (1:30 - 2:00)',
      externalUrl: 'https://ibb.co/Zpb72Hs2',
      caption: 'Inchworm corto fino a mezza plank oppure alternativa in piedi con aperture toraciche.'
    }
  }
];

const GALLERY_IMAGES = MORNING_EXERCISES.filter((ex) => ex.image).map((ex) => ({
  id: ex.id,
  order: ex.order,
  timeRange: ex.timeRange,
  title: ex.title,
  ...ex.image!
}));

const TOTAL_SECONDS = 120;

function formatMmSs(totalSec: number): string {
  const clamped = Math.max(0, Math.floor(totalSec));
  const m = Math.floor(clamped / 60);
  const s = clamped % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export const MorningRoutineSection: React.FC<MorningRoutineSectionProps> = ({
  onBack,
  onCloseAll
}) => {
  const [checkedPre, setCheckedPre] = useState<Record<string, boolean>>({});
  const [isNotesOpen, setIsNotesOpen] = useState(false);
  const [isWimHofOpen, setIsWimHofOpen] = useState(false);
  const [activeNoteTab, setActiveNoteTab] = useState<'note1' | 'note2'>('note1');
  const [zoomedIndex, setZoomedIndex] = useState<number | null>(null);
  const [dragOffsetX, setDragOffsetX] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const touchStartXRef = useRef<number | null>(null);
  const touchStartYRef = useRef<number | null>(null);
  const touchStartTimeRef = useRef<number>(0);

  const openGalleryFor = (exerciseId: string) => {
    const idx = GALLERY_IMAGES.findIndex((item) => item.id === exerciseId);
    if (idx >= 0) {
      setDragOffsetX(0);
      setIsDragging(false);
      setZoomedIndex(idx);
    }
  };

  const closeGallery = () => {
    setZoomedIndex(null);
    setDragOffsetX(0);
    setIsDragging(false);
    touchStartXRef.current = null;
    touchStartYRef.current = null;
  };

  const goPrevImage = () => {
    setZoomedIndex((prev) => (prev === null ? null : Math.max(0, prev - 1)));
  };

  const goNextImage = () => {
    setZoomedIndex((prev) =>
      prev === null ? null : Math.min(GALLERY_IMAGES.length - 1, prev + 1)
    );
  };

  useEffect(() => {
    if (zoomedIndex === null) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeGallery();
      } else if (e.key === 'ArrowLeft') {
        setZoomedIndex((prev) => (prev === null ? null : Math.max(0, prev - 1)));
      } else if (e.key === 'ArrowRight') {
        setZoomedIndex((prev) =>
          prev === null ? null : Math.min(GALLERY_IMAGES.length - 1, prev + 1)
        );
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [zoomedIndex]);

  const handleGalleryTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    const touch = e.touches[0];
    if (!touch) return;
    touchStartXRef.current = touch.clientX;
    touchStartYRef.current = touch.clientY;
    touchStartTimeRef.current = Date.now();
    setIsDragging(true);
    setDragOffsetX(0);
  };

  const handleGalleryTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (touchStartXRef.current === null || touchStartYRef.current === null || zoomedIndex === null) {
      return;
    }
    const touch = e.touches[0];
    if (!touch) return;
    const dx = touch.clientX - touchStartXRef.current;
    const dy = touch.clientY - touchStartYRef.current;
    if (Math.abs(dy) > Math.abs(dx) * 1.4 && Math.abs(dx) < 12) {
      return;
    }
    const atStart = zoomedIndex === 0 && dx > 0;
    const atEnd = zoomedIndex === GALLERY_IMAGES.length - 1 && dx < 0;
    setDragOffsetX(atStart || atEnd ? dx * 0.28 : dx);
  };

  const handleGalleryTouchEnd = () => {
    if (touchStartXRef.current === null || zoomedIndex === null) {
      setIsDragging(false);
      setDragOffsetX(0);
      return;
    }
    const elapsed = Math.max(1, Date.now() - touchStartTimeRef.current);
    const velocity = Math.abs(dragOffsetX) / elapsed;
    const shouldAdvance = Math.abs(dragOffsetX) > 48 || (velocity > 0.35 && Math.abs(dragOffsetX) > 20);

    if (shouldAdvance) {
      if (dragOffsetX < 0 && zoomedIndex < GALLERY_IMAGES.length - 1) {
        setZoomedIndex(zoomedIndex + 1);
      } else if (dragOffsetX > 0 && zoomedIndex > 0) {
        setZoomedIndex(zoomedIndex - 1);
      }
    }

    touchStartXRef.current = null;
    touchStartYRef.current = null;
    setIsDragging(false);
    setDragOffsetX(0);
  };

  // Built-in 2:00 progression timer
  const [elapsedSec, setElapsedSec] = useState(0);
  const [isTimerRunning, setIsTimerRunning] = useState(false);

  useEffect(() => {
    if (!isTimerRunning) return;
    const intervalId = window.setInterval(() => {
      setElapsedSec((prev) => {
        if (prev + 1 >= TOTAL_SECONDS) {
          setIsTimerRunning(false);
          playSoftTimerChime();
          return TOTAL_SECONDS;
        }
        return prev + 1;
      });
    }, 1000);
    return () => window.clearInterval(intervalId);
  }, [isTimerRunning]);

  const activeExercise = useMemo(() => {
    if (elapsedSec === 0 && !isTimerRunning) return null;
    if (elapsedSec >= TOTAL_SECONDS) return null;
    return (
      MORNING_EXERCISES.find((ex) => elapsedSec >= ex.startSec && elapsedSec < ex.endSec) ??
      MORNING_EXERCISES[0]
    );
  }, [elapsedSec, isTimerRunning]);

  const remainingTotalSec = TOTAL_SECONDS - elapsedSec;
  const progressPct = Math.min(100, Math.round((elapsedSec / TOTAL_SECONDS) * 100));
  const preCompletedCount = PRE_ACTIVATION_STEPS.filter((s) => checkedPre[s.id]).length;

  const togglePreStep = (id: string) => {
    setCheckedPre((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleToggleTimer = () => {
    if (elapsedSec >= TOTAL_SECONDS) {
      setElapsedSec(0);
      setIsTimerRunning(true);
      return;
    }
    setIsTimerRunning((r) => !r);
  };

  const handleResetTimer = () => {
    setIsTimerRunning(false);
    setElapsedSec(0);
  };

  const jumpToExercise = (startSec: number) => {
    setElapsedSec(startSec);
    setIsTimerRunning(true);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex justify-center animate-in fade-in duration-150">
      <div className="w-full max-w-md h-full bg-[#0B0F17] border-x border-white/10 flex flex-col overflow-hidden shadow-2xl">
        {/* Top Bar */}
        <div className="px-3.5 pt-3.5 pb-3 border-b border-white/10 bg-[#0B0F17]/95 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={onBack}
              aria-label="Torna a Routine"
              className="w-10 h-10 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 flex items-center justify-center text-gray-200 hover:text-white active:scale-95 transition-all cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[10px] font-bold text-amber-300 uppercase tracking-wider">
                <Sunrise className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">Appena Sveglio</span>
              </div>
              <h2 className="text-base font-extrabold text-white tracking-tight truncate">
                Mattina
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Top-right clickable box for the 2 Info Notes */}
            <button
              type="button"
              onClick={() => setIsNotesOpen(true)}
              aria-label="Apri le 2 note informative"
              className="h-10 px-2.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/40 text-amber-200 flex items-center gap-1.5 active:scale-95 transition-all cursor-pointer"
            >
              <FileText className="w-4 h-4 shrink-0" />
              <span className="text-[11px] font-extrabold leading-none">2 Note</span>
            </button>

            <button
              type="button"
              onClick={onCloseAll}
              aria-label="Chiudi Routine"
              className="w-10 h-10 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 flex items-center justify-center text-gray-300 hover:text-white active:scale-95 transition-all cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 py-4 space-y-5 pb-28">
          {/* 0. PRE-ATTIVAZIONE & ACCENSIONE MATTUTINA (TESTO UNICO) */}
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-amber-300 block">
                  Fase 0 · Appena sveglio
                </span>
                <h3 className="text-sm font-black text-white">
                  Accensione, luce, acqua e respirazione
                </h3>
              </div>
              <span className="text-[11px] font-mono font-bold text-[#00FFD1] bg-[#00FFD1]/10 border border-[#00FFD1]/30 rounded-lg px-2 py-1 shrink-0">
                {preCompletedCount}/{PRE_ACTIVATION_STEPS.length}
              </span>
            </div>

            {/* 1. Cosa fare per luce, acqua, calore ed energia */}
            <div className="space-y-2">
              <div className="text-[10px] font-bold uppercase tracking-wider text-amber-300 px-0.5">
                1. Luce, respiri, acqua, calore ed energia (30–90 s)
              </div>
              {PRE_ACTIVATION_STEPS.map((step) => {
                const Icon = step.icon;
                const isDone = Boolean(checkedPre[step.id]);
                return (
                  <button
                    key={step.id}
                    type="button"
                    onClick={() => togglePreStep(step.id)}
                    className={`w-full text-left p-3 rounded-2xl border transition-all cursor-pointer active:scale-[0.99] flex items-start gap-3 ${
                      isDone
                        ? 'bg-emerald-500/10 border-emerald-400/40'
                        : 'bg-white/[0.04] border-white/10 hover:bg-white/[0.07]'
                    }`}
                  >
                    <div
                      className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 mt-0.5 ${
                        isDone
                          ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300'
                          : step.accent
                      }`}
                    >
                      {isDone ? <Check className="w-4 h-4" /> : <Icon className="w-4 h-4" />}
                    </div>
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`text-xs font-extrabold ${
                            isDone ? 'text-emerald-200 line-through' : 'text-white'
                          }`}
                        >
                          {step.order}. {step.title}
                        </span>
                        <span className="text-[10px] font-semibold text-gray-400 shrink-0">
                          {step.subtitle}
                        </span>
                      </div>
                      <p className="text-[11px] text-gray-300 leading-relaxed">
                        {step.description}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* 2. Ordine consigliato prima di collo, stretching e schiena */}
            <div className="p-3.5 rounded-2xl bg-cyan-950/25 border border-cyan-400/30 space-y-2">
              <div className="text-[10px] font-bold uppercase tracking-wider text-cyan-300">
                2. Ordine consigliato prima di collo, stretching e schiena
              </div>
              <div className="space-y-1.5 text-[11px] text-gray-200 leading-relaxed">
                <div className="flex items-start gap-2">
                  <span className="font-mono font-black text-amber-300 shrink-0">0.</span>
                  <span>
                    <strong className="text-white">A letto / seduto (1–2 min):</strong> luce +
                    eventuale respirazione (se fai Wim Hof, resta seduto/sdraiato e aspetta qualche
                    secondo prima di alzarti).
                  </span>
                </div>
                <div className="flex items-start gap-2">
                  <span className="font-mono font-black text-[#00FFD1] shrink-0">1.</span>
                  <span>
                    <strong className="text-white">In piedi (1–2 min):</strong> acqua + frizione +
                    marcia/oscillazioni + sequenza da 2:00 (pochi saltelli leggeri solo se la
                    schiena è ok).
                  </span>
                </div>
                <div className="flex items-start gap-2">
                  <span className="font-mono font-black text-sky-300 shrink-0">2.</span>
                  <span>
                    <strong className="text-white">Subito dopo:</strong> postura collo, stretching e
                    schiena (così i tessuti sono già più caldi e reattivi).
                  </span>
                </div>
              </div>
            </div>

            {/* Compact Expandable Safety Box: Wim Hof & saltelli (right before exercises) */}
            <div className="rounded-2xl bg-rose-500/10 border border-rose-400/35 overflow-hidden">
              <button
                type="button"
                onClick={() => setIsWimHofOpen((open) => !open)}
                aria-expanded={isWimHofOpen}
                className="w-full px-3 py-2.5 flex items-center justify-between gap-2 text-left cursor-pointer hover:bg-rose-500/10 transition-colors"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <ShieldAlert className="w-4 h-4 text-rose-300 shrink-0" />
                  <span className="text-[11px] font-black text-rose-200 truncate">
                    Cautela Wim Hof &amp; saltelli · tocca per aprire
                  </span>
                </div>
                <ChevronDown
                  className={`w-4 h-4 text-rose-300 shrink-0 transition-transform duration-200 ${
                    isWimHofOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {isWimHofOpen && (
                <div className="px-3.5 pb-3.5 pt-2 border-t border-rose-400/20 space-y-2.5 text-[11px] text-rose-100/90 leading-relaxed">
                  <p className="text-gray-200">
                    Spezzare l’inerzia e il freddo del mattino con un paio di minuti di “accensione”
                    ha senso, ma non mescolare saltelli e respirazione Wim Hof nello stesso momento —
                    tieni le due fasi separate seguendo questo ordine unico.
                  </p>
                  <div className="space-y-1.5">
                    <h4 className="font-black text-rose-200">
                      1. Respirazione Wim Hof: sì con cautela, NO in piedi o durante i salti
                    </h4>
                    <ul className="space-y-1.5 list-disc pl-4">
                      <li>
                        <strong className="text-white">Perché non insieme ai salti:</strong> i cicli
                        di iperventilazione controllata seguiti da ritenzione abbassano la CO₂ e
                        possono dare capogiri, formicolii o calo temporaneo di pressione/coscienza.
                        Farli mentre salti (o appena prima di metterti in piedi) aumenta il rischio
                        di sbandare o cadere.
                      </li>
                      <li>
                        <strong className="text-white">
                          Come usarla in sicurezza (se vuoi farla):
                        </strong>{' '}
                        sempre seduto o sdraiato (mai in acqua, mai in piedi, mai durante
                        l’esercizio), prima di alzarti del tutto. Se ti dà testa leggera o fastidio,
                        meglio una respirazione lenta e nasale (inspirazione dal naso, espirazione
                        un po’ più lunga) che alza comunque l’allerta senza “stordirti”.
                      </li>
                    </ul>
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* 1. SEQUENZA ATTIVAZIONE MATTUTINA (2:00 TOTALI) */}
          <section className="space-y-3 pt-1 border-t border-white/10">
            <div className="pt-2 flex items-center justify-between gap-2">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#00FFD1] block">
                  Fase 1 · In progressione
                </span>
                <h3 className="text-sm font-black text-white">
                  Sequenza attivazione mattutina (2:00 totali)
                </h3>
              </div>
            </div>

            {/* Compact Live 2:00 Timer */}
            <div className="p-3 rounded-2xl bg-gradient-to-br from-cyan-950/40 via-slate-900/90 to-emerald-950/25 border border-[#00FFD1]/35 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#00FFD1] flex items-center gap-1.5">
                    <Timer className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">
                      {elapsedSec >= TOTAL_SECONDS
                        ? 'Sequenza completata'
                        : activeExercise
                        ? `Passo ${activeExercise.order}/5 · ${activeExercise.timeRange}`
                        : 'Timer guidato 2:00'}
                    </span>
                  </div>
                  <p className="text-xs font-extrabold text-white truncate mt-0.5">
                    {elapsedSec >= TOTAL_SECONDS
                      ? 'Pronto per postura, collo e stretching'
                      : activeExercise
                      ? activeExercise.title
                      : 'Premi Avvia per seguire la progressione'}
                  </p>
                </div>
                <span className="font-mono tabular-nums text-2xl font-black text-[#00FFD1] shrink-0">
                  {formatMmSs(remainingTotalSec)}
                </span>
              </div>

              <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-[#00FFD1] to-emerald-400 transition-all duration-300"
                  style={{ width: `${progressPct}%` }}
                />
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleToggleTimer}
                  className="flex-1 min-h-[38px] rounded-xl bg-[#00FFD1] hover:bg-[#33ffda] text-black font-black text-xs flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 transition-all"
                >
                  {isTimerRunning ? (
                    <>
                      <Pause className="w-3.5 h-3.5" />
                      <span>Pausa</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-3.5 h-3.5" />
                      <span>{elapsedSec > 0 && elapsedSec < TOTAL_SECONDS ? 'Riprendi' : elapsedSec >= TOTAL_SECONDS ? 'Ricomincia' : 'Avvia 2:00'}</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleResetTimer}
                  aria-label="Reset timer mattina"
                  className="min-h-[38px] px-3 rounded-xl bg-white/10 hover:bg-white/15 text-gray-200 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 transition-all"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset</span>
                </button>
              </div>
            </div>

            {/* Exercise Cards in Exact Progression */}
            <div className="space-y-3">
              {MORNING_EXERCISES.map((ex) => {
                const isActive = activeExercise?.id === ex.id;
                const isPassed = elapsedSec >= ex.endSec;
                return (
                  <article
                    key={ex.id}
                    className={`rounded-2xl border p-3.5 space-y-2.5 transition-all ${
                      isActive
                        ? 'bg-[#00FFD1]/10 border-[#00FFD1]/60 shadow-lg shadow-[#00FFD1]/10'
                        : isPassed
                        ? 'bg-emerald-500/5 border-emerald-400/25'
                        : 'bg-white/[0.04] border-white/10'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span
                            className={`text-[10px] font-mono font-black px-2 py-0.5 rounded-md border ${
                              isActive
                                ? 'bg-[#00FFD1] text-black border-[#00FFD1]'
                                : isPassed
                                ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/35'
                                : 'bg-white/10 text-cyan-200 border-white/15'
                            }`}
                          >
                            {ex.order}. {ex.timeRange}
                          </span>
                          <span className="text-[10px] font-bold text-gray-400">
                            {ex.durationLabel}
                          </span>
                          {ex.isJump && (
                            <span className="text-[10px] font-bold text-amber-300 flex items-center gap-0.5">
                              <Zap className="w-3 h-3" />
                              Micro-blocco
                            </span>
                          )}
                        </div>
                        <h4 className="text-sm font-black text-white mt-1 leading-snug">
                          {ex.title}
                        </h4>
                      </div>

                      <button
                        type="button"
                        onClick={() => jumpToExercise(ex.startSec)}
                        aria-label={`Avvia da ${ex.title}`}
                        className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border transition-all cursor-pointer active:scale-95 ${
                          isPassed
                            ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-300'
                            : 'bg-white/5 hover:bg-white/15 border-white/10 text-[#00FFD1]'
                        }`}
                      >
                        {isPassed ? (
                          <CheckCircle2 className="w-4 h-4" />
                        ) : (
                          <Play className="w-3.5 h-3.5 ml-0.5" />
                        )}
                      </button>
                    </div>

                    <div className="space-y-1.5 text-[11px] leading-relaxed">
                      <p className="text-gray-200">
                        <strong className="text-white">Come farli:</strong> {ex.howTo}
                      </p>
                      <p className="text-cyan-100/90">
                        <strong className="text-[#00FFD1]">Perché:</strong> {ex.why}
                      </p>
                    </div>

                    {ex.image && (
                      <div className="space-y-1.5 pt-0.5">
                        <button
                          type="button"
                          onClick={() => openGalleryFor(ex.id)}
                          className="relative w-full rounded-xl overflow-hidden border border-white/15 bg-black/40 group cursor-pointer block"
                        >
                          <img
                            src={ex.image.src}
                            alt={ex.image.alt}
                            className="w-full h-auto object-cover"
                            loading="lazy"
                          />
                          <span className="absolute bottom-2 right-2 px-2 py-1 rounded-lg bg-black/75 border border-white/20 text-[10px] font-bold text-white flex items-center gap-1">
                            <Maximize2 className="w-3 h-3" />
                            Ingrandisci
                          </span>
                        </button>
                        <div className="flex items-center justify-between gap-2 px-0.5">
                          <span className="text-[10px] text-gray-400 leading-snug">
                            {ex.image.caption}
                          </span>
                          <a
                            href={ex.image.externalUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[10px] font-bold text-cyan-300 hover:text-[#00FFD1] flex items-center gap-1 shrink-0"
                          >
                            Foto <ExternalLink className="w-2.5 h-2.5" />
                          </a>
                        </div>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>

            {/* Regola rapida */}
            <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-400/35 flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <span className="text-[11px] font-black text-amber-200 block">
                  Regola rapida
                </span>
                <p className="text-[11px] text-amber-100/90 leading-relaxed">
                  Se la mattina ti svegli con la bassa schiena rigida o che pizzica, salta i due
                  blocchi di saltelli e sostituiscili con marcia veloce sul posto finché non senti
                  la schiena libera.
                </p>
              </div>
            </div>
          </section>
        </div>
      </div>

      {/* Modal: 2 Note Informative (opened from top-right box) */}
      {isNotesOpen && (
        <div className="fixed inset-0 z-[60] bg-black/85 backdrop-blur-md flex justify-center animate-in fade-in duration-150">
          <div className="w-full max-w-md h-full bg-[#0B0F17] border-x border-white/10 flex flex-col overflow-hidden">
            <div className="px-4 pt-3.5 pb-3 border-b border-white/10 flex items-center justify-between gap-2 shrink-0">
              <div className="min-w-0">
                <span className="text-[10px] font-bold uppercase tracking-wider text-amber-300 block">
                  Mattina · Approfondimenti
                </span>
                <h3 className="text-base font-extrabold text-white truncate">
                  Note Informative (2)
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsNotesOpen(false)}
                aria-label="Chiudi note"
                className="w-10 h-10 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 flex items-center justify-center text-gray-300 hover:text-white cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="px-4 py-2.5 border-b border-white/10 grid grid-cols-2 gap-2 shrink-0 bg-black/30">
              <button
                type="button"
                onClick={() => setActiveNoteTab('note1')}
                className={`min-h-[40px] px-2.5 rounded-xl text-[11px] font-extrabold transition-all cursor-pointer ${
                  activeNoteTab === 'note1'
                    ? 'bg-amber-400 text-black shadow-md'
                    : 'bg-white/5 text-gray-300 hover:bg-white/10'
                }`}
              >
                1. Stretching &amp; Postura
              </button>
              <button
                type="button"
                onClick={() => setActiveNoteTab('note2')}
                className={`min-h-[40px] px-2.5 rounded-xl text-[11px] font-extrabold transition-all cursor-pointer ${
                  activeNoteTab === 'note2'
                    ? 'bg-amber-400 text-black shadow-md'
                    : 'bg-white/5 text-gray-300 hover:bg-white/10'
                }`}
              >
                2. Calisthenics
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 py-4 space-y-3.5 pb-16 text-xs text-gray-200 leading-relaxed">
              {activeNoteTab === 'note1' ? (
                <>
                  <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-400/30">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-amber-300 block mb-1">
                      Blocco informazioni
                    </span>
                    <p className="text-white font-semibold">
                      Sì, aiutano tantissimo, ma a patto di non metterli nello stesso calderone:
                      stretching e esercizi di postura fanno cose diverse e si completano.
                    </p>
                  </div>

                  <div className="p-3.5 rounded-2xl bg-white/[0.04] border border-white/10 space-y-1.5">
                    <h4 className="text-xs font-black text-sky-300">
                      Cosa fa davvero lo stretching
                    </h4>
                    <ul className="space-y-1.5 list-disc pl-4 text-gray-200">
                      <li>
                        <strong className="text-white">Riduce la tensione percepita:</strong>{' '}
                        abbassa la sensazione di “tiraggio” su zone che si accorciano o si
                        irrigidicono (es. pettorali, flessori dell’anca, catena posteriore).
                      </li>
                      <li>
                        <strong className="text-white">Aumenta la tolleranza al range:</strong> ti
                        fa stare più comodo in posizioni ampie, soprattutto se lo fai con respiri
                        lenti e controllati.
                      </li>
                      <li>
                        <strong className="text-white">Limite:</strong> da solo non tiene in piedi
                        la postura per ore. Se allunghi un muscolo ma non alleni chi deve
                        stabilizzare, dopo un po’ il corpo torna dov’era.
                      </li>
                    </ul>
                  </div>

                  <div className="p-3.5 rounded-2xl bg-white/[0.04] border border-white/10 space-y-1.5">
                    <h4 className="text-xs font-black text-[#00FFD1]">
                      Cosa fanno davvero gli esercizi di postura
                    </h4>
                    <ul className="space-y-1.5 list-disc pl-4 text-gray-200">
                      <li>
                        <strong className="text-white">
                          Allenano controllo e resistenza (non “massa” da bodybuilder):
                        </strong>{' '}
                        attivano stabilizzatori profondi, scapolari, glutei, addome profondo e
                        muscolatura cervicale.
                      </li>
                      <li>
                        <strong className="text-white">Migliorano l’allineamento sotto fatica:</strong>{' '}
                        ti aiutano a non “collassare” quando stai seduto, studi o guidi.
                      </li>
                      <li>
                        <strong className="text-white">Costruiscono l’abitudine motoria:</strong> è
                        quello che dà risultati stabili nel tempo, molto più del solo allungamento
                        passivo.
                      </li>
                    </ul>
                  </div>

                  <div className="p-3.5 rounded-2xl bg-white/[0.04] border border-white/10 space-y-1.5">
                    <h4 className="text-xs font-black text-amber-300">
                      Dove sta il vero trucco (soprattutto al mattino)
                    </h4>
                    <ul className="space-y-1.5 list-disc pl-4 text-gray-200">
                      <li>
                        <strong className="text-white">
                          Postura prima, o almeno insieme a mobilità attiva:
                        </strong>{' '}
                        se hai già fatto i 2 minuti di risveglio, entri subito nel controllo senza
                        compensi.
                      </li>
                      <li>
                        <strong className="text-white">Stretching leggero, non “a strappo”:</strong>{' '}
                        appena sveglio i dischi e i tessuti sono più carichi/rigidi; meglio
                        posizioni comode e progressive che forzare a fine corsa.
                      </li>
                      <li>
                        <strong className="text-white">Dosaggio:</strong> bastano pochi minuti
                        mirati sui tuoi punti deboli (petto/spalle, bacino/anche, collo/schiena) —
                        non serve una sessione infinita.
                      </li>
                    </ul>
                  </div>

                  <div className="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-400/30">
                    <p className="text-emerald-100 font-semibold">
                      <strong className="text-emerald-300">In sintesi:</strong> lo stretching ti
                      “sblocca” la sensazione, la postura ti “tiene” la forma. Insieme, dopo quei 2
                      minuti, hanno un senso enorme.
                    </p>
                  </div>
                </>
              ) : (
                <>
                  <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-400/30 space-y-1">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-amber-300 block">
                      Blocco informazioni #2
                    </span>
                    <h4 className="text-sm font-black text-white">
                      Calisthenics: cos’è, cosa allena davvero e come usarlo
                    </h4>
                    <p className="text-gray-200">
                      Il calisthenics (allenamento a corpo libero strutturato) è su un piano
                      diverso rispetto ai 2 minuti di attivazione mattutina o alla postura: non è
                      un “ripasso” di mobilità, ma una disciplina che allena forza, controllo e —
                      con i giusti parametri — anche ipertrofia.
                    </p>
                  </div>

                  <div className="p-3.5 rounded-2xl bg-white/[0.04] border border-white/10 space-y-1.5">
                    <h4 className="text-xs font-black text-[#00FFD1]">
                      Calisthenics vs Palestra
                    </h4>
                    <p className="text-gray-200">
                      Non allena però “più muscolo” della palestra in assoluto e non dà
                      automaticamente “più forza” in senso generale: cambia soprattutto lo stimolo
                      e il modo in cui gestisci la leva e il corpo nello spazio.
                    </p>
                    <ul className="space-y-1.5 list-disc pl-4 text-gray-200">
                      <li>
                        <strong className="text-white">Cosa premia il calisthenics:</strong> forza
                        relativa al peso corporeo, stabilità del core, controllo scapolare e
                        coordinazione multi-articolare.
                      </li>
                      <li>
                        <strong className="text-white">Cosa rende più semplice la palestra:</strong>{' '}
                        progressione lineare del carico, isolamento mirato e ipertrofia costante su
                        tutti i gruppi (soprattutto gambe e tirate pesanti).
                      </li>
                    </ul>
                  </div>

                  <div className="p-3.5 rounded-2xl bg-white/[0.04] border border-white/10 space-y-1.5">
                    <h4 className="text-xs font-black text-sky-300">
                      Come incastrarlo con il mattino e Lun / Mer / Ven palestra
                    </h4>
                    <ul className="space-y-1.5 list-disc pl-4 text-gray-200">
                      <li>
                        Al mattino resta sulla <strong className="text-white">pre-attivazione + 2 min + postura/stretching</strong>: non trasformarlo in una seduta di sfinimento.
                      </li>
                      <li>
                        Se fai già palestra <strong className="text-white">lunedì, mercoledì e venerdì</strong>, usa il calisthenics solo come integrazione leggera o tecnica nei giorni liberi, senza rubare recupero alle sedute principali.
                      </li>
                    </ul>
                  </div>

                  <div className="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-400/30 space-y-1">
                    <h4 className="text-xs font-black text-emerald-300">
                      Versione leggera &amp; regola d’oro
                    </h4>
                    <p className="text-emerald-100/95">
                      Se vuoi inserirlo in casa, tienilo tecnico e controllato (lontano dal
                      cedimento) e privilegia qualità di esecuzione e scapole attive rispetto al
                      volume.
                    </p>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Swipeable Fullscreen Image Gallery Lightbox */}
      {zoomedIndex !== null && GALLERY_IMAGES[zoomedIndex] && (
        <div
          className="fixed inset-0 z-[70] bg-black/95 backdrop-blur-md flex flex-col justify-between p-4 gap-3 animate-in fade-in duration-150 select-none"
          onClick={closeGallery}
        >
          {/* Top Bar */}
          <div
            className="flex items-center justify-between gap-2 max-w-3xl w-full mx-auto pt-1"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-[11px] font-bold text-[#00FFD1]">
                <span className="font-mono tabular-nums px-2 py-0.5 rounded-md bg-white/10 border border-white/15 text-white">
                  {zoomedIndex + 1} / {GALLERY_IMAGES.length}
                </span>
                <span className="font-mono">{GALLERY_IMAGES[zoomedIndex].timeRange}</span>
              </div>
              <p className="text-xs font-extrabold text-white truncate mt-1">
                {GALLERY_IMAGES[zoomedIndex].title}
              </p>
            </div>
            <button
              type="button"
              onClick={closeGallery}
              aria-label="Chiudi immagine"
              className="w-10 h-10 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 flex items-center justify-center text-white cursor-pointer shrink-0 active:scale-95 transition-all"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Swipeable Viewport */}
          <div
            className="relative flex-1 min-h-0 flex items-center justify-center overflow-hidden max-w-4xl w-full mx-auto touch-none"
            onTouchStart={handleGalleryTouchStart}
            onTouchMove={handleGalleryTouchMove}
            onTouchEnd={handleGalleryTouchEnd}
            onTouchCancel={handleGalleryTouchEnd}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className="flex w-full h-full items-center"
              style={{
                transform: `translate3d(calc(-${zoomedIndex * 100}% + ${dragOffsetX}px), 0, 0)`,
                transition: isDragging
                  ? 'none'
                  : 'transform 280ms cubic-bezier(0.22, 1, 0.36, 1)'
              }}
            >
              {GALLERY_IMAGES.map((img) => (
                <div
                  key={img.id}
                  className="w-full h-full shrink-0 flex items-center justify-center px-1"
                >
                  <img
                    src={img.src}
                    alt={img.alt}
                    draggable={false}
                    className="max-w-full max-h-[72vh] object-contain rounded-2xl border border-white/15 bg-black"
                  />
                </div>
              ))}
            </div>

            {zoomedIndex > 0 && (
              <button
                type="button"
                onClick={goPrevImage}
                aria-label="Foto precedente"
                className="hidden sm:flex absolute left-2 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-black/70 hover:bg-black/90 border border-white/20 items-center justify-center text-white cursor-pointer active:scale-95 transition-all"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
            )}

            {zoomedIndex < GALLERY_IMAGES.length - 1 && (
              <button
                type="button"
                onClick={goNextImage}
                aria-label="Foto successiva"
                className="hidden sm:flex absolute right-2 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-black/70 hover:bg-black/90 border border-white/20 items-center justify-center text-white cursor-pointer active:scale-95 transition-all"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            )}
          </div>

          {/* Bottom Controls & Caption */}
          <div
            className="max-w-3xl w-full mx-auto space-y-2.5 pb-1"
            onClick={(e) => e.stopPropagation()}
          >
            <p className="text-[11px] text-gray-300 text-center leading-snug">
              {GALLERY_IMAGES[zoomedIndex].caption}
            </p>

            <div className="flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={goPrevImage}
                disabled={zoomedIndex === 0}
                aria-label="Vai alla foto precedente"
                className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 disabled:opacity-30 disabled:cursor-default border border-white/15 flex items-center justify-center text-white cursor-pointer active:scale-95 transition-all"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>

              <div className="flex items-center gap-2">
                {GALLERY_IMAGES.map((img, idx) => (
                  <button
                    key={img.id}
                    type="button"
                    onClick={() => setZoomedIndex(idx)}
                    aria-label={`Vai a foto ${idx + 1}`}
                    className={`h-2 rounded-full transition-all cursor-pointer ${
                      idx === zoomedIndex
                        ? 'w-6 bg-[#00FFD1]'
                        : 'w-2 bg-white/30 hover:bg-white/50'
                    }`}
                  />
                ))}
              </div>

              <button
                type="button"
                onClick={goNextImage}
                disabled={zoomedIndex === GALLERY_IMAGES.length - 1}
                aria-label="Vai alla foto successiva"
                className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 disabled:opacity-30 disabled:cursor-default border border-white/15 flex items-center justify-center text-white cursor-pointer active:scale-95 transition-all"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <div className="flex justify-center">
              <a
                href={GALLERY_IMAGES[zoomedIndex].externalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-bold text-cyan-200 flex items-center gap-1.5"
              >
                Apri foto originale <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
