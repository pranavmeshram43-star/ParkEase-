import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import { db, logActivity, createNotification } from './server/db.ts';
import {
  hashPassword,
  optionalAuth,
  requireAuth,
  requireRole,
  signToken,
  verifyPassword,
  type AuthedRequest,
  type UserRole,
} from './server/auth.ts';
import {
  getSmartRecommendations,
  hasReliableCoordinates,
  isVehicleCompatible,
  isWithinNagpurBounds,
  resolveTimeWindow,
} from './server/recommendation.ts';
import {
  askParkingCopilot,
  checkCopilotRateLimit,
  CopilotError,
  isGeminiConfigured,
  MAX_HISTORY_TEXT_LENGTH,
  MAX_HISTORY_TURNS,
  MAX_MESSAGE_LENGTH,
  streamParkingCopilot,
  type CopilotChatRequest,
  type CopilotHistoryItem,
  type CopilotSearchContext,
} from './server/copilot.ts';

const PORT = Number(process.env.PORT || 3000);
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const UPLOADS_DIR = path.resolve(process.cwd(), 'data', 'uploads');
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}
const SAFE_UPLOAD_NAME_REGEX = /^owner_[a-f0-9-]+\.(jpg|png|webp)$/;
const ALLOWED_IMAGE_PATHS = new Set([
  '/src/assets/images/real_guwahati_multilevel.jpg',
  '/src/assets/images/real_hyd_ev_charging.jpg',
  '/src/assets/images/real_panchkula_parking.jpg',
  '/src/assets/images/real_tvm_ev_station.jpg',
  '/src/assets/images/real_idukki_ev_park.jpg',
  '/src/assets/images/real_nagpur_airport_metro.jpg',
  '/src/assets/images/real_nagpur_shankarnagar.jpg',
  '/src/assets/images/real_nagpur_vca.jpg',
  '/src/assets/images/real_nagpur_zeromile_metro.jpg',
  '/src/assets/images/real_nh6_toll_plaza.jpg',
  '/src/assets/images/real_amaravathi_parking.jpg',
  '/src/assets/images/real_tcs_nagpur_mihan.jpg',
  '/src/assets/images/real_car_parking_india.jpg',
  '/src/assets/images/real_bengaluru_airport_parking.jpg',
  '/src/assets/images/real_vaishali_metro_parking.jpg',
  '/src/assets/images/real_mumbai_airport_t2.jpg',
]);

function parseAndSaveImageDataUrl(dataUrl: unknown): string {
  if (typeof dataUrl !== 'string') {
    throw new Error('Image payload must be a base64 data URL.');
  }
  const match = dataUrl.match(/^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=]+)$/);
  if (!match) {
    throw new Error('Only JPEG, PNG, or WEBP images are supported.');
  }
  const declaredExt = match[1] === 'jpeg' || match[1] === 'jpg' ? 'jpg' : match[1];
  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.length === 0 || buffer.length > 5 * 1024 * 1024) {
    throw new Error('Image size must be under 5 MB.');
  }

  const isJpeg = buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  const isPng =
    buffer.length >= 4 && buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47;
  const isWebp =
    buffer.length >= 12 &&
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP';

  if (
    (declaredExt === 'jpg' && !isJpeg) ||
    (declaredExt === 'png' && !isPng) ||
    (declaredExt === 'webp' && !isWebp)
  ) {
    throw new Error('Uploaded file contents do not match declared image format.');
  }

  const filename = `owner_${crypto.randomUUID()}.${declaredExt}`;
  const targetPath = path.resolve(UPLOADS_DIR, filename);
  if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
    throw new Error('Invalid upload target path.');
  }
  fs.writeFileSync(targetPath, buffer);
  return `/api/uploads/${filename}`;
}

function deleteLocalUploadIfOwned(imageUrl: string): void {
  if (!imageUrl || !imageUrl.startsWith('/api/uploads/')) return;
  const filename = imageUrl.slice('/api/uploads/'.length);
  if (!SAFE_UPLOAD_NAME_REGEX.test(filename)) return;
  const filePath = path.resolve(UPLOADS_DIR, filename);
  if (!filePath.startsWith(UPLOADS_DIR + path.sep)) return;
  try {
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  } catch {
    // ignore cleanup failure
  }
}

function isValidImageReference(rawImg: string): boolean {
  if (!rawImg) return true;
  if (ALLOWED_IMAGE_PATHS.has(rawImg)) return true;
  if (rawImg.startsWith('/api/uploads/')) {
    const filename = rawImg.slice('/api/uploads/'.length);
    if (!SAFE_UPLOAD_NAME_REGEX.test(filename)) return false;
    const filePath = path.resolve(UPLOADS_DIR, filename);
    return filePath.startsWith(UPLOADS_DIR + path.sep) && fs.existsSync(filePath);
  }
  return false;
}

function cleanString(value: unknown, maxLen = 200): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function safeEqualStrings(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function parseWindow(startRaw: unknown, endRaw: unknown): { startIso: string; endIso: string; hours: number } | null {
  const now = new Date();
  let start: Date;
  let end: Date;

  if (typeof startRaw === 'string' && typeof endRaw === 'string' && startRaw && endRaw) {
    start = new Date(startRaw);
    end = new Date(endRaw);
  } else {
    start = new Date(now.getTime());
    start.setSeconds(0, 0);
    end = new Date(start.getTime() + 2 * 60 * 60 * 1000);
  }

  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return null;
  }
  const diffMs = end.getTime() - start.getTime();
  if (diffMs < 30 * 60 * 1000 || diffMs > 30 * 24 * 60 * 60 * 1000) {
    return null;
  }
  const hours = Number((diffMs / (60 * 60 * 1000)).toFixed(2));
  return { startIso: start.toISOString(), endIso: end.toISOString(), hours };
}

function isSlotBookedInWindow(slotId: string, startIso: string, endIso: string): boolean {
  const conflict = db
    .prepare(
      `SELECT id FROM bookings
       WHERE slot_id = ?
         AND status IN ('pending_payment', 'confirmed', 'active')
         AND start_time < ?
         AND end_time > ?
       LIMIT 1`,
    )
    .get(slotId, endIso, startIso);
  return Boolean(conflict);
}

interface SlotBookingBrief {
  booking_ref: string;
  start_time: string;
  end_time: string;
  status: string;
  vehicle_plate: string;
}

function getSlotWindowStatus(slotId: string, slotStatus: string, startIso: string, endIso: string) {
  const nowIso = new Date().toISOString();
  if (slotStatus !== 'available') {
    return {
      is_booked_in_window: false,
      is_occupied_now: false,
      is_available_in_window: false,
      display_status: slotStatus,
      blocking_booking: null as SlotBookingBrief | null,
      upcoming_booking: null as SlotBookingBrief | null,
    };
  }

  const blocking = db
    .prepare(
      `SELECT booking_ref, start_time, end_time, status, vehicle_plate
       FROM bookings
       WHERE slot_id = ?
         AND status IN ('pending_payment', 'confirmed', 'active')
         AND start_time < ?
         AND end_time > ?
       ORDER BY start_time ASC
       LIMIT 1`,
    )
    .get(slotId, endIso, startIso) as SlotBookingBrief | undefined;

  const occupiedNow = db
    .prepare(
      `SELECT booking_ref, start_time, end_time, status, vehicle_plate
       FROM bookings
       WHERE slot_id = ?
         AND (
           status = 'active'
           OR (status IN ('pending_payment', 'confirmed') AND start_time <= ? AND end_time > ?)
         )
       ORDER BY start_time ASC
       LIMIT 1`,
    )
    .get(slotId, nowIso, nowIso) as SlotBookingBrief | undefined;

  const upcoming = blocking
    ? blocking
    : (db
        .prepare(
          `SELECT booking_ref, start_time, end_time, status, vehicle_plate
           FROM bookings
           WHERE slot_id = ?
             AND status IN ('pending_payment', 'confirmed', 'active')
             AND end_time > ?
           ORDER BY start_time ASC
           LIMIT 1`,
        )
        .get(slotId, nowIso) as SlotBookingBrief | undefined);

  const isBookedInWindow = Boolean(blocking);
  const isOccupiedNow = Boolean(occupiedNow);
  const isAvailableInWindow = !isBookedInWindow;

  let displayStatus: 'available' | 'booked' | 'occupied' = 'available';
  if (isBookedInWindow) {
    if (
      blocking?.status === 'active' ||
      (isOccupiedNow && occupiedNow?.booking_ref === blocking?.booking_ref)
    ) {
      displayStatus = 'occupied';
    } else {
      displayStatus = 'booked';
    }
  }

  return {
    is_booked_in_window: isBookedInWindow,
    is_occupied_now: isOccupiedNow,
    is_available_in_window: isAvailableInWindow,
    display_status: displayStatus,
    blocking_booking: blocking || null,
    upcoming_booking: upcoming || null,
  };
}

function parseImageUrls(row: Record<string, unknown>): string[] {
  let list: string[] = [];
  if (typeof row.image_urls === 'string' && row.image_urls.trim()) {
    try {
      const parsed = JSON.parse(row.image_urls);
      if (Array.isArray(parsed)) {
        list = parsed.filter((u): u is string => typeof u === 'string' && u.trim().length > 0);
      }
    } catch {
      list = [];
    }
  }
  const primary = typeof row.image_url === 'string' ? row.image_url.trim() : '';
  if (list.length === 0 && primary) {
    list = [primary];
  }
  return Array.from(new Set(list)).slice(0, 8);
}

function getSystemSetting(key: string, fallback: string): string {
  const row = db.prepare('SELECT value FROM system_settings WHERE key = ?').get(key) as { value: string } | undefined;
  return row?.value ?? fallback;
}

function getPlatformFeeRate(): number {
  const pct = Number(getSystemSetting('platform_fee_percent', '8'));
  if (Number.isNaN(pct) || pct < 0 || pct > 30) return 0.08;
  return pct / 100;
}

function buildLocationWithStats(row: Record<string, unknown>, startIso: string, endIso: string): Record<string, unknown> {
  const locationId = String(row.id);
  const slots = db
    .prepare('SELECT id, slot_code, floor, slot_type, hourly_rate, status FROM parking_slots WHERE location_id = ?')
    .all(locationId) as Array<{
    id: string;
    slot_code: string;
    floor: string;
    slot_type: string;
    hourly_rate: number;
    status: string;
  }>;

  let availableCount = 0;
  let evCount = 0;
  let coveredCount = 0;
  let totalCoveredSlots = 0;
  let bookedCount = 0;
  for (const s of slots) {
    if (s.slot_type === 'covered') totalCoveredSlots += 1;
    const booked = isSlotBookedInWindow(s.id, startIso, endIso);
    if (booked) bookedCount += 1;
    const busy = s.status !== 'available' || booked;
    if (!busy) {
      availableCount += 1;
      if (s.slot_type === 'ev') evCount += 1;
      if (s.slot_type === 'covered') coveredCount += 1;
    }
  }

  let amenities: string[] = [];
  try {
    amenities = JSON.parse(String(row.amenities || '[]'));
  } catch {
    amenities = [];
  }

  const imageUrls = parseImageUrls(row);
  const hasCoveredAmenity = amenities.some(
    (a) => a.toLowerCase().includes('covered') || a.toLowerCase().includes('shade') || a.toLowerCase().includes('canopy'),
  );

  return {
    ...row,
    image_url: imageUrls[0] || '',
    image_urls: imageUrls,
    amenities,
    vehicle_types: typeof row.vehicle_types === 'string' && row.vehicle_types ? row.vehicle_types : '2W & 4W',
    is_active: Boolean(row.is_active),
    is_demo: row.owner_id === 'usr_partner_metro',
    total_slots: slots.length,
    available_slots: availableCount,
    booked_slots: bookedCount,
    available_ev_slots: evCount,
    available_covered_slots: coveredCount,
    total_covered_slots: totalCoveredSlots,
    has_ev: evCount > 0,
    has_covered: coveredCount > 0 || hasCoveredAmenity,
  };
}

const app = express();
app.disable('x-powered-by');
app.use((req: Request, res: Response, next: NextFunction) => {
  const limit = req.path.startsWith('/api/owner/photos') || req.path.endsWith('/photo') ? '8mb' : '1mb';
  express.json({ limit })(req, res, next);
});

app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

app.get('/api/uploads/:filename', (req: Request, res: Response) => {
  const filename = cleanString(req.params.filename, 120);
  if (!SAFE_UPLOAD_NAME_REGEX.test(filename)) {
    res.status(404).json({ error: 'Image not found.' });
    return;
  }
  const filePath = path.resolve(UPLOADS_DIR, filename);
  if (!filePath.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(filePath)) {
    res.status(404).json({ error: 'Image not found.' });
    return;
  }
  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.sendFile(filePath);
});

