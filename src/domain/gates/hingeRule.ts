import { doubleLeafWidths, gateSpecWidth } from '../geometry/gates';
import type { Gate, Mm } from '../models/types';
import { resolveGate, type HwRole } from './design';

/**
 * Broj šarki po krilu (važi za pešačku, jednokrilnu i dvokrilnu kapiju; kod dvokrilne za svako krilo): 3 šarke kad je visina krila preko
 * 1500 mm, ili kad je širina krila preko 1200 mm (bez obzira na visinu); inače 2.
 */
export const HINGE_MAX_TWO_HEIGHT_MM = 1500;
export const HINGE_MAX_TWO_WIDTH_MM = 1200;
export const hingeCountFor = (leafWidthMm: Mm, leafHeightMm: Mm): number => (leafHeightMm > HINGE_MAX_TWO_HEIGHT_MM || leafWidthMm > HINGE_MAX_TWO_WIDTH_MM ? 3 : 2);

/** „Broj šarki po krilu“ zadat u merama kapije; null kad nije zadat (tada važi pravilo po veličini krila) */
export function designHingeCount(g: Gate, clearWidthMm: Mm): number | null {
  if (!g.design || g.gateType === 'sliding') return null;
  const v = resolveGate(g, clearWidthMm).values.hingeCount?.v;
  return v === null || v === undefined || !Number.isFinite(v) ? null : Math.max(1, Math.round(v));
}

/** šarke levog i desnog krila kapije (kod jednokrilne i pešačke isto) za zadat svetli otvor; broj iz mera kapije ima prednost */
export function gateHingeQty(g: Gate, clearWidthMm: Mm): { left: number; right: number } {
  const set = designHingeCount(g, clearWidthMm);
  if (set !== null) return { left: set, right: set };
  if (g.gateType === 'double') {
    const [l, r] = doubleLeafWidths(g, clearWidthMm);
    return { left: hingeCountFor(l, g.heightMm), right: hingeCountFor(r, g.heightMm) };
  }
  const n = hingeCountFor(gateSpecWidth(g, clearWidthMm), g.heightMm);
  return { left: n, right: n };
}

/**
 * Količina upisanog okova kapije: šarke uvek prate broj šarki kapije, isti kao na crtežu (zadat u merama kapije, inače po pravilu za veličinu
 * krila); pešačka i jednokrilna: „Šarka“, dvokrilna: leva i desna šarka. Ostali okovi imaju upisanu količinu.
 */
export function hardwareQty(g: Gate, h: { role: HwRole; qty: number }, clearWidthMm: Mm): number {
  if (g.gateType === 'sliding') return h.qty;
  const n = gateHingeQty(g, clearWidthMm);
  if (g.gateType === 'double') return h.role === 'hinge_left' ? n.left : h.role === 'hinge_right' ? n.right : h.qty;
  return h.role === 'hinge' ? n.left : h.qty;
}

/** šarka čija količina prati broj šarki kapije (ne upisuje se ručno) */
export const followsHingeCount = (g: Pick<Gate, 'gateType'>, role: HwRole): boolean =>
  g.gateType === 'double' ? role === 'hinge_left' || role === 'hinge_right' : g.gateType !== 'sliding' && role === 'hinge';
