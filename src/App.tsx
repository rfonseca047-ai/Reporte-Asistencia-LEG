import React, { useState, useEffect, useMemo } from 'react';
import { VehicleRecord, DriverName } from './types/vehicle';
import { INITIAL_VEHICLE_RECORDS } from './data/initialData';
import { Navbar } from './components/Navbar';
import { StatsCards } from './components/StatsCards';
import { ExcelTable, WeekOption } from './components/ExcelTable';
import { UploadModal } from './components/UploadModal';
import { RecordModal } from './components/RecordModal';
import { ReferenceViewer } from './components/ReferenceViewer';
import { AbsenceModal } from './components/AbsenceModal';
import { exportToXLSX, exportToCSV, copyForGoogleSheets, generateWeeklyFill } from './utils/excelExporter';
import {
  getWeekNumber,
  getSpanishDay,
  sortAttendanceRecords,
  getWeekAndYear,
  getWeekSunday,
  getWeekDateRange,
  getRecordWeekKey,
  parseWeekKey,
  getRecordYear,
} from './utils/dateUtils';
import {
  FileSpreadsheet,
  Upload,
  Calendar,
  AlertCircle,
  CheckCircle2,
  Download,
  Info,
  Car,
  ShieldCheck,
  RefreshCw,
} from 'lucide-react';

