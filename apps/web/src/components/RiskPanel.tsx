"use client";
import { TrendingUp } from "lucide-react";
import type { Risk } from "@/lib/api";
import { StatusDot, SW } from "./ui";

const ROWS: { key: "bmkg_rain" | "sar_flood_area" | "citizen_reports" | "history"; label: string; w: number }[] = [
  { key: "bmkg_rain", label: "Hujan BMKG", w: 35 },
  { key: "sar_flood_area", label: "Banjir SAR", w: 30 },
  { key: "citizen_reports", label: "Laporan Warga", w: 20 },
  { key: "history", label: "Riwayat", w: 15 },
];

export function RiskPanel({ risk, name, compact = false }: { risk: Risk; name: string; compact?: boolean }) {
  return (
    <section data-testid="risk-hud" aria-label={"Skor risiko " + name}>
      <div className="flex items-baseline justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-xs text-muted">Skor risiko · {name}</p>
          <p className="num mt-0.5 text-3xl font-semibold leading-none" data-testid="risk-score">{risk.score.toFixed(1)}<span className="text-sm font-normal text-muted">/100</span></p>
        </div>
        <StatusDot level={risk.level} />
      </div>
      {risk.prediction && (
        <div role="alert" className="mt-3 flex items-center gap-2 rounded-md border border-danger/50 bg-danger/10 px-3 py-2 text-sm font-medium text-danger">
          <TrendingUp className="size-4" strokeWidth={SW} />{risk.prediction.charAt(0).toUpperCase() + risk.prediction.slice(1)}
        </div>
      )}
      {!compact && (
        <dl className="mt-3 space-y-2">
          {ROWS.map((r) => {
            const v = risk.components[r.key];
            return (
              <div key={r.key}>
                <div className="flex justify-between text-xs"><dt className="text-muted">{r.label} <span className="num">{r.w}%</span></dt><dd className="num">{(v * r.w).toFixed(1)}</dd></div>
                <div className="mt-1 h-1 rounded-full bg-raised"><div className="motion h-1 rounded-full bg-ink/70" style={{ width: (v * 100).toFixed(0) + "%" }} /></div>
              </div>
            );
          })}
        </dl>
      )}
      {!compact && risk.delta_3h !== null && <p className="num mt-2 text-xs text-muted">Perubahan 3 jam: {risk.delta_3h > 0 ? "+" : ""}{risk.delta_3h}</p>}
    </section>
  );
}
