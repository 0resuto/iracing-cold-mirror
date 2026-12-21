export const MIN_CAR_SCREEN_PX = 18;
export const BASE_CAR_PATH_LENGTH = 20;
export const DEFAULT_CONTAINER_WIDTH = 500;
export const SCALE_BAR_TARGET_PX = 75;
export const SCALE_STEPS = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000];

const BASE_THICKNESS = 4;

/**
 * Compute the dynamic map scale bar (e.g. 25 m, 50 m, 100 m, 1 km) for the
 * current zoom level and track projection. Returns { widthPx, label } or null
 * when the scene has no physical scale.
 */
export function computeScaleBarInfo({ svgData, zoomK, containerWidth }) {
  if (!svgData || !svgData.metersPerVbUnit) return null;

  // 1 screen pixel in real-world meters:
  const vbToScreen = (containerWidth || DEFAULT_CONTAINER_WIDTH) / svgData.vbWidth;
  const metersPerScreenPx = (svgData.metersPerVbUnit / (zoomK || 1)) / (vbToScreen || 0.5);

  // Target scale bar width ~ 65-85px
  const approxMeters = metersPerScreenPx * SCALE_BAR_TARGET_PX;

  let chosenDist = SCALE_STEPS[0];
  for (const step of SCALE_STEPS) {
    if (step <= approxMeters * 1.25) {
      chosenDist = step;
    } else {
      break;
    }
  }

  const widthPx = Math.max(30, Math.min(130, Math.round(chosenDist / metersPerScreenPx)));
  const label = chosenDist >= 1000 ? `${chosenDist / 1000} km` : `${chosenDist} m`;

  return { widthPx, label };
}

/**
 * Compute the CSS scale factor for car markers so they keep a minimum on-screen
 * size at any zoom level while never dropping below realistic track scale.
 */
export function computeAdaptiveCarScale({ zoomK, svgData, containerWidth, mapMode, trackBounds }) {
  const isSchematic = mapMode === 'schematic' && Boolean(trackBounds);
  const width = isSchematic ? trackBounds.vbWidth : (svgData?.vbWidth || 1000);
  const realisticScale = isSchematic ? (trackBounds.trackWidthVbUnits / 12) : (svgData?.realisticCarScale || 1);
  const vbToScreen = (containerWidth || DEFAULT_CONTAINER_WIDTH) / width;
  const minScaleForZoom = MIN_CAR_SCREEN_PX / (BASE_CAR_PATH_LENGTH * (vbToScreen || 0.5) * (zoomK || 1));
  return Math.max(realisticScale, minScaleForZoom);
}

/**
 * Compute the CSS custom-property values that keep track strokes and circles a
 * constant visual thickness across zoom levels.
 */
export function computeZoomVisuals(k) {
  const zoom = k || 1;
  const visualThickness = BASE_THICKNESS / Math.sqrt(zoom);
  const svgStrokeWidth = visualThickness / zoom;
  const visualRadius = (BASE_THICKNESS * 2) / Math.sqrt(zoom);
  const svgRadius = visualRadius / zoom;

  return {
    pathStroke: svgStrokeWidth,
    circleStroke: (visualThickness / 2) / zoom,
    circleR: svgRadius,
  };
}
