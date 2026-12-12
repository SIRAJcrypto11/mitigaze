// Single source of truth for map symbol colours: used by LiveMap.tsx (layers) AND MapLegend.tsx (swatches) so the legend can never drift from the map.
export const MC = {
  riverLine: "#0ea5e9", riverLineSat: "#38bdf8", riverLineLight: "#0284c7", riverGlow: "rgba(14, 165, 233, 0.24)", waterFill: "#38bdf8", waterFillSat: "#7dd3fc",
  s1: "#0F766E", s2: "#B45309", flood: "#1D4ED8", reportPB: "#1D4ED8", reportCommunity: "#0F766E", aidRing: "#DC2626", quake: "#DC2626", point: "#0F172A",
  /** RainViewer colour scheme 2, sampled from the live tiles (light cyan -> blue -> yellow -> orange -> red). */
  radarRamp: ["#88ddee", "#1baee2", "#005588", "#ffee00", "#ffaa00", "#ff4400", "#c10000"],
} as const;
