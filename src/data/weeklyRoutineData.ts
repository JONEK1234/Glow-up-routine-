import {
  DayRoutineProfile,
  FreeTimeActivity,
  FreeTimeDayFilter,
  RoutineScheduleBlock,
  RoutineTargetSlot,
  WeekdayIndex
} from '../types';

export const WEEKLY_DAY_ORDER: WeekdayIndex[] = [1, 2, 3, 4, 5, 6, 0];

const buildGymDayBlocks = (dayIndex: 1 | 3 | 5): RoutineScheduleBlock[] => {
  const splitLabel =
    dayIndex === 1
      ? 'Lunedì · Push / Core'
      : dayIndex === 3
      ? 'Mercoledì · Pull / Core'
      : 'Venerdì · Gambe';

  const splitNotes =
    dayIndex === 1
      ? 'Allenamento Push (petto, spalle, tricipiti) + Core + 35–40 min camminata finale.'
      : dayIndex === 3
      ? 'Allenamento Pull (dorso, bicipiti, deltoidi posteriori) + Core + 35–40 min camminata finale.'
      : 'Allenamento Gambe (quadricipiti, femorali, polpacci/glutei) + 35–40 min camminata finale.';

  const dinnerPillowcaseNote =
    dayIndex === 1
      ? 'Doccia SOLO la sera post-palestra per togliere sudore/fatica e dormire caldo e pulito + cena proteica (~1.600 kcal) masticando sui molari. Federa: mantieni Federa 1 (Notte 2 di 3).'
      : dayIndex === 3
      ? 'Doccia SOLO la sera post-palestra + cena proteica (~1.600 kcal). CAMBIO FEDERA STASERA: dopo la doccia togli Federa 1 e metti Federa 2 pulita (durerà 2 notti: Mercoledì e Giovedì).'
      : 'Doccia SOLO la sera post-palestra + cena proteica (~1.600 kcal). CAMBIO FEDERA STASERA: dopo la doccia togli Federa 2 e metti Federa 3 pulita (durerà 2 notti: Venerdì e Sabato).';

  const dinnerHighlights =
    dayIndex === 1
      ? ['Doccia solo la sera (post-Push)', 'Federa 1 attiva (Notte 2 di 3)']
      : dayIndex === 3
      ? ['Doccia solo la sera (post-Pull)', 'CAMBIO FEDERA STASERA → Federa 2 (2 notti)']
      : ['Doccia solo la sera (post-Gambe)', 'CAMBIO FEDERA STASERA → Federa 3 (2 notti)'];

  return [
    {
      id: `d${dayIndex}_morning`,
      startMin: 360,
      endMin: 405,
      timeLabel: '06:00 – 06:45',
      durationLabel: '45 min',
      title: 'Sveglia, Vestizione Pesante & Routine in Piedi',
      focusBadge: 'Mewing + Viso in piedi · No doccia',
      category: 'morning',
      notes:
        'Alle 06:00 piedi a terra subito e vestiti subito pesante (vestiti già pronti vicino al letto per vincere il freddo). Subito dopo, RESTANDO IN PIEDI E ATTIVO: detersione viso, tutti gli esercizi di Mewing, postura, massaggio linfatico leggero e freddo rapido. Capelli: NIENTE doccia al mattino, solo passaggio rapido con le mani per togliere la piega.',
      highlights: [
        '06:00 piedi a terra + vestizione pesante immediata',
        'Viso, Mewing & postura in piedi (non riaccasciarti)',
        'No doccia al mattino: solo passaggio rapido mani nei capelli'
      ],
      presetTimers: [
        { label: 'Mewing 15\'', minutes: 15 },
        { label: 'Viso + Ghiaccio', minutes: 15 },
        { label: 'Intera Fascia', minutes: 45 }
      ]
    },
    {
      id: `d${dayIndex}_walk_dog`,
      startMin: 405,
      endMin: 450,
      timeLabel: '06:45 – 07:30',
      durationLabel: '45 min',
      title: 'Passi Mattutini & Uscita Cane',
      category: 'steps',
      notes:
        'Dalle 06:45 parti subito a fare un bel volume di passi per scaldarti e portarti avanti col target; verso le 07:30 esci con il cane continuando a macinare passi.',
      highlights: ['06:45–07:30 passi mattutini ad alto ritmo', '07:30 uscita cane & altri passi'],
      presetTimers: [{ label: 'Camminata', minutes: 45 }]
    },
    {
      id: `d${dayIndex}_breakfast`,
      startMin: 450,
      endMin: 480,
      timeLabel: '07:30 – 08:00',
      durationLabel: '30 min',
      title: 'Frullato Proteico & Partenza Scuola',
      category: 'meal',
      notes:
        'Prepari il frullato proteico, chiudi gli ultimi preparativi e vai a scuola già sveglio, caldo e attivato.',
      presetTimers: [{ label: 'Prep + Partenza', minutes: 30 }]
    },
    {
      id: `d${dayIndex}_school`,
      startMin: 480,
      endMin: 870,
      timeLabel: '08:00 – 14:30',
      durationLabel: '6h 30m',
      title: 'Scuola & Passi Extra',
      category: 'school',
      notes:
        'Sfrutta ricreazione e spostamenti per camminare verso i 10.000 passi. A pranzo masticazione lenta e bilanciata sui molari.'
    },
    {
      id: `d${dayIndex}_study`,
      startMin: 870,
      endMin: 975,
      timeLabel: '14:30 – 16:15',
      durationLabel: '1h 45m',
      title: 'Rientro a Casa & Compiti',
      focusBadge: 'Studio (non è relax)',
      category: 'study',
      notes:
        'Rientro a casa e blocco dedicato a compiti e studio. Precisazione importante: questo blocco NON è tempo libero/relax.',
      presetTimers: [
        { label: 'Focus Studio 45\'', minutes: 45 },
        { label: 'Intero Blocco', minutes: 105 }
      ]
    },
    {
      id: `d${dayIndex}_gym`,
      startMin: 975,
      endMin: 1125,
      timeLabel: '16:15 – 18:45',
      durationLabel: '2h 30m',
      title: 'Palestra & Camminata Finale',
      focusBadge: splitLabel,
      category: 'gym',
      notes: `5–7 min tapis roulant progressivo a bassa pendenza + 1 serie di avvicinamento leggera per ogni esercizio + ${splitNotes}`,
      highlights: [
        '5–7 min tapis progressivo',
        '1 serie avvicinamento per esercizio',
        splitLabel,
        '35–40 min camminata finale'
      ],
      presetTimers: [
        { label: 'Tapis 6\'', minutes: 6 },
        { label: 'Camminata 38\'', minutes: 38 },
        { label: 'Palestra Totale', minutes: 150 }
      ]
    },
    {
      id: `d${dayIndex}_commute_back`,
      startMin: 1125,
      endMin: 1155,
      timeLabel: '18:45 – 19:15',
      durationLabel: '30 min',
      title: 'Rientro a Casa',
      category: 'steps',
      notes: 'Rientro dalla palestra mantenendo postura dritta e respirazione nasale.'
    },
    {
      id: `d${dayIndex}_dinner`,
      startMin: 1155,
      endMin: 1200,
      timeLabel: '19:15 – 20:00',
      durationLabel: '45 min',
      title: 'Doccia Serale, Federa & Cena Proteica',
      focusBadge: dayIndex === 1 ? 'Doccia sera · Federa 1 (2/3)' : dayIndex === 3 ? 'Doccia sera · CAMBIO Federa 2' : 'Doccia sera · CAMBIO Federa 3',
      category: 'meal',
      notes: dinnerPillowcaseNote,
      highlights: dinnerHighlights,
      presetTimers: [{ label: 'Doccia + Cena', minutes: 45 }]
    },
    {
      id: `d${dayIndex}_free`,
      startMin: 1200,
      endMin: 1290,
      timeLabel: '20:00 – 21:30',
      durationLabel: '1h 30m netti',
      title: 'Tempo Libero / Riposo Serale',
      focusBadge: 'Netto garantito',
      category: 'free',
      isFreeTime: true,
      notes:
        '1 ora e 30 minuti netti la sera (già tolto tutto). Ideale per tuo fratello, svago, riposo e routine collo/isometrie se non fatte prima.',
      highlights: ['Tempo con tuo fratello', 'Svago e relax', 'Collo / isometrie opzionali'],
      presetTimers: [{ label: 'Tempo Libero 90\'', minutes: 90 }]
    },
    {
      id: `d${dayIndex}_sleep`,
      startMin: 1290,
      endMin: 1800,
      timeLabel: '21:30 – 06:00',
      durationLabel: '8h 30m',
      title: 'Sonno Caldo e Pulito & Vestiti Pronti',
      category: 'sleep',
      notes:
        'Prima di coricarti prepara i vestiti pesanti per domani mattina a portata di mano. Spegnimento schermi poco prima delle 21:30: dormi caldo e pulito dopo la doccia serale.'
    }
  ];
};

