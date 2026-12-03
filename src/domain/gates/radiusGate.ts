import type { SlidingSpec } from './slidingAssembly';

/**
 * Radijus klizna kapija: krilo je podeljeno na više platana spojenih šarkama, svako platno ima svoja dva točkića, a podna šina je
 * prava preko otvora pa se na zadatoj meri lomi u luk zadatog radijusa (ka dvorištu). Pri otvaranju platna redom prelaze sa pravog
 * dela šine na luk, pa krilo ne traži prostor pored otvora u produžetku ograde, nego se savija uz ogradu u dvorištu.
 *
 * Kapija je klizna kapija na donjoj šini (`Gate.sliding`, oslonac „ground_rail“) sa dodatnim podacima `SlidingSpec.radius`; ostali
 * okov (vođica, prihvatnik, ručka, zasun, motor) je isti kao kod klizne kapije.
 *
 * Lokalne ose kao kod kliznog sklopa: X raste ka strani otvaranja (X = 0 je prednja ivica zatvorenog krila), a Z ovde raste ka
 * dvorištu (u 3D prikazu je to −Z). Položaj na šini se meri dužinom duž šine (s): na pravom delu s = X.
 */
export interface RadiusSpec {
  /** broj platana (2–10) */
  panels: number;
  /** radijus luka šine (mm, osa šine) */
  radiusMm: number;
  /** mesto loma šine: X od prednje ivice zatvorenog krila do početka luka; bez vrednosti 150 mm iza kraja zatvorenog krila */
  bendAtMm?: number;
  /** ugao luka šine (stepeni, 15–180) */
  angleDeg: number;
  /** razmak između platana na mestu šarki (mm) */
  gapMm: number;
  /** broj šarki po spoju dva platna; bez vrednosti 3 za platno više od 1500 mm, inače 2 */
  hingesPerJoint?: number;
}

export const RADIUS_LIMITS = { panels: [2, 10], radiusMm: [400, 20000], angleDeg: [15, 180], gapMm: [0, 300] } as const;

/** polazni broj platana: oko 1,1 m po platnu, najmanje 2 */
export const defaultPanels = (W: number): number => Math.min(10, Math.max(2, Math.ceil(W / 1100)));

export function defaultRadius(W: number): RadiusSpec {
  return { panels: defaultPanels(W), radiusMm: 1500, angleDeg: 90, gapMm: 30 };
}

const clampN = (v: number, [lo, hi]: readonly [number, number]): number => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo));

/** podaci radijus kapije sa granicama (zaštita od praznih i pogrešnih vrednosti) */
export function radiusOf(r: RadiusSpec, W: number): Required<Omit<RadiusSpec, 'hingesPerJoint'>> & { hingesPerJoint?: number } {
  return {
    panels: Math.round(clampN(r.panels, RADIUS_LIMITS.panels)),
    radiusMm: clampN(r.radiusMm, RADIUS_LIMITS.radiusMm),
    bendAtMm: typeof r.bendAtMm === 'number' && Number.isFinite(r.bendAtMm) ? Math.max(0, r.bendAtMm) : W + 150,
    angleDeg: clampN(r.angleDeg, RADIUS_LIMITS.angleDeg),
    gapMm: clampN(r.gapMm, RADIUS_LIMITS.gapMm),
    hingesPerJoint: r.hingesPerJoint,
  };
}

export const isRadius = (s: Pick<SlidingSpec, 'radius'> | undefined | null): boolean => Boolean(s?.radius);

/** širina jednog platna (sva platna su iste širine) */
export const panelWidthOf = (r: RadiusSpec, W: number): number => {
  const q = radiusOf(r, W);
  return Math.max(50, (W - (q.panels - 1) * q.gapMm) / q.panels);
};
/** širine svih platana (za krojnu listu krila: svako platno je jedno krilo modela) */
export const panelWidths = (r: RadiusSpec, W: number): number[] => Array.from({ length: radiusOf(r, W).panels }, () => panelWidthOf(r, W));
/** X početka (prednje ivice) svakog platna u zatvorenom položaju */
export const panelStarts = (r: RadiusSpec, W: number): number[] => { const w = panelWidthOf(r, W); const g = radiusOf(r, W).gapMm; return panelWidths(r, W).map((_, i) => i * (w + g)); };
/** odstojanje točkića od ivice platna (mm) */
export const wheelInset = (panelW: number): number => Math.round(Math.min(150, Math.max(40, panelW * 0.12)));
/** šarki po spoju dva platna */
export const hingesPerJointOf = (r: RadiusSpec, leafH: number): number => (typeof r.hingesPerJoint === 'number' && r.hingesPerJoint > 0 ? Math.round(r.hingesPerJoint) : leafH > 1500 ? 3 : 2);

/* ---------------- šina: pravi deo, luk, produžetak ---------------- */

export interface RailPath {
  /** početak šine (X, ispred prednje ivice krila) */
  start: number;
  /** početak luka (s = X) */
  bend: number;
  R: number;
  /** ugao luka (rad) */
  theta: number;
  /** kraj luka (dužina duž šine) */
  arcEnd: number;
}
export interface PathPoint { x: number; z: number; dx: number; dz: number }

export function railPath(r: RadiusSpec, W: number, start: number): RailPath {
  const q = radiusOf(r, W);
  const theta = (q.angleDeg * Math.PI) / 180;
  return { start, bend: q.bendAtMm, R: q.radiusMm, theta, arcEnd: q.bendAtMm + q.radiusMm * theta };
}

