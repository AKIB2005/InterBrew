"use client";

import { useEffect, useState } from "react";
import { formatAnalyticsCsv } from "../../../lib/performanceAnalytics";
import { supabase } from "../../../lib/supabaseClient";

type TrendRow = {
  date: string;
  readiness: number;
  accuracy: number;
  completion: number;
  xp: number;
};

type Benchmark = {
  readiness: number | null;
  accuracy: number | null;
  completion: number | null;
};

const CATEGORIES = ["All", "Interview", "Scenario", "Challenge", "XP"];

function TrendChart({ rows, metric }: { rows: TrendRow[]; metric: "readiness" | "accuracy" | "completion" }) {
  const W = 520;
  const H = 180;
  const left = 38;
  const right = 12;
  const top = 12;
  const bottom = 32;
  const plotWidth = W - left - right;
  const plotHeight = H - top - bottom;
  const max = 100;
  const step = rows.length > 1 ? plotWidth / (rows.length - 1) : 0;
  const xs = rows.map((_, index) => left + index * step);
  const ys = rows.map((row) => top + plotHeight - (row[metric] / max) * plotHeight);
  const path = rows.length
    ? `M ${xs[0]} ${ys[0]} ` + xs.slice(1).map((x, index) => `L ${x} ${ys[index + 1]}`).join(" ")
    : "";

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-44 w-full" role="img" aria-label={`${metric} trend chart`}>
      {[0, 25, 50, 75, 100].map((tick) => {
        const y = top + plotHeight - (tick / max) * plotHeight;
        return (
          <g key={tick}>
            <line x1={left} x2={W - right} y1={y} y2={y} stroke="rgba(255,255,255,.08)" />
            <text x={left - 6} y={y + 3} textAnchor="end" fill="#71717a" fontSize="9">{tick}</text>
          </g>
        );
      })}
      {path && <path d={path} fill="none" stroke="#34d399" strokeWidth="3" strokeLinejoin="round" />}
      {rows.map((row, index) => (
        <circle key={row.date} cx={xs[index]} cy={ys[index]} r="3.5" fill="#34d399" />
      ))}
      {rows.filter((_, index) => index % Math.max(1, Math.ceil(rows.length / 5)) === 0).map((row) => {
        const index = rows.findIndex((item) => item.date === row.date);
        return <text key={row.date} x={xs[index]} y={H - 8} textAnchor="middle" fill="#71717a" fontSize="9">{row.date.slice(5)}</text>;
      })}
    </svg>
  );
}

function BarChart({ rows }: { rows: TrendRow[] }) {
  const max = Math.max(1, ...rows.map((row) => row.xp));
  return (
    <div className="flex h-44 items-end gap-2 border-b border-l border-white/10 px-3 pb-2" role="img" aria-label="XP and completion chart">
      {rows.map((row) => (
        <div key={row.date} className="flex min-w-3 flex-1 flex-col items-center justify-end gap-1">
          <div
            className="w-full min-w-2 rounded-t bg-cyan-500/70"
            style={{ height: `${Math.max(4, (row.xp / max) * 120)}px` }}
            title={`${row.date}: ${row.xp} XP`}
          />
          <span className="text-[8px] text-zinc-600">{row.date.slice(5)}</span>
        </div>
      ))}
    </div>
  );
}