const buildRestDayBlocks = (dayIndex: 2 | 4): RoutineScheduleBlock[] => {
  const dinnerPillowcaseNote =
    dayIndex === 2
      ? 'Doccia SOLO la sera (caldo e pulito prima di dormire) + cena proteica (~1.600 kcal). Federa: mantieni Federa 1 (Notte 3 di 3 — ultima notte, domani sera si cambia).'
      : 'Doccia SOLO la sera (caldo e pulito prima di dormire) + cena proteica (~1.600 kcal). Federa: mantieni Federa 2 (Notte 2 di 2 — ultima notte, domani sera si cambia).';

  const dinnerHighlights =
    dayIndex === 2
      ? ['Doccia solo la sera per dormire caldo/pulito', 'Federa 1 (Notte 3/3 — ultima, cambio domani)']
      : ['Doccia solo la sera per dormire caldo/pulito', 'Federa 2 (Notte 2/2 — ultima, cambio domani)'];

  return [
    {
      id: `d${dayIndex}_morning`,
      startMin: 360,
      endMin: 405,
      timeLabel: '06:00 – 06:45',
      durationLabel: '45 min',
      title: 'Sveglia, Vestizione Pesante & Routine in Piedi',
      focusBadge: 'Mewing + Viso in piedi · No doccia',
      category: 'morning',
      notes:
        'Alle 06:00 piedi a terra subito e vestizione pesante immediata (vestiti già pronti vicino al letto). Subito dopo, RESTANDO IN PIEDI E ATTIVO: detersione viso, Mewing, postura, massaggio linfatico leggero e freddo rapido. Capelli: NIENTE doccia al mattino, solo passaggio rapido con le mani per togliere la piega.',
      highlights: [
        '06:00 piedi a terra + vestizione pesante immediata',
        'Viso, Mewing & postura in piedi (attivo da subito)',
        'No doccia al mattino: solo passaggio rapido mani nei capelli'
      ],
      presetTimers: [
        { label: 'Mewing 15\'', minutes: 15 },
        { label: 'Viso + Ghiaccio', minutes: 15 },
        { label: 'Intera Fascia', minutes: 45 }
      ]
    },
    {
      id: `d${dayIndex}_walk_dog`,
      startMin: 405,
      endMin: 450,
      timeLabel: '06:45 – 07:30',
      durationLabel: '45 min',
      title: 'Passi Mattutini & Uscita Cane',
      category: 'steps',
      notes:
        'Dalle 06:45 accumuli subito un buon volume di passi per scaldarti e portarti avanti; alle 07:30 uscita con il cane continuando a camminare.',
      presetTimers: [{ label: 'Camminata', minutes: 45 }]
    },
    {
      id: `d${dayIndex}_breakfast`,
      startMin: 450,
      endMin: 480,
      timeLabel: '07:30 – 08:00',
      durationLabel: '30 min',
      title: 'Frullato Proteico & Partenza Scuola',
      category: 'meal',
      notes: 'Frullato proteico, ultimi preparativi e partenza per scuola già sveglio e caldo.'
    },
    {
      id: `d${dayIndex}_school`,
      startMin: 480,
      endMin: 870,
      timeLabel: '08:00 – 14:30',
      durationLabel: '6h 30m',
      title: 'Scuola & Passi Extra',
      category: 'school',
      notes:
        'Cammina durante ricreazione e spostamenti; a pranzo masticazione lenta e bilanciata sui molari.'
    },
    {
      id: `d${dayIndex}_study`,
      startMin: 870,
      endMin: 975,
      timeLabel: '14:30 – 16:15',
      durationLabel: '1h 45m',
      title: 'Rientro e Compiti',
      focusBadge: 'Studio',
      category: 'study',
      notes: 'Rientro a casa e studio/compiti pomeridiani.',
      presetTimers: [{ label: 'Focus Studio 45\'', minutes: 45 }]
    },
    {
      id: `d${dayIndex}_posture_stretch`,
      startMin: 975,
      endMin: 1005,
      timeLabel: '16:15 – 16:45',
      durationLabel: '30 min',
      title: 'Stretching & Esercizi per la Postura',
      focusBadge: 'Alle 16:15 dopo i compiti (20 min tot)',
      category: 'posture',
      notes:
        'Appena finiti i compiti alle 16:15: 10 minuti di Stretching + 10 minuti di Esercizi per la Postura (20 minuti totali arrotondati alle 16:45).',
      highlights: ['16:15–16:25 Stretching (10\')', '16:25–16:35 Esercizi Postura (10\')', 'Arrotondati alle 16:45'],
      presetTimers: [
        { label: '10\' Stretching', minutes: 10 },
        { label: '10\' Postura', minutes: 10 },
        { label: 'Blocco 20\'', minutes: 20 }
      ]
    },
    {
      id: `d${dayIndex}_steps_window`,
      startMin: 1005,
      endMin: 1155,
      timeLabel: '16:45 – 19:15',
      durationLabel: '2h 30m',
      title: 'Finestra Passi (Obiettivo 10.000)',
      focusBadge: 'Sblocca margine extra',
      category: 'steps',
      isEarlyUnlockable: true,
      notes:
        'Chiudi o supera i 10.000 passi in casa, fuori, uscendo con un amico/amica o sul tapis roulant in palestra. Tutto il tempo che avanza prima delle 19:15 diventa Tempo Libero extra!',
      presetTimers: [{ label: 'Camminata 45\'', minutes: 45 }]
    },
    {
      id: `d${dayIndex}_dinner`,
      startMin: 1155,
      endMin: 1200,
      timeLabel: '19:15 – 20:00',
      durationLabel: '45 min',
      title: 'Doccia Serale, Federa & Cena Proteica',
      focusBadge: dayIndex === 2 ? 'Doccia sera · Federa 1 (3/3)' : 'Doccia sera · Federa 2 (2/2)',
      category: 'meal',
      notes: dinnerPillowcaseNote,
      highlights: dinnerHighlights
    },
    {
      id: `d${dayIndex}_free`,
      startMin: 1200,
      endMin: 1290,
      timeLabel: '20:00 – 21:30',
      durationLabel: '1h 30m + margine',
      title: 'Tempo Libero / Riposo Serale',
      focusBadge: '+ Eventuale margine passi',
      category: 'free',
      isFreeTime: true,
      notes:
        '1h 30m garantiti dalle 20:00 alle 21:30, più l’eventuale margine avanzato tra le 16:45 e le 19:15 se chiudi prima i passi.',
      presetTimers: [{ label: 'Tempo Libero 90\'', minutes: 90 }]
    },
    {
      id: `d${dayIndex}_sleep`,
      startMin: 1290,
      endMin: 1800,
      timeLabel: '21:30 – 06:00',
      durationLabel: '8h 30m',
      title: 'Sonno Caldo e Pulito & Vestiti Pronti',
      category: 'sleep',
      notes:
        'Prima di dormire lascia pronti i vestiti pesanti vicino al letto per scendere subito alle 06:00 senza sentire freddo.'
    }
  ];
};

