export type UserRole = 'customer' | 'owner' | 'admin';

export interface User {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  phone: string;
  vehicle_plate: string;
  vehicle_model: string;
  status: 'active' | 'suspended';
  created_at: string;
  booking_count?: number;
  location_count?: number;
}

export interface ParkingLocation {
  id: string;
  owner_id: string;
  owner_name?: string;
  owner_email?: string;
  name: string;
  address: string;
  city: string;
  description: string;
  latitude: number;
  longitude: number;
  price_per_hour: number;
  image_url: string;
  image_urls?: string[];
  amenities: string[];
  open_hours: string;
  vehicle_types?: string;
  is_active: boolean;
  is_demo?: boolean;
  approval_status: 'approved' | 'pending' | 'rejected' | 'suspended';
  total_slots: number;
  available_slots: number;
  booked_slots?: number;
  available_ev_slots?: number;
  available_covered_slots?: number;
  has_ev?: boolean;
  has_covered?: boolean;
  distance_km?: number;
  is_saved?: boolean;
  recommendation_score?: number;
  recommendation_reason?: string;
  recommendation_reasons?: string[];
  recommendation_label?: string;
  created_at: string;
  updated_at: string;
}

export interface SlotBookingBrief {
  booking_ref: string;
  start_time: string;
  end_time: string;
  status: string;
  vehicle_plate: string;
}

export interface ParkingSlot {
  id: string;
  location_id: string;
  slot_code: string;
  floor: string;
  slot_type: 'standard' | 'compact' | 'ev' | 'accessible' | 'covered';
  hourly_rate: number;
  status: 'available' | 'maintenance' | 'disabled';
  is_booked_in_window?: boolean;
  is_occupied_now?: boolean;
  is_available_in_window?: boolean;
  display_status?: 'available' | 'booked' | 'occupied' | 'maintenance' | 'disabled';
  blocking_booking?: SlotBookingBrief | null;
  upcoming_booking?: SlotBookingBrief | null;
  created_at: string;
}

export interface Booking {
  id: string;
  booking_ref: string;
  customer_id: string;
  customer_name?: string;
  customer_email?: string;
  owner_name?: string;
  owner_email?: string;
  location_id: string;
  location_name?: string;
  location_address?: string;
  location_city?: string;
  slot_id: string;
  slot_code?: string;
  floor?: string;
  slot_type?: string;
  vehicle_plate: string;
  start_time: string;
  end_time: string;
  hours: number;
  base_amount: number;
  service_fee: number;
  total_amount: number;
  status: 'pending_payment' | 'confirmed' | 'active' | 'completed' | 'cancelled';
  payment_status: 'pending' | 'success' | 'failed' | 'refunded';
  payment_method: 'card' | 'upi' | 'wallet';
  transaction_id: string;
  created_at: string;
  updated_at: string;
}

export interface AppNotification {
  id: string;
  user_id: string;
  title: string;
  message: string;
  type: 'booking_created' | 'booking_confirmed' | 'booking_cancelled' | 'payment_update' | 'facility_status';
  booking_id: string;
  is_read: boolean;
  created_at: string;
}

export interface RevenuePoint {
  date: string;
  amount: number;
}

export interface ActivityLog {
  id: string;
  actor_id: string;
  actor_name: string;
  actor_role: string;
  action: string;
  entity_type: string;
  entity_id: string;
  details: string;
  created_at: string;
}

export interface OwnerDashboardData {
  stats: {
    totalLocations: number;
    totalSlots: number;
    availableSlots: number;
    occupancyRate: number;
    activeBookings: number;
    totalBookings: number;
    totalEarnings: number;
    unreadNotifications?: number;
  };
  revenueSeries: RevenuePoint[];
  locations: ParkingLocation[];
  bookings: Booking[];
}

export interface AdminOverviewData {
  stats: {
    customersCount: number;
    ownersCount: number;
    activeUsersCount?: number;
    suspendedUsersCount?: number;
    locationsCount: number;
    approvedLocationsCount?: number;
    pendingLocationsCount?: number;
    rejectedLocationsCount?: number;
    suspendedLocationsCount?: number;
    totalSlots: number;
    totalBookings: number;
    activeBookings?: number;
    confirmedBookings: number;
    grossRevenue: number;
    platformFees: number;
  };
  statusCounts?: {
    confirmed: number;
    active: number;
    pending_payment: number;
    completed: number;
    cancelled: number;
  };
  revenueSeries: RevenuePoint[];
  locationRevenue: Array<{ name: string; amount: number }>;
  recentActivity: ActivityLog[];
}

export interface CopilotChatResponse {
  reply: string;
  matchedFacilities: ParkingLocation[];
  followUpSuggestions: string[];
  window: { startTime: string; endTime: string };
  model: string;
  groundedFacilityCount: number;
}

export interface CopilotMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  timestamp: string;
  matchedFacilities?: ParkingLocation[];
  followUpSuggestions?: string[];
  error?: boolean;
}

