export type SquatPhase = "standing" | "descending" | "bottom" | "ascending" | "lockout";

export type DepthStatus = "above_parallel" | "parallel" | "below_parallel" | "unknown";

export type RecordingState = "idle" | "waiting" | "recording" | "stopped";

export type FeedbackSeverity = "positive" | "warning" | "issue";

export type FeedbackMessage = {
  id: string;
  label: string;
  severity: FeedbackSeverity;
};

export type AngleMetrics = {
  leftKnee: number | null;
  rightKnee: number | null;
  averageKnee: number | null;
  leftHip: number | null;
  rightHip: number | null;
  averageHip: number | null;
  backLean: number | null;
};

export type TrackingMetrics = {
  kneeValgus: boolean;
  kneesTooForward: boolean;
  heelLift: boolean;
  symmetryScore: number;
  stabilityScore: number;
  reliability: {
    kneeValgus: boolean;
    kneesTooForward: boolean;
    heelLift: boolean;
  };
};

export type CaptureGuidance = {
  visible: {
    head: boolean;
    shoulders: boolean;
    hips: boolean;
    knees: boolean;
    ankles: boolean;
  };
  cameraAngle: {
    isOptimal: boolean;
    note: string | null;
  };
};

export type SquatAnalysis = {
  angles: AngleMetrics;
  depth: DepthStatus;
  phase: SquatPhase;
  reps: number;
  currentScore: number;
  averageScore: number;
  confidence: number;
  fps: number;
  tracking: TrackingMetrics;
  capture: CaptureGuidance;
  body: BodyFrame;
  feedback: FeedbackMessage[];
  updatedAt: number;
};

export type AngleSample = {
  time: number;
  knee: number | null;
  hip: number | null;
  back: number | null;
  score: number;
};

export type BodyFrame = {
  centerX: number | null;
  centerY: number | null;
  hipY: number | null;
  kneeY: number | null;
  scale: number | null;
};

export type SessionFrame = {
  elapsedMs: number;
  angles: AngleMetrics;
  depth: DepthStatus;
  phase: SquatPhase;
  reps: number;
  score: number;
  confidence: number;
  tracking: TrackingMetrics;
  body: BodyFrame;
};

export type RepScoreBreakdown = {
  depth: number;
  forwardLean: number;
  kneeTracking: number;
  heelLift: number;
  stability: number;
  confidence: number;
};

export type RepAttempt = {
  id: number;
  startMs: number;
  bottomMs: number;
  endMs: number;
  frames: SessionFrame[];
  score: number;
  breakdown: RepScoreBreakdown;
  minKneeAngle: number | null;
  bottomDepth: DepthStatus;
  maxForwardLean: number | null;
  confidence: number;
};

export type SessionReport = {
  durationSeconds: number;
  reps: number;
  averageScore: number;
  bestScore: number;
  lowestScore: number;
  averageAngles: AngleMetrics;
  depthBreakdown: Record<DepthStatus, number>;
  issueRates: {
    kneeValgus: number;
    kneesTooForward: number;
    heelLift: number;
    forwardLean: number;
    shallowDepth: number;
  };
  issueReliability: {
    kneeValgus: number;
    kneesTooForward: number;
    heelLift: number;
  };
  confidence: number;
  feedback: FeedbackMessage[];
  samples: AngleSample[];
  repAttempts: RepAttempt[];
  createdAt: number;
};

export type AnalyzerStatus = {
  model: "idle" | "loading" | "ready" | "error";
  error: string | null;
};
