import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import {
  WIND_NAMES,
  type GameStateView,
  type Meld,
  type TileInstance,
  type TileKind,
} from '@mahjong/shared';
import {
  getTileBackTexture,
  getTileFaceTexture,
  getTileNormalTexture,
  prewarmTileThemeTextures,
} from './tileTextureFactory';
import { TILE_THEME_MAP, type TileThemeId } from './themes/tileThemeTypes';
import { createDiscardVfxForTheme, type DiscardVfxInstance } from './DiscardVfxFactory';
import { soundEngine } from '../audio/soundEngine';
import {
  createCompassCanvasTexture,
  getBrushedMetalNormalMap,
  getContactShadowTexture,
  getDiceFaceTexture,
  getFeltPBRMaps,
  getFeltTexture,
  getInkScreenTexture,
  getIvoryMicroNormalMap,
  getLanternPaperTexture,
  getParlorFloorNormalMap,
  getParlorFloorTexture,
  getWoodTextures,
} from './tableTextures';
import type { AOQuality, CameraPreset, HandTileScreenPos, TableTheme } from '../store/gameStore';

const TILE_W = 0.74;
const TILE_H = 0.98;
const TILE_D = 0.46;

interface ThemeColors {
  back: number;
  backClearcoat: number;
  bg: number;
  fog: number;
}

const DICE_REST_Y = 0.095 + 0.2 + 0.002; // flush on top of center compass plate (y=0.095)

/** Exact flat-lying Euler (rx, rz) placing pip face 1..6 straight UP (+Y) for BoxGeometry [1,6,2,5,3,4] */
const DICE_PIP_ROTATION: Record<number, { rx: number; rz: number }> = {
  1: { rx: 0, rz: Math.PI / 2 },
  6: { rx: 0, rz: -Math.PI / 2 },
  2: { rx: 0, rz: 0 },
  5: { rx: Math.PI, rz: 0 },
  3: { rx: -Math.PI / 2, rz: 0 },
  4: { rx: Math.PI / 2, rz: 0 },
};

const THEMES: Record<TableTheme, ThemeColors> = {
  emerald: {
    back: 0x0e7858,
    backClearcoat: 0.36,
    bg: 0x1a2621,
    fog: 0x1a2621,
  },
  jade: {
    back: 0x146c87,
    backClearcoat: 0.36,
    bg: 0x17242c,
    fog: 0x17242c,
  },
  indigo: {
    back: 0x253d7d,
    backClearcoat: 0.36,
    bg: 0x161d30,
    fog: 0x161d30,
  },
};

const CAMERA_TARGETS: Record<CameraPreset, { pos: THREE.Vector3; look: THREE.Vector3 }> = {
  standard: {
    pos: new THREE.Vector3(0, 11.2, 12.6),
    look: new THREE.Vector3(0, -0.2, 2.05),
  },
  overhead: {
    pos: new THREE.Vector3(0, 16.8, 4.2),
    look: new THREE.Vector3(0, 0, 0.35),
  },
  closeup: {
    pos: new THREE.Vector3(0, 9.0, 10.6),
    look: new THREE.Vector3(0, -0.15, 2.85),
  },
};

interface InteractiveTileMeta {
  role: 'hand' | 'table';
  tileId?: number;
  tileKind: TileKind;
  baseY: number;
}

interface DiscardDropAnim {
  tileId: number;
  obj: THREE.Group;
  baseScale: number;
  targetY: number;
  targetZ: number;
  targetRotX: number;
  targetRotZ: number;
  startTime: number;
  duration: number;
  activeDropMats: THREE.MeshPhysicalMaterial[];
  restorePairs: Array<{ mesh: THREE.Mesh; originalMat: THREE.Material; part: string }>;
  contactShadowMesh: THREE.Mesh;
  contactShadowMat: THREE.MeshBasicMaterial;
  contactShadowTargetMat: THREE.MeshBasicMaterial;
  vfx: DiscardVfxInstance;
  shouldShowPointerOnEnd: boolean;
}

interface HighlightableTileRef {
  obj: THREE.Group;
  kind: TileKind;
  seatStyle: { tileTheme: TileThemeId; backColor: string };
  isLocalHand: boolean;
  isFlatTable: boolean;
  tileId?: number;
  baseY: number;
  scale: number;
  shadowMesh?: THREE.Mesh;
  ivoryMesh: THREE.Mesh;
  faceMesh?: THREE.Mesh;
  lastSelected: boolean;
  lastHighlighted: boolean;
}

interface WallStackSlot {
  bottomMesh: THREE.Group;
  topMesh: THREE.Group;
  groundShadow: THREE.Mesh;
  seamShadow: THREE.Mesh;
  worldPosTop: THREE.Vector3;
  worldPosBottom: THREE.Vector3;
}

interface DealTileFlight {
  obj: THREE.Group;
  shadow?: THREE.Mesh;
  fromLocal: THREE.Vector3;
  targetLocal: THREE.Vector3;
  fromRotX: number;
  targetRotX: number;
  startTime: number;
  duration: number;
  isSelfHand: boolean;
  isFlower: boolean;
  landed: boolean;
}

interface DealWallStep {
  time: number;
  headDrawn: number;
  tailDrawn: number;
  sound: 'deal' | 'flower' | 'sort';
  stepIdx: number;
}

interface OpeningCeremonyState {
  startTime: number;
  endTime: number;
  wallTotal: number;
  targetHeadDrawn: number;
  targetTailDrawn: number;
  steps: DealWallStep[];
  nextStepIdx: number;
  flights: DealTileFlight[];
  sortWaveStart: number;
  sortWaveDuration: number;
  sortSoundPlayed: boolean;
}

/**
 * Custom GTAOPass tailored for the 3D Mahjong table:
 * - Excludes transparent VFX meshes, contact-shadow decals, and floating pointers from the AO G-buffer
 *   so they never produce dark square artifacts or ghost shadows.
 * - Caps internal AO render-target resolution so Retina/4K displays stay at a silky 60fps.
 * - Properly disposes all GPU shader/texture resources on teardown.
 */
class MahjongGTAOPass extends GTAOPass {
  private resolutionScale = 1.0;
  private fullWidth: number;
  private fullHeight: number;

  constructor(scene: THREE.Scene, camera: THREE.Camera, width: number, height: number) {
    super(scene, camera, width, height);
    this.fullWidth = width;
    this.fullHeight = height;
  }

  public setResolutionScale(scale: number): void {
    this.resolutionScale = scale;
    this.setSize(this.fullWidth, this.fullHeight);
  }

  public override setSize(width: number, height: number): void {
    this.fullWidth = Math.max(1, Math.round(width));
    this.fullHeight = Math.max(1, Math.round(height));
    const maxDim = Math.max(this.fullWidth, this.fullHeight);
    const maxAllowed = Math.round(1600 * this.resolutionScale);
    const capFactor = maxDim > maxAllowed ? maxAllowed / maxDim : this.resolutionScale;
    const aoW = Math.max(1, Math.round(this.fullWidth * capFactor));
    const aoH = Math.max(1, Math.round(this.fullHeight * capFactor));
    super.setSize(aoW, aoH);
  }

  public override overrideVisibility(): void {
    const cache = (this as unknown as { _visibilityCache: Map<THREE.Object3D, boolean> })
      ._visibilityCache;
    this.scene.traverse((object) => {
      cache.set(object, object.visible);
      if (
        (object as THREE.Points).isPoints ||
        (object as THREE.Line).isLine ||
        object.userData?.excludeFromAO
      ) {
        object.visible = false;
        return;
      }
      if ((object as THREE.Mesh).isMesh) {
        const mat = (object as THREE.Mesh).material;
        const isTransparent = Array.isArray(mat)
          ? mat.some((m) => m.transparent)
          : Boolean(mat && mat.transparent);
        if (isTransparent) {
          object.visible = false;
        }
      }
    });
  }

  public override dispose(): void {
    super.dispose();
    const internal = this as unknown as {
      gtaoMaterial?: THREE.Material;
      blendMaterial?: THREE.Material;
      depthTexture?: THREE.Texture;
    };
    internal.gtaoMaterial?.dispose();
    internal.blendMaterial?.dispose();
    internal.depthTexture?.dispose();
  }
}

export interface Table3DCallbacks {
  onSelectTile: (tileId: number | null) => void;
  onDiscardTile: (tileId: number) => void;
  onHoverKind: (kind: TileKind | null) => void;
  onHandScreenPositions: (positions: HandTileScreenPos[]) => void;
}

/** Builds a rounded rectangle THREE.Shape centered at (0,0) */
function createRoundedRectShape(w: number, h: number, r: number): THREE.Shape {
  const s = new THREE.Shape();
  const hw = w / 2;
  const hh = h / 2;
  s.moveTo(-hw + r, -hh);
  s.lineTo(hw - r, -hh);
  s.quadraticCurveTo(hw, -hh, hw, -hh + r);
  s.lineTo(hw, hh - r);
  s.quadraticCurveTo(hw, hh, hw - r, hh);
  s.lineTo(-hw + r, hh);
  s.quadraticCurveTo(-hw, hh, -hw, hh - r);
  s.lineTo(-hw, -hh + r);
  s.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
  return s;
}

/** Creates a normalized planar-UV rounded face plate geometry */
function createFacePlateGeometry(w: number, h: number, r: number): THREE.ShapeGeometry {
  const shape = createRoundedRectShape(w, h, r);
  const geo = new THREE.ShapeGeometry(shape, 8);
  const pos = geo.attributes.position;
  const uvs = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    uvs[i * 2] = (x + w / 2) / w;
    uvs[i * 2 + 1] = (y + h / 2) / h;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  return geo;
}

export class MahjongTable3D {
  private container: HTMLElement;
  private callbacks: Table3DCallbacks;

  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private renderer: THREE.WebGLRenderer;
  private composer: EffectComposer;
  private renderPass: RenderPass;
  private gtaoPass: MahjongGTAOPass;
  private outputPass: OutputPass;
  private envRT: THREE.WebGLRenderTarget;
  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2(-99, -99);

  // Shared two-tone rounded 3D tile geometries + grounded contact shadow geometry
  private ivoryBodyGeo: THREE.ExtrudeGeometry;
  private jadeBackGeo: THREE.ExtrudeGeometry;
  private facePlateGeo: THREE.ShapeGeometry;
  private contactShadowGeo: THREE.PlaneGeometry;

  // Shared PBR materials + per-seat style material caches + ground AO uniform
  private tableGroundAOUniform = { value: 1.0 };
  private contactShadowMat: THREE.MeshBasicMaterial;
  private contactShadowLiftedMat: THREE.MeshBasicMaterial;
  private wallSeamShadowMat: THREE.MeshBasicMaterial;
  private ivorySelectedMat: THREE.MeshPhysicalMaterial;
  private ivoryHighlightMat: THREE.MeshPhysicalMaterial;
  // Persistent pre-compiled transparent materials reused by discard drop animations (zero shader compile / clone stall)
  private dropIvoryMat: THREE.MeshPhysicalMaterial;
  private dropBackMat: THREE.MeshPhysicalMaterial;
  private dropFaceMat: THREE.MeshPhysicalMaterial;
  private dropBackArtMat: THREE.MeshPhysicalMaterial;
  private dropContactShadowMat: THREE.MeshBasicMaterial;
  private feltMat: THREE.MeshStandardMaterial;
  private woodMat: THREE.MeshPhysicalMaterial;
  private brassMat: THREE.MeshStandardMaterial;
  private parlorFloorMat!: THREE.MeshStandardMaterial;
  private parlorScreenMat!: THREE.MeshStandardMaterial;
  private cushionMat!: THREE.MeshStandardMaterial;
  private lanternLights: THREE.PointLight[] = [];
  private lanternPaperMat: THREE.MeshStandardMaterial | null = null;
  private parlorDisposables: Array<{ dispose: () => void }> = [];
  private ivoryMatCache = new Map<TileThemeId, THREE.MeshPhysicalMaterial>();
  private backCapMatCache = new Map<string, THREE.MeshPhysicalMaterial>();
  private faceMatCache = new Map<string, THREE.MeshPhysicalMaterial>();
  private backArtMatCache = new Map<TileThemeId, THREE.MeshPhysicalMaterial>();
  private tableTheme: TableTheme;
  private tileTheme: TileThemeId;
  private customBackColor: string;
  private aoQuality: AOQuality;

  // Scene groups & dynamic elements
  private dynamicGroup = new THREE.Group();
  private wallGroup = new THREE.Group();
  private wallSlots: WallStackSlot[] = [];
  private wallBuildKey = '';
  private wallHeadStartStack = 0;
  private handItems: Array<{ obj: THREE.Group; meta: InteractiveTileMeta; targetY: number }> = [];
  private highlightableTiles: HighlightableTileRef[] = [];
  private handPickMeshes: THREE.Mesh[] = [];
  private tablePickMeshes: THREE.Mesh[] = [];
  private turnIndicators: THREE.Mesh[] = [];
  private compassTopMesh!: THREE.Mesh;
  private compassKey = '';
  private compassTex: THREE.CanvasTexture | null = null;
  private latestPointerGroup: THREE.Group;
  private diceMeshes: THREE.Mesh[] = [];
  private diceShadowMeshes: THREE.Mesh[] = [];
  private diceShadowMats: THREE.MeshBasicMaterial[] = [];
  private diceTargets: Array<{ rx: number; ry: number; rz: number }> = [
    { rx: 0, ry: 0.32, rz: Math.PI / 2 },
    { rx: Math.PI / 2, ry: -0.42, rz: 0 },
  ];
  private diceAnimUntil = 0;
  private diceAnimDuration = 980;
  private openingCeremony: OpeningCeremonyState | null = null;
  private pendingOpeningStart = false;

  // Interaction & state
  private currentState: GameStateView | null = null;
  private selectedTileId: number | null = null;
  private hoveredTileId: number | null = null;
  private highlightedKind: TileKind | null = null;
  private cameraPreset: CameraPreset = 'standard';
  private curLookAt = new THREE.Vector3(0, -0.2, 2.05);
  private adaptiveCamPos = new THREE.Vector3().copy(CAMERA_TARGETS.standard.pos);
  private adaptiveCamLook = new THREE.Vector3().copy(CAMERA_TARGETS.standard.look);
  private adaptiveTargetFov = 42;
  private resizeObserver: ResizeObserver | null = null;
  private pendingDropTileId: number | null = null;
  private pendingDropStartTime = 0;
  private lastAnimatedDiscardId: number | null = null;
  private activeDrop: DiscardDropAnim | null = null;
  private lastEventSeq = 0;
  private lastEventTimestamp = 0;

  private activePointerId: number | null = null;
  private dragTileId: number | null = null;
  private dragTileWasSelected = false;
  private dragStartX = 0;
  private dragStartY = 0;
  private isTouchScrubbing = false;
  private dragVisualLift = 0;
  private lastClickTileId: number | null = null;
  private lastClickTime = 0;

  private rafId = 0;
  private disposed = false;
  private lastPosBroadcast = 0;
  private lastBroadcastPositions: HandTileScreenPos[] = [];
  private readonly tempRotMat = new THREE.Matrix4();
  private readonly tempProjVec = new THREE.Vector3();

