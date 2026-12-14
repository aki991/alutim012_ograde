import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { archFenceOf, archLeaf, archModelId, archPicketsOf, archSpecFor, defaultArch, pickTube, type ArchSpec } from '../domain/gates/archGate';
import { isPartOn } from '../domain/gates/slidingParts';
import type { CustomModel } from '../domain/models/custom';
import { resolveSliding, specFromPreset, variantTitle } from '../domain/gates/slidingAssembly';
import { basicGateRows } from '../domain/gates/basicBom';
import { gateModelsFor } from '../domain/gates/gateModels';
import { DEFAULT_MODEL_ID, projectModelId } from '../domain/models/catalog';
import { customModelOf, customPartsFor, registerCustomModels } from '../domain/models/customRegistry';
import { arcEta, arcGeom, partCutLength, zBody, zExtentTop } from '../domain/models/custom';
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
const CAP_H = 6 + 34; // čep 80×20: okovratnik 6 mm i kupola 0,425 × 80

/** model ograde „Vertikalne tarabice 80×20“: tarabice sa čepom na razmaku 50 mm, prečke iza njih; prekidač za lučnu kapiju */
const fence = (archGate = true): CustomModel => {
  const bar = (i: number) => ({ id: `b${i}`, materialId: 'mat_ek_kv000007', x: 140 + i * 130, y: 0, lengthMm: 1500, angleDeg: 90, rot: 0, z: 10 });
  const cap = (i: number) => ({ id: `c${i}`, materialId: 'mat_ek_k100018', x: 140 + i * 130, y: 1500, lengthMm: 0, angleDeg: 0, rot: 0, z: 10 });
  return { id: 'cm_tarabice', name: 'Vertikalne tarabice 80×20', kind: 'fence', archGate, widthMm: 2000, heightMm: 1540, color: 'RAL 7016', updatedAt: '',
    parts: [0, 1, 2, 3].flatMap((i) => [bar(i), cap(i)]) };
};

afterAll(() => registerCustomModels([], []));

