import { useCallback, useEffect, useRef, useState } from 'react';
import { Garden } from './garden';
import {
  classify,
  createHandLandmarker,
  palmCenter,
  pickHand,
  tipToCanvas,
  type Gesture,
} from './handTracking';

type Mode = 'idle' | 'loading' | 'camera' | 'pointer';

export default function App() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const gardenRef = useRef(new Garden());
  const modeRef = useRef<Mode>('idle');
  const gestureRef = useRef<Gesture>('idle');
  const tipRef = useRef<{ x: number; y: number } | null>(null);
  const pointerDownRef = useRef(false);
  /** Normalized position of the hand we're locked onto (single-hand mode). */
  const lockedRef = useRef<{ x: number; y: number } | null>(null);
  const seenRef = useRef(false);
  const scatterLockRef = useRef(false);
  const rafRef = useRef(0);

  const [mode, setMode] = useState<Mode>('idle');
  const [error, setError] = useState<string | null>(null);
  const [gesture, setGesture] = useState<Gesture>('idle');
  const [leaving, setLeaving] = useState(false);
  const [blooms, setBlooms] = useState(0);
  const [handVisible, setHandVisible] = useState(false);

  const setModeBoth = (m: Mode) => {
    modeRef.current = m;
    setMode(m);
  };

  /* ---------- canvas sizing ---------- */
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(window.innerWidth * dpr);
      canvas.height = Math.floor(window.innerHeight * dpr);
      const ctx = canvas.getContext('2d');
      if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);
    window.addEventListener('orientationchange', resize);
    return () => {
      window.removeEventListener('resize', resize);
      window.removeEventListener('orientationchange', resize);
    };
  }, []);

  /* ---------- main loop ---------- */
  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const garden = gardenRef.current;
    let last = performance.now();
    let lastVideoTime = -1;
    let counterTick = 0;

    const frame = async (now: number) => {
      rafRef.current = requestAnimationFrame(frame);
      const dt = now - last;
      last = now;
      const w = window.innerWidth;
      const h = window.innerHeight;

      if (modeRef.current === 'camera') {
        const video = videoRef.current;
        const lmk = await createHandLandmarker().catch(() => null);
        if (video && lmk && video.readyState >= 2 && video.currentTime !== lastVideoTime) {
          lastVideoTime = video.currentTime;
          try {
            const res = lmk.detectForVideo(video, now);
            // Single-hand mode: exactly one hand ever drives the wand.
            const hand = pickHand(res.landmarks as never, lockedRef.current);
            if (hand) {
              lockedRef.current = { x: hand[8].x, y: hand[8].y };
              seenRef.current = true;
              const g = classify(hand as never);
              gestureRef.current = g;
              const tip = tipToCanvas(hand as never, video.videoWidth, video.videoHeight, w, h);
              const smoothed = tipRef.current
                ? {
                    x: tipRef.current.x + (tip.x - tipRef.current.x) * 0.45,
                    y: tipRef.current.y + (tip.y - tipRef.current.y) * 0.45,
                  }
                : tip;
              tipRef.current = smoothed;

              if (g === 'point') {
                garden.move(smoothed, true, now);
                scatterLockRef.current = false;
              } else {
                garden.lift();
                garden.move(smoothed, false, now);
                if (g === 'open') {
                  if (!scatterLockRef.current) {
                    scatterLockRef.current = true;
                    garden.scatter(
                      palmCenter(hand as never, video.videoWidth, video.videoHeight, w, h),
                    );
                  }
                } else {
                  scatterLockRef.current = false;
                }
              }
            } else {
              gestureRef.current = 'idle';
              tipRef.current = null;
              lockedRef.current = null;
              garden.lift();
            }
          } catch {
            /* frame skipped */
          }
        }
      } else if (modeRef.current === 'pointer') {
        if (tipRef.current) garden.move(tipRef.current, pointerDownRef.current, now);
      }

      garden.update(dt);
      garden.render(ctx, w, h, tipRef.current, gestureRef.current === 'point' || pointerDownRef.current);

      counterTick += dt;
      if (counterTick > 260) {
        counterTick = 0;
        setBlooms(garden.flowerCount);
        setGesture(gestureRef.current);
        setHandVisible(tipRef.current !== null);
        seenRef.current = false;
      }
    };

    rafRef.current = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(rafRef.current);
  }, []);

  /* ---------- pointer fallback ---------- */
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (modeRef.current !== 'pointer') return;
      tipRef.current = { x: e.clientX, y: e.clientY };
    };
    const onDown = (e: PointerEvent) => {
      if (modeRef.current !== 'pointer') return;
      if ((e.target as HTMLElement).closest('button')) return;
      pointerDownRef.current = true;
      tipRef.current = { x: e.clientX, y: e.clientY };
      gardenRef.current.lift();
    };
    const onUp = () => {
      pointerDownRef.current = false;
      gardenRef.current.lift();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        e.preventDefault();
        gardenRef.current.scatter(tipRef.current ?? undefined);
      }
      if (e.key.toLowerCase() === 'c') gardenRef.current.reset();
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  const dismiss = () => {
    setLeaving(true);
    window.setTimeout(() => setLeaving(false), 500);
  };

  const start = useCallback(async () => {
    setError(null);
    setModeBoth('loading');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      const video = videoRef.current!;
      video.srcObject = stream;
      await video.play();
      await createHandLandmarker();
      setModeBoth('camera');
      dismiss();
    } catch (err) {
      const msg =
        err instanceof Error && err.name === 'NotAllowedError'
          ? 'Camera access was blocked. Allow it in your browser settings, or wave a mouse instead.'
          : 'Could not reach a camera on this device. You can still plant a garden with your pointer.';
      setError(msg);
      setModeBoth('idle');
    }
  }, []);

  const startPointer = () => {
    setModeBoth('pointer');
    dismiss();
  };

  const overlayVisible = mode === 'idle' || mode === 'loading' || leaving;

  return (
    <main className="stage">
      <video ref={videoRef} playsInline muted autoPlay aria-hidden="true" />
      <canvas ref={canvasRef} aria-label="Your flower garden" role="img" />
      <div className="vignette" aria-hidden="true" />

      {!overlayVisible && (
        <>
          <div className="topbar">
            <Mark size={14} />
            <span>Flower Wand</span>
          </div>

          <div className="tools">
            <button
              type="button"
              className="tool"
              onClick={() => gardenRef.current.scatter()}
            >
              Scatter
            </button>
            <button type="button" className="tool" onClick={() => gardenRef.current.reset()}>
              Clear
            </button>
          </div>

          <p className="hud">
            <span
              className={`dot${!handVisible && mode === 'camera' ? ' idle' : ''}${
                gesture === 'point' ? ' drawing' : ''
              }`}
            />
            {mode === 'camera' ? (
              handVisible ? (
                <>
                  <span>Point one finger to draw</span>
                  <span className="sep">·</span>
                  <span>Open that hand to scatter</span>
                </>
              ) : (
                <span>Hold up one hand to the camera</span>
              )
            ) : (
              <>
                <span>Drag to draw</span>
                <span className="sep">·</span>
                <span>
                  <span className="key">Space</span> to scatter
                </span>
                <span className="sep">·</span>
                <span>
                  <span className="key">C</span> to clear
                </span>
              </>
            )}
            <span className="sep">·</span>
            <span className="key">{blooms} blooms</span>
          </p>
        </>
      )}

      {overlayVisible && (
        <section className={`start${leaving ? ' leaving' : ''}`}>
          <span className="mark">
            <Mark size={44} />
          </span>
          <h1>Flower Wand</h1>
          <p>Draw with your finger, grow a garden, open your hand to scatter it.</p>
          <p className="one-hand">
            <span aria-hidden="true">✋</span> One hand is all you need
          </p>
          <button type="button" onClick={start} disabled={mode === 'loading'}>
            {mode === 'loading' ? 'Waking the garden…' : 'Start camera'}
          </button>
          <button type="button" className="ghost" onClick={startPointer}>
            or plant with your mouse
          </button>
          {error && <p className="error">{error}</p>}
          <ul className="hint-list">
            <li>
              <span aria-hidden="true">☝️</span> one finger to draw
            </li>
            <li>
              <span aria-hidden="true">🖐️</span> same hand, open, to scatter
            </li>
            <li>
              <span aria-hidden="true">🌸</span> nothing leaves your device
            </li>
          </ul>
        </section>
      )}
    </main>
  );
}

function Mark({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <g stroke="currentColor" strokeWidth="1.2" strokeLinecap="round">
        <path d="M12 13.6V22" opacity="0.7" />
        <path d="M12 18.4c-2.2 0-3.6-1.2-4-3 2.2-.3 3.6.8 4 3Z" opacity="0.55" />
      </g>
      <g fill="currentColor">
        {[0, 1, 2, 3, 4].map((i) => {
          const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
          return (
            <ellipse
              key={i}
              cx={12 + Math.cos(a) * 3.6}
              cy={8.5 + Math.sin(a) * 3.6}
              rx="2.5"
              ry="1.5"
              transform={`rotate(${(a * 180) / Math.PI} ${12 + Math.cos(a) * 3.6} ${
                8.5 + Math.sin(a) * 3.6
              })`}
              opacity="0.85"
            />
          );
        })}
      </g>
      <circle cx="12" cy="8.5" r="1.7" fill="#f2c94c" />
    </svg>
  );
}
