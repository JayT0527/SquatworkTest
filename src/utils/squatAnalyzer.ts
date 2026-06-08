import type {
  AngleMetrics,
  DepthStatus,
  FeedbackMessage,
  SquatAnalysis,
  TrackingMetrics,
} from "../types/analysis";
import type { PoseKeypoint, Vector2 } from "../types/pose";
import {
  angleFromVertical,
  averageNumbers,
  calculateAngle,
  clamp,
  distance,
  getPoint,
  midpoint,
  perpendicularDistanceToLine,
  round,
  toKeypointMap,
} from "./geometry";
import { RepCounterEngine } from "./repCounter";
import { StableSet, ValueSmoother } from "./smoothing";

const UNKNOWN_ANALYSIS: SquatAnalysis = {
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
  feedback: [
    {
      id: "body_visibility",
      label: "Step back until shoulders, hips, knees, and ankles are visible",
      severity: "warning",
    },
  ],
  updatedAt: 0,
};

export class SquatAnalyzer {
  private readonly repCounter = new RepCounterEngine();
  private readonly feedbackStabilizer = new StableSet();
  private readonly scoreSmoother = new ValueSmoother(0.28);
  private averageScore = 0;
  private scoreSamples = 0;
  private standingAnkleBaseline: number | null = null;
  private lastFps = 0;

  reset() {
    this.repCounter.reset();
    this.feedbackStabilizer.update([]);
    this.scoreSmoother.reset();
    this.averageScore = 0;
    this.scoreSamples = 0;
    this.standingAnkleBaseline = null;
  }

