import { computeSimilarityTransform } from '../../features/tracks/trackGeometry';

const GPS_PCT_MIN = 0.005;
const GPS_PCT_MAX = 0.995;
const UNDERLAY_SAMPLE_COUNT = 60;

/**
 * Extract usable GPS points from a telemetry series: keep points with lat/lon,
 * a numeric lap_dist_pct inside the lap (excluding the start/finish wrap-around
 * region) and sort them by lap distance. Returns null with fewer than 2 points.
 */
export function extractGpsPoints(data) {
  if (!data || data.length === 0) return null;
  const points = data
    .filter(p => p.lat !== null && p.lon !== null && typeof p.lap_dist_pct === 'number' && p.lap_dist_pct >= GPS_PCT_MIN && p.lap_dist_pct <= GPS_PCT_MAX)
    .sort((a, b) => a.lap_dist_pct - b.lap_dist_pct);
  return points.length >= 2 ? points : null;
}

/**
 * Resolve the current + previous lap point for the primary car.
 * Hovered data with GPS coordinates is used directly; hovered data with only
 * lap_dist_pct snaps to the nearest lap point; otherwise the lap start is used.
 */
export function resolvePrimaryCar(lapData, hoveredData, svgData) {
  if (!lapData || lapData.length === 0 || !svgData) return null;
  let currentData = null;
  let prevData = null;

  if (hoveredData && hoveredData.lat != null && hoveredData.lon != null) {
    currentData = hoveredData;
    for (let i = 0; i < lapData.length; i++) {
      if (lapData[i].session_time === hoveredData.session_time || Math.abs((lapData[i].lap_dist_pct || 0) - (hoveredData.lap_dist_pct || 0)) < 0.001) {
        if (i > 0) prevData = lapData[i - 1];
        break;
      }
    }
  } else if (hoveredData && hoveredData.lap_dist_pct != null) {
    const targetPct = hoveredData.lap_dist_pct;
    let minDiff = Infinity;
    for (let i = 0; i < lapData.length; i++) {
      if (lapData[i].lat == null || lapData[i].lon == null) continue;
      const diff = Math.abs((lapData[i].lap_dist_pct || 0) - targetPct);
      if (diff < minDiff) {
        minDiff = diff;
        currentData = lapData[i];
        if (i > 0) prevData = lapData[i - 1];
      }
    }
  } else {
    currentData = lapData[0];
  }

  return { currentData, prevData };
}

/**
 * Resolve the current + previous reference point for the ghost car.
 * Snaps to the nearest reference point by lap_dist_pct when hovering,
 * otherwise starts at the first reference point.
 */
export function resolveReferenceCar(referenceData, hoveredData, svgData) {
  if (!referenceData || referenceData.length === 0 || !svgData) return null;
  let currentData = null;
  let prevData = null;

  if (hoveredData && hoveredData.lap_dist_pct != null) {
    const targetPct = hoveredData.lap_dist_pct;
    let minDiff = Infinity;
    for (let i = 0; i < referenceData.length; i++) {
      if (referenceData[i].lat == null || referenceData[i].lon == null) continue;
      const diff = Math.abs((referenceData[i].lap_dist_pct || 0) - targetPct);
      if (diff < minDiff) {
        minDiff = diff;
        currentData = referenceData[i];
        if (i > 0) prevData = referenceData[i - 1];
      }
    }
  } else {
    currentData = referenceData[0];
  }

  return { currentData, prevData };
}

/**
 * Compute sector boundary markers by matching cumulative sector times to the
 * closest lap telemetry point and projecting it into the GPS scene.
 */
export function computeSectorBoundaries(selectedLap, lapData, svgData) {
  if (!selectedLap || !selectedLap.sectors || selectedLap.sectors.length === 0 || !lapData || lapData.length === 0 || !svgData) return [];

  const lapStartTime = Math.min(...lapData.map(p => p.session_time));
  const boundaries = [];
  let cumulativeTime = 0;

  const sortedSectors = [...selectedLap.sectors].sort((a, b) => a.sector_number - b.sector_number);

  for (let i = 0; i < sortedSectors.length - 1; i++) {
    cumulativeTime += sortedSectors[i].sector_time;

    let closestPoint = null;
    let minDiff = Infinity;

    for (const point of lapData) {
      if (point.lat === null || point.lon === null) continue;
      const elapsed = point.session_time - lapStartTime;
      const diff = Math.abs(elapsed - cumulativeTime);
      if (diff < minDiff) {
        minDiff = diff;
        closestPoint = point;
      }
    }

    if (closestPoint) {
      const px = closestPoint.lon * svgData.lonScale;
      const py = closestPoint.lat;
      const x = (px - svgData.minX) * svgData.scale + svgData.xOffset;
      const y = svgData.vbHeight - ((py - svgData.minY) * svgData.scale + svgData.yOffset);
      boundaries.push({ x, y, sector_number: sortedSectors[i].sector_number });
    }
  }

  return boundaries;
}

