import React from 'react';
import { VehicleRecord, DriverName } from '../types/vehicle';
import {
  formatDecimalHours,
  getRecordWeekKey,
  parseWeekKey,
  getWeekDatePhrase,
} from '../utils/dateUtils';
import { Calendar } from 'lucide-react';

interface StatsCardsProps {
  records: VehicleRecord[];
  selectedWeek: string | number | 'all';
  selectedDriver: DriverName | 'all';
  onFilterPending?: () => void;
  statusFilter?: string;
}

export const StatsCards: React.FC<StatsCardsProps> = ({
  records,
  selectedWeek,
}) => {
  // Compute human-friendly label for current week selection
  const weekLabel = React.useMemo(() => {
    if (selectedWeek === 'all') return 'Total Histórico';
    if (typeof selectedWeek === 'string' && selectedWeek.includes('-W')) {
      const parsed = parseWeekKey(selectedWeek);
      if (parsed) return `Semana ${parsed.week} (${parsed.year})`;
    }
    return `Semana ${selectedWeek}`;
  }, [selectedWeek]);

  // Compute natural date phrase for the foot of the cards, e.g. "Semana del 25 al 31 de octubre de 2026"
  const weekDatePhrase = React.useMemo(() => {
    if (selectedWeek === 'all') {
      return 'Todas las semanas registradas';
    }
    const parsed = parseWeekKey(String(selectedWeek));
    if (parsed) {
      return getWeekDatePhrase(parsed.week, parsed.year);
    }
    const num = typeof selectedWeek === 'number' ? selectedWeek : parseInt(String(selectedWeek), 10);
    if (!isNaN(num)) {
      return getWeekDatePhrase(num, 2026);
    }
    return 'Semana seleccionada';
  }, [selectedWeek]);

  // Calculate records for the selected week (or all if 'all')
  const weekRecords = React.useMemo(() => {
    if (selectedWeek === 'all') return records;
    if (typeof selectedWeek === 'string' && selectedWeek.includes('-W')) {
      return records.filter((r) => getRecordWeekKey(r) === selectedWeek);
    }
    const parsedNum = typeof selectedWeek === 'number' ? selectedWeek : parseInt(String(selectedWeek), 10);
    return records.filter((r) => r.semana === parsedNum);
  }, [records, selectedWeek]);

  // Enrique Grant hours for selected week
  const enriqueHoursWeek = weekRecords
    .filter((r) => r.nombre === 'ENRIQUE GRANT')
    .reduce((acc, r) => acc + (Number(r.horas) || 0), 0);

  // Luis E. Grant hours for selected week
  const luisHoursWeek = weekRecords
    .filter((r) => r.nombre === 'LUIS E. GRANT')
    .reduce((acc, r) => acc + (Number(r.horas) || 0), 0);

  const enriqueCount = weekRecords.filter(
    (r) => r.nombre === 'ENRIQUE GRANT' && (Number(r.horas) || 0) > 0
  ).length;

  const luisCount = weekRecords.filter(
    (r) => r.nombre === 'LUIS E. GRANT' && (Number(r.horas) || 0) > 0
  ).length;

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-6">
      {/* Enrique Grant Card */}
      <div className="bg-white rounded-xl border border-sky-200 p-4 shadow-xs relative overflow-hidden flex flex-col justify-between">
        <div className="absolute top-0 right-0 w-24 h-24 bg-sky-50 rounded-bl-full pointer-events-none -mr-4 -mt-4 opacity-70" />
        <div>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-sky-500 shadow-xs" />
              <span className="text-xs font-bold uppercase tracking-wider text-sky-800">
                Enrique Grant
              </span>
            </div>
            <span className="text-[10px] uppercase font-semibold px-2 py-0.5 rounded bg-sky-100 text-sky-700">
              {weekLabel}
            </span>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-2xl font-black tracking-tight text-slate-800">
              {formatDecimalHours(enriqueHoursWeek)}
            </span>
            <span className="text-xs font-semibold text-slate-500">Horas laboradas</span>
          </div>
        </div>

        {/* Pie de la tarjeta con fecha natural */}
        <div className="mt-4 pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-1 text-xs">
          <div className="flex items-center gap-1.5 font-medium text-slate-700">
            <Calendar className="w-3.5 h-3.5 text-sky-600 shrink-0" />
            <span>{weekDatePhrase}</span>
          </div>
          <span className="text-[11px] font-semibold text-slate-500">
            {enriqueCount} {enriqueCount === 1 ? 'registro con horas' : 'registros con horas'}
          </span>
        </div>
      </div>

      {/* Luis E. Grant Card */}
      <div className="bg-white rounded-xl border border-purple-200 p-4 shadow-xs relative overflow-hidden flex flex-col justify-between">
        <div className="absolute top-0 right-0 w-24 h-24 bg-purple-50 rounded-bl-full pointer-events-none -mr-4 -mt-4 opacity-70" />
        <div>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-purple-600 shadow-xs" />
              <span className="text-xs font-bold uppercase tracking-wider text-purple-800">
                Luis E. Grant
              </span>
            </div>
            <span className="text-[10px] uppercase font-semibold px-2 py-0.5 rounded bg-purple-100 text-purple-700">
              {weekLabel}
            </span>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-2xl font-black tracking-tight text-slate-800">
              {formatDecimalHours(luisHoursWeek)}
            </span>
            <span className="text-xs font-semibold text-slate-500">Horas laboradas</span>
          </div>
        </div>

        {/* Pie de la tarjeta con fecha natural */}
        <div className="mt-4 pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-1 text-xs">
          <div className="flex items-center gap-1.5 font-medium text-slate-700">
            <Calendar className="w-3.5 h-3.5 text-purple-600 shrink-0" />
            <span>{weekDatePhrase}</span>
          </div>
          <span className="text-[11px] font-semibold text-slate-500">
            {luisCount} {luisCount === 1 ? 'turno con horas' : 'turnos con horas'}
          </span>
        </div>
      </div>
    </div>
  );
};
