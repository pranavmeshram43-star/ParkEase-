import { useEffect, useState, type FormEvent } from 'react';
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
} from 'lucide-react';
import { apiFetch, ApiError } from '../lib/api';
import { ParkingMap } from './ParkingMap';
import { StatusIndicator } from './StatusBadge';
import type { Booking, ParkingLocation, User } from '../types';

interface ExploreParkingViewProps {
  locations: ParkingLocation[];
  loading: boolean;
  startTime: string;
  endTime: string;
  searchQuery: string;
  slotType: string;
  cityFilter: string;
  fallbackNearby: boolean;
  onSearchQueryChange: (val: string) => void;
  onNearCoordsChange: (coords: { lat: number; lng: number } | null) => void;
  onSlotTypeChange: (val: string) => void;
  onCityFilterChange: (val: string) => void;
  onWindowChange: (startIso: string, endIso: string) => void;
  onResetFilters: () => void;
  onOpenBooking: (location: ParkingLocation) => void;
}

const INDIAN_CITY_FILTERS = [
  { value: 'all', label: 'All Indian Cities' },
  { value: 'Nagpur', label: 'Nagpur (20+)' },
  { value: 'Pune', label: 'Pune' },
  { value: 'Mumbai', label: 'Mumbai' },
  { value: 'Navi Mumbai', label: 'Navi Mumbai' },
  { value: 'Bengaluru', label: 'Bengaluru' },
  { value: 'New Delhi', label: 'New Delhi' },
  { value: 'Gurugram', label: 'Gurugram' },
  { value: 'Hyderabad', label: 'Hyderabad' },
  { value: 'Chennai', label: 'Chennai' },
  { value: 'Ahmedabad', label: 'Ahmedabad' },
];

function toLocalInput(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const offset = d.getTimezoneOffset() * 60000;
  return new Date(d.getTime() - offset).toISOString().slice(0, 16);
}

