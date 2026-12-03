import { hasAngledEnds } from './cutEnds';
import { withCornerConnections } from '../geometry/runJoints';
import { isRl10Item } from './rl10Spec';
import { itemSlope } from '../geometry/stair';
import { gateLeafPoses, gateSpecWidth } from '../geometry/gates';
import { computeInfill } from '../geometry/infill';
import { computeLayout } from '../geometry/layout';
import { FENCE_MODELS, GATE_LABELS } from '../models/catalog';
import type { Project } from '../models/types';
import { itemLabel } from '../../utils/labels';
import { Material } from '../models/types';
import { evaluateItemParts, hasCustomSpec, materialName, type ModelSpecs, type SpecContext } from '../models/spec';
import { isLouver08 } from './louverSpec';
import { isRail04 } from './railSpec';
import { designHingeCount, gateHingeQty, hardwareQty } from '../gates/hingeRule';
import { HW_ROLE_LABELS, missingHardware, resolveGate, systemOf, unknownHwLabel } from '../gates/design';
import { gateCutRows } from '../gates/production';
import { basicGateExtraHardware } from '../gates/basicBom';
import { resolveSliding, slidingBom, variantTitle } from '../gates/slidingAssembly';
import { leafHeightOf, slidingH } from '../gates/slidingLayout';
import { isSimulationMaterial } from '../models/productionPosts';
import { buildGlassCutPieces, glassAnglesLabel, glassEdgesLabel } from './glassCutting';

export interface CutRow {
  element: string;
  /** redni broj elementa u projektu (od 0) */
  index: number;
  /** staklo/ispuna: nije šipkasti profil, pa ne ulazi u krojnu listu šipki */
  glass?: boolean;
  part: string;
  profile: string;
  lengthMm: number;
  qty: number;
  note?: string;
  /** deo rama: seče se pod 45° na oba kraja (dužina je spoljna mera) */
  miter?: boolean;
  /** uglovi sečenja oba kraja (90° = ravan rez; dva ugla = zasek V); samo komadi koji se seku pod uglom (npr. ojačanja repa) */
  ends?: [number[], number[]];
  /** oblik krajeva za crtež šipke (vidi TailMember.endShape) */
  endShape?: [[number, number][], [number, number][]];
  /** širina profila u ravni reza (mm): za deljenje kosog reza (štednja materijala) */
  faceMm?: number;
  /** šina / C-profil klizne kapije: komad duži od šipke se seče iz cele šipke i nastavka (spaja se varenjem) */
  joinable?: boolean;
}

/**
 * OKVIRNA GEOMETRIJSKA specifikacija delova — nije optimizacija sečenja ni finalna proizvodna dokumentacija.
 * Kasnije se može proširiti optimizacijom sečenja standardnih šipki.
 */
