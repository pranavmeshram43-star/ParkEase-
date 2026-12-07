import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import { db } from './db.ts';
import {
  isVehicleCompatible,
  isWithinNagpurBounds,
  resolveTimeWindow,
  type RecommendedLocation,
} from './recommendation.ts';

export const COPILOT_MODEL = 'gemini-3.1-flash-lite';
export const MAX_MESSAGE_LENGTH = 500;
export const MAX_HISTORY_TURNS = 4;
export const MAX_HISTORY_TEXT_LENGTH = 320;
export const GEMINI_TIMEOUT_MS = 15_000;

export interface CopilotHistoryItem {
  role: 'user' | 'model';
  text: string;
}

export interface CopilotSearchContext {
  vehicleType?: 'all' | '2w' | '4w';
  maxBudget?: number;
  evRequired?: boolean;
  coveredRequired?: boolean;
  startTime?: string;
  endTime?: string;
  date?: string;
}

export interface CopilotChatRequest {
  role: 'customer' | 'owner' | 'admin';
  message: string;
  history?: CopilotHistoryItem[];
  context?: CopilotSearchContext;
}

export interface CopilotChatResponse {
  reply: string;
  matchedFacilities: RecommendedLocation[];
  followUpSuggestions: string[];
  window: { startTime: string; endTime: string };
  model: string;
  groundedFacilityCount: number;
}

export interface CopilotStreamCallbacks {
  onChunk: (delta: string) => void;
}

export class CopilotError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

// Sliding-window in-memory rate limiter per user and IP
const userRequestTimestamps = new Map<string, number[]>();
const ipRequestTimestamps = new Map<string, number[]>();
const RATE_LIMIT_WINDOW_MS = 60_000;
const USER_MAX_REQUESTS_PER_WINDOW = 12;
const IP_MAX_REQUESTS_PER_WINDOW = 30;

export function checkCopilotRateLimit(userId: string, ip: string | undefined): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const cutoff = now - RATE_LIMIT_WINDOW_MS;

  const cleanAndCheck = (store: Map<string, number[]>, key: string, max: number) => {
    const recent = (store.get(key) || []).filter((ts) => ts > cutoff);
    if (recent.length >= max) {
      const oldest = recent[0] ?? now;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + RATE_LIMIT_WINDOW_MS - now) / 1000));
      store.set(key, recent);
      return { allowed: false, retryAfterSec };
    }
    recent.push(now);
    store.set(key, recent);
    return { allowed: true, retryAfterSec: 0 };
  };

  const userRes = cleanAndCheck(userRequestTimestamps, userId, USER_MAX_REQUESTS_PER_WINDOW);
  if (!userRes.allowed) return userRes;

  if (ip) {
    const ipRes = cleanAndCheck(ipRequestTimestamps, ip, IP_MAX_REQUESTS_PER_WINDOW);
    if (!ipRes.allowed) return ipRes;
  }

  return { allowed: true, retryAfterSec: 0 };
}

