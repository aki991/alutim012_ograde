import { describe, expect, it } from 'vitest';
import { createFence, createProject } from '../domain/models/factories';
import { buildBom, computePrice } from '../domain/pricing/calc';
import { buildCuttingList, DEFAULT_KERF_MM, DEFAULT_STOCK_MM, profileUsage } from '../domain/pricing/cutting';
import { SEED_MATERIALS } from './fixtures/materials';

const project = () => createProject('Količina', [createFence({ widthMm: 2000, modelId: 'picket_narrow' }), createFence({ widthMm: 2000, modelId: 'picket_narrow' })]);

describe('količina profila za naplatu', () => {
  it('utrošeno iz krojne liste × (1 + otpad %) + stvarni otpad (kraće od najkraćeg ostatka za magacin)', () => {
    const p = project();
    for (const minKeepMm of [500, 1000]) {
      const cut = { stockMm: DEFAULT_STOCK_MM, kerfMm: DEFAULT_KERF_MM, minKeepMm };
      const bom = buildBom(p, SEED_MATERIALS, undefined, undefined, cut);
      const plans = buildCuttingList(p, undefined, SEED_MATERIALS, cut).profiles;
      const lines = bom.filter((l) => l.cut);
      expect(lines.length).toBeGreaterThan(0);
      for (const l of lines) {
        const pct = SEED_MATERIALS.find((m) => m.id === l.materialId)!.wastePercent;
        expect(l.purchaseQty).toBeCloseTo(l.cut!.usedM * (1 + pct / 100) + l.cut!.wasteM, 6);
        expect(l.total).toBeCloseTo(l.purchaseQty * l.unitPriceNet, 6);
      }
      // isti profil u više grupa (npr. ram i stub): zbir redova = potrošnja profila iz krojne liste
      for (const name of new Set(lines.map((l) => l.name))) {
        const u = profileUsage(plans.find((x) => x.profile === name)!, cut.stockMm, minKeepMm);
        const same = lines.filter((l) => l.name === name);
        expect(same.reduce((s, l) => s + l.cut!.usedM, 0)).toBeCloseTo(u.usedMm / 1000, 6);
        expect(same.reduce((s, l) => s + l.cut!.wasteM, 0)).toBeCloseTo(u.wasteMm / 1000, 6);
      }
    }
  });
  it('cena materijala koristi istu količinu', () => {
    const p = project();
    const cut = { stockMm: DEFAULT_STOCK_MM, kerfMm: DEFAULT_KERF_MM, minKeepMm: 1000 };
    const bom = buildBom(p, SEED_MATERIALS, undefined, undefined, cut);
    expect(computePrice(p, SEED_MATERIALS, undefined, cut).materialTotal).toBeCloseTo(bom.reduce((s, l) => s + l.total, 0), 6);
  });
  it('neto dužine za plastificiranje ostaju geometrijske', () => {
    const bom = buildBom(project(), SEED_MATERIALS, undefined, { netLengths: true });
    expect(bom.every((l) => !l.cut)).toBe(true);
  });
});
