import type { CustomModel, CustomPart } from '../models/custom';
import { arcGeom } from '../models/custom';
import { materialShape, sectionFace, type Section } from '../models/materialShape';
import type { Material } from '../models/types';
import { capOn, picketCapMaterial, vLayoutInfo } from '../models/vbars';

/**
 * Lučna klizna kapija (kontra luk): klizna kapija na donjoj šini čije krilo aplikacija sastavlja sama, od tarabica modela ograde
 * koji to dozvoljava (`CustomModel.archGate`, npr. „Vertikalne tarabice 80×20“):
 *  - ram: donja prečka i dve bočne stranice od iste cevi (npr. 80×40, vidi se 80); bočne idu do vrha, sa čepom, donja je između njih;
 *  - tarabice modela (npr. 80×20 sa čepom) stoje na donjoj prečki; vrhovi (ravni, sa čepom) prate kontra luk — na sredini su niže za `sagMm`;
 *  - savijena cev (npr. 40×20) iza tarabica (strana dvorišta), celom dužinom krila, ispod vrhova tarabica za `picketOverMm`;
 *  - Γ vođica iza tarabica, celom dužinom krila: vodoravni krak (npr. 60×20) izlazi iz krila ka dvorištu, a na njegovom kraju je uspravni
 *    krak (npr. 80×20, paralelan sa krilom, ide nadole) koji prolazi između valjaka gornje vođice na posebnom stubu u dvorištu.
 * Glatke tarabice su okrenute ka ulici. Okov je kao kod klizne kapije na šini (`Gate.sliding`, `SlidingSpec.arch`).
 *
 * Koordinate krila: x udesno od leve ivice krila (gledano sa ulice), y nagore od donje ivice rama, z ka ulici (+), kao u crtanju modela.
 */
export interface ArchGuideSpec {
  /** Γ vođica postoji (bez nje vođica hvata krilo kao kod obične klizne kapije) */
  on: boolean;
  /** vodoravni krak Γ (izlazi iz krila ka dvorištu) */
  flangeMaterialId?: string;
  /** uspravni krak Γ (na kraju vodoravnog, paralelan sa krilom; vodi se između valjaka) */
  legMaterialId?: string;
  /** gornja ivica Γ od donje ivice krila (mm); bez vrednosti 50 mm ispod najniže tačke savijene cevi */
  heightMm?: number;
}

export interface ArchSpec {
  /** dubina kontra luka: koliko su vrhovi tarabica na sredini niži od krajeva (mm) */
  sagMm: number;
  /** ram: donja prečka i bočne stranice */
  frameMaterialId?: string;
  /** savijena cev iza tarabica */
  bentMaterialId?: string;
  /** model ograde čije su tarabice (tarabica, čep i razmak se uzimaju iz njega) */
  fenceModelId?: string;
  /** tarabica (iz modela ograde) */
  picketMaterialId?: string;
  /** čep tarabice (iz modela ograde); bez vrednosti čep iz cenovnika za širinu tarabice */
  capMaterialId?: string;
  /** razmak između tarabica (iz modela ograde); stvaran razmak je jednak i ne veći od ovog */
  picketGapMm: number;
  /** koliko tarabice idu iznad savijene cevi: od gornje ivice cevi do vrha tarabice, bez čepa (mm) */
  picketOverMm?: number;
  /** vidljiva strana preseka (gledano sa ulice): „wide“ = veća mera (80 od 80×40), „narrow“ = manja; bez vrednosti veća */
  frameFace?: 'wide' | 'narrow';
  bentFace?: 'wide' | 'narrow';
  picketFace?: 'wide' | 'narrow';
  guide: ArchGuideSpec;
}

export const ARCH_LIMITS = { sagMm: [0, 3000], picketGapMm: [0, 500], guideHeightMm: [0, 5000], picketOverMm: [0, 1000] } as const;
export const ARCH_PICKET_OVER = 80;

