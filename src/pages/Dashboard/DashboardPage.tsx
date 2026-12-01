import { ArrowRight, Calculator, FileText, FolderOpen, PencilRuler, Plus, Settings2, Users, Wallet, CheckCircle2, ClipboardList } from 'lucide-react';
import { cutOptions } from '../../domain/pricing/cutting';
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { PHOTOS } from '../../assets/photos';
import { CustomModelThumb } from '../../components/designer/PartsSvg';
import { ActionsMenu, ModelThumb, ProjectThumb, StatusPill } from '../../components/ui/Common';
import { ConfirmDialog } from '../../components/ui/Modal';
import type { FenceModelDef } from '../../domain/models/catalog';
import { allFenceModels, customModelOf, effectiveModelId } from '../../domain/models/customRegistry';
import { computePrice } from '../../domain/pricing/calc';
import type { Project } from '../../domain/models/types';
import { currentProjectId, useAppStore, useListedProjects } from '../../store/useAppStore';
import { fmtDate, fmtMoney } from '../../utils/units';

/** koliko modela se prikazuje u „Popularnim modelima“ */
const POPULAR_COUNT = 5;

/**
 * Popularni modeli ograda: stvarni modeli sa stranice „Modeli ograda“ (katalog bez obrisanih, dorađeni umesto originala i ručno
 * nacrtani). Prvi su oni koji se najviše koriste u projektima, a do pet se dopunjuju redom iz spiska modela.
 */
function popularModels(projects: Project[]): FenceModelDef[] {
  const all = allFenceModels();
  const used = new Map<string, number>();
  for (const p of projects) for (const it of p.items) {
    const id = it.kind === 'fence' ? it.modelId : it.kind === 'gate' ? it.infillModelId : undefined;
    if (id) used.set(effectiveModelId(id), (used.get(effectiveModelId(id)) ?? 0) + 1);
  }
  // stabilno sortiranje: isti broj upotreba čuva redosled sa stranice modela
  return all.map((m, i) => ({ m, i })).sort((a, b) => (used.get(b.m.id) ?? 0) - (used.get(a.m.id) ?? 0) || a.i - b.i).slice(0, POPULAR_COUNT).map((x) => x.m);
}

