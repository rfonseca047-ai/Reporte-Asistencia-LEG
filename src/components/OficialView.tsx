import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { VehicleRecord } from '../types/vehicle';
import {
  getWeekAndYear,
  getSpanishDay,
  formatToExcelDateTime,
  extractTimeFromExcelDate,
} from '../utils/dateUtils';
import {
  ShieldCheck,
  LogIn,
  LogOut,
  AlertTriangle,
  CheckCircle2,
  RotateCcw,
  MapPin,
  Clock,
  Lock,
} from 'lucide-react';

type BoothEmployee = 'ENRIQUE GRANT' | 'LUIS E. GRANT' | 'CORZO';
type BoothPredio = 'Predio 1' | 'Predio 2' | 'Predio 3';

interface OpenRecordsMap {
  'ENRIQUE GRANT': VehicleRecord | null;
  'LUIS E. GRANT': VehicleRecord | null;
  'CORZO': VehicleRecord | null;
}

interface UndoPayload {
  type: 'delete-created' | 'restore-updated' | 'revert-switch';
  employee: BoothEmployee;
  createdId?: string;
  prevRecord?: VehicleRecord | null;
  removedPlaceholder?: VehicleRecord | null;
}

interface ConfirmationState {
  employee: BoothEmployee;
  title: string;
  detail: string;
  expiresAt: number;
}

interface UndoBannerState {
  employee: BoothEmployee;
  description: string;
  undoData: UndoPayload;
  expiresAt: number;
}

