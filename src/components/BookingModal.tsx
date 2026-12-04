import { useEffect, useState } from 'react';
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
  onBookingCompleted: () => void;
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
        setSlots(res.slots);
        setSelectedSlotId((prev) => {
          const stillOpen = res.slots.find((s) => s.id === prev && s.is_available_in_window);
          if (stillOpen) return prev;
          const firstOpen = res.slots.find((s) => s.is_available_in_window);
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
  }, [location.id, startLocal, endLocal, step]);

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
    try {
      const res = await apiFetch<{ booking: Booking }>('/api/bookings', {
        method: 'POST',
        body: JSON.stringify({
          locationId: location.id,
          slotId: selectedSlotId,
          vehiclePlate: vehiclePlate.trim().toUpperCase(),
          startTime: new Date(startLocal).toISOString(),
          endTime: new Date(endLocal).toISOString(),
        }),
      });
      setActiveBooking(res.booking);
      setStep('payment');
      onBookingCompleted();
    } catch (err) {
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
      onBookingCompleted();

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
      onBookingCompleted();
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 backdrop-blur-xs p-4">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 shrink-0">
          <div>
            <h2 className="text-base font-semibold text-slate-900">{location.name}</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {location.address}, {location.city} · Open {location.open_hours}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close booking dialog"
            className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Step Progress Strip */}
        <div className="px-6 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center gap-6 text-xs shrink-0">
          <span className={step === 'slot' ? 'font-semibold text-blue-600' : 'text-slate-500'}>
            01. Time & Bay Selection
          </span>
          <span className="text-slate-300">/</span>
          <span className={step === 'payment' ? 'font-semibold text-blue-600' : 'text-slate-500'}>
            02. Demo Payment
          </span>
          <span className="text-slate-300">/</span>
          <span className={step === 'confirmation' ? 'font-semibold text-emerald-700' : 'text-slate-500'}>
            03. Confirmation
          </span>
        </div>

        <div className="p-6 overflow-y-auto space-y-5">
          {error && (
            <div className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {paymentNotice && (
            <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800">
              <Clock className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{paymentNotice}</span>
            </div>
          )}

          {step === 'slot' && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Arrival Time</label>
                  <input
                    type="datetime-local"
                    value={startLocal}
                    onChange={(e) => setStartLocal(e.target.value)}
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-xs font-mono tabular-nums focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Departure Time</label>
                  <input
                    type="datetime-local"
                    value={endLocal}
                    onChange={(e) => setEndLocal(e.target.value)}
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-xs font-mono tabular-nums focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Vehicle Plate</label>
                  <input
                    type="text"
                    value={vehiclePlate}
                    onChange={(e) => setVehiclePlate(e.target.value.toUpperCase())}
                    placeholder="MH31AB1234"
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-xs font-mono uppercase focus:border-blue-600 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <h3 className="text-sm font-semibold text-slate-900">Select Parking Bay</h3>
                  <div className="flex items-center gap-4 text-xs text-slate-600">
                    <span className="inline-flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> Available
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Lock className="w-3.5 h-3.5 text-red-600" /> Reserved
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Wrench className="w-3.5 h-3.5 text-amber-600" /> Maintenance
                    </span>
                  </div>
                </div>

                {slotsLoading ? (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    {Array.from({ length: 8 }).map((_, i) => (
                      <div key={i} className="h-20 rounded-lg bg-slate-100 animate-pulse" />
                    ))}
                  </div>
                ) : slots.length === 0 ? (
                  <div className="rounded-lg border border-slate-200 p-6 text-center text-xs text-slate-500">
                    No parking slots configured for this facility yet.
                  </div>
                ) : (
                  <div className="space-y-4">
                    {floors.map((floor) => (
                      <div key={floor}>
                        <div className="text-xs font-medium text-slate-500 mb-2">{floor}</div>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                          {slots
                            .filter((s) => s.floor === floor)
                            .map((slot) => {
                              const isSelected = slot.id === selectedSlotId;
                              const isBooked = Boolean(slot.is_booked_in_window);
                              const isAvailable = Boolean(slot.is_available_in_window);

                              return (
                                <button
                                  key={slot.id}
                                  type="button"
                                  disabled={!isAvailable}
                                  onClick={() => setSelectedSlotId(slot.id)}
                                  className={`text-left rounded-lg border p-3 transition-colors ${
                                    isSelected
                                      ? 'border-blue-600 bg-blue-50 ring-1 ring-blue-600'
                                      : isAvailable
                                        ? 'border-slate-200 bg-white hover:border-slate-400'
                                        : 'border-slate-200 bg-slate-50 opacity-70 cursor-not-allowed'
                                  }`}
                                >
                                  <div className="flex items-center justify-between gap-1">
                                    <span className="font-mono text-sm font-semibold text-slate-900">{slot.slot_code}</span>
                                    {slot.slot_type === 'ev' && <Zap className="w-3.5 h-3.5 text-blue-600" />}
                                    {slot.slot_type === 'accessible' && <Shield className="w-3.5 h-3.5 text-slate-600" />}
                                  </div>
                                  <div className="mt-1 flex items-center justify-between text-[11px] text-slate-600">
                                    <span className="capitalize">{slot.slot_type}</span>
                                    <span className="font-mono tabular-nums font-medium">
                                      ₹{slot.hourly_rate.toFixed(2)}/hr
                                    </span>
                                  </div>
                                  <div className="mt-2 text-[11px] font-medium">
                                    {isAvailable ? (
                                      <span className="text-emerald-700">Available</span>
                                    ) : isBooked ? (
                                      <span className="text-red-700">Reserved</span>
                                    ) : (
                                      <span className="text-amber-700 capitalize">{slot.status}</span>
                                    )}
                                  </div>
                                </button>
                              );
                            })}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {quote && selectedSlot && (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1 text-xs text-slate-600">
                    <div className="font-semibold text-slate-900">
                      Bay {selectedSlot.slot_code} ({selectedSlot.floor}) · {quote.hours} hrs
                    </div>
                    <div className="font-mono tabular-nums">
                      Base ₹{quote.baseAmount.toFixed(2)} + GST & Platform Fee ₹{quote.serviceFee.toFixed(2)}
                    </div>
                  </div>
                  <div className="flex items-center gap-4">
                    <div className="text-right">
                      <div className="text-[11px] text-slate-500">Total Due</div>
                      <div className="text-lg font-bold font-mono tabular-nums text-slate-900">
                        ₹{quote.totalAmount.toFixed(2)}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={submitting || !quote.available}
                      onClick={handleReserveSlot}
                      className="rounded-md bg-blue-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50 transition-colors whitespace-nowrap"
                    >
                      {submitting ? 'Reserving...' : user ? 'Reserve & Pay' : 'Sign In to Book'}
                    </button>
                  </div>
                </div>
              )}
            </>
          )}

          {step === 'payment' && activeBooking && (
            <div className="space-y-5">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div>
                  <span className="text-slate-500 block">Booking Ref</span>
                  <span className="font-mono font-semibold text-slate-900">{activeBooking.booking_ref}</span>
                </div>
                <div>
                  <span className="text-slate-500 block">Bay & Plate</span>
                  <span className="font-mono font-semibold text-slate-900">
                    {activeBooking.slot_code} · {activeBooking.vehicle_plate}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Duration</span>
                  <span className="font-mono font-semibold text-slate-900">{activeBooking.hours} hrs</span>
                </div>
                <div>
                  <span className="text-slate-500 block">Total Amount</span>
                  <span className="font-mono font-bold text-slate-900">₹{activeBooking.total_amount.toFixed(2)}</span>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-2">Payment Method</label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setPaymentMethod('upi')}
                    className={`flex items-center justify-center gap-2 rounded-md border py-2.5 px-3 text-xs font-medium transition-colors ${
                      paymentMethod === 'upi'
                        ? 'border-blue-600 bg-blue-50 text-blue-700'
                        : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <Smartphone className="w-4 h-4 shrink-0" />
                    <span className="whitespace-nowrap">UPI (GPay / PhonePe)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaymentMethod('card')}
                    className={`flex items-center justify-center gap-2 rounded-md border py-2.5 px-3 text-xs font-medium transition-colors ${
                      paymentMethod === 'card'
                        ? 'border-blue-600 bg-blue-50 text-blue-700'
                        : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <CreditCard className="w-4 h-4 shrink-0" />
                    <span className="whitespace-nowrap">RuPay / Cards</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaymentMethod('wallet')}
                    className={`flex items-center justify-center gap-2 rounded-md border py-2.5 px-3 text-xs font-medium transition-colors ${
                      paymentMethod === 'wallet'
                        ? 'border-blue-600 bg-blue-50 text-blue-700'
                        : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <Wallet className="w-4 h-4 shrink-0" />
                    <span className="whitespace-nowrap">Paytm / Wallet</span>
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-2">
                  Demo Gateway Outcome Simulation
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setSimulateOutcome('success')}
                    className={`rounded-md border px-3 py-2 text-left text-xs transition-colors ${
                      simulateOutcome === 'success'
                        ? 'border-emerald-600 bg-emerald-50 text-emerald-800 font-medium'
                        : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    Approve Payment (Success)
                  </button>
                  <button
                    type="button"
                    onClick={() => setSimulateOutcome('failed')}
                    className={`rounded-md border px-3 py-2 text-left text-xs transition-colors ${
                      simulateOutcome === 'failed'
                        ? 'border-red-600 bg-red-50 text-red-800 font-medium'
                        : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    Simulate Decline (Failed)
                  </button>
                  <button
                    type="button"
                    onClick={() => setSimulateOutcome('pending')}
                    className={`rounded-md border px-3 py-2 text-left text-xs transition-colors ${
                      simulateOutcome === 'pending'
                        ? 'border-amber-600 bg-amber-50 text-amber-800 font-medium'
                        : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    Hold for Bank (Pending)
                  </button>
                </div>
              </div>

              {activeBooking.payment_status === 'pending' && activeBooking.transaction_id ? (
                <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-amber-900">
                      Pending Bank Settlement · {activeBooking.transaction_id}
                    </span>
                    <StatusIndicator status="pending" />
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => handleResolvePending('success')}
                      className="rounded-md bg-emerald-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-emerald-700 transition-colors"
                    >
                      Confirm Settlement (Success)
                    </button>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => handleResolvePending('failed')}
                      className="rounded-md border border-red-300 bg-white px-3.5 py-2 text-xs font-medium text-red-700 hover:bg-red-50 transition-colors"
                    >
                      Simulate Timeout (Failed)
                    </button>
                  </div>
                </div>
              ) : null}

              <div className="flex items-center justify-between pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-md border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Pay Later
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleProcessPayment}
                  className="rounded-md bg-slate-900 px-5 py-2.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50 transition-colors"
                >
                  {submitting
                    ? 'Processing...'
                    : activeBooking.payment_status === 'failed'
                      ? `Retry Payment (₹${activeBooking.total_amount.toFixed(2)})`
                      : `Pay ₹${activeBooking.total_amount.toFixed(2)}`}
                </button>
              </div>
            </div>
          )}

          {step === 'confirmation' && activeBooking && (
            <div className="space-y-5 py-2">
              <div className="flex items-center gap-3 rounded-lg border border-emerald-200 bg-emerald-50 p-4">
                <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0" />
                <div>
                  <h3 className="text-sm font-semibold text-emerald-950">Parking Reservation Confirmed</h3>
                  <p className="text-xs text-emerald-800 mt-0.5">
                    Your bay is locked for your scheduled arrival window. Present your booking reference at the gate.
                  </p>
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 divide-y divide-slate-200 text-xs">
                <div className="flex justify-between px-4 py-2.5">
                  <span className="text-slate-500">Booking Reference</span>
                  <span className="font-mono font-semibold text-slate-900">{activeBooking.booking_ref}</span>
                </div>
                <div className="flex justify-between px-4 py-2.5">
                  <span className="text-slate-500">Transaction ID</span>
                  <span className="font-mono text-slate-900">{activeBooking.transaction_id}</span>
                </div>
                <div className="flex justify-between px-4 py-2.5">
                  <span className="text-slate-500">Facility & Bay</span>
                  <span className="font-medium text-slate-900">
                    {activeBooking.location_name || location.name} · Bay {activeBooking.slot_code}
                  </span>
                </div>
                <div className="flex justify-between px-4 py-2.5">
                  <span className="text-slate-500">Schedule</span>
                  <span className="font-mono tabular-nums text-slate-900">
                    {new Date(activeBooking.start_time).toLocaleString('en-IN')} –{' '}
                    {new Date(activeBooking.end_time).toLocaleTimeString('en-IN')}
                  </span>
                </div>
                <div className="flex justify-between px-4 py-2.5">
                  <span className="text-slate-500">Vehicle Plate</span>
                  <span className="font-mono font-medium text-slate-900">{activeBooking.vehicle_plate}</span>
                </div>
                <div className="flex justify-between px-4 py-2.5 bg-slate-50">
                  <span className="font-semibold text-slate-900">Total Paid</span>
                  <span className="font-mono font-bold text-slate-900">₹{activeBooking.total_amount.toFixed(2)}</span>
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-md bg-slate-900 px-5 py-2.5 text-sm font-medium text-white hover:bg-slate-800 transition-colors"
                >
                  Done
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
