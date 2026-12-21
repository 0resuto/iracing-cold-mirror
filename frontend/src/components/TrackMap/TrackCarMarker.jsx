import React from 'react';

/**
 * Car marker rendered inside the map scene. Draws the car body, the front
 * construction axis and (when moving) a speed arrow pointing along travel.
 */
export function TrackCarMarker({ state, bodyFill, opacity = 0.5 }) {
  if (!state.isValid) return null;
  return (
    <g transform={`translate(${state.x}, ${state.y})`}>
      <g className="car-scale" style={{ transform: 'scale(var(--car-scale, 1))', opacity }}>
        {state.speed > 5 && (
          <g transform={`rotate(${state.travelAngle})`}>
            <line x1="0" y1="0" x2="32" y2="0" stroke={bodyFill} strokeWidth="1.5" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
            <polygon points="32,-3 38,0 32,3" fill={bodyFill} />
          </g>
        )}
        <g transform={`rotate(${state.headingAngle})`}>
          {/* Construction axis: white semi-transparent centerline in front of the car */}
          <line x1="0" y1="0" x2="32" y2="0" stroke="rgba(255,255,255,0.35)" strokeWidth="1.25" vectorEffect="non-scaling-stroke" />
          <path
            d="M -10 -4 L 4 -4 L 10 -1.5 L 10 1.5 L 4 4 L -10 4 Z"
            fill={bodyFill}
            stroke="white"
            strokeWidth="0.4"
          />
          <path d="M -1 -3 L 3 -2.5 L 3 2.5 L -1 3 Z" fill={bodyFill === 'var(--color-accent-red)' ? 'rgba(255,255,255,0.75)' : 'rgba(255,255,255,0.6)'} />
        </g>
      </g>
    </g>
  );
}
