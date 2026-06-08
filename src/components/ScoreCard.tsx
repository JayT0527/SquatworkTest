import { Gauge } from "lucide-react";

type ScoreCardProps = {
  score: number;
  average: number;
  subLabel?: string;
};

export const ScoreCard = ({ score, average, subLabel = "Avg" }: ScoreCardProps) => {
  const scoreColor = score >= 85 ? "text-emerald-300" : score >= 70 ? "text-amber-300" : "text-red-300";

  return (
    <section className="glass-panel rounded-lg p-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 text-sm font-medium text-neutral-300">
          <Gauge className="h-4 w-4 text-teal-300" aria-hidden />
          Form score
        </div>
        <span className="rounded-md border border-white/10 px-2 py-1 text-xs text-neutral-300">
          {subLabel} {average || 0}
        </span>
      </div>
      <div className={`mt-4 text-6xl font-semibold leading-none ${scoreColor}`}>{score || 0}</div>
      <div className="mt-4 h-2 overflow-hidden rounded-full bg-white/8">
        <div
          className="h-full rounded-full bg-gradient-to-r from-red-400 via-amber-300 to-emerald-300 transition-all duration-300"
          style={{ width: `${Math.max(4, score || 0)}%` }}
        />
      </div>
    </section>
  );
};
