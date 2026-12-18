/** Sve dimenzije u domenu su u milimetrima (mm). */
export type Mm = number;

export const SCHEMA_VERSION = 3;

export type ProjectStatus = 'nacrt' | 'ponuda' | 'u_izradi' | 'zavrseno';
export type FenceModelId =
  | 'h_narrow' | 'h_boards' | 'h_combo' | 'rail_black' | 'panel_lines' | 'rail_inox' | 'picket_narrow' | 'louver_light'
  | 'louver_dark' | 'picket_brown' | 'h_white' | 'v_framed' | 'h_wide'
  /** ručno nacrtan model (ID iz settings.customModels) */
  | `cm_${string}`;
export type GateType = 'pedestrian' | 'sliding' | 'double' | 'single';
export type OpeningSide = 'left' | 'right';
export type SwingDirection = 'inward' | 'outward';
export type PostType = 'aluminium' | 'concrete' | 'concrete_plinth' | 'decorative' | 'gate';
export type MountingType = 'concrete_base' | 'wall' | 'embedded';
export type LockType = 'standard' | 'cylinder' | 'electric';
export type HingeType = 'standard' | 'hidden' | 'heavy';
export type AutomationType = 'sliding_motor' | 'swing_arm' | 'underground';

export interface FenceParams {
  /** Visina profila (horizontalne letvice/lamele) ili širina profila (vertikalne letvice), mm */
  barSizeMm: Mm;
  /** Razmak između profila, mm */
  gapMm: Mm;
  /** Debljina ramova, mm */
  frameMm: Mm;
  /** Broj prečki (samo modeli sa prečkama, npr. „Srebrni stubovi — crne prečke"); bez vrednosti važi standard modela */
  barCount?: number;
  /** ručno nacrtan model: razmak od poda do donjeg kraja ispune (mm); bez vrednosti važi razmak iz crteža modela */
  liftMm?: number;
  /** ručno nacrtan model sa uspravnim letvicama: ručno zadata odstojanja prve i poslednje letvice od ivica i razmak (mm); bez vrednosti važi crtež modela */
  slats?: import('./gateRefill').SlatOverride;
  /** Samo model RL10 (inox prečke): mere delova (rukohvat, stub, veza, prsten, stopa, nosači, prečke); bez vrednosti važe podrazumevane */
  rl10?: Partial<import('./rl10').Rl10Dims>;
  /** Samo model uske horizontalne letvice (kvadratne cevi u U profilima): dubina i zidovi cevi, dubina i zid U profila, zazor; bez vrednosti važe podrazumevane */
  hn?: Partial<import('./tubes').TubesDims>;
  /**
   * Ram (okvir, ojačanje sa sve četiri strane) kod ograda sa horizontalnim kvadratnim cevima: 'u' = U profil sa sve četiri strane
   * (bočne vođice se produžavaju gore i dole), 'tube' = spoljašnji ram od kvadratne cevi, a U vođice i cevi su unutar njega.
   * Delovi rama se seku pod 45° na oba kraja. Bez vrednosti nema rama (samo dve bočne vođice).
   */
  ram?: 'u' | 'tube';
  /** širina kvadratne cevi rama u prednjem pogledu (mm); bez vrednosti 40 */
  ramMm?: Mm;
  /**
   * Samo kapija ručno nacrtanog modela: ram od kvadratne cevi koji se dodaje oko crteža. `baseId` je model bez rama, `materialId` cev rama
   * (infillModelId kapije je tada izvedeni model sa ramom); null = bez rama (izbor korisnika); bez vrednosti ram još nije određen.
   */
  gateFrame?: { baseId: string; materialId: string; /** okretanje preseka cevi rama (čelo); bez vrednosti po dubini modela */ rot?: 0 | 90 } | null;
}

