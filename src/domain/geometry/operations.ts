import { uid } from '../../utils/id';
import { FENCE_MODELS } from '../models/catalog';
import { applyPostRoles, createAddedPostSpacer, createPost, isAddedPost } from '../models/factories';
import { CONCRETE_POST_WIDTH_MM, PLINTH_DEFAULT_MM, type FenceModelId, FenceSection, type Finish, Gate, LayoutItem, Post, Project } from '../models/types';
import { widthRangeFor } from '../validation/limits';
import { computeLayout, fenceRuns, isHiddenPost, isSpacer, outerWidthMm, postHalfSum, sumModularWidths } from './layout';
import { withoutCornerCut } from '../models/cornerCut';

const touch = (p: Project): Project => ({ ...p, updatedAt: new Date().toISOString() });

export function indexOfItem(p: Project, id: string): number {
  return p.items.findIndex((i) => i.id === id);
}

/**
 * Broj prečki je isti na celoj ogradi: svi elementi istog modela sa prečkama dobijaju broj prečki izabranog elementa
 * (ili prvog postojećeg), pa jedna ograda nikad nema polja sa različitim brojem prečki.
 */
function syncRodCounts(p: Project, preferId?: string): Project {
  const withRods = p.items.filter((it): it is FenceSection => it.kind === 'fence' && !!FENCE_MODELS[it.modelId].rods);
  if (withRods.length < 2) return p;
  // svaki model sa prečkama posebno (projekat može da ima više modela)
  const counts = new Map<string, number>();
  for (const it of withRods) {
    if (counts.has(it.modelId) && it.id !== preferId) continue;
    counts.set(it.modelId, it.params.barCount ?? FENCE_MODELS[it.modelId].rods!.default);
  }
  let changed = false;
  const items = p.items.map((it) => {
    const count = it.kind === 'fence' ? counts.get(it.modelId) : undefined;
    if (it.kind !== 'fence' || count === undefined || it.params.barCount === count) return it;
    changed = true;
    return { ...it, params: { ...it.params, barCount: count } };
  });
  return changed ? { ...p, items } : p;
}

export function insertItem(p: Project, item: LayoutItem, index: number): Project {
  const at = Math.max(0, Math.min(index, p.items.length));
  const items = [...p.items];
  items.splice(at, 0, item);
  let posts = [...p.posts];
  if (p.items.length === 0) {
    // prvi element: dva granična stuba (prazan projekat nema nijedan)
    const mk = () => createPost({ heightMm: p.settings.defaultHeightMm + 200, color: p.settings.defaultColor });
    posts = [mk(), mk()];
    return touch(applyPostRoles({ ...p, items, posts }));
  }
  const existing = p.items.find((it) => it.kind === 'fence' && !!FENCE_MODELS[it.modelId].rods)?.id;
  const template = p.posts[Math.min(at, p.posts.length - 1)] ?? createPost();
  posts.splice(at, 0, createPost({ type: template.type === 'gate' ? 'aluminium' : template.type, widthMm: template.custom ? template.widthMm : Math.min(template.widthMm, 100), heightMm: template.heightMm, color: template.color, mounting: template.mounting, plinthMm: template.plinthMm, custom: template.custom, round: template.round, capTop: template.capTop, capBottom: template.capBottom, capTopMaterialId: template.capTopMaterialId, capBottomMaterialId: template.capBottomMaterialId }));
  return touch(applyPostRoles(syncRodCounts({ ...p, items, posts }, existing)));
}

export function removeItem(p: Project, id: string): Project {
  const i = indexOfItem(p, id);
  if (i < 0) return p;
  const items = p.items.filter((x) => x.id !== id);
  const posts = [...p.posts];
  if (items.length === 0) posts.splice(0);
  else posts.splice(i < p.items.length - 1 ? i : i + 1, 1);
  return touch(applyPostRoles({ ...p, items, posts }));
}

/** Pomera element na novi indeks (u nizu nakon izvlačenja). Podaci elemenata se ne menjaju. */
export function moveItem(p: Project, id: string, toIndex: number): Project {
  const from = indexOfItem(p, id);
  if (from < 0) return p;
  const items = [...p.items];
  const [it] = items.splice(from, 1);
  const to = Math.max(0, Math.min(toIndex, items.length));
  if (to === from) return p;
  items.splice(to, 0, it);
  return touch(applyPostRoles({ ...p, items }));
}

export function moveItemBy(p: Project, id: string, delta: -1 | 1): Project {
  const i = indexOfItem(p, id);
  if (i < 0) return p;
  const to = i + delta;
  if (to < 0 || to >= p.items.length) return p;
  return moveItem(p, id, to);
}

export function swapItems(p: Project, idA: string, idB: string): Project {
  const a = indexOfItem(p, idA);
  const b = indexOfItem(p, idB);
  if (a < 0 || b < 0 || a === b) return p;
  const items = [...p.items];
  [items[a], items[b]] = [items[b], items[a]];
  return touch(applyPostRoles({ ...p, items }));
}

export function duplicateItem(p: Project, id: string): { project: Project; newId: string | null } {
  const i = indexOfItem(p, id);
  if (i < 0) return { project: p, newId: null };
  const src = p.items[i];
  // kopija ne preuzima odsečen ugao: kosina je samo na kraju ograde
  const copy = { ...src, id: uid(src.kind), ...('params' in src ? { params: withoutCornerCut({ ...src.params }) } : {}) } as LayoutItem;
  return { project: insertItem(p, copy, i + 1), newId: copy.id };
}