export function buildCutList(project: Project, specs?: ModelSpecs, materials?: Material[]): CutRow[] {
  if (materials) project = withCornerConnections(project, materials);
  const layout = computeLayout(project);
  const rows: CutRow[] = [];
  if (materials) for (const p of buildGlassCutPieces(project, materials)) rows.push({
    element: itemLabel(project.items, p.index), index: p.index, glass: true, part: `Staklo ${p.id}`, profile: p.material,
    lengthMm: p.edgesMm[0], qty: 1, note: `${glassEdgesLabel(p)} · uglovi ${glassAnglesLabel(p)}`,
  });
  for (const li of layout.items) {
    const it = li.item;
    if (it.kind === 'opening') continue;
    const name = itemLabel(project.items, li.index);
    const modelId = it.kind === 'fence' ? it.modelId : it.infillModelId;
    // modeli 04 i 08 imaju zasebnu krojnu listu dok se njihova specifikacija ne izmeni
    if ((isRail04(it) || isLouver08(it) || isRl10Item(it)) && !hasCustomSpec(modelId, specs)) continue;
    // klizna kapija kao sklop: u krojnu listu idu samo komadi sa poznatom krojnom merom (upisanom ili ravnim rezom šine/C-profila);
    // komad čija mera zavisi od spoja čeka potvrdu u panelu kapije
    if (it.kind === 'gate' && it.sliding) {
      for (const b of slidingBom(resolveSliding(it.sliding, li.clearWidth, slidingH(it)))) {
        if (b.cutMm === null || b.cutMm <= 0 || b.unit !== 'kom') continue;
        if (b.make !== 'izrada' && b.key !== 'rail' && b.key !== 'carrier') continue;
        const mat = b.materialId ? materials?.find((m) => m.id === b.materialId) : undefined;
        if (isSimulationMaterial(mat)) continue;
        rows.push({ element: name, index: li.index, ...(b.key === 'rail' || b.key === 'carrier' ? { joinable: true } : {}), part: b.name, profile: mat ? mat.name : b.materialText ? b.materialText : `${b.name} — nije definisano`, lengthMm: b.cutMm, qty: b.qty, ...(b.ends && hasAngledEnds(b.ends) ? { ends: b.ends, ...(b.endShape ? { endShape: b.endShape } : {}), ...(b.faceMm ? { faceMm: b.faceMm } : {}) } : {}), note: [b.note, b.shownMm !== null && b.shownMm !== b.cutMm ? `prikazano ${b.shownMm} mm` : ''].filter(Boolean).join(' · ') || undefined });
      }
      if (!it.sliding.drawnLeaf) continue;
    }
    const slope = itemSlope(li);
    const stairNote = slope.factor > 1 ? `stepenište: krajevi pod uglom ${Math.round(slope.deg)}°` : '';
    const specCtx: SpecContext = ({ modelId, slopeFactor: slope.factor, widthMm: it.kind === 'gate' ? gateSpecWidth(it, li.clearWidth) : li.clearWidth, heightMm: it.kind === 'gate' ? leafHeightOf(it) : it.heightMm, axisMm: li.axisEnd - li.axisStart, params: it.params, doubleGate: it.kind === 'gate' && it.gateType === 'double', gate: it.kind === 'gate', leafWidthsMm: it.kind === 'gate' && it.gateType === 'double' ? gateLeafPoses(it, li.clearStart, li.clearEnd, 1).map((q) => q.widthMm) : undefined, hingesPerLeaf: it.kind === 'gate' ? designHingeCount(it, li.clearWidth) ?? undefined : undefined });
    const geo = computeInfill(modelId, it.kind === 'gate' ? gateSpecWidth(it, li.clearWidth) : li.clearWidth, it.kind === 'gate' ? leafHeightOf(it) : it.heightMm, it.params.frameMm, it.params.barSizeMm, it.params.gapMm, it.params.barCount);
    if (geo.glass) {
      rows.push({ element: name, index: li.index, glass: true, part: 'Staklo', profile: FENCE_MODELS[modelId].parts.main, lengthMm: Math.round(geo.glass.w), qty: 1, note: slope.factor > 1 ? `paralelogram: ${Math.round(geo.glass.w)} mm horizontalno × ${Math.round(geo.glass.h)} mm vertikalno, nagib ${Math.round(slope.deg)}°` : `${Math.round(geo.glass.w)} × ${Math.round(geo.glass.h)} mm` });
    }
    const group = new Map<string, CutRow>();
    if (it.kind === 'gate' && it.design && !it.sliding) {
      // mere kapije: ram krila, noseći profil, rep, šina — red koji još nema meru ostaje u prozoru „Mere kapije“ (ne ide u plan rezanja)
      for (const r of gateCutRows(it, resolveGate(it, li.clearWidth), materials ?? [])) {
        if (r.lengthMm === null || r.lengthMm <= 0) continue;
        if (isSimulationMaterial(materials?.find((m) => m.id === r.materialId))) continue;
        const diff = r.manual && r.geometricMm !== null ? Math.round(r.lengthMm - r.geometricMm) : 0;
        rows.push({
          element: name, index: li.index, part: `${r.assembly} — ${r.part}`, profile: r.profile, lengthMm: Math.round(r.lengthMm), qty: r.qty, miter: r.miter,
          note: [r.ends, r.ref, r.manual ? `ručna rezna mera${diff ? ` (geometrijski ${Math.round(r.geometricMm!)} mm, razlika ${diff > 0 ? '+' : ''}${diff} mm)` : ''}` : ''].filter(Boolean).join(' · '),
        });
      }
    }
    for (const ev of evaluateItemParts(modelId, specs, specCtx)) {
      if (isSimulationMaterial(materials?.find((m) => m.id === (project.partMaterials?.[ev.part.materialId] ?? ev.part.materialId)))) continue;
      if (ev.lengthMm === null) continue;
      const len = Math.round(ev.lengthMm);
      const qty = Math.round(ev.qty);
      if (qty <= 0 || len <= 0) continue;
      const profile = materials ? materialName(materials, project.partMaterials?.[ev.part.materialId] ?? ev.part.materialId) : ev.part.name;
      // deo rama sa jednim ugaonim krajem (ram nije oko cele ograde): 45° samo na tom kraju, drugi je ravan
      const mEnds = ev.part.miterEnds;
      const partial = ev.part.group === 'Ramovi' && !!mEnds && !(mEnds[0] && mEnds[1]);
      const miter = (ev.part.group === 'Ramovi' && !partial && !ev.part.ends) || undefined;
      // deo nacrtanog modela nosi naziv svoje uloge (npr. „Ram — gornja i donja prečka“), da se zna koji je koji deo
      const partName = ev.part.role ?? ev.part.name;
      const faceMm = ev.part.cutFaceMm ?? (miter || (partial && (mEnds![0] || mEnds![1])) ? ev.part.miterMm : undefined);
      const cutEnds: Pick<CutRow, 'ends' | 'endShape'> | null = ev.part.ends ? { ends: ev.part.ends, endShape: ev.part.endShape } : partial && (mEnds![0] || mEnds![1])
        ? { ends: [[mEnds![0] ? 45 : 90], [mEnds![1] ? 45 : 90]], endShape: [mEnds![0] ? [[0, 0], [1, 1]] : [[0, 0], [0, 1]], mEnds![1] ? [[0, 0], [1, 1]] : [[0, 0], [0, 1]]] }
        : null;
      // isti naziv i dužina ne spaja delove od različitih profila (npr. široke i uske prečke): materijal je deo ključa
      const key = `${partName}|${ev.part.materialId}|${len}|${miter ?? ''}|${JSON.stringify(cutEnds ?? '')}`;
      const cur = group.get(key);
      if (cur) cur.qty += qty;
      else group.set(key, { element: name, index: li.index, part: partName, profile, lengthMm: len, qty, miter, ...(cutEnds ?? {}), ...(ev.part.squareEnds ? { ends: [[90], [90]] as [number[], number[]] } : {}), ...(faceMm ? { faceMm } : {}), note: [ev.part.note, miter && !/45/.test(ev.part.note ?? '') ? 'rez 45° na oba kraja' : '', ev.part.squareEnds ? 'Ravan rez 90° na osu cevi; dužina uključuje odbijanje spojnice.' : ev.part.vertical ? '' : stairNote].filter(Boolean).join(' · ') || undefined });
    }
    rows.push(...group.values());
  }
  return rows;
}