// ==================== HEALTH ====================
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ status: 'ok', service: 'parkease-api', timestamp: new Date().toISOString() });
});

// ==================== AUTHENTICATION ====================
app.get('/api/auth/admin-status', (_req: Request, res: Response) => {
  const envPasscode = cleanString(process.env.ADMIN_PASSCODE, 128);
  const claimedRow = db.prepare('SELECT value FROM system_settings WHERE key = ?').get('admin_claimed_email') as
    | { value: string }
    | undefined;
  res.json({
    hasEnvPasscode: envPasscode.length > 0,
    hasClaimedAdmin: Boolean(claimedRow?.value),
    claimedEmailHint: null,
  });
});

app.post('/api/auth/admin-claim', (req: Request, res: Response) => {
  const envPasscode = cleanString(process.env.ADMIN_PASSCODE, 128);
  if (envPasscode.length > 0) {
    res.status(403).json({ error: 'Administrator passcode is configured via server environment.' });
    return;
  }

  const name = cleanString(req.body?.name, 80);
  const email = cleanString(req.body?.email, 120).toLowerCase();
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (name.length < 2) {
    res.status(400).json({ error: 'Administrator name must be at least 2 characters.' });
    return;
  }
  if (!EMAIL_REGEX.test(email)) {
    res.status(400).json({ error: 'Enter a valid administrator email address.' });
    return;
  }
  if (password.length < 8 || password.length > 128) {
    res.status(400).json({ error: 'Password must be between 8 and 128 characters.' });
    return;
  }

  try {
    db.exec('BEGIN IMMEDIATE');
    const existingClaim = db.prepare('SELECT value FROM system_settings WHERE key = ?').get('admin_claimed_email');
    const existingAdmin = db.prepare("SELECT id FROM users WHERE role = 'admin' LIMIT 1").get();
    if (existingClaim || existingAdmin) {
      db.exec('ROLLBACK');
      res.status(409).json({ error: 'Administrator account has already been claimed.' });
      return;
    }

    const emailInUse = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
    if (emailInUse) {
      db.exec('ROLLBACK');
      res.status(409).json({ error: 'This email is already registered.' });
      return;
    }

    const id = `usr_admin_${crypto.randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();
    const passHash = hashPassword(password);

    db.prepare(
      `INSERT INTO users (id, name, email, password_hash, role, phone, vehicle_plate, vehicle_model, status, created_at)
       VALUES (?, ?, ?, ?, 'admin', '', '', '', 'active', ?)`,
    ).run(id, name, email, passHash, now);

    db.prepare('INSERT INTO system_settings (key, value) VALUES (?, ?)').run('admin_claimed_email', email);
    logActivity({ id, name, role: 'admin' }, 'ADMIN_CLAIMED', 'user', id, `Primary administrator account claimed (${email}).`);
    db.exec('COMMIT');

    const token = signToken(id, 'admin');
    const user = db
      .prepare('SELECT id, name, email, role, phone, vehicle_plate, vehicle_model, status, created_at FROM users WHERE id = ?')
      .get(id);
    res.status(201).json({ token, user });
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // ignore rollback error
    }
    console.error('Admin claim failed:', err);
    res.status(500).json({ error: 'Failed to claim administrator account.' });
  }
});

app.post('/api/auth/admin-login', (req: Request, res: Response) => {
  const email = cleanString(req.body?.email, 120).toLowerCase();
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const envPasscode = cleanString(process.env.ADMIN_PASSCODE, 128);

  if (!EMAIL_REGEX.test(email) || !password) {
    res.status(400).json({ error: 'Email and passcode/password are required.' });
    return;
  }

  if (envPasscode.length > 0) {
    if (!safeEqualStrings(password, envPasscode)) {
      res.status(401).json({ error: 'Invalid administrator passcode.' });
      return;
    }
    let adminUser = db
      .prepare('SELECT id, name, email, role, phone, vehicle_plate, vehicle_model, status, created_at FROM users WHERE email = ?')
      .get(email) as { id: string; name: string; role: UserRole; status: string } | undefined;

    if (!adminUser) {
      const id = `usr_admin_${crypto.randomUUID().slice(0, 8)}`;
      const now = new Date().toISOString();
      db.prepare(
        `INSERT INTO users (id, name, email, password_hash, role, phone, vehicle_plate, vehicle_model, status, created_at)
         VALUES (?, ?, ?, 'ENV_MANAGED', 'admin', '', '', '', 'active', ?)`,
      ).run(id, 'System Administrator', email, now);
      adminUser = db
        .prepare('SELECT id, name, email, role, phone, vehicle_plate, vehicle_model, status, created_at FROM users WHERE id = ?')
        .get(id) as { id: string; name: string; role: UserRole; status: string };
    } else if (adminUser.role !== 'admin') {
      res.status(403).json({ error: 'This email belongs to a non-administrator account.' });
      return;
    } else if (adminUser.status !== 'active') {
      res.status(403).json({ error: 'Administrator account is suspended.' });
      return;
    }

    logActivity(
      { id: adminUser.id, name: adminUser.name || 'System Administrator', role: 'admin' },
      'ADMIN_LOGIN',
      'user',
      adminUser.id,
      `Administrator signed in via portal (${email}).`,
    );

    const token = signToken(adminUser.id, 'admin');
    res.json({ token, user: adminUser });
    return;
  }

  const row = db
    .prepare('SELECT * FROM users WHERE email = ? AND role = ?')
    .get(email, 'admin') as Record<string, unknown> | undefined;
  if (!row || !verifyPassword(password, String(row.password_hash || ''))) {
    res.status(401).json({ error: 'Invalid administrator credentials.' });
    return;
  }
  if (row.status !== 'active') {
    res.status(403).json({ error: 'Administrator account is suspended.' });
    return;
  }

  logActivity(
    { id: String(row.id), name: String(row.name || 'Administrator'), role: 'admin' },
    'ADMIN_LOGIN',
    'user',
    String(row.id),
    `Administrator signed in via portal (${email}).`,
  );

  const token = signToken(String(row.id), 'admin');
  const { password_hash: _removed, ...safeUser } = row;
  res.json({ token, user: safeUser });
});

app.post('/api/auth/register', (req: Request, res: Response) => {
  const name = cleanString(req.body?.name, 80);
  const email = cleanString(req.body?.email, 120).toLowerCase();
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const roleRaw = cleanString(req.body?.role, 20);
  const phone = cleanString(req.body?.phone, 30);
  const vehiclePlate = cleanString(req.body?.vehiclePlate, 20).toUpperCase();
  const vehicleModel = cleanString(req.body?.vehicleModel, 60);

  if (name.length < 2) {
    res.status(400).json({ error: 'Full name must be at least 2 characters.' });
    return;
  }
  if (!EMAIL_REGEX.test(email)) {
    res.status(400).json({ error: 'Please enter a valid email address.' });
    return;
  }
  if (password.length < 6 || password.length > 128) {
    res.status(400).json({ error: 'Password must be between 6 and 128 characters.' });
    return;
  }
  // Explicitly disallow self-registration as admin
  if (roleRaw !== 'customer' && roleRaw !== 'owner') {
    res.status(400).json({ error: 'Account role must be customer or owner.' });
    return;
  }

  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (existing) {
    res.status(409).json({ error: 'An account with this email already exists.' });
    return;
  }

  const id = `usr_${crypto.randomUUID().slice(0, 12)}`;
  const now = new Date().toISOString();
  const passwordHash = hashPassword(password);

  try {
    db.prepare(
      `INSERT INTO users (id, name, email, password_hash, role, phone, vehicle_plate, vehicle_model, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', ?)`,
    ).run(id, name, email, passwordHash, roleRaw, phone, vehiclePlate, vehicleModel, now);
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg.includes('UNIQUE constraint failed')) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }
    throw err;
  }

  logActivity({ id, name, role: roleRaw }, 'USER_REGISTERED', 'user', id, `Registered new ${roleRaw} account (${email}).`);

  const token = signToken(id, roleRaw);
  const user = db
    .prepare('SELECT id, name, email, role, phone, vehicle_plate, vehicle_model, status, created_at FROM users WHERE id = ?')
    .get(id);
  res.status(201).json({ token, user });
});

app.post('/api/auth/login', (req: Request, res: Response) => {
  const email = cleanString(req.body?.email, 120).toLowerCase();
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!EMAIL_REGEX.test(email) || !password) {
    res.status(400).json({ error: 'Email and password are required.' });
    return;
  }

  const row = db.prepare('SELECT * FROM users WHERE email = ?').get(email) as Record<string, unknown> | undefined;
  if (!row || !verifyPassword(password, String(row.password_hash || ''))) {
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }
  if (row.status !== 'active') {
    res.status(403).json({ error: 'Your account has been suspended. Contact support.' });
    return;
  }

  const role = row.role as UserRole;
  const token = signToken(String(row.id), role);
  const { password_hash: _removed, ...safeUser } = row;
  res.json({ token, user: safeUser });
});

app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res: Response) => {
  res.json({ user: req.user });
});

app.patch('/api/auth/profile', requireAuth, (req: AuthedRequest, res: Response) => {
  const user = req.user!;
  const name = cleanString(req.body?.name, 80);
  const phone = cleanString(req.body?.phone, 30);
  const vehiclePlate = cleanString(req.body?.vehicle_plate, 20).toUpperCase();
  const vehicleModel = cleanString(req.body?.vehicle_model, 60);

  if (name.length < 2) {
    res.status(400).json({ error: 'Name must be at least 2 characters.' });
    return;
  }

  db.prepare(
    `UPDATE users SET name = ?, phone = ?, vehicle_plate = ?, vehicle_model = ? WHERE id = ?`,
  ).run(name, phone, vehiclePlate, vehicleModel, user.id);

  const updated = db
    .prepare('SELECT id, name, email, role, phone, vehicle_plate, vehicle_model, status, created_at FROM users WHERE id = ?')
    .get(user.id);
  res.json({ user: updated });
});

// ==================== OPENSTREETMAP GEOCODER PROXY (NAGPUR ONLY) ====================
app.get('/api/geocode', async (req: Request, res: Response) => {
  const rawQ = cleanString(req.query.q, 140);
  if (rawQ.length < 2) {
    res.status(400).json({ error: 'Search query must be at least 2 characters.' });
    return;
  }

  const q = rawQ.toLowerCase().includes('nagpur') ? rawQ : `${rawQ}, Nagpur, Maharashtra, India`;

  try {
    const url = new URL('https://nominatim.openstreetmap.org/search');
    url.searchParams.set('format', 'json');
    url.searchParams.set('limit', '5');
    url.searchParams.set('viewbox', '78.90,21.30,79.28,20.95');
    url.searchParams.set('bounded', '1');
    url.searchParams.set('q', q);

    const response = await fetch(url.toString(), {
      headers: {
        'User-Agent': 'ParkEase-Smart-Parking/1.0',
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(5000),
    });

    if (!response.ok) {
      res.status(502).json({ error: 'Geocoding service temporarily unavailable.' });
      return;
    }
    const results = (await response.json()) as Array<{
      display_name: string;
      lat: string;
      lon: string;
    }>;
    res.json({
      results: results
        .map((r) => ({
          displayName: r.display_name,
          lat: Number(r.lat),
          lng: Number(r.lon),
        }))
        .filter((r) => r.lat >= 20.95 && r.lat <= 21.3 && r.lng >= 78.9 && r.lng <= 79.28),
    });
  } catch {
    res.json({ results: [] });
  }
});

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return Number((R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))).toFixed(1));
}

