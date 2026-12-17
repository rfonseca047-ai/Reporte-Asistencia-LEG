import {
  collection,
  addDoc,
  getDocs,
  getDoc,
  doc,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  limit,
  serverTimestamp,
  type DocumentData,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { VehicleRecord, EmployeeName } from '../types/vehicle';

export const ATTENDANCE_COLLECTION = 'attendance_records';
export const CORZO_COLLECTION = 'corzo_records';
export const ADMINS_COLLECTION = 'admins';

const BOOTSTRAP_ADMIN_EMAIL = 'rfonseca047@gmail.com';
const VALID_PREDIOS = new Set(['Predio 1', 'Predio 2', 'Predio 3']);
const VALID_SPANISH_DAYS = new Set([
  'domingo',
  'lunes',
  'martes',
  'miércoles',
  'jueves',
  'viernes',
  'sábado',
]);
const VALID_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;
const DATETIME_OR_EMPTY_REGEX = /^$|^\d{1,2}\/\d{1,2}\/\d{4} (\d{2}:\d{2}(:\d{2})?|--:--)$/;
const NON_EMPTY_DATETIME_REGEX = /^\d{1,2}\/\d{1,2}\/\d{4} \d{2}:\d{2}(:\d{2})?$/;

export async function isAuthorizedAdmin(user: User | null): Promise<boolean> {
  if (!user || !user.emailVerified) return false;
  const userEmail = (
    user.email ||
    user.providerData?.find((p) => Boolean(p?.email))?.email ||
    ''
  )
    .trim()
    .toLowerCase();
  if (userEmail === BOOTSTRAP_ADMIN_EMAIL) {
    return true;
  }
  try {
    const snap = await getDoc(doc(db, ADMINS_COLLECTION, user.uid));
    return snap.exists() && snap.data()?.role === 'admin';
  } catch {
    return false;
  }
}

function normalizePredio(predio?: string): 'Predio 1' | 'Predio 2' | 'Predio 3' {
  if (predio && VALID_PREDIOS.has(predio)) {
    return predio as 'Predio 1' | 'Predio 2' | 'Predio 3';
  }
  return 'Predio 3';
}

function normalizeDay(dia?: string): string {
  const cleaned = String(dia || '').trim().toLowerCase();
  if (VALID_SPANISH_DAYS.has(cleaned)) return cleaned;
  return 'domingo';
}

function normalizeDateTimeOrEmpty(value?: string): string {
  const cleaned = String(value || '').trim().slice(0, 30);
  if (DATETIME_OR_EMPTY_REGEX.test(cleaned)) return cleaned;
  return '';
}

function normalizeNumber(val: unknown, min: number, max: number, fallback: number): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

function mapDocToRecord(docId: string, data: DocumentData): VehicleRecord {
  const rec: VehicleRecord = {
    id: docId,
    semana: Math.round(normalizeNumber(data.semana, 1, 53, 1)),
    año: Math.round(normalizeNumber(data['año'], 2020, 2100, 2026)),
    dia: normalizeDay(data.dia),
    predio: normalizePredio(data.predio),
    fechaIngreso: typeof data.fechaIngreso === 'string' ? data.fechaIngreso : '',
    fechaSalida: typeof data.fechaSalida === 'string' ? data.fechaSalida : '',
    nombre: data.nombre as EmployeeName,
    horas: Math.round(normalizeNumber(data.horas, 0, 24, 0) * 100) / 100,
    observaciones: typeof data.observaciones === 'string' ? data.observaciones : '',
  };
  if (data.tipoMovimiento === 'ENTRADA' || data.tipoMovimiento === 'SALIDA') {
    rec.tipoMovimiento = data.tipoMovimiento;
  }
  return rec;
}

function buildSanitizedAdminPayload(
  record: VehicleRecord,
  expectedScope: 'management' | 'corzo'
): Record<string, unknown> {
  const nombre =
    expectedScope === 'corzo'
      ? 'CORZO'
      : record.nombre === 'LUIS E. GRANT'
      ? 'LUIS E. GRANT'
      : 'ENRIQUE GRANT';

  const payload: Record<string, unknown> = {
    semana: Math.round(normalizeNumber(record.semana, 1, 53, 1)),
    año: Math.round(normalizeNumber(record.año ?? 2026, 2020, 2100, 2026)),
    dia: normalizeDay(record.dia),
    predio: normalizePredio(record.predio),
    fechaIngreso: normalizeDateTimeOrEmpty(record.fechaIngreso),
    fechaSalida: normalizeDateTimeOrEmpty(record.fechaSalida),
    nombre,
    horas: Math.round(normalizeNumber(record.horas, 0, 24, 0) * 100) / 100,
    observaciones: String(record.observaciones || '').trim().slice(0, 200),
  };

  if (record.tipoMovimiento === 'ENTRADA' || record.tipoMovimiento === 'SALIDA') {
    payload.tipoMovimiento = record.tipoMovimiento;
  }

  return payload;
}

export interface DirectBoothInput {
  employee: 'ENRIQUE GRANT' | 'LUIS E. GRANT' | 'CORZO';
  tipoMovimiento: 'ENTRADA' | 'SALIDA';
  predio: 'Predio 1' | 'Predio 2' | 'Predio 3';
  semana: number;
  año: number;
  dia: string;
  dateTimeStr: string;
}

/**
 * Direct write-only security booth registration directly to Firestore via addDoc.
 * Never reads prior status or cross-checks between booths.
 */
export async function registerDirectBoothMovement(input: DirectBoothInput): Promise<string> {
  if (!VALID_PREDIOS.has(input.predio)) {
    throw new Error('Predio inválido');
  }
  if (input.tipoMovimiento !== 'ENTRADA' && input.tipoMovimiento !== 'SALIDA') {
    throw new Error('Tipo de movimiento inválido');
  }
  const cleanDateTime = input.dateTimeStr.trim().slice(0, 30);
  if (!NON_EMPTY_DATETIME_REGEX.test(cleanDateTime)) {
    throw new Error('Fecha y hora inválidas');
  }

  const targetCollection =
    input.employee === 'CORZO' ? CORZO_COLLECTION : ATTENDANCE_COLLECTION;

  const payload = {
    semana: Math.round(normalizeNumber(input.semana, 1, 53, 1)),
    año: Math.round(normalizeNumber(input.año, 2020, 2100, 2026)),
    dia: normalizeDay(input.dia),
    predio: input.predio,
    fechaIngreso: input.tipoMovimiento === 'ENTRADA' ? cleanDateTime : '',
    fechaSalida: input.tipoMovimiento === 'SALIDA' ? cleanDateTime : '',
    nombre: input.employee,
    horas: 0,
    tipoMovimiento: input.tipoMovimiento,
    observaciones: input.tipoMovimiento,
    createdAt: serverTimestamp(),
  };

  try {
    const docRef = await addDoc(collection(db, targetCollection), payload);
    return docRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, targetCollection);
  }
}

