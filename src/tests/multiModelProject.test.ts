import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SEED_MATERIALS } from './fixtures/materials';
import { builtinToCustom } from '../domain/models/fromBuiltin';
import { registerCustomModels } from '../domain/models/customRegistry';
import { itemModelId, projectModelIds } from '../domain/models/catalog';
import { createFence, createGate, createOpening, createProject } from '../domain/models/factories';
import { changeModelOf } from '../domain/geometry/operations';
import { editScopeTargets } from '../domain/geometry/editScope';
import type { CustomModel } from '../domain/models/custom';
import type { FenceModelId, LayoutItem, Material, Project } from '../domain/models/types';
import { buildBom } from '../domain/pricing/calc';
import { useAppStore } from '../store/useAppStore';
import { SEED_SETTINGS } from '../data/seed';
import { buildCutList } from '../domain/pricing/production';
import { buildCuttingList, DEFAULT_KERF_MM, DEFAULT_MIN_KEEP_MM, DEFAULT_STOCK_MM } from '../domain/pricing/cutting';
import { buildRequisition } from '../domain/pricing/requisition';
import { buildWorkOrder } from '../domain/pricing/workorder';
import { sameElementGroups } from '../services/workorderGroups';

const mk = (id: string, sku: string, name: string): Material => ({ id, sku, name, category: 'profil', unit: 'm', unitPrice: 100, wastePercent: 3, demo: true });
const M: Material[] = [...SEED_MATERIALS, mk('mat_imp_kv000023', 'KV000023', 'Kvadratna cev 80×20×1'), mk('mat_imp_kv000022', 'KV000022', 'Kvadratna cev 20×20×1')];
const OPTS = { stockMm: DEFAULT_STOCK_MM, kerfMm: DEFAULT_KERF_MM, minKeepMm: DEFAULT_MIN_KEEP_MM };

// tri različita modela ograde (kao nacrtani modeli korisnika)
const A = 'cm_mm_a'; const B = 'cm_mm_b'; const C = 'cm_mm_c';
const MODELS: CustomModel[] = [
  { ...builtinToCustom('h_wide', M, A, 1500, 1200), name: 'A — široke horizontalne' },
  { ...builtinToCustom('picket_narrow', M, B, 1500, 1200), name: 'B — uske vertikalne' },
  { ...builtinToCustom('v_framed', M, C, 1500, 1200), name: 'C — vertikalne u ramu' },
];

beforeAll(() => registerCustomModels(MODELS, M));
afterAll(() => registerCustomModels([], []));

const fence = (m: string, w: number) => createFence({ modelId: m as FenceModelId, widthMm: w, heightMm: 1200 });
const gate = (m: string) => createGate('pedestrian', { infillModelId: m as FenceModelId, widthMm: 1100, heightMm: 1200 });
const gap = () => createOpening({ widthMm: 1650, heightMm: 1200 });
const project = (items: LayoutItem[]): Project => createProject('t', items);

/** delovi projekta: A, A, otvor, B, kapija B, B, otvor, C, C */
const segA = () => [fence(A, 1600), fence(A, 1800)];
const segB = () => [fence(B, 1600), gate(B), fence(B, 1700)];
const segC = () => [fence(C, 1500), fence(C, 1600)];
const whole = () => project([...segA(), gap(), ...segB(), gap(), ...segC()]);
const parts = () => [project(segA()), project(segB()), project(segC())];

const sumBy = <T,>(rows: T[], key: (r: T) => string, val: (r: T) => number) => {
  const m = new Map<string, number>();
  for (const r of rows) m.set(key(r), Math.round(((m.get(key(r)) ?? 0) + val(r)) * 1000) / 1000);
  return m;
};
const merge = (maps: Map<string, number>[]) => {
  const out = new Map<string, number>();
  for (const m of maps) for (const [k, v] of m) out.set(k, Math.round(((out.get(k) ?? 0) + v) * 1000) / 1000);
  return out;
};
const sorted = (m: Map<string, number>) => [...m.entries()].sort(([a], [b]) => a.localeCompare(b));

