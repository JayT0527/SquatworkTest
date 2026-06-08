import { AlertTriangle, CheckCircle2, Info } from "lucide-react";
import type { FeedbackMessage } from "../types/analysis";

type FeedbackBannerProps = {
  feedback: FeedbackMessage[];
};

const iconMap = {
  positive: CheckCircle2,
  warning: AlertTriangle,
  issue: AlertTriangle,
};

const colorMap = {
  positive: "border-emerald-300/20 bg-emerald-300/10 text-emerald-100",
  warning: "border-amber-300/20 bg-amber-300/10 text-amber-100",
  issue: "border-red-300/20 bg-red-300/10 text-red-100",
};

export const FeedbackBanner = ({ feedback }: FeedbackBannerProps) => {
  const messages = feedback.length
    ? feedback
    : [{ id: "ready", label: "Ready for movement", severity: "positive" as const }];

  return (
    <section className="glass-panel rounded-lg p-4">
      <div className="mb-3 flex items-center gap-2 text-sm font-medium text-neutral-300">
        <Info className="h-4 w-4 text-teal-300" aria-hidden />
        Live coaching
      </div>
      <div className="space-y-2">
        {messages.map((message) => {
          const Icon = iconMap[message.severity];

          return (
            <div
              className={`flex items-center gap-2 rounded-md border px-3 py-2 text-sm ${colorMap[message.severity]}`}
              key={message.id}
            >
              <Icon className="h-4 w-4 flex-none" aria-hidden />
              <span>{message.label}</span>
            </div>
          );
        })}
      </div>
    </section>
  );
};
