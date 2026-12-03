import { describe, expect, it } from 'vitest';
import { MODEL_MATERIALS } from '../data/modelMaterials';
import { newCustomModel, partBounds, type CustomModel } from '../domain/models/custom';
import { registerCustomModels, scaledWithReinforce, customModelOf, customHBarZones } from '../domain/models/customRegistry';
import { leafSeed } from '../domain/models/leafSeed';
import { singleGateSeed } from '../domain/models/doubleGateSeed';
import { defaultGateConfig } from '../domain/gates/gateModels';
import { addDivider } from '../domain/models/reinforce';
import { layoutBars } from '../domain/models/guides';
import { materialShape } from '../domain/models/materialShape';

const U = 'mat_u_60x28'; const BAR = 'mat_ek_kv000007';
const fence: CustomModel = { ...newCustomModel('zg_f'), name: 'zg_f', widthMm: 2000, heightMm: 1400, parts: [
  { id: 'a', materialId: U, x: 74, y: 0, lengthMm: 1400, angleDeg: 90, rot: 270, z: 0 },
  { id: 'b', materialId: U, x: 1926, y: 0, lengthMm: 1400, angleDeg: 90, rot: 90, z: 0 },
  ...Array.from({ length: 12 }, (_, i) => ({ id: `c${i}`, materialId: BAR, x: 62, y: 60 + i * 115, lengthMm: 1876, angleDeg: 0, rot: 0, z: 0, guides: ['a', 'b'] as [string, string] }))] };
const B = (p: CustomModel['parts'][number]) => partBounds(p, materialShape(MODEL_MATERIALS.find((x) => x.id === p.materialId)!));

/** razmaci između susednih prečki ispod i iznad cevi (bez razmaka do cevi) */
function zoneGaps(m: CustomModel): number[][] {
  const hs = m.parts.filter((p) => (p.materialId === BAR || p.divider) && p.angleDeg % 180 === 0).map((p) => ({ ...B(p), d: !!p.divider })).sort((a, b) => a.y0 - b.y0);
  const zones: number[][] = [[]];
  hs.forEach((b, i) => {
    if (b.d) { zones.push([]); return; }
    if (i && !hs[i - 1].d) zones[zones.length - 1].push(b.y0 - hs[i - 1].y1);
  });
  return zones;
}

describe('kapija sa vodoravnom cevi iz crtanja: prečke na drugoj visini', () => {
  it('svi razmaci između prečki u polju su jednaki (prečka uz cev nije pomerena)', () => {
    registerCustomModels([fence], MODEL_MATERIALS);
    const one = singleGateSeed('zg_f', [fence], MODEL_MATERIALS, 'zg_g', 1000, 1500); if ('error' in one) throw new Error(one.error);
    const d = addDivider(one.model, MODEL_MATERIALS, { id: 'dv' }); if ('error' in d) throw new Error(d.error);
    let mm = d.model;
    const tb = B(mm.parts.find((p) => p.divider)!);
    // prečke odmah uz cev (odstojanje 0), jednak razmak u polju
    for (const side of ['above', 'below'] as const) {
      const bar = mm.parts.find((p) => p.guides && !p.divider && (side === 'above' ? B(p).y0 > tb.y1 : B(p).y1 < tb.y0))!;
      const r = layoutBars(mm, bar.id, MODEL_MATERIALS, { count: 6, top: 0, bottom: 0, gap: 27, auto: 'gap', countChange: false });
      if ('error' in r) throw new Error(r.error);
      mm = r.model;
    }
    const model: CustomModel = { ...one.model, parts: mm.parts, draft: undefined, kind: 'gate', gate: { ...defaultGateConfig('pedestrian'), clearWidthMm: 1000, hwDrawn: true } };
    registerCustomModels([fence, model], MODEL_MATERIALS);
    for (const h of [1600, 1300]) {
      const zones = zoneGaps(scaledWithReinforce(customModelOf('zg_g')!, 1000, h));
      expect(zones.length).toBe(2);
      for (const g of zones) {
        expect(g.length).toBeGreaterThan(2);
        for (const x of g) expect(x).toBeCloseTo(g[0], 1);
      }
    }
  });

  it('cev iz projekta pomerena nisko (600 i 400 mm na kapiji 1600): oba polja imaju prečke sa jednakim razmakom, kao u „Raspored ispune“', () => {
    registerCustomModels([fence], MODEL_MATERIALS);
    const g = leafSeed('zg_f', [fence], MODEL_MATERIALS, 'zg_leaf', 1000, 1600); if ('error' in g) throw new Error(g.error);
    const gate: CustomModel = { ...g, kind: 'gate', draft: undefined };
    registerCustomModels([fence, gate], MODEL_MATERIALS);
    for (const y of [600, 400, 1100]) {
      const sl = { reinforce: { vCount: 0, hYs: [y] } } as never;
      const m = scaledWithReinforce(customModelOf('zg_leaf')!, 1000, 1600, sl);
      const zones = customHBarZones('zg_leaf', 1600, sl)!;
      expect(zones.map((z) => z.index)).toEqual([0, 1]);
      const gaps = zoneGaps(m);
      expect(gaps.length).toBe(2);
      gaps.forEach((zg, i) => {
        expect(zg.length + 1).toBe(zones[i].count);
        for (const x of zg) expect(x).toBeCloseTo(zones[i].gap, 1);
      });
    }
  });
});
