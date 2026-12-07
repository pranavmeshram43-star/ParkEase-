import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion, MotionConfig } from 'motion/react';
import {
  MapPin,
  CalendarClock,
  LayoutDashboard,
  Building2,
  ClipboardList,
  Users,
  ShieldCheck,
  BarChart3,
  Settings,
  LogOut,
  Menu,
  X,
  Bell,
  UserCircle,
  Grid2x2,
  AlertCircle,
} from 'lucide-react';
import { apiFetch, setAuthToken } from './lib/api';
import { AuthModal } from './components/AuthModal';
import { BookingModal } from './components/BookingModal';
import { NotificationBell } from './components/NotificationBell';
import { ExploreParkingView, CustomerBookingsView } from './components/CustomerViews';
import { OwnerViews, type OwnerSection } from './components/OwnerViews';
import { AdminViews } from './components/AdminViews';
import { AdminLoginView } from './components/AdminLoginView';
import { FloatingCopilot } from './components/FloatingCopilot';
import { ParkEaseLogo } from './components/ParkEaseLogo';
import type { AppNotification, Booking, ParkingLocation, User } from './types';

type NavSection =
  | 'explore'
  | 'customer-dashboard'
  | 'customer-bookings'
  | 'customer-profile'
  | 'customer-notifications'
  | OwnerSection
  | 'admin-login'
  | 'admin-overview'
  | 'admin-users'
  | 'admin-locations'
  | 'admin-bookings'
  | 'admin-analytics'
  | 'admin-settings';

const ROUTE_PATHS: Record<NavSection, string> = {
  explore: '/explore',
  'customer-dashboard': '/customer/dashboard',
  'customer-bookings': '/customer/bookings',
  'customer-profile': '/customer/profile',
  'customer-notifications': '/customer/notifications',
  'owner-dashboard': '/owner/dashboard',
  'owner-locations': '/owner/facilities',
  'owner-slots': '/owner/slots',
  'owner-bookings': '/owner/bookings',
  'owner-notifications': '/owner/notifications',
  'owner-profile': '/owner/profile',
  'admin-login': '/admin',
  'admin-overview': '/admin/dashboard',
  'admin-users': '/admin/users',
  'admin-locations': '/admin/approvals',
  'admin-bookings': '/admin/bookings',
  'admin-analytics': '/admin/analytics',
  'admin-settings': '/admin/settings',
};

function isAdminPath(pathname: string): boolean {
  const normalized = pathname.replace(/\/+$/, '') || '/';
  return normalized === '/admin' || normalized.startsWith('/admin/');
}

function pathToSection(pathname: string): NavSection {
  const normalized = pathname.replace(/\/+$/, '') || '/';
  if (normalized === '/' || normalized === '/explore') return 'explore';
  if (normalized === '/admin' || normalized === '/admin/login') return 'admin-login';
  const entry = Object.entries(ROUTE_PATHS).find(([, path]) => path === normalized);
  if (entry) return entry[0] as NavSection;
  if (normalized.startsWith('/admin/')) return 'admin-overview';
  return 'explore';
}

function defaultSectionForUser(u: User | null): NavSection {
  if (!u) return 'explore';
  if (u.role === 'owner') return 'owner-dashboard';
  if (u.role === 'admin') return 'admin-overview';
  return 'customer-dashboard';
}

function isSectionAllowedForUser(section: NavSection, u: User | null): boolean {
  if (!u) return section === 'explore' || section === 'admin-login';
  if (u.role === 'customer') {
    return (
      section === 'explore' ||
      section === 'customer-dashboard' ||
      section === 'customer-bookings' ||
      section === 'customer-profile' ||
      section === 'customer-notifications'
    );
  }
  if (u.role === 'owner') {
    return (
      section === 'owner-dashboard' ||
      section === 'owner-locations' ||
      section === 'owner-slots' ||
      section === 'owner-bookings' ||
      section === 'owner-notifications' ||
      section === 'owner-profile'
    );
  }
  if (u.role === 'admin') {
    return (
      section === 'admin-overview' ||
      section === 'admin-users' ||
      section === 'admin-locations' ||
      section === 'admin-bookings' ||
      section === 'admin-analytics' ||
      section === 'admin-settings'
    );
  }
  return false;
}