  analyze(keypoints: PoseKeypoint[], timestamp: number, fps: number): SquatAnalysis {
    const map = toKeypointMap(keypoints);
    const leftShoulder = getPoint(map, "left_shoulder", 0.18);
    const rightShoulder = getPoint(map, "right_shoulder", 0.18);
    const leftHip = getPoint(map, "left_hip", 0.18);
    const rightHip = getPoint(map, "right_hip", 0.18);
    const leftKnee = getPoint(map, "left_knee", 0.18);
    const rightKnee = getPoint(map, "right_knee", 0.18);
    const leftAnkle = getPoint(map, "left_ankle", 0.18);
    const rightAnkle = getPoint(map, "right_ankle", 0.18);
    const nose = getPoint(map, "nose", 0.2);
    const visiblePoints = [
      leftShoulder,
      rightShoulder,
      leftHip,
      rightHip,
      leftKnee,
      rightKnee,
      leftAnkle,
      rightAnkle,
      nose,
    ];
    const leftSide = buildSide(leftShoulder, leftHip, leftKnee, leftAnkle);
    const rightSide = buildSide(rightShoulder, rightHip, rightKnee, rightAnkle);
    const primarySide = pickPrimarySide(leftSide, rightSide);
    const confidence = calculatePoseConfidence({
      visiblePoints,
      primarySide,
      head: nose,
    });
    const capture = buildCaptureGuidance({
      nose,
      leftShoulder,
      rightShoulder,
      leftHip,
      rightHip,
      leftKnee,
      rightKnee,
      leftAnkle,
      rightAnkle,
      primarySide,
    });

    if (confidence < 0.18 || !primarySide) {
      return {
        ...UNKNOWN_ANALYSIS,
        capture,
        reps: this.repCounter.update({ kneeAngle: null, depth: "unknown", timestamp }).reps,
        fps,
        updatedAt: timestamp,
      };
    }

    const leftKneeAngle =
      leftHip && leftKnee && leftAnkle ? calculateAngle(leftHip, leftKnee, leftAnkle) : null;
    const rightKneeAngle =
      rightHip && rightKnee && rightAnkle ? calculateAngle(rightHip, rightKnee, rightAnkle) : null;
    const leftHipAngle =
      leftShoulder && leftHip && leftKnee ? calculateAngle(leftShoulder, leftHip, leftKnee) : null;
    const rightHipAngle =
      rightShoulder && rightHip && rightKnee ? calculateAngle(rightShoulder, rightHip, rightKnee) : null;

    const shoulders = pointAverage([leftShoulder, rightShoulder]) ?? primarySide.shoulder;
    const hips = pointAverage([leftHip, rightHip]) ?? primarySide.hip;
    const ankles = leftAnkle && rightAnkle ? midpoint(leftAnkle, rightAnkle) : leftAnkle ?? rightAnkle;
    const body = buildBodyFrame({
      shoulders,
      hips,
      knees: pointAverage([leftKnee, rightKnee]) ?? primarySide.knee,
      ankles,
      side: primarySide,
    });
    const backLean = primarySide.shoulder
      ? angleFromVertical(primarySide.shoulder, primarySide.hip)
      : shoulders
        ? angleFromVertical(shoulders, hips)
        : null;
    const averageKnee = averageNumbers([leftKneeAngle, rightKneeAngle]);
    const averageHip = averageNumbers([leftHipAngle, rightHipAngle]);
    const workingKnee = averageKnee ?? primarySide.kneeAngle;
    const workingHip = averageHip ?? primarySide.hipAngle;
    const depth = detectDepth(primarySide, workingKnee);
    const tracking = evaluateTracking({
      primaryHip: primarySide.hip,
      primaryKnee: primarySide.knee,
      primaryAnkle: primarySide.ankle,
      leftHip,
      rightHip,
      leftKnee,
      rightKnee,
      leftAnkle,
      rightAnkle,
      averageKnee: workingKnee,
      standingAnkleBaseline: this.standingAnkleBaseline,
    });

    const repState = this.repCounter.update({
      kneeAngle: workingKnee,
      depth,
      timestamp,
    });

    if (repState.phase === "standing" && ankles) {
      const ankleY = ankles.y;
      this.standingAnkleBaseline =
        this.standingAnkleBaseline === null
          ? ankleY
          : this.standingAnkleBaseline + (ankleY - this.standingAnkleBaseline) * 0.08;
    }

    const rawScore = scoreForm({
      depth,
      phase: repState.phase,
      tracking,
      backLean,
      averageKnee: workingKnee,
      averageHip: workingHip,
    });
    const currentScore = round(this.scoreSmoother.next(rawScore));
    this.averageScore =
      this.scoreSamples === 0
        ? currentScore
        : (this.averageScore * this.scoreSamples + currentScore) / (this.scoreSamples + 1);
    this.scoreSamples += 1;

    const angles: AngleMetrics = {
      leftKnee: nullableRound(leftKneeAngle),
      rightKnee: nullableRound(rightKneeAngle),
      averageKnee: nullableRound(workingKnee),
      leftHip: nullableRound(leftHipAngle),
      rightHip: nullableRound(rightHipAngle),
      averageHip: nullableRound(workingHip),
      backLean: nullableRound(backLean),
    };

    this.lastFps = fps || this.lastFps;

    return {
      angles,
      depth,
      phase: repState.phase,
      reps: repState.reps,
      currentScore,
      averageScore: round(this.averageScore),
      confidence: round(confidence * 100),
      fps: round(this.lastFps),
      tracking,
      capture,
      body,
      feedback: buildFeedback({
        depth,
        phase: repState.phase,
        tracking,
        backLean,
        currentScore,
        stableIds: this.feedbackStabilizer,
      }),
      updatedAt: timestamp,
    };
  }
}

const nullableRound = (value: number | null) => (value === null ? null : round(value));

type SidePose = {
  shoulder: PoseKeypoint | null;
  hip: PoseKeypoint;
  knee: PoseKeypoint;
  ankle: PoseKeypoint | null;
  confidence: number;
  kneeAngle: number | null;
  hipAngle: number | null;
  legLength: number;
};

