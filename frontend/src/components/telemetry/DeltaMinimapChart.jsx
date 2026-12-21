import React, { useMemo } from 'react';
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ReferenceLine
} from 'recharts';
import { CustomTooltip } from './CustomTooltip';
import { FastDot } from './FastDot';
import { computeGradientOffset } from './chartData';

export const DeltaMinimapChart = React.memo(({ mergedData, sectorBoundaries, activeChart, onChartActive }) => {
  const gradientOffset = useMemo(() => computeGradientOffset(mergedData), [mergedData]);

  return (
    <ResponsiveContainer width="100%" height="100%">
      <AreaChart
        data={mergedData}
        syncId="telemetry"
        syncMethod="value"
        margin={{ top: 5, right: 10, left: 5, bottom: 0 }}
        onMouseEnter={() => { onChartActive('delta'); }}
      >
        <defs>
          <linearGradient id="deltaStroke" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--color-accent-green, #22c55e)" />
            <stop offset={`${gradientOffset * 100}%`} stopColor="var(--color-accent-green, #22c55e)" />
            <stop offset={`${gradientOffset * 100}%`} stopColor="var(--color-accent-red, #ef4444)" />
            <stop offset="100%" stopColor="var(--color-accent-red, #ef4444)" />
          </linearGradient>
          <linearGradient id="deltaFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--color-accent-green, #22c55e)" stopOpacity={0.25} />
            <stop offset={`${gradientOffset * 100}%`} stopColor="var(--color-accent-green, #22c55e)" stopOpacity={0.05} />
            <stop offset={`${gradientOffset * 100}%`} stopColor="var(--color-accent-red, #ef4444)" stopOpacity={0.05} />
            <stop offset="100%" stopColor="var(--color-accent-red, #ef4444)" stopOpacity={0.25} />
          </linearGradient>
        </defs>
        <CartesianGrid fill="var(--color-brand-bg-deep)" strokeDasharray="3 3" stroke="var(--color-zinc-800)" vertical={false} />
        <XAxis dataKey="lap_dist_pct" hide type="number" domain={[0, 1]} />
        <YAxis domain={['auto', 'auto']} stroke="var(--color-zinc-400)" fontSize={9} tickCount={3} tickFormatter={v => (v > 0 ? `+${v.toFixed(1)}` : v.toFixed(1))} width={35} />
        <Tooltip isAnimationActive={false} wrapperStyle={{ zIndex: 1000 }} content={<CustomTooltip chartId="delta" activeChart={activeChart} />} />
        <ReferenceLine y={0} stroke="var(--color-zinc-400)" strokeDasharray="2 2" opacity={0.6} />
        <Area
          type="linear"
          dataKey="delta"
          stroke="url(#deltaStroke)"
          fill="url(#deltaFill)"
          baseValue={0}
          strokeWidth={1}
          isAnimationActive={false}
          activeDot={<FastDot />}
        />

        {sectorBoundaries.map((pct, i) => (
          <ReferenceLine key={`sector-${i}`} x={pct} stroke="var(--color-zinc-600)" strokeDasharray="3 3" opacity={0.4} />
        ))}
      </AreaChart>
    </ResponsiveContainer>
  );
});
