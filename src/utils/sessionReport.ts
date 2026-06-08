import type {
  AngleMetrics,
  AngleSample,
  DepthStatus,
  FeedbackMessage,
  RepAttempt,
  RepScoreBreakdown,
  SessionFrame,
  SessionReport,
} from "../types/analysis";
import { averageNumbers, clamp, round } from "./geometry";
import { validateSessionDuration, validateSessionFrames } from "../security/validation";

const DEPTH_STATUSES: DepthStatus[] = ["above_parallel", "parallel", "below_parallel", "unknown"];
const MIN_ATTEMPT_MS = 650;
const MAX_ATTEMPT_MS = 7000;
const MIN_ATTEMPT_FRAMES = 4;
const MIN_KNEE_RANGE = 16;
const MIN_HIP_ANGLE_RANGE = 8;
const MIN_HIP_TRAVEL = 0.055;
const MIN_HIP_KNEE_COMPRESSION = 0.035;
const MIN_ASCENT_FROM_BOTTOM = 12;

export const buildSessionReport = (frames: SessionFrame[], durationSeconds: number): SessionReport => {
  const safeDurationSeconds = validateSessionDuration(durationSeconds);
  const source = removeOutlierFrames(validateSessionFrames(frames).filter(isPlausibleSquatFrame));
  const repAttempts = buildRepAttempts(source);
  const repFrames = repAttempts.flatMap((rep) => rep.frames);
  const issueFrames = repFrames.length ? repFrames : source;
  const repScores = repAttempts.map((rep) => rep.score);
  const averageScore = round(averageNumbers(repScores) ?? 0);
  const bestScore = repScores.length ? Math.max(...repScores) : 0;
  const lowestScore = repScores.length ? Math.min(...repScores) : 0;
  const depthBreakdown = countDepth(repAttempts.length ? repAttempts.map((rep) => rep.bottomDepth) : issueFrames.map((frame) => frame.depth));
  const issueBase = Math.max(1, issueFrames.length);
  const issueRates = {
    kneeValgus: reliableIssueRate(issueFrames, "kneeValgus"),
    kneesTooForward: reliableIssueRate(issueFrames, "kneesTooForward"),
    heelLift: reliableIssueRate(issueFrames, "heelLift"),
    forwardLean: issueRate(issueFrames, (frame) => (frame.angles.backLean ?? 0) > 28, issueBase),
    shallowDepth: repAttempts.length
      ? round((repAttempts.filter((rep) => rep.bottomDepth === "above_parallel").length / Math.max(1, repAttempts.length)) * 100)
      : issueRate(issueFrames, (frame) => frame.depth === "above_parallel" && (frame.angles.averageKnee ?? 180) < 148, issueBase),
  };
  const issueReliability = {
    kneeValgus: reliabilityRate(issueFrames, "kneeValgus"),
    kneesTooForward: reliabilityRate(issueFrames, "kneesTooForward"),
    heelLift: reliabilityRate(issueFrames, "heelLift"),
  };
  const samples = repAttempts.length ? buildRepSamples(repAttempts) : buildFrameSamples(issueFrames);

  return {
    durationSeconds: safeDurationSeconds,
    reps: repAttempts.length,
    averageScore,
    bestScore: round(bestScore),
    lowestScore: round(lowestScore),
    averageAngles: averageAngles(issueFrames),
    depthBreakdown,
    issueRates,
    issueReliability,
    confidence: round(averageNumbers(issueFrames.map((frame) => frame.confidence)) ?? 0),
    feedback: buildReportFeedback({ frames: issueFrames, reps: repAttempts.length, averageScore, issueRates, issueReliability, depthBreakdown, repAttempts }),
    samples,
    repAttempts,
    createdAt: Date.now(),
  };
};