// ==================== PUBLIC / CUSTOMER LOCATIONS (NAGPUR ONLY) ====================
app.get('/api/locations', optionalAuth, (req: AuthedRequest, res: Response) => {
  const q = cleanString(req.query.q, 100).toLowerCase();
  const city = cleanString(req.query.city, 60).toLowerCase();
  const slotType = cleanString(req.query.slotType, 30).toLowerCase();
  const vehicleTypeRaw = cleanString(req.query.vehicleType, 20).toLowerCase() || 'all';
  const vehicleType = (['all', '2w', '4w'].includes(vehicleTypeRaw) ? vehicleTypeRaw : 'all') as 'all' | '2w' | '4w';
  const maxPriceRaw = cleanString(req.query.maxPrice ?? req.query.maxBudget, 20);
  const maxPrice = maxPriceRaw ? Number(maxPriceRaw) : NaN;
  const evRequired = req.query.evRequired === '1' || req.query.evRequired === 'true';
  const coveredRequired = req.query.coveredRequired === '1' || req.query.coveredRequired === 'true';
  const nearLat = req.query.nearLat !== undefined ? Number(req.query.nearLat) : NaN;
  const nearLng = req.query.nearLng !== undefined ? Number(req.query.nearLng) : NaN;
  const hasCoords =
    !Number.isNaN(nearLat) &&
    !Number.isNaN(nearLng) &&
    nearLat >= -90 &&
    nearLat <= 90 &&
    nearLng >= -180 &&
    nearLng <= 180;
  const window = parseWindow(req.query.startTime, req.query.endTime);

  const startIso = window ? window.startIso : new Date().toISOString();
  const endIso = window ? window.endIso : new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();

  const savedSet = new Set<string>();
  if (req.user) {
    const savedRows = db.prepare('SELECT location_id FROM saved_locations WHERE user_id = ?').all(req.user.id) as Array<{
      location_id: string;
    }>;
    for (const s of savedRows) {
      savedSet.add(s.location_id);
    }
  }

  const rows = db
    .prepare(
      `SELECT l.*, u.name AS owner_name
       FROM parking_locations l
       JOIN users u ON l.owner_id = u.id
       WHERE l.is_active = 1
         AND l.approval_status = 'approved'
         AND LOWER(l.city) LIKE '%nagpur%'
       ORDER BY l.created_at DESC`,
    )
    .all() as Array<Record<string, unknown>>;

  let enriched = rows
    .filter((r) => isWithinNagpurBounds(r.city, r.latitude, r.longitude))
    .map((r) => {
      const loc = buildLocationWithStats(r, startIso, endIso);
      loc.is_saved = savedSet.has(String(loc.id));
      if (hasCoords) {
        loc.distance_km = haversineKm(nearLat, nearLng, Number(loc.latitude), Number(loc.longitude));
      }
      return loc;
    });

  if (city && city !== 'nagpur' && city !== 'all') {
    enriched = enriched.filter((loc) => `${loc.name} ${loc.address} ${loc.city}`.toLowerCase().includes(city));
  }
  if (!Number.isNaN(maxPrice) && maxPrice > 0) {
    enriched = enriched.filter((loc) => Number(loc.price_per_hour) <= maxPrice);
  }
  if (vehicleType !== 'all') {
    enriched = enriched.filter((loc) => isVehicleCompatible(String(loc.vehicle_types || '2W & 4W'), vehicleType));
  }
  if (evRequired) {
    enriched = enriched.filter((loc) => Number(loc.available_ev_slots || 0) > 0);
  }
  if (coveredRequired) {
    enriched = enriched.filter(
      (loc) =>
        Number(loc.available_covered_slots || 0) > 0 ||
        (Number(loc.total_covered_slots || 0) === 0 && Boolean(loc.has_covered) && Number(loc.available_slots || 0) > 0),
    );
  }
  if (slotType && slotType !== 'all') {
    const candidateSlots = db
      .prepare("SELECT id, location_id FROM parking_slots WHERE slot_type = ? AND status = 'available'")
      .all(slotType) as Array<{ id: string; location_id: string }>;
    const matchingLocationIds = new Set<string>();
    for (const cs of candidateSlots) {
      if (!isSlotBookedInWindow(cs.id, startIso, endIso)) {
        matchingLocationIds.add(cs.location_id);
      }
    }
    enriched = enriched.filter((loc) => matchingLocationIds.has(String(loc.id)));
  }

  let fallbackNearby = false;
  if (q) {
    const tokens = q.split(/[\s,]+/).filter(Boolean);
    const textMatched = enriched.filter((loc) => {
      const haystack = `${loc.name} ${loc.address} ${loc.city} ${loc.description}`.toLowerCase();
      return tokens.every((tok) => haystack.includes(tok));
    });

    if (textMatched.length > 0) {
      enriched = textMatched;
    } else if (hasCoords) {
      fallbackNearby = true;
    } else {
      enriched = [];
    }
  }

  if (hasCoords) {
    enriched.sort((a, b) => Number(a.distance_km ?? 99999) - Number(b.distance_km ?? 99999));
  }

  res.json({ locations: enriched, fallbackNearby, window: { startTime: startIso, endTime: endIso } });
});

// ==================== SMART PARKING RECOMMENDATION ENGINE ====================
app.get('/api/recommendations', optionalAuth, (req: AuthedRequest, res: Response) => {
  const q = cleanString(req.query.q, 100);
  const zone = cleanString(req.query.city ?? req.query.zone, 60) || 'all';
  const rawVehicle = (cleanString(req.query.vehicleType, 20) || 'all').toLowerCase();
  if (!['all', '2w', '4w'].includes(rawVehicle)) {
    res.status(400).json({ error: 'Vehicle type must be all, 2w, or 4w.' });
    return;
  }

  const maxBudgetRaw = cleanString(req.query.maxBudget ?? req.query.maxPrice, 20);
  let maxBudget: number | undefined;
  if (maxBudgetRaw !== '') {
    const parsedBudget = Number(maxBudgetRaw);
    if (!Number.isFinite(parsedBudget) || parsedBudget <= 0 || parsedBudget > 50000) {
      res.status(400).json({ error: 'Maximum budget must be a positive hourly rate up to ₹50,000.' });
      return;
    }
    maxBudget = parsedBudget;
  }

  const evRaw = cleanString(req.query.evRequired, 10).toLowerCase();
  const coveredRaw = cleanString(req.query.coveredRequired, 10).toLowerCase();
  const slotType = cleanString(req.query.slotType, 30).toLowerCase();
  const evRequired = evRaw === '1' || evRaw === 'true' || slotType === 'ev';
  const coveredRequired = coveredRaw === '1' || coveredRaw === 'true' || slotType === 'covered';

  const hasLatParam = req.query.nearLat !== undefined && String(req.query.nearLat).trim() !== '';
  const hasLngParam = req.query.nearLng !== undefined && String(req.query.nearLng).trim() !== '';
  let nearLat: number | undefined;
  let nearLng: number | undefined;
  if (hasLatParam || hasLngParam) {
    if (!hasLatParam || !hasLngParam || !hasReliableCoordinates(req.query.nearLat, req.query.nearLng)) {
      res.status(400).json({ error: 'Both nearLat and nearLng must be valid geographic coordinates.' });
      return;
    }
    nearLat = Number(req.query.nearLat);
    nearLng = Number(req.query.nearLng);
  }

  const windowRes = resolveTimeWindow({
    date: req.query.date,
    startTime: req.query.startTime,
    endTime: req.query.endTime,
  });
  if (windowRes.error) {
    res.status(400).json({ error: windowRes.error });
    return;
  }

  const limitRaw = cleanString(req.query.limit, 10);
  let limit = 6;
  if (limitRaw !== '') {
    const parsedLimit = Number(limitRaw);
    if (!Number.isInteger(parsedLimit) || parsedLimit < 1 || parsedLimit > 100) {
      res.status(400).json({ error: 'Limit must be an integer between 1 and 100.' });
      return;
    }
    limit = parsedLimit;
  }

  const savedSet = new Set<string>();
  if (req.user) {
    const savedRows = db.prepare('SELECT location_id FROM saved_locations WHERE user_id = ?').all(req.user.id) as Array<{
      location_id: string;
    }>;
    for (const s of savedRows) {
      savedSet.add(s.location_id);
    }
  }

  const result = getSmartRecommendations({
    query: q,
    zone,
    vehicleType: rawVehicle as 'all' | '2w' | '4w',
    maxBudget,
    startIso: windowRes.startIso,
    endIso: windowRes.endIso,
    evRequired,
    coveredRequired,
    nearLat,
    nearLng,
    savedIds: savedSet,
    limit,
  });

  res.json(result);
});

// ==================== GEMINI AI PARKING COPILOT ====================
app.get('/api/copilot/status', requireAuth, (_req: AuthedRequest, res: Response) => {
  res.json({
    configured: isGeminiConfigured(),
    city: 'Nagpur, Maharashtra',
    maxMessageLength: MAX_MESSAGE_LENGTH,
  });
});

function validateAndParseCopilotRequest(req: AuthedRequest, res: Response): CopilotChatRequest | null {
  const user = req.user!;
  if (!['customer', 'owner', 'admin'].includes(user.role)) {
    res.status(403).json({ error: 'Access denied for this account role.' });
    return null;
  }

  const rate = checkCopilotRateLimit(user.id, req.ip);
  if (!rate.allowed) {
    res.setHeader('Retry-After', String(rate.retryAfterSec));
    res.status(429).json({
      error: `Too many Copilot requests. Please wait ${rate.retryAfterSec} seconds before asking again.`,
      code: 'RATE_LIMITED',
    });
    return null;
  }

  const rawMessage = req.body?.message;
  if (typeof rawMessage !== 'string') {
    res.status(400).json({ error: 'Message must be a non-empty text string.' });
    return null;
  }
  const message = rawMessage.trim();
  if (message.length < 2) {
    res.status(400).json({ error: 'Please enter a parking question of at least 2 characters.' });
    return null;
  }
  if (message.length > MAX_MESSAGE_LENGTH) {
    res.status(400).json({
      error: `Message is too long. Please keep questions under ${MAX_MESSAGE_LENGTH} characters.`,
    });
    return null;
  }

  const history: CopilotHistoryItem[] = [];
  if (req.body?.history !== undefined) {
    if (!Array.isArray(req.body.history)) {
      res.status(400).json({ error: 'Conversation history must be an array.' });
      return null;
    }
    for (const item of req.body.history.slice(-MAX_HISTORY_TURNS)) {
      if (
        !item ||
        typeof item !== 'object' ||
        (item.role !== 'user' && item.role !== 'model') ||
        typeof item.text !== 'string'
      ) {
        res.status(400).json({ error: 'Invalid conversation history entry.' });
        return null;
      }
      const trimmedText = item.text.trim().slice(0, MAX_HISTORY_TEXT_LENGTH);
      if (trimmedText) {
        history.push({ role: item.role, text: trimmedText });
      }
    }
  }

  let context: CopilotSearchContext | undefined;
  if (req.body?.context !== undefined) {
    if (!req.body.context || typeof req.body.context !== 'object' || Array.isArray(req.body.context)) {
      res.status(400).json({ error: 'Context must be an object.' });
      return null;
    }
    const rawCtx = req.body.context as Record<string, unknown>;
    const nextCtx: CopilotSearchContext = {};

    if (rawCtx.vehicleType !== undefined) {
      const vt = String(rawCtx.vehicleType).toLowerCase();
      if (!['all', '2w', '4w'].includes(vt)) {
        res.status(400).json({ error: 'Invalid vehicleType in context.' });
        return null;
      }
      nextCtx.vehicleType = vt as 'all' | '2w' | '4w';
    }

    if (rawCtx.maxBudget !== undefined && rawCtx.maxBudget !== null && String(rawCtx.maxBudget).trim() !== '') {
      const budget = Number(rawCtx.maxBudget);
      if (!Number.isFinite(budget) || budget <= 0 || budget > 50000) {
        res.status(400).json({ error: 'Maximum budget must be a positive hourly rate up to ₹50,000.' });
        return null;
      }
      nextCtx.maxBudget = budget;
    }

    if (rawCtx.evRequired !== undefined) nextCtx.evRequired = Boolean(rawCtx.evRequired);
    if (rawCtx.coveredRequired !== undefined) nextCtx.coveredRequired = Boolean(rawCtx.coveredRequired);
    if (typeof rawCtx.date === 'string' && rawCtx.date.trim()) nextCtx.date = rawCtx.date.trim().slice(0, 20);
    if (typeof rawCtx.startTime === 'string' && rawCtx.startTime.trim()) nextCtx.startTime = rawCtx.startTime.trim().slice(0, 40);
    if (typeof rawCtx.endTime === 'string' && rawCtx.endTime.trim()) nextCtx.endTime = rawCtx.endTime.trim().slice(0, 40);

    context = nextCtx;
  }

  return {
    role: user.role,
    message,
    history,
    context,
  };
}

app.post('/api/copilot/chat', requireAuth, async (req: AuthedRequest, res: Response) => {
  const payload = validateAndParseCopilotRequest(req, res);
  if (!payload) return;

  const clientAbort = new AbortController();
  res.on('close', () => {
    if (!res.writableEnded) clientAbort.abort();
  });

  try {
    const result = await askParkingCopilot(payload, clientAbort.signal);
    if (!res.writableEnded) {
      res.json(result);
    }
  } catch (err) {
    if (res.writableEnded) return;
    if (err instanceof CopilotError) {
      res.status(err.status).json({ error: err.message, code: err.code });
      return;
    }
    console.error('Unexpected Copilot error:', err);
    res.status(502).json({
      error: 'Gemini AI Copilot encountered an unexpected error. Please try again.',
      code: 'AI_UNEXPECTED_ERROR',
    });
  }
});