export default function PerformanceAnalytics() {
  const [days, setDays] = useState(30);
  const [category, setCategory] = useState("All");
  const [rows, setRows] = useState<TrendRow[]>([]);
  const [benchmark, setBenchmark] = useState<Benchmark>({ readiness: null, accuracy: null, completion: null });
  const [insufficientData, setInsufficientData] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    async function loadAnalytics() {
      try {
        const { data: sessionData } = await supabase.auth.getSession();
        const session = sessionData.session;
        if (!session) throw new Error("Please sign in to view performance trends.");
        const response = await fetch(`/api/performance?days=${days}&category=${encodeURIComponent(category)}`, {
          headers: { Authorization: `Bearer ${session.access_token}` },
        });
        const body = await response.json();
        if (!response.ok) throw new Error(body.error || "Could not load analytics.");
        if (!cancelled) {
          setRows(body.data ?? []);
          setBenchmark(body.benchmark ?? { readiness: null, accuracy: null, completion: null });
          setInsufficientData(Boolean(body.insufficientData));
          setError("");
          setLoading(false);
        }
      } catch (caught) {
        if (!cancelled) {
          setError(caught instanceof Error ? caught.message : "Could not load analytics.");
          setRows([]);
          setLoading(false);
        }
      }
    }
    void loadAnalytics();
    return () => {
      cancelled = true;
    };
  }, [days, category]);

  function exportCsv() {
    const blob = new Blob([formatAnalyticsCsv(rows)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `interbrew-performance-${days}d.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="dash-fade-up rounded-2xl border border-white/10 bg-[#111214] px-6 py-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-base font-semibold text-zinc-100">Performance Trends</h2>
          <p className="mt-0.5 text-xs text-zinc-500">Private history and anonymized benchmarks</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <select value={days} onChange={(event) => setDays(Number(event.target.value))} className="rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-xs text-zinc-200" aria-label="Analytics time range">
            {[7, 30, 90].map((range) => <option key={range} value={range}>{range} days</option>)}
          </select>
          <select value={category} onChange={(event) => setCategory(event.target.value)} className="rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-xs text-zinc-200" aria-label="Analytics category">
            {CATEGORIES.map((item) => <option key={item} value={item}>{item}</option>)}
          </select>
          <button onClick={exportCsv} disabled={!rows.length} className="rounded-lg border border-white/10 px-3 py-2 text-xs text-zinc-300 disabled:opacity-40">CSV</button>
          <button onClick={() => window.print()} className="rounded-lg border border-white/10 px-3 py-2 text-xs text-zinc-300">Print</button>
        </div>
      </div>

      {error && <div className="mt-4 rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-300">{error}</div>}

      {loading ? (
        <div className="mt-5 h-48 animate-pulse rounded-xl bg-white/5" />
      ) : rows.length === 0 ? (
        <div className="mt-5 rounded-xl border border-dashed border-white/10 px-4 py-10 text-center">
          <p className="text-sm text-zinc-400">No performance history yet</p>
          <p className="mt-1 text-xs text-zinc-600">Complete scenarios, challenges, or mock interviews to start your trend.</p>
        </div>
      ) : insufficientData ? (
        <div>
          <p className="mt-4 rounded-lg border border-amber-500/20 bg-amber-500/5 px-4 py-3 text-xs text-amber-300">Insufficient history: add a few more activities for a reliable trend.</p>
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <TrendChart rows={rows} metric="readiness" />
            <BarChart rows={rows} />
          </div>
        </div>
      ) : (
        <>
          <div className="mt-5 grid gap-4 md:grid-cols-2">
            <div>
              <h3 className="mb-1 text-xs font-medium text-zinc-400">Readiness trend</h3>
              <TrendChart rows={rows} metric="readiness" />
            </div>
            <div>
              <h3 className="mb-1 text-xs font-medium text-zinc-400">Daily XP earned</h3>
              <BarChart rows={rows} />
            </div>
            <div>
              <h3 className="mb-1 text-xs font-medium text-zinc-400">Accuracy trend</h3>
              <TrendChart rows={rows} metric="accuracy" />
            </div>
            <div>
              <h3 className="mb-1 text-xs font-medium text-zinc-400">Completion trend</h3>
              <TrendChart rows={rows} metric="completion" />
            </div>
          </div>
          <div className="mt-4 grid grid-cols-3 gap-2">
            {[
              ["Readiness", benchmark.readiness],
              ["Accuracy", benchmark.accuracy],
              ["Completion", benchmark.completion],
            ].map(([label, value]) => (
              <div key={String(label)} className="rounded-lg border border-white/8 bg-white/[0.02] px-3 py-3 text-center">
                <p className="text-[10px] uppercase text-zinc-600">{label} benchmark</p>
                <p className="mt-1 text-sm font-semibold text-cyan-300">{value == null ? "N/A" : `${value}%`}</p>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