export const WEEKLY_ROUTINE_BY_DAY: Record<WeekdayIndex, DayRoutineProfile> = {
  1: {
    dayIndex: 1,
    shortLabel: 'Lun',
    fullLabel: 'Lunedì',
    groupTag: 'Giorno di Palestra',
    gymFocus: 'Push / Core + 35–40\' camminata',
    baseFreeTimeMinutes: 90,
    freeTimeSummary: '1h 30m netti (20:00 – 21:30)',
    freeTimeWindowStartMin: 1200,
    freeTimeWindowEndMin: 1290,
    maxExtraUnlockMinutes: 0,
    blocks: buildGymDayBlocks(1),
    pillowcaseRule: {
      pillowcaseName: 'Federa 1',
      durationLabel: 'Dura 3 notti (Dom · Lun · Mar)',
      nightProgress: 'Notte 2 di 3',
      isChangeDay: false,
      actionText: 'Doccia SOLO la sera dopo Push/Core e dormi su Federa 1 (già messa domenica sera).'
    },
    importantNote:
      'Se domenica sei rientrato alle 01:30–02:00 dormendo ~4h: niente panico, oggi tieni Push tecnico senza forzare massimali, rispetta ~1.600 kcal e vai a letto alle 21:00.'
  },
  2: {
    dayIndex: 2,
    shortLabel: 'Mar',
    fullLabel: 'Martedì',
    groupTag: 'Senza Palestra · Postura & Passi',
    baseFreeTimeMinutes: 90,
    freeTimeSummary: '1h 30m fissi + margine 16:45–19:15',
    freeTimeWindowStartMin: 1200,
    freeTimeWindowEndMin: 1290,
    maxExtraUnlockMinutes: 150,
    blocks: buildRestDayBlocks(2),
    pillowcaseRule: {
      pillowcaseName: 'Federa 1',
      durationLabel: 'Dura 3 notti (Dom · Lun · Mar)',
      nightProgress: 'Notte 3 di 3 (Ultima)',
      isChangeDay: false,
      actionText: 'Ultima notte sulla Federa 1 dopo la doccia serale. Domani sera post-palestra si cambia!'
    },
    importantNote:
      'Chiudendo i 10.000 passi prima delle 19:15 guadagni subito altro tempo libero oltre al blocco fisso 20:00 – 21:30.'
  },
  3: {
    dayIndex: 3,
    shortLabel: 'Mer',
    fullLabel: 'Mercoledì',
    groupTag: 'Giorno di Palestra',
    gymFocus: 'Pull / Core + 35–40\' camminata',
    baseFreeTimeMinutes: 90,
    freeTimeSummary: '1h 30m netti (20:00 – 21:30)',
    freeTimeWindowStartMin: 1200,
    freeTimeWindowEndMin: 1290,
    maxExtraUnlockMinutes: 0,
    blocks: buildGymDayBlocks(3),
    pillowcaseRule: {
      pillowcaseName: 'Federa 2',
      durationLabel: 'Dura 2 notti (Mer · Gio)',
      nightProgress: 'Notte 1 di 2',
      isChangeDay: true,
      actionText: 'CAMBIO FEDERA STASERA: dopo la doccia post-Pull togli Federa 1 e metti Federa 2 pulita.'
    },
    importantNote:
      'Giornata strutturata: 14:30–16:15 sono compiti/rientro, mentre dalle 20:00 alle 21:30 hai 1h 30m di tempo libero netto garantito.'
  },
  4: {
    dayIndex: 4,
    shortLabel: 'Gio',
    fullLabel: 'Giovedì',
    groupTag: 'Senza Palestra · Postura & Passi',
    baseFreeTimeMinutes: 90,
    freeTimeSummary: '1h 30m fissi + margine 16:45–19:15',
    freeTimeWindowStartMin: 1200,
    freeTimeWindowEndMin: 1290,
    maxExtraUnlockMinutes: 150,
    blocks: buildRestDayBlocks(4),
    pillowcaseRule: {
      pillowcaseName: 'Federa 2',
      durationLabel: 'Dura 2 notti (Mer · Gio)',
      nightProgress: 'Notte 2 di 2 (Ultima)',
      isChangeDay: false,
      actionText: 'Ultima notte sulla Federa 2 dopo la doccia serale. Domani sera dopo Gambe si cambia!'
    },
    importantNote:
      '10 min Stretching + 10 min Postura alle 16:15, poi finestra passi fino alle 19:15 (con eventuale margine libero extra).'
  },
  5: {
    dayIndex: 5,
    shortLabel: 'Ven',
    fullLabel: 'Venerdì',
    groupTag: 'Giorno di Palestra',
    gymFocus: 'Gambe + 35–40\' camminata',
    baseFreeTimeMinutes: 90,
    freeTimeSummary: '1h 30m netti (20:00 – 21:30)',
    freeTimeWindowStartMin: 1200,
    freeTimeWindowEndMin: 1290,
    maxExtraUnlockMinutes: 0,
    blocks: buildGymDayBlocks(5),
    pillowcaseRule: {
      pillowcaseName: 'Federa 3',
      durationLabel: 'Dura 2 notti (Ven · Sab)',
      nightProgress: 'Notte 1 di 2',
      isChangeDay: true,
      actionText: 'CAMBIO FEDERA STASERA: dopo la doccia post-Gambe togli Federa 2 e metti Federa 3 pulita.'
    },
    importantNote:
      'Ultimo giorno di palestra della settimana (Gambe): dopo doccia e cena proteica ti godi il relax fino alle 21:30.'
  },
  6: {
    dayIndex: 6,
    shortLabel: 'Sab',
    fullLabel: 'Sabato',
    groupTag: 'Passi Anticipati + Poi Stacco Totale',
    baseFreeTimeMinutes: 510,
    freeTimeSummary: '~8–9 ore (16:00 – 00:30) + momenti col fratello',
    freeTimeWindowStartMin: 960,
    freeTimeWindowEndMin: 1470,
    maxExtraUnlockMinutes: 210,
    pillowcaseRule: {
      pillowcaseName: 'Federa 3',
      durationLabel: 'Dura 2 notti (Ven · Sab)',
      nightProgress: 'Notte 2 di 2 (Ultima)',
      isChangeDay: false,
      actionText: 'Ultima notte su Federa 3 dopo la doccia serale. Domenica sera riparte il giro con Federa 1.'
    },
    importantNote:
      'Obiettivo sabato: chiudere passi, cane e i 20 minuti di stretching/postura entro le 15:30–16:00 per poi staccare completamente fino a notte (garantendo doccia serale e cena proteica).',
    blocks: [
      {
        id: 'd6_morning',
        startMin: 360,
        endMin: 405,
        timeLabel: '06:00 – 06:45',
        durationLabel: '45 min',
        title: 'Sveglia, Vestizione Pesante & Routine in Piedi',
        focusBadge: 'No doccia al mattino · Mani nei capelli',
        category: 'morning',
        notes:
          'Appena ti alzi vestiti subito pesante, poi in piedi fai Mewing, detersione viso, drenaggio linfatico leggero e ghiaccio. Niente doccia al mattino: solo passaggio rapido con le mani nei capelli.',
        presetTimers: [{ label: 'Routine Mattina', minutes: 45 }]
      },
      {
        id: 'd6_dog_brother',
        startMin: 405,
        endMin: 750,
        timeLabel: '06:45 – 12:30',
        durationLabel: '5h 45m',
        title: 'Uscita Lunga Cane, Passi & Fratello',
        focusBadge: 'Mattina flessibile',
        category: 'steps',
        notes:
          'Uscita lunga con il cane per accumulare molti passi, tempo di qualità con tuo fratello, colazione e pranzo nei tuoi orari.',
        highlights: ['Uscita lunga col cane', 'Tempo con tuo fratello', 'Pasti nei tuoi orari']
      },
      {
        id: 'd6_close_all',
        startMin: 750,
        endMin: 960,
        timeLabel: '12:30 – 16:00',
        durationLabel: 'Entro 15:30–16:00',
        title: 'Chiusura 10.000 Passi + Stretching & Postura',
        focusBadge: '20\' Postura/Stretch',
        category: 'posture',
        isEarlyUnlockable: true,
        notes:
          'Entro il primo pomeriggio (15:30–16:00) completi i 10.000 passi e fai i tuoi 20 min totali (10\' stretching + 10\' postura). Appena chiudi, parte lo stacco assoluto!',
        presetTimers: [
          { label: '10\' Stretching', minutes: 10 },
          { label: '10\' Postura', minutes: 10 },
          { label: 'Blocco 20\'', minutes: 20 }
        ]
      },
      {
        id: 'd6_free',
        startMin: 960,
        endMin: 1470,
        timeLabel: '16:00 – 00:30',
        durationLabel: '8h 30m – 9h',
        title: 'Tempo di Riposo / Libero Assoluto',
        focusBadge: 'Doccia solo la sera · Zero obblighi',
        category: 'free',
        isFreeTime: true,
        notes:
          'Nessun altro impegno fisico obbligatorio per tutta la sera/notte. Fai la doccia la sera per dormire caldo e pulito + cena proteica garantita nei tuoi orari (Federa 3 · Notte 2/2).',
        highlights: ['~8–9 ore libere', 'Doccia serale + cena proteica', 'Federa 3 (Notte 2 di 2)'],
        presetTimers: [
          { label: 'Sessione 60\'', minutes: 60 },
          { label: 'Sessione 120\'', minutes: 120 }
        ]
      },
      {
        id: 'd6_sleep',
        startMin: 1470,
        endMin: 2010,
        timeLabel: '00:30 – 09:30',
        durationLabel: '8h 30m – 9h',
        title: 'Sonno Weekend (00:30/01:00 → 09:00/09:30)',
        category: 'sleep',
        notes:
          'Andando a letto tra le 00:30 e le 01:00 e svegliandoti tra le 09:00 e le 09:30 dormi circa 8 ore e 30.'
      }
    ]
  },
  0: {
    dayIndex: 0,
    shortLabel: 'Dom',
    fullLabel: 'Domenica',
    groupTag: 'Giorno di Distacco con gli Amici',
    baseFreeTimeMinutes: 720,
    freeTimeSummary: '~12–14 ore libere (dopo 10.000 passi)',
    freeTimeWindowStartMin: 840,
    freeTimeWindowEndMin: 1560,
    maxExtraUnlockMinutes: 180,
    pillowcaseRule: {
      pillowcaseName: 'Federa 1',
      durationLabel: 'Dura 3 notti (Dom · Lun · Mar)',
      nightProgress: 'Notte 1 di 3',
      isChangeDay: true,
      actionText: 'CAMBIO FEDERA STASERA: dopo la doccia serale metti Federa 1 pulita (durerà 3 notti: Dom, Lun, Mar).'
    },
    importantNote:
      'Appena raggiungi i 10.000 passi e fai i 20–25 min di routine viso/mewing, BASTA: goditi gli amici. La sera doccia calda, metti la Federa 1 nuova e prepara i vestiti pesanti per lunedì alle 06:00.',
    blocks: [
      {
        id: 'd0_wake',
        startMin: 540,
        endMin: 570,
        timeLabel: '09:00 – 09:30',
        durationLabel: '30 min',
        title: 'Sveglia Rilassata (No Doccia Mattina)',
        category: 'morning',
        notes:
          'Risveglio naturale intorno alle 09:00–09:30, vestiti subito comodo/caldo senza doccia mattutina (solo passaggio rapido mani nei capelli).'
      },
      {
        id: 'd0_face_mewing',
        startMin: 570,
        endMin: 595,
        timeLabel: '09:30 – 10:00',
        durationLabel: '20–25 min',
        title: 'Routine Viso & Mewing in Piedi',
        category: 'morning',
        notes:
          'Unico blocco rapido di cura personale della mattina (20–25 min) restando attivo: detersione, massaggio leggero, ghiaccio, mewing e sistema capelli con le mani.',
        presetTimers: [{ label: 'Routine Viso 25\'', minutes: 25 }]
      },
      {
        id: 'd0_steps_friends',
        startMin: 595,
        endMin: 840,
        timeLabel: '10:00 – 14:00',
        durationLabel: 'Target 10k passi',
        title: '10.000 Passi (Cane / Spostamenti / Amici)',
        focusBadge: 'Poi BASTA extra',
        category: 'steps',
        isEarlyUnlockable: true,
        notes:
          'Raggiungi i 10.000 passi tra cane, spostamenti o camminando con gli amici: appena toccati i 10.000 passi, basta così, niente extra.',
        presetTimers: [{ label: 'Camminata 40\'', minutes: 40 }]
      },
      {
        id: 'd0_free_day',
        startMin: 840,
        endMin: 1230,
        timeLabel: '14:00 – 20:30',
        durationLabel: '6h 30m',
        title: 'Giornata Libera & Distacco con Amici',
        focusBadge: 'Stacco mentale',
        category: 'free',
        isFreeTime: true,
        notes:
          'Pomeriggio completamente libero di svago, hobby e distacco sociale con gli amici (~12–14 ore libere nell’arco della domenica).',
        presetTimers: [
          { label: 'Blocco 60\'', minutes: 60 },
          { label: 'Blocco 120\'', minutes: 120 }
        ]
      },
      {
        id: 'd0_dinner',
        startMin: 1230,
        endMin: 1275,
        timeLabel: '20:30 – 21:15',
        durationLabel: '45 min',
        title: 'Cena Proteica, Doccia Sera & Cambio Federa 1',
        focusBadge: 'CAMBIO → Federa 1 (3 notti: Dom–Mar)',
        category: 'meal',
        notes:
          'Cena con quota proteica garantita. Quando rientri/prima di dormire: doccia serale per togliere stanchezza della giornata e metti la Federa 1 pulita (durerà Domenica, Lunedì e Martedì notte).',
        highlights: ['Doccia solo la sera', 'CAMBIO FEDERA → Federa 1 (3 notti: Dom, Lun, Mar)']
      },
      {
        id: 'd0_free_night',
        startMin: 1275,
        endMin: 1560,
        timeLabel: '21:15 – 02:00',
        durationLabel: 'Sera / Notte libera',
        title: 'Serata Libera con gli Amici',
        focusBadge: 'Rientro 01:30–02:00',
        category: 'free',
        isFreeTime: true,
        notes:
          'Svago serale con gli amici. Se rientri verso le 01:30 e ti addormenti alle 02:00 fino alle 06:00 farai circa 4 ore (vedi nota scientifica nella sezione Settimana).'
      },
      {
        id: 'd0_sleep',
        startMin: 1560,
        endMin: 1800,
        timeLabel: '02:00 – 06:00',
        durationLabel: '~4h (se uscita tardi)',
        title: 'Notte Domenica → Lunedì & Vestiti Pronti',
        focusBadge: 'Recupero Lunedì 21:00',
        category: 'sleep',
        notes:
          'Dormi su Federa 1 pulita e lascia pronti i vestiti pesanti vicino al letto per lunedì alle 06:00. Se fai ~4h, lunedì vai a letto 20–30 min prima (~21:00) per recuperare tutto in 24–48h.'
      }
    ]
  }
};

