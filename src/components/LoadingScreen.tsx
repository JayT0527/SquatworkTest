import { Activity } from "lucide-react";

type LoadingScreenProps = {
  label: string;
};

export const LoadingScreen = ({ label }: LoadingScreenProps) => (
  <div className="absolute inset-0 z-20 flex items-center justify-center bg-neutral-950/72 backdrop-blur-sm">
    <div className="flex items-center gap-3 rounded-md border border-white/10 bg-neutral-900/86 px-4 py-3 text-sm text-neutral-100">
      <Activity className="h-4 w-4 animate-pulse text-teal-300" aria-hidden />
      <span>{label}</span>
    </div>
  </div>
);
