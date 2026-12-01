import React, { useEffect, useState } from 'react';
import { Baby, KeyRound, LogOut, Sparkles } from 'lucide-react';
import { useNido } from '@/src/contexts/NidoContext';
import {
  formatFirestoreErrorMessage,
  parseDatetimeLocalToISO,
  toDatetimeLocalValue,
} from '@/src/lib/clinical';
import type { DeliveryType, FeedingType, ParentRole } from '@/src/types/nido';

export const OnboardingScreen: React.FC = () => {
  const { user, createFamily, joinFamily, signOut } = useNido();
  const [tab, setTab] = useState<'create' | 'join'>('create');

  // Personal identity
  const [myRole, setMyRole] = useState<ParentRole>('mama');
  const [myName, setMyName] = useState(user?.displayName || '');

  // Create family fields
  const [babyName, setBabyName] = useState('');
  const [birthDateTime, setBirthDateTime] = useState(() => toDatetimeLocalValue(Date.now()));
  const [birthWeightGrams, setBirthWeightGrams] = useState('3250');
  const [gestationalWeeks, setGestationalWeeks] = useState('39');
  const [feedingType, setFeedingType] = useState<FeedingType>('lactancia_materna');
  const [deliveryType, setDeliveryType] = useState<DeliveryType>('vaginal');
  const [hadEpisiotomyOrTear, setHadEpisiotomyOrTear] = useState(false);

  // Join family field
  const [inviteCode, setInviteCode] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Auto-fill invite code from URL (?codigo=NIDO1234)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('codigo');
    if (code) {
      setInviteCode(code.toUpperCase());
      setTab('join');
      setMyRole('papa');
    }
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!babyName.trim()) {
      setError('Escribe el nombre del bebé.');
      return;
    }
    const isoBirth = parseDatetimeLocalToISO(birthDateTime);
    if (!isoBirth) {
      setError('Introduce una fecha y hora de nacimiento válidas.');
      return;
    }
    const weight = Number(birthWeightGrams);
    if (!Number.isFinite(weight) || weight < 400 || weight > 7000) {
      setError('El peso al nacer debe estar entre 400 y 7000 g.');
      return;
    }
    const weeks = Number(gestationalWeeks);
    if (!Number.isFinite(weeks) || weeks < 22 || weeks > 44) {
      setError('Las semanas de gestación deben estar entre 22 y 44.');
      return;
    }
    setLoading(true);
    try {
      await createFamily({
        babyName: babyName.trim(),
        birthDateTime: isoBirth,
        birthWeightGrams: Math.round(weight),
        gestationalWeeks: Math.round(weeks),
        feedingType,
        deliveryType,
        hadEpisiotomyOrTear: deliveryType === 'cesarea' ? false : hadEpisiotomyOrTear,
        myRole,
        myName: myName.trim() || (myRole === 'mama' ? 'Mamá' : 'Papá'),
      });
    } catch (err: unknown) {
      setError(formatFirestoreErrorMessage(err, 'No se pudo crear la familia. Inténtalo de nuevo.'));
    } finally {
      setLoading(false);
    }
  };

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (inviteCode.trim().length < 6) {
      setError('Introduce el código de invitación que te compartió tu pareja.');
      return;
    }
    setLoading(true);
    try {
      await joinFamily(
        inviteCode,
        myRole,
        myName.trim() || (myRole === 'mama' ? 'Mamá' : 'Papá')
      );
    } catch (err: unknown) {
      setError(formatFirestoreErrorMessage(err, 'No se pudo unir con ese código.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-dvh bg-[var(--nido-bg)] text-[var(--nido-text)] py-6 pt-safe pb-safe px-4 sm:px-6">
      <div className="max-w-xl mx-auto space-y-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <img src={`${import.meta.env.BASE_URL}icon.svg`} alt="Nido" className="w-9 h-9 rounded-xl" />
            <div>
              <h1 className="font-serif-nido text-xl font-semibold">Configuración inicial</h1>
              <p className="text-xs text-[var(--nido-text-muted)]">Solo os llevará 30 segundos</p>
            </div>
          </div>
          <button
            type="button"
            onClick={signOut}
            className="min-h-[44px] px-3 rounded-xl text-xs font-medium text-[var(--nido-text-muted)] flex items-center gap-1.5"
          >
            <LogOut className="w-4 h-4" />
            Salir
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="grid grid-cols-2 gap-1.5 p-1.5 rounded-2xl bg-[var(--nido-surface-muted)]">
          <button
            type="button"
            onClick={() => {
              setTab('create');
              setError(null);
            }}
            className={`min-h-[46px] rounded-xl text-sm font-semibold flex items-center justify-center gap-2 transition-colors ${
              tab === 'create'
                ? 'bg-[var(--nido-surface)] text-[var(--nido-text)] shadow-xs'
                : 'text-[var(--nido-text-muted)]'
            }`}
          >
            <Baby className="w-4 h-4" />
            Crear familia
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('join');
              setError(null);
            }}
            className={`min-h-[46px] rounded-xl text-sm font-semibold flex items-center justify-center gap-2 transition-colors ${
              tab === 'join'
                ? 'bg-[var(--nido-surface)] text-[var(--nido-text)] shadow-xs'
                : 'text-[var(--nido-text-muted)]'
            }`}
          >
            <KeyRound className="w-4 h-4" />
            Unirme con código
          </button>
        </div>

        {error && (
          <div className="rounded-2xl bg-red-500/10 border border-red-500/30 p-3.5 text-sm text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        {/* Who am I */}
        <div className="rounded-3xl bg-[var(--nido-surface)] border border-[var(--nido-border)] p-5 space-y-3">
          <p className="text-sm font-semibold">¿Quién eres?</p>
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setMyRole('mama')}
              className={`min-h-[50px] rounded-2xl border text-base font-semibold transition-colors ${
                myRole === 'mama'
                  ? 'border-[var(--nido-sage)] bg-[var(--nido-sage-soft)] text-[var(--nido-sage-strong)]'
                  : 'border-[var(--nido-border)]'
              }`}
            >
              👩 Mamá
            </button>
            <button
              type="button"
              onClick={() => setMyRole('papa')}
              className={`min-h-[50px] rounded-2xl border text-base font-semibold transition-colors ${
                myRole === 'papa'
                  ? 'border-[var(--nido-sage)] bg-[var(--nido-sage-soft)] text-[var(--nido-sage-strong)]'
                  : 'border-[var(--nido-border)]'
              }`}
            >
              👨 Papá
            </button>
          </div>
          <div>
            <label className="block text-xs text-[var(--nido-text-muted)] mb-1">
              Tu nombre (opcional)
            </label>
            <input
              type="text"
              value={myName}
              onChange={(e) => setMyName(e.target.value)}
              placeholder={myRole === 'mama' ? 'Mamá' : 'Papá'}
              maxLength={80}
              className="w-full min-h-[46px] rounded-2xl bg-[var(--nido-bg)] border border-[var(--nido-border)] px-3.5 text-base"
            />
          </div>
        </div>

        {tab === 'create' ? (
          <form onSubmit={handleCreate} className="space-y-4">
            <div className="rounded-3xl bg-[var(--nido-surface)] border border-[var(--nido-border)] p-5 space-y-4">
              <div>
                <label className="block text-sm font-semibold mb-1.5">Nombre del bebé</label>
                <input
                  type="text"
                  required
                  value={babyName}
                  onChange={(e) => setBabyName(e.target.value)}
                  placeholder="Ej. Lucía"
                  maxLength={60}
                  className="w-full min-h-[48px] rounded-2xl bg-[var(--nido-bg)] border border-[var(--nido-border)] px-4 text-base"
                />
              </div>

              <div>
                <label className="block text-sm font-semibold mb-1.5">Fecha y hora de nacimiento</label>
                <input
                  type="datetime-local"
                  required
                  value={birthDateTime}
                  onChange={(e) => setBirthDateTime(e.target.value)}
                  className="w-full min-h-[48px] rounded-2xl bg-[var(--nido-bg)] border border-[var(--nido-border)] px-4 text-base"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[var(--nido-text-muted)] mb-1">
                    Peso al nacer (g)
                  </label>
                  <input
                    type="number"
                    required
                    min={400}
                    max={7000}
                    value={birthWeightGrams}
                    onChange={(e) => setBirthWeightGrams(e.target.value)}
                    className="w-full min-h-[48px] rounded-2xl bg-[var(--nido-bg)] border border-[var(--nido-border)] px-3.5 text-base tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[var(--nido-text-muted)] mb-1">
                    Semanas de gestación
                  </label>
                  <input
                    type="number"
                    required
                    min={22}
                    max={44}
                    value={gestationalWeeks}
                    onChange={(e) => setGestationalWeeks(e.target.value)}
                    className="w-full min-h-[48px] rounded-2xl bg-[var(--nido-bg)] border border-[var(--nido-border)] px-3.5 text-base tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-semibold mb-1.5">Tipo de alimentación</label>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: 'lactancia_materna' as const, label: 'Pecho' },
                    { id: 'mixta' as const, label: 'Mixta' },
                    { id: 'formula' as const, label: 'Fórmula' },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setFeedingType(opt.id)}
                      className={`min-h-[46px] rounded-xl border text-sm font-medium ${
                        feedingType === opt.id
                          ? 'border-[var(--nido-sage)] bg-[var(--nido-sage-soft)] text-[var(--nido-sage-strong)] font-semibold'
                          : 'border-[var(--nido-border)]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-sm font-semibold mb-1.5">Tipo de parto</label>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: 'vaginal' as const, label: 'Vaginal' },
                    { id: 'vaginal_instrumental' as const, label: 'Instrumental' },
                    { id: 'cesarea' as const, label: 'Cesárea' },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setDeliveryType(opt.id)}
                      className={`min-h-[46px] rounded-xl border text-xs sm:text-sm font-medium px-2 ${
                        deliveryType === opt.id
                          ? 'border-[var(--nido-sage)] bg-[var(--nido-sage-soft)] text-[var(--nido-sage-strong)] font-semibold'
                          : 'border-[var(--nido-border)]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {deliveryType !== 'cesarea' && (
                <label className="flex items-center justify-between gap-3 min-h-[48px] rounded-2xl bg-[var(--nido-bg)] px-4 py-2 cursor-pointer">
                  <span className="text-sm font-medium">¿Hubo episiotomía o desgarro?</span>
                  <input
                    type="checkbox"
                    checked={hadEpisiotomyOrTear}
                    onChange={(e) => setHadEpisiotomyOrTear(e.target.checked)}
                    className="w-5 h-5 accent-[var(--nido-sage)]"
                  />
                </label>
              )}
            </div>

            <div className="rounded-2xl bg-[var(--nido-surface-muted)] p-3.5 text-xs text-[var(--nido-text-muted)] leading-relaxed">
              Esta app es orientativa y no sustituye la valoración de tu pediatra, matrona o médico. Ante cualquier duda, consulta.
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-2xl bg-red-500/10 border border-red-500/30 p-3.5 text-sm text-red-700 dark:text-red-300"
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-[54px] rounded-2xl bg-[var(--nido-sage)] text-white text-base font-semibold flex items-center justify-center gap-2 active:scale-[0.99] transition-transform disabled:opacity-60"
            >
              <Sparkles className="w-5 h-5" />
              {loading ? 'Creando vuestro Nido...' : 'Empezar a registrar'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleJoin} className="space-y-4">
            <div className="rounded-3xl bg-[var(--nido-surface)] border border-[var(--nido-border)] p-5 space-y-3">
              <label className="block text-sm font-semibold">Código de invitación</label>
              <p className="text-xs text-[var(--nido-text-muted)]">
                Pide a tu pareja el código de 8 letras/números desde Ajustes en su móvil.
              </p>
              <input
                type="text"
                required
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                placeholder="Ej. NIDO4K8P"
                maxLength={12}
                className="w-full min-h-[54px] rounded-2xl bg-[var(--nido-bg)] border border-[var(--nido-border)] px-4 text-center text-xl font-semibold tracking-widest uppercase"
              />
            </div>

            <div className="rounded-2xl bg-[var(--nido-surface-muted)] p-3.5 text-xs text-[var(--nido-text-muted)] leading-relaxed">
              Esta app es orientativa y no sustituye la valoración de tu pediatra, matrona o médico. Ante cualquier duda, consulta.
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-2xl bg-red-500/10 border border-red-500/30 p-3.5 text-sm text-red-700 dark:text-red-300"
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-[54px] rounded-2xl bg-[var(--nido-sage)] text-white text-base font-semibold active:scale-[0.99] transition-transform disabled:opacity-60"
            >
              {loading ? 'Conectando...' : 'Unirme a la familia'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
