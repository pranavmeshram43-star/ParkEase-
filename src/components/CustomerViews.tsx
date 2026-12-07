import { useEffect, useState, type FormEvent, type MouseEvent, type ReactNode } from 'react';
import {
  AnimatePresence,
  motion,
  useMotionValue,
  useReducedMotion,
  useSpring,
  useTransform,
} from 'motion/react';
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
  Loader2,
  IndianRupee,
  SlidersHorizontal,
} from 'lucide-react';
import { apiFetch, ApiError } from '../lib/api';
import { ParkingMap } from './ParkingMap';
import { StatusIndicator } from './StatusBadge';
import { Hero3D } from './Hero3D';
import { PopularNagpurHubs, LandingSections } from './LandingSections';
import { FacilityDetailModal } from './FacilityDetailModal';
import { NotificationsPanel } from './NotificationBell';
import { ParkEaseLogo } from './ParkEaseLogo';
import type { AppNotification, Booking, ParkingLocation, User } from '../types';

interface ExploreParkingViewProps {
  locations: ParkingLocation[];
  recommendations?: ParkingLocation[];
  recommendationsLoading?: boolean;
  totalRecommendedEligible?: number;
  loading: boolean;
  startTime: string;
  endTime: string;
  searchQuery: string;
  slotType: string;
  cityFilter: string;
  vehicleTypeFilter: string;
  maxBudget: string;
  evRequired: boolean;
  coveredRequired: boolean;
  fallbackNearby: boolean;
  savedIds: Set<string>;
  onSearchQueryChange: (val: string) => void;
  onNearCoordsChange: (coords: { lat: number; lng: number } | null) => void;
  onSlotTypeChange: (val: string) => void;
  onCityFilterChange: (val: string) => void;
  onVehicleTypeFilterChange: (val: string) => void;
  onMaxBudgetChange: (val: string) => void;
  onEvRequiredChange: (val: boolean) => void;
  onCoveredRequiredChange: (val: boolean) => void;
  onWindowChange: (startIso: string, endIso: string) => void;
  onResetFilters: () => void;
  onOpenBooking: (location: ParkingLocation) => void;
  onToggleSave: (locationId: string) => void;
  onListFacilityClick: () => void;
  onAdminPortalClick?: () => void;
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

interface TiltParkingCardProps {
  index: number;
  prefersReduced: boolean | null;
  onClick: () => void;
  className: string;
  children: ReactNode;
}

function TiltParkingCard({ index, prefersReduced, onClick, className, children }: TiltParkingCardProps) {
  const mx = useMotionValue(0);
  const my = useMotionValue(0);
  const rx = useSpring(useTransform(my, [-0.5, 0.5], [2.4, -2.4]), { stiffness: 220, damping: 24 });
  const ry = useSpring(useTransform(mx, [-0.5, 0.5], [-2.8, 2.8]), { stiffness: 220, damping: 24 });

  function handleMove(e: MouseEvent<HTMLDivElement>) {
    if (prefersReduced) return;
    const rect = e.currentTarget.getBoundingClientRect();
    mx.set((e.clientX - rect.left) / rect.width - 0.5);
    my.set((e.clientY - rect.top) / rect.height - 0.5);
  }

  function handleLeave() {
    mx.set(0);
    my.set(0);
  }

  return (
    <div className="perspective-stage h-full">
      <motion.div
        initial={prefersReduced ? false : { opacity: 0, y: 16 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.08 }}
        transition={{ duration: 0.36, delay: (index % 6) * 0.045, ease: [0.16, 1, 0.3, 1] }}
        whileHover={prefersReduced ? undefined : { y: -4 }}
        style={prefersReduced ? undefined : { rotateX: rx, rotateY: ry, transformStyle: 'preserve-3d' }}
        onMouseMove={handleMove}
        onMouseLeave={handleLeave}
        onClick={onClick}
        className={`group h-full ${className}`}
      >
        {children}
      </motion.div>
    </div>
  );
}

export function ExploreParkingView({
  locations = [],
  recommendations = [],
  recommendationsLoading = false,
  totalRecommendedEligible = 0,
  loading,
  startTime,
  endTime,
  searchQuery,
  slotType,
  cityFilter,
  vehicleTypeFilter,
  maxBudget,
  evRequired,
  coveredRequired,
  fallbackNearby,
  savedIds,
  onSearchQueryChange,
  onNearCoordsChange,
  onSlotTypeChange,
  onCityFilterChange,
  onVehicleTypeFilterChange,
  onMaxBudgetChange,
  onEvRequiredChange,
  onCoveredRequiredChange,
  onWindowChange,
  onResetFilters,
  onOpenBooking,
  onToggleSave,
  onListFacilityClick,
  onAdminPortalClick,
}: ExploreParkingViewProps) {
  const prefersReduced = useReducedMotion();
  const safeLocations = Array.isArray(locations) ? locations : [];
  const safeRecommendations = Array.isArray(recommendations) ? recommendations : [];
  const [selectedLocId, setSelectedLocId] = useState<string | null>(safeLocations[0]?.id ?? null);
  const [detailLocation, setDetailLocation] = useState<ParkingLocation | null>(null);
  const [focusCoords, setFocusCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [geoLabel, setGeoLabel] = useState('');
  const [geoSearching, setGeoSearching] = useState(false);
  const [imgErrors, setImgErrors] = useState<Record<string, boolean>>({});
  const [loadedImgs, setLoadedImgs] = useState<Record<string, boolean>>({});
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

  function handleBookingDateChange(newDateStr: string) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(newDateStr)) return;
    const prevStart = new Date(startTime);
    const prevEnd = new Date(endTime);
    const durationMs =
      !Number.isNaN(prevStart.getTime()) && !Number.isNaN(prevEnd.getTime()) && prevEnd.getTime() > prevStart.getTime()
        ? prevEnd.getTime() - prevStart.getTime()
        : 2 * 60 * 60 * 1000;
    const hours = Number.isNaN(prevStart.getTime()) ? 9 : prevStart.getHours();
    const mins = Number.isNaN(prevStart.getTime()) ? 0 : prevStart.getMinutes();
    const nextStart = new Date(`${newDateStr}T${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}:00`);
    if (Number.isNaN(nextStart.getTime())) return;
    const nextEnd = new Date(nextStart.getTime() + durationMs);
    onWindowChange(nextStart.toISOString(), nextEnd.toISOString());
  }