/** Stepenište (samo ograde za terase): polje prati stepenice. */
export interface StairSpec {
  /** visinska razlika između levog i desnog stuba ovog polja (mm): + penje se ka kraju trase, − silazi */
  riseMm: Mm;
  /** ukupan broj stepenika celog stepeništa (isti u svim poljima niza); bez vrednosti računa se iz visinske razlike (oko 170 mm po stepeniku) */
  steps?: number;
  /** oznaka stepeništa: uzastopna polja sa istom oznakom čine jedno stepenište (polja između stubova), nagib im je isti */
  group?: string;
  /** broj polja (stubova) je ručno zadat; inače se preporučuje jedan stub na svaki metar */
  fieldsCustom?: boolean;
  /** „svaki stepenik posebno“: mere svakog stepenika od početka trase (dubina gazišta i visina, mm; visina bez znaka); bez vrednosti su svi stepenici isti */
  custom?: StepDim[];
}

export interface StepDim { treadMm: number; riseMm: number }

/** Završna obrada boje (po dogovoru sa majstorom): mat, sjaj ili struktura. Bez vrednosti = nije zadata. */
export type Finish = 'mat' | 'sjaj' | 'struktura';

export interface FenceSection {
  kind: 'fence';
  id: string;
  modelId: FenceModelId;
  /** Modularni raspon (osa–osa stubova), mm */
  widthMm: Mm;
  heightMm: Mm;
  color: string; // RAL ključ
  /** završna obrada boje (mat / sjaj / struktura); ispisuje se uz RAL u dokumentima */
  finish?: Finish;
  materialId: string;
  params: FenceParams;
  /** Betonsko podnožje ispod ovog polja (mm), nezavisno od stubova; bez vrednosti nema podnožja (ako ga ne traži stub „sa podnožjem“) */
  plinthMm?: Mm;
  /** Ukupna dužina podnožja ispod ovog polja (mm); bez vrednosti podnožje ide od spoljne ivice levog do spoljne ivice desnog stuba */
  plinthWidthMm?: Mm;
  /** Stepenište: polje prati stepenice (širina ostaje horizontalna dužina u osnovi) */
  stair?: StairSpec;
  /** Širina platna je zaključana: automatsko raspoređivanje do zadate ukupne dužine je ne menja */
  widthLocked?: boolean;
}

export interface Gate {
  kind: 'gate';
  id: string;
  gateType: GateType;
  widthMm: Mm;
  heightMm: Mm;
  color: string;
  finish?: Finish;
  infillModelId: FenceModelId;
  opening: OpeningSide;
  swing: SwingDirection;
  lock: LockType;
  hinge: HingeType;
  automation: boolean;
  automationType: AutomationType;
  /** Kapija ima svoje stubove: između kapije i susednog elementa su dva stuba (stub ograde i stub kapije), a ne jedan zajednički */
  ownPosts?: boolean;
  /** Kapija ima svoj stub samo sa jedne strane (levo ili desno, gledano spreda); bez vrednosti, sa obe strane. Važi kad je ownPosts uključeno. */
  ownPostsSide?: 'left' | 'right';
  /** Razmak (mm) između stuba ograde i stuba kapije kad kapija ima svoje stubove; bez vrednosti važi podrazumevani */
  postGapMm?: Mm;
  /** Samo dvokrilne: ručno zadate širine krila */
  unequalLeaves: boolean;
  leftLeafMm: Mm;
  /** Klizna kapija: raspoloživ prostor za povlačenje (mm); undefined = nije zadat */
  availableSpaceMm?: Mm;
  params: FenceParams;
  /** Mere kapije koje radnik zadaje ručno (zazori, krila, rep, kolica, okovi, profili, šablon); bez vrednosti važi stari okvirni obračun */
  design?: import('../gates/design').GateDesign;
  /** klizna kapija kao parametarski sklop (šina ili samonoseća, ručna ili motorna); bez vrednosti važi stari prikaz klizne kapije */
  sliding?: import('../gates/slidingAssembly').SlidingSpec;
}

export interface Opening {
  kind: 'opening';
  id: string;
  widthMm: Mm;
  heightMm: Mm;
  /**
   * Ugaoni spoj: razmak između dva stuba u kome se prečke i rukohvat savijaju za zadati ugao (stepeni, + udesno, − ulevo).
   * Ugao se ne pravi na stubu nego između dva stuba. Bez vrednosti je običan prazan otvor.
   */
  bendDeg?: number;
  /** Tehnički razmak između dva susedna stuba (kapija sa svojim stubovima); ne prikazuje se kao element i ne ulazi u liste */
  spacer?: boolean;
  /** Razmaknik ispred stuba koji je korisnik sam dodao uz element („Dodaj stub levo/desno“); ostaje dok se ne ukloni */
  addedPost?: boolean;
  /** Širina otvora je zaključana: automatsko raspoređivanje do zadate ukupne dužine je ne menja */
  widthLocked?: boolean;
}

