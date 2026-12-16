import express, { type Request, type Response, type NextFunction } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';
import crypto from 'crypto';
import dotenv from 'dotenv';
import { GoogleGenAI, Type } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 3000;

// Middleware for large payload (multiple screenshots in base64)
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// Persistent Storage Files for Attendance Records (Management vs Corzo completely separated)
const DATA_DIR = path.resolve(process.cwd(), 'data');
const DATA_FILE = path.resolve(DATA_DIR, 'attendance_database.json');
const CORZO_FILE = path.resolve(DATA_DIR, 'corzo_database.json');
const ADMIN_AUTH_FILE = path.resolve(DATA_DIR, 'admin_auth.json');

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

if (!fs.existsSync(CORZO_FILE)) {
  fs.writeFileSync(CORZO_FILE, '[]', 'utf8');
}

const MANAGEMENT_EMPLOYEES = new Set(['ENRIQUE GRANT', 'LUIS E. GRANT']);
const ALLOWED_BOOTH_EMPLOYEES = new Set(['ENRIQUE GRANT', 'LUIS E. GRANT', 'CORZO']);
const ALLOWED_PREDIOS = new Set(['Predio 1', 'Predio 2', 'Predio 3']);
const ALLOWED_MOVEMENTS = new Set(['ENTRADA', 'SALIDA']);
const ALLOWED_SPANISH_DAYS = new Set([
  'domingo',
  'lunes',
  'martes',
  'miércoles',
  'jueves',
  'viernes',
  'sábado',
]);

function getStoredRecords(): any[] {
  try {
    if (fs.existsSync(DATA_FILE)) {
      const content = fs.readFileSync(DATA_FILE, 'utf8');
      const parsed = JSON.parse(content);
      if (Array.isArray(parsed) && parsed.length > 0) {
        // Strict isolation: only ENRIQUE GRANT and LUIS E. GRANT in management report
        return parsed.filter((r) => r && MANAGEMENT_EMPLOYEES.has(r.nombre));
      }
    }
  } catch (err) {
    console.error('Error reading DATA_FILE:', err);
  }
  return [];
}

function saveStoredRecords(records: any[]): boolean {
  try {
    const safeRecords = records.filter((r) => r && MANAGEMENT_EMPLOYEES.has(r.nombre));
    fs.writeFileSync(DATA_FILE, JSON.stringify(safeRecords, null, 2), 'utf8');
    return true;
  } catch (err) {
    console.error('Error writing DATA_FILE:', err);
    return false;
  }
}

function getCorzoRecords(): any[] {
  try {
    if (fs.existsSync(CORZO_FILE)) {
      const content = fs.readFileSync(CORZO_FILE, 'utf8');
      const parsed = JSON.parse(content);
      if (Array.isArray(parsed)) {
        return parsed.filter((r) => r && r.nombre === 'CORZO');
      }
    }
  } catch (err) {
    console.error('Error reading CORZO_FILE:', err);
  }
  return [];
}

function saveCorzoRecords(records: any[]): boolean {
  try {
    const safeRecords = records.filter((r) => r && r.nombre === 'CORZO');
    fs.writeFileSync(CORZO_FILE, JSON.stringify(safeRecords, null, 2), 'utf8');
    return true;
  } catch (err) {
    console.error('Error writing CORZO_FILE:', err);
    return false;
  }
}

// --- Server-Side Admin Authentication (scrypt + HMAC Bearer tokens) ---
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const revokedJtis = new Set<string>();
const loginFailures = new Map<string, { count: number; resetAt: number }>();

interface StoredAdminAuth {
  salt: string;
  hash: string;
  createdAt: string;
}

function getStoredAdminAuth(): StoredAdminAuth | null {
  try {
    if (fs.existsSync(ADMIN_AUTH_FILE)) {
      const raw = fs.readFileSync(ADMIN_AUTH_FILE, 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed.salt === 'string' && typeof parsed.hash === 'string') {
        return parsed;
      }
    }
  } catch {
    // ignore corrupt/unreadable auth file
  }
  return null;
}

function isAdminConfigured(): boolean {
  const envPass = (process.env.ADMIN_PASSCODE || '').trim();
  if (envPass.length > 0) return true;
  return getStoredAdminAuth() !== null;
}

function constantTimeCompareStrings(a: string, b: string): boolean {
  const digestA = crypto.createHash('sha256').update(a).digest();
  const digestB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(digestA, digestB);
}

