import { afterAll, describe, expect, it } from 'vitest';
import { MODEL_MATERIALS } from '../data/modelMaterials';
import { chordNext, defaultRadius, panelPoses, panelStarts, panelWidthOf, pathPoint, railLayout, railPath } from '../domain/gates/radiusGate';
import { resolveSliding, slidingBom, specFromPreset, variantTitle, type SlidingSpec } from '../domain/gates/slidingAssembly';
import { partsFor } from '../domain/gates/slidingParts';
import { leafWidthsForSpec } from '../domain/geometry/gates';
import { DEFAULT_MODEL_ID } from '../domain/models/catalog';
import { registerCustomModels } from '../domain/models/customRegistry';
import { createGate, createProject } from '../domain/models/factories';
import { modelWithFrame } from '../domain/models/frame';
import { builtinToCustom } from '../domain/models/fromBuiltin';
import type { Gate } from '../domain/models/types';
import { buildCutList } from '../domain/pricing/production';
import { SEED_MATERIALS } from './fixtures/materials';

const radiusSpec = (patch: Partial<SlidingSpec['radius']> = {}): { spec: SlidingSpec; W: number; H: number } => {
  const d = specFromPreset('klizna_sina_rucna');
  return { spec: { ...d.spec, drawnLeaf: true, heightTotal: true, radius: { ...defaultRadius(d.frameWidth), ...patch } }, W: d.frameWidth, H: d.frameHeight + d.spec.frameBottomY };
};
const check = (r: ReturnType<typeof resolveSliding>, key: string) => r.checks.find((c) => c.key === key);

describe('radijus klizna kapija: šina i platna', () => {
  it('polazno: 3 platna na 3000 mm, razmak 30 mm, lom 150 mm iza krila, luk 90° R 1500', () => {
    const r = defaultRadius(3000);
    expect(r).toMatchObject({ panels: 3, radiusMm: 1500, angleDeg: 90, gapMm: 30 });
    expect(panelWidthOf(r, 3000)).toBeCloseTo((3000 - 60) / 3, 6);
    expect(panelStarts(r, 3000)).toEqual([0, 1010, 2020]);
  });

  it('tačka šine: pravo do loma, pa luk ka dvorištu, pa pravo u pravcu kraja luka', () => {
    const p = railPath(defaultRadius(3000), 3000, -350);
    expect(pathPoint(p, 1000)).toMatchObject({ x: 1000, z: 0 });
    const q = pathPoint(p, p.bend + (Math.PI / 2) * 1500); // kraj luka od 90°
    expect(q.x).toBeCloseTo(p.bend + 1500, 6); expect(q.z).toBeCloseTo(1500, 6);
    const t = pathPoint(p, p.arcEnd + 500);
    expect(t.x).toBeCloseTo(p.bend + 1500, 6); expect(t.z).toBeCloseTo(2000, 6);
  });

  it('tetiva između dva točkića istog platna je uvek širina platna (i na luku)', () => {
    const r = defaultRadius(3000); const p = railPath(r, 3000, -350);
    for (const s0 of [0, p.bend - 200, p.bend + 300, p.arcEnd - 100]) {
      const s1 = chordNext(p, s0, 800);
      const a = pathPoint(p, s0); const b = pathPoint(p, s1);
      expect(Math.hypot(b.x - a.x, b.z - a.z)).toBeCloseTo(800, 3);
    }
  });

  it('zatvoreno su platna u ravni ograde na svojim mestima; otvoreno zadnje platno skreće ka dvorištu', () => {
    const r = defaultRadius(3000); const p = railPath(r, 3000, -350);
    const closed = panelPoses(r, 3000, p, 0);
    closed.forEach((q, i) => { expect(q.front.x).toBeCloseTo(panelStarts(r, 3000)[i], 6); expect(q.front.z).toBe(0); expect(q.dir.x).toBeCloseTo(1, 9); });
    const open = panelPoses(r, 3000, p, 2900);
    expect(open[2].dir.z).toBeGreaterThan(0.5); // zadnje platno je na luku
    expect(Math.abs(open[0].front.x - 2900)).toBeLessThan(5); // prednja ivica na punom hodu ostaje kod kraja hoda (platno tek počinje da skreće)
  });

  it('šina: pravi deo do loma, luk koliko se koristi i produžetak do iza zadnjeg točkića na punom hodu', () => {
    const r = defaultRadius(3000);
    const l = railLayout(r, 3000, -350, 2900);
    expect(l.straight).toBe(3150 + 350);
    expect(l.total).toBeCloseTo(l.straight + l.arc + l.tail, 6);
    const last = panelPoses(r, 3000, l, 2900)[2].sWheels[1];
    expect(l.end).toBeCloseTo(last + 200, 6);
  });
});

