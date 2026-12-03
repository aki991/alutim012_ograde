import { describe, expect, it } from 'vitest';
import { MODEL_MATERIALS } from '../data/modelMaterials';
import { newCustomModel, partBounds, type CustomModel } from '../domain/models/custom';
import { customDividerYs, customHBarZones, customPatternCounts, registerCustomModels, scaledWithReinforce } from '../domain/models/customRegistry';
import { addDivider } from '../domain/models/reinforce';
import { modelWithFrame } from '../domain/models/frame';
import { materialShape } from '../domain/models/materialShape';
import { findOverlaps } from '../domain/models/overlap';
import { barGroup } from '../domain/models/guides';
import { evaluateItemParts } from '../domain/models/spec';
import { leafSeed } from '../domain/models/leafSeed';

const U = 'mat_u_60x28'; const BAR = 'mat_ek_kv000007';
const fence: CustomModel = {
  ...newCustomModel('cm_pd'), name: 'U profil i prečke', widthMm: 1000, heightMm: 1500,
  parts: [
    { id: 'part_u1', materialId: U, x: 74, y: 0, lengthMm: 1500, angleDeg: 90, rot: 270, z: 0 },
    { id: 'part_u2', materialId: U, x: 926, y: 0, lengthMm: 1500, angleDeg: 90, rot: 90, z: 0 },
    ...Array.from({ length: 14 }, (_, i) => ({ id: `part_b${i}`, materialId: BAR, x: 62, y: 20 + i * 105, lengthMm: 876, angleDeg: 0, rot: 0, z: 0, guides: ['part_u1', 'part_u2'] as [string, string] })),
  ],
};
const tube = MODEL_MATERIALS.find((m) => /^Kvadratna cev/.test(m.name))!;
const bounds = (p: CustomModel['parts'][number]) => partBounds(p, materialShape(MODEL_MATERIALS.find((x) => x.id === p.materialId)! ) as never);

describe('vodoravna cev ojačanja u projektu', () => {
  registerCustomModels([fence], MODEL_MATERIALS);
  for (const [w, h, y] of [[1000, 1500, 750], [2000, 1500, 700], [2000, 1500, 900], [1500, 1800, 1000], [2400, 1200, 500]] as const) {
    it(`polje ${w}×${h}, osa ${y} mm: prečke se pomeraju oko cevi, bez preklapanja, cev na zadatoj visini`, () => {
      const m = scaledWithReinforce(fence, w, h, { reinforce: { vCount: 0, hYs: [y] } } as never);
      const tube = m.parts.find((p) => p.divider)!;
      expect(tube).toBeDefined();
      const tb = bounds(tube);
      expect(Math.abs((tb.y0 + tb.y1) / 2 - y)).toBeLessThan(1);
      expect(findOverlaps(m, MODEL_MATERIALS).map((o) => `${o.a.id}/${o.b.id}`)).toEqual([]);
      // prečke su i ispod i iznad cevi
      const bars = m.parts.filter((p) => p.materialId === BAR).map(bounds);
      expect(bars.some((b) => b.y1 <= tb.y0 + 0.5)).toBe(true);
      expect(bars.some((b) => b.y0 >= tb.y1 - 0.5)).toBe(true);
      // raspored po poljima (ispod i iznad cevi) se vidi u „Raspored ispune i razmaci“
      const zones = customHBarZones('cm_pd', h, { reinforce: { vCount: 0, hYs: [y] } } as never)!;
      expect(zones.length).toBe(2);
      expect(zones[0].first && zones[1].last).toBe(true);
      expect(zones.reduce((n, z) => n + z.count, 0)).toBe(bars.length);
      // odstojanje prečki od cevi na crtežu je isto kao u „Raspored ispune“ (od gornje prečke do cevi / od cevi do donje prečke)
      const lowBars = bars.filter((b) => b.y1 <= tb.y0 + 0.5).sort((a, b) => a.y0 - b.y0);
      const highBars = bars.filter((b) => b.y0 >= tb.y1 - 0.5).sort((a, b) => a.y0 - b.y0);
      expect(tb.y0 - lowBars[lowBars.length - 1].y1).toBeCloseTo(zones[0].top, 1);
      expect(highBars[0].y0 - tb.y1).toBeCloseTo(zones[1].bottom, 1);
      // u svakom polju svi razmaci između prečki su jednaki i isti kao u „Raspored ispune“
      for (const [zb, z] of [[lowBars, zones[0]], [highBars, zones[1]]] as const) {
        expect(zb.length).toBe(z.count);
        for (let i = 1; i < zb.length; i++) expect(zb[i].y0 - zb[i - 1].y1).toBeCloseTo(z.gap, 1);
      }
      // broj prečki u obračunu = broj prečki na crtežu
      expect(customPatternCounts('cm_pd', h, { reinforce: { vCount: 0, hYs: [y] } } as never).reduce((a, b) => a + b, 0)).toBe(bars.length);
    });
  }
  it('sa uspravnim cevima: vodoravna cev se seče na uspravnoj i ne dodaje nova preklapanja', () => {
    const key = (m: CustomModel) => findOverlaps(m, MODEL_MATERIALS).map((o) => `${o.a.id}/${o.b.id}`).sort();
    const base = scaledWithReinforce(fence, 3000, 1500, { reinforce: { vCount: 1 } } as never);
    const m = scaledWithReinforce(fence, 3000, 1500, { reinforce: { vCount: 1, hYs: [750] } } as never);
    expect(key(m)).toEqual(key(base));
    expect(m.parts.filter((p) => p.id.startsWith('hdiv_1_c')).length).toBe(2);
    // prečke iznad cevi su vezane za gornje komade U profila uz uspravnu cev (svaka prečka je u svom polju)
    for (const p of m.parts.filter((q) => q.guides)) expect(barGroup(m, p, MODEL_MATERIALS)?.bars.length ?? 0, p.id).toBeGreaterThan(0);
  });
  it('bez vodoravne cevi: isto kao ranije', () => {
    const a = scaledWithReinforce(fence, 2000, 1500, { reinforce: { vCount: 0 } } as never);
    expect(a.parts.some((p) => p.divider)).toBe(false);
  });
});

