import { useRef, useState, type MouseEvent } from 'react';
import { motion, useReducedMotion, useScroll, useSpring, useTransform } from 'motion/react';
import { ArrowRight, MapPin, Zap, ShieldCheck, Car, Building2 } from 'lucide-react';
import heroGarageImg from '../assets/images/hero_smart_garage_1796477357411.jpg';
import type { ParkingLocation } from '../types';

interface Hero3DProps {
  locations: ParkingLocation[];
  onExploreClick: () => void;
  onQuickHubSelect: (hubQuery: string) => void;
  onOwnerPortalClick: () => void;
}

export function Hero3D({ locations, onExploreClick, onQuickHubSelect, onOwnerPortalClick }: Hero3DProps) {
  const prefersReduced = useReducedMotion();
  const stageRef = useRef<HTMLElement | null>(null);
  const [imgLoaded, setImgLoaded] = useState(false);

  const rotateXSpring = useSpring(10, { stiffness: 140, damping: 18 });
  const rotateYSpring = useSpring(-9, { stiffness: 140, damping: 18 });

  const { scrollYProgress } = useScroll({
    target: stageRef,
    offset: ['start start', 'end start'],
  });
  const bgParallaxY = useTransform(scrollYProgress, [0, 1], ['0%', '14%']);
  const glowParallaxY = useTransform(scrollYProgress, [0, 1], ['0%', '-18%']);

  const safeLocations = Array.isArray(locations) ? locations : [];
  const totalBays = safeLocations.reduce((sum, l) => sum + Number(l.total_slots || 0), 0);
  const openBays = safeLocations.reduce((sum, l) => sum + Number(l.available_slots || 0), 0);
  const evOpen = safeLocations.reduce((sum, l) => sum + Number(l.available_ev_slots || 0), 0);

  const findHub = (keyword: string, fallbackName: string, fallbackRate: number, fallbackOpen: number) => {
    const found = safeLocations.find((l) => `${l.name} ${l.address}`.toLowerCase().includes(keyword.toLowerCase()));
    return {
      label: fallbackName,
      rate: found ? Math.round(found.price_per_hour) : fallbackRate,
      open: found ? found.available_slots : fallbackOpen,
      query: keyword,
    };
  };

  const markers = [
    findHub('Sitabuldi', 'Sitabuldi Metro', 60, 7),
    findHub('MIHAN', 'MIHAN Airport', 70, 8),
    findHub('Wadi', 'Wadi NH-53', 35, 6),
    findHub('Dharampeth', 'Dharampeth', 50, 7),
  ];

  function handlePointerMove(e: MouseEvent<HTMLDivElement>) {
    if (prefersReduced) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width - 0.5;
    const y = (e.clientY - rect.top) / rect.height - 0.5;
    rotateXSpring.set(Number((10 - y * 8).toFixed(2)));
    rotateYSpring.set(Number((-9 + x * 11).toFixed(2)));
  }

  function handlePointerLeave() {
    rotateXSpring.set(10);
    rotateYSpring.set(-9);
  }

  const containerVariants = {
    hidden: { opacity: 0 },
    visible: {
      opacity: 1,
      transition: { staggerChildren: 0.08, delayChildren: 0.04 },
    },
  };

  const itemVariants = {
    hidden: { opacity: 0, y: 14 },
    visible: { opacity: 1, y: 0, transition: { duration: 0.42, ease: [0.16, 1, 0.3, 1] as const } },
  };

  return (
    <section
      ref={stageRef}
      className="relative overflow-hidden rounded-[2rem] emerald-surface px-6 py-10 sm:px-10 sm:py-14 lg:px-14 lg:py-16"
    >
      {/* Full-bleed Architectural Smart Garage Photography with Emerald Gradient Scrim & Parallax */}
      <motion.div
        aria-hidden="true"
        style={prefersReduced ? undefined : { y: bgParallaxY }}
        className="pointer-events-none absolute -inset-6"
      >
        <img
          src={heroGarageImg}
          alt=""
          onLoad={() => setImgLoaded(true)}
          className={`h-full w-full object-cover transition-opacity duration-700 ${imgLoaded ? 'opacity-35' : 'opacity-0'}`}
        />
      </motion.div>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'linear-gradient(108deg, rgba(9, 60, 45, 0.96) 0%, rgba(15, 92, 69, 0.88) 54%, rgba(9, 60, 45, 0.78) 100%)',
        }}
      />
      <motion.div
        aria-hidden="true"
        style={prefersReduced ? { background: '#F28C28' } : { background: '#F28C28', y: glowParallaxY }}
        className="pointer-events-none absolute -top-24 -right-24 w-96 h-96 rounded-full opacity-20 blur-3xl"
      />

      <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-10 items-center">
        {/* Left Editorial Typography & CTAs */}
        <motion.div
          variants={containerVariants}
          initial={prefersReduced ? false : 'hidden'}
          animate="visible"
          className="lg:col-span-6 space-y-7"
        >
          <motion.div
            variants={itemVariants}
            className="inline-flex items-center gap-2 text-xs font-semibold text-[#F28C28] tracking-wide uppercase"
          >
            <MapPin className="w-3.5 h-3.5 text-[#F28C28] shrink-0" />
            <span>Nagpur Smart Mobility Network · {safeLocations.length || 34} Active Hubs</span>
          </motion.div>

          <motion.div variants={itemVariants} className="space-y-4">
            <h1 className="font-display text-4xl sm:text-5xl lg:text-[3.45rem] font-semibold tracking-tight text-[#FFFFFF] leading-[1.06] text-balance">
              Find Your Perfect Parking Spot.
            </h1>
            <p className="text-base sm:text-lg text-[#FFFFFF]/85 max-w-xl leading-relaxed">
              Discover, Compare and Reserve Parking Spaces Across Nagpur. Instant slot confirmation across Sitabuldi, Dharampeth, MIHAN, Sadar &amp; Wadi.
            </p>
          </motion.div>

          <motion.div variants={itemVariants} className="flex flex-wrap items-center gap-3.5 pt-1">
            <motion.button
              type="button"
              onClick={onExploreClick}
              whileHover={prefersReduced ? undefined : { scale: 1.02 }}
              whileTap={prefersReduced ? undefined : { scale: 0.97 }}
              className="group inline-flex items-center gap-2 rounded-xl tangerine-cta px-7 py-3.5 text-sm shadow-lg cursor-pointer"
            >
              <span>Explore Parking</span>
              <ArrowRight className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-1" />
            </motion.button>

            <motion.button
              type="button"
              onClick={onOwnerPortalClick}
              whileHover={prefersReduced ? undefined : { scale: 1.02 }}
              whileTap={prefersReduced ? undefined : { scale: 0.97 }}
              className="group inline-flex items-center gap-2 rounded-xl border border-[#FFFFFF]/35 bg-[#FFFFFF]/10 px-5 py-3.5 text-sm font-semibold text-[#FFFFFF] hover:border-[#F28C28] hover:bg-[#FFFFFF]/15 transition-colors cursor-pointer"
            >
              <Building2 className="w-4 h-4 text-[#F28C28] transition-transform duration-200 group-hover:scale-110" />
              <span>List Your Facility</span>
            </motion.button>
          </motion.div>

          {/* Numeric Network Summary */}
          <motion.div
            variants={itemVariants}
            className="pt-5 border-t border-[#FFFFFF]/18 grid grid-cols-3 gap-5 max-w-lg"
          >
            <div>
              <div className="font-mono tabular-nums text-2xl sm:text-3xl font-bold text-[#FFFFFF]">
                {openBays || 240}
                <span className="text-sm font-normal text-[#FFFFFF]/60">/{totalBays || 272}</span>
              </div>
              <div className="text-xs text-[#FFFFFF]/75 mt-1">Live Open Bays</div>
            </div>
            <div>
              <div className="font-mono tabular-nums text-2xl sm:text-3xl font-bold text-[#F28C28]">
                {evOpen || 52}
              </div>
              <div className="text-xs text-[#FFFFFF]/75 mt-1">EV Fast Chargers</div>
            </div>
            <div>
              <div className="font-mono tabular-nums text-2xl sm:text-3xl font-bold text-[#FFFFFF]">
                ₹25<span className="text-xs font-normal text-[#FFFFFF]/65">/hr+</span>
              </div>
              <div className="text-xs text-[#FFFFFF]/75 mt-1">Nagpur Starting Tariff</div>
            </div>
          </motion.div>
        </motion.div>

        {/* Right Interactive 3D Smart Parking Deck (Emerald + White + Tangerine) */}
        <motion.div
          initial={prefersReduced ? false : { opacity: 0, y: 20, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.55, delay: 0.12, ease: [0.16, 1, 0.3, 1] }}
          onMouseMove={handlePointerMove}
          onMouseLeave={handlePointerLeave}
          className="lg:col-span-6 perspective-stage relative py-4"
        >
          <motion.div
            className="preserve-3d relative mx-auto max-w-[530px]"
            style={
              prefersReduced
                ? { transform: 'rotateX(6deg) rotateY(-6deg)' }
                : { rotateX: rotateXSpring, rotateY: rotateYSpring }
            }
          >
            {/* 3D Elevation Ambient Shadow */}
            <div
              aria-hidden="true"
              className="absolute inset-x-8 -bottom-6 h-10 rounded-2xl bg-[#F28C28]/30 blur-xl"
              style={{ transform: 'translateZ(-36px)' }}
            />

            {/* Main Architectural Smart Parking Deck Card */}
            <div className="relative rounded-2xl border border-[#FFFFFF]/25 bg-[#093C2D]/95 p-5 shadow-2xl backdrop-blur-sm">
              {/* Canopy Header */}
              <div className="flex items-center justify-between pb-3.5 mb-4 border-b border-[#FFFFFF]/15">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-[#F28C28] text-[#093C2D] flex items-center justify-center">
                    <Car className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-xs font-bold text-[#FFFFFF]">Nagpur Smart Deck · Level P1</div>
                    <div className="text-[11px] text-[#FFFFFF]/70 font-mono">Live Bay Grid · EV + Covered 2W/4W</div>
                  </div>
                </div>
                <span className="inline-flex items-center gap-1.5 text-[11px] font-mono font-bold text-[#F28C28]">
                  <ShieldCheck className="w-3.5 h-3.5 animate-badge-pulse" />
                  <span>LIVE GRID</span>
                </span>
              </div>

              {/* Garage Lane & Parking Bays */}
              <div className="relative rounded-xl border border-[#FFFFFF]/15 bg-[#0F5C45]/70 p-4 overflow-hidden">
                <div
                  aria-hidden="true"
                  className="animate-sweep-beam pointer-events-none absolute inset-y-0 left-0 w-24 bg-gradient-to-r from-transparent via-[#F28C28]/20 to-transparent"
                />

                {/* Top Row: 4 Parking Bays */}
                <div className="grid grid-cols-4 gap-2.5">
                  {/* Bay A-01 Occupied White Sedan */}
                  <div className="relative h-24 rounded-lg border border-[#FFFFFF]/25 bg-[#093C2D] p-2 flex flex-col justify-between">
                    <div className="flex items-center justify-between text-[10px] font-mono text-[#FFFFFF]/75">
                      <span>A-01</span>
                      <span className="text-[#FFFFFF]/65">BUSY</span>
                    </div>
                    <div className="mx-auto w-9 h-14 rounded-md bg-[#FFFFFF] shadow-md border border-[#093C2D] relative">
                      <div className="mx-1 mt-2.5 h-3.5 rounded-xs bg-[#093C2D]" />
                      <div className="mx-1.5 mt-1 h-2 rounded-xs bg-[#0F5C45]" />
                      <div className="absolute -bottom-0.5 left-1 right-1 flex justify-between">
                        <span className="w-1.5 h-0.5 bg-[#F28C28] rounded-full" />
                        <span className="w-1.5 h-0.5 bg-[#F28C28] rounded-full" />
                      </div>
                    </div>
                  </div>

                  {/* Bay A-02 Open Standard */}
                  <div className="relative h-24 rounded-lg border border-[#F28C28]/70 bg-[#F28C28]/15 p-2 flex flex-col justify-between">
                    <div className="flex items-center justify-between text-[10px] font-mono">
                      <span className="text-[#FFFFFF]">A-02</span>
                      <span className="text-[#F28C28] font-bold">OPEN</span>
                    </div>
                    <div className="my-auto text-center">
                      <div className="font-display text-sm font-bold text-[#F28C28]">P</div>
                      <div className="text-[10px] font-mono text-[#FFFFFF]/85">4W / 2W</div>
                    </div>
                  </div>

                  {/* Bay A-03 Occupied Tangerine EV */}
                  <div className="relative h-24 rounded-lg border border-[#F28C28]/50 bg-[#093C2D] p-2 flex flex-col justify-between">
                    <div className="flex items-center justify-between text-[10px] font-mono text-[#FFFFFF]/75">
                      <span>EV-03</span>
                      <Zap className="w-3 h-3 text-[#F28C28]" />
                    </div>
                    <div className="mx-auto w-9 h-14 rounded-md bg-[#F28C28] shadow-md border border-[#FFFFFF]/60 relative">
                      <div className="mx-1 mt-2.5 h-3.5 rounded-xs bg-[#093C2D]" />
                      <div className="mx-1.5 mt-1 h-2 rounded-xs bg-[#093C2D]/80" />
                    </div>
                  </div>

                  {/* Bay A-04 Open Fast EV */}
                  <div className="relative h-24 rounded-lg border border-[#F28C28]/70 bg-[#F28C28]/15 p-2 flex flex-col justify-between">
                    <div className="flex items-center justify-between text-[10px] font-mono">
                      <span className="text-[#FFFFFF]">EV-04</span>
                      <span className="text-[#F28C28] font-bold">FAST</span>
                    </div>
                    <div className="my-auto flex flex-col items-center">
                      <Zap className="w-4 h-4 text-[#F28C28]" />
                      <span className="text-[10px] font-mono text-[#FFFFFF] mt-0.5">60kW</span>
                    </div>
                  </div>
                </div>

                {/* Central Drive Lane */}
                <div className="my-3.5 h-9 rounded-md border-y border-dashed border-[#FFFFFF]/30 bg-[#093C2D]/85 px-3 flex items-center justify-between text-[10px] font-mono text-[#FFFFFF]/80">
                  <span>ENTRY GATE</span>
                  <span className="text-[#F28C28] font-bold">───▶ DRIVE LANE ───▶</span>
                  <span>UPI PASS</span>
                </div>

                {/* Bottom Row: 4 Parking Bays */}
                <div className="grid grid-cols-4 gap-2.5">
                  <div className="relative h-24 rounded-lg border border-[#F28C28]/70 bg-[#F28C28]/15 p-2 flex flex-col justify-between">
                    <div className="flex items-center justify-between text-[10px] font-mono">
                      <span className="text-[#FFFFFF]">B-01</span>
                      <span className="text-[#F28C28] font-bold">OPEN</span>
                    </div>
                    <div className="my-auto text-center">
                      <div className="font-display text-sm font-bold text-[#F28C28]">P</div>
                      <div className="text-[10px] font-mono text-[#FFFFFF]/85">Covered</div>
                    </div>
                  </div>

                  <div className="relative h-24 rounded-lg border border-[#FFFFFF]/25 bg-[#093C2D] p-2 flex flex-col justify-between">
                    <div className="flex items-center justify-between text-[10px] font-mono text-[#FFFFFF]/75">
                      <span>B-02</span>
                      <span className="text-[#FFFFFF]/65">BUSY</span>
                    </div>
                    <div className="mx-auto w-9 h-14 rounded-md bg-[#FFFFFF] shadow-md border border-[#093C2D] relative">
                      <div className="mx-1 mt-2.5 h-3.5 rounded-xs bg-[#093C2D]" />
                      <div className="mx-1.5 mt-1 h-2 rounded-xs bg-[#0F5C45]" />
                    </div>
                  </div>

                  <div className="relative h-24 rounded-lg border border-[#F28C28]/70 bg-[#F28C28]/15 p-2 flex flex-col justify-between">
                    <div className="flex items-center justify-between text-[10px] font-mono">
                      <span className="text-[#FFFFFF]">B-03</span>
                      <span className="text-[#F28C28] font-bold">OPEN</span>
                    </div>
                    <div className="my-auto text-center">
                      <div className="font-display text-sm font-bold text-[#F28C28]">P</div>
                      <div className="text-[10px] font-mono text-[#FFFFFF]/85">SUV Bay</div>
                    </div>
                  </div>

                  <div className="relative h-24 rounded-lg border border-[#FFFFFF]/25 bg-[#093C2D] p-2 flex flex-col justify-between">
                    <div className="flex items-center justify-between text-[10px] font-mono text-[#FFFFFF]/75">
                      <span>2W-04</span>
                      <span className="text-[#F28C28] font-bold">OPEN</span>
                    </div>
                    <div className="my-auto text-center">
                      <div className="text-xs font-bold text-[#FFFFFF]">2W Zone</div>
                      <div className="text-[10px] font-mono text-[#F28C28] mt-0.5">₹20/hr</div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Interactive Nagpur Hub Markers */}
              <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-2">
                {markers.map((m) => (
                  <motion.button
                    key={m.query}
                    type="button"
                    whileHover={prefersReduced ? undefined : { y: -2 }}
                    whileTap={prefersReduced ? undefined : { scale: 0.97 }}
                    onClick={() => onQuickHubSelect(m.query)}
                    className="text-left rounded-xl border border-[#FFFFFF]/20 bg-[#0F5C45]/75 px-2.5 py-2 hover:border-[#F28C28] hover:bg-[#0F5C45] transition-colors cursor-pointer"
                  >
                    <div className="text-[11px] font-bold text-[#FFFFFF] truncate">{m.label}</div>
                    <div className="mt-0.5 flex items-center justify-between text-[10px] font-mono tabular-nums">
                      <span className="text-[#F28C28] font-bold">₹{m.rate}/hr</span>
                      <span className="text-[#FFFFFF]/80">{m.open} open</span>
                    </div>
                  </motion.button>
                ))}
              </div>
            </div>

            {/* Floating Highlight Badge (Top Right) */}
            <div
              className="animate-float-card hidden sm:flex items-center gap-2.5 rounded-xl border border-[#0F5C45]/25 bg-[#FFFFFF] text-[#093C2D] px-3.5 py-2.5 shadow-xl absolute -top-4 -right-3"
              style={{ transform: 'translateZ(36px)' }}
            >
              <div className="w-8 h-8 rounded-lg bg-[#F28C28] text-[#093C2D] flex items-center justify-center">
                <MapPin className="w-4 h-4" />
              </div>
              <div>
                <div className="text-xs font-bold">Sitabuldi Central</div>
                <div className="text-[11px] font-mono tabular-nums text-[#0F5C45]">Live Hub · Instant Pass</div>
              </div>
            </div>
          </motion.div>
        </motion.div>
      </div>
    </section>
  );
}
