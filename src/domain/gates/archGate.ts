import type { CustomModel, CustomPart } from '../models/custom';
import { arcEta, arcGeom } from '../models/custom';
import { materialShape, sectionFace, type Section } from '../models/materialShape';
import type { Material } from '../models/types';

/**
 * Lučna klizna kapija (kontra luk): klizna kapija na donjoj šini čije krilo aplikacija sastavlja sama:
 *  - ram: donja prečka i dve bočne stranice od iste cevi (npr. 80×40, vidi se 80); bočne idu celom visinom, donja je između njih;
 *  - gornji luk: savijena cev (npr. 40×20) između bočnih stranica, ulegnuta na sredini za `sagMm` (kontra luk);
 *  - uspravne (npr. 80×20) od donje prečke do luka, gornji kraj sečen koso prema luku, na jednakom razmaku;
 *  - Γ vođica na strani stubova (krilo klizi sa strane dvorišta, pa je to strana ka ulici), celom dužinom krila: vodoravni krak
 *    (npr. 80×20 položen) naleže na ram i ide ka stubu, a uspravni krak (npr. 60×20) visi sa njegovog kraja i prolazi između valjaka
 *    gornje vođice na stubu, pa krilo klizi pravo iako je vrh u luku.
 * Okov (šina, točkići, vođica, prihvatnik, motor) je kao kod klizne kapije na šini (`Gate.sliding`, `SlidingSpec.arch`).
 *
 * Koordinate krila: x udesno od leve ivice krila (gledano sa ulice), y nagore od donje ivice rama, z ka ulici (+), kao u crtanju modela.
 */
export interface ArchGuideSpec {
  /** Γ vođica postoji (bez nje vođica hvata krilo kao kod obične klizne kapije) */
  on: boolean;
  /** vodoravni krak Γ (položen, naleže na zadnju stranu rama) */
  flangeMaterialId?: string;
  /** uspravni krak Γ (vodi se između valjaka) */
  legMaterialId?: string;
  /** gornja ivica Γ od donje ivice krila (mm); bez vrednosti 50 mm ispod najniže tačke luka */
  heightMm?: number;
}

export interface ArchSpec {
  /** dubina kontra luka: koliko je gornja ivica na sredini niža od krajeva (mm) */
  sagMm: number;
  /** ram: donja prečka i bočne stranice */
  frameMaterialId?: string;
  /** gornji luk: cev koja se savija */
  bentMaterialId?: string;
  /** uspravne između donje prečke i luka */
  picketMaterialId?: string;
  /** najveći razmak između uspravnih (mm); stvaran razmak je jednak i ne veći od ovog */
  picketGapMm: number;
  /** vidljiva strana preseka (gledano sa ulice): „wide“ = veća mera (80 od 80×40), „narrow“ = manja; bez vrednosti veća */
  frameFace?: 'wide' | 'narrow';
  bentFace?: 'wide' | 'narrow';
  picketFace?: 'wide' | 'narrow';
  guide: ArchGuideSpec;
}

export const ARCH_LIMITS = { sagMm: [0, 3000], picketGapMm: [0, 500], guideHeightMm: [0, 5000] } as const;

/** polazne mere preseka kad materijal nije izabran (prema skici majstora) */
export const ARCH_DEFAULT_TUBES = { frame: [80, 40], bent: [40, 20], picket: [80, 20], flange: [80, 20], leg: [60, 20] } as const;

export const defaultArch = (): ArchSpec => ({ sagMm: 300, picketGapMm: 40, guide: { on: true } });

export const isArch = (s: { arch?: ArchSpec } | undefined | null): boolean => Boolean(s?.arch);

/* ---------------- materijali ---------------- */

let MATS: Material[] = [];
/** materijali iz cenovnika (postavlja ih registar modela pri učitavanju) — za položaj vođice u sklopu, gde materijala nema */
export const setArchMaterials = (m: Material[]): void => { MATS = m; };

const sectionOf = (m: Material | undefined): Section | null => { if (!m) return null; const s = materialShape(m); return s.type === 'linear' && !s.section.round ? s.section : null; };

/** pravougaona cev iz cenovnika najbliža merama a × b (prvo tačna mera, pa najbliža kvadratna/pravougaona cev) */
export function pickTube(materials: Material[], a: number, b: number): Material | undefined {
  let best: Material | undefined; let bestD = Infinity;
  for (const m of materials) {
    // stubovi nisu cevi za krilo (i kad im se iz naziva ne vidi mera)
    if (m.category === 'stub' || /stub/i.test(m.name)) continue;
    const sh = materialShape(m);
    if (sh.type !== 'linear' || sh.section.round || sh.u) continue;
    const { w, h } = sh.section;
    const d = Math.min(Math.abs(w - a) + Math.abs(h - b), Math.abs(w - b) + Math.abs(h - a)) + (sh.group === 'kv' ? 0 : 1000);
    if (d < bestD) { bestD = d; best = m; }
  }
  return best;
}