export function ExploreParkingView({
  locations,
  loading,
  startTime,
  endTime,
  searchQuery,
  slotType,
  cityFilter,
  fallbackNearby,
  onSearchQueryChange,
  onNearCoordsChange,
  onSlotTypeChange,
  onCityFilterChange,
  onWindowChange,
  onResetFilters,
  onOpenBooking,
}: ExploreParkingViewProps) {
  const [selectedLocId, setSelectedLocId] = useState<string | null>(locations[0]?.id || null);
  const [focusCoords, setFocusCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [geoLabel, setGeoLabel] = useState('');
  const [geoSearching, setGeoSearching] = useState(false);
  const [imgErrors, setImgErrors] = useState<Record<string, boolean>>({});
  const [visibleCount, setVisibleCount] = useState(12);

  useEffect(() => {
    if (locations.length > 0 && !locations.some((l) => l.id === selectedLocId)) {
      setSelectedLocId(locations[0].id);
    }
  }, [locations, selectedLocId]);

  useEffect(() => {
    setVisibleCount(12);
  }, [searchQuery, slotType, cityFilter]);

  async function handleGeocodeSearch(e: FormEvent) {
    e.preventDefault();
    if (searchQuery.trim().length < 2) return;
    setGeoSearching(true);
    setGeoLabel('');
    try {
      const res = await apiFetch<{ results: Array<{ displayName: string; lat: number; lng: number }> }>(
        `/api/geocode?q=${encodeURIComponent(searchQuery.trim())}`,
      );
      if (res.results.length > 0) {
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
    <div className="space-y-6">
      {/* Compact Hero Banner */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 bg-white border border-slate-200 rounded-xl overflow-hidden items-stretch">
        <div className="lg:col-span-7 p-6 lg:p-8 flex flex-col justify-between gap-5">
          <div>
            <p className="text-xs font-medium text-blue-600 mb-2">India Smart Urban Parking Network</p>
            <h1 className="text-2xl lg:text-3xl font-bold text-slate-900 tracking-tight text-balance">
              Find verified parking bays in Nagpur &amp; across India with live slot availability
            </h1>
            <p className="text-sm text-slate-600 mt-2.5 max-w-xl leading-relaxed">
              Browse nearby facilities across Wadi, Sitabuldi, Dharampeth, MIHAN, Sadar &amp; Civil Lines on OpenStreetMap, filter for EV charging or covered bays, and pay via UPI, RuPay/Cards, or Wallet.
            </p>
          </div>

          <form onSubmit={handleGeocodeSearch} className="space-y-3">
            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => onSearchQueryChange(e.target.value)}
                  placeholder="Search area, street, or city (e.g. Wadi, Sitabuldi, Dharampeth, Nagpur)..."
                  className="w-full rounded-md border border-slate-300 pl-9 pr-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={geoSearching}
                className="inline-flex items-center justify-center gap-1.5 rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
              >
                <Navigation className="w-3.5 h-3.5" />
                <span>{geoSearching ? 'Locating...' : 'Locate on Map'}</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
              <span>Popular Nagpur hubs:</span>
              {['Wadi', 'Sitabuldi', 'Dharampeth', 'MIHAN', 'Sadar', 'Civil Lines'].map((area) => (
                <button
                  key={area}
                  type="button"
                  onClick={() => {
                    onNearCoordsChange(null);
                    onCityFilterChange('all');
                    setGeoLabel('');
                    onSearchQueryChange(area);
                  }}
                  className={`font-medium transition-colors ${
                    searchQuery.toLowerCase() === area.toLowerCase()
                      ? 'text-blue-700 underline'
                      : 'text-slate-700 hover:text-blue-600 hover:underline'
                  }`}
                >
                  {area}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="flex items-center gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5">
                <Clock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                <span className="text-xs text-slate-500 shrink-0">From</span>
                <input
                  type="datetime-local"
                  value={toLocalInput(startTime)}
                  onChange={(e) => {
                    if (e.target.value) onWindowChange(new Date(e.target.value).toISOString(), endTime);
                  }}
                  className="w-full bg-transparent text-xs font-mono tabular-nums text-slate-800 focus:outline-none"
                />
              </div>
              <div className="flex items-center gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5">
                <Clock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                <span className="text-xs text-slate-500 shrink-0">Until</span>
                <input
                  type="datetime-local"
                  value={toLocalInput(endTime)}
                  onChange={(e) => {
                    if (e.target.value) onWindowChange(startTime, new Date(e.target.value).toISOString());
                  }}
                  className="w-full bg-transparent text-xs font-mono tabular-nums text-slate-800 focus:outline-none"
                />
              </div>
            </div>
          </form>
        </div>

        <div className="lg:col-span-5 relative min-h-[220px] bg-slate-100">
          <img
            src="/src/assets/images/real_guwahati_multilevel.jpg"
            alt="Real multi-level Indian car parking building and urban parking bay yard"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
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
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  slotType === item.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <select
            aria-label="Filter by Indian city"
            value={cityFilter}
            onChange={(e) => {
              onCityFilterChange(e.target.value);
              setFocusCoords(null);
            }}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-800 focus:border-blue-600 focus:outline-none"
          >
            {INDIAN_CITY_FILTERS.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-3 text-xs text-slate-500 font-mono tabular-nums">
          <span>
            {locations.length} {locations.length === 1 ? 'facility' : 'facilities'} matched
            {geoLabel ? ` · Near ${geoLabel}` : ''}
          </span>
          {(searchQuery || slotType !== 'all' || cityFilter !== 'all' || geoLabel) && (
            <button
              type="button"
              onClick={() => {
                setGeoLabel('');
                setFocusCoords(null);
                onResetFilters();
              }}
              className="font-sans text-xs font-medium text-blue-600 hover:underline"
            >
              Reset
            </button>
          )}
        </div>
      </div>

      {fallbackNearby && geoLabel && (
        <div className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-2.5 text-xs text-blue-800 flex items-center justify-between gap-3">
          <span>
            No facility directly named &ldquo;{searchQuery}&rdquo; yet—showing nearest registered facilities sorted by distance from {geoLabel}.
          </span>
          <button
            type="button"
            onClick={() => {
              setGeoLabel('');
              setFocusCoords(null);
              onResetFilters();
            }}
            className="font-medium underline shrink-0"
          >
            Show All
          </button>
        </div>
      )}

      {/* Split Map + Parking Cards */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-7 space-y-4">
          {loading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="h-72 rounded-xl border border-slate-200 bg-white animate-pulse" />
              ))}
            </div>
          ) : locations.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
              <MapPin className="w-8 h-8 text-slate-400 mx-auto" />
              <div>
                <h3 className="text-sm font-semibold text-slate-900">No parking facilities match your filters</h3>
                <p className="text-xs text-slate-500 mt-1">
                  Click &ldquo;Locate on Map&rdquo; to find nearest facilities by coordinates, or reset filters to view all locations.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setGeoLabel('');
                  setFocusCoords(null);
                  onResetFilters();
                }}
                className="rounded-md bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 transition-colors"
              >
                Reset Search & Filters
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {locations.slice(0, visibleCount).map((loc) => {
                  const isSelected = loc.id === selectedLocId;
                  const hasOpen = loc.available_slots > 0;

                return (
                  <div
                    key={loc.id}
                    onClick={() => setSelectedLocId(loc.id)}
                    className={`bg-white border rounded-xl overflow-hidden transition-colors cursor-pointer flex flex-col ${
                      isSelected ? 'border-blue-600 ring-1 ring-blue-600' : 'border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="relative h-40 bg-slate-100 overflow-hidden">
                      {!imgErrors[loc.id] ? (
                        <img
                          src={loc.image_url}
                          alt={loc.name}
                          referrerPolicy="no-referrer"
                          onError={() => setImgErrors((prev) => ({ ...prev, [loc.id]: true }))}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex flex-col items-center justify-center bg-slate-100 text-slate-400">
                          <Car className="w-8 h-8 mb-1" />
                          <span className="text-xs">{loc.city}</span>
                        </div>
                      )}
                    </div>

                    <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="text-sm font-semibold text-slate-900 leading-snug">{loc.name}</h3>
                          <div className="text-right shrink-0">
                            <span className="font-mono tabular-nums text-sm font-bold text-slate-900">
                              ₹{loc.price_per_hour.toFixed(2)}
                            </span>
                            <span className="text-[11px] text-slate-500">/hr</span>
                          </div>
                        </div>

                        <div className="mt-1 text-xs text-slate-500 flex items-center gap-1.5 flex-wrap">
                          <span>{loc.address}</span>
                          <span aria-hidden="true">·</span>
                          <span>{loc.city}</span>
                          {loc.distance_km !== undefined && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono tabular-nums text-blue-700 font-medium">
                                {loc.distance_km} km away
                              </span>
                            </>
                          )}
                        </div>

                        <div className="mt-2.5 text-xs flex items-center gap-2 flex-wrap">
                          <span className={`font-medium font-mono tabular-nums ${hasOpen ? 'text-emerald-700' : 'text-red-700'}`}>
                            {loc.available_slots}/{loc.total_slots} bays open
                          </span>
                          <span className="text-slate-300" aria-hidden="true">·</span>
                          <span className="text-slate-600">{loc.open_hours}</span>
                          {Number(loc.available_ev_slots) > 0 && (
                            <>
                              <span className="text-slate-300" aria-hidden="true">·</span>
                              <span className="inline-flex items-center gap-1 text-blue-700 font-medium">
                                <Zap className="w-3 h-3" /> {loc.available_ev_slots} EV
                              </span>
                            </>
                          )}
                        </div>

                        {loc.amenities.length > 0 && (
                          <div className="mt-2 text-[11px] text-slate-500 truncate">
                            {loc.amenities.join(' · ')}
                          </div>
                        )}
                      </div>

                      <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedLocId(loc.id);
                            setFocusCoords({ lat: loc.latitude, lng: loc.longitude });
                          }}
                          className="text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap"
                        >
                          Center on Map
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenBooking(loc);
                          }}
                          className="rounded-md bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0"
                        >
                          View Slots & Book
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
              </div>

              {locations.length > visibleCount && (
                <div className="flex items-center justify-between bg-white border border-slate-200 rounded-xl px-4 py-3">
                  <span className="text-xs text-slate-600 font-mono tabular-nums">
                    Showing {Math.min(visibleCount, locations.length)} of {locations.length} parking facilities
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setVisibleCount((prev) => prev + 12)}
                      className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                    >
                      Show 12 More
                    </button>
                    <button
                      type="button"
                      onClick={() => setVisibleCount(locations.length)}
                      className="rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap"
                    >
                      Show All ({locations.length})
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="xl:col-span-5 xl:sticky xl:top-20 space-y-3">
          <div className="bg-white border border-slate-200 rounded-xl p-3">
            <div className="flex items-center justify-between px-1 pb-2.5">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">Interactive OpenStreetMap</h2>
                <p className="text-xs text-slate-500">Click any rate pin to inspect location details</p>
              </div>
              {selectedLocId && (
                <button
                  type="button"
                  onClick={() => {
                    const found = locations.find((l) => l.id === selectedLocId);
                    if (found) onOpenBooking(found);
                  }}
                  className="rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap"
                >
                  Book Selected
                </button>
              )}
            </div>
            <ParkingMap
              locations={locations}
              selectedLocationId={selectedLocId}
              focusCoords={focusCoords}
              onSelectLocation={(loc) => setSelectedLocId(loc.id)}
              heightClass="h-[460px]"
            />
          </div>
        </div>
      </div>
    </div>
  );
}

interface CustomerBookingsViewProps {
  bookings: Booking[];
  loading: boolean;
  onRefresh: () => void;
  onResumePayment: (booking: Booking) => void;
  onExplore: () => void;
}

export function CustomerBookingsView({
  bookings,
  loading,
  onRefresh,
  onResumePayment,
  onExplore,
}: CustomerBookingsViewProps) {
  const [filter, setFilter] = useState<'all' | 'upcoming' | 'pending' | 'completed' | 'cancelled'>('all');
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [error, setError] = useState('');

  const filtered = bookings.filter((b) => {
    if (filter === 'upcoming') return b.status === 'confirmed' || b.status === 'active';
    if (filter === 'pending') return b.status === 'pending_payment' || b.payment_status === 'pending' || b.payment_status === 'failed';
    if (filter === 'completed') return b.status === 'completed';
    if (filter === 'cancelled') return b.status === 'cancelled';
    return true;
  });

  async function handleCancel(bookingId: string) {
    setError('');
    setCancellingId(bookingId);
    try {
      await apiFetch(`/api/bookings/${bookingId}/cancel`, { method: 'POST' });
      onRefresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to cancel booking.');
    } finally {
      setCancellingId(null);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">My Parking Bookings</h1>
          <p className="text-xs text-slate-500 mt-0.5">Track active passes, complete pending checkouts, or cancel eligible bookings</p>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
          {[
            { id: 'all', label: 'All' },
            { id: 'upcoming', label: 'Confirmed' },
            { id: 'pending', label: 'Action Needed' },
            { id: 'completed', label: 'Completed' },
            { id: 'cancelled', label: 'Cancelled' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id as typeof filter)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                filter === tab.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="space-y-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-20 rounded-lg bg-white border border-slate-200 animate-pulse" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
          <Car className="w-8 h-8 text-slate-400 mx-auto mb-3" />
          <h3 className="text-sm font-semibold text-slate-900">No bookings in this view</h3>
          <p className="text-xs text-slate-500 mt-1 mb-4">Reserve a nearby parking bay on the map to get started.</p>
          <button
            type="button"
            onClick={onExplore}
            className="rounded-md bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 transition-colors"
          >
            Browse Parking Locations
          </button>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                  <th className="py-3 px-4">Reference</th>
                  <th className="py-3 px-4">Facility & Bay</th>
                  <th className="py-3 px-4">Schedule</th>
                  <th className="py-3 px-4">Booking Status</th>
                  <th className="py-3 px-4">Payment</th>
                  <th className="py-3 px-4 text-right">Total</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs">
                {filtered.map((b) => {
                  const canPay = b.status === 'pending_payment' && b.payment_status !== 'success';
                  const canCancel = b.status === 'pending_payment' || b.status === 'confirmed';

                  return (
                    <tr key={b.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3 px-4">
                        <div className="font-mono font-semibold text-slate-900">{b.booking_ref}</div>
                        <div className="font-mono text-[11px] text-slate-500">{b.vehicle_plate}</div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">{b.location_name}</div>
                        <div className="text-[11px] text-slate-500">
                          Bay <span className="font-mono">{b.slot_code}</span> · {b.floor}
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-slate-700">
                        <div>{new Date(b.start_time).toLocaleDateString('en-IN')}</div>
                        <div className="text-[11px] text-slate-500">
                          {new Date(b.start_time).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })} –{' '}
                          {new Date(b.end_time).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })} ({b.hours}h)
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <StatusIndicator status={b.status} />
                      </td>
                      <td className="py-3 px-4">
                        <StatusIndicator status={b.payment_status} />
                        {b.transaction_id && (
                          <div className="font-mono text-[10px] text-slate-400 mt-0.5">{b.transaction_id}</div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                        ₹{b.total_amount.toFixed(2)}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-2 justify-end">
                          {canPay && (
                            <button
                              type="button"
                              onClick={() => onResumePayment(b)}
                              className="inline-flex items-center gap-1 rounded-md bg-blue-600 px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-blue-700 whitespace-nowrap"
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
                              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-red-50 hover:text-red-700 hover:border-red-200 disabled:opacity-50 whitespace-nowrap"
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
      setSavedMsg('Profile and vehicle details updated.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to save profile.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="max-w-2xl space-y-5">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Account & Vehicle Profile</h1>
        <p className="text-xs text-slate-500 mt-0.5">Manage your contact details and default license plate for faster checkout</p>
      </div>

      <form onSubmit={handleSubmit} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        {error && (
          <div className="flex items-center gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
        {savedMsg && (
          <div className="flex items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{savedMsg}</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
            <input
              type="text"
              required
              minLength={2}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Email (Read-Only)</label>
            <input
              type="email"
              disabled
              value={user.email}
              className="w-full rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-500"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Phone Number</label>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+91 98230 12345"
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Account Role</label>
            <input
              type="text"
              disabled
              value={user.role.toUpperCase()}
              className="w-full rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-mono text-slate-600"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Default Vehicle Registration Number</label>
            <input
              type="text"
              value={plate}
              onChange={(e) => setPlate(e.target.value.toUpperCase())}
              placeholder="MH31AB1234"
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-mono uppercase focus:border-blue-600 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Vehicle Model</label>
            <input
              type="text"
              value={model}
              onChange={(e) => setModel(e.target.value)}
              placeholder="Tata Nexon EV"
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
            />
          </div>
        </div>

        <div className="pt-2 flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="rounded-md bg-slate-900 px-5 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60 transition-colors"
          >
            {saving ? 'Saving...' : 'Save Changes'}
          </button>
        </div>
      </form>
    </div>
  );
}
