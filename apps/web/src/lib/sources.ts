// MitiGaze v4.2 — Source Registry. ONE place for every real, official source URL the UI links to.
// Rules: only real, public, official https URLs (or internal MitiGaze routes). Never invent a path: when a provider gives no deep link we link its official home/docs page.
// Coordinate-aware helpers open the provider's own map/viewer at the user's current point.

export type SourceKey = "bmkg" | "inatews" | "bmkg-warning" | "copernicus-browser" | "copernicus-cdse" | "rainviewer" | "osm" | "openfreemap" | "open-meteo" | "open-meteo-elevation" | "glofas" | "petabencana" | "esri" | "eox" | "warga";
export interface LL { lat: number; lon: number }
export interface SrcRef { key: SourceKey; name: string; url: string; internal?: boolean; note?: string }

const c4 = (n: number) => (Number.isFinite(n) ? Number(n.toFixed(4)) : 0);
const valid = (p?: LL | null): p is LL => !!p && Number.isFinite(p.lat) && Number.isFinite(p.lon) && Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180;

/** Static (non-coordinate) official URLs. All verified to resolve (200/301) at build time of v4.2. */
export const SOURCE_URLS = {
  bmkg: "https://www.bmkg.go.id/",
  bmkgData: "https://data.bmkg.go.id/",
  inatews: "https://inatews.bmkg.go.id/",
  bmkgWarning: "https://warning.bmkg.go.id/",
  cdse: "https://dataspace.copernicus.eu/",
  copernicusBrowser: "https://browser.dataspace.copernicus.eu/",
  rainviewer: "https://www.rainviewer.com/map.html",
  osm: "https://www.openstreetmap.org/",
  osmCopyright: "https://www.openstreetmap.org/copyright",
  openfreemap: "https://openfreemap.org/",
  openMeteo: "https://open-meteo.com/en/docs",
  openMeteoElevation: "https://open-meteo.com/en/docs/elevation-api",
  glofas: "https://global-flood.emergency.copernicus.eu/",
  petabencana: "https://petabencana.id/",
  esri: "https://www.esri.com/",
  eox: "https://s2maps.eu/",
} as const;

export const copernicusBrowserUrl = (p?: LL | null, zoom = 11) => valid(p) ? SOURCE_URLS.copernicusBrowser + "?zoom=" + zoom + "&lat=" + c4(p.lat) + "&lng=" + c4(p.lon) + "&datasetId=S1_AWS_IW_VVVH" : SOURCE_URLS.cdse;
export const rainviewerUrl = (p?: LL | null) => valid(p) ? SOURCE_URLS.rainviewer + "?loc=" + c4(p.lat) + "," + c4(p.lon) + ",9&oFa=0&oC=1&oU=0&oCS=1&oF=0&oAP=0&c=3&o=83&lm=1&layer=radar&sm=1&sn=1" : SOURCE_URLS.rainviewer;
export const osmUrl = (p?: LL | null, zoom = 13) => valid(p) ? SOURCE_URLS.osm + "#map=" + zoom + "/" + c4(p.lat) + "/" + c4(p.lon) : SOURCE_URLS.osm;
export const isHttps = (u: unknown): u is string => { if (typeof u !== "string") return false; try { return new URL(u).protocol === "https:"; } catch { return false; } };
/** BMKG moved shakemap images: data.bmkg.go.id/DataMKG/TEWS/<file> now 301-redirects to an HTML page; the live image host is cdn.bmkg.go.id/<file> (verified 200 image/jpeg). */
export const shakemapImage = (u: unknown): string | null => { if (!isHttps(u)) return null; const x = new URL(u); if (x.hostname === "data.bmkg.go.id") { const m = x.pathname.match(/\/DataMKG\/TEWS\/([^/]+)$/); return m ? "https://cdn.bmkg.go.id/" + m[1] : null; } return /(^|\.)bmkg\.go\.id$/.test(x.hostname) ? u : null; };
/** Accept a provider-supplied deep link only when it is https and on the expected host family. */
export const trusted = (u: unknown, hosts: string[]): string | null => { if (!isHttps(u)) return null; const h = new URL(u).hostname; return hosts.some((x) => h === x || h.endsWith("." + x)) ? u : null; };

const mk = (key: SourceKey, name: string, url: string, note?: string, internal?: boolean): SrcRef => ({ key, name, url, note, internal });