export const buildRepAttempts = (frames: SessionFrame[]): RepAttempt[] => {
  const attempts: RepAttempt[] = [];
  let current: SessionFrame[] = [];
  let startKnee: number | null = null;
  let maxKnee: number | null = null;
  let minKnee: number | null = null;
  let maxHipY: number | null = null;
  let bottomIndex = 0;

  // State machine: collect a squat-like movement, remember the lowest hip/deepest knee, then close once the user rises.
  for (const frame of frames) {
    const knee = frame.angles.averageKnee;

    if (knee === null) {
      continue;
    }

    if (!current.length) {
      if (isLikelyDescentStart(frame)) {
        current = [frame];
        startKnee = knee;
        maxKnee = knee;
        minKnee = knee;
        maxHipY = frame.body.hipY;
        bottomIndex = 0;
      }
      continue;
    }

    current.push(frame);
    maxKnee = Math.max(maxKnee ?? knee, knee);

    if (minKnee === null || knee < minKnee) {
      minKnee = knee;
      bottomIndex = current.length - 1;
    }

    if (frame.body.hipY !== null && (maxHipY === null || frame.body.hipY > maxHipY)) {
      maxHipY = frame.body.hipY;
      bottomIndex = current.length - 1;
    }

    const duration = frame.elapsedMs - current[0].elapsedMs;
    const kneeRange = (maxKnee ?? startKnee ?? knee) - (minKnee ?? knee);
    const ascentFromBottom = knee - (minKnee ?? knee);
    const hipMotion = calculateHipMotion(current);
    const stationaryBody = isStationaryAttempt(current);
    const returnedTowardStanding =
      knee >= 150 ||
      ascentFromBottom >= Math.max(MIN_ASCENT_FROM_BOTTOM, kneeRange * 0.5) ||
      hipMotion.riseFromBottom >= Math.max(0.035, hipMotion.drop * 0.42);
    const hasKneeCycle = kneeRange >= MIN_KNEE_RANGE && ascentFromBottom >= MIN_ASCENT_FROM_BOTTOM;
    const hasHipCycle =
      stationaryBody &&
      hipMotion.drop >= MIN_HIP_TRAVEL &&
      hipMotion.hipKneeCompression >= MIN_HIP_KNEE_COMPRESSION &&
      hipMotion.riseFromBottom >= Math.max(0.03, hipMotion.drop * 0.38);
    const hasCycle =
      hasKneeCycle ||
      (kneeRange >= 12 && stationaryBody && hipMotion.drop >= 0.04 && hipMotion.riseFromBottom >= 0.025) ||
      hasHipCycle;

    if (hasCycle && returnedTowardStanding && duration >= MIN_ATTEMPT_MS) {
      const attempt = createRepAttempt(attempts.length + 1, current, bottomIndex);

      if (attempt) {
        attempts.push(attempt);
      }

      current = [];
      startKnee = null;
      maxKnee = null;
      minKnee = null;
      maxHipY = null;
      bottomIndex = 0;
      continue;
    }

    if (duration > MAX_ATTEMPT_MS || isBodyScaleOutlier(frame, current.slice(0, -1))) {
      current = [];
      startKnee = null;
      maxKnee = null;
      minKnee = null;
      maxHipY = null;
      bottomIndex = 0;
    }
  }

  return attempts;
};

const isLikelyDescentStart = (frame: SessionFrame) => {
  const knee = frame.angles.averageKnee ?? 180;
  const isMovingDown = frame.phase === "descending" || frame.phase === "bottom";
  return frame.confidence >= 35 && frame.body.hipY !== null && frame.body.scale !== null && (isMovingDown || knee < 166 || frame.depth !== "above_parallel");
};

