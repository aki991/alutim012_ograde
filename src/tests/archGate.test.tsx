import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { archLeaf, archModelId, defaultArch, pickTube, type ArchSpec } from '../domain/gates/archGate';
import { resolveSliding, specFromPreset, variantTitle } from '../domain/gates/slidingAssembly';
import { basicGateRows } from '../domain/gates/basicBom';
import { gateModelsFor } from '../domain/gates/gateModels';
import { DEFAULT_MODEL_ID, projectModelId } from '../domain/models/catalog';
import { customModelOf, customPartsFor, registerCustomModels } from '../domain/models/customRegistry';
import { partCutLength, zBody, zExtentTop } from '../domain/models/custom';
import { materialShape } from '../domain/models/materialShape';
import type { Gate, Material } from '../domain/models/types';
import { buildCutList } from '../domain/pricing/production';
import { changeModelAll } from '../domain/geometry/operations';
import { SLIDING_CARDS, slidingHiddenKey } from '../components/editor/Catalog';
import { ArchFields } from '../components/gates/ArchFields';
import { SEED_SETTINGS } from '../data/seed';
import { useAppStore } from '../store/useAppStore';
import { SEED_MATERIALS } from './fixtures/materials';

const base = SEED_MATERIALS.find((m) => m.id === 'mat_ram_cev')!;
const tube = (id: string, a: number, b: number): Material => ({ ...base, id, sku: id.toUpperCase(), name: `Kvadratna cev ${a}×${b}×2 mm` });
const MATS: Material[] = [...SEED_MATERIALS, tube('t8040', 80, 40), tube('t4020', 40, 20), tube('t8020', 80, 20), tube('t6020', 60, 20)];
const W = 4000; const H = 1500;

afterAll(() => registerCustomModels([], []));

describe('lučna klizna kapija: krilo', () => {
  it('bez izbora materijala uzima cevi sa skice majstora (80×40, 40×20, 80×20, Γ 80×20 + 60×20)', () => {
    expect(pickTube(MATS, 80, 40)?.id).toBe('t8040');
    const l = archLeaf(defaultArch(), W, H, MATS);
    const by = (id: string) => l.parts.find((p) => p.id === id)!;
    expect(by('ar_l').materialId).toBe('t8040');
    expect(by('ar_b').materialId).toBe('t8040');
    expect(by('ar_arc').materialId).toBe('t4020');
    // 80×20 postoji i u cenovniku (Ekoluka): uzima se prva cev tačne mere
    const is8020 = (id: string) => { const m = MATS.find((x) => x.id === id)!; return /80×20/.test(m.name); };
    expect(is8020(by('ar_p1').materialId)).toBe(true);
    expect(is8020(by('ar_gf').materialId)).toBe(true);
    expect(by('ar_gl').materialId).toBe('t6020');
    expect(l.frameFace).toBe(80); // spreda se vidi 80 od 80×40
    expect(l.issues.filter((i) => i.level === 'error')).toEqual([]);
  });

  it('kontra luk: vrh na sredini niži od krajeva za dubinu luka; uspravne do donje ivice luka sa kosim rezom', () => {
    const l = archLeaf({ ...defaultArch(), sagMm: 300 }, W, H, MATS);
    expect(l.topMid).toBeCloseTo(H - 300, 3);
    expect(l.minUnder).toBeCloseTo(H - 300 - 40, 3); // savijena cev 40×20, spreda se vidi 40
    const pickets = l.parts.filter((p) => p.id.startsWith('ar_p'));
    expect(pickets.length).toBe(l.pickets.count);
    expect(l.pickets.gapMm).toBeLessThanOrEqual(40 + 1e-9);
    // uspravna uz bočnu stranicu je duža od one na sredini (luk je ulegnut)
    const edge = pickets[0]; const mid = pickets[Math.floor(pickets.length / 2)];
    expect(edge.lengthMm).toBeGreaterThan(mid.lengthMm + 200);
    expect(edge.endCuts).toBeDefined();
  });

  it('Γ vođica ide celom dužinom krila, na strani stubova (ispred rama, +Z); polazno 50 mm ispod najniže tačke luka; visina se zadaje', () => {
    const l = archLeaf(defaultArch(), W, H, MATS);
    const gf = l.parts.find((p) => p.id === 'ar_gf')!; const gl = l.parts.find((p) => p.id === 'ar_gl')!;
    expect(gf.lengthMm).toBe(W); expect(gl.lengthMm).toBe(W);
    // ram 80×40 (dubina 40): vodoravni krak 80×20 položen od lica rama (z 20…100), uspravni 60×20 visi sa njegovog kraja (z 80…100)
    expect(gf.z).toBeCloseTo(60, 6); expect(gl.z).toBeCloseTo(90, 6);
    expect(l.guide!.legZ0).toBeCloseTo(80, 6); expect(l.guide!.legZ1).toBeCloseTo(100, 6);
    expect(l.guide!.top).toBe(Math.floor(l.minUnder - 50));
    const set = archLeaf({ ...defaultArch(), guide: { on: true, heightMm: 900 } }, W, H, MATS);
    expect(set.guide!.top).toBe(900);
    expect(archLeaf({ ...defaultArch(), guide: { on: true, heightMm: 1300 } }, W, H, MATS).issues.some((i) => i.field === 'arch.guide.heightMm' && i.level === 'warn')).toBe(true);
    expect(archLeaf({ ...defaultArch(), guide: { on: false } }, W, H, MATS).parts.some((p) => p.id.startsWith('ar_g'))).toBe(false);
  });

  it('izabrani materijali i vidljiva strana menjaju krilo; predubok luk je greška', () => {
    const spec: ArchSpec = { ...defaultArch(), frameMaterialId: 't8020', frameFace: 'narrow', bentMaterialId: 't6020' };
    const l = archLeaf(spec, W, H, MATS);
    expect(l.frameFace).toBe(20);
    expect(l.parts.find((p) => p.id === 'ar_arc')!.materialId).toBe('t6020');
    expect(archLeaf({ ...defaultArch(), sagMm: 2000 }, W, H, MATS).issues.some((i) => i.field === 'arch.sagMm' && i.level === 'error')).toBe(true);
  });

  it('savijena cev: krojna dužina je razvijena dužina luka (duža od tetive)', () => {
    const l = archLeaf(defaultArch(), W, H, MATS);
    const arc = l.parts.find((p) => p.id === 'ar_arc')!;
    const shape = materialShape(MATS.find((m) => m.id === 't4020')!);
    expect(partCutLength(arc, shape)).toBeGreaterThan(arc.lengthMm);
    expect(partCutLength(arc, shape)).toBeCloseTo(l.arcLengthMm, 0);
  });
});

