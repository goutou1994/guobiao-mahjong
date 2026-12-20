import * as THREE from 'three';
import {
  hexColorToNumber,
  type ThemeVfxConfig,
  type VfxActor,
  type VfxEase,
  type VfxVec3,
} from '@mahjong/shared';
import type { DiscardVfxInstance } from './DiscardVfxFactory';

export type VfxImageResolver = (svg?: string, svgRef?: string) => HTMLImageElement | null;

let starGeoShared: THREE.ExtrudeGeometry | null = null;

function getSharedStarGeometry(): THREE.ExtrudeGeometry {
  if (starGeoShared) return starGeoShared;
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? 0.5 : 0.23;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) s.moveTo(x, y);
    else s.lineTo(x, y);
  }
  s.closePath();
  starGeoShared = new THREE.ExtrudeGeometry(s, {
    depth: 0.14,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.03,
    bevelSegments: 2,
  });
  starGeoShared.center();
  return starGeoShared;
}

function imageToCanvasTexture(img: HTMLImageElement, size = 256): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const iw = img.naturalWidth || 1;
  const ih = img.naturalHeight || 1;
  const scale = Math.min((size * 0.92) / iw, (size * 0.92) / ih);
  const dw = iw * scale;
  const dh = ih * scale;
  ctx.drawImage(img, (size - dw) / 2, (size - dh) / 2, dw, dh);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function applyEase(t: number, ease: VfxEase = 'linear'): number {
  const x = Math.max(0, Math.min(1, t));
  switch (ease) {
    case 'easeOut':
      return 1 - Math.pow(1 - x, 3);
    case 'easeIn':
      return x * x * x;
    case 'easeInOut':
      return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
    case 'bounce': {
      const n1 = 7.5625;
      const d1 = 2.75;
      if (x < 1 / d1) return n1 * x * x;
      if (x < 2 / d1) {
        const y = x - 1.5 / d1;
        return n1 * y * y + 0.75;
      }
      if (x < 2.5 / d1) {
        const y = x - 2.25 / d1;
        return n1 * y * y + 0.9375;
      }
      const y = x - 2.625 / d1;
      return n1 * y * y + 0.984375;
    }
    case 'pulse':
      return Math.sin(x * Math.PI);
    default:
      return x;
  }
}