/** Razmak osa dva stuba uz ugaoni spoj (mm): 100 mm slobodno između stubova Ø40 za savijanje cevi */
export const CORNER_GAP_MM = 140;

export type LayoutItem = FenceSection | Gate | Opening;

export interface Post {
  id: string;
  /** Korisnik je izostavio ovaj stub; trasa i spoj susednih platana ostaju sačuvani. */
  removed?: boolean;
  type: PostType;
  widthMm: Mm;
  heightMm: Mm;
  color: string;
  finish?: Finish;
  mounting: MountingType;
  /** true ako je korisnik ručno menjao stub; tada ga automatika ne dira */
  custom: boolean;
  /** true ako je visina stuba ručno zadata; inače se prati visina susednih elemenata (+ POST_EXTRA_MM) */
  heightCustom?: boolean;
  /** Visina betonskog podnožja ispod susednih polja (samo tip „concrete_plinth"); podrazumevano PLINTH_DEFAULT_MM */
  plinthMm?: Mm;
  /** Ugao skretanja trase na ovom međustubu u stepenima (+ udesno, − ulevo); bez vrednosti = prava ograda */
  turnDeg?: number;
  /** Okrugli (cevni) stub, npr. srebrni stubovi uz modele sa rukohvatom */
  round?: boolean;
  /** Kapa na vrhu i u dnu stuba uz model „tarabica“ (katalog Ekoluka Key); bez izbora: ravna kapa gore, dole bez kape */
  capTop?: PostCap;
  capBottom?: PostCap;
  /** kapa na vrhu stuba: materijal iz cenovnika (obračunava se po komadu) */
  capTopMaterialId?: string;
  /** dno stuba (rozetna, stopa …): materijal iz cenovnika (obračunava se po komadu) */
  capBottomMaterialId?: string;
  /** materijal stuba iz cenovnika (presek); bez vrednosti obračunava se uobičajen stub prema tipu */
  materialId?: string;
  /** šablon stuba iz koga je stub napravljen (Podešavanja → Šabloni stubova) */
  templateId?: string;
  /** stub kakav je bio pre prvog šablona (izbor „Osnovni stub“ ga vraća) */
  basePost?: Omit<Post, 'id' | 'turnDeg' | 'basePost'>;
}

/** Šablon stuba: sačuvan tip, presek, mere, montaža, boja i kape; bira se za stub u projektu. */
export interface PostTemplate {
  id: string;
  name: string;
  type: PostType;
  widthMm: Mm;
  /** visina stuba; bez vrednosti visina prati ogradu (automatska) */
  heightMm?: Mm;
  color: string;
  finish?: Finish;
  mounting: MountingType;
  materialId?: string;
  round?: boolean;
  capTop?: PostCap;
  capBottom?: PostCap;
  capTopMaterialId?: string;
  capBottomMaterialId?: string;
  /** visina podnožja (samo „betonski stub sa podnožjem“) */
  plinthMm?: Mm;
}

/** oblik kape na crtežu: vrh ravna ili šiljata (pismo), dno rozetna ili stopa (ploča) */
export type PostCap = 'none' | 'flat' | 'pyramid' | 'rosette' | 'plate';

/** Koliko stub viri iznad najviše susedne ispune. */
export const POST_EXTRA_MM = 200;
/** Betonski stub (kao zidani stub uz ogradu) viri više iznad ispune i podrazumevano je širok. */
export const POST_EXTRA_CONCRETE_MM = 150;
export const PLINTH_DEFAULT_MM = 400;
export const CONCRETE_POST_WIDTH_MM = 400;

export type TotalMode = 'auto' | 'fixed';
export type FillStrategy = 'proportional' | 'even';

