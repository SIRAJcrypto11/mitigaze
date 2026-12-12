"use client";
import type * as GeoJSON from "geojson";
import { memo, useEffect, useRef } from "react";
import type { Map as MLMap, GeoJSONSource, StyleSpecification } from "maplibre-gl";
import { MC } from "@/lib/mapColors";

export type Basemap = "terang" | "satelit" | "s2";
export type Overlay = "radar" | "sentinel" | "quakes" | "floods" | "reports" | "rivers";
export type FC = GeoJSON.FeatureCollection;
export interface Picked { layer: string; props: Record<string, unknown>; lngLat: [number, number] }
interface Props {
  basemap: Basemap; overlays: Record<Overlay, boolean>; radarPath: string | null; radarHost: string;
  quakes?: FC; sentinel?: FC; floods?: FC; reports?: FC; point: [number, number] | null; center: [number, number]; zoom: number; flyKey: number;
  onPick: (lon: number, lat: number) => void; onFeature: (f: Picked | null) => void; onBounds: (b: [number, number, number, number]) => void; onReady?: () => void;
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
    ofm: { type: "vector", url: "https://tiles.openfreemap.org/planet", attribution: "OpenFreeMap © OpenMapTiles · © OpenStreetMap" },
    sentinel: { type: "geojson", data: EMPTY }, floods: { type: "geojson", data: EMPTY }, reports: { type: "geojson", data: EMPTY }, quakes: { type: "geojson", data: EMPTY }, point: { type: "geojson", data: EMPTY },
  },
  layers: [
    { id: "bg", type: "background", paint: { "background-color": "#E9EDF1" } },
    { id: "carto", type: "raster", source: "carto" },
    { id: "cartoRef", type: "raster", source: "cartoRef" },
    { id: "esri", type: "raster", source: "esri", layout: { visibility: "none" } },
    { id: "eox", type: "raster", source: "eox", layout: { visibility: "none" } },
    { id: "labels", type: "raster", source: "labels", layout: { visibility: "none" } },
    // v4.1 river network: OpenFreeMap vector tiles (OSM waterway/water) are the PRIMARY, always-on source. CDN-cached tiles are continuous across tile borders: no per-viewport Overpass fetch, no clipping.
    { id: "mitigaze-water-body-fill", type: "fill", source: "ofm", "source-layer": "water", minzoom: 7, filter: ["in", ["get", "class"], ["literal", ["river", "lake", "canal", "reservoir"]]], layout: { visibility: "visible" }, paint: { "fill-color": MC.waterFill, "fill-opacity": ["interpolate", ["linear"], ["zoom"], 7, 0.18, 12, 0.3, 16, 0.38] } },
    { id: "mitigaze-rivers-corridor", type: "line", source: "ofm", "source-layer": "waterway", minzoom: 8, filter: ["in", ["get", "class"], ["literal", ["river", "canal", "stream", "drain"]]], layout: { "line-cap": "round", "line-join": "round", visibility: "visible" },
      paint: { "line-color": MC.riverGlow, "line-blur": 2.5, "line-width": ["interpolate", ["exponential", 1.4], ["zoom"], 8, ["match", ["get", "class"], ["river", "canal"], 7, 3], 12, ["match", ["get", "class"], ["river", "canal"], 18, 9], 15, ["match", ["get", "class"], ["river", "canal"], 34, 18], 18, ["match", ["get", "class"], ["river", "canal"], 72, 36]] } },
    { id: "mitigaze-rivers-centerline", type: "line", source: "ofm", "source-layer": "waterway", minzoom: 8, filter: ["in", ["get", "class"], ["literal", ["river", "canal", "stream", "drain"]]], layout: { "line-cap": "round", "line-join": "round", visibility: "visible" },
      paint: { "line-color": MC.riverLine, "line-opacity": ["match", ["get", "class"], ["river", "canal"], 1, 0.9], "line-width": ["interpolate", ["exponential", 1.3], ["zoom"], 8, ["match", ["get", "class"], ["river", "canal"], 1.8, 0.8], 12, ["match", ["get", "class"], ["river", "canal"], 3.2, 1.6], 15, ["match", ["get", "class"], ["river", "canal"], 5, 2.8], 18, ["match", ["get", "class"], ["river", "canal"], 9, 5]] } },
    { id: "mitigaze-rivers-ditch", type: "line", source: "ofm", "source-layer": "waterway", minzoom: 13, filter: ["==", ["get", "class"], "ditch"], layout: { "line-cap": "round", "line-join": "round", visibility: "visible" }, paint: { "line-color": MC.riverLineSat, "line-opacity": 0.75, "line-width": ["interpolate", ["linear"], ["zoom"], 13, 0.7, 16, 1.6, 18, 3] } },
    { id: "mitigaze-rivers-label", type: "symbol", source: "ofm", "source-layer": "waterway", minzoom: 11, filter: ["all", ["in", ["get", "class"], ["literal", ["river", "canal", "stream"]]], ["any", ["has", "name:id"], ["has", "name"]]], layout: { visibility: "visible", "symbol-placement": "line", "text-field": ["coalesce", ["get", "name:id"], ["get", "name"]], "text-font": ["Open Sans Semibold"], "text-size": ["interpolate", ["linear"], ["zoom"], 11, 11, 16, 14], "text-letter-spacing": 0.04, "symbol-spacing": 240, "text-max-angle": 80, "text-padding": 4 }, paint: { "text-color": "#ffffff", "text-halo-color": "#0c4a6e", "text-halo-width": 1.8 } },
    { id: "mitigaze-water-label", type: "symbol", source: "ofm", "source-layer": "water_name", minzoom: 10, filter: ["any", ["has", "name:id"], ["has", "name"]], layout: { visibility: "visible", "text-field": ["coalesce", ["get", "name:id"], ["get", "name"]], "text-font": ["Open Sans Semibold"], "text-size": ["interpolate", ["linear"], ["zoom"], 10, 11, 16, 14], "text-max-width": 7, "text-padding": 4 }, paint: { "text-color": "#ffffff", "text-halo-color": "#0c4a6e", "text-halo-width": 1.8 } },
    { id: "sentinel-fill", type: "fill", source: "sentinel", paint: { "fill-color": ["match", ["get", "mission"], "S1", MC.s1, MC.s2], "fill-opacity": ["case", ["boolean", ["feature-state", "sel"], false], 0.2, 0] } },
    { id: "sentinel-line", type: "line", source: "sentinel", paint: { "line-color": ["match", ["get", "mission"], "S1", MC.s1, MC.s2], "line-width": ["case", ["==", ["get", "mission"], "S1"], 1.5, 0.75], "line-opacity": ["case", ["==", ["get", "mission"], "S1"], 0.9, 0.45], "line-dasharray": [3, 2] } },
    { id: "floods-fill", type: "fill", source: "floods", paint: { "fill-color": MC.flood, "fill-opacity": 0.35 } },
    { id: "floods-line", type: "line", source: "floods", paint: { "line-color": MC.flood, "line-width": 1.5 } },
    { id: "reports-pt", type: "circle", source: "reports", paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 4, 3.5, 12, 7], "circle-color": ["match", ["get", "source"], "PetaBencana.id", MC.reportPB, MC.reportCommunity], "circle-stroke-color": "#FFFFFF", "circle-stroke-width": 1.5 } },
    // v4.2: citizen "Butuh bantuan" requests get a red ring so the legend symbol is unambiguous
    { id: "reports-aid", type: "circle", source: "reports", filter: ["==", ["get", "report_kind"], "aid"], paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 4, 5.5, 12, 9], "circle-color": MC.reportCommunity, "circle-stroke-color": MC.aidRing, "circle-stroke-width": 3 } },
    { id: "quakes-halo", type: "circle", source: "quakes", paint: { "circle-radius": ["interpolate", ["linear"], ["get", "magnitude"], 3, 6, 5, 14, 7, 30], "circle-color": MC.quake, "circle-opacity": 0.14 } },
    { id: "quakes-pt", type: "circle", source: "quakes", paint: { "circle-radius": ["interpolate", ["linear"], ["get", "magnitude"], 3, 3, 5, 5, 7, 8], "circle-color": MC.quake, "circle-stroke-color": "#FFFFFF", "circle-stroke-width": 1.5 } },
    { id: "point-halo", type: "circle", source: "point", paint: { "circle-radius": 18, "circle-color": MC.point, "circle-opacity": 0.12 } },
    { id: "point-dot", type: "circle", source: "point", paint: { "circle-radius": 6, "circle-color": MC.point, "circle-stroke-color": "#FFFFFF", "circle-stroke-width": 2.5 } },
  ],
};
const INTERACTIVE = ["quakes-pt", "reports-aid", "reports-pt", "floods-fill", "sentinel-fill"];
const OVL: Record<Overlay, string[]> = { radar: ["radar"], sentinel: ["sentinel-fill", "sentinel-line"], quakes: ["quakes-halo", "quakes-pt"], floods: ["floods-fill", "floods-line"], reports: ["reports-pt", "reports-aid"], rivers: ["mitigaze-water-body-fill", "mitigaze-rivers-corridor", "mitigaze-rivers-centerline", "mitigaze-rivers-ditch", "mitigaze-rivers-label", "mitigaze-water-label"] };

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
      map.on("load", () => { loaded.current = true; sync(); cb.current.onReady?.(); emitBounds(); });
      const emitBounds = () => { const b = map.getBounds(); cb.current.onBounds([b.getWest(), b.getSouth(), b.getEast(), b.getNorth()]); };
      map.on("moveend", emitBounds);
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
    const sat = c.basemap !== "terang";
    if (map.getLayer("mitigaze-rivers-centerline")) map.setPaintProperty("mitigaze-rivers-centerline", "line-color", sat ? MC.riverLineSat : MC.riverLineLight);
    if (map.getLayer("mitigaze-water-body-fill")) map.setPaintProperty("mitigaze-water-body-fill", "fill-color", sat ? MC.waterFillSat : MC.waterFill);
    for (const id of ["mitigaze-rivers-label", "mitigaze-water-label"]) if (map.getLayer(id)) { map.setPaintProperty(id, "text-color", sat ? "#e0f2fe" : "#075985"); map.setPaintProperty(id, "text-halo-color", sat ? "#0c4a6e" : "#ffffff"); }
  };

  useEffect(sync, [p.basemap, p.overlays, p.radarPath]);
  useEffect(() => { const s = m.current?.getSource("quakes") as GeoJSONSource | undefined; if (loaded.current && s && p.quakes) s.setData(p.quakes); }, [p.quakes]);
  useEffect(() => { const s = m.current?.getSource("sentinel") as GeoJSONSource | undefined; if (loaded.current && s && p.sentinel) s.setData(p.sentinel); }, [p.sentinel]);
  useEffect(() => { const s = m.current?.getSource("floods") as GeoJSONSource | undefined; if (loaded.current && s && p.floods) s.setData(p.floods); }, [p.floods]);
  useEffect(() => { const s = m.current?.getSource("reports") as GeoJSONSource | undefined; if (loaded.current && s && p.reports) s.setData(p.reports); }, [p.reports]);
  useEffect(() => { const s = m.current?.getSource("point") as GeoJSONSource | undefined; if (loaded.current && s) s.setData(p.point ? { type: "FeatureCollection", features: [{ type: "Feature", geometry: { type: "Point", coordinates: p.point }, properties: {} }] } : EMPTY); }, [p.point]);
  useEffect(() => { if (p.flyKey && m.current) m.current.flyTo({ center: p.center, zoom: p.zoom, duration: 700, essential: true }); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [p.flyKey]);
  // first data after load
  useEffect(() => { const t = setInterval(() => { if (loaded.current) { clearInterval(t); const map = m.current!; for (const k of ["quakes", "sentinel", "floods", "reports"] as const) { const d = cb.current[k]; if (d) (map.getSource(k) as GeoJSONSource).setData(d); } const pt = cb.current.point; if (pt) (map.getSource("point") as GeoJSONSource).setData({ type: "FeatureCollection", features: [{ type: "Feature", geometry: { type: "Point", coordinates: pt }, properties: {} }] }); sync(); } }, 100); return () => clearInterval(t); }, []);

  return (
    // maplibre-gl.css forces .maplibregl-map{position:relative}, which beat "absolute inset-0" and collapsed the old map to 0px height. Size the container explicitly.
    <div className="absolute inset-0 bg-[#E9EDF1]"><div ref={el} style={{ width: "100%", height: "100%" }} data-testid="map" role="region" aria-label="Peta interaktif MitiGaze" /></div>
  );
}
export const LiveMap = memo(LiveMapImpl);
