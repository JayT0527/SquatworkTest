import type { DepthStatus, SquatPhase } from "../types/analysis";

type RepInput = {
  kneeAngle: number | null;
  depth: DepthStatus;
  timestamp: number;
};

const STANDING_KNEE_ANGLE = 156;
const BOTTOM_KNEE_ANGLE = 112;
const MIN_REP_MS = 850;

export class RepCounterEngine {
  private phase: SquatPhase = "standing";
  private reps = 0;
  private bottomReached = false;
  private repStartAt = 0;
  private lastAngle: number | null = null;
  private lockedUntil = 0;

  reset() {
    this.phase = "standing";
    this.reps = 0;
    this.bottomReached = false;
    this.repStartAt = 0;
    this.lastAngle = null;
    this.lockedUntil = 0;
  }

  update({ kneeAngle, depth, timestamp }: RepInput) {
    if (kneeAngle === null) {
      return { phase: this.phase, reps: this.reps };
    }

    const delta = this.lastAngle === null ? 0 : kneeAngle - this.lastAngle;
    const isStanding = kneeAngle > STANDING_KNEE_ANGLE && depth !== "below_parallel";
    const isBottom = kneeAngle < BOTTOM_KNEE_ANGLE || depth === "below_parallel";

    if (timestamp < this.lockedUntil) {
      this.lastAngle = kneeAngle;
      return { phase: this.phase, reps: this.reps };
    }

    if (this.phase === "standing" || this.phase === "lockout") {
      if (delta < -1.4 && kneeAngle < 150) {
        this.phase = "descending";
        this.repStartAt = timestamp;
        this.bottomReached = false;
      } else {
        this.phase = isStanding ? "standing" : this.phase;
      }
    }

    if (this.phase === "descending" && isBottom) {
      this.phase = "bottom";
      this.bottomReached = true;
    }

    if ((this.phase === "descending" || this.phase === "bottom") && delta > 1.2 && kneeAngle > 105) {
      this.phase = "ascending";
    }

    if (this.phase === "ascending" && isStanding) {
      const repDuration = timestamp - this.repStartAt;

      if (this.bottomReached && repDuration >= MIN_REP_MS) {
        this.reps += 1;
        this.phase = "lockout";
        this.bottomReached = false;
        this.lockedUntil = timestamp + 350;
      } else {
        this.phase = "standing";
      }
    }

    this.lastAngle = kneeAngle;
    return { phase: this.phase, reps: this.reps };
  }
}
