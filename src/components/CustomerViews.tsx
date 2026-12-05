import { useEffect, useState, type FormEvent } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  Search,
  MapPin,
  Clock,
  Zap,
  Car,
  CreditCard,
  XCircle,
  CheckCircle2,
  AlertCircle,
  Navigation,
  Heart,
  Umbrella,
  ImageOff,
  Eye,
  CalendarClock,
  History,
  UserCircle,
  Bell,
  Images,
} from 'lucide-react';
import { apiFetch, ApiError } from '../lib/api';
import { ParkingMap } from './ParkingMap';
import { StatusIndicator } from './StatusBadge';
import { Hero3D } from './Hero3D';
import { PopularNagpurHubs, LandingSections } from './LandingSections';
import { FacilityDetailModal } from './FacilityDetailModal';
import { NotificationsPanel } from './NotificationBell';
import type { AppNotification, Booking, ParkingLocation, User } from '../types';

interface ExploreParkingViewProps {
  locations: ParkingLocation[];
  loading: boolean;
  startTime: string;
  endTime: string;
  searchQuery: string;
  slotType: string;
  cityFilter: string;
  vehicleTypeFilter: string;
  fallbackNearby: boolean;
  savedIds: Set<string>;
  onSearchQueryChange: (val: string) => void;
  onNearCoordsChange: (coords: { lat: number; lng: number } | null) => void;
  onSlotTypeChange: (val: string) => void;
  onCityFilterChange: (val: string) => void;
  onVehicleTypeFilterChange: (val: string) => void;
  onWindowChange: (startIso: string, endIso: string) => void;
  onResetFilters: () => void;
  onOpenBooking: (location: ParkingLocation) => void;
  onToggleSave: (locationId: string) => void;
  onListFacilityClick: () => void;
}

const NAGPUR_ZONE_FILTERS = [
  { value: 'all', label: 'All Nagpur (34 Hubs)' },
  { value: 'Sitabuldi', label: 'Central · Sitabuldi & Zero Mile' },
  { value: 'Dharampeth', label: 'West · Dharampeth & Shankar Nagar' },
  { value: 'MIHAN', label: 'South · MIHAN & Airport' },
  { value: 'Wadi', label: 'West · Wadi & Amravati Rd' },
  { value: 'Sadar', label: 'North-Central · Sadar & Civil Lines' },
  { value: 'Wardha', label: 'Wardha Road Corridor' },
  { value: 'Hingna', label: 'Hingna & IT Park' },
  { value: 'Kamptee', label: 'East · Kamptee & Kalamna' },
];

function toLocalInput(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const offset = d.getTimezoneOffset() * 60000;
  return new Date(d.getTime() - offset).toISOString().slice(0, 16);
}

