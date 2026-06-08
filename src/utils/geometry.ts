import type { KeypointMap, LandmarkName, PoseKeypoint, Vector2 } from "../types/pose";

export const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

export const round = (value: number, precision = 0) => {
  const factor = 10 ** precision;
  return Math.round(value * factor) / factor;
};

export const distance = (a: Vector2, b: Vector2) =>
  Math.hypot(a.x - b.x, a.y - b.y);

export const midpoint = (a: Vector2, b: Vector2): Vector2 => ({
  x: (a.x + b.x) / 2,
  y: (a.y + b.y) / 2,
});

export const calculateAngle = (a: Vector2, b: Vector2, c: Vector2) => {
  const ab = { x: a.x - b.x, y: a.y - b.y };
  const cb = { x: c.x - b.x, y: c.y - b.y };
  const dot = ab.x * cb.x + ab.y * cb.y;
  const mag = Math.hypot(ab.x, ab.y) * Math.hypot(cb.x, cb.y);

  if (!mag) {
    return null;
  }

  return (Math.acos(clamp(dot / mag, -1, 1)) * 180) / Math.PI;
};

export const angleFromVertical = (top: Vector2, bottom: Vector2) => {
  const dx = Math.abs(top.x - bottom.x);
  const dy = Math.abs(top.y - bottom.y);

  if (!dy) {
    return 90;
  }

  return (Math.atan2(dx, dy) * 180) / Math.PI;
};

export const averageNumbers = (values: Array<number | null | undefined>) => {
  const valid = values.filter((value): value is number => Number.isFinite(value));
  return valid.length ? valid.reduce((sum, value) => sum + value, 0) / valid.length : null;
};

export const toKeypointMap = (keypoints: PoseKeypoint[]): KeypointMap =>
  keypoints.reduce<KeypointMap>((map, keypoint) => {
    map[keypoint.name] = keypoint;
    return map;
  }, {});

export const getPoint = (
  map: KeypointMap,
  name: LandmarkName,
  minScore = 0.32,
): PoseKeypoint | null => {
  const point = map[name];
  return point && point.score >= minScore ? point : null;
};

export const perpendicularDistanceToLine = (point: Vector2, a: Vector2, b: Vector2) => {
  const lineLength = distance(a, b);

  if (!lineLength) {
    return 0;
  }

  return (
    Math.abs((b.y - a.y) * point.x - (b.x - a.x) * point.y + b.x * a.y - b.y * a.x) /
    lineLength
  );
};

export const confidenceAverage = (points: Array<PoseKeypoint | null>) => {
  const valid = points.filter((point): point is PoseKeypoint => Boolean(point));
  return valid.length ? valid.reduce((sum, point) => sum + point.score, 0) / valid.length : 0;
};
