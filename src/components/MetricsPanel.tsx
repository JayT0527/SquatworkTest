import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Activity, Check, Clock, Footprints, GitCompare, MoveVertical, Signal, Square } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { CaptureGuidance, RecordingState, SessionReport, SquatAnalysis } from "../types/analysis";
import { FeedbackBanner } from "./FeedbackBanner";
import { ScoreCard } from "./ScoreCard";

type MetricsPanelProps = {
  analysis: SquatAnalysis | null;
  report: SessionReport | null;
  isRecording: boolean;
  recordingState: RecordingState;
  elapsedSeconds: number;
  onFinishSet: () => void;
  onReset: () => void;
  cameraSlot?: ReactNode;
};

const fallback: SquatAnalysis = {
  angles: {
    leftKnee: null,
    rightKnee: null,
    averageKnee: null,
    leftHip: null,
    rightHip: null,
    averageHip: null,
    backLean: null,
  },
  depth: "unknown",
  phase: "standing",
  reps: 0,
  currentScore: 0,
  averageScore: 0,
  confidence: 0,
  fps: 0,
  tracking: {
    kneeValgus: false,
    kneesTooForward: false,
    heelLift: false,
    symmetryScore: 0,
    stabilityScore: 0,
    reliability: {
      kneeValgus: false,
      kneesTooForward: false,
      heelLift: false,
    },
  },
  capture: {
    visible: {
      head: false,
      shoulders: false,
      hips: false,
      knees: false,
      ankles: false,
    },
    cameraAngle: {
      isOptimal: false,
      note: null,
    },
  },
  body: {
    centerX: null,
    centerY: null,
    hipY: null,
    kneeY: null,
    scale: null,
  },
  feedback: [],
  updatedAt: 0,
};