/** Resolve a registry source by key, coordinate-aware where the provider has a map viewer. */
export function src(key: SourceKey, p?: LL | null): SrcRef {
  switch (key) {
    case "bmkg": return mk(key, "BMKG", SOURCE_URLS.bmkg, "Cuaca & gempa resmi");
    case "inatews": return mk(key, "BMKG InaTEWS", SOURCE_URLS.inatews, "Gempa bumi & potensi tsunami");
    case "bmkg-warning": return mk(key, "Peringatan Dini BMKG", SOURCE_URLS.bmkgWarning, "Peringatan dini cuaca");
    case "copernicus-browser": return mk(key, "Copernicus Browser", copernicusBrowserUrl(p), "Citra Sentinel-1 SAR di titik ini");
    case "copernicus-cdse": return mk(key, "Copernicus Data Space", SOURCE_URLS.cdse, "Katalog Sentinel-1/2 (CDSE)");
    case "rainviewer": return mk(key, "RainViewer", rainviewerUrl(p), "Radar hujan di titik ini");
    case "osm": return mk(key, "OpenStreetMap", osmUrl(p), "Peta sungai & bantaran di titik ini");
    case "openfreemap": return mk(key, "OpenFreeMap", SOURCE_URLS.openfreemap, "Vector tile OSM");
    case "open-meteo": return mk(key, "Open-Meteo", SOURCE_URLS.openMeteo, "Hujan, kelembapan tanah, prakiraan");
    case "open-meteo-elevation": return mk(key, "Open-Meteo Elevation", SOURCE_URLS.openMeteoElevation, "DEM elevasi");
    case "glofas": return mk(key, "GloFAS", SOURCE_URLS.glofas, "Debit sungai Copernicus EMS");
    case "petabencana": return mk(key, "PetaBencana.id", SOURCE_URLS.petabencana, "Laporan banjir real-time");
    case "esri": return mk(key, "Esri", SOURCE_URLS.esri);
    case "eox": return mk(key, "EOX Sentinel-2 cloudless", SOURCE_URLS.eox);
    case "warga": return mk(key, "Laporan warga MitiGaze", "/alerts", "Laporan kamera warga terverifikasi", true);
  }
}

/** Smart resolver for free-text source names coming from the API ("Open-Meteo", "BMKG TEWS", "GloFAS", "Copernicus Sentinel-1"...). null = no honest mapping. */
export function resolveSource(name: string | null | undefined, p?: LL | null): SrcRef | null {
  const t = (name || "").toLowerCase(); if (!t) return null;
  if (/petabencana|peta bencana|pb\.id/.test(t)) return src("petabencana", p);
  if (/glofas|copernicus ems|debit|discharge|sungai.*(debit|p\d)/.test(t)) return src("glofas", p);
  if (/inatews|tews|gempa|seismik|quake|earthquake/.test(t)) return src("inatews", p);
  if (/bmkg|prakiraan/.test(t)) return src("bmkg", p);
  if (/rainviewer|radar/.test(t)) return src("rainviewer", p);
  if (/sentinel|cdse|stac|satelit|sar\b|copernicus/.test(t)) return src("copernicus-browser", p);
  if (/dem|elevasi|elevation/.test(t)) return src("open-meteo-elevation", p);
  if (/open-?meteo|hujan|kelembapan|curah|cuaca|rain|soil|weather|meteorolog/.test(t)) return src("open-meteo", p);
  if (/openstreetmap|osm|openfreemap|overpass|hidrografi|hydrograph|aliran sungai/.test(t)) return src("osm", p);
  if (/warga|mitigaze|kamera|komunitas|community|lapangan/.test(t)) return src("warga", p);
  return null;
}

/** Evidence/alert group (proactive advisories) -> source. */
export function sourceForGroup(group: string | null | undefined, p?: LL | null): SrcRef | null {
  switch (group) {
    case "meteorologi": return src("open-meteo", p);
    case "hidrologi": return src("glofas", p);
    case "seismik": return src("inatews", p);
    case "satelit": return src("copernicus-browser", p);
    case "lapangan": return src("petabencana", p);
    case "warga": return src("warga", p);
    default: return null;
  }
}

export interface FeatureSource { primary: SrcRef; extra: SrcRef[] }
/** Source for a clicked map feature: the provider's own deep link when the API gave one (validated), otherwise the coordinate-aware viewer. */
export function featureSource(layer: string, props: Record<string, unknown>, lngLat: [number, number]): FeatureSource {
  const p: LL = { lat: lngLat[1], lon: lngLat[0] };
  if (layer === "sentinel") {
    const deep = trusted(props.browser, ["dataspace.copernicus.eu", "copernicus.eu"]);
    const base = src("copernicus-browser", p);
    return { primary: deep ? { ...base, url: deep } : base, extra: [src("copernicus-cdse", p)] };
  }
  if (layer === "quakes") {
    const extra = [src("bmkg-warning", p)]; // shakemap image is shown inline on the card (BMKG's CDN blocks direct top-level navigation to the jpg, so it is not offered as a link)
    return { primary: src("inatews", p), extra };
  }
  if (layer === "floods") return { primary: src("petabencana", p), extra: [src("rainviewer", p), src("osm", p)] };
  if (layer === "reports") {
    const aid = props.report_kind === "aid";
    if (props.source === "PetaBencana.id") { const deep = trusted(props.url, ["petabencana.id"]); const base = src("petabencana", p); return { primary: deep ? { ...base, url: deep } : base, extra: [src("osm", p)] }; }
    const w = src("warga", p); return { primary: aid ? { ...w, name: "Permintaan bantuan MitiGaze", url: "/lapor?mode=bantuan" } : w, extra: [src("osm", p)] };
  }
  return { primary: src("osm", p), extra: [] };
}

/** Footer attribution list (links). */
export const FOOTER_DATA: SourceKey[] = ["bmkg", "open-meteo", "glofas", "petabencana", "copernicus-browser", "rainviewer", "osm"];
export const FOOTER_MAP: { name: string; url: string }[] = [{ name: "Esri", url: SOURCE_URLS.esri }, { name: "© OpenStreetMap", url: SOURCE_URLS.osmCopyright }, { name: "EOX", url: SOURCE_URLS.eox }, { name: "OpenFreeMap", url: SOURCE_URLS.openfreemap }];
