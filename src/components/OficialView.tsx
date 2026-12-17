import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  getWeekAndYear,
  getSpanishDay,
  formatToExcelDateTimeWithSeconds,
} from '../utils/dateUtils';
import { registerDirectBoothMovement } from '../services/firestoreRecords';
import {
  ShieldCheck,
  LogIn,
  LogOut,
  AlertTriangle,
  CheckCircle2,
  MapPin,
  Lock,
} from 'lucide-react';

type BoothEmployee = 'ENRIQUE GRANT' | 'LUIS E. GRANT' | 'CORZO';
type BoothPredio = 'Predio 1' | 'Predio 2' | 'Predio 3';
type MovementAction = 'ENTRADA' | 'SALIDA';

interface ConfirmationNotice {
  message: string;
  tipo: MovementAction;
  timeStr: string;
  expiresAt: number;
}

const BOOTH_STORAGE_KEY = 'oficial_caseta_predio_v1';
const EMPLOYEES: BoothEmployee[] = ['ENRIQUE GRANT', 'LUIS E. GRANT', 'CORZO'];

const EMPLOYEE_DISPLAY_NAME: Record<BoothEmployee, string> = {
  'ENRIQUE GRANT': 'Enrique Grant',
  'LUIS E. GRANT': 'Luis E. Grant',
  CORZO: 'Corzo',
};

function parsePredioFromUrl(searchStr?: string): BoothPredio | null {
  try {
    const params = new URLSearchParams(searchStr !== undefined ? searchStr : window.location.search);
    const raw = (params.get('predio') || '').trim().toLowerCase();
    if (raw === '1' || raw === 'predio 1' || raw === 'predio1') return 'Predio 1';
    if (raw === '2' || raw === 'predio 2' || raw === 'predio2') return 'Predio 2';
    if (raw === '3' || raw === 'predio 3' || raw === 'predio3') return 'Predio 3';
  } catch {
    // ignore
  }
  return null;
}

function getPredioNumber(predio: BoothPredio): string {
  if (predio === 'Predio 1') return '1';
  if (predio === 'Predio 2') return '2';
  return '3';
}

function extractReadableError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.error === 'string') {
      if (parsed.error.toLowerCase().includes('quota')) {
        return 'Cuota diaria de Firestore alcanzada. Intente nuevamente mañana.';
      }
      if (parsed.error.toLowerCase().includes('offline')) {
        return 'Sin conexión a internet. Verifique su señal e intente de nuevo.';
      }
      return `No se pudo guardar en Firestore: ${parsed.error}`;
    }
  } catch {
    // not JSON
  }
  if (raw.toLowerCase().includes('quota')) {
    return 'Cuota diaria de Firestore alcanzada. Intente nuevamente mañana.';
  }
  return 'No se pudo guardar el registro en Firestore. Intente nuevamente.';
}

interface OficialViewProps {
  urlSearch?: string;
  onNavigate?: (url: string) => void;
}

