import React from 'react';
import {
  TrackAsphaltRibbon,
  TrackStartFinish,
  TrackTurnLabels,
  TrackTurnBadges,
} from '../../features/tracks/TrackElements';
import { TrackCarMarker } from './TrackCarMarker';
import { ScaleBarOverlay, SchematicModeBadge } from './MapOverlays';

/**
 * Interactive SVG viewport for the track map. Renders either the GPS scene
 * (trajectories, sectors, turns, car markers) or the official schematic scene.
 */
export function TrackMapScene({
  svgRef,
  gRef,
  mapMode,
  colorMode,
  svgData,
  trackDef,
  trackBounds,
  underlayTransform,
  lapSegments,
  sectorBoundaries,
  turnMarkers,
  scaleBarInfo,
  carState,
  refCarState,
  schematicCarState,
  schematicRefCarState,
}) {
  const isSchematic = mapMode === 'schematic' && trackBounds;
  const viewBox = isSchematic ? trackBounds.viewBox : `0 0 ${svgData?.vbWidth || 1000} ${svgData?.vbHeight || 1000}`;
  const bgX = isSchematic ? trackBounds.vbX : 0;
  const bgY = isSchematic ? trackBounds.vbY : 0;
  const bgWidth = isSchematic ? trackBounds.vbWidth : (svgData?.vbWidth || 1000);
  const bgHeight = isSchematic ? trackBounds.vbHeight : (svgData?.vbHeight || 1000);

  return (
    <div className="w-full h-full cursor-grab active:cursor-grabbing absolute top-0 left-0">
      {/* Dynamic Map Scale Bar (Top-Left HUD) in GPS mode */}
      {mapMode === 'gps' && scaleBarInfo && <ScaleBarOverlay info={scaleBarInfo} />}

      {/* Mode Badge in Schematic Mode */}
      {mapMode === 'schematic' && <SchematicModeBadge label={trackDef?.display_name} />}

      <svg
        ref={svgRef}
        width="100%"
        height="100%"
        shapeRendering="geometricPrecision"
        style={{ minHeight: '300px', cursor: 'grab' }}
        viewBox={viewBox}
        preserveAspectRatio="xMidYMid meet"
      >
        <g ref={gRef}>
          {/* Background rect to catch pointer events for panning everywhere */}
          <rect
            x={bgX}
            y={bgY}
            width={bgWidth}
            height={bgHeight}
            fill="transparent"
          />

          {mapMode === 'gps' ? (
            <>
              {/* Official Track Surface Underlay (aligned to GPS via similarity transform) */}
              {underlayTransform && trackDef && (
                <g transform={underlayTransform} opacity="0.35">
                  <TrackAsphaltRibbon
                    trackDef={trackDef}
                    trackWidthVbUnits={trackBounds?.trackWidthVbUnits}
                  />
                </g>
              )}

              {/* Reference Lap Trajectory */}
              <path
                d={svgData?.basePath}
                fill="none"
                stroke="rgba(56, 189, 248, 0.45)"
                strokeWidth="1.5"
                vectorEffect="non-scaling-stroke"
                strokeLinecap="round"
                strokeLinejoin="round"
              />

              {/* Current Lap Trajectory */}
              {colorMode !== 'default' && lapSegments ? (
                <g>
                  {lapSegments.map((seg, i) => (
                    <path
                      key={`seg-${i}`}
                      d={seg.d}
                      stroke={seg.color}
                      strokeWidth="1.5"
                      vectorEffect="non-scaling-stroke"
                      fill="none"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  ))}
                </g>
              ) : (
                <path
                  d={svgData?.lapPath}
                  fill="none"
                  stroke="var(--color-accent-red)"
                  strokeWidth="1.5"
                  vectorEffect="non-scaling-stroke"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}

              {/* Sector Boundaries */}
              {sectorBoundaries.map((boundary, i) => (
                <circle
                  key={`sector-${i}`}
                  cx={boundary.x}
                  cy={boundary.y}
                  r="4"
                  fill="var(--color-brand-bg-deep)"
                  stroke="var(--color-accent-blue)"
                  strokeWidth="1.5"
                  vectorEffect="non-scaling-stroke"
                />
              ))}

              {/* Turn markers in GPS */}
              {turnMarkers.map((turn, i) => (
                <g key={`turn-${i}`} transform={`translate(${turn.x}, ${turn.y})`}>
                  <circle
                    r="6"
                    fill="rgba(15, 23, 42, 0.85)"
                    stroke="var(--color-slate-400)"
                    strokeWidth="0.8"
                    vectorEffect="non-scaling-stroke"
                  />
                  <text
                    y="2"
                    textAnchor="middle"
                    fontSize="5.5"
                    fontWeight="bold"
                    fill="#f8fafc"
                    className="font-mono select-none pointer-events-none"
                  >
                    {turn.label || turn.turn_number}
                  </text>
                </g>
              ))}

              {/* Ghost Reference Car */}
              <TrackCarMarker state={refCarState} bodyFill="var(--color-slate-500)" opacity={0.5} />
              {/* Primary Car */}
              <TrackCarMarker state={carState} bodyFill="var(--color-accent-red)" opacity={1.0} />
            </>
          ) : (
            <>
              {/* Official Real 2D Asphalt Ribbon */}
              <TrackAsphaltRibbon
                trackDef={trackDef}
                trackWidthVbUnits={trackBounds?.trackWidthVbUnits}
              />

              {/* Official Start/Finish Line & Arrow */}
              <TrackStartFinish startFinish={trackDef?.start_finish} />

              {/* Official Turn Name Labels */}
              <TrackTurnLabels turnLabels={trackDef?.turn_labels} />

              {/* Official Turn Badges */}
              <TrackTurnBadges
                turnMarkers={trackDef?.turns}
                badgeRadius={Math.max((trackBounds?.trackWidthVbUnits || 14) * 0.85, 9)}
              />

              {/* Ghost Reference Car on Official Track */}
              <TrackCarMarker state={schematicRefCarState} bodyFill="var(--color-slate-500)" opacity={0.5} />

              {/* Primary Car on Official Track */}
              <TrackCarMarker state={schematicCarState} bodyFill="var(--color-accent-red)" opacity={1.0} />
            </>
          )}
        </g>
      </svg>
    </div>
  );
}
