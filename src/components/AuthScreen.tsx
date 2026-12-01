import React, { useState } from 'react';
import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
} from 'firebase/auth';
import { Mail, RefreshCw, ShieldCheck, LogOut } from 'lucide-react';
import { auth, googleProvider } from '@/src/lib/firebase';
import { useNido } from '@/src/contexts/NidoContext';
import { PWAInstallButton } from '@/src/components/PWAInstallBanner';
import welcomeIllustration from '@/src/assets/images/nido_welcome_illustration_1796036320951.jpg';

export const AuthScreen: React.FC = () => {
  const { user, refreshUser, signOut } = useNido();
  const [mode, setMode] = useState<'login' | 'register' | 'reset'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [imgError, setImgError] = useState(false);

  const handleGoogle = async () => {
    setError(null);
    setInfo(null);
    setLoading(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('popup-closed-by-user')) {
        setError('Inicio de sesión cancelado.');
      } else {
        setError('No se pudo iniciar sesión con Google. Inténtalo de nuevo.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setLoading(true);
    try {
      if (mode === 'reset') {
        await sendPasswordResetEmail(auth, email.trim());
        setInfo('Te hemos enviado un correo para restablecer la contraseña.');
        setMode('login');
      } else if (mode === 'register') {
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        await sendEmailVerification(cred.user);
        setInfo('Cuenta creada. Revisa tu correo y pulsa el enlace de verificación.');
      } else {
        await signInWithEmailAndPassword(auth, email.trim(), password);
      }
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code ?? '';
      if (code === 'auth/operation-not-allowed') {
        setError(
          'El acceso con correo/contraseña aún no está activado en Firebase Console (Authentication → Sign-in method → Correo electrónico/contraseña). Puedes entrar con Google ahora mismo.'
        );
      } else if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
        setError('Correo o contraseña incorrectos.');
      } else if (code === 'auth/email-already-in-use') {
        setError('Ese correo ya tiene cuenta. Prueba a iniciar sesión.');
      } else if (code === 'auth/weak-password') {
        setError('La contraseña debe tener al menos 6 caracteres.');
      } else {
        setError('No se pudo completar el acceso. Revisa los datos e inténtalo de nuevo.');
      }
    } finally {
      setLoading(false);
    }
  };

  // Email verification gate (ensures request.auth.token.email_verified == true in Firestore rules)
  if (user && !user.emailVerified) {
    return (
      <div className="min-h-dvh flex items-center justify-center p-5 pt-safe pb-safe bg-[var(--nido-bg)] text-[var(--nido-text)]">
        <div className="w-full max-w-md rounded-3xl bg-[var(--nido-surface)] border border-[var(--nido-border)] p-6 space-y-5">
          <div className="w-12 h-12 rounded-2xl bg-[var(--nido-sage-soft)] text-[var(--nido-sage)] flex items-center justify-center">
            <Mail className="w-6 h-6" />
          </div>
          <div className="space-y-2">
            <h1 className="text-2xl font-serif-nido font-semibold">Verifica tu correo</h1>
            <p className="text-sm text-[var(--nido-text-muted)] leading-relaxed">
              Hemos enviado un enlace de verificación a <strong>{user.email}</strong>. Pulsa el enlace en tu correo para proteger los datos de tu bebé.
            </p>
          </div>
          {info && (
            <div className="rounded-2xl bg-[var(--nido-sage-soft)] p-3 text-sm text-[var(--nido-sage-strong)]">
              {info}
            </div>
          )}
          {error && (
            <div className="rounded-2xl bg-red-500/10 border border-red-500/30 p-3 text-sm text-red-700 dark:text-red-300">
              {error}
            </div>
          )}
          <div className="space-y-2.5">
            <button
              type="button"
              onClick={refreshUser}
              className="w-full min-h-[50px] rounded-2xl bg-[var(--nido-sage)] text-white font-semibold flex items-center justify-center gap-2"
            >
              <RefreshCw className="w-4 h-4" />
              Ya he verificado mi correo
            </button>
            <button
              type="button"
              onClick={async () => {
                setError(null);
                try {
                  await sendEmailVerification(user);
                  setInfo('Correo reenviado. Revisa también la carpeta de spam.');
                } catch {
                  setError('Espera un momento antes de reenviar otro correo.');
                }
              }}
              className="w-full min-h-[46px] rounded-2xl bg-[var(--nido-surface-muted)] text-sm font-medium"
            >
              Reenviar correo de verificación
            </button>
            <button
              type="button"
              onClick={signOut}
              className="w-full min-h-[44px] text-sm text-[var(--nido-text-muted)] flex items-center justify-center gap-1.5"
            >
              <LogOut className="w-4 h-4" />
              Usar otra cuenta
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-dvh bg-[var(--nido-bg)] text-[var(--nido-text)] flex flex-col lg:grid lg:grid-cols-2">
      {/* Warm Editorial Visual Column */}
      <div className="relative flex flex-col justify-between p-6 pt-safe lg:p-12 bg-[var(--nido-sage-soft)]/60 border-b lg:border-b-0 lg:border-r border-[var(--nido-border)]">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <img
              src={`${import.meta.env.BASE_URL}icon.svg`}
              alt="Logo de Nido"
              className="w-9 h-9 rounded-xl shadow-xs"
              referrerPolicy="no-referrer"
            />
            <span className="font-serif-nido text-xl font-semibold tracking-tight">Nido</span>
          </div>
          <PWAInstallButton compact />
        </div>

        <div className="my-6 lg:my-auto space-y-5 max-w-lg mx-auto lg:mx-0">
          <div className="overflow-hidden rounded-3xl border border-[var(--nido-border)] bg-[var(--nido-surface)] aspect-[4/3]">
            {!imgError ? (
              <img
                src={welcomeIllustration}
                alt="Cuna de mimbre tranquila con luz de mañana"
                className="w-full h-full object-cover"
                referrerPolicy="no-referrer"
                onError={() => setImgError(true)}
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-[#6B8E76]/20 to-[#E8E2D4] p-6 text-center">
                <span className="font-serif-nido text-2xl text-[var(--nido-sage-strong)]">
                  Un refugio tranquilo para vuestros primeros meses
                </span>
              </div>
            )}
          </div>
          <div className="space-y-2">
            <h1 className="text-2xl sm:text-3xl font-serif-nido font-semibold leading-tight text-balance">
              Cuidados del bebé y posparto, con una sola mano
            </h1>
            <p className="text-sm sm:text-base text-[var(--nido-text-muted)] leading-relaxed">
              Sincronizado en tiempo real entre Mamá y Papá. Sin ruido, pensado para la noche y privado solo para vosotros dos.
            </p>
          </div>
        </div>

        <div className="hidden lg:flex items-center gap-2 text-xs text-[var(--nido-text-muted)]">
          <ShieldCheck className="w-4 h-4 text-[var(--nido-sage)] shrink-0" />
          <span>Datos cifrados y visibles únicamente para los dos miembros de vuestra familia.</span>
        </div>
      </div>

      {/* Sign-In Form Column */}
      <div className="flex items-center justify-center p-6 lg:p-12">
        <div className="w-full max-w-md space-y-6">
          <div className="space-y-1">
            <h2 className="text-xl font-semibold">
              {mode === 'login'
                ? 'Entrar a vuestro Nido'
                : mode === 'register'
                ? 'Crear cuenta'
                : 'Recuperar contraseña'}
            </h2>
            <p className="text-sm text-[var(--nido-text-muted)]">
              Cada progenitor entra con su propia cuenta y luego os unís con el código familiar.
            </p>
          </div>

          {error && (
            <div className="rounded-2xl bg-red-500/10 border border-red-500/30 p-3.5 text-sm text-red-700 dark:text-red-300 leading-relaxed">
              {error}
            </div>
          )}
          {info && (
            <div className="rounded-2xl bg-[var(--nido-sage-soft)] p-3.5 text-sm text-[var(--nido-sage-strong)]">
              {info}
            </div>
          )}

          <button
            type="button"
            disabled={loading}
            onClick={handleGoogle}
            className="w-full min-h-[52px] rounded-2xl bg-[var(--nido-surface)] border border-[var(--nido-border)] font-semibold text-base flex items-center justify-center gap-3 hover:bg-[var(--nido-surface-muted)] active:scale-[0.99] transition-all disabled:opacity-60"
          >
            <svg className="w-5 h-5" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
              />
              <path
                fill="#FBBC05"
                d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
              />
              <path
                fill="#EA4335"
                d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
              />
            </svg>
            <span>Continuar con Google</span>
          </button>

          <div className="flex items-center gap-3 text-xs text-[var(--nido-text-muted)]">
            <div className="h-px flex-1 bg-[var(--nido-border)]" />
            <span>o con correo electrónico</span>
            <div className="h-px flex-1 bg-[var(--nido-border)]" />
          </div>

          <form onSubmit={handleEmailSubmit} className="space-y-3.5">
            <div>
              <label className="block text-xs font-medium text-[var(--nido-text-muted)] mb-1">
                Correo electrónico
              </label>
              <input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="nombre@ejemplo.com"
                className="w-full min-h-[48px] rounded-2xl bg-[var(--nido-surface)] border border-[var(--nido-border)] px-4 text-base focus:outline-2 focus:outline-[var(--nido-sage)]"
              />
            </div>

            {mode !== 'reset' && (
              <div>
                <label className="block text-xs font-medium text-[var(--nido-text-muted)] mb-1">
                  Contraseña
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Mínimo 6 caracteres"
                  className="w-full min-h-[48px] rounded-2xl bg-[var(--nido-surface)] border border-[var(--nido-border)] px-4 text-base focus:outline-2 focus:outline-[var(--nido-sage)]"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-[52px] rounded-2xl bg-[var(--nido-sage)] text-white font-semibold text-base active:scale-[0.99] transition-transform disabled:opacity-60"
            >
              {loading
                ? 'Un momento...'
                : mode === 'login'
                ? 'Entrar con correo'
                : mode === 'register'
                ? 'Crear cuenta'
                : 'Enviar correo'}
            </button>
          </form>

          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            {mode === 'login' ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setMode('register');
                    setError(null);
                  }}
                  className="min-h-[44px] font-medium text-[var(--nido-sage)]"
                >
                  Crear cuenta nueva
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('reset');
                    setError(null);
                  }}
                  className="min-h-[44px] text-[var(--nido-text-muted)]"
                >
                  Olvidé la contraseña
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError(null);
                }}
                className="min-h-[44px] font-medium text-[var(--nido-sage)]"
              >
                Volver a iniciar sesión
              </button>
            )}
          </div>

          <p className="text-xs text-[var(--nido-text-muted)] leading-relaxed pt-2 border-t border-[var(--nido-border)]">
            Esta app es orientativa y no sustituye la valoración de tu pediatra, matrona o médico. Ante cualquier duda, consulta.
          </p>
        </div>
      </div>
    </div>
  );
};
