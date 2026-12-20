import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  hexColorToNumber,
  resolveThemeSvgRef,
  type ThemePackManifest,
} from '@mahjong/shared';
import { Play, Sparkles, Volume2 } from 'lucide-react';
import { soundEngine } from '../audio/soundEngine';
import { createSceneGraphVfx } from '../three/sceneGraphVfx';
import { createDiscardVfxForTheme, type DiscardVfxInstance } from '../three/DiscardVfxFactory';
import { TILE_H_PX, TILE_W_PX, type ThemedTileRenderer } from '../three/themes/tileThemeTypes';

interface VfxPreviewCanvasProps {
  manifest: ThemePackManifest;
  renderer: ThemedTileRenderer;
  images?: Map<string, HTMLImageElement>;
}

function countActors(manifest: ThemePackManifest): number {
  let n = 0;
  const walk = (list: NonNullable<ThemePackManifest['vfx']>['actors']) => {
    for (const a of list) {
      n++;
      if (a.children) walk(a.children);
    }
  };
  if (manifest.vfx) walk(manifest.vfx.actors);
  return n;
}

export const VfxPreviewCanvas: React.FC<VfxPreviewCanvasProps> = ({
  manifest,
  renderer,
  images,
}) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const triggerPlayRef = useRef<((withAudio: boolean) => void) | null>(null);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const width = Math.max(240, host.clientWidth || 300);
    const height = 164;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0b2a22);

    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 40);
    camera.position.set(0, 3.1, 3.5);
    camera.lookAt(0, 0.35, 0);

    const webgl = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    webgl.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    webgl.setSize(width, height);
    webgl.toneMapping = THREE.ACESFilmicToneMapping;
    webgl.toneMappingExposure = 1.05;
    host.innerHTML = '';
    host.appendChild(webgl.domElement);

    // Warm tabletop lights
    const hemi = new THREE.HemisphereLight(0xfff7e6, 0x0b251c, 0.95);
    const key = new THREE.DirectionalLight(0xfff3d8, 1.35);
    key.position.set(2.4, 5.2, 2.8);
    scene.add(hemi, key);

    // Mini felt tabletop
    const feltGeo = new THREE.PlaneGeometry(10, 10);
    const feltMat = new THREE.MeshStandardMaterial({
      color: 0x0e4738,
      roughness: 0.88,
      metalness: 0.02,
    });
    const felt = new THREE.Mesh(feltGeo, feltMat);
    felt.rotation.x = -Math.PI / 2;
    scene.add(felt);

    // Render 1-Tiao sample tile face texture from the AI theme renderer
    const faceCanvas = document.createElement('canvas');
    faceCanvas.width = TILE_W_PX;
    faceCanvas.height = TILE_H_PX;
    const fctx = faceCanvas.getContext('2d')!;
    renderer.renderFace(fctx, 18, false);
    const faceTex = new THREE.CanvasTexture(faceCanvas);
    faceTex.colorSpace = THREE.SRGBColorSpace;
    faceTex.needsUpdate = true;

    const tileGroup = new THREE.Group();
    const bodyGeo = new THREE.BoxGeometry(0.76, 1.02, 0.24);
    const bodyMat = new THREE.MeshStandardMaterial({
      color: hexColorToNumber(manifest.meta.bodyColor, 0xf2ebd9),
      roughness: 0.35,
      transparent: true,
      opacity: 1,
    });
    const backGeo = new THREE.BoxGeometry(0.76, 1.02, 0.14);
    const backMat = new THREE.MeshStandardMaterial({
      color: hexColorToNumber(manifest.meta.backColor ?? manifest.meta.swatch, 0x16805f),
      roughness: 0.3,
      transparent: true,
      opacity: 1,
    });
    const faceGeo = new THREE.PlaneGeometry(0.72, 0.96);
    const faceMat = new THREE.MeshStandardMaterial({
      map: faceTex,
      roughness: 0.36,
      transparent: true,
      opacity: 1,
    });

    const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
    const backMesh = new THREE.Mesh(backGeo, backMat);
    backMesh.position.z = -0.18;
    const faceMesh = new THREE.Mesh(faceGeo, faceMat);
    faceMesh.position.z = 0.125;
    tileGroup.add(bodyMesh, backMesh, faceMesh);

    const targetY = 0.22;
    const targetRotX = -Math.PI / 2;
    tileGroup.position.set(0, targetY, 0);
    tileGroup.rotation.set(targetRotX, 0, 0);
    scene.add(tileGroup);

    const tileMats = [bodyMat, backMat, faceMat];
    let activeVfx: DiscardVfxInstance | null = null;
    let startTime = 0;
    let rafId = 0;
    let disposed = false;

    const cleanupVfx = () => {
      if (activeVfx) {
        scene.remove(activeVfx.group);
        activeVfx.dispose();
        activeVfx = null;
      }
    };

    const resolveImage = (svg?: string, svgRef?: string): HTMLImageElement | null => {
      if (!images) return null;
      if (svg) {
        const hit = images.get(svg);
        if (hit) return hit;
      }
      if (svgRef) {
        const refVal = resolveThemeSvgRef(manifest, svgRef);
        if (refVal) return images.get(refVal) ?? null;
      }
      return null;
    };

    const startPlayback = (withAudio: boolean) => {
      if (disposed) return;
      cleanupVfx();
      if (manifest.vfx) {
        activeVfx = createSceneGraphVfx(0, 0, manifest.vfx, resolveImage);
      } else {
        activeVfx = createDiscardVfxForTheme('classic', 0, 0);
      }
      scene.add(activeVfx.group);
      startTime = performance.now();
      setPlaying(true);
      if (withAudio) {
        soundEngine.playDiscardPreview(manifest.sfx, manifest.meta.sfxPreset);
      }
    };

    triggerPlayRef.current = startPlayback;

    const animate = () => {
      if (disposed) return;
      rafId = requestAnimationFrame(animate);
      if (activeVfx) {
        const rawT = Math.min(1, Math.max(0, (performance.now() - startTime) / activeVfx.duration));
        activeVfx.update(rawT, tileGroup, tileMats, 1, targetY, 0, targetRotX, 0);
        if (rawT >= 1) {
          cleanupVfx();
          tileGroup.position.set(0, targetY, 0);
          tileGroup.rotation.set(targetRotX, 0, 0);
          tileGroup.scale.setScalar(1);
          for (const m of tileMats) m.opacity = 1;
          setPlaying(false);
        }
      }
      webgl.render(scene, camera);
    };

    // Play a silent initial pass so user immediately sees AI's 3D VFX
    startPlayback(false);
    animate();

    return () => {
      disposed = true;
      triggerPlayRef.current = null;
      cancelAnimationFrame(rafId);
      cleanupVfx();
      feltGeo.dispose();
      feltMat.dispose();
      bodyGeo.dispose();
      bodyMat.dispose();
      backGeo.dispose();
      backMat.dispose();
      faceGeo.dispose();
      faceMat.dispose();
      faceTex.dispose();
      webgl.dispose();
    };
  }, [manifest, renderer, images]);

  const handlePlay = useCallback(() => {
    triggerPlayRef.current?.(true);
  }, []);

  const actorCount = countActors(manifest);
  const emitterCount = manifest.vfx?.emitters.length ?? 0;
  const sfxCount = manifest.sfx?.events.length ?? 0;

  return (
    <div className="p-3 rounded-xl bg-[#071329]/95 border border-[#2b477c] flex flex-col sm:flex-row items-stretch gap-3">
      <div className="relative sm:w-[300px] shrink-0 rounded-xl overflow-hidden border border-[#d4a955]/35 bg-[#0b2a22]">
        <div ref={hostRef} className="w-full h-[164px]" />
        <button
          type="button"
          onClick={handlePlay}
          className="absolute bottom-2 right-2 px-2.5 py-1 rounded-lg ms-btn-gold text-[11px] font-extrabold inline-flex items-center gap-1 shadow-lg"
        >
          <Play className="w-3 h-3 fill-current" />
          <span>{playing ? '重播特效+音效' : '试播特效+音效'}</span>
        </button>
      </div>

      <div className="flex-1 flex flex-col justify-between gap-2 text-xs">
        <div className="space-y-1.5">
          <div className="flex items-center gap-1.5 font-bold text-[#f3d68f]">
            <Sparkles className="w-3.5 h-3.5 text-[#f2cb74]" />
            <span>AI 原创 3D 出牌特效与合成音效</span>
          </div>

          <div className="flex flex-wrap gap-1.5 text-[10px]">
            {manifest.vfx ? (
              <>
                <span className="px-2 py-0.5 rounded bg-emerald-950/60 border border-emerald-500/35 text-emerald-200">
                  已包含 AI 3D 特效（{manifest.vfx.durationMs}ms）
                </span>
                <span className="px-2 py-0.5 rounded bg-[#10254b] text-[#bcd4f5]">
                  3D 元件 {actorCount} 个
                </span>
                <span className="px-2 py-0.5 rounded bg-[#10254b] text-[#bcd4f5]">
                  粒子发射器 {emitterCount} 组
                </span>
              </>
            ) : (
              <span className="px-2 py-0.5 rounded bg-[#10254b] text-[#9eb9e2]">
                未提供自定义 vfx，自动使用主题色通用特效
              </span>
            )}

            {sfxCount > 0 ? (
              <span className="px-2 py-0.5 rounded bg-sky-950/60 border border-sky-400/35 text-sky-200 inline-flex items-center gap-1">
                <Volume2 className="w-3 h-3" />
                <span>AI 合成音效 {sfxCount} 段</span>
              </span>
            ) : (
              <span className="px-2 py-0.5 rounded bg-[#10254b] text-[#9eb9e2]">
                使用默认清脆骨牌音效
              </span>
            )}
          </div>
        </div>

        <p className="text-[11px] leading-relaxed text-[#8eaad6]">
          全部牌面、3D 出牌特效与音效均由 AI 按标准化提示词自动设计。如需修改特效或音效，直接告诉你的 AI 调整后重新粘贴导入即可。
        </p>
      </div>
    </div>
  );
};
