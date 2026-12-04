import { useEffect, useState, type FormEvent } from 'react';
import {
  Plus,
  Trash2,
  MapPin,
  Wrench,
  CheckCircle2,
  Ban,
  AlertCircle,
  Power,
  Navigation,
} from 'lucide-react';
import { apiFetch, ApiError } from '../lib/api';
import { ParkingMap } from './ParkingMap';
import { RevenueChart } from './RevenueChart';
import { StatusIndicator } from './StatusBadge';
import type { OwnerDashboardData, ParkingLocation, ParkingSlot } from '../types';

const FACILITY_IMAGES = [
  {
    label: 'Multi-Level Car Parking Building (India)',
    url: '/src/assets/images/real_guwahati_multilevel.jpg',
  },
  {
    label: 'Nagpur Zero Mile Metro Parking Hub',
    url: '/src/assets/images/real_nagpur_zeromile_metro.jpg',
  },
  {
    label: 'Metro EV Fast-Charging Station (Hyderabad)',
    url: '/src/assets/images/real_hyd_ev_charging.jpg',
  },
  {
    label: 'Public EV Charging Bay (Tata Tigor EV)',
    url: '/src/assets/images/real_tvm_ev_station.jpg',
  },
  {
    label: 'Bengaluru Airport Express Parking Lot',
    url: '/src/assets/images/real_bengaluru_airport_parking.jpg',
  },
  {
    label: 'Mumbai Terminal 2 Valet & Arrival Plaza',
    url: '/src/assets/images/real_mumbai_airport_t2.jpg',
  },
  {
    label: 'Nagpur Airport Metro Station',
    url: '/src/assets/images/real_nagpur_airport_metro.jpg',
  },
  {
    label: 'Nagpur Shankar Nagar Metro Pick-Up Bay',
    url: '/src/assets/images/real_nagpur_shankarnagar.jpg',
  },
  {
    label: 'NH-6 Highway FASTag Transit Plaza',
    url: '/src/assets/images/real_nh6_toll_plaza.jpg',
  },
  {
    label: 'Commercial Market Open Parking Lot',
    url: '/src/assets/images/real_panchkula_parking.jpg',
  },
  {
    label: 'Metro Commuter Two & Four-Wheeler Yard',
    url: '/src/assets/images/real_vaishali_metro_parking.jpg',
  },
  {
    label: 'EESL 142kW EV Charger Plaza',
    url: '/src/assets/images/real_idukki_ev_park.jpg',
  },
];

const AMENITY_OPTIONS = ['EV Charging', '24/7 CCTV', 'Covered', 'Wheelchair Access', 'FASTag Entry', 'UPI QR Pass', 'Valet Assist'];

interface OwnerViewsProps {
  activeSection: 'owner-dashboard' | 'owner-locations' | 'owner-bookings';
}

