import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  onAuthStateChanged,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import JSZip from 'jszip';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
  requestFcmTokenIfAvailable,
} from '@/src/lib/firebase';
import {
  buildMadridHealthCalendar,
  compute24hSummary,
  computeGrowthSpurtStatus,
  computeHandoffSummary,
  computeSleepWindowStatus,
  formatDurationCompact,
  getDayOfLife,
  getMadridDateKey,
  getMadridHour,
  type GrowthSpurtStatus,
  type HandoffSummary,
  type SleepWindowStatus,
  type Summary24h,
} from '@/src/lib/clinical';
import { dataUrlToBlob, type CompressedReportImage } from '@/src/lib/imageCompression';
import {
  DEFAULT_NOTIFICATION_PREFS,
  MEDICAL_REPORT_TYPES,
  type ActiveFeedingTimer,
  type ActiveSleepTimer,
  type BreastSide,
  type CareEvent,
  type CareEventType,
  type DeliveryType,
  type FamilyAlert,
  type FamilyDoc,
  type FamilyMember,
  type FeedingType,
  type MamaCheckin,
  type MedicalReport,
  type MedicalReportPage,
  type MedicalReportType,
  type MilkStashItem,
  type NightModePref,
  type NotificationPrefs,
  type ParentRole,
  type PediatricQuestion,
  type PediatricVisit,
  type PoopColorId,
  type ScheduleItem,
  type UsefulPhones,
  type UserProfile,
} from '@/src/types/nido';

export interface UndoToastState {
  id: string;
  eventId: string;
  label: string;
  expiresAt: number;
}

export interface InAppReminder {
  id: string;
  title: string;
  body: string;
  kind: 'toma' | 'panal' | 'medicacion' | 'mama' | 'cita' | 'sueno';
}

interface CreateFamilyInput {
  babyName: string;
  birthDateTime: string;
  birthWeightGrams: number;
  gestationalWeeks: number;
  feedingType: FeedingType;
  deliveryType: DeliveryType;
  hadEpisiotomyOrTear: boolean;
  myRole: ParentRole;
  myName: string;
}

interface NidoContextValue {
  authReady: boolean;
  user: User | null;
  profile: UserProfile | null;
  family: FamilyDoc | null;
  familyLoading: boolean;
  members: FamilyMember[];
  events: CareEvent[];
  eventsWindowStartMs: number;
  lastEventMutation: {
    seq: number;
    id: string;
    deleted?: boolean;
    updatedPatch?: Partial<CareEvent>;
  } | null;
  fetchEventsInRange: (startMs: number, endMs?: number) => Promise<CareEvent[]>;
  fetchWeightEvents: () => Promise<CareEvent[]>;
  fetchAlertsSince: (sinceMs: number) => Promise<FamilyAlert[]>;
  mamaCheckins: MamaCheckin[];
  milkStash: MilkStashItem[];
  schedules: ScheduleItem[];
  alerts: FamilyAlert[];
  medicalReports: MedicalReport[];
  pediatricQuestions: PediatricQuestion[];
  pediatricVisits: PediatricVisit[];
  summary24h: Summary24h | null;
  sleepWindow: SleepWindowStatus | null;
  handoffSummary: HandoffSummary | null;
  acknowledgeHandoff: () => Promise<void>;
  growthSpurt: GrowthSpurtStatus | null;
  dismissGrowthSpurt: () => void;
  dayOfLife: number;
  isDark: boolean;
  nowMs: number;
  toast: UndoToastState | null;
  dismissToast: () => void;
  editingEvent: CareEvent | null;
  setEditingEvent: (ev: CareEvent | null) => void;
  activeReminders: InAppReminder[];
  dismissReminder: (id: string) => void;

  // Auth & Family setup
  signOut: () => Promise<void>;
  refreshUser: () => Promise<void>;
  createFamily: (input: CreateFamilyInput) => Promise<void>;
  joinFamily: (inviteCode: string, role: ParentRole, displayName: string) => Promise<void>;
  updateFamilyConfig: (patch: Partial<FamilyDoc>) => Promise<void>;
  updateUsefulPhones: (phones: UsefulPhones) => Promise<void>;
  updateNightMode: (mode: NightModePref) => Promise<void>;
  updateNotificationPrefs: (prefs: NotificationPrefs) => Promise<void>;
  enablePushNotifications: () => Promise<{ granted: boolean; reason?: string }>;

  // Care Events & Timers
  logQuickEvent: (
    type: CareEventType,
    details: Record<string, unknown>,
    options?: {
      timestampMs?: number;
      endTimestampMs?: number;
      notes?: string;
      toastLabel?: string;
      lastBreastUsed?: BreastSide;
      lastPoopColor?: PoopColorId;
    }
  ) => Promise<string | null>;
  updateCareEvent: (eventId: string, patch: Partial<CareEvent>) => Promise<void>;
  deleteCareEvent: (eventId: string) => Promise<void>;
  undoToastEvent: () => Promise<void>;

  startFeedingTimer: (side: BreastSide) => Promise<void>;
  switchFeedingTimerSide: () => Promise<void>;
  stopFeedingTimer: () => Promise<void>;
  cancelFeedingTimer: () => Promise<void>;

  startSleepTimer: () => Promise<void>;
  stopSleepTimer: () => Promise<void>;
  cancelSleepTimer: () => Promise<void>;

  // Mother, Milk, Schedules, Alerts
  saveMamaCheckin: (
    payload: Omit<MamaCheckin, 'id' | 'authorUid' | 'authorRole' | 'createdAt' | 'updatedAt'>
  ) => Promise<void>;
  addMilkStash: (
    item: Omit<MilkStashItem, 'id' | 'authorUid' | 'authorRole' | 'createdAt' | 'updatedAt'>
  ) => Promise<void>;
  updateMilkStashStatus: (id: string, status: MilkStashItem['status']) => Promise<void>;
  addSchedule: (
    item: Omit<ScheduleItem, 'id' | 'authorUid' | 'createdAt' | 'updatedAt'>
  ) => Promise<void>;
  updateSchedule: (id: string, patch: Partial<ScheduleItem>) => Promise<void>;
  logMedicationDose: (schedule: ScheduleItem, timestampMs?: number) => Promise<void>;
  seedMadridHealthCalendar: () => Promise<{ addedCount: number }>;
  toggleScheduleTakenToday: (item: ScheduleItem) => Promise<void>;
  toggleScheduleCompleted: (item: ScheduleItem) => Promise<void>;
  deleteSchedule: (id: string) => Promise<void>;
  createFamilyAlert: (
    severity: 'amber' | 'red',
    target: 'bebe' | 'mama',
    title: string,
    message: string
  ) => Promise<void>;
  resolveAlert: (id: string) => Promise<void>;

  // Pediatric Visits & Questions
  addPediatricQuestion: (text: string) => Promise<void>;
  togglePediatricQuestionAnswered: (q: PediatricQuestion) => Promise<void>;
  deletePediatricQuestion: (id: string) => Promise<void>;
  savePediatricVisit: (input: {
    visitAtMs?: number;
    weightGrams?: number;
    heightCm?: number;
    notes?: string;
  }) => Promise<void>;
  deletePediatricVisit: (id: string) => Promise<void>;

  // Medical Reports
  addMedicalReport: (input: {
    dateISO: string;
    reportType: MedicalReportType;
    title?: string;
    notes?: string;
    pages: CompressedReportImage[];
  }) => Promise<string | null>;
  fetchMedicalReportPages: (reportId: string) => Promise<MedicalReportPage[]>;
  deleteMedicalReport: (reportId: string) => Promise<void>;
  downloadAllReportsZip: () => Promise<{ count: number }>;

  // Backup & Test Mode Reset
  exportBackupJson: () => Promise<void>;
  exportEventsCsv: () => Promise<void>;
  importBackupJson: (rawJson: string) => Promise<{ importedCount: number }>;
  clearAllTestData: () => Promise<{ deletedCount: number; partnerCheckinsRemaining: number }>;
}

const NidoContext = createContext<NidoContextValue | null>(null);

function makeId(prefix = ''): string {
  const rnd = Math.random().toString(36).slice(2, 10);
  return `${prefix}${Date.now().toString(36)}_${rnd}`;
}

function makeInviteCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = 'NIDO';
  for (let i = 0; i < 4; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

export const NidoProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [family, setFamily] = useState<FamilyDoc | null>(null);
  const [familyLoading, setFamilyLoading] = useState(true);
  const [members, setMembers] = useState<FamilyMember[]>([]);
  const [events, setEvents] = useState<CareEvent[]>([]);
  const [publicCheckins, setPublicCheckins] = useState<MamaCheckin[]>([]);
  const [myCheckins, setMyCheckins] = useState<MamaCheckin[]>([]);
  const [milkStash, setMilkStash] = useState<MilkStashItem[]>([]);
  const [schedules, setSchedules] = useState<ScheduleItem[]>([]);
  const [alerts, setAlerts] = useState<FamilyAlert[]>([]);
  const [medicalReports, setMedicalReports] = useState<MedicalReport[]>([]);
  const [pediatricQuestions, setPediatricQuestions] = useState<PediatricQuestion[]>([]);
  const [pediatricVisits, setPediatricVisits] = useState<PediatricVisit[]>([]);

  const [nowMs, setNowMs] = useState(() => Date.now());
  const [eventsWindowStartMs, setEventsWindowStartMs] = useState(
    () => Date.now() - 14 * 24 * 60 * 60 * 1000
  );
  const [lastEventMutation, setLastEventMutation] = useState<{
    seq: number;
    id: string;
    deleted?: boolean;
    updatedPatch?: Partial<CareEvent>;
  } | null>(null);
  const [toast, setToast] = useState<UndoToastState | null>(null);
  const [editingEvent, setEditingEvent] = useState<CareEvent | null>(null);
  const [dismissedReminderIds, setDismissedReminderIds] = useState<string[]>([]);
  const [handoffAnchorMs, setHandoffAnchorMs] = useState<number | null>(null);
  const [dismissedSpurtKey, setDismissedSpurtKey] = useState<string | null>(null);
  const lastNotifiedRef = useRef<Record<string, number>>({});
  const hasPendingHandoffRef = useRef(false);
  const cordBackfilledRef = useRef<Set<string>>(new Set());
  const medsBackfilledRef = useRef<Set<string>>(new Set());

  // Live 1-second clock for running timers & status text
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  // Auto-expire undo toast after 5s
  useEffect(() => {
    if (!toast) return;
    const delay = Math.max(0, toast.expiresAt - Date.now());
    const timer = window.setTimeout(() => setToast(null), delay);
    return () => window.clearTimeout(timer);
  }, [toast]);

  // Night mode management (automatic 21:00–07:30 Europe/Madrid)
  const isDark = useMemo(() => {
    const pref = family?.nightMode ?? 'auto';
    if (pref === 'oscuro') return true;
    if (pref === 'claro') return false;
    const hour = getMadridHour(nowMs);
    return hour >= 21 || hour < 7;
  }, [family?.nightMode, nowMs]);

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', isDark ? '#111512' : '#5B7B65');
    }
  }, [isDark]);

  // Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
      if (!firebaseUser) {
        setProfile(null);
        setFamily(null);
        setMembers([]);
        setEvents([]);
        setPublicCheckins([]);
        setMyCheckins([]);
        setMilkStash([]);
        setSchedules([]);
        setAlerts([]);
        setMedicalReports([]);
        setPediatricQuestions([]);
        setPediatricVisits([]);
        setHandoffAnchorMs(null);
        setFamilyLoading(false);
      }
    });
    return unsub;
  }, []);

  // User profile listener
  useEffect(() => {
    if (!authReady || !user || !user.emailVerified) {
      return;
    }
    setFamilyLoading(true);
    const userRef = doc(db, 'users', user.uid);
    const unsub = onSnapshot(
      userRef,
      (snap) => {
        if (snap.exists()) {
          setProfile(snap.data() as UserProfile);
        } else {
          setProfile(null);
          setFamilyLoading(false);
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, `users/${user.uid}`)
    );
    return unsub;
  }, [authReady, user]);

  // Fallback: if user profile has no familyId yet, check if they are already in a family via memberUids query
  useEffect(() => {
    if (!authReady || !user || !user.emailVerified) return;
    if (profile?.familyId) return;

    const q = query(collection(db, 'families'), where('memberUids', 'array-contains', user.uid));
    const unsub = onSnapshot(
      q,
      (snap) => {
        if (!snap.empty) {
          const docSnap = snap.docs[0];
          setFamily({ id: docSnap.id, ...(docSnap.data() as Omit<FamilyDoc, 'id'>) });
        } else {
          setFamily(null);
        }
        setFamilyLoading(false);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'families')
    );
    return unsub;
  }, [authReady, user, profile?.familyId]);

  const activeFamilyId = profile?.familyId || family?.id || null;

  // Family & subcollections real-time listeners
  useEffect(() => {
    if (!authReady || !user || !user.emailVerified || !activeFamilyId) {
      return;
    }

    const cutoff14dMs = Date.now() - 14 * 24 * 60 * 60 * 1000;
    const cutoff30dMs = Date.now() - 30 * 24 * 60 * 60 * 1000;
    setEventsWindowStartMs(cutoff14dMs);

    const famRef = doc(db, 'families', activeFamilyId);
    const unsubFam = onSnapshot(
      famRef,
      (snap) => {
        if (snap.exists()) {
          setFamily({ id: snap.id, ...(snap.data() as Omit<FamilyDoc, 'id'>) });
        } else {
          setFamily(null);
        }
        setFamilyLoading(false);
      },
      (err) => handleFirestoreError(err, OperationType.GET, `families/${activeFamilyId}`)
    );

    const unsubMembers = onSnapshot(
      collection(db, 'families', activeFamilyId, 'members'),
      (snap) => {
        setMembers(snap.docs.map((d) => d.data() as FamilyMember));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `families/${activeFamilyId}/members`)
    );

    const eventsQuery = query(
      collection(db, 'families', activeFamilyId, 'events'),
      where('timestampMs', '>=', cutoff14dMs),
      orderBy('timestampMs', 'desc')
    );
    const unsubEvents = onSnapshot(
      eventsQuery,
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CareEvent, 'id'>) }));
        list.sort((a, b) => b.timestampMs - a.timestampMs);
        setEvents(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `families/${activeFamilyId}/events`)
    );

    const checkinsCol = collection(db, 'families', activeFamilyId, 'mamaCheckins');
    const unsubPublicCheckins = onSnapshot(
      query(checkinsCol, where('isPrivate', '==', false)),
      (snap) => {
        setPublicCheckins(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<MamaCheckin, 'id'>) }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `families/${activeFamilyId}/mamaCheckins`)
    );

    const unsubMyCheckins = onSnapshot(
      query(checkinsCol, where('authorUid', '==', user.uid)),
      (snap) => {
        setMyCheckins(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<MamaCheckin, 'id'>) }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `families/${activeFamilyId}/mamaCheckins`)
    );

    const unsubMilk = onSnapshot(
      collection(db, 'families', activeFamilyId, 'milkStash'),
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<MilkStashItem, 'id'>) }));
        list.sort((a, b) => b.pumpedAtMs - a.pumpedAtMs);
        setMilkStash(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `families/${activeFamilyId}/milkStash`)
    );

    const unsubSchedules = onSnapshot(
      collection(db, 'families', activeFamilyId, 'schedules'),
      (snap) => {
        setSchedules(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ScheduleItem, 'id'>) }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `families/${activeFamilyId}/schedules`)
    );

    // Alerts: real-time listener loads ONLY unresolved alerts OR alerts from the last 30 days
    let unresolvedAlertsList: FamilyAlert[] = [];
    let recentAlertsList: FamilyAlert[] = [];
    const syncMergedAlerts = () => {
      const map = new Map<string, FamilyAlert>();
      for (const a of recentAlertsList) map.set(a.id, a);
      for (const a of unresolvedAlertsList) map.set(a.id, a);
      setAlerts(Array.from(map.values()));
    };
    const alertsCol = collection(db, 'families', activeFamilyId, 'alerts');
    const unsubUnresolvedAlerts = onSnapshot(
      query(alertsCol, where('resolved', '==', false)),
      (snap) => {
        unresolvedAlertsList = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<FamilyAlert, 'id'>),
        }));
        syncMergedAlerts();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `families/${activeFamilyId}/alerts`)
    );
    const unsubRecentAlerts = onSnapshot(
      query(alertsCol, where('createdAt', '>=', Timestamp.fromMillis(cutoff30dMs))),
      (snap) => {
        recentAlertsList = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<FamilyAlert, 'id'>),
        }));
        syncMergedAlerts();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `families/${activeFamilyId}/alerts`)
    );

    const unsubMedicalReports = onSnapshot(
      collection(db, 'families', activeFamilyId, 'medicalReports'),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<MedicalReport, 'id'>),
        }));
        list.sort((a, b) => b.dateISO.localeCompare(a.dateISO) || b.id.localeCompare(a.id));
        setMedicalReports(list);
      },
      (err) =>
        handleFirestoreError(err, OperationType.LIST, `families/${activeFamilyId}/medicalReports`)
    );

    const unsubPediatricQuestions = onSnapshot(
      collection(db, 'families', activeFamilyId, 'pediatricQuestions'),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<PediatricQuestion, 'id'>),
        }));
        list.sort((a, b) => Number(a.answered) - Number(b.answered) || b.id.localeCompare(a.id));
        setPediatricQuestions(list);
      },
      (err) =>
        handleFirestoreError(
          err,
          OperationType.LIST,
          `families/${activeFamilyId}/pediatricQuestions`
        )
    );

    const unsubPediatricVisits = onSnapshot(
      collection(db, 'families', activeFamilyId, 'pediatricVisits'),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<PediatricVisit, 'id'>),
        }));
        list.sort((a, b) => b.visitAtMs - a.visitAtMs);
        setPediatricVisits(list);
      },
      (err) =>
        handleFirestoreError(err, OperationType.LIST, `families/${activeFamilyId}/pediatricVisits`)
    );

    return () => {
      unsubFam();
      unsubMembers();
      unsubEvents();
      unsubPublicCheckins();
      unsubMyCheckins();
      unsubMilk();
      unsubSchedules();
      unsubUnresolvedAlerts();
      unsubRecentAlerts();
      unsubMedicalReports();
      unsubPediatricQuestions();
      unsubPediatricVisits();
    };
  }, [authReady, user, activeFamilyId]);

  const mamaCheckins = useMemo(() => {
    const map = new Map<string, MamaCheckin>();
    for (const c of publicCheckins) map.set(c.id, c);
    for (const c of myCheckins) map.set(c.id, c);
    return Array.from(map.values()).sort((a, b) => b.timestampMs - a.timestampMs);
  }, [publicCheckins, myCheckins]);

  const dayOfLife = useMemo(() => {
    if (!family) return 1;
    return getDayOfLife(family.birthDateTime, nowMs);
  }, [family, nowMs]);

  const summary24h = useMemo(() => {
    if (!family) return null;
    return compute24hSummary(events, family, nowMs);
  }, [events, family, nowMs]);

  const sleepWindow = useMemo(() => {
    if (!family) return null;
    return computeSleepWindowStatus(events, family.activeSleepTimer, dayOfLife, nowMs);
  }, [events, family, dayOfLife, nowMs]);

  // One-time legacy backfill for families created before cordFallenAtMs / lastTakenAtMs existed
  useEffect(() => {
    if (!family || family.cordFallenAtMs !== undefined) return;
    if (cordBackfilledRef.current.has(family.id)) return;

    const inWindowFallen = events
      .filter((e) => e.type === 'umbilical' && e.details?.fallen === true && e.timestampMs > 0)
      .sort((a, b) => b.timestampMs - a.timestampMs)[0];

    if (inWindowFallen) {
      cordBackfilledRef.current.add(family.id);
      void updateDoc(doc(db, 'families', family.id), {
        cordFallenAtMs: inWindowFallen.timestampMs,
        updatedAt: serverTimestamp(),
      }).catch(() => {});
      return;
    }

    if (dayOfLife >= 14) {
      cordBackfilledRef.current.add(family.id);
      void getDocs(
        query(collection(db, 'families', family.id, 'events'), where('type', '==', 'umbilical'))
      )
        .then((snap) => {
          let latestMs: number | null = null;
          for (const d of snap.docs) {
            const ev = d.data() as Omit<CareEvent, 'id'>;
            if (ev.details?.fallen === true && typeof ev.timestampMs === 'number' && ev.timestampMs > 0) {
              if (latestMs === null || ev.timestampMs > latestMs) latestMs = ev.timestampMs;
            }
          }
          return updateDoc(doc(db, 'families', family.id), {
            cordFallenAtMs: latestMs,
            updatedAt: serverTimestamp(),
          });
        })
        .catch(() => {});
    }
  }, [family, events, dayOfLife]);

  useEffect(() => {
    if (!family) return;
    if (medsBackfilledRef.current.has(family.id)) return;
    const needingBackfill = schedules.filter(
      (s) =>
        s.target === 'bebe' &&
        s.kind !== 'cita' &&
        s.lastTakenAtMs === undefined &&
        Boolean(s.lastTakenDateKey)
    );
    if (needingBackfill.length === 0) return;

    medsBackfilledRef.current.add(family.id);
    void getDocs(
      query(collection(db, 'families', family.id, 'events'), where('type', '==', 'medication_log'))
    )
      .then((snap) => {
        const medLogs = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<CareEvent, 'id'>) }))
          .sort((a, b) => b.timestampMs - a.timestampMs);
        const batch = writeBatch(db);
        let hasUpdates = false;
        for (const s of needingBackfill) {
          const normalizedTitle = s.title.trim().toLowerCase();
          const match = medLogs.find(
            (ev) =>
              ev.details?.scheduleId === s.id ||
              (!ev.details?.scheduleId &&
                String(ev.details?.title ?? '').trim().toLowerCase() === normalizedTitle)
          );
          if (match) {
            batch.update(doc(db, 'families', family.id, 'schedules', s.id), {
              lastTakenAtMs: match.timestampMs,
              lastTakenByRole: match.authorRole,
              updatedAt: serverTimestamp(),
            });
            hasUpdates = true;
          }
        }
        if (hasUpdates) return batch.commit();
      })
      .catch(() => {});
  }, [family, schedules]);

  const myRole: ParentRole = useMemo(() => {
    if (profile?.role) return profile.role;
    const m = members.find((x) => x.uid === user?.uid);
    return m?.role ?? 'mama';
  }, [profile?.role, members, user?.uid]);

  // Modo Relevo anchor & cross-device persistence
  const persistLastSeen = useCallback(
    async (ts: number) => {
      if (!family || !user) return;
      try {
        localStorage.setItem(`nido_last_seen_${family.id}_${user.uid}`, String(ts));
      } catch {
        // Ignore storage errors
      }
      const memberDoc = members.find((m) => m.uid === user.uid);
      if (memberDoc) {
        try {
          await updateDoc(doc(db, 'families', family.id, 'members', user.uid), {
            lastSeenAtMs: ts,
          });
        } catch {
          // Non-fatal if offline; localStorage holds local cursor
        }
      }
    },
    [family, user, members]
  );

  useEffect(() => {
    if (!family || !user) return;
    const storageKey = `nido_last_seen_${family.id}_${user.uid}`;
    let localMs = 0;
    try {
      localMs = Number(localStorage.getItem(storageKey) ?? 0) || 0;
    } catch {
      localMs = 0;
    }
    const serverMs = members.find((m) => m.uid === user.uid)?.lastSeenAtMs ?? 0;
    const bestStored = Math.max(localMs, serverMs);

    if (bestStored > 0) {
      setHandoffAnchorMs((prev) => (prev === null ? bestStored : prev));
    } else {
      // First time with Modo Relevo: anchor at user's latest event in last 24h (or now)
      const myLatest = events.find((e) => e.authorUid === user.uid)?.timestampMs ?? 0;
      const fallback =
        myLatest > Date.now() - 24 * 60 * 60 * 1000 ? myLatest : Date.now();
      setHandoffAnchorMs((prev) => (prev === null ? fallback : prev));
      try {
        localStorage.setItem(storageKey, String(fallback));
      } catch {
        // Ignore
      }
    }
  }, [family, user, members, events]);

  const handoffSummary = useMemo(() => {
    if (!family || !user || handoffAnchorMs === null) return null;
    return computeHandoffSummary({
      events,
      mamaCheckins,
      alerts,
      activeFeedingTimer: family.activeFeedingTimer,
      activeSleepTimer: family.activeSleepTimer,
      lastBreastUsed: family.lastBreastUsed,
      feedingType: family.feedingType,
      currentUserUid: user.uid,
      sinceMs: handoffAnchorMs,
      dayOfLife,
      nowMs,
    });
  }, [family, user, handoffAnchorMs, events, mamaCheckins, alerts, dayOfLife, nowMs]);

  useEffect(() => {
    hasPendingHandoffRef.current = handoffSummary !== null;
  }, [handoffSummary]);

  const acknowledgeHandoff = useCallback(async () => {
    const ts = Date.now();
    setHandoffAnchorMs(ts);
    await persistLastSeen(ts);
  }, [persistLastSeen]);

  // Update lastSeen when user leaves foreground IF there are no unread partner items,
  // and reload anchor on return so Modo Relevo picks up away-time accurately.
  useEffect(() => {
    if (!family || !user) return;
    const storageKey = `nido_last_seen_${family.id}_${user.uid}`;
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        if (!hasPendingHandoffRef.current) {
          const now = Date.now();
          try {
            localStorage.setItem(storageKey, String(now));
          } catch {
            // Ignore
          }
          void persistLastSeen(now);
        }
      } else if (document.visibilityState === 'visible') {
        try {
          const saved = Number(localStorage.getItem(storageKey) ?? 0) || 0;
          const serverSaved = members.find((m) => m.uid === user.uid)?.lastSeenAtMs ?? 0;
          const best = Math.max(saved, serverSaved);
          if (best > 0) setHandoffAnchorMs(best);
        } catch {
          // Ignore
        }
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [family, user, members, persistLastSeen]);

  // Growth Spurt detection & 1-tap dismissal
  const rawGrowthSpurt = useMemo(() => {
    if (!family) return null;
    return computeGrowthSpurtStatus(events, dayOfLife, nowMs);
  }, [family, events, dayOfLife, nowMs]);

  useEffect(() => {
    if (!family) {
      setDismissedSpurtKey(null);
      return;
    }
    try {
      setDismissedSpurtKey(localStorage.getItem(`nido_spurt_dismissed_${family.id}`));
    } catch {
      setDismissedSpurtKey(null);
    }
  }, [family]);

  const growthSpurt = useMemo(() => {
    if (!rawGrowthSpurt) return null;
    if (dismissedSpurtKey === rawGrowthSpurt.windowKey) return null;
    return rawGrowthSpurt;
  }, [rawGrowthSpurt, dismissedSpurtKey]);

  const dismissGrowthSpurt = useCallback(() => {
    if (!family || !rawGrowthSpurt) return;
    setDismissedSpurtKey(rawGrowthSpurt.windowKey);
    try {
      localStorage.setItem(`nido_spurt_dismissed_${family.id}`, rawGrowthSpurt.windowKey);
    } catch {
      // Ignore
    }
  }, [family, rawGrowthSpurt]);

  // Reminder engine (local Web Notification + In-app banner fallback)
  const activeReminders = useMemo<InAppReminder[]>(() => {
    if (!family || !summary24h) return [];
    const prefs = profile?.notificationPrefs ?? DEFAULT_NOTIFICATION_PREFS;
    const list: InAppReminder[] = [];
    const hour = getMadridHour(nowMs);
    const todayKey = getMadridDateKey(nowMs);
    const tomorrowKey = getMadridDateKey(nowMs + 24 * 60 * 60 * 1000);

    // Quiet hours check for feeding reminder
    const isQuietTime = (() => {
      if (!prefs.quietHoursEnabled) return false;
      const startH = Number(prefs.quietStart.split(':')[0] ?? 23);
      const endH = Number(prefs.quietEnd.split(':')[0] ?? 7);
      if (startH > endH) return hour >= startH || hour < endH;
      return hour >= startH && hour < endH;
    })();

    // 1. Feeding interval reminder
    if (
      (prefs.feedingReminderEnabled ?? true) &&
      summary24h.lastFeedMs &&
      !family.activeFeedingTimer &&
      !isQuietTime
    ) {
      const hoursSince = (nowMs - summary24h.lastFeedMs) / (1000 * 60 * 60);
      if (hoursSince >= prefs.feedingIntervalHours) {
        list.push({
          id: `toma-${Math.floor(summary24h.lastFeedMs / 60000)}`,
          kind: 'toma',
          title: `Han pasado ${Math.floor(hoursSince)} h desde la última toma`,
          body: `Si ${family.babyName} da señales de hambre, puedes iniciar la toma en un toque.`,
        });
      }
    }

    // 2. Afternoon diaper check (>= 16:00)
    if (
      prefs.diaperAfternoonAlert &&
      hour >= 16 &&
      summary24h.wetCount < summary24h.diaperRef.minWet
    ) {
      list.push({
        id: `panal-${todayKey}`,
        kind: 'panal',
        title: 'Pañales por debajo de la referencia hoy',
        body: `Lleváis ${summary24h.wetCount}/${summary24h.diaperRef.minWet} mojados en 24 h.`,
      });
    }

    // 3. Scheduled medications & supplements due today
    if (prefs.medsReminder) {
      const currentHHMM = `${String(hour).padStart(2, '0')}:${String(
        new Date(nowMs).getMinutes()
      ).padStart(2, '0')}`;
      for (const s of schedules) {
        if (!s.enabled || s.kind === 'cita') continue;
        if (s.lastTakenDateKey === todayKey) continue;
        if (s.timeHHMM && currentHHMM >= s.timeHHMM) {
          list.push({
            id: `med-${s.id}-${todayKey}`,
            kind: 'medicacion',
            title: `Recordatorio (${s.target === 'bebe' ? family.babyName : 'Mamá'}): ${s.title}`,
            body: s.dosage ? `Pauta: ${s.dosage} · Hora: ${s.timeHHMM}` : `Hora prevista: ${s.timeHHMM}`,
          });
        }
      }
    }

    // 4. Mother daily check-in (>= 17:00)
    if (prefs.mamaCheckinReminder && hour >= 17) {
      const doneToday = mamaCheckins.some((c) => c.dateKey === todayKey);
      if (!doneToday) {
        list.push({
          id: `mama-${todayKey}`,
          kind: 'mama',
          title: '¿Cómo te encuentras hoy?',
          body: 'Check-in rápido de Mamá en 20 segundos en la pestaña Mamá.',
        });
      }
    }

    // 5. Appointments tomorrow
    if (prefs.appointmentsReminder) {
      for (const s of schedules) {
        if (s.kind !== 'cita' || s.completed || !s.dateISO) continue;
        const apptKey = s.dateISO.slice(0, 10);
        if (apptKey === tomorrowKey || apptKey === todayKey) {
          list.push({
            id: `cita-${s.id}-${apptKey}`,
            kind: 'cita',
            title: apptKey === todayKey ? `Cita hoy: ${s.title}` : `Cita mañana: ${s.title}`,
            body: s.timeHHMM ? `Hora: ${s.timeHHMM}` : 'Revisa la pestaña Salud.',
          });
        }
      }
    }

    // 6. Optional in-app sleep window reminder (~10 min before window ends, never Web Push)
    if (
      (prefs.sleepWindowAlert ?? true) &&
      sleepWindow?.isAwake &&
      sleepWindow.lastWakeMs &&
      sleepWindow.within10MinOfEnd
    ) {
      list.push({
        id: `sueno-${Math.floor(sleepWindow.lastWakeMs / 60000)}`,
        kind: 'sueno',
        title: 'Se acerca el final de la ventana de sueño',
        body: `Despierto desde hace ${formatDurationCompact((sleepWindow.awakeMinutes ?? 0) * 60)} · Fíjate en sus señales de sueño.`,
      });
    }

    return list.filter((r) => !dismissedReminderIds.includes(r.id));
  }, [
    family,
    summary24h,
    sleepWindow,
    profile?.notificationPrefs,
    nowMs,
    schedules,
    mamaCheckins,
    dismissedReminderIds,
  ]);

  // Fire browser Notification when a new reminder or red alert appears (if permission granted)
  useEffect(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    if (Notification.permission !== 'granted') return;
    if (profile?.notificationPrefs?.pausedInApp === true) return;

    const triggerNotif = (id: string, title: string, body: string) => {
      if (lastNotifiedRef.current[id]) return;
      lastNotifiedRef.current[id] = Date.now();
      const notifIcon = `${import.meta.env.BASE_URL}pwa-192x192.png`;
      try {
        new Notification(title, { body, icon: notifIcon });
      } catch {
        // iOS Safari requires ServiceWorkerRegistration.showNotification
        navigator.serviceWorker?.ready
          .then((reg) => reg.showNotification(title, { body, icon: notifIcon }))
          .catch(() => {});
      }
    };

    for (const r of activeReminders) {
      if (r.kind === 'sueno') continue; // Solo aviso dentro de la app, no notificación push
      triggerNotif(r.id, `Nido · ${r.title}`, r.body);
    }
    for (const a of alerts.filter((x) => !x.resolved && x.severity === 'red')) {
      triggerNotif(`alert-${a.id}`, `Nido · ALERTA: ${a.title}`, a.message);
    }
  }, [activeReminders, alerts, profile?.notificationPrefs]);

  const dismissReminder = useCallback((id: string) => {
    setDismissedReminderIds((prev) => [...prev, id]);
  }, []);

  const signOut = useCallback(async () => {
    await firebaseSignOut(auth);
  }, []);

  const refreshUser = useCallback(async () => {
    if (!auth.currentUser) return;
    await auth.currentUser.reload();
    setUser({ ...auth.currentUser } as User);
  }, []);

  const createFamily = useCallback(
    async (input: CreateFamilyInput) => {
      if (!user) throw new Error('Sesión no iniciada');
      if (!user.emailVerified) throw new Error('Verifica tu correo antes de continuar.');

      const cleanBabyName = input.babyName.trim().slice(0, 60);
      if (!cleanBabyName) throw new Error('Escribe el nombre del bebé.');
      const cleanMyName =
        input.myName.trim().slice(0, 80) || (input.myRole === 'mama' ? 'Mamá' : 'Papá');
      const weightNum = Number(input.birthWeightGrams);
      const weeksNum = Number(input.gestationalWeeks);
      if (!Number.isFinite(weightNum) || weightNum < 400 || weightNum > 7000) {
        throw new Error('El peso al nacer debe estar entre 400 y 7000 g.');
      }
      if (!Number.isFinite(weeksNum) || weeksNum < 22 || weeksNum > 44) {
        throw new Error('Las semanas de gestación deben estar entre 22 y 44.');
      }

      const familyId = makeId('fam_');
      const inviteCode = makeInviteCode();
      const userRef = doc(db, 'users', user.uid);

      let existingUserCreatedAt: unknown = profile?.createdAt ?? null;
      let existingNotifPrefs = profile?.notificationPrefs ?? DEFAULT_NOTIFICATION_PREFS;
      if (!profile) {
        try {
          const existingSnap = await getDoc(userRef);
          if (existingSnap.exists()) {
            const data = existingSnap.data() as UserProfile;
            existingUserCreatedAt = data.createdAt ?? null;
            if (data.notificationPrefs) existingNotifPrefs = data.notificationPrefs;
          }
        } catch {
          // Offline or no existing doc; proceed with serverTimestamp
        }
      }

      const batch = writeBatch(db);

      const famRef = doc(db, 'families', familyId);
      const familyPayload: Omit<FamilyDoc, 'id'> = {
        babyName: cleanBabyName,
        birthDateTime: input.birthDateTime,
        birthWeightGrams: weightNum,
        gestationalWeeks: weeksNum,
        feedingType: input.feedingType,
        deliveryType: input.deliveryType,
        hadEpisiotomyOrTear: input.hadEpisiotomyOrTear,
        inviteCode,
        createdBy: user.uid,
        memberUids: [user.uid],
        lastBreastUsed: 'derecho',
        lastPoopColor: 'meconio',
        cordFallenAtMs: null,
        activeFeedingTimer: null,
        activeSleepTimer: null,
        nightMode: 'auto',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      batch.set(famRef, familyPayload);

      const memberRef = doc(db, 'families', familyId, 'members', user.uid);
      const memberPayload: FamilyMember = {
        uid: user.uid,
        role: input.myRole,
        displayName: cleanMyName,
        joinedAt: serverTimestamp(),
      };
      batch.set(memberRef, memberPayload);

      const inviteRef = doc(db, 'invites', inviteCode);
      batch.set(inviteRef, {
        inviteCode,
        familyId,
        babyName: cleanBabyName,
        createdBy: user.uid,
        memberCount: 1,
        createdAt: serverTimestamp(),
      });

      const userPayload: UserProfile = {
        uid: user.uid,
        displayName: cleanMyName,
        role: input.myRole,
        familyId,
        notificationPrefs: existingNotifPrefs,
        createdAt: existingUserCreatedAt ?? serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      batch.set(userRef, userPayload, { merge: true });

      try {
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `families/${familyId}`);
      }

      // Transition immediately in UI state (listeners will keep syncing in background)
      setProfile(userPayload);
      setFamily({ id: familyId, ...familyPayload });
      setMembers([memberPayload]);
      setFamilyLoading(false);

      // Seed initial schedules in a separate batch AFTER families/{familyId} exists
      // so isFamilyMember(familyId) evaluates to true in Firestore security rules.
      try {
        const seedBatch = writeBatch(db);
        const vitDRef = doc(db, 'families', familyId, 'schedules', makeId('sch_'));
        seedBatch.set(vitDRef, {
          target: 'bebe',
          kind: 'suplemento',
          title: 'Vitamina D (si pautada por pediatra)',
          timeHHMM: '10:00',
          dosage: '1 dosis diaria',
          enabled: false,
          authorUid: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        const birthMs = new Date(input.birthDateTime).getTime();
        if (!Number.isNaN(birthMs)) {
          const week6Date = getMadridDateKey(birthMs + 42 * 24 * 60 * 60 * 1000);
          const revRef = doc(db, 'families', familyId, 'schedules', makeId('sch_'));
          seedBatch.set(revRef, {
            target: 'mama',
            kind: 'cita',
            title: 'Revisión posparto (6 semanas)',
            dateISO: week6Date,
            timeHHMM: '10:00',
            enabled: true,
            completed: false,
            authorUid: user.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        await seedBatch.commit();
      } catch (seedErr) {
        console.warn('No se pudieron crear las pautas iniciales:', seedErr);
      }
    },
    [user, profile]
  );

  const joinFamily = useCallback(
    async (rawCode: string, role: ParentRole, displayName: string) => {
      if (!user) throw new Error('Sesión no iniciada');
      if (!user.emailVerified) throw new Error('Verifica tu correo antes de continuar.');
      const code = rawCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (code.length < 6) {
        throw new Error('El código de invitación no es válido.');
      }

      const inviteRef = doc(db, 'invites', code);
      let inviteSnap;
      try {
        inviteSnap = await getDoc(inviteRef);
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, `invites/${code}`);
      }

      if (!inviteSnap.exists()) {
        throw new Error('No hemos encontrado ninguna familia con ese código.');
      }
      const inviteData = inviteSnap.data() as {
        familyId: string;
        createdBy: string;
        memberCount: number;
      };
      if (inviteData.memberCount >= 2) {
        throw new Error('Esta familia ya tiene los dos miembros registrados (Mamá y Papá).');
      }
      if (inviteData.createdBy === user.uid) {
        throw new Error('Ya perteneces a esta familia.');
      }

      const familyId = inviteData.familyId;
      const cleanName = displayName.trim().slice(0, 80) || (role === 'mama' ? 'Mamá' : 'Papá');
      const userRef = doc(db, 'users', user.uid);

      let existingUserCreatedAt: unknown = profile?.createdAt ?? null;
      let existingNotifPrefs = profile?.notificationPrefs ?? DEFAULT_NOTIFICATION_PREFS;
      if (!profile) {
        try {
          const existingSnap = await getDoc(userRef);
          if (existingSnap.exists()) {
            const data = existingSnap.data() as UserProfile;
            existingUserCreatedAt = data.createdAt ?? null;
            if (data.notificationPrefs) existingNotifPrefs = data.notificationPrefs;
          }
        } catch {
          // Proceed with serverTimestamp
        }
      }

      const batch = writeBatch(db);
      batch.update(doc(db, 'families', familyId), {
        memberUids: [inviteData.createdBy, user.uid],
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'families', familyId, 'members', user.uid), {
        uid: user.uid,
        role,
        displayName: cleanName,
        joinedAt: serverTimestamp(),
      });
      batch.update(inviteRef, { memberCount: 2 });
      const userPayload: UserProfile = {
        uid: user.uid,
        displayName: cleanName,
        role,
        familyId,
        notificationPrefs: existingNotifPrefs,
        createdAt: existingUserCreatedAt ?? serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      batch.set(userRef, userPayload, { merge: true });

      try {
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `families/${familyId}`);
      }

      setProfile(userPayload);
      try {
        const famSnap = await getDoc(doc(db, 'families', familyId));
        if (famSnap.exists()) {
          setFamily({ id: famSnap.id, ...(famSnap.data() as Omit<FamilyDoc, 'id'>) });
          setFamilyLoading(false);
        }
      } catch {
        // Real-time listener will populate family
      }
    },
    [user, profile]
  );

  const updateFamilyConfig = useCallback(
    async (patch: Partial<FamilyDoc>) => {
      if (!family) return;
      const famRef = doc(db, 'families', family.id);
      const allowed: Record<string, unknown> = { updatedAt: serverTimestamp() };
      const keys: (keyof FamilyDoc)[] = [
        'babyName',
        'birthDateTime',
        'birthWeightGrams',
        'gestationalWeeks',
        'feedingType',
        'deliveryType',
        'hadEpisiotomyOrTear',
        'lastBreastUsed',
        'lastPoopColor',
        'cordFallenAtMs',
        'nightMode',
        'usefulPhones',
      ];
      for (const k of keys) {
        if (patch[k] !== undefined) allowed[k] = patch[k];
      }
      try {
        await updateDoc(famRef, allowed);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `families/${family.id}`);
      }
    },
    [family]
  );

  const updateUsefulPhones = useCallback(
    async (phones: UsefulPhones) => {
      const sanitized: UsefulPhones = {};
      if (phones.pediatra?.trim()) sanitized.pediatra = phones.pediatra.trim().slice(0, 30);
      if (phones.centroSalud?.trim()) sanitized.centroSalud = phones.centroSalud.trim().slice(0, 30);
      if (phones.matrona?.trim()) sanitized.matrona = phones.matrona.trim().slice(0, 30);
      if (phones.urgenciasHospital?.trim()) {
        sanitized.urgenciasHospital = phones.urgenciasHospital.trim().slice(0, 30);
      }
      await updateFamilyConfig({ usefulPhones: sanitized });
    },
    [updateFamilyConfig]
  );

  const updateNightMode = useCallback(
    async (mode: NightModePref) => {
      await updateFamilyConfig({ nightMode: mode });
    },
    [updateFamilyConfig]
  );

  const updateNotificationPrefs = useCallback(
    async (prefs: NotificationPrefs) => {
      if (!user) return;
      const userRef = doc(db, 'users', user.uid);
      try {
        await setDoc(
          userRef,
          {
            uid: user.uid,
            displayName: profile?.displayName ?? (myRole === 'mama' ? 'Mamá' : 'Papá'),
            role: myRole,
            familyId: activeFamilyId ?? '',
            notificationPrefs: prefs,
            createdAt: profile?.createdAt ?? serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}`);
      }
    },
    [user, profile, myRole, activeFamilyId]
  );

  const enablePushNotifications = useCallback(async () => {
    const res = await requestFcmTokenIfAvailable();
    if (res.granted && user) {
      const userRef = doc(db, 'users', user.uid);
      const nextPrefs: NotificationPrefs = {
        ...(profile?.notificationPrefs ?? DEFAULT_NOTIFICATION_PREFS),
        enabled: true,
        pausedInApp: false,
      };
      try {
        await setDoc(
          userRef,
          {
            uid: user.uid,
            displayName: profile?.displayName ?? (myRole === 'mama' ? 'Mamá' : 'Papá'),
            role: myRole,
            familyId: activeFamilyId ?? '',
            ...(res.token ? { fcmToken: res.token } : {}),
            notificationPrefs: nextPrefs,
            createdAt: profile?.createdAt ?? serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}`);
      }
    }
    return { granted: res.granted, reason: res.reason };
  }, [user, profile, myRole, activeFamilyId]);

  const logQuickEvent = useCallback(
    async (
      type: CareEventType,
      details: Record<string, unknown>,
      options?: {
        timestampMs?: number;
        endTimestampMs?: number;
        notes?: string;
        toastLabel?: string;
        lastBreastUsed?: BreastSide;
        lastPoopColor?: PoopColorId;
      }
    ): Promise<string | null> => {
      if (!user || !family) return null;
      const eventId = makeId('ev_');
      const ts = options?.timestampMs ?? Date.now();
      const batch = writeBatch(db);
      const evRef = doc(db, 'families', family.id, 'events', eventId);

      const docPayload: Record<string, unknown> = {
        type,
        timestampMs: ts,
        authorUid: user.uid,
        authorRole: myRole,
        details,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (options?.endTimestampMs !== undefined) {
        docPayload.endTimestampMs = options.endTimestampMs;
      }
      if (options?.notes && options.notes.trim()) {
        docPayload.notes = options.notes.trim().slice(0, 500);
      }

      batch.set(evRef, docPayload);

      const famPatch: Record<string, unknown> = { updatedAt: serverTimestamp() };
      let shouldUpdateFam = false;
      if (options?.lastBreastUsed) {
        famPatch.lastBreastUsed = options.lastBreastUsed;
        shouldUpdateFam = true;
      }
      if (options?.lastPoopColor) {
        famPatch.lastPoopColor = options.lastPoopColor;
        shouldUpdateFam = true;
      }
      if (type === 'umbilical' && Boolean(details.fallen)) {
        famPatch.cordFallenAtMs = Math.max(family.cordFallenAtMs ?? 0, ts);
        shouldUpdateFam = true;
      }
      if (shouldUpdateFam) {
        batch.update(doc(db, 'families', family.id), famPatch);
      }

      // Automatic shared persistent alerts for both mobile devices
      const alertRefs: { severity: 'red' | 'amber'; title: string; message: string }[] = [];
      if (type === 'diaper' && details.poopColor === 'palido') {
        alertRefs.push({
          severity: 'red',
          title: 'Heces pálidas / blancas / grises',
          message: 'Se ha registrado un pañal con heces muy pálidas. Consulta con tu pediatra lo antes posible.',
        });
      }
      if (type === 'temperature') {
        const tVal = Number(details.tempC ?? 0);
        if (tVal >= 38 && dayOfLife < 90) {
          alertRefs.push({
            severity: 'red',
            title: `Fiebre de ${details.tempC} °C en menor de 3 meses`,
            message: 'Acude a urgencias de inmediato. En bebés menores de 3 meses la fiebre ≥ 38 °C requiere valoración urgente.',
          });
        } else if (tVal > 0 && tVal < 36 && dayOfLife < 90) {
          alertRefs.push({
            severity: 'amber',
            title: `Temperatura baja (${details.tempC} °C)`,
            message:
              'Temperatura baja. Abrígalo, haz piel con piel y vuelve a medirla en 30 min; si sigue baja o lo ves decaído, consulta.',
          });
        }
      }
      if (type === 'umbilical' && Boolean(details.infectionSigns)) {
        alertRefs.push({
          severity: 'red',
          title: 'Signos en el cordón umbilical',
          message: 'Se marcó enrojecimiento, mal olor o supuración. Consulta con tu pediatra o matrona.',
        });
      }
      for (const al of alertRefs) {
        const alRef = doc(db, 'families', family.id, 'alerts', makeId('al_'));
        batch.set(alRef, {
          severity: al.severity,
          target: 'bebe',
          title: al.title,
          message: al.message,
          resolved: false,
          createdByUid: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      try {
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `families/${family.id}/events/${eventId}`);
      }

      setToast({
        id: makeId('t_'),
        eventId,
        label: options?.toastLabel ?? 'Guardado',
        expiresAt: Date.now() + 5000,
      });
      void acknowledgeHandoff();

      return eventId;
    },
    [user, family, myRole, dayOfLife, acknowledgeHandoff]
  );

  const syncCordFallenFromEvents = useCallback(async (familyId: string) => {
    try {
      const snap = await getDocs(
        query(collection(db, 'families', familyId, 'events'), where('type', '==', 'umbilical'))
      );
      let latestFallenMs: number | null = null;
      for (const d of snap.docs) {
        const data = d.data() as Omit<CareEvent, 'id'>;
        if (
          data.details?.fallen === true &&
          typeof data.timestampMs === 'number' &&
          data.timestampMs > 0
        ) {
          if (latestFallenMs === null || data.timestampMs > latestFallenMs) {
            latestFallenMs = data.timestampMs;
          }
        }
      }
      await updateDoc(doc(db, 'families', familyId), {
        cordFallenAtMs: latestFallenMs,
        updatedAt: serverTimestamp(),
      });
    } catch {
      // Non-fatal if offline; local events still reflect edits
    }
  }, []);

  const syncMedicationScheduleFromEvents = useCallback(
    async (familyId: string, scheduleId?: string, fallbackTitle?: string) => {
      const targetSchedule =
        schedules.find((s) => s.id === scheduleId) ??
        (fallbackTitle
          ? schedules.find(
              (s) => s.title.trim().toLowerCase() === fallbackTitle.trim().toLowerCase()
            )
          : undefined);
      if (!targetSchedule) return;

      try {
        const snap = await getDocs(
          query(
            collection(db, 'families', familyId, 'events'),
            where('type', '==', 'medication_log')
          )
        );
        const normalizedTitle = targetSchedule.title.trim().toLowerCase();
        let latest: CareEvent | null = null;
        for (const d of snap.docs) {
          const data = { id: d.id, ...(d.data() as Omit<CareEvent, 'id'>) };
          const matchById = data.details?.scheduleId === targetSchedule.id;
          const matchByTitle =
            !data.details?.scheduleId &&
            String(data.details?.title ?? '').trim().toLowerCase() === normalizedTitle;
          if (!matchById && !matchByTitle) continue;
          if (!latest || data.timestampMs > latest.timestampMs) {
            latest = data;
          }
        }
        await updateDoc(doc(db, 'families', familyId, 'schedules', targetSchedule.id), {
          lastTakenAtMs: latest ? latest.timestampMs : null,
          lastTakenByRole: latest ? latest.authorRole : null,
          lastTakenDateKey: latest ? getMadridDateKey(latest.timestampMs) : '',
          updatedAt: serverTimestamp(),
        });
      } catch {
        // Non-fatal if offline or schedule was already removed
      }
    },
    [schedules]
  );

  const updateCareEvent = useCallback(
    async (eventId: string, patch: Partial<CareEvent>) => {
      if (!family) return;
      const evRef = doc(db, 'families', family.id, 'events', eventId);
      let existingEv = events.find((e) => e.id === eventId) ?? null;
      if (!existingEv) {
        try {
          const snap = await getDoc(evRef);
          if (snap.exists()) {
            existingEv = { id: snap.id, ...(snap.data() as Omit<CareEvent, 'id'>) };
          }
        } catch {
          // Proceed with update
        }
      }

      const allowed: Record<string, unknown> = { updatedAt: serverTimestamp() };
      if (patch.type !== undefined) allowed.type = patch.type;
      if (patch.timestampMs !== undefined) allowed.timestampMs = patch.timestampMs;
      if (patch.endTimestampMs !== undefined) allowed.endTimestampMs = patch.endTimestampMs;
      if (patch.authorRole !== undefined) allowed.authorRole = patch.authorRole;
      if (patch.details !== undefined) allowed.details = patch.details;
      if (patch.notes !== undefined) allowed.notes = patch.notes.slice(0, 500);
      try {
        await updateDoc(evRef, allowed);
        setLastEventMutation((prev) => ({
          seq: (prev?.seq ?? 0) + 1,
          id: eventId,
          updatedPatch: patch,
        }));
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `families/${family.id}/events/${eventId}`);
      }

      const effectiveType = patch.type ?? existingEv?.type;
      if (effectiveType === 'umbilical') {
        await syncCordFallenFromEvents(family.id);
      } else if (effectiveType === 'medication_log') {
        const mergedDetails = patch.details ?? existingEv?.details;
        await syncMedicationScheduleFromEvents(
          family.id,
          typeof mergedDetails?.scheduleId === 'string' ? mergedDetails.scheduleId : undefined,
          typeof mergedDetails?.title === 'string' ? mergedDetails.title : undefined
        );
      }
    },
    [family, events, syncCordFallenFromEvents, syncMedicationScheduleFromEvents]
  );

  const deleteCareEvent = useCallback(
    async (eventId: string) => {
      if (!family) return;
      const evRef = doc(db, 'families', family.id, 'events', eventId);
      let existingEv = events.find((e) => e.id === eventId) ?? null;
      if (!existingEv) {
        try {
          const snap = await getDoc(evRef);
          if (snap.exists()) {
            existingEv = { id: snap.id, ...(snap.data() as Omit<CareEvent, 'id'>) };
          }
        } catch {
          // Proceed with delete
        }
      }

      try {
        await deleteDoc(evRef);
        setLastEventMutation((prev) => ({
          seq: (prev?.seq ?? 0) + 1,
          id: eventId,
          deleted: true,
        }));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `families/${family.id}/events/${eventId}`);
      }

      if (existingEv?.type === 'umbilical') {
        await syncCordFallenFromEvents(family.id);
      } else if (existingEv?.type === 'medication_log') {
        await syncMedicationScheduleFromEvents(
          family.id,
          typeof existingEv.details?.scheduleId === 'string'
            ? existingEv.details.scheduleId
            : undefined,
          typeof existingEv.details?.title === 'string' ? existingEv.details.title : undefined
        );
      }
    },
    [family, events, syncCordFallenFromEvents, syncMedicationScheduleFromEvents]
  );

  const undoToastEvent = useCallback(async () => {
    if (!toast) return;
    const idToDelete = toast.eventId;
    setToast(null);
    await deleteCareEvent(idToDelete);
  }, [toast, deleteCareEvent]);

  const startFeedingTimer = useCallback(
    async (side: BreastSide) => {
      if (!user || !family) return;
      const now = Date.now();
      const timer: ActiveFeedingTimer = {
        id: makeId('ft_'),
        startedAtMs: now,
        currentSide: side,
        sideStartedAtMs: now,
        leftAccumMs: 0,
        rightAccumMs: 0,
        startedByUid: user.uid,
        startedByRole: myRole,
      };
      try {
        await updateDoc(doc(db, 'families', family.id), {
          activeFeedingTimer: timer,
          updatedAt: serverTimestamp(),
        });
        void acknowledgeHandoff();
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `families/${family.id}`);
      }
    },
    [user, family, myRole, acknowledgeHandoff]
  );

  const switchFeedingTimerSide = useCallback(async () => {
    if (!family?.activeFeedingTimer) return;
    const t = family.activeFeedingTimer;
    const now = Date.now();
    const elapsed = Math.max(0, now - t.sideStartedAtMs);
    const nextSide: BreastSide = t.currentSide === 'izquierdo' ? 'derecho' : 'izquierdo';
    const nextTimer: ActiveFeedingTimer = {
      ...t,
      currentSide: nextSide,
      sideStartedAtMs: now,
      leftAccumMs: t.leftAccumMs + (t.currentSide === 'izquierdo' ? elapsed : 0),
      rightAccumMs: t.rightAccumMs + (t.currentSide === 'derecho' ? elapsed : 0),
    };
    try {
      await updateDoc(doc(db, 'families', family.id), {
        activeFeedingTimer: nextTimer,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `families/${family.id}`);
    }
  }, [family]);

  const stopFeedingTimer = useCallback(async () => {
    if (!user || !family?.activeFeedingTimer) return;
    const t = family.activeFeedingTimer;
    const now = Date.now();
    const elapsed = Math.max(0, now - t.sideStartedAtMs);
    const leftSeconds = Math.max(
      1,
      Math.round((t.leftAccumMs + (t.currentSide === 'izquierdo' ? elapsed : 0)) / 1000)
    );
    const rightSeconds = Math.max(
      0,
      Math.round((t.rightAccumMs + (t.currentSide === 'derecho' ? elapsed : 0)) / 1000)
    );
    const finalLeft = t.leftAccumMs === 0 && t.currentSide === 'derecho' ? 0 : leftSeconds;
    const finalRight = t.rightAccumMs === 0 && t.currentSide === 'izquierdo' ? 0 : Math.max(1, rightSeconds);
    const totalSeconds = Math.max(1, finalLeft + finalRight);

    const eventId = makeId('ev_');
    const batch = writeBatch(db);
    batch.set(doc(db, 'families', family.id, 'events', eventId), {
      type: 'feeding',
      timestampMs: t.startedAtMs,
      endTimestampMs: Math.max(t.startedAtMs, now),
      authorUid: user.uid,
      authorRole: myRole,
      details: {
        leftSeconds: finalLeft,
        rightSeconds: finalRight,
        durationSeconds: totalSeconds,
        endedSide: t.currentSide,
        tags: [],
      },
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'families', family.id), {
      activeFeedingTimer: null,
      lastBreastUsed: t.currentSide,
      updatedAt: serverTimestamp(),
    });

    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `families/${family.id}/events/${eventId}`);
    }

    setToast({
      id: makeId('t_'),
      eventId,
      label: 'Toma guardada',
      expiresAt: Date.now() + 5000,
    });
    void acknowledgeHandoff();
  }, [user, family, myRole, acknowledgeHandoff]);

  const cancelFeedingTimer = useCallback(async () => {
    if (!family) return;
    try {
      await updateDoc(doc(db, 'families', family.id), {
        activeFeedingTimer: null,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `families/${family.id}`);
    }
  }, [family]);

  const startSleepTimer = useCallback(async () => {
    if (!user || !family) return;
    const timer: ActiveSleepTimer = {
      id: makeId('sl_'),
      startedAtMs: Date.now(),
      startedByUid: user.uid,
      startedByRole: myRole,
    };
    try {
      await updateDoc(doc(db, 'families', family.id), {
        activeSleepTimer: timer,
        updatedAt: serverTimestamp(),
      });
      void acknowledgeHandoff();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `families/${family.id}`);
    }
  }, [user, family, myRole, acknowledgeHandoff]);

  const stopSleepTimer = useCallback(async () => {
    if (!user || !family?.activeSleepTimer) return;
    const t = family.activeSleepTimer;
    const now = Date.now();
    const eventId = makeId('ev_');
    const batch = writeBatch(db);
    batch.set(doc(db, 'families', family.id, 'events', eventId), {
      type: 'sleep',
      timestampMs: t.startedAtMs,
      endTimestampMs: Math.max(t.startedAtMs, now),
      authorUid: user.uid,
      authorRole: myRole,
      details: {
        durationSeconds: Math.max(60, Math.round((now - t.startedAtMs) / 1000)),
      },
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'families', family.id), {
      activeSleepTimer: null,
      updatedAt: serverTimestamp(),
    });
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `families/${family.id}/events/${eventId}`);
    }
    setToast({
      id: makeId('t_'),
      eventId,
      label: 'Sueño guardado',
      expiresAt: Date.now() + 5000,
    });
    void acknowledgeHandoff();
  }, [user, family, myRole, acknowledgeHandoff]);

  const cancelSleepTimer = useCallback(async () => {
    if (!family) return;
    try {
      await updateDoc(doc(db, 'families', family.id), {
        activeSleepTimer: null,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `families/${family.id}`);
    }
  }, [family]);

  const saveMamaCheckin = useCallback(
    async (
      payload: Omit<MamaCheckin, 'id' | 'authorUid' | 'authorRole' | 'createdAt' | 'updatedAt'>
    ) => {
      if (!user || !family) return;
      const id = makeId('mc_');
      const batch = writeBatch(db);
      batch.set(doc(db, 'families', family.id, 'mamaCheckins', id), {
        ...payload,
        authorUid: user.uid,
        authorRole: myRole,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      if (payload.redFlags && payload.redFlags.length > 0 && !payload.isPrivate) {
        const alRef = doc(db, 'families', family.id, 'alerts', makeId('al_'));
        batch.set(alRef, {
          severity: 'red',
          target: 'mama',
          title: 'Signo de alarma posparto (Mamá)',
          message: 'Se ha marcado un signo de alarma en el check-in de Mamá. Llama a tu matrona o acude a urgencias (112).',
          resolved: false,
          createdByUid: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      try {
        await batch.commit();
        void acknowledgeHandoff();
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `families/${family.id}/mamaCheckins/${id}`);
      }
    },
    [user, family, myRole, acknowledgeHandoff]
  );

  const addMilkStash = useCallback(
    async (
      item: Omit<MilkStashItem, 'id' | 'authorUid' | 'authorRole' | 'createdAt' | 'updatedAt'>
    ) => {
      if (!user || !family) return;
      const id = makeId('mk_');
      try {
        await setDoc(doc(db, 'families', family.id, 'milkStash', id), {
          ...item,
          authorUid: user.uid,
          authorRole: myRole,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        void acknowledgeHandoff();
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `families/${family.id}/milkStash/${id}`);
      }
    },
    [user, family, myRole, acknowledgeHandoff]
  );

  const updateMilkStashStatus = useCallback(
    async (id: string, status: MilkStashItem['status']) => {
      if (!family) return;
      try {
        await updateDoc(doc(db, 'families', family.id, 'milkStash', id), {
          status,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `families/${family.id}/milkStash/${id}`);
      }
    },
    [family]
  );

  const addSchedule = useCallback(
    async (item: Omit<ScheduleItem, 'id' | 'authorUid' | 'createdAt' | 'updatedAt'>) => {
      if (!user || !family) return;
      const id = makeId('sc_');
      const payload: Record<string, unknown> = {
        target: item.target,
        kind: item.kind,
        title: item.title.trim().slice(0, 120),
        enabled: item.enabled,
        authorUid: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (item.timeHHMM) payload.timeHHMM = item.timeHHMM.slice(0, 10);
      if (item.dateISO) payload.dateISO = item.dateISO.slice(0, 30);
      if (item.dosage?.trim()) payload.dosage = item.dosage.trim().slice(0, 80);
      if (
        typeof item.intervalHours === 'number' &&
        item.intervalHours >= 1 &&
        item.intervalHours <= 72
      ) {
        payload.intervalHours = item.intervalHours;
      }
      if (item.category) payload.category = item.category;
      if (item.notes?.trim()) payload.notes = item.notes.trim().slice(0, 300);
      if (item.sourceKey) payload.sourceKey = item.sourceKey.slice(0, 60);
      if (item.completed !== undefined) payload.completed = item.completed;
      if (item.lastTakenDateKey) payload.lastTakenDateKey = item.lastTakenDateKey.slice(0, 16);

      try {
        await setDoc(doc(db, 'families', family.id, 'schedules', id), payload);
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `families/${family.id}/schedules/${id}`);
      }
    },
    [user, family]
  );

  const updateSchedule = useCallback(
    async (id: string, patch: Partial<ScheduleItem>) => {
      if (!family) return;
      const allowed: Record<string, unknown> = { updatedAt: serverTimestamp() };
      if (patch.target !== undefined) allowed.target = patch.target;
      if (patch.kind !== undefined) allowed.kind = patch.kind;
      if (patch.title !== undefined && patch.title.trim()) {
        allowed.title = patch.title.trim().slice(0, 120);
      }
      if (patch.timeHHMM !== undefined) allowed.timeHHMM = patch.timeHHMM.slice(0, 10);
      if (patch.dateISO !== undefined) allowed.dateISO = patch.dateISO.slice(0, 30);
      if (patch.dosage !== undefined) allowed.dosage = patch.dosage.trim().slice(0, 80);
      if (
        typeof patch.intervalHours === 'number' &&
        patch.intervalHours >= 1 &&
        patch.intervalHours <= 72
      ) {
        allowed.intervalHours = patch.intervalHours;
      }
      if (patch.category !== undefined) allowed.category = patch.category;
      if (patch.notes !== undefined) allowed.notes = patch.notes.trim().slice(0, 300);
      if (patch.enabled !== undefined) allowed.enabled = patch.enabled;
      if (patch.completed !== undefined) allowed.completed = patch.completed;
      if (patch.lastTakenDateKey !== undefined) {
        allowed.lastTakenDateKey = patch.lastTakenDateKey.slice(0, 16);
      }
      try {
        await updateDoc(doc(db, 'families', family.id, 'schedules', id), allowed);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `families/${family.id}/schedules/${id}`);
      }
    },
    [family]
  );

  const logMedicationDose = useCallback(
    async (schedule: ScheduleItem, timestampMs = Date.now()) => {
      if (!user || !family) return;
      const eventId = makeId('ev_');
      const todayKey = getMadridDateKey(timestampMs);
      const batch = writeBatch(db);
      batch.set(doc(db, 'families', family.id, 'events', eventId), {
        type: 'medication_log',
        timestampMs,
        authorUid: user.uid,
        authorRole: myRole,
        details: {
          scheduleId: schedule.id,
          title: schedule.title,
          ...(schedule.dosage ? { dosage: schedule.dosage } : {}),
          target: schedule.target,
          ...(schedule.intervalHours ? { intervalHours: schedule.intervalHours } : {}),
        },
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'families', family.id, 'schedules', schedule.id), {
        lastTakenDateKey: todayKey,
        lastTakenAtMs: timestampMs,
        lastTakenByRole: myRole,
        updatedAt: serverTimestamp(),
      });
      try {
        await batch.commit();
        setToast({
          id: makeId('t_'),
          eventId,
          label: `Dosis de ${schedule.title} guardada`,
          expiresAt: Date.now() + 5000,
        });
        void acknowledgeHandoff();
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `families/${family.id}/events/${eventId}`);
      }
    },
    [user, family, myRole, acknowledgeHandoff]
  );

  const seedMadridHealthCalendar = useCallback(async (): Promise<{ addedCount: number }> => {
    if (!user || !family) return { addedCount: 0 };
    const milestones = buildMadridHealthCalendar(family.birthDateTime);
    const existingKeys = new Set(
      schedules.map((s) => s.sourceKey).filter((k): k is string => Boolean(k))
    );
    const toAdd = milestones.filter((m) => !existingKeys.has(m.sourceKey));
    if (toAdd.length === 0) return { addedCount: 0 };

    const batch = writeBatch(db);
    for (const m of toAdd) {
      const id = makeId('sc_');
      batch.set(doc(db, 'families', family.id, 'schedules', id), {
        target: 'bebe',
        kind: 'cita',
        title: m.title.slice(0, 120),
        dateISO: m.dateISO,
        timeHHMM: m.timeHHMM,
        category: m.category,
        notes: m.notes.slice(0, 300),
        sourceKey: m.sourceKey,
        enabled: true,
        completed: false,
        authorUid: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `families/${family.id}/schedules`);
    }
    return { addedCount: toAdd.length };
  }, [user, family, schedules]);

  const toggleScheduleTakenToday = useCallback(
    async (item: ScheduleItem) => {
      if (!family) return;
      const todayKey = getMadridDateKey(Date.now());
      const nextKey = item.lastTakenDateKey === todayKey ? '' : todayKey;
      try {
        await updateDoc(doc(db, 'families', family.id, 'schedules', item.id), {
          lastTakenDateKey: nextKey,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `families/${family.id}/schedules/${item.id}`);
      }
    },
    [family]
  );

  const toggleScheduleCompleted = useCallback(
    async (item: ScheduleItem) => {
      if (!family) return;
      try {
        await updateDoc(doc(db, 'families', family.id, 'schedules', item.id), {
          completed: !item.completed,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `families/${family.id}/schedules/${item.id}`);
      }
    },
    [family]
  );

  const deleteSchedule = useCallback(
    async (id: string) => {
      if (!family) return;
      try {
        await deleteDoc(doc(db, 'families', family.id, 'schedules', id));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `families/${family.id}/schedules/${id}`);
      }
    },
    [family]
  );

  const addPediatricQuestion = useCallback(
    async (text: string) => {
      if (!user || !family) return;
      const clean = text.trim().slice(0, 400);
      if (!clean) return;
      const id = makeId('pq_');
      try {
        await setDoc(doc(db, 'families', family.id, 'pediatricQuestions', id), {
          text: clean,
          answered: false,
          authorUid: user.uid,
          authorRole: myRole,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        void acknowledgeHandoff();
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.CREATE,
          `families/${family.id}/pediatricQuestions/${id}`
        );
      }
    },
    [user, family, myRole, acknowledgeHandoff]
  );

  const togglePediatricQuestionAnswered = useCallback(
    async (q: PediatricQuestion) => {
      if (!family) return;
      const nextAnswered = !q.answered;
      try {
        await updateDoc(doc(db, 'families', family.id, 'pediatricQuestions', q.id), {
          answered: nextAnswered,
          answeredAtMs: nextAnswered ? Date.now() : 0,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.UPDATE,
          `families/${family.id}/pediatricQuestions/${q.id}`
        );
      }
    },
    [family]
  );

  const deletePediatricQuestion = useCallback(
    async (id: string) => {
      if (!family) return;
      try {
        await deleteDoc(doc(db, 'families', family.id, 'pediatricQuestions', id));
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.DELETE,
          `families/${family.id}/pediatricQuestions/${id}`
        );
      }
    },
    [family]
  );

  const savePediatricVisit = useCallback(
    async (input: {
      visitAtMs?: number;
      weightGrams?: number;
      heightCm?: number;
      notes?: string;
    }) => {
      if (!user || !family) return;
      const visitAtMs = input.visitAtMs ?? Date.now();
      const visitId = makeId('pv_');
      const batch = writeBatch(db);

      const visitPayload: Record<string, unknown> = {
        visitAtMs,
        authorUid: user.uid,
        authorRole: myRole,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (
        typeof input.weightGrams === 'number' &&
        input.weightGrams >= 400 &&
        input.weightGrams <= 25000
      ) {
        visitPayload.weightGrams = input.weightGrams;
        // Also log a CareEvent weight entry so weight chart & history stay in sync
        const weightEvId = makeId('ev_');
        batch.set(doc(db, 'families', family.id, 'events', weightEvId), {
          type: 'weight',
          timestampMs: visitAtMs,
          authorUid: user.uid,
          authorRole: myRole,
          details: { weightGrams: input.weightGrams },
          notes: 'Peso en revisión pediátrica',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      if (typeof input.heightCm === 'number' && input.heightCm >= 25 && input.heightCm <= 120) {
        visitPayload.heightCm = input.heightCm;
      }
      if (input.notes?.trim()) {
        visitPayload.notes = input.notes.trim().slice(0, 1000);
      }

      batch.set(doc(db, 'families', family.id, 'pediatricVisits', visitId), visitPayload);
      try {
        await batch.commit();
        void acknowledgeHandoff();
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.CREATE,
          `families/${family.id}/pediatricVisits/${visitId}`
        );
      }
    },
    [user, family, myRole, acknowledgeHandoff]
  );

  const deletePediatricVisit = useCallback(
    async (id: string) => {
      if (!family) return;
      try {
        await deleteDoc(doc(db, 'families', family.id, 'pediatricVisits', id));
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.DELETE,
          `families/${family.id}/pediatricVisits/${id}`
        );
      }
    },
    [family]
  );

  const createFamilyAlert = useCallback(
    async (severity: 'amber' | 'red', target: 'bebe' | 'mama', title: string, message: string) => {
      if (!user || !family) return;
      const id = makeId('al_');
      try {
        await setDoc(doc(db, 'families', family.id, 'alerts', id), {
          severity,
          target,
          title: title.slice(0, 140),
          message: message.slice(0, 500),
          resolved: false,
          createdByUid: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `families/${family.id}/alerts/${id}`);
      }
    },
    [user, family]
  );

  const resolveAlert = useCallback(
    async (id: string) => {
      if (!family) return;
      try {
        await updateDoc(doc(db, 'families', family.id, 'alerts', id), {
          resolved: true,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `families/${family.id}/alerts/${id}`);
      }
    },
    [family]
  );

  const addMedicalReport = useCallback(
    async (input: {
      dateISO: string;
      reportType: MedicalReportType;
      title?: string;
      notes?: string;
      pages: CompressedReportImage[];
    }): Promise<string | null> => {
      if (!user || !family) return null;
      if (!input.pages.length || input.pages.length > 20) {
        throw new Error('Cada informe debe tener entre 1 y 20 páginas.');
      }
      const reportId = makeId('rep_');
      const cleanTitle = input.title?.trim().slice(0, 120);
      const cleanNotes = input.notes?.trim().slice(0, 800);

      const parentPayload: Record<string, unknown> = {
        dateISO: input.dateISO.slice(0, 10),
        reportType: input.reportType,
        pageCount: input.pages.length,
        thumbnailDataUrl: input.pages[0].thumbnailDataUrl.slice(0, 119000),
        authorUid: user.uid,
        authorRole: myRole,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (cleanTitle) parentPayload.title = cleanTitle;
      if (cleanNotes) parentPayload.notes = cleanNotes;

      try {
        await setDoc(doc(db, 'families', family.id, 'medicalReports', reportId), parentPayload);
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.CREATE,
          `families/${family.id}/medicalReports/${reportId}`
        );
      }

      // Write compressed pages in small chunks (< 4 MB per batch)
      for (let i = 0; i < input.pages.length; i += 4) {
        const batch = writeBatch(db);
        const slice = input.pages.slice(i, i + 4);
        slice.forEach((pg, offset) => {
          const idx = i + offset;
          const pageId = `p_${String(idx + 1).padStart(2, '0')}_${makeId('')}`;
          batch.set(doc(db, 'families', family.id, 'medicalReports', reportId, 'pages', pageId), {
            pageIndex: idx,
            imageDataUrl: pg.imageDataUrl,
            width: pg.width,
            height: pg.height,
            byteSize: pg.byteSize,
            authorUid: user.uid,
            createdAt: serverTimestamp(),
          });
        });
        try {
          await batch.commit();
        } catch (err) {
          handleFirestoreError(
            err,
            OperationType.CREATE,
            `families/${family.id}/medicalReports/${reportId}/pages`
          );
        }
      }

      return reportId;
    },
    [user, family, myRole]
  );

  const fetchMedicalReportPages = useCallback(
    async (reportId: string): Promise<MedicalReportPage[]> => {
      if (!family) return [];
      try {
        const snap = await getDocs(
          collection(db, 'families', family.id, 'medicalReports', reportId, 'pages')
        );
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<MedicalReportPage, 'id'>),
        }));
        list.sort((a, b) => a.pageIndex - b.pageIndex);
        return list;
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.LIST,
          `families/${family.id}/medicalReports/${reportId}/pages`
        );
      }
    },
    [family]
  );

  const deleteMedicalReport = useCallback(
    async (reportId: string): Promise<void> => {
      if (!family) return;
      try {
        const pagesSnap = await getDocs(
          collection(db, 'families', family.id, 'medicalReports', reportId, 'pages')
        );
        const ops: Array<(b: ReturnType<typeof writeBatch>) => void> = [];
        for (const pDoc of pagesSnap.docs) {
          ops.push((b) => b.delete(pDoc.ref));
        }
        ops.push((b) => b.delete(doc(db, 'families', family.id, 'medicalReports', reportId)));

        for (let i = 0; i < ops.length; i += 350) {
          const batch = writeBatch(db);
          for (const applyOp of ops.slice(i, i + 350)) {
            applyOp(batch);
          }
          await batch.commit();
        }
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.DELETE,
          `families/${family.id}/medicalReports/${reportId}`
        );
      }
    },
    [family]
  );

  const downloadAllReportsZip = useCallback(async (): Promise<{ count: number }> => {
    if (!family || medicalReports.length === 0) return { count: 0 };

    const sanitizeSegment = (val: string) =>
      val
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-zA-Z0-9_-]+/g, '_')
        .replace(/^_+|_+$/g, '')
        .slice(0, 40) || 'informe';

    const zip = new JSZip();
    const usedFolders = new Map<string, number>();

    for (const rep of medicalReports) {
      const typeLabel =
        MEDICAL_REPORT_TYPES.find((t) => t.id === rep.reportType)?.shortLabel ?? rep.reportType;
      const baseFolder = `${rep.dateISO}_${sanitizeSegment(typeLabel)}${
        rep.title ? `_${sanitizeSegment(rep.title)}` : ''
      }`;
      const seen = usedFolders.get(baseFolder) ?? 0;
      usedFolders.set(baseFolder, seen + 1);
      const folderName = seen > 0 ? `${baseFolder}_${seen + 1}` : baseFolder;
      const folder = zip.folder(folderName);
      if (!folder) continue;

      if (rep.title || rep.notes) {
        const infoLines = [
          `Fecha: ${rep.dateISO}`,
          `Tipo: ${MEDICAL_REPORT_TYPES.find((t) => t.id === rep.reportType)?.label ?? rep.reportType}`,
          ...(rep.title ? [`Título: ${rep.title}`] : []),
          ...(rep.notes ? [`Notas: ${rep.notes}`] : []),
          `Registrado por: ${rep.authorRole === 'mama' ? 'Mamá' : 'Papá'}`,
        ];
        folder.file('datos_informe.txt', infoLines.join('\n'));
      }

      const pages = await fetchMedicalReportPages(rep.id);
      pages.forEach((pg, idx) => {
        const fileName = `pagina_${String(idx + 1).padStart(2, '0')}.jpg`;
        folder.file(fileName, dataUrlToBlob(pg.imageDataUrl));
      });
    }

    const blob = await zip.generateAsync({ type: 'blob' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Nido_informes_${sanitizeSegment(family.babyName)}_${getMadridDateKey(Date.now())}.zip`;
    a.click();
    URL.revokeObjectURL(url);
    return { count: medicalReports.length };
  }, [family, medicalReports, fetchMedicalReportPages]);

  const fetchEventsInRange = useCallback(
    async (startMs: number, endMs = Date.now() + 60_000): Promise<CareEvent[]> => {
      if (!family) return [];
      try {
        const q = query(
          collection(db, 'families', family.id, 'events'),
          where('timestampMs', '>=', startMs),
          where('timestampMs', '<=', endMs),
          orderBy('timestampMs', 'desc')
        );
        const snap = await getDocs(q);
        const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CareEvent, 'id'>) }));
        list.sort((a, b) => b.timestampMs - a.timestampMs);
        return list;
      } catch (err) {
        handleFirestoreError(err, OperationType.LIST, `families/${family.id}/events`);
      }
    },
    [family]
  );

  const fetchWeightEvents = useCallback(async (): Promise<CareEvent[]> => {
    if (!family) return [];
    try {
      const q = query(
        collection(db, 'families', family.id, 'events'),
        where('type', '==', 'weight')
      );
      const snap = await getDocs(q);
      const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CareEvent, 'id'>) }));
      list.sort((a, b) => b.timestampMs - a.timestampMs);
      return list;
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, `families/${family.id}/events`);
    }
  }, [family]);

  const fetchAlertsSince = useCallback(
    async (sinceMs: number): Promise<FamilyAlert[]> => {
      if (!family) return [];
      try {
        const q = query(
          collection(db, 'families', family.id, 'alerts'),
          where('createdAt', '>=', Timestamp.fromMillis(sinceMs))
        );
        const snap = await getDocs(q);
        return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<FamilyAlert, 'id'>) }));
      } catch (err) {
        handleFirestoreError(err, OperationType.LIST, `families/${family.id}/alerts`);
      }
    },
    [family]
  );

  const exportBackupJson = useCallback(async () => {
    if (!family) return;
    let allEvents = events;
    try {
      const snap = await getDocs(collection(db, 'families', family.id, 'events'));
      allEvents = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<CareEvent, 'id'>) }))
        .sort((a, b) => b.timestampMs - a.timestampMs);
    } catch {
      // Fallback to in-memory events if offline
    }

    const payload = {
      app: 'Nido',
      version: 1,
      exportedAt: new Date().toISOString(),
      babyConfig: {
        babyName: family.babyName,
        birthDateTime: family.birthDateTime,
        birthWeightGrams: family.birthWeightGrams,
        gestationalWeeks: family.gestationalWeeks,
        feedingType: family.feedingType,
        deliveryType: family.deliveryType,
        hadEpisiotomyOrTear: family.hadEpisiotomyOrTear,
        nightMode: family.nightMode ?? 'auto',
        ...(typeof family.cordFallenAtMs === 'number' && family.cordFallenAtMs > 0
          ? { cordFallenAtMs: family.cordFallenAtMs }
          : {}),
        ...(family.usefulPhones ? { usefulPhones: family.usefulPhones } : {}),
      },
      events: allEvents.map((e) => ({
        type: e.type,
        timestampMs: e.timestampMs,
        ...(e.endTimestampMs !== undefined ? { endTimestampMs: e.endTimestampMs } : {}),
        authorRole: e.authorRole,
        details: e.details ?? {},
        ...(e.notes ? { notes: e.notes } : {}),
      })),
      mamaCheckins: mamaCheckins.map((c) => ({
        dateKey: c.dateKey,
        timestampMs: c.timestampMs,
        authorRole: c.authorRole,
        mood: c.mood,
        bleeding: c.bleeding,
        pain: c.pain,
        isPrivate: c.isPrivate,
        ...(c.optional ? { optional: c.optional } : {}),
        ...(c.redFlags ? { redFlags: c.redFlags } : {}),
      })),
      milkStash: milkStash.map((m) => ({
        amountMl: m.amountMl,
        storage: m.storage,
        pumpedAtMs: m.pumpedAtMs,
        status: m.status,
        authorRole: m.authorRole,
        ...(m.notes ? { notes: m.notes } : {}),
      })),
      schedules: schedules.map((s) => ({
        target: s.target,
        kind: s.kind,
        title: s.title,
        ...(s.timeHHMM ? { timeHHMM: s.timeHHMM } : {}),
        ...(s.dateISO ? { dateISO: s.dateISO } : {}),
        ...(s.dosage ? { dosage: s.dosage } : {}),
        ...(s.intervalHours ? { intervalHours: s.intervalHours } : {}),
        ...(s.category ? { category: s.category } : {}),
        ...(s.notes ? { notes: s.notes } : {}),
        ...(s.sourceKey ? { sourceKey: s.sourceKey } : {}),
        enabled: s.enabled,
        ...(s.completed !== undefined ? { completed: s.completed } : {}),
        ...(s.lastTakenDateKey ? { lastTakenDateKey: s.lastTakenDateKey } : {}),
        ...(typeof s.lastTakenAtMs === 'number' && s.lastTakenAtMs > 0
          ? { lastTakenAtMs: s.lastTakenAtMs }
          : {}),
        ...(s.lastTakenByRole ? { lastTakenByRole: s.lastTakenByRole } : {}),
      })),
      pediatricQuestions: pediatricQuestions.map((q) => ({
        text: q.text,
        answered: q.answered,
        ...(q.answeredAtMs ? { answeredAtMs: q.answeredAtMs } : {}),
        authorRole: q.authorRole,
      })),
      pediatricVisits: pediatricVisits.map((v) => ({
        visitAtMs: v.visitAtMs,
        ...(v.weightGrams ? { weightGrams: v.weightGrams } : {}),
        ...(v.heightCm ? { heightCm: v.heightCm } : {}),
        ...(v.notes ? { notes: v.notes } : {}),
        authorRole: v.authorRole,
      })),
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Nido_copia_${family.babyName.replace(/\s+/g, '_')}_${getMadridDateKey(Date.now())}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }, [family, events, mamaCheckins, milkStash, schedules, pediatricQuestions, pediatricVisits]);

  const exportEventsCsv = useCallback(async () => {
    if (!family) return;
    let allEvents = events;
    try {
      const snap = await getDocs(collection(db, 'families', family.id, 'events'));
      allEvents = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<CareEvent, 'id'>) }))
        .sort((a, b) => b.timestampMs - a.timestampMs);
    } catch {
      // Fallback to in-memory events if offline
    }

    const escapeCsv = (val: unknown): string => {
      const str = String(val ?? '').replace(/"/g, '""');
      return `"${str}"`;
    };
    const header = ['Fecha_Hora_Inicio', 'Fecha_Hora_Fin', 'Tipo', 'Autor', 'Detalles', 'Notas'];
    const rows = allEvents.map((e) => [
      new Date(e.timestampMs).toLocaleString('es-ES', { timeZone: 'Europe/Madrid', hour12: false }),
      e.endTimestampMs
        ? new Date(e.endTimestampMs).toLocaleString('es-ES', {
            timeZone: 'Europe/Madrid',
            hour12: false,
          })
        : '',
      e.type,
      e.authorRole === 'mama' ? 'Mamá' : 'Papá',
      JSON.stringify(e.details ?? {}),
      e.notes ?? '',
    ]);
    const csvContent =
      '\uFEFF' + [header.map(escapeCsv).join(';'), ...rows.map((r) => r.map(escapeCsv).join(';'))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Nido_registros_${family.babyName.replace(/\s+/g, '_')}_${getMadridDateKey(Date.now())}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }, [family, events]);

  const importBackupJson = useCallback(
    async (rawJson: string): Promise<{ importedCount: number }> => {
      if (!user || !family) throw new Error('Sesión no iniciada.');
      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(rawJson) as Record<string, unknown>;
      } catch {
        throw new Error('El archivo no es un JSON válido.');
      }
      if (!parsed || typeof parsed !== 'object' || parsed.app !== 'Nido') {
        throw new Error('Este archivo no corresponde a una copia de seguridad válida de Nido.');
      }

      const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
      let importedCount = 0;

      if (parsed.babyConfig && typeof parsed.babyConfig === 'object') {
        const cfg = parsed.babyConfig as Record<string, unknown>;
        ops.push((b) =>
          b.update(doc(db, 'families', family.id), {
            ...(typeof cfg.babyName === 'string' && cfg.babyName.trim()
              ? { babyName: cfg.babyName.trim().slice(0, 60) }
              : {}),
            ...(typeof cfg.birthDateTime === 'string' && cfg.birthDateTime.length >= 10
              ? { birthDateTime: cfg.birthDateTime.slice(0, 40) }
              : {}),
            ...(typeof cfg.birthWeightGrams === 'number' &&
            cfg.birthWeightGrams >= 400 &&
            cfg.birthWeightGrams <= 7000
              ? { birthWeightGrams: cfg.birthWeightGrams }
              : {}),
            ...(typeof cfg.gestationalWeeks === 'number' &&
            cfg.gestationalWeeks >= 22 &&
            cfg.gestationalWeeks <= 44
              ? { gestationalWeeks: cfg.gestationalWeeks }
              : {}),
            ...(cfg.feedingType === 'lactancia_materna' ||
            cfg.feedingType === 'mixta' ||
            cfg.feedingType === 'formula'
              ? { feedingType: cfg.feedingType }
              : {}),
            ...(cfg.deliveryType === 'vaginal' ||
            cfg.deliveryType === 'vaginal_instrumental' ||
            cfg.deliveryType === 'cesarea'
              ? { deliveryType: cfg.deliveryType }
              : {}),
            ...(typeof cfg.hadEpisiotomyOrTear === 'boolean'
              ? { hadEpisiotomyOrTear: cfg.hadEpisiotomyOrTear }
              : {}),
            updatedAt: serverTimestamp(),
          })
        );
      }

      const allowedEventTypes = new Set([
        'feeding',
        'bottle',
        'pumping',
        'diaper',
        'sleep',
        'bath',
        'umbilical',
        'nails',
        'cream',
        'temperature',
        'weight',
        'jaundice',
        'medication_log',
        'note',
      ]);

      let importedCordFallenMs: number | null = null;
      if (parsed.babyConfig && typeof parsed.babyConfig === 'object') {
        const cfg = parsed.babyConfig as Record<string, unknown>;
        if (typeof cfg.cordFallenAtMs === 'number' && cfg.cordFallenAtMs > 0) {
          importedCordFallenMs = cfg.cordFallenAtMs;
        }
      }

      if (Array.isArray(parsed.events)) {
        for (const item of parsed.events) {
          if (!item || typeof item !== 'object') continue;
          const ev = item as Record<string, unknown>;
          if (typeof ev.type !== 'string' || !allowedEventTypes.has(ev.type)) continue;
          if (typeof ev.timestampMs !== 'number' || ev.timestampMs <= 0) continue;
          const id = makeId('imp_ev_');
          const role: ParentRole = ev.authorRole === 'papa' ? 'papa' : 'mama';
          const endMs =
            typeof ev.endTimestampMs === 'number' && ev.endTimestampMs >= ev.timestampMs
              ? ev.endTimestampMs
              : undefined;
          const notes = typeof ev.notes === 'string' && ev.notes.trim() ? ev.notes.trim().slice(0, 500) : undefined;
          const details =
            ev.details && typeof ev.details === 'object'
              ? (ev.details as Record<string, unknown>)
              : {};
          if (ev.type === 'umbilical' && details.fallen === true) {
            if (importedCordFallenMs === null || ev.timestampMs > importedCordFallenMs) {
              importedCordFallenMs = ev.timestampMs;
            }
          }
          ops.push((b) =>
            b.set(doc(db, 'families', family.id, 'events', id), {
              type: ev.type,
              timestampMs: ev.timestampMs,
              ...(endMs !== undefined ? { endTimestampMs: endMs } : {}),
              authorUid: user.uid,
              authorRole: role,
              details,
              ...(notes ? { notes } : {}),
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            })
          );
          importedCount += 1;
        }
      }

      if (importedCordFallenMs !== null) {
        const finalCordMs = Math.max(family.cordFallenAtMs ?? 0, importedCordFallenMs);
        ops.push((b) =>
          b.update(doc(db, 'families', family.id), {
            cordFallenAtMs: finalCordMs,
            updatedAt: serverTimestamp(),
          })
        );
      }

      if (Array.isArray(parsed.mamaCheckins)) {
        for (const item of parsed.mamaCheckins) {
          if (!item || typeof item !== 'object') continue;
          const mc = item as Record<string, unknown>;
          if (typeof mc.dateKey !== 'string' || mc.dateKey.length !== 10) continue;
          if (typeof mc.timestampMs !== 'number' || mc.timestampMs <= 0) continue;
          const moodNum = Number(mc.mood);
          if (!Number.isInteger(moodNum) || moodNum < 1 || moodNum > 5) continue;
          if (mc.bleeding !== 'escaso' && mc.bleeding !== 'moderado' && mc.bleeding !== 'abundante') continue;
          if (mc.pain !== 'nada' && mc.pain !== 'leve' && mc.pain !== 'moderado' && mc.pain !== 'fuerte') continue;
          const id = makeId('imp_mc_');
          const role: ParentRole = mc.authorRole === 'papa' ? 'papa' : 'mama';
          const redFlags = Array.isArray(mc.redFlags)
            ? mc.redFlags.filter((x): x is string => typeof x === 'string').slice(0, 10)
            : undefined;
          ops.push((b) =>
            b.set(doc(db, 'families', family.id, 'mamaCheckins', id), {
              dateKey: mc.dateKey,
              timestampMs: mc.timestampMs,
              authorUid: user.uid,
              authorRole: role,
              mood: moodNum,
              bleeding: mc.bleeding,
              pain: mc.pain,
              isPrivate: Boolean(mc.isPrivate),
              ...(mc.optional && typeof mc.optional === 'object' ? { optional: mc.optional } : {}),
              ...(redFlags ? { redFlags } : {}),
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            })
          );
          importedCount += 1;
        }
      }

      if (Array.isArray(parsed.milkStash)) {
        for (const item of parsed.milkStash) {
          if (!item || typeof item !== 'object') continue;
          const mk = item as Record<string, unknown>;
          if (typeof mk.amountMl !== 'number' || mk.amountMl <= 0 || mk.amountMl > 1000) continue;
          if (mk.storage !== 'nevera' && mk.storage !== 'congelador') continue;
          if (typeof mk.pumpedAtMs !== 'number' || mk.pumpedAtMs <= 0) continue;
          const status =
            mk.status === 'usada' || mk.status === 'descartada' ? mk.status : 'disponible';
          const id = makeId('imp_mk_');
          const role: ParentRole = mk.authorRole === 'papa' ? 'papa' : 'mama';
          const notes = typeof mk.notes === 'string' && mk.notes.trim() ? mk.notes.trim().slice(0, 300) : undefined;
          ops.push((b) =>
            b.set(doc(db, 'families', family.id, 'milkStash', id), {
              amountMl: mk.amountMl,
              storage: mk.storage,
              pumpedAtMs: mk.pumpedAtMs,
              status,
              authorUid: user.uid,
              authorRole: role,
              ...(notes ? { notes } : {}),
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            })
          );
          importedCount += 1;
        }
      }

      if (Array.isArray(parsed.schedules)) {
        for (const item of parsed.schedules) {
          if (!item || typeof item !== 'object') continue;
          const sc = item as Record<string, unknown>;
          if (sc.target !== 'bebe' && sc.target !== 'mama') continue;
          if (sc.kind !== 'medicacion' && sc.kind !== 'suplemento' && sc.kind !== 'cita') continue;
          if (typeof sc.title !== 'string' || !sc.title.trim()) continue;
          const cleanTitle = sc.title.trim().slice(0, 120);
          const id = makeId('imp_sc_');
          ops.push((b) =>
            b.set(doc(db, 'families', family.id, 'schedules', id), {
              target: sc.target,
              kind: sc.kind,
              title: cleanTitle,
              ...(typeof sc.timeHHMM === 'string' ? { timeHHMM: sc.timeHHMM.slice(0, 10) } : {}),
              ...(typeof sc.dateISO === 'string' ? { dateISO: sc.dateISO.slice(0, 30) } : {}),
              ...(typeof sc.dosage === 'string' ? { dosage: sc.dosage.slice(0, 80) } : {}),
              ...(typeof sc.intervalHours === 'number' &&
              sc.intervalHours >= 1 &&
              sc.intervalHours <= 72
                ? { intervalHours: sc.intervalHours }
                : {}),
              ...(sc.category === 'general' ||
              sc.category === 'revision' ||
              sc.category === 'vacuna'
                ? { category: sc.category }
                : {}),
              ...(typeof sc.notes === 'string' && sc.notes.trim()
                ? { notes: sc.notes.trim().slice(0, 300) }
                : {}),
              ...(typeof sc.sourceKey === 'string' && sc.sourceKey.trim()
                ? { sourceKey: sc.sourceKey.trim().slice(0, 60) }
                : {}),
              enabled: Boolean(sc.enabled),
              ...(typeof sc.completed === 'boolean' ? { completed: sc.completed } : {}),
              ...(typeof sc.lastTakenDateKey === 'string'
                ? { lastTakenDateKey: sc.lastTakenDateKey.slice(0, 16) }
                : {}),
              ...(typeof sc.lastTakenAtMs === 'number' && sc.lastTakenAtMs > 0
                ? { lastTakenAtMs: sc.lastTakenAtMs }
                : {}),
              ...(sc.lastTakenByRole === 'mama' || sc.lastTakenByRole === 'papa'
                ? { lastTakenByRole: sc.lastTakenByRole }
                : {}),
              authorUid: user.uid,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            })
          );
          importedCount += 1;
        }
      }

      if (Array.isArray(parsed.pediatricQuestions)) {
        for (const item of parsed.pediatricQuestions) {
          if (!item || typeof item !== 'object') continue;
          const q = item as Record<string, unknown>;
          if (typeof q.text !== 'string' || !q.text.trim()) continue;
          const qText = q.text.trim().slice(0, 400);
          const qAnswered = Boolean(q.answered);
          const qAnsweredAtMs =
            typeof q.answeredAtMs === 'number' && q.answeredAtMs >= 0 ? q.answeredAtMs : null;
          const id = makeId('imp_pq_');
          const role: ParentRole = q.authorRole === 'papa' ? 'papa' : 'mama';
          ops.push((b) =>
            b.set(doc(db, 'families', family.id, 'pediatricQuestions', id), {
              text: qText,
              answered: qAnswered,
              ...(qAnsweredAtMs !== null ? { answeredAtMs: qAnsweredAtMs } : {}),
              authorUid: user.uid,
              authorRole: role,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            })
          );
          importedCount += 1;
        }
      }

      if (Array.isArray(parsed.pediatricVisits)) {
        for (const item of parsed.pediatricVisits) {
          if (!item || typeof item !== 'object') continue;
          const v = item as Record<string, unknown>;
          if (typeof v.visitAtMs !== 'number' || v.visitAtMs <= 0) continue;
          const visitAtMs = v.visitAtMs;
          const weightGrams =
            typeof v.weightGrams === 'number' && v.weightGrams >= 400 && v.weightGrams <= 25000
              ? v.weightGrams
              : null;
          const heightCm =
            typeof v.heightCm === 'number' && v.heightCm >= 25 && v.heightCm <= 120
              ? v.heightCm
              : null;
          const notesStr = typeof v.notes === 'string' && v.notes.trim() ? v.notes.trim().slice(0, 1000) : null;
          const id = makeId('imp_pv_');
          const role: ParentRole = v.authorRole === 'papa' ? 'papa' : 'mama';
          ops.push((b) =>
            b.set(doc(db, 'families', family.id, 'pediatricVisits', id), {
              visitAtMs,
              ...(weightGrams !== null ? { weightGrams } : {}),
              ...(heightCm !== null ? { heightCm } : {}),
              ...(notesStr !== null ? { notes: notesStr } : {}),
              authorUid: user.uid,
              authorRole: role,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            })
          );
          importedCount += 1;
        }
      }

      // Commit in chunks of 350 writes
      for (let i = 0; i < ops.length; i += 350) {
        const batch = writeBatch(db);
        for (const applyOp of ops.slice(i, i + 350)) {
          applyOp(batch);
        }
        try {
          await batch.commit();
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, `families/${family.id}`);
        }
      }

      return { importedCount };
    },
    [user, family]
  );

  const clearAllTestData = useCallback(async (): Promise<{
    deletedCount: number;
    partnerCheckinsRemaining: number;
  }> => {
    if (!user || !family) throw new Error('Sesión no iniciada.');
    const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
    let deletedCount = 0;

    try {
      const evSnap = await getDocs(collection(db, 'families', family.id, 'events'));
      for (const evDoc of evSnap.docs) {
        ops.push((b) => b.delete(evDoc.ref));
        deletedCount += 1;
      }
    } catch {
      for (const ev of events) {
        ops.push((b) => b.delete(doc(db, 'families', family.id, 'events', ev.id)));
        deletedCount += 1;
      }
    }
    let partnerCheckinsRemaining = 0;
    for (const mc of mamaCheckins) {
      if (mc.authorUid === user.uid) {
        ops.push((b) => b.delete(doc(db, 'families', family.id, 'mamaCheckins', mc.id)));
        deletedCount += 1;
      } else {
        partnerCheckinsRemaining += 1;
      }
    }
    for (const mk of milkStash) {
      ops.push((b) => b.delete(doc(db, 'families', family.id, 'milkStash', mk.id)));
      deletedCount += 1;
    }
    for (const sc of schedules) {
      ops.push((b) => b.delete(doc(db, 'families', family.id, 'schedules', sc.id)));
      deletedCount += 1;
    }
    try {
      const alSnap = await getDocs(collection(db, 'families', family.id, 'alerts'));
      for (const alDoc of alSnap.docs) {
        ops.push((b) => b.delete(alDoc.ref));
        deletedCount += 1;
      }
    } catch {
      for (const al of alerts) {
        ops.push((b) => b.delete(doc(db, 'families', family.id, 'alerts', al.id)));
        deletedCount += 1;
      }
    }
    for (const q of pediatricQuestions) {
      ops.push((b) => b.delete(doc(db, 'families', family.id, 'pediatricQuestions', q.id)));
      deletedCount += 1;
    }
    for (const v of pediatricVisits) {
      ops.push((b) => b.delete(doc(db, 'families', family.id, 'pediatricVisits', v.id)));
      deletedCount += 1;
    }

    for (const rep of medicalReports) {
      try {
        const pagesSnap = await getDocs(
          collection(db, 'families', family.id, 'medicalReports', rep.id, 'pages')
        );
        for (const pDoc of pagesSnap.docs) {
          ops.push((b) => b.delete(pDoc.ref));
          deletedCount += 1;
        }
      } catch {
        // Proceed with deleting parent doc if pages unreadable
      }
      ops.push((b) => b.delete(doc(db, 'families', family.id, 'medicalReports', rep.id)));
      deletedCount += 1;
    }

    ops.push((b) =>
      b.update(doc(db, 'families', family.id), {
        activeFeedingTimer: null,
        activeSleepTimer: null,
        lastBreastUsed: 'derecho',
        lastPoopColor: 'meconio',
        cordFallenAtMs: null,
        updatedAt: serverTimestamp(),
      })
    );

    for (let i = 0; i < ops.length; i += 350) {
      const batch = writeBatch(db);
      for (const applyOp of ops.slice(i, i + 350)) {
        applyOp(batch);
      }
      try {
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `families/${family.id}`);
      }
    }

    return { deletedCount, partnerCheckinsRemaining };
  }, [
    user,
    family,
    events,
    mamaCheckins,
    milkStash,
    schedules,
    alerts,
    pediatricQuestions,
    pediatricVisits,
    medicalReports,
  ]);

  const value: NidoContextValue = {
    authReady,
    user,
    profile,
    family,
    familyLoading,
    members,
    events,
    eventsWindowStartMs,
    lastEventMutation,
    fetchEventsInRange,
    fetchWeightEvents,
    fetchAlertsSince,
    mamaCheckins,
    milkStash,
    schedules,
    alerts,
    medicalReports,
    pediatricQuestions,
    pediatricVisits,
    summary24h,
    sleepWindow,
    handoffSummary,
    acknowledgeHandoff,
    growthSpurt,
    dismissGrowthSpurt,
    dayOfLife,
    isDark,
    nowMs,
    toast,
    dismissToast: () => setToast(null),
    editingEvent,
    setEditingEvent,
    activeReminders,
    dismissReminder,
    signOut,
    refreshUser,
    createFamily,
    joinFamily,
    updateFamilyConfig,
    updateUsefulPhones,
    updateNightMode,
    updateNotificationPrefs,
    enablePushNotifications,
    logQuickEvent,
    updateCareEvent,
    deleteCareEvent,
    undoToastEvent,
    startFeedingTimer,
    switchFeedingTimerSide,
    stopFeedingTimer,
    cancelFeedingTimer,
    startSleepTimer,
    stopSleepTimer,
    cancelSleepTimer,
    saveMamaCheckin,
    addMilkStash,
    updateMilkStashStatus,
    addSchedule,
    updateSchedule,
    logMedicationDose,
    seedMadridHealthCalendar,
    toggleScheduleTakenToday,
    toggleScheduleCompleted,
    deleteSchedule,
    createFamilyAlert,
    resolveAlert,
    addPediatricQuestion,
    togglePediatricQuestionAnswered,
    deletePediatricQuestion,
    savePediatricVisit,
    deletePediatricVisit,
    addMedicalReport,
    fetchMedicalReportPages,
    deleteMedicalReport,
    downloadAllReportsZip,
    exportBackupJson,
    exportEventsCsv,
    importBackupJson,
    clearAllTestData,
  };

  return <NidoContext.Provider value={value}>{children}</NidoContext.Provider>;
};

export function useNido(): NidoContextValue {
  const ctx = useContext(NidoContext);
  if (!ctx) throw new Error('useNido debe usarse dentro de NidoProvider');
  return ctx;
}
