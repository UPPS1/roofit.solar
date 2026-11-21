// Decorative top-down plan of a hip roof with panels on the south facet, drawn like the admin roof map.
// Purely visual (aria-hidden); the numbers are illustrative.

const PANEL_W = 26;
const PANEL_H = 16;
const GAP = 3;
const MARGIN = 8;

/** Panel rows on the south trapezoid: hips run at 45° from (130,150) and (270,150). */
function southPanels() {
  const rects: Array<{ x: number; y: number }> = [];
  for (const y of [164, 183, 202]) {
    const bottom = y + PANEL_H;
    const left = 130 - (bottom - 150) + MARGIN;
    const right = 270 + (bottom - 150) - MARGIN;
    const n = Math.floor((right - left + GAP) / (PANEL_W + GAP));
    const width = n * (PANEL_W + GAP) - GAP;
    const x0 = left + (right - left - width) / 2;
    for (let i = 0; i < n; i++) rects.push({ x: x0 + i * (PANEL_W + GAP), y });
  }
  return rects;
}

export function RoofIllustration({ className }: { className?: string }) {
  const panels = southPanels();
  return (
    <svg viewBox="0 0 400 300" className={className} aria-hidden="true" focusable="false">
      {/* facets */}
      <g className="fill-surface stroke-ink" strokeWidth="1.2" strokeLinejoin="round">
        <polygon points="40,60 360,60 270,150 130,150" />
        <polygon points="40,240 360,240 270,150 130,150" />
        <polygon points="40,60 130,150 40,240" />
        <polygon points="360,60 270,150 360,240" />
      </g>
      {/* panels */}
      <g className="fill-graphite">
        {panels.map((p) => (
          <rect key={`${p.x}-${p.y}`} x={p.x} y={p.y} width={PANEL_W} height={PANEL_H} />
        ))}
      </g>
      {/* ridge + hips */}
      <line x1="130" y1="150" x2="270" y2="150" className="stroke-ink" strokeWidth="2.4" />
      <g className="stroke-ink" strokeWidth="1.2" strokeDasharray="5 4">
        <line x1="40" y1="60" x2="130" y2="150" />
        <line x1="40" y1="240" x2="130" y2="150" />
        <line x1="360" y1="60" x2="270" y2="150" />
        <line x1="360" y1="240" x2="270" y2="150" />
      </g>
      {/* dimensions */}
      <g className="stroke-accent" strokeWidth="1">
        <line x1="40" y1="266" x2="360" y2="266" />
        <line x1="40" y1="260" x2="40" y2="272" />
        <line x1="360" y1="260" x2="360" y2="272" />
        <line x1="380" y1="60" x2="380" y2="240" />
        <line x1="374" y1="60" x2="386" y2="60" />
        <line x1="374" y1="240" x2="386" y2="240" />
      </g>
      <g className="fill-ink font-mono" fontSize="11">
        <text x="200" y="286" textAnchor="middle">
          16,0 m
        </text>
        <text x="392" y="154" textAnchor="middle" transform="rotate(90 392 154)">
          10,0 m
        </text>
        <text x="200" y="110" textAnchor="middle" className="fill-ink-muted">
          F1 · 25° · põhi
        </text>
        <text x="200" y="232" textAnchor="middle" className="fill-ink-muted">
          F3 · 25° · lõuna
        </text>
      </g>
      {/* north arrow */}
      <g transform="translate(372 22)" className="font-mono">
        <path d="M0 14 L6 -2 L12 14 L6 10 Z" className="fill-ink" />
        <text x="6" y="-6" textAnchor="middle" fontSize="10" className="fill-ink">
          N
        </text>
      </g>
    </svg>
  );
}