export const MetricsPanel = ({
  analysis,
  report,
  isRecording,
  recordingState,
  elapsedSeconds,
  onFinishSet,
  onReset,
  cameraSlot,
}: MetricsPanelProps) => {
  const data = analysis ?? fallback;
  const activeStep = report || recordingState === "stopped" ? "review" : isRecording ? "record" : "setup";

  if (isRecording) {
    const stateLabel =
      recordingState === "waiting" ? "Waiting for position" : "Recording";
    const title = recordingState === "waiting" ? "Get in frame" : "Squat now";
    const helper =
      recordingState === "waiting"
        ? "Full body needs 80% confidence before beginning squats."
        : "Press Finish when your full set is complete.";

    return (
      <aside className="flex min-h-0 flex-col gap-3">
        <section className="glass-panel rounded-lg p-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-medium text-neutral-300">
              <span className="h-2.5 w-2.5 rounded-full bg-red-300" />
              {stateLabel}
            </div>
            <span className="rounded-md border border-red-300/20 bg-red-300/10 px-2 py-1 text-xs font-semibold text-red-100">
              Recording {formatDuration(elapsedSeconds)}
            </span>
          </div>
          <div className="mt-5 text-4xl font-semibold text-neutral-50">{title}</div>
          <p className="mt-2 text-sm text-neutral-400">{helper}</p>
        </section>

        <WorkflowProgress activeStep={activeStep} />

        <button
          className="flex min-h-16 w-full items-center justify-center gap-3 rounded-md bg-red-300 px-6 py-4 text-lg font-black text-neutral-950 shadow-lg shadow-red-950/30 transition hover:bg-red-200"
          onClick={onFinishSet}
          type="button"
        >
          <Square className="h-5 w-5 fill-current" aria-hidden />
          Finish
        </button>

        {cameraSlot}
      </aside>
    );
  }

  if (report) {
    return (
      <aside className="flex min-h-0 flex-col gap-3">
        <WorkflowProgress activeStep={activeStep} />

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
          <ScoreCard score={report.averageScore} average={report.bestScore} subLabel="Best" />
          <section className="glass-panel rounded-lg p-4">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-neutral-300">Set summary</span>
              <button
                aria-label="Reset report"
                className="rounded-md border border-white/10 px-3 py-2 text-xs font-semibold text-neutral-300 transition hover:border-teal-300/40 hover:text-teal-200"
                onClick={onReset}
                type="button"
              >
                New set
              </button>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-3">
              <SummaryValue label="Reps" value={report.reps} />
              <SummaryValue label="Time" value={formatDuration(report.durationSeconds)} />
            </div>
          </section>
        </div>

        <section className="glass-panel rounded-lg p-4">
          <div className="mb-3 flex items-center gap-2 text-sm font-medium text-neutral-300">
            <Activity className="h-4 w-4 text-teal-300" aria-hidden />
            Set averages
          </div>
          <div className="metric-grid">
            <Metric label="Knee" value={report.averageAngles.averageKnee} unit="deg" />
            <Metric label="Hip" value={report.averageAngles.averageHip} unit="deg" />
            <Metric label="Back lean" value={report.averageAngles.backLean} unit="deg" />
            <Metric label="Confidence" value={report.confidence} unit="%" />
          </div>
        </section>

        <section className="glass-panel rounded-lg p-4">
          <div className="mb-3 flex items-center justify-between gap-3">
            <span className="text-sm font-medium text-neutral-300">Rep scores</span>
            <span className="text-xs text-neutral-500">Best {report.bestScore} / Worst {report.lowestScore}</span>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-2 xl:grid-cols-3">
            {report.repAttempts.length ? (
              report.repAttempts.map((rep) => (
                <SummaryValue key={rep.id} label={`Rep ${rep.id}`} value={rep.score} />
              ))
            ) : (
              <SummaryValue label="Attempts" value="None" />
            )}
          </div>
        </section>

        <section className="glass-panel rounded-lg p-4">
          <div className="mb-3 flex items-center gap-2 text-sm font-medium text-neutral-300">
            <MoveVertical className="h-4 w-4 text-teal-300" aria-hidden />
            Report flags
          </div>
          <div className="grid grid-cols-1 gap-2">
            <StatusRow label="Depth" value={formatDepthRate(report)} state={report.issueRates.shallowDepth < 25 ? "good" : "warning"} icon={MoveVertical} />
            <StatusRow
              label="Knee collapse"
              value={formatReliableRate(report.issueRates.kneeValgus, report.issueReliability.kneeValgus)}
              state={report.issueReliability.kneeValgus < 25 ? "warning" : report.issueRates.kneeValgus < 18 ? "good" : "issue"}
              icon={Footprints}
            />
            <StatusRow
              label="Heel lift"
              value={formatReliableRate(report.issueRates.heelLift, report.issueReliability.heelLift)}
              state={report.issueReliability.heelLift < 25 ? "warning" : report.issueRates.heelLift < 15 ? "good" : "warning"}
              icon={GitCompare}
            />
            <StatusRow
              label="Forward lean"
              value={`${report.issueRates.forwardLean}%`}
              state={report.issueRates.forwardLean < 22 ? "good" : "warning"}
              icon={Clock}
            />
          </div>
        </section>

        <FeedbackBanner feedback={report.feedback} />
      </aside>
    );
  }

  return (
    <aside className="flex min-h-0 flex-col gap-3">
      <section className="glass-panel rounded-lg p-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-medium text-neutral-300">
            <Activity className="h-4 w-4 text-teal-300" aria-hidden />
            Session report
          </div>
          <span className="rounded-md border border-white/10 px-2 py-1 text-xs text-neutral-300">Standby</span>
        </div>
        <div className="mt-5 text-4xl font-semibold text-neutral-50">Ready</div>
        <p className="mt-2 text-sm text-neutral-400">Press Start, complete the set, then press Finish.</p>
      </section>

      <WorkflowProgress activeStep={activeStep} />

      {cameraSlot ?? (
        <section className="glass-panel rounded-lg p-4">
          <div className="mb-3 flex items-center gap-2 text-sm font-medium text-neutral-300">
            <Signal className="h-4 w-4 text-teal-300" aria-hidden />
            Capture Quality
          </div>
          <CaptureQuality capture={data.capture} confidence={data.confidence} />
        </section>
      )}
    </aside>
  );
};

type WorkflowProgressProps = {
  activeStep: "setup" | "record" | "review";
};

const workflowSteps: Array<{ id: WorkflowProgressProps["activeStep"]; label: string }> = [
  { id: "setup", label: "Setup" },
  { id: "record", label: "Record" },
  { id: "review", label: "Review" },
];

