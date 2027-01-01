export type NavTab = 'home' | 'checklist' | 'lookmaxing' | 'note';

export interface UserNote {
  id: string;
  title: string;
  date: string;
  category: 'asimmetria' | 'percorso' | 'allenamento' | 'dieta' | 'mentale' | 'generale' | 'postura';
  content: string;
  isPinned?: boolean;
}

export interface PostureComparisonData {
  normalPhotoUrl: string;
  normalPhotoUrl2?: string;
  goodPhotoUrl: string;
  goodPhotoUrl2?: string;
  updatedAt?: string;
  notes?: string;
}

export interface LogEntry {
  id: string;
  timestamp: string;
  type: 'info' | 'success' | 'warn' | 'error' | 'fallback';
  message: string;
  details?: any;
}

export interface UploadResult {
  url: string;
  provider: 'firebase' | 'express-local' | 'imgur' | 'pixeldrain' | 'tmpfiles' | 'unsplash-fallback';
  timeTakenMs: number;
  message: string;
}

export interface WaterLog {
  currentLiters: number;
  targetLiters: number;
  history: { time: string; amount: number }[];
}

export interface ChecklistItem {
  id: string;
  title: string;
  subtitle?: string;
  category: 'sleep' | 'hydration' | 'skincare' | 'hair' | 'face' | 'posture' | 'eyes' | 'diet' | 'fitness' | 'routine' | 'steps';
  completed: boolean;
  timeCompleted?: string;
  isCustom?: boolean;
  /** 0 = Domenica, 1 = Lunedì ... 6 = Sabato. Se omesso = valido tutti i giorni. */
  activeDaysOfWeek?: number[];
  accent?: 'blue' | 'cyan';
  /** Se true, non aumenta il totale giornaliero (es. resta 11), ma se spuntata viene comunque conteggiata. */
  isOptional?: boolean;
}

export type HabitHistoryMap = Record<string, Record<string, boolean>>;

export interface ProgressPhoto {
  id: string;
  date: string;
  title: string;
  url: string;
  provider: string;
  category: 'mewing' | 'posture' | 'eyes' | 'skin' | 'general';
  notes?: string;
}

export interface MediaLink {
  id: string;
  title: string;
  url: string;
  platform: 'tiktok' | 'youtube' | 'instagram' | 'image' | 'other';
  embedUrl?: string;
  category: 'mewing' | 'posture' | 'eyes' | 'skincare' | 'store' | 'general';
  description?: string;
  addedAt: string;
}

export interface StoreProductVideo {
  id: string;
  title: string;
  productName: string;
  price?: string;
  videoUrl: string;
  embedUrl?: string;
  thumbnailUrl?: string;
  platform: 'tiktok' | 'youtube' | 'other';
  category: 'skincare' | 'posture' | 'mewing' | 'fitness' | 'lifestyle';
  shopLink: string;
  badge?: string;
  highlights: string[];
  conversionCta: string;
}

export type ShavingAngle = 'left' | 'front' | 'right';

export interface ShavingPhotoSlot {
  id?: string;
  dataUrl: string;
  uploadedAtIso: string;
  dayLabel: string;
  dateStr: string;
  timeStr: string;
  caption?: string;
}

export interface ShavingAnglePhotos {
  before?: ShavingPhotoSlot;
  after?: ShavingPhotoSlot;
  beforeList?: ShavingPhotoSlot[];
  afterList?: ShavingPhotoSlot[];
}

export interface ShavingExtraShot {
  id: string;
  label: string;
  beforeList: ShavingPhotoSlot[];
  afterList: ShavingPhotoSlot[];
}

export interface ShavingSession {
  id: string;
  createdAtIso: string;
  updatedAtIso: string;
  dayLabel: string;
  dateStr: string;
  timeStr: string;
  title: string;
  notes?: string;
  photos: {
    left: ShavingAnglePhotos;
    front: ShavingAnglePhotos;
    right: ShavingAnglePhotos;
  };
  extraShots?: ShavingExtraShot[];
}

