import { describe, expect, it } from 'vitest';
import { createFence, createGate, createProject } from '../domain/models/factories';
import { computeLayout, outerWidthMm } from '../domain/geometry/layout';
import { setOuterWidth } from '../domain/geometry/operations';
import { gateOuterDims } from '../components/editor/FrontView';

const project = () => createProject('Kapija', [createFence({ widthMm: 2000, modelId: 'picket_narrow' }), createGate('single'), createFence({ widthMm: 2000, modelId: 'picket_narrow' })]);

describe('kota kapije sa stubovima', () => {
  it('kota ide od spoljne ivice levog do spoljne ivice desnog stuba kapije', () => {
    const p = project();
    const layout = computeLayout(p);
    const dims = gateOuterDims(layout);
    expect(dims).toHaveLength(1);
    const d = dims[0];
    expect(d.li.item.kind).toBe('gate');
    expect(d.x2 - d.x1).toBeCloseTo(outerWidthMm(p, d.li.index), 6);
  });
  it('klizna kapija nema tu kotu, ograda i otvori takođe ne', () => {
    const p = createProject('Klizna', [createFence({ widthMm: 2000, modelId: 'picket_narrow' }), createGate('sliding')]);
    expect(gateOuterDims(computeLayout(p))).toHaveLength(0);
  });
  it('izmena kote menja širinu kapije, a stubovi ostaju iste širine', () => {
    const p = project();
    const gate = p.items[1];
    const before = computeLayout(p);
    const outer = outerWidthMm(p, 1);
    const next = setOuterWidth(p, gate.id, outer + 150);
    expect(outerWidthMm(next, 1)).toBeCloseTo(outer + 150, 6);
    expect(next.items[1].widthMm).toBe(gate.widthMm + 150);
    expect(next.posts.map((x) => x.widthMm)).toEqual(p.posts.map((x) => x.widthMm));
    // susedna polja ograde se ne menjaju
    expect(next.items[0].widthMm).toBe(p.items[0].widthMm);
    expect(next.items[2].widthMm).toBe(p.items[2].widthMm);
    const after = computeLayout(next);
    expect(after.items[1].clearWidth - before.items[1].clearWidth).toBeCloseTo(150, 6);
  });
});