const WorkflowProgress = ({ activeStep }: WorkflowProgressProps) => {
  const activeIndex = workflowSteps.findIndex((step) => step.id === activeStep);

  return (
    <section className="glass-panel rounded-lg p-4">
      <div className="mb-4 flex items-center gap-2 text-sm font-medium text-neutral-300">
        <Clock className="h-4 w-4 text-teal-300" aria-hidden />
        Progress
      </div>
      <div className="grid grid-cols-3 gap-2">
        {workflowSteps.map((step, index) => {
          const isActive = step.id === activeStep;
          const isComplete = index < activeIndex;

          return (
            <div
              className={`rounded-md border px-2 py-3 text-center ${
                isActive
                  ? "border-teal-300/40 bg-teal-300/12 text-teal-100"
                  : isComplete
                    ? "border-emerald-300/20 bg-emerald-300/10 text-emerald-100"
                    : "border-white/8 bg-white/[0.03] text-neutral-400"
              }`}
              key={step.id}
            >
              <div className="mx-auto flex h-7 w-7 items-center justify-center rounded-full border border-current text-xs font-black">
                {isComplete ? <Check className="h-4 w-4" aria-hidden /> : index + 1}
              </div>
              <p className="mt-2 text-xs font-semibold sm:text-sm">{step.label}</p>
            </div>
          );
        })}
      </div>
    </section>
  );
};

type CaptureQualityProps = {
  capture?: CaptureGuidance;
  confidence: number;
  variant?: "panel" | "stage";
};

export const CaptureQuality = ({ capture = fallback.capture, confidence, variant = "panel" }: CaptureQualityProps) => {
  const smoothedConfidence = useSmoothedConfidence(confidence);
  const angleNote = useMinimumVisibleValue(capture.cameraAngle.note, 5000);
  const quality = getCaptureQuality(smoothedConfidence, capture);
  const isStage = variant === "stage";

  return (
    <div
      className={`rounded-md border ${
        isStage ? "flex h-full min-h-[420px] flex-col justify-center p-6 text-center sm:p-10 lg:min-h-[640px]" : "p-4"
      } ${quality.className}`}
    >
      <div className={`flex gap-3 ${isStage ? "items-center justify-center" : "items-start justify-between"}`}>
        <div>
          <p className={`${isStage ? "text-base" : "text-xs"} font-medium uppercase tracking-wide text-current/70`}>
            Capture Quality
          </p>
          <p className={`${isStage ? "mt-3 text-6xl sm:text-7xl lg:text-8xl" : "mt-1 text-3xl"} font-black text-neutral-50`}>
            {quality.label}
          </p>
        </div>
      </div>
      <p className={`${isStage ? "mx-auto mt-8 max-w-4xl text-2xl leading-snug sm:text-3xl lg:text-4xl" : "mt-3 text-sm"} text-current/80`}>
        {quality.helper}
      </p>
      {angleNote && (
        <p
          className={`mx-auto rounded-md border border-sky-300/20 bg-sky-300/10 text-sky-100 ${
            isStage ? "mt-8 max-w-4xl px-5 py-4 text-xl leading-snug sm:text-2xl" : "mt-3 px-3 py-2 text-sm"
          }`}
        >
          {angleNote}
        </p>
      )}
    </div>
  );
};

const useSmoothedConfidence = (confidence: number) => {
  const [smoothedConfidence, setSmoothedConfidence] = useState(confidence);

  useEffect(() => {
    setSmoothedConfidence((current) => {
      if (!Number.isFinite(confidence)) {
        return current;
      }

      const smoothing = 0.28;
      return current + (confidence - current) * smoothing;
    });
  }, [confidence]);

  return smoothedConfidence;
};

const useMinimumVisibleValue = (value: string | null, minimumVisibleMs: number) => {
  const [visibleValue, setVisibleValue] = useState(value);
  const shownAtRef = useRef(value ? Date.now() : 0);
  const hideTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }

    if (value) {
      shownAtRef.current = Date.now();
      setVisibleValue(value);
      return;
    }

    const elapsed = Date.now() - shownAtRef.current;
    const remaining = minimumVisibleMs - elapsed;

    if (!visibleValue || remaining <= 0) {
      setVisibleValue(null);
      return;
    }

    hideTimerRef.current = window.setTimeout(() => {
      setVisibleValue(null);
      hideTimerRef.current = null;
    }, remaining);

    return () => {
      if (hideTimerRef.current !== null) {
        window.clearTimeout(hideTimerRef.current);
        hideTimerRef.current = null;
      }
    };
  }, [minimumVisibleMs, value, visibleValue]);

  return visibleValue;
};

