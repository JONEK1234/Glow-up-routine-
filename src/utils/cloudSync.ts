import {
  User,
  onAuthStateChanged,
  signInWithPopup,
  signOut as firebaseSignOut
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  Unsubscribe
} from 'firebase/firestore';
import {
  auth,
  authPersistenceReady,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType
} from '../firebase';
import {
  ChecklistItem,
  HabitHistoryMap,
  PostureComparisonData,
  RoutinePlannerState,
  ShavingAngle,
  ShavingAnglePhotos,
  ShavingPhotoSlot,
  ShavingSession,
  UserNote,
  WaterLog
} from '../types';
import { DEFAULT_ROUTINE_START_ISO, getTodayLocalIso } from './habitTracker';
import { DEFAULT_FREE_TIME_ACTIVITIES } from '../data/weeklyRoutineData';
import { notifyAppDataUpdated } from './fullAppBackup';

export type SyncStatusKind =
  | 'local_only'
  | 'syncing'
  | 'synced'
  | 'offline_queued'
  | 'offline_ready'
  | 'error';

export interface SyncStatusSnapshot {
  status: SyncStatusKind;
  isAuthReady: boolean;
  isOnline: boolean;
  hasPendingWrites: boolean;
  pendingChangesCount: number;
  userEmail: string | null;
  userUid: string | null;
  lastSyncedAtIso: string | null;
  errorMessage: string | null;
}

export interface ShavingLocalBridge {
  getAllSessions: () => Promise<ShavingSession[]>;
  importSessions: (sessions: ShavingSession[]) => Promise<unknown>;
  deleteSession: (id: string) => Promise<void>;
}

interface PendingSyncOps {
  dirtySections: Record<string, number>;
  habitOps: Record<string, Record<string, { val: boolean; ts: number }>>;
  habitDayResets: Record<string, number>;
  medOps: Record<string, Record<string, { val: boolean | string; ts: number }>>;
  medDayResets: Record<string, number>;
  earlyUnlockOps: Record<string, { val: string | null; ts: number }>;
  deletedChecklistIds: Record<string, number>;
  deletedActivityIds: Record<string, number>;
  deletedNoteIds: Record<string, number>;
  pendingShavingUpsertIds: Record<string, number>;
  pendingShavingDeleteIds: Record<string, number>;
}

const SYNC_META_KEYS = {
  DEVICE_ID: 'glowup_sync_device_id_v1',
  LAST_LOCAL_EDIT_MS: 'glowup_sync_last_local_edit_ms_v1',
  LAST_REMOTE_APPLIED_MS: 'glowup_sync_last_remote_applied_ms_v1',
  LAST_REMOTE_DEVICE_ID: 'glowup_sync_last_remote_device_id_v1',
  APP_STATE_KNOWN_EXISTS: 'glowup_sync_appstate_exists_v1',
  PENDING_OPS: 'glowup_sync_pending_ops_v1'
};

const APP_DATA_STORAGE_KEYS = {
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
  ROUTINE_PLANNER: 'glowup_routine_planner_v1'
};

const APP_STATE_SECTION_ALIASES = [
  'WATER',
  'CHECKLIST',
  'HABIT_HISTORY',
  'CHECKLIST_ROUTINE_START',
  'MEDS_HISTORY',
  'RYAB_START_DATE',
  'PROGRESS_PHOTOS',
  'MEDIA_LINKS',
  'STORE_PRODUCTS',
  'STREAK',
  'ORDINE_START_DATE',
  'USER_NOTES',
  'ROUTINE_PLANNER'
] as const;

const POSTURE_SLOT_KEYS = [
  'normalPhotoUrl',
  'normalPhotoUrl2',
  'goodPhotoUrl',
  'goodPhotoUrl2'
] as const;

let isInitialized = false;
let applyingRemoteDepth = 0;
let currentUser: User | null = null;
let appStateDocKnownExists =
  typeof window !== 'undefined' &&
  window.localStorage?.getItem(SYNC_META_KEYS.APP_STATE_KNOWN_EXISTS) === 'true';
let appStateDebounceTimer: number | null = null;
let postureDebounceTimer: number | null = null;
let isPushingAppState = false;
let rerunAppStatePushAfter = false;
let isReconciling = false;
let lastReconcileCheckMs = 0;
let shavingBridge: ShavingLocalBridge | null = null;
let activeUnsubs: Unsubscribe[] = [];

const lastKnownHashes: Record<string, string> = {};
const uploadedPhotoIds = new Set<string>();
const knownPostureExistingSlots = new Set<string>();
const knownShavingSessionIds = new Set<string>();

function createEmptyPendingOps(): PendingSyncOps {
  return {
    dirtySections: {},
    habitOps: {},
    habitDayResets: {},
    medOps: {},
    medDayResets: {},
    earlyUnlockOps: {},
    deletedChecklistIds: {},
    deletedActivityIds: {},
    deletedNoteIds: {},
    pendingShavingUpsertIds: {},
    pendingShavingDeleteIds: {}
  };
}

function loadPendingOps(): PendingSyncOps {
  if (typeof window === 'undefined') return createEmptyPendingOps();
  try {
    const raw = window.localStorage.getItem(SYNC_META_KEYS.PENDING_OPS);
    if (!raw) return createEmptyPendingOps();
    const parsed = JSON.parse(raw) as Partial<PendingSyncOps>;
    return {
      dirtySections:
        parsed.dirtySections && typeof parsed.dirtySections === 'object' ? parsed.dirtySections : {},
      habitOps: parsed.habitOps && typeof parsed.habitOps === 'object' ? parsed.habitOps : {},
      habitDayResets:
        parsed.habitDayResets && typeof parsed.habitDayResets === 'object' ? parsed.habitDayResets : {},
      medOps: parsed.medOps && typeof parsed.medOps === 'object' ? parsed.medOps : {},
      medDayResets:
        parsed.medDayResets && typeof parsed.medDayResets === 'object' ? parsed.medDayResets : {},
      earlyUnlockOps:
        parsed.earlyUnlockOps && typeof parsed.earlyUnlockOps === 'object' ? parsed.earlyUnlockOps : {},
      deletedChecklistIds:
        parsed.deletedChecklistIds && typeof parsed.deletedChecklistIds === 'object'
          ? parsed.deletedChecklistIds
          : {},
      deletedActivityIds:
        parsed.deletedActivityIds && typeof parsed.deletedActivityIds === 'object'
          ? parsed.deletedActivityIds
          : {},
      deletedNoteIds:
        parsed.deletedNoteIds && typeof parsed.deletedNoteIds === 'object' ? parsed.deletedNoteIds : {},
      pendingShavingUpsertIds:
        parsed.pendingShavingUpsertIds && typeof parsed.pendingShavingUpsertIds === 'object'
          ? parsed.pendingShavingUpsertIds
          : {},
      pendingShavingDeleteIds:
        parsed.pendingShavingDeleteIds && typeof parsed.pendingShavingDeleteIds === 'object'
          ? parsed.pendingShavingDeleteIds
          : {}
    };
  } catch {
    return createEmptyPendingOps();
  }
}

function savePendingOps(ops: PendingSyncOps): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SYNC_META_KEYS.PENDING_OPS, JSON.stringify(ops));
  } catch {
    // ignore storage quota edge cases
  }
}

function hasPendingAppStateOps(ops: PendingSyncOps = loadPendingOps()): boolean {
  for (const alias of APP_STATE_SECTION_ALIASES) {
    if (ops.dirtySections[alias]) return true;
  }
  if (Object.keys(ops.habitOps).length > 0) return true;
  if (Object.keys(ops.habitDayResets).length > 0) return true;
  if (Object.keys(ops.medOps).length > 0) return true;
  if (Object.keys(ops.medDayResets).length > 0) return true;
  if (Object.keys(ops.earlyUnlockOps).length > 0) return true;
  if (Object.keys(ops.deletedChecklistIds).length > 0) return true;
  if (Object.keys(ops.deletedActivityIds).length > 0) return true;
  if (Object.keys(ops.deletedNoteIds).length > 0) return true;
  return false;
}

function countPendingOps(ops: PendingSyncOps = loadPendingOps()): number {
  let count = 0;
  for (const dayMap of Object.values(ops.habitOps)) {
    count += Object.keys(dayMap).length;
  }
  count += Object.keys(ops.habitDayResets).length;
  for (const dayMap of Object.values(ops.medOps)) {
    count += Object.keys(dayMap).length;
  }
  count += Object.keys(ops.medDayResets).length;
  count += Object.keys(ops.earlyUnlockOps).length;
  count += Object.keys(ops.pendingShavingUpsertIds).length;
  count += Object.keys(ops.pendingShavingDeleteIds).length;
  if (ops.dirtySections.POSTURE_COMPARISON) count += 1;
  for (const alias of APP_STATE_SECTION_ALIASES) {
    if (
      alias !== 'HABIT_HISTORY' &&
      alias !== 'MEDS_HISTORY' &&
      alias !== 'CHECKLIST' &&
      alias !== 'STREAK' &&
      ops.dirtySections[alias]
    ) {
      count += 1;
    }
  }
  if (count === 0 && hasPendingAppStateOps(ops)) {
    count = 1;
  }
  return count;
}

function hasAnyPendingSyncOps(ops: PendingSyncOps = loadPendingOps()): boolean {
  return (
    hasPendingAppStateOps(ops) ||
    Boolean(ops.dirtySections.POSTURE_COMPARISON) ||
    Object.keys(ops.pendingShavingUpsertIds).length > 0 ||
    Object.keys(ops.pendingShavingDeleteIds).length > 0
  );
}

let currentSyncState: SyncStatusSnapshot = {
  status: 'local_only',
  isAuthReady: false,
  isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
  hasPendingWrites: false,
  pendingChangesCount: 0,
  userEmail: null,
  userUid: null,
  lastSyncedAtIso: null,
  errorMessage: null
};

const statusListeners = new Set<(snapshot: SyncStatusSnapshot) => void>();

function emitSyncStatus(patch: Partial<SyncStatusSnapshot>) {
  const pendingCount = countPendingOps();
  currentSyncState = {
    ...currentSyncState,
    ...patch,
    pendingChangesCount:
      patch.pendingChangesCount !== undefined ? patch.pendingChangesCount : pendingCount,
    hasPendingWrites:
      patch.hasPendingWrites !== undefined ? patch.hasPendingWrites : pendingCount > 0
  };
  statusListeners.forEach((cb) => {
    try {
      cb(currentSyncState);
    } catch {
      // ignore listener errors
    }
  });
}

function getOrCreateDeviceId(): string {
  if (typeof window === 'undefined') return 'device_ssr';
  try {
    const existing = window.localStorage.getItem(SYNC_META_KEYS.DEVICE_ID);
    if (existing && /^[a-zA-Z0-9_-]{1,64}$/.test(existing)) return existing;
    const generated = `dev_${Math.random().toString(36).slice(2, 10)}_${Date.now().toString(36)}`;
    window.localStorage.setItem(SYNC_META_KEYS.DEVICE_ID, generated);
    return generated;
  } catch {
    return 'dev_default';
  }
}

function setLastLocalEditMs(ms: number) {
  try {
    window.localStorage.setItem(SYNC_META_KEYS.LAST_LOCAL_EDIT_MS, String(ms));
  } catch {
    // ignore
  }
}

function setAppStateDocKnownExists(exists: boolean) {
  appStateDocKnownExists = exists;
  if (typeof window === 'undefined') return;
  try {
    if (exists) {
      window.localStorage.setItem(SYNC_META_KEYS.APP_STATE_KNOWN_EXISTS, 'true');
    } else {
      window.localStorage.removeItem(SYNC_META_KEYS.APP_STATE_KNOWN_EXISTS);
    }
  } catch {
    // ignore
  }
}