export interface PricingSettings {
  vatPercent: number;
  /** Cene u cenovniku su sa PDV-om (bruto) */
  pricesIncludeVat: boolean;
  /** 'margin' = udeo u prodajnoj ceni; 'markup' = uvećanje na nabavnu osnovicu */
  profitMode: 'margin' | 'markup';
  profitPercent: number;
  discountPercent: number;
  laborPerM2Rsd: number;
  laborPerGateRsd: number;
  installPerMeterRsd: number;
  installPerGateRsd: number;
  /** Neto cena plastificiranja po m² razvijene površine. Stari projekti: 0. */
  coatingPerM2Rsd?: number;
  currency: string;
  /** cene rada, montaže i plastificiranja pre poslednje izmene u kalkulaciji (za dugme „Vrati staru cenu“) */
  previous?: Partial<Record<PricingPriceKey, number>>;
}

/** cene u parametrima obračuna koje imaju dugme „Vrati staru cenu“ */
export type PricingPriceKey = 'coatingPerM2Rsd' | 'laborPerM2Rsd' | 'laborPerGateRsd' | 'installPerMeterRsd' | 'installPerGateRsd';

export interface ProjectSettings {
  totalMode: TotalMode;
  fixedTotalMm: Mm;
  fillStrategy: FillStrategy;
  defaultHeightMm: Mm;
  defaultColor: string;
  defaultFinish?: Finish;
  showDimensions: boolean;
  showGrid: boolean;
  showLabels: boolean;
  pricing: PricingSettings;
  /** ograda za terasu: spoj prečki i rukohvata na uglu u ovom projektu (kuglasti zglob ili koleno); bez vrednosti važi izbor iz modela */
  cornerJoint?: 'ball' | 'elbow';
  /** krak kolena (mm) u ovom projektu; bez vrednosti važi mera iz modela */
  cornerArmMm?: number;
}

/** Radna specifikacija modela 08 (nepotvrđeni podaci radnika i cenovnika čuvaju se kao zasebna polja). */
export interface LouverSpec {
  guideProfile: 'u60x28' | 'u60x20x2';
  fillProfile: 'kv7' | 'kv16' | 'kz3' | 'kz4';
  /** debljina zida U vođice (s) i ukupan montažni zazor (c), mm: L = W − 2s − c */
  wallMm: number;
  clearanceMm: number;
  /** korekcija rezne dužine vođice zbog završetaka (mm) */
  guideExtraMm: number;
  guideCaps: boolean;
  fillCaps: boolean;
  /** osnovica cene iz cenovnika: po metru ili po šipki (celu šipku kupujemo) */
  priceBasis: 'per_m' | 'per_bar';
  /** tip oslonca / pričvršćenja panela (slobodan tekst) */
  support: string;
}

export interface Project {
  id: string;
  schemaVersion: number;
  name: string;
  customerId: string | null;
  status: ProjectStatus;
  createdAt: string;
  updatedAt: string;
  notes: string;
  quoteNo: string;
  items: LayoutItem[];
  /** Prazan projekat nema stubova; inače uvek items.length + 1 (posts[i] je levi stub elementa i, posts[n] krajnji desni) */
  posts: Post[];
  settings: ProjectSettings;
  /** radna specifikacija modela 08 (neobavezno) */
  louverSpec?: Partial<LouverSpec>;
  /**
   * Ostaci materijala koje krojna lista prvo koristi (pre novih šipki). Bez vrednosti poslovođa još nije odgovorio (krojna lista
   * ga prvo pita); prazan spisak znači „nema ostataka“.
   */
  offcuts?: Offcut[];
  /** trebovanje: ručno izmenjene količine za nabavku (ključ reda trebovanja → količina); bez vrednosti važi izračunata */
  requisition?: Record<string, number>;
  /** izabrani materijali delova ograde za ovaj projekat: ključ „model::naziv dela“ → ID materijala iz cenovnika */
  partMaterials?: Record<string, string>;
  /** simulacija na fotografiji: slika dvorišta (data URL) i četiri ugla ograde (gore levo, gore desno, dole desno, dole levo) kao udeo širine/visine slike */
  photoSim?: PhotoSim;
  /** privremen projekat u kome se uređuje model kapije (strana Modeli kapija): ne prikazuje se u spiskovima projekata */
  modelDraft?: { modelId: string | null };
}

export interface PhotoSim {
  photo: string;
  quad: [number, number][];
}

