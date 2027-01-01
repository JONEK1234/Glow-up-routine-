import { ChecklistItem, ProgressPhoto, MediaLink, StoreProductVideo, WaterLog, UserNote, PostureComparisonData, HabitHistoryMap, RoutinePlannerState, StepLapPreset, StepLapsState, SleepLogState } from '../types';
import { DEFAULT_ROUTINE_START_ISO, getTodayLocalIso, normalizeChecklistBuiltInHabits } from './habitTracker';
import { notifyLocalStorageKeyChanged, refreshLocalStorageHash } from './cloudSync';
import { DEFAULT_FREE_TIME_ACTIVITIES } from '../data/weeklyRoutineData';
import { DEFAULT_SLEEP_TARGET_MINUTES, sanitizeSleepLogState } from './sleepTracker';

const STORAGE_KEYS = {
  WATER: 'glowup_water_log_v1',
  CHECKLIST: 'glowup_checklist_v2',
  CHECKLIST_DATE: 'glowup_checklist_date_v2',
  HABIT_HISTORY: 'glowup_habit_history_v1',
  CHECKLIST_ROUTINE_START: 'glowup_checklist_routine_start_v1',
  MEDS_HISTORY: 'glowup_meds_history_v1',
  RYAB_START_DATE: 'glowup_ryab_start_date_v1',
  PROGRESS_PHOTOS: 'glowup_photos_v1',
  MEDIA_LINKS: 'glowup_links_v1',
  STORE_PRODUCTS: 'glowup_store_v1',
  STREAK: 'glowup_streak_v1',
  ORDINE_START_DATE: 'glowup_ordine_start_date_v1',
  USER_NOTES: 'glowup_user_notes_v1',
  POSTURE_COMPARISON: 'glowup_posture_comparison_v1',
  ROUTINE_PLANNER: 'glowup_routine_planner_v1',
  STEP_LAPS: 'glowup_step_laps_v1',
  SLEEP_LOG: 'glowup_sleep_log_v1',
  SLEEP_LAST_SEEN: 'glowup_sleep_last_seen_v1'
};

export const DEFAULT_STEP_LAP_PRESETS: StepLapPreset[] = [
  { id: 'preset_casa', name: 'Giro casa', steps: 50 },
  { id: 'preset_villa', name: 'Giro villa', steps: 300, secondsPerLap: 360 }
];

export const INITIAL_CHECKLIST: ChecklistItem[] = [
  { id: 'h_sleep', title: '8+ ore di sonno', subtitle: 'Recupero notturno completo', category: 'sleep', completed: false },
  { id: 'h_water', title: 'Bere 2,5 L di acqua al giorno', subtitle: 'Idratazione costante', category: 'hydration', completed: false },
  { id: 'h_routine', title: 'Routine Mewing', subtitle: '25 min · Lingua sul palato, cervicale, chin tucks & deglutizione', category: 'routine', completed: false },
  { id: 'h_chewing_gum', title: 'Gomma da masticare', subtitle: 'Sessione max 10–15 min · focus 65% lato sinistro', category: 'routine', completed: false },
  { id: 'h_skincare', title: 'Skincare', subtitle: 'Cura viso mattina e sera', category: 'skincare', completed: false },
  { id: 'h_lymph', title: 'Massaggio linfatico', subtitle: 'Drenaggio e definizione viso', category: 'face', completed: false },
  { id: 'h_ice_routine', title: 'Routine ghiaccio', subtitle: 'Bottiglia fredda o cubo nel panno per sgonfiare', category: 'face', completed: false },
  { id: 'h_posture_stretch', title: 'Postura + Stretching', subtitle: 'Schiena dritta, spalle aperte & mobilità', category: 'posture', completed: false },
  { id: 'h_steps', title: '10.000 passi al giorno', subtitle: 'Movimento e ricomposizione', category: 'steps', completed: false },
  { id: 'h_diet', title: 'Alimentazione corretta', subtitle: 'Piano alimentare e deficit pulito', category: 'diet', completed: false },
  {
    id: 'h_gym',
    title: 'Palestra',
    subtitle: 'Valido solo Lunedì · Mercoledì · Venerdì',
    category: 'fitness',
    completed: false,
    activeDaysOfWeek: [1, 3, 5],
    accent: 'blue'
  },
  {
    id: 'h_cold_shower',
    title: 'Doccia fredda',
    subtitle: 'Opzionale (extra) · Non aumenta il totale, ma se spuntata conta',
    category: 'routine',
    completed: false,
    isOptional: true,
    accent: 'cyan'
  },
  {
    id: 'h_read_10_pages',
    title: 'Leggere almeno 10 pagine',
    subtitle: 'Lettura quotidiana (libro o testo)',
    category: 'routine',
    completed: false
  },
  {
    id: 'h_english_immersion',
    title: 'Inglese (video, lettura, ecc.)',
    subtitle: 'Guardare video, leggere libri e contenuti in lingua inglese',
    category: 'routine',
    completed: false,
    isOptional: true,
    accent: 'cyan'
  }
];

