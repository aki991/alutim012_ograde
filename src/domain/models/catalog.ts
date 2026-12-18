import panelMeta from '../../assets/panels/meta.json';
import { RAL_CHART } from '../../data/ralChart';
import { WOOD_DECORS, type WoodGroup } from '../../data/drvo-dekori';
import type { FenceModelId, FenceParams, Finish, GateType, PostType, MountingType } from './types';

export interface RalColor {
  key: string; name: string; hex: string;
  /** drvo dekor: grupa na karti, svetliji i tamniji ton i šifra folije (kad je potvrđena) */
  wood?: { group: WoodGroup; light: string; dark: string; renolit?: string };
}

/** Jedine boje u aplikaciji: RAL boje sa RAL ton karte (slika karte koju koristi radionica). */
export const COLOR_CHART: RalColor[] = RAL_CHART.map(([code, hex]) => ({ key: `RAL ${code}`, name: `RAL ${code}`, hex }));
export const RAL_COLORS: RalColor[] = COLOR_CHART;
/** Drvo dekori (src/data/drvo-dekori.ts): biraju se na karti boja kao i RAL boje; ključ je „Dekor <naziv>“, npr. „Dekor Orah“. */
export const WOOD_COLORS: RalColor[] = WOOD_DECORS.map((d) => ({ key: `Dekor ${d.name}`, name: d.name, hex: d.hex, wood: { group: d.group, light: d.light, dark: d.dark, renolit: d.renolit } }));
export const isWoodColor = (key: string): boolean => !!colorInfo(key)?.wood;
const WOOD_BY_HEX = new Map<string, RalColor>(WOOD_COLORS.map((c) => [c.hex.toUpperCase(), c]));
/** drvo dekor po tonu boje: prikazi koji dobijaju samo boju (3D materijali) prepoznaju dekor i crtaju šaru */
export const woodColorByHex = (hex: string): RalColor | undefined => WOOD_BY_HEX.get(hex.toUpperCase());

/** RAL boje koje zamenjuju stare nazive (bela, inox, dekor drvo): koriste ih početne boje modela i izgled stubova. */
export const WHITE_COLOR = 'RAL 9003';
export const INOX_COLOR = 'RAL 9006';
export const DEKOR_COLOR = 'RAL 8011';
/** Stari ključevi boja iz ranijih verzija: sačuvani projekti se pri učitavanju prebacuju na RAL boju. */
export const LEGACY_COLORS: Readonly<Record<string, string>> = { BELA: WHITE_COLOR, INOX: INOX_COLOR, 'DEKOR ORAH': DEKOR_COLOR };
export const normalizeColorKey = (key: string): string => LEGACY_COLORS[key] ?? key;

const COLOR_INDEX = new Map<string, RalColor>([...COLOR_CHART, ...WOOD_COLORS].map((c) => [c.key, c]));
export const colorInfo = (key: string): RalColor | undefined => COLOR_INDEX.get(normalizeColorKey(key));

export const colorHex = (key: string): string => (key.startsWith('#') ? key : colorInfo(key)?.hex ?? '#383E42');

/** Boje za brzi izbor kad korisnik nije birao svoje (pet najčešćih). */
export const DEFAULT_FAVORITE_COLORS: readonly string[] = ['RAL 7016', 'RAL 9005', 'RAL 9016', 'RAL 8017', 'RAL 7035'];
export const FAVORITE_COLOR_COUNT = 5;

/** Završne obrade boje, redosledom prikaza. */
export const FINISHES: { id: Finish; label: string }[] = [{ id: 'mat', label: 'Mat' }, { id: 'sjaj', label: 'Sjaj' }, { id: 'struktura', label: 'Struktura' }];
export const FINISH_LABELS: Record<Finish, string> = { mat: 'mat', sjaj: 'sjaj', struktura: 'struktura' };

/** Boja za dokumente: RAL ključ i završna obrada (npr. „RAL 8022 mat"); posebna boja u heksa zapisu se navodi kao takva. */
export const colorText = (key: string, finish?: Finish): string => `${key.startsWith('#') ? `posebna ${key.toUpperCase()}` : normalizeColorKey(key)}${finish ? ` ${FINISH_LABELS[finish]}` : ''}`;