export function ExploreParkingView({
  locations = [],
  loading,
  startTime,
  endTime,
  searchQuery,
  slotType,
  cityFilter,
  vehicleTypeFilter,
  fallbackNearby,
  savedIds,
  onSearchQueryChange,
  onNearCoordsChange,
  onSlotTypeChange,
  onCityFilterChange,
  onVehicleTypeFilterChange,
  onWindowChange,
  onResetFilters,
  onOpenBooking,
  onToggleSave,
  onListFacilityClick,
}: ExploreParkingViewProps) {
  const prefersReduced = useReducedMotion();
  const safeLocations = Array.isArray(locations) ? locations : [];
  const [selectedLocId, setSelectedLocId] = useState<string | null>(safeLocations[0]?.id ?? null);
  const [detailLocation, setDetailLocation] = useState<ParkingLocation | null>(null);
  const [focusCoords, setFocusCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [geoLabel, setGeoLabel] = useState('');
  const [geoSearching, setGeoSearching] = useState(false);
  const [imgErrors, setImgErrors] = useState<Record<string, boolean>>({});
  const [visibleCount, setVisibleCount] = useState(12);

  useEffect(() => {
    if (safeLocations.length > 0 && !safeLocations.some((l) => l.id === selectedLocId)) {
      setSelectedLocId(safeLocations[0].id);
    }
  }, [safeLocations, selectedLocId]);

  useEffect(() => {
    setVisibleCount(12);
  }, [searchQuery, slotType, cityFilter, vehicleTypeFilter]);

  function scrollToElement(id: string) {
    document.getElementById(id)?.scrollIntoView({ behavior: prefersReduced ? 'auto' : 'smooth', block: 'start' });
  }

  function handleSelectHub(hubQuery: string) {
    onNearCoordsChange(null);
    onCityFilterChange('all');
    setGeoLabel('');
    onSearchQueryChange(hubQuery);
    scrollToElement('available-facilities');
  }

  async function handleGeocodeSearch(e: FormEvent) {
    e.preventDefault();
    if (searchQuery.trim().length < 2) return;
    setGeoSearching(true);
    setGeoLabel('');
    try {
      const qWithCity = searchQuery.toLowerCase().includes('nagpur')
        ? searchQuery.trim()
        : `${searchQuery.trim()}, Nagpur, Maharashtra`;
      const res = await apiFetch<{ results: Array<{ displayName: string; lat: number; lng: number }> }>(
        `/api/geocode?q=${encodeURIComponent(qWithCity)}`,
      );
      if (Array.isArray(res?.results) && res.results.length > 0) {
        const first = res.results[0];
        const coords = { lat: first.lat, lng: first.lng };
        setFocusCoords(coords);
        onNearCoordsChange(coords);
        setGeoLabel(first.displayName.split(',').slice(0, 2).join(','));
      }
    } catch {
      // Fall back to local text filtering silently
    } finally {
      setGeoSearching(false);
    }
  }

  return (
    <div className="space-y-16">
      {/* Cinematic Emerald Hero Section */}
      <Hero3D
        locations={safeLocations}
        onExploreClick={() => scrollToElement('smart-search')}
        onQuickHubSelect={handleSelectHub}
        onOwnerPortalClick={onListFacilityClick}
      />

      {/* Smart Parking Search & Filters */}
      <section id="smart-search" className="white-card rounded-2xl p-6 sm:p-8 space-y-5 scroll-mt-24">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-[#0F5C45]">Smart Search</p>
            <h2 className="font-display text-xl sm:text-2xl font-semibold text-[#093C2D] mt-0.5">
              Search Nagpur Parking &amp; Check Live Availability
            </h2>
          </div>
          <span className="text-xs font-mono tabular-nums font-semibold text-[#0F5C45]">
            Nagpur, Maharashtra Only · {safeLocations.length} Matched
          </span>
        </div>

        <form onSubmit={handleGeocodeSearch} className="space-y-4">
          <div className="flex flex-col md:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#0F5C45]/70 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => onSearchQueryChange(e.target.value)}
                placeholder="Search Nagpur locality, street, Metro station or landmark (e.g. Sitabuldi, MIHAN, Dharampeth)..."
                className="w-full rounded-xl border border-[#0F5C45]/20 bg-[#F2F7F5] pl-10 pr-4 py-3 text-sm text-[#093C2D] placeholder:text-[#093C2D]/45 focus:border-[#0F5C45] focus:ring-2 focus:ring-[#F28C28] focus:outline-none transition-colors"
              />
            </div>

            <select
              aria-label="Filter by Nagpur zone"
              value={cityFilter}
              onChange={(e) => {
                onCityFilterChange(e.target.value);
                setFocusCoords(null);
              }}
              className="rounded-xl border border-[#0F5C45]/20 bg-[#F2F7F5] px-3.5 py-3 text-xs font-semibold text-[#093C2D] focus:border-[#0F5C45] focus:outline-none"
            >
              {NAGPUR_ZONE_FILTERS.map((z) => (
                <option key={z.value} value={z.value}>
                  {z.label}
                </option>
              ))}
            </select>

            <button
              type="submit"
              disabled={geoSearching}
              className="inline-flex items-center justify-center gap-2 rounded-xl tangerine-cta px-5 py-3 text-xs whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Navigation className="w-3.5 h-3.5" />
              <span>{geoSearching ? 'Locating...' : 'Locate on Map'}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-center">
            <div className="lg:col-span-6 grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="flex items-center gap-2 rounded-xl border border-[#0F5C45]/20 bg-[#F2F7F5] px-3.5 py-2.5">
                <Clock className="w-3.5 h-3.5 text-[#0F5C45] shrink-0" />
                <span className="text-xs font-semibold text-[#093C2D]/75 shrink-0">From</span>
                <input
                  type="datetime-local"
                  value={toLocalInput(startTime)}
                  onChange={(e) => {
                    if (e.target.value) onWindowChange(new Date(e.target.value).toISOString(), endTime);
                  }}
                  className="w-full bg-transparent text-xs font-mono tabular-nums text-[#093C2D] focus:outline-none"
                />
              </div>
              <div className="flex items-center gap-2 rounded-xl border border-[#0F5C45]/20 bg-[#F2F7F5] px-3.5 py-2.5">
                <Clock className="w-3.5 h-3.5 text-[#0F5C45] shrink-0" />
                <span className="text-xs font-semibold text-[#093C2D]/75 shrink-0">Until</span>
                <input
                  type="datetime-local"
                  value={toLocalInput(endTime)}
                  onChange={(e) => {
                    if (e.target.value) onWindowChange(startTime, new Date(e.target.value).toISOString());
                  }}
                  className="w-full bg-transparent text-xs font-mono tabular-nums text-[#093C2D] focus:outline-none"
                />
              </div>
            </div>

            <div className="lg:col-span-6 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1 p-1 bg-[#E5EFE9] border border-[#0F5C45]/12 rounded-xl">
                {[
                  { id: 'all', label: 'All Bays' },
                  { id: 'ev', label: 'EV Charging' },
                  { id: 'covered', label: 'Covered' },
                  { id: 'accessible', label: 'Accessible' },
                  { id: 'compact', label: 'Compact' },
                ].map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSlotTypeChange(item.id)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      slotType === item.id
                        ? 'bg-[#0F5C45] text-[#FFFFFF]'
                        : 'text-[#093C2D]/80 hover:text-[#0F5C45]'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1 p-1 bg-[#E5EFE9] border border-[#0F5C45]/12 rounded-xl">
                {[
                  { id: 'all', label: 'All Vehicles' },
                  { id: '2w', label: '2W' },
                  { id: '4w', label: '4W' },
                ].map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => onVehicleTypeFilterChange(v.id)}
                    className={`px-2.5 py-1.5 text-xs font-bold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                      vehicleTypeFilter === v.id
                        ? 'bg-[#F28C28] text-[#093C2D]'
                        : 'text-[#093C2D]/80 hover:text-[#0F5C45]'
                    }`}
                  >
                    {v.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </form>

        {(searchQuery || slotType !== 'all' || cityFilter !== 'all' || vehicleTypeFilter !== 'all' || geoLabel) && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#0F5C45]/12 text-xs">
            <span className="text-[#0F5C45] font-mono tabular-nums font-semibold">
              {safeLocations.length} {safeLocations.length === 1 ? 'facility' : 'facilities'} matched
              {geoLabel ? ` · Near ${geoLabel}` : ''}
            </span>
            <button
              type="button"
              onClick={() => {
                setGeoLabel('');
                setFocusCoords(null);
                onResetFilters();
              }}
              className="text-[#093C2D] font-bold underline hover:text-[#0F5C45] cursor-pointer"
            >
              Reset All Filters
            </button>
          </div>
        )}
      </section>

      {/* Popular Nagpur Locations */}
      <PopularNagpurHubs locations={safeLocations} onSelectHub={handleSelectHub} />

      {/* Available Parking Facilities + Interactive Map */}
      <section id="available-facilities" className="space-y-5 scroll-mt-24">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-[#0F5C45]">
              Live Inventory · Sample &amp; Partner Lots
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#093C2D] mt-0.5">
              Available Parking Facilities in Nagpur
            </h2>
          </div>
          <span className="text-xs font-mono tabular-nums font-semibold text-[#0F5C45]">
            Showing {Math.min(visibleCount, safeLocations.length)} of {safeLocations.length}
          </span>
        </div>

        {fallbackNearby && geoLabel && (
          <div className="rounded-xl border border-[#F28C28]/45 bg-[#FEF3E6] px-4 py-3 text-xs text-[#093C2D] flex items-center justify-between gap-3">
            <span>
              No facility directly named &ldquo;{searchQuery}&rdquo; yet—showing nearest Nagpur facilities sorted by distance from {geoLabel}.
            </span>
            <button
              type="button"
              onClick={() => {
                setGeoLabel('');
                setFocusCoords(null);
                onResetFilters();
              }}
              className="font-bold underline shrink-0 cursor-pointer"
            >
              Show All
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          <div className="xl:col-span-7 space-y-4">
            {loading ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="h-84 rounded-2xl border border-[#0F5C45]/12 bg-[#E5EFE9] animate-pulse" />
                ))}
              </div>
            ) : safeLocations.length === 0 ? (
              <div className="white-card rounded-2xl p-10 text-center space-y-3">
                <MapPin className="w-8 h-8 text-[#0F5C45]/45 mx-auto" />
                <div>
                  <h3 className="text-sm font-bold text-[#093C2D]">No Nagpur parking facilities match your filters</h3>
                  <p className="text-xs text-[#093C2D]/70 mt-1">
                    Try another Nagpur locality or reset filters to view all Nagpur hubs.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setGeoLabel('');
                    setFocusCoords(null);
                    onResetFilters();
                  }}
                  className="rounded-xl tangerine-cta px-4 py-2 text-xs cursor-pointer"
                >
                  Reset Search &amp; Filters
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {safeLocations.slice(0, visibleCount).map((loc) => {
                    const isSelected = loc.id === selectedLocId;
                    const hasOpen = loc.available_slots > 0;
                    const gallery =
                      Array.isArray(loc.image_urls) && loc.image_urls.length > 0
                        ? loc.image_urls
                        : loc.image_url
                          ? [loc.image_url]
                          : [];
                    const coverUrl = gallery[0] || '';
                    const hasPhoto = Boolean(coverUrl) && !imgErrors[loc.id];
                    const isSaved = savedIds.has(loc.id) || Boolean(loc.is_saved);
                    const hasEv =
                      Number(loc.available_ev_slots || 0) > 0 ||
                      loc.amenities.some((a) => a.toLowerCase().includes('ev'));
                    const hasCovered = loc.amenities.some(
                      (a) => a.toLowerCase().includes('cover') || a.toLowerCase().includes('shade'),
                    );

                    return (
                      <motion.div
                        key={loc.id}
                        whileHover={prefersReduced ? undefined : { y: -3 }}
                        transition={{ duration: 0.18 }}
                        onClick={() => setSelectedLocId(loc.id)}
                        className={`white-card rounded-2xl overflow-hidden transition-all cursor-pointer flex flex-col ${
                          isSelected ? 'border-[#0F5C45] ring-2 ring-[#F28C28]' : 'hover:border-[#0F5C45]/45'
                        }`}
                      >
                        {/* Facility Photo or Clean Emerald Placeholder */}
                        <div className="relative h-48 bg-[#093C2D] overflow-hidden border-b border-[#0F5C45]/12">
                          {hasPhoto ? (
                            <img
                              src={coverUrl}
                              alt={loc.name}
                              referrerPolicy="no-referrer"
                              onError={() => setImgErrors((prev) => ({ ...prev, [loc.id]: true }))}
                              className="w-full h-full object-cover transition-transform duration-500 hover:scale-[1.03]"
                            />
                          ) : (
                            <div className="w-full h-full flex flex-col items-center justify-center bg-[#093C2D] text-[#FFFFFF]/85 px-4 text-center">
                              <ImageOff className="w-7 h-7 text-[#F28C28]/80 mb-1.5" />
                              <span className="text-xs font-semibold text-[#FFFFFF]">No Owner Photo Uploaded</span>
                              <span className="text-[11px] text-[#FFFFFF]/65 mt-0.5 truncate max-w-full">
                                {loc.address}
                              </span>
                            </div>
                          )}

                          <div className="absolute inset-x-0 bottom-0 h-18 bg-gradient-to-t from-[#093C2D]/95 to-transparent pointer-events-none" />

                          {gallery.length > 1 && (
                            <div className="absolute top-2.5 left-2.5 inline-flex items-center gap-1 rounded-lg bg-[#093C2D]/90 border border-[#FFFFFF]/20 px-2 py-1 text-[10px] font-mono font-semibold text-[#FFFFFF]">
                              <Images className="w-3 h-3 text-[#F28C28]" />
                              <span>{gallery.length} photos</span>
                            </div>
                          )}

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onToggleSave(loc.id);
                            }}
                            aria-label={isSaved ? 'Remove from saved locations' : 'Save parking location'}
                            className={`absolute top-2.5 right-2.5 p-2 rounded-lg border transition-colors cursor-pointer ${
                              isSaved
                                ? 'bg-[#F28C28] border-[#093C2D] text-[#093C2D]'
                                : 'bg-[#093C2D]/85 border-[#FFFFFF]/20 text-[#FFFFFF] hover:border-[#F28C28]'
                            }`}
                          >
                            <Heart className={`w-3.5 h-3.5 ${isSaved ? 'fill-[#093C2D] text-[#093C2D]' : ''}`} />
                          </button>

                          <div className="absolute bottom-2.5 right-3 text-right">
                            <span className="font-mono tabular-nums text-base font-extrabold text-[#F28C28]">
                              ₹{loc.price_per_hour.toFixed(0)}
                            </span>
                            <span className="text-[11px] text-[#FFFFFF]/90">/hr</span>
                          </div>
                        </div>

                        <div className="p-4 flex-1 flex flex-col justify-between gap-3.5">
                          <div>
                            <div className="text-[11px] font-mono text-[#0F5C45] font-semibold mb-0.5">
                              {loc.is_demo ? 'Verified Demo Facility' : 'Partner Owner Listing'}
                            </div>
                            <h3 className="font-display text-base font-semibold text-[#093C2D] leading-snug">
                              {loc.name}
                            </h3>
                            <p className="mt-1 text-xs text-[#093C2D]/75 flex items-center gap-1 flex-wrap">
                              <MapPin className="w-3 h-3 text-[#0F5C45] shrink-0" />
                              <span>{loc.address}, Nagpur</span>
                              {loc.distance_km !== undefined && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-mono tabular-nums font-semibold text-[#0F5C45]">
                                    {loc.distance_km} km
                                  </span>
                                </>
                              )}
                            </p>

                            <div className="mt-3 text-xs flex items-center gap-2 flex-wrap">
                              <span
                                className={`font-bold font-mono tabular-nums ${
                                  hasOpen ? 'text-[#0F5C45]' : 'text-[#093C2D]/45'
                                }`}
                              >
                                {loc.available_slots}/{loc.total_slots} slots
                              </span>
                              <span className="text-[#0F5C45]/30" aria-hidden="true">
                                ·
                              </span>
                              <span className="inline-flex items-center gap-1 text-[#093C2D]/80">
                                <Car className="w-3 h-3 text-[#0F5C45]" />
                                {loc.vehicle_types || '2W & 4W'}
                              </span>
                              {hasEv && (
                                <>
                                  <span className="text-[#0F5C45]/30" aria-hidden="true">
                                    ·
                                  </span>
                                  <span className="inline-flex items-center gap-1 text-[#0F5C45] font-semibold">
                                    <Zap className="w-3 h-3 text-[#F28C28]" /> EV
                                  </span>
                                </>
                              )}
                              {hasCovered && (
                                <>
                                  <span className="text-[#0F5C45]/30" aria-hidden="true">
                                    ·
                                  </span>
                                  <span className="inline-flex items-center gap-1 text-[#0F5C45] font-semibold">
                                    <Umbrella className="w-3 h-3 text-[#0F5C45]" /> Covered
                                  </span>
                                </>
                              )}
                            </div>
                          </div>

                          <div className="pt-3 border-t border-[#0F5C45]/12 flex items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setDetailLocation(loc);
                              }}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-[#0F5C45]/25 bg-[#F2F7F5] px-3 py-1.5 text-xs font-semibold text-[#0F5C45] hover:border-[#0F5C45] hover:bg-[#E5EFE9] transition-colors whitespace-nowrap cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5 text-[#0F5C45]" />
                              <span>View Details</span>
                            </button>

                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onOpenBooking(loc);
                              }}
                              className="rounded-lg tangerine-cta px-3.5 py-1.5 text-xs whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              Book Now
                            </button>
                          </div>
                        </div>
                      </motion.div>
                    );
                  })}
                </div>

                {safeLocations.length > visibleCount && (
                  <div className="white-card rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                    <span className="text-xs text-[#0F5C45] font-mono tabular-nums font-semibold">
                      Showing {Math.min(visibleCount, safeLocations.length)} of {safeLocations.length} Nagpur facilities
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setVisibleCount((prev) => prev + 12)}
                        className="rounded-lg border border-[#0F5C45]/25 bg-[#F2F7F5] px-3 py-1.5 text-xs font-semibold text-[#0F5C45] hover:border-[#0F5C45] whitespace-nowrap cursor-pointer"
                      >
                        Show 12 More
                      </button>
                      <button
                        type="button"
                        onClick={() => setVisibleCount(safeLocations.length)}
                        className="rounded-lg tangerine-cta px-3 py-1.5 text-xs whitespace-nowrap cursor-pointer"
                      >
                        Show All ({safeLocations.length})
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="xl:col-span-5 xl:sticky xl:top-20 space-y-3">
            <div className="white-card rounded-2xl p-3.5">
              <div className="flex items-center justify-between px-1 pb-3">
                <div>
                  <h3 className="font-display text-base font-semibold text-[#093C2D]">Nagpur OpenStreetMap</h3>
                  <p className="text-xs text-[#093C2D]/70">Click any rate pin to inspect Nagpur location details</p>
                </div>
                {selectedLocId && (
                  <button
                    type="button"
                    onClick={() => {
                      const found = safeLocations.find((l) => l.id === selectedLocId);
                      if (found) onOpenBooking(found);
                    }}
                    className="rounded-lg tangerine-cta px-3 py-1.5 text-xs whitespace-nowrap cursor-pointer"
                  >
                    Book Selected
                  </button>
                )}
              </div>
              <ParkingMap
                locations={safeLocations}
                selectedLocationId={selectedLocId}
                focusCoords={focusCoords}
                onSelectLocation={(loc) => setSelectedLocId(loc.id)}
                heightClass="h-[480px]"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Lower Landing Sections & Emerald Footer */}
      <LandingSections
        locations={safeLocations}
        onSelectHub={handleSelectHub}
        onFilterByType={(type) => {
          onSlotTypeChange(type);
          scrollToElement('available-facilities');
        }}
        onExploreTop={() => scrollToElement('smart-search')}
      />

      {detailLocation && (
        <FacilityDetailModal
          location={detailLocation}
          startTime={startTime}
          endTime={endTime}
          isSaved={savedIds.has(detailLocation.id) || Boolean(detailLocation.is_saved)}
          onToggleSave={onToggleSave}
          onClose={() => setDetailLocation(null)}
          onBookNow={onOpenBooking}
        />
      )}
    </div>
  );
}

