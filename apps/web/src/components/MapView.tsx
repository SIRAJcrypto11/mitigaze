"use client";
import type * as GeoJSON from "geojson";
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import type { Map as MLMap, StyleSpecification, GeoJSONSource, MapGeoJSONFeature } from "maplibre-gl";
import { api } from "@/lib/api";

export type LayerKey = "flood" | "reports" | "earthquakes" | "evacuation" | "risk-zones";
export interface Selection { layer: LayerKey; props: Record<string, unknown>; lngLat: [number, number]; geometry?: GeoJSON.Geometry; }
export interface MapHandle { flyTo: (lon: number, lat: number, zoom?: number) => void; }

const STYLE: Record<"dark" | "light", string> = {
  dark: "https://tiles.openfreemap.org/styles/dark",
  light: "https://tiles.openfreemap.org/styles/positron",
};
const RASTER_FALLBACK: StyleSpecification = {
  version: 8,
  sources: { osm: { type: "raster", tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"], tileSize: 256, maxzoom: 19 } },
  layers: [{ id: "osm", type: "raster", source: "osm" }],
};
const LAYERS: LayerKey[] = ["risk-zones", "flood", "reports", "earthquakes", "evacuation"];
const INTERACTIVE = ["flood-fill", "reports-pt", "earthquakes-pt", "evacuation-pt", "risk-fill"];

function cssVar(name: string) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim(); }

interface Props {
  theme: "dark" | "light"; visible: Record<LayerKey, boolean>; refreshKey: number;
  onSelect: (s: Selection | null) => void; onState?: (s: { loading: boolean; error: string | null; stale: boolean; counts: Partial<Record<LayerKey, number>> }) => void;
}

export const MapView = forwardRef<MapHandle, Props>(function MapView({ theme, visible, refreshKey, onSelect, onState }, ref) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<MLMap | null>(null);
  const data = useRef<Partial<Record<LayerKey, GeoJSON.FeatureCollection>>>({});
  const visRef = useRef(visible);
  const [ready, setReady] = useState(false);
  const [glError, setGlError] = useState<string | null>(null);
  const cb = useRef({ onSelect, onState });
  cb.current = { onSelect, onState };

  useImperativeHandle(ref, () => ({ flyTo: (lon, lat, zoom = 13) => map.current?.flyTo({ center: [lon, lat], zoom, duration: 600 }) }), []);

  const paint = () => {
    const m = map.current;
    if (!m || !m.isStyleLoaded()) return;
    const danger = cssVar("--danger"), accent = cssVar("--accent"), success = cssVar("--success"), ink = cssVar("--ink"), canvas = cssVar("--canvas"), muted = cssVar("--muted");
    const op = parseFloat(cssVar("--flood-opacity")) || 0.25;
    const floodFill = cssVar("--flood-fill"), floodLine = cssVar("--flood-line"), warn = cssVar("--warning-dot"), dangerDot = cssVar("--danger-dot"), okDot = cssVar("--success-dot");
    for (const k of LAYERS) {
      const fc = data.current[k] || { type: "FeatureCollection", features: [] };
      const src = m.getSource(k) as GeoJSONSource | undefined;
      if (src) src.setData(fc); else m.addSource(k, { type: "geojson", data: fc });
    }
    const add = (spec: Parameters<MLMap["addLayer"]>[0]) => { if (!m.getLayer(spec.id)) m.addLayer(spec); };
    add({ id: "risk-fill", type: "fill", source: "risk-zones", paint: { "fill-color": ["match", ["get", "level"], "bahaya", danger, "siaga", warn, "waspada", warn, okDot], "fill-opacity": ["match", ["get", "level"], "normal", 0.06, 0.14] } });
    add({ id: "risk-line", type: "line", source: "risk-zones", paint: { "line-color": ["match", ["get", "level"], "bahaya", danger, "siaga", warn, "waspada", warn, muted], "line-width": 1, "line-dasharray": [2, 2] } });
    add({ id: "flood-fill", type: "fill", source: "flood", paint: { "fill-color": floodFill, "fill-opacity": ["case", ["boolean", ["feature-state", "hover"], false], Math.min(0.6, op + 0.15), op] } });
    add({ id: "flood-line", type: "line", source: "flood", paint: { "line-color": floodLine, "line-width": 2 } });
    add({ id: "evacuation-pt", type: "circle", source: "evacuation", paint: { "circle-radius": 7, "circle-color": success, "circle-stroke-color": canvas, "circle-stroke-width": 2 } });
    add({ id: "earthquakes-pt", type: "circle", source: "earthquakes", paint: { "circle-radius": ["interpolate", ["linear"], ["get", "magnitude"], 3, 5, 5, 10, 7, 18], "circle-color": danger, "circle-opacity": 0.25, "circle-stroke-color": danger, "circle-stroke-width": 1.5 } });
    add({ id: "reports-pt", type: "circle", source: "reports", paint: { "circle-radius": 6, "circle-color": ["case", ["get", "verified_by_satellite"], success, ["==", ["get", "status"], "verified"], ink, accent], "circle-stroke-color": canvas, "circle-stroke-width": 2 } });
    const v = visRef.current;
    const set = (id: string, on: boolean) => m.getLayer(id) && m.setLayoutProperty(id, "visibility", on ? "visible" : "none");
    set("risk-fill", v["risk-zones"]); set("risk-line", v["risk-zones"]); set("flood-fill", v.flood); set("flood-line", v.flood);
    set("reports-pt", v.reports); set("earthquakes-pt", v.earthquakes); set("evacuation-pt", v.evacuation);
  };

  // init
  useEffect(() => {
    let cancelled = false;
    let fallbackTimer: ReturnType<typeof setTimeout> | undefined;
    (async () => {
      const ml = await import("maplibre-gl");
      if (typeof ml.setWorkerUrl === "function") ml.setWorkerUrl("/maplibre/maplibre-gl-worker.mjs");
      if (cancelled || !el.current) return;
      try {
        const m = new ml.Map({ container: el.current, style: STYLE[theme], center: [106.86, -6.22], zoom: 11, attributionControl: false, dragRotate: false, canvasContextAttributes: { preserveDrawingBuffer: true, antialias: true } });
        const ro = new ResizeObserver(() => m.resize());
        ro.observe(el.current);
        m.once("remove", () => ro.disconnect());
        map.current = m;
        m.addControl(new ml.NavigationControl({ showCompass: false }), "bottom-right");
        let styled = false;
        fallbackTimer = setTimeout(() => { if (!styled) m.setStyle(RASTER_FALLBACK); }, 9000);
        m.on("style.load", () => { styled = true; paint(); setReady(true); });
        m.on("error", (e) => { if (!styled && String(e?.error?.message || "").match(/style|fetch|Failed/i)) { styled = true; m.setStyle(RASTER_FALLBACK); } });
        m.on("click", (e) => {
          const layers = INTERACTIVE.filter((l) => m.getLayer(l));
          const f: MapGeoJSONFeature | undefined = m.queryRenderedFeatures(e.point, { layers })[0];
          if (!f) { cb.current.onSelect(null); return; }
          const layer = (f.source as LayerKey);
          cb.current.onSelect({ layer, props: f.properties as Record<string, unknown>, lngLat: [e.lngLat.lng, e.lngLat.lat], geometry: f.geometry });
        });
        m.on("mousemove", (e) => {
          const layers = INTERACTIVE.filter((l) => m.getLayer(l));
          m.getCanvas().style.cursor = m.queryRenderedFeatures(e.point, { layers }).length ? "pointer" : "";
        });
      } catch {
        setGlError("Peta gagal dimuat. Coba lagi.");
        cb.current.onState?.({ loading: false, error: "webgl", stale: false, counts: {} });
      }
    })();
    return () => { cancelled = true; if (fallbackTimer) clearTimeout(fallbackTimer); map.current?.remove(); map.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // theme switch: swap basemap, re-add overlays after style.load
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    m.setStyle(STYLE[theme]);
  }, [theme, ready]);

  // data
  useEffect(() => {
    let alive = true;
    (async () => {
      cb.current.onState?.({ loading: true, error: null, stale: false, counts: {} });
      const results = await Promise.allSettled(LAYERS.map((k) => api<GeoJSON.FeatureCollection>("/api/v1/layers/" + k)));
      if (!alive) return;
      const counts: Partial<Record<LayerKey, number>> = {};
      let stale = false, failed = 0;
      results.forEach((r, i) => {
        if (r.status === "fulfilled") { data.current[LAYERS[i]] = r.value.data; counts[LAYERS[i]] = r.value.data.features.length; stale ||= r.value.stale; }
        else failed++;
      });
      paint();
      cb.current.onState?.({ loading: false, error: failed === LAYERS.length ? "Peta gagal dimuat. Coba lagi." : null, stale: stale || (failed > 0 && failed < LAYERS.length), counts });
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshKey, ready]);

  useEffect(() => { visRef.current = visible; paint(); }, [visible]);

  return (
    <div className="absolute inset-0">
      <div ref={el} className="absolute inset-0" data-testid="map" aria-label="Peta risiko bencana" role="region" />
      {!ready && !glError && <div className="skel absolute inset-0 rounded-none" aria-label="Memuat peta" />}
      {glError && <div className="absolute inset-0 flex items-center justify-center bg-surface p-6 text-center text-sm text-muted">{glError}</div>}
    </div>
  );
});