export interface Customer {
  id: string;
  name: string;
  phone: string;
  email: string;
  address: string;
  note: string;
}

export type MaterialCategory = 'profil' | 'stub' | 'zavrsetak' | 'montaza' | 'okov' | 'automatika' | 'ostalo' | 'staklo' | 'panel';
export type MaterialUnit = 'm' | 'kom' | 'set' | 'm2' | 'kg';
export type MaterialMassUnit = 'kg/m' | 'kg/m²' | 'kg/kom';

export interface Material {
  id: string;
  sku: string;
  name: string;
  category: MaterialCategory;
  unit: MaterialUnit;
  /** Izabrana jedinica prikaza/unosa cene; unit i unitPrice ostaju osnova količina i obračuna projekta. */
  priceUnit?: MaterialUnit;
  /** Poznate mere cele prodajne jedinice, nezavisno od preseka profila. */
  stockLengthM?: number;
  pieceAreaM2?: number;
  piecesPerSet?: number;
  /** Stara nelogična jedinica nije omogućavala pouzdano preračunavanje cene. */
  unitCorrection?: { from: MaterialUnit; to: MaterialUnit; originalPrice: number };
  /** Jedinična cena u RSD (neto ili bruto, prema podešavanju) */
  unitPrice: number;
  /** cena pre poslednje izmene u kalkulaciji (za dugme „Vrati staru cenu“) */
  prevUnitPrice?: number;
  wastePercent: number;
  demo: boolean;
  /**
   * Debljina zida profila (mm) kad se razlikuje od kataloške: menja presek profila (npr. U profil 60 mm ima unutrašnji otvor
   * 56 mm sa zidom 2 mm, a 54 mm sa zidom 3 mm). Bez vrednosti važi debljina iz cenovnika / naziva.
   */
  wallMm?: number;
  /** ručno izmenjene mere preseka (A, B, otvor, širina …) kad se razlikuju od cenovnika i naziva; ključevi zavise od oblika */
  dims?: Record<string, number>;
  /** masa po metru (kg/m) iz deklaracije profila; bez vrednosti masa se ne računa (prikazuje se kao nepoznata) */
  kgPerM?: number;
  /** Masa materijala nezavisno od prodajne jedinice i dužine šipke; čuva se bez zaokruživanja. */
  mass?: number;
  massUnit?: MaterialMassUnit;
  massSource?: 'manual' | 'catalog' | 'calculated' | 'estimated';
  massReference?: string;
  /** Mere za koje važi kataloška/izračunata masa (za proveru posle izmene preseka). */
  massBasis?: string;
  /** ručno nacrtan poprečni presek (dugme „Nacrtaj element“): ima prednost nad presekom iz šifre i naziva */
  drawn?: DrawnSection;
  /** materijal za ograde za terase (stubovi, rukohvati, prečke, staklo i okov): nudi se samo u crtanju ograda za terase */
  terrace?: boolean;
}

/** Vrsta nacrtanog preseka (određuje grupu u spiskovima; „u“ se ponaša kao bočna U vođica). */
export type DrawnKind = 'u' | 'c' | 'l' | 'z' | 'kv' | 'traka' | 'ostalo';

/**
 * Ručno nacrtan presek profila: linija zida (sredina zida, mm, y nagore) i debljina zida. Otvorena linija daje profil sa
 * krakovima (U, C, L, Z, traka), zatvorena daje cev. Presek se crta po toj liniji, debljine zida.
 */
export interface DrawnSection {
  kind: DrawnKind;
  pts: [number, number][];
  wall: number;
  closed: boolean;
  /** presek snimljen sa slike: gotovi poligoni (mm, y nagore) umesto linije zida; `pts` je tada prazno, a `wall` okvirna debljina */
  polys?: DrawnPolygon[];
}

/** Poligon preseka: spoljna ivica i otvori (mm). */
export interface DrawnPolygon { outline: [number, number][]; holes: [number, number][][] }

/** Stavka magacina: komadi jednog materijala iste dužine. */
export interface StockItem {
  id: string;
  materialId: string;
  /** dužina komada (mm); cela šipka ili ostatak */
  lengthMm: number;
  qty: number;
  note?: string;
}