const createRepAttempt = (id: number, frames: SessionFrame[], bottomIndex: number): RepAttempt | null => {
  if (frames.length < MIN_ATTEMPT_FRAMES) {
    return null;
  }

  const cleaned = trimRepEdges(frames);
  const knees = cleaned.map((frame) => frame.angles.averageKnee).filter((value): value is number => value !== null);
  const hipAngleRange = calculateHipAngleRange(cleaned);
  const hipMotion = calculateHipMotion(cleaned);
  const stationaryBody = isStationaryAttempt(cleaned);
  const minKneeAngle = knees.length ? Math.min(...knees) : null;
  const maxKneeAngle = knees.length ? Math.max(...knees) : null;
  const kneeRange = minKneeAngle !== null && maxKneeAngle !== null ? maxKneeAngle - minKneeAngle : 0;
  const kneeBasedAttempt =
    kneeRange >= MIN_KNEE_RANGE &&
    (kneeRange >= 24 || hipAngleRange >= MIN_HIP_ANGLE_RANGE || hipMotion.drop >= 0.03);
  const hipBasedAttempt =
    stationaryBody &&
    hipMotion.drop >= MIN_HIP_TRAVEL &&
    hipMotion.hipKneeCompression >= MIN_HIP_KNEE_COMPRESSION &&
    hipMotion.riseFromBottom >= 0.025;
  const confidence = averageNumbers(cleaned.map((frame) => frame.confidence)) ?? 0;
  const lastFrame = cleaned[cleaned.length - 1];
  const duration = lastFrame.elapsedMs - cleaned[0].elapsedMs;

  if (
    cleaned.length < MIN_ATTEMPT_FRAMES ||
    minKneeAngle === null ||
    maxKneeAngle === null ||
    (!kneeBasedAttempt && !hipBasedAttempt) ||
    confidence < 35 ||
    duration < MIN_ATTEMPT_MS ||
    duration > MAX_ATTEMPT_MS
  ) {
    return null;
  }

  const bottomFrame = cleaned[Math.min(bottomIndex, cleaned.length - 1)] ?? cleaned[0];
  const bottomFrames = getBottomFrames(cleaned, minKneeAngle);
  const bottomDepth = classifyBottomDepth(bottomFrames, minKneeAngle);
  const maxForwardLean = maxNullable(cleaned.map((frame) => frame.angles.backLean));
  const breakdown = scoreRepBreakdown({ frames: cleaned, bottomDepth, minKneeAngle, maxKneeAngle, maxForwardLean, confidence });
  const score = clamp(100 - Object.values(breakdown).reduce((sum, penalty) => sum + penalty, 0), 1, 100);

  return {
    id,
    startMs: cleaned[0].elapsedMs,
    bottomMs: bottomFrame.elapsedMs,
    endMs: lastFrame.elapsedMs,
    frames: cleaned,
    score: round(score),
    breakdown,
    minKneeAngle: round(minKneeAngle),
    bottomDepth,
    maxForwardLean: maxForwardLean === null ? null : round(maxForwardLean),
    confidence: round(confidence),
  };
};

const trimRepEdges = (frames: SessionFrame[]) => {
  const stableBody = frames.filter((frame) => !isBodyScaleOutlier(frame, frames));
  return stableBody.length >= MIN_ATTEMPT_FRAMES ? stableBody : frames;
};

const getBottomFrames = (frames: SessionFrame[], minKneeAngle: number) =>
  frames.filter((frame) => frame.angles.averageKnee !== null && frame.angles.averageKnee <= minKneeAngle + 8);

const classifyBottomDepth = (bottomFrames: SessionFrame[], minKneeAngle: number): DepthStatus => {
  const depths = bottomFrames.map((frame) => frame.depth);

  if (depths.includes("below_parallel") || minKneeAngle <= 112) {
    return "below_parallel";
  }

  if (depths.includes("parallel") || minKneeAngle <= 124) {
    return "parallel";
  }

  return "above_parallel";
};

const calculateHipAngleRange = (frames: SessionFrame[]) => {
  const hips = frames.map((frame) => frame.angles.averageHip).filter((value): value is number => value !== null);

  if (hips.length < 2) {
    return 0;
  }

  return Math.max(...hips) - Math.min(...hips);
};