app.post('/api/copilot/chat/stream', requireAuth, async (req: AuthedRequest, res: Response) => {
  const payload = validateAndParseCopilotRequest(req, res);
  if (!payload) return;

  const clientAbort = new AbortController();
  res.on('close', () => {
    if (!res.writableEnded) clientAbort.abort();
  });

  res.status(200);
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();

  const writeEvent = (event: string, data: unknown) => {
    if (res.writableEnded || clientAbort.signal.aborted) return;
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  try {
    const result = await streamParkingCopilot(
      payload,
      {
        onChunk: (delta) => {
          writeEvent('chunk', { delta });
        },
      },
      clientAbort.signal,
    );
    writeEvent('done', result);
    if (!res.writableEnded) res.end();
  } catch (err) {
    if (clientAbort.signal.aborted || res.writableEnded) return;
    const payloadErr =
      err instanceof CopilotError
        ? { error: err.message, code: err.code, status: err.status }
        : {
            error: 'Gemini AI Copilot encountered an unexpected error. Please try again.',
            code: 'AI_UNEXPECTED_ERROR',
            status: 502,
          };
    writeEvent('error', payloadErr);
    if (!res.writableEnded) res.end();
  }
});

app.get('/api/locations/:id', optionalAuth, (req: AuthedRequest, res: Response) => {
  const id = cleanString(req.params.id, 80);
  const window = parseWindow(req.query.startTime, req.query.endTime);
  const startIso = window ? window.startIso : new Date().toISOString();
  const endIso = window ? window.endIso : new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();

  const row = db
    .prepare(
      `SELECT l.*, u.name AS owner_name, u.email AS owner_email
       FROM parking_locations l
       JOIN users u ON l.owner_id = u.id
       WHERE l.id = ?`,
    )
    .get(id) as Record<string, unknown> | undefined;

  if (!row) {
    res.status(404).json({ error: 'Parking location not found.' });
    return;
  }

  const isPublic = Number(row.is_active) === 1 && row.approval_status === 'approved';
  const canInspectPrivate = Boolean(req.user && (req.user.role === 'admin' || req.user.id === row.owner_id));
  if (!isPublic && !canInspectPrivate) {
    res.status(404).json({ error: 'Parking location not found.' });
    return;
  }

  const slotsRaw = db
    .prepare('SELECT * FROM parking_slots WHERE location_id = ? ORDER BY floor ASC, slot_code ASC')
    .all(id) as Array<Record<string, unknown>>;

  const slots = slotsRaw.map((slot) => {
    const winStatus = getSlotWindowStatus(String(slot.id), String(slot.status), startIso, endIso);
    return {
      ...slot,
      ...winStatus,
      blocking_booking: canInspectPrivate ? winStatus.blocking_booking : null,
      upcoming_booking: canInspectPrivate ? winStatus.upcoming_booking : null,
    };
  });

  const location = buildLocationWithStats(row, startIso, endIso);
  if (!canInspectPrivate) {
    delete location.owner_email;
  }
  res.json({ location, slots, window: { startTime: startIso, endTime: endIso } });
});

// ==================== BOOKINGS & DOUBLE-BOOKING PREVENTION ====================
app.post('/api/bookings/quote', (req: Request, res: Response) => {
  const slotId = cleanString(req.body?.slotId, 80);
  const window = parseWindow(req.body?.startTime, req.body?.endTime);

  if (!slotId || !window) {
    res.status(400).json({ error: 'Valid slot and time window (30 min to 30 days) are required.' });
    return;
  }

  const slot = db
    .prepare(
      `SELECT s.*, l.is_active, l.approval_status
       FROM parking_slots s
       JOIN parking_locations l ON s.location_id = l.id
       WHERE s.id = ?`,
    )
    .get(slotId) as Record<string, unknown> | undefined;

  if (!slot) {
    res.status(404).json({ error: 'Parking slot not found.' });
    return;
  }

  const available =
    Number(slot.is_active) === 1 &&
    slot.approval_status === 'approved' &&
    slot.status === 'available' &&
    !isSlotBookedInWindow(slotId, window.startIso, window.endIso);

  const hourlyRate = Number(slot.hourly_rate);
  const baseAmount = Number((window.hours * hourlyRate).toFixed(2));
  const serviceFee = Number((baseAmount * getPlatformFeeRate()).toFixed(2));
  const totalAmount = Number((baseAmount + serviceFee).toFixed(2));

  res.json({
    slotId,
    available,
    hours: window.hours,
    hourlyRate,
    baseAmount,
    serviceFee,
    totalAmount,
    startTime: window.startIso,
    endTime: window.endIso,
  });
});

app.post('/api/bookings', requireAuth, (req: AuthedRequest, res: Response) => {
  const user = req.user!;
  const locationId = cleanString(req.body?.locationId, 80);
  const slotId = cleanString(req.body?.slotId, 80);
  const vehiclePlate = cleanString(req.body?.vehiclePlate, 20).toUpperCase();
  const window = parseWindow(req.body?.startTime, req.body?.endTime);

  if (!locationId || !slotId || !window) {
    res.status(400).json({ error: 'Location, slot, and valid time window are required.' });
    return;
  }
  if (vehiclePlate.length < 2) {
    res.status(400).json({ error: 'Please enter a valid vehicle license plate.' });
    return;
  }

  const startMs = new Date(window.startIso).getTime();
  if (startMs < Date.now() - 10 * 60 * 1000) {
    res.status(400).json({ error: 'Booking start time cannot be in the past.' });
    return;
  }

  try {
    db.exec('BEGIN IMMEDIATE');

    const slot = db
      .prepare(
        `SELECT s.*, l.name AS location_name, l.owner_id AS owner_id, l.is_active, l.approval_status
         FROM parking_slots s
         JOIN parking_locations l ON s.location_id = l.id
         WHERE s.id = ? AND s.location_id = ?`,
      )
      .get(slotId, locationId) as Record<string, unknown> | undefined;

    if (!slot) {
      db.exec('ROLLBACK');
      res.status(404).json({ error: 'Selected parking slot does not exist at this location.' });
      return;
    }

    if (Number(slot.is_active) !== 1 || slot.approval_status !== 'approved') {
      db.exec('ROLLBACK');
      res.status(409).json({ error: 'This parking location is currently unavailable for booking.' });
      return;
    }

    if (slot.status !== 'available') {
      db.exec('ROLLBACK');
      res.status(409).json({ error: 'This parking slot is currently under maintenance or disabled.' });
      return;
    }

    // Strict overlap check inside IMMEDIATE transaction prevents concurrent double bookings
    const conflict = db
      .prepare(
        `SELECT booking_ref, start_time, end_time FROM bookings
         WHERE slot_id = ?
           AND status IN ('pending_payment', 'confirmed', 'active')
           AND start_time < ?
           AND end_time > ?
         LIMIT 1`,
      )
      .get(slotId, window.endIso, window.startIso) as { booking_ref: string } | undefined;

    if (conflict) {
      db.exec('ROLLBACK');
      res.status(409).json({
        error: `Slot ${slot.slot_code} is already reserved for part of this time window (Ref ${conflict.booking_ref}). Please choose another slot or time.`,
      });
      return;
    }

    const hourlyRate = Number(slot.hourly_rate);
    const baseAmount = Number((window.hours * hourlyRate).toFixed(2));
    const serviceFee = Number((baseAmount * getPlatformFeeRate()).toFixed(2));
    const totalAmount = Number((baseAmount + serviceFee).toFixed(2));
    const bookingId = `bk_${crypto.randomUUID().slice(0, 12)}`;
    const bookingRef = `PK-${crypto.randomInt(10000, 99999)}`;
    const now = new Date().toISOString();

    db.prepare(
      `INSERT INTO bookings (
        id, booking_ref, customer_id, location_id, slot_id, vehicle_plate,
        start_time, end_time, hours, base_amount, service_fee, total_amount,
        status, payment_status, payment_method, transaction_id, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending_payment', 'pending', 'card', '', ?, ?)`,
    ).run(
      bookingId,
      bookingRef,
      user.id,
      locationId,
      slotId,
      vehiclePlate,
      window.startIso,
      window.endIso,
      window.hours,
      baseAmount,
      serviceFee,
      totalAmount,
      now,
      now,
    );

    logActivity(
      user,
      'BOOKING_CREATED',
      'booking',
      bookingId,
      `Created reservation ${bookingRef} at ${slot.location_name} (${slot.slot_code}) for ₹${totalAmount.toFixed(2)}.`,
    );

    createNotification(
      String(slot.owner_id),
      'New Slot Reservation',
      `${user.name} reserved Bay ${slot.slot_code} at ${slot.location_name} (${vehiclePlate}) · Ref ${bookingRef} · ₹${baseAmount.toFixed(2)}`,
      'booking_created',
      bookingId,
    );

    createNotification(
      user.id,
      'Reservation Created',
      `Bay ${slot.slot_code} at ${slot.location_name} is reserved (${bookingRef}). Complete payment to confirm entry pass.`,
      'booking_created',
      bookingId,
    );

    db.exec('COMMIT');

    const booking = db
      .prepare(
        `SELECT b.*, l.name AS location_name, l.address AS location_address, l.city AS location_city,
                s.slot_code, s.floor, s.slot_type
         FROM bookings b
         JOIN parking_locations l ON b.location_id = l.id
         JOIN parking_slots s ON b.slot_id = s.id
         WHERE b.id = ?`,
      )
      .get(bookingId);

    res.status(201).json({ booking });
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // ignore
    }
    console.error('Booking creation error:', err);
    res.status(500).json({ error: 'Unable to create booking. Please try again.' });
  }
});

app.get('/api/bookings', requireAuth, (req: AuthedRequest, res: Response) => {
  const user = req.user!;
  const scope = cleanString(req.query.scope, 20);

  let rows: Array<Record<string, unknown>> = [];
  if (user.role === 'admin' && scope === 'all') {
    rows = db
      .prepare(
        `SELECT b.*, l.name AS location_name, l.address AS location_address, l.city AS location_city,
                s.slot_code, s.floor, s.slot_type, u.name AS customer_name, u.email AS customer_email
         FROM bookings b
         JOIN parking_locations l ON b.location_id = l.id
         JOIN parking_slots s ON b.slot_id = s.id
         JOIN users u ON b.customer_id = u.id
         ORDER BY b.created_at DESC`,
      )
      .all() as Array<Record<string, unknown>>;
  } else if (user.role === 'owner' && scope === 'owner') {
    rows = db
      .prepare(
        `SELECT b.*, l.name AS location_name, l.address AS location_address, l.city AS location_city,
                s.slot_code, s.floor, s.slot_type, u.name AS customer_name, u.email AS customer_email
         FROM bookings b
         JOIN parking_locations l ON b.location_id = l.id
         JOIN parking_slots s ON b.slot_id = s.id
         JOIN users u ON b.customer_id = u.id
         WHERE l.owner_id = ?
         ORDER BY b.created_at DESC`,
      )
      .all(user.id) as Array<Record<string, unknown>>;
  } else {
    rows = db
      .prepare(
        `SELECT b.*, l.name AS location_name, l.address AS location_address, l.city AS location_city,
                s.slot_code, s.floor, s.slot_type
         FROM bookings b
         JOIN parking_locations l ON b.location_id = l.id
         JOIN parking_slots s ON b.slot_id = s.id
         WHERE b.customer_id = ?
         ORDER BY b.created_at DESC`,
      )
      .all(user.id) as Array<Record<string, unknown>>;
  }

  res.json({ bookings: rows });
});

