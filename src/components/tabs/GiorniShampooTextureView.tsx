import React, { useState, useRef } from 'react';
import {
  ArrowLeft,
  Sparkles,
  Calendar,
  Droplets,
  Dumbbell,
  ShieldCheck,
  Zap,
  Info,
  Sun,
  Moon,
  AlertTriangle,
  Bed,
  CheckCircle2,
  Wind,
  RefreshCw,
  HeartPulse
} from 'lucide-react';
import { scrollToTop, scrollToElement } from '../../utils/scrollHelper';

interface GiorniShampooTextureViewProps {
  onBack: () => void;
  initialTab?: string;
}

interface RoutineDay {
  day: string;
  badge: string;
  badgeColor: string;
  morning: string;
  evening: string;
  nightNote: string;
  isNightWarning?: boolean;
  isShampooMorning?: boolean;
  isShampooEvening?: boolean;
}

const WEEK_DAYS: RoutineDay[] = [
  {
    day: 'Domenica',
    badge: 'SHAMPOO MATTINA',
    badgeColor: 'border-cyan-500/40 bg-cyan-500/15 text-cyan-300',
    morning: 'SHAMPOO (Head & Shoulders)',
    evening: 'Relax / Uscita',
    nightNote: 'Dormi con la cute pulita.',
    isShampooMorning: true
  },
  {
    day: 'Lunedì',
    badge: 'Texture + Palestra',
    badgeColor: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
    morning: 'Texture (Polverina / Styling)',
    evening: 'Palestra ➔ Doccia SERA solo corpo (senza bagnare i capelli)',
    nightNote: 'Attenzione: Dormi con il sudore/prodotto del lunedì sul cuscino.',
    isNightWarning: true
  },
  {
    day: 'Martedì',
    badge: 'SHAMPOO MATTINA',
    badgeColor: 'border-cyan-500/40 bg-cyan-500/15 text-cyan-300',
    morning: 'SHAMPOO MATTINA',
    evening: 'Giornata standard',
    nightNote: 'Dormi con la cute pulita.',
    isShampooMorning: true
  },
  {
    day: 'Mercoledì',
    badge: 'Texture + Palestra',
    badgeColor: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
    morning: 'Texture (Polverina / Styling)',
    evening: 'Palestra ➔ Doccia SERA normale/solo corpo',
    nightNote: 'Attenzione: Dormi con il sudore/prodotto del mercoledì sul cuscino.',
    isNightWarning: true
  },
  {
    day: 'Giovedì',
    badge: 'SHAMPOO MATTINA + Balsamo',
    badgeColor: 'border-cyan-500/40 bg-cyan-500/15 text-cyan-300',
    morning: 'SHAMPOO MATTINA (+ Balsamo Mousse Pantene)',
    evening: 'Giornata standard',
    nightNote: 'Dormi con la cute pulita e idratata.',
    isShampooMorning: true
  },
  {
    day: 'Venerdì',
    badge: 'Texture + SHAMPOO SERA',
    badgeColor: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300',
    morning: 'Texture (Polverina / Styling)',
    evening: 'Palestra ➔ SHAMPOO SERA',
    nightNote: 'Ottimo: Pulisci via palestra e polverina prima di dormire (asciuga al 100%).',
    isShampooEvening: true
  },
  {
    day: 'Sabato',
    badge: 'Texture Weekend',
    badgeColor: 'border-purple-500/40 bg-purple-500/15 text-purple-300',
    morning: 'Texture (Restyling rapido)',
    evening: 'Uscita / Relax',
    nightNote: 'Dormi con la cute leggera.'
  },
  {
    day: 'Domenica',
    badge: 'Ricomincia il Ciclo',
    badgeColor: 'border-cyan-500/40 bg-cyan-500/15 text-cyan-300',
    morning: 'SHAMPOO MATTINA',
    evening: '(Ricomincia il ciclo continuo)',
    nightNote: 'Dormi con la cute pulita.',
    isShampooMorning: true
  }
];

