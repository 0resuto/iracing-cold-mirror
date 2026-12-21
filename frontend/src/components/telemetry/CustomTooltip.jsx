import React, { useEffect } from 'react';
import { Badge } from '@0resuto/ui-kit';
import { useAppStore } from '../../store/useAppStore';
import { useTelemetryData } from '../../features/telemetry/useTelemetryData';
import {
  formatDistanceText,
  formatTimeDelta,
  hasReferenceData,
  resolveTimeDelta,
} from './chartData';

export const CustomTooltip = ({ active, payload, chartId, activeChart }) => {
  const setHoveredData = useAppStore(state => state.setHoveredData);
  const { trackLength } = useTelemetryData();
  const rafIdRef = React.useRef(null);
  const latestPayloadRef = React.useRef(null);
  const lastSetTimeRef = React.useRef(null);

  const isVisible = activeChart === chartId;

  useEffect(() => {
    if (isVisible && active && payload?.length > 0) {
      latestPayloadRef.current = payload[0].payload;

      if (!rafIdRef.current) {
        rafIdRef.current = requestAnimationFrame(() => {
          const item = latestPayloadRef.current;
          if (item && item.session_time !== lastSetTimeRef.current) {
            lastSetTimeRef.current = item.session_time;
            setHoveredData(item);
          }
          rafIdRef.current = null;
        });
      }
    }
  }, [active, payload, setHoveredData, isVisible]);

  useEffect(() => {
    return () => {
      if (rafIdRef.current) {
        cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
    };
  }, []);

  if (!isVisible || !active || !payload?.length) return null;

  const data = payload[0].payload;
  const hasRef = hasReferenceData(data);
  const timeDelta = resolveTimeDelta(data);
  const isMobile = typeof window !== 'undefined' && window.innerWidth < 768;

  const distText = formatDistanceText(data, trackLength);

  // On mobile, render a compact translucent summary at top of screen to avoid covering the chart
  if (isMobile) {
    return (
      <div className="glass border border-brand-60/80 p-2 text-xs z-[100] rounded-lg shadow-lg backdrop-blur-md max-w-[280px]">
        <div className="flex justify-between font-bold text-brand-10 border-b border-brand-60 pb-1 mb-1">
          <span>{distText}</span>
          {timeDelta !== null && (
            <span className={timeDelta >= 0 ? 'text-green-400' : 'text-red-400'}>
              {formatTimeDelta(timeDelta)}
            </span>
          )}
        </div>
        <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 text-xs font-mono">
          <span className="text-red-400">Spd: {data.speed?.toFixed(1)}</span>
          <span className="text-green-400">Thr: {data.throttle?.toFixed(2)}</span>
          <span className="text-red-500">Brk: {data.brake?.toFixed(2)}</span>
          <span className="text-brand-10/90">Str: {data.wheel_angle?.toFixed(2)}</span>
        </div>
      </div>
    );
  }

  // Desktop floating tooltip
  return (
    <div className="bg-brand-60 border border-brand-60 p-2 text-xs z-[100] rounded-md shadow-xl backdrop-blur-md bg-opacity-90 min-w-[150px]">
      <p className="m-0 font-bold text-brand-10 mb-1.5 flex justify-between">
        <span>{distText}</span>
        {timeDelta !== null && (
          <span className={`ml-3 ${timeDelta >= 0 ? 'text-green-500' : 'text-red-500'}`}>
            {formatTimeDelta(timeDelta)}
          </span>
        )}
      </p>
      <div className="grid grid-cols-1 gap-y-1">
        <span className="text-red-500 font-mono">Speed: {data.speed?.toFixed(1)}<span className="text-brand-10/40">{hasRef && data.ref_speed != null ? ` / ${data.ref_speed.toFixed(1)}` : ''}</span></span>

        <span className="text-green-500 font-mono">Thr: {data.throttle?.toFixed(2)}<span className="text-brand-10/40">{hasRef && data.ref_throttle != null ? ` / ${data.ref_throttle.toFixed(2)}` : ''}</span></span>

        <span className="text-red-500 font-mono">Brk: {data.brake?.toFixed(2)}<span className="text-brand-10/40">{hasRef && data.ref_brake != null ? ` / ${data.ref_brake.toFixed(2)}` : ''}</span></span>

        <span className="text-brand-10 font-mono">Str: {data.wheel_angle?.toFixed(2)}<span className="text-brand-10/40">{hasRef && data.ref_wheel_angle != null ? ` / ${data.ref_wheel_angle.toFixed(2)}` : ''}</span></span>

        <span className="text-brand-30/80 font-mono">Slip: {data.slip_angle?.toFixed(2)}<span className="text-brand-10/40">{hasRef && data.ref_slip_angle != null ? ` / ${data.ref_slip_angle.toFixed(2)}` : ''}</span></span>
      </div>

      {/* Flags */}
      {(data.abs_active > 0 || data.tc_active > 0 || data.wheel_lock > 0) && (
        <div className="mt-2.5 flex gap-1.5">
          {data.abs_active > 0 && <Badge color="blue">ABS</Badge>}
          {data.tc_active > 0 && <Badge color="yellow">TC</Badge>}
          {data.wheel_lock > 0 && <Badge color="red">LOCK</Badge>}
        </div>
      )}
    </div>
  );
};