function isNetworkOrOfflineError(error: unknown): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true;
  const code = (error as { code?: string } | null)?.code || '';
  const msg = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
  return (
    code === 'unavailable' ||
    code === 'failed-precondition' ||
    msg.includes('offline') ||
    msg.includes('network') ||
    msg.includes('failed to get document because the client is offline')
  );
}

export function isApplyingRemoteUpdate(): boolean {
  return applyingRemoteDepth > 0;
}

export function runAsRemoteUpdate(fn: () => void): void {
  applyingRemoteDepth += 1;
  try {
    fn();
  } finally {
    applyingRemoteDepth = Math.max(0, applyingRemoteDepth - 1);
  }
}

export async function runAsRemoteUpdateAsync(fn: () => Promise<void>): Promise<void> {
  applyingRemoteDepth += 1;
  try {
    await fn();
  } finally {
    applyingRemoteDepth = Math.max(0, applyingRemoteDepth - 1);
  }
}

function stripUndefinedDeep<T>(value: T): T {
  if (value === null || value === undefined) {
    return value;
  }
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined)
      .map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out as T;
  }
  return value;
}

function safeJsonParse<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function sanitizeIsoDate(val: string | null | undefined, fallback: string): string {
  if (val && /^\d{4}-\d{2}-\d{2}$/.test(val.trim())) return val.trim();
  return fallback;
}

function sanitizeId(raw: string, prefix = 'id'): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return cleaned || `${prefix}_${Date.now()}`;
}

async function compressDataUrlForFirestore(
  dataUrl: string,
  maxChars = 740000
): Promise<string> {
  if (!dataUrl || !dataUrl.startsWith('data:image/') || dataUrl.length <= maxChars) {
    return dataUrl;
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.onerror = () => resolve(dataUrl.slice(0, maxChars));
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        const qualities = [0.78, 0.65, 0.52, 0.4];
        const maxDims = [960, 800, 640];

        for (const maxDim of maxDims) {
          let { width, height } = img;
          if (width > maxDim || height > maxDim) {
            if (width > height) {
              height = Math.round((height * maxDim) / width);
              width = maxDim;
            } else {
              width = Math.round((width * maxDim) / height);
              height = maxDim;
            }
          }
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) break;
          ctx.drawImage(img, 0, 0, width, height);

          for (const q of qualities) {
            const candidate = canvas.toDataURL('image/jpeg', q);
            if (candidate.length <= maxChars) {
              resolve(candidate);
              return;
            }
          }
        }
        resolve(canvas.toDataURL('image/jpeg', 0.35));
      } catch {
        resolve(dataUrl);
      }
    };
    img.src = dataUrl;
  });
}

function buildAppStateFieldsFromLocalStorage(uid: string) {
  const waterRaw = safeJsonParse<WaterLog>(
    window.localStorage.getItem(APP_DATA_STORAGE_KEYS.WATER),
    { currentLiters: 0, targetLiters: 2.5, history: [] }
  );
  const waterLog = {
    currentLiters:
      typeof waterRaw.currentLiters === 'number' && !Number.isNaN(waterRaw.currentLiters)
        ? Math.min(20, Math.max(0, waterRaw.currentLiters))
        : 0,
    targetLiters:
      typeof waterRaw.targetLiters === 'number' && !Number.isNaN(waterRaw.targetLiters)
        ? Math.min(20, Math.max(0.5, waterRaw.targetLiters))
        : 2.5,
    history: Array.isArray(waterRaw.history)
      ? stripUndefinedDeep(waterRaw.history.slice(0, 50))
      : []
  };

  const checklistRaw = safeJsonParse<ChecklistItem[]>(
    window.localStorage.getItem(APP_DATA_STORAGE_KEYS.CHECKLIST),
    []
  );
  const checklistItems = Array.isArray(checklistRaw)
    ? stripUndefinedDeep(checklistRaw.slice(0, 100))
    : [];

  const habitHistory = stripUndefinedDeep(
    safeJsonParse<HabitHistoryMap>(
      window.localStorage.getItem(APP_DATA_STORAGE_KEYS.HABIT_HISTORY),
      {}
    )
  );
  const medsHistory = stripUndefinedDeep(
    safeJsonParse<Record<string, Record<string, boolean | string>>>(
      window.localStorage.getItem(APP_DATA_STORAGE_KEYS.MEDS_HISTORY),
      {}
    )
  );

  const checklistRoutineStart = sanitizeIsoDate(
    window.localStorage.getItem(APP_DATA_STORAGE_KEYS.CHECKLIST_ROUTINE_START),
    DEFAULT_ROUTINE_START_ISO
  );
  const ryabStartDate = sanitizeIsoDate(
    window.localStorage.getItem(APP_DATA_STORAGE_KEYS.RYAB_START_DATE),
    getTodayLocalIso()
  );
  const rawOrdine = window.localStorage.getItem(APP_DATA_STORAGE_KEYS.ORDINE_START_DATE);
  const ordineStartDate =
    rawOrdine && /^\d{4}-\d{2}-\d{2}$/.test(rawOrdine.trim()) ? rawOrdine.trim() : '';

  const streakRaw = window.localStorage.getItem(APP_DATA_STORAGE_KEYS.STREAK);
  const streakNum = streakRaw ? parseInt(streakRaw, 10) : 1;
  const streak = Number.isNaN(streakNum) ? 1 : Math.min(36500, Math.max(0, streakNum));

  const userNotes = stripUndefinedDeep(
    safeJsonParse<unknown[]>(
      window.localStorage.getItem(APP_DATA_STORAGE_KEYS.USER_NOTES),
      []
    )
      .filter((x) => Boolean(x && typeof x === 'object'))
      .slice(0, 500)
  );
  const mediaLinks = stripUndefinedDeep(
    safeJsonParse<unknown[]>(
      window.localStorage.getItem(APP_DATA_STORAGE_KEYS.MEDIA_LINKS),
      []
    )
      .filter((x) => Boolean(x && typeof x === 'object'))
      .slice(0, 200)
  );
  const storeProducts = stripUndefinedDeep(
    safeJsonParse<unknown[]>(
      window.localStorage.getItem(APP_DATA_STORAGE_KEYS.STORE_PRODUCTS),
      []
    )
      .filter((x) => Boolean(x && typeof x === 'object'))
      .slice(0, 100)
  );
  const rawProgressPhotos = stripUndefinedDeep(
    safeJsonParse<any[]>(
      window.localStorage.getItem(APP_DATA_STORAGE_KEYS.PROGRESS_PHOTOS),
      []
    )
      .filter((x) => Boolean(x && typeof x === 'object'))
      .slice(0, 100)
  );
  // Keep appState/main comfortably below Firestore's 1MB document limit
  const progressPhotos = rawProgressPhotos.filter(
    (p) => !(typeof p?.url === 'string' && p.url.startsWith('data:') && p.url.length > 150000)
  );

  const rawRoutinePlanner = safeJsonParse<RoutinePlannerState | null>(
    window.localStorage.getItem(APP_DATA_STORAGE_KEYS.ROUTINE_PLANNER),
    null
  );
  const sourceActivities = (
    Array.isArray(rawRoutinePlanner?.activities)
      ? rawRoutinePlanner.activities
      : DEFAULT_FREE_TIME_ACTIVITIES
  ).filter((a): a is NonNullable<typeof a> => Boolean(a && typeof a === 'object'));
  const cleanActivities = sourceActivities.slice(0, 80).map((a) =>
    stripUndefinedDeep({
      id: String(a.id || `act_${Date.now()}`).slice(0, 100),
      title: String(a.title || 'Attività').slice(0, 140),
      durationMinutes:
        typeof a.durationMinutes === 'number'
          ? Math.max(1, Math.min(720, Math.round(a.durationMinutes)))
          : 30,
      dayFilter: a.dayFilter ?? 'all',
      targetSlot:
        a.targetSlot === 'morning_mewing' ||
        a.targetSlot === 'afternoon_posture' ||
        a.targetSlot === 'free_time'
          ? a.targetSlot
          : 'free_time',
      notes: a.notes ? String(a.notes).slice(0, 500) : '',
      autoStartWhenFreeOpens: Boolean(a.autoStartWhenFreeOpens),
      completedDates: Array.isArray(a.completedDates) ? a.completedDates.slice(-60) : []
    })
  );
  const rawEarlyEntries =
    rawRoutinePlanner?.earlyUnlocks && typeof rawRoutinePlanner.earlyUnlocks === 'object'
      ? Object.entries(rawRoutinePlanner.earlyUnlocks)
          .filter(([k, v]) => /^\d{4}-\d{2}-\d{2}$/.test(k) && typeof v === 'string')
          .sort(([a], [b]) => a.localeCompare(b))
          .slice(-120)
      : [];
  const cleanEarlyUnlocks = Object.fromEntries(rawEarlyEntries);
  const rawTimer = rawRoutinePlanner?.activeTimer;
  const cleanActiveTimer =
    rawTimer && typeof rawTimer === 'object' && rawTimer.id
      ? {
          id: String(rawTimer.id).slice(0, 120),
          label: String(rawTimer.label || 'Timer').slice(0, 200),
          sourceType:
            rawTimer.sourceType === 'block' ||
            rawTimer.sourceType === 'activity' ||
            rawTimer.sourceType === 'auto_free'
              ? rawTimer.sourceType
              : ('activity' as const),
          sourceId: String(rawTimer.sourceId || rawTimer.id).slice(0, 120),
          durationSec: Math.max(1, Math.min(86400, Math.round(rawTimer.durationSec || 60))),
          remainingSec: Math.max(0, Math.min(86400, Math.round(rawTimer.remainingSec || 0))),
          isRunning: Boolean(rawTimer.isRunning),
          startedAtMs: typeof rawTimer.startedAtMs === 'number' ? rawTimer.startedAtMs : null,
          endAtMs: typeof rawTimer.endAtMs === 'number' ? rawTimer.endAtMs : null
        }
      : null;

  const routinePlanner = {
    activities: cleanActivities,
    earlyUnlocks: cleanEarlyUnlocks,
    autoTimerEnabled:
      typeof rawRoutinePlanner?.autoTimerEnabled === 'boolean'
        ? rawRoutinePlanner.autoTimerEnabled
        : true,
    activeTimer: cleanActiveTimer
  };

  return {
    ownerId: uid,
    schemaVersion: 1,
    deviceId: getOrCreateDeviceId(),
    updatedAtMs: Date.now(),
    waterLog,
    checklistItems,
    habitHistory,
    medsHistory,
    checklistRoutineStart,
    ryabStartDate,
    ordineStartDate,
    streak,
    userNotes,
    mediaLinks,
    storeProducts,
    progressPhotos,
    routinePlanner
  };
}

function snapshotLocalHashesFromStorage() {
  if (typeof window === 'undefined') return;
  for (const [k, storageKey] of Object.entries(APP_DATA_STORAGE_KEYS)) {
    lastKnownHashes[k] = window.localStorage.getItem(storageKey) || '';
  }
}

export function refreshLocalStorageHash(keyAlias: string, storageKey: string): void {
  if (typeof window === 'undefined') return;
  lastKnownHashes[keyAlias] = window.localStorage.getItem(storageKey) || '';
}