describe('tip kapije koji već ima vodoravnu cev (nacrtanu u crtanju kapija)', () => {
  const uOf = (m: CustomModel) => m.parts.filter((p) => p.materialId === U).map(bounds);
  const withDividers = (ys: number[]): CustomModel => {
    const f = modelWithFrame(fence, tube, MODEL_MATERIALS, 0);
    if ('error' in f) throw new Error(f.error);
    let m: CustomModel = { ...f, id: 'cm_pd_gate', kind: 'gate' };
    ys.forEach((y, i) => { const r = addDivider(m, MODEL_MATERIALS, { id: `part_dv${i}`, yMm: y }); if ('error' in r) throw new Error(r.error); m = r.model; });
    return m;
  };
  /** U profili pokrivaju celu visinu, osim mesta gde su cevi; svaka prečka je u svom polju između U profila */
  const sane = (m: CustomModel) => {
    const tubes = m.parts.filter((p) => p.divider).map(bounds);
    const left = uOf(m).filter((b) => b.x0 < m.widthMm / 2);
    const span = Math.max(...left.map((b) => b.y1)) - Math.min(...left.map((b) => b.y0));
    const covered = left.reduce((n, b) => n + (b.y1 - b.y0), 0) + tubes.reduce((n, b) => n + (b.y1 - b.y0), 0);
    expect(covered).toBeCloseTo(span, 0);
    expect(span).toBeGreaterThan(m.heightMm - 200);
    for (const p of m.parts.filter((q) => q.guides)) expect(barGroup(m, p, MODEL_MATERIALS)?.bars.length ?? 0, p.id).toBeGreaterThan(0);
    // prečke ne ulaze u cevi
    for (const b of m.parts.filter((p) => p.materialId === BAR).map(bounds)) for (const t of tubes) expect(Math.min(b.y1, t.y1) - Math.max(b.y0, t.y0)).toBeLessThan(0.5);
  };

  it('dve cevi u crtežu: posle promene visine U profili imaju sva tri komada, a prečke ostaju u svim poljima', () => {
    const g = withDividers([1000, 450]);
    registerCustomModels([fence, g], MODEL_MATERIALS);
    for (const h of [1500, 1600, 1300]) {
      const m = scaledWithReinforce(g, 1000, h);
      expect(uOf(m).length).toBe(6);
      sane(m);
      expect(m.parts.filter((p) => p.materialId === BAR).length).toBeGreaterThanOrEqual(Math.floor(h / 200));
    }
  });

  it('cev iz projekta zamenjuje cev iz crteža (ne dodaje se druga preko nje)', () => {
    const g = withDividers([830]);
    registerCustomModels([fence, g], MODEL_MATERIALS);
    const own = customDividerYs('cm_pd_gate', 1000, 1600);
    expect(own).toHaveLength(1);
    // bez visine iz projekta: cev iz crteža, na svojoj visini
    const a = scaledWithReinforce(g, 1000, 1600);
    expect(a.parts.filter((p) => p.divider).map((p) => p.id)).toEqual(['part_dv0']);
    // ista visina kao u crtežu: crtež ostaje (i raspored prečki iz crtanja)
    const same = scaledWithReinforce(g, 1000, 1600, { reinforce: { vCount: 0, hYs: own } } as never);
    const ids = (m: CustomModel) => m.parts.filter((p) => !p.cut45).map((p) => `${p.id}@${Math.round(p.y)}`);
    expect(ids(same)).toEqual(ids(a));
    // druga visina: jedna cev, na novoj visini; prečke se ne gube
    const moved = scaledWithReinforce(g, 1000, 1600, { reinforce: { vCount: 0, hYs: [700] } } as never);
    const tubes = moved.parts.filter((p) => p.divider).map(bounds);
    expect(tubes).toHaveLength(1);
    expect(Math.abs((tubes[0].y0 + tubes[0].y1) / 2 - 700)).toBeLessThan(1);
    sane(moved);
    expect(moved.parts.filter((p) => p.materialId === BAR).length).toBeGreaterThanOrEqual(a.parts.filter((p) => p.materialId === BAR).length - 1);
    // isključena vodoravna cev: cev iz crteža se uklanja, prečke popunjavaju celu visinu
    const off = scaledWithReinforce(g, 1000, 1600, { reinforce: { vCount: 0, hYs: [] } } as never);
    expect(off.parts.some((p) => p.divider)).toBe(false);
    sane(off);
    expect(off.parts.filter((p) => p.materialId === BAR).length).toBeGreaterThanOrEqual(a.parts.filter((p) => p.materialId === BAR).length);
  });
});