function verifyAdminPassword(candidate: string): boolean {
  if (typeof candidate !== 'string' || candidate.length === 0) return false;
  const envPass = (process.env.ADMIN_PASSCODE || '').trim();
  if (envPass.length > 0) {
    return constantTimeCompareStrings(candidate, envPass);
  }
  const stored = getStoredAdminAuth();
  if (!stored) return false;
  try {
    const derived = crypto.scryptSync(candidate, stored.salt, 64);
    const storedBuf = Buffer.from(stored.hash, 'hex');
    if (derived.length !== storedBuf.length) return false;
    return crypto.timingSafeEqual(derived, storedBuf);
  } catch {
    return false;
  }
}

function signAdminToken(): string {
  const payload = {
    role: 'admin',
    jti: crypto.randomBytes(16).toString('hex'),
    exp: Date.now() + 12 * 60 * 60 * 1000, // 12 hours
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encodedPayload)
    .digest('base64url');
  return `${encodedPayload}.${signature}`;
}

function verifyAdminToken(token: string): { valid: boolean; jti?: string } {
  if (!token || typeof token !== 'string') return { valid: false };
  const parts = token.split('.');
  if (parts.length !== 2) return { valid: false };
  const [encodedPayload, providedSig] = parts;
  if (!encodedPayload || !providedSig) return { valid: false };

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encodedPayload)
    .digest('base64url');

  const sigBufA = Buffer.from(providedSig, 'utf8');
  const sigBufB = Buffer.from(expectedSig, 'utf8');
  if (sigBufA.length !== sigBufB.length || !crypto.timingSafeEqual(sigBufA, sigBufB)) {
    return { valid: false };
  }

  try {
    const payload = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8'));
    if (!payload || payload.role !== 'admin' || typeof payload.exp !== 'number' || !payload.jti) {
      return { valid: false };
    }
    if (Date.now() > payload.exp) return { valid: false };
    if (revokedJtis.has(payload.jti)) return { valid: false };
    return { valid: true, jti: String(payload.jti) };
  } catch {
    return { valid: false };
  }
}

function extractBearerToken(req: Request): string {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return '';
  return header.slice(7).trim();
}

function requireAdmin(req: Request, res: Response, next: NextFunction) {
  const token = extractBearerToken(req);
  const check = verifyAdminToken(token);
  if (!check.valid) {
    return res.status(401).json({ error: 'Acceso restringido al administrador.' });
  }
  return next();
}

// Initialize Google GenAI
const apiKey = process.env.GEMINI_API_KEY || '';
let aiClient: GoogleGenAI | null = null;

if (apiKey) {
  aiClient = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

// API Health check
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    status: 'ok',
    hasApiKey: Boolean(apiKey),
    timestamp: new Date().toISOString(),
  });
});

// Admin Auth Endpoints
app.get('/api/admin/status', (req: Request, res: Response) => {
  const token = extractBearerToken(req);
  const tokenCheck = verifyAdminToken(token);
  res.json({
    success: true,
    configured: isAdminConfigured(),
    authenticated: tokenCheck.valid,
  });
});

app.post('/api/admin/setup', (req: Request, res: Response) => {
  if (isAdminConfigured()) {
    return res.status(403).json({
      error: 'La clave de administrador ya está configurada.',
    });
  }

  const { password } = req.body as { password?: string };
  if (typeof password !== 'string' || password.trim().length < 4 || password.length > 128) {
    return res.status(400).json({
      error: 'La clave debe tener al menos 4 caracteres.',
    });
  }

  try {
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = crypto.scryptSync(password, salt, 64).toString('hex');
    const authPayload: StoredAdminAuth = {
      salt,
      hash,
      createdAt: new Date().toISOString(),
    };
    fs.writeFileSync(ADMIN_AUTH_FILE, JSON.stringify(authPayload, null, 2), {
      encoding: 'utf8',
      flag: 'wx',
    });
    const token = signAdminToken();
    return res.json({ success: true, token });
  } catch (err: any) {
    if (err && err.code === 'EEXIST') {
      return res.status(403).json({
        error: 'La clave de administrador ya fue configurada.',
      });
    }
    return res.status(500).json({ error: 'No se pudo guardar la configuración.' });
  }
});

