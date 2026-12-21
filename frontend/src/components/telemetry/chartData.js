export const INTERPOLATED_POINTS = 1500;
export const UNIFIED_CHART_HEIGHT = 110;

export const SUB_CHARTS_CONFIG = [
  {
    id: 'speed', title: 'SPEED (km/h)', dataKey: 'speed', refDataKey: 'ref_speed',
    stroke: 'var(--color-accent-red)', type: 'line-speed', domain: [0, dataMax => Math.ceil(((dataMax || 200) * 1.05) / 10) * 10],
  },
  {
    id: 'throttle', title: 'THROTTLE (%)', dataKey: 'throttle', refDataKey: 'ref_throttle',
    stroke: 'var(--color-accent-green)', type: 'area', domain: [0, 1], tickFormatter: v => (v * 100).toFixed(0),
    extraAreas: [{ dataKey: 'tc_active', fill: 'var(--color-accent-yellow)' }]
  },
  {
    id: 'brake', title: 'BRAKE (%)', dataKey: 'brake', refDataKey: 'ref_brake',
    stroke: 'var(--color-accent-red)', type: 'area', domain: [0, 1], tickFormatter: v => (v * 100).toFixed(0),
    extraAreas: [{ dataKey: 'abs_active', fill: 'var(--color-accent-blue)', opacity: 0.2 }, { dataKey: 'wheel_lock', fill: 'var(--color-accent-red)', opacity: 0.3 }]
  },
  {
    id: 'steering', title: 'STEERING (deg)', dataKey: 'wheel_angle_deg', refDataKey: 'ref_wheel_angle_deg',
    stroke: 'var(--color-brand-10)', type: 'line', domain: ['auto', 'auto'],
  },
  {
    id: 'slip', title: 'SLIP ANGLE (deg)', dataKey: 'slip_angle', refDataKey: 'ref_slip_angle',
    stroke: 'var(--color-accent-blue)', type: 'area', domain: ['auto', 'auto'],
  }
];

export const CHART_TOGGLES = [
  { id: 'speed', label: 'SPD', color: 'text-red-400' },
  { id: 'throttle', label: 'THR', color: 'text-green-400' },
  { id: 'brake', label: 'BRK', color: 'text-red-500' },
  { id: 'steering', label: 'STR', color: 'text-brand-10/90' },
  { id: 'slip', label: 'SLIP', color: 'text-brand-30/80' },
  { id: 'delta', label: 'Δ', color: 'text-amber-400' }
];

