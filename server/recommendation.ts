import { db } from './db.ts';

export const NAGPUR_BOUNDS = {
  minLat: 20.85,
  maxLat: 21.4,
  minLng: 78.8,
  maxLng: 79.35,
} as const;

export interface RecommendationFilters {
  query?: string;
  zone?: string;
  vehicleType?: 'all' | '2w' | '4w';
  maxBudget?: number;
  startIso: string;
  endIso: string;
  evRequired?: boolean;
  coveredRequired?: boolean;
  nearLat?: number;
  nearLng?: number;
  savedIds?: Set<string>;
  limit?: number;
}

export interface RecommendedLocation {
  id: string;
  owner_id: string;
  owner_name: string;
  name: string;
  address: string;
  city: string;
  description: string;
  latitude: number;
  longitude: number;
  price_per_hour: number;
  effective_min_rate: number;
  image_url: string;
  image_urls: string[];
  amenities: string[];
  open_hours: string;
  vehicle_types: string;
  is_active: boolean;
  is_demo: boolean;
  approval_status: string;
  total_slots: number;
  available_slots: number;
  booked_slots: number;
  available_ev_slots: number;
  available_covered_slots: number;
  has_ev: boolean;
  has_covered: boolean;
  distance_km?: number;
  is_saved: boolean;
  recommendation_score: number;
  recommendation_reason: string;
  recommendation_reasons: string[];
  recommendation_label: string;
  created_at: string;
  updated_at: string;
}

export interface RecommendationResult {
  recommendations: RecommendedLocation[];
  totalEligible: number;
  fallbackNearby: boolean;
  window: { startTime: string; endTime: string };
  appliedFilters: {
    query: string;
    zone: string;
    vehicleType: string;
    maxBudget: number | null;
    evRequired: boolean;
    coveredRequired: boolean;
    hasCoordinates: boolean;
  };
  source: 'system_rule_based';
}

interface SlotRow {
  id: string;
  slot_code: string;
  floor: string;
  slot_type: string;
  hourly_rate: number;
  status: string;
}

export function isWithinNagpurBounds(city: unknown, lat: unknown, lng: unknown): boolean {
  const cityStr = typeof city === 'string' ? city.toLowerCase() : '';
  if (!cityStr.includes('nagpur')) return false;
  const latNum = Number(lat);
  const lngNum = Number(lng);
  if (!Number.isFinite(latNum) || !Number.isFinite(lngNum)) return false;
  return (
    latNum >= NAGPUR_BOUNDS.minLat &&
    latNum <= NAGPUR_BOUNDS.maxLat &&
    lngNum >= NAGPUR_BOUNDS.minLng &&
    lngNum <= NAGPUR_BOUNDS.maxLng
  );
}

export function hasReliableCoordinates(lat: unknown, lng: unknown): boolean {
  const latNum = Number(lat);
  const lngNum = Number(lng);
  return (
    Number.isFinite(latNum) &&
    Number.isFinite(lngNum) &&
    latNum >= -90 &&
    latNum <= 90 &&
    lngNum >= -180 &&
    lngNum <= 180
  );
}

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

