import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { SEED_SETTINGS } from '../data/seed';
import { createProject } from '../domain/models/factories';
import { Catalog } from '../components/editor/Catalog';
import { FrontView } from '../components/editor/FrontView';
import { TopView } from '../components/editor/TopView';
import { SlidingPanel } from '../components/gates/SlidingPanel';
import { SlidingAssemblyArt } from '../components/gates/SlidingAssemblyArt';
import { SlidingDesignerPanel } from '../components/gates/SlidingDesignerPanel';
import { gateClearWidth } from '../domain/gates/gateModels';
import type { Gate } from '../domain/models/types';
import { useAppStore } from '../store/useAppStore';

const st = () => useAppStore.getState();
const proj = () => st().projects.find((p) => p.id === st().editor.projectId)!;

function setup() {
  const p = createProject('t', [], null);
  useAppStore.setState({ ready: true, projects: [p], settings: { ...SEED_SETTINGS }, editor: { ...st().editor, projectId: p.id, selection: null, multi: [] } });
}

describe('radijus klizna kapija u projektu', () => {
  it('katalog nudi radijus kliznu kapiju (ručna i motorna) odmah posle samostojeće', () => {
    setup();
    const html = renderToStaticMarkup(<Catalog onBeginDrag={() => undefined} />);
    expect(html).toContain('data-testid="cat-gate-sliding-radius"');
    expect(html).toContain('data-testid="cat-radius-klizna_sina_rucna-add"');
    expect(html).toContain('data-testid="cat-radius-klizna_sina_motorna-add"');
    expect(html.indexOf('cat-gate-sliding-self')).toBeLessThan(html.indexOf('cat-gate-sliding-radius'));
  });

  it('dodavanje iz kataloga: kapija sa platnima; 2D crta svako platno, proba hoda, osnova i panel rade', () => {
    setup();
    const id = st().addSlidingGate({ preset: 'klizna_sina_motorna', radius: true })!;
    const g = proj().items.find((i) => i.id === id) as Gate;
    expect(g.sliding?.radius?.panels).toBe(3);
    expect(g.automation).toBe(true);
    const front = renderToStaticMarkup(<FrontView project={proj()} scale={0.2} />);
    expect(front.match(/data-radius-panel=/g)).toHaveLength(3);
    // proba hoda: platna na punom hodu (zadnje skreće na luk, sa ulice se vidi skraćeno)
    const open = renderToStaticMarkup(<svg><SlidingAssemblyArt gate={g} clearStart={0} clearEnd={3000} clearWidth={3000} floorY={2000} px={5} hex="#333" testPct={100} showDims /></svg>);
    expect(open).toContain('data-pct="100"');
    expect(open).not.toContain('NaN');
    const scales = [...open.matchAll(/scale\(([-\d.e]+) 1\)/g)].map((m) => Number(m[1]));
    expect(Math.min(...scales)).toBeLessThan(0.9);
    const top = renderToStaticMarkup(<TopView project={proj()} scale={0.2} />);
    expect(top).toContain('data-testid="radius-plan"');
    expect(top).not.toContain('NaN');
    const panel = renderToStaticMarkup(<SlidingPanel project={proj()} gate={proj().items.find((i) => i.id === id) as Gate} />);
    expect(panel).toContain('data-testid="sl-radius"');
    expect(panel).toContain('data-testid="sl-check-radiusBend"');
    st().patchSliding(id, { radius: { ...g.sliding!.radius!, panels: 5 } });
    expect(renderToStaticMarkup(<FrontView project={proj()} scale={0.2} />).match(/data-radius-panel=/g)).toHaveLength(5);
  });

  it('crtanje modela (Uredi model): crtež je jedno platno, širina kapije je ukupna; desni panel ima polja radijus kapije', () => {
    setup();
    const id = st().startSlidingDorada('klizna_sina_rucna', undefined, true);
    const m = st().settings.customModels!.find((x) => x.id === id)!;
    expect(m.gate?.clearWidthMm).toBe(3000);
    expect(m.widthMm).toBeCloseTo(980, 0);
    expect(gateClearWidth(m)).toBe(3000);
    const html = renderToStaticMarkup(<SlidingDesignerPanel slideId={id} spec={m.gate!.sliding!} W={3000} leafH={m.heightMm} onSpec={() => undefined} selected={null} onSelect={() => undefined} />);
    expect(html).toContain('Radijus klizna kapija');
    expect(html).toContain('data-testid="sl-radius"');
  });
});

