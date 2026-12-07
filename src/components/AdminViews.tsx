import { useEffect, useState, type FormEvent } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  AlertCircle,
  Search,
  CheckCircle2,
  Settings,
  ShieldCheck,
  Loader2,
  Eye,
  X,
  MapPin,
  ImageOff,
  Users,
  Building2,
  CalendarClock,
  IndianRupee,
} from 'lucide-react';
import { apiFetch, ApiError } from '../lib/api';
import { RevenueChart } from './RevenueChart';
import { StatusIndicator } from './StatusBadge';
import { ParkEaseLogo } from './ParkEaseLogo';
import type { ActivityLog, AdminOverviewData, Booking, ParkingLocation, ParkingSlot, User } from '../types';

interface AdminViewsProps {
  activeSection:
    | 'admin-overview'
    | 'admin-users'
    | 'admin-locations'
    | 'admin-bookings'
    | 'admin-analytics'
    | 'admin-settings';
}

interface PlatformSettings {
  platform_fee_percent: number;
  auto_approve_locations: boolean;
  nagpur_service_notice: string;
  city_restriction: string;
}

export function AdminViews({ activeSection }: AdminViewsProps) {
  const prefersReduced = useReducedMotion();
  const [overview, setOverview] = useState<AdminOverviewData | null>(null);
  const [users, setUsers] = useState<User[]>([]);
  const [locations, setLocations] = useState<ParkingLocation[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [logs, setLogs] = useState<ActivityLog[]>([]);
  const [settings, setSettings] = useState<PlatformSettings | null>(null);
  const [feeInput, setFeeInput] = useState('8');
  const [autoApproveInput, setAutoApproveInput] = useState(true);
  const [noticeInput, setNoticeInput] = useState('');
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsSavedMsg, setSettingsSavedMsg] = useState('');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // User Management state
  const [userSearch, setUserSearch] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState<'all' | 'customer' | 'owner' | 'admin'>('all');
  const [selectedUser, setSelectedUser] = useState<User | null>(null);

  // Parking Approval state
  const [locStatusFilter, setLocStatusFilter] = useState<'all' | 'pending' | 'approved' | 'rejected' | 'suspended'>('all');
  const [locSearch, setLocSearch] = useState('');
  const [selectedLoc, setSelectedLoc] = useState<ParkingLocation | null>(null);
  const [selectedLocSlots, setSelectedLocSlots] = useState<ParkingSlot[]>([]);
  const [selectedLocSlotsLoading, setSelectedLocSlotsLoading] = useState(false);

  // Booking Management state
  const [bookingStatusFilter, setBookingStatusFilter] = useState<
    'all' | 'confirmed' | 'active' | 'pending_payment' | 'completed' | 'cancelled'
  >('all');
  const [bookingSearch, setBookingSearch] = useState('');
  const [selectedBooking, setSelectedBooking] = useState<Booking | null>(null);

  // Activity Log filter
  const [logSearch, setLogSearch] = useState('');

  async function loadSection() {
    setLoading(true);
    setError('');
    try {
      if (activeSection === 'admin-overview') {
        const res = await apiFetch<AdminOverviewData>('/api/admin/overview');
        setOverview(res);
      } else if (activeSection === 'admin-analytics') {
        const [ovRes, logRes] = await Promise.all([
          apiFetch<AdminOverviewData>('/api/admin/overview'),
          apiFetch<{ logs: ActivityLog[] }>('/api/admin/activity'),
        ]);
        setOverview(ovRes);
        setLogs(Array.isArray(logRes?.logs) ? logRes.logs : []);
      } else if (activeSection === 'admin-users') {
        const res = await apiFetch<{ users: User[] }>('/api/admin/users');
        setUsers(Array.isArray(res?.users) ? res.users : []);
      } else if (activeSection === 'admin-locations') {
        const res = await apiFetch<{ locations: ParkingLocation[] }>('/api/admin/locations');
        setLocations(Array.isArray(res?.locations) ? res.locations : []);
      } else if (activeSection === 'admin-bookings') {
        const res = await apiFetch<{ bookings: Booking[] }>('/api/admin/bookings');
        setBookings(Array.isArray(res?.bookings) ? res.bookings : []);
      } else if (activeSection === 'admin-settings') {
        const res = await apiFetch<{ settings: PlatformSettings }>('/api/admin/settings');
        if (res?.settings) {
          setSettings(res.settings);
          setFeeInput(String(res.settings.platform_fee_percent));
          setAutoApproveInput(Boolean(res.settings.auto_approve_locations));
          setNoticeInput(res.settings.nagpur_service_notice || '');
        }
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load admin data.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadSection();
  }, [activeSection]);

  async function openLocationInspector(loc: ParkingLocation) {
    setSelectedLoc(loc);
    setSelectedLocSlotsLoading(true);
    try {
      const res = await apiFetch<{ location: ParkingLocation; slots: ParkingSlot[] }>(`/api/locations/${loc.id}`);
      if (res?.location) setSelectedLoc(res.location);
      setSelectedLocSlots(Array.isArray(res?.slots) ? res.slots : []);
    } catch {
      setSelectedLocSlots([]);
    } finally {
      setSelectedLocSlotsLoading(false);
    }
  }

  async function handleUpdateUser(userId: string, patch: { status?: string; role?: string }) {
    setError('');
    try {
      await apiFetch(`/api/admin/users/${userId}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      await loadSection();
      if (selectedUser?.id === userId) {
        setSelectedUser((prev) => (prev ? { ...prev, ...patch } as User : null));
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update user.');
    }
  }

  async function handleUpdateLocation(
    locId: string,
    patch: { approval_status?: 'approved' | 'pending' | 'rejected' | 'suspended'; is_active?: boolean },
  ) {
    setError('');
    try {
      const res = await apiFetch<{ location: ParkingLocation }>(`/api/admin/locations/${locId}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      await loadSection();
      if (selectedLoc?.id === locId && res?.location) {
        setSelectedLoc(res.location);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update facility.');
    }
  }

  async function handleUpdateBooking(bookingId: string, status: string) {
    setError('');
    try {
      const res = await apiFetch<{ booking: Booking }>(`/api/admin/bookings/${bookingId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      await loadSection();
      if (selectedBooking?.id === bookingId && res?.booking) {
        setSelectedBooking(res.booking);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update booking.');
    }
  }

  async function handleSaveSettings(e: FormEvent) {
    e.preventDefault();
    setError('');
    setSettingsSavedMsg('');
    setSavingSettings(true);
    try {
      const res = await apiFetch<{ settings: PlatformSettings }>('/api/admin/settings', {
        method: 'PATCH',
        body: JSON.stringify({
          platform_fee_percent: Number(feeInput),
          auto_approve_locations: autoApproveInput,
          nagpur_service_notice: noticeInput,
        }),
      });
      setSettings(res.settings);
      setSettingsSavedMsg('System settings persisted to SQLite database.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to save system settings.');
    } finally {
      setSavingSettings(false);
    }
  }

  const filteredUsers = users.filter((u) => {
    if (userRoleFilter !== 'all' && u.role !== userRoleFilter) return false;
    const q = userSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      u.name.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      u.role.toLowerCase().includes(q) ||
      (u.phone || '').toLowerCase().includes(q) ||
      (u.vehicle_plate || '').toLowerCase().includes(q)
    );
  });

  const filteredLocations = locations.filter((l) => {
    if (locStatusFilter !== 'all' && l.approval_status !== locStatusFilter) return false;
    const q = locSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      l.name.toLowerCase().includes(q) ||
      l.address.toLowerCase().includes(q) ||
      (l.owner_name || '').toLowerCase().includes(q) ||
      (l.owner_email || '').toLowerCase().includes(q)
    );
  });

  const filteredBookings = bookings.filter((b) => {
    if (bookingStatusFilter !== 'all' && b.status !== bookingStatusFilter) return false;
    const q = bookingSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      b.booking_ref.toLowerCase().includes(q) ||
      (b.customer_name || '').toLowerCase().includes(q) ||
      (b.customer_email || '').toLowerCase().includes(q) ||
      (b.owner_name || '').toLowerCase().includes(q) ||
      (b.location_name || '').toLowerCase().includes(q) ||
      (b.slot_code || '').toLowerCase().includes(q) ||
      (b.vehicle_plate || '').toLowerCase().includes(q)
    );
  });

  const filteredLogs = logs.filter((log) => {
    const q = logSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      log.action.toLowerCase().includes(q) ||
      log.details.toLowerCase().includes(q) ||
      log.actor_name.toLowerCase().includes(q) ||
      log.actor_role.toLowerCase().includes(q)
    );
  });

  const activeBookingsCount =
    overview?.stats.activeBookings ??
    ((overview?.statusCounts?.confirmed || 0) +
      (overview?.statusCounts?.active || 0) +
      (overview?.statusCounts?.pending_payment || 0));

  return (
    <div className="space-y-6">
      <AnimatePresence>
        {error && (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            className="flex items-center justify-between gap-2 rounded-xl border border-[#F28C28] bg-[#FEF3E6] px-3.5 py-2.5 text-xs text-[#093C2D]"
          >
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-[#F28C28]" />
              <span>{error}</span>
            </div>
            <button
              type="button"
              onClick={() => setError('')}
              aria-label="Dismiss error"
              className="btn-micro text-[#093C2D]/70 hover:text-[#093C2D] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {activeSection === 'admin-overview' && (
        <motion.div
          key="admin-overview"
          initial={prefersReduced ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
          className="space-y-6"
        >
          <div className="emerald-deep-surface rounded-2xl p-6 sm:p-7 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <ParkEaseLogo variant="icon" theme="on-emerald" size="lg" className="hidden sm:inline-flex mt-0.5" />
              <div>
                <div className="inline-flex items-center gap-1.5 text-[11px] font-mono font-bold uppercase tracking-widest text-[#F28C28]">
                  <ShieldCheck className="w-4 h-4 text-[#F28C28]" />
                  <span>Platform Governance Matrix</span>
                </div>
                <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#FFFFFF] mt-1">Admin Dashboard</h1>
                <p className="text-xs text-[#FFFFFF]/80 mt-0.5">
                  Nagpur platform oversight: customers, parking owners, facility approvals, active bookings, revenue, and audit logs
                </p>
              </div>
            </div>
            <div className="px-4 py-2 rounded-xl bg-[#F28C28] text-[#093C2D] text-xs font-mono font-bold">
              Nagpur Exclusive Mode
            </div>
          </div>

          {loading || !overview ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="h-24 rounded-2xl skeleton-shimmer border border-[#0F5C45]/12" />
              ))}
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
                <motion.div
                  initial={prefersReduced ? false : { opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.3, delay: 0.03 }}
                  className="white-card card-hover-lift rounded-2xl p-4"
                >
                  <div className="text-xs text-[#093C2D]/70 font-medium">Total Customers</div>
                  <div className="text-2xl font-bold font-mono tabular-nums text-[#093C2D] mt-1">
                    {overview.stats.customersCount}
                  </div>
                  <div className="text-[11px] text-[#0F5C45] mt-1">Registered drivers</div>
                </motion.div>
                <motion.div
                  initial={prefersReduced ? false : { opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.3, delay: 0.06 }}
                  className="white-card card-hover-lift rounded-2xl p-4"
                >
                  <div className="text-xs text-[#093C2D]/70 font-medium">Total Parking Owners</div>
                  <div className="text-2xl font-bold font-mono tabular-nums text-[#093C2D] mt-1">
                    {overview.stats.ownersCount}
                  </div>
                  <div className="text-[11px] text-[#0F5C45] mt-1">Facility operators</div>
                </motion.div>
                <motion.div
                  initial={prefersReduced ? false : { opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.3, delay: 0.09 }}
                  className="white-card card-hover-lift rounded-2xl p-4"
                >
                  <div className="text-xs text-[#093C2D]/70 font-medium">Parking Facilities</div>
                  <div className="text-2xl font-bold font-mono tabular-nums text-[#0F5C45] mt-1">
                    {overview.stats.locationsCount}
                  </div>
                  <div className="text-[11px] text-[#093C2D]/70 mt-1 font-mono tabular-nums">
                    {overview.stats.totalSlots} total bays
                  </div>
                </motion.div>
                <motion.div
                  initial={prefersReduced ? false : { opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.3, delay: 0.12 }}
                  className="white-card card-hover-lift rounded-2xl p-4"
                >
                  <div className="text-xs text-[#093C2D]/70 font-medium">Total Bookings</div>
                  <div className="text-2xl font-bold font-mono tabular-nums text-[#093C2D] mt-1">
                    {overview.stats.totalBookings}
                  </div>
                  <div className="text-[11px] text-[#0F5C45] mt-1 font-mono tabular-nums">
                    {overview.stats.confirmedBookings} settled
                  </div>
                </motion.div>
                <motion.div
                  initial={prefersReduced ? false : { opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.3, delay: 0.15 }}
                  className="white-card card-hover-lift rounded-2xl p-4 border-[#F28C28]/45"
                >
                  <div className="text-xs text-[#093C2D]/70 font-medium">Active Bookings</div>
                  <div className="text-2xl font-bold font-mono tabular-nums text-[#F28C28] mt-1">
                    {activeBookingsCount}
                  </div>
                  <div className="text-[11px] text-[#093C2D]/70 mt-1 font-mono tabular-nums">
                    Live &amp; upcoming locks
                  </div>
                </motion.div>
                <motion.div
                  initial={prefersReduced ? false : { opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.3, delay: 0.18 }}
                  className="card-hover-lift rounded-2xl bg-[#0F5C45] text-[#FFFFFF] p-4 shadow-md transition-transform"
                >
                  <div className="text-xs text-[#FFFFFF]/80 font-medium">Total Revenue</div>
                  <div className="text-2xl font-bold font-mono tabular-nums text-[#F28C28] mt-1">
                    ₹{overview.stats.grossRevenue.toFixed(0)}
                  </div>
                  <div className="text-[11px] text-[#FFFFFF]/75 mt-1 font-mono tabular-nums">
                    ₹{overview.stats.platformFees.toFixed(2)} platform fees
                  </div>
                </motion.div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-6">
                  <RevenueChart
                    title="Platform Gross Revenue"
                    subtitle="Daily settled booking volume across Nagpur"
                    data={overview.revenueSeries}
                  />
                </div>

                <div className="lg:col-span-3 white-card card-hover-lift rounded-2xl p-5 space-y-3">
                  <h3 className="font-display text-base font-semibold text-[#093C2D]">Top Facilities Revenue</h3>
                  <div className="space-y-3 pt-1">
                    {overview.locationRevenue.map((item, idx) => {
                      const maxAmt = Math.max(...overview.locationRevenue.map((r) => r.amount), 1);
                      const pct = Math.round((item.amount / maxAmt) * 100);
                      const widthStr = `${Math.max(pct, item.amount > 0 ? 8 : 3)}%`;
                      return (
                        <div key={item.name} className="space-y-1">
                          <div className="flex justify-between text-xs">
                            <span className="text-[#093C2D]/85 truncate pr-2 font-medium">{item.name}</span>
                            <span className="font-mono tabular-nums font-bold text-[#0F5C45]">
                              ₹{item.amount.toFixed(0)}
                            </span>
                          </div>
                          <div className="h-2 rounded-full bg-[#E5EFE9] overflow-hidden">
                            <motion.div
                              initial={prefersReduced ? { width: widthStr } : { width: 0 }}
                              animate={{ width: widthStr }}
                              transition={{ duration: 0.5, delay: idx * 0.06, ease: [0.16, 1, 0.3, 1] }}
                              className="h-full bg-[#0F5C45] rounded-full"
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="lg:col-span-3 white-card card-hover-lift rounded-2xl p-5 space-y-3">
                  <h3 className="font-display text-base font-semibold text-[#093C2D]">Booking Lifecycle</h3>
                  <div className="space-y-3 pt-1">
                    {[
                      { key: 'confirmed', label: 'Confirmed', fill: 'bg-[#0F5C45]' },
                      { key: 'active', label: 'Active', fill: 'bg-[#F28C28]' },
                      { key: 'pending_payment', label: 'Pending Pay', fill: 'bg-[#F28C28]/65' },
                      { key: 'completed', label: 'Completed', fill: 'bg-[#093C2D]' },
                      { key: 'cancelled', label: 'Cancelled', fill: 'bg-[#093C2D]/35' },
                    ].map((row, idx) => {
                      const counts = overview.statusCounts || {
                        confirmed: overview.stats.confirmedBookings,
                        active: 0,
                        pending_payment: 0,
                        completed: 0,
                        cancelled: 0,
                      };
                      const val = counts[row.key as keyof typeof counts] || 0;
                      const total = Math.max(overview.stats.totalBookings, 1);
                      const pct = Math.round((val / total) * 100);
                      return (
                        <div key={row.key} className="space-y-1">
                          <div className="flex justify-between text-xs">
                            <span className="text-[#093C2D]/80 font-medium">{row.label}</span>
                            <span className="font-mono tabular-nums font-bold text-[#093C2D]">
                              {val} ({pct}%)
                            </span>
                          </div>
                          <div className="h-2 rounded-full bg-[#E5EFE9] overflow-hidden">
                            <motion.div
                              initial={prefersReduced ? { width: `${pct}%` } : { width: 0 }}
                              animate={{ width: `${pct}%` }}
                              transition={{ duration: 0.5, delay: idx * 0.06, ease: [0.16, 1, 0.3, 1] }}
                              className={`h-full ${row.fill} rounded-full`}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="white-card rounded-2xl overflow-hidden">
                <div className="px-5 py-3.5 border-b border-[#0F5C45]/12 bg-[#F2F7F5]">
                  <h3 className="font-display text-base font-semibold text-[#093C2D]">Recent Admin &amp; System Activity Logs</h3>
                </div>
                <div className="divide-y divide-[#0F5C45]/10 text-xs">
                  {overview.recentActivity.slice(0, 8).map((log) => (
                    <div
                      key={log.id}
                      className="px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-[#F2F7F5]/60 transition-colors"
                    >
                      <div>
                        <span className="font-mono font-bold text-[#0F5C45] mr-2">{log.action}</span>
                        <span className="text-[#093C2D]/85">{log.details}</span>
                      </div>
                      <div className="text-[11px] font-mono tabular-nums text-[#093C2D]/60 shrink-0">
                        {log.actor_name} · {new Date(log.created_at).toLocaleString('en-IN')}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </motion.div>
      )}

      {activeSection === 'admin-users' && (
        <motion.div
          key="admin-users"
          initial={prefersReduced ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28 }}
          className="space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="font-display text-2xl font-semibold text-[#093C2D]">User Management</h1>
              <p className="text-xs text-[#093C2D]/70 mt-0.5">
                View customers and parking owners separately, inspect user details, update roles, or activate/suspend accounts
              </p>
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-[#0F5C45]/70 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Search name, email, phone..."
                className="input-micro w-full rounded-xl border border-[#0F5C45]/20 bg-[#F2F7F5] pl-8 pr-3 py-2 text-xs text-[#093C2D] focus:border-[#0F5C45] focus:outline-none"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 p-1 bg-[#E5EFE9] border border-[#0F5C45]/12 rounded-xl w-fit">
            {[
              { id: 'all', label: `All Users (${users.length})` },
              { id: 'customer', label: `Customers (${users.filter((u) => u.role === 'customer').length})` },
              { id: 'owner', label: `Parking Owners (${users.filter((u) => u.role === 'owner').length})` },
              { id: 'admin', label: `Admins (${users.filter((u) => u.role === 'admin').length})` },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setUserRoleFilter(tab.id as typeof userRoleFilter)}
                className={`btn-micro px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                  userRoleFilter === tab.id ? 'bg-[#0F5C45] text-[#FFFFFF]' : 'text-[#093C2D]/80 hover:text-[#0F5C45]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="white-card rounded-2xl overflow-hidden">
            {loading ? (
              <div className="p-4 space-y-2.5">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="h-12 rounded-xl skeleton-shimmer" />
                ))}
              </div>
            ) : filteredUsers.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#093C2D]/65">No registered users match this filter.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#0F5C45]/12 bg-[#F2F7F5] text-[11px] font-bold text-[#0F5C45]">
                      <th className="py-3 px-4">User</th>
                      <th className="py-3 px-4">Role</th>
                      <th className="py-3 px-4">Phone / Vehicle</th>
                      <th className="py-3 px-4">Activity</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Governance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#0F5C45]/10 text-xs">
                    {filteredUsers.map((u) => (
                      <tr key={u.id} className="hover:bg-[#F2F7F5]/65">
                        <td className="py-3 px-4">
                          <div className="font-bold text-[#093C2D]">{u.name}</div>
                          <div className="text-[11px] text-[#093C2D]/70">{u.email}</div>
                        </td>
                        <td className="py-3 px-4">
                          <span className="font-mono uppercase font-bold text-[11px] text-[#0F5C45]">{u.role}</span>
                        </td>
                        <td className="py-3 px-4 font-mono text-[11px] text-[#093C2D]/80">
                          <div>{u.phone || '—'}</div>
                          {u.vehicle_plate && <div className="text-[#0F5C45] font-semibold">{u.vehicle_plate}</div>}
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums text-[#093C2D]/80">
                          {u.booking_count || 0} bookings · {u.location_count || 0} facilities
                        </td>
                        <td className="py-3 px-4">
                          <StatusIndicator status={u.status} />
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setSelectedUser(u)}
                              className="btn-micro inline-flex items-center gap-1 rounded-lg border border-[#0F5C45]/25 bg-[#F2F7F5] px-2.5 py-1 text-[11px] font-semibold text-[#0F5C45] hover:border-[#0F5C45] cursor-pointer"
                            >
                              <Eye className="w-3 h-3" />
                              <span>View</span>
                            </button>
                            {u.role !== 'admin' && (
                              <>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleUpdateUser(u.id, { role: u.role === 'customer' ? 'owner' : 'customer' })
                                  }
                                  className="btn-micro rounded-lg border border-[#0F5C45]/25 bg-[#FFFFFF] px-2.5 py-1 text-[11px] font-semibold text-[#0F5C45] hover:border-[#0F5C45] whitespace-nowrap cursor-pointer"
                                >
                                  Make {u.role === 'customer' ? 'Owner' : 'Customer'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleUpdateUser(u.id, { status: u.status === 'active' ? 'suspended' : 'active' })
                                  }
                                  className={`btn-micro rounded-lg px-2.5 py-1 text-[11px] font-bold whitespace-nowrap cursor-pointer ${
                                    u.status === 'active'
                                      ? 'bg-[#093C2D] text-[#FFFFFF] hover:bg-[#0F5C45]'
                                      : 'tangerine-cta'
                                  }`}
                                >
                                  {u.status === 'active' ? 'Suspend' : 'Activate'}
                                </button>
                              </>
                            )}
                          </div>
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

      {activeSection === 'admin-locations' && (
        <motion.div
          key="admin-locations"
          initial={prefersReduced ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28 }}
          className="space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="font-display text-2xl font-semibold text-[#093C2D]">Parking Management &amp; Approval</h1>
              <p className="text-xs text-[#093C2D]/70 mt-0.5">
                Inspect facility details and uploaded photos, approve, reject, or suspend Nagpur parking facilities
              </p>
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-[#0F5C45]/70 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={locSearch}
                onChange={(e) => setLocSearch(e.target.value)}
                placeholder="Search facility or owner..."
                className="input-micro w-full rounded-xl border border-[#0F5C45]/20 bg-[#F2F7F5] pl-8 pr-3 py-2 text-xs text-[#093C2D] focus:border-[#0F5C45] focus:outline-none"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 p-1 bg-[#E5EFE9] border border-[#0F5C45]/12 rounded-xl w-fit">
            {[
              { id: 'all', label: `All (${locations.length})` },
              { id: 'pending', label: `Pending (${locations.filter((l) => l.approval_status === 'pending').length})` },
              { id: 'approved', label: `Approved (${locations.filter((l) => l.approval_status === 'approved').length})` },
              { id: 'rejected', label: `Rejected (${locations.filter((l) => l.approval_status === 'rejected').length})` },
              { id: 'suspended', label: `Suspended (${locations.filter((l) => l.approval_status === 'suspended').length})` },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setLocStatusFilter(tab.id as typeof locStatusFilter)}
                className={`btn-micro px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                  locStatusFilter === tab.id ? 'bg-[#0F5C45] text-[#FFFFFF]' : 'text-[#093C2D]/80 hover:text-[#0F5C45]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="white-card rounded-2xl overflow-hidden">
            {loading ? (
              <div className="p-4 space-y-2.5">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="h-12 rounded-xl skeleton-shimmer" />
                ))}
              </div>
            ) : filteredLocations.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#093C2D]/65">No facilities match this filter.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#0F5C45]/12 bg-[#F2F7F5] text-[11px] font-bold text-[#0F5C45]">
                      <th className="py-3 px-4">Facility</th>
                      <th className="py-3 px-4">Owner</th>
                      <th className="py-3 px-4">Rate &amp; Capacity</th>
                      <th className="py-3 px-4">Approval</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#0F5C45]/10 text-xs">
                    {filteredLocations.map((loc) => (
                      <tr key={loc.id} className="hover:bg-[#F2F7F5]/65">
                        <td className="py-3 px-4">
                          <div className="font-bold text-[#093C2D]">{loc.name}</div>
                          <div className="text-[11px] text-[#093C2D]/70">
                            {loc.address}, {loc.city} · {loc.is_demo ? 'Sample Demo' : 'Owner Listing'}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-medium text-[#093C2D]">{loc.owner_name}</div>
                          <div className="text-[11px] text-[#093C2D]/65">{loc.owner_email}</div>
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums">
                          <div className="font-bold text-[#0F5C45]">₹{loc.price_per_hour.toFixed(0)}/hr</div>
                          <div className="text-[11px] text-[#093C2D]/65">
                            {loc.available_slots}/{loc.total_slots} open
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <StatusIndicator status={loc.approval_status} />
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center gap-1.5 flex-wrap justify-end">
                            <button
                              type="button"
                              onClick={() => openLocationInspector(loc)}
                              className="btn-micro inline-flex items-center gap-1 rounded-lg border border-[#0F5C45]/25 bg-[#F2F7F5] px-2.5 py-1 text-[11px] font-semibold text-[#0F5C45] hover:border-[#0F5C45] cursor-pointer"
                            >
                              <Eye className="w-3 h-3" />
                              <span>Inspect</span>
                            </button>
                            {(loc.approval_status !== 'approved' || !loc.is_active) && (
                              <button
                                type="button"
                                onClick={() =>
                                  handleUpdateLocation(loc.id, { approval_status: 'approved', is_active: true })
                                }
                                className="btn-micro rounded-lg tangerine-cta px-2.5 py-1 text-[11px] cursor-pointer"
                              >
                                {loc.approval_status === 'suspended' || (loc.approval_status === 'approved' && !loc.is_active)
                                  ? 'Activate'
                                  : 'Approve'}
                              </button>
                            )}
                            {loc.approval_status !== 'rejected' && (
                              <button
                                type="button"
                                onClick={() =>
                                  handleUpdateLocation(loc.id, { approval_status: 'rejected', is_active: false })
                                }
                                className="btn-micro rounded-lg border border-[#F28C28] bg-[#FEF3E6] px-2.5 py-1 text-[11px] font-bold text-[#093C2D] hover:bg-[#F28C28] cursor-pointer"
                              >
                                Reject
                              </button>
                            )}
                            {loc.approval_status !== 'suspended' && (
                              <button
                                type="button"
                                onClick={() =>
                                  handleUpdateLocation(loc.id, { approval_status: 'suspended', is_active: false })
                                }
                                className="btn-micro rounded-lg bg-[#093C2D] px-2.5 py-1 text-[11px] font-bold text-[#FFFFFF] hover:bg-[#0F5C45] cursor-pointer"
                              >
                                Suspend
                              </button>
                            )}
                          </div>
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

      {activeSection === 'admin-bookings' && (
        <motion.div
          key="admin-bookings"
          initial={prefersReduced ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28 }}
          className="space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="font-display text-2xl font-semibold text-[#093C2D]">All Platform Bookings</h1>
              <p className="text-xs text-[#093C2D]/70 mt-0.5">
                Inspect customer details, owner details, parking bays, schedules, payments, and reservation states
              </p>
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-[#0F5C45]/70 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={bookingSearch}
                onChange={(e) => setBookingSearch(e.target.value)}
                placeholder="Search ref, customer, owner, slot..."
                className="input-micro w-full rounded-xl border border-[#0F5C45]/20 bg-[#F2F7F5] pl-8 pr-3 py-2 text-xs text-[#093C2D] focus:border-[#0F5C45] focus:outline-none"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 p-1 bg-[#E5EFE9] border border-[#0F5C45]/12 rounded-xl w-fit">
            {[
              { id: 'all', label: `All (${bookings.length})` },
              { id: 'confirmed', label: `Confirmed (${bookings.filter((b) => b.status === 'confirmed').length})` },
              { id: 'active', label: `Active (${bookings.filter((b) => b.status === 'active').length})` },
              {
                id: 'pending_payment',
                label: `Pending (${bookings.filter((b) => b.status === 'pending_payment').length})`,
              },
              { id: 'completed', label: `Completed (${bookings.filter((b) => b.status === 'completed').length})` },
              { id: 'cancelled', label: `Cancelled (${bookings.filter((b) => b.status === 'cancelled').length})` },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setBookingStatusFilter(tab.id as typeof bookingStatusFilter)}
                className={`btn-micro px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                  bookingStatusFilter === tab.id
                    ? 'bg-[#0F5C45] text-[#FFFFFF]'
                    : 'text-[#093C2D]/80 hover:text-[#0F5C45]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="white-card rounded-2xl overflow-hidden">
            {loading ? (
              <div className="p-4 space-y-2.5">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="h-12 rounded-xl skeleton-shimmer" />
                ))}
              </div>
            ) : filteredBookings.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#093C2D]/65">No bookings match this filter.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#0F5C45]/12 bg-[#F2F7F5] text-[11px] font-bold text-[#0F5C45]">
                      <th className="py-3 px-4">Ref</th>
                      <th className="py-3 px-4">Customer</th>
                      <th className="py-3 px-4">Owner</th>
                      <th className="py-3 px-4">Facility · Slot</th>
                      <th className="py-3 px-4">Start &amp; End Time</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4">Payment</th>
                      <th className="py-3 px-4 text-right">Total</th>
                      <th className="py-3 px-4 text-right">Manage</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#0F5C45]/10 text-xs">
                    {filteredBookings.map((b) => (
                      <tr key={b.id} className="hover:bg-[#F2F7F5]/65 transition-colors">
                        <td className="py-3 px-4">
                          <div className="font-mono font-bold text-[#0F5C45]">{b.booking_ref}</div>
                          <div className="text-[10px] font-mono text-[#093C2D]/65">{b.vehicle_plate}</div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-[#093C2D]">{b.customer_name}</div>
                          <div className="text-[11px] text-[#093C2D]/65">{b.customer_email}</div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-medium text-[#093C2D]">{b.owner_name || 'Partner Network'}</div>
                          <div className="text-[11px] text-[#093C2D]/65">{b.owner_email || '—'}</div>
                        </td>
                        <td className="py-3 px-4 text-[#093C2D]/85">
                          <div className="font-medium text-[#093C2D]">{b.location_name}</div>
                          <div className="text-[11px] font-mono text-[#0F5C45]">
                            Bay {b.slot_code} {b.floor ? `· ${b.floor}` : ''}
                          </div>
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums text-[11px] text-[#093C2D]/85 whitespace-nowrap">
                          <div>{new Date(b.start_time).toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short' })}</div>
                          <div className="text-[#093C2D]/60">
                            → {new Date(b.end_time).toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short' })} ({b.hours}h)
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <StatusIndicator status={b.status} />
                        </td>
                        <td className="py-3 px-4">
                          <StatusIndicator status={b.payment_status} />
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-[#093C2D]">
                          ₹{b.total_amount.toFixed(2)}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setSelectedBooking(b)}
                              className="btn-micro inline-flex items-center gap-1 rounded-lg border border-[#0F5C45]/25 bg-[#F2F7F5] px-2 py-1 text-[11px] font-semibold text-[#0F5C45] hover:border-[#0F5C45] cursor-pointer"
                            >
                              <Eye className="w-3 h-3" />
                            </button>
                            <select
                              value={b.status}
                              onChange={(e) => handleUpdateBooking(b.id, e.target.value)}
                              className="input-micro rounded-lg border border-[#0F5C45]/25 bg-[#F2F7F5] px-2 py-1 text-xs font-medium text-[#093C2D] focus:border-[#0F5C45] focus:outline-none"
                            >
                              <option value="pending_payment">Awaiting Payment</option>
                              <option value="confirmed">Confirmed</option>
                              <option value="active">Active (Checked In)</option>
                              <option value="completed">Completed</option>
                              <option value="cancelled">Cancelled</option>
                            </select>
                          </div>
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

      {activeSection === 'admin-analytics' && (
        <motion.div
          key="admin-analytics"
          initial={prefersReduced ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28 }}
          className="space-y-6"
        >
          <div>
            <h1 className="font-display text-2xl font-semibold text-[#093C2D]">Reports, Analytics &amp; Activity Logs</h1>
            <p className="text-xs text-[#093C2D]/70 mt-0.5">
              Booking statistics, revenue statistics, facility portfolio health, user statistics, and full administrative audit trail
            </p>
          </div>

          {overview && (
            <>
              {/* 4 Pillar Analytics Summary Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="white-card card-hover-lift rounded-2xl p-5 space-y-2">
                  <div className="flex items-center justify-between text-xs font-bold text-[#0F5C45]">
                    <span>Booking Statistics</span>
                    <CalendarClock className="w-4 h-4 text-[#F28C28]" />
                  </div>
                  <div className="text-2xl font-bold font-mono tabular-nums text-[#093C2D]">
                    {overview.stats.totalBookings} Total
                  </div>
                  <div className="text-[11px] font-mono text-[#093C2D]/75 space-y-0.5">
                    <div>Active/Upcoming: {activeBookingsCount}</div>
                    <div>
                      Completed: {overview.statusCounts?.completed || 0} · Cancelled: {overview.statusCounts?.cancelled || 0}
                    </div>
                  </div>
                </div>

                <div className="white-card card-hover-lift rounded-2xl p-5 space-y-2">
                  <div className="flex items-center justify-between text-xs font-bold text-[#0F5C45]">
                    <span>Revenue Statistics</span>
                    <IndianRupee className="w-4 h-4 text-[#F28C28]" />
                  </div>
                  <div className="text-2xl font-bold font-mono tabular-nums text-[#0F5C45]">
                    ₹{overview.stats.grossRevenue.toFixed(0)}
                  </div>
                  <div className="text-[11px] font-mono text-[#093C2D]/75 space-y-0.5">
                    <div>Platform Fees: ₹{overview.stats.platformFees.toFixed(2)}</div>
                    <div>
                      Avg Booking: ₹
                      {overview.stats.confirmedBookings > 0
                        ? (overview.stats.grossRevenue / overview.stats.confirmedBookings).toFixed(0)
                        : '0'}
                    </div>
                  </div>
                </div>

                <div className="white-card card-hover-lift rounded-2xl p-5 space-y-2">
                  <div className="flex items-center justify-between text-xs font-bold text-[#0F5C45]">
                    <span>Facility Statistics</span>
                    <Building2 className="w-4 h-4 text-[#F28C28]" />
                  </div>
                  <div className="text-2xl font-bold font-mono tabular-nums text-[#093C2D]">
                    {overview.stats.locationsCount} Hubs
                  </div>
                  <div className="text-[11px] font-mono text-[#093C2D]/75 space-y-0.5">
                    <div>
                      Approved: {overview.stats.approvedLocationsCount ?? overview.stats.locationsCount} · Pending:{' '}
                      {overview.stats.pendingLocationsCount ?? 0}
                    </div>
                    <div>
                      Rejected: {overview.stats.rejectedLocationsCount ?? 0} · Suspended:{' '}
                      {overview.stats.suspendedLocationsCount ?? 0} · {overview.stats.totalSlots} Bays
                    </div>
                  </div>
                </div>

                <div className="white-card card-hover-lift rounded-2xl p-5 space-y-2">
                  <div className="flex items-center justify-between text-xs font-bold text-[#0F5C45]">
                    <span>User Statistics</span>
                    <Users className="w-4 h-4 text-[#F28C28]" />
                  </div>
                  <div className="text-2xl font-bold font-mono tabular-nums text-[#093C2D]">
                    {overview.stats.customersCount + overview.stats.ownersCount} Accounts
                  </div>
                  <div className="text-[11px] font-mono text-[#093C2D]/75 space-y-0.5">
                    <div>
                      Customers: {overview.stats.customersCount} · Owners: {overview.stats.ownersCount}
                    </div>
                    <div>
                      Active: {overview.stats.activeUsersCount ?? overview.stats.customersCount + overview.stats.ownersCount} · Suspended:{' '}
                      {overview.stats.suspendedUsersCount ?? 0}
                    </div>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-7">
                  <RevenueChart
                    title="Nagpur Gross Revenue Trend"
                    subtitle="7-day settled platform transactions"
                    data={overview.revenueSeries}
                  />
                </div>
                <div className="lg:col-span-5 white-card card-hover-lift rounded-2xl p-5 space-y-3">
                  <h3 className="font-display text-base font-semibold text-[#093C2D]">Top Revenue Locations</h3>
                  <div className="space-y-3">
                    {overview.locationRevenue.map((item, idx) => {
                      const maxAmt = Math.max(...overview.locationRevenue.map((r) => r.amount), 1);
                      const pct = Math.round((item.amount / maxAmt) * 100);
                      const widthStr = `${Math.max(pct, item.amount > 0 ? 8 : 3)}%`;
                      return (
                        <div key={item.name} className="space-y-1">
                          <div className="flex justify-between text-xs">
                            <span className="text-[#093C2D] font-medium truncate pr-2">{item.name}</span>
                            <span className="font-mono font-bold text-[#0F5C45]">₹{item.amount.toFixed(0)}</span>
                          </div>
                          <div className="h-2 rounded-full bg-[#E5EFE9] overflow-hidden">
                            <motion.div
                              initial={prefersReduced ? { width: widthStr } : { width: 0 }}
                              animate={{ width: widthStr }}
                              transition={{ duration: 0.5, delay: idx * 0.06, ease: [0.16, 1, 0.3, 1] }}
                              className="h-full bg-[#F28C28] rounded-full"
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </>
          )}

          <div className="white-card rounded-2xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#0F5C45]/12 bg-[#F2F7F5] flex flex-wrap items-center justify-between gap-3">
              <h3 className="font-display text-base font-semibold text-[#093C2D]">Admin &amp; System Activity Trail</h3>
              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 text-[#0F5C45]/70 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={logSearch}
                  onChange={(e) => setLogSearch(e.target.value)}
                  placeholder="Filter audit trail..."
                  className="input-micro w-full rounded-xl border border-[#0F5C45]/20 bg-[#FFFFFF] pl-8 pr-3 py-1.5 text-xs text-[#093C2D] focus:border-[#0F5C45] focus:outline-none"
                />
              </div>
            </div>
            {loading ? (
              <div className="p-4 space-y-2.5">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="h-11 rounded-xl skeleton-shimmer" />
                ))}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#0F5C45]/12 bg-[#E5EFE9]/55 text-[11px] font-bold text-[#0F5C45]">
                      <th className="py-3 px-4">Timestamp</th>
                      <th className="py-3 px-4">Actor</th>
                      <th className="py-3 px-4">Event</th>
                      <th className="py-3 px-4">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#0F5C45]/10 text-xs">
                    {filteredLogs.map((log) => (
                      <tr key={log.id} className="hover:bg-[#F2F7F5]/65 transition-colors">
                        <td className="py-3 px-4 font-mono tabular-nums text-[#093C2D]/70 whitespace-nowrap">
                          {new Date(log.created_at).toLocaleString('en-IN')}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span className="font-semibold text-[#093C2D]">{log.actor_name}</span>
                          <span className="text-[#093C2D]/40 mx-1">·</span>
                          <span className="font-mono text-[11px] text-[#0F5C45] uppercase font-bold">{log.actor_role}</span>
                        </td>
                        <td className="py-3 px-4 font-mono font-bold text-[#0F5C45] whitespace-nowrap">{log.action}</td>
                        <td className="py-3 px-4 text-[#093C2D]/85">{log.details}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </motion.div>
      )}

      {activeSection === 'admin-settings' && (
        <motion.div
          key="admin-settings"
          initial={prefersReduced ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28 }}
          className="max-w-2xl space-y-5"
        >
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-widest text-[#0F5C45]">
              <Settings className="w-4 h-4" />
              <span>Platform Configuration</span>
            </div>
            <h1 className="font-display text-2xl font-semibold text-[#093C2D] mt-1">System Settings</h1>
            <p className="text-xs text-[#093C2D]/70 mt-0.5">
              Configure Nagpur service parameters, platform fee percentage, and facility approval workflow
            </p>
          </div>

          <form onSubmit={handleSaveSettings} className="white-card rounded-2xl p-6 space-y-4">
            <AnimatePresence>
              {settingsSavedMsg && (
                <motion.div
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  className="flex items-center gap-2 rounded-xl border border-[#0F5C45]/25 bg-[#E5EFE9] px-3 py-2 text-xs font-semibold text-[#0F5C45]"
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{settingsSavedMsg}</span>
                </motion.div>
              )}
            </AnimatePresence>

            <div>
              <label className="block text-xs font-semibold text-[#093C2D] mb-1">Active Geographic Scope</label>
              <input
                type="text"
                disabled
                value={settings?.city_restriction || 'Nagpur, Maharashtra, India'}
                className="w-full rounded-xl border border-[#0F5C45]/12 bg-[#E5EFE9] px-3.5 py-2.5 text-sm font-semibold text-[#093C2D]/80"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#093C2D] mb-1">Platform &amp; GST Fee (%)</label>
              <input
                type="number"
                step="0.5"
                min="0"
                max="30"
                required
                value={feeInput}
                onChange={(e) => setFeeInput(e.target.value)}
                className="input-micro w-full rounded-xl border border-[#0F5C45]/20 bg-[#F2F7F5] px-3.5 py-2.5 text-sm font-mono tabular-nums text-[#093C2D] focus:border-[#0F5C45] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#093C2D] mb-1">Nagpur Service Notice</label>
              <input
                type="text"
                value={noticeInput}
                onChange={(e) => setNoticeInput(e.target.value)}
                className="input-micro w-full rounded-xl border border-[#0F5C45]/20 bg-[#F2F7F5] px-3.5 py-2.5 text-sm text-[#093C2D] focus:border-[#0F5C45] focus:outline-none"
              />
            </div>

            <label className="flex items-center gap-3 rounded-xl border border-[#0F5C45]/15 bg-[#F2F7F5] p-3.5 cursor-pointer hover:border-[#0F5C45]/35 transition-colors">
              <input
                type="checkbox"
                checked={autoApproveInput}
                onChange={(e) => setAutoApproveInput(e.target.checked)}
                className="w-4 h-4 accent-[#0F5C45]"
              />
              <div>
                <div className="text-xs font-bold text-[#093C2D]">Auto-Approve New Owner Facilities</div>
                <div className="text-[11px] text-[#093C2D]/70">
                  When disabled, new owner listings remain pending until approved in Parking Approval
                </div>
              </div>
            </label>

            <div className="pt-2 flex justify-end">
              <button
                type="submit"
                disabled={savingSettings}
                className="btn-micro inline-flex items-center gap-2 rounded-xl tangerine-cta px-5 py-2.5 text-sm disabled:opacity-60 cursor-pointer"
              >
                {savingSettings && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{savingSettings ? 'Saving...' : 'Save System Settings'}</span>
              </button>
            </div>
          </form>
        </motion.div>
      )}

      {/* User Details Inspection Modal */}
      <AnimatePresence>
        {selectedUser && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#093C2D]/75 backdrop-blur-xs p-4"
          >
            <motion.div
              initial={prefersReduced ? false : { opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 10 }}
              className="white-card rounded-2xl w-full max-w-md overflow-hidden shadow-2xl"
            >
              <div className="px-6 py-4 bg-[#0F5C45] text-[#FFFFFF] flex items-center justify-between">
                <div>
                  <h3 className="font-display text-base font-semibold">{selectedUser.name}</h3>
                  <p className="text-xs text-[#F28C28] font-mono uppercase">{selectedUser.role}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedUser(null)}
                  className="p-1.5 rounded-lg text-[#FFFFFF]/80 hover:text-[#FFFFFF] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-6 space-y-2 text-xs">
                {[
                  ['Email', selectedUser.email],
                  ['Phone', selectedUser.phone || 'Not provided'],
                  ['Account Status', selectedUser.status.toUpperCase()],
                  ['Vehicle Plate', selectedUser.vehicle_plate || '—'],
                  ['Vehicle Model', selectedUser.vehicle_model || '—'],
                  ['Total Bookings', String(selectedUser.booking_count || 0)],
                  ['Owned Facilities', String(selectedUser.location_count || 0)],
                  ['Joined', new Date(selectedUser.created_at).toLocaleString('en-IN')],
                ].map(([label, val]) => (
                  <div key={label} className="flex items-center justify-between py-2 border-b border-[#0F5C45]/10">
                    <span className="text-[#093C2D]/70">{label}</span>
                    <span className="font-mono font-semibold text-[#093C2D] text-right">{val}</span>
                  </div>
                ))}
              </div>
              <div className="px-6 py-3.5 bg-[#F2F7F5] border-t border-[#0F5C45]/12 flex items-center justify-between gap-2">
                {selectedUser.role !== 'admin' ? (
                  <button
                    type="button"
                    onClick={() =>
                      handleUpdateUser(selectedUser.id, {
                        status: selectedUser.status === 'active' ? 'suspended' : 'active',
                      })
                    }
                    className="btn-micro rounded-xl bg-[#093C2D] px-3.5 py-2 text-xs font-bold text-[#FFFFFF] cursor-pointer"
                  >
                    {selectedUser.status === 'active' ? 'Suspend Account' : 'Activate Account'}
                  </button>
                ) : (
                  <span />
                )}
                <button
                  type="button"
                  onClick={() => setSelectedUser(null)}
                  className="btn-micro rounded-xl tangerine-cta px-4 py-2 text-xs cursor-pointer"
                >
                  Close
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Facility Details & Uploaded Photos Modal */}
      <AnimatePresence>
        {selectedLoc && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#093C2D]/75 backdrop-blur-xs p-4"
          >
            <motion.div
              initial={prefersReduced ? false : { opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 10 }}
              className="white-card rounded-2xl w-full max-w-2xl max-h-[90vh] overflow-hidden flex flex-col shadow-2xl"
            >
              <div className="px-6 py-4 bg-[#0F5C45] text-[#FFFFFF] flex items-center justify-between shrink-0">
                <div>
                  <h3 className="font-display text-base font-semibold">{selectedLoc.name}</h3>
                  <p className="text-xs text-[#F28C28] flex items-center gap-1 mt-0.5">
                    <MapPin className="w-3.5 h-3.5" />
                    <span>
                      {selectedLoc.address}, {selectedLoc.city}
                    </span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedLoc(null)}
                  className="p-1.5 rounded-lg text-[#FFFFFF]/80 hover:text-[#FFFFFF] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-6 overflow-y-auto space-y-5 text-xs">
                {/* Photo Gallery */}
                <div>
                  <div className="font-bold text-[#093C2D] mb-2">Uploaded Facility Photographs</div>
                  {(() => {
                    const photos =
                      Array.isArray(selectedLoc.image_urls) && selectedLoc.image_urls.length > 0
                        ? selectedLoc.image_urls
                        : selectedLoc.image_url
                          ? [selectedLoc.image_url]
                          : [];
                    if (photos.length === 0) {
                      return (
                        <div className="rounded-xl bg-[#093C2D] text-[#FFFFFF]/80 p-6 flex flex-col items-center justify-center">
                          <ImageOff className="w-6 h-6 text-[#F28C28] mb-1" />
                          <span>No owner photos uploaded</span>
                        </div>
                      );
                    }
                    return (
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                        {photos.map((url, idx) => (
                          <div key={url + idx} className="h-28 rounded-xl overflow-hidden border border-[#0F5C45]/15">
                            <img src={url} alt={`${selectedLoc.name} ${idx + 1}`} className="w-full h-full object-cover" />
                          </div>
                        ))}
                      </div>
                    );
                  })()}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="rounded-xl bg-[#F2F7F5] border border-[#0F5C45]/15 p-3">
                    <div className="text-[#0F5C45] text-[11px]">Owner</div>
                    <div className="font-bold text-[#093C2D] mt-0.5 truncate">{selectedLoc.owner_name}</div>
                  </div>
                  <div className="rounded-xl bg-[#F2F7F5] border border-[#0F5C45]/15 p-3">
                    <div className="text-[#0F5C45] text-[11px]">Hourly Rate</div>
                    <div className="font-mono font-bold text-[#093C2D] mt-0.5">₹{selectedLoc.price_per_hour}/hr</div>
                  </div>
                  <div className="rounded-xl bg-[#F2F7F5] border border-[#0F5C45]/15 p-3">
                    <div className="text-[#0F5C45] text-[11px]">Availability</div>
                    <div className="font-mono font-bold text-[#093C2D] mt-0.5">
                      {selectedLoc.available_slots}/{selectedLoc.total_slots} open
                    </div>
                  </div>
                  <div className="rounded-xl bg-[#F2F7F5] border border-[#0F5C45]/15 p-3">
                    <div className="text-[#0F5C45] text-[11px]">Approval</div>
                    <div className="mt-0.5">
                      <StatusIndicator status={selectedLoc.approval_status} />
                    </div>
                  </div>
                </div>

                <p className="text-[#093C2D]/85 leading-relaxed">{selectedLoc.description}</p>

                <div>
                  <div className="font-bold text-[#093C2D] mb-2">Live Slot Inventory ({selectedLocSlots.length})</div>
                  {selectedLocSlotsLoading ? (
                    <div className="h-16 rounded-xl skeleton-shimmer" />
                  ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {selectedLocSlots.map((slot) => (
                        <div
                          key={slot.id}
                          className="rounded-xl border border-[#0F5C45]/15 bg-[#F2F7F5] p-2.5 space-y-1"
                        >
                          <div className="font-mono font-bold text-[#093C2D]">{slot.slot_code}</div>
                          <div className="text-[10px] text-[#093C2D]/70 capitalize">
                            {slot.slot_type} · ₹{slot.hourly_rate}/hr
                          </div>
                          <StatusIndicator status={slot.display_status || slot.status} />
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="px-6 py-3.5 bg-[#F2F7F5] border-t border-[#0F5C45]/12 flex flex-wrap items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-2">
                  {(selectedLoc.approval_status !== 'approved' || !selectedLoc.is_active) && (
                    <button
                      type="button"
                      onClick={() => handleUpdateLocation(selectedLoc.id, { approval_status: 'approved', is_active: true })}
                      className="btn-micro rounded-xl tangerine-cta px-3.5 py-2 text-xs cursor-pointer"
                    >
                      {selectedLoc.approval_status === 'suspended' ||
                      (selectedLoc.approval_status === 'approved' && !selectedLoc.is_active)
                        ? 'Activate Facility'
                        : 'Approve Facility'}
                    </button>
                  )}
                  {selectedLoc.approval_status !== 'rejected' && (
                    <button
                      type="button"
                      onClick={() => handleUpdateLocation(selectedLoc.id, { approval_status: 'rejected', is_active: false })}
                      className="btn-micro rounded-xl border border-[#F28C28] bg-[#FEF3E6] px-3.5 py-2 text-xs font-bold text-[#093C2D] cursor-pointer"
                    >
                      Reject
                    </button>
                  )}
                  {selectedLoc.approval_status !== 'suspended' && (
                    <button
                      type="button"
                      onClick={() => handleUpdateLocation(selectedLoc.id, { approval_status: 'suspended', is_active: false })}
                      className="btn-micro rounded-xl bg-[#093C2D] px-3.5 py-2 text-xs font-bold text-[#FFFFFF] cursor-pointer"
                    >
                      Suspend
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedLoc(null)}
                  className="btn-micro rounded-xl border border-[#0F5C45]/25 bg-[#FFFFFF] px-4 py-2 text-xs font-semibold text-[#093C2D] cursor-pointer"
                >
                  Close
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Booking Inspection Modal */}
      <AnimatePresence>
        {selectedBooking && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#093C2D]/75 backdrop-blur-xs p-4"
          >
            <motion.div
              initial={prefersReduced ? false : { opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 10 }}
              className="white-card rounded-2xl w-full max-w-lg overflow-hidden shadow-2xl"
            >
              <div className="px-6 py-4 bg-[#0F5C45] text-[#FFFFFF] flex items-center justify-between">
                <div>
                  <h3 className="font-display text-base font-semibold">Booking {selectedBooking.booking_ref}</h3>
                  <p className="text-xs text-[#F28C28]">{selectedBooking.location_name}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedBooking(null)}
                  className="p-1.5 rounded-lg text-[#FFFFFF]/80 hover:text-[#FFFFFF] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-6 space-y-2 text-xs">
                {[
                  ['Customer', `${selectedBooking.customer_name || 'Driver'} (${selectedBooking.customer_email || '—'})`],
                  ['Facility Owner', `${selectedBooking.owner_name || 'Partner'} (${selectedBooking.owner_email || '—'})`],
                  ['Vehicle Plate', selectedBooking.vehicle_plate],
                  [
                    'Parking Slot',
                    `${selectedBooking.slot_code} · ${selectedBooking.floor || 'Level 1'} (${selectedBooking.slot_type || 'standard'})`,
                  ],
                  ['Start Time', new Date(selectedBooking.start_time).toLocaleString('en-IN')],
                  ['End Time', new Date(selectedBooking.end_time).toLocaleString('en-IN')],
                  ['Duration', `${selectedBooking.hours} hrs`],
                  ['Booking Status', selectedBooking.status.toUpperCase()],
                  ['Payment Status', `${selectedBooking.payment_status.toUpperCase()} · ${selectedBooking.payment_method.toUpperCase()}`],
                  ['Transaction ID', selectedBooking.transaction_id || 'Pending'],
                  ['Total Paid', `₹${selectedBooking.total_amount.toFixed(2)}`],
                ].map(([label, val]) => (
                  <div key={label} className="flex items-center justify-between gap-4 py-1.5 border-b border-[#0F5C45]/10">
                    <span className="text-[#093C2D]/70 shrink-0">{label}</span>
                    <span className="font-mono text-[#093C2D] font-semibold text-right">{val}</span>
                  </div>
                ))}
              </div>
              <div className="px-6 py-3.5 bg-[#F2F7F5] border-t border-[#0F5C45]/12 flex justify-end">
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
