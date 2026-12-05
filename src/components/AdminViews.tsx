import { useEffect, useState, type FormEvent } from 'react';
import { AlertCircle, Search, CheckCircle2, Settings, ShieldCheck } from 'lucide-react';
import { apiFetch, ApiError } from '../lib/api';
import { RevenueChart } from './RevenueChart';
import { StatusIndicator } from './StatusBadge';
import type { ActivityLog, AdminOverviewData, Booking, ParkingLocation, User } from '../types';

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
  const [userSearch, setUserSearch] = useState('');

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

  async function handleUpdateUser(userId: string, patch: { status?: string; role?: string }) {
    setError('');
    try {
      await apiFetch(`/api/admin/users/${userId}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      await loadSection();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update user.');
    }
  }

  async function handleUpdateLocation(locId: string, patch: { approval_status?: string; is_active?: boolean }) {
    setError('');
    try {
      await apiFetch(`/api/admin/locations/${locId}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      await loadSection();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update facility.');
    }
  }

  async function handleUpdateBooking(bookingId: string, status: string) {
    setError('');
    try {
      await apiFetch(`/api/admin/bookings/${bookingId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      await loadSection();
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

  const filteredUsers = users.filter(
    (u) =>
      u.name.toLowerCase().includes(userSearch.toLowerCase()) ||
      u.email.toLowerCase().includes(userSearch.toLowerCase()) ||
      u.role.toLowerCase().includes(userSearch.toLowerCase()),
  );

  return (
    <div className="space-y-6">
      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-[#F28C28] bg-[#FEF3E6] px-3.5 py-2.5 text-xs text-[#093C2D]">
          <AlertCircle className="w-4 h-4 shrink-0 text-[#F28C28]" />
          <span>{error}</span>
        </div>
      )}

      {activeSection === 'admin-overview' && (
        <>
          <div className="emerald-deep-surface rounded-2xl p-6 sm:p-7 flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="inline-flex items-center gap-1.5 text-[11px] font-mono font-bold uppercase tracking-widest text-[#F28C28]">
                <ShieldCheck className="w-4 h-4 text-[#F28C28]" />
                <span>Platform Governance Matrix</span>
              </div>
              <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#FFFFFF] mt-1">Admin Dashboard</h1>
              <p className="text-xs text-[#FFFFFF]/80 mt-0.5">
                Nagpur platform oversight: users, facility owners, parking approvals, revenue analytics, and audit logs
              </p>
            </div>
            <div className="px-4 py-2 rounded-xl bg-[#F28C28] text-[#093C2D] text-xs font-mono font-bold">
              Nagpur Exclusive Mode
            </div>
          </div>

          {loading || !overview ? (
            <div className="grid grid-cols-1 sm:grid-cols-5 gap-4">
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="h-24 rounded-2xl bg-[#E5EFE9] animate-pulse" />
              ))}
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
                <div className="white-card rounded-2xl p-4">
                  <div className="text-xs text-[#093C2D]/70 font-medium">Total Users</div>
                  <div className="text-2xl font-bold font-mono tabular-nums text-[#093C2D] mt-1">
                    {overview.stats.customersCount}
                  </div>
                  <div className="text-[11px] text-[#0F5C45] mt-1">Registered customers</div>
                </div>
                <div className="white-card rounded-2xl p-4">
                  <div className="text-xs text-[#093C2D]/70 font-medium">Total Parking Owners</div>
                  <div className="text-2xl font-bold font-mono tabular-nums text-[#093C2D] mt-1">
                    {overview.stats.ownersCount}
                  </div>
                  <div className="text-[11px] text-[#0F5C45] mt-1">Facility operators</div>
                </div>
                <div className="white-card rounded-2xl p-4">
                  <div className="text-xs text-[#093C2D]/70 font-medium">Total Facilities</div>
                  <div className="text-2xl font-bold font-mono tabular-nums text-[#0F5C45] mt-1">
                    {overview.stats.locationsCount}
                  </div>
                  <div className="text-[11px] text-[#093C2D]/70 mt-1 font-mono tabular-nums">
                    {overview.stats.totalSlots} total bays
                  </div>
                </div>
                <div className="white-card rounded-2xl p-4">
                  <div className="text-xs text-[#093C2D]/70 font-medium">Total Bookings</div>
                  <div className="text-2xl font-bold font-mono tabular-nums text-[#093C2D] mt-1">
                    {overview.stats.totalBookings}
                  </div>
                  <div className="text-[11px] text-[#0F5C45] mt-1 font-mono tabular-nums">
                    {overview.stats.confirmedBookings} confirmed
                  </div>
                </div>
                <div className="rounded-2xl bg-[#0F5C45] text-[#FFFFFF] p-4 shadow-md">
                  <div className="text-xs text-[#FFFFFF]/80 font-medium">Revenue Analytics</div>
                  <div className="text-2xl font-bold font-mono tabular-nums text-[#F28C28] mt-1">
                    ₹{overview.stats.grossRevenue.toFixed(0)}
                  </div>
                  <div className="text-[11px] text-[#FFFFFF]/75 mt-1 font-mono tabular-nums">
                    ₹{overview.stats.platformFees.toFixed(2)} platform fees
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-6">
                  <RevenueChart
                    title="Platform Gross Revenue"
                    subtitle="Daily settled booking volume across Nagpur"
                    data={overview.revenueSeries}
                  />
                </div>

                <div className="lg:col-span-3 white-card rounded-2xl p-5 space-y-3">
                  <h3 className="font-display text-base font-semibold text-[#093C2D]">Top Facilities Revenue</h3>
                  <div className="space-y-3 pt-1">
                    {overview.locationRevenue.map((item) => {
                      const maxAmt = Math.max(...overview.locationRevenue.map((r) => r.amount), 1);
                      const pct = Math.round((item.amount / maxAmt) * 100);
                      return (
                        <div key={item.name} className="space-y-1">
                          <div className="flex justify-between text-xs">
                            <span className="text-[#093C2D]/85 truncate pr-2 font-medium">{item.name}</span>
                            <span className="font-mono tabular-nums font-bold text-[#0F5C45]">
                              ₹{item.amount.toFixed(0)}
                            </span>
                          </div>
                          <div className="h-2 rounded-full bg-[#E5EFE9] overflow-hidden">
                            <div
                              style={{ width: `${Math.max(pct, item.amount > 0 ? 8 : 3)}%` }}
                              className="h-full bg-[#0F5C45] rounded-full"
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="lg:col-span-3 white-card rounded-2xl p-5 space-y-3">
                  <h3 className="font-display text-base font-semibold text-[#093C2D]">Booking Lifecycle</h3>
                  <div className="space-y-3 pt-1">
                    {[
                      { key: 'confirmed', label: 'Confirmed', fill: 'bg-[#0F5C45]' },
                      { key: 'active', label: 'Active', fill: 'bg-[#F28C28]' },
                      { key: 'pending_payment', label: 'Pending Pay', fill: 'bg-[#F28C28]/65' },
                      { key: 'completed', label: 'Completed', fill: 'bg-[#093C2D]' },
                      { key: 'cancelled', label: 'Cancelled', fill: 'bg-[#093C2D]/35' },
                    ].map((row) => {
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
                            <div style={{ width: `${pct}%` }} className={`h-full ${row.fill} rounded-full`} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="white-card rounded-2xl overflow-hidden">
                <div className="px-5 py-3.5 border-b border-[#0F5C45]/12 bg-[#F2F7F5]">
                  <h3 className="font-display text-base font-semibold text-[#093C2D]">Activity Logs</h3>
                </div>
                <div className="divide-y divide-[#0F5C45]/10 text-xs">
                  {overview.recentActivity.slice(0, 8).map((log) => (
                    <div key={log.id} className="px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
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
        </>
      )}

      {activeSection === 'admin-users' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="font-display text-2xl font-semibold text-[#093C2D]">User Management</h1>
              <p className="text-xs text-[#093C2D]/70 mt-0.5">
                Review registered customers &amp; parking owners, update roles, or suspend access
              </p>
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-[#0F5C45]/70 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Search name, email, role..."
                className="w-full rounded-xl border border-[#0F5C45]/20 bg-[#F2F7F5] pl-8 pr-3 py-2 text-xs text-[#093C2D] focus:border-[#0F5C45] focus:outline-none"
              />
            </div>
          </div>

          <div className="white-card rounded-2xl overflow-hidden">
            {loading ? (
              <div className="p-8 text-center text-xs text-[#093C2D]/65">Loading users...</div>
            ) : filteredUsers.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#093C2D]/65">No registered users found.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#0F5C45]/12 bg-[#F2F7F5] text-[11px] font-bold text-[#0F5C45]">
                      <th className="py-3 px-4">User</th>
                      <th className="py-3 px-4">Role</th>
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
                        <td className="py-3 px-4 font-mono tabular-nums text-[#093C2D]/80">
                          {u.booking_count || 0} bookings · {u.location_count || 0} facilities
                        </td>
                        <td className="py-3 px-4">
                          <StatusIndicator status={u.status} />
                        </td>
                        <td className="py-3 px-4 text-right">
                          {u.role !== 'admin' && (
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() =>
                                  handleUpdateUser(u.id, { role: u.role === 'customer' ? 'owner' : 'customer' })
                                }
                                className="rounded-lg border border-[#0F5C45]/25 bg-[#F2F7F5] px-2.5 py-1 text-[11px] font-semibold text-[#0F5C45] hover:border-[#0F5C45] whitespace-nowrap cursor-pointer"
                              >
                                Make {u.role === 'customer' ? 'Owner' : 'Customer'}
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  handleUpdateUser(u.id, { status: u.status === 'active' ? 'suspended' : 'active' })
                                }
                                className={`rounded-lg px-2.5 py-1 text-[11px] font-bold whitespace-nowrap cursor-pointer ${
                                  u.status === 'active'
                                    ? 'bg-[#093C2D] text-[#FFFFFF] hover:bg-[#0F5C45]'
                                    : 'tangerine-cta'
                                }`}
                              >
                                {u.status === 'active' ? 'Suspend' : 'Activate'}
                              </button>
                            </div>
                          )}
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

      {activeSection === 'admin-locations' && (
        <div className="space-y-4">
          <div>
            <h1 className="font-display text-2xl font-semibold text-[#093C2D]">Parking Approval</h1>
            <p className="text-xs text-[#093C2D]/70 mt-0.5">
              Approve, suspend, or audit all Nagpur parking facilities across the platform
            </p>
          </div>

          <div className="white-card rounded-2xl overflow-hidden">
            {loading ? (
              <div className="p-8 text-center text-xs text-[#093C2D]/65">Loading locations...</div>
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
                    {locations.map((loc) => (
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
                          <div className="inline-flex items-center gap-2">
                            {loc.approval_status !== 'approved' && (
                              <button
                                type="button"
                                onClick={() =>
                                  handleUpdateLocation(loc.id, { approval_status: 'approved', is_active: true })
                                }
                                className="rounded-lg tangerine-cta px-2.5 py-1 text-[11px] cursor-pointer"
                              >
                                Approve
                              </button>
                            )}
                            {loc.approval_status !== 'suspended' && (
                              <button
                                type="button"
                                onClick={() =>
                                  handleUpdateLocation(loc.id, { approval_status: 'suspended', is_active: false })
                                }
                                className="rounded-lg bg-[#093C2D] px-2.5 py-1 text-[11px] font-bold text-[#FFFFFF] hover:bg-[#0F5C45] cursor-pointer"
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
        </div>
      )}

      {activeSection === 'admin-bookings' && (
        <div className="space-y-4">
          <div>
            <h1 className="font-display text-2xl font-semibold text-[#093C2D]">All Bookings</h1>
            <p className="text-xs text-[#093C2D]/70 mt-0.5">
              Inspect and manage reservation lifecycle states across all drivers
            </p>
          </div>

          <div className="white-card rounded-2xl overflow-hidden">
            {loading ? (
              <div className="p-8 text-center text-xs text-[#093C2D]/65">Loading bookings...</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#0F5C45]/12 bg-[#F2F7F5] text-[11px] font-bold text-[#0F5C45]">
                      <th className="py-3 px-4">Ref</th>
                      <th className="py-3 px-4">Customer</th>
                      <th className="py-3 px-4">Facility · Bay</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4">Payment</th>
                      <th className="py-3 px-4 text-right">Total</th>
                      <th className="py-3 px-4 text-right">Update State</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#0F5C45]/10 text-xs">
                    {bookings.map((b) => (
                      <tr key={b.id} className="hover:bg-[#F2F7F5]/65">
                        <td className="py-3 px-4 font-mono font-bold text-[#0F5C45]">{b.booking_ref}</td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-[#093C2D]">{b.customer_name}</div>
                          <div className="text-[11px] font-mono text-[#093C2D]/65">{b.vehicle_plate}</div>
                        </td>
                        <td className="py-3 px-4 text-[#093C2D]/85">
                          <div>{b.location_name}</div>
                          <div className="text-[11px] font-mono text-[#0F5C45]">Bay {b.slot_code}</div>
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
                          <select
                            value={b.status}
                            onChange={(e) => handleUpdateBooking(b.id, e.target.value)}
                            className="rounded-lg border border-[#0F5C45]/25 bg-[#F2F7F5] px-2.5 py-1 text-xs font-medium text-[#093C2D] focus:border-[#0F5C45] focus:outline-none"
                          >
                            <option value="pending_payment">Awaiting Payment</option>
                            <option value="confirmed">Confirmed</option>
                            <option value="active">Active (Checked In)</option>
                            <option value="completed">Completed</option>
                            <option value="cancelled">Cancelled</option>
                          </select>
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

      {activeSection === 'admin-analytics' && (
        <div className="space-y-6">
          <div>
            <h1 className="font-display text-2xl font-semibold text-[#093C2D]">Analytics &amp; Activity Logs</h1>
            <p className="text-xs text-[#093C2D]/70 mt-0.5">
              Revenue breakdown, Nagpur hub earnings ranking, and full chronological system audit trail
            </p>
          </div>

          {overview && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-7">
                <RevenueChart
                  title="Nagpur Gross Revenue Trend"
                  subtitle="7-day settled platform transactions"
                  data={overview.revenueSeries}
                />
              </div>
              <div className="lg:col-span-5 white-card rounded-2xl p-5 space-y-3">
                <h3 className="font-display text-base font-semibold text-[#093C2D]">Top Revenue Locations</h3>
                <div className="space-y-3">
                  {overview.locationRevenue.map((item) => {
                    const maxAmt = Math.max(...overview.locationRevenue.map((r) => r.amount), 1);
                    const pct = Math.round((item.amount / maxAmt) * 100);
                    return (
                      <div key={item.name} className="space-y-1">
                        <div className="flex justify-between text-xs">
                          <span className="text-[#093C2D] font-medium truncate pr-2">{item.name}</span>
                          <span className="font-mono font-bold text-[#0F5C45]">₹{item.amount.toFixed(0)}</span>
                        </div>
                        <div className="h-2 rounded-full bg-[#E5EFE9] overflow-hidden">
                          <div
                            style={{ width: `${Math.max(pct, item.amount > 0 ? 8 : 3)}%` }}
                            className="h-full bg-[#F28C28] rounded-full"
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          <div className="white-card rounded-2xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#0F5C45]/12 bg-[#F2F7F5]">
              <h3 className="font-display text-base font-semibold text-[#093C2D]">System Activity Trail</h3>
            </div>
            {loading ? (
              <div className="p-8 text-center text-xs text-[#093C2D]/65">Loading activity logs...</div>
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
                    {logs.map((log) => (
                      <tr key={log.id} className="hover:bg-[#F2F7F5]/65">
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
        </div>
      )}

      {activeSection === 'admin-settings' && (
        <div className="max-w-2xl space-y-5">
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
            {settingsSavedMsg && (
              <div className="flex items-center gap-2 rounded-xl border border-[#0F5C45]/25 bg-[#E5EFE9] px-3 py-2 text-xs font-semibold text-[#0F5C45]">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{settingsSavedMsg}</span>
              </div>
            )}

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
                className="w-full rounded-xl border border-[#0F5C45]/20 bg-[#F2F7F5] px-3.5 py-2.5 text-sm font-mono tabular-nums text-[#093C2D] focus:border-[#0F5C45] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#093C2D] mb-1">Nagpur Service Notice</label>
              <input
                type="text"
                value={noticeInput}
                onChange={(e) => setNoticeInput(e.target.value)}
                className="w-full rounded-xl border border-[#0F5C45]/20 bg-[#F2F7F5] px-3.5 py-2.5 text-sm text-[#093C2D] focus:border-[#0F5C45] focus:outline-none"
              />
            </div>

            <label className="flex items-center gap-3 rounded-xl border border-[#0F5C45]/15 bg-[#F2F7F5] p-3.5 cursor-pointer">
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
                className="rounded-xl tangerine-cta px-5 py-2.5 text-sm disabled:opacity-60 cursor-pointer"
              >
                {savingSettings ? 'Saving...' : 'Save System Settings'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
