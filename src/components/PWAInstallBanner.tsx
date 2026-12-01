import React, { useState } from 'react';
import { Download, Share, Smartphone, WifiOff, X } from 'lucide-react';
import { usePWAInstall } from '@/src/hooks/usePWAInstall';
import { useOnlineStatus } from '@/src/hooks/useOnlineStatus';
import { useHistoryBack } from '@/src/hooks/useHistoryBack';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed top-[max(0.75rem,env(safe-area-inset-top))] left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 rounded-xl bg-amber-900/95 text-amber-50 px-3.5 py-2 text-xs font-medium shadow-lg border border-amber-700/60"
    >
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>Sin conexión · Guardado local, sincronizará al volver</span>
    </div>
  );
};

export const InstallGuideModal: React.FC<{ open: boolean; onClose: () => void }> = ({
  open,
  onClose,
}) => {
  const { isInstallable, isInstalled, install } = usePWAInstall();
  useHistoryBack(open, onClose);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-xs pt-[max(0.75rem,env(safe-area-inset-top))] p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-t-3xl sm:rounded-3xl bg-[var(--nido-surface)] text-[var(--nido-text)] border border-[var(--nido-border)] p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] space-y-5 max-h-[calc(100dvh-max(0.75rem,env(safe-area-inset-top))-0.5rem)] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-10 h-1.5 rounded-full bg-[var(--nido-border)] mx-auto sm:hidden" />
        <div className="flex items-start gap-3">
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar guía"
            className="min-h-[44px] min-w-[44px] px-3 rounded-xl bg-[var(--nido-surface-muted)] border border-[var(--nido-border)] text-xs font-semibold flex items-center gap-1 shrink-0 active:scale-[0.97]"
          >
            <X className="w-4 h-4" />
            <span>Cerrar</span>
          </button>
          <div className="min-w-0">
            <h2 className="text-xl font-semibold">Instalar Nido en el móvil</h2>
            <p className="text-sm text-[var(--nido-text-muted)] mt-1">
              Úsala a pantalla completa sin barras del navegador y con icono propio.
            </p>
          </div>
        </div>

        {isInstalled ? (
          <div className="rounded-2xl bg-[var(--nido-sage-soft)] p-4 text-sm font-medium text-[var(--nido-sage-strong)]">
            Nido ya está instalada en este dispositivo en modo aplicación.
          </div>
        ) : isInstallable ? (
          <button
            type="button"
            onClick={async () => {
              const ok = await install();
              if (ok) onClose();
            }}
            className="w-full min-h-[52px] rounded-2xl bg-[var(--nido-sage)] text-white font-semibold flex items-center justify-center gap-2 active:scale-[0.99] transition-transform"
          >
            <Download className="w-5 h-5" />
            Instalar aplicación ahora
          </button>
        ) : null}

        <div className="space-y-4">
          <div className="rounded-2xl border border-[var(--nido-border)] p-4 space-y-2">
            <div className="flex items-center gap-2 font-semibold text-base">
              <Share className="w-4 h-4 text-[var(--nido-sage)]" />
              <span>En iPhone (Safari)</span>
            </div>
            <ol className="text-sm text-[var(--nido-text-muted)] space-y-1.5 list-decimal pl-5 leading-relaxed">
              <li>Abre Nido en <strong>Safari</strong> (no en Chrome ni desde WhatsApp).</li>
              <li>
                Pulsa el botón <strong>Compartir</strong> (el cuadrado con la flecha hacia arriba) en la barra inferior.
              </li>
              <li>
                Desliza hacia abajo y toca <strong>«Añadir a pantalla de inicio»</strong>.
              </li>
              <li>
                Pulsa <strong>Añadir</strong>. Desde iOS 16.4+, abrirla desde la pantalla de inicio también permite activar notificaciones.
              </li>
            </ol>
          </div>

          <div className="rounded-2xl border border-[var(--nido-border)] p-4 space-y-2">
            <div className="flex items-center gap-2 font-semibold text-base">
              <Smartphone className="w-4 h-4 text-[var(--nido-sage)]" />
              <span>En Android (Chrome)</span>
            </div>
            <ol className="text-sm text-[var(--nido-text-muted)] space-y-1.5 list-decimal pl-5 leading-relaxed">
              <li>Abre Nido en <strong>Google Chrome</strong>.</li>
              <li>
                Pulsa el menú <strong>⋮</strong> (arriba a la derecha) o el botón <strong>Instalar</strong> si aparece.
              </li>
              <li>
                Toca <strong>«Instalar aplicación»</strong> o <strong>«Añadir a pantalla de inicio»</strong> y confirma.
              </li>
            </ol>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="w-full min-h-[48px] rounded-2xl bg-[var(--nido-surface-muted)] font-medium text-sm"
        >
          Entendido
        </button>
      </div>
    </div>
  );
};

export const PWAInstallButton: React.FC<{ compact?: boolean }> = ({ compact }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [openGuide, setOpenGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <>
        <button
          type="button"
          onClick={install}
          className="min-h-[44px] px-3.5 rounded-xl bg-[var(--nido-sage)] text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 active:scale-[0.98] transition-transform"
        >
          <Download className="w-4 h-4" />
          <span>{compact ? 'Instalar' : 'Instalar Nido'}</span>
        </button>
      </>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpenGuide(true)}
        className="min-h-[44px] px-3 rounded-xl border border-[var(--nido-border)] bg-[var(--nido-surface)] text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0"
      >
        <Download className="w-3.5 h-3.5 text-[var(--nido-sage)]" />
        <span>{isIOS ? 'Instalar iPhone' : 'Instalar app'}</span>
      </button>
      <InstallGuideModal open={openGuide} onClose={() => setOpenGuide(false)} />
    </>
  );
};
