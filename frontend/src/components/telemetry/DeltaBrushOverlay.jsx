import React, { useEffect } from 'react';
import {
  AreaChart, XAxis, Brush, ResponsiveContainer
} from 'recharts';

export const DeltaBrushOverlay = React.memo(({ mergedData, setBrushRange }) => {
  const brushTimeoutRef = React.useRef(null);

  useEffect(() => {
    return () => {
      if (brushTimeoutRef.current) {
        clearTimeout(brushTimeoutRef.current);
        brushTimeoutRef.current = null;
      }
    };
  }, []);

  return (
    <ResponsiveContainer width="100%" height="100%">
      <AreaChart
        data={mergedData}
        margin={{ top: 5, right: 10, left: 5, bottom: 0 }}
      >
        <XAxis dataKey="lap_dist_pct" hide type="number" domain={[0, 1]} />
        <Brush
          dataKey="lap_dist_pct"
          height={20}
          stroke="var(--color-zinc-600)"
          fill="var(--color-brand-bg-deep)"
          tickFormatter={() => ''}
          onChange={(e) => {
            if (e && typeof e.startIndex === 'number' && typeof e.endIndex === 'number') {
              if (brushTimeoutRef.current) clearTimeout(brushTimeoutRef.current);
              brushTimeoutRef.current = setTimeout(() => {
                brushTimeoutRef.current = null;
                setBrushRange([e.startIndex, e.endIndex]);
              }, 250);
            }
          }}
        />
      </AreaChart>
    </ResponsiveContainer>
  );
});
