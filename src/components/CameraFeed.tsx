import { Camera, CameraOff, Play, RefreshCw, RotateCcw, Square, Video } from "lucide-react";
import { RefObject, useEffect } from "react";
import type { CSSProperties } from "react";
import type { CameraStatus } from "../hooks/useCamera";
import type { AnalyzerStatus, RecordingState, SquatAnalysis } from "../types/analysis";
import { LoadingScreen } from "./LoadingScreen";

type CameraController = {
  stream: MediaStream | null;
  status: CameraStatus;
  error: string | null;
  switchCamera: () => Promise<void>;
  hasMultipleCameras: boolean;
};

type CameraFeedProps = {
  videoRef: RefObject<HTMLVideoElement>;
  canvasRef: RefObject<HTMLCanvasElement>;
  camera: CameraController;
  analyzerStatus: AnalyzerStatus;
  analysis: SquatAnalysis | null;
  canRecord: boolean;
  isRecording: boolean;
  recordingState: RecordingState;
  repFlash: { count: number; id: number };
  hasReport: boolean;
  onStartSet: () => void;
  onFinishSet: () => void;
  onResetReport: () => void;
  variant?: "main" | "compact";
};

export const CameraFeed = ({
  videoRef,
  canvasRef,
  camera,
  analyzerStatus,
  analysis,
  canRecord,
  isRecording,
  repFlash,
  recordingState,
  hasReport,
  onStartSet,
  onFinishSet,
  onResetReport,
  variant = "main",
}: CameraFeedProps) => {
  useEffect(() => {
    if (videoRef.current && camera.stream) {
      videoRef.current.srcObject = camera.stream;
    }
  }, [camera.stream, videoRef]);

  const isLoading = camera.status === "requesting" || analyzerStatus.model === "loading";
  const loadingLabel = camera.status === "requesting" ? "Requesting camera" : "Loading MoveNet model";

  const isCompact = variant === "compact";

  return (
    <section
      className={`glass-panel relative overflow-hidden rounded-lg shadow-glow ${
        isCompact ? "min-h-[320px] lg:min-h-[360px]" : "min-h-[420px] lg:min-h-[640px]"
      }`}
      style={cameraTransitionStyle}
    >
      <div className="absolute left-4 top-4 z-10 flex items-center gap-2 rounded-md border border-white/10 bg-neutral-950/72 px-3 py-2 text-xs font-semibold text-neutral-200 backdrop-blur">
        <Video className="h-4 w-4 text-teal-300" aria-hidden />
        {recordingState === "waiting" ? "Waiting for position" : recordingState === "recording" ? "Recording set" : "Camera analysis"}
      </div>

      <div className="absolute right-4 top-4 z-10 flex items-center gap-2">
        <StatusPill status={camera.status} model={analyzerStatus.model} confidence={analysis?.confidence ?? 0} />
        <button
          aria-label="Switch camera"
          className="rounded-md border border-white/10 bg-neutral-950/72 p-2 text-neutral-200 backdrop-blur transition hover:border-teal-300/40 hover:text-teal-200 disabled:cursor-not-allowed disabled:opacity-40"
          disabled={!camera.hasMultipleCameras && camera.status !== "ready"}
          onClick={() => void camera.switchCamera()}
          type="button"
        >
          <RefreshCw className="h-4 w-4" aria-hidden />
        </button>
      </div>

      <div className="absolute inset-0 flex items-center justify-center bg-neutral-950">
        <video
          autoPlay
          className="h-full w-full scale-x-[-1] object-contain"
          muted
          playsInline
          ref={videoRef}
        />
        <canvas className="pointer-events-none absolute inset-0 h-full w-full" ref={canvasRef} />
      </div>

      {repFlash.count > 0 && (
        <div
          aria-live="polite"
          className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center"
          key={repFlash.id}
        >
          <div className="rep-flash flex h-40 w-40 items-center justify-center rounded-full border border-teal-200/40 bg-neutral-950/72 text-8xl font-black tabular-nums text-teal-100 shadow-glow backdrop-blur sm:h-48 sm:w-48 sm:text-9xl">
            {repFlash.count}
          </div>
        </div>
      )}

      {(camera.status === "denied" || camera.status === "error" || analyzerStatus.model === "error") && (
        <div className="absolute inset-x-4 bottom-4 z-20 rounded-md border border-red-300/20 bg-red-300/10 p-4 text-sm text-red-100 backdrop-blur">
          <div className="mb-1 flex items-center gap-2 font-semibold">
            <CameraOff className="h-4 w-4" aria-hidden />
            Analysis unavailable
          </div>
          <p>{camera.error ?? analyzerStatus.error ?? "Unable to initialize the camera or pose model."}</p>
        </div>
      )}

      {camera.status === "ready" && analyzerStatus.model !== "error" && isCompact && !isRecording && (
        <div className="absolute bottom-3 right-3 z-20 flex flex-col items-end gap-2">
          {hasReport && !isRecording && (
            <button
              className="flex items-center justify-center gap-2 rounded-md border border-white/10 bg-neutral-950/82 px-4 py-3 text-sm font-semibold text-neutral-200 backdrop-blur transition hover:border-teal-300/40 hover:text-teal-100"
              onClick={onResetReport}
              type="button"
            >
              <RotateCcw className="h-4 w-4" aria-hidden />
              Reset
            </button>
          )}

          <button
            className="flex min-h-12 items-center justify-center gap-2 rounded-md bg-teal-300 px-5 py-3 text-base font-black text-neutral-950 shadow-lg shadow-teal-950/30 transition hover:bg-teal-200 disabled:cursor-not-allowed disabled:opacity-50"
            disabled={!canRecord}
            onClick={onStartSet}
            type="button"
          >
            <Play className="h-5 w-5 fill-current" aria-hidden />
            Start
          </button>
        </div>
      )}

      {camera.status === "ready" && analyzerStatus.model !== "error" && !isCompact && !isRecording && (
        <div className="absolute inset-x-3 bottom-3 z-20 flex flex-col gap-4 rounded-md border border-white/10 bg-neutral-950/82 p-4 backdrop-blur sm:inset-x-4 sm:bottom-4 md:flex-row md:items-center md:justify-between">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-neutral-100">
              {recordingState === "waiting"
                ? "Get fully in frame"
                : recordingState === "recording"
                  ? "Squat now"
                  : hasReport
                    ? "Review ready"
                    : "Ready to record"}
            </p>
            <p className="text-xs text-neutral-400">
              {recordingState === "waiting"
                ? "Recording starts after 80% full-body confidence"
                : recordingState === "recording"
                  ? "Press Finish when the set is done"
                  : "Feedback appears after the set"}
            </p>
          </div>

          <div className="flex w-full flex-col gap-2 sm:flex-row md:w-auto md:items-center">
            {hasReport && !isRecording && (
              <button
                className="flex items-center justify-center gap-2 rounded-md border border-white/10 px-4 py-3 text-sm font-semibold text-neutral-200 transition hover:border-teal-300/40 hover:text-teal-100"
                onClick={onResetReport}
                type="button"
              >
                <RotateCcw className="h-4 w-4" aria-hidden />
                Reset
              </button>
            )}

            {isRecording ? (
              <button
                className="flex items-center justify-center gap-2 rounded-md bg-red-300 px-6 py-4 text-base font-black text-neutral-950 shadow-lg shadow-red-950/30 transition hover:bg-red-200"
                onClick={onFinishSet}
                type="button"
              >
                <Square className="h-4 w-4 fill-current" aria-hidden />
                Finish
              </button>
            ) : (
              <button
                className="flex min-h-14 items-center justify-center gap-2 rounded-md bg-teal-300 px-8 py-4 text-lg font-black text-neutral-950 shadow-lg shadow-teal-950/30 transition hover:bg-teal-200 disabled:cursor-not-allowed disabled:opacity-50 sm:min-w-40"
                disabled={!canRecord}
                onClick={onStartSet}
                type="button"
              >
                <Play className="h-5 w-5 fill-current" aria-hidden />
                Start
              </button>
            )}
          </div>
        </div>
      )}

      {camera.status === "idle" && (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-neutral-950/72">
          <div className="rounded-lg border border-white/10 bg-neutral-900/86 p-5 text-center">
            <Camera className="mx-auto h-8 w-8 text-teal-300" aria-hidden />
            <p className="mt-3 text-sm text-neutral-300">Camera will start after setup</p>
          </div>
        </div>
      )}

      {isLoading && <LoadingScreen label={loadingLabel} />}
    </section>
  );
};