export function updateItem(p: Project, id: string, patch: Partial<FenceSection> | Partial<Gate> | { widthMm?: number; heightMm?: number; bendDeg?: number }): Project {
  const items = p.items.map((it) => (it.id === id ? ({ ...it, ...patch } as LayoutItem) : it));
  return touch(applyPostRoles({ ...p, items }));
}

/**
 * Stubovi sa obe strane elementa: `removed: true` ih izostavlja (platno bez stubova), `false` ih vraća.
 * Stub uz kapiju se nikad ne izostavlja: kapija visi na stubu.
 */
export function setItemPostsRemoved(p: Project, id: string, removed: boolean): Project {
  const i = indexOfItem(p, id);
  if (i < 0) return p;
  const nextToGate = (k: number) => p.items[k - 1]?.kind === 'gate' || p.items[k]?.kind === 'gate';
  const posts = p.posts.map((post, k) => {
    if (k !== i && k !== i + 1) return post;
    if (removed) return nextToGate(k) ? post : { ...post, removed: true };
    return post.removed ? { ...post, removed: false } : post;
  });
  return { ...p, posts };
}

export type PostSide = 'left' | 'right';

/** Koliko je stubova korisnik dodao uz element sa leve i desne strane (stubovi jedan do drugog). */
export function addedPostsBeside(p: Project, id: string): { left: number; right: number } {
  const i = indexOfItem(p, id);
  if (i < 0) return { left: 0, right: 0 };
  let left = 0; let right = 0;
  for (let k = i - 1; k >= 0 && isSpacer(p.items[k]); k--) if (isAddedPost(p.items[k])) left++;
  for (let k = i + 1; k < p.items.length && isSpacer(p.items[k]); k++) if (isAddedPost(p.items[k])) right++;
  return { left, right };
}

/** zaključana ukupna dužina: ostala platna se prilagođavaju dodatom ili uklonjenom stubu; ako ne mogu, vraća se razlog */
function refillAfterPosts(prev: Project, q: Project): { project: Project; problem: string | null } {
  if (!isTotalLocked(q)) return { project: q, problem: null };
  const res = autoFillToFixedTotal(q, q.settings.fillStrategy, q.items.filter(isSpacer).map((it) => it.id));
  return res.remainingMm === 0 ? { project: res.project, problem: null }
    : { project: prev, problem: `ukupna dužina je zaključana, a platna ne mogu da se prilagode stubu (${res.reason ?? 'granice širine'}). Otključajte ukupnu dužinu ili neko platno.` };
}

/**
 * Dodaje stub uz element, levo ili desno, odmah pored postojećeg stuba (stubovi se dodiruju). Može više puta: svaki novi stub
 * odmiče element za još jednu debljinu stuba. Novi stub je isti kao stub pored koga stoji; ulazi u sastavnicu, krojnu listu i nalog.
 */
export function addPostBeside(p: Project, id: string, side: PostSide): { project: Project; problem: string | null } {
  const i = indexOfItem(p, id);
  if (i < 0) return { project: p, problem: null };
  const k = side === 'left' ? i : i + 1; // mesto razmaknika; novi stub je njegov desni stub
  const items = [...p.items.slice(0, k), createAddedPostSpacer(), ...p.items.slice(k)];
  const posts = [...p.posts.slice(0, k + 1), { ...p.posts[k], id: uid('post'), turnDeg: undefined }, ...p.posts.slice(k + 1)];
  return refillAfterPosts(p, touch(applyPostRoles({ ...p, items, posts })));
}

/** Uklanja poslednji dodati stub uz element sa date strane (onaj najbliži elementu). */
export function removePostBeside(p: Project, id: string, side: PostSide): { project: Project; problem: string | null } {
  const i = indexOfItem(p, id);
  if (i < 0) return { project: p, problem: null };
  let k = -1;
  if (side === 'left') { for (let j = i - 1; j >= 0 && isSpacer(p.items[j]); j--) if (isAddedPost(p.items[j])) { k = j; break; } }
  else { for (let j = i + 1; j < p.items.length && isSpacer(p.items[j]); j++) if (isAddedPost(p.items[j])) { k = j; break; } }
  if (k < 0) return { project: p, problem: null };
  // razmaknik k stoji između stubova k i k+1; uklanja se stub bliži elementu
  const drop = side === 'left' ? k + 1 : k;
  const items = p.items.filter((_, j) => j !== k);
  const posts = p.posts.filter((_, j) => j !== drop);
  return refillAfterPosts(p, touch(applyPostRoles({ ...p, items, posts })));
}

/** Zadaje spoljnu (zauzetu) dužinu elementa: osa–osa se računa oduzimanjem polovina susednih stubova. */
export function setOuterWidth(p: Project, id: string, outerMm: number): Project {
  const i = indexOfItem(p, id);
  if (i < 0) return p;
  const q = updateItem(p, id, { widthMm: Math.max(1, Math.round(outerMm - postHalfSum(p, i))) });
  // zaključana ukupna dužina: ostala (nezaključana) platna se sama prilagođavaju; ako ne mogu, ništa se ne menja
  if (!isTotalLocked(q)) return q;
  const res = autoFillToFixedTotal(q, q.settings.fillStrategy, [id]);
  return res.remainingMm === 0 ? res.project : p;
}

/**
 * Zadaje istu širinu svim navedenim elementima: svetlu (platno između stubića) ili spoljnu (sa stubićima). Svakom elementu se mera osa–osa
 * menja za razliku do zadate širine, pa stubići ostaju kakvi jesu. Zaključana ukupna dužina se popunjava ostalim slobodnim platnima;
 * kad to ne može, ili širina nekog elementa izlazi iz granica, ništa se ne menja i vraća se razlog.
 */