function defaultWindow() {
  const start = new Date(Date.now() + 20 * 60 * 1000);
  start.setSeconds(0, 0);
  const end = new Date(start.getTime() + 2 * 60 * 60 * 1000);
  return { startIso: start.toISOString(), endIso: end.toISOString() };
}

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [activeSection, setActiveSection] = useState<NavSection>('explore');
  const [customerInitialTab, setCustomerInitialTab] = useState<
    'all' | 'upcoming' | 'history' | 'saved' | 'payments' | 'profile' | 'notifications'
  >('all');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [routeAccessError, setRouteAccessError] = useState('');
  const [copilotOpen, setCopilotOpen] = useState(false);
  const [copilotMinimized, setCopilotMinimized] = useState(false);

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<'login' | 'register' | 'admin'>('login');
  const [authInitialRole, setAuthInitialRole] = useState<'customer' | 'owner'>('customer');

  // Explore state (Nagpur only)
  const initialWin = defaultWindow();
  const [startTime, setStartTime] = useState(initialWin.startIso);
  const [endTime, setEndTime] = useState(initialWin.endIso);
  const [searchQuery, setSearchQuery] = useState('');
  const [nearCoords, setNearCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [fallbackNearby, setFallbackNearby] = useState(false);
  const [slotType, setSlotType] = useState('all');
  const [cityFilter, setCityFilter] = useState('all');
  const [vehicleTypeFilter, setVehicleTypeFilter] = useState('all');
  const [maxBudget, setMaxBudget] = useState('');
  const [evRequired, setEvRequired] = useState(false);
  const [coveredRequired, setCoveredRequired] = useState(false);
  const [locations, setLocations] = useState<ParkingLocation[]>([]);
  const [locationsLoading, setLocationsLoading] = useState(true);
  const [recommendations, setRecommendations] = useState<ParkingLocation[]>([]);
  const [recommendationsLoading, setRecommendationsLoading] = useState(true);
  const [totalRecommendedEligible, setTotalRecommendedEligible] = useState(0);

  // Customer bookings, saved locations & notifications state
  const [customerBookings, setCustomerBookings] = useState<Booking[]>([]);
  const [bookingsLoading, setBookingsLoading] = useState(false);
  const [savedLocations, setSavedLocations] = useState<ParkingLocation[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [unreadNotifications, setUnreadNotifications] = useState(0);

  // Booking / Payment modal state
  const [bookingTargetLoc, setBookingTargetLoc] = useState<ParkingLocation | null>(null);
  const [resumingBooking, setResumingBooking] = useState<Booking | null>(null);

  const navigate = useCallback(
    (
      section: NavSection,
      custTab?: 'all' | 'upcoming' | 'history' | 'saved' | 'payments' | 'profile' | 'notifications',
      replace = false,
      overrideUser?: User | null,
    ) => {
      const effectiveUser = overrideUser !== undefined ? overrideUser : user;
      const safeSection = isSectionAllowedForUser(section, effectiveUser)
        ? section
        : defaultSectionForUser(effectiveUser);

      if (custTab) setCustomerInitialTab(custTab);
      else if (safeSection === 'customer-dashboard') setCustomerInitialTab('all');
      else if (safeSection === 'customer-bookings') setCustomerInitialTab('upcoming');
      else if (safeSection === 'customer-profile') setCustomerInitialTab('profile');
      else if (safeSection === 'customer-notifications') setCustomerInitialTab('notifications');

      setActiveSection(safeSection);
      setMobileMenuOpen(false);

      const targetPath = safeSection === 'explore' ? '/' : ROUTE_PATHS[safeSection];
      if (window.location.pathname !== targetPath) {
        if (replace) {
          window.history.replaceState({ section: safeSection }, '', targetPath);
        } else {
          window.history.pushState({ section: safeSection }, '', targetPath);
        }
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [user],
  );

  // Enforce strict URL & Back-button route guard
  useEffect(() => {
    const syncFromLocation = () => {
      const currentPath = window.location.pathname;
      const normalizedPath = currentPath.replace(/\/+$/, '') || '/';
      if (normalizedPath === '/copilot') {
        const safe = defaultSectionForUser(user);
        const safePath = safe === 'explore' ? '/' : ROUTE_PATHS[safe];
        window.history.replaceState({ section: safe }, '', safePath);
        setActiveSection(safe);
        setCopilotOpen(true);
        setCopilotMinimized(false);
        return;
      }

      const parsed = pathToSection(currentPath);

      if (isAdminPath(currentPath)) {
        if (!user) {
          if (currentPath !== '/admin') {
            window.history.replaceState({ section: 'admin-login' }, '', '/admin');
          }
          setActiveSection('admin-login');
          return;
        }
        if (user.role !== 'admin') {
          setRouteAccessError('Access denied: Administrator authorization is required to view the Admin Portal.');
          const safe = defaultSectionForUser(user);
          const safePath = safe === 'explore' ? '/' : ROUTE_PATHS[safe];
          window.history.replaceState({ section: safe }, '', safePath);
          setActiveSection(safe);
          return;
        }
        if (parsed === 'admin-login') {
          window.history.replaceState({ section: 'admin-overview' }, '', ROUTE_PATHS['admin-overview']);
          setActiveSection('admin-overview');
          return;
        }
      }

      if (!isSectionAllowedForUser(parsed, user)) {
        const safe = defaultSectionForUser(user);
        const safePath = safe === 'explore' ? '/' : ROUTE_PATHS[safe];
        window.history.replaceState({ section: safe }, '', safePath);
        setActiveSection(safe);
        return;
      }

      if (parsed === 'customer-dashboard') setCustomerInitialTab('all');
      else if (parsed === 'customer-bookings') setCustomerInitialTab('upcoming');
      else if (parsed === 'customer-profile') setCustomerInitialTab('profile');
      else if (parsed === 'customer-notifications') setCustomerInitialTab('notifications');
      setActiveSection(parsed);
    };

    syncFromLocation();
    window.addEventListener('popstate', syncFromLocation);
    return () => window.removeEventListener('popstate', syncFromLocation);
  }, [user, navigate]);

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
      if (vehicleTypeFilter !== 'all') params.set('vehicleType', vehicleTypeFilter);
      if (maxBudget.trim() && Number(maxBudget) > 0) params.set('maxPrice', maxBudget.trim());
      if (evRequired) params.set('evRequired', 'true');
      if (coveredRequired) params.set('coveredRequired', 'true');
      if (nearCoords) {
        params.set('nearLat', String(nearCoords.lat));
        params.set('nearLng', String(nearCoords.lng));
      }

      const res = await apiFetch<{ locations?: ParkingLocation[]; fallbackNearby?: boolean }>(
        `/api/locations?${params.toString()}`,
      );
      setLocations(Array.isArray(res?.locations) ? res.locations : []);
      setFallbackNearby(Boolean(res?.fallbackNearby));
    } catch {
      setLocations([]);
      setFallbackNearby(false);
    } finally {
      setLocationsLoading(false);
    }
  }, [startTime, endTime, searchQuery, slotType, cityFilter, vehicleTypeFilter, maxBudget, evRequired, coveredRequired, nearCoords]);

  const loadRecommendations = useCallback(async () => {
    setRecommendationsLoading(true);
    try {
      const params = new URLSearchParams({
        startTime,
        endTime,
        limit: '6',
      });
      if (searchQuery.trim()) params.set('q', searchQuery.trim());
      if (slotType !== 'all') params.set('slotType', slotType);
      if (cityFilter !== 'all') params.set('city', cityFilter);
      if (vehicleTypeFilter !== 'all') params.set('vehicleType', vehicleTypeFilter);
      if (maxBudget.trim() && Number(maxBudget) > 0) params.set('maxBudget', maxBudget.trim());
      if (evRequired) params.set('evRequired', 'true');
      if (coveredRequired) params.set('coveredRequired', 'true');
      if (nearCoords) {
        params.set('nearLat', String(nearCoords.lat));
        params.set('nearLng', String(nearCoords.lng));
      }

      const res = await apiFetch<{ recommendations?: ParkingLocation[]; totalEligible?: number }>(
        `/api/recommendations?${params.toString()}`,
      );
      setRecommendations(Array.isArray(res?.recommendations) ? res.recommendations : []);
      setTotalRecommendedEligible(Number(res?.totalEligible || 0));
    } catch {
      setRecommendations([]);
      setTotalRecommendedEligible(0);
    } finally {
      setRecommendationsLoading(false);
    }
  }, [startTime, endTime, searchQuery, slotType, cityFilter, vehicleTypeFilter, maxBudget, evRequired, coveredRequired, nearCoords]);

  const loadCustomerBookings = useCallback(async () => {
    if (!user || user.role !== 'customer') {
      setCustomerBookings([]);
      return;
    }
    setBookingsLoading(true);
    try {
      const res = await apiFetch<{ bookings?: Booking[] }>('/api/bookings');
      setCustomerBookings(Array.isArray(res?.bookings) ? res.bookings : []);
    } catch {
      setCustomerBookings([]);
    } finally {
      setBookingsLoading(false);
    }
  }, [user]);

  const loadSavedLocations = useCallback(async () => {
    if (!user || user.role !== 'customer') {
      setSavedLocations([]);
      return;
    }
    try {
      const res = await apiFetch<{ locations?: ParkingLocation[] }>('/api/saved-locations');
      setSavedLocations(Array.isArray(res?.locations) ? res.locations : []);
    } catch {
      setSavedLocations([]);
    }
  }, [user]);

  const loadNotifications = useCallback(async () => {
    if (!user) {
      setNotifications([]);
      setUnreadNotifications(0);
      return;
    }
    try {
      const res = await apiFetch<{ notifications?: AppNotification[]; unreadCount?: number }>('/api/notifications');
      setNotifications(Array.isArray(res?.notifications) ? res.notifications : []);
      setUnreadNotifications(Number(res?.unreadCount || 0));
    } catch {
      setNotifications([]);
      setUnreadNotifications(0);
    }
  }, [user]);

  useEffect(() => {
    loadLocations();
  }, [loadLocations]);

  useEffect(() => {
    loadRecommendations();
  }, [loadRecommendations]);

  useEffect(() => {
    loadCustomerBookings();
    loadSavedLocations();
    loadNotifications();
  }, [loadCustomerBookings, loadSavedLocations, loadNotifications]);

  function handleAuthenticated(token: string, authedUser: User) {
    setRouteAccessError('');
    setAuthToken(token);
    setUser(authedUser);
    setAuthModalOpen(false);
    if (authedUser.role === 'owner') {
      setBookingTargetLoc(null);
      setResumingBooking(null);
      navigate('owner-dashboard', undefined, true, authedUser);
    } else if (authedUser.role === 'admin') {
      setBookingTargetLoc(null);
      setResumingBooking(null);
      navigate('admin-overview', undefined, true, authedUser);
    } else {
      navigate('customer-dashboard', 'all', true, authedUser);
    }
  }

  function handleSignOut() {
    setRouteAccessError('');
    setAuthToken(null);
    setUser(null);
    setCustomerBookings([]);
    setSavedLocations([]);
    setNotifications([]);
    setUnreadNotifications(0);
    setBookingTargetLoc(null);
    setResumingBooking(null);
    setMobileMenuOpen(false);
    setCopilotOpen(false);
    setCopilotMinimized(false);
    setActiveSection('explore');
    window.history.replaceState({}, '', '/');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function handleToggleSave(locationId: string) {
    if (!user) {
      setAuthInitialRole('customer');
      setAuthModalMode('login');
      setAuthModalOpen(true);
      return;
    }
    if (user.role !== 'customer') return;
    const isSaved = savedLocations.some((l) => l.id === locationId);
    try {
      if (isSaved) {
        await apiFetch(`/api/saved-locations/${locationId}`, { method: 'DELETE' });
      } else {
        await apiFetch(`/api/saved-locations/${locationId}`, { method: 'POST' });
      }
      await Promise.all([loadSavedLocations(), loadLocations()]);
    } catch {
      // ignore toggle failure
    }
  }

  function handleResumeBookingPayment(booking: Booking) {
    const matchedLoc = locations.find((l) => l.id === booking.location_id) || {
      id: booking.location_id,
      owner_id: '',
      name: booking.location_name || 'Nagpur Parking Facility',
      address: booking.location_address || '',
      city: booking.location_city || 'Nagpur, Maharashtra',
      description: '',
      latitude: 21.1458,
      longitude: 79.0802,
      price_per_hour: booking.base_amount / Math.max(booking.hours, 1),
      image_url: '',
      image_urls: [],
      amenities: [],
      open_hours: '24/7',
      vehicle_types: '2W & 4W',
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

  const savedIds = new Set(savedLocations.map((l) => l.id));
  const isCustomerSection =
    activeSection === 'customer-dashboard' ||
    activeSection === 'customer-bookings' ||
    activeSection === 'customer-profile' ||
    activeSection === 'customer-notifications';
  const isOwnerSection =
    activeSection === 'owner-dashboard' ||
    activeSection === 'owner-locations' ||
    activeSection === 'owner-slots' ||
    activeSection === 'owner-bookings' ||
    activeSection === 'owner-notifications' ||
    activeSection === 'owner-profile';
  const isAdminSection =
    activeSection === 'admin-overview' ||
    activeSection === 'admin-users' ||
    activeSection === 'admin-locations' ||
    activeSection === 'admin-bookings' ||
    activeSection === 'admin-analytics' ||
    activeSection === 'admin-settings';

  const navLinkCls = (isActive: boolean) =>
    `btn-micro inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
      isActive
        ? 'bg-[#F28C28] text-[#093C2D]'
        : 'text-[#FFFFFF]/90 hover:text-[#FFFFFF] hover:bg-[#FFFFFF]/12'
    }`;

  const bottomNavItems: Array<{ id: NavSection; label: string; icon: typeof MapPin }> = !user
    ? []
    : user.role === 'customer'
      ? [
          { id: 'explore', label: 'Explore', icon: MapPin },
          { id: 'customer-dashboard', label: 'Dashboard', icon: LayoutDashboard },
          { id: 'customer-bookings', label: 'Bookings', icon: CalendarClock },
        ]
      : user.role === 'owner'
        ? [
            { id: 'owner-dashboard', label: 'Dashboard', icon: LayoutDashboard },
            { id: 'owner-locations', label: 'Facilities', icon: Building2 },
            { id: 'owner-slots', label: 'Slots', icon: Grid2x2 },
            { id: 'owner-bookings', label: 'Bookings', icon: ClipboardList },
          ]
        : [
            { id: 'admin-overview', label: 'Overview', icon: ShieldCheck },
            { id: 'admin-users', label: 'Users', icon: Users },
            { id: 'admin-locations', label: 'Approvals', icon: Building2 },
            { id: 'admin-bookings', label: 'Bookings', icon: ClipboardList },
          ];

  const showMobileBottomNav = Boolean(user) && bottomNavItems.length > 0;

  return (
    <MotionConfig reducedMotion="user">
      <div className={`min-h-screen flex flex-col bg-[#FFFFFF] text-[#093C2D] ${showMobileBottomNav ? 'pb-24 lg:pb-12' : 'pb-12'}`}>
        {/* Emerald Navigation Bar */}
        <header className="sticky top-0 z-30 bg-[#0F5C45] text-[#FFFFFF] border-b border-[#FFFFFF]/15 shadow-sm">
          <div className="max-w-[1360px] mx-auto h-16 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
            {/* Brand Logo */}
            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Open navigation"
                className="btn-micro lg:hidden p-2 rounded-lg border border-[#FFFFFF]/25 text-[#FFFFFF] hover:bg-[#FFFFFF]/10 cursor-pointer"
              >
                <Menu className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => navigate(defaultSectionForUser(user))}
                aria-label="ParkEase Home"
                className="btn-micro group flex items-center cursor-pointer"
              >
                <ParkEaseLogo variant="icon" theme="on-emerald" size="sm" className="sm:hidden" />
                <ParkEaseLogo variant="horizontal" theme="on-emerald" size="md" className="hidden sm:inline-flex" />
              </button>
            </div>

            {/* Center Role-Strict Links */}
            {!user && (
              <nav className="hidden lg:flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => navigate('explore')}
                  className={navLinkCls(activeSection === 'explore')}
                >
                  Explore Parking
                </button>
              </nav>
            )}

            {user?.role === 'customer' && (
              <nav className="hidden lg:flex items-center gap-1.5 overflow-x-auto">
                <button
                  type="button"
                  onClick={() => navigate('explore')}
                  className={navLinkCls(activeSection === 'explore')}
                >
                  Explore Parking
                </button>
                <button
                  type="button"
                  onClick={() => navigate('customer-dashboard', 'all')}
                  className={navLinkCls(activeSection === 'customer-dashboard')}
                >
                  Customer Dashboard
                </button>
                <button
                  type="button"
                  onClick={() => navigate('customer-bookings', 'upcoming')}
                  className={navLinkCls(activeSection === 'customer-bookings')}
                >
                  My Bookings
                </button>
                <button
                  type="button"
                  onClick={() => navigate('customer-profile', 'profile')}
                  className={navLinkCls(activeSection === 'customer-profile')}
                >
                  Profile
                </button>
                <button
                  type="button"
                  onClick={() => navigate('customer-notifications', 'notifications')}
                  className={navLinkCls(activeSection === 'customer-notifications')}
                >
                  Notifications{unreadNotifications > 0 ? ` (${unreadNotifications})` : ''}
                </button>
              </nav>
            )}

            {user?.role === 'owner' && (
              <nav className="hidden lg:flex items-center gap-1.5 overflow-x-auto">
                <button
                  type="button"
                  onClick={() => navigate('owner-dashboard')}
                  className={navLinkCls(activeSection === 'owner-dashboard')}
                >
                  Owner Dashboard
                </button>
                <button
                  type="button"
                  onClick={() => navigate('owner-locations')}
                  className={navLinkCls(activeSection === 'owner-locations')}
                >
                  My Parking Facilities
                </button>
                <button
                  type="button"
                  onClick={() => navigate('owner-slots')}
                  className={navLinkCls(activeSection === 'owner-slots')}
                >
                  Manage Slots
                </button>
                <button
                  type="button"
                  onClick={() => navigate('owner-bookings')}
                  className={navLinkCls(activeSection === 'owner-bookings')}
                >
                  Bookings
                </button>
                <button
                  type="button"
                  onClick={() => navigate('owner-notifications')}
                  className={navLinkCls(activeSection === 'owner-notifications')}
                >
                  Notifications{unreadNotifications > 0 ? ` (${unreadNotifications})` : ''}
                </button>
                <button
                  type="button"
                  onClick={() => navigate('owner-profile')}
                  className={navLinkCls(activeSection === 'owner-profile')}
                >
                  Profile
                </button>
              </nav>
            )}

            {user?.role === 'admin' && (
              <nav className="hidden lg:flex items-center gap-1.5 overflow-x-auto">
                <button
                  type="button"
                  onClick={() => navigate('admin-overview')}
                  className={navLinkCls(activeSection === 'admin-overview')}
                >
                  Admin Dashboard
                </button>
                <button
                  type="button"
                  onClick={() => navigate('admin-users')}
                  className={navLinkCls(activeSection === 'admin-users')}
                >
                  User Management
                </button>
                <button
                  type="button"
                  onClick={() => navigate('admin-locations')}
                  className={navLinkCls(activeSection === 'admin-locations')}
                >
                  Parking Approval
                </button>
                <button
                  type="button"
                  onClick={() => navigate('admin-bookings')}
                  className={navLinkCls(activeSection === 'admin-bookings')}
                >
                  All Bookings
                </button>
                <button
                  type="button"
                  onClick={() => navigate('admin-analytics')}
                  className={navLinkCls(activeSection === 'admin-analytics')}
                >
                  Analytics
                </button>
                <button
                  type="button"
                  onClick={() => navigate('admin-settings')}
                  className={navLinkCls(activeSection === 'admin-settings')}
                >
                  System Settings
                </button>
              </nav>
            )}

            {/* Right Zone */}
            <div className="flex items-center gap-2.5 shrink-0">
              {!user ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setAuthInitialRole('customer');
                      setAuthModalMode('login');
                      setAuthModalOpen(true);
                    }}
                    className="btn-micro rounded-xl border border-[#FFFFFF]/35 px-3.5 py-2 text-xs font-semibold text-[#FFFFFF] hover:border-[#F28C28] hover:text-[#F28C28] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Sign In
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAuthInitialRole('customer');
                      setAuthModalMode('register');
                      setAuthModalOpen(true);
                    }}
                    className="btn-micro rounded-xl tangerine-cta px-4 py-2 text-xs whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Create Account
                  </button>
                </>
              ) : (
                <>
                  {(user.role === 'customer' || user.role === 'owner') && (
                    <NotificationBell
                      unreadCount={unreadNotifications}
                      notifications={notifications}
                      onRefresh={loadNotifications}
                      onOpenAllTab={() => {
                        if (user.role === 'owner') {
                          navigate('owner-notifications');
                        } else {
                          navigate('customer-notifications', 'notifications');
                        }
                      }}
                    />
                  )}
                  <button
                    type="button"
                    onClick={handleSignOut}
                    className="btn-micro inline-flex items-center gap-1.5 rounded-xl border border-[#FFFFFF]/30 px-3 py-2 text-xs font-semibold text-[#FFFFFF] hover:bg-[#F28C28] hover:text-[#093C2D] hover:border-[#F28C28] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Logout</span>
                  </button>
                </>
              )}
            </div>
          </div>
        </header>

        {/* Role-Strict Mobile Drawer */}
        <AnimatePresence>
          {mobileMenuOpen && (
            <div className="fixed inset-0 z-50 lg:hidden flex">
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.2 }}
                className="fixed inset-0 bg-[#093C2D]/75 backdrop-blur-xs"
                onClick={() => setMobileMenuOpen(false)}
              />
              <motion.div
                initial={{ x: '-100%' }}
                animate={{ x: 0 }}
                exit={{ x: '-100%' }}
                transition={{ type: 'spring', stiffness: 320, damping: 32 }}
                className="relative z-50 w-72 h-full bg-[#093C2D] text-[#FFFFFF] border-r border-[#FFFFFF]/15 p-4 flex flex-col justify-between"
              >
                <div className="space-y-5">
                  <div className="flex items-center justify-between pb-3 border-b border-[#FFFFFF]/15">
                    <ParkEaseLogo variant="horizontal" theme="on-emerald" size="sm" showTagline />
                    <button
                      type="button"
                      aria-label="Close navigation"
                      onClick={() => setMobileMenuOpen(false)}
                      className="btn-micro p-1.5 rounded-lg text-[#FFFFFF]/75 hover:text-[#FFFFFF] cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                {!user && (
                  <div className="space-y-1.5">
                    <button
                      type="button"
                      onClick={() => navigate('explore')}
                      className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-semibold text-[#FFFFFF] hover:bg-[#FFFFFF]/10"
                    >
                      <MapPin className="w-4 h-4 text-[#F28C28]" />
                      <span>Explore Parking</span>
                    </button>
                  </div>
                )}

                {user?.role === 'customer' && (
                  <div className="space-y-1">
                    {[
                      { id: 'explore' as NavSection, label: 'Explore Parking', icon: MapPin },
                      { id: 'customer-dashboard' as NavSection, label: 'Customer Dashboard', icon: LayoutDashboard },
                      { id: 'customer-bookings' as NavSection, label: 'My Bookings', icon: CalendarClock },
                      { id: 'customer-profile' as NavSection, label: 'Profile', icon: UserCircle },
                      {
                        id: 'customer-notifications' as NavSection,
                        label: `Notifications${unreadNotifications > 0 ? ` (${unreadNotifications})` : ''}`,
                        icon: Bell,
                      },
                    ].map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => navigate(item.id)}
                        className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-semibold ${
                          activeSection === item.id ? 'bg-[#F28C28] text-[#093C2D]' : 'text-[#FFFFFF] hover:bg-[#FFFFFF]/10'
                        }`}
                      >
                        <item.icon className="w-4 h-4" />
                        <span>{item.label}</span>
                      </button>
                    ))}
                  </div>
                )}

                {user?.role === 'owner' && (
                  <div className="space-y-1">
                    {[
                      { id: 'owner-dashboard' as NavSection, label: 'Owner Dashboard', icon: LayoutDashboard },
                      { id: 'owner-locations' as NavSection, label: 'My Parking Facilities', icon: Building2 },
                      { id: 'owner-slots' as NavSection, label: 'Manage Slots', icon: Grid2x2 },
                      { id: 'owner-bookings' as NavSection, label: 'Bookings', icon: ClipboardList },
                      {
                        id: 'owner-notifications' as NavSection,
                        label: `Notifications${unreadNotifications > 0 ? ` (${unreadNotifications})` : ''}`,
                        icon: Bell,
                      },
                      { id: 'owner-profile' as NavSection, label: 'Profile', icon: UserCircle },
                    ].map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => navigate(item.id)}
                        className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-semibold ${
                          activeSection === item.id ? 'bg-[#F28C28] text-[#093C2D]' : 'text-[#FFFFFF] hover:bg-[#FFFFFF]/10'
                        }`}
                      >
                        <item.icon className="w-4 h-4" />
                        <span>{item.label}</span>
                      </button>
                    ))}
                  </div>
                )}

                {user?.role === 'admin' && (
                  <div className="space-y-1">
                    {[
                      { id: 'admin-overview' as NavSection, label: 'Admin Dashboard', icon: ShieldCheck },
                      { id: 'admin-users' as NavSection, label: 'User Management', icon: Users },
                      { id: 'admin-locations' as NavSection, label: 'Parking Approval', icon: Building2 },
                      { id: 'admin-bookings' as NavSection, label: 'All Bookings', icon: ClipboardList },
                      { id: 'admin-analytics' as NavSection, label: 'Analytics', icon: BarChart3 },
                      { id: 'admin-settings' as NavSection, label: 'System Settings', icon: Settings },
                    ].map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => navigate(item.id)}
                        className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-semibold ${
                          activeSection === item.id ? 'bg-[#F28C28] text-[#093C2D]' : 'text-[#FFFFFF] hover:bg-[#FFFFFF]/10'
                        }`}
                      >
                        <item.icon className="w-4 h-4" />
                        <span>{item.label}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {user ? (
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="w-full flex items-center justify-center gap-2 rounded-xl border border-[#F28C28] px-3 py-2.5 text-xs font-bold text-[#F28C28]"
                >
                  <LogOut className="w-4 h-4" />
                  <span>Logout</span>
                </button>
              ) : (
                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      setAuthInitialRole('customer');
                      setAuthModalMode('login');
                      setAuthModalOpen(true);
                    }}
                    className="w-full rounded-xl border border-[#FFFFFF]/30 px-3 py-2.5 text-xs font-semibold text-[#FFFFFF]"
                  >
                    Sign In
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      setAuthInitialRole('customer');
                      setAuthModalMode('register');
                      setAuthModalOpen(true);
                    }}
                    className="btn-micro w-full rounded-xl tangerine-cta px-3 py-2.5 text-xs"
                  >
                    Create Account
                  </button>
                </div>
              )}
              </motion.div>
            </div>
          )}
        </AnimatePresence>

        {/* Main Content */}
        <main className="flex-1 w-full max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
          <AnimatePresence>
            {routeAccessError && (
              <motion.div
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                className="mb-5 flex items-center justify-between gap-2 rounded-xl border border-[#F28C28] bg-[#FEF3E6] px-4 py-3 text-xs font-medium text-[#093C2D]"
              >
                <div className="flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 text-[#F28C28]" />
                  <span>{routeAccessError}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setRouteAccessError('')}
                  aria-label="Dismiss notice"
                  className="btn-micro text-[#093C2D]/70 hover:text-[#093C2D] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </motion.div>
            )}
          </AnimatePresence>

          {activeSection === 'admin-login' && !user && (
            <AdminLoginView
              onAuthenticated={handleAuthenticated}
              onBackToExplore={() => navigate('explore')}
            />
          )}

          {activeSection === 'explore' && (!user || user.role === 'customer') && (
            <ExploreParkingView
              locations={locations}
              recommendations={recommendations}
              recommendationsLoading={recommendationsLoading}
              totalRecommendedEligible={totalRecommendedEligible}
              loading={locationsLoading}
              startTime={startTime}
              endTime={endTime}
              searchQuery={searchQuery}
              slotType={slotType}
              cityFilter={cityFilter}
              vehicleTypeFilter={vehicleTypeFilter}
              maxBudget={maxBudget}
              evRequired={evRequired}
              coveredRequired={coveredRequired}
              fallbackNearby={fallbackNearby}
              savedIds={savedIds}
              onSearchQueryChange={(val) => {
                setSearchQuery(val);
                if (!val.trim()) setNearCoords(null);
              }}
              onNearCoordsChange={setNearCoords}
              onSlotTypeChange={setSlotType}
              onCityFilterChange={setCityFilter}
              onVehicleTypeFilterChange={setVehicleTypeFilter}
              onMaxBudgetChange={setMaxBudget}
              onEvRequiredChange={setEvRequired}
              onCoveredRequiredChange={setCoveredRequired}
              onWindowChange={(s, e) => {
                setStartTime(s);
                setEndTime(e);
              }}
              onResetFilters={() => {
                setSearchQuery('');
                setSlotType('all');
                setCityFilter('all');
                setVehicleTypeFilter('all');
                setMaxBudget('');
                setEvRequired(false);
                setCoveredRequired(false);
                setNearCoords(null);
              }}
              onOpenBooking={(loc) => {
                setResumingBooking(null);
                setBookingTargetLoc(loc);
              }}
              onToggleSave={handleToggleSave}
              onListFacilityClick={() => {
                setAuthInitialRole('owner');
                setAuthModalMode('register');
                setAuthModalOpen(true);
              }}
              onAdminPortalClick={!user ? () => navigate('admin-login') : undefined}
            />
          )}

          {isCustomerSection && user?.role === 'customer' && (
            <CustomerBookingsView
              user={user}
              bookings={customerBookings}
              savedLocations={savedLocations}
              notifications={notifications}
              loading={bookingsLoading}
              initialTab={customerInitialTab}
              onRefresh={() => {
                loadCustomerBookings();
                loadLocations();
                loadRecommendations();
                loadSavedLocations();
              }}
              onRefreshNotifications={loadNotifications}
              onToggleSave={handleToggleSave}
              onResumePayment={handleResumeBookingPayment}
              onOpenBooking={(loc) => {
                setResumingBooking(null);
                setBookingTargetLoc(loc);
              }}
              onUserUpdated={(updated) => setUser(updated)}
              onExplore={() => navigate('explore')}
            />
          )}

          {isOwnerSection && user?.role === 'owner' && (
            <OwnerViews
              activeSection={activeSection}
              user={user}
              notifications={notifications}
              onRefreshNotifications={loadNotifications}
              onUserUpdated={(updated) => setUser(updated)}
            />
          )}

          {isAdminSection && user?.role === 'admin' && <AdminViews activeSection={activeSection} />}
        </main>

        {/* Mobile Bottom Navigation Bar (without Copilot) */}
        {showMobileBottomNav && (
          <nav
            aria-label="Bottom navigation"
            className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-[#093C2D]/95 backdrop-blur-md border-t border-[#FFFFFF]/15 text-[#FFFFFF] shadow-lg pb-[env(safe-area-inset-bottom)]"
          >
            <div className="max-w-[1360px] mx-auto h-16 px-3 sm:px-6 flex items-center justify-around gap-2">
              {bottomNavItems.map((item) => {
                const isActive = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigate(item.id)}
                    className={`btn-micro flex flex-col items-center justify-center gap-1 px-3 py-1.5 rounded-xl text-[11px] font-semibold transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-[#F28C28] text-[#093C2D]'
                        : 'text-[#FFFFFF]/85 hover:text-[#FFFFFF] hover:bg-[#FFFFFF]/10'
                    }`}
                  >
                    <item.icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-[#093C2D]' : 'text-[#F28C28]'}`} />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          </nav>
        )}

        {/* Floating AI Copilot Launcher & Responsive Drawer */}
        <FloatingCopilot
          user={user}
          isOpen={copilotOpen}
          isMinimized={copilotMinimized}
          hasBottomNav={showMobileBottomNav}
          startTime={startTime}
          endTime={endTime}
          vehicleTypeFilter={vehicleTypeFilter}
          maxBudget={maxBudget}
          evRequired={evRequired}
          coveredRequired={coveredRequired}
          savedIds={savedIds}
          onOpen={() => {
            setCopilotOpen(true);
            setCopilotMinimized(false);
          }}
          onMinimize={() => {
            setCopilotOpen(true);
            setCopilotMinimized(true);
          }}
          onClose={() => {
            setCopilotOpen(false);
            setCopilotMinimized(false);
          }}
          onToggleSave={handleToggleSave}
          onOpenBooking={(loc) => {
            setResumingBooking(null);
            setBookingTargetLoc(loc);
          }}
          onRequireAuth={(mode = 'login') => {
            setAuthInitialRole('customer');
            setAuthModalMode(mode);
            setAuthModalOpen(true);
          }}
          onExplore={() => navigate('explore')}
        />

        <AnimatePresence>
          {authModalOpen && (
            <AuthModal
              initialMode={authModalMode}
              initialRegRole={authInitialRole}
              onClose={() => setAuthModalOpen(false)}
              onAuthenticated={handleAuthenticated}
              onOpenAdminLogin={() => navigate('admin-login')}
            />
          )}
        </AnimatePresence>

        <AnimatePresence>
          {bookingTargetLoc && (
            <BookingModal
              location={bookingTargetLoc}
              initialStartTime={startTime}
              initialEndTime={endTime}
              existingBooking={resumingBooking}
              user={user}
              onRequireAuth={() => {
                setAuthInitialRole('customer');
                setAuthModalMode('login');
                setAuthModalOpen(true);
              }}
              onClose={() => {
                setBookingTargetLoc(null);
                setResumingBooking(null);
              }}
              onBookingCompleted={() => {
                loadLocations();
                loadRecommendations();
                loadCustomerBookings();
                loadNotifications();
              }}
            />
          )}
        </AnimatePresence>
      </div>
    </MotionConfig>
  );
}