const calculateHipMotion = (frames: SessionFrame[]) => {
  let highestHip: number | null = null;
  let lowestHip: number | null = null;
  let lowestIndex = 0;
  let largestHipKneeGap: number | null = null;
  let smallestHipKneeGap: number | null = null;

  frames.forEach((frame, index) => {
    if (frame.body.hipY === null) {
      return;
    }

    if (highestHip === null || frame.body.hipY < highestHip) {
      highestHip = frame.body.hipY;
    }

    if (lowestHip === null || frame.body.hipY > lowestHip) {
      lowestHip = frame.body.hipY;
      lowestIndex = index;
    }

    if (frame.body.kneeY !== null) {
      const hipKneeGap = frame.body.kneeY - frame.body.hipY;

      if (largestHipKneeGap === null || hipKneeGap > largestHipKneeGap) {
        largestHipKneeGap = hipKneeGap;
      }

      if (smallestHipKneeGap === null || hipKneeGap < smallestHipKneeGap) {
        smallestHipKneeGap = hipKneeGap;
      }
    }
  });

  const scale = medianFromNullable(frames.map((frame) => frame.body.scale)) ?? 1;
  const finalHip = frames[frames.length - 1]?.body.hipY;
  const drop = highestHip !== null && lowestHip !== null ? (lowestHip - highestHip) / scale : 0;
  const riseFromBottom = lowestHip !== null && finalHip !== null ? (lowestHip - finalHip) / scale : 0;
  const hipKneeCompression =
    largestHipKneeGap !== null && smallestHipKneeGap !== null ? (largestHipKneeGap - smallestHipKneeGap) / scale : 0;

  return {
    drop,
    riseFromBottom,
    hipKneeCompression,
    bottomIndex: lowestIndex,
  };
};

const isStationaryAttempt = (frames: SessionFrame[]) => {
  if (frames.length < MIN_ATTEMPT_FRAMES) {
    return true;
  }

  const scales = frames.map((frame) => frame.body.scale).filter((value): value is number => value !== null);
  const centersX = frames.map((frame) => frame.body.centerX).filter((value): value is number => value !== null);

  if (!scales.length || !centersX.length) {
    return false;
  }

  const scale = median(scales.slice().sort((a, b) => a - b));

  if (!scale) {
    return false;
  }

  const scaleRange = (Math.max(...scales) - Math.min(...scales)) / scale;
  const scaleStartEnd = Math.abs(scales[scales.length - 1] - scales[0]) / scale;
  const centerXRange = (Math.max(...centersX) - Math.min(...centersX)) / scale;

  return scaleRange <= 0.14 && scaleStartEnd <= 0.1 && centerXRange <= 0.32;
};

type RepScoreInput = {
  frames: SessionFrame[];
  bottomDepth: DepthStatus;
  minKneeAngle: number;
  maxKneeAngle: number;
  maxForwardLean: number | null;
  confidence: number;
};

export const scoreRepBreakdown = ({
  frames,
  bottomDepth,
  minKneeAngle,
  maxKneeAngle,
  maxForwardLean,
  confidence,
}: RepScoreInput): RepScoreBreakdown => {
  const valgusFrames = frames.filter((frame) => frame.tracking.reliability.kneeValgus);
  const forwardKneeFrames = frames.filter((frame) => frame.tracking.reliability.kneesTooForward);
  const heelLiftFrames = frames.filter((frame) => frame.tracking.reliability.heelLift);
  const valgusRate = issueFraction(valgusFrames, (frame) => frame.tracking.kneeValgus);
  const forwardKneeRate = issueFraction(forwardKneeFrames, (frame) => frame.tracking.kneesTooForward);
  const heelLiftRate = issueFraction(heelLiftFrames, (frame) => frame.tracking.heelLift);
  const symmetry = averageNumbers(valgusFrames.map((frame) => frame.tracking.symmetryScore)) ?? 100;
  const stability = averageNumbers(frames.map((frame) => frame.tracking.stabilityScore)) ?? 100;
  const range = maxKneeAngle - minKneeAngle;
  const workingConfidence = clamp(confidence, 35, 95);

  const depthPenalty = calculateDepthPenalty(minKneeAngle, bottomDepth);

  const forwardLeanPenalty = maxForwardLean === null ? 2 : maxForwardLean <= 24 ? 0 : clamp((maxForwardLean - 24) * 1.35, 0, 34);
  const kneeTrackingPenalty =
    clamp(valgusRate <= 0.18 ? 0 : (valgusRate - 0.18) * 24, 0, 14) +
    clamp(forwardKneeRate <= 0.28 ? 0 : (forwardKneeRate - 0.28) * 18, 0, 8);
  const heelLiftPenalty = confidence >= 62 && heelLiftFrames.length >= 3 ? clamp((heelLiftRate - 0.12) * 34, 0, 12) : 0;
  const stabilityPenalty =
    clamp((100 - symmetry) * 0.035, 0, 6) +
    clamp((100 - stability) * 0.035, 0, 6) +
    (range < 18 ? 14 : range < 28 ? 5 : 0);
  const confidencePenalty = workingConfidence < 50 ? 14 : workingConfidence < 65 ? 6 : 0;

  return {
    depth: round(depthPenalty),
    forwardLean: round(forwardLeanPenalty),
    kneeTracking: round(kneeTrackingPenalty),
    heelLift: round(heelLiftPenalty),
    stability: round(stabilityPenalty),
    confidence: round(confidencePenalty),
  };
};