export function setItemsWidth(p: Project, ids: string[], mm: number, mode: 'clear' | 'outer'): { project: Project; problem: string | null } {
  const laid = computeLayout(p);
  const targets = new Set(ids);
  let problem: string | null = null;
  const items = p.items.map((it, i) => {
    if (!targets.has(it.id)) return it;
    const cur = mode === 'clear' ? laid.items[i].clearWidth : outerWidthMm(p, i);
    const widthMm = Math.max(1, Math.round(it.widthMm + mm - cur));
    const r = widthRangeFor(it);
    if (!problem && (widthMm < r.min || widthMm > r.max)) problem = `širina ${i + 1}. elementa bi izašla iz dozvoljenih granica (${r.min}–${r.max} mm osa–osa).`;
    return { ...it, widthMm } as LayoutItem;
  });
  if (problem) return { project: p, problem };
  const q = touch(applyPostRoles({ ...p, items }));
  if (!isTotalLocked(q)) return { project: q, problem: null };
  const res = autoFillToFixedTotal(q, q.settings.fillStrategy, ids);
  return res.remainingMm === 0 ? { project: res.project, problem: null }
    : { project: p, problem: `ukupna dužina je zaključana, a ostala platna ne mogu da popune razliku (${res.reason ?? 'granice širine'}). Otključajte ukupnu dužinu ili neko platno.` };
}

/** Ukupna dužina je zaključana (režim „Fiksna"): zbir mera osa–osa je zadata vrednost. */
export const isTotalLocked = (p: Project): boolean => p.settings.totalMode === 'fixed';

/**
 * Zašto zadata spoljna širina platna ne može da se primeni dok je ukupna dužina zaključana (ostala platna ne mogu da popune
 * razliku); null kad može. Bez zaključane dužine uvek može.
 */
export function widthChangeProblem(p: Project, id: string, outerMm: number): string | null {
  if (!isTotalLocked(p)) return null;
  const i = indexOfItem(p, id);
  if (i < 0) return null;
  const q = updateItem(p, id, { widthMm: Math.max(1, Math.round(outerMm - postHalfSum(p, i))) });
  const res = autoFillToFixedTotal(q, q.settings.fillStrategy, [id]);
  if (res.remainingMm === 0) return null;
  const free = q.items.filter((it) => it.id !== id && it.kind !== 'gate' && !(it.kind === 'opening' && it.bendDeg !== undefined) && !('widthLocked' in it && it.widthLocked));
  return free.length === 0
    ? 'ukupna dužina je zaključana, a nijedno drugo platno nije slobodno da se prilagodi (ostala su zaključana). Otključajte neko platno ili ukupnu dužinu.'
    : `ukupna dužina je zaključana, a ostala platna ne mogu da popune razliku (${res.reason ?? 'granice širine'}). Otključajte ukupnu dužinu ili neko platno.`;
}

/** Zaključava ili otključava ukupnu dužinu; pri zaključavanju zadata dužina je trenutni zbir mera osa–osa. */
export function setTotalLock(p: Project, locked: boolean): Project {
  if (locked === isTotalLocked(p)) return p;
  return touch({ ...p, settings: { ...p.settings, totalMode: locked ? 'fixed' : 'auto', fixedTotalMm: locked ? sumModularWidths(p.items) : p.settings.fixedTotalMm } });
}

/** Zaključava ili otključava širinu jednog platna (polja ograde ili otvora). */
export function setItemWidthLock(p: Project, id: string, locked: boolean): Project {
  const items = p.items.map((it) => (it.id === id && (it.kind === 'fence' || it.kind === 'opening') ? ({ ...it, widthLocked: locked || undefined } as LayoutItem) : it));
  return touch({ ...p, items });
}

/**
 * Širina podnožja polja. Šire podnožje proširuje i ogradu (spoljna širina polja postaje širina podnožja), pa se susedni elementi
 * pomeraju i podnožje nikad ne prelazi preko stuba, drugog podnožja ni ograde. Kraće podnožje je centrirano ispod polja.
 */
export function setPlinthWidth(p: Project, id: string, widthMm: number): Project {
  const i = indexOfItem(p, id);
  const it = p.items[i];
  if (!it || it.kind !== 'fence') return p;
  const outer = Math.round(outerWidthMm(p, i));
  // podrazumevana dužina podnožja (sa stubovima i rozetnama), bez ručno zadate širine
  const free = computeLayout({ items: p.items.map((x) => (x.id === id && x.kind === 'fence' ? { ...x, plinthWidthMm: undefined } : x)), posts: p.posts }).items[i];
  const span = Math.round(free.plinthX1 - free.plinthX0);
  const w = Math.max(100, Math.round(widthMm));
  if (w >= span) {
    const maxOuter = widthRangeFor(it).max + postHalfSum(p, i);
    const q = w > span ? setOuterWidth(p, id, Math.min(outer + (w - span), maxOuter)) : p;
    return updateItem(q, id, { plinthWidthMm: undefined });
  }
  return updateItem(p, id, { plinthWidthMm: w });
}

/** Betonsko podnožje svih ograda (ili njegovo uklanjanje). */
export function setAllPlinths(p: Project, on: boolean): Project {
  if (!on) return removeItemPlinths(p, p.items.filter((it) => it.kind === 'fence').map((it) => it.id));
  const items = p.items.map((it) => (it.kind === 'fence' ? { ...it, plinthMm: it.plinthMm ?? PLINTH_DEFAULT_MM } : it));
  return touch(applyPostRoles({ ...p, items }));
}

