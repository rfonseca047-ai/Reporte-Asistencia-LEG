import React, { useState, useEffect } from 'react';
import {
  ShieldCheck,
  Lock,
  LogIn,
  MapPin,
  Eye,
  EyeOff,
  AlertCircle,
  KeyRound,
  UserCheck,
  ArrowRight,
} from 'lucide-react';

interface AdminPortalViewProps {
  targetPath: '/' | '/corzo';
  onAuthenticated: (token: string) => void;
  onNavigate: (url: string) => void;
}

export const AdminPortalView: React.FC<AdminPortalViewProps> = ({
  targetPath,
  onAuthenticated,
  onNavigate,
}) => {
  const [checkingStatus, setCheckingStatus] = useState(true);
  const [isConfigured, setIsConfigured] = useState<boolean>(true);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    document.title = 'CONTROL DE ASISTENCIA GRANT´S — ACCESO';
    let mounted = true;
    fetch('/api/admin/status')
      .then((res) => res.json())
      .then((data) => {
        if (!mounted) return;
        setIsConfigured(Boolean(data.configured));
      })
      .catch(() => {
        if (mounted) setErrorMsg('No se pudo conectar con el servidor.');
      })
      .finally(() => {
        if (mounted) setCheckingStatus(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!password) {
      setErrorMsg('Ingrese la clave de administrador.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      const data = await res.json();
      if (!res.ok || !data.success || !data.token) {
        if (data.needsSetup) {
          setIsConfigured(false);
        }
        setErrorMsg(data.error || 'Clave de administrador incorrecta.');
        return;
      }
      setPassword('');
      onAuthenticated(data.token);
    } catch {
      setErrorMsg('Error de conexión con el servidor.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (password.trim().length < 4) {
      setErrorMsg('La clave debe tener al menos 4 caracteres.');
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg('Las claves no coinciden.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/admin/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      const data = await res.json();
      if (!res.ok || !data.success || !data.token) {
        if (res.status === 403) {
          setIsConfigured(true);
        }
        setErrorMsg(data.error || 'No se pudo configurar la clave.');
        return;
      }
      setPassword('');
      setConfirmPassword('');
      onAuthenticated(data.token);
    } catch {
      setErrorMsg('Error de conexión con el servidor.');
    } finally {
      setSubmitting(false);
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
                  Seleccione la caseta correspondiente para registrar entradas y salidas en tiempo real.
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            {[
              { num: 1, label: 'Caseta Predio 1', sub: 'T.G #1 Millenium', url: '/oficial?predio=1' },
              { num: 2, label: 'Caseta Predio 2', sub: 'T.G #2 Millenium', url: '/oficial?predio=2' },
              { num: 3, label: 'Caseta Predio 3', sub: 'T.G #3 Millenium', url: '/oficial?predio=3' },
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

        {/* Section 2: Restricted Admin Panel Gate */}
        <section className="max-w-md mx-auto w-full bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="bg-slate-900 text-white px-6 py-4 flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-slate-800 border border-slate-700 flex items-center justify-center shrink-0">
              {isConfigured ? (
                <Lock className="w-5 h-5 text-amber-400" />
              ) : (
                <KeyRound className="w-5 h-5 text-emerald-400" />
              )}
            </div>
            <div>
              <h2 className="text-sm font-black uppercase tracking-wider">
                {isConfigured ? 'Panel de Administrador' : 'Activar Clave de Administrador'}
              </h2>
              <p className="text-xs text-slate-300">
                {targetPath === '/corzo'
                  ? 'Acceso restringido al detalle de CORZO'
                  : 'Acceso restringido al reporte detallado y horas'}
              </p>
            </div>
          </div>

          <div className="p-6">
            {checkingStatus ? (
              <p className="text-sm text-slate-500 text-center py-4">Verificando acceso...</p>
            ) : !isConfigured ? (
              <form onSubmit={handleSetup} className="space-y-4">
                <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg p-3 leading-relaxed">
                  Primer inicio: defina la clave de administrador para proteger el panel de detalle y reportes.
                </p>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">
                    Nueva Clave de Administrador
                  </label>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Ingrese su clave de acceso"
                      autoComplete="new-password"
                      required
                      className="w-full bg-white border border-slate-300 rounded-lg px-3.5 py-2.5 pr-10 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1"
                      aria-label="Mostrar u ocultar clave"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">
                    Confirmar Clave
                  </label>
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Repita la clave de acceso"
                    autoComplete="new-password"
                    required
                    className="w-full bg-white border border-slate-300 rounded-lg px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                {errorMsg && (
                  <div className="flex items-center gap-2 text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{errorMsg}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full min-h-[44px] py-2.5 px-4 rounded-lg bg-emerald-700 hover:bg-emerald-600 disabled:opacity-60 text-white text-sm font-bold flex items-center justify-center gap-2 shadow-sm transition-colors"
                >
                  <KeyRound className="w-4 h-4" />
                  <span>{submitting ? 'Activando...' : 'Guardar Clave y Entrar'}</span>
                </button>
              </form>
            ) : (
              <form onSubmit={handleLogin} className="space-y-4">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">
                    Clave de Administrador
                  </label>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Ingrese su clave de acceso"
                      autoComplete="current-password"
                      required
                      className="w-full bg-white border border-slate-300 rounded-lg px-3.5 py-2.5 pr-10 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1"
                      aria-label="Mostrar u ocultar clave"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {errorMsg && (
                  <div className="flex items-center gap-2 text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{errorMsg}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full min-h-[44px] py-2.5 px-4 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-sm font-bold flex items-center justify-center gap-2 shadow-sm transition-colors"
                >
                  <LogIn className="w-4 h-4" />
                  <span>{submitting ? 'Verificando...' : 'Ingresar al Panel de Detalle'}</span>
                </button>
              </form>
            )}
          </div>
        </section>
      </main>
    </div>
  );
};