/**
 * Place each track turn marker at the lap telemetry point nearest to its apex_pct.
 */
export function computeTurnMarkers(trackDef, lapData, svgData) {
  if (!trackDef?.turns || !svgData || !lapData || lapData.length === 0) return [];
  return trackDef.turns.map(turn => {
    let closest = null;
    let minDiff = Infinity;
    for (const p of lapData) {
      if (p.lat == null || p.lon == null) continue;
      const diff = Math.abs((p.lap_dist_pct || 0) - turn.apex_pct);
      if (diff < minDiff) {
        minDiff = diff;
        closest = p;
      }
    }
    if (!closest) return null;
    const pt = svgData.projectToScreen(closest.lon, closest.lat);
    return { ...turn, x: pt.x, y: pt.y };
  }).filter(Boolean);
}

/**
 * Sample the official SVG centerline and matching GPS points around the lap and
 * compute the similarity transform that aligns the official underlay to GPS.
 */
export function computeUnderlayTransform({ trackDef, trackSampler, svgData, lapGpsPoints, sampleCount = UNDERLAY_SAMPLE_COUNT }) {
  if (!trackDef?.svg_path_outside || !trackSampler || !svgData || !lapGpsPoints || lapGpsPoints.length < 10) {
    return null;
  }

  const srcPts = [];
  const dstPts = [];

  for (let i = 0; i < sampleCount; i++) {
    const pct = i / sampleCount;
    const ptSvg = trackSampler.getCoordAtPct(pct);

    let closest = lapGpsPoints[0];
    let minDiff = Infinity;
    for (const p of lapGpsPoints) {
      const diff = Math.abs((p.lap_dist_pct || 0) - pct);
      if (diff < minDiff) {
        minDiff = diff;
        closest = p;
      }
    }

    const ptGps = svgData.projectToScreen(closest.lon, closest.lat);
    srcPts.push(ptSvg);
    dstPts.push(ptGps);
  }

  return computeSimilarityTransform(srcPts, dstPts);
}

/**
 * Position the primary car on the official schematic track using the hovered
 * lap distance (or the first lap point) and its speed.
 */
export function resolveSchematicCarState(trackSampler, hoveredData, lapData) {
  if (!trackSampler) return { isValid: false };
  const targetPct = hoveredData?.lap_dist_pct != null
    ? parseFloat(hoveredData.lap_dist_pct)
    : (lapData && lapData[0]?.lap_dist_pct != null ? parseFloat(lapData[0].lap_dist_pct) : 0);
  const speed = hoveredData?.speed ?? (lapData && lapData[0]?.speed) ?? 0;
  const res = trackSampler.getCoordAndHeading(targetPct);
  return {
    isValid: true,
    x: res.x,
    y: res.y,
    headingAngle: res.headingDeg,
    travelAngle: res.headingDeg,
    speed,
  };
}

/**
 * Position the ghost car on the official schematic track, matching the hovered
 * elapsed time to the reference lap's elapsed time.
 */
export function resolveSchematicRefCarState(trackSampler, referenceData, hoveredData, lapData) {
  if (!trackSampler || !referenceData || referenceData.length === 0) return { isValid: false };
  let refPct = 0;
  if (hoveredData?.session_time != null && lapData && lapData.length > 0) {
    const curTime = hoveredData.session_time - lapData[0].session_time;
    const refStartTime = referenceData[0].session_time;
    let closest = referenceData[0];
    let minDiff = Infinity;
    for (const p of referenceData) {
      const diff = Math.abs((p.session_time - refStartTime) - curTime);
      if (diff < minDiff) {
        minDiff = diff;
        closest = p;
      }
    }
    refPct = closest?.lap_dist_pct || 0;
  } else {
    refPct = referenceData[0]?.lap_dist_pct || 0;
  }

  const res = trackSampler.getCoordAndHeading(refPct);
  return {
    isValid: true,
    x: res.x,
    y: res.y,
    headingAngle: res.headingDeg,
    travelAngle: res.headingDeg,
    speed: 100,
  };
}

/**
 * Derive the progress percentage and elapsed time shown in the map footer
 * from the hovered telemetry sample.
 */
export function computeHoverProgress({ hoveredData, lapData, lapTime }) {
  let progress = 0;
  let displayTime = 0;

  if (hoveredData) {
    const startTime = lapData && lapData.length > 0 ? lapData[0].session_time : 0;
    displayTime = Math.max(0, hoveredData.session_time - startTime);

    if (typeof hoveredData.lap_dist_pct === 'number' || typeof hoveredData.lap_dist_pct === 'string') {
      progress = parseFloat(hoveredData.lap_dist_pct) || 0;
    } else if (lapTime > 0) {
      progress = Math.min(displayTime / lapTime, 1.0);
    }
  }

  return { progress, displayTime };
}
