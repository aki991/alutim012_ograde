import { useFrame } from '@react-three/fiber';
import { Suspense, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { LaidOutItem } from '../../../domain/geometry/layout';
import { mmToScene as s } from '../../../domain/geometry/gates';
import type { Gate } from '../../../domain/models/types';
import { colorHex } from '../../../domain/models/catalog';
import { dimOf } from '../../../domain/gates/slidingParts';
import { guideOverhangOf } from '../../../domain/gates/slidingAssembly';
import { leafHeightOf, placeSliding } from '../../../domain/gates/slidingLayout';
import { panelPoses, railPath, railPoints, radiusOf } from '../../../domain/gates/radiusGate';
import { isTubesModel } from '../../../domain/models/tubes';
import { customPartsFor, isCustomModel } from '../../../domain/models/customRegistry';
import { zExtent, zExtentTop } from '../../../domain/models/custom';
import { SlidingParts3D } from '../../gates/SlidingParts3D';
import { useViewStore } from '../../../store/useViewStore';
import { GlbBoundary, GlbLeaf } from './GlbLeaf';
import { PanelBody } from './PanelBody';
import { boxGeometry, darkMaterial, steelMaterial } from './materials';

/** delovi krila iz modela, i delovi koje radijus kapija crta sama (po platnu): ne crtaju se iz sklopa */
const SKIP_MOVING = ['frame', 'channels', 'infill', 'wheels', 'hinges', 'rack', 'rackMounts'];
const SKIP_FIXED = ['frame', 'channels', 'infill', 'rail', 'stop'];
const SLIDE_Z_MIN = 0.075;
const ease = (o: number) => o * o * (3 - 2 * o);
const railMaterial = new THREE.MeshStandardMaterial({ color: '#737e8a', roughness: 0.45, metalness: 0.7 });
const hingeMaterial = new THREE.MeshStandardMaterial({ color: '#08786a', roughness: 0.35, metalness: 0.7 });
const rackMaterial = new THREE.MeshStandardMaterial({ color: '#b75321', roughness: 0.4, metalness: 0.6 });
const hingeFractions = (n: number): number[] => (n <= 1 ? [0.5] : Array.from({ length: n }, (_, j) => 0.14 + (0.72 * j) / (n - 1)));

/**
 * Radijus klizna kapija u 3D prikazu: platna (svako je model ograde širine platna) idu po šini i redom skreću na luk ka dvorištu.
 * Svako platno ima svoja dva točkića; šarke su između platana i idu sa platnom. Šina (pravi deo, luk, produžetak), vođica, prihvatnik
 * i motor stoje. Otvaranje (0–1) dolazi iz istog stanja kao kod ostalih kapija (dugme „Otvori“ u 3D prikazu).
 *
 * Svako platno se crta u svom zatvorenom položaju, a grupa platna ga premešta na trenutno mesto: pomeraj do prednje ivice na šini i
 * okret oko uspravne ose za ugao platna. Zatvoreno je ta grupa bez pomeraja.
 */
export function RadiusGateMesh({ gate, li, postWidthMm = 0 }: { gate: Gate; li: LaidOutItem; showZones: boolean; postWidthMm?: number }) {
  const spec = gate.sliding!;
  const radius = spec.radius!;
  const sl = useMemo(() => placeSliding(gate, li), [gate, li.clearStart, li.clearEnd, li.clearWidth]); // eslint-disable-line react-hooks/exhaustive-deps
  const res = sl!.res;
  const rp = res.radiusPanels!;
  const rail = res.radiusRail!;
  const X = sl!.X;
  const W = res.W;
  const fh = res.frameHeight;
  const fbMm = spec.frameBottomY;
  const leafH = leafHeightOf(gate);
  const hwHex = colorHex(gate.color);
  const dir = gate.opening === 'right' ? 1 : -1;
  const D = (k: string): number => dimOf(spec, k, fh, W) ?? 0;

  // debljina platna (nacrtan model) po Z: krilo klizi iza stubova, sa strane dvorišta, kao kod klizne kapije
  const leafZ = useMemo(() => {
    if (!isCustomModel(gate.infillModelId)) return null;
    const ps = customPartsFor(gate.infillModelId, rp.width, leafH, hwHex);
    const all = zExtent(ps); if (!all) return null;
    const top = zExtentTop(ps, leafH) ?? all;
    return { depth: all.depth, guideHalf: top.depth / 2, guideOff: top.mid - all.mid };
  }, [gate.infillModelId, rp.width, leafH, hwHex]);
  const LEAF_HALF = leafZ ? Math.max(15, leafZ.depth / 2) : 25;
  const guideProps = leafZ ? { guideHalf: leafZ.guideHalf, guideOff: leafZ.guideOff } : {};
  const rollerMm = D('guide.rollerD') || 36;
  const slideMag = Math.max(SLIDE_Z_MIN, (postWidthMm / 2 + rollerMm + 14 + LEAF_HALF) / 1000);
  const slideZ = -slideMag;
  const postFaceMm = postWidthMm / 2 - slideMag * 1000;
  const postC = W - guideOverhangOf(spec);
  const postX: [number, number] = [postC - postWidthMm / 2, postC + postWidthMm / 2];

  const path = useMemo(() => railPath(radius, W, res.at('railStart')), [radius, W, res]);
  const T = res.spec.travel;
  const outer = useRef<(THREE.Group | null)[]>([]);
  const apply = (open: number) => {
    const poses = panelPoses(radius, W, path, ease(Math.min(1, Math.max(0, open))) * T);
    poses.forEach((p, i) => {
      const g = outer.current[i];
      if (!g) return;
      g.position.set(s(X(p.front.x)), 0, slideZ - s(p.front.z));
      g.rotation.y = dir * Math.atan2(p.dir.z, p.dir.x);
    });
  };
  useLayoutEffect(() => { apply(useViewStore.getState().gateOpen[gate.id] ?? 0); });
  const last = useRef(-1);
  useFrame(() => {
    const o = useViewStore.getState().gateOpen[gate.id] ?? 0;
    if (o !== last.current) { last.current = o; apply(o); }
  });

  // šina: pravi deo i luk (ka dvorištu je −Z), kao niz kratkih komada
  const railTop = D('rail.h') || 20;
  const railSegs = useMemo(() => {
    const pts = railPoints(rail, 50).map((q) => ({ x: X(q.x), z: -q.z }));
    return pts.slice(1).map((b, i) => {
      const a = pts[i];
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      return { cx: (a.x + b.x) / 2, cz: (a.z + b.z) / 2, len, rot: Math.atan2(-(b.z - a.z), b.x - a.x) };
    }).filter((q) => q.len > 0.5);
  }, [rail, X]);
  const endPt = useMemo(() => { const p = railPoints(rail, 50); return p[p.length - 1]; }, [rail]);

  const wr = spec.wheelDiameter / 2;
  const bracketW = D('wheel.bracket') || 90;
  const hd = D('hinge.d') || 22; const hh = D('hinge.h') || 110;
  const gap = radiusOf(radius, W).gapMm;
  const motor = spec.actuation === 'motor';
  const rackY = fbMm + D('rack.y'); const rackH = D('rack.h') || 30;
  const rackZ = slideZ - s(LEAF_HALF + 30);
  const custom = isTubesModel(gate.infillModelId) || isCustomModel(gate.infillModelId);

  const body = (w: number) => {
    const fallback = <PanelBody modelId={gate.infillModelId} widthMm={w} heightMm={leafH} params={gate.params} color={gate.color} centerZ />;
    return custom ? fallback : (
      <GlbBoundary fallback={fallback}>
        <Suspense fallback={fallback}>
          <GlbLeaf modelId={gate.infillModelId} gateType="sliding" extendDir={1} slideDir={dir} widthMm={w} heightMm={leafH} color={gate.color} />
        </Suspense>
      </GlbBoundary>
    );
  };

  return (
    <group name={`gate-${gate.id}`} userData={{ radius: true }}>
      {rp.starts.map((a, i) => {
        const w = rp.width;
        return (
          <group key={i} name={`radius-panel-${i}`} ref={(g) => { outer.current[i] = g; }} position={[s(X(a)), 0, slideZ]}>
            <group position={[-s(X(a)), 0, -slideZ]}>
              <group position={[s(X(a + w / 2)), s(fbMm), slideZ]}>{body(w)}</group>
              {/* dva točkića sa nosačima na svakom platnu */}
              {[a + rp.inset, a + w - rp.inset].map((x) => (
                <group key={x} position={[s(X(x)), 0, slideZ]}>
                  <mesh position={[0, s(railTop + wr), 0]} rotation={[Math.PI / 2, 0, 0]} material={darkMaterial} castShadow>
                    <cylinderGeometry args={[s(wr), s(wr), s(30), 20]} />
                  </mesh>
                  <mesh geometry={boxGeometry} material={steelMaterial} position={[0, s(railTop + wr + Math.max(0, fbMm - railTop - wr) / 2), 0]} scale={[s(bracketW), s(Math.max(4, fbMm - railTop - wr)), s(36)]} castShadow />
                </group>
              ))}
              {/* šarke prema sledećem platnu (idu sa ovim platnom) */}
              {i < rp.starts.length - 1 && hingeFractions(rp.hinges).map((f) => (
                <group key={f} position={[s(X(a + w + gap / 2)), s(fbMm + fh * f), slideZ]}>
                  <mesh material={hingeMaterial} castShadow><cylinderGeometry args={[s(hd / 2), s(hd / 2), s(hh), 14]} /></mesh>
                  <mesh geometry={boxGeometry} material={hingeMaterial} scale={[s(gap + 70), s(hh * 0.55), s(6)]} position={[0, 0, -s(LEAF_HALF + 3)]} castShadow />
                </group>
              ))}
              {/* zupčasta letva po platnu */}
              {motor && <mesh geometry={boxGeometry} material={rackMaterial} position={[s(X(a + w / 2)), s(rackY + rackH / 2), rackZ]} scale={[s(Math.max(10, w - 20)), s(rackH), s(20)]} castShadow />}
              {/* ručka i zasun su na prvom platnu */}
              {i === 0 && (
                <group position={[0, 0, slideZ]} scale={0.001}>
                  <SlidingParts3D components={res.components} moving mapX={X} hex={hwHex} skip={SKIP_MOVING} postFace={postFaceMm} leafHalf={LEAF_HALF} {...guideProps} postX={postX} />
                </group>
              )}
            </group>
          </group>
        );
      })}

      {/* šina: pravi deo, luk i produžetak; graničnik na kraju šine */}
      <group name="radius-rail" position={[0, 0, slideZ]} scale={0.001}>
        {railSegs.map((q, k) => <mesh key={k} geometry={boxGeometry} material={railMaterial} position={[q.cx, railTop / 2, q.cz]} rotation={[0, q.rot, 0]} scale={[q.len + 2, railTop, 40]} receiveShadow />)}
        {endPt && <mesh geometry={boxGeometry} material={darkMaterial} position={[X(endPt.x), D('stop.h') / 2 || 60, -endPt.z]} scale={[60, D('stop.h') || 120, 60]} castShadow />}
      </group>

      {/* fiksni okov: vođica, prihvatnik, pločica zasuna, motor */}
      <group position={[0, 0, slideZ]} scale={0.001}>
        <SlidingParts3D components={res.components} moving={false} mapX={X} hex={hwHex} skip={SKIP_FIXED} postFace={postFaceMm} leafHalf={LEAF_HALF} {...guideProps} postX={postX} />
      </group>
    </group>
  );
}