/** polazne mere preseka kad materijal nije izabran (prema kapiji iz radionice) */
export const ARCH_DEFAULT_TUBES = { frame: [80, 40], bent: [40, 20], picket: [80, 20], flange: [60, 20], leg: [80, 20] } as const;

/** polazna boja lučne kapije: bele tarabice (RAL 9016) */
export const ARCH_COLOR = 'RAL 9016';

export const defaultArch = (): ArchSpec => ({ sagMm: 300, picketGapMm: 40, picketOverMm: ARCH_PICKET_OVER, guide: { on: true } });

export const isArch = (s: { arch?: ArchSpec } | undefined | null): boolean => Boolean(s?.arch);

/** model ograde uz koji se nudi lučna klizna kapija (prekidač „Može lučna klizna kapija“ u crtanju modela) */
export const allowsArchGate = (m: Pick<CustomModel, 'kind' | 'archGate'> | undefined | null): boolean => Boolean(m && m.kind === 'fence' && m.archGate);

/** model ograde (ručno nacrtan ili dorađen katalog) sa prekidačem za lučnu kapiju; null ako ga nema ili nema prekidač */
export function archFenceOf(modelId: string | null | undefined, list: readonly CustomModel[] | undefined): CustomModel | null {
  if (!modelId || !list) return null;
  const m = list.find((x) => x.id === modelId && !x.draft) ?? list.find((x) => x.replaces === modelId && !x.draft);
  return m && allowsArchGate(m) ? m : null;
}

/** polazna podešavanja lučne kapije sa tarabicama zadatog modela ograde */
export function archSpecFor(fence: CustomModel | null, materials: Material[]): ArchSpec {
  const base = defaultArch();
  const p = fence ? archPicketsOf(fence, materials) : null;
  return p ? { ...base, ...p } : base;
}

/**
 * Tarabice modela ograde za lučnu kapiju: uspravna letvica sa čepom (materijal, čep, vidljiva strana) i razmak između letvica.
 * null kad model nema uspravnih letvica.
 */
export function archPicketsOf(model: CustomModel, materials: Material[]): Pick<ArchSpec, 'fenceModelId' | 'picketMaterialId' | 'capMaterialId' | 'picketGapMm' | 'picketFace'> | null {
  const byId = new Map(materials.map((m) => [m.id, m]));
  const vertical = (p: CustomPart) => { const a = ((p.angleDeg % 180) + 180) % 180; const m = byId.get(p.materialId); return Math.abs(a - 90) < 0.5 && !!m && materialShape(m).type === 'linear'; };
  const bars = model.parts.filter(vertical);
  if (!bars.length) return null;
  const withCap = bars.filter((b) => capOn(model, b, materials));
  // najčešća letvica (sa čepom, ako ih ima)
  const pool = withCap.length ? withCap : bars;
  const count = new Map<string, number>();
  for (const b of pool) count.set(b.materialId, (count.get(b.materialId) ?? 0) + 1);
  const matId = [...count.entries()].sort((a, b) => b[1] - a[1])[0][0];
  const bar = pool.find((b) => b.materialId === matId)!;
  const sh = materialShape(byId.get(matId)!);
  const e = sh.type === 'linear' ? sectionFace(sh.section, bar.rot) : null;
  const gap = vLayoutInfo(model, bar, materials)?.gap;
  const cap = capOn(model, bar, materials);
  return {
    fenceModelId: model.id, picketMaterialId: matId, ...(cap ? { capMaterialId: cap.materialId } : {}),
    picketGapMm: gap !== null && gap !== undefined && gap >= 0 ? Math.round(gap * 10) / 10 : 40,
    ...(e ? { picketFace: e.face >= e.depth ? 'wide' as const : 'narrow' as const } : {}),
  };
}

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

