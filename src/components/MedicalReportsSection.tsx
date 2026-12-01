import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  Image as ImageIcon,
  Loader2,
  Plus,
  Search,
  Share2,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useNido } from '@/src/contexts/NidoContext';
import { useHistoryBack } from '@/src/hooks/useHistoryBack';
import { getMadridDateKey } from '@/src/lib/clinical';
import {
  compressMedicalImage,
  dataUrlToBlob,
  dataUrlToFile,
  type CompressedReportImage,
} from '@/src/lib/imageCompression';
import {
  MEDICAL_REPORT_TYPES,
  type MedicalReport,
  type MedicalReportPage,
  type MedicalReportType,
} from '@/src/types/nido';

function formatReportDateES(dateISO: string): string {
  const parts = dateISO.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return dateISO;
  const d = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2], 12, 0, 0));
  return new Intl.DateTimeFormat('es-ES', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(d);
}

export const MedicalReportsSection: React.FC = () => {
  const {
    medicalReports,
    addMedicalReport,
    fetchMedicalReportPages,
    deleteMedicalReport,
  } = useNido();

  // Hidden inputs for direct camera capture and gallery selection
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);

  // Composer sheet state
  const [composerOpen, setComposerOpen] = useState(false);
  const [pendingPages, setPendingPages] = useState<CompressedReportImage[]>([]);
  const [compressing, setCompressing] = useState(false);
  const [composerError, setComposerError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [reportType, setReportType] = useState<MedicalReportType>('revision_pediatra');
  const [dateISO, setDateISO] = useState(() => getMadridDateKey(Date.now()));
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');

  // List filter & search
  const [filterType, setFilterType] = useState<'todos' | MedicalReportType>('todos');
  const [searchText, setSearchText] = useState('');

  // Fullscreen viewer state
  const [viewerReport, setViewerReport] = useState<MedicalReport | null>(null);

  const resetComposer = () => {
    setComposerOpen(false);
    setPendingPages([]);
    setComposerError(null);
    setTitle('');
    setNotes('');
  };

  useHistoryBack(composerOpen, resetComposer);
  useHistoryBack(viewerReport !== null, () => setViewerReport(null));

  const filteredReports = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return medicalReports.filter((rep) => {
      if (filterType !== 'todos' && rep.reportType !== filterType) return false;
      if (!q) return true;
      const typeLabel =
        MEDICAL_REPORT_TYPES.find((t) => t.id === rep.reportType)?.label.toLowerCase() ?? '';
      return (
        (rep.title?.toLowerCase().includes(q) ?? false) ||
        (rep.notes?.toLowerCase().includes(q) ?? false) ||
        typeLabel.includes(q) ||
        rep.dateISO.includes(q)
      );
    });
  }, [medicalReports, filterType, searchText]);

  const handleFilesSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (files.length === 0) return;

    const remainingSlots = Math.max(0, 20 - pendingPages.length);
    if (remainingSlots === 0) {
      setComposerError('Máximo 20 páginas por informe.');
      return;
    }

    if (!composerOpen) {
      setDateISO(getMadridDateKey(Date.now()));
      setReportType('revision_pediatra');
      setTitle('');
      setNotes('');
      setComposerOpen(true);
    }

    setCompressing(true);
    setComposerError(null);
    try {
      const processed: CompressedReportImage[] = [];
      for (const f of files.slice(0, remainingSlots)) {
        const compressed = await compressMedicalImage(f);
        processed.push(compressed);
      }
      setPendingPages((prev) => [...prev, ...processed]);
    } catch (err) {
      setComposerError(
        err instanceof Error ? err.message : 'No se pudo procesar la foto seleccionada.'
      );
    } finally {
      setCompressing(false);
    }
  };

  const handleSaveReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pendingPages.length === 0 || saving || compressing) return;
    setSaving(true);
    setComposerError(null);
    try {
      await addMedicalReport({
        dateISO: dateISO || getMadridDateKey(Date.now()),
        reportType,
        title: title.trim() || undefined,
        notes: notes.trim() || undefined,
        pages: pendingPages,
      });
      resetComposer();
    } catch (err) {
      setComposerError(
        err instanceof Error ? err.message : 'No se pudo guardar el informe. Inténtalo de nuevo.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="rounded-3xl bg-[var(--nido-surface)] border border-[var(--nido-border)] p-5 space-y-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <FileText className="w-4 h-4 text-[var(--nido-sage)]" />
            <h3 className="text-base font-semibold">Informes médicos</h3>
          </div>
          <p className="text-xs text-[var(--nido-text-muted)] mt-0.5">
            Alta, revisiones, analíticas, urgencias o recetas siempre a mano en los dos móviles.
          </p>
        </div>
        {medicalReports.length > 0 && (
          <span className="text-xs font-semibold tabular-nums text-[var(--nido-text-muted)] shrink-0">
            {medicalReports.length}
          </span>
        )}
      </div>

      {/* Hidden inputs: direct rear camera + gallery fallback */}
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleFilesSelected}
        className="hidden"
      />
      <input
        ref={galleryInputRef}
        type="file"
        accept="image/*"
        multiple
        onChange={handleFilesSelected}
        className="hidden"
      />

      {/* Primary Camera-first CTA + Gallery option */}
      <div className="flex items-stretch gap-2">
        <button
          type="button"
          onClick={() => cameraInputRef.current?.click()}
          className="flex-1 min-h-[54px] px-4 rounded-2xl bg-[var(--nido-sage)] text-white font-semibold text-sm flex items-center justify-center gap-2 active:scale-[0.98] transition-transform"
        >
          <Camera className="w-5 h-5 shrink-0" />
          <span>📄 Añadir informe</span>
        </button>
        <button
          type="button"
          onClick={() => galleryInputRef.current?.click()}
          className="min-h-[54px] px-3.5 rounded-2xl bg-[var(--nido-surface-muted)] border border-[var(--nido-border)] text-xs font-semibold flex items-center justify-center gap-1.5 shrink-0 active:scale-[0.98]"
          aria-label="Elegir foto de galería"
        >
          <ImageIcon className="w-4 h-4 text-[var(--nido-sage)]" />
          <span>Galería</span>
        </button>
      </div>

      {/* Search & Type Filter */}
      {medicalReports.length > 0 && (
        <div className="space-y-2.5">
          <div className="relative">
            <Search className="w-4 h-4 text-[var(--nido-text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Buscar informe por título o nota..."
              className="w-full min-h-[42px] rounded-xl bg-[var(--nido-bg)] border border-[var(--nido-border)] pl-9 pr-3 text-sm"
            />
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 -mx-1 px-1">
            <button
              type="button"
              onClick={() => setFilterType('todos')}
              className={`min-h-[36px] px-3 rounded-xl border text-xs font-semibold whitespace-nowrap shrink-0 ${
                filterType === 'todos'
                  ? 'border-[var(--nido-sage)] bg-[var(--nido-sage-soft)] text-[var(--nido-sage-strong)]'
                  : 'border-[var(--nido-border)] text-[var(--nido-text-muted)]'
              }`}
            >
              Todos
            </button>
            {MEDICAL_REPORT_TYPES.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setFilterType(t.id)}
                className={`min-h-[36px] px-3 rounded-xl border text-xs font-semibold whitespace-nowrap shrink-0 ${
                  filterType === t.id
                    ? 'border-[var(--nido-sage)] bg-[var(--nido-sage-soft)] text-[var(--nido-sage-strong)]'
                    : 'border-[var(--nido-border)] text-[var(--nido-text-muted)]'
                }`}
              >
                {t.shortLabel}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Reports List */}
      {medicalReports.length === 0 ? (
        <p className="text-xs text-[var(--nido-text-muted)] leading-relaxed">
          Todavía no hay informes guardados. Toca «Añadir informe» para hacer una foto directa con el móvil (puedes añadir varias páginas seguidas).
        </p>
      ) : filteredReports.length === 0 ? (
        <p className="text-xs text-[var(--nido-text-muted)]">
          No hay informes que coincidan con ese filtro o búsqueda.
        </p>
      ) : (
        <div className="divide-y divide-[var(--nido-border)] rounded-2xl bg-[var(--nido-bg)] border border-[var(--nido-border)] overflow-hidden">
          {filteredReports.map((rep) => {
            const typeMeta = MEDICAL_REPORT_TYPES.find((t) => t.id === rep.reportType);
            return (
              <button
                key={rep.id}
                type="button"
                onClick={() => setViewerReport(rep)}
                className="w-full min-h-[76px] p-3 flex items-center gap-3 text-left active:bg-[var(--nido-surface-muted)] transition-colors"
              >
                <img
                  src={rep.thumbnailDataUrl}
                  alt={rep.title || typeMeta?.label || 'Informe médico'}
                  className="w-14 h-16 rounded-xl object-cover shrink-0 bg-[var(--nido-surface-muted)] border border-[var(--nido-border)]"
                />
                <div className="flex-1 min-w-0 space-y-0.5">
                  <p className="text-sm font-semibold truncate">
                    {rep.title || typeMeta?.label || 'Informe médico'}
                  </p>
                  <p className="text-xs text-[var(--nido-text-muted)] truncate">
                    {formatReportDateES(rep.dateISO)} · {typeMeta?.shortLabel ?? rep.reportType} ·{' '}
                    {rep.pageCount} {rep.pageCount === 1 ? 'pág.' : 'págs.'} ·{' '}
                    {rep.authorRole === 'mama' ? '👩 Mamá' : '👨 Papá'}
                  </p>
                  {rep.notes && (
                    <p className="text-xs text-[var(--nido-text-muted)] line-clamp-1 opacity-85">
                      {rep.notes}
                    </p>
                  )}
                </div>
                <span className="text-xs font-semibold text-[var(--nido-sage-strong)] shrink-0">
                  Ver
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* COMPOSER BOTTOM SHEET */}
      {composerOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-xs pt-[max(0.75rem,env(safe-area-inset-top))]"
          onClick={resetComposer}
        >
          <div
            className="w-full max-w-lg rounded-t-3xl sm:rounded-3xl bg-[var(--nido-surface)] text-[var(--nido-text)] border border-[var(--nido-border)] p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] space-y-4 max-h-[calc(100dvh-max(0.75rem,env(safe-area-inset-top))-0.5rem)] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1.5 rounded-full bg-[var(--nido-border)] mx-auto sm:hidden" />
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={resetComposer}
                aria-label="Cerrar"
                className="min-h-[44px] min-w-[44px] px-3 rounded-xl bg-[var(--nido-surface-muted)] border border-[var(--nido-border)] text-xs font-semibold flex items-center gap-1 shrink-0 active:scale-[0.97]"
              >
                <X className="w-4 h-4" />
                <span>Cerrar</span>
              </button>
              <h3 className="text-lg font-semibold truncate">Guardar informe médico</h3>
            </div>

            <form onSubmit={handleSaveReport} className="space-y-4">
              {/* Captured Pages Preview + Add another page */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs text-[var(--nido-text-muted)]">
                  <span>
                    Páginas capturadas ({pendingPages.length}/20)
                  </span>
                  {compressing && (
                    <span className="flex items-center gap-1 text-[var(--nido-sage-strong)] font-medium">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      Optimizando foto...
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2.5 overflow-x-auto pb-1">
                  {pendingPages.map((pg, idx) => (
                    <div key={idx} className="relative shrink-0">
                      <img
                        src={pg.thumbnailDataUrl}
                        alt={`Página ${idx + 1}`}
                        className="w-20 h-24 rounded-xl object-cover border border-[var(--nido-border)]"
                      />
                      <span className="absolute bottom-1 left-1 px-1.5 py-0.5 rounded-md bg-black/70 text-white text-[10px] font-semibold tabular-nums">
                        {idx + 1}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setPendingPages((prev) => prev.filter((_, i) => i !== idx))
                        }
                        aria-label={`Quitar página ${idx + 1}`}
                        className="absolute -top-1.5 -right-1.5 w-6 h-6 rounded-full bg-red-600 text-white flex items-center justify-center shadow"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>

                {pendingPages.length < 20 && (
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={compressing}
                      onClick={() => cameraInputRef.current?.click()}
                      className="min-h-[46px] rounded-xl bg-[var(--nido-surface-muted)] border border-[var(--nido-border)] text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-60"
                    >
                      <Plus className="w-4 h-4 text-[var(--nido-sage)]" />
                      <span>＋ Otra página (cámara)</span>
                    </button>
                    <button
                      type="button"
                      disabled={compressing}
                      onClick={() => galleryInputRef.current?.click()}
                      className="min-h-[46px] rounded-xl bg-[var(--nido-surface-muted)] border border-[var(--nido-border)] text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-60"
                    >
                      <ImageIcon className="w-4 h-4 text-[var(--nido-sage)]" />
                      <span>＋ Desde galería</span>
                    </button>
                  </div>
                )}
              </div>

              {composerError && (
                <p className="text-xs text-red-700 dark:text-red-300 bg-red-500/12 p-2.5 rounded-xl">
                  {composerError}
                </p>
              )}

              {/* Primary Save CTA right in thumb reach */}
              <button
                type="submit"
                disabled={pendingPages.length === 0 || compressing || saving}
                className="w-full min-h-[54px] rounded-2xl bg-[var(--nido-sage)] text-white font-bold text-base flex items-center justify-center gap-2 disabled:opacity-60"
              >
                {saving ? (
                  <>
                    <Loader2 className="w-5 h-5 animate-spin" />
                    <span>Guardando informe...</span>
                  </>
                ) : (
                  <span>Guardar informe</span>
                )}
              </button>

              {/* Optional metadata: Tipo (1 toque) */}
              <div className="space-y-2 pt-1 border-t border-[var(--nido-border)]">
                <p className="text-xs font-medium text-[var(--nido-text-muted)]">
                  Tipo (opcional · 1 toque)
                </p>
                <div className="grid grid-cols-2 gap-1.5">
                  {MEDICAL_REPORT_TYPES.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setReportType(t.id)}
                      className={`min-h-[42px] px-2.5 rounded-xl border text-xs font-semibold text-left ${
                        reportType === t.id
                          ? 'border-[var(--nido-sage)] bg-[var(--nido-sage-soft)] text-[var(--nido-sage-strong)]'
                          : 'border-[var(--nido-border)]'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs text-[var(--nido-text-muted)] mb-1">
                  Fecha del informe
                </label>
                <input
                  type="date"
                  value={dateISO}
                  onChange={(e) => setDateISO(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl bg-[var(--nido-bg)] border border-[var(--nido-border)] px-3 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs text-[var(--nido-text-muted)] mb-1">
                  Título corto (opcional)
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ej. Revisión 15 días / Alta hospital"
                  className="w-full min-h-[44px] rounded-xl bg-[var(--nido-bg)] border border-[var(--nido-border)] px-3 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs text-[var(--nido-text-muted)] mb-1">
                  Nota libre (opcional)
                </label>
                <textarea
                  rows={2}
                  maxLength={800}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Ej. Peso bien, próxima revisión en 2 semanas..."
                  className="w-full rounded-xl bg-[var(--nido-bg)] border border-[var(--nido-border)] p-3 text-sm"
                />
              </div>
            </form>
          </div>
        </div>
      )}

      {/* FULLSCREEN VIEWER MODAL */}
      {viewerReport && (
        <MedicalReportViewerModal
          report={viewerReport}
          onClose={() => setViewerReport(null)}
          fetchPages={fetchMedicalReportPages}
          onDelete={async (id) => {
            await deleteMedicalReport(id);
            setViewerReport(null);
          }}
        />
      )}
    </div>
  );
};

const MedicalReportViewerModal: React.FC<{
  report: MedicalReport;
  onClose: () => void;
  fetchPages: (reportId: string) => Promise<MedicalReportPage[]>;
  onDelete: (reportId: string) => Promise<void>;
}> = ({ report, onClose, fetchPages, onDelete }) => {
  const [pages, setPages] = useState<MedicalReportPage[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [pageIdx, setPageIdx] = useState(0);

  // Zoom, Pan & Swipe-down state
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [pullDownY, setPullDownY] = useState(0);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const gestureRef = useRef<{
    mode: 'none' | 'pan_or_swipe' | 'pinch';
    dragAxis: 'none' | 'x' | 'y';
    ignoreEdgeSwipe: boolean;
    startX: number;
    startY: number;
    startTime: number;
    startOffsetX: number;
    startOffsetY: number;
    startDist: number;
    startScale: number;
    lastTapAt: number;
  }>({
    mode: 'none',
    dragAxis: 'none',
    ignoreEdgeSwipe: false,
    startX: 0,
    startY: 0,
    startTime: 0,
    startOffsetX: 0,
    startOffsetY: 0,
    startDist: 0,
    startScale: 1,
    lastTapAt: 0,
  });

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError(null);
    setPageIdx(0);
    setScale(1);
    setOffset({ x: 0, y: 0 });
    setPullDownY(0);
    fetchPages(report.id)
      .then((res) => {
        if (active) setPages(res);
      })
      .catch((err) => {
        if (active) {
          setLoadError(
            err instanceof Error ? err.message : 'No se pudieron cargar las páginas.'
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [report.id, fetchPages]);

  const resetZoom = () => {
    setScale(1);
    setOffset({ x: 0, y: 0 });
  };

  const goToPage = (nextIdx: number) => {
    if (nextIdx < 0 || nextIdx >= pages.length) return;
    setPageIdx(nextIdx);
    resetZoom();
  };

  const currentPage = pages[pageIdx];
  const typeMeta = MEDICAL_REPORT_TYPES.find((t) => t.id === report.reportType);

  const handleShareOrDownload = async () => {
    if (!currentPage) return;
    const filename = `${report.dateISO}_${report.reportType}_pag_${pageIdx + 1}.jpg`;
    const file = dataUrlToFile(currentPage.imageDataUrl, filename);

    if (
      typeof navigator !== 'undefined' &&
      navigator.share &&
      navigator.canShare?.({ files: [file] })
    ) {
      try {
        await navigator.share({
          title: report.title || typeMeta?.label || 'Informe médico',
          files: [file],
        });
        return;
      } catch {
        // User cancelled or share unsupported; fall back to download
      }
    }

    const blob = dataUrlToBlob(currentPage.imageDataUrl);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const getTouchDistance = (t1: React.Touch, t2: React.Touch) => {
    const dx = t1.clientX - t2.clientX;
    const dy = t1.clientY - t2.clientY;
    return Math.hypot(dx, dy);
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2) {
      gestureRef.current.mode = 'pinch';
      gestureRef.current.dragAxis = 'none';
      gestureRef.current.startDist = getTouchDistance(e.touches[0], e.touches[1]);
      gestureRef.current.startScale = scale;
      setPullDownY(0);
      return;
    }
    if (e.touches.length === 1) {
      const now = Date.now();
      if (now - gestureRef.current.lastTapAt < 280) {
        if (scale > 1.05) {
          resetZoom();
        } else {
          setScale(2.2);
          setOffset({ x: 0, y: 0 });
        }
        gestureRef.current.lastTapAt = 0;
        return;
      }
      gestureRef.current.lastTapAt = now;
      gestureRef.current.mode = 'pan_or_swipe';
      gestureRef.current.dragAxis = 'none';
      gestureRef.current.ignoreEdgeSwipe = e.touches[0].clientX <= 22;
      gestureRef.current.startX = e.touches[0].clientX;
      gestureRef.current.startY = e.touches[0].clientY;
      gestureRef.current.startTime = now;
      gestureRef.current.startOffsetX = offset.x;
      gestureRef.current.startOffsetY = offset.y;
    }
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (gestureRef.current.mode === 'pinch' && e.touches.length === 2) {
      const dist = getTouchDistance(e.touches[0], e.touches[1]);
      if (gestureRef.current.startDist > 0) {
        const nextScale = Math.min(
          4,
          Math.max(1, gestureRef.current.startScale * (dist / gestureRef.current.startDist))
        );
        setScale(nextScale);
        if (nextScale <= 1.02) {
          setOffset({ x: 0, y: 0 });
        }
      }
      return;
    }
    if (gestureRef.current.mode === 'pan_or_swipe' && e.touches.length === 1) {
      const dx = e.touches[0].clientX - gestureRef.current.startX;
      const dy = e.touches[0].clientY - gestureRef.current.startY;
      if (scale > 1.05) {
        const maxPan = 220 * (scale - 1);
        setOffset({
          x: Math.max(-maxPan, Math.min(maxPan, gestureRef.current.startOffsetX + dx)),
          y: Math.max(-maxPan, Math.min(maxPan, gestureRef.current.startOffsetY + dy)),
        });
        return;
      }

      if (gestureRef.current.dragAxis === 'none' && (Math.abs(dx) > 10 || Math.abs(dy) > 10)) {
        if (dy > 0 && Math.abs(dy) > Math.abs(dx) * 1.15) {
          gestureRef.current.dragAxis = 'y';
        } else if (!gestureRef.current.ignoreEdgeSwipe && Math.abs(dx) > Math.abs(dy)) {
          gestureRef.current.dragAxis = 'x';
        }
      }

      if (gestureRef.current.dragAxis === 'y') {
        setPullDownY(Math.max(0, Math.min(260, dy)));
      }
    }
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    if (
      gestureRef.current.mode === 'pan_or_swipe' &&
      scale <= 1.05 &&
      e.changedTouches.length === 1
    ) {
      const dx = e.changedTouches[0].clientX - gestureRef.current.startX;
      const dy = e.changedTouches[0].clientY - gestureRef.current.startY;
      const elapsed = Date.now() - gestureRef.current.startTime;

      if (gestureRef.current.dragAxis === 'y') {
        if (dy > 85 || (dy > 48 && elapsed < 260)) {
          setPullDownY(0);
          onClose();
          return;
        }
      } else if (
        gestureRef.current.dragAxis === 'x' &&
        !gestureRef.current.ignoreEdgeSwipe
      ) {
        if (dx < -55 && pageIdx < pages.length - 1) {
          goToPage(pageIdx + 1);
        } else if (dx > 55 && pageIdx > 0) {
          goToPage(pageIdx - 1);
        }
      }
    }
    setPullDownY(0);
    if (e.touches.length === 0) {
      gestureRef.current.mode = 'none';
      gestureRef.current.dragAxis = 'none';
    }
  };

  const backdropOpacity = Math.max(0.35, 0.96 - pullDownY / 360);

  return (
    <div
      className="fixed inset-0 z-50 text-white flex flex-col"
      style={{ backgroundColor: `rgba(0, 0, 0, ${backdropOpacity.toFixed(2)})` }}
    >
      {/* Top Bar with iPhone notch/Dynamic Island safe area & prominent top-left Atrás */}
      <div className="relative z-20 shrink-0 flex items-center justify-between gap-2 px-3 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] bg-gradient-to-b from-black/85 via-black/65 to-transparent border-b border-white/15">
        <button
          type="button"
          onClick={onClose}
          aria-label="Volver a informes médicos"
          className="min-h-[44px] min-w-[44px] px-3 rounded-2xl bg-black/60 backdrop-blur-md border border-white/30 text-white text-sm font-semibold flex items-center gap-0.5 shrink-0 active:scale-[0.97]"
        >
          <ChevronLeft className="w-5 h-5 -ml-1" />
          <span>Atrás</span>
        </button>

        <div className="min-w-0 flex-1 px-1">
          <p className="text-sm font-semibold truncate">
            {report.title || typeMeta?.label || 'Informe médico'}
          </p>
          <p className="text-xs text-white/75 truncate">
            {formatReportDateES(report.dateISO)} · {typeMeta?.shortLabel ?? report.reportType}
            {pages.length > 0 ? ` · ${pageIdx + 1}/${pages.length}` : ''}
          </p>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => {
              const next = Math.max(1, Number((scale - 0.5).toFixed(2)));
              setScale(next);
              if (next <= 1.02) setOffset({ x: 0, y: 0 });
            }}
            aria-label="Alejar"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-black/50 border border-white/20 hover:bg-white/15"
          >
            <ZoomOut className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={() => setScale((s) => Math.min(4, Number((s + 0.5).toFixed(2))))}
            aria-label="Acercar"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-black/50 border border-white/20 hover:bg-white/15"
          >
            <ZoomIn className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Main Pinch, Swipe-Page & Swipe-Down Image Stage */}
      <div
        className="relative flex-1 min-h-0 overflow-hidden flex items-center justify-center touch-none select-none"
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
      >
        {loading ? (
          <div className="flex flex-col items-center gap-2 text-white/75 text-sm">
            <Loader2 className="w-7 h-7 animate-spin" />
            <span>Cargando páginas...</span>
          </div>
        ) : loadError ? (
          <p className="text-sm text-red-300 px-6 text-center">{loadError}</p>
        ) : currentPage ? (
          <>
            <img
              src={currentPage.imageDataUrl}
              alt={`Página ${pageIdx + 1}`}
              draggable={false}
              style={{
                transform: `translate3d(${offset.x}px, ${offset.y + pullDownY}px, 0) scale(${scale})`,
              }}
              className="max-w-full max-h-full object-contain transition-transform duration-75 ease-out"
            />
            {pages.length > 1 && pageIdx > 0 && (
              <button
                type="button"
                onClick={() => goToPage(pageIdx - 1)}
                aria-label="Página anterior"
                className="absolute left-2 top-1/2 -translate-y-1/2 min-h-[48px] min-w-[48px] rounded-full bg-black/60 border border-white/25 flex items-center justify-center"
              >
                <ChevronLeft className="w-6 h-6" />
              </button>
            )}
            {pages.length > 1 && pageIdx < pages.length - 1 && (
              <button
                type="button"
                onClick={() => goToPage(pageIdx + 1)}
                aria-label="Página siguiente"
                className="absolute right-2 top-1/2 -translate-y-1/2 min-h-[48px] min-w-[48px] rounded-full bg-black/60 border border-white/25 flex items-center justify-center"
              >
                <ChevronRight className="w-6 h-6" />
              </button>
            )}
          </>
        ) : (
          <p className="text-sm text-white/70">Este informe no tiene páginas visibles.</p>
        )}
      </div>

      {/* Bottom Metadata & Actions */}
      <div className="relative z-20 shrink-0 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] border-t border-white/15 bg-black/85 space-y-2.5">
        {report.notes && (
          <p className="text-xs text-white/85 leading-relaxed max-h-16 overflow-y-auto">
            {report.notes}
          </p>
        )}

        {!confirmDelete ? (
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!currentPage}
              onClick={handleShareOrDownload}
              className="flex-1 min-h-[48px] px-4 rounded-2xl bg-[var(--nido-sage)] text-white text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {typeof navigator !== 'undefined' && 'share' in navigator ? (
                <Share2 className="w-4 h-4" />
              ) : (
                <Download className="w-4 h-4" />
              )}
              <span>Compartir / Descargar</span>
            </button>

            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="min-h-[48px] px-4 rounded-2xl bg-white/10 border border-white/20 text-red-300 text-sm font-semibold flex items-center justify-center gap-1.5"
            >
              <Trash2 className="w-4 h-4" />
              <span>Eliminar</span>
            </button>
          </div>
        ) : (
          <div className="rounded-2xl bg-red-950/70 border border-red-400/40 p-3 flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-red-100">
              ¿Eliminar este informe de ambos móviles?
            </span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setConfirmDelete(false)}
                className="min-h-[40px] px-3 rounded-xl bg-white/15 text-xs font-semibold"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={async () => {
                  setDeleting(true);
                  await onDelete(report.id);
                }}
                className="min-h-[40px] px-3 rounded-xl bg-red-600 text-white text-xs font-semibold"
              >
                {deleting ? 'Borrando...' : 'Sí, eliminar'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
