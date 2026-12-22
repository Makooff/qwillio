/** Un glyphe de ios-glyphs rendu en SVG, pour les iPhones dessinés en HTML. */
import type { CSSProperties } from 'react';
import type { IosGlyph as Glyph } from './ios-glyphs';

export function IosGlyph({ glyph, size, color = '#fff', style }: { glyph: Glyph; size: number; color?: string; style?: CSSProperties }) {
  const box = glyph.box ?? 512;
  const { cx, cy } = glyph;
  return (
    <svg aria-hidden width={size} height={size} viewBox={`${cx - box / 2} ${cy - box / 2} ${box} ${box}`} style={{ display: 'block', ...style }}>
      <g transform={glyph.rot ? `rotate(${glyph.rot} ${cx} ${cy})` : undefined} fill={color} stroke={color} strokeWidth={glyph.weight ?? box / 16} strokeLinecap="round" strokeLinejoin="round">
        {glyph.fill.map((d) => <path key={d} d={d} stroke="none" />)}
        {glyph.stroke.map((d) => <path key={d} d={d} fill="none" />)}
      </g>
    </svg>
  );
}
