import { BOM_GROUPS, materialName, type ModelSpecs } from '../models/spec';
import { excludesMaterialMass } from '../models/materialMass';
import { materialUnitFactors } from '../models/materialUnits';
import type { Material, Project } from '../models/types';
import { buildBom, netUnitPrice, type BomGroup } from './calc';
import { buildCuttingList, type CutOptions, type ProfileCutPlan } from './cutting';

/**
 * Trebovanje materijala za projekat: sav materijal iz sastavnica (ograda, kapije, stubovi, okov), a profili koji se seku poručuju se
 * u celim šipkama — koliko šipki traži krojna lista (raspored komada na nabavne šipke). Količina svakog reda može ručno da se promeni
 * (npr. jedna šipka više za rezervu); izmena se čuva uz projekat i može da se vrati na izračunatu.
 */
export interface RequisitionLine {
  /** stabilan ključ reda (za ručno izmenjenu količinu) */
  key: string;
  group: BomGroup;
  sku: string;
  name: string;
  /** jedinica poručivanja: „šipka“ za profile koji se seku, inače jedinica materijala iz cenovnika */
  unit: string;
  /** izračunata količina (cele šipke, celi komadi) */
  calc: number;
  /** količina za trebovanje: ručno izmenjena ili izračunata */
  qty: number;
  edited: boolean;
  /** objašnjenje količine (npr. „14 komada iz 5 šipki od 6000 mm“) */
  note?: string;
  /** neto cena jedne jedinice poručivanja (za šipku: cena cele šipke); null kad cena nije poznata */
  unitPrice: number | null;
  /** cena dela koji ide u komade (za šipke: dužina komada), a za ostali materijal cena cele količine */
  usedPrice: number;
  /** cena otpada: deo šipki koji ne ide u komade (ostatak, rez testere i šipke dodate ručno) */
  wastePrice: number;
  /** dužina otpada (mm), samo za šipke */
  wasteMm: number;
  total: number;
  /** masa cele količine (kg); null kad masa materijala nije poznata */
  kg: number | null;
  /** materijal bez mase po katalogu (okov, staklo, usluge): ne broji se kao nedostajući podatak */
  noMass: boolean;
}

export interface RequisitionTotals { usedPrice: number; wastePrice: number; total: number; kg: number; missingPrice: number; missingKg: number }
export interface Requisition { stockMm: number; groups: { group: BomGroup; lines: RequisitionLine[] }[]; totals: RequisitionTotals }

/** dužina komada (mm) u novim (nabavnim) šipkama; komad duži od šipke troši celu šipku */
const usedInNewBars = (p: ProfileCutPlan, stock: number): number =>
  p.bars.filter((b) => !b.offcut).reduce((s, b) => s + b.pieces.reduce((a, x) => a + x.lengthMm - (x.share ?? 0), 0), 0) + p.oversize.length * stock;

const EMPTY = { unitPrice: null, usedPrice: 0, wastePrice: 0, wasteMm: 0, total: 0, kg: null, noMass: false } satisfies Partial<RequisitionLine>;
const ceil2 = (n: number): number => Math.ceil(n * 100 - 1e-6) / 100;