function normalizeChecklistPostureHabit(
  items: ChecklistItem[],
  habitHistory: HabitHistoryMap
): ChecklistItem[] {
  const syncedItems = [...items];
  const todayIso = getTodayLocalIso();
  const todayRecord = habitHistory?.[todayIso] || {};

  if (!syncedItems.some((item) => item && item.id === 'h_posture_stretch')) {
    const postureHabit: ChecklistItem = {
      id: 'h_posture_stretch',
      title: 'Postura + Stretching',
      subtitle: 'Allineamento cervicale, chin tucks & mobilità',
      category: 'posture',
      completed: Boolean(todayRecord['h_posture_stretch'])
    };
    const lymphIdx = syncedItems.findIndex((item) => item && item.id === 'h_lymph');
    if (lymphIdx !== -1) {
      syncedItems.splice(lymphIdx + 1, 0, postureHabit);
    } else {
      const stepsIdx = syncedItems.findIndex((item) => item && item.id === 'h_steps');
      if (stepsIdx !== -1) {
        syncedItems.splice(stepsIdx, 0, postureHabit);
      } else {
        syncedItems.push(postureHabit);
      }
    }
  }

  return syncedItems.map((item) => ({
    ...item,
    completed: Boolean(todayRecord[item.id])
  }));
}

function mergeRemoteWithPendingLocal(
  remoteData: Record<string, any>,
  ops: PendingSyncOps
): Record<string, any> {
  const merged = { ...remoteData };
  const todayIso = getTodayLocalIso();

  // 1. Habit History: merge remote + local pending per-(date, habit) ops
  const remoteHabitHistory: HabitHistoryMap =
    remoteData.habitHistory && typeof remoteData.habitHistory === 'object'
      ? JSON.parse(JSON.stringify(remoteData.habitHistory))
      : {};
  const localHabitHistory = safeJsonParse<HabitHistoryMap>(
    window.localStorage.getItem(APP_DATA_STORAGE_KEYS.HABIT_HISTORY),
    {}
  );
  // Preserve any dates edited locally that are missing remotely when HABIT_HISTORY is dirty
  if (ops.dirtySections.HABIT_HISTORY) {
    for (const [dateIso, dayMap] of Object.entries(localHabitHistory)) {
      if (!remoteHabitHistory[dateIso] && dayMap && typeof dayMap === 'object') {
        remoteHabitHistory[dateIso] = { ...dayMap };
      }
    }
  }
  for (const dateIso of Object.keys(ops.habitDayResets)) {
    delete remoteHabitHistory[dateIso];
  }
  for (const [dateIso, dayOps] of Object.entries(ops.habitOps)) {
    const targetDay = { ...(remoteHabitHistory[dateIso] || {}) };
    for (const [habitId, op] of Object.entries(dayOps)) {
      targetDay[habitId] = Boolean(op.val);
    }
    remoteHabitHistory[dateIso] = targetDay;
  }
  merged.habitHistory = remoteHabitHistory;

  // 2. Meds History: merge remote + local pending per-(date, medKey) ops
  const remoteMedsHistory: Record<string, Record<string, boolean | string>> =
    remoteData.medsHistory && typeof remoteData.medsHistory === 'object'
      ? JSON.parse(JSON.stringify(remoteData.medsHistory))
      : {};
  const localMedsHistory = safeJsonParse<Record<string, Record<string, boolean | string>>>(
    window.localStorage.getItem(APP_DATA_STORAGE_KEYS.MEDS_HISTORY),
    {}
  );
  if (ops.dirtySections.MEDS_HISTORY) {
    for (const [dateIso, dayMap] of Object.entries(localMedsHistory)) {
      if (!remoteMedsHistory[dateIso] && dayMap && typeof dayMap === 'object') {
        remoteMedsHistory[dateIso] = { ...dayMap };
      }
    }
  }
  for (const dateIso of Object.keys(ops.medDayResets)) {
    delete remoteMedsHistory[dateIso];
  }
  for (const [dateIso, dayOps] of Object.entries(ops.medOps)) {
    const targetDay = { ...(remoteMedsHistory[dateIso] || {}) };
    for (const [medKey, op] of Object.entries(dayOps)) {
      targetDay[medKey] = op.val;
    }
    remoteMedsHistory[dateIso] = targetDay;
  }
  merged.medsHistory = remoteMedsHistory;

  // 3. Checklist Items: merge remote + local custom additions minus deleted IDs
  const remoteChecklist = Array.isArray(remoteData.checklistItems)
    ? (remoteData.checklistItems as ChecklistItem[])
    : [];
  const localChecklist = safeJsonParse<ChecklistItem[]>(
    window.localStorage.getItem(APP_DATA_STORAGE_KEYS.CHECKLIST),
    []
  );
  const baseChecklist = remoteChecklist.length > 0 ? remoteChecklist : localChecklist;
  const mergedChecklistMap = new Map<string, ChecklistItem>();
  for (const item of baseChecklist) {
    if (item && item.id && !ops.deletedChecklistIds[item.id]) {
      mergedChecklistMap.set(item.id, item);
    }
  }
  if (ops.dirtySections.CHECKLIST) {
    for (const item of localChecklist) {
      if (item && item.id && !ops.deletedChecklistIds[item.id] && !mergedChecklistMap.has(item.id)) {
        mergedChecklistMap.set(item.id, item);
      }
    }
  }
  merged.checklistItems = normalizeChecklistPostureHabit(
    Array.from(mergedChecklistMap.values()),
    remoteHabitHistory
  );

  // 4. Routine Planner (earlyUnlocks per-date + activities + timer)
  const remoteRp =
    remoteData.routinePlanner && typeof remoteData.routinePlanner === 'object'
      ? (remoteData.routinePlanner as RoutinePlannerState)
      : null;
  const localRp = safeJsonParse<RoutinePlannerState | null>(
    window.localStorage.getItem(APP_DATA_STORAGE_KEYS.ROUTINE_PLANNER),
    null
  );
  const mergedEarlyUnlocks: Record<string, string> = {
    ...(remoteRp?.earlyUnlocks && typeof remoteRp.earlyUnlocks === 'object'
      ? remoteRp.earlyUnlocks
      : {})
  };
  for (const [dateIso, op] of Object.entries(ops.earlyUnlockOps)) {
    if (op.val === null) {
      delete mergedEarlyUnlocks[dateIso];
    } else {
      mergedEarlyUnlocks[dateIso] = op.val;
    }
  }
  // Also preserve today's local early unlock if dirtySections.ROUTINE_PLANNER was set offline
  if (ops.dirtySections.ROUTINE_PLANNER && localRp?.earlyUnlocks?.[todayIso] && !ops.earlyUnlockOps[todayIso]) {
    mergedEarlyUnlocks[todayIso] = localRp.earlyUnlocks[todayIso];
  }

  const remoteActs = Array.isArray(remoteRp?.activities) ? remoteRp.activities : [];
  const localActs = Array.isArray(localRp?.activities) ? localRp.activities : [];
  const mergedActsMap = new Map<string, any>();
  for (const act of remoteActs) {
    if (act && act.id && !ops.deletedActivityIds[act.id]) {
      mergedActsMap.set(act.id, act);
    }
  }
  if (ops.dirtySections.ROUTINE_PLANNER) {
    for (const act of localActs) {
      if (act && act.id && !ops.deletedActivityIds[act.id]) {
        const remoteAct = mergedActsMap.get(act.id);
        if (!remoteAct) {
          mergedActsMap.set(act.id, act);
        } else {
          // Union completedDates across both phones + keep local edits
          const combinedDates = Array.from(
            new Set([...(remoteAct.completedDates || []), ...(act.completedDates || [])])
          )
            .sort()
            .slice(-60);
          mergedActsMap.set(act.id, { ...act, completedDates: combinedDates });
        }
      }
    }
  }
  merged.routinePlanner = {
    activities: Array.from(mergedActsMap.values()),
    earlyUnlocks: mergedEarlyUnlocks,
    autoTimerEnabled: ops.dirtySections.ROUTINE_PLANNER
      ? localRp?.autoTimerEnabled ?? remoteRp?.autoTimerEnabled ?? true
      : remoteRp?.autoTimerEnabled ?? true,
    activeTimer: ops.dirtySections.ROUTINE_PLANNER
      ? localRp?.activeTimer ?? null
      : remoteRp?.activeTimer ?? null
  };

  // 5. User Notes: merge by id minus deletedNoteIds
  const remoteNotes = Array.isArray(remoteData.userNotes) ? (remoteData.userNotes as UserNote[]) : [];
  const localNotes = safeJsonParse<UserNote[]>(
    window.localStorage.getItem(APP_DATA_STORAGE_KEYS.USER_NOTES),
    []
  );
  const noteMap = new Map<string, UserNote>();
  if (ops.dirtySections.USER_NOTES) {
    for (const n of localNotes) {
      if (n && n.id && !ops.deletedNoteIds[n.id]) noteMap.set(n.id, n);
    }
  }
  for (const n of remoteNotes) {
    if (n && n.id && !ops.deletedNoteIds[n.id] && !noteMap.has(n.id)) {
      noteMap.set(n.id, n);
    }
  }
  merged.userNotes = Array.from(noteMap.values());

  // 6. Scalar / list sections: keep local ONLY when explicitly dirtied locally
  if (ops.dirtySections.WATER) {
    const lw = safeJsonParse<WaterLog | null>(
      window.localStorage.getItem(APP_DATA_STORAGE_KEYS.WATER),
      null
    );
    if (lw) merged.waterLog = lw;
  }
  if (ops.dirtySections.CHECKLIST_ROUTINE_START) {
    const val = window.localStorage.getItem(APP_DATA_STORAGE_KEYS.CHECKLIST_ROUTINE_START);
    if (val) merged.checklistRoutineStart = val;
  }
  if (ops.dirtySections.RYAB_START_DATE) {
    const val = window.localStorage.getItem(APP_DATA_STORAGE_KEYS.RYAB_START_DATE);
    if (val) merged.ryabStartDate = val;
  }
  if (ops.dirtySections.ORDINE_START_DATE) {
    merged.ordineStartDate = window.localStorage.getItem(APP_DATA_STORAGE_KEYS.ORDINE_START_DATE) || '';
  }
  if (ops.dirtySections.STREAK) {
    const s = parseInt(window.localStorage.getItem(APP_DATA_STORAGE_KEYS.STREAK) || '1', 10);
    if (!Number.isNaN(s)) merged.streak = s;
  }
  if (ops.dirtySections.MEDIA_LINKS) {
    const ml = safeJsonParse<unknown[] | null>(
      window.localStorage.getItem(APP_DATA_STORAGE_KEYS.MEDIA_LINKS),
      null
    );
    if (ml) merged.mediaLinks = ml;
  }
  if (ops.dirtySections.STORE_PRODUCTS) {
    const sp = safeJsonParse<unknown[] | null>(
      window.localStorage.getItem(APP_DATA_STORAGE_KEYS.STORE_PRODUCTS),
      null
    );
    if (sp) merged.storeProducts = sp;
  }
  if (ops.dirtySections.PROGRESS_PHOTOS) {
    const pp = safeJsonParse<unknown[] | null>(
      window.localStorage.getItem(APP_DATA_STORAGE_KEYS.PROGRESS_PHOTOS),
      null
    );
    if (pp) merged.progressPhotos = pp;
  }

  return merged;
}

