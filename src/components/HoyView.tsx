import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeftRight,
  Baby,
  Bath,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Droplets,
  MessageCircleQuestion,
  Moon,
  Phone,
  Pill,
  Plus,
  ShieldAlert,
  Square,
  Sun,
  Thermometer,
  Scale,
  X,
} from 'lucide-react';
import { useNido } from '@/src/contexts/NidoContext';
import { useHistoryBack } from '@/src/hooks/useHistoryBack';
import {
  describeCareEventText,
  formatDurationCompact,
  formatHHMM,
  formatTimeAgo,
  formatTimerClock,
  getMedicationLastDose,
  getSuggestedFeedingText,
  type MedicationLastDoseInfo,
  SLEEP_CUES,
  SLEEP_WINDOWS_TABLE,
  toDatetimeLocalValue,
} from '@/src/lib/clinical';
import {
  POOP_COLORS,
  type BreastSide,
  type PoopColorId,
  type ScheduleItem,
} from '@/src/types/nido';

type ActiveSheet =
  | null
  | 'feeding'
  | 'past_feeding'
  | 'diaper'
  | 'sleep'
  | 'past_sleep'
  | 'more'
  | 'bottle'
  | 'pumping'
  | 'temp'
  | 'weight'
  | 'cord'
  | 'note'
  | 'pediatric_question'
  | 'med_dose'
  | 'diaper_ref';