export function buildRequisition(project: Project, materials: Material[], specs: ModelSpecs | undefined, opts: CutOptions): Requisition {
  const bom = buildBom(project, materials, specs, undefined, opts).filter((l) => l.key !== 'extra');
  const cut = buildCuttingList(project, specs, materials, opts);
  const plans = new Map(cut.profiles.map((p) => [p.profile, p]));
  const used = new Set<string>();
  const lines: RequisitionLine[] = [];
  /** po ključu reda: materijal i dužina komada (mm) za šipke */
  const meta = new Map<string, { mat?: Material; usedMm?: number }>();
  const byId = (id: string) => materials.find((m) => m.id === id);
  const stock = opts.stockMm;
  const barsOf = (meters: number) => Math.max(1, Math.ceil((meters * 1000 - 1e-6) / stock));
  for (const l of bom) {
    const profile = plans.get(l.name) ?? plans.get(materialName(materials, l.materialId));
    if (l.unit === 'm') {
      // profil: cele šipke iz krojne liste; profil koji nije u krojnoj listi (npr. bez dužine reza) — šipke iz metraže sa otpadom
      if (profile && !used.has(profile.profile)) {
        used.add(profile.profile);
        const bars = profile.newBars + profile.oversize.length;
        meta.set(`bar|${l.materialId}`, { mat: byId(l.materialId), usedMm: usedInNewBars(profile, stock) });
        lines.push({ ...EMPTY, key: `bar|${l.materialId}`, group: l.group, sku: l.sku, name: l.name, unit: 'šipka', calc: bars, qty: bars, edited: false,
          note: `${profile.pieceCount} kom. za sečenje · šipka ${stock} mm${profile.offcutBars ? ` · iz ostataka ${profile.offcutBars} šip.` : ''}${profile.oversize.length ? ` · ${profile.oversize.length} komad duži od šipke` : ''}` });
        continue;
      }
      if (profile) continue;
      const bars = barsOf(l.purchaseQty);
      meta.set(`bar|${l.materialId}`, { mat: byId(l.materialId), usedMm: l.geometricQty * 1000 });
      lines.push({ ...EMPTY, key: `bar|${l.materialId}`, group: l.group, sku: l.sku, name: l.name, unit: 'šipka', calc: bars, qty: bars, edited: false, note: `${String(Math.round(l.purchaseQty * 100) / 100).replace('.', ',')} m sa otpadom · šipka ${stock} mm` });
      continue;
    }
    const calc = l.unit === 'kom' || l.unit === 'set' ? Math.ceil(l.purchaseQty - 1e-6) : ceil2(l.purchaseQty);
    meta.set(`qty|${l.group}|${l.materialId}`, { mat: byId(l.materialId) });
    lines.push({ ...EMPTY, key: `qty|${l.group}|${l.materialId}`, group: l.group, sku: l.sku, name: l.name, unit: l.unit, calc, qty: calc, edited: false });
  }
  // profili iz krojne liste kojih nema u sastavnici (npr. delovi kapije sa merama)
  for (const p of cut.profiles) {
    if (used.has(p.profile) || bom.some((l) => l.name === p.profile)) continue;
    const m = materials.find((x) => x.name === p.profile);
    const bars = p.newBars + p.oversize.length;
    meta.set(`bar|name|${p.profile}`, { mat: m, usedMm: usedInNewBars(p, stock) });
    lines.push({ ...EMPTY, key: `bar|name|${p.profile}`, group: 'Profili ispune', sku: m?.sku ?? '—', name: p.profile, unit: 'šipka', calc: bars, qty: bars, edited: false, note: `${p.pieceCount} kom. za sečenje · šipka ${stock} mm` });
  }
  const over = project.requisition ?? {};
  for (const l of lines) {
    const v = over[l.key];
    if (typeof v === 'number' && Number.isFinite(v) && v >= 0) { l.qty = v; l.edited = v !== l.calc; }
  }
  const pricing = project.settings.pricing;
  for (const l of lines) {
    const { mat, usedMm } = meta.get(l.key) ?? {};
    if (!mat) continue;
    const f = materialUnitFactors(mat);
    // šipka: cena i masa po metru × dužina šipke; ostalo: po jedinici iz sastavnice (jedinica materijala)
    const baseQty = l.unit === 'šipka' ? (f.m ?? 0) * stock / 1000 : (f[l.unit as Material['unit']] ?? 0);
    l.unitPrice = baseQty > 0 && mat.unitPrice > 0 ? netUnitPrice(mat.unitPrice, pricing) * baseQty : null;
    l.noMass = excludesMaterialMass(mat);
    l.kg = baseQty > 0 && f.kg ? (baseQty / f.kg) * l.qty : null;
    if (l.unitPrice === null) continue;
    l.total = l.unitPrice * l.qty;
    if (l.unit === 'šipka') {
      const totalMm = l.qty * stock;
      const usedPart = Math.min(totalMm, Math.max(0, usedMm ?? 0));
      l.wasteMm = totalMm - usedPart;
      l.usedPrice = totalMm > 0 ? l.total * (usedPart / totalMm) : 0;
      l.wastePrice = l.total - l.usedPrice;
    } else l.usedPrice = l.total;
  }
  const groups = BOM_GROUPS.map((group) => ({ group, lines: lines.filter((l) => l.group === group && (l.calc > 0 || l.qty > 0)) })).filter((g) => g.lines.length > 0);
  const active = groups.flatMap((g) => g.lines).filter((l) => l.qty > 0);
  const totals: RequisitionTotals = {
    usedPrice: active.reduce((s, l) => s + l.usedPrice, 0),
    wastePrice: active.reduce((s, l) => s + l.wastePrice, 0),
    total: active.reduce((s, l) => s + l.total, 0),
    kg: active.reduce((s, l) => s + (l.kg ?? 0), 0),
    missingPrice: active.filter((l) => l.unitPrice === null).length,
    missingKg: active.filter((l) => l.kg === null && !l.noMass).length,
  };
  return { stockMm: stock, groups, totals };
}

/** ručno izmenjena količina jednog reda (null vraća izračunatu); vraća novi projekat */
export function setRequisitionQty(project: Project, key: string, qty: number | null): Project {
  const next = { ...(project.requisition ?? {}) };
  if (qty === null) delete next[key]; else next[key] = Math.max(0, qty);
  return { ...project, requisition: Object.keys(next).length ? next : undefined, updatedAt: new Date().toISOString() };
}

/** sve količine trebovanja na izračunate vrednosti */
export const resetRequisition = (project: Project): Project => ({ ...project, requisition: undefined, updatedAt: new Date().toISOString() });
