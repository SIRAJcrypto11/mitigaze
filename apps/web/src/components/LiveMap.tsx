"use client";
import type * as GeoJSON from "geojson";
import { memo, useEffect, useRef } from "react";
import type { Map as MLMap, GeoJSONSource, StyleSpecification } from "maplibre-gl";

export type Basemap = "terang" | "satelit" | "s2";
export type Overlay = "radar" | "sentinel" | "quakes" | "floods" | "reports" | "rivers";
export type FC = GeoJSON.FeatureCollection;
export interface Picked { layer: string; props: Record<string, unknown>; lngLat: [number, number] }
interface Props {
  basemap: Basemap; overlays: Record<Overlay, boolean>; radarPath: string | null; radarHost: string;
  quakes?: FC; sentinel?: FC; floods?: FC; reports?: FC; rivers?: FC; riversFallback?: boolean; point: [number, number] | null; center: [number, number]; zoom: number; flyKey: number;
  onPick: (lon: number, lat: number) => void; onFeature: (f: Picked | null) => void; onBounds: (b: [number, number, number, number]) => void; onSettle?: (b: [number, number, number, number], zoom: number) => void; onReady?: () => void;
}
const EMPTY: FC = { type: "FeatureCollection", features: [] };
const STYLE: StyleSpecification = {
  version: 8,
  glyphs: "https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf",
  sources: {
    carto: { type: "raster", tiles: ["https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}"], tileSize: 256, maxzoom: 16, attribution: "Esri, HERE, Garmin, © OpenStreetMap" },
    cartoRef: { type: "raster", tiles: ["https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}"], tileSize: 256, maxzoom: 16 },
    esri: { type: "raster", tiles: ["https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"], tileSize: 256, maxzoom: 19, attribution: "Esri World Imagery" },
    eox: { type: "raster", tiles: ["https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2024_3857/default/GoogleMapsCompatible/{z}/{y}/{x}.jpg"], tileSize: 256, maxzoom: 15, attribution: "Sentinel-2 cloudless 2024 by EOX (Copernicus data)" },
    labels: { type: "raster", tiles: ["https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}"], tileSize: 256, maxzoom: 19 },
    rivers: { type: "geojson", data: EMPTY }, ofm: { type: "vector", url: "https://tiles.openfreemap.org/planet", attribution: "OpenFreeMap © OpenMapTiles · © OpenStreetMap" },
    sentinel: { type: "geojson", data: EMPTY }, floods: { type: "geojson", data: EMPTY }, reports: { type: "geojson", data: EMPTY }, quakes: { type: "geojson", data: EMPTY }, point: { type: "geojson", data: EMPTY },
  },
  layers: [
    { id: "bg", type: "background", paint: { "background-color": "#E9EDF1" } },
    { id: "carto", type: "raster", source: "carto" },
    { id: "cartoRef", type: "raster", source: "cartoRef" },
    { id: "esri", type: "raster", source: "esri", layout: { visibility: "none" } },
    { id: "eox", type: "raster", source: "eox", layout: { visibility: "none" } },
    { id: "labels", type: "raster", source: "labels", layout: { visibility: "none" } },
    // v4.0 river network & floodplain corridor (OSM hydrography via /api/v4/rivers; OpenFreeMap vector tiles only when Overpass is busy)
    { id: "rivers-vt-buffer", type: "line", source: "ofm", "source-layer": "waterway", minzoom: 11, filter: ["in", ["get", "class"], ["literal", ["river", "canal"]]], layout: { "line-cap": "round", "line-join": "round", visibility: "none" }, paint: { "line-color": "rgba(14, 165, 233, 0.22)", "line-width": ["interpolate", ["linear"], ["zoom"], 11, 14, 15, 22], "line-blur": 2 } },
    { id: "rivers-vt-line", type: "line", source: "ofm", "source-layer": "waterway", minzoom: 11, filter: ["in", ["get", "class"], ["literal", ["river", "canal"]]], layout: { "line-cap": "round", "line-join": "round", visibility: "none" }, paint: { "line-color": "#0284c7", "line-width": 2.5 } },
    { id: "rivers-vt-label", type: "symbol", source: "ofm", "source-layer": "waterway", minzoom: 12, filter: ["all", ["in", ["get", "class"], ["literal", ["river", "canal"]]], ["has", "name"]], layout: { visibility: "none", "symbol-placement": "line", "text-field": ["get", "name"], "text-font": ["Open Sans Semibold"], "text-size": 12, "text-letter-spacing": 0.04, "symbol-spacing": 220, "text-max-angle": 80 }, paint: { "text-color": "#075985", "text-halo-color": "#ffffff", "text-halo-width": 1.6 } },
    { id: "rivers-buffer", type: "line", source: "rivers", minzoom: 11, layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "rgba(14, 165, 233, 0.22)", "line-width": ["interpolate", ["linear"], ["zoom"], 11, 14, 15, 22], "line-blur": 2 } },
    { id: "rivers-line", type: "line", source: "rivers", minzoom: 11, layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#0284c7", "line-width": 2.5 } },
    { id: "rivers-label", type: "symbol", source: "rivers", minzoom: 12, filter: ["has", "name"], layout: { "symbol-placement": "line", "text-field": ["get", "name"], "text-font": ["Open Sans Semibold"], "text-size": 12, "text-letter-spacing": 0.04, "symbol-spacing": 220, "text-max-angle": 80 }, paint: { "text-color": "#075985", "text-halo-color": "#ffffff", "text-halo-width": 1.6 } },
    { id: "sentinel-fill", type: "fill", source: "sentinel", paint: { "fill-color": ["match", ["get", "mission"], "S1", "#0F766E", "#B45309"], "fill-opacity": ["case", ["boolean", ["feature-state", "sel"], false], 0.2, 0] } },
    { id: "sentinel-line", type: "line", source: "sentinel", paint: { "line-color": ["match", ["get", "mission"], "S1", "#0F766E", "#B45309"], "line-width": ["case", ["==", ["get", "mission"], "S1"], 1.5, 0.75], "line-opacity": ["case", ["==", ["get", "mission"], "S1"], 0.9, 0.45], "line-dasharray": [3, 2] } },
    { id: "floods-fill", type: "fill", source: "floods", paint: { "fill-color": "#1D4ED8", "fill-opacity": 0.35 } },
    { id: "floods-line", type: "line", source: "floods", paint: { "line-color": "#1D4ED8", "line-width": 1.5 } },
    { id: "reports-pt", type: "circle", source: "reports", paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 4, 3.5, 12, 7], "circle-color": ["match", ["get", "source"], "PetaBencana.id", "#1D4ED8", "#0F766E"], "circle-stroke-color": "#FFFFFF", "circle-stroke-width": 1.5 } },
    { id: "quakes-halo", type: "circle", source: "quakes", paint: { "circle-radius": ["interpolate", ["linear"], ["get", "magnitude"], 3, 6, 5, 14, 7, 30], "circle-color": "#DC2626", "circle-opacity": 0.14 } },
    { id: "quakes-pt", type: "circle", source: "quakes", paint: { "circle-radius": ["interpolate", ["linear"], ["get", "magnitude"], 3, 3, 5, 5, 7, 8], "circle-color": "#DC2626", "circle-stroke-color": "#FFFFFF", "circle-stroke-width": 1.5 } },
    { id: "point-halo", type: "circle", source: "point", paint: { "circle-radius": 18, "circle-color": "#0F172A", "circle-opacity": 0.12 } },
    { id: "point-dot", type: "circle", source: "point", paint: { "circle-radius": 6, "circle-color": "#0F172A", "circle-stroke-color": "#FFFFFF", "circle-stroke-width": 2.5 } },
  ],
};
const INTERACTIVE = ["quakes-pt", "reports-pt", "floods-fill", "sentinel-fill"];
const OVL: Record<Overlay, string[]> = { radar: ["radar"], sentinel: ["sentinel-fill", "sentinel-line"], quakes: ["quakes-halo", "quakes-pt"], floods: ["floods-fill", "floods-line"], reports: ["reports-pt"], rivers: ["rivers-buffer", "rivers-line", "rivers-label"] };