export function processLap(data) {
  if (!data || data.length === 0) return { data: [], lapTime: 0 };

  let unwrapped = [];
  let baseOffset = data[0].lap_dist_pct > 0.5 ? -1.0 : 0.0;
  let lastPct = data[0].lap_dist_pct;
  let offset = baseOffset;
  for (let p of data) {
    let pct = p.lap_dist_pct;
    if (pct < lastPct - 0.5) offset += 1.0;
    else if (pct > lastPct + 0.5) offset -= 1.0;
    unwrapped.push({ ...p, lap_dist_pct: pct + offset });
    lastPct = pct;
  }

  let totalDist = unwrapped[unwrapped.length - 1].lap_dist_pct - unwrapped[0].lap_dist_pct;
  let totalTime = unwrapped[unwrapped.length - 1].session_time - unwrapped[0].session_time;
  let lapTime = totalDist > 0 ? totalTime / totalDist : 0;

  let p0 = unwrapped[0];
  let p5 = unwrapped[Math.min(5, unwrapped.length - 1)];
  let localSpeed = 0;
  if (p5 && p0 && p5.session_time !== p0.session_time) {
    localSpeed = (p5.lap_dist_pct - p0.lap_dist_pct) / (p5.session_time - p0.session_time);
  }
  if (!localSpeed || localSpeed <= 0) {
    localSpeed = totalDist > 0 ? totalDist / totalTime : 1;
  }

  let finalData = [];
  const numPoints = INTERPOLATED_POINTS;

  let uIdx = 0;
  for (let i = 0; i < numPoints; i++) {
    let pct = i / (numPoints - 1);

    while (uIdx < unwrapped.length - 2 && unwrapped[uIdx + 1].lap_dist_pct < pct) {
      uIdx++;
    }

    let p1 = unwrapped[uIdx];
    let p2 = unwrapped[uIdx + 1] || p1;

    let t = 0;
    let distGap = p2.lap_dist_pct - p1.lap_dist_pct;
    if (distGap > 0) {
      t = (pct - p1.lap_dist_pct) / distGap;
    }
    t = Math.max(0, Math.min(1, t));

    finalData.push({
      session_time: p1.session_time + (p2.session_time - p1.session_time) * t,
      lap_dist_pct: pct,
      speed: p1.speed + (p2.speed - p1.speed) * t,
      rpm: (p1.rpm || 0) + ((p2.rpm || 0) - (p1.rpm || 0)) * t,
      gear: t < 0.5 ? (p1.gear || 0) : (p2.gear || 0),
      throttle: p1.throttle + (p2.throttle - p1.throttle) * t,
      brake: p1.brake + (p2.brake - p1.brake) * t,
      steering_angle: p1.steering_angle + (p2.steering_angle - p1.steering_angle) * t,
      wheel_angle: p1.wheel_angle + (p2.wheel_angle - p1.wheel_angle) * t,
      slip_angle: p1.slip_angle + (p2.slip_angle - p1.slip_angle) * t,
      tc_active: t < 0.5 ? p1.tc_active : p2.tc_active,
      abs_active: t < 0.5 ? p1.abs_active : p2.abs_active,
      wheel_lock: t < 0.5 ? p1.wheel_lock : p2.wheel_lock,
      lat: p1.lat != null && p2.lat != null ? p1.lat + (p2.lat - p1.lat) * t : (p1.lat ?? null),
      lon: p1.lon != null && p2.lon != null ? p1.lon + (p2.lon - p1.lon) * t : (p1.lon ?? null),
      lat_accel: p1.lat_accel != null && p2.lat_accel != null ? p1.lat_accel + (p2.lat_accel - p1.lat_accel) * t : (p1.lat_accel ?? p1.g_lat ?? null),
      long_accel: p1.long_accel != null && p2.long_accel != null ? p1.long_accel + (p2.long_accel - p1.long_accel) * t : (p1.long_accel ?? p1.g_lon ?? null),
    });
  }

  let trueStartTime = p0.session_time - (p0.lap_dist_pct / localSpeed);
  let normalized = finalData.map(p => ({ ...p, elapsed_time: p.session_time - trueStartTime }));

  return { data: normalized, lapTime, localSpeed };
}

export function buildAvailableLaps(selectedLap, players) {
  if (!selectedLap || !players) return [];
  const targetTrack = selectedLap.track_name;
  const targetCar = selectedLap.car_name || '';
  const laps = [];

  players.forEach(player => {
    (player.sessions || []).forEach(s => {
      if (s.track_name === targetTrack && (s.car_name || '') === targetCar) {
        const sessionDate = s.start_time ? new Date(s.start_time).toLocaleString(undefined, {
          month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'
        }) : `Session ${s.id}`;
        const sessionLabel = `${player.name} (${sessionDate})`;
        const sessionLaps = (s.laps || [])
          .filter(l => l.lap_number > 0 && l.lap_time > 0)
          .map(l => ({ ...l, sessionName: sessionLabel }));
        laps.push(...sessionLaps);
      }
    });
  });
  return laps.sort((a, b) => a.lap_time - b.lap_time);
}

export function findBestLapId(availableLaps) {
  let bestLapId = null;
  let bestTime = Infinity;
  availableLaps.forEach(l => {
    if (l.lap_number > 0 && l.lap_time > 0 && l.lap_time < bestTime) {
      bestTime = l.lap_time;
      bestLapId = l.id;
    }
  });
  return bestLapId;
}

export function buildReferenceOptions(availableLaps) {
  const bestLapId = findBestLapId(availableLaps);
  const grouped = availableLaps.reduce((acc, l) => {
    const session = l.sessionName || 'Laps';
    if (!acc[session]) acc[session] = [];
    acc[session].push({
      value: l.id,
      label: `${l.id === bestLapId ? '★ ' : ''}Lap ${l.lap_number} (${l.lap_time.toFixed(2)}s)`
    });
    return acc;
  }, {});

  return Object.entries(grouped).map(([group, items]) => ({
    group,
    items
  }));
}