const calculateDepthPenalty = (minKneeAngle: number, bottomDepth: DepthStatus) => {
  if (bottomDepth === "below_parallel" || minKneeAngle <= 112) {
    return 0;
  }

  if (bottomDepth === "parallel" || minKneeAngle <= 124) {
    return clamp((minKneeAngle - 112) * 0.5, 2, 8);
  }

  if (minKneeAngle <= 132) {
    return 12 + (minKneeAngle - 124) * 1.4;
  }

  if (minKneeAngle <= 145) {
    return 24 + (minKneeAngle - 132) * 1.9;
  }

  return clamp(52 + (minKneeAngle - 145) * 2.1, 52, 78);
};

const removeOutlierFrames = (frames: SessionFrame[]) => {
  const plausible = trimTrailingLikelyWalkFrames(frames);

  if (plausible.length < 8) {
    return plausible;
  }

  return plausible.filter((frame) =>
    isWithinRobustRange(frame.angles.averageKnee, plausible.map((sample) => sample.angles.averageKnee), 46) &&
    isWithinRobustRange(frame.angles.averageHip, plausible.map((sample) => sample.angles.averageHip), 52) &&
    isWithinRobustRange(frame.angles.backLean, plausible.map((sample) => sample.angles.backLean), 28),
  );
};

const trimTrailingLikelyWalkFrames = (frames: SessionFrame[]) => {
  let trimFrom = frames.length;
  let tailRun = 0;
  const bodyScaleMedian = medianFromNullable(frames.map((frame) => frame.body.scale));

  for (let index = frames.length - 1; index >= 0; index -= 1) {
    const frame = frames[index];
    const hip = frame.angles.averageHip ?? 0;
    const knee = frame.angles.averageKnee ?? 180;
    const scaleChange = bodyScaleMedian && frame.body.scale ? Math.abs(frame.body.scale - bodyScaleMedian) / bodyScaleMedian : 0;
    const looksLikeWalkBackTail =
      frame.confidence < 35 ||
      (hip >= 138 && knee >= 142 && frame.depth === "above_parallel") ||
      scaleChange > 0.22;

    if (looksLikeWalkBackTail) {
      tailRun += 1;

      if (tailRun >= 3) {
        trimFrom = index;
      }

      continue;
    }

    if (tailRun >= 3) {
      break;
    }

    tailRun = 0;
    trimFrom = frames.length;
  }

  return frames.slice(0, trimFrom);
};

const isPlausibleSquatFrame = (frame: SessionFrame) => {
  const knee = frame.angles.averageKnee;
  const hip = frame.angles.averageHip;
  const back = frame.angles.backLean;

  return (
    frame.confidence >= 30 &&
    knee !== null &&
    knee >= 45 &&
    knee <= 174 &&
    (hip === null || (hip >= 22 && hip <= 178)) &&
    (back === null || (back >= 0 && back <= 70))
  );
};

const isBodyScaleOutlier = (frame: SessionFrame, frames: SessionFrame[]) => {
  const scaleMedian = medianFromNullable(frames.map((sample) => sample.body.scale));
  const centerXMedian = medianFromNullable(frames.map((sample) => sample.body.centerX));
  const scaleChange = scaleMedian && frame.body.scale ? Math.abs(frame.body.scale - scaleMedian) / scaleMedian : 0;
  const centerShift =
    scaleMedian && centerXMedian !== null && frame.body.centerX !== null
      ? Math.abs(frame.body.centerX - centerXMedian) / scaleMedian
      : 0;

  return scaleChange > 0.35 || centerShift > 0.65;
};

