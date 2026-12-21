import React from 'react';

export const FastDot = (props) => {
  const { cx, cy, stroke, fill } = props;
  if (cx === undefined || cy === undefined) return null;
  return <circle cx={cx} cy={cy} r={4} fill={stroke || fill || 'var(--color-brand-10)'} stroke="none" className="pointer-events-none" />;
};