export default function App() {
  // Ensure the browser tab title is ALWAYS "CONTROL DE ASISTENCIA GRANT´S"
  useEffect(() => {
    document.title = 'CONTROL DE ASISTENCIA GRANT´S';
  }, []);

  // Load saved records from localStorage as immediate cache, checking all keys to preserve user data
  const [records, setRecords] = useState<VehicleRecord[]>(() => {
    try {
      const keys = [
        'control_asistencia_grants_records_v4',
        'control_asistencia_grants_records_v3',
        'control_asistencia_grants_records_v2',
        'control_asistencia_grants_records',
        'control_vehicular_records',
      ];
      for (const k of keys) {
        const saved = localStorage.getItem(k);
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed) && parsed.length > 0) return sortAttendanceRecords(parsed);
        }
      }
    } catch (e) {
      console.error('Error reading localStorage', e);
    }
    return sortAttendanceRecords(INITIAL_VEHICLE_RECORDS);
  });

  // Filters state - Por defecto inicia en la semana actual 44 del 2026 ("2026-W44")
  const [selectedWeek, setSelectedWeek] = useState<string | number | 'all'>('2026-W44');
  const [selectedDriver, setSelectedDriver] = useState<DriverName | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Modals state
  const [isUploadOpen, setIsUploadOpen] = useState(false);
  const [isAbsenceOpen, setIsAbsenceOpen] = useState(false);
  const [isReferenceOpen, setIsReferenceOpen] = useState(false);
  const [isRecordModalOpen, setIsRecordModalOpen] = useState(false);
  const [recordModalMode, setRecordModalMode] = useState<'add' | 'edit' | 'resolve'>('add');
  const [editingRecord, setEditingRecord] = useState<VehicleRecord | null>(null);

  // User feedback states
  const [copied, setCopied] = useState(false);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'info' | 'error' } | null>(null);

  // On mount: Fetch latest persistent records from backend database
  useEffect(() => {
    let isMounted = true;
    fetch('/api/records')
      .then((res) => res.json())
      .then((data) => {
        if (!isMounted) return;
        if (data.success && Array.isArray(data.records) && data.records.length > 0) {
          setRecords((currentLocal) => {
            // Never overwrite if user has more/newer records locally
            if (currentLocal && currentLocal.length > data.records.length) {
              const sortedLocal = sortAttendanceRecords(currentLocal);
              fetch('/api/records', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ records: sortedLocal }),
              }).catch(() => {});
              return sortedLocal;
            }
            return sortAttendanceRecords(data.records);
          });
          try {
            localStorage.setItem('control_asistencia_grants_records_v4', JSON.stringify(data.records));
          } catch (e) {}
        }
      })
      .catch((err) => {
        console.warn('Backend database not reachable yet, using local cache:', err);
      });

    return () => {
      isMounted = false;
    };
  }, []);

  // Sync records to BOTH localStorage AND persistent server database
  useEffect(() => {
    try {
      localStorage.setItem('control_asistencia_grants_records_v4', JSON.stringify(records));
    } catch (e) {
      console.error('Error writing to localStorage', e);
    }

    // Persist to server backend
    if (records.length > 0) {
      fetch('/api/records', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ records }),
      }).catch((err) => {
        console.error('Failed to sync records to server database:', err);
      });
    }
  }, [records]);

  // Show temporary toast
  const showToast = (message: string, type: 'success' | 'info' | 'error' = 'success') => {
    setToast({ message, type });
    setTimeout(() => {
      setToast(null);
    }, 3500);
  };

  // Active calendar date derived from selectedWeek (defaults to Sunday of the active week or 2026-10-29 for week 44)
  const currentActiveDate = useMemo(() => {
    if (selectedWeek !== 'all') {
      if (typeof selectedWeek === 'string' && selectedWeek.includes('-W')) {
        const parsed = parseWeekKey(selectedWeek);
        if (parsed) {
          if (parsed.year === 2026 && parsed.week === 44) {
            return '2026-10-29';
          }
          const sunday = getWeekSunday(parsed.week, parsed.year);
          const y = sunday.getFullYear();
          const m = String(sunday.getMonth() + 1).padStart(2, '0');
          const d = String(sunday.getDate()).padStart(2, '0');
          return `${y}-${m}-${d}`;
        }
      }
    }
    return '2026-10-29';
  }, [selectedWeek]);

  // Distinct available weeks - Complete support for 2027 and remaining 2026 weeks
  const availableWeeks: WeekOption[] = useMemo(() => {
    const countMap = new Map<string, number>();
    const customYears = new Set<number>([2026, 2027]);

    records.forEach((r) => {
      const key = getRecordWeekKey(r);
      countMap.set(key, (countMap.get(key) || 0) + 1);
      const yr = r.año || getRecordYear(r.fechaIngreso);
      if (yr) customYears.add(yr);
    });

    const options: WeekOption[] = [];

    // 1. Any future years beyond 2027 (e.g. 2028+)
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
              isCurrent: false,
            });
          }
        }
      });

    // 2. Future Year 2027 (All weeks from 52 down to 1 ready for future entry)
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
        isCurrent: false,
      });
    }

    // 3. Year 2026 (From week 52 down to week 23 / earliest in records)
    let minWeek2026 = 23;
    records.forEach((r) => {
      const yr = r.año || getRecordYear(r.fechaIngreso);
      if (yr === 2026 && r.semana < minWeek2026) minWeek2026 = r.semana;
    });

    for (let w = 52; w >= minWeek2026; w--) {
      const key = `2026-W${String(w).padStart(2, '0')}`;
      const range = getWeekDateRange(w, 2026);
      const isCurrent = w === 44;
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
  }, [records]);

  // Pending count
  const pendingCount = useMemo(() => {
    return records.filter((r) => r.observaciones?.toLowerCase().includes('pendiente')).length;
  }, [records]);

  // Handlers
  const handleAddNewRecord = () => {
    setEditingRecord(null);
    setRecordModalMode('add');
    setIsRecordModalOpen(true);
  };

  const handleAddDayMovement = (baseRecord: VehicleRecord) => {
    const dateOnly = baseRecord.fechaIngreso.split(' ')[0] || '29/10/2026';
    const nextPredio =
      baseRecord.predio === 'Predio 1'
        ? 'Predio 2'
        : baseRecord.predio === 'Predio 2'
        ? 'Predio 3'
        : 'Predio 1';

    const templateRecord: VehicleRecord = {
      id: '', // Empty ID ensures it creates a new line/row for this day
      semana: baseRecord.semana,
      dia: baseRecord.dia,
      predio: nextPredio,
      fechaIngreso: `${dateOnly} 13:30`,
      fechaSalida: `${dateOnly} 17:00`,
      nombre: baseRecord.nombre,
      horas: 3.5,
      observaciones: '',
    };
    setEditingRecord(templateRecord);
    setRecordModalMode('add');
    setIsRecordModalOpen(true);
  };

  const handleEditRecord = (rec: VehicleRecord) => {
    setEditingRecord(rec);
    setRecordModalMode('edit');
    setIsRecordModalOpen(true);
  };

  const handleQuickResolve = (rec: VehicleRecord) => {
    setEditingRecord(rec);
    setRecordModalMode('resolve');
    setIsRecordModalOpen(true);
  };

  const handleDeleteRecord = (id: string) => {
    if (window.confirm('¿Estás seguro de eliminar este registro?')) {
      setRecords((prev) => {
        const next = prev.filter((r) => r.id !== id);
        try {
          localStorage.setItem('control_asistencia_grants_records_v4', JSON.stringify(next));
        } catch (e) {}
        fetch('/api/records', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ records: next }),
        }).catch((e) => console.error(e));
        return next;
      });
      showToast('Registro eliminado de la base de datos', 'info');
    }
  };

  const handleSaveRecord = (savedRecord: VehicleRecord, keepOpenForNext?: boolean) => {
    // 1. Automatically switch to the week of the record so it is immediately visible!
    const weekKey = getRecordWeekKey(savedRecord);
    setSelectedWeek(weekKey);

    // 2. Clear filters that could hide the new record
    if (selectedDriver !== 'all' && selectedDriver !== savedRecord.nombre) {
      setSelectedDriver('all');
    }
    if (statusFilter !== 'all') {
      setStatusFilter('all');
    }

    // 3. Update records state and write to both localStorage and server
    setRecords((prev) => {
      let next = [...prev];

      // If saving real hours on a date that previously had a placeholder "NO HAY DATOS", remove that placeholder
      const datePrefix = savedRecord.fechaIngreso.split(' ')[0];
      if (
        savedRecord.horas > 0 ||
        (savedRecord.observaciones && !savedRecord.observaciones.includes('NO HAY DATOS'))
      ) {
        const placeholderIdx = next.findIndex(
          (r) =>
            r.id !== savedRecord.id &&
            r.nombre === savedRecord.nombre &&
            r.fechaIngreso.startsWith(datePrefix) &&
            r.horas === 0 &&
            r.observaciones === 'NO HAY DATOS'
        );
        if (placeholderIdx >= 0) {
          next.splice(placeholderIdx, 1);
        }
      }

      const index = next.findIndex((r) => r.id === savedRecord.id);
      if (index >= 0) {
        next[index] = savedRecord;
      } else {
        next.push(savedRecord);
      }

      // Strictly sort by week descending, employee, and chronological date/time
      next = sortAttendanceRecords(next);

      // Instant localStorage sync
      try {
        localStorage.setItem('control_asistencia_grants_records_v4', JSON.stringify(next));
      } catch (e) {}

      // Instant server sync
      fetch('/api/records', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ records: next }),
      }).catch((e) => console.error('Failed to sync to server database:', e));

      return next;
    });

    const yearLabel = savedRecord.año ? ` (${savedRecord.año})` : '';
    if (keepOpenForNext) {
      showToast('Entrada guardada en la base de datos. Puedes registrar la siguiente línea.', 'success');
    } else {
      showToast(`Registro guardado exitosamente (Semana ${savedRecord.semana}${yearLabel} - ${savedRecord.nombre})`, 'success');
    }
  };

  const handleAddRecordsFromOCR = (newRecords: VehicleRecord[], replaceAll: boolean) => {
    if (replaceAll) {
      const sorted = sortAttendanceRecords(newRecords);
      setRecords(sorted);
      showToast(`Excel actualizado con ${newRecords.length} registros extraídos por IA`, 'success');
    } else {
      setRecords((prev) => {
        const merged = sortAttendanceRecords([...prev, ...newRecords]);
        return merged;
      });
      showToast(`Se agregaron ${newRecords.length} nuevos registros al Excel`, 'success');
    }
  };

  const handleMarkAbsence = ({
    employees,
    dateStr,
    predio,
    observacion,
  }: {
    employees: DriverName[];
    dateStr: string;
    predio: string;
    observacion: string;
  }) => {
    const [y, m, d] = dateStr.split('-').map(Number);
    const dateObj = new Date(y, m - 1, d, 0, 0, 0);
    const { week, year } = getWeekAndYear(dateObj);
    const dayName = getSpanishDay(dateObj);
    const dateTimeStr = `${d}/${m}/${y} 00:00`;
    const dateMatchPrefix = `${d}/${m}/${y}`;

    setRecords((prev) => {
      let updated = [...prev];

      employees.forEach((emp) => {
        // Look for existing record for this employee on this exact date
        const existingIndex = updated.findIndex((r) => {
          if (r.nombre !== emp) return false;
          const entryDateOnly = r.fechaIngreso.split(' ')[0];
          return entryDateOnly === dateMatchPrefix;
        });

        if (existingIndex >= 0) {
          updated[existingIndex] = {
            ...updated[existingIndex],
            fechaIngreso: dateTimeStr,
            fechaSalida: dateTimeStr,
            horas: 0,
            predio,
            semana: week,
            año: year,
            observaciones: observacion,
          };
        } else {
          const newRecord: VehicleRecord = {
            id: `rec-abs-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
            semana: week,
            año: year,
            dia: dayName,
            predio,
            fechaIngreso: dateTimeStr,
            fechaSalida: dateTimeStr,
            nombre: emp,
            horas: 0,
            observaciones: observacion,
          };
          updated.push(newRecord);
        }
      });

      updated = sortAttendanceRecords(updated);

      try {
        localStorage.setItem('control_asistencia_grants_records_v4', JSON.stringify(updated));
      } catch (e) {}

      fetch('/api/records', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ records: updated }),
      }).catch((e) => console.error(e));

      return updated;
    });

    const weekKey = `${year}-W${String(week).padStart(2, '0')}`;
    setSelectedWeek(weekKey);
    const names = employees.length === 2 ? 'Enrique Grant y Luis E. Grant' : employees[0];
    showToast(`Ausencia registrada para ${names} el ${d}/${m}/${y} (Semana ${week} de ${year} - 00:00 - 0,00 hrs)`, 'success');
  };

  const handleExportXLSX = () => {
    exportToXLSX(records);
    showToast('Archivo Excel (.xlsx) descargado', 'success');
  };

  const handleExportCSV = () => {
    exportToCSV(records);
    showToast('Archivo CSV descargado', 'success');
  };

  const [linkCopied, setLinkCopied] = useState(false);
  const handleCopyShareLink = async () => {
    try {
      const shareUrl = window.location.href;
      await navigator.clipboard.writeText(shareUrl);
      setLinkCopied(true);
      showToast('Enlace de la aplicación copiado. ¡Listo para compartir por WhatsApp!', 'success');
      setTimeout(() => setLinkCopied(false), 3000);
    } catch {
      showToast('No se pudo copiar el enlace', 'error');
    }
  };

  const handleCopyGoogleSheets = async () => {
    const ok = await copyForGoogleSheets(records);
    if (ok) {
      setCopied(true);
      showToast('Copiado al portapapeles. Pega directamente en Google Sheets con Ctrl+V', 'success');
      setTimeout(() => setCopied(false), 3000);
    } else {
      showToast('No se pudo copiar al portapapeles', 'error');
    }
  };

  const handleResetToSample = () => {
    if (window.confirm('¿Deseas restaurar la base de datos con los registros ordenados desde la semana actual 44, 43, 42 a la 23?')) {
      setRecords(INITIAL_VEHICLE_RECORDS);
      setSelectedWeek('2026-W44');
      setSelectedDriver('all');
      setStatusFilter('all');
      showToast('Datos restaurados (Semanas 44 a 23 de mayor a menor)', 'info');
    }
  };

  const handleFillWeeklyEmptyDays = () => {
    let targetWeek = 44;
    let targetYear = 2026;

    if (selectedWeek !== 'all') {
      if (typeof selectedWeek === 'string' && selectedWeek.includes('-W')) {
        const parsed = parseWeekKey(selectedWeek);
        if (parsed) {
          targetWeek = parsed.week;
          targetYear = parsed.year;
        }
      } else {
        targetWeek = typeof selectedWeek === 'number' ? selectedWeek : parseInt(String(selectedWeek), 10);
      }
    }

    const driversToFill: DriverName[] =
      selectedDriver === 'all' ? ['ENRIQUE GRANT', 'LUIS E. GRANT'] : [selectedDriver];

    let newRecordsToAdd: VehicleRecord[] = [];
    driversToFill.forEach((driver) => {
      const filled = generateWeeklyFill(records, targetWeek, driver, targetYear);
      newRecordsToAdd.push(...filled);
    });

    // Merge into records avoiding duplicates
    setRecords((prev) => {
      let next = prev.filter((r) => {
        const rYear = r.año || getRecordYear(r.fechaIngreso);
        return !(r.semana === targetWeek && rYear === targetYear && driversToFill.includes(r.nombre));
      });

      next = sortAttendanceRecords([...next, ...newRecordsToAdd]);

      try {
        localStorage.setItem('control_asistencia_grants_records_v4', JSON.stringify(next));
      } catch (e) {}

      fetch('/api/records', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ records: next }),
      }).catch((e) => console.error('Failed to sync to server:', e));

      return next;
    });

    const weekKey = `${targetYear}-W${String(targetWeek).padStart(2, '0')}`;
    setSelectedWeek(weekKey);
    const driverText = selectedDriver === 'all' ? 'Enrique y Luis' : selectedDriver;
    showToast(`Plantilla semanal completada para Semana ${targetWeek} (${targetYear}) - ${driverText}`, 'success');
  };

  const handleFilterPending = () => {
    if (statusFilter === 'pendiente') {
      setStatusFilter('all');
    } else {
      setStatusFilter('pendiente');
    }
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

      {/* Navigation Header - EN EL ENCABEZADO SOLO EL TITULO */}
      <Navbar
        onOpenUpload={() => setIsUploadOpen(true)}
        onOpenAbsence={() => setIsAbsenceOpen(true)}
        onExportXLSX={handleExportXLSX}
        onCopyShareLink={handleCopyShareLink}
        onCopyGoogleSheets={handleCopyGoogleSheets}
        copied={copied}
        linkCopied={linkCopied}
      />

      {/* Main Container */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {/* Key Metrics Cards */}
        <StatsCards
          records={records}
          selectedWeek={selectedWeek}
          selectedDriver={selectedDriver}
          onFilterPending={handleFilterPending}
          statusFilter={statusFilter}
        />

        {/* Spreadsheet Table View */}
        <ExcelTable
          records={records}
          onEditRecord={handleEditRecord}
          onDeleteRecord={handleDeleteRecord}
          onAddNewRecord={handleAddNewRecord}
          onAddDayMovement={handleAddDayMovement}
          onOpenAbsence={() => setIsAbsenceOpen(true)}
          onQuickResolve={handleQuickResolve}
          selectedWeek={selectedWeek}
          setSelectedWeek={setSelectedWeek}
          selectedDriver={selectedDriver}
          setSelectedDriver={setSelectedDriver}
          statusFilter={statusFilter}
          setStatusFilter={setStatusFilter}
          searchQuery={searchQuery}
          setSearchQuery={setSearchQuery}
          onFillWeeklyEmptyDays={handleFillWeeklyEmptyDays}
          availableWeeks={availableWeeks}
        />
      </main>

      {/* Modals */}
      <UploadModal
        isOpen={isUploadOpen}
        onClose={() => setIsUploadOpen(false)}
        onAddRecords={handleAddRecordsFromOCR}
      />

      <AbsenceModal
        isOpen={isAbsenceOpen}
        onClose={() => setIsAbsenceOpen(false)}
        onMarkAbsence={handleMarkAbsence}
        initialDate={currentActiveDate}
      />

      <RecordModal
        isOpen={isRecordModalOpen}
        onClose={() => setIsRecordModalOpen(false)}
        onSave={handleSaveRecord}
        initialRecord={editingRecord}
        mode={recordModalMode}
        defaultDate={currentActiveDate}
      />

      <ReferenceViewer
        isOpen={isReferenceOpen}
        onClose={() => setIsReferenceOpen(false)}
      />
    </div>
  );
}
