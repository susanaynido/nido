import React, { useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  HeartHandshake,
  Lock,
  Phone,
  Plus,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { useNido } from '@/src/contexts/NidoContext';
import {
  getMadridDateKey,
  getPostpartumGuidance,
} from '@/src/lib/clinical';
import { MAMA_RED_FLAGS, type MamaCheckin } from '@/src/types/nido';

const MOODS: { value: 1 | 2 | 3 | 4 | 5; emoji: string; label: string }[] = [
  { value: 1, emoji: '😢', label: 'Muy mal' },
  { value: 2, emoji: '😟', label: 'Baja' },
  { value: 3, emoji: '😐', label: 'Regular' },
  { value: 4, emoji: '🙂', label: 'Bien' },
  { value: 5, emoji: '😊', label: 'Muy bien' },
];

export const MamaView: React.FC = () => {
  const {
    family,
    dayOfLife,
    mamaCheckins,
    saveMamaCheckin,
    schedules,
    addSchedule,
    toggleScheduleTakenToday,
    deleteSchedule,
  } = useNido();

  const todayKey = getMadridDateKey(Date.now());
  const todayCheckin = mamaCheckins.find((c) => c.dateKey === todayKey);

  const [mood, setMood] = useState<1 | 2 | 3 | 4 | 5>(todayCheckin?.mood ?? 4);
  const [bleeding, setBleeding] = useState<MamaCheckin['bleeding']>(
    todayCheckin?.bleeding ?? 'escaso'
  );
  const [pain, setPain] = useState<MamaCheckin['pain']>(todayCheckin?.pain ?? 'leve');
  const [isPrivate, setIsPrivate] = useState<boolean>(todayCheckin?.isPrivate ?? false);
  const [showOptional, setShowOptional] = useState(false);

  const [sleepHours, setSleepHours] = useState('');
  const [breastIssues, setBreastIssues] = useState<string[]>([]);
  const [woundStatus, setWoundStatus] = useState('Bien / sin molestias');
  const [tempC, setTempC] = useState('');
  const [waterGlasses, setWaterGlasses] = useState('');
  const [pelvicFloor, setPelvicFloor] = useState(false);
  const [walk, setWalk] = useState(false);
  const [note, setNote] = useState('');
  const [redFlags, setRedFlags] = useState<string[]>([]);
  const [savedOk, setSavedOk] = useState(false);

  // Mother medication quick add
  const [medTitle, setMedTitle] = useState('');
  const [medTime, setMedTime] = useState('09:00');
  const [medDosage, setMedDosage] = useState('');
  const [showAddMed, setShowAddMed] = useState(false);

  const lowMoodAlert = useMemo(() => {
    const sorted = [...mamaCheckins].sort((a, b) => b.timestampMs - a.timestampMs);
    let consecutiveLow = 0;
    for (const c of sorted) {
      if (c.mood <= 2) consecutiveLow += 1;
      else break;
    }
    const lowAfter2Weeks = dayOfLife > 14 && sorted.slice(0, 3).some((c) => c.mood <= 2);
    return consecutiveLow >= 3 || lowAfter2Weeks;
  }, [mamaCheckins, dayOfLife]);

  if (!family) return null;

  const postpartumDay = dayOfLife;
  const tips = getPostpartumGuidance(
    postpartumDay,
    family.deliveryType,
    family.hadEpisiotomyOrTear
  );

  const hasTempFever = tempC !== '' && Number(tempC.replace(',', '.')) >= 38;
  const hasAnyRedFlag = redFlags.length > 0 || hasTempFever;

  const toggleBreastIssue = (issue: string) => {
    setBreastIssues((prev) =>
      prev.includes(issue) ? prev.filter((x) => x !== issue) : [...prev, issue]
    );
  };

  const toggleRedFlag = (id: string) => {
    setRedFlags((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleSaveCheckin = async () => {
    await saveMamaCheckin({
      dateKey: todayKey,
      timestampMs: Date.now(),
      mood,
      bleeding,
      pain,
      isPrivate,
      optional: {
        ...(sleepHours ? { sleepHours: Number(sleepHours) } : {}),
        ...(breastIssues.length ? { breasts: breastIssues } : {}),
        ...(woundStatus ? { woundStatus } : {}),
        ...(tempC ? { temperatureC: Number(tempC.replace(',', '.')) } : {}),
        ...(waterGlasses ? { waterGlasses: Number(waterGlasses) } : {}),
        pelvicFloor,
        walk,
        ...(note.trim() ? { note: note.trim() } : {}),
      },
      redFlags,
    });
    setSavedOk(true);
    window.setTimeout(() => setSavedOk(false), 3500);
  };

  const mamaMeds = schedules.filter((s) => s.target === 'mama' && s.kind !== 'cita');

  return (
    <div className="space-y-4 pb-6">
      {/* Header Card */}
      <div className="rounded-3xl bg-[var(--nido-sage-soft)] border border-[var(--nido-sage)]/25 p-4 flex items-center justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-[var(--nido-sage-strong)]">Recuperación de Mamá</p>
          <h2 className="font-serif-nido text-2xl font-semibold">
            Día {postpartumDay} de posparto
          </h2>
        </div>
        {todayCheckin && (
          <span className="text-xs font-semibold text-[var(--nido-sage-strong)] flex items-center gap-1">
            <Check className="w-4 h-4" />
            Hecho hoy
          </span>
        )}
      </div>

      {/* Emergency Red Flag Banner */}
      {hasAnyRedFlag && (
        <div className="rounded-3xl bg-red-500/15 border border-red-500/45 p-4 space-y-2.5">
          <div className="flex items-start gap-2.5">
            <ShieldAlert className="w-5 h-5 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold text-sm text-red-900 dark:text-red-100">
                Llama a tu matrona o acude a urgencias
              </p>
              <p className="text-xs text-red-800 dark:text-red-200 mt-0.5 leading-relaxed">
                Has marcado un signo que requiere valoración médica pronta (fiebre ≥ 38 °C o señal de alerta posparto).
              </p>
            </div>
          </div>
          <a
            href="tel:112"
            className="w-full min-h-[48px] rounded-2xl bg-red-600 text-white font-semibold text-sm flex items-center justify-center gap-2"
          >
            <Phone className="w-4 h-4" />
            Llamar al 112
          </a>
        </div>
      )}

      {/* Low Mood Warm Support Banner */}
      {lowMoodAlert && (
        <div className="rounded-3xl bg-amber-500/12 border border-amber-500/35 p-4 space-y-1.5">
          <p className="font-semibold text-sm">Cuidar de ti también es cuidar de tu bebé</p>
          <p className="text-xs text-[var(--nido-text-muted)] leading-relaxed">
            Llevas varios días con el ánimo bajo o más allá de las 2 primeras semanas. Habla con tu matrona o tu médico; pedir ayuda es cuidarte.
          </p>
        </div>
      )}

      {/* 20-Second Daily Check-In */}
      <div className="rounded-3xl bg-[var(--nido-surface)] border border-[var(--nido-border)] p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-semibold">Check-in rápido (20 s)</h3>
          <button
            type="button"
            onClick={() => setIsPrivate(!isPrivate)}
            className={`min-h-[38px] px-3 rounded-xl border text-xs font-medium flex items-center gap-1.5 ${
              isPrivate
                ? 'border-[var(--nido-sage)] bg-[var(--nido-sage-soft)] text-[var(--nido-sage-strong)]'
                : 'border-[var(--nido-border)] text-[var(--nido-text-muted)]'
            }`}
          >
            <Lock className="w-3.5 h-3.5" />
            <span>{isPrivate ? 'Privado (solo yo)' : 'Visible para pareja'}</span>
          </button>
        </div>

        {/* Row 1: Mood */}
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-[var(--nido-text-muted)]">Ánimo</p>
          <div className="grid grid-cols-5 gap-1.5">
            {MOODS.map((m) => (
              <button
                key={m.value}
                type="button"
                onClick={() => setMood(m.value)}
                aria-label={m.label}
                className={`min-h-[54px] rounded-2xl border flex flex-col items-center justify-center gap-0.5 ${
                  mood === m.value
                    ? 'border-[var(--nido-sage)] bg-[var(--nido-sage-soft)]'
                    : 'border-[var(--nido-border)]'
                }`}
              >
                <span className="text-2xl">{m.emoji}</span>
                <span className="text-[10px] font-medium">{m.label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Row 2: Bleeding */}
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-[var(--nido-text-muted)]">Sangrado (loquios)</p>
          <div className="grid grid-cols-3 gap-2">
            {(['escaso', 'moderado', 'abundante'] as const).map((b) => (
              <button
                key={b}
                type="button"
                onClick={() => setBleeding(b)}
                className={`min-h-[46px] rounded-2xl border text-sm font-semibold capitalize ${
                  bleeding === b
                    ? 'border-[var(--nido-sage)] bg-[var(--nido-sage-soft)] text-[var(--nido-sage-strong)]'
                    : 'border-[var(--nido-border)]'
                }`}
              >
                {b}
              </button>
            ))}
          </div>
        </div>

        {/* Row 3: Pain */}
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-[var(--nido-text-muted)]">Dolor</p>
          <div className="grid grid-cols-4 gap-2">
            {(['nada', 'leve', 'moderado', 'fuerte'] as const).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setPain(p)}
                className={`min-h-[46px] rounded-2xl border text-xs sm:text-sm font-semibold capitalize ${
                  pain === p
                    ? 'border-[var(--nido-sage)] bg-[var(--nido-sage-soft)] text-[var(--nido-sage-strong)]'
                    : 'border-[var(--nido-border)]'
                }`}
              >
                {p}
              </button>
            ))}
          </div>
        </div>

        {/* Optional Expandable Section */}
        <button
          type="button"
          onClick={() => setShowOptional(!showOptional)}
          className="w-full min-h-[44px] rounded-2xl bg-[var(--nido-surface-muted)] px-4 flex items-center justify-between text-xs font-semibold"
        >
          <span>Más detalles y signos de alarma (opcional)</span>
          {showOptional ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>

        {showOptional && (
          <div className="space-y-4 pt-1">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-[var(--nido-text-muted)] mb-1">
                  Horas de sueño
                </label>
                <input
                  type="number"
                  step="0.5"
                  min={0}
                  max={24}
                  value={sleepHours}
                  onChange={(e) => setSleepHours(e.target.value)}
                  placeholder="Ej. 5.5"
                  className="w-full min-h-[44px] rounded-xl bg-[var(--nido-bg)] border border-[var(--nido-border)] px-3 text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--nido-text-muted)] mb-1">
                  Temperatura (°C)
                </label>
                <input
                  type="number"
                  step="0.1"
                  min={34}
                  max={42}
                  value={tempC}
                  onChange={(e) => setTempC(e.target.value)}
                  placeholder="36.6"
                  className="w-full min-h-[44px] rounded-xl bg-[var(--nido-bg)] border border-[var(--nido-border)] px-3 text-sm tabular-nums"
                />
              </div>
            </div>

            <div>
              <p className="text-xs text-[var(--nido-text-muted)] mb-1.5">Pechos</p>
              <div className="flex flex-wrap gap-2">
                {['Grietas', 'Dolor', 'Zona roja y caliente', 'Ingurgitación'].map((b) => (
                  <button
                    key={b}
                    type="button"
                    onClick={() => toggleBreastIssue(b)}
                    className={`min-h-[40px] px-3 rounded-xl border text-xs font-medium ${
                      breastIssues.includes(b)
                        ? 'border-[var(--nido-sage)] bg-[var(--nido-sage-soft)] font-semibold'
                        : 'border-[var(--nido-border)]'
                    }`}
                  >
                    {b}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-[var(--nido-text-muted)] mb-1">
                  {family.deliveryType === 'cesarea' ? 'Cicatriz cesárea' : 'Periné'}
                </label>
                <input
                  type="text"
                  value={woundStatus}
                  onChange={(e) => setWoundStatus(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl bg-[var(--nido-bg)] border border-[var(--nido-border)] px-3 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--nido-text-muted)] mb-1">
                  Vasos de agua hoy
                </label>
                <input
                  type="number"
                  min={0}
                  max={25}
                  value={waterGlasses}
                  onChange={(e) => setWaterGlasses(e.target.value)}
                  placeholder="Ej. 6"
                  className="w-full min-h-[44px] rounded-xl bg-[var(--nido-bg)] border border-[var(--nido-border)] px-3 text-sm tabular-nums"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <label className="flex items-center justify-between min-h-[44px] rounded-xl bg-[var(--nido-bg)] px-3 text-xs cursor-pointer">
                <span>Suelo pélvico</span>
                <input
                  type="checkbox"
                  checked={pelvicFloor}
                  onChange={(e) => setPelvicFloor(e.target.checked)}
                  className="w-4 h-4 accent-[var(--nido-sage)]"
                />
              </label>
              <label className="flex items-center justify-between min-h-[44px] rounded-xl bg-[var(--nido-bg)] px-3 text-xs cursor-pointer">
                <span>Paseo</span>
                <input
                  type="checkbox"
                  checked={walk}
                  onChange={(e) => setWalk(e.target.checked)}
                  className="w-4 h-4 accent-[var(--nido-sage)]"
                />
              </label>
            </div>

            <div>
              <p className="text-xs font-semibold text-red-700 dark:text-red-300 mb-1.5">
                Signos de alarma (si aparece alguno, consulta de inmediato):
              </p>
              <div className="space-y-1.5">
                {MAMA_RED_FLAGS.map((rf) => (
                  <label
                    key={rf.id}
                    className="flex items-start gap-2.5 rounded-xl bg-[var(--nido-bg)] p-2.5 text-xs cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={redFlags.includes(rf.id)}
                      onChange={() => toggleRedFlag(rf.id)}
                      className="w-4 h-4 mt-0.5 accent-red-600 shrink-0"
                    />
                    <span className="leading-snug">{rf.label}</span>
                  </label>
                ))}
              </div>
            </div>

            <textarea
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Nota libre..."
              className="w-full rounded-xl bg-[var(--nido-bg)] border border-[var(--nido-border)] p-3 text-sm"
            />
          </div>
        )}

        <button
          type="button"
          onClick={handleSaveCheckin}
          className="w-full min-h-[52px] rounded-2xl bg-[var(--nido-sage)] text-white font-semibold text-base active:scale-[0.99]"
        >
          {savedOk ? '✓ Check-in guardado' : 'Guardar check-in de hoy'}
        </button>
      </div>

      {/* Mother Medications & Reminders */}
      <div className="rounded-3xl bg-[var(--nido-surface)] border border-[var(--nido-border)] p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-semibold">Medicación de Mamá</h3>
          <button
            type="button"
            onClick={() => setShowAddMed(!showAddMed)}
            className="min-h-[40px] px-3 rounded-xl bg-[var(--nido-surface-muted)] text-xs font-semibold flex items-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" />
            Añadir
          </button>
        </div>

        {showAddMed && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!medTitle.trim()) return;
              await addSchedule({
                target: 'mama',
                kind: 'medicacion',
                title: medTitle.trim(),
                timeHHMM: medTime,
                dosage: medDosage.trim() || undefined,
                enabled: true,
              });
              setMedTitle('');
              setMedDosage('');
              setShowAddMed(false);
            }}
            className="space-y-2.5 rounded-2xl bg-[var(--nido-bg)] p-3.5"
          >
            <input
              type="text"
              required
              value={medTitle}
              onChange={(e) => setMedTitle(e.target.value)}
              placeholder="Ej. Paracetamol 1 g / Hierro"
              className="w-full min-h-[44px] rounded-xl bg-[var(--nido-surface)] border border-[var(--nido-border)] px-3 text-sm"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="time"
                value={medTime}
                onChange={(e) => setMedTime(e.target.value)}
                className="w-full min-h-[44px] rounded-xl bg-[var(--nido-surface)] border border-[var(--nido-border)] px-3 text-sm"
              />
              <input
                type="text"
                value={medDosage}
                onChange={(e) => setMedDosage(e.target.value)}
                placeholder="Pauta (cada 8 h)"
                className="w-full min-h-[44px] rounded-xl bg-[var(--nido-surface)] border border-[var(--nido-border)] px-3 text-sm"
              />
            </div>
            <button
              type="submit"
              className="w-full min-h-[44px] rounded-xl bg-[var(--nido-sage)] text-white text-sm font-semibold"
            >
              Guardar recordatorio
            </button>
          </form>
        )}

        {mamaMeds.length === 0 ? (
          <p className="text-xs text-[var(--nido-text-muted)]">
            Añade aquí analgésicos o suplementos pautados para recibir recordatorios.
          </p>
        ) : (
          <div className="space-y-2">
            {mamaMeds.map((m) => {
              const takenToday = m.lastTakenDateKey === todayKey;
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
                        takenToday
                          ? 'bg-[var(--nido-sage)] border-[var(--nido-sage)] text-white'
                          : 'border-[var(--nido-border)]'
                      }`}
                    >
                      {takenToday && <Check className="w-4 h-4" />}
                    </span>
                    <div>
                      <p className="text-sm font-semibold">{m.title}</p>
                      <p className="text-xs text-[var(--nido-text-muted)]">
                        {m.timeHHMM ? `${m.timeHHMM}` : ''}{' '}
                        {m.dosage ? `· ${m.dosage}` : ''}
                      </p>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteSchedule(m.id)}
                    aria-label="Eliminar medicación"
                    className="min-h-[40px] min-w-[40px] flex items-center justify-center text-[var(--nido-text-muted)]"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Tailored Postpartum Tips */}
      <div className="rounded-3xl bg-[var(--nido-surface)] border border-[var(--nido-border)] p-5 space-y-2.5">
        <h3 className="text-base font-semibold">Consejos para hoy</h3>
        <ul className="space-y-2 text-xs text-[var(--nido-text-muted)] leading-relaxed">
          {tips.map((t, idx) => (
            <li key={idx}>• {t}</li>
          ))}
        </ul>
      </div>

      {/* Mental Health & Always-Accessible Crisis Help */}
      <div className="rounded-3xl bg-[var(--nido-surface)] border border-[var(--nido-border)] p-5 space-y-3">
        <div className="flex items-center gap-2">
          <HeartHandshake className="w-5 h-5 text-[var(--nido-sage)]" />
          <h3 className="text-base font-semibold">Salud emocional</h3>
        </div>
        <p className="text-xs text-[var(--nido-text-muted)] leading-relaxed">
          En las dos primeras semanas es muy habitual sentir «tristeza posparto» (llanto fácil, sensibilidad o agobio por los cambios hormonales y la falta de sueño). Si se alarga o sientes que no puedes sola, habla con tu matrona o médico.
        </p>
        <div className="rounded-2xl bg-red-500/10 border border-red-500/30 p-3.5 space-y-2.5">
          <p className="text-xs font-semibold text-red-900 dark:text-red-100 leading-snug">
            Si tienes pensamientos de hacerte daño a ti o al bebé, pide ayuda ahora:
          </p>
          <div className="grid grid-cols-2 gap-2">
            <a
              href="tel:024"
              className="min-h-[46px] rounded-xl bg-red-600 text-white font-semibold text-sm flex items-center justify-center gap-1.5"
            >
              <Phone className="w-4 h-4" />
              Llamar al 024
            </a>
            <a
              href="tel:112"
              className="min-h-[46px] rounded-xl border border-red-500/40 text-red-800 dark:text-red-200 font-semibold text-sm flex items-center justify-center gap-1.5"
            >
              <Phone className="w-4 h-4" />
              Urgencias 112
            </a>
          </div>
        </div>
      </div>
    </div>
  );
};
