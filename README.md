# Squatworks

Squatworks is a client-side squat mechanics analyzer built with React, TypeScript, Vite, Tailwind CSS, TensorFlow.js MoveNet, Canvas overlays, and Recharts. It uses the user's webcam locally in the browser to detect pose landmarks, calculate squat angles, count reps, score form quality, and surface live coaching feedback.

## Features

- Local browser webcam access with device switching and cleanup
- TensorFlow.js MoveNet pose detection with WebGL acceleration
- Smooth recording flow: open camera, press Start, complete reps, press Finish
- Canvas skeleton overlay with joint markers while recording
- Squat biomechanics engine for knee angle, hip angle, torso lean, depth, knee tracking, heel stability, and symmetry
- Rep counting across standing, descent, bottom, ascent, and lockout phases
- Post-set form score, set average metrics, feedback summary, FPS, and angle history chart
- Responsive dark fitness-tech UI ready for Vercel deployment

## Getting Started

```bash
npm install
npm run dev
```

Open the local Vite URL in a browser and allow camera access when prompted.

## Build

```bash
npm run build
```

The app is fully client-side and can be deployed to Vercel without backend infrastructure.

## Security

- Public requests are protected in `middleware.ts` with sliding-window IP and session/user rate limits. If authentication is added, replace the documented user header lookup with a verified auth claim.
- Runtime inputs from camera devices, pose landmarks, and recorded session frames are schema-validated with strict field checks, finite number bounds, length limits, and unexpected-field rejection before analysis/reporting.
- Vite preview and Vercel middleware add security headers including frame denial, MIME sniffing protection, referrer policy, permissions policy, and CSP for production routing.
- Do not put secrets in `VITE_*` variables. Vite exposes those to browser bundles, and `src/security/clientEnv.ts` fails fast on sensitive public env names.
- Store real API keys only in encrypted hosting/CI environment variables, rotate any key that was committed or exposed client-side, and keep `.env` files untracked.

## Usage Notes

- Keep the full body visible in the camera frame.
- A 45° angle gives the best squat depth and torso-lean readings.
- Use good lighting and avoid loose clothing that hides knees, hips, and ankles.
- Press Start before the set and Finish after the last rep to generate the review.