const buildSide = (
  shoulder: PoseKeypoint | null,
  hip: PoseKeypoint | null,
  knee: PoseKeypoint | null,
  ankle: PoseKeypoint | null,
): SidePose | null => {
  if (!hip || !knee) {
    return null;
  }

  const scoredPoints = [shoulder, hip, knee, ankle].filter((point): point is PoseKeypoint => Boolean(point));
  const legLength = ankle ? distance(hip, ankle) : distance(hip, knee) * 2;

  return {
    shoulder,
    hip,
    knee,
    ankle,
    confidence: averageNumbers(scoredPoints.map((point) => point.score)) ?? 0,
    kneeAngle: ankle ? calculateAngle(hip, knee, ankle) : null,
    hipAngle: shoulder ? calculateAngle(shoulder, hip, knee) : null,
    legLength,
  };
};

const pickPrimarySide = (left: SidePose | null, right: SidePose | null) => {
  if (!left) return right;
  if (!right) return left;
  return left.confidence >= right.confidence ? left : right;
};

type CaptureGuidanceInput = {
  nose: PoseKeypoint | null;
  leftShoulder: PoseKeypoint | null;
  rightShoulder: PoseKeypoint | null;
  leftHip: PoseKeypoint | null;
  rightHip: PoseKeypoint | null;
  leftKnee: PoseKeypoint | null;
  rightKnee: PoseKeypoint | null;
  leftAnkle: PoseKeypoint | null;
  rightAnkle: PoseKeypoint | null;
  primarySide: SidePose | null;
};

const buildCaptureGuidance = ({
  nose,
  leftShoulder,
  rightShoulder,
  leftHip,
  rightHip,
  leftKnee,
  rightKnee,
  leftAnkle,
  rightAnkle,
  primarySide,
}: CaptureGuidanceInput) => {
  const shouldersVisible = Boolean(leftShoulder && rightShoulder);
  const hipsVisible = Boolean(leftHip && rightHip);
  const kneesVisible = Boolean(leftKnee && rightKnee);
  const anklesVisible = Boolean(leftAnkle && rightAnkle);

  return {
    visible: {
      head: Boolean(nose),
      shoulders: shouldersVisible,
      hips: hipsVisible,
      knees: kneesVisible,
      ankles: anklesVisible,
    },
    cameraAngle: estimateCameraAngle({
      leftShoulder,
      rightShoulder,
      leftHip,
      rightHip,
      primarySide,
    }),
  };
};

type CameraAngleInput = {
  leftShoulder: PoseKeypoint | null;
  rightShoulder: PoseKeypoint | null;
  leftHip: PoseKeypoint | null;
  rightHip: PoseKeypoint | null;
  primarySide: SidePose | null;
};

const estimateCameraAngle = ({ leftShoulder, rightShoulder, leftHip, rightHip, primarySide }: CameraAngleInput) => {
  if (!primarySide || !leftHip || !rightHip) {
    return {
      isOptimal: false,
      note: null,
    };
  }

  const hipWidth = Math.abs(leftHip.x - rightHip.x);
  const shoulderWidth = leftShoulder && rightShoulder ? Math.abs(leftShoulder.x - rightShoulder.x) : null;
  const bodyScale = primarySide.legLength || (primarySide.ankle ? distance(primarySide.hip, primarySide.ankle) : 0);
  const widthRatio = bodyScale > 0 ? (averageNumbers([hipWidth, shoulderWidth]) ?? hipWidth) / bodyScale : null;

  if (widthRatio === null) {
    return {
      isOptimal: false,
      note: null,
    };
  }

  if (widthRatio < 0.16) {
    return {
      isOptimal: false,
      note: "Camera angle note: rotate slightly toward the camera so both sides of your body are visible, closer to a 45° view.",
    };
  }

  if (widthRatio > 0.42) {
    return {
      isOptimal: false,
      note: "Camera angle note: turn slightly sideways so the camera sees you closer to a 45° view, not straight-on.",
    };
  }

  return {
    isOptimal: true,
    note: null,
  };
};

type ConfidenceInput = {
  visiblePoints: Array<PoseKeypoint | null>;
  primarySide: SidePose | null;
  head: PoseKeypoint | null;
};

