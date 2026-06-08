import type * as PoseDetection from "@tensorflow-models/pose-detection";
import { sanitizePoseKeypoint } from "../security/validation";
import type { PoseKeypoint } from "../types/pose";

type PoseDetector = PoseDetection.PoseDetector;

let detectorPromise: Promise<PoseDetector> | null = null;

export const loadPoseDetector = async () => {
  if (!detectorPromise) {
    detectorPromise = (async () => {
      await import("@tensorflow/tfjs-backend-webgl");
      const tf = await import("@tensorflow/tfjs");
      const poseDetection = await import("@tensorflow-models/pose-detection");

      await tf.setBackend("webgl");
      await tf.ready();

      return poseDetection.createDetector(poseDetection.SupportedModels.MoveNet, {
        modelType: poseDetection.movenet.modelType.SINGLEPOSE_LIGHTNING,
        enableSmoothing: false,
      });
    })();
  }

  return detectorPromise;
};

export const estimatePose = async (
  detector: PoseDetector,
  video: HTMLVideoElement,
): Promise<PoseKeypoint[]> => {
  const poses = await detector.estimatePoses(video, {
    flipHorizontal: false,
    maxPoses: 1,
  });
  const pose = poses[0];

  if (!pose?.keypoints) {
    return [];
  }

  return pose.keypoints
    .filter((keypoint) => keypoint.name)
    .map((keypoint) =>
      sanitizePoseKeypoint({
        name: keypoint.name as PoseKeypoint["name"],
        x: keypoint.x,
        y: keypoint.y,
        score: keypoint.score ?? 0,
      }),
    )
    .filter((keypoint): keypoint is PoseKeypoint => keypoint !== null);
};