app.post('/api/bookings/:id/cancel', requireAuth, (req: AuthedRequest, res: Response) => {
  const user = req.user!;
  const bookingId = cleanString(req.params.id, 80);

  const row = db
    .prepare(
      `SELECT b.*, l.owner_id, l.name AS location_name, s.slot_code
       FROM bookings b
       JOIN parking_locations l ON b.location_id = l.id
       JOIN parking_slots s ON b.slot_id = s.id
       WHERE b.id = ?`,
    )
    .get(bookingId) as Record<string, unknown> | undefined;

  if (!row) {
    res.status(404).json({ error: 'Booking not found.' });
    return;
  }

  const isOwnerOfLoc = user.role === 'owner' && row.owner_id === user.id;
  const isCustomer = row.customer_id === user.id;
  if (!isCustomer && !isOwnerOfLoc && user.role !== 'admin') {
    res.status(403).json({ error: 'You are not authorized to cancel this booking.' });
    return;
  }

  if (row.status === 'cancelled' || row.status === 'completed') {
    res.status(400).json({ error: `Booking is already ${row.status}.` });
    return;
  }

  if (row.status === 'active' && user.role === 'customer') {
    res.status(400).json({ error: 'Active parking sessions cannot be cancelled by customer.' });
    return;
  }

  const now = new Date().toISOString();
  const nextPaymentStatus = row.payment_status === 'success' ? 'refunded' : String(row.payment_status);

  db.prepare(
    `UPDATE bookings SET status = 'cancelled', payment_status = ?, updated_at = ? WHERE id = ?`,
  ).run(nextPaymentStatus, now, bookingId);

  logActivity(
    user,
    'BOOKING_CANCELLED',
    'booking',
    bookingId,
    `Cancelled booking ${row.booking_ref}${nextPaymentStatus === 'refunded' ? ' with automatic refund' : ''}.`,
  );

  createNotification(
    String(row.owner_id),
    'Booking Cancelled',
    `Reservation ${row.booking_ref} for Bay ${row.slot_code} at ${row.location_name} (${row.vehicle_plate}) was cancelled${nextPaymentStatus === 'refunded' ? ' and refunded' : ''}.`,
    'booking_cancelled',
    bookingId,
  );
  createNotification(
    String(row.customer_id),
    'Reservation Cancelled',
    `Your booking ${row.booking_ref} at ${row.location_name} (Bay ${row.slot_code}) has been cancelled${nextPaymentStatus === 'refunded' ? ' and your payment was refunded' : ''}.`,
    'booking_cancelled',
    bookingId,
  );

  const updated = db
    .prepare(
      `SELECT b.*, l.name AS location_name, l.address AS location_address, l.city AS location_city,
              s.slot_code, s.floor, s.slot_type
       FROM bookings b
       JOIN parking_locations l ON b.location_id = l.id
       JOIN parking_slots s ON b.slot_id = s.id
       WHERE b.id = ?`,
    )
    .get(bookingId);

  res.json({ booking: updated });
});

// ==================== DEMO PAYMENT GATEWAY ====================
app.post('/api/payments/process', requireAuth, (req: AuthedRequest, res: Response) => {
  const user = req.user!;
  const bookingId = cleanString(req.body?.bookingId, 80);
  const paymentMethod = cleanString(req.body?.paymentMethod, 30) || 'card';
  const simulateOutcome = cleanString(req.body?.simulateOutcome, 20) || 'success';

  if (!['card', 'upi', 'wallet'].includes(paymentMethod)) {
    res.status(400).json({ error: 'Unsupported payment method.' });
    return;
  }
  if (!['success', 'failed', 'pending'].includes(simulateOutcome)) {
    res.status(400).json({ error: 'Invalid payment outcome mode.' });
    return;
  }

  const booking = db
    .prepare(
      `SELECT b.*, l.owner_id, l.name AS location_name, s.slot_code
       FROM bookings b
       JOIN parking_locations l ON b.location_id = l.id
       JOIN parking_slots s ON b.slot_id = s.id
       WHERE b.id = ?`,
    )
    .get(bookingId) as Record<string, unknown> | undefined;
  if (!booking) {
    res.status(404).json({ error: 'Booking not found.' });
    return;
  }
  if (booking.customer_id !== user.id && user.role !== 'admin') {
    res.status(403).json({ error: 'Not authorized to pay for this booking.' });
    return;
  }
  if (booking.status === 'cancelled' || booking.payment_status === 'success') {
    res.status(400).json({ error: 'Booking is already paid or cancelled.' });
    return;
  }

  const txnId = `TXN-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  const now = new Date().toISOString();

  let nextBookingStatus = 'pending_payment';
  if (simulateOutcome === 'success') {
    nextBookingStatus = 'confirmed';
  }

  db.prepare(
    `UPDATE bookings
     SET payment_status = ?, status = ?, payment_method = ?, transaction_id = ?, updated_at = ?
     WHERE id = ?`,
  ).run(simulateOutcome, nextBookingStatus, paymentMethod, txnId, now, bookingId);

  logActivity(
    user,
    `PAYMENT_${simulateOutcome.toUpperCase()}`,
    'booking',
    bookingId,
    `Demo payment (${paymentMethod}) ${simulateOutcome} for ${booking.booking_ref} (₹${Number(booking.total_amount).toFixed(2)}, ${txnId}).`,
  );

  if (simulateOutcome === 'success') {
    createNotification(
      String(booking.owner_id),
      'Booking Confirmed & Paid',
      `Payment ${txnId} confirmed (₹${Number(booking.base_amount).toFixed(2)}) for ${booking.booking_ref} · Bay ${booking.slot_code} at ${booking.location_name} (${booking.vehicle_plate}).`,
      'booking_confirmed',
      bookingId,
    );
    createNotification(
      String(booking.customer_id),
      'Parking Pass Confirmed',
      `Payment ${txnId} succeeded for ${booking.booking_ref} at ${booking.location_name} (Bay ${booking.slot_code}).`,
      'booking_confirmed',
      bookingId,
    );
  } else {
    createNotification(
      String(booking.customer_id),
      simulateOutcome === 'pending' ? 'Payment Pending Authorization' : 'Payment Declined',
      `Transaction ${txnId} for ${booking.booking_ref} is ${simulateOutcome}. Complete settlement in My Bookings.`,
      'payment_update',
      bookingId,
    );
  }

  const updated = db
    .prepare(
      `SELECT b.*, l.name AS location_name, l.address AS location_address, l.city AS location_city,
              s.slot_code, s.floor, s.slot_type
       FROM bookings b
       JOIN parking_locations l ON b.location_id = l.id
       JOIN parking_slots s ON b.slot_id = s.id
       WHERE b.id = ?`,
    )
    .get(bookingId);

  res.json({
    payment: {
      transactionId: txnId,
      status: simulateOutcome,
      method: paymentMethod,
      amount: booking.total_amount,
      processedAt: now,
    },
    booking: updated,
  });
});

app.post('/api/payments/:bookingId/verify', requireAuth, (req: AuthedRequest, res: Response) => {
  const user = req.user!;
  const bookingId = cleanString(req.params.bookingId, 80);
  const resolution = cleanString(req.body?.resolution, 20) || 'success';

  if (resolution !== 'success' && resolution !== 'failed') {
    res.status(400).json({ error: 'Resolution must be success or failed.' });
    return;
  }

  const booking = db
    .prepare(
      `SELECT b.*, l.owner_id, l.name AS location_name, s.slot_code
       FROM bookings b
       JOIN parking_locations l ON b.location_id = l.id
       JOIN parking_slots s ON b.slot_id = s.id
       WHERE b.id = ?`,
    )
    .get(bookingId) as Record<string, unknown> | undefined;
  if (!booking) {
    res.status(404).json({ error: 'Booking not found.' });
    return;
  }
  if (booking.customer_id !== user.id && user.role !== 'admin') {
    res.status(403).json({ error: 'Unauthorized.' });
    return;
  }
  if (booking.payment_status !== 'pending') {
    res.status(400).json({ error: 'Booking payment is not in pending state.' });
    return;
  }

  const now = new Date().toISOString();
  const nextStatus = resolution === 'success' ? 'confirmed' : 'pending_payment';
  db.prepare(`UPDATE bookings SET payment_status = ?, status = ?, updated_at = ? WHERE id = ?`).run(
    resolution,
    nextStatus,
    now,
    bookingId,
  );

  logActivity(
    user,
    `PAYMENT_SETTLED_${resolution.toUpperCase()}`,
    'booking',
    bookingId,
    `Pending payment for ${booking.booking_ref} settled as ${resolution}.`,
  );

  if (resolution === 'success') {
    createNotification(
      String(booking.owner_id),
      'Pending Payment Settled',
      `Booking ${booking.booking_ref} for Bay ${booking.slot_code} at ${booking.location_name} is now confirmed & paid (₹${Number(booking.base_amount).toFixed(2)}).`,
      'booking_confirmed',
      bookingId,
    );
    createNotification(
      String(booking.customer_id),
      'Bank Settlement Confirmed',
      `Your reservation ${booking.booking_ref} at ${booking.location_name} is confirmed.`,
      'booking_confirmed',
      bookingId,
    );
  } else {
    createNotification(
      String(booking.customer_id),
      'Bank Settlement Failed',
      `Bank settlement failed for ${booking.booking_ref}. Please retry payment in My Bookings.`,
      'payment_update',
      bookingId,
    );
  }

  const updated = db
    .prepare(
      `SELECT b.*, l.name AS location_name, l.address AS location_address, l.city AS location_city,
              s.slot_code, s.floor, s.slot_type
       FROM bookings b
       JOIN parking_locations l ON b.location_id = l.id
       JOIN parking_slots s ON b.slot_id = s.id
       WHERE b.id = ?`,
    )
    .get(bookingId);

  res.json({ booking: updated });
});

// ==================== NOTIFICATIONS & SAVED LOCATIONS ====================
app.get('/api/notifications', requireAuth, (req: AuthedRequest, res: Response) => {
  const user = req.user!;
  const notifications = db
    .prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 40')
    .all(user.id) as Array<Record<string, unknown>>;
  const unreadRow = db
    .prepare('SELECT COUNT(*) AS count FROM notifications WHERE user_id = ? AND is_read = 0')
    .get(user.id) as { count: number };

  res.json({
    notifications: notifications.map((n) => ({ ...n, is_read: Boolean(n.is_read) })),
    unreadCount: unreadRow.count,
  });
});

app.patch('/api/notifications/:id/read', requireAuth, (req: AuthedRequest, res: Response) => {
  const user = req.user!;
  const id = cleanString(req.params.id, 80);
  db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?').run(id, user.id);
  const unreadRow = db
    .prepare('SELECT COUNT(*) AS count FROM notifications WHERE user_id = ? AND is_read = 0')
    .get(user.id) as { count: number };
  res.json({ ok: true, unreadCount: unreadRow.count });
});

app.post('/api/notifications/read-all', requireAuth, (req: AuthedRequest, res: Response) => {
  const user = req.user!;
  db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(user.id);
  res.json({ ok: true, unreadCount: 0 });
});

app.get('/api/saved-locations', requireAuth, (req: AuthedRequest, res: Response) => {
  const user = req.user!;
  const startIso = new Date().toISOString();
  const endIso = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();

  const rows = db
    .prepare(
      `SELECT l.*, u.name AS owner_name
       FROM saved_locations sl
       JOIN parking_locations l ON sl.location_id = l.id
       JOIN users u ON l.owner_id = u.id
       WHERE sl.user_id = ? AND l.is_active = 1 AND l.approval_status = 'approved'
       ORDER BY sl.created_at DESC`,
    )
    .all(user.id) as Array<Record<string, unknown>>;

  res.json({
    locations: rows.map((r) => ({
      ...buildLocationWithStats(r, startIso, endIso),
      is_saved: true,
    })),
  });
});

app.post('/api/saved-locations/:locationId', requireAuth, (req: AuthedRequest, res: Response) => {
  const user = req.user!;
  const locationId = cleanString(req.params.locationId, 80);
  const exists = db.prepare('SELECT id FROM parking_locations WHERE id = ?').get(locationId);
  if (!exists) {
    res.status(404).json({ error: 'Parking location not found.' });
    return;
  }
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO saved_locations (user_id, location_id, created_at)
     VALUES (?, ?, ?)
     ON CONFLICT(user_id, location_id) DO NOTHING`,
  ).run(user.id, locationId, now);
  res.status(201).json({ saved: true, locationId });
});

app.delete('/api/saved-locations/:locationId', requireAuth, (req: AuthedRequest, res: Response) => {
  const user = req.user!;
  const locationId = cleanString(req.params.locationId, 80);
  db.prepare('DELETE FROM saved_locations WHERE user_id = ? AND location_id = ?').run(user.id, locationId);
  res.json({ saved: false, locationId });
});