/** materijali lučne kapije: izabrani, a dok nisu izabrani — cev iz cenovnika najbliža merama sa skice */
export function archMaterials(spec: ArchSpec, materials: Material[]): { frame?: Material; bent?: Material; picket?: Material; flange?: Material; leg?: Material } {
  const by = (id: string | undefined, d: readonly [number, number]) => (id ? materials.find((m) => m.id === id) : undefined) ?? pickTube(materials, d[0], d[1]);
  return {
    frame: by(spec.frameMaterialId, ARCH_DEFAULT_TUBES.frame), bent: by(spec.bentMaterialId, ARCH_DEFAULT_TUBES.bent), picket: by(spec.picketMaterialId, ARCH_DEFAULT_TUBES.picket),
    flange: by(spec.guide.flangeMaterialId, ARCH_DEFAULT_TUBES.flange), leg: by(spec.guide.legMaterialId, ARCH_DEFAULT_TUBES.leg),
  };
}

/** okretanje preseka tako da se spreda vidi veća (wide) ili manja (narrow) mera */
const rotFor = (s: Section, face: 'wide' | 'narrow'): 0 | 90 => ((s.w >= s.h) === (face === 'wide') ? 0 : 90);
const extent = (s: Section | null, rot: number, d: readonly [number, number], face: 'wide' | 'narrow') => {
  if (!s) { const wide = Math.max(d[0], d[1]); const nar = Math.min(d[0], d[1]); return face === 'wide' ? { face: wide, depth: nar } : { face: nar, depth: wide }; }
  const e = sectionFace(s, rot); return { face: e.face, depth: e.depth };
};

/* ---------------- krilo ---------------- */

export interface ArchLeaf {
  parts: CustomPart[];
  /** vidljiva širina rama (bočne) i visina donje prečke */
  frameFace: number;
  /** donja ivica luka na mestu x (mm od donje ivice krila) */
  under: (x: number) => number;
  /** najniža tačka donje ivice luka */
  minUnder: number;
  /** gornja ivica luka na sredini */
  topMid: number;
  pickets: { count: number; gapMm: number; faceMm: number };
  /** razvijena dužina savijene cevi (po sredini preseka) */
  arcLengthMm: number;
  /** Γ vođica: gornja ivica, uspravni krak (od–do po visini i po dubini) */
  guide: { top: number; legY0: number; legY1: number; legZ0: number; legZ1: number } | null;
  /** greške i upozorenja za podešavanja */
  issues: { level: 'error' | 'warn'; field: string; msg: string }[];
}

const r3 = (n: number) => Math.round(n * 1000) / 1000;
const fmt = (n: number) => `${String(Math.round(n * 10) / 10).replace('.', ',')} mm`;

/**
 * Krilo lučne kapije širine W i visine H (spoljne mere rama). Materijali bez izbora: najbliža cev iz cenovnika; bez cenovnika
 * (npr. položaj vođice u sklopu) mere sa skice. Delovi imaju stalne ID-eve (ar_…), pa se krojna lista i nalog ne menjaju bez potrebe.
 */
