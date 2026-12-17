import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { auth } from './firebase';
import {
  isAuthorizedAdmin,
  fetchManagementRecords,
  saveManagementRecord,
  deleteManagementRecord,
} from './services/firestoreRecords';
import { VehicleRecord, DriverName } from './types/vehicle';
import { INITIAL_VEHICLE_RECORDS } from './data/initialData';
import { Navbar } from './components/Navbar';
import { StatsCards } from './components/StatsCards';
import { ExcelTable, WeekOption } from './components/ExcelTable';
import { RecordModal } from './components/RecordModal';
import { ReferenceViewer } from './components/ReferenceViewer';
import { AbsenceModal } from './components/AbsenceModal';
import { CorzoPanel } from './components/CorzoPanel';
import { OficialView } from './components/OficialView';
import { AdminPortalView } from './components/AdminPortalView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { exportToXLSX, generateWeeklyFill } from './utils/excelExporter';
import {
  getSpanishDay,
  sortAttendanceRecords,
  getWeekAndYear,
  getWeekSunday,
  getWeekDateRange,
  getRecordWeekKey,
  parseWeekKey,
  getRecordYear,
} from './utils/dateUtils';
import { CheckCircle2, Info, RefreshCw } from 'lucide-react';

function filterManagementRecords(list: VehicleRecord[]): VehicleRecord[] {
  return sortAttendanceRecords(
    list.filter((r) => r && (r.nombre === 'ENRIQUE GRANT' || r.nombre === 'LUIS E. GRANT'))
  );
}

function normalizePathname(p: string): string {
  const cleaned = p.replace(/\/+$/, '');
  return cleaned || '/';
}

function parseLocationRoute(): { pathname: string; search: string } {
  return {
    pathname: normalizePathname(window.location.pathname),
    search: window.location.search || '',
  };
}

function resolveActiveView(pathname: string, search: string): '/' | '/corzo' | '/oficial' {
  if (pathname === '/oficial') return '/oficial';
  if (pathname === '/corzo') return '/corzo';
  try {
    const params = new URLSearchParams(search);
    const vista = (params.get('vista') || '').trim().toLowerCase();
    if (vista === 'oficial') return '/oficial';
    if (vista === 'corzo') return '/corzo';
  } catch {
    // ignore
  }
  return '/';
}

function AppShell() {
  const [route, setRoute] = useState<{ pathname: string; search: string }>(() => parseLocationRoute());
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [checkingAdmin, setCheckingAdmin] = useState<boolean>(false);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [isAdminUser, setIsAdminUser] = useState<boolean>(false);

  useEffect(() => {
    const handlePopState = () => {
      setRoute(parseLocationRoute());
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const verifyUserAdmin = useCallback(async (user: User | null) => {
    setCurrentUser(user);
    if (user) {
      setCheckingAdmin(true);
      try {
        const authorized = await isAuthorizedAdmin(user);
        setIsAdminUser(authorized);
      } finally {
        setCheckingAdmin(false);
        setAuthReady(true);
      }
    } else {
      setIsAdminUser(false);
      setCheckingAdmin(false);
      setAuthReady(true);
    }
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      void verifyUserAdmin(user);
    });
    return unsubscribe;
  }, [verifyUserAdmin]);

  const navigateTo = useCallback((url: string) => {
    window.history.pushState({}, '', url);
    setRoute(parseLocationRoute());
  }, []);

  const handleLogout = useCallback(async () => {
    try {
      await signOut(auth);
    } catch {
      // ignore
    }
    setIsAdminUser(false);
    navigateTo('/');
  }, [navigateTo]);

  const activeView = resolveActiveView(route.pathname, route.search);

  // Security Booth View (/oficial or /?vista=oficial) is write-only and accessible directly without admin sign-in
  if (activeView === '/oficial') {
    return <OficialView urlSearch={route.search} onNavigate={navigateTo} />;
  }

  // Detail panels (/ and /corzo or /?vista=corzo) require verified Administrator Firebase Auth
  if (!authReady || checkingAdmin || !currentUser || !isAdminUser) {
    return (
      <AdminPortalView
        targetPath={activeView === '/corzo' ? '/corzo' : '/'}
        authReady={authReady && !checkingAdmin}
        currentUser={currentUser}
        isUnauthorizedUser={Boolean(authReady && !checkingAdmin && currentUser && !isAdminUser)}
        onSignedIn={(user) => {
          void verifyUserAdmin(user);
        }}
        onNavigate={navigateTo}
      />
    );
  }

  if (activeView === '/corzo') {
    return <CorzoPanel onNavigate={navigateTo} onLogout={handleLogout} />;
  }

  return <ManagementApp onNavigate={navigateTo} onLogout={handleLogout} />;
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppShell />
    </ErrorBoundary>
  );
}

