import { describe, expect, it } from 'vitest';
import { computeLayout, fenceRuns } from '../domain/geometry/layout';
import { createCorner, createFence, createGate, createOpening, createProject } from '../domain/models/factories';
import { setRunLength, setTotalLock } from '../domain/geometry/operations';

const withPosts = (p: ReturnType<typeof createProject>, w = 100) => ({ ...p, posts: p.posts.map((x) => ({ ...x, widthMm: w })) });

describe('kota dužine ograde između praznih otvora', () => {
  it('platno, prazan otvor, platno: dužina svakog dela od spoljne ivice do spoljne ivice stuba (kao na skici 1.700 + 1.700)', () => {
    const p = withPosts(createProject('t', [createFence({ widthMm: 1600 }), createOpening({ widthMm: 1650 }), createFence({ widthMm: 1600 })]));
    const runs = fenceRuns(computeLayout(p));
    expect(runs.map((r) => r.x2 - r.x1)).toEqual([1700, 1700]);
    expect(runs.map((r) => [r.from, r.to])).toEqual([[0, 0], [2, 2]]);
  });

  it('više platana u delu, otvor na kraju; bez praznog otvora nema kote (to je ukupna dužina)', () => {
    const p = withPosts(createProject('t', [createFence({ widthMm: 2000 }), createFence({ widthMm: 1500 }), createOpening({ widthMm: 1000 }), createFence({ widthMm: 1800 }), createOpening({ widthMm: 500 })]));
    expect(fenceRuns(computeLayout(p)).map((r) => r.x2 - r.x1)).toEqual([3600, 1900]);
    expect(fenceRuns(computeLayout(withPosts(createProject('t', [createFence(), createFence()]))))).toEqual([]);
  });

  it('ugaoni spoj ne deli ogradu', () => {
    const p = withPosts(createProject('t', [createFence({ widthMm: 1600 }), createCorner(), createFence({ widthMm: 1600 })]));
    expect(fenceRuns(computeLayout(p))).toEqual([]);
  });

  it('izmena kote dela ograde: platna tog dela dobijaju istu meru, kapija, otvor i drugi deo ostaju isti', () => {
    const p = withPosts(createProject('t', [createFence({ widthMm: 1600 }), createGate('pedestrian', { widthMm: 1120 }), createFence({ widthMm: 1600 }), createOpening({ widthMm: 1650 }), createFence({ widthMm: 1600 })]));
    const before = fenceRuns(computeLayout(p));
    const res = setRunLength(p, 0, 5000);
    expect(res.reason).toBeUndefined();
    const q = res.project;
    const after = fenceRuns(computeLayout(q));
    expect(after[0].x2 - after[0].x1).toBe(5000);
    expect(after[1].x2 - after[1].x1).toBe(before[1].x2 - before[1].x1);
    expect(q.items[1].widthMm).toBe(1120);
    expect(q.items[3].widthMm).toBe(1650);
    expect(q.items[4].widthMm).toBe(1600);
    // oba platna dela imaju istu spoljnu meru (±1 mm od zaokruživanja)
    expect(Math.abs(q.items[0].widthMm - q.items[2].widthMm)).toBeLessThanOrEqual(1);
    // ukupna dužina se menja za istu razliku
    expect(computeLayout(q).occupiedMm - computeLayout(p).occupiedMm).toBe(5000 - (before[0].x2 - before[0].x1));
  });

  it('izmena kote dela ograde: zaključana ukupna dužina i premala mera daju razlog, bez izmene', () => {
    const p = withPosts(createProject('t', [createFence({ widthMm: 1600 }), createOpening({ widthMm: 1650 }), createFence({ widthMm: 1600 })]));
    const locked = setRunLength(setTotalLock(p, true), 0, 1900);
    expect(locked.reason).toMatch(/zaključana/);
    const tooBig = setRunLength(p, 2, 300);
    expect(tooBig.reason).toMatch(/uža od dozvoljenih/);
    expect(tooBig.project).toBe(p);
    expect(setRunLength(p, 2, 1900).project.items.map((it) => it.widthMm)).toEqual([1600, 1650, 1800]);
  });
});
