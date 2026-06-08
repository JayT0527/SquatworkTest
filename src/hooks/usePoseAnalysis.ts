import { RefObject, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  AngleSample,
  AnalyzerStatus,
  RecordingState,
  SessionFrame,
  SessionReport,
  SquatAnalysis,
} from "../types/analysis";
import { drawPoseOverlay } from "../utils/poseDrawing";
import { buildSessionReport } from "../utils/sessionReport";
import { SquatAnalyzer } from "../utils/squatAnalyzer";
import { LandmarkSmoother } from "../utils/smoothing";
import { estimatePose, loadPoseDetector } from "../services/poseDetector";
import { validateSessionFrame } from "../security/validation";

type UsePoseAnalysisInput = {
  enabled: boolean;
  videoRef: RefObject<HTMLVideoElement>;
  canvasRef: RefObject<HTMLCanvasElement>;
};

export const usePoseAnalysis = ({ enabled, videoRef, canvasRef }: UsePoseAnalysisInput) => {
  const [analysis, setAnalysis] = useState<SquatAnalysis | null>(null);
  const [history, setHistory] = useState<AngleSample[]>([]);
  const [report, setReport] = useState<SessionReport | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingState, setRecordingState] = useState<RecordingState>("idle");
  const [capturedFrameCount, setCapturedFrameCount] = useState(0);
  const [repFlash, setRepFlash] = useState({ count: 0, id: 0 });
  const [status, setStatus] = useState<AnalyzerStatus>({ model: "idle", error: null });
  const analyzerRef = useRef(new SquatAnalyzer());
  const smootherRef = useRef(new LandmarkSmoother());
  const lastUiUpdateRef = useRef(0);
  const lastRecordAtRef = useRef(0);
  const lastFrameAtRef = useRef(0);
  const fpsRef = useRef(0);
  const recordingRef = useRef(false);
  const collectionActiveRef = useRef(false);
  const recordingStartedAtRef = useRef(0);
  const readySinceRef = useRef(0);
  const lastRepCountRef = useRef(0);
  const collectionRepOffsetRef = useRef(0);
  const framesRef = useRef<SessionFrame[]>([]);

  const resetSession = useCallback(() => {
    analyzerRef.current.reset();
    smootherRef.current.reset();
    framesRef.current = [];
    recordingRef.current = false;
    collectionActiveRef.current = false;
    recordingStartedAtRef.current = 0;
    readySinceRef.current = 0;
    lastRepCountRef.current = 0;
    collectionRepOffsetRef.current = 0;
    lastRecordAtRef.current = 0;
    setAnalysis(null);
    setHistory([]);
    setReport(null);
    setIsRecording(false);
    setRecordingState("idle");
    setCapturedFrameCount(0);
    setRepFlash({ count: 0, id: 0 });
  }, []);

  const beginRecording = useCallback(() => {
    analyzerRef.current.reset();
    smootherRef.current.reset();
    framesRef.current = [];
    recordingRef.current = true;
    collectionActiveRef.current = false;
    recordingStartedAtRef.current = 0;
    readySinceRef.current = 0;
    lastRepCountRef.current = 0;
    collectionRepOffsetRef.current = 0;
    lastRecordAtRef.current = 0;
    lastUiUpdateRef.current = 0;
    setAnalysis(null);
    setHistory([]);
    setReport(null);
    setIsRecording(true);
    setRecordingState("waiting");
    setCapturedFrameCount(0);
    setRepFlash({ count: 0, id: 0 });
  }, []);

  const finishRecording = useCallback(() => {
    if (!recordingRef.current) {
      return report;
    }

    recordingRef.current = false;
    collectionActiveRef.current = false;
    setIsRecording(false);
    setRecordingState("idle");

    const durationSeconds = recordingStartedAtRef.current
      ? Math.max(1, Math.round((performance.now() - recordingStartedAtRef.current) / 1000))
      : 1;
    const nextReport = buildSessionReport(framesRef.current, durationSeconds);
    setReport(nextReport);
    setHistory(nextReport.samples.slice(-90));
    setAnalysis(null);
    return nextReport;
  }, [report]);

  useEffect(() => {
    let cancelled = false;
    let animationFrame = 0;

    if (!enabled) {
      setStatus({ model: "idle", error: null });
      return;
    }

    const run = async () => {
      setStatus({ model: "loading", error: null });

      try {
        const detector = await loadPoseDetector();

        if (cancelled) {
          return;
        }

        setStatus({ model: "ready", error: null });

        const tick = async () => {
          const video = videoRef.current;
          const canvas = canvasRef.current;
          const now = performance.now();

          if (video && canvas && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
            const elapsed = now - lastFrameAtRef.current;
            lastFrameAtRef.current = now;
            fpsRef.current = elapsed > 0 ? fpsRef.current * 0.85 + (1000 / elapsed) * 0.15 : fpsRef.current;

            const keypoints = smootherRef.current.smooth(await estimatePose(detector, video));
            const nextAnalysis = analyzerRef.current.analyze(keypoints, now, fpsRef.current);
            const recording = recordingRef.current;

            drawPoseOverlay({
              canvas,
              keypoints,
              videoWidth: video.videoWidth,
              videoHeight: video.videoHeight,
              analysis: null,
            });

            if (recording && !collectionActiveRef.current) {
              if (isReadyToCollect(nextAnalysis)) {
                readySinceRef.current = readySinceRef.current || now;

                if (now - readySinceRef.current > 650) {
                  collectionActiveRef.current = true;
                  recordingStartedAtRef.current = now;
                  collectionRepOffsetRef.current = nextAnalysis.reps;
                  lastRepCountRef.current = 0;
                  setRecordingState("recording");
                  playReadyDing();
                }
              } else {
                readySinceRef.current = 0;
              }
            }

            if (recording && collectionActiveRef.current) {
              const shouldSample = shouldRecordSquatFrame(nextAnalysis);
              const normalizedReps = Math.max(0, nextAnalysis.reps - collectionRepOffsetRef.current);

              if (normalizedReps > lastRepCountRef.current) {
                lastRepCountRef.current = normalizedReps;
                setRepFlash({ count: normalizedReps, id: now });
              }

              if (shouldSample) {
                if (now - lastRecordAtRef.current > 120) {
                  lastRecordAtRef.current = now;
                  const nextFrame = validateSessionFrame(
                    toSessionFrame(nextAnalysis, now - recordingStartedAtRef.current, normalizedReps),
                  );

                  if (nextFrame) {
                    framesRef.current.push(nextFrame);
                    setCapturedFrameCount(framesRef.current.length);
                  }
                }
              }
            }

            if (recording && now - lastUiUpdateRef.current > 700) {
              lastUiUpdateRef.current = now;
              setAnalysis(nextAnalysis);
            }

            if (!recording && now - lastUiUpdateRef.current > 180) {
              lastUiUpdateRef.current = now;
              setAnalysis(nextAnalysis);
            }
          }

          if (!cancelled) {
            animationFrame = requestAnimationFrame(() => {
              void tick();
            });
          }
        };

        animationFrame = requestAnimationFrame(() => {
          void tick();
        });
      } catch (caught) {
        const error = caught instanceof Error ? caught.message : "Pose model failed to load.";
        setStatus({ model: "error", error });
      }
    };

    void run();

    return () => {
      cancelled = true;
      cancelAnimationFrame(animationFrame);
    };
  }, [canvasRef, enabled, videoRef]);

  return useMemo(
    () => ({
      analysis,
      beginRecording,
      finishRecording,
      history,
      isRecording,
      recordingState,
      capturedFrameCount,
      repFlash,
      report,
      status,
      resetSession,
    }),
    [
      analysis,
      beginRecording,
      capturedFrameCount,
      finishRecording,
      history,
      isRecording,
      repFlash,
      recordingState,
      report,
      resetSession,
      status,
    ],
  );
};

