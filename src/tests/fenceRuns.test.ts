import { describe, expect, it } from 'vitest';
import { computeLayout, fenceRuns } from '../domain/geometry/layout';
import { createCorner, createFence, createOpening, createProject } from '../domain/models/factories';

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
});
