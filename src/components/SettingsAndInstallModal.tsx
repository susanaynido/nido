import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Baby,
  Bell,
  Check,
  Copy,
  DatabaseBackup,
  Download,
  FileSpreadsheet,
  LogOut,
  Moon,
  Share2,
  Sun,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { useNido } from '@/src/contexts/NidoContext';
import { useHistoryBack } from '@/src/hooks/useHistoryBack';
import { InstallGuideModal, PWAInstallButton } from '@/src/components/PWAInstallBanner';
import { parseDatetimeLocalToISO, toDatetimeLocalValue } from '@/src/lib/clinical';
import {
  DEFAULT_NOTIFICATION_PREFS,
  type DeliveryType,
  type NightModePref,
} from '@/src/types/nido';

export const SettingsAndInstallModal: React.FC<{
  open: boolean;
  onClose: () => void;
}> = ({ open, onClose }) => {
  const {
    family,
    members,
    profile,
    medicalReports,
    updateNightMode,
    updateFamilyConfig,
    updateNotificationPrefs,
    enablePushNotifications,
    exportBackupJson,
    exportEventsCsv,
    importBackupJson,
    downloadAllReportsZip,
    clearAllTestData,
    signOut,
  } = useNido();

  useHistoryBack(open, onClose);

  const [copied, setCopied] = useState(false);
  const [notifMsg, setNotifMsg] = useState<string | null>(null);
  const [showInstallGuide, setShowInstallGuide] = useState(false);

  // Editable baby config
  const [editBabyOpen, setEditBabyOpen] = useState(false);
  const [babyName, setBabyName] = useState('');
  const [birthDateTime, setBirthDateTime] = useState('');
  const [birthWeightGrams, setBirthWeightGrams] = useState('');
  const [gestationalWeeks, setGestationalWeeks] = useState('');
  const [deliveryType, setDeliveryType] = useState<DeliveryType>('vaginal');
  const [hadTear, setHadTear] = useState(false);
  const [babySavedMsg, setBabySavedMsg] = useState(false);

  // Backup import & zip export
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [backupStatus, setBackupStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [importing, setImporting] = useState(false);
  const [exportingType, setExportingType] = useState<'json' | 'csv' | null>(null);
  const [downloadingZip, setDownloadingZip] = useState(false);

  // Test mode clear
  const [confirmClear, setConfirmClear] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [clearMsg, setClearMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!family || !open) return;
    setBabyName(family.babyName);
    const ms = new Date(family.birthDateTime).getTime();
    setBirthDateTime(toDatetimeLocalValue(Number.isNaN(ms) ? Date.now() : ms));
    setBirthWeightGrams(String(family.birthWeightGrams));
    setGestationalWeeks(String(family.gestationalWeeks));
    setDeliveryType(family.deliveryType);
    setHadTear(family.hadEpisiotomyOrTear);
    setConfirmClear(false);
    setClearMsg(null);
    setBackupStatus(null);
  }, [family, open]);

  if (!open || !family) return null;

  const prefs = profile?.notificationPrefs ?? DEFAULT_NOTIFICATION_PREFS;
  const inviteUrl = `${window.location.origin}${import.meta.env.BASE_URL}?codigo=${family.inviteCode}`;

  const handleCopyInvite = async () => {
    try {
      await navigator.clipboard.writeText(
        `Únete a nuestro Nido (${family.babyName}) con el código ${family.inviteCode}: ${inviteUrl}`
      );
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      // Fallback ignored
    }
  };

  const handleShareInvite = async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: `Nido · ${family.babyName}`,
          text: `Únete a nuestro diario de ${family.babyName}. Código: ${family.inviteCode}`,
          url: inviteUrl,
        });
        return;
      } catch {
        // user cancelled
      }
    }
    await handleCopyInvite();
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImporting(true);
    setBackupStatus(null);
    try {
      const text = await file.text();
      const res = await importBackupJson(text);
      setBackupStatus({
        ok: true,
        text: `Copia importada correctamente (${res.importedCount} registros restaurados).`,
      });
    } catch (err) {
      setBackupStatus({
        ok: false,
        text: err instanceof Error ? err.message : 'No se pudo importar la copia.',
      });
    } finally {
      setImporting(false);
    }
  };

  const handleConfirmClear = async () => {
    setClearing(true);
    setClearMsg(null);
    try {
      const res = await clearAllTestData();
      setConfirmClear(false);
      if (res.partnerCheckinsRemaining > 0) {
        setClearMsg(
          `Se han borrado ${res.deletedCount} registros. Quedan ${res.partnerCheckinsRemaining} check-ins de tu pareja (por privacidad, cada miembro borra los suyos).`
        );
      } else {
        setClearMsg(`Listo: ${res.deletedCount} registros de prueba eliminados.`);
      }
    } catch {
      setClearMsg('No se pudieron borrar todos los datos. Inténtalo de nuevo.');
    } finally {
      setClearing(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-xs pt-[max(0.75rem,env(safe-area-inset-top))]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-t-3xl sm:rounded-3xl bg-[var(--nido-surface)] text-[var(--nido-text)] border border-[var(--nido-border)] p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] space-y-5 max-h-[calc(100dvh-max(0.75rem,env(safe-area-inset-top))-0.5rem)] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-10 h-1.5 rounded-full bg-[var(--nido-border)] mx-auto sm:hidden" />
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar ajustes"
            className="min-h-[44px] min-w-[44px] px-3 rounded-xl bg-[var(--nido-surface-muted)] border border-[var(--nido-border)] text-xs font-semibold flex items-center gap-1 shrink-0 active:scale-[0.97]"
          >
            <X className="w-4 h-4" />
            <span>Cerrar</span>
          </button>
          <h2 className="text-xl font-semibold truncate">Ajustes, familia y copia</h2>
        </div>

        {/* Invite Partner */}
        <div className="rounded-3xl bg-[var(--nido-sage-soft)] border border-[var(--nido-sage)]/25 p-4 space-y-3">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-[var(--nido-sage-strong)]" />
            <h3 className="text-sm font-semibold text-[var(--nido-sage-strong)]">
              Pareja conectada ({members.length}/2)
            </h3>
          </div>
          <div className="flex flex-wrap gap-2 text-xs">
            {members.map((m) => (
              <span
                key={m.uid}
                className="px-2.5 py-1 rounded-xl bg-[var(--nido-surface)] border border-[var(--nido-border)] font-medium"
              >
                {m.role === 'mama' ? '👩 Mamá' : '👨 Papá'}: {m.displayName}
              </span>
            ))}
          </div>
          {members.length < 2 && (
            <div className="space-y-2 pt-1">
              <p className="text-xs text-[var(--nido-text-muted)]">
                Comparte este código o enlace con tu pareja para sincronizar los dos móviles:
              </p>
              <div className="flex items-center gap-2">
                <div className="flex-1 min-h-[46px] rounded-xl bg-[var(--nido-surface)] border border-[var(--nido-border)] px-3 flex items-center justify-center font-bold tracking-widest text-base">
                  {family.inviteCode}
                </div>
                <button
                  type="button"
                  onClick={handleCopyInvite}
                  className="min-h-[46px] px-3.5 rounded-xl bg-[var(--nido-surface)] border border-[var(--nido-border)] text-xs font-semibold flex items-center gap-1.5"
                >
                  {copied ? (
                    <Check className="w-4 h-4 text-[var(--nido-sage)]" />
                  ) : (
                    <Copy className="w-4 h-4" />
                  )}
                  <span>{copied ? 'Copiado' : 'Copiar'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleShareInvite}
                  className="min-h-[46px] px-3.5 rounded-xl bg-[var(--nido-sage)] text-white text-xs font-semibold flex items-center gap-1.5"
                >
                  <Share2 className="w-4 h-4" />
                  <span>Enviar</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Install PWA Guide */}
        <div className="rounded-2xl border border-[var(--nido-border)] p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-sm font-semibold">Instalar en pantalla de inicio</p>
              <p className="text-xs text-[var(--nido-text-muted)]">
                iPhone (Safari) y Android (Chrome)
              </p>
            </div>
            <PWAInstallButton compact />
          </div>
          <button
            type="button"
            onClick={() => setShowInstallGuide(true)}
            className="w-full min-h-[44px] rounded-xl bg-[var(--nido-surface-muted)] text-xs font-semibold flex items-center justify-center gap-1.5"
          >
            <Download className="w-4 h-4" />
            Ver instrucciones paso a paso (iPhone / Android)
          </button>
        </div>

        {/* Baby & Birth Info Edit */}
        <div className="rounded-2xl border border-[var(--nido-border)] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Baby className="w-4 h-4 text-[var(--nido-sage)]" />
              <span className="text-sm font-semibold">Datos del bebé y nacimiento</span>
            </div>
            <button
              type="button"
              onClick={() => setEditBabyOpen(!editBabyOpen)}
              className="text-xs font-semibold text-[var(--nido-sage)]"
            >
              {editBabyOpen ? 'Ocultar' : 'Editar'}
            </button>
          </div>
          {editBabyOpen && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const parsedIso = parseDatetimeLocalToISO(birthDateTime) ?? family.birthDateTime;
                await updateFamilyConfig({
                  babyName: babyName.trim() || family.babyName,
                  birthDateTime: parsedIso,
                  birthWeightGrams: Number(birthWeightGrams) || family.birthWeightGrams,
                  gestationalWeeks: Number(gestationalWeeks) || family.gestationalWeeks,
                  deliveryType,
                  hadEpisiotomyOrTear: deliveryType === 'cesarea' ? false : hadTear,
                });
                setBabySavedMsg(true);
                window.setTimeout(() => setBabySavedMsg(false), 2500);
              }}
              className="space-y-3 text-xs pt-1"
            >
              <div>
                <label className="block text-[var(--nido-text-muted)] mb-1">Nombre del bebé</label>
                <input
                  type="text"
                  value={babyName}
                  onChange={(e) => setBabyName(e.target.value)}
                  maxLength={60}
                  className="w-full min-h-[42px] rounded-xl bg-[var(--nido-bg)] border border-[var(--nido-border)] px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-[var(--nido-text-muted)] mb-1">
                  Fecha y hora de nacimiento
                </label>
                <input
                  type="datetime-local"
                  value={birthDateTime}
                  onChange={(e) => setBirthDateTime(e.target.value)}
                  className="w-full min-h-[42px] rounded-xl bg-[var(--nido-bg)] border border-[var(--nido-border)] px-3 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[var(--nido-text-muted)] mb-1">
                    Peso al nacer (g)
                  </label>
                  <input
                    type="number"
                    min={400}
                    max={7000}
                    value={birthWeightGrams}
                    onChange={(e) => setBirthWeightGrams(e.target.value)}
                    className="w-full min-h-[42px] rounded-xl bg-[var(--nido-bg)] border border-[var(--nido-border)] px-3 text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[var(--nido-text-muted)] mb-1">Semanas</label>
                  <input
                    type="number"
                    min={22}
                    max={44}
                    value={gestationalWeeks}
                    onChange={(e) => setGestationalWeeks(e.target.value)}
                    className="w-full min-h-[42px] rounded-xl bg-[var(--nido-bg)] border border-[var(--nido-border)] px-3 text-sm tabular-nums"
                  />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {[
                  { id: 'vaginal' as const, label: 'Vaginal' },
                  { id: 'vaginal_instrumental' as const, label: 'Instrumental' },
                  { id: 'cesarea' as const, label: 'Cesárea' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setDeliveryType(opt.id)}
                    className={`min-h-[40px] rounded-xl border font-semibold ${
                      deliveryType === opt.id
                        ? 'border-[var(--nido-sage)] bg-[var(--nido-sage-soft)]'
                        : 'border-[var(--nido-border)]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              {deliveryType !== 'cesarea' && (
                <label className="flex items-center justify-between min-h-[40px] px-1 cursor-pointer">
                  <span>Episiotomía o desgarro</span>
                  <input
                    type="checkbox"
                    checked={hadTear}
                    onChange={(e) => setHadTear(e.target.checked)}
                    className="w-4 h-4 accent-[var(--nido-sage)]"
                  />
                </label>
              )}
              <button
                type="submit"
                className="w-full min-h-[44px] rounded-xl bg-[var(--nido-sage)] text-white font-semibold text-sm"
              >
                {babySavedMsg ? '✓ Datos actualizados' : 'Guardar datos del bebé'}
              </button>
            </form>
          )}
        </div>

        {/* Notifications & Reminders */}
        <div className="rounded-2xl border border-[var(--nido-border)] p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Bell className="w-4 h-4 text-[var(--nido-sage)]" />
              <h3 className="text-sm font-semibold">Notificaciones y recordatorios</h3>
            </div>
            <button
              type="button"
              onClick={async () => {
                const res = await enablePushNotifications();
                setNotifMsg(
                  res.granted
                    ? 'Permiso de notificaciones activado.'
                    : res.reason || 'No se pudo activar. En iPhone añade antes la app a pantalla de inicio.'
                );
              }}
              className="min-h-[40px] px-3 rounded-xl bg-[var(--nido-sage)] text-white text-xs font-semibold"
            >
              Activar avisos
            </button>
          </div>
          {notifMsg && (
            <p className="text-xs text-[var(--nido-sage-strong)] bg-[var(--nido-sage-soft)] p-2.5 rounded-xl">
              {notifMsg}
            </p>
          )}
          <div className="space-y-2.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span>Recordar toma tras</span>
              <select
                value={prefs.feedingIntervalHours}
                onChange={(e) =>
                  updateNotificationPrefs({
                    ...prefs,
                    feedingIntervalHours: Number(e.target.value),
                  })
                }
                className="min-h-[40px] rounded-xl bg-[var(--nido-bg)] border border-[var(--nido-border)] px-2.5 font-semibold"
              >
                <option value={2}>2 horas</option>
                <option value={2.5}>2,5 horas</option>
                <option value={3}>3 horas</option>
                <option value={3.5}>3,5 horas</option>
                <option value={4}>4 horas</option>
              </select>
            </div>
            <label className="flex items-center justify-between min-h-[42px] cursor-pointer">
              <span>Silenciar aviso de toma de noche (23:00–07:00)</span>
              <input
                type="checkbox"
                checked={prefs.quietHoursEnabled}
                onChange={(e) =>
                  updateNotificationPrefs({ ...prefs, quietHoursEnabled: e.target.checked })
                }
                className="w-4 h-4 accent-[var(--nido-sage)]"
              />
            </label>
            <label className="flex items-center justify-between min-h-[42px] cursor-pointer">
              <span>Aviso pañales a media tarde</span>
              <input
                type="checkbox"
                checked={prefs.diaperAfternoonAlert}
                onChange={(e) =>
                  updateNotificationPrefs({ ...prefs, diaperAfternoonAlert: e.target.checked })
                }
                className="w-4 h-4 accent-[var(--nido-sage)]"
              />
            </label>
            <label className="flex items-center justify-between min-h-[42px] cursor-pointer">
              <span>Recordatorio check-in de Mamá</span>
              <input
                type="checkbox"
                checked={prefs.mamaCheckinReminder}
                onChange={(e) =>
                  updateNotificationPrefs({ ...prefs, mamaCheckinReminder: e.target.checked })
                }
                className="w-4 h-4 accent-[var(--nido-sage)]"
              />
            </label>
            <label className="flex items-center justify-between min-h-[42px] gap-2 cursor-pointer">
              <span>Aviso en la app al acercarse la ventana de sueño (~10 min antes)</span>
              <input
                type="checkbox"
                checked={prefs.sleepWindowAlert ?? true}
                onChange={(e) =>
                  updateNotificationPrefs({ ...prefs, sleepWindowAlert: e.target.checked })
                }
                className="w-4 h-4 accent-[var(--nido-sage)] shrink-0"
              />
            </label>
          </div>
        </div>

        {/* Night Mode */}
        <div className="rounded-2xl border border-[var(--nido-border)] p-4 space-y-2.5">
          <div className="flex items-center gap-2">
            <Moon className="w-4 h-4 text-[var(--nido-sage)]" />
            <span className="text-sm font-semibold">Modo noche (brillo suave)</span>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                { id: 'auto', label: 'Automático' },
                { id: 'oscuro', label: 'Oscuro' },
                { id: 'claro', label: 'Claro' },
              ] as { id: NightModePref; label: string }[]
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => updateNightMode(m.id)}
                className={`min-h-[44px] rounded-xl border text-xs font-semibold flex items-center justify-center gap-1 ${
                  (family.nightMode ?? 'auto') === m.id
                    ? 'border-[var(--nido-sage)] bg-[var(--nido-sage-soft)] text-[var(--nido-sage-strong)]'
                    : 'border-[var(--nido-border)]'
                }`}
              >
                {m.id === 'claro' && <Sun className="w-3.5 h-3.5" />}
                {m.id === 'oscuro' && <Moon className="w-3.5 h-3.5" />}
                <span>{m.label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Feeding Type Quick Adjust */}
        <div className="rounded-2xl border border-[var(--nido-border)] p-4 space-y-2.5">
          <span className="text-sm font-semibold block">Tipo de alimentación</span>
          <div className="grid grid-cols-3 gap-2">
            {[
              { id: 'lactancia_materna' as const, label: 'Pecho' },
              { id: 'mixta' as const, label: 'Mixta' },
              { id: 'formula' as const, label: 'Fórmula' },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => updateFamilyConfig({ feedingType: opt.id })}
                className={`min-h-[44px] rounded-xl border text-xs font-semibold ${
                  family.feedingType === opt.id
                    ? 'border-[var(--nido-sage)] bg-[var(--nido-sage-soft)] text-[var(--nido-sage-strong)]'
                    : 'border-[var(--nido-border)]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Backup Export & Import */}
        <div className="rounded-2xl border border-[var(--nido-border)] p-4 space-y-3">
          <div className="flex items-center gap-2">
            <DatabaseBackup className="w-4 h-4 text-[var(--nido-sage)]" />
            <div>
              <h3 className="text-sm font-semibold">Copia de seguridad</h3>
              <p className="text-xs text-[var(--nido-text-muted)]">
                Exporta todo para guardarlo o restaurarlo cuando quieras.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={exportingType !== null}
              onClick={async () => {
                setExportingType('json');
                try {
                  await exportBackupJson();
                } finally {
                  setExportingType(null);
                }
              }}
              className="min-h-[46px] px-3 rounded-xl bg-[var(--nido-surface-muted)] text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-60"
            >
              <Download className="w-4 h-4 text-[var(--nido-sage)]" />
              <span>{exportingType === 'json' ? 'Exportando...' : 'Exportar JSON'}</span>
            </button>
            <button
              type="button"
              disabled={exportingType !== null}
              onClick={async () => {
                setExportingType('csv');
                try {
                  await exportEventsCsv();
                } finally {
                  setExportingType(null);
                }
              }}
              className="min-h-[46px] px-3 rounded-xl bg-[var(--nido-surface-muted)] text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-60"
            >
              <FileSpreadsheet className="w-4 h-4 text-[var(--nido-sage)]" />
              <span>{exportingType === 'csv' ? 'Exportando...' : 'Exportar CSV'}</span>
            </button>
          </div>

          <button
            type="button"
            disabled={downloadingZip || medicalReports.length === 0}
            onClick={async () => {
              setDownloadingZip(true);
              setBackupStatus(null);
              try {
                const res = await downloadAllReportsZip();
                setBackupStatus({
                  ok: true,
                  text:
                    res.count > 0
                      ? `ZIP descargado con ${res.count} ${res.count === 1 ? 'informe médico' : 'informes médicos'}.`
                      : 'No hay informes médicos guardados todavía.',
                });
              } catch (err) {
                setBackupStatus({
                  ok: false,
                  text:
                    err instanceof Error
                      ? err.message
                      : 'No se pudo generar el ZIP de informes médicos.',
                });
              } finally {
                setDownloadingZip(false);
              }
            }}
            className="w-full min-h-[46px] px-3 rounded-xl bg-[var(--nido-surface-muted)] text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-60"
          >
            <Download className="w-4 h-4 text-[var(--nido-sage)]" />
            <span>
              {downloadingZip
                ? 'Preparando ZIP de informes...'
                : `Descargar todos los informes (${medicalReports.length})`}
            </span>
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleImportFile}
            className="hidden"
          />
          <button
            type="button"
            disabled={importing}
            onClick={() => fileInputRef.current?.click()}
            className="w-full min-h-[46px] px-3 rounded-xl border border-[var(--nido-border)] text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-60"
          >
            <Upload className="w-4 h-4 text-[var(--nido-sage)]" />
            <span>{importing ? 'Importando copia...' : 'Importar copia de seguridad (.json)'}</span>
          </button>

          {backupStatus && (
            <p
              className={`text-xs p-2.5 rounded-xl ${
                backupStatus.ok
                  ? 'bg-[var(--nido-sage-soft)] text-[var(--nido-sage-strong)]'
                  : 'bg-red-500/12 text-red-700 dark:text-red-300'
              }`}
            >
              {backupStatus.text}
            </p>
          )}
        </div>

        {/* Test Mode: Clear All Test Data */}
        <div className="rounded-2xl border border-amber-500/35 bg-amber-500/8 p-4 space-y-3">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div>
              <h3 className="text-sm font-semibold">Modo prueba</h3>
              <p className="text-xs text-[var(--nido-text-muted)] leading-relaxed">
                Cuando hayáis probado la app y nazca el bebé, podéis dejar todo limpio sin desconectar vuestras cuentas.
              </p>
            </div>
          </div>

          {!confirmClear ? (
            <button
              type="button"
              onClick={() => {
                setConfirmClear(true);
                setClearMsg(null);
              }}
              className="w-full min-h-[46px] rounded-xl border border-red-500/40 text-red-700 dark:text-red-300 text-xs font-semibold flex items-center justify-center gap-1.5"
            >
              <Trash2 className="w-4 h-4" />
              <span>Borrar todos los datos de prueba</span>
            </button>
          ) : (
            <div className="rounded-xl bg-[var(--nido-surface)] border border-red-500/40 p-3 space-y-2.5">
              <p className="text-xs font-medium leading-relaxed">
                ¿Seguro? Se borrarán todas las tomas, pañales, sueño, pesos, medicación, banco de leche, informes médicos, alertas y cronómetros. Después podéis actualizar la fecha real de nacimiento arriba.
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={clearing}
                  onClick={() => setConfirmClear(false)}
                  className="min-h-[44px] rounded-xl bg-[var(--nido-surface-muted)] text-xs font-semibold"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={clearing}
                  onClick={handleConfirmClear}
                  className="min-h-[44px] rounded-xl bg-red-600 text-white text-xs font-semibold disabled:opacity-60"
                >
                  {clearing ? 'Borrando...' : 'Sí, borrar todo'}
                </button>
              </div>
            </div>
          )}

          {clearMsg && (
            <p className="text-xs text-[var(--nido-sage-strong)] bg-[var(--nido-sage-soft)] p-2.5 rounded-xl">
              {clearMsg}
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={signOut}
          className="w-full min-h-[48px] rounded-2xl border border-[var(--nido-border)] text-sm font-medium text-[var(--nido-text-muted)] flex items-center justify-center gap-2"
        >
          <LogOut className="w-4 h-4" />
          Cerrar sesión
        </button>

        <InstallGuideModal open={showInstallGuide} onClose={() => setShowInstallGuide(false)} />
      </div>
    </div>
  );
};
