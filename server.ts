import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import type { Request, Response } from 'express';
import { db, logActivity } from './server/db.ts';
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

const PORT = Number(process.env.PORT || 3000);
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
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
    start = new Date(now.getTime() + 15 * 60 * 1000);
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
  for (const s of slots) {
    const busy = s.status !== 'available' || isSlotBookedInWindow(s.id, startIso, endIso);
    if (!busy) {
      availableCount += 1;
      if (s.slot_type === 'ev') evCount += 1;
    }
  }

  let amenities: string[] = [];
  try {
    amenities = JSON.parse(String(row.amenities || '[]'));
  } catch {
    amenities = [];
  }

  return {
    ...row,
    amenities,
    is_active: Boolean(row.is_active),
    total_slots: slots.length,
    available_slots: availableCount,
    available_ev_slots: evCount,
  };
}

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));

app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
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
      .get(email) as { id: string; role: UserRole; status: string } | undefined;

    if (!adminUser) {
      const id = `usr_admin_${crypto.randomUUID().slice(0, 8)}`;
      const now = new Date().toISOString();
      db.prepare(
        `INSERT INTO users (id, name, email, password_hash, role, phone, vehicle_plate, vehicle_model, status, created_at)
         VALUES (?, ?, ?, 'ENV_MANAGED', 'admin', '', '', '', 'active', ?)`,
      ).run(id, 'System Administrator', email, now);
      adminUser = db
        .prepare('SELECT id, name, email, role, phone, vehicle_plate, vehicle_model, status, created_at FROM users WHERE id = ?')
        .get(id) as { id: string; role: UserRole; status: string };
    } else if (adminUser.role !== 'admin') {
      res.status(403).json({ error: 'This email belongs to a non-administrator account.' });
      return;
    }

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

  db.prepare(
    `INSERT INTO users (id, name, email, password_hash, role, phone, vehicle_plate, vehicle_model, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', ?)`,
  ).run(id, name, email, passwordHash, roleRaw, phone, vehiclePlate, vehicleModel, now);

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