export async function fetchManagementRecords(): Promise<VehicleRecord[]> {
  try {
    const q = query(collection(db, ATTENDANCE_COLLECTION), limit(1000));
    const snapshot = await getDocs(q);
    const items: VehicleRecord[] = [];
    snapshot.forEach((d) => {
      const rec = mapDocToRecord(d.id, d.data());
      if (rec.nombre === 'ENRIQUE GRANT' || rec.nombre === 'LUIS E. GRANT') {
        items.push(rec);
      }
    });
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, ATTENDANCE_COLLECTION);
  }
}

export async function saveManagementRecord(
  record: VehicleRecord,
  existsInFirestore: boolean
): Promise<VehicleRecord> {
  const payload = buildSanitizedAdminPayload(record, 'management');

  if (existsInFirestore && VALID_ID_REGEX.test(record.id)) {
    const path = `${ATTENDANCE_COLLECTION}/${record.id}`;
    try {
      await updateDoc(doc(db, ATTENDANCE_COLLECTION, record.id), {
        ...payload,
        updatedAt: serverTimestamp(),
      });
      return { ...record, ...(payload as Partial<VehicleRecord>) };
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }

  if (record.id && VALID_ID_REGEX.test(record.id)) {
    const path = `${ATTENDANCE_COLLECTION}/${record.id}`;
    try {
      await setDoc(doc(db, ATTENDANCE_COLLECTION, record.id), {
        ...payload,
        createdAt: serverTimestamp(),
      });
      return { ...record, ...(payload as Partial<VehicleRecord>) };
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  }

  try {
    const docRef = await addDoc(collection(db, ATTENDANCE_COLLECTION), {
      ...payload,
      createdAt: serverTimestamp(),
    });
    return { ...record, ...(payload as Partial<VehicleRecord>), id: docRef.id };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, ATTENDANCE_COLLECTION);
  }
}

export async function deleteManagementRecord(id: string): Promise<void> {
  if (!VALID_ID_REGEX.test(id)) return;
  const path = `${ATTENDANCE_COLLECTION}/${id}`;
  try {
    await deleteDoc(doc(db, ATTENDANCE_COLLECTION, id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchCorzoRecords(): Promise<VehicleRecord[]> {
  try {
    const q = query(collection(db, CORZO_COLLECTION), limit(1000));
    const snapshot = await getDocs(q);
    const items: VehicleRecord[] = [];
    snapshot.forEach((d) => {
      const rec = mapDocToRecord(d.id, d.data());
      if (rec.nombre === 'CORZO') {
        items.push(rec);
      }
    });
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, CORZO_COLLECTION);
  }
}

export async function saveCorzoRecord(
  record: VehicleRecord,
  existsInFirestore: boolean
): Promise<VehicleRecord> {
  const payload = buildSanitizedAdminPayload(record, 'corzo');

  if (existsInFirestore && VALID_ID_REGEX.test(record.id)) {
    const path = `${CORZO_COLLECTION}/${record.id}`;
    try {
      await updateDoc(doc(db, CORZO_COLLECTION, record.id), {
        ...payload,
        updatedAt: serverTimestamp(),
      });
      return { ...record, ...(payload as Partial<VehicleRecord>), nombre: 'CORZO' };
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }

  try {
    const docRef = await addDoc(collection(db, CORZO_COLLECTION), {
      ...payload,
      createdAt: serverTimestamp(),
    });
    return { ...record, ...(payload as Partial<VehicleRecord>), id: docRef.id, nombre: 'CORZO' };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, CORZO_COLLECTION);
  }
}

export async function deleteCorzoRecord(id: string): Promise<void> {
  if (!VALID_ID_REGEX.test(id)) return;
  const path = `${CORZO_COLLECTION}/${id}`;
  try {
    await deleteDoc(doc(db, CORZO_COLLECTION, id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
