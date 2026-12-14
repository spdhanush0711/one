"use client";

/**
 * Animated ambient liquid orbs, dual-frequency blueprint pattern, caustic skylight
 * beam, and tactile mineral film-grain texture. Purely decorative and pointer-events-none.
 */
export function LiquidBackdrop() {
  return (
    <div className="liquid-backdrop" aria-hidden="true">
      <div className="liquid-caustic" />
      <div className="liquid-prism" />
      <div className="liquid-orb liquid-orb-1" />
      <div className="liquid-orb liquid-orb-2" />
      <div className="liquid-orb liquid-orb-3" />

      <svg className="liquid-pattern" width="100%" height="100%">
        <defs>
          <pattern
            id="onecliq-geo-minor"
            width="24"
            height="24"
            patternUnits="userSpaceOnUse"
          >
            <path
              d="M 24 0 L 0 0 0 24"
              fill="none"
              stroke="currentColor"
              strokeOpacity="0.45"
              strokeWidth="0.5"
            />
          </pattern>
          <pattern
            id="onecliq-geo-grid"
            width="96"
            height="96"
            patternUnits="userSpaceOnUse"
          >
            <rect width="96" height="96" fill="url(#onecliq-geo-minor)" />
            <path
              d="M 96 0 L 0 0 0 96"
              fill="none"
              stroke="currentColor"
              strokeOpacity="0.95"
              strokeWidth="0.8"
            />
            <circle cx="0" cy="0" r="1.6" fill="currentColor" fillOpacity="0.85" />
            <path
              d="M -3 0 L 3 0 M 0 -3 L 0 3"
              stroke="currentColor"
              strokeOpacity="0.65"
              strokeWidth="0.6"
            />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#onecliq-geo-grid)" />
      </svg>

      <svg className="liquid-grain" width="100%" height="100%">
        <filter id="onecliq-noise">
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.85"
            numOctaves="4"
            stitchTiles="stitch"
          />
        </filter>
        <rect width="100%" height="100%" filter="url(#onecliq-noise)" />
      </svg>
    </div>
  );
}
