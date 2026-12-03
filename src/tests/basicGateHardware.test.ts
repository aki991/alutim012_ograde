import { describe, expect, it } from 'vitest';
import { buildBom } from '../domain/pricing/calc';
import { buildHardwareList } from '../domain/pricing/production';
import { basicGateExtraHardware } from '../domain/gates/basicBom';
import { createGate, createProject } from '../domain/models/factories';
import { MODEL_MATERIALS } from '../data/modelMaterials';
import { pairRoleOf } from '../domain/models/pairHardware';

describe('trebovanje osnovne kapije: okov iz sastavnice kapije', () => {
  const mats = MODEL_MATERIALS;
  it('cenovnik ima prihvatnik, podni prihvat i zasun', () => {
    expect(basicGateExtraHardware('double', mats).map((h) => h.role)).toEqual(['strike', 'catch', 'bolt']);
    expect(basicGateExtraHardware('single', mats)).toEqual([]);
    expect(basicGateExtraHardware('pedestrian', mats)).toEqual([]);
  });

  it('dvokrilna: prihvatnik brave, podni prihvat zasuna i zasun po komad; šarke i brava po izboru u projektu', () => {
    const p = createProject('t', [createGate('double', { widthMm: 3000, heightMm: 1500 })]);
    const bom = buildBom(p, mats);
    for (const h of basicGateExtraHardware('double', mats)) {
      const line = bom.find((l) => l.materialId === h.materialId);
      expect(line?.geometricQty, h.name).toBe(1);
    }
    // šarka i brava ostaju one izabrane u projektu (ne dupliraju se iz sastavnice)
    expect(bom.filter((l) => pairRoleOf(mats.find((m) => m.id === l.materialId)) === 'hinge' && !l.materialId.startsWith('mat_hinge_')).length).toBe(0);
    expect(bom.some((l) => l.materialId === 'mat_hinge_standard')).toBe(true);
    expect(bom.some((l) => l.materialId === 'mat_lock_standard')).toBe(true);
    // spisak okova za proizvodnju: isti okov
    const hw = buildHardwareList(p, mats).map((r) => r.item);
    for (const h of basicGateExtraHardware('double', mats)) expect(hw).toContain(h.name);
  });

  it('jednokrilna: bez prihvatnika i zasuna (nema ih ni u sastavnici)', () => {
    const p = createProject('t', [createGate('single', { widthMm: 1500, heightMm: 1500 })]);
    const ids = buildBom(p, mats).map((l) => l.materialId);
    for (const h of basicGateExtraHardware('double', mats)) expect(ids).not.toContain(h.materialId);
  });
});