const calculatePoseConfidence = ({ visiblePoints, primarySide, head }: ConfidenceInput) => {
  const visible = visiblePoints.filter((point): point is PoseKeypoint => Boolean(point));
  const coverage = visible.length / 9;
  const visibleConfidence = averageNumbers(visible.map((point) => point.score)) ?? 0;
  const requiredCompleteness =
    (head ? 0.12 : 0) +
    (primarySide?.shoulder ? 0.16 : 0) +
    (primarySide?.hip ? 0.2 : 0) +
    (primarySide?.knee ? 0.24 : 0) +
    (primarySide?.ankle ? 0.28 : 0);
  const sideConfidence = primarySide?.confidence ?? 0;
  let confidence = requiredCompleteness * 0.52 + sideConfidence * 0.26 + visibleConfidence * 0.14 + coverage * 0.08;

  if (!primarySide?.ankle) {
    confidence = Math.min(confidence, 0.56);
  }

  if (!primarySide?.knee || !primarySide?.hip) {
    confidence = Math.min(confidence, 0.34);
  }

  if (!head && !primarySide?.shoulder) {
    confidence = Math.min(confidence, 0.62);
  }

  return clamp(confidence, 0, 1);
};

const pointAverage = (points: Array<PoseKeypoint | null>): Vector2 | null => {
  const visible = points.filter((point): point is PoseKeypoint => Boolean(point));

  if (!visible.length) {
    return null;
  }

  return {
    x: visible.reduce((sum, point) => sum + point.x, 0) / visible.length,
    y: visible.reduce((sum, point) => sum + point.y, 0) / visible.length,
  };
};

type BodyFrameInput = {
  shoulders: Vector2 | null;
  hips: Vector2;
  knees: Vector2;
  ankles: Vector2 | null;
  side: SidePose;
};

const buildBodyFrame = ({ shoulders, hips, knees, ankles, side }: BodyFrameInput) => {
  const visible = [shoulders, hips, knees, ankles].filter((point): point is Vector2 => Boolean(point));
  const centerX = averageNumbers(visible.map((point) => point.x));
  const centerY = averageNumbers(visible.map((point) => point.y));
  const torso = shoulders ? distance(shoulders, hips) : null;
  const leg = ankles ? distance(hips, ankles) : side.legLength;
  const scale = averageNumbers([torso ? torso * 2 : null, leg]);

  return {
    centerX: centerX === null ? null : round(centerX),
    centerY: centerY === null ? null : round(centerY),
    hipY: round(hips.y),
    kneeY: round(knees.y),
    scale: scale === null ? null : round(scale),
  };
};

const detectDepth = (side: SidePose, kneeAngle: number | null): DepthStatus => {
  const tolerance = clamp(side.legLength * 0.07, 14, 42);
  const hipRelativeToKnee = side.hip.y - side.knee.y;

  if (kneeAngle !== null && kneeAngle > 148) {
    return "above_parallel";
  }

  if (hipRelativeToKnee > tolerance) {
    return "below_parallel";
  }

  if (hipRelativeToKnee > -tolerance) {
    return "parallel";
  }

  return "above_parallel";
};

type TrackingInput = {
  primaryHip: Vector2;
  primaryKnee: Vector2;
  primaryAnkle: Vector2 | null;
  leftHip: Vector2 | null;
  rightHip: Vector2 | null;
  leftKnee: Vector2 | null;
  rightKnee: Vector2 | null;
  leftAnkle: Vector2 | null;
  rightAnkle: Vector2 | null;
  averageKnee: number | null;
  standingAnkleBaseline: number | null;
};

