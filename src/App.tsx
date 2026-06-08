import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Timer } from "lucide-react";
import { AngleChart } from "./components/AngleChart";
import { CameraFeed } from "./components/CameraFeed";
import { CaptureQuality, MetricsPanel } from "./components/MetricsPanel";
import { ExerciseMode, OnboardingModal } from "./components/OnboardingModal";
import { SquatworksLogo } from "./components/SquatworksLogo";
import { useCamera } from "./hooks/useCamera";
import { usePoseAnalysis } from "./hooks/usePoseAnalysis";

const App = () => {
  const [cameraStarted, setCameraStarted] = useState(false);
  const [exerciseMode, setExerciseMode] = useState<ExerciseMode>("squat");
  const [recordingStartedAt, setRecordingStartedAt] = useState<number | null>(null);
  const [recordingEndedAt, setRecordingEndedAt] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const camera = useCamera(cameraStarted);
  const {
    analysis,
    beginRecording,
    finishRecording,
    history,
    isRecording,
    repFlash,
    recordingState,
    report,
    status,
    resetSession,
  } = usePoseAnalysis({
    enabled: cameraStarted && camera.status === "ready",
    videoRef,
    canvasRef,
  });

  useEffect(() => {
    if (!isRecording) {
      return;
    }

    const timer = window.setInterval(() => {
      setNow(Date.now());
    }, 1000);

    return () => window.clearInterval(timer);
  }, [isRecording]);

  const elapsedSeconds = isRecording && recordingStartedAt
    ? Math.max(0, Math.round((now - recordingStartedAt) / 1000))
    : report?.durationSeconds ?? (recordingStartedAt && recordingEndedAt ? Math.round((recordingEndedAt - recordingStartedAt) / 1000) : 0);
  const canRecord = camera.status === "ready" && status.model === "ready" && !isRecording;
  const shouldStageCaptureQuality = cameraStarted && !report && !isRecording;
  const [isStageCaptureQualityVisible, setIsStageCaptureQualityVisible] = useState(shouldStageCaptureQuality);

  useEffect(() => {
    if (isStageCaptureQualityVisible === shouldStageCaptureQuality) {
      return;
    }

    const transition = (document as ViewTransitionDocument).startViewTransition;

    if (!transition) {
      setIsStageCaptureQualityVisible(shouldStageCaptureQuality);
      return;
    }

    transition.call(document, () => {
      flushSync(() => {
        setIsStageCaptureQualityVisible(shouldStageCaptureQuality);
      });
    });
  }, [isStageCaptureQualityVisible, shouldStageCaptureQuality]);

  const handleOpenCamera = () => {
    if (exerciseMode !== "squat") {
      return;
    }

    setCameraStarted(true);
    const currentTime = Date.now();
    setNow(currentTime);
  };

  const handleStartSet = () => {
    const currentTime = Date.now();
    beginRecording();
    setRecordingStartedAt(currentTime);
    setRecordingEndedAt(null);
    setNow(currentTime);
  };

  const handleFinishSet = () => {
    finishRecording();
    const currentTime = Date.now();
    setRecordingEndedAt(currentTime);
    setNow(currentTime);
  };

  const handleResetReport = () => {
    resetSession();
    const currentTime = Date.now();
    setRecordingStartedAt(null);
    setRecordingEndedAt(null);
    setNow(currentTime);
  };

  return (
    <main className="min-h-screen px-4 py-4 text-neutral-50 sm:px-6 lg:px-8">
      {!cameraStarted && (
        <OnboardingModal
          mode={exerciseMode}
          onModeChange={setExerciseMode}
          onStart={handleOpenCamera}
        />
      )}

      <header className="mx-auto mb-4 flex max-w-[1500px] flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <SquatworksLogo />
          <div>
            <h1 className="text-xl font-semibold leading-tight text-neutral-50">Squatworks</h1>
            <p className="text-sm text-neutral-400">Created by Patchworks</p>
          </div>
        </div>

        {isRecording && (
          <div className="flex items-center gap-2 rounded-md border border-red-300/20 bg-red-300/10 px-3 py-2 text-sm font-semibold text-red-100">
            <Timer className="h-4 w-4 text-red-200" aria-hidden />
            <span>Recording {formatDuration(elapsedSeconds)}</span>
          </div>
        )}
      </header>

      <div className="mx-auto grid max-w-[1500px] grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_410px]">
        {isStageCaptureQualityVisible ? (
          <CaptureQuality
            capture={analysis?.capture}
            confidence={analysis?.confidence ?? 0}
            variant="stage"
          />
        ) : (
          <CameraFeed
            analysis={analysis}
            analyzerStatus={status}
            camera={camera}
            canRecord={canRecord}
            canvasRef={canvasRef}
            hasReport={Boolean(report)}
            isRecording={isRecording}
            onFinishSet={handleFinishSet}
            onResetReport={handleResetReport}
            onStartSet={handleStartSet}
            repFlash={repFlash}
            recordingState={recordingState}
            videoRef={videoRef}
          />
        )}
        <MetricsPanel
          analysis={analysis}
          cameraSlot={
            isStageCaptureQualityVisible ? (
              <CameraFeed
                analysis={analysis}
                analyzerStatus={status}
                camera={camera}
                canRecord={canRecord}
                canvasRef={canvasRef}
                hasReport={Boolean(report)}
                isRecording={isRecording}
                onFinishSet={handleFinishSet}
                onResetReport={handleResetReport}
                onStartSet={handleStartSet}
                repFlash={repFlash}
                recordingState={recordingState}
                variant="compact"
                videoRef={videoRef}
              />
            ) : undefined
          }
          elapsedSeconds={elapsedSeconds}
          isRecording={isRecording}
          onFinishSet={handleFinishSet}
          onReset={handleResetReport}
          recordingState={recordingState}
          report={report}
        />
      </div>

      <div className="mx-auto mt-4 max-w-[1500px]">
        <AngleChart samples={history} />
      </div>
    </main>
  );
};

type ViewTransitionDocument = Document & {
  startViewTransition?: (callback: () => void) => void;
};

const formatDuration = (totalSeconds: number) => {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
};

export default App;