/**
 * Ograde bez podnožja. Podnožje ograde dolazi iz nje same ili iz betonskih stubova sa podnožjem uz nju, pa se uklanjaju oba:
 * stubovi uz nju postaju obični betonski. Ako je isti stub uz susednu ogradu koja nema svoje podnožje (već ga ima samo od stuba),
 * ta ograda zadržava podnožje kao svoje, da se ne promeni bez znanja korisnika.
 */
export function removeItemPlinths(p: Project, itemIds: string[]): Project {
  const ids = new Set(itemIds);
  let q: Project = { ...p, items: p.items.map((it) => (ids.has(it.id) && it.kind === 'fence' ? { ...it, plinthMm: undefined, plinthWidthMm: undefined } : it)) as LayoutItem[] };
  p.posts.forEach((post, pi) => {
    if (post.type !== 'concrete_plinth') return;
    const left = p.items[pi - 1]; const right = p.items[pi];
    const touches = [left, right].some((it) => it && ids.has(it.id) && it.kind === 'fence');
    if (!touches) return;
    const mm = post.plinthMm ?? PLINTH_DEFAULT_MM;
    // susedna ograda koja ostaje: podnožje koje je imala samo od ovog stuba postaje njeno
    const keep = [left, right].filter((it): it is FenceSection => !!it && it.kind === 'fence' && !ids.has(it.id) && (it.plinthMm ?? 0) === 0);
    if (keep.length) q = { ...q, items: q.items.map((it) => (keep.some((k) => k.id === it.id) ? { ...it, plinthMm: mm } : it)) as LayoutItem[] };
    q = { ...q, posts: q.posts.map((x) => (x.id === post.id ? { ...x, type: 'concrete', custom: true } : x)) };
  });
  return touch(applyPostRoles(q));
}

/** Visina podnožja ograde: ista za ogradu i betonske stubove sa podnožjem uz nju (jedna celina). */
export function setItemPlinthHeight(p: Project, itemId: string, mm: number): Project {
  const i = indexOfItem(p, itemId);
  if (i < 0) return p;
  const items = p.items.map((it) => (it.id === itemId && it.kind === 'fence' ? { ...it, plinthMm: mm } : it)) as LayoutItem[];
  const posts = p.posts.map((x, k) => ((k === i || k === i + 1) && x.type === 'concrete_plinth' ? { ...x, plinthMm: mm } : x));
  return touch(applyPostRoles({ ...p, items, posts }));
}

/**
 * Stubovi koji pripadaju kapiji sa svojim stubovima (sa strane koju kapija ima) postaju aluminijumski stub kapije ako su bili betonski:
 * betonski stub ostaje uz ogradu, a kapija dobija svoj aluminijumski. Stub koji je korisnik ručno podesio van betonskih tipova ne menja se.
 */
export function ownPostsToAluminium(p: Project, gateIds?: string[]): Project {
  const ids = gateIds ? new Set(gateIds) : null;
  const swap = new Set<string>();
  p.items.forEach((it, i) => {
    if (it.kind !== 'gate' || !it.ownPosts || (ids && !ids.has(it.id))) return;
    const sides: [number, boolean][] = [[i, !it.ownPostsSide || it.ownPostsSide === 'left'], [i + 1, !it.ownPostsSide || it.ownPostsSide === 'right']];
    sides.forEach(([pi, on]) => { const post = p.posts[pi]; if (on && post && (post.type === 'concrete' || post.type === 'concrete_plinth')) swap.add(post.id); });
  });
  if (!swap.size) return p;
  const posts = p.posts.map((x) => (swap.has(x.id) ? { ...x, type: 'aluminium' as const, custom: false, widthMm: 100, plinthMm: undefined, heightCustom: undefined } : x));
  return touch(applyPostRoles({ ...p, posts }));
}

/** Kapija (ili sve kapije) dobija svoje stubove (aluminijumske) ili zajednički stub sa susednim elementom. */
export function setGatesOwnPosts(p: Project, own: boolean, gateIds?: string[], side?: 'left' | 'right'): Project {
  const ids = gateIds ? new Set(gateIds) : null;
  const items = p.items.map((it) => (it.kind === 'gate' && (!ids || ids.has(it.id)) ? { ...it, ownPosts: own, ownPostsSide: own ? side : undefined } : it));
  return ownPostsToAluminium(touch(applyPostRoles({ ...p, items })), gateIds);
}

/** Sve kapije dobijaju svoje stubove (ili zajednički stub sa susednim elementom). */
export const setAllGatesOwnPosts = (p: Project, own: boolean): Project => setGatesOwnPosts(p, own);

export function updateItemParams(p: Project, id: string, patch: Partial<FenceSection['params']>): Project {
  const items = p.items.map((it) => (it.id === id && 'params' in it ? ({ ...it, params: { ...it.params, ...patch } } as LayoutItem) : it));
  return touch(patch.barCount !== undefined ? syncRodCounts({ ...p, items }, id) : { ...p, items });
}

/**
 * RL10: mere delova (rukohvat, stub, veza, prsten, stopa, nosači, prečke) i prečnik prečki važe za celu ogradu tog modela,
 * pa se menjaju na svim njenim poljima odjednom.
 */
export function setRl10Params(p: Project, patch: { rl10?: Partial<NonNullable<FenceSection['params']['rl10']>>; barSizeMm?: number }): Project {
  const items = p.items.map((it) => (it.kind === 'fence' && it.modelId === 'rail_inox'
    ? { ...it, params: { ...it.params, ...(patch.barSizeMm !== undefined ? { barSizeMm: patch.barSizeMm } : {}), ...(patch.rl10 ? { rl10: { ...(it.params.rl10 ?? {}), ...patch.rl10 } } : {}) } }
    : it));
  return touch(applyPostRoles({ ...p, items }));
}