export interface WeeklySummaryRow {
  days: string;
  perDay: string;
  weeklySubtotal: string;
  notes: string;
}

export const WEEKLY_SUMMARY_ROWS: WeeklySummaryRow[] = [
  {
    days: 'Lunedì / Mercoledì / Venerdì',
    perDay: '1h 30m netti (20:00–21:30)',
    weeklySubtotal: '4h 30m',
    notes: '14:30–16:15 sono rientro e compiti, non relax.'
  },
  {
    days: 'Martedì / Giovedì',
    perDay: '1h 30m + margine 16:45–19:15',
    weeklySubtotal: '3h fisse + ~1h30–2h',
    notes: 'Se finisci i passi prima delle 19:15 guadagni altro tempo libero.'
  },
  {
    days: 'Sabato',
    perDay: '~8–9 ore (16:00–00:30)',
    weeklySubtotal: '~8–9 ore',
    notes: 'Più momenti di svago al mattino con tuo fratello.'
  },
  {
    days: 'Domenica',
    perDay: '~12–14 ore libere',
    weeklySubtotal: '~12–14 ore',
    notes: 'Solo 20–25 min viso + 10.000 passi, poi distacco.'
  }
];

export const SUNDAY_SLEEP_IMPACT_POINTS = [
  {
    title: '1. Fame più alta il Lunedì',
    detail:
      'Aumenta la grelina (fame) e scende la leptina (sazietà). Soluzione pratica: resta fedele a ~1.600 kcal e quota proteica senza sgarri.'
  },
  {
    title: '2. Viso leggermente più gonfio al mattino',
    detail:
      'Un po’ di cortisolo e ritenzione idrica transitoria per la notte corta. Sparisce bevendo 2,5 L d’acqua, facendo i passi e con la notte successiva.'
  },
  {
    title: '3. Forza leggermente più bassa in palestra (Push/Core)',
    detail:
      'Lavora pulito e tecnico senza inseguire record: stimoli comunque il muscolo senza sovraccaricare il recupero.'
  },
  {
    title: '4. Recupero rapido in 24–48 ore',
    detail:
      'Lunedì sera vai a letto 20–30 minuti prima (~21:00). Se il resto della settimana resti su 7,5–8,5h a notte, 1 notte da 4h NON rovina muscoli né definizione.'
  }
];