export default function DashboardPage() {
  const navigate = useNavigate();
  const projects = useListedProjects();
  const customers = useAppStore((s) => s.customers);
  const materials = useAppStore((s) => s.materials);
  const specs = useAppStore((s) => s.settings.modelSpecs);
  const settings = useAppStore((s) => s.settings);
  const newProject = useAppStore((s) => s.newProject);
  const copyProject = useAppStore((s) => s.copyProject);
  const removeProject = useAppStore((s) => s.removeProject);
  const [toDelete, setToDelete] = useState<string | null>(null);
  const [period, setPeriod] = useState<'month' | 'all'>('all');

  const stats = useMemo(() => {
    const since = Date.now() - 31 * 86_400_000;
    const scope = period === 'all' ? projects : projects.filter((p) => new Date(p.updatedAt).getTime() >= since);
    const offers = scope.filter((p) => p.status === 'ponuda');
    return {
      active: scope.filter((p) => p.status !== 'zavrseno').length,
      customers: customers.length,
      offersValue: offers.reduce((s, p) => s + computePrice(p, materials, specs, cutOptions(settings)).grossTotal, 0),
      done: scope.filter((p) => p.status === 'zavrseno').length,
    };
  }, [projects, customers, materials, specs, period]);

  // spisak se osvežava kad se modeli nacrtaju, dorade ili obrišu
  const customModels = useAppStore((s) => s.settings.customModels);
  const hiddenModels = useAppStore((s) => s.settings.hiddenModels);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const popular = useMemo(() => popularModels(projects), [projects, customModels, hiddenModels]);

  const recent = [...projects].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 4);
  const customerName = (id: string | null) => customers.find((c) => c.id === id)?.name ?? '—';
  const startNew = (opts?: Parameters<typeof newProject>[0]) => navigate(`/editor/${newProject(opts)}`);
  const lastProject = projects.find((p) => p.id === currentProjectId()) ?? recent[0];

  const features = [
    { icon: PencilRuler, color: 'bg-blue-50 text-blue-600', title: 'Projektovanje', text: 'Unos dimenzija i automatski 2D crtež ograde ili kapije.', onClick: () => (lastProject ? navigate(`/editor/${lastProject.id}`) : startNew()) },
    { icon: Calculator, color: 'bg-green-50 text-green-600', title: 'Kalkulacija', text: 'Automatski obračun materijala i cene.', onClick: () => { if (lastProject) { navigate(`/editor/${lastProject.id}`); setTimeout(() => window.dispatchEvent(new CustomEvent('open-calc')), 400); } else startNew(); } },
    { icon: FileText, color: 'bg-orange-50 text-orange-500', title: 'Ponuda', text: 'Generisanje PDF ponude za kupca.', onClick: () => navigate('/ponude') },
    { icon: Settings2, color: 'bg-violet-50 text-violet-600', title: 'Proizvodnja', text: 'Specifikacija za radionicu i dimenzije za sečenje.', onClick: () => navigate('/proizvodnja') },
  ];

  return (
    <div className="p-4 sm:p-6 max-w-[1400px] mx-auto space-y-6">
      {/* hero */}
      <section className="relative overflow-hidden rounded-[18px] card min-h-[150px]" data-testid="hero">
        <img src={PHOTOS['horizontal-02'].full} alt="" className="absolute inset-0 w-full h-full object-cover object-[70%_40%]" />
        <div className="absolute inset-0 bg-gradient-to-r from-white via-white/92 to-white/10 sm:via-white/80" />
        <div className="relative p-5 sm:p-6 max-w-[900px]">
          <h1 className="text-[24px] sm:text-[28px] leading-[1.08] font-extrabold tracking-tight">Nastavite rad ili napravite novi projekat</h1>
          <p className="text-[15px] sm:text-lg text-slate-600 mt-4 max-w-[520px]">Izaberite kupca i model ograde, unesite mere i dobijate crtež, spisak materijala, cenu i krojnu listu.</p>
          <div className="flex flex-wrap gap-3 mt-4">
            {lastProject && <Link className="btn btn-primary !px-5 !py-2" to={`/editor/${lastProject.id}`} title={`${lastProject.name} · ${lastProject.quoteNo || lastProject.id}`} data-testid="continue-project"><PencilRuler size={18} />Nastavi poslednji projekat</Link>}
            <button className={`btn ${!lastProject ? 'btn-primary' : ''} !px-6 !py-2 text-[15px]`} data-testid="hero-new" onClick={() => startNew()}><Plus size={19} />Novi projekat</button>
            <button className="btn !px-6 !py-2 text-[15px] bg-white" data-testid="hero-projects" onClick={() => navigate('/projekti')}><FolderOpen size={19} />Pogledaj projekte</button>
          </div>
        </div>
      </section>

      <div className="grid gap-5 xl:grid-cols-[1.55fr_1fr]">
        {/* nedavni projekti */}
        <section className="card p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-lg font-bold">Nedavni projekti</h2>
            <Link to="/projekti" className="text-sm font-medium text-primary inline-flex items-center gap-1">Svi projekti <ArrowRight size={14} /></Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px]">
              <thead><tr><th className="th rounded-l-lg">Naziv projekta</th><th className="th">Kupac</th><th className="th">Status</th><th className="th">Datum</th><th className="th rounded-r-lg w-12"><span className="sr-only">Akcije</span></th></tr></thead>
              <tbody>
                {recent.map((p) => (
                  <tr key={p.id} data-testid="recent-row">
                    <td className="td">
                      <Link to={`/editor/${p.id}`} className="flex items-center gap-3 font-medium hover:text-primary min-w-0">
                        <ProjectThumb project={p} width={44} /><span className="min-w-0"><span className="block truncate">{p.name}</span><span className="block text-xs text-muted">{p.quoteNo || p.id}</span></span>
                      </Link>
                    </td>
                    <td className="td text-slate-600">{customerName(p.customerId)}</td>
                    <td className="td"><StatusPill status={p.status} /></td>
                    <td className="td text-slate-600">{fmtDate(p.updatedAt)}</td>
                    <td className="td"><ActionsMenu actions={[{ label: 'Otvori', onClick: () => navigate(`/editor/${p.id}`) }, { label: 'Dupliraj', onClick: () => { const id = copyProject(p.id); if (id) navigate(`/editor/${id}`); } }, { label: 'Obriši', danger: true, onClick: () => setToDelete(p.id) }]} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* statistika */}
        <section className="card p-5" data-testid="stats">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-lg font-bold">Brzi statistički pregled</h2>
            <select className="input !w-auto !py-1.5 text-[13px]" aria-label="Period" value={period} onChange={(e) => setPeriod(e.target.value as 'month' | 'all')}>
              <option value="all">Svi projekti</option><option value="month">Ovaj mesec</option>
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            {[
              { icon: ClipboardList, tint: 'bg-blue-50 text-blue-600', v: String(stats.active), l: 'Aktivnih projekata', id: 'stat-active' },
              { icon: Users, tint: 'bg-blue-50 text-blue-600', v: String(stats.customers), l: 'Kupaca', id: 'stat-customers' },
              { icon: Wallet, tint: 'bg-green-50 text-green-600', v: fmtMoney(stats.offersValue, settings.currency, settings.currencyRateToEur), l: 'Vrednost ponuda', id: 'stat-offers' },
              { icon: CheckCircle2, tint: 'bg-blue-50 text-blue-600', v: String(stats.done), l: 'Završenih projekata', id: 'stat-done' },
            ].map((s) => (
              <div key={s.l} className="border border-line rounded-xl p-4 flex flex-col items-start gap-2 min-w-0">
                <span className={`w-10 h-10 rounded-xl grid place-items-center shrink-0 ${s.tint}`}><s.icon size={21} strokeWidth={1.7} /></span>
                {/* vrednost u jednom redu, bez sečenja (npr. 216.191 RSD): kartica je uspravna pa vrednost ima celu širinu */}
                <div className="min-w-0 w-full"><div className="text-[20px] font-bold leading-tight whitespace-nowrap tabular-nums" data-testid={s.id}>{s.v}</div><div className="text-[13px] text-muted">{s.l}</div></div>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* funkcionalne kartice */}
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {features.map((f) => (
          <button key={f.title} onClick={f.onClick} className="card p-5 text-left flex gap-4 items-start hover:shadow-lg transition-shadow relative min-h-[112px]">
            <span className={`w-14 h-14 rounded-2xl grid place-items-center shrink-0 ${f.color}`}><f.icon size={28} strokeWidth={1.7} /></span>
            <span className="pr-6">
              <span className="block font-bold text-[16px]">{f.title}</span>
              <span className="block text-sm text-muted mt-1 leading-snug">{f.text}</span>
            </span>
            <ArrowRight size={18} className="absolute right-4 bottom-4" />
          </button>
        ))}
      </section>

      {/* popularni modeli */}
      <section>
        <div className="flex items-end justify-between mb-3">
          <h2 className="text-xl font-bold">Popularni modeli ograda</h2>
          <Link to="/modeli" className="text-sm font-medium text-primary inline-flex items-center gap-1">Pogledaj sve modele <ArrowRight size={14} /></Link>
        </div>
        {popular.length === 0 ? (
          <p className="text-sm text-muted card p-4" data-testid="popular-empty">Nema modela ograda. Nacrtajte model na stranici „Modeli ograda“ (dugme „Napravi model“).</p>
        ) : (
          <div className="grid gap-3 grid-cols-2 md:grid-cols-3 xl:grid-cols-5">
            {popular.map((m) => {
              const drawn = customModelOf(m.id);
              return (
                <button key={m.id} data-testid="popular-model" className="text-left group" onClick={() => startNew({ modelId: m.id, name: m.name })}>
                  <div className="relative aspect-[4/2.7] rounded-xl overflow-hidden border border-line bg-slate-100">
                    <div className="absolute inset-0">
                      {drawn ? <div className="w-full h-full bg-[#eef2f6] p-2"><CustomModelThumb model={drawn} materials={materials} /></div> : <ModelThumb modelId={m.id} className="group-hover:scale-[1.03] transition-transform duration-300" />}
                    </div>
                  </div>
                  <div className="text-[13px] font-semibold mt-2">{m.name}</div>
                </button>
              );
            })}
          </div>
        )}
      </section>


      {toDelete && (
        <ConfirmDialog title="Brisanje projekta" danger confirmLabel="Obriši" message="Projekat će biti trajno obrisan iz lokalne baze. Nastaviti?" onCancel={() => setToDelete(null)} onConfirm={() => { removeProject(toDelete); setToDelete(null); }} />
      )}
    </div>
  );
}
