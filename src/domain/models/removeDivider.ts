import type { CustomModel, CustomPart } from './custom';
import { barGroup, barLayoutInfo, layoutBars } from './guides';
import { cutGuidesAtDividers } from './reinforce';
import type { Material } from './types';

/**
 * Dugme „Obriši ojačanje“: briše vodoravna ojačanja (sva, ili samo zadata), bočni U profili presečeni na njima se ponovo spajaju, a prečke
 * svake grupe (iste U vođice) se raspoređuju po celoj visini: odstojanja od vrha i dna ostaju, razmak ostaje kao u polju pre brisanja, pa se
 * prazno mesto gde je bila cev popunjava prečkama. Isti model kad nema ojačanja.
 */
export function removeDividers(model: CustomModel, materials: Material[], ids?: Set<string>): CustomModel {
  const gone = (p: CustomPart) => !!p.divider && (!ids || ids.has(p.id));
  if (!model.parts.some(gone)) return model;
  // razmak prečki u polju pre brisanja (po grupi U vođica)
  const gapBefore = new Map<string, number>();
  for (const p of model.parts) {
    if (!p.guides || p.divider) continue;
    const k = p.guides.join('|');
    if (gapBefore.has(k)) continue;
    const info = barLayoutInfo(model, p, materials);
    if (info?.gap !== null && info?.gap !== undefined) gapBefore.set(k, info.gap);
  }
  // bez ojačanja: gornji komadi U profila se vraćaju u donje (veze prečki prelaze na donji komad)
  const splitIds = new Map(model.parts.filter((p) => p.splitOf).map((p) => [p.id, p.splitOf!]));
  let out = cutGuidesAtDividers({ ...model, parts: model.parts.filter((p) => !gone(p)) }, materials);
  const seen = new Set<string>();
  for (const p of out.parts) {
    if (!p.guides || p.divider) continue;
    const k = p.guides.join('|');
    if (seen.has(k)) continue;
    seen.add(k);
    const before = [...gapBefore.entries()].find(([key]) => key.split('|').map((g) => splitIds.get(g) ?? g).join('|') === k)?.[1];
    const grp = barGroup(out, p, materials);
    const info = barLayoutInfo(out, p, materials);
    if (!grp || !info || info.mixed || before === undefined) continue;
    const g = before;
    const count = Math.max(1, Math.round((info.H - info.top - info.bottom + g) / (info.h + g)));
    const r = layoutBars(out, p.id, materials, { count, top: info.top, bottom: info.bottom, gap: g, auto: 'gap', lufta: info.lufta, countChange: count !== info.count });
    if (!('error' in r)) out = r.model;
  }
  return out;
}