export function computeSectorBoundaries(selectedLap, currentLapTime) {
  if (!selectedLap || !selectedLap.sectors || selectedLap.sectors.length === 0) return [];
  let cumulative = 0;
  const sorted = [...selectedLap.sectors].sort((a, b) => a.sector_number - b.sector_number);
  const result = [];
  for (let i = 0; i < sorted.length - 1; i++) {
    cumulative += sorted[i].sector_time;
    if (currentLapTime > 0) {
      result.push(cumulative / currentLapTime);
    }
  }
  return result;
}

export function mergeLapWithReference(processedLap, processedRef, deltaData) {
  if (!processedLap || processedLap.length === 0) return [];

  let extendedRef = processedRef;

  let rIdx = 0;
  let dIdx = 0;

  return processedLap.map((point) => {
    const targetPct = point.lap_dist_pct;

    let refPoint = null;
    if (extendedRef && extendedRef.length > 0) {
      while (rIdx < extendedRef.length - 1 && extendedRef[rIdx + 1].lap_dist_pct <= targetPct) {
        rIdx++;
      }
      refPoint = extendedRef[rIdx];
    }

    let delta = null;
    if (deltaData && deltaData.length > 0) {
      while (dIdx < deltaData.length - 1 && deltaData[dIdx + 1].lap_dist_pct <= targetPct) {
        dIdx++;
      }
      delta = deltaData[dIdx].delta != null ? -deltaData[dIdx].delta : null;
    } else if (point.elapsed_time != null && refPoint?.elapsed_time != null) {
      delta = refPoint.elapsed_time - point.elapsed_time;
    }

    return {
      ...point,
      ref_speed: refPoint?.speed ?? null,
      ref_throttle: refPoint?.throttle ?? null,
      ref_brake: refPoint?.brake ?? null,
      wheel_angle_deg: point.wheel_angle != null ? point.wheel_angle * (180 / Math.PI) : null,
      ref_wheel_angle_deg: refPoint?.wheel_angle != null ? refPoint.wheel_angle * (180 / Math.PI) : null,
      ref_slip_angle: refPoint?.slip_angle ?? null,
      ref_elapsed_time: refPoint?.elapsed_time ?? null,
      delta: delta
    };
  });
}

export function computeGradientOffset(mergedData) {
  if (!mergedData || mergedData.length === 0) return 0.5;
  const values = mergedData.map(d => d.delta).filter(v => v !== null && !isNaN(v));
  if (values.length === 0) return 0.5;
  const dataMax = Math.max(...values, 0);
  const dataMin = Math.min(...values, 0);
  if (dataMax <= 0) return 0;
  if (dataMin >= 0) return 1;
  return dataMax / (dataMax - dataMin);
}

export function zoomMergedData(mergedData, brushRange) {
  if (!mergedData || mergedData.length === 0) return [];
  return brushRange ? mergedData.slice(brushRange[0], brushRange[1] + 1) : mergedData;
}

export function getLastVisibleChartId(subChartsConfig, visibleCharts) {
  const visible = subChartsConfig.filter(c => visibleCharts[c.id]);
  return visible.length > 0 ? visible[visible.length - 1].id : null;
}

export function hasReferenceData(data) {
  return data.ref_elapsed_time !== null && data.ref_elapsed_time !== undefined;
}

export function resolveTimeDelta(data) {
  if (data.delta !== null && data.delta !== undefined) return data.delta;
  return hasReferenceData(data) ? (data.ref_elapsed_time - data.elapsed_time) : null;
}

export function formatTimeDelta(timeDelta) {
  return `Δ ${timeDelta > 0 ? '+' : ''}${timeDelta.toFixed(2)}s`;
}

export function formatDistanceText(data, trackLength) {
  return trackLength && data.lap_dist_pct != null
    ? `${Math.round(data.lap_dist_pct * trackLength).toLocaleString()}m (${(data.lap_dist_pct * 100).toFixed(1)}%)`
    : `Dist: ${(data.lap_dist_pct * 100).toFixed(1)}%`;
}