/** tačka šine na dužini s (posle luka šina ide pravo u pravcu kraja luka) */
export function pathPoint(p: RailPath, s: number): PathPoint {
  if (s <= p.bend) return { x: s, z: 0, dx: 1, dz: 0 };
  if (s <= p.arcEnd) {
    const f = (s - p.bend) / p.R;
    return { x: p.bend + p.R * Math.sin(f), z: p.R * (1 - Math.cos(f)), dx: Math.cos(f), dz: Math.sin(f) };
  }
  const d = s - p.arcEnd;
  const c = Math.cos(p.theta); const n = Math.sin(p.theta);
  return { x: p.bend + p.R * n + d * c, z: p.R * (1 - c) + d * n, dx: c, dz: n };
}

const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

/** sledeća tačka na šini (dužina s) koja je od tačke na s0 udaljena tačno L vazdušnom linijom (tetiva) */
export function chordNext(p: RailPath, s0: number, L: number): number {
  if (L <= 0) return s0;
  const a = pathPoint(p, s0);
  let lo = s0; let hi = s0 + 2 * L;
  for (let k = 0; k < 8 && dist(pathPoint(p, hi), a) < L; k++) hi += 2 * L;
  for (let k = 0; k < 48; k++) { const m = (lo + hi) / 2; if (dist(pathPoint(p, m), a) < L) lo = m; else hi = m; }
  return (lo + hi) / 2;
}

/* ---------------- položaj platana ---------------- */

export interface PanelPose {
  /** prednja i zadnja ivica platna (lokalno X, Z) */
  front: { x: number; z: number };
  back: { x: number; z: number };
  /** pravac platna od prednje ka zadnjoj ivici (jedinični) */
  dir: { x: number; z: number };
  /** centri točkića (na šini) */
  wheels: { x: number; z: number }[];
  /** dužine duž šine prednjeg i zadnjeg točkića */
  sWheels: [number, number];
}

/** Položaj svih platana kad je prednja ivica krila pomerena za `shift` duž šine (0 = zatvoreno, hod = otvoreno). */
export function panelPoses(r: RadiusSpec, W: number, path: RailPath, shift: number): PanelPose[] {
  const q = radiusOf(r, W);
  const w = panelWidthOf(r, W);
  const ins = wheelInset(w);
  const out: PanelPose[] = [];
  let sA = shift + ins;
  for (let i = 0; i < q.panels; i++) {
    const A = pathPoint(path, sA);
    const sB = chordNext(path, sA, w - 2 * ins);
    const B = pathPoint(path, sB);
    const L = Math.max(1e-6, dist(A, B));
    const dir = { x: (B.x - A.x) / L, z: (B.z - A.z) / L };
    out.push({ front: { x: A.x - dir.x * ins, z: A.z - dir.z * ins }, back: { x: B.x + dir.x * ins, z: B.z + dir.z * ins }, dir, wheels: [{ x: A.x, z: A.z }, { x: B.x, z: B.z }], sWheels: [sA, sB] });
    sA = chordNext(path, sB, 2 * ins + q.gapMm);
  }
  return out;
}

/** Šina sa dužinama delova: pravi deo, luk (koliko se koristi) i produžetak posle luka. Kraj šine je iza zadnjeg točkića na punom hodu. */
export interface RailLayout extends RailPath {
  /** kraj šine (dužina duž šine) */
  end: number;
  straight: number;
  arc: number;
  tail: number;
  total: number;
}
export const RAIL_END_MARGIN = 200;
export function railLayout(r: RadiusSpec, W: number, start: number, travel: number): RailLayout {
  const path = railPath(r, W, start);
  const open = panelPoses(r, W, path, travel);
  const last = open[open.length - 1]?.sWheels[1] ?? W;
  const end = Math.max(path.bend, last + RAIL_END_MARGIN);
  const straight = Math.max(0, path.bend - start);
  const arc = Math.max(0, Math.min(end, path.arcEnd) - path.bend);
  const tail = Math.max(0, end - path.arcEnd);
  return { ...path, end, straight, arc, tail, total: straight + arc + tail };
}

/** Tačke šine (lokalno X, Z) od početka do kraja, za crtež odozgo i 3D prikaz. */
export function railPoints(l: RailLayout, step = 60): { x: number; z: number }[] {
  const pts: { x: number; z: number }[] = [{ x: l.start, z: 0 }, { x: l.bend, z: 0 }];
  const arcTo = Math.min(l.end, l.arcEnd);
  const n = Math.max(2, Math.ceil((arcTo - l.bend) / step));
  for (let i = 1; i <= n && arcTo > l.bend; i++) { const p = pathPoint(l, l.bend + ((arcTo - l.bend) * i) / n); pts.push({ x: p.x, z: p.z }); }
  if (l.end > l.arcEnd) { const p = pathPoint(l, l.end); pts.push({ x: p.x, z: p.z }); }
  return pts;
}

/** strelica luka (mm): koliko sredina tetive između točkića odstupa od luka šine */
export const sagitta = (R: number, chord: number): number => (chord >= 2 * R ? R : R - Math.sqrt(R * R - (chord / 2) ** 2));

/** Granice otvorene kapije u osnovi: najdalje duž ograde (X) i u dvorište (Z), za proveru prostora. */
export function openFootprint(r: RadiusSpec, W: number, path: RailPath, travel: number): { maxX: number; maxZ: number } {
  const poses = panelPoses(r, W, path, travel);
  let maxX = 0; let maxZ = 0;
  for (const p of poses) for (const q of [p.front, p.back]) { maxX = Math.max(maxX, q.x); maxZ = Math.max(maxZ, q.z); }
  return { maxX, maxZ };
}
