import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { VehicleRecord } from '../types/vehicle';
import { WeekOption } from './ExcelTable';
import { RecordModal } from './RecordModal';
import { Navbar } from './Navbar';
import { exportCorzoToXLSX } from '../utils/excelExporter';
import {
  formatDecimalHours,
  sortAttendanceRecords,
  getWeekAndYear,
  getWeekSunday,
  getWeekDateRange,
  getWeekDatePhrase,
  getRecordWeekKey,
  parseWeekKey,
  getRecordYear,
  getCurrentWeekKey,
} from '../utils/dateUtils';
import {
  FileSpreadsheet,
  Plus,
  Calendar,
  Edit2,
  Trash2,
  PlusCircle,
  CheckCircle2,
  Info,
} from 'lucide-react';

const CORZO_CACHE_KEY = 'control_asistencia_corzo_records_v1';

interface CorzoPanelProps {
  adminToken: string;
  onNavigate: (url: string) => void;
  onLogout: () => void;
  onUnauthorized: () => void;
}

export const CorzoPanel: React.FC<CorzoPanelProps> = ({
  adminToken,
  onNavigate,
  onLogout,
  onUnauthorized,
}) => {
  const currentWeekKey = useMemo(() => getCurrentWeekKey(), []);
  const currentWeekObj = useMemo(() => getWeekAndYear(new Date()), []);

  useEffect(() => {
    document.title = 'CONTROL DE ASISTENCIA — CORZO';
  }, []);

  const [records, setRecords] = useState<VehicleRecord[]>(() => {
    try {
      const saved = localStorage.getItem(CORZO_CACHE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          return sortAttendanceRecords(parsed.filter((r) => r && r.nombre === 'CORZO'));
        }
      }
    } catch (e) {
      console.error('Error reading Corzo cache:', e);
    }
    return [];
  });

  const [selectedWeek, setSelectedWeek] = useState<string>('all');
  const [selectedPredio, setSelectedPredio] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [isRecordModalOpen, setIsRecordModalOpen] = useState(false);
  const [recordModalMode, setRecordModalMode] = useState<'add' | 'edit' | 'resolve'>('add');
  const [editingRecord, setEditingRecord] = useState<VehicleRecord | null>(null);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'info' | 'error' } | null>(null);

  const lastMutationAtRef = useRef<number>(0);

  const showToast = (message: string, type: 'success' | 'info' | 'error' = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 3500);
  };

  const fetchCorzoFromServer = useCallback(async () => {
    try {
      const res = await fetch('/api/corzo-records', {
        headers: {
          Authorization: `Bearer ${adminToken}`,
        },
      });
      if (res.status === 401) {
        onUnauthorized();
        return;
      }
      if (!res.ok) return;
      const data = await res.json();
      if (data.success && Array.isArray(data.records)) {
        if (Date.now() - lastMutationAtRef.current < 2500) {
          return;
        }
        const clean = sortAttendanceRecords(
          data.records.filter((r: VehicleRecord) => r && r.nombre === 'CORZO')
        );
        setRecords(clean);
        try {
          localStorage.setItem(CORZO_CACHE_KEY, JSON.stringify(clean));
        } catch {
          // ignore storage errors
        }
      }
    } catch (err) {
      console.warn('No se pudo sincronizar Corzo con el servidor:', err);
    }
  }, [adminToken, onUnauthorized]);

  useEffect(() => {
    fetchCorzoFromServer();
    const interval = setInterval(fetchCorzoFromServer, 8000);
    const handleFocus = () => fetchCorzoFromServer();
    window.addEventListener('focus', handleFocus);
    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', handleFocus);
    };
  }, [fetchCorzoFromServer]);

  const persistCorzoRecords = async (nextRecords: VehicleRecord[]) => {
    const clean = sortAttendanceRecords(nextRecords.filter((r) => r && r.nombre === 'CORZO'));
    lastMutationAtRef.current = Date.now();
    setRecords(clean);
    try {
      localStorage.setItem(CORZO_CACHE_KEY, JSON.stringify(clean));
    } catch {
      // ignore
    }
    try {
      const res = await fetch('/api/corzo-records', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ records: clean }),
      });
      if (res.status === 401) {
        onUnauthorized();
      }
    } catch (err) {
      console.error('Error guardando registros de Corzo:', err);
    }
  };

  // Active calendar date derived from selectedWeek (defaults to today)
  const currentActiveDate = useMemo(() => {
    if (selectedWeek !== 'all' && selectedWeek.includes('-W')) {
      const parsed = parseWeekKey(selectedWeek);
      if (parsed) {
        if (selectedWeek === currentWeekKey) {
          const now = new Date();
          return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
            now.getDate()
          ).padStart(2, '0')}`;
        }
        const sunday = getWeekSunday(parsed.week, parsed.year);
        return `${sunday.getFullYear()}-${String(sunday.getMonth() + 1).padStart(2, '0')}-${String(
          sunday.getDate()
        ).padStart(2, '0')}`;
      }
    }
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
      now.getDate()
    ).padStart(2, '0')}`;
  }, [selectedWeek, currentWeekKey]);

  // Distinct available weeks for selector (2027 & 2026)
  const availableWeeks: WeekOption[] = useMemo(() => {
    const countMap = new Map<string, number>();
    const customYears = new Set<number>([2026, 2027]);

    records.forEach((r) => {
      const key = getRecordWeekKey(r);
      countMap.set(key, (countMap.get(key) || 0) + 1);
      const yr = r.año || getRecordYear(r.fechaIngreso || r.fechaSalida);
      if (yr) customYears.add(yr);
    });

    const options: WeekOption[] = [];

    // Future years beyond 2027
    Array.from(customYears)
      .filter((y) => y > 2027)
      .sort((a, b) => b - a)
      .forEach((y) => {
        for (let w = 52; w >= 1; w--) {
          const key = `${y}-W${String(w).padStart(2, '0')}`;
          if (countMap.has(key)) {
            const range = getWeekDateRange(w, y);
            options.push({
              key,
              week: w,
              year: y,
              label: `Semana ${w} (${y})`,
              dateRange: range.label,
              count: countMap.get(key) || 0,
            });
          }
        }
      });

    // Year 2027
    for (let w = 52; w >= 1; w--) {
      const key = `2027-W${String(w).padStart(2, '0')}`;
      const range = getWeekDateRange(w, 2027);
      options.push({
        key,
        week: w,
        year: 2027,
        label: `Semana ${w} (2027)`,
        dateRange: range.label,
        count: countMap.get(key) || 0,
        isCurrent: key === currentWeekKey,
      });
    }

    // Year 2026 (from week 52 down to 44 or earliest Corzo record)
    let minWeek2026 = Math.min(44, currentWeekObj.week);
    records.forEach((r) => {
      const yr = r.año || getRecordYear(r.fechaIngreso || r.fechaSalida);
      if (yr === 2026 && r.semana < minWeek2026) minWeek2026 = r.semana;
    });

    for (let w = 52; w >= minWeek2026; w--) {
      const key = `2026-W${String(w).padStart(2, '0')}`;
      const range = getWeekDateRange(w, 2026);
      const isCurrent = key === currentWeekKey;
      options.push({
        key,
        week: w,
        year: 2026,
        label: `Semana ${w} (2026)${isCurrent ? ' ⭐ (Semana Actual)' : ''}`,
        dateRange: range.label,
        count: countMap.get(key) || 0,
        isCurrent,
      });
    }

    return options;
  }, [records, currentWeekKey, currentWeekObj.week]);

  const weeks2027 = availableWeeks.filter((w) => w.year === 2027);
  const weeks2026 = availableWeeks.filter((w) => w.year === 2026);
  const weeksOther = availableWeeks.filter((w) => w.year !== 2026 && w.year !== 2027);

  // Filtered records for summary & table
  const weekFilteredRecords = useMemo(() => {
    if (selectedWeek === 'all') return records;
    return records.filter((r) => getRecordWeekKey(r) === selectedWeek);
  }, [records, selectedWeek]);

  const filteredRecords = useMemo(() => {
    return sortAttendanceRecords(
      weekFilteredRecords.filter((rec) => {
        if (selectedPredio !== 'all' && (rec.predio || 'Predio 3') !== selectedPredio) {
          return false;
        }
        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase().trim();
          const match =
            rec.semana.toString().includes(q) ||
            rec.dia.toLowerCase().includes(q) ||
            (rec.predio || '').toLowerCase().includes(q) ||
            rec.fechaIngreso.toLowerCase().includes(q) ||
            rec.fechaSalida.toLowerCase().includes(q) ||
            rec.observaciones.toLowerCase().includes(q) ||
            formatDecimalHours(rec.horas).includes(q);
          if (!match) return false;
        }
        return true;
      })
    );
  }, [weekFilteredRecords, selectedPredio, searchQuery]);

  // Summary card metrics
  const corzoHoursWeek = useMemo(() => {
    const source = selectedPredio === 'all' ? weekFilteredRecords : filteredRecords;
    return source.reduce((acc, r) => acc + (Number(r.horas) || 0), 0);
  }, [weekFilteredRecords, filteredRecords, selectedPredio]);

  const corzoActiveCount = useMemo(() => {
    const source = selectedPredio === 'all' ? weekFilteredRecords : filteredRecords;
    return source.filter((r) => (Number(r.horas) || 0) > 0).length;
  }, [weekFilteredRecords, filteredRecords, selectedPredio]);

  const weekLabel = useMemo(() => {
    if (selectedWeek === 'all') return 'Total Histórico';
    const parsed = parseWeekKey(selectedWeek);
    if (parsed) return `Semana ${parsed.week} (${parsed.year})`;
    return 'Semana';
  }, [selectedWeek]);

  const weekDatePhrase = useMemo(() => {
    if (selectedWeek === 'all') return 'Todas las semanas registradas';
    const parsed = parseWeekKey(selectedWeek);
    if (parsed) return getWeekDatePhrase(parsed.week, parsed.year);
    return 'Semana seleccionada';
  }, [selectedWeek]);

  // Handlers
  const handleAddNew = () => {
    setEditingRecord(null);
    setRecordModalMode('add');
    setIsRecordModalOpen(true);
  };

  const handleAddDayMovement = (baseRecord: VehicleRecord) => {
    const dateOnly = (baseRecord.fechaIngreso || baseRecord.fechaSalida || '').split(' ')[0] || '';
    const nextPredio =
      baseRecord.predio === 'Predio 1'
        ? 'Predio 2'
        : baseRecord.predio === 'Predio 2'
        ? 'Predio 3'
        : 'Predio 1';

    setEditingRecord({
      id: '',
      semana: baseRecord.semana,
      año: baseRecord.año,
      dia: baseRecord.dia,
      predio: nextPredio,
      fechaIngreso: `${dateOnly} 13:30`,
      fechaSalida: `${dateOnly} 17:00`,
      nombre: 'CORZO',
      horas: 3.5,
      observaciones: '',
    });
    setRecordModalMode('add');
    setIsRecordModalOpen(true);
  };

  const handleEditRecord = (rec: VehicleRecord) => {
    setEditingRecord(rec);
    setRecordModalMode('edit');
    setIsRecordModalOpen(true);
  };

  const handleDeleteRecord = async (id: string) => {
    if (!window.confirm('¿Estás seguro de eliminar este registro de CORZO?')) return;
    const next = records.filter((r) => r.id !== id);
    await persistCorzoRecords(next);
    showToast('Registro de CORZO eliminado', 'info');
  };

  const handleSaveRecord = async (savedRecord: VehicleRecord, keepOpenForNext?: boolean) => {
    const corzoRecord: VehicleRecord = { ...savedRecord, nombre: 'CORZO' };
    const weekKey = getRecordWeekKey(corzoRecord);
    if (selectedWeek !== 'all') {
      setSelectedWeek(weekKey);
    }

    const next = [...records];
    const index = next.findIndex((r) => r.id === corzoRecord.id);
    if (index >= 0) {
      next[index] = corzoRecord;
    } else {
      next.push(corzoRecord);
    }

    await persistCorzoRecords(next);

    if (keepOpenForNext) {
      showToast('Entrada de CORZO guardada. Puedes agregar otra línea.', 'success');
    } else {
      showToast(`Registro de CORZO guardado (Semana ${corzoRecord.semana})`, 'success');
    }
  };

  const handleExportExcel = () => {
    exportCorzoToXLSX(filteredRecords.length > 0 ? filteredRecords : records);
    showToast('Archivo Excel de CORZO (.xlsx) descargado', 'success');
  };

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col text-slate-800">
      {/* Toast Notification */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 animate-bounce">
          <div
            className={`px-4 py-3 rounded-xl shadow-xl border text-xs font-bold flex items-center gap-2 text-white ${
              toast.type === 'success'
                ? 'bg-emerald-700 border-emerald-600'
                : toast.type === 'error'
                ? 'bg-rose-700 border-rose-600'
                : 'bg-slate-800 border-slate-700'
            }`}
          >
            {toast.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-300" />
            ) : (
              <Info className="w-4 h-4 text-slate-300" />
            )}
            <span>{toast.message}</span>
          </div>
        </div>
      )}

      {/* Header matching main panel */}
      <Navbar activeRoute="/corzo" onNavigate={onNavigate} onLogout={onLogout} />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {/* Summary Card for CORZO */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
          <div className="bg-white rounded-xl border border-amber-200 p-4 shadow-xs relative overflow-hidden flex flex-col justify-between">
            <div className="absolute top-0 right-0 w-24 h-24 bg-amber-50 rounded-bl-full pointer-events-none -mr-4 -mt-4 opacity-70" />
            <div>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-500 shadow-xs" />
                  <span className="text-xs font-bold uppercase tracking-wider text-amber-800">
                    CORZO
                  </span>
                </div>
                <span className="text-[10px] uppercase font-semibold px-2 py-0.5 rounded bg-amber-100 text-amber-800">
                  {weekLabel}
                </span>
              </div>
              <div className="mt-3 flex items-baseline gap-2">
                <span className="text-2xl font-black tracking-tight text-slate-800">
                  {formatDecimalHours(corzoHoursWeek)}
                </span>
                <span className="text-xs font-semibold text-slate-500">Horas laboradas</span>
              </div>
            </div>

            <div className="mt-4 pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-1 text-xs">
              <div className="flex items-center gap-1.5 font-medium text-slate-700">
                <Calendar className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                <span>{weekDatePhrase}</span>
              </div>
              <span className="text-[11px] font-semibold text-slate-500">
                {corzoActiveCount} {corzoActiveCount === 1 ? 'registro con horas' : 'registros con horas'}
              </span>
            </div>
          </div>
        </div>

        {/* Table Card */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden flex flex-col">
          {/* Toolbar & Filters */}
          <div className="p-4 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5 text-xs">
                <label className="font-semibold text-slate-700">Semana:</label>
                <select
                  value={selectedWeek}
                  onChange={(e) => setSelectedWeek(e.target.value)}
                  className="bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500 shadow-xs max-w-[280px]"
                >
                  <option value="all">Todas las semanas (2027 y 2026)</option>
                  {weeksOther.length > 0 && (
                    <optgroup label="Año Futuro">
                      {weeksOther.map((wk) => (
                        <option key={wk.key} value={wk.key}>
                          Semana {wk.week} ({wk.year}) • {wk.dateRange}{' '}
                          {wk.count > 0 ? `(${wk.count} reg)` : '(Sin reg)'}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {weeks2027.length > 0 && (
                    <optgroup label="Año 2027">
                      {weeks2027.map((wk) => (
                        <option key={wk.key} value={wk.key}>
                          Semana {wk.week} ({wk.year}) • {wk.dateRange}{' '}
                          {wk.count > 0 ? `(${wk.count} reg)` : '(Sin reg)'}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {weeks2026.length > 0 && (
                    <optgroup label="Año 2026">
                      {weeks2026.map((wk) => (
                        <option key={wk.key} value={wk.key}>
                          Semana {wk.week} ({wk.year}) {wk.isCurrent ? '⭐ (Actual)' : ''} •{' '}
                          {wk.dateRange} {wk.count > 0 ? `(${wk.count} reg)` : '(Sin reg)'}
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
              </div>

              <select
                value={selectedPredio}
                onChange={(e) => setSelectedPredio(e.target.value)}
                className="bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              >
                <option value="all">Todos los predios</option>
                <option value="Predio 1">Predio 1 (T.G #1)</option>
                <option value="Predio 2">Predio 2 (T.G #2)</option>
                <option value="Predio 3">Predio 3 (T.G #3)</option>
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                placeholder="Buscar por fecha, predio, nota..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="bg-white border border-slate-300 rounded-lg px-3 py-1.5 text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500 w-44 sm:w-56"
              />

              <button
                onClick={handleExportExcel}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 shadow-xs transition-colors"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
                <span>Excel</span>
              </button>

              <button
                onClick={handleAddNew}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg text-white bg-slate-800 hover:bg-slate-700 shadow-xs transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Nuevo Registro</span>
              </button>
            </div>
          </div>

          {/* Excel Table View */}
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse border border-slate-300 text-xs">
              <thead>
                <tr className="bg-[#0D473D] text-white select-none">
                  <th className="py-2.5 px-3 border border-emerald-900 font-bold uppercase tracking-wider text-center w-20">
                    SEMANA
                  </th>
                  <th className="py-2.5 px-3 border border-emerald-900 font-bold uppercase tracking-wider w-24">
                    DIA
                  </th>
                  <th className="py-2.5 px-3 border border-emerald-900 font-bold uppercase tracking-wider text-center w-24">
                    PREDIO
                  </th>
                  <th className="py-2.5 px-3 border border-emerald-900 font-bold uppercase tracking-wider min-w-[140px]">
                    INGRESO
                  </th>
                  <th className="py-2.5 px-3 border border-emerald-900 font-bold uppercase tracking-wider min-w-[140px]">
                    SALIDA
                  </th>
                  <th className="py-2.5 px-3 border border-emerald-900 font-bold uppercase tracking-wider min-w-[130px]">
                    NOMBRE
                  </th>
                  <th className="py-2.5 px-3 border border-emerald-900 font-bold uppercase tracking-wider text-right w-24">
                    HORAS
                  </th>
                  <th className="py-2.5 px-3 border border-emerald-900 font-bold uppercase tracking-wider min-w-[220px]">
                    OBSERVACIONES
                  </th>
                  <th className="py-2.5 px-3 border border-emerald-900 font-bold uppercase tracking-wider text-center w-24">
                    ACCIONES
                  </th>
                </tr>
              </thead>
              <tbody>
                {filteredRecords.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-12 text-center text-slate-400 bg-white">
                      <div className="flex flex-col items-center justify-center gap-3 max-w-md mx-auto">
                        <div className="w-12 h-12 rounded-full bg-amber-50 text-amber-600 flex items-center justify-center">
                          <Calendar className="w-6 h-6" />
                        </div>
                        <div>
                          <p className="font-bold text-slate-800 text-sm">
                            No hay registros de CORZO para los filtros actuales
                          </p>
                          <p className="text-xs text-slate-500 mt-1">
                            Las entradas marcadas por los oficiales de seguridad en /oficial o agregadas manualmente aparecerán aquí.
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center justify-center gap-2 mt-1">
                          <button
                            onClick={handleAddNew}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg text-white bg-slate-900 hover:bg-slate-800 shadow-xs transition-colors"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Nuevo Registro</span>
                          </button>
                          {(selectedWeek !== 'all' || selectedPredio !== 'all' || searchQuery) && (
                            <button
                              onClick={() => {
                                setSelectedWeek('all');
                                setSelectedPredio('all');
                                setSearchQuery('');
                              }}
                              className="px-3 py-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 underline"
                            >
                              Ver todos los registros
                            </button>
                          )}
                        </div>
                      </div>
                    </td>
                  </tr>
                ) : (
                  filteredRecords.map((record) => {
                    const predioVal = record.predio || 'Predio 3';
                    const isDirectEntrada =
                      record.tipoMovimiento === 'ENTRADA' || record.observaciones === 'ENTRADA';
                    const isDirectSalida =
                      record.tipoMovimiento === 'SALIDA' || record.observaciones === 'SALIDA';

                    return (
                      <tr
                        key={record.id}
                        className="transition-colors hover:bg-slate-100/80 bg-white"
                      >
                        <td className="py-2 px-3 border border-slate-300 text-center font-bold text-slate-800 bg-[#fce7f3]">
                          {record.semana}
                        </td>
                        <td className="py-2 px-3 border border-slate-300 capitalize font-medium text-slate-700">
                          {record.dia}
                        </td>
                        <td className="py-2 px-3 border border-slate-300 text-center">
                          <span
                            className={`inline-block px-2 py-0.5 rounded text-[11px] font-bold ${
                              predioVal === 'Predio 1'
                                ? 'bg-amber-100 text-amber-800 border border-amber-300'
                                : predioVal === 'Predio 2'
                                ? 'bg-blue-100 text-blue-800 border border-blue-300'
                                : 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                            }`}
                          >
                            {predioVal}
                          </span>
                        </td>
                        <td className="py-2 px-3 border border-slate-300 font-mono text-slate-800">
                          {record.fechaIngreso ? (
                            record.fechaIngreso
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="py-2 px-3 border border-slate-300 font-mono text-slate-800">
                          {record.fechaSalida ? (
                            record.fechaSalida
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="py-2 px-3 border border-slate-300 font-semibold tracking-wide bg-amber-50 text-amber-950">
                          {record.nombre}
                        </td>
                        <td className="py-2 px-3 border border-slate-300 text-right font-mono font-bold text-slate-900">
                          {formatDecimalHours(record.horas)}
                        </td>
                        <td className="py-2 px-3 border border-slate-300 text-slate-700">
                          {isDirectEntrada ? (
                            <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">
                              ENTRADA
                            </span>
                          ) : isDirectSalida ? (
                            <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-bold bg-rose-100 text-rose-800 border border-rose-300">
                              SALIDA
                            </span>
                          ) : (
                            record.observaciones
                          )}
                        </td>
                        <td className="py-2 px-2 border border-slate-300 text-center">
                          <div className="inline-flex items-center gap-1">
                            <button
                              onClick={() => handleAddDayMovement(record)}
                              className="p-1 text-emerald-700 hover:text-emerald-950 hover:bg-emerald-100 rounded transition-colors"
                              title="Añadir otra línea en esta misma fecha"
                            >
                              <PlusCircle className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => handleEditRecord(record)}
                              className="p-1 text-slate-500 hover:text-slate-800 hover:bg-slate-200 rounded transition-colors"
                              title="Editar registro"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => handleDeleteRecord(record.id)}
                              className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded transition-colors"
                              title="Eliminar registro"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Footer */}
          <div className="p-3 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between text-xs text-slate-600">
            <div>
              Mostrando <span className="font-bold text-slate-800">{filteredRecords.length}</span> de{' '}
              <span className="font-bold text-slate-800">{records.length}</span> registros de CORZO
            </div>
            <div className="text-[11px] text-slate-500">
              Registro independiente · No se mezcla con el Reporte de Gerencia
            </div>
          </div>
        </div>
      </main>

      <RecordModal
        isOpen={isRecordModalOpen}
        onClose={() => setIsRecordModalOpen(false)}
        onSave={handleSaveRecord}
        initialRecord={editingRecord}
        mode={recordModalMode}
        defaultDate={currentActiveDate}
        fixedEmployee="CORZO"
      />
    </div>
  );
};