  const bookingDateValue = toLocalInput(startTime).slice(0, 10);
  const hasAnyActiveFilter = Boolean(
    searchQuery ||
      slotType !== 'all' ||
      cityFilter !== 'all' ||
      vehicleTypeFilter !== 'all' ||
      maxBudget.trim() ||
      evRequired ||
      coveredRequired ||
      geoLabel,
  );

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
      <motion.section
        id="smart-search"
        initial={prefersReduced ? false : { opacity: 0, y: 16 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.12 }}
        transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
        className="white-card rounded-2xl p-6 sm:p-8 space-y-5 scroll-mt-24"
      >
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
                className="input-micro w-full rounded-xl border border-[#0F5C45]/20 bg-[#F2F7F5] pl-10 pr-4 py-3 text-sm text-[#093C2D] placeholder:text-[#093C2D]/45 focus:border-[#0F5C45] focus:ring-2 focus:ring-[#F28C28] focus:outline-none transition-colors"
              />
            </div>

            <select
              aria-label="Filter by Nagpur zone"
              value={cityFilter}
              onChange={(e) => {
                onCityFilterChange(e.target.value);
                setFocusCoords(null);
              }}
              className="input-micro rounded-xl border border-[#0F5C45]/20 bg-[#F2F7F5] px-3.5 py-3 text-xs font-semibold text-[#093C2D] focus:border-[#0F5C45] focus:outline-none"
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
              className="btn-micro inline-flex items-center justify-center gap-2 rounded-xl tangerine-cta px-5 py-3 text-xs whitespace-nowrap shrink-0 cursor-pointer"
            >
              {geoSearching ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Navigation className="w-3.5 h-3.5" />}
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
                  aria-label="Start date and time"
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
                  aria-label="End date and time"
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
                    className={`btn-micro px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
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
                    className={`btn-micro px-2.5 py-1.5 text-xs font-bold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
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

          {/* Smart Preferences Row: Date, Budget, EV Charging & Covered Parking */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-center pt-1">
            <div className="lg:col-span-3 flex items-center gap-2 rounded-xl border border-[#0F5C45]/20 bg-[#F2F7F5] px-3.5 py-2.5">
              <CalendarClock className="w-3.5 h-3.5 text-[#0F5C45] shrink-0" />
              <span className="text-xs font-semibold text-[#093C2D]/75 shrink-0">Date</span>
              <input
                type="date"
                aria-label="Booking date"
                value={bookingDateValue}
                onChange={(e) => handleBookingDateChange(e.target.value)}
                className="w-full bg-transparent text-xs font-mono tabular-nums text-[#093C2D] focus:outline-none"
              />
            </div>

            <div className="lg:col-span-3 flex items-center gap-2 rounded-xl border border-[#0F5C45]/20 bg-[#F2F7F5] px-3.5 py-2.5">
              <IndianRupee className="w-3.5 h-3.5 text-[#0F5C45] shrink-0" />
              <span className="text-xs font-semibold text-[#093C2D]/75 shrink-0">Budget</span>
              <input
                type="number"
                min={1}
                max={5000}
                step={5}
                aria-label="Maximum hourly budget in INR"
                value={maxBudget}
                onChange={(e) => onMaxBudgetChange(e.target.value)}
                placeholder="Max ₹/hr"
                className="w-full bg-transparent text-xs font-mono tabular-nums text-[#093C2D] placeholder:text-[#093C2D]/45 focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2 lg:col-span-6 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onEvRequiredChange(!evRequired)}
                aria-pressed={evRequired}
                className={`btn-micro inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2.5 text-xs font-semibold transition-colors cursor-pointer ${
                  evRequired
                    ? 'border-[#0F5C45] bg-[#0F5C45] text-[#FFFFFF]'
                    : 'border-[#0F5C45]/20 bg-[#F2F7F5] text-[#093C2D] hover:border-[#0F5C45]/50'
                }`}
              >
                <Zap className={`w-3.5 h-3.5 ${evRequired ? 'text-[#F28C28]' : 'text-[#F28C28]'}`} />
                <span>EV Charging Needed</span>
              </button>

              <button
                type="button"
                onClick={() => onCoveredRequiredChange(!coveredRequired)}
                aria-pressed={coveredRequired}
                className={`btn-micro inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2.5 text-xs font-semibold transition-colors cursor-pointer ${
                  coveredRequired
                    ? 'border-[#0F5C45] bg-[#0F5C45] text-[#FFFFFF]'
                    : 'border-[#0F5C45]/20 bg-[#F2F7F5] text-[#093C2D] hover:border-[#0F5C45]/50'
                }`}
              >
                <Umbrella className={`w-3.5 h-3.5 ${coveredRequired ? 'text-[#F28C28]' : 'text-[#0F5C45]'}`} />
                <span>Covered Parking</span>
              </button>
            </div>
          </div>
        </form>

        <AnimatePresence>
          {hasAnyActiveFilter && (
            <motion.div
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2 }}
              className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#0F5C45]/12 text-xs"
            >
              <span className="text-[#0F5C45] font-mono tabular-nums font-semibold">
                {safeLocations.length} {safeLocations.length === 1 ? 'facility' : 'facilities'} matched
                {maxBudget.trim() ? ` · Max ₹${maxBudget.trim()}/hr` : ''}
                {vehicleTypeFilter !== 'all' ? ` · ${vehicleTypeFilter.toUpperCase()}` : ''}
                {evRequired ? ' · EV Charging' : ''}
                {coveredRequired ? ' · Covered' : ''}
                {geoLabel ? ` · Near ${geoLabel}` : ''}
              </span>
              <button
                type="button"
                onClick={() => {
                  setGeoLabel('');
                  setFocusCoords(null);
                  onResetFilters();
                }}
                className="btn-micro text-[#093C2D] font-bold underline hover:text-[#0F5C45] cursor-pointer"
              >
                Reset All Filters
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.section>

      {/* System-Generated Smart Parking Recommendations */}
      <section id="recommended-parking" className="space-y-5 scroll-mt-24">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-[#0F5C45] inline-flex items-center gap-1.5">
              <SlidersHorizontal className="w-3.5 h-3.5 text-[#F28C28]" />
              <span>System Recommendations · Rule-Based Match</span>
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#093C2D] mt-0.5">
              Recommended Nagpur Parking For Your Trip
            </h2>
            <p className="text-xs text-[#093C2D]/70 mt-1">
              Automated system-generated ranking from live SQLite bay availability, hourly rates, vehicle fit, and selected preferences.
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums font-semibold text-[#0F5C45]">
            Top {safeRecommendations.length} of {totalRecommendedEligible || safeRecommendations.length} Eligible
          </span>
        </div>

        {recommendationsLoading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="white-card rounded-2xl overflow-hidden">
                <div className="h-44 skeleton-shimmer" />
                <div className="p-4 space-y-3">
                  <div className="h-3 w-32 rounded skeleton-shimmer" />
                  <div className="h-5 w-3/4 rounded skeleton-shimmer" />
                  <div className="h-3 w-2/3 rounded skeleton-shimmer" />
                </div>
              </div>
            ))}
          </div>
        ) : safeRecommendations.length === 0 ? (
          <div className="white-card rounded-2xl p-8 text-center space-y-3">
            <MapPin className="w-7 h-7 text-[#0F5C45]/50 mx-auto" />
            <div>
              <h3 className="text-sm font-bold text-[#093C2D]">
                No Nagpur parking facilities currently qualify for these exact filters
              </h3>
              <p className="text-xs text-[#093C2D]/70 mt-1">
                Try increasing your hourly budget, switching time window, or clearing EV/covered preferences to inspect more Nagpur lots.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setGeoLabel('');
                setFocusCoords(null);
                onResetFilters();
              }}
              className="btn-micro rounded-xl tangerine-cta px-4 py-2 text-xs cursor-pointer"
            >
              Reset Recommendation Filters
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {safeRecommendations.map((rec, idx) => {
              const gallery =
                Array.isArray(rec.image_urls) && rec.image_urls.length > 0
                  ? rec.image_urls
                  : rec.image_url
                    ? [rec.image_url]
                    : [];
              const coverUrl = gallery[0] || '';
              const hasPhoto = Boolean(coverUrl) && !imgErrors[rec.id];
              const recEv = Boolean(rec.has_ev || Number(rec.available_ev_slots || 0) > 0);
              const recCovered = Boolean(
                rec.has_covered ||
                  Number(rec.available_covered_slots || 0) > 0 ||
                  rec.amenities.some((a) => a.toLowerCase().includes('cover') || a.toLowerCase().includes('shade')),
              );

              return (
                <motion.div
                  key={`rec-${rec.id}`}
                  initial={prefersReduced ? false : { opacity: 0, y: 14 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.08 }}
                  transition={{ duration: 0.34, delay: (idx % 3) * 0.05 }}
                  className="white-card card-hover-lift rounded-2xl overflow-hidden flex flex-col border-[#0F5C45]/25"
                >
                  <div className="relative h-44 bg-[#093C2D] overflow-hidden border-b border-[#0F5C45]/12">
                    {hasPhoto ? (
                      <img
                        src={coverUrl}
                        alt={rec.name}
                        referrerPolicy="no-referrer"
                        onError={() => setImgErrors((prev) => ({ ...prev, [rec.id]: true }))}
                        className="w-full h-full object-cover transition-transform duration-500 hover:scale-[1.04]"
                      />
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center bg-[#093C2D] text-[#FFFFFF]/85 px-4 text-center">
                        <ImageOff className="w-7 h-7 text-[#F28C28]/80 mb-1.5" />
                        <span className="text-xs font-semibold text-[#FFFFFF]">No Owner Photo Uploaded</span>
                        <span className="text-[11px] text-[#FFFFFF]/65 mt-0.5 truncate max-w-full">{rec.address}</span>
                      </div>
                    )}

                    <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-[#093C2D]/95 to-transparent pointer-events-none" />

                    <div className="absolute top-2.5 left-2.5 inline-flex items-center gap-1 rounded-lg bg-[#093C2D]/90 border border-[#F28C28]/45 px-2.5 py-1 text-[10px] font-mono font-bold text-[#F28C28]">
                      <span>{rec.recommendation_label || 'System Recommendation'}</span>
                    </div>

                    <div className="absolute bottom-2.5 right-3 text-right">
                      <span className="font-mono tabular-nums text-base font-extrabold text-[#F28C28]">
                        ₹{rec.price_per_hour.toFixed(0)}
                      </span>
                      <span className="text-[11px] text-[#FFFFFF]/90">/hr</span>
                    </div>
                  </div>

                  <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                    <div className="space-y-2">
                      <div className="rounded-xl bg-[#F2F7F5] border border-[#0F5C45]/15 px-3 py-2">
                        <div className="text-[10px] font-mono uppercase tracking-wider text-[#0F5C45] font-bold">
                          System-Generated Reason
                        </div>
                        <div className="text-xs font-bold text-[#093C2D] mt-0.5">
                          {rec.recommendation_reason || 'Best overall availability and rate'}
                        </div>
                      </div>

                      <h3 className="font-display text-base font-semibold text-[#093C2D] leading-snug">{rec.name}</h3>

                      <p className="text-xs text-[#093C2D]/75 flex items-center gap-1 flex-wrap">
                        <MapPin className="w-3 h-3 text-[#0F5C45] shrink-0" />
                        <span>{rec.address}, Nagpur</span>
                        {rec.distance_km !== undefined && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums font-semibold text-[#0F5C45]">
                              {rec.distance_km} km
                            </span>
                          </>
                        )}
                      </p>

                      <div className="text-xs flex items-center gap-2 flex-wrap">
                        <span className="font-bold font-mono tabular-nums text-[#0F5C45]">
                          {rec.available_slots}/{rec.total_slots} slots open
                        </span>
                        <span className="text-[#0F5C45]/30" aria-hidden="true">
                          ·
                        </span>
                        <span className="inline-flex items-center gap-1 text-[#093C2D]/80">
                          <Car className="w-3 h-3 text-[#0F5C45]" />
                          {rec.vehicle_types || '2W & 4W'}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
                        <span
                          className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 border ${
                            recEv
                              ? 'border-[#0F5C45]/25 bg-[#E5EFE9] text-[#0F5C45]'
                              : 'border-[#0F5C45]/10 bg-[#F2F7F5] text-[#093C2D]/55'
                          }`}
                        >
                          <Zap className="w-3 h-3 text-[#F28C28]" />
                          <span>
                            {recEv ? `EV (${rec.available_ev_slots || 1} open)` : 'Standard Bays'}
                          </span>
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 border ${
                            recCovered
                              ? 'border-[#0F5C45]/25 bg-[#E5EFE9] text-[#0F5C45]'
                              : 'border-[#0F5C45]/10 bg-[#F2F7F5] text-[#093C2D]/55'
                          }`}
                        >
                          <Umbrella className="w-3 h-3 text-[#0F5C45]" />
                          <span>{recCovered ? 'Covered Available' : 'Open-Air'}</span>
                        </span>
                      </div>
                    </div>

                    <div className="pt-3 border-t border-[#0F5C45]/12 flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setDetailLocation(rec)}
                        className="btn-micro inline-flex items-center gap-1.5 rounded-lg border border-[#0F5C45]/25 bg-[#F2F7F5] px-3 py-1.5 text-xs font-semibold text-[#0F5C45] hover:border-[#0F5C45] hover:bg-[#E5EFE9] transition-colors whitespace-nowrap cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5 text-[#0F5C45]" />
                        <span>View Details</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onOpenBooking(rec)}
                        className="btn-micro rounded-lg tangerine-cta px-3.5 py-1.5 text-xs whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Book Now
                      </button>
                    </div>
                  </div>
                </motion.div>
              );
            })}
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