export interface MorningEveningWheelStep {
  phase: 'morning' | 'evening';
  timeTag: string;
  title: string;
  detail: string;
}

export const MORNING_EVENING_WHEEL: MorningEveningWheelStep[] = [
  {
    phase: 'morning',
    timeTag: '06:00',
    title: 'Piedi a terra subito & vestizione pesante',
    detail:
      'Appena suona la sveglia scendi subito e metti i vestiti della giornata (già pronti a portata di mano): zero freddo sotto le coperte, ti scaldi e ti attivi all’istante.'
  },
  {
    phase: 'morning',
    timeTag: '06:05 – 06:40',
    title: 'Routine viso & esercizi restando in piedi',
    detail:
      'Detersione viso, Mewing, postura, massaggio linfatico leggero e freddo rapido restando in piedi e attivo, così non ti riaccasci.'
  },
  {
    phase: 'morning',
    timeTag: 'Capelli',
    title: 'Nessuna doccia al mattino',
    detail:
      'Al massimo ti passi velocemente le mani tra i capelli per togliere la piega o dare forma senza perdere tempo.'
  },
  {
    phase: 'morning',
    timeTag: '06:45 – 07:30',
    title: 'Passi mattutini subito ad alto ritmo',
    detail:
      'Accumuli fin da subito una fetta importante dei 10.000 passi giornalieri completando il riscaldamento del corpo.'
  },
  {
    phase: 'morning',
    timeTag: '07:30 – 08:00',
    title: 'Uscita cane → Frullato → Scuola',
    detail:
      'Esci col cane continuando a fare passi, prepari il frullato proteico e parti per scuola già sveglio, caldo e attivato.'
  },
  {
    phase: 'evening',
    timeTag: 'Sera',
    title: 'Doccia SOLO la sera + Sonno pulito',
    detail:
      'La doccia si fa sempre la sera (dopo palestra o dopo la giornata): togli sudore e fatica, ti scaldi e vai a dormire pulito.'
  }
];