const isWithinRobustRange = (value: number | null, values: Array<number | null>, minimumWindow: number) => {
  if (value === null) {
    return true;
  }

  const sorted = values.filter((candidate): candidate is number => candidate !== null).sort((a, b) => a - b);

  if (sorted.length < 8) {
    return true;
  }

  const medianValue = median(sorted);
  const deviations = sorted.map((candidate) => Math.abs(candidate - medianValue)).sort((a, b) => a - b);
  const window = Math.max(minimumWindow, median(deviations) * 4.5);

  return Math.abs(value - medianValue) <= window;
};

const medianFromNullable = (values: Array<number | null>) => {
  const sorted = values.filter((value): value is number => value !== null).sort((a, b) => a - b);
  return sorted.length ? median(sorted) : null;
};

const median = (sortedValues: number[]) => {
  const middle = Math.floor(sortedValues.length / 2);

  if (sortedValues.length % 2) {
    return sortedValues[middle];
  }

  return (sortedValues[middle - 1] + sortedValues[middle]) / 2;
};

const countDepth = (depths: DepthStatus[]) =>
  DEPTH_STATUSES.reduce<Record<DepthStatus, number>>(
    (counts, depth) => {
      counts[depth] = depths.filter((candidate) => candidate === depth).length;
      return counts;
    },
    {
      above_parallel: 0,
      parallel: 0,
      below_parallel: 0,
      unknown: 0,
    },
  );

const issueRate = (frames: SessionFrame[], predicate: (frame: SessionFrame) => boolean, base: number) =>
  round((frames.filter(predicate).length / base) * 100);

const reliableIssueRate = (
  frames: SessionFrame[],
  metric: "kneeValgus" | "kneesTooForward" | "heelLift",
) => {
  const reliableFrames = frames.filter((frame) => frame.tracking.reliability[metric]);
  return reliableFrames.length ? issueRate(reliableFrames, (frame) => frame.tracking[metric], reliableFrames.length) : 0;
};

const reliabilityRate = (
  frames: SessionFrame[],
  metric: "kneeValgus" | "kneesTooForward" | "heelLift",
) => (frames.length ? round((frames.filter((frame) => frame.tracking.reliability[metric]).length / frames.length) * 100) : 0);

const issueFraction = (frames: SessionFrame[], predicate: (frame: SessionFrame) => boolean) =>
  frames.length ? frames.filter(predicate).length / frames.length : 0;

const averageAngles = (frames: SessionFrame[]): AngleMetrics => ({
  leftKnee: roundedAverage(frames.map((frame) => frame.angles.leftKnee)),
  rightKnee: roundedAverage(frames.map((frame) => frame.angles.rightKnee)),
  averageKnee: roundedAverage(frames.map((frame) => frame.angles.averageKnee)),
  leftHip: roundedAverage(frames.map((frame) => frame.angles.leftHip)),
  rightHip: roundedAverage(frames.map((frame) => frame.angles.rightHip)),
  averageHip: roundedAverage(frames.map((frame) => frame.angles.averageHip)),
  backLean: roundedAverage(frames.map((frame) => frame.angles.backLean)),
});

const roundedAverage = (values: Array<number | null>) => {
  const average = averageNumbers(values);
  return average === null ? null : round(average);
};

const buildRepSamples = (repAttempts: RepAttempt[]) =>
  repAttempts.flatMap((rep) =>
    rep.frames.map<AngleSample>((frame) => ({
      time: Math.round(frame.elapsedMs / 1000),
      knee: frame.angles.averageKnee,
      hip: frame.angles.averageHip,
      back: frame.angles.backLean,
      score: rep.score,
    })),
  );

const buildFrameSamples = (frames: SessionFrame[]) =>
  frames.map<AngleSample>((frame) => ({
    time: Math.round(frame.elapsedMs / 1000),
    knee: frame.angles.averageKnee,
    hip: frame.angles.averageHip,
    back: frame.angles.backLean,
    score: frame.score,
  }));

const maxNullable = (values: Array<number | null>) => {
  const valid = values.filter((value): value is number => value !== null);
  return valid.length ? Math.max(...valid) : null;
};

