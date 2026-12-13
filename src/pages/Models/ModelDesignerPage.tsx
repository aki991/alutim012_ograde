import { guidesOf } from '../../domain/models/guides';
import { archLeaf, archModelAt } from '../../domain/gates/archGate';

/** lučna kapija: krilo se pri otvaranju sastavlja iznova iz podešavanja luka (sačuvani delovi mogu biti iz starije verzije aplikacije) */
const freshArch = (m: CustomModel | undefined): CustomModel | undefined => (m?.arch ? archModelAt(m, m.widthMm, m.heightMm, useAppStore.getState().materials) : m);
import { defaultTolMm, FENCE_TOL_MM, GATE_TOL_MM, partTolMm } from '../../domain/models/tolerance';
import { settleModel as settle } from '../../domain/models/settle';
import { fillHardware, removeParts } from '../../domain/models/terraceHardware';
import { NumInput } from '../../components/forms/NumInput';
import { ChoiceGroup } from '../../components/ui/ChoiceGroup';
import { Switch } from '../../components/ui/Switch';
import { GlassRailingPanel } from '../../components/designer/GlassRailingPanel';
import { IncompletePriceNotice } from '../../components/editor/IncompletePriceNotice';
import { checkDrawing } from '../../domain/models/drawingCheck';
import { checkSizes } from '../../domain/models/sizeCheck';
import { SizeProbe } from '../../components/designer/SizeProbe';
import { FitBox } from '../../components/designer/FitBox';
import { hingesAlongEdge, isHingeMaterial, restOnSurface } from '../../domain/models/surface';
import { layerPart, layerParts } from '../../domain/models/overlap';
import { picketSupports, supportsBehindPickets } from '../../domain/models/picketLayers';
import { ALL_FRAME_SIDES, frameIds, isFramePart, modelWithFrame, modelWithoutFrame, modelWithRotatedFrame, resizeWithFrame } from '../../domain/models/frame';
import { wantsGateFrame } from '../../domain/models/gateFrame';
import { addDivider, addDividerToLeaves } from '../../domain/models/reinforce';
import { removeDividers } from '../../domain/models/removeDivider';
import { GateDesignModal } from '../../components/gates/GateDesignModal';
import { SlidingAssemblyArt } from '../../components/gates/SlidingAssemblyArt';
import { SlidingDesignerPanel, SlidingPartButtons } from '../../components/gates/SlidingDesignerPanel';
import { closingPostOffset, type SlidingSpec } from '../../domain/gates/slidingAssembly';
import { placeSliding } from '../../domain/gates/slidingLayout';
import { compPart, partDef } from '../../domain/gates/slidingParts';
import { createGate } from '../../domain/models/factories';
import { defaultGateConfig, gateClearWidth, GATE_TYPE_LABELS } from '../../domain/gates/gateModels';
import { panelStarts, panelWidthOf } from '../../domain/gates/radiusGate';
import { AlertTriangle, ArrowLeft, Info, Copy, Download, FileText, Link2, MousePointer2, PanelLeftClose, PanelLeftOpen, SlidersHorizontal, Redo2, Rows3, Search, Trash2, Undo2, X } from 'lucide-react';
import { lazy, Suspense, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { Designer2D } from '../../components/designer/Designer2D';
import { PartSvg } from '../../components/designer/PartsSvg';
import { GuideSection } from '../../components/designer/GuideSection';
import { SideSection } from '../../components/designer/SideSection';
import { ProfileCutPanel } from '../../components/designer/ProfileCutPanel';
import { profileCutsError } from '../../domain/models/profileCuts';
import { PresekView } from '../../components/designer/PresekView';
import { SlopeModal } from '../../components/designer/SlopeModal';
import { FEATURES, visibleMaterials } from '../../config/features';
import { HardwarePanel } from '../../components/designer/HardwarePanel';
import { TerraceMeasuresModal } from '../../components/designer/TerraceMeasuresModal';
import { MaterialPicker } from '../../components/designer/MaterialPicker';
import { SketchSvg } from '../../components/designer/Sketch';
import { downloadSketchPdf, downloadSketchSvg } from '../../services/pdfSketch';
import { resolveParts, ShapeIcon } from '../../components/designer/PartsSvg';
import { leafKey, leafSeed } from '../../domain/models/leafSeed';
import { allFenceModels } from '../../domain/models/customRegistry';
import { colorHex, FENCE_MODELS, normalizeColorKey } from '../../domain/models/catalog';
import { GATE_POST_EXTRA_MM } from '../../domain/gates/design';
import { extraSpecKey } from '../../domain/models/spec';
import { modelMaterialIds } from '../../domain/models/materialUsage';
import { autoGateSpec, pairRoleOf, pairWidth, type PairLayout } from '../../domain/models/pairHardware';
import { hingeCountFor } from '../../domain/gates/hingeRule';
import { pickFromModel, resizePair, withPairHardware, withSingleHardware } from '../../domain/models/doubleGateSeed';

import { ColorChartModal, normalizeFavorites } from '../../components/forms/ColorChartModal';
import { CUSTOM_KIND_LABELS, customBom, newCustomModel, newTerraceModel, repeatPart, setPartsColor, type CustomModel, type CustomPart } from '../../domain/models/custom';
import { capsOver, groupHasCaps, layoutVBars, setGroupCaps, vBarGroup, vLayoutInfo } from '../../domain/models/vbars';
import { attachToGuides, barGroup, barLayoutInfo, gapRange, guideReport, layoutBars, type LayoutAuto } from '../../domain/models/guides';
import type { Lufta } from '../../domain/models/custom';
import { checkNewOverlap } from '../../domain/models/overlap';
import { replaceMaterial, replaceOptions, replaceRole, replaceTargets } from '../../domain/models/replace';
import { ConfirmDialog, Modal } from '../../components/ui/Modal';
import { compareMaterials, isSymmetricRect, isTerraceMaterial, MATERIAL_GROUPS, materialShape, matchesSearch, sectionFace, type MaterialGroupId, type Section } from '../../domain/models/materialShape';
import type { FenceModelId, GateType, Material } from '../../domain/models/types';
import { useAppStore } from '../../store/useAppStore';
import { uid } from '../../utils/id';
import { fmtMoney } from '../../utils/units';

const Designer3D = lazy(() => import('../../components/designer/Designer3D'));

type ViewMode = '2d' | '3d' | 'split' | 'presek' | 'skica' | 'mere';

/**
 * Brojčano polje: Enter ili izlazak iz polja potvrđuje unos, Esc vraća staru vrednost. Dok se kuca, ništa se ne menja,
 * pa međuvrednosti (npr. dok se briše 990 da bi se ukucalo novo) ne prave izmene ni greške. Neispravna vrednost se ne primenjuje
 * i polje javlja dozvoljeni opseg.
 */
function Num({ label, value, onChange, min = -100000, max = 100000, testId, unit = 'mm', readOnly = false, onSame }: { label: string; value: number; onChange: (v: number) => void; min?: number; max?: number; testId?: string; unit?: string; readOnly?: boolean; onSame?: () => void }) {
  return <label className="flex items-start justify-between gap-2 py-1.5 text-[13px]">
    <span className="text-slate-600 pt-2">{label}{readOnly && <span className="block text-[11px] text-muted">Izračunato</span>}</span>
    <span className="w-[132px] shrink-0 flex items-start gap-1.5">
      <NumInput value={value} testId={testId} ariaLabel={label} required min={min} max={max} unit={unit} readOnly={readOnly} onSame={onSame}
        onCommit={(v) => { if (v !== null) onChange(v); }} />
      <span className="text-muted w-7 text-xs pt-2">{unit}</span>
    </span>
  </label>;
}

const AUTO_LABELS: Record<LayoutAuto, string> = { gap: 'razmak između prečki', bottom: 'odstojanje od dna', top: 'odstojanje od vrha' };

/**
 * Raspored prečki kad vodoravno ojačanje deli platno: za svako polje (ispod, između i iznad ojačanja) poseban raspored, sa odstojanjima
 * od ojačanja. Bez ojačanja isto što i jedan raspored.
 */
function BarLayoutZones({ model, bar, materials, onApply, onError }: { model: CustomModel; bar: CustomPart; materials: Material[]; onApply: (m: CustomModel) => void; onError: (msg: string) => void }) {
  const grp = barGroup(model, bar, materials);
  if (!grp || !model.parts.some((p) => p.divider)) return <BarLayoutBox model={model} bar={bar} materials={materials} onApply={onApply} onError={onError} />;
  // ceo prostor za prečke (od najnižeg do najvišeg polja) i prečke iste vrste u svakom polju
  const sameKind = (p: CustomPart) => !p.divider && (bar.guides ? !!p.guides && p.guides[0] === bar.guides[0] && p.guides[1] === bar.guides[1] : !p.guides && p.materialId === bar.materialId && Math.abs(p.angleDeg - bar.angleDeg) < 1e-6);
  const candidates = model.parts.filter(sameKind);
  const zoneOfBar = (p: CustomPart) => { const g = barGroup(model, p, materials); return g ? `${g.yBot}|${g.yTop}` : null; };
  const zones = new Map<string, { lead: CustomPart; y0: number; y1: number }>();
  for (const p of candidates) {
    const k = zoneOfBar(p);
    if (!k || zones.has(k)) continue;
    const [y0, y1] = k.split('|').map(Number);
    zones.set(k, { lead: p, y0, y1 });
  }
  const list = [...zones.values()].sort((a, b) => b.y0 - a.y0);
  const divs = model.parts.filter((p) => p.divider);
  const nearDiv = (y: number) => divs.some((d) => { const s = materialShape(materials.find((m) => m.id === d.materialId) ?? materials[0]); if (s.type !== 'linear') return false; const x = sectionFace(s.section, d.rot); return Math.abs(d.y + x.u0 - y) < 1 || Math.abs(d.y + x.u1 - y) < 1; });
  return (
    <div data-testid="bar-layout-zones">
      <p className="text-[11.5px] text-muted mt-2">Ojačanje deli platno na {list.length} polja: prečke se raspoređuju u svakom polju posebno, a odstojanja se mere od ojačanja.</p>
      {list.map((z, i) => {
        const above = nearDiv(z.y0); const below = nearDiv(z.y1);
        const title = above && below ? 'Prečke između ojačanja' : above ? 'Prečke iznad ojačanja' : below ? 'Prečke ispod ojačanja' : 'Prečke';
        return <BarLayoutBox key={`${z.y0}-${z.y1}-${i}`} model={model} bar={z.lead} materials={materials} onApply={onApply} onError={onError}
          title={title} topLabel={below ? 'Od ojačanja (gore)' : undefined} bottomLabel={above ? 'Od ojačanja (dole)' : undefined} />;
      })}
    </div>
  );
}

/** Raspored prečki grupe (isti materijal, iste U vođice): broj, odstojanje od vrha i dna i razmak; jedna mera se računa sama. */
function BarLayoutBox({ model, bar, materials, onApply, onError, title, topLabel, bottomLabel }: { model: CustomModel; bar: CustomPart; materials: Material[]; onApply: (m: CustomModel) => void; onError: (msg: string) => void; title?: string; topLabel?: string; bottomLabel?: string }) {
  const [auto, setAuto] = useState<LayoutAuto>('gap');
  const [gap1, setGap1] = useState(20);
  // uspravne letvice (tarabice): isti raspored po širini polja, bez lufta i nagiba, sa čepovima na vrhu
  const vert = !barGroup(model, bar, materials) && !!vBarGroup(model, bar, materials);
  const info = vert ? vLayoutInfo(model, bar, materials) : barLayoutInfo(model, bar, materials);
  if (!info) return null;
  const single = info.count === 1;
  const eff: LayoutAuto = single && auto === 'gap' ? 'bottom' : auto;
  const cur = { count: info.count, top: info.top, bottom: info.bottom, gap: info.gap ?? gap1 };
  const lufta = info.lufta;
  const run = (patch: Partial<typeof cur>, extra: { lufta?: Lufta; auto?: LayoutAuto; countChange?: boolean } = {}) => {
    const r = vert
      ? layoutVBars(model, bar.id, materials, { ...cur, ...patch, auto: extra.auto ?? auto, countChange: extra.countChange })
      : layoutBars(model, bar.id, materials, { ...cur, ...patch, auto: extra.auto ?? auto, lufta: extra.lufta ?? lufta, countChange: extra.countChange });
    if ('error' in r) onError(r.error); else onApply(r.model);
  };
  /** promena tipa: razmak se dovodi u opseg novog tipa (bez lufta: najviše 0, sa luftom: najmanje 0), a odstojanje od dna se preračuna */
  const setLufta = (next: Lufta) => {
    if (next === lufta) return;
    const g = single ? 0 : next === 'bez' ? Math.min(0, cur.gap) : Math.max(0, cur.gap);
    setAuto('bottom');
    run({ gap: g }, { lufta: next, auto: 'bottom' });
  };
  const range = gapRange(info, eff, lufta);
  const fmtR = (n: number) => String(n).replace('.', ',');
  return (
    <div className="mt-2 rounded-lg border border-line p-2" data-testid="bar-layout">
      <div className="text-[12.5px] font-semibold mb-1 flex items-center gap-1.5"><Rows3 size={14} />{title ?? (vert ? 'Raspored letvica' : 'Raspored prečki')}</div>
      <p className="text-[11.5px] text-muted mb-1">{vert ? 'Prostor za letvice (širina polja)' : info.free ? 'Prostor za prečke (visina modela između ramova)' : 'Visina bočnih strana'} <b data-testid="layout-height">{String(info.H).replace('.', ',')} mm</b>, {info.mixed ? <>{vert ? 'letvice' : 'prečke'} različitih {vert ? 'širina' : 'debljina'} (<b>{info.count} kom</b>): razmak važi između svih susednih, užih i širih.</> : <>{vert ? 'širina letvice' : 'visina prečke'} <b>{String(info.h).replace('.', ',')} mm</b>.</>} {vert ? 'Letvice' : 'Prečke'} se rasporede same.</p>
      {!vert && <>
      <div className="flex items-center justify-between gap-2 py-1 text-[13px]">
        <span className="text-slate-600">Tip ograde</span>
        <ChoiceGroup label="Tip ograde" value={lufta} onChange={setLufta}
          options={([['sa', 'Sa luftom'], ['bez', 'Bez lufta']] as [Lufta, string][]).map(([v, label]) => ({ value: v, label, testId: `layout-lufta-${v}` }))} />
      </div>
      <p className="text-[11.5px] text-muted mb-1" data-testid="layout-lufta-help">{lufta === 'bez'
        ? 'Bez lufta: između prečki nema procepa, razmak ide od 0 u minus (prečke se uvlače jedna u drugu).'
        : 'Sa luftom: između prečki se vidi procep, razmak ide od 0 do najvećeg koji staje.'}</p>
      </>}
      <Num label={vert ? 'Broj letvica' : 'Broj prečki'} unit="kom" value={info.count} min={1} max={200} testId="layout-count" onSame={() => onError('')} onChange={(v) => run({ count: Math.round(v) }, { countChange: true })} />
      <Num label={vert ? 'Od leve ivice' : topLabel ?? 'Od vrha'} value={info.top} min={0} testId="layout-top" readOnly={eff === 'top'} onChange={(v) => run({ top: v })} />
      <Num label={vert ? 'Od desne ivice' : bottomLabel ?? 'Od dna'} value={info.bottom} min={0} testId="layout-bottom" readOnly={eff === 'bottom'} onChange={(v) => run({ bottom: v })} />
      <Num label="Razmak između" value={info.gap ?? 0} min={-1000} testId="layout-gap" readOnly={eff === 'gap' || single} onChange={(v) => { setGap1(v); run({ gap: v }); }} />
      <label className="flex items-center justify-between gap-2 py-1 text-[12.5px]">
        <span className="text-slate-600">Sama se računa</span>
        <select className="input !w-auto !py-1" data-testid="layout-auto" value={eff} onChange={(e) => setAuto(e.target.value as LayoutAuto)}>
          {(Object.keys(AUTO_LABELS) as LayoutAuto[]).filter((k) => !(single && k === 'gap')).map((k) => <option key={k} value={k}>{vert ? ({ gap: 'razmak između letvica', bottom: 'odstojanje od desne ivice', top: 'odstojanje od leve ivice' } as Record<LayoutAuto, string>)[k] : AUTO_LABELS[k]}</option>)}
        </select>
      </label>
      <p className="text-[11.5px] text-muted mb-1" data-testid="layout-gap-min">
        {info.count < 2 ? 'Razmak postoji tek sa dve ili više prečki.'
          : eff === 'gap' ? <>Razmak se računa: <b>{fmtR(range.min)} mm</b>.{lufta === 'bez' && info.gapMin < 0 ? <> Najmanji mogući je <b>{fmtR(info.gapMin)} mm</b>.</> : null}</>
            : <>Dozvoljen razmak: od <b>{fmtR(range.min)}</b> do <b>{fmtR(range.max)} mm</b>{lufta === 'bez' && info.gapMin >= 0 ? ' (prečke bez nagiba ne mogu da se uvuku, pa je razmak 0)' : ''}.</>}
      </p>
      {vert && (
        <Num label="Od poda (podignuto)" value={model.liftMm ?? 0} min={0} max={500} testId="layout-lift" onChange={(v) => onApply({ ...model, liftMm: v })} />
      )}
      {vert && (
        <div data-testid="layout-caps-row"><Switch label="Čep na vrhu svake letvice" testId="layout-caps" checked={groupHasCaps(model, bar, materials)}
          onChange={(on) => { const r = setGroupCaps(model, bar, materials, on); if ('error' in r) onError(r.error); else onApply(r.model); }} /></div>
      )}
      <p className="text-[11.5px] text-muted">Izmena broja prečki dodaje kopije izabrane prečke ili skida prečke pri dnu. Ako prečke ne staju u {info.free ? 'raspoloživu visinu' : 'visinu bočnih strana'}, izmena se ne primenjuje i obaveštenje navodi razlog.</p>
    </div>
  );
}

/** Čeona strana pravougaone cevi: dva dugmeta sa merama stranica preseka (npr. 60 mm i 40 mm); izabrana je okrenuta ka posmatraču. */
/**
 * Boja izabranih delova (npr. crn ram, a sive prečke i bočni U profil): pet boja za brzi izbor i cela karta boja (RAL), kao na
 * strani Trenutni projekat. „Boja modela“ vraća delove na boju modela.
 */
function PartColorField({ testPrefix, colors, modelColor, onPick }: { testPrefix: string; colors: (string | undefined)[]; modelColor: string; onPick: (color: string | null) => void }) {
  const [open, setOpen] = useState(false);
  const favorites = normalizeFavorites(useAppStore((s) => s.settings.favoriteColors));
  const distinct = [...new Set(colors.map((c) => c ?? ''))];
  const cur = distinct.length === 1 ? distinct[0] : null; // '' = boja modela, null = različite boje
  const label = cur === null ? 'različite boje' : cur ? normalizeColorKey(cur) : `boja modela (${normalizeColorKey(modelColor)})`;
  const own = colors.some((c) => !!c);
  return (
    <div className="py-1.5 text-[13px]" data-testid={`${testPrefix}-color-box`}>
      <div className="flex items-baseline justify-between gap-2 mb-1">
        <span className="text-slate-600">{colors.length > 1 ? 'Boja izabranih delova' : 'Boja dela'}</span>
        <span className="text-[12px] text-slate-600 tabular-nums" data-testid={`${testPrefix}-color-value`}>{label}</span>
      </div>
      <div className="flex flex-wrap items-center gap-1.5" role="radiogroup" aria-label={colors.length > 1 ? 'Boja izabranih delova' : 'Boja dela'}>
        {favorites.map((k) => (
          <button key={k} type="button" role="radio" aria-checked={cur === k} aria-label={k} title={k} data-color={k} onClick={() => onPick(k)}
            className={`w-6 h-6 rounded-full shrink-0 ${cur === k ? 'ring-2 ring-primary ring-offset-2' : 'ring-1 ring-black/15 hover:ring-2 hover:ring-slate-400'}`} style={{ background: colorHex(k) }} />
        ))}
        <button type="button" className="btn btn-sm !px-2" data-testid={`${testPrefix}-color`} aria-label="Otvori kartu boja za izabrane delove" onClick={() => setOpen(true)}>
          <span className="w-4 h-4 rounded-full ring-1 ring-black/20" style={{ background: colorHex(cur || modelColor) }} />Karta boja
        </button>
        <button type="button" className="btn btn-sm !px-2" data-testid={`${testPrefix}-color-reset`} disabled={!own} title="Delovi dobijaju boju modela" onClick={() => onPick(null)}>Boja modela</button>
      </div>
      {open && <ColorChartModal value={cur || ''} favorites={favorites} onPick={(k) => onPick(k)} onFavorites={(list) => useAppStore.getState().updateSettings({ favoriteColors: list })} onClose={() => setOpen(false)} />}
    </div>
  );
}

function FaceChoice({ testPrefix, a, b, firstPressed, secondPressed, mixed, onPick }: { testPrefix: string; a: number; b: number; firstPressed: boolean; secondPressed?: boolean; mixed?: boolean; onPick: (rot: number) => void }) {
  const f = (n: number) => String(Math.round(n * 100) / 100).replace('.', ',');
  const sq = Math.abs(a - b) < 0.05;
  const second = secondPressed ?? !firstPressed;
  return (
    <div className="grid gap-1 py-1 text-[13px]" data-testid={`${testPrefix}-face`}>
      <span className="text-slate-600">Čeona strana{sq ? '' : ` cevi ${f(a)}×${f(b)}`}{mixed ? ' (različito)' : ''}</span>
      {sq ? <p className="text-[11.5px] text-muted">Kvadratni presek: nema šta da se okreće.</p> : (
        <>
          <ChoiceGroup label="Čeona strana cevi" value={firstPressed ? '0' : second ? '90' : ''} onChange={(v) => onPick(Number(v))}
            options={[{ value: '0', label: `${f(a)} mm`, testId: `${testPrefix}-face-0` }, { value: '90', label: `${f(b)} mm`, testId: `${testPrefix}-face-90` }]} />
          <p className="text-[11.5px] text-muted">Stranica okrenuta ka posmatraču (širina cevi na crtežu). Uglovi sečenja ostaju isti, a menjaju se dužine u krojnoj listi.</p>
        </>
      )}
    </div>
  );
}

function Palette({ materials, usedIds, activeId, onPick, terrace, showAll }: {
  materials: Material[]; activeId: string | null; onPick: (id: string | null) => void;
  usedIds: Set<string>;
  /** crtanje ograde za terasu: podrazumevano se nude samo materijali za terase */
  terrace: boolean;
  /** izbor „prikaži i ostale materijale“ (dvorišne kod terasa, terasne kod dvorišnih ograda) */
  showAll: { checked: boolean; onChange: (v: boolean) => void };
}) {
  const [q, setQ] = useState('');
  const [scope, setScope] = useState<'used' | 'other'>(() => usedIds.size ? 'used' : 'other');
  const usedCount = materials.filter((m) => usedIds.has(m.id)).length;
  const groups = useMemo(() => {
    const by = new Map<MaterialGroupId, Material[]>();
    for (const m of materials) {
      if (usedIds.has(m.id) !== (scope === 'used')) continue;
      if (!matchesSearch(`${m.name} ${m.sku}`, q)) continue;
      const g = materialShape(m).group;
      by.set(g, [...(by.get(g) ?? []), m]);
    }
    return MATERIAL_GROUPS.filter((g) => by.has(g.id)).map((g) => ({ ...g, items: by.get(g.id)!.sort(compareMaterials) }));
  }, [materials, usedIds, scope, q]);
  return (
    <div className="flex flex-col h-full min-h-0" data-testid="designer-palette">
      <div className="p-3 border-b border-line">
        <button className={`btn btn-sm w-full mb-2 ${activeId === null ? 'btn-dark' : ''}`} data-testid="designer-tool-select" onClick={() => onPick(null)}><MousePointer2 size={15} />Izbor i pomeranje</button>
        <div className="relative"><Search size={15} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted" /><input className="input !pl-8 !py-1.5" placeholder="Pretraga materijala" aria-label="Pretraga materijala" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <div className="flex flex-wrap gap-1 mt-2" role="group" aria-label="Materijali crteža">
          <button className={`btn btn-sm ${scope === 'used' ? 'btn-primary' : ''}`} aria-pressed={scope === 'used'} data-testid="designer-materials-used" onClick={() => setScope('used')}>U modelu ({usedCount})</button>
          <button className={`btn btn-sm ${scope === 'other' ? 'btn-primary' : ''}`} aria-pressed={scope === 'other'} data-testid="designer-materials-other" onClick={() => setScope('other')}>Ostali ({materials.length - usedCount})</button>
        </div>
        {scope === 'other' && FEATURES.terraceFences && <Switch className="mt-2" label={terrace ? 'Prikaži i ostale materijale' : 'Prikaži i materijale za terase'}
          testId="designer-show-all-materials" checked={showAll.checked} onChange={showAll.onChange} />}
      </div>
      <div className="flex-1 min-h-0 overflow-auto scroll-thin p-2">
        {materials.length === 0 && (
          <p className="text-sm text-muted p-2" data-testid="designer-no-materials">Cenovnik je prazan. Uvezite materijale na strani <Link className="text-primary font-semibold" to="/materijali">Materijali i cene</Link>, pa će se ovde pojaviti razvrstani po grupama.</p>
        )}
        {materials.length > 0 && groups.length === 0 && <p className="text-sm text-muted p-2">{q.trim() ? 'Nema materijala koji odgovaraju pretrazi.' : scope === 'used' ? 'U modelu još nema materijala. Otvorite „Ostali“ da dodate materijal.' : 'Nema ostalih materijala za izabranu namenu.'}</p>}
        {groups.map((g) => (
          <details key={g.id} open={q.trim() !== '' || g.items.some((m) => m.id === activeId) || undefined} className="mb-1" data-testid={`designer-group-${g.id}`}>
            <summary className="cursor-pointer select-none px-2 py-1.5 rounded-lg hover:bg-slate-50 text-[13px] font-semibold flex items-center justify-between"><span>{g.label}</span><span className="text-muted font-normal">{g.items.length}</span></summary>
            <div className="pl-1 pt-1">
              {g.items.map((m) => {
                const shape = materialShape(m);
                const on = m.id === activeId;
                return (
                  <button key={m.id} data-testid="designer-material" data-sku={m.sku} aria-pressed={on} title={m.name} onClick={() => onPick(on ? null : m.id)}
                    className={`w-full flex items-center gap-2 text-left px-2 py-1.5 rounded-lg border ${on ? 'border-primary bg-primary-50' : 'border-transparent hover:bg-slate-50'}`}>
                    <span className="shrink-0 w-9 h-9 grid place-items-center bg-white border border-line rounded-md"><ShapeIcon shape={shape} size={30} /></span>
                    <span className="min-w-0">
                      <span className="block text-[12.5px] font-medium leading-tight line-clamp-2">{m.name}</span>
                      {shape.type === 'linear' && <span className="block text-[11px] text-muted">{`${sectionFace(shape.section, 0).face} × ${sectionFace(shape.section, 0).depth} mm`}</span>}
                    </span>
                  </button>
                );
              })}
            </div>
          </details>
        ))}
      </div>
    </div>
  );
}

/**
 * Crtanje modela. Sa `terrace` (adresa /modeli-terasa/crtanje) je to crtanje ograda za terase: nov crtež je „Ograda za terasu“,
 * paleta nudi samo materijale za terase, a povratak vodi na Modele ograda za terase.
 */
export default function ModelDesignerPage({ terrace = false }: { terrace?: boolean }) {
  const { id } = useParams();
  const navigate = useNavigate();
  // nov crtež odmah dobija svoju adresu, da se posle osvežavanja strane nastavi isti model
  useEffect(() => { if (!id) navigate(`${terrace ? '/modeli-terasa/crtanje' : '/modeli/crtanje'}/${uid('cm')}`, { replace: true }); }, [id, navigate, terrace]);
  return id ? <Designer key={id} id={id} terrace={terrace} /> : null;
}

/** ID-evi crteža koji su trenutno otvoreni */
const OPEN_DESIGNERS = new Set<string>();

function Designer({ id, terrace }: { id: string; terrace: boolean }) {
  const allMaterials = useAppStore((s) => s.materials);
  const settings = useAppStore((s) => s.settings);
  const location = useLocation();
  const locState = location.state as { dorada?: boolean; readOnly?: boolean; kind?: CustomModel['kind'] } | null;
  /** osnovna kapija: crtež se samo gleda; za izmene se kapija sačuva kao nov tip kapije */
  const readOnly = Boolean(locState?.readOnly);
  const readOnlyRef = useRef(readOnly);
  readOnlyRef.current = readOnly;
  const [model, setModel] = useState<CustomModel>(() => freshArch(useAppStore.getState().settings.customModels?.find((m) => m.id === id))
    ?? (terrace || locState?.kind === 'terrace' ? newTerraceModel(id)
      : locState?.kind === 'gate' ? { ...newCustomModel(id), kind: 'gate', draft: true, name: 'Nova kapija', widthMm: 1000, heightMm: 1500, gate: defaultGateConfig() } : newCustomModel(id)));
  /** model kakav je bio kad je otvoren: „Sačuvaj kao nov model“ ga vraća na to stanje, a izmene idu u nov model */
  const openedRef = useRef<CustomModel | null>(freshArch(useAppStore.getState().settings.customModels?.find((m) => m.id === id)) ?? null);
  const navigateTo = useNavigate();
  const saveAsNew = () => {
    const cur = modelRef.current;
    const newId = uid('cm');
    const { replaces: _r, gateDefault: _gd, draft: _dr, ...rest } = cur;
    const copy: CustomModel = { ...rest, id: newId, name: `${cur.name.replace(/ — dorada$/, '')} — nov`, updatedAt: new Date().toISOString() };
    const st = useAppStore.getState();
    const list = (st.settings.customModels ?? []).map((m) => (m.id === cur.id && openedRef.current ? openedRef.current : m));
    const auto = autoGateSpec(copy, materialsRef.current);
    st.updateSettings({ customModels: [...list, copy], ...(auto?.length ? { modelSpecs: { ...st.settings.modelSpecs, [extraSpecKey(newId)]: auto } } : {}) });
    navigateTo(`${cur.kind === 'terrace' ? '/modeli-terasa/crtanje' : '/modeli/crtanje'}/${newId}`, { replace: true });
  };
  /** ograda za terasu: paleta nudi samo materijale za terase (dvorišne ograde i kapije ih ne nude) */
  const isTerrace = model.kind === 'terrace';
  const [showAllMaterials, setShowAllMaterials] = useState(false);
  const [materialsOpen, setMaterialsOpen] = useState(() => window.innerWidth >= 1400);
  const [propertiesOpen, setPropertiesOpen] = useState(true);
  const [propertyTab, setPropertyTab] = useState<'part' | 'construction' | 'material'>('part');
  /** „Mere ograde“ (ograda za terasu): mere okova */
  const [measuresOpen, setMeasuresOpen] = useState(false);
  const paletteUsedIds = useMemo(() => {
    const ids = modelMaterialIds(model, allMaterials);
    for (const part of settings.modelSpecs?.[extraSpecKey(model.id)] ?? []) if (part.enabled && part.materialId) ids.add(part.materialId);
    return ids;
  }, [model, allMaterials, settings.modelSpecs]);
  const paletteMaterials = useMemo(() => {
    const shown = visibleMaterials(allMaterials, [...paletteUsedIds]);
    return showAllMaterials ? shown : shown.filter((m) => paletteUsedIds.has(m.id) || isTerraceMaterial(m) === isTerrace);
  }, [allMaterials, isTerrace, showAllMaterials, paletteUsedIds]);
  const materials = allMaterials;
  // vrsta crteža ide u stanje adrese (ista adresa, bez ponovnog učitavanja): meni označava „Modeli kapija“ dok se crta kapija
  const navigateKind = useNavigate();
  useEffect(() => {
    if (locState?.kind !== model.kind) navigateKind(location.pathname, { replace: true, state: { ...(locState ?? {}), kind: model.kind } });
  }, [model.kind, locState, location.pathname, navigateKind]);
  /** „Mere kapije“ otvorene iz crtanja: privremen projekat sa kapijom ovog modela */
  const [draft, setDraft] = useState<{ projectId: string; itemId: string } | null>(null);
  const draftRef = useRef<{ projectId: string; itemId: string } | null>(null);
  /** pitanje „od kog elementa je ram“ pre dodavanja rama oko platna */
  const [frameAsk, setFrameAsk] = useState(false);
  /** dvokrilna kapija: u koja krila ide ojačanje (levo, desno ili oba) */
  const [dividerAsk, setDividerAsk] = useState<{ left: boolean; right: boolean } | null>(null);
  const [slopeAsk, setSlopeAsk] = useState(false);
  /** strane rama koje se prave (45° samo na uglovima gde se dve strane sastaju) */
  const [frameSides, setFrameSides] = useState(ALL_FRAME_SIDES);
  /** dodavanje šarki: strana i broj, pa izbor šarke */
  const [hingeAsk, setHingeAsk] = useState<{ side: 'left' | 'right'; count: number } | null>(null);
  /** pomeraj crteža (za pogled) i zahtev za uklapanje pogleda posle dodavanja/brisanja rama, poništavanja i slično */
  const [viewShift, setViewShift] = useState({ dx: 0, dy: 0, n: 0 });
  const [fitTick, setFitTick] = useState(0);
  /** prikaz kota (ukupna širina i visina crteža); može da se isključi */
  const [showDims, setShowDims] = useState(true);
  const [hist, setHist] = useState<{ past: CustomModel[]; future: CustomModel[] }>({ past: [], future: [] });
  const [activeId, setActiveId] = useState<string | null>(null);
  /** izabrani delovi (Ctrl + klik ili okvir za više); jedan izabran deo ima pun panel, više delova zajednički */
  const [selectedIdsRaw, setSelectedIds] = useState<string[]>([]);
  useEffect(() => { if (selectedIdsRaw.length) { setPropertiesOpen(true); setPropertyTab('part'); } }, [selectedIdsRaw]);
  const setSelectedId = useCallback((id: string | null) => setSelectedIds(id ? [id] : []), []);
  const [view, setView] = useState<ViewMode>('2d');
  const [ortho, setOrtho] = useState(false);
  /** privlačenje ivica i krajeva uz susedne delove (Alt pri crtanju privremeno isključuje) */
  const [snapObjects, setSnapObjects] = useState(true);
  /** slobodno crtanje: dozvoljeno je sve (preklapanja, nagnute cevi, nejednaki razmaci); pri povratku se nabraja šta nije u redu */
  const [free, setFree] = useState(false);
  /** novi deo koji pokriva postojeće: odbija se (pored), ili se stavlja iza / ispred njih po dubini */
  const [layer, setLayer] = useState<'off' | 'behind' | 'front'>('off');
  const layerRef = useRef<'off' | 'behind' | 'front'>('off');
  layerRef.current = layer;
  const freeRef = useRef(false);
  freeRef.current = free;
  const [checkOpen, setCheckOpen] = useState(false);
  const [probeOpen, setProbeOpen] = useState(false);
  const [grid, setGrid] = useState(5);
  const [rep, setRep] = useState({ count: 5, step: 100 });
  /** obaveštenje: zašto operacija nije izvršena (crveno) ili uputstvo posle uspešne operacije ('info', narandžasto) */
  const [noticeState, setNoticeState] = useState<{ text: string; tone: 'error' | 'info' } | null>(null);
  const notice = noticeState?.text ?? null;
  const setNotice = useCallback((text: string | null, tone: 'error' | 'info' = 'error') => setNoticeState(text === null ? null : { text, tone }), []);
  const [sketchBusy, setSketchBusy] = useState(false);
  const [chartOpen, setChartOpen] = useState(false);
  /** u izboru za zamenu materijala prikazuju se i materijali koji podrazumevano nisu ponuđeni */
  const [showAllSwap, setShowAllSwap] = useState(false);
  /** potvrda za „sačuvaj na istom tipu“ / „vrati original“ kod dorade modela iz kataloga */
  const fromDorada = Boolean((useLocation().state as { dorada?: boolean } | null)?.dorada);
  const [typeAction, setTypeAction] = useState<'replace' | 'restore' | null>(null);
  /** izabrana zamena materijala koja čeka potvrdu (kad se menja i još neki deo) */
  const [pendingSwap, setPendingSwap] = useState<{ ids: string[]; materialId: string } | null>(null);
  const modelRef = useRef(model);
  modelRef.current = model;
  const materialsRef = useRef(materials);
  materialsRef.current = materials;

  const record = useCallback(() => setHist((h) => ({ past: [...h.past.slice(-99), modelRef.current], future: [] })), []);
  /**
   * Prevlačenje delova: dok se drži taster ništa se ne proverava i ne piše; tek kad se deo spusti proverava se preklapanje. Ako je deo
   * spušten gde ne sme, vraća se na mesto odakle je krenuo i piše se obaveštenje.
   */
  const dragFrom = useRef<CustomModel | null>(null);
  const startMove = useCallback(() => { dragFrom.current = modelRef.current; record(); }, [record]);
  const finishMove = () => {
    const from = dragFrom.current;
    dragFrom.current = null;
    change((m) => ({ ...m }), false, true, false);
    const bad = from && !freeRef.current ? checkNewOverlap(from, modelRef.current, materialsRef.current) : null;
    if (!from || !bad) return;
    modelRef.current = from;
    setModel(from);
    setHist((h) => ({ past: h.past.slice(0, -1), future: h.future }));
    setNotice(bad);
  };
  /**
   * Izmena crteža. Vraća false (i piše obaveštenje) kad bi izmena napravila preklapanje delova; tada se ništa ne menja.
   * Uklopljene prečke se posle izmene vraćaju unutar svojih U profila.
   */
  const change = useCallback((fn: (m: CustomModel) => CustomModel, keep = true, norm = true, check = true): boolean => {
    const cur = modelRef.current;
    const raw = fn(cur);
    if (raw === cur) return true;
    if (readOnlyRef.current) { setNotice('Osnovna kapija se ne menja. Kliknite „Sačuvaj kao nov tip kapije“, pa menjajte svoj tip.'); return false; }
    const st = settle(raw, materialsRef.current, norm, freeRef.current);
    const next = st.model;
    const cutError = profileCutsError(next, materialsRef.current);
    if (cutError) { setNotice(cutError); return false; }
    // crtež se pomerio ka početku koordinata: pogled ide za njim, pa deo ostaje na istom mestu na ekranu
    if (st.dx !== 0 || st.dy !== 0) setViewShift((v) => ({ dx: st.dx, dy: st.dy, n: v.n + 1 }));
    const bad = freeRef.current || !check ? null : checkNewOverlap(cur, next, materialsRef.current);
    if (bad) { setNotice(bad); return false; }
    if (keep) setHist((h) => ({ past: [...h.past.slice(-99), cur], future: [] }));
    const upd = { ...next, updatedAt: new Date().toISOString() };
    modelRef.current = upd;
    setModel(upd);
    setNotice(null);
    return true;
  }, []);
  const undo = useCallback(() => setHist((h) => { if (!h.past.length) return h; setModel(h.past[h.past.length - 1]); setFitTick((t) => t + 1); return { past: h.past.slice(0, -1), future: [modelRef.current, ...h.future] }; }), []);
  const redo = useCallback(() => setHist((h) => { if (!h.future.length) return h; setModel(h.future[0]); setFitTick((t) => t + 1); return { past: [...h.past, modelRef.current], future: h.future.slice(1) }; }), []);

  // kapija koja nije sačuvana dugmetom „Sačuvaj tip kapije“ se briše kad se crtanje zatvori (odmah posle otvaranja se ne računa: razvojni režim ponovo montira stranicu)
  useEffect(() => {
    OPEN_DESIGNERS.add(id);
    return () => {
      OPEN_DESIGNERS.delete(id);
      setTimeout(() => {
        if (OPEN_DESIGNERS.has(id)) return;
        const st = useAppStore.getState();
        if ((st.settings.customModels ?? []).find((x) => x.id === id)?.draft) st.removeCustomModel(id);
      }, 150);
    };
  }, [id]);
  // čuvanje: model se upisuje u podešavanja čim ima bar jedan deo (ili je već sačuvan), pa se izmene ne gube
  useEffect(() => {
    const st = useAppStore.getState();
    const list = st.settings.customModels ?? [];
    const saved = list.find((m) => m.id === model.id);
    if (saved === model || (!saved && model.parts.length === 0)) return;
    st.updateSettings({ customModels: saved ? list.map((m) => (m.id === model.id ? model : m)) : [...list, model] });
  }, [model]);

  // promena materijala (npr. debljine zida U profila) menja kanal: uklopljene prečke se vraćaju u nove granice, a delovi u okvir
  useEffect(() => {
    // i pri otvaranju: model sačuvan pre pravila o okviru se odmah vraća u okvir
    const next = settle(modelRef.current, materials, false).model;
    if (next !== modelRef.current) { modelRef.current = next; setModel(next); }
  }, [materials]);

  const parts = useMemo(() => resolveParts(model, materials), [model, materials]);
  const active = activeId ? materials.find((m) => m.id === activeId) ?? null : null;
  // izbor posle poništavanja ili brisanja zadržava samo delove koji postoje
  const selectedIds = useMemo(() => selectedIdsRaw.filter((x) => model.parts.some((p) => p.id === x)), [selectedIdsRaw, model.parts]);
  const selectedId = selectedIds.length === 1 ? selectedIds[0] : null;
  const sel = parts.find((r) => r.part.id === selectedId) ?? null;
  const multi = selectedIds.length > 1 ? parts.filter((r) => selectedIds.includes(r.part.id)) : [];
  const supports = useMemo(() => picketSupports(model, materials), [model, materials]);
  const bom = useMemo(() => customBom(model, materials), [model, materials]);
  /** provera crteža (posle slobodnog crtanja ili na dugme); menja se uživo dok se problemi ispravljaju */
  const deferredModel = useDeferredValue(model);
  const allProblems = useMemo(() => (free || view === 'mere' ? null : [...checkDrawing(deferredModel, materials), ...(model.kind === 'terrace' ? [] : checkSizes(deferredModel, materials))]), [free, view, deferredModel, materials, model.kind]);
  const acceptedSet = useMemo(() => new Set(model.acceptedWarnings ?? []), [model.acceptedWarnings]);
  const activeProblems = allProblems ? allProblems.filter((p) => !acceptedSet.has(p.key)) : null;
  const acceptedProblems = allProblems ? allProblems.filter((p) => acceptedSet.has(p.key)) : [];
  /** radnik prihvata upozorenje (ili ga vraća): pamti se uz model, a geometrija se ne menja */
  const setAccepted = (key: string, on: boolean) => change((m) => {
    const cur = new Set(m.acceptedWarnings ?? []);
    if (on) cur.add(key); else cur.delete(key);
    return { ...m, acceptedWarnings: cur.size ? [...cur] : undefined };
  }, false);
  // klizna kapija: klizni okov (točkići, šina, valjci, graničnici …) se crta preko crteža krila i podešava u panelu desno
  const [hwSel, setHwSel] = useState<string | null>(null);
  useEffect(() => { if (hwSel) { setPropertyTab('part'); setPropertiesOpen(true); } }, [hwSel]);
  const slSpec = model.kind === 'gate' && model.gate?.gateType === 'sliding' ? model.gate.sliding : undefined;
  // radijus klizna kapija: crtež modela je jedno platno, a kapija ima više istih platana (širina kapije je ukupna širina, gate.clearWidthMm);
  // ostala platna se prikazuju kao kopije crteža na svojim mestima
  const radSpec = slSpec?.radius && slSpec.support === 'ground_rail' ? slSpec.radius : null;
  const gW = radSpec ? gateClearWidth(model) : model.widthMm;
  // kopije samo kad je crtež zaista jedno platno (stariji crtež preko cele širine se prikazuje kakav je)
  const panelCopies = useMemo(() => (radSpec && Math.abs(panelWidthOf(radSpec, gW) - model.widthMm) < 1 ? panelStarts(radSpec, gW).slice(1) : []), [radSpec, gW, model.widthMm]);
  const slGate = useMemo(() => (slSpec ? { ...createGate('sliding', { sliding: { ...slSpec, drawnLeaf: true }, heightMm: model.heightMm + slSpec.frameBottomY, opening: model.gate?.opening ?? 'right', color: model.color }), id: model.id } : null), [slSpec, model.heightMm, model.gate?.opening, model.color, model.id]);
  const slPlaced = useMemo(() => (slGate ? placeSliding(slGate, { clearStart: 0, clearEnd: gW, clearWidth: gW }) : null), [slGate, gW]);
  const slBounds = useMemo(() => (slPlaced && slSpec ? { x0: slPlaced.minX, y0: -slSpec.frameBottomY - 320, x1: slPlaced.maxX, y1: model.heightMm + 160 } : null), [slPlaced, slSpec, model.heightMm]);
  // stubovi uz kapiju (obavezni): kapija se uvek crta između dva stuba. Mere (debljina, visina) su iz „Mere kapije“ ili se zadaju ovde;
  // bez zadatih mera: širina 120 mm, visina = vrh kapije od poda + 50 mm (kao u projektu). Klizna kapija: stub zatvaranja je tamo gde su
  // prihvatnik i zasun, stub vođice tamo gde je vođica (krilo prelazi preko stubova), kao u projektu.
  // krilna kapija: zazori iz „Mere kapije“ — donji zazor podiže krilo od tla, bočni zazori odmiču stubove od krila (strana šarki / zatvaranja,
  // kod dvokrilne levi i desni), pa 2D i 3D prikaz pokazuju iste mere kao „Mere kapije“ i projekat
  const swingGaps = useMemo(() => {
    if (model.kind !== 'gate' || slSpec) return { bottom: 0, left: 0, right: 0 };
    const d = model.gate?.design?.dims ?? {};
    const v = (k: string) => { const x = d[k]?.v; return typeof x === 'number' && Number.isFinite(x) && x > 0 ? x : 0; };
    if (model.gate?.gateType === 'double') return { bottom: v('gB'), left: v('gL'), right: v('gR') };
    const hingeLeft = model.gate?.opening === 'left';
    return { bottom: v('gB'), left: hingeLeft ? v('gH') : v('gZ'), right: hingeLeft ? v('gZ') : v('gH') };
  }, [model.kind, model.gate?.design, model.gate?.gateType, model.gate?.opening, slSpec]);
  const gateFloor = slSpec ? slSpec.frameBottomY : swingGaps.bottom;
  // dvokrilna kapija nacrtana kao dva odvojena krila u jednom crtežu: levo i desno krilo, svako sa svojim ramom, ispunom i okovom
  const pair: PairLayout | null = model.kind === 'gate' && model.gate?.gateType === 'double' ? model.gate.leaves ?? null : null;
  const activeSide: 'left' | 'right' = model.gate?.opening === 'right' ? 'right' : 'left';
  // Doradi dvokrile kapije: okov kog nema u cenovniku nije mogao da se postavi; poruka se prikazuje jednom
  useEffect(() => {
    try {
      const k = `dorada.missing.${model.id}`; const v = sessionStorage.getItem(k);
      if (v) { sessionStorage.removeItem(k); setNotice(`U cenovniku nema okova: ${v}. Dodajte ih u Materijale (npr. naziv sa rečima „prihvatnik brave“, „podni zasun“, „podni prihvat“), pa ih postavite na crtež.`); }
    } catch { /* bez sessionStorage-a */ }
  }, [model.id]);


  const posts = useMemo(() => {
    if (model.kind !== 'gate') return null;
    const total = model.heightMm + gateFloor;
    const dim = [0, 1].map((k) => ({ w: model.gate?.posts?.[k]?.widthMm ?? 120, h: model.gate?.posts?.[k]?.heightMm ?? total + GATE_POST_EXTRA_MM }));
    let center = [-swingGaps.left - dim[0].w / 2, model.widthMm + swingGaps.right + dim[1].w / 2];
    if (slSpec && slPlaced) {
      const left = model.gate?.opening === 'left';
      const closeIdx = left ? 1 : 0;
      const closeX = slPlaced.X(closingPostOffset(slSpec, dim[closeIdx].w));
      const guideX = slPlaced.X(slPlaced.res.at('guidePost'));
      center = closeIdx === 0 ? [closeX, guideX] : [guideX, closeX];
    }
    return dim.map((d, k) => ({ ...d, x: center[k] - d.w / 2 }));
  }, [model.kind, model.heightMm, model.widthMm, model.gate?.posts, model.gate?.opening, gateFloor, slSpec, slPlaced, swingGaps]);
  /** dvokrilna kapija: nazivi krila (aktivno, pasivno) sa širinama i natpisi uz svaki deo okova, da se vidi šta je šta */
  const hwLabels = pair ?? (model.kind === 'gate' && model.gate?.hwDrawn ? { leftMm: model.widthMm, rightMm: 0, gapMm: 0 } : null);
  const pairArt = hwLabels ? (px: number) => {
    const rightX0 = hwLabels.leftMm + hwLabels.gapMm;
    const fs = 13 * px;
    const mid = pairWidth(hwLabels) / 2;
    const halo = { stroke: '#ffffff', strokeWidth: 3.5 * px, paintOrder: 'stroke' as const };
    const NAME: Record<string, string> = { hinge: 'šarka', lock: 'brava, cilindar i kvaka', strike: 'prihvatnik brave', bolt: 'vertikalni podni zasun', catch: 'podni prihvat zasuna' };
    const rise: Record<string, number> = { hinge: 45, lock: 250, strike: 60, bolt: 520, catch: 30 };
    const leaves = pair ? [{ x0: 0, w: pair.leftMm, side: 'left' as const }, { x0: rightX0, w: pair.rightMm, side: 'right' as const }] : [];
    return (
      <g data-testid="designer-pair-labels" pointerEvents="none" fontFamily="system-ui, sans-serif" fontSize={fs} fontWeight={700}>
        {leaves.map((lf) => (
          <text key={lf.side} x={lf.x0 + lf.w / 2} y={-(model.heightMm + 80 + 6 * px)} textAnchor="middle" fill={lf.side === activeSide ? '#b42318' : '#334155'} {...halo}>
            {lf.side === activeSide ? 'AKTIVNO KRILO' : 'PASIVNO KRILO'} · {lf.w} mm
          </text>
        ))}
        {model.parts.map((p) => {
          const r = pairRoleOf(materials.find((m) => m.id === p.materialId));
          if (!r) return null;
          const hingeInner = r === 'hinge';
          const toRight = pair ? (hingeInner ? p.x < mid : p.x >= mid) : p.x < mid;
          const x = p.x + (toRight ? 60 : -60);
          const lbl = r === 'bolt' ? `${NAME[r]}` : NAME[r];
          const y = -(p.y + rise[r]);
          return <text key={p.id} x={x} y={y} textAnchor={toRight ? 'start' : 'end'} fill="#0f172a" {...halo}>{lbl}</text>;
        })}
      </g>
    );
  } : null;
  const postsArt = posts ? (
    <g data-testid="designer-gate-posts" pointerEvents="none">
      {posts.map((q, i) => (
        <rect key={i} data-testid={`designer-post-${i ? 'right' : 'left'}`} x={q.x} y={gateFloor - q.h} width={q.w} height={q.h} fill={colorHex(model.color)} stroke="#1f2937" strokeWidth={1} vectorEffect="non-scaling-stroke" />
      ))}
    </g>
  ) : null;
  const postBounds = posts ? { x0: Math.min(...posts.map((q) => q.x)) - 100, y0: gateFloor - Math.max(posts[0].h, posts[1].h) - 100, x1: Math.max(...posts.map((q) => q.x + q.w), model.widthMm) + 100, y1: gateFloor + 100 } : null;
  const dBounds = slBounds && postBounds ? { x0: Math.min(slBounds.x0, postBounds.x0), y0: Math.min(slBounds.y0, postBounds.y0), x1: Math.max(slBounds.x1, postBounds.x1), y1: Math.max(slBounds.y1, postBounds.y1) } : slBounds ?? postBounds;
  /** debljina i visina stuba (levi / desni, gledano sa ulice): upisuje se uz model i prenosi na stubove u projektu */
  const setPost = (k: 0 | 1, patch: { widthMm?: number; heightMm?: number }) => change((m) => {
    const cur: [import('../../domain/gates/gateModels').GatePostDims, import('../../domain/gates/gateModels').GatePostDims] = [{ ...(m.gate?.posts?.[0] ?? {}) }, { ...(m.gate?.posts?.[1] ?? {}) }];
    cur[k] = { ...cur[k], ...patch };
    return m.gate ? { ...m, gate: { ...m.gate, posts: cur } } : m;
  });
  /** lučna kapija: krilo sastavlja aplikacija iz podešavanja luka (ram, savijena cev, uspravne, Γ vođica) za zadate mere */
  const archSync = (m: CustomModel, w = m.widthMm, h = m.heightMm): CustomModel => (m.arch ? { ...m, widthMm: w, heightMm: h, parts: archLeaf(m.arch, w, h, materialsRef.current).parts } : m);
  const patchSliding = (p: Partial<SlidingSpec>) => change((m) => {
    if (!m.gate?.sliding) return m;
    const next = { ...m, gate: { ...m.gate, sliding: { ...m.gate.sliding, ...p } } };
    if (p.arch) return archSync({ ...next, arch: p.arch });
    // radijus kapija: promena broja platana ili razmaka menja širinu platna, pa i crtež (jedno platno)
    const r = next.gate.sliding.radius;
    if (!r || next.gate.sliding.support !== 'ground_rail') return next;
    const total = gateClearWidth(m);
    const pw = Math.round(panelWidthOf(r, total) * 10) / 10;
    if (Math.abs(pw - m.widthMm) < 0.5) return { ...next, gate: { ...next.gate, clearWidthMm: total } };
    const resized = resizeWithFrame(next, pw, m.heightMm, materialsRef.current);
    if ('error' in resized) { setNotice(resized.error); return m; }
    return { ...resized, gate: { ...next.gate, clearWidthMm: total } };
  });
  /** radijus kapija: ukupna širina kapije; crtež (jedno platno) dobija širinu platna */
  const resizeRadius = (total: number, h: number): boolean => {
    const cur = modelRef.current; const r = cur.gate?.sliding?.radius;
    if (!r || !cur.gate) return false;
    const pw = Math.round(panelWidthOf(r, total) * 10) / 10;
    const next = resizeWithFrame(cur, pw, h, materialsRef.current);
    if ('error' in next) { setNotice(next.error); return false; }
    return change(() => ({ ...next, gate: { ...cur.gate!, ...next.gate, clearWidthMm: total } }));
  };
  const hwSelValid = hwSel && slSpec && partDef(hwSel) ? hwSel : null;
  const total = bom.reduce((s, l) => s + l.total, 0);

  const exportSketch = async (kind: 'pdf' | 'svg') => {
    setSketchBusy(true);
    try { if (kind === 'pdf') await downloadSketchPdf(modelRef.current, materials, settings); else await downloadSketchSvg(modelRef.current, materials); setNotice(null); }
    catch (e) { setNotice(`Skica nije napravljena: ${(e as Error).message}`); } finally { setSketchBusy(false); }
  };
  const report = sel && sel.part.guides ? guideReport(model, sel.part, materials) : null;
  const fmtDeg = (n: number) => String(Math.round(n * 100) / 100).replace('.', ',');
  /** prečka se uklapa u bočne U profile (ručno dugmetom ili samo od sebe kad se nacrta između njih) */
  const attach = (base: CustomModel, pid: string, quiet: boolean): CustomModel | null => {
    const r = attachToGuides(base, pid, materials);
    if ('error' in r) { if (!quiet) setNotice(r.error); return null; }
    // samo uklapanje pri crtanju (quiet) ne okreće ručno okrenut bočni U profil: prečka ostaje slobodna; dugme „Uklopi“ ga okreće
    if (quiet && r.model.parts.some((q) => { const o = base.parts.find((x) => x.id === q.id); return !!o && !!o.rotLocked && ((o.rot % 360) + 360) % 360 !== ((q.rot % 360) + 360) % 360; })) return null;
    return r.model;
  };
  const patchPart = (pid: string, patch: Partial<CustomPart>, keep = true) => change((m) => ({ ...m, parts: m.parts.map((p) => (p.id === pid ? { ...p, ...patch, ...('rot' in patch ? { rotLocked: true } : {}) } : p)) }), keep);
  const applyLayer = (mode: 'behind' | 'front', ids = selectedIds) => {
    const cur = modelRef.current;
    const moving = new Set(ids);
    // Ručno dodati čepovi tarabica prate svoje letvice i pri promeni dubine.
    for (const p of cur.parts) if (moving.has(p.id) && Math.abs(Math.cos(p.angleDeg * Math.PI / 180)) < 0.02) {
      const mat = materialsRef.current.find((m) => m.id === p.materialId);
      if (mat && materialShape(mat).type === 'linear') capsOver(cur, p, materialsRef.current).forEach((c) => moving.add(c.id));
    }
    const next = layerParts(cur, [...moving], mode, materialsRef.current);
    if (next === cur) { setNotice('Izabrani delovi su već na tom sloju ili ne pokrivaju druge profile.'); return; }
    change(() => next);
  };
  /** zamena materijala izabranog dela; delovi koji moraju zajedno (suprotni U profil, ostale prečke grupe) menjaju se uz potvrdu */
  const swapMaterial = (ids: string[], materialId: string) => {
    let m = modelRef.current;
    for (const id of ids) {
      const p = m.parts.find((x) => x.id === id);
      if (!p || p.materialId === materialId) continue; // već zamenjen zajedno sa nekim drugim delom (par U profila, grupa prečki)
      const r = replaceMaterial(m, id, materialId, materialsRef.current);
      if ('error' in r) { setNotice(r.error); return; }
      m = r.model;
    }
    change(() => m);
  };
  /** svi delovi koji bi se zamenili (izabrani i oni koji moraju sa njima); potvrda se traži kad ih je više od izabranih */
  const swapTargets = (ids: string[]): string[] => [...new Set(ids.flatMap((id) => replaceTargets(modelRef.current, id)))];
  const askSwap = (ids: string[], materialId: string) => {
    if (!materialId) return;
    const all = swapTargets(ids);
    if (all.length > 1 && (ids.length === 1 || all.length > ids.length)) setPendingSwap({ ids, materialId }); else swapMaterial(ids, materialId);
  };
  // okov koji aplikacija sama postavlja se briše uklanjanjem izbora te vrste na delu koji ga nosi (inače bi se vratio); okov nestaje i sa obrisanim delom
  const removeSel = useCallback(() => { if (!selectedIds.length) return; const del = new Set(selectedIds); change((m) => removeParts(m, del)); setSelectedIds([]); }, [selectedIds, change]);
  /** kopirani delovi (Ctrl + C) i delovi koji su nalepljeni (Ctrl + V) pa prate pokazivač dok se ne postave klikom */
  const clip = useRef<CustomPart[]>([]);
  const [placing, setPlacing] = useState<CustomPart[] | null>(null);
  const placingParts = useMemo(() => (placing?.length ? resolveParts({ ...model, parts: placing }, materials) : null), [placing, model, materials]);
  const copySel = useCallback(() => {
    if (!selectedIds.length) return;
    const ids = new Set(selectedIds);
    clip.current = modelRef.current.parts.filter((p) => ids.has(p.id)).map((p) => JSON.parse(JSON.stringify(p)) as CustomPart);
  }, [selectedIds]);
  const pasteClip = useCallback(() => {
    if (!clip.current.length) return;
    setActiveId(null);
    setPlacing(clip.current.map((p) => ({ ...p })));
  }, []);
  /** nalepljeni delovi dobijaju nove ID-ove i postavljaju se pomereni za (dx, dy); prečke vezane za bočne profile koji nisu kopirani se odvezuju */
  const placeClip = (dx: number, dy: number) => {
    if (!placing?.length) return;
    const ids = new Map(placing.map((p) => [p.id, uid('part')]));
    const copies = placing.map((p): CustomPart => {
      const g = p.guides && ids.has(p.guides[0]) && ids.has(p.guides[1]) ? ([ids.get(p.guides[0])!, ids.get(p.guides[1])!] as [string, string]) : undefined;
      const moved = { ...p, id: ids.get(p.id)!, x: p.x + dx, y: p.y + dy, guides: g };
      const rested = freeRef.current ? moved : restOnSurface(modelRef.current, moved, materialsRef.current);
      return layerRef.current === 'off' ? rested : layerPart(modelRef.current, rested, layerRef.current, materialsRef.current);
    });
    if (change((m) => ({ ...m, parts: [...m.parts, ...copies] }))) { setSelectedIds(copies.map((c) => c.id)); setPlacing(null); }
  };
  const duplicateSel = useCallback(() => {
    const p = modelRef.current.parts.find((x) => x.id === selectedId);
    if (!p || p.hw) return; // okov koji aplikacija sama postavlja se ne duplira (uključuje se kvačicom)
    const { hwPick: _pick, ...plain } = p;
    const copy = { ...plain, id: uid('part'), x: p.x + 50, y: p.y + 50 };
    if (change((m) => ({ ...m, parts: [...m.parts, copy] }))) setSelectedId(copy.id);
  }, [selectedId, change]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as Element).closest('input,select,textarea')) return;
      if (e.key === 'Escape') { setActiveId(null); setPlacing(null); return; }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') { e.preventDefault(); copySel(); return; }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v') { e.preventDefault(); pasteClip(); return; }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); return; }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') { e.preventDefault(); duplicateSel(); return; }
      if (!selectedIds.length) return;
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); removeSel(); return; }
      const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
      if (d) { e.preventDefault(); const ids = new Set(selectedIds); change((m) => ({ ...m, parts: m.parts.map((x) => (ids.has(x.id) ? { ...x, x: x.x + d[0] * grid, y: x.y + d[1] * grid } : x)) })); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedIds, grid, undo, redo, removeSel, duplicateSel, change, copySel, pasteClip]);

  /** Ram oko platna od izabranog profila (uglovi pod 45°); vidi domain/models/frame.ts */
  const addFrame = (materialId: string) => {
    setFrameAsk(false);
    const next = modelWithFrame(modelRef.current, materialsRef.current.find((x) => x.id === materialId), materialsRef.current, undefined, frameSides);
    if ('error' in next) { setNotice(next.error); return; }
    if (change(() => next)) { setSelectedIds(frameIds(next)); setFitTick((t) => t + 1); }
  };
  /** vodoravno ojačanje (kvadratna cev po dubini modela) na sredini prostora za prečke; izabrano je, pa se odmah vidi i pomera */
  const addDividerTube = (sides?: { left: boolean; right: boolean }) => {
    // dvokrilna kapija: ojačanje u izabranim krilima (levo, desno ili oba), na istoj visini
    const lay = modelRef.current.kind === 'gate' && modelRef.current.gate?.gateType === 'double' ? modelRef.current.gate.leaves : undefined;
    if (lay && !sides) { setDividerAsk({ left: true, right: true }); return; }
    setDividerAsk(null);
    const both = !sides || (sides.left && sides.right);
    const r = lay
      ? addDividerToLeaves(modelRef.current, materialsRef.current, lay, { ids: [uid('part'), uid('part')], sides })
      : (() => { const one = addDivider(modelRef.current, materialsRef.current, { id: uid('part') }); return 'error' in one ? one : { model: one.model, ids: [one.id] }; })();
    if ('error' in r) { setNotice(r.error); return; }
    // cev naleže na bočne strane (dodir), pa se provera preklapanja novog dela preskače
    if (change(() => r.model, true, true, false)) {
      setSelectedIds(r.ids);
      const where = !lay ? '' : both ? ' u oba krila' : sides!.left ? ' u levo krilo' : ' u desno krilo';
      setNotice(`Ojačanje je dodato${where}, na sredinu. Pomerite ga poljem „Y (od tla)“, a prečke iznad i ispod njega rasporedite u „Raspored prečki“ (izaberite bilo koju prečku).`, 'info');
    }
  };
  /** briše ram dodat dugmetom „Dodaj ram“; mere modela se vraćaju na mere platna */
  /** nova širina / visina celog crteža; sa ramom se razvlači platno unutar njega (ram zadržava debljinu) */
  /** krilo kapije se crta od izabranog modela ograde (kao „Doradi“ modela): zamenjuje trenutne delove, može da se poništi */
  const seedLeaf = (fenceId: string) => {
    const cur = modelRef.current;
    const key = leafKey(fenceId, useAppStore.getState().settings.customModels);
    const seed = leafSeed(key, useAppStore.getState().settings.customModels, materialsRef.current, uid('lp'), cur.widthMm, cur.heightMm);
    if ('error' in seed) { setNotice(seed.error); return; }
    // delovi ograde iz kataloga ne prolaze proveru preklapanja novog dela (uvedeni kao celina), pa se ona preskače
    change((m) => ({ ...m, parts: seed.parts, color: seed.color, liftMm: seed.liftMm, barClearance: seed.barClearance, leafModelId: key, gateDefault: m.leafModelId === key ? m.gateDefault : undefined }), true, true, false);
    // mere modela proizlaze iz crteža: ako je crtež izabrane ograde niži/uži od krila, vraća se na traženu veličinu krila
    const got = modelRef.current;
    if (Math.abs(got.heightMm - cur.heightMm) > 0.5 || Math.abs(got.widthMm - cur.widthMm) > 0.5) { const r = resizeWithFrame(modelRef.current, cur.widthMm, cur.heightMm, materialsRef.current); if (!('error' in r)) change(() => r); }
    // delovi modela ograde koji nemaju materijal u cenovniku ne mogu da se nacrtaju kako treba
    const missing = [...new Set(seed.parts.map((p) => p.materialId).filter((id) => !materialsRef.current.some((m) => m.id === id)))];
    if (missing.length) setNotice(`Krilo je nacrtano, ali ${missing.length} materijala iz modela ograde nema u cenovniku (${missing.slice(0, 3).join(', ')}${missing.length > 3 ? ' …' : ''}). Ti delovi nisu pravi profili: zamenite ih materijalima iz cenovnika.`);
  };
  /** nove mere krila (i visine) dvokrilne kapije: krila se razvlače posebno, a okov para se postavlja iznova na ivice */
  const setPair = (n: { leftMm: number; rightMm: number }, heightMm?: number): void => {
    const cur = modelRef.current; const lay = cur.gate?.leaves;
    if (!lay) return;
    const res = resizePair(cur, lay, { ...n, heightMm }, cur.gate?.opening === 'right' ? 'right' : 'left', materialsRef.current);
    if ('error' in res) { setNotice(res.error); return; }
    change(() => ({ ...res.model, gate: cur.gate ? { ...cur.gate, leaves: res.layout, clearWidthMm: pairWidth(res.layout), unequalLeaves: res.layout.leftMm !== res.layout.rightMm, leftLeafMm: res.layout.leftMm } : cur.gate }));
  };
  /** zamena aktivnog krila: brava i kvaka idu na novo aktivno, a prihvatnik brave, zasun i podni prihvat na novo pasivno krilo; širine krila ostaju */
  const setActiveSide = (side: 'left' | 'right'): void => {
    const cur = modelRef.current; const lay = cur.gate?.leaves;
    if (!lay || !cur.gate) return;
    const next = withPairHardware(cur, lay, side, pickFromModel(cur, materialsRef.current), materialsRef.current);
    change(() => ({ ...next, gate: { ...cur.gate!, opening: side, design: { ...cur.gate!.design, activeLeaf: side } } }));
  };
  const resizeTo = (w: number, h: number): boolean => {
    if (modelRef.current.arch) { const a = archSync(modelRef.current, w, h); return change(() => a); }
    const next = resizeWithFrame(modelRef.current, w, h, materialsRef.current);
    if ('error' in next) { setNotice(next.error); return false; }
    // pešačka / jednokrilna sa nacrtanim okovom: broj šarki zavisi od mera krila, pa se okov postavlja iznova
    const cur = modelRef.current;
    const out = cur.gate?.hwDrawn ? withSingleHardware(next, cur.gate.opening === 'left' ? 'left' : 'right', pickFromModel(cur, materialsRef.current), materialsRef.current) : next;
    return change(() => out);
  };
  /** šarke duž jedne ivice kapije; leže na ramu ili krilu */
  const addHinges = (materialId: string) => {
    const ask = hingeAsk;
    setHingeAsk(null);
    const mat = materialsRef.current.find((x) => x.id === materialId);
    if (!mat || !ask) return;
    const made = hingesAlongEdge(modelRef.current, mat, ask.side, ask.count, materialsRef.current);
    if (!made.length) { setNotice('Šarke se dodaju na nacrtanu kapiju: prvo nacrtajte platno ili ram.'); return; }
    if (change((m) => ({ ...m, parts: [...m.parts, ...made] }))) setSelectedIds(made.map((q) => q.id));
  };
  /** okretanje preseka rama: okreće se ceo ram (sva četiri dela), pa uglovi ostaju spojeni */
  const rotateFrame = (rot: number) => {
    const next = modelWithRotatedFrame(modelRef.current, rot, materialsRef.current);
    if ('error' in next) { setNotice(next.error); return; }
    if (change(() => next)) { setSelectedIds(frameIds(next)); setFitTick((t) => t + 1); }
  };
  /** briše vodoravna ojačanja (izabrana, inače sva); U profili se spajaju, a prečke popunjavaju mesto gde je bila cev */
  const removeDividerTubes = () => {
    const sel = new Set(selectedIds.filter((id) => modelRef.current.parts.find((p) => p.id === id)?.divider));
    const next = removeDividers(modelRef.current, materialsRef.current, sel.size ? sel : undefined);
    if (next !== modelRef.current && change(() => next, true, true, false)) setSelectedIds([]);
  };
  const removeFrame = () => { if (change((m) => modelWithoutFrame(m))) { setSelectedIds([]); setFitTick((t) => t + 1); } };

  const openGateMeasures = () => {
    const cur = modelRef.current;
    if (cur.parts.length === 0) { setNotice('Prvo nacrtajte bar jedan deo kapije; tek tada se otvaraju mere kapije.'); return; }
    const d = useAppStore.getState().createGateDraft(cur.id);
    if (!d) { setNotice('Model kapije još nije sačuvan. Pokušajte ponovo za trenutak.'); return; }
    draftRef.current = d;
    setDraft(d);
    setView('mere');
  };
  /** završava izmenu mera: podešavanja kapije se čuvaju uz model (nova verzija samo ako su se stvarno promenila) */
  const closeGateMeasures = () => {
    const dr = draftRef.current;
    if (!dr) return;
    draftRef.current = null;
    const cur = modelRef.current;
    const version = cur.gate?.version ?? 1;
    let cfg = useAppStore.getState().finishGateDraft(dr.projectId, version);
    setDraft(null);
    if (!cfg) return;
    const same = JSON.stringify({ ...cfg, version: 0 }) === JSON.stringify({ ...(cur.gate ?? {}), version: 0 });
    if (!same) cfg = { ...cfg, version: version + 1 };
    const next = cfg;
    // mere modela proizlaze iz crteža: podešavanja kapije se čuvaju uz model, a crtež se ne razvlači
    if (!same) change((m) => ({ ...m, gate: next }), false);
  };
  /** izbor prikaza; napuštanje „Mere kapije“ čuva izmenjena podešavanja */
  const selectView = (v: ViewMode) => {
    if (v === 'mere') { if (!draftRef.current) openGateMeasures(); else setView('mere'); return; }
    closeGateMeasures();
    setView(v);
  };
  // odlazak sa strane dok su mere otvorene: podešavanja se upisuju u model, a privremen projekat se uklanja
  useEffect(() => () => {
    const dr = draftRef.current;
    if (!dr) return;
    draftRef.current = null;
    const st = useAppStore.getState();
    const cur = modelRef.current;
    const version = cur.gate?.version ?? 1;
    const cfg = st.finishGateDraft(dr.projectId, version);
    if (!cfg) return;
    const same = JSON.stringify({ ...cfg, version: 0 }) === JSON.stringify({ ...(cur.gate ?? {}), version: 0 });
    if (same) return;
    const list = st.settings.customModels ?? [];
    if (list.some((m) => m.id === cur.id)) st.updateSettings({ customModels: list.map((m) => (m.id === cur.id ? { ...cur, gate: { ...cfg, version: version + 1 }, updatedAt: new Date().toISOString() } : m)) });
  }, []);

  return (
    <div className="h-full flex flex-col min-h-0" data-testid="model-designer">
      {hingeAsk && (
        <Modal title="Dodaj šarke" onClose={() => setHingeAsk(null)}>
          <p className="text-sm text-muted mb-3">Šarke se postavljaju duž jedne ivice kapije, ravnomerno od gornje do donje (prve i poslednje na 150 mm od ivice), i leže na ramu ili krilu. Posle toga se svaka može pomeriti.</p>
          <div className="grid grid-cols-2 gap-3 mb-3 text-sm">
            <label className="flex flex-col gap-1">Strana šarki
              <select className="input" data-testid="hinge-side" value={hingeAsk.side} onChange={(e) => setHingeAsk({ ...hingeAsk, side: e.target.value as 'left' | 'right' })}><option value="left">Levo</option><option value="right">Desno</option></select></label>
            <label className="flex flex-col gap-1">Broj šarki
              <select className="input" data-testid="hinge-count" value={hingeAsk.count} onChange={(e) => setHingeAsk({ ...hingeAsk, count: Number(e.target.value) })}>{[2, 3, 4].map((n) => <option key={n} value={n}>{n}</option>)}</select></label>
          </div>
          <MaterialPicker materials={materials.filter(isHingeMaterial)} placeholder="— izaberite šarku —" testId="hinge-material" ariaLabel="Šarka" onPick={addHinges} />
        </Modal>
      )}
      {slopeAsk && <SlopeModal model={model} materials={materials} onClose={() => setSlopeAsk(false)} onApply={(m) => { if (change(() => m)) { setSlopeAsk(false); setFitTick((t) => t + 1); } }} />}
      {dividerAsk && (
        <Modal title="Dodaj ojačanje" onClose={() => setDividerAsk(null)}
          footer={<div className="flex justify-end gap-2 w-full"><button className="btn" onClick={() => setDividerAsk(null)}>Otkaži</button><button className="btn btn-primary" data-testid="divider-apply" disabled={!dividerAsk.left && !dividerAsk.right} onClick={() => addDividerTube(dividerAsk)}>Dodaj</button></div>}>
          <p className="text-sm text-muted mb-3">U koje krilo ide vodoravno ojačanje? Kad su izabrana oba, cevi su na istoj visini.</p>
          <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm" role="group" aria-label="Krila za ojačanje" data-testid="divider-sides">
            {([['left', 'Levo krilo'], ['right', 'Desno krilo']] as const).map(([k, l]) => (
              <label key={k} className="flex items-center gap-1.5"><input type="checkbox" data-testid={`divider-side-${k}`} checked={dividerAsk[k]} onChange={(e) => setDividerAsk((s) => (s ? { ...s, [k]: e.target.checked } : s))} />{l}{(model.gate?.opening === 'right' ? 'right' : 'left') === k ? ' (aktivno)' : ' (pasivno)'}</label>
            ))}
          </div>
          {!dividerAsk.left && !dividerAsk.right && <p className="text-[12.5px] text-[#b42318] mt-2" role="alert">Izaberite bar jedno krilo.</p>}
        </Modal>
      )}
      {frameAsk && (
        <Modal title="Dodaj ram" onClose={() => setFrameAsk(false)}>
          <p className="text-sm text-muted mb-3">Od kog elementa je ram? Ram se crta oko platna, uglovi se seku pod 45°, a model se uvećava za širinu profila sa svake strane koja je izabrana. Ugao od 45° je samo tamo gde se dve strane sastaju; slobodan kraj je ravan.</p>
          <div className="flex flex-wrap gap-x-4 gap-y-1 mb-3 text-sm" role="group" aria-label="Strane rama" data-testid="frame-sides">
            {([['left', 'Levo'], ['right', 'Desno'], ['top', 'Gore'], ['bottom', 'Dole']] as const).map(([k, l]) => (
              <label key={k} className="flex items-center gap-1.5"><input type="checkbox" data-testid={`frame-side-${k}`} checked={frameSides[k]} onChange={(e) => setFrameSides((s) => ({ ...s, [k]: e.target.checked }))} />{l}</label>
            ))}
          </div>
          {!frameSides.left && !frameSides.right && !frameSides.top && !frameSides.bottom && <p className="text-[12.5px] text-[#b42318] mb-2" role="alert">Izaberite bar jednu stranu rama.</p>}
          <MaterialPicker materials={materials.filter((m) => materialShape(m).type === 'linear')} placeholder="— izaberite profil rama —" testId="frame-material" ariaLabel="Profil rama" onPick={(id) => { if (frameSides.left || frameSides.right || frameSides.top || frameSides.bottom) addFrame(id); }} />
        </Modal>
      )}
      <section className="border-b border-line bg-white shrink-0" aria-label="Model">
      <div className="flex flex-wrap items-center gap-2 px-3 py-2"><b className="text-xs text-muted">Model</b>
        <Link to={model.kind === 'gate' ? '/modeli-kapija' : isTerrace ? '/modeli-terasa' : '/modeli'} className="btn btn-sm" data-testid="designer-back"><ArrowLeft size={15} />{model.kind === 'gate' ? 'Modeli kapija' : isTerrace ? 'Modeli ograda za terase' : 'Modeli'}</Link>
        <input className="input !w-56 !py-1.5 font-semibold" aria-label="Naziv modela" data-testid="designer-name" value={model.name} onChange={(e) => change((m) => ({ ...m, name: e.target.value }), false)} />
        {model.kind === 'gate' && model.parts.length > 0 && (model.draft
          ? (!readOnly && <button className="btn btn-sm btn-primary" data-testid="designer-save-gate" title="Tip kapije se dodaje u „Moji tipovi kapija“ tek kad ga sačuvate" onClick={() => { const cur = modelRef.current; const auto = autoGateSpec(cur, materialsRef.current); if (auto?.length) { const st = useAppStore.getState(); const k = extraSpecKey(cur.id); if (!st.settings.modelSpecs?.[k]?.length) st.updateSettings({ modelSpecs: { ...st.settings.modelSpecs, [k]: auto } }); } change((m) => ({ ...m, draft: undefined }), false); }}>Sačuvaj tip kapije</button>)
          : <span className="text-[12.5px] font-semibold text-[#067647]" data-testid="designer-gate-saved">Tip kapije je sačuvan</span>)}

        {model.parts.length > 0 && <button className={`btn btn-sm ${readOnly ? 'btn-primary' : ''}`} data-testid="designer-save-new" title="Izmene se čuvaju kao nov model, a model u koji ste ušli ostaje kakav je bio kad ste ga otvorili" onClick={saveAsNew}><Copy size={14} />{model.kind === 'gate' ? 'Sačuvaj kao nov tip kapije' : 'Sačuvaj kao nov model'}</button>}
        {/* ograda za terasu ostaje ograda za terasu (posebna stranica i materijali); ograda i kapija se mogu menjati jedna u drugu */}
        {isTerrace && <span className="pill !text-[12.5px] bg-[#eff8ff] text-[#175cd3]" data-testid="designer-kind-terrace">Ograda za terasu</span>}
        {/* u prikazu „Mere kapije“ alati crtanja se sklanjaju: mere se menjaju samo u tom prikazu, pa crtež i podešavanja ne mogu da se razilaze */}
        {view !== 'mere' && !isTerrace && <select className="input !w-auto !py-1.5" aria-label="Vrsta" data-testid="designer-kind" value={model.kind} onChange={(e) => change((m) => ({ ...m, kind: e.target.value as CustomModel['kind'], gate: e.target.value === 'gate' ? m.gate ?? defaultGateConfig() : m.gate }))}>
          {Object.entries(CUSTOM_KIND_LABELS).filter(([k]) => k !== 'terrace').map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>}
        {model.kind === 'gate' && view !== 'mere' && (
          <select className="input !w-auto !py-1.5" aria-label="Tip kapije" data-testid="designer-gate-type" value={model.gate?.gateType ?? 'pedestrian'}
            onChange={(e) => change((m) => ({ ...m, gate: { ...defaultGateConfig(e.target.value as GateType), clearWidthMm: m.gate?.clearWidthMm, version: m.gate?.version ?? 1 } }))}>
            {(Object.keys(GATE_TYPE_LABELS) as GateType[]).map((t) => <option key={t} value={t}>{GATE_TYPE_LABELS[t]}</option>)}
          </select>
        )}
        {model.kind === 'gate' && view !== 'mere' && (
          <label className="flex items-center gap-1.5 text-[13px]" title="Krilo kapije se odmah crta od izabranog modela ograde (može da se poništi). Kapija se u editoru nudi uz tu ogradu.">Model ograde
            <select className="input !w-auto !py-1.5" aria-label="Model ograde" data-testid="designer-leaf-model" value={model.leafModelId ?? ''} onChange={(e) => seedLeaf(e.target.value)}>
              {!model.leafModelId && <option value="" disabled>— izaberite —</option>}
              {(() => { const cms = settings.customModels; const seen = new Set<string>(); return allFenceModels().filter((m) => !m.terrace).map((m) => ({ key: leafKey(m.id, cms), name: m.name })).filter((o) => !seen.has(o.key) && !!seen.add(o.key)).map((o) => <option key={o.key} value={o.key}>{o.name}</option>); })()}
            </select>
          </label>
        )}
        {model.kind === 'gate' && view !== 'mere' && (
          <button type="button" className={`btn btn-sm ${model.gateDefault ? 'btn-primary' : ''}`} data-testid="designer-gate-default" aria-pressed={!!model.gateDefault} disabled={!model.leafModelId}
            title={model.leafModelId ? 'U editoru je ova kapija unapred izabrana kad se dodaje kapija ovog tipa uz izabranu ogradu' : 'Prvo izaberite model ograde'}
            onClick={() => { const on = !modelRef.current.gateDefault; change((m) => ({ ...m, gateDefault: on || undefined }), false); const st = useAppStore.getState(); const list = st.settings.customModels ?? []; if (on) st.updateSettings({ customModels: list.map((x) => (x.id !== modelRef.current.id && x.kind === 'gate' && x.gate?.gateType === modelRef.current.gate?.gateType && x.leafModelId === modelRef.current.leafModelId && x.gate?.sliding?.support === modelRef.current.gate?.sliding?.support ? { ...x, gateDefault: undefined } : x)) }); }}>
            {model.gateDefault ? 'Podrazumevana' : 'Koristi kao podrazumevanu'}
          </button>
        )}
        {view !== 'mere' && <>
        {pair ? (
          <>
            <Num label="Levo krilo" value={pair.leftMm} min={200} max={20000} testId="designer-width-left" onChange={(v) => setPair({ leftMm: Math.round(v), rightMm: pair.rightMm })} />
            <Num label="Desno krilo" value={pair.rightMm} min={200} max={20000} testId="designer-width-right" onChange={(v) => setPair({ leftMm: pair.leftMm, rightMm: Math.round(v) })} />
            <span className="text-[12.5px] text-muted" data-testid="designer-pair-total">Otvor {pairWidth(pair)} mm</span>
            <ChoiceGroup label="Aktivno krilo (sa ulice)" value={activeSide} onChange={setActiveSide}
              options={[{ value: 'left', label: 'Levo', testId: 'designer-active-left' }, { value: 'right', label: 'Desno', testId: 'designer-active-right' }]} />
          </>
        ) : radSpec ? (
          <>
            <Num label="Širina kapije" value={gW} min={600} max={20000} testId="designer-width" onChange={(v) => resizeRadius(Math.round(v), modelRef.current.heightMm)} />
            <span className="text-[12.5px] text-muted" data-testid="designer-radius-panel">crtež = jedno platno: {Math.round(model.widthMm)} mm × {panelCopies.length + 1}</span>
          </>
        ) : <Num label="Širina" value={model.widthMm} min={50} max={20000} testId="designer-width" onChange={(v) => resizeTo(Math.round(v), modelRef.current.heightMm)} />}
        {/* klizna kapija: visina je ukupna visina od tla (do vrha krila), isto kao ograda i stubovi; crtež je krilo, podignuto od tla */}
        <Num label="Visina" value={model.heightMm + (slSpec?.frameBottomY ?? 0)} min={50 + (slSpec?.frameBottomY ?? 0)} max={6000} testId="designer-height" onChange={(v) => (pair ? setPair({ leftMm: pair.leftMm, rightMm: pair.rightMm }, Math.round(v)) : radSpec ? resizeRadius(gW, Math.round(v) - (modelRef.current.gate?.sliding?.frameBottomY ?? 0)) : resizeTo(modelRef.current.widthMm, Math.round(v) - (modelRef.current.gate?.sliding?.frameBottomY ?? 0)))} />
        {posts && ([0, 1] as const).map((k) => (
          <span key={k} className="inline-flex items-center gap-1.5" data-testid={`designer-post-fields-${k ? 'right' : 'left'}`}>
            <span className="text-[12.5px] font-semibold">{k ? 'Desni' : 'Levi'} stub</span>
            <Num label="Deb." value={posts[k].w} min={30} max={600} testId={`designer-post-w-${k}`} onChange={(v) => setPost(k, { widthMm: Math.round(v) })} />
            <Num label="Vis." value={posts[k].h} min={200} max={6000} testId={`designer-post-h-${k}`} onChange={(v) => setPost(k, { heightMm: Math.round(v) })} />
          </span>
        ))}
        <button type="button" className="input !w-auto !py-1.5 inline-flex items-center gap-2" aria-label={`Boja: ${normalizeColorKey(model.color)}. Otvori kartu boja`} data-testid="designer-color" onClick={() => setChartOpen(true)}>
          <span className="w-5 h-5 rounded-full ring-1 ring-black/20" style={{ background: colorHex(model.color) }} />{normalizeColorKey(model.color)}
        </button>
        {chartOpen && <ColorChartModal value={normalizeColorKey(model.color)} favorites={settings.favoriteColors ?? []} onPick={(k) => change((m) => ({ ...m, color: k }))} onFavorites={(list) => useAppStore.getState().updateSettings({ favoriteColors: list })} onClose={() => setChartOpen(false)} />}
        </>}
      </div><p className="text-xs text-muted px-3 pb-2" data-testid="designer-save-context">{readOnly ? 'Pregled osnovnog modela. Za uređivanje prvo sačuvajte kopiju kao nov tip.' : model.draft ? 'Radna kopija kapije: u biblioteku ulazi tek klikom na „Sačuvaj tip kapije“. Ako izađete pre toga, kopija se uklanja.' : fromDorada && !model.replaces ? 'Uređujete doradu kao zaseban model. Original iz kataloga ostaje dok ne izaberete „Sačuvaj na istom tipu“.' : !openedRef.current && !model.parts.length ? 'Novi model: upis počinje kada nacrtate prvi deo. Prazan crtež se još ne čuva u biblioteci.' : `Uređujete model „${model.name}“. Izmene se automatski upisuju u ovaj model.`} {!readOnly && !model.draft && (openedRef.current ? '„Sačuvaj kao nov model“ prenosi izmene u novi model i vraća otvoreni model na stanje sa početka uređivanja.' : '„Sačuvaj kao nov model“ pravi zasebnu kopiju crteža.')}</p>
      </section>
      <div className="flex flex-wrap items-start gap-2 px-3 py-2 border-b border-line bg-white shrink-0">
        <details data-testid="designer-tools" className="min-w-0 open:w-full"><summary className="btn btn-sm cursor-pointer">Alati</summary><div className="flex flex-wrap items-center gap-2 py-2">
          <button className="btn btn-sm" onClick={() => setActiveId(null)}>Izbor delova</button>
          <button className="btn btn-sm" onClick={() => setMaterialsOpen(true)}>Crtanje — izaberi materijal</button>
          <button className="btn btn-sm" disabled={!selectedIds.length} onClick={copySel}>Kopiraj izbor</button>
          <button className="btn btn-sm" onClick={pasteClip}>Nalepi kopiju</button>
          <button className="btn btn-sm" disabled={!selectedIds.length} onClick={() => { setPropertiesOpen(true); setPropertyTab('part'); }}>Ponavljanje dela</button>
        <button type="button" className={`btn btn-sm ${free ? 'btn-primary' : ''}`} data-testid="designer-free" aria-pressed={free} title="Slobodno crtanje: dozvoljeno je sve (preklapanje delova, proizvoljni uglovi, nejednaki razmaci). Pri povratku na normalno crtanje prikazuje se šta nije u redu."
          onClick={() => { if (free) { setFree(false); setCheckOpen(true); } else { setFree(true); setCheckOpen(false); } }}>{free ? 'Normalno crtanje' : 'Slobodno crtanje'}</button>
        {!free && <button type="button" className={`btn btn-sm ${activeProblems?.length ? '!border-[#fda29b] !text-[#b42318]' : ''}`} data-testid="designer-check" aria-pressed={checkOpen} title="Upozorenja za crtež: preklapanja, krive cevi, nejednaki razmaci i problemi na drugim veličinama polja. Upozorenje koje ima smisla možete da prihvatite." onClick={() => setCheckOpen((o) => !o)}><AlertTriangle size={14} />Upozorenja ({activeProblems?.length ?? 0})</button>}
        {!free && model.kind !== 'terrace' && <button type="button" className="btn btn-sm" data-testid="designer-probe" aria-pressed={probeOpen} title="Prikazuje isti model na nekoliko veličina polja (usko, uobičajeno, visoko, široko), po istim pravilima kao u projektu." onClick={() => setProbeOpen((o) => !o)}>Proba veličina</button>}
        <Switch label="Privlačenje" checked={snapObjects} testId="designer-snap" onChange={setSnapObjects} title="Ivice i krajevi privlače se uz susedne delove i tlo. Držite Alt da privremeno isključite." />
        <Switch label="Pod pravim uglom" checked={ortho} testId="designer-ortho" onChange={setOrtho} title="Profili se crtaju samo vodoravno ili uspravno" />
        <select className="input !w-auto !py-1.5" aria-label="Korak mreže" value={grid} onChange={(e) => setGrid(Number(e.target.value))}>
          {[1, 5, 10, 50].map((g) => <option key={g} value={g}>korak {g} mm</option>)}
        </select>
        <button className="btn btn-sm btn-icon" aria-label="Poništi" disabled={!hist.past.length} onClick={undo}><Undo2 size={16} /></button>
        <button className="btn btn-sm btn-icon" aria-label="Ponovi izmenu" disabled={!hist.future.length} onClick={redo}><Redo2 size={16} /></button>
        </div></details>
        <details data-testid="designer-construction-tools" className="min-w-0 open:w-full"><summary className="btn btn-sm cursor-pointer">Konstrukcija</summary><div className="flex flex-wrap items-center gap-2 py-2">
        {model.kind === 'fence' && !readOnly && <label className="flex items-center gap-1.5 text-[13px]" title="Kapija od ovog modela dobija ram od kvadratne cevi (materijal se bira u projektu). Isključite za modele kao što su tarabice. Model koji već ima ram ne dobija drugi."><input type="checkbox" data-testid="designer-gate-frame" checked={wantsGateFrame(model)} onChange={(e) => change((m) => ({ ...m, gateFrame: e.target.checked }), false)} />Ram na kapiji</label>}
        {model.kind === 'fence' && !readOnly && <label className="flex items-center gap-1.5 text-[13px]" title="Uz ovaj model se nudi lučna klizna kapija (kontra luk), sastavljena od tarabica ovog modela. Za ostale ograde se ne nudi."><input type="checkbox" data-testid="designer-arch-gate" checked={Boolean(model.archGate)} onChange={(e) => change((m) => ({ ...m, archGate: e.target.checked || undefined }), false)} />Može lučna klizna kapija</label>}
        {model.kind === 'gate' && !slSpec && <button className="btn btn-sm" data-testid="designer-add-hinges" title="Dodaje šarke duž jedne ivice kapije" onClick={() => setHingeAsk({ side: model.gate?.opening ?? 'right', count: hingeCountFor(pair ? pair.leftMm : model.widthMm, model.heightMm) })}>Dodaj šarke</button>}
        {isTerrace && <button className="btn btn-sm" data-testid="designer-terrace-measures" title="Mere okova: visina veze stub–rukohvat, podizanje stuba zbog flanše, visina kape, rastojanje prečke od stuba, zavrtnji" onClick={() => setMeasuresOpen(true)}>Mere okova i spojeva</button>}
        {isTerrace && measuresOpen && <TerraceMeasuresModal model={model} onChange={(fn) => change(fn)} onClose={() => setMeasuresOpen(false)} />}
        {isTerrace && <button className="btn btn-sm btn-primary" data-testid="designer-fill-hw" title="Svakom stubu, rukohvatu i prečki dodaje odgovarajući okov (flanše, veze, prstenove, kapice) na pravo mesto; šta ne treba, odkvačite uz izabran deo" onClick={() => { const before = modelRef.current; const next = fillHardware(before, materialsRef.current); if (next === before) setNotice('Nema šta da se doda: svi delovi već imaju okov ili u cenovniku nema odgovarajućeg okova. Crtajte stubove, rukohvat i prečke, pa kliknite ovo dugme.'); else change(() => next); }}>Dopuni okov</button>}
        {!isTerrace && <button className="btn btn-sm" data-testid="designer-add-slope" title="Ograda ili kapija na kosom terenu: ispod ispune se dodaju kosi donji profil i ploča (lim) koja popunjava pad" onClick={() => setSlopeAsk(true)}>Dodaj pad</button>}
        {!isTerrace && <button className="btn btn-sm" data-testid="designer-add-frame" title="Dodaje ram oko platna (uglovi pod 45°)" onClick={() => setFrameAsk(true)}>Dodaj ram</button>}
        {!isTerrace && !readOnly && <button className="btn btn-sm" data-testid="designer-add-divider" title="Vodoravna kvadratna cev koja deli platno po visini i spaja se sa bočnim stranama. Prečke iznad i ispod nje se raspoređuju posebno (Raspored prečki)." onClick={() => addDividerTube()}>Dodaj ojačanje</button>}
        {!readOnly && model.parts.some((p) => p.divider) && <button className="btn btn-sm" data-testid="designer-remove-divider" title="Briše vodoravno ojačanje (izabrano, a kad nijedno nije izabrano sva). Bočni U profili se ponovo spajaju, a prečke popunjavaju mesto gde je bila cev." onClick={removeDividerTubes}><Trash2 size={14} />Obriši ojačanje</button>}
        {model.parts.some(isFramePart) && <button className="btn btn-sm" data-testid="designer-remove-frame" title="Briše dodat ram; mere modela se vraćaju na mere platna" onClick={removeFrame}><Trash2 size={14} />Obriši ram</button>}
</div></details>
        <div className="flex flex-wrap items-center gap-2 min-w-0" role="group" aria-label="Prikaz"><b className="text-xs text-muted">Prikaz</b>        <button type="button" className="btn btn-sm" data-testid="toggle-designer-materials" aria-expanded={materialsOpen} aria-controls="designer-materials" onClick={() => setMaterialsOpen((v) => !v)}>{materialsOpen ? <PanelLeftClose size={16} /> : <PanelLeftOpen size={16} />}Materijali</button>
        <button type="button" className="btn btn-sm" data-testid="toggle-designer-properties" aria-expanded={propertiesOpen} aria-controls="designer-properties" onClick={() => setPropertiesOpen((v) => !v)}><SlidersHorizontal size={16} />Svojstva</button>
        <ChoiceGroup kind="tabs" label="Prikaz" value={view} onChange={selectView}
          options={([['2d', '2D'], ['split', '2D + 3D'], ['3d', '3D'], ['presek', 'Presek'], ['skica', 'Skica'], ...(model.kind === 'gate' ? [['mere', 'Mere kapije']] : [])] as [ViewMode, string][])
            .map(([v, label]) => ({ value: v, label, testId: v === 'mere' ? 'designer-gate-measures' : `designer-view-${v}` }))} />
        <Switch label="Kote" checked={showDims} testId="designer-dims" onChange={setShowDims} title="Ukupna širina i visina crteža; mere modela proizlaze iz crteža" />
</div>
        <ChoiceGroup label="Pravac crtanja profila" value={ortho ? 'ortho' : 'free'} onChange={(v) => setOrtho(v === 'ortho')}
          options={[{ value: 'free', label: 'Slobodan ugao', testId: 'designer-angle-free' }, { value: 'ortho', label: 'Vodoravno / uspravno', testId: 'designer-angle-ortho' }]} />
      </div>

      {/* traka dorade se vidi samo odmah posle klika na „Doradi“ (i dok dorađen crtež zamenjuje original); kasnije otvaranje crteža je običan model */}
      {model.baseModelId && FENCE_MODELS[model.baseModelId as FenceModelId] && fromDorada && !model.replaces && (() => {
        const baseName = FENCE_MODELS[model.baseModelId as FenceModelId].name;
        // posle zamene ili vraćanja crtež se ponovo učitava iz podešavanja (naziv i oznaka zamene)
        const reload = () => { const saved = freshArch(useAppStore.getState().settings.customModels?.find((m) => m.id === modelRef.current.id)); if (saved) { modelRef.current = saved; setModel(saved); } };
        return (
          <div className="flex flex-wrap items-center gap-2 px-3 py-2 bg-[#eff8ff] border-b border-[#b2ddff] text-[13px]" data-testid="rework-bar">
            <span className="flex-1 min-w-[240px]">Dorada modela <b>{baseName}</b>: izmene se čuvaju kao <b>nov tip</b> „{model.name}“, a original ostaje. Ako želite da ovo bude isti model, sačuvajte na istom tipu.</span>
            <button className="btn btn-sm btn-primary" data-testid="rework-replace" onClick={() => setTypeAction('replace')}>Sačuvaj na istom tipu</button>
            {typeAction && (
              <ConfirmDialog title={typeAction === 'replace' ? 'Sačuvaj na istom tipu' : 'Vrati originalni model'} confirmLabel={typeAction === 'replace' ? 'Sačuvaj na istom tipu' : 'Vrati original'}
                message={typeAction === 'replace'
                  ? <>Dorađen crtež postaje model <b>{baseName}</b>: stoji umesto originala u izboru modela, a <b>projekti koji koriste ovaj model prelaze na dorađen crtež</b>.</>
                  : <>Model <b>{baseName}</b> se vraća na original iz kataloga i projekti ponovo dobijaju originalni crtež. Ovaj crtež ostaje kao nov tip „{baseName} — dorada“.</>}
                onCancel={() => setTypeAction(null)}
                onConfirm={() => { const st = useAppStore.getState(); if (typeAction === 'replace') st.replaceBuiltin(model.id); else st.restoreBuiltin(model.id); setTypeAction(null); reload(); }} />
            )}
          </div>
        );
      })()}
      {slSpec && view !== 'mere' && (
        <div className="flex flex-wrap items-center gap-2 px-3 py-2 border-b border-line bg-[#f8fafc]" data-testid="designer-sliding-bar">
          <span className="text-[13px] font-semibold">Klizni okov:</span>
          <SlidingPartButtons spec={slSpec} selected={hwSelValid} onSpec={patchSliding} onSelect={(k) => { setHwSel(k); if (k) setSelectedIds([]); }} />
        </div>
      )}
      {free && (
        <div className="flex flex-wrap items-center gap-2 px-3 py-2 border-b border-[#fedf89] bg-[#fffaeb] text-[13px] text-[#93370d]" role="status" data-testid="designer-free-bar">
          <AlertTriangle size={16} className="shrink-0" />
          <span className="flex-1 min-w-[240px]"><b>Slobodno crtanje:</b> sve je dozvoljeno — delovi mogu da se preklapaju, uglovi i razmaci su proizvoljni, prečke se ne uklapaju u U profile. Kad se vratite na normalno crtanje, ispisaće se šta nije u redu.</span>
          <button className="btn btn-sm" data-testid="designer-free-off" onClick={() => { setFree(false); setCheckOpen(true); }}>Vrati normalno crtanje</button>
        </div>
      )}
      {probeOpen && !free && model.kind !== 'terrace' && <SizeProbe model={deferredModel} materials={materials} highlightId={selectedId} onClose={() => setProbeOpen(false)} />}
      {checkOpen && !free && activeProblems && (
        <div className={`px-3 py-2 border-b text-[13px] ${activeProblems.length ? 'bg-[#fef3f2] border-[#fecdca] text-[#b42318]' : 'bg-[#ecfdf3] border-[#abefc6] text-[#067647]'}`} data-testid="designer-problems">
          <div className="flex items-center gap-2">
            {activeProblems.length ? <AlertTriangle size={16} className="shrink-0" /> : null}
            <b className="flex-1">{activeProblems.length ? `Provera crteža: ${activeProblems.length} ${activeProblems.length === 1 ? 'problem' : 'problema'}` : 'Provera crteža: sve je u redu — nema preklapanja, krivih cevi, nejednakih razmaka ni problema na drugim veličinama polja.'}</b>
            <button className="shrink-0 p-0.5 rounded hover:bg-black/5" aria-label="Zatvori proveru" data-testid="designer-problems-close" onClick={() => setCheckOpen(false)}><X size={15} /></button>
          </div>
          {activeProblems.length > 0 && (
            <ul className="mt-1 space-y-1 max-h-44 overflow-auto scroll-thin">
              {activeProblems.map((pr) => (
                <li key={pr.key} className="flex items-start gap-2">
                  <button className="text-left hover:underline flex-1" data-testid={`designer-problem-${pr.kind}`} title="Izaberi na crtežu" onClick={() => { setSelectedIds(pr.ids); setHwSel(null); }}>• {pr.msg}</button>
                  <button className="btn btn-sm shrink-0 !py-0.5" data-testid="designer-problem-accept" title="Saglasan sam: upozorenje se više ne prikazuje (ostaje na spisku prihvaćenih)" onClick={() => setAccepted(pr.key, true)}>Prihvatam</button>
                </li>
              ))}
            </ul>
          )}
          {acceptedProblems.length > 0 && (
            <details className="mt-1 text-slate-700" data-testid="designer-accepted">
              <summary className="cursor-pointer select-none">Prihvaćena upozorenja ({acceptedProblems.length})</summary>
              <ul className="mt-1 space-y-1">
                {acceptedProblems.map((pr) => (
                  <li key={pr.key} className="flex items-start gap-2">
                    <span className="flex-1">• {pr.msg}</span>
                    <button className="btn btn-sm shrink-0 !py-0.5" data-testid="designer-problem-restore" onClick={() => setAccepted(pr.key, false)}>Vrati</button>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}
      {readOnly && <div className="px-3 py-2 bg-[#eff8ff] border-b border-[#b2ddff] text-[13px] text-[#175cd3]" data-testid="designer-readonly">Osnovna kapija: crtež se samo gleda. Da biste nešto promenili, kliknite <b>Sačuvaj kao nov tip kapije</b> pa menjajte svoj tip.</div>}
      {notice && (
        <div className={`flex items-start gap-2 px-3 py-2 border-b text-[13px] ${noticeState?.tone === 'info' ? 'bg-[#fffaeb] border-[#fedf89] text-[#b54708]' : 'bg-[#fef3f2] border-[#fecdca] text-[#b42318]'}`} role={noticeState?.tone === 'info' ? 'status' : 'alert'} data-testid="designer-notice" data-tone={noticeState?.tone}>
          {noticeState?.tone === 'info' ? <Info size={16} className="mt-0.5 shrink-0" /> : <AlertTriangle size={16} className="mt-0.5 shrink-0" />}
          <span className="flex-1">{notice}</span>
          <button className={`shrink-0 p-0.5 rounded ${noticeState?.tone === 'info' ? 'hover:bg-[#fef0c7]' : 'hover:bg-[#fee4e2]'}`} aria-label="Zatvori obaveštenje" onClick={() => setNotice(null)}><X size={15} /></button>
        </div>
      )}
      {view === 'mere' && draft && (
        <div className="flex-1 min-h-0"><GateDesignModal projectId={draft.projectId} itemId={draft.itemId} embedded inline onClose={() => selectView('2d')} /></div>
      )}
      <div className={`designer-workspace flex-1 min-h-0 grid grid-cols-1 ${view === 'mere' ? 'hidden' : ''}`} style={{ '--materials-width': materialsOpen ? '240px' : '0px', '--properties-width': propertiesOpen ? '320px' : '0px' } as React.CSSProperties}>
        <aside id="designer-materials" hidden={!materialsOpen} className="border-r border-line bg-white min-h-0 min-w-0 max-h-[40vh] lg:max-h-none overflow-hidden"><Palette materials={paletteMaterials} usedIds={paletteUsedIds} activeId={activeId} onPick={(m) => { setActiveId(m); if (m) setSelectedId(null); }}
          terrace={isTerrace} showAll={{ checked: showAllMaterials, onChange: setShowAllMaterials }} /></aside>

        <section data-testid="designer-drawing" className={`min-w-0 min-h-[420px] lg:min-h-0 grid ${view === 'split' ? 'grid-rows-2 xl:grid-rows-1 xl:grid-cols-2' : ''}`}>
          {view === 'skica' && (
            <div className="min-h-0 flex flex-col bg-white" data-testid="designer-sketch">
              <div className="flex flex-wrap items-center gap-2 px-3 py-2 border-b border-line">
                <span className="text-[13px] text-slate-600 flex-1 min-w-[200px]">Skica sa kotama za majstora: sve mere, razmaci između prečki, tabela delova i presek prečke u U profilu.</span>
                <button className="btn btn-sm btn-primary" data-testid="sketch-pdf" disabled={sketchBusy || model.parts.length === 0} onClick={() => void exportSketch('pdf')}><FileText size={15} />{sketchBusy ? 'Pravljenje…' : 'Preuzmi PDF'}</button>
                <button className="btn btn-sm" data-testid="sketch-svg" disabled={sketchBusy || model.parts.length === 0} onClick={() => void exportSketch('svg')}><Download size={15} />SVG</button>
              </div>
              <div className="flex-1 min-h-0 overflow-auto scroll-thin p-3">
                {model.parts.length === 0
                  ? <p className="text-sm text-muted p-4">Model još nema delova. Nacrtajte ga u prikazu 2D, pa se ovde pojavljuje skica sa svim kotama.</p>
                  : <SketchSvg model={model} materials={materials} style={{ width: '100%', height: 'auto', maxWidth: 1500 }} />}
              </div>
            </div>
          )}
          {view === 'presek' && <PresekView model={model} materials={materials} />}
          {view !== '3d' && view !== 'skica' && view !== 'presek' && (
            <Designer2D model={model} parts={parts} active={active} selectedIds={selectedIds} ortho={ortho} gridMm={grid} snapObjects={snapObjects}
              onSelect={(ids) => { setSelectedIds(ids); if (ids.length) setHwSel(null); }} placing={placingParts} onPlace={placeClip} showDims={showDims} viewShift={viewShift} fitTick={fitTick} onMoveEnd={finishMove}
              groundY={gateFloor} extraBounds={dBounds} onOverlayPick={(c, member) => { const k = compPart(c); if (k) { setHwSel(k); setSelectedIds([]); useAppStore.getState().setTailSel(model.id, k === 'tail' ? member ?? null : null); } }}
              underlay={slGate || postsArt ? (px) => <>{postsArt}{panelCopies.length > 0 && (
                // radijus kapija: ostala platna (kopije crteža platna), samo za prikaz
                <g transform="scale(1,-1)" pointerEvents="none" opacity={0.9} data-testid="designer-panel-copies">
                  {panelCopies.map((off) => <g key={off} transform={`translate(${off} 0)`}>{parts.map((r) => <PartSvg key={r.part.id} part={r.part} shape={r.shape} hex={r.hex} />)}</g>)}
                </g>
              )}{slGate && <SlidingAssemblyArt gate={slGate} clearStart={0} clearEnd={gW} clearWidth={gW} floorY={slSpec!.frameBottomY} px={px} hex={colorHex(model.color)} noLeaf layer="back" testPct={0} onPartClick={() => undefined} highlight={hwSelValid ? partDef(hwSelValid)?.comps : undefined} />}</> : undefined}
              overlay={slGate ? (px) => <SlidingAssemblyArt gate={slGate} clearStart={0} clearEnd={gW} clearWidth={gW} floorY={slSpec!.frameBottomY} px={px} hex={colorHex(model.color)} noLeaf layer="front" testPct={0} onPartClick={() => undefined} highlight={hwSelValid ? partDef(hwSelValid)?.comps : undefined} /> : pairArt ?? undefined}
              onAdd={(p0) => { const p1 = free ? p0 : restOnSurface(modelRef.current, p0, materialsRef.current); const p = layerRef.current === 'off' ? p1 : layerPart(modelRef.current, p1, layerRef.current, materialsRef.current); const next = { ...modelRef.current, parts: [...modelRef.current.parts, p] }; const fitted = !free && p.angleDeg === 0 ? attach(next, p.id, true) : null; if (change(() => fitted ?? next)) setSelectedId(p.id); }}
              onMoveStart={startMove}
              onResize={readOnly ? undefined : (part) => change((m) => ({ ...m, parts: m.parts.map((p) => p.id === part.id ? part : p) }))}
              onMove={(moves) => { const at = new Map(moves.map((v) => [v.id, v])); change((m) => ({ ...m, parts: m.parts.map((p) => { const v = at.get(p.id); return v ? { ...p, x: v.x, y: v.y } : p; }) }), false, false, false); }} />
          )}
          {view !== '2d' && view !== 'skica' && view !== 'presek' && (
            <div className={`min-h-0 ${view === 'split' ? 'border-t xl:border-t-0 xl:border-l border-line' : ''}`}>
              <Suspense fallback={<div className="h-full grid place-items-center text-muted text-sm">Učitavanje 3D prikaza…</div>}>
                <Designer3D model={model} parts={parts} copies={panelCopies} spanMm={radSpec ? gW : undefined} selectedId={selectedId ?? selectedIds[0] ?? null} sliding={slPlaced && slSpec ? { res: slPlaced.res, X: slPlaced.X, hex: colorHex(model.color), groundMm: slSpec.frameBottomY } : null} posts={posts} floorMm={gateFloor} postHex={colorHex(model.color)} />
              </Suspense>
            </div>
          )}
        </section>

        <aside id="designer-properties" hidden={!propertiesOpen} className="border-l border-line bg-white min-h-0 min-w-0 overflow-auto scroll-thin p-3">
          <ChoiceGroup kind="tabs" label="Svojstva modela" value={propertyTab} onChange={setPropertyTab} testId="designer-property-tabs" className="sticky top-0 z-10 w-full bg-white mb-3"
            options={[{ value: 'part', label: 'Deo' }, { value: 'construction', label: 'Konstrukcija' }, { value: 'material', label: 'Materijal' }]} />
          <div hidden={propertyTab !== 'construction'} data-testid="designer-construction-panel">
            <h2 className="font-bold mb-2">Konstrukcija modela</h2>
            {isTerrace && <GlassRailingPanel model={model} materials={materials} onChange={(fn) => change(fn)} />}
            <h3 className="font-semibold text-sm mb-2">Položaj po dubini</h3>
            <div className="flex flex-col gap-2 mb-3">        <label className="flex items-center gap-1.5 text-[13px]" title="Izbor odmah pomera označene delove po dubini. Bez označenih delova važi za sledeće dodavanje. Letvice mogu stajati ispred, a nosači iza njih.">{selectedIds.length ? 'Izabrani delovi preko drugih' : 'Novi deo preko drugog'}
          <select className="input !w-auto !py-1" data-testid="designer-layer" value={selectedIds.length ? '' : layer} onChange={(e) => {
            const mode = e.target.value as 'off' | 'behind' | 'front'; setLayer(mode);
            if (mode !== 'off' && selectedIds.length) applyLayer(mode);
          }}>
            {selectedIds.length ? <option value="" disabled>Postavi po dubini…</option> : <option value="off">ne dozvoli</option>}
            <option value="behind">iza postojećih</option><option value="front">ispred postojećih</option>
          </select>
        </label>
        {supports.length > 0 && <button className="btn" data-testid="designer-supports-behind" title="Postavlja postojeće vodoravne nosače iza tarabica, bez promene njihovih mera."
          onClick={() => { const cur = modelRef.current; const next = supportsBehindPickets(cur, materialsRef.current);
            if (next === cur) { setNotice('Prečke su već iza tarabica.'); return; }
            if (change(() => next)) { setSelectedIds(supports.map((p) => p.id)); setLayer('behind'); }
          }}>Prečke iza tarabica</button>}
</div>
            {!isTerrace && <p className="text-sm text-muted">Ram, ojačanje i pad dodaju se iz grupe „Konstrukcija“ iznad crteža.</p>}
          </div>
          <div hidden={propertyTab !== 'part'} data-testid="designer-part-panel">
          {slSpec && (hwSelValid || (!sel && !multi.length)) && <SlidingDesignerPanel slideId={model.id} spec={slSpec} W={gW} leafH={model.heightMm} onSpec={patchSliding} selected={hwSelValid} onSelect={setHwSel} />}
          <h2 className="font-bold text-[15px] mb-1">Izabrani deo</h2>
          {!sel && !multi.length && <p className="text-sm text-muted mb-4" data-testid="designer-no-selection">Izaberite materijal levo i nacrtajte ga na polju, ili kliknite na nacrtani deo da ga izmenite. Ctrl + klik ili prevlačenje po praznom biraju više delova.</p>}
          {multi.length > 0 && (() => {
            const ids = multi.map((r) => r.part.id);
            const first = multi[0];
            const sameMat = multi.every((r) => r.part.materialId === first.part.materialId);
            const linear = multi.every((r) => r.shape.type === 'linear');
            const noPiece = multi.every((r) => r.shape.type !== 'piece');
            const sheets = multi.every((r) => r.shape.type === 'sheet');
            /** vrednost polja: zajednička ako je ista kod svih, inače vrednost prvog dela uz napomenu */
            const common = (get: (p: CustomPart) => number) => { const v = get(first.part); return { value: v, same: multi.every((r) => Math.abs(get(r.part) - v) < 1e-6) }; };
            const setAll = (patch: Partial<CustomPart>) => { const s = new Set(ids); change((m) => ({ ...m, parts: m.parts.map((p) => (s.has(p.id) ? { ...p, ...patch, ...('rot' in patch ? { rotLocked: true } : {}) } : p)) })); };
            const field = (label: string, get: (p: CustomPart) => number, apply: (v: number) => Partial<CustomPart>, o: { min?: number; max?: number; unit?: string; testId: string }) => {
              const c = common(get);
              return <Num key={o.testId} label={c.same ? label : `${label} (različito)`} value={c.value} min={o.min} max={o.max} unit={o.unit} testId={o.testId} onChange={(v) => setAll(apply(v))} />;
            };
            const options = sameMat ? replaceOptions(model, first.part.id, materials, showAllSwap) : [];
            const moreOptions = sameMat && replaceOptions(model, first.part.id, materials, true).length > replaceOptions(model, first.part.id, materials, false).length;
            const rot = common((p) => p.rot);
            const cut = multi.filter((r) => r.part.cut45).length;
            return (
              <div key={ids.join(':')} className="mb-4" data-testid="designer-multi">
                <div className="text-[13px] font-semibold">Izabrano delova: {multi.length}</div>
                <div className="text-[11.5px] text-muted mb-2">{sameMat ? (first.material?.name ?? 'Materijal je obrisan iz cenovnika') : 'različiti materijali'}. Izmena važi za sve izabrane delove; polje sa oznakom „različito“ prikazuje vrednost prvog dela.</div>
                <PartColorField testPrefix="multi" colors={multi.map((r) => r.part.color)} modelColor={model.color} onPick={(c) => change((m) => setPartsColor(m, ids, c))} />
                {options.length > 0 && (
                  <div className="grid gap-1 mb-2 text-[13px]">
                    <span className="text-slate-600">Zameni materijal (svim izabranim)</span>
                    <MaterialPicker materials={options} testId="multi-swap" ariaLabel="Zameni materijal svim izabranim" onPick={(id) => askSwap(ids, id)} showAll={{ checked: showAllSwap, onChange: setShowAllSwap, visible: moreOptions || showAllSwap }} />
                  </div>
                )}
                {multi.every((r) => r.part.guides) && (() => {
                  const fits = new Map(multi.map((r) => { const f = guideReport(model, r.part, materials)?.fit; return [r.part.id, f ? -f.minus : undefined]; }));
                  const ok = [...fits.values()].every((v) => v !== undefined);
                  return (
                    <button className="btn btn-sm btn-primary w-full mb-2" data-testid="multi-set-fit" disabled={!ok}
                      onClick={() => change((m) => ({ ...m, parts: m.parts.map((p) => (fits.has(p.id) ? { ...p, tiltDeg: fits.get(p.id) } : p)) }))}>
                      Postavi sve pod uglom uklapanja
                    </button>
                  );
                })()}
                {noPiece && field(sheets ? 'Širina' : 'Dužina', (p) => p.lengthMm, (v) => ({ lengthMm: v }), { min: 1, testId: 'multi-length' })}
                {sheets && field('Visina', (p) => p.heightMm ?? 0, (v) => ({ heightMm: v }), { min: 1, testId: 'multi-height' })}
                {!sheets && field('Ugao', (p) => p.angleDeg, (v) => ({ angleDeg: v }), { min: -360, max: 360, unit: '°', testId: 'multi-angle' })}
                {linear && multi.every((r) => r.shape.type === 'linear' && isSymmetricRect(r.shape.section)) && (() => {
                  const e = sectionFace((first.shape as { section: Section }).section, 0);
                  const same = multi.every((r) => r.shape.type === 'linear' && Math.abs(sectionFace(r.shape.section, 0).face - e.face) < 0.01 && Math.abs(sectionFace(r.shape.section, 0).depth - e.depth) < 0.01);
                  const pick = (r: number) => (multi.some((q) => isFramePart(q.part)) ? rotateFrame(r) : setAll({ rot: r }));
                  return <FaceChoice testPrefix="multi" a={e.u1 - e.u0} b={e.v1 - e.v0} firstPressed={rot.same && rot.value % 180 === 0} secondPressed={rot.same && rot.value % 180 === 90} mixed={!same || !rot.same} onPick={pick} />;
                })()}
                {linear && !multi.every((r) => r.shape.type === 'linear' && isSymmetricRect(r.shape.section)) && (
                  <div className="grid gap-1 py-1 text-[13px]">
                    <span className="text-slate-600">Okretanje preseka{rot.same ? '' : ' (različito)'}</span>
                    <ChoiceGroup label="Okretanje preseka izabranih delova" value={rot.same ? String(rot.value) : ''}
                      onChange={(v) => multi.some((q) => isFramePart(q.part)) ? rotateFrame(Number(v)) : setAll({ rot: Number(v) })}
                      options={[0, 90, 180, 270].map((r) => ({ value: String(r), label: `${r}°`, testId: `multi-rot-${r}` }))} />
                  </div>
                )}
                {linear && field('Nagib preseka (koso)', (p) => p.tiltDeg ?? 0, (v) => ({ tiltDeg: v || undefined }), { min: -90, max: 90, unit: '°', testId: 'multi-tilt' })}
                {linear && (
                  <label className="flex items-center justify-between gap-2 py-1 text-[13px]">
                    <span className="text-slate-600">Rez 45° (deo rama){cut > 0 && cut < multi.length ? ' (različito)' : ''}</span>
                    <input type="checkbox" data-testid="multi-cut45" checked={cut === multi.length} onChange={(e) => setAll({ cut45: e.target.checked || undefined, endCuts: undefined, endTips: undefined })} />
                  </label>
                )}
                {field('Dubina (ka napred)', (p) => p.z, (v) => ({ z: v }), { min: -2000, max: 2000, testId: 'multi-z' })}
                {linear && <div className="flex gap-2 py-1" data-testid="multi-layer-buttons">
                  {(['behind', 'front'] as const).map((mode) => <button key={mode} className="btn btn-sm flex-1" data-testid={`multi-layer-${mode}`} onClick={() => applyLayer(mode)}>
                    {mode === 'behind' ? 'Iza ostalih' : 'Ispred ostalih'}
                  </button>)}
                </div>}
                {/* izabrana je cela grupa prečki (isti materijal, jedna iznad druge), možda uz druge delove: raspored prečki važi za grupu */}
                {(() => {
                  for (const r of multi) {
                    const grp = barGroup(model, r.part, materials) ?? vBarGroup(model, r.part, materials);
                    if (!grp || grp.bars.length < 2 || !grp.bars.every((b) => ids.includes(b.id))) continue;
                    const lead = r.part; const old = new Set(grp.bars.map((b) => b.id));
                    return <BarLayoutBox key={`grp-${grp.bars.length}-${lead.id}`} model={model} bar={lead} materials={materials} onError={setNotice}
                      onApply={(m) => { if (change(() => m)) { const g = barGroup(m, lead, materials) ?? vBarGroup(m, lead, materials); if (g) setSelectedIds([...ids.filter((x) => !old.has(x)), ...g.bars.map((b) => b.id)]); } }} />;
                  }
                  return null;
                })()}
                <div className="flex gap-2 mt-2">
                  <button className="btn btn-sm flex-1" data-testid="multi-clear" onClick={() => setSelectedIds([])}>Poništi izbor</button>
                  <button className="btn btn-sm btn-danger flex-1" data-testid="multi-delete" onClick={removeSel}><Trash2 size={14} />Obriši sve</button>
                </div>
                <p className="text-[11.5px] text-muted mt-1.5">Položaj (X, Y) se menja prevlačenjem izabranih delova ili strelicama na tastaturi.</p>
              </div>
            );
          })()}
          {sel && (
            <div key={sel.part.id} className="mb-4" data-testid="designer-props">
              <div className="text-[13px] font-medium leading-snug">{sel.material?.name ?? 'Materijal je obrisan iz cenovnika'}</div>
              <div className="text-[11.5px] text-muted mb-2">{sel.shape.type === 'linear' ? `Presek ${sel.shape.section.w} × ${sel.shape.section.h} mm${sel.shape.exact ? '' : ' (približan oblik prema nazivu)'}` : ''}</div>
              {sel.material && !sel.part.glazing && (() => {
                const options = replaceOptions(model, sel.part.id, materials, showAllSwap);
                const moreOptions = replaceOptions(model, sel.part.id, materials, true).length > replaceOptions(model, sel.part.id, materials, false).length;
                if (!options.length && !moreOptions) return null;
                return (
                  <div className="grid gap-1 mb-2 text-[13px]">
                    <span className="text-slate-600">Zameni materijal</span>
                    <MaterialPicker materials={options} testId="part-swap" ariaLabel="Zameni materijal" onPick={(id) => askSwap([sel.part.id], id)} showAll={{ checked: showAllSwap, onChange: setShowAllSwap, visible: moreOptions || showAllSwap }} />
                  </div>
                );
              })()}
              {sel.shape.type === 'linear' && sel.shape.wall !== undefined && sel.material && (
                <div className="mb-1">
                  <Num label="Debljina zida" value={sel.shape.wall} min={0.5} max={20} testId="part-wall" onChange={(v) => useAppStore.getState().upsertMaterial({ ...sel.material!, wallMm: v })} />
                  <p className="text-[11.5px] text-muted -mt-0.5">{sel.shape.u ? <>Unutrašnji otvor U profila: <b data-testid="part-u-opening">{String(Math.round((sel.shape.u.a - 2 * sel.shape.u.c) * 100) / 100).replace('.', ',')} mm</b>. </> : null}Menja materijal u cenovniku, pa važi za sve delove od njega.</p>
                </div>
              )}
              {!sel.part.glazing && <PartColorField testPrefix="part" colors={[sel.part.color]} modelColor={model.color} onPick={(c) => change((m) => setPartsColor(m, [sel.part.id], c))} />}
              {isTerrace && <HardwarePanel model={model} part={sel.part} materials={materials} onChange={(fn) => change(fn)} />}
              {sel.part.glazing && <p className="text-xs text-muted my-2">Ovaj deo prati stubove. Mere i materijal se podešavaju u odeljku „Staklena ograda“ iznad.</p>}
              {!sel.part.hw && !sel.part.glazing && <>
              <Num label="X" value={sel.part.x} testId="part-x" onChange={(v) => patchPart(sel.part.id, { x: v })} />
              <Num label="Y (od tla)" value={sel.part.y} testId="part-y" onChange={(v) => patchPart(sel.part.id, { y: v })} />
              {sel.shape.type !== 'piece' &&<Num label={sel.shape.type === 'sheet' ? 'Širina' : 'Dužina'} value={sel.part.lengthMm} min={1} testId="part-length" onChange={(v) => patchPart(sel.part.id, { lengthMm: v })} />}
              {/* prečka u bočnim U profilima: tolerancija (seče se kraće od dužine na crtežu); platno 1 mm, kapija 3 mm */}
              {sel.shape.type === 'linear' && guidesOf(model, sel.part, materials) && (() => {
                const tol = partTolMm(model, sel.part, materials);
                return (<>
                  <Num label="Tolerancija" value={tol} min={0} max={20} testId="part-tol" onChange={(v) => patchPart(sel.part.id, { tolMm: v === defaultTolMm(model.kind === 'gate') ? undefined : v })} />
                  <p className="text-[11.5px] text-muted -mt-0.5" data-testid="part-cut-length">Stvarna dužina za sečenje: <b>{String(Math.round((sel.part.lengthMm - tol) * 10) / 10).replace('.', ',')} mm</b> (dužina − tolerancija). Podrazumevano: platno {FENCE_TOL_MM} mm, kapija {GATE_TOL_MM} mm.</p>
                </>);
              })()}
              {sel.shape.type === 'sheet' && <Num label="Visina" value={sel.part.heightMm ?? 0} min={1} testId="part-height" onChange={(v) => patchPart(sel.part.id, { heightMm: v })} />}
              {sel.shape.type === 'sheet' && <Num label="Kosa donja ivica (desno više +, niže −)" value={sel.part.bottomSlopeMm ?? 0} min={-5000} max={5000} testId="part-bottom-slope" onChange={(v) => patchPart(sel.part.id, { bottomSlopeMm: v || undefined })} />}
              {sel.shape.type !== 'sheet' && <Num label="Ugao" unit="°" value={sel.part.angleDeg} min={-360} max={360} testId="part-angle" onChange={(v) => patchPart(sel.part.id, { angleDeg: v })} />}
              </>}
              {sel.shape.type === 'linear' && isSymmetricRect(sel.shape.section) && (() => {
                // pravougaona cev ili traka: bira se čeona strana (koja stranica preseka je okrenuta ka posmatraču), ne ugao
                const e = sectionFace(sel.shape.section, 0);
                const first = sel.part.rot % 180 === 0;
                const pick = (r: number) => (isFramePart(sel.part) ? rotateFrame(r) : patchPart(sel.part.id, { rot: r }));
                return <FaceChoice testPrefix="part" a={e.u1 - e.u0} b={e.v1 - e.v0} firstPressed={first} onPick={pick} />;
              })()}
              {sel.shape.type === 'linear' && !isSymmetricRect(sel.shape.section) && (
                <div className="grid gap-1 py-1 text-[13px]">
                  <span className="text-slate-600">Okretanje preseka</span>
                  <ChoiceGroup label="Okretanje preseka" value={String(sel.part.rot)}
                    onChange={(v) => isFramePart(sel.part) ? rotateFrame(Number(v)) : patchPart(sel.part.id, { rot: Number(v) })}
                    options={[0, 90, 180, 270].map((r) => ({ value: String(r), label: `${r}°`, testId: `part-rot-${r}` }))} />
                </div>
              )}
              {sel.shape.type === 'linear' && (
                <Num label="Nagib preseka (koso)" unit="°" value={sel.part.tiltDeg ?? 0} min={-90} max={90} testId="part-tilt" onChange={(v) => patchPart(sel.part.id, { tiltDeg: v || undefined })} />
              )}
              {sel.shape.type === 'linear' && !sel.part.hw && <ProfileCutPanel model={model} part={sel.part} shape={sel.shape} materials={materials} onApply={(next) => change(() => next)} onError={setNotice} />}
              {!sel.part.hw && !sel.part.glazing && <Num label="Dubina (ka napred)" value={sel.part.z} min={-2000} max={2000} testId="part-z" onChange={(v) => patchPart(sel.part.id, { z: v })} />}
              {!sel.part.hw && sel.shape.type === 'linear' && (
                <div className="flex gap-2 py-1" data-testid="part-layer-buttons">
                  {(['behind', 'front'] as const).map((mode) => (
                    <button key={mode} className="btn btn-sm flex-1" data-testid={`part-layer-${mode}`} title={mode === 'behind' ? 'Postavlja deo iza svih delova koje u pogledu spreda pokriva' : 'Postavlja deo ispred svih delova koje u pogledu spreda pokriva'}
                      onClick={() => applyLayer(mode, [sel.part.id])}>
                      {mode === 'behind' ? 'Iza ostalih' : 'Ispred ostalih'}
                    </button>
                  ))}
                </div>
              )}
              {!report && sel.shape.type === 'linear' && !sel.part.hw && sel.part.angleDeg % 180 === 0 && <SideSection model={model} bar={sel.part} materials={materials} />}
              {report && (
                <div className="mt-2 rounded-lg border border-primary/40 bg-primary-50/40 p-2" data-testid="guide-box">
                  <div className="text-[12.5px] font-semibold mb-1.5 flex items-center gap-1.5"><Link2 size={14} />Prečka u bočnim U profilima</div>
                  <GuideSection bar={sel.part} report={report} />
                  <table className="w-full text-[12.5px] mt-2"><tbody>
                    <tr><td className="text-slate-600 py-0.5">Unutrašnji otvor U profila</td><td className="text-right font-medium tabular-nums">{fmtDeg(report.opening)} mm</td></tr>
                    <tr><td className="text-slate-600 py-0.5">Ugao uklapanja</td><td className="text-right font-bold tabular-nums text-primary" data-testid="guide-fit-angle">{fmtDeg(report.fit.plus)}°</td></tr>
                    <tr><td colSpan={2} className="text-[11.5px] text-muted pb-1">od ravni ograde ({fmtDeg(90 - report.fit.plus)}° od vodoravne): pod tim uglom prečka dodiruje obe stranice U profila. Veći nagib nije dozvoljen.</td></tr>
                    <tr><td className="text-slate-600 py-0.5">Trenutni nagib</td><td className="text-right font-medium tabular-nums" data-testid="guide-tilt">{fmtDeg(sel.part.tiltDeg ?? 0)}°</td></tr>
                    <tr><td className="text-slate-600 py-0.5">Visina prečke spreda</td><td className="text-right font-medium tabular-nums">{fmtDeg(sectionFace(report.section, sel.part.rot + (sel.part.tiltDeg ?? 0)).face)} mm</td></tr>
                    <tr><td className="text-slate-600 py-0.5">Ulazi u kanal (levo / desno)</td><td className="text-right font-medium tabular-nums" data-testid="guide-insert">{fmtDeg(report.L.mouthX - sel.part.x)} / {fmtDeg(sel.part.x + sel.part.lengthMm - report.R.mouthX)} mm</td></tr>
                  </tbody></table>
                  <Num label="Tolerancija u kanalu" value={model.barClearance ?? 0} min={0} max={20} testId="guide-clearance" onChange={(v) => change((m) => ({ ...m, barClearance: v || undefined }))} />
                  <p className="text-[11.5px] text-muted -mt-0.5">Zazor prečke u otvoru U profila (npr. 1 mm za lakiranje). Ugao uklapanja se računa za otvor umanjen za toleranciju; ako se promeni, postojeći nagibi se ograničavaju na novi ugao.</p>
                  <button className="btn btn-sm btn-primary w-full mt-2" data-testid="guide-set-fit" onClick={() => patchPart(sel.part.id, { tiltDeg: -report.fit.minus })}>Postavi pod uglom uklapanja</button>
                  <p className="text-[11.5px] text-muted mt-1.5">Prečka ne može da izađe van U profila: dužina, položaj, dubina i nagib se ograničavaju na kanal.</p>
                </div>
              )}
              {(barGroup(model, sel.part, materials) || vBarGroup(model, sel.part, materials)) && <BarLayoutZones key={sel.part.id} model={model} bar={sel.part} materials={materials} onApply={(m) => change(() => m)} onError={setNotice} />}
              {sel.shape.type === 'linear' && !report && sel.part.angleDeg % 90 === 0 && (
                <div className="mt-2">
                  <button className="btn btn-sm w-full" data-testid="guide-attach" onClick={() => { const fitted = attach(modelRef.current, sel.part.id, false); if (fitted) change(() => fitted); }}><Link2 size={14} />{sel.part.angleDeg % 180 === 0 ? 'Uklopi u bočne U profile' : 'Uklopi u U profile (gore i dole)'}</button>
                </div>
              )}
              {model.kind !== 'terrace' && !sel.part.hw && sel.shape.type !== 'piece' && <FitBox model={model} part={sel.part} shape={sel.shape} materials={materials} onChange={(fit) => { patchPart(sel.part.id, { fit }); setProbeOpen(true); }} onRepeat={(ids, off) => { change((m) => ({ ...m, parts: m.parts.map((p) => { if (!ids.includes(p.id)) return p; const f = { ...p.fit, repeat: off ? ('off' as const) : undefined }; if (!f.repeat) delete f.repeat; return { ...p, fit: Object.keys(f).length ? f : undefined }; }) })); setProbeOpen(true); }} onShowProbe={() => setProbeOpen(true)} />}
              {!sel.part.glazing && <div className="mt-2 rounded-lg border border-line p-2">
                <div className="text-[12.5px] font-semibold mb-1 flex items-center gap-1.5"><Rows3 size={14} />Ponovi deo</div>
                <Num label="Broj kopija" unit="kom" value={rep.count} min={1} max={200} onChange={(v) => setRep({ ...rep, count: Math.round(v) })} />
                <Num label="Korak (osa–osa)" value={rep.step} min={-5000} max={5000} onChange={(v) => setRep({ ...rep, step: v })} />
                <button className="btn btn-sm w-full mt-1" data-testid="part-repeat" onClick={() => change((m) => ({ ...m, parts: [...m.parts, ...repeatPart(sel.part, sel.shape, rep.count, rep.step, () => uid('part'))] }))}>Napravi kopije</button>
                <p className="text-[11.5px] text-muted mt-1">Vodoravan profil se ponavlja nagore, uspravan udesno.</p>
              </div>}
              <div className="flex gap-2 mt-2">
                <button className="btn btn-sm flex-1" data-testid="part-duplicate" disabled={!!sel.part.glazing} onClick={duplicateSel}><Copy size={14} />Dupliraj</button>
                <button className="btn btn-sm btn-danger flex-1" data-testid="part-delete" onClick={removeSel}><Trash2 size={14} />Obriši</button>
              </div>
            </div>
          )}

          </div>
          <div hidden={propertyTab !== 'material'} data-testid="designer-material-panel">
          <h2 className="font-bold text-[15px] mb-1">Spisak materijala</h2>
          <IncompletePriceNotice count={bom.filter((l) => l.missing).length} />
          {bom.length === 0 ? <p className="text-sm text-muted">Model još nema delova.</p> : (
            <table className="w-full text-[12.5px]" data-testid="designer-bom">
              <tbody>
                {bom.map((l) => (
                  <tr key={l.materialId} className="border-t border-line align-top">
                    <td className="py-1.5 pr-2"><div className="font-medium leading-tight">{l.name}</div><div className="text-muted">{l.qtyLabel}</div></td>
                    <td className="py-1.5 text-right tabular-nums whitespace-nowrap">{l.missing ? <span className="text-[#b45309]">bez cene</span> : fmtMoney(l.total, settings.currency, settings.currencyRateToEur)}</td>
                  </tr>
                ))}
                <tr className="border-t-2 border-line font-bold"><td className="py-1.5">Materijal ukupno</td><td className="py-1.5 text-right tabular-nums whitespace-nowrap" data-testid="designer-total">{fmtMoney(total, settings.currency, settings.currencyRateToEur)}</td></tr>
              </tbody>
            </table>
          )}
          <p className="text-[11.5px] text-muted mt-2">Količine su tačne mere sa crteža, bez otpada.</p>
          </div>
        </aside>
      </div>
      {pendingSwap && (() => {
        const role = pendingSwap.ids.some((x) => replaceRole(model, x) === 'guide') ? 'guide' : replaceRole(model, pendingSwap.ids[0]);
        const n = swapTargets(pendingSwap.ids).length;
        const to = materials.find((m) => m.id === pendingSwap.materialId);
        return (
          <ConfirmDialog title="Zameni materijal" confirmLabel={role === 'guide' ? 'Zameni oba U profila' : `Zameni svih ${n} prečki`}
            message={role === 'guide'
              ? <><p>Bočni U profili idu u paru: ograda se ne može napraviti sa različitim U profilima levo i desno. Zato se zamenjuje i U profil na suprotnoj strani, oba novim materijalom <b>{to?.name}</b>.</p><p className="mt-2 text-[13px] text-muted">Prečke se same prilagođavaju: ulaze do dna novog kanala, ugao uklapanja i razmak se računaju iznova, a broj prečki i odstojanja od vrha i dna ostaju. Ako prečke ne staju, ništa se ne menja.</p></>
              : <><p>Prečke iste vrste između istih U profila moraju biti od istog materijala. Zamenjuje se svih {n} prečki novim materijalom <b>{to?.name}</b>.</p><p className="mt-2 text-[13px] text-muted">Ugao, dužina i razmak se prilagođavaju novom preseku. Ako prečke ne staju, ništa se ne menja.</p></>}
            onConfirm={() => { const sw = pendingSwap; setPendingSwap(null); swapMaterial(sw.ids, sw.materialId); }}
            onCancel={() => setPendingSwap(null)} />
        );
      })()}
    </div>
  );
}