export interface HardwareRow { element: string; item: string; qty: number }

export function buildHardwareList(project: Project, materials?: Material[]): HardwareRow[] {
  const layout = computeLayout(project);
  const rows: HardwareRow[] = [];
  project.items.forEach((it, i) => {
    if (it.kind !== 'gate') return;
    const el = itemLabel(project.items, i);
    if (it.sliding) {
      // kupljeni delovi kliznog sklopa; delovi kompleta motora se ne ponavljaju, nepotvrđeni nose oznaku
      for (const b of slidingBom(resolveSliding(it.sliding, layout.items[i].clearWidth, slidingH(it)))) {
        if (b.make !== 'kupovina' || b.kit || b.key === 'rail' || b.key === 'carrier') continue;
        const mat = b.materialId ? materials?.find((m) => m.id === b.materialId) : undefined;
        rows.push({ element: el, item: mat ? `${b.name}: ${mat.name}${b.confirm ? ' (potvrditi)' : ''}` : b.materialText ? `${b.name}: ${b.materialText}${b.confirm ? ' (potvrditi)' : ''}` : `${b.name} — nije definisano${b.confirm ? ' (potvrditi)' : ''}`, qty: b.unit === 'par' ? b.qty * 2 : b.qty });
      }
      return;
    }
    if (it.design) {
      for (const h of it.design.hardware.filter((x) => x.name.trim())) rows.push({ element: el, item: `${HW_ROLE_LABELS[h.role]}: ${h.name}${h.code ? ` (${h.code})` : ''}`, qty: hardwareQty(it, h, layout.items[i].clearWidth) });
      // okov koji radnik nije upisao: nepoznata oznaka, sa količinom koja uz kapiju ide
      for (const r of missingHardware(it, systemOf(it), gateHingeQty(it, layout.items[i].clearWidth))) rows.push({ element: el, item: unknownHwLabel(r.role), qty: r.qty });
      return;
    }
    const hq = gateHingeQty(it, layout.items[i].clearWidth);
    const hinges = it.gateType === 'sliding' ? 0 : it.gateType === 'double' ? hq.left + hq.right : hq.left;
    if (hinges) rows.push({ element: el, item: `Šarke (${it.hinge})`, qty: hinges });
    rows.push({ element: el, item: `Brava (${it.lock})`, qty: 1 });
    // ostali okov iz sastavnice osnovne kapije (dvokrilna: prihvatnik brave, podni prihvat zasuna, vertikalni podni zasun)
    for (const h of basicGateExtraHardware(it.gateType, materials ?? [])) rows.push({ element: el, item: h.name, qty: 1 });
    if (it.gateType === 'sliding') rows.push({ element: el, item: 'Točkići', qty: 2 });
    if (it.automation) rows.push({ element: el, item: `Automatika (${it.automationType})`, qty: 1 });
  });
  return rows;
}

export function describeItem(project: Project, index: number): string {
  const it = project.items[index];
  if (it.kind === 'opening') return it.bendDeg !== undefined ? `Ugaoni spoj ${Math.abs(it.bendDeg)}° (savijene prečke)` : 'Prazan otvor';
  if (it.kind === 'fence') return FENCE_MODELS[it.modelId].name;
  if (it.sliding) return `${GATE_LABELS[it.gateType]} — ${variantTitle(it.sliding)}`;
  return `${GATE_LABELS[it.gateType]} — ${FENCE_MODELS[it.infillModelId].name}`;
}