type FeedbackInput = {
  frames: SessionFrame[];
  reps: number;
  averageScore: number;
  issueRates: SessionReport["issueRates"];
  issueReliability: SessionReport["issueReliability"];
  depthBreakdown: Record<DepthStatus, number>;
  repAttempts: RepAttempt[];
};

const buildReportFeedback = ({
  frames,
  reps,
  averageScore,
  issueRates,
  issueReliability,
  depthBreakdown,
  repAttempts,
}: FeedbackInput): FeedbackMessage[] => {
  if (!frames.length) {
    return [
      {
        id: "no_capture",
        label: "No usable squat attempts captured",
        severity: "warning",
      },
    ];
  }

  const totalDepthReps = Math.max(1, depthBreakdown.above_parallel + depthBreakdown.parallel + depthBreakdown.below_parallel);
  const atDepthRate = ((depthBreakdown.parallel + depthBreakdown.below_parallel) / totalDepthReps) * 100;
  const worstRep = repAttempts.reduce<RepAttempt | null>((worst, rep) => (!worst || rep.score < worst.score ? rep : worst), null);
  const feedback: FeedbackMessage[] = [];

  if (worstRep) {
    addWorstRepIssues(feedback, worstRep);
  }

  addIssue(feedback, issueRates.kneeValgus, 18, "valgus", "Knees collapsed inward on several reps");
  addIssue(feedback, issueRates.forwardLean, 18, "forward_lean", "Torso leaned too far forward");
  addIssue(feedback, issueRates.shallowDepth, 25, "shallow_depth", "Squat depth was shallow");
  addIssue(feedback, issueRates.heelLift, 28, "heel_lift", "Heels appeared to lift during the set");
  addIssue(feedback, issueRates.kneesTooForward, 24, "knee_forward", "Knees traveled forward excessively");

  if (atDepthRate >= 58) {
    feedback.push({ id: "depth_good", label: "Depth was consistent across the set", severity: "positive" });
  }

  if (issueReliability.kneeValgus >= 25 && issueRates.kneeValgus < 12) {
    feedback.push({ id: "knee_tracking_good", label: "Knee tracking stayed controlled", severity: "positive" });
  }

  if (issueRates.forwardLean < 16) {
    feedback.push({ id: "spine_good", label: "Torso position stayed stable", severity: "positive" });
  }

  if (averageScore >= 85 && reps > 0) {
    feedback.push({ id: "overall_good", label: "Strong overall squat mechanics", severity: "positive" });
  }

  return dedupeFeedback(feedback).slice(0, 6);
};

const addWorstRepIssues = (feedback: FeedbackMessage[], rep: RepAttempt) => {
  const entries = Object.entries(rep.breakdown).sort(([, a], [, b]) => b - a);
  const [component, penalty] = entries[0] ?? ["", 0];

  if (penalty < 10) {
    return;
  }

  const labelByComponent: Record<string, string> = {
    depth: `Rep ${rep.id} lost the most points from depth`,
    forwardLean: `Rep ${rep.id} lost the most points from forward lean`,
    kneeTracking: `Rep ${rep.id} lost the most points from knee tracking`,
    heelLift: `Rep ${rep.id} lost points from heel lift`,
    stability: `Rep ${rep.id} looked unstable`,
    confidence: `Rep ${rep.id} had uncertain tracking`,
  };

  feedback.push({
    id: `worst_${component}`,
    label: labelByComponent[component] ?? `Rep ${rep.id} needs review`,
    severity: penalty >= 20 ? "issue" : "warning",
  });
};

const dedupeFeedback = (feedback: FeedbackMessage[]) => {
  const seen = new Set<string>();
  return feedback.filter((message) => {
    if (seen.has(message.id)) {
      return false;
    }

    seen.add(message.id);
    return true;
  });
};

const addIssue = (
  feedback: FeedbackMessage[],
  rate: number,
  threshold: number,
  id: string,
  label: string,
) => {
  if (clamp(rate, 0, 100) >= threshold) {
    feedback.push({
      id,
      label,
      severity: rate >= threshold * 1.6 ? "issue" : "warning",
    });
  }
};