/** Svetla boja (bela, svetlosiva): na beloj pozadini se ne vidi, pa editor tada koristi sivu pozadinu. */
export function isLightColor(key: string): boolean {
  const m = /^#([0-9a-f]{6})$/i.exec(colorHex(key));
  if (!m) return false;
  const n = parseInt(m[1], 16);
  return (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255 > 0.8;
}

/** Da li projekat ima bar jedno polje ili kapiju svetle boje (tada je pozadina u editoru siva). */
export const hasLightFence = (items: ReadonlyArray<{ kind: string; color?: string }>): boolean => items.some((i) => i.kind !== 'opening' && i.color !== undefined && isLightColor(i.color));

/** Način crtanja ispune; isti opis koriste 2D, 3D i kalkulacija (vidi domain/geometry/infill.ts). */
export type InfillStyle = 'tubes' | 'hbars' | 'louver' | 'combo' | 'framed_vertical' | 'picket' | 'panel_lines' | 'rods' | 'glass_rail' | 'custom';

export interface FenceModelDef {
  id: FenceModelId;
  name: string;
  shortName: string;
  description: string;
  infill: string;
  material: string;
  /** Broj slike (src/assets/models/NN.webp) */
  image: string;
  style: InfillStyle;
  /** Podrazumevana boja (RAL ključ) koja odgovara slici modela */
  defaultColor: string;
  defaults: FenceParams;
  barLabel: string;
  gapLabel: string;
  /** naziv polja „debljina rama“ kad model ima drugačije značenje te mere (npr. širina U profila) */
  frameLabel?: string;
  /** veličina polja pri dodavanju (spoljna širina kao u panelu i visina), ako se razlikuje od opšte */
  defaultSize?: { widthMm: number; heightMm: number; /** širina je svetli otvor (sa U profilima), a ne spoljna mera sa stubovima */ clearWidth?: boolean };
  /** visina kapije pri dodavanju (bez vrednosti: kao ograda) */
  defaultGateHeightMm?: number;
  /** koliko stub viri iznad ograde pri dodavanju (bez vrednosti: opšte pravilo); 0 = stub je visine ograde */
  postExtraMm?: number;
  hasBars: boolean;
  /** Materijali u cenovniku */
  /** modeli sa prečkama: dozvoljen broj prečki (standardni broj je podrazumevan) */
  rods?: { min: number; max: number; default: number };
  materialId: string;
  railMaterialId?: string;
  accentMaterialId?: string;
  /** Nazivi delova za listu sečenja */
  parts: { main: string; rail?: string; accent?: string };
  /** ograda za terasu (rukohvat sa prečkama ili staklom): stranica „Modeli ograda za terase“, bez kapija; nema veze sa dvorišnim ogradama */
  terrace?: boolean;
  /** Terasna varijanta dvorišnog modela: povezana ispuna i sopstveni raspored terasnih stubova. */
  terraceSourceId?: string;
}

const model = (d: Omit<FenceModelDef, 'shortName'>): FenceModelDef => ({ shortName: d.name, ...d });

const MODEL_LIST: FenceModelDef[] = [
  model({
    id: 'h_narrow', name: 'Crna — uske horizontalne letvice', description: 'Kvadratne cevi 30×20 u bočnim U profilima 20×20', infill: 'Kvadratne cevi 30×20 u U profilima 20×20', material: 'Aluminijum',
    image: '01', style: 'tubes', defaultColor: 'RAL 9005', defaults: { barSizeMm: 30, gapMm: 15, frameMm: 20 }, barLabel: 'Visina kvadratne cevi', gapLabel: 'Razmak cevi', frameLabel: 'Širina U profila', hasBars: true,
    defaultSize: { widthMm: 400, heightMm: 600, clearWidth: true }, defaultGateHeightMm: 1400, postExtraMm: 0,
    materialId: 'mat_kv_30x20', railMaterialId: 'mat_u_20x20', parts: { main: 'Kvadratna cev 30×20', rail: 'U profil 20×20' },
  }),
  model({
    id: 'h_boards', name: 'Braon — široke horizontalne daske', description: 'Široke daske u izgledu drveta', infill: 'Široke horizontalne daske', material: 'Aluminijum sa dekorom drveta',
    image: '02', style: 'hbars', defaultColor: DEKOR_COLOR, defaults: { barSizeMm: 300, gapMm: 50, frameMm: 30 }, barLabel: 'Visina daske', gapLabel: 'Razmak dasaka', hasBars: true,
    materialId: 'mat_wpc_daska', parts: { main: 'Daska 300×20 (dekor drvo)' },
  }),
  model({
    id: 'h_combo', name: 'Braon — kombinovane horizontalne letvice', description: 'Široke i uske letvice naizmenično', infill: 'Naizmenične široke i uske letvice', material: 'Aluminijum',
    image: '03', style: 'combo', defaultColor: 'RAL 8017', defaults: { barSizeMm: 250, gapMm: 35, frameMm: 40 }, barLabel: 'Visina široke letvice', gapLabel: 'Razmak letvica', hasBars: true,
    materialId: 'mat_alu_panel', railMaterialId: 'mat_alu_profil', parts: { main: 'Široka letvica 250×20', rail: 'Uska letvica' },
  }),
  model({
    id: 'rail_black', name: 'Srebrni stubovi — crne prečke', description: 'Rukohvat i crne horizontalne prečke', infill: 'Rukohvat i horizontalne okrugle prečke', material: 'Aluminijum / inox',
    image: '04', style: 'rods', defaultColor: 'RAL 9005', defaults: { barSizeMm: 16, gapMm: 324, frameMm: 0, barCount: 4 }, barLabel: 'Debljina prečke', gapLabel: 'Razmak prečki', hasBars: true,
    rods: { min: 1, max: 12, default: 4 },
    materialId: 'mat_inox_cev', railMaterialId: 'mat_rukohvat', parts: { main: 'Prečka Ø16 (PEGA 2275/1)', rail: 'Rukohvat Ø50 (PEGA 04)' }, terrace: true,
  }),
  model({
    id: 'panel_lines', name: 'Antracit panel — srebrne linije', description: 'Pun panel sa srebrnim horizontalnim linijama', infill: 'Pun panel sa srebrnim spojevima', material: 'Aluminijum / inox',
    image: '05', style: 'panel_lines', defaultColor: 'RAL 7016', defaults: { barSizeMm: 300, gapMm: 30, frameMm: 30 }, barLabel: 'Visina segmenta panela', gapLabel: 'Debljina srebrne linije', hasBars: true,
    materialId: 'mat_alu_panel', accentMaterialId: 'mat_inox_traka', parts: { main: 'Segment panela 300×20', accent: 'Inox traka' },
  }),
  model({
    id: 'rail_inox', name: 'Inox — horizontalne prečke', description: 'Inox rukohvat i okrugle prečke', infill: 'Inox rukohvat i okrugle prečke', material: 'Nerđajući čelik',
    image: '06', style: 'rods', defaultColor: INOX_COLOR, defaults: { barSizeMm: 16, gapMm: 400, frameMm: 0, barCount: 4 }, barLabel: 'Prečnik prečke (P-1146)', gapLabel: 'Razmak prečki', hasBars: true,
    rods: { min: 1, max: 10, default: 4 }, defaultSize: { widthMm: 1000, heightMm: 1000 },
    materialId: 'mat_bts_p1146', railMaterialId: 'mat_bts_p1033', parts: { main: 'Prečka Ø16 (P-1146)', rail: 'Rukohvat Ø50 (P-1033)' }, terrace: true,
  }),
  model({
    id: 'picket_narrow', name: 'Bela — uske vertikalne letvice', description: 'Uske letvice sa zaobljenim vrhovima', infill: 'Uske vertikalne letvice, zaobljeni vrhovi', material: 'Aluminijum',
    image: '07', style: 'picket', defaultColor: 'RAL 9016', defaults: { barSizeMm: 110, gapMm: 40, frameMm: 30 }, barLabel: 'Širina letvice', gapLabel: 'Razmak letvica', hasBars: true,
    materialId: 'mat_alu_picket', railMaterialId: 'mat_alu_frame', parts: { main: 'Letvica 110×20 (zaobljena)', rail: 'Poprečni nosač' },
  }),
  model({
    id: 'louver_light', name: 'Svetlosiva — horizontalne žaluzine', description: 'Nagnute lamele bez razmaka', infill: 'Horizontalne žaluzine', material: 'Aluminijum',
    image: '08', style: 'louver', defaultColor: 'RAL 7035', defaults: { barSizeMm: 77, gapMm: 28, frameMm: 0 }, barLabel: 'Visina letvice (projekcija)', gapLabel: 'Razmak letvica', hasBars: true,
    materialId: 'mat_ek_kv000007', parts: { main: 'Letvica 80×20 (kutija)' },
  }),
  model({
    id: 'louver_dark', name: 'Antracit — horizontalne žaluzine', description: 'Nagnute lamele u antracit boji', infill: 'Horizontalne žaluzine', material: 'Aluminijum',
    image: '09', style: 'louver', defaultColor: 'RAL 7016', defaults: { barSizeMm: 140, gapMm: 12, frameMm: 40 }, barLabel: 'Visina lamele', gapLabel: 'Razmak lamela', hasBars: true,
    materialId: 'mat_alu_lamela', parts: { main: 'Lamela 140×20' },
  }),
  model({
    id: 'picket_brown', name: 'Braon — zaobljeni vrhovi', description: 'Široke letvice sa zaobljenim vrhovima', infill: 'Vertikalne letvice, zaobljeni vrhovi', material: 'Aluminijum',
    image: '10', style: 'picket', defaultColor: 'RAL 8017', defaults: { barSizeMm: 180, gapMm: 35, frameMm: 30 }, barLabel: 'Širina letvice', gapLabel: 'Razmak letvica', hasBars: true,
    materialId: 'mat_alu_picket', railMaterialId: 'mat_alu_frame', parts: { main: 'Letvica 180×20 (zaobljena)', rail: 'Poprečni nosač' },
  }),
  model({
    id: 'h_white', name: 'Bela — horizontalne letvice', description: 'Široke nagnute letvice sa svetlim prorezom', infill: 'Široke nagnute letvice sa prorezom', material: 'Aluminijum',
    image: '11', style: 'louver', defaultColor: 'RAL 9016', defaults: { barSizeMm: 220, gapMm: 50, frameMm: 40 }, barLabel: 'Visina letvice', gapLabel: 'Razmak letvica', hasBars: true,
    materialId: 'mat_alu_lamela', parts: { main: 'Letvica 220×20' },
  }),
  model({
    id: 'v_framed', name: 'Braon — vertikalna ispuna u ramu', description: 'Vertikalne letvice između gornjih i donje prečke', infill: 'Vertikalne letvice u pravougaonom ramu', material: 'Aluminijum',
    image: '12', style: 'framed_vertical', defaultColor: 'RAL 8017', defaults: { barSizeMm: 140, gapMm: 40, frameMm: 40 }, barLabel: 'Širina letvice', gapLabel: 'Razmak letvica', hasBars: true,
    materialId: 'mat_alu_vertical', railMaterialId: 'mat_alu_frame', parts: { main: 'Vertikalna letvica 140×20', rail: 'Poprečna prečka' },
  }),
  model({
    id: 'h_wide', name: 'Antracit — široke horizontalne letvice', description: 'Široke ravne letvice sa razmakom', infill: 'Široke horizontalne letvice', material: 'Aluminijum',
    image: '14', style: 'hbars', defaultColor: 'RAL 7016', defaults: { barSizeMm: 180, gapMm: 45, frameMm: 40 }, barLabel: 'Visina letvice', gapLabel: 'Razmak letvica', hasBars: true,
    materialId: 'mat_alu_panel', parts: { main: 'Letvica 180×20' },
  }),
];

export const FENCE_MODELS = Object.fromEntries(MODEL_LIST.map((m) => [m.id, m])) as Record<FenceModelId, FenceModelDef>;

export const FENCE_MODEL_LIST = MODEL_LIST;

/**
 * Ograde za terase (rukohvat sa prečkama ili staklom): nemaju kapije ni zasebne stubove iz kataloga; stubovi su deo same ograde.
 * Modeli iz kataloga sa oznakom `terrace` i ručno nacrtani modeli vrste „Ograda za terasu“ (vidi customRegistry).
 */
export const TERRACE_MODELS: readonly FenceModelId[] = MODEL_LIST.filter((m) => m.terrace).map((m) => m.id);
export const isTerraceModel = (id: FenceModelId): boolean => Boolean((FENCE_MODELS[id] as FenceModelDef | undefined)?.terrace);
/**
 * Originalni modeli dvorišnih ograda iz kataloga koje je korisnik obrisao (2026-11-17): ne postoje u aplikaciji — ne nude se ni na
 * jednoj stranici, ne vraćaju se („Vrati obrisane modele“) i ne mogu se izabrati. Umesto njih postoje dorađeni crteži korisnika (nacrtani
 * modeli sa `replaces`), koji su sada obični nacrtani modeli. Definicije ostaju samo u kodu, kao polazni crtež tih dorada i da stari
 * projekti i fajlovi koji ih pominju ne pucaju (preko `effectiveModelId` vode na dorađen crtež).
 */
export const REMOVED_MODELS: ReadonlySet<string> = new Set(['h_narrow', 'h_boards', 'h_combo', 'panel_lines', 'picket_narrow', 'louver_light', 'louver_dark', 'picket_brown', 'h_white', 'v_framed', 'h_wide']);
/** Modeli dvorišnih ograda iz kataloga (bez ograda za terase i bez obrisanih originala): stranica „Modeli ograda“. */
export const YARD_MODEL_LIST: readonly FenceModelDef[] = MODEL_LIST.filter((m) => !m.terrace && !REMOVED_MODELS.has(m.id));
export const TERRACE_MODEL_LIST: readonly FenceModelDef[] = MODEL_LIST.filter((m) => m.terrace);
export const TERRACE_NO_GATES = 'Ograde za terase nemaju kapije.';
export const MIXED_FAMILIES = 'Ograde za terase i ograde za dvorište ne mogu u isti projekat. Napravite poseban projekat.';
/** da li bi element modela `modelId` u projektu pomešao ograde za terase i dvorišne ograde */
export function mixesFamilies(project: { items: ReadonlyArray<ModelSource> }, modelId: FenceModelId): boolean {
  const terrace = isTerraceModel(modelId);
  return projectModelIds(project.items).some((m) => isTerraceModel(m) !== terrace);
}

/**
 * Od čega se ograda pravi (profili): podatak radnika ALU TIM-a prema fotografijama uzoraka. NIJE potvrđeno u cenovniku ni
 * u specifikaciji modela (šifre, debljina zida, spojevi); služi kao dokumentacija i podsetnik pri izradi.
 */
export interface ModelConstruction {
  /** vertikalni profili (stubovi/vođice sa strane polja) */
  vertical: string;
  /** horizontalni profili ispune */
  horizontal: string;
  note?: string;
}

const HORIZONTAL_BY_MODEL = 'zavisno od modela: 80×20, 20×20, 40×20 ili 60×20, ili kombinacija više profila (npr. 80×20 + 20×20)';
const VERTICAL_UMASK = 'U profil sa maskom 25×30 ili U profil 25×20';

export const MODEL_CONSTRUCTION: Partial<Record<FenceModelId, ModelConstruction>> = {
  h_narrow: { vertical: 'U profil 20×20×1,35 mm (dve bočne vođice, otvorene ka ispuni)', horizontal: 'Kvadratna cev 30×20×1 mm', note: 'Krajevi cevi ulaze u kanal U profila; mere zidova su usvojene i menjaju se u panelu.' },
  h_combo: { vertical: VERTICAL_UMASK, horizontal: HORIZONTAL_BY_MODEL, note: 'Široke i uske letvice naizmenično, od kombinacije više profila.' },
  panel_lines: { vertical: VERTICAL_UMASK, horizontal: HORIZONTAL_BY_MODEL },
  h_white: { vertical: VERTICAL_UMASK, horizontal: HORIZONTAL_BY_MODEL },
  louver_light: { vertical: 'U profil 60×28', horizontal: 'Kutijasti profil 80×20' },
  louver_dark: {
    vertical: 'U profil 60×28',
    horizontal: 'Kutijasti profil 80×20; uzorak tamnosive žaluzine sa Z profilom: U profil 60×28 i Z profil',
  },
};

export const constructionOf = (id: FenceModelId): ModelConstruction | undefined => MODEL_CONSTRUCTION[id];

/** Najveći broj prečki koji staje u visinu: prečke su na korak od dna, a poslednja je 200 mm ispod vrha. */
export function maxRods(modelId: FenceModelId, heightMm: number): number {
  const r = FENCE_MODELS[modelId].rods;
  return r ? Math.max(r.min, Math.min(r.max, Math.floor((heightMm - 200) / 100))) : 0;
}

/** Broj prečki elementa (null ako model nema izbor broja prečki). Broj bira korisnik; razmak prečki se računa iz visine. */
export function rodCountFor(modelId: FenceModelId, params: { barCount?: number }, heightMm: number): number | null {
  const r = FENCE_MODELS[modelId].rods;
  if (!r) return null;
  return Math.max(r.min, Math.min(maxRods(modelId, heightMm), Math.round(params.barCount ?? r.default)));
}

/**
 * Period ponavljanja horizontalnih letvica u mm (letvica + razmak; kod kombinovanih široka + uska + dva razmaka).
 * Ova mera je stalna: veća visina znači više letvica, a ne deblje letvice. null = model nema horizontalne letvice.
 */
export function panelPeriodMm(modelId: FenceModelId, p: { barSizeMm: number; gapMm: number } = FENCE_MODELS[modelId].defaults): number | null {
  const style = FENCE_MODELS[modelId].style;
  if (style === 'tubes' || style === 'hbars' || style === 'louver' || style === 'panel_lines') return p.barSizeMm + p.gapMm;
  if (style === 'combo') return p.barSizeMm + Math.max(15, Math.round(p.barSizeMm * 0.18)) + 2 * p.gapMm;
  return null;
}

/** Modeli sa srebrnim okruglim stubovima (rukohvat + prečke ili staklo). Ostali modeli prate boju elementa. */
const INOX_POST_MODELS: FenceModelId[] = ['rail_black', 'rail_inox'];

export interface PostStyle {
  color: string;
  round: boolean;
  /** koliko stub viri iznad ispune (mm) po modelu; undefined = opšte pravilo */
  extraMm?: number;
  /** koliko stub viri iznad ispune (udeo visine); null = podrazumevano */
  extraRatio: number | null;
}

/**
 * Izgled stuba uz element: srebrni okrugli stub uz ogradu sa rukohvatom (stub ide do rukohvata),
 * srebrni četvrtasti uz kapiju tog modela, a inače stub u boji elementa (dekor drveta → braon).
 */
export function postStyleFor(modelId: FenceModelId, color: string, isGate: boolean): PostStyle {
  if (INOX_POST_MODELS.includes(modelId)) return { color: INOX_COLOR, round: !isGate, extraRatio: isGate ? null : 0 };
  const art = panelArt(modelId, color);
  if (art) return { color: art.postHex ?? colorHex(color), round: false, extraRatio: art.postTopRatio };
  return { color: normalizeColorKey(color) === DEKOR_COLOR ? 'RAL 8017' : color, round: false, extraRatio: null, extraMm: FENCE_MODELS[modelId].postExtraMm };
}
/** Podaci o slici polja modela (izdvojenoj iz slike u katalogu): odnos strana, boja i visina stubova. */
export interface PanelArtMeta {
  aspect: number;
  /** koliko stub viri iznad polja (udeo visine polja) */
  postTopRatio: number;
  /** boja stuba u slici; null = stub nije u slici (prati boju elementa) */
  postHex: string | null;
  /** osnovna boja ispune u slici; 3D kapija se boji istom bojom da se slaže sa ogradom */
  bodyHex: string;
  /** razmak ponavljanja letvica kao udeo dužine polja po osi ponavljanja (visina; kod vertikalnih letvica širina); null = bez ponavljanja */
  pitchFrac?: number | null;
}
const PANEL_ART = panelMeta as Record<string, PanelArtMeta>;

/**
 * Prikaz polja po slici modela (2D i 3D izgledaju kao slika u katalogu). Važi dok element ima boju modela;
 * kad se boja promeni, polje se crta parametarski u izabranoj boji.
 */
export function panelArt(modelId: FenceModelId, color: string): (PanelArtMeta & { id: string; vertical: boolean }) | null {
  const def = FENCE_MODELS[modelId];
  if (color !== def.defaultColor || def.style === 'tubes') return null; // cevi u U profilima se uvek crtaju parametarski (razmak, dimenzije)
  const meta = PANEL_ART[def.image];
  return meta ? { ...meta, id: def.image, vertical: def.style === 'picket' || def.style === 'framed_vertical' } : null;
}

/**
 * Ograde sa rukohvatom (04, 06, 15): stubovi su deo slike modela. Crta se cela slika u tri dela: levi i desni deo
 * (stub sa stezaljkama, stalne širine) i srednji deo koji se razvlači. Koordinate su u pikselima slike modela.
 */
export interface RailBands {
  /** y (u pikselima slike) donje ivice rukohvata, donje ivice vrata stuba, ose gornje i donje prečke, ose srednje prečke (dva reda) i vrha podnožne ploče */
  railBot: number;
  neckBot: number;
  rodTop: number;
  rodBottom: number;
  midTop: number;
  midBottom: number;
  /** koliko piksela iznad i ispod ose prečke zauzima prečka sa stezaljkom */
  rodHalf: number;
  plateTop: number;
  /** mm po pikselu za delove stalne visine (rukohvat, vrat stuba, ploča) */
  fixedMmPerPx: number;
}

export interface RailArt {
  /** x ose levog i desnog stuba u slici */
  cL: number;
  cR: number;
  /** pola širine dela sa stubom (stub + stezaljke) */
  a: number;
  /** širina stuba u slici */
  postPx: number;
  imgW: number;
  imgH: number;
  /** ako postoji, slika se slaže od traka i podržava izbor broja prečki */
  bands?: RailBands;
  /** gornja ivica slike (piksel prvog neprozirnog reda) */
  top?: number;
}
const RAIL_ART: Record<string, RailArt> = {
  '04': { cL: 77, cR: 482, a: 21, postPx: 28, imgW: 560, imgH: 471, top: 7, bands: { railBot: 28, neckBot: 48, rodTop: 124, rodBottom: 421, midTop: 222, midBottom: 321, rodHalf: 10, plateTop: 446, fixedMmPerPx: 70 / 21 } },
  '15': { cL: 43, cR: 517, a: 40, postPx: 31, imgW: 560, imgH: 476 },
};
/** Širina cevnog stuba na crtežu (mm): stub Ø40 iz specifikacije */
export const RAIL_POST_MM = 40;

export function railArt(modelId: FenceModelId, color: string): (RailArt & { id: string }) | null {
  const def = FENCE_MODELS[modelId];
  const r = RAIL_ART[def.image];
  return r && color === def.defaultColor ? { ...r, id: def.image } : null;
}

/** Da li stub sa indeksom i crtaju susedna polja (deo slike modela sa rukohvatom). */
export function postDrawnByItems(items: ReadonlyArray<{ kind: string; modelId?: FenceModelId; infillModelId?: FenceModelId; color?: string }>, postIndex: number): boolean {
  return [items[postIndex - 1], items[postIndex]].some((it) => {
    if (!it || (it.kind !== 'fence' && it.kind !== 'gate')) return false;
    return railArt((it.kind === 'fence' ? it.modelId : it.infillModelId)!, it.color!) !== null;
  });
}

export interface RailBand { v0: number; v1: number; hMm: number }

/**
 * Trake slike ograde sa prečkama odozgo naniže za zadatu visinu i broj prečki. Rukohvat, vrat stuba, podnožna ploča i
 * deo oko svake prečke (prečka sa stezaljkom) imaju stalnu visinu, a samo cev stuba između njih se razvlači.
 * Ose prečki su na korak × 1…n od dna; poslednja je 200 mm ispod vrha.
 */
export function railBands(rail: RailArt, heightMm: number, n: number): RailBand[] | null {
  const bd = rail.bands;
  if (!bd || rail.top === undefined) return null;
  const pitch = (heightMm - 200) / n;
  const mm = bd.fixedMmPerPx;
  const half = bd.rodHalf;
  const railMm = (bd.railBot - rail.top) * mm;
  const neckMm = (bd.neckBot - bd.railBot) * mm;
  const halfMm = half * mm;
  const plateMm = (rail.imgH - 8 - bd.plateTop) * mm;
  const out: RailBand[] = [
    { v0: rail.top, v1: bd.railBot, hMm: railMm },
    { v0: bd.railBot, v1: bd.neckBot, hMm: neckMm },
    { v0: bd.midTop + half, v1: bd.midBottom - half, hMm: Math.max(2, 200 - railMm - neckMm - halfMm) }, // samo cev stuba (bez prečke)
  ];
  for (let k = 1; k <= n; k++) {
    out.push({ v0: bd.midTop - half, v1: bd.midTop, hMm: halfMm }); // prečka sa stezaljkom: gornja polovina
    out.push({ v0: bd.midTop, v1: bd.midTop + half, hMm: halfMm }); // donja polovina
    if (k < n) out.push({ v0: bd.midTop + half, v1: bd.midBottom - half, hMm: Math.max(2, pitch - 2 * halfMm) });
  }
  out.push({ v0: bd.midTop + half, v1: bd.midBottom - half, hMm: Math.max(2, pitch - halfMm - plateMm) });
  out.push({ v0: bd.plateTop, v1: rail.imgH - 8, hMm: plateMm });
  return out;
}

/** Levi stub polja već crta prethodno polje (ograda sa rukohvatom): zajednički stub se ne crta dvaput. */
export function leftPostShared(items: ReadonlyArray<{ kind: string; modelId?: FenceModelId; infillModelId?: FenceModelId; color?: string }>, index: number): boolean {
  const prev = items[index - 1];
  if (!prev || (prev.kind !== 'fence' && prev.kind !== 'gate')) return false;
  return railArt((prev.kind === 'fence' ? prev.modelId : prev.infillModelId)!, prev.color!) !== null;
}

/** Broj ponavljanja slike po širini: modeli sa vertikalnim letvicama ponavljaju uzorak umesto da razvlače letvice. */
export function panelTiles(art: { aspect: number; vertical: boolean }, widthMm: number, heightMm: number): number {
  return art.vertical ? Math.max(1, Math.round(widthMm / (heightMm * art.aspect) + 0.25)) : 1;
}

/** ugrađeni polazni model, samo kad stranica Modeli ograda ne daje nijedan */
export const DEFAULT_MODEL_ID: FenceModelId = 'h_narrow';

let defaultModelProvider: (() => FenceModelId | undefined) | null = null;
/** registar modela javlja prvi model sa stranice Modeli ograda (obrisani modeli se ne nude) */
export const setDefaultModelProvider = (fn: (() => FenceModelId | undefined) | null): void => { defaultModelProvider = fn; };
/**
 * Model koji se koristi kad nije zadat nijedan (nov projekat, element bez modela, vraćanje obrisanog modela): UVEK prvi model sa stranice
 * Modeli ograda, nikad model koji je obrisan sa te stranice. Tek ako stranica nema nijedan model, ugrađeni polazni model.
 */
export const defaultModelId = (): FenceModelId => defaultModelProvider?.() ?? DEFAULT_MODEL_ID;

let gateFenceResolver: ((gateInfillId: string, prevId?: string) => FenceModelId | undefined) | null = null;
/** registar javlja ogradu kojoj pripada moj tip kapije (infillModelId kapije sa tipom je ID tipa, a ne ograde) */
export const setGateFenceResolver = (fn: typeof gateFenceResolver): void => { gateFenceResolver = fn; };

type GateFenceSource = { infillModelId: FenceModelId; design?: { template?: { prev?: { infillModelId?: string } } } };
/**
 * Model ograde kapije. Kapija sa mojim tipom (npr. „Samonoseća · ručna“) je samo drugačije nacrtana kapija: njen model ograde je ograda
 * kojoj tip pripada, a ne sam tip. Obična kapija ima svoj model ograde.
 */
export const fenceModelOfGate = (g: GateFenceSource): FenceModelId => gateFenceResolver?.(g.infillModelId, g.design?.template?.prev?.infillModelId) ?? g.infillModelId;

type ModelSource = { kind: string; modelId?: FenceModelId; infillModelId?: FenceModelId; design?: GateFenceSource['design'] };

/** Model ograde elementa: polje → njegov model, kapija → ograda od koje je krilo (lučna kapija i prazan otvor nemaju model ograde). */
export function itemModelId(it: ModelSource): FenceModelId | null {
  if (it.kind === 'fence' && it.modelId) return it.modelId;
  if (it.kind === 'gate' && it.infillModelId && !String(it.infillModelId).startsWith('cm_arch_')) return fenceModelOfGate({ infillModelId: it.infillModelId, design: it.design });
  return null;
}

/** Svi modeli ograda u projektu, redom kojim se prvi put javljaju (projekat može da ima više modela ograda i kapija). */
export function projectModelIds(items: ReadonlyArray<ModelSource>): FenceModelId[] {
  const out: FenceModelId[] = [];
  for (const it of items) { const m = itemModelId(it); if (m && !out.includes(m)) out.push(m); }
  return out;
}

/** Model poslednjeg elementa sa modelom (nastavak rada u projektu: novi elementi su tog modela); null bez elemenata. */
export function lastModelId(items: ReadonlyArray<ModelSource>): FenceModelId | null {
  for (let i = items.length - 1; i >= 0; i--) { const m = itemModelId(items[i]); if (m) return m; }
  return null;
}

/**
 * Model ograde prvog elementa sa modelom; null za projekat bez elemenata. Projekat može da ima više modela (vidi projectModelIds):
 * ovo je samo prvi od njih (npr. za naziv ili sličicu projekta).
 */
export function projectModelId(items: ReadonlyArray<{ kind: string; modelId?: FenceModelId; infillModelId?: FenceModelId; design?: GateFenceSource['design'] }>): FenceModelId | null {
  for (const it of items) {
    if (it.kind === 'fence' && it.modelId) return it.modelId;
    // krilo lučne klizne kapije je model kapije, a ne ograde projekta
    if (it.kind === 'gate' && it.infillModelId && !String(it.infillModelId).startsWith('cm_arch_')) return fenceModelOfGate({ infillModelId: it.infillModelId, design: it.design });
  }
  return null;
}

/** Stari modeli (šema v1/v2) → najbliži novi model; koristi se pri migraciji i uvozu starih JSON fajlova. */
export const LEGACY_MODEL_MAP: Record<string, FenceModelId> = {
  // „Bela — široke vertikalne letvice“ (tarabica) je izbačena iz kataloga: stari projekti prelaze na uske vertikalne letvice
  tarabica: 'picket_narrow', horizontal: 'h_narrow', solid: 'panel_lines', vertical: 'v_framed', lamele: 'louver_dark', decor: 'panel_lines', glass: 'rail_inox',
  // model „Inox i staklo“ je izbačen iz kataloga: stari projekti prelaze na inox ogradu sa prečkama
  glass_inox: 'rail_inox',
};

export const GATE_LABELS: Record<GateType, string> = {
  pedestrian: 'Pešačka kapija',
  sliding: 'Klizna kapija',
  double: 'Dvokrilna kapija',
  single: 'Jednokrilna kapija',
};

export const GATE_DEFAULT_WIDTH: Record<GateType, number> = { pedestrian: 1000, sliding: 4000, double: 3500, single: 1500 };

export const POST_LABELS: Record<PostType, string> = {
  aluminium: 'Aluminijumski stub',
  concrete: 'Betonski stub',
  concrete_plinth: 'Betonski stub sa podnožjem',
  decorative: 'Dekorativni stub',
  gate: 'Stub kapije',
};

export const POST_SIZES = [80, 100, 120];

export const MOUNTING_LABELS: Record<MountingType, string> = {
  concrete_base: 'Na betonsku podlogu',
  wall: 'Na zid',
  embedded: 'Ugradnja u beton',
};

export const STATUS_LABELS = { nacrt: 'Nacrt', ponuda: 'Ponuda', u_izradi: 'U izradi', zavrseno: 'Završeno' } as const;

export const LOCK_LABELS = { standard: 'Standardna brava', cylinder: 'Sigurnosna brava sa cilindrom', electric: 'Elektro-brava' } as const;
export const HINGE_LABELS = { standard: 'Standardne šarke', hidden: 'Skrivene šarke', heavy: 'Pojačane šarke' } as const;
export const AUTOMATION_LABELS = { sliding_motor: 'Motor za kliznu kapiju', swing_arm: 'Motor sa krakom', underground: 'Podzemni motor' } as const;
