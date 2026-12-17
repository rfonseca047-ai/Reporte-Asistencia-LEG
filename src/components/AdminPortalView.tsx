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
} from 'lucide-react';

interface AdminPortalViewProps {
  targetPath: '/' | '/corzo';
  authReady: boolean;
  currentUser: User | null;
  isUnauthorizedUser: boolean;
  onNavigate: (url: string) => void;
}

export const AdminPortalView: React.FC<AdminPortalViewProps> = ({
  targetPath,
  authReady,
  currentUser,
  isUnauthorizedUser,
  onNavigate,
}) => {
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    document.title = 'CONTROL DE ASISTENCIA GRANT´S — ACCESO';
  }, []);

  const handleGoogleSignIn = async () => {
    setErrorMsg(null);
    setSubmitting(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setErrorMsg('Inicio de sesión cancelado.');
      } else if (code === 'auth/popup-blocked') {
        setErrorMsg('El navegador bloqueó la ventana de Google. Permita ventanas emergentes e intente de nuevo.');
      } else {
        setErrorMsg('No se pudo iniciar sesión con Google. Intente nuevamente.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSignOut = async () => {
    setErrorMsg(null);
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
                        La cuenta <strong>{currentUser.email}</strong> no tiene permisos de administrador.
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={handleSignOut}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-amber-300 text-amber-900 hover:bg-amber-100 font-bold transition-colors"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>Cerrar sesión y usar otra cuenta</span>
                    </button>
                  </div>
                )}

                <p className="text-xs text-slate-600 leading-relaxed">
                  Inicie sesión con su cuenta de Google autorizada para ver, editar y exportar los registros almacenados en Firestore.
                </p>

                {errorMsg && (
                  <div className="flex items-center gap-2 text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{errorMsg}</span>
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
