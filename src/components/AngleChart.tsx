import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { AngleSample } from "../types/analysis";

type AngleChartProps = {
  samples: AngleSample[];
};

export const AngleChart = ({ samples }: AngleChartProps) => {
  const hasSamples = samples.length >= 2;

  return (
  <section className="glass-panel min-h-[220px] rounded-lg p-4">
    <div className="mb-3 flex items-center justify-between gap-3">
      <div>
        <h2 className="text-sm font-semibold text-neutral-100">Angle history</h2>
        <p className="text-xs text-neutral-400">Knee, hip, back lean, and per-rep score</p>
      </div>
      <div className="hidden gap-3 text-xs text-neutral-400 sm:flex">
        <LegendDot color="bg-teal-300" label="Knee" />
        <LegendDot color="bg-amber-300" label="Hip" />
        <LegendDot color="bg-red-300" label="Back" />
        <LegendDot color="bg-emerald-300" label="Score" />
      </div>
    </div>

    <div className="h-[160px] min-h-[160px] min-w-0">
      {hasSamples ? (
        <ResponsiveContainer width="100%" height={160} minWidth={0} minHeight={160}>
          <ComposedChart data={samples} margin={{ top: 8, right: 12, left: -18, bottom: 0 }}>
          <CartesianGrid stroke="rgba(255,255,255,0.08)" vertical={false} />
          <XAxis dataKey="time" hide />
          <YAxis domain={[0, 180]} tick={{ fill: "#a3a3a3", fontSize: 11 }} stroke="rgba(255,255,255,0.12)" />
          <Tooltip
            contentStyle={{
              background: "rgba(23,23,23,0.94)",
              border: "1px solid rgba(255,255,255,0.12)",
              borderRadius: 8,
              color: "#f7f7f4",
            }}
            formatter={(value: unknown, name: unknown) => [
              typeof value === "number" ? Math.round(value) : "--",
              String(name),
            ]}
            labelFormatter={() => "Live sample"}
          />
          <Area type="monotone" dataKey="score" fill="rgba(52, 211, 153, 0.12)" stroke="rgba(52, 211, 153, 0.72)" />
          <Line type="monotone" dataKey="knee" stroke="#2dd4bf" strokeWidth={2.5} dot={false} connectNulls />
          <Line type="monotone" dataKey="hip" stroke="#fbbf24" strokeWidth={2} dot={false} connectNulls />
          <Line type="monotone" dataKey="back" stroke="#f87171" strokeWidth={2} dot={false} connectNulls />
          </ComposedChart>
        </ResponsiveContainer>
      ) : (
        <div className="flex h-full items-center justify-center rounded-md border border-white/8 bg-white/[0.02] text-sm text-neutral-500">
          No accepted squat samples yet
        </div>
      )}
    </div>
  </section>
  );
};

type LegendDotProps = {
  color: string;
  label: string;
};

const LegendDot = ({ color, label }: LegendDotProps) => (
  <span className="flex items-center gap-1.5">
    <span className={`h-2 w-2 rounded-full ${color}`} />
    {label}
  </span>
);