export interface PillowcaseCycleEntry {
  pillowcase: string;
  nightsCount: string;
  daysCovered: string;
  changeTiming: string;
}

export const PILLOWCASE_ROTATION_CYCLE: PillowcaseCycleEntry[] = [
  {
    pillowcase: 'Federa 1',
    nightsCount: 'Dura 3 notti',
    daysCovered: 'Domenica sera · Lunedì sera · Martedì sera',
    changeTiming: 'Metti la federa pulita Domenica sera dopo la doccia.'
  },
  {
    pillowcase: 'Federa 2',
    nightsCount: 'Dura 2 notti',
    daysCovered: 'Mercoledì sera · Giovedì sera',
    changeTiming: 'CAMBIO Mercoledì sera subito dopo la doccia post-palestra (Pull).'
  },
  {
    pillowcase: 'Federa 3',
    nightsCount: 'Dura 2 notti',
    daysCovered: 'Venerdì sera · Sabato sera',
    changeTiming: 'CAMBIO Venerdì sera subito dopo la doccia post-palestra (Gambe).'
  }
];

export const DEFAULT_FREE_TIME_ACTIVITIES: FreeTimeActivity[] = [
  {
    id: 'ft_morning_mewing',
    title: 'Tutti gli esercizi di Mewing (lingua, suction hold, deglutizione)',
    durationMinutes: 15,
    dayFilter: 'all',
    targetSlot: 'morning_mewing',
    notes: 'In piedi subito dopo esserti vestito pesante alle 06:00.',
    autoStartWhenFreeOpens: false,
    completedDates: []
  },
  {
    id: 'ft_morning_lymph_ice',
    title: 'Detersione viso, massaggio linfatico & ghiaccio',
    durationMinutes: 15,
    dayFilter: 'all',
    targetSlot: 'morning_mewing',
    notes: 'Drenaggio leggero + crioterapia rapida in piedi nella fascia 06:15 – 06:30.',
    autoStartWhenFreeOpens: false,
    completedDates: []
  },
  {
    id: 'ft_morning_hair',
    title: 'Passaggio rapido mani nei capelli (no doccia mattina)',
    durationMinutes: 15,
    dayFilter: 'all',
    targetSlot: 'morning_mewing',
    notes: 'Niente doccia al mattino: sistema la piega con le mani entro le 06:45 prima dei passi e del cane.',
    autoStartWhenFreeOpens: false,
    completedDates: []
  },
  {
    id: 'ft_afternoon_stretch',
    title: 'Stretching completo (8 esercizi mobilità)',
    durationMinutes: 10,
    dayFilter: 'rest_days',
    targetSlot: 'afternoon_posture',
    notes: 'Parte alle 16:15 appena finiti i compiti (Martedì, Giovedì e Sabato).',
    autoStartWhenFreeOpens: false,
    completedDates: []
  },
  {
    id: 'ft_afternoon_posture',
    title: 'Esercizi per la Postura (chin tucks, spalle & dorso)',
    durationMinutes: 10,
    dayFilter: 'rest_days',
    targetSlot: 'afternoon_posture',
    notes: 'Subito dopo lo stretching nella fascia 16:25 – 16:35.',
    autoStartWhenFreeOpens: false,
    completedDates: []
  },
  {
    id: 'ft_afternoon_stretch_sat',
    title: 'Stretching + Esercizi Postura (20 min Sabato)',
    durationMinutes: 20,
    dayFilter: 6,
    targetSlot: 'afternoon_posture',
    notes: 'Da completare nel primo pomeriggio (12:30 – 16:00) prima dello stacco.',
    autoStartWhenFreeOpens: false,
    completedDates: []
  },
  {
    id: 'ft_brother',
    title: 'Tempo di qualità con tuo fratello',
    durationMinutes: 30,
    dayFilter: 'all',
    targetSlot: 'free_time',
    notes: 'Gioco, chiacchiere o momento insieme senza telefono.',
    autoStartWhenFreeOpens: false,
    completedDates: []
  },
  {
    id: 'ft_neck_iso',
    title: 'Routine collo / isometrie (se non fatte prima)',
    durationMinutes: 15,
    dayFilter: 'weekdays',
    targetSlot: 'free_time',
    notes: 'Solo se saltate prima di cena; movimenti lenti e controllati.',
    autoStartWhenFreeOpens: false,
    completedDates: []
  },
  {
    id: 'ft_chill_evening',
    title: 'Svago, serie o relax pre-sonno',
    durationMinutes: 45,
    dayFilter: 'weekdays',
    targetSlot: 'free_time',
    notes: 'Spegni gli schermi 10–15 min prima delle 21:30.',
    autoStartWhenFreeOpens: false,
    completedDates: []
  },
  {
    id: 'ft_weekend_friends',
    title: 'Uscita / Distacco totale con gli amici',
    durationMinutes: 120,
    dayFilter: 'weekend',
    targetSlot: 'free_time',
    notes: 'Passi già chiusi: zero pensieri su schede o cardio extra.',
    autoStartWhenFreeOpens: false,
    completedDates: []
  }
];

export function matchesFreeTimeDayFilter(
  filter: FreeTimeDayFilter,
  dayIndex: WeekdayIndex
): boolean {
  if (filter === 'all') return true;
  if (filter === 'weekdays') return dayIndex >= 1 && dayIndex <= 5;
  if (filter === 'gym_days') return dayIndex === 1 || dayIndex === 3 || dayIndex === 5;
  if (filter === 'rest_days') return dayIndex === 2 || dayIndex === 4;
  if (filter === 'weekend') return dayIndex === 0 || dayIndex === 6;
  return filter === dayIndex;
}

export function getFreeTimeFilterLabel(filter: FreeTimeDayFilter): string {
  switch (filter) {
    case 'all':
      return 'Tutti i giorni';
    case 'weekdays':
      return 'Lun – Ven';
    case 'gym_days':
      return 'Lun · Mer · Ven';
    case 'rest_days':
      return 'Mar · Gio';
    case 'weekend':
      return 'Sab · Dom';
    case 1:
      return 'Solo Lunedì';
    case 2:
      return 'Solo Martedì';
    case 3:
      return 'Solo Mercoledì';
    case 4:
      return 'Solo Giovedì';
    case 5:
      return 'Solo Venerdì';
    case 6:
      return 'Solo Sabato';
    case 0:
      return 'Solo Domenica';
  }
}

export function parseClockToMinutes(hhmm: string | undefined | null): number | null {
  if (!hhmm) return null;
  const m = /^(\d{2}):(\d{2})$/.exec(hhmm.trim());
  if (!m) return null;
  const h = parseInt(m[1], 10);
  const mins = parseInt(m[2], 10);
  if (h < 0 || h > 23 || mins < 0 || mins > 59) return null;
  return h * 60 + mins;
}

