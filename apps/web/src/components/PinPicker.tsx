"use client";
import { useEffect, useRef } from "react";
import type { Map as MLMap, GeoJSONSource } from "maplibre-gl";

/** Small map to drop/drag the report pin (plan 72: lokasi otomatis, bisa digeser). */
export default function PinPicker({ pos, onPick }: { pos: { lat: number; lon: number } | null; onPick: (p: { lat: number; lon: number }) => void }) {
  const el = useRef<HTMLDivElement>(null); const m = useRef<MLMap | null>(null); const cb = useRef(onPick); cb.current = onPick;
  useEffect(() => {
    let dead = false;
    import("maplibre-gl").then((ml) => {
      if (dead || !el.current) return;
      if (typeof ml.setWorkerUrl === "function") ml.setWorkerUrl("/maplibre/maplibre-gl-worker.mjs");
      const map = new ml.Map({ container: el.current, attributionControl: false, center: pos ? [pos.lon, pos.lat] : [106.85, -6.2], zoom: pos ? 14 : 9,
        style: { version: 8, sources: { b: { type: "raster", tiles: ["https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"], tileSize: 256, maxzoom: 19 }, l: { type: "raster", tiles: ["https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}"], tileSize: 256, maxzoom: 19 }, p: { type: "geojson", data: { type: "FeatureCollection", features: [] } } },
          layers: [{ id: "b", type: "raster", source: "b" }, { id: "l", type: "raster", source: "l" }, { id: "ph", type: "circle", source: "p", paint: { "circle-radius": 16, "circle-color": "#FFFFFF", "circle-opacity": 0.35 } }, { id: "pd", type: "circle", source: "p", paint: { "circle-radius": 7, "circle-color": "#0F766E", "circle-stroke-color": "#FFFFFF", "circle-stroke-width": 2.5 } }] } });
      map.addControl(new ml.NavigationControl({ showCompass: false }), "top-right");
      map.on("click", (e) => cb.current({ lat: +e.lngLat.lat.toFixed(5), lon: +e.lngLat.lng.toFixed(5) }));
      m.current = map;
      map.on("load", () => setPt(pos));
    });
    return () => { dead = true; m.current?.remove(); m.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const setPt = (p: { lat: number; lon: number } | null) => { const s = m.current?.getSource("p") as GeoJSONSource | undefined; s?.setData({ type: "FeatureCollection", features: p ? [{ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: [p.lon, p.lat] } }] : [] }); };
  useEffect(() => { if (!m.current) return; setPt(pos); if (pos) { const c = m.current.getCenter(); if (Math.abs(c.lat - pos.lat) > 0.01 || Math.abs(c.lng - pos.lon) > 0.01) m.current.jumpTo({ center: [pos.lon, pos.lat], zoom: Math.max(m.current.getZoom(), 14) }); } }, [pos]);
  return <div ref={el} className="relative h-56 w-full overflow-hidden rounded-md bg-raised" aria-label="Peta pemilih titik. Ketuk untuk memindahkan pin." data-testid="pin-picker" />;
}