describe('radijus klizna kapija: sklop, provere i sastavnica', () => {
  it('točkići: po dva na svakom platnu; šarke između platana; nema graničnika na pravoj šini', () => {
    const { spec, W, H } = radiusSpec();
    const res = resolveSliding(spec, W, H);
    const wheels = res.components.find((c) => c.key === 'wheels')!;
    expect(wheels.shapes.filter((s) => s.t === 'circle')).toHaveLength(6);
    const hinges = res.components.find((c) => c.key === 'hinges')!;
    expect(hinges.moving).toBe(true);
    expect(hinges.shapes).toHaveLength(2 * 2); // 2 spoja × 2 šarke (krilo do 1500 mm)
    expect(res.components.some((c) => c.key === 'stop')).toBe(false);
    expect(variantTitle(spec)).toBe('Radijus na šini · ručna');
  });

  it('sastavnica: šina u tri dela, točkići 2 × broj platana, šarke po spojevima', () => {
    const { spec, W, H } = radiusSpec({ panels: 4 });
    const bom = slidingBom(resolveSliding(spec, W, H));
    const by = (k: string) => bom.find((b) => b.key === k);
    expect(by('rail')?.name).toMatch(/pravi deo/);
    expect(by('railArc')?.name).toMatch(/savijena R 1500/);
    expect(by('wheels')?.qty).toBe(8);
    expect(by('hinges')?.qty).toBe(3 * 2);
  });

  it('motorna: letva po platnima (svako platno nosi svoj komad)', () => {
    const d = specFromPreset('klizna_sina_motorna');
    const spec: SlidingSpec = { ...d.spec, drawnLeaf: true, radius: defaultRadius(d.frameWidth) };
    const res = resolveSliding(spec, d.frameWidth, d.frameHeight + d.spec.frameBottomY);
    expect(res.components.find((c) => c.key === 'rack')!.shapes).toHaveLength(3);
  });

  it('lom šine pre kraja zatvorene kapije je greška; preuzak radijus za platno je greška', () => {
    const a = radiusSpec({ bendAtMm: 2000 });
    expect(check(resolveSliding(a.spec, a.W, a.H), 'radiusBend')?.level).toBe('error');
    const b = radiusSpec({ panels: 2, radiusMm: 500 });
    expect(check(resolveSliding(b.spec, b.W, b.H), 'radiusPanel')?.level).toBe('error');
    const c = radiusSpec();
    expect(check(resolveSliding(c.spec, c.W, c.H), 'radiusBend')?.level).toBe('ok');
  });

  it('delovi u podešavanjima: šarke samo kod radijus kapije, graničnik samo kod obične', () => {
    expect(partsFor('ground_rail', 'manual', true).map((p) => p.key)).toContain('hinges');
    expect(partsFor('ground_rail', 'manual', true).map((p) => p.key)).not.toContain('stop');
    expect(partsFor('ground_rail', 'manual').map((p) => p.key)).not.toContain('hinges');
    expect(partsFor('ground_rail', 'manual').map((p) => p.key)).toContain('stop');
  });
});

const mats = [...MODEL_MATERIALS, ...SEED_MATERIALS.filter((s) => !MODEL_MATERIALS.some((m) => m.id === s.id))];
afterAll(() => registerCustomModels([], []));

describe('radijus klizna kapija u projektu: krojna lista po platnu', () => {
  it('svako platno je krilo modela: ram se seče za širinu platna, onoliko puta koliko ima platana', () => {
    const base = builtinToCustom(DEFAULT_MODEL_ID, mats, 'cm_rad', 2960, 1285);
    const framed = modelWithFrame({ ...base, kind: 'gate' }, mats.find((m) => m.name.includes('40×40'))!, mats);
    if ('error' in framed) throw new Error(framed.error);
    registerCustomModels([framed], mats);
    const { spec } = radiusSpec();
    const gate = { ...createGate('sliding'), opening: 'right', infillModelId: 'cm_rad', sliding: spec, heightMm: 1400 } as Gate;
    const project = createProject('p', [gate]);
    const li = { clearStart: 0, clearEnd: 3000 };
    expect(leafWidthsForSpec(gate, li.clearStart, li.clearEnd)).toHaveLength(3);
    const rows = buildCutList(project, undefined, mats);
    expect(rows.length).toBeGreaterThan(0);
  });
});
