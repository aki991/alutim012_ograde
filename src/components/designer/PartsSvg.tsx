import { useMemo } from 'react';
import { arcPoly, hasAngledEnds, linearLocalPoly, miterEndsOf, partAngle, partBounds, resolveParts, sheetPoly, type CustomModel, type CustomPart, type ResolvedPart } from '../../domain/models/custom';
import { sectionEdgeLines, sectionFace, solidsBounds, type MatShape, type Solid } from '../../domain/models/materialShape';
import type { Material } from '../../domain/models/types';
import { colorHex } from '../../domain/models/catalog';
import { GATE_POST_EXTRA_MM } from '../../domain/gates/design';
import { ballJointGeometry, jointControls } from '../../domain/geometry/pipeJoints';

const EDGE = '#0f172a';
const GLASS = '#9fd3e0';

/** Telo komadnog dela u pogledu spreda (koordinate dela, y nagore). */
function SolidFront({ s, fill, sw }: { s: Solid; fill: string; sw: number }) {
  const common = { fill, stroke: EDGE, strokeOpacity: 0.6, strokeWidth: sw, vectorEffect: 'non-scaling-stroke' as const };
  if (s.prim === 'box') return <rect x={s.pos[0] - s.size[0] / 2} y={s.pos[1] - s.size[1] / 2} width={s.size[0]} height={s.size[1]} {...common} />;
  if (s.prim === 'pyr') return <polygon points={`${s.pos[0] - s.base[0] / 2},${s.pos[1]} ${s.pos[0] + s.base[0] / 2},${s.pos[1]} ${s.pos[0]},${s.pos[1] + s.h}`} {...common} />;
  if (s.prim === 'sph') return <circle cx={s.pos[0]} cy={s.pos[1]} r={s.r} {...common} />;
  if (s.prim === 'dome') return <path d={`M ${s.pos[0] - s.w / 2} ${s.pos[1]} A ${s.w / 2} ${s.h} 0 0 0 ${s.pos[0] + s.w / 2} ${s.pos[1]} Z`} {...common} />;
  if (s.axis === 'z') return <circle cx={s.pos[0]} cy={s.pos[1]} r={s.r} {...common} />;
  const w = s.axis === 'x' ? s.len : 2 * s.r; const h = s.axis === 'y' ? s.len : 2 * s.r;
  return <rect x={s.pos[0] - w / 2} y={s.pos[1] - h / 2} width={w} height={h} rx={Math.min(w, h) / 6} {...common} />;
}