// ==================== PARKING OWNER MANAGEMENT ====================
app.get('/api/owner/dashboard', requireAuth, requireRole('owner', 'admin'), (req: AuthedRequest, res: Response) => {
  const user = req.user!;
  const locations = db
    .prepare('SELECT * FROM parking_locations WHERE owner_id = ? ORDER BY created_at DESC')
    .all(user.id) as Array<Record<string, unknown>>;

  const locIds = locations.map((l) => String(l.id));
  const nowIso = new Date().toISOString();
  const endWindowIso = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();

  const enrichedLocations = locations.map((loc) => buildLocationWithStats(loc, nowIso, endWindowIso));

  const bookings =
    locIds.length > 0
      ? (db
          .prepare(
            `SELECT b.*, l.name AS location_name, s.slot_code, s.slot_type, u.name AS customer_name, u.email AS customer_email
             FROM bookings b
             JOIN parking_locations l ON b.location_id = l.id
             JOIN parking_slots s ON b.slot_id = s.id
             JOIN users u ON b.customer_id = u.id
             WHERE l.owner_id = ?
             ORDER BY b.created_at DESC`,
          )
          .all(user.id) as Array<Record<string, unknown>>)
      : [];

  const totalRevenue = bookings
    .filter((b) => b.payment_status === 'success')
    .reduce((sum, b) => sum + Number(b.base_amount || 0), 0);

  const totalSlots = enrichedLocations.reduce((sum, l) => sum + Number(l.total_slots), 0);
  const availableSlots = enrichedLocations.reduce((sum, l) => sum + Number(l.available_slots), 0);
  const activeBookingsCount = bookings.filter((b) => ['confirmed', 'active', 'pending_payment'].includes(String(b.status))).length;

  // Daily earnings breakdown (last 7 days)
  const dailyMap = new Map<string, number>();
  for (let i = 6; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86400000);
    dailyMap.set(d.toISOString().slice(0, 10), 0);
  }
  for (const b of bookings) {
    if (b.payment_status === 'success') {
      const dayKey = String(b.created_at).slice(0, 10);
      if (dailyMap.has(dayKey)) {
        dailyMap.set(dayKey, Number(((dailyMap.get(dayKey) || 0) + Number(b.base_amount || 0)).toFixed(2)));
      }
    }
  }

  const unreadNotificationsRow = db
    .prepare('SELECT COUNT(*) AS count FROM notifications WHERE user_id = ? AND is_read = 0')
    .get(user.id) as { count: number };

  res.json({
    stats: {
      totalLocations: enrichedLocations.length,
      totalSlots,
      availableSlots,
      occupancyRate: totalSlots > 0 ? Math.round(((totalSlots - availableSlots) / totalSlots) * 100) : 0,
      activeBookings: activeBookingsCount,
      totalBookings: bookings.length,
      totalEarnings: Number(totalRevenue.toFixed(2)),
      unreadNotifications: unreadNotificationsRow.count,
    },
    revenueSeries: Array.from(dailyMap.entries()).map(([date, amount]) => ({ date, amount })),
    locations: enrichedLocations,
    bookings,
  });
});

app.post('/api/owner/photos', requireAuth, requireRole('owner', 'admin'), (req: AuthedRequest, res: Response) => {
  try {
    const imageUrl = parseAndSaveImageDataUrl(req.body?.dataUrl);
    res.status(201).json({ imageUrl });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to upload photo.' });
  }
});

app.post('/api/owner/locations/:id/photo', requireAuth, requireRole('owner', 'admin'), (req: AuthedRequest, res: Response) => {
  const user = req.user!;
  const id = cleanString(req.params.id, 80);
  const existing = db.prepare('SELECT * FROM parking_locations WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Parking location not found.' });
    return;
  }
  if (existing.owner_id !== user.id && user.role !== 'admin') {
    res.status(403).json({ error: 'You do not own this parking location.' });
    return;
  }

  try {
    const currentUrls = parseImageUrls(existing);
    const replaceUrl = cleanString(req.body?.replaceUrl, 200);
    const replaceIndexRaw = req.body?.replaceIndex;
    const replaceIndex =
      typeof replaceIndexRaw === 'number' && Number.isInteger(replaceIndexRaw)
        ? replaceIndexRaw
        : replaceUrl
          ? currentUrls.indexOf(replaceUrl)
          : -1;

    const isReplacing = replaceIndex >= 0 && replaceIndex < currentUrls.length;
    if (!isReplacing && currentUrls.length >= 8) {
      res.status(400).json({ error: 'Maximum 8 photos allowed per parking facility. Delete or replace an existing photo.' });
      return;
    }

    const nextUrl = parseAndSaveImageDataUrl(req.body?.dataUrl);
    const nextUrls = [...currentUrls];
    if (isReplacing) {
      deleteLocalUploadIfOwned(nextUrls[replaceIndex]);
      nextUrls[replaceIndex] = nextUrl;
    } else {
      nextUrls.push(nextUrl);
    }

    const now = new Date().toISOString();
    db.prepare('UPDATE parking_locations SET image_url = ?, image_urls = ?, updated_at = ? WHERE id = ?').run(
      nextUrls[0] || '',
      JSON.stringify(nextUrls),
      now,
      id,
    );
    logActivity(
      user,
      isReplacing ? 'LOCATION_PHOTO_REPLACED' : 'LOCATION_PHOTO_ADDED',
      'location',
      id,
      `${isReplacing ? 'Replaced' : 'Added'} photo for "${existing.name}" (${nextUrls.length} total).`,
    );
    const updated = db.prepare('SELECT * FROM parking_locations WHERE id = ?').get(id) as Record<string, unknown>;
    res.json({
      imageUrl: nextUrl,
      imageUrls: nextUrls,
      location: buildLocationWithStats(updated, now, new Date(Date.now() + 7200000).toISOString()),
    });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to upload facility photo.' });
  }
});

app.delete('/api/owner/locations/:id/photo', requireAuth, requireRole('owner', 'admin'), (req: AuthedRequest, res: Response) => {
  const user = req.user!;
  const id = cleanString(req.params.id, 80);
  const existing = db.prepare('SELECT * FROM parking_locations WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Parking location not found.' });
    return;
  }
  if (existing.owner_id !== user.id && user.role !== 'admin') {
    res.status(403).json({ error: 'You do not own this parking location.' });
    return;
  }

  const targetUrl = cleanString(req.query?.imageUrl ?? req.body?.imageUrl, 200);
  const currentUrls = parseImageUrls(existing);
  let nextUrls: string[] = [];

  if (targetUrl) {
    if (!currentUrls.includes(targetUrl)) {
      res.status(404).json({ error: 'Specified photo was not found on this facility.' });
      return;
    }
    deleteLocalUploadIfOwned(targetUrl);
    nextUrls = currentUrls.filter((u) => u !== targetUrl);
  } else {
    for (const url of currentUrls) {
      deleteLocalUploadIfOwned(url);
    }
    nextUrls = [];
  }

  const now = new Date().toISOString();
  db.prepare('UPDATE parking_locations SET image_url = ?, image_urls = ?, updated_at = ? WHERE id = ?').run(
    nextUrls[0] || '',
    JSON.stringify(nextUrls),
    now,
    id,
  );
  logActivity(user, 'LOCATION_PHOTO_DELETED', 'location', id, `Removed custom photo for "${existing.name}".`);
  const updated = db.prepare('SELECT * FROM parking_locations WHERE id = ?').get(id) as Record<string, unknown>;
  res.json({
    imageUrls: nextUrls,
    location: buildLocationWithStats(updated, now, new Date(Date.now() + 7200000).toISOString()),
  });
});

app.post('/api/owner/locations', requireAuth, requireRole('owner', 'admin'), (req: AuthedRequest, res: Response) => {
  const user = req.user!;
  const name = cleanString(req.body?.name, 100);
  const address = cleanString(req.body?.address, 140);
  const rawCity = cleanString(req.body?.city, 60) || 'Nagpur, Maharashtra';
  const city = rawCity.toLowerCase().includes('nagpur') ? rawCity : '';
  const description = cleanString(req.body?.description, 400);
  const latitude = Number(req.body?.latitude);
  const longitude = Number(req.body?.longitude);
  const pricePerHour = Number(req.body?.price_per_hour);
  const openHours = cleanString(req.body?.open_hours, 40) || '24/7';
  const rawVehicleTypes = cleanString(req.body?.vehicle_types, 24);
  const vehicleTypes = ['2W & 4W', '4W Only', '2W Only'].includes(rawVehicleTypes) ? rawVehicleTypes : '2W & 4W';

  // Never auto-assign fake stock photos to owner-created listings: empty list renders a clean placeholder
  const rawImageUrls = Array.isArray(req.body?.image_urls) ? req.body.image_urls : [];
  const rawSingleImg = cleanString(req.body?.image_url, 200);
  const candidateUrls = [
    ...rawImageUrls.filter((u: unknown): u is string => typeof u === 'string').map((u: string) => cleanString(u, 200)),
    ...(rawSingleImg ? [rawSingleImg] : []),
  ];
  const validImageUrls = Array.from(new Set(candidateUrls.filter((u) => u && isValidImageReference(u)))).slice(0, 8);
  const imageUrl = validImageUrls[0] || '';

  const amenitiesInput = Array.isArray(req.body?.amenities) ? req.body.amenities : [];
  const amenities = amenitiesInput
    .filter((a: unknown): a is string => typeof a === 'string')
    .map((a: string) => a.trim().slice(0, 40))
    .filter(Boolean)
    .slice(0, 8);

  if (name.length < 3 || address.length < 3) {
    res.status(400).json({ error: 'Facility name and Nagpur address are required.' });
    return;
  }
  if (!city) {
    res.status(400).json({ error: 'ParkEase operates exclusively in Nagpur, Maharashtra. Please include Nagpur in the city field.' });
    return;
  }
  if (Number.isNaN(latitude) || latitude < -90 || latitude > 90 || Number.isNaN(longitude) || longitude < -180 || longitude > 180) {
    res.status(400).json({ error: 'Valid geographic coordinates (latitude/longitude) are required.' });
    return;
  }
  if (Number.isNaN(pricePerHour) || pricePerHour < 1 || pricePerHour > 5000) {
    res.status(400).json({ error: 'Hourly price must be between ₹1 and ₹5,000.' });
    return;
  }

  const initialSlotCount = Math.min(Math.max(Number(req.body?.initial_slots) || 4, 1), 24);
  const autoApprove = getSystemSetting('auto_approve_locations', '1') === '1';
  const approvalStatus = autoApprove || user.role === 'admin' ? 'approved' : 'pending';
  const id = `loc_${crypto.randomUUID().slice(0, 10)}`;
  const now = new Date().toISOString();

  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare(
      `INSERT INTO parking_locations (
        id, owner_id, name, address, city, description, latitude, longitude,
        price_per_hour, image_url, image_urls, amenities, open_hours, vehicle_types, is_active, approval_status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`,
    ).run(
      id,
      user.id,
      name,
      address,
      city,
      description || `${name} parking facility at ${address}, ${city}.`,
      latitude,
      longitude,
      Number(pricePerHour.toFixed(2)),
      imageUrl,
      JSON.stringify(validImageUrls),
      JSON.stringify(amenities),
      openHours,
      vehicleTypes,
      approvalStatus,
      now,
      now,
    );

    const insertSlot = db.prepare(
      `INSERT INTO parking_slots (id, location_id, slot_code, floor, slot_type, hourly_rate, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'available', ?)`,
    );
    for (let i = 1; i <= initialSlotCount; i++) {
      const code = `A-${String(i).padStart(2, '0')}`;
      const slotType = i === initialSlotCount && initialSlotCount >= 3 ? 'ev' : 'standard';
      const rate = slotType === 'ev' ? Number((pricePerHour + 15).toFixed(2)) : Number(pricePerHour.toFixed(2));
      insertSlot.run(`slot_${id}_${i}`, id, code, 'Level 1', slotType, rate, now);
    }

    logActivity(user, 'LOCATION_CREATED', 'location', id, `Added parking location "${name}" in ${city} with ${initialSlotCount} slots.`);
    db.exec('COMMIT');

    const created = db.prepare('SELECT * FROM parking_locations WHERE id = ?').get(id) as Record<string, unknown>;
    res.status(201).json({ location: buildLocationWithStats(created, now, new Date(Date.now() + 7200000).toISOString()) });
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // ignore
    }
    console.error('Create location error:', err);
    res.status(500).json({ error: 'Failed to create parking location.' });
  }
});

