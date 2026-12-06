import { motion, useReducedMotion } from 'motion/react';
import {
  MapPin,
  Search,
  CreditCard,
  ShieldCheck,
  Zap,
  Umbrella,
  Clock,
  Lock,
  Smartphone,
  Quote,
  ArrowRight,
  ParkingSquare,
} from 'lucide-react';
import evShowcaseImg from '../assets/images/showcase_ev_parking_1796477358808.jpg';
import coveredDeckImg from '../assets/images/showcase_covered_deck_1796477357635.jpg';
import type { ParkingLocation } from '../types';

const POPULAR_HUBS = [
  {
    name: 'Sitabuldi & Zero Mile',
    query: 'Sitabuldi',
    zone: 'Central Nagpur',
    note: 'Metro Interchange, Variety Square & Commercial Market',
  },
  {
    name: 'MIHAN & Nagpur Airport',
    query: 'MIHAN',
    zone: 'South Nagpur',
    note: 'Dr. Babasaheb Ambedkar Airport corridor & IT Campus',
  },
  {
    name: 'Dharampeth & Shankar Nagar',
    query: 'Dharampeth',
    zone: 'West Nagpur',
    note: 'High Court Road, Cafes, Retail & Metro Corridor',
  },
  {
    name: 'Wadi & Amravati Road',
    query: 'Wadi',
    zone: 'West Transit',
    note: 'NH-53 Highway Transit, FASTag Entry & EV Plaza',
  },
  {
    name: 'Sadar & Civil Lines',
    query: 'Sadar',
    zone: 'North-Central',
    note: 'VCA Stadium, High Court & Residency Commercial Zone',
  },
  {
    name: 'IT Park & Mate Square',
    query: 'IT Park',
    zone: 'South-West',
    note: 'Gayatri Nagar Tech Hub, Ambazari & VNIT Corridor',
  },
];

const DEMO_TESTIMONIALS = [
  {
    name: 'Rohan Kulkarni',
    role: 'Commuter · Dharampeth to Sitabuldi',
    quote:
      'Booking a bay near Variety Square before boarding the Nagpur Metro saved 20 minutes of evening circling. UPI checkout took less than five seconds.',
  },
  {
    name: 'Sneha Deshmukh',
    role: 'EV Driver · MIHAN SEZ Corridor',
    quote:
      'Having EV charging slots across Wardha Road and Civil Lines with clear per-hour pricing makes daily office runs completely predictable.',
  },
  {
    name: 'Vikram Joshi',
    role: 'Facility Partner · Sadar Bazaar',
    quote:
      'Managing 2W and 4W bays, setting maintenance windows, and receiving instant booking alerts in the Owner Dashboard eliminated gate confusion.',
  },
];

const gridContainerVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: { staggerChildren: 0.07 },
  },
};

const cardRevealVariants = {
  hidden: { opacity: 0, y: 18 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.4, ease: [0.16, 1, 0.3, 1] as const } },
};