function LiveMapImpl(p: Props) {
  const el = useRef<HTMLDivElement>(null);
  const m = useRef<MLMap | null>(null);
  const loaded = useRef(false);
  const cb = useRef(p); cb.current = p;
  const selId = useRef<string | number | null>(null);

  useEffect(() => {
    let dead = false;
    (async () => {
      const ml = await import("maplibre-gl");
      if (typeof ml.setWorkerUrl === "function") ml.setWorkerUrl("/maplibre/maplibre-gl-worker.mjs");
      if (dead || !el.current) return;
      const map = new ml.Map({ container: el.current, style: STYLE, center: cb.current.center, zoom: cb.current.zoom, attributionControl: false, dragRotate: false, pitchWithRotate: false, maxPitch: 0, fadeDuration: 150, minZoom: 3.5, maxBounds: [[80, -20], [155, 16]] });
      (window as unknown as { __mgMap?: unknown }).__mgMap = map;
      map.touchZoomRotate.disableRotation();
      m.current = map;
      new ResizeObserver(() => map.resize()).observe(el.current);
      map.on("load", () => { loaded.current = true; sync(); cb.current.onReady?.(); emitBounds(); const b = map.getBounds(); cb.current.onSettle?.([b.getWest(), b.getSouth(), b.getEast(), b.getNorth()], map.getZoom()); });
      const emitBounds = () => { const b = map.getBounds(); cb.current.onBounds([b.getWest(), b.getSouth(), b.getEast(), b.getNorth()]); };
      map.on("moveend", emitBounds);
      let settleT: ReturnType<typeof setTimeout> | undefined;
      map.on("moveend", () => { clearTimeout(settleT); settleT = setTimeout(() => { const b = map.getBounds(); cb.current.onSettle?.([b.getWest(), b.getSouth(), b.getEast(), b.getNorth()], map.getZoom()); }, 500); });
      map.on("click", (e) => {
        const layers = INTERACTIVE.filter((l) => map.getLayer(l) && map.getLayoutProperty(l, "visibility") !== "none");
        const fs = map.queryRenderedFeatures([[e.point.x - 6, e.point.y - 6], [e.point.x + 6, e.point.y + 6]], { layers });
        const f = fs[0];
        if (selId.current != null) map.setFeatureState({ source: "sentinel", id: selId.current }, { sel: false });
        selId.current = null;
        if (!f) { cb.current.onFeature(null); cb.current.onPick(e.lngLat.lng, e.lngLat.lat); return; }
        if (f.source === "sentinel" && f.id != null) { selId.current = f.id; map.setFeatureState({ source: "sentinel", id: f.id }, { sel: true }); }
        cb.current.onFeature({ layer: f.source, props: f.properties as Record<string, unknown>, lngLat: [e.lngLat.lng, e.lngLat.lat] });
      });
      map.on("mousemove", (e) => { const layers = INTERACTIVE.filter((l) => map.getLayer(l)); map.getCanvas().style.cursor = map.queryRenderedFeatures(e.point, { layers }).length ? "pointer" : "crosshair"; });
    })();
    return () => { dead = true; m.current?.remove(); m.current = null; loaded.current = false; };
  }, []);

  const sync = () => {
    const map = m.current; if (!map || !loaded.current) return;
    const c = cb.current;
    const vis = (id: string, on: boolean) => { if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", on ? "visible" : "none"); };
    vis("carto", c.basemap === "terang"); vis("cartoRef", c.basemap === "terang"); vis("esri", c.basemap === "satelit"); vis("eox", c.basemap === "s2"); vis("labels", c.basemap !== "terang");
    // radar source swaps only when the frame path changes
    const want = c.radarPath ? c.radarHost + c.radarPath + "/256/{z}/{x}/{y}/2/1_1.png" : null;
    const src = map.getSource("radar") as unknown as { tiles?: string[] } | undefined;
    if (want && (!src || src.tiles?.[0] !== want)) {
      if (map.getLayer("radar")) map.removeLayer("radar"); if (map.getSource("radar")) map.removeSource("radar");
      map.addSource("radar", { type: "raster", tiles: [want], tileSize: 256, maxzoom: 7, attribution: "RainViewer" });
      map.addLayer({ id: "radar", type: "raster", source: "radar", maxzoom: 11, paint: { "raster-opacity": 0.6, "raster-fade-duration": 0, "raster-resampling": "linear" } }, "sentinel-fill");
    }
    (Object.keys(OVL) as Overlay[]).forEach((k) => OVL[k].forEach((id) => vis(id, c.overlays[k])));
    vis("rivers-vt-buffer", c.overlays.rivers && !!c.riversFallback); vis("rivers-vt-line", c.overlays.rivers && !!c.riversFallback); vis("rivers-vt-label", c.overlays.rivers && !!c.riversFallback);
    const sat = c.basemap !== "terang";
    for (const id of ["rivers-line", "rivers-vt-line"]) if (map.getLayer(id)) map.setPaintProperty(id, "line-color", sat ? "#38bdf8" : "#0284c7");
    for (const id of ["rivers-label", "rivers-vt-label"]) if (map.getLayer(id)) { map.setPaintProperty(id, "text-color", sat ? "#e0f2fe" : "#075985"); map.setPaintProperty(id, "text-halo-color", sat ? "#0c4a6e" : "#ffffff"); }
  };

  useEffect(sync, [p.basemap, p.overlays, p.radarPath, p.riversFallback]);
  useEffect(() => { const s = m.current?.getSource("rivers") as GeoJSONSource | undefined; if (loaded.current && s && p.rivers) s.setData(p.rivers); }, [p.rivers]);
  useEffect(() => { const s = m.current?.getSource("quakes") as GeoJSONSource | undefined; if (loaded.current && s && p.quakes) s.setData(p.quakes); }, [p.quakes]);
  useEffect(() => { const s = m.current?.getSource("sentinel") as GeoJSONSource | undefined; if (loaded.current && s && p.sentinel) s.setData(p.sentinel); }, [p.sentinel]);
  useEffect(() => { const s = m.current?.getSource("floods") as GeoJSONSource | undefined; if (loaded.current && s && p.floods) s.setData(p.floods); }, [p.floods]);
  useEffect(() => { const s = m.current?.getSource("reports") as GeoJSONSource | undefined; if (loaded.current && s && p.reports) s.setData(p.reports); }, [p.reports]);
  useEffect(() => { const s = m.current?.getSource("point") as GeoJSONSource | undefined; if (loaded.current && s) s.setData(p.point ? { type: "FeatureCollection", features: [{ type: "Feature", geometry: { type: "Point", coordinates: p.point }, properties: {} }] } : EMPTY); }, [p.point]);
  useEffect(() => { if (p.flyKey && m.current) m.current.flyTo({ center: p.center, zoom: p.zoom, duration: 700, essential: true }); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [p.flyKey]);
  // first data after load
  useEffect(() => { const t = setInterval(() => { if (loaded.current) { clearInterval(t); const map = m.current!; for (const k of ["quakes", "sentinel", "floods", "reports", "rivers"] as const) { const d = cb.current[k]; if (d) (map.getSource(k) as GeoJSONSource).setData(d); } const pt = cb.current.point; if (pt) (map.getSource("point") as GeoJSONSource).setData({ type: "FeatureCollection", features: [{ type: "Feature", geometry: { type: "Point", coordinates: pt }, properties: {} }] }); sync(); } }, 100); return () => clearInterval(t); }, []);

  return (
    // maplibre-gl.css forces .maplibregl-map{position:relative}, which beat "absolute inset-0" and collapsed the old map to 0px height. Size the container explicitly.
    <div className="absolute inset-0 bg-[#E9EDF1]"><div ref={el} style={{ width: "100%", height: "100%" }} data-testid="map" role="region" aria-label="Peta interaktif MitiGaze" /></div>
  );
}
export const LiveMap = memo(LiveMapImpl);
