import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  Check,
  Droplets,
  Phone,
  Plus,
  Scale,
  ShieldAlert,
  Thermometer,
  Trash2,
} from 'lucide-react';
import { useNido } from '@/src/contexts/NidoContext';
import {
  formatDateES,
  formatFullDateTimeES,
  getMadridDateKey,
} from '@/src/lib/clinical';
import { BABY_EMERGENCY_SIGNS } from '@/src/types/nido';
import { MedicalReportsSection } from '@/src/components/MedicalReportsSection';

export const SaludView: React.FC = () => {
  const {
    family,
    dayOfLife,
    events,
    milkStash,
    updateMilkStashStatus,
    schedules,
    addSchedule,
    toggleScheduleTakenToday,
    toggleScheduleCompleted,
    deleteSchedule,
    logQuickEvent,
  } = useNido();

  const [newWeight, setNewWeight] = useState('');
  const [newTemp, setNewTemp] = useState('');
  const [showEmergencyScreen, setShowEmergencyScreen] = useState(false);

  // Add appointment or baby med
  const [showAddSched, setShowAddSched] = useState(false);
  const [schedKind, setSchedKind] = useState<'suplemento' | 'medicacion' | 'cita'>('cita');
  const [schedTitle, setSchedTitle] = useState('');
  const [schedDate, setSchedDate] = useState(() => getMadridDateKey(Date.now()));
  const [schedTime, setSchedTime] = useState('10:00');
  const [schedDosage, setSchedDosage] = useState('');

  const weightPoints = useMemo(() => {
    if (!family) return [];
    const birthMs = new Date(family.birthDateTime).getTime();
    const logged = events
      .filter((e) => e.type === 'weight')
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
  }, [family, events]);

  if (!family) return null;

  const todayKey = getMadridDateKey(Date.now());
  const latestWeight = weightPoints[weightPoints.length - 1]?.grams ?? family.birthWeightGrams;
  const pctChange = ((latestWeight - family.birthWeightGrams) / family.birthWeightGrams) * 100;
  const hasRecoveredBirthWeight =
    weightPoints.length > 1 &&
    weightPoints.slice(1).some((p) => p.grams >= family.birthWeightGrams);
  const weightLossAlert = pctChange <= -10;

  const latestTemp = events.find((e) => e.type === 'temperature');
  const tempVal = latestTemp ? Number(latestTemp.details.tempC ?? 0) : null;
  const feverEmergency = tempVal !== null && tempVal >= 38 && dayOfLife < 90;

  const availableMilk = milkStash.filter((m) => m.status === 'disponible');
  const babyMeds = schedules.filter((s) => s.target === 'bebe' && s.kind !== 'cita');
  const appointments = schedules
    .filter((s) => s.kind === 'cita')
    .sort((a, b) => (a.dateISO ?? '').localeCompare(b.dateISO ?? ''));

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

      {/* BABY SUPPLEMENTS, MEDS & APPOINTMENTS */}
      <div className="rounded-3xl bg-[var(--nido-surface)] border border-[var(--nido-border)] p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Calendar className="w-4 h-4 text-[var(--nido-sage)]" />
            <h3 className="text-base font-semibold">Suplementos y citas</h3>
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
              await addSchedule({
                target: 'bebe',
                kind: schedKind,
                title: schedTitle.trim(),
                timeHHMM: schedTime,
                ...(schedKind === 'cita' ? { dateISO: schedDate, completed: false } : {}),
                ...(schedDosage.trim() ? { dosage: schedDosage.trim() } : {}),
                enabled: true,
              });
              setSchedTitle('');
              setSchedDosage('');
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
                  : 'Ej. Vitamina D 400 UI'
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
                  placeholder="Dosis (ej. 6 gotas)"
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
            <button
              type="submit"
              className="w-full min-h-[44px] rounded-xl bg-[var(--nido-sage)] text-white text-sm font-semibold"
            >
              Guardar
            </button>
          </form>
        )}

        {/* Baby Meds */}
        {babyMeds.length > 0 && (
          <div className="space-y-2">
            <p className="text-xs font-semibold text-[var(--nido-text-muted)]">
              Suplementos y medicación diaria
            </p>
            {babyMeds.map((m) => {
              const taken = m.lastTakenDateKey === todayKey;
              return (
                <div
                  key={m.id}
                  className="flex items-center justify-between gap-2 rounded-2xl bg-[var(--nido-bg)] p-3"
                >
                  <button
                    type="button"
                    onClick={() => toggleScheduleTakenToday(m)}
                    className="flex items-center gap-3 flex-1 text-left"
                  >
                    <span
                      className={`w-6 h-6 rounded-lg border flex items-center justify-center shrink-0 ${
                        taken
                          ? 'bg-[var(--nido-sage)] border-[var(--nido-sage)] text-white'
                          : 'border-[var(--nido-border)]'
                      }`}
                    >
                      {taken && <Check className="w-4 h-4" />}
                    </span>
                    <div>
                      <p className="text-sm font-semibold">{m.title}</p>
                      <p className="text-xs text-[var(--nido-text-muted)]">
                        {m.timeHHMM || ''} {m.dosage ? `· ${m.dosage}` : ''}
                      </p>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteSchedule(m.id)}
                    aria-label="Eliminar"
                    className="min-h-[40px] min-w-[40px] flex items-center justify-center text-[var(--nido-text-muted)]"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {/* Appointments */}
        <div className="space-y-2">
          <p className="text-xs font-semibold text-[var(--nido-text-muted)]">
            Citas, prueba del talón y vacunas
          </p>
          {appointments.length === 0 ? (
            <p className="text-xs text-[var(--nido-text-muted)]">
              Sin citas pendientes. Añade revisiones para recibir recordatorio el día anterior.
            </p>
          ) : (
            appointments.map((c) => (
              <div
                key={c.id}
                className="flex items-center justify-between gap-2 rounded-2xl bg-[var(--nido-bg)] p-3"
              >
                <button
                  type="button"
                  onClick={() => toggleScheduleCompleted(c)}
                  className="flex items-center gap-3 flex-1 text-left"
                >
                  <span
                    className={`w-6 h-6 rounded-lg border flex items-center justify-center shrink-0 ${
                      c.completed
                        ? 'bg-[var(--nido-sage)] border-[var(--nido-sage)] text-white'
                        : 'border-[var(--nido-border)]'
                    }`}
                  >
                    {c.completed && <Check className="w-4 h-4" />}
                  </span>
                  <div className={c.completed ? 'line-through opacity-60' : ''}>
                    <p className="text-sm font-semibold">{c.title}</p>
                    <p className="text-xs text-[var(--nido-text-muted)]">
                      {c.dateISO ?? ''} {c.timeHHMM ? `· ${c.timeHHMM}` : ''}
                    </p>
                  </div>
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

      {/* ¿CUÁNDO IR A URGENCIAS? */}
      <div className="rounded-3xl bg-red-500/8 border border-red-500/30 p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-red-800 dark:text-red-200">
            <ShieldAlert className="w-5 h-5 shrink-0" />
            <h3 className="text-base font-bold">¿Cuándo ir a urgencias?</h3>
          </div>
          <button
            type="button"
            onClick={() => setShowEmergencyScreen(!showEmergencyScreen)}
            className="text-xs font-semibold text-red-700 dark:text-red-300 underline"
          >
            {showEmergencyScreen ? 'Ocultar lista' : 'Ver señales'}
          </button>
        </div>

        {(showEmergencyScreen || true) && (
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
