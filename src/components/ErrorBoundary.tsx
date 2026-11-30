import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  State
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'Se produjo un error inesperado.',
    };
  }

  componentDidCatch(error: Error) {
    console.error('Nido ErrorBoundary:', error);
  }

  render() {
    if (this.state.hasError) {
      let friendly = 'Algo ha fallado al sincronizar los datos.';
      if (this.state.message.includes('Missing or insufficient permissions')) {
        friendly = 'No tienes permiso para acceder a esta familia o la sesión ha caducado.';
      }
      return (
        <div className="min-h-dvh flex items-center justify-center p-6 bg-[var(--nido-bg)] text-[var(--nido-text)]">
          <div className="w-full max-w-md rounded-3xl bg-[var(--nido-surface)] border border-[var(--nido-border)] p-6 text-center space-y-4">
            <div className="mx-auto w-12 h-12 rounded-2xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <h2 className="text-xl font-semibold">Ha ocurrido un problema</h2>
            <p className="text-sm text-[var(--nido-text-muted)] leading-relaxed">
              {friendly}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="w-full min-h-[48px] rounded-2xl bg-[var(--nido-sage)] text-white font-medium flex items-center justify-center gap-2 active:scale-[0.99] transition-transform"
            >
              <RotateCcw className="w-4 h-4" />
              Recargar Nido
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