interface ManagementAppProps {
  onNavigate: (url: string) => void;
  onLogout: () => void;
}

const DELETED_BASELINE_KEY = 'control_asistencia_deleted_baseline_ids_v1';

function getDeletedBaselineIds(): Set<string> {
  try {
    const raw = localStorage.getItem(DELETED_BASELINE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return new Set(parsed.map(String));
    }
  } catch {
    // ignore
  }
  return new Set();
}

function mergeBaselineAndFirestore(
  remoteRecords: VehicleRecord[],
  deletedBaselineIds: Set<string>
): VehicleRecord[] {
  const byId = new Map<string, VehicleRecord>();

  // Load read-only historical baseline (Weeks 23-44 2026) unless deleted
  INITIAL_VEHICLE_RECORDS.forEach((rec) => {
    if (!deletedBaselineIds.has(rec.id)) {
      byId.set(rec.id, rec);
    }
  });

  // Live Firestore records always take precedence over baseline records
  remoteRecords.forEach((rec) => {
    byId.set(rec.id, rec);
  });

  return filterManagementRecords(Array.from(byId.values()));
}

function ManagementApp({ onNavigate, onLogout }: ManagementAppProps) {
  useEffect(() => {
    document.title = 'CONTROL DE ASISTENCIA GRANT´S';
  }, []);

  const [records, setRecords] = useState<VehicleRecord[]>(() =>
    mergeBaselineAndFirestore([], getDeletedBaselineIds())
  );
  const [firestoreIds, setFirestoreIds] = useState<Set<string>>(() => new Set());
  const [loading, setLoading] = useState<boolean>(true);

  const [selectedWeek, setSelectedWeek] = useState<string | number | 'all'>('2026-W44');
  const [selectedDriver, setSelectedDriver] = useState<DriverName | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const [isAbsenceOpen, setIsAbsenceOpen] = useState(false);
  const [isReferenceOpen, setIsReferenceOpen] = useState(false);
  const [isRecordModalOpen, setIsRecordModalOpen] = useState(false);
  const [recordModalMode, setRecordModalMode] = useState<'add' | 'edit' | 'resolve'>('add');
  const [editingRecord, setEditingRecord] = useState<VehicleRecord | null>(null);

  const [toast, setToast] = useState<{ message: string; type: 'success' | 'info' | 'error' } | null>(null);

  const showToast = (message: string, type: 'success' | 'info' | 'error' = 'success') => {
    setToast({ message, type });
    setTimeout(() => {
      setToast(null);
    }, 3500);
  };

  const loadFromFirestore = useCallback(async () => {
    setLoading(true);
    try {
      const remote = await fetchManagementRecords();
      setFirestoreIds(new Set(remote.map((r) => r.id)));
      setRecords(mergeBaselineAndFirestore(remote, getDeletedBaselineIds()));
    } catch (err) {
      console.error('Error cargando registros desde Firestore:', err);
      showToast('No se pudieron cargar los registros desde Firestore.', 'error');
    } finally {
      setLoading(false);
    }
  }, []);

  // Load live Firestore records on mount and when returning focus to the tab (no setInterval polling)
  useEffect(() => {
    loadFromFirestore();
    const onFocus = () => loadFromFirestore();
    window.addEventListener('focus', onFocus);
    return () => {
      window.removeEventListener('focus', onFocus);
    };
  }, [loadFromFirestore]);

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

    let minWeek2026 = 23;
    records.forEach((r) => {
      const yr = r.año || getRecordYear(r.fechaIngreso || r.fechaSalida);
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

  const handleAddNewRecord = () => {
    setEditingRecord(null);
    setRecordModalMode('add');
    setIsRecordModalOpen(true);
  };

  const handleAddDayMovement = (baseRecord: VehicleRecord) => {
    const dateOnly =
      (baseRecord.fechaIngreso || baseRecord.fechaSalida || '').split(' ')[0] || '29/10/2026';
    const nextPredio =
      baseRecord.predio === 'Predio 1'
        ? 'Predio 2'
        : baseRecord.predio === 'Predio 2'
        ? 'Predio 3'
        : 'Predio 1';

    const templateRecord: VehicleRecord = {
      id: '',
      semana: baseRecord.semana,
      año: baseRecord.año,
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

  const handleDeleteRecord = async (id: string) => {
    if (!window.confirm('¿Estás seguro de eliminar este registro?')) return;
    try {
      if (firestoreIds.has(id)) {
        await deleteManagementRecord(id);
        setFirestoreIds((prev) => {
          const next = new Set(prev);
          next.delete(id);
          return next;
        });
      }
      if (INITIAL_VEHICLE_RECORDS.some((r) => r.id === id)) {
        const deleted = getDeletedBaselineIds();
        deleted.add(id);
        try {
          localStorage.setItem(DELETED_BASELINE_KEY, JSON.stringify(Array.from(deleted)));
        } catch {
          // ignore
        }
      }
      setRecords((prev) => filterManagementRecords(prev.filter((r) => r.id !== id)));
      showToast('Registro eliminado de la base de datos', 'info');
    } catch (err) {
      console.error('Error eliminando registro:', err);
      showToast('No se pudo eliminar el registro.', 'error');
    }
  };

  const handleSaveRecord = async (savedRecord: VehicleRecord, keepOpenForNext?: boolean) => {
    if (savedRecord.nombre !== 'ENRIQUE GRANT' && savedRecord.nombre !== 'LUIS E. GRANT') {
      return;
    }

    const exists = firestoreIds.has(savedRecord.id);
    try {
      const persisted = await saveManagementRecord(savedRecord, exists);

      const weekKey = getRecordWeekKey(persisted);
      setSelectedWeek(weekKey);

      if (selectedDriver !== 'all' && selectedDriver !== persisted.nombre) {
        setSelectedDriver('all');
      }
      if (statusFilter !== 'all') {
        setStatusFilter('all');
      }

      setFirestoreIds((prev) => new Set(prev).add(persisted.id));
      setRecords((prev) => {
        const next = [...prev];
        const index = next.findIndex((r) => r.id === persisted.id);
        if (index >= 0) {
          next[index] = persisted;
        } else {
          next.push(persisted);
        }
        return filterManagementRecords(next);
      });

      const yearLabel = persisted.año ? ` (${persisted.año})` : '';
      if (keepOpenForNext) {
        showToast('Entrada guardada en Firestore. Puedes registrar la siguiente línea.', 'success');
      } else {
        showToast(
          `Registro guardado en Firestore (Semana ${persisted.semana}${yearLabel} - ${persisted.nombre})`,
          'success'
        );
      }
    } catch (err) {
      console.error('Error guardando registro en Firestore:', err);
      showToast('No se pudo guardar el registro en Firestore.', 'error');
    }
  };

  const handleMarkAbsence = async ({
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

    try {
      const updatedRecords: VehicleRecord[] = [];
      const newIds = new Set(firestoreIds);

      for (const emp of employees) {
        if (emp !== 'ENRIQUE GRANT' && emp !== 'LUIS E. GRANT') continue;
        const existingRec = records.find(
          (r) => r.nombre === emp && (r.fechaIngreso || '').split(' ')[0] === dateMatchPrefix
        );

        const targetRec: VehicleRecord = existingRec
          ? {
              ...existingRec,
              fechaIngreso: dateTimeStr,
              fechaSalida: dateTimeStr,
              horas: 0,
              predio,
              semana: week,
              año: year,
              dia: dayName,
              observaciones: observacion,
            }
          : {
              id: '',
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

        const persisted = await saveManagementRecord(
          targetRec,
          Boolean(existingRec && firestoreIds.has(existingRec.id))
        );
        newIds.add(persisted.id);
        updatedRecords.push(persisted);
      }

      setFirestoreIds(newIds);
      setRecords((prev) => {
        const map = new Map(prev.map((r) => [r.id, r]));
        updatedRecords.forEach((r) => map.set(r.id, r));
        return filterManagementRecords(Array.from(map.values()));
      });

      const weekKey = `${year}-W${String(week).padStart(2, '0')}`;
      setSelectedWeek(weekKey);
      const names = employees.length === 2 ? 'Enrique Grant y Luis E. Grant' : employees[0];
      showToast(
        `Ausencia registrada en Firestore para ${names} el ${d}/${m}/${y} (Semana ${week} de ${year})`,
        'success'
      );
    } catch (err) {
      console.error('Error registrando ausencia en Firestore:', err);
      showToast('No se pudo registrar la ausencia en Firestore.', 'error');
    }
  };

  const handleExportXLSX = () => {
    exportToXLSX(records);
    showToast('Archivo Excel (.xlsx) descargado', 'success');
  };

  const handleFillWeeklyEmptyDays = async () => {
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
        targetWeek =
          typeof selectedWeek === 'number' ? selectedWeek : parseInt(String(selectedWeek), 10);
      }
    }

    const driversToFill: DriverName[] =
      selectedDriver === 'all' ? ['ENRIQUE GRANT', 'LUIS E. GRANT'] : [selectedDriver];

    const existingIdSet = new Set(records.map((r) => r.id));
    const newlyGenerated: VehicleRecord[] = [];

    driversToFill.forEach((driver) => {
      const filled = generateWeeklyFill(records, targetWeek, driver, targetYear);
      filled.forEach((item) => {
        if (!existingIdSet.has(item.id)) {
          newlyGenerated.push(item);
        }
      });
    });

    if (newlyGenerated.length === 0) {
      showToast(`La Semana ${targetWeek} (${targetYear}) ya tiene todos los días completos.`, 'info');
      return;
    }

    try {
      const persistedList: VehicleRecord[] = [];
      const nextIds = new Set(firestoreIds);

      for (const item of newlyGenerated) {
        const persisted = await saveManagementRecord(item, false);
        nextIds.add(persisted.id);
        persistedList.push(persisted);
      }

      setFirestoreIds(nextIds);
      setRecords((prev) => filterManagementRecords([...prev, ...persistedList]));

      const weekKey = `${targetYear}-W${String(targetWeek).padStart(2, '0')}`;
      setSelectedWeek(weekKey);
      const driverText = selectedDriver === 'all' ? 'Enrique y Luis' : selectedDriver;
      showToast(
        `Plantilla semanal guardada en Firestore para Semana ${targetWeek} (${targetYear}) - ${driverText}`,
        'success'
      );
    } catch (err) {
      console.error('Error guardando plantilla semanal:', err);
      showToast('No se pudo completar la plantilla semanal en Firestore.', 'error');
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

      {/* Navigation Header (Gerencia, Corzo, Predio 1/2/3, Salir) */}
      <Navbar activeRoute="/" onNavigate={onNavigate} onLogout={onLogout} />

      {/* Main Container */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6">
        <div className="flex justify-end mb-3">
          <button
            type="button"
            onClick={loadFromFirestore}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 shadow-xs transition-colors"
            title="Actualizar registros desde Firestore"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{loading ? 'Actualizando...' : 'Actualizar registros'}</span>
          </button>
        </div>

        {/* Key Metrics Cards (Solo Enrique y Luis) */}
        <StatsCards
          records={records}
          selectedWeek={selectedWeek}
          selectedDriver={selectedDriver}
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
          onExportXLSX={handleExportXLSX}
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
