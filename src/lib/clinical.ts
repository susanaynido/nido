import { jsPDF } from 'jspdf';
import type {
  ActiveFeedingTimer,
  ActiveSleepTimer,
  CareEvent,
  DeliveryType,
  FamilyAlert,
  FamilyDoc,
  FeedingTag,
  FeedingType,
  MamaCheckin,
  ParentRole,
  PediatricQuestion,
  PediatricVisit,
  PoopColorId,
  ScheduleItem,
} from '@/src/types/nido';
import { POOP_COLORS } from '@/src/types/nido';

export const TIMEZONE = 'Europe/Madrid';

export interface SleepWindowSpec {
  ageLabel: string;
  minMins: number;
  maxMins: number;
  rangeLabel: string;
}

export const SLEEP_WINDOWS_TABLE: SleepWindowSpec[] = [
  { ageLabel: '0-4 semanas', minMins: 35, maxMins: 60, rangeLabel: '35-60 min' },
  { ageLabel: '1-2 meses', minMins: 60, maxMins: 90, rangeLabel: '60-90 min' },
  { ageLabel: '2-3 meses', minMins: 75, maxMins: 105, rangeLabel: '75-105 min' },
  { ageLabel: '3-4 meses', minMins: 75, maxMins: 120, rangeLabel: '1 h 15 min - 2 h' },
  { ageLabel: '4-6 meses', minMins: 105, maxMins: 150, rangeLabel: '1 h 45 min - 2 h 30 min' },
];

export const SLEEP_CUES: string[] = [
  'Bostezos',
  'Mirada perdida',
  'Frotarse los ojos',
  'Ojos rojos',
  'Irritabilidad',
  'Girar la cara',
];

export function getSleepWindowForAge(dayOfLife: number): SleepWindowSpec {
  if (dayOfLife <= 28) return SLEEP_WINDOWS_TABLE[0];
  if (dayOfLife <= 60) return SLEEP_WINDOWS_TABLE[1];
  if (dayOfLife <= 90) return SLEEP_WINDOWS_TABLE[2];
  if (dayOfLife <= 120) return SLEEP_WINDOWS_TABLE[3];
  return SLEEP_WINDOWS_TABLE[4];
}

export interface SleepWindowStatus {
  isAwake: boolean;
  lastWakeMs: number | null;
  awakeMinutes: number | null;
  window: SleepWindowSpec;
  approachingEnd: boolean; // soft amber state, never red
  within10MinOfEnd: boolean; // optional in-app reminder trigger
  summaryLine: string;
}

export function computeSleepWindowStatus(
  events: CareEvent[],
  activeSleepTimer: ActiveSleepTimer | null | undefined,
  dayOfLife: number,
  nowMs = Date.now()
): SleepWindowStatus {
  const window = getSleepWindowForAge(dayOfLife);

  if (activeSleepTimer) {
    return {
      isAwake: false,
      lastWakeMs: null,
      awakeMinutes: null,
      window,
      approachingEnd: false,
      within10MinOfEnd: false,
      summaryLine: `Durmiendo ahora · Ventana orientativa (${window.ageLabel}): ${window.rangeLabel}`,
    };
  }

  let latestWakeMs: number | null = null;
  for (const ev of events) {
    if (ev.type !== 'sleep') continue;
    const wakeMs = ev.endTimestampMs ?? ev.timestampMs;
    if (wakeMs <= nowMs + 60_000 && (latestWakeMs === null || wakeMs > latestWakeMs)) {
      latestWakeMs = wakeMs;
    }
  }

  if (latestWakeMs === null) {
    return {
      isAwake: true,
      lastWakeMs: null,
      awakeMinutes: null,
      window,
      approachingEnd: false,
      within10MinOfEnd: false,
      summaryLine: `Ventana de sueño orientativa (${window.ageLabel}): ${window.rangeLabel}`,
    };
  }

  const awakeMinutes = Math.max(0, Math.floor((nowMs - latestWakeMs) / 60_000));
  const awakeText = formatDurationCompact(awakeMinutes * 60);
  const approachingThreshold = Math.max(15, window.maxMins - 15);
  const approachingEnd = awakeMinutes >= approachingThreshold;
  const within10MinOfEnd = awakeMinutes >= Math.max(10, window.maxMins - 10) && awakeMinutes <= window.maxMins + 180;

  return {
    isAwake: true,
    lastWakeMs: latestWakeMs,
    awakeMinutes,
    window,
    approachingEnd,
    within10MinOfEnd,
    summaryLine: `Despierto desde hace ${awakeText} · Ventana orientativa: ${window.rangeLabel}`,
  };
}

