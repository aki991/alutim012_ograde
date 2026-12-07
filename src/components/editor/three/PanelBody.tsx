import { isTubesModel } from '../../../domain/models/tubes';
import { terracePostId } from '../../../domain/geometry/terracePosts';
import { TubesWithRam } from './TubesPanel';
import { customLiftOf, customPartsFor } from '../../../domain/models/customRegistry';
import { partBounds, zBody } from '../../../domain/models/custom';
import { PartMesh } from '../../designer/Designer3D';
import { materialKey } from '../../../domain/models/materialShape';
import { useTexture } from '@react-three/drei';
import { Suspense, useLayoutEffect, useMemo } from 'react';
import * as THREE from 'three';
import { computeInfill, panelRepeat, type InfillBar } from '../../../domain/geometry/infill';
import { mmToScene as s } from '../../../domain/geometry/gates';
import { MODEL_IMAGES } from '../../../assets/models';
import { PANEL_IMAGES } from '../../../assets/panels';
import { colorHex, FENCE_MODELS, panelArt, panelTiles, railArt, railBands, rodCountFor } from '../../../domain/models/catalog';
import type { FenceModelId, FenceParams } from '../../../domain/models/types';
import { Instances } from './Instances';
import { LouverPanel } from './LouverPanel';
import { boxGeometry, darkMaterial, glassMaterial, metalMaterial, steelMaterial } from './materials';

export interface PanelProps {
  itemId?: string;
  selectedPostId?: string | null;
  modelId: FenceModelId;
  widthMm: number;
  heightMm: number;
  params: FenceParams;
  color: string;
  /** razmak osa susednih stubova (mm); potreban za ograde sa rukohvatom čiji su stubovi deo slike */
  axisWidthMm?: number;
  /** levi stub je zajednički sa prethodnim poljem i već je nacrtan */
  skipLeftPost?: boolean;
  skipRightPost?: boolean;
  /** ručno nacrtan model: sredina dubine (Z) se postavlja u ravan polja (klizno krilo, uz koje stoji okov) */
  centerZ?: boolean;
}

const FRAME_DEPTH = 0.04;
const BAR_DEPTH = 0.03;

const rodGeometry = (() => {
  const g = new THREE.CylinderGeometry(0.5, 0.5, 1, 20);
  g.rotateZ(Math.PI / 2); // osa duž X: okrugla prečka
  return g;
})();

const cylinderGeometry = (() => {
  const g = new THREE.CylinderGeometry(0.5, 0.5, 1, 24);
  g.rotateX(Math.PI / 2); // osa duž Z: kružni presek gleda ka posmatraču
  return g;
})();

function Box({ pos, size, mat }: { pos: [number, number, number]; size: [number, number, number]; mat: THREE.Material }) {
  return <mesh position={pos} scale={size} geometry={boxGeometry} material={mat} castShadow receiveShadow />;
}

/** Polje po slici modela (ista slika kao u katalogu i 2D prikazu): ravna ploča sa providnim razmacima. */
function ArtPanel({ url, widthMm, heightMm, tiles, repeat }: { url: string; widthMm: number; heightMm: number; tiles: number; repeat?: { n: number; periodMm: number; remMm: number; v0: number; v1: number } | null }) {
  const base = useTexture(url);
  const tex = useMemo(() => {
    const t = base.clone();
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = THREE.RepeatWrapping;
    if (repeat) {
      // jedan period letvica (isečak slike) po redu; redovi stalne debljine, veća visina = više redova
      t.repeat.set(1, repeat.v1 - repeat.v0);
      t.offset.set(0, 1 - repeat.v1);
    } else t.repeat.set(tiles, 1);
    t.anisotropy = 8;
    t.needsUpdate = true;
    return t;
  }, [base, tiles, repeat]);
  useLayoutEffect(() => () => tex.dispose(), [tex]);
  const partTex = useMemo(() => {
    if (!repeat || repeat.remMm <= 1) return null;
    const t = base.clone();
    t.colorSpace = THREE.SRGBColorSpace;
    const dv = (repeat.v1 - repeat.v0) * (repeat.remMm / repeat.periodMm);
    t.repeat.set(1, dv);
    t.offset.set(0, 1 - repeat.v1);
    t.anisotropy = 8;
    t.needsUpdate = true;
    return t;
  }, [base, repeat]);
  useLayoutEffect(() => () => partTex?.dispose(), [partTex]);
  if (repeat) {
    return (
      <group>
        {Array.from({ length: repeat.n }, (_, i) => (
          <mesh key={i} position={[0, s(i * repeat.periodMm + repeat.periodMm / 2), 0]} castShadow>
            <planeGeometry args={[s(widthMm), s(repeat.periodMm) + 0.0006]} />
            <meshBasicMaterial map={tex} alphaTest={0.5} side={THREE.DoubleSide} toneMapped={false} />
          </mesh>
        ))}
        {partTex && (
          <mesh position={[0, s(repeat.n * repeat.periodMm + repeat.remMm / 2), 0]} castShadow>
            <planeGeometry args={[s(widthMm), s(repeat.remMm)]} />
            <meshBasicMaterial map={partTex} alphaTest={0.5} side={THREE.DoubleSide} toneMapped={false} />
          </mesh>
        )}
      </group>
    );
  }
  return (
    <mesh position={[0, s(heightMm) / 2, 0]} castShadow>
      <planeGeometry args={[s(widthMm), s(heightMm)]} />
      <meshBasicMaterial map={tex} alphaTest={0.5} side={THREE.DoubleSide} toneMapped={false} />
    </mesh>
  );
}