const cameraTransitionStyle = {
  viewTransitionName: "squatworks-camera",
} as CSSProperties;

type StatusPillProps = {
  status: CameraStatus;
  model: AnalyzerStatus["model"];
  confidence: number;
};

const StatusPill = ({ status, model, confidence }: StatusPillProps) => {
  if (status === "denied" || status === "error" || model === "error") {
    return <span className="rounded-md bg-red-300 px-3 py-2 text-xs font-bold text-neutral-950">Unavailable</span>;
  }

  const ready = status === "ready" && model === "ready";
  const color = ready ? getConfidencePillClass(confidence) : "bg-amber-300 text-neutral-950";
  const label = ready ? `Confidence ${Math.round(confidence)}%` : "Initializing";

  return <span className={`rounded-md px-3 py-2 text-xs font-bold ${color}`}>{label}</span>;
};

const getConfidencePillClass = (confidence: number) => {
  if (confidence <= 50) {
    return "bg-red-300 text-neutral-950";
  }

  if (confidence <= 70) {
    return "bg-orange-300 text-neutral-950";
  }

  if (confidence < 80) {
    return "bg-amber-300 text-neutral-950";
  }

  if (confidence < 85) {
    return "bg-teal-300 text-neutral-950";
  }

  return "bg-emerald-300 text-neutral-950";
};
