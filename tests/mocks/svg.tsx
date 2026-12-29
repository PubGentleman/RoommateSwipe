import React from 'react';
const El = (tag: string) => ({ children, ...props }: any) => {
  const clean: any = {};
  for (const [k, v] of Object.entries(props)) {
    if (k === 'accessible' || k === 'focusable') continue;
    clean[k] = v;
  }
  return React.createElement(tag, clean, children);
};
export const Path = El('path');
export const Circle = El('circle');
export const Rect = El('rect');
export const Polyline = El('polyline');
export const Line = El('line');
export const Polygon = El('polygon');
export const G = El('g');
const Svg = El('svg');
export default Svg;