export function OwnerViews({ activeSection }: OwnerViewsProps) {
  const [data, setData] = useState<OwnerDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Create location form
  const [showAddLocation, setShowAddLocation] = useState(false);
  const [locName, setLocName] = useState('');
  const [locAddress, setLocAddress] = useState('');
  const [locCity, setLocCity] = useState('Nagpur, Maharashtra');
  const [locDesc, setLocDesc] = useState('');
  const [locPrice, setLocPrice] = useState('45');
  const [locOpenHours, setLocOpenHours] = useState('24/7');
  const [locLat, setLocLat] = useState(21.1458);
  const [locLng, setLocLng] = useState(79.0802);
  const [locImage, setLocImage] = useState(FACILITY_IMAGES[0].url);
  const [locAmenities, setLocAmenities] = useState<string[]>(['EV Charging', '24/7 CCTV', 'UPI QR Pass']);
  const [initialSlots, setInitialSlots] = useState('6');
  const [creatingLoc, setCreatingLoc] = useState(false);

  // Selected location for Slot Management
  const [managingLoc, setManagingLoc] = useState<ParkingLocation | null>(null);
  const [slots, setSlots] = useState<ParkingSlot[]>([]);
  const [slotsLoading, setSlotsLoading] = useState(false);

  // New slot form
  const [slotCode, setSlotCode] = useState('');
  const [slotFloor, setSlotFloor] = useState('Level 1');
  const [slotType, setSlotType] = useState<'standard' | 'compact' | 'ev' | 'accessible' | 'covered'>('standard');
  const [slotRate, setSlotRate] = useState('45');
  const [creatingSlot, setCreatingSlot] = useState(false);

  async function loadDashboard() {
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch<OwnerDashboardData>('/api/owner/dashboard');
      setData(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load owner dashboard.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadDashboard();
  }, []);

  async function loadLocationSlots(location: ParkingLocation) {
    setManagingLoc(location);
    setSlotRate(String(location.price_per_hour));
    setSlotsLoading(true);
    try {
      const res = await apiFetch<{ slots: ParkingSlot[] }>(`/api/locations/${location.id}`);
      setSlots(res.slots);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load slots.');
    } finally {
      setSlotsLoading(false);
    }
  }

  async function handleGeocodeAddress() {
    const query = `${locAddress} ${locCity}`.trim();
    if (query.length < 3) return;
    try {
      const res = await apiFetch<{ results: Array<{ lat: number; lng: number }> }>(
        `/api/geocode?q=${encodeURIComponent(query)}`,
      );
      if (res.results.length > 0) {
        setLocLat(Number(res.results[0].lat.toFixed(6)));
        setLocLng(Number(res.results[0].lng.toFixed(6)));
      }
    } catch {
      // ignore geocode failure
    }
  }

  async function handleCreateLocation(e: FormEvent) {
    e.preventDefault();
    setError('');
    setCreatingLoc(true);
    try {
      await apiFetch('/api/owner/locations', {
        method: 'POST',
        body: JSON.stringify({
          name: locName,
          address: locAddress,
          city: locCity,
          description: locDesc,
          latitude: locLat,
          longitude: locLng,
          price_per_hour: Number(locPrice),
          open_hours: locOpenHours,
          image_url: locImage,
          amenities: locAmenities,
          initial_slots: Number(initialSlots),
        }),
      });
      setShowAddLocation(false);
      setLocName('');
      setLocAddress('');
      setLocDesc('');
      await loadDashboard();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to add location.');
    } finally {
      setCreatingLoc(false);
    }
  }

  async function handleToggleLocationActive(loc: ParkingLocation) {
    setError('');
    try {
      await apiFetch(`/api/owner/locations/${loc.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ is_active: !loc.is_active }),
      });
      await loadDashboard();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update location.');
    }
  }

  async function handleUpdateLocationRate(loc: ParkingLocation, nextRate: number) {
    if (Number.isNaN(nextRate) || nextRate < 1) return;
    setError('');
    try {
      await apiFetch(`/api/owner/locations/${loc.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ price_per_hour: nextRate }),
      });
      await loadDashboard();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update price.');
    }
  }

  async function handleDeleteLocation(loc: ParkingLocation) {
    setError('');
    try {
      await apiFetch(`/api/owner/locations/${loc.id}`, { method: 'DELETE' });
      if (managingLoc?.id === loc.id) setManagingLoc(null);
      await loadDashboard();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to delete location.');
    }
  }

  async function handleAddSlot(e: FormEvent) {
    e.preventDefault();
    if (!managingLoc) return;
    setError('');
    setCreatingSlot(true);
    try {
      await apiFetch(`/api/owner/locations/${managingLoc.id}/slots`, {
        method: 'POST',
        body: JSON.stringify({
          slot_code: slotCode,
          floor: slotFloor,
          slot_type: slotType,
          hourly_rate: Number(slotRate),
        }),
      });
      setSlotCode('');
      await loadLocationSlots(managingLoc);
      await loadDashboard();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to add slot.');
    } finally {
      setCreatingSlot(false);
    }
  }

  async function handleChangeSlotStatus(slot: ParkingSlot, nextStatus: 'available' | 'maintenance' | 'disabled') {
    setError('');
    try {
      await apiFetch(`/api/owner/slots/${slot.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      if (managingLoc) await loadLocationSlots(managingLoc);
      await loadDashboard();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update slot.');
    }
  }

  async function handleDeleteSlot(slot: ParkingSlot) {
    setError('');
    try {
      await apiFetch(`/api/owner/slots/${slot.id}`, { method: 'DELETE' });
      if (managingLoc) await loadLocationSlots(managingLoc);
      await loadDashboard();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to delete slot.');
    }
  }

  if (loading && !data) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-24 rounded-lg bg-white border border-slate-200 animate-pulse" />
          ))}
        </div>
        <div className="h-64 rounded-lg bg-white border border-slate-200 animate-pulse" />
      </div>
    );
  }

  const stats = data?.stats || {
    totalLocations: 0,
    totalSlots: 0,
    availableSlots: 0,
    occupancyRate: 0,
    activeBookings: 0,
    totalBookings: 0,
    totalEarnings: 0,
  };

  return (
    <div className="space-y-6">
      {error && (
        <div className="flex items-center gap-2 rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {activeSection === 'owner-dashboard' && (
        <>
          <div>
            <h1 className="text-xl font-bold text-slate-900">Parking Owner Overview</h1>
            <p className="text-xs text-slate-500 mt-0.5">Monitor facility capacity, incoming reservations, and settled earnings</p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-xs text-slate-500">Owned Facilities</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                {stats.totalLocations}
              </div>
              <div className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
                {stats.totalSlots} configured bays
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-xs text-slate-500">Live Occupancy</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                {stats.occupancyRate}%
              </div>
              <div className="text-xs text-emerald-700 mt-1 font-mono tabular-nums">
                {stats.availableSlots} bays open now
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-xs text-slate-500">Incoming Bookings</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                {stats.activeBookings}
              </div>
              <div className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
                {stats.totalBookings} total reservations
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-xs text-slate-500">Settled Earnings</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                ₹{stats.totalEarnings.toFixed(2)}
              </div>
              <div className="text-xs text-slate-500 mt-1">Net parking fees</div>
            </div>
          </div>

          <RevenueChart
            title="Daily Parking Earnings"
            subtitle="Settled base parking revenue across your facilities"
            data={data?.revenueSeries || []}
            accentColor="#2563EB"
          />

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">Recent Incoming Reservations</h3>
              <span className="text-xs text-slate-500 font-mono tabular-nums">{data?.bookings.length || 0} records</span>
            </div>
            {!data || data.bookings.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                No customer bookings yet. Add a parking facility in My Facilities & Slots to start accepting bookings.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                      <th className="py-2.5 px-4">Ref</th>
                      <th className="py-2.5 px-4">Driver</th>
                      <th className="py-2.5 px-4">Facility · Bay</th>
                      <th className="py-2.5 px-4">Status</th>
                      <th className="py-2.5 px-4 text-right">Earnings</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-xs">
                    {data.bookings.slice(0, 6).map((b) => (
                      <tr key={b.id}>
                        <td className="py-2.5 px-4 font-mono font-semibold text-slate-900">{b.booking_ref}</td>
                        <td className="py-2.5 px-4">
                          <div className="text-slate-900">{b.customer_name}</div>
                          <div className="font-mono text-[11px] text-slate-500">{b.vehicle_plate}</div>
                        </td>
                        <td className="py-2.5 px-4">
                          {b.location_name} · <span className="font-mono">{b.slot_code}</span>
                        </td>
                        <td className="py-2.5 px-4">
                          <StatusIndicator status={b.status} />
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                          ₹{b.base_amount.toFixed(2)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      {activeSection === 'owner-locations' && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="text-xl font-bold text-slate-900">Manage Parking Facilities & Slots</h1>
              <p className="text-xs text-slate-500 mt-0.5">Add new garages, configure hourly rates, and manage bay availability</p>
            </div>
            <button
              type="button"
              onClick={() => setShowAddLocation((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>{showAddLocation ? 'Close Form' : 'Add Parking Location'}</span>
            </button>
          </div>

          {showAddLocation && (
            <form onSubmit={handleCreateLocation} className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
              <h2 className="text-base font-semibold text-slate-900">Register New Parking Facility</h2>
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-7 space-y-3.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Facility Name</label>
                      <input
                        type="text"
                        required
                        minLength={3}
                        value={locName}
                        onChange={(e) => setLocName(e.target.value)}
                        placeholder="Sitabuldi Multi-Level Smart Garage"
                        className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">City &amp; State</label>
                      <input
                        type="text"
                        required
                        value={locCity}
                        onChange={(e) => setLocCity(e.target.value)}
                        placeholder="Nagpur, Maharashtra"
                        className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Street / Locality Address</label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        required
                        value={locAddress}
                        onChange={(e) => setLocAddress(e.target.value)}
                        placeholder="Variety Square, Sitabuldi Main Road"
                        className="flex-1 rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={handleGeocodeAddress}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap"
                      >
                        <Navigation className="w-3.5 h-3.5" />
                        <span>Find Pin</span>
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Hourly Rate (₹)</label>
                      <input
                        type="number"
                        step="1"
                        min="1"
                        max="5000"
                        required
                        value={locPrice}
                        onChange={(e) => setLocPrice(e.target.value)}
                        className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-mono tabular-nums focus:border-blue-600 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Initial Bays</label>
                      <input
                        type="number"
                        min="1"
                        max="24"
                        required
                        value={initialSlots}
                        onChange={(e) => setInitialSlots(e.target.value)}
                        className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-mono tabular-nums focus:border-blue-600 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Open Hours</label>
                      <input
                        type="text"
                        value={locOpenHours}
                        onChange={(e) => setLocOpenHours(e.target.value)}
                        placeholder="24/7"
                        className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Facility Visual Preset</label>
                    <select
                      value={locImage}
                      onChange={(e) => setLocImage(e.target.value)}
                      className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm bg-white focus:border-blue-600 focus:outline-none"
                    >
                      {FACILITY_IMAGES.map((img) => (
                        <option key={img.url} value={img.url}>
                          {img.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">Amenities</label>
                    <div className="flex flex-wrap gap-2">
                      {AMENITY_OPTIONS.map((am) => {
                        const checked = locAmenities.includes(am);
                        return (
                          <button
                            key={am}
                            type="button"
                            onClick={() =>
                              setLocAmenities((prev) =>
                                checked ? prev.filter((item) => item !== am) : [...prev, am],
                              )
                            }
                            className={`rounded-md border px-2.5 py-1 text-xs transition-colors ${
                              checked
                                ? 'border-blue-600 bg-blue-50 text-blue-700 font-medium'
                                : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                            }`}
                          >
                            {am}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Description</label>
                    <textarea
                      rows={2}
                      value={locDesc}
                      onChange={(e) => setLocDesc(e.target.value)}
                      placeholder="Access instructions, clearance height, EV fast chargers..."
                      className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="lg:col-span-5 space-y-2">
                  <label className="block text-xs font-medium text-slate-700">
                    Pin Exact Coordinates on OpenStreetMap
                  </label>
                  <ParkingMap
                    locations={[]}
                    interactivePicker={{
                      lat: locLat,
                      lng: locLng,
                      onPick: (lat, lng) => {
                        setLocLat(lat);
                        setLocLng(lng);
                      },
                    }}
                    heightClass="h-[320px]"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowAddLocation(false)}
                  className="rounded-md border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creatingLoc}
                  className="rounded-md bg-slate-900 px-5 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-60"
                >
                  {creatingLoc ? 'Publishing...' : 'Create Parking Location'}
                </button>
              </div>
            </form>
          )}

          {/* Owned Locations Grid */}
          {!data || data.locations.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
              <MapPin className="w-8 h-8 text-slate-400 mx-auto mb-3" />
              <h3 className="text-sm font-semibold text-slate-900">No parking facilities registered under your account</h3>
              <p className="text-xs text-slate-500 mt-1 mb-4">
                Publish your first garage or parking lot to configure bays and receive reservations.
              </p>
              <button
                type="button"
                onClick={() => setShowAddLocation(true)}
                className="rounded-md bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700"
              >
                Add First Location
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {data.locations.map((loc) => (
                <div key={loc.id} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900">{loc.name}</h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {loc.address}, {loc.city}
                      </p>
                    </div>
                    <StatusIndicator status={loc.is_active ? loc.approval_status : 'disabled'} />
                  </div>

                  <div className="grid grid-cols-3 gap-3 text-xs border-y border-slate-100 py-3">
                    <div>
                      <span className="text-slate-500 block">Base Rate</span>
                      <div className="flex items-center gap-1 mt-0.5">
                        <span className="font-mono font-semibold text-slate-900">₹{loc.price_per_hour.toFixed(2)}/hr</span>
                        <button
                          type="button"
                          onClick={() => {
                            const next = loc.price_per_hour + 5;
                            handleUpdateLocationRate(loc, next);
                          }}
                          title="Increase rate by ₹5"
                          className="text-[11px] text-blue-600 hover:underline ml-1"
                        >
                          +₹5
                        </button>
                      </div>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Open Bays</span>
                      <span className="font-mono tabular-nums font-semibold text-slate-900">
                        {loc.available_slots}/{loc.total_slots}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Hours</span>
                      <span className="font-medium text-slate-800">{loc.open_hours}</span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => loadLocationSlots(loc)}
                        className="rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap"
                      >
                        Manage Bays
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleLocationActive(loc)}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                      >
                        <Power className="w-3.5 h-3.5" />
                        <span>{loc.is_active ? 'Pause' : 'Activate'}</span>
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteLocation(loc)}
                      className="inline-flex items-center gap-1 rounded-md border border-red-200 px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 whitespace-nowrap"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Slot CRUD Drawer / Panel */}
          {managingLoc && (
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
                <div>
                  <h3 className="text-base font-semibold text-slate-900">
                    Parking Slots · {managingLoc.name}
                  </h3>
                  <p className="text-xs text-slate-500">Add new bays, toggle maintenance mode, or remove unused slots</p>
                </div>
                <button
                  type="button"
                  onClick={() => setManagingLoc(null)}
                  className="text-xs font-medium text-slate-600 hover:text-slate-900"
                >
                  Close Slot Manager
                </button>
              </div>

              <form onSubmit={handleAddSlot} className="grid grid-cols-1 sm:grid-cols-5 gap-3 items-end bg-slate-50 p-4 rounded-lg border border-slate-200">
                <div>
                  <label className="block text-[11px] font-medium text-slate-700 mb-1">Bay Code</label>
                  <input
                    type="text"
                    required
                    value={slotCode}
                    onChange={(e) => setSlotCode(e.target.value.toUpperCase())}
                    placeholder="EV-03"
                    className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-mono uppercase focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-700 mb-1">Floor / Zone</label>
                  <input
                    type="text"
                    required
                    value={slotFloor}
                    onChange={(e) => setSlotFloor(e.target.value)}
                    placeholder="Level 1"
                    className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-700 mb-1">Bay Type</label>
                  <select
                    value={slotType}
                    onChange={(e) => setSlotType(e.target.value as typeof slotType)}
                    className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs focus:border-blue-600 focus:outline-none"
                  >
                    <option value="standard">Standard</option>
                    <option value="ev">EV Charging</option>
                    <option value="covered">Covered</option>
                    <option value="compact">Compact</option>
                    <option value="accessible">Accessible</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-700 mb-1">Hourly Rate (₹)</label>
                  <input
                    type="number"
                    step="1"
                    min="1"
                    max="5000"
                    required
                    value={slotRate}
                    onChange={(e) => setSlotRate(e.target.value)}
                    className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-mono tabular-nums focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={creatingSlot}
                  className="rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-60 whitespace-nowrap"
                >
                  {creatingSlot ? 'Adding...' : 'Add Bay'}
                </button>
              </form>

              {slotsLoading ? (
                <div className="py-6 text-center text-xs text-slate-500">Loading bays...</div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                        <th className="py-2.5 px-3">Bay Code</th>
                        <th className="py-2.5 px-3">Floor</th>
                        <th className="py-2.5 px-3">Type</th>
                        <th className="py-2.5 px-3">Rate</th>
                        <th className="py-2.5 px-3">Status</th>
                        <th className="py-2.5 px-3 text-right">Manage</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 text-xs">
                      {slots.map((s) => (
                        <tr key={s.id}>
                          <td className="py-2.5 px-3 font-mono font-semibold text-slate-900">{s.slot_code}</td>
                          <td className="py-2.5 px-3 text-slate-600">{s.floor}</td>
                          <td className="py-2.5 px-3 capitalize text-slate-700">{s.slot_type}</td>
                          <td className="py-2.5 px-3 font-mono tabular-nums text-slate-900">₹{s.hourly_rate.toFixed(2)}/hr</td>
                          <td className="py-2.5 px-3">
                            <StatusIndicator status={s.status} />
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleChangeSlotStatus(s, 'available')}
                                title="Set Available"
                                className="p-1.5 rounded border border-slate-200 text-emerald-700 hover:bg-emerald-50"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleChangeSlotStatus(s, 'maintenance')}
                                title="Set Maintenance"
                                className="p-1.5 rounded border border-slate-200 text-amber-700 hover:bg-amber-50"
                              >
                                <Wrench className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleChangeSlotStatus(s, 'disabled')}
                                title="Disable Bay"
                                className="p-1.5 rounded border border-slate-200 text-slate-600 hover:bg-slate-100"
                              >
                                <Ban className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteSlot(s)}
                                title="Delete Bay"
                                className="p-1.5 rounded border border-red-200 text-red-700 hover:bg-red-50"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </>
      )}

      {activeSection === 'owner-bookings' && (
        <div className="space-y-4">
          <div>
            <h1 className="text-xl font-bold text-slate-900">Facility Bookings & Earnings</h1>
            <p className="text-xs text-slate-500 mt-0.5">Complete ledger of customer reservations across your parking locations</p>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            {!data || data.bookings.length === 0 ? (
              <div className="p-10 text-center text-xs text-slate-500">No bookings recorded for your locations yet.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                      <th className="py-3 px-4">Ref</th>
                      <th className="py-3 px-4">Customer</th>
                      <th className="py-3 px-4">Location · Bay</th>
                      <th className="py-3 px-4">Window</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4">Payment</th>
                      <th className="py-3 px-4 text-right">Owner Earnings</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-xs">
                    {data.bookings.map((b) => (
                      <tr key={b.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4 font-mono font-semibold text-slate-900">{b.booking_ref}</td>
                        <td className="py-3 px-4">
                          <div className="text-slate-900 font-medium">{b.customer_name}</div>
                          <div className="text-[11px] text-slate-500 font-mono">{b.vehicle_plate}</div>
                        </td>
                        <td className="py-3 px-4">
                          <div>{b.location_name}</div>
                          <div className="text-[11px] text-slate-500 font-mono">Bay {b.slot_code}</div>
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums text-slate-600">
                          {new Date(b.start_time).toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short' })} ({b.hours}h)
                        </td>
                        <td className="py-3 px-4">
                          <StatusIndicator status={b.status} />
                        </td>
                        <td className="py-3 px-4">
                          <StatusIndicator status={b.payment_status} />
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                          ₹{b.base_amount.toFixed(2)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
