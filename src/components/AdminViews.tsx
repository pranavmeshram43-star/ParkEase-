import { useEffect, useState } from 'react';
import { AlertCircle, Search } from 'lucide-react';
import { apiFetch, ApiError } from '../lib/api';
import { RevenueChart } from './RevenueChart';
import { StatusIndicator } from './StatusBadge';
import type { ActivityLog, AdminOverviewData, Booking, ParkingLocation, User } from '../types';

interface AdminViewsProps {
  activeSection: 'admin-overview' | 'admin-users' | 'admin-locations' | 'admin-bookings' | 'admin-activity';
}

export function AdminViews({ activeSection }: AdminViewsProps) {
  const [overview, setOverview] = useState<AdminOverviewData | null>(null);
  const [users, setUsers] = useState<User[]>([]);
  const [locations, setLocations] = useState<ParkingLocation[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [logs, setLogs] = useState<ActivityLog[]>([]);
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
      } else if (activeSection === 'admin-users') {
        const res = await apiFetch<{ users: User[] }>('/api/admin/users');
        setUsers(res.users);
      } else if (activeSection === 'admin-locations') {
        const res = await apiFetch<{ locations: ParkingLocation[] }>('/api/admin/locations');
        setLocations(res.locations);
      } else if (activeSection === 'admin-bookings') {
        const res = await apiFetch<{ bookings: Booking[] }>('/api/admin/bookings');
        setBookings(res.bookings);
      } else if (activeSection === 'admin-activity') {
        const res = await apiFetch<{ logs: ActivityLog[] }>('/api/admin/activity');
        setLogs(res.logs);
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

  const filteredUsers = users.filter(
    (u) =>
      u.name.toLowerCase().includes(userSearch.toLowerCase()) ||
      u.email.toLowerCase().includes(userSearch.toLowerCase()) ||
      u.role.toLowerCase().includes(userSearch.toLowerCase()),
  );

  return (
    <div className="space-y-6">
      {error && (
        <div className="flex items-center gap-2 rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {activeSection === 'admin-overview' && (
        <>
          <div>
            <h1 className="text-xl font-bold text-slate-900">Administrator Governance Dashboard</h1>
            <p className="text-xs text-slate-500 mt-0.5">Platform revenue, user accounts, parking inventory, and system audit trail</p>
          </div>

          {loading || !overview ? (
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="h-24 rounded-lg bg-white border border-slate-200 animate-pulse" />
              ))}
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white border border-slate-200 rounded-lg p-4">
                  <div className="text-xs text-slate-500">Registered Accounts</div>
                  <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                    {overview.stats.customersCount + overview.stats.ownersCount}
                  </div>
                  <div className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
                    {overview.stats.customersCount} customers · {overview.stats.ownersCount} owners
                  </div>
                </div>
                <div className="bg-white border border-slate-200 rounded-lg p-4">
                  <div className="text-xs text-slate-500">Parking Network</div>
                  <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                    {overview.stats.locationsCount}
                  </div>
                  <div className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
                    {overview.stats.totalSlots} total smart bays
                  </div>
                </div>
                <div className="bg-white border border-slate-200 rounded-lg p-4">
                  <div className="text-xs text-slate-500">Confirmed Bookings</div>
                  <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                    {overview.stats.confirmedBookings}
                  </div>
                  <div className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
                    of {overview.stats.totalBookings} total records
                  </div>
                </div>
                <div className="bg-white border border-slate-200 rounded-lg p-4">
                  <div className="text-xs text-slate-500">Gross Volume &amp; Fees</div>
                  <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                    ₹{overview.stats.grossRevenue.toFixed(2)}
                  </div>
                  <div className="text-xs text-emerald-700 mt-1 font-mono tabular-nums">
                    ₹{overview.stats.platformFees.toFixed(2)} GST &amp; platform fees
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-7">
                  <RevenueChart
                    title="Platform Gross Revenue"
                    subtitle="Daily settled booking volume across all facilities"
                    data={overview.revenueSeries}
                    accentColor="#0F172A"
                  />
                </div>

                <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-5 space-y-3">
                  <h3 className="text-sm font-semibold text-slate-900">Revenue by Facility</h3>
                  <div className="space-y-3 pt-1">
                    {overview.locationRevenue.map((item) => {
                      const maxAmt = Math.max(...overview.locationRevenue.map((r) => r.amount), 1);
                      const pct = Math.round((item.amount / maxAmt) * 100);
                      return (
                        <div key={item.name} className="space-y-1">
                          <div className="flex justify-between text-xs">
                            <span className="text-slate-700 truncate pr-2">{item.name}</span>
                            <span className="font-mono tabular-nums font-semibold text-slate-900">
                              ₹{item.amount.toFixed(2)}
                            </span>
                          </div>
                          <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                            <div style={{ width: `${pct}%` }} className="h-full bg-blue-600 rounded-full" />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-5 py-3.5 border-b border-slate-200">
                  <h3 className="text-sm font-semibold text-slate-900">Recent System Activity</h3>
                </div>
                <div className="divide-y divide-slate-200 text-xs">
                  {overview.recentActivity.slice(0, 8).map((log) => (
                    <div key={log.id} className="px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <span className="font-mono font-semibold text-slate-900 mr-2">{log.action}</span>
                        <span className="text-slate-700">{log.details}</span>
                      </div>
                      <div className="text-[11px] font-mono tabular-nums text-slate-500 shrink-0">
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
              <h1 className="text-xl font-bold text-slate-900">Manage Customers & Parking Owners</h1>
              <p className="text-xs text-slate-500 mt-0.5">Review registered accounts, adjust roles, or suspend access</p>
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Search name, email, role..."
                className="w-full rounded-md border border-slate-300 bg-white pl-8 pr-3 py-1.5 text-xs focus:border-blue-600 focus:outline-none"
              />
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            {loading ? (
              <div className="p-8 text-center text-xs text-slate-500">Loading users...</div>
            ) : filteredUsers.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">No registered users found.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                      <th className="py-3 px-4">User</th>
                      <th className="py-3 px-4">Role</th>
                      <th className="py-3 px-4">Activity</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Governance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-xs">
                    {filteredUsers.map((u) => (
                      <tr key={u.id}>
                        <td className="py-3 px-4">
                          <div className="font-medium text-slate-900">{u.name}</div>
                          <div className="text-[11px] text-slate-500">{u.email}</div>
                        </td>
                        <td className="py-3 px-4">
                          <span className="font-mono uppercase text-[11px] text-slate-700">{u.role}</span>
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums text-slate-600">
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
                                className="rounded-md border border-slate-300 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                              >
                                Make {u.role === 'customer' ? 'Owner' : 'Customer'}
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  handleUpdateUser(u.id, { status: u.status === 'active' ? 'suspended' : 'active' })
                                }
                                className={`rounded-md border px-2.5 py-1 text-[11px] font-medium whitespace-nowrap ${
                                  u.status === 'active'
                                    ? 'border-red-200 text-red-700 hover:bg-red-50'
                                    : 'border-emerald-200 text-emerald-700 hover:bg-emerald-50'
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
            <h1 className="text-xl font-bold text-slate-900">Manage Parking Locations</h1>
            <p className="text-xs text-slate-500 mt-0.5">Approve, suspend, or monitor all parking facilities across the platform</p>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            {loading ? (
              <div className="p-8 text-center text-xs text-slate-500">Loading locations...</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                      <th className="py-3 px-4">Facility</th>
                      <th className="py-3 px-4">Owner</th>
                      <th className="py-3 px-4">Rate & Capacity</th>
                      <th className="py-3 px-4">Approval</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-xs">
                    {locations.map((loc) => (
                      <tr key={loc.id}>
                        <td className="py-3 px-4">
                          <div className="font-medium text-slate-900">{loc.name}</div>
                          <div className="text-[11px] text-slate-500">
                            {loc.address}, {loc.city}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="text-slate-800">{loc.owner_name}</div>
                          <div className="text-[11px] text-slate-500">{loc.owner_email}</div>
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums">
                          <div>₹{loc.price_per_hour.toFixed(2)}/hr</div>
                          <div className="text-[11px] text-slate-500">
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
                                onClick={() => handleUpdateLocation(loc.id, { approval_status: 'approved', is_active: true })}
                                className="rounded-md bg-emerald-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-emerald-700"
                              >
                                Approve
                              </button>
                            )}
                            {loc.approval_status !== 'suspended' && (
                              <button
                                type="button"
                                onClick={() => handleUpdateLocation(loc.id, { approval_status: 'suspended', is_active: false })}
                                className="rounded-md border border-red-200 px-2.5 py-1 text-[11px] font-medium text-red-700 hover:bg-red-50"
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
            <h1 className="text-xl font-bold text-slate-900">Manage System Bookings</h1>
            <p className="text-xs text-slate-500 mt-0.5">Inspect and manage reservation lifecycle states across all drivers</p>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            {loading ? (
              <div className="p-8 text-center text-xs text-slate-500">Loading bookings...</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                      <th className="py-3 px-4">Ref</th>
                      <th className="py-3 px-4">Customer</th>
                      <th className="py-3 px-4">Facility · Bay</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4">Payment</th>
                      <th className="py-3 px-4 text-right">Total</th>
                      <th className="py-3 px-4 text-right">Update State</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-xs">
                    {bookings.map((b) => (
                      <tr key={b.id}>
                        <td className="py-3 px-4 font-mono font-semibold text-slate-900">{b.booking_ref}</td>
                        <td className="py-3 px-4">
                          <div className="text-slate-900">{b.customer_name}</div>
                          <div className="text-[11px] font-mono text-slate-500">{b.vehicle_plate}</div>
                        </td>
                        <td className="py-3 px-4">
                          <div>{b.location_name}</div>
                          <div className="text-[11px] font-mono text-slate-500">Bay {b.slot_code}</div>
                        </td>
                        <td className="py-3 px-4">
                          <StatusIndicator status={b.status} />
                        </td>
                        <td className="py-3 px-4">
                          <StatusIndicator status={b.payment_status} />
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                          ₹{b.total_amount.toFixed(2)}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <select
                            value={b.status}
                            onChange={(e) => handleUpdateBooking(b.id, e.target.value)}
                            className="rounded border border-slate-300 bg-white px-2 py-1 text-xs focus:border-blue-600 focus:outline-none"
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

      {activeSection === 'admin-activity' && (
        <div className="space-y-4">
          <div>
            <h1 className="text-xl font-bold text-slate-900">System Activity & Audit Log</h1>
            <p className="text-xs text-slate-500 mt-0.5">Chronological record of authentication, bookings, payments, and governance events</p>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            {loading ? (
              <div className="p-8 text-center text-xs text-slate-500">Loading activity logs...</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                      <th className="py-3 px-4">Timestamp</th>
                      <th className="py-3 px-4">Actor</th>
                      <th className="py-3 px-4">Event</th>
                      <th className="py-3 px-4">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-xs">
                    {logs.map((log) => (
                      <tr key={log.id}>
                        <td className="py-3 px-4 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                          {new Date(log.created_at).toLocaleString('en-IN')}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span className="font-medium text-slate-900">{log.actor_name}</span>
                          <span className="text-slate-400 mx-1">·</span>
                          <span className="font-mono text-[11px] text-slate-500 uppercase">{log.actor_role}</span>
                        </td>
                        <td className="py-3 px-4 font-mono font-semibold text-slate-800 whitespace-nowrap">
                          {log.action}
                        </td>
                        <td className="py-3 px-4 text-slate-700">{log.details}</td>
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
