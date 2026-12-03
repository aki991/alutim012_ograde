import { describe, expect, it } from 'vitest';
import { gateHingeQty, hingeCountFor } from '../domain/gates/hingeRule';
import { emptyDesign, requiredHardware, setDim, systemOf } from '../domain/gates/design';
import { gateBomLines } from '../domain/pricing/calc';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { GateArt } from '../components/gates/GateArt';
import { createGate } from '../domain/models/factories';
import { specVars } from '../domain/models/spec';

describe('pravilo broja šarki po krilu', () => {
  it('visina preko 1500 mm: 3 šarke bez obzira na širinu', () => {
    expect(hingeCountFor(800, 1501)).toBe(3);
    expect(hingeCountFor(800, 2000)).toBe(3);
  });
  it('visina do 1500 mm, a širina preko 1200 mm: 3 šarke', () => {
    expect(hingeCountFor(1201, 1500)).toBe(3);
    expect(hingeCountFor(1201, 1000)).toBe(3);
  });
  it('inače 2 šarke (granice su uključene u 2)', () => {
    expect(hingeCountFor(1200, 1500)).toBe(2);
    expect(hingeCountFor(900, 1200)).toBe(2);
  });
  it('dvokrilna: pravilo važi za svako krilo posebno', () => {
    const g = createGate('double', { heightMm: 1400, unequalLeaves: true, leftLeafMm: 900 });
    expect(gateHingeQty(g, 3000)).toEqual({ left: 2, right: 3 }); // levo 900, desno 2080
    const eq = createGate('double', { heightMm: 1400 });
    expect(gateHingeQty(eq, 2000)).toEqual({ left: 2, right: 2 }); // 990 po krilu
  });
  it('pešačka i jednokrilna: količina u sastavnici prati pravilo', () => {
    const g = createGate('single', { heightMm: 1800 });
    expect(requiredHardware(g, systemOf(g), gateHingeQty(g, 1000)).find((r) => r.role === 'hinge')?.qty).toBe(3);
    const low = createGate('pedestrian', { heightMm: 1200 });
    expect(requiredHardware(low, systemOf(low), gateHingeQty(low, 1000)).find((r) => r.role === 'hinge')?.qty).toBe(2);
  });
  it('promenljiva HINGES u formulama sastavnice', () => {
    const g = createGate('single'); const p = g.params;
    expect(specVars({ modelId: g.infillModelId, widthMm: 1000, heightMm: 1800, axisMm: 1100, params: p }).HINGES).toBe(3);
    expect(specVars({ modelId: g.infillModelId, widthMm: 1000, heightMm: 1400, axisMm: 1100, params: p }).HINGES).toBe(2);
  });
});

describe('„Broj šarki po krilu“ iz mera kapije', () => {
  const withCount = (type: 'pedestrian' | 'double', n: number) => {
    const g = createGate(type, { heightMm: 1500 });
    return { ...g, design: setDim(g.design ?? emptyDesign(systemOf(g)), 'hingeCount', n) };
  };
  it('ima prednost nad pravilom: sastavnica, nepoznata oznaka i upisana šarka', () => {
    const g = withCount('pedestrian', 3);
    expect(gateHingeQty(g, 1000)).toEqual({ left: 3, right: 3 });
    // šarka nije upisana: red „nepoznata oznaka“ sa 3 komada
    expect(gateBomLines(g, 1000, []).find((l) => l.materialId === 'gate-unknown:hinge')?.qty).toBe(3);
    // šarka je upisana ranije sa 2 komada: prati zadat broj
    const named = { ...g, design: { ...g.design, hardware: [{ id: 'h1', role: 'hinge' as const, name: 'Šarka X', status: 'radionica' as const, qty: 2, materialId: 'mat_x' }] } };
    expect(gateBomLines(named, 1000, []).find((l) => l.materialId === 'mat_x')?.qty).toBe(3);
    // bez zadatog broja važi pravilo
    expect(gateHingeQty(createGate('pedestrian', { heightMm: 1500 }), 1000)).toEqual({ left: 2, right: 2 });
  });
  it('bez zadatog broja: upisana šarka prati pravilo kao crtež (visina 1600 mm → 3), i kad je upisana sa 2', () => {
    const g = createGate('pedestrian', { heightMm: 1600 });
    const named = { ...g, design: { ...(g.design ?? emptyDesign(systemOf(g))), hardware: [{ id: 'h1', role: 'hinge' as const, name: 'Šarka X', status: 'radionica' as const, qty: 2, materialId: 'mat_x' }] } };
    expect(gateBomLines(named, 1000, []).find((l) => l.materialId === 'mat_x')?.qty).toBe(3);
    // ostali okovi zadržavaju upisanu količinu
    const lock = { ...named, design: { ...named.design, hardware: [{ id: 'h2', role: 'lock' as const, name: 'Brava', status: 'radionica' as const, qty: 2, materialId: 'mat_l' }] } };
    expect(gateBomLines(lock, 1000, []).find((l) => l.materialId === 'mat_l')?.qty).toBe(2);
  });
  it('dvokrilna: zadat broj važi za svako krilo', () => {
    expect(gateHingeQty(withCount('double', 4), 3000)).toEqual({ left: 4, right: 4 });
  });
  it('crtež kapije ima zadat broj šarki i kad razmak i gornja šarka nisu zadati', () => {
    for (const n of [2, 3, 4]) {
      const svg = renderToStaticMarkup(createElement('svg', null, createElement(GateArt, { gate: withCount('pedestrian', n), x: 0, y: 0, w: 1000, h: 1500, hex: '#888888', px: 1 })));
      // svaka šarka: dva lista 40 × 60
      expect((svg.match(/width="40" height="60"/g) ?? []).length).toBe(2 * n);
    }
  });
});
