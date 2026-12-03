import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { GateSketchSvg } from '../components/gates/GateSketch';
import { dimsFor, emptyDesign, requiredHardware, resolveGate, setDim, setSolve, SYSTEM_LABELS, systemOf, type GateDesign } from '../domain/gates/design';
import { defaultRadius } from '../domain/gates/radiusGate';
import { specFromPreset } from '../domain/gates/slidingAssembly';
import { createGate } from '../domain/models/factories';
import type { Gate } from '../domain/models/types';

const radiusGate = (patch: Partial<NonNullable<Gate['sliding']>['radius']> = {}, design?: GateDesign): Gate & { design?: GateDesign } => {
  const d = specFromPreset('klizna_sina_rucna');
  const g = { ...createGate('sliding'), opening: 'right', heightMm: 1400, sliding: { ...d.spec, radius: { ...defaultRadius(3000), ...patch } } } as Gate;
  return { ...g, design: design ?? emptyDesign(systemOf(g)) };
};
const issue = (r: ReturnType<typeof resolveGate>, key: string) => r.issues.filter((i) => i.key === key);

describe('Mere kapije: radijus klizna kapija', () => {
  it('izvedba je radijus (ne samonoseća); kote platana i šine dolaze iz kapije', () => {
    const g = radiusGate();
    expect(systemOf(g)).toBe('radius');
    expect(SYSTEM_LABELS.radius).toBe('Radijus klizna');
    const keys = dimsFor('radius').map((d) => d.key);
    expect(keys).toEqual(expect.arrayContaining(['nP', 'gP', 'Wp', 'hJ', 'bend', 'Rr', 'ang', 'Pz', 'S', 'P']));
    expect(keys).not.toContain('T');
    expect(keys).not.toContain('t1');
    expect(dimsFor('radius').find((d) => d.key === 'L')?.label).toMatch(/sva platna/);
    const r = resolveGate(g, 3000);
    expect(r.values.nP).toMatchObject({ v: 3, origin: 'projekat' });
    expect(r.values.bend.v).toBe(3150);
    expect(r.values.L.v).toBe(3000); // a = b = 0 dok prepust nije unet (platna pokrivaju otvor)
    expect(r.values.Wp.v).toBeCloseTo(980, 6);
    expect(r.leaves).toHaveLength(3);
    expect(r.values.S.origin).toBe('projekat');
    expect(r.derived.railLen).toBeGreaterThan(3000);
    expect(r.derived.railArc).toBeGreaterThan(0);
  });

  it('prostor: bočni duž ograde i dubina u dvorištu iz položaja otvorenih platana', () => {
    let d = emptyDesign('radius');
    for (const [k, x] of [['e', 0], ['R', 100], ['P', 5000], ['Pz', 300]] as const) d = setDim(d, k, x);
    const r = resolveGate(radiusGate({}, d), 3000);
    expect(r.values.S.v).toBe(3000);
    expect(r.derived.Zmin).toBeGreaterThan(300);
    expect(issue(r, 'Pz')[0]?.level).toBe('error');
    expect(r.derived.shortfall).toBe(0);
  });

  it('lom šine ispod zatvorene kapije i preveliko platno za radijus su greške; širina platna u sukobu traži izbor', () => {
    expect(issue(resolveGate(radiusGate({ bendAtMm: 2000 }), 3000), 'bend')[0]?.level).toBe('error');
    expect(issue(resolveGate(radiusGate({ panels: 2, radiusMm: 500 }), 3000), 'Rr')[0]?.level).toBe('error');
    const d = setSolve(setDim(emptyDesign('radius'), 'Wp', 900), 'radP', null);
    const r = resolveGate(radiusGate({}, d), 3000);
    expect(r.equations.find((e) => e.id === 'radP')?.residual).toBeCloseTo(3000 - 3 * 900 - 60, 6);
    expect(r.issues.some((i) => i.eq === 'radP' && i.level === 'error')).toBe(true);
  });

  it('okovi: točkići 2 × platna, šarke po spojevima', () => {
    const hw = requiredHardware(radiusGate({ panels: 4 }), 'radius');
    expect(hw.find((h) => h.role === 'wheel')?.qty).toBe(8);
    expect(hw.find((h) => h.role === 'hinge')?.qty).toBe(3 * 2);
    expect(hw.some((h) => h.role === 'trolley')).toBe(false);
  });

  it('skica: platna sa šarkama i točkićima, šina sa lomom, osnova sa lukom; bez repa i kolica', () => {
    const g = radiusGate({ panels: 4 });
    for (const showDims of [true, false]) {
      const html = renderToStaticMarkup(<GateSketchSvg gate={g} res={resolveGate(g, 3000)} showDims={showDims} />);
      expect(html).toContain('data-system="radius"');
      expect(html.match(/data-testid="sk-radius-panel-/g)).toHaveLength(4);
      expect(html.match(/data-testid="sk-radius-wheel"/g)).toHaveLength(8);
      expect(html.match(/data-testid="sk-radius-hinge"/g)).toHaveLength(3 * 2);
      expect(html.match(/data-testid="sk-plan-panel-/g)).toHaveLength(4);
      expect(html).toContain('data-testid="sk-radius-bend"');
      expect(html).toContain('data-testid="sk-dim-Rr"');
      expect(html).not.toContain('NaN');
      expect(html).not.toContain('>rep<');
    }
    const left = renderToStaticMarkup(<GateSketchSvg gate={{ ...g, opening: 'left' }} res={resolveGate({ ...g, opening: 'left' }, 3000)} />);
    expect(left).toContain('ulevo');
    expect(left).not.toContain('NaN');
  });
});
