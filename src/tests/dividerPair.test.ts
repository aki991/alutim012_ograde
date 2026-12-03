import { describe, expect, it } from 'vitest';
import { MODEL_MATERIALS } from '../data/modelMaterials';
import { doubleGateSeed, withPairHardware, pickFromModel } from '../domain/models/doubleGateSeed';
import { bodyParts, isPairHardware } from '../domain/models/pairHardware';
import { addDividerToLeaves } from '../domain/models/reinforce';
import { removeDividers } from '../domain/models/removeDivider';
import { findOverlaps } from '../domain/models/overlap';
import { partBounds } from '../domain/models/custom';
import { materialShape } from '../domain/models/materialShape';
import type { Material } from '../domain/models/types';

const hw = (id: string, name: string): Material => ({ id, sku: id, name, category: 'okov', unit: 'kom', price: 10, wasteFactor: 0 } as unknown as Material);
const MATS: Material[] = [...MODEL_MATERIALS, hw('h1', 'Šarka za kapiju'), hw('s1', 'Prihvatnik brave'), hw('b1', 'Podni zasun'), hw('c1', 'Podni prihvat zasuna i graničnik')];

describe('ojačanje na dvokrilnoj kapiji', () => {
  const made = doubleGateSeed('picket_narrow', [], MATS, 'cmx', 3000, 1500);
  if ('error' in made) throw new Error(made.error);
  const model = withPairHardware(made.model, made.layout, 'left', pickFromModel(made.model, MATS), MATS);
  const l = made.layout;
  const r = addDividerToLeaves(model, MATS, l, { ids: ['dvA', 'dvB'] });
  if ('error' in r) throw new Error(r.error);
  const bounds = (id: string) => {
    const p = r.model.parts.find((x) => x.id === id)!;
    const sh = materialShape(MATS.find((m) => m.id === p.materialId)!);
    if (sh.type !== 'linear') throw new Error('nije profil');
    return partBounds(p, sh);
  };

  it('svako krilo dobija svoju cev ojačanja, unutar svog krila', () => {
    expect(r.ids).toEqual(['dvA', 'dvB']);
    const a = bounds('dvA'); const b = bounds('dvB');
    expect(a.x0).toBeGreaterThanOrEqual(0);
    expect(a.x1).toBeLessThanOrEqual(l.leftMm);
    expect(b.x0).toBeGreaterThanOrEqual(l.leftMm + l.gapMm);
    expect(b.x1).toBeLessThanOrEqual(l.leftMm + l.gapMm + l.rightMm);
    expect(r.model.parts.filter((p) => p.divider)).toHaveLength(2);
  });

  it('obe cevi su na istoj visini i iste dužine (krila iste širine)', () => {
    const a = bounds('dvA'); const b = bounds('dvB');
    expect(a.y0).toBeCloseTo(b.y0, 1);
    expect(a.x1 - a.x0).toBeCloseTo(b.x1 - b.x0, 1);
  });

  it('okov para ostaje isti, a delovi pasivnog krila ostaju u pasivnom krilu', () => {
    const hwBefore = model.parts.filter((p) => isPairHardware(p, MATS)).map((p) => p.id).sort();
    const hwAfter = r.model.parts.filter((p) => isPairHardware(p, MATS)).map((p) => p.id).sort();
    expect(hwAfter).toEqual(hwBefore);
    const { right } = bodyParts(r.model.parts, MATS, l);
    expect(right.some((p) => p.id === 'dvB')).toBe(true);
  });

  it('samo levo ili samo desno krilo', () => {
    for (const side of ['left', 'right'] as const) {
      const one = addDividerToLeaves(model, MATS, l, { ids: ['dA', 'dB'], sides: { left: side === 'left', right: side === 'right' } });
      if ('error' in one) throw new Error(one.error);
      expect(one.ids).toEqual([side === 'left' ? 'dA' : 'dB']);
      const divs = one.model.parts.filter((p) => p.divider);
      expect(divs).toHaveLength(1);
      const { left, right } = bodyParts(one.model.parts, MATS, l);
      expect((side === 'left' ? left : right).some((p) => p.divider)).toBe(true);
      // drugo krilo je nepromenjeno
      const other = side === 'left' ? bodyParts(model.parts, MATS, l).right : bodyParts(model.parts, MATS, l).left;
      expect((side === 'left' ? right : left).map((p) => p.id).sort()).toEqual(other.map((p) => p.id).sort());
    }
    expect('error' in addDividerToLeaves(model, MATS, l, { ids: ['a', 'b'], sides: { left: false, right: false } })).toBe(true);
  });

  it('„Obriši ojačanje“ na dvokrilnoj: cevi nestaju, okov ostaje, može i samo jedna', () => {
    const back = removeDividers(r.model, MATS);
    expect(back.parts.some((p) => p.divider)).toBe(false);
    expect(back.parts.some((p) => p.splitOf)).toBe(false);
    // nema novih preklapanja u odnosu na kapiju pre ojačanja
    expect(findOverlaps(back, MATS).length).toBeLessThanOrEqual(findOverlaps(model, MATS).length);
    expect(back.parts.filter((p) => isPairHardware(p, MATS)).map((p) => p.id).sort()).toEqual(model.parts.filter((p) => isPairHardware(p, MATS)).map((p) => p.id).sort());
    // brisanje samo jednog: drugo ostaje
    const half = removeDividers(r.model, MATS, new Set(['dvA']));
    expect(half.parts.filter((p) => p.divider).map((p) => p.id)).toEqual(['dvB']);
  });
});