/**
 * Uske horizontalne letvice (kvadratne cevi u U profilima): dubina i zid cevi, dubina i zid U profila i zazor važe za sva polja i
 * kapije tog modela. Visina cevi, razmak i širina U profila menjaju se kao ostale mere elementa (po elementu).
 */
export function setTubesParams(p: Project, patch: { hn?: Partial<NonNullable<FenceSection['params']['hn']>> }): Project {
  const items = p.items.map((it) => {
    const model = it.kind === 'fence' ? it.modelId : it.kind === 'gate' ? it.infillModelId : null;
    return model === 'h_narrow' && 'params' in it && patch.hn ? ({ ...it, params: { ...it.params, hn: { ...(it.params.hn ?? {}), ...patch.hn } } } as LayoutItem) : it;
  });
  return touch({ ...p, items });
}

/** Vraća podrazumevane mere delova (cevi i U profila) na svim poljima i kapijama modela uskih letvica. */
export function resetTubesParams(p: Project): Project {
  const items = p.items.map((it) => {
    const model = it.kind === 'fence' ? it.modelId : it.kind === 'gate' ? it.infillModelId : null;
    return model === 'h_narrow' && 'params' in it ? ({ ...it, params: { ...it.params, hn: undefined, ...FENCE_MODELS.h_narrow.defaults } } as LayoutItem) : it;
  });
  return touch({ ...p, items });
}

/** Vraća podrazumevane mere delova RL10 na svim poljima. */
export function resetRl10Params(p: Project): Project {
  const items = p.items.map((it) => (it.kind === 'fence' && it.modelId === 'rail_inox' ? { ...it, params: { ...it.params, rl10: undefined, barSizeMm: 16 } } : it));
  return touch({ ...p, items });
}

/** Menja model ispune; širina i ostalo ostaju, parametri se vraćaju na podrazumevane za novi model. */
export function changeModel(p: Project, id: string, modelId: FenceModelId): Project {
  const existing = p.items.find((it) => it.id !== id && it.kind === 'fence' && it.modelId === modelId && !!FENCE_MODELS[modelId].rods)?.id;
  const items = p.items.map((it) => {
    if (it.id !== id) return it;
    if (it.kind === 'fence') return { ...it, modelId, color: FENCE_MODELS[modelId].defaultColor, materialId: FENCE_MODELS[modelId].materialId, params: { ...FENCE_MODELS[modelId].defaults } };
    if (it.kind === 'gate') return { ...it, infillModelId: modelId, color: FENCE_MODELS[modelId].defaultColor, params: { ...FENCE_MODELS[modelId].defaults } };
    return it;
  });
  return touch(applyPostRoles(syncRodCounts({ ...p, items }, existing)));
}

/** Menja model svih ograda i kapija u projektu (svaki dobija boju i parametre novog modela). */
export function changeModelAll(p: Project, modelId: FenceModelId): Project {
  return changeModelOf(p, p.items.map((it) => it.id), modelId);
}

/** Menja model zadatih ograda i kapija (svaki dobija boju i parametre novog modela); ostali elementi zadržavaju svoj model. */
export function changeModelOf(p: Project, ids: readonly string[], modelId: FenceModelId): Project {
  const def = FENCE_MODELS[modelId];
  const set = new Set(ids);
  const items = p.items.map((it) => {
    if (!set.has(it.id)) return it;
    if (it.kind === 'fence') return { ...it, modelId, color: def.defaultColor, materialId: def.materialId, params: { ...def.defaults } };
    // lučna klizna kapija ima svoje krilo (luk, uspravne, Γ vođica): model ograde ga ne menja
    if (it.kind === 'gate' && it.sliding?.arch) return it;
    if (it.kind === 'gate') return { ...it, infillModelId: modelId, color: def.defaultColor, params: { ...def.defaults } };
    return it;
  });
  return touch(applyPostRoles({ ...p, items }));
}

export function changeColor(p: Project, id: string, color: string): Project {
  const items = p.items.map((it) => (it.id === id && it.kind !== 'opening' ? { ...it, color } : it));
  return touch(applyPostRoles({ ...p, items }));
}

/** Završna obrada boje jednog polja ili kapije; stubovi uz njega je preuzimaju (osim ručno menjanih). */
export function changeFinish(p: Project, id: string, finish: Finish | undefined): Project {
  const items = p.items.map((it) => (it.id === id && it.kind !== 'opening' ? { ...it, finish } : it));
  return touch(applyPostRoles({ ...p, items }));
}

/** Širi stub na podrazumevanu širinu betonskog stuba kada tip postane „concrete" a širina nije zadata. */
function withConcreteWidth(x: Post, patch: Partial<Post>): Post {
  if (patch.type === undefined || patch.widthMm !== undefined) return x;
  const toConcrete = patch.type === 'concrete' || patch.type === 'concrete_plinth';
  const wasConcrete = x.type === 'concrete' || x.type === 'concrete_plinth';
  if (toConcrete && !wasConcrete && x.widthMm < CONCRETE_POST_WIDTH_MM) return { ...x, widthMm: CONCRETE_POST_WIDTH_MM };
  // povratak sa betonskog na metalni stub vraća uobičajenu širinu
  if (!toConcrete && wasConcrete && x.widthMm >= CONCRETE_POST_WIDTH_MM) return { ...x, widthMm: patch.type === 'gate' ? 120 : 100 };
  return x;
}

/**
 * Širi (ili uži) stubovi ne troše susedna polja: svetli otvor svakog elementa ostaje isti, pa se razmak osa stubova menja za
 * razliku polovina širina stubova, a ukupna dužina raste (ili se smanjuje) za razliku širina stubova.
 */
