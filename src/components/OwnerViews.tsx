import { useEffect, useRef, useState, type DragEvent, type FormEvent } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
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
  UploadCloud,
  ImageOff,
  Eye,
  X,
  Bell,
  RefreshCw,
  Images,
  Building2,
  Loader2,
} from 'lucide-react';
import { apiFetch, ApiError } from '../lib/api';
import { ParkingMap } from './ParkingMap';
import { RevenueChart } from './RevenueChart';
import { StatusIndicator } from './StatusBadge';
import { NotificationsPanel } from './NotificationBell';
import { CustomerProfileView } from './CustomerViews';
import { ParkEaseLogo } from './ParkEaseLogo';
import type { AppNotification, Booking, OwnerDashboardData, ParkingLocation, ParkingSlot, User } from '../types';

const AMENITY_OPTIONS = [
  'EV Charging',
  '24/7 CCTV',
  'Covered',
  'Wheelchair Access',
  'FASTag Entry',
  'UPI QR Pass',
  'Valet Assist',
];

export type OwnerSection =
  | 'owner-dashboard'
  | 'owner-locations'
  | 'owner-slots'
  | 'owner-bookings'
  | 'owner-notifications'
  | 'owner-profile';

interface OwnerViewsProps {
  activeSection: OwnerSection;
  user: User;
  notifications: AppNotification[];
  onRefreshNotifications: () => void;
  onUserUpdated: (user: User) => void;
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      reject(new Error('Please select JPEG, PNG, or WEBP images only.'));
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      reject(new Error(`"${file.name}" exceeds the 5 MB limit.`));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error(`Failed to read "${file.name}".`));
    reader.readAsDataURL(file);
  });
}

function getLocationPhotos(loc: ParkingLocation): string[] {
  if (Array.isArray(loc.image_urls) && loc.image_urls.length > 0) {
    return loc.image_urls;
  }
  return loc.image_url ? [loc.image_url] : [];
}

