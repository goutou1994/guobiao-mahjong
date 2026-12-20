import * as THREE from 'three';
import { hexColorToNumber, type TileThemeId } from '@mahjong/shared';
import { tileThemeManager } from './themes/themeManager';
import { createSceneGraphVfx } from './sceneGraphVfx';

export interface DiscardVfxInstance {
  group: THREE.Group;
  duration: number;
  update: (
    rawT: number,
    tileObj: THREE.Group,
    clonedMats: THREE.MeshStandardMaterial[],
    baseScale: number,
    targetY: number,
    targetZ: number,
    targetRotX: number,
    targetRotZ: number
  ) => void;
  dispose: () => void;
}

// ===================== Shared Cached Geometries & Textures =====================

let softHaloTexCache: THREE.CanvasTexture | null = null;
let starGeoCache: THREE.ExtrudeGeometry | null = null;
let miniStarGeoCache: THREE.ExtrudeGeometry | null = null;
let dirtClodGeoCache: THREE.DodecahedronGeometry | null = null;

function getSoftHaloTexture(): THREE.CanvasTexture {
  if (softHaloTexCache) return softHaloTexCache;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rad = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
  rad.addColorStop(0, 'rgba(255, 240, 195, 0.92)');
  rad.addColorStop(0.45, 'rgba(242, 203, 116, 0.45)');
  rad.addColorStop(0.8, 'rgba(120, 180, 255, 0.14)');
  rad.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = rad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  softHaloTexCache = tex;
  return tex;
}

function createStarShape(outerR: number, innerR: number): THREE.Shape {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) s.moveTo(x, y);
    else s.lineTo(x, y);
  }
  s.closePath();
  return s;
}

function getStarGeometry(): THREE.ExtrudeGeometry {
  if (starGeoCache) return starGeoCache;
  starGeoCache = new THREE.ExtrudeGeometry(createStarShape(0.42, 0.2), {
    depth: 0.12,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.035,
    bevelSegments: 2,
  });
  starGeoCache.center();
  return starGeoCache;
}

function getMiniStarGeometry(): THREE.ExtrudeGeometry {
  if (miniStarGeoCache) return miniStarGeoCache;
  miniStarGeoCache = new THREE.ExtrudeGeometry(createStarShape(0.14, 0.068), {
    depth: 0.04,
    bevelEnabled: true,
    bevelThickness: 0.015,
    bevelSize: 0.015,
    bevelSegments: 1,
  });
  miniStarGeoCache.center();
  return miniStarGeoCache;
}

function getDirtClodGeometry(): THREE.DodecahedronGeometry {
  if (dirtClodGeoCache) return dirtClodGeoCache;
  dirtClodGeoCache = new THREE.DodecahedronGeometry(0.11, 0);
  return dirtClodGeoCache;
}

function setTileOpacity(mats: THREE.MeshStandardMaterial[], opacity: number): void {
  const v = Math.max(0, Math.min(1, opacity));
  for (const m of mats) m.opacity = v;
}

// ===================== 1. Classic Ethereal Drop-In VFX =====================