const evaluateTracking = ({
  primaryHip,
  primaryKnee,
  primaryAnkle,
  leftHip,
  rightHip,
  leftKnee,
  rightKnee,
  leftAnkle,
  rightAnkle,
  averageKnee,
  standingAnkleBaseline,
}: TrackingInput): TrackingMetrics => {
  const hasFullFrontView = Boolean(leftHip && rightHip && leftKnee && rightKnee && leftAnkle && rightAnkle);
  const ankleWidth = leftAnkle && rightAnkle ? Math.abs(leftAnkle.x - rightAnkle.x) : 0;
  const kneeWidth = leftKnee && rightKnee ? Math.abs(leftKnee.x - rightKnee.x) : 0;
  const hipWidth = leftHip && rightHip ? Math.abs(leftHip.x - rightHip.x) : 0;
  const frontViewReliable = hasFullFrontView && ankleWidth > 28 && hipWidth > 28 && kneeWidth > 12;
  const sideViewReliable = Boolean(primaryAnkle && distance(primaryHip, primaryAnkle) > 40);
  const leftDeviation =
    frontViewReliable && leftHip && leftKnee && leftAnkle && distance(leftHip, leftAnkle) > 0
      ? perpendicularDistanceToLine(leftKnee, leftHip, leftAnkle) / distance(leftHip, leftAnkle)
      : 0;
  const rightDeviation =
    frontViewReliable && rightHip && rightKnee && rightAnkle && distance(rightHip, rightAnkle) > 0
      ? perpendicularDistanceToLine(rightKnee, rightHip, rightAnkle) / distance(rightHip, rightAnkle)
      : 0;

  const inwardCollapse = frontViewReliable && kneeWidth < Math.min(ankleWidth, hipWidth) * 0.72;
  const kneeValgus = frontViewReliable && (inwardCollapse || leftDeviation > 0.22 || rightDeviation > 0.22);
  const primaryLegLength = primaryAnkle ? distance(primaryHip, primaryAnkle) : null;
  const kneeForwardDelta = primaryAnkle ? Math.abs(primaryKnee.x - primaryAnkle.x) : null;
  const kneesTooForward =
    Boolean(sideViewReliable && primaryLegLength && kneeForwardDelta && kneeForwardDelta / primaryLegLength > 0.5 && averageKnee && averageKnee < 118);
  const ankleMidY = leftAnkle && rightAnkle ? (leftAnkle.y + rightAnkle.y) / 2 : leftAnkle?.y ?? rightAnkle?.y ?? null;
  const heelLiftThreshold = primaryLegLength ? clamp(primaryLegLength * 0.12, 36, 86) : 64;
  const heelLift =
    Boolean(
      sideViewReliable &&
      standingAnkleBaseline &&
        ankleMidY &&
        averageKnee &&
        averageKnee < 105 &&
        standingAnkleBaseline - ankleMidY > heelLiftThreshold,
    );
  const symmetrySpread = frontViewReliable && leftKnee && rightKnee && leftHip && rightHip
    ? Math.abs(leftKnee.y - rightKnee.y) + Math.abs(leftHip.y - rightHip.y)
    : 0;
  const symmetryScore = frontViewReliable
    ? clamp(100 - symmetrySpread * 0.7 - Math.abs(leftDeviation - rightDeviation) * 95, 0, 100)
    : 100;
  const stabilityScore = clamp(100 - (kneeValgus ? 28 : 0) - (kneesTooForward ? 12 : 0) - (heelLift ? 18 : 0), 0, 100);

  return {
    kneeValgus,
    kneesTooForward,
    heelLift,
    symmetryScore: round(symmetryScore),
    stabilityScore: round(stabilityScore),
    reliability: {
      kneeValgus: frontViewReliable,
      kneesTooForward: sideViewReliable,
      heelLift: sideViewReliable,
    },
  };
};

type ScoreInput = {
  depth: DepthStatus;
  phase: string;
  tracking: TrackingMetrics;
  backLean: number | null;
  averageKnee: number | null;
  averageHip: number | null;
};

