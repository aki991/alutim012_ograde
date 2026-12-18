import { extraSpecKey } from '../../domain/models/spec';
import { PencilRuler, Trash2 } from 'lucide-react';
import { SpecEditor } from '../../components/models/SpecEditor';
import { basicGateRows, type BomRow } from '../../domain/gates/basicBom';
import { archFenceOf } from '../../domain/gates/archGate';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { GateDrawingThumb } from '../../components/designer/PartsSvg';
import { ElementThumb, GateModelThumb, SlidingThumb, slidingHiddenKey } from '../../components/editor/Catalog';
import { ActionsMenu, Page, PageHeader } from '../../components/ui/Common';
import { ConfirmDialog, Modal } from '../../components/ui/Modal';
import { GATE_TYPE_LABELS, leafKeyOf } from '../../domain/gates/gateModels';
import { type SlidingPresetId } from '../../domain/gates/slidingAssembly';
import { GATE_LABELS, defaultModelId, isTerraceModel, projectModelId } from '../../domain/models/catalog';
import { allFenceModels } from '../../domain/models/customRegistry';
import type { CustomModel } from '../../domain/models/custom';
import type { FenceModelId } from '../../domain/models/types';
import type { GateType } from '../../domain/models/types';
import { useAppStore, useListedProjects } from '../../store/useAppStore';
import { uid } from '../../utils/id';

/** Osnovne kapije redom: pešačka, jednokrilna, dvokrilna, klizna i samostojeća klizna (klizne sa izborom ručna / motorna). */
type SlidingKind = { id: string; title: string; subtitle: string; preset: SlidingPresetId; radius?: boolean; arch?: boolean };
const BASIC: { type: GateType; subtitle: string }[] = [
  { type: 'pedestrian', subtitle: 'Za prolaz ljudi' },
  { type: 'single', subtitle: 'Jedno krilo' },
  { type: 'double', subtitle: 'Dva krila' },
];
const SLIDING: SlidingKind[] = [
  { id: 'sliding', title: 'Klizna kapija', subtitle: 'Klizi po šini u podu', preset: 'klizna_sina_rucna' },
  { id: 'sliding-self', title: 'Samostojeća klizna kapija', subtitle: 'Samonoseća, kolica i rep, bez šine', preset: 'samonoseca_rucna' },
  { id: 'sliding-radius', title: 'Radijus klizna kapija', subtitle: 'Platna spojena šarkama, svako na svojim točkićima; šina skreće u luk', preset: 'klizna_sina_rucna', radius: true },
  { id: 'sliding-arch', title: 'Lučna klizna kapija', subtitle: 'Tarabice modela ograde sa čepovima, vrhovi u kontra luku; savijena cev i Γ vođica pozadi; klizi po šini. Samo uz ograde sa prekidačem „Može lučna klizna kapija“', preset: 'klizna_sina_rucna', arch: true },
];
/** velika sličica kao na stranici Modeli ograda (odnos 16:10) */
const THUMB = { width: 330, height: 206 };

/**
 * Modeli kapija: ručno nacrtani modeli vrste „Kapija“, isto kao modeli ograda (Koristi model, Otvori crtež, Obriši).
 * U crtežu postoji dugme „Mere kapije“ za podešavanja kapije. Osnovne kapije se mogu obrisati sa ove strane.
 */
