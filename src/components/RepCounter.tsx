import { RotateCcw } from "lucide-react";
import type { SquatPhase } from "../types/analysis";

type RepCounterProps = {
  reps: number;
  phase: SquatPhase;
  onReset: () => void;
};

const phaseLabels: Record<SquatPhase, string> = {
  standing: "Standing",
  descending: "Descending",
  bottom: "Bottom",
  ascending: "Ascending",
  lockout: "Lockout",
};

export const RepCounter = ({ reps, phase, onReset }: RepCounterProps) => (
  <section className="glass-panel rounded-lg p-4">
    <div className="flex items-center justify-between">
      <span className="text-sm font-medium text-neutral-300">Reps</span>
      <button
        aria-label="Reset session"
        className="rounded-md border border-white/10 p-2 text-neutral-300 transition hover:border-teal-300/40 hover:text-teal-200"
        onClick={onReset}
        type="button"
      >
        <RotateCcw className="h-4 w-4" aria-hidden />
      </button>
    </div>
    <div className="mt-3 flex items-end justify-between gap-3">
      <div className="text-5xl font-semibold leading-none text-neutral-50">{reps}</div>
      <div className="rounded-md bg-white/8 px-3 py-2 text-sm font-semibold text-teal-100">
        {phaseLabels[phase]}
      </div>
    </div>
  </section>
);