describe('projekat sa više modela ograda i kapija', () => {
  it('svaki element zadržava svoj model; modeli projekta su svi korišćeni', () => {
    const p = whole();
    expect(projectModelIds(p.items)).toEqual([A, B, C]);
    expect(p.items.map((it) => itemModelId(it))).toEqual([A, A, null, B, B, B, null, C, C]);
  });

  it('sastavnica (trebovanje) je zbir sastavnica delova: ništa ne nedostaje i ništa se ne računa dva puta', () => {
    // „Dodatni materijal“ je jedna stavka po projektu (ne po delu ograde)
    const bom = (q: Project) => sumBy(buildBom(q, M).filter((l) => l.materialId !== 'extra'), (l) => `${l.group}|${l.materialId}`, (l) => l.geometricQty);
    const one = bom(whole());
    expect(sorted(one)).toEqual(sorted(merge(parts().map(bom))));
  });

  it('krojna lista: isti komadi (deo, profil, dužina, komada) kao u tri zasebna projekta, svaki uz element svog modela', () => {
    const rowKey = (r: { part: string; profile: string; lengthMm: number }) => `${r.part}|${r.profile}|${r.lengthMm}`;
    const rows = buildCutList(whole(), undefined, M);
    const one = sumBy(rows, rowKey, (r) => r.qty);
    const sep = merge(parts().map((q) => sumBy(buildCutList(q, undefined, M), rowKey, (r) => r.qty)));
    expect(sorted(one)).toEqual(sorted(sep));
    // red krojne liste pripada elementu svog modela: profili modela B nisu na elementima modela A
    const p = whole();
    for (const [i, sub] of [[0, 0], [3, 1], [7, 2]] as const) {
      const own = new Set(buildCutList(parts()[sub], undefined, M).map((r) => `${r.part}|${r.profile}`));
      for (const r of rows.filter((x) => x.index === i)) expect(own.has(`${r.part}|${r.profile}`)).toBe(true);
      expect(itemModelId(p.items[i])).toBe([A, B, C][sub]);
    }
  });

  it('plan sečenja i trebovanje: isti broj komada i metara po profilu kao zbir delova', () => {
    const pieces = (q: Project) => sumBy(buildCuttingList(q, undefined, M, OPTS).profiles.flatMap((pr) => pr.summary.map((s) => ({ k: `${pr.profile}|${s.lengthMm}`, q: s.qty }))), (x) => x.k, (x) => x.q);
    expect(sorted(pieces(whole()))).toEqual(sorted(merge(parts().map(pieces))));
    const req = (q: Project) => sumBy(buildRequisition(q, M, undefined, OPTS).groups.flatMap((g) => g.lines), (l) => l.key, (l) => l.calc);
    const reqOne = req(whole());
    // trebovanje celih šipki može da uštedi pri sečenju zajedničkog profila iz istih šipki, ali nikad ne sme da nedostaje materijal
    const reqSep = merge(parts().map(req));
    expect([...reqOne.keys()].sort()).toEqual([...reqSep.keys()].sort());
    for (const [k, v] of reqOne) expect(v).toBeGreaterThan(0), expect(v).toBeLessThanOrEqual(reqSep.get(k)! + 1e-6);
  });

  it('radni nalog: elementi različitih modela se nikad ne spajaju u istu karticu', () => {
    const p = whole();
    const wo = buildWorkOrder(p, undefined, M, OPTS);
    for (const g of sameElementGroups(p, wo.elements)) {
      const models = new Set(g.members.map((e) => (e.itemIndex !== undefined ? itemModelId(p.items[e.itemIndex]) : null)));
      expect(models.size).toBe(1);
    }
    // svaki element projekta ima svoju poziciju u nalogu
    for (const i of [0, 1, 3, 4, 5, 7, 8]) expect(wo.positionOfItem(i)).not.toBeNull();
  });

  it('promena modela jednog dela ne menja ostale; opseg izmena važi samo za elemente istog modela', () => {
    const p = whole();
    const q = changeModelOf(p, [p.items[7].id, p.items[8].id], A as FenceModelId);
    expect(q.items.map((it) => itemModelId(it))).toEqual([A, A, null, B, B, B, null, A, A]);
    expect(editScopeTargets(p, p.items[3].id, 'same')).toEqual([p.items[3].id, p.items[5].id]);
    expect(editScopeTargets(p, p.items[3].id, 'all')).toEqual([p.items[3].id, p.items[4].id, p.items[5].id]);
  });

  it('editor: novi elementi su izabranog modela, a promena modela važi samo za izabrani element ili sve elemente jednog modela', () => {
    useAppStore.setState({ materials: M, projects: [], settings: { ...SEED_SETTINGS, customModels: MODELS } });
    registerCustomModels(MODELS, M);
    const st = () => useAppStore.getState();
    st().newProject({ modelId: A as FenceModelId });
    const models = () => st().projects[0].items.map((it) => itemModelId(it));
    st().setActiveModel(A as FenceModelId);
    st().addElement({ kind: 'fence', modelId: st().editor.activeModelId }); st().addElement({ kind: 'fence', modelId: st().editor.activeModelId });
    st().addElement({ kind: 'opening' });
    st().setActiveModel(B as FenceModelId);
    st().addElement({ kind: 'fence', modelId: st().editor.activeModelId }); st().addElement({ kind: 'gate', gateType: 'pedestrian' });
    st().addElement({ kind: 'opening' });
    st().setActiveModel(C as FenceModelId);
    st().addElement({ kind: 'fence', modelId: st().editor.activeModelId }); st().addElement({ kind: 'fence', modelId: st().editor.activeModelId });
    const base = models().slice(-8);
    expect(base).toEqual([A, A, null, B, B, null, C, C]);
    // jedan element
    const items = () => st().projects[0].items;
    const n = items().length;
    st().setItemModel(items()[n - 1].id, A as FenceModelId);
    expect(models().slice(-2)).toEqual([C, A]);
    // svi elementi modela B prelaze na C (i kapija), ostali ostaju
    st().replaceModel(B as FenceModelId, C as FenceModelId);
    expect(models().slice(-8)).toEqual([A, A, null, C, C, null, C, A]);
  });
});