export interface ShavingBackupBundle {
  app: 'glowup-peli-incarniti-backup';
  version: 1;
  exportedAtIso: string;
  sessions: ShavingSession[];
}

export type WeekdayIndex = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export type RoutineBlockCategory =
  | 'morning'
  | 'steps'
  | 'school'
  | 'study'
  | 'gym'
  | 'posture'
  | 'meal'
  | 'free'
  | 'sleep';

export interface RoutineTimerPreset {
  label: string;
  minutes: number;
}

export interface RoutineScheduleBlock {
  id: string;
  startMin: number;
  endMin: number;
  timeLabel: string;
  durationLabel: string;
  title: string;
  focusBadge?: string;
  category: RoutineBlockCategory;
  notes: string;
  highlights?: string[];
  isFreeTime?: boolean;
  isEarlyUnlockable?: boolean;
  presetTimers?: RoutineTimerPreset[];
}

export interface PillowcaseDayRule {
  pillowcaseName: string;
  durationLabel: string;
  nightProgress: string;
  isChangeDay: boolean;
  actionText: string;
}

export interface DayRoutineProfile {
  dayIndex: WeekdayIndex;
  shortLabel: string;
  fullLabel: string;
  groupTag: string;
  gymFocus?: string;
  baseFreeTimeMinutes: number;
  freeTimeSummary: string;
  freeTimeWindowStartMin: number;
  freeTimeWindowEndMin: number;
  maxExtraUnlockMinutes: number;
  blocks: RoutineScheduleBlock[];
  importantNote?: string;
  pillowcaseRule?: PillowcaseDayRule;
}

export type FreeTimeDayFilter =
  | 'all'
  | 'weekdays'
  | 'gym_days'
  | 'rest_days'
  | 'weekend'
  | WeekdayIndex;

export type RoutineTargetSlot = 'morning_mewing' | 'afternoon_posture' | 'free_time';

export interface FreeTimeActivity {
  id: string;
  title: string;
  durationMinutes: number;
  dayFilter: FreeTimeDayFilter;
  targetSlot?: RoutineTargetSlot;
  notes?: string;
  autoStartWhenFreeOpens?: boolean;
  completedDates?: string[];
}

export interface ActiveRoutineTimer {
  id: string;
  label: string;
  sourceType: 'block' | 'activity' | 'auto_free';
  sourceId: string;
  durationSec: number;
  remainingSec: number;
  isRunning: boolean;
  startedAtMs: number | null;
  endAtMs: number | null;
}

export interface RoutinePlannerState {
  activities: FreeTimeActivity[];
  earlyUnlocks: Record<string, string>;
  autoTimerEnabled: boolean;
  activeTimer: ActiveRoutineTimer | null;
}

export interface StepLapPreset {
  id: string;
  name: string;
  steps: number;
  secondsPerLap?: number;
  createdAtIso?: string;
}

export interface StepLapsState {
  targetSteps: number;
  stepsPerLap: number;
  lapsDone: number;
  extraSteps?: number;
  blockSteps?: number;
  secondsPerLap?: number;
  activePresetId: string | null;
  presets: StepLapPreset[];
}

export interface SleepEntry {
  dateIso: string;
  /** Epoch ms di quando sei andato a dormire (es. ultima apertura app la sera/notte o orario impostato). */
  sleepStartMs: number;
  /** Epoch ms della sveglia (es. prima apertura app al mattino o orario impostato). */
  wakeAtMs: number;
  /** Durata in minuti calcolata (0..1440). */
  durationMinutes: number;
  /** true se rilevato automaticamente dall'app. */
  isAutoDetected: boolean;
  /** true se l'orario è stato modificato o inserito manualmente. */
  isManual: boolean;
  /** Ultimo aggiornamento in epoch ms per il merge multi-dispositivo. */
  updatedAtMs: number;
}

export interface SleepLogState {
  targetMinutes: number;
  entries: Record<string, SleepEntry>;
}