app.post('/api/admin/login', (req: Request, res: Response) => {
  if (!isAdminConfigured()) {
    return res.status(400).json({
      error: 'Primero configure la clave de administrador.',
      needsSetup: true,
    });
  }

  const ipKey = req.ip || 'unknown';
  const now = Date.now();
  const entry = loginFailures.get(ipKey);
  if (entry && entry.resetAt > now && entry.count >= 10) {
    return res.status(429).json({
      error: 'Demasiados intentos fallidos. Espere unos minutos.',
    });
  }

  const { password } = req.body as { password?: string };
  if (!verifyAdminPassword(password || '')) {
    const nextCount = entry && entry.resetAt > now ? entry.count + 1 : 1;
    loginFailures.set(ipKey, { count: nextCount, resetAt: now + 5 * 60 * 1000 });
    return res.status(401).json({ error: 'Clave de administrador incorrecta.' });
  }

  loginFailures.delete(ipKey);
  const token = signAdminToken();
  return res.json({ success: true, token });
});

app.post('/api/admin/logout', (req: Request, res: Response) => {
  const token = extractBearerToken(req);
  const check = verifyAdminToken(token);
  if (check.valid && check.jti) {
    revokedJtis.add(check.jti);
  }
  return res.json({ success: true });
});

// GET /api/records - Retrieve management attendance records (Admin only)
app.get('/api/records', requireAdmin, (_req: Request, res: Response) => {
  const records = getStoredRecords();
  res.json({ success: true, count: records.length, records });
});

// POST /api/records - Persistently save management records to database (Admin only)
app.post('/api/records', requireAdmin, (req: Request, res: Response) => {
  const { records } = req.body;
  if (!Array.isArray(records)) {
    return res.status(400).json({ error: 'records must be an array' });
  }
  const ok = saveStoredRecords(records);
  if (ok) {
    return res.json({
      success: true,
      count: records.filter((r) => r && MANAGEMENT_EMPLOYEES.has(r.nombre)).length,
    });
  } else {
    return res.status(500).json({ error: 'Failed to write records to disk' });
  }
});

// GET /api/corzo-records - Retrieve independent CORZO attendance records (Admin only)
app.get('/api/corzo-records', requireAdmin, (_req: Request, res: Response) => {
  const records = getCorzoRecords();
  res.json({ success: true, count: records.length, records });
});

// POST /api/corzo-records - Persistently save independent CORZO attendance records (Admin only)
app.post('/api/corzo-records', requireAdmin, (req: Request, res: Response) => {
  const { records } = req.body;
  if (!Array.isArray(records)) {
    return res.status(400).json({ error: 'records must be an array' });
  }
  const ok = saveCorzoRecords(records);
  if (ok) {
    return res.json({ success: true, count: records.filter((r) => r && r.nombre === 'CORZO').length });
  } else {
    return res.status(500).json({ error: 'Failed to write corzo records to disk' });
  }
});

