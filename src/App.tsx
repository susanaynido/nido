import React, { useCallback, useEffect, useState } from 'react';
import {
  ChevronLeft,
  Clock,
  Heart,
  HelpCircle,
  Home,
  Settings,
  Stethoscope,
} from 'lucide-react';
import { NidoProvider, useNido } from '@/src/contexts/NidoContext';
import { setRootPopHandler } from '@/src/lib/backStack';
import { ErrorBoundary } from '@/src/components/ErrorBoundary';
import { AuthScreen } from '@/src/components/AuthScreen';
import { OnboardingScreen } from '@/src/components/OnboardingScreen';
import { HoyView } from '@/src/components/HoyView';
import { HistorialView } from '@/src/components/HistorialView';
import { MamaView } from '@/src/components/MamaView';
import { SaludView } from '@/src/components/SaludView';
import { EventEditModal } from '@/src/components/EventEditModal';
import { SettingsAndInstallModal } from '@/src/components/SettingsAndInstallModal';
import {
  InstallGuideModal,
  OfflineIndicator,
  PWAInstallButton,
} from '@/src/components/PWAInstallBanner';

type MainTab = 'hoy' | 'historial' | 'mama' | 'salud';

const NidoShell: React.FC = () => {
  const {
    authReady,
    user,
    family,
    familyLoading,
    dayOfLife,
    toast,
    undoToastEvent,
    setEditingEvent,
    events,
    dismissToast,
  } = useNido();

  const [tab, setTab] = useState<MainTab>('hoy');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);

  const navigateTab = useCallback(
    (nextTab: MainTab) => {
      if (nextTab === tab) return;
      setTab(nextTab);
      try {
        window.history.pushState({ __nidoTab: nextTab }, '');
      } catch {
        // Ignore history restrictions
      }
    },
    [tab]
  );

  useEffect(() => {
    try {
      const cur = window.history.state as { __nidoTab?: MainTab; __nidoBackToken?: number } | null;
      if (!cur?.__nidoTab && !cur?.__nidoBackToken) {
        window.history.replaceState({ __nidoTab: 'hoy' }, '');
      }
    } catch {
      // Ignore history restrictions
    }

    setRootPopHandler((state) => {
      const next = (state as { __nidoTab?: MainTab } | null)?.__nidoTab;
      if (next === 'hoy' || next === 'historial' || next === 'mama' || next === 'salud') {
        setTab(next);
      } else {
        setTab((prev) => (prev !== 'hoy' ? 'hoy' : prev));
      }
    });
    return () => setRootPopHandler(null);
  }, []);

  // Loading / custom splash screen
  if (!authReady || (user && user.emailVerified && familyLoading)) {
    return (
      <div className="min-h-dvh flex flex-col items-center justify-center bg-[var(--nido-bg)] text-[var(--nido-text)] gap-4 p-6">
        <img src={`${import.meta.env.BASE_URL}icon.svg`} alt="Nido" className="w-16 h-16 rounded-2xl shadow-sm" />
        <div className="text-center space-y-1">
          <h1 className="font-serif-nido text-2xl font-semibold">Nido</h1>
          <p className="text-xs text-[var(--nido-text-muted)]">Cargando vuestro diario...</p>
        </div>
      </div>
    );
  }

  // Unauthenticated or unverified email -> Auth Screen
  if (!user || !user.emailVerified) {
    return <AuthScreen />;
  }

  // Authenticated but no family configured yet -> Onboarding
  if (!family) {
    return <OnboardingScreen />;
  }

  const handleOpenToastDetails = () => {
    if (!toast) return;
    const found = events.find((e) => e.id === toast.eventId);
    dismissToast();
    if (found) setEditingEvent(found);
  };

  return (
    <div className="min-h-dvh bg-[var(--nido-bg)] text-[var(--nido-text)] flex flex-col">
      <OfflineIndicator />

      {/* Compact Top Bar */}
      <header className="sticky top-0 z-30 bg-[var(--nido-bg)]/90 backdrop-blur-md border-b border-[var(--nido-border)] pt-safe">
        <div className="max-w-4xl mx-auto px-4 h-14 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            {tab !== 'hoy' ? (
              <button
                type="button"
                onClick={() => navigateTab('hoy')}
                aria-label="Volver a Hoy"
                className="min-h-[44px] min-w-[44px] px-2.5 -ml-1.5 rounded-xl bg-[var(--nido-surface-muted)]/80 border border-[var(--nido-border)] text-xs font-semibold flex items-center gap-0.5 shrink-0 active:scale-[0.97]"
              >
                <ChevronLeft className="w-4 h-4" />
                <span>Hoy</span>
              </button>
            ) : (
              <img
                src={`${import.meta.env.BASE_URL}icon.svg`}
                alt="Nido"
                className="w-8 h-8 rounded-xl shrink-0"
                referrerPolicy="no-referrer"
              />
            )}
            <h1 className="font-serif-nido text-lg sm:text-xl font-semibold truncate">
              {family.babyName} · Día {dayOfLife} de vida
            </h1>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <div className="hidden sm:block">
              <PWAInstallButton compact />
            </div>
            <button
              type="button"
              onClick={() => setHelpOpen(true)}
              aria-label="Ayuda para instalar en el móvil"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[var(--nido-text-muted)] hover:bg-[var(--nido-surface-muted)]"
            >
              <HelpCircle className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              aria-label="Ajustes y pareja"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[var(--nido-text-muted)] hover:bg-[var(--nido-surface-muted)]"
            >
              <Settings className="w-5 h-5" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main
        className={`flex-1 w-full max-w-4xl mx-auto px-4 pt-4 ${
          tab === 'hoy'
            ? 'pb-[calc(14.5rem+env(safe-area-inset-bottom))]'
            : 'pb-[calc(6rem+env(safe-area-inset-bottom))]'
        }`}
      >
        {tab === 'hoy' && <HoyView onGoToTab={(t) => navigateTab(t)} />}
        {tab === 'historial' && <HistorialView />}
        {tab === 'mama' && <MamaView />}
        {tab === 'salud' && <SaludView />}
      </main>

      {/* 5-Second Undo & Add Details Toast */}
      {toast && (
        <div
          className={`fixed left-1/2 -translate-x-1/2 z-40 w-[calc(100%-2rem)] max-w-md rounded-2xl bg-[#1F2922] dark:bg-[#2A352E] text-[#F6F3EB] px-4 py-3 shadow-xl border border-white/10 flex items-center justify-between gap-2 text-xs sm:text-sm ${
            tab === 'hoy'
              ? 'bottom-[calc(13.25rem+max(0.5rem,env(safe-area-inset-bottom)))]'
              : 'bottom-[calc(4.75rem+max(0.5rem,env(safe-area-inset-bottom)))]'
          }`}
        >
          <span className="font-semibold truncate">{toast.label}</span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={undoToastEvent}
              className="min-h-[36px] px-2.5 rounded-xl bg-white/10 font-semibold hover:bg-white/20"
            >
              Deshacer
            </button>
            <button
              type="button"
              onClick={handleOpenToastDetails}
              className="min-h-[36px] px-2.5 rounded-xl bg-[var(--nido-sage)] text-white font-semibold"
            >
              Añadir detalles
            </button>
          </div>
        </div>
      )}

      {/* Fixed Bottom Tab Bar */}
      <nav
        aria-label="Navegación principal"
        className="fixed bottom-0 left-0 right-0 z-30 bg-[var(--nido-surface)]/95 backdrop-blur-md border-t border-[var(--nido-border)] pb-safe"
      >
        <div className="max-w-4xl mx-auto grid grid-cols-4 h-16">
          {(
            [
              { id: 'hoy', label: 'Hoy', icon: Home },
              { id: 'historial', label: 'Historial', icon: Clock },
              { id: 'mama', label: 'Mamá', icon: Heart },
              { id: 'salud', label: 'Salud', icon: Stethoscope },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigateTab(item.id)}
                className={`flex flex-col items-center justify-center gap-0.5 min-h-[44px] transition-colors ${
                  active
                    ? 'text-[var(--nido-sage-strong)] font-semibold'
                    : 'text-[var(--nido-text-muted)] font-medium'
                }`}
              >
                <Icon className={`w-5 h-5 ${active ? 'stroke-[2.4]' : 'stroke-[1.8]'}`} />
                <span className="text-[11px] tracking-tight">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      <EventEditModal />
      <SettingsAndInstallModal open={settingsOpen} onClose={() => setSettingsOpen(false)} />
      <InstallGuideModal open={helpOpen} onClose={() => setHelpOpen(false)} />
    </div>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <NidoProvider>
        <NidoShell />
      </NidoProvider>
    </ErrorBoundary>
  );
}
