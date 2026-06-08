import { Activity, Camera, CheckCircle2, Dumbbell } from "lucide-react";
import { SquatworksLogo } from "./SquatworksLogo";

export type ExerciseMode = "squat" | "pushup";

type OnboardingModalProps = {
  mode: ExerciseMode;
  onModeChange: (mode: ExerciseMode) => void;
  onStart: () => void;
};

const tips = [
  "Keep full body from head to toe visible",
  "Stand at a 45° angle to the camera",
  "Stand in good lighting with room to move",
];

export const OnboardingModal = ({ mode, onModeChange, onStart }: OnboardingModalProps) => (
  <div className="fixed inset-0 z-50 flex items-center justify-center bg-neutral-950/86 px-4 backdrop-blur-md">
    <div className="w-full max-w-xl rounded-lg border border-white/10 bg-neutral-900 p-6 shadow-glow">
      <div className="mb-5 flex items-center gap-3">
        <SquatworksLogo className="h-11 w-11 bg-teal-400" />
        <div>
          <p className="text-sm font-semibold uppercase text-teal-200">SQUATWORKS</p>
          <h1 className="text-2xl font-semibold text-neutral-50">Set up form analysis</h1>
        </div>
      </div>

      <div className="mb-5 grid grid-cols-2 gap-2 rounded-lg border border-white/10 bg-neutral-950/42 p-1">
        <button
          aria-pressed={mode === "squat"}
          className={`flex min-h-14 items-center justify-center gap-2 rounded-md px-4 py-3 text-sm font-bold transition ${
            mode === "squat"
              ? "bg-teal-300 text-neutral-950"
              : "text-neutral-300 hover:bg-white/[0.05] hover:text-neutral-100"
          }`}
          onClick={() => onModeChange("squat")}
          type="button"
        >
          <Dumbbell className="h-4 w-4" aria-hidden />
          Squat
        </button>
        <button
          aria-pressed={mode === "pushup"}
          className={`flex min-h-14 items-center justify-center gap-2 rounded-md px-4 py-3 text-sm font-bold transition ${
            mode === "pushup"
              ? "bg-sky-300 text-neutral-950"
              : "text-neutral-300 hover:bg-white/[0.05] hover:text-neutral-100"
          }`}
          onClick={() => onModeChange("pushup")}
          type="button"
        >
          <Activity className="h-4 w-4" aria-hidden />
          Pushup
        </button>
      </div>

      <div className="space-y-3">
        {tips.map((tip) => (
          <div key={tip} className="flex items-start gap-3 rounded-md border border-white/8 bg-white/[0.03] p-3">
            <CheckCircle2 className="mt-0.5 h-5 w-5 flex-none text-emerald-300" aria-hidden />
            <p className="text-sm leading-6 text-neutral-200">{tip}</p>
          </div>
        ))}
      </div>

      <button
        className="mt-6 flex w-full items-center justify-center gap-2 rounded-md bg-teal-300 px-4 py-3 text-sm font-bold text-neutral-950 transition hover:bg-teal-200 focus:outline-none focus:ring-2 focus:ring-teal-100 focus:ring-offset-2 focus:ring-offset-neutral-900 disabled:cursor-not-allowed disabled:bg-neutral-700 disabled:text-neutral-300 disabled:hover:bg-neutral-700"
        disabled={mode !== "squat"}
        onClick={onStart}
        type="button"
      >
        <Camera className="h-4 w-4" aria-hidden />
        {mode === "squat" ? "Open Camera" : "Pushup Mode"}
      </button>
    </div>
  </div>
);