function applyRemoteAppStateToLocalStorage(data: Record<string, any>) {
  runAsRemoteUpdate(() => {
    try {
      if (data.waterLog) {
        window.localStorage.setItem(APP_DATA_STORAGE_KEYS.WATER, JSON.stringify(data.waterLog));
      }
      const incomingHabitHistory: HabitHistoryMap =
        data.habitHistory && typeof data.habitHistory === 'object' ? data.habitHistory : {};

      if (Array.isArray(data.checklistItems) && data.checklistItems.length > 0) {
        const syncedItems = normalizeChecklistPostureHabit(
          data.checklistItems as ChecklistItem[],
          incomingHabitHistory
        );
        window.localStorage.setItem(
          APP_DATA_STORAGE_KEYS.CHECKLIST,
          JSON.stringify(syncedItems)
        );
        window.localStorage.setItem(APP_DATA_STORAGE_KEYS.CHECKLIST_DATE, getTodayLocalIso());
      }
      if (data.habitHistory && typeof data.habitHistory === 'object') {
        window.localStorage.setItem(
          APP_DATA_STORAGE_KEYS.HABIT_HISTORY,
          JSON.stringify(data.habitHistory)
        );
      }
      if (data.medsHistory && typeof data.medsHistory === 'object') {
        window.localStorage.setItem(
          APP_DATA_STORAGE_KEYS.MEDS_HISTORY,
          JSON.stringify(data.medsHistory)
        );
      }
      if (typeof data.checklistRoutineStart === 'string' && data.checklistRoutineStart) {
        window.localStorage.setItem(
          APP_DATA_STORAGE_KEYS.CHECKLIST_ROUTINE_START,
          data.checklistRoutineStart
        );
      }
      if (typeof data.ryabStartDate === 'string' && data.ryabStartDate) {
        window.localStorage.setItem(APP_DATA_STORAGE_KEYS.RYAB_START_DATE, data.ryabStartDate);
      }
      if (typeof data.ordineStartDate === 'string') {
        if (data.ordineStartDate) {
          window.localStorage.setItem(
            APP_DATA_STORAGE_KEYS.ORDINE_START_DATE,
            data.ordineStartDate
          );
        } else {
          window.localStorage.removeItem(APP_DATA_STORAGE_KEYS.ORDINE_START_DATE);
        }
      }
      if (typeof data.streak === 'number') {
        window.localStorage.setItem(APP_DATA_STORAGE_KEYS.STREAK, String(data.streak));
      }
      if (Array.isArray(data.userNotes)) {
        window.localStorage.setItem(
          APP_DATA_STORAGE_KEYS.USER_NOTES,
          JSON.stringify(data.userNotes)
        );
      }
      if (Array.isArray(data.mediaLinks) && data.mediaLinks.length > 0) {
        window.localStorage.setItem(
          APP_DATA_STORAGE_KEYS.MEDIA_LINKS,
          JSON.stringify(data.mediaLinks)
        );
      }
      if (Array.isArray(data.storeProducts) && data.storeProducts.length > 0) {
        window.localStorage.setItem(
          APP_DATA_STORAGE_KEYS.STORE_PRODUCTS,
          JSON.stringify(data.storeProducts)
        );
      }
      if (Array.isArray(data.progressPhotos) && data.progressPhotos.length > 0) {
        window.localStorage.setItem(
          APP_DATA_STORAGE_KEYS.PROGRESS_PHOTOS,
          JSON.stringify(data.progressPhotos)
        );
      }
      if (data.routinePlanner && typeof data.routinePlanner === 'object') {
        const rp = data.routinePlanner;
        const normalizedRp: RoutinePlannerState = {
          activities: Array.isArray(rp.activities) ? rp.activities : [],
          earlyUnlocks:
            rp.earlyUnlocks && typeof rp.earlyUnlocks === 'object' ? { ...rp.earlyUnlocks } : {},
          autoTimerEnabled:
            typeof rp.autoTimerEnabled === 'boolean' ? rp.autoTimerEnabled : true,
          activeTimer: rp.activeTimer && typeof rp.activeTimer === 'object' ? rp.activeTimer : null
        };
        window.localStorage.setItem(
          APP_DATA_STORAGE_KEYS.ROUTINE_PLANNER,
          JSON.stringify(normalizedRp)
        );
      }

      if (typeof data.updatedAtMs === 'number') {
        window.localStorage.setItem(
          SYNC_META_KEYS.LAST_REMOTE_APPLIED_MS,
          String(data.updatedAtMs)
        );
      }
      if (typeof data.deviceId === 'string') {
        window.localStorage.setItem(SYNC_META_KEYS.LAST_REMOTE_DEVICE_ID, data.deviceId);
      }
      snapshotLocalHashesFromStorage();
    } catch (e) {
      console.error('Failed applying remote appState locally:', e);
    }
  });

  notifyAppDataUpdated();
}

function recordDiffIntoPendingOps(
  keyAlias: string,
  prevRaw: string,
  currRaw: string,
  nowMs: number
) {
  const ops = loadPendingOps();
  ops.dirtySections[keyAlias] = nowMs;

  if (keyAlias === 'HABIT_HISTORY') {
    const prevMap = safeJsonParse<HabitHistoryMap>(prevRaw || null, {});
    const currMap = safeJsonParse<HabitHistoryMap>(currRaw || null, {});
    const allDates = new Set([...Object.keys(prevMap), ...Object.keys(currMap)]);
    for (const dateIso of allDates) {
      const prevDay = prevMap[dateIso];
      const currDay = currMap[dateIso];
      if (prevDay && !currDay) {
        ops.habitDayResets[dateIso] = nowMs;
        delete ops.habitOps[dateIso];
        continue;
      }
      if (currDay && typeof currDay === 'object') {
        const habitIds = new Set([
          ...Object.keys(prevDay || {}),
          ...Object.keys(currDay)
        ]);
        for (const habitId of habitIds) {
          const prevVal = Boolean(prevDay?.[habitId]);
          const currVal = Boolean(currDay[habitId]);
          if (prevVal !== currVal || (habitId in currDay && !(habitId in (prevDay || {})))) {
            if (!ops.habitOps[dateIso]) ops.habitOps[dateIso] = {};
            ops.habitOps[dateIso][habitId] = { val: currVal, ts: nowMs };
          }
        }
      }
    }
  } else if (keyAlias === 'MEDS_HISTORY') {
    const prevMap = safeJsonParse<Record<string, Record<string, boolean | string>>>(
      prevRaw || null,
      {}
    );
    const currMap = safeJsonParse<Record<string, Record<string, boolean | string>>>(
      currRaw || null,
      {}
    );
    const allDates = new Set([...Object.keys(prevMap), ...Object.keys(currMap)]);
    for (const dateIso of allDates) {
      const prevDay = prevMap[dateIso];
      const currDay = currMap[dateIso];
      if (prevDay && !currDay) {
        ops.medDayResets[dateIso] = nowMs;
        delete ops.medOps[dateIso];
        continue;
      }
      if (currDay && typeof currDay === 'object') {
        const keys = new Set([...Object.keys(prevDay || {}), ...Object.keys(currDay)]);
        for (const medKey of keys) {
          const prevVal = prevDay?.[medKey];
          const currVal = currDay[medKey];
          if (prevVal !== currVal && currVal !== undefined) {
            if (!ops.medOps[dateIso]) ops.medOps[dateIso] = {};
            ops.medOps[dateIso][medKey] = { val: currVal, ts: nowMs };
          }
        }
      }
    }
  } else if (keyAlias === 'ROUTINE_PLANNER') {
    const prevRp = safeJsonParse<RoutinePlannerState | null>(prevRaw || null, null);
    const currRp = safeJsonParse<RoutinePlannerState | null>(currRaw || null, null);
    const prevUnlocks = prevRp?.earlyUnlocks || {};
    const currUnlocks = currRp?.earlyUnlocks || {};
    const allUnlockDates = new Set([...Object.keys(prevUnlocks), ...Object.keys(currUnlocks)]);
    for (const dateIso of allUnlockDates) {
      if (prevUnlocks[dateIso] !== currUnlocks[dateIso]) {
        ops.earlyUnlockOps[dateIso] = {
          val: currUnlocks[dateIso] ?? null,
          ts: nowMs
        };
      }
    }
    const prevActs = Array.isArray(prevRp?.activities) ? prevRp.activities : [];
    const currActIds = new Set(
      (Array.isArray(currRp?.activities) ? currRp.activities : []).map((a) => a.id)
    );
    for (const act of prevActs) {
      if (act?.id && !currActIds.has(act.id)) {
        ops.deletedActivityIds[act.id] = nowMs;
      }
    }
    for (const id of currActIds) {
      delete ops.deletedActivityIds[id];
    }
  } else if (keyAlias === 'CHECKLIST') {
    const prevList = safeJsonParse<ChecklistItem[]>(prevRaw || null, []);
    const currList = safeJsonParse<ChecklistItem[]>(currRaw || null, []);
    const currIds = new Set(currList.map((i) => i.id));
    for (const item of prevList) {
      if (item?.id && !currIds.has(item.id)) {
        ops.deletedChecklistIds[item.id] = nowMs;
      }
    }
    for (const id of currIds) {
      delete ops.deletedChecklistIds[id];
    }
  } else if (keyAlias === 'USER_NOTES') {
    const prevList = safeJsonParse<UserNote[]>(prevRaw || null, []);
    const currList = safeJsonParse<UserNote[]>(currRaw || null, []);
    const currIds = new Set(currList.map((n) => n.id));
    for (const n of prevList) {
      if (n?.id && !currIds.has(n.id)) {
        ops.deletedNoteIds[n.id] = nowMs;
      }
    }
    for (const id of currIds) {
      delete ops.deletedNoteIds[id];
    }
  }

  savePendingOps(ops);
}

function clearPendingAppStateOpsBefore(cutoffMs: number) {
  const ops = loadPendingOps();

  for (const alias of APP_STATE_SECTION_ALIASES) {
    if (ops.dirtySections[alias] && ops.dirtySections[alias] <= cutoffMs) {
      delete ops.dirtySections[alias];
    }
  }

  for (const [dateIso, dayOps] of Object.entries(ops.habitOps)) {
    for (const [habitId, op] of Object.entries(dayOps)) {
      if (op.ts <= cutoffMs) delete dayOps[habitId];
    }
    if (Object.keys(dayOps).length === 0) delete ops.habitOps[dateIso];
  }
  for (const [dateIso, ts] of Object.entries(ops.habitDayResets)) {
    if (ts <= cutoffMs) delete ops.habitDayResets[dateIso];
  }

  for (const [dateIso, dayOps] of Object.entries(ops.medOps)) {
    for (const [medKey, op] of Object.entries(dayOps)) {
      if (op.ts <= cutoffMs) delete dayOps[medKey];
    }
    if (Object.keys(dayOps).length === 0) delete ops.medOps[dateIso];
  }
  for (const [dateIso, ts] of Object.entries(ops.medDayResets)) {
    if (ts <= cutoffMs) delete ops.medDayResets[dateIso];
  }

  for (const [dateIso, op] of Object.entries(ops.earlyUnlockOps)) {
    if (op.ts <= cutoffMs) delete ops.earlyUnlockOps[dateIso];
  }
  for (const [id, ts] of Object.entries(ops.deletedChecklistIds)) {
    if (ts <= cutoffMs) delete ops.deletedChecklistIds[id];
  }
  for (const [id, ts] of Object.entries(ops.deletedActivityIds)) {
    if (ts <= cutoffMs) delete ops.deletedActivityIds[id];
  }
  for (const [id, ts] of Object.entries(ops.deletedNoteIds)) {
    if (ts <= cutoffMs) delete ops.deletedNoteIds[id];
  }

  savePendingOps(ops);
}

