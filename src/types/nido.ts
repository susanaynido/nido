export type ParentRole = 'mama' | 'papa';

export type FeedingType = 'lactancia_materna' | 'mixta' | 'formula';
export type DeliveryType = 'vaginal' | 'vaginal_instrumental' | 'cesarea';
export type BreastSide = 'izquierdo' | 'derecho';
export type NightModePref = 'auto' | 'oscuro' | 'claro';

export type PoopColorId =
  | 'meconio'
  | 'transicion'
  | 'mostaza'
  | 'verde'
  | 'marron'
  | 'palido'
  | 'sangre';

export interface PoopColorOption {
  id: PoopColorId;
  label: string;
  shortLabel: string;
  hex: string;
  alertSeverity?: 'red' | 'amber';
  alertMessage?: string;
}

export const POOP_COLORS: PoopColorOption[] = [
  { id: 'meconio', label: 'Negro-verdoso pegajoso (meconio)', shortLabel: 'Meconio', hex: '#2B3328' },
  { id: 'transicion', label: 'Verde-marrón (transición)', shortLabel: 'Transición', hex: '#686A3B' },
  { id: 'mostaza', label: 'Amarillo mostaza', shortLabel: 'Mostaza', hex: '#C89B2B' },
  { id: 'verde', label: 'Verde', shortLabel: 'Verde', hex: '#527948' },
  { id: 'marron', label: 'Marrón', shortLabel: 'Marrón', hex: '#7A5438' },
  {
    id: 'palido',
    label: 'Blanco / gris / muy pálido',
    shortLabel: 'Pálido',
    hex: '#DAD6CC',
    alertSeverity: 'red',
    alertMessage: 'Heces blancas, grises o muy pálidas: consulta con tu pediatra lo antes posible.',
  },
  {
    id: 'sangre',
    label: 'Con sangre roja',
    shortLabel: 'Con sangre',
    hex: '#B83A3A',
    alertSeverity: 'red',
    alertMessage: 'Sangre en las heces: consulta con tu pediatra para valoración.',
  },
];

export type FeedingTag =
  | 'regurgitacion'
  | 'vomito'
  | 'muy_dormido'
  | 'succion_debil'
  | 'dolor_mamar'
  | 'rechaza_toma';

export const FEEDING_TAGS: { id: FeedingTag; label: string }[] = [
  { id: 'regurgitacion', label: 'Regurgitación' },
  { id: 'vomito', label: 'Vómito' },
  { id: 'muy_dormido', label: 'Muy dormido' },
  { id: 'succion_debil', label: 'Succión débil' },
  { id: 'dolor_mamar', label: 'Dolor al mamar' },
  { id: 'rechaza_toma', label: 'Rechaza la toma' },
];

export interface NotificationPrefs {
  enabled: boolean;
  pausedInApp?: boolean;
  feedingReminderEnabled?: boolean;
  feedingIntervalHours: number;
  quietHoursEnabled: boolean;
  quietStart: string;
  quietEnd: string;
  diaperAfternoonAlert: boolean;
  mamaCheckinReminder: boolean;
  medsReminder: boolean;
  appointmentsReminder: boolean;
  sleepWindowAlert?: boolean;
}

export const DEFAULT_NOTIFICATION_PREFS: NotificationPrefs = {
  enabled: true,
  pausedInApp: false,
  feedingReminderEnabled: true,
  feedingIntervalHours: 3,
  quietHoursEnabled: true,
  quietStart: '23:00',
  quietEnd: '07:00',
  diaperAfternoonAlert: true,
  mamaCheckinReminder: true,
  medsReminder: true,
  appointmentsReminder: true,
  sleepWindowAlert: true,
};