/** Ostatak materijala koji poslovođa želi da se prvo iskoristi u krojnoj listi projekta. */
export interface Offcut {
  materialId: string;
  lengthMm: number;
  qty: number;
  /**
   * komad uzet iz magacina: ID stavke magacina. Dok projekat nije „U izradi“ komad je rezervisan (drugi projekti ga ne nude),
   * a pri prelasku u „U izradi“ se skida sa stanja. Bez vrednosti = ručno unet komad, magacin se ne dira.
   */
  stockId?: string;
}

/** Knjiženje projekta u magacin: ostaci dodati na stanje i ostaci uzeti sa stanja. */
export interface StockBookingRecord {
  at: string;
  added: Offcut[];
  removed: Offcut[];
}

export interface AppSettings {
  /** jedna cena po kilogramu za čelične cevi (i po izboru U profile): cene tih materijala se računaju iz nje i mase; bez vrednosti cene su ručne */
  kgPrice?: import('../pricing/kgPrice').KgPrice | null;
  /** pet boja za brzi izbor u svim poljima za boju (strana karta boja ih menja); bez vrednosti važe podrazumevane */
  favoriteColors?: string[];
  /** napredni prikaz dužina: fiksna ukupna dužina, modularna dužina (osa–osa), zbir svetlih otvora i položaji stubova */
  advancedLengths?: boolean;
  /** tab Simulacija (ograda na fotografiji); bez vrednosti = uključeno */
  photoSimEnabled?: boolean;
  /** izmenjene specifikacije modela (delovi sa formulama); model bez zapisa koristi podrazumevanu */
  modelSpecs?: Record<string, import('./spec').SpecPart[]>;
  /** ručno nacrtani modeli ograda i kapija (strana Modeli ograda → Napravi model) */
  customModels?: import('./custom').CustomModel[];
  /** Dvorišni modeli označeni za upotrebu i na terasama (izvorni modeli ostaju dvorišni). */
  terraceModelIds?: string[];
  /** modeli iz kataloga (ograde i osnovne kapije) koje je korisnik obrisao; „Vrati obrisane modele“ ih vraća */
  hiddenModels?: string[];
  /** obaveštenja (specifikacije sa terena) pristigla do ovog trenutka (ISO) su obrisana u Ogradama; u Stolariji ostaju */
  notificationsClearedAt?: string;
  /** korisnički šabloni kliznih kapija (sklop sa merama, smerom i stanjem potvrde) */
  /** šabloni stubova (tip, presek, mere, montaža, boja, kape) za izbor u panelu stuba */
  postTemplates?: PostTemplate[];
  /** sopstveni okovi radionice (šarke, brave, kolica …) za izbor u merama kapije */
  gateHardware?: import('../gates/design').GateHardware[];
  /** sopstveni profili radionice za ram, noseći profil i rep kapije */
  gateProfiles?: import('../gates/design').GateProfile[];
  companyName: string;
  /** podaci firme za zaglavlja dokumenata (krojna lista); prazna polja se ne prikazuju */
  companyInfo?: { address?: string; phone?: string; email?: string; pib?: string };
  /** nabavna dužina šipke i širina reza testere za krojnu listu (mm); bez vrednosti važi 6000 / 3 */
  cutting?: {
    stockMm: number; kerfMm: number; /** štednja materijala: kosi rezovi se dele (jedan rez za dva komada) */ saveMaterial?: boolean;
    /** najkraći ostatak cevi (mm) koji se posle sečenja čuva u magacinu; kraći je otpad. Bez vrednosti važi 500 */
    minKeepMm?: number;
  };
  /** magacin: materijal na stanju (cele šipke i ostaci) */
  stock?: StockItem[];
  /** stari spisak proknjiženih projekata (bez zapisa šta je knjiženo): ti projekti se ne knjiže ponovo, ali se ni ne mogu povući */
  stockBooked?: string[];
  /** šta je koji projekat proknjižio u magacin (pri prelasku u „U izradi“ / „Završeno“); briše se kad se knjiženje povuče */
  stockBookings?: Record<string, StockBookingRecord>;
  currency: string;
  currencyRateToEur: number;
  userName: string;
  pricing: PricingSettings;
}
