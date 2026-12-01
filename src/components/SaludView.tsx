import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  Check,
  ClipboardList,
  Droplets,
  FileDown,
  MessageCircleQuestion,
  Pencil,
  Phone,
  Pill,
  Plus,
  Scale,
  ShieldAlert,
  Stethoscope,
  Thermometer,
  Trash2,
  X,
} from 'lucide-react';
import { useNido } from '@/src/contexts/NidoContext';
import { useHistoryBack } from '@/src/hooks/useHistoryBack';
import {
  buildPediatricVisitReport,
  exportPediatricVisitPdf,
  formatDateES,
  formatFullDateTimeES,
  formatHHMM,
  formatMedicationLastDoseText,
  formatTimeAgo,
  getMadridDateKey,
  getMedicationLastDose,
  type MedicationLastDoseInfo,
  toDatetimeLocalValue,
} from '@/src/lib/clinical';
import {
  BABY_EMERGENCY_SIGNS,
  type CareEvent,
  type FamilyAlert,
  type ScheduleItem,
  type UsefulPhones,
} from '@/src/types/nido';
import { MedicalReportsSection } from '@/src/components/MedicalReportsSection';

export const SaludView: React.FC = () => {
  const {
    family,
    dayOfLife,
    nowMs,
    events,
    eventsWindowStartMs,
    lastEventMutation,
    fetchEventsInRange,
    fetchWeightEvents,
    fetchAlertsSince,
    alerts,
    milkStash,
    updateMilkStashStatus,
    schedules,
    addSchedule,
    updateSchedule,
    logMedicationDose,
    seedMadridHealthCalendar,
    toggleScheduleCompleted,
    deleteSchedule,
    logQuickEvent,
    pediatricQuestions,
    addPediatricQuestion,
    togglePediatricQuestionAnswered,
    deletePediatricQuestion,
    pediatricVisits,
    savePediatricVisit,
    deletePediatricVisit,
    updateUsefulPhones,
  } = useNido();

  const [newWeight, setNewWeight] = useState('');
  const [newTemp, setNewTemp] = useState('');
  const [showEmergencySigns, setShowEmergencySigns] = useState(true);

  // Add appointment or baby med
  const [showAddSched, setShowAddSched] = useState(false);
  const [schedKind, setSchedKind] = useState<'suplemento' | 'medicacion' | 'cita'>('cita');
  const [schedTitle, setSchedTitle] = useState('');
  const [schedDate, setSchedDate] = useState(() => getMadridDateKey(Date.now()));
  const [schedTime, setSchedTime] = useState('10:00');
  const [schedDosage, setSchedDosage] = useState('');
  const [schedIntervalHours, setSchedIntervalHours] = useState('');
  const [schedNotes, setSchedNotes] = useState('');

  // Madrid calendar status banner
  const [calendarFeedback, setCalendarFeedback] = useState<string | null>(null);

  // Edit appointment modal
  const [editingAppt, setEditingAppt] = useState<ScheduleItem | null>(null);
  const [editApptTitle, setEditApptTitle] = useState('');
  const [editApptDate, setEditApptDate] = useState('');
  const [editApptTime, setEditApptTime] = useState('');
  const [editApptNotes, setEditApptNotes] = useState('');
  useHistoryBack(editingAppt !== null, () => setEditingAppt(null));

  // Double-dose guard confirmation modal
  const [pendingEarlyMed, setPendingEarlyMed] = useState<{
    med: ScheduleItem;
    lastDose: MedicationLastDoseInfo;
  } | null>(null);
  useHistoryBack(pendingEarlyMed !== null, () => setPendingEarlyMed(null));

  // Pediatric Questions & Visit Prep & Save Visit
  const [newQuestion, setNewQuestion] = useState('');
  const [showVisitPrep, setShowVisitPrep] = useState(false);
  useHistoryBack(showVisitPrep, () => setShowVisitPrep(false));
  const [showSaveVisitForm, setShowSaveVisitForm] = useState(false);
  useHistoryBack(showSaveVisitForm, () => setShowSaveVisitForm(false));
  const [visitDateTime, setVisitDateTime] = useState(() => toDatetimeLocalValue(Date.now()));
  const [visitWeightGrams, setVisitWeightGrams] = useState('');
  const [visitHeightCm, setVisitHeightCm] = useState('');
  const [visitNotes, setVisitNotes] = useState('');

  // Useful Phones edit state
  const [editingPhones, setEditingPhones] = useState(false);
  const [phoneForm, setPhoneForm] = useState<UsefulPhones>({});

  // On-demand full weight history & visit-prep period fetch
  const [archiveWeights, setArchiveWeights] = useState<CareEvent[]>([]);
  const [visitPeriodEvents, setVisitPeriodEvents] = useState<CareEvent[] | null>(null);
  const [visitPeriodAlerts, setVisitPeriodAlerts] = useState<FamilyAlert[] | null>(null);
  const [loadingVisitData, setLoadingVisitData] = useState(false);

  useEffect(() => {
    if (!family) return;
    let cancelled = false;
    void fetchWeightEvents()
      .then((list) => {
        if (!cancelled) setArchiveWeights(list);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [family, fetchWeightEvents]);

  useEffect(() => {
    if (!lastEventMutation) return;
    setArchiveWeights((prev) => {
      if (lastEventMutation.deleted) {
        return prev.filter((e) => e.id !== lastEventMutation.id);
      }
      if (lastEventMutation.updatedPatch) {
        return prev.map((e) =>
          e.id === lastEventMutation.id ? { ...e, ...lastEventMutation.updatedPatch } : e
        );
      }
      return prev;
    });
  }, [lastEventMutation]);

  const weightPoints = useMemo(() => {
    if (!family) return [];
    const birthMs = new Date(family.birthDateTime).getTime();
    const map = new Map<string, CareEvent>();
    for (const e of archiveWeights) map.set(e.id, e);
    for (const e of events) {
      if (e.type === 'weight') map.set(e.id, e);
    }
    const logged = Array.from(map.values())
      .map((e) => ({
        id: e.id,
        ms: e.timestampMs,
        grams: Number(e.details.weightGrams ?? 0),
      }))
      .filter((x) => x.grams > 0);
    const all = [
      { id: 'birth', ms: Number.isNaN(birthMs) ? Date.now() : birthMs, grams: family.birthWeightGrams },
      ...logged,
    ].sort((a, b) => a.ms - b.ms);
    return all;
  }, [family, archiveWeights, events]);

  const mergedVisitEvents = useMemo(() => {
    const map = new Map<string, CareEvent>();
    for (const e of archiveWeights) map.set(e.id, e);
    if (visitPeriodEvents) {
      for (const e of visitPeriodEvents) map.set(e.id, e);
    }
    for (const e of events) map.set(e.id, e);
    return Array.from(map.values()).sort((a, b) => b.timestampMs - a.timestampMs);
  }, [archiveWeights, visitPeriodEvents, events]);

  const mergedVisitAlerts = useMemo(() => {
    const map = new Map<string, FamilyAlert>();
    if (visitPeriodAlerts) {
      for (const a of visitPeriodAlerts) map.set(a.id, a);
    }
    for (const a of alerts) map.set(a.id, a);
    return Array.from(map.values());
  }, [visitPeriodAlerts, alerts]);

  const visitReport = useMemo(() => {
    if (!family) return null;
    return buildPediatricVisitReport({
      family,
      events: mergedVisitEvents,
      schedules,
      alerts: mergedVisitAlerts,
      questions: pediatricQuestions,
      visits: pediatricVisits,
      nowMs,
    });
  }, [family, mergedVisitEvents, schedules, mergedVisitAlerts, pediatricQuestions, pediatricVisits, nowMs]);

  if (!family) return null;

  const latestWeight = weightPoints[weightPoints.length - 1]?.grams ?? family.birthWeightGrams;
  const pctChange = ((latestWeight - family.birthWeightGrams) / family.birthWeightGrams) * 100;
  const hasRecoveredBirthWeight =
    weightPoints.length > 1 &&
    weightPoints.slice(1).some((p) => p.grams >= family.birthWeightGrams);
  const weightLossAlert = pctChange <= -10;

  const latestTemp = events.find((e) => e.type === 'temperature');
  const tempVal = latestTemp ? Number(latestTemp.details.tempC ?? 0) : null;
  const feverEmergency = tempVal !== null && tempVal >= 38 && dayOfLife < 90;
  const lowTempWarning = tempVal !== null && tempVal > 0 && tempVal < 36 && dayOfLife < 90;

  const handleOpenVisitPrep = async () => {
    setShowVisitPrep(true);
    const sorted = [...pediatricVisits].sort((a, b) => b.visitAtMs - a.visitAtMs);
    const birthMs = new Date(family.birthDateTime).getTime();
    const sinceMs = sorted[0]?.visitAtMs ?? (Number.isNaN(birthMs) ? Date.now() - 14 * 86400_000 : birthMs);
    const needEvents = sinceMs < eventsWindowStartMs;
    const needAlerts = sinceMs < Date.now() - 30 * 24 * 60 * 60 * 1000;
    if (!needEvents && !needAlerts) return;
    setLoadingVisitData(true);
    try {
      const [evRes, alRes] = await Promise.all([
        needEvents ? fetchEventsInRange(sinceMs, Date.now() + 60_000) : Promise.resolve(null),
        needAlerts ? fetchAlertsSince(sinceMs) : Promise.resolve(null),
      ]);
      if (evRes) setVisitPeriodEvents(evRes);
      if (alRes) setVisitPeriodAlerts(alRes);
    } finally {
      setLoadingVisitData(false);
    }
  };

  const availableMilk = milkStash.filter((m) => m.status === 'disponible');
  const babyMeds = schedules.filter((s) => s.target === 'bebe' && s.kind !== 'cita');
  const appointments = schedules
    .filter((s) => s.kind === 'cita')
    .sort((a, b) => (a.dateISO ?? '').localeCompare(b.dateISO ?? ''));

  const sortedQuestions = [...pediatricQuestions].sort((a, b) => {
    if (a.answered !== b.answered) return a.answered ? 1 : -1;
    return String(a.id).localeCompare(String(b.id));
  });
  const pendingQuestionsCount = pediatricQuestions.filter((q) => !q.answered).length;
  const sortedVisits = [...pediatricVisits].sort((a, b) => b.visitAtMs - a.visitAtMs);

  const phones = family.usefulPhones ?? {};
  const familyPhoneRows: { key: keyof UsefulPhones; label: string; placeholder: string }[] = [
    { key: 'pediatra', label: 'Pediatra', placeholder: 'Ej. 91 000 00 00' },
    { key: 'centroSalud', label: 'Centro de salud', placeholder: 'Ej. 91 000 00 00' },
    { key: 'matrona', label: 'Matrona', placeholder: 'Ej. 600 000 000' },
    { key: 'urgenciasHospital', label: 'Urgencias del hospital', placeholder: 'Ej. 91 000 00 00' },
  ];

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

  const openEditAppointment = (c: ScheduleItem) => {
    setEditingAppt(c);
    setEditApptTitle(c.title);
    setEditApptDate(c.dateISO ?? getMadridDateKey(Date.now()));
    setEditApptTime(c.timeHHMM ?? '10:00');
    setEditApptNotes(c.notes ?? '');
  };

  return (
    <div className="space-y-4 pb-6">
      {/* FULL RED FEVER EMERGENCY CARD */}
      {feverEmergency && (
        <div className="rounded-3xl bg-red-600 text-white p-5 space-y-3 shadow-md">
          <div className="flex items-start gap-3">
            <ShieldAlert className="w-7 h-7 shrink-0" />
            <div>
              <h2 className="text-lg font-bold">Acude a urgencias</h2>
              <p className="text-sm opacity-95 mt-0.5 leading-relaxed">
                Temperatura registrada de <strong>{tempVal} °C</strong> en un bebé menor de 3 meses (Día {dayOfLife}). Requiere valoración médica urgente.
              </p>
            </div>
          </div>
          <a
            href="tel:112"
            className="w-full min-h-[52px] rounded-2xl bg-white text-red-700 font-bold text-base flex items-center justify-center gap-2"
          >
            <Phone className="w-5 h-5" />
            Llamar al 112 ahora
          </a>
        </div>
      )}

      {/* PREPARAR VISITA AL PEDIATRA + PREGUNTAS */}
      <div className="rounded-3xl bg-[var(--nido-surface)] border border-[var(--nido-border)] p-5 space-y-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <Stethoscope className="w-4 h-4 text-[var(--nido-sage)]" />
              <h3 className="text-base font-semibold">Visita al pediatra</h3>
            </div>
            <p className="text-xs text-[var(--nido-text-muted)] mt-0.5">
              {sortedVisits[0]
                ? `Última revisión: ${formatDateES(sortedVisits[0].visitAtMs)}`
                : 'Prepara el resumen y anota tus dudas para la consulta'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleOpenVisitPrep()}
            className="min-h-[42px] px-3.5 rounded-xl bg-[var(--nido-sage)] text-white text-xs font-semibold flex items-center gap-1.5 shrink-0 active:scale-[0.98]"
          >
            <ClipboardList className="w-4 h-4" />
            Preparar visita
          </button>
        </div>

        {/* Preguntas para el pediatra */}
        <div className="space-y-2.5 pt-1 border-t border-[var(--nido-border)]">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-[var(--nido-text-muted)] flex items-center gap-1.5">
              <MessageCircleQuestion className="w-3.5 h-3.5 text-[var(--nido-sage)]" />
              Preguntas para el pediatra ({pendingQuestionsCount} pend.)
            </p>
            <button
              type="button"
              onClick={() => {
                setVisitDateTime(toDatetimeLocalValue(Date.now()));
                setVisitWeightGrams('');
                setVisitHeightCm('');
                setVisitNotes('');
                setShowSaveVisitForm(true);
              }}
              className="text-xs font-semibold text-[var(--nido-sage-strong)]"
            >
              + Registrar revisión
            </button>
          </div>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!newQuestion.trim()) return;
              const txt = newQuestion.trim();
              setNewQuestion('');
              await addPediatricQuestion(txt);
            }}
            className="flex items-center gap-2"
          >
            <input
              type="text"
              maxLength={400}
              value={newQuestion}
              onChange={(e) => setNewQuestion(e.target.value)}
              placeholder="Anotar pregunta o duda..."
              className="flex-1 min-h-[44px] rounded-xl bg-[var(--nido-bg)] border border-[var(--nido-border)] px-3 text-sm"
            />
            <button
              type="submit"
              className="min-h-[44px] px-3.5 rounded-xl bg-[var(--nido-sage)] text-white text-xs font-semibold shrink-0"
            >
              Añadir
            </button>
          </form>

          {sortedQuestions.length > 0 && (
            <div className="space-y-1.5">
              {sortedQuestions.map((q) => (
                <div
                  key={q.id}
                  className="flex items-start justify-between gap-2 rounded-2xl bg-[var(--nido-bg)] p-2.5"
                >
                  <button
                    type="button"
                    onClick={() => togglePediatricQuestionAnswered(q)}
                    className="flex items-start gap-2.5 flex-1 text-left"
                  >
                    <span
                      className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                        q.answered
                          ? 'bg-[var(--nido-sage)] border-[var(--nido-sage)] text-white'
                          : 'border-[var(--nido-border)]'
                      }`}
                    >
                      {q.answered && <Check className="w-3.5 h-3.5" />}
                    </span>
                    <span
                      className={`text-xs leading-relaxed ${
                        q.answered ? 'line-through text-[var(--nido-text-muted)]' : ''
                      }`}
                    >
                      {q.text}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => deletePediatricQuestion(q.id)}
                    aria-label="Eliminar pregunta"
                    className="min-h-[36px] min-w-[36px] flex items-center justify-center text-[var(--nido-text-muted)] shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {sortedVisits.length > 0 && (
            <div className="pt-2 space-y-1.5">
              <p className="text-[11px] font-semibold text-[var(--nido-text-muted)]">
                Revisiones guardadas
              </p>
              {sortedVisits.slice(0, 3).map((v) => (
                <div
                  key={v.id}
                  className="rounded-2xl bg-[var(--nido-bg)] px-3 py-2 flex items-start justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-semibold">
                      {formatDateES(v.visitAtMs)}
                      {v.weightGrams ? ` · ${v.weightGrams} g` : ''}
                      {v.heightCm ? ` · ${v.heightCm} cm` : ''}
                    </p>
                    {v.notes && (
                      <p className="text-[var(--nido-text-muted)] mt-0.5 leading-snug">{v.notes}</p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => deletePediatricVisit(v.id)}
                    aria-label="Eliminar revisión"
                    className="min-h-[34px] min-w-[34px] flex items-center justify-center text-[var(--nido-text-muted)] shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* MEDICAL REPORTS SECTION */}
      <MedicalReportsSection />

      {/* WEIGHT CARD & CHART */}
      <div className="rounded-3xl bg-[var(--nido-surface)] border border-[var(--nido-border)] p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Scale className="w-4 h-4 text-[var(--nido-sage)]" />
              <h3 className="text-base font-semibold">Peso y evolución</h3>
            </div>
            <p className="text-xs text-[var(--nido-text-muted)] mt-0.5">
              Nacimiento: <strong className="tabular-nums">{family.birthWeightGrams} g</strong> · Último:{' '}
              <strong className="tabular-nums">{latestWeight} g</strong> (
              <span className="tabular-nums">
                {pctChange >= 0 ? '+' : ''}
                {pctChange.toFixed(1)}%
              </span>
              )
            </p>
          </div>
        </div>

        {weightLossAlert && (
          <div className="rounded-2xl bg-red-500/12 border border-red-500/35 p-3 text-xs font-semibold text-red-800 dark:text-red-200 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              La pérdida de peso supera el 10 % respecto al nacimiento. Consulta con tu pediatra o matrona para valorar las tomas.
            </span>
          </div>
        )}

        {hasRecoveredBirthWeight ? (
          <div className="rounded-2xl bg-[var(--nido-sage-soft)] p-3 text-xs font-medium text-[var(--nido-sage-strong)]">
            ✓ {family.babyName} ya ha recuperado el peso de nacimiento (habitual hacia los 10-15 días).
          </div>
        ) : (
          <p className="text-xs text-[var(--nido-text-muted)]">
            Es normal perder hasta un 7-10 % los primeros días y recuperar el peso al nacer hacia los 10-15 días.
          </p>
        )}

        {/* Responsive SVG Weight Chart */}
        {weightPoints.length > 1 && <WeightLineChart points={weightPoints} birthWeight={family.birthWeightGrams} />}

        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const g = Number(newWeight);
            if (Number.isNaN(g) || g < 400) return;
            setNewWeight('');
            await logQuickEvent(
              'weight',
              { weightGrams: g },
              { toastLabel: `Peso ${g} g guardado` }
            );
          }}
          className="flex items-center gap-2"
        >
          <input
            type="number"
            min={400}
            max={15000}
            value={newWeight}
            onChange={(e) => setNewWeight(e.target.value)}
            placeholder="Nuevo peso en g (ej. 3320)"
            className="flex-1 min-h-[46px] rounded-2xl bg-[var(--nido-bg)] border border-[var(--nido-border)] px-3.5 text-sm tabular-nums"
          />
          <button
            type="submit"
            className="min-h-[46px] px-4 rounded-2xl bg-[var(--nido-sage)] text-white text-sm font-semibold shrink-0"
          >
            Añadir
          </button>
        </form>
      </div>

      {/* TEMPERATURE & JAUNDICE QUICK ROW */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="rounded-3xl bg-[var(--nido-surface)] border border-[var(--nido-border)] p-4 space-y-3">
          <div className="flex items-center gap-2">
            <Thermometer className="w-4 h-4 text-[var(--nido-sage)]" />
            <h3 className="text-sm font-semibold">Temperatura (°C)</h3>
          </div>
          {latestTemp && (
            <p className="text-xs text-[var(--nido-text-muted)]">
              Última: <strong className="tabular-nums">{String(latestTemp.details.tempC)} °C</strong> ({formatDateES(latestTemp.timestampMs)})
            </p>
          )}
          {lowTempWarning && (
            <div className="rounded-2xl bg-amber-500/12 border border-amber-500/40 p-3 text-xs font-semibold text-amber-900 dark:text-amber-200 leading-relaxed">
              Temperatura baja. Abrígalo, haz piel con piel y vuelve a medirla en 30 min; si sigue baja o lo ves decaído, consulta.
            </div>
          )}
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const val = Number(newTemp.replace(',', '.'));
              if (Number.isNaN(val) || val < 34 || val > 42.5) return;
              setNewTemp('');
              await logQuickEvent(
                'temperature',
                { tempC: val },
                { toastLabel: `Temperatura ${val} °C guardada` }
              );
            }}
            className="flex items-center gap-2"
          >
            <input
              type="number"
              step="0.1"
              min={34}
              max={42.5}
              value={newTemp}
              onChange={(e) => setNewTemp(e.target.value)}
              placeholder="Ej. 36.8"
              className="flex-1 min-h-[44px] rounded-xl bg-[var(--nido-bg)] border border-[var(--nido-border)] px-3 text-sm tabular-nums"
            />
            <button
              type="submit"
              className="min-h-[44px] px-3.5 rounded-xl bg-[var(--nido-sage)] text-white text-xs font-semibold"
            >
              Guardar
            </button>
          </form>
        </div>

        <div className="rounded-3xl bg-[var(--nido-surface)] border border-[var(--nido-border)] p-4 flex flex-col justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold">Ictericia (tono amarillo)</h3>
            <p className="text-xs text-[var(--nido-text-muted)] mt-1 leading-relaxed">
              Si ves piel u ojos amarillos, apúntalo en un toque. Si aumenta o come poco, consulta.
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              logQuickEvent(
                'jaundice',
                { observed: true },
                { toastLabel: 'Ictericia registrada' }
              )
            }
            className="w-full min-h-[46px] rounded-2xl bg-amber-500/15 border border-amber-500/40 text-amber-900 dark:text-amber-100 text-sm font-semibold"
          >
            🟡 Piel u ojos amarillos
          </button>
        </div>
      </div>

      {/* BABY SUPPLEMENTS, MEDICATIONS (NO DOUBLE DOSE) & APPOINTMENTS / MADRID CALENDAR */}
      <div className="rounded-3xl bg-[var(--nido-surface)] border border-[var(--nido-border)] p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Calendar className="w-4 h-4 text-[var(--nido-sage)]" />
            <h3 className="text-base font-semibold">Medicación y citas</h3>
          </div>
          <button
            type="button"
            onClick={() => setShowAddSched(!showAddSched)}
            className="min-h-[40px] px-3 rounded-xl bg-[var(--nido-surface-muted)] text-xs font-semibold flex items-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" />
            Añadir
          </button>
        </div>

        {showAddSched && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!schedTitle.trim()) return;
              const parsedInterval = Number(schedIntervalHours);
              await addSchedule({
                target: 'bebe',
                kind: schedKind,
                title: schedTitle.trim(),
                timeHHMM: schedTime,
                ...(schedKind === 'cita' ? { dateISO: schedDate, completed: false, category: 'general' as const } : {}),
                ...(schedKind === 'cita' && schedNotes.trim() ? { notes: schedNotes.trim() } : {}),
                ...(schedKind !== 'cita' && schedDosage.trim() ? { dosage: schedDosage.trim() } : {}),
                ...(schedKind !== 'cita' && Number.isFinite(parsedInterval) && parsedInterval > 0
                  ? { intervalHours: parsedInterval }
                  : {}),
                enabled: true,
              });
              setSchedTitle('');
              setSchedDosage('');
              setSchedIntervalHours('');
              setSchedNotes('');
              setShowAddSched(false);
            }}
            className="space-y-2.5 rounded-2xl bg-[var(--nido-bg)] p-3.5"
          >
            <div className="grid grid-cols-3 gap-1.5">
              {[
                { id: 'cita' as const, label: 'Cita / Vacuna' },
                { id: 'suplemento' as const, label: 'Suplemento' },
                { id: 'medicacion' as const, label: 'Medicación' },
              ].map((k) => (
                <button
                  key={k.id}
                  type="button"
                  onClick={() => setSchedKind(k.id)}
                  className={`min-h-[40px] rounded-xl border text-xs font-semibold ${
                    schedKind === k.id
                      ? 'border-[var(--nido-sage)] bg-[var(--nido-sage-soft)]'
                      : 'border-[var(--nido-border)]'
                  }`}
                >
                  {k.label}
                </button>
              ))}
            </div>
            <input
              type="text"
              required
              value={schedTitle}
              onChange={(e) => setSchedTitle(e.target.value)}
              placeholder={
                schedKind === 'cita'
                  ? 'Ej. Prueba del talón / Pediatra 15 días'
                  : schedKind === 'medicacion'
                    ? 'Ej. Paracetamol gotas'
                    : 'Ej. Vitamina D'
              }
              className="w-full min-h-[44px] rounded-xl bg-[var(--nido-surface)] border border-[var(--nido-border)] px-3 text-sm"
            />
            <div className="grid grid-cols-2 gap-2">
              {schedKind === 'cita' ? (
                <input
                  type="date"
                  value={schedDate}
                  onChange={(e) => setSchedDate(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl bg-[var(--nido-surface)] border border-[var(--nido-border)] px-3 text-sm"
                />
              ) : (
                <input
                  type="text"
                  value={schedDosage}
                  onChange={(e) => setSchedDosage(e.target.value)}
                  placeholder="Dosis que te pautaron"
                  className="w-full min-h-[44px] rounded-xl bg-[var(--nido-surface)] border border-[var(--nido-border)] px-3 text-sm"
                />
              )}
              <input
                type="time"
                value={schedTime}
                onChange={(e) => setSchedTime(e.target.value)}
                className="w-full min-h-[44px] rounded-xl bg-[var(--nido-surface)] border border-[var(--nido-border)] px-3 text-sm"
              />
            </div>
            {schedKind === 'cita' ? (
              <input
                type="text"
                maxLength={240}
                value={schedNotes}
                onChange={(e) => setSchedNotes(e.target.value)}
                placeholder="Notas (opcional: lugar, vacunas, dudas...)"
                className="w-full min-h-[42px] rounded-xl bg-[var(--nido-surface)] border border-[var(--nido-border)] px-3 text-xs"
              />
            ) : (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-[11px] text-[var(--nido-text-muted)]">
                    Aviso si aún no han pasado (horas, opcional):
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={72}
                    step="0.5"
                    value={schedIntervalHours}
                    onChange={(e) => setSchedIntervalHours(e.target.value)}
                    placeholder="Ej. 6"
                    className="w-20 min-h-[36px] rounded-xl bg-[var(--nido-surface)] border border-[var(--nido-border)] px-2.5 text-xs text-center tabular-nums"
                  />
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {[4, 6, 8, 12, 24].map((h) => (
                    <button
                      key={h}
                      type="button"
                      onClick={() => setSchedIntervalHours(String(h))}
                      className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold tabular-nums ${
                        schedIntervalHours === String(h)
                          ? 'border-[var(--nido-sage)] bg-[var(--nido-sage-soft)] text-[var(--nido-sage-strong)]'
                          : 'border-[var(--nido-border)] text-[var(--nido-text-muted)]'
                      }`}
                    >
                      Cada {h} h
                    </button>
                  ))}
                </div>
                <p className="text-[11px] text-[var(--nido-text-muted)]">
                  Tú escribes la dosis y el intervalo pautado por tu pediatra; Nido nunca calcula dosis.
                </p>
              </div>
            )}
            <button
              type="submit"
              className="w-full min-h-[44px] rounded-xl bg-[var(--nido-sage)] text-white text-sm font-semibold"
            >
              Guardar
            </button>
          </form>
        )}

        {/* Baby Meds & Supplements with Double-Dose Guard */}
        {babyMeds.length > 0 && (
          <div className="space-y-2">
            <p className="text-xs font-semibold text-[var(--nido-text-muted)] flex items-center gap-1.5">
              <Pill className="w-3.5 h-3.5 text-[var(--nido-sage)]" />
              Suplementos y medicación diaria
            </p>
            {babyMeds.map((m) => {
              const lastDose = getMedicationLastDose(events, m.id, m.title, m);
              return (
                <div
                  key={m.id}
                  className="rounded-2xl bg-[var(--nido-bg)] p-3 space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold">
                        {m.title}
                        {m.dosage ? ` · ${m.dosage}` : ''}
                      </p>
                      <p className="text-xs text-[var(--nido-text-muted)] mt-0.5 leading-snug">
                        {formatMedicationLastDoseText(m.title, lastDose, nowMs)}
                        {m.intervalHours ? ` · cada ${m.intervalHours} h` : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => deleteSchedule(m.id)}
                      aria-label="Eliminar medicación"
                      className="min-h-[36px] min-w-[36px] flex items-center justify-center text-[var(--nido-text-muted)] shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => updateSchedule(m.id, { enabled: !m.enabled })}
                      className="text-[11px] font-medium text-[var(--nido-text-muted)] underline"
                    >
                      {m.enabled ? 'Activa en Hoy' : 'Pausada (activar)'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleAttemptMedicationDose(m)}
                      className="min-h-[38px] px-3.5 rounded-xl bg-[var(--nido-sage)] text-white text-xs font-semibold active:scale-[0.98]"
                    >
                      Registrar dosis
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Appointments & Madrid Child Health / Vaccine Calendar */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <p className="text-xs font-semibold text-[var(--nido-text-muted)]">
              Citas, vacunas y calendario de salud (Madrid)
            </p>
            <button
              type="button"
              onClick={async () => {
                const { addedCount } = await seedMadridHealthCalendar();
                setCalendarFeedback(
                  addedCount > 0
                    ? `Añadidas ${addedCount} citas del calendario de Madrid.`
                    : 'El calendario de Madrid ya está cargado.'
                );
              }}
              className="min-h-[36px] px-3 rounded-xl bg-[var(--nido-sage-soft)] text-[var(--nido-sage-strong)] text-xs font-semibold"
            >
              Cargar calendario Madrid
            </button>
          </div>

          <p className="text-[11px] text-[var(--nido-text-muted)]">
            Confirma las fechas con tu centro de salud. Puedes editar o completar cada cita.
          </p>

          {calendarFeedback && (
            <div className="rounded-xl bg-[var(--nido-sage-soft)] px-3 py-2 text-xs font-medium text-[var(--nido-sage-strong)] flex items-center justify-between gap-2">
              <span>{calendarFeedback}</span>
              <button
                type="button"
                onClick={() => setCalendarFeedback(null)}
                aria-label="Cerrar aviso"
                className="min-h-[28px] min-w-[28px] flex items-center justify-center"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {appointments.length === 0 ? (
            <p className="text-xs text-[var(--nido-text-muted)]">
              Sin citas pendientes. Pulsa «Cargar calendario Madrid» para generar las revisiones y vacunas según su fecha de nacimiento.
            </p>
          ) : (
            appointments.map((c) => (
              <div
                key={c.id}
                className="flex items-start justify-between gap-2 rounded-2xl bg-[var(--nido-bg)] p-3"
              >
                <button
                  type="button"
                  onClick={() => toggleScheduleCompleted(c)}
                  className="flex items-start gap-3 flex-1 text-left min-w-0"
                >
                  <span
                    className={`mt-0.5 w-6 h-6 rounded-lg border flex items-center justify-center shrink-0 ${
                      c.completed
                        ? 'bg-[var(--nido-sage)] border-[var(--nido-sage)] text-white'
                        : 'border-[var(--nido-border)]'
                    }`}
                  >
                    {c.completed && <Check className="w-4 h-4" />}
                  </span>
                  <div className={`min-w-0 ${c.completed ? 'line-through opacity-60' : ''}`}>
                    <p className="text-sm font-semibold leading-snug">{c.title}</p>
                    <p className="text-xs text-[var(--nido-text-muted)] mt-0.5">
                      {c.dateISO ?? ''} {c.timeHHMM ? `· ${c.timeHHMM}` : ''}
                      {c.category === 'vacuna'
                        ? ' · Vacuna / inmunización'
                        : c.category === 'revision'
                          ? ' · Niño Sano'
                          : ''}
                    </p>
                    {c.notes && (
                      <p className="text-[11px] text-[var(--nido-text-muted)] mt-1 leading-relaxed">
                        {c.notes}
                      </p>
                    )}
                  </div>
                </button>
                <div className="flex items-center shrink-0">
                  <button
                    type="button"
                    onClick={() => openEditAppointment(c)}
                    aria-label="Editar cita"
                    className="min-h-[40px] min-w-[40px] flex items-center justify-center text-[var(--nido-text-muted)]"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteSchedule(c.id)}
                    aria-label="Eliminar cita"
                    className="min-h-[40px] min-w-[40px] flex items-center justify-center text-[var(--nido-text-muted)]"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* MILK STASH (BANCO DE LECHE) */}
      <div className="rounded-3xl bg-[var(--nido-surface)] border border-[var(--nido-border)] p-5 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Droplets className="w-4 h-4 text-[var(--nido-sage)]" />
            <h3 className="text-base font-semibold">Leche guardada</h3>
          </div>
          <span className="text-xs font-semibold tabular-nums text-[var(--nido-sage-strong)]">
            {availableMilk.reduce((acc, m) => acc + m.amountMl, 0)} ml disp.
          </span>
        </div>
        {availableMilk.length === 0 ? (
          <p className="text-xs text-[var(--nido-text-muted)]">
            Cuando registres una extracción en «Más → Sacaleches», aparecerá aquí con su fecha en nevera o congelador.
          </p>
        ) : (
          <div className="space-y-2">
            {availableMilk.map((m) => (
              <div
                key={m.id}
                className="flex items-center justify-between gap-2 rounded-2xl bg-[var(--nido-bg)] p-3"
              >
                <div>
                  <p className="text-sm font-semibold tabular-nums">
                    {m.amountMl} ml · {m.storage === 'nevera' ? 'Nevera' : 'Congelador'}
                  </p>
                  <p className="text-xs text-[var(--nido-text-muted)]">
                    {formatFullDateTimeES(m.pumpedAtMs)}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => updateMilkStashStatus(m.id, 'usada')}
                    className="min-h-[38px] px-3 rounded-xl bg-[var(--nido-sage-soft)] text-[var(--nido-sage-strong)] text-xs font-semibold"
                  >
                    Usada
                  </button>
                  <button
                    type="button"
                    onClick={() => updateMilkStashStatus(m.id, 'descartada')}
                    className="min-h-[38px] px-2.5 rounded-xl bg-[var(--nido-surface-muted)] text-xs text-[var(--nido-text-muted)]"
                  >
                    Quitar
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* TELÉFONOS ÚTILES (AL LADO DE URGENCIAS) */}
      <div className="rounded-3xl bg-[var(--nido-surface)] border border-[var(--nido-border)] p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Phone className="w-4 h-4 text-[var(--nido-sage)]" />
            <h3 className="text-base font-semibold">Teléfonos útiles</h3>
          </div>
          <button
            type="button"
            onClick={() => {
              if (!editingPhones) {
                setPhoneForm({
                  pediatra: phones.pediatra ?? '',
                  centroSalud: phones.centroSalud ?? '',
                  matrona: phones.matrona ?? '',
                  urgenciasHospital: phones.urgenciasHospital ?? '',
                });
              }
              setEditingPhones((prev) => !prev);
            }}
            className="min-h-[38px] px-3 rounded-xl bg-[var(--nido-surface-muted)] text-xs font-semibold"
          >
            {editingPhones ? 'Cancelar' : 'Editar teléfonos'}
          </button>
        </div>

        {/* Fixed Emergency Numbers */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <a
            href="tel:112"
            className="min-h-[48px] rounded-2xl bg-red-600 text-white px-3.5 py-2.5 flex items-center justify-between gap-2 font-semibold text-xs"
          >
            <span>Emergencias (112)</span>
            <span className="flex items-center gap-1 font-bold tabular-nums">
              <Phone className="w-3.5 h-3.5" />
              112
            </span>
          </a>
          <a
            href="tel:915620420"
            className="min-h-[48px] rounded-2xl bg-amber-500/15 border border-amber-500/35 text-amber-950 dark:text-amber-100 px-3.5 py-2.5 flex items-center justify-between gap-2 font-semibold text-xs"
          >
            <span className="leading-tight">Toxicología (24 h)</span>
            <span className="flex items-center gap-1 font-bold tabular-nums shrink-0">
              <Phone className="w-3.5 h-3.5" />
              91 562 04 20
            </span>
          </a>
        </div>

        {editingPhones ? (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await updateUsefulPhones(phoneForm);
              setEditingPhones(false);
            }}
            className="space-y-2.5 pt-1"
          >
            {familyPhoneRows.map((row) => (
              <div key={row.key}>
                <label className="block text-[11px] text-[var(--nido-text-muted)] mb-1">
                  {row.label}
                </label>
                <input
                  type="tel"
                  value={phoneForm[row.key] ?? ''}
                  onChange={(e) =>
                    setPhoneForm((prev) => ({ ...prev, [row.key]: e.target.value }))
                  }
                  placeholder={row.placeholder}
                  className="w-full min-h-[44px] rounded-xl bg-[var(--nido-bg)] border border-[var(--nido-border)] px-3 text-sm tabular-nums"
                />
              </div>
            ))}
            <button
              type="submit"
              className="w-full min-h-[46px] rounded-xl bg-[var(--nido-sage)] text-white text-sm font-semibold"
            >
              Guardar teléfonos
            </button>
          </form>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {familyPhoneRows.map((row) => {
              const rawVal = phones[row.key]?.trim() ?? '';
              const telHref = rawVal.replace(/[^\d+]/g, '');
              return rawVal && telHref ? (
                <a
                  key={row.key}
                  href={`tel:${telHref}`}
                  className="min-h-[48px] rounded-2xl bg-[var(--nido-bg)] border border-[var(--nido-border)] px-3.5 py-2 flex items-center justify-between gap-2 text-xs"
                >
                  <span className="font-semibold">{row.label}</span>
                  <span className="text-[var(--nido-sage-strong)] font-semibold tabular-nums flex items-center gap-1">
                    <Phone className="w-3.5 h-3.5" />
                    {rawVal}
                  </span>
                </a>
              ) : (
                <button
                  key={row.key}
                  type="button"
                  onClick={() => {
                    setPhoneForm({
                      pediatra: phones.pediatra ?? '',
                      centroSalud: phones.centroSalud ?? '',
                      matrona: phones.matrona ?? '',
                      urgenciasHospital: phones.urgenciasHospital ?? '',
                    });
                    setEditingPhones(true);
                  }}
                  className="min-h-[48px] rounded-2xl bg-[var(--nido-bg)]/60 border border-dashed border-[var(--nido-border)] px-3.5 py-2 flex items-center justify-between gap-2 text-xs text-[var(--nido-text-muted)]"
                >
                  <span>{row.label}</span>
                  <span>+ Añadir</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* ¿CUÁNDO IR A URGENCIAS? */}
      <div className="rounded-3xl bg-red-500/8 border border-red-500/30 p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-red-800 dark:text-red-200">
            <ShieldAlert className="w-5 h-5 shrink-0" />
            <h3 className="text-base font-bold">¿Cuándo ir a urgencias?</h3>
          </div>
          <button
            type="button"
            onClick={() => setShowEmergencySigns(!showEmergencySigns)}
            className="text-xs font-semibold text-red-700 dark:text-red-300 underline"
          >
            {showEmergencySigns ? 'Ocultar lista' : 'Ver señales'}
          </button>
        </div>

        {showEmergencySigns && (
          <ul className="space-y-1.5 text-xs text-[var(--nido-text)] leading-relaxed">
            {BABY_EMERGENCY_SIGNS.map((sign, i) => (
              <li key={i}>• {sign}</li>
            ))}
          </ul>
        )}

        <a
          href="tel:112"
          className="w-full min-h-[50px] rounded-2xl bg-red-600 text-white font-semibold text-sm flex items-center justify-center gap-2"
        >
          <Phone className="w-4 h-4" />
          Llamar al 112 (Urgencias)
        </a>

        <p className="text-[11px] text-[var(--nido-text-muted)] leading-relaxed">
          Esta app es orientativa y no sustituye la valoración de tu pediatra, matrona o médico. Ante cualquier duda, consulta.
        </p>
      </div>

      {/* MODAL: PREPARAR VISITA AL PEDIATRA */}
      {showVisitPrep && visitReport && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-xs pt-[max(0.75rem,env(safe-area-inset-top))]"
          onClick={() => setShowVisitPrep(false)}
        >
          <div
            className="w-full max-w-lg rounded-t-3xl sm:rounded-3xl bg-[var(--nido-surface)] text-[var(--nido-text)] border border-[var(--nido-border)] p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] space-y-4 max-h-[calc(100dvh-max(0.75rem,env(safe-area-inset-top))-0.5rem)] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setShowVisitPrep(false)}
                aria-label="Cerrar"
                className="min-h-[44px] min-w-[44px] px-3 rounded-xl bg-[var(--nido-surface-muted)] border border-[var(--nido-border)] text-xs font-semibold flex items-center gap-1 shrink-0"
              >
                <X className="w-4 h-4" />
                <span>Cerrar</span>
              </button>
              <div className="min-w-0">
                <h3 className="text-base font-bold truncate">Resumen para el pediatra</h3>
                <p className="text-[11px] text-[var(--nido-text-muted)] truncate">
                  {loadingVisitData
                    ? 'Cargando registros anteriores del periodo...'
                    : `${visitReport.sinceLabel} (${visitReport.daysSpan} d)`}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="rounded-2xl bg-[var(--nido-bg)] p-3">
                <p className="text-[var(--nido-text-muted)]">Último peso / talla</p>
                <p className="text-sm font-bold tabular-nums mt-0.5">
                  {visitReport.latestWeightGrams} g
                  {visitReport.latestHeightCm ? ` · ${visitReport.latestHeightCm} cm` : ''}
                </p>
              </div>
              <div className="rounded-2xl bg-[var(--nido-bg)] p-3">
                <p className="text-[var(--nido-text-muted)]">Media de tomas</p>
                <p className="text-sm font-bold tabular-nums mt-0.5">
                  {visitReport.avgFeedsPerDay} tomas/día
                </p>
              </div>
              <div className="rounded-2xl bg-[var(--nido-bg)] p-3">
                <p className="text-[var(--nido-text-muted)]">Media de pañales</p>
                <p className="text-sm font-bold tabular-nums mt-0.5">
                  {visitReport.avgWetPerDay} pis · {visitReport.avgPoopPerDay} caca/d
                </p>
              </div>
              <div className="rounded-2xl bg-[var(--nido-bg)] p-3">
                <p className="text-[var(--nido-text-muted)]">Sueño medio</p>
                <p className="text-sm font-bold tabular-nums mt-0.5">
                  {visitReport.avgSleepHoursPerDay} h/día
                </p>
              </div>
            </div>

            <div className="rounded-2xl bg-[var(--nido-bg)] p-3.5 space-y-1.5 text-xs">
              <p className="font-semibold">Temperaturas y medicación</p>
              <p className="text-[var(--nido-text-muted)]">
                {visitReport.temperatures.count === 0
                  ? 'Sin temperaturas registradas en el periodo.'
                  : `${visitReport.temperatures.count} registros · mín ${visitReport.temperatures.minC} °C · máx ${visitReport.temperatures.maxC} °C · última ${visitReport.temperatures.latestC} °C`}
              </p>
              {visitReport.activeMeds.length > 0 && (
                <ul className="space-y-1 pt-1">
                  {visitReport.activeMeds.map((m, idx) => (
                    <li key={idx}>
                      • <strong>{m.title}</strong>
                      {m.dosage ? ` (${m.dosage})` : ''}: {m.lastDoseText}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {visitReport.alertsInPeriod.length > 0 && (
              <div className="rounded-2xl bg-amber-500/12 border border-amber-500/35 p-3.5 space-y-1 text-xs">
                <p className="font-semibold text-amber-900 dark:text-amber-200">
                  Alertas registradas
                </p>
                {visitReport.alertsInPeriod.map((al, i) => (
                  <p key={i}>• {al}</p>
                ))}
              </div>
            )}

            <div className="rounded-2xl bg-[var(--nido-bg)] p-3.5 space-y-1.5 text-xs">
              <p className="font-semibold">
                Preguntas pendientes ({visitReport.pendingQuestions.length})
              </p>
              {visitReport.pendingQuestions.length === 0 ? (
                <p className="text-[var(--nido-text-muted)]">No hay preguntas pendientes.</p>
              ) : (
                visitReport.pendingQuestions.map((q) => (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => togglePediatricQuestionAnswered(q)}
                    className="w-full text-left flex items-start gap-2 py-1"
                  >
                    <span className="mt-0.5 w-4 h-4 rounded border border-[var(--nido-border)] shrink-0" />
                    <span>{q.text}</span>
                  </button>
                ))
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => exportPediatricVisitPdf(family, visitReport)}
                className="min-h-[48px] rounded-2xl bg-[var(--nido-surface-muted)] border border-[var(--nido-border)] font-semibold text-sm flex items-center justify-center gap-2"
              >
                <FileDown className="w-4 h-4 text-[var(--nido-sage)]" />
                Exportar PDF
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowVisitPrep(false);
                  setVisitDateTime(toDatetimeLocalValue(Date.now()));
                  setVisitWeightGrams('');
                  setVisitHeightCm('');
                  setVisitNotes('');
                  setShowSaveVisitForm(true);
                }}
                className="min-h-[48px] rounded-2xl bg-[var(--nido-sage)] text-white font-semibold text-sm"
              >
                Guardar revisión realizada
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: SAVE PEDIATRIC VISIT */}
      {showSaveVisitForm && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-xs pt-[max(0.75rem,env(safe-area-inset-top))]"
          onClick={() => setShowSaveVisitForm(false)}
        >
          <div
            className="w-full max-w-lg rounded-t-3xl sm:rounded-3xl bg-[var(--nido-surface)] text-[var(--nido-text)] border border-[var(--nido-border)] p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] space-y-4 max-h-[calc(100dvh-max(0.75rem,env(safe-area-inset-top))-0.5rem)] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setShowSaveVisitForm(false)}
                aria-label="Cerrar"
                className="min-h-[44px] min-w-[44px] px-3 rounded-xl bg-[var(--nido-surface-muted)] border border-[var(--nido-border)] text-xs font-semibold flex items-center gap-1 shrink-0"
              >
                <X className="w-4 h-4" />
                <span>Cerrar</span>
              </button>
              <h3 className="text-base font-bold truncate">Registrar revisión al pediatra</h3>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const ms = new Date(visitDateTime).getTime() || Date.now();
                const w = Number(visitWeightGrams);
                const h = Number(visitHeightCm.replace(',', '.'));
                setShowSaveVisitForm(false);
                await savePediatricVisit({
                  visitAtMs: ms,
                  ...(Number.isFinite(w) && w >= 400 ? { weightGrams: Math.round(w) } : {}),
                  ...(Number.isFinite(h) && h >= 20 ? { heightCm: Number(h.toFixed(1)) } : {}),
                  ...(visitNotes.trim() ? { notes: visitNotes.trim() } : {}),
                });
              }}
              className="space-y-3"
            >
              <div>
                <label className="block text-xs text-[var(--nido-text-muted)] mb-1">
                  Fecha y hora
                </label>
                <input
                  type="datetime-local"
                  value={visitDateTime}
                  onChange={(e) => setVisitDateTime(e.target.value)}
                  className="w-full min-h-[46px] rounded-xl bg-[var(--nido-bg)] border border-[var(--nido-border)] px-3 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs text-[var(--nido-text-muted)] mb-1">
                    Peso (gramos)
                  </label>
                  <input
                    type="number"
                    min={400}
                    max={25000}
                    value={visitWeightGrams}
                    onChange={(e) => setVisitWeightGrams(e.target.value)}
                    placeholder="Ej. 3650"
                    className="w-full min-h-[46px] rounded-xl bg-[var(--nido-bg)] border border-[var(--nido-border)] px-3 text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[var(--nido-text-muted)] mb-1">
                    Talla (cm)
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min={25}
                    max={120}
                    value={visitHeightCm}
                    onChange={(e) => setVisitHeightCm(e.target.value)}
                    placeholder="Ej. 52.5"
                    className="w-full min-h-[46px] rounded-xl bg-[var(--nido-bg)] border border-[var(--nido-border)] px-3 text-sm tabular-nums"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs text-[var(--nido-text-muted)] mb-1">
                  Indicaciones / notas del pediatra
                </label>
                <textarea
                  rows={3}
                  maxLength={1000}
                  value={visitNotes}
                  onChange={(e) => setVisitNotes(e.target.value)}
                  placeholder="Ej. Todo bien, seguir con lactancia a demanda y próxima revisión al mes."
                  className="w-full rounded-xl bg-[var(--nido-bg)] border border-[var(--nido-border)] p-3 text-sm"
                />
              </div>
              <button
                type="submit"
                className="w-full min-h-[50px] rounded-2xl bg-[var(--nido-sage)] text-white font-semibold"
              >
                Guardar revisión
              </button>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: EDIT APPOINTMENT */}
      {editingAppt && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-xs pt-[max(0.75rem,env(safe-area-inset-top))]"
          onClick={() => setEditingAppt(null)}
        >
          <div
            className="w-full max-w-lg rounded-t-3xl sm:rounded-3xl bg-[var(--nido-surface)] text-[var(--nido-text)] border border-[var(--nido-border)] p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] space-y-4 max-h-[calc(100dvh-max(0.75rem,env(safe-area-inset-top))-0.5rem)] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setEditingAppt(null)}
                aria-label="Cerrar"
                className="min-h-[44px] min-w-[44px] px-3 rounded-xl bg-[var(--nido-surface-muted)] border border-[var(--nido-border)] text-xs font-semibold flex items-center gap-1 shrink-0"
              >
                <X className="w-4 h-4" />
                <span>Cerrar</span>
              </button>
              <h3 className="text-base font-bold truncate">Editar cita</h3>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!editApptTitle.trim()) return;
                const target = editingAppt;
                setEditingAppt(null);
                await updateSchedule(target.id, {
                  title: editApptTitle.trim(),
                  dateISO: editApptDate,
                  timeHHMM: editApptTime,
                  notes: editApptNotes.trim(),
                });
              }}
              className="space-y-3"
            >
              <input
                type="text"
                required
                value={editApptTitle}
                onChange={(e) => setEditApptTitle(e.target.value)}
                className="w-full min-h-[46px] rounded-xl bg-[var(--nido-bg)] border border-[var(--nido-border)] px-3 text-sm"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="date"
                  value={editApptDate}
                  onChange={(e) => setEditApptDate(e.target.value)}
                  className="w-full min-h-[46px] rounded-xl bg-[var(--nido-bg)] border border-[var(--nido-border)] px-3 text-sm"
                />
                <input
                  type="time"
                  value={editApptTime}
                  onChange={(e) => setEditApptTime(e.target.value)}
                  className="w-full min-h-[46px] rounded-xl bg-[var(--nido-bg)] border border-[var(--nido-border)] px-3 text-sm"
                />
              </div>
              <textarea
                rows={3}
                maxLength={240}
                value={editApptNotes}
                onChange={(e) => setEditApptNotes(e.target.value)}
                placeholder="Notas de la cita"
                className="w-full rounded-xl bg-[var(--nido-bg)] border border-[var(--nido-border)] p-3 text-xs"
              />
              <button
                type="submit"
                className="w-full min-h-[50px] rounded-2xl bg-[var(--nido-sage)] text-white font-semibold"
              >
                Guardar cambios
              </button>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: DOUBLE-DOSE WARNING CONFIRMATION */}
      {pendingEarlyMed && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-xs pt-[max(0.75rem,env(safe-area-inset-top))]"
          onClick={() => setPendingEarlyMed(null)}
        >
          <div
            className="w-full max-w-lg rounded-t-3xl sm:rounded-3xl bg-[var(--nido-surface)] text-[var(--nido-text)] border border-[var(--nido-border)] p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setPendingEarlyMed(null)}
                aria-label="Cerrar"
                className="min-h-[44px] min-w-[44px] px-3 rounded-xl bg-[var(--nido-surface-muted)] border border-[var(--nido-border)] text-xs font-semibold flex items-center gap-1 shrink-0"
              >
                <X className="w-4 h-4" />
                <span>Cerrar</span>
              </button>
              <h3 className="text-base font-bold truncate">Posible doble dosis</h3>
            </div>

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
        </div>
      )}
    </div>
  );
};

const WeightLineChart: React.FC<{
  points: { id: string; ms: number; grams: number }[];
  birthWeight: number;
}> = ({ points, birthWeight }) => {
  const width = 320;
  const height = 120;
  const padX = 16;
  const padY = 16;

  const minG = Math.min(birthWeight, ...points.map((p) => p.grams)) - 100;
  const maxG = Math.max(birthWeight, ...points.map((p) => p.grams)) + 100;
  const range = Math.max(100, maxG - minG);

  const coords = points.map((p, idx) => {
    const x =
      points.length === 1
        ? width / 2
        : padX + (idx / (points.length - 1)) * (width - padX * 2);
    const y = height - padY - ((p.grams - minG) / range) * (height - padY * 2);
    return { x, y, grams: p.grams };
  });

  const pathD = coords
    .map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
    .join(' ');

  const birthY = height - padY - ((birthWeight - minG) / range) * (height - padY * 2);

  return (
    <div className="w-full overflow-hidden rounded-2xl bg-[var(--nido-bg)] p-2">
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-28" role="img" aria-label="Gráfica de peso">
        <line
          x1={padX}
          y1={birthY}
          x2={width - padX}
          y2={birthY}
          stroke="currentColor"
          strokeDasharray="4 4"
          className="text-[var(--nido-border)]"
          strokeWidth="1.5"
        />
        <path
          d={pathD}
          fill="none"
          stroke="var(--nido-sage)"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {coords.map((c, idx) => (
          <g key={idx}>
            <circle cx={c.x} cy={c.y} r="4.5" fill="var(--nido-sage)" />
            <text
              x={c.x}
              y={Math.max(12, c.y - 8)}
              textAnchor="middle"
              fontSize="9"
              fill="currentColor"
              className="text-[var(--nido-text-muted)] tabular-nums"
            >
              {c.grams}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
};
