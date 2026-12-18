import { describe, expect, it } from 'vitest';
import { SEED_MATERIALS } from './fixtures/materials';
import { computeLayout, fenceRuns } from '../domain/geometry/layout';
import { addedPostsBeside, addPostBeside, removePostBeside, setTotalLock } from '../domain/geometry/operations';
import { applyPostRoles, createFence, createGate, createOpening, createProject, isAddedPost } from '../domain/models/factories';
import type { Project } from '../domain/models/types';
import { useAppStore } from '../store/useAppStore';
import { SEED_SETTINGS } from '../data/seed';
import { buildBom } from '../domain/pricing/calc';
import { buildCuttingList, DEFAULT_KERF_MM, DEFAULT_MIN_KEEP_MM, DEFAULT_STOCK_MM } from '../domain/pricing/cutting';
import { buildWorkOrder } from '../domain/pricing/workorder';

const POST_TUBE = { id: 'mat_imp_kv100', sku: 'KV100', name: 'Kvadratna cev 100×100×2', category: 'profil', unit: 'm', unitPrice: 100, wastePercent: 3, demo: true } as const;
const M = [...SEED_MATERIALS, { ...POST_TUBE }];
const OPTS = { stockMm: DEFAULT_STOCK_MM, kerfMm: DEFAULT_KERF_MM, minKeepMm: DEFAULT_MIN_KEEP_MM };
const three = (): Project => createProject('t', [createFence({ widthMm: 1600 }), createFence({ widthMm: 1600 }), createFence({ widthMm: 1600 })]);
const ok = (r: { project: Project; problem: string | null }) => { expect(r.problem).toBeNull(); return r.project; };
const visiblePosts = (p: Project) => computeLayout(p).posts.filter((lp) => !lp.hidden);
const postQty = (p: Project) => buildBom(p, M).filter((l) => l.group === 'Stubovi').reduce((s, l) => s + l.geometricQty, 0);