describe('lučna klizna kapija: krilo', () => {
  it('bez izbora materijala: ram 80×40, savijena cev 40×20, tarabice 80×20 sa čepom, Γ: vodoravni 60×20 i uspravni 80×20', () => {
    expect(pickTube(MATS, 80, 40)?.id).toBe('t8040');
    const l = archLeaf(defaultArch(), W, H, MATS);
    const by = (id: string) => l.parts.find((p) => p.id === id)!;
    expect(by('ar_l').materialId).toBe('t8040');
    expect(by('ar_b').materialId).toBe('t8040');
    expect(by('ar_arc').materialId).toBe('t4020');
    // 80×20 postoji i u cenovniku (Ekoluka): uzima se prva cev tačne mere
    const is8020 = (id: string) => { const m = MATS.find((x) => x.id === id)!; return /80×20/.test(m.name); };
    expect(is8020(by('ar_p1').materialId)).toBe(true);
    expect(by('ar_c1').materialId).toBe('mat_ek_k100018');
    expect(by('ar_gf').materialId).toBe('t6020');
    expect(is8020(by('ar_gl').materialId)).toBe(true);
    // čepovi i na bočnim stranicama rama
    expect(by('ar_cl').y).toBeCloseTo(H - CAP_H, 6); expect(by('ar_cr').y).toBeCloseTo(H - CAP_H, 6);
    expect(l.capH).toBeCloseTo(CAP_H, 6);
    expect(l.frameFace).toBe(80); // spreda se vidi 80 od 80×40
    expect(l.issues.filter((i) => i.level === 'error')).toEqual([]);
  });

  it('kontra luk: vrhovi tarabica (sa čepom) prate luk; savijena cev iza tarabica, ispod vrhova za zadatu meru', () => {
    const l = archLeaf({ ...defaultArch(), sagMm: 300 }, W, H, MATS);
    expect(l.sideTop).toBeCloseTo(H - CAP_H, 6);
    expect(l.topMid).toBeCloseTo(H - CAP_H - 300, 3);
    expect(l.minUnder).toBeCloseTo(l.topMid - 80 - 40, 3); // 80 mm tarabica iznad cevi, cev 40×20 (spreda 40)
    const pickets = l.parts.filter((p) => /^ar_p\d+$/.test(p.id));
    expect(pickets.length).toBe(l.pickets.count);
    expect(l.pickets.gapMm).toBeLessThanOrEqual(40 + 1e-9);
    // tarabica stoji na donjoj prečki, ravan vrh na luku, čep na vrhu
    for (const p of pickets) {
      expect(p.y).toBeCloseTo(80, 6); expect(p.endCuts).toBeUndefined();
      const top = p.y + p.lengthMm;
      expect(top).toBeCloseTo(l.topAt(p.x), 3);
      const cap = l.parts.find((c) => c.id === p.id.replace('ar_p', 'ar_c'))!;
      expect(cap.y).toBeCloseTo(top, 3); expect(cap.x).toBeCloseTo(p.x, 6);
      // gornja ivica savijene cevi (kako se crta) je ispod vrha svake tarabice za 80 mm
      const arcP = l.parts.find((q) => q.id === 'ar_arc')!;
      expect(top - (arcP.y + arcEta(arcGeom(arcP)!, p.x, 20))).toBeCloseTo(80, 3);
      expect(l.under(p.x)).toBeCloseTo(arcP.y + arcEta(arcGeom(arcP)!, p.x, -20), 0);
    }
    const edge = pickets[0]; const mid = pickets[Math.floor(pickets.length / 2)];
    expect(edge.lengthMm).toBeGreaterThan(mid.lengthMm + 200);
    // po dubini: tarabice uz zadnju stranu rama (glatke ka ulici), savijena cev iza njih (dvorište)
    const arc = l.parts.find((p) => p.id === 'ar_arc')!;
    expect(edge.z).toBeCloseTo(-10, 6); expect(arc.z).toBeCloseTo(-30, 6);
    // podešavanje: tarabice više iznad cevi → cev niže
    const hi = archLeaf({ ...defaultArch(), sagMm: 300, picketOverMm: 150 }, W, H, MATS);
    expect(hi.minUnder).toBeCloseTo(l.minUnder - 70, 3);
  });

  it('Γ vođica iza tarabica (dvorište): vodoravni krak izlazi iz krila, uspravni na njegovom kraju ide nadole; polazno 50 mm ispod savijene cevi', () => {
    const l = archLeaf(defaultArch(), W, H, MATS);
    const gf = l.parts.find((p) => p.id === 'ar_gf')!; const gl = l.parts.find((p) => p.id === 'ar_gl')!;
    expect(gf.lengthMm).toBe(W); expect(gl.lengthMm).toBe(W);
    // ram 80×40 (zadnja strana z −20): vodoravni 60×20 položen (z −80…−20, spreda 20), uspravni 80×20 na njegovom kraju (z −100…−80, spreda 80)
    expect(gf.z).toBeCloseTo(-50, 6); expect(gl.z).toBeCloseTo(-90, 6);
    expect(l.guide!.legZ0).toBeCloseTo(-100, 6); expect(l.guide!.legZ1).toBeCloseTo(-80, 6);
    expect(l.guide!.top).toBe(Math.floor(l.minUnder - 50));
    expect(gf.y + 10).toBeCloseTo(l.guide!.top, 6); expect(gl.y + 40).toBeCloseTo(l.guide!.top, 6);
    expect(l.guide!.legY1 - l.guide!.legY0).toBeCloseTo(60, 6); // valjci hvataju deo ispod vodoravnog kraka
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

  it('tarabice, čep i razmak se uzimaju iz modela ograde sa prekidačem', () => {
    const f = fence();
    expect(archPicketsOf(f, MATS)).toEqual({ fenceModelId: 'cm_tarabice', picketMaterialId: 'mat_ek_kv000007', capMaterialId: 'mat_ek_k100018', picketGapMm: 50, picketFace: 'wide' });
    expect(archFenceOf('cm_tarabice', [f])?.id).toBe('cm_tarabice');
    expect(archFenceOf('cm_tarabice', [fence(false)])).toBeNull();
    expect(archFenceOf(DEFAULT_MODEL_ID, [f])).toBeNull();
    const spec = archSpecFor(f, MATS);
    expect(spec.picketGapMm).toBe(50);
    const l = archLeaf(spec, W, H, MATS);
    expect(l.parts.find((p) => p.id === 'ar_p1')!.materialId).toBe('mat_ek_kv000007');
    expect(l.pickets.gapMm).toBeLessThanOrEqual(50 + 1e-9);
  });
});

describe('lučna klizna kapija: okov i model u projektu', () => {
  it('gornja vođica je na visini uspravnog kraka Γ vođice, na posebnom stubu u dvorištu', () => {
    const d = specFromPreset('klizna_sina_rucna');
    const arch = defaultArch();
    registerCustomModels([], MATS);
    const res = resolveSliding({ ...d.spec, drawnLeaf: true, arch }, d.frameWidth, d.frameHeight + d.spec.frameBottomY);
    const l = archLeaf(arch, d.frameWidth, d.frameHeight, MATS);
    const ug = res.components.find((c) => c.key === 'upperGuide')!.shapes[0] as { y: number; h: number };
    const legMid = d.spec.frameBottomY + (l.guide!.legY0 + l.guide!.legY1) / 2;
    expect(ug.y + ug.h / 2).toBeCloseTo(legMid, 0);
    expect(variantTitle({ ...d.spec, arch })).toMatch(/Lučna/);
    expect(isPartOn({ ...d.spec, drawnLeaf: true, guidePost: false, arch }, 'guidePost')).toBe(true);
    expect(isPartOn({ ...d.spec, drawnLeaf: true, guidePost: false }, 'guidePost')).toBe(false);
    expect(res.components.some((c) => c.key === 'guidePost')).toBe(true);
  });

  it('registar sastavlja krilo za zadate mere; 3D valjci hvataju Γ krak', () => {
    const arch = defaultArch();
    registerCustomModels([{ id: archModelId(arch), name: 'Lučna klizna kapija', kind: 'gate', archAuto: true, arch, widthMm: 3000, heightMm: 1500, color: 'RAL 7016', parts: [], updatedAt: '' }], MATS);
    const ps = customPartsFor(archModelId(arch), 5000, 1600, '#333');
    const gl = ps.find((p) => p.part.id === 'ar_gl')!;
    expect(gl.part.lengthMm).toBe(5000);
    const zt = zExtentTop(ps, 1600)!;
    expect(zt.depth).toBeCloseTo(20, 6);
    // okov (točkići, šina, prihvatnik) stoji u sredini rama; Γ krak je iza rama (dvorište)
    const body = zBody(ps)!;
    expect(body.mid).toBeCloseTo(0, 6); expect(body.depth).toBeCloseTo(40, 6);
    expect(zt.mid - body.mid).toBeCloseTo(-90, 6);
    expect(customModelOf('cm_arch_preview')?.arch).toBeDefined();
  });

  it('krojna lista lučne kapije: ram, savijena cev (razvijena dužina), tarabice sa čepovima i Γ vođica', () => {
    useAppStore.setState({ materials: MATS, projects: [], settings: { ...SEED_SETTINGS, customModels: [fence()] } });
    registerCustomModels([fence()], MATS);
    const st = useAppStore.getState();
    // samo uz model ograde sa prekidačem
    expect(st.newProjectFromSliding({ preset: 'klizna_sina_rucna', arch: true, fenceModelId: DEFAULT_MODEL_ID })).toBeNull();
    expect(useAppStore.getState().projects).toEqual([]);
    st.newProjectFromSliding({ preset: 'klizna_sina_rucna', arch: true, fenceModelId: 'cm_tarabice' as never });
    const p = useAppStore.getState().projects[0];
    const g = p.items.find((i) => i.kind === 'gate') as Gate;
    expect(g.sliding?.arch).toBeDefined();
    expect(g.infillModelId).toBe(archModelId(g.sliding!.arch!));
    expect(p.name).toMatch(/lučna/);
    expect(g.sliding!.arch!.fenceModelId).toBe('cm_tarabice');
    // osnovni model: bele tarabice
    expect(g.color).toBe('RAL 9016');
    expect(customModelOf(g.infillModelId)?.color).toBe('RAL 9016');
    expect(customModelOf('cm_arch_preview')?.color).toBe('RAL 9016');
    expect(g.sliding!.arch!.picketGapMm).toBe(50);
    const rows = buildCutList(p, undefined, MATS);
    const parts = rows.map((r) => r.part).join(' | ');
    expect(parts).toMatch(/luk/i);
    expect(parts).toMatch(/Γ vođica/);
    expect(parts).toMatch(/Tarabice/);
    expect(rows.some((r) => r.note && /savija se u luk/.test(r.note))).toBe(true);
    // ograda projekta se ne čita iz krila lučne kapije, a promena modela ograde ne menja krilo;
    // projekat iz Modela kapija počinje ogradom od modela sa tarabicama
    expect(projectModelId(p.items)).toBe('cm_tarabice');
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

  it('lučna kartica u projektu samo uz model ograde sa prekidačem', () => {
    useAppStore.setState({ materials: MATS, projects: [], settings: { ...SEED_SETTINGS, customModels: [fence(false)] } });
    registerCustomModels([fence(false)], MATS);
    useAppStore.getState().newProject({ modelId: 'cm_tarabice' as never });
    expect(useAppStore.getState().addSlidingGate({ preset: 'klizna_sina_rucna', arch: true })).toBeNull();
    useAppStore.setState((s) => ({ settings: { ...s.settings, customModels: [fence()] } }));
    expect(useAppStore.getState().addSlidingGate({ preset: 'klizna_sina_rucna', arch: true })).not.toBeNull();
  });

  it('podešavanja: luk, materijali rama, savijene cevi, tarabica, čep, Γ, visina Γ', () => {
    useAppStore.setState({ materials: MATS });
    const html = renderToStaticMarkup(<ArchFields arch={defaultArch()} W={W} leafH={H} onChange={() => undefined} />);
    for (const t of ['sl-arch-sagMm', 'sl-arch-mat-frame', 'sl-arch-mat-bent', 'sl-arch-mat-picket', 'sl-arch-mat-flange', 'sl-arch-mat-leg', 'sl-arch-guide.heightMm', 'sl-arch-guide-on', 'sl-arch-picketGapMm', 'sl-arch-mat-cap', 'sl-arch-picketOverMm']) expect(html).toContain(`data-testid="${t}"`);
  });
});