        <AnimatePresence>
          {fallbackNearby && geoLabel && (
            <motion.div
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              className="rounded-xl border border-[#F28C28]/45 bg-[#FEF3E6] px-4 py-3 text-xs text-[#093C2D] flex items-center justify-between gap-3"
            >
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
            </motion.div>
          )}
        </AnimatePresence>

        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          <div className="xl:col-span-7 space-y-4">
            {loading ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="white-card rounded-2xl overflow-hidden">
                    <div className="h-48 skeleton-shimmer" />
                    <div className="p-4 space-y-3">
                      <div className="h-3 w-24 rounded skeleton-shimmer" />
                      <div className="h-5 w-3/4 rounded skeleton-shimmer" />
                      <div className="h-3 w-2/3 rounded skeleton-shimmer" />
                      <div className="pt-3 border-t border-[#0F5C45]/10 flex justify-between">
                        <div className="h-7 w-24 rounded-lg skeleton-shimmer" />
                        <div className="h-7 w-20 rounded-lg skeleton-shimmer" />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : safeLocations.length === 0 ? (
              <motion.div
                initial={prefersReduced ? false : { opacity: 0, scale: 0.98 }}
                animate={{ opacity: 1, scale: 1 }}
                className="white-card rounded-2xl p-10 text-center space-y-3"
              >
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
                  className="btn-micro rounded-xl tangerine-cta px-4 py-2 text-xs cursor-pointer"
                >
                  Reset Search &amp; Filters
                </button>
              </motion.div>
            ) : (
              <div className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {safeLocations.slice(0, visibleCount).map((loc, idx) => {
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
                    const imgReady = Boolean(loadedImgs[loc.id]);
                    const isSaved = savedIds.has(loc.id) || Boolean(loc.is_saved);
                    const hasEv =
                      Number(loc.available_ev_slots || 0) > 0 ||
                      loc.amenities.some((a) => a.toLowerCase().includes('ev'));
                    const hasCovered = loc.amenities.some(
                      (a) => a.toLowerCase().includes('cover') || a.toLowerCase().includes('shade'),
                    );

                    return (
                      <TiltParkingCard
                        key={loc.id}
                        index={idx}
                        prefersReduced={prefersReduced}
                        onClick={() => setSelectedLocId(loc.id)}
                        className={`white-card card-hover-lift rounded-2xl overflow-hidden transition-all cursor-pointer flex flex-col ${
                          isSelected ? 'border-[#0F5C45] ring-2 ring-[#F28C28]' : 'hover:border-[#0F5C45]/45'
                        }`}
                      >
                        {/* Facility Photo or Clean Emerald Placeholder */}
                        <div className="relative h-48 bg-[#093C2D] overflow-hidden border-b border-[#0F5C45]/12">
                          {hasPhoto ? (
                            <>
                              {!imgReady && <div className="absolute inset-0 skeleton-shimmer opacity-45" />}
                              <img
                                src={coverUrl}
                                alt={loc.name}
                                referrerPolicy="no-referrer"
                                onLoad={() => setLoadedImgs((prev) => ({ ...prev, [loc.id]: true }))}
                                onError={() => setImgErrors((prev) => ({ ...prev, [loc.id]: true }))}
                                className={`w-full h-full object-cover transition-all duration-500 group-hover:scale-[1.04] ${
                                  imgReady ? 'opacity-100' : 'opacity-0'
                                }`}
                              />
                            </>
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

                          <motion.button
                            type="button"
                            whileTap={prefersReduced ? undefined : { scale: 0.84 }}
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
                            <Heart className={`w-3.5 h-3.5 transition-transform ${isSaved ? 'fill-[#093C2D] text-[#093C2D] scale-110' : ''}`} />
                          </motion.button>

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
                              className="btn-micro inline-flex items-center gap-1.5 rounded-lg border border-[#0F5C45]/25 bg-[#F2F7F5] px-3 py-1.5 text-xs font-semibold text-[#0F5C45] hover:border-[#0F5C45] hover:bg-[#E5EFE9] transition-colors whitespace-nowrap cursor-pointer"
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
                              className="btn-micro rounded-lg tangerine-cta px-3.5 py-1.5 text-xs whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              Book Now
                            </button>
                          </div>
                        </div>
                      </TiltParkingCard>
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
                        className="btn-micro rounded-lg border border-[#0F5C45]/25 bg-[#F2F7F5] px-3 py-1.5 text-xs font-semibold text-[#0F5C45] hover:border-[#0F5C45] whitespace-nowrap cursor-pointer"
                      >
                        Show 12 More
                      </button>
                      <button
                        type="button"
                        onClick={() => setVisibleCount(safeLocations.length)}
                        className="btn-micro rounded-lg tangerine-cta px-3 py-1.5 text-xs whitespace-nowrap cursor-pointer"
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
                    className="btn-micro rounded-lg tangerine-cta px-3 py-1.5 text-xs whitespace-nowrap cursor-pointer"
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
        onAdminPortalClick={onAdminPortalClick}
      />

      <AnimatePresence>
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
      </AnimatePresence>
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

  const prefersReduced = useReducedMotion();

  return (
    <div className="space-y-6">
      {/* Emerald Driver Workspace Header */}
      <motion.div
        initial={prefersReduced ? false : { opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
        className="emerald-surface rounded-2xl p-6 sm:p-7 flex flex-wrap items-center justify-between gap-4"
      >
        <div className="flex items-start gap-3.5">
          <ParkEaseLogo variant="icon" theme="on-emerald" size="lg" className="hidden sm:inline-flex mt-0.5" />
          <div>
            <p className="text-[11px] font-mono font-bold uppercase tracking-widest text-[#F28C28]">Driver Workspace</p>
            <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#FFFFFF] mt-1">Customer Dashboard</h1>
            <p className="text-xs text-[#FFFFFF]/80 mt-1">
              Manage Nagpur reservations, saved spots, payment history, vehicle details, and booking notifications
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onExplore}
          className="btn-micro rounded-xl tangerine-cta px-4.5 py-2.5 text-xs cursor-pointer"
        >
          Find Parking in Nagpur
        </button>
      </motion.div>

      {/* Customer Summary Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <motion.div
          initial={prefersReduced ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.32, delay: 0.04 }}
          className="white-card card-hover-lift rounded-2xl p-4"
        >
          <div className="text-xs text-[#093C2D]/70 font-medium">My Bookings</div>
          <div className="font-mono tabular-nums text-2xl font-bold text-[#093C2D] mt-1">
            {safeBookings.length}
          </div>
        </motion.div>
        <motion.div
          initial={prefersReduced ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.32, delay: 0.08 }}
          className="white-card card-hover-lift rounded-2xl p-4"
        >
          <div className="text-xs text-[#093C2D]/70 font-medium">Upcoming Reservations</div>
          <div className="font-mono tabular-nums text-2xl font-bold text-[#0F5C45] mt-1">
            {safeBookings.filter((b) => ['confirmed', 'active', 'pending_payment'].includes(b.status)).length}
          </div>
        </motion.div>
        <motion.div
          initial={prefersReduced ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.32, delay: 0.12 }}
          className="white-card card-hover-lift rounded-2xl p-4"
        >
          <div className="text-xs text-[#093C2D]/70 font-medium">Saved Locations</div>
          <div className="font-mono tabular-nums text-2xl font-bold text-[#093C2D] mt-1">{safeSaved.length}</div>
        </motion.div>
        <motion.div
          initial={prefersReduced ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.32, delay: 0.16 }}
          className="card-hover-lift rounded-2xl bg-[#093C2D] text-[#FFFFFF] p-4 shadow-md transition-transform"
        >
          <div className="text-xs text-[#FFFFFF]/75 font-medium">Unread Alerts</div>
          <div className="font-mono tabular-nums text-2xl font-bold text-[#F28C28] mt-1">{unreadNotifs}</div>
        </motion.div>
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
            className={`btn-micro inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              tab === item.id
                ? 'bg-[#0F5C45] text-[#FFFFFF] shadow-sm'
                : 'text-[#093C2D]/80 hover:text-[#0F5C45] hover:bg-[#FFFFFF]'
            }`}
          >
            <item.icon className={`w-3.5 h-3.5 shrink-0 transition-transform ${tab === item.id ? 'text-[#F28C28] scale-110' : ''}`} />
            <span>{item.label}</span>
          </button>
        ))}
      </div>

      <AnimatePresence>
        {error && (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            className="flex items-center gap-2 rounded-xl border border-[#F28C28] bg-[#FEF3E6] px-3.5 py-2.5 text-xs text-[#093C2D]"
          >
            <AlertCircle className="w-4 h-4 shrink-0 text-[#F28C28]" />
            <span>{error}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {(tab === 'all' || tab === 'upcoming' || tab === 'history') && (
        <motion.div
          key={tab}
          initial={prefersReduced ? false : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25 }}
        >
          {loading ? (
            <div className="space-y-3">
              {Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="h-20 rounded-2xl skeleton-shimmer border border-[#0F5C45]/12" />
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
                                  className="btn-micro inline-flex items-center gap-1 rounded-lg tangerine-cta px-2.5 py-1.5 text-[11px] whitespace-nowrap cursor-pointer"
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
                                  className="btn-micro inline-flex items-center gap-1 rounded-lg border border-[#0F5C45]/25 bg-[#F2F7F5] px-2.5 py-1.5 text-[11px] font-semibold text-[#0F5C45] hover:bg-[#093C2D] hover:text-[#FFFFFF] disabled:opacity-50 whitespace-nowrap cursor-pointer"
                                >
                                  {cancellingId === b.id ? (
                                    <Loader2 className="w-3 h-3 animate-spin" />
                                  ) : (
                                    <XCircle className="w-3 h-3" />
                                  )}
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
        </motion.div>
      )}

      {tab === 'saved' && (
        <motion.div
          key="saved"
          initial={prefersReduced ? false : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25 }}
          className="space-y-4"
        >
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
              {safeSaved.map((loc, idx) => (
                <motion.div
                  key={loc.id}
                  initial={prefersReduced ? false : { opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.3, delay: idx * 0.04 }}
                  className="white-card card-hover-lift rounded-2xl p-5 flex flex-col justify-between gap-4"
                >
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
                      className="btn-micro text-xs font-semibold text-[#093C2D]/70 hover:text-[#0F5C45] underline cursor-pointer"
                    >
                      Remove
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenBooking(loc)}
                      className="btn-micro rounded-lg tangerine-cta px-3.5 py-1.5 text-xs cursor-pointer"
                    >
                      Book Now
                    </button>
                  </div>
                </motion.div>
              ))}
            </div>
          )}
        </motion.div>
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

  const prefersReduced = useReducedMotion();
  const inputCls =
    'input-micro w-full rounded-xl border border-[#0F5C45]/20 bg-[#F2F7F5] px-3.5 py-2.5 text-sm text-[#093C2D] focus:border-[#0F5C45] focus:ring-2 focus:ring-[#F28C28] focus:outline-none';

  return (
    <motion.div
      initial={prefersReduced ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.32 }}
      className="max-w-2xl space-y-5"
    >
      <div>
        <h2 className="font-display text-2xl font-semibold text-[#093C2D]">Profile Settings</h2>
        <p className="text-xs text-[#093C2D]/70 mt-0.5">
          Manage your contact details and default Nagpur vehicle registration
        </p>
      </div>

      <form onSubmit={handleSubmit} className="white-card rounded-2xl p-6 space-y-4">
        <AnimatePresence>
          {error && (
            <motion.div
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              className="flex items-center gap-2 rounded-xl border border-[#F28C28] bg-[#FEF3E6] px-3 py-2 text-xs text-[#093C2D]"
            >
              <AlertCircle className="w-4 h-4 shrink-0 text-[#F28C28]" />
              <span>{error}</span>
            </motion.div>
          )}
          {savedMsg && (
            <motion.div
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              className="flex items-center gap-2 rounded-xl border border-[#0F5C45]/25 bg-[#E5EFE9] px-3 py-2 text-xs font-semibold text-[#0F5C45]"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0 text-[#0F5C45]" />
              <span>{savedMsg}</span>
            </motion.div>
          )}
        </AnimatePresence>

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
          <button
            type="submit"
            disabled={saving}
            className="btn-micro inline-flex items-center gap-2 rounded-xl tangerine-cta px-5 py-2.5 text-sm disabled:opacity-60 cursor-pointer"
          >
            {saving && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>{saving ? 'Saving...' : 'Save Changes'}</span>
          </button>
        </div>
      </form>
    </motion.div>
  );
}
