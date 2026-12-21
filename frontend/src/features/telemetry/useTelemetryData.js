import { useMemo } from 'react';
import { useAppStore } from '../../store/useAppStore';
import { useLapTelemetryQuery, useLapDeltaQuery, useHistoryQuery } from '../../api/queries';

import { useLocation } from 'react-router-dom';

export function useTelemetryData() {
  const location = useLocation();
  const selectedLap = useAppStore((state) => state.selectedLap);
  const referenceLapId = useAppStore((state) => state.referenceLapId);

  const isLive = location.pathname === '/live';

  const { data: playersData = [] } = useHistoryQuery();
  const players = playersData;

  // Build indexes once per players change instead of rescanning every session/lap on each render.
  const lapIndex = useMemo(() => {
    const sessionsByLapId = new Map();
    const statsByTrack = new Map();

    for (const player of players) {
      for (const session of (player.sessions || [])) {
        const track = session.track_name;
        const car = session.car_name || '';

        let cars = statsByTrack.get(track);
        if (!cars) {
          cars = new Map();
          statsByTrack.set(track, cars);
        }
        let stats = cars.get(car);
        if (!stats) {
          stats = { bestLapId: null, minTime: Infinity, lapIds: new Set() };
          cars.set(car, stats);
        }

        for (const lap of (session.laps || [])) {
          if (!sessionsByLapId.has(lap.id)) {
            sessionsByLapId.set(lap.id, { player, session });
          }
          stats.lapIds.add(lap.id);
          if (lap.lap_number > 0 && lap.lap_time > 0 && lap.lap_time < stats.minTime) {
            stats.minTime = lap.lap_time;
            stats.bestLapId = lap.id;
          }
        }
      }
    }

    return { sessionsByLapId, statsByTrack };
  }, [players]);

  const currentSession = useMemo(() => {
    if (!selectedLap || !players.length) return null;
    return lapIndex.sessionsByLapId.get(selectedLap.id)?.session || null;
  }, [selectedLap, players, lapIndex]);

  const trackLength = currentSession?.track_length || null;

  const { bestLapId, validReferenceLapId } = useMemo(() => {
    if (!selectedLap || !players.length) return { bestLapId: null, validReferenceLapId: null };

    const targetTrack = selectedLap.track_name;
    const targetCar = selectedLap.car_name || '';
    const stats = lapIndex.statsByTrack.get(targetTrack)?.get(targetCar);

    if (!stats) return { bestLapId: null, validReferenceLapId: null };

    return {
      bestLapId: stats.bestLapId,
      validReferenceLapId: stats.lapIds.has(referenceLapId) ? referenceLapId : null
    };
  }, [selectedLap, players, referenceLapId, lapIndex]);

  const activeRefId = validReferenceLapId || bestLapId;

  const { data: staticLapData = [] } = useLapTelemetryQuery(selectedLap?.id, isLive);
  const { data: rawReferenceData = [] } = useLapTelemetryQuery(isLive ? null : activeRefId, isLive);
  const { data: rawDeltaData = [] } = useLapDeltaQuery(isLive ? null : selectedLap?.id, activeRefId);

  const lapData = isLive ? [] : staticLapData;
  const referenceData = isLive ? [] : rawReferenceData;
  const deltaData = isLive ? [] : rawDeltaData;

  return {
    lapData,
    referenceData,
    deltaData,
    selectedLap,
    activeRefId,
    players,
    isLive,
    currentSession,
    trackLength,
  };
}