async function ensureUserProfileDoc(user: User) {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  const deviceId = getOrCreateDeviceId();

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        ownerId: user.uid,
        email: (user.email || 'user@local.app').slice(0, 254),
        displayName: (user.displayName || 'Glow-Up User').slice(0, 120),
        lastSyncDeviceId: deviceId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
    } else {
      await updateDoc(ref, {
        email: (user.email || 'user@local.app').slice(0, 254),
        displayName: (user.displayName || 'Glow-Up User').slice(0, 120),
        lastSyncDeviceId: deviceId,
        updatedAt: serverTimestamp()
      });
    }
  } catch (error) {
    if (isNetworkOrOfflineError(error)) {
      return;
    }
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

async function safeServerDocGet(
  ref: ReturnType<typeof doc>
): Promise<{ exists: boolean; data?: Record<string, any> }> {
  try {
    const snap = await getDocFromServer(ref);
    return snap.exists() ? { exists: true, data: snap.data() as Record<string, any> } : { exists: false };
  } catch (err) {
    if (isNetworkOrOfflineError(err)) {
      return { exists: appStateDocKnownExists };
    }
    throw err;
  }
}

async function safeDocExists(ref: ReturnType<typeof doc>): Promise<boolean> {
  try {
    const snap = await getDoc(ref);
    return snap.exists();
  } catch (err) {
    if (isNetworkOrOfflineError(err)) {
      return false;
    }
    throw err;
  }
}

async function writeAppStateDoc(
  user: User,
  existsRemotely: boolean,
  fields: ReturnType<typeof buildAppStateFieldsFromLocalStorage>
): Promise<void> {
  const ref = doc(db, 'users', user.uid, 'appState', 'main');
  if (!existsRemotely) {
    await setDoc(ref, {
      ...fields,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
    setAppStateDocKnownExists(true);
  } else {
    await updateDoc(ref, {
      deviceId: fields.deviceId,
      updatedAtMs: fields.updatedAtMs,
      waterLog: fields.waterLog,
      checklistItems: fields.checklistItems,
      habitHistory: fields.habitHistory,
      medsHistory: fields.medsHistory,
      checklistRoutineStart: fields.checklistRoutineStart,
      ryabStartDate: fields.ryabStartDate,
      ordineStartDate: fields.ordineStartDate,
      streak: fields.streak,
      userNotes: fields.userNotes,
      mediaLinks: fields.mediaLinks,
      storeProducts: fields.storeProducts,
      progressPhotos: fields.progressPhotos,
      routinePlanner: fields.routinePlanner,
      updatedAt: serverTimestamp()
    });
  }
}

async function pushAppStateToFirestore(): Promise<void> {
  const user = currentUser;
  if (!user || !user.emailVerified) return;

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    emitSyncStatus({
      isOnline: false,
      status: 'offline_queued',
      hasPendingWrites: true
    });
    return;
  }

  if (isPushingAppState) {
    rerunAppStatePushAfter = true;
    return;
  }

  isPushingAppState = true;
  const path = `users/${user.uid}/appState/main`;
  const ref = doc(db, 'users', user.uid, 'appState', 'main');

  emitSyncStatus({
    status: 'syncing',
    errorMessage: null
  });

  try {
    // Check server before first write so offline-created changes NEVER overwrite existing remote phone data
    if (!appStateDocKnownExists) {
      const serverCheck = await safeServerDocGet(ref);
      if (serverCheck.exists && serverCheck.data) {
        setAppStateDocKnownExists(true);
        const pendingOps = loadPendingOps();
        if (hasPendingAppStateOps(pendingOps)) {
          const merged = mergeRemoteWithPendingLocal(serverCheck.data, pendingOps);
          applyRemoteAppStateToLocalStorage(merged);
        } else {
          applyRemoteAppStateToLocalStorage(serverCheck.data);
          emitSyncStatus({
            status: 'synced',
            hasPendingWrites: false,
            lastSyncedAtIso: new Date().toISOString(),
            errorMessage: null
          });
          return;
        }
      }
    }

    const pushStartMs = Date.now();
    const fields = buildAppStateFieldsFromLocalStorage(user.uid);

    try {
      await writeAppStateDoc(user, appStateDocKnownExists, fields);
    } catch (writeErr: any) {
      const code = writeErr?.code || '';
      if (code === 'not-found' && appStateDocKnownExists) {
        setAppStateDocKnownExists(false);
        await writeAppStateDoc(user, false, fields);
      } else if (code === 'permission-denied' && !appStateDocKnownExists) {
        // Race: doc actually existed on server -> merge server state + pending ops and updateDoc
        const serverSnap = await getDocFromServer(ref);
        if (serverSnap.exists()) {
          setAppStateDocKnownExists(true);
          const merged = mergeRemoteWithPendingLocal(
            serverSnap.data() as Record<string, any>,
            loadPendingOps()
          );
          applyRemoteAppStateToLocalStorage(merged);
          const mergedFields = buildAppStateFieldsFromLocalStorage(user.uid);
          await writeAppStateDoc(user, true, mergedFields);
        } else {
          throw writeErr;
        }
      } else {
        throw writeErr;
      }
    }

    clearPendingAppStateOpsBefore(pushStartMs);

    try {
      window.localStorage.setItem(
        SYNC_META_KEYS.LAST_REMOTE_APPLIED_MS,
        String(fields.updatedAtMs)
      );
      window.localStorage.setItem(SYNC_META_KEYS.LAST_REMOTE_DEVICE_ID, fields.deviceId);
    } catch {
      // ignore
    }

    const stillPending = hasPendingAppStateOps();
    emitSyncStatus({
      status: !navigator.onLine ? 'offline_queued' : stillPending ? 'syncing' : 'synced',
      hasPendingWrites: stillPending,
      lastSyncedAtIso: new Date().toISOString(),
      errorMessage: null
    });
  } catch (error) {
    if (isNetworkOrOfflineError(error)) {
      emitSyncStatus({
        isOnline: false,
        status: 'offline_queued',
        hasPendingWrites: true
      });
      return;
    }
    emitSyncStatus({
      status: 'error',
      errorMessage: error instanceof Error ? error.message : 'Errore sync cloud'
    });
    handleFirestoreError(error, OperationType.WRITE, path);
  } finally {
    isPushingAppState = false;
    if (rerunAppStatePushAfter) {
      rerunAppStatePushAfter = false;
      if (typeof navigator === 'undefined' || navigator.onLine) {
        void pushAppStateToFirestore();
      }
    }
  }
}

async function pushPostureToFirestore() {
  const user = currentUser;
  if (!user || !user.emailVerified) return;

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    emitSyncStatus({ isOnline: false, status: 'offline_queued' });
    return;
  }

  const pushStartMs = Date.now();
  const posture = safeJsonParse<PostureComparisonData>(
    window.localStorage.getItem(APP_DATA_STORAGE_KEYS.POSTURE_COMPARISON),
    { normalPhotoUrl: '', normalPhotoUrl2: '', goodPhotoUrl: '', goodPhotoUrl2: '', notes: '' }
  );

  // Meta doc (notes + updatedAt)
  const metaPath = `users/${user.uid}/postureSlots/meta`;
  const metaRef = doc(db, 'users', user.uid, 'postureSlots', 'meta');
  try {
    const metaPayload = {
      ownerId: user.uid,
      slotId: 'meta',
      value: '',
      notes: String(posture.notes || '').slice(0, 5000),
      updatedAtStr: String(posture.updatedAt || '').slice(0, 64)
    };
    let metaExists = knownPostureExistingSlots.has('meta');
    if (!metaExists) {
      metaExists = await safeDocExists(metaRef);
    }
    if (!metaExists) {
      await setDoc(metaRef, { ...metaPayload, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
    } else {
      await updateDoc(metaRef, {
        value: metaPayload.value,
        notes: metaPayload.notes,
        updatedAtStr: metaPayload.updatedAtStr,
        updatedAt: serverTimestamp()
      });
    }
    knownPostureExistingSlots.add('meta');
  } catch (error) {
    if (isNetworkOrOfflineError(error)) return;
    handleFirestoreError(error, OperationType.WRITE, metaPath);
  }

  for (const slotKey of POSTURE_SLOT_KEYS) {
    const rawVal = String(posture[slotKey] || '');
    const slotPath = `users/${user.uid}/postureSlots/${slotKey}`;
    const slotRef = doc(db, 'users', user.uid, 'postureSlots', slotKey);

    try {
      let slotExists = knownPostureExistingSlots.has(slotKey);
      if (!slotExists) {
        slotExists = await safeDocExists(slotRef);
      }

      if (!rawVal) {
        if (slotExists) {
          await deleteDoc(slotRef);
          knownPostureExistingSlots.delete(slotKey);
        }
        continue;
      }

      const safeValue = await compressDataUrlForFirestore(rawVal, 740000);
      if (!slotExists) {
        await setDoc(slotRef, {
          ownerId: user.uid,
          slotId: slotKey,
          value: safeValue,
          notes: '',
          updatedAtStr: String(posture.updatedAt || '').slice(0, 64),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        });
      } else {
        await updateDoc(slotRef, {
          value: safeValue,
          notes: '',
          updatedAtStr: String(posture.updatedAt || '').slice(0, 64),
          updatedAt: serverTimestamp()
        });
      }
      knownPostureExistingSlots.add(slotKey);
    } catch (error) {
      if (isNetworkOrOfflineError(error)) return;
      handleFirestoreError(error, OperationType.WRITE, slotPath);
    }
  }

  const ops = loadPendingOps();
  if (ops.dirtySections.POSTURE_COMPARISON && ops.dirtySections.POSTURE_COMPARISON <= pushStartMs) {
    delete ops.dirtySections.POSTURE_COMPARISON;
    savePendingOps(ops);
  }
  emitSyncStatus({
    status: hasAnyPendingSyncOps() ? 'syncing' : 'synced'
  });
}

async function externalizeAndUploadSlotPhoto(
  uid: string,
  sessionId: string,
  slot: ShavingPhotoSlot | undefined,
  fallbackId: string
): Promise<ShavingPhotoSlot | undefined> {
  if (!slot || !slot.dataUrl) return slot;
  if (!slot.dataUrl.startsWith('data:image/')) {
    return stripUndefinedDeep(slot);
  }

  const photoId = sanitizeId(slot.id || fallbackId, 'shv_ph');
  const photoPath = `users/${uid}/shavingPhotos/${photoId}`;
  if (!uploadedPhotoIds.has(photoId)) {
    const photoRef = doc(db, 'users', uid, 'shavingPhotos', photoId);
    try {
      const existsAlready = await safeDocExists(photoRef);
      if (!existsAlready) {
        const compressed = await compressDataUrlForFirestore(slot.dataUrl, 740000);
        await setDoc(photoRef, {
          ownerId: uid,
          photoId,
          sessionId: sanitizeId(sessionId, 'shave'),
          dataUrl: compressed,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        });
      }
      uploadedPhotoIds.add(photoId);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, photoPath);
    }
  }

  return stripUndefinedDeep({
    ...slot,
    id: photoId,
    dataUrl: `firestore-photo://${photoId}`
  });
}

async function externalizeShavingSession(
  uid: string,
  session: ShavingSession
): Promise<ShavingSession> {
  const safeSessionId = sanitizeId(session.id, 'shave');
  const angles: ShavingAngle[] = ['left', 'front', 'right'];

  const cloneAngle = async (angle: ShavingAngle): Promise<ShavingAnglePhotos> => {
    const src = session.photos?.[angle] || {};
    const beforeList = Array.isArray(src.beforeList)
      ? await Promise.all(
          src.beforeList.map((p, idx) =>
            externalizeAndUploadSlotPhoto(uid, safeSessionId, p, `${safeSessionId}_${angle}_b_${idx}`)
          )
        )
      : [];
    const afterList = Array.isArray(src.afterList)
      ? await Promise.all(
          src.afterList.map((p, idx) =>
            externalizeAndUploadSlotPhoto(uid, safeSessionId, p, `${safeSessionId}_${angle}_a_${idx}`)
          )
        )
      : [];
    const validBeforeList = beforeList.filter(Boolean) as ShavingPhotoSlot[];
    const validAfterList = afterList.filter(Boolean) as ShavingPhotoSlot[];
    const before =
      validBeforeList[0] ||
      (await externalizeAndUploadSlotPhoto(uid, safeSessionId, src.before, `${safeSessionId}_${angle}_b0`));
    const after =
      validAfterList[0] ||
      (await externalizeAndUploadSlotPhoto(uid, safeSessionId, src.after, `${safeSessionId}_${angle}_a0`));

    const result: ShavingAnglePhotos = {
      beforeList: validBeforeList,
      afterList: validAfterList
    };
    if (before) result.before = before;
    if (after) result.after = after;
    return result;
  };

  const [left, front, right] = await Promise.all(angles.map(cloneAngle));

  const extraShots = Array.isArray(session.extraShots)
    ? await Promise.all(
        session.extraShots.slice(0, 30).map(async (extra, eIdx) => {
          const bList = Array.isArray(extra.beforeList)
            ? await Promise.all(
                extra.beforeList.map((p, pIdx) =>
                  externalizeAndUploadSlotPhoto(
                    uid,
                    safeSessionId,
                    p,
                    `${safeSessionId}_ex_${eIdx}_b_${pIdx}`
                  )
                )
              )
            : [];
          const aList = Array.isArray(extra.afterList)
            ? await Promise.all(
                extra.afterList.map((p, pIdx) =>
                  externalizeAndUploadSlotPhoto(
                    uid,
                    safeSessionId,
                    p,
                    `${safeSessionId}_ex_${eIdx}_a_${pIdx}`
                  )
                )
              )
            : [];
          return {
            id: sanitizeId(extra.id || `extra_${eIdx}`, 'extra'),
            label: String(extra.label || 'Zona Extra').slice(0, 120),
            beforeList: bList.filter(Boolean) as ShavingPhotoSlot[],
            afterList: aList.filter(Boolean) as ShavingPhotoSlot[]
          };
        })
      )
    : [];

  return {
    ...session,
    id: safeSessionId,
    title: String(session.title || 'Sessione Rasatura').slice(0, 200),
    notes: String(session.notes || '').slice(0, 10000),
    photos: { left, front, right },
    extraShots
  };
}

async function resolveSlotPhotoFromFirestore(
  uid: string,
  slot: ShavingPhotoSlot | undefined,
  localPhotoCache: Map<string, string>
): Promise<ShavingPhotoSlot | undefined> {
  if (!slot || !slot.dataUrl) return slot;
  const prefix = 'firestore-photo://';
  if (!slot.dataUrl.startsWith(prefix)) return slot;

  const photoId = sanitizeId(slot.dataUrl.slice(prefix.length), 'shv_ph');
  const cached = localPhotoCache.get(photoId);
  if (cached) {
    return { ...slot, id: photoId, dataUrl: cached };
  }

  const photoPath = `users/${uid}/shavingPhotos/${photoId}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'shavingPhotos', photoId));
    if (snap.exists()) {
      const dataUrl = String(snap.data()?.dataUrl || '');
      if (dataUrl) {
        uploadedPhotoIds.add(photoId);
        return { ...slot, id: photoId, dataUrl };
      }
    }
  } catch (error) {
    if (isNetworkOrOfflineError(error)) {
      return slot;
    }
    handleFirestoreError(error, OperationType.GET, photoPath);
  }
  return slot;
}

async function resolveShavingSessionPhotos(
  uid: string,
  remoteSession: ShavingSession,
  localSessions: ShavingSession[]
): Promise<ShavingSession> {
  const localPhotoCache = new Map<string, string>();
  for (const s of localSessions) {
    const allSlots: (ShavingPhotoSlot | undefined)[] = [
      s.photos?.left?.before,
      s.photos?.left?.after,
      ...(s.photos?.left?.beforeList || []),
      ...(s.photos?.left?.afterList || []),
      s.photos?.front?.before,
      s.photos?.front?.after,
      ...(s.photos?.front?.beforeList || []),
      ...(s.photos?.front?.afterList || []),
      s.photos?.right?.before,
      s.photos?.right?.after,
      ...(s.photos?.right?.beforeList || []),
      ...(s.photos?.right?.afterList || []),
      ...(s.extraShots || []).flatMap((e) => [...(e.beforeList || []), ...(e.afterList || [])])
    ];
    for (const sl of allSlots) {
      if (sl?.id && sl.dataUrl && !sl.dataUrl.startsWith('firestore-photo://')) {
        localPhotoCache.set(sl.id, sl.dataUrl);
      }
    }
  }

  const resolveAngle = async (angle: ShavingAngle): Promise<ShavingAnglePhotos> => {
    const src = remoteSession.photos?.[angle] || {};
    const beforeList = Array.isArray(src.beforeList)
      ? ((await Promise.all(
          src.beforeList.map((p) => resolveSlotPhotoFromFirestore(uid, p, localPhotoCache))
        )).filter(Boolean) as ShavingPhotoSlot[])
      : [];
    const afterList = Array.isArray(src.afterList)
      ? ((await Promise.all(
          src.afterList.map((p) => resolveSlotPhotoFromFirestore(uid, p, localPhotoCache))
        )).filter(Boolean) as ShavingPhotoSlot[])
      : [];
    const before =
      beforeList[0] || (await resolveSlotPhotoFromFirestore(uid, src.before, localPhotoCache));
    const after =
      afterList[0] || (await resolveSlotPhotoFromFirestore(uid, src.after, localPhotoCache));
    return {
      ...(before ? { before } : {}),
      ...(after ? { after } : {}),
      beforeList,
      afterList
    };
  };

  const [left, front, right] = await Promise.all([
    resolveAngle('left'),
    resolveAngle('front'),
    resolveAngle('right')
  ]);

  const extraShots = Array.isArray(remoteSession.extraShots)
    ? await Promise.all(
        remoteSession.extraShots.map(async (ex) => ({
          ...ex,
          beforeList: ((await Promise.all(
            (ex.beforeList || []).map((p) => resolveSlotPhotoFromFirestore(uid, p, localPhotoCache))
          )).filter(Boolean) as ShavingPhotoSlot[]),
          afterList: ((await Promise.all(
            (ex.afterList || []).map((p) => resolveSlotPhotoFromFirestore(uid, p, localPhotoCache))
          )).filter(Boolean) as ShavingPhotoSlot[])
        }))
      )
    : [];

  return {
    ...remoteSession,
    photos: { left, front, right },
    extraShots
  };
}

export async function pushShavingSessionToFirestore(session: ShavingSession): Promise<void> {
  if (isApplyingRemoteUpdate()) return;
  const safeId = sanitizeId(session.id, 'shave');
  const nowMs = Date.now();

  const ops = loadPendingOps();
  ops.pendingShavingUpsertIds[safeId] = nowMs;
  delete ops.pendingShavingDeleteIds[safeId];
  savePendingOps(ops);

  const user = currentUser;
  if (!user || !user.emailVerified) return;

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    emitSyncStatus({ isOnline: false, status: 'offline_queued' });
    return;
  }

  const sessionPath = `users/${user.uid}/shavingSessions/${safeId}`;
  const sessionRef = doc(db, 'users', user.uid, 'shavingSessions', safeId);

  try {
    const clean = await externalizeShavingSession(user.uid, session);
    const payload = {
      ownerId: user.uid,
      id: safeId,
      createdAtIso: String(clean.createdAtIso || new Date().toISOString()).slice(0, 64),
      updatedAtIso: String(clean.updatedAtIso || new Date().toISOString()).slice(0, 64),
      dayLabel: String(clean.dayLabel || '').slice(0, 32),
      dateStr: String(clean.dateStr || '').slice(0, 32),
      timeStr: String(clean.timeStr || '').slice(0, 32),
      title: String(clean.title || 'Sessione Rasatura').slice(0, 200),
      notes: String(clean.notes || '').slice(0, 10000),
      photos: clean.photos,
      extraShots: clean.extraShots || []
    };

    let sessionExists = knownShavingSessionIds.has(safeId);
    if (!sessionExists) {
      sessionExists = await safeDocExists(sessionRef);
    }

    if (!sessionExists) {
      await setDoc(sessionRef, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
    } else {
      await updateDoc(sessionRef, {
        updatedAtIso: payload.updatedAtIso,
        dayLabel: payload.dayLabel,
        dateStr: payload.dateStr,
        timeStr: payload.timeStr,
        title: payload.title,
        notes: payload.notes,
        photos: payload.photos,
        extraShots: payload.extraShots,
        updatedAt: serverTimestamp()
      });
    }
    knownShavingSessionIds.add(safeId);

    const latestOps = loadPendingOps();
    if (
      latestOps.pendingShavingUpsertIds[safeId] &&
      latestOps.pendingShavingUpsertIds[safeId] <= nowMs
    ) {
      delete latestOps.pendingShavingUpsertIds[safeId];
      savePendingOps(latestOps);
    }
    emitSyncStatus({
      status: hasAnyPendingSyncOps() ? 'syncing' : 'synced',
      lastSyncedAtIso: new Date().toISOString()
    });
  } catch (error) {
    if (isNetworkOrOfflineError(error)) {
      emitSyncStatus({ isOnline: false, status: 'offline_queued' });
      return;
    }
    handleFirestoreError(error, OperationType.WRITE, sessionPath);
  }
}

export async function deleteShavingSessionFromFirestore(sessionId: string): Promise<void> {
  if (isApplyingRemoteUpdate()) return;
  const safeId = sanitizeId(sessionId, 'shave');
  const nowMs = Date.now();

  const ops = loadPendingOps();
  ops.pendingShavingDeleteIds[safeId] = nowMs;
  delete ops.pendingShavingUpsertIds[safeId];
  savePendingOps(ops);

  const user = currentUser;
  if (!user || !user.emailVerified) return;

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    emitSyncStatus({ isOnline: false, status: 'offline_queued' });
    return;
  }

  const sessionPath = `users/${user.uid}/shavingSessions/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', user.uid, 'shavingSessions', safeId));
    knownShavingSessionIds.delete(safeId);
    const latestOps = loadPendingOps();
    if (
      latestOps.pendingShavingDeleteIds[safeId] &&
      latestOps.pendingShavingDeleteIds[safeId] <= nowMs
    ) {
      delete latestOps.pendingShavingDeleteIds[safeId];
      savePendingOps(latestOps);
    }
    emitSyncStatus({
      status: hasAnyPendingSyncOps() ? 'syncing' : 'synced',
      lastSyncedAtIso: new Date().toISOString()
    });
  } catch (error) {
    if (isNetworkOrOfflineError(error)) {
      emitSyncStatus({ isOnline: false, status: 'offline_queued' });
      return;
    }
    handleFirestoreError(error, OperationType.DELETE, sessionPath);
  }
}

export function notifyLocalStorageKeyChanged(keyAlias: string, storageKey: string): void {
  if (typeof window === 'undefined' || isApplyingRemoteUpdate()) return;
  const currentRaw = window.localStorage.getItem(storageKey) || '';
  const prevRaw = lastKnownHashes[keyAlias] ?? '';
  if (prevRaw === currentRaw) {
    return;
  }
  const nowMs = Date.now();
  lastKnownHashes[keyAlias] = currentRaw;
  setLastLocalEditMs(nowMs);
  recordDiffIntoPendingOps(keyAlias, prevRaw, currentRaw, nowMs);

  if (!currentUser || !currentUser.emailVerified) {
    emitSyncStatus({
      status: 'local_only'
    });
    return;
  }

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    emitSyncStatus({
      isOnline: false,
      status: 'offline_queued'
    });
    return;
  }

  if (keyAlias === 'POSTURE_COMPARISON') {
    if (postureDebounceTimer !== null) {
      window.clearTimeout(postureDebounceTimer);
    }
    emitSyncStatus({ status: 'syncing' });
    postureDebounceTimer = window.setTimeout(() => {
      postureDebounceTimer = null;
      void pushPostureToFirestore();
    }, 220);
    return;
  }

  if (appStateDebounceTimer !== null) {
    window.clearTimeout(appStateDebounceTimer);
  }
  emitSyncStatus({ status: 'syncing' });
  const delayMs = 15;
  appStateDebounceTimer = window.setTimeout(() => {
    appStateDebounceTimer = null;
    void pushAppStateToFirestore();
  }, delayMs);
}