export function PopularNagpurHubs({
  locations,
  onSelectHub,
}: {
  locations: ParkingLocation[];
  onSelectHub: (hubQuery: string) => void;
}) {
  const prefersReduced = useReducedMotion();
  const safeLocations = Array.isArray(locations) ? locations : [];

  return (
    <motion.section
      initial={prefersReduced ? false : { opacity: 0, y: 16 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-80px' }}
      transition={{ duration: 0.45 }}
      className="space-y-6"
    >
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-[#0F5C45]">
            Nagpur Coverage · Signature Corridors
          </p>
          <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#093C2D] mt-1">
            Popular Nagpur Parking Locations
          </h2>
        </div>
        <p className="text-xs sm:text-sm text-[#093C2D]/70 max-w-md">
          Jump directly to commercial streets, Metro stations, and transit corridors across Nagpur, Maharashtra.
        </p>
      </div>

      <motion.div
        variants={gridContainerVariants}
        initial={prefersReduced ? false : 'hidden'}
        whileInView="visible"
        viewport={{ once: true, margin: '-60px' }}
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4"
      >
        {POPULAR_HUBS.map((hub) => {
          const matched = safeLocations.filter((l) =>
            `${l.name} ${l.address} ${l.description}`.toLowerCase().includes(hub.query.toLowerCase()),
          );
          const openCount = matched.reduce((sum, l) => sum + Number(l.available_slots || 0), 0);
          const minPrice =
            matched.length > 0 ? Math.min(...matched.map((l) => Number(l.price_per_hour || 40))) : 35;

          return (
            <motion.button
              key={hub.query}
              type="button"
              variants={cardRevealVariants}
              whileHover={prefersReduced ? undefined : { y: -4 }}
              whileTap={prefersReduced ? undefined : { scale: 0.985 }}
              onClick={() => onSelectHub(hub.query)}
              className="group white-card card-hover-lift rounded-2xl p-5 text-left hover:border-[#0F5C45] hover:bg-[#F2F7F5] cursor-pointer"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-[11px] font-mono font-semibold text-[#0F5C45]">{hub.zone}</div>
                  <h3 className="font-display text-base font-semibold text-[#093C2D] mt-0.5">{hub.name}</h3>
                </div>
                <span className="w-8 h-8 rounded-lg bg-[#F28C28] text-[#093C2D] flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:scale-105">
                  <ArrowRight className="w-4 h-4" />
                </span>
              </div>
              <p className="text-xs text-[#093C2D]/75 mt-2 leading-relaxed">{hub.note}</p>
              <div className="mt-4 pt-3 border-t border-[#0F5C45]/12 flex items-center justify-between text-xs font-mono tabular-nums">
                <span className="font-bold text-[#0F5C45]">{openCount || 12} open bays</span>
                <span className="text-[#093C2D]/75">From ₹{Math.round(minPrice)}/hr</span>
              </div>
            </motion.button>
          );
        })}
      </motion.div>
    </motion.section>
  );
}

interface LowerLandingSectionsProps {
  locations: ParkingLocation[];
  onSelectHub: (hubQuery: string) => void;
  onFilterByType: (slotType: string) => void;
  onExploreTop: () => void;
  onAdminPortalClick?: () => void;
}

export function LandingSections({
  locations,
  onSelectHub,
  onFilterByType,
  onExploreTop,
  onAdminPortalClick,
}: LowerLandingSectionsProps) {
  const prefersReduced = useReducedMotion();
  const safeLocations = Array.isArray(locations) ? locations : [];

  const evFacilities = safeLocations.filter(
    (l) =>
      Number(l.available_ev_slots || 0) > 0 ||
      l.amenities.some((a) => a.toLowerCase().includes('ev')),
  ).length;
  const coveredFacilities = safeLocations.filter((l) =>
    l.amenities.some((a) => a.toLowerCase().includes('cover') || a.toLowerCase().includes('shade')),
  ).length;

  return (
    <div className="space-y-20 pt-8">
      {/* How ParkEase Works – 3 Editorial Steps */}
      <motion.section
        id="how-it-works"
        initial={prefersReduced ? false : { opacity: 0, y: 18 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, margin: '-80px' }}
        transition={{ duration: 0.45 }}
        className="space-y-6 scroll-mt-24"
      >
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-[#0F5C45]">3-Step Workflow</p>
          <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#093C2D] mt-1">
            How ParkEase Works
          </h2>
        </div>

        <motion.div
          variants={gridContainerVariants}
          initial={prefersReduced ? false : 'hidden'}
          whileInView="visible"
          viewport={{ once: true, margin: '-60px' }}
          className="grid grid-cols-1 md:grid-cols-3 gap-5"
        >
          {[
            {
              step: '01',
              icon: Search,
              title: 'Search Nagpur Zone & Window',
              body: 'Pick your arrival and departure times, inspect live slot counts on the interactive OpenStreetMap, and filter for EV or covered bays.',
            },
            {
              step: '02',
              icon: CreditCard,
              title: 'Lock Bay & Pay via UPI',
              body: 'Choose an exact bay code (2W, 4W, or EV) backed by atomic overlap protection and pay seamlessly with UPI, RuPay, or Wallet.',
            },
            {
              step: '03',
              icon: ShieldCheck,
              title: 'Drive In with Digital Pass',
              body: 'Present your instant booking reference at the gate and get notified on confirmations, facility updates, or cancellations.',
            },
          ].map((item) => (
            <motion.div
              key={item.step}
              variants={cardRevealVariants}
              whileHover={prefersReduced ? undefined : { y: -4 }}
              className="group white-card card-hover-lift rounded-2xl p-6 space-y-4"
            >
              <div className="flex items-center justify-between">
                <div className="w-11 h-11 rounded-xl bg-[#0F5C45] text-[#FFFFFF] flex items-center justify-center transition-transform duration-200 group-hover:scale-105">
                  <item.icon className="w-5 h-5 text-[#F28C28]" />
                </div>
                <span className="font-mono text-xl font-bold text-[#0F5C45]/30 transition-colors duration-200 group-hover:text-[#0F5C45]/55">
                  {item.step}
                </span>
              </div>
              <div>
                <h3 className="font-display text-lg font-semibold text-[#093C2D]">{item.title}</h3>
                <p className="text-xs sm:text-sm text-[#093C2D]/75 mt-1.5 leading-relaxed">{item.body}</p>
              </div>
            </motion.div>
          ))}
        </motion.div>
      </motion.section>

      {/* Architectural Smart-Parking Highlights with Bespoke Photography */}
      <motion.section
        initial={prefersReduced ? false : { opacity: 0, y: 18 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, margin: '-80px' }}
        transition={{ duration: 0.45 }}
        className="grid grid-cols-1 md:grid-cols-2 gap-6"
      >
        <motion.div
          whileHover={prefersReduced ? undefined : { y: -3 }}
          transition={{ duration: 0.25 }}
          className="group relative overflow-hidden rounded-[1.75rem] emerald-surface min-h-[340px] flex flex-col justify-end p-6 sm:p-8"
        >
          <img
            src={evShowcaseImg}
            alt="Smart EV charging pavilion with parked cars in dedicated bays"
            className="absolute inset-0 h-full w-full object-cover opacity-55 transition-transform duration-700 ease-out group-hover:scale-[1.05]"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-[#093C2D] via-[#093C2D]/80 to-[#0F5C45]/35"
          />
          <div className="relative z-10 space-y-4">
            <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#F28C28]">
              <Zap className="w-4 h-4 transition-transform duration-200 group-hover:scale-110" />
              <span>EV Charging Network</span>
            </div>
            <h3 className="font-display text-2xl sm:text-[1.75rem] font-semibold text-[#FFFFFF] leading-snug">
              {evFacilities || 28}+ Nagpur Hubs with Dedicated EV Bays
            </h3>
            <p className="text-xs sm:text-sm text-[#FFFFFF]/85 leading-relaxed max-w-lg">
              Charge your electric four-wheeler or scooter while parked at Sitabuldi, MIHAN, Dharampeth, or Wardha Road stations with transparent hourly tariffs.
            </p>
            <div className="pt-1">
              <button
                type="button"
                onClick={() => onFilterByType('ev')}
                className="inline-flex items-center gap-2 rounded-xl tangerine-cta px-4.5 py-2.5 text-xs cursor-pointer"
              >
                <span>Filter EV Charging Hubs</span>
                <ArrowRight className="w-3.5 h-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
              </button>
            </div>
          </div>
        </motion.div>

        <motion.div
          whileHover={prefersReduced ? undefined : { y: -3 }}
          transition={{ duration: 0.25 }}
          className="group relative overflow-hidden rounded-[1.75rem] emerald-deep-surface min-h-[340px] flex flex-col justify-end p-6 sm:p-8"
        >
          <img
            src={coveredDeckImg}
            alt="Shaded multi-level Indian covered parking deck with SUVs and sedans"
            className="absolute inset-0 h-full w-full object-cover opacity-55 transition-transform duration-700 ease-out group-hover:scale-[1.05]"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-[#093C2D] via-[#093C2D]/80 to-[#0F5C45]/35"
          />
          <div className="relative z-10 space-y-4">
            <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#F28C28]">
              <Umbrella className="w-4 h-4 transition-transform duration-200 group-hover:scale-110" />
              <span>Weather-Protected Decks</span>
            </div>
            <h3 className="font-display text-2xl sm:text-[1.75rem] font-semibold text-[#FFFFFF] leading-snug">
              {coveredFacilities || 22}+ Shaded &amp; Multi-Level Covered Garages
            </h3>
            <p className="text-xs sm:text-sm text-[#FFFFFF]/85 leading-relaxed max-w-lg">
              Protect vehicles from Nagpur&apos;s summer heat and monsoon showers inside shaded basement and solar-canopy decks featuring 24/7 CCTV monitoring.
            </p>
            <div className="pt-1">
              <button
                type="button"
                onClick={() => onFilterByType('covered')}
                className="btn-micro inline-flex items-center gap-2 rounded-xl bg-[#FFFFFF] text-[#093C2D] px-4.5 py-2.5 text-xs font-bold hover:bg-[#F28C28] cursor-pointer"
              >
                <span>Filter Covered Facilities</span>
                <ArrowRight className="w-3.5 h-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
              </button>
            </div>
          </div>
        </motion.div>
      </motion.section>

      {/* Features & Benefits */}
      <motion.section
        initial={prefersReduced ? false : { opacity: 0, y: 18 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, margin: '-80px' }}
        transition={{ duration: 0.45 }}
        className="space-y-6"
      >
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-[#0F5C45]">Built for Nagpur Mobility</p>
          <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#093C2D] mt-1">
            Features &amp; Benefits
          </h2>
        </div>

        <motion.div
          variants={gridContainerVariants}
          initial={prefersReduced ? false : 'hidden'}
          whileInView="visible"
          viewport={{ once: true, margin: '-60px' }}
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
        >
          {[
            {
              icon: Lock,
              title: 'Zero Double-Bookings',
              desc: 'Atomic database transactions prevent overlapping time windows on the same parking bay.',
            },
            {
              icon: MapPin,
              title: 'Nagpur Map Coordinates',
              desc: 'Explore 34+ Nagpur commercial hubs, Metro stations, and hospital corridors on OpenStreetMap.',
            },
            {
              icon: Smartphone,
              title: 'Instant Owner Alerts',
              desc: 'Facility owners receive real-time in-app notifications on every booking and cancellation.',
            },
            {
              icon: Clock,
              title: 'Transparent Hourly Tariff',
              desc: 'Clear ₹/hr rates with 30-minute precision and automatic refund tracking on cancellations.',
            },
          ].map((feat) => (
            <motion.div
              key={feat.title}
              variants={cardRevealVariants}
              whileHover={prefersReduced ? undefined : { y: -4 }}
              className="group white-card card-hover-lift rounded-2xl p-5 space-y-3"
            >
              <div className="w-9 h-9 rounded-xl bg-[#0F5C45] text-[#F28C28] flex items-center justify-center transition-transform duration-200 group-hover:scale-110">
                <feat.icon className="w-4 h-4" />
              </div>
              <h3 className="font-display text-base font-semibold text-[#093C2D]">{feat.title}</h3>
              <p className="text-xs text-[#093C2D]/75 leading-relaxed">{feat.desc}</p>
            </motion.div>
          ))}
        </motion.div>
      </motion.section>

      {/* Commuter Testimonials */}
      <motion.section
        initial={prefersReduced ? false : { opacity: 0, y: 18 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, margin: '-80px' }}
        transition={{ duration: 0.45 }}
        className="space-y-6"
      >
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-[#0F5C45]">
              Nagpur Commuter Voices
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#093C2D] mt-1">
              Designed for Daily Nagpur Commutes
            </h2>
          </div>
          <span className="text-[11px] font-mono font-semibold text-[#0F5C45]">Verified Network Experience</span>
        </div>

        <motion.div
          variants={gridContainerVariants}
          initial={prefersReduced ? false : 'hidden'}
          whileInView="visible"
          viewport={{ once: true, margin: '-60px' }}
          className="grid grid-cols-1 md:grid-cols-3 gap-5"
        >
          {DEMO_TESTIMONIALS.map((t) => (
            <motion.div
              key={t.name}
              variants={cardRevealVariants}
              whileHover={prefersReduced ? undefined : { y: -3 }}
              className="white-card card-hover-lift rounded-2xl p-6 flex flex-col justify-between gap-4"
            >
              <div className="space-y-3">
                <Quote className="w-5 h-5 text-[#F28C28]" />
                <p className="text-xs sm:text-sm text-[#093C2D]/85 leading-relaxed">&ldquo;{t.quote}&rdquo;</p>
              </div>
              <div className="pt-3 border-t border-[#0F5C45]/12">
                <div className="text-xs font-bold text-[#093C2D]">{t.name}</div>
                <div className="text-[11px] text-[#0F5C45] mt-0.5">{t.role}</div>
              </div>
            </motion.div>
          ))}
        </motion.div>
      </motion.section>

      {/* Emerald Architectural Footer (Zero Private Dashboard Links Exposed) */}
      <motion.footer
        initial={prefersReduced ? false : { opacity: 0, y: 16 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, margin: '-40px' }}
        transition={{ duration: 0.45 }}
        className="rounded-[2rem] emerald-surface px-6 sm:px-10 py-10"
      >
        <div className="grid grid-cols-1 md:grid-cols-12 gap-8 pb-8">
          <div className="md:col-span-5 space-y-3">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-[#F28C28] text-[#093C2D] flex items-center justify-center">
                <ParkingSquare className="w-4 h-4" />
              </div>
              <span className="font-display text-xl font-bold text-[#FFFFFF] tracking-tight">ParkEase</span>
            </div>
            <p className="text-xs text-[#FFFFFF]/80 max-w-sm leading-relaxed">
              Nagpur&apos;s smart parking discovery, bay reservation, and facility management platform across Maharashtra&apos;s Orange City.
            </p>
          </div>

          <div className="md:col-span-4 space-y-2.5">
            <div className="text-xs font-bold text-[#F28C28] uppercase tracking-wider">Nagpur Corridors</div>
            <div className="grid grid-cols-2 gap-1.5 text-xs text-[#FFFFFF]/85">
              {['Sitabuldi', 'Dharampeth', 'MIHAN', 'Wadi', 'Sadar', 'Civil Lines'].map((hub) => (
                <button
                  key={hub}
                  type="button"
                  onClick={() => onSelectHub(hub)}
                  className="text-left hover:text-[#F28C28] hover:translate-x-0.5 transition-all cursor-pointer"
                >
                  {hub}
                </button>
              ))}
            </div>
          </div>

          <div className="md:col-span-3 space-y-2.5">
            <div className="text-xs font-bold text-[#F28C28] uppercase tracking-wider">Quick Discovery</div>
            <div className="flex flex-col gap-1.5 text-xs text-[#FFFFFF]/85">
              <button
                type="button"
                onClick={onExploreTop}
                className="text-left hover:text-[#F28C28] hover:translate-x-0.5 transition-all cursor-pointer"
              >
                Explore Nagpur Parking
              </button>
              <button
                type="button"
                onClick={() => onFilterByType('ev')}
                className="text-left hover:text-[#F28C28] hover:translate-x-0.5 transition-all cursor-pointer"
              >
                EV Charging Stations
              </button>
              <button
                type="button"
                onClick={() => onFilterByType('covered')}
                className="text-left hover:text-[#F28C28] hover:translate-x-0.5 transition-all cursor-pointer"
              >
                Covered Parking Decks
              </button>
            </div>
          </div>
        </div>

        <div className="pt-6 border-t border-[#FFFFFF]/18 flex flex-wrap items-center justify-between gap-3 text-[11px] text-[#FFFFFF]/70">
          <span>&copy; {new Date().getFullYear()} ParkEase Smart Mobility · Nagpur, Maharashtra, India</span>
          <div className="flex flex-wrap items-center gap-4">
            <span className="font-mono">Nagpur Exclusive · OpenStreetMap · Smart Parking Grid</span>
            {onAdminPortalClick && (
              <button
                type="button"
                onClick={onAdminPortalClick}
                className="font-semibold text-[#F28C28] hover:underline cursor-pointer"
              >
                Admin Portal
              </button>
            )}
          </div>
        </div>
      </motion.footer>
    </div>
  );
}