// Keep the confidence calculation intact; only translate it into friendlier UI language here.
const getCaptureQuality = (confidence: number, capture: CaptureGuidance) => {
  const roundedConfidence = Math.round(confidence);

  if (roundedConfidence <= 50) {
    return {
      label: "Very Poor",
      helper: "Move farther back and make sure your full body is visible.",
      className: "border-red-300/22 bg-red-300/10 text-red-100",
    };
  }

  if (roundedConfidence <= 70) {
    return {
      label: "Poor",
      helper: getPoorCaptureHint(capture),
      className: "border-orange-300/22 bg-orange-300/10 text-orange-100",
    };
  }

  if (roundedConfidence < 80) {
    return {
      label: "Fair",
      helper: "Almost there. Improve framing until tracking reaches the start-ready range.",
      className: "border-amber-300/22 bg-amber-300/10 text-amber-100",
    };
  }

  if (roundedConfidence < 85) {
    return {
      label: "Good",
      helper: "Tracking should be good to start.",
      className: "border-teal-300/22 bg-teal-300/10 text-teal-100",
    };
  }

  return {
    label: "Excellent",
    helper: "Tracking is ready to start.",
    className: "border-emerald-300/22 bg-emerald-300/10 text-emerald-100",
  };
};

const getPoorCaptureHint = (capture: CaptureGuidance) => {
  if (!capture.visible.ankles) {
    return "Make sure both ankles and feet are on camera.";
  }

  if (!capture.visible.head) {
    return "Make sure your head is on camera.";
  }

  if (!capture.visible.knees) {
    return "Make sure both knees are visible.";
  }

  if (!capture.visible.hips) {
    return "Make sure your hips are visible.";
  }

  if (!capture.visible.shoulders) {
    return "Make sure both shoulders are visible.";
  }

  return "Move farther back and improve lighting so your full body stays visible.";
};

type MetricProps = {
  label: string;
  value: number | null;
  unit: string;
};

const Metric = ({ label, value, unit }: MetricProps) => (
  <div className="min-w-0 rounded-md border border-white/8 bg-white/[0.03] p-3">
    <p className="text-xs text-neutral-400">{label}</p>
    <p className="mt-1 flex min-w-0 items-baseline text-2xl font-semibold text-neutral-50">
      <span className="min-w-0 max-w-full truncate tabular-nums">{value ?? "--"}</span>
      <span className="ml-1 shrink-0 text-sm font-medium text-neutral-400">{value === null ? "" : unit}</span>
    </p>
  </div>
);

type SummaryValueProps = {
  label: string;
  value: string | number;
};

const SummaryValue = ({ label, value }: SummaryValueProps) => (
  <div className="rounded-md border border-white/8 bg-white/[0.03] p-3">
    <p className="text-xs text-neutral-400">{label}</p>
    <p className="mt-1 text-2xl font-semibold text-neutral-50">{value}</p>
  </div>
);

type StatusRowProps = {
  label: string;
  value: string;
  state: "good" | "warning" | "issue";
  icon: LucideIcon;
};

const stateClass = {
  good: "text-emerald-200 bg-emerald-300/10 border-emerald-300/18",
  warning: "text-amber-200 bg-amber-300/10 border-amber-300/18",
  issue: "text-red-200 bg-red-300/10 border-red-300/18",
};

const StatusRow = ({ label, value, state, icon: Icon }: StatusRowProps) => (
  <div className="flex items-center justify-between rounded-md border border-white/8 bg-white/[0.03] px-3 py-2">
    <div className="flex items-center gap-2 text-sm text-neutral-300">
      <Icon className="h-4 w-4 text-neutral-400" aria-hidden />
      {label}
    </div>
    <span className={`rounded-md border px-2 py-1 text-xs font-semibold ${stateClass[state]}`}>{value}</span>
  </div>
);

const formatDepthRate = (report: SessionReport) => {
  const total = Math.max(1, report.depthBreakdown.above_parallel + report.depthBreakdown.parallel + report.depthBreakdown.below_parallel);
  const atDepth = Math.round(((report.depthBreakdown.parallel + report.depthBreakdown.below_parallel) / total) * 100);
  return `${atDepth}%`;
};

const formatReliableRate = (rate: number, reliability: number) => (reliability < 25 ? "N/A" : `${rate}%`);

const formatDuration = (totalSeconds: number) => {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
};