/** materijali lučne kapije: izabrani, a dok nisu izabrani — cev iz cenovnika najbliža merama sa skice (čep: za širinu tarabice) */
export function archMaterials(spec: ArchSpec, materials: Material[]): { frame?: Material; bent?: Material; picket?: Material; cap?: Material; flange?: Material; leg?: Material } {
  const by = (id: string | undefined, d: readonly [number, number]) => (id ? materials.find((m) => m.id === id) : undefined) ?? pickTube(materials, d[0], d[1]);
  const picket = by(spec.picketMaterialId, ARCH_DEFAULT_TUBES.picket);
  const ps = picket ? sectionOf(picket) : null;
  const pw = ps ? extent(ps, rotFor(ps, spec.picketFace ?? 'wide'), ARCH_DEFAULT_TUBES.picket, spec.picketFace ?? 'wide').face : ARCH_DEFAULT_TUBES.picket[0];
  const cap = (spec.capMaterialId ? materials.find((m) => m.id === spec.capMaterialId) : undefined) ?? picketCapMaterial(materials, pw) ?? undefined;
  return {
    frame: by(spec.frameMaterialId, ARCH_DEFAULT_TUBES.frame), bent: by(spec.bentMaterialId, ARCH_DEFAULT_TUBES.bent), picket, cap,
    flange: by(spec.guide.flangeMaterialId, ARCH_DEFAULT_TUBES.flange), leg: by(spec.guide.legMaterialId, ARCH_DEFAULT_TUBES.leg),
  };
}

/** okretanje preseka tako da se spreda vidi veća (wide) ili manja (narrow) mera */
function rotFor(s: Section, face: 'wide' | 'narrow'): 0 | 90 { return (s.w >= s.h) === (face === 'wide') ? 0 : 90; }
function extent(s: Section | null, rot: number, d: readonly [number, number], face: 'wide' | 'narrow') {
  if (!s) { const wide = Math.max(d[0], d[1]); const nar = Math.min(d[0], d[1]); return face === 'wide' ? { face: wide, depth: nar } : { face: nar, depth: wide }; }
  const e = sectionFace(s, rot); return { face: e.face, depth: e.depth };
}
/** visina čepa tarabice (okovratnik + kupola) */
function capHeight(m: Material | undefined): number {
  if (!m) return 0;
  const sh = materialShape(m);
  if (sh.type !== 'piece') return 0;
  let top = 0;
  for (const x of sh.solids) {
    const y = x.pos[1];
    // kvadar: pos je sredina; kupola i piramida: pos je osnova
    top = Math.max(top, x.prim === 'box' ? y + x.size[1] / 2 : x.prim === 'dome' || x.prim === 'pyr' ? y + x.h : y);
  }
  return top;
}

/* ---------------- krilo ---------------- */

export interface ArchLeaf {
  parts: CustomPart[];
  /** vidljiva širina rama (bočne) i visina donje prečke */
  frameFace: number;
  /** vrh tarabice (bez čepa) na mestu x (mm od donje ivice krila) */
  topAt: (x: number) => number;
  /** donja ivica savijene cevi na mestu x */
  under: (x: number) => number;
  /** najniža tačka donje ivice savijene cevi */
  minUnder: number;
  /** vrh tarabica na sredini (bez čepa) */
  topMid: number;
  /** vrh bočnih stranica (bez čepa) */
  sideTop: number;
  /** visina čepa (0 bez čepa) */
  capH: number;
  pickets: { count: number; gapMm: number; faceMm: number };
  /** razvijena dužina savijene cevi (po sredini preseka) */
  arcLengthMm: number;
  /** Γ vođica: gornja ivica, slobodan deo uspravnog kraka ispod vodoravnog (od–do po visini) i uspravni krak po dubini */
  guide: { top: number; legY0: number; legY1: number; legZ0: number; legZ1: number } | null;
  /** greške i upozorenja za podešavanja */
  issues: { level: 'error' | 'warn'; field: string; msg: string }[];
}

const r3 = (n: number) => Math.round(n * 1000) / 1000;
const fmt = (n: number) => `${String(Math.round(n * 10) / 10).replace('.', ',')} mm`;

/**
 * Krilo lučne kapije širine W i ukupne visine H (sa čepovima). Materijali bez izbora: najbliža cev iz cenovnika; bez cenovnika
 * (npr. položaj vođice u sklopu) mere sa skice. Delovi imaju stalne ID-eve (ar_…), pa se krojna lista i nalog ne menjaju bez potrebe.
 */