describe('dodatni stub uz platno ili kapiju (stubovi jedan do drugog)', () => {
  it('stub levo: novi stub dodiruje postojeći, element se odmiče za debljinu stuba, ostale mere ostaju', () => {
    const p = three();
    const q = ok(addPostBeside(p, p.items[1].id, 'left'));
    const lp = computeLayout(p); const lq = computeLayout(q);
    expect(q.posts.length).toBe(q.items.length + 1);
    expect(visiblePosts(q).length).toBe(visiblePosts(p).length + 1);
    // stubovi 1 i 2 se dodiruju: rastojanje osa = polovine njihovih širina
    const [a, b] = [lq.posts[1], lq.posts[2]];
    expect(b.x - a.x).toBe((a.widthMm + b.widthMm) / 2);
    expect(lq.occupiedMm - lp.occupiedMm).toBe(b.widthMm);
    // platna ne menjaju širinu
    expect(q.items.filter((it) => !isAddedPost(it)).map((it) => it.widthMm)).toEqual([1600, 1600, 1600]);
    expect(addedPostsBeside(q, p.items[1].id)).toEqual({ left: 1, right: 0 });
    expect(addedPostsBeside(q, p.items[0].id)).toEqual({ left: 0, right: 1 });
  });

  it('može više stubova sa iste strane; uklanjanje vraća projekat na početnu dužinu', () => {
    const p = three();
    const id = p.items[1].id;
    let q = ok(addPostBeside(p, id, 'right'));
    q = ok(addPostBeside(q, id, 'right'));
    expect(addedPostsBeside(q, id)).toEqual({ left: 0, right: 2 });
    const w = computeLayout(p).posts[2].widthMm;
    expect(computeLayout(q).occupiedMm - computeLayout(p).occupiedMm).toBe(2 * w);
    q = ok(removePostBeside(q, id, 'right'));
    q = ok(removePostBeside(q, id, 'right'));
    expect(addedPostsBeside(q, id)).toEqual({ left: 0, right: 0 });
    expect(q.items.length).toBe(3);
    expect(computeLayout(q).occupiedMm).toBe(computeLayout(p).occupiedMm);
    expect(removePostBeside(q, id, 'right').project).toBe(q);
  });

  it('dodati stub ostaje i posle usklađivanja stubova; uz kapiju sa svojim stubovima ne nestaje ni njen stub', () => {
    const p = applyPostRoles(createProject('t', [createFence({ widthMm: 1600 }), createGate('pedestrian', { widthMm: 1120, ownPosts: true }), createFence({ widthMm: 1600 })]));
    const gateId = p.items.find((it) => it.kind === 'gate')!.id;
    const before = p.items.length;
    const q = ok(addPostBeside(p, gateId, 'left'));
    expect(q.items.length).toBe(before + 1);
    // ponovno usklađivanje ništa ne menja
    expect(applyPostRoles(q).items.map((it) => it.id)).toEqual(q.items.map((it) => it.id));
    expect(addedPostsBeside(q, gateId).left).toBe(1);
    const r = ok(removePostBeside(q, gateId, 'left'));
    expect(r.items.map((it) => it.id)).toEqual(p.items.map((it) => it.id));
  });

  it('dodati stub ne deli ogradu kod kote „dužina ograde“; dužina dela raste za stub', () => {
    const p = createProject('t', [createFence({ widthMm: 1600 }), createFence({ widthMm: 1600 }), createOpening({ widthMm: 1650 }), createFence({ widthMm: 1600 })]);
    const q = ok(addPostBeside(p, p.items[1].id, 'left'));
    const before = fenceRuns(computeLayout(p)); const after = fenceRuns(computeLayout(q));
    expect(after.length).toBe(2);
    expect(after[0].x2 - after[0].x1).toBe(before[0].x2 - before[0].x1 + computeLayout(q).posts[2].widthMm);
    expect(after[1].x2 - after[1].x1).toBe(before[1].x2 - before[1].x1);
  });

  it('zaključana ukupna dužina: platna se sužavaju za stub, ukupna dužina ostaje', () => {
    const p = setTotalLock(three(), true);
    const q = ok(addPostBeside(p, p.items[1].id, 'left'));
    expect(computeLayout(q).occupiedMm).toBe(computeLayout(p).occupiedMm);
    const widths = q.items.filter((it) => !isAddedPost(it)).map((it) => it.widthMm);
    expect(widths.reduce((s, w) => s + w, 0)).toBe(4800 - computeLayout(q).posts[2].widthMm);
  });

  it('sastavnica, plan sečenja i radni nalog računaju dodati stub kao pravi stub', () => {
    const base = three();
    // stubovi od cevi koja se seče iz šipke (kao u katalogu radionice)
    const p = { ...base, posts: base.posts.map((x) => ({ ...x, materialId: POST_TUBE.id })) };
    const q = ok(addPostBeside(ok(addPostBeside(p, p.items[1].id, 'left')), p.items[1].id, 'left'));
    expect(postQty(q) - postQty(p)).toBeCloseTo(2 * (postQty(p) / 4), 6);
    const postPieces = (x: Project) => buildCuttingList(x, undefined, M, OPTS).profiles.flatMap((pr) => pr.summary.flatMap((s) => s.positions ?? [])).filter((pos: string) => /^S\d+$/.test(pos)).length;
    expect(postPieces(q)).toBe(postPieces(p) + 2);
    const wo = buildWorkOrder(q, undefined, M, OPTS);
    expect(wo.posts.length).toBe(6);
    expect(wo.posts.filter((x) => x.where.startsWith('Dodatni stub')).length).toBe(2);
    expect(wo.posts.find((x) => x.where.startsWith('Dodatni stub'))!.where).toBe('Dodatni stub: Platno 1 – Platno 2');
    // elementi i dalje imaju svoje pozicije
    expect(wo.elements.length).toBe(buildWorkOrder(p, undefined, M, OPTS).elements.length);
  });

  it('editor: dugmad dodaju i uklanjaju stub i kada je izabran opseg „Sva platna“', () => {
    useAppStore.setState({ materials: M, projects: [], settings: { ...SEED_SETTINGS } });
    const st = () => useAppStore.getState();
    st().newProject({ modelId: st().editor.activeModelId });
    for (let k = 0; k < 3; k++) st().addElement({ kind: 'fence', modelId: st().editor.activeModelId });
    const proj = () => st().projects.find((x) => x.id === st().editor.projectId)!;
    const id = proj().items[1].id;
    st().select({ type: 'item', id });
    useAppStore.setState((s) => ({ editor: { ...s.editor, scope: 'all' } }));
    const n = proj().items.length;
    const widths = proj().items.map((it) => it.widthMm);
    st().addPostBeside(id, 'left');
    st().addPostBeside(id, 'left');
    expect(proj().items.length).toBe(n + 2);
    expect(addedPostsBeside(proj(), id)).toEqual({ left: 2, right: 0 });
    expect(proj().items.filter((it) => !isAddedPost(it)).map((it) => it.widthMm)).toEqual(widths);
    st().removePostBeside(id, 'left');
    expect(addedPostsBeside(proj(), id)).toEqual({ left: 1, right: 0 });
    st().undo();
    expect(addedPostsBeside(proj(), id)).toEqual({ left: 2, right: 0 });
  });
});