/** Ograda sa rukohvatom: slika modela u tri dela (stub sa stezaljkama, razvučeni srednji deo, stub), isto kao u 2D. */
function RailArtPanel({ url, rail, axisWidthMm, heightMm, rodCount, skipLeftPost, skipRightPost }: { url: string; rail: NonNullable<ReturnType<typeof railArt>>; axisWidthMm: number; heightMm: number; rodCount?: number; skipLeftPost?: boolean; skipRightPost?: boolean }) {
  const base = useTexture(url);
  const parts = useMemo(() => {
    // samo polje između stubova (osa–osa) kao slika; stubovi sa stezaljkama su prava 3D geometrija (vide se iz svih pravaca)
    const def = { u0: rail.cL + (skipLeftPost ? rail.a : 0), u1: rail.cR - (skipRightPost ? rail.a : 0), cx: 0, w: axisWidthMm };
    // trake odozgo naniže (visine u mm); bez traka celu sliku čini jedna traka
    const bands = (rodCount ? railBands(rail, heightMm, rodCount) : null) ?? [{ v0: rail.top ?? 0, v1: rail.imgH, hMm: heightMm }];
    let top = heightMm;
    const rows = bands.map((b) => { const r = { ...b, cy: top - b.hMm / 2 }; top -= b.hMm; return r; });
    return rows.map((b) => {
      const t = base.clone();
      t.colorSpace = THREE.SRGBColorSpace;
      t.repeat.set((def.u1 - def.u0) / rail.imgW, (b.v1 - b.v0) / rail.imgH);
      t.offset.set(def.u0 / rail.imgW, 1 - b.v1 / rail.imgH);
      t.anisotropy = 8;
      t.needsUpdate = true;
      return { cx: def.cx, w: def.w, cy: b.cy, h: b.hMm, tex: t };
    });
  }, [base, rail, axisWidthMm, rodCount, heightMm, skipLeftPost, skipRightPost]);
  useLayoutEffect(() => () => parts.forEach((p) => p.tex.dispose()), [parts]);
  return (
    <group>
      {parts.map((p, i) => (
        <mesh key={i} position={[s(p.cx), s(p.cy), 0]} castShadow>
          <planeGeometry args={[s(p.w), s(p.h)]} />
          <meshBasicMaterial map={p.tex} alphaTest={0.5} side={THREE.DoubleSide} toneMapped={false} />
        </mesh>
      ))}
    </group>
  );
}