describe('krojna lista sa vodoravnom cevi iz projekta', () => {
  it('kapija sa ramom: bočni U profili su presečeni na cevi (donji i gornji komad), cev se računa jednom', () => {
    registerCustomModels([fence], MODEL_MATERIALS);
    const leaf = leafSeed('cm_pd', [fence], MODEL_MATERIALS, 'cm_pd_leaf', 1000, 1600);
    if ('error' in leaf) throw new Error(leaf.error);
    const gate: CustomModel = { ...leaf, kind: 'gate', draft: undefined };
    registerCustomModels([fence, gate], MODEL_MATERIALS);
    for (const [w, h, y] of [[1000, 1600, 600], [1000, 1600, 1000], [1200, 1800, 400]] as const) {
      const slats = { reinforce: { vCount: 0, hYs: [y] } };
      const evs = evaluateItemParts('cm_pd_leaf' as never, undefined, { modelId: 'cm_pd_leaf' as never, widthMm: w, heightMm: h, axisMm: w, gate: true, params: { barSizeMm: 0, gapMm: 0, frameMm: 0, slats } as never });
      const drawn = scaledWithReinforce(gate, w, h, slats as never);
      const tube = drawn.parts.find((p) => p.divider)!;
      const tb = bounds(tube);
      // na crtežu: dva komada U profila sa svake strane (ispod i iznad cevi)
      const drawnU = drawn.parts.filter((p) => p.materialId === U).map((p) => Math.round(p.lengthMm)).sort((a, b) => a - b);
      expect(drawnU.length).toBe(4);
      // u krojnoj listi isti komadi, nijedan preko cele visine
      const pieces = evs.filter((e) => e.part.materialId === U && e.qty > 0).flatMap((e) => Array.from({ length: e.qty }, () => Math.round(e.lengthMm!))).sort((a, b) => a - b);
      expect(pieces).toEqual(drawnU);
      expect(Math.max(...pieces)).toBeLessThan(Math.max(tb.y0, h - tb.y1));
      // cev ojačanja se računa jednom: komada tog materijala isto koliko na crtežu (ram i cev)
      expect(evs.filter((e) => e.part.materialId === tube.materialId).reduce((n, e) => n + e.qty, 0)).toBe(drawn.parts.filter((p) => p.materialId === tube.materialId).length);
      // prečke: isto koliko na crtežu
      expect(evs.filter((e) => e.part.materialId === BAR).reduce((n, e) => n + e.qty, 0)).toBe(drawn.parts.filter((p) => p.materialId === BAR).length);
    }
  });
});