/** Jedan deo modela u pogledu spreda. Crta se unutar grupe sa okrenutom y osom (y nagore). */
export function PartSvg({ part: source, shape, hex, selected = false, ghost = false }: { part: CustomPart; shape: MatShape; hex: string; selected?: boolean; ghost?: boolean }) {
  const part = source.tube3d ? { ...source, ...source.tube3d } : source;
  const sw = selected ? 2.2 : 1;
  const stroke = selected ? '#d71920' : EDGE;
  const common = { stroke, strokeOpacity: selected ? 1 : 0.65, strokeWidth: sw, vectorEffect: 'non-scaling-stroke' as const };
  let body;
  if (part.joint3d) {
    const j = { ...part.joint3d, ...part.joint3d.developed };
    const ball = j.mode === 'ball' && j.round ? ballJointGeometry(j) : null;
    const path = (ball ? ball.necks : [jointControls(j)]).map((p) => `M ${p[0][0]} ${p[0][1]} C ${p[1][0]} ${p[1][1]} ${p[2][0]} ${p[2][1]} ${p[3][0]} ${p[3][1]}`).join(' ');
    body = <g transform={`translate(${part.x} ${part.y})`}>
      <path d={path} fill="none" stroke={EDGE} strokeWidth={j.faceMm + 1} />
      <path d={path} fill="none" stroke={hex} strokeWidth={j.faceMm} />
      {ball && <circle cx={ball.center[0]} cy={ball.center[1]} r={j.faceMm * 0.65} fill={hex} {...common} />}
    </g>;
  } else if (shape.type === 'sheet') {
    body = part.bottomSlopeMm || part.sheetShearMm ? <polygon points={sheetPoly(part).map(([x, y]) => `${x},${y}`).join(' ')} fill={shape.glass ? GLASS : hex} fillOpacity={shape.glass ? 0.45 : 1} {...common} /> : <rect x={part.x} y={part.y} width={part.lengthMm} height={part.heightMm ?? 0} fill={shape.glass ? GLASS : hex} fillOpacity={shape.glass ? 0.45 : 1} {...common} />;
  } else if (shape.type === 'linear' && part.arcSagMm) {
    // savijena cev: obris luka (krajevi upravno na tetivu) i tanke linije zidova po luku
    const { u0, u1 } = sectionFace(shape.section, partAngle(part));
    const pts = arcPoly(part, u0, u1).map((q) => q.join(',')).join(' ');
    const lines = sectionEdgeLines(shape.section, partAngle(part)).map((u) => { const e = arcPoly(part, u, u, 32).slice(0, 33); return e.map((q) => q.join(',')).join(' '); });
    body = <g data-arc="1"><polygon points={pts} fill={hex} {...common} />{lines.map((l, i) => <polyline key={i} points={l} fill="none" stroke="#808080" strokeOpacity={0.7} strokeWidth={0.8} vectorEffect="non-scaling-stroke" />)}</g>;
  } else if (shape.type === 'linear') {
    const { face, u0 } = sectionFace(shape.section, partAngle(part));
    // deo rama: krajevi pod 45° (duža ivica je spoljna), da se ramovi spajaju na uglovima
    const L = part.lengthMm;
    const [ma, mb] = miterEndsOf(part);
    const oa = ma ? face : 0; const ob = mb ? face : 0;
    const mit = !part.endCuts && !!part.miter && (oa > 0 || ob > 0) && L > oa + ob;
    const plumb = hasAngledEnds(part);
    const poly = mit
      ? (part.miter === 'lo' ? [[0, u0], [L, u0], [L - ob, u0 + face], [oa, u0 + face]] : [[oa, u0], [L - ob, u0], [L, u0 + face], [0, u0 + face]]).map((q) => q.join(',')).join(' ')
      : plumb ? linearLocalPoly(part, u0, u0 + face).map((q) => q.join(',')).join(' ') : null;
    const clipId = `miter-${part.id}${ghost ? '-g' : ''}`;
    body = (
      <g transform={`translate(${part.x} ${part.y}) rotate(${part.angleDeg})`}>
        {poly ? <><clipPath id={clipId}><polygon points={poly} /></clipPath><polygon points={poly} fill={hex} {...common} /></> : <rect x={0} y={u0} width={part.lengthMm} height={face} fill={hex} {...common} />}
        <g clipPath={poly ? `url(#${clipId})` : undefined}>{sectionEdgeLines(shape.section, partAngle(part)).map((u) => <line key={u} x1={0} y1={u} x2={part.lengthMm} y2={u} stroke="#808080" strokeOpacity={0.7} strokeWidth={0.8} vectorEffect="non-scaling-stroke" />)}</g>
      </g>
    );
  } else {
    const b = solidsBounds(shape.solids);
    body = (
      <g transform={`translate(${part.x} ${part.y}) rotate(${part.angleDeg})`}>
        {shape.solids.map((s, i) => <SolidFront key={i} s={s} fill={hex} sw={1} />)}
        {selected && <rect x={b.x0 - 3} y={b.y0 - 3} width={b.x1 - b.x0 + 6} height={b.y1 - b.y0 + 6} fill="none" stroke="#d71920" strokeWidth={1.6} strokeDasharray="4 3" vectorEffect="non-scaling-stroke" />}
      </g>
    );
  }
  return <g data-part-id={ghost ? undefined : part.id} data-testid={ghost ? 'designer-ghost' : 'designer-part'} opacity={ghost ? 0.55 : 1} style={ghost ? { pointerEvents: 'none' } : undefined}>{body}</g>;
}

/** Sličica oblika materijala u paleti: poprečni presek profila, ploča ili komadni deo spreda. */
export function ShapeIcon({ shape, size = 34 }: { shape: MatShape; size?: number }) {
  if (shape.type === 'sheet') {
    return <svg width={size} height={size} viewBox="0 0 34 34" aria-hidden="true"><rect x="5" y="7" width="24" height="20" fill={shape.glass ? GLASS : '#64748b'} fillOpacity={shape.glass ? 0.6 : 1} stroke={EDGE} strokeWidth="1" /></svg>;
  }
  if (shape.type === 'linear') {
    const { w, h, polys } = shape.section;
    const m = Math.max(w, h) * 0.12 + 0.5;
    const d = polys.map((p) => [p.outline, ...p.holes].map((poly) => `M${poly.map(([x, y]) => `${x} ${y}`).join('L')}Z`).join('')).join('');
    // tanki zidovi se na maloj sličici podebljavaju ivicom, da presek ostane čitljiv
    return <svg width={size} height={size} viewBox={`${-w / 2 - m} ${-h / 2 - m} ${w + 2 * m} ${h + 2 * m}`} aria-hidden="true"><path d={d} fill="#334155" fillRule="evenodd" stroke="#334155" strokeWidth={Math.max(w, h) / 40} strokeLinejoin="round" /></svg>;
  }
  const b = solidsBounds(shape.solids);
  const m = Math.max(b.x1 - b.x0, b.y1 - b.y0) * 0.1 + 1;
  return (
    <svg width={size} height={size} viewBox={`${b.x0 - m} ${-b.y1 - m} ${b.x1 - b.x0 + 2 * m} ${b.y1 - b.y0 + 2 * m}`} aria-hidden="true">
      <g transform="scale(1,-1)">{shape.solids.map((s, i) => <SolidFront key={i} s={s} fill="#64748b" sw={0.8} />)}</g>
    </svg>
  );
}

