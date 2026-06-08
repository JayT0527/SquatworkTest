import { z } from "zod";
import type { SessionFrame } from "../types/analysis";
import type { PoseKeypoint } from "../types/pose";

const LANDMARK_NAMES = [
  "nose",
  "left_eye",
  "right_eye",
  "left_ear",
  "right_ear",
  "left_shoulder",
  "right_shoulder",
  "left_elbow",
  "right_elbow",
  "left_wrist",
  "right_wrist",
  "left_hip",
  "right_hip",
  "left_knee",
  "right_knee",
  "left_ankle",
  "right_ankle",
] as const;

const finiteNumber = z.number().finite();
const nullableAngle = z.union([finiteNumber.min(0).max(360), z.null()]);
const nullablePixelCoordinate = z.union([finiteNumber.min(0).max(100_000), z.null()]);
const score = finiteNumber.min(0).max(100);

// Opaque browser/device/model values still cross a trust boundary, so keep schemas strict and bounded.
export const cameraDeviceIdSchema = z
  .string()
  .trim()
  .min(1)
  .max(256)
  .refine((value) => !hasControlChars(value), "Device id contains unsupported characters");

export const videoDeviceSchema = z
  .object({
    deviceId: cameraDeviceIdSchema,
    groupId: z.string().max(256).optional(),
    kind: z.literal("videoinput"),
    label: z.string().max(256).optional(),
  })
  .strict();

export const poseKeypointSchema = z
  .object({
    name: z.enum(LANDMARK_NAMES),
    x: finiteNumber.min(0).max(100_000),
    y: finiteNumber.min(0).max(100_000),
    score: finiteNumber.min(0).max(1),
  })
  .strict();

const angleMetricsSchema = z
  .object({
    leftKnee: nullableAngle,
    rightKnee: nullableAngle,
    averageKnee: nullableAngle,
    leftHip: nullableAngle,
    rightHip: nullableAngle,
    averageHip: nullableAngle,
    backLean: nullableAngle,
  })
  .strict();

const bodyFrameSchema = z
  .object({
    centerX: nullablePixelCoordinate,
    centerY: nullablePixelCoordinate,
    hipY: nullablePixelCoordinate,
    kneeY: nullablePixelCoordinate,
    scale: nullablePixelCoordinate,
  })
  .strict();

const trackingMetricsSchema = z
  .object({
    kneeValgus: z.boolean(),
    kneesTooForward: z.boolean(),
    heelLift: z.boolean(),
    symmetryScore: score,
    stabilityScore: score,
    reliability: z
      .object({
        kneeValgus: z.boolean(),
        kneesTooForward: z.boolean(),
        heelLift: z.boolean(),
      })
      .strict(),
  })
  .strict();

export const sessionFrameSchema = z
  .object({
    elapsedMs: z.number().int().min(0).max(30 * 60 * 1000),
    angles: angleMetricsSchema,
    depth: z.enum(["above_parallel", "parallel", "below_parallel", "unknown"]),
    phase: z.enum(["standing", "descending", "bottom", "ascending", "lockout"]),
    reps: z.number().int().min(0).max(500),
    score,
    confidence: score,
    tracking: trackingMetricsSchema,
    body: bodyFrameSchema,
  })
  .strict();

export const sessionDurationSchema = z.number().int().min(1).max(30 * 60);

export const sanitizeCameraDeviceId = (deviceId?: string | null) => {
  if (!deviceId) {
    return null;
  }

  const parsed = cameraDeviceIdSchema.safeParse(deviceId);
  return parsed.success ? parsed.data : null;
};

export const isValidVideoDevice = (device: MediaDeviceInfo) =>
  videoDeviceSchema.safeParse({
    deviceId: device.deviceId,
    groupId: device.groupId,
    kind: device.kind,
    label: device.label,
  }).success;

export const sanitizePoseKeypoint = (keypoint: unknown): PoseKeypoint | null => {
  const parsed = poseKeypointSchema.safeParse(keypoint);
  return parsed.success ? parsed.data : null;
};

export const validateSessionFrame = (frame: SessionFrame): SessionFrame | null => {
  const parsed = sessionFrameSchema.safeParse(frame);
  return parsed.success ? parsed.data : null;
};

export const validateSessionFrames = (frames: SessionFrame[]) =>
  frames
    .slice(0, 9_000)
    .map(validateSessionFrame)
    .filter((frame): frame is SessionFrame => frame !== null);

export const validateSessionDuration = (durationSeconds: number) => {
  const parsed = sessionDurationSchema.safeParse(Math.round(durationSeconds));
  return parsed.success ? parsed.data : 1;
};

const hasControlChars = (value: string) => {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);

    if (code < 32 || code === 127) {
      return true;
    }
  }

  return false;
};