export function getMadridDateKey(ms: number): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(ms));
  const y = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const m = parts.find((p) => p.type === 'month')?.value ?? '01';
  const d = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${y}-${m}-${d}`;
}

export function getMadridHour(ms = Date.now()): number {
  const hourStr = new Intl.DateTimeFormat('es-ES', {
    timeZone: TIMEZONE,
    hour: '2-digit',
    hour12: false,
  }).format(new Date(ms));
  const n = Number(hourStr);
  return Number.isNaN(n) ? 12 : n;
}

export function formatHHMM(ms: number): string {
  return new Intl.DateTimeFormat('es-ES', {
    timeZone: TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(ms));
}

export function formatDateES(ms: number): string {
  return new Intl.DateTimeFormat('es-ES', {
    timeZone: TIMEZONE,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  }).format(new Date(ms));
}

export function formatFullDateTimeES(ms: number): string {
  return new Intl.DateTimeFormat('es-ES', {
    timeZone: TIMEZONE,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(ms));
}

export function toDatetimeLocalValue(ms: number): string {
  const safeMs = Number.isFinite(ms) ? ms : Date.now();
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: TIMEZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(new Date(safeMs));
    const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
    const y = get('year').padStart(4, '0');
    const m = get('month').padStart(2, '0');
    const d = get('day').padStart(2, '0');
    const rawH = get('hour');
    const hh = (rawH === '24' ? '00' : rawH).padStart(2, '0');
    const min = get('minute').padStart(2, '0');
    if (y.length === 4 && m.length === 2 && d.length === 2) {
      return `${y}-${m}-${d}T${hh}:${min}`;
    }
  } catch {
    // Fallback to local clock formatting
  }
  const dt = new Date(safeMs);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}T${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
}

export function parseDatetimeLocalToISO(val: string): string | null {
  const trimmed = (val ?? '').trim();
  if (!trimmed) return null;
  // Support Safari/mobile variations like "YYYY-MM-DD HH:mm" or "YYYY-MM-DDTHH:mm"
  const normalized = trimmed.includes(' ') && !trimmed.includes('T') ? trimmed.replace(' ', 'T') : trimmed;
  const parsed = new Date(normalized);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString();
}

export function formatFirestoreErrorMessage(err: unknown, fallback: string): string {
  const raw = err instanceof Error ? err.message : String(err ?? '');
  let inner = raw;
  if (raw.startsWith('{') && raw.includes('"error"')) {
    try {
      const parsed = JSON.parse(raw) as { error?: string };
      if (parsed.error) inner = parsed.error;
    } catch {
      // ignore JSON parse error
    }
  }
  const lower = inner.toLowerCase();
  if (lower.includes('missing or insufficient permissions') || lower.includes('permission-denied')) {
    return 'No se pudo guardar por permisos o validación de datos. Revisa los campos e inténtalo de nuevo.';
  }
  if (lower.includes('offline') || lower.includes('network') || lower.includes('unavailable')) {
    return 'Sin conexión con el servidor. Comprueba tu internet e inténtalo de nuevo.';
  }
  return inner && !raw.startsWith('{') ? inner : fallback;
}

export function getDayOfLife(birthDateTime: string, nowMs = Date.now()): number {
  const birthMs = new Date(birthDateTime).getTime();
  if (Number.isNaN(birthMs)) return 1;
  const diffDays = Math.floor((nowMs - birthMs) / (1000 * 60 * 60 * 24)) + 1;
  return Math.max(1, diffDays);
}

export function formatDurationCompact(totalSeconds: number): string {
  const secs = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(secs / 3600);
  const mins = Math.floor((secs % 3600) / 60);
  if (hours > 0) {
    return `${hours} h ${mins} min`;
  }
  return `${mins} min`;
}

export function formatTimerClock(totalSeconds: number): string {
  const secs = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  const s = secs % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

export function formatTimeAgo(ms: number, nowMs = Date.now()): string {
  const diffMins = Math.max(0, Math.floor((nowMs - ms) / 60000));
  if (diffMins < 1) return 'hace menos de 1 min';
  if (diffMins < 60) return `hace ${diffMins} min`;
  const h = Math.floor(diffMins / 60);
  const m = diffMins % 60;
  return m > 0 ? `hace ${h} h ${m} min` : `hace ${h} h`;
}

export interface DiaperReference {
  minWet: number;
  minPoop: number;
  poopLabel: string;
  note: string;
}

export function getDiaperReference(dayOfLife: number): DiaperReference {
  if (dayOfLife <= 1) {
    return {
      minWet: 1,
      minPoop: 1,
      poopLabel: 'meconio',
      note: 'Día 1: al menos 1 pañal mojado y 1 meconio (negro-verdoso).',
    };
  }
  if (dayOfLife === 2) {
    return {
      minWet: 2,
      minPoop: 1,
      poopLabel: 'meconio',
      note: 'Día 2: al menos 2 pañales mojados y 1 meconio.',
    };
  }
  if (dayOfLife === 3) {
    return {
      minWet: 3,
      minPoop: 2,
      poopLabel: 'verde-marrón',
      note: 'Día 3: al menos 3 mojados y 2 heces de transición (verde-marrón).',
    };
  }
  if (dayOfLife === 4) {
    return {
      minWet: 4,
      minPoop: 3,
      poopLabel: 'casi amarillas',
      note: 'Día 4: al menos 4 mojados y 3 heces que empiezan a ser amarillas.',
    };
  }
  if (dayOfLife <= 7) {
    return {
      minWet: 5,
      minPoop: 3,
      poopLabel: 'amarillas',
      note: 'Días 5-7: al menos 5 mojados y 3 heces amarillo mostaza al día.',
    };
  }
  if (dayOfLife <= 28) {
    return {
      minWet: 6,
      minPoop: 2,
      poopLabel: 'amarillas',
      note: 'Desde el día 7: al menos 6 pañales mojados al día; varias heces blandas.',
    };
  }
  return {
    minWet: 6,
    minPoop: 0,
    poopLabel: 'variables',
    note: 'A partir de 4-6 semanas: ≥ 6 mojados/día; puede pasar días sin hacer caca si es blanda y gana peso.',
  };
}

export type TrafficLevel = 'green' | 'amber' | 'red';

export interface Summary24h {
  wetCount: number;
  poopCount: number;
  diaperRef: DiaperReference;
  diaperStatus: TrafficLevel;
  diaperStatusLabel: string;
  hoursSinceLastWet: number | null;

  feedCount: number;
  feedTotalSeconds: number;
  feedStatus: TrafficLevel;
  feedStatusLabel: string;
  lastFeedMs: number | null;

  sleepTotalSeconds: number;
  napCount: number;
  sleepStatus: TrafficLevel;
  sleepStatusLabel: string;

  clinicalNotices: {
    id: string;
    severity: 'red' | 'amber';
    title: string;
    message: string;
    emergency112?: boolean;
  }[];
}

export function compute24hSummary(
  events: CareEvent[],
  family: FamilyDoc,
  nowMs = Date.now()
): Summary24h {
  const dayOfLife = getDayOfLife(family.birthDateTime, nowMs);
  const cutoff24h = nowMs - 24 * 60 * 60 * 1000;
  const diaperRef = getDiaperReference(dayOfLife);

  const recent = events.filter((e) => e.timestampMs >= cutoff24h && e.timestampMs <= nowMs + 60000);

  // Diapers
  const diapers24h = recent.filter((e) => e.type === 'diaper');
  let wetCount = 0;
  let poopCount = 0;
  let lastWetMs: number | null = null;

  for (const d of diapers24h) {
    const kind = d.details.kind as string | undefined;
    if (kind === 'pis' || kind === 'ambos') {
      wetCount += 1;
      if (!lastWetMs || d.timestampMs > lastWetMs) lastWetMs = d.timestampMs;
    }
    if (kind === 'caca' || kind === 'ambos') {
      poopCount += 1;
    }
  }

  if (!lastWetMs) {
    const allWets = events
      .filter((e) => e.type === 'diaper' && (e.details.kind === 'pis' || e.details.kind === 'ambos'))
      .sort((a, b) => b.timestampMs - a.timestampMs);
    if (allWets.length > 0) lastWetMs = allWets[0].timestampMs;
  }

  const hoursSinceLastWet = lastWetMs ? (nowMs - lastWetMs) / (1000 * 60 * 60) : null;

  // Feeds (breastfeeding + bottle)
  const feeds24h = recent.filter((e) => e.type === 'feeding' || e.type === 'bottle');
  const feedCount = feeds24h.length;
  let feedTotalSeconds = 0;
  for (const f of feeds24h) {
    if (f.type === 'feeding') {
      const left = Number(f.details.leftSeconds ?? 0);
      const right = Number(f.details.rightSeconds ?? 0);
      const total = Number(f.details.durationSeconds ?? left + right);
      feedTotalSeconds += total;
    }
  }

  const allFeeds = events
    .filter((e) => e.type === 'feeding' || e.type === 'bottle')
    .sort((a, b) => b.timestampMs - a.timestampMs);
  const lastFeedMs = allFeeds.length > 0 ? allFeeds[0].timestampMs : null;

  // Sleep (overlap with last 24h)
  const sleepEvents = events.filter((e) => e.type === 'sleep' && (e.endTimestampMs ?? e.timestampMs) >= cutoff24h);
  let sleepTotalSeconds = 0;
  let napCount = 0;
  for (const s of sleepEvents) {
    const start = Math.max(s.timestampMs, cutoff24h);
    const end = Math.min(s.endTimestampMs ?? s.timestampMs, nowMs);
    if (end > start) {
      sleepTotalSeconds += Math.floor((end - start) / 1000);
      napCount += 1;
    }
  }

  // Clinical notices
  const clinicalNotices: Summary24h['clinicalNotices'] = [];

  // Check pale stool (handled persistently via alerts collection) / blood / late meconium / urates
  const latestDiapers = events
    .filter((e) => e.type === 'diaper')
    .sort((a, b) => b.timestampMs - a.timestampMs)
    .slice(0, 10);

  let hasRecentPaleStool = false;
  for (const d of latestDiapers) {
    const color = d.details.poopColor as PoopColorId | undefined;
    if (color === 'palido' && d.timestampMs >= cutoff24h) {
      hasRecentPaleStool = true;
      break;
    }
    if (color === 'sangre' && d.timestampMs >= cutoff24h) {
      clinicalNotices.push({
        id: `blood-${d.id}`,
        severity: 'amber',
        title: 'Sangre en las heces',
        message: 'Conviene comentarlo y consultarlo con tu pediatra.',
      });
      break;
    }
    if (color === 'meconio' && dayOfLife > 5 && d.timestampMs >= cutoff24h) {
      clinicalNotices.push({
        id: `meconium-late-${d.id}`,
        severity: 'amber',
        title: 'Heces negras después del día 5',
        message: 'Tras el día 5 las cacas suelen cambiar a verde/amarillo. Consulta con tu pediatra.',
      });
      break;
    }
  }

  const hasLateUrates = latestDiapers.some(
    (d) => d.timestampMs >= cutoff24h && Boolean(d.details.darkOrUrates) && dayOfLife >= 5
  );
  if (hasLateUrates) {
    clinicalNotices.push({
      id: 'urates-late',
      severity: 'amber',
      title: 'Orina oscura o manchas rojo ladrillo',
      message: 'Después del día 4-5 puede indicar que está tomando poco líquido. Consulta con tu pediatra o matrona.',
    });
  }

  if (hoursSinceLastWet !== null && hoursSinceLastWet >= 7) {
    clinicalNotices.push({
      id: 'no-wet-long',
      severity: 'amber',
      title: `Más de ${Math.floor(hoursSinceLastWet)} h sin pañal mojado`,
      message: 'Vigila la hidratación y ofrece el pecho o biberón; si persiste > 8 h, consulta.',
    });
  }

  // Feeding alerts
  let weakOrRefusalCount = 0;
  for (const f of feeds24h) {
    const tags = (f.details.tags as FeedingTag[] | undefined) ?? [];
    if (tags.includes('rechaza_toma') || tags.includes('succion_debil')) {
      weakOrRefusalCount += 1;
    }
  }

  let feedStatus: TrafficLevel = 'green';
  let feedStatusLabel = 'Normal para su edad';
  if (weakOrRefusalCount >= 2) {
    feedStatus = 'red';
    feedStatusLabel = 'Revisar succión/rechazo';
    clinicalNotices.push({
      id: 'feeding-red-tags',
      severity: 'red',
      title: 'Rechazo de tomas o succión débil repetida',
      message: 'Si rechaza varias tomas seguidas o está muy decaído, acude a valoración médica.',
      emergency112: true,
    });
  } else if (dayOfLife <= 30 && feedCount < 8 && dayOfLife >= 2) {
    feedStatus = 'amber';
    feedStatusLabel = 'Por debajo de 8/24 h';
  }

  // Diaper status
  let diaperStatus: TrafficLevel = 'green';
  let diaperStatusLabel = 'Adecuado para su día';
  if (hasRecentPaleStool) {
    diaperStatus = 'red';
    diaperStatusLabel = 'Signo de alerta en heces';
  } else if (
    wetCount < diaperRef.minWet ||
    (diaperRef.minPoop > 0 && poopCount < diaperRef.minPoop) ||
    (hoursSinceLastWet !== null && hoursSinceLastWet >= 7)
  ) {
    diaperStatus = 'amber';
    diaperStatusLabel = 'Por debajo de referencia';
  }

  // Sleep summary stays strictly neutral (families rarely log 100% of naps)
  const sleepStatus: TrafficLevel = 'green';
  const sleepStatusLabel = 'Horas registradas';

  // Umbilical > 21 days (persists via family.cordFallenAtMs so 14-day window never loses it)
  const cordFallen =
    (typeof family.cordFallenAtMs === 'number' && family.cordFallenAtMs > 0) ||
    events.some((e) => e.type === 'umbilical' && e.details.fallen === true);
  if (!cordFallen && dayOfLife > 21) {
    clinicalNotices.push({
      id: 'cord-late',
      severity: 'amber',
      title: 'Cordón sin caer tras 3 semanas',
      message: 'Lo habitual es que caiga entre los 5 y 15 días. Coméntalo con tu pediatra.',
    });
  }

  // Jaundice repeated or with poor feeding
  const jaundiceRecent = events.filter((e) => e.type === 'jaundice' && e.timestampMs >= nowMs - 48 * 3600 * 1000);
  if (jaundiceRecent.length >= 2 || (jaundiceRecent.length >= 1 && (feedStatus !== 'green' || weakOrRefusalCount >= 1))) {
    clinicalNotices.push({
      id: 'jaundice-alert',
      severity: 'amber',
      title: 'Color amarillo (ictericia) observado',
      message: 'Si el tono amarillo aumenta o el bebé come poco y está muy dormido, consulta con tu pediatra.',
    });
  }

  return {
    wetCount,
    poopCount,
    diaperRef,
    diaperStatus,
    diaperStatusLabel,
    hoursSinceLastWet,
    feedCount,
    feedTotalSeconds,
    feedStatus,
    feedStatusLabel,
    lastFeedMs,
    sleepTotalSeconds,
    napCount,
    sleepStatus,
    sleepStatusLabel,
    clinicalNotices,
  };
}

export function getSuggestedFeedingText(
  family: FamilyDoc,
  lastFeedMs: number | null,
  nowMs = Date.now()
): { text: string; suggestedSide: 'izquierdo' | 'derecho' } {
  const suggestedSide = family.lastBreastUsed === 'izquierdo' ? 'derecho' : 'izquierdo';
  const sideLabel = suggestedSide === 'izquierdo' ? 'IZQUIERDO' : 'DERECHO';
  if (!lastFeedMs) {
    return {
      text: `Sin tomas registradas · Empieza por el pecho ${sideLabel}`,
      suggestedSide,
    };
  }
  const ago = formatTimeAgo(lastFeedMs, nowMs);
  if (family.feedingType === 'formula') {
    return { text: `Última toma ${ago}`, suggestedSide };
  }
  return {
    text: `Última toma ${ago} · Toca pecho ${sideLabel}`,
    suggestedSide,
  };
}

export function getPostpartumGuidance(
  day: number,
  deliveryType: DeliveryType,
  hadEpisiotomyOrTear: boolean
): string[] {
  const tips: string[] = [];

  if (deliveryType === 'cesarea') {
    if (day <= 7) {
      tips.push('Cuida la cicatriz manteniéndola limpia y seca tras la ducha, sin frotar.');
      tips.push('Evita coger más peso que tu bebé y levántate de la cama apoyándote de lado.');
    } else {
      tips.push('Paseos cortos diarios ayudan a tu recuperación y previenen trombos. Descansa cuando el bebé duerma.');
    }
  } else {
    if (hadEpisiotomyOrTear && day <= 14) {
      tips.push('Lava la zona del periné con agua tibia tras ir al baño y seca dando toquecitos suaves.');
      tips.push('Cambia la compresa de algodón con frecuencia y evita estar mucho tiempo sentada sin apoyo.');
    } else {
      tips.push('Higiene suave con agua tibia, compresas transpirables y descanso pélvico en las primeras semanas.');
    }
  }

  if (day <= 14) {
    tips.push('Las primeras 2 semanas es muy frecuente sentir "tristeza posparto" (llanto fácil, sensibilidad). Pide ayuda práctica con comidas y tareas.');
  } else if (day <= 42) {
    tips.push('Hacia la semana 6 toca la revisión posparto con tu matrona o ginecóloga para valorar suelo pélvico y recuperación.');
  } else {
    tips.push('Sigue hidratándote bien, especialmente si das el pecho, y reserva pequeños momentos diarios para descansar.');
  }

  return tips;
}

export function getFeedingTypeLabel(t: FeedingType): string {
  if (t === 'lactancia_materna') return 'Lactancia materna';
  if (t === 'mixta') return 'Mixta';
  return 'Fórmula';
}

export function getPoopLabel(id?: string): string {
  return POOP_COLORS.find((c) => c.id === id)?.shortLabel ?? 'Caca';
}

export function exportSevenDayPdf(
  family: FamilyDoc,
  events: CareEvent[],
  checkins: MamaCheckin[]
): void {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const nowMs = Date.now();
  const dayOfLife = getDayOfLife(family.birthDateTime, nowMs);
  const cutoff7d = nowMs - 7 * 24 * 60 * 60 * 1000;

  let y = 16;
  const lineHeight = 6;
  const checkPage = (needed = 12) => {
    if (y + needed > 280) {
      doc.addPage();
      y = 16;
    }
  };

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(46, 77, 56);
  doc.text(`Nido · Resumen últimos 7 días`, 15, y);
  y += 8;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(70, 75, 70);
  doc.text(
    `Bebé: ${family.babyName} · Día ${dayOfLife} de vida · Peso al nacer: ${family.birthWeightGrams} g · ${family.gestationalWeeks} sem.`,
    15,
    y
  );
  y += 5;
  doc.text(
    `Alimentación: ${getFeedingTypeLabel(family.feedingType)} · Generado: ${formatFullDateTimeES(nowMs)}`,
    15,
    y
  );
  y += 9;

  // Daily breakdown for last 7 days
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(31, 41, 34);
  doc.text('Resumen diario del bebé (últimos 7 días)', 15, y);
  y += 6;

  doc.setFontSize(9.5);
  doc.setTextColor(60, 65, 60);
  doc.text('Fecha', 15, y);
  doc.text('Tomas', 52, y);
  doc.text('Pañales (pis / caca)', 80, y);
  doc.text('Sueño', 130, y);
  doc.text('Peso / Temp', 158, y);
  y += 2;
  doc.setDrawColor(200, 205, 198);
  doc.line(15, y, 195, y);
  y += 5;

  doc.setFont('helvetica', 'normal');
  for (let i = 0; i < 7; i++) {
    const dayMs = nowMs - i * 24 * 60 * 60 * 1000;
    const key = getMadridDateKey(dayMs);
    const dayEvents = events.filter((e) => getMadridDateKey(e.timestampMs) === key);

    const feeds = dayEvents.filter((e) => e.type === 'feeding' || e.type === 'bottle').length;
    const wets = dayEvents.filter(
      (e) => e.type === 'diaper' && (e.details.kind === 'pis' || e.details.kind === 'ambos')
    ).length;
    const poops = dayEvents.filter(
      (e) => e.type === 'diaper' && (e.details.kind === 'caca' || e.details.kind === 'ambos')
    ).length;
    const sleepSecs = dayEvents
      .filter((e) => e.type === 'sleep')
      .reduce((acc, s) => acc + Math.max(0, Math.floor(((s.endTimestampMs ?? s.timestampMs) - s.timestampMs) / 1000)), 0);
    const weightEv = dayEvents.find((e) => e.type === 'weight');
    const tempEv = dayEvents.find((e) => e.type === 'temperature');
    const wtParts: string[] = [];
    if (weightEv) wtParts.push(`${weightEv.details.weightGrams} g`);
    if (tempEv) wtParts.push(`${tempEv.details.tempC} °C`);

    checkPage(8);
    doc.text(`${key} (${formatDateES(dayMs)})`, 15, y);
    doc.text(`${feeds}`, 55, y);
    doc.text(`${wets} pis · ${poops} caca`, 82, y);
    doc.text(formatDurationCompact(sleepSecs), 130, y);
    doc.text(wtParts.length ? wtParts.join(' · ') : '—', 158, y);
    y += lineHeight;
  }

  y += 6;
  checkPage(20);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(31, 41, 34);
  doc.text('Seguimiento reciente de la madre (no privado)', 15, y);
  y += 6;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  const publicCheckins = checkins
    .filter((c) => !c.isPrivate && c.timestampMs >= cutoff7d)
    .sort((a, b) => b.timestampMs - a.timestampMs);

  if (publicCheckins.length === 0) {
    doc.text('Sin check-ins compartidos en los últimos 7 días.', 15, y);
    y += lineHeight;
  } else {
    const moodLabels: Record<number, string> = {
      1: 'Muy bajo',
      2: 'Bajo',
      3: 'Regular',
      4: 'Bien',
      5: 'Muy bien',
    };
    for (const c of publicCheckins.slice(0, 7)) {
      checkPage(8);
      const flags = c.redFlags?.length ? ` · Alerta: ${c.redFlags.join(', ')}` : '';
      doc.text(
        `${c.dateKey} · Ánimo: ${moodLabels[c.mood] ?? c.mood} · Sangrado: ${c.bleeding} · Dolor: ${c.pain}${flags}`,
        15,
        y
      );
      y += lineHeight;
    }
  }

  y += 8;
  checkPage(14);
  doc.setFontSize(8.5);
  doc.setTextColor(110, 115, 110);
  doc.text(
    'Aviso: Esta app es orientativa y no sustituye la valoración de tu pediatra, matrona o médico. Ante cualquier duda, consulta.',
    15,
    y,
    { maxWidth: 180 }
  );

  doc.save(`Nido_${family.babyName.replace(/\s+/g, '_')}_resumen_7d.pdf`);
}

export function describeCareEventText(ev: {
  type: string;
  details: Record<string, unknown>;
  notes?: string;
}): string {
  switch (ev.type) {
    case 'feeding': {
      const mins = Math.max(1, Math.round(Number(ev.details.durationSeconds ?? 0) / 60));
      const side = ev.details.endedSide === 'izquierdo' ? 'izq.' : 'der.';
      return `🤱 Pecho (${mins} min · fin ${side})`;
    }
    case 'bottle':
      return `🍼 Biberón ${ev.details.amountMl ?? ''} ml (${
        ev.details.bottleKind === 'formula' ? 'fórmula' : 'leche materna'
      })`;
    case 'pumping':
      return `💧 Extracción ${ev.details.amountMl ?? ''} ml`;
    case 'diaper': {
      const k = ev.details.kind;
      if (k === 'pis') return '💧 Pañal pis';
      if (k === 'ambos') return `💧💩 Pis y caca (${ev.details.poopColor ?? ''})`;
      return `💩 Caca (${ev.details.poopColor ?? ''})`;
    }
    case 'sleep': {
      const secs = Number(ev.details.durationSeconds ?? 0);
      return `😴 Sueño (${formatDurationCompact(secs)})`;
    }
    case 'bath':
      return '🛁 Baño';
    case 'umbilical':
      return ev.details.fallen ? '👶 Cordón caído' : '👶 Revisión cordón';
    case 'nails':
      return '✂️ Uñas cortadas';
    case 'cream':
      return '🧴 Crema del pañal';
    case 'temperature':
      return `🌡️ Temperatura ${ev.details.tempC} °C`;
    case 'weight':
      return `⚖️ Peso ${ev.details.weightGrams} g`;
    case 'jaundice':
      return '🟡 Piel/ojos amarillos';
    case 'medication_log': {
      const title = String(ev.details.title ?? 'Medicación');
      const dosage = ev.details.dosage ? ` (${ev.details.dosage})` : '';
      return `💊 ${title}${dosage}`;
    }
    case 'note':
      return `📝 ${ev.notes || ev.details.text || 'Nota'}`;
    default:
      return 'Registro';
  }
}

export interface MedicationLastDoseInfo {
  timestampMs: number;
  authorRole: ParentRole;
  title: string;
  dosage?: string;
}

export function getMedicationLastDose(
  events: CareEvent[],
  scheduleId: string,
  fallbackTitle?: string,
  schedule?: ScheduleItem
): MedicationLastDoseInfo | null {
  const normalizedTitle = fallbackTitle?.trim().toLowerCase();
  let latest: CareEvent | null = null;
  for (const ev of events) {
    if (ev.type !== 'medication_log') continue;
    const matchById = ev.details.scheduleId === scheduleId;
    const matchByTitle =
      !ev.details.scheduleId &&
      normalizedTitle &&
      String(ev.details.title ?? '').trim().toLowerCase() === normalizedTitle;
    if (!matchById && !matchByTitle) continue;
    if (!latest || ev.timestampMs > latest.timestampMs) {
      latest = ev;
    }
  }
  if (!latest) {
    if (typeof schedule?.lastTakenAtMs === 'number' && schedule.lastTakenAtMs > 0) {
      return {
        timestampMs: schedule.lastTakenAtMs,
        authorRole: schedule.lastTakenByRole ?? 'mama',
        title: schedule.title || fallbackTitle || 'Medicación',
        dosage: schedule.dosage,
      };
    }
    return null;
  }
  return {
    timestampMs: latest.timestampMs,
    authorRole: latest.authorRole,
    title: String(latest.details.title ?? fallbackTitle ?? 'Medicación'),
    dosage: typeof latest.details.dosage === 'string' ? latest.details.dosage : undefined,
  };
}

export function formatMedicationLastDoseText(
  title: string,
  dose: MedicationLastDoseInfo | null,
  nowMs = Date.now()
): string {
  if (!dose) {
    return `Sin dosis registradas de ${title}`;
  }
  const who = dose.authorRole === 'mama' ? 'Mamá' : 'Papá';
  return `Última dosis de ${title}: ${formatTimeAgo(dose.timestampMs, nowMs)} · la dio ${who}`;
}

export interface HandoffSummary {
  sinceMs: number;
  sinceHHMM: string;
  partnerLabel: string;
  lines: { icon: string; text: string }[];
  alertBanner?: { severity: 'red' | 'amber'; title: string; message: string };
  chronologicalItems: {
    id: string;
    timestampMs: number;
    timeHHMM: string;
    text: string;
    roleLabel: string;
    notes?: string;
  }[];
}

export function computeHandoffSummary(params: {
  events: CareEvent[];
  mamaCheckins: MamaCheckin[];
  alerts: FamilyAlert[];
  activeFeedingTimer?: ActiveFeedingTimer | null;
  activeSleepTimer?: ActiveSleepTimer | null;
  lastBreastUsed?: 'izquierdo' | 'derecho';
  feedingType?: FeedingType;
  currentUserUid: string;
  sinceMs: number;
  dayOfLife: number;
  nowMs?: number;
}): HandoffSummary | null {
  const {
    events,
    mamaCheckins,
    alerts,
    activeFeedingTimer,
    activeSleepTimer,
    lastBreastUsed,
    feedingType,
    currentUserUid,
    sinceMs,
    dayOfLife,
    nowMs = Date.now(),
  } = params;

  const partnerEvents = events.filter(
    (e) => e.authorUid !== currentUserUid && e.timestampMs > sinceMs
  );
  const partnerCheckins = mamaCheckins.filter(
    (c) => c.authorUid !== currentUserUid && !c.isPrivate && c.timestampMs > sinceMs
  );
  const partnerFeedTimer =
    activeFeedingTimer &&
    activeFeedingTimer.startedByUid !== currentUserUid &&
    activeFeedingTimer.startedAtMs > sinceMs
      ? activeFeedingTimer
      : null;
  const partnerSleepTimer =
    activeSleepTimer &&
    activeSleepTimer.startedByUid !== currentUserUid &&
    activeSleepTimer.startedAtMs > sinceMs
      ? activeSleepTimer
      : null;

  if (
    partnerEvents.length === 0 &&
    partnerCheckins.length === 0 &&
    !partnerFeedTimer &&
    !partnerSleepTimer
  ) {
    return null;
  }

  const firstRole =
    partnerEvents[0]?.authorRole ??
    partnerCheckins[0]?.authorRole ??
    partnerFeedTimer?.startedByRole ??
    partnerSleepTimer?.startedByRole;
  const partnerLabel = firstRole === 'mama' ? 'Mamá' : firstRole === 'papa' ? 'Papá' : 'tu pareja';

  const lines: { icon: string; text: string }[] = [];

  // 1. Feeds: always indicate the real latest feed (regardless of who logged it) + next breast side
  const partnerFeeds = partnerEvents
    .filter((e) => e.type === 'feeding' || e.type === 'bottle')
    .sort((a, b) => b.timestampMs - a.timestampMs);
  const allFeeds = events
    .filter((e) => e.type === 'feeding' || e.type === 'bottle')
    .sort((a, b) => b.timestampMs - a.timestampMs);

  const realLatestFeed = allFeeds[0] ?? null;
  const latestEndedSide =
    realLatestFeed?.type === 'feeding' &&
    (realLatestFeed.details.endedSide === 'izquierdo' || realLatestFeed.details.endedSide === 'derecho')
      ? (realLatestFeed.details.endedSide as 'izquierdo' | 'derecho')
      : lastBreastUsed;
  const nextBreastLabel = latestEndedSide === 'izquierdo' ? 'DER' : 'IZQ';
  const showNextBreast = feedingType !== 'formula';

  if (partnerFeedTimer) {
    const side = partnerFeedTimer.currentSide === 'izquierdo' ? 'IZQ' : 'DER';
    const nextAfterTimer = partnerFeedTimer.currentSide === 'izquierdo' ? 'DER' : 'IZQ';
    const mins = Math.max(1, Math.floor((nowMs - partnerFeedTimer.startedAtMs) / 60000));
    lines.push({
      icon: '🤱',
      text: `Al pecho ahora (${side}, ${mins} min)${partnerFeeds.length ? ` · +${partnerFeeds.length} antes` : ''}${showNextBreast ? ` · luego toca pecho ${nextAfterTimer}` : ''}`,
    });
  } else if (realLatestFeed) {
    const ago = formatTimeAgo(realLatestFeed.timestampMs, nowMs);
    const partnerPrefix =
      partnerFeeds.length > 0
        ? `${partnerFeeds.length === 1 ? '1 toma' : `${partnerFeeds.length} tomas`} · última `
        : 'Última toma: ';
    if (realLatestFeed.type === 'feeding') {
      const side = realLatestFeed.details.endedSide === 'izquierdo' ? 'IZQ' : 'DER';
      lines.push({
        icon: '🤱',
        text: `${partnerPrefix}pecho ${side} ${ago}${showNextBreast ? ` · toca pecho ${nextBreastLabel}` : ''}`,
      });
    } else {
      const ml = realLatestFeed.details.amountMl ? `${realLatestFeed.details.amountMl} ml` : '';
      lines.push({
        icon: '🍼',
        text: `${partnerPrefix}biberón ${ml} ${ago}${showNextBreast ? ` · toca pecho ${nextBreastLabel}` : ''}`.replace(/\s+/g, ' ').trim(),
      });
    }
  } else if (showNextBreast) {
    lines.push({
      icon: '🤱',
      text: `Sin tomas aún · toca pecho ${nextBreastLabel}`,
    });
  }

  // 2. Diapers
  const diapers = partnerEvents.filter((e) => e.type === 'diaper');
  if (diapers.length > 0) {
    let pisCount = 0;
    let cacaCount = 0;
    for (const d of diapers) {
      if (d.details.kind === 'pis') pisCount += 1;
      else if (d.details.kind === 'caca') cacaCount += 1;
      else if (d.details.kind === 'ambos') {
        pisCount += 1;
        cacaCount += 1;
      }
    }
    const detailParts: string[] = [];
    if (pisCount > 0) detailParts.push(diapers.length === 1 && cacaCount === 0 ? 'pis' : `${pisCount} pis`);
    if (cacaCount > 0) detailParts.push(diapers.length === 1 && pisCount === 0 ? 'caca' : `${cacaCount} caca`);
    lines.push({
      icon: '🧷',
      text: `${diapers.length} ${diapers.length === 1 ? 'pañal' : 'pañales'} (${detailParts.join(', ')})`,
    });
  }

  // 3. Sleep
  const sleeps = partnerEvents.filter((e) => e.type === 'sleep');
  if (partnerSleepTimer) {
    const awakeFor = formatDurationCompact(Math.max(0, Math.floor((nowMs - partnerSleepTimer.startedAtMs) / 1000)));
    lines.push({
      icon: '😴',
      text: `Duerme desde hace ${awakeFor}`,
    });
  } else if (sleeps.length > 0) {
    const totalSecs = sleeps.reduce(
      (acc, s) => acc + Math.max(0, Math.floor(((s.endTimestampMs ?? s.timestampMs) - s.timestampMs) / 1000)),
      0
    );
    lines.push({
      icon: '😴',
      text: `${formatDurationCompact(totalSecs)} de sueño (${sleeps.length} ${sleeps.length === 1 ? 'siesta' : 'siestas'})`,
    });
  }

  // 4. Meds / Temperature / Weight / Bath / Mama check-in (only up to 4 lines total)
  if (lines.length < 4) {
    const med = partnerEvents.find((e) => e.type === 'medication_log');
    if (med) {
      lines.push({
        icon: '💊',
        text: `${med.details.title ?? 'Medicación'} ${formatTimeAgo(med.timestampMs, nowMs)}`,
      });
    }
  }
  if (lines.length < 4) {
    const temp = partnerEvents.find((e) => e.type === 'temperature');
    if (temp) {
      lines.push({
        icon: '🌡️',
        text: `Temperatura ${temp.details.tempC} °C (${formatHHMM(temp.timestampMs)})`,
      });
    }
  }
  if (lines.length < 4 && partnerCheckins.length > 0) {
    lines.push({
      icon: '💚',
      text: 'Check-in diario de Mamá completado',
    });
  }

  // First relevant alert during handoff window
  let alertBanner: HandoffSummary['alertBanner'] | undefined;
  const unresolvedAlert = alerts.find((a) => !a.resolved && a.createdByUid !== currentUserUid);
  if (unresolvedAlert) {
    alertBanner = {
      severity: unresolvedAlert.severity,
      title: unresolvedAlert.title,
      message: unresolvedAlert.message,
    };
  } else {
    for (const ev of partnerEvents) {
      if (ev.type === 'temperature' && Number(ev.details.tempC ?? 0) >= 38 && dayOfLife < 90) {
        alertBanner = {
          severity: 'red',
          title: `Fiebre de ${ev.details.tempC} °C`,
          message: 'Temperatura ≥ 38 °C en menor de 3 meses. Requiere valoración urgente.',
        };
        break;
      }
      if (ev.type === 'diaper' && ev.details.poopColor === 'palido') {
        alertBanner = {
          severity: 'red',
          title: 'Heces pálidas registradas',
          message: 'Consulta con tu pediatra lo antes posible.',
        };
        break;
      }
      if (ev.type === 'diaper' && ev.details.poopColor === 'sangre') {
        alertBanner = {
          severity: 'amber',
          title: 'Sangre en el pañal',
          message: 'Conviene comentarlo con tu pediatra.',
        };
        break;
      }
      if (ev.type === 'umbilical' && ev.details.infectionSigns) {
        alertBanner = {
          severity: 'red',
          title: 'Signo de alerta en cordón',
          message: 'Se marcó enrojecimiento o supuración.',
        };
        break;
      }
    }
  }

  const chronologicalItems: HandoffSummary['chronologicalItems'] = [
    ...partnerEvents.map((ev) => ({
      id: ev.id,
      timestampMs: ev.timestampMs,
      timeHHMM: formatHHMM(ev.timestampMs),
      text: describeCareEventText(ev),
      roleLabel: ev.authorRole === 'mama' ? 'Mamá' : 'Papá',
      notes: ev.notes,
    })),
    ...partnerCheckins.map((mc) => ({
      id: mc.id,
      timestampMs: mc.timestampMs,
      timeHHMM: formatHHMM(mc.timestampMs),
      text: `💚 Check-in de Mamá (ánimo ${mc.mood}/5)`,
      roleLabel: mc.authorRole === 'mama' ? 'Mamá' : 'Papá',
    })),
    ...(partnerFeedTimer
      ? [
          {
            id: partnerFeedTimer.id,
            timestampMs: partnerFeedTimer.startedAtMs,
            timeHHMM: formatHHMM(partnerFeedTimer.startedAtMs),
            text: `🤱 Toma en curso (pecho ${partnerFeedTimer.currentSide})`,
            roleLabel: partnerFeedTimer.startedByRole === 'mama' ? 'Mamá' : 'Papá',
          },
        ]
      : []),
    ...(partnerSleepTimer
      ? [
          {
            id: partnerSleepTimer.id,
            timestampMs: partnerSleepTimer.startedAtMs,
            timeHHMM: formatHHMM(partnerSleepTimer.startedAtMs),
            text: '😴 Se quedó dormido (en curso)',
            roleLabel: partnerSleepTimer.startedByRole === 'mama' ? 'Mamá' : 'Papá',
          },
        ]
      : []),
  ].sort((a, b) => a.timestampMs - b.timestampMs);

  return {
    sinceMs,
    sinceHHMM: formatHHMM(sinceMs),
    partnerLabel,
    lines: lines.slice(0, 4),
    alertBanner,
    chronologicalItems,
  };
}

export interface GrowthSpurtStatus {
  windowKey: string;
  recentAvg: number;
  baselineAvg: number;
}

export function computeGrowthSpurtStatus(
  events: CareEvent[],
  dayOfLife: number,
  nowMs = Date.now()
): GrowthSpurtStatus | null {
  if (dayOfLife < 5) return null;

  const countsByKey = new Map<string, number>();
  for (const ev of events) {
    if (ev.type !== 'feeding' && ev.type !== 'bottle') continue;
    const key = getMadridDateKey(ev.timestampMs);
    countsByKey.set(key, (countsByKey.get(key) ?? 0) + 1);
  }

  // Days array from oldest (-10) to today (0)
  const dayKeys: string[] = [];
  for (let offset = 10; offset >= 0; offset--) {
    dayKeys.push(getMadridDateKey(nowMs - offset * 24 * 60 * 60 * 1000));
  }
  const counts = dayKeys.map((k) => countsByKey.get(k) ?? 0);

  const checkWindow = (idxA: number, idxB: number): GrowthSpurtStatus | null => {
    const baselineSlice = counts.slice(Math.max(0, idxA - 7), idxA).filter((n) => n > 0);
    if (baselineSlice.length < 4) return null;
    const baselineAvg = baselineSlice.reduce((s, n) => s + n, 0) / baselineSlice.length;
    if (baselineAvg < 4) return null;

    const threshold = Math.max(Math.ceil(baselineAvg * 1.25), Math.round(baselineAvg) + 2);
    if (counts[idxA] >= threshold && counts[idxB] >= threshold) {
      return {
        windowKey: `${dayKeys[idxA]}_${dayKeys[idxB]}`,
        recentAvg: Number(((counts[idxA] + counts[idxB]) / 2).toFixed(1)),
        baselineAvg: Number(baselineAvg.toFixed(1)),
      };
    }
    return null;
  };

  // Check [yesterday, today] first, then [dayBeforeYesterday, yesterday]
  return checkWindow(9, 10) ?? checkWindow(8, 9);
}

export interface MadridHealthMilestone {
  sourceKey: string;
  category: 'revision' | 'vacuna';
  title: string;
  dateISO: string;
  timeHHMM: string;
  notes: string;
}

export function buildMadridHealthCalendar(birthDateTime: string): MadridHealthMilestone[] {
  const birthMs = new Date(birthDateTime).getTime();
  const baseMs = Number.isNaN(birthMs) ? Date.now() : birthMs;
  const addDays = (days: number) => getMadridDateKey(baseMs + days * 24 * 60 * 60 * 1000);
  const madridVaxNote =
    'Consulta en tu centro de salud qué vacunas corresponden según el calendario vigente de la Comunidad de Madrid.';

  return [
    {
      sourceKey: 'madrid_vrs',
      category: 'vacuna',
      title: 'Inmunización frente al VRS',
      dateISO: addDays(0),
      timeHHMM: '10:00',
      notes:
        'Inmunización frente al VRS: normalmente se administra al nacer, en el hospital (temporada octubre-marzo). Confírmalo antes del alta.',
    },
    {
      sourceKey: 'madrid_rn_48h',
      category: 'revision',
      title: 'Revisión recién nacido (48-72 h tras alta)',
      dateISO: addDays(5),
      timeHHMM: '10:00',
      notes: 'Pediatra / enfermería: peso, lactancia, prueba del talón y cribado neonatal.',
    },
    {
      sourceKey: 'madrid_1m',
      category: 'revision',
      title: 'Revisión del 1.er mes (Niño Sano)',
      dateISO: addDays(30),
      timeHHMM: '10:00',
      notes: 'Enfermería de pediatría: crecimiento, tomas y desarrollo.',
    },
    {
      sourceKey: 'madrid_2m',
      category: 'vacuna',
      title: 'Revisión y vacunas de los 2 meses',
      dateISO: addDays(60),
      timeHHMM: '10:00',
      notes: madridVaxNote,
    },
    {
      sourceKey: 'madrid_4m',
      category: 'vacuna',
      title: 'Revisión y vacunas de los 4 meses',
      dateISO: addDays(120),
      timeHHMM: '10:00',
      notes: madridVaxNote,
    },
    {
      sourceKey: 'madrid_6m',
      category: 'revision',
      title: 'Revisión de los 6 meses (Niño Sano)',
      dateISO: addDays(180),
      timeHHMM: '10:00',
      notes: `Pediatra y enfermería: desarrollo e inicio de alimentación complementaria. ${madridVaxNote}`,
    },
    {
      sourceKey: 'madrid_11m',
      category: 'vacuna',
      title: 'Revisión y vacunas de los 11 meses',
      dateISO: addDays(335),
      timeHHMM: '10:00',
      notes: madridVaxNote,
    },
    {
      sourceKey: 'madrid_12m',
      category: 'vacuna',
      title: 'Revisión y vacunas de los 12 meses',
      dateISO: addDays(365),
      timeHHMM: '10:00',
      notes: madridVaxNote,
    },
  ];
}

export interface PediatricVisitReportData {
  sinceMs: number;
  sinceLabel: string;
  daysSpan: number;
  latestWeightGrams: number;
  latestHeightCm: number | null;
  avgFeedsPerDay: number;
  totalFeeds: number;
  avgWetPerDay: number;
  avgPoopPerDay: number;
  avgSleepHoursPerDay: number;
  temperatures: { count: number; minC: number | null; maxC: number | null; latestC: number | null };
  activeMeds: { title: string; dosage?: string; lastDoseText: string }[];
  alertsInPeriod: string[];
  pendingQuestions: PediatricQuestion[];
}

export function buildPediatricVisitReport(params: {
  family: FamilyDoc;
  events: CareEvent[];
  schedules: ScheduleItem[];
  alerts: FamilyAlert[];
  questions: PediatricQuestion[];
  visits: PediatricVisit[];
  nowMs?: number;
}): PediatricVisitReportData {
  const { family, events, schedules, alerts, questions, visits, nowMs = Date.now() } = params;
  const birthMs = new Date(family.birthDateTime).getTime();
  const validBirthMs = Number.isNaN(birthMs) ? nowMs - 7 * 24 * 60 * 60 * 1000 : birthMs;

  const sortedVisits = [...visits].sort((a, b) => b.visitAtMs - a.visitAtMs);
  const lastVisit = sortedVisits[0];
  const sinceMs = lastVisit ? lastVisit.visitAtMs : validBirthMs;
  const daysSpan = Math.max(1, Math.ceil((nowMs - sinceMs) / (24 * 60 * 60 * 1000)));

  const periodEvents = events.filter((e) => e.timestampMs >= sinceMs && e.timestampMs <= nowMs + 60_000);

  const weights = events
    .filter((e) => e.type === 'weight' && Number(e.details.weightGrams ?? 0) > 0)
    .sort((a, b) => b.timestampMs - a.timestampMs);
  const latestWeightGrams = weights[0]
    ? Number(weights[0].details.weightGrams)
    : lastVisit?.weightGrams ?? family.birthWeightGrams;
  const latestHeightCm = sortedVisits.find((v) => typeof v.heightCm === 'number')?.heightCm ?? null;

  const feeds = periodEvents.filter((e) => e.type === 'feeding' || e.type === 'bottle');
  const diapers = periodEvents.filter((e) => e.type === 'diaper');
  let wetCount = 0;
  let poopCount = 0;
  for (const d of diapers) {
    if (d.details.kind === 'pis' || d.details.kind === 'ambos') wetCount += 1;
    if (d.details.kind === 'caca' || d.details.kind === 'ambos') poopCount += 1;
  }

  const sleepSecs = periodEvents
    .filter((e) => e.type === 'sleep')
    .reduce(
      (acc, s) =>
        acc + Math.max(0, Math.floor(((s.endTimestampMs ?? s.timestampMs) - s.timestampMs) / 1000)),
      0
    );

  const temps = periodEvents
    .filter((e) => e.type === 'temperature' && Number.isFinite(Number(e.details.tempC)))
    .sort((a, b) => b.timestampMs - a.timestampMs);
  const tempVals = temps.map((t) => Number(t.details.tempC));

  const activeMeds = schedules
    .filter((s) => s.target === 'bebe' && s.kind !== 'cita' && s.enabled)
    .map((s) => {
      const dose = getMedicationLastDose(events, s.id, s.title, s);
      return {
        title: s.title,
        dosage: s.dosage,
        lastDoseText: formatMedicationLastDoseText(s.title, dose, nowMs),
      };
    });

  const getCreatedAtMs = (raw: unknown): number | null => {
    if (!raw) return null;
    if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
    if (typeof raw === 'string') {
      const parsed = Date.parse(raw);
      return Number.isNaN(parsed) ? null : parsed;
    }
    if (typeof raw === 'object') {
      const obj = raw as { toMillis?: () => number; seconds?: number };
      if (typeof obj.toMillis === 'function') return obj.toMillis();
      if (typeof obj.seconds === 'number') return obj.seconds * 1000;
    }
    return null;
  };

  const alertsInPeriod: string[] = [];
  for (const al of alerts) {
    const alMs = getCreatedAtMs(al.createdAt);
    if (alMs === null || alMs < sinceMs || alMs > nowMs + 60_000) continue;
    alertsInPeriod.push(`${al.severity === 'red' ? 'ALERTA' : 'Aviso'}: ${al.title}`);
  }
  for (const ev of periodEvents) {
    if (ev.type === 'temperature' && Number(ev.details.tempC ?? 0) >= 37.8) {
      alertsInPeriod.push(`Temperatura ${ev.details.tempC} °C (${formatDateES(ev.timestampMs)})`);
    }
    if (ev.type === 'temperature' && Number(ev.details.tempC ?? 0) > 0 && Number(ev.details.tempC ?? 0) < 36) {
      alertsInPeriod.push(`Temperatura baja ${ev.details.tempC} °C (${formatDateES(ev.timestampMs)})`);
    }
    if (ev.type === 'diaper' && (ev.details.poopColor === 'palido' || ev.details.poopColor === 'sangre')) {
      alertsInPeriod.push(`Heces ${ev.details.poopColor} (${formatDateES(ev.timestampMs)})`);
    }
  }

  const pendingQuestions = questions.filter((q) => !q.answered);

  return {
    sinceMs,
    sinceLabel: lastVisit
      ? `Desde última revisión (${formatDateES(lastVisit.visitAtMs)})`
      : `Desde el nacimiento (${formatDateES(validBirthMs)})`,
    daysSpan,
    latestWeightGrams,
    latestHeightCm,
    avgFeedsPerDay: Number((feeds.length / daysSpan).toFixed(1)),
    totalFeeds: feeds.length,
    avgWetPerDay: Number((wetCount / daysSpan).toFixed(1)),
    avgPoopPerDay: Number((poopCount / daysSpan).toFixed(1)),
    avgSleepHoursPerDay: Number((sleepSecs / 3600 / daysSpan).toFixed(1)),
    temperatures: {
      count: tempVals.length,
      minC: tempVals.length ? Math.min(...tempVals) : null,
      maxC: tempVals.length ? Math.max(...tempVals) : null,
      latestC: tempVals.length ? tempVals[0] : null,
    },
    activeMeds,
    alertsInPeriod: Array.from(new Set(alertsInPeriod)).slice(0, 10),
    pendingQuestions,
  };
}

export function exportPediatricVisitPdf(
  family: FamilyDoc,
  report: PediatricVisitReportData
): void {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const nowMs = Date.now();
  const dayOfLife = getDayOfLife(family.birthDateTime, nowMs);
  let y = 16;

  const ensureSpace = (needed = 12) => {
    if (y + needed > 280) {
      doc.addPage();
      y = 16;
    }
  };

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.setTextColor(46, 77, 56);
  doc.text(`Nido · Preparación visita al pediatra`, 15, y);
  y += 7;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(70, 75, 70);
  doc.text(
    `Bebé: ${family.babyName} · Día ${dayOfLife} de vida · Periodo: ${report.sinceLabel} (${report.daysSpan} d)`,
    15,
    y
  );
  y += 5;
  doc.text(`Generado: ${formatFullDateTimeES(nowMs)}`, 15, y);
  y += 9;

  const sectionTitle = (t: string) => {
    ensureSpace(14);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(31, 41, 34);
    doc.text(t, 15, y);
    y += 6;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(50, 55, 50);
  };

  sectionTitle('1. Peso, talla y medias diarias');
  doc.text(
    `• Peso nacimiento: ${family.birthWeightGrams} g · Último peso: ${report.latestWeightGrams} g${
      report.latestHeightCm ? ` · Talla: ${report.latestHeightCm} cm` : ''
    }`,
    15,
    y
  );
  y += 6;
  doc.text(
    `• Tomas: ${report.avgFeedsPerDay} tomas/día de media (${report.totalFeeds} en total)`,
    15,
    y
  );
  y += 6;
  doc.text(
    `• Pañales: ${report.avgWetPerDay} mojados/día · ${report.avgPoopPerDay} cacas/día`,
    15,
    y
  );
  y += 6;
  doc.text(`• Sueño: ${report.avgSleepHoursPerDay} h/día de media`, 15, y);
  y += 8;

  sectionTitle('2. Temperaturas y medicación');
  if (report.temperatures.count === 0) {
    doc.text('• Temperaturas: sin registros en el periodo.', 15, y);
    y += 6;
  } else {
    doc.text(
      `• Temperaturas (${report.temperatures.count} tomas): mín ${report.temperatures.minC} °C · máx ${report.temperatures.maxC} °C · última ${report.temperatures.latestC} °C`,
      15,
      y
    );
    y += 6;
  }
  if (report.activeMeds.length === 0) {
    doc.text('• Medicación / suplementos activos: ninguno.', 15, y);
    y += 6;
  } else {
    for (const m of report.activeMeds) {
      ensureSpace(8);
      doc.text(
        `• ${m.title}${m.dosage ? ` (${m.dosage})` : ''} — ${m.lastDoseText}`,
        15,
        y,
        { maxWidth: 180 }
      );
      y += 6;
    }
  }
  y += 4;

  if (report.alertsInPeriod.length > 0) {
    sectionTitle('3. Alertas y avisos registrados');
    for (const al of report.alertsInPeriod) {
      ensureSpace(8);
      doc.text(`• ${al}`, 15, y, { maxWidth: 180 });
      y += 6;
    }
    y += 4;
  }

  sectionTitle(
    `${report.alertsInPeriod.length > 0 ? '4' : '3'}. Preguntas para el pediatra`
  );
  if (report.pendingQuestions.length === 0) {
    doc.text('Sin preguntas pendientes anotadas.', 15, y);
    y += 6;
  } else {
    report.pendingQuestions.forEach((q, idx) => {
      ensureSpace(10);
      const lines = doc.splitTextToSize(`${idx + 1}. ${q.text}`, 180) as string[];
      doc.text(lines, 15, y);
      y += lines.length * 5.5 + 1.5;
    });
  }

  y += 8;
  ensureSpace(12);
  doc.setFontSize(8.5);
  doc.setTextColor(110, 115, 110);
  doc.text(
    'Nido es una herramienta de apoyo orientativa y no sustituye la valoración clínica profesional.',
    15,
    y,
    { maxWidth: 180 }
  );

  doc.save(`Nido_${family.babyName.replace(/\s+/g, '_')}_visita_pediatra.pdf`);
}

