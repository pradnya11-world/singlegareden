import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';

const WASM_BASE =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm';
const MODEL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

let landmarker: HandLandmarker | null = null;

export async function createHandLandmarker() {
  if (landmarker) return landmarker;
  const fileset = await FilesetResolver.forVisionTasks(WASM_BASE);
  landmarker = await HandLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: MODEL, delegate: 'GPU' },
    runningMode: 'VIDEO',
    // Detect a couple so we can deliberately lock onto ONE dominant hand
    // instead of letting a passing second hand hijack the wand.
    numHands: 2,
    minHandDetectionConfidence: 0.5,
    minHandPresenceConfidence: 0.5,
    minTrackingConfidence: 0.5,
  });
  return landmarker;
}

export type Gesture = 'point' | 'open' | 'idle';

type LM = { x: number; y: number; z: number };

const dist = (a: LM, b: LM) => Math.hypot(a.x - b.x, a.y - b.y);

/** Rough apparent size of a hand — bigger means closer to the lens. */
function handSpan(lm: LM[]) {
  return Math.max(dist(lm[0], lm[9]), dist(lm[0], lm[17]), dist(lm[5], lm[17]));
}

/**
 * Single-hand mode: choose exactly one hand to drive the wand.
 * Sticks to whichever hand is nearest the previous wand position, and
 * otherwise prefers the hand closest to the camera.
 */
export function pickHand(
  hands: LM[][] | undefined,
  previous: { x: number; y: number } | null,
): LM[] | null {
  if (!hands || hands.length === 0) return null;
  if (hands.length === 1) return hands[0];

  let best = hands[0];
  let bestScore = -Infinity;
  for (const hand of hands) {
    const tip = hand[8];
    // `previous` is in the same normalized landmark space (0..1).
    const stickiness = previous
      ? 1 - Math.min(1, Math.hypot(tip.x - previous.x, tip.y - previous.y))
      : 0;
    const score = handSpan(hand) * 2 + stickiness * 1.6;
    if (score > bestScore) {
      bestScore = score;
      best = hand;
    }
  }
  return best;
}

/** Classify a 21-point hand landmark set into our two useful gestures. */
export function classify(lm: LM[]): Gesture {
  const wrist = lm[0];
  const scale = Math.max(dist(wrist, lm[9]), 1e-4);
  const extended = (tip: number, pip: number) =>
    dist(lm[tip], wrist) / scale > dist(lm[pip], wrist) / scale + 0.18;

  const index = extended(8, 6);
  const middle = extended(12, 10);
  const ring = extended(16, 14);
  const pinky = extended(20, 18);
  const count = [index, middle, ring, pinky].filter(Boolean).length;

  if (count >= 4) return 'open';
  if (index && count <= 2) return 'point';
  return 'idle';
}

/** Index fingertip in mirrored, cover-fitted canvas space. */
export function tipToCanvas(
  lm: LM[],
  videoW: number,
  videoH: number,
  canvasW: number,
  canvasH: number,
) {
  const scale = Math.max(canvasW / videoW, canvasH / videoH);
  const dw = videoW * scale;
  const dh = videoH * scale;
  const ox = (canvasW - dw) / 2;
  const oy = (canvasH - dh) / 2;
  const p = lm[8];
  return {
    x: ox + (1 - p.x) * dw, // mirrored preview
    y: oy + p.y * dh,
  };
}

export function palmCenter(
  lm: LM[],
  videoW: number,
  videoH: number,
  canvasW: number,
  canvasH: number,
) {
  const scale = Math.max(canvasW / videoW, canvasH / videoH);
  const dw = videoW * scale;
  const dh = videoH * scale;
  const ox = (canvasW - dw) / 2;
  const oy = (canvasH - dh) / 2;
  const ids = [0, 5, 9, 13, 17];
  let x = 0;
  let y = 0;
  for (const i of ids) {
    x += lm[i].x;
    y += lm[i].y;
  }
  x /= ids.length;
  y /= ids.length;
  return { x: ox + (1 - x) * dw, y: oy + y * dh };
}
