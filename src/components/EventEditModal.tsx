import React, { useEffect, useState } from 'react';
import { Trash2, X } from 'lucide-react';
import { useNido } from '@/src/contexts/NidoContext';
import { useHistoryBack } from '@/src/hooks/useHistoryBack';
import { toDatetimeLocalValue } from '@/src/lib/clinical';
import {
  FEEDING_TAGS,
  POOP_COLORS,
  type FeedingTag,
  type PoopColorId,
} from '@/src/types/nido';

export const EventEditModal: React.FC = () => {
  const { editingEvent, setEditingEvent, updateCareEvent, deleteCareEvent } = useNido();
  useHistoryBack(editingEvent !== null, () => setEditingEvent(null));

  const [startLocal, setStartLocal] = useState('');
  const [endLocal, setEndLocal] = useState('');
  const [notes, setNotes] = useState('');
  const [tags, setTags] = useState<FeedingTag[]>([]);
  const [poopColor, setPoopColor] = useState<PoopColorId | ''>('');
  const [consistency, setConsistency] = useState('');
  const [darkOrUrates, setDarkOrUrates] = useState(false);
  const [rash, setRash] = useState(false);
  const [amountMl, setAmountMl] = useState('');
  const [tempC, setTempC] = useState('');
  const [weightGrams, setWeightGrams] = useState('');
  const [cordFallen, setCordFallen] = useState(false);
  const [cordInfection, setCordInfection] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!editingEvent) return;
    setStartLocal(toDatetimeLocalValue(editingEvent.timestampMs));
    setEndLocal(
      editingEvent.endTimestampMs ? toDatetimeLocalValue(editingEvent.endTimestampMs) : ''
    );
    setNotes(editingEvent.notes ?? '');
    setTags((editingEvent.details.tags as FeedingTag[] | undefined) ?? []);
    setPoopColor((editingEvent.details.poopColor as PoopColorId | undefined) ?? '');
    setConsistency(String(editingEvent.details.consistency ?? ''));
    setDarkOrUrates(Boolean(editingEvent.details.darkOrUrates));
    setRash(Boolean(editingEvent.details.rash));
    setAmountMl(
      editingEvent.details.amountMl !== undefined ? String(editingEvent.details.amountMl) : ''
    );
    setTempC(editingEvent.details.tempC !== undefined ? String(editingEvent.details.tempC) : '');
    setWeightGrams(
      editingEvent.details.weightGrams !== undefined
        ? String(editingEvent.details.weightGrams)
        : ''
    );
    setCordFallen(Boolean(editingEvent.details.fallen));
    setCordInfection(Boolean(editingEvent.details.infectionSigns));
  }, [editingEvent]);

  if (!editingEvent) return null;

  const toggleTag = (tag: FeedingTag) => {
    setTags((prev) => (prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const startMs = new Date(startLocal).getTime();
      const endMs = endLocal ? new Date(endLocal).getTime() : undefined;
      const nextDetails: Record<string, unknown> = { ...editingEvent.details };

      if (editingEvent.type === 'feeding' || editingEvent.type === 'bottle') {
        nextDetails.tags = tags;
        if (endMs && endMs >= startMs && editingEvent.type === 'feeding') {
          nextDetails.durationSeconds = Math.round((endMs - startMs) / 1000);
        }
      }
      if (editingEvent.type === 'bottle' || editingEvent.type === 'pumping') {
        if (amountMl) nextDetails.amountMl = Number(amountMl);
      }
      if (editingEvent.type === 'sleep' && endMs && endMs >= startMs) {
        nextDetails.durationSeconds = Math.round((endMs - startMs) / 1000);
      }
      if (editingEvent.type === 'diaper') {
        if (poopColor) nextDetails.poopColor = poopColor;
        if (consistency) nextDetails.consistency = consistency;
        nextDetails.darkOrUrates = darkOrUrates;
        nextDetails.rash = rash;
      }
      if (editingEvent.type === 'temperature' && tempC) {
        nextDetails.tempC = Number(tempC);
      }
      if (editingEvent.type === 'weight' && weightGrams) {
        nextDetails.weightGrams = Number(weightGrams);
      }
      if (editingEvent.type === 'umbilical') {
        nextDetails.fallen = cordFallen;
        nextDetails.infectionSigns = cordInfection;
      }

      await updateCareEvent(editingEvent.id, {
        timestampMs: Number.isNaN(startMs) ? editingEvent.timestampMs : startMs,
        ...(endMs && !Number.isNaN(endMs) && endMs >= startMs ? { endTimestampMs: endMs } : {}),
        details: nextDetails,
        notes: notes.trim(),
      });
      setEditingEvent(null);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    setSaving(true);
    try {
      await deleteCareEvent(editingEvent.id);
      setEditingEvent(null);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-xs pt-[max(0.75rem,env(safe-area-inset-top))]"
      onClick={() => setEditingEvent(null)}
    >
      <div
        className="w-full max-w-lg rounded-t-3xl sm:rounded-3xl bg-[var(--nido-surface)] text-[var(--nido-text)] border border-[var(--nido-border)] p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] space-y-4 max-h-[calc(100dvh-max(0.75rem,env(safe-area-inset-top))-0.5rem)] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-10 h-1.5 rounded-full bg-[var(--nido-border)] mx-auto sm:hidden" />
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setEditingEvent(null)}
            aria-label="Cerrar"
            className="min-h-[44px] min-w-[44px] px-3 rounded-xl bg-[var(--nido-surface-muted)] border border-[var(--nido-border)] text-xs font-semibold flex items-center gap-1 shrink-0 active:scale-[0.97]"
          >
            <X className="w-4 h-4" />
            <span>Cerrar</span>
          </button>
          <h2 className="text-lg font-semibold truncate">Editar / Añadir detalles</h2>
        </div>

        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[var(--nido-text-muted)] mb-1">
                Hora de inicio
              </label>
              <input
                type="datetime-local"
                value={startLocal}
                onChange={(e) => setStartLocal(e.target.value)}
                className="w-full min-h-[46px] rounded-2xl bg-[var(--nido-bg)] border border-[var(--nido-border)] px-3 text-sm"
              />
            </div>

            {(editingEvent.type === 'feeding' || editingEvent.type === 'sleep') && (
              <div>
                <label className="block text-xs font-medium text-[var(--nido-text-muted)] mb-1">
                  Hora de fin
                </label>
                <input
                  type="datetime-local"
                  value={endLocal}
                  onChange={(e) => setEndLocal(e.target.value)}
                  className="w-full min-h-[46px] rounded-2xl bg-[var(--nido-bg)] border border-[var(--nido-border)] px-3 text-sm"
                />
              </div>
            )}
          </div>

          {(editingEvent.type === 'feeding' || editingEvent.type === 'bottle') && (
            <div className="space-y-2">
              <p className="text-xs font-semibold text-[var(--nido-text-muted)]">
                Observaciones rápidas de la toma
              </p>
              <div className="flex flex-wrap gap-2">
                {FEEDING_TAGS.map((tag) => {
                  const active = tags.includes(tag.id);
                  return (
                    <button
                      key={tag.id}
                      type="button"
                      onClick={() => toggleTag(tag.id)}
                      className={`min-h-[40px] px-3 rounded-xl border text-xs font-medium transition-colors ${
                        active
                          ? 'border-[var(--nido-sage)] bg-[var(--nido-sage-soft)] text-[var(--nido-sage-strong)] font-semibold'
                          : 'border-[var(--nido-border)]'
                      }`}
                    >
                      {tag.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {(editingEvent.type === 'bottle' || editingEvent.type === 'pumping') && (
            <div>
              <label className="block text-xs font-medium text-[var(--nido-text-muted)] mb-1">
                Cantidad (ml)
              </label>
              <input
                type="number"
                min={1}
                max={500}
                value={amountMl}
                onChange={(e) => setAmountMl(e.target.value)}
                className="w-full min-h-[46px] rounded-2xl bg-[var(--nido-bg)] border border-[var(--nido-border)] px-3.5 text-base tabular-nums"
              />
            </div>
          )}

          {editingEvent.type === 'diaper' && (
            <div className="space-y-3">
              {(editingEvent.details.kind === 'caca' || editingEvent.details.kind === 'ambos') && (
                <>
                  <div>
                    <p className="text-xs font-semibold text-[var(--nido-text-muted)] mb-2">
                      Color de la caca
                    </p>
                    <div className="flex flex-wrap gap-2.5">
                      {POOP_COLORS.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => setPoopColor(c.id)}
                          className={`min-h-[44px] px-3 rounded-xl border flex items-center gap-2 text-xs font-medium ${
                            poopColor === c.id
                              ? 'border-[var(--nido-sage)] bg-[var(--nido-sage-soft)] font-semibold'
                              : 'border-[var(--nido-border)]'
                          }`}
                        >
                          <span
                            className="w-4 h-4 rounded-full border border-black/15 shrink-0"
                            style={{ backgroundColor: c.hex }}
                          />
                          <span>{c.shortLabel}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-[var(--nido-text-muted)] mb-2">
                      Consistencia
                    </p>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {['Pegajosa', 'Blanda/grumosa', 'Líquida', 'Dura'].map((cons) => (
                        <button
                          key={cons}
                          type="button"
                          onClick={() => setConsistency(cons)}
                          className={`min-h-[42px] px-2 rounded-xl border text-xs font-medium ${
                            consistency === cons
                              ? 'border-[var(--nido-sage)] bg-[var(--nido-sage-soft)] font-semibold'
                              : 'border-[var(--nido-border)]'
                          }`}
                        >
                          {cons}
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}

              <label className="flex items-center justify-between min-h-[46px] rounded-2xl bg-[var(--nido-bg)] px-3.5 cursor-pointer">
                <span className="text-sm">Orina oscura o manchas rojo ladrillo</span>
                <input
                  type="checkbox"
                  checked={darkOrUrates}
                  onChange={(e) => setDarkOrUrates(e.target.checked)}
                  className="w-5 h-5 accent-[var(--nido-sage)]"
                />
              </label>

              <label className="flex items-center justify-between min-h-[46px] rounded-2xl bg-[var(--nido-bg)] px-3.5 cursor-pointer">
                <span className="text-sm">Irritación en el culito</span>
                <input
                  type="checkbox"
                  checked={rash}
                  onChange={(e) => setRash(e.target.checked)}
                  className="w-5 h-5 accent-[var(--nido-sage)]"
                />
              </label>
            </div>
          )}

          {editingEvent.type === 'temperature' && (
            <div>
              <label className="block text-xs font-medium text-[var(--nido-text-muted)] mb-1">
                Temperatura (°C)
              </label>
              <input
                type="number"
                step="0.1"
                min={34}
                max={43}
                value={tempC}
                onChange={(e) => setTempC(e.target.value)}
                className="w-full min-h-[46px] rounded-2xl bg-[var(--nido-bg)] border border-[var(--nido-border)] px-3.5 text-base tabular-nums"
              />
            </div>
          )}

          {editingEvent.type === 'weight' && (
            <div>
              <label className="block text-xs font-medium text-[var(--nido-text-muted)] mb-1">
                Peso (gramos)
              </label>
              <input
                type="number"
                min={400}
                max={15000}
                value={weightGrams}
                onChange={(e) => setWeightGrams(e.target.value)}
                className="w-full min-h-[46px] rounded-2xl bg-[var(--nido-bg)] border border-[var(--nido-border)] px-3.5 text-base tabular-nums"
              />
            </div>
          )}

          {editingEvent.type === 'umbilical' && (
            <div className="space-y-2.5">
              <label className="flex items-center justify-between min-h-[46px] rounded-2xl bg-[var(--nido-bg)] px-3.5 cursor-pointer">
                <span className="text-sm">El cordón ya se ha caído</span>
                <input
                  type="checkbox"
                  checked={cordFallen}
                  onChange={(e) => setCordFallen(e.target.checked)}
                  className="w-5 h-5 accent-[var(--nido-sage)]"
                />
              </label>
              <label className="flex items-center justify-between min-h-[46px] rounded-2xl bg-[var(--nido-bg)] px-3.5 cursor-pointer">
                <span className="text-sm">Enrojecimiento, mal olor o supuración</span>
                <input
                  type="checkbox"
                  checked={cordInfection}
                  onChange={(e) => setCordInfection(e.target.checked)}
                  className="w-5 h-5 accent-red-600"
                />
              </label>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-[var(--nido-text-muted)] mb-1">
              Nota opcional
            </label>
            <textarea
              rows={2}
              maxLength={500}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Añade cualquier detalle..."
              className="w-full rounded-2xl bg-[var(--nido-bg)] border border-[var(--nido-border)] p-3 text-sm"
            />
          </div>

          <div className="flex items-center gap-2.5 pt-1">
            <button
              type="button"
              disabled={saving}
              onClick={handleDelete}
              className="min-h-[50px] px-4 rounded-2xl border border-red-500/40 text-red-700 dark:text-red-300 font-medium text-sm flex items-center justify-center gap-1.5"
            >
              <Trash2 className="w-4 h-4" />
              <span>Borrar</span>
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex-1 min-h-[50px] rounded-2xl bg-[var(--nido-sage)] text-white font-semibold text-base"
            >
              {saving ? 'Guardando...' : 'Guardar cambios'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
