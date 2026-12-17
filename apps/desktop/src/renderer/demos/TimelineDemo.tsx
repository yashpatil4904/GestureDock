import { useEffect, useMemo, useRef, useState } from "react";

interface TimelineDemoProps {
  /** Normalized scrub rate roughly -1..1 from phone tilt. */
  rate: number;
  fine: number;
}

const DURATION = 30;

export function TimelineDemo({ rate, fine }: TimelineDemoProps) {
  const [time, setTime] = useState(8);
  const [paused, setPaused] = useState(true);
  const timeRef = useRef(time);
  const rateRef = useRef(rate);
  const fineRef = useRef(fine);
  const pausedRef = useRef(paused);

  timeRef.current = time;
  rateRef.current = rate;
  fineRef.current = fine;
  pausedRef.current = paused;

  useEffect(() => {
    let frame = 0;
    let last = performance.now();

    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;

      const scrub = rateRef.current + fineRef.current * 0.35;
      let next = timeRef.current;

      if (Math.abs(scrub) > 0.02) {
        // Phone tilt drives scrub speed (seconds per second).
        next += scrub * 6 * dt;
        if (pausedRef.current) {
          // stay paused visually but still scrub
        }
      } else if (!pausedRef.current) {
        next += dt;
      }

      next = Math.min(DURATION, Math.max(0, next));
      if (next !== timeRef.current) {
        timeRef.current = next;
        setTime(next);
      }
    };

    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);

  const progress = time / DURATION;
  const markers = useMemo(() => [0, 0.25, 0.5, 0.75, 1], []);

  return (
    <div className="timeline-demo">
      <div className="timeline-preview" aria-hidden>
        <div
          className="timeline-scene"
          style={{
            background: `linear-gradient(120deg,
              hsl(${210 + progress * 80} 55% 18%),
              hsl(${160 + progress * 40} 45% 22%))`,
          }}
        >
          <div
            className="timeline-orb"
            style={{
              transform: `translate(${(progress - 0.5) * 60}%, ${Math.sin(progress * Math.PI * 2) * 18}%) scale(${0.9 + progress * 0.25})`,
            }}
          />
          <div className="timeline-timecode">{formatTime(time)} / {formatTime(DURATION)}</div>
        </div>
      </div>

      <div className="timeline-controls">
        <button type="button" className="ghost" onClick={() => setPaused((p) => !p)}>
          {paused ? "Play" : "Pause"}
        </button>
        <div className="timeline-track">
          <div className="timeline-fill" style={{ width: `${progress * 100}%` }} />
          <div className="timeline-playhead" style={{ left: `${progress * 100}%` }} />
          {markers.map((m) => (
            <span key={m} className="timeline-marker" style={{ left: `${m * 100}%` }} />
          ))}
        </div>
        <div className="timeline-readout">
          tilt γ → scrub · |rate| {Math.abs(rate).toFixed(2)}
        </div>
      </div>
    </div>
  );
}

function formatTime(seconds: number): string {
  const s = Math.max(0, seconds);
  const m = Math.floor(s / 60);
  const rem = s - m * 60;
  return `${m}:${rem.toFixed(1).padStart(4, "0")}`;
}
