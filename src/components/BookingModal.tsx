import { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  X,
  Zap,
  Shield,
  Clock,
  CreditCard,
  Smartphone,
  Wallet,
  CheckCircle2,
  AlertCircle,
  Lock,
  Wrench,
  Loader2,
} from 'lucide-react';
import { apiFetch, ApiError } from '../lib/api';
import { StatusIndicator } from './StatusBadge';
import type { Booking, ParkingLocation, ParkingSlot, User } from '../types';

interface BookingModalProps {
  location: ParkingLocation;
  initialStartTime: string;
  initialEndTime: string;
  existingBooking?: Booking | null;
  user: User | null;
  onRequireAuth: () => void;
  onClose: () => void;
  onBookingCompleted: (bookedWindow?: { startTime: string; endTime: string }) => void;
}

interface QuoteData {
  slotId: string;
  available: boolean;
  hours: number;
  hourlyRate: number;
  baseAmount: number;
  serviceFee: number;
  totalAmount: number;
}

function toLocalInputValue(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const offset = d.getTimezoneOffset() * 60000;
  return new Date(d.getTime() - offset).toISOString().slice(0, 16);
}

export function BookingModal({
  location,
  initialStartTime,
  initialEndTime,
  existingBooking,
  user,
  onRequireAuth,
  onClose,
  onBookingCompleted,
}: BookingModalProps) {
  const prefersReduced = useReducedMotion();
  const [step, setStep] = useState<'slot' | 'payment' | 'confirmation'>(
    existingBooking ? (existingBooking.payment_status === 'success' ? 'confirmation' : 'payment') : 'slot',
  );

  const [startLocal, setStartLocal] = useState(() => toLocalInputValue(initialStartTime));
  const [endLocal, setEndLocal] = useState(() => toLocalInputValue(initialEndTime));
  const [slots, setSlots] = useState<ParkingSlot[]>([]);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [selectedSlotId, setSelectedSlotId] = useState<string>('');
  const [vehiclePlate, setVehiclePlate] = useState(user?.vehicle_plate || '');
  const [quote, setQuote] = useState<QuoteData | null>(null);

  const [activeBooking, setActiveBooking] = useState<Booking | null>(existingBooking || null);
  const [paymentMethod, setPaymentMethod] = useState<'card' | 'upi' | 'wallet'>('upi');
  const [simulateOutcome, setSimulateOutcome] = useState<'success' | 'failed' | 'pending'>('success');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [paymentNotice, setPaymentNotice] = useState('');
  const [slotsRefreshTick, setSlotsRefreshTick] = useState(0);

  useEffect(() => {
    if (user?.vehicle_plate && !vehiclePlate) {
      setVehiclePlate(user.vehicle_plate);
    }
  }, [user, vehiclePlate]);

  useEffect(() => {
    if (step !== 'slot') return;
    const startIso = new Date(startLocal).toISOString();
    const endIso = new Date(endLocal).toISOString();
    if (!startLocal || !endLocal || Number.isNaN(Date.parse(startIso)) || Number.isNaN(Date.parse(endIso))) return;

    let active = true;
    setSlotsLoading(true);
    setError('');

    const params = new URLSearchParams({ startTime: startIso, endTime: endIso });
    apiFetch<{ location: ParkingLocation; slots: ParkingSlot[] }>(`/api/locations/${location.id}?${params.toString()}`)
      .then((res) => {
        if (!active) return;
        const nextSlots = Array.isArray(res?.slots) ? res.slots : [];
        setSlots(nextSlots);
        setSelectedSlotId((prev) => {
          const stillOpen = nextSlots.find((s) => s.id === prev && s.is_available_in_window);
          if (stillOpen) return prev;
          const firstOpen = nextSlots.find((s) => s.is_available_in_window);
          return firstOpen ? firstOpen.id : '';
        });
      })
      .catch((err) => {
        if (active) setError(err instanceof ApiError ? err.message : 'Unable to load slots.');
      })
      .finally(() => {
        if (active) setSlotsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [location.id, startLocal, endLocal, step, slotsRefreshTick]);

  useEffect(() => {
    if (step !== 'slot' || !selectedSlotId) {
      setQuote(null);
      return;
    }
    const startIso = new Date(startLocal).toISOString();
    const endIso = new Date(endLocal).toISOString();
    let active = true;

    apiFetch<QuoteData>('/api/bookings/quote', {
      method: 'POST',
      body: JSON.stringify({ slotId: selectedSlotId, startTime: startIso, endTime: endIso }),
    })
      .then((res) => {
        if (active) setQuote(res);
      })
      .catch(() => {
        if (active) setQuote(null);
      });

    return () => {
      active = false;
    };
  }, [selectedSlotId, startLocal, endLocal, step]);

  async function handleReserveSlot() {
    setError('');
    if (!user) {
      onRequireAuth();
      return;
    }
    if (!selectedSlotId) {
      setError('Please select an available parking slot.');
      return;
    }
    if (vehiclePlate.trim().length < 2) {
      setError('Please enter your vehicle license plate.');
      return;
    }

    setSubmitting(true);
    const startIso = new Date(startLocal).toISOString();
    const endIso = new Date(endLocal).toISOString();
    try {
      const res = await apiFetch<{ booking: Booking }>('/api/bookings', {
        method: 'POST',
        body: JSON.stringify({
          locationId: location.id,
          slotId: selectedSlotId,
          vehiclePlate: vehiclePlate.trim().toUpperCase(),
          startTime: startIso,
          endTime: endIso,
        }),
      });
      setActiveBooking(res.booking);
      setStep('payment');
      onBookingCompleted({ startTime: startIso, endTime: endIso });
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setSlotsRefreshTick((t) => t + 1);
      }
      setError(err instanceof ApiError ? err.message : 'Could not create reservation.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleProcessPayment() {
    if (!activeBooking) return;
    setError('');
    setPaymentNotice('');
    setSubmitting(true);

    try {
      const res = await apiFetch<{
        payment: { transactionId: string; status: string };
        booking: Booking;
      }>('/api/payments/process', {
        method: 'POST',
        body: JSON.stringify({
          bookingId: activeBooking.id,
          paymentMethod,
          simulateOutcome,
        }),
      });
      setActiveBooking(res.booking);
      onBookingCompleted({ startTime: activeBooking.start_time, endTime: activeBooking.end_time });

      if (res.payment.status === 'success') {
        setStep('confirmation');
      } else if (res.payment.status === 'failed') {
        setError(
          `Payment declined (${res.payment.transactionId}). Your bay reservation is still held in pending payment state—please retry or switch payment outcome.`,
        );
      } else if (res.payment.status === 'pending') {
        setPaymentNotice(
          `Payment ${res.payment.transactionId} is awaiting bank authorization. You can simulate settlement below or complete later from My Bookings.`,
        );
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Payment processing error.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleResolvePending(resolution: 'success' | 'failed') {
    if (!activeBooking) return;
    setError('');
    setPaymentNotice('');
    setSubmitting(true);
    try {
      const res = await apiFetch<{ booking: Booking }>(`/api/payments/${activeBooking.id}/verify`, {
        method: 'POST',
        body: JSON.stringify({ resolution }),
      });
      setActiveBooking(res.booking);
      onBookingCompleted({ startTime: activeBooking.start_time, endTime: activeBooking.end_time });
      if (resolution === 'success') {
        setStep('confirmation');
      } else {
        setError('Bank settlement failed. Please retry payment with another method.');
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to verify pending payment.');
    } finally {
      setSubmitting(false);
    }
  }

  const floors = Array.from(new Set(slots.map((s) => s.floor)));
  const selectedSlot = slots.find((s) => s.id === selectedSlotId);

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
        className="white-card rounded-2xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden"
      >
        <div className="flex items-center justify-between px-6 py-4 bg-[#0F5C45] text-[#FFFFFF] shrink-0">
          <div>
            <h2 className="font-display text-lg font-bold">{location.name}</h2>
            <p className="text-xs text-[#FFFFFF]/80 mt-0.5">
              {location.address}, {location.city} · Open {location.open_hours}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close booking dialog"
            className="btn-micro p-1.5 rounded-lg text-[#FFFFFF]/80 hover:text-[#F28C28] hover:bg-[#093C2D] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Step Progress Strip */}
        <div className="px-6 py-2.5 bg-[#F2F7F5] border-b border-[#0F5C45]/12 flex items-center gap-5 text-xs shrink-0 overflow-x-auto">
          <span className={`whitespace-nowrap transition-colors ${step === 'slot' ? 'font-bold text-[#093C2D]' : 'text-[#0F5C45]/55'}`}>
            01. Time &amp; Bay Selection
          </span>
          <span className="text-[#0F5C45]/30">/</span>
          <span className={`whitespace-nowrap transition-colors ${step === 'payment' ? 'font-bold text-[#093C2D]' : 'text-[#0F5C45]/55'}`}>
            02. Demo Payment
          </span>
          <span className="text-[#0F5C45]/30">/</span>
          <span
            className={`whitespace-nowrap transition-colors ${step === 'confirmation' ? 'font-bold text-[#093C2D]' : 'text-[#0F5C45]/55'}`}
          >
            03. Confirmation
          </span>
        </div>

        <div className="p-6 overflow-y-auto space-y-5">
          <AnimatePresence mode="wait">
            {error && (
              <motion.div
                key={error}
                initial={prefersReduced ? false : { opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={prefersReduced ? undefined : { opacity: 0, y: -4 }}
                transition={{ duration: 0.16 }}
                className="flex items-start gap-2 rounded-xl border border-[#F28C28] bg-[#FEF3E6] px-3.5 py-2.5 text-xs text-[#093C2D]"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#093C2D]" />
                <span>{error}</span>
              </motion.div>
            )}
          </AnimatePresence>

          {paymentNotice && (
            <motion.div
              initial={prefersReduced ? false : { opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              className="flex items-start gap-2 rounded-xl border border-[#0F5C45]/20 bg-[#F2F7F5] px-3.5 py-2.5 text-xs text-[#093C2D]"
            >
              <Clock className="w-4 h-4 shrink-0 mt-0.5 text-[#0F5C45]" />
              <span>{paymentNotice}</span>
            </motion.div>
          )}

          {step === 'slot' && (
            <motion.div
              key="step-slot"
              initial={prefersReduced ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.22 }}
              className="space-y-5"
            >
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#093C2D] mb-1">Arrival Time</label>
                  <input
                    type="datetime-local"
                    value={startLocal}
                    onChange={(e) => setStartLocal(e.target.value)}
                    className="input-micro w-full rounded-xl border border-[#0F5C45]/20 bg-[#F2F7F5] px-3 py-2 text-xs font-mono tabular-nums text-[#093C2D] focus:border-[#0F5C45] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#093C2D] mb-1">Departure Time</label>
                  <input
                    type="datetime-local"
                    value={endLocal}
                    onChange={(e) => setEndLocal(e.target.value)}
                    className="input-micro w-full rounded-xl border border-[#0F5C45]/20 bg-[#F2F7F5] px-3 py-2 text-xs font-mono tabular-nums text-[#093C2D] focus:border-[#0F5C45] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#093C2D] mb-1">Vehicle Plate</label>
                  <input
                    type="text"
                    value={vehiclePlate}
                    onChange={(e) => setVehiclePlate(e.target.value.toUpperCase())}
                    placeholder="MH31AB1234"
                    className="input-micro w-full rounded-xl border border-[#0F5C45]/20 bg-[#F2F7F5] px-3 py-2 text-xs font-mono uppercase text-[#093C2D] focus:border-[#0F5C45] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <h3 className="text-sm font-bold text-[#093C2D]">Select Parking Bay</h3>
                  <div className="flex flex-wrap items-center gap-3 text-[11px] font-semibold text-[#093C2D]">
                    <span className="inline-flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#0F5C45]" /> AVAILABLE
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="w-3 h-3 rounded bg-[#F28C28] inline-block" /> SELECTED
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Lock className="w-3.5 h-3.5 text-[#F28C28]" /> BOOKED / OCCUPIED
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Wrench className="w-3.5 h-3.5 text-[#093C2D]/60" /> MAINTENANCE
                    </span>
                  </div>
                </div>

                {slotsLoading ? (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    {Array.from({ length: 8 }).map((_, i) => (
                      <div key={i} className="h-20 rounded-xl skeleton-shimmer" />
                    ))}
                  </div>
                ) : slots.length === 0 ? (
                  <div className="rounded-xl border border-[#0F5C45]/15 p-6 text-center text-xs text-[#0F5C45]/75">
                    No parking slots configured for this facility yet.
                  </div>
                ) : (
                  <div className="space-y-4">
                    {floors.map((floor) => (
                      <div key={floor}>
                        <div className="text-xs font-semibold text-[#0F5C45] mb-2">{floor}</div>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                          {slots
                            .filter((s) => s.floor === floor)
                            .map((slot) => {
                              const isSelected = slot.id === selectedSlotId;
                              const isBooked = Boolean(slot.is_booked_in_window);
                              const isOccupied = slot.display_status === 'occupied';
                              const isAvailable = Boolean(slot.is_available_in_window);
                              const badgeLabel = isSelected
                                ? 'SELECTED'
                                : isAvailable
                                  ? 'AVAILABLE'
                                  : isOccupied
                                    ? 'OCCUPIED'
                                    : isBooked
                                      ? 'BOOKED'
                                      : slot.status.toUpperCase();

                              return (
                                <motion.button
                                  key={slot.id}
                                  type="button"
                                  disabled={!isAvailable}
                                  whileHover={prefersReduced || !isAvailable ? undefined : { y: -2, scale: 1.015 }}
                                  whileTap={prefersReduced || !isAvailable ? undefined : { scale: 0.97 }}
                                  onClick={() => setSelectedSlotId(slot.id)}
                                  className={`text-left rounded-xl border p-3 transition-colors ${
                                    isSelected
                                      ? 'border-[#093C2D] bg-[#F28C28] text-[#093C2D] ring-2 ring-[#0F5C45]/25 cursor-pointer'
                                      : isAvailable
                                        ? 'border-[#0F5C45]/20 bg-[#F2F7F5] hover:border-[#0F5C45] cursor-pointer'
                                        : isBooked || isOccupied
                                          ? 'border-[#F28C28]/45 bg-[#FEF3E6] opacity-85 cursor-not-allowed'
                                          : 'border-[#0F5C45]/10 bg-[#E5EFE9]/60 opacity-55 cursor-not-allowed'
                                  }`}
                                >
                                  <div className="flex items-center justify-between gap-1">
                                    <span className="font-mono text-sm font-bold text-[#093C2D]">{slot.slot_code}</span>
                                    {slot.slot_type === 'ev' && <Zap className="w-3.5 h-3.5 text-[#093C2D]" />}
                                    {slot.slot_type === 'accessible' && (
                                      <Shield className="w-3.5 h-3.5 text-[#093C2D]" />
                                    )}
                                  </div>
                                  <div className="mt-1 flex items-center justify-between text-[11px] text-[#093C2D]/75">
                                    <span className="capitalize">{slot.slot_type}</span>
                                    <span className="font-mono tabular-nums font-bold text-[#093C2D]">
                                      ₹{slot.hourly_rate.toFixed(0)}/hr
                                    </span>
                                  </div>
                                  <div className="mt-2 text-[11px] font-mono font-bold">
                                    {isSelected ? (
                                      <span className="text-[#093C2D]">{badgeLabel}</span>
                                    ) : isAvailable ? (
                                      <span className="text-[#0F5C45]">{badgeLabel}</span>
                                    ) : isOccupied || isBooked ? (
                                      <span className="text-[#093C2D]">{badgeLabel}</span>
                                    ) : (
                                      <span className="text-[#093C2D]/60">{badgeLabel}</span>
                                    )}
                                  </div>
                                </motion.button>
                              );
                            })}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {quote && selectedSlot && (
                <motion.div
                  initial={prefersReduced ? false : { opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.2 }}
                  className="rounded-xl bg-[#0F5C45] text-[#FFFFFF] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="space-y-1 text-xs text-[#FFFFFF]/85">
                    <div className="font-bold text-[#FFFFFF]">
                      Bay {selectedSlot.slot_code} ({selectedSlot.floor}) · {quote.hours} hrs
                    </div>
                    <div className="font-mono tabular-nums">
                      Base ₹{quote.baseAmount.toFixed(2)} + GST &amp; Platform Fee ₹{quote.serviceFee.toFixed(2)}
                    </div>
                  </div>
                  <div className="flex items-center gap-4">
                    <div className="text-right">
                      <div className="text-[11px] text-[#FFFFFF]/75">Total Due</div>
                      <div className="text-lg font-bold font-mono tabular-nums text-[#F28C28]">
                        ₹{quote.totalAmount.toFixed(2)}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={submitting || !quote.available}
                      onClick={handleReserveSlot}
                      className="inline-flex items-center gap-2 rounded-xl tangerine-cta px-4 py-2.5 text-sm font-bold disabled:opacity-50 whitespace-nowrap cursor-pointer"
                    >
                      {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                      <span>{submitting ? 'Reserving...' : user ? 'Reserve & Pay' : 'Sign In to Book'}</span>
                    </button>
                  </div>
                </motion.div>
              )}
            </motion.div>
          )}

          {step === 'payment' && activeBooking && (
            <motion.div
              key="step-payment"
              initial={prefersReduced ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.22 }}
              className="space-y-5"
            >
              <div className="rounded-xl border border-[#0F5C45]/15 bg-[#F2F7F5] p-4 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div>
                  <span className="text-[#0F5C45]/75 block">Booking Ref</span>
                  <span className="font-mono font-bold text-[#093C2D]">{activeBooking.booking_ref}</span>
                </div>
                <div>
                  <span className="text-[#0F5C45]/75 block">Bay &amp; Plate</span>
                  <span className="font-mono font-bold text-[#093C2D]">
                    {activeBooking.slot_code} · {activeBooking.vehicle_plate}
                  </span>
                </div>
                <div>
                  <span className="text-[#0F5C45]/75 block">Duration</span>
                  <span className="font-mono font-bold text-[#093C2D]">{activeBooking.hours} hrs</span>
                </div>
                <div>
                  <span className="text-[#0F5C45]/75 block">Total Amount</span>
                  <span className="font-mono font-bold text-[#093C2D]">₹{activeBooking.total_amount.toFixed(2)}</span>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#093C2D] mb-2">Payment Method</label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setPaymentMethod('upi')}
                    className={`btn-micro flex items-center justify-center gap-2 rounded-xl border py-2.5 px-3 text-xs font-bold cursor-pointer ${
                      paymentMethod === 'upi'
                        ? 'border-[#093C2D] bg-[#F28C28] text-[#093C2D]'
                        : 'border-[#0F5C45]/15 bg-[#F2F7F5] text-[#093C2D]/80 hover:border-[#0F5C45]'
                    }`}
                  >
                    <Smartphone className="w-4 h-4 shrink-0" />
                    <span className="whitespace-nowrap">UPI (GPay / PhonePe)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaymentMethod('card')}
                    className={`btn-micro flex items-center justify-center gap-2 rounded-xl border py-2.5 px-3 text-xs font-bold cursor-pointer ${
                      paymentMethod === 'card'
                        ? 'border-[#093C2D] bg-[#F28C28] text-[#093C2D]'
                        : 'border-[#0F5C45]/15 bg-[#F2F7F5] text-[#093C2D]/80 hover:border-[#0F5C45]'
                    }`}
                  >
                    <CreditCard className="w-4 h-4 shrink-0" />
                    <span className="whitespace-nowrap">RuPay / Cards</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaymentMethod('wallet')}
                    className={`btn-micro flex items-center justify-center gap-2 rounded-xl border py-2.5 px-3 text-xs font-bold cursor-pointer ${
                      paymentMethod === 'wallet'
                        ? 'border-[#093C2D] bg-[#F28C28] text-[#093C2D]'
                        : 'border-[#0F5C45]/15 bg-[#F2F7F5] text-[#093C2D]/80 hover:border-[#0F5C45]'
                    }`}
                  >
                    <Wallet className="w-4 h-4 shrink-0" />
                    <span className="whitespace-nowrap">Paytm / Wallet</span>
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#093C2D] mb-2">
                  Demo Gateway Outcome Simulation
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setSimulateOutcome('success')}
                    className={`btn-micro rounded-xl border px-3 py-2 text-left text-xs font-bold cursor-pointer ${
                      simulateOutcome === 'success'
                        ? 'border-[#093C2D] bg-[#F28C28] text-[#093C2D]'
                        : 'border-[#0F5C45]/15 bg-[#F2F7F5] text-[#093C2D]/80 hover:border-[#0F5C45]'
                    }`}
                  >
                    Approve Payment (Success)
                  </button>
                  <button
                    type="button"
                    onClick={() => setSimulateOutcome('failed')}
                    className={`btn-micro rounded-xl border px-3 py-2 text-left text-xs font-bold cursor-pointer ${
                      simulateOutcome === 'failed'
                        ? 'border-[#093C2D] bg-[#093C2D] text-[#F28C28]'
                        : 'border-[#0F5C45]/15 bg-[#F2F7F5] text-[#093C2D]/80 hover:border-[#0F5C45]'
                    }`}
                  >
                    Simulate Decline (Failed)
                  </button>
                  <button
                    type="button"
                    onClick={() => setSimulateOutcome('pending')}
                    className={`btn-micro rounded-xl border px-3 py-2 text-left text-xs font-bold cursor-pointer ${
                      simulateOutcome === 'pending'
                        ? 'border-[#0F5C45] bg-[#0F5C45] text-[#FFFFFF]'
                        : 'border-[#0F5C45]/15 bg-[#F2F7F5] text-[#093C2D]/80 hover:border-[#0F5C45]'
                    }`}
                  >
                    Hold for Bank (Pending)
                  </button>
                </div>
              </div>

              {activeBooking.payment_status === 'pending' && activeBooking.transaction_id ? (
                <div className="rounded-xl border border-[#0F5C45]/20 bg-[#F2F7F5] p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-[#093C2D]">
                      Pending Bank Settlement · {activeBooking.transaction_id}
                    </span>
                    <StatusIndicator status="pending" />
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => handleResolvePending('success')}
                      className="rounded-lg tangerine-cta px-3.5 py-2 text-xs font-bold cursor-pointer"
                    >
                      Confirm Settlement (Success)
                    </button>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => handleResolvePending('failed')}
                      className="btn-micro rounded-lg border border-[#0F5C45]/25 bg-[#FFFFFF] px-3.5 py-2 text-xs font-semibold text-[#093C2D] hover:bg-[#093C2D] hover:text-[#FFFFFF] cursor-pointer"
                    >
                      Simulate Timeout (Failed)
                    </button>
                  </div>
                </div>
              ) : null}

              <div className="flex items-center justify-between pt-2 border-t border-[#0F5C45]/12">
                <button
                  type="button"
                  onClick={onClose}
                  className="btn-micro rounded-xl border border-[#0F5C45]/20 px-4 py-2 text-xs font-semibold text-[#093C2D] hover:bg-[#F2F7F5] cursor-pointer"
                >
                  Pay Later
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleProcessPayment}
                  className="inline-flex items-center gap-2 rounded-xl tangerine-cta px-5 py-2.5 text-sm font-bold disabled:opacity-50 cursor-pointer"
                >
                  {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>
                    {submitting
                      ? 'Processing...'
                      : activeBooking.payment_status === 'failed'
                        ? `Retry Payment (₹${activeBooking.total_amount.toFixed(2)})`
                        : `Pay ₹${activeBooking.total_amount.toFixed(2)}`}
                  </span>
                </button>
              </div>
            </motion.div>
          )}

          {step === 'confirmation' && activeBooking && (
            <motion.div
              key="step-confirmation"
              initial={prefersReduced ? false : { opacity: 0, scale: 0.97, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
              className="space-y-5 py-2"
            >
              <div className="flex items-center gap-3 rounded-xl border border-[#0F5C45]/20 bg-[#F2F7F5] p-4">
                <motion.div
                  initial={prefersReduced ? false : { scale: 0.5, rotate: -15 }}
                  animate={{ scale: 1, rotate: 0 }}
                  transition={{ type: 'spring', stiffness: 260, damping: 16 }}
                >
                  <CheckCircle2 className="w-6 h-6 text-[#0F5C45] shrink-0" />
                </motion.div>
                <div>
                  <h3 className="text-sm font-bold text-[#093C2D]">Parking Reservation Confirmed</h3>
                  <p className="text-xs text-[#0F5C45] mt-0.5">
                    Your bay is locked for your scheduled arrival window. Present your booking reference at the gate.
                  </p>
                </div>
              </div>

              <div className="rounded-xl border border-[#0F5C45]/15 bg-[#FFFFFF] divide-y divide-[#0F5C45]/10 text-xs overflow-hidden">
                <div className="flex justify-between px-4 py-2.5">
                  <span className="text-[#0F5C45]/80">Booking Reference</span>
                  <span className="font-mono font-bold text-[#093C2D]">{activeBooking.booking_ref}</span>
                </div>
                <div className="flex justify-between px-4 py-2.5">
                  <span className="text-[#0F5C45]/80">Transaction ID</span>
                  <span className="font-mono text-[#093C2D]">{activeBooking.transaction_id}</span>
                </div>
                <div className="flex justify-between px-4 py-2.5">
                  <span className="text-[#0F5C45]/80">Facility &amp; Bay</span>
                  <span className="font-semibold text-[#093C2D]">
                    {activeBooking.location_name || location.name} · Bay {activeBooking.slot_code}
                  </span>
                </div>
                <div className="flex justify-between px-4 py-2.5">
                  <span className="text-[#0F5C45]/80">Schedule</span>
                  <span className="font-mono tabular-nums text-[#093C2D]">
                    {new Date(activeBooking.start_time).toLocaleString('en-IN')} –{' '}
                    {new Date(activeBooking.end_time).toLocaleTimeString('en-IN')}
                  </span>
                </div>
                <div className="flex justify-between px-4 py-2.5">
                  <span className="text-[#0F5C45]/80">Vehicle Plate</span>
                  <span className="font-mono font-semibold text-[#093C2D]">{activeBooking.vehicle_plate}</span>
                </div>
                <div className="flex justify-between px-4 py-2.5 bg-[#0F5C45] text-[#FFFFFF]">
                  <span className="font-semibold">Total Paid</span>
                  <span className="font-mono font-bold text-[#F28C28]">₹{activeBooking.total_amount.toFixed(2)}</span>
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl tangerine-cta px-5 py-2.5 text-sm font-bold cursor-pointer"
                >
                  Done
                </button>
              </div>
            </motion.div>
          )}
        </div>
      </motion.div>
    </motion.div>
  );
}