  constructor(
    container: HTMLElement,
    callbacks: Table3DCallbacks,
    initialTheme: TableTheme = 'emerald',
    initialTileTheme: TileThemeId = 'classic',
    initialCustomBackColor = '#16805f',
    initialAOQuality: AOQuality = 'high'
  ) {
    this.container = container;
    this.callbacks = callbacks;
    this.tableTheme = initialTheme;
    this.tileTheme = initialTileTheme;
    this.customBackColor = initialCustomBackColor;
    this.aoQuality = initialAOQuality;
    const theme = THEMES[initialTheme];

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(theme.bg);
    this.scene.fog = new THREE.FogExp2(theme.fog, 0.0115);

    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    // Keep near tight (0.5) for GTAO depth precision while far=115 accommodates pulled-back portrait cameras
    this.camera = new THREE.PerspectiveCamera(42, w / h, 0.5, 115);
    this.updateAdaptiveCameraTarget(true);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    const isSmallTouch =
      (window.matchMedia?.('(pointer: coarse)').matches || 'ontouchstart' in window) &&
      Math.min(w, h) < 820;
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isSmallTouch ? 1.75 : 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.9;
    this.renderer.domElement.style.touchAction = 'none';
    this.renderer.domElement.style.userSelect = 'none';
    this.renderer.domElement.style.webkitUserSelect = 'none';
    container.appendChild(this.renderer.domElement);

    // Postprocessing pipeline with WebGL2 MSAA + Ground Truth Ambient Occlusion (GTAO) + ACES OutputPass
    const msaaSamples = this.renderer.capabilities.isWebGL2 ? 4 : 0;
    const composerTarget = new THREE.WebGLRenderTarget(w, h, {
      type: THREE.HalfFloatType,
      samples: msaaSamples,
    });
    this.composer = new EffectComposer(this.renderer, composerTarget);
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.composer.setSize(w, h);

    this.renderPass = new RenderPass(this.scene, this.camera);
    this.composer.addPass(this.renderPass);

    this.gtaoPass = new MahjongGTAOPass(this.scene, this.camera, w, h);
    this.gtaoPass.output = GTAOPass.OUTPUT.Default;
    this.gtaoPass.setSceneClipBox(
      new THREE.Box3(new THREE.Vector3(-9.6, -0.8, -9.6), new THREE.Vector3(9.6, 3.2, 9.6))
    );
    this.composer.addPass(this.gtaoPass);

    this.outputPass = new OutputPass();
    this.composer.addPass(this.outputPass);

    // Subtle IBL Environment Map for natural rim depth without overexposure
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = 0.36;
    pmrem.dispose();

    // Build shared rounded beveled two-tone tile geometries
    const bevel = 0.042;
    const bodyShape = createRoundedRectShape(TILE_W - bevel * 2, TILE_H - bevel * 2, 0.068);
    this.ivoryBodyGeo = new THREE.ExtrudeGeometry(bodyShape, {
      depth: TILE_D * 0.56,
      bevelEnabled: true,
      bevelThickness: bevel,
      bevelSize: bevel,
      bevelSegments: 4,
      curveSegments: 6,
    });
    // Shift so front ivory face sits at z = +TILE_D / 2
    this.ivoryBodyGeo.translate(0, 0, TILE_D / 2 - TILE_D * 0.56 - bevel);

    const backBevel = 0.038;
    const backShape = createRoundedRectShape(TILE_W - backBevel * 2, TILE_H - backBevel * 2, 0.068);
    this.jadeBackGeo = new THREE.ExtrudeGeometry(backShape, {
      depth: TILE_D * 0.32,
      bevelEnabled: true,
      bevelThickness: backBevel,
      bevelSize: backBevel,
      bevelSegments: 4,
      curveSegments: 6,
    });
    // Shift so glossy colored back sits flush at z = -TILE_D / 2
    this.jadeBackGeo.translate(0, 0, -TILE_D / 2 + backBevel);

    this.facePlateGeo = createFacePlateGeometry(TILE_W * 0.9, TILE_H * 0.91, 0.062);
    this.contactShadowGeo = new THREE.PlaneGeometry(1, 1);

    const contactShadowTex = getContactShadowTexture();
    this.contactShadowMat = new THREE.MeshBasicMaterial({
      map: contactShadowTex,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    this.contactShadowLiftedMat = new THREE.MeshBasicMaterial({
      map: contactShadowTex,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    this.wallSeamShadowMat = new THREE.MeshBasicMaterial({
      map: contactShadowTex,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });

    // Shared tactile satin/matte PBR materials with tangent-space normal maps
    const ivoryNormal = getIvoryMicroNormalMap();
    this.ivorySelectedMat = this.applyTableGroundAO(
      new THREE.MeshPhysicalMaterial({
        color: 0xf7e1a8,
        emissive: 0x854d0e,
        emissiveIntensity: 0.32,
        normalMap: ivoryNormal,
        normalScale: new THREE.Vector2(0.18, 0.18),
        roughness: 0.42,
        clearcoat: 0.28,
        clearcoatRoughness: 0.3,
      })
    );
    this.ivoryHighlightMat = this.applyTableGroundAO(
      new THREE.MeshPhysicalMaterial({
        color: 0xcbeafa,
        emissive: 0x0369a1,
        emissiveIntensity: 0.36,
        normalMap: ivoryNormal,
        normalScale: new THREE.Vector2(0.18, 0.18),
        roughness: 0.42,
        clearcoat: 0.28,
        clearcoatRoughness: 0.3,
      })
    );

    // Pre-allocated transparent materials for discard drop VFX (reused every turn -> zero material.clone() & zero GPU shader compile stalls)
    const warmFaceTex = getTileFaceTexture(0, initialTileTheme);
    const warmNormalTex = getTileNormalTexture(0, initialTileTheme);
    this.dropIvoryMat = new THREE.MeshPhysicalMaterial({
      color: 0xf0e6d2,
      normalMap: ivoryNormal,
      normalScale: new THREE.Vector2(0.18, 0.18),
      roughness: 0.46,
      metalness: 0.01,
      clearcoat: 0.22,
      clearcoatRoughness: 0.36,
      transparent: true,
      opacity: 1,
    });
    this.dropBackMat = new THREE.MeshPhysicalMaterial({
      color: 0x16805f,
      normalMap: ivoryNormal,
      normalScale: new THREE.Vector2(0.16, 0.16),
      roughness: 0.34,
      metalness: 0.02,
      clearcoat: 0.36,
      clearcoatRoughness: 0.26,
      transparent: true,
      opacity: 1,
    });
    this.dropFaceMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: warmFaceTex,
      normalMap: warmNormalTex,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughness: 0.44,
      metalness: 0.01,
      clearcoat: 0.2,
      clearcoatRoughness: 0.4,
      transparent: true,
      opacity: 1,
    });
    this.dropBackArtMat = new THREE.MeshPhysicalMaterial({
      map: warmFaceTex,
      normalMap: ivoryNormal,
      normalScale: new THREE.Vector2(0.14, 0.14),
      roughness: 0.36,
      metalness: 0.02,
      clearcoat: 0.3,
      clearcoatRoughness: 0.28,
      transparent: true,
      opacity: 1,
    });
    this.dropContactShadowMat = this.contactShadowMat.clone();

    const feltPBR = getFeltPBRMaps();
    this.feltMat = new THREE.MeshStandardMaterial({
      map: getFeltTexture(initialTheme),
      normalMap: feltPBR.normalMap,
      normalScale: new THREE.Vector2(0.9, 0.9),
      roughnessMap: feltPBR.roughnessMap,
      roughness: 1.0,
      metalness: 0.0,
    });

    const wood = getWoodTextures();
    this.woodMat = new THREE.MeshPhysicalMaterial({
      map: wood.map,
      normalMap: wood.normalMap,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughnessMap: wood.roughnessMap,
      roughness: 0.72,
      metalness: 0.04,
      clearcoat: 0.16,
      clearcoatRoughness: 0.45,
    });

    this.brassMat = new THREE.MeshStandardMaterial({
      color: 0xc9a54d,
      normalMap: getBrushedMetalNormalMap(),
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughness: 0.4,
      metalness: 0.82,
    });

    this.setupLights();
    this.buildLuxuryTable();
    this.latestPointerGroup = this.buildLatestPointer();
    this.scene.add(this.latestPointerGroup);
    this.scene.add(this.wallGroup);
    this.scene.add(this.dynamicGroup);

    this.applyAOQuality(this.aoQuality);
    this.precompileDropShaders();
    prewarmTileThemeTextures(initialTileTheme);
    this.bindEvents();
    this.animate();
  }

  /** Pre-compiles transparent discard-drop shader programs once at startup so the first discard never stutters */
  private precompileDropShaders(): void {
    const warmGroup = new THREE.Group();
    warmGroup.position.set(0, -10, 0);
    warmGroup.scale.setScalar(0.001);
    const m1 = new THREE.Mesh(this.ivoryBodyGeo, this.dropIvoryMat);
    const m2 = new THREE.Mesh(this.jadeBackGeo, this.dropBackMat);
    const m3 = new THREE.Mesh(this.facePlateGeo, this.dropFaceMat);
    const m4 = new THREE.Mesh(this.facePlateGeo, this.dropBackArtMat);
    warmGroup.add(m1, m2, m3, m4);
    this.scene.add(warmGroup);
    try {
      this.renderer.compile(this.scene, this.camera);
    } catch {
      // Ignore compile errors in non-standard WebGL environments
    }
    this.scene.remove(warmGroup);
  }

  /**
   * Injects subtle physically-based world-Y tabletop proximity occlusion into tile/dice materials.
   * Side walls and lower bevels touching the dark wool felt (worldY -> 0) naturally lose ambient/bounce
   * light, while upward-facing tile faces remain completely crisp and bright.
   */
  private applyTableGroundAO<T extends THREE.MeshPhysicalMaterial>(mat: T): T {
    const aoUniform = this.tableGroundAOUniform;
    mat.customProgramCacheKey = () => 'mahjong-table-ground-ao-v1';
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTableGroundAO = aoUniform;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
varying float vTileWorldY;
varying float vTileWorldNormalY;`
        )
        .replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>
vec4 aoWorldPos = modelMatrix * vec4( transformed, 1.0 );
vTileWorldY = aoWorldPos.y;
vTileWorldNormalY = normalize( mat3( modelMatrix ) * objectNormal ).y;`
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
uniform float uTableGroundAO;
varying float vTileWorldY;
varying float vTileWorldNormalY;`
        )
        .replace(
          '#include <aomap_fragment>',
          `#include <aomap_fragment>
if ( uTableGroundAO > 0.001 ) {
  float nearTable = 1.0 - smoothstep( 0.0, 0.28, max( 0.0, vTileWorldY ) );
  float sideOrBottom = 1.0 - smoothstep( 0.25, 0.85, vTileWorldNormalY );
  float groundOcc = 1.0 - nearTable * sideOrBottom * 0.42 * uTableGroundAO;
  reflectedLight.indirectDiffuse *= groundOcc;
  reflectedLight.directDiffuse *= mix( 1.0, groundOcc, 0.45 );
  #if defined( USE_CLEARCOAT )
    clearcoatSpecularIndirect *= groundOcc;
  #endif
  #if defined( USE_ENVMAP ) && defined( STANDARD )
    float gDotNV = saturate( dot( geometryNormal, geometryViewDir ) );
    reflectedLight.indirectSpecular *= computeSpecularOcclusion( gDotNV, groundOcc, material.roughness );
  #endif
}`
        );
    };
    return mat;
  }

  /** Creates a soft grounded contact occlusion decal on the tabletop beneath a resting tile */
  private createContactShadow(
    width: number,
    depth: number,
    x: number,
    y: number,
    z: number,
    yawZ = 0,
    mat: THREE.MeshBasicMaterial = this.contactShadowMat
  ): THREE.Mesh {
    const shadow = new THREE.Mesh(this.contactShadowGeo, mat);
    shadow.rotation.x = -Math.PI / 2;
    shadow.rotation.z = yawZ;
    shadow.scale.set(width, depth, 1);
    shadow.position.set(x, y, z);
    shadow.userData.excludeFromAO = true;
    return shadow;
  }

  private applyAOQuality(quality: AOQuality): void {
    this.aoQuality = quality;
    const enabled = quality !== 'off';

    if (quality === 'high') {
      this.gtaoPass.enabled = true;
      this.gtaoPass.setResolutionScale(1.0);
      this.gtaoPass.blendIntensity = 0.86;
      this.gtaoPass.updateGtaoMaterial({
        radius: 0.56,
        distanceExponent: 1.55,
        thickness: 0.72,
        distanceFallOff: 0.88,
        scale: 1.38,
        samples: 16,
        screenSpaceRadius: false,
      });
      this.gtaoPass.updatePdMaterial({
        lumaPhi: 10,
        depthPhi: 2,
        normalPhi: 3.2,
        radius: 4.2,
        radiusExponent: 2,
        rings: 2,
        samples: 16,
      });
      this.tableGroundAOUniform.value = 1.0;
      this.renderer.toneMappingExposure = 0.9;
    } else if (quality === 'medium') {
      this.gtaoPass.enabled = true;
      this.gtaoPass.setResolutionScale(0.65);
      this.gtaoPass.blendIntensity = 0.82;
      this.gtaoPass.updateGtaoMaterial({
        radius: 0.56,
        distanceExponent: 1.55,
        thickness: 0.72,
        distanceFallOff: 0.88,
        scale: 1.34,
        samples: 12,
        screenSpaceRadius: false,
      });
      this.gtaoPass.updatePdMaterial({
        lumaPhi: 10,
        depthPhi: 2,
        normalPhi: 3.2,
        radius: 3.6,
        radiusExponent: 2,
        rings: 2,
        samples: 8,
      });
      this.tableGroundAOUniform.value = 1.0;
      this.renderer.toneMappingExposure = 0.9;
    } else {
      this.gtaoPass.enabled = false;
      this.tableGroundAOUniform.value = 0.0;
      this.renderer.toneMappingExposure = 0.84;
    }

    this.contactShadowMat.visible = enabled;
    this.contactShadowLiftedMat.visible = enabled;
    this.wallSeamShadowMat.visible = enabled;
    for (const m of this.diceShadowMeshes) {
      m.visible = enabled;
    }
  }

  private setupLights(): void {
    // Balanced warm tea-parlor ambient (illuminates surrounding wood floor & props softly without washing out tiles)
    const hemi = new THREE.HemisphereLight(0xfef1db, 0x2c2219, 0.62);
    this.scene.add(hemi);

    // Overhead warm chandelier spotlight casting soft shadows onto the matte felt
    const spot = new THREE.SpotLight(0xffe9c8, 48, 48, Math.PI / 2.85, 0.64, 1.32);
    spot.position.set(1.5, 17.5, 4.5);
    spot.castShadow = true;
    spot.shadow.mapSize.width = 2048;
    spot.shadow.mapSize.height = 2048;
    spot.shadow.camera.near = 7;
    spot.shadow.camera.far = 30;
    spot.shadow.bias = -0.00015;
    spot.shadow.normalBias = 0.018;
    spot.shadow.radius = 2.6;
    this.scene.add(spot);
    this.scene.add(spot.target);

    // Gentle front key light to bring out carved tile normal maps without over-brightening local hand faces
    const frontRim = new THREE.DirectionalLight(0xfff3de, 0.24);
    frontRim.position.set(-5, 9, 13);
    this.scene.add(frontRim);

    // Subtle cool back-fill for depth separation
    const backFill = new THREE.DirectionalLight(0xa8d0f5, 0.28);
    backFill.position.set(7, 8, -10);
    this.scene.add(backFill);
  }

  private buildLuxuryTable(): void {
    // 1. Recessed woven wool-felt tabletop
    const feltGeo = new THREE.PlaneGeometry(16.0, 16.0);
    const feltMesh = new THREE.Mesh(feltGeo, this.feltMat);
    feltMesh.rotation.x = -Math.PI / 2;
    feltMesh.position.y = 0;
    feltMesh.receiveShadow = true;
    this.scene.add(feltMesh);

    // Subtle wooden sub-deck beneath felt + serene Chinese tea-parlor room environment
    const baseBox = new THREE.Mesh(new THREE.BoxGeometry(18.2, 0.7, 18.2), this.woodMat);
    baseBox.position.y = -0.36;
    baseBox.castShadow = true;
    baseBox.receiveShadow = true;
    this.scene.add(baseBox);

    this.buildParlorEnvironment();

    // 2. Sculpted rosewood outer rails + sloped inner bevel lip
    const outerSpan = 18.2;
    const railThick = 1.1;
    const railH = 0.74;
    const rails: Array<[number, number, number, number, number]> = [
      [0, -8.55, outerSpan, railH, railThick],
      [0, 8.55, outerSpan, railH, railThick],
      [-8.55, 0, railThick, railH, 16.0],
      [8.55, 0, railThick, railH, 16.0],
    ];
    for (const [x, z, w, h, d] of rails) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), this.woodMat);
      m.position.set(x, 0.22, z);
      m.castShadow = true;
      m.receiveShadow = true;
      this.scene.add(m);
    }

    // Inner beveled mahogany trim stepping down to felt
    const innerTrimW = 16.2;
    const trimSpecs: Array<[number, number, number, number, number]> = [
      [0, -7.92, innerTrimW, 0.24, 0.24],
      [0, 7.92, innerTrimW, 0.24, 0.24],
      [-7.92, 0, 0.24, 0.24, innerTrimW],
      [7.92, 0, 0.24, 0.24, innerTrimW],
    ];
    for (const [x, z, w, h, d] of trimSpecs) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), this.woodMat);
      m.position.set(x, 0.08, z);
      m.receiveShadow = true;
      this.scene.add(m);
    }

    // 3. Brushed brass inlay strips along the rail top
    const brassStrips: Array<[number, number, number, number]> = [
      [0, -8.12, 16.5, 0.09],
      [0, 8.12, 16.5, 0.09],
      [-8.12, 0, 0.09, 16.5],
      [8.12, 0, 0.09, 16.5],
    ];
    for (const [x, z, w, d] of brassStrips) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(w, 0.04, d), this.brassMat);
      strip.position.set(x, 0.59, z);
      this.scene.add(strip);
    }

    // 4 ornate rounded brass corner brackets
    const cornerCoords: Array<[number, number]> = [
      [-8.55, -8.55],
      [8.55, -8.55],
      [-8.55, 8.55],
      [8.55, 8.55],
    ];
    for (const [cx, cz] of cornerCoords) {
      const cap = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.78, 1.18), this.brassMat);
      cap.position.set(cx, 0.23, cz);
      cap.castShadow = true;
      cap.receiveShadow = true;
      this.scene.add(cap);
    }

    // 4. Luxury Recessed Center Mechanical Compass Dish
    const dishBezel = new THREE.Mesh(new THREE.BoxGeometry(2.96, 0.12, 2.96), this.brassMat);
    dishBezel.position.y = 0.03;
    dishBezel.receiveShadow = true;
    this.scene.add(dishBezel);

    this.compassTex = createCompassCanvasTexture(['東', '南', '西', '北'], -1, 144);
    const compassTopMat = new THREE.MeshStandardMaterial({
      map: this.compassTex,
      roughness: 0.35,
      metalness: 0.25,
    });
    this.compassTopMesh = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 2.8), compassTopMat);
    this.compassTopMesh.rotation.x = -Math.PI / 2;
    this.compassTopMesh.position.y = 0.095;
    this.compassTopMesh.receiveShadow = true;
    this.scene.add(this.compassTopMesh);

    // 4 Luminous Turn Indicator Bars around Compass
    const barPositions: Array<[number, number, number]> = [
      [0, 1.48, 0],
      [1.48, 0, Math.PI / 2],
      [0, -1.48, 0],
      [-1.48, 0, Math.PI / 2],
    ];
    this.turnIndicators = barPositions.map(([x, z, rotY]) => {
      const mat = new THREE.MeshStandardMaterial({
        color: 0x334155,
        emissive: 0x000000,
        emissiveIntensity: 1.5,
        roughness: 0.25,
      });
      const bar = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.08, 0.12), mat);
      bar.position.set(x, 0.08, z);
      bar.rotation.y = rotY;
      this.scene.add(bar);
      return bar;
    });

    // 5. Two Textured Authentic Chinese Mahjong Dice resting flush on center compass
    const diceMicroNormal = getIvoryMicroNormalMap();
    const diceMats = [1, 6, 2, 5, 3, 4].map((p) =>
      this.applyTableGroundAO(
        new THREE.MeshPhysicalMaterial({
          map: getDiceFaceTexture(p),
          normalMap: diceMicroNormal,
          normalScale: new THREE.Vector2(0.15, 0.15),
          roughness: 0.44,
          clearcoat: 0.2,
          clearcoatRoughness: 0.35,
        })
      )
    );
    const diceGeo = new THREE.BoxGeometry(0.4, 0.4, 0.4);
    const contactShadowTex = getContactShadowTexture();
    for (let i = 0; i < 2; i++) {
      const dx = i === 0 ? -0.34 : 0.34;
      const dz = i === 0 ? 0.18 : -0.18;
      const die = new THREE.Mesh(diceGeo, diceMats);
      die.position.set(dx, DICE_REST_Y, dz);
      const t = this.diceTargets[i];
      die.rotation.set(t.rx, t.ry, t.rz);
      die.castShadow = true;
      die.receiveShadow = true;
      this.scene.add(die);
      this.diceMeshes.push(die);

      const dShadowMat = new THREE.MeshBasicMaterial({
        map: contactShadowTex,
        transparent: true,
        opacity: 0.68,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      });
      const dShadow = this.createContactShadow(0.68, 0.68, dx, 0.0975, dz, t.ry, dShadowMat);
      this.scene.add(dShadow);
      this.diceShadowMeshes.push(dShadow);
      this.diceShadowMats.push(dShadowMat);
    }
  }

  /**
   * Builds a serene, low-contrast Chinese tea-parlor room around the mahjong table:
   * - Warm walnut wood plank floor + woven silk-linen parlor rug directly under the table
   * - Low rosewood tea side-table (left) with celadon teapot & cups
   * - Low rosewood flower stand (right) with stoneware planter & slender bamboo
   * - Two symmetrical warm rice-paper floor lanterns casting cozy pools onto both sides
   * - Subtle seated cushions & a distant 3-panel misty ink-wash mountain folding screen
   */
  private buildParlorEnvironment(): void {
    const track = <T extends { dispose: () => void }>(res: T): T => {
      this.parlorDisposables.push(res);
      return res;
    };

    const floorY = -0.74;
    const parlorGroup = new THREE.Group();
    this.scene.add(parlorGroup);

    // 1. Warm hardwood & woven tea-parlor rug floor (56 x 56)
    this.parlorFloorMat = track(
      new THREE.MeshStandardMaterial({
        map: getParlorFloorTexture(this.tableTheme),
        normalMap: getParlorFloorNormalMap(),
        normalScale: new THREE.Vector2(0.55, 0.55),
        roughness: 0.82,
        metalness: 0.04,
      })
    );
    const floorGeo = track(new THREE.PlaneGeometry(56, 56));
    const floorMesh = new THREE.Mesh(floorGeo, this.parlorFloorMat);
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.position.y = floorY;
    floorMesh.receiveShadow = true;
    parlorGroup.add(floorMesh);

    // Subtle dark wood room baseboards along far back wall
    const darkWoodMat = track(
      new THREE.MeshStandardMaterial({
        color: 0x3b2417,
        roughness: 0.72,
        metalness: 0.05,
      })
    );
    const porcelainMat = track(
      new THREE.MeshPhysicalMaterial({
        color: 0x9fc2b5, // soft Longquan celadon glaze
        roughness: 0.2,
        metalness: 0.02,
        clearcoat: 0.85,
        clearcoatRoughness: 0.16,
      })
    );
    const stonewareMat = track(
      new THREE.MeshStandardMaterial({
        color: 0x3e3b38,
        roughness: 0.88,
        metalness: 0.05,
      })
    );
    const bambooStalkMat = track(
      new THREE.MeshStandardMaterial({
        color: 0x4c7c48,
        roughness: 0.56,
        metalness: 0.02,
      })
    );
    const bambooLeafMat = track(
      new THREE.MeshStandardMaterial({
        color: 0x3d6d3b,
        roughness: 0.68,
        metalness: 0.0,
      })
    );
    const trayMat = track(
      new THREE.MeshStandardMaterial({
        color: 0x2a1b12,
        roughness: 0.66,
        metalness: 0.05,
      })
    );
    const cushionColors: Record<TableTheme, number> = {
      emerald: 0x3b5346,
      jade: 0x324d59,
      indigo: 0x343d5e,
    };
    this.cushionMat = track(
      new THREE.MeshStandardMaterial({
        color: cushionColors[this.tableTheme],
        roughness: 0.92,
        metalness: 0.0,
      })
    );

    // 2. Three quiet woven floor cushions tucked beside Left, Right, and Top table rails
    const cushionGeo = track(new THREE.BoxGeometry(2.6, 0.18, 2.2));
    const cushionCoords: Array<[number, number, number]> = [
      [-10.85, 0.2, Math.PI / 2],
      [10.85, 0.2, Math.PI / 2],
      [0, -10.85, 0],
    ];
    for (const [cx, cz, rotY] of cushionCoords) {
      const cushion = new THREE.Mesh(cushionGeo, this.cushionMat);
      cushion.position.set(cx, floorY + 0.09, cz);
      cushion.rotation.y = rotY;
      cushion.receiveShadow = true;
      parlorGroup.add(cushion);
      parlorGroup.add(
        this.createContactShadow(3.1, 2.7, cx, floorY + 0.004, cz, rotY, this.contactShadowMat)
      );
    }

    // Helper: low rosewood side table / stand
    const addSideStand = (x: number, z: number, w: number, h: number, d: number): THREE.Group => {
      const g = new THREE.Group();
      g.position.set(x, floorY, z);
      const top = new THREE.Mesh(track(new THREE.BoxGeometry(w, 0.1, d)), this.woodMat);
      top.position.y = h - 0.05;
      top.castShadow = true;
      top.receiveShadow = true;
      g.add(top);

      // Lower shelf
      const shelf = new THREE.Mesh(track(new THREE.BoxGeometry(w - 0.24, 0.06, d - 0.24)), darkWoodMat);
      shelf.position.y = h * 0.28;
      shelf.receiveShadow = true;
      g.add(shelf);

      // 4 legs
      const legGeo = track(new THREE.BoxGeometry(0.14, h - 0.06, 0.14));
      const lx = w / 2 - 0.14;
      const lz = d / 2 - 0.14;
      for (const [sx, sz] of [
        [-lx, -lz],
        [lx, -lz],
        [-lx, lz],
        [lx, lz],
      ]) {
        const leg = new THREE.Mesh(legGeo, darkWoodMat);
        leg.position.set(sx, (h - 0.06) / 2, sz);
        g.add(leg);
      }

      parlorGroup.add(
        this.createContactShadow(w + 0.7, d + 0.7, x, floorY + 0.004, z, 0, this.contactShadowMat)
      );
      parlorGroup.add(g);
      return g;
    };

    // 3. Left Parlor Vignette: Low rosewood tea table + bamboo tray + celadon teapot & 2 teacups
    const leftStandH = 0.86;
    const leftStand = addSideStand(-12.6, 2.9, 2.35, leftStandH, 3.35);
    const tray = new THREE.Mesh(track(new THREE.BoxGeometry(1.55, 0.06, 2.35)), trayMat);
    tray.position.set(0, leftStandH + 0.03, 0);
    tray.receiveShadow = true;
    leftStand.add(tray);

    // Celadon teapot
    const potGroup = new THREE.Group();
    potGroup.position.set(0.05, leftStandH + 0.06, -0.35);
    const potBody = new THREE.Mesh(track(new THREE.SphereGeometry(0.38, 20, 14)), porcelainMat);
    potBody.scale.set(1, 0.76, 1);
    potBody.position.y = 0.27;
    potGroup.add(potBody);
    const potLid = new THREE.Mesh(track(new THREE.SphereGeometry(0.17, 14, 10)), porcelainMat);
    potLid.scale.set(1, 0.45, 1);
    potLid.position.y = 0.56;
    potGroup.add(potLid);
    const potKnob = new THREE.Mesh(track(new THREE.SphereGeometry(0.055, 10, 8)), porcelainMat);
    potKnob.position.y = 0.64;
    potGroup.add(potKnob);
    const potSpout = new THREE.Mesh(track(new THREE.CylinderGeometry(0.045, 0.075, 0.34, 10)), porcelainMat);
    potSpout.position.set(0.36, 0.34, 0.04);
    potSpout.rotation.z = -0.78;
    potGroup.add(potSpout);
    const potHandle = new THREE.Mesh(track(new THREE.TorusGeometry(0.18, 0.038, 8, 16, Math.PI * 1.15)), porcelainMat);
    potHandle.position.set(-0.34, 0.31, 0);
    potHandle.rotation.z = Math.PI * 0.48;
    potGroup.add(potHandle);
    leftStand.add(potGroup);

    // Two delicate porcelain teacups
    const cupGeo = track(new THREE.CylinderGeometry(0.14, 0.1, 0.17, 14));
    for (const [cx, cz] of [
      [-0.25, 0.55],
      [0.28, 0.72],
    ]) {
      const cup = new THREE.Mesh(cupGeo, porcelainMat);
      cup.position.set(cx, leftStandH + 0.145, cz);
      leftStand.add(cup);
    }

    // 4. Right Parlor Vignette: Low rosewood flower stand + stoneware planter with graceful bamboo
    const rightStandH = 0.84;
    const rightStand = addSideStand(12.6, 2.7, 2.25, rightStandH, 2.45);
    const potMesh = new THREE.Mesh(track(new THREE.CylinderGeometry(0.56, 0.42, 0.64, 18)), stonewareMat);
    potMesh.position.set(0, rightStandH + 0.32, 0);
    potMesh.receiveShadow = true;
    rightStand.add(potMesh);
    const potRim = new THREE.Mesh(track(new THREE.TorusGeometry(0.56, 0.05, 8, 20)), stonewareMat);
    potRim.rotation.x = Math.PI / 2;
    potRim.position.set(0, rightStandH + 0.63, 0);
    rightStand.add(potRim);
    const soilDisk = new THREE.Mesh(track(new THREE.CircleGeometry(0.52, 16)), trayMat);
    soilDisk.rotation.x = -Math.PI / 2;
    soilDisk.position.set(0, rightStandH + 0.6, 0);
    rightStand.add(soilDisk);

    // 5 graceful bamboo stalks with subtle leaf sprays
    const leafGeo = track(new THREE.SphereGeometry(0.16, 8, 6));
    const stalkSpecs: Array<{ x: number; z: number; h: number; rx: number; rz: number }> = [
      { x: 0, z: 0, h: 2.35, rx: 0.04, rz: -0.05 },
      { x: -0.18, z: 0.12, h: 1.95, rx: 0.11, rz: 0.09 },
      { x: 0.19, z: -0.1, h: 2.1, rx: -0.09, rz: -0.11 },
      { x: -0.12, z: -0.16, h: 1.65, rx: -0.1, rz: 0.08 },
      { x: 0.14, z: 0.16, h: 1.55, rx: 0.08, rz: -0.08 },
    ];
    for (const st of stalkSpecs) {
      const stalkGroup = new THREE.Group();
      stalkGroup.position.set(st.x, rightStandH + 0.56, st.z);
      stalkGroup.rotation.set(st.rx, 0, st.rz);
      const culm = new THREE.Mesh(
        track(new THREE.CylinderGeometry(0.036, 0.048, st.h, 8)),
        bambooStalkMat
      );
      culm.position.y = st.h / 2;
      stalkGroup.add(culm);

      // 3 small leaf clusters near top of each stalk
      for (let li = 0; li < 3; li++) {
        const ly = st.h * (0.62 + li * 0.17);
        const yaw = li * 2.15 + st.x * 5;
        const leaf = new THREE.Mesh(leafGeo, bambooLeafMat);
        leaf.scale.set(1.5, 0.18, 0.42);
        leaf.position.set(Math.cos(yaw) * 0.22, ly, Math.sin(yaw) * 0.22);
        leaf.rotation.set(0.22, -yaw, -0.24);
        stalkGroup.add(leaf);
      }
      rightStand.add(stalkGroup);
    }

    // 5. Symmetrical Warm Rice-Paper Floor Lanterns (left & right mid-back)
    this.lanternPaperMat = track(
      new THREE.MeshStandardMaterial({
        map: getLanternPaperTexture(),
        emissiveMap: getLanternPaperTexture(),
        emissive: new THREE.Color(0xffcf80),
        emissiveIntensity: 0.78,
        roughness: 0.9,
        metalness: 0.0,
      })
    );
    const lanternShadeGeo = track(new THREE.BoxGeometry(0.84, 1.85, 0.84));
    const lanternCapGeo = track(new THREE.BoxGeometry(1.04, 0.12, 1.04));
    const lanternPostGeo = track(new THREE.BoxGeometry(0.08, 2.08, 0.08));

    for (const lx of [-12.5, 12.5]) {
      const lz = -3.6;
      const lg = new THREE.Group();
      lg.position.set(lx, floorY, lz);

      const baseCap = new THREE.Mesh(lanternCapGeo, darkWoodMat);
      baseCap.position.y = 0.06;
      lg.add(baseCap);
      const topCap = new THREE.Mesh(lanternCapGeo, darkWoodMat);
      topCap.position.y = 2.06;
      lg.add(topCap);

      const shade = new THREE.Mesh(lanternShadeGeo, this.lanternPaperMat);
      shade.position.y = 1.06;
      shade.userData.excludeFromAO = true;
      lg.add(shade);

      for (const [px, pz] of [
        [-0.44, -0.44],
        [0.44, -0.44],
        [-0.44, 0.44],
        [0.44, 0.44],
      ]) {
        const post = new THREE.Mesh(lanternPostGeo, darkWoodMat);
        post.position.set(px, 1.06, pz);
        lg.add(post);
      }

      parlorGroup.add(
        this.createContactShadow(1.65, 1.65, lx, floorY + 0.004, lz, 0, this.contactShadowMat)
      );
      parlorGroup.add(lg);

      // Gentle localized warm amber glow on side parlor floor (distance=14 keeps ivory tiles neutral!)
      const glow = new THREE.PointLight(0xffcb82, 5.2, 14.5, 1.75);
      glow.position.set(lx, floorY + 1.25, lz);
      this.scene.add(glow);
      this.lanternLights.push(glow);
    }

    // 6. Distant 3-Panel Misty Ink-Wash Mountain Folding Screen (宣纸水墨远山屏风)
    const screenTex = getInkScreenTexture(this.tableTheme);
    this.parlorScreenMat = track(
      new THREE.MeshStandardMaterial({
        map: screenTex,
        emissiveMap: screenTex,
        emissive: new THREE.Color(0xffe6bf),
        emissiveIntensity: 0.28,
        roughness: 0.92,
        metalness: 0.0,
      })
    );

    const buildScreenPanel = (pw: number, ph: number): THREE.Group => {
      const pg = new THREE.Group();
      const paper = new THREE.Mesh(track(new THREE.PlaneGeometry(pw - 0.34, ph - 0.34)), this.parlorScreenMat);
      paper.position.z = 0.02;
      paper.userData.excludeFromAO = true;
      pg.add(paper);

      // Wooden screen frame borders
      const topBar = new THREE.Mesh(track(new THREE.BoxGeometry(pw, 0.22, 0.16)), darkWoodMat);
      topBar.position.y = ph / 2 - 0.11;
      pg.add(topBar);
      const botBar = new THREE.Mesh(track(new THREE.BoxGeometry(pw, 0.32, 0.18)), darkWoodMat);
      botBar.position.y = -ph / 2 + 0.16;
      pg.add(botBar);
      const sideBarGeo = track(new THREE.BoxGeometry(0.2, ph, 0.16));
      const leftBar = new THREE.Mesh(sideBarGeo, darkWoodMat);
      leftBar.position.x = -pw / 2 + 0.1;
      pg.add(leftBar);
      const rightBar = new THREE.Mesh(sideBarGeo, darkWoodMat);
      rightBar.position.x = pw / 2 - 0.1;
      pg.add(rightBar);
      return pg;
    };

    const screenH = 8.4;
    const screenCenterY = floorY + screenH / 2;
    const centerPanel = buildScreenPanel(17.6, screenH);
    centerPanel.position.set(0, screenCenterY, -15.6);
    parlorGroup.add(centerPanel);

    const leftWing = buildScreenPanel(10.6, screenH);
    leftWing.position.set(-13.6, screenCenterY, -13.7);
    leftWing.rotation.y = 0.36;
    parlorGroup.add(leftWing);

    const rightWing = buildScreenPanel(10.6, screenH);
    rightWing.position.set(13.6, screenCenterY, -13.7);
    rightWing.rotation.y = -0.36;
    parlorGroup.add(rightWing);
  }

  private buildLatestPointer(): THREE.Group {
    const group = new THREE.Group();
    group.userData.excludeFromAO = true;

    // Glowing halo ring around the tile base
    const ringGeo = new THREE.RingGeometry(0.42, 0.52, 24);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = -0.58;
    ring.userData.excludeFromAO = true;
    group.add(ring);

    // Floating golden crystal diamond arrow
    const diamondGeo = new THREE.OctahedronGeometry(0.18, 0);
    const diamondMat = new THREE.MeshPhysicalMaterial({
      color: 0xfde047,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.85,
      roughness: 0.12,
      metalness: 0.35,
      clearcoat: 1.0,
    });
    const diamond = new THREE.Mesh(diamondGeo, diamondMat);
    diamond.scale.set(0.8, 1.35, 0.8);
    diamond.userData.excludeFromAO = true;
    group.add(diamond);

    group.visible = false;
    return group;
  }

  private getIvoryBodyMaterial(tileTheme: TileThemeId): THREE.MeshPhysicalMaterial {
    let mat = this.ivoryMatCache.get(tileTheme);
    if (!mat) {
      const meta = TILE_THEME_MAP.get(tileTheme);
      mat = this.applyTableGroundAO(
        new THREE.MeshPhysicalMaterial({
          color: meta?.bodyColor ?? 0xf0e6d2,
          normalMap: getIvoryMicroNormalMap(),
          normalScale: new THREE.Vector2(0.18, 0.18),
          roughness: 0.46,
          metalness: 0.01,
          clearcoat: 0.22,
          clearcoatRoughness: 0.36,
        })
      );
      this.ivoryMatCache.set(tileTheme, mat);
    }
    return mat;
  }

  private getBackCapMaterial(tileTheme: TileThemeId, backColorHex: string): THREE.MeshPhysicalMaterial {
    const meta = TILE_THEME_MAP.get(tileTheme);
    const colorKey =
      meta?.backColor !== null && meta?.backColor !== undefined
        ? `#${meta.backColor.toString(16).padStart(6, '0')}`
        : backColorHex.toLowerCase();

    let mat = this.backCapMatCache.get(colorKey);
    if (!mat) {
      mat = this.applyTableGroundAO(
        new THREE.MeshPhysicalMaterial({
          color: new THREE.Color(colorKey),
          normalMap: getIvoryMicroNormalMap(),
          normalScale: new THREE.Vector2(0.16, 0.16),
          roughness: 0.34,
          metalness: 0.02,
          clearcoat: 0.36,
          clearcoatRoughness: 0.26,
        })
      );
      this.backCapMatCache.set(colorKey, mat);
    }
    return mat;
  }

  private getFaceMaterial(
    kind: TileKind,
    tileTheme: TileThemeId,
    highlighted: boolean,
    selected: boolean,
    isLocalHand = false
  ): THREE.MeshPhysicalMaterial {
    const key = `${tileTheme}_${kind}_${highlighted ? 1 : 0}_${selected ? 1 : 0}_${isLocalHand ? 1 : 0}`;
    let mat = this.faceMatCache.get(key);
    if (!mat) {
      mat = new THREE.MeshPhysicalMaterial({
        color: isLocalHand ? new THREE.Color(0xeae5dc) : new THREE.Color(0xffffff),
        map: getTileFaceTexture(kind, tileTheme),
        normalMap: getTileNormalTexture(kind, tileTheme),
        normalScale: new THREE.Vector2(0.95, 0.95),
        roughness: isLocalHand ? 0.5 : 0.44,
        metalness: 0.01,
        clearcoat: isLocalHand ? 0.12 : 0.2,
        clearcoatRoughness: 0.4,
        emissive: selected
          ? new THREE.Color(0x4a2c00)
          : highlighted
            ? new THREE.Color(0x0369a1)
            : new THREE.Color(0x000000),
        emissiveIntensity: selected ? 0.28 : highlighted ? 0.34 : 0,
      });
      this.faceMatCache.set(key, mat);
    }
    return mat;
  }

  private getBackArtworkMaterial(tileTheme: TileThemeId): THREE.MeshPhysicalMaterial | null {
    const tex = getTileBackTexture(tileTheme);
    if (!tex) return null;
    let mat = this.backArtMatCache.get(tileTheme);
    if (!mat) {
      mat = this.applyTableGroundAO(
        new THREE.MeshPhysicalMaterial({
          map: tex,
          normalMap: getIvoryMicroNormalMap(),
          normalScale: new THREE.Vector2(0.14, 0.14),
          roughness: 0.36,
          metalness: 0.02,
          clearcoat: 0.3,
          clearcoatRoughness: 0.28,
        })
      );
      this.backArtMatCache.set(tileTheme, mat);
    }
    return mat;
  }

  private getSeatStyle(seat: number): { tileTheme: TileThemeId; backColor: string } {
    const state = this.currentState;
    const p = state?.players[seat];
    if (state && state.mySeat !== null && seat === state.mySeat) {
      return {
        tileTheme: p?.tileTheme ?? this.tileTheme,
        backColor: p?.customBackColor ?? this.customBackColor,
      };
    }
    return {
      tileTheme: p?.tileTheme ?? 'classic',
      backColor: p?.customBackColor ?? '#16805f',
    };
  }

  /** Builds a realistic two-tone rounded beveled 3D Mahjong tile in the given player's style */
  private createTileObject(
    kind: TileKind,
    style: { tileTheme: TileThemeId; backColor: string },
    highlighted = false,
    selected = false,
    faceDownOnly = false,
    isLocalHand = false
  ): THREE.Group {
    const group = new THREE.Group();

    const bodyMat = selected
      ? this.ivorySelectedMat
      : highlighted
        ? this.ivoryHighlightMat
        : this.getIvoryBodyMaterial(style.tileTheme);

    const ivoryMesh = new THREE.Mesh(this.ivoryBodyGeo, bodyMat);
    ivoryMesh.name = 'ivory';
    ivoryMesh.castShadow = true;
    ivoryMesh.receiveShadow = true;
    group.add(ivoryMesh);

    const backMesh = new THREE.Mesh(
      this.jadeBackGeo,
      this.getBackCapMaterial(style.tileTheme, style.backColor)
    );
    backMesh.name = 'back';
    backMesh.castShadow = true;
    backMesh.receiveShadow = true;
    group.add(backMesh);

    // Custom themed tile-back artwork plate (Pikachu, Doraemon, Peashooter, Kirby)
    const backArtMat = this.getBackArtworkMaterial(style.tileTheme);
    if (backArtMat) {
      const backArtMesh = new THREE.Mesh(this.facePlateGeo, backArtMat);
      backArtMesh.name = 'backArt';
      backArtMesh.position.z = -(TILE_D / 2 + 0.004);
      backArtMesh.rotation.y = Math.PI;
      backArtMesh.receiveShadow = true;
      group.add(backArtMesh);
    }

    if (!faceDownOnly && kind >= 0) {
      const faceMesh = new THREE.Mesh(
        this.facePlateGeo,
        this.getFaceMaterial(kind, style.tileTheme, highlighted, selected, isLocalHand)
      );
      faceMesh.name = 'face';
      faceMesh.position.z = TILE_D / 2 + 0.004;
      faceMesh.receiveShadow = true;
      group.add(faceMesh);
    }

    return group;
  }

  private tagPickable(
    obj: THREE.Group,
    meta: InteractiveTileMeta,
    bucket: THREE.Mesh[]
  ): void {
    obj.userData = meta;
    obj.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.userData = meta;
        bucket.push(child);
      }
    });
  }

  // ===================== Public API =====================

  public setTheme(themeName: TableTheme): void {
    this.tableTheme = themeName;
    const t = THEMES[themeName];
    this.scene.background = new THREE.Color(t.bg);
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.setHex(t.fog);
    }
    this.feltMat.map = getFeltTexture(themeName);
    this.feltMat.needsUpdate = true;
    if (this.parlorFloorMat) {
      this.parlorFloorMat.map = getParlorFloorTexture(themeName);
      this.parlorFloorMat.needsUpdate = true;
    }
    if (this.parlorScreenMat) {
      const nextScreen = getInkScreenTexture(themeName);
      this.parlorScreenMat.map = nextScreen;
      this.parlorScreenMat.emissiveMap = nextScreen;
      this.parlorScreenMat.needsUpdate = true;
    }
    if (this.cushionMat) {
      const cushionColors: Record<TableTheme, number> = {
        emerald: 0x3b5346,
        jade: 0x324d59,
        indigo: 0x343d5e,
      };
      this.cushionMat.color.setHex(cushionColors[themeName]);
    }
    this.wallBuildKey = '';
    if (this.currentState) {
      this.rebuildWall();
    }
  }

  public setTileTheme(tileTheme: TileThemeId): void {
    if (this.tileTheme === tileTheme) return;
    this.tileTheme = tileTheme;
    prewarmTileThemeTextures(tileTheme);
    if (this.currentState && !this.openingCeremony) {
      this.rebuildDynamicMeshes();
    }
  }

  public setCustomBackColor(hex: string): void {
    if (this.customBackColor === hex) return;
    this.customBackColor = hex;
    if (this.currentState && !this.openingCeremony) {
      this.rebuildDynamicMeshes();
    }
  }

  public setCameraPreset(preset: CameraPreset): void {
    this.cameraPreset = preset;
    this.updateAdaptiveCameraTarget(false);
  }

  /**
   * Dynamically adapts camera FOV, distance, and lookAt framing for any screen aspect ratio
   * (desktop 16:9, tablets 4:3, portrait phones ~9:19.5, short landscape phones ~20:9)
   * so all 14 local hand tiles, melds, and the full discard table remain visible and tap-friendly.
   */
  private updateAdaptiveCameraTarget(snapImmediately: boolean): void {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    const aspect = w / h;
    const base = CAMERA_TARGETS[this.cameraPreset];

    let targetFov = 42;
    let distScale = 1.0;
    const lookOffset = new THREE.Vector3(0, 0, 0);

    // Ensure full local hand (14 tiles + drawn gap + meld shift margin) fits horizontally on narrower viewports
    const targetHalfW =
      this.cameraPreset === 'overhead'
        ? 8.55
        : this.cameraPreset === 'closeup'
          ? 6.55
          : aspect < 0.85
            ? 6.55
            : 7.55;

    const viewVec = base.look.clone().sub(base.pos);
    const viewLen = viewVec.length();
    const viewDir = viewVec.clone().divideScalar(viewLen);
    // Reference point at local hand center (z=6.95, y=0.82) for standard/closeup, or table center for overhead
    const refPoint =
      this.cameraPreset === 'overhead'
        ? new THREE.Vector3(0, 0.2, 0.35)
        : new THREE.Vector3(0, 0.82, 6.95);
    const baseRefDepth = Math.max(4, refPoint.clone().sub(base.pos).dot(viewDir));

    if (aspect < 1.55) {
      // Gently widen vertical FOV up to 52 deg on portrait screens without harsh fisheye distortion
      const narrowT = Math.min(1, Math.max(0, (1.55 - aspect) / 1.05));
      targetFov = 42 + narrowT * 10;
      const tanHalfFov = Math.tan(THREE.MathUtils.degToRad(targetFov / 2));
      const requiredDepth = targetHalfW / Math.max(0.08, tanHalfFov * aspect);
      if (requiredDepth > baseRefDepth) {
        distScale = 1 + (requiredDepth - baseRefDepth) / viewLen;
      }
      distScale = Math.min(2.65, Math.max(1.0, distScale));

      if (aspect < 0.95) {
        // On portrait screens, pull lookAt slightly toward table center so the square board sits centered
        // comfortably between the top HUD bar and bottom safe area
        const portraitT = Math.min(1, (0.95 - aspect) / 0.5);
        lookOffset.z = this.cameraPreset === 'overhead' ? 0.3 * portraitT : -0.75 * portraitT;
      }
    } else if (h < 540) {
      // Short mobile landscape (e.g. 844x390): give slight vertical breathing room for top toolbar & opponent hand
      const shortT = Math.min(1, Math.max(0, (540 - h) / 180));
      targetFov = 42 + shortT * 4.5;
      distScale = 1 + shortT * 0.08;
      lookOffset.z = this.cameraPreset === 'overhead' ? 0 : -0.25 * shortT;
    }

    this.adaptiveTargetFov = targetFov;
    this.adaptiveCamLook.copy(base.look).add(lookOffset);
    this.adaptiveCamPos
      .copy(base.pos)
      .sub(base.look)
      .multiplyScalar(distScale)
      .add(this.adaptiveCamLook);

    // Keep table tiles crystal clear when camera pulls back on portrait phones
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.density = 0.0115 / Math.max(1, Math.pow(distScale, 0.85));
    }

    if (snapImmediately) {
      this.camera.aspect = aspect;
      this.camera.fov = targetFov;
      this.camera.position.copy(this.adaptiveCamPos);
      this.curLookAt.copy(this.adaptiveCamLook);
      this.camera.lookAt(this.curLookAt);
      this.camera.updateProjectionMatrix();
    }
  }

  public setAOQuality(quality: AOQuality): void {
    if (this.aoQuality === quality) return;
    this.applyAOQuality(quality);
  }

  public setSelectionAndHighlight(
    selectedTileId: number | null,
    highlightedKind: TileKind | null
  ): void {
    const changed =
      this.selectedTileId !== selectedTileId || this.highlightedKind !== highlightedKind;
    this.selectedTileId = selectedTileId;
    this.highlightedKind = highlightedKind;
    if (!changed || !this.currentState || this.openingCeremony) return;

    // Fast in-place material & elevation update (< 0.1ms) — never tears down the 3D scene or interrupts discard animations!
    for (const ref of this.highlightableTiles) {
      const nextSelected = ref.isLocalHand && ref.tileId !== undefined && ref.tileId === this.selectedTileId;
      const nextHighlighted =
        !nextSelected && this.highlightedKind !== null && ref.kind === this.highlightedKind;

      if (nextSelected === ref.lastSelected && nextHighlighted === ref.lastHighlighted) {
        continue;
      }
      ref.lastSelected = nextSelected;
      ref.lastHighlighted = nextHighlighted;

      const nextIvoryMat = nextSelected
        ? this.ivorySelectedMat
        : nextHighlighted
          ? this.ivoryHighlightMat
          : this.getIvoryBodyMaterial(ref.seatStyle.tileTheme);
      const nextFaceMat = ref.faceMesh
        ? this.getFaceMaterial(
            ref.kind,
            ref.seatStyle.tileTheme,
            nextHighlighted,
            nextSelected,
            ref.isLocalHand
          )
        : undefined;

      const isDroppingTile =
        this.activeDrop !== null &&
        ref.tileId !== undefined &&
        !ref.isLocalHand &&
        this.activeDrop.tileId === ref.tileId;

      if (isDroppingTile && this.activeDrop) {
        for (const pair of this.activeDrop.restorePairs) {
          if (pair.part === 'ivory') pair.originalMat = nextIvoryMat;
          else if (pair.part === 'face' && nextFaceMat) pair.originalMat = nextFaceMat;
        }
        this.activeDrop.targetY = ref.baseY + (nextHighlighted ? 0.1 : 0);
        this.activeDrop.contactShadowTargetMat = nextHighlighted
          ? this.contactShadowLiftedMat
          : this.contactShadowMat;
      } else {
        ref.ivoryMesh.material = nextIvoryMat;
        if (ref.faceMesh && nextFaceMat) {
          ref.faceMesh.material = nextFaceMat;
        }
        if (ref.isFlatTable) {
          ref.obj.position.y = ref.baseY + (nextHighlighted ? 0.1 : 0);
          if (ref.shadowMesh) {
            ref.shadowMesh.material = nextHighlighted
              ? this.contactShadowLiftedMat
              : this.contactShadowMat;
            ref.shadowMesh.scale.set(
              TILE_W * ref.scale * (nextHighlighted ? 1.46 : 1.38),
              TILE_H * ref.scale * (nextHighlighted ? 1.4 : 1.32),
              1
            );
          }
        }
      }
    }

    // Smoothly elevate/lower local hand tiles via the animation loop
    this.syncHandTargetElevations();
  }

  public clearState(): void {
    this.currentState = null;
    this.openingCeremony = null;
    this.pendingOpeningStart = false;
    this.diceAnimUntil = 0;
    this.lastAnimatedDiscardId = null;
    this.pendingDropTileId = null;
    this.lastEventSeq = 0;
    this.lastEventTimestamp = 0;
    this.activePointerId = null;
    this.dragTileId = null;
    this.dragTileWasSelected = false;
    this.isTouchScrubbing = false;
    this.dragVisualLift = 0;
    this.selectedTileId = null;
    this.highlightedKind = null;
    this.turnIndicators.forEach((bar) => {
      const mat = bar.material as THREE.MeshStandardMaterial;
      mat.color.setHex(0x1e293b);
      mat.emissive.setHex(0x000000);
    });
    this.rebuildWall();
    this.rebuildDynamicMeshes();
    this.callbacks.onHandScreenPositions([]);
  }

  public updateState(state: GameStateView): void {
    const prevEventSeq = this.lastEventSeq;
    const prevEventTimestamp = this.lastEventTimestamp;
    const seatChanged = this.currentState !== null && this.currentState.mySeat !== state.mySeat;

    if (state.phase === 'lobby' || !state.lastEvent) {
      this.lastEventSeq = 0;
      this.lastEventTimestamp = 0;
    }

    const isNewEvent = Boolean(
      state.lastEvent &&
        (state.lastEvent.seq !== prevEventSeq ||
          state.lastEvent.timestamp !== prevEventTimestamp)
    );
    if (state.lastEvent) {
      this.lastEventSeq = state.lastEvent.seq;
      this.lastEventTimestamp = state.lastEvent.timestamp;
    }

    const isRoundStart = isNewEvent && state.lastEvent?.type === 'round_start';
    if (isRoundStart) {
      this.diceAnimDuration = 980;
      this.diceAnimUntil = performance.now() + this.diceAnimDuration;
      const d0 = DICE_PIP_ROTATION[state.dice[0]] ?? DICE_PIP_ROTATION[1];
      const d1 = DICE_PIP_ROTATION[state.dice[1]] ?? DICE_PIP_ROTATION[4];
      this.diceTargets = [
        { rx: d0.rx, ry: 0.28, rz: d0.rz },
        { rx: d1.rx, ry: -0.38, rz: d1.rz },
      ];
      this.openingCeremony = null;
      this.pendingOpeningStart = true;
    } else if (
      state.phase === 'lobby' ||
      state.phase === 'round_end' ||
      state.phase === 'match_end' ||
      seatChanged ||
      isNewEvent
    ) {
      // Any subsequent gameplay event, phase change, or seat takeover cleanly completes an active opening ceremony
      this.openingCeremony = null;
      this.pendingOpeningStart = false;
    }

    if (state.phase === 'lobby' || isRoundStart) {
      this.lastAnimatedDiscardId = null;
      this.pendingDropTileId = null;
    }

    // Trigger top-down ethereal landing animation on EVERY newly discarded tile
    // (works even when the next player immediately draws in the same server tick!)
    if (
      state.lastDiscard &&
      state.lastDiscard.tile.id !== this.lastAnimatedDiscardId
    ) {
      const wasInitialized = this.currentState !== null && this.currentState.phase !== 'lobby';
      this.lastAnimatedDiscardId = state.lastDiscard.tile.id;
      if (wasInitialized) {
        this.pendingDropTileId = state.lastDiscard.tile.id;
        this.pendingDropStartTime = performance.now();
      }
    }

    this.currentState = state;
    // Background-warm any player's tile theme so unseen tile kinds never stall on first discard
    for (const p of state.players) {
      if (p?.tileTheme) prewarmTileThemeTextures(p.tileTheme);
    }
    // If an opening ceremony is currently playing and no new gameplay event occurred (e.g. cosmetic update),
    // avoid resetting the in-flight animation.
    if (this.openingCeremony && !this.pendingOpeningStart) {
      return;
    }

    this.rebuildWall();
    this.rebuildDynamicMeshes();
    this.updateCompassDial(this.openingCeremony ? state.wallTotal : undefined);
  }

  private getRelativeSeat(seat: number): number {
    const mySeat = this.currentState?.mySeat ?? 0;
    return (((seat - mySeat) % 4) + 4) % 4;
  }

  private updateCompassDial(overrideWallRemaining?: number): void {
    const state = this.currentState;
    if (!state) return;
    const baseSeat = state.mySeat ?? 0;
    const relWinds: [string, string, string, string] = [0, 1, 2, 3].map((rel) => {
      const seat = (baseSeat + rel) % 4;
      const w = state.players[seat]?.seatWind ?? (((seat - state.dealerSeat + 4) % 4) as 0 | 1 | 2 | 3);
      return WIND_NAMES[w] ?? '东';
    }) as [string, string, string, string];

    const activeRel =
      state.phase === 'playing_turn' || state.phase === 'waiting_claims'
        ? this.getRelativeSeat(state.currentTurnSeat)
        : -1;
    const wallRem =
      overrideWallRemaining !== undefined
        ? Math.max(0, overrideWallRemaining)
        : state.phase === 'lobby'
          ? state.wallTotal
          : state.wallRemaining;

    const key = `${relWinds.join('')}_${activeRel}_${wallRem}`;
    if (key === this.compassKey) return;
    this.compassKey = key;

    const nextTex = createCompassCanvasTexture(relWinds, activeRel, wallRem);
    const mat = this.compassTopMesh.material as THREE.MeshStandardMaterial;
    mat.map = nextTex;
    mat.needsUpdate = true;
    this.compassTex?.dispose();
    this.compassTex = nextTex;
  }

  private cleanupActiveDrop(restoreMaterials = true): void {
    const drop = this.activeDrop;
    if (!drop) return;
    if (restoreMaterials) {
      for (const pair of drop.restorePairs) {
        pair.mesh.material = pair.originalMat;
      }
      drop.contactShadowMesh.material = drop.contactShadowTargetMat;
    }
    drop.vfx.group.parent?.remove(drop.vfx.group);
    drop.vfx.dispose();
    this.activeDrop = null;
  }

  private applyDiscardDropFrame(now: number): void {
    const drop = this.activeDrop;
    if (!drop) return;

    const rawT = Math.min(1, Math.max(0, (now - drop.startTime) / drop.duration));
    drop.vfx.update(
      rawT,
      drop.obj,
      drop.activeDropMats,
      drop.baseScale,
      drop.targetY,
      drop.targetZ,
      drop.targetRotX,
      drop.targetRotZ
    );

    // Contact shadow smoothly deepens and tightens as the dropping tile meets the wool felt
    const groundProgress = Math.pow(rawT, 1.8);
    drop.contactShadowMat.visible = this.aoQuality !== 'off';
    drop.contactShadowMat.opacity = drop.contactShadowTargetMat.opacity * groundProgress;

    if (rawT >= 1) {
      drop.obj.position.y = drop.targetY;
      drop.obj.position.z = drop.targetZ;
      drop.obj.scale.setScalar(drop.baseScale);
      drop.obj.rotation.x = drop.targetRotX;
      drop.obj.rotation.z = drop.targetRotZ;
      const showPtr = drop.shouldShowPointerOnEnd;
      this.cleanupActiveDrop(true);
      this.pendingDropTileId = null;
      if (showPtr) {
        this.latestPointerGroup.visible = true;
      }
    }
  }

  /**
   * Builds a continuous clockwise ring of 2-layer wall stacks (`wallSlots`), indexed `0..totalStacks-1`.
   * Normal draws peel clockwise from the dice break point (TOP tile first, exposing BOTTOM tile, then BOTTOM).
   * Flower/Kong draws peel counter-clockwise from the tail end (TOP tile first, then BOTTOM).
   */
  private rebuildWall(): void {
    const state = this.currentState;
    if (!state || state.phase === 'lobby') {
      this.wallGroup.clear();
      this.wallSlots = [];
      this.wallBuildKey = '';
      return;
    }

    const totalTiles = Math.max(2, state.wallTotal);
    const totalStacks = Math.ceil(totalTiles / 2);
    const perSide = Math.ceil(totalStacks / 4);
    const dealerRel = this.getRelativeSeat(state.dealerSeat);
    const diceSum = Math.max(2, (state.dice[0] ?? 1) + (state.dice[1] ?? 1));
    // Authentic Chinese Mahjong break point: count counter-clockwise from dealer by diceSum,
    // leave diceSum stacks from the right end of that wall, then start drawing clockwise.
    const breakRel = (dealerRel + (diceSum - 1)) % 4;
    const breakCwSideIdx = (4 - breakRel) % 4;
    this.wallHeadStartStack = (breakCwSideIdx * perSide + diceSum) % totalStacks;

    const buildKey = `${this.tableTheme}_${totalTiles}_${state.mySeat ?? -1}`;
    if (buildKey !== this.wallBuildKey || this.wallSlots.length !== totalStacks) {
      this.wallGroup.clear();
      this.wallSlots = [];
      this.wallBuildKey = buildKey;

      const wallRadius = 5.42;
      const scale = 0.78;
      const spacing = TILE_W * scale * 1.02;
      const startX = -((perSide - 1) * spacing) / 2;
      const layer0Y = (TILE_D * scale) / 2;
      const layer1Y = layer0Y + TILE_D * scale * 0.99;

      // Neutral classic table wall (matches table felt, independent of individual player tile themes)
      const wallBackHex = `#${THEMES[this.tableTheme].back.toString(16).padStart(6, '0')}`;
      const wallStyle: { tileTheme: TileThemeId; backColor: string } = {
        tileTheme: 'classic',
        backColor: wallBackHex,
      };

      const yAxis = new THREE.Vector3(0, 1, 0);

      for (let cwSideIdx = 0; cwSideIdx < 4; cwSideIdx++) {
        // Clockwise side progression: bottom(0) -> left(3) -> top(2) -> right(1)
        const rel = (4 - cwSideIdx) % 4;
        const rotY = rel * (Math.PI / 2);
        const sideGroup = new THREE.Group();
        sideGroup.rotation.y = rotY;

        for (let j = 0; j < perSide; j++) {
          if (this.wallSlots.length >= totalStacks) break;
          // Within each wall side, clockwise runs from right (+X) to left (-X)
          const x = startX + (perSide - 1 - j) * spacing;

          const groundShadow = this.createContactShadow(
            TILE_W * scale * 1.36,
            TILE_H * scale * 1.32,
            x,
            0.004,
            wallRadius
          );
          const seamShadow = this.createContactShadow(
            TILE_W * scale * 1.14,
            TILE_H * scale * 1.12,
            x,
            TILE_D * scale * 0.992,
            wallRadius,
            0,
            this.wallSeamShadowMat
          );
          sideGroup.add(groundShadow);
          sideGroup.add(seamShadow);

          const bottomMesh = this.createTileObject(-1, wallStyle, false, false, true);
          bottomMesh.scale.setScalar(scale);
          bottomMesh.rotation.x = Math.PI / 2; // jade back facing upward
          bottomMesh.position.set(x, layer0Y, wallRadius);
          sideGroup.add(bottomMesh);

          const topMesh = this.createTileObject(-1, wallStyle, false, false, true);
          topMesh.scale.setScalar(scale);
          topMesh.rotation.x = Math.PI / 2;
          topMesh.position.set(x, layer1Y, wallRadius);
          sideGroup.add(topMesh);

          const worldPosBottom = new THREE.Vector3(x, layer0Y, wallRadius).applyAxisAngle(yAxis, rotY);
          const worldPosTop = new THREE.Vector3(x, layer1Y, wallRadius).applyAxisAngle(yAxis, rotY);

          this.wallSlots.push({
            bottomMesh,
            topMesh,
            groundShadow,
            seamShadow,
            worldPosBottom,
            worldPosTop,
          });
        }
        this.wallGroup.add(sideGroup);
      }
    }

    const totalDrawn = Math.max(0, state.wallTotal - state.wallRemaining);
    const tailDrawn = Math.min(totalDrawn, Math.max(0, state.wallTailDrawn ?? 0));
    const headDrawn =
      state.wallHeadDrawn !== undefined
        ? Math.min(totalDrawn, Math.max(0, state.wallHeadDrawn))
        : Math.max(0, totalDrawn - tailDrawn);

    if (this.pendingOpeningStart) {
      // Opening ceremony starts with the FULL intact wall while dice roll!
      this.applyWallVisibility(0, 0);
    } else {
      this.applyWallVisibility(headDrawn, tailDrawn);
    }
  }

  /** Updates per-tile visibility (top tile drawn BEFORE bottom tile on both head and tail!) */
  private applyWallVisibility(headDrawn: number, tailDrawn: number): void {
    const totalStacks = this.wallSlots.length;
    if (totalStacks === 0) return;

    const hasBottom = new Array<boolean>(totalStacks).fill(true);
    const hasTop = new Array<boolean>(totalStacks).fill(true);

    // Front draws advance clockwise; even index = TOP tile, odd index = BOTTOM tile
    const clampedHead = Math.max(0, Math.min(totalStacks * 2, headDrawn));
    for (let t = 0; t < clampedHead; t++) {
      const stackIdx = (this.wallHeadStartStack + Math.floor(t / 2)) % totalStacks;
      if (t % 2 === 0) hasTop[stackIdx] = false;
      else hasBottom[stackIdx] = false;
    }

    // Tail draws recede counter-clockwise; even index = TOP tile, odd index = BOTTOM tile
    const clampedTail = Math.max(0, Math.min(totalStacks * 2 - clampedHead, tailDrawn));
    for (let t = 0; t < clampedTail; t++) {
      const stackIdx =
        (((this.wallHeadStartStack - 1 - Math.floor(t / 2)) % totalStacks) + totalStacks) %
        totalStacks;
      if (t % 2 === 0) hasTop[stackIdx] = false;
      else hasBottom[stackIdx] = false;
    }

    for (let s = 0; s < totalStacks; s++) {
      const slot = this.wallSlots[s];
      const b = hasBottom[s];
      const tp = hasTop[s];
      slot.bottomMesh.visible = b;
      slot.topMesh.visible = tp;
      slot.groundShadow.visible = b || tp;
      slot.seamShadow.visible = b && tp;
    }
  }

  /** Returns the world-space position of the `drawIdx`-th tile drawn from the wall head or tail */
  private getWallTileWorldPos(fromTail: boolean, drawIdx: number): THREE.Vector3 {
    const totalStacks = this.wallSlots.length;
    if (totalStacks === 0) return new THREE.Vector3(0, 0.35, 0);
    const stackIdx = fromTail
      ? (((this.wallHeadStartStack - 1 - Math.floor(drawIdx / 2)) % totalStacks) + totalStacks) %
        totalStacks
      : (this.wallHeadStartStack + Math.floor(drawIdx / 2)) % totalStacks;
    const slot = this.wallSlots[stackIdx];
    return (drawIdx % 2 === 0 ? slot.worldPosTop : slot.worldPosBottom).clone();
  }

  private registerHighlightableTile(
    obj: THREE.Group,
    kind: TileKind,
    seatStyle: { tileTheme: TileThemeId; backColor: string },
    isLocalHand: boolean,
    isFlatTable: boolean,
    baseY: number,
    scale: number,
    lastSelected: boolean,
    lastHighlighted: boolean,
    tileId?: number,
    shadowMesh?: THREE.Mesh
  ): void {
    let ivoryMesh: THREE.Mesh | undefined;
    let faceMesh: THREE.Mesh | undefined;
    for (const child of obj.children) {
      if (child instanceof THREE.Mesh) {
        if (child.name === 'ivory') ivoryMesh = child;
        else if (child.name === 'face') faceMesh = child;
      }
    }
    if (!ivoryMesh) return;
    this.highlightableTiles.push({
      obj,
      kind,
      seatStyle,
      isLocalHand,
      isFlatTable,
      tileId,
      baseY,
      scale,
      shadowMesh,
      ivoryMesh,
      faceMesh,
      lastSelected,
      lastHighlighted,
    });
  }

  private rebuildDynamicMeshes(): void {
    this.cleanupActiveDrop(false);
    this.dynamicGroup.clear();
    this.handItems = [];
    this.highlightableTiles = [];
    this.handPickMeshes = [];
    this.tablePickMeshes = [];
    this.latestPointerGroup.visible = false;

    const state = this.currentState;
    if (!state) return;

    const activeRel =
      state.phase === 'playing_turn' || state.phase === 'waiting_claims'
        ? this.getRelativeSeat(state.currentTurnSeat)
        : -1;

    this.turnIndicators.forEach((bar, idx) => {
      const mat = bar.material as THREE.MeshStandardMaterial;
      if (idx === activeRel) {
        mat.color.setHex(0xfde047);
        mat.emissive.setHex(0xf59e0b);
      } else {
        mat.color.setHex(0x1e293b);
        mat.emissive.setHex(0x000000);
      }
    });

    if (state.phase === 'lobby') return;

    const captureDeal = this.pendingOpeningStart;
    this.pendingOpeningStart = false;
    const seatHandRefs: Array<Array<{ obj: THREE.Group; shadow?: THREE.Mesh; rel: number; isSelf: boolean }>> = [
      [],
      [],
      [],
      [],
    ];
    const seatFlowerRefs: Array<Array<{ obj: THREE.Group; shadow?: THREE.Mesh; rel: number }>> = [
      [],
      [],
      [],
      [],
    ];

    for (let seat = 0; seat < 4; seat++) {
      const p = state.players[seat];
      if (!p) continue;
      const seatStyle = this.getSeatStyle(seat);
      const rel = this.getRelativeSeat(seat);
      const seatGroup = new THREE.Group();
      seatGroup.rotation.y = rel * (Math.PI / 2);

      // 1. Discard River (6 per row, organic hand-placed micro-angle)
      const visibleDiscards = p.discards.filter((d) => !d.called);
      const cols = 6;
      const rScale = 0.8;
      const stepX = TILE_W * rScale * 1.03;
      const stepZ = TILE_H * rScale * 1.03;
      const riverStartX = -((cols - 1) * stepX) / 2;
      const riverStartZ = 2.05;

      visibleDiscards.forEach((entry, idx) => {
        const col = idx % cols;
        const row = Math.floor(idx / cols);
        const isMatch =
          this.highlightedKind !== null && entry.tile.kind === this.highlightedKind;

        const tileObj = this.createTileObject(entry.tile.kind, seatStyle, isMatch, false);
        tileObj.scale.setScalar(rScale);
        tileObj.rotation.x = -Math.PI / 2;
        // Subtle organic jitter so tiles feel physically laid down
        const jitter = (((entry.tile.id * 37) % 11) - 5) * 0.004;
        tileObj.rotation.z = jitter;

        const x = riverStartX + col * stepX;
        const z = riverStartZ + row * stepZ;
        const baseY = (TILE_D * rScale) / 2;
        const y = baseY + (isMatch ? 0.1 : 0);
        tileObj.position.set(x, y, z);

        const targetShadowMat = isMatch ? this.contactShadowLiftedMat : this.contactShadowMat;
        const shadowMesh = this.createContactShadow(
          TILE_W * rScale * (isMatch ? 1.48 : 1.38),
          TILE_H * rScale * (isMatch ? 1.42 : 1.32),
          x,
          0.004,
          z,
          jitter,
          targetShadowMat
        );
        seatGroup.add(shadowMesh);

        const meta: InteractiveTileMeta = { role: 'table', tileKind: entry.tile.kind, baseY: y };
        this.tagPickable(tileObj, meta, this.tablePickMeshes);
        this.registerHighlightableTile(
          tileObj,
          entry.tile.kind,
          seatStyle,
          false,
          true,
          baseY,
          rScale,
          false,
          isMatch,
          entry.tile.id,
          shadowMesh
        );
        seatGroup.add(tileObj);

        const isLatestDiscard = Boolean(
          state.lastDiscard && state.lastDiscard.tile.id === entry.tile.id
        );
        if (isLatestDiscard) {
          const worldPos = new THREE.Vector3(x, y + 0.65, z).applyAxisAngle(
            new THREE.Vector3(0, 1, 0),
            rel * (Math.PI / 2)
          );
          this.latestPointerGroup.position.copy(worldPos);
        }

        // Themed 3D discard VFX (reusing pre-compiled transparent drop materials — zero shader compile stall!)
        const now = performance.now();
        if (
          this.pendingDropTileId !== null &&
          entry.tile.id === this.pendingDropTileId &&
          now - this.pendingDropStartTime < 760
        ) {
          const vfx = createDiscardVfxForTheme(seatStyle.tileTheme, x, z);
          if (now - this.pendingDropStartTime < vfx.duration) {
            const activeDropMats: THREE.MeshPhysicalMaterial[] = [];
            const restorePairs: Array<{ mesh: THREE.Mesh; originalMat: THREE.Material; part: string }> = [];
            for (const child of tileObj.children) {
              if (!(child instanceof THREE.Mesh) || !(child.material instanceof THREE.MeshPhysicalMaterial)) {
                continue;
              }
              const orig = child.material;
              let dropMat: THREE.MeshPhysicalMaterial | null = null;
              if (child.name === 'ivory') {
                this.dropIvoryMat.color.copy(orig.color);
                this.dropIvoryMat.emissive.copy(orig.emissive);
                this.dropIvoryMat.emissiveIntensity = orig.emissiveIntensity;
                this.dropIvoryMat.opacity = 0;
                dropMat = this.dropIvoryMat;
              } else if (child.name === 'back') {
                this.dropBackMat.color.copy(orig.color);
                this.dropBackMat.opacity = 0;
                dropMat = this.dropBackMat;
              } else if (child.name === 'face') {
                this.dropFaceMat.color.copy(orig.color);
                this.dropFaceMat.map = orig.map;
                this.dropFaceMat.normalMap = orig.normalMap;
                this.dropFaceMat.emissive.copy(orig.emissive);
                this.dropFaceMat.emissiveIntensity = orig.emissiveIntensity;
                this.dropFaceMat.opacity = 0;
                dropMat = this.dropFaceMat;
              } else if (child.name === 'backArt') {
                this.dropBackArtMat.map = orig.map;
                this.dropBackArtMat.opacity = 0;
                dropMat = this.dropBackArtMat;
              }
              if (dropMat) {
                child.material = dropMat;
                activeDropMats.push(dropMat);
                restorePairs.push({ mesh: child, originalMat: orig, part: child.name });
              }
            }

            this.dropContactShadowMat.opacity = 0;
            shadowMesh.material = this.dropContactShadowMat;

            vfx.group.userData.excludeFromAO = true;
            vfx.group.traverse((child) => {
              child.userData.excludeFromAO = true;
            });
            seatGroup.add(vfx.group);

            this.activeDrop = {
              tileId: entry.tile.id,
              obj: tileObj,
              baseScale: rScale,
              targetY: y,
              targetZ: z,
              targetRotX: -Math.PI / 2,
              targetRotZ: jitter,
              startTime: this.pendingDropStartTime,
              duration: vfx.duration,
              activeDropMats,
              restorePairs,
              contactShadowMesh: shadowMesh,
              contactShadowMat: this.dropContactShadowMat,
              contactShadowTargetMat: targetShadowMat,
              vfx,
              shouldShowPointerOnEnd: isLatestDiscard,
            };
            this.applyDiscardDropFrame(now);
          } else {
            vfx.dispose();
            if (isLatestDiscard) this.latestPointerGroup.visible = true;
          }
        } else if (isLatestDiscard) {
          this.latestPointerGroup.visible = true;
        }
      });

      // 2. Melds & Flowers (rendered in this seat's own style!)
      const { flowerRefs, meldsLeftEdge } = this.renderMeldsAndFlowers(
        seatGroup,
        p.melds,
        p.flowers,
        rel === 0,
        seatStyle
      );
      if (captureDeal) {
        for (const fRef of flowerRefs) {
          seatFlowerRefs[seat].push({ obj: fRef.obj, shadow: fRef.shadow, rel });
        }
      }

      // 3. Hand tiles (rendered in this seat's own style, auto-shifted left if needed to clear melds)
      if (rel === 0 && p.hand) {
        const selfRefs = this.renderLocalPlayerHand(
          seatGroup,
          p.hand,
          p.drawnTileId ?? null,
          seatStyle,
          meldsLeftEdge
        );
        if (captureDeal) {
          for (const hRef of selfRefs) {
            seatHandRefs[seat].push({ obj: hRef.obj, rel, isSelf: true });
          }
        }
      } else {
        const oppRefs = this.renderOpponentHand(
          seatGroup,
          p.handCount,
          p.hand,
          state.phase === 'round_end' || state.phase === 'match_end',
          seatStyle,
          meldsLeftEdge
        );
        if (captureDeal) {
          for (const oRef of oppRefs) {
            seatHandRefs[seat].push({ obj: oRef.obj, shadow: oRef.shadow, rel, isSelf: false });
          }
        }
      }

      this.dynamicGroup.add(seatGroup);
    }

    if (captureDeal) {
      this.startOpeningCeremony(state, seatHandRefs, seatFlowerRefs);
    }
  }

  /**
   * Choreographs the authentic Chinese Mahjong round opening:
   * 1) Full intact 4-sided wall while the two center dice tumble & land (0..980ms)
   * 2) Counter-clockwise sequential dealing from dealer (3x4 tiles each + 1 each + dealer's 14th),
   *    peeling tiles top-first then bottom from the dice break point as tiles fly into hands
   * 3) Initial flower replacements peeled from the wall tail + local hand upright sort wave
   */
  private startOpeningCeremony(
    state: GameStateView,
    seatHandRefs: Array<Array<{ obj: THREE.Group; shadow?: THREE.Mesh; rel: number; isSelf: boolean }>>,
    seatFlowerRefs: Array<Array<{ obj: THREE.Group; shadow?: THREE.Mesh; rel: number }>>
  ): void {
    const now = performance.now();
    const dealStartTime = now + this.diceAnimDuration;
    const stepInterval = 90;
    const flightDuration = 215;

    const totalDrawn = Math.max(0, state.wallTotal - state.wallRemaining);
    const targetTailDrawn = Math.min(totalDrawn, Math.max(0, state.wallTailDrawn ?? 0));
    const targetHeadDrawn =
      state.wallHeadDrawn !== undefined
        ? Math.min(totalDrawn, Math.max(0, state.wallHeadDrawn))
        : Math.max(0, totalDrawn - targetTailDrawn);

    const steps: DealWallStep[] = [];
    const flights: DealTileFlight[] = [];
    const seatCursor = [0, 0, 0, 0];
    const yAxis = new THREE.Vector3(0, 1, 0);

    // Authentic dealing order: 3 rounds of 4 tiles each -> 1 tile each -> dealer extra 1 tile
    const grabOrder: Array<{ seat: number; count: number }> = [];
    for (let r = 0; r < 3; r++) {
      for (let off = 0; off < 4; off++) {
        grabOrder.push({ seat: (state.dealerSeat + off) % 4, count: 4 });
      }
    }
    for (let off = 0; off < 4; off++) {
      grabOrder.push({ seat: (state.dealerSeat + off) % 4, count: 1 });
    }
    grabOrder.push({ seat: state.dealerSeat, count: 1 });

    let headCursor = 0;
    let tCursor = dealStartTime;

    grabOrder.forEach((grab, stepIdx) => {
      const refs = seatHandRefs[grab.seat];
      const startIdx = seatCursor[grab.seat];
      const available = Math.min(grab.count, Math.max(0, refs.length - startIdx));
      if (available <= 0) return;

      const stepTime = tCursor;
      tCursor += stepInterval;

      for (let k = 0; k < available; k++) {
        const ref = refs[startIdx + k];
        const wallDrawIdx = Math.min(Math.max(0, targetHeadDrawn - 1), headCursor);
        headCursor++;
        const fromWorld = this.getWallTileWorldPos(false, wallDrawIdx);
        const fromLocal = fromWorld.applyAxisAngle(yAxis, -ref.rel * (Math.PI / 2));
        const targetLocal = ref.obj.position.clone();
        const targetRotX = ref.obj.rotation.x;

        // Hide tile & shadow until its dealing beat fires
        ref.obj.visible = false;
        if (ref.shadow) ref.shadow.visible = false;

        flights.push({
          obj: ref.obj,
          shadow: ref.shadow,
          fromLocal,
          targetLocal,
          fromRotX: Math.PI / 2,
          targetRotX: ref.isSelf ? -0.18 : targetRotX,
          startTime: stepTime + k * 14,
          duration: flightDuration,
          isSelfHand: ref.isSelf,
          isFlower: false,
          landed: false,
        });
      }

      seatCursor[grab.seat] += available;
      steps.push({
        time: stepTime,
        headDrawn: Math.min(targetHeadDrawn, headCursor),
        tailDrawn: 0,
        sound: 'deal',
        stepIdx,
      });
    });

    // Any remaining hand tiles (safety fallback for unusual custom walls)
    for (let s = 0; s < 4; s++) {
      const refs = seatHandRefs[s];
      while (seatCursor[s] < refs.length) {
        const ref = refs[seatCursor[s]++];
        ref.obj.visible = true;
        if (ref.shadow) ref.shadow.visible = true;
      }
    }

    // Phase 3A: Initial flower replacements from wall tail (starting from dealer counter-clockwise)
    let tailCursor = 0;
    let flowerTime = tCursor + 70;
    for (let off = 0; off < 4; off++) {
      const seat = (state.dealerSeat + off) % 4;
      const fRefs = seatFlowerRefs[seat];
      for (let fi = 0; fi < fRefs.length; fi++) {
        const fRef = fRefs[fi];
        const tailIdx = Math.min(Math.max(0, targetTailDrawn - 1), tailCursor);
        tailCursor++;
        const fromWorld = this.getWallTileWorldPos(true, tailIdx);
        const fromLocal = fromWorld.applyAxisAngle(yAxis, -fRef.rel * (Math.PI / 2));
        const targetLocal = fRef.obj.position.clone();

        fRef.obj.visible = false;
        if (fRef.shadow) fRef.shadow.visible = false;

        flights.push({
          obj: fRef.obj,
          shadow: fRef.shadow,
          fromLocal,
          targetLocal,
          fromRotX: Math.PI / 2,
          targetRotX: -Math.PI / 2,
          startTime: flowerTime,
          duration: 200,
          isSelfHand: false,
          isFlower: true,
          landed: false,
        });

        steps.push({
          time: flowerTime,
          headDrawn: targetHeadDrawn,
          tailDrawn: Math.min(targetTailDrawn, tailCursor),
          sound: 'flower',
          stepIdx: tailCursor - 1,
        });
        flowerTime += 85;
      }
    }

    // Ensure final tail count matches authoritative server state (if tailDrawn > flower count)
    if (tailCursor < targetTailDrawn) {
      steps.push({
        time: flowerTime,
        headDrawn: targetHeadDrawn,
        tailDrawn: targetTailDrawn,
        sound: 'deal',
        stepIdx: 0,
      });
    }

    // Phase 3B: Local hand crisp upright "理牌" tilt wave
    const sortWaveStart = Math.max(tCursor + 120, flowerTime + 40);
    const sortWaveDuration = 260;

    // Start with intact full wall (0 drawn)
    this.applyWallVisibility(0, 0);
    this.openingCeremony = {
      startTime: now,
      endTime: sortWaveStart + sortWaveDuration + 40,
      wallTotal: state.wallTotal,
      targetHeadDrawn,
      targetTailDrawn,
      steps,
      nextStepIdx: 0,
      flights,
      sortWaveStart,
      sortWaveDuration,
      sortSoundPlayed: false,
    };
  }

  private updateOpeningCeremony(now: number): void {
    const ceremony = this.openingCeremony;
    if (!ceremony) return;

    // 1. Trigger due wall-dealing steps & sounds
    while (
      ceremony.nextStepIdx < ceremony.steps.length &&
      now >= ceremony.steps[ceremony.nextStepIdx].time
    ) {
      const step = ceremony.steps[ceremony.nextStepIdx++];
      this.applyWallVisibility(step.headDrawn, step.tailDrawn);
      this.updateCompassDial(ceremony.wallTotal - step.headDrawn - step.tailDrawn);
      if (step.sound === 'deal') {
        soundEngine.playDealTick(step.stepIdx);
      } else if (step.sound === 'flower' && step.stepIdx === 0) {
        soundEngine.playFlower();
      }
    }

    // 2. Animate parabolic flights from wall to hand / flower zone
    for (const f of ceremony.flights) {
      if (f.landed || now < f.startTime) continue;
      const rawT = Math.min(1, (now - f.startTime) / f.duration);
      const ease = 1 - Math.pow(1 - rawT, 3);
      f.obj.visible = true;
      f.obj.position.lerpVectors(f.fromLocal, f.targetLocal, ease);
      // Graceful arc over the table rim
      f.obj.position.y += Math.sin(rawT * Math.PI) * (f.isFlower ? 1.15 : 0.95);
      f.obj.rotation.x = f.fromRotX + (f.targetRotX - f.fromRotX) * ease;

      if (rawT >= 1) {
        f.obj.position.copy(f.targetLocal);
        f.obj.rotation.x = f.targetRotX;
        if (f.shadow) f.shadow.visible = true;
        f.landed = true;
      }
    }

    // 3. Local hand "理牌" upright reveal ripple after all tiles land
    if (now >= ceremony.sortWaveStart && this.handItems.length > 0) {
      if (!ceremony.sortSoundPlayed) {
        ceremony.sortSoundPlayed = true;
        soundEngine.playSortSweep();
      }
      const total = this.handItems.length;
      const waveElapsed = now - ceremony.sortWaveStart;
      for (let i = 0; i < total; i++) {
        const item = this.handItems[i];
        const delay = (i / Math.max(1, total - 1)) * 110;
        const localT = Math.min(1, Math.max(0, (waveElapsed - delay) / (ceremony.sortWaveDuration - 110)));
        const ease = 1 - Math.pow(1 - localT, 3);
        item.obj.rotation.x = -0.18 + (-0.62 - -0.18) * ease;
        item.obj.position.y = item.targetY + Math.sin(localT * Math.PI) * 0.14;
      }
    }

    // 4. Complete ceremony cleanly
    if (now >= ceremony.endTime) {
      this.finishOpeningCeremony();
    }
  }

  private finishOpeningCeremony(): void {
    const ceremony = this.openingCeremony;
    if (!ceremony) return;
    this.openingCeremony = null;

    for (const f of ceremony.flights) {
      f.obj.visible = true;
      f.obj.position.copy(f.targetLocal);
      f.obj.rotation.x = f.isSelfHand ? -0.62 : f.targetRotX;
      if (f.shadow) f.shadow.visible = true;
    }
    for (const item of this.handItems) {
      item.obj.visible = true;
      item.obj.rotation.x = -0.62;
      item.obj.position.y = item.targetY;
    }

    this.applyWallVisibility(ceremony.targetHeadDrawn, ceremony.targetTailDrawn);
    this.updateCompassDial();
    this.broadcastHandScreenPositions();
  }

  private renderMeldsAndFlowers(
    seatGroup: THREE.Group,
    melds: readonly Meld[],
    flowers: readonly TileInstance[],
    isSelf: boolean,
    seatStyle: { tileTheme: TileThemeId; backColor: string }
  ): { flowerRefs: Array<{ obj: THREE.Group; shadow: THREE.Mesh }>; meldsLeftEdge: number | null } {
    // Melds sit cleanly along the player's right rail (outside wall, Z ~ 7.08..7.12),
    // staying strictly inside this seat's pinwheel corner so adjacent seats can never collide.
    const zMeld = isSelf ? 7.08 : 7.12;
    const mScale = 0.72;
    const tileStep = TILE_W * mScale * 1.02;
    const meldGap = 0.18;
    let cursorX = isSelf ? 7.15 : 7.34;
    let lastPlacedX: number | null = null;

    for (const m of melds) {
      const count = m.tiles.length;
      for (let i = 0; i < count; i++) {
        const k = m.tileKinds[i];
        const isHiddenAnKong = m.type === 'an_kong' && k < 0;
        const isMatch =
          !isHiddenAnKong && this.highlightedKind !== null && k === this.highlightedKind;

        const tileObj = this.createTileObject(k, seatStyle, isMatch, false, isHiddenAnKong);
        tileObj.scale.setScalar(mScale);
        tileObj.rotation.x = isHiddenAnKong ? Math.PI / 2 : -Math.PI / 2;
        const baseY = (TILE_D * mScale) / 2;
        const y = baseY + (isMatch ? 0.1 : 0);
        tileObj.position.set(cursorX, y, zMeld);

        const shadowMesh = this.createContactShadow(
          TILE_W * mScale * (isMatch ? 1.46 : 1.38),
          TILE_H * mScale * (isMatch ? 1.4 : 1.32),
          cursorX,
          0.004,
          zMeld,
          0,
          isMatch ? this.contactShadowLiftedMat : this.contactShadowMat
        );
        seatGroup.add(shadowMesh);

        if (!isHiddenAnKong) {
          const meta: InteractiveTileMeta = { role: 'table', tileKind: k, baseY: y };
          this.tagPickable(tileObj, meta, this.tablePickMeshes);
          this.registerHighlightableTile(
            tileObj,
            k,
            seatStyle,
            false,
            true,
            baseY,
            mScale,
            false,
            isMatch,
            undefined,
            shadowMesh
          );
        }
        seatGroup.add(tileObj);
        lastPlacedX = cursorX;
        cursorX -= tileStep;
      }
      cursorX -= meldGap;
    }

    const meldsLeftEdge = lastPlacedX !== null ? lastPlacedX - (TILE_W * mScale) / 2 : null;

    // Flowers sit in this seat's dedicated front-right inner quadrant (between discard river and wall),
    // arranged in up to 2 neat rows of 4. Completely disjoint from melds, hands, walls, rivers,
    // and every other seat's flowers (even with all 8 flowers + 4 kongs).
    const fScale = 0.64;
    const fStepX = TILE_W * fScale * 1.07;
    const fStepZ = TILE_H * fScale * 1.08;
    const flowerBaseX = 2.68;
    const flowerBaseZ = 4.18;
    const flowerRefs: Array<{ obj: THREE.Group; shadow: THREE.Mesh }> = [];
    flowers.forEach((f, idx) => {
      const col = idx % 4;
      const row = Math.floor(idx / 4);
      const fx = flowerBaseX + col * fStepX;
      const fz = flowerBaseZ - row * fStepZ;
      const tileObj = this.createTileObject(f.kind, seatStyle, false, false);
      tileObj.scale.setScalar(fScale);
      tileObj.rotation.x = -Math.PI / 2;
      tileObj.position.set(fx, (TILE_D * fScale) / 2, fz);
      const shadow = this.createContactShadow(
        TILE_W * fScale * 1.38,
        TILE_H * fScale * 1.32,
        fx,
        0.004,
        fz
      );
      seatGroup.add(shadow);
      seatGroup.add(tileObj);
      flowerRefs.push({ obj: tileObj, shadow });
    });

    return { flowerRefs, meldsLeftEdge };
  }

  private renderLocalPlayerHand(
    seatGroup: THREE.Group,
    hand: readonly TileInstance[],
    drawnTileId: number | null,
    seatStyle: { tileTheme: TileThemeId; backColor: string },
    meldsLeftEdge: number | null
  ): Array<{ obj: THREE.Group }> {
    const regular: TileInstance[] = [];
    let drawn: TileInstance | null = null;
    for (const t of hand) {
      if (drawnTileId !== null && t.id === drawnTileId && !drawn) {
        drawn = t;
      } else {
        regular.push(t);
      }
    }
    const ordered = drawn ? [...regular, drawn] : regular;

    const hScale = 1.04;
    const spacing = TILE_W * hScale * 1.03;
    const halfTileW = (TILE_W * hScale) / 2;
    const gap = drawn ? 0.34 : 0;
    const totalW = (ordered.length - 1) * spacing + gap;
    let centerOffsetX = 0;
    if (meldsLeftEdge !== null) {
      const defaultRightEdge = totalW / 2 + halfTileW;
      const maxRightEdge = meldsLeftEdge - 0.48;
      if (defaultRightEdge > maxRightEdge) {
        centerOffsetX = Math.max(-6.15 + totalW / 2 + halfTileW, maxRightEdge - defaultRightEdge);
      }
    }
    const startX = -totalW / 2 + centerOffsetX;
    const baseY = 0.82;
    const handZ = 6.95;

    const refs: Array<{ obj: THREE.Group }> = [];
    ordered.forEach((tile, idx) => {
      const isDrawnTile = drawn !== null && tile.id === drawn.id;
      const x = startX + idx * spacing + (isDrawnTile ? gap : 0);
      const isSelected = this.selectedTileId === tile.id;
      const isHovered = this.hoveredTileId === tile.id;
      const isKindMatch =
        !isSelected && this.highlightedKind !== null && tile.kind === this.highlightedKind;

      const tileObj = this.createTileObject(tile.kind, seatStyle, isKindMatch, isSelected, false, true);
      tileObj.scale.setScalar(hScale);
      tileObj.rotation.x = -0.62;
      const targetY = baseY + (isSelected ? 0.45 : isHovered ? 0.2 : 0);
      tileObj.position.set(x, targetY, handZ);

      const meta: InteractiveTileMeta = {
        role: 'hand',
        tileId: tile.id,
        tileKind: tile.kind,
        baseY,
      };
      this.tagPickable(tileObj, meta, this.handPickMeshes);
      this.registerHighlightableTile(
        tileObj,
        tile.kind,
        seatStyle,
        true,
        false,
        baseY,
        hScale,
        isSelected,
        isKindMatch,
        tile.id
      );
      seatGroup.add(tileObj);
      this.handItems.push({ obj: tileObj, meta, targetY });
      refs.push({ obj: tileObj });
    });
    return refs;
  }

  private renderOpponentHand(
    seatGroup: THREE.Group,
    handCount: number,
    revealedHand: readonly TileInstance[] | undefined,
    reveal: boolean,
    seatStyle: { tileTheme: TileThemeId; backColor: string },
    meldsLeftEdge: number | null
  ): Array<{ obj: THREE.Group; shadow: THREE.Mesh }> {
    const count = reveal && revealedHand ? revealedHand.length : handCount;
    if (count <= 0) return [];

    const oScale = 0.86;
    const spacing = TILE_W * oScale * 1.02;
    const halfTileW = (TILE_W * oScale) / 2;
    const totalW = (count - 1) * spacing;
    let centerOffsetX = 0;
    if (meldsLeftEdge !== null) {
      const defaultRightEdge = totalW / 2 + halfTileW;
      const maxRightEdge = meldsLeftEdge - 0.48;
      if (defaultRightEdge > maxRightEdge) {
        centerOffsetX = Math.max(-5.6 + totalW / 2 + halfTileW, maxRightEdge - defaultRightEdge);
      }
    }
    const startX = -totalW / 2 + centerOffsetX;
    const zPos = 7.12;
    const refs: Array<{ obj: THREE.Group; shadow: THREE.Mesh }> = [];

    for (let i = 0; i < count; i++) {
      const x = startX + i * spacing;
      if (reveal && revealedHand && revealedHand[i]) {
        const tileObj = this.createTileObject(revealedHand[i].kind, seatStyle, false, false);
        tileObj.scale.setScalar(oScale);
        tileObj.rotation.x = -Math.PI / 2;
        tileObj.position.set(x, (TILE_D * oScale) / 2, zPos);
        const shadow = this.createContactShadow(
          TILE_W * oScale * 1.38,
          TILE_H * oScale * 1.32,
          x,
          0.004,
          zPos
        );
        seatGroup.add(shadow);
        seatGroup.add(tileObj);
        refs.push({ obj: tileObj, shadow });
      } else {
        const tileObj = this.createTileObject(-1, seatStyle, false, false, true);
        tileObj.scale.setScalar(oScale);
        // Unrotated tile has glossy themed back facing -Z (toward table center / viewer)
        tileObj.position.set(x, (TILE_H * oScale) / 2, zPos);
        const shadow = this.createContactShadow(
          TILE_W * oScale * 1.36,
          TILE_D * oScale * 1.65,
          x,
          0.004,
          zPos
        );
        seatGroup.add(shadow);
        seatGroup.add(tileObj);
        refs.push({ obj: tileObj, shadow });
      }
    }
    return refs;
  }

  // ===================== Input & Raycasting =====================

  private bindEvents(): void {
    const dom = this.renderer.domElement;
    dom.addEventListener('pointermove', this.onPointerMove);
    dom.addEventListener('pointerdown', this.onPointerDown);
    dom.addEventListener('pointerup', this.onPointerUp);
    dom.addEventListener('pointercancel', this.onPointerCancel);
    window.addEventListener('resize', this.onResize);
    window.addEventListener('orientationchange', this.onResize);
    window.visualViewport?.addEventListener('resize', this.onResize);
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.onResize());
      this.resizeObserver.observe(this.container);
    }
  }

  private setPointerNDCFromClient(clientX: number, clientY: number): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    this.pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
  }

  private updatePointerNDC(e: PointerEvent): void {
    this.setPointerNDCFromClient(e.clientX, e.clientY);
  }

  private raycastHandAt(clientX: number, clientY: number, withTouchTolerance = false): InteractiveTileMeta | null {
    const tryPoint = (cx: number, cy: number): InteractiveTileMeta | null => {
      this.setPointerNDCFromClient(cx, cy);
      this.raycaster.setFromCamera(this.pointer, this.camera);
      const handHits = this.raycaster.intersectObjects(this.handPickMeshes, false);
      if (handHits.length > 0) {
        return handHits[0].object.userData as InteractiveTileMeta;
      }
      return null;
    };

    const exact = tryPoint(clientX, clientY);
    if (exact || !withTouchTolerance) return exact;

    // Gentle finger-size tolerance on touch screens so edge taps near small portrait tiles still hit cleanly
    const offsets: Array<[number, number]> = [
      [0, -10],
      [0, 10],
      [-8, 0],
      [8, 0],
    ];
    for (const [ox, oy] of offsets) {
      const hit = tryPoint(clientX + ox, clientY + oy);
      if (hit) return hit;
    }
    this.setPointerNDCFromClient(clientX, clientY);
    return null;
  }

  private raycastAll(e?: PointerEvent): InteractiveTileMeta | null {
    const isTouch = e?.pointerType === 'touch';
    if (e) {
      const handHit = this.raycastHandAt(e.clientX, e.clientY, isTouch);
      if (handHit) return handHit;
      this.setPointerNDCFromClient(e.clientX, e.clientY);
    } else {
      this.raycaster.setFromCamera(this.pointer, this.camera);
      const handHits = this.raycaster.intersectObjects(this.handPickMeshes, false);
      if (handHits.length > 0) {
        return handHits[0].object.userData as InteractiveTileMeta;
      }
    }
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const tableHits = this.raycaster.intersectObjects(this.tablePickMeshes, false);
    if (tableHits.length > 0) {
      return tableHits[0].object.userData as InteractiveTileMeta;
    }
    return null;
  }

  private syncHandTargetElevations(): void {
    for (const h of this.handItems) {
      const isSel = h.meta.tileId === this.selectedTileId;
      const isHov = h.meta.tileId === this.hoveredTileId;
      const isDragging = this.dragTileId !== null && h.meta.tileId === this.dragTileId;
      const baseLift = isSel ? 0.48 : isHov ? 0.22 : 0;
      const dragLift = isDragging ? this.dragVisualLift : 0;
      h.targetY = h.meta.baseY + Math.max(baseLift, dragLift);
    }
  }

  private onPointerMove = (e: PointerEvent): void => {
    if (this.openingCeremony) return;

    // Touch / Pen drag-to-discard & horizontal slide-to-select across hand tiles
    if (e.pointerType !== 'mouse') {
      if (e.pointerId !== this.activePointerId || this.dragTileId === null) return;
      const dx = e.clientX - this.dragStartX;
      const dy = this.dragStartY - e.clientY; // positive = dragging upward
      const canDiscard = Boolean(this.currentState?.availableActions.canDiscard);

      if (dy > 16 && dy > Math.abs(dx) * 0.85 && canDiscard) {
        // Player is flicking/dragging the tile UP to discard -> live physical lift feedback
        this.isTouchScrubbing = false;
        this.dragVisualLift = Math.min(1.25, 0.45 + (dy - 16) * 0.014);
        this.syncHandTargetElevations();
        return;
      }

      this.dragVisualLift = 0;
      if (Math.abs(dx) > 10 && dy < 26) {
        this.isTouchScrubbing = true;
        const hit = this.raycastHandAt(e.clientX, e.clientY, true);
        if (hit && hit.tileId !== undefined && hit.tileId !== this.dragTileId) {
          this.dragTileId = hit.tileId;
          this.dragTileWasSelected = false;
          this.dragStartY = e.clientY;
          this.callbacks.onSelectTile(hit.tileId);
          this.callbacks.onHoverKind(hit.tileKind);
        }
      }
      this.syncHandTargetElevations();
      return;
    }

    // Desktop mouse hover + optional upward drag lift feedback
    this.updatePointerNDC(e);
    if (this.dragTileId !== null && e.pointerId === this.activePointerId) {
      const dy = this.dragStartY - e.clientY;
      const canDiscard = Boolean(this.currentState?.availableActions.canDiscard);
      this.dragVisualLift = dy > 14 && canDiscard ? Math.min(1.2, 0.45 + (dy - 14) * 0.014) : 0;
      this.syncHandTargetElevations();
      return;
    }

    const hit = this.raycastAll(e);

    if (hit && hit.role === 'hand' && hit.tileId !== undefined) {
      this.renderer.domElement.style.cursor = 'pointer';
      if (this.hoveredTileId !== hit.tileId) {
        this.hoveredTileId = hit.tileId;
        this.syncHandTargetElevations();
      }
      this.callbacks.onHoverKind(hit.tileKind);
    } else if (hit && hit.role === 'table') {
      this.renderer.domElement.style.cursor = 'default';
      this.clearHandHover();
      this.callbacks.onHoverKind(hit.tileKind);
    } else {
      this.renderer.domElement.style.cursor = 'default';
      this.clearHandHover();
      this.callbacks.onHoverKind(null);
    }
  };

  private clearHandHover(): void {
    if (this.hoveredTileId !== null) {
      this.hoveredTileId = null;
      this.syncHandTargetElevations();
    }
  }

  private onPointerDown = (e: PointerEvent): void => {
    if (this.openingCeremony) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (this.activePointerId !== null) return;

    soundEngine.unlock();
    this.activePointerId = e.pointerId;
    try {
      this.renderer.domElement.setPointerCapture(e.pointerId);
    } catch {
      // Ignore if pointer capture is unavailable
    }

    this.updatePointerNDC(e);
    const hit = this.raycastAll(e);
    if (hit && hit.role === 'hand' && hit.tileId !== undefined) {
      this.dragTileId = hit.tileId;
      this.dragTileWasSelected = this.selectedTileId === hit.tileId;
      this.dragStartX = e.clientX;
      this.dragStartY = e.clientY;
      this.isTouchScrubbing = false;
      this.dragVisualLift = 0;
      if (e.pointerType !== 'mouse') {
        this.callbacks.onHoverKind(hit.tileKind);
      }
    } else if (hit && hit.role === 'table') {
      this.dragTileId = null;
      this.dragTileWasSelected = false;
      this.callbacks.onSelectTile(null);
      if (e.pointerType !== 'mouse') {
        // On touch, tapping a river/meld tile highlights all identical visible tiles!
        this.callbacks.onHoverKind(hit.tileKind);
      }
    } else {
      this.dragTileId = null;
      this.dragTileWasSelected = false;
      this.callbacks.onSelectTile(null);
      if (e.pointerType !== 'mouse') {
        this.callbacks.onHoverKind(null);
      }
    }
  };

  private onPointerUp = (e: PointerEvent): void => {
    if (e.pointerId !== this.activePointerId) return;
    this.activePointerId = null;
    try {
      if (this.renderer.domElement.hasPointerCapture(e.pointerId)) {
        this.renderer.domElement.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }

    if (this.dragTileId === null) return;
    const tileId = this.dragTileId;
    const wasSelected = this.dragTileWasSelected;
    const wasScrubbing = this.isTouchScrubbing;
    const deltaY = this.dragStartY - e.clientY;
    this.dragTileId = null;
    this.dragTileWasSelected = false;
    this.isTouchScrubbing = false;
    this.dragVisualLift = 0;
    this.syncHandTargetElevations();

    const canDiscard = Boolean(this.currentState?.availableActions.canDiscard);

    // Flick / drag upward to discard
    if (deltaY > 34 && canDiscard) {
      if (e.pointerType !== 'mouse') this.callbacks.onHoverKind(null);
      this.callbacks.onDiscardTile(tileId);
      return;
    }

    // If the user scrubbed horizontally across hand tiles on touch, keep the final tile selected
    // without accidentally discarding it on release
    if (wasScrubbing) {
      if (e.pointerType !== 'mouse') this.callbacks.onHoverKind(null);
      this.callbacks.onSelectTile(tileId);
      return;
    }

    const now = performance.now();
    const isDoubleClick = this.lastClickTileId === tileId && now - this.lastClickTime < 340;
    this.lastClickTileId = tileId;
    this.lastClickTime = now;

    if ((wasSelected || isDoubleClick) && canDiscard) {
      if (e.pointerType !== 'mouse') this.callbacks.onHoverKind(null);
      this.callbacks.onDiscardTile(tileId);
    } else {
      if (e.pointerType !== 'mouse') this.callbacks.onHoverKind(null);
      this.callbacks.onSelectTile(tileId);
    }
  };

  private onPointerCancel = (e: PointerEvent): void => {
    if (e.pointerId !== this.activePointerId) return;
    this.activePointerId = null;
    this.dragTileId = null;
    this.dragTileWasSelected = false;
    this.isTouchScrubbing = false;
    this.dragVisualLift = 0;
    this.syncHandTargetElevations();
  };

  private onResize = (): void => {
    if (this.disposed) return;
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.updateAdaptiveCameraTarget(false);
    this.camera.fov = this.adaptiveTargetFov;
    this.camera.updateProjectionMatrix();
    const isSmallTouch =
      (window.matchMedia?.('(pointer: coarse)').matches || 'ontouchstart' in window) &&
      Math.min(w, h) < 820;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isSmallTouch ? 1.75 : 2));
    this.renderer.setSize(w, h);
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.composer.setSize(w, h);
  };

  // ===================== Render Loop =====================

  private animate = (): void => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.animate);

    const now = performance.now();

    // Smooth adaptive camera preset & viewport transition
    this.camera.position.lerp(this.adaptiveCamPos, 0.1);
    this.curLookAt.lerp(this.adaptiveCamLook, 0.1);
    if (Math.abs(this.camera.fov - this.adaptiveTargetFov) > 0.05) {
      this.camera.fov += (this.adaptiveTargetFov - this.camera.fov) * 0.12;
      this.camera.updateProjectionMatrix();
    }
    this.camera.lookAt(this.curLookAt);

    // Opening ceremony (dice -> sequential wall-to-hand dealing -> flowers & upright sort)
    if (this.openingCeremony) {
      this.updateOpeningCeremony(now);
    } else {
      // Smooth hand tile elevation
      for (const h of this.handItems) {
        h.obj.position.y += (h.targetY - h.obj.position.y) * 0.25;
      }
    }

    // Bobbing & rotating latest discard golden crystal
    if (this.latestPointerGroup.visible) {
      const diamond = this.latestPointerGroup.children[1];
      if (diamond) {
        diamond.rotation.y += 0.045;
        diamond.position.y = 0.24 + Math.sin(now * 0.0065) * 0.12;
      }
      const ring = this.latestPointerGroup.children[0];
      if (ring) {
        const s = 1 + Math.sin(now * 0.0065) * 0.08;
        ring.scale.set(s, s, 1);
      }
    }

    // Dice tumble animation on round start (mathematically guaranteed never to clip compass plate!)
    const rotMat = this.tempRotMat;
    const shortestAngleLerp = (cur: number, target: number, alpha: number): number => {
      let diff = ((target - cur + Math.PI) % (Math.PI * 2)) - Math.PI;
      if (diff < -Math.PI) diff += Math.PI * 2;
      return cur + diff * alpha;
    };

    if (now < this.diceAnimUntil) {
      const rem = (this.diceAnimUntil - now) / Math.max(1, this.diceAnimDuration);
      this.diceMeshes.forEach((d, idx) => {
        d.rotation.x += 0.26 * rem;
        d.rotation.y += 0.32 * rem;
        d.rotation.z += 0.18 * rem;
        rotMat.makeRotationFromEuler(d.rotation);
        const e = rotMat.elements;
        const minY = 0.097 + 0.2 * (Math.abs(e[1]) + Math.abs(e[5]) + Math.abs(e[9]));
        d.position.y = Math.max(minY, 0.52 + Math.abs(Math.sin(now * 0.018 + idx * 1.4)) * 0.9 * rem);
      });
    } else {
      this.diceMeshes.forEach((d, idx) => {
        const target = this.diceTargets[idx];
        d.rotation.x = shortestAngleLerp(d.rotation.x, target.rx, 0.32);
        d.rotation.y = shortestAngleLerp(d.rotation.y, target.ry, 0.32);
        d.rotation.z = shortestAngleLerp(d.rotation.z, target.rz, 0.32);
        rotMat.makeRotationFromEuler(d.rotation);
        const e = rotMat.elements;
        const minY = 0.097 + 0.2 * (Math.abs(e[1]) + Math.abs(e[5]) + Math.abs(e[9]));
        d.position.y = Math.max(minY, d.position.y + (DICE_REST_Y - d.position.y) * 0.28);
      });
    }

    // Update dynamic height-responsive contact shadows beneath the two center dice
    if (this.aoQuality !== 'off') {
      this.diceMeshes.forEach((d, idx) => {
        const shadow = this.diceShadowMeshes[idx];
        const shadowMat = this.diceShadowMats[idx];
        if (!shadow || !shadowMat) return;
        const lift = Math.max(0, d.position.y - DICE_REST_Y);
        const fade = Math.max(0.18, 1 - lift * 0.72);
        const spread = 0.68 * (1 + lift * 0.45);
        shadow.scale.set(spread, spread, 1);
        shadow.rotation.z = -d.rotation.y;
        shadowMat.opacity = 0.68 * fade;
      });
    }

    // Ethereal top-down discard landing animation
    if (this.activeDrop) {
      this.applyDiscardDropFrame(now);
    }

    // Ultra-gentle warm candle/lantern breath on side parlor lamps (serene, never distracting)
    if (this.lanternLights.length > 0 && this.lanternPaperMat) {
      const shimmer = 1 + Math.sin(now * 0.0018) * 0.035 + Math.sin(now * 0.0031) * 0.015;
      this.lanternPaperMat.emissiveIntensity = 0.78 * shimmer;
      for (let i = 0; i < this.lanternLights.length; i++) {
        this.lanternLights[i].intensity = 5.2 * shimmer;
      }
    }

    if (this.aoQuality === 'off') {
      this.renderer.render(this.scene, this.camera);
    } else {
      this.composer.render();
    }

    if (now - this.lastPosBroadcast > 90) {
      this.lastPosBroadcast = now;
      this.broadcastHandScreenPositions();
    }
  };

  private broadcastHandScreenPositions(): void {
    if (this.openingCeremony || this.handItems.length === 0) {
      if (this.lastBroadcastPositions.length > 0) {
        this.lastBroadcastPositions = [];
        this.callbacks.onHandScreenPositions([]);
      }
      return;
    }
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    const v = this.tempProjVec;
    const out: HandTileScreenPos[] = [];

    for (const item of this.handItems) {
      item.obj.getWorldPosition(v);
      v.y += TILE_H * 0.72;
      v.project(this.camera);
      out.push({
        tileId: item.meta.tileId!,
        tileKind: item.meta.tileKind,
        x: (v.x * 0.5 + 0.5) * w,
        y: (-v.y * 0.5 + 0.5) * h,
      });
    }

    // Avoid triggering 11Hz React HUD re-renders when hand tile screen coordinates haven't moved
    const prev = this.lastBroadcastPositions;
    let moved = prev.length !== out.length;
    if (!moved) {
      for (let i = 0; i < out.length; i++) {
        if (
          prev[i].tileId !== out[i].tileId ||
          Math.abs(prev[i].x - out[i].x) >= 0.5 ||
          Math.abs(prev[i].y - out[i].y) >= 0.5
        ) {
          moved = true;
          break;
        }
      }
    }
    if (!moved) return;

    this.lastBroadcastPositions = out;
    this.callbacks.onHandScreenPositions(out);
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    const dom = this.renderer.domElement;
    dom.removeEventListener('pointermove', this.onPointerMove);
    dom.removeEventListener('pointerdown', this.onPointerDown);
    dom.removeEventListener('pointerup', this.onPointerUp);
    dom.removeEventListener('pointercancel', this.onPointerCancel);
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('orientationchange', this.onResize);
    window.visualViewport?.removeEventListener('resize', this.onResize);
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.cleanupActiveDrop(false);
    this.compassTex?.dispose();
    this.envRT.dispose();
    this.ivoryBodyGeo.dispose();
    this.jadeBackGeo.dispose();
    this.facePlateGeo.dispose();
    this.contactShadowGeo.dispose();
    this.contactShadowMat.dispose();
    this.contactShadowLiftedMat.dispose();
    this.wallSeamShadowMat.dispose();
    this.dropIvoryMat.dispose();
    this.dropBackMat.dispose();
    this.dropFaceMat.dispose();
    this.dropBackArtMat.dispose();
    this.dropContactShadowMat.dispose();
    for (const m of this.diceShadowMats) m.dispose();
    for (const r of this.parlorDisposables) r.dispose();
    this.parlorDisposables = [];
    this.gtaoPass.dispose();
    this.outputPass.dispose();
    this.composer.dispose();
    this.renderer.dispose();
    if (dom.parentElement === this.container) {
      this.container.removeChild(dom);
    }
  }
}