interface CustomerBookingsViewProps {
  user: User;
  bookings: Booking[];
  savedLocations: ParkingLocation[];
  notifications: AppNotification[];
  loading: boolean;
  initialTab?: 'all' | 'upcoming' | 'history' | 'saved' | 'payments' | 'profile' | 'notifications';
  onRefresh: () => void;
  onRefreshNotifications: () => void;
  onToggleSave: (locationId: string) => void;
  onResumePayment: (booking: Booking) => void;
  onOpenBooking: (location: ParkingLocation) => void;
  onUserUpdated: (user: User) => void;
  onExplore: () => void;
}

export function CustomerBookingsView({
  user,
  bookings = [],
  savedLocations = [],
  notifications = [],
  loading,
  initialTab = 'all',
  onRefresh,
  onRefreshNotifications,
  onToggleSave,
  onResumePayment,
  onOpenBooking,
  onUserUpdated,
  onExplore,
}: CustomerBookingsViewProps) {
  const [tab, setTab] = useState<'all' | 'upcoming' | 'history' | 'saved' | 'payments' | 'profile' | 'notifications'>(
    initialTab,
  );
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  const safeBookings = Array.isArray(bookings) ? bookings : [];
  const safeSaved = Array.isArray(savedLocations) ? savedLocations : [];
  const unreadNotifs = notifications.filter((n) => !n.is_read).length;

  const filteredBookings = safeBookings.filter((b) => {
    if (tab === 'upcoming') {
      return b.status === 'confirmed' || b.status === 'active' || b.status === 'pending_payment';
    }
    if (tab === 'history') {
      return b.status === 'completed' || b.status === 'cancelled';
    }
    return true;
  });

  const paymentRecords = safeBookings.filter((b) => b.transaction_id || b.payment_status !== 'pending');

  async function handleCancel(bookingId: string) {
    setError('');
    setCancellingId(bookingId);
    try {
      await apiFetch(`/api/bookings/${bookingId}/cancel`, { method: 'POST' });
      onRefresh();
      onRefreshNotifications();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to cancel booking.');
    } finally {
      setCancellingId(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Emerald Driver Workspace Header */}
      <div className="emerald-surface rounded-2xl p-6 sm:p-7 flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-[11px] font-mono font-bold uppercase tracking-widest text-[#F28C28]">Driver Workspace</p>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#FFFFFF] mt-1">Customer Dashboard</h1>
          <p className="text-xs text-[#FFFFFF]/80 mt-1">
            Manage Nagpur reservations, saved spots, payment history, vehicle details, and booking notifications
          </p>
        </div>

        <button
          type="button"
          onClick={onExplore}
          className="rounded-xl tangerine-cta px-4.5 py-2.5 text-xs cursor-pointer"
        >
          Find Parking in Nagpur
        </button>
      </div>

      {/* Customer Summary Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="white-card rounded-2xl p-4">
          <div className="text-xs text-[#093C2D]/70 font-medium">My Bookings</div>
          <div className="font-mono tabular-nums text-2xl font-bold text-[#093C2D] mt-1">
            {safeBookings.length}
          </div>
        </div>
        <div className="white-card rounded-2xl p-4">
          <div className="text-xs text-[#093C2D]/70 font-medium">Upcoming Reservations</div>
          <div className="font-mono tabular-nums text-2xl font-bold text-[#0F5C45] mt-1">
            {safeBookings.filter((b) => ['confirmed', 'active', 'pending_payment'].includes(b.status)).length}
          </div>
        </div>
        <div className="white-card rounded-2xl p-4">
          <div className="text-xs text-[#093C2D]/70 font-medium">Saved Locations</div>
          <div className="font-mono tabular-nums text-2xl font-bold text-[#093C2D] mt-1">{safeSaved.length}</div>
        </div>
        <div className="rounded-2xl bg-[#093C2D] text-[#FFFFFF] p-4 shadow-md">
          <div className="text-xs text-[#FFFFFF]/75 font-medium">Unread Alerts</div>
          <div className="font-mono tabular-nums text-2xl font-bold text-[#F28C28] mt-1">{unreadNotifs}</div>
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 p-1.5 bg-[#E5EFE9] border border-[#0F5C45]/12 rounded-2xl overflow-x-auto">
        {[
          { id: 'all', label: 'My Bookings', icon: CalendarClock },
          { id: 'upcoming', label: 'Upcoming Reservations', icon: CheckCircle2 },
          { id: 'history', label: 'Booking History', icon: History },
          { id: 'saved', label: `Saved Parking Locations (${safeSaved.length})`, icon: Heart },
          { id: 'payments', label: 'Payment History', icon: CreditCard },
          { id: 'profile', label: 'Profile Settings', icon: UserCircle },
          { id: 'notifications', label: `Notifications${unreadNotifs > 0 ? ` (${unreadNotifs})` : ''}`, icon: Bell },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id as typeof tab)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              tab === item.id
                ? 'bg-[#0F5C45] text-[#FFFFFF] shadow-sm'
                : 'text-[#093C2D]/80 hover:text-[#0F5C45] hover:bg-[#FFFFFF]'
            }`}
          >
            <item.icon className={`w-3.5 h-3.5 shrink-0 ${tab === item.id ? 'text-[#F28C28]' : ''}`} />
            <span>{item.label}</span>
          </button>
        ))}
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-[#F28C28] bg-[#FEF3E6] px-3.5 py-2.5 text-xs text-[#093C2D]">
          <AlertCircle className="w-4 h-4 shrink-0 text-[#F28C28]" />
          <span>{error}</span>
        </div>
      )}

      {(tab === 'all' || tab === 'upcoming' || tab === 'history') && (
        <>
          {loading ? (
            <div className="space-y-3">
              {Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="h-20 rounded-2xl bg-[#E5EFE9] animate-pulse" />
              ))}
            </div>
          ) : filteredBookings.length === 0 ? (
            <div className="white-card rounded-2xl p-10 text-center">
              <Car className="w-8 h-8 text-[#0F5C45]/45 mx-auto mb-3" />
              <h3 className="text-sm font-bold text-[#093C2D]">No bookings in this view</h3>
              <p className="text-xs text-[#093C2D]/70 mt-1 mb-4">
                Reserve a Nagpur parking bay on the map to view your active passes and receipts here.
              </p>
              <button type="button" onClick={onExplore} className="rounded-xl tangerine-cta px-4 py-2 text-xs cursor-pointer">
                Browse Nagpur Parking
              </button>
            </div>
          ) : (
            <div className="white-card rounded-2xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#0F5C45]/12 bg-[#F2F7F5] text-[11px] font-bold text-[#0F5C45]">
                      <th className="py-3 px-4">Reference</th>
                      <th className="py-3 px-4">Facility &amp; Bay</th>
                      <th className="py-3 px-4">Schedule</th>
                      <th className="py-3 px-4">Booking Status</th>
                      <th className="py-3 px-4">Payment</th>
                      <th className="py-3 px-4 text-right">Total</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#0F5C45]/10 text-xs">
                    {filteredBookings.map((b) => {
                      const canPay = b.status === 'pending_payment' && b.payment_status !== 'success';
                      const canCancel = b.status === 'pending_payment' || b.status === 'confirmed';

                      return (
                        <tr key={b.id} className="hover:bg-[#F2F7F5]/65 transition-colors">
                          <td className="py-3 px-4">
                            <div className="font-mono font-bold text-[#093C2D]">{b.booking_ref}</div>
                            <div className="font-mono text-[11px] text-[#093C2D]/65">{b.vehicle_plate}</div>
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-semibold text-[#093C2D]">{b.location_name}</div>
                            <div className="text-[11px] text-[#093C2D]/70">
                              Bay <span className="font-mono font-semibold text-[#0F5C45]">{b.slot_code}</span> ·{' '}
                              {b.floor}
                            </div>
                          </td>
                          <td className="py-3 px-4 font-mono tabular-nums text-[#093C2D]/85">
                            <div>{new Date(b.start_time).toLocaleDateString('en-IN')}</div>
                            <div className="text-[11px] text-[#093C2D]/65">
                              {new Date(b.start_time).toLocaleTimeString('en-IN', {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}{' '}
                              –{' '}
                              {new Date(b.end_time).toLocaleTimeString('en-IN', {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}{' '}
                              ({b.hours}h)
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            <StatusIndicator status={b.status} />
                          </td>
                          <td className="py-3 px-4">
                            <StatusIndicator status={b.payment_status} />
                            {b.transaction_id && (
                              <div className="font-mono text-[10px] text-[#093C2D]/55 mt-0.5">{b.transaction_id}</div>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-[#093C2D]">
                            ₹{b.total_amount.toFixed(2)}
                          </td>
                          <td className="py-3 px-4 text-right">
                            <div className="inline-flex items-center gap-2 justify-end">
                              {canPay && (
                                <button
                                  type="button"
                                  onClick={() => onResumePayment(b)}
                                  className="inline-flex items-center gap-1 rounded-lg tangerine-cta px-2.5 py-1.5 text-[11px] whitespace-nowrap cursor-pointer"
                                >
                                  <CreditCard className="w-3 h-3" />
                                  <span>{b.payment_status === 'failed' ? 'Retry Pay' : 'Pay Now'}</span>
                                </button>
                              )}
                              {canCancel && (
                                <button
                                  type="button"
                                  disabled={cancellingId === b.id}
                                  onClick={() => handleCancel(b.id)}
                                  className="inline-flex items-center gap-1 rounded-lg border border-[#0F5C45]/25 bg-[#F2F7F5] px-2.5 py-1.5 text-[11px] font-semibold text-[#0F5C45] hover:bg-[#093C2D] hover:text-[#FFFFFF] disabled:opacity-50 whitespace-nowrap cursor-pointer"
                                >
                                  <XCircle className="w-3 h-3" />
                                  <span>{cancellingId === b.id ? 'Cancelling...' : 'Cancel'}</span>
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}

      {tab === 'saved' && (
        <div className="space-y-4">
          {safeSaved.length === 0 ? (
            <div className="white-card rounded-2xl p-10 text-center space-y-2">
              <Heart className="w-8 h-8 text-[#0F5C45]/40 mx-auto" />
              <h3 className="text-sm font-bold text-[#093C2D]">No saved Nagpur parking locations</h3>
              <p className="text-xs text-[#093C2D]/70">
                Click the heart icon on any Nagpur parking facility card to bookmark it for quick commuting.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {safeSaved.map((loc) => (
                <div key={loc.id} className="white-card rounded-2xl p-5 flex flex-col justify-between gap-4">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-display text-base font-semibold text-[#093C2D]">{loc.name}</h3>
                      <span className="font-mono text-sm font-bold text-[#0F5C45]">₹{loc.price_per_hour}/hr</span>
                    </div>
                    <p className="text-xs text-[#093C2D]/70 mt-1">
                      {loc.address}, {loc.city}
                    </p>
                    <div className="mt-2.5 text-xs font-mono font-semibold text-[#0F5C45]">
                      {loc.available_slots}/{loc.total_slots} bays open · {loc.vehicle_types || '2W & 4W'}
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-3 border-t border-[#0F5C45]/12">
                    <button
                      type="button"
                      onClick={() => onToggleSave(loc.id)}
                      className="text-xs font-semibold text-[#093C2D]/70 hover:text-[#0F5C45] underline cursor-pointer"
                    >
                      Remove
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenBooking(loc)}
                      className="rounded-lg tangerine-cta px-3.5 py-1.5 text-xs cursor-pointer"
                    >
                      Book Now
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'payments' && (
        <div className="white-card rounded-2xl overflow-hidden">
          {paymentRecords.length === 0 ? (
            <div className="p-10 text-center text-xs text-[#093C2D]/65">No payment transactions recorded yet.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#0F5C45]/12 bg-[#F2F7F5] text-[11px] font-bold text-[#0F5C45]">
                    <th className="py-3 px-4">Transaction ID</th>
                    <th className="py-3 px-4">Booking Ref</th>
                    <th className="py-3 px-4">Facility</th>
                    <th className="py-3 px-4">Method</th>
                    <th className="py-3 px-4">Payment Status</th>
                    <th className="py-3 px-4 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#0F5C45]/10 text-xs">
                  {paymentRecords.map((b) => (
                    <tr key={b.id} className="hover:bg-[#F2F7F5]/65">
                      <td className="py-3 px-4 font-mono text-[#093C2D]">{b.transaction_id || '—'}</td>
                      <td className="py-3 px-4 font-mono font-bold text-[#0F5C45]">{b.booking_ref}</td>
                      <td className="py-3 px-4 text-[#093C2D]/85">{b.location_name}</td>
                      <td className="py-3 px-4 uppercase font-mono text-[#093C2D]/70">{b.payment_method}</td>
                      <td className="py-3 px-4">
                        <StatusIndicator status={b.payment_status} />
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-[#093C2D]">
                        ₹{b.total_amount.toFixed(2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === 'profile' && <CustomerProfileView user={user} onUserUpdated={onUserUpdated} />}

      {tab === 'notifications' && (
        <NotificationsPanel notifications={notifications} onRefresh={onRefreshNotifications} />
      )}
    </div>
  );
}

interface CustomerProfileViewProps {
  user: User;
  onUserUpdated: (user: User) => void;
}

export function CustomerProfileView({ user, onUserUpdated }: CustomerProfileViewProps) {
  const [name, setName] = useState(user.name);
  const [phone, setPhone] = useState(user.phone || '');
  const [plate, setPlate] = useState(user.vehicle_plate || '');
  const [model, setModel] = useState(user.vehicle_model || '');
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');
  const [error, setError] = useState('');

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setSavedMsg('');
    setSaving(true);
    try {
      const res = await apiFetch<{ user: User }>('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          name,
          phone,
          vehicle_plate: plate.toUpperCase(),
          vehicle_model: model,
        }),
      });
      onUserUpdated(res.user);
      setSavedMsg('Profile settings saved.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to save profile.');
    } finally {
      setSaving(false);
    }
  }

  const inputCls =
    'w-full rounded-xl border border-[#0F5C45]/20 bg-[#F2F7F5] px-3.5 py-2.5 text-sm text-[#093C2D] focus:border-[#0F5C45] focus:ring-2 focus:ring-[#F28C28] focus:outline-none';

  return (
    <div className="max-w-2xl space-y-5">
      <div>
        <h2 className="font-display text-2xl font-semibold text-[#093C2D]">Profile Settings</h2>
        <p className="text-xs text-[#093C2D]/70 mt-0.5">
          Manage your contact details and default Nagpur vehicle registration
        </p>
      </div>

      <form onSubmit={handleSubmit} className="white-card rounded-2xl p-6 space-y-4">
        {error && (
          <div className="flex items-center gap-2 rounded-xl border border-[#F28C28] bg-[#FEF3E6] px-3 py-2 text-xs text-[#093C2D]">
            <AlertCircle className="w-4 h-4 shrink-0 text-[#F28C28]" />
            <span>{error}</span>
          </div>
        )}
        {savedMsg && (
          <div className="flex items-center gap-2 rounded-xl border border-[#0F5C45]/25 bg-[#E5EFE9] px-3 py-2 text-xs font-semibold text-[#0F5C45]">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-[#0F5C45]" />
            <span>{savedMsg}</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-[#093C2D] mb-1">Full Name</label>
            <input
              type="text"
              required
              minLength={2}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={inputCls}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#093C2D] mb-1">Email (Read-Only)</label>
            <input
              type="email"
              disabled
              value={user.email}
              className="w-full rounded-xl border border-[#0F5C45]/12 bg-[#E5EFE9] px-3.5 py-2.5 text-sm text-[#093C2D]/65"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#093C2D] mb-1">Phone Number</label>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+91 98230 12345"
              className={inputCls}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#093C2D] mb-1">Account Role</label>
            <input
              type="text"
              disabled
              value={user.role.toUpperCase()}
              className="w-full rounded-xl border border-[#0F5C45]/12 bg-[#E5EFE9] px-3.5 py-2.5 text-xs font-mono font-bold text-[#0F5C45]"
            />
          </div>
          {user.role === 'customer' && (
            <>
              <div>
                <label className="block text-xs font-semibold text-[#093C2D] mb-1">Default Vehicle Plate</label>
                <input
                  type="text"
                  value={plate}
                  onChange={(e) => setPlate(e.target.value.toUpperCase())}
                  placeholder="MH31AB1234"
                  className={`${inputCls} font-mono uppercase`}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#093C2D] mb-1">Vehicle Model</label>
                <input
                  type="text"
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  placeholder="Tata Nexon EV"
                  className={inputCls}
                />
              </div>
            </>
          )}
        </div>

        <div className="pt-2 flex justify-end">
          <button type="submit" disabled={saving} className="rounded-xl tangerine-cta px-5 py-2.5 text-sm disabled:opacity-60 cursor-pointer">
            {saving ? 'Saving...' : 'Save Changes'}
          </button>
        </div>
      </form>
    </div>
  );
}