function keepClearWidths(before: Project, after: Project): Project {
  if (before.items.length !== after.items.length || before.posts.length !== after.posts.length) return after;
  const eff = (q: Project, i: number) => (q.posts[i]?.removed || isHiddenPost(q.items, i) ? 0 : q.posts[i]?.widthMm ?? 0);
  let changed = false;
  const items = after.items.map((it, k) => {
    if (isSpacer(it)) return it;
    const d = (eff(after, k) - eff(before, k) + eff(after, k + 1) - eff(before, k + 1)) / 2;
    if (!d) return it;
    changed = true;
    return { ...it, widthMm: Math.max(1, it.widthMm + d) } as LayoutItem;
  });
  return changed ? { ...after, items } : after;
}

export function updatePost(p: Project, id: string, patch: Partial<Post>): Project {
  // samo promena ugla skretanja ne znači da je stub ručno prilagođen (automatika tipa i visine ostaje)
  const turnOnly = Object.keys(patch).every((k) => k === 'turnDeg' || k === 'capTop' || k === 'capBottom' || k === 'capTopMaterialId' || k === 'capBottomMaterialId');
  const posts = p.posts.map((x) => (x.id === id ? { ...withConcreteWidth(x, patch), ...patch, ...(turnOnly ? {} : { custom: true }), ...(patch.heightMm !== undefined ? { heightCustom: true } : {}) } : x));
  return touch(keepClearWidths(p, applyPostRoles({ ...p, posts })));
}

/** Zadaje stvarnu dužinu stuba, uz dodatak zbog podnožja ili gazišta iz obračuna crteža. */
export function setPostLengths(p: Project, ids: string[], lengthMm: number): Project {
  const selected = new Set(ids);
  const posts = computeLayout(p).posts.filter((lp) => selected.has(lp.post.id) && Math.abs(lp.lengthMm - lengthMm) > 0.01);
  return posts.reduce((project, lp) => updatePost(project, lp.post.id, {
    heightMm: lengthMm - (lp.lengthMm - lp.post.heightMm),
  }), p);
}

/**
 * „Osnovni stub“: stub se vraća kakav je bio pre prvog šablona (snimak u `basePost`). Stub bez snimka (šablon izabran pre ove
 * mogućnosti) postaje automatski stub kakav se postavlja uz ogradu: metalni, uobičajene širine, visina i boja prate ogradu.
 */
export function restoreBasePosts(p: Project, ids: string[]): Project {
  const posts = p.posts.map((x): Post => {
    if (!ids.includes(x.id)) return x;
    if (x.basePost) return { ...x.basePost, id: x.id, turnDeg: x.turnDeg };
    return createPost({ id: x.id, turnDeg: x.turnDeg, heightMm: x.heightMm, color: x.color, finish: x.finish });
  });
  return touch(keepClearWidths(p, applyPostRoles({ ...p, posts })));
}

/** Vraća automatsku visinu stubova (visina ograde + prepust, od vrha podnožja na kome stoje) umesto ručno zadate. */
export function resetPostHeights(p: Project, ids: string[]): Project {
  const posts = p.posts.map((x) => (ids.includes(x.id) ? { ...x, heightCustom: undefined } : x));
  return touch(applyPostRoles({ ...p, posts }));
}

/** Primenjuje tip stuba na izabrani stub ili na sve stubove. */
export function applyPostType(p: Project, type: Post['type'], id?: string): Project {
  const posts = p.posts.map((x) => {
    if (id ? x.id !== id : x.type === 'gate' && type !== 'gate' && type !== 'concrete' && type !== 'concrete_plinth') return x;
    return { ...withConcreteWidth(x, { type }), type, custom: true };
  });
  return touch(keepClearWidths(p, applyPostRoles({ ...p, posts })));
}

/** Oba stuba uz element postaju betonski (npr. kapija sa betonskim stubom). */
export function withConcretePosts(p: Project, itemId: string): Project {
  const i = indexOfItem(p, itemId);
  if (i < 0) return p;
  let q = p;
  for (const post of [p.posts[i], p.posts[i + 1]]) if (post) q = applyPostType(q, 'concrete', post.id);
  return q;
}

/** Visina svih polja ograde ili svih kapija (kota visine na crtežu); stubovi koje ne zadaje korisnik prate je sami. */
export function setHeightsOfKind(p: Project, kind: 'fence' | 'gate', heightMm: number): Project {
  const items = p.items.map((it) => (it.kind === kind ? { ...it, heightMm } : it)) as LayoutItem[];
  return touch(applyPostRoles({ ...p, items }));
}

/**
 * Visina svih stubova: ukupna visina od poda do vrha (kota „Stubovi H"). Visina stuba se zadaje iznad podnožja na kome stoji,
 * pa se od ukupne oduzima podnožje uz svaki stub; tako svi stubovi dobijaju isti vrh. Ručno zadate visine više ne prate ogradu.
 */
export function setAllPostHeights(p: Project, totalMm: number): Project {
  const lay = computeLayout(p);
  const posts = p.posts.map((x, i) => ({ ...x, heightMm: Math.round(totalMm - (lay.posts[i]?.levelMm ?? 0)), heightCustom: true }));
  return touch(applyPostRoles({ ...p, posts }));
}

export function setAllHeights(p: Project, heightMm: number): Project {
  const items = p.items.map((it) => ({ ...it, heightMm })) as LayoutItem[];
  return touch(applyPostRoles({ ...p, items, settings: { ...p.settings, defaultHeightMm: heightMm } }));
}