/** Ram + ispuna jednog polja, centrirano u x, od y=0 (tlo) do y=visina. Koristi se za ogradu i krila kapija. */
export function PanelBody(props: PanelProps) {
  // ručno nacrtan model: isti delovi kao na crtežu (profili izvučeni iz preseka), razvučeni na veličinu polja
  if (FENCE_MODELS[props.modelId].style === 'custom') {
    // razmak od poda: ispuna se podiže, a visina crteža se smanjuje za toliko
    const up = Math.min(Math.max(0, props.params.liftMm ?? customLiftOf(props.modelId)), Math.max(0, props.heightMm - 100));
    const resolved = customPartsFor(props.modelId, props.widthMm, props.heightMm - up, colorHex(props.color), props.params.slats, up);
    const zMid = props.centerZ ? zBody(resolved)?.mid ?? 0 : 0; // klizno krilo: sredina tela krila (Γ vođica lučne kapije ne pomera okov)
    return (
      <group position={[-s(props.widthMm) / 2, s(up), -s(zMid)]} scale={s(1)}>
        {resolved.map((r) => {
          const b = partBounds(r.part, r.shape);
          const mesh = <group key={r.part.id}><PartMesh part={r.part} shape={r.shape} hex={r.hex} materialKey={r.material ? materialKey(r.material) : 'x'} selected={!!props.itemId && r.part.terracePostKey !== undefined && props.selectedPostId === terracePostId(props.itemId, r.part.terracePostKey)} />
            {props.itemId && r.part.terracePostKey !== undefined && <mesh geometry={boxGeometry} position={[(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, r.part.z]} scale={[b.x1 - b.x0, b.y1 - b.y0, Math.max(40, b.x1 - b.x0)]}
              userData={{ pickKind: 'post', pickId: terracePostId(props.itemId, r.part.terracePostKey) }}><meshBasicMaterial visible={false} /></mesh>}
          </group>;
          const t = r.part.unshearTan;
          // stepenište: flanša leži ravno na gazištu (poništava iskošenje polja)
          return t ? <group key={r.part.id} matrixAutoUpdate={false} matrix={new THREE.Matrix4().set(1, 0, 0, 0, -t, 1, 0, t * r.part.x, 0, 0, 1, 0, 0, 0, 0, 1)}>{mesh}</group> : mesh;
        })}
      </group>
    );
  }
  // model 08: stvarni profili (letvice 80 × 20, U vođice 60 × 28) umesto slike
  if (props.modelId === 'louver_light') return <LouverPanel {...props} />;
  // uske horizontalne letvice: kvadratne cevi u bočnim U profilima (stvarne dimenzije)
  if (isTubesModel(props.modelId)) return <TubesWithRam {...props} />;
  const rail = railArt(props.modelId, props.color);
  if (rail && MODEL_IMAGES[rail.id] && props.axisWidthMm) {
    return (
      <Suspense fallback={<ParamPanel {...props} />}>
        <RailArtPanel url={MODEL_IMAGES[rail.id]} rail={rail} axisWidthMm={props.axisWidthMm} heightMm={props.heightMm} rodCount={rodCountFor(props.modelId, props.params, props.heightMm) ?? undefined} skipLeftPost={props.skipLeftPost} skipRightPost={props.skipRightPost} />
      </Suspense>
    );
  }
  const art = panelArt(props.modelId, props.color);
  if (art && PANEL_IMAGES[art.id]) {
    return (
      <Suspense fallback={<ParamPanel {...props} />}>
        <ArtPanel url={PANEL_IMAGES[art.id]} widthMm={props.widthMm} heightMm={props.heightMm} tiles={panelTiles(art, props.widthMm, props.heightMm)} repeat={panelRepeat(props.modelId, art, props.heightMm, props.params)} />
      </Suspense>
    );
  }
  return <ParamPanel {...props} />;
}

/** Parametarski ram + ispuna (kad boja nije boja modela ili slika nije dostupna). */
function ParamPanel({ modelId, widthMm, heightMm, params, color }: PanelProps) {
  const hex = colorHex(color);
  const mat = metalMaterial(hex);
  const def = FENCE_MODELS[modelId];
  const geo = useMemo(() => computeInfill(modelId, widthMm, heightMm, params.frameMm, params.barSizeMm, params.gapMm, params.barCount), [modelId, widthMm, heightMm, params.frameMm, params.barSizeMm, params.gapMm, params.barCount]);
  const w = s(widthMm);
  const h = s(heightMm);
  const f = s(geo.frame);
  const louver = def.style === 'louver';
  const tilt = louver ? -0.6 : 0;

  const groups = useMemo(() => {
    const solid: InfillBar[] = [];
    const accent: InfillBar[] = [];
    const rails: InfillBar[] = [];
    const caps: InfillBar[] = [];
    for (const b of geo.bars) {
      if (b.tone === 'accent') accent.push(b);
      else if (b.tone === 'rail') rails.push(b);
      else {
        if (b.round) {
          const r = Math.min(b.w / 2, b.h);
          solid.push({ ...b, y: b.y + r, h: b.h - r });
          caps.push({ ...b, h: r * 2 });
        } else solid.push(b);
      }
    }
    return { solid, accent, rails, caps };
  }, [geo]);

  const place = (b: InfillBar, depth: number, z: number, m: THREE.Matrix4, rotX = 0) => {
    const cx = s(b.x + b.w / 2) - w / 2;
    const cy = h - s(b.y + b.h / 2);
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rotX, 0, 0));
    m.compose(new THREE.Vector3(cx, cy, z), q, new THREE.Vector3(s(b.w), s(b.h), depth));
  };
  const picket = def.style === 'picket';

  return (
    <group>
      {/* ram (modeli sa rukohvatom nemaju ram) */}
      {f > 0.001 && (
        <>
          <Box pos={[0, h - f / 2, 0]} size={[w, f, FRAME_DEPTH]} mat={mat} />
          <Box pos={[0, f / 2, 0]} size={[w, f, FRAME_DEPTH]} mat={mat} />
          <Box pos={[-(w / 2 - f / 2), h / 2, 0]} size={[f, h - 2 * f, FRAME_DEPTH]} mat={mat} />
          <Box pos={[w / 2 - f / 2, h / 2, 0]} size={[f, h - 2 * f, FRAME_DEPTH]} mat={mat} />
        </>
      )}

      <Instances count={groups.rails.length} mat={def.style === 'rods' || def.style === 'glass_rail' ? metalMaterial(hex) : mat}
        build={(i, m) => place(groups.rails[i], def.style === 'rods' || def.style === 'glass_rail' ? 0.05 : 0.026, picket ? -0.022 : 0, m)} />
      {def.style === 'rods' ? (
        <>
          <Instances count={groups.solid.length} mat={mat} geometry={rodGeometry}
            build={(i, m) => { const b = groups.solid[i]; m.compose(new THREE.Vector3(s(b.x + b.w / 2) - w / 2, h - s(b.y + b.h / 2), 0), new THREE.Quaternion(), new THREE.Vector3(s(b.w), s(b.h), s(b.h))); }} />
          <Instances count={groups.solid.length * 2} mat={darkMaterial}
            build={(i, m) => { const b = groups.solid[i >> 1]; const cw = Math.max(0.05, s(b.h) * 3); const sx = i & 1 ? 1 : -1; m.compose(new THREE.Vector3(s(b.x + b.w / 2) - w / 2 + sx * (s(b.w) / 2 - cw / 2), h - s(b.y + b.h / 2), 0), new THREE.Quaternion(), new THREE.Vector3(cw, s(b.h) * 2.4, s(b.h) * 2.4)); }} />
        </>
      ) : (
        <Instances count={groups.solid.length} mat={mat}
          build={(i, m) => place(groups.solid[i], louver ? 0.07 : BAR_DEPTH, 0, m, tilt)} />
      )}
      <Instances count={groups.caps.length} mat={mat} geometry={cylinderGeometry}
        build={(i, m) => {
          const b = groups.caps[i];
          const d = s(b.w);
          m.compose(new THREE.Vector3(s(b.x + b.w / 2) - w / 2, h - s(b.y + b.w / 2), 0), new THREE.Quaternion(), new THREE.Vector3(d, d, BAR_DEPTH));
        }} />
      <Instances count={groups.accent.length} mat={steelMaterial}
        build={(i, m) => place(groups.accent[i], BAR_DEPTH + 0.006, 0.004, m)} />

      {geo.glass && (
        <>
          <mesh position={[s(geo.glass.x + geo.glass.w / 2) - w / 2, h - s(geo.glass.y + geo.glass.h / 2), 0]} scale={[s(geo.glass.w), s(geo.glass.h), 0.012]} geometry={boxGeometry} material={glassMaterial} renderOrder={2} />
          {[0.2, 0.85].flatMap((t) => [-1, 1].map((sx) => (
            <Box key={`${t}${sx}`} pos={[sx * (w / 2 - f - 0.015), h - s(geo.glass!.y + geo.glass!.h * (1 - t)), 0.012]} size={[0.05, 0.05, 0.03]} mat={steelMaterial} />
          )))}
        </>
      )}
    </group>
  );
}
