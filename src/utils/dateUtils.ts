import { RawDetection, VehicleRecord, DriverName } from '../types/vehicle';

export const SPANISH_DAYS = [
  'domingo',
  'lunes',
  'martes',
  'miércoles',
  'jueves',
  'viernes',
  'sábado',
];

export const SPANISH_MONTHS = [
  'Ene',
  'Feb',
  'Mar',
  'Abr',
  'May',
  'Jun',
  'Jul',
  'Ago',
  'Sep',
  'Oct',
  'Nov',
  'Dic',
];

export const SPANISH_MONTHS_FULL = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];

/**
 * Calculates ISO week number from a Date object
 */
export function getWeekNumber(d: Date): number {
  const date = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  // Day 0 is Sunday, ISO week starts on Monday
  const dayNum = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  return Math.ceil(((date.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
}

/**
 * Extracts year from a date string (D/M/YYYY HH:MM or YYYY-MM-DD)
 */
export function getRecordYear(fechaStr: string, defaultYear: number = 2026): number {
  if (!fechaStr) return defaultYear;
  try {
    const trimmed = fechaStr.trim();
    if (trimmed.includes('/')) {
      const datePart = trimmed.split(' ')[0];
      const parts = datePart.split('/');
      if (parts.length === 3) {
        const y = Number(parts[2]);
        if (!isNaN(y) && y >= 2000 && y <= 2100) return y;
      }
    } else if (trimmed.includes('-')) {
      const parts = trimmed.split('T')[0].split(' ')[0].split('-');
      if (parts.length === 3) {
        const y = Number(parts[0]);
        if (!isNaN(y) && y >= 2000 && y <= 2100) return y;
      }
    }
  } catch {
    // ignore
  }
  return defaultYear;
}

/**
 * Calculates the week number and year based on company work week (Sunday to Saturday)
 * The midweek reference day is Wednesday (Sunday + 3 days).
 */
export function getWeekAndYear(d: Date): { week: number; year: number } {
  // Day 0 is Sunday, 1 is Monday ... 6 is Saturday
  const day = d.getDay();
  // Find Wednesday of this Sunday-to-Saturday block:
  const wednesday = new Date(d.getFullYear(), d.getMonth(), d.getDate() + (3 - day));
  const week = getWeekNumber(wednesday);
  const year = wednesday.getFullYear();
  return { week, year };
}

/**
 * Calculates the exact Sunday start date of a given week and year
 */
export function getWeekSunday(week: number, year: number): Date {
  const jan4 = new Date(year, 0, 4);
  const jan4Day = jan4.getDay() || 7; // 1 (Mon) to 7 (Sun)
  // Thursday of week 1
  const thu1 = new Date(year, 0, 4 + (4 - jan4Day));
  // Wednesday of week 1
  const wed1 = new Date(thu1.getFullYear(), thu1.getMonth(), thu1.getDate() - 1);
  // Wednesday of target week
  const targetWed = new Date(wed1.getFullYear(), wed1.getMonth(), wed1.getDate() + (week - 1) * 7);
  // Sunday of target week (3 days prior to Wednesday)
  return new Date(targetWed.getFullYear(), targetWed.getMonth(), targetWed.getDate() - 3);
}

/**
 * Returns the human-readable date range for a given week and year
 * e.g. "25 Oct - 31 Oct 2026" or "03 Ene - 09 Ene 2027"
 */
export function getWeekDateRange(week: number, year: number): { start: Date; end: Date; label: string } {
  const start = getWeekSunday(week, year);
  const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6);

  const startDay = String(start.getDate()).padStart(2, '0');
  const startMonth = SPANISH_MONTHS[start.getMonth()];
  const endDay = String(end.getDate()).padStart(2, '0');
  const endMonth = SPANISH_MONTHS[end.getMonth()];
  const endYear = end.getFullYear();

  let label = `${startDay} ${startMonth} - ${endDay} ${endMonth} ${endYear}`;
  if (start.getFullYear() !== endYear) {
    label = `${startDay} ${startMonth} ${start.getFullYear()} - ${endDay} ${endMonth} ${endYear}`;
  }

  return { start, end, label };
}

/**
 * Returns a natural Spanish phrase for a week's date range, e.g.:
 * "Semana del 25 al 31 de octubre de 2026"
 * "Semana del 27 de septiembre al 03 de octubre de 2026"
 */
export function getWeekDatePhrase(week: number, year: number): string {
  const start = getWeekSunday(week, year);
  const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6);

  const startDay = start.getDate();
  const endDay = end.getDate();
  const startMonthName = SPANISH_MONTHS_FULL[start.getMonth()];
  const endMonthName = SPANISH_MONTHS_FULL[end.getMonth()];
  const startYear = start.getFullYear();
  const endYear = end.getFullYear();

  if (startYear !== endYear) {
    return `Semana del ${startDay} de ${startMonthName} de ${startYear} al ${endDay} de ${endMonthName} de ${endYear}`;
  }

  if (startMonthName !== endMonthName) {
    return `Semana del ${startDay} de ${startMonthName} al ${endDay} de ${endMonthName} de ${endYear}`;
  }

  return `Semana del ${startDay} al ${endDay} de ${endMonthName} de ${endYear}`;
}

/**
 * Standard key for a week: e.g. "2027-W01", "2026-W44"
 */
export function getRecordWeekKey(record: {
  semana: number;
  fechaIngreso: string;
  fechaSalida?: string;
  año?: number;
}): string {
  const year = record.año || getRecordYear(record.fechaIngreso || record.fechaSalida || '');
  return `${year}-W${String(record.semana).padStart(2, '0')}`;
}

/**
 * Parses a week key like "2027-W01" or "44" into { year, week }
 */
export function parseWeekKey(key: string): { year: number; week: number } | null {
  if (!key || key === 'all') return null;
  if (key.includes('-W')) {
    const [yStr, wStr] = key.split('-W');
    return { year: parseInt(yStr, 10), week: parseInt(wStr, 10) };
  }
  const num = parseInt(key, 10);
  if (!isNaN(num)) {
    return { year: 2026, week: num };
  }
  return null;
}

/**
 * Format Date to "D/M/YYYY HH:MM"
 */
export function formatToExcelDateTime(date: Date): string {
  const day = date.getDate();
  const month = date.getMonth() + 1;
  const year = date.getFullYear();
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${day}/${month}/${year} ${hours}:${minutes}`;
}

/**
 * Format Date to "D/M/YYYY HH:MM:SS" for exact security booth tap timestamps
 */
export function formatToExcelDateTimeWithSeconds(date: Date): string {
  const day = date.getDate();
  const month = date.getMonth() + 1;
  const year = date.getFullYear();
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  const seconds = String(date.getSeconds()).padStart(2, '0');
  return `${day}/${month}/${year} ${hours}:${minutes}:${seconds}`;
}

/**
 * Parse string "D/M/YYYY HH:MM" or "D/M/YYYY HH:MM:SS" into a Date object
 */
export function parseExcelDateTime(str: string): Date | null {
  if (!str || !str.includes('/') || !str.includes(':')) return null;
  try {
    const [datePart, timePart] = str.trim().split(' ');
    if (!datePart || !timePart) return null;
    const [day, month, year] = datePart.split('/').map(Number);
    const timeSegments = timePart.split(':').map(Number);
    const hours = timeSegments[0];
    const minutes = timeSegments[1];
    const seconds = timeSegments.length >= 3 && !isNaN(timeSegments[2]) ? timeSegments[2] : 0;
    if (isNaN(day) || isNaN(month) || isNaN(year) || isNaN(hours) || isNaN(minutes)) {
      return null;
    }
    return new Date(year, month - 1, day, hours, minutes, seconds);
  } catch {
    return null;
  }
}

/**
 * Calculate decimal hours between two dates, rounded to 2 decimals
 */
export function calculateHoursDifference(start: Date, end: Date): number {
  const diffMs = end.getTime() - start.getTime();
  if (diffMs <= 0) return 0;
  const hours = diffMs / (1000 * 60 * 60);
  return Math.round(hours * 100) / 100;
}

/**
 * Format number with comma as decimal separator, e.g. 2.82 -> "2,82"
 */
export function formatDecimalHours(hours: number): string {
  return hours.toFixed(2).replace('.', ',');
}

/**
 * Parse decimal string with comma or dot into number
 */
export function parseDecimalHours(str: string): number {
  const clean = str.replace(',', '.').trim();
  const num = parseFloat(clean);
  return isNaN(num) ? 0 : num;
}

/**
 * Get Spanish day of the week for a Date object
 */
export function getSpanishDay(date: Date): string {
  return SPANISH_DAYS[date.getDay()];
}

/**
 * Given a list of raw detections from WhatsApp screenshots,
 * pair INGRESO and SALIDA by employee and date to create attendance records.
 */
export function pairDetectionsIntoRecords(detections: RawDetection[]): VehicleRecord[] {
  // Sort chronologically
  const sorted = [...detections].sort((a, b) => {
    const timeA = new Date(`${a.date}T${a.time}:00`).getTime();
    const timeB = new Date(`${b.date}T${b.time}:00`).getTime();
    return timeA - timeB;
  });

  // Group by employee
  const byEmployee: Record<string, RawDetection[]> = {
    'ENRIQUE GRANT': [],
    'LUIS E. GRANT': [],
  };

  sorted.forEach((det) => {
    const emp = det.driver || det.employeeName;
    if (emp === 'ENRIQUE GRANT' || emp === 'LUIS E. GRANT') {
      byEmployee[emp].push(det);
    }
  });

  const records: VehicleRecord[] = [];

  // For each employee, match INGRESO with next SALIDA
  for (const driverName of ['ENRIQUE GRANT', 'LUIS E. GRANT'] as DriverName[]) {
    const events = byEmployee[driverName] || [];
    let pendingIngreso: RawDetection | null = null;

    for (let i = 0; i < events.length; i++) {
      const ev = events[i];

      if (ev.movementType === 'INGRESO') {
        if (pendingIngreso) {
          const d = new Date(`${pendingIngreso.date}T${pendingIngreso.time}:00`);
          const predio = pendingIngreso.predio || 'Predio 3';
          const { week, year } = getWeekAndYear(d);
          records.push({
            id: `rec-${pendingIngreso.id || Math.random().toString(36).substring(2, 9)}`,
            semana: week,
            año: year,
            dia: getSpanishDay(d),
            predio,
            fechaIngreso: formatToExcelDateTime(d),
            fechaSalida: `${pendingIngreso.date.split('-').reverse().join('/')} --:--`,
            nombre: driverName,
            horas: 0,
            observaciones: 'PENDIENTE DE VERIFICACIÓN',
            sourceImage: pendingIngreso.sourceImage,
          });
        }
        pendingIngreso = ev;
      } else if (ev.movementType === 'SALIDA') {
        if (pendingIngreso) {
          // Valid matched pair!
          const inDate = new Date(`${pendingIngreso.date}T${pendingIngreso.time}:00`);
          const outDate = new Date(`${ev.date}T${ev.time}:00`);
          const hours = calculateHoursDifference(inDate, outDate);
          const { week, year } = getWeekAndYear(inDate);
          const predio = ev.predio || pendingIngreso.predio || 'Predio 3';

          records.push({
            id: `rec-${Math.random().toString(36).substring(2, 9)}`,
            semana: week,
            año: year,
            dia: getSpanishDay(inDate),
            predio,
            fechaIngreso: formatToExcelDateTime(inDate),
            fechaSalida: formatToExcelDateTime(outDate),
            nombre: driverName,
            horas: hours,
            observaciones: '',
            sourceImage: `${pendingIngreso.sourceImage || ''} / ${ev.sourceImage || ''}`.trim(),
          });
          pendingIngreso = null;
        } else {
          // Orphan SALIDA without INGRESO
          const d = new Date(`${ev.date}T${ev.time}:00`);
          const predio = ev.predio || 'Predio 3';
          const { week, year } = getWeekAndYear(d);
          records.push({
            id: `rec-${ev.id || Math.random().toString(36).substring(2, 9)}`,
            semana: week,
            año: year,
            dia: getSpanishDay(d),
            predio,
            fechaIngreso: `${ev.date.split('-').reverse().join('/')} --:--`,
            fechaSalida: formatToExcelDateTime(d),
            nombre: driverName,
            horas: 0,
            observaciones: 'PENDIENTE DE VERIFICACIÓN',
            sourceImage: ev.sourceImage,
          });
        }
      }
    }

    // Trailing pending ingreso
    if (pendingIngreso) {
      const d = new Date(`${pendingIngreso.date}T${pendingIngreso.time}:00`);
      const predio = pendingIngreso.predio || 'Predio 3';
      const { week, year } = getWeekAndYear(d);
      records.push({
        id: `rec-${pendingIngreso.id || Math.random().toString(36).substring(2, 9)}`,
        semana: week,
        año: year,
        dia: getSpanishDay(d),
        predio,
        fechaIngreso: formatToExcelDateTime(d),
        fechaSalida: `${pendingIngreso.date.split('-').reverse().join('/')} --:--`,
        nombre: driverName,
        horas: 0,
        observaciones: 'PENDIENTE DE VERIFICACIÓN',
        sourceImage: pendingIngreso.sourceImage,
      });
    }
  }

  // Sort by year and week descending, then employee, then chronological timestamp
  return sortAttendanceRecords(records);
}

/**
 * Extract an exact millisecond timestamp from "D/M/YYYY HH:MM" or "DD/MM/YYYY HH:MM"
 */
export function getRecordTimestamp(fechaStr: string): number {
  if (!fechaStr) return 0;
  try {
    const [datePart, timePart] = fechaStr.trim().split(' ');
    if (!datePart || !datePart.includes('/')) return 0;
    const [d, m, y] = datePart.split('/').map(Number);
    if (!d || !m || !y) return 0;

    let hours = 0;
    let minutes = 0;
    let seconds = 0;
    if (timePart && timePart.includes(':') && !timePart.includes('--')) {
      const segments = timePart.split(':').map(Number);
      if (!isNaN(segments[0])) hours = segments[0];
      if (!isNaN(segments[1])) minutes = segments[1];
      if (segments.length >= 3 && !isNaN(segments[2])) seconds = segments[2];
    }
    return new Date(y, m - 1, d, hours, minutes, seconds).getTime();
  } catch {
    return 0;
  }
}

/**
 * Standard sorter for Attendance Records:
 * 1. Año: de mayor a menor (2027 antes de 2026, para que registros futuros aparezcan al inicio)
 * 2. Semanas ordenadas de mayor a menor dentro de cada año (ej: 52, 51 ... 44, 43, 42 ... 1)
 * 3. Empleados agrupados (ENRIQUE GRANT primero, luego LUIS E. GRANT)
 * 4. Dentro de cada semana y empleado: estrictamente cronológico por fecha y hora
 *    (Domingo -> Lunes -> Martes -> Miércoles -> Jueves -> Viernes -> Sábado)
 * 5. En el mismo día con varias entradas/salidas: por hora ascendente
 */
export function sortAttendanceRecords(records: VehicleRecord[]): VehicleRecord[] {
  return [...records].sort((a, b) => {
    // 1. Año: de mayor a menor (2027 > 2026)
    const yearA = a.año || getRecordYear(a.fechaIngreso || a.fechaSalida);
    const yearB = b.año || getRecordYear(b.fechaIngreso || b.fechaSalida);
    if (yearB !== yearA) {
      return yearB - yearA;
    }

    // 2. Semana: de mayor a menor (52, 51... 44, 43, 42...)
    if (b.semana !== a.semana) {
      return b.semana - a.semana;
    }

    // 3. Empleado: mantener agrupado
    if (a.nombre !== b.nombre) {
      return a.nombre.localeCompare(b.nombre);
    }

    // 4. Fecha y hora cronológica (soporta registros directos de ENTRADA o SALIDA)
    const timeA = getRecordTimestamp(a.fechaIngreso) || getRecordTimestamp(a.fechaSalida);
    const timeB = getRecordTimestamp(b.fechaIngreso) || getRecordTimestamp(b.fechaSalida);
    if (timeA !== timeB) {
      return timeA - timeB;
    }

    // 5. Si empatan en hora primaria, ordenar por hora de salida
    const outA = getRecordTimestamp(a.fechaSalida);
    const outB = getRecordTimestamp(b.fechaSalida);
    if (outA !== outB) {
      return outA - outB;
    }

    // 6. Desempate por predio o id
    return (a.predio || '').localeCompare(b.predio || '');
  });
}

/**
 * Returns the week key for today's date (e.g. "2026-W50")
 */
export function getCurrentWeekKey(now: Date = new Date()): string {
  const { week, year } = getWeekAndYear(now);
  return `${year}-W${String(week).padStart(2, '0')}`;
}

/**
 * Checks whether an attendance record represents an active open shift (INGRESO without SALIDA)
 */
export function isOpenAttendanceRecord(record: VehicleRecord): boolean {
  if (!record.fechaIngreso || record.fechaIngreso.includes('--:--')) {
    return false;
  }
  const hasExit = Boolean(
    record.fechaSalida &&
      record.fechaSalida.trim() !== '' &&
      !record.fechaSalida.includes('--:--')
  );
  return !hasExit;
}

/**
 * Extracts HH:MM from "D/M/YYYY HH:MM"
 */
export function extractTimeFromExcelDate(fechaStr: string): string {
  if (!fechaStr) return '--:--';
  const parts = fechaStr.trim().split(' ');
  return parts[1] ? parts[1].substring(0, 5) : '--:--';
}


