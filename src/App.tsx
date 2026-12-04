import { useCallback, useEffect, useState } from 'react';
import {
  MapPin,
  CalendarClock,
  UserCircle,
  LayoutDashboard,
  Building2,
  ClipboardList,
  Users,
  ShieldCheck,
  Activity,
  LogOut,
  Menu,
  X,
  ParkingSquare,
} from 'lucide-react';
import { apiFetch, setAuthToken } from './lib/api';
import { AuthModal } from './components/AuthModal';
import { BookingModal } from './components/BookingModal';
import { ExploreParkingView, CustomerBookingsView, CustomerProfileView } from './components/CustomerViews';
import { OwnerViews } from './components/OwnerViews';
import { AdminViews } from './components/AdminViews';
import type { Booking, ParkingLocation, User } from './types';

type NavSection =
  | 'explore'
  | 'bookings'
  | 'profile'
  | 'owner-dashboard'
  | 'owner-locations'
  | 'owner-bookings'
  | 'admin-overview'
  | 'admin-users'
  | 'admin-locations'
  | 'admin-bookings'
  | 'admin-activity';

function defaultWindow() {
  const start = new Date(Date.now() + 20 * 60 * 1000);
  start.setSeconds(0, 0);
  const end = new Date(start.getTime() + 2 * 60 * 60 * 1000);
  return { startIso: start.toISOString(), endIso: end.toISOString() };
}

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [activeSection, setActiveSection] = useState<NavSection>('explore');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<'login' | 'register' | 'admin'>('login');

  // Explore state
  const initialWin = defaultWindow();
  const [startTime, setStartTime] = useState(initialWin.startIso);
  const [endTime, setEndTime] = useState(initialWin.endIso);
  const [searchQuery, setSearchQuery] = useState('');
  const [nearCoords, setNearCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [fallbackNearby, setFallbackNearby] = useState(false);
  const [slotType, setSlotType] = useState('all');
  const [cityFilter, setCityFilter] = useState('all');
  const [locations, setLocations] = useState<ParkingLocation[]>([]);
  const [locationsLoading, setLocationsLoading] = useState(true);

  // Customer bookings state
  const [customerBookings, setCustomerBookings] = useState<Booking[]>([]);
  const [bookingsLoading, setBookingsLoading] = useState(false);

  // Booking / Payment modal state
  const [bookingTargetLoc, setBookingTargetLoc] = useState<ParkingLocation | null>(null);
  const [resumingBooking, setResumingBooking] = useState<Booking | null>(null);

  const loadLocations = useCallback(async () => {
    setLocationsLoading(true);
    try {
      const params = new URLSearchParams({
        startTime,
        endTime,
      });
      if (searchQuery.trim()) params.set('q', searchQuery.trim());
      if (slotType !== 'all') params.set('slotType', slotType);
      if (cityFilter !== 'all') params.set('city', cityFilter);
      if (nearCoords) {
        params.set('nearLat', String(nearCoords.lat));
        params.set('nearLng', String(nearCoords.lng));
      }

      const res = await apiFetch<{ locations: ParkingLocation[]; fallbackNearby?: boolean }>(
        `/api/locations?${params.toString()}`,
      );
      setLocations(res.locations);
      setFallbackNearby(Boolean(res.fallbackNearby));
    } catch {
      setLocations([]);
      setFallbackNearby(false);
    } finally {
      setLocationsLoading(false);
    }
  }, [startTime, endTime, searchQuery, slotType, cityFilter, nearCoords]);

  const loadCustomerBookings = useCallback(async () => {
    if (!user) {
      setCustomerBookings([]);
      return;
    }
    setBookingsLoading(true);
    try {
      const res = await apiFetch<{ bookings: Booking[] }>('/api/bookings');
      setCustomerBookings(res.bookings);
    } catch {
      setCustomerBookings([]);
    } finally {
      setBookingsLoading(false);
    }
  }, [user]);

  useEffect(() => {
    loadLocations();
  }, [loadLocations]);

  useEffect(() => {
    loadCustomerBookings();
  }, [loadCustomerBookings]);

  function handleAuthenticated(token: string, authedUser: User) {
    setAuthToken(token);
    setUser(authedUser);
    setAuthModalOpen(false);
    if (authedUser.role === 'owner') {
      setActiveSection('owner-dashboard');
    } else if (authedUser.role === 'admin') {
      setActiveSection('admin-overview');
    } else if (bookingTargetLoc) {
      setActiveSection('explore');
    }
  }

  function handleSignOut() {
    setAuthToken(null);
    setUser(null);
    setCustomerBookings([]);
    setActiveSection('explore');
    setMobileMenuOpen(false);
  }

  function navigate(section: NavSection) {
    setActiveSection(section);
    setMobileMenuOpen(false);
  }

  function handleResumeBookingPayment(booking: Booking) {
    const matchedLoc = locations.find((l) => l.id === booking.location_id) || {
      id: booking.location_id,
      owner_id: '',
      name: booking.location_name || 'Parking Facility',
      address: booking.location_address || '',
      city: booking.location_city || '',
      description: '',
      latitude: 21.1458,
      longitude: 79.0802,
      price_per_hour: booking.base_amount / Math.max(booking.hours, 1),
      image_url: '/src/assets/images/real_guwahati_multilevel.jpg',
      amenities: [],
      open_hours: '24/7',
      is_active: true,
      approval_status: 'approved',
      total_slots: 0,
      available_slots: 0,
      created_at: booking.created_at,
      updated_at: booking.updated_at,
    };
    setResumingBooking(booking);
    setBookingTargetLoc(matchedLoc);
  }

  const sectionLabels: Record<NavSection, string> = {
    explore: 'Explore Parking',
    bookings: 'My Bookings',
    profile: 'Account Profile',
    'owner-dashboard': 'Owner Overview',
    'owner-locations': 'Facilities & Slots',
    'owner-bookings': 'Incoming Bookings',
    'admin-overview': 'Admin Overview',
    'admin-users': 'Customers & Owners',
    'admin-locations': 'All Facilities',
    'admin-bookings': 'All Bookings',
    'admin-activity': 'System Activity',
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white border-r border-slate-200 w-64">
      <div className="h-16 px-5 border-b border-slate-200 flex items-center gap-2.5 shrink-0">
        <div className="w-8 h-8 rounded-lg bg-slate-900 text-white flex items-center justify-center shrink-0">
          <ParkingSquare className="w-4 h-4" />
        </div>
        <span className="font-display text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
          ParkEase
        </span>
      </div>

      <nav className="flex-1 p-3 space-y-5 overflow-y-auto">
        <div>
          <div className="px-3 mb-1.5 text-[11px] font-medium text-slate-400">Driver Workspace</div>
          <div className="space-y-0.5">
            <button
              type="button"
              onClick={() => navigate('explore')}
              className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-md text-xs font-medium transition-colors ${
                activeSection === 'explore'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <MapPin className="w-4 h-4 shrink-0" />
              <span className="whitespace-nowrap">Explore Parking</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (!user) {
                  setAuthModalMode('login');
                  setAuthModalOpen(true);
                  return;
                }
                navigate('bookings');
              }}
              className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-md text-xs font-medium transition-colors ${
                activeSection === 'bookings'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <CalendarClock className="w-4 h-4 shrink-0" />
              <span className="whitespace-nowrap">My Bookings</span>
            </button>

            {user && (
              <button
                type="button"
                onClick={() => navigate('profile')}
                className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-md text-xs font-medium transition-colors ${
                  activeSection === 'profile'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <UserCircle className="w-4 h-4 shrink-0" />
                <span className="whitespace-nowrap">Profile & Vehicle</span>
              </button>
            )}
          </div>
        </div>

        {(user?.role === 'owner' || user?.role === 'admin') && (
          <div>
            <div className="px-3 mb-1.5 text-[11px] font-medium text-slate-400">Parking Owner</div>
            <div className="space-y-0.5">
              <button
                type="button"
                onClick={() => navigate('owner-dashboard')}
                className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-md text-xs font-medium transition-colors ${
                  activeSection === 'owner-dashboard'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <LayoutDashboard className="w-4 h-4 shrink-0" />
                <span className="whitespace-nowrap">Owner Dashboard</span>
              </button>
              <button
                type="button"
                onClick={() => navigate('owner-locations')}
                className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-md text-xs font-medium transition-colors ${
                  activeSection === 'owner-locations'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Building2 className="w-4 h-4 shrink-0" />
                <span className="whitespace-nowrap">Facilities & Slots</span>
              </button>
              <button
                type="button"
                onClick={() => navigate('owner-bookings')}
                className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-md text-xs font-medium transition-colors ${
                  activeSection === 'owner-bookings'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <ClipboardList className="w-4 h-4 shrink-0" />
                <span className="whitespace-nowrap">Incoming Bookings</span>
              </button>
            </div>
          </div>
        )}

        {user?.role === 'admin' && (
          <div>
            <div className="px-3 mb-1.5 text-[11px] font-medium text-slate-400">Administration</div>
            <div className="space-y-0.5">
              <button
                type="button"
                onClick={() => navigate('admin-overview')}
                className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-md text-xs font-medium transition-colors ${
                  activeSection === 'admin-overview'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span className="whitespace-nowrap">Admin Overview</span>
              </button>
              <button
                type="button"
                onClick={() => navigate('admin-users')}
                className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-md text-xs font-medium transition-colors ${
                  activeSection === 'admin-users'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Users className="w-4 h-4 shrink-0" />
                <span className="whitespace-nowrap">Customers & Owners</span>
              </button>
              <button
                type="button"
                onClick={() => navigate('admin-locations')}
                className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-md text-xs font-medium transition-colors ${
                  activeSection === 'admin-locations'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Building2 className="w-4 h-4 shrink-0" />
                <span className="whitespace-nowrap">Manage Locations</span>
              </button>
              <button
                type="button"
                onClick={() => navigate('admin-bookings')}
                className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-md text-xs font-medium transition-colors ${
                  activeSection === 'admin-bookings'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <ClipboardList className="w-4 h-4 shrink-0" />
                <span className="whitespace-nowrap">All Bookings</span>
              </button>
              <button
                type="button"
                onClick={() => navigate('admin-activity')}
                className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-md text-xs font-medium transition-colors ${
                  activeSection === 'admin-activity'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Activity className="w-4 h-4 shrink-0" />
                <span className="whitespace-nowrap">System Activity</span>
              </button>
            </div>
          </div>
        )}
      </nav>

      <div className="p-3 border-t border-slate-200 space-y-2 shrink-0">
        {user ? (
          <div className="px-2 py-1.5">
            <div className="text-xs font-semibold text-slate-900 truncate">{user.name}</div>
            <div className="text-[11px] text-slate-500 truncate">
              {user.role === 'owner' ? 'Parking Owner' : user.role === 'admin' ? 'Administrator' : 'Customer'} ·{' '}
              {user.email}
            </div>
            <button
              type="button"
              onClick={handleSignOut}
              className="mt-2.5 w-full inline-flex items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        ) : (
          <div className="space-y-1.5">
            <button
              type="button"
              onClick={() => {
                setAuthModalMode('register');
                setAuthModalOpen(true);
                setMobileMenuOpen(false);
              }}
              className="w-full rounded-md bg-blue-600 px-3 py-2 text-xs font-medium text-white hover:bg-blue-700 transition-colors"
            >
              Create Account
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthModalMode('admin');
                setAuthModalOpen(true);
                setMobileMenuOpen(false);
              }}
              className="w-full rounded-md border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 transition-colors"
            >
              Admin Portal
            </button>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block shrink-0 sticky top-0 h-screen">{sidebarContent}</aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-900/40" onClick={() => setMobileMenuOpen(false)} />
          <div className="relative z-50 h-full">{sidebarContent}</div>
          <button
            type="button"
            aria-label="Close navigation"
            onClick={() => setMobileMenuOpen(false)}
            className="relative z-50 m-3 p-2 h-9 w-9 rounded-md bg-white text-slate-900 shadow-md flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-8 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation"
              className="lg:hidden p-2 rounded-md border border-slate-200 text-slate-700 hover:bg-slate-50"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 text-sm truncate">
              <span className="font-semibold text-slate-900">ParkEase</span>
              <span className="text-slate-300">/</span>
              <span className="text-slate-600 truncate">{sectionLabels[activeSection]}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {user ? (
              <button
                type="button"
                onClick={() => navigate('profile')}
                className="rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0"
              >
                {user.name} · {user.role === 'owner' ? 'Owner' : user.role === 'admin' ? 'Admin' : 'Customer'}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setAuthModalMode('login');
                  setAuthModalOpen(true);
                }}
                className="rounded-md bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
              >
                Sign In
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1320px] w-full mx-auto">
          {activeSection === 'explore' && (
            <ExploreParkingView
              locations={locations}
              loading={locationsLoading}
              startTime={startTime}
              endTime={endTime}
              searchQuery={searchQuery}
              slotType={slotType}
              cityFilter={cityFilter}
              fallbackNearby={fallbackNearby}
              onSearchQueryChange={(val) => {
                setSearchQuery(val);
                if (!val.trim()) setNearCoords(null);
              }}
              onNearCoordsChange={setNearCoords}
              onSlotTypeChange={setSlotType}
              onCityFilterChange={setCityFilter}
              onWindowChange={(s, e) => {
                setStartTime(s);
                setEndTime(e);
              }}
              onResetFilters={() => {
                setSearchQuery('');
                setSlotType('all');
                setCityFilter('all');
                setNearCoords(null);
              }}
              onOpenBooking={(loc) => {
                setResumingBooking(null);
                setBookingTargetLoc(loc);
              }}
            />
          )}

          {activeSection === 'bookings' && user && (
            <CustomerBookingsView
              bookings={customerBookings}
              loading={bookingsLoading}
              onRefresh={() => {
                loadCustomerBookings();
                loadLocations();
              }}
              onResumePayment={handleResumeBookingPayment}
              onExplore={() => navigate('explore')}
            />
          )}

          {activeSection === 'profile' && user && (
            <CustomerProfileView user={user} onUserUpdated={(updated) => setUser(updated)} />
          )}

          {(activeSection === 'owner-dashboard' ||
            activeSection === 'owner-locations' ||
            activeSection === 'owner-bookings') &&
            (user?.role === 'owner' || user?.role === 'admin') && (
              <OwnerViews activeSection={activeSection} />
            )}

          {(activeSection === 'admin-overview' ||
            activeSection === 'admin-users' ||
            activeSection === 'admin-locations' ||
            activeSection === 'admin-bookings' ||
            activeSection === 'admin-activity') &&
            user?.role === 'admin' && <AdminViews activeSection={activeSection} />}
        </main>
      </div>

      {authModalOpen && (
        <AuthModal
          initialMode={authModalMode}
          onClose={() => setAuthModalOpen(false)}
          onAuthenticated={handleAuthenticated}
        />
      )}

      {bookingTargetLoc && (
        <BookingModal
          location={bookingTargetLoc}
          initialStartTime={startTime}
          initialEndTime={endTime}
          existingBooking={resumingBooking}
          user={user}
          onRequireAuth={() => {
            setAuthModalMode('login');
            setAuthModalOpen(true);
          }}
          onClose={() => {
            setBookingTargetLoc(null);
            setResumingBooking(null);
          }}
          onBookingCompleted={() => {
            loadLocations();
            loadCustomerBookings();
          }}
        />
      )}
    </div>
  );
}