async function reconcileOfflineChangesNow(forcePull = false): Promise<void> {
  const user = currentUser;
  if (!user || !user.emailVerified) return;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;
  if (isReconciling) return;

  const now = Date.now();
  const ops = loadPendingOps();
  const hasPending = hasAnyPendingSyncOps(ops);
  if (!hasPending && !forcePull) return;
  if (!hasPending && forcePull && now - lastReconcileCheckMs < 3000) return;

  isReconciling = true;
  lastReconcileCheckMs = now;
  try {
    const ref = doc(db, 'users', user.uid, 'appState', 'main');
    if (hasPendingAppStateOps(ops)) {
      const serverCheck = await safeServerDocGet(ref);
      if (serverCheck.exists && serverCheck.data) {
        setAppStateDocKnownExists(true);
        const merged = mergeRemoteWithPendingLocal(serverCheck.data, loadPendingOps());
        applyRemoteAppStateToLocalStorage(merged);
      }
      await pushAppStateToFirestore();
    } else if (forcePull) {
      const serverCheck = await safeServerDocGet(ref);
      if (serverCheck.exists && serverCheck.data) {
        setAppStateDocKnownExists(true);
        const remoteMs =
          typeof serverCheck.data.updatedAtMs === 'number' ? serverCheck.data.updatedAtMs : 0;
        const lastAppliedRemoteMs =
          parseInt(
            window.localStorage.getItem(SYNC_META_KEYS.LAST_REMOTE_APPLIED_MS) || '0',
            10
          ) || 0;
        const lastAppliedDeviceId =
          window.localStorage.getItem(SYNC_META_KEYS.LAST_REMOTE_DEVICE_ID) || '';
        const isBrandNewRemoteWrite =
          remoteMs !== lastAppliedRemoteMs ||
          (typeof serverCheck.data.deviceId === 'string' &&
            serverCheck.data.deviceId !== lastAppliedDeviceId);
        if (isBrandNewRemoteWrite) {
          applyRemoteAppStateToLocalStorage(serverCheck.data);
        }
        emitSyncStatus({
          status: hasAnyPendingSyncOps() ? 'syncing' : 'synced',
          lastSyncedAtIso: new Date().toISOString(),
          errorMessage: null
        });
      }
    }

    if (loadPendingOps().dirtySections.POSTURE_COMPARISON) {
      await pushPostureToFirestore();
    }

    const latestOps = loadPendingOps();
    const deleteIds = Object.keys(latestOps.pendingShavingDeleteIds);
    for (const delId of deleteIds) {
      await deleteShavingSessionFromFirestore(delId);
    }
    const upsertIds = Object.keys(latestOps.pendingShavingUpsertIds);
    if (upsertIds.length > 0 && shavingBridge) {
      const sessions = await shavingBridge.getAllSessions();
      for (const s of sessions) {
        if (latestOps.pendingShavingUpsertIds[sanitizeId(s.id, 'shave')]) {
          await pushShavingSessionToFirestore(s);
        }
      }
    }
  } catch (err) {
    if (!isNetworkOrOfflineError(err)) {
      emitSyncStatus({
        status: 'error',
        errorMessage: err instanceof Error ? err.message : 'Errore sincronizzazione'
      });
    }
  } finally {
    isReconciling = false;
  }
}