app.patch('/api/owner/locations/:id', requireAuth, requireRole('owner', 'admin'), (req: AuthedRequest, res: Response) => {
  const user = req.user!;
  const id = cleanString(req.params.id, 80);

  const existing = db.prepare('SELECT * FROM parking_locations WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Parking location not found.' });
    return;
  }
  if (existing.owner_id !== user.id && user.role !== 'admin') {
    res.status(403).json({ error: 'You do not own this parking location.' });
    return;
  }

  const name = req.body?.name !== undefined ? cleanString(req.body.name, 100) : String(existing.name);
  const address = req.body?.address !== undefined ? cleanString(req.body.address, 140) : String(existing.address);
  const city = req.body?.city !== undefined ? cleanString(req.body.city, 60) : String(existing.city);
  const description = req.body?.description !== undefined ? cleanString(req.body.description, 400) : String(existing.description);
  const pricePerHour =
    req.body?.price_per_hour !== undefined ? Number(req.body.price_per_hour) : Number(existing.price_per_hour);
  const openHours = req.body?.open_hours !== undefined ? cleanString(req.body.open_hours, 40) : String(existing.open_hours);
  const vehicleTypes =
    req.body?.vehicle_types !== undefined && ['2W & 4W', '4W Only', '2W Only'].includes(String(req.body.vehicle_types))
      ? String(req.body.vehicle_types)
      : String(existing.vehicle_types || '2W & 4W');
  const isActive = req.body?.is_active !== undefined ? (req.body.is_active ? 1 : 0) : Number(existing.is_active);

  if (name.length < 3 || Number.isNaN(pricePerHour) || pricePerHour < 1 || pricePerHour > 5000) {
    res.status(400).json({ error: 'Invalid location name or hourly price.' });
    return;
  }
  if (!city.toLowerCase().includes('nagpur')) {
    res.status(400).json({ error: 'ParkEase operates exclusively in Nagpur, Maharashtra.' });
    return;
  }

  const now = new Date().toISOString();
  db.prepare(
    `UPDATE parking_locations
     SET name = ?, address = ?, city = ?, description = ?, price_per_hour = ?, open_hours = ?, vehicle_types = ?, is_active = ?, updated_at = ?
     WHERE id = ?`,
  ).run(name, address, city, description, Number(pricePerHour.toFixed(2)), openHours, vehicleTypes, isActive, now, id);

  logActivity(user, 'LOCATION_UPDATED', 'location', id, `Updated "${name}" (active=${Boolean(isActive)}, ₹${pricePerHour}/hr).`);

  const updated = db.prepare('SELECT * FROM parking_locations WHERE id = ?').get(id) as Record<string, unknown>;
  res.json({ location: buildLocationWithStats(updated, now, new Date(Date.now() + 7200000).toISOString()) });
});

app.delete('/api/owner/locations/:id', requireAuth, requireRole('owner', 'admin'), (req: AuthedRequest, res: Response) => {
  const user = req.user!;
  const id = cleanString(req.params.id, 80);

  const existing = db.prepare('SELECT * FROM parking_locations WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Parking location not found.' });
    return;
  }
  if (existing.owner_id !== user.id && user.role !== 'admin') {
    res.status(403).json({ error: 'You do not own this parking location.' });
    return;
  }

  const activeBookings = db
    .prepare(
      `SELECT COUNT(*) AS count FROM bookings WHERE location_id = ? AND status IN ('pending_payment', 'confirmed', 'active')`,
    )
    .get(id) as { count: number };
  if (activeBookings.count > 0) {
    res.status(409).json({ error: 'Cannot delete location with active or upcoming bookings. Deactivate it instead.' });
    return;
  }

  for (const imgUrl of parseImageUrls(existing)) {
    deleteLocalUploadIfOwned(imgUrl);
  }
  db.prepare('DELETE FROM bookings WHERE location_id = ?').run(id);
  db.prepare('DELETE FROM parking_locations WHERE id = ?').run(id);
  logActivity(user, 'LOCATION_DELETED', 'location', id, `Deleted parking location "${existing.name}".`);
  res.json({ deleted: true });
});