const READY_CONFIDENCE = 80;

const isReadyToCollect = (analysis: SquatAnalysis) =>
  analysis.confidence >= READY_CONFIDENCE && analysis.angles.averageKnee !== null && analysis.angles.averageHip !== null;

const shouldRecordSquatFrame = (analysis: SquatAnalysis) => {
  const knee = analysis.angles.averageKnee ?? 180;
  const hip = analysis.angles.averageHip ?? 180;

  return (
    analysis.confidence >= 45 &&
    analysis.body.hipY !== null &&
    analysis.body.scale !== null &&
    (analysis.phase === "descending" ||
      analysis.phase === "bottom" ||
      analysis.phase === "ascending" ||
      analysis.depth !== "above_parallel" ||
      knee < 162 ||
      hip < 155)
  );
};

const toSessionFrame = (analysis: SquatAnalysis, elapsedMs: number, reps: number): SessionFrame => ({
  elapsedMs: Math.round(elapsedMs),
  angles: analysis.angles,
  depth: analysis.depth,
  phase: analysis.phase,
  reps,
  score: analysis.currentScore,
  confidence: analysis.confidence,
  tracking: analysis.tracking,
  body: analysis.body,
});

const playReadyDing = () => {
  const AudioContextClass =
    window.AudioContext || (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;

  if (!AudioContextClass) {
    return;
  }

  const context = new AudioContextClass();
  const oscillator = context.createOscillator();
  const gain = context.createGain();

  oscillator.frequency.setValueAtTime(880, context.currentTime);
  oscillator.frequency.exponentialRampToValueAtTime(1320, context.currentTime + 0.12);
  gain.gain.setValueAtTime(0.0001, context.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.16, context.currentTime + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + 0.18);
  oscillator.connect(gain);
  gain.connect(context.destination);
  oscillator.start();
  oscillator.stop(context.currentTime + 0.2);
  window.setTimeout(() => void context.close(), 320);
};