function detachAllFirestoreListeners() {
  for (const unsub of activeUnsubs) {
    try {
      unsub();
    } catch {
      // ignore
    }
  }
  activeUnsubs = [];
  knownPostureExistingSlots.clear();
  knownShavingSessionIds.clear();
}

function attachUserSyncListeners(user: User) {
  detachAllFirestoreListeners();
  void ensureUserProfileDoc(user);

  const uid = user.uid;

  // 1. Core AppState listener (offline cache + multi-phone real-time sync)
  const appStatePath = `users/${uid}/appState/main`;
  const appStateRef = doc(db, 'users', uid, 'appState', 'main');

  const unsubAppState = onSnapshot(
    appStateRef,
    { includeMetadataChanges: true },
    (snap) => {
      const pending = snap.metadata.hasPendingWrites;
      const fromCache = snap.metadata.fromCache;

      if (!snap.exists()) {
        // NEVER overwrite remote server while reading an empty local cache!
        if (fromCache) {
          emitSyncStatus({
            status: navigator.onLine
              ? 'syncing'
              : hasAnyPendingSyncOps()
              ? 'offline_queued'
              : 'offline_ready'
          });
          return;
        }
        // Server explicitly confirmed no doc exists yet -> upload local data cleanly
        setAppStateDocKnownExists(false);
        void pushAppStateToFirestore();
        return;
      }

      setAppStateDocKnownExists(true);
      const data = snap.data() as Record<string, any>;
      const remoteMs = typeof data.updatedAtMs === 'number' ? data.updatedAtMs : 0;
      const myDeviceId = getOrCreateDeviceId();

      // Skip our own in-flight echoes or while a local debounce write is about to run
      if ((pending && data.deviceId === myDeviceId) || appStateDebounceTimer !== null) {
        emitSyncStatus({
          status: navigator.onLine ? 'syncing' : 'offline_queued',
          hasPendingWrites: true
        });
        return;
      }

      const ops = loadPendingOps();
      if (hasPendingAppStateOps(ops)) {
        // We have un-synced local/offline edits -> merge ON TOP of latest remote state
        if (!fromCache || !navigator.onLine) {
          const merged = mergeRemoteWithPendingLocal(data, ops);
          applyRemoteAppStateToLocalStorage(merged);
        }
        if (navigator.onLine && !fromCache) {
          void pushAppStateToFirestore();
        } else {
          emitSyncStatus({
            status: navigator.onLine ? 'syncing' : 'offline_queued',
            hasPendingWrites: true
          });
        }
        return;
      }

      // No un-synced local edits -> accept remote data from the other phone (regardless of clock skew!)
      const lastAppliedRemoteMs =
        parseInt(window.localStorage.getItem(SYNC_META_KEYS.LAST_REMOTE_APPLIED_MS) || '0', 10) || 0;
      const lastAppliedDeviceId =
        window.localStorage.getItem(SYNC_META_KEYS.LAST_REMOTE_DEVICE_ID) || '';

      // First-time link safeguard: if this phone never synced before and remote has empty history while local has data, preserve & upload local data
      if (lastAppliedRemoteMs === 0 && !fromCache) {
        const remoteHabitCount = Object.keys(data.habitHistory || {}).length;
        const remoteMedsCount = Object.keys(data.medsHistory || {}).length;
        const remoteNotesCount = Array.isArray(data.userNotes) ? data.userNotes.length : 0;
        const localHabit = safeJsonParse<HabitHistoryMap>(
          window.localStorage.getItem(APP_DATA_STORAGE_KEYS.HABIT_HISTORY),
          {}
        );
        const localMeds = safeJsonParse<Record<string, any>>(
          window.localStorage.getItem(APP_DATA_STORAGE_KEYS.MEDS_HISTORY),
          {}
        );
        const localNotes = safeJsonParse<unknown[]>(
          window.localStorage.getItem(APP_DATA_STORAGE_KEYS.USER_NOTES),
          []
        );
        if (
          remoteHabitCount === 0 &&
          remoteMedsCount === 0 &&
          remoteNotesCount === 0 &&
          (Object.keys(localHabit).length > 0 ||
            Object.keys(localMeds).length > 0 ||
            localNotes.length > 0)
        ) {
          void pushAppStateToFirestore();
          return;
        }
      }

      const isBrandNewRemoteWrite =
        remoteMs !== lastAppliedRemoteMs ||
        (typeof data.deviceId === 'string' && data.deviceId !== lastAppliedDeviceId);

      if (isBrandNewRemoteWrite) {
        applyRemoteAppStateToLocalStorage(data);
      }

      emitSyncStatus({
        status: pending
          ? navigator.onLine
            ? 'syncing'
            : 'offline_queued'
          : navigator.onLine
          ? 'synced'
          : 'offline_ready',
        hasPendingWrites: pending || hasAnyPendingSyncOps(),
        lastSyncedAtIso: !pending && !fromCache ? new Date().toISOString() : currentSyncState.lastSyncedAtIso,
        errorMessage: null
      });
    },
    (error) => {
      if (isNetworkOrOfflineError(error)) {
        emitSyncStatus({
          isOnline: false,
          status: hasAnyPendingSyncOps() ? 'offline_queued' : 'offline_ready'
        });
        return;
      }
      emitSyncStatus({
        status: 'error',
        errorMessage: error.message
      });
      handleFirestoreError(error, OperationType.GET, appStatePath);
    }
  );
  activeUnsubs.push(unsubAppState);

  // 2. Posture Comparison Slots listener
  const postureColPath = `users/${uid}/postureSlots`;
  const postureQuery = query(
    collection(db, 'users', uid, 'postureSlots'),
    where('ownerId', '==', uid)
  );
  let initialPostureChecked = false;

  const unsubPosture = onSnapshot(
    postureQuery,
    { includeMetadataChanges: true },
    (snap) => {
      knownPostureExistingSlots.clear();
      snap.forEach((d) => knownPostureExistingSlots.add(d.id));

      if (snap.empty) {
        if (!initialPostureChecked && !snap.metadata.fromCache) {
          initialPostureChecked = true;
          const localPosture = safeJsonParse<PostureComparisonData | null>(
            window.localStorage.getItem(APP_DATA_STORAGE_KEYS.POSTURE_COMPARISON),
            null
          );
          if (
            localPosture &&
            (localPosture.normalPhotoUrl ||
              localPosture.normalPhotoUrl2 ||
              localPosture.goodPhotoUrl ||
              localPosture.goodPhotoUrl2 ||
              localPosture.notes)
          ) {
            void pushPostureToFirestore();
          }
        }
        return;
      }
      if (!snap.metadata.fromCache) {
        initialPostureChecked = true;
      }

      if (snap.metadata.hasPendingWrites || postureDebounceTimer !== null) return;

      // If local posture changes are queued offline, push local first instead of overwriting them
      if (loadPendingOps().dirtySections.POSTURE_COMPARISON) {
        if (navigator.onLine && !snap.metadata.fromCache) {
          void pushPostureToFirestore();
        }
        return;
      }

      const currentLocal = safeJsonParse<PostureComparisonData>(
        window.localStorage.getItem(APP_DATA_STORAGE_KEYS.POSTURE_COMPARISON),
        { normalPhotoUrl: '', normalPhotoUrl2: '', goodPhotoUrl: '', goodPhotoUrl2: '', notes: '' }
      );
      const nextPosture: PostureComparisonData = {
        normalPhotoUrl: '',
        normalPhotoUrl2: '',
        goodPhotoUrl: '',
        goodPhotoUrl2: '',
        notes: ''
      };

      snap.forEach((docSnap) => {
        const d = docSnap.data();
        if (docSnap.id === 'meta') {
          nextPosture.notes = String(d.notes || '');
          if (d.updatedAtStr) nextPosture.updatedAt = String(d.updatedAtStr);
        } else if (
          docSnap.id === 'normalPhotoUrl' ||
          docSnap.id === 'normalPhotoUrl2' ||
          docSnap.id === 'goodPhotoUrl' ||
          docSnap.id === 'goodPhotoUrl2'
        ) {
          nextPosture[docSnap.id] = String(d.value || '');
        }
      });

      const nextJson = JSON.stringify(nextPosture);
      if (nextJson !== JSON.stringify(currentLocal)) {
        runAsRemoteUpdate(() => {
          window.localStorage.setItem(APP_DATA_STORAGE_KEYS.POSTURE_COMPARISON, nextJson);
          snapshotLocalHashesFromStorage();
        });
        notifyAppDataUpdated();
      }
    },
    (error) => {
      if (isNetworkOrOfflineError(error)) return;
      emitSyncStatus({ status: 'error', errorMessage: error.message });
      handleFirestoreError(error, OperationType.LIST, postureColPath);
    }
  );
  activeUnsubs.push(unsubPosture);

  // 3. Shaving Sessions listener
  const shavingColPath = `users/${uid}/shavingSessions`;
  const shavingQuery = query(
    collection(db, 'users', uid, 'shavingSessions'),
    where('ownerId', '==', uid)
  );
  let initialShavingChecked = false;

  const unsubShaving = onSnapshot(
    shavingQuery,
    { includeMetadataChanges: true },
    (snap) => {
      knownShavingSessionIds.clear();
      snap.forEach((d) => knownShavingSessionIds.add(d.id));

      void (async () => {
        if (!shavingBridge) return;
        const localSessions = await shavingBridge.getAllSessions();
        const ops = loadPendingOps();

        if (snap.empty) {
          if (!initialShavingChecked && !snap.metadata.fromCache) {
            initialShavingChecked = true;
            for (const s of localSessions) {
              const safeId = sanitizeId(s.id, 'shave');
              if (!ops.pendingShavingDeleteIds[safeId]) {
                await pushShavingSessionToFirestore(s);
              }
            }
          }
          return;
        }

        const isFirstServerSnapshot = !initialShavingChecked && !snap.metadata.fromCache;
        if (!snap.metadata.fromCache) {
          initialShavingChecked = true;
        }

        if (snap.metadata.hasPendingWrites) return;

        // Flush any queued offline shaving deletes/upserts when online
        if (navigator.onLine && !snap.metadata.fromCache) {
          for (const delId of Object.keys(ops.pendingShavingDeleteIds)) {
            await deleteShavingSessionFromFirestore(delId);
          }
          for (const ls of localSessions) {
            const safeId = sanitizeId(ls.id, 'shave');
            if (ops.pendingShavingUpsertIds[safeId]) {
              await pushShavingSessionToFirestore(ls);
            }
          }
        }

        const latestOps = loadPendingOps();
        const remoteRawSessions: ShavingSession[] = [];
        snap.forEach((d) => {
          if (latestOps.pendingShavingDeleteIds[d.id] || latestOps.pendingShavingUpsertIds[d.id]) {
            return;
          }
          const data = d.data() as any;
          remoteRawSessions.push({
            id: data.id || d.id,
            createdAtIso: data.createdAtIso,
            updatedAtIso: data.updatedAtIso,
            dayLabel: data.dayLabel || '',
            dateStr: data.dateStr || '',
            timeStr: data.timeStr || '',
            title: data.title || 'Sessione Rasatura',
            notes: data.notes || '',
            photos: data.photos,
            extraShots: data.extraShots || []
          });
        });

        const resolvedSessions = await Promise.all(
          remoteRawSessions.map((rs) => resolveShavingSessionPhotos(uid, rs, localSessions))
        );

        const removedIds = snap
          .docChanges()
          .filter((c) => c.type === 'removed')
          .map((c) => c.doc.id)
          .filter((id) => !latestOps.pendingShavingUpsertIds[id]);

        if (isFirstServerSnapshot) {
          const remoteIds = new Set(resolvedSessions.map((s) => s.id));
          for (const ls of localSessions) {
            const safeId = sanitizeId(ls.id, 'shave');
            if (
              !remoteIds.has(ls.id) &&
              !removedIds.includes(ls.id) &&
              !latestOps.pendingShavingDeleteIds[safeId] &&
              ls.id !== 'shave_prima_rasatura_2026_11_14'
            ) {
              await pushShavingSessionToFirestore(ls);
            }
          }
        }

        await runAsRemoteUpdateAsync(async () => {
          if (shavingBridge) {
            for (const rid of removedIds) {
              await shavingBridge.deleteSession(rid);
            }
            if (resolvedSessions.length > 0) {
              await shavingBridge.importSessions(resolvedSessions);
            }
          }
        });
        notifyAppDataUpdated();
      })();
    },
    (error) => {
      if (isNetworkOrOfflineError(error)) return;
      emitSyncStatus({ status: 'error', errorMessage: error.message });
      handleFirestoreError(error, OperationType.LIST, shavingColPath);
    }
  );
  activeUnsubs.push(unsubShaving);

  if (typeof navigator === 'undefined' || navigator.onLine) {
    void reconcileOfflineChangesNow(true);
  }
}

