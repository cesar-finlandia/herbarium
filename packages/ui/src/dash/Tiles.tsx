// The glyph tiles: identity without a letter, keyed by a stable hash of the name.
// Binds product-ui.spec.md section 12.6 and the glyph shapes of DP-UI-DASH-KIT 5.3.
"use client";
import * as React from "react";

const GLYPHS = [
  "<circle cx=\"16\" cy=\"16\" r=\"8\"/>",
  "<rect x=\"8\" y=\"8\" width=\"16\" height=\"16\" rx=\"3\"/>",
  "<path d=\"M16 7l9 16H7z\"/>",
  "<path d=\"M16 6l10 10-10 10L6 16z\"/>",
  "<circle cx=\"16\" cy=\"16\" r=\"9\"/><circle cx=\"16\" cy=\"16\" r=\"3\" fill=\"currentColor\"/>",
  "<path d=\"M16 7v18M7 16h18\"/>",
  "<path d=\"M9 22V14M16 22V9M23 22V17\"/>",
  "<path d=\"M8 16a8 8 0 0 1 16 0z\" fill=\"currentColor\"/><path d=\"M8 22h16\"/>",
];

/** The 32 bit FNV-1a hash of the UTF-16 code units of a name. */
export function fnv1a(text: string): number {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export interface GlyphTileProps {
  name: string;
  size?: number;
  src?: string;
  className?: string;
}

export function GlyphTile(props: GlyphTileProps): JSX.Element {
  const { name, size = 56, src, className } = props;
  const hash = fnv1a(name);
  const shape = hash % 8;
  const colour = (hash >>> 8) % 6;
  return (
    <span
      className={className === undefined ? "dash-glyph" : "dash-glyph " + className}
      data-glyph-tile
      style={{ "--s": `${size}px`, "--tone": `var(--k-chart-${colour + 1})` } as React.CSSProperties}
    >
      {src === undefined ? (
        <svg viewBox="0 0 32 32" aria-hidden="true" dangerouslySetInnerHTML={{ __html: GLYPHS[shape] ?? "" }} />
      ) : (
        <img src={src} alt="" width={size} height={size} />
      )}
    </span>
  );
}

export interface TileItem {
  id: string;
  name: string;
  src?: string;
  href?: string;
  onOpen?: () => void;
}

export interface TilesGridProps {
  items: TileItem[];
  max?: number;
}

export function TilesGrid(props: TilesGridProps): JSX.Element {
  const { items, max = 12 } = props;
  const shown = items.slice(0, max);
  return (
    <div className="dash-tiles">
      {shown.map((item, index) => {
        const style = { "--i": Math.min(index, 7) } as React.CSSProperties;
        const inner = (
          <>
            <GlyphTile name={item.name} size={56} src={item.src} />
            <span className="dash-tile-name">{item.name}</span>
          </>
        );
        return item.href === undefined ? (
          <button key={item.id} type="button" className="dash-tile" style={style} onClick={item.onOpen} aria-label={item.name}>
            {inner}
          </button>
        ) : (
          <a key={item.id} className="dash-tile" style={style} href={item.href} aria-label={item.name}>
            {inner}
          </a>
        );
      })}
    </div>
  );
}