export interface UserProfile {
  uid: string;
  displayName: string;
  role: ParentRole;
  familyId?: string;
  fcmToken?: string;
  notificationPrefs?: NotificationPrefs;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ActiveFeedingTimer {
  id: string;
  startedAtMs: number;
  currentSide: BreastSide;
  sideStartedAtMs: number;
  leftAccumMs: number;
  rightAccumMs: number;
  startedByUid: string;
  startedByRole: ParentRole;
}

export interface ActiveSleepTimer {
  id: string;
  startedAtMs: number;
  startedByUid: string;
  startedByRole: ParentRole;
}

export interface UsefulPhones {
  pediatra?: string;
  centroSalud?: string;
  matrona?: string;
  urgenciasHospital?: string;
}

export interface FamilyDoc {
  id: string;
  babyName: string;
  birthDateTime: string;
  birthWeightGrams: number;
  gestationalWeeks: number;
  feedingType: FeedingType;
  deliveryType: DeliveryType;
  hadEpisiotomyOrTear: boolean;
  inviteCode: string;
  createdBy: string;
  memberUids: string[];
  lastBreastUsed?: BreastSide;
  lastPoopColor?: PoopColorId;
  cordFallenAtMs?: number | null;
  activeFeedingTimer?: ActiveFeedingTimer | null;
  activeSleepTimer?: ActiveSleepTimer | null;
  nightMode?: NightModePref;
  usefulPhones?: UsefulPhones;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface FamilyMember {
  uid: string;
  role: ParentRole;
  displayName: string;
  lastSeenAtMs?: number;
  joinedAt?: unknown;
}

export type CareEventType =
  | 'feeding'
  | 'bottle'
  | 'pumping'
  | 'diaper'
  | 'sleep'
  | 'bath'
  | 'umbilical'
  | 'nails'
  | 'cream'
  | 'temperature'
  | 'weight'
  | 'jaundice'
  | 'medication_log'
  | 'note';

export interface CareEvent {
  id: string;
  type: CareEventType;
  timestampMs: number;
  endTimestampMs?: number;
  authorUid: string;
  authorRole: ParentRole;
  details: Record<string, unknown>;
  notes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MamaCheckin {
  id: string;
  dateKey: string; // YYYY-MM-DD
  timestampMs: number;
  authorUid: string;
  authorRole: ParentRole;
  mood: 1 | 2 | 3 | 4 | 5;
  bleeding: 'escaso' | 'moderado' | 'abundante';
  pain: 'nada' | 'leve' | 'moderado' | 'fuerte';
  isPrivate: boolean;
  optional?: {
    sleepHours?: number;
    breasts?: string[];
    woundStatus?: string;
    temperatureC?: number;
    waterGlasses?: number;
    pelvicFloor?: boolean;
    walk?: boolean;
    note?: string;
  };
  redFlags?: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MilkStashItem {
  id: string;
  amountMl: number;
  storage: 'nevera' | 'congelador';
  pumpedAtMs: number;
  status: 'disponible' | 'usada' | 'descartada';
  authorUid: string;
  authorRole: ParentRole;
  notes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ScheduleItem {
  id: string;
  target: 'bebe' | 'mama';
  kind: 'medicacion' | 'suplemento' | 'cita';
  title: string;
  timeHHMM?: string;
  dateISO?: string;
  dosage?: string;
  intervalHours?: number;
  category?: 'general' | 'revision' | 'vacuna';
  notes?: string;
  sourceKey?: string;
  enabled: boolean;
  completed?: boolean;
  lastTakenDateKey?: string;
  lastTakenAtMs?: number | null;
  lastTakenByRole?: ParentRole | null;
  authorUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PediatricQuestion {
  id: string;
  text: string;
  answered: boolean;
  answeredAtMs?: number;
  authorUid: string;
  authorRole: ParentRole;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PediatricVisit {
  id: string;
  visitAtMs: number;
  weightGrams?: number;
  heightCm?: number;
  notes?: string;
  authorUid: string;
  authorRole: ParentRole;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface FamilyAlert {
  id: string;
  severity: 'amber' | 'red';
  target: 'bebe' | 'mama';
  title: string;
  message: string;
  resolved: boolean;
  createdByUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export const MAMA_RED_FLAGS: { id: string; label: string }[] = [
  { id: 'empapa_1h', label: 'Sangrado que empapa una compresa en 1 hora o coágulos grandes' },
  { id: 'fiebre_loquios', label: 'Fiebre ≥ 38 °C o loquios con mal olor' },
  { id: 'cefalea_vision', label: 'Dolor de cabeza intenso, visión borrosa o hinchazón brusca de cara o manos' },
  { id: 'pierna_pecho', label: 'Pierna dolorida, caliente o hinchada; dificultad para respirar o dolor en el pecho' },
  { id: 'herida_infectada', label: 'Herida (cesárea o periné) roja, que supura o se abre' },
  { id: 'mastitis', label: 'Zona del pecho roja, caliente y dolorosa con fiebre' },
];

export const BABY_EMERGENCY_SIGNS: string[] = [
  'Fiebre ≥ 38 °C en un bebé menor de 3 meses',
  'Dificultad para respirar (respira muy rápido, se le marcan las costillas o emite quejido)',
  'Color azulado alrededor de labios/lengua o palidez intensa',
  'Rechazo de varias tomas seguidas o incapacidad para alimentarse',
  'Vómitos repetidos o en escopetazo (no confundir con regurgitación leve)',
  'Pocos pañales mojados para su edad o más de 6-8 horas sin orinar',
  'Bebé muy decaído, flácido o muy difícil de despertar',
  'Llanto inconsolable, agudo o muy distinto al habitual',
  'Color amarillo en piel u ojos que aumenta o se extiende',
];

export type MedicalReportType =
  | 'revision_pediatra'
  | 'urgencias'
  | 'alta_hospital'
  | 'analitica_pruebas'
  | 'vacunas'
  | 'especialista'
  | 'receta'
  | 'otros';

export const MEDICAL_REPORT_TYPES: { id: MedicalReportType; label: string; shortLabel: string }[] = [
  { id: 'revision_pediatra', label: 'Revisión pediatra', shortLabel: 'Pediatra' },
  { id: 'urgencias', label: 'Urgencias', shortLabel: 'Urgencias' },
  { id: 'alta_hospital', label: 'Informe de alta / hospital', shortLabel: 'Alta / hospital' },
  { id: 'analitica_pruebas', label: 'Analítica / pruebas', shortLabel: 'Analítica' },
  { id: 'vacunas', label: 'Vacunas', shortLabel: 'Vacunas' },
  { id: 'especialista', label: 'Especialista', shortLabel: 'Especialista' },
  { id: 'receta', label: 'Receta', shortLabel: 'Receta' },
  { id: 'otros', label: 'Otros', shortLabel: 'Otros' },
];

export interface MedicalReport {
  id: string;
  dateISO: string; // YYYY-MM-DD
  reportType: MedicalReportType;
  title?: string;
  notes?: string;
  pageCount: number;
  thumbnailDataUrl: string;
  authorUid: string;
  authorRole: ParentRole;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MedicalReportPage {
  id: string;
  pageIndex: number;
  imageDataUrl: string;
  width: number;
  height: number;
  byteSize: number;
  authorUid: string;
  createdAt?: unknown;
}

