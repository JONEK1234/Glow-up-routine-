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
  isOnline: boolean;
  hasPendingWrites: boolean;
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

const SYNC_META_KEYS = {
  DEVICE_ID: 'glowup_sync_device_id_v1',
  LAST_LOCAL_EDIT_MS: 'glowup_sync_last_local_edit_ms_v1',
  LAST_REMOTE_APPLIED_MS: 'glowup_sync_last_remote_applied_ms_v1',
  APP_STATE_KNOWN_EXISTS: 'glowup_sync_appstate_exists_v1'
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

const POSTURE_SLOT_KEYS = [
  'normalPhotoUrl',
  'normalPhotoUrl2',
  'goodPhotoUrl',
  'goodPhotoUrl2'
] as const;

let isInitialized = false;
let applyingRemoteDepth = 0;
let currentUser: User | null = null;
let appStateDocKnownExists = false;
let appStateDebounceTimer: number | null = null;
let postureDebounceTimer: number | null = null;
let shavingBridge: ShavingLocalBridge | null = null;
let activeUnsubs: Unsubscribe[] = [];

const lastKnownHashes: Record<string, string> = {};
const uploadedPhotoIds = new Set<string>();
const knownPostureExistingSlots = new Set<string>();
const knownShavingSessionIds = new Set<string>();

let currentSyncState: SyncStatusSnapshot = {
  status: 'local_only',
  isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
  hasPendingWrites: false,
  userEmail: null,
  userUid: null,
  lastSyncedAtIso: null,
  errorMessage: null
};

const statusListeners = new Set<(snapshot: SyncStatusSnapshot) => void>();

function emitSyncStatus(patch: Partial<SyncStatusSnapshot>) {
  currentSyncState = { ...currentSyncState, ...patch };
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

function getLastLocalEditMs(): number {
  try {
    const raw = window.localStorage.getItem(SYNC_META_KEYS.LAST_LOCAL_EDIT_MS);
    return raw ? parseInt(raw, 10) || 0 : 0;
  } catch {
    return 0;
  }
}

function setLastLocalEditMs(ms: number) {
  try {
    window.localStorage.setItem(SYNC_META_KEYS.LAST_LOCAL_EDIT_MS, String(ms));
  } catch {
    // ignore
  }
}

function hasAnyExistingLocalUserData(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean(
    window.localStorage.getItem(APP_DATA_STORAGE_KEYS.HABIT_HISTORY) ||
      window.localStorage.getItem(APP_DATA_STORAGE_KEYS.MEDS_HISTORY) ||
      window.localStorage.getItem(APP_DATA_STORAGE_KEYS.USER_NOTES) ||
      window.localStorage.getItem(APP_DATA_STORAGE_KEYS.ORDINE_START_DATE) ||
      window.localStorage.getItem(APP_DATA_STORAGE_KEYS.POSTURE_COMPARISON) ||
      window.localStorage.getItem(APP_DATA_STORAGE_KEYS.ROUTINE_PLANNER)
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
    ).slice(0, 500)
  );
  const mediaLinks = stripUndefinedDeep(
    safeJsonParse<unknown[]>(
      window.localStorage.getItem(APP_DATA_STORAGE_KEYS.MEDIA_LINKS),
      []
    ).slice(0, 200)
  );
  const storeProducts = stripUndefinedDeep(
    safeJsonParse<unknown[]>(
      window.localStorage.getItem(APP_DATA_STORAGE_KEYS.STORE_PRODUCTS),
      []
    ).slice(0, 100)
  );
  const progressPhotos = stripUndefinedDeep(
    safeJsonParse<unknown[]>(
      window.localStorage.getItem(APP_DATA_STORAGE_KEYS.PROGRESS_PHOTOS),
      []
    ).slice(0, 100)
  );

  const rawRoutinePlanner = safeJsonParse<RoutinePlannerState | null>(
    window.localStorage.getItem(APP_DATA_STORAGE_KEYS.ROUTINE_PLANNER),
    null
  );
  const sourceActivities = Array.isArray(rawRoutinePlanner?.activities)
    ? rawRoutinePlanner.activities
    : DEFAULT_FREE_TIME_ACTIVITIES;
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

function applyRemoteAppStateToLocalStorage(data: Record<string, any>) {
  runAsRemoteUpdate(() => {
    try {
      if (data.waterLog) {
        window.localStorage.setItem(APP_DATA_STORAGE_KEYS.WATER, JSON.stringify(data.waterLog));
      }
      if (Array.isArray(data.checklistItems) && data.checklistItems.length > 0) {
        const syncedItems = [...data.checklistItems];
        if (!syncedItems.some((item: ChecklistItem) => item && item.id === 'h_posture_stretch')) {
          const todayRecord =
            data.habitHistory && typeof data.habitHistory === 'object'
              ? data.habitHistory[getTodayLocalIso()] || {}
              : {};
          const postureHabit: ChecklistItem = {
            id: 'h_posture_stretch',
            title: 'Postura + Stretching',
            subtitle: 'Allineamento cervicale, chin tucks & mobilità',
            category: 'posture',
            completed: Boolean(todayRecord['h_posture_stretch'])
          };
          const lymphIdx = syncedItems.findIndex((item: ChecklistItem) => item && item.id === 'h_lymph');
          if (lymphIdx !== -1) {
            syncedItems.splice(lymphIdx + 1, 0, postureHabit);
          } else {
            const stepsIdx = syncedItems.findIndex((item: ChecklistItem) => item && item.id === 'h_steps');
            if (stepsIdx !== -1) {
              syncedItems.splice(stepsIdx, 0, postureHabit);
            } else {
              syncedItems.push(postureHabit);
            }
          }
        }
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
        const remoteEarlyUnlocks: Record<string, string> =
          rp.earlyUnlocks && typeof rp.earlyUnlocks === 'object' ? { ...rp.earlyUnlocks } : {};
        const localEditMs = getLastLocalEditMs();
        const remoteMs = typeof data.updatedAtMs === 'number' ? data.updatedAtMs : 0;
        if (localEditMs > remoteMs) {
          const localRp = safeJsonParse<RoutinePlannerState | null>(
            window.localStorage.getItem(APP_DATA_STORAGE_KEYS.ROUTINE_PLANNER),
            null
          );
          const todayIso = getTodayLocalIso();
          if (localRp?.earlyUnlocks && localRp.earlyUnlocks[todayIso]) {
            remoteEarlyUnlocks[todayIso] = localRp.earlyUnlocks[todayIso];
          }
        }
        const normalizedRp: RoutinePlannerState = {
          activities: Array.isArray(rp.activities) ? rp.activities : [],
          earlyUnlocks: remoteEarlyUnlocks,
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
      snapshotLocalHashesFromStorage();
    } catch (e) {
      console.error('Failed applying remote appState locally:', e);
    }
  });

  notifyAppDataUpdated();
}

async function ensureUserProfileDoc(user: User) {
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
    if (error instanceof Error && error.message.toLowerCase().includes('offline')) {
      return;
    }
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

async function safeDocExists(ref: ReturnType<typeof doc>): Promise<boolean> {
  try {
    const snap = await getDoc(ref);
    return snap.exists();
  } catch (err) {
    if (err instanceof Error && err.message.toLowerCase().includes('offline')) {
      return false;
    }
    throw err;
  }
}

async function pushAppStateToFirestore() {
  const user = currentUser;
  if (!user || !user.emailVerified) return;

  const path = `users/${user.uid}/appState/main`;
  const ref = doc(db, 'users', user.uid, 'appState', 'main');
  const fields = buildAppStateFieldsFromLocalStorage(user.uid);

  emitSyncStatus({
    status: navigator.onLine ? 'syncing' : 'offline_queued',
    errorMessage: null
  });

  try {
    let existsRemotely = appStateDocKnownExists;
    if (!existsRemotely) {
      existsRemotely = await safeDocExists(ref);
      appStateDocKnownExists = existsRemotely;
    }

    if (!existsRemotely) {
      await setDoc(ref, {
        ...fields,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
      appStateDocKnownExists = true;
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

    try {
      window.localStorage.setItem(
        SYNC_META_KEYS.LAST_REMOTE_APPLIED_MS,
        String(fields.updatedAtMs)
      );
    } catch {
      // ignore
    }

    emitSyncStatus({
      status: navigator.onLine ? 'synced' : 'offline_queued',
      lastSyncedAtIso: new Date().toISOString(),
      errorMessage: null
    });
  } catch (error) {
    emitSyncStatus({
      status: 'error',
      errorMessage: error instanceof Error ? error.message : 'Errore sync cloud'
    });
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

async function pushPostureToFirestore() {
  const user = currentUser;
  if (!user || !user.emailVerified) return;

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
      handleFirestoreError(error, OperationType.WRITE, slotPath);
    }
  }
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
    if (error instanceof Error && error.message.toLowerCase().includes('offline')) {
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
  const user = currentUser;
  if (!user || !user.emailVerified || isApplyingRemoteUpdate()) return;

  const safeId = sanitizeId(session.id, 'shave');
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
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, sessionPath);
  }
}

export async function deleteShavingSessionFromFirestore(sessionId: string): Promise<void> {
  const user = currentUser;
  if (!user || !user.emailVerified || isApplyingRemoteUpdate()) return;

  const safeId = sanitizeId(sessionId, 'shave');
  const sessionPath = `users/${user.uid}/shavingSessions/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', user.uid, 'shavingSessions', safeId));
    knownShavingSessionIds.delete(safeId);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, sessionPath);
  }
}

export function notifyLocalStorageKeyChanged(keyAlias: string, storageKey: string): void {
  if (typeof window === 'undefined' || isApplyingRemoteUpdate()) return;
  const currentRaw = window.localStorage.getItem(storageKey) || '';
  if (lastKnownHashes[keyAlias] === currentRaw) {
    return;
  }
  lastKnownHashes[keyAlias] = currentRaw;
  setLastLocalEditMs(Date.now());

  if (!currentUser || !currentUser.emailVerified) return;

  if (keyAlias === 'POSTURE_COMPARISON') {
    if (postureDebounceTimer !== null) {
      window.clearTimeout(postureDebounceTimer);
    }
    postureDebounceTimer = window.setTimeout(() => {
      postureDebounceTimer = null;
      void pushPostureToFirestore();
    }, 300);
    return;
  }

  if (appStateDebounceTimer !== null) {
    window.clearTimeout(appStateDebounceTimer);
  }
  const delayMs = keyAlias === 'ROUTINE_PLANNER' ? 60 : 260;
  appStateDebounceTimer = window.setTimeout(() => {
    appStateDebounceTimer = null;
    void pushAppStateToFirestore();
  }, delayMs);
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
  appStateDocKnownExists = false;
  knownPostureExistingSlots.clear();
  knownShavingSessionIds.clear();
}

function attachUserSyncListeners(user: User) {
  detachAllFirestoreListeners();
  void ensureUserProfileDoc(user);

  const uid = user.uid;

  // 1. Core AppState listener (with offline cache metadata)
  const appStatePath = `users/${uid}/appState/main`;
  const appStateRef = doc(db, 'users', uid, 'appState', 'main');
  let initialAppStateHandled = false;

  const unsubAppState = onSnapshot(
    appStateRef,
    { includeMetadataChanges: true },
    (snap) => {
      const pending = snap.metadata.hasPendingWrites;

      if (!snap.exists()) {
        appStateDocKnownExists = false;
        if (!initialAppStateHandled) {
          initialAppStateHandled = true;
          // Remote is empty -> upload local state (even if offline, queued in localCache!)
          void pushAppStateToFirestore();
        }
        return;
      }

      appStateDocKnownExists = true;
      const data = snap.data() as Record<string, any>;
      const remoteMs = typeof data.updatedAtMs === 'number' ? data.updatedAtMs : 0;
      const localEditMs = getLastLocalEditMs();
      const myDeviceId = getOrCreateDeviceId();

      // If we have local edits newer than remote on first attach (same or different device), push local
      if (!initialAppStateHandled) {
        initialAppStateHandled = true;
        if (localEditMs > remoteMs && hasAnyExistingLocalUserData()) {
          void pushAppStateToFirestore();
          return;
        }
      }

      // Skip applying our own pending local echoes or while a local push is queued
      if ((pending && data.deviceId === myDeviceId) || appStateDebounceTimer !== null) {
        emitSyncStatus({
          status: navigator.onLine ? 'syncing' : 'offline_queued',
          hasPendingWrites: true
        });
        return;
      }

      const lastAppliedRemoteMs = parseInt(
        window.localStorage.getItem(SYNC_META_KEYS.LAST_REMOTE_APPLIED_MS) || '0',
        10
      ) || 0;

      if (
        remoteMs > localEditMs &&
        (data.deviceId !== myDeviceId || remoteMs > lastAppliedRemoteMs)
      ) {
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
        hasPendingWrites: pending,
        lastSyncedAtIso: !pending ? new Date().toISOString() : currentSyncState.lastSyncedAtIso,
        errorMessage: null
      });
    },
    (error) => {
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
        if (!initialPostureChecked) {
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
      initialPostureChecked = true;

      if (snap.metadata.hasPendingWrites) return;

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

        if (snap.empty) {
          if (!initialShavingChecked) {
            initialShavingChecked = true;
            for (const s of localSessions) {
              await pushShavingSessionToFirestore(s);
            }
          }
          return;
        }

        const isFirstSnapshot = !initialShavingChecked;
        initialShavingChecked = true;

        if (snap.metadata.hasPendingWrites) return;

        const remoteRawSessions: ShavingSession[] = [];
        snap.forEach((d) => {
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

        // Delete locally any sessions removed remotely on another phone
        const removedIds = snap
          .docChanges()
          .filter((c) => c.type === 'removed')
          .map((c) => c.doc.id);

        if (isFirstSnapshot) {
          // Upload any purely local sessions created before login
          const remoteIds = new Set(resolvedSessions.map((s) => s.id));
          for (const ls of localSessions) {
            if (
              !remoteIds.has(ls.id) &&
              !removedIds.includes(ls.id) &&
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
      emitSyncStatus({ status: 'error', errorMessage: error.message });
      handleFirestoreError(error, OperationType.LIST, shavingColPath);
    }
  );
  activeUnsubs.push(unsubShaving);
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
          ? currentSyncState.hasPendingWrites
            ? 'syncing'
            : 'synced'
          : 'local_only'
      });
    });

    const flushPendingOnExit = () => {
      if (!currentUser || !currentUser.emailVerified) return;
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
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        flushPendingOnExit();
      }
    });

    window.addEventListener('offline', () => {
      emitSyncStatus({
        isOnline: false,
        status: currentUser
          ? currentSyncState.hasPendingWrites
            ? 'offline_queued'
            : 'offline_ready'
          : 'local_only'
      });
    });
  }

  onAuthStateChanged(auth, (user) => {
    currentUser = user;
    if (user && user.emailVerified) {
      emitSyncStatus({
        status: navigator.onLine ? 'syncing' : 'offline_ready',
        userEmail: user.email || null,
        userUid: user.uid,
        errorMessage: null
      });
      attachUserSyncListeners(user);
    } else {
      detachAllFirestoreListeners();
      emitSyncStatus({
        status: 'local_only',
        hasPendingWrites: false,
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
    const result = await signInWithPopup(auth, googleProvider);
    return { ok: true, email: result.user.email };
  } catch (error: any) {
    const msg = error?.message || 'Accesso Google annullato o bloccato.';
    emitSyncStatus({ status: 'error', errorMessage: msg });
    return { ok: false, error: msg };
  }
}

export async function signOutFromSync(): Promise<void> {
  detachAllFirestoreListeners();
  await firebaseSignOut(auth);
}

export async function forceSyncNow(): Promise<void> {
  const user = currentUser;
  if (!user || !user.emailVerified) return;

  await pushAppStateToFirestore();
  await pushPostureToFirestore();
  if (shavingBridge) {
    const sessions = await shavingBridge.getAllSessions();
    for (const s of sessions) {
      await pushShavingSessionToFirestore(s);
    }
  }

  // Also pull any missing remote updates
  const snap = await getDocs(
    query(collection(db, 'users', user.uid, 'shavingSessions'), where('ownerId', '==', user.uid))
  );
  void snap;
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