const BOOTH_STORAGE_KEY = 'oficial_caseta_predio_v1';
const EMPLOYEES: BoothEmployee[] = ['ENRIQUE GRANT', 'LUIS E. GRANT', 'CORZO'];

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

  const [openRecords, setOpenRecords] = useState<OpenRecordsMap>({
    'ENRIQUE GRANT': null,
    'LUIS E. GRANT': null,
    'CORZO': null,
  });

  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [loadingInitial, setLoadingInitial] = useState<boolean>(true);
  const [submittingEmployee, setSubmittingEmployee] = useState<BoothEmployee | null>(null);
  const [lockedUntil, setLockedUntil] = useState<Partial<Record<BoothEmployee, number>>>({});
  const [confirmation, setConfirmation] = useState<ConfirmationState | null>(null);
  const [undoState, setUndoState] = useState<UndoBannerState | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  useEffect(() => {
    document.title = selectedPredio
      ? `CASETA ${selectedPredio.toUpperCase()} — OFICIAL`
      : 'SELECCIONAR CASETA — OFICIAL';
  }, [selectedPredio]);

  // 1-second ticker for clock display, 4s confirmation, 5s lock, and 15s undo countdown
  useEffect(() => {
    const timer = setInterval(() => {
      const t = Date.now();
      setNowMs(t);
    }, 500);
    return () => clearInterval(timer);
  }, []);

  // Expire confirmation & undo automatically
  useEffect(() => {
    if (confirmation && nowMs >= confirmation.expiresAt) {
      setConfirmation(null);
    }
    if (undoState && nowMs >= undoState.expiresAt) {
      setUndoState(null);
    }
  }, [nowMs, confirmation, undoState]);

  const fetchStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/oficial/status');
      if (!res.ok) return;
      const data = await res.json();
      if (data.success && data.openRecords) {
        setOpenRecords(data.openRecords);
      }
    } catch (err) {
      console.warn('Error consultando estado en tiempo real:', err);
    } finally {
      setLoadingInitial(false);
    }
  }, []);

  useEffect(() => {
    fetchStatus();
    const poll = setInterval(fetchStatus, 4000);
    const onFocus = () => fetchStatus();
    window.addEventListener('focus', onFocus);
    return () => {
      clearInterval(poll);
      window.removeEventListener('focus', onFocus);
    };
  }, [fetchStatus]);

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

  const handleCardAction = async (
    employee: BoothEmployee,
    action: 'clock-in' | 'clock-out' | 'switch-predio'
  ) => {
    if (!selectedPredio) return;
    const currentLock = lockedUntil[employee] || 0;
    if (Date.now() < currentLock || submittingEmployee === employee) return;

    setErrorBanner(null);
    setSubmittingEmployee(employee);

    const now = new Date();
    const { week, year } = getWeekAndYear(now);
    const dia = getSpanishDay(now);
    const dateTimeStr = formatToExcelDateTime(now);
    const datePrefix = `${now.getDate()}/${now.getMonth() + 1}/${now.getFullYear()}`;
    const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(
      2,
      '0'
    )}`;

    try {
      const res = await fetch('/api/oficial/action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          employee,
          predio: selectedPredio,
          timestampData: {
            semana: week,
            año: year,
            dia,
            dateTimeStr,
            datePrefix,
            timeStr,
          },
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        if (data.openRecords) {
          setOpenRecords(data.openRecords);
        }
        setErrorBanner(data.error || 'No se pudo completar el registro. Intente nuevamente.');
        setTimeout(() => setErrorBanner(null), 4000);
        return;
      }

      if (data.openRecords) {
        setOpenRecords(data.openRecords);
      }

      const clickTime = Date.now();
      // Lock button for 5 seconds against accidental double tap
      setLockedUntil((prev) => ({
        ...prev,
        [employee]: clickTime + 5000,
      }));

      // Show large visual confirmation for 4 seconds
      let confTitle = '';
      let confDetail = '';
      if (data.performedAction === 'clock-in') {
        confTitle = `ENTRADA REGISTRADA`;
        confDetail = `${employee} ingresó a ${selectedPredio} a las ${timeStr}`;
      } else if (data.performedAction === 'clock-out') {
        const hrsText =
          typeof data.record?.horas === 'number'
            ? `${data.record.horas.toFixed(2).replace('.', ',')} hrs`
            : '';
        confTitle = `SALIDA REGISTRADA`;
        confDetail = `${employee} salió de ${selectedPredio} a las ${timeStr}${hrsText ? ` (${hrsText})` : ''}`;
      } else if (data.performedAction === 'switch-predio') {
        confTitle = `CAMBIO DE PREDIO REGISTRADO`;
        confDetail = `Se cerró turno anterior y se registró ingreso de ${employee} en ${selectedPredio} a las ${timeStr}`;
      }

      setConfirmation({
        employee,
        title: confTitle,
        detail: confDetail,
        expiresAt: clickTime + 4000,
      });

      // Enable small Undo button for 15 seconds
      if (data.undoData) {
        setUndoState({
          employee,
          description: `${employee} (${timeStr})`,
          undoData: data.undoData,
          expiresAt: clickTime + 15000,
        });
      }
    } catch (err) {
      console.error('Error en acción de oficial:', err);
      setErrorBanner('Error de conexión con el servidor. Verifique su internet.');
      setTimeout(() => setErrorBanner(null), 4000);
    } finally {
      setSubmittingEmployee(null);
    }
  };

  const handleUndoLast = async () => {
    if (!undoState) return;
    const targetUndo = undoState;
    setErrorBanner(null);

    try {
      const res = await fetch('/api/oficial/undo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ undoData: targetUndo.undoData }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        if (data.openRecords) {
          setOpenRecords(data.openRecords);
        }
        setUndoState(null);
        setLockedUntil((prev) => {
          const copy = { ...prev };
          delete copy[targetUndo.employee];
          return copy;
        });
        setConfirmation({
          employee: targetUndo.employee,
          title: 'TOQUE DESHECHO',
          detail: `Se revirtió el último registro de ${targetUndo.employee}`,
          expiresAt: Date.now() + 3000,
        });
      }
    } catch {
      setErrorBanner('No se pudo deshacer el último toque.');
      setTimeout(() => setErrorBanner(null), 4000);
    }
  };

  const liveClock = useMemo(() => {
    const d = new Date(nowMs);
    const time = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    const day = getSpanishDay(d);
    const date = `${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()}`;
    return { time, day, date };
  }, [nowMs]);

  // If no booth selected yet (no ?predio= param and no localStorage), show 3 big booth buttons in phone view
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
                Toque el predio donde se encuentra este celular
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

  const undoSecondsLeft = undoState ? Math.max(0, Math.ceil((undoState.expiresAt - nowMs) / 1000)) : 0;

  return (
    <div className="min-h-[100dvh] bg-slate-100 sm:bg-slate-200 flex justify-center sm:py-5 sm:px-4">
      <div className="w-full max-w-[430px] min-h-[100dvh] sm:min-h-[740px] bg-slate-100 text-slate-900 flex flex-col sm:rounded-3xl sm:border sm:border-slate-300 sm:shadow-2xl overflow-hidden relative">
        {/* Compact Cellular Top Bar */}
        <header className="bg-slate-900 text-white px-4 py-3.5 shadow-md sticky top-0 z-20 shrink-0">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[10px] font-bold uppercase tracking-widest text-emerald-400">
                Oficial de Seguridad
              </div>
              <h1 className="text-xl font-black tracking-wide uppercase leading-tight truncate">
                CASETA {selectedPredio.toUpperCase()}
              </h1>
              <div className="text-xs text-slate-300 mt-0.5 capitalize flex items-center gap-1.5">
                <span className="truncate">{liveClock.day} {liveClock.date}</span>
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

        {/* Floating 4-second Visual Confirmation Overlay (never pushes cards down) */}
        {confirmation && (
          <div className="fixed sm:absolute top-16 left-1/2 -translate-x-1/2 w-[calc(100%-24px)] max-w-[406px] z-40 pointer-events-none">
            <div className="rounded-2xl bg-emerald-700 text-white p-4 shadow-2xl border-2 border-emerald-400">
              <div className="flex items-start gap-3">
                <CheckCircle2 className="w-7 h-7 text-emerald-200 shrink-0 mt-0.5" />
                <div className="flex-1 min-w-0">
                  <div className="text-base font-black uppercase tracking-wide leading-snug">
                    {confirmation.title}
                  </div>
                  <div className="text-xs text-emerald-50 font-medium mt-0.5 leading-relaxed">
                    {confirmation.detail}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        <main className="flex-1 px-3.5 py-3.5 pb-6 flex flex-col gap-3">
          {/* Error Alert */}
          {errorBanner && (
            <div className="rounded-xl bg-rose-50 border border-rose-300 text-rose-900 px-3.5 py-2.5 text-xs font-bold flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
              <span>{errorBanner}</span>
            </div>
          )}

          {/* 3 Giant Touch-First Action Cards */}
          <div className="flex-1 flex flex-col gap-3">
            {EMPLOYEES.map((employee) => {
              const openRec = openRecords[employee];
              const openPredio = openRec?.predio || 'Predio 3';
              const isOpenHere = Boolean(openRec && openPredio === selectedPredio);
              const isOpenElsewhere = Boolean(openRec && openPredio !== selectedPredio);

              const lockExpiresAt = lockedUntil[employee] || 0;
              const lockSecondsLeft = Math.max(0, Math.ceil((lockExpiresAt - nowMs) / 1000));
              const isLocked = lockSecondsLeft > 0 || submittingEmployee === employee;

              const accentColor =
                employee === 'ENRIQUE GRANT'
                  ? 'border-l-sky-600'
                  : employee === 'LUIS E. GRANT'
                  ? 'border-l-purple-600'
                  : 'border-l-amber-500';

              return (
                <div
                  key={employee}
                  className={`bg-white rounded-2xl border border-slate-200 border-l-8 ${accentColor} p-4 shadow-sm flex flex-col justify-between gap-3`}
                >
                  {/* Person Name & Real-time Status */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h2 className="text-lg font-black tracking-wide text-slate-900 leading-tight">
                        {employee}
                      </h2>

                      {loadingInitial ? (
                        <p className="text-xs text-slate-400 font-medium mt-1">Consultando estado...</p>
                      ) : isOpenHere && openRec ? (
                        <div className="flex items-center gap-1.5 text-sm font-bold text-emerald-700 mt-1">
                          <Clock className="w-4 h-4 shrink-0" />
                          <span className="tabular-nums">
                            Ingresó a las {extractTimeFromExcelDate(openRec.fechaIngreso)}
                          </span>
                        </div>
                      ) : isOpenElsewhere && openRec ? (
                        <div className="flex items-center gap-1.5 text-sm font-bold text-amber-700 mt-1">
                          <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
                          <span>
                            Abierto en {openPredio} · {extractTimeFromExcelDate(openRec.fechaIngreso)}
                          </span>
                        </div>
                      ) : (
                        <div className="flex items-center gap-1.5 text-sm font-semibold text-slate-500 mt-1">
                          <span className="w-2.5 h-2.5 rounded-full bg-slate-400 inline-block shrink-0" />
                          <span>Fuera</span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Giant Mobile Thumb Button */}
                  {isOpenHere ? (
                    <button
                      type="button"
                      disabled={isLocked || loadingInitial}
                      onClick={() => handleCardAction(employee, 'clock-out')}
                      className={`w-full min-h-[62px] px-4 py-3.5 rounded-xl text-base font-black uppercase tracking-wide flex items-center justify-center gap-2.5 shadow-md transition-all select-none ${
                        isLocked
                          ? 'bg-slate-200 text-slate-500 cursor-not-allowed shadow-none'
                          : 'bg-rose-600 hover:bg-rose-700 active:scale-[0.98] text-white'
                      }`}
                    >
                      {isLocked ? (
                        <>
                          <Lock className="w-5 h-5 shrink-0" />
                          <span className="tabular-nums">
                            {submittingEmployee === employee
                              ? 'Guardando...'
                              : `Bloqueado (${lockSecondsLeft}s)`}
                          </span>
                        </>
                      ) : (
                        <>
                          <LogOut className="w-6 h-6 shrink-0" />
                          <span>MARCAR SALIDA</span>
                        </>
                      )}
                    </button>
                  ) : isOpenElsewhere ? (
                    <button
                      type="button"
                      disabled={isLocked || loadingInitial}
                      onClick={() => handleCardAction(employee, 'switch-predio')}
                      className={`w-full min-h-[62px] px-4 py-3.5 rounded-xl text-base font-black uppercase tracking-wide flex items-center justify-center gap-2.5 shadow-md transition-all select-none ${
                        isLocked
                          ? 'bg-slate-200 text-slate-500 cursor-not-allowed shadow-none'
                          : 'bg-amber-600 hover:bg-amber-700 active:scale-[0.98] text-white'
                      }`}
                    >
                      {isLocked ? (
                        <>
                          <Lock className="w-5 h-5 shrink-0" />
                          <span className="tabular-nums">
                            {submittingEmployee === employee
                              ? 'Guardando...'
                              : `Bloqueado (${lockSecondsLeft}s)`}
                          </span>
                        </>
                      ) : (
                        <>
                          <LogIn className="w-6 h-6 shrink-0" />
                          <span>MARCAR ENTRADA AQUÍ</span>
                        </>
                      )}
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={isLocked || loadingInitial}
                      onClick={() => handleCardAction(employee, 'clock-in')}
                      className={`w-full min-h-[62px] px-4 py-3.5 rounded-xl text-base font-black uppercase tracking-wide flex items-center justify-center gap-2.5 shadow-md transition-all select-none ${
                        isLocked
                          ? 'bg-slate-200 text-slate-500 cursor-not-allowed shadow-none'
                          : 'bg-emerald-600 hover:bg-emerald-700 active:scale-[0.98] text-white'
                      }`}
                    >
                      {isLocked ? (
                        <>
                          <Lock className="w-5 h-5 shrink-0" />
                          <span className="tabular-nums">
                            {submittingEmployee === employee
                              ? 'Guardando...'
                              : `Bloqueado (${lockSecondsLeft}s)`}
                          </span>
                        </>
                      ) : (
                        <>
                          <LogIn className="w-6 h-6 shrink-0" />
                          <span>MARCAR ENTRADA</span>
                        </>
                      )}
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {/* Compact 15-second Undo Bar at Bottom Thumb Zone */}
          {undoState && undoSecondsLeft > 0 && (
            <div className="bg-white border border-slate-300 rounded-2xl p-2.5 shadow-sm flex items-center justify-between gap-2">
              <span className="text-xs text-slate-600 font-medium truncate pl-1">
                Último: <strong className="text-slate-900">{undoState.description}</strong>
              </span>
              <button
                type="button"
                onClick={handleUndoLast}
                className="min-h-[44px] inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 active:scale-[0.98] text-white text-xs font-bold shrink-0 transition-all select-none tabular-nums"
              >
                <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                <span>Deshacer último toque ({undoSecondsLeft}s)</span>
              </button>
            </div>
          )}
        </main>
      </div>
    </div>
  );
};
