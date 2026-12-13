"use client";

/**
 * Animated ambient liquid orbs, mineral film-grain noise, and subtle geometric
 * SVG pattern layer. Purely decorative and pointer-events-none.
 */
export function LiquidBackdrop() {
  return (
    <div className="liquid-backdrop" aria-hidden="true">
      <div className="liquid-orb liquid-orb-1" />
      <div className="liquid-orb liquid-orb-2" />
      <div className="liquid-orb liquid-orb-3" />

      <svg className="liquid-pattern" width="100%" height="100%">
        <defs>
          <pattern
            id="onecliq-geo-grid"
            width="48"
            height="48"
            patternUnits="userSpaceOnUse"
          >
            <path
              d="M 48 0 L 0 0 0 48"
              fill="none"
              stroke="currentColor"
              strokeWidth="0.7"
            />
            <circle cx="0" cy="0" r="1.4" fill="currentColor" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#onecliq-geo-grid)" />
      </svg>

      <svg className="liquid-grain" width="100%" height="100%">
        <filter id="onecliq-noise">
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.8"
            numOctaves="3"
            stitchTiles="stitch"
          />
        </filter>
        <rect width="100%" height="100%" filter="url(#onecliq-noise)" />
      </svg>
    </div>
  );
}