function toVec3Scale(s: number | VfxVec3 | undefined, fallback: VfxVec3 = [1, 1, 1]): VfxVec3 {
  if (typeof s === 'number') return [s, s, s];
  if (Array.isArray(s)) return s;
  return fallback;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpVec3(a: VfxVec3, b: VfxVec3, t: number): VfxVec3 {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
}

interface SampledTransform {
  pos: VfxVec3;
  rot: VfxVec3;
  scale: VfxVec3;
  opacity: number;
}

function sampleActorTransform(actor: VfxActor, rawT: number): SampledTransform {
  const basePos: VfxVec3 = actor.pos ?? [0, 0, 0];
  const baseRot: VfxVec3 = actor.rot ?? [0, 0, 0];
  const baseScale: VfxVec3 = toVec3Scale(actor.scale, [1, 1, 1]);
  const baseOpacity = actor.opacity ?? 1;

  const kfs = actor.keyframes;
  if (!kfs || kfs.length === 0) {
    return { pos: basePos, rot: baseRot, scale: baseScale, opacity: baseOpacity };
  }

  const ease = actor.ease ?? 'linear';
  if (kfs.length === 1 || rawT <= kfs[0].t) {
    const k = kfs[0];
    return {
      pos: k.pos ?? basePos,
      rot: k.rot ?? baseRot,
      scale: k.scale !== undefined ? toVec3Scale(k.scale) : baseScale,
      opacity: k.opacity ?? baseOpacity,
    };
  }
  const last = kfs[kfs.length - 1];
  if (rawT >= last.t) {
    return {
      pos: last.pos ?? basePos,
      rot: last.rot ?? baseRot,
      scale: last.scale !== undefined ? toVec3Scale(last.scale) : baseScale,
      opacity: last.opacity ?? baseOpacity,
    };
  }

  // Locate surrounding keyframes
  let prev = kfs[0];
  let next = last;
  for (let i = 0; i < kfs.length - 1; i++) {
    if (rawT >= kfs[i].t && rawT <= kfs[i + 1].t) {
      prev = kfs[i];
      next = kfs[i + 1];
      break;
    }
  }

  const span = Math.max(0.0001, next.t - prev.t);
  const localT = applyEase((rawT - prev.t) / span, ease);

  return {
    pos: lerpVec3(prev.pos ?? basePos, next.pos ?? prev.pos ?? basePos, localT),
    rot: lerpVec3(prev.rot ?? baseRot, next.rot ?? prev.rot ?? baseRot, localT),
    scale: lerpVec3(
      prev.scale !== undefined ? toVec3Scale(prev.scale) : baseScale,
      next.scale !== undefined
        ? toVec3Scale(next.scale)
        : prev.scale !== undefined
          ? toVec3Scale(prev.scale)
          : baseScale,
      localT
    ),
    opacity: lerp(prev.opacity ?? baseOpacity, next.opacity ?? prev.opacity ?? baseOpacity, localT),
  };
}

function buildPolylineGroup(
  points: readonly VfxVec3[],
  radius: number,
  mat: THREE.Material,
  geosToDispose: THREE.BufferGeometry[]
): THREE.Group {
  const g = new THREE.Group();
  const up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < points.length - 1; i++) {
    const a = new THREE.Vector3(...points[i]);
    const b = new THREE.Vector3(...points[i + 1]);
    const dir = new THREE.Vector3().subVectors(b, a);
    const len = dir.length();
    if (len < 0.001) continue;
    const geo = new THREE.CylinderGeometry(radius * 0.85, radius, len, 6);
    geosToDispose.push(geo);
    const seg = new THREE.Mesh(geo, mat);
    seg.position.copy(a).addScaledVector(dir, 0.5);
    seg.quaternion.setFromUnitVectors(up, dir.normalize());
    g.add(seg);
  }
  return g;
}

interface ActorRuntimeNode {
  actor: VfxActor;
  obj: THREE.Object3D;
  ownMat?: THREE.Material & { opacity: number };
  children: ActorRuntimeNode[];
}

