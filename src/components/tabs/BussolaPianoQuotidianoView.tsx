import React, { useState } from 'react';
import {
  Compass,
  CheckCircle2,
  Clock,
  Dumbbell,
  Wind,
  Scale,
  ShieldCheck,
  AlertTriangle,
  Brain,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  Target,
  Droplets,
  Maximize2,
  X
} from 'lucide-react';
import { NoteSectionViewId } from '../../utils/notesSearchIndex';

interface BussolaPianoQuotidianoViewProps {
  onOpenSection: (viewId: NoteSectionViewId, subTabId?: string) => void;
}

export const BussolaPianoQuotidianoView: React.FC<BussolaPianoQuotidianoViewProps> = ({
  onOpenSection
}) => {
  const [isIsoGuideOpen, setIsIsoGuideOpen] = useState(false);
  const [isIsoPhotoFullscreen, setIsIsoPhotoFullscreen] = useState(false);
  return (
    <div className="space-y-4 animate-in fade-in duration-200">
      {/* Intro / Bussola Quotidiana */}
      <div className="p-4 sm:p-5 rounded-3xl glass-card border-2 border-cyan-400/55 bg-gradient-to-br from-cyan-950/40 via-black/90 to-emerald-950/30 space-y-2.5 shadow-[0_0_30px_rgba(6,182,212,0.16)]">
        <div className="flex flex-wrap items-center gap-2">
          <span className="px-2.5 py-0.5 rounded-full bg-cyan-400 text-black text-[10px] font-black uppercase tracking-widest flex items-center gap-1">
            <Compass className="w-3 h-3" />
            Guida Unica Quotidiana • Da Rileggere Ogni Giorno
          </span>
        </div>
        <h2 className="text-lg sm:text-xl font-black text-white leading-tight uppercase tracking-tight">
          Il Mio Piano Completo: Cosa Faccio Oggi Per Arrivare al Mio Obiettivo
        </h2>
        <p className="text-xs text-gray-200 leading-relaxed">
          Tutto il tuo percorso messo in fila in un unico posto chiaro: <strong className="text-cyan-300">non devi inventarti altro, non esistono trucchi segreti nascosti</strong>. Segui questo schema con costanza (85–90% batte la perfezione estrema) e lascia lavorare i mesi fino a Giugno.
        </p>
      </div>

      {/* 1. LA BASE QUOTIDIANA AUTOMATICA */}
      <div className="p-4 sm:p-5 rounded-3xl glass-card border border-emerald-500/40 bg-black/80 space-y-3 text-xs text-gray-200 leading-relaxed">
        <div className="flex items-center space-x-2 border-b border-white/10 pb-2">
          <Clock className="w-4 h-4 text-emerald-400 shrink-0" />
          <h3 className="text-sm sm:text-base font-black text-white uppercase tracking-tight">
            1. Cosa Faccio Ogni Giorno (Motore + Parte Inconscia)
          </h3>
        </div>

        {/* Motore reale */}
        <div className="p-3.5 rounded-2xl bg-emerald-950/25 border border-emerald-500/35 space-y-2 text-[11px]">
          <strong className="text-emerald-300 uppercase tracking-wider block">
            A. Il Motore Reale del Cambiamento (Corpo &amp; Grasso Viso)
          </strong>
          <ul className="space-y-1.5 list-disc pl-5 text-gray-200">
            <li>
              <strong className="text-white">Deficit calorico sostenibile:</strong> niente fame nera o tagli estremi che portano ad abbuffarti. Tieni le <strong>proteine alte</strong> (carne come vitello, pesce, whey) per proteggere i muscoli mentre scende il grasso.
            </li>
            <li>
              <strong className="text-white">10.000 passi ogni giorno + Palestra (Lun/Mer/Ven):</strong> i passi bruciano senza stress e alzano il consumo quotidiano; i pesi proteggono la massa magra e costruiscono forma.
            </li>
            <li>
              <strong className="text-white">Sonno, stress &amp; acqua (2,5 L):</strong> dormire bene e stare sereno controllano fame, recupero e ritenzione. Bere regolarmente, massaggio linfatico delicato o freddo rapido/avvolto aiutano solo a sgonfiare i liquidi temporaneamente (non sciolgono il grasso).
            </li>
          </ul>
        </div>

        {/* Parte Inconscia */}
        <div className="p-3.5 rounded-2xl bg-cyan-950/25 border border-cyan-500/35 space-y-2 text-[11px]">
          <strong className="text-cyan-300 uppercase tracking-wider block">
            B. La Parte &quot;Inconscia&quot; Durante la Giornata (Senza Ossessione)
          </strong>
          <ul className="space-y-1.5 list-disc pl-5 text-gray-200">
            <li>
              <strong className="text-white">Lingua al palato &amp; respirazione nasale:</strong> tieni la lingua appoggiata in modo naturale e rilassato al palato, labbra chiuse, mentre studi o cammini (appena scende la riporti su con calma, zero spinta forzata).
            </li>
            <li>
              <strong className="text-white">Check testa &amp; spalle:</strong> ogni volta che cambi stanza, ti alzi o guardi lo schermo, allinea testa e spalle aperte.
            </li>
            <li>
              <strong className="text-white">Masticazione ai pasti sui molari:</strong> mastica con calma e in modo completo usando i <strong>molari di entrambi i lati</strong> (leva meccanica vicina a ATM/massetere, aiuta anche sazietà e digestione). Mai masticare a vuoto o serrare i denti per tensione.
            </li>
          </ul>
        </div>

        {/* Ruota Mattina, Doccia Sera & Giro Federe */}
        <div className="p-3.5 rounded-2xl bg-amber-950/20 border border-amber-500/35 space-y-2 text-[11px]">
          <strong className="text-amber-300 uppercase tracking-wider block">
            C. La &quot;Ruota&quot; Mattina (06:00–08:00), Doccia Sera &amp; Federe
          </strong>
          <ul className="space-y-1.5 list-disc pl-5 text-gray-200">
            <li>
              <strong className="text-white">06:00 Sveglia + vestiti pesanti subito:</strong> piedi a terra immediati e metti i vestiti già pronti (zero freddo sotto le coperte). Routine viso, mewing e postura <strong>restando in piedi e attivo</strong>; <strong>nessuna doccia al mattino</strong> (solo passaggio rapido mani nei capelli).
            </li>
            <li>
              <strong className="text-white">06:45–08:00 Passi, Cane &amp; Scuola:</strong> dalle 06:45 macini subito passi per scaldarti, verso le 07:30 esci col cane, poi frullato proteico e via a scuola già attivo.
            </li>
            <li>
              <strong className="text-white">Doccia SOLO la sera + Giro Federe (2–3 notti):</strong> la doccia la fai la sera (post-palestra o pre-sonno) per dormire caldo e pulito. Cambi federa sempre dopo la doccia serale: <strong>Federa 1</strong> (3 notti: Dom · Lun · Mar) → <strong>Federa 2</strong> (2 notti: Mer · Gio, cambio Mercoledì) → <strong>Federa 3</strong> (2 notti: Ven · Sab, cambio Venerdì).
            </li>
          </ul>
        </div>
      </div>

      {/* 2. ROUTINE COLLO & POSTURA (3 SERIE, 2-3x/SETTIMANA) */}
      <div className="p-4 sm:p-5 rounded-3xl glass-card border border-amber-500/40 bg-black/80 space-y-3 text-xs text-gray-200 leading-relaxed">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2">
          <div className="flex items-center space-x-2">
            <Target className="w-4 h-4 text-amber-400 shrink-0" />
            <h3 className="text-sm sm:text-base font-black text-white uppercase tracking-tight">
              2. Routine Collo &amp; Postura (3 Serie · 2–3x / Settimana)
            </h3>
          </div>
          <span className="text-[10px] font-bold px-2 py-0.5 rounded-lg bg-amber-500/15 text-amber-300 border border-amber-500/30">
            Controllo &amp; Zero Strappi
          </span>
        </div>

        <p className="text-[11px] text-gray-300">
          Da fare 2–3 volte a settimana con movimento lento e zero dolore o schiocchi cervicali (il muscolo costruisce struttura e sostegno, mentre deficit + 10.000 passi tolgono il grasso che copre tutto):
        </p>

        <div className="space-y-2 text-[11px]">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div className="p-2.5 rounded-xl bg-white/[0.04] border border-white/10">
              <strong className="text-amber-300 block">Neck Curl (supino su divano/letto)</strong>
              <span className="text-white font-bold">3 × 12–15 reps</span> — Flessori anteriori; lento in salita e discesa, senza sbattere la testa indietro.
            </div>
            <div className="p-2.5 rounded-xl bg-white/[0.04] border border-white/10">
              <strong className="text-amber-300 block">Neck Curl Laterali (dx e sx)</strong>
              <span className="text-white font-bold">3 × 10–12 / lato</span> — Sternocleidomastoideo (linea laterale collo); fluido senza strappi.
            </div>
            <div className="p-2.5 rounded-xl bg-white/[0.04] border border-white/10">
              <strong className="text-amber-300 block">Estensioni del Collo (prono)</strong>
              <span className="text-white font-bold">3 × 12–15 reps</span> — Estensori posteriori; più avanti anche con resistenza leggera controllata.
            </div>
            <div className="p-2.5 rounded-xl bg-white/[0.04] border border-white/10">
              <strong className="text-cyan-300 block">Chin Tucks (alla parete / in piedi)</strong>
              <span className="text-white font-bold">3 × 10–12 (hold 2–3s)</span> — Rientra il mento &quot;a cassetto&quot;, sguardo orizzontale, elimina testa in avanti.
            </div>
          </div>

          <div className="p-3 rounded-xl bg-cyan-950/30 border border-cyan-500/35 space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <strong className="text-cyan-300 block mb-0.5">
                  ★ Isometrie Contro la Mano (4 direzioni: avanti, dietro, dx, sx)
                </strong>
                <span className="text-white font-bold">3 × 8–12 sec per direzione</span> — Spinta leggera (20–30%) come un braccio di ferro con la testa immobile al 100%, respirando senza apnea.
              </div>
              <button
                type="button"
                onClick={() => setIsIsoGuideOpen((prev) => !prev)}
                className="shrink-0 px-2.5 py-1.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/40 text-cyan-200 font-bold text-[10px] flex items-center gap-1 cursor-pointer"
              >
                <span>{isIsoGuideOpen ? 'Chiudi guida' : 'Guida + Foto'}</span>
                {isIsoGuideOpen ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>
            </div>

            {isIsoGuideOpen && (
              <div className="space-y-2.5 pt-2 border-t border-cyan-500/25">
                <div
                  onClick={() => setIsIsoPhotoFullscreen(true)}
                  className="group relative rounded-xl overflow-hidden border border-cyan-400/35 bg-black/75 cursor-pointer"
                >
                  <img
                    src="/uploads/isometrie_collo_4_direzioni.jpg"
                    alt="Schema 4 direzioni isometrie collo contro mano"
                    referrerPolicy="no-referrer"
                    onError={(e) => {
                      const img = e.currentTarget;
                      if (!img.dataset.fallbackApplied) {
                        img.dataset.fallbackApplied = '1';
                        img.src =
                          'https://i.ibb.co/PsSsjKqq/Screenshot-2026-12-03-19-27-01-207-com-google-android-googlequicksearchbox-edit.jpg';
                      }
                    }}
                    className="w-full max-h-56 object-contain p-1.5 group-hover:scale-[1.02] transition-transform"
                  />
                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/40 to-transparent flex items-center justify-between px-3 py-1.5 pointer-events-none">
                    <span className="text-[10px] font-bold text-cyan-200">
                      Tocca per ingrandire lo schema
                    </span>
                    <Maximize2 className="w-3 h-3 text-cyan-300" />
                  </div>
                </div>

                <div className="space-y-1 text-gray-200">
                  <strong className="text-cyan-300 block">
                    In pratica (seduto o in piedi · schiena dritta e spalle giù):
                  </strong>
                  <ul className="list-disc pl-4 space-y-1">
                    <li><strong>Avanti:</strong> palmo sulla fronte; spingi come per annuire ma la mano blocca tutto.</li>
                    <li><strong>Dietro:</strong> mani dietro la nuca; spingi indietro contro le mani tenendo fermo.</li>
                    <li><strong>Destra / Sinistra:</strong> palmo su tempia dx o sx; spingi lateralmente senza piegare il collo.</li>
                  </ul>
                </div>

                <div className="space-y-1 text-gray-200">
                  <strong className="text-emerald-300 block">I 3 dettagli chiave &amp; serie:</strong>
                  <ul className="list-disc pl-4 space-y-1">
                    <li><strong>Testa immobile:</strong> se cede o scatta stai spingendo troppo forte.</li>
                    <li><strong>20–30% forza + respira 8–12s:</strong> mai in apnea; fai 3 giri completi (avanti → dietro → dx → sx) o 3 serie per lato.</li>
                    <li className="text-rose-300"><strong>Stop immediato</strong> su dolore acuto, formicolio o fastidio articolare.</li>
                  </ul>
                </div>
              </div>
            )}
          </div>

          <div className="p-3 rounded-xl bg-rose-950/25 border border-rose-500/30 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <div>
              <strong className="text-rose-300">Cosa evitare / cosa è solo contorno:</strong> pugno sotto mento (solo accessorio leggero `3×10–12`), &quot;bacio&quot; dx/sx e masticazione a vuoto sono marginali/nulli. <strong>MAI</strong> rotazioni veloci del collo, <strong>MAI</strong> spingere la lingua a forza o serrare/digrignare i denti a secco (sovraccarica l&apos;ATM).
            </div>
          </div>
        </div>
      </div>

      {/* 3. PALESTRA: PIANO ATTUALE + MAPPA MUSCOLI FUTURA */}
      <div className="p-4 sm:p-5 rounded-3xl glass-card border border-orange-500/40 bg-black/80 space-y-3 text-xs text-gray-200 leading-relaxed">
        <div className="flex items-center space-x-2 border-b border-white/10 pb-2">
          <Dumbbell className="w-4 h-4 text-orange-400 shrink-0" />
          <h3 className="text-sm sm:text-base font-black text-white uppercase tracking-tight">
            3. Palestra: Piano Attuale + Mappa Muscoli (Sleeper Build)
          </h3>
        </div>

        <div className="p-3 rounded-2xl bg-orange-950/25 border border-orange-500/35 space-y-1 text-[11px]">
          <strong className="text-orange-300 uppercase block">Piano Attuale &amp; Futuro Immediato:</strong>
          <ul className="list-disc pl-5 space-y-1 text-gray-200">
            <li><strong>Scheda:</strong> per ora resta invariata così com&apos;è.</li>
            <li><strong>Riscaldamento &amp; tecnica:</strong> 5–7 min tapis roulant progressivo + serie di avvicinamento con meno peso per tecnica pulita e progressione controllata.</li>
            <li><strong>Cardio finale:</strong> camminata a fine seduta fissa. (Più avanti, con più energie, integri un breve stretching/mobilità pre-esercizi).</li>
          </ul>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
          <div className="p-2.5 rounded-xl bg-white/[0.04] border border-white/10">
            <strong className="text-orange-300 block">A. Clavicole &amp; Spalle</strong>
            Deltoide laterale (alzate laterali cavi/inclinata/manubri), Deltoide posteriore (reverse pec deck, face pull, alzate 90°), Petto alto 30–45° (spinte inclinata, croci dal basso).
          </div>
          <div className="p-2.5 rounded-xl bg-white/[0.04] border border-white/10">
            <strong className="text-amber-300 block">B. Trapezio &amp; Schiena Alta</strong>
            Trapezio sup. equilibrato (scrollate manubri/cavo senza ruotare), Trapezio medio/inf. &amp; romboidi (pulley presa larga, face pull, chest-supported row).
          </div>
          <div className="p-2.5 rounded-xl bg-white/[0.04] border border-white/10">
            <strong className="text-cyan-300 block">C. Collo &amp; D. Dorso/Core (V-Taper)</strong>
            Neck curl / laterali / estensioni su panca; Gran dorsale (lat machine, trazioni assistite, pullover cavi) + Core (cable crunch, leg raise, Pallof press).
          </div>
          <div className="p-2.5 rounded-xl bg-white/[0.04] border border-white/10">
            <strong className="text-emerald-300 block">E. Braccia (Dettaglio)</strong>
            Tricipiti (push down corda/sbarra, overhead extension) + Bicipiti &amp; brachiale (hammer curl manubri/corda, curl panca inclinata). <em>Quando aggiorni: scegli 1–2 esercizi per area.</em>
          </div>
        </div>
      </div>

      {/* 4. CAPELLI: PROTOCOLLO BASE TESTATO */}
      <div className="p-4 sm:p-5 rounded-3xl glass-card border border-teal-500/40 bg-black/80 space-y-3 text-xs text-gray-200 leading-relaxed">
        <div className="flex items-center space-x-2 border-b border-white/10 pb-2">
          <Wind className="w-4 h-4 text-teal-400 shrink-0" />
          <h3 className="text-sm sm:text-base font-black text-white uppercase tracking-tight">
            4. Capelli: Protocollo Base Testato (4 Step)
          </h3>
        </div>

        <ol className="space-y-1.5 list-decimal pl-5 text-[11px] text-gray-200">
          <li>
            <strong className="text-white">Lavaggio &amp; Balsamo:</strong> Shampoo + <strong>balsamo con risciacquo</strong> (capelli puliti, morbidi, leggeri).
          </li>
          <li>
            <strong className="text-white">Preparazione Base (prima del phon):</strong> Tampona piano con l&apos;asciugamano senza sfregare → passa le <strong>mani a rastrello portando tutto in avanti</strong> (unisce i fili sottili in ciocche piene senza buchi) → solleva leggermente le radici coi polpastrelli e sistema le ciocche.
          </li>
          <li>
            <strong className="text-teal-300">Asciugatura con Diffusore:</strong> Sopra e lati piccoli movimenti circolari appoggiando leggermente; davanti (frangia) diffusore più distante bilanciando piccoli circolari verso l&apos;alto e aria verso il basso.
          </li>
          <li>
            <strong className="text-emerald-300">Chiusura (opzionale):</strong> Già così regge bene; se vuoi extra tenuta/volume, micro-punta di cera scaldata tra le mani a capello asciutto (schema perfetto anche come base dal barbiere).
          </li>
        </ol>
      </div>

      {/* 5. LEGGI BIOLOGICHE FINO A GIUGNO (ANTI-ANSIA) */}
      <div className="p-4 sm:p-5 rounded-3xl glass-card border border-lime-500/40 bg-gradient-to-br from-lime-950/20 via-black/85 to-black space-y-3 text-xs text-gray-200 leading-relaxed">
        <div className="flex items-center space-x-2 border-b border-white/10 pb-2">
          <Brain className="w-4 h-4 text-lime-400 shrink-0" />
          <h3 className="text-sm sm:text-base font-black text-white uppercase tracking-tight">
            5. Promemoria Anti-Paranoie Fino a Giugno
          </h3>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
          <div className="p-3 rounded-xl bg-black/60 border border-white/10 space-y-1">
            <strong className="text-lime-300 flex items-center gap-1">
              <Scale className="w-3.5 h-3.5 shrink-0" />
              Bilancia &amp; Media Settimanale
            </strong>
            <p className="text-gray-300">
              Un pasto più salato o ricco di carboidrati può far salire la bilancia di 1–2 kg in 24 ore per acqua e glicogeno, non per grasso. Conta la media delle settimane.
            </p>
          </div>
          <div className="p-3 rounded-xl bg-black/60 border border-white/10 space-y-1">
            <strong className="text-cyan-300 flex items-center gap-1">
              <Droplets className="w-3.5 h-3.5 shrink-0" />
              Dove Cala &amp; Fame
            </strong>
            <p className="text-gray-300">
              Non si sceglie il punto esatto dove dimagrire: calando il grasso totale si svuota anche il viso. Se la fame ti porta a sbranare tutto, ammorbidisci leggermente il deficit (fibre, volume, proteine, acqua).
            </p>
          </div>
        </div>

        <div className="p-3 rounded-2xl bg-emerald-500/10 border border-emerald-400/35 text-[11px] text-emerald-100 flex items-start gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
          <span>
            <strong>Hai già tutto quello che serve:</strong> meno complicazioni tieni in testa, più facile è restare costante fino a Giugno (e poi alzare le calorie con calma per il mantenimento/massa).
          </span>
        </div>

        {/* Link rapidi alle 4 sezioni dettagliate */}
        <div className="pt-2 border-t border-white/10 space-y-2">
          <span className="text-[10px] font-black uppercase tracking-wider text-gray-400 block">
            Apri la Nota Dettagliata Corrispondente (Se Vuoi Approfondire):
          </span>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
            <button
              type="button"
              onClick={() => onOpenSection('postura_occhi', 'muscoli_collo')}
              className="p-2.5 rounded-xl bg-white/5 hover:bg-amber-500/15 border border-white/10 hover:border-amber-400/40 text-left flex items-center justify-between transition-all cursor-pointer"
            >
              <span className="font-bold text-amber-200">Mento, Postura &amp; Collo (3 Serie)</span>
              <ChevronRight className="w-4 h-4 text-amber-300 shrink-0" />
            </button>
            <button
              type="button"
              onClick={() => onOpenSection('palestra_grasso', 'mappa_muscoli')}
              className="p-2.5 rounded-xl bg-white/5 hover:bg-orange-500/15 border border-white/10 hover:border-orange-400/40 text-left flex items-center justify-between transition-all cursor-pointer"
            >
              <span className="font-bold text-orange-200">Palestra &amp; Mappa Muscoli A–E</span>
              <ChevronRight className="w-4 h-4 text-orange-300 shrink-0" />
            </button>
            <button
              type="button"
              onClick={() => onOpenSection('capelli_mullet', 'protocollo_base_testato')}
              className="p-2.5 rounded-xl bg-white/5 hover:bg-teal-500/15 border border-white/10 hover:border-teal-400/40 text-left flex items-center justify-between transition-all cursor-pointer"
            >
              <span className="font-bold text-teal-200">Capelli · Protocollo Base Testato</span>
              <ChevronRight className="w-4 h-4 text-teal-300 shrink-0" />
            </button>
            <button
              type="button"
              onClick={() => onOpenSection('asimmetria_grasso_viso', 'fame_leggi_giugno')}
              className="p-2.5 rounded-xl bg-white/5 hover:bg-cyan-500/15 border border-white/10 hover:border-cyan-400/40 text-left flex items-center justify-between transition-all cursor-pointer"
            >
              <span className="font-bold text-cyan-200">Viso, Fame &amp; Leggi Fino a Giugno</span>
              <ChevronRight className="w-4 h-4 text-cyan-300 shrink-0" />
            </button>
          </div>
        </div>
      </div>

      {/* Nota finale */}
      <div className="p-3 rounded-2xl bg-white/[0.03] border border-white/10 flex items-center gap-2 text-[11px] text-gray-300">
        <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
        <span>
          <strong className="text-white">Promemoria mentale:</strong> quando hai dubbi, rileggi questa pagina. Stai già facendo le cose giuste.
        </span>
      </div>

      {isIsoPhotoFullscreen && (
        <div
          onClick={() => setIsIsoPhotoFullscreen(false)}
          className="fixed inset-0 z-50 bg-black/95 backdrop-blur-lg flex items-center justify-center p-4 cursor-zoom-out"
        >
          <button
            type="button"
            onClick={() => setIsIsoPhotoFullscreen(false)}
            aria-label="Chiudi immagine"
            className="absolute top-5 right-5 p-3 rounded-2xl bg-white/10 hover:bg-white/20 text-white border border-white/20 cursor-pointer"
          >
            <X className="w-6 h-6" />
          </button>
          <img
            src="/uploads/isometrie_collo_4_direzioni.jpg"
            alt="Schema 4 direzioni isometrie collo contro mano"
            referrerPolicy="no-referrer"
            onError={(e) => {
              const img = e.currentTarget;
              if (!img.dataset.fallbackApplied) {
                img.dataset.fallbackApplied = '1';
                img.src =
                  'https://i.ibb.co/PsSsjKqq/Screenshot-2026-12-03-19-27-01-207-com-google-android-googlequicksearchbox-edit.jpg';
              }
            }}
            className="max-w-full max-h-[88vh] object-contain rounded-2xl border border-white/15 shadow-2xl"
          />
        </div>
      )}
    </div>
  );
};
