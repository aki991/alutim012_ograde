import { useMemo } from 'react';
import { visibleMaterials } from '../../config/features';
import { ARCH_DEFAULT_TUBES, ARCH_LIMITS, archLeaf, archMaterials, type ArchSpec } from '../../domain/gates/archGate';
import { compareMaterials, MATERIAL_GROUPS, materialShape } from '../../domain/models/materialShape';
import type { Material } from '../../domain/models/types';
import { useAppStore } from '../../store/useAppStore';
import { NumInput } from '../forms/NumInput';
import { ChoiceGroup } from '../ui/ChoiceGroup';
import { SearchSelect } from '../ui/SearchSelect';

const fmt = (n: number) => `${Math.round(n).toLocaleString('sr-RS')} mm`;
const TONE = { error: 'text-[#b42318]', warn: 'text-amber-800' } as const;

/** pravougaone cevi (i ostali ravni linijski profili bez U oblika) iz cenovnika, po grupama kao u izboru materijala */
/** čepovi tarabica (komadni delovi sa kupolom) iz cenovnika */
function useCapOptions(materials: Material[]) {
  return useMemo(() => visibleMaterials(materials).filter((m) => { const s = materialShape(m); return s.type === 'piece' && s.solids.some((x) => x.prim === 'dome'); })
    .sort(compareMaterials).map((m) => ({ value: m.id, label: `${m.sku} · ${m.name}`, sku: m.sku })), [materials]);
}

function useTubeGroups(materials: Material[]) {
  return useMemo(() => {
    const list = visibleMaterials(materials).filter((m) => { const s = materialShape(m); return s.type === 'linear' && !s.section.round && !s.u; });
    return MATERIAL_GROUPS.map((g) => ({ label: g.label, items: list.filter((m) => materialShape(m).group === g.id).sort(compareMaterials).map((m) => ({ value: m.id, label: `${m.sku} · ${m.name}`, sku: m.sku })) })).filter((g) => g.items.length);
  }, [materials]);
}

/** mere preseka materijala „a × b“ (za opis vidljive strane) */
const dimsOf = (m: Material | undefined, d: readonly [number, number]): [number, number] => {
  const s = m ? materialShape(m) : null;
  if (s && s.type === 'linear') return [Math.max(s.section.w, s.section.h), Math.min(s.section.w, s.section.h)];
  return [Math.max(d[0], d[1]), Math.min(d[0], d[1])];
};

/**
 * Podešavanja lučne klizne kapije (kontra luk): dubina luka, razmak uspravnih, materijal i vidljiva strana rama, savijene cevi i uspravnih,
 * Γ vođica (uključena, materijal oba kraka, visina). Isto u projektu (Mere kapije) i u crtanju modela.
 */
