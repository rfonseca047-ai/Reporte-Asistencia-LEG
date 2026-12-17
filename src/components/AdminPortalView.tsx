import React, { useState, useEffect } from 'react';
import { signInWithPopup, signOut, type User } from 'firebase/auth';
import { auth, googleProvider } from '../firebase';
import {
  ShieldCheck,
  Lock,
  LogIn,
  LogOut,
  MapPin,
  AlertCircle,
  UserCheck,
  ArrowRight,
  Copy,
  Check,
} from 'lucide-react';

interface AdminPortalViewProps {
  targetPath: '/' | '/corzo';
  authReady: boolean;
  currentUser: User | null;
  isUnauthorizedUser: boolean;
  onSignedIn?: (user: User) => void;
  onNavigate: (url: string) => void;
}

interface AuthErrorState {
  message: string;
  code?: string;
  unauthorizedDomain?: string;
}

export const AdminPortalView: React.FC<AdminPortalViewProps> = ({
  targetPath,
  authReady,
  currentUser,
  isUnauthorizedUser,
  onSignedIn,
  onNavigate,
}) => {
  const [submitting, setSubmitting] = useState(false);
  const [errorState, setErrorState] = useState<AuthErrorState | null>(null);
  const [copiedDomain, setCopiedDomain] = useState(false);

  useEffect(() => {
    document.title = 'CONTROL DE ASISTENCIA GRANT´S — ACCESO';
  }, []);

  const handleCopyDomain = async (domain: string) => {
    try {
      await navigator.clipboard.writeText(domain);
      setCopiedDomain(true);
      setTimeout(() => setCopiedDomain(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleGoogleSignIn = async () => {
    setErrorState(null);
    setSubmitting(true);
    try {
      const result = await signInWithPopup(auth, googleProvider);
      if (result.user && onSignedIn) {
        onSignedIn(result.user);
      }
    } catch (err: unknown) {
      console.error('Firebase Google Sign-In error:', err);
      const code = (err as { code?: string })?.code || '';
      const rawMessage = err instanceof Error ? err.message : String(err);

      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setErrorState({
          code,
          message: 'Inicio de sesión cancelado. Vuelva a tocar el botón y seleccione su cuenta de Google.',
        });
      } else if (code === 'auth/popup-blocked') {
        setErrorState({
          code,
          message:
            'El navegador bloqueó la ventana emergente de Google. Habilite ventanas emergentes para este sitio e intente nuevamente.',
        });
      } else if (code === 'auth/unauthorized-domain') {
        setErrorState({
          code,
          unauthorizedDomain: window.location.hostname,
          message: `Este dominio (${window.location.hostname}) aún no está autorizado en Firebase Authentication.`,
        });
      } else if (code === 'auth/operation-not-allowed') {
        setErrorState({
          code,
          message:
            'El inicio de sesión con Google no está habilitado en Firebase Console (Authentication -> Sign-in method -> Google).',
        });
      } else if (code === 'auth/network-request-failed') {
        setErrorState({
          code,
          message: 'Error de red al conectar con Google. Verifique su conexión a internet e intente nuevamente.',
        });
      } else {
        setErrorState({
          code: code || 'error',
          message: `No se pudo iniciar sesión con Google (${code || rawMessage}).`,
        });
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSignOut = async () => {
    setErrorState(null);
    try {
      await signOut(auth);
    } catch {
      // ignore
    }
  };

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col text-slate-900">
      {/* Header */}
      <header className="bg-slate-900 border-b border-slate-800 text-white shadow-md">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-emerald-600 flex items-center justify-center shadow-lg shadow-emerald-900/40 shrink-0">
              <UserCheck className="w-6 h-6 text-white" />
            </div>
            <h1 className="text-base sm:text-xl font-black tracking-wider uppercase select-none">
              CONTROL DE ASISTENCIA GRANT´S
            </h1>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
        {/* Section 1: Public Security Booth Access by Predio */}
        <section className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 sm:p-6 space-y-4">
          <div className="flex items-start sm:items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                <ShieldCheck className="w-6 h-6" />
              </div>
              <div>
                <h2 className="text-base sm:text-lg font-black text-slate-900 uppercase tracking-wide">
                  Oficiales de Seguridad — Acceso por Predio
                </h2>
                <p className="text-xs sm:text-sm text-slate-600">
                  Seleccione la caseta correspondiente para registrar entradas y salidas directamente.
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            {[
              { num: 1, label: 'Caseta Predio 1', sub: 'T.G #1 Millenium', url: '/?vista=oficial&predio=1' },
              { num: 2, label: 'Caseta Predio 2', sub: 'T.G #2 Millenium', url: '/?vista=oficial&predio=2' },
              { num: 3, label: 'Caseta Predio 3', sub: 'T.G #3 Millenium', url: '/?vista=oficial&predio=3' },
            ].map((booth) => (
              <button
                key={booth.num}
                type="button"
                onClick={() => onNavigate(booth.url)}
                className="group min-h-[76px] p-4 rounded-xl bg-slate-900 hover:bg-emerald-900 text-white border border-slate-800 hover:border-emerald-500 flex items-center justify-between gap-3 transition-all text-left shadow-sm"
              >
                <div className="flex items-center gap-3.5">
                  <div className="w-11 h-11 rounded-lg bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 font-black text-lg flex items-center justify-center shrink-0">
                    {booth.num}
                  </div>
                  <div>
                    <div className="text-sm sm:text-base font-black uppercase tracking-wide">
                      {booth.label}
                    </div>
                    <div className="text-xs text-slate-300 flex items-center gap-1 mt-0.5">
                      <MapPin className="w-3 h-3 text-emerald-400" />
                      <span>{booth.sub}</span>
                    </div>
                  </div>
                </div>
                <ArrowRight className="w-5 h-5 text-slate-400 group-hover:text-emerald-300 transition-colors shrink-0" />
              </button>
            ))}
          </div>
        </section>

        {/* Section 2: Restricted Admin Panel Gate (Firebase Google Auth) */}
        <section className="max-w-md mx-auto w-full bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="bg-slate-900 text-white px-6 py-4 flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-slate-800 border border-slate-700 flex items-center justify-center shrink-0">
              <Lock className="w-5 h-5 text-amber-400" />
            </div>
            <div>
              <h2 className="text-sm font-black uppercase tracking-wider">
                Panel de Administrador
              </h2>
              <p className="text-xs text-slate-300">
                {targetPath === '/corzo'
                  ? 'Acceso restringido al detalle privado de CORZO'
                  : 'Acceso restringido al reporte de gerencia y horas'}
              </p>
            </div>
          </div>

          <div className="p-6 space-y-4">
            {!authReady ? (
              <p className="text-sm text-slate-500 text-center py-4">Verificando sesión...</p>
            ) : (
              <>
                {isUnauthorizedUser && currentUser && (
                  <div className="rounded-xl bg-amber-50 border border-amber-300 p-3.5 space-y-2.5 text-xs text-amber-950">
                    <div className="flex items-start gap-2 font-bold">
                      <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                      <span>
                        La cuenta <strong>{currentUser.email || 'actual'}</strong> no tiene permisos de administrador. Use la cuenta autorizada (<strong>rfonseca047@gmail.com</strong>).
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={handleSignOut}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-amber-300 text-amber-900 hover:bg-amber-100 font-bold transition-colors"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>Cerrar sesión y cambiar de cuenta</span>
                    </button>
                  </div>
                )}

                <p className="text-xs text-slate-600 leading-relaxed">
                  Inicie sesión con su cuenta de Google autorizada para ver, editar y exportar los registros almacenados en Firestore.
                </p>

                {errorState && (
                  <div className="rounded-xl text-xs text-rose-800 bg-rose-50 border border-rose-200 p-3.5 space-y-2.5">
                    <div className="flex items-start gap-2 font-semibold">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                      <span>{errorState.message}</span>
                    </div>

                    {errorState.unauthorizedDomain && (
                      <div className="bg-white border border-rose-200 rounded-lg p-2.5 space-y-2 text-[11px] text-slate-700">
                        <p className="font-semibold text-slate-900">
                          Cómo autorizar este dominio en Firebase:
                        </p>
                        <ol className="list-decimal list-inside space-y-1">
                          <li>
                            Abra <strong>Firebase Console → Authentication → Settings → Authorized domains</strong>.
                          </li>
                          <li>
                            Toque <strong>Add domain</strong> y pegue exactamente:
                          </li>
                        </ol>
                        <div className="flex items-center justify-between gap-2 bg-slate-100 border border-slate-200 rounded-md px-2.5 py-1.5 font-mono text-xs text-slate-900">
                          <span className="truncate">{errorState.unauthorizedDomain}</span>
                          <button
                            type="button"
                            onClick={() => handleCopyDomain(errorState.unauthorizedDomain!)}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-900 text-white text-[10px] font-bold shrink-0"
                          >
                            {copiedDomain ? (
                              <>
                                <Check className="w-3 h-3" />
                                <span>Copiado</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" />
                                <span>Copiar</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleGoogleSignIn}
                  className="w-full min-h-[48px] py-3 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-sm font-bold flex items-center justify-center gap-2.5 shadow-sm transition-colors"
                >
                  <LogIn className="w-4 h-4" />
                  <span>
                    {submitting ? 'Conectando con Google...' : 'Ingresar con Google (Administrador)'}
                  </span>
                </button>
              </>
            )}
          </div>
        </section>
      </main>
    </div>
  );
};