export const HoyView: React.FC<{ onGoToTab: (t: 'salud' | 'mama') => void }> = ({
  onGoToTab,
}) => {
  const {
    family,
    summary24h,
    sleepWindow,
    handoffSummary,
    acknowledgeHandoff,
    growthSpurt,
    dismissGrowthSpurt,
    dayOfLife,
    nowMs,
    alerts,
    resolveAlert,
    activeReminders,
    dismissReminder,
    startFeedingTimer,
    switchFeedingTimerSide,
    stopFeedingTimer,
    cancelFeedingTimer,
    startSleepTimer,
    stopSleepTimer,
    cancelSleepTimer,
    logQuickEvent,
    logMedicationDose,
    addMilkStash,
    addPediatricQuestion,
    schedules,
    setEditingEvent,
    events,
  } = useNido();

  const [sheet, setSheet] = useState<ActiveSheet>(null);
  useHistoryBack(sheet !== null, () => setSheet(null));
  const [selectedPoopColor, setSelectedPoopColor] = useState<PoopColorId>(
    family?.lastPoopColor ?? 'meconio'
  );
  const [poopKindPending, setPoopKindPending] = useState<'caca' | 'ambos' | null>(null);

  // Handoff expand & horizontal swipe to dismiss
  const [handoffExpanded, setHandoffExpanded] = useState(false);
  const handoffTouchRef = useRef<{ x: number; y: number } | null>(null);

  // Double-dose guard confirmation state
  const [pendingEarlyMed, setPendingEarlyMed] = useState<{
    med: ScheduleItem;
    lastDose: MedicationLastDoseInfo;
  } | null>(null);
  useHistoryBack(pendingEarlyMed !== null, () => setPendingEarlyMed(null));

  // Past feeding state
  const [pastFeedSide, setPastFeedSide] = useState<BreastSide>('izquierdo');
  const [pastFeedWhen, setPastFeedWhen] = useState(() => toDatetimeLocalValue(Date.now()));

  // Past sleep state
  const [pastSleepStart, setPastSleepStart] = useState(() =>
    toDatetimeLocalValue(Date.now() - 60 * 60 * 1000)
  );
  const [pastSleepEnd, setPastSleepEnd] = useState(() => toDatetimeLocalValue(Date.now()));

  // Bottle / Pumping / Temp / Weight / Cord / Note / Pediatric Question
  const [bottleKind, setBottleKind] = useState<'extraida' | 'formula'>('extraida');
  const [bottleMl, setBottleMl] = useState('60');
  const [pumpSide, setPumpSide] = useState<'ambos' | 'izquierdo' | 'derecho'>('ambos');
  const [pumpMl, setPumpMl] = useState('80');
  const [pumpStorage, setPumpStorage] = useState<'nevera' | 'congelador'>('nevera');
  const [tempInput, setTempInput] = useState('36.7');
  const [weightInput, setWeightInput] = useState(
    family ? String(family.birthWeightGrams) : '3200'
  );
  const [cordInfection, setCordInfection] = useState(false);
  const [noteText, setNoteText] = useState('');
  const [questionText, setQuestionText] = useState('');

  if (!family || !summary24h) return null;

  const { text: statusLine, suggestedSide } = getSuggestedFeedingText(
    family,
    summary24h.lastFeedMs,
    nowMs
  );

  const activeFeed = family.activeFeedingTimer;
  const activeSleep = family.activeSleepTimer;

  const feedElapsedLeft = activeFeed
    ? Math.floor(
        (activeFeed.leftAccumMs +
          (activeFeed.currentSide === 'izquierdo'
            ? Math.max(0, nowMs - activeFeed.sideStartedAtMs)
            : 0)) /
          1000
      )
    : 0;
  const feedElapsedRight = activeFeed
    ? Math.floor(
        (activeFeed.rightAccumMs +
          (activeFeed.currentSide === 'derecho'
            ? Math.max(0, nowMs - activeFeed.sideStartedAtMs)
            : 0)) /
          1000
      )
    : 0;
  const feedTotalElapsed = feedElapsedLeft + feedElapsedRight;
  const sleepElapsed = activeSleep
    ? Math.floor(Math.max(0, nowMs - activeSleep.startedAtMs) / 1000)
    : 0;

  const unresolvedAlerts = alerts.filter((a) => !a.resolved);
  const hasFeverEmergency = summary24h.clinicalNotices.some((n) => n.emergency112);

  const handleTapPecho = async () => {
    if (!activeFeed) {
      await startFeedingTimer(suggestedSide);
    }
    setSheet('feeding');
  };

  const handleTapPanal = () => {
    setSelectedPoopColor(family.lastPoopColor ?? 'meconio');
    setPoopKindPending(null);
    setSheet('diaper');
  };

  const handleQuickWetDiaper = async () => {
    setSheet(null);
    await logQuickEvent('diaper', { kind: 'pis' }, { toastLabel: 'Pis guardado' });
  };

  const handleConfirmPoopDiaper = async (color: PoopColorId) => {
    const kind = poopKindPending ?? 'caca';
    setSheet(null);
    setPoopKindPending(null);
    await logQuickEvent(
      'diaper',
      { kind, poopColor: color },
      {
        toastLabel: kind === 'ambos' ? 'Pis y caca guardados' : 'Caca guardada',
        lastPoopColor: color,
      }
    );
  };

  const handleTapSueno = async () => {
    if (activeSleep) {
      await stopSleepTimer();
    } else {
      setSheet('sleep');
    }
  };

  const trafficBadge = (level: 'green' | 'amber' | 'red', label: string) => {
    if (level === 'red') {
      return (
        <div className="flex items-center gap-1.5 text-xs font-semibold text-red-700 dark:text-red-300">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{label}</span>
        </div>
      );
    }
    if (level === 'amber') {
      return (
        <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-300">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          <span>{label}</span>
        </div>
      );
    }
    return (
      <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--nido-sage-strong)]">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
        <span>{label}</span>
      </div>
    );
  };

  // Active medications (only shown as a discreet 1-line strip on Hoy if at least one medication is active)
  const activeMedications = schedules.filter((s) => s.kind === 'medicacion' && s.enabled);
  const primaryActiveMed =
    activeMedications.find((s) => s.target === 'bebe') ?? activeMedications[0] ?? null;
  const primaryMedLastDose = primaryActiveMed
    ? getMedicationLastDose(events, primaryActiveMed.id, primaryActiveMed.title, primaryActiveMed)
    : null;
  const activeMedsAndSupps = schedules.filter(
    (s) => (s.kind === 'medicacion' || s.kind === 'suplemento') && s.enabled
  );

  const handleAttemptMedicationDose = async (med: ScheduleItem) => {
    const lastDose = getMedicationLastDose(events, med.id, med.title, med);
    if (
      med.intervalHours &&
      med.intervalHours > 0 &&
      lastDose &&
      nowMs - lastDose.timestampMs < med.intervalHours * 3600_000
    ) {
      setPendingEarlyMed({ med, lastDose });
      return;
    }
    await logMedicationDose(med);
  };

  return (
    <div className="space-y-4 pb-6">
      {/* AUTOMATIC MODO RELEVO HANDOFF CARD */}
      {handoffSummary && (
        <div
          onTouchStart={(e) => {
            const touch = e.touches[0];
            if (touch) handoffTouchRef.current = { x: touch.clientX, y: touch.clientY };
          }}
          onTouchEnd={(e) => {
            const start = handoffTouchRef.current;
            handoffTouchRef.current = null;
            const touch = e.changedTouches[0];
            if (!start || !touch) return;
            const dx = touch.clientX - start.x;
            const dy = touch.clientY - start.y;
            if (Math.abs(dx) > 65 && Math.abs(dx) > Math.abs(dy) * 1.2) {
              void acknowledgeHandoff();
            }
          }}
          className="rounded-3xl bg-[var(--nido-surface)] border border-[var(--nido-sage)]/40 p-4 space-y-2.5 shadow-xs"
        >
          <div className="flex items-start justify-between gap-2">
            <button
              type="button"
              onClick={() => setHandoffExpanded((prev) => !prev)}
              className="flex-1 text-left space-y-1.5 min-w-0"
            >
              <div className="flex items-center gap-1.5 text-sm font-semibold text-[var(--nido-sage-strong)]">
                <span>🌙 Mientras no estabas (desde las {handoffSummary.sinceHHMM})</span>
                {handoffSummary.chronologicalItems.length > 0 &&
                  (handoffExpanded ? (
                    <ChevronUp className="w-4 h-4 shrink-0" />
                  ) : (
                    <ChevronDown className="w-4 h-4 shrink-0" />
                  ))}
              </div>
              <div className="space-y-1">
                {handoffSummary.lines.map((line, idx) => (
                  <p key={idx} className="text-xs text-[var(--nido-text)] leading-snug">
                    <span className="mr-1.5" aria-hidden="true">
                      {line.icon}
                    </span>
                    <span>{line.text}</span>
                  </p>
                ))}
              </div>
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                void acknowledgeHandoff();
              }}
              className="min-h-[40px] px-3 rounded-xl bg-[var(--nido-sage-soft)] text-[var(--nido-sage-strong)] text-xs font-semibold flex items-center gap-1 shrink-0 active:scale-[0.97]"
            >
              <Check className="w-3.5 h-3.5" />
              <span>Entendido</span>
            </button>
          </div>

          {handoffSummary.alertBanner && (
            <div
              className={`rounded-2xl px-3 py-2 text-xs font-semibold flex items-start gap-2 ${
                handoffSummary.alertBanner.severity === 'red'
                  ? 'bg-red-500/12 border border-red-500/40 text-red-800 dark:text-red-200'
                  : 'bg-amber-500/12 border border-amber-500/40 text-amber-900 dark:text-amber-200'
              }`}
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                {handoffSummary.alertBanner.title}: {handoffSummary.alertBanner.message}
              </span>
            </div>
          )}

          {handoffExpanded && handoffSummary.chronologicalItems.length > 0 && (
            <div className="pt-2 border-t border-[var(--nido-border)] space-y-1.5">
              {handoffSummary.chronologicalItems.map((item) => (
                <div key={item.id} className="flex items-start justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <span className="font-semibold tabular-nums text-[var(--nido-text-muted)] mr-1.5">
                      {item.timeHHMM}
                    </span>
                    <span>{item.text}</span>
                    {item.notes && (
                      <span className="text-[var(--nido-text-muted)]"> · {item.notes}</span>
                    )}
                  </div>
                  <span className="text-[11px] text-[var(--nido-text-muted)] shrink-0">
                    {item.roleLabel}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Shared Family Critical Alerts & Emergency Banners */}
      {(unresolvedAlerts.length > 0 || summary24h.clinicalNotices.length > 0) && (
        <div className="space-y-2.5">
          {unresolvedAlerts.map((a) => (
            <div
              key={a.id}
              className={`rounded-2xl p-4 border space-y-2 ${
                a.severity === 'red'
                  ? 'bg-red-500/12 border-red-500/40 text-red-900 dark:text-red-100'
                  : 'bg-amber-500/12 border-amber-500/40 text-amber-950 dark:text-amber-100'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2.5">
                  <ShieldAlert
                    className={`w-5 h-5 shrink-0 mt-0.5 ${
                      a.severity === 'red'
                        ? 'text-red-600 dark:text-red-400'
                        : 'text-amber-600 dark:text-amber-400'
                    }`}
                  />
                  <div>
                    <p className="font-semibold text-sm">{a.title}</p>
                    <p className="text-xs opacity-90 mt-0.5 leading-relaxed">{a.message}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => resolveAlert(a.id)}
                  className="min-h-[40px] px-3 rounded-xl bg-black/10 dark:bg-white/10 text-xs font-semibold shrink-0 active:scale-[0.97]"
                >
                  {a.severity === 'red' ? 'Ya lo hemos consultado' : 'Entendido'}
                </button>
              </div>
              {a.severity === 'red' && (
                <a
                  href="tel:112"
                  className="min-h-[46px] w-full rounded-xl bg-red-600 text-white font-semibold text-sm flex items-center justify-center gap-2"
                >
                  <Phone className="w-4 h-4" />
                  Llamar al 112 (Urgencias)
                </a>
              )}
            </div>
          ))}

          {summary24h.clinicalNotices.map((n) => (
            <div
              key={n.id}
              className={`rounded-2xl p-4 border space-y-2 ${
                n.severity === 'red'
                  ? 'bg-red-500/12 border-red-500/40 text-red-900 dark:text-red-100'
                  : 'bg-amber-500/10 border-amber-500/35 text-amber-950 dark:text-amber-100'
              }`}
            >
              <div className="flex items-start gap-2.5">
                <AlertTriangle
                  className={`w-5 h-5 shrink-0 mt-0.5 ${
                    n.severity === 'red'
                      ? 'text-red-600 dark:text-red-400'
                      : 'text-amber-600 dark:text-amber-400'
                  }`}
                />
                <div className="flex-1">
                  <p className="font-semibold text-sm">{n.title}</p>
                  <p className="text-xs opacity-90 mt-0.5 leading-relaxed">{n.message}</p>
                </div>
              </div>
              {(n.emergency112 || hasFeverEmergency) && n.severity === 'red' && (
                <a
                  href="tel:112"
                  className="min-h-[46px] w-full rounded-xl bg-red-600 text-white font-semibold text-sm flex items-center justify-center gap-2"
                >
                  <Phone className="w-4 h-4" />
                  Llamar al 112 (Urgencias)
                </a>
              )}
            </div>
          ))}
        </div>
      )}

      {/* In-App Promoted Reminders (Fallback when push not available) */}
      {activeReminders.length > 0 && (
        <div className="space-y-2">
          {activeReminders.slice(0, 2).map((rem) => {
            const isSleepWin = rem.kind === 'sueno';
            return (
              <div
                key={rem.id}
                className={`rounded-2xl p-3.5 flex items-center justify-between gap-3 border ${
                  isSleepWin
                    ? 'bg-amber-500/10 border-amber-500/35'
                    : 'bg-[var(--nido-sage-soft)] border-[var(--nido-sage)]/30'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    if (rem.kind === 'mama') onGoToTab('mama');
                    else if (rem.kind === 'medicacion' || rem.kind === 'cita') onGoToTab('salud');
                    else if (rem.kind === 'sueno') setSheet('sleep');
                    else if (rem.kind === 'toma') void handleTapPecho();
                    else handleTapPanal();
                  }}
                  className="text-left flex-1"
                >
                  <p
                    className={`text-sm font-semibold ${
                      isSleepWin
                        ? 'text-amber-800 dark:text-amber-200'
                        : 'text-[var(--nido-sage-strong)]'
                    }`}
                  >
                    {rem.title}
                  </p>
                  <p className="text-xs text-[var(--nido-text-muted)] mt-0.5">{rem.body}</p>
                </button>
                <button
                  type="button"
                  onClick={() => dismissReminder(rem.id)}
                  aria-label="Descartar aviso"
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-[var(--nido-text-muted)]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Live Shared Timer Banner (Feeding or Sleep) */}
      {activeFeed && (
        <button
          type="button"
          onClick={() => setSheet('feeding')}
          className="w-full text-left rounded-3xl bg-[var(--nido-sage)] text-white p-4 flex items-center justify-between gap-3 shadow-sm"
        >
          <div className="space-y-0.5">
            <p className="text-xs opacity-90">
              Toma en curso ({activeFeed.startedByRole === 'mama' ? 'Mamá' : 'Papá'}) · Pecho{' '}
              <span className="uppercase font-bold">{activeFeed.currentSide}</span>
            </p>
            <p className="text-2xl font-bold tabular-nums">{formatTimerClock(feedTotalElapsed)}</p>
          </div>
          <span className="px-3.5 py-2 rounded-xl bg-white/20 text-xs font-semibold">
            Abrir / Parar
          </span>
        </button>
      )}

      {activeSleep && (
        <div className="rounded-3xl bg-[var(--nido-surface)] border border-[var(--nido-sage)] p-4 flex items-center justify-between gap-3">
          <div className="space-y-0.5">
            <p className="text-xs text-[var(--nido-text-muted)]">
              Durmiendo desde las {formatHHMM(activeSleep.startedAtMs)} (
              {activeSleep.startedByRole === 'mama' ? 'Mamá' : 'Papá'})
            </p>
            <p className="text-2xl font-bold tabular-nums text-[var(--nido-sage-strong)]">
              {formatTimerClock(sleepElapsed)}
            </p>
          </div>
          <button
            type="button"
            onClick={stopSleepTimer}
            className="min-h-[48px] px-4 rounded-2xl bg-[var(--nido-sage)] text-white font-semibold text-sm flex items-center gap-2 active:scale-[0.98]"
          >
            <Sun className="w-4 h-4" />
            Se ha despertado
          </button>
        </div>
      )}

      {/* Prominent Single-Line Status + Discreet Awake Window + Active Medication Line */}
      {(!activeFeed || (!activeSleep && sleepWindow?.isAwake) || primaryActiveMed !== null) && (
        <div className="rounded-2xl bg-[var(--nido-surface)] border border-[var(--nido-border)] px-4 py-3.5 space-y-1.5">
          {!activeFeed && <p className="text-base font-semibold leading-snug">{statusLine}</p>}
          {!activeSleep && sleepWindow?.isAwake && (
            <button
              type="button"
              onClick={() => setSheet('sleep')}
              className="w-full text-left block"
            >
              <p
                className={`text-xs leading-snug ${
                  sleepWindow.approachingEnd
                    ? 'font-semibold text-amber-700 dark:text-amber-300'
                    : 'text-[var(--nido-text-muted)]'
                }`}
              >
                {sleepWindow.summaryLine}
                {sleepWindow.approachingEnd
                  ? ' · Puede empezar a tener sueño: fíjate en sus señales'
                  : ''}
              </p>
            </button>
          )}
          {primaryActiveMed && (
            <button
              type="button"
              onClick={() => {
                if (activeMedications.length > 1) {
                  setSheet('med_dose');
                } else {
                  void handleAttemptMedicationDose(primaryActiveMed);
                }
              }}
              className="w-full text-left flex items-center justify-between gap-2 pt-0.5 text-xs text-[var(--nido-text-muted)]"
            >
              <span className="truncate">
                💊 <strong className="text-[var(--nido-text)]">{primaryActiveMed.title}</strong>:{' '}
                {primaryMedLastDose
                  ? `${formatTimeAgo(primaryMedLastDose.timestampMs, nowMs)} (${
                      primaryMedLastDose.authorRole === 'mama' ? 'Mamá' : 'Papá'
                    })`
                  : 'sin dosis registrada'}
              </span>
              <span className="font-semibold text-[var(--nido-sage-strong)] shrink-0">
                {activeMedications.length > 1 ? 'Registrar' : '+ Dosis'}
              </span>
            </button>
          )}
        </div>
      )}

      {/* 3 Summary Cards (Last 24h) */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <button
          type="button"
          onClick={() => setSheet('diaper_ref')}
          className="text-left rounded-3xl bg-[var(--nido-surface)] border border-[var(--nido-border)] p-4 space-y-1.5 active:scale-[0.99] transition-transform"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[var(--nido-text-muted)]">
              Pañales · 24 h
            </span>
            <span className="text-xs text-[var(--nido-text-muted)]">Ver guía</span>
          </div>
          <p className="text-xl font-bold tabular-nums">
            {summary24h.wetCount}/{summary24h.diaperRef.minWet} mojados · {summary24h.poopCount}{' '}
            {summary24h.poopCount === 1 ? 'caca' : 'cacas'}
          </p>
          {trafficBadge(summary24h.diaperStatus, summary24h.diaperStatusLabel)}
        </button>

        <div className="rounded-3xl bg-[var(--nido-surface)] border border-[var(--nido-border)] p-4 space-y-1.5">
          <span className="text-xs font-medium text-[var(--nido-text-muted)] block">
            Tomas · 24 h
          </span>
          <p className="text-xl font-bold tabular-nums">
            {summary24h.feedCount} {summary24h.feedCount === 1 ? 'toma' : 'tomas'}
            {summary24h.feedTotalSeconds > 0
              ? ` · ${formatDurationCompact(summary24h.feedTotalSeconds)} al pecho`
              : ''}
          </p>
          {trafficBadge(summary24h.feedStatus, summary24h.feedStatusLabel)}
          {growthSpurt && (
            <div className="mt-2 rounded-2xl bg-amber-500/10 border border-amber-500/30 p-2.5 flex items-start justify-between gap-2 text-[11px] text-amber-900 dark:text-amber-100 leading-relaxed">
              <span>
                Puede ser un pico de crecimiento (frecuentes hacia los 7-10 días, 3 semanas y 6 semanas). Es normal que pida más; ofrece el pecho a demanda. Si además moja menos pañales o lo ves decaído, consulta.
              </span>
              <button
                type="button"
                onClick={dismissGrowthSpurt}
                aria-label="Ocultar nota de pico de crecimiento"
                className="min-h-[28px] min-w-[28px] flex items-center justify-center rounded-lg text-amber-800 dark:text-amber-200 shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => setSheet('sleep')}
          className="text-left rounded-3xl bg-[var(--nido-surface)] border border-[var(--nido-border)] p-4 space-y-1.5 active:scale-[0.99] transition-transform"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[var(--nido-text-muted)]">
              Sueño · 24 h
            </span>
            <span className="text-xs text-[var(--nido-text-muted)]">Ventana y señales</span>
          </div>
          <p className="text-xl font-bold tabular-nums">
            {formatDurationCompact(summary24h.sleepTotalSeconds)} · {summary24h.napCount}{' '}
            {summary24h.napCount === 1 ? 'siesta' : 'siestas'}
          </p>
          <p className="text-xs text-[var(--nido-text-muted)]">Horas registradas · últimas 24 h</p>
        </button>
      </div>

      {/* Last 3 Today Records Quick Peek */}
      {events.length > 0 && (
        <div className="rounded-3xl bg-[var(--nido-surface)] border border-[var(--nido-border)] divide-y divide-[var(--nido-border)]">
          {events.slice(0, 3).map((ev) => (
            <button
              key={ev.id}
              type="button"
              onClick={() => setEditingEvent(ev)}
              className="w-full min-h-[54px] px-4 py-2.5 flex items-center justify-between gap-3 text-left"
            >
              <div className="min-w-0">
                <p className="text-sm font-medium truncate">{describeEventShort(ev)}</p>
                <p className="text-xs text-[var(--nido-text-muted)]">
                  {formatHHMM(ev.timestampMs)} · {ev.authorRole === 'mama' ? '👩 Mamá' : '👨 Papá'}
                </p>
              </div>
              <span className="text-xs text-[var(--nido-sage)] font-medium shrink-0">
                Editar
              </span>
            </button>
          ))}
        </div>
      )}

      {/* Fixed Thumb-Zone Action Bar (Always visible above bottom tabs) */}
      <div className="fixed left-0 right-0 z-20 bottom-[calc(4rem+max(0.5rem,env(safe-area-inset-bottom)))] bg-[var(--nido-bg)]/95 backdrop-blur-md border-t border-[var(--nido-border)] px-3 py-2">
        <div className="max-w-4xl mx-auto grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={handleTapPecho}
            className="min-h-[58px] rounded-2xl bg-[var(--nido-sage)] text-white px-3 py-2 flex items-center justify-center gap-2.5 shadow-sm active:scale-[0.97] transition-transform"
          >
            <span className="text-xl shrink-0" aria-hidden="true">
              🤱
            </span>
            <div className="text-left min-w-0">
              <p className="text-sm font-bold tracking-tight leading-tight">PECHO</p>
              <p className="text-[11px] opacity-90 truncate leading-tight">
                {activeFeed ? 'En marcha' : `Toca ${suggestedSide}`}
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={handleTapPanal}
            className="min-h-[58px] rounded-2xl bg-[var(--nido-surface)] border-2 border-[var(--nido-sage)]/45 text-[var(--nido-text)] px-3 py-2 flex items-center justify-center gap-2.5 active:scale-[0.97] transition-transform"
          >
            <span className="text-xl shrink-0" aria-hidden="true">
              🧷
            </span>
            <div className="text-left min-w-0">
              <p className="text-sm font-bold tracking-tight leading-tight">PAÑAL</p>
              <p className="text-[11px] text-[var(--nido-text-muted)] truncate leading-tight">
                Pis · Caca · Ambos
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={handleTapSueno}
            className="min-h-[58px] rounded-2xl bg-[var(--nido-surface)] border border-[var(--nido-border)] text-[var(--nido-text)] px-3 py-2 flex items-center justify-center gap-2.5 active:scale-[0.97] transition-transform"
          >
            <span className="text-xl shrink-0" aria-hidden="true">
              {activeSleep ? '☀️' : '😴'}
            </span>
            <div className="text-left min-w-0">
              <p className="text-sm font-bold tracking-tight leading-tight">
                {activeSleep ? 'DESPERTÓ' : 'SUEÑO'}
              </p>
              <p className="text-[11px] text-[var(--nido-text-muted)] truncate leading-tight">
                {activeSleep ? 'Parar cronómetro' : 'Dormido o pasado'}
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setSheet('more')}
            className="min-h-[58px] rounded-2xl bg-[var(--nido-surface-muted)] border border-[var(--nido-border)] text-[var(--nido-text)] px-3 py-2 flex items-center justify-center gap-2.5 active:scale-[0.97] transition-transform"
          >
            <Plus className="w-5 h-5 text-[var(--nido-sage)] shrink-0" />
            <div className="text-left min-w-0">
              <p className="text-sm font-bold tracking-tight leading-tight">MÁS</p>
              <p className="text-[11px] text-[var(--nido-text-muted)] truncate leading-tight">
                Baño, bibi, peso...
              </p>
            </div>
          </button>
        </div>
      </div>

      {/* SHEET: ACTIVE BREASTFEEDING TIMER */}
      {sheet === 'feeding' && (
        <BottomSheet title="Toma al pecho" onClose={() => setSheet(null)}>
          {activeFeed ? (
            <div className="space-y-4">
              <div className="rounded-3xl bg-[var(--nido-sage-soft)] p-5 text-center space-y-2">
                <p className="text-sm font-semibold text-[var(--nido-sage-strong)]">
                  Pecho {activeFeed.currentSide === 'izquierdo' ? 'IZQUIERDO' : 'DERECHO'} en curso
                </p>
                <p className="text-5xl font-bold tabular-nums text-[var(--nido-text)]">
                  {formatTimerClock(feedTotalElapsed)}
                </p>
                <div className="flex items-center justify-center gap-4 text-xs text-[var(--nido-text-muted)] tabular-nums">
                  <span>Izq: {formatTimerClock(feedElapsedLeft)}</span>
                  <span>·</span>
                  <span>Der: {formatTimerClock(feedElapsedRight)}</span>
                </div>
              </div>

              <button
                type="button"
                onClick={switchFeedingTimerSide}
                className="w-full min-h-[58px] rounded-2xl bg-[var(--nido-surface-muted)] border border-[var(--nido-border)] font-semibold text-base flex items-center justify-center gap-2 active:scale-[0.98]"
              >
                <ArrowLeftRight className="w-5 h-5 text-[var(--nido-sage)]" />
                Cambiar a pecho {activeFeed.currentSide === 'izquierdo' ? 'DERECHO' : 'IZQUIERDO'}
              </button>

              <button
                type="button"
                onClick={async () => {
                  setSheet(null);
                  await stopFeedingTimer();
                }}
                className="w-full min-h-[60px] rounded-2xl bg-[var(--nido-sage)] text-white font-bold text-lg flex items-center justify-center gap-2 active:scale-[0.98]"
              >
                <Square className="w-5 h-5 fill-current" />
                Terminar y guardar
              </button>

              <div className="flex items-center justify-between pt-1">
                <button
                  type="button"
                  onClick={async () => {
                    await cancelFeedingTimer();
                    setPastFeedSide(suggestedSide);
                    setPastFeedWhen(toDatetimeLocalValue(Date.now()));
                    setSheet('past_feeding');
                  }}
                  className="min-h-[44px] text-xs font-medium text-[var(--nido-sage)]"
                >
                  Registrar toma pasada
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await cancelFeedingTimer();
                    setSheet(null);
                  }}
                  className="min-h-[44px] text-xs text-[var(--nido-text-muted)]"
                >
                  Descartar cronómetro
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <button
                type="button"
                onClick={() => startFeedingTimer(suggestedSide)}
                className="w-full min-h-[56px] rounded-2xl bg-[var(--nido-sage)] text-white font-semibold"
              >
                Empezar pecho {suggestedSide}
              </button>
              <button
                type="button"
                onClick={() => {
                  setPastFeedSide(suggestedSide);
                  setPastFeedWhen(toDatetimeLocalValue(Date.now()));
                  setSheet('past_feeding');
                }}
                className="w-full min-h-[50px] rounded-2xl bg-[var(--nido-surface-muted)] font-medium text-sm"
              >
                Registrar toma pasada
              </button>
            </div>
          )}
        </BottomSheet>
      )}

      {/* SHEET: PAST FEEDING (1-TAP DURATIONS) */}
      {sheet === 'past_feeding' && (
        <BottomSheet title="Registrar toma pasada" onClose={() => setSheet(null)}>
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-2.5">
              {(['izquierdo', 'derecho'] as const).map((side) => (
                <button
                  key={side}
                  type="button"
                  onClick={() => setPastFeedSide(side)}
                  className={`min-h-[48px] rounded-2xl border font-semibold capitalize ${
                    pastFeedSide === side
                      ? 'border-[var(--nido-sage)] bg-[var(--nido-sage-soft)] text-[var(--nido-sage-strong)]'
                      : 'border-[var(--nido-border)]'
                  }`}
                >
                  Pecho {side}
                </button>
              ))}
            </div>

            <div>
              <label className="block text-xs text-[var(--nido-text-muted)] mb-1">
                Hora de inicio
              </label>
              <input
                type="datetime-local"
                value={pastFeedWhen}
                onChange={(e) => setPastFeedWhen(e.target.value)}
                className="w-full min-h-[46px] rounded-2xl bg-[var(--nido-bg)] border border-[var(--nido-border)] px-3.5 text-sm"
              />
            </div>

            <div>
              <p className="text-xs font-medium text-[var(--nido-text-muted)] mb-2">
                Duración aproximada (1 toque guarda al instante)
              </p>
              <div className="grid grid-cols-4 gap-2">
                {[5, 10, 15, 20].map((mins) => (
                  <button
                    key={mins}
                    type="button"
                    onClick={async () => {
                      const ts = new Date(pastFeedWhen).getTime() || Date.now();
                      const secs = mins * 60;
                      setSheet(null);
                      await logQuickEvent(
                        'feeding',
                        {
                          leftSeconds: pastFeedSide === 'izquierdo' ? secs : 0,
                          rightSeconds: pastFeedSide === 'derecho' ? secs : 0,
                          durationSeconds: secs,
                          endedSide: pastFeedSide,
                          tags: [],
                        },
                        {
                          timestampMs: ts,
                          endTimestampMs: ts + secs * 1000,
                          toastLabel: `Toma (${mins} min) guardada`,
                          lastBreastUsed: pastFeedSide,
                        }
                      );
                    }}
                    className="min-h-[54px] rounded-2xl bg-[var(--nido-sage)] text-white font-bold text-base tabular-nums"
                  >
                    {mins} m
                  </button>
                ))}
              </div>
            </div>
          </div>
        </BottomSheet>
      )}

      {/* SHEET: DIAPER QUICK PICKER */}
      {sheet === 'diaper' && (
        <BottomSheet title="Registrar pañal" onClose={() => setSheet(null)}>
          {!poopKindPending ? (
            <div className="grid grid-cols-3 gap-3">
              <button
                type="button"
                onClick={handleQuickWetDiaper}
                className="min-h-[104px] rounded-3xl bg-[var(--nido-sage)] text-white p-3 flex flex-col items-center justify-center gap-1.5 active:scale-[0.97]"
              >
                <span className="text-2xl">💧</span>
                <span className="font-bold text-base">PIS</span>
                <span className="text-[11px] opacity-90">1 toque</span>
              </button>
              <button
                type="button"
                onClick={() => setPoopKindPending('caca')}
                className="min-h-[104px] rounded-3xl bg-[var(--nido-surface-muted)] border border-[var(--nido-border)] p-3 flex flex-col items-center justify-center gap-1.5 active:scale-[0.97]"
              >
                <span className="text-2xl">💩</span>
                <span className="font-bold text-base">CACA</span>
                <span className="text-[11px] text-[var(--nido-text-muted)]">Elegir color</span>
              </button>
              <button
                type="button"
                onClick={() => setPoopKindPending('ambos')}
                className="min-h-[104px] rounded-3xl bg-[var(--nido-surface-muted)] border border-[var(--nido-border)] p-3 flex flex-col items-center justify-center gap-1.5 active:scale-[0.97]"
              >
                <span className="text-2xl">💧💩</span>
                <span className="font-bold text-base">AMBOS</span>
                <span className="text-[11px] text-[var(--nido-text-muted)]">Elegir color</span>
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              <p className="text-sm text-[var(--nido-text-muted)]">
                Preseleccionado el último color. Toca confirmar o elige otro:
              </p>
              <div className="grid grid-cols-2 gap-2">
                {POOP_COLORS.map((c) => {
                  const active = selectedPoopColor === c.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setSelectedPoopColor(c.id)}
                      className={`min-h-[48px] px-3 py-2 rounded-2xl border flex items-center gap-2.5 text-left text-xs font-medium ${
                        active
                          ? 'border-[var(--nido-sage)] bg-[var(--nido-sage-soft)] font-semibold'
                          : 'border-[var(--nido-border)]'
                      }`}
                    >
                      <span
                        className="w-6 h-6 rounded-full border border-black/15 shrink-0"
                        style={{ backgroundColor: c.hex }}
                      />
                      <span className="leading-tight">{c.label}</span>
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                onClick={() => handleConfirmPoopDiaper(selectedPoopColor)}
                className="w-full min-h-[54px] rounded-2xl bg-[var(--nido-sage)] text-white font-bold text-base"
              >
                Confirmar y guardar
              </button>
            </div>
          )}
        </BottomSheet>
      )}

      {/* SHEET: DIAPER REFERENCE */}
      {sheet === 'diaper_ref' && (
        <BottomSheet title="Referencia de pañales (lactancia)" onClose={() => setSheet(null)}>
          <div className="space-y-3 text-sm">
            <div className="rounded-2xl bg-[var(--nido-sage-soft)] p-3.5 font-medium text-[var(--nido-sage-strong)]">
              Hoy (Día {dayOfLife}): {summary24h.diaperRef.note}
            </div>
            <ul className="space-y-1.5 text-xs text-[var(--nido-text-muted)] leading-relaxed">
              <li>• <strong>Día 1:</strong> ≥ 1 mojado, ≥ 1 meconio</li>
              <li>• <strong>Día 2:</strong> ≥ 2 mojados, ≥ 1 meconio</li>
              <li>• <strong>Día 3:</strong> ≥ 3 mojados, ≥ 2 heces verde-marrón</li>
              <li>• <strong>Día 4:</strong> ≥ 4 mojados, ≥ 3 heces que empiezan a ser amarillas</li>
              <li>• <strong>Días 5-7:</strong> ≥ 5 mojados, ≥ 3 heces amarillas</li>
              <li>• <strong>Desde día 7:</strong> ≥ 6 mojados/día; heces variables (tras 4-6 semanas puede pasar días sin hacer si son blandas y gana peso).</li>
            </ul>
            <p className="text-xs text-[var(--nido-text-muted)] pt-1 border-t border-[var(--nido-border)]">
              Esta app es orientativa y no sustituye la valoración de tu pediatra, matrona o médico.
            </p>
          </div>
        </BottomSheet>
      )}

      {/* SHEET: SLEEP */}
      {sheet === 'sleep' && (
        <BottomSheet title="Sueño y ventanas" onClose={() => setSheet(null)}>
          <div className="space-y-3.5">
            {/* Current awake & age wake window status (soft or amber, never red) */}
            {sleepWindow && (
              <div
                className={`rounded-2xl border px-3.5 py-3 space-y-1 ${
                  sleepWindow.approachingEnd
                    ? 'bg-amber-500/10 border-amber-500/35 text-amber-800 dark:text-amber-200'
                    : 'bg-[var(--nido-bg)] border-[var(--nido-border)] text-[var(--nido-text)]'
                }`}
              >
                <p className="text-sm font-medium leading-snug">{sleepWindow.summaryLine}</p>
                {sleepWindow.approachingEnd && (
                  <p className="text-xs font-semibold">
                    Puede empezar a tener sueño: fíjate en sus señales.
                  </p>
                )}
                {!sleepWindow.lastWakeMs && !activeSleep && (
                  <p className="text-xs text-[var(--nido-text-muted)]">
                    En cuanto guardéis un sueño, calcularemos el tiempo despierto automáticamente.
                  </p>
                )}
              </div>
            )}

            {activeSleep ? (
              <button
                type="button"
                onClick={async () => {
                  setSheet(null);
                  await stopSleepTimer();
                }}
                className="w-full min-h-[58px] rounded-2xl bg-[var(--nido-sage)] text-white font-bold text-base flex items-center justify-center gap-2"
              >
                <Sun className="w-5 h-5" />
                Se ha despertado ({formatTimerClock(sleepElapsed)})
              </button>
            ) : (
              <button
                type="button"
                onClick={async () => {
                  setSheet(null);
                  await startSleepTimer();
                }}
                className="w-full min-h-[58px] rounded-2xl bg-[var(--nido-sage)] text-white font-bold text-base flex items-center justify-center gap-2"
              >
                <Moon className="w-5 h-5" />
                😴 Se ha dormido ahora
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setPastSleepStart(toDatetimeLocalValue(Date.now() - 60 * 60 * 1000));
                setPastSleepEnd(toDatetimeLocalValue(Date.now()));
                setSheet('past_sleep');
              }}
              className="w-full min-h-[50px] rounded-2xl bg-[var(--nido-surface-muted)] font-medium text-sm flex items-center justify-center gap-2"
            >
              <Clock className="w-4 h-4" />
              Registrar sueño pasado (inicio y fin)
            </button>

            {/* Info Card: Señales de sueño */}
            <div className="rounded-2xl bg-[var(--nido-surface-muted)]/85 border border-[var(--nido-border)] p-3.5 space-y-2">
              <p className="text-xs font-semibold text-[var(--nido-sage-strong)]">
                Señales de sueño
              </p>
              <p className="text-xs font-medium text-[var(--nido-text)] leading-relaxed">
                {SLEEP_CUES.join(' · ')}
              </p>
              <p className="text-xs text-[var(--nido-text-muted)] leading-relaxed">
                Las ventanas son orientativas; guíate sobre todo por las señales de tu bebé. En las primeras semanas, comer y dormir a demanda es lo prioritario.
              </p>
              <details className="pt-1 border-t border-[var(--nido-border)]">
                <summary className="text-xs font-medium text-[var(--nido-sage-strong)] cursor-pointer select-none py-1">
                  Ver tabla orientativa por edad ({sleepWindow?.window.ageLabel ?? '0-4 semanas'})
                </summary>
                <div className="mt-1.5 space-y-1 text-xs">
                  {SLEEP_WINDOWS_TABLE.map((row) => {
                    const isCurrent = sleepWindow?.window.ageLabel === row.ageLabel;
                    return (
                      <div
                        key={row.ageLabel}
                        className={`flex items-center justify-between py-1 px-2 rounded-lg ${
                          isCurrent
                            ? 'bg-[var(--nido-sage-soft)] font-semibold text-[var(--nido-sage-strong)]'
                            : 'text-[var(--nido-text-muted)]'
                        }`}
                      >
                        <span>{row.ageLabel}</span>
                        <span className="tabular-nums">{row.rangeLabel}</span>
                      </div>
                    );
                  })}
                </div>
              </details>
            </div>

            <div className="rounded-2xl bg-[var(--nido-surface-muted)]/80 border border-[var(--nido-border)] p-3.5 space-y-1">
              <p className="text-xs font-semibold text-[var(--nido-sage-strong)]">
                Sueño seguro (0-6 meses)
              </p>
              <p className="text-xs text-[var(--nido-text-muted)] leading-relaxed">
                Siempre boca arriba · Colchón firme · Cuna sin almohadas, peluches ni chichoneras · En vuestra habitación · Sin exceso de abrigo ni humo.
              </p>
            </div>
          </div>
        </BottomSheet>
      )}

      {/* SHEET: PAST SLEEP */}
      {sheet === 'past_sleep' && (
        <BottomSheet title="Registrar sueño pasado" onClose={() => setSheet(null)}>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const sMs = new Date(pastSleepStart).getTime();
              const eMs = new Date(pastSleepEnd).getTime();
              if (!sMs || !eMs || eMs <= sMs) return;
              setSheet(null);
              await logQuickEvent(
                'sleep',
                { durationSeconds: Math.round((eMs - sMs) / 1000) },
                { timestampMs: sMs, endTimestampMs: eMs, toastLabel: 'Sueño guardado' }
              );
            }}
            className="space-y-3.5"
          >
            <div>
              <label className="block text-xs text-[var(--nido-text-muted)] mb-1">
                Se durmió
              </label>
              <input
                type="datetime-local"
                required
                value={pastSleepStart}
                onChange={(e) => setPastSleepStart(e.target.value)}
                className="w-full min-h-[46px] rounded-2xl bg-[var(--nido-bg)] border border-[var(--nido-border)] px-3.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-[var(--nido-text-muted)] mb-1">
                Se despertó
              </label>
              <input
                type="datetime-local"
                required
                value={pastSleepEnd}
                onChange={(e) => setPastSleepEnd(e.target.value)}
                className="w-full min-h-[46px] rounded-2xl bg-[var(--nido-bg)] border border-[var(--nido-border)] px-3.5 text-sm"
              />
            </div>
            <button
              type="submit"
              className="w-full min-h-[52px] rounded-2xl bg-[var(--nido-sage)] text-white font-semibold"
            >
              Guardar sueño
            </button>
          </form>
        </BottomSheet>
      )}

      {/* SHEET: MÁS */}
      {sheet === 'more' && (
        <BottomSheet title="Más registros (1 toque)" onClose={() => setSheet(null)}>
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={async () => {
                setSheet(null);
                await logQuickEvent('bath', { tip: '35-37 °C' }, { toastLabel: 'Baño guardado' });
              }}
              className="min-h-[58px] rounded-2xl bg-[var(--nido-bg)] border border-[var(--nido-border)] px-3 flex items-center gap-2.5 text-left"
            >
              <Bath className="w-5 h-5 text-[var(--nido-sage)] shrink-0" />
              <div>
                <p className="text-sm font-semibold">Baño</p>
                <p className="text-[11px] text-[var(--nido-text-muted)]">35-37 °C · 3-5 min</p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setSheet('cord')}
              className="min-h-[58px] rounded-2xl bg-[var(--nido-bg)] border border-[var(--nido-border)] px-3 flex items-center gap-2.5 text-left"
            >
              <Baby className="w-5 h-5 text-[var(--nido-sage)] shrink-0" />
              <div>
                <p className="text-sm font-semibold">Cordón umbilical</p>
                <p className="text-[11px] text-[var(--nido-text-muted)]">Estado / caída</p>
              </div>
            </button>

            <button
              type="button"
              onClick={async () => {
                setSheet(null);
                await logQuickEvent('nails', {}, { toastLabel: 'Uñas cortadas' });
              }}
              className="min-h-[54px] rounded-2xl bg-[var(--nido-bg)] border border-[var(--nido-border)] px-3 text-sm font-semibold text-left"
            >
              ✂️ Uñas
            </button>

            <button
              type="button"
              onClick={async () => {
                setSheet(null);
                await logQuickEvent('cream', {}, { toastLabel: 'Crema aplicada' });
              }}
              className="min-h-[54px] rounded-2xl bg-[var(--nido-bg)] border border-[var(--nido-border)] px-3 text-sm font-semibold text-left"
            >
              🧴 Crema pañal
            </button>

            <button
              type="button"
              onClick={() => setSheet('bottle')}
              className="min-h-[58px] rounded-2xl bg-[var(--nido-bg)] border border-[var(--nido-border)] px-3 flex items-center gap-2.5 text-left"
            >
              <Droplets className="w-5 h-5 text-[var(--nido-sage)] shrink-0" />
              <div>
                <p className="text-sm font-semibold">Biberón</p>
                <p className="text-[11px] text-[var(--nido-text-muted)]">Extraída o fórmula</p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setSheet('pumping')}
              className="min-h-[58px] rounded-2xl bg-[var(--nido-bg)] border border-[var(--nido-border)] px-3 flex items-center gap-2.5 text-left"
            >
              <Droplets className="w-5 h-5 text-[var(--nido-sage)] shrink-0" />
              <div>
                <p className="text-sm font-semibold">Sacaleches</p>
                <p className="text-[11px] text-[var(--nido-text-muted)]">+ Banco de leche</p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setSheet('temp')}
              className="min-h-[58px] rounded-2xl bg-[var(--nido-bg)] border border-[var(--nido-border)] px-3 flex items-center gap-2.5 text-left"
            >
              <Thermometer className="w-5 h-5 text-[var(--nido-sage)] shrink-0" />
              <div>
                <p className="text-sm font-semibold">Temperatura</p>
                <p className="text-[11px] text-[var(--nido-text-muted)]">En °C</p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                setWeightInput(String(family.birthWeightGrams));
                setSheet('weight');
              }}
              className="min-h-[58px] rounded-2xl bg-[var(--nido-bg)] border border-[var(--nido-border)] px-3 flex items-center gap-2.5 text-left"
            >
              <Scale className="w-5 h-5 text-[var(--nido-sage)] shrink-0" />
              <div>
                <p className="text-sm font-semibold">Peso</p>
                <p className="text-[11px] text-[var(--nido-text-muted)]">En gramos</p>
              </div>
            </button>

            <button
              type="button"
              onClick={async () => {
                setSheet(null);
                await logQuickEvent(
                  'jaundice',
                  { observed: true },
                  { toastLabel: 'Ictericia registrada' }
                );
              }}
              className="min-h-[54px] rounded-2xl bg-[var(--nido-bg)] border border-[var(--nido-border)] px-3 text-sm font-semibold text-left"
            >
              🟡 Piel/ojos amarillos
            </button>

            <button
              type="button"
              onClick={() => {
                setNoteText('');
                setSheet('note');
              }}
              className="min-h-[54px] rounded-2xl bg-[var(--nido-bg)] border border-[var(--nido-border)] px-3 text-sm font-semibold text-left"
            >
              📝 Nota rápida
            </button>

            <button
              type="button"
              onClick={() => {
                setQuestionText('');
                setSheet('pediatric_question');
              }}
              className="min-h-[58px] rounded-2xl bg-[var(--nido-bg)] border border-[var(--nido-border)] px-3 flex items-center gap-2.5 text-left"
            >
              <MessageCircleQuestion className="w-5 h-5 text-[var(--nido-sage)] shrink-0" />
              <div>
                <p className="text-sm font-semibold">Pregunta pediatra</p>
                <p className="text-[11px] text-[var(--nido-text-muted)]">Anotar duda</p>
              </div>
            </button>

            {activeMedsAndSupps.length > 0 && (
              <button
                type="button"
                onClick={() => setSheet('med_dose')}
                className="min-h-[58px] rounded-2xl bg-[var(--nido-bg)] border border-[var(--nido-border)] px-3 flex items-center gap-2.5 text-left"
              >
                <Pill className="w-5 h-5 text-[var(--nido-sage)] shrink-0" />
                <div>
                  <p className="text-sm font-semibold">Medicación</p>
                  <p className="text-[11px] text-[var(--nido-text-muted)]">Registrar dosis</p>
                </div>
              </button>
            )}
          </div>
          <p className="text-xs text-[var(--nido-text-muted)] mt-3 leading-relaxed">
            Consejo baño: cada 1 o 2 días, agua a 35-37 °C, 3-5 minutos y nunca dejar al bebé solo.
          </p>
        </BottomSheet>
      )}

      {/* SHEET: BOTTLE */}
      {sheet === 'bottle' && (
        <BottomSheet title="Biberón (ml)" onClose={() => setSheet(null)}>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setSheet(null);
              await logQuickEvent(
                'bottle',
                { bottleKind, amountMl: Number(bottleMl) || 60, tags: [] },
                {
                  toastLabel: `Biberón ${bottleMl} ml guardado`,
                }
              );
            }}
            className="space-y-4"
          >
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setBottleKind('extraida')}
                className={`min-h-[48px] rounded-2xl border text-sm font-semibold ${
                  bottleKind === 'extraida'
                    ? 'border-[var(--nido-sage)] bg-[var(--nido-sage-soft)] text-[var(--nido-sage-strong)]'
                    : 'border-[var(--nido-border)]'
                }`}
              >
                Leche materna extraída
              </button>
              <button
                type="button"
                onClick={() => setBottleKind('formula')}
                className={`min-h-[48px] rounded-2xl border text-sm font-semibold ${
                  bottleKind === 'formula'
                    ? 'border-[var(--nido-sage)] bg-[var(--nido-sage-soft)] text-[var(--nido-sage-strong)]'
                    : 'border-[var(--nido-border)]'
                }`}
              >
                Suplemento fórmula
              </button>
            </div>
            <div className="grid grid-cols-4 gap-2">
              {[30, 60, 90, 120].map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setBottleMl(String(v))}
                  className={`min-h-[44px] rounded-xl border text-sm font-semibold tabular-nums ${
                    bottleMl === String(v)
                      ? 'border-[var(--nido-sage)] bg-[var(--nido-sage-soft)]'
                      : 'border-[var(--nido-border)]'
                  }`}
                >
                  {v} ml
                </button>
              ))}
            </div>
            <input
              type="number"
              min={5}
              max={400}
              value={bottleMl}
              onChange={(e) => setBottleMl(e.target.value)}
              className="w-full min-h-[48px] rounded-2xl bg-[var(--nido-bg)] border border-[var(--nido-border)] px-4 text-lg font-semibold tabular-nums"
            />
            <button
              type="submit"
              className="w-full min-h-[52px] rounded-2xl bg-[var(--nido-sage)] text-white font-semibold"
            >
              Guardar biberón
            </button>
          </form>
        </BottomSheet>
      )}

      {/* SHEET: PUMPING + MILK STASH */}
      {sheet === 'pumping' && (
        <BottomSheet title="Extracción con sacaleches" onClose={() => setSheet(null)}>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const ml = Number(pumpMl) || 60;
              setSheet(null);
              await logQuickEvent(
                'pumping',
                { side: pumpSide, amountMl: ml, storage: pumpStorage },
                { toastLabel: `Extracción ${ml} ml guardada` }
              );
              await addMilkStash({
                amountMl: ml,
                storage: pumpStorage,
                pumpedAtMs: Date.now(),
                status: 'disponible',
              });
            }}
            className="space-y-4"
          >
            <div className="grid grid-cols-3 gap-2">
              {(['ambos', 'izquierdo', 'derecho'] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setPumpSide(s)}
                  className={`min-h-[44px] rounded-xl border text-xs font-semibold capitalize ${
                    pumpSide === s
                      ? 'border-[var(--nido-sage)] bg-[var(--nido-sage-soft)]'
                      : 'border-[var(--nido-border)]'
                  }`}
                >
                  {s}
                </button>
              ))}
            </div>
            <div>
              <label className="block text-xs text-[var(--nido-text-muted)] mb-1">
                Cantidad extraída (ml)
              </label>
              <input
                type="number"
                min={5}
                max={500}
                value={pumpMl}
                onChange={(e) => setPumpMl(e.target.value)}
                className="w-full min-h-[48px] rounded-2xl bg-[var(--nido-bg)] border border-[var(--nido-border)] px-4 text-lg font-semibold tabular-nums"
              />
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setPumpStorage('nevera')}
                className={`min-h-[46px] rounded-xl border text-sm font-semibold ${
                  pumpStorage === 'nevera'
                    ? 'border-[var(--nido-sage)] bg-[var(--nido-sage-soft)]'
                    : 'border-[var(--nido-border)]'
                }`}
              >
                Guardar en nevera
              </button>
              <button
                type="button"
                onClick={() => setPumpStorage('congelador')}
                className={`min-h-[46px] rounded-xl border text-sm font-semibold ${
                  pumpStorage === 'congelador'
                    ? 'border-[var(--nido-sage)] bg-[var(--nido-sage-soft)]'
                    : 'border-[var(--nido-border)]'
                }`}
              >
                Congelador
              </button>
            </div>
            <button
              type="submit"
              className="w-full min-h-[52px] rounded-2xl bg-[var(--nido-sage)] text-white font-semibold"
            >
              Guardar y añadir al banco de leche
            </button>
          </form>
        </BottomSheet>
      )}

      {/* SHEET: TEMPERATURE */}
      {sheet === 'temp' && (
        <BottomSheet title="Temperatura del bebé (°C)" onClose={() => setSheet(null)}>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const val = Number(tempInput.replace(',', '.'));
              if (Number.isNaN(val)) return;
              setSheet(null);
              await logQuickEvent(
                'temperature',
                { tempC: val },
                { toastLabel: `Temperatura ${val} °C guardada` }
              );
            }}
            className="space-y-4"
          >
            <input
              type="number"
              step="0.1"
              min={34}
              max={42.5}
              value={tempInput}
              onChange={(e) => setTempInput(e.target.value)}
              className="w-full min-h-[56px] rounded-2xl bg-[var(--nido-bg)] border border-[var(--nido-border)] px-4 text-2xl font-bold text-center tabular-nums"
            />
            {Number(tempInput.replace(',', '.')) >= 38 && dayOfLife < 90 && (
              <div className="rounded-2xl bg-red-500/15 border border-red-500/40 p-3.5 text-xs font-semibold text-red-700 dark:text-red-300">
                Fiebre ≥ 38 °C en menor de 3 meses: acude a urgencias de inmediato (112).
              </div>
            )}
            {(() => {
              const parsedT = Number(tempInput.replace(',', '.'));
              return parsedT > 0 && parsedT < 36 && dayOfLife < 90 ? (
                <div className="rounded-2xl bg-amber-500/12 border border-amber-500/40 p-3.5 text-xs font-semibold text-amber-900 dark:text-amber-200 leading-relaxed">
                  Temperatura baja. Abrígalo, haz piel con piel y vuelve a medirla en 30 min; si sigue baja o lo ves decaído, consulta.
                </div>
              ) : null;
            })()}
            <button
              type="submit"
              className="w-full min-h-[52px] rounded-2xl bg-[var(--nido-sage)] text-white font-semibold"
            >
              Guardar temperatura
            </button>
          </form>
        </BottomSheet>
      )}

      {/* SHEET: WEIGHT */}
      {sheet === 'weight' && (
        <BottomSheet title="Peso del bebé (gramos)" onClose={() => setSheet(null)}>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const g = Number(weightInput);
              if (Number.isNaN(g) || g < 400) return;
              setSheet(null);
              await logQuickEvent(
                'weight',
                { weightGrams: g },
                { toastLabel: `Peso ${g} g guardado` }
              );
            }}
            className="space-y-4"
          >
            <input
              type="number"
              min={400}
              max={15000}
              value={weightInput}
              onChange={(e) => setWeightInput(e.target.value)}
              className="w-full min-h-[56px] rounded-2xl bg-[var(--nido-bg)] border border-[var(--nido-border)] px-4 text-2xl font-bold text-center tabular-nums"
            />
            <button
              type="submit"
              className="w-full min-h-[52px] rounded-2xl bg-[var(--nido-sage)] text-white font-semibold"
            >
              Guardar peso
            </button>
          </form>
        </BottomSheet>
      )}

      {/* SHEET: UMBILICAL CORD */}
      {sheet === 'cord' && (
        <BottomSheet title="Cordón umbilical" onClose={() => setSheet(null)}>
          <div className="space-y-3">
            <p className="text-xs text-[var(--nido-text-muted)]">
              Lo normal es que se caiga entre los 5 y 15 días. Mantenlo limpio y seco.
            </p>
            <button
              type="button"
              onClick={async () => {
                setSheet(null);
                await logQuickEvent(
                  'umbilical',
                  { fallen: true, infectionSigns: false },
                  { toastLabel: 'Caída del cordón guardada' }
                );
              }}
              className="w-full min-h-[54px] rounded-2xl bg-[var(--nido-sage)] text-white font-semibold"
            >
              🎉 Se ha caído hoy
            </button>
            <label className="flex items-center justify-between min-h-[48px] rounded-2xl bg-[var(--nido-bg)] px-4 cursor-pointer">
              <span className="text-sm">Enrojecimiento, mal olor o supuración</span>
              <input
                type="checkbox"
                checked={cordInfection}
                onChange={(e) => setCordInfection(e.target.checked)}
                className="w-5 h-5 accent-red-600"
              />
            </label>
            {cordInfection && (
              <button
                type="button"
                onClick={async () => {
                  setSheet(null);
                  setCordInfection(false);
                  await logQuickEvent(
                    'umbilical',
                    { fallen: false, infectionSigns: true },
                    { toastLabel: 'Aviso de cordón guardado' }
                  );
                }}
                className="w-full min-h-[48px] rounded-2xl bg-red-600 text-white font-semibold"
              >
                Registrar signo de alerta en cordón
              </button>
            )}
          </div>
        </BottomSheet>
      )}

      {/* SHEET: QUICK NOTE */}
      {sheet === 'note' && (
        <BottomSheet title="Nota rápida" onClose={() => setSheet(null)}>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!noteText.trim()) return;
              const txt = noteText.trim();
              setSheet(null);
              await logQuickEvent(
                'note',
                { text: txt },
                { notes: txt, toastLabel: 'Nota guardada' }
              );
            }}
            className="space-y-3"
          >
            <textarea
              rows={3}
              maxLength={500}
              required
              autoFocus
              value={noteText}
              onChange={(e) => setNoteText(e.target.value)}
              placeholder="Ej. Hoy estuvo muy tranquilo tras el baño..."
              className="w-full rounded-2xl bg-[var(--nido-bg)] border border-[var(--nido-border)] p-3.5 text-sm"
            />
            <button
              type="submit"
              className="w-full min-h-[52px] rounded-2xl bg-[var(--nido-sage)] text-white font-semibold"
            >
              Guardar nota
            </button>
          </form>
        </BottomSheet>
      )}
      {/* SHEET: PEDIATRIC QUESTION (2 TAPS FROM MÁS) */}
      {sheet === 'pediatric_question' && (
        <BottomSheet title="Pregunta para el pediatra" onClose={() => setSheet(null)}>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!questionText.trim()) return;
              const q = questionText.trim();
              setQuestionText('');
              setSheet(null);
              await addPediatricQuestion(q);
            }}
            className="space-y-3"
          >
            <textarea
              rows={3}
              maxLength={400}
              required
              autoFocus
              value={questionText}
              onChange={(e) => setQuestionText(e.target.value)}
              placeholder="Ej. ¿Es normal que regurgite un poco tras la toma nocturna?"
              className="w-full rounded-2xl bg-[var(--nido-bg)] border border-[var(--nido-border)] p-3.5 text-sm"
            />
            <button
              type="submit"
              className="w-full min-h-[52px] rounded-2xl bg-[var(--nido-sage)] text-white font-semibold"
            >
              Guardar en lista de Salud
            </button>
          </form>
        </BottomSheet>
      )}

      {/* SHEET: MEDICATION / SUPPLEMENT DOSE LOGGING */}
      {sheet === 'med_dose' && (
        <BottomSheet title="Registrar medicación o suplemento" onClose={() => setSheet(null)}>
          <div className="space-y-2.5">
            {activeMedsAndSupps.length === 0 ? (
              <p className="text-xs text-[var(--nido-text-muted)]">
                No hay medicaciones o suplementos activos. Añádelos en Salud o Mamá.
              </p>
            ) : (
              activeMedsAndSupps.map((m) => {
                const dose = getMedicationLastDose(events, m.id, m.title, m);
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={async () => {
                      setSheet(null);
                      await handleAttemptMedicationDose(m);
                    }}
                    className="w-full rounded-2xl bg-[var(--nido-bg)] border border-[var(--nido-border)] p-3.5 flex items-center justify-between gap-3 text-left"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold truncate">
                        {m.title}
                        {m.dosage ? ` · ${m.dosage}` : ''}
                      </p>
                      <p className="text-xs text-[var(--nido-text-muted)] mt-0.5">
                        {dose
                          ? `Última dosis: ${formatTimeAgo(dose.timestampMs, nowMs)} (${
                              dose.authorRole === 'mama' ? 'Mamá' : 'Papá'
                            })`
                          : 'Sin dosis registradas todavía'}
                      </p>
                    </div>
                    <span className="px-3 py-1.5 rounded-xl bg-[var(--nido-sage)] text-white text-xs font-semibold shrink-0">
                      Registrar
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </BottomSheet>
      )}

      {/* SHEET: DOUBLE-DOSE WARNING CONFIRMATION */}
      {pendingEarlyMed && (
        <BottomSheet
          title="Posible doble dosis"
          onClose={() => setPendingEarlyMed(null)}
        >
          <div className="space-y-4">
            <div className="rounded-2xl bg-amber-500/12 border border-amber-500/40 p-4 space-y-1.5 text-sm text-amber-950 dark:text-amber-100">
              <div className="flex items-center gap-2 font-bold">
                <AlertTriangle className="w-5 h-5 shrink-0 text-amber-600 dark:text-amber-300" />
                <span>Aún no han pasado {pendingEarlyMed.med.intervalHours} h</span>
              </div>
              <p className="text-xs leading-relaxed">
                Última dosis de <strong>{pendingEarlyMed.med.title}</strong>:{' '}
                <strong>{formatTimeAgo(pendingEarlyMed.lastDose.timestampMs, nowMs)}</strong> (a las{' '}
                {formatHHMM(pendingEarlyMed.lastDose.timestampMs)}) · la dio{' '}
                <strong>
                  {pendingEarlyMed.lastDose.authorRole === 'mama' ? 'Mamá' : 'Papá'}
                </strong>
                .
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setPendingEarlyMed(null)}
                className="min-h-[50px] rounded-2xl bg-[var(--nido-surface-muted)] font-semibold text-sm"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={async () => {
                  const target = pendingEarlyMed.med;
                  setPendingEarlyMed(null);
                  await logMedicationDose(target);
                }}
                className="min-h-[50px] rounded-2xl bg-amber-600 text-white font-semibold text-sm"
              >
                Sí, registrar dosis
              </button>
            </div>
          </div>
        </BottomSheet>
      )}
    </div>
  );
};

export function describeEventShort(ev: {
  type: string;
  details: Record<string, unknown>;
  notes?: string;
}): string {
  return describeCareEventText(ev);
}

const BottomSheet: React.FC<{
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}> = ({ title, onClose, children }) => (
  <div
    className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-xs pt-[max(0.75rem,env(safe-area-inset-top))]"
    onClick={onClose}
  >
    <div
      className="w-full max-w-lg rounded-t-3xl sm:rounded-3xl bg-[var(--nido-surface)] text-[var(--nido-text)] border border-[var(--nido-border)] p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] space-y-4 max-h-[calc(100dvh-max(0.75rem,env(safe-area-inset-top))-0.5rem)] overflow-y-auto"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="w-10 h-1.5 rounded-full bg-[var(--nido-border)] mx-auto sm:hidden" />
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar"
          className="min-h-[44px] min-w-[44px] px-3 rounded-xl bg-[var(--nido-surface-muted)] border border-[var(--nido-border)] text-xs font-semibold flex items-center gap-1 shrink-0 active:scale-[0.97]"
        >
          <X className="w-4 h-4" />
          <span>Cerrar</span>
        </button>
        <h3 className="text-lg font-semibold truncate">{title}</h3>
      </div>
      {children}
    </div>
  </div>
);