export function OwnerViews({
  activeSection,
  user,
  notifications,
  onRefreshNotifications,
  onUserUpdated,
}: OwnerViewsProps) {
  const prefersReduced = useReducedMotion();
  const [data, setData] = useState<OwnerDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Booking detail modal
  const [selectedBooking, setSelectedBooking] = useState<Booking | null>(null);

  // Create location form
  const [showAddLocation, setShowAddLocation] = useState(false);
  const [locName, setLocName] = useState('');
  const [locAddress, setLocAddress] = useState('');
  const [locCity, setLocCity] = useState('Nagpur, Maharashtra');
  const [locDesc, setLocDesc] = useState('');
  const [locPrice, setLocPrice] = useState('45');
  const [locOpenHours, setLocOpenHours] = useState('24/7');
  const [locVehicleTypes, setLocVehicleTypes] = useState<'2W & 4W' | '4W Only' | '2W Only'>('2W & 4W');
  const [locLat, setLocLat] = useState(21.1458);
  const [locLng, setLocLng] = useState(79.0802);

  // Multi-photo draft list (NO fake stock photo auto-assigned)
  const [locImages, setLocImages] = useState<string[]>([]);
  const [uploadingDraftPhoto, setUploadingDraftPhoto] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [locAmenities, setLocAmenities] = useState<string[]>(['EV Charging', '24/7 CCTV', 'UPI QR Pass']);
  const [initialSlots, setInitialSlots] = useState('6');
  const [creatingLoc, setCreatingLoc] = useState(false);

  // Per-location photo upload state
  const [photoBusyLocId, setPhotoBusyLocId] = useState<string | null>(null);
  const [dragLocId, setDragLocId] = useState<string | null>(null);
  const draftFileInputRef = useRef<HTMLInputElement | null>(null);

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

  async function loadLocationSlots(location: ParkingLocation) {
    setManagingLoc(location);
    setSlotRate(String(location.price_per_hour));
    setSlotsLoading(true);
    try {
      const res = await apiFetch<{ slots: ParkingSlot[] }>(`/api/locations/${location.id}`);
      setSlots(Array.isArray(res?.slots) ? res.slots : []);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load slots.');
    } finally {
      setSlotsLoading(false);
    }
  }

  async function loadDashboard(silent = false) {
    if (!silent) {
      setLoading(true);
      setError('');
    }
    try {
      const res = await apiFetch<OwnerDashboardData>('/api/owner/dashboard');
      setData(res);
      if (managingLoc) {
        const refreshed = res.locations.find((l) => l.id === managingLoc.id) || null;
        setManagingLoc(refreshed);
      }
      return res;
    } catch (err) {
      if (!silent) {
        setError(err instanceof ApiError ? err.message : 'Unable to load owner dashboard.');
      }
      return null;
    } finally {
      if (!silent) {
        setLoading(false);
      }
    }
  }

  useEffect(() => {
    let active = true;
    loadDashboard().then((res) => {
      if (!active || !res) return;
      if (activeSection === 'owner-slots' && res.locations.length > 0) {
        const target =
          (managingLoc && res.locations.find((l) => l.id === managingLoc.id)) || res.locations[0];
        if (target) {
          loadLocationSlots(target);
        }
      }
    });
    onRefreshNotifications();

    const timer = window.setInterval(() => {
      if (!active) return;
      loadDashboard(true);
      onRefreshNotifications();
    }, 15000);

    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [activeSection]);

  async function handleDraftPhotoFiles(fileList: FileList | File[]) {
    const files = Array.from(fileList);
    if (files.length === 0) return;

    const remaining = Math.max(0, 6 - locImages.length);
    if (remaining === 0) {
      setError('Maximum 6 draft photos can be attached before publishing. You can add up to 8 after creation.');
      return;
    }

    setError('');
    setUploadingDraftPhoto(true);
    try {
      const uploaded: string[] = [];
      for (const file of files.slice(0, remaining)) {
        const dataUrl = await fileToDataUrl(file);
        const res = await apiFetch<{ imageUrl: string }>('/api/owner/photos', {
          method: 'POST',
          body: JSON.stringify({ dataUrl }),
        });
        uploaded.push(res.imageUrl);
      }
      setLocImages((prev) => Array.from(new Set([...prev, ...uploaded])).slice(0, 6));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to upload photos.');
    } finally {
      setUploadingDraftPhoto(false);
    }
  }

  async function handleDraftPhotoReplace(index: number, file: File) {
    setError('');
    setUploadingDraftPhoto(true);
    try {
      const dataUrl = await fileToDataUrl(file);
      const res = await apiFetch<{ imageUrl: string }>('/api/owner/photos', {
        method: 'POST',
        body: JSON.stringify({ dataUrl }),
      });
      setLocImages((prev) => prev.map((url, idx) => (idx === index ? res.imageUrl : url)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to replace photo.');
    } finally {
      setUploadingDraftPhoto(false);
    }
  }

  async function handleLocationPhotoUpload(locId: string, filesInput: FileList | File[], replaceUrl?: string) {
    const files = Array.from(filesInput);
    if (files.length === 0) return;
    setError('');
    setPhotoBusyLocId(locId);
    try {
      if (replaceUrl) {
        const dataUrl = await fileToDataUrl(files[0]);
        await apiFetch(`/api/owner/locations/${locId}/photo`, {
          method: 'POST',
          body: JSON.stringify({ dataUrl, replaceUrl }),
        });
      } else {
        for (const file of files) {
          const dataUrl = await fileToDataUrl(file);
          await apiFetch(`/api/owner/locations/${locId}/photo`, {
            method: 'POST',
            body: JSON.stringify({ dataUrl }),
          });
        }
      }
      await loadDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to upload facility photo.');
    } finally {
      setPhotoBusyLocId(null);
    }
  }

  async function handleLocationPhotoDelete(locId: string, imageUrl?: string) {
    setError('');
    setPhotoBusyLocId(locId);
    try {
      const qs = imageUrl ? `?imageUrl=${encodeURIComponent(imageUrl)}` : '';
      await apiFetch(`/api/owner/locations/${locId}/photo${qs}`, { method: 'DELETE' });
      await loadDashboard();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to delete photo.');
    } finally {
      setPhotoBusyLocId(null);
    }
  }

  async function handleGeocodeAddress() {
    const query = `${locAddress} ${locCity}`.trim();
    if (query.length < 3) return;
    try {
      const res = await apiFetch<{ results: Array<{ lat: number; lng: number }> }>(
        `/api/geocode?q=${encodeURIComponent(query)}`,
      );
      if (Array.isArray(res?.results) && res.results.length > 0) {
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
          vehicle_types: locVehicleTypes,
          image_url: locImages[0] || '',
          image_urls: locImages,
          amenities: locAmenities,
          initial_slots: Number(initialSlots),
        }),
      });
      setShowAddLocation(false);
      setLocName('');
      setLocAddress('');
      setLocDesc('');
      setLocImages([]);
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
      if (managingLoc?.id === loc.id) {
        setManagingLoc(null);
        setSlots([]);
      }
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

  if (activeSection === 'owner-profile') {
    return <CustomerProfileView user={user} onUserUpdated={onUserUpdated} />;
  }

  if (loading && !data) {
    return (
      <div className="space-y-4">
        <div className="h-28 rounded-2xl bg-[#0F5C45]/90 border border-[#0F5C45]/20 p-6 flex flex-col justify-center gap-2">
          <div className="h-3 w-40 rounded bg-[#FFFFFF]/20 skeleton-shimmer opacity-35" />
          <div className="h-6 w-64 rounded bg-[#FFFFFF]/25 skeleton-shimmer opacity-40" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-5 gap-4">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="h-24 rounded-2xl skeleton-shimmer border border-[#0F5C45]/12" />
          ))}
        </div>
        <div className="h-64 rounded-2xl skeleton-shimmer border border-[#0F5C45]/12" />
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
    unreadNotifications: 0,
  };

  const unreadNotifs = notifications.filter((n) => !n.is_read).length;
  const inputCls =
    'input-micro w-full rounded-xl border border-[#0F5C45]/20 bg-[#F2F7F5] px-3.5 py-2 text-sm text-[#093C2D] placeholder:text-[#093C2D]/45 focus:border-[#0F5C45] focus:ring-2 focus:ring-[#F28C28] focus:outline-none';

  const renderSlotManagerPanel = (allowClose: boolean) => {
    if (!managingLoc) return null;
    return (
      <div className="white-card rounded-2xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#0F5C45]/12 pb-4">
          <div>
            <h3 className="font-display text-lg font-semibold text-[#093C2D]">
              Parking Bays · {managingLoc.name}
            </h3>
            <p className="text-xs text-[#093C2D]/70">
              Add new bays, switch bay status (Available / Maintenance / Disabled), or remove unused bays
            </p>
          </div>
          {allowClose && (
            <button
              type="button"
              onClick={() => setManagingLoc(null)}
              className="rounded-lg border border-[#0F5C45]/25 bg-[#F2F7F5] px-3 py-1.5 text-xs font-semibold text-[#0F5C45] hover:border-[#0F5C45] cursor-pointer"
            >
              Close Slot Manager
            </button>
          )}
        </div>

        <form
          onSubmit={handleAddSlot}
          className="grid grid-cols-1 sm:grid-cols-5 gap-3 items-end bg-[#E5EFE9]/55 p-4 rounded-xl border border-[#0F5C45]/15"
        >
          <div>
            <label className="block text-[11px] font-semibold text-[#093C2D] mb-1">Bay Code</label>
            <input
              type="text"
              required
              value={slotCode}
              onChange={(e) => setSlotCode(e.target.value.toUpperCase())}
              placeholder="EV-03"
              className={`${inputCls} bg-[#FFFFFF] py-1.5 text-xs font-mono uppercase`}
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-[#093C2D] mb-1">Floor / Zone</label>
            <input
              type="text"
              required
              value={slotFloor}
              onChange={(e) => setSlotFloor(e.target.value)}
              placeholder="Level 1"
              className={`${inputCls} bg-[#FFFFFF] py-1.5 text-xs`}
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-[#093C2D] mb-1">Bay Type</label>
            <select
              value={slotType}
              onChange={(e) => setSlotType(e.target.value as typeof slotType)}
              className={`${inputCls} bg-[#FFFFFF] py-1.5 text-xs`}
            >
              <option value="standard">Standard</option>
              <option value="ev">EV Charging</option>
              <option value="covered">Covered</option>
              <option value="compact">Compact</option>
              <option value="accessible">Accessible</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-[#093C2D] mb-1">Hourly Rate (₹)</label>
            <input
              type="number"
              step="1"
              min="1"
              max="5000"
              required
              value={slotRate}
              onChange={(e) => setSlotRate(e.target.value)}
              className={`${inputCls} bg-[#FFFFFF] py-1.5 text-xs font-mono tabular-nums`}
            />
          </div>
          <button
            type="submit"
            disabled={creatingSlot}
            className="btn-micro inline-flex items-center justify-center gap-1.5 rounded-xl tangerine-cta px-3 py-2 text-xs disabled:opacity-60 whitespace-nowrap cursor-pointer"
          >
            {creatingSlot && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>{creatingSlot ? 'Adding...' : 'Add Bay'}</span>
          </button>
        </form>

        {slotsLoading ? (
          <div className="space-y-2 py-2">
            {Array.from({ length: 3 }).map((_, idx) => (
              <div key={idx} className="h-10 rounded-xl skeleton-shimmer" />
            ))}
          </div>
        ) : slots.length === 0 ? (
          <div className="py-6 text-center text-xs text-[#093C2D]/70">
            No parking bays configured for this facility yet. Use the form above to add bays.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#0F5C45]/12 text-[11px] font-bold text-[#0F5C45] uppercase tracking-wider">
                  <th className="py-2.5 px-3">Bay Code</th>
                  <th className="py-2.5 px-3">Floor</th>
                  <th className="py-2.5 px-3">Type</th>
                  <th className="py-2.5 px-3">Rate</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3 text-right">Manage</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#0F5C45]/10 text-xs">
                {slots.map((s) => (
                  <tr key={s.id} className="hover:bg-[#F2F7F5]/70">
                    <td className="py-2.5 px-3 font-mono font-bold text-[#093C2D]">{s.slot_code}</td>
                    <td className="py-2.5 px-3 text-[#093C2D]/80">{s.floor}</td>
                    <td className="py-2.5 px-3 capitalize text-[#093C2D]/80">{s.slot_type}</td>
                    <td className="py-2.5 px-3 font-mono tabular-nums font-semibold text-[#0F5C45]">
                      ₹{s.hourly_rate.toFixed(2)}/hr
                    </td>
                    <td className="py-2.5 px-3">
                      <StatusIndicator status={s.status} />
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleChangeSlotStatus(s, 'available')}
                          title="Set Available"
                          className={`p-1.5 rounded-lg border cursor-pointer ${
                            s.status === 'available'
                              ? 'border-[#0F5C45] bg-[#0F5C45] text-[#FFFFFF]'
                              : 'border-[#0F5C45]/20 bg-[#FFFFFF] text-[#0F5C45] hover:border-[#0F5C45]'
                          }`}
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleChangeSlotStatus(s, 'maintenance')}
                          title="Set Maintenance"
                          className={`p-1.5 rounded-lg border cursor-pointer ${
                            s.status === 'maintenance'
                              ? 'border-[#093C2D] bg-[#F28C28] text-[#093C2D]'
                              : 'border-[#0F5C45]/20 bg-[#FFFFFF] text-[#093C2D] hover:border-[#0F5C45]'
                          }`}
                        >
                          <Wrench className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleChangeSlotStatus(s, 'disabled')}
                          title="Disable Bay"
                          className={`p-1.5 rounded-lg border cursor-pointer ${
                            s.status === 'disabled'
                              ? 'border-[#093C2D] bg-[#093C2D] text-[#FFFFFF]'
                              : 'border-[#0F5C45]/20 bg-[#FFFFFF] text-[#093C2D]/70 hover:border-[#0F5C45]'
                          }`}
                        >
                          <Ban className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteSlot(s)}
                          title="Delete Bay"
                          className="p-1.5 rounded-lg border border-[#F28C28]/50 bg-[#FEF3E6] text-[#093C2D] hover:border-[#093C2D] cursor-pointer"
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
    );
  };

  return (
    <div className="space-y-6">
      <AnimatePresence>
        {error && (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            className="flex items-center justify-between gap-2 rounded-xl border border-[#F28C28] bg-[#093C2D] px-4 py-3 text-xs text-[#FFFFFF]"
          >
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-[#F28C28]" />
              <span>{error}</span>
            </div>
            <button
              type="button"
              onClick={() => setError('')}
              aria-label="Dismiss error"
              className="btn-micro text-[#FFFFFF]/75 hover:text-[#FFFFFF] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {activeSection === 'owner-dashboard' && (
        <motion.div
          key="owner-dashboard"
          initial={prefersReduced ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
          className="space-y-6"
        >
          {/* Emerald Executive Operator Console Header */}
          <div className="emerald-surface rounded-2xl p-6 sm:p-7 text-[#FFFFFF] flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <ParkEaseLogo variant="icon" theme="on-emerald" size="lg" className="hidden sm:inline-flex mt-0.5" />
              <div className="space-y-1">
                <div className="text-[11px] font-mono font-bold uppercase tracking-widest text-[#F28C28]">
                  Parking Owner Operator Console · Nagpur Network
                </div>
                <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#FFFFFF]">
                  Welcome back, {user.name}
                </h1>
                <p className="text-xs text-[#FFFFFF]/80">
                  Live bay occupancy, facility photo galleries, incoming driver reservations, and settled earnings
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <div className="text-right hidden sm:block pr-3 border-r border-[#FFFFFF]/20">
                <div className="text-[11px] text-[#FFFFFF]/70">Occupancy</div>
                <div className="font-mono text-lg font-bold text-[#F28C28] tabular-nums">{stats.occupancyRate}%</div>
              </div>
              <button
                type="button"
                onClick={() => {
                  loadDashboard();
                  onRefreshNotifications();
                }}
                className="btn-micro inline-flex items-center gap-1.5 rounded-xl tangerine-cta px-4 py-2 text-xs cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span>Refresh Live Data</span>
              </button>
            </div>
          </div>

          {/* 5 KPI Summary Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            <motion.div
              initial={prefersReduced ? false : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.32, delay: 0.03 }}
              className="white-card card-hover-lift rounded-2xl p-4"
            >
              <div className="text-xs text-[#093C2D]/70 font-medium">Total Facilities</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-[#093C2D] mt-1">
                {stats.totalLocations}
              </div>
              <div className="text-[11px] text-[#0F5C45] mt-1">Nagpur portfolio</div>
            </motion.div>
            <motion.div
              initial={prefersReduced ? false : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.32, delay: 0.06 }}
              className="white-card card-hover-lift rounded-2xl p-4"
            >
              <div className="text-xs text-[#093C2D]/70 font-medium">Total Slots</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-[#093C2D] mt-1">
                {stats.totalSlots}
              </div>
              <div className="text-[11px] text-[#0F5C45] mt-1 font-mono tabular-nums">
                {stats.occupancyRate}% occupied
              </div>
            </motion.div>
            <motion.div
              initial={prefersReduced ? false : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.32, delay: 0.09 }}
              className="white-card card-hover-lift rounded-2xl p-4"
            >
              <div className="text-xs text-[#093C2D]/70 font-medium">Available Slots</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-[#0F5C45] mt-1">
                {stats.availableSlots}
              </div>
              <div className="text-[11px] text-[#093C2D]/70 mt-1">Open for reservation</div>
            </motion.div>
            <motion.div
              initial={prefersReduced ? false : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.32, delay: 0.12 }}
              className="white-card card-hover-lift rounded-2xl p-4"
            >
              <div className="text-xs text-[#093C2D]/70 font-medium">Active Bookings</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-[#093C2D] mt-1">
                {stats.activeBookings}
              </div>
              <div className="text-[11px] text-[#0F5C45] mt-1 font-mono tabular-nums">
                {stats.totalBookings} total records
              </div>
            </motion.div>
            <motion.div
              initial={prefersReduced ? false : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.32, delay: 0.15 }}
              className="card-hover-lift rounded-2xl bg-[#F28C28] border border-[#093C2D]/15 p-4 text-[#093C2D] shadow-md transition-transform"
            >
              <div className="text-xs font-bold text-[#093C2D]/85">Settled Earnings</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-[#093C2D] mt-1">
                ₹{stats.totalEarnings.toFixed(0)}
              </div>
              <div className="text-[11px] font-mono font-semibold tabular-nums text-[#093C2D]/85 mt-1">
                {unreadNotifs} unread alert{unreadNotifs === 1 ? '' : 's'}
              </div>
            </motion.div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7">
              <RevenueChart
                title="Daily Parking Earnings"
                subtitle="Settled base parking revenue across your Nagpur facilities"
                data={data?.revenueSeries || []}
              />
            </div>

            <div className="lg:col-span-5 white-card card-hover-lift rounded-2xl p-5 flex flex-col justify-between gap-4">
              <div className="flex items-center justify-between border-b border-[#0F5C45]/12 pb-3">
                <div className="flex items-center gap-2">
                  <Bell className="w-4 h-4 text-[#0F5C45]" />
                  <h3 className="font-display text-base font-semibold text-[#093C2D]">Recent Owner Alerts</h3>
                </div>
                <span className="font-mono text-xs font-bold rounded-md bg-[#F28C28] px-2 py-0.5 text-[#093C2D]">
                  {unreadNotifs} unread
                </span>
              </div>

              <div className="space-y-2.5 flex-1 overflow-y-auto max-h-52">
                {notifications.length === 0 ? (
                  <div className="text-xs text-[#093C2D]/65 py-8 text-center">
                    No owner notifications yet. Alerts arrive automatically when customers book or cancel your slots.
                  </div>
                ) : (
                  notifications.slice(0, 4).map((n) => (
                    <div
                      key={n.id}
                      className={`rounded-xl border px-3 py-2.5 text-xs ${
                        n.is_read
                          ? 'border-[#0F5C45]/12 bg-[#F2F7F5] text-[#093C2D]/80'
                          : 'border-[#F28C28]/50 bg-[#FEF3E6] text-[#093C2D]'
                      }`}
                    >
                      <div className="font-bold text-[#093C2D]">{n.title}</div>
                      <div className="text-[11px] mt-0.5 line-clamp-2 text-[#093C2D]/80">{n.message}</div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          <div className="white-card rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[#0F5C45]/12 flex items-center justify-between bg-[#F2F7F5]">
              <h3 className="font-display text-base font-semibold text-[#093C2D]">Recent Incoming Bookings</h3>
              <span className="text-xs text-[#0F5C45] font-mono tabular-nums font-semibold">
                {data?.bookings.length || 0} records
              </span>
            </div>
            {!data || data.bookings.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#093C2D]/70">
                No customer bookings yet. Add a Nagpur facility in My Parking Facilities to start accepting bookings.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#0F5C45]/12 bg-[#E5EFE9]/55 text-[11px] font-bold text-[#0F5C45] uppercase tracking-wider">
                      <th className="py-2.5 px-4">Ref</th>
                      <th className="py-2.5 px-4">Driver</th>
                      <th className="py-2.5 px-4">Facility · Bay</th>
                      <th className="py-2.5 px-4">Status</th>
                      <th className="py-2.5 px-4 text-right">Earnings</th>
                      <th className="py-2.5 px-4 text-right">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#0F5C45]/10 text-xs">
                    {data.bookings.slice(0, 6).map((b) => (
                      <tr key={b.id} className="hover:bg-[#F2F7F5]/65">
                        <td className="py-2.5 px-4 font-mono font-bold text-[#0F5C45]">{b.booking_ref}</td>
                        <td className="py-2.5 px-4">
                          <div className="text-[#093C2D] font-semibold">{b.customer_name}</div>
                          <div className="font-mono text-[11px] text-[#093C2D]/65">{b.vehicle_plate}</div>
                        </td>
                        <td className="py-2.5 px-4 text-[#093C2D]/85">
                          {b.location_name} · <span className="font-mono font-semibold text-[#0F5C45]">{b.slot_code}</span>
                        </td>
                        <td className="py-2.5 px-4">
                          <StatusIndicator status={b.status} />
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums font-bold text-[#093C2D]">
                          ₹{b.base_amount.toFixed(2)}
                        </td>
                        <td className="py-2.5 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => setSelectedBooking(b)}
                            className="btn-micro inline-flex items-center gap-1 rounded-lg border border-[#0F5C45]/25 bg-[#F2F7F5] px-2.5 py-1 text-[11px] font-semibold text-[#0F5C45] hover:border-[#0F5C45] cursor-pointer"
                          >
                            <Eye className="w-3 h-3" />
                            <span>View</span>
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </motion.div>
      )}

      {activeSection === 'owner-locations' && (
        <motion.div
          key="owner-locations"
          initial={prefersReduced ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
          className="space-y-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="font-display text-2xl font-semibold text-[#093C2D]">
                My Parking Facilities &amp; Multi-Photo Gallery
              </h1>
              <p className="text-xs text-[#093C2D]/70 mt-0.5">
                Register Nagpur parking lots, upload multiple authentic photos, preview before publishing, or replace/delete anytime
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowAddLocation((v) => !v)}
              className="btn-micro inline-flex items-center gap-1.5 rounded-xl tangerine-cta px-4 py-2.5 text-xs whitespace-nowrap cursor-pointer"
            >
              <Plus className={`w-4 h-4 transition-transform duration-200 ${showAddLocation ? 'rotate-45' : ''}`} />
              <span>{showAddLocation ? 'Close Form' : 'Add Nagpur Parking Location'}</span>
            </button>
          </div>

          <AnimatePresence>
            {showAddLocation && (
              <motion.form
                initial={prefersReduced ? false : { opacity: 0, y: -10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={prefersReduced ? undefined : { opacity: 0, y: -10 }}
                transition={{ duration: 0.24 }}
                onSubmit={handleCreateLocation}
                className="white-card rounded-2xl p-6 space-y-5"
              >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#0F5C45]/12 pb-3">
                <h2 className="font-display text-lg font-semibold text-[#093C2D]">
                  Register New Nagpur Parking Facility
                </h2>
                <span className="text-[11px] font-mono text-[#0F5C45] font-semibold">
                  No stock photos auto-assigned · Nagpur exclusive
                </span>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-7 space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-[#093C2D] mb-1">Facility Name</label>
                      <input
                        type="text"
                        required
                        minLength={3}
                        value={locName}
                        onChange={(e) => setLocName(e.target.value)}
                        placeholder="Sitabuldi Multi-Level Smart Garage"
                        className={inputCls}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#093C2D] mb-1">
                        City &amp; State (Nagpur Only)
                      </label>
                      <input
                        type="text"
                        required
                        value={locCity}
                        onChange={(e) => setLocCity(e.target.value)}
                        placeholder="Nagpur, Maharashtra"
                        className={inputCls}
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#093C2D] mb-1">
                      Nagpur Street / Locality Address
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        required
                        value={locAddress}
                        onChange={(e) => setLocAddress(e.target.value)}
                        placeholder="Variety Square, Sitabuldi Main Road"
                        className={`${inputCls} flex-1`}
                      />
                      <button
                        type="button"
                        onClick={handleGeocodeAddress}
                        className="inline-flex items-center gap-1 rounded-xl border border-[#0F5C45]/25 bg-[#F2F7F5] px-3 py-2 text-xs font-semibold text-[#0F5C45] hover:border-[#0F5C45] whitespace-nowrap cursor-pointer"
                      >
                        <Navigation className="w-3.5 h-3.5" />
                        <span>Find Pin</span>
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-[#093C2D] mb-1">Rate (₹/hr)</label>
                      <input
                        type="number"
                        step="1"
                        min="1"
                        max="5000"
                        required
                        value={locPrice}
                        onChange={(e) => setLocPrice(e.target.value)}
                        className={`${inputCls} font-mono tabular-nums`}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#093C2D] mb-1">Initial Bays</label>
                      <input
                        type="number"
                        min="1"
                        max="24"
                        required
                        value={initialSlots}
                        onChange={(e) => setInitialSlots(e.target.value)}
                        className={`${inputCls} font-mono tabular-nums`}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#093C2D] mb-1">Open Hours</label>
                      <input
                        type="text"
                        value={locOpenHours}
                        onChange={(e) => setLocOpenHours(e.target.value)}
                        placeholder="24/7"
                        className={inputCls}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#093C2D] mb-1">Vehicles</label>
                      <select
                        value={locVehicleTypes}
                        onChange={(e) => setLocVehicleTypes(e.target.value as typeof locVehicleTypes)}
                        className={inputCls}
                      >
                        <option value="2W & 4W">2W &amp; 4W</option>
                        <option value="4W Only">4W Only</option>
                        <option value="2W Only">2W Only</option>
                      </select>
                    </div>
                  </div>

                  {/* Multi-Photo Upload + Preview Grid BEFORE Saving */}
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <label className="block text-xs font-semibold text-[#093C2D]">
                        Facility Photos (Optional · Upload Multiple · {locImages.length}/6 queued)
                      </label>
                      {locImages.length > 0 && locImages.length < 6 && (
                        <button
                          type="button"
                          onClick={() => draftFileInputRef.current?.click()}
                          className="text-xs font-semibold text-[#0F5C45] underline hover:opacity-80 cursor-pointer"
                        >
                          + Add More Photos
                        </button>
                      )}
                    </div>

                    <input
                      ref={draftFileInputRef}
                      type="file"
                      multiple
                      accept="image/jpeg,image/png,image/webp"
                      className="hidden"
                      onChange={(e) => {
                        if (e.target.files) handleDraftPhotoFiles(e.target.files);
                        e.target.value = '';
                      }}
                    />

                    {locImages.length > 0 && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {locImages.map((imgUrl, idx) => (
                          <div
                            key={`${imgUrl}-${idx}`}
                            className="rounded-xl border border-[#0F5C45]/20 overflow-hidden bg-[#FFFFFF]"
                          >
                            <div className="relative h-32">
                              <img src={imgUrl} alt={`Facility preview ${idx + 1}`} className="w-full h-full object-cover" />
                              <span className="absolute top-2 left-2 rounded-md bg-[#0F5C45] px-2 py-0.5 text-[10px] font-mono font-bold text-[#FFFFFF]">
                                {idx === 0 ? 'Cover Photo' : `Photo ${idx + 1}`}
                              </span>
                            </div>
                            <div className="p-2 flex items-center justify-between gap-2 bg-[#F2F7F5] border-t border-[#0F5C45]/12">
                              <span className="text-[11px] font-mono text-[#093C2D]/70 truncate">{imgUrl}</span>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <label className="rounded-lg border border-[#0F5C45]/25 bg-[#FFFFFF] px-2 py-1 text-[11px] font-semibold text-[#0F5C45] hover:border-[#0F5C45] cursor-pointer">
                                  Replace
                                  <input
                                    type="file"
                                    accept="image/jpeg,image/png,image/webp"
                                    className="hidden"
                                    disabled={uploadingDraftPhoto}
                                    onChange={(e) => {
                                      const f = e.target.files?.[0];
                                      if (f) handleDraftPhotoReplace(idx, f);
                                      e.target.value = '';
                                    }}
                                  />
                                </label>
                                <button
                                  type="button"
                                  onClick={() => setLocImages((prev) => prev.filter((_, i) => i !== idx))}
                                  className="rounded-lg border border-[#F28C28]/60 bg-[#FEF3E6] px-2 py-1 text-[11px] font-semibold text-[#093C2D] hover:border-[#093C2D] cursor-pointer"
                                >
                                  Delete
                                </button>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {locImages.length < 6 && (
                      <div
                        onDragOver={(e: DragEvent<HTMLDivElement>) => {
                          e.preventDefault();
                          setDragActive(true);
                        }}
                        onDragLeave={() => setDragActive(false)}
                        onDrop={(e: DragEvent<HTMLDivElement>) => {
                          e.preventDefault();
                          setDragActive(false);
                          if (e.dataTransfer.files) handleDraftPhotoFiles(e.dataTransfer.files);
                        }}
                        onClick={() => draftFileInputRef.current?.click()}
                        className={`rounded-xl border-2 border-dashed p-5 text-center transition-colors cursor-pointer ${
                          dragActive
                            ? 'border-[#F28C28] bg-[#FEF3E6]'
                            : 'border-[#0F5C45]/25 bg-[#F2F7F5] hover:border-[#0F5C45]'
                        }`}
                      >
                        <UploadCloud className="w-7 h-7 text-[#0F5C45] mx-auto mb-2" />
                        <div className="text-xs font-bold text-[#093C2D]">
                          {uploadingDraftPhoto
                            ? 'Uploading selected photos...'
                            : 'Drag & drop one or multiple facility photos here, or click to browse'}
                        </div>
                        <div className="text-[11px] text-[#093C2D]/65 mt-1">
                          JPEG, PNG, or WEBP up to 5 MB each. If left empty, a clean placeholder appears on the card.
                        </div>
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#093C2D] mb-1.5">Amenities</label>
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
                            className={`rounded-lg border px-2.5 py-1 text-xs transition-colors cursor-pointer ${
                              checked
                                ? 'border-[#0F5C45] bg-[#0F5C45] text-[#FFFFFF] font-semibold'
                                : 'border-[#0F5C45]/20 bg-[#F2F7F5] text-[#093C2D] hover:border-[#0F5C45]'
                            }`}
                          >
                            {am}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#093C2D] mb-1">Description</label>
                    <textarea
                      rows={2}
                      value={locDesc}
                      onChange={(e) => setLocDesc(e.target.value)}
                      placeholder="Access instructions, clearance height, EV fast chargers..."
                      className={inputCls}
                    />
                  </div>
                </div>

                <div className="lg:col-span-5 space-y-2">
                  <label className="block text-xs font-semibold text-[#093C2D]">
                    Pin Exact Nagpur Coordinates on OpenStreetMap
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
                    heightClass="h-[380px]"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-[#0F5C45]/12">
                <button
                  type="button"
                  onClick={() => setShowAddLocation(false)}
                  className="btn-micro rounded-xl border border-[#0F5C45]/25 bg-[#F2F7F5] px-4 py-2 text-xs font-semibold text-[#0F5C45] hover:border-[#0F5C45] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creatingLoc || uploadingDraftPhoto}
                  className="btn-micro inline-flex items-center gap-1.5 rounded-xl tangerine-cta px-5 py-2 text-xs disabled:opacity-60 cursor-pointer"
                >
                  {creatingLoc && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{creatingLoc ? 'Publishing...' : 'Create Parking Location'}</span>
                </button>
              </div>
            </motion.form>
            )}
          </AnimatePresence>

          {/* Owned Locations Grid with Multi-Photo Gallery, Add/Replace/Delete */}
          {!data || data.locations.length === 0 ? (
            <div className="white-card rounded-2xl p-10 text-center">
              <MapPin className="w-8 h-8 text-[#0F5C45]/45 mx-auto mb-3" />
              <h3 className="text-sm font-bold text-[#093C2D]">No parking facilities registered under your account</h3>
              <p className="text-xs text-[#093C2D]/70 mt-1 mb-4">
                Publish your first Nagpur garage or parking lot to upload multiple photos, configure bays, and accept bookings.
              </p>
              <button
                type="button"
                onClick={() => setShowAddLocation(true)}
                className="btn-micro rounded-xl tangerine-cta px-4 py-2 text-xs cursor-pointer"
              >
                Add First Nagpur Location
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {data.locations.map((loc, idx) => {
                const isBusy = photoBusyLocId === loc.id;
                const isDragging = dragLocId === loc.id;
                const photos = getLocationPhotos(loc);

                return (
                  <motion.div
                    key={loc.id}
                    initial={prefersReduced ? false : { opacity: 0, y: 14 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    viewport={{ once: true, amount: 0.08 }}
                    transition={{ duration: 0.32, delay: (idx % 4) * 0.05 }}
                    className="group white-card card-hover-lift rounded-2xl overflow-hidden flex flex-col"
                  >
                    {/* Cover Photo + Multi-Upload Drop Zone */}
                    <div
                      onDragOver={(e: DragEvent<HTMLDivElement>) => {
                        e.preventDefault();
                        setDragLocId(loc.id);
                      }}
                      onDragLeave={() => setDragLocId(null)}
                      onDrop={(e: DragEvent<HTMLDivElement>) => {
                        e.preventDefault();
                        setDragLocId(null);
                        if (e.dataTransfer.files) handleLocationPhotoUpload(loc.id, e.dataTransfer.files);
                      }}
                      className={`relative h-48 bg-[#093C2D] overflow-hidden border-b transition-colors ${
                        isDragging ? 'border-[#F28C28] ring-2 ring-[#F28C28]' : 'border-[#0F5C45]/12'
                      }`}
                    >
                      {photos.length > 0 ? (
                        <img
                          src={photos[0]}
                          alt={loc.name}
                          className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                        />
                      ) : (
                        <div className="w-full h-full flex flex-col items-center justify-center bg-[#093C2D] text-[#FFFFFF]">
                          <ImageOff className="w-7 h-7 text-[#F28C28]/80 mb-1.5" />
                          <span className="text-xs font-semibold text-[#FFFFFF]">No Owner Photo Uploaded</span>
                          <span className="text-[11px] text-[#FFFFFF]/70 mt-0.5">
                            Drag &amp; drop photos here or click Add Photos
                          </span>
                        </div>
                      )}

                      <div className="absolute top-2.5 left-2.5 rounded-md bg-[#093C2D]/90 border border-[#FFFFFF]/20 px-2 py-0.5 text-[11px] font-mono font-bold text-[#FFFFFF] inline-flex items-center gap-1">
                        <Images className="w-3 h-3 text-[#F28C28]" />
                        <span>{photos.length}/8 photos</span>
                      </div>

                      <div className="absolute bottom-2.5 right-2.5 flex items-center gap-1.5">
                        <label className="inline-flex items-center gap-1 rounded-lg bg-[#F28C28] border border-[#093C2D]/20 px-2.5 py-1.5 text-[11px] font-bold text-[#093C2D] hover:bg-[#F79E44] cursor-pointer">
                          <UploadCloud className="w-3.5 h-3.5" />
                          <span>{isBusy ? 'Saving...' : 'Add Photos'}</span>
                          <input
                            type="file"
                            multiple
                            accept="image/jpeg,image/png,image/webp"
                            className="hidden"
                            disabled={isBusy}
                            onChange={(e) => {
                              if (e.target.files) handleLocationPhotoUpload(loc.id, e.target.files);
                              e.target.value = '';
                            }}
                          />
                        </label>
                      </div>
                    </div>

                    {/* Multi-Photo Management Strip */}
                    {photos.length > 0 && (
                      <div className="px-4 py-2.5 bg-[#F2F7F5] border-b border-[#0F5C45]/12">
                        <div className="flex items-center justify-between mb-2">
                          <span className="text-[11px] font-semibold text-[#0F5C45]">
                            Uploaded Gallery ({photos.length})
                          </span>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleLocationPhotoDelete(loc.id)}
                            className="text-[11px] font-semibold text-[#093C2D]/75 hover:text-[#0F5C45] underline cursor-pointer"
                          >
                            Clear All Photos
                          </button>
                        </div>
                        <div className="flex gap-2 overflow-x-auto pb-1">
                          {photos.map((photoUrl, idx) => (
                            <div
                              key={`${photoUrl}-${idx}`}
                              className="w-28 shrink-0 rounded-lg border border-[#0F5C45]/20 bg-[#FFFFFF] overflow-hidden"
                            >
                              <div className="relative h-14">
                                <img
                                  src={photoUrl}
                                  alt={`${loc.name} photo ${idx + 1}`}
                                  className="w-full h-full object-cover"
                                />
                                <span className="absolute top-1 left-1 rounded bg-[#093C2D]/90 px-1.5 py-0.2 text-[9px] font-mono text-[#FFFFFF]">
                                  {idx === 0 ? 'Cover' : `#${idx + 1}`}
                                </span>
                              </div>
                              <div className="p-1 flex items-center justify-between gap-1 text-[10px]">
                                <label className="rounded bg-[#F2F7F5] border border-[#0F5C45]/20 px-1.5 py-0.5 font-semibold text-[#0F5C45] cursor-pointer hover:border-[#0F5C45]">
                                  Replace
                                  <input
                                    type="file"
                                    accept="image/jpeg,image/png,image/webp"
                                    className="hidden"
                                    disabled={isBusy}
                                    onChange={(e) => {
                                      if (e.target.files?.[0]) {
                                        handleLocationPhotoUpload(loc.id, e.target.files, photoUrl);
                                      }
                                      e.target.value = '';
                                    }}
                                  />
                                </label>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => handleLocationPhotoDelete(loc.id, photoUrl)}
                                  className="rounded bg-[#FEF3E6] border border-[#F28C28]/40 px-1.5 py-0.5 font-semibold text-[#093C2D] cursor-pointer hover:border-[#093C2D]"
                                >
                                  Del
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="p-5 space-y-4">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <h3 className="font-display text-base font-semibold text-[#093C2D]">{loc.name}</h3>
                          <p className="text-xs text-[#093C2D]/70 mt-0.5">
                            {loc.address}, {loc.city}
                          </p>
                        </div>
                        <StatusIndicator status={loc.is_active ? loc.approval_status : 'disabled'} />
                      </div>

                      <div className="grid grid-cols-3 gap-3 text-xs border-y border-[#0F5C45]/12 py-3">
                        <div>
                          <span className="text-[#093C2D]/65 block">Base Rate</span>
                          <div className="flex items-center gap-1 mt-0.5">
                            <span className="font-mono font-bold text-[#0F5C45]">
                              ₹{loc.price_per_hour.toFixed(0)}/hr
                            </span>
                            <button
                              type="button"
                              onClick={() => handleUpdateLocationRate(loc, loc.price_per_hour + 5)}
                              title="Increase rate by ₹5"
                              className="text-[11px] font-bold text-[#F28C28] underline ml-1 cursor-pointer"
                            >
                              +₹5
                            </button>
                          </div>
                        </div>
                        <div>
                          <span className="text-[#093C2D]/65 block">Open Bays</span>
                          <span className="font-mono tabular-nums font-bold text-[#093C2D]">
                            {loc.available_slots}/{loc.total_slots}
                          </span>
                        </div>
                        <div>
                          <span className="text-[#093C2D]/65 block">Vehicles</span>
                          <span className="font-semibold text-[#093C2D]">{loc.vehicle_types || '2W & 4W'}</span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => loadLocationSlots(loc)}
                            className="btn-micro rounded-lg tangerine-cta px-3 py-1.5 text-xs whitespace-nowrap cursor-pointer"
                          >
                            Manage Bays
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleLocationActive(loc)}
                            className="btn-micro inline-flex items-center gap-1 rounded-lg border border-[#0F5C45]/25 bg-[#F2F7F5] px-3 py-1.5 text-xs font-semibold text-[#0F5C45] hover:border-[#0F5C45] whitespace-nowrap cursor-pointer"
                          >
                            <Power className="w-3.5 h-3.5" />
                            <span>{loc.is_active ? 'Pause' : 'Activate'}</span>
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDeleteLocation(loc)}
                          className="btn-micro inline-flex items-center gap-1 rounded-lg border border-[#F28C28]/50 bg-[#FEF3E6] px-2.5 py-1.5 text-xs font-semibold text-[#093C2D] hover:border-[#093C2D] whitespace-nowrap cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Delete</span>
                        </button>
                      </div>
                    </div>
                  </motion.div>
                );
              })}
            </div>
          )}

          {renderSlotManagerPanel(true)}
        </motion.div>
      )}

      {activeSection === 'owner-slots' && (
        <motion.div
          key="owner-slots"
          initial={prefersReduced ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
          className="space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="font-display text-2xl font-semibold text-[#093C2D]">Manage Parking Slots</h1>
              <p className="text-xs text-[#093C2D]/70 mt-0.5">
                Configure individual bays, EV charging spots, rates, and maintenance availability per Nagpur facility
              </p>
            </div>
            {data && data.locations.length > 0 && (
              <div className="flex items-center gap-2">
                <Building2 className="w-4 h-4 text-[#0F5C45]" />
                <select
                  value={managingLoc?.id || data.locations[0].id}
                  onChange={(e) => {
                    const selected = data.locations.find((l) => l.id === e.target.value);
                    if (selected) loadLocationSlots(selected);
                  }}
                  className="rounded-xl border border-[#0F5C45]/25 bg-[#FFFFFF] px-3.5 py-2 text-xs font-semibold text-[#093C2D] focus:border-[#0F5C45] focus:outline-none cursor-pointer"
                >
                  {data.locations.map((loc) => (
                    <option key={loc.id} value={loc.id}>
                      {loc.name} ({loc.available_slots}/{loc.total_slots} open)
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {!data || data.locations.length === 0 ? (
            <div className="white-card rounded-2xl p-10 text-center">
              <MapPin className="w-8 h-8 text-[#0F5C45]/45 mx-auto mb-3" />
              <h3 className="text-sm font-bold text-[#093C2D]">No parking facilities yet</h3>
              <p className="text-xs text-[#093C2D]/70 mt-1">
                Create a facility under My Parking Facilities first to manage its individual parking bays.
              </p>
            </div>
          ) : (
            renderSlotManagerPanel(false)
          )}
        </motion.div>
      )}

      {activeSection === 'owner-bookings' && (
        <motion.div
          key="owner-bookings"
          initial={prefersReduced ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
          className="space-y-4"
        >
          <div>
            <h1 className="font-display text-2xl font-semibold text-[#093C2D]">Facility Bookings &amp; Earnings</h1>
            <p className="text-xs text-[#093C2D]/70 mt-0.5">
              Complete ledger of customer reservations across your Nagpur parking locations
            </p>
          </div>

          <div className="white-card rounded-2xl overflow-hidden">
            {!data || data.bookings.length === 0 ? (
              <div className="p-10 text-center text-xs text-[#093C2D]/70">
                No bookings recorded for your locations yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#0F5C45]/12 bg-[#F2F7F5] text-[11px] font-bold text-[#0F5C45] uppercase tracking-wider">
                      <th className="py-3 px-4">Ref</th>
                      <th className="py-3 px-4">Customer</th>
                      <th className="py-3 px-4">Location · Bay</th>
                      <th className="py-3 px-4">Window</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4">Payment</th>
                      <th className="py-3 px-4 text-right">Owner Earnings</th>
                      <th className="py-3 px-4 text-right">Inspect</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#0F5C45]/10 text-xs">
                    {data.bookings.map((b) => (
                      <tr key={b.id} className="hover:bg-[#F2F7F5]/65 transition-colors">
                        <td className="py-3 px-4 font-mono font-bold text-[#0F5C45]">{b.booking_ref}</td>
                        <td className="py-3 px-4">
                          <div className="text-[#093C2D] font-semibold">{b.customer_name}</div>
                          <div className="text-[11px] text-[#093C2D]/65 font-mono">{b.vehicle_plate}</div>
                        </td>
                        <td className="py-3 px-4 text-[#093C2D]/85">
                          <div className="font-medium text-[#093C2D]">{b.location_name}</div>
                          <div className="text-[11px] text-[#0F5C45] font-mono">Bay {b.slot_code}</div>
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums text-[#093C2D]/80">
                          {new Date(b.start_time).toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short' })} (
                          {b.hours}h)
                        </td>
                        <td className="py-3 px-4">
                          <StatusIndicator status={b.status} />
                        </td>
                        <td className="py-3 px-4">
                          <StatusIndicator status={b.payment_status} />
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-[#093C2D]">
                          ₹{b.base_amount.toFixed(2)}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => setSelectedBooking(b)}
                            className="btn-micro inline-flex items-center gap-1 rounded-lg border border-[#0F5C45]/25 bg-[#F2F7F5] px-2.5 py-1 text-[11px] font-semibold text-[#0F5C45] hover:border-[#0F5C45] cursor-pointer"
                          >
                            <Eye className="w-3 h-3" />
                            <span>Details</span>
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </motion.div>
      )}

      {activeSection === 'owner-notifications' && (
        <NotificationsPanel notifications={notifications} onRefresh={onRefreshNotifications} />
      )}

      {/* Owner Booking Detail Modal */}
      <AnimatePresence>
        {selectedBooking && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#093C2D]/75 backdrop-blur-xs p-4"
          >
            <motion.div
              initial={prefersReduced ? false : { opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={prefersReduced ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 10 }}
              transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
              className="white-card rounded-2xl w-full max-w-lg overflow-hidden shadow-2xl"
            >
              <div className="px-6 py-4 border-b border-[#FFFFFF]/15 bg-[#0F5C45] text-[#FFFFFF] flex items-center justify-between">
                <div>
                  <h3 className="font-display text-base font-semibold text-[#FFFFFF]">
                    Booking Details · {selectedBooking.booking_ref}
                  </h3>
                  <p className="text-xs text-[#F28C28] mt-0.5">{selectedBooking.location_name}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedBooking(null)}
                  className="btn-micro p-1.5 rounded-lg text-[#FFFFFF]/80 hover:text-[#FFFFFF] hover:bg-[#FFFFFF]/10 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-6 space-y-2.5 text-xs bg-[#FFFFFF]">
                {[
                  ['Customer Name', selectedBooking.customer_name || 'Verified Driver'],
                  ['Customer Email', selectedBooking.customer_email || '—'],
                  ['Vehicle Plate', selectedBooking.vehicle_plate],
                  ['Parking Bay', `${selectedBooking.slot_code} (${selectedBooking.slot_type || 'standard'})`],
                  ['Arrival', new Date(selectedBooking.start_time).toLocaleString('en-IN')],
                  ['Departure', new Date(selectedBooking.end_time).toLocaleString('en-IN')],
                  ['Duration', `${selectedBooking.hours} hrs`],
                  ['Base Earnings', `₹${selectedBooking.base_amount.toFixed(2)}`],
                  ['Platform & GST Fee', `₹${selectedBooking.service_fee.toFixed(2)}`],
                  ['Gross Paid', `₹${selectedBooking.total_amount.toFixed(2)}`],
                  ['Transaction ID', selectedBooking.transaction_id || 'Pending'],
                ].map(([label, val]) => (
                  <div key={label} className="flex items-center justify-between py-2 border-b border-[#0F5C45]/10">
                    <span className="text-[#093C2D]/70">{label}</span>
                    <span className="font-mono text-[#093C2D] font-semibold text-right">{val}</span>
                  </div>
                ))}
              </div>
              <div className="px-6 py-3.5 border-t border-[#0F5C45]/12 flex justify-end bg-[#F2F7F5]">
                <button
                  type="button"
                  onClick={() => setSelectedBooking(null)}
                  className="btn-micro rounded-xl tangerine-cta px-4 py-2 text-xs cursor-pointer"
                >
                  Close
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
