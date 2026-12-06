import { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  X,
  MapPin,
  Clock,
  Zap,
  Shield,
  Car,
  Heart,
  ImageOff,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { StatusIndicator } from './StatusBadge';
import type { ParkingLocation, ParkingSlot } from '../types';

interface FacilityDetailModalProps {
  location: ParkingLocation;
  startTime: string;
  endTime: string;
  isSaved: boolean;
  onToggleSave?: (locationId: string) => void;
  onClose: () => void;
  onBookNow: (location: ParkingLocation) => void;
}

export function FacilityDetailModal({
  location,
  startTime,
  endTime,
  isSaved,
  onToggleSave,
  onClose,
  onBookNow,
}: FacilityDetailModalProps) {
  const prefersReduced = useReducedMotion();
  const [freshLocation, setFreshLocation] = useState<ParkingLocation>(location);
  const [slots, setSlots] = useState<ParkingSlot[]>([]);
  const [loadingSlots, setLoadingSlots] = useState(true);
  const [failedUrls, setFailedUrls] = useState<Record<string, boolean>>({});
  const [loadedUrls, setLoadedUrls] = useState<Record<string, boolean>>({});
  const [photoIndex, setPhotoIndex] = useState(0);

  useEffect(() => {
    setFreshLocation(location);
    setPhotoIndex(0);
  }, [location]);

  useEffect(() => {
    let active = true;
    setLoadingSlots(true);
    const params = new URLSearchParams({ startTime, endTime });
    apiFetch<{ location?: ParkingLocation; slots?: ParkingSlot[] }>(
      `/api/locations/${location.id}?${params.toString()}`,
    )
      .then((res) => {
        if (!active) return;
        if (res?.location) setFreshLocation(res.location);
        setSlots(Array.isArray(res?.slots) ? res.slots : []);
      })
      .catch(() => {
        if (active) setSlots([]);
      })
      .finally(() => {
        if (active) setLoadingSlots(false);
      });
    return () => {
      active = false;
    };
  }, [location.id, startTime, endTime]);

  const rawPhotos =
    Array.isArray(freshLocation.image_urls) && freshLocation.image_urls.length > 0
      ? freshLocation.image_urls
      : freshLocation.image_url
        ? [freshLocation.image_url]
        : [];
  const validPhotos = rawPhotos.filter((url) => url && !failedUrls[url]);

  const activePhoto = validPhotos[Math.min(photoIndex, Math.max(0, validPhotos.length - 1))];
  const hasEv =
    Number(freshLocation.available_ev_slots || 0) > 0 ||
    freshLocation.amenities.some((a) => a.toLowerCase().includes('ev'));
  const hasCovered = freshLocation.amenities.some(
    (a) => a.toLowerCase().includes('cover') || a.toLowerCase().includes('shade'),
  );

  return (
    <motion.div
      initial={prefersReduced ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={prefersReduced ? undefined : { opacity: 0 }}
      transition={{ duration: 0.18 }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#093C2D]/70 backdrop-blur-sm p-4"
    >
      <motion.div
        initial={prefersReduced ? false : { opacity: 0, scale: 0.96, y: 14 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={prefersReduced ? undefined : { opacity: 0, scale: 0.96, y: 10 }}
        transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
        className="white-card rounded-2xl w-full max-w-2xl max-h-[90vh] overflow-hidden flex flex-col"
      >
        <div className="relative h-64 bg-[#0F5C45] shrink-0 overflow-hidden border-b border-[#0F5C45]/15">
          {activePhoto ? (
            <>
              {!loadedUrls[activePhoto] && <div className="absolute inset-0 skeleton-shimmer opacity-25" />}
              <AnimatePresence mode="wait">
                <motion.img
                  key={activePhoto}
                  src={activePhoto}
                  alt={freshLocation.name}
                  referrerPolicy="no-referrer"
                  initial={prefersReduced ? false : { opacity: 0.4, scale: 1.02 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={prefersReduced ? undefined : { opacity: 0.4 }}
                  transition={{ duration: 0.25 }}
                  onLoad={() => setLoadedUrls((prev) => ({ ...prev, [activePhoto]: true }))}
                  onError={() => setFailedUrls((prev) => ({ ...prev, [activePhoto]: true }))}
                  className="w-full h-full object-cover"
                />
              </AnimatePresence>
            </>
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center bg-[#0F5C45] text-[#FFFFFF]/85">
              <ImageOff className="w-10 h-10 text-[#F28C28] mb-2" />
              <span className="text-xs font-semibold text-[#FFFFFF]">No Owner Photo Uploaded</span>
              <span className="text-[11px] text-[#FFFFFF]/70 mt-0.5">{freshLocation.address}, Nagpur</span>
            </div>
          )}

          <div className="absolute inset-0 bg-gradient-to-t from-[#093C2D]/95 via-[#093C2D]/25 to-[#093C2D]/40 pointer-events-none" />

          <button
            type="button"
            onClick={onClose}
            aria-label="Close details"
            className="btn-micro absolute top-3 right-3 p-2 rounded-lg bg-[#093C2D]/85 border border-[#FFFFFF]/25 text-[#FFFFFF] hover:text-[#F28C28] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>

          {onToggleSave && (
            <motion.button
              type="button"
              whileTap={prefersReduced ? undefined : { scale: 0.92 }}
              onClick={() => onToggleSave(freshLocation.id)}
              aria-label={isSaved ? 'Remove from saved locations' : 'Save location'}
              className={`btn-micro absolute top-3 left-3 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-bold cursor-pointer ${
                isSaved
                  ? 'bg-[#F28C28] border-[#093C2D] text-[#093C2D]'
                  : 'bg-[#093C2D]/85 border-[#FFFFFF]/25 text-[#FFFFFF] hover:border-[#F28C28]'
              }`}
            >
              <Heart className={`w-3.5 h-3.5 transition-transform duration-200 ${isSaved ? 'fill-[#093C2D] text-[#093C2D] scale-110' : ''}`} />
              <span>{isSaved ? 'Saved' : 'Save'}</span>
            </motion.button>
          )}

          {validPhotos.length > 1 && (
            <>
              <button
                type="button"
                aria-label="Previous photo"
                onClick={() => setPhotoIndex((prev) => (prev - 1 + validPhotos.length) % validPhotos.length)}
                className="btn-micro absolute left-3 top-1/2 -translate-y-1/2 p-1.5 rounded-full bg-[#093C2D]/85 text-[#FFFFFF] hover:bg-[#F28C28] hover:text-[#093C2D] cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                aria-label="Next photo"
                onClick={() => setPhotoIndex((prev) => (prev + 1) % validPhotos.length)}
                className="btn-micro absolute right-3 top-1/2 -translate-y-1/2 p-1.5 rounded-full bg-[#093C2D]/85 text-[#FFFFFF] hover:bg-[#F28C28] hover:text-[#093C2D] cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </>
          )}

          <div className="absolute bottom-3 left-4 right-4 flex items-end justify-between gap-3">
            <div>
              <div className="text-[11px] font-mono text-[#F28C28] mb-0.5">
                {freshLocation.is_demo ? 'Sample Demo Facility' : 'Owner Listing'}
                {validPhotos.length > 1 ? ` · Photo ${photoIndex + 1} of ${validPhotos.length}` : ''}
              </div>
              <h2 className="font-display text-lg sm:text-xl font-bold text-[#FFFFFF]">{freshLocation.name}</h2>
              <p className="text-xs text-[#FFFFFF]/85 flex items-center gap-1.5 mt-0.5">
                <MapPin className="w-3.5 h-3.5 text-[#F28C28] shrink-0" />
                <span>
                  {freshLocation.address}, {freshLocation.city}
                </span>
              </p>
            </div>
            <div className="text-right shrink-0">
              <div className="font-mono tabular-nums text-xl font-bold text-[#F28C28]">
                ₹{freshLocation.price_per_hour.toFixed(0)}
                <span className="text-xs font-normal text-[#FFFFFF]/85">/hr</span>
              </div>
            </div>
          </div>
        </div>

        {/* Multi-photo thumbnail strip */}
        {validPhotos.length > 1 && (
          <div className="px-6 py-2.5 bg-[#F2F7F5] border-b border-[#0F5C45]/12 flex items-center gap-2 overflow-x-auto shrink-0">
            {validPhotos.map((url, idx) => (
              <button
                key={url}
                type="button"
                onClick={() => setPhotoIndex(idx)}
                className={`btn-micro w-16 h-11 rounded-lg overflow-hidden border-2 shrink-0 cursor-pointer ${
                  idx === photoIndex ? 'border-[#0F5C45] ring-2 ring-[#F28C28] scale-[1.03]' : 'border-transparent opacity-70 hover:opacity-100'
                }`}
              >
                <img src={url} alt={`${freshLocation.name} view ${idx + 1}`} className="w-full h-full object-cover" />
              </button>
            ))}
          </div>
        )}

        <div className="p-6 overflow-y-auto space-y-5">
          <p className="text-sm text-[#093C2D]/85 leading-relaxed">{freshLocation.description}</p>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-xl border border-[#0F5C45]/15 bg-[#F2F7F5] p-3">
              <div className="text-[11px] text-[#0F5C45]/75">Open Bays</div>
              <div className="font-mono tabular-nums text-base font-bold text-[#093C2D] mt-0.5">
                {freshLocation.available_slots}/{freshLocation.total_slots}
              </div>
            </div>
            <div className="rounded-xl border border-[#0F5C45]/15 bg-[#F2F7F5] p-3">
              <div className="text-[11px] text-[#0F5C45]/75">Vehicle Support</div>
              <div className="text-xs font-bold text-[#093C2D] mt-1 flex items-center gap-1">
                <Car className="w-3.5 h-3.5 text-[#0F5C45]" />
                <span>{freshLocation.vehicle_types || '2W & 4W'}</span>
              </div>
            </div>
            <div className="rounded-xl border border-[#0F5C45]/15 bg-[#F2F7F5] p-3">
              <div className="text-[11px] text-[#0F5C45]/75">EV Charging</div>
              <div className="text-xs font-bold text-[#093C2D] mt-1 flex items-center gap-1">
                <Zap className="w-3.5 h-3.5 text-[#F28C28]" />
                <span>{hasEv ? 'Available' : 'Standard Bays'}</span>
              </div>
            </div>
            <div className="rounded-xl border border-[#0F5C45]/15 bg-[#F2F7F5] p-3">
              <div className="text-[11px] text-[#0F5C45]/75">Shelter &amp; Hours</div>
              <div className="text-xs font-bold text-[#093C2D] mt-1 flex items-center gap-1">
                <Clock className="w-3.5 h-3.5 text-[#0F5C45]" />
                <span>
                  {hasCovered ? 'Covered' : 'Open Lot'} · {freshLocation.open_hours}
                </span>
              </div>
            </div>
          </div>

          {freshLocation.amenities.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-xs font-bold text-[#093C2D]">Facility Amenities</div>
              <div className="text-xs text-[#093C2D]/85 flex flex-wrap items-center gap-x-3 gap-y-1">
                {freshLocation.amenities.map((am) => (
                  <span key={am} className="inline-flex items-center gap-1 font-medium">
                    <Shield className="w-3 h-3 text-[#0F5C45]" />
                    {am}
                  </span>
                ))}
              </div>
            </div>
          )}

          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold text-[#093C2D] uppercase tracking-wider">Live Bay Inventory</h3>
              <span className="text-[11px] font-mono text-[#0F5C45]/75">Updated for selected time window</span>
            </div>
            {loadingSlots ? (
              <div className="grid grid-cols-4 gap-2">
                {Array.from({ length: 8 }).map((_, i) => (
                  <div key={i} className="h-14 rounded-lg skeleton-shimmer" />
                ))}
              </div>
            ) : slots.length === 0 ? (
              <div className="text-xs text-[#0F5C45]/75 py-3">No bays configured yet.</div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {slots.map((s, idx) => {
                  const statusKey = s.display_status || (s.is_available_in_window ? 'available' : s.is_booked_in_window ? 'booked' : s.status);
                  return (
                    <motion.div
                      key={s.id}
                      initial={prefersReduced ? false : { opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.2, delay: Math.min(idx * 0.02, 0.2) }}
                      className={`rounded-lg border px-2.5 py-2 text-xs space-y-1 ${
                        s.is_available_in_window
                          ? 'border-[#0F5C45]/25 bg-[#F2F7F5] text-[#093C2D]'
                          : statusKey === 'booked' || statusKey === 'occupied'
                            ? 'border-[#F28C28]/60 bg-[#FEF3E6] text-[#093C2D]/85'
                            : 'border-[#0F5C45]/10 bg-[#E5EFE9]/50 text-[#093C2D]/55'
                      }`}
                    >
                      <div className="flex items-center justify-between font-mono font-bold">
                        <span>{s.slot_code}</span>
                        <span className="text-[10px] font-mono">₹{s.hourly_rate.toFixed(0)}/hr</span>
                      </div>
                      <div className="flex items-center justify-between text-[10px]">
                        <span className="capitalize text-[#093C2D]/70">{s.slot_type}</span>
                      </div>
                      <StatusIndicator status={statusKey} />
                    </motion.div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        <div className="px-6 py-4 border-t border-[#0F5C45]/12 bg-[#F2F7F5] flex items-center justify-between gap-3 shrink-0">
          <div className="text-xs text-[#0F5C45]">
            Operated by <span className="text-[#093C2D] font-semibold">{freshLocation.owner_name || 'Nagpur Partner'}</span>
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="btn-micro rounded-xl border border-[#0F5C45]/20 bg-[#FFFFFF] px-4 py-2 text-xs font-semibold text-[#093C2D] hover:border-[#0F5C45] cursor-pointer"
            >
              Close
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onBookNow(freshLocation);
              }}
              className="rounded-xl tangerine-cta px-5 py-2 text-xs font-bold cursor-pointer"
            >
              Book Now
            </button>
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
}
