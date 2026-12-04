import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

const dataDir = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const dbPath = path.join(dataDir, 'parkease.db');
export const db = new DatabaseSync(dbPath);

db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK(role IN ('customer', 'owner', 'admin')),
    phone TEXT NOT NULL DEFAULT '',
    vehicle_plate TEXT NOT NULL DEFAULT '',
    vehicle_model TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'suspended')),
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS system_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS parking_locations (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL REFERENCES users(id),
    name TEXT NOT NULL,
    address TEXT NOT NULL,
    city TEXT NOT NULL,
    description TEXT NOT NULL,
    latitude REAL NOT NULL,
    longitude REAL NOT NULL,
    price_per_hour REAL NOT NULL,
    image_url TEXT NOT NULL,
    amenities TEXT NOT NULL,
    open_hours TEXT NOT NULL DEFAULT '24/7',
    is_active INTEGER NOT NULL DEFAULT 1,
    approval_status TEXT NOT NULL DEFAULT 'approved' CHECK(approval_status IN ('approved', 'pending', 'suspended')),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS parking_slots (
    id TEXT PRIMARY KEY,
    location_id TEXT NOT NULL REFERENCES parking_locations(id) ON DELETE CASCADE,
    slot_code TEXT NOT NULL,
    floor TEXT NOT NULL DEFAULT 'Level 1',
    slot_type TEXT NOT NULL CHECK(slot_type IN ('standard', 'compact', 'ev', 'accessible', 'covered')),
    hourly_rate REAL NOT NULL,
    status TEXT NOT NULL DEFAULT 'available' CHECK(status IN ('available', 'maintenance', 'disabled')),
    created_at TEXT NOT NULL,
    UNIQUE(location_id, slot_code)
  );

  CREATE TABLE IF NOT EXISTS bookings (
    id TEXT PRIMARY KEY,
    booking_ref TEXT UNIQUE NOT NULL,
    customer_id TEXT NOT NULL REFERENCES users(id),
    location_id TEXT NOT NULL REFERENCES parking_locations(id),
    slot_id TEXT NOT NULL REFERENCES parking_slots(id),
    vehicle_plate TEXT NOT NULL,
    start_time TEXT NOT NULL,
    end_time TEXT NOT NULL,
    hours REAL NOT NULL,
    base_amount REAL NOT NULL,
    service_fee REAL NOT NULL,
    total_amount REAL NOT NULL,
    status TEXT NOT NULL CHECK(status IN ('pending_payment', 'confirmed', 'active', 'completed', 'cancelled')),
    payment_status TEXT NOT NULL CHECK(payment_status IN ('pending', 'success', 'failed', 'refunded')),
    payment_method TEXT NOT NULL DEFAULT 'upi',
    transaction_id TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS activity_logs (
    id TEXT PRIMARY KEY,
    actor_id TEXT NOT NULL,
    actor_name TEXT NOT NULL,
    actor_role TEXT NOT NULL,
    action TEXT NOT NULL,
    entity_type TEXT NOT NULL,
    entity_id TEXT NOT NULL,
    details TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
`);

export interface ActorInfo {
  id: string;
  name: string;
  role: string;
}

export function logActivity(
  actor: ActorInfo,
  action: string,
  entityType: string,
  entityId: string,
  details: string,
): void {
  const id = `log_${crypto.randomUUID().slice(0, 12)}`;
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO activity_logs (id, actor_id, actor_name, actor_role, action, entity_type, entity_id, details, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(id, actor.id, actor.name, actor.role, action, entityType, entityId, details, now);
}

interface SeedLocationDef {
  id: string;
  name: string;
  address: string;
  city: string;
  description: string;
  latitude: number;
  longitude: number;
  price_per_hour: number;
  image_url: string;
  amenities: string[];
  open_hours: string;
}

const INDIAN_LOCATIONS: SeedLocationDef[] = [
  // ---- 20 Nagpur, Maharashtra Facilities ----
  {
    id: 'loc_nagpur_wadi',
    name: 'Wadi Smart Transit Park',
    address: 'Wadi, Amravati Road (NH-53)',
    city: 'Nagpur, Maharashtra',
    description:
      '24/7 highway-adjacent smart parking hub in Wadi, Nagpur with EV fast chargers, FASTag boom barrier, and CCTV security.',
    latitude: 21.1535,
    longitude: 79.001,
    price_per_hour: 35,
    image_url: '/src/assets/images/real_nh6_toll_plaza.jpg',
    amenities: ['Solar Canopy', 'EV Charging', '24/7 CCTV', 'FASTag Entry'],
    open_hours: '24/7',
  },
  {
    id: 'loc_nagpur_sitabuldi',
    name: 'Sitabuldi Central Metro Garage',
    address: 'Variety Square, Sitabuldi Main Road',
    city: 'Nagpur, Maharashtra',
    description:
      'Multi-level commercial smart garage near Sitabuldi Metro Interchange & Zero Mile with UPI gate exit and EV charging.',
    latitude: 21.1458,
    longitude: 79.0802,
    price_per_hour: 60,
    image_url: '/src/assets/images/real_nagpur_zeromile_metro.jpg',
    amenities: ['EV Charging', '24/7 CCTV', 'Covered', 'ANPR Entry'],
    open_hours: '06:00 – 23:30',
  },
  {
    id: 'loc_nagpur_dharampeth',
    name: 'Dharampeth Civic Courtyard',
    address: 'West High Court Road, Dharampeth',
    city: 'Nagpur, Maharashtra',
    description:
      'Urban parking courtyard serving Dharampeth retail streets and clinics with dedicated EV pedestals and wheelchair-accessible bays.',
    latitude: 21.1419,
    longitude: 79.0603,
    price_per_hour: 50,
    image_url: '/src/assets/images/real_tvm_ev_station.jpg',
    amenities: ['EV Charging', 'Wheelchair Access', 'Security Guard', 'UPI QR Pass'],
    open_hours: '24/7',
  },
  {
    id: 'loc_nagpur_mihan',
    name: 'MIHAN & Nagpur Airport Express Plaza',
    address: 'Wardha Road, Near Dr. Babasaheb Ambedkar Airport',
    city: 'Nagpur, Maharashtra',
    description:
      'Long-stay and express flyer parking plaza serving Nagpur Airport and MIHAN SEZ with shuttle pickup and shaded SUV bays.',
    latitude: 21.0922,
    longitude: 79.0556,
    price_per_hour: 70,
    image_url: '/src/assets/images/real_nagpur_airport_metro.jpg',
    amenities: ['Covered', 'EV Charging', '24/7 CCTV', 'Airport Shuttle'],
    open_hours: '24/7',
  },
  {
    id: 'loc_nagpur_sadar',
    name: 'Sadar Residency Smart Parking',
    address: 'Residency Road, Sadar Bazaar',
    city: 'Nagpur, Maharashtra',
    description:
      'Multi-level covered parking hub in Sadar commercial district featuring compact hatch bays, ramp access, and digital UPI booking pass.',
    latitude: 21.1618,
    longitude: 79.0762,
    price_per_hour: 45,
    image_url: '/src/assets/images/real_guwahati_multilevel.jpg',
    amenities: ['Covered', '24/7 CCTV', 'Valet Assist', 'UPI QR Pass'],
    open_hours: '07:00 – 23:00',
  },
  {
    id: 'loc_nagpur_civillines',
    name: 'Civil Lines VCA Express Lot',
    address: 'Civil Lines, Near Vidarbha Cricket Stadium',
    city: 'Nagpur, Maharashtra',
    description:
      'High-capacity smart courtyard in Civil Lines ideal for offices, courts, and cricket match days with pre-booked slot guarantee.',
    latitude: 21.1502,
    longitude: 79.0715,
    price_per_hour: 55,
    image_url: '/src/assets/images/real_nagpur_vca.jpg',
    amenities: ['EV Charging', 'Security Guard', 'Oversized Bays', 'Accessible'],
    open_hours: '06:00 – 22:30',
  },
  {
    id: 'loc_nagpur_shankarnagar',
    name: 'Shankar Nagar Metro Park & Ride',
    address: 'North Ambazari Road, Shankar Nagar Square',
    city: 'Nagpur, Maharashtra',
    description:
      'Maha Metro feeder parking zone at Shankar Nagar Square with dedicated four-wheeler bays and instant QR entry.',
    latitude: 21.1362,
    longitude: 79.0568,
    price_per_hour: 45,
    image_url: '/src/assets/images/real_nagpur_shankarnagar.jpg',
    amenities: ['Metro Access', '24/7 CCTV', 'UPI QR Pass', 'Wheelchair Access'],
    open_hours: '06:00 – 23:30',
  },
  {
    id: 'loc_nagpur_hingna',
    name: 'Hingna MIDC Industrial Smart Lot',
    address: 'Hingna Road, Near Lokmanya Nagar Metro',
    city: 'Nagpur, Maharashtra',
    description:
      'Spacious commuter and fleet parking facility serving Hingna MIDC and Lokmanya Nagar Metro corridor.',
    latitude: 21.1095,
    longitude: 78.996,
    price_per_hour: 30,
    image_url: '/src/assets/images/real_car_parking_india.jpg',
    amenities: ['24/7 CCTV', 'FASTag Entry', 'Oversized Bays', 'Security Guard'],
    open_hours: '24/7',
  },
  {
    id: 'loc_nagpur_pratapnagar',
    name: 'Pratap Nagar Ring Road Courtyard',
    address: 'Ring Road, Pratap Nagar Square',
    city: 'Nagpur, Maharashtra',
    description:
      'Well-lit evening and day-long neighborhood parking plaza along Nagpur Outer Ring Road at Pratap Nagar.',
    latitude: 21.1165,
    longitude: 79.0512,
    price_per_hour: 40,
    image_url: '/src/assets/images/real_panchkula_parking.jpg',
    amenities: ['24/7 CCTV', 'UPI QR Pass', 'Compact Bays', 'Security Guard'],
    open_hours: '06:30 – 23:00',
  },
  {
    id: 'loc_nagpur_trimurtinagar',
    name: 'Trimurti Nagar EV & Metro Hub',
    address: 'Subhash Nagar Metro Road, Trimurti Nagar',
    city: 'Nagpur, Maharashtra',
    description:
      'Covered EV charging and Metro commuter parking bay serving Trimurti Nagar and Subhash Nagar.',
    latitude: 21.119,
    longitude: 79.0355,
    price_per_hour: 40,
    image_url: '/src/assets/images/real_hyd_ev_charging.jpg',
    amenities: ['EV Charging', 'Metro Access', 'Covered', '24/7 CCTV'],
    open_hours: '06:00 – 23:00',
  },
  {
    id: 'loc_nagpur_ramdaspeth',
    name: 'Ramdaspeth Medical District Garage',
    address: 'Central Bazaar Road, Ramdaspeth',
    city: 'Nagpur, Maharashtra',
    description:
      'Multi-level smart parking structure tailored for Ramdaspeth clinics, hospitals, and shopping centers.',
    latitude: 21.1368,
    longitude: 79.076,
    price_per_hour: 55,
    image_url: '/src/assets/images/real_guwahati_multilevel.jpg',
    amenities: ['Covered', 'Wheelchair Access', 'Valet Assist', '24/7 CCTV'],
    open_hours: '24/7',
  },
  {
    id: 'loc_nagpur_dhantoli',
    name: 'Dhantoli Hospital & Metro Plaza',
    address: 'Congress Nagar T-Point, Dhantoli',
    city: 'Nagpur, Maharashtra',
    description:
      'Fast-turnaround EV-equipped parking lot adjacent to Congress Nagar Metro and Dhantoli medical hub.',
    latitude: 21.1332,
    longitude: 79.0825,
    price_per_hour: 50,
    image_url: '/src/assets/images/real_idukki_ev_park.jpg',
    amenities: ['EV Charging', 'Wheelchair Access', '24/7 CCTV', 'UPI QR Pass'],
    open_hours: '24/7',
  },
  {
    id: 'loc_nagpur_manishnagar',
    name: 'Manish Nagar Wardha Road Park',
    address: 'Somalwada–Manish Nagar Underpass, Wardha Road',
    city: 'Nagpur, Maharashtra',
    description:
      'Convenient residential and retail parking hub serving Manish Nagar, Besa, and Wardha Road commuters.',
    latitude: 21.089,
    longitude: 79.0695,
    price_per_hour: 35,
    image_url: '/src/assets/images/real_panchkula_parking.jpg',
    amenities: ['24/7 CCTV', 'UPI QR Pass', 'Security Guard'],
    open_hours: '06:00 – 23:30',
  },
  {
    id: 'loc_nagpur_bajajnagar',
    name: 'Bajaj Nagar VNIT Campus Lot',
    address: 'South Ambazari Road, Bajaj Nagar',
    city: 'Nagpur, Maharashtra',
    description:
      'Organized smart parking yard near VNIT Campus and Mate Square with wide bays and digital passes.',
    latitude: 21.1248,
    longitude: 79.0545,
    price_per_hour: 40,
    image_url: '/src/assets/images/real_vaishali_metro_parking.jpg',
    amenities: ['EV Charging', '24/7 CCTV', 'UPI QR Pass'],
    open_hours: '07:00 – 22:30',
  },
  {
    id: 'loc_nagpur_itwari',
    name: 'Itwari Central Market Transit Lot',
    address: 'Central Avenue, Near Itwari Railway Station',
    city: 'Nagpur, Maharashtra',
    description:
      'Shaded wholesale market and rail commuter parking facility in East Nagpur near Itwari Station.',
    latitude: 21.1545,
    longitude: 79.1095,
    price_per_hour: 45,
    image_url: '/src/assets/images/real_amaravathi_parking.jpg',
    amenities: ['Covered', 'Security Guard', 'UPI QR Pass'],
    open_hours: '06:00 – 22:00',
  },
  {
    id: 'loc_nagpur_mahal',
    name: 'Mahal Heritage Square Parking',
    address: 'Gandhisagar Lake Road, Mahal',
    city: 'Nagpur, Maharashtra',
    description:
      'Central old-city parking plaza beside Gandhisagar Lake serving Mahal shopping lanes and offices.',
    latitude: 21.1455,
    longitude: 79.1005,
    price_per_hour: 40,
    image_url: '/src/assets/images/real_car_parking_india.jpg',
    amenities: ['24/7 CCTV', 'Security Guard', 'UPI QR Pass'],
    open_hours: '07:00 – 22:30',
  },
  {
    id: 'loc_nagpur_jaripatka',
    name: 'Jaripatka Ring Road Smart Hub',
    address: 'Kamptee Road, Jaripatka',
    city: 'Nagpur, Maharashtra',
    description:
      'Highway-linked smart parking plaza in North Nagpur with FASTag entry and wide commercial bays.',
    latitude: 21.1842,
    longitude: 79.0938,
    price_per_hour: 35,
    image_url: '/src/assets/images/real_nh6_toll_plaza.jpg',
    amenities: ['FASTag Entry', '24/7 CCTV', 'Oversized Bays'],
    open_hours: '24/7',
  },
  {
    id: 'loc_nagpur_mankapur',
    name: 'Mankapur Indoor Stadium Plaza',
    address: 'Koradi Road, Mankapur Sports Complex',
    city: 'Nagpur, Maharashtra',
    description:
      'Event and commuter parking plaza opposite Mankapur Indoor Stadium on Koradi Road.',
    latitude: 21.1895,
    longitude: 79.071,
    price_per_hour: 40,
    image_url: '/src/assets/images/real_nagpur_vca.jpg',
    amenities: ['Wheelchair Access', 'Security Guard', 'UPI QR Pass'],
    open_hours: '06:00 – 22:30',
  },
  {
    id: 'loc_nagpur_ambazari',
    name: 'Ambazari Lakefront EV Park',
    address: 'Ambazari Bypass Road, Near Lake View',
    city: 'Nagpur, Maharashtra',
    description:
      'Clean lakeside EV fast-charging and recreational parking zone near Ambazari Garden.',
    latitude: 21.1292,
    longitude: 79.0418,
    price_per_hour: 35,
    image_url: '/src/assets/images/real_tvm_ev_station.jpg',
    amenities: ['EV Charging', '24/7 CCTV', 'UPI QR Pass'],
    open_hours: '06:00 – 22:00',
  },
  {
    id: 'loc_nagpur_mihan_sez',
    name: 'MIHAN Tech Park TCS Gate Lot',
    address: 'MIHAN SEZ Sector 11, Khapri',
    city: 'Nagpur, Maharashtra',
    description:
      'Dedicated IT campus and SEZ commuter parking facility in MIHAN with ANPR gates and EV charging.',
    latitude: 21.0598,
    longitude: 79.0355,
    price_per_hour: 50,
    image_url: '/src/assets/images/real_tcs_nagpur_mihan.jpg',
    amenities: ['EV Charging', 'ANPR Entry', '24/7 CCTV', 'Covered'],
    open_hours: '24/7',
  },

  // ---- 18 Major Indian City Facilities ----
  {
    id: 'loc_pune_hinjewadi',
    name: 'Hinjewadi Phase 2 Tech Garage',
    address: 'Rajiv Gandhi Infotech Park, Hinjewadi',
    city: 'Pune, Maharashtra',
    description:
      'IT park commuter parking garage in Hinjewadi Phase 2 with automated FASTag gates and EV charging bays.',
    latitude: 18.5913,
    longitude: 73.7389,
    price_per_hour: 60,
    image_url: '/src/assets/images/real_tcs_nagpur_mihan.jpg',
    amenities: ['EV Charging', 'FASTag Entry', '24/7 CCTV', 'Covered'],
    open_hours: '24/7',
  },
  {
    id: 'loc_pune_kp',
    name: 'Koregaon Park Lane 7 Smart Plaza',
    address: 'North Main Road, Koregaon Park',
    city: 'Pune, Maharashtra',
    description:
      'Evening and weekend dining district parking plaza in Koregaon Park with DC fast chargers.',
    latitude: 18.5362,
    longitude: 73.8939,
    price_per_hour: 75,
    image_url: '/src/assets/images/real_hyd_ev_charging.jpg',
    amenities: ['EV Charging', 'Valet Assist', '24/7 CCTV', 'UPI QR Pass'],
    open_hours: '07:00 – 00:00',
  },
  {
    id: 'loc_pune_shivajinagar',
    name: 'Shivajinagar Metro Multi-Level',
    address: 'Jangli Maharaj Road, Shivajinagar',
    city: 'Pune, Maharashtra',
    description:
      'Multi-level smart car parking building serving Shivajinagar Metro interchange and JM Road.',
    latitude: 18.5308,
    longitude: 73.8475,
    price_per_hour: 65,
    image_url: '/src/assets/images/real_guwahati_multilevel.jpg',
    amenities: ['Covered', 'Metro Access', '24/7 CCTV', 'Wheelchair Access'],
    open_hours: '24/7',
  },
  {
    id: 'loc_pune_viman',
    name: 'Viman Nagar Airport Express Park',
    address: 'Airport Road, Viman Nagar',
    city: 'Pune, Maharashtra',
    description:
      'Long-stay and short-term airport flyer parking hub 5 minutes from Pune International Airport.',
    latitude: 18.5679,
    longitude: 73.9143,
    price_per_hour: 80,
    image_url: '/src/assets/images/real_bengaluru_airport_parking.jpg',
    amenities: ['Airport Shuttle', 'EV Charging', '24/7 CCTV', 'FASTag Entry'],
    open_hours: '24/7',
  },
  {
    id: 'loc_mumbai_bkc',
    name: 'BKC Bandra-Kurla Smart Garage',
    address: 'G Block, Bandra Kurla Complex',
    city: 'Mumbai, Maharashtra',
    description:
      'Corporate financial district smart parking plaza in BKC with valet assist and EV fast chargers.',
    latitude: 19.0652,
    longitude: 72.8685,
    price_per_hour: 120,
    image_url: '/src/assets/images/real_mumbai_airport_t2.jpg',
    amenities: ['Covered', 'Valet Assist', 'EV Charging', 'ANPR Entry'],
    open_hours: '24/7',
  },
  {
    id: 'loc_mumbai_andheri',
    name: 'Andheri Metro West Transit Lot',
    address: 'SV Road, Andheri West',
    city: 'Mumbai, Maharashtra',
    description:
      'Metro Line 1 feeder EV parking facility near Andheri West Station with UPI QR checkout.',
    latitude: 19.1197,
    longitude: 72.8464,
    price_per_hour: 90,
    image_url: '/src/assets/images/real_hyd_ev_charging.jpg',
    amenities: ['EV Charging', 'Metro Access', '24/7 CCTV', 'UPI QR Pass'],
    open_hours: '06:00 – 23:30',
  },
  {
    id: 'loc_mumbai_t2',
    name: 'Chhatrapati Shivaji Terminal 2 Plaza',
    address: 'Sahar Airport Road, Andheri East',
    city: 'Mumbai, Maharashtra',
    description:
      'Terminal-adjacent covered airport parking structure at Mumbai CSMIA T2 with valet lanes.',
    latitude: 19.0974,
    longitude: 72.8745,
    price_per_hour: 140,
    image_url: '/src/assets/images/real_mumbai_airport_t2.jpg',
    amenities: ['Covered', 'Valet Assist', '24/7 CCTV', 'FASTag Entry'],
    open_hours: '24/7',
  },
  {
    id: 'loc_navimumbai_vashi',
    name: 'Vashi Station Palm Beach Smart Park',
    address: 'Palm Beach Marg, Sector 17, Vashi',
    city: 'Navi Mumbai, Maharashtra',
    description:
      'Multi-level commuter and mall parking complex in Vashi with EV bays and wide SUV lanes.',
    latitude: 19.0645,
    longitude: 72.9985,
    price_per_hour: 70,
    image_url: '/src/assets/images/real_guwahati_multilevel.jpg',
    amenities: ['Covered', 'EV Charging', '24/7 CCTV', 'Wheelchair Access'],
    open_hours: '24/7',
  },
  {
    id: 'loc_blr_indiranagar',
    name: 'Indiranagar 100ft Road EV Hub',
    address: '100 Feet Road, HAL 2nd Stage, Indiranagar',
    city: 'Bengaluru, Karnataka',
    description:
      'High-speed Tata Power / Delta EV charging and smart retail parking bay in Indiranagar.',
    latitude: 12.9784,
    longitude: 77.6408,
    price_per_hour: 85,
    image_url: '/src/assets/images/real_tvm_ev_station.jpg',
    amenities: ['EV Charging', '24/7 CCTV', 'UPI QR Pass', 'Valet Assist'],
    open_hours: '07:00 – 23:30',
  },
  {
    id: 'loc_blr_kempegowda',
    name: 'Kempegowda Airport P4 Express Lot',
    address: 'Devanahalli Terminal Approach, KIA',
    city: 'Bengaluru, Karnataka',
    description:
      'Official BIAL-style express long-stay parking plaza with covered walkways and FASTag lanes.',
    latitude: 13.1986,
    longitude: 77.7066,
    price_per_hour: 110,
    image_url: '/src/assets/images/real_bengaluru_airport_parking.jpg',
    amenities: ['FASTag Entry', 'EV Charging', '24/7 CCTV', 'Airport Shuttle'],
    open_hours: '24/7',
  },
  {
    id: 'loc_blr_whitefield',
    name: 'Whitefield ITPL Metro Garage',
    address: 'ITPL Main Road, Whitefield',
    city: 'Bengaluru, Karnataka',
    description:
      'Purple Line Metro & tech-corridor EV fast-charging parking lot in Whitefield.',
    latitude: 12.985,
    longitude: 77.7365,
    price_per_hour: 65,
    image_url: '/src/assets/images/real_idukki_ev_park.jpg',
    amenities: ['EV Charging', 'Metro Access', '24/7 CCTV', 'Covered'],
    open_hours: '24/7',
  },
  {
    id: 'loc_delhi_cp',
    name: 'Connaught Place Palika Multi-Level',
    address: 'Baba Kharak Singh Marg, Connaught Place',
    city: 'New Delhi, Delhi',
    description:
      'Central New Delhi automated multi-level car parking hub steps from Rajiv Chowk Metro.',
    latitude: 28.6315,
    longitude: 77.2167,
    price_per_hour: 90,
    image_url: '/src/assets/images/real_guwahati_multilevel.jpg',
    amenities: ['Covered', 'Metro Access', '24/7 CCTV', 'FASTag Entry'],
    open_hours: '24/7',
  },
  {
    id: 'loc_delhi_vaishali',
    name: 'Vaishali Metro Commuter Park',
    address: 'Sector 4, Vaishali Metro Station',
    city: 'Delhi NCR, Uttar Pradesh',
    description:
      'High-capacity Metro Blue Line commuter parking yard with compact bays and QR entry.',
    latitude: 28.6499,
    longitude: 77.3397,
    price_per_hour: 50,
    image_url: '/src/assets/images/real_vaishali_metro_parking.jpg',
    amenities: ['Metro Access', '24/7 CCTV', 'UPI QR Pass'],
    open_hours: '05:30 – 23:30',
  },
  {
    id: 'loc_ggn_cyberhub',
    name: 'DLF CyberHub NH-48 Express Lot',
    address: 'DLF Phase 2, NH-48 Express Corridor',
    city: 'Gurugram, Haryana',
    description:
      'Expressway-adjacent corporate & dining parking hub in Gurugram with FASTag lanes.',
    latitude: 28.495,
    longitude: 77.0895,
    price_per_hour: 95,
    image_url: '/src/assets/images/real_nh6_toll_plaza.jpg',
    amenities: ['FASTag Entry', 'EV Charging', 'Valet Assist', '24/7 CCTV'],
    open_hours: '24/7',
  },
  {
    id: 'loc_hyd_begumpet',
    name: 'Begumpet Metro EV Charging Park',
    address: 'SP Road, Begumpet Metro Station',
    city: 'Hyderabad, Telangana',
    description:
      'Hyderabad Metro station EV fast-charging hub with covered commuter parking slots.',
    latitude: 17.4375,
    longitude: 78.4566,
    price_per_hour: 60,
    image_url: '/src/assets/images/real_hyd_ev_charging.jpg',
    amenities: ['EV Charging', 'Metro Access', 'Covered', '24/7 CCTV'],
    open_hours: '06:00 – 23:30',
  },
  {
    id: 'loc_hyd_hitec',
    name: 'HITEC City Mindspace Smart Lot',
    address: 'Madhapur Main Road, HITEC City',
    city: 'Hyderabad, Telangana',
    description:
      'Tech corridor parking lot serving HITEC City offices with UPI pass and EV charging.',
    latitude: 17.4435,
    longitude: 78.3772,
    price_per_hour: 70,
    image_url: '/src/assets/images/real_car_parking_india.jpg',
    amenities: ['24/7 CCTV', 'EV Charging', 'UPI QR Pass'],
    open_hours: '24/7',
  },
  {
    id: 'loc_chn_tnagar',
    name: 'T. Nagar Pondy Bazaar Smart Lot',
    address: 'Sir Thyagaraya Road, T. Nagar',
    city: 'Chennai, Tamil Nadu',
    description:
      'Busy shopping district parking hub in T. Nagar with dedicated bay sensors and valet assist.',
    latitude: 13.0418,
    longitude: 80.2341,
    price_per_hour: 65,
    image_url: '/src/assets/images/real_car_parking_india.jpg',
    amenities: ['Valet Assist', '24/7 CCTV', 'UPI QR Pass'],
    open_hours: '08:00 – 23:00',
  },
  {
    id: 'loc_amd_sg',
    name: 'SG Highway Sindhu Bhavan Lot',
    address: 'Sarkhej-Gandhinagar Highway',
    city: 'Ahmedabad, Gujarat',
    description:
      'Wide-bay evening & corporate parking courtyard along SG Highway with QR checkout.',
    latitude: 23.0387,
    longitude: 72.5078,
    price_per_hour: 50,
    image_url: '/src/assets/images/real_panchkula_parking.jpg',
    amenities: ['24/7 CCTV', 'UPI QR Pass', 'EV Charging'],
    open_hours: '24/7',
  },
];

const SLOT_TEMPLATES: Array<{ code: string; floor: string; type: string; delta: number; status: string }> = [
  { code: 'A-01', floor: 'Level 1', type: 'standard', delta: 0, status: 'available' },
  { code: 'A-02', floor: 'Level 1', type: 'standard', delta: 0, status: 'available' },
  { code: 'A-03', floor: 'Level 1', type: 'compact', delta: -5, status: 'available' },
  { code: 'A-04', floor: 'Level 1', type: 'accessible', delta: 0, status: 'available' },
  { code: 'EV-01', floor: 'Level 1', type: 'ev', delta: 15, status: 'available' },
  { code: 'EV-02', floor: 'Level 1', type: 'ev', delta: 15, status: 'available' },
  { code: 'B-01', floor: 'Level 2', type: 'covered', delta: 10, status: 'available' },
  { code: 'B-02', floor: 'Level 2', type: 'standard', delta: 0, status: 'maintenance' },
];

function seedAllIndianFacilities(): void {
  const migrated = db.prepare('SELECT value FROM system_settings WHERE key = ?').get('indian_catalog_v2_real_photos') as
    | { value: string }
    | undefined;
  if (migrated?.value === '1') {
    return;
  }

  const now = new Date().toISOString();

  // Upsert Indian partner and sample driver records (non-loginable)
  db.prepare(
    `INSERT INTO users (id, name, email, password_hash, role, phone, vehicle_plate, vehicle_model, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET name = excluded.name, phone = excluded.phone`,
  ).run(
    'usr_partner_metro',
    'ParkEase India Smart Mobility Network',
    'partner-network@parkease.in',
    'DISABLED_ACCOUNT',
    'owner',
    '+91 712 254 8800',
    '',
    '',
    'active',
    now,
  );

  db.prepare(
    `INSERT INTO users (id, name, email, password_hash, role, phone, vehicle_plate, vehicle_model, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET name = excluded.name, phone = excluded.phone, vehicle_plate = excluded.vehicle_plate, vehicle_model = excluded.vehicle_model`,
  ).run(
    'usr_sample_driver',
    'Aarav Deshmukh',
    'driver-history@parkease.in',
    'DISABLED_ACCOUNT',
    'customer',
    '+91 98230 45120',
    'MH31EV4012',
    'Tata Nexon EV',
    'active',
    now,
  );

  // Clean up legacy non-Indian sample bookings & unbooked US seed locations safely
  db.prepare(`DELETE FROM bookings WHERE id LIKE 'bk_seed_%'`).run();
  const legacyUsIds = ['loc_union_square', 'loc_embarcadero_hub', 'loc_gateway_transit', 'loc_soma_courtyard'];
  for (const usId of legacyUsIds) {
    const hasRealBookings = db
      .prepare('SELECT COUNT(*) AS count FROM bookings WHERE location_id = ?')
      .get(usId) as { count: number };
    if (hasRealBookings.count === 0) {
      db.prepare('DELETE FROM parking_locations WHERE id = ?').run(usId);
    }
  }

  const upsertLoc = db.prepare(
    `INSERT INTO parking_locations (
      id, owner_id, name, address, city, description, latitude, longitude,
      price_per_hour, image_url, amenities, open_hours, is_active, approval_status, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'approved', ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      name = excluded.name,
      address = excluded.address,
      city = excluded.city,
      description = excluded.description,
      latitude = excluded.latitude,
      longitude = excluded.longitude,
      price_per_hour = excluded.price_per_hour,
      image_url = excluded.image_url,
      amenities = excluded.amenities,
      open_hours = excluded.open_hours,
      updated_at = excluded.updated_at`,
  );

  const upsertSlot = db.prepare(
    `INSERT INTO parking_slots (id, location_id, slot_code, floor, slot_type, hourly_rate, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET hourly_rate = excluded.hourly_rate`,
  );

  for (const loc of INDIAN_LOCATIONS) {
    upsertLoc.run(
      loc.id,
      'usr_partner_metro',
      loc.name,
      loc.address,
      loc.city,
      loc.description,
      loc.latitude,
      loc.longitude,
      loc.price_per_hour,
      loc.image_url,
      JSON.stringify(loc.amenities),
      loc.open_hours,
      now,
      now,
    );

    for (const st of SLOT_TEMPLATES) {
      const slotId = `slot_${loc.id}_${st.code.toLowerCase().replace(/[^a-z0-9]/g, '')}`;
      const rate = Math.max(20, Number((loc.price_per_hour + st.delta).toFixed(2)));
      upsertSlot.run(slotId, loc.id, st.code, st.floor, st.type, rate, st.status, now);
    }
  }

  // Upgrade any user-created locations that previously referenced AI/legacy placeholder files
  const replacePhoto = db.prepare('UPDATE parking_locations SET image_url = ?, updated_at = ? WHERE image_url LIKE ?');
  replacePhoto.run('/src/assets/images/real_guwahati_multilevel.jpg', now, '%india_metro_garage%');
  replacePhoto.run('/src/assets/images/real_tvm_ev_station.jpg', now, '%india_ev_charging%');
  replacePhoto.run('/src/assets/images/real_bengaluru_airport_parking.jpg', now, '%india_airport_plaza%');
  replacePhoto.run('/src/assets/images/real_nh6_toll_plaza.jpg', now, '%india_highway_wadi%');
  replacePhoto.run('/src/assets/images/real_panchkula_parking.jpg', now, '%india_sadar_basement%');
  replacePhoto.run('/src/assets/images/real_nagpur_vca.jpg', now, '%india_civillines_lot%');
  replacePhoto.run('/src/assets/images/real_guwahati_multilevel.jpg', now, '%parking_%');

  // Seed realistic Nagpur INR bookings for analytics charts
  const baseDate = new Date();
  const insertBooking = db.prepare(
    `INSERT OR IGNORE INTO bookings (
      id, booking_ref, customer_id, location_id, slot_id, vehicle_plate,
      start_time, end_time, hours, base_amount, service_fee, total_amount,
      status, payment_status, payment_method, transaction_id, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );

  const nagpurSeedBookings = [
    { offsetDays: -4, locId: 'loc_nagpur_wadi', slotCode: 'a01', hours: 3, rate: 35, status: 'completed', pay: 'success', ref: 'PK-44012', method: 'upi' },
    { offsetDays: -3, locId: 'loc_nagpur_sitabuldi', slotCode: 'ev01', hours: 4, rate: 75, status: 'completed', pay: 'success', ref: 'PK-44018', method: 'upi' },
    { offsetDays: -2, locId: 'loc_nagpur_mihan', slotCode: 'b01', hours: 6, rate: 80, status: 'completed', pay: 'success', ref: 'PK-44025', method: 'card' },
    { offsetDays: -1, locId: 'loc_nagpur_dharampeth', slotCode: 'ev02', hours: 2, rate: 65, status: 'completed', pay: 'success', ref: 'PK-44031', method: 'wallet' },
    { offsetDays: 0, locId: 'loc_nagpur_sitabuldi', slotCode: 'ev01', hours: 3, rate: 75, status: 'confirmed', pay: 'success', ref: 'PK-44044', method: 'upi' },
    { offsetDays: 0, locId: 'loc_nagpur_sadar', slotCode: 'a02', hours: 2, rate: 45, status: 'confirmed', pay: 'success', ref: 'PK-44049', method: 'upi' },
  ];

  nagpurSeedBookings.forEach((b, idx) => {
    const start = new Date(baseDate.getTime() + b.offsetDays * 24 * 60 * 60 * 1000);
    if (b.offsetDays === 0) {
      start.setMinutes(0, 0, 0);
    } else {
      start.setHours(10 + idx, 0, 0, 0);
    }
    const end = new Date(start.getTime() + b.hours * 60 * 60 * 1000);
    const baseAmt = Number((b.hours * b.rate).toFixed(2));
    const fee = Number((baseAmt * 0.08).toFixed(2));
    const total = Number((baseAmt + fee).toFixed(2));
    const createdAt = new Date(start.getTime() - 2 * 60 * 60 * 1000).toISOString();

    insertBooking.run(
      `bk_ngp_seed_${idx + 1}`,
      b.ref,
      'usr_sample_driver',
      b.locId,
      `slot_${b.locId}_${b.slotCode}`,
      'MH31EV4012',
      start.toISOString(),
      end.toISOString(),
      b.hours,
      baseAmt,
      fee,
      total,
      b.status,
      b.pay,
      b.method,
      `TXN-IN-${2101 + idx}`,
      createdAt,
      createdAt,
    );
  });

  db.prepare(`INSERT OR REPLACE INTO system_settings (key, value) VALUES ('indian_catalog_v1', '1')`).run();
  db.prepare(`INSERT OR REPLACE INTO system_settings (key, value) VALUES ('indian_photos_v1', '1')`).run();
  db.prepare(`INSERT OR REPLACE INTO system_settings (key, value) VALUES ('indian_catalog_v2_real_photos', '1')`).run();

  logActivity(
    { id: 'system', name: 'System Bootstrap', role: 'admin' },
    'SYSTEM_SEED_IN_38',
    'location',
    'loc_nagpur_sitabuldi',
    `Initialized ${INDIAN_LOCATIONS.length} Indian parking facilities (${INDIAN_LOCATIONS.length * 8} bays) with authentic photographs.`,
  );
}

seedAllIndianFacilities();