// POST /api/oficial/action - Direct, write-only independent ENTRADA / SALIDA registration
// Does NOT read prior status or cross-check across booths.
app.post('/api/oficial/action', (req: Request, res: Response) => {
  const { employee, tipoMovimiento, predio, timestampData } = req.body as {
    employee?: string;
    tipoMovimiento?: string;
    predio?: string;
    timestampData?: {
      semana?: number;
      año?: number;
      dia?: string;
      dateTimeStr?: string;
    };
  };

  if (!employee || !ALLOWED_BOOTH_EMPLOYEES.has(employee)) {
    return res.status(400).json({ error: 'Empleado inválido' });
  }
  if (!tipoMovimiento || !ALLOWED_MOVEMENTS.has(tipoMovimiento)) {
    return res.status(400).json({ error: 'Tipo de movimiento inválido (debe ser ENTRADA o SALIDA)' });
  }
  if (!predio || !ALLOWED_PREDIOS.has(predio)) {
    return res.status(400).json({ error: 'Predio inválido' });
  }

  const semana = Number(timestampData?.semana);
  const año = Number(timestampData?.año);
  const dia = typeof timestampData?.dia === 'string' ? timestampData.dia.trim().toLowerCase() : '';
  const dateTimeStr =
    typeof timestampData?.dateTimeStr === 'string' ? timestampData.dateTimeStr.trim() : '';

  if (
    !Number.isInteger(semana) ||
    semana < 1 ||
    semana > 53 ||
    !Number.isInteger(año) ||
    año < 2020 ||
    año > 2100 ||
    !ALLOWED_SPANISH_DAYS.has(dia) ||
    !/^\d{1,2}\/\d{1,2}\/\d{4} \d{2}:\d{2}(:\d{2})?$/.test(dateTimeStr)
  ) {
    return res.status(400).json({ error: 'Datos de fecha y hora inválidos' });
  }

  const isCorzo = employee === 'CORZO';
  const records = isCorzo ? getCorzoRecords() : getStoredRecords();
  const saveFn = isCorzo ? saveCorzoRecords : saveStoredRecords;

  const newRecord = {
    id: `rec-of-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
    semana,
    año,
    dia,
    predio,
    fechaIngreso: tipoMovimiento === 'ENTRADA' ? dateTimeStr : '',
    fechaSalida: tipoMovimiento === 'SALIDA' ? dateTimeStr : '',
    nombre: employee,
    horas: 0,
    tipoMovimiento,
    observaciones: tipoMovimiento,
  };

  records.push(newRecord);
  const saved = saveFn(records);

  if (!saved) {
    return res.status(500).json({ error: 'No se pudo guardar el registro en la base de datos.' });
  }

  return res.json({
    success: true,
    record: {
      id: newRecord.id,
      nombre: newRecord.nombre,
      tipoMovimiento: newRecord.tipoMovimiento,
      predio: newRecord.predio,
      fechaHora: dateTimeStr,
    },
  });
});

interface ImagePayload {
  data: string; // base64
  mimeType: string;
  filename?: string;
}

interface RawDetection {
  sourceImage?: string;
  driver: 'ENRIQUE GRANT' | 'LUIS E. GRANT' | 'OTRO';
  predio?: 'Predio 1' | 'Predio 2' | 'Predio 3' | string;
  movementType: 'INGRESO' | 'SALIDA' | 'DESCONOCIDO';
  date: string; // YYYY-MM-DD
  time: string; // HH:MM
  rawTextFound?: string;
  confidenceNotes?: string;
}

// Endpoint to process WhatsApp screenshots (Admin only)
app.post('/api/process-images', requireAdmin, async (req: Request, res: Response) => {
  try {
    const { images, defaultYear = '2026', referenceDate = '2026-10-29' } = req.body as {
      images: ImagePayload[];
      defaultYear?: string;
      referenceDate?: string;
    };

    if (!images || !Array.isArray(images) || images.length === 0) {
      return res.status(400).json({ error: 'No se enviaron imágenes para procesar.' });
    }

    if (!aiClient) {
      return res.status(500).json({
        error: 'GEMINI_API_KEY no está configurada en las variables de entorno del servidor.',
      });
    }

    const allDetections: RawDetection[] = [];

    // System instruction tailored for WhatsApp employee attendance screenshots
    const systemInstruction = `Eres un asistente experto en OCR y auditoría de registros de control de asistencia de empleados a partir de capturas de pantalla de WhatsApp, fotos de grupos, bitácoras o reportes.

REGLAS DE IDENTIFICACIÓN:
1. EMPLEADOS:
   - Los empleados son: "ENRIQUE GRANT" y "LUIS E. GRANT".
   - Las fotos en WhatsApp frecuentemente tienen stickers o recortes de texto sobre las fotos de reporte, por ejemplo:
     * "Ingresa Enrique Grant" o "Sale Enrique Grant" -> Empleado: "ENRIQUE GRANT".
     * "Ingresa Luis Grant", "Ingresa Luis G" o "Sale Luis Grant" -> Empleado: "LUIS E. GRANT".
   - Si el sticker o texto sobre la imagen dice el nombre ("Enrique Grant", "Luis E. Grant", "Luis Grant"), usa ese nombre correspondiente.
   - Si no se puede determinar, usa "OTRO".

2. PREDIO / UBICACIÓN:
   - Si el remitente del chat o el texto dice "T. G #1 Millenium", "#1" o "Predio 1" -> asigna predio: "Predio 1".
   - Si el remitente del chat o el texto dice "T. G #2 Millenium", "#2" o "Predio 2" -> asigna predio: "Predio 2".
   - Si el remitente del chat o el texto dice "T. G #3 Millenium", "#3" o "Predio 3" -> asigna predio: "Predio 3".
   - Si no se menciona ningún número, asigna "Predio 3" por defecto o el que se indique.

3. TIPO DE MOVIMIENTO:
   - "INGRESO": si en la foto o sticker dice "Ingresa", "Ingreso", "Entrada", "Entrando", "Llegó", o similar.
   - "SALIDA": si en la foto o sticker dice "Sale", "Salida", "Salió", "Saliendo", "Se fue", o similar.
   - IMPORTANTE: Si la captura de WhatsApp muestra varias burbujas de mensajes (por ejemplo una de ingreso y otra de salida), debes extraer CADA UNA como un evento independiente.

4. FECHA Y HORA:
   - La hora suele aparecer en la esquina inferior derecha de cada burbuja de WhatsApp (por ejemplo "09:35", "10:31", "09:40", "13:15").
   - Convierte siempre la hora al formato de 24 horas HH:MM (ejemplo: "09:35", "10:31", "13:15").
   - Extrae la fecha en formato YYYY-MM-DD. Si no hay fecha explícita en la captura de WhatsApp (lo habitual cuando las burbujas solo muestran la hora), usa EXACTAMENTE la fecha indicada por el usuario: "${referenceDate}". Si la captura contiene una fecha diferente explícita en el encabezado, úsala; si no, usa "${referenceDate}".

5. PRECISIÓN:
   - Extrae exactamente lo que ves en las burbujas y fotos de la captura de WhatsApp.
   - Devuelve la lista en orden cronológico.`;

    for (let i = 0; i < images.length; i++) {
      const img = images[i];
      // Clean base64 prefix if present
      const cleanBase64 = img.data.replace(/^data:[a-zA-Z0-9/+-]+;base64,/, '');

      try {
        const response = await aiClient.models.generateContent({
          model: 'gemini-3.8-flash',
          contents: [
            {
              inlineData: {
                mimeType: img.mimeType || 'image/png',
                data: cleanBase64,
              },
            },
            {
              text: `Analiza esta captura de WhatsApp de control de asistencia. Extrae todos los registros de ingreso y salida de los empleados Enrique Grant y Luis E. Grant. Incluye fecha (YYYY-MM-DD), hora (HH:MM formato 24h), nombre del empleado, predio (Predio 1, Predio 2 o Predio 3), tipo de movimiento y el texto original encontrado.`,
            },
          ],
          config: {
            systemInstruction,
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.ARRAY,
              description: 'Lista de eventos de asistencia detectados en la captura',
              items: {
                type: Type.OBJECT,
                properties: {
                  driver: {
                    type: Type.STRING,
                    description: 'Nombre del empleado: ENRIQUE GRANT, LUIS E. GRANT, o OTRO',
                  },
                  predio: {
                    type: Type.STRING,
                    description: 'Predio asignado: Predio 1, Predio 2, o Predio 3',
                  },
                  movementType: {
                    type: Type.STRING,
                    description: 'Tipo de movimiento: INGRESO o SALIDA',
                  },
                  date: {
                    type: Type.STRING,
                    description: 'Fecha en formato YYYY-MM-DD',
                  },
                  time: {
                    type: Type.STRING,
                    description: 'Hora en formato HH:MM (24 horas)',
                  },
                  rawTextFound: {
                    type: Type.STRING,
                    description: 'Texto exacto del mensaje o sticker/foto de WhatsApp detectado',
                  },
                  confidenceNotes: {
                    type: Type.STRING,
                    description: 'Observación o detalles de detección',
                  },
                },
                required: ['driver', 'movementType', 'date', 'time'],
              },
            },
          },
        });

        const textOutput = (response.text || '[]').trim();
        let parsed: RawDetection[] = [];
        try {
          parsed = JSON.parse(textOutput);
        } catch {
          const jsonMatch = textOutput.match(/\[[\s\S]*\]/);
          if (jsonMatch) {
            parsed = JSON.parse(jsonMatch[0]);
          }
        }

        if (Array.isArray(parsed)) {
          parsed.forEach((item) => {
            allDetections.push({
              ...item,
              sourceImage: img.filename || `Foto ${i + 1}`,
            });
          });
        }
      } catch (err: unknown) {
        console.error(`Error processing image ${img.filename || i}:`, err);
      }
    }

    return res.json({
      success: true,
      detectionsCount: allDetections.length,
      detections: allDetections,
    });
  } catch (error: unknown) {
    const err = error as { message?: string };
    console.error('General error in /api/process-images:', err);
    return res.status(500).json({
      error: err.message || 'Error al procesar las imágenes con IA',
    });
  }
});

// Setup Vite middleware in dev or static files in production
async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.resolve(__dirname, 'dist')));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.resolve(__dirname, 'dist', 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