export function archLeaf(spec: ArchSpec, W: number, H: number, materials: Material[] = MATS): ArchLeaf {
  const mats = archMaterials(spec, materials);
  const issues: ArchLeaf['issues'] = [];
  const fFace = spec.frameFace ?? 'wide'; const bFace = spec.bentFace ?? 'wide'; const pFace = spec.picketFace ?? 'wide';
  const sF = sectionOf(mats.frame); const sB = sectionOf(mats.bent); const sP = sectionOf(mats.picket); const sFl = sectionOf(mats.flange); const sL = sectionOf(mats.leg);
  const rotF = sF ? rotFor(sF, fFace) : 0; const rotB = sB ? rotFor(sB, bFace) : 0; const rotP = sP ? rotFor(sP, pFace) : 0;
  // Γ: vodoravni krak leži (spreda se vidi tanja strana, izlazi iz krila veću meru), uspravni krak stoji (spreda se vidi veća mera)
  const rotFl = sFl ? rotFor(sFl, 'narrow') : 0; const rotL = sL ? rotFor(sL, 'wide') : 0;
  const F = extent(sF, rotF, ARCH_DEFAULT_TUBES.frame, fFace); const B = extent(sB, rotB, ARCH_DEFAULT_TUBES.bent, bFace); const P = extent(sP, rotP, ARCH_DEFAULT_TUBES.picket, pFace);
  const Fl = extent(sFl, rotFl, ARCH_DEFAULT_TUBES.flange, 'narrow'); const L = extent(sL, rotL, ARCH_DEFAULT_TUBES.leg, 'wide');
  if (!mats.frame || !mats.bent || !mats.picket) issues.push({ level: 'error', field: 'arch.materials', msg: 'U cenovniku nema pravougaone cevi za ram, savijenu cev ili tarabice: dodajte cevi u cenovnik i izaberite ih.' });
  const capH = capHeight(mats.cap);
  const over = Math.max(0, spec.picketOverMm ?? ARCH_PICKET_OVER);

  const parts: CustomPart[] = [];
  const base = { rot: 0, z: 0 } as const;
  // dubina: ram u sredini (z −d/2…d/2); tarabice poravnate sa zadnjom stranom rama (glatke ka ulici); savijena cev i Γ iza njih (dvorište)
  const backZ = -F.depth / 2;
  const sideTop = H - capH;
  if (mats.frame) {
    parts.push({ ...base, id: 'ar_l', materialId: mats.frame.id, rot: rotF, x: r3(F.face / 2), y: 0, lengthMm: r3(sideTop), angleDeg: 90, roleName: 'Ram — bočne stranice' });
    parts.push({ ...base, id: 'ar_r', materialId: mats.frame.id, rot: rotF, x: r3(W - F.face / 2), y: 0, lengthMm: r3(sideTop), angleDeg: 90, roleName: 'Ram — bočne stranice' });
    parts.push({ ...base, id: 'ar_b', materialId: mats.frame.id, rot: rotF, x: r3(F.face), y: r3(F.face / 2), lengthMm: r3(Math.max(10, W - 2 * F.face)), angleDeg: 0, roleName: 'Ram — donja prečka' });
    if (mats.cap) for (const [id, x] of [['ar_cl', F.face / 2], ['ar_cr', W - F.face / 2]] as const) parts.push({ ...base, id, materialId: mats.cap.id, x: r3(x), y: r3(sideTop), lengthMm: 0, angleDeg: 0, z: 0, roleName: 'Čep bočne stranice' });
  }
  // vrhovi tarabica: kružni luk kroz unutrašnje ivice bočnih stranica (na visini vrha bočnih) i sredinu krila (niže za dubinu luka)
  const c0 = Math.max(10, W - 2 * F.face);
  // luk vrhova se produžava do spoljnih ivica krila (savijena cev ide celom dužinom): poluprečnik ne sme biti manji od pola širine
  const sagGeo = (W - Math.sqrt(Math.max(0, W * W - c0 * c0))) / 2 - 1;
  const sagMax = Math.max(0, Math.min(sagGeo, sideTop - F.face - over - B.face - 100));
  const sag = Math.min(Math.max(0, spec.sagMm || 0), sagMax);
  if ((spec.sagMm || 0) > sagMax + 0.5) issues.push({ level: 'error', field: 'arch.sagMm', msg: `Luk od ${fmt(spec.sagMm)} je predubok za krilo visine ${fmt(H)}: ispod savijene cevi mora da ostane bar 100 mm tarabica, pa je najviše ${fmt(sagMax)}.` });
  const rho = sag > 0.5 ? (c0 * c0 / 4 + sag * sag) / (2 * sag) : Infinity;
  const yc = sideTop - sag + rho; // središte kruga vrhova (iznad krila)
  const topAt = (x: number): number => (Number.isFinite(rho) ? yc - Math.sqrt(Math.max(0, rho * rho - (x - W / 2) ** 2)) : sideTop);
  const topMid = topAt(W / 2);

  // savijena cev: celom dužinom krila, iza tarabica; gornja ivica je luk vrhova spušten za `over`
  const u1 = B.face / 2; const u0 = -B.face / 2;
  let arcSag: number | undefined; let axisY: number;
  if (Number.isFinite(rho)) {
    // ista kružnica kao vrhovi, spuštena za `over`: osa preseka je dalje od središta za pola cevi
    const R = rho + u1;
    const h = Math.sqrt(Math.max(0, R * R - W * W / 4));
    arcSag = -(R - h);
    axisY = yc - over - h;
  } else axisY = sideTop - over - u1;
  const arcPart: CustomPart = { ...base, id: 'ar_arc', materialId: mats.bent?.id ?? '', rot: rotB, x: 0, y: r3(axisY), lengthMm: r3(W), angleDeg: 0, z: r3(backZ - B.depth / 2), roleName: 'Savijena cev iza tarabica (luk)', ...(arcSag !== undefined ? { arcSagMm: r3(arcSag) } : {}) };
  if (mats.bent) parts.push(arcPart);
  const g = arcGeom(arcPart);
  const under = (x: number): number => {
    const dx = Math.min(W / 2, Math.abs(x - W / 2));
    return Number.isFinite(rho) ? yc - over - Math.sqrt(Math.max(0, (rho + B.face) ** 2 - dx * dx)) : arcPart.y + u0;
  };
  const minUnder = under(W / 2);
  const arcLengthMm = g ? 2 * g.R * Math.asin(Math.min(1, W / (2 * g.R))) : W;

  // tarabice: jednak razmak (i do bočnih stranica), ne veći od razmaka iz modela; stoje na donjoj prečki, ravan vrh na luku, čep na vrhu
  const span = Math.max(0, W - 2 * F.face);
  const gapMax = Math.max(0, spec.picketGapMm ?? 40);
  const n = P.face > 0 ? Math.max(1, Math.ceil((span - gapMax) / (P.face + gapMax) - 1e-9)) : 0;
  const gap = n > 0 ? (span - n * P.face) / (n + 1) : 0;
  if (n > 0 && gap < 0) issues.push({ level: 'error', field: 'arch.picketGapMm', msg: 'Tarabice ne staju između bočnih stranica.' });
  const pz = r3(backZ + P.depth / 2);
  if (mats.picket) for (let i = 0; i < n; i++) {
    const xc = F.face + gap + i * (P.face + gap) + P.face / 2;
    const top = topAt(xc);
    if (top - F.face < 20) continue;
    parts.push({ ...base, id: `ar_p${i + 1}`, materialId: mats.picket.id, rot: rotP, x: r3(xc), y: r3(F.face), lengthMm: r3(top - F.face), angleDeg: 90, z: pz, roleName: 'Tarabice — vrh prati luk' });
    if (mats.cap) parts.push({ ...base, id: `ar_c${i + 1}`, materialId: mats.cap.id, x: r3(xc), y: r3(top), lengthMm: 0, angleDeg: 0, z: pz, roleName: 'Čep tarabice' });
  }
  if (mats.picket && !mats.cap) issues.push({ level: 'warn', field: 'arch.materials', msg: 'U cenovniku nema čepa za tarabice: tarabice su bez čepa.' });

  // Γ vođica: iza tarabica, celom dužinom krila; vodoravni krak izlazi iz krila, uspravni je na njegovom kraju i ide nadole
  let guide: ArchLeaf['guide'] = null;
  if (spec.guide.on) {
    const minTop = F.face + L.face;
    const top = spec.guide.heightMm ?? Math.max(minTop, Math.floor(minUnder - 50));
    const legY1 = top - Fl.face; const legY0 = top - L.face; // slobodan deo uspravnog kraka (ispod vodoravnog), tu ga hvataju valjci
    const legZ1 = backZ - Fl.depth; const legZ0 = legZ1 - L.depth;
    if (mats.flange) parts.push({ ...base, id: 'ar_gf', materialId: mats.flange.id, rot: rotFl, x: 0, y: r3(top - Fl.face / 2), lengthMm: r3(W), angleDeg: 0, z: r3(backZ - Fl.depth / 2), roleName: 'Γ vođica — vodoravni krak (izlazi iz krila)' });
    if (mats.leg) parts.push({ ...base, id: 'ar_gl', materialId: mats.leg.id, rot: rotL, x: 0, y: r3(top - L.face / 2), lengthMm: r3(W), angleDeg: 0, z: r3((legZ0 + legZ1) / 2), roleName: 'Γ vođica — uspravni krak (između valjaka)' });
    if (!mats.flange || !mats.leg) issues.push({ level: 'error', field: 'arch.guide', msg: 'U cenovniku nema cevi za Γ vođicu: izaberite materijal vodoravnog i uspravnog kraka.' });
    if (L.face <= Fl.face + 0.5) issues.push({ level: 'error', field: 'arch.guide', msg: `Uspravni krak (${fmt(L.face)}) mora biti viši od vodoravnog (${fmt(Fl.face)}): valjci hvataju deo ispod vodoravnog kraka.` });
    if (top > minUnder + 0.5) issues.push({ level: 'warn', field: 'arch.guide.heightMm', msg: `Γ vođica (gornja ivica ${fmt(top)}) je iznad najniže tačke savijene cevi (${fmt(minUnder)}): na sredini krila udara u cev. Spustite je na najviše ${fmt(Math.floor(minUnder))}.` });
    if (legY0 < F.face - 0.5) issues.push({ level: 'error', field: 'arch.guide.heightMm', msg: `Uspravni krak Γ vođice ide ispod vrha donje prečke rama (${fmt(F.face)}): podignite Γ na najmanje ${fmt(minTop)}.` });
    guide = { top, legY0, legY1, legZ0, legZ1 };
  }
  return { parts, frameFace: F.face, topAt, under, minUnder, topMid, sideTop, capH, pickets: { count: n, gapMm: gap, faceMm: P.face }, arcLengthMm, guide, issues };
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
  const s = JSON.stringify([spec.sagMm, spec.frameMaterialId ?? '', spec.bentMaterialId ?? '', spec.picketMaterialId ?? '', spec.picketGapMm, spec.frameFace ?? '', spec.bentFace ?? '', spec.picketFace ?? '', spec.guide.on, spec.guide.flangeMaterialId ?? '', spec.guide.legMaterialId ?? '', spec.guide.heightMm ?? '', spec.capMaterialId ?? '', spec.fenceModelId ?? '', spec.picketOverMm ?? '']);
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  return h.toString(36);
}
export const archModelId = (spec: ArchSpec): string => `cm_arch_${archKey(spec)}`;
/** krilo sa polaznim podešavanjima, samo za sličice (registar ga dodaje sam) */
export const ARCH_PREVIEW_ID = 'cm_arch_preview';