const scoreForm = ({ depth, phase, tracking, backLean, averageKnee, averageHip }: ScoreInput) => {
  let score = 100;
  const isWorkingRep = phase === "descending" || phase === "bottom" || phase === "ascending";

  if (isWorkingRep && depth === "above_parallel" && averageKnee !== null && averageKnee < 148) {
    score -= 30;
  } else if (isWorkingRep && depth === "parallel") {
    score -= 4;
  }

  if (tracking.reliability.kneeValgus && tracking.kneeValgus) {
    score -= 26;
  }

  if (tracking.reliability.kneesTooForward && tracking.kneesTooForward) {
    score -= 14;
  }

  if (tracking.reliability.heelLift && tracking.heelLift) {
    score -= 10;
  }

  if (backLean !== null && backLean > 38) {
    score -= 28;
  } else if (backLean !== null && backLean > 28) {
    score -= 16;
  }

  if (averageHip !== null && averageHip < 44 && isWorkingRep) {
    score -= 12;
  }

  score -= tracking.reliability.kneeValgus ? (100 - tracking.symmetryScore) * 0.2 : 0;
  score -= (100 - tracking.stabilityScore) * 0.18;

  return clamp(score, 0, 100);
};

type FeedbackInput = {
  depth: DepthStatus;
  phase: string;
  tracking: TrackingMetrics;
  backLean: number | null;
  currentScore: number;
  stableIds: StableSet;
};

const FEEDBACK_LIBRARY: Record<string, FeedbackMessage> = {
  great_depth: { id: "great_depth", label: "Great depth", severity: "positive" },
  neutral_spine: { id: "neutral_spine", label: "Neutral spine maintained", severity: "positive" },
  knee_tracking: { id: "knee_tracking", label: "Good knee tracking", severity: "positive" },
  stable_mechanics: { id: "stable_mechanics", label: "Stable squat mechanics", severity: "positive" },
  valgus: { id: "valgus", label: "Knees collapsing inward", severity: "issue" },
  forward_lean: { id: "forward_lean", label: "Leaning too far forward", severity: "warning" },
  shallow: { id: "shallow", label: "Squat depth too shallow", severity: "warning" },
  back_rounding: { id: "back_rounding", label: "Back rounding detected", severity: "issue" },
  heels: { id: "heels", label: "Heels lifting", severity: "warning" },
  symmetry: { id: "symmetry", label: "Balance left and right sides", severity: "warning" },
};

const buildFeedback = ({
  depth,
  phase,
  tracking,
  backLean,
  currentScore,
  stableIds,
}: FeedbackInput): FeedbackMessage[] => {
  const candidateIds: string[] = [];
  const isWorkingRep = phase === "descending" || phase === "bottom" || phase === "ascending";

  if (tracking.reliability.kneeValgus && tracking.kneeValgus) candidateIds.push("valgus");
  if ((tracking.reliability.kneesTooForward && tracking.kneesTooForward) || (backLean !== null && backLean > 34)) candidateIds.push("forward_lean");
  if (isWorkingRep && depth === "above_parallel") candidateIds.push("shallow");
  if (backLean !== null && backLean > 42) candidateIds.push("back_rounding");
  if (tracking.reliability.heelLift && tracking.heelLift) candidateIds.push("heels");
  if (tracking.reliability.kneeValgus && tracking.symmetryScore < 72) candidateIds.push("symmetry");

  if (depth === "below_parallel") candidateIds.push("great_depth");
  if (backLean !== null && backLean < 23) candidateIds.push("neutral_spine");
  if ((!tracking.reliability.kneeValgus || !tracking.kneeValgus) && (!tracking.reliability.kneesTooForward || !tracking.kneesTooForward)) candidateIds.push("knee_tracking");
  if (currentScore >= 86) candidateIds.push("stable_mechanics");

  const stable = stableIds.update(candidateIds);
  const messages = stable.map((id) => FEEDBACK_LIBRARY[id]).filter(Boolean);
  const issues = messages.filter((message) => message.severity !== "positive");
  const positives = messages.filter((message) => message.severity === "positive");

  return [...issues.slice(0, 3), ...positives.slice(0, 2)];
};