function createClassicVfx(x: number, z: number): DiscardVfxInstance {
  const group = new THREE.Group();
  group.position.set(x, 0, z);

  const haloGeo = new THREE.PlaneGeometry(1.15, 1.35);
  const haloMat = new THREE.MeshBasicMaterial({
    map: getSoftHaloTexture(),
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const haloMesh = new THREE.Mesh(haloGeo, haloMat);
  haloMesh.rotation.x = -Math.PI / 2;
  haloMesh.position.y = 0.018;
  group.add(haloMesh);

  return {
    group,
    duration: 420,
    update(rawT, tileObj, clonedMats, baseScale, targetY, targetZ, targetRotX, targetRotZ) {
      const easeOut = 1 - Math.pow(1 - rawT, 3);
      const opacity = Math.min(1, Math.pow(rawT / 0.72, 0.85));

      tileObj.position.y = targetY + (1 - easeOut) * 1.85;
      tileObj.position.z = targetZ + (1 - easeOut) * 0.26;
      tileObj.scale.setScalar(baseScale * (1 + (1 - easeOut) * 0.22));
      tileObj.rotation.x = targetRotX + (1 - easeOut) * 0.28;
      tileObj.rotation.z = targetRotZ;
      setTileOpacity(clonedMats, opacity);

      const haloScale = 1.55 - easeOut * 0.62;
      haloMesh.scale.set(haloScale, haloScale, 1);
      haloMat.opacity = Math.sin(rawT * Math.PI) * 0.75;
    },
    dispose() {
      haloGeo.dispose();
      haloMat.dispose();
    },
  };
}

// ===================== 2. Pikachu Lightning Strike VFX (皮卡丘闪电) =====================

function buildBoltSegments(
  points: THREE.Vector3[],
  radius: number,
  mat: THREE.Material,
  geosToDispose: THREE.BufferGeometry[]
): THREE.Group {
  const g = new THREE.Group();
  const up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    const dir = new THREE.Vector3().subVectors(b, a);
    const len = dir.length();
    if (len < 0.001) continue;
    const geo = new THREE.CylinderGeometry(radius * 0.85, radius, len, 6);
    geosToDispose.push(geo);
    const seg = new THREE.Mesh(geo, mat);
    seg.position.copy(a).addScaledVector(dir, 0.5);
    seg.quaternion.setFromUnitVectors(up, dir.clone().normalize());
    g.add(seg);
  }
  return g;
}

function createPikachuLightningVfx(x: number, z: number): DiscardVfxInstance {
  const group = new THREE.Group();
  group.position.set(x, 0, z);

  const geosToDispose: THREE.BufferGeometry[] = [];
  const matsToDispose: THREE.Material[] = [];

  // Main jagged thunderbolt path from sky (y=5.4) down to table (y=0.06)
  const mainPts = [
    new THREE.Vector3(-0.35, 5.4, -0.25),
    new THREE.Vector3(0.28, 4.3, 0.14),
    new THREE.Vector3(-0.32, 3.25, -0.18),
    new THREE.Vector3(0.36, 2.2, 0.16),
    new THREE.Vector3(-0.24, 1.25, -0.12),
    new THREE.Vector3(0.18, 0.55, 0.08),
    new THREE.Vector3(0, 0.06, 0),
  ];
  const branch1 = [
    mainPts[2].clone(),
    new THREE.Vector3(-0.85, 2.4, 0.25),
    new THREE.Vector3(-1.12, 1.65, 0.45),
  ];
  const branch2 = [
    mainPts[3].clone(),
    new THREE.Vector3(0.88, 1.55, -0.22),
    new THREE.Vector3(1.15, 0.9, -0.35),
  ];

  const coreMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 1,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const glowMat = new THREE.MeshBasicMaterial({
    color: 0xfacc15,
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const cyanMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.75,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  matsToDispose.push(coreMat, glowMat, cyanMat);

  const boltGroup = new THREE.Group();
  boltGroup.add(buildBoltSegments(mainPts, 0.045, coreMat, geosToDispose));
  boltGroup.add(buildBoltSegments(mainPts, 0.125, glowMat, geosToDispose));
  boltGroup.add(buildBoltSegments(branch1, 0.055, glowMat, geosToDispose));
  boltGroup.add(buildBoltSegments(branch2, 0.05, cyanMat, geosToDispose));
  group.add(boltGroup);

  // Electric impact shockwave ring on the felt
  const ringGeo = new THREE.RingGeometry(0.32, 0.54, 28);
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xfde047,
    transparent: true,
    opacity: 0.95,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  geosToDispose.push(ringGeo);
  matsToDispose.push(ringMat);
  const ringMesh = new THREE.Mesh(ringGeo, ringMat);
  ringMesh.rotation.x = -Math.PI / 2;
  ringMesh.position.y = 0.025;
  group.add(ringMesh);

  // Flash pool on impact
  const flashGeo = new THREE.PlaneGeometry(1.9, 1.9);
  const flashMat = new THREE.MeshBasicMaterial({
    map: getSoftHaloTexture(),
    color: 0xfef08a,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  geosToDispose.push(flashGeo);
  matsToDispose.push(flashMat);
  const flashMesh = new THREE.Mesh(flashGeo, flashMat);
  flashMesh.rotation.x = -Math.PI / 2;
  flashMesh.position.y = 0.022;
  group.add(flashMesh);

  // 10 Electric sparks bursting radially
  const sparkGeo = new THREE.OctahedronGeometry(0.065, 0);
  geosToDispose.push(sparkGeo);
  const sparks: Array<{ mesh: THREE.Mesh; vx: number; vy: number; vz: number }> = [];
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + (i % 2) * 0.22;
    const spd = 0.95 + (i % 3) * 0.42;
    const mat = i % 3 === 0 ? cyanMat : glowMat;
    const m = new THREE.Mesh(sparkGeo, mat);
    m.scale.set(0.6, 1.6, 0.6);
    m.position.set(0, 0.14, 0);
    group.add(m);
    sparks.push({
      mesh: m,
      vx: Math.cos(a) * spd,
      vy: 0.85 + (i % 4) * 0.32,
      vz: Math.sin(a) * spd,
    });
  }

  return {
    group,
    duration: 580,
    update(rawT, tileObj, clonedMats, baseScale, targetY, targetZ, targetRotX, targetRotZ) {
      // Lightning bolt strikes intensely (0..0.48) with electric flicker
      const boltFade = rawT < 0.48 ? 1 - rawT / 0.48 : 0;
      const flicker = 0.65 + 0.35 * Math.sin(rawT * 95);
      boltGroup.visible = boltFade > 0.01;
      coreMat.opacity = Math.min(1, boltFade * 1.4) * flicker;
      glowMat.opacity = Math.min(0.95, boltFade * 1.15) * flicker;
      cyanMat.opacity = Math.min(0.85, boltFade * 1.1);

      // Electric ground ring expands quickly
      const ringT = Math.min(1, rawT / 0.65);
      const rScale = 0.45 + ringT * 1.85;
      ringMesh.scale.set(rScale, rScale, 1);
      ringMat.opacity = (1 - ringT) * 0.9;

      flashMesh.scale.setScalar(1.25 - rawT * 0.35);
      flashMat.opacity = Math.max(0, 1 - rawT * 1.45) * 0.95;

      // Sparks fly outward in crisp arcs
      const st = Math.min(1, rawT / 0.9);
      for (const sp of sparks) {
        sp.mesh.position.set(
          sp.vx * st,
          Math.max(0.04, 0.14 + sp.vy * st - 1.55 * st * st),
          sp.vz * st
        );
        sp.mesh.rotation.x += 0.25;
        sp.mesh.rotation.z += 0.2;
        sp.mesh.scale.setScalar(Math.max(0.01, (1 - st) * 1.15));
      }

      // Tile slams cleanly through the thunderbolt onto its slot
      const tileT = Math.min(1, rawT / 0.42);
      const easeOut = 1 - Math.pow(1 - tileT, 3);
      tileObj.position.y = targetY + (1 - easeOut) * 0.95;
      tileObj.position.z = targetZ;
      tileObj.scale.setScalar(baseScale * (0.82 + easeOut * 0.18));
      tileObj.rotation.x = targetRotX;
      tileObj.rotation.z = targetRotZ;
      setTileOpacity(clonedMats, Math.min(1, tileT * 1.5));
    },
    dispose() {
      for (const g of geosToDispose) g.dispose();
      for (const m of matsToDispose) m.dispose();
    },
  };
}

// ===================== 3. Doraemon Anywhere Door VFX (哆啦A梦任意门) =====================

function createDoraemonDoorVfx(x: number, z: number): DiscardVfxInstance {
  const group = new THREE.Group();
  group.position.set(x, 0, z - 0.12);

  const geosToDispose: THREE.BufferGeometry[] = [];
  const matsToDispose: THREE.Material[] = [];

  const doorPinkMat = new THREE.MeshStandardMaterial({
    color: 0xf472b6,
    roughness: 0.38,
    metalness: 0.08,
    transparent: true,
    opacity: 1,
  });
  const doorDarkPinkMat = new THREE.MeshStandardMaterial({
    color: 0xdb2777,
    roughness: 0.42,
    transparent: true,
    opacity: 1,
  });
  const knobGoldMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    roughness: 0.22,
    metalness: 0.85,
    transparent: true,
    opacity: 1,
  });
  const portalMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.85,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const sparkleMat = new THREE.MeshBasicMaterial({
    color: 0xbae6fd,
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  matsToDispose.push(doorPinkMat, doorDarkPinkMat, knobGoldMat, portalMat, sparkleMat);

  const doorRoot = new THREE.Group();
  group.add(doorRoot);

  const frameW = 0.92;
  const frameH = 1.24;
  const postThick = 0.095;
  const frameDepth = 0.1;

  // Left, Right, Top doorframe posts
  const postGeo = new THREE.BoxGeometry(postThick, frameH, frameDepth);
  const topGeo = new THREE.BoxGeometry(frameW + postThick, postThick, frameDepth);
  geosToDispose.push(postGeo, topGeo);

  const leftPost = new THREE.Mesh(postGeo, doorDarkPinkMat);
  leftPost.position.set(-frameW / 2, frameH / 2, 0);
  const rightPost = new THREE.Mesh(postGeo, doorDarkPinkMat);
  rightPost.position.set(frameW / 2, frameH / 2, 0);
  const topBar = new THREE.Mesh(topGeo, doorDarkPinkMat);
  topBar.position.set(0, frameH, 0);
  doorRoot.add(leftPost, rightPost, topBar);

  // Glowing blue 4D portal plane inside frame
  const portalGeo = new THREE.PlaneGeometry(frameW - postThick, frameH - postThick * 0.5);
  geosToDispose.push(portalGeo);
  const portalMesh = new THREE.Mesh(portalGeo, portalMat);
  portalMesh.position.set(0, frameH / 2, -0.02);
  doorRoot.add(portalMesh);

  // Hinged pink door panel pivoted on left edge
  const doorPivot = new THREE.Group();
  doorPivot.position.set(-frameW / 2 + postThick * 0.45, frameH / 2, 0.02);
  doorRoot.add(doorPivot);

  const leafW = frameW - postThick;
  const leafH = frameH - postThick * 0.6;
  const leafGeo = new THREE.BoxGeometry(leafW, leafH, 0.055);
  const panelGeo = new THREE.BoxGeometry(leafW * 0.72, leafH * 0.34, 0.068);
  const knobGeo = new THREE.SphereGeometry(0.055, 12, 12);
  geosToDispose.push(leafGeo, panelGeo, knobGeo);

  const leafMesh = new THREE.Mesh(leafGeo, doorPinkMat);
  leafMesh.position.x = leafW / 2;
  const upperPanel = new THREE.Mesh(panelGeo, doorDarkPinkMat);
  upperPanel.position.set(leafW / 2, leafH * 0.22, 0);
  const lowerPanel = new THREE.Mesh(panelGeo, doorDarkPinkMat);
  lowerPanel.position.set(leafW / 2, -leafH * 0.22, 0);
  const knobMesh = new THREE.Mesh(knobGeo, knobGoldMat);
  knobMesh.position.set(leafW - 0.12, -0.02, 0.055);
  doorPivot.add(leafMesh, upperPanel, lowerPanel, knobMesh);

  // Floating blue sparkles drifting out of doorway
  const spGeo = new THREE.OctahedronGeometry(0.055, 0);
  geosToDispose.push(spGeo);
  const sparkles: Array<{ mesh: THREE.Mesh; ox: number; oy: number; oz: number }> = [];
  for (let i = 0; i < 8; i++) {
    const m = new THREE.Mesh(spGeo, sparkleMat);
    m.position.set((i - 3.5) * 0.12, 0.3 + (i % 3) * 0.32, 0.05);
    doorRoot.add(m);
    sparkles.push({
      mesh: m,
      ox: (i - 3.5) * 0.14,
      oy: 0.25 + (i % 3) * 0.34,
      oz: 0.3 + (i % 4) * 0.22,
    });
  }

  return {
    group,
    duration: 740,
    update(rawT, tileObj, clonedMats, baseScale, targetY, targetZ, targetRotX, targetRotZ) {
      // Phase 1 (0..0.20): Door pops up cleanly
      // Phase 2 (0.20..0.56): Door swings open & tile glides out of glowing blue portal
      // Phase 3 (0.56..0.78): Door swings shut
      // Phase 4 (0.78..1.00): Door shrinks & fades out cleanly
      if (rawT < 0.2) {
        const p = rawT / 0.2;
        const ease = 1 - Math.pow(1 - p, 3);
        doorRoot.scale.set(ease, ease * 1.04, ease);
        doorPivot.rotation.y = 0;
        portalMat.opacity = 0.25 * ease;
        setTileOpacity(clonedMats, 0);
        tileObj.position.set(tileObj.position.x, targetY + 0.55, targetZ - 0.14);
      } else if (rawT < 0.56) {
        const p = (rawT - 0.2) / 0.36;
        const ease = 1 - Math.pow(1 - p, 3);
        doorRoot.scale.setScalar(1);
        doorPivot.rotation.y = -Math.min(1, p * 1.55) * 1.78;
        portalMat.opacity = 0.55 + Math.sin(p * Math.PI) * 0.45;

        // Tile emerges from portal and smoothly lies flat in its exact river slot
        tileObj.position.y = targetY + (1 - ease) * 0.62;
        tileObj.position.z = targetZ - (1 - ease) * 0.24;
        tileObj.scale.setScalar(baseScale * (0.68 + ease * 0.32));
        tileObj.rotation.x = targetRotX + (1 - ease) * 1.15;
        tileObj.rotation.z = targetRotZ;
        setTileOpacity(clonedMats, Math.min(1, p * 2.1));
      } else if (rawT < 0.78) {
        const p = (rawT - 0.56) / 0.22;
        const ease = p * p;
        doorRoot.scale.setScalar(1);
        doorPivot.rotation.y = -(1 - ease) * 1.78;
        portalMat.opacity = (1 - p) * 0.65;

        tileObj.position.y = targetY;
        tileObj.position.z = targetZ;
        tileObj.scale.setScalar(baseScale);
        tileObj.rotation.x = targetRotX;
        tileObj.rotation.z = targetRotZ;
        setTileOpacity(clonedMats, 1);
      } else {
        const p = (rawT - 0.78) / 0.22;
        const shrink = Math.max(0.01, 1 - p * p);
        doorRoot.scale.set(shrink, shrink, shrink);
        doorPivot.rotation.y = 0;
        const op = 1 - p;
        doorPinkMat.opacity = op;
        doorDarkPinkMat.opacity = op;
        knobGoldMat.opacity = op;
        portalMat.opacity = 0;
        sparkleMat.opacity = op;

        tileObj.position.y = targetY;
        tileObj.position.z = targetZ;
        tileObj.scale.setScalar(baseScale);
        tileObj.rotation.x = targetRotX;
        tileObj.rotation.z = targetRotZ;
        setTileOpacity(clonedMats, 1);
      }

      // Sparkles float outward when door opens
      const spT = Math.max(0, Math.min(1, (rawT - 0.18) / 0.62));
      for (const sp of sparkles) {
        sp.mesh.position.set(
          sp.ox * (1 + spT * 1.5),
          sp.oy + spT * 0.35,
          0.04 + sp.oz * spT
        );
        sp.mesh.rotation.y += 0.18;
        sp.mesh.scale.setScalar(Math.sin(spT * Math.PI));
      }
    },
    dispose() {
      for (const g of geosToDispose) g.dispose();
      for (const m of matsToDispose) m.dispose();
    },
  };
}

// ===================== 4. Peashooter Sprouting Earth VFX (豌豆射手破土长出) =====================

function createPeashooterEarthVfx(x: number, z: number): DiscardVfxInstance {
  const group = new THREE.Group();
  group.position.set(x, 0, z);

  const geosToDispose: THREE.BufferGeometry[] = [];
  const matsToDispose: THREE.Material[] = [];

  // Rich dark soil mound dome + darker cracked outer earth ring
  const moundGeo = new THREE.SphereGeometry(0.56, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.5);
  const moundMat = new THREE.MeshStandardMaterial({
    color: 0x4b2c17,
    roughness: 0.95,
    metalness: 0.0,
    transparent: true,
    opacity: 1,
  });
  const darkDirtMat = new THREE.MeshStandardMaterial({
    color: 0x331c0d,
    roughness: 0.96,
    transparent: true,
    opacity: 1,
  });
  const leafMat = new THREE.MeshStandardMaterial({
    color: 0x4ade80,
    emissive: 0x15803d,
    emissiveIntensity: 0.25,
    roughness: 0.5,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 1,
  });
  geosToDispose.push(moundGeo);
  matsToDispose.push(moundMat, darkDirtMat, leafMat);

  const moundMesh = new THREE.Mesh(moundGeo, moundMat);
  moundMesh.scale.set(1.05, 0.38, 1.2);
  moundMesh.position.y = 0.005;
  group.add(moundMesh);

  // 10 bursting 3D dirt clods
  const clodGeo = getDirtClodGeometry();
  const clods: Array<{
    mesh: THREE.Mesh;
    vx: number;
    vy: number;
    vz: number;
    rotSpd: number;
  }> = [];
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + (i % 3) * 0.2;
    const spd = 0.55 + (i % 4) * 0.18;
    const m = new THREE.Mesh(clodGeo, i % 2 === 0 ? moundMat : darkDirtMat);
    m.scale.setScalar(0.65 + (i % 3) * 0.28);
    m.position.set(0, 0.08, 0);
    group.add(m);
    clods.push({
      mesh: m,
      vx: Math.cos(a) * spd,
      vy: 1.25 + (i % 3) * 0.35,
      vz: Math.sin(a) * spd,
      rotSpd: 0.18 + (i % 3) * 0.08,
    });
  }

  // 6 sprouting spring-green leaves fanning out around the tile
  const leafGeo = new THREE.CircleGeometry(0.22, 8);
  leafGeo.scale(1.6, 0.72, 1);
  geosToDispose.push(leafGeo);
  const leaves: Array<{ pivot: THREE.Group; angle: number }> = [];
  for (let i = 0; i < 6; i++) {
    const angle = (i / 6) * Math.PI * 2 + 0.25;
    const pivot = new THREE.Group();
    pivot.rotation.y = angle;
    pivot.position.set(0, 0.06, 0);
    const leaf = new THREE.Mesh(leafGeo, leafMat);
    leaf.rotation.x = -Math.PI / 2;
    leaf.position.x = 0.34;
    pivot.add(leaf);
    group.add(pivot);
    leaves.push({ pivot, angle });
  }

  return {
    group,
    duration: 700,
    update(rawT, tileObj, clonedMats, baseScale, targetY, targetZ, targetRotX, targetRotZ) {
      // Soil mound swells up (0..0.20), holds (0.20..0.60), dissolves cleanly (0.60..1.0)
      if (rawT < 0.2) {
        const p = rawT / 0.2;
        const s = 0.1 + p * 0.95;
        moundMesh.scale.set(1.05 * s, 0.42 * s, 1.2 * s);
      } else if (rawT < 0.62) {
        moundMesh.scale.set(1.05, 0.42, 1.2);
      } else {
        const p = (rawT - 0.62) / 0.38;
        const s = Math.max(0.01, 1 - p);
        moundMesh.scale.set(1.05 * s, 0.42 * s, 1.2 * s);
        moundMat.opacity = 1 - p;
        darkDirtMat.opacity = 1 - p;
      }

      // Dirt clods erupt upward when tile breaks out (0.14..0.85)
      const ct = Math.max(0, Math.min(1, (rawT - 0.14) / 0.72));
      for (const c of clods) {
        if (rawT < 0.14) {
          c.mesh.visible = false;
        } else {
          c.mesh.visible = true;
          c.mesh.position.set(
            c.vx * ct,
            Math.max(0.05, 0.08 + c.vy * ct - 2.1 * ct * ct),
            c.vz * ct
          );
          c.mesh.rotation.x += c.rotSpd;
          c.mesh.rotation.z += c.rotSpd * 0.8;
        }
      }

      // Sprouting green leaves fan outward and fade
      const lt = Math.max(0, Math.min(1, (rawT - 0.16) / 0.78));
      leafMat.opacity = rawT < 0.16 ? 0 : Math.sin(lt * Math.PI) * 0.95;
      for (const lf of leaves) {
        const s = 0.25 + lt * 1.15;
        lf.pivot.scale.set(s, s, s);
        lf.pivot.position.y = 0.05 + Math.sin(lt * Math.PI) * 0.18;
      }

      // Tile grows & pops straight out of the earth with bouncy organic overshoot!
      if (rawT < 0.14) {
        setTileOpacity(clonedMats, 0);
        tileObj.position.y = -0.32;
        tileObj.scale.setScalar(baseScale * 0.25);
      } else {
        const gt = Math.min(1, (rawT - 0.14) / 0.44);
        // Springy overshoot curve (rises above targetY then settles nicely)
        const rise = 1 - Math.pow(1 - gt, 3);
        const hop = Math.sin(gt * Math.PI) * 0.36;
        const scaleOvershoot = 0.35 + rise * 0.65 + Math.sin(gt * Math.PI) * 0.14;

        tileObj.position.y = -0.26 + rise * (targetY + 0.26) + hop;
        tileObj.position.z = targetZ;
        tileObj.scale.setScalar(baseScale * scaleOvershoot);
        tileObj.rotation.x = targetRotX;
        tileObj.rotation.z = targetRotZ;
        setTileOpacity(clonedMats, Math.min(1, gt * 2.2));
      }
    },
    dispose() {
      for (const g of geosToDispose) g.dispose();
      for (const m of matsToDispose) m.dispose();
    },
  };
}

// ===================== 5. Kirby Falling Warp Star + Star Splash VFX (星之卡比流星坠落) =====================

function createKirbyStarDropVfx(x: number, z: number): DiscardVfxInstance {
  const group = new THREE.Group();
  group.position.set(x, 0, z);

  const geosToDispose: THREE.BufferGeometry[] = [];
  const matsToDispose: THREE.Material[] = [];

  // Big gleaming 3D Golden Warp Star streaking from sky
  const warpStarMat = new THREE.MeshPhysicalMaterial({
    color: 0xfde047,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.9,
    roughness: 0.18,
    metalness: 0.25,
    clearcoat: 0.8,
    transparent: true,
    opacity: 1,
  });
  matsToDispose.push(warpStarMat);
  const warpStar = new THREE.Mesh(getStarGeometry(), warpStarMat);
  warpStar.position.set(-1.15, 4.4, -0.55);
  group.add(warpStar);

  // Pastel pink & gold stardust trail behind falling star
  const trailGeo = new THREE.SphereGeometry(0.11, 10, 10);
  geosToDispose.push(trailGeo);
  const trailMats: THREE.MeshBasicMaterial[] = [];
  const trails: THREE.Mesh[] = [];
  for (let i = 0; i < 5; i++) {
    const tm = new THREE.MeshBasicMaterial({
      color: i % 2 === 0 ? 0xf472b6 : 0xfef08a,
      transparent: true,
      opacity: 0.7 - i * 0.11,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    trailMats.push(tm);
    matsToDispose.push(tm);
    const m = new THREE.Mesh(trailGeo, tm);
    m.scale.setScalar(1 - i * 0.15);
    group.add(m);
    trails.push(m);
  }

  // Impact pink-gold shockwave ring on the felt
  const ringGeo = new THREE.RingGeometry(0.28, 0.48, 28);
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xf472b6,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  geosToDispose.push(ringGeo);
  matsToDispose.push(ringMat);
  const ringMesh = new THREE.Mesh(ringGeo, ringMat);
  ringMesh.rotation.x = -Math.PI / 2;
  ringMesh.position.y = 0.025;
  group.add(ringMesh);

  // 12 Splash Mini-Stars bursting radially on impact!
  const splashColors = [0xfde047, 0xf472b6, 0x7dd3fc];
  const splashMats = splashColors.map((col) => {
    const m = new THREE.MeshStandardMaterial({
      color: col,
      emissive: col,
      emissiveIntensity: 0.65,
      roughness: 0.25,
      transparent: true,
      opacity: 0,
    });
    matsToDispose.push(m);
    return m;
  });

  const miniStarGeo = getMiniStarGeometry();
  const splashStars: Array<{
    mesh: THREE.Mesh;
    vx: number;
    vy: number;
    vz: number;
    spin: number;
  }> = [];
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + (i % 2) * 0.15;
    const spd = 0.85 + (i % 3) * 0.38;
    const m = new THREE.Mesh(miniStarGeo, splashMats[i % splashMats.length]);
    m.visible = false;
    group.add(m);
    splashStars.push({
      mesh: m,
      vx: Math.cos(a) * spd,
      vy: 1.15 + (i % 4) * 0.28,
      vz: Math.sin(a) * spd,
      spin: 0.2 + (i % 3) * 0.09,
    });
  }

  const startPos = new THREE.Vector3(-1.15, 4.4, -0.55);
  const impactPos = new THREE.Vector3(0, 0.22, 0);

  return {
    group,
    duration: 720,
    update(rawT, tileObj, clonedMats, baseScale, targetY, targetZ, targetRotX, targetRotZ) {
      const impactT = 0.4;

      if (rawT < impactT) {
        // Star streaking down from sky!
        const p = rawT / impactT;
        const accel = p * p; // accelerating gravity fall!
        warpStar.visible = true;
        warpStar.position.lerpVectors(startPos, impactPos, accel);
        warpStar.rotation.z += 0.28;
        warpStar.rotation.y += 0.22;
        warpStar.scale.setScalar(0.85 + p * 0.35);

        // Trailing stardust
        trails.forEach((tr, idx) => {
          const lag = Math.max(0, p - (idx + 1) * 0.09);
          tr.visible = lag > 0;
          tr.position.lerpVectors(startPos, impactPos, lag * lag);
        });

        // Tile not yet visible until star impacts
        setTileOpacity(clonedMats, 0);
        tileObj.position.y = targetY + 0.3;
        tileObj.scale.setScalar(baseScale * 0.3);
      } else {
        // IMPACT & STAR SPLASH!
        const sp = (rawT - impactT) / (1 - impactT); // 0..1 after impact

        // Main star bursts briefly and vanishes
        if (sp < 0.2) {
          const bp = sp / 0.2;
          warpStar.visible = true;
          warpStar.position.copy(impactPos);
          warpStar.scale.setScalar(1.2 + bp * 0.6);
          warpStarMat.opacity = 1 - bp;
        } else {
          warpStar.visible = false;
        }
        for (const tr of trails) tr.visible = false;

        // Expanding pink-gold shockwave ring
        const rScale = 0.4 + sp * 2.1;
        ringMesh.scale.set(rScale, rScale, 1);
        ringMat.opacity = (1 - sp) * 0.88;

        // 12 Splash stars burst outward & bounce softly!
        const fade = Math.max(0, 1 - Math.pow(sp, 1.5));
        for (const m of splashMats) m.opacity = fade;
        for (const st of splashStars) {
          st.mesh.visible = fade > 0.01;
          const rawY = 0.16 + st.vy * sp - 2.35 * sp * sp;
          // Soft single bounce on the felt!
          const y = rawY < 0.07 ? 0.07 + Math.abs(rawY - 0.07) * 0.35 : rawY;
          st.mesh.position.set(st.vx * sp, y, st.vz * sp);
          st.mesh.rotation.x += st.spin;
          st.mesh.rotation.y += st.spin * 1.2;
          st.mesh.scale.setScalar(Math.max(0.05, 0.95 * (1 - sp * 0.55)));
        }

        // Kirby tile pops cleanly into place out of the star impact!
        const tileP = Math.min(1, sp / 0.45);
        const easeOut = 1 - Math.pow(1 - tileP, 3);
        const popScale = 0.42 + easeOut * 0.58 + Math.sin(tileP * Math.PI) * 0.12;
        tileObj.position.y = targetY + Math.sin(tileP * Math.PI) * 0.22;
        tileObj.position.z = targetZ;
        tileObj.scale.setScalar(baseScale * popScale);
        tileObj.rotation.x = targetRotX;
        tileObj.rotation.z = targetRotZ;
        setTileOpacity(clonedMats, Math.min(1, tileP * 2.0));
      }
    },
    dispose() {
      for (const g of geosToDispose) g.dispose();
      for (const m of matsToDispose) m.dispose();
    },
  };
}

// ===================== 6. Generic Theme-Tinted VFX (IP-Free for Community Themes) =====================

/** Generic swirling warp vortex tinted to the custom theme's primary & secondary colors (no Doraemon door!) */
function createThemedPortalVfx(
  x: number,
  z: number,
  primaryHex: number,
  secondaryHex: number
): DiscardVfxInstance {
  const group = new THREE.Group();
  group.position.set(x, 0, z);

  const geosToDispose: THREE.BufferGeometry[] = [];
  const matsToDispose: THREE.Material[] = [];

  // Outer swirling ring
  const outerGeo = new THREE.RingGeometry(0.46, 0.72, 36);
  const outerMat = new THREE.MeshBasicMaterial({
    color: primaryHex,
    transparent: true,
    opacity: 0.9,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  geosToDispose.push(outerGeo);
  matsToDispose.push(outerMat);
  const outerRing = new THREE.Mesh(outerGeo, outerMat);
  outerRing.rotation.x = -Math.PI / 2;
  outerRing.position.y = 0.025;
  group.add(outerRing);

  // Inner counter-rotating ring
  const innerGeo = new THREE.RingGeometry(0.18, 0.36, 28);
  const innerMat = new THREE.MeshBasicMaterial({
    color: secondaryHex,
    transparent: true,
    opacity: 0.9,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  geosToDispose.push(innerGeo);
  matsToDispose.push(innerMat);
  const innerRing = new THREE.Mesh(innerGeo, innerMat);
  innerRing.rotation.x = -Math.PI / 2;
  innerRing.position.y = 0.028;
  group.add(innerRing);

  // Soft vertical energy column
  const beamGeo = new THREE.CylinderGeometry(0.32, 0.56, 1.5, 20, 1, true);
  const beamMat = new THREE.MeshBasicMaterial({
    color: primaryHex,
    transparent: true,
    opacity: 0.32,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  geosToDispose.push(beamGeo);
  matsToDispose.push(beamMat);
  const beamMesh = new THREE.Mesh(beamGeo, beamMat);
  beamMesh.position.y = 0.75;
  group.add(beamMesh);

  // Center glow pool
  const glowGeo = new THREE.PlaneGeometry(1.75, 1.75);
  const glowMat = new THREE.MeshBasicMaterial({
    map: getSoftHaloTexture(),
    color: secondaryHex,
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  geosToDispose.push(glowGeo);
  matsToDispose.push(glowMat);
  const glowMesh = new THREE.Mesh(glowGeo, glowMat);
  glowMesh.rotation.x = -Math.PI / 2;
  glowMesh.position.y = 0.02;
  group.add(glowMesh);

  // 10 rising vortex particles
  const sparkGeo = new THREE.OctahedronGeometry(0.06, 0);
  geosToDispose.push(sparkGeo);
  const sparkMat1 = new THREE.MeshBasicMaterial({
    color: primaryHex,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const sparkMat2 = new THREE.MeshBasicMaterial({
    color: secondaryHex,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  matsToDispose.push(sparkMat1, sparkMat2);

  const particles: Array<{ mesh: THREE.Mesh; angle: number; radius: number; speedY: number }> = [];
  for (let i = 0; i < 10; i++) {
    const m = new THREE.Mesh(sparkGeo, i % 2 === 0 ? sparkMat1 : sparkMat2);
    group.add(m);
    particles.push({
      mesh: m,
      angle: (i / 10) * Math.PI * 2,
      radius: 0.35 + (i % 3) * 0.2,
      speedY: 0.95 + (i % 4) * 0.28,
    });
  }

  return {
    group,
    duration: 560,
    update(rawT, tileObj, clonedMats, baseScale, targetY, targetZ, targetRotX, targetRotZ) {
      const openCurve = Math.sin(Math.min(1, rawT) * Math.PI);
      const ringScale = 0.35 + Math.sin(Math.min(1, rawT * 1.15) * (Math.PI / 2)) * 1.1;
      outerRing.scale.set(ringScale, ringScale, 1);
      outerRing.rotation.z = rawT * 5.2;
      outerMat.opacity = openCurve * 0.9;

      innerRing.scale.set(ringScale * 0.95, ringScale * 0.95, 1);
      innerRing.rotation.z = -rawT * 7.4;
      innerMat.opacity = openCurve * 0.85;

      beamMesh.scale.set(0.65 + openCurve * 0.55, 0.5 + openCurve * 0.7, 0.65 + openCurve * 0.55);
      beamMat.opacity = openCurve * 0.32;

      glowMesh.scale.setScalar(0.8 + openCurve * 0.65);
      glowMat.opacity = openCurve * 0.78;

      sparkMat1.opacity = Math.max(0, 1 - rawT * 1.15);
      sparkMat2.opacity = Math.max(0, 1 - rawT * 1.15);
      for (const p of particles) {
        const a = p.angle + rawT * 4.2;
        const r = p.radius * (0.7 + rawT * 0.65);
        p.mesh.position.set(Math.cos(a) * r, 0.08 + p.speedY * rawT, Math.sin(a) * r);
        p.mesh.rotation.y += 0.18;
        p.mesh.scale.setScalar(Math.max(0.02, (1 - rawT) * 1.1));
      }

      // Tile emerges cleanly up and settles out of the vortex
      const tileT = Math.min(1, rawT / 0.55);
      const easeOut = 1 - Math.pow(1 - tileT, 3);
      tileObj.position.y = targetY + (1 - easeOut) * 1.1 + Math.sin(tileT * Math.PI) * 0.15;
      tileObj.position.z = targetZ;
      tileObj.scale.setScalar(baseScale * (0.45 + easeOut * 0.55));
      tileObj.rotation.x = targetRotX;
      tileObj.rotation.z = targetRotZ;
      setTileOpacity(clonedMats, Math.min(1, tileT * 2.1));
    },
    dispose() {
      for (const g of geosToDispose) g.dispose();
      for (const m of matsToDispose) m.dispose();
    },
  };
}

/** Generic theme-colored particle burst & shockwave (for lightning / nature / star presets on custom themes) */
function createThemedBurstVfx(
  x: number,
  z: number,
  primaryHex: number,
  secondaryHex: number,
  style: 'lightning' | 'nature' | 'star'
): DiscardVfxInstance {
  const group = new THREE.Group();
  group.position.set(x, 0, z);

  const geosToDispose: THREE.BufferGeometry[] = [];
  const matsToDispose: THREE.Material[] = [];

  const ringGeo = new THREE.RingGeometry(0.32, 0.54, 32);
  const ringMat = new THREE.MeshBasicMaterial({
    color: primaryHex,
    transparent: true,
    opacity: 0.9,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  geosToDispose.push(ringGeo);
  matsToDispose.push(ringMat);
  const ringMesh = new THREE.Mesh(ringGeo, ringMat);
  ringMesh.rotation.x = -Math.PI / 2;
  ringMesh.position.y = 0.024;
  group.add(ringMesh);

  const haloGeo = new THREE.PlaneGeometry(1.7, 1.7);
  const haloMat = new THREE.MeshBasicMaterial({
    map: getSoftHaloTexture(),
    color: secondaryHex,
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  geosToDispose.push(haloGeo);
  matsToDispose.push(haloMat);
  const haloMesh = new THREE.Mesh(haloGeo, haloMat);
  haloMesh.rotation.x = -Math.PI / 2;
  haloMesh.position.y = 0.02;
  group.add(haloMesh);

  // Optional energy bolt for 'lightning' preset
  let boltGroup: THREE.Group | null = null;
  let boltMat: THREE.MeshBasicMaterial | null = null;
  if (style === 'lightning') {
    boltMat = new THREE.MeshBasicMaterial({
      color: primaryHex,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    matsToDispose.push(boltMat);
    const pts = [
      new THREE.Vector3(-0.3, 4.6, -0.2),
      new THREE.Vector3(0.25, 3.3, 0.14),
      new THREE.Vector3(-0.26, 2.0, -0.14),
      new THREE.Vector3(0.22, 0.9, 0.1),
      new THREE.Vector3(0, 0.06, 0),
    ];
    boltGroup = buildBoltSegments(pts, 0.06, boltMat, geosToDispose);
    group.add(boltGroup);
  }

  const pMat1 = new THREE.MeshBasicMaterial({
    color: primaryHex,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const pMat2 = new THREE.MeshBasicMaterial({
    color: secondaryHex,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  matsToDispose.push(pMat1, pMat2);

  const pGeo = style === 'star' ? getMiniStarGeometry() : new THREE.OctahedronGeometry(0.075, 0);
  if (style !== 'star') geosToDispose.push(pGeo);

  const particles: Array<{ mesh: THREE.Mesh; vx: number; vy: number; vz: number }> = [];
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + (i % 2) * 0.18;
    const spd = style === 'nature' ? 0.65 + (i % 3) * 0.25 : 0.95 + (i % 3) * 0.35;
    const m = new THREE.Mesh(pGeo, i % 2 === 0 ? pMat1 : pMat2);
    if (style === 'nature') m.scale.set(0.65, 1.35, 0.35);
    group.add(m);
    particles.push({
      mesh: m,
      vx: Math.cos(a) * spd,
      vy: style === 'nature' ? 1.05 + (i % 3) * 0.28 : 0.9 + (i % 4) * 0.3,
      vz: Math.sin(a) * spd,
    });
  }

  return {
    group,
    duration: 540,
    update(rawT, tileObj, clonedMats, baseScale, targetY, targetZ, targetRotX, targetRotZ) {
      const ringT = Math.min(1, rawT / 0.72);
      ringMesh.scale.set(0.45 + ringT * 1.75, 0.45 + ringT * 1.75, 1);
      ringMat.opacity = (1 - ringT) * 0.88;

      haloMesh.scale.setScalar(1.3 - rawT * 0.35);
      haloMat.opacity = Math.max(0, 1 - rawT * 1.35) * 0.85;

      if (boltGroup && boltMat) {
        const fade = rawT < 0.45 ? 1 - rawT / 0.45 : 0;
        boltGroup.visible = fade > 0.01;
        boltMat.opacity = fade * (0.7 + 0.3 * Math.sin(rawT * 90));
      }

      const st = Math.min(1, rawT / 0.9);
      pMat1.opacity = Math.max(0, 1 - st);
      pMat2.opacity = Math.max(0, 1 - st);
      for (const sp of particles) {
        const grav = style === 'nature' ? 0.85 : 1.45;
        sp.mesh.position.set(
          sp.vx * st,
          Math.max(0.04, 0.12 + sp.vy * st - grav * st * st),
          sp.vz * st
        );
        sp.mesh.rotation.x += 0.16;
        sp.mesh.rotation.y += 0.22;
        if (style !== 'nature') {
          sp.mesh.scale.setScalar(Math.max(0.02, (1 - st * 0.85) * 1.0));
        }
      }

      const tileT = Math.min(1, rawT / 0.45);
      const easeOut = 1 - Math.pow(1 - tileT, 3);
      tileObj.position.y = targetY + (1 - easeOut) * 1.15;
      tileObj.position.z = targetZ;
      tileObj.scale.setScalar(baseScale * (style === 'star' ? 0.55 + easeOut * 0.45 : 1 + (1 - easeOut) * 0.12));
      tileObj.rotation.x = targetRotX;
      tileObj.rotation.z = targetRotZ;
      setTileOpacity(clonedMats, Math.min(1, tileT * 2.2));
    },
    dispose() {
      for (const g of geosToDispose) g.dispose();
      for (const m of matsToDispose) m.dispose();
    },
  };
}

// ===================== Factory Entrypoint =====================

export function createDiscardVfxForTheme(
  tileTheme: TileThemeId,
  x: number,
  z: number
): DiscardVfxInstance {
  // Built-in 4 official themes keep their bespoke IP 3D animations
  if (tileTheme === 'pikachu') return createPikachuLightningVfx(x, z);
  if (tileTheme === 'doraemon') return createDoraemonDoorVfx(x, z);
  if (tileTheme === 'peashooter') return createPeashooterEarthVfx(x, z);
  if (tileTheme === 'kirby') return createKirbyStarDropVfx(x, z);
  if (tileTheme === 'classic') return createClassicVfx(x, z);

  // 1. If the community/local theme defines an AI-authored 3D scene-graph VFX, play it!
  const customVfx = tileThemeManager.getThemeVfx(tileTheme);
  if (customVfx) {
    return createSceneGraphVfx(x, z, customVfx, (svg, svgRef) =>
      tileThemeManager.resolveThemeVfxImage(tileTheme, svg, svgRef)
    );
  }

  // 2. Fallback: generic IP-free VFX tinted to the theme's own colors
  const meta = tileThemeManager.getThemeMeta(tileTheme);
  const preset = meta?.vfxPreset ?? 'classic';
  const primaryHex = meta?.swatch ? hexColorToNumber(meta.swatch, 0xf2cb74) : 0xf2cb74;
  const secondaryHex = meta?.swatchSecondary
    ? hexColorToNumber(meta.swatchSecondary, 0x38bdf8)
    : 0x38bdf8;

  switch (preset) {
    case 'portal':
      return createThemedPortalVfx(x, z, primaryHex, secondaryHex);
    case 'lightning':
    case 'nature':
    case 'star':
      return createThemedBurstVfx(x, z, primaryHex, secondaryHex, preset);
    default:
      return createClassicVfx(x, z);
  }
}