export const GiorniShampooTextureView: React.FC<GiorniShampooTextureViewProps> = ({ onBack, initialTab }) => {
  type ShampooTab = 'tutte' | 'tabella' | 'notti' | 'polverina' | 'refresh' | 'giorni_reset';
  const [activeTab, setActiveTab] = useState<ShampooTab>((initialTab as ShampooTab) || 'tutte');
  const [selectedDayIndex, setSelectedDayIndex] = useState<number | null>(null);
  const noteContentRef = useRef<HTMLDivElement>(null);

  const handleSelectTab = (tab: ShampooTab) => {
    setActiveTab(tab);
    if (tab !== 'tutte') {
      scrollToElement(noteContentRef.current, 68);
    }
  };

  // Scroll all'apertura (o al tab specifico se aperto dalla ricerca)
  React.useEffect(() => {
    if (initialTab && initialTab !== 'tutte') {
      setActiveTab(initialTab as ShampooTab);
      setTimeout(() => scrollToElement(noteContentRef.current, 68), 80);
    } else {
      scrollToTop();
    }
  }, [initialTab]);

  return (
    <div className="space-y-5 pb-24 pt-1 animate-in fade-in duration-200">
      {/* Top Navigation */}
      <div className="flex items-center justify-between sticky top-0 z-30 bg-[#0B0F17]/95 backdrop-blur-md py-2 -mx-4 px-4 border-b border-white/10">
        <button
          type="button"
          onClick={onBack}
          className="flex items-center space-x-1.5 py-2 px-3 rounded-2xl bg-white/5 hover:bg-white/10 text-cyan-300 border border-white/10 text-xs font-bold uppercase tracking-wider transition-all active:scale-95 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Tutte le Note</span>
        </button>
        <span className="text-[11px] font-bold text-cyan-300 bg-cyan-500/10 px-3 py-1 rounded-xl border border-cyan-500/20 flex items-center gap-1.5">
          <Droplets className="w-3.5 h-3.5 text-cyan-400" />
          Capelli, Scuola & Palestra
        </span>
      </div>

      {/* Hero Header Card */}
      <div className="p-5 sm:p-6 rounded-3xl glass-card border border-cyan-500/30 relative overflow-hidden space-y-3 bg-gradient-to-br from-cyan-950/40 via-black/85 to-blue-950/30 shadow-[0_0_30px_rgba(6,182,212,0.15)]">
        <div className="flex items-center space-x-2">
          <span className="px-2.5 py-0.5 rounded-full bg-cyan-500/20 text-cyan-300 text-[10px] font-black uppercase tracking-widest border border-cyan-500/30 flex items-center gap-1">
            <Sparkles className="w-3 h-3 text-cyan-400" />
            ★ Note Scritte Da Me
          </span>
          <span className="text-[10px] text-gray-400 font-semibold">Ciclo Continuo</span>
        </div>

        <h1 className="text-xl sm:text-2xl font-black text-white leading-tight uppercase tracking-tight flex items-center gap-2">
          <span>Giorni di shampoo e giorni texture</span>
        </h1>

        <p className="text-xs text-gray-300 leading-relaxed font-medium">
          Tabella organizzata con i lavaggi distribuiti tra mattina e sera per stare sempre a posto con i capelli, la scuola e la palestra, inclusa la gestione delle notti critiche per il cuscino e la guida all'uso ottimale della polverina texturizzante.
        </p>

        {/* Tab Filters */}
        <div className="pt-2 flex flex-wrap items-center gap-2 border-t border-white/10">
          <button
            type="button"
            onClick={() => handleSelectTab('tutte')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              activeTab === 'tutte'
                ? 'bg-cyan-500 text-black shadow-md shadow-cyan-500/30 font-extrabold'
                : 'bg-white/5 text-gray-400 hover:text-white border border-white/5'
            }`}
          >
            Tutta la Guida
          </button>
          <button
            type="button"
            onClick={() => handleSelectTab('tabella')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'tabella'
                ? 'bg-cyan-500 text-black shadow-md shadow-cyan-500/30 font-extrabold'
                : 'bg-white/5 text-gray-400 hover:text-white border border-white/5'
            }`}
          >
            <Calendar className="w-3.5 h-3.5" />
            1. Tabella Settimanale
          </button>
          <button
            type="button"
            onClick={() => handleSelectTab('notti')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'notti'
                ? 'bg-amber-500 text-black shadow-md shadow-amber-500/30 font-extrabold'
                : 'bg-white/5 text-gray-400 hover:text-white border border-white/5'
            }`}
          >
            <Bed className="w-3.5 h-3.5" />
            2. Notti Critiche & Cuscino
          </button>
          <button
            type="button"
            onClick={() => handleSelectTab('polverina')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'polverina'
                ? 'bg-purple-500 text-white shadow-md shadow-purple-500/30 font-extrabold'
                : 'bg-white/5 text-gray-400 hover:text-white border border-white/5'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            3. Guida Polverina
          </button>
          <button
            type="button"
            onClick={() => handleSelectTab('refresh')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'refresh'
                ? 'bg-emerald-400 text-black shadow-md shadow-emerald-400/30 font-extrabold'
                : 'bg-white/5 text-gray-400 hover:text-white border border-white/5'
            }`}
          >
            <RefreshCw className="w-3.5 h-3.5" />
            4. Refresh & Scienza
          </button>
          <button
            type="button"
            onClick={() => handleSelectTab('giorni_reset')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'giorni_reset'
                ? 'bg-sky-400 text-black shadow-md shadow-sky-400/30 font-extrabold'
                : 'bg-sky-500/15 text-sky-300 hover:text-white border border-sky-500/35'
            }`}
          >
            <Wind className="w-3.5 h-3.5" />
            5. Giorni di Reset
          </button>
        </div>
      </div>

      <div ref={noteContentRef} className="scroll-mt-16" />

      {/* ============================================================= */}
      {/* SEZIONE 1: TABELLA ROUTINE SETTIMANALE (CICLO CONTINUO)        */}
      {/* ============================================================= */}
      {(activeTab === 'tutte' || activeTab === 'tabella') && (
        <div className="space-y-4 animate-in fade-in duration-200">
          <div className="flex items-center justify-between pl-1 border-b border-white/10 pb-2">
            <div className="flex items-center space-x-2">
              <span className="p-1.5 rounded-xl bg-cyan-500/20 text-cyan-300 border border-cyan-500/30">
                <Calendar className="w-4 h-4" />
              </span>
              <div>
                <span className="text-[10px] font-black uppercase tracking-wider text-cyan-400">
                  Ciclo Continuo
                </span>
                <h2 className="text-base sm:text-lg font-black text-white">
                  Tabella Routine Settimanale
                </h2>
              </div>
            </div>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-lg bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
              Mattina & Sera
            </span>
          </div>

          <p className="text-xs text-gray-300 leading-relaxed font-medium pl-1">
            Ecco la tabella organizzata esattamente secondo i tuoi passaggi, con i lavaggi distribuiti tra mattina e sera per farti stare sempre a posto con i capelli e la scuola:
          </p>

          {/* TABELLA DESKTOP / CARD MOBILE */}
          <div className="overflow-hidden rounded-3xl border border-cyan-500/30 bg-black/80 shadow-[0_0_20px_rgba(6,182,212,0.1)]">
            {/* Header Tabella Desktop */}
            <div className="hidden sm:grid grid-cols-12 gap-3 p-3.5 bg-cyan-950/50 border-b border-white/10 text-[11px] font-black uppercase tracking-wider text-cyan-300">
              <div className="col-span-2">Giorno</div>
              <div className="col-span-3 flex items-center gap-1.5">
                <Sun className="w-3.5 h-3.5 text-amber-400" />
                Mattina (Scuola)
              </div>
              <div className="col-span-4 flex items-center gap-1.5">
                <Moon className="w-3.5 h-3.5 text-indigo-400" />
                Pomeriggio / Sera
              </div>
              <div className="col-span-3 flex items-center gap-1.5">
                <Bed className="w-3.5 h-3.5 text-rose-400" />
                Note Notte (Cuscino & Cute)
              </div>
            </div>

            {/* Righe Settimanali */}
            <div className="divide-y divide-white/5">
              {WEEK_DAYS.map((item, index) => {
                const isSelected = selectedDayIndex === index;

                return (
                  <div
                    key={`${item.day}-${index}`}
                    onClick={() => setSelectedDayIndex(isSelected ? null : index)}
                    className={`p-3.5 sm:p-4 transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-cyan-950/30'
                        : item.isNightWarning
                        ? 'hover:bg-amber-500/5'
                        : item.isShampooEvening
                        ? 'hover:bg-emerald-500/5'
                        : item.isShampooMorning
                        ? 'hover:bg-cyan-500/5'
                        : 'hover:bg-white/5'
                    }`}
                  >
                    {/* Visualizzazione Responsive */}
                    <div className="space-y-2.5 sm:space-y-0 sm:grid sm:grid-cols-12 sm:gap-3 sm:items-center">
                      {/* Colonna Giorno */}
                      <div className="sm:col-span-2 flex items-center justify-between sm:block">
                        <div className="flex items-center space-x-2">
                          <span className={`w-2.5 h-2.5 rounded-full ${
                            item.isNightWarning
                              ? 'bg-amber-400 ring-2 ring-amber-400/40'
                              : item.isShampooEvening
                              ? 'bg-emerald-400 ring-2 ring-emerald-400/40'
                              : item.isShampooMorning
                              ? 'bg-cyan-400 ring-2 ring-cyan-400/40'
                              : 'bg-purple-400'
                          }`} />
                          <span className="font-extrabold text-sm text-white tracking-tight">
                            {item.day}
                          </span>
                        </div>
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md border sm:mt-1 inline-block ${item.badgeColor}`}>
                          {item.badge}
                        </span>
                      </div>

                      {/* Colonna Mattina (Scuola) */}
                      <div className="sm:col-span-3 p-2.5 sm:p-0 rounded-2xl bg-white/[0.02] sm:bg-transparent border border-white/5 sm:border-0 space-y-1">
                        <div className="flex items-center gap-1.5 text-[10px] font-bold text-amber-300 uppercase tracking-wider sm:hidden">
                          <Sun className="w-3 h-3 text-amber-400" /> Mattina (Scuola)
                        </div>
                        <p className={`text-xs font-bold ${item.isShampooMorning ? 'text-cyan-300' : 'text-gray-100'}`}>
                          {item.morning}
                        </p>
                      </div>

                      {/* Colonna Pomeriggio / Sera */}
                      <div className="sm:col-span-4 p-2.5 sm:p-0 rounded-2xl bg-white/[0.02] sm:bg-transparent border border-white/5 sm:border-0 space-y-1">
                        <div className="flex items-center gap-1.5 text-[10px] font-bold text-indigo-300 uppercase tracking-wider sm:hidden">
                          <Moon className="w-3 h-3 text-indigo-400" /> Pomeriggio / Sera
                        </div>
                        <p className={`text-xs font-semibold ${item.isShampooEvening ? 'text-emerald-300 font-bold' : 'text-gray-200'}`}>
                          {item.evening}
                        </p>
                      </div>

                      {/* Colonna Note Notte */}
                      <div className="sm:col-span-3 p-2.5 sm:p-0 rounded-2xl bg-white/[0.02] sm:bg-transparent border border-white/5 sm:border-0 space-y-1">
                        <div className="flex items-center gap-1.5 text-[10px] font-bold text-rose-300 uppercase tracking-wider sm:hidden">
                          <Bed className="w-3 h-3 text-rose-400" /> Note Notte
                        </div>
                        <p className={`text-[11px] leading-relaxed font-medium ${
                          item.isNightWarning
                            ? 'text-amber-200 font-semibold'
                            : item.isShampooEvening
                            ? 'text-emerald-200/90'
                            : 'text-gray-300'
                        }`}>
                          {item.nightNote}
                        </p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ============================================================= */}
      {/* SEZIONE 2: CONSIGLIO PRATICO PER LE NOTTI CRITICHE            */}
      {/* ============================================================= */}
      {(activeTab === 'tutte' || activeTab === 'notti') && (
        <div className="space-y-4 animate-in fade-in duration-200">
          <div className="flex items-center justify-between pl-1 border-b border-white/10 pb-2">
            <div className="flex items-center space-x-2">
              <span className="p-1.5 rounded-xl bg-amber-500/20 text-amber-300 border border-amber-500/30">
                <Bed className="w-4 h-4 text-amber-400" />
              </span>
              <div>
                <span className="text-[10px] font-black uppercase tracking-wider text-amber-400">
                  Lunedì & Mercoledì Notte
                </span>
                <h2 className="text-base sm:text-lg font-black text-white">
                  Consiglio Pratico per le Notti Critiche
                </h2>
              </div>
            </div>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-lg bg-amber-500/15 text-amber-300 border border-amber-500/30">
              Cuscino & Cute
            </span>
          </div>

          <div className="p-4 sm:p-5 rounded-3xl bg-black/80 border border-amber-500/30 space-y-3.5 shadow-[0_0_20px_rgba(245,158,11,0.1)]">
            <p className="text-xs text-amber-200 leading-relaxed font-medium bg-amber-950/30 p-3.5 rounded-2xl border border-amber-500/30">
              Visto che il <strong>lunedì</strong> e il <strong>mercoledì sera</strong> vai a dormire con i capelli che hanno accumulato la palestra e la polverina della mattina, adotta queste due abitudini fondamentali:
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="p-3.5 rounded-2xl bg-white/[0.02] border border-amber-500/20 space-y-1.5">
                <div className="flex items-center space-x-2">
                  <span className="w-6 h-6 rounded-xl bg-amber-500/20 text-amber-300 flex items-center justify-center font-bold text-xs shrink-0">
                    1
                  </span>
                  <strong className="text-white font-bold text-xs">
                    Gira o cambia la federa del cuscino:
                  </strong>
                </div>
                <p className="text-[11px] leading-relaxed text-gray-300 pl-8">
                  Fallo il <strong className="text-amber-300">martedì mattina</strong>, così quando dormi il martedì sera con i capelli appena lavati non li riappoggi sul sudore e sui residui della notte prima.
                </p>
              </div>

              <div className="p-3.5 rounded-2xl bg-white/[0.02] border border-amber-500/20 space-y-1.5">
                <div className="flex items-center space-x-2">
                  <span className="w-6 h-6 rounded-xl bg-amber-500/20 text-amber-300 flex items-center justify-center font-bold text-xs shrink-0">
                    2
                  </span>
                  <strong className="text-white font-bold text-xs">
                    Pochissima polverina al mattino:
                  </strong>
                </div>
                <p className="text-[11px] leading-relaxed text-gray-300 pl-8">
                  Usa <strong className="text-amber-300">pochissima polverina</strong> il lunedì e il mercoledì mattina: in questo modo la notte la cute "soffre" e suda molto meno durante il sonno.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================= */}
      {/* SEZIONE 3: LA FUNZIONE "MAGICA" DELLA POLVERE TEXTURIZZANTE    */}
      {/* ============================================================= */}
      {(activeTab === 'tutte' || activeTab === 'polverina') && (
        <div className="space-y-4 animate-in fade-in duration-200">
          <div className="flex items-center justify-between pl-1 border-b border-white/10 pb-2">
            <div className="flex items-center space-x-2">
              <span className="p-1.5 rounded-xl bg-purple-500/20 text-purple-300 border border-purple-500/30">
                <Sparkles className="w-4 h-4 text-purple-400" />
              </span>
              <div>
                <span className="text-[10px] font-black uppercase tracking-wider text-purple-400">
                  Come Funziona
                </span>
                <h2 className="text-base sm:text-lg font-black text-white">
                  La Funzione "Magica" della Polvere Texturizzante
                </h2>
              </div>
            </div>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-lg bg-purple-500/15 text-purple-300 border border-purple-500/30">
              Spugna Microscopica
            </span>
          </div>

          <div className="p-4 sm:p-5 rounded-3xl bg-black/80 border border-purple-500/30 space-y-4 shadow-[0_0_20px_rgba(168,85,247,0.1)]">
            <p className="text-xs text-purple-200 leading-relaxed font-semibold bg-purple-950/30 p-3.5 rounded-2xl border border-purple-500/30">
              Hai colto esattamente la funzione "magica" della polvere texturizzante (volumizzante): è formulata principalmente a base di micro-particelle opacizzanti (spesso silice sferica o amido) che funzionano come una <strong className="text-white">vera e propria spugna microscopica</strong>.
            </p>

            <div className="space-y-2.5 text-xs text-gray-300">
              <strong className="text-white block font-bold text-xs">
                Cosa succede quando la metti a secco sui capelli:
              </strong>

              <div className="space-y-2">
                <div className="p-3 rounded-2xl bg-white/[0.02] border border-white/5 space-y-1">
                  <div className="flex items-center space-x-2 text-cyan-300 font-bold">
                    <CheckCircle2 className="w-4 h-4 shrink-0 text-cyan-400" />
                    <span>Assorbe l'unto e il sudore residuo</span>
                  </div>
                  <p className="text-[11px] leading-relaxed text-gray-300 pl-6">
                    Cattura l'eccesso di sebo e l'umidità della notte, opacizzando il capello e togliendo quell'effetto lucido/pesante da "capello da lavare".
                  </p>
                </div>

                <div className="p-3 rounded-2xl bg-white/[0.02] border border-white/5 space-y-1">
                  <div className="flex items-center space-x-2 text-purple-300 font-bold">
                    <Zap className="w-4 h-4 shrink-0 text-purple-400" />
                    <span>Dà spinta e volume immediato</span>
                  </div>
                  <p className="text-[11px] leading-relaxed text-gray-300 pl-6">
                    Si deposita tra i singoli steli e crea una micro-frizione. Invece di scivolare e appiattirsi uno sull'altro, i capelli si "agganciano" tra loro, sollevando la radice al centro e sul ciuffo.
                  </p>
                </div>

                <div className="p-3 rounded-2xl bg-white/[0.02] border border-white/5 space-y-1">
                  <div className="flex items-center space-x-2 text-emerald-300 font-bold">
                    <Wind className="w-4 h-4 shrink-0 text-emerald-400" />
                    <span>Mantiene il controllo senza appesantire</span>
                  </div>
                  <p className="text-[11px] leading-relaxed text-gray-300 pl-6">
                    A differenza di gel o cere oleose, non incolla la chioma e ti permette di modellare il ciuffo con le dita anche durante la mattinata a scuola.
                  </p>
                </div>
              </div>
            </div>

            {/* Banner Alleata Lunedì & Mercoledì */}
            <div className="p-3.5 rounded-2xl bg-gradient-to-r from-purple-950/40 via-cyan-950/30 to-black/70 border border-purple-400/30 text-xs text-gray-200 leading-relaxed font-medium">
              💡 <strong>Perché è la tua alleata n°1 il lunedì e mercoledì:</strong> ti permette di passare la giornata a scuola con un look pulito, pieno e strutturato, rimandando lo shampoo senza che nessuno noti la differenza, per poi fare il lavaggio profondo la mattina successiva!
            </div>
          </div>

          {/* ============================================================= */}
          {/* SOTTO-SEZIONE: COME FARLA FRUTTARE AL MASSIMO                */}
          {/* ============================================================= */}
          <div className="p-4 sm:p-5 rounded-3xl bg-black/80 border border-cyan-500/30 space-y-4 shadow-[0_0_20px_rgba(6,182,212,0.1)]">
            <div className="flex items-center space-x-2">
              <span className="p-1.5 rounded-xl bg-cyan-500/20 text-cyan-300 border border-cyan-500/30">
                <Info className="w-4 h-4 text-cyan-400" />
              </span>
              <div>
                <span className="text-[10px] font-black uppercase tracking-wider text-cyan-400">
                  Applicazione Perfetta
                </span>
                <h3 className="text-sm sm:text-base font-black text-white">
                  Sembra che Scompaia tra le Mani? Ecco il Segreto
                </h3>
              </div>
            </div>

            <p className="text-xs text-gray-300 leading-relaxed font-medium">
              È una sensazione normalissima: quando sfregi la polverina tra le mani sembra che "scompaia", ma in realtà si è distribuita in una <strong>pellicola microscopica sulle palme e sulle dita</strong>. Non è sparita nel nulla, è solo pronta all'uso! Il calore e l'umidità naturale della pelle la fanno aderire subito ai palmi.
            </p>

            <div className="space-y-2.5">
              <strong className="text-white block font-bold text-xs uppercase tracking-wider text-cyan-300">
                Come farla fruttare al massimo (Senza sprecarla):
              </strong>

              <div className="space-y-2 text-xs">
                <div className="p-3 rounded-2xl bg-white/[0.02] border border-white/5 space-y-1">
                  <div className="flex items-center space-x-2 text-white font-bold">
                    <span className="w-5 h-5 rounded-lg bg-cyan-500/20 text-cyan-300 flex items-center justify-center text-[11px] shrink-0 font-black">
                      1
                    </span>
                    <span>Non strofinare troppo le mani tra loro</span>
                  </div>
                  <p className="text-[11px] leading-relaxed text-gray-300 pl-7">
                    Quando la versi sul palmo, dai solo un paio di colpi leggeri con l'altro palmo per allargarla, senza sfregare forte. Non devi "farla assorbire" dalle mani, ma solo distribuirla prima di infilare le dita tra i capelli.
                  </p>
                </div>

                <div className="p-3 rounded-2xl bg-white/[0.02] border border-white/5 space-y-1">
                  <div className="flex items-center space-x-2 text-white font-bold">
                    <span className="w-5 h-5 rounded-lg bg-cyan-500/20 text-cyan-300 flex items-center justify-center text-[11px] shrink-0 font-black">
                      2
                    </span>
                    <span>Usa le mani come un rastrello</span>
                  </div>
                  <p className="text-[11px] leading-relaxed text-gray-300 pl-7">
                    Appena l'hai sulle dita, infila subito le mani dentro i capelli andando ad agganciare le radici, non rimanere solo sulle punte. Deve essere il capello ad "assorbire" la polvere dalle tue dita.
                  </p>
                </div>

                <div className="p-3 rounded-2xl bg-white/[0.02] border border-white/5 space-y-1">
                  <div className="flex items-center space-x-2 text-white font-bold">
                    <span className="w-5 h-5 rounded-lg bg-cyan-500/20 text-cyan-300 flex items-center justify-center text-[11px] shrink-0 font-black">
                      3
                    </span>
                    <span>Mani ben asciutte (Fondamentale!)</span>
                  </div>
                  <p className="text-[11px] leading-relaxed text-gray-300 pl-7">
                    Assicurati che prima di mettere la polverina le mani siano completamente asciutte. Se hai le mani anche solo leggermente umide dopo esserti lavato il viso o le mani, la polvere si impacca e si scioglie sulla pelle prima ancora di toccare i capelli.
                  </p>
                </div>
              </div>

              {/* Risultato finale */}
              <div className="p-3.5 rounded-2xl bg-emerald-950/30 border border-emerald-500/30 text-xs text-emerald-200 leading-relaxed font-medium mt-2">
                ✨ <strong>Risultato:</strong> Facendo così, anche se ti sembra che sulle mani non ci sia più niente, appena entri nella chioma sentirai subito i capelli che prendono aderenza, volume e texture solida!
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================= */}
      {/* SEZIONE 4: NOTA CONSIDERAZIONI FINALI - REFRESH & SCIENZA     */}
      {/* ============================================================= */}
      {(activeTab === 'tutte' || activeTab === 'refresh') && (
        <div className="space-y-4 animate-in fade-in duration-200">
          <div className="flex items-center justify-between pl-1 border-b border-white/10 pb-2">
            <div className="flex items-center space-x-2">
              <span className="p-1.5 rounded-xl bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                <RefreshCw className="w-4 h-4" />
              </span>
              <div>
                <span className="text-[10px] font-black uppercase tracking-wider text-emerald-400">
                  Parte 4 • Nuova Nota Strategica
                </span>
                <h2 className="text-base sm:text-lg font-black text-white">
                  📌 Nota Considerazioni Finali - Refresh Mattutino e Scienza del Capello
                </h2>
              </div>
            </div>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-lg bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
              Reset Scientifico
            </span>
          </div>

          <div className="p-4 sm:p-5 rounded-3xl bg-black/70 border border-emerald-500/30 space-y-4 shadow-[0_0_20px_rgba(16,185,129,0.15)]">
            {/* Cosa succede durante la notte */}
            <div className="p-4 rounded-2xl bg-gradient-to-r from-amber-950/40 via-orange-950/20 to-black/60 border border-amber-500/30 space-y-2">
              <div className="flex items-center space-x-2">
                <Moon className="w-4 h-4 text-amber-400" />
                <h3 className="text-xs sm:text-sm font-black text-amber-300 uppercase tracking-wider">
                  Cosa succede durante la notte
                </h3>
              </div>
              <p className="text-xs text-gray-200 leading-relaxed font-medium">
                A causa del sudore, del sebo prodotto dal cuoio capelluto e dello sfregamento sul cuscino, i capelli perdono la piega e i legami strutturali si deformano. La mattina la piega (specialmente il look liscio/graffiato) va inevitabilmente in frantumi.
              </p>
            </div>

            {/* La spiegazione scientifica del Refresh (Senza Shampoo) */}
            <div className="p-4 rounded-2xl bg-gradient-to-br from-emerald-950/40 via-black/80 to-teal-950/30 border-2 border-emerald-400/50 space-y-3 shadow-neon">
              <div className="flex items-center space-x-2">
                <Sparkles className="w-4 h-4 text-emerald-400" />
                <h3 className="text-xs sm:text-sm font-black text-white uppercase tracking-wider">
                  La spiegazione scientifica del Refresh (Senza Shampoo)
                </h3>
              </div>

              <div className="space-y-2.5 text-xs">
                {/* 1. Rottura e reset dei legami a idrogeno */}
                <div className="p-3 rounded-xl bg-black/60 border border-white/10 space-y-1">
                  <div className="flex items-center space-x-2 text-white font-bold">
                    <span className="w-5 h-5 rounded-lg bg-cyan-500/20 text-cyan-300 flex items-center justify-center text-[11px] shrink-0 font-black">
                      1
                    </span>
                    <span className="text-cyan-300">Rottura e reset dei legami a idrogeno:</span>
                  </div>
                  <p className="text-[11px] leading-relaxed text-gray-300 pl-7">
                    Bagnando i capelli, le molecole d'acqua penetrano nella corteccia e rompono temporaneamente i legami a idrogeno della cheratina. Questo cancella la "memoria" della piega storta della notte e rende il capello di nuovo malleabile.
                  </p>
                </div>

                {/* 2. Rispetto del film idrolipidico */}
                <div className="p-3 rounded-xl bg-black/60 border border-white/10 space-y-1">
                  <div className="flex items-center space-x-2 text-white font-bold">
                    <span className="w-5 h-5 rounded-lg bg-emerald-500/20 text-emerald-300 flex items-center justify-center text-[11px] shrink-0 font-black">
                      2
                    </span>
                    <span className="text-emerald-300">Rispetto del film idrolipidico:</span>
                  </div>
                  <p className="text-[11px] leading-relaxed text-gray-300 pl-7">
                    Evitando lo shampoo quotidiano, non si aggredisce la cute e non si elimina completamente il sebo protettivo naturale, evitando l'effetto secco e stopposo.
                  </p>
                </div>

                {/* 3. L'azione del balsamo */}
                <div className="p-3 rounded-xl bg-black/60 border border-white/10 space-y-1">
                  <div className="flex items-center space-x-2 text-white font-bold">
                    <span className="w-5 h-5 rounded-lg bg-purple-500/20 text-purple-300 flex items-center justify-center text-[11px] shrink-0 font-black">
                      3
                    </span>
                    <span className="text-purple-300">L'azione del balsamo:</span>
                  </div>
                  <p className="text-[11px] leading-relaxed text-gray-300 pl-7">
                    Una micro-goccia di balsamo riappiana le cuticole senza appesantire, intrappolando la giusta idratazione e neutralizzando i residui leggeri.
                  </p>
                </div>
              </div>
            </div>

            {/* Riflessione finale */}
            <div className="p-4 rounded-2xl bg-gradient-to-r from-blue-950/40 via-cyan-950/30 to-black/70 border border-cyan-400/40 space-y-2">
              <div className="flex items-center space-x-2">
                <HeartPulse className="w-4 h-4 text-cyan-400" />
                <h3 className="text-xs sm:text-sm font-black text-cyan-300 uppercase tracking-wider">
                  Riflessione Finale
                </h3>
              </div>
              <p className="text-xs text-gray-200 leading-relaxed font-medium">
                Accettare e valorizzare la propria struttura naturale ridurrebbe la necessità di combattere ogni mattina contro la piega che si scompone, ma finché si mantiene uno stile liscio/graffiato, questo metodo di refresh mattutino è indispensabile per resettare i capelli in modo scientifico, pratico e veloce senza rovinarli con lavaggi continui.
              </p>
            </div>

            {/* Piano Semplificato Lun/Mer/Ven Sera + Regola Aria Tiepida Reset Mattutino */}
            <div className="p-4 rounded-2xl bg-black/70 border border-emerald-400/40 space-y-3">
              <div className="flex items-center space-x-2 border-b border-white/10 pb-2">
                <Wind className="w-4 h-4 text-emerald-400 shrink-0" />
                <div>
                  <span className="text-[10px] font-black uppercase tracking-wider text-emerald-400 block">
                    Aggiornamento Pratico • Schema 48h &amp; Temperature
                  </span>
                  <h3 className="text-xs sm:text-sm font-black text-white">
                    Ciclo Lun / Mer / Ven Sera + Regola Temperature Reset Mattutino
                  </h3>
                </div>
              </div>

              <div className="space-y-2 text-[11px] text-gray-200 leading-relaxed">
                <div className="p-3 rounded-xl bg-emerald-950/25 border border-emerald-500/30 space-y-1">
                  <strong className="text-emerald-300 block">
                    Sera (Lunedì / Mercoledì / Venerdì — ogni 48h, post palestra):
                  </strong>
                  <p>
                    Shampoo Head &amp; Shoulders (2–3 min) + balsamo con risciacquo + mani a rastrello in avanti + diffusore. <strong className="text-white">ZERO cera la sera</strong>: dai alla cute 48 ore di respiro tra un lavaggio e l&apos;altro e lasci la federa pulita.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div className="p-3 rounded-xl bg-white/[0.03] border border-white/10 space-y-1">
                    <strong className="text-cyan-300 block">Mattina Mar / Gio / Sab (20 sec):</strong>
                    <p>
                      A secco: scuoti delicatamente alle radici con le dita + micro-punta di cera opaca scaldata bene tra i palmi.
                    </p>
                  </div>
                  <div className="p-3 rounded-xl bg-white/[0.03] border border-white/10 space-y-1">
                    <strong className="text-sky-300 block">Mattina Mer / Ven / Dom (10 sec):</strong>
                    <p>
                      Velo d&apos;acqua sulle mani tamponato con l&apos;asciugamano (oppure solo scuotimento a secco per riattivare la cera del giorno prima) + eventuale 30s di diffusore.
                    </p>
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-amber-950/25 border border-amber-500/30 space-y-1">
                  <strong className="text-amber-300 block">
                    Regola Fisica &amp; Temperature (Aria Tiepida vs Bollente):
                  </strong>
                  <ul className="list-disc pl-4 space-y-1">
                    <li>
                      <strong className="text-white">Mai inzuppare o usare phon senza diffusore:</strong> niente testa sotto il rubinetto o spruzzi eccessivi la mattina.
                    </li>
                    <li>
                      <strong className="text-white">Usa aria TIEPIDA / calore moderato (20–30s):</strong> ammorbidisce e resetta i legami a idrogeno senza gonfiare i capelli né aprire le cuticole (l&apos;aria bollente crea crespo e secca il fusto fine; quella solo fredda da subito non scioglie la piega storta).
                    </li>
                    <li>
                      <strong className="text-white">Chiusura opzionale:</strong> <strong className="tabular-nums">2–3 secondi di aria fredda</strong> a fine asciugatura per fissare la forma.
                    </li>
                    <li>
                      <strong className="text-white">Prossimo passo barbiere:</strong> mostra foto di riferimento, fai scalare/alleggerire solo la massa sopra dove serve e accorcia leggermente i lati.
                    </li>
                  </ul>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================= */}
      {/* SEZIONE 5: GIORNI DI RESET + SCIACQUATA VELOCE (EMERGENZA)   */}
      {/* ============================================================= */}
      {(activeTab === 'tutte' || activeTab === 'giorni_reset') && (
        <div className="space-y-4 animate-in fade-in duration-200">
          <div className="flex items-center justify-between pl-1 border-b border-white/10 pb-2">
            <div className="flex items-center space-x-2">
              <span className="p-1.5 rounded-xl bg-sky-500/20 text-sky-300 border border-sky-500/30">
                <Wind className="w-4 h-4 text-sky-400" />
              </span>
              <div>
                <span className="text-[10px] font-black uppercase tracking-wider text-sky-400">
                  Parte 5 • Guida Generale Mattina
                </span>
                <h2 className="text-base sm:text-lg font-black text-white">
                  Giorni di Reset: Come Riattivarti al Mattino (2 Minuti)
                </h2>
              </div>
            </div>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-lg bg-sky-500/15 text-sky-300 border border-sky-500/30">
              Reset &amp; Emergenza
            </span>
          </div>

          <div className="p-4 sm:p-5 rounded-3xl bg-black/80 border border-sky-500/35 space-y-4 shadow-[0_0_25px_rgba(56,189,248,0.14)] text-xs text-gray-200 leading-relaxed">
            {/* Come riattivarti al mattino (versione generale) */}
            <div className="space-y-2.5">
              <h3 className="text-xs sm:text-sm font-black text-sky-300 uppercase tracking-wider pl-1">
                Come riattivarti al mattino (Micro-Reset standard)
              </h3>

              <div className="space-y-2">
                <div className="p-3.5 rounded-2xl bg-white/[0.03] border border-white/10 space-y-1.5">
                  <div className="flex items-center gap-2">
                    <span className="w-5 h-5 rounded-lg bg-sky-500/20 text-sky-300 flex items-center justify-center text-[11px] font-black shrink-0">
                      1
                    </span>
                    <strong className="text-white">Smuovi a secco le radici (30 secondi):</strong>
                  </div>
                  <ul className="list-disc pl-8 space-y-1 text-[11px] text-gray-300">
                    <li>
                      Infila i polpastrelli sopra e ai lati (anche dietro la corona) e dai qualche scrollata leggera verso l&apos;alto/fuori per staccare le radici dalla piega del sonno.
                    </li>
                  </ul>
                </div>

                <div className="p-3.5 rounded-2xl bg-white/[0.03] border border-white/10 space-y-1.5">
                  <div className="flex items-center gap-2">
                    <span className="w-5 h-5 rounded-lg bg-cyan-500/20 text-cyan-300 flex items-center justify-center text-[11px] font-black shrink-0">
                      2
                    </span>
                    <strong className="text-white">Mani appena umide per sistemare le ciocche (30–40 secondi):</strong>
                  </div>
                  <ul className="list-disc pl-8 space-y-1 text-[11px] text-gray-300">
                    <li>
                      Bagni appena le mani e le scuoti/tamponi quasi a secco (devono essere solo umide, non bagnate).
                    </li>
                    <li>
                      Passale a rastrello portando leggermente in avanti e sistemando le ciocche davanti così non restano chiuse o schiacciate in un punto solo.
                    </li>
                  </ul>
                </div>

                <div className="p-3.5 rounded-2xl bg-white/[0.03] border border-white/10 space-y-1.5">
                  <div className="flex items-center gap-2">
                    <span className="w-5 h-5 rounded-lg bg-emerald-500/20 text-emerald-300 flex items-center justify-center text-[11px] font-black shrink-0">
                      3
                    </span>
                    <strong className="text-white">Colpo leggero di diffusore (30–60 secondi, opzionale ma utile):</strong>
                  </div>
                  <ul className="list-disc pl-8 space-y-1 text-[11px] text-gray-300">
                    <li>
                      Se vedi che restano ancora schiacciate o troppo basse, dai qualche secondo di diffusore appoggiato leggero con piccoli movimenti circolari sopra/lati e più distante/equilibrato davanti, fermandoti subito appena l&apos;umidità del ritocco è andata via.
                    </li>
                  </ul>
                </div>

                <div className="p-3.5 rounded-2xl bg-white/[0.03] border border-white/10 space-y-1.5">
                  <div className="flex items-center gap-2">
                    <span className="w-5 h-5 rounded-lg bg-amber-500/20 text-amber-300 flex items-center justify-center text-[11px] font-black shrink-0">
                      4
                    </span>
                    <strong className="text-white">Cera (regola generale in base al giorno prima):</strong>
                  </div>
                  <ul className="list-disc pl-8 space-y-1 text-[11px] text-gray-300">
                    <li>
                      <strong className="text-amber-200">Se il giorno prima NON hai messo cera</strong> (e vuoi più tenuta o volume extra): è il momento giusto per mettere una micro-punta di cera ben scaldata tra i palmi, passata leggera sulle ciocche per tenerle ordinate e dare quel filo di volume in più senza appesantire.
                    </li>
                    <li>
                      <strong className="text-gray-200">Se invece il giorno prima hai già messo cera:</strong> non aggiungerne altra; usa solo le mani appena umide (ed eventuale tocco leggero di diffusore tiepido) per riattivare senza sporcare o appesantire.
                    </li>
                  </ul>
                </div>
              </div>
            </div>

            {/* Cosa NON fare al mattino */}
            <div className="p-4 rounded-2xl bg-rose-950/30 border border-rose-500/40 space-y-2">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                <h3 className="text-xs sm:text-sm font-black text-rose-300 uppercase tracking-wider">
                  Cosa NON fare al mattino (nei giorni normali)
                </h3>
              </div>
              <ul className="list-disc pl-5 space-y-1.5 text-[11px] text-gray-200">
                <li>
                  Non bagnare i capelli sotto il rubinetto o con lo spruzzino pesante come abitudine fissa: ripartiresti con i legami idrogeno da zero e rischieresti di far gonfiare o scombinare la frangia (tieni la sciacquata rapida solo per i rari casi di emergenza spiegati sotto).
                </li>
                <li>
                  Non usare il phon senza diffusore: ti apre le ciocche e fa svolazzare i capellini.
                </li>
              </ul>
            </div>

            {/* Verifica allo specchio & Temperatura */}
            <div className="p-4 rounded-2xl bg-amber-950/25 border border-amber-500/35 space-y-3">
              <p className="text-gray-200">
                Fai prima il passaggio radici a secco + mani appena umide e guarda allo specchio come reagisce: se già così ti piace, fermati lì o chiudi con una micro-punta di cera (se il giorno prima non l&apos;hai messa). Per il reset veloce della mattina usa aria tiepida o fredda — meglio tiepida/moderata, mai bollente.
              </p>

              <div className="space-y-2">
                <strong className="text-amber-300 block uppercase tracking-wider text-[11px]">
                  Ecco perché cambia così tanto in base alla temperatura:
                </strong>
                <ul className="space-y-1.5 list-disc pl-5 text-[11px] text-gray-200">
                  <li>
                    <strong className="text-emerald-300">Aria tiepida / moderata (la scelta migliore per il reset):</strong> scalda appena quel velo d&apos;umidità e i legami idrogeno quel tanto che basta per ridare forma e movimento alle ciocche senza &quot;cuocere&quot; il capello né far esplodere il crespo.
                  </li>
                  <li>
                    <strong className="text-cyan-300">Aria fredda:</strong> ottima alla fine (o se vuoi fissare senza aggiungere altro calore), ma da sola su un capello leggermente umido asciuga più lentamente e modella meno la curva dell&apos;onda.
                  </li>
                  <li>
                    <strong className="text-rose-300">Aria bollente / troppo calda:</strong> da evitare al mattino; disidrata il fusto, alza le squame, aumenta il crespo e fa sparare o arricciare a caso le ciocche davanti.
                  </li>
                </ul>
              </div>

              <div className="p-3 rounded-xl bg-black/60 border border-amber-400/35 text-[11px] text-amber-100">
                <strong className="text-amber-300">Regola pratica:</strong> parti tiepido per 20–30 secondi giusto per ridare corpo e ordine alle ciocche, e se il phon ha il tasto aria fredda, chiudi con 2–3 secondi di aria fresca per fermare la forma.
              </div>
            </div>

            {/* NUOVA SEZIONE UNITA: SCIACQUATA VELOCE AL MATTINO (EMERGENZA FORMA) */}
            <div className="p-4 rounded-2xl bg-gradient-to-br from-cyan-950/45 via-sky-950/30 to-black/80 border-2 border-cyan-400/45 space-y-3.5">
              <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-2">
                <div className="flex items-center gap-2">
                  <Droplets className="w-4 h-4 text-cyan-400 shrink-0" />
                  <h3 className="text-xs sm:text-sm font-black text-cyan-200 uppercase tracking-wider">
                    Sciacquata Veloce al Mattino (Emergenza Forma)
                  </h3>
                </div>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-lg bg-cyan-500/20 text-cyan-200 border border-cyan-400/35 shrink-0">
                  Solo Emergenza
                </span>
              </div>

              <div className="p-3 rounded-xl bg-white/[0.03] border border-white/10 space-y-1.5">
                <strong className="text-[11px] font-black uppercase tracking-wider text-amber-300 block">
                  Quando usarla
                </strong>
                <ul className="list-disc pl-5 space-y-1 text-[11px] text-gray-200">
                  <li>
                    Solo in casi rari/emergenza al mattino (es. dopo lo shampoo della sera prima la forma è completamente sballata o schiacciata in modo irrecuperabile).
                  </li>
                  <li>
                    Da evitare come abitudine fissa, soprattutto se la sera stessa rifai shampoo e doppia asciugatura completa, salvo necessità reale.
                  </li>
                </ul>
              </div>

              <div className="p-3 rounded-xl bg-white/[0.03] border border-white/10 space-y-1.5">
                <strong className="text-[11px] font-black uppercase tracking-wider text-cyan-300 block">
                  Procedura rapida
                </strong>
                <ul className="list-disc pl-5 space-y-1 text-[11px] text-gray-200">
                  <li>
                    <strong className="text-white">Acqua tiepida:</strong> bagna solo quanto serve, senza shampoo e senza balsamo per non appesantire o impastare.
                  </li>
                  <li>
                    <strong className="text-white">Forma:</strong> passa le mani a rastrello portando leggermente in avanti e sistema le ciocche davanti.
                  </li>
                  <li>
                    <strong className="text-white">Diffusore:</strong> asciuga fino al 100% asciutto prima di uscire (e prima di infilare il casco).
                  </li>
                  <li>
                    <strong className="text-white">Cera (opzionale):</strong> solo una micro-punta scaldata tra i palmi se serve un filo di tenuta extra (se il giorno prima non l&apos;hai già messa).
                  </li>
                </ul>
              </div>

              <div className="p-3 rounded-xl bg-white/[0.03] border border-white/10 space-y-1.5">
                <strong className="text-[11px] font-black uppercase tracking-wider text-emerald-300 block">
                  Accortezze su temperatura e diffusore
                </strong>
                <ul className="list-disc pl-5 space-y-1 text-[11px] text-gray-200">
                  <li>
                    <strong className="text-emerald-300">Temperatura tiepida / moderata:</strong> è la più indicata per rimodellare le onde senza cuocere la fibra, aumentare il crespo o far impazzire la forma frontale.
                  </li>
                  <li>
                    <strong className="text-rose-300">Niente aria bollente / troppo alta:</strong> disidrata il fusto, apre le cuticole e fa gonfiare o arricciare a caso le ciocche; se c&apos;è una doppia asciugatura nello stesso giorno, il calore eccessivo pesa ancora di più.
                  </li>
                  <li>
                    <strong className="text-cyan-300">Aria fredda / fresca a fine passata:</strong> ottima per fissare la piega senza aggiungere altro calore (da sola richiede più tempo e modella meno la curva).
                  </li>
                  <li>
                    <strong className="text-white">Movimento e distanza:</strong> micro-movimenti circolari appoggiato leggero sopra e ai lati per dare corpo, più distante ed equilibrato davanti.
                  </li>
                  <li>
                    <strong className="text-amber-200">Stop appena asciutto:</strong> spegni o riduci appena l&apos;umidità è sparita, evitando passate a vuoto che seccano inutilmente.
                  </li>
                </ul>
              </div>
            </div>

            {/* Cosa ti conviene fare davvero il mercoledì mattina */}
            <div className="p-4 rounded-2xl bg-gradient-to-r from-emerald-950/40 via-cyan-950/30 to-black/70 border border-emerald-400/45 space-y-2">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <h3 className="text-xs sm:text-sm font-black text-emerald-300 uppercase tracking-wider">
                  Cosa ti conviene fare davvero il mercoledì mattina
                </h3>
              </div>
              <ul className="list-disc pl-5 space-y-1 text-[11px] text-gray-100">
                <li>
                  <strong>Se reggono decentemente (90% delle volte):</strong> Fai solo il micro-reset rapido (mani appena umide + 20-30 secondi di diffusore tiepido), senza lavarli e senza balsamo. Tanto la sera stessa li lavi.
                </li>
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* Bottom Back Button */}
      <div className="pt-4 text-center">
        <button
          type="button"
          onClick={onBack}
          className="w-full sm:w-auto px-6 py-3 rounded-2xl bg-cyan-500 hover:bg-cyan-400 text-black font-extrabold text-xs transition-all shadow-lg hover:shadow-cyan-500/25 cursor-pointer flex items-center justify-center space-x-2 mx-auto"
        >
          <ArrowLeft className="w-4 h-4 stroke-[3]" />
          <span>Torna a Tutte le Note</span>
        </button>
      </div>
    </div>
  );
};