export function setAllColors(p: Project, color: string): Project {
  const items = p.items.map((it) => (it.kind === 'opening' ? it : { ...it, color })) as LayoutItem[];
  const posts = p.posts.map((x) => (x.custom ? x : { ...x, color }));
  return touch({ ...p, items, posts, settings: { ...p.settings, defaultColor: color } });
}

/** Završna obrada (mat / sjaj / struktura) svim poljima, kapijama i stubovima koje korisnik nije ručno menjao; undefined je briše. */
export function setAllFinishes(p: Project, finish: Finish | undefined): Project {
  const items = p.items.map((it) => (it.kind === 'opening' ? it : { ...it, finish })) as LayoutItem[];
  const posts = p.posts.map((x) => (x.custom ? x : { ...x, finish }));
  return touch({ ...p, items, posts, settings: { ...p.settings, defaultFinish: finish } });
}

export interface FillResult {
  project: Project;
  appliedMm: number;
  remainingMm: number;
  reason?: string;
}

/**
 * Automatski raspoređuje razliku do fiksne ukupne dužine samo između elemenata koji smeju da se menjaju
 * (segmenti ograde i otvori). Kapije, zaključana platna i elementi iz `exclude` (npr. platno koje je korisnik upravo izmenio)
 * se nikad ne dotiču. Poštuje min/max i vraća razlog ako ne uspe.
 */
export function autoFillToFixedTotal(p: Project, strategy: 'proportional' | 'even' = p.settings.fillStrategy, exclude: string[] = []): FillResult {
  const diff = p.settings.fixedTotalMm - sumModularWidths(p.items);
  if (diff === 0) return { project: p, appliedMm: 0, remainingMm: 0 };
  const grow = diff > 0;
  const widths = new Map<string, number>();
  // ugaoni spoj ima svoj razmak za savijanje i ne učestvuje u raspodeli
  const adjustable = p.items.filter((i) => i.kind !== 'gate' && !(i.kind === 'opening' && i.bendDeg !== undefined) && !('widthLocked' in i && i.widthLocked) && !exclude.includes(i.id));
  adjustable.forEach((i) => widths.set(i.id, i.widthMm));

  if (adjustable.length === 0) {
    return { project: p, appliedMm: 0, remainingMm: diff, reason: 'Nema elemenata koji se mogu automatski prilagoditi: kapije imaju fiksnu širinu i ne šire se bez potvrde.' };
  }

  const room = (it: LayoutItem): number => {
    const r = widthRangeFor(it);
    const w = widths.get(it.id) ?? it.widthMm;
    return grow ? r.max - w : w - r.min;
  };

  let remaining = Math.abs(diff);
  for (let guard = 0; guard < 50 && remaining > 0; guard++) {
    const active = adjustable.filter((i) => room(i) > 0);
    if (active.length === 0) break;
    const totalWeight = active.reduce((s, i) => s + (strategy === 'proportional' ? widths.get(i.id)! : 1), 0);
    let used = 0;
    for (const it of active) {
      const weight = strategy === 'proportional' ? widths.get(it.id)! : 1;
      const share = Math.floor((remaining * weight) / totalWeight);
      const take = Math.min(share, room(it));
      widths.set(it.id, widths.get(it.id)! + (grow ? take : -take));
      used += take;
    }
    if (used === 0) {
      // ostatak manji od broja elemenata: raspodeli po 1 mm
      for (const it of active) {
        if (remaining - used <= 0) break;
        if (room(it) > 0) {
          widths.set(it.id, widths.get(it.id)! + (grow ? 1 : -1));
          used += 1;
        }
      }
      if (used === 0) break;
    }
    remaining -= used;
  }

  const items = p.items.map((it) => (widths.has(it.id) ? ({ ...it, widthMm: widths.get(it.id)! } as LayoutItem) : it));
  const applied = Math.abs(diff) - remaining;
  const project = touch({ ...p, items });
  if (remaining > 0) {
    return {
      project,
      appliedMm: grow ? applied : -applied,
      remainingMm: grow ? remaining : -remaining,
      reason: grow
        ? `Nije moguće popuniti ceo prostor: dostignuta je najveća dozvoljena širina segmenata. Preostalo ${remaining} mm.`
        : `Nije moguće smanjiti dovoljno: dostignuta je najmanja dozvoljena širina segmenata. Preostalo prekoračenje ${remaining} mm.`,
    };
  }
  return { project, appliedMm: grow ? applied : -applied, remainingMm: 0 };
}

/**
 * Zadaje dužinu jednog dela ograde između praznih otvora (kota „dužina ograde“, od spoljne ivice prvog do spoljne ivice
 * poslednjeg stuba tog dela). Kao kod ukupne dužine: sva nezaključana polja ograde tog dela dobijaju istu spoljnu meru,
 * a kapije, otvori i ostali delovi ograde ostaju isti. `firstIndex` je indeks prvog elementa dela.
 */
