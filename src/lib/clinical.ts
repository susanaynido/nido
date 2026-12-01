import { jsPDF } from 'jspdf';
import type {
  ActiveSleepTimer,
  CareEvent,
  DeliveryType,
  FamilyDoc,
  FeedingTag,
  FeedingType,
  MamaCheckin,
  PoopColorId,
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

  // Check pale stool / blood / late meconium / urates
  const latestDiapers = events
    .filter((e) => e.type === 'diaper')
    .sort((a, b) => b.timestampMs - a.timestampMs)
    .slice(0, 10);

  for (const d of latestDiapers) {
    const color = d.details.poopColor as PoopColorId | undefined;
    if (color === 'palido' && d.timestampMs >= cutoff24h) {
      clinicalNotices.push({
        id: `pale-${d.id}`,
        severity: 'red',
        title: 'Heces muy pálidas, blancas o grises',
        message: 'Consulta con tu pediatra lo antes posible para valoración.',
      });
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
  if (clinicalNotices.some((n) => n.severity === 'red' && n.id.startsWith('pale'))) {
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

  // Sleep status
  const sleepHours = sleepTotalSeconds / 3600;
  let sleepStatus: TrafficLevel = 'green';
  let sleepStatusLabel = 'Dentro de lo habitual';
  if (dayOfLife >= 2 && sleepHours < 11) {
    sleepStatus = 'amber';
    sleepStatusLabel = 'Sueño algo bajo hoy';
  }

  // Latest temperature >= 38°C in baby < 90 days
  const latestTemp = events
    .filter((e) => e.type === 'temperature' && e.timestampMs >= cutoff24h)
    .sort((a, b) => b.timestampMs - a.timestampMs)[0];
  if (latestTemp && Number(latestTemp.details.tempC ?? 0) >= 38 && dayOfLife < 90) {
    clinicalNotices.unshift({
      id: `fever-${latestTemp.id}`,
      severity: 'red',
      title: `Fiebre de ${latestTemp.details.tempC} °C en menor de 3 meses`,
      message: 'Acude a urgencias de inmediato. En bebés menores de 3 meses la fiebre ≥ 38 °C requiere valoración urgente.',
      emergency112: true,
    });
  }

  // Umbilical > 21 days or infection signs
  const cordFallen = events.some((e) => e.type === 'umbilical' && e.details.fallen === true);
  const cordInfection = events.some(
    (e) => e.type === 'umbilical' && e.timestampMs >= nowMs - 72 * 3600 * 1000 && Boolean(e.details.infectionSigns)
  );
  if (cordInfection) {
    clinicalNotices.push({
      id: 'cord-infection',
      severity: 'red',
      title: 'Signos en el cordón umbilical',
      message: 'Se marcó enrojecimiento, mal olor o supuración. Consulta con tu pediatra o matrona.',
    });
  } else if (!cordFallen && dayOfLife > 21) {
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
