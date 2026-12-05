import { useEffect, useRef } from 'react';
import L from 'leaflet';
import type { ParkingLocation } from '../types';

interface ParkingMapProps {
  locations: ParkingLocation[];
  selectedLocationId?: string | null;
  onSelectLocation?: (location: ParkingLocation) => void;
  focusCoords?: { lat: number; lng: number } | null;
  interactivePicker?: {
    lat: number;
    lng: number;
    onPick: (lat: number, lng: number) => void;
  };
  heightClass?: string;
}

export function ParkingMap({
  locations = [],
  selectedLocationId,
  onSelectLocation,
  focusCoords,
  interactivePicker,
  heightClass = 'h-[420px]',
}: ParkingMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const safeLocations = Array.isArray(locations) ? locations : [];

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const initialLat = interactivePicker?.lat ?? safeLocations[0]?.latitude ?? 21.1458;
    const initialLng = interactivePicker?.lng ?? safeLocations[0]?.longitude ?? 79.0802;

    const map = L.map(containerRef.current, {
      center: [initialLat, initialLng],
      zoom: 13,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerGroupRef.current = group;

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !interactivePicker) return;

    const handler = (e: L.LeafletMouseEvent) => {
      interactivePicker.onPick(Number(e.latlng.lat.toFixed(6)), Number(e.latlng.lng.toFixed(6)));
    };
    map.on('click', handler);
    return () => {
      map.off('click', handler);
    };
  }, [interactivePicker]);

  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();

    if (interactivePicker) {
      const pickerIcon = L.divIcon({
        className: 'parkease-picker-pin',
        html: `<div style="width:30px;height:30px;border-radius:8px;background:#0F5C45;border:2px solid #F28C28;box-shadow:0 4px 14px rgba(9,60,45,0.35);display:flex;align-items:center;justify-content:center;color:#FFFFFF;font-weight:800;font-size:12px;">P</div>`,
        iconSize: [30, 30],
        iconAnchor: [15, 15],
      });
      L.marker([interactivePicker.lat, interactivePicker.lng], { icon: pickerIcon }).addTo(group);
      map.setView([interactivePicker.lat, interactivePicker.lng], Math.max(map.getZoom(), 13));
      return;
    }

    const bounds: L.LatLngTuple[] = [];
    for (const loc of safeLocations) {
      const isSelected = loc.id === selectedLocationId;
      const hasSlots = loc.available_slots > 0;
      const bgColor = isSelected ? '#F28C28' : '#0F5C45';
      const textColor = isSelected ? '#093C2D' : '#FFFFFF';
      const borderColor = isSelected ? '#093C2D' : hasSlots ? '#F28C28' : '#FFFFFF';
      const availColor = isSelected ? '#093C2D' : hasSlots ? '#F28C28' : 'rgba(255,255,255,0.6)';
      const safePrice = Number.isFinite(Number(loc.price_per_hour)) ? Number(loc.price_per_hour) : 0;
      const safeAvail = Number.isFinite(Number(loc.available_slots)) ? Number(loc.available_slots) : 0;
      const safeTotal = Number.isFinite(Number(loc.total_slots)) ? Number(loc.total_slots) : 0;

      const markerIcon = L.divIcon({
        className: 'parkease-price-pin',
        html: `<div style="display:inline-flex;align-items:center;gap:4px;padding:4px 8px;border-radius:7px;background:${bgColor};color:${textColor};font-family:'JetBrains Mono',monospace;font-size:11px;font-weight:700;border:1.5px solid ${borderColor};box-shadow:0 6px 14px rgba(9,60,45,0.28);white-space:nowrap;">
          <span>₹${Number.isInteger(safePrice) ? safePrice : safePrice.toFixed(2)}</span>
          <span style="opacity:0.55;">·</span>
          <span style="color:${availColor};">${safeAvail}</span>
        </div>`,
        iconSize: [86, 28],
        iconAnchor: [43, 14],
      });

      const marker = L.marker([loc.latitude, loc.longitude], { icon: markerIcon });
      const tooltipEl = document.createElement('span');
      tooltipEl.textContent = `${loc.name} (${safeAvail}/${safeTotal} open)`;
      marker.bindTooltip(tooltipEl, {
        direction: 'top',
        offset: [0, -12],
      });
      marker.on('click', () => {
        onSelectLocation?.(loc);
      });
      marker.addTo(group);
      bounds.push([loc.latitude, loc.longitude]);
    }

    if (focusCoords) {
      map.setView([focusCoords.lat, focusCoords.lng], 14, { animate: true });
    } else if (selectedLocationId) {
      const sel = safeLocations.find((l) => l.id === selectedLocationId);
      if (sel) {
        map.panTo([sel.latitude, sel.longitude], { animate: true });
      }
    } else if (bounds.length > 0) {
      map.fitBounds(bounds, { padding: [36, 36], maxZoom: 14 });
    }
  }, [locations, selectedLocationId, focusCoords, interactivePicker, onSelectLocation]);

  return (
    <div className={`relative w-full ${heightClass} rounded-xl overflow-hidden border border-[#0F5C45]/15 bg-[#F2F7F5]`}>
      <div ref={containerRef} className="w-full h-full" />
      {interactivePicker && (
        <div className="absolute bottom-3 left-3 z-[400] bg-[#093C2D]/95 text-[#FFFFFF] border border-[#F28C28] px-3 py-1.5 rounded-lg text-xs font-mono tabular-nums shadow-lg">
          Click Nagpur map to set pin · {interactivePicker.lat.toFixed(5)}, {interactivePicker.lng.toFixed(5)}
        </div>
      )}
    </div>
  );
}