export default function GateModelsPage() {
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const [rename, setRename] = useState<CustomModel | null>(null);
  const [name, setName] = useState('');
  const matches = (title: string, type: string) => title.toLocaleLowerCase('sr').includes(search.toLocaleLowerCase('sr')) && (filter === 'all' || filter === type);
  const copyModel = (model: CustomModel) => {
    const st = useAppStore.getState(); const id = uid('cm');
    const { gateDefault: _d, replaces: _r, ...rest } = model;
    const specs = st.settings.modelSpecs; const key = extraSpecKey(model.id);
    st.updateSettings({ customModels: [...(st.settings.customModels ?? []), { ...rest, id, name: `${model.name} — kopija`, updatedAt: new Date().toISOString() }],
      ...(specs?.[key] ? { modelSpecs: { ...specs, [extraSpecKey(id)]: structuredClone(specs[key]) } } : {}) });
  };
  const [bomFor, setBomFor] = useState<CustomModel | null>(null);
  const [basicBom, setBasicBom] = useState<{ title: string; rows: BomRow[] } | null>(null);
  const materials = useAppStore((s) => s.materials);
  const customModels = useAppStore((s) => s.settings.customModels);
  useAppStore((s) => s.settings.terraceModelIds);
  const hidden = useAppStore((s) => s.settings.hiddenModels) ?? [];
  const projects = useListedProjects();
  const currentId = useAppStore((s) => s.editor.projectId);
  const current = projects.find((p) => p.id === currentId);
  const models = (customModels ?? []).filter((m) => m.kind === 'gate' && !m.replaces && !m.draft && !m.derivedFrom && !m.archAuto && (!m.leafModelId || !isTerraceModel(m.leafModelId as FenceModelId)));
  const [del, setDel] = useState<CustomModel | null>(null);
  const [choice, setChoice] = useState<CustomModel | null>(null);
  const [delAll, setDelAll] = useState(false);
  // ograda na sličicama: model iz otvorenog projekta; bez projekta prvi model sa stranice Modeli ograda
  // model novih elemenata otvorenog projekta (projekat može da ima više modela)
  const activeModel = useAppStore((s) => s.editor.activeModelId);
  const currentModel = current ? (activeModel ?? projectModelId(current.items)) : null;
  const shownModel = currentModel && !isTerraceModel(currentModel) ? currentModel : (allFenceModels(undefined, 'yard')[0]?.id ?? defaultModelId());
  const doradaModel = leafKeyOf(shownModel, customModels);
  // lučna klizna kapija se pravi samo uz model ograde sa prekidačem „Može lučna klizna kapija“ (npr. vertikalne tarabice)
  const archOk = Boolean(archFenceOf(shownModel, customModels));
  // sličice kapija: model ograde sa ramom (ako ga kapija od tog modela dobija)
  const [thumbModel, setThumbModel] = useState<string>(shownModel);
  const safeThumbModel = isTerraceModel(thumbModel as FenceModelId) ? shownModel : thumbModel;
  useEffect(() => { setThumbModel(useAppStore.getState().gateInfillWithFrame(shownModel)); }, [shownModel, customModels, materials]);
  // osnovne kapije se samo gledaju: crtež se otvara bez mogućnosti menjanja, a za izmene se kapija sačuva kao nov tip
  const openSliding = (p: SlidingPresetId, radius?: boolean, arch?: boolean) => navigate(`/modeli/crtanje/${useAppStore.getState().startSlidingDorada(p, doradaModel, radius, arch)}`, { state: { kind: 'gate', readOnly: true } });
  const openBasic = (t: GateType) => navigate(`/modeli/crtanje/${useAppStore.getState().startGateDorada(t, doradaModel)}`, { state: { kind: 'gate', readOnly: true } });
  const startSliding = (source: { preset: SlidingPresetId; radius?: boolean; arch?: boolean }) => { const id = useAppStore.getState().newProjectFromSliding(source); if (id) navigate(`/editor/${id}`); };

  const usedBy = (modelId: string): string[] => projects.filter((p) => p.items.some((it) => it.kind === 'gate' && it.infillModelId === modelId)).map((p) => p.name);
  const startNew = (m: CustomModel) => { const id = useAppStore.getState().newProjectFromGateModel(m.id); if (id) navigate(`/editor/${id}`); };
  const addToOpen = (m: CustomModel) => { if (useAppStore.getState().addGateFromModel(m.id) && current) navigate(`/editor/${current.id}`); };
  const openFence = current ? projectModelId(current.items) : null;
  // projekat može da ima više modela: tip kapije se dodaje uz bilo koju dvorišnu ogradu (ograde za terase nemaju kapije)
  const fitsOpen = (_m: CustomModel) => !openFence || !isTerraceModel(openFence);
  const useModel = (m: CustomModel) => { if (current) setChoice(m); else startNew(m); };
  const useBasic = (t: GateType) => navigate(`/editor/${useAppStore.getState().newProject({ modelId: shownModel, startGate: t, name: `Novi projekat — ${GATE_LABELS[t]}` })}`);

  return (
    <Page>
      <PageHeader title="Modeli kapija"
        actions={<div className="flex gap-2">{hidden.some((h) => h.startsWith('gate:')) && <button className="btn" data-testid="restore-basic-gates" title="Vraća osnovne kapije koje su obrisane sa ove strane" onClick={() => useAppStore.getState().restoreHiddenModels('gate:')}>Vrati obrisane osnovne kapije</button>}<button className="btn btn-primary" data-testid="btn-create-gate-model" onClick={() => navigate(`/modeli/crtanje/${uid('cm')}`, { state: { kind: 'gate' } })}><PencilRuler size={17} />Napravi model</button></div>} />
      <div className="flex flex-wrap gap-3 mb-4" role="search"><input className="input flex-1 min-w-0" aria-label="Pretraga modela" placeholder="Pretraži kapije…" value={search} onChange={(e) => setSearch(e.target.value)} /><select className="input !w-auto" aria-label="Filter modela" value={filter} onChange={(e) => setFilter(e.target.value)}><option value="all">Sve vrste</option>{Object.entries(GATE_TYPE_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></div>
      {rename && <Modal title="Preimenuj model" onClose={() => setRename(null)} footer={<button className="btn btn-primary" disabled={!name.trim()} onClick={() => { useAppStore.getState().updateSettings({ customModels: (useAppStore.getState().settings.customModels ?? []).map((m) => m.id === rename.id ? { ...m, name: name.trim(), updatedAt: new Date().toISOString() } : m) }); setRename(null); }}>Sačuvaj naziv</button>}><input className="input" aria-label="Naziv modela" value={name} onChange={(e) => setName(e.target.value)} /></Modal>}
      <section className="mb-7" data-testid="basic-gates">
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {BASIC.filter((b) => !hidden.includes(`gate:${b.type}`) && matches(GATE_LABELS[b.type], b.type)).map((b) => (
            <article key={b.type} className="card overflow-hidden flex flex-col" data-testid={`basic-gate-${b.type}`}>
              <div className="relative aspect-[16/10] bg-[#eef2f6] overflow-hidden border-b border-line grid place-items-center" data-fence-model={shownModel}><ElementThumb kind={b.type} model={safeThumbModel as typeof shownModel} size={THUMB} /></div>
              <div className="p-4 flex-1 flex flex-col">
                <h3 className="min-h-[48px] line-clamp-2 font-bold text-[17px]">{GATE_LABELS[b.type]}</h3>
                <p className="text-sm text-muted mt-0.5">{b.subtitle}</p>
                <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] gap-2 mt-auto pt-4 [&>.btn]:whitespace-normal [&>.btn]:min-w-0">
                  <button className="btn flex-1 !px-2" data-testid={`rework-gate-${b.type}`} title="Prikazuje crtež kapije (bez menjanja); za izmene sačuvajte kapiju kao nov tip" onClick={() => openBasic(b.type)}><PencilRuler size={16} />Uredi model</button>
                  <button className="btn btn-primary flex-1 !px-2" onClick={() => useBasic(b.type)}>Koristi model</button>
                  <ActionsMenu label="Radnje modela" actions={[{ label: 'Sastavnica', onClick: () => setBasicBom({ title: GATE_LABELS[b.type], rows: basicGateRows(b.type, doradaModel, customModels, materials) }) }, { label: 'Obriši iz biblioteke', onClick: () => useAppStore.getState().hideModel(`gate:${b.type}`), danger: true }]} />
                </div>
              </div>
            </article>
          ))}
          {/* klizne kapije kao sklop; ručna / motorna se bira u projektu, Doradi pravi nov model koji se menja deo po deo */}
          {SLIDING.filter((k) => !hidden.includes(slidingHiddenKey(k.preset, k.radius, k.arch)) && matches(k.title, 'sliding')).map((k) => {
            const tag = k.arch ? 'arch' : k.radius ? 'radius' : 'sliding';
            return (
            <article key={k.id} className="card overflow-hidden flex flex-col" data-testid={`basic-${k.id}`}>
              <div className="relative aspect-[16/10] bg-[#eef2f6] overflow-hidden border-b border-line grid place-items-center" data-fence-model={shownModel}><SlidingThumb preset={k.preset} model={safeThumbModel as typeof shownModel} size={THUMB} radius={k.radius} arch={k.arch} /></div>
              <div className="p-4 flex-1 flex flex-col">
                <h3 className="min-h-[48px] line-clamp-2 font-bold text-[17px]">{k.title}</h3>
                <p className="text-sm text-muted mt-0.5">{k.subtitle}</p>
                <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] gap-2 mt-auto pt-4 [&>.btn]:whitespace-normal [&>.btn]:min-w-0">
                  <button className="btn flex-1 !px-2" data-testid={`rework-${tag}-${k.preset}`} title="Prikazuje crtež kapije (bez menjanja); za izmene sačuvajte kapiju kao nov tip" onClick={() => openSliding(k.preset, k.radius, k.arch)}><PencilRuler size={16} />Uredi model</button>
                  {(!k.arch || archOk) && <button className="btn btn-primary flex-1 !px-2" data-testid={`use-${tag}-${k.preset}`} onClick={() => startSliding({ preset: k.preset, radius: k.radius, arch: k.arch, ...(k.arch ? { fenceModelId: shownModel } : {}) })}>Koristi model</button>}
                  <ActionsMenu label="Radnje modela" actions={[{ label: 'Sastavnica', onClick: () => setBasicBom({ title: k.title, rows: basicGateRows(k.arch ? 'arch' : k.radius ? 'radius' : k.preset, doradaModel, customModels, materials) }) }, { label: 'Obriši iz biblioteke', onClick: () => useAppStore.getState().hideModel(slidingHiddenKey(k.preset, k.radius, k.arch)), danger: true }]} />
                </div>
              </div>
            </article>
            );
          })}
        </div>
      </section>
      <section className="mb-7" data-testid="gate-models">
        <div className="flex items-center justify-between mb-3">
          <h2 className="font-bold text-lg">Moji tipovi kapija</h2>
          {models.length > 0 && <button className="btn btn-danger" data-testid="delete-all-gate-models" onClick={() => setDelAll(true)}><Trash2 size={16} />Obriši sve</button>}
        </div>
        {models.length === 0 ? (
          <p className="text-sm text-muted card p-4" data-testid="gate-models-empty">Još nema modela kapija. Napravite ga dugmetom „Napravi model“ ili u „Mere kapije“ izaberite „Sačuvaj kao model“.</p>
        ) : (
          <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
            {models.filter((m) => matches(m.name, m.gate?.gateType ?? 'pedestrian')).map((m) => (
              <article key={m.id} className="card overflow-hidden flex flex-col" data-testid="gate-model-card">
                <div className="relative aspect-[16/10] bg-[#eef2f6] overflow-hidden border-b border-line p-3"><div className="h-full grid place-items-center">{m.gate?.gateType === 'sliding' ? <GateModelThumb model={m} size={THUMB} /> : <GateDrawingThumb model={m} materials={materials} />}</div></div>
                <div className="p-4 flex-1 flex flex-col">
                  <h3 className="min-h-[48px] line-clamp-2 font-bold text-[17px]" data-testid="gate-model-name">{m.name || 'Model bez naziva'}</h3>
                  <p className="text-sm text-muted mt-0.5">Kapija · {m.widthMm} × {m.heightMm + (m.gate?.gateType === 'sliding' ? m.gate.sliding?.frameBottomY ?? 0 : 0)} mm · {m.parts.length} delova</p>
                  <p className="text-[12.5px] text-muted">{m.gate?.sliding?.radius ? 'Radijus klizna kapija' : GATE_TYPE_LABELS[m.gate?.gateType ?? 'pedestrian']} · mere kapije v{m.gate?.version ?? 1}{m.gateDefault ? ' · podrazumevana' : ''}</p>
                  <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] gap-2 mt-auto pt-4 [&>.btn]:whitespace-normal [&>.btn]:min-w-0">
                    <button className="btn !px-2.5 shrink-0" data-testid="open-gate-model" onClick={() => navigate(`/modeli/crtanje/${m.id}`)}><PencilRuler size={16} />Uredi model</button>
                    <button className="btn btn-primary flex-1 !px-2" data-testid="use-gate-model" disabled={m.parts.length === 0} onClick={() => useModel(m)}>Koristi model</button>
                    <ActionsMenu label="Radnje modela" actions={[
                      { label: 'Sastavnica', onClick: () => setBomFor(m) },
                      { label: 'Preimenuj', onClick: () => { setRename(m); setName(m.name); } },
                      { label: 'Napravi kopiju', onClick: () => copyModel(m) },
                      { label: 'Obriši model', onClick: () => setDel(m), danger: true },
                    ]} />
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
      {basicBom && <BasicBomModal title={basicBom.title} rows={basicBom.rows} onClose={() => setBasicBom(null)} />}
      {bomFor && <SpecEditor gate modelId={bomFor.id as FenceModelId} onClose={() => setBomFor(null)} />}
      {delAll && (
        <ConfirmDialog title="Brisanje svih modela kapija" danger confirmLabel="Obriši sve"
          message={<>Svi vaši modeli kapija ({models.length}) se trajno brišu. Kapije u projektima koje ih koriste prelaze na podrazumevani model; mere ostaju. Crteži se ne mogu vratiti.</>}
          onCancel={() => setDelAll(false)} onConfirm={() => { models.forEach((m) => useAppStore.getState().removeCustomModel(m.id)); setDelAll(false); }} />
      )}
      {choice && (
        <Modal title="Kako želite da koristite model?" onClose={() => setChoice(null)}>
          <p className="text-sm text-slate-600 mb-3">Trenutno je otvoren projekat <b>{current?.name}</b>.</p>
          <div className="flex flex-col gap-2">
            <button className="btn btn-primary justify-start" data-testid="gate-model-new-project" onClick={() => { startNew(choice); setChoice(null); }}>Napravi novi projekat sa ovom kapijom</button>
            <button className="btn justify-start" data-testid="gate-model-add-to-open" disabled={!fitsOpen(choice)} onClick={() => { addToOpen(choice); setChoice(null); }}>Dodaj kapiju u otvoreni projekat{fitsOpen(choice) ? '' : ' (ograda za terasu nema kapije)'}</button>
            <button className="btn justify-start" onClick={() => setChoice(null)}>Otkaži</button>
          </div>
        </Modal>
      )}
      {del && (
        <ConfirmDialog title="Brisanje modela kapije" danger confirmLabel="Obriši"
          message={usedBy(del.id).length ? <>Model <b>{del.name}</b> koriste projekti: <b>{usedBy(del.id).join(', ')}</b>. Ako ga obrišete, kapije u tim projektima prelaze na podrazumevani model; mere ostaju.</> : <>Model <b>{del.name}</b> se trajno briše.</>}
          onCancel={() => setDel(null)} onConfirm={() => { useAppStore.getState().removeCustomModel(del.id); setDel(null); }} />
      )}
    </Page>
  );
}


/** Sastavnica osnovne kapije (samo pregled): sav materijal koji se koristi, po crtežu. Za izmene se kapija sačuva kao nov tip. */
function BasicBomModal({ title, rows, onClose }: { title: string; rows: BomRow[]; onClose: () => void }) {
  return (
    <Modal title={`Sastavnica kapije — ${title}`} width={980} onClose={onClose}>
      <p className="text-[13px] text-slate-600 mb-2">Sav materijal koji se koristi za ovu kapiju. Osnovna kapija se ne menja: za izmene sastavnice sačuvajte kapiju kao nov tip kapije.</p>
      {rows.length === 0 ? <p className="text-sm text-muted">Nema stavki.</p> : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm" data-testid="basic-bom">
            <thead><tr><th className="th">Element</th><th className="th">Materijal</th><th className="th">Grupa</th><th className="th text-right">Količina</th><th className="th text-right">Dužina</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.key} className="bg-slate-50 text-slate-700">
                  <td className="td">{r.name}</td><td className="td">{r.material}</td><td className="td">{r.group}</td>
                  <td className="td text-right tabular-nums whitespace-nowrap">{r.qty}</td><td className="td text-right tabular-nums whitespace-nowrap">{r.length ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Modal>
  );
}