export function setRunLength(p: Project, firstIndex: number, lengthMm: number): FillResult {
  const lay = computeLayout(p);
  const run = fenceRuns(lay).find((r) => r.from === firstIndex);
  if (!run) return { project: p, appliedMm: 0, remainingMm: 0, reason: 'Deo ograde nije pronađen.' };
  const idx = Array.from({ length: run.to - run.from + 1 }, (_, k) => run.from + k);
  const modular = idx.reduce((sum, i) => sum + p.items[i].widthMm, 0);
  const ends = run.x2 - run.x1 - modular; // polovine krajnjih stubova dela
  const target = Math.round(lengthMm - ends);
  const applied = target - modular;
  if (applied !== 0 && isTotalLocked(p)) {
    return { project: p, appliedMm: 0, remainingMm: applied, reason: 'Ukupna dužina je zaključana, a promena dužine dela ograde menja ukupnu dužinu. Otključajte ukupnu dužinu.' };
  }
  const fences = idx.filter((i) => p.items[i].kind === 'fence' && !(p.items[i] as FenceSection).widthLocked);
  if (fences.length === 0) {
    return { project: p, appliedMm: 0, remainingMm: applied, reason: idx.some((i) => p.items[i].kind === 'fence') ? 'Sva platna ovog dela ograde su zaključana, pa nema šta da se prilagodi. Otključajte neko platno.' : 'U ovom delu nema platna ograde koje može da se prilagodi.' };
  }
  const fixed = idx.reduce((sum, i) => sum + (fences.includes(i) ? 0 : p.items[i].widthMm), 0);
  const halves = fences.map((i) => postHalfSum(p, i));
  const room = target - fixed; // osa–osa koju dele polja ograde ovog dela
  const outer = Math.floor((room + halves.reduce((a, b) => a + b, 0)) / fences.length);
  const widths = fences.map((_, k) => outer - halves[k]);
  let rest = room - widths.reduce((a, b) => a + b, 0);
  for (let k = widths.length - 1; rest > 0; k = (k - 1 + widths.length) % widths.length) { widths[k] += 1; rest -= 1; }
  const range = widthRangeFor(p.items[fences[0]]);
  const bad = widths.find((w) => w < range.min || w > range.max);
  if (bad !== undefined || room <= 0) {
    return {
      project: p, appliedMm: 0, remainingMm: applied,
      reason: (bad ?? 0) > range.max
        ? `Polja ograde bi bila šira od dozvoljenih ${range.max} mm. Dodajte polje ili smanjite dužinu ovog dela.`
        : `Polja ograde bi bila uža od dozvoljenih ${range.min} mm. Uklonite polje ili povećajte dužinu ovog dela.`,
    };
  }
  const byIndex = new Map(fences.map((i, k) => [i, widths[k]]));
  const items = p.items.map((it, i) => (byIndex.has(i) ? ({ ...it, widthMm: byIndex.get(i)! } as LayoutItem) : it));
  return { project: touch({ ...p, items }), appliedMm: applied, remainingMm: 0 };
}

/**
 * Zadaje ukupnu (zauzetu) dužinu cele ograde. Sva polja ograde dobijaju istu spoljnu meru (uključujući polja uz kapije,
 * čiji su stubovi širi); kapije, otvori i ugaoni spojevi ostaju isti. Ostatak od zaokruživanja (do nekoliko mm) ide
 * po 1 mm na poslednja polja. Vraća razlog ako polja ne mogu da stanu u dozvoljene granice.
 */
export function setTotalLength(p: Project, occupiedMm: number): FillResult {
  const lay = computeLayout(p);
  const ends = lay.occupiedMm - lay.totalModularMm; // polovine krajnjih stubova
  const targetModular = Math.round(occupiedMm - ends);
  // zaključana platna zadržavaju svoju širinu; ostala dele preostalo
  const fences = p.items.map((it, i) => ({ it, i })).filter((x) => x.it.kind === 'fence' && !(x.it as FenceSection).widthLocked);
  if (fences.length === 0 && !p.items.some((it) => it.kind === 'fence')) {
    const res = autoFillToFixedTotal({ ...p, settings: { ...p.settings, fixedTotalMm: targetModular } }, 'proportional');
    return { ...res, project: { ...res.project, settings: p.settings } };
  }
  if (fences.length === 0) return { project: p, appliedMm: 0, remainingMm: targetModular - lay.totalModularMm, reason: 'Sva platna ograde su zaključana, pa nema šta da se prilagodi. Otključajte neko platno.' };
  const fixed = p.items.reduce((sum, it) => sum + (it.kind === 'fence' && !(it as FenceSection).widthLocked ? 0 : it.widthMm), 0);
  const halves = fences.map((f) => postHalfSum(p, f.i));
  const room = targetModular - fixed; // osa–osa koju dele polja ograde
  const outer = Math.floor((room + halves.reduce((a, b) => a + b, 0)) / fences.length);
  const widths = fences.map((_, k) => outer - halves[k]);
  let rest = room - widths.reduce((a, b) => a + b, 0);
  for (let k = widths.length - 1; rest > 0; k = (k - 1 + widths.length) % widths.length) { widths[k] += 1; rest -= 1; }
  const range = widthRangeFor(fences[0].it);
  const bad = widths.find((w) => w < range.min || w > range.max);
  const applied = targetModular - lay.totalModularMm;
  if (bad !== undefined || room <= 0) {
    return {
      project: p,
      appliedMm: 0,
      remainingMm: applied,
      reason: (bad ?? 0) > range.max
        ? `Polja ograde bi bila šira od dozvoljenih ${range.max} mm. Dodajte polje ili smanjite ukupnu dužinu.`
        : `Polja ograde bi bila uža od dozvoljenih ${range.min} mm. Uklonite polje ili povećajte ukupnu dužinu.`,
    };
  }
  const byId = new Map(fences.map((f, k) => [f.it.id, widths[k]]));
  const items = p.items.map((it) => (byId.has(it.id) ? ({ ...it, widthMm: byId.get(it.id)! } as LayoutItem) : it));
  // zaključana ukupna dužina prati novu meru
  const settings = isTotalLocked(p) ? { ...p.settings, fixedTotalMm: targetModular } : p.settings;
  return { project: touch({ ...p, items, settings }), appliedMm: applied, remainingMm: 0 };
}