export function archLeaf(spec: ArchSpec, W: number, H: number, materials: Material[] = MATS): ArchLeaf {
  const mats = archMaterials(spec, materials);
  const issues: ArchLeaf['issues'] = [];
  const fFace = spec.frameFace ?? 'wide'; const bFace = spec.bentFace ?? 'wide'; const pFace = spec.picketFace ?? 'wide';
  const sF = sectionOf(mats.frame); const sB = sectionOf(mats.bent); const sP = sectionOf(mats.picket); const sFl = sectionOf(mats.flange); const sL = sectionOf(mats.leg);
  const rotF = sF ? rotFor(sF, fFace) : 0; const rotB = sB ? rotFor(sB, bFace) : 0; const rotP = sP ? rotFor(sP, pFace) : 0;
  const rotFl = sFl ? rotFor(sFl, 'narrow') : 0; const rotL = sL ? rotFor(sL, 'wide') : 0;
  const F = extent(sF, rotF, ARCH_DEFAULT_TUBES.frame, fFace); const B = extent(sB, rotB, ARCH_DEFAULT_TUBES.bent, bFace); const P = extent(sP, rotP, ARCH_DEFAULT_TUBES.picket, pFace);
  const Fl = extent(sFl, rotFl, ARCH_DEFAULT_TUBES.flange, 'narrow'); const L = extent(sL, rotL, ARCH_DEFAULT_TUBES.leg, 'wide');
  if (!mats.frame || !mats.bent || !mats.picket) issues.push({ level: 'error', field: 'arch.materials', msg: 'U cenovniku nema pravougaone cevi za ram, luk ili uspravne: dodajte cevi u cenovnik i izaberite ih.' });

  const parts: CustomPart[] = [];
  const base = { rot: 0, z: 0 } as const;
  // ram: bočne celom visinom, donja između njih (ravni rezovi, uspravne stoje na donjoj)
  const backZ = -F.depth / 2;
  if (mats.frame) {
    parts.push({ ...base, id: 'ar_l', materialId: mats.frame.id, rot: rotF, x: r3(F.face / 2), y: 0, lengthMm: r3(H), angleDeg: 90, roleName: 'Ram — bočne stranice' });
    parts.push({ ...base, id: 'ar_r', materialId: mats.frame.id, rot: rotF, x: r3(W - F.face / 2), y: 0, lengthMm: r3(H), angleDeg: 90, roleName: 'Ram — bočne stranice' });
    parts.push({ ...base, id: 'ar_b', materialId: mats.frame.id, rot: rotF, x: r3(F.face), y: r3(F.face / 2), lengthMm: r3(Math.max(10, W - 2 * F.face)), angleDeg: 0, roleName: 'Ram — donja prečka' });
  }
  // luk: tetiva između bočnih stranica, gornja ivica na krajevima u vrhu rama, na sredini niža za dubinu luka
  const c = Math.max(10, W - 2 * F.face);
  const maxSag = Math.max(0, H - F.face - B.face - 100);
  const sag = Math.min(Math.max(0, spec.sagMm || 0), maxSag);
  if ((spec.sagMm || 0) > maxSag + 0.5) issues.push({ level: 'error', field: 'arch.sagMm', msg: `Luk od ${fmt(spec.sagMm)} je predubok za krilo visine ${fmt(H)}: ispod luka mora da ostane bar 100 mm uspravnih, pa je najviše ${fmt(maxSag)}.` });
  const u1 = B.face / 2; const u0 = -B.face / 2;
  let arcSag: number | undefined; let axisY: number;
  if (sag > 0.5) {
    const rho1 = (c * c / 4 + sag * sag) / (2 * sag);
    const R = rho1 + u1;
    arcSag = -(R - Math.sqrt(Math.max(0, R * R - c * c / 4)));
    const g = arcGeom({ lengthMm: c, arcSagMm: arcSag })!;
    axisY = H - arcEta(g, 0, u1);
  } else axisY = H - u1;
  const arcPart: CustomPart = { ...base, id: 'ar_arc', materialId: mats.bent?.id ?? '', rot: rotB, x: r3(F.face), y: r3(axisY), lengthMm: r3(c), angleDeg: 0, z: r3(backZ + B.depth / 2), roleName: 'Gornji luk — savijena cev', ...(arcSag !== undefined ? { arcSagMm: r3(arcSag) } : {}) };
  if (mats.bent) parts.push(arcPart);
  const g = arcGeom(arcPart);
  const under = (x: number): number => (g ? arcPart.y + arcEta(g, Math.min(c, Math.max(0, x - F.face)), u0) : arcPart.y + u0);
  const minUnder = under(W / 2);
  const topMid = g ? arcPart.y + arcEta(g, c / 2, u1) : H;
  const um = 0;
  const arcLengthMm = g ? 2 * (g.R + g.sigma * um) * Math.asin(Math.min(1, c / (2 * (g.R + g.sigma * um)))) : c;

  // uspravne: jednak razmak (i do bočnih stranica), ne veći od zadatog; gornji kraj sečen koso prema donjoj ivici luka
  const span = Math.max(0, W - 2 * F.face);
  const gapMax = Math.max(0, spec.picketGapMm ?? 40);
  const n = P.face > 0 ? Math.max(1, Math.ceil((span - gapMax) / (P.face + gapMax) - 1e-9)) : 0;
  const gap = n > 0 ? (span - n * P.face) / (n + 1) : 0;
  if (n > 0 && gap < 0) issues.push({ level: 'error', field: 'arch.picketGapMm', msg: 'Uspravne ne staju između bočnih stranica.' });
  const pz = r3(backZ + P.depth / 2);
  if (mats.picket) for (let i = 0; i < n; i++) {
    const xa = F.face + gap + i * (P.face + gap); const xb = xa + P.face;
    const y0 = F.face;
    const ya = under(xa); const yb = under(xb);
    const top = Math.max(ya, yb);
    if (top - y0 < 20) continue;
    // u0 strana preseka je desna ivica (xb), u1 leva (xa): nagib reza k = (ya − yb) / širina
    const k = (ya - yb) / P.face;
    const cut = Math.abs(k) > 1e-6 ? { endCuts: [90, r3((Math.atan2(1, k) * 180) / Math.PI)] as [number, number] } : {};
    parts.push({ ...base, id: `ar_p${i + 1}`, materialId: mats.picket.id, rot: rotP, x: r3(xa + P.face / 2), y: r3(y0), lengthMm: r3(top - y0), angleDeg: 90, z: pz, roleName: 'Uspravne — gornji kraj koso prema luku', ...cut });
  }

  // Γ vođica: na strani stubova (+Z), celom dužinom krila; gornja ivica na zadatoj visini (bez nje 50 mm ispod najniže tačke luka).
  // Vodoravni krak naleže na lice rama i ide ka stubu, uspravni krak visi sa njegovog kraja: valjci vođice na stubu ga hvataju sa obe strane.
  let guide: ArchLeaf['guide'] = null;
  if (spec.guide.on) {
    const minTop = F.face + Fl.face + L.face;
    const top = spec.guide.heightMm ?? Math.max(minTop, Math.floor(minUnder - 50));
    const legY1 = top - Fl.face; const legY0 = legY1 - L.face;
    const frontZ = F.depth / 2; const flZ1 = frontZ + Fl.depth; const legZ1 = flZ1; const legZ0 = flZ1 - L.depth;
    if (mats.flange) parts.push({ ...base, id: 'ar_gf', materialId: mats.flange.id, rot: rotFl, x: 0, y: r3(top - Fl.face / 2), lengthMm: r3(W), angleDeg: 0, z: r3(frontZ + Fl.depth / 2), roleName: 'Γ vođica — vodoravni krak (naleže na ram)' });
    if (mats.leg) parts.push({ ...base, id: 'ar_gl', materialId: mats.leg.id, rot: rotL, x: 0, y: r3(legY0 + L.face / 2), lengthMm: r3(W), angleDeg: 0, z: r3(legZ0 + L.depth / 2), roleName: 'Γ vođica — uspravni krak (između valjaka)' });
    if (!mats.flange || !mats.leg) issues.push({ level: 'error', field: 'arch.guide', msg: 'U cenovniku nema cevi za Γ vođicu: izaberite materijal vodoravnog i uspravnog kraka.' });
    if (top > minUnder + 0.5) issues.push({ level: 'warn', field: 'arch.guide.heightMm', msg: `Γ vođica (gornja ivica ${fmt(top)}) je iznad najniže tačke luka (${fmt(minUnder)}): na sredini krila vidi se iznad luka. Spustite je na najviše ${fmt(Math.floor(minUnder))}.` });
    if (legY0 < F.face - 0.5) issues.push({ level: 'error', field: 'arch.guide.heightMm', msg: `Uspravni krak Γ vođice ide ispod vrha donje prečke rama (${fmt(F.face)}): podignite Γ na najmanje ${fmt(minTop)}.` });
    guide = { top, legY0, legY1, legZ0, legZ1 };
  }
  return { parts, frameFace: F.face, under, minUnder, topMid, pickets: { count: n, gapMm: gap, faceMm: P.face }, arcLengthMm, guide, issues };
}