// ==================== OPENSTREETMAP GEOCODER PROXY ====================
app.get('/api/geocode', async (req: Request, res: Response) => {
  const q = cleanString(req.query.q, 140);
  if (q.length < 2) {
    res.status(400).json({ error: 'Search query must be at least 2 characters.' });
    return;
  }

  try {
    const url = new URL('https://nominatim.openstreetmap.org/search');
    url.searchParams.set('format', 'json');
    url.searchParams.set('limit', '5');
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
      results: results.map((r) => ({
        displayName: r.display_name,
        lat: Number(r.lat),
        lng: Number(r.lon),
      })),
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

// ==================== PUBLIC / CUSTOMER LOCATIONS ====================
app.get('/api/locations', optionalAuth, (req: AuthedRequest, res: Response) => {
  const q = cleanString(req.query.q, 100).toLowerCase();
  const city = cleanString(req.query.city, 60).toLowerCase();
  const slotType = cleanString(req.query.slotType, 30).toLowerCase();
  const maxPrice = Number(req.query.maxPrice);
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

  const rows = db
    .prepare(
      `SELECT l.*, u.name AS owner_name
       FROM parking_locations l
       JOIN users u ON l.owner_id = u.id
       WHERE l.is_active = 1 AND l.approval_status = 'approved'
       ORDER BY l.created_at DESC`,
    )
    .all() as Array<Record<string, unknown>>;

  let enriched = rows.map((r) => {
    const loc = buildLocationWithStats(r, startIso, endIso);
    if (hasCoords) {
      loc.distance_km = haversineKm(nearLat, nearLng, Number(loc.latitude), Number(loc.longitude));
    }
    return loc;
  });

  if (city) {
    enriched = enriched.filter((loc) => String(loc.city).toLowerCase().includes(city));
  }
  if (!Number.isNaN(maxPrice) && maxPrice > 0) {
    enriched = enriched.filter((loc) => Number(loc.price_per_hour) <= maxPrice);
  }
  if (slotType && slotType !== 'all') {
    const matchingLocationIds = new Set(
      (
        db
          .prepare("SELECT DISTINCT location_id FROM parking_slots WHERE slot_type = ? AND status = 'available'")
          .all(slotType) as Array<{ location_id: string }>
      ).map((r) => r.location_id),
    );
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
      // When map geocoded an area without an exact text match, show nearest available facilities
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

app.get('/api/locations/:id', optionalAuth, (req: AuthedRequest, res: Response) => {
  const id = cleanString(req.params.id, 80);
  const window = parseWindow(req.query.startTime, req.query.endTime);
  const startIso = window ? window.startIso : new Date().toISOString();
  const endIso = window ? window.endIso : new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();

  const row = db
    .prepare(
      `SELECT l.*, u.name AS owner_name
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
    const booked = isSlotBookedInWindow(String(slot.id), startIso, endIso);
    const isAvailable = slot.status === 'available' && !booked;
    return {
      ...slot,
      is_booked_in_window: booked,
      is_available_in_window: isAvailable,
    };
  });

  const location = buildLocationWithStats(row, startIso, endIso);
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
  const serviceFee = Number((baseAmount * 0.08).toFixed(2));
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
        `SELECT s.*, l.name AS location_name, l.is_active, l.approval_status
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
    const serviceFee = Number((baseAmount * 0.08).toFixed(2));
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
      `SELECT b.*, l.owner_id
       FROM bookings b
       JOIN parking_locations l ON b.location_id = l.id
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

  const booking = db.prepare('SELECT * FROM bookings WHERE id = ?').get(bookingId) as Record<string, unknown> | undefined;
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

  const booking = db.prepare('SELECT * FROM bookings WHERE id = ?').get(bookingId) as Record<string, unknown> | undefined;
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

  res.json({
    stats: {
      totalLocations: enrichedLocations.length,
      totalSlots,
      availableSlots,
      occupancyRate: totalSlots > 0 ? Math.round(((totalSlots - availableSlots) / totalSlots) * 100) : 0,
      activeBookings: activeBookingsCount,
      totalBookings: bookings.length,
      totalEarnings: Number(totalRevenue.toFixed(2)),
    },
    revenueSeries: Array.from(dailyMap.entries()).map(([date, amount]) => ({ date, amount })),
    locations: enrichedLocations,
    bookings,
  });
});

app.post('/api/owner/locations', requireAuth, requireRole('owner', 'admin'), (req: AuthedRequest, res: Response) => {
  const user = req.user!;
  const name = cleanString(req.body?.name, 100);
  const address = cleanString(req.body?.address, 140);
  const city = cleanString(req.body?.city, 60);
  const description = cleanString(req.body?.description, 400);
  const latitude = Number(req.body?.latitude);
  const longitude = Number(req.body?.longitude);
  const pricePerHour = Number(req.body?.price_per_hour);
  const openHours = cleanString(req.body?.open_hours, 40) || '24/7';
  const rawImg = cleanString(req.body?.image_url, 200);
  const imageUrl = ALLOWED_IMAGE_PATHS.has(rawImg)
    ? rawImg
    : '/src/assets/images/real_guwahati_multilevel.jpg';

  const amenitiesInput = Array.isArray(req.body?.amenities) ? req.body.amenities : [];
  const amenities = amenitiesInput
    .filter((a: unknown): a is string => typeof a === 'string')
    .map((a: string) => a.trim().slice(0, 40))
    .filter(Boolean)
    .slice(0, 8);

  if (name.length < 3 || address.length < 3 || city.length < 2) {
    res.status(400).json({ error: 'Name, address, and city are required.' });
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
  const id = `loc_${crypto.randomUUID().slice(0, 10)}`;
  const now = new Date().toISOString();

  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare(
      `INSERT INTO parking_locations (
        id, owner_id, name, address, city, description, latitude, longitude,
        price_per_hour, image_url, amenities, open_hours, is_active, approval_status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'approved', ?, ?)`,
    ).run(
      id,
      user.id,
      name,
      address,
      city,
      description || `${name} smart parking facility at ${address}, ${city}.`,
      latitude,
      longitude,
      Number(pricePerHour.toFixed(2)),
      imageUrl,
      JSON.stringify(amenities),
      openHours,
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
  const isActive = req.body?.is_active !== undefined ? (req.body.is_active ? 1 : 0) : Number(existing.is_active);

  if (name.length < 3 || Number.isNaN(pricePerHour) || pricePerHour < 1 || pricePerHour > 5000) {
    res.status(400).json({ error: 'Invalid location name or hourly price.' });
    return;
  }

  const now = new Date().toISOString();
  db.prepare(
    `UPDATE parking_locations
     SET name = ?, address = ?, city = ?, description = ?, price_per_hour = ?, open_hours = ?, is_active = ?, updated_at = ?
     WHERE id = ?`,
  ).run(name, address, city, description, Number(pricePerHour.toFixed(2)), openHours, isActive, now, id);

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

  res.json({
    stats: {
      customersCount: users.filter((u) => u.role === 'customer').length,
      ownersCount: users.filter((u) => u.role === 'owner').length,
      locationsCount: locations.length,
      totalSlots: totalSlotsRow.count,
      totalBookings: bookings.length,
      confirmedBookings: bookings.filter((b) => ['confirmed', 'active', 'completed'].includes(String(b.status))).length,
      grossRevenue: Number(totalRevenue.toFixed(2)),
      platformFees: Number(platformFees.toFixed(2)),
    },
    revenueSeries: Array.from(dailyMap.entries()).map(([date, amount]) => ({ date, amount })),
    locationRevenue: Array.from(revenueByLocationMap.entries()).map(([name, amount]) => ({ name, amount })),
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
  const isActive = req.body?.is_active !== undefined ? (req.body.is_active ? 1 : 0) : Number(existing.is_active);

  if (!['approved', 'pending', 'suspended'].includes(approvalStatus)) {
    res.status(400).json({ error: 'Invalid approval status.' });
    return;
  }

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
    `Updated facility "${existing.name}" (approval=${approvalStatus}, active=${Boolean(isActive)}).`,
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
      `SELECT b.*, l.name AS location_name, l.city AS location_city, s.slot_code, s.slot_type,
              u.name AS customer_name, u.email AS customer_email
       FROM bookings b
       JOIN parking_locations l ON b.location_id = l.id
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
      `SELECT b.*, l.name AS location_name, l.city AS location_city, s.slot_code, s.slot_type,
              u.name AS customer_name, u.email AS customer_email
       FROM bookings b
       JOIN parking_locations l ON b.location_id = l.id
       JOIN parking_slots s ON b.slot_id = s.id
       JOIN users u ON b.customer_id = u.id
       WHERE b.id = ?`,
    )
    .get(id);
  res.json({ booking: updated });
});

app.get('/api/admin/activity', requireAuth, requireRole('admin'), (_req: AuthedRequest, res: Response) => {
  const logs = db.prepare('SELECT * FROM activity_logs ORDER BY created_at DESC LIMIT 60').all();
  res.json({ logs });
});

app.use('/api', (_req: Request, res: Response) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: { middlewareMode: true },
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

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ParkEase server running at http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