export { resolveParts, type ResolvedPart };

/** Minijatura nacrtanog modela (pogled spreda) za karticu na strani Modeli ograda. */
export function CustomModelThumb({ model, materials }: { model: CustomModel; materials: Material[] }) {
  const parts = useMemo(() => resolveParts(model, materials), [model, materials]);
  let x0 = 0; let y0 = 0; let x1 = model.widthMm; let y1 = model.heightMm;
  for (const r of parts) { const b = partBounds(r.part, r.shape); x0 = Math.min(x0, b.x0); y0 = Math.min(y0, b.y0); x1 = Math.max(x1, b.x1); y1 = Math.max(y1, b.y1); }
  const m = Math.max(x1 - x0, y1 - y0) * 0.05;
  return (
    <svg viewBox={`${x0 - m} ${-y1 - m} ${x1 - x0 + 2 * m} ${y1 - y0 + 2 * m}`} className="w-full h-full" preserveAspectRatio="xMidYMid meet" role="img" aria-label={`Crtež modela: ${model.name}`} data-testid="custom-model-thumb">
      <g transform="scale(1,-1)" style={{ pointerEvents: 'none' }}>
        {parts.length === 0 && <rect x={0} y={0} width={model.widthMm} height={model.heightMm} fill="none" stroke="#94a3b8" strokeDasharray="6 5" vectorEffect="non-scaling-stroke" />}
        {parts.map((r) => <PartSvg key={r.part.id} part={r.part} shape={r.shape} hex={r.hex} />)}
      </g>
    </svg>
  );
}

/**
 * Minijatura kapije kakva je u crtanju: crtež krila (sa šarkama i bravom koji su na crtežu) između stubova, na tlu. Isto što i „2D“ u crtanju
 * modela, ne računski crtež iz projekta (koji može drugačije da rasporedi prečke).
 */
export function GateDrawingThumb({ model, materials }: { model: CustomModel; materials: Material[] }) {
  const parts = useMemo(() => resolveParts(model, materials), [model, materials]);
  const postHex = useMemo(() => colorHex(model.color), [model.color]);
  const dims = [0, 1].map((k) => ({ w: model.gate?.posts?.[k]?.widthMm ?? 120, h: model.gate?.posts?.[k]?.heightMm ?? model.heightMm + GATE_POST_EXTRA_MM }));
  const posts = [{ x: -dims[0].w, w: dims[0].w, h: dims[0].h }, { x: model.widthMm, w: dims[1].w, h: dims[1].h }];
  let x0 = -dims[0].w; let y0 = 0; let x1 = model.widthMm + dims[1].w; let y1 = Math.max(dims[0].h, dims[1].h, model.heightMm);
  for (const r of parts) { const b = partBounds(r.part, r.shape); x0 = Math.min(x0, b.x0); y0 = Math.min(y0, b.y0); x1 = Math.max(x1, b.x1); y1 = Math.max(y1, b.y1); }
  const m = Math.max(x1 - x0, y1 - y0) * 0.05;
  return (
    <svg viewBox={`${x0 - m} ${-y1 - m} ${x1 - x0 + 2 * m} ${y1 - y0 + 2 * m}`} className="w-full h-full" preserveAspectRatio="xMidYMid meet" role="img" aria-label={`Crtež kapije: ${model.name}`} data-testid="gate-drawing-thumb">
      <g transform="scale(1,-1)" style={{ pointerEvents: 'none' }}>
        {posts.map((q, i) => <rect key={i} x={q.x} y={0} width={q.w} height={q.h} fill={postHex} stroke="#1f2937" strokeWidth={1} vectorEffect="non-scaling-stroke" />)}
        {parts.map((r) => <PartSvg key={r.part.id} part={r.part} shape={r.shape} hex={r.hex} />)}
        <line x1={x0 - m} y1={0} x2={x1 + m} y2={0} stroke="#64748b" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
      </g>
    </svg>
  );
}