/** krilo lučne kapije kao nacrtan model zadate mere (za crtanje modela, projekat i krojnu listu) */
export function archModelAt(m: CustomModel, widthMm: number, heightMm: number, materials: Material[] = MATS): CustomModel {
  if (!m.arch) return m;
  return { ...m, widthMm, heightMm, parts: archLeaf(m.arch, widthMm, heightMm, materials).parts };
}

/** položaj uspravnog kraka Γ vođice za gornju vođicu sklopa (y od donje ivice krila); null kad Γ nema */
export function archGuideBand(spec: ArchSpec, W: number, H: number): { y0: number; y1: number } | null {
  const l = archLeaf(spec, W, H);
  return l.guide ? { y0: l.guide.legY0, y1: l.guide.legY1 } : null;
}

/** ključ podešavanja krila (za ID automatskog modela kapije u projektu) */
export function archKey(spec: ArchSpec): string {
  const s = JSON.stringify([spec.sagMm, spec.frameMaterialId ?? '', spec.bentMaterialId ?? '', spec.picketMaterialId ?? '', spec.picketGapMm, spec.frameFace ?? '', spec.bentFace ?? '', spec.picketFace ?? '', spec.guide.on, spec.guide.flangeMaterialId ?? '', spec.guide.legMaterialId ?? '', spec.guide.heightMm ?? '']);
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  return h.toString(36);
}
export const archModelId = (spec: ArchSpec): string => `cm_arch_${archKey(spec)}`;
/** krilo sa polaznim podešavanjima, samo za sličice (registar ga dodaje sam) */
export const ARCH_PREVIEW_ID = 'cm_arch_preview';