export function ArchFields({ arch, W, leafH, onChange }: { arch: ArchSpec; W: number; leafH: number; onChange: (a: ArchSpec, key?: string) => void }) {
  const materials = useAppStore((s) => s.materials);
  const groups = useTubeGroups(materials);
  const capOptions = useCapOptions(materials);
  const fenceName = useAppStore((s) => (arch.fenceModelId ? s.settings.customModels?.find((m) => m.id === arch.fenceModelId)?.name : undefined));
  const leaf = useMemo(() => archLeaf(arch, W, leafH, materials), [arch, W, leafH, materials]);
  const mats = useMemo(() => archMaterials(arch, materials), [arch, materials]);
  const note = (field: string) => leaf.issues.filter((i) => i.field === field).map((i, k) => <div key={k} className={`text-[11.5px] ${TONE[i.level]}`} data-testid={`sl-issue-${field}`}>{i.msg}</div>);
  const clamp = (v: number, [lo, hi]: readonly [number, number]) => Math.min(hi, Math.max(lo, v));

  const num = (label: string, field: string, value: number | null, onCommit: (v: number | null) => void, hint?: string, allowEmpty = false) => (
    <div className="py-1" key={field}>
      <div className="grid grid-cols-[minmax(0,1fr)_110px_24px] gap-2 items-center">
        <span className="text-[13px] leading-tight">{label}{hint && <span className="block text-[11px] text-muted">{hint}</span>}</span>
        <NumInput value={value} testId={`sl-arch-${field}`} ariaLabel={label} placeholder={allowEmpty ? 'auto' : '—'} onCommit={(v) => { if (v === null && !allowEmpty) return; onCommit(v === null ? null : Math.round(v * 10) / 10); }} />
        <span className="text-[11px] text-muted">mm</span>
      </div>
      {note(`arch.${field}`)}
    </div>
  );

  const pick = (label: string, field: string, value: string | undefined, auto: Material | undefined, d: readonly [number, number], onPick: (id: string | undefined) => void) => (
    <label className="flex flex-col gap-1 text-[13px] py-1" key={field}>{label}
      <SearchSelect value={value ?? ''} onChange={(v) => onPick(v || undefined)} groups={groups} testId={`sl-arch-mat-${field}`} ariaLabel={label}
        placeholder={auto ? `auto: ${auto.name}` : `auto: cev ${d[0]}×${d[1]} (nema u cenovniku)`} searchLabel="Pretraga materijala" searchPlaceholder="Pretraga po nazivu ili šifri" />
    </label>
  );

  const face = (field: 'frameFace' | 'bentFace' | 'picketFace', m: Material | undefined, d: readonly [number, number]) => {
    const [a, b] = dimsOf(m, d);
    if (a === b) return null;
    return (
      <ChoiceGroup label="Vidljiva strana" testId={`sl-arch-${field}`} className="w-full" value={arch[field] ?? 'wide'} onChange={(v) => onChange({ ...arch, [field]: v }, `a-${field}`)}
        options={[{ value: 'wide', label: `Spreda se vidi ${a}`, testId: `sl-arch-${field}-wide` }, { value: 'narrow', label: `Spreda se vidi ${b}`, testId: `sl-arch-${field}-narrow` }]} />
    );
  };

  const g = arch.guide;
  const autoTop = leaf.guide && g.heightMm === undefined ? leaf.guide.top : null;
  return (
    <div className="pt-1 space-y-1" data-testid="sl-arch">
      <div className="text-[12px] font-bold uppercase text-muted">Lučna kapija — kontra luk</div>
      {note('arch.materials')}
      {num('Dubina luka', 'sagMm', arch.sagMm, (v) => v !== null && onChange({ ...arch, sagMm: clamp(v, ARCH_LIMITS.sagMm) }, 'a-sag'), `vrhovi tarabica na sredini su niži od krajeva; vrh na sredini ${fmt(leaf.topMid)} od donje ivice krila (bez čepa)`)}

      <div className="rounded-lg border border-line p-2 space-y-1" data-testid="sl-arch-frame">
        <div className="text-[12.5px] font-semibold">Ram (donja prečka i bočne stranice)</div>
        {pick('Materijal rama', 'frame', arch.frameMaterialId, mats.frame, ARCH_DEFAULT_TUBES.frame, (id) => onChange({ ...arch, frameMaterialId: id }, 'a-frame'))}
        {face('frameFace', mats.frame, ARCH_DEFAULT_TUBES.frame)}
      </div>

      <div className="rounded-lg border border-line p-2 space-y-1" data-testid="sl-arch-bent">
        <div className="text-[12.5px] font-semibold">Savijena cev (iza tarabica, strana dvorišta)</div>
        {pick('Materijal savijene cevi', 'bent', arch.bentMaterialId, mats.bent, ARCH_DEFAULT_TUBES.bent, (id) => onChange({ ...arch, bentMaterialId: id }, 'a-bent'))}
        {face('bentFace', mats.bent, ARCH_DEFAULT_TUBES.bent)}
        <div className="text-[11.5px] text-muted" data-testid="sl-arch-bent-info">Razvijena dužina luka {fmt(leaf.arcLengthMm)}; najniža tačka donje ivice {fmt(leaf.minUnder)} od donje ivice krila.</div>
      </div>

      <div className="rounded-lg border border-line p-2 space-y-1" data-testid="sl-arch-pickets">
        <div className="text-[12.5px] font-semibold">Tarabice (od donje prečke, vrhovi prate luk, glatka strana ka ulici)</div>
        {fenceName && <div className="text-[11.5px] text-muted" data-testid="sl-arch-fence">Tarabica, čep i razmak iz modela ograde „{fenceName}“.</div>}
        {pick('Tarabica', 'picket', arch.picketMaterialId, mats.picket, ARCH_DEFAULT_TUBES.picket, (id) => onChange({ ...arch, picketMaterialId: id }, 'a-picket'))}
        {face('picketFace', mats.picket, ARCH_DEFAULT_TUBES.picket)}
        <label className="flex flex-col gap-1 text-[13px] py-1">Čep tarabice
          <SearchSelect value={arch.capMaterialId ?? ''} onChange={(v) => onChange({ ...arch, capMaterialId: v || undefined }, 'a-cap')} groups={[{ label: 'Čepovi', items: capOptions }]} testId="sl-arch-mat-cap" ariaLabel="Čep tarabice"
            placeholder={mats.cap ? `auto: ${mats.cap.name}` : 'nema čepa u cenovniku'} searchLabel="Pretraga materijala" searchPlaceholder="Pretraga po nazivu ili šifri" />
        </label>
        {num('Tarabice iznad savijene cevi', 'picketOverMm', arch.picketOverMm ?? null, (v) => onChange({ ...arch, picketOverMm: v === null ? undefined : clamp(v, ARCH_LIMITS.picketOverMm) }, 'a-over'), 'od gornje ivice savijene cevi do vrha tarabice (bez čepa); prazno = 80 mm', true)}
        {num('Razmak između tarabica', 'picketGapMm', arch.picketGapMm, (v) => v !== null && onChange({ ...arch, picketGapMm: clamp(v, ARCH_LIMITS.picketGapMm) }, 'a-gap'), `${leaf.pickets.count} kom, stvaran razmak ${String(Math.round(leaf.pickets.gapMm * 10) / 10).replace('.', ',')} mm (jednak, i do bočnih stranica)`)}
      </div>

      <div className="rounded-lg border border-line p-2 space-y-1" data-testid="sl-arch-guide">
        <label className="flex items-center gap-2 text-[12.5px] font-semibold"><input type="checkbox" data-testid="sl-arch-guide-on" checked={g.on} onChange={(e) => onChange({ ...arch, guide: { ...g, on: e.target.checked } }, 'a-guide-on')} />Γ vođica pozadi (strana dvorišta, celom dužinom krila)</label>
        {g.on ? (
          <>
            <p className="text-[11.5px] text-muted">Vodoravni krak izlazi iz krila ka dvorištu, a na njegovom kraju je uspravni krak (paralelan sa krilom, ide nadole) koji prolazi između valjaka gornje vođice. Vođica je na posebnom stubu u dvorištu, pa krilo klizi pravo iako su vrhovi u luku.</p>
            {pick('Vodoravni krak (izlazi iz krila)', 'flange', g.flangeMaterialId, mats.flange, ARCH_DEFAULT_TUBES.flange, (id) => onChange({ ...arch, guide: { ...g, flangeMaterialId: id } }, 'a-flange'))}
            {pick('Uspravni krak (između valjaka)', 'leg', g.legMaterialId, mats.leg, ARCH_DEFAULT_TUBES.leg, (id) => onChange({ ...arch, guide: { ...g, legMaterialId: id } }, 'a-leg'))}
            {num('Visina Γ vođice (gornja ivica)', 'guide.heightMm', g.heightMm ?? null, (v) => onChange({ ...arch, guide: { ...g, heightMm: v === null ? undefined : clamp(v, ARCH_LIMITS.guideHeightMm) } }, 'a-guide-h'),
              autoTop !== null ? `od donje ivice krila; prazno = 50 mm ispod najniže tačke savijene cevi (sada ${fmt(autoTop)})` : 'od donje ivice krila; obrišite polje za polaznu visinu', true)}
            {note('arch.guide')}
          </>
        ) : <p className="text-[11.5px] text-muted">Bez Γ vođice gornja vođica hvata krilo kao kod obične klizne kapije.</p>}
      </div>
    </div>
  );
}