function parseAmenities(raw: unknown): string[] {
  if (typeof raw !== 'string') return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function parseImageList(row: Record<string, unknown>): string[] {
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

function isSlotBooked(slotId: string, startIso: string, endIso: string): boolean {
  const row = db
    .prepare(
      `SELECT id FROM bookings
       WHERE slot_id = ?
         AND status IN ('pending_payment', 'confirmed', 'active')
         AND start_time < ?
         AND end_time > ?
       LIMIT 1`,
    )
    .get(slotId, endIso, startIso);
  return Boolean(row);
}

export function isVehicleCompatible(facilityVehicleTypes: string, requestedType: 'all' | '2w' | '4w'): boolean {
  if (requestedType === 'all') return true;
  const normalized = (facilityVehicleTypes || '2W & 4W').toLowerCase();
  if (requestedType === '2w') return normalized.includes('2w');
  if (requestedType === '4w') return normalized.includes('4w');
  return true;
}

export function resolveTimeWindow(params: {
  date?: unknown;
  startTime?: unknown;
  endTime?: unknown;
}): { startIso: string; endIso: string; error?: string } {
  const hasStart = typeof params.startTime === 'string' && params.startTime.trim().length > 0;
  const hasEnd = typeof params.endTime === 'string' && params.endTime.trim().length > 0;
  const hasDate = typeof params.date === 'string' && params.date.trim().length > 0;

  if (hasDate) {
    const dateStr = String(params.date).trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
      return { startIso: '', endIso: '', error: 'Date must be in YYYY-MM-DD format.' };
    }
    const checkDate = new Date(`${dateStr}T00:00:00`);
    if (Number.isNaN(checkDate.getTime())) {
      return { startIso: '', endIso: '', error: 'Invalid date provided.' };
    }
  }

  if (hasStart !== hasEnd) {
    return { startIso: '', endIso: '', error: 'Both startTime and endTime are required when specifying a time range.' };
  }

  let start: Date;
  let end: Date;

  if (hasStart && hasEnd) {
    start = new Date(String(params.startTime));
    end = new Date(String(params.endTime));
  } else if (hasDate) {
    const dateStr = String(params.date).trim();
    const todayStr = new Date().toISOString().slice(0, 10);
    if (dateStr === todayStr) {
      start = new Date(Date.now() + 15 * 60 * 1000);
      start.setSeconds(0, 0);
      end = new Date(start.getTime() + 2 * 60 * 60 * 1000);
    } else {
      start = new Date(`${dateStr}T09:00:00`);
      end = new Date(`${dateStr}T11:00:00`);
    }
  } else {
    start = new Date();
    start.setSeconds(0, 0);
    end = new Date(start.getTime() + 2 * 60 * 60 * 1000);
  }

  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return { startIso: '', endIso: '', error: 'Invalid startTime or endTime timestamp.' };
  }

  const diffMs = end.getTime() - start.getTime();
  if (diffMs < 30 * 60 * 1000 || diffMs > 30 * 24 * 60 * 60 * 1000) {
    return { startIso: '', endIso: '', error: 'Booking window must be between 30 minutes and 30 days.' };
  }

  return { startIso: start.toISOString(), endIso: end.toISOString() };
}

