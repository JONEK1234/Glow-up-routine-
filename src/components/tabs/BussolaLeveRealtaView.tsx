import React from 'react';
import {
  Compass,
  TrendingUp,
  Sun,
  Moon,
  Sparkles,
  Eye,
  AlertTriangle,
  CheckCircle2,
  ShieldCheck,
  Scissors,
  Dumbbell,
  ChevronRight
} from 'lucide-react';
import { NoteSectionViewId } from '../../utils/notesSearchIndex';

interface BussolaLeveRealtaViewProps {
  onOpenSection: (viewId: NoteSectionViewId, subTabId?: string) => void;
}

export const BussolaLeveRealtaView: React.FC<BussolaLeveRealtaViewProps> = ({
  onOpenSection
}) => {
  return (
    <div className="space-y-4 animate-in fade-in duration-200">
      {/* Hero Card */}
      <div className="p-4 sm:p-5 rounded-3xl glass-card border border-amber-400/45 bg-gradient-to-br from-amber-950/35 via-black/90 to-emerald-950/25 space-y-2.5 shadow-[0_0_25px_rgba(245,158,11,0.12)]">
        <div className="text-[11px] font-bold text-amber-300 flex flex-wrap items-center gap-2">
          <span>Bussola Pratica</span>
          <span aria-hidden="true" className="text-white/30">·</span>
          <span className="text-emerald-300">Leve Reali</span>
          <span aria-hidden="true" className="text-white/30">·</span>
          <span className="text-cyan-300">Occhi &amp; Realtà vs TikTok</span>
        </div>

        <h2 className="text-lg sm:text-xl font-black text-white leading-tight uppercase tracking-tight">
          Leve che Pagano Davvero, Dettagli &amp; Realtà sugli Occhi
        </h2>

        <p className="text-xs text-gray-200 leading-relaxed">
          Quello che porta risultati reali nei mesi senza perdere tempo con illusioni, trucchi estremi o cambi continui di programma.
        </p>
      </div>

      {/* Collegamenti Rapidi alle Guide Specifiche */}
      <div className="p-4 rounded-3xl glass-card border border-white/10 bg-black/75 space-y-2.5">
        <span className="text-[10px] font-black uppercase tracking-wider text-gray-400 block">
          Apri Subito la Sezione Dettagliata Corrispondente
        </span>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
          <button
            type="button"
            onClick={() => onOpenSection('postura_occhi')}
            className="min-h-[44px] p-3 rounded-xl bg-white/5 hover:bg-cyan-500/15 border border-white/10 hover:border-cyan-400/40 text-left flex items-center justify-between transition-all cursor-pointer"
          >
            <span className="font-bold text-cyan-200 flex items-center gap-1.5">
              <Eye className="w-3.5 h-3.5 shrink-0" />
              Postura, Mento, Collo &amp; Occhi
            </span>
            <ChevronRight className="w-4 h-4 text-cyan-300 shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => onOpenSection('shampoo_texture', 'giorni_reset')}
            className="min-h-[44px] p-3 rounded-xl bg-white/5 hover:bg-teal-500/15 border border-white/10 hover:border-teal-400/40 text-left flex items-center justify-between transition-all cursor-pointer"
          >
            <span className="font-bold text-teal-200 flex items-center gap-1.5">
              <Scissors className="w-3.5 h-3.5 shrink-0" />
              Capelli · Shampoo, Reset &amp; Cera
            </span>
            <ChevronRight className="w-4 h-4 text-teal-300 shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => onOpenSection('palestra_grasso')}
            className="min-h-[44px] p-3 rounded-xl bg-white/5 hover:bg-orange-500/15 border border-white/10 hover:border-orange-400/40 text-left flex items-center justify-between transition-all cursor-pointer"
          >
            <span className="font-bold text-orange-200 flex items-center gap-1.5">
              <Dumbbell className="w-3.5 h-3.5 shrink-0" />
              Palestra &amp; Perdita Grasso
            </span>
            <ChevronRight className="w-4 h-4 text-orange-300 shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => onOpenSection('sonno_posizioni')}
            className="min-h-[44px] p-3 rounded-xl bg-white/5 hover:bg-indigo-500/15 border border-white/10 hover:border-indigo-400/40 text-left flex items-center justify-between transition-all cursor-pointer"
          >
            <span className="font-bold text-indigo-200 flex items-center gap-1.5">
              <Moon className="w-3.5 h-3.5 shrink-0" />
              Sonno, Postura Notte &amp; Federe
            </span>
            <ChevronRight className="w-4 h-4 text-indigo-300 shrink-0" />
          </button>
        </div>
      </div>

      {/* 1. LEVE CHE RICHIEDONO TEMPO E RIPAGANO DI PIÙ */}
      <div className="p-4 sm:p-5 rounded-3xl glass-card border border-emerald-500/35 bg-black/80 space-y-3 text-xs text-gray-200 leading-relaxed">
        <div className="flex items-center space-x-2 border-b border-white/10 pb-2">
          <TrendingUp className="w-4 h-4 text-emerald-400 shrink-0" />
          <h3 className="text-sm sm:text-base font-black text-white uppercase tracking-tight">
            1. Leve che Richiedono Tempo e Ripagano di Più
          </h3>
        </div>

        <div className="space-y-2.5 text-[11px]">
          <div className="p-3.5 rounded-2xl bg-emerald-950/25 border border-emerald-500/30 space-y-1">
            <strong className="text-emerald-300 block uppercase tracking-wider">
              Riduzione del grasso corporeo e ricomposizione
            </strong>
            <p className="text-gray-200">
              È il cambiamento estetico più trasversale in assoluto. Riducendo il grasso e allenando i muscoli con costanza, non solo si asciugano viso, collo e addome, ma migliorano anche postura, proporzioni del corpo e percezione reale allo specchio.
            </p>
          </div>

          <div className="p-3.5 rounded-2xl bg-cyan-950/25 border border-cyan-500/30 space-y-1">
            <strong className="text-cyan-300 block uppercase tracking-wider">
              Costruzione muscolare mirata alle proporzioni (spalle, schiena, petto, collo)
            </strong>
            <p className="text-gray-200">
              Allargare leggermente la parte alta (soprattutto deltoidi e dorso) migliora il rapporto spalle/vita e fa sembrare il fisico più armonioso e strutturato. Anche il lavoro graduale e controllato su collo e postura sostiene l&apos;assetto generale.
            </p>
          </div>

          <div className="p-3.5 rounded-2xl bg-amber-950/20 border border-amber-500/30 space-y-2">
            <strong className="text-amber-300 block uppercase tracking-wider">
              Salute della pelle &amp; gestione imperfezioni / segni (richiede mesi)
            </strong>
            <ul className="space-y-1.5 list-disc pl-4 text-gray-200">
              <li>
                <strong className="text-white">Crema solare (SPF) ogni giorno:</strong> i raggi UV scuriscono i segni post-brufolo e accelerano l&apos;invecchiamento della pelle anche in inverno e nelle giornate nuvolose. Sul lungo periodo (1–3 anni) fa una differenza enorme.
              </li>
              <li>
                <strong className="text-white">Costanza semplice (detergente delicato + idratante):</strong> molto più efficace che cambiare dieci prodotti ogni settimana o lavarsi in modo aggressivo.
              </li>
              <li>
                <strong className="text-white">Mani lontane dal viso:</strong> evitare di schiacciare o pizzicare brufoli e punti neri protegge da macchie e segni che altrimenti restano per mesi.
              </li>
            </ul>
          </div>

          <div className="p-3.5 rounded-2xl bg-indigo-950/25 border border-indigo-500/30 space-y-1">
            <strong className="text-indigo-300 block uppercase tracking-wider">
              Sonno profondo e regolare
            </strong>
            <p className="text-gray-200">
              Sostiene rigenerazione della pelle, equilibrio ormonale, meno cortisolo e meno infiammazione sistemica: migliora qualità del viso, sguardo, recupero muscolare e fame molto più di qualunque trucco rapido.
            </p>
          </div>
        </div>
      </div>

      {/* 2. DETTAGLI SPESSO DIMENTICATI CHE FANNO DIFFERENZA NEL TEMPO */}
      <div className="p-4 sm:p-5 rounded-3xl glass-card border border-cyan-500/35 bg-black/80 space-y-3 text-xs text-gray-200 leading-relaxed">
        <div className="flex items-center space-x-2 border-b border-white/10 pb-2">
          <Sparkles className="w-4 h-4 text-cyan-400 shrink-0" />
          <h3 className="text-sm sm:text-base font-black text-white uppercase tracking-tight">
            2. Dettagli Spesso Dimenticati che Fanno Differenza
          </h3>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[11px]">
          <div className="p-3 rounded-2xl bg-white/[0.03] border border-white/10 space-y-1">
            <strong className="text-cyan-300 block">Sopracciglia &amp; cornice del viso</strong>
            <p className="text-gray-300">
              Tenerle pulite al centro e togliere solo i peletti disordinati fuori forma, senza assottigliarle troppo né cambiare la linea naturale.
            </p>
          </div>

          <div className="p-3 rounded-2xl bg-white/[0.03] border border-white/10 space-y-1">
            <strong className="text-teal-300 block">Taglio &amp; capelli equilibrati al viso</strong>
            <p className="text-gray-300">
              Adattare lunghezza, scalatura e gestione dell&apos;umidità alla forma di fronte, zigomi e mandibola invece di forzare tagli sbilanciati.
            </p>
          </div>

          <div className="p-3 rounded-2xl bg-white/[0.03] border border-white/10 space-y-1">
            <strong className="text-emerald-300 block">Igiene orale, denti, gengive e labbra</strong>
            <p className="text-gray-300">
              Denti puliti, alito fresco, gengive curate e labbra idratate (non screpolate) fanno moltissimo dal vivo da vicino.
            </p>
          </div>

          <div className="p-3 rounded-2xl bg-white/[0.03] border border-white/10 space-y-1">
            <strong className="text-amber-300 block">Postura globale quotidiana</strong>
            <p className="text-gray-300">
              Colonna, spalle aperte, collo in asse e testa arretrata (zero testa spinta in avanti): cambia profilo e presenza anche con i vestiti.
            </p>
          </div>
        </div>
      </div>

      {/* 3. COSA EVITARE PER NON PERDERE TEMPO O FARE DANNI */}
      <div className="p-4 sm:p-5 rounded-3xl glass-card border border-rose-500/35 bg-black/80 space-y-3 text-xs text-gray-200 leading-relaxed">
        <div className="flex items-center space-x-2 border-b border-white/10 pb-2">
          <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
          <h3 className="text-sm sm:text-base font-black text-white uppercase tracking-tight">
            3. Cosa Evitare per Non Perdere Tempo o Fare Danni
          </h3>
        </div>

        <ul className="space-y-2 list-disc pl-5 text-[11px] text-gray-200">
          <li>
            <strong className="text-rose-300">Promesse di cambi ossei o oculari in pochi giorni:</strong> tecniche estreme, pressioni forzate o trucchi &quot;miracolosi&quot; non cambiano l&apos;osso e rischiano solo dolori o danni.
          </li>
          <li>
            <strong className="text-amber-300">Cambiare 10 variabili ogni settimana:</strong> meglio una base semplice che riesci a fare anche nei giorni stanchi, piuttosto che la routine perfetta abbandonata dopo 4 giorni.
          </li>
          <li>
            <strong className="text-cyan-300">Giudicarti sotto luci dure dall&apos;alto o selfie ravvicinati:</strong> la focale da vicino distorce i volumi e la luce dall&apos;alto schiaccia tutto. Guarda la tendenza su 2–3 mesi, non la singola giornata.
          </li>
        </ul>
      </div>

      {/* 4. COME USARE QUESTA LISTA SENZA FARTI TRAVOLGERE */}
      <div className="p-4 sm:p-5 rounded-3xl glass-card border border-lime-500/35 bg-gradient-to-br from-lime-950/20 via-black/85 to-black space-y-2.5 text-xs text-gray-200 leading-relaxed">
        <div className="flex items-center space-x-2">
          <CheckCircle2 className="w-4 h-4 text-lime-400 shrink-0" />
          <h3 className="text-sm font-black text-white uppercase tracking-tight">
            4. Come Usare Questa Lista Senza Farti Travolgere
          </h3>
        </div>
        <p className="text-[11px] text-gray-200">
          Scegli <strong className="text-lime-300">1–2 piccole abitudini alla volta</strong> (per esempio SPF ogni mattina + ordine sopracciglia, labbra e postura), mentre alimentazione, 10.000 passi, palestra e sonno lavorano in automatico sotto. Zero fretta, zero ansia.
        </p>
      </div>

      {/* 5. OCCHI & VIDEO TIKTOK VS REALTÀ */}
      <div className="p-4 sm:p-5 rounded-3xl glass-card border-2 border-cyan-400/45 bg-gradient-to-br from-cyan-950/30 via-black/85 to-slate-950/40 space-y-3 text-xs text-gray-200 leading-relaxed">
        <div className="flex items-center space-x-2 border-b border-white/10 pb-2">
          <Eye className="w-4 h-4 text-cyan-400 shrink-0" />
          <div>
            <span className="text-[10px] font-black uppercase tracking-wider text-cyan-400 block">
              Realtà sugli Occhi
            </span>
            <h3 className="text-sm sm:text-base font-black text-white uppercase tracking-tight">
              5. Occhi &amp; Video TikTok vs Realtà (I 5 Trucchi + 3 Abitudini Vere)
            </h3>
          </div>
        </div>

        <p className="text-[11px] text-gray-200">
          La forma ossea dell&apos;orbita oculare non cambia in pochi giorni. Nei video &quot;prima e dopo&quot; virali su TikTok succedono quasi sempre queste <strong>5 cose messe insieme</strong>:
        </p>

        <ol className="space-y-1.5 list-decimal pl-5 text-[11px] text-gray-200">
          <li>
            <strong className="text-white">Lucentezza ottica (vaselina / sieri / oli):</strong> riflettono la luce sotto lampade puntate dando illusione di brillantezza e profondità diversa.
          </li>
          <li>
            <strong className="text-white">Micro-espressioni &amp; angolo camera:</strong> leggero <em>squint</em> (socchiudere appena le palpebre), abbassare volontariamente le sopracciglia o inclinare leggermente il mento verso il basso.
          </li>
          <li>
            <strong className="text-white">Liquidi momentanei:</strong> confronto tra occhio gonfio appena sveglio vs occhio sgonfio ore dopo essersi idratati e mossi.
          </li>
          <li>
            <strong className="text-white">Crescita naturale su 1–2 anni:</strong> in adolescenza cala il grasso morbido infantile sulle guance e matura l&apos;arcata sopraccigliare, cambiando lo sguardo nel tempo.
          </li>
          <li>
            <strong className="text-white">Illuminazione, focale e filtri:</strong> distanza della camera, luce frontale vs dall&apos;alto, nitidezza e filtri automatici.
          </li>
        </ol>

        <div className="p-3.5 rounded-2xl bg-emerald-950/30 border border-emerald-500/35 space-y-2 text-[11px]">
          <strong className="text-emerald-300 flex items-center gap-1.5 uppercase tracking-wider">
            <Sun className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            Le 3 Uniche Abitudini Reali per lo Sguardo
          </strong>
          <ul className="space-y-1 list-disc pl-4 text-gray-200">
            <li>
              <strong className="text-white">1. Sonno regolare e profondo:</strong> toglie occhiaie scure e sguardo spento da stanchezza.
            </li>
            <li>
              <strong className="text-white">2. Crema solare (SPF) + skincare delicata quotidiana:</strong> protegge nel tempo la pelle sottile attorno agli occhi.
            </li>
            <li>
              <strong className="text-white">3. Massaggio linfatico leggero + bottiglia fredda:</strong> da fare <strong className="text-emerald-200">solo</strong> nei giorni in cui ti svegli visibilmente gonfio, per drenare i liquidi senza irritare la pelle.
            </li>
          </ul>
        </div>
      </div>

      {/* Nota finale */}
      <div className="p-3 rounded-2xl bg-white/[0.03] border border-white/10 flex items-center gap-2 text-[11px] text-gray-300">
        <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
        <span>
          <strong className="text-white">Bussola completa:</strong> pace interiore, piano quotidiano e leve che pagano nel tempo nello stesso posto.
        </span>
      </div>
    </div>
  );
};