export const DEFAULT_STORE_PRODUCTS: StoreProductVideo[] = [
  {
    id: 'sp1',
    title: 'Guida Video: Roller Facciale & Guasha per Depuffing',
    productName: 'Kit Guasha & Roller in Ossidiana',
    price: '€24.90',
    videoUrl: 'https://www.youtube.com/watch?v=17Ily34XJbE',
    embedUrl: 'https://www.youtube.com/embed/17Ily34XJbE',
    platform: 'youtube',
    category: 'skincare',
    shopLink: 'https://example.com/shop/guasha-kit',
    badge: '🔥 Best Seller',
    highlights: [
      'Drenaggio linfatico facciale immediato',
      'Definizione mascella e riduzione gonfiore',
      'Pietra di ossidiana naturale rinfrescante'
    ],
    conversionCta: 'Acquista Ora - Sconto 20%'
  },
  {
    id: 'sp2',
    title: 'Correttore Ergonomico Postura & Fascia Chin Tuck',
    productName: 'Supporto Posturale Neoprene Pro',
    price: '€29.99',
    videoUrl: 'https://www.youtube.com/watch?v=g-7ZW23S9_M',
    embedUrl: 'https://www.youtube.com/embed/g-7ZW23S9_M',
    platform: 'youtube',
    category: 'posture',
    shopLink: 'https://example.com/shop/posture-corrector',
    badge: '⭐ Consigliato Postura',
    highlights: [
      'Corregge la sindrome della testa in avanti',
      'Materiale traspirante ed invisibile sotto i vestiti',
      'Allena la memoria muscolare dorsale'
    ],
    conversionCta: 'Scopri di Più & Ordina'
  },
  {
    id: 'sp3',
    title: 'Masticatore Jawline Trainer Alimentare Certificato',
    productName: 'Jawline Exerciser Dual-Resistance',
    price: '€19.95',
    videoUrl: 'https://www.youtube.com/watch?v=0k73H3tW0K4',
    embedUrl: 'https://www.youtube.com/embed/0k73H3tW0K4',
    platform: 'youtube',
    category: 'mewing',
    shopLink: 'https://example.com/shop/jawline-trainer',
    badge: '💪 Risultati in 30 Giorni',
    highlights: [
      'Silicone di grado medico senza BPA',
      'Rafforza il muscolo massetere in 15 min/giorno',
      'Include custodia igienica da viaggio'
    ],
    conversionCta: 'Acquista Ora - Spedizione Rapida'
  }
];

export const DEFAULT_MEDIA_LINKS: MediaLink[] = [
  {
    id: 'm1',
    title: 'Tutorial Esecuzione Corretta Mewing & Tongue Posture',
    url: 'https://www.youtube.com/watch?v=MIn4x7Cylp4',
    platform: 'youtube',
    embedUrl: 'https://www.youtube.com/embed/MIn4x7Cylp4',
    category: 'mewing',
    description: 'Guida passo passo per posizionare la parte posteriore della lingua sul palato.',
    addedAt: new Date().toLocaleDateString('it-IT')
  },
  {
    id: 'm2',
    title: 'Chin Tucks & Neck Curls per Eliminare il Doppio Mento',
    url: 'https://www.youtube.com/watch?v=48S8N66Xf04',
    platform: 'youtube',
    embedUrl: 'https://www.youtube.com/embed/48S8N66Xf04',
    category: 'posture',
    description: 'Dimostrazione pratica per allineare il collo ed eliminare la postura da schermo.',
    addedAt: new Date().toLocaleDateString('it-IT')
  },
  {
    id: 'm3',
    title: 'Esercizi Orbicolari e Metodo Cucchiai Freddi per lo Sguardo',
    url: 'https://www.youtube.com/watch?v=1E4H4qC6g2s',
    platform: 'youtube',
    embedUrl: 'https://www.youtube.com/embed/1E4H4qC6g2s',
    category: 'eyes',
    description: 'Massaggio ed allenamento perioculare per decontrarre lo sguardo e ridurre occhiaie.',
    addedAt: new Date().toLocaleDateString('it-IT')
  }
];