export function createSceneGraphVfx(
  x: number,
  z: number,
  vfx: ThemeVfxConfig,
  resolveImage: VfxImageResolver
): DiscardVfxInstance {
  const rootGroup = new THREE.Group();
  rootGroup.position.set(x, 0, z);

  const geosToDispose: THREE.BufferGeometry[] = [];
  const matsToDispose: THREE.Material[] = [];
  const texsToDispose: THREE.Texture[] = [];

  const createMaterialForActor = (
    actor: VfxActor,
    tex: THREE.CanvasTexture | null
  ): THREE.Material & { opacity: number } => {
    const isAdditive = actor.blending === 'additive';
    const baseHex = actor.color ? hexColorToNumber(actor.color, 0xffffff) : 0xffffff;
    const isFlatUnlit =
      isAdditive ||
      actor.shape === 'ring' ||
      actor.shape === 'polyline' ||
      (tex !== null && actor.shape === 'plane');

    if (isFlatUnlit) {
      const mat = new THREE.MeshBasicMaterial({
        color: tex ? 0xffffff : baseHex,
        map: tex,
        transparent: true,
        opacity: actor.opacity ?? 1,
        side: THREE.DoubleSide,
        blending: isAdditive ? THREE.AdditiveBlending : THREE.NormalBlending,
        depthWrite: !isAdditive && tex === null,
      });
      matsToDispose.push(mat);
      return mat;
    }

    const emissiveHex = actor.emissive ? hexColorToNumber(actor.emissive, 0x000000) : 0x000000;
    const mat = new THREE.MeshStandardMaterial({
      color: tex ? 0xffffff : baseHex,
      map: tex,
      emissive: new THREE.Color(emissiveHex),
      emissiveIntensity: actor.emissive ? (actor.emissiveIntensity ?? 0.35) : 0,
      metalness: actor.metalness ?? 0.15,
      roughness: actor.roughness ?? 0.32,
      transparent: true,
      opacity: actor.opacity ?? 1,
      side: THREE.DoubleSide,
    });
    matsToDispose.push(mat);
    return mat;
  };

  const buildActor = (actor: VfxActor): ActorRuntimeNode | null => {
    if (actor.shape === 'group') {
      const g = new THREE.Group();
      const childNodes: ActorRuntimeNode[] = [];
      for (const ch of actor.children ?? []) {
        const built = buildActor(ch);
        if (built) {
          g.add(built.obj);
          childNodes.push(built);
        }
      }
      return { actor, obj: g, children: childNodes };
    }

    let tex: THREE.CanvasTexture | null = null;
    if (actor.svg || actor.svgRef) {
      const img = resolveImage(actor.svg, actor.svgRef);
      if (img) {
        tex = imageToCanvasTexture(img, 256);
        texsToDispose.push(tex);
      }
    }

    const mat = createMaterialForActor(actor, tex);
    const s = actor.size ?? [];

    if (actor.shape === 'polyline') {
      const pts = actor.points && actor.points.length >= 2
        ? actor.points
        : [
            [0, 3.2, 0] as VfxVec3,
            [0.2, 1.6, 0.1] as VfxVec3,
            [0, 0.05, 0] as VfxVec3,
          ];
      const thickness = s[0] ?? 0.05;
      const g = buildPolylineGroup(pts, thickness, mat, geosToDispose);
      return { actor, obj: g, ownMat: mat, children: [] };
    }

    let geo: THREE.BufferGeometry;
    let isShared = false;
    switch (actor.shape) {
      case 'box':
        geo = new THREE.BoxGeometry(s[0] ?? 0.7, s[1] ?? s[0] ?? 0.7, s[2] ?? s[0] ?? 0.7);
        break;
      case 'cylinder':
        geo = new THREE.CylinderGeometry(s[0] ?? 0.4, s[1] ?? s[0] ?? 0.4, s[2] ?? 0.9, 24);
        break;
      case 'sphere':
        geo = new THREE.SphereGeometry(s[0] ?? 0.42, 20, 14);
        break;
      case 'cone':
        geo = new THREE.ConeGeometry(s[0] ?? 0.42, s[1] ?? 0.9, 20);
        break;
      case 'torus':
        geo = new THREE.TorusGeometry(s[0] ?? 0.5, s[1] ?? 0.08, 12, 28);
        break;
      case 'ring': {
        const inner = s[0] ?? 0.34;
        const outer = Math.max(inner + 0.04, s[1] ?? inner + 0.2);
        geo = new THREE.RingGeometry(inner, outer, 36);
        break;
      }
      case 'disc':
        geo = new THREE.CircleGeometry(s[0] ?? 0.55, 28);
        break;
      case 'plane':
        geo = new THREE.PlaneGeometry(s[0] ?? 1.1, s[1] ?? s[0] ?? 1.1);
        break;
      case 'star':
        geo = getSharedStarGeometry();
        isShared = true;
        break;
      default:
        geo = new THREE.SphereGeometry(0.35, 16, 12);
    }

    if (!isShared) geosToDispose.push(geo);
    const mesh = new THREE.Mesh(geo, mat);
    if (actor.shape === 'star' && s[0] !== undefined) {
      const baseStarScale = s[0] / 0.5;
      mesh.scale.setScalar(baseStarScale);
    }
    return { actor, obj: mesh, ownMat: mat, children: [] };
  };

  const actorRoots: ActorRuntimeNode[] = [];
  for (const a of vfx.actors) {
    const built = buildActor(a);
    if (built) {
      rootGroup.add(built.obj);
      actorRoots.push(built);
    }
  }

  // ---- Build Emitters ----
  interface RuntimeParticle {
    obj: THREE.Object3D;
    mat: THREE.Material & { opacity: number };
    angle: number;
    speed: number;
    lift: number;
    spin: number;
    offset: VfxVec3;
    phase: number;
  }

  interface RuntimeEmitter {
    pattern: ThemeVfxConfig['emitters'][number]['pattern'];
    origin: VfxVec3;
    gravity: number;
    startAt: number;
    endAt: number;
    shape: ThemeVfxConfig['emitters'][number]['shape'];
    baseSize: number;
    particles: RuntimeParticle[];
  }

  const runtimeEmitters: RuntimeEmitter[] = [];
  for (const em of vfx.emitters) {
    const col1 = hexColorToNumber(em.color ?? '#facc15', 0xfacc15);
    const col2 = hexColorToNumber(em.secondaryColor ?? em.color ?? '#f2cb74', col1);
    const isAdditive = em.blending !== 'normal';
    const size = em.size ?? 0.14;
    const spread = em.spread ?? 0.12;
    const speedBase = em.speed ?? 1.0;
    const spinBase = em.spin ?? 4;

    let spriteTex: THREE.CanvasTexture | null = null;
    if (em.svg || em.svgRef) {
      const img = resolveImage(em.svg, em.svgRef);
      if (img) {
        spriteTex = imageToCanvasTexture(img, 128);
        texsToDispose.push(spriteTex);
      }
    }

    let geo: THREE.BufferGeometry | null = null;
    let geoShared = false;
    if (em.shape === 'sphere') {
      geo = new THREE.SphereGeometry(size * 0.55, 10, 8);
    } else if (em.shape === 'box') {
      geo = new THREE.BoxGeometry(size, size, size);
    } else if (em.shape === 'disc') {
      geo = new THREE.CylinderGeometry(size * 0.6, size * 0.6, size * 0.16, 16);
    } else if (em.shape === 'star') {
      geo = getSharedStarGeometry();
      geoShared = true;
    } else if (em.shape === 'plane') {
      geo = new THREE.PlaneGeometry(size * 1.4, size * 1.0);
    } else if (em.shape !== 'sprite' || !spriteTex) {
      geo = new THREE.OctahedronGeometry(size * 0.6, 0);
    }
    if (geo && !geoShared) geosToDispose.push(geo);

    const pList: RuntimeParticle[] = [];
    for (let i = 0; i < em.count; i++) {
      const angle = (i / Math.max(1, em.count)) * Math.PI * 2 + (i % 2) * 0.23;
      const radialJitter = ((i % 3) - 1) * spread;
      const offset: VfxVec3 = [
        Math.cos(angle) * Math.abs(radialJitter),
        ((i % 4) * 0.04) * (spread > 0 ? 1 : 0),
        Math.sin(angle) * Math.abs(radialJitter),
      ];
      const speed = speedBase * (0.72 + (i % 4) * 0.2);
      const lift = speedBase * (0.95 + (i % 3) * 0.28);
      const spin = (i % 2 === 0 ? 1 : -1) * spinBase * 0.035;
      const phase = (i % 5) * 0.035;

      if (em.shape === 'sprite' && spriteTex) {
        const sMat = new THREE.SpriteMaterial({
          map: spriteTex,
          transparent: true,
          opacity: 0,
          depthWrite: false,
          blending: isAdditive ? THREE.AdditiveBlending : THREE.NormalBlending,
        });
        matsToDispose.push(sMat);
        const sp = new THREE.Sprite(sMat);
        sp.scale.setScalar(size * 1.5);
        rootGroup.add(sp);
        pList.push({ obj: sp, mat: sMat, angle, speed, lift, spin, offset, phase });
      } else if (geo) {
        const col = i % 2 === 0 ? col1 : col2;
        const mMat =
          em.shape === 'disc' || em.shape === 'box' || em.shape === 'star'
            ? new THREE.MeshStandardMaterial({
                color: spriteTex ? 0xffffff : col,
                map: spriteTex,
                emissive: new THREE.Color(col),
                emissiveIntensity: 0.45,
                metalness: em.shape === 'disc' ? 0.72 : 0.2,
                roughness: 0.25,
                transparent: true,
                opacity: 0,
                side: THREE.DoubleSide,
              })
            : new THREE.MeshBasicMaterial({
                color: spriteTex ? 0xffffff : col,
                map: spriteTex,
                transparent: true,
                opacity: 0,
                side: THREE.DoubleSide,
                blending: isAdditive ? THREE.AdditiveBlending : THREE.NormalBlending,
                depthWrite: false,
              });
        matsToDispose.push(mMat);
        const mesh = new THREE.Mesh(geo, mMat);
        if (em.shape === 'disc') mesh.rotation.x = Math.PI / 2;
        if (em.shape === 'star') mesh.scale.setScalar(size * 1.2);
        rootGroup.add(mesh);
        pList.push({ obj: mesh, mat: mMat, angle, speed, lift, spin, offset, phase });
      }
    }

    runtimeEmitters.push({
      pattern: em.pattern,
      origin: em.origin ?? [0, 0.15, 0],
      gravity: em.gravity ?? 1.4,
      startAt: em.startAt ?? 0,
      endAt: em.endAt ?? 1,
      shape: em.shape,
      baseSize: size,
      particles: pList,
    });
  }

  const updateActorNode = (node: ActorRuntimeNode, rawT: number, parentOpacity: number) => {
    const tr = sampleActorTransform(node.actor, rawT);
    const effOpacity = Math.max(0, Math.min(1, tr.opacity * parentOpacity));

    node.obj.position.set(tr.pos[0], tr.pos[1], tr.pos[2]);
    node.obj.rotation.set(tr.rot[0], tr.rot[1], tr.rot[2]);

    if (node.actor.shape === 'star' && node.actor.size?.[0] !== undefined) {
      const k = node.actor.size[0] / 0.5;
      node.obj.scale.set(tr.scale[0] * k, tr.scale[1] * k, tr.scale[2] * k);
    } else {
      node.obj.scale.set(tr.scale[0], tr.scale[1], tr.scale[2]);
    }

    node.obj.visible = effOpacity > 0.01;
    if (node.ownMat) {
      node.ownMat.opacity = effOpacity;
    }
    for (const ch of node.children) {
      updateActorNode(ch, rawT, effOpacity);
    }
  };

  return {
    group: rootGroup,
    duration: vfx.durationMs,
    update(rawT, tileObj, clonedMats, baseScale, targetY, targetZ, targetRotX, targetRotZ) {
      // 1. Update scene-graph actors
      for (const node of actorRoots) {
        updateActorNode(node, rawT, 1);
      }

      // 2. Update particle emitters
      for (const em of runtimeEmitters) {
        const span = Math.max(0.05, em.endAt - em.startAt);
        const emT = (rawT - em.startAt) / span;
        const active = emT >= 0 && emT <= 1.05;

        for (const p of em.particles) {
          if (!active) {
            p.obj.visible = false;
            continue;
          }
          const pt = Math.max(0, Math.min(1, (emT - p.phase) / Math.max(0.15, 1 - p.phase)));
          if (pt <= 0) {
            p.obj.visible = false;
            continue;
          }
          p.obj.visible = true;
          const fadeIn = Math.min(1, pt * 5);
          const fadeOut = Math.max(0, 1 - Math.max(0, pt - 0.42) / 0.58);
          p.mat.opacity = fadeIn * fadeOut;

          const [ox, oy, oz] = em.origin;
          const [dx, dy, dz] = p.offset;
          const g = em.gravity;

          if (em.pattern === 'fountain') {
            const r = p.speed * pt * 0.78;
            const y = Math.max(0.04, oy + dy + p.lift * 1.35 * pt - g * pt * pt);
            p.obj.position.set(ox + dx + Math.cos(p.angle) * r, y, oz + dz + Math.sin(p.angle) * r);
          } else if (em.pattern === 'vortex') {
            const a = p.angle + pt * 5.2;
            const r = 0.22 + pt * p.speed * 0.72;
            p.obj.position.set(
              ox + Math.cos(a) * r,
              Math.max(0.04, oy + dy + pt * p.lift * 1.25),
              oz + Math.sin(a) * r
            );
          } else if (em.pattern === 'fall') {
            const r = 0.35 + p.speed * 0.5;
            const sway = Math.sin(pt * 6.5 + p.angle) * 0.16;
            p.obj.position.set(
              ox + dx + Math.cos(p.angle) * r + sway,
              Math.max(0.04, oy + 1.85 * (1 - pt)),
              oz + dz + Math.sin(p.angle) * r
            );
          } else if (em.pattern === 'rise') {
            const r = 0.25 + p.speed * 0.35;
            const sway = Math.cos(pt * 5 + p.angle) * 0.12;
            p.obj.position.set(
              ox + dx + Math.cos(p.angle) * r + sway,
              oy + dy + pt * p.lift * 1.35,
              oz + dz + Math.sin(p.angle) * r
            );
          } else if (em.pattern === 'burst') {
            const easeP = 1 - Math.pow(1 - pt, 3);
            const r = p.speed * easeP * 1.35;
            const y = Math.max(0.04, oy + dy + p.lift * 0.75 * easeP - g * 0.55 * pt * pt);
            p.obj.position.set(ox + dx + Math.cos(p.angle) * r, y, oz + dz + Math.sin(p.angle) * r);
          } else {
            // radial
            const r = p.speed * pt * 1.1;
            const y = Math.max(0.04, oy + dy + p.lift * pt - g * pt * pt);
            p.obj.position.set(ox + dx + Math.cos(p.angle) * r, y, oz + dz + Math.sin(p.angle) * r);
          }

          if (em.shape === 'disc') {
            p.obj.rotation.z += p.spin * 1.6;
          } else if (em.shape !== 'sprite') {
            p.obj.rotation.x += p.spin;
            p.obj.rotation.y += p.spin * 1.25;
          }
        }
      }

      // 3. Update discarded tile entry trajectory
      const ta = vfx.tileAnim;
      if (ta) {
        if (rawT < ta.appearAt) {
          for (const m of clonedMats) m.opacity = 0;
          return;
        }
        const span = Math.max(0.05, ta.settleAt - ta.appearAt);
        const normT = Math.min(1, (rawT - ta.appearAt) / span);
        const e = applyEase(normT, ta.ease);
        const arc = Math.sin(normT * Math.PI) * ta.arcHeight;

        tileObj.position.x = x + (1 - e) * ta.startOffset[0];
        tileObj.position.y = targetY + (1 - e) * ta.startOffset[1] + arc;
        tileObj.position.z = targetZ + (1 - e) * ta.startOffset[2];

        const sc = baseScale * lerp(ta.startScale, 1, e);
        tileObj.scale.setScalar(sc);
        tileObj.rotation.x = targetRotX + (1 - e) * ta.spinTurns[0] * Math.PI * 2;
        tileObj.rotation.y = (1 - e) * ta.spinTurns[1] * Math.PI * 2;
        tileObj.rotation.z = targetRotZ + (1 - e) * ta.spinTurns[2] * Math.PI * 2;

        const op = Math.min(1, normT * 2.6);
        for (const m of clonedMats) m.opacity = op;
      } else {
        const tileT = Math.min(1, rawT / 0.48);
        const easeOut = 1 - Math.pow(1 - tileT, 3);
        tileObj.position.y = targetY + (1 - easeOut) * 1.5;
        tileObj.position.z = targetZ + (1 - easeOut) * 0.18;
        tileObj.scale.setScalar(baseScale * (1 + (1 - easeOut) * 0.16));
        tileObj.rotation.x = targetRotX + (1 - easeOut) * 0.2;
        tileObj.rotation.z = targetRotZ;
        const op = Math.min(1, tileT * 2.1);
        for (const m of clonedMats) m.opacity = op;
      }
    },
    dispose() {
      for (const g of geosToDispose) g.dispose();
      for (const m of matsToDispose) m.dispose();
      for (const t of texsToDispose) t.dispose();
    },
  };
}