export function getSmartRecommendations(filters: RecommendationFilters): RecommendationResult {
  const query = (filters.query || '').trim().toLowerCase();
  const zone = (filters.zone || 'all').trim().toLowerCase();
  const vehicleType = filters.vehicleType || 'all';
  const maxBudget =
    filters.maxBudget !== undefined && Number.isFinite(filters.maxBudget) && filters.maxBudget > 0
      ? filters.maxBudget
      : undefined;
  const evRequired = Boolean(filters.evRequired);
  const coveredRequired = Boolean(filters.coveredRequired);
  const useCoords =
    filters.nearLat !== undefined &&
    filters.nearLng !== undefined &&
    hasReliableCoordinates(filters.nearLat, filters.nearLng);
  const limit = Math.min(Math.max(filters.limit || 6, 1), 100);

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

  interface Candidate {
    loc: Omit<
      RecommendedLocation,
      'recommendation_score' | 'recommendation_reason' | 'recommendation_reasons' | 'recommendation_label'
    >;
    totalCoveredSlots: number;
    hasCoveredAmenity: boolean;
    hasEvAmenity: boolean;
  }

  const eligiblePool: Candidate[] = [];

  for (const row of rows) {
    if (!isWithinNagpurBounds(row.city, row.latitude, row.longitude)) {
      continue;
    }

    const vehicleTypes =
      typeof row.vehicle_types === 'string' && row.vehicle_types.trim() ? row.vehicle_types.trim() : '2W & 4W';
    if (!isVehicleCompatible(vehicleTypes, vehicleType)) {
      continue;
    }

    const advertisedPrice = Number(row.price_per_hour);
    if (maxBudget !== undefined && advertisedPrice > maxBudget) {
      continue;
    }

    const zoneHaystack = `${row.name} ${row.address} ${row.city}`.toLowerCase();
    if (zone && zone !== 'all' && zone !== 'nagpur' && !zoneHaystack.includes(zone)) {
      continue;
    }

    const locationId = String(row.id);
    const slots = db
      .prepare('SELECT id, slot_code, floor, slot_type, hourly_rate, status FROM parking_slots WHERE location_id = ?')
      .all(locationId) as unknown as SlotRow[];

    let availableCount = 0;
    let bookedCount = 0;
    let availableEvCount = 0;
    let availableCoveredCount = 0;
    let totalCoveredSlots = 0;
    let minAvailableRate = advertisedPrice;
    let hasRateSample = false;

    for (const s of slots) {
      if (s.slot_type === 'covered') totalCoveredSlots += 1;
      const booked = isSlotBooked(s.id, filters.startIso, filters.endIso);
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

    // Filter out fully booked / unavailable facilities
    if (availableCount <= 0) {
      continue;
    }

    const amenities = parseAmenities(row.amenities);
    const hasCoveredAmenity = amenities.some(
      (a) => a.toLowerCase().includes('covered') || a.toLowerCase().includes('shade') || a.toLowerCase().includes('canopy'),
    );
    const hasEvAmenity = amenities.some((a) => a.toLowerCase().includes('ev'));

    if (evRequired && availableEvCount <= 0) {
      continue;
    }
    if (coveredRequired) {
      const coveredOk =
        availableCoveredCount > 0 || (totalCoveredSlots === 0 && hasCoveredAmenity && availableCount > 0);
      if (!coveredOk) {
        continue;
      }
    }

    const imageUrls = parseImageList(row);
    const distanceKm = useCoords
      ? haversineKm(filters.nearLat!, filters.nearLng!, Number(row.latitude), Number(row.longitude))
      : undefined;

    eligiblePool.push({
      loc: {
        id: locationId,
        owner_id: String(row.owner_id),
        owner_name: String(row.owner_name || 'Partner Owner'),
        name: String(row.name),
        address: String(row.address),
        city: String(row.city),
        description: String(row.description),
        latitude: Number(row.latitude),
        longitude: Number(row.longitude),
        price_per_hour: advertisedPrice,
        effective_min_rate: Number(minAvailableRate.toFixed(2)),
        image_url: imageUrls[0] || '',
        image_urls: imageUrls,
        amenities,
        open_hours: String(row.open_hours || '24/7'),
        vehicle_types: vehicleTypes,
        is_active: Boolean(row.is_active),
        is_demo: row.owner_id === 'usr_partner_metro',
        approval_status: String(row.approval_status),
        total_slots: slots.length,
        available_slots: availableCount,
        booked_slots: bookedCount,
        available_ev_slots: availableEvCount,
        available_covered_slots: availableCoveredCount,
        has_ev: availableEvCount > 0,
        has_covered: availableCoveredCount > 0 || hasCoveredAmenity,
        distance_km: distanceKm,
        is_saved: Boolean(filters.savedIds?.has(locationId)),
        created_at: String(row.created_at),
        updated_at: String(row.updated_at),
      },
      totalCoveredSlots,
      hasCoveredAmenity,
      hasEvAmenity,
    });
  }

  // Apply text location query filter
  let filteredPool = eligiblePool;
  let fallbackNearby = false;
  if (query) {
    const tokens = query.split(/[\s,]+/).filter(Boolean);
    const textMatched = eligiblePool.filter(({ loc }) => {
      const haystack = `${loc.name} ${loc.address} ${loc.city} ${loc.description}`.toLowerCase();
      return tokens.every((tok) => haystack.includes(tok));
    });

    if (textMatched.length > 0) {
      filteredPool = textMatched;
    } else if (useCoords) {
      fallbackNearby = true;
      filteredPool = eligiblePool;
    } else {
      filteredPool = [];
    }
  }

  if (filteredPool.length === 0) {
    return {
      recommendations: [],
      totalEligible: 0,
      fallbackNearby,
      window: { startTime: filters.startIso, endTime: filters.endIso },
      appliedFilters: {
        query,
        zone,
        vehicleType,
        maxBudget: maxBudget ?? null,
        evRequired,
        coveredRequired,
        hasCoordinates: useCoords,
      },
      source: 'system_rule_based',
    };
  }

  const prices = filteredPool.map((p) => p.loc.price_per_hour);
  const minPrice = Math.min(...prices);
  const maxPrice = Math.max(...prices);
  const maxAvailable = Math.max(...filteredPool.map((p) => p.loc.available_slots), 1);

  const scored: RecommendedLocation[] = filteredPool.map(({ loc }) => {
    // 1. Availability score (0..32)
    const availRatio = loc.available_slots / Math.max(loc.total_slots, 1);
    const relativeCapacity = loc.available_slots / maxAvailable;
    const availScore = availRatio * 18 + relativeCapacity * 14;

    // 2. Price suitability score (0..26)
    let priceScore = 18;
    if (maxBudget !== undefined) {
      const headroom = Math.max(0, (maxBudget - loc.price_per_hour) / Math.max(maxBudget, 1));
      priceScore = 14 + headroom * 12;
    } else if (maxPrice > minPrice) {
      priceScore = 8 + ((maxPrice - loc.price_per_hour) / (maxPrice - minPrice)) * 18;
    }

    // 3. Distance score (0..24 when reliable coords provided)
    let distanceScore = 0;
    if (useCoords && loc.distance_km !== undefined) {
      distanceScore = Math.max(0, 24 - loc.distance_km * 2.4);
    }

    // 4. Vehicle compatibility & requested features (0..18)
    let prefScore = 0;
    const vNorm = loc.vehicle_types.toLowerCase();
    if (vehicleType !== 'all') {
      if ((vehicleType === '2w' && vNorm === '2w only') || (vehicleType === '4w' && vNorm === '4w only')) {
        prefScore += 8;
      } else {
        prefScore += 6;
      }
    } else if (vNorm.includes('2w') && vNorm.includes('4w')) {
      prefScore += 4;
    }

    if (evRequired && loc.available_ev_slots > 0) {
      prefScore += 5;
    } else if (loc.available_ev_slots > 0) {
      prefScore += 2;
    }

    if (coveredRequired && loc.has_covered) {
      prefScore += 5;
    } else if (loc.has_covered) {
      prefScore += 2;
    }

    // Query relevance bonus when query is present
    let queryScore = 0;
    if (query) {
      if (loc.name.toLowerCase().includes(query) || loc.address.toLowerCase().includes(query)) {
        queryScore = 6;
      }
    }

    // Normalize to 100 scale cleanly depending on whether distance was supplied
    const maxPossible = useCoords ? 100 + (query ? 6 : 0) : 76 + (query ? 6 : 0);
    const rawTotal = availScore + priceScore + distanceScore + prefScore + queryScore;
    const normalizedScore = Math.min(99, Math.max(1, Math.round((rawTotal / maxPossible) * 100)));

    // Build explainable rule-based primary reason & factual sub-reasons
    let primaryReason = 'Most available parking slots';
    if (useCoords && loc.distance_km !== undefined && loc.distance_km <= 3.0 && distanceScore >= 16) {
      primaryReason = 'Closest matching parking facility';
    } else if (evRequired && loc.available_ev_slots > 0) {
      primaryReason = 'EV charging available';
    } else if (coveredRequired && loc.has_covered) {
      primaryReason = 'Covered parking available';
    } else if (maxBudget !== undefined && (loc.price_per_hour <= maxBudget * 0.85 || loc.price_per_hour === minPrice)) {
      primaryReason = 'Best match for your budget';
    } else if (vehicleType !== 'all' && prefScore >= 6) {
      primaryReason = 'Best option for your vehicle';
    } else if (loc.available_slots === maxAvailable || availRatio >= 0.75) {
      primaryReason = 'Most available parking slots';
    } else if (loc.price_per_hour === minPrice) {
      primaryReason = 'Best match for your budget';
    }

    const reasons: string[] = [];
    reasons.push(`${loc.available_slots} of ${loc.total_slots} bays open`);
    if (maxBudget !== undefined) {
      reasons.push(`₹${loc.price_per_hour.toFixed(0)}/hr within ₹${maxBudget.toFixed(0)} budget`);
    } else {
      reasons.push(`₹${loc.price_per_hour.toFixed(0)}/hr rate`);
    }
    if (useCoords && loc.distance_km !== undefined) {
      reasons.push(`${loc.distance_km} km away`);
    }
    if (loc.available_ev_slots > 0) {
      reasons.push(`${loc.available_ev_slots} EV charging ${loc.available_ev_slots === 1 ? 'bay' : 'bays'} open`);
    }
    if (loc.has_covered) {
      reasons.push(
        loc.available_covered_slots > 0
          ? `${loc.available_covered_slots} covered ${loc.available_covered_slots === 1 ? 'bay' : 'bays'} open`
          : 'Covered shelter available',
      );
    }

    return {
      ...loc,
      recommendation_score: normalizedScore,
      recommendation_reason: primaryReason,
      recommendation_reasons: reasons.slice(0, 4),
      recommendation_label: 'System Recommendation',
    };
  });

  scored.sort((a, b) => {
    if (b.recommendation_score !== a.recommendation_score) {
      return b.recommendation_score - a.recommendation_score;
    }
    if (useCoords && a.distance_km !== undefined && b.distance_km !== undefined && a.distance_km !== b.distance_km) {
      return a.distance_km - b.distance_km;
    }
    if (b.available_slots !== a.available_slots) {
      return b.available_slots - a.available_slots;
    }
    return a.price_per_hour - b.price_per_hour;
  });

  return {
    recommendations: scored.slice(0, limit),
    totalEligible: scored.length,
    fallbackNearby,
    window: { startTime: filters.startIso, endTime: filters.endIso },
    appliedFilters: {
      query,
      zone,
      vehicleType,
      maxBudget: maxBudget ?? null,
      evRequired,
      coveredRequired,
      hasCoordinates: useCoords,
    },
    source: 'system_rule_based',
  };
}