export const INITIAL_PROGRESS_PHOTOS: ProgressPhoto[] = [
  {
    id: 'p1',
    date: new Date().toLocaleDateString('it-IT'),
    title: 'Foto Base Giorno 1 - Postura e Mascella',
    url: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=800&q=80',
    provider: 'unsplash-placeholder',
    category: 'mewing',
    notes: 'Foto di riferimento iniziale per verificare progressi mascella e simmetria.'
  }
];

export const storageHelper = {
  // Water Log
  getWaterLog: (): WaterLog => {
    try {
      const data = localStorage.getItem(STORAGE_KEYS.WATER);
      if (data) return JSON.parse(data);
    } catch (e) {}
    return { currentLiters: 0, targetLiters: 2.5, history: [] };
  },
  saveWaterLog: (log: WaterLog) => {
    try {
      localStorage.setItem(STORAGE_KEYS.WATER, JSON.stringify(log));
      notifyLocalStorageKeyChanged('WATER', STORAGE_KEYS.WATER);
    } catch (e) {}
  },

  // Checklist with daily auto-reset logic (local date + synced with multi-day history)
  getChecklist: (): { items: ChecklistItem[]; date: string } => {
    const today = getTodayLocalIso();
    const savedDate = localStorage.getItem(STORAGE_KEYS.CHECKLIST_DATE);
    const history = storageHelper.getHabitHistory();
    const todayRecord = history[today] || {};

    try {
      const data = localStorage.getItem(STORAGE_KEYS.CHECKLIST);
      if (data) {
        const loadedItems: ChecklistItem[] = JSON.parse(data);
        if (Array.isArray(loadedItems) && loadedItems.length > 0) {
          const synced = normalizeChecklistBuiltInHabits(loadedItems, history, today, {
            preserveTodayFromSaved: true,
            savedDate
          });

          if (savedDate !== today) {
            localStorage.setItem(STORAGE_KEYS.CHECKLIST_DATE, today);
            localStorage.setItem(STORAGE_KEYS.CHECKLIST, JSON.stringify(synced));
          } else {
            localStorage.setItem(STORAGE_KEYS.CHECKLIST, JSON.stringify(synced));
          }
          refreshLocalStorageHash('CHECKLIST', STORAGE_KEYS.CHECKLIST);
          return { items: synced, date: today };
        }
      }
    } catch (e) {}

    const initialSynced = INITIAL_CHECKLIST.map((item) => ({
      ...item,
      completed: Boolean(todayRecord[item.id])
    }));
    localStorage.setItem(STORAGE_KEYS.CHECKLIST_DATE, today);
    localStorage.setItem(STORAGE_KEYS.CHECKLIST, JSON.stringify(initialSynced));
    refreshLocalStorageHash('CHECKLIST', STORAGE_KEYS.CHECKLIST);
    return { items: initialSynced, date: today };
  },

  saveChecklist: (items: ChecklistItem[]) => {
    try {
      const today = getTodayLocalIso();
      localStorage.setItem(STORAGE_KEYS.CHECKLIST, JSON.stringify(items));
      localStorage.setItem(STORAGE_KEYS.CHECKLIST_DATE, today);
      notifyLocalStorageKeyChanged('CHECKLIST', STORAGE_KEYS.CHECKLIST);
    } catch (e) {}
  },

  // Multi-day Habit History (date ISO -> habitId -> boolean)
  getHabitHistory: (): HabitHistoryMap => {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.HABIT_HISTORY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') return parsed;
      }
    } catch (e) {}
    return {};
  },

  saveHabitHistory: (history: HabitHistoryMap) => {
    try {
      localStorage.setItem(STORAGE_KEYS.HABIT_HISTORY, JSON.stringify(history));
      notifyLocalStorageKeyChanged('HABIT_HISTORY', STORAGE_KEYS.HABIT_HISTORY);
    } catch (e) {}
  },

  getChecklistRoutineStartDate: (): string => {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.CHECKLIST_ROUTINE_START);
      if (raw && /^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
    } catch (e) {}
    return DEFAULT_ROUTINE_START_ISO;
  },

  saveChecklistRoutineStartDate: (dateIso: string) => {
    try {
      if (/^\d{4}-\d{2}-\d{2}$/.test(dateIso)) {
        localStorage.setItem(STORAGE_KEYS.CHECKLIST_ROUTINE_START, dateIso);
        notifyLocalStorageKeyChanged('CHECKLIST_ROUTINE_START', STORAGE_KEYS.CHECKLIST_ROUTINE_START);
      }
    } catch (e) {}
  },

  // Checklist Cura (Medicinali & Spray giornalieri)
  getMedsHistory: (): Record<string, Record<string, boolean | string>> => {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.MEDS_HISTORY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') return parsed;
      }
    } catch (e) {}
    return {};
  },

  saveMedsHistory: (history: Record<string, Record<string, boolean | string>>) => {
    try {
      localStorage.setItem(STORAGE_KEYS.MEDS_HISTORY, JSON.stringify(history));
      notifyLocalStorageKeyChanged('MEDS_HISTORY', STORAGE_KEYS.MEDS_HISTORY);
    } catch (e) {}
  },

  getRyabStartDate: (): string => {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.RYAB_START_DATE);
      if (raw && /^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
    } catch (e) {}
    return getTodayLocalIso();
  },

  saveRyabStartDate: (dateIso: string) => {
    try {
      if (/^\d{4}-\d{2}-\d{2}$/.test(dateIso)) {
        localStorage.setItem(STORAGE_KEYS.RYAB_START_DATE, dateIso);
        notifyLocalStorageKeyChanged('RYAB_START_DATE', STORAGE_KEYS.RYAB_START_DATE);
      }
    } catch (e) {}
  },

  // Photos
  getProgressPhotos: (): ProgressPhoto[] => {
    try {
      const data = localStorage.getItem(STORAGE_KEYS.PROGRESS_PHOTOS);
      if (data) return JSON.parse(data);
    } catch (e) {}
    return INITIAL_PROGRESS_PHOTOS;
  },
  saveProgressPhotos: (photos: ProgressPhoto[]) => {
    try {
      localStorage.setItem(STORAGE_KEYS.PROGRESS_PHOTOS, JSON.stringify(photos));
      notifyLocalStorageKeyChanged('PROGRESS_PHOTOS', STORAGE_KEYS.PROGRESS_PHOTOS);
    } catch (e) {}
  },

  // Media Links
  getMediaLinks: (): MediaLink[] => {
    try {
      const data = localStorage.getItem(STORAGE_KEYS.MEDIA_LINKS);
      if (data) return JSON.parse(data);
    } catch (e) {}
    return DEFAULT_MEDIA_LINKS;
  },
  saveMediaLinks: (links: MediaLink[]) => {
    try {
      localStorage.setItem(STORAGE_KEYS.MEDIA_LINKS, JSON.stringify(links));
      notifyLocalStorageKeyChanged('MEDIA_LINKS', STORAGE_KEYS.MEDIA_LINKS);
    } catch (e) {}
  },

  // Store Products
  getStoreProducts: (): StoreProductVideo[] => {
    try {
      const data = localStorage.getItem(STORAGE_KEYS.STORE_PRODUCTS);
      if (data) return JSON.parse(data);
    } catch (e) {}
    return DEFAULT_STORE_PRODUCTS;
  },
  saveStoreProducts: (products: StoreProductVideo[]) => {
    try {
      localStorage.setItem(STORAGE_KEYS.STORE_PRODUCTS, JSON.stringify(products));
      notifyLocalStorageKeyChanged('STORE_PRODUCTS', STORAGE_KEYS.STORE_PRODUCTS);
    } catch (e) {}
  },

  // Streak
  getStreak: (): number => {
    try {
      const val = localStorage.getItem(STORAGE_KEYS.STREAK);
      if (val) return parseInt(val, 10) || 1;
    } catch (e) {}
    return 1;
  },
  saveStreak: (streak: number) => {
    try {
      localStorage.setItem(STORAGE_KEYS.STREAK, streak.toString());
      notifyLocalStorageKeyChanged('STREAK', STORAGE_KEYS.STREAK);
    } catch (e) {}
  },

  // Ordine Start Date (1D Counter)
  getOrdineStartDate: (): string | null => {
    try {
      return localStorage.getItem(STORAGE_KEYS.ORDINE_START_DATE);
    } catch (e) {
      return null;
    }
  },
  saveOrdineStartDate: (dateIso: string | null) => {
    try {
      if (dateIso) {
        localStorage.setItem(STORAGE_KEYS.ORDINE_START_DATE, dateIso);
      } else {
        localStorage.removeItem(STORAGE_KEYS.ORDINE_START_DATE);
      }
      notifyLocalStorageKeyChanged('ORDINE_START_DATE', STORAGE_KEYS.ORDINE_START_DATE);
    } catch (e) {}
  },

  // User Notes
  getUserNotes: (): UserNote[] => {
    try {
      const data = localStorage.getItem(STORAGE_KEYS.USER_NOTES);
      if (data) return JSON.parse(data);
    } catch (e) {}
    return [];
  },
  saveUserNotes: (notes: UserNote[]) => {
    try {
      localStorage.setItem(STORAGE_KEYS.USER_NOTES, JSON.stringify(notes));
      notifyLocalStorageKeyChanged('USER_NOTES', STORAGE_KEYS.USER_NOTES);
    } catch (e) {}
  },

  // Posture Comparison (Normale vs Buona)
  getPostureComparison: (): PostureComparisonData => {
    try {
      const data = localStorage.getItem(STORAGE_KEYS.POSTURE_COMPARISON);
      if (data) return JSON.parse(data);
    } catch (e) {}
    return {
      normalPhotoUrl: '',
      normalPhotoUrl2: '',
      goodPhotoUrl: '',
      goodPhotoUrl2: '',
      notes: ''
    };
  },
  savePostureComparison: (data: PostureComparisonData) => {
    try {
      localStorage.setItem(STORAGE_KEYS.POSTURE_COMPARISON, JSON.stringify(data));
      notifyLocalStorageKeyChanged('POSTURE_COMPARISON', STORAGE_KEYS.POSTURE_COMPARISON);
    } catch (e) {}
  },

  // Weekly Routine & Free-Time Planner
  getRoutinePlannerState: (): RoutinePlannerState => {
    const fallback: RoutinePlannerState = {
      activities: DEFAULT_FREE_TIME_ACTIVITIES,
      earlyUnlocks: {},
      autoTimerEnabled: true,
      activeTimer: null
    };
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.ROUTINE_PLANNER);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        let activities = Array.isArray(parsed.activities)
          ? parsed.activities
          : DEFAULT_FREE_TIME_ACTIVITIES;

        // Backfill morning_mewing & afternoon_posture starter items if migrating from earlier v1 state
        const hasMorning = activities.some((a: any) => a?.targetSlot === 'morning_mewing');
        const hasPosture = activities.some((a: any) => a?.targetSlot === 'afternoon_posture');
        if (!hasMorning || !hasPosture) {
          const existingIds = new Set(activities.map((a: any) => a?.id));
          const missingDefaults = DEFAULT_FREE_TIME_ACTIVITIES.filter((def) => {
            if (existingIds.has(def.id)) return false;
            if (!hasMorning && def.targetSlot === 'morning_mewing') return true;
            if (!hasPosture && def.targetSlot === 'afternoon_posture') return true;
            return false;
          });
          activities = [...missingDefaults, ...activities];
        }

        // Discard any stale auto_* timer or already-expired timer so real clock always wins
        let activeTimer =
          parsed.activeTimer && typeof parsed.activeTimer === 'object' ? parsed.activeTimer : null;
        if (activeTimer) {
          const isLegacyAuto =
            typeof activeTimer.id === 'string' && activeTimer.id.startsWith('auto_');
          const isExpired =
            activeTimer.isRunning &&
            typeof activeTimer.endAtMs === 'number' &&
            activeTimer.endAtMs <= Date.now();
          if (isLegacyAuto || isExpired || activeTimer.remainingSec <= 0) {
            activeTimer = null;
          }
        }

        return {
          activities,
          earlyUnlocks:
            parsed.earlyUnlocks && typeof parsed.earlyUnlocks === 'object'
              ? parsed.earlyUnlocks
              : {},
          autoTimerEnabled:
            typeof parsed.autoTimerEnabled === 'boolean' ? parsed.autoTimerEnabled : true,
          activeTimer
        };
      }
    } catch (e) {}
    return fallback;
  },

  saveRoutinePlannerState: (state: RoutinePlannerState) => {
    try {
      localStorage.setItem(STORAGE_KEYS.ROUTINE_PLANNER, JSON.stringify(state));
      notifyLocalStorageKeyChanged('ROUTINE_PLANNER', STORAGE_KEYS.ROUTINE_PLANNER);
    } catch (e) {}
  },

  // Calcolo Giri Passi (Occasionale)
  getStepLapsState: (): StepLapsState => {
    const fallback: StepLapsState = {
      targetSteps: 10000,
      stepsPerLap: 50,
      lapsDone: 0,
      extraSteps: 0,
      blockSteps: 20,
      secondsPerLap: 0,
      activePresetId: 'preset_casa',
      presets: DEFAULT_STEP_LAP_PRESETS
    };
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.STEP_LAPS);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        const presets: StepLapPreset[] = Array.isArray(parsed.presets)
          ? parsed.presets
              .filter((p: any) => p && typeof p.id === 'string' && typeof p.name === 'string' && typeof p.steps === 'number' && p.steps >= 1)
              .map((p: any) => ({
                id: String(p.id).slice(0, 100),
                name: String(p.name).slice(0, 80),
                steps: Math.max(1, Math.min(50000, Math.round(p.steps))),
                secondsPerLap:
                  typeof p.secondsPerLap === 'number' && !Number.isNaN(p.secondsPerLap) && p.secondsPerLap > 0
                    ? Math.max(0, Math.min(86400, Math.round(p.secondsPerLap)))
                    : undefined,
                createdAtIso: typeof p.createdAtIso === 'string' ? p.createdAtIso : undefined
              }))
          : DEFAULT_STEP_LAP_PRESETS;
        return {
          targetSteps:
            typeof parsed.targetSteps === 'number' && !Number.isNaN(parsed.targetSteps)
              ? Math.max(100, Math.min(200000, Math.round(parsed.targetSteps)))
              : 10000,
          stepsPerLap:
            typeof parsed.stepsPerLap === 'number' && !Number.isNaN(parsed.stepsPerLap)
              ? Math.max(1, Math.min(50000, Math.round(parsed.stepsPerLap)))
              : 50,
          lapsDone:
            typeof parsed.lapsDone === 'number' && !Number.isNaN(parsed.lapsDone)
              ? Math.max(0, Math.min(50000, Math.round(parsed.lapsDone)))
              : 0,
          extraSteps:
            typeof parsed.extraSteps === 'number' && !Number.isNaN(parsed.extraSteps)
              ? Math.max(0, Math.min(200000, Math.round(parsed.extraSteps)))
              : 0,
          blockSteps:
            typeof parsed.blockSteps === 'number' && !Number.isNaN(parsed.blockSteps)
              ? Math.max(1, Math.min(50000, Math.round(parsed.blockSteps)))
              : 20,
          secondsPerLap:
            typeof parsed.secondsPerLap === 'number' && !Number.isNaN(parsed.secondsPerLap)
              ? Math.max(0, Math.min(86400, Math.round(parsed.secondsPerLap)))
              : 0,
          activePresetId:
            typeof parsed.activePresetId === 'string' && parsed.activePresetId
              ? parsed.activePresetId
              : null,
          presets: Array.isArray(parsed.presets) ? presets : DEFAULT_STEP_LAP_PRESETS
        };
      }
    } catch (e) {}
    return fallback;
  },

  saveStepLapsState: (state: StepLapsState) => {
    try {
      localStorage.setItem(STORAGE_KEYS.STEP_LAPS, JSON.stringify(state));
      notifyLocalStorageKeyChanged('STEP_LAPS', STORAGE_KEYS.STEP_LAPS);
    } catch (e) {}
  },

  // Log del Sonno (Sincronizzato)
  getSleepLog: (): SleepLogState => {
    const fallback: SleepLogState = {
      targetMinutes: DEFAULT_SLEEP_TARGET_MINUTES,
      entries: {}
    };
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.SLEEP_LOG);
      if (!raw) return fallback;
      return sanitizeSleepLogState(JSON.parse(raw));
    } catch (e) {
      return fallback;
    }
  },

  saveSleepLog: (state: SleepLogState) => {
    try {
      const clean = sanitizeSleepLogState(state);
      localStorage.setItem(STORAGE_KEYS.SLEEP_LOG, JSON.stringify(clean));
      notifyLocalStorageKeyChanged('SLEEP_LOG', STORAGE_KEYS.SLEEP_LOG);
    } catch (e) {}
  },

  // Timestamp locale dell'ultima attività nell'app (solo locale per non sprecare scritture cloud)
  getSleepLastSeenMs: (): number | null => {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.SLEEP_LAST_SEEN);
      if (!raw) return null;
      const num = Number(raw);
      return Number.isFinite(num) && num > 0 ? Math.round(num) : null;
    } catch {
      return null;
    }
  },

  setSleepLastSeenMs: (epochMs: number) => {
    try {
      if (Number.isFinite(epochMs) && epochMs > 0) {
        localStorage.setItem(STORAGE_KEYS.SLEEP_LAST_SEEN, String(Math.round(epochMs)));
      }
    } catch {}
  }
};


