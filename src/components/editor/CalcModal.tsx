import { useMemo } from 'react';
import { Undo2 } from 'lucide-react';
import { buildBom, computePrice } from '../../domain/pricing/calc';
import { buildCuttingList, cutOptions, DEFAULT_MIN_KEEP_MM, profileUsage, type ProfileUsage } from '../../domain/pricing/cutting';
import { materialName } from '../../domain/models/spec';
import { followsKgPrice, priceFromKg } from '../../domain/pricing/kgPrice';
import { previousPrice, previousPricing, pricingRestored, pricingWithNew, withNewPrice, withRestoredPrice } from '../../domain/pricing/previousPrice';
import type { PricingPriceKey, Project } from '../../domain/models/types';
import { useAppStore } from '../../store/useAppStore';
import { fmtMoney, fmtNum, fromCurrency, toCurrency } from '../../utils/units';
import { NumberField, PriceInput, SegmentedField, ToggleField } from '../forms/Fields';
import { Modal } from '../ui/Modal';
import { LIMITS } from '../../domain/validation/limits';
import { FinishingSummary } from '../production/FinishingSummary';
import { IncompletePriceNotice } from './IncompletePriceNotice';

export function CalcModal({ project, onClose }: { project: Project; onClose: () => void }) {
  const materials = useAppStore((s) => s.materials);
  const specs = useAppStore((s) => s.settings.modelSpecs);
  const settings = useAppStore((s) => s.settings);
  const mutate = useAppStore((s) => s.mutate);
  const upsertMaterial = useAppStore((s) => s.upsertMaterial);
  const bom = useMemo(() => buildBom(project, materials, specs), [project, materials, specs]);
  const price = useMemo(() => computePrice(project, materials, specs), [project, materials, specs]);
  // utrošen i otpadni materijal po profilu iz krojne liste; otpad = sve kraće od najkraćeg ostatka za magacin
  const opts = cutOptions(settings);
  const minKeep = opts.minKeepMm ?? DEFAULT_MIN_KEEP_MM;
  const usage = useMemo(() => {
    const list = buildCuttingList(project, specs, materials, opts);
    return new Map<string, ProfileUsage>(list.profiles.map((p) => [p.profile, profileUsage(p, opts.stockMm, minKeep)]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project, materials, specs, opts.stockMm, opts.kerfMm, opts.saveMaterial, minKeep]);
  const usageOf = (name: string, materialId: string) => usage.get(name) ?? usage.get(materialName(materials, materialId));
  const anyUsage = bom.some((l) => l.unit === 'm' && usageOf(l.name, l.materialId));
  const pr = project.settings.pricing;
  const money = (n: number) => fmtMoney(n, settings.currency, settings.currencyRateToEur);
  // iznosi se čuvaju u dinarima; u evrima se prikazuju i unose preračunati po kursu
  const cur = (rsd: number) => toCurrency(rsd, settings.currency, settings.currencyRateToEur);
  const fromCur = (v: number) => fromCurrency(v, settings.currency, settings.currencyRateToEur);
  const curStep = settings.currency === 'EUR' ? 0.1 : 10;
  const setPricing = (patch: Partial<typeof pr>, key?: string) => mutate((p) => ({ ...p, updatedAt: new Date().toISOString(), settings: { ...p.settings, pricing: { ...p.settings.pricing, ...patch } } }), key ?? null);
  const empty = project.items.length === 0;
  // cene rada, montaže i plastificiranja: izmena pamti staru cenu, a dugme ispod polja je vraća
  const setPrice = (key: PricingPriceKey, rsd: number, k: string) => mutate((p) => ({ ...p, updatedAt: new Date().toISOString(), settings: { ...p.settings, pricing: pricingWithNew(p.settings.pricing, key, rsd) } }), k);
  const restorePrice = (key: PricingPriceKey) => mutate((p) => ({ ...p, updatedAt: new Date().toISOString(), settings: { ...p.settings, pricing: pricingRestored(p.settings.pricing, key) } }));
  const restoreHint = (key: PricingPriceKey) => { const prev = previousPricing(pr, key); return prev === null ? undefined : <RestoreButton label={money(prev)} testId={`price-restore-${key}`} onClick={() => restorePrice(key)} />; };

  return (
    <Modal
      title="Kalkulacija materijala i cene"
      width={1120}
      onClose={onClose}
      footer={
        <>
          <span className="mr-auto text-sm text-muted">Ukupno sa PDV-om:&nbsp;<b className="text-ink text-lg tabular-nums" data-testid="calc-total-footer">{money(price.grossTotal)}</b></span>
          <button className="btn" onClick={onClose} data-testid="calc-close" data-autofocus>Zatvori</button>
        </>
      }
    >
      {empty && <div className="rounded-lg bg-slate-50 border border-line px-4 py-6 text-center text-sm text-muted mb-4" data-testid="calc-empty">Projekat je prazan — nema materijala ni cene. Dodajte elemente da biste dobili obračun.</div>}
      <IncompletePriceNotice count={price.unpricedCount} />
      <div className="grid lg:grid-cols-[minmax(0,1.5fr)_minmax(320px,1fr)] gap-6">
        <div className="min-w-0">
          <h3 className="font-semibold mb-2">Spisak materijala</h3>
          <table className="w-full table-fixed" data-testid="calc-bom">
            <colgroup><col /><col className="w-[84px]" /><col className="w-[104px]" /><col className="w-[104px]" /></colgroup>
            <thead><tr><th className="th">Stavka</th><th className="th text-right">Količina</th><th className="th text-right">Cena/JM</th><th className="th text-right">Ukupno</th></tr></thead>
            <tbody>
              {bom.map((l) => {
                const mat = materials.find((m) => m.id === l.materialId);
                const u = l.unit === 'm' ? usageOf(l.name, l.materialId) : undefined;
                return (
                  <tr key={l.key}>
                    <td className="td !px-2"><div className="font-medium text-[13px] leading-snug break-words">{l.name}</div><div className="text-[11px] text-muted">{l.group}{l.group !== 'Dodatni materijal' && (l.missingPrice || l.unitPriceNet <= 0) && <span className="text-amber-800"> · {l.missingPrice ? 'materijal nije u cenovniku' : 'cena 0 — proveriti'}</span>}</div>
                      {u && <div className="text-[11px] text-muted tabular-nums" data-testid={`calc-usage-${l.materialId}`}>Utrošeno {fmtNum(u.usedMm / 1000, 2)} m · <span className="text-amber-800">otpad {fmtNum(u.wasteMm / 1000, 2)} m</span>{u.keepMm > 0 && <> · ostatak za magacin {fmtNum(u.keepMm / 1000, 2)} m</>}</div>}
                    </td>
                    <td className="td !px-2 text-right tabular-nums text-[13px]" title={`Geometrijski: ${fmtNum(l.geometricQty, 2)} ${l.unit}`}>{fmtNum(l.purchaseQty, l.unit === 'kom' ? 0 : 2)}<span className="text-muted"> {l.unit}</span></td>
                    <td className="td !px-2 text-right">
                      {mat && followsKgPrice(mat, settings.kgPrice) && priceFromKg(mat, settings.kgPrice!.priceRsd) !== null ? (
                        // cena iz zajedničke cene po kg: menja se na stranici Materijali i cene
                        <span className="text-[13px] tabular-nums" data-testid={`price-from-kg-${mat.id}`} title="Cena se računa iz cene po kilogramu za cevi i mase materijala">{fmtNum(cur(mat.unitPrice), 2)}<span className="block text-[11px] text-muted">iz cene po kg</span></span>
                      ) : mat ? (
                        <>
                          <PriceInput label={`Cena: ${l.name}`} testId={`price-input-${mat.id}`} className="!py-1 !px-2" rsd={mat.unitPrice} onChange={(v) => upsertMaterial(withNewPrice(mat, v))} />
                          {previousPrice(mat) !== null && <RestoreButton label={money(previousPrice(mat)!)} testId={`price-restore-${mat.id}`} onClick={() => upsertMaterial(withRestoredPrice(mat))} />}
                        </>
                      ) : <span className="text-[13px] tabular-nums">{fmtNum(cur(l.unitPriceNet), 2)}</span>}
                    </td>
                    <td className="td !px-2 text-right tabular-nums font-semibold text-[13px]">{fmtNum(cur(l.total), settings.currency === 'EUR' ? 2 : 0)}</td>
                  </tr>
                );
              })}
              <tr className="bg-slate-50 font-semibold"><td className="td !px-2" colSpan={3}>Materijal ukupno (neto, {settings.currency})</td><td className="td !px-2 text-right tabular-nums">{fmtNum(cur(price.materialTotal), settings.currency === 'EUR' ? 2 : 0)}</td></tr>
            </tbody>
          </table>
          {anyUsage && <p className="text-[11.5px] text-muted mt-1.5" data-testid="calc-waste-note">Utrošeno i otpad su iz krojne liste. Otpad je sve kraće od {fmtNum(minKeep, 0)} mm (Podešavanja → Sečenje materijala → Najkraći ostatak za magacin), uključujući rez testere.</p>}
          <FinishingSummary value={price.finishing} />
        </div>

        <div className="min-w-0">
          <h3 className="font-semibold mb-1">Obračun</h3>
          <table className="w-full mb-3" data-testid="calc-breakdown">
            <tbody>
              {price.rows.map((r) => (
                <tr key={r.label} className={r.emphasis ? 'bg-slate-50' : ''}>
                  <td className={`py-1.5 px-2 text-[13px] ${r.emphasis ? 'font-semibold' : ''}`}>{r.label}<div className="text-[10.5px] text-muted font-normal">{r.base}</div></td>
                  <td className={`py-1.5 px-2 text-right tabular-nums text-[13px] whitespace-nowrap ${r.emphasis ? 'font-bold' : ''}`}>{money(r.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="rounded-lg bg-primary-50 px-3 py-3 flex justify-between items-baseline mb-4"><b>Ukupno sa PDV-om</b><b className="text-xl tabular-nums" data-testid="calc-total">{money(price.grossTotal)}</b></div>

          <h3 className="font-semibold mb-1">Parametri cene</h3>
          <NumberField label="Plastificiranje po m² (neto)" testId="calc-coating-rate" unit={`${settings.currency}/m²`} value={cur(pr.coatingPerM2Rsd ?? 0)} range={{ min: 0, max: 100000 }} allowZero integer={false} step={curStep} onCommit={(v) => setPrice('coatingPerM2Rsd', fromCur(v), 'coating')} hint={restoreHint('coatingPerM2Rsd')} />
          <SegmentedField label="Zarada" value={pr.profitMode} options={[{ value: 'margin', label: 'Marža' }, { value: 'markup', label: 'Uvećanje' }]} onChange={(v) => setPricing({ profitMode: v })} testId="profit-mode" />
          <NumberField label={pr.profitMode === 'margin' ? 'Marža' : 'Uvećanje'} unit="%" value={pr.profitPercent} range={{ min: 0, max: 99 }} allowZero integer={false} step={1} onCommit={(v) => setPricing({ profitPercent: v }, 'pp')} />
          <NumberField label="Popust" unit="%" value={pr.discountPercent} range={LIMITS.percent} allowZero integer={false} step={1} onCommit={(v) => setPricing({ discountPercent: v }, 'dp')} />
          <NumberField label="PDV" unit="%" value={pr.vatPercent} range={LIMITS.percent} allowZero integer={false} step={1} onCommit={(v) => setPricing({ vatPercent: v }, 'vat')} />
          <ToggleField label="Cene su bruto" checked={pr.pricesIncludeVat} onLabel="Sa PDV-om" offLabel="Bez PDV-a" onChange={(v) => setPricing({ pricesIncludeVat: v })} />
          <NumberField label="Rad po m²" unit={`${settings.currency}/m²`} value={cur(pr.laborPerM2Rsd)} range={{ min: 0, max: 100000 }} allowZero integer={false} step={curStep} onCommit={(v) => setPrice('laborPerM2Rsd', fromCur(v), 'l1')} hint={restoreHint('laborPerM2Rsd')} />
          <NumberField label="Rad po kapiji" unit={settings.currency} value={cur(pr.laborPerGateRsd)} range={{ min: 0, max: 500000 }} allowZero integer={false} step={curStep} onCommit={(v) => setPrice('laborPerGateRsd', fromCur(v), 'l2')} hint={restoreHint('laborPerGateRsd')} />
          <NumberField label="Montaža po m" unit={`${settings.currency}/m`} value={cur(pr.installPerMeterRsd)} range={{ min: 0, max: 100000 }} allowZero integer={false} step={curStep} onCommit={(v) => setPrice('installPerMeterRsd', fromCur(v), 'i1')} hint={restoreHint('installPerMeterRsd')} />
          <NumberField label="Montaža po kapiji" unit={settings.currency} value={cur(pr.installPerGateRsd)} range={{ min: 0, max: 500000 }} allowZero integer={false} step={curStep} onCommit={(v) => setPrice('installPerGateRsd', fromCur(v), 'i2')} hint={restoreHint('installPerGateRsd')} />
        </div>
      </div>
    </Modal>
  );
}

/** dugme koje vraća cenu upisanu pre poslednje izmene */
function RestoreButton({ label, testId, onClick }: { label: string; testId: string; onClick: () => void }) {
  return (
    <button type="button" className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline whitespace-nowrap" data-testid={testId} title={`Vrati staru cenu: ${label}`} onClick={onClick}>
      <Undo2 size={11} />Vrati {label}
    </button>
  );
}