export function initCloudSync(bridge: ShavingLocalBridge): void {
  shavingBridge = bridge;
  if (isInitialized) return;
  isInitialized = true;

  snapshotLocalHashesFromStorage();

  if (typeof window !== 'undefined') {
    window.addEventListener('online', () => {
      emitSyncStatus({
        isOnline: true,
        status: currentUser
          ? hasAnyPendingSyncOps()
            ? 'syncing'
            : 'synced'
          : 'local_only'
      });
      void reconcileOfflineChangesNow(true);
    });

    const flushPendingOnExit = () => {
      if (!currentUser || !currentUser.emailVerified) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      if (appStateDebounceTimer !== null) {
        window.clearTimeout(appStateDebounceTimer);
        appStateDebounceTimer = null;
        void pushAppStateToFirestore();
      }
      if (postureDebounceTimer !== null) {
        window.clearTimeout(postureDebounceTimer);
        postureDebounceTimer = null;
        void pushPostureToFirestore();
      }
    };

    window.addEventListener('pagehide', flushPendingOnExit);
    window.addEventListener('focus', () => {
      if (typeof navigator === 'undefined' || navigator.onLine) {
        void reconcileOfflineChangesNow(true);
      }
    });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        flushPendingOnExit();
      } else if (document.visibilityState === 'visible') {
        if (typeof navigator === 'undefined' || navigator.onLine) {
          void reconcileOfflineChangesNow(true);
        }
      }
    });

    window.addEventListener('offline', () => {
      emitSyncStatus({
        isOnline: false,
        status: currentUser
          ? hasAnyPendingSyncOps()
            ? 'offline_queued'
            : 'offline_ready'
          : 'local_only'
      });
    });
  }

  onAuthStateChanged(auth, (user) => {
    currentUser = user;
    if (user && user.emailVerified) {
      const onlineNow = typeof navigator !== 'undefined' ? navigator.onLine : true;
      emitSyncStatus({
        isAuthReady: true,
        isOnline: onlineNow,
        status: onlineNow
          ? 'syncing'
          : hasAnyPendingSyncOps()
          ? 'offline_queued'
          : 'offline_ready',
        userEmail: user.email || null,
        userUid: user.uid,
        errorMessage: null
      });
      attachUserSyncListeners(user);
    } else {
      detachAllFirestoreListeners();
      emitSyncStatus({
        isAuthReady: true,
        status: 'local_only',
        userEmail: null,
        userUid: null,
        errorMessage: null
      });
    }
  });
}

export async function signInWithGoogleForSync(): Promise<{
  ok: boolean;
  email?: string | null;
  error?: string;
}> {
  try {
    await authPersistenceReady;
    const result = await signInWithPopup(auth, googleProvider);
    return { ok: true, email: result.user.email };
  } catch (error: any) {
    const code = error?.code || '';
    let msg = error?.message || 'Accesso Google annullato o bloccato.';
    if (code === 'auth/popup-blocked') {
      msg = 'Popup bloccato dal telefono: consenti i popup per questo sito oppure aprilo in Chrome/Safari.';
    } else if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      msg = 'Finestra Google chiusa prima di completare il login.';
    } else if (code === 'auth/operation-not-supported-in-this-environment') {
      msg = 'Questo browser integrato blocca il login Google: apri il link direttamente in Chrome o Safari.';
    } else if (code === 'auth/unauthorized-domain') {
      msg = 'Dominio non autorizzato per il login Google.';
    } else if (code === 'auth/network-request-failed') {
      msg = 'Connessione assente: attiva internet per accedere con Google la prima volta.';
    }
    emitSyncStatus({ status: 'error', errorMessage: msg });
    return { ok: false, error: msg };
  }
}

export async function signOutFromSync(): Promise<void> {
  detachAllFirestoreListeners();
  setAppStateDocKnownExists(false);
  await firebaseSignOut(auth);
}

export async function forceSyncNow(): Promise<void> {
  const user = currentUser;
  if (!user || !user.emailVerified) return;
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    emitSyncStatus({ isOnline: false, status: 'offline_queued' });
    return;
  }

  emitSyncStatus({ status: 'syncing', errorMessage: null });

  const appStateRef = doc(db, 'users', user.uid, 'appState', 'main');
  const serverCheck = await safeServerDocGet(appStateRef);
  if (serverCheck.exists && serverCheck.data) {
    setAppStateDocKnownExists(true);
    const ops = loadPendingOps();
    if (hasPendingAppStateOps(ops)) {
      const merged = mergeRemoteWithPendingLocal(serverCheck.data, ops);
      applyRemoteAppStateToLocalStorage(merged);
      await pushAppStateToFirestore();
    } else {
      applyRemoteAppStateToLocalStorage(serverCheck.data);
    }
  } else {
    await pushAppStateToFirestore();
  }

  if (loadPendingOps().dirtySections.POSTURE_COMPARISON) {
    await pushPostureToFirestore();
  }

  if (shavingBridge) {
    const ops = loadPendingOps();
    for (const delId of Object.keys(ops.pendingShavingDeleteIds)) {
      await deleteShavingSessionFromFirestore(delId);
    }
    const sessions = await shavingBridge.getAllSessions();
    for (const s of sessions) {
      if (ops.pendingShavingUpsertIds[sanitizeId(s.id, 'shave')] || !knownShavingSessionIds.has(s.id)) {
        await pushShavingSessionToFirestore(s);
      }
    }
  }

  await getDocs(
    query(collection(db, 'users', user.uid, 'shavingSessions'), where('ownerId', '==', user.uid))
  );

  emitSyncStatus({
    status: hasAnyPendingSyncOps() ? 'syncing' : 'synced',
    lastSyncedAtIso: new Date().toISOString()
  });
}

export async function markAllLocalSectionsDirtyAndSync(): Promise<void> {
  if (typeof window === 'undefined') return;
  const nowMs = Date.now();
  const ops = loadPendingOps();
  for (const alias of APP_STATE_SECTION_ALIASES) {
    ops.dirtySections[alias] = nowMs;
  }
  if (window.localStorage.getItem(APP_DATA_STORAGE_KEYS.POSTURE_COMPARISON)) {
    ops.dirtySections.POSTURE_COMPARISON = nowMs;
  }
  savePendingOps(ops);
  snapshotLocalHashesFromStorage();

  if (shavingBridge) {
    try {
      const sessions = await shavingBridge.getAllSessions();
      const latestOps = loadPendingOps();
      for (const s of sessions) {
        latestOps.pendingShavingUpsertIds[sanitizeId(s.id, 'shave')] = nowMs;
      }
      savePendingOps(latestOps);
    } catch {
      // ignore
    }
  }

  if (currentUser && currentUser.emailVerified) {
    if (typeof navigator === 'undefined' || navigator.onLine) {
      await reconcileOfflineChangesNow();
    } else {
      emitSyncStatus({ isOnline: false, status: 'offline_queued' });
    }
  }
}

export function getSyncStatusSnapshot(): SyncStatusSnapshot {
  return currentSyncState;
}

export function subscribeSyncStatus(
  cb: (snapshot: SyncStatusSnapshot) => void
): () => void {
  statusListeners.add(cb);
  cb(currentSyncState);
  return () => {
    statusListeners.delete(cb);
  };
}