app.post('/api/owner/locations/:id/slots', requireAuth, requireRole('owner', 'admin'), (req: AuthedRequest, res: Response) => {
  const user = req.user!;
  const locationId = cleanString(req.params.id, 80);

  const location = db.prepare('SELECT * FROM parking_locations WHERE id = ?').get(locationId) as Record<string, unknown> | undefined;
  if (!location) {
    res.status(404).json({ error: 'Parking location not found.' });
    return;
  }
  if (location.owner_id !== user.id && user.role !== 'admin') {
    res.status(403).json({ error: 'You do not own this parking location.' });
    return;
  }

  const slotCode = cleanString(req.body?.slot_code, 20).toUpperCase();
  const floor = cleanString(req.body?.floor, 30) || 'Level 1';
  const slotType = cleanString(req.body?.slot_type, 20) || 'standard';
  const hourlyRate = Number(req.body?.hourly_rate || location.price_per_hour);

  if (!slotCode || !['standard', 'compact', 'ev', 'accessible', 'covered'].includes(slotType)) {
    res.status(400).json({ error: 'Valid slot code and slot type are required.' });
    return;
  }
  if (Number.isNaN(hourlyRate) || hourlyRate < 1 || hourlyRate > 5000) {
    res.status(400).json({ error: 'Hourly rate must be between ₹1 and ₹5,000.' });
    return;
  }

  const dup = db
    .prepare('SELECT id FROM parking_slots WHERE location_id = ? AND slot_code = ?')
    .get(locationId, slotCode);
  if (dup) {
    res.status(409).json({ error: `Slot code ${slotCode} already exists in this facility.` });
    return;
  }

  const slotId = `slot_${crypto.randomUUID().slice(0, 10)}`;
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO parking_slots (id, location_id, slot_code, floor, slot_type, hourly_rate, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 'available', ?)`,
  ).run(slotId, locationId, slotCode, floor, slotType, Number(hourlyRate.toFixed(2)), now);

  logActivity(user, 'SLOT_CREATED', 'slot', slotId, `Added bay ${slotCode} (${slotType}) at ${location.name}.`);
  const slot = db.prepare('SELECT * FROM parking_slots WHERE id = ?').get(slotId);
  res.status(201).json({ slot });
});

app.patch('/api/owner/slots/:slotId', requireAuth, requireRole('owner', 'admin'), (req: AuthedRequest, res: Response) => {
  const user = req.user!;
  const slotId = cleanString(req.params.slotId, 80);

  const row = db
    .prepare(
      `SELECT s.*, l.owner_id, l.name AS location_name
       FROM parking_slots s
       JOIN parking_locations l ON s.location_id = l.id
       WHERE s.id = ?`,
    )
    .get(slotId) as Record<string, unknown> | undefined;

  if (!row) {
    res.status(404).json({ error: 'Parking slot not found.' });
    return;
  }
  if (row.owner_id !== user.id && user.role !== 'admin') {
    res.status(403).json({ error: 'You do not own this parking slot.' });
    return;
  }

  const slotCode = req.body?.slot_code !== undefined ? cleanString(req.body.slot_code, 20).toUpperCase() : String(row.slot_code);
  const floor = req.body?.floor !== undefined ? cleanString(req.body.floor, 30) : String(row.floor);
  const slotType = req.body?.slot_type !== undefined ? cleanString(req.body.slot_type, 20) : String(row.slot_type);
  const hourlyRate = req.body?.hourly_rate !== undefined ? Number(req.body.hourly_rate) : Number(row.hourly_rate);
  const status = req.body?.status !== undefined ? cleanString(req.body.status, 20) : String(row.status);

  if (!['standard', 'compact', 'ev', 'accessible', 'covered'].includes(slotType)) {
    res.status(400).json({ error: 'Invalid slot type.' });
    return;
  }
  if (!['available', 'maintenance', 'disabled'].includes(status)) {
    res.status(400).json({ error: 'Invalid slot status.' });
    return;
  }
  if (Number.isNaN(hourlyRate) || hourlyRate < 1 || hourlyRate > 5000) {
    res.status(400).json({ error: 'Invalid hourly rate.' });
    return;
  }

  db.prepare(
    `UPDATE parking_slots SET slot_code = ?, floor = ?, slot_type = ?, hourly_rate = ?, status = ? WHERE id = ?`,
  ).run(slotCode, floor, slotType, Number(hourlyRate.toFixed(2)), status, slotId);

  logActivity(user, 'SLOT_UPDATED', 'slot', slotId, `Updated bay ${slotCode} at ${row.location_name} (${status}, ₹${hourlyRate}/hr).`);
  const updated = db.prepare('SELECT * FROM parking_slots WHERE id = ?').get(slotId);
  res.json({ slot: updated });
});

app.delete('/api/owner/slots/:slotId', requireAuth, requireRole('owner', 'admin'), (req: AuthedRequest, res: Response) => {
  const user = req.user!;
  const slotId = cleanString(req.params.slotId, 80);

  const row = db
    .prepare(
      `SELECT s.*, l.owner_id, l.name AS location_name
       FROM parking_slots s
       JOIN parking_locations l ON s.location_id = l.id
       WHERE s.id = ?`,
    )
    .get(slotId) as Record<string, unknown> | undefined;

  if (!row) {
    res.status(404).json({ error: 'Parking slot not found.' });
    return;
  }
  if (row.owner_id !== user.id && user.role !== 'admin') {
    res.status(403).json({ error: 'You do not own this parking slot.' });
    return;
  }

  const activeBookings = db
    .prepare(`SELECT COUNT(*) AS count FROM bookings WHERE slot_id = ? AND status IN ('pending_payment', 'confirmed', 'active')`)
    .get(slotId) as { count: number };
  if (activeBookings.count > 0) {
    res.status(409).json({ error: 'Cannot delete a slot with active or upcoming bookings.' });
    return;
  }

  db.prepare('DELETE FROM bookings WHERE slot_id = ?').run(slotId);
  db.prepare('DELETE FROM parking_slots WHERE id = ?').run(slotId);
  logActivity(user, 'SLOT_DELETED', 'slot', slotId, `Deleted bay ${row.slot_code} from ${row.location_name}.`);
  res.json({ deleted: true });
});

// ==================== ADMINISTRATOR GOVERNANCE ====================
app.get('/api/admin/overview', requireAuth, requireRole('admin'), (_req: AuthedRequest, res: Response) => {
  const users = db.prepare('SELECT id, role, status FROM users WHERE password_hash != ?').all('DISABLED_ACCOUNT') as Array<{
    id: string;
    role: string;
    status: string;
  }>;
  const locations = db.prepare('SELECT * FROM parking_locations').all() as Array<Record<string, unknown>>;
  const bookings = db
    .prepare(
      `SELECT b.*, l.name AS location_name
       FROM bookings b
       JOIN parking_locations l ON b.location_id = l.id
       ORDER BY b.created_at DESC`,
    )
    .all() as Array<Record<string, unknown>>;

  const totalRevenue = bookings
    .filter((b) => b.payment_status === 'success')
    .reduce((sum, b) => sum + Number(b.total_amount || 0), 0);
  const platformFees = bookings
    .filter((b) => b.payment_status === 'success')
    .reduce((sum, b) => sum + Number(b.service_fee || 0), 0);

  const revenueByLocationMap = new Map<string, number>();
  for (const l of locations) {
    revenueByLocationMap.set(String(l.name), 0);
  }
  for (const b of bookings) {
    if (b.payment_status === 'success') {
      const name = String(b.location_name);
      revenueByLocationMap.set(name, Number(((revenueByLocationMap.get(name) || 0) + Number(b.total_amount || 0)).toFixed(2)));
    }
  }

  const dailyMap = new Map<string, number>();
  for (let i = 6; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86400000);
    dailyMap.set(d.toISOString().slice(0, 10), 0);
  }
  for (const b of bookings) {
    if (b.payment_status === 'success') {
      const dayKey = String(b.created_at).slice(0, 10);
      if (dailyMap.has(dayKey)) {
        dailyMap.set(dayKey, Number(((dailyMap.get(dayKey) || 0) + Number(b.total_amount || 0)).toFixed(2)));
      }
    }
  }

  const totalSlotsRow = db.prepare('SELECT COUNT(*) AS count FROM parking_slots').get() as { count: number };
  const activity = db.prepare('SELECT * FROM activity_logs ORDER BY created_at DESC LIMIT 25').all();

  const statusCounts = {
    confirmed: bookings.filter((b) => b.status === 'confirmed').length,
    active: bookings.filter((b) => b.status === 'active').length,
    pending_payment: bookings.filter((b) => b.status === 'pending_payment').length,
    completed: bookings.filter((b) => b.status === 'completed').length,
    cancelled: bookings.filter((b) => b.status === 'cancelled').length,
  };

  const activeBookings = statusCounts.confirmed + statusCounts.active + statusCounts.pending_payment;

  res.json({
    stats: {
      customersCount: users.filter((u) => u.role === 'customer').length,
      ownersCount: users.filter((u) => u.role === 'owner').length,
      activeUsersCount: users.filter((u) => u.status === 'active').length,
      suspendedUsersCount: users.filter((u) => u.status === 'suspended').length,
      locationsCount: locations.length,
      approvedLocationsCount: locations.filter((l) => l.approval_status === 'approved').length,
      pendingLocationsCount: locations.filter((l) => l.approval_status === 'pending').length,
      rejectedLocationsCount: locations.filter((l) => l.approval_status === 'rejected').length,
      suspendedLocationsCount: locations.filter((l) => l.approval_status === 'suspended').length,
      totalSlots: totalSlotsRow.count,
      totalBookings: bookings.length,
      activeBookings,
      confirmedBookings: bookings.filter((b) => ['confirmed', 'active', 'completed'].includes(String(b.status))).length,
      grossRevenue: Number(totalRevenue.toFixed(2)),
      platformFees: Number(platformFees.toFixed(2)),
    },
    statusCounts,
    revenueSeries: Array.from(dailyMap.entries()).map(([date, amount]) => ({ date, amount })),
    locationRevenue: Array.from(revenueByLocationMap.entries())
      .map(([name, amount]) => ({ name, amount }))
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 8),
    recentActivity: activity,
  });
});

app.get('/api/admin/users', requireAuth, requireRole('admin'), (_req: AuthedRequest, res: Response) => {
  const rows = db
    .prepare(
      `SELECT u.id, u.name, u.email, u.role, u.phone, u.vehicle_plate, u.vehicle_model, u.status, u.created_at,
              (SELECT COUNT(*) FROM bookings b WHERE b.customer_id = u.id) AS booking_count,
              (SELECT COUNT(*) FROM parking_locations l WHERE l.owner_id = u.id) AS location_count
       FROM users u
       WHERE u.password_hash != 'DISABLED_ACCOUNT'
       ORDER BY u.created_at DESC`,
    )
    .all();
  res.json({ users: rows });
});

app.patch('/api/admin/users/:id', requireAuth, requireRole('admin'), (req: AuthedRequest, res: Response) => {
  const admin = req.user!;
  const targetId = cleanString(req.params.id, 80);
  if (targetId === admin.id) {
    res.status(400).json({ error: 'Cannot modify your own administrator status.' });
    return;
  }

  const existing = db.prepare('SELECT * FROM users WHERE id = ?').get(targetId) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }

  const status = req.body?.status !== undefined ? cleanString(req.body.status, 20) : String(existing.status);
  const role = req.body?.role !== undefined ? cleanString(req.body.role, 20) : String(existing.role);

  if (!['active', 'suspended'].includes(status)) {
    res.status(400).json({ error: 'Invalid status.' });
    return;
  }
  if (!['customer', 'owner', 'admin'].includes(role)) {
    res.status(400).json({ error: 'Invalid role.' });
    return;
  }

  db.prepare('UPDATE users SET status = ?, role = ? WHERE id = ?').run(status, role, targetId);
  logActivity(admin, 'USER_UPDATED', 'user', targetId, `Updated ${existing.email} (role=${role}, status=${status}).`);

  const updated = db
    .prepare('SELECT id, name, email, role, phone, vehicle_plate, vehicle_model, status, created_at FROM users WHERE id = ?')
    .get(targetId);
  res.json({ user: updated });
});

app.get('/api/admin/locations', requireAuth, requireRole('admin'), (_req: AuthedRequest, res: Response) => {
  const nowIso = new Date().toISOString();
  const endIso = new Date(Date.now() + 7200000).toISOString();
  const rows = db
    .prepare(
      `SELECT l.*, u.name AS owner_name, u.email AS owner_email
       FROM parking_locations l
       JOIN users u ON l.owner_id = u.id
       ORDER BY l.created_at DESC`,
    )
    .all() as Array<Record<string, unknown>>;

  res.json({ locations: rows.map((r) => buildLocationWithStats(r, nowIso, endIso)) });
});

app.patch('/api/admin/locations/:id', requireAuth, requireRole('admin'), (req: AuthedRequest, res: Response) => {
  const admin = req.user!;
  const id = cleanString(req.params.id, 80);

  const existing = db.prepare('SELECT * FROM parking_locations WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Parking location not found.' });
    return;
  }

  const approvalStatus =
    req.body?.approval_status !== undefined ? cleanString(req.body.approval_status, 20) : String(existing.approval_status);
  if (!['approved', 'pending', 'rejected', 'suspended'].includes(approvalStatus)) {
    res.status(400).json({ error: 'Invalid approval status.' });
    return;
  }

  let isActive: number;
  if (req.body?.is_active !== undefined) {
    isActive = req.body.is_active ? 1 : 0;
  } else if (approvalStatus === 'rejected' || approvalStatus === 'suspended') {
    isActive = 0;
  } else if (approvalStatus === 'approved') {
    isActive = 1;
  } else {
    isActive = Number(existing.is_active);
  }

  const reason = cleanString(req.body?.reason, 180);
  const now = new Date().toISOString();
  db.prepare('UPDATE parking_locations SET approval_status = ?, is_active = ?, updated_at = ? WHERE id = ?').run(
    approvalStatus,
    isActive,
    now,
    id,
  );
  logActivity(
    admin,
    'ADMIN_LOCATION_GOVERNANCE',
    'location',
    id,
    `Updated facility "${existing.name}" (approval=${approvalStatus}, active=${Boolean(isActive)})${reason ? ` · ${reason}` : ''}.`,
  );

  createNotification(
    String(existing.owner_id),
    'Facility Status Updated',
    `Administrator set "${existing.name}" to ${approvalStatus} (${Boolean(isActive) ? 'Active' : 'Inactive'})${reason ? `: ${reason}` : '.'}`,
    'facility_status',
    '',
  );

  const updated = db
    .prepare(
      `SELECT l.*, u.name AS owner_name, u.email AS owner_email
       FROM parking_locations l
       JOIN users u ON l.owner_id = u.id
       WHERE l.id = ?`,
    )
    .get(id) as Record<string, unknown>;
  res.json({ location: buildLocationWithStats(updated, now, new Date(Date.now() + 7200000).toISOString()) });
});

app.get('/api/admin/bookings', requireAuth, requireRole('admin'), (_req: AuthedRequest, res: Response) => {
  const rows = db
    .prepare(
      `SELECT b.*, l.name AS location_name, l.address AS location_address, l.city AS location_city,
              s.slot_code, s.floor, s.slot_type,
              u.name AS customer_name, u.email AS customer_email,
              o.name AS owner_name, o.email AS owner_email
       FROM bookings b
       JOIN parking_locations l ON b.location_id = l.id
       JOIN users o ON l.owner_id = o.id
       JOIN parking_slots s ON b.slot_id = s.id
       JOIN users u ON b.customer_id = u.id
       ORDER BY b.created_at DESC`,
    )
    .all();
  res.json({ bookings: rows });
});

app.patch('/api/admin/bookings/:id', requireAuth, requireRole('admin'), (req: AuthedRequest, res: Response) => {
  const admin = req.user!;
  const id = cleanString(req.params.id, 80);
  const nextStatus = cleanString(req.body?.status, 30);

  if (!['pending_payment', 'confirmed', 'active', 'completed', 'cancelled'].includes(nextStatus)) {
    res.status(400).json({ error: 'Invalid booking status.' });
    return;
  }

  const existing = db.prepare('SELECT * FROM bookings WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Booking not found.' });
    return;
  }

  const now = new Date().toISOString();
  const nextPayment =
    nextStatus === 'cancelled' && existing.payment_status === 'success' ? 'refunded' : String(existing.payment_status);

  db.prepare('UPDATE bookings SET status = ?, payment_status = ?, updated_at = ? WHERE id = ?').run(
    nextStatus,
    nextPayment,
    now,
    id,
  );
  logActivity(admin, 'ADMIN_BOOKING_UPDATE', 'booking', id, `Changed booking ${existing.booking_ref} status to ${nextStatus}.`);

  const updated = db
    .prepare(
      `SELECT b.*, l.name AS location_name, l.address AS location_address, l.city AS location_city,
              l.owner_id AS owner_id, s.slot_code, s.floor, s.slot_type,
              u.name AS customer_name, u.email AS customer_email,
              o.name AS owner_name, o.email AS owner_email
       FROM bookings b
       JOIN parking_locations l ON b.location_id = l.id
       JOIN users o ON l.owner_id = o.id
       JOIN parking_slots s ON b.slot_id = s.id
       JOIN users u ON b.customer_id = u.id
       WHERE b.id = ?`,
    )
    .get(id) as Record<string, unknown> | undefined;

  if (updated && (nextStatus === 'cancelled' || nextStatus === 'confirmed')) {
    const isCancel = nextStatus === 'cancelled';
    createNotification(
      String(updated.customer_id),
      isCancel ? 'Reservation Cancelled' : 'Booking Confirmed',
      isCancel
        ? `Your reservation ${updated.booking_ref} at ${updated.location_name} was cancelled by administrator.`
        : `Your reservation ${updated.booking_ref} at ${updated.location_name} (Bay ${updated.slot_code}) is confirmed.`,
      isCancel ? 'booking_cancelled' : 'booking_confirmed',
      id,
    );
    createNotification(
      String(updated.owner_id),
      isCancel ? 'Booking Cancelled' : 'Booking Confirmed',
      `Reservation ${updated.booking_ref} for Bay ${updated.slot_code} at ${updated.location_name} is now ${nextStatus}.`,
      isCancel ? 'booking_cancelled' : 'booking_confirmed',
      id,
    );
  }

  res.json({ booking: updated });
});

app.get('/api/admin/activity', requireAuth, requireRole('admin'), (_req: AuthedRequest, res: Response) => {
  const logs = db.prepare('SELECT * FROM activity_logs ORDER BY created_at DESC LIMIT 60').all();
  res.json({ logs });
});

app.get('/api/admin/settings', requireAuth, requireRole('admin'), (_req: AuthedRequest, res: Response) => {
  res.json({
    settings: {
      platform_fee_percent: Number(getSystemSetting('platform_fee_percent', '8')),
      auto_approve_locations: getSystemSetting('auto_approve_locations', '1') === '1',
      nagpur_service_notice: getSystemSetting(
        'nagpur_service_notice',
        'ParkEase Nagpur smart parking corridor · Sample facilities labeled clearly',
      ),
      city_restriction: 'Nagpur, Maharashtra, India',
    },
  });
});

app.patch('/api/admin/settings', requireAuth, requireRole('admin'), (req: AuthedRequest, res: Response) => {
  const admin = req.user!;
  const feePct = Number(req.body?.platform_fee_percent);
  const autoApprove = req.body?.auto_approve_locations;
  const notice = cleanString(req.body?.nagpur_service_notice, 200);

  if (req.body?.platform_fee_percent !== undefined) {
    if (Number.isNaN(feePct) || feePct < 0 || feePct > 30) {
      res.status(400).json({ error: 'Platform fee must be between 0% and 30%.' });
      return;
    }
    db.prepare('INSERT OR REPLACE INTO system_settings (key, value) VALUES (?, ?)').run(
      'platform_fee_percent',
      String(Number(feePct.toFixed(1))),
    );
  }
  if (autoApprove !== undefined) {
    db.prepare('INSERT OR REPLACE INTO system_settings (key, value) VALUES (?, ?)').run(
      'auto_approve_locations',
      autoApprove ? '1' : '0',
    );
  }
  if (notice) {
    db.prepare('INSERT OR REPLACE INTO system_settings (key, value) VALUES (?, ?)').run('nagpur_service_notice', notice);
  }

  logActivity(admin, 'ADMIN_SETTINGS_UPDATED', 'system', 'settings', 'Updated Nagpur platform governance settings.');
  res.json({
    settings: {
      platform_fee_percent: Number(getSystemSetting('platform_fee_percent', '8')),
      auto_approve_locations: getSystemSetting('auto_approve_locations', '1') === '1',
      nagpur_service_notice: getSystemSetting(
        'nagpur_service_notice',
        'ParkEase Nagpur smart parking corridor · Sample facilities labeled clearly',
      ),
      city_restriction: 'Nagpur, Maharashtra, India',
    },
  });
});

app.use('/api', (_req: Request, res: Response) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
  if (res.headersSent) {
    next(err);
    return;
  }
  if (err instanceof SyntaxError && 'body' in err) {
    res.status(400).json({ error: 'Invalid JSON request body.' });
    return;
  }
  const status = typeof (err as { status?: unknown })?.status === 'number' ? (err as { status: number }).status : 500;
  if (status >= 400 && status < 500) {
    res.status(status).json({ error: status === 413 ? 'Request payload too large.' : 'Invalid request.' });
    return;
  }
  console.error('Unhandled API error:', req.method, req.originalUrl, err);
  res.status(500).json({ error: 'Internal server error.' });
});

async function startServer() {
  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`ParkEase server running at http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
