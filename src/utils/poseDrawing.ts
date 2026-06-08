import type { SquatAnalysis } from "../types/analysis";
import type { LandmarkName, PoseKeypoint, Vector2 } from "../types/pose";

const CONNECTIONS: Array<[LandmarkName, LandmarkName]> = [
  ["left_shoulder", "right_shoulder"],
  ["left_shoulder", "left_elbow"],
  ["right_shoulder", "right_elbow"],
  ["left_shoulder", "left_hip"],
  ["right_shoulder", "right_hip"],
  ["left_hip", "right_hip"],
  ["left_hip", "left_knee"],
  ["right_hip", "right_knee"],
  ["left_knee", "left_ankle"],
  ["right_knee", "right_ankle"],
  ["nose", "left_shoulder"],
  ["nose", "right_shoulder"],
];

const IMPORTANT_JOINTS = new Set<LandmarkName>([
  "left_shoulder",
  "right_shoulder",
  "left_hip",
  "right_hip",
  "left_knee",
  "right_knee",
  "left_ankle",
  "right_ankle",
]);

type DrawInput = {
  canvas: HTMLCanvasElement;
  keypoints: PoseKeypoint[];
  videoWidth: number;
  videoHeight: number;
  analysis: SquatAnalysis | null;
};

export const drawPoseOverlay = ({ canvas, keypoints, videoWidth, videoHeight, analysis }: DrawInput) => {
  const ctx = canvas.getContext("2d");

  if (!ctx || !videoWidth || !videoHeight) {
    return;
  }

  const rect = canvas.getBoundingClientRect();
  const pixelRatio = window.devicePixelRatio || 1;
  const width = Math.round(rect.width * pixelRatio);
  const height = Math.round(rect.height * pixelRatio);

  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }

  ctx.clearRect(0, 0, width, height);
  ctx.save();
  ctx.scale(pixelRatio, pixelRatio);

  const drawWidth = rect.width;
  const drawHeight = rect.height;
  const scale = Math.min(drawWidth / videoWidth, drawHeight / videoHeight);
  const offsetX = (drawWidth - videoWidth * scale) / 2;
  const offsetY = (drawHeight - videoHeight * scale) / 2;
  const mapPoint = (point: Vector2): Vector2 => ({
    x: offsetX + (videoWidth - point.x) * scale,
    y: offsetY + point.y * scale,
  });

  const keypointMap = new Map(keypoints.map((point) => [point.name, point]));

  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.shadowBlur = 16;
  ctx.shadowColor = "rgba(45, 212, 191, 0.32)";

  CONNECTIONS.forEach(([from, to]) => {
    const a = keypointMap.get(from);
    const b = keypointMap.get(to);

    if (!a || !b || a.score < 0.3 || b.score < 0.3) {
      return;
    }

    const start = mapPoint(a);
    const end = mapPoint(b);
    ctx.strokeStyle = lineColor(from, to, analysis);
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(start.x, start.y);
    ctx.lineTo(end.x, end.y);
    ctx.stroke();
  });

  keypoints.forEach((keypoint) => {
    if (keypoint.score < 0.3 || !IMPORTANT_JOINTS.has(keypoint.name)) {
      return;
    }

    const point = mapPoint(keypoint);
    ctx.shadowBlur = 10;
    ctx.fillStyle = jointColor(keypoint.name, analysis);
    ctx.beginPath();
    ctx.arc(point.x, point.y, keypoint.name.includes("knee") ? 7 : 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = "rgba(255,255,255,0.74)";
    ctx.stroke();
  });

  if (analysis) {
    drawAngleLabels(ctx, keypointMap, mapPoint, analysis);
  }

  ctx.restore();
};

const lineColor = (from: LandmarkName, to: LandmarkName, analysis: SquatAnalysis | null) => {
  if (!analysis) return "rgba(45, 212, 191, 0.88)";
  const isLeg = from.includes("knee") || to.includes("knee") || from.includes("ankle") || to.includes("ankle");

  if (isLeg && analysis.tracking.kneeValgus) {
    return "rgba(248, 113, 113, 0.95)";
  }

  if (analysis.currentScore < 72) {
    return "rgba(251, 191, 36, 0.92)";
  }

  return "rgba(45, 212, 191, 0.92)";
};

const jointColor = (name: LandmarkName, analysis: SquatAnalysis | null) => {
  if (analysis?.tracking.kneeValgus && name.includes("knee")) {
    return "#f87171";
  }

  if (analysis?.tracking.heelLift && name.includes("ankle")) {
    return "#fbbf24";
  }

  return "#2dd4bf";
};

const drawAngleLabels = (
  ctx: CanvasRenderingContext2D,
  keypoints: Map<LandmarkName, PoseKeypoint>,
  mapPoint: (_point: Vector2) => Vector2,
  analysis: SquatAnalysis,
) => {
  const labels: Array<{ anchor: LandmarkName; value: number | null; suffix: string }> = [
    { anchor: "left_knee", value: analysis.angles.leftKnee, suffix: "K" },
    { anchor: "right_knee", value: analysis.angles.rightKnee, suffix: "K" },
    { anchor: "left_hip", value: analysis.angles.leftHip, suffix: "H" },
    { anchor: "right_hip", value: analysis.angles.rightHip, suffix: "H" },
  ];

  labels.forEach(({ anchor, value, suffix }) => {
    const point = keypoints.get(anchor);

    if (!point || value === null || point.score < 0.3) {
      return;
    }

    const screen = mapPoint(point);
    drawBadge(ctx, `${suffix} ${value}deg`, screen.x + 10, screen.y - 12);
  });

  const leftShoulder = keypoints.get("left_shoulder");
  const rightShoulder = keypoints.get("right_shoulder");

  if (analysis.angles.backLean !== null && leftShoulder && rightShoulder) {
    const shoulder = mapPoint({
      x: (leftShoulder.x + rightShoulder.x) / 2,
      y: (leftShoulder.y + rightShoulder.y) / 2,
    });
    drawBadge(ctx, `Back ${analysis.angles.backLean}deg`, shoulder.x + 12, shoulder.y - 18);
  }
};

const drawBadge = (ctx: CanvasRenderingContext2D, label: string, x: number, y: number) => {
  ctx.font = "600 12px Inter, system-ui, sans-serif";
  const paddingX = 8;
  const width = ctx.measureText(label).width + paddingX * 2;
  const height = 22;
  ctx.shadowBlur = 0;
  ctx.fillStyle = "rgba(17, 17, 17, 0.82)";
  roundedRect(ctx, x, y - height, width, height, 6);
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.14)";
  ctx.stroke();
  ctx.fillStyle = "#f7f7f4";
  ctx.fillText(label, x + paddingX, y - 7);
};

const roundedRect = (
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
) => {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + width, y, x + width, y + height, radius);
  ctx.arcTo(x + width, y + height, x, y + height, radius);
  ctx.arcTo(x, y + height, x, y, radius);
  ctx.arcTo(x, y, x + width, y, radius);
  ctx.closePath();
};
