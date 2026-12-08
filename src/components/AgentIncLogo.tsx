import { useId } from 'react';

interface AgentIncLogoProps {
  size?: number;
  className?: string;
}

/**
 * Custom architectural emblem for AgentInc:
 * An isometric studio skyscraper forming the letter "A" crowned by an orbital
 * antigravity spark — blending physical office craftsmanship with autonomous AI agents.
 */
export function AgentIncLogo({ size = 38, className = '' }: AgentIncLogoProps) {
  const uid = useId().replace(/:/g, '');
  const brassId = `ai-brass-${uid}`;
  const walnutId = `ai-walnut-${uid}`;
  const sparkId = `ai-spark-${uid}`;
  const wingId = `ai-wing-${uid}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`agentinc-logo-svg ${className}`}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={brassId} x1="8" y1="6" x2="56" y2="58" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#f6d899" />
          <stop offset="48%" stopColor="#d4a04b" />
          <stop offset="100%" stopColor="#9c6b26" />
        </linearGradient>
        <linearGradient id={walnutId} x1="12" y1="10" x2="54" y2="56" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#32251d" />
          <stop offset="100%" stopColor="#18120e" />
        </linearGradient>
        <linearGradient id={wingId} x1="16" y1="18" x2="48" y2="52" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#fce4ad" />
          <stop offset="100%" stopColor="#c58b32" />
        </linearGradient>
        <radialGradient id={sparkId} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#fffbeb" />
          <stop offset="55%" stopColor="#38bdf8" />
          <stop offset="100%" stopColor="#0284c7" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* Octagonal brass-rimmed architectural stamp badge */}
      <path
        d="M20 5H44L59 20V44L44 59H20L5 44V20L20 5Z"
        fill={`url(#${walnutId})`}
        stroke={`url(#${brassId})`}
        strokeWidth="2.4"
      />
      {/* Inner hair-line studio drafting border */}
      <path
        d="M21.5 9H42.5L55 21.5V42.5L42.5 55H21.5L9 42.5V21.5L21.5 9Z"
        stroke="#e8c484"
        strokeOpacity="0.24"
        strokeWidth="1"
      />

      {/* Isometric Office Building forming the letter "A" */}
      {/* Left tower facade */}
      <path
        d="M32 16L17 47H24.2L27.4 39.8H32V34.2H29.8L32 28.8V16Z"
        fill={`url(#${wingId})`}
      />
      {/* Right shaded architectural wing */}
      <path
        d="M32 16L47 47H39.8L36.6 39.8H32V34.2H34.2L32 28.8V16Z"
        fill="#a3722f"
      />
      {/* Warm lit studio windows along the tower legs */}
      <rect x="23" y="34" width="2.4" height="2.4" rx="0.4" fill="#18120e" opacity="0.72" />
      <rect x="20.7" y="39.5" width="2.4" height="2.4" rx="0.4" fill="#18120e" opacity="0.72" />
      <rect x="38.6" y="34" width="2.4" height="2.4" rx="0.4" fill="#fef3c7" opacity="0.88" />
      <rect x="40.9" y="39.5" width="2.4" height="2.4" rx="0.4" fill="#fef3c7" opacity="0.88" />

      {/* Levitating Antigravity Orbital Ring around tower apex */}
      <ellipse
        cx="32"
        cy="19"
        rx="14"
        ry="4.2"
        transform="rotate(-14 32 19)"
        stroke="#38bdf8"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeDasharray="36 9"
        opacity="0.92"
      />

      {/* Autonomous Neural Apex Spark floating above the rooftop */}
      <circle cx="32" cy="14" r="5.5" fill={`url(#${sparkId})`} opacity="0.7" />
      <path
        d="M32 9.2L33.4 12.6L36.8 14L33.4 15.4L32 18.8L30.6 15.4L27.2 14L30.6 12.6L32 9.2Z"
        fill="#fffbeb"
      />
    </svg>
  );
}
