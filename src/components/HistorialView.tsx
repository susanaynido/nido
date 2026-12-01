import React, { useEffect, useMemo, useState } from 'react';
import { BarChart3, Calendar, FileDown, History } from 'lucide-react';
import { useNido } from '@/src/contexts/NidoContext';
import {
  exportSevenDayPdf,
  formatDateES,
  formatDurationCompact,
  formatHHMM,
  getMadridDateKey,
} from '@/src/lib/clinical';
import { describeEventShort } from '@/src/components/HoyView';
import type { CareEvent } from '@/src/types/nido';

export const HistorialView: React.FC = () => {
  const {
    family,
    events,
    eventsWindowStartMs,
    lastEventMutation,
    fetchEventsInRange,
    fetchWeightEvents,
    mamaCheckins,
    nowMs,
    setEditingEvent,
  } = useNido();
  const [subTab, setSubTab] = useState<'timeline' | 'charts'>('timeline');
  const [filter, setFilter] = useState<'all' | 'feeding' | 'diaper' | 'sleep' | 'health'>('all');

  // On-demand older events (> 14d) fetched via punctual getDocs
  const [olderEvents, setOlderEvents] = useState<CareEvent[]>([]);
  const [loadedFromMs, setLoadedFromMs] = useState<number | null>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [noMoreOlder, setNoMoreOlder] = useState(false);
  const [chartWeights, setChartWeights] = useState<CareEvent[]>([]);

  // Keep loaded archive events consistent if user edits/deletes an older event
  useEffect(() => {
    if (!lastEventMutation) return;
    setOlderEvents((prev) => {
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
    setChartWeights((prev) => {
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

  useEffect(() => {
    if (subTab !== 'charts' || !family) return;
    let cancelled = false;
    void fetchWeightEvents()
      .then((list) => {
        if (!cancelled) setChartWeights(list);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [subTab, family, fetchWeightEvents]);

  const allTimelineEvents = useMemo(() => {
    const map = new Map<string, CareEvent>();
    for (const ev of olderEvents) map.set(ev.id, ev);
    for (const ev of events) map.set(ev.id, ev);
    return Array.from(map.values()).sort((a, b) => b.timestampMs - a.timestampMs);
  }, [events, olderEvents]);

  const allWeightEvents = useMemo(() => {
    const map = new Map<string, CareEvent>();
    for (const ev of chartWeights) map.set(ev.id, ev);
    for (const ev of events) {
      if (ev.type === 'weight') map.set(ev.id, ev);
    }
    return Array.from(map.values()).sort((a, b) => b.timestampMs - a.timestampMs);
  }, [chartWeights, events]);

  const handleLoadPreviousDays = async (daysCount = 14) => {
    if (!family || loadingOlder) return;
    const currentEnd = (loadedFromMs ?? eventsWindowStartMs) - 1;
    const nextStart = currentEnd - daysCount * 24 * 60 * 60 * 1000;
    const birthMs = new Date(family.birthDateTime).getTime();
    const clampedStart = Number.isNaN(birthMs)
      ? nextStart
      : Math.max(birthMs - 24 * 60 * 60 * 1000, nextStart);

    setLoadingOlder(true);
    try {
      const fetched = await fetchEventsInRange(clampedStart, currentEnd);
      setOlderEvents((prev) => {
        const map = new Map<string, CareEvent>();
        for (const e of prev) map.set(e.id, e);
        for (const e of fetched) map.set(e.id, e);
        return Array.from(map.values()).sort((a, b) => b.timestampMs - a.timestampMs);
      });
      setLoadedFromMs(clampedStart);
      if (!Number.isNaN(birthMs) && clampedStart <= birthMs - 24 * 60 * 60 * 1000 && fetched.length === 0) {
        setNoMoreOlder(true);
      }
    } finally {
      setLoadingOlder(false);
    }
  };

  const filteredEvents = useMemo(() => {
    return allTimelineEvents.filter((e) => {
      if (filter === 'all') return true;
      if (filter === 'feeding') return e.type === 'feeding' || e.type === 'bottle' || e.type === 'pumping';
      if (filter === 'diaper') return e.type === 'diaper';
      if (filter === 'sleep') return e.type === 'sleep';
      return (
        e.type === 'temperature' ||
        e.type === 'weight' ||
        e.type === 'jaundice' ||
        e.type === 'umbilical' ||
        e.type === 'bath'
      );
    });
  }, [allTimelineEvents, filter]);

  const groupedByDay = useMemo(() => {
    const todayKey = getMadridDateKey(nowMs);
    const yesterdayKey = getMadridDateKey(nowMs - 24 * 60 * 60 * 1000);
    const groups: { key: string; label: string; items: CareEvent[] }[] = [];
    const map = new Map<string, CareEvent[]>();

    for (const ev of filteredEvents) {
      const k = getMadridDateKey(ev.timestampMs);
      const list = map.get(k) ?? [];
      list.push(ev);
      map.set(k, list);
    }

    for (const [key, items] of map.entries()) {
      let label = formatDateES(items[0].timestampMs);
      if (key === todayKey) label = `Hoy · ${label}`;
      else if (key === yesterdayKey) label = `Ayer · ${label}`;
      groups.push({ key, label, items });
    }
    return groups;
  }, [filteredEvents, nowMs]);

  const weeklySeries = useMemo(() => {
    const days: {
      key: string;
      shortLabel: string;
      feeds: number;
      diapers: number;
      sleepHours: number;
      weightGrams: number | null;
    }[] = [];

    for (let i = 6; i >= 0; i--) {
      const ms = nowMs - i * 24 * 60 * 60 * 1000;
      const key = getMadridDateKey(ms);
      const dayEvs = events.filter((e) => getMadridDateKey(e.timestampMs) === key);
      const feeds = dayEvs.filter((e) => e.type === 'feeding' || e.type === 'bottle').length;
      const diapers = dayEvs.filter((e) => e.type === 'diaper').length;
      const sleepSecs = dayEvs
        .filter((e) => e.type === 'sleep')
        .reduce(
          (acc, s) =>
            acc +
            Math.max(0, Math.floor(((s.endTimestampMs ?? s.timestampMs) - s.timestampMs) / 1000)),
          0
        );
      const w = dayEvs.find((e) => e.type === 'weight');
      const shortLabel = new Intl.DateTimeFormat('es-ES', {
        timeZone: 'Europe/Madrid',
        day: 'numeric',
        month: 'numeric',
      }).format(new Date(ms));

      days.push({
        key,
        shortLabel,
        feeds,
        diapers,
        sleepHours: Number((sleepSecs / 3600).toFixed(1)),
        weightGrams: w ? Number(w.details.weightGrams) : null,
      });
    }
    return days;
  }, [events, nowMs]);

  if (!family) return null;

  return (
    <div className="space-y-4 pb-6">
      {/* Top Action Strip: Mode + PDF Export */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="grid grid-cols-2 gap-1 p-1 rounded-2xl bg-[var(--nido-surface-muted)]">
          <button
            type="button"
            onClick={() => setSubTab('timeline')}
            className={`min-h-[42px] px-3.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 ${
              subTab === 'timeline'
                ? 'bg-[var(--nido-surface)] text-[var(--nido-text)] shadow-xs'
                : 'text-[var(--nido-text-muted)]'
            }`}
          >
            <Calendar className="w-3.5 h-3.5" />
            <span>Por días</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('charts')}
            className={`min-h-[42px] px-3.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 ${
              subTab === 'charts'
                ? 'bg-[var(--nido-surface)] text-[var(--nido-text)] shadow-xs'
                : 'text-[var(--nido-text-muted)]'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5" />
            <span>Gráficos</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => exportSevenDayPdf(family, events, mamaCheckins)}
          className="min-h-[42px] px-3.5 rounded-2xl bg-[var(--nido-sage)] text-white text-xs font-semibold flex items-center gap-1.5 active:scale-[0.98]"
        >
          <FileDown className="w-4 h-4" />
          <span>Exportar PDF (7 días)</span>
        </button>
      </div>

      {subTab === 'timeline' ? (
        <>
          {/* Filter Row */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {[
              { id: 'all' as const, label: 'Todo' },
              { id: 'feeding' as const, label: 'Tomas' },
              { id: 'diaper' as const, label: 'Pañales' },
              { id: 'sleep' as const, label: 'Sueño' },
              { id: 'health' as const, label: 'Salud / Baño' },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilter(f.id)}
                className={`min-h-[40px] px-3.5 rounded-xl border text-xs font-semibold whitespace-nowrap shrink-0 ${
                  filter === f.id
                    ? 'border-[var(--nido-sage)] bg-[var(--nido-sage-soft)] text-[var(--nido-sage-strong)]'
                    : 'border-[var(--nido-border)] bg-[var(--nido-surface)] text-[var(--nido-text-muted)]'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {groupedByDay.length === 0 ? (
            <div className="rounded-3xl bg-[var(--nido-surface)] border border-[var(--nido-border)] p-8 text-center space-y-2">
              <p className="font-semibold">No hay registros en los últimos días cargados</p>
              <p className="text-sm text-[var(--nido-text-muted)]">
                Por defecto mostramos los últimos 14 días para ahorrar batería y datos.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {groupedByDay.map((group) => (
                <div key={group.key} className="space-y-2">
                  <h3 className="text-xs font-semibold text-[var(--nido-text-muted)] px-1 capitalize">
                    {group.label}
                  </h3>
                  <div className="rounded-3xl bg-[var(--nido-surface)] border border-[var(--nido-border)] divide-y divide-[var(--nido-border)]">
                    {group.items.map((ev) => (
                      <button
                        key={ev.id}
                        type="button"
                        onClick={() => setEditingEvent(ev)}
                        className="w-full min-h-[58px] px-4 py-3 flex items-center justify-between gap-3 text-left active:bg-[var(--nido-surface-muted)]/50"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <p className="text-sm font-semibold truncate">
                            {describeEventShort(ev)}
                          </p>
                          <p className="text-xs text-[var(--nido-text-muted)]">
                            {formatHHMM(ev.timestampMs)}
                            {ev.endTimestampMs && ev.endTimestampMs > ev.timestampMs
                              ? ` – ${formatHHMM(ev.endTimestampMs)}`
                              : ''}
                            {' · '}
                            {ev.authorRole === 'mama' ? '👩 Mamá' : '👨 Papá'}
                            {ev.notes ? ` · "${ev.notes}"` : ''}
                          </p>
                        </div>
                        <span className="text-xs font-medium text-[var(--nido-sage)] shrink-0">
                          Editar
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* On-demand punctual fetch of older history (> 14 days) */}
          <div className="pt-1 text-center space-y-1.5">
            {!noMoreOlder ? (
              <button
                type="button"
                disabled={loadingOlder}
                onClick={() => void handleLoadPreviousDays(14)}
                className="w-full min-h-[46px] rounded-2xl bg-[var(--nido-surface)] border border-[var(--nido-border)] text-xs font-semibold flex items-center justify-center gap-2 disabled:opacity-60"
              >
                <History className="w-4 h-4 text-[var(--nido-sage)]" />
                <span>
                  {loadingOlder
                    ? 'Cargando días anteriores...'
                    : loadedFromMs
                      ? `Cargar otros 14 días (cargado desde ${formatDateES(loadedFromMs)})`
                      : 'Cargar días anteriores (mostrando últimos 14 días)'}
                </span>
              </button>
            ) : (
              <p className="text-xs text-[var(--nido-text-muted)]">
                Historial completo cargado desde el nacimiento.
              </p>
            )}
          </div>
        </>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <MiniBarChart
            title="Tomas por día (últimos 7 días)"
            unit="tomas"
            items={weeklySeries.map((d) => ({ label: d.shortLabel, value: d.feeds }))}
            maxRef={14}
          />
          <MiniBarChart
            title="Pañales por día (últimos 7 días)"
            unit="pañales"
            items={weeklySeries.map((d) => ({ label: d.shortLabel, value: d.diapers }))}
            maxRef={12}
          />
          <MiniBarChart
            title="Sueño por día (horas)"
            unit="h"
            items={weeklySeries.map((d) => ({ label: d.shortLabel, value: d.sleepHours }))}
            maxRef={20}
          />
          <div className="rounded-3xl bg-[var(--nido-surface)] border border-[var(--nido-border)] p-4 space-y-3">
            <h3 className="text-sm font-semibold">Peso reciente (g)</h3>
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-[var(--nido-text-muted)]">
                <span>Al nacer</span>
                <span className="font-semibold text-[var(--nido-text)] tabular-nums">
                  {family.birthWeightGrams} g
                </span>
              </div>
              {allWeightEvents.slice(0, 6).map((w) => (
                <div
                  key={w.id}
                  className="flex items-center justify-between text-xs border-t border-[var(--nido-border)] pt-2"
                >
                  <span className="text-[var(--nido-text-muted)]">
                    {formatDateES(w.timestampMs)}
                  </span>
                  <span className="font-semibold tabular-nums">
                    {String(w.details.weightGrams)} g
                  </span>
                </div>
              ))}
              {allWeightEvents.length === 0 && (
                <p className="text-xs text-[var(--nido-text-muted)]">
                  Registra pesos desde «Más» o la pestaña Salud para ver la evolución.
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const MiniBarChart: React.FC<{
  title: string;
  unit: string;
  items: { label: string; value: number }[];
  maxRef: number;
}> = ({ title, unit, items, maxRef }) => {
  const maxVal = Math.max(maxRef, ...items.map((i) => i.value), 1);

  return (
    <div className="rounded-3xl bg-[var(--nido-surface)] border border-[var(--nido-border)] p-4 space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold">{title}</h3>
        <span className="text-xs text-[var(--nido-text-muted)]">{unit}</span>
      </div>
      <div className="grid grid-cols-7 gap-2 items-end h-36 pt-4">
        {items.map((item) => {
          const pct = Math.min(100, Math.round((item.value / maxVal) * 100));
          return (
            <div key={item.label} className="flex flex-col items-center justify-end h-full gap-1.5">
              <span className="text-[11px] font-semibold tabular-nums text-[var(--nido-text)]">
                {item.value}
              </span>
              <div className="w-full flex-1 flex items-end">
                <div
                  className="w-full rounded-t-xl bg-[var(--nido-sage)]/85 transition-all"
                  style={{ height: `${Math.max(item.value > 0 ? 10 : 4, pct)}%` }}
                />
              </div>
              <span className="text-[10px] text-[var(--nido-text-muted)] tabular-nums">
                {item.label}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};