export function isGeminiConfigured(): boolean {
  const key = (process.env.GEMINI_API_KEY || '').trim();
  return Boolean(key && key !== 'MY_GEMINI_API_KEY');
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new CopilotError(
      503,
      'AI_NOT_CONFIGURED',
      'Gemini AI Copilot is not configured on the server. Please set GEMINI_API_KEY in Settings > Secrets.',
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

const KNOWN_NAGPUR_ZONES = [
  'sitabuldi',
  'zero mile',
  'dharampeth',
  'shankar nagar',
  'mihan',
  'airport',
  'wadi',
  'sadar',
  'civil lines',
  'wardha',
  'hingna',
  'it park',
  'kamptee',
  'ramdaspeth',
  'mate square',
  'ambazari',
  'vca',
  'station',
  'railway',
] as const;

const NON_NAGPUR_CITIES = [
  'mumbai',
  'pune',
  'delhi',
  'new delhi',
  'bengaluru',
  'bangalore',
  'hyderabad',
  'chennai',
  'kolkata',
  'ahmedabad',
  'jaipur',
  'surat',
  'indore',
  'nashik',
  'bhopal',
  'thane',
  'noida',
  'gurgaon',
  'gurugram',
] as const;

interface MessageHints {
  vehicleType: 'all' | '2w' | '4w';
  maxBudget?: number;
  evRequired: boolean;
  coveredRequired: boolean;
  matchedZones: string[];
  wantsCheapest: boolean;
  wantsAvailability: boolean;
  isOtherCity: boolean;
  isSimpleGreeting: boolean;
}

function extractHintsFromMessage(message: string, context?: CopilotSearchContext): MessageHints {
  const lower = message.toLowerCase().trim();

  let vehicleType: 'all' | '2w' | '4w' = context?.vehicleType || 'all';
  if (vehicleType === 'all') {
    if (/\b(2w|two[- ]?wheeler|bike|scooter|motorcycle)\b/i.test(lower)) {
      vehicleType = '2w';
    } else if (/\b(4w|four[- ]?wheeler|car|suv|sedan|hatchback)\b/i.test(lower)) {
      vehicleType = '4w';
    }
  }

  let maxBudget = context?.maxBudget;
  if (maxBudget === undefined) {
    const budgetMatch = lower.match(
      /(?:under|below|max|budget|within|less than|upto|up to)\s*(?:rs\.?|inr|₹)?\s*(\d{1,4})/i,
    );
    if (budgetMatch) {
      const parsed = Number(budgetMatch[1]);
      if (Number.isFinite(parsed) && parsed > 0 && parsed <= 5000) {
        maxBudget = parsed;
      }
    }
  }

  const evRequired = Boolean(context?.evRequired) || /\b(ev|electric|charger|charging)\b/i.test(lower);
  const coveredRequired =
    Boolean(context?.coveredRequired) || /\b(covered|shade|shaded|roof|indoor|basement|canopy)\b/i.test(lower);

  const matchedZones = KNOWN_NAGPUR_ZONES.filter((z) => lower.includes(z));
  const wantsCheapest = /\b(cheap|cheapest|lowest|budget|affordable|minimum|min\s*price|least\s*expensive)\b/i.test(lower);
  const wantsAvailability = /\b(open|available|availability|slots?|bays?|vacant|free|right now)\b/i.test(lower);

  const mentionsOtherCity = NON_NAGPUR_CITIES.some((c) => new RegExp(`\\b${c}\\b`, 'i').test(lower));
  const mentionsNagpur = lower.includes('nagpur') || matchedZones.length > 0;
  const isOtherCity = mentionsOtherCity && !mentionsNagpur;

  const isSimpleGreeting =
    /^(hi|hello|hey|good\s*(morning|afternoon|evening)|thanks?|thank you|help|who are you|what can you do)[!?. ]*$/i.test(
      lower,
    );

  return {
    vehicleType,
    maxBudget,
    evRequired,
    coveredRequired,
    matchedZones,
    wantsCheapest,
    wantsAvailability,
    isOtherCity,
    isSimpleGreeting,
  };
}

function parseJsonStringArray(raw: unknown): string[] {
  if (typeof raw !== 'string' || !raw.trim()) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string' && x.trim().length > 0) : [];
  } catch {
    return [];
  }
}

interface ParkingSummary {
  city: string;
  window: { startTime: string; endTime: string };
  totalApprovedFacilities: number;
  facilitiesWithOpenSlots: number;
  totalOpenSlots: number;
  evReadyFacilities: number;
  coveredFacilities: number;
  minHourlyRateInr: number | null;
  maxHourlyRateInr: number | null;
}

interface NagpurParkingSnapshot {
  facilities: RecommendedLocation[];
  byId: Map<string, RecommendedLocation>;
  summary: ParkingSummary;
}

/**
 * Single batched SQLite read (3 flat queries total, zero N+1 loops) for live Nagpur parking availability.
 */
function fetchNagpurParkingSnapshot(startIso: string, endIso: string): NagpurParkingSnapshot {
  const locationRows = db
    .prepare(
      `SELECT l.*, u.name AS owner_name
       FROM parking_locations l
       JOIN users u ON l.owner_id = u.id
       WHERE l.is_active = 1
         AND l.approval_status = 'approved'
         AND LOWER(l.city) LIKE '%nagpur%'
       ORDER BY l.price_per_hour ASC, l.name ASC`,
    )
    .all() as Array<Record<string, unknown>>;

  const validLocations = locationRows.filter((row) => isWithinNagpurBounds(row.city, row.latitude, row.longitude));

  if (validLocations.length === 0) {
    return {
      facilities: [],
      byId: new Map(),
      summary: {
        city: 'Nagpur, Maharashtra',
        window: { startTime: startIso, endTime: endIso },
        totalApprovedFacilities: 0,
        facilitiesWithOpenSlots: 0,
        totalOpenSlots: 0,
        evReadyFacilities: 0,
        coveredFacilities: 0,
        minHourlyRateInr: null,
        maxHourlyRateInr: null,
      },
    };
  }

  const slotRows = db
    .prepare(
      `SELECT s.id, s.location_id, s.slot_type, s.hourly_rate, s.status
       FROM parking_slots s
       JOIN parking_locations l ON s.location_id = l.id
       WHERE l.is_active = 1
         AND l.approval_status = 'approved'
         AND LOWER(l.city) LIKE '%nagpur%'`,
    )
    .all() as Array<{
    id: string;
    location_id: string;
    slot_type: string;
    hourly_rate: number;
    status: string;
  }>;

  const bookedRows = db
    .prepare(
      `SELECT DISTINCT slot_id
       FROM bookings
       WHERE status IN ('pending_payment', 'confirmed', 'active')
         AND start_time < ?
         AND end_time > ?`,
    )
    .all(endIso, startIso) as Array<{ slot_id: string }>;

  const bookedSlotSet = new Set(bookedRows.map((b) => b.slot_id));

  const slotsByLoc = new Map<
    string,
    Array<{ id: string; slot_type: string; hourly_rate: number; status: string }>
  >();
  for (const s of slotRows) {
    const arr = slotsByLoc.get(s.location_id);
    if (arr) arr.push(s);
    else slotsByLoc.set(s.location_id, [s]);
  }

  const facilities: RecommendedLocation[] = [];
  const byId = new Map<string, RecommendedLocation>();

  let facilitiesWithOpenSlots = 0;
  let totalOpenSlots = 0;
  let evReadyFacilities = 0;
  let coveredFacilities = 0;
  let minRate = Number.POSITIVE_INFINITY;
  let maxRate = 0;

  for (const row of validLocations) {
    const id = String(row.id);
    const locSlots = slotsByLoc.get(id) || [];
    const advertisedPrice = Number(row.price_per_hour);
    minRate = Math.min(minRate, advertisedPrice);
    maxRate = Math.max(maxRate, advertisedPrice);

    let availableCount = 0;
    let bookedCount = 0;
    let availableEvCount = 0;
    let availableCoveredCount = 0;
    let totalCoveredSlots = 0;
    let minAvailableRate = advertisedPrice;
    let hasRateSample = false;

    for (const s of locSlots) {
      if (s.slot_type === 'covered') totalCoveredSlots += 1;
      const booked = bookedSlotSet.has(s.id);
      if (booked) bookedCount += 1;
      if (s.status === 'available' && !booked) {
        availableCount += 1;
        if (s.slot_type === 'ev') availableEvCount += 1;
        if (s.slot_type === 'covered') availableCoveredCount += 1;
        const rate = Number(s.hourly_rate);
        if (!hasRateSample || rate < minAvailableRate) {
          minAvailableRate = rate;
          hasRateSample = true;
        }
      }
    }

    const amenities = parseJsonStringArray(row.amenities);
    const hasCoveredAmenity = amenities.some(
      (a) => a.toLowerCase().includes('cover') || a.toLowerCase().includes('shade') || a.toLowerCase().includes('canopy'),
    );
    const hasEv = availableEvCount > 0;
    const hasCovered =
      availableCoveredCount > 0 || (totalCoveredSlots === 0 && hasCoveredAmenity && availableCount > 0);

    if (availableCount > 0) {
      facilitiesWithOpenSlots += 1;
      totalOpenSlots += availableCount;
      if (hasEv) evReadyFacilities += 1;
      if (hasCovered) coveredFacilities += 1;
    }

    const imageUrls = Array.from(
      new Set([
        ...parseJsonStringArray(row.image_urls),
        ...(typeof row.image_url === 'string' && row.image_url.trim() ? [row.image_url.trim()] : []),
      ]),
    ).slice(0, 8);

    const loc: RecommendedLocation = {
      id,
      owner_id: String(row.owner_id),
      owner_name: String(row.owner_name || 'Partner Owner'),
      name: String(row.name),
      address: String(row.address),
      city: String(row.city),
      description: String(row.description || ''),
      latitude: Number(row.latitude),
      longitude: Number(row.longitude),
      price_per_hour: advertisedPrice,
      effective_min_rate: Number(minAvailableRate.toFixed(2)),
      image_url: imageUrls[0] || '',
      image_urls: imageUrls,
      amenities,
      open_hours: String(row.open_hours || '24/7'),
      vehicle_types: typeof row.vehicle_types === 'string' && row.vehicle_types.trim() ? row.vehicle_types.trim() : '2W & 4W',
      is_active: Boolean(row.is_active),
      is_demo: row.owner_id === 'usr_partner_metro',
      approval_status: String(row.approval_status),
      total_slots: locSlots.length,
      available_slots: availableCount,
      booked_slots: bookedCount,
      available_ev_slots: availableEvCount,
      available_covered_slots: availableCoveredCount,
      has_ev: hasEv,
      has_covered: hasCovered,
      is_saved: false,
      recommendation_score: 0,
      recommendation_reason: '',
      recommendation_reasons: [],
      recommendation_label: 'ParkEase AI',
      created_at: String(row.created_at),
      updated_at: String(row.updated_at),
    };

    facilities.push(loc);
    byId.set(id, loc);
  }

  return {
    facilities,
    byId,
    summary: {
      city: 'Nagpur, Maharashtra',
      window: { startTime: startIso, endTime: endIso },
      totalApprovedFacilities: facilities.length,
      facilitiesWithOpenSlots,
      totalOpenSlots,
      evReadyFacilities,
      coveredFacilities,
      minHourlyRateInr: Number.isFinite(minRate) ? minRate : null,
      maxHourlyRateInr: maxRate > 0 ? maxRate : null,
    },
  };
}

/**
 * Select only the top relevant facilities (max 8) matching the user's question and filters,
 * instead of serializing the entire SQLite parking inventory to Gemini.
 */
function selectRelevantFacilities(allFacilities: RecommendedLocation[], hints: MessageHints): RecommendedLocation[] {
  if (hints.isOtherCity) {
    return [];
  }

  if (hints.isSimpleGreeting) {
    return allFacilities
      .filter((f) => f.available_slots > 0)
      .sort((a, b) => b.available_slots - a.available_slots)
      .slice(0, 3);
  }

  let pool = allFacilities.filter((loc) => {
    if (!isVehicleCompatible(loc.vehicle_types, hints.vehicleType)) return false;
    if (hints.maxBudget !== undefined && loc.price_per_hour > hints.maxBudget) return false;
    if (hints.evRequired && Number(loc.available_ev_slots || 0) <= 0) return false;
    if (hints.coveredRequired && !loc.has_covered) return false;
    return true;
  });

  if (hints.matchedZones.length > 0) {
    const zoneMatches = pool.filter((loc) => {
      const hay = `${loc.name} ${loc.address} ${loc.description}`.toLowerCase();
      return hints.matchedZones.some((z) => hay.includes(z));
    });
    // Keep zone-matched lots (including full ones so Gemini can accurately report if a zone is full)
    pool = zoneMatches;
  } else {
    // Unless user asked specifically about a zone, prefer facilities with open slots
    const openOnly = pool.filter((loc) => loc.available_slots > 0);
    pool = openOnly;
  }

  const scored = [...pool].sort((a, b) => {
    // Open facilities first
    const aOpen = a.available_slots > 0 ? 1 : 0;
    const bOpen = b.available_slots > 0 ? 1 : 0;
    if (bOpen !== aOpen) return bOpen - aOpen;

    if (hints.wantsCheapest) {
      if (a.price_per_hour !== b.price_per_hour) return a.price_per_hour - b.price_per_hour;
      return b.available_slots - a.available_slots;
    }

    // Score zone coverage + availability + price balance
    if (b.available_slots !== a.available_slots) return b.available_slots - a.available_slots;
    return a.price_per_hour - b.price_per_hour;
  });

  return scored.slice(0, 8);
}

function formatCompactFacilityLine(loc: RecommendedLocation): string {
  const flags: string[] = [];
  if (Number(loc.available_ev_slots || 0) > 0) flags.push(`EV:${loc.available_ev_slots}`);
  if (loc.has_covered) {
    flags.push(Number(loc.available_covered_slots || 0) > 0 ? `Covered:${loc.available_covered_slots}` : 'Covered');
  }
  const flagStr = flags.length > 0 ? ` | ${flags.join(',')}` : '';
  return `- ${loc.name} | ${loc.address} | ₹${loc.price_per_hour}/hr | ${loc.available_slots}/${loc.total_slots} open | ${loc.vehicle_types}${flagStr} | ${loc.open_hours}`;
}

function buildOptimizedPrompts(
  input: CopilotChatRequest,
  snapshot: NagpurParkingSnapshot,
  relevant: RecommendedLocation[],
  hints: MessageHints,
) {
  const systemInstruction = [
    'You are ParkEase AI Copilot for Nagpur, Maharashtra parking.',
    'Rules:',
    '- Answer ONLY from the Nagpur Parking Context provided below. Never invent facilities, addresses, prices, or slot counts.',
    '- ParkEase operates ONLY in Nagpur, Maharashtra. For other cities, say ParkEase serves Nagpur only.',
    '- If zero matching facilities or zero open slots are listed, state that no matching live slots are available.',
    '- Never claim to create, modify, or cancel bookings/payments; guide users to "Book Now", "Details", or "My Bookings".',
    '- Reply concisely (2 to 4 crisp sentences or short bullets) citing exact facility names, ₹/hr rates, and open slot counts.',
  ].join('\n');

  const s = snapshot.summary;
  const rateRange =
    s.minHourlyRateInr !== null && s.maxHourlyRateInr !== null ? `₹${s.minHourlyRateInr}–₹${s.maxHourlyRateInr}/hr` : 'N/A';

  const summaryLine = `CitySummary: ${s.totalApprovedFacilities} approved Nagpur hubs (${s.facilitiesWithOpenSlots} open, ${s.totalOpenSlots} free slots, ${s.evReadyFacilities} with EV, ${s.coveredFacilities} covered, rates ${rateRange}).`;

  const facilitiesBlock =
    relevant.length > 0
      ? `MatchingFacilities (${relevant.length}):\n${relevant.map(formatCompactFacilityLine).join('\n')}`
      : hints.isOtherCity
        ? 'MatchingFacilities: None (user asked about a non-Nagpur city).'
        : 'MatchingFacilities: None matching the requested filters.';

  const safeHistory = (input.history || [])
    .slice(-MAX_HISTORY_TURNS)
    .map((h) => `${h.role === 'user' ? 'User' : 'Assistant'}: ${h.text.slice(0, MAX_HISTORY_TEXT_LENGTH)}`)
    .join('\n');

  const userTurnPrompt = [
    `Role: ${input.role}`,
    summaryLine,
    facilitiesBlock,
    safeHistory ? `RecentChat:\n${safeHistory}` : '',
    `Question: ${input.message}`,
  ]
    .filter(Boolean)
    .join('\n\n');

  return { systemInstruction, userTurnPrompt };
}

function resolveVerifiedFacilityCards(
  replyText: string,
  relevant: RecommendedLocation[],
  hints: MessageHints,
): RecommendedLocation[] {
  if (hints.isOtherCity || hints.isSimpleGreeting || relevant.length === 0) {
    return [];
  }

  const lowerReply = replyText.toLowerCase();
  const openRelevant = relevant.filter((f) => f.available_slots > 0);
  if (openRelevant.length === 0) return [];

  // Prioritize facilities explicitly mentioned in Gemini's reply
  const mentioned = openRelevant.filter((loc) => lowerReply.includes(loc.name.toLowerCase()));
  if (mentioned.length > 0) {
    return mentioned.slice(0, 4);
  }

  // Do not attach fallback cards if Gemini explicitly explained nothing matched
  if (/(no matching|no available|zero available|none available|currently full|only serves nagpur)/i.test(lowerReply)) {
    return [];
  }

  return openRelevant.slice(0, 4);
}

function buildFollowUpSuggestions(hints: MessageHints, role: CopilotChatRequest['role']): string[] {
  if (hints.isOtherCity) {
    return [
      'Show top open parking hubs in Sitabuldi, Nagpur',
      'Which Nagpur hubs have EV charging open right now?',
      'Find cheapest 4-wheeler parking in Nagpur',
    ];
  }
  if (role === 'owner') {
    return [
      'Compare Sitabuldi and MIHAN hourly rates',
      'Which Nagpur hubs have EV bays open now?',
      'List covered parking facilities in Nagpur',
    ];
  }
  if (role === 'admin') {
    return [
      'Summarize current Nagpur parking rate range',
      'Which hubs currently have open EV slots?',
      'Show lowest-cost open parking in Nagpur',
    ];
  }

  const out: string[] = [];
  if (!hints.evRequired) out.push('Which nearby hubs have EV charging open?');
  if (!hints.coveredRequired) out.push('Show covered parking options under ₹50/hr');
  if (hints.vehicleType !== '2w') out.push('Any 2-wheeler slots open near Dharampeth?');
  if (out.length < 3) out.push('Compare Sitabuldi and MIHAN parking rates');
  return out.slice(0, 3);
}

const FALLBACK_COPILOT_MODEL = 'gemini-4-hydrogen';
const RESILIENT_FLASH_LITE_MODEL = 'gemini-3.5-flash-lite';
const RESILIENT_FLASH_PREVIEW_MODEL = 'gemini-3-flash-preview';

function classifyGeminiError(err: unknown): CopilotError {
  if (err instanceof CopilotError) return err;

  const rawMsg = err instanceof Error ? err.message : String(err || '');
  const errName = err instanceof Error ? err.name : '';
  const upper = rawMsg.toUpperCase();
  const statusCode = typeof (err as { status?: unknown })?.status === 'number' ? (err as { status: number }).status : 0;

  if (errName === 'AbortError' || errName === 'TimeoutError' || upper.includes('TIMED OUT') || upper.includes('TIMEOUT')) {
    return new CopilotError(
      504,
      'AI_TIMEOUT',
      'Gemini AI took too long to respond. Please try a shorter question.',
    );
  }

  if (
    statusCode === 401 ||
    statusCode === 403 ||
    upper.includes('API_KEY_INVALID') ||
    upper.includes('PERMISSION_DENIED') ||
    upper.includes('API KEY NOT VALID')
  ) {
    return new CopilotError(
      502,
      'AI_AUTH_ERROR',
      'Gemini API authentication failed. Please verify GEMINI_API_KEY in Settings > Secrets.',
    );
  }

  if (statusCode === 429 || upper.includes('RESOURCE_EXHAUSTED') || upper.includes('QUOTA') || upper.includes('RATE LIMIT')) {
    return new CopilotError(
      429,
      'AI_RATE_LIMIT',
      'Gemini AI rate limit reached. Please wait a few moments before asking again.',
    );
  }

  if (
    statusCode === 503 ||
    upper.includes('"STATUS":"UNAVAILABLE"') ||
    upper.includes('UNAVAILABLE') ||
    upper.includes('HIGH DEMAND') ||
    upper.includes('OVERLOADED')
  ) {
    return new CopilotError(
      503,
      'AI_TEMPORARILY_UNAVAILABLE',
      'Gemini AI is currently experiencing high demand. Please try again in a few moments.',
    );
  }

  if (statusCode === 404 || upper.includes('NOT_FOUND')) {
    return new CopilotError(502, 'AI_MODEL_ERROR', 'Configured Gemini model is currently unavailable.');
  }

  return new CopilotError(
    502,
    'AI_UPSTREAM_ERROR',
    'Gemini AI Copilot is temporarily unable to respond. Please try again in a moment.',
  );
}

function isTransientUpstreamFailure(err: unknown): boolean {
  const statusCode = typeof (err as { status?: unknown })?.status === 'number' ? (err as { status: number }).status : 0;
  const errName = err instanceof Error ? err.name : '';
  const upper = (err instanceof Error ? err.message : String(err || '')).toUpperCase();

  // Never retry auth, bad request, timeout/abort, quota, or rate-limit errors
  if (errName === 'AbortError' || errName === 'TimeoutError') return false;
  if ([400, 401, 403, 429].includes(statusCode)) return false;
  if (
    upper.includes('API_KEY_INVALID') ||
    upper.includes('PERMISSION_DENIED') ||
    upper.includes('RESOURCE_EXHAUSTED') ||
    upper.includes('QUOTA') ||
    upper.includes('RATE LIMIT')
  ) {
    return false;
  }

  return (
    statusCode === 503 ||
    statusCode === 500 ||
    statusCode === 502 ||
    statusCode === 504 ||
    statusCode === 404 ||
    upper.includes('UNAVAILABLE') ||
    upper.includes('HIGH DEMAND') ||
    upper.includes('ECONNRESET') ||
    upper.includes('ETIMEDOUT') ||
    upper.includes('FETCH FAILED')
  );
}

async function waitWithAbort(ms: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) return;
  await new Promise<void>((resolve) => {
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      resolve();
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

function createTimedSignal(externalSignal?: AbortSignal): { signal: AbortSignal; cleanup: () => void } {
  const timeoutSignal = AbortSignal.timeout(GEMINI_TIMEOUT_MS);
  if (!externalSignal) {
    return { signal: timeoutSignal, cleanup: () => {} };
  }
  const combined = AbortSignal.any([externalSignal, timeoutSignal]);
  return { signal: combined, cleanup: () => {} };
}

const MODEL_ATTEMPTS: Array<{ model: string; thinkingLevel?: ThinkingLevel; delayMs: number }> = [
  { model: COPILOT_MODEL, thinkingLevel: ThinkingLevel.MINIMAL, delayMs: 0 },
  { model: RESILIENT_FLASH_LITE_MODEL, delayMs: 0 },
  { model: RESILIENT_FLASH_PREVIEW_MODEL, thinkingLevel: ThinkingLevel.MINIMAL, delayMs: 0 },
  { model: FALLBACK_COPILOT_MODEL, thinkingLevel: ThinkingLevel.LOW, delayMs: 250 },
];

export async function askParkingCopilot(
  input: CopilotChatRequest,
  externalSignal?: AbortSignal,
): Promise<CopilotChatResponse> {
  const ai = getGeminiClient();

  const windowRes = resolveTimeWindow({
    date: input.context?.date,
    startTime: input.context?.startTime,
    endTime: input.context?.endTime,
  });
  if (windowRes.error) {
    throw new CopilotError(400, 'INVALID_WINDOW', windowRes.error);
  }

  const snapshot = fetchNagpurParkingSnapshot(windowRes.startIso, windowRes.endIso);
  const hints = extractHintsFromMessage(input.message, input.context);
  const relevant = selectRelevantFacilities(snapshot.facilities, hints);
  const { systemInstruction, userTurnPrompt } = buildOptimizedPrompts(input, snapshot, relevant, hints);

  const { signal, cleanup } = createTimedSignal(externalSignal);
  let responseText = '';
  let usedModel = COPILOT_MODEL;
  let lastErr: unknown;

  try {
    for (let i = 0; i < MODEL_ATTEMPTS.length; i++) {
      const attempt = MODEL_ATTEMPTS[i];
      if (attempt.delayMs > 0) {
        await waitWithAbort(attempt.delayMs, signal);
      }
      if (signal.aborted) break;

      try {
        const config: {
          systemInstruction: string;
          thinkingConfig?: { thinkingLevel: ThinkingLevel };
          abortSignal: AbortSignal;
        } = {
          systemInstruction,
          abortSignal: signal,
        };
        if (attempt.thinkingLevel) {
          config.thinkingConfig = { thinkingLevel: attempt.thinkingLevel };
        }

        const response = await ai.models.generateContent({
          model: attempt.model,
          contents: userTurnPrompt,
          config,
        });
        const candidate = (response.text ?? '').trim();
        if (candidate) {
          responseText = candidate;
          usedModel = attempt.model;
          break;
        }
        lastErr = new CopilotError(502, 'AI_EMPTY_RESPONSE', 'Gemini AI returned an empty response. Please try again.');
      } catch (err) {
        lastErr = err;
        if (externalSignal?.aborted) {
          throw new CopilotError(499, 'CLIENT_ABORTED', 'Request cancelled.');
        }
        if (i < MODEL_ATTEMPTS.length - 1 && isTransientUpstreamFailure(err) && !signal.aborted) {
          continue;
        }
        const classified = classifyGeminiError(err);
        const logFn = classified.status === 503 || classified.status === 429 ? console.warn : console.error;
        logFn('Gemini Copilot notice:', classified.code, classified.status);
        throw classified;
      }
    }
  } finally {
    cleanup();
  }

  if (!responseText) {
    if (externalSignal?.aborted) {
      throw new CopilotError(499, 'CLIENT_ABORTED', 'Request cancelled.');
    }
    const classified = classifyGeminiError(lastErr || new CopilotError(502, 'AI_EMPTY_RESPONSE', 'Gemini AI returned an empty response. Please try again.'));
    const logFn = classified.status === 503 || classified.status === 429 ? console.warn : console.error;
    logFn('Gemini Copilot exhausted transient retries:', classified.code, classified.status);
    throw classified;
  }

  return {
    reply: responseText,
    matchedFacilities: resolveVerifiedFacilityCards(responseText, relevant, hints),
    followUpSuggestions: buildFollowUpSuggestions(hints, input.role),
    window: { startTime: windowRes.startIso, endTime: windowRes.endIso },
    model: usedModel,
    groundedFacilityCount: snapshot.summary.totalApprovedFacilities,
  };
}

export async function streamParkingCopilot(
  input: CopilotChatRequest,
  callbacks: CopilotStreamCallbacks,
  externalSignal?: AbortSignal,
): Promise<CopilotChatResponse> {
  const ai = getGeminiClient();

  const windowRes = resolveTimeWindow({
    date: input.context?.date,
    startTime: input.context?.startTime,
    endTime: input.context?.endTime,
  });
  if (windowRes.error) {
    throw new CopilotError(400, 'INVALID_WINDOW', windowRes.error);
  }

  const snapshot = fetchNagpurParkingSnapshot(windowRes.startIso, windowRes.endIso);
  const hints = extractHintsFromMessage(input.message, input.context);
  const relevant = selectRelevantFacilities(snapshot.facilities, hints);
  const { systemInstruction, userTurnPrompt } = buildOptimizedPrompts(input, snapshot, relevant, hints);

  const { signal, cleanup } = createTimedSignal(externalSignal);
  let fullReply = '';
  let usedModel = COPILOT_MODEL;
  let hasEmittedChunk = false;
  let lastErr: unknown;

  try {
    for (let i = 0; i < MODEL_ATTEMPTS.length; i++) {
      const attempt = MODEL_ATTEMPTS[i];
      if (attempt.delayMs > 0) {
        await waitWithAbort(attempt.delayMs, signal);
      }
      if (signal.aborted) break;

      try {
        const config: {
          systemInstruction: string;
          thinkingConfig?: { thinkingLevel: ThinkingLevel };
          abortSignal: AbortSignal;
        } = {
          systemInstruction,
          abortSignal: signal,
        };
        if (attempt.thinkingLevel) {
          config.thinkingConfig = { thinkingLevel: attempt.thinkingLevel };
        }

        const stream = await ai.models.generateContentStream({
          model: attempt.model,
          contents: userTurnPrompt,
          config,
        });

        for await (const chunk of stream) {
          if (signal.aborted) break;
          const delta = chunk.text ?? '';
          if (delta) {
            hasEmittedChunk = true;
            fullReply += delta;
            callbacks.onChunk(delta);
          }
        }

        if (fullReply.trim()) {
          usedModel = attempt.model;
          break;
        }
        lastErr = new CopilotError(502, 'AI_EMPTY_RESPONSE', 'Gemini AI returned an empty response. Please try again.');
        if (hasEmittedChunk) break;
      } catch (err) {
        lastErr = err;
        if (externalSignal?.aborted) {
          throw new CopilotError(499, 'CLIENT_ABORTED', 'Request cancelled.');
        }
        // Only retry/fallback before any chunk has been streamed, and only on transient 503/500/network failures
        if (!hasEmittedChunk && i < MODEL_ATTEMPTS.length - 1 && isTransientUpstreamFailure(err) && !signal.aborted) {
          continue;
        }
        const classified = classifyGeminiError(err);
        const logFn = classified.status === 503 || classified.status === 429 ? console.warn : console.error;
        logFn('Gemini Copilot stream notice:', classified.code, classified.status);
        throw classified;
      }
    }
  } finally {
    cleanup();
  }

  const trimmedReply = fullReply.trim();
  if (!trimmedReply) {
    if (externalSignal?.aborted) {
      throw new CopilotError(499, 'CLIENT_ABORTED', 'Request cancelled.');
    }
    const classified = classifyGeminiError(lastErr || new CopilotError(502, 'AI_EMPTY_RESPONSE', 'Gemini AI returned an empty response. Please try again.'));
    const logFn = classified.status === 503 || classified.status === 429 ? console.warn : console.error;
    logFn('Gemini Copilot stream exhausted transient retries:', classified.code, classified.status);
    throw classified;
  }

  return {
    reply: trimmedReply,
    matchedFacilities: resolveVerifiedFacilityCards(trimmedReply, relevant, hints),
    followUpSuggestions: buildFollowUpSuggestions(hints, input.role),
    window: { startTime: windowRes.startIso, endTime: windowRes.endIso },
    model: usedModel,
    groundedFacilityCount: snapshot.summary.totalApprovedFacilities,
  };
}