export function formatMinutesAsClock(totalMins: number): string {
  const normalized = ((Math.round(totalMins) % 1440) + 1440) % 1440;
  const h = Math.floor(normalized / 60);
  const m = normalized % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function formatMinutesAsDuration(totalMins: number): string {
  const safe = Math.max(0, Math.round(totalMins));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  if (h === 0) return `${m} min`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

export function formatSecondsClock(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  if (h > 0) {
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/**
 * Computes extra unlocked free-time minutes gained by pressing "Inizia Riposo"
 * earlier than the scheduled free-time start (up to bedtime).
 */
export function computeEarlyUnlockBonusMinutes(
  profile: DayRoutineProfile,
  unlockTimeHhMm: string | undefined
): number {
  const rawMin = parseClockToMinutes(unlockTimeHhMm);
  if (rawMin === null) return 0;

  const firstBlockStart = profile.blocks[0]?.startMin ?? 360;
  const unlockedAtMin = rawMin < firstBlockStart ? rawMin + 1440 : rawMin;
  if (unlockedAtMin >= profile.freeTimeWindowEndMin) return 0;

  return Math.max(0, profile.freeTimeWindowStartMin - unlockedAtMin);
}

export interface LiveDayStatus {
  currentBlock: RoutineScheduleBlock | null;
  nextBlock: RoutineScheduleBlock | null;
  isSleepingNow: boolean;
  isInFreeTimeNow: boolean;
  hasFreeTimePassedToday: boolean;
  currentFreeEndMin: number | null;
  nextFreeStartMin: number | null;
  remainingMinutesRightNow: number;
  totalRemainingFreeMinutesToday: number;
  secondsRemainingInCurrentBlock: number;
  currentBlockProgressPct: number;
  secondsUntilFreeTimeStarts: number | null;
  secondsRemainingInFreeTime: number | null;
  totalRemainingFreeSecondsToday: number;
}

export function computeLiveDayStatus(
  profile: DayRoutineProfile,
  nowDate: Date,
  todayEarlyUnlockHhMm?: string
): LiveDayStatus {
  const nowMinutes = nowDate.getHours() * 60 + nowDate.getMinutes();
  const nowSecTotal = nowMinutes * 60 + nowDate.getSeconds();

  const firstBlockStart = profile.blocks[0]?.startMin ?? 360;
  // Handle post-midnight hours before wake-up (e.g. 00:00..05:59 on weekdays, 00:00..08:59 on Sunday)
  const effectiveSecTotal =
    nowMinutes < firstBlockStart ? nowSecTotal + 1440 * 60 : nowSecTotal;

  let currentBlock: RoutineScheduleBlock | null = null;
  let nextBlock: RoutineScheduleBlock | null = null;

  for (let i = 0; i < profile.blocks.length; i += 1) {
    const b = profile.blocks[i];
    const bStartSec = b.startMin * 60;
    const bEndSec = b.endMin * 60;
    if (effectiveSecTotal >= bStartSec && effectiveSecTotal < bEndSec) {
      currentBlock = b;
      nextBlock = profile.blocks[(i + 1) % profile.blocks.length] || null;
      break;
    }
  }

  if (!currentBlock && profile.blocks.length > 0) {
    currentBlock = profile.blocks[profile.blocks.length - 1];
    nextBlock = profile.blocks[0];
  }

  const startSec = (currentBlock?.startMin ?? 0) * 60;
  const endSec = (currentBlock?.endMin ?? 60) * 60;
  const bedtimeSec = profile.freeTimeWindowEndMin * 60;

  // Check if user tapped "Inizia Riposo" early today (runs independently until bedtime)
  const rawEarlyMin = parseClockToMinutes(todayEarlyUnlockHhMm);
  const earlyUnlockMin =
    rawEarlyMin !== null
      ? rawEarlyMin < firstBlockStart
        ? rawEarlyMin + 1440
        : rawEarlyMin
      : null;
  const earlyRestStartSec =
    earlyUnlockMin !== null && earlyUnlockMin < profile.freeTimeWindowEndMin
      ? earlyUnlockMin * 60
      : null;

  const unlockedNow =
    earlyRestStartSec !== null &&
    effectiveSecTotal >= earlyRestStartSec &&
    effectiveSecTotal < bedtimeSec;

  const isInFreeTimeNow =
    (Boolean(currentBlock?.isFreeTime) || unlockedNow) && effectiveSecTotal < bedtimeSec;

  const activeStartSec = unlockedNow && earlyRestStartSec !== null ? earlyRestStartSec : startSec;
  const activeEndSec = unlockedNow ? bedtimeSec : endSec;
  const spanSec = Math.max(60, activeEndSec - activeStartSec);
  const secondsRemainingInCurrentBlock = Math.max(0, endSec - effectiveSecTotal);
  const currentBlockProgressPct = Math.min(
    100,
    Math.max(0, Math.round(((effectiveSecTotal - activeStartSec) / spanSec) * 100))
  );

  // Compute remaining free time in the CURRENT free window AND total remaining free time today
  const freeBlocks = profile.blocks.filter((b) => b.isFreeTime);
  let secondsUntilFreeTimeStarts: number | null = null;
  let secondsRemainingInFreeTime: number | null = null;
  let currentFreeEndMin: number | null = null;
  let nextFreeStartMin: number | null = null;

  if (isInFreeTimeNow) {
    if (unlockedNow) {
      currentFreeEndMin = profile.freeTimeWindowEndMin;
      secondsRemainingInFreeTime = Math.max(0, bedtimeSec - effectiveSecTotal);
    } else if (currentBlock?.isFreeTime) {
      currentFreeEndMin = currentBlock.endMin;
      secondsRemainingInFreeTime = secondsRemainingInCurrentBlock;
    }
  } else {
    for (const fb of freeBlocks) {
      const fbStartSec = fb.startMin * 60;
      if (effectiveSecTotal < fbStartSec) {
        nextFreeStartMin = fb.startMin;
        secondsUntilFreeTimeStarts = fbStartSec - effectiveSecTotal;
        break;
      }
    }
  }

  let totalRemainingFreeSecondsToday = 0;
  if (unlockedNow) {
    totalRemainingFreeSecondsToday = Math.max(0, bedtimeSec - effectiveSecTotal);
  } else {
    for (const fb of freeBlocks) {
      const overlapStart = Math.max(effectiveSecTotal, fb.startMin * 60);
      const overlapEnd = fb.endMin * 60;
      if (overlapEnd > overlapStart) {
        totalRemainingFreeSecondsToday += overlapEnd - overlapStart;
      }
    }
  }

  const remainingMinutesRightNow =
    secondsRemainingInFreeTime !== null && secondsRemainingInFreeTime > 0
      ? Math.ceil(secondsRemainingInFreeTime / 60)
      : 0;
  const totalRemainingFreeMinutesToday =
    totalRemainingFreeSecondsToday > 0 ? Math.ceil(totalRemainingFreeSecondsToday / 60) : 0;
  const hasFreeTimePassedToday =
    !isInFreeTimeNow && totalRemainingFreeSecondsToday === 0;

  return {
    currentBlock,
    nextBlock,
    isSleepingNow: currentBlock?.category === 'sleep',
    isInFreeTimeNow,
    hasFreeTimePassedToday,
    currentFreeEndMin,
    nextFreeStartMin,
    remainingMinutesRightNow,
    totalRemainingFreeMinutesToday,
    secondsRemainingInCurrentBlock,
    currentBlockProgressPct,
    secondsUntilFreeTimeStarts,
    secondsRemainingInFreeTime,
    totalRemainingFreeSecondsToday
  };
}

export interface AutoScheduledSubSlot {
  activity: FreeTimeActivity;
  targetSlot: RoutineTargetSlot;
  startMin: number;
  endMin: number;
  timeRangeLabel: string;
  status: 'completed_by_clock' | 'active_now' | 'upcoming';
  remainingSeconds: number;
  remainingMinutes: number;
}

export function getActivityTargetSlot(activity: FreeTimeActivity): RoutineTargetSlot {
  return activity.targetSlot ?? 'free_time';
}

export function getTargetSlotLabel(slot: RoutineTargetSlot): string {
  switch (slot) {
    case 'morning_mewing':
      return 'Mattina Mewing & Viso (06:00–06:45)';
    case 'afternoon_posture':
      return 'Stretching & Postura (16:15)';
    case 'free_time':
      return 'Tempo Libero / Riposo';
  }
}

export function getBlockTargetSlot(
  profile: DayRoutineProfile,
  block: RoutineScheduleBlock | null
): RoutineTargetSlot | null {
  if (!block) return null;
  if (block.category === 'morning') return 'morning_mewing';
  if (block.category === 'posture') return 'afternoon_posture';
  if (block.isFreeTime) return 'free_time';
  if (profile.dayIndex === 6 && block.id === 'd6_close_all') return 'afternoon_posture';
  return null;
}

/**
 * Automatically maps every activity assigned to a slot (`morning_mewing`,
 * `afternoon_posture`, `free_time`) into sequential real-clock time intervals
 * inside the day's matching block, and computes what is active right now
 * based purely on the device clock.
 */
export function computeAutoScheduledSubSlots(
  profile: DayRoutineProfile,
  activities: FreeTimeActivity[],
  targetSlot: RoutineTargetSlot,
  nowDate: Date,
  todayEarlyUnlockHhMm?: string
): {
  windowStartMin: number;
  windowEndMin: number;
  items: AutoScheduledSubSlot[];
  activeItem: AutoScheduledSubSlot | null;
  nextItem: AutoScheduledSubSlot | null;
} {
  // Determine window start & end for the requested slot on this day
  let anchorBlock: RoutineScheduleBlock | undefined;
  if (targetSlot === 'morning_mewing') {
    anchorBlock = profile.blocks.find((b) => b.category === 'morning');
  } else if (targetSlot === 'afternoon_posture') {
    anchorBlock = profile.blocks.find((b) => b.category === 'posture');
  } else {
    anchorBlock = profile.blocks.find((b) => b.isFreeTime);
  }

  let windowStartMin = anchorBlock?.startMin ?? profile.freeTimeWindowStartMin;
  let windowEndMin = anchorBlock?.endMin ?? profile.freeTimeWindowEndMin;

  // If early-unlocked today on free_time, check if we are currently inside the unlocked window
  const nowMinutes = nowDate.getHours() * 60 + nowDate.getMinutes();
  const nowSecTotal = nowMinutes * 60 + nowDate.getSeconds();
  const firstBlockStart = profile.blocks[0]?.startMin ?? 360;
  const effectiveSecTotal =
    nowMinutes < firstBlockStart ? nowSecTotal + 1440 * 60 : nowSecTotal;

  if (targetSlot === 'free_time') {
    const activeFreeBlock = profile.blocks.find(
      (b) => b.isFreeTime && effectiveSecTotal >= b.startMin * 60 && effectiveSecTotal < b.endMin * 60
    );
    const rawEarlyMin = parseClockToMinutes(todayEarlyUnlockHhMm);
    const earlyUnlockMin =
      rawEarlyMin !== null
        ? rawEarlyMin < firstBlockStart
          ? rawEarlyMin + 1440
          : rawEarlyMin
        : null;
    if (
      earlyUnlockMin !== null &&
      earlyUnlockMin < profile.freeTimeWindowEndMin &&
      effectiveSecTotal >= earlyUnlockMin * 60 &&
      effectiveSecTotal < profile.freeTimeWindowEndMin * 60
    ) {
      windowStartMin = Math.min(profile.freeTimeWindowStartMin, earlyUnlockMin);
      windowEndMin = profile.freeTimeWindowEndMin;
    } else if (activeFreeBlock) {
      windowStartMin = activeFreeBlock.startMin;
      windowEndMin = activeFreeBlock.endMin;
    } else {
      const upcomingFree = profile.blocks.find(
        (b) => b.isFreeTime && effectiveSecTotal < b.endMin * 60
      );
      if (upcomingFree) {
        windowStartMin = upcomingFree.startMin;
        windowEndMin = upcomingFree.endMin;
      } else if (anchorBlock) {
        windowStartMin = anchorBlock.startMin;
        windowEndMin = anchorBlock.endMin;
      }
    }
  }

  const slotActivities = activities.filter(
    (a) =>
      getActivityTargetSlot(a) === targetSlot &&
      matchesFreeTimeDayFilter(a.dayFilter, profile.dayIndex)
  );

  const items: AutoScheduledSubSlot[] = [];
  let cursorMin = windowStartMin;

  for (const act of slotActivities) {
    if (cursorMin >= windowEndMin) {
      // Beyond the real-clock boundary (e.g. past 21:30 bedtime)
      items.push({
        activity: act,
        targetSlot,
        startMin: windowEndMin,
        endMin: windowEndMin,
        timeRangeLabel: `Oltre ${formatMinutesAsClock(windowEndMin)}`,
        status: effectiveSecTotal >= windowEndMin * 60 ? 'completed_by_clock' : 'upcoming',
        remainingSeconds: 0,
        remainingMinutes: 0
      });
      continue;
    }

    const startMin = cursorMin;
    const endMin = Math.min(windowEndMin, startMin + Math.max(1, act.durationMinutes));
    cursorMin = endMin;

    const startSec = startMin * 60;
    const endSec = endMin * 60;

    let status: AutoScheduledSubSlot['status'] = 'upcoming';
    let remainingSeconds = endSec - startSec;

    if (effectiveSecTotal >= endSec) {
      status = 'completed_by_clock';
      remainingSeconds = 0;
    } else if (effectiveSecTotal >= startSec && effectiveSecTotal < endSec) {
      status = 'active_now';
      remainingSeconds = endSec - effectiveSecTotal;
    }

    items.push({
      activity: act,
      targetSlot,
      startMin,
      endMin,
      timeRangeLabel: `${formatMinutesAsClock(startMin)} – ${formatMinutesAsClock(endMin)}`,
      status,
      remainingSeconds,
      remainingMinutes: remainingSeconds > 0 ? Math.ceil(remainingSeconds / 60) : 0
    });
  }

  const activeItem = items.find((i) => i.status === 'active_now') || null;
  const nextItem = items.find((i) => i.status === 'upcoming') || null;

  return {
    windowStartMin,
    windowEndMin,
    items,
    activeItem,
    nextItem
  };
}


