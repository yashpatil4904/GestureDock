import { useId } from "react";

const IDLE = "#06b6d4";
const LOCKED = "#f43f5e";

const BRACKETS = [
  { d: "M7 13 V9 Q7 7 9 7 H13", dx: 1, dy: 1 },
  { d: "M27 7 H31 Q33 7 33 9 V13", dx: -1, dy: 1 },
  { d: "M33 27 V31 Q33 33 31 33 H27", dx: -1, dy: -1 },
  { d: "M13 33 H9 Q7 33 7 31 V27", dx: 1, dy: -1 },
];

export function CyberScannerCursor({
  x,
  y,
  isHovering,
  isStatic,
}: {
  x: number;
  y: number;
  isHovering?: boolean;
  isStatic?: boolean;
}) {
  const reducedMotion =
    typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const frozen = Boolean(isStatic || reducedMotion);
  const locked = Boolean(isHovering) && !frozen;
  const uid = useId().replace(/[^a-zA-Z0-9-]/g, "");
  const color = locked ? LOCKED : IDLE;

  return (
    <div
      className={`cyber-scanner ${locked ? "locked" : ""} ${frozen ? "frozen" : ""}`}
      style={{ transform: `translate3d(${x}px, ${y}px, 0) translate(-50%, -50%)` }}
    >
      <svg
        width="40"
        height="40"
        viewBox="0 0 40 40"
        aria-hidden="true"
        fill="none"
        style={{
          overflow: "visible",
          filter: `drop-shadow(0 0 0.6px rgba(8,51,68,0.9)) drop-shadow(0 0 5px ${
            locked ? "rgba(244,63,94,0.55)" : "rgba(34,211,238,0.55)"
          })`,
        }}
      >
        <defs>
          <clipPath id={`${uid}-window`}>
            <rect x="8" y="8" width="24" height="24" rx="2" />
          </clipPath>
          <linearGradient id={`${uid}-beam`} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#67e8f9" stopOpacity="0" />
            <stop offset="50%" stopColor="#a5f3fc" />
            <stop offset="100%" stopColor="#67e8f9" stopOpacity="0" />
          </linearGradient>
          <linearGradient id={`${uid}-wake`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#22d3ee" stopOpacity="0" />
            <stop offset="100%" stopColor="#22d3ee" stopOpacity="0.4" />
          </linearGradient>
        </defs>

        <rect x="8" y="8" width="24" height="24" rx="2" fill="#22d3ee" fillOpacity="0.1" />

        <g clipPath={`url(#${uid}-window)`}>
          <g className="cyber-scanner-beam">
            <rect x="8" y="14" width="24" height="6" fill={`url(#${uid}-wake)`} />
            <rect x="8" y="19.4" width="24" height="1.2" fill={`url(#${uid}-beam)`} />
          </g>
        </g>

        <circle
          className="cyber-scanner-ring"
          cx="20"
          cy="20"
          r="8"
          stroke={color}
          strokeWidth="1.4"
          strokeDasharray="4.2 2.8"
          strokeLinecap="round"
        />
        <circle cx="20" cy="20" r="4.6" stroke={color} strokeWidth="0.6" opacity="0.6" />

        <path
          d="M20 9.6 V11.6 M20 28.4 V30.4 M9.6 20 H11.6 M28.4 20 H30.4"
          stroke={color}
          strokeWidth="1.2"
          strokeLinecap="round"
        />

        {BRACKETS.map((bracket) => (
          <path
            key={bracket.d}
            className="cyber-scanner-bracket"
            d={bracket.d}
            stroke={color}
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            style={{ ["--dx" as string]: String(bracket.dx), ["--dy" as string]: String(bracket.dy) }}
          />
        ))}

        <circle
          className="cyber-scanner-core"
          cx="20"
          cy="20"
          r="1.7"
          fill={locked ? "#fda4af" : "#cffafe"}
          stroke={color}
          strokeWidth="0.8"
        />
      </svg>
    </div>
  );
}