export const OficialView: React.FC<OficialViewProps> = ({ urlSearch, onNavigate }) => {
  const urlPredio = useMemo(() => parsePredioFromUrl(urlSearch), [urlSearch]);

  const [selectedPredio, setSelectedPredio] = useState<BoothPredio | null>(() => {
    if (urlPredio) return urlPredio;
    try {
      const saved = localStorage.getItem(BOOTH_STORAGE_KEY);
      if (saved === 'Predio 1' || saved === 'Predio 2' || saved === 'Predio 3') {
        return saved;
      }
    } catch {
      // ignore
    }
    return null;
  });

  useEffect(() => {
    if (urlPredio) {
      setSelectedPredio(urlPredio);
    }
  }, [urlPredio]);

  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [submittingKey, setSubmittingKey] = useState<string | null>(null);
  const [lockedUntil, setLockedUntil] = useState<Partial<Record<BoothEmployee, number>>>({});
  const lockRef = useRef<Partial<Record<BoothEmployee, number>>>({});
  const [confirmation, setConfirmation] = useState<ConfirmationNotice | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  useEffect(() => {
    document.title = selectedPredio
      ? `CASETA ${selectedPredio.toUpperCase()} — OFICIAL`
      : 'SELECCIONAR CASETA — OFICIAL';
  }, [selectedPredio]);

  // Ticker for live clock and 3-second confirmation / double-click lock expiration
  useEffect(() => {
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, 250);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (confirmation && nowMs >= confirmation.expiresAt) {
      setConfirmation(null);
    }
  }, [nowMs, confirmation]);

  const handleSelectBooth = (predio: BoothPredio) => {
    setSelectedPredio(predio);
    try {
      localStorage.setItem(BOOTH_STORAGE_KEY, predio);
    } catch {
      // ignore
    }
  };

  const handleChangeBooth = () => {
    setSelectedPredio(null);
    try {
      localStorage.removeItem(BOOTH_STORAGE_KEY);
    } catch {
      // ignore
    }
    const params = new URLSearchParams(urlSearch !== undefined ? urlSearch : window.location.search);
    const nextUrl = params.get('vista')?.toLowerCase() === 'oficial' ? '/?vista=oficial' : '/oficial';
    if (onNavigate) {
      onNavigate(nextUrl);
    } else if (window.location.search) {
      window.history.replaceState({}, '', nextUrl);
    }
  };

  const handleDirectRegister = async (employee: BoothEmployee, tipoMovimiento: MovementAction) => {
    if (!selectedPredio) return;

    const tapMs = Date.now();
    // Immediate double-click guard (3 seconds)
    if ((lockRef.current[employee] || 0) > tapMs) return;

    // Engage 3-second lock immediately so rapid double-taps are blocked even while request is in flight
    const unlockAt = tapMs + 3000;
    lockRef.current[employee] = unlockAt;
    setLockedUntil((prev) => ({ ...prev, [employee]: unlockAt }));
    setSubmittingKey(`${employee}-${tipoMovimiento}`);
    setErrorBanner(null);

    const now = new Date(tapMs);
    const { week, year } = getWeekAndYear(now);
    const dia = getSpanishDay(now);
    const dateTimeStr = formatToExcelDateTimeWithSeconds(now);
    const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(
      2,
      '0'
    )}:${String(now.getSeconds()).padStart(2, '0')}`;

    try {
      await registerDirectBoothMovement({
        employee,
        tipoMovimiento,
        predio: selectedPredio,
        semana: week,
        año: year,
        dia,
        dateTimeStr,
      });

      const displayName = EMPLOYEE_DISPLAY_NAME[employee];
      const confirmedAt = Date.now();
      const lockUntil = confirmedAt + 3000;
      lockRef.current[employee] = lockUntil;
      setLockedUntil((prev) => ({ ...prev, [employee]: lockUntil }));

      setConfirmation({
        message: `Registrado: ${displayName} - ${tipoMovimiento} - ${selectedPredio}`,
        tipo: tipoMovimiento,
        timeStr,
        expiresAt: confirmedAt + 3000,
      });
    } catch (err) {
      console.error('Error registrando movimiento en Firestore:', err);
      lockRef.current[employee] = 0;
      setLockedUntil((prev) => ({ ...prev, [employee]: 0 }));
      setErrorBanner(extractReadableError(err));
      setTimeout(() => setErrorBanner(null), 4500);
    } finally {
      setSubmittingKey(null);
    }
  };

  const liveClock = useMemo(() => {
    const d = new Date(nowMs);
    const time = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    const day = getSpanishDay(d);
    const date = `${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()}`;
    return { time, day, date };
  }, [nowMs]);

  // Booth selector fallback if entered without ?predio=1, 2, or 3
  if (!selectedPredio) {
    return (
      <div className="min-h-[100dvh] bg-slate-950 sm:bg-slate-900 flex justify-center sm:py-6 sm:px-4">
        <div className="w-full max-w-[430px] min-h-[100dvh] sm:min-h-[680px] bg-slate-950 text-white flex flex-col justify-between px-5 py-7 sm:rounded-3xl sm:border sm:border-slate-800 sm:shadow-2xl">
          <div className="space-y-6 my-auto">
            <div className="text-center space-y-2.5">
              <div className="w-16 h-16 rounded-2xl bg-emerald-600 flex items-center justify-center mx-auto shadow-lg shadow-emerald-950/60">
                <ShieldCheck className="w-9 h-9 text-white" />
              </div>
              <h1 className="text-2xl font-black tracking-wide uppercase">
                CONTROL DE CASETA
              </h1>
              <p className="text-sm text-slate-300 px-2">
                Seleccione el predio donde se encuentra esta caseta
              </p>
            </div>

            <div className="space-y-3.5">
              {(['Predio 1', 'Predio 2', 'Predio 3'] as BoothPredio[]).map((predio) => (
                <button
                  key={predio}
                  type="button"
                  onClick={() => handleSelectBooth(predio)}
                  className="w-full min-h-[78px] py-5 px-5 rounded-2xl bg-slate-900 hover:bg-emerald-900/60 active:scale-[0.98] border-2 border-slate-700 hover:border-emerald-500 flex items-center justify-between transition-all shadow-lg select-none"
                >
                  <div className="flex items-center gap-4">
                    <div className="w-12 h-12 rounded-xl bg-emerald-600/20 border border-emerald-500/40 flex items-center justify-center text-emerald-400 font-black text-2xl shrink-0">
                      {getPredioNumber(predio)}
                    </div>
                    <div className="text-left">
                      <div className="text-xl font-black tracking-wide uppercase text-white leading-tight">
                        {predio}
                      </div>
                      <div className="text-xs text-slate-400 font-medium mt-0.5">
                        Caseta de Seguridad #{getPredioNumber(predio)}
                      </div>
                    </div>
                  </div>
                  <MapPin className="w-6 h-6 text-emerald-400 shrink-0" />
                </button>
              ))}
            </div>
          </div>

          {onNavigate && (
            <div className="text-center pt-6">
              <button
                type="button"
                onClick={() => onNavigate('/')}
                className="min-h-[44px] px-4 text-xs font-semibold text-slate-400 hover:text-white underline underline-offset-4 transition-colors"
              >
                Volver al Portal / Administrador
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[100dvh] bg-slate-100 sm:bg-slate-200 flex justify-center sm:py-5 sm:px-4">
      <div className="w-full max-w-[430px] min-h-[100dvh] sm:min-h-[720px] bg-slate-100 text-slate-900 flex flex-col sm:rounded-3xl sm:border sm:border-slate-300 sm:shadow-2xl overflow-hidden relative">
        {/* Large Booth Header */}
        <header className="bg-slate-900 text-white px-4 py-4 shadow-md sticky top-0 z-20 shrink-0">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[11px] font-bold uppercase tracking-widest text-emerald-400">
                Registro Directo de Caseta
              </div>
              <h1 className="text-2xl font-black tracking-wide uppercase leading-tight truncate mt-0.5">
                CASETA {selectedPredio.toUpperCase()}
              </h1>
              <div className="text-xs text-slate-300 mt-1 capitalize flex items-center gap-1.5">
                <span className="truncate">
                  {liveClock.day} {liveClock.date}
                </span>
                <span>·</span>
                <span className="font-mono font-bold text-white tabular-nums">{liveClock.time}</span>
              </div>
            </div>

            <button
              type="button"
              onClick={handleChangeBooth}
              className="min-h-[44px] px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 active:scale-[0.97] border border-slate-700 text-xs font-bold text-slate-100 transition-all shrink-0 select-none"
            >
              Cambiar
            </button>
          </div>
        </header>

        {/* Fast 3-second Floating Confirmation Banner */}
        {confirmation && (
          <div className="fixed sm:absolute top-20 left-1/2 -translate-x-1/2 w-[calc(100%-24px)] max-w-[406px] z-40 pointer-events-none">
            <div
              className={`rounded-2xl text-white p-4 shadow-2xl border-2 ${
                confirmation.tipo === 'ENTRADA'
                  ? 'bg-emerald-700 border-emerald-300'
                  : 'bg-rose-700 border-rose-300'
              }`}
            >
              <div className="flex items-start gap-3">
                <CheckCircle2 className="w-7 h-7 text-white shrink-0 mt-0.5" />
                <div className="flex-1 min-w-0">
                  <div className="text-base font-black leading-snug">
                    {confirmation.message}
                  </div>
                  <div className="text-xs text-white/90 font-mono font-semibold mt-1 tabular-nums">
                    Hora: {confirmation.timeStr}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        <main className="flex-1 px-3.5 py-4 pb-6 flex flex-col gap-3.5">
          {/* Error Alert */}
          {errorBanner && (
            <div className="rounded-xl bg-rose-50 border border-rose-300 text-rose-900 px-3.5 py-2.5 text-xs font-bold flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
              <span>{errorBanner}</span>
            </div>
          )}

          {/* 3 Fixed Simple Cards (No prior state lookup) */}
          <div className="flex-1 flex flex-col gap-3.5">
            {EMPLOYEES.map((employee) => {
              const lockExpiresAt = lockedUntil[employee] || 0;
              const lockSecondsLeft = Math.max(0, Math.ceil((lockExpiresAt - nowMs) / 1000));
              const isSubmittingEntrada = submittingKey === `${employee}-ENTRADA`;
              const isSubmittingSalida = submittingKey === `${employee}-SALIDA`;
              const isLocked = lockSecondsLeft > 0 || isSubmittingEntrada || isSubmittingSalida;

              const accentColor =
                employee === 'ENRIQUE GRANT'
                  ? 'border-l-sky-600'
                  : employee === 'LUIS E. GRANT'
                  ? 'border-l-purple-600'
                  : 'border-l-amber-500';

              return (
                <div
                  key={employee}
                  className={`bg-white rounded-2xl border border-slate-200 border-l-8 ${accentColor} p-4 shadow-sm flex flex-col justify-between gap-3.5`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-xl font-black tracking-wide text-slate-900 leading-tight">
                      {employee}
                    </h2>
                    {isLocked && lockSecondsLeft > 0 && (
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-slate-500 bg-slate-100 px-2.5 py-1 rounded-lg tabular-nums">
                        <Lock className="w-3.5 h-3.5" />
                        {lockSecondsLeft}s
                      </span>
                    )}
                  </div>

                  {/* Exactly 2 Fixed Side-by-Side Buttons: Green ENTRADA & Red SALIDA */}
                  <div className="grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      disabled={isLocked}
                      onClick={() => handleDirectRegister(employee, 'ENTRADA')}
                      className={`min-h-[68px] px-3 py-4 rounded-xl text-base font-black uppercase tracking-wide flex flex-col sm:flex-row items-center justify-center gap-1.5 sm:gap-2 shadow-md transition-all select-none ${
                        isLocked
                          ? 'bg-slate-200 text-slate-400 cursor-not-allowed shadow-none'
                          : 'bg-emerald-600 hover:bg-emerald-700 active:scale-[0.97] text-white'
                      }`}
                    >
                      <LogIn className="w-5 h-5 shrink-0" />
                      <span>{isSubmittingEntrada ? 'Guardando...' : 'ENTRADA'}</span>
                    </button>

                    <button
                      type="button"
                      disabled={isLocked}
                      onClick={() => handleDirectRegister(employee, 'SALIDA')}
                      className={`min-h-[68px] px-3 py-4 rounded-xl text-base font-black uppercase tracking-wide flex flex-col sm:flex-row items-center justify-center gap-1.5 sm:gap-2 shadow-md transition-all select-none ${
                        isLocked
                          ? 'bg-slate-200 text-slate-400 cursor-not-allowed shadow-none'
                          : 'bg-rose-600 hover:bg-rose-700 active:scale-[0.97] text-white'
                      }`}
                    >
                      <LogOut className="w-5 h-5 shrink-0" />
                      <span>{isSubmittingSalida ? 'Guardando...' : 'SALIDA'}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </main>
      </div>
    </div>
  );
};