describe('lučna klizna kapija: okov i model u projektu', () => {
  it('gornja vođica je na visini uspravnog kraka Γ vođice', () => {
    const d = specFromPreset('klizna_sina_rucna');
    const arch = defaultArch();
    registerCustomModels([], MATS);
    const res = resolveSliding({ ...d.spec, drawnLeaf: true, arch }, d.frameWidth, d.frameHeight + d.spec.frameBottomY);
    const l = archLeaf(arch, d.frameWidth, d.frameHeight, MATS);
    const ug = res.components.find((c) => c.key === 'upperGuide')!.shapes[0] as { y: number; h: number };
    const legMid = d.spec.frameBottomY + (l.guide!.legY0 + l.guide!.legY1) / 2;
    expect(ug.y + ug.h / 2).toBeCloseTo(legMid, 0);
    expect(variantTitle({ ...d.spec, arch })).toMatch(/Lučna/);
  });

  it('registar sastavlja krilo za zadate mere; 3D valjci hvataju Γ krak', () => {
    const arch = defaultArch();
    registerCustomModels([{ id: archModelId(arch), name: 'Lučna klizna kapija', kind: 'gate', archAuto: true, arch, widthMm: 3000, heightMm: 1500, color: 'RAL 7016', parts: [], updatedAt: '' }], MATS);
    const ps = customPartsFor(archModelId(arch), 5000, 1600, '#333');
    const gl = ps.find((p) => p.part.id === 'ar_gl')!;
    expect(gl.part.lengthMm).toBe(5000);
    const zt = zExtentTop(ps, 1600)!;
    expect(zt.depth).toBeCloseTo(20, 6);
    // okov (točkići, šina, prihvatnik) stoji u sredini rama: Γ ne ulazi u telo krila; Γ krak je ispred rama (ka stubu)
    const body = zBody(ps)!;
    expect(body.mid).toBeCloseTo(0, 6); expect(body.depth).toBeCloseTo(40, 6);
    expect(zt.mid - body.mid).toBeCloseTo(90, 6);
    expect(customModelOf('cm_arch_preview')?.arch).toBeDefined();
  });

  it('krojna lista lučne kapije: ram, savijena cev (razvijena dužina), uspravne i Γ vođica', () => {
    useAppStore.setState({ materials: MATS, projects: [], settings: { ...SEED_SETTINGS, customModels: [] } });
    registerCustomModels([], MATS);
    const st = useAppStore.getState();
    st.newProjectFromSliding({ preset: 'klizna_sina_rucna', arch: true });
    const p = useAppStore.getState().projects[0];
    const g = p.items.find((i) => i.kind === 'gate') as Gate;
    expect(g.sliding?.arch).toBeDefined();
    expect(g.infillModelId).toBe(archModelId(g.sliding!.arch!));
    expect(p.name).toMatch(/lučna/);
    const rows = buildCutList(p, undefined, MATS);
    const parts = rows.map((r) => r.part).join(' | ');
    expect(parts).toMatch(/luk/i);
    expect(parts).toMatch(/Γ vođica/);
    expect(rows.some((r) => r.note && /savija se u luk/.test(r.note))).toBe(true);
    // ograda projekta se ne čita iz krila lučne kapije, a promena modela ograde ne menja krilo
    expect(projectModelId(p.items)).toBeNull();
    const q = changeModelAll(p, DEFAULT_MODEL_ID);
    expect((q.items.find((i) => i.kind === 'gate') as Gate).infillModelId).toBe(g.infillModelId);
  });

  it('izmena luka u projektu prebacuje krilo na model sa tim podešavanjima', () => {
    const p = useAppStore.getState().projects[0];
    const g = p.items.find((i) => i.kind === 'gate') as Gate;
    const next = { ...g.sliding!.arch!, sagMm: 450 };
    useAppStore.getState().patchSliding(g.id, { arch: next });
    const g2 = useAppStore.getState().projects[0].items.find((i) => i.kind === 'gate') as Gate;
    expect(g2.sliding?.arch?.sagMm).toBe(450);
    expect(g2.infillModelId).toBe(archModelId(next));
    expect(customModelOf(archModelId(next))?.arch?.sagMm).toBe(450);
  });
});

