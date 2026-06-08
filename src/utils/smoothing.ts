import type { PoseKeypoint } from "../types/pose";

export class LandmarkSmoother {
  private previous = new Map<string, PoseKeypoint>();

  constructor(private readonly alpha = 0.62) {}

  reset() {
    this.previous.clear();
  }

  smooth(keypoints: PoseKeypoint[]) {
    return keypoints.map((keypoint) => {
      const last = this.previous.get(keypoint.name);

      if (!last || keypoint.score < 0.15) {
        this.previous.set(keypoint.name, keypoint);
        return keypoint;
      }

      const smoothed: PoseKeypoint = {
        ...keypoint,
        x: last.x + (keypoint.x - last.x) * this.alpha,
        y: last.y + (keypoint.y - last.y) * this.alpha,
        score: Math.max(keypoint.score, last.score * 0.86),
      };

      this.previous.set(keypoint.name, smoothed);
      return smoothed;
    });
  }
}

export class ValueSmoother {
  private value: number | null = null;

  constructor(private readonly alpha = 0.35) {}

  reset() {
    this.value = null;
  }

  next(value: number) {
    if (this.value === null) {
      this.value = value;
      return value;
    }

    this.value = this.value + (value - this.value) * this.alpha;
    return this.value;
  }
}

export class StableSet {
  private counters = new Map<string, number>();

  update(ids: string[], activationFrames = 3, decayFrames = 2) {
    const incoming = new Set(ids);
    const allIds = new Set([...this.counters.keys(), ...incoming]);
    const active: string[] = [];

    allIds.forEach((id) => {
      const previous = this.counters.get(id) ?? 0;
      const next = incoming.has(id)
        ? Math.min(activationFrames + decayFrames, previous + 1)
        : Math.max(0, previous - 1);

      if (next > 0) {
        this.counters.set(id, next);
      } else {
        this.counters.delete(id);
      }

      if (next >= activationFrames) {
        active.push(id);
      }
    });

    return active;
  }
}