describe('lučna klizna kapija: katalog i Modeli kapija', () => {
  beforeEach(() => registerCustomModels([], MATS));
  it('kartica odmah posle radijus klizne, sa svojim ključem za brisanje iz biblioteke', () => {
    const ids = SLIDING_CARDS.map((c) => c.id);
    expect(ids.indexOf('sliding-arch')).toBe(ids.indexOf('sliding-radius') + 1);
    expect(slidingHiddenKey('klizna_sina_rucna', false, true)).toBe('gate:arch:klizna_sina_rucna');
  });

  it('moji modeli lučne kapije se nude samo na lučnoj kartici; automatski modeli krila nikad', () => {
    const arch = defaultArch();
    const gate = { gateType: 'sliding' as const, sliding: { ...specFromPreset('klizna_sina_rucna').spec, arch } };
    const list = [
      { id: 'cm_mine', name: 'Moja lučna', kind: 'gate' as const, arch, widthMm: 4000, heightMm: 1500, color: 'RAL 7016', parts: [], updatedAt: '', gate: gate as never },
      { id: archModelId(arch), name: 'auto', kind: 'gate' as const, archAuto: true, arch, widthMm: 4000, heightMm: 1500, color: 'RAL 7016', parts: [], updatedAt: '', gate: gate as never },
    ];
    expect(gateModelsFor(list, 'sliding', DEFAULT_MODEL_ID, 'ground_rail', false, true).map((m) => m.id)).toEqual(['cm_mine']);
    expect(gateModelsFor(list, 'sliding', DEFAULT_MODEL_ID, 'ground_rail', false)).toEqual([]);
  });

  it('sastavnica osnovne lučne kapije ima krilo i okov na šini', () => {
    const rows = basicGateRows('arch', DEFAULT_MODEL_ID, [], MATS);
    expect(rows.some((r) => r.group === 'Krilo lučne kapije')).toBe(true);
    expect(rows.some((r) => r.group !== 'Krilo lučne kapije')).toBe(true);
  });

  it('podešavanja: luk, materijali rama, savijene cevi, uspravnih i Γ, visina Γ', () => {
    useAppStore.setState({ materials: MATS });
    const html = renderToStaticMarkup(<ArchFields arch={defaultArch()} W={W} leafH={H} onChange={() => undefined} />);
    for (const t of ['sl-arch-sagMm', 'sl-arch-mat-frame', 'sl-arch-mat-bent', 'sl-arch-mat-picket', 'sl-arch-mat-flange', 'sl-arch-mat-leg', 'sl-arch-guide.heightMm', 'sl-arch-guide-on', 'sl-arch-picketGapMm']) expect(html).toContain(`data-testid="${t}"`);
  });
});
