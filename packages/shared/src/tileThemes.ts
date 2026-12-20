import type { TileKind } from './tiles.js';

export const BUILTIN_TILE_THEME_IDS = [
  'classic',
  'pikachu',
  'doraemon',
  'peashooter',
  'kirby',
] as const;

export type BuiltinTileThemeId = (typeof BUILTIN_TILE_THEME_IDS)[number];

/** Dynamic theme identifier: built-in IDs, server community IDs (`u_...`), or local draft IDs (`local_...`) */
export type TileThemeId = string;

export const VALID_THEME_ID_REGEX = /^[a-z0-9][a-z0-9_-]{0,63}$/;

export type ThemeSource = 'builtin' | 'community' | 'local';

export type ThemeVfxPreset = 'classic' | 'lightning' | 'portal' | 'nature' | 'star';
export type ThemeSfxPreset = 'classic' | 'spark' | 'bell' | 'pop' | 'chime';

export const THEME_VFX_PRESETS: readonly { id: ThemeVfxPreset; label: string }[] = [
  { id: 'classic', label: '经典光晕' },
  { id: 'lightning', label: '雷电火花' },
  { id: 'portal', label: '传送旋涡' },
  { id: 'nature', label: '自然藤叶' },
  { id: 'star', label: '星辰坠落' },
];

export const THEME_SFX_PRESETS: readonly { id: ThemeSfxPreset; label: string }[] = [
  { id: 'classic', label: '清脆骨牌' },
  { id: 'spark', label: '电光脆响' },
  { id: 'bell', label: '奇幻铃音' },
  { id: 'pop', label: '自然轻弹' },
  { id: 'chime', label: '星辰风铃' },
];

export interface ThemeCatalogItem {
  id: TileThemeId;
  name: string;
  shortName: string;
  description: string;
  author: string;
  source: ThemeSource;
  schemaVersion: 1;
  /** Content hash for immutable HTTP & IndexedDB caching */
  contentHash: string;
  swatch: string;
  swatchSecondary: string;
  /** Hex string e.g. '#f0e6d2' for 3D tile front body */
  bodyColor: string;
  /** Hex string e.g. '#eab308' for 3D tile back cap (null = follow user customBackColor) */
  backColor: string | null;
  supportsCustomBackColor: boolean;
  vfxPreset: ThemeVfxPreset;
  sfxPreset: ThemeSfxPreset;
  /** Optional small thumbnail URL or data URL for library cards */
  previewUrl?: string | null;
  createdAt: number;
  sizeBytes: number;
  /** Populated per-request on server: true if caller is uploader or current room host */
  canDelete?: boolean;
}

export interface ThemeSurfaceConfig {
  /** Radial gradient stops [inner, mid, outer] for the tile front face */
  faceGradient: [string, string, string];
  /** Inner frame border stroke color (hex or rgba) */
  borderColor: string;
  /** Corner rank number color for suit & flower tiles */
  cornerRankColor: string;
  /** Whether to draw crisp corner rank indices (recommended true for playability) */
  showCornerRank: boolean;
  /** Normal-map engraving depth multiplier (0 ~ 2, default 1) */
  bumpStrength: number;
}

export interface ThemePaletteConfig {
  wanNum: string;
  wanChar: string;
  tongColors: [string, string, string];
  tiaoColors: [string, string, string];
  windColor: string;
  redDragonColor: string;
  greenDragonColor: string;
  whiteDragonColor: string;
  flowerAccent: string;
}

export interface ThemeBackConfig {
  /** Inline SVG string, data URL, or zip-relative asset path */
  artwork?: string;
  /** Fallback/base vertical gradient [top, bottom] */
  gradient: [string, string];
  borderColor: string;
  /** Optional short emblem text on tile back if no artwork SVG is provided */
  badgeText?: string;
}

/**
 * Modular motif assets: each string can be an inline `<svg>...</svg>`,
 * a validated `data:image/(png|jpeg|webp);base64,...`, or a zip-relative path like `assets/dot.svg`.
 */
export interface ThemeMotifsConfig {
  /** Default dot icon for Tong (筒) tiles, repeated automatically in authentic 1~9 layouts */
  tongDot?: string;
  /** Optional variant dots [green/primary, blue/secondary, red/accent] */
  tongDots?: [string?, string?, string?];
  /** Special large medallion for 1-Tong (一筒) */
  tongOne?: string;
  /** Vertical rod/stick motif for 2~9 Tiao (条) */
  tiaoStick?: string;
  /** Optional variant sticks [green, blue, red] */
  tiaoSticks?: [string?, string?, string?];
  /** Special character/mascot illustration for 1-Tiao (幺鸡) */
  tiaoOne?: string;
  /** Subtle decorative crest/frame for Wan (万) tiles */
  wanAccent?: string;
  /** Custom artwork for Red Dragon (红中) */
  redDragon?: string;
  /** Custom artwork for Green Dragon (发财) */
  greenDragon?: string;
  /** Custom artwork/frame for White Dragon (白板) */
  whiteDragon?: string;
  /** Optional subtle watermark/badge behind Wind tiles (东南西北) */
  windAccent?: string;
  /** Optional wreath/emblem for Flower tiles (春夏秋冬梅兰竹菊) */
  flowerAccent?: string;
}

export type VfxVec3 = [number, number, number];

export type VfxEase = 'linear' | 'easeOut' | 'easeIn' | 'easeInOut' | 'bounce' | 'pulse';

export interface VfxKeyframe {
  /** Normalized timeline time in [0, 1] */
  t: number;
  pos?: VfxVec3;
  /** Euler rotation in radians [rx, ry, rz] */
  rot?: VfxVec3;
  scale?: number | VfxVec3;
  opacity?: number;
}

export type VfxActorShape =
  | 'box'
  | 'cylinder'
  | 'sphere'
  | 'cone'
  | 'torus'
  | 'ring'
  | 'disc'
  | 'plane'
  | 'star'
  | 'polyline'
  | 'group';

export interface VfxActor {
  shape: VfxActorShape;
  /**
   * Shape dimensions:
   * - box: [w, h, d]
   * - cylinder: [radiusTop, radiusBottom, height]
   * - sphere / star: [radius]
   * - cone: [radius, height]
   * - torus: [radius, tube]
   * - ring: [innerRadius, outerRadius]
   * - disc: [radius]
   * - plane: [width, height]
   * - polyline: [thickness]
   */
  size?: [number, number?, number?];
  /** 3D polyline path vertices (for shape === 'polyline', 2..10 points) */
  points?: VfxVec3[];
  color?: string;
  emissive?: string;
  emissiveIntensity?: number;
  metalness?: number;
  roughness?: number;
  blending?: 'normal' | 'additive';
  /** Optional inline SVG (or zip asset path) mapped as texture onto plane / disc / box */
  svg?: string;
  /** Optional reference to an existing motif/back asset (e.g. 'motifs.tiaoOne', 'motifs.tongDots.0') */
  svgRef?: string;
  pos?: VfxVec3;
  rot?: VfxVec3;
  scale?: number | VfxVec3;
  opacity?: number;
  ease?: VfxEase;
  keyframes?: VfxKeyframe[];
  /** Nested child actors when shape === 'group' (max depth 2) */
  children?: VfxActor[];
}

export type VfxEmitterShape = 'sphere' | 'box' | 'disc' | 'star' | 'octa' | 'plane' | 'sprite';
export type VfxEmitterPattern = 'fountain' | 'radial' | 'vortex' | 'fall' | 'rise' | 'burst';

export interface VfxEmitter {
  shape: VfxEmitterShape;
  count: number;
  color?: string;
  secondaryColor?: string;
  size?: number;
  svg?: string;
  svgRef?: string;
  blending?: 'normal' | 'additive';
  origin?: VfxVec3;
  spread?: number;
  pattern: VfxEmitterPattern;
  speed?: number;
  gravity?: number;
  spin?: number;
  startAt?: number;
  endAt?: number;
}

export interface VfxTileAnim {
  /** Normalized time [0..0.6] when the discarded tile begins appearing */
  appearAt: number;
  /** Normalized time [0.25..0.95] when the tile finishes settling onto its river slot */
  settleAt: number;
  /** Starting offset [dx, dy, dz] relative to the final discard slot */
  startOffset: VfxVec3;
  /** Extra parabolic pop arc height along +Y during travel */
  arcHeight: number;
  startScale: number;
  /** Full rotation turns [tx, ty, tz] performed during entry */
  spinTurns: VfxVec3;
  ease: VfxEase;
}

export interface ThemeVfxConfig {
  /** Total effect duration in ms (350 ~ 900, default 600) */
  durationMs: number;
  /** Freeform 3D scene-graph actors (up to 16 nodes total across groups) */
  actors: VfxActor[];
  /** Custom particle emitters (up to 3 emitters, <= 24 total particles) */
  emitters: VfxEmitter[];
  /** Discarded tile entry trajectory */
  tileAnim?: VfxTileAnim;
}

export type ThemeSfxOscWave = 'sine' | 'triangle' | 'square' | 'sawtooth';
export type ThemeSfxNoiseFilter = 'bandpass' | 'highpass' | 'lowpass';

export type ThemeSfxEvent =
  | {
      type: 'osc';
      wave: ThemeSfxOscWave;
      /** Start frequency in Hz (80 ~ 4800) */
      freqFrom: number;
      /** End frequency in Hz for pitch glide (optional, defaults to freqFrom) */
      freqTo?: number;
      delay: number;
      duration: number;
      gain: number;
    }
  | {
      type: 'noise';
      filter: ThemeSfxNoiseFilter;
      freq: number;
      q: number;
      delay: number;
      duration: number;
      gain: number;
    };

export interface ThemeSfxConfig {
  /** Up to 8 Web Audio synthesizer events played alongside the tile clack */
  events: ThemeSfxEvent[];
}

export interface ThemePackManifest {
  schemaVersion: 1;
  meta: {
    name: string;
    shortName: string;
    description: string;
    author: string;
    swatch: string;
    swatchSecondary: string;
    bodyColor: string;
    backColor: string | null;
    supportsCustomBackColor: boolean;
    vfxPreset: ThemeVfxPreset;
    sfxPreset: ThemeSfxPreset;
  };
  surface: ThemeSurfaceConfig;
  palette: ThemePaletteConfig;
  back: ThemeBackConfig;
  motifs: ThemeMotifsConfig;
  /**
   * Optional per-tile full-face artwork overrides keyed by canonical numeric TileKind ("0".."41").
   * Values are inline SVG, data URL, or zip-relative asset path.
   */
  overrides: Record<string, string>;
  /** Optional AI-authored declarative 3D scene-graph discard VFX */
  vfx?: ThemeVfxConfig;
  /** Optional AI-authored Web Audio synthesizer discard SFX */
  sfx?: ThemeSfxConfig;
}

/** Resolves an `svgRef` like 'motifs.tiaoOne', 'motifs.tongDots.0', 'back.artwork' to its asset string */
export function resolveThemeSvgRef(manifest: ThemePackManifest, svgRef?: string): string | undefined {
  if (!svgRef || typeof svgRef !== 'string') return undefined;
  const key = svgRef.trim();
  if (key === 'back.artwork') return manifest.back.artwork;
  if (key.startsWith('motifs.tongDots.')) {
    const idx = Number(key.slice('motifs.tongDots.'.length));
    return Number.isInteger(idx) ? manifest.motifs.tongDots?.[idx] : undefined;
  }
  if (key.startsWith('motifs.tiaoSticks.')) {
    const idx = Number(key.slice('motifs.tiaoSticks.'.length));
    return Number.isInteger(idx) ? manifest.motifs.tiaoSticks?.[idx] : undefined;
  }
  if (key.startsWith('motifs.')) {
    const field = key.slice('motifs.'.length) as Exclude<
      keyof ThemeMotifsConfig,
      'tongDots' | 'tiaoSticks'
    >;
    const val = manifest.motifs[field];
    return typeof val === 'string' ? val : undefined;
  }
  if (key.startsWith('overrides.')) {
    const k = parseTileOverrideKey(key.slice('overrides.'.length));
    return k !== null ? manifest.overrides[String(k)] : undefined;
  }
  return undefined;
}

/** Collects all inline SVG / relative asset strings referenced inside a ThemeVfxConfig tree */
export function collectVfxAssetStrings(vfx?: ThemeVfxConfig): string[] {
  if (!vfx) return [];
  const out: string[] = [];
  const walk = (actors: readonly VfxActor[]) => {
    for (const a of actors) {
      if (a.svg) out.push(a.svg);
      if (a.children) walk(a.children);
    }
  };
  walk(vfx.actors);
  for (const e of vfx.emitters) {
    if (e.svg) out.push(e.svg);
  }
  return out;
}

export interface ThemePackBundle {
  catalog: ThemeCatalogItem;
  manifest: ThemePackManifest;
  /** Base URL for zip-extracted static assets served by server (e.g. '/api/themes/u_xxx/assets/') */
  assetBaseUrl?: string;
  /** Inlined data URLs for zip assets when previewing locally or storing in IndexedDB */
  inlineAssets?: Record<string, string>;
}

export const BUILTIN_THEME_CATALOG: readonly ThemeCatalogItem[] = [
  {
    id: 'classic',
    name: '经典国风',
    shortName: '原版',
    description: '传统雕刻骨瓷牌面，温润典雅，支持自由定制牌背颜色',
    author: '官方内置',
    source: 'builtin',
    schemaVersion: 1,
    contentHash: 'builtin-classic-v1',
    swatch: '#16805f',
    swatchSecondary: '#f3ebd8',
    bodyColor: '#f0e6d2',
    backColor: null,
    supportsCustomBackColor: true,
    vfxPreset: 'classic',
    sfxPreset: 'classic',
    previewUrl: null,
    createdAt: 1700000000000,
    sizeBytes: 0,
    canDelete: false,
  },
  {
    id: 'pikachu',
    name: '黄色皮卡丘',
    shortName: '皮卡丘',
    description: '宝可梦全套元素：精灵球筒、闪电条、皮卡丘幺鸡与图鉴白板',
    author: '官方内置',
    source: 'builtin',
    schemaVersion: 1,
    contentHash: 'builtin-pikachu-v1',
    swatch: '#facc15',
    swatchSecondary: '#dc2626',
    bodyColor: '#fbf3d5',
    backColor: '#eab308',
    supportsCustomBackColor: false,
    vfxPreset: 'lightning',
    sfxPreset: 'spark',
    previewUrl: null,
    createdAt: 1700000000001,
    sizeBytes: 25517,
    canDelete: false,
  },
  {
    id: 'doraemon',
    name: '蓝色哆啦A梦',
    shortName: '哆啦A梦',
    description: '秘密道具全套元素：铜锣烧与铃铛筒、竹蜻蜓条、任意门白板',
    author: '官方内置',
    source: 'builtin',
    schemaVersion: 1,
    contentHash: 'builtin-doraemon-v1',
    swatch: '#0ea5e9',
    swatchSecondary: '#ef4444',
    bodyColor: '#eef7fc',
    backColor: '#0284c7',
    supportsCustomBackColor: false,
    vfxPreset: 'portal',
    sfxPreset: 'bell',
    previewUrl: null,
    createdAt: 1700000000002,
    sizeBytes: 22654,
    canDelete: false,
  },
  {
    id: 'peashooter',
    name: '绿色豌豆射手',
    shortName: '豌豆射手',
    description: '植物大战僵尸全套元素：向日葵豌豆筒、藤蔓条、坚果墙白板',
    author: '官方内置',
    source: 'builtin',
    schemaVersion: 1,
    contentHash: 'builtin-peashooter-v1',
    swatch: '#22c55e',
    swatchSecondary: '#f59e0b',
    bodyColor: '#f0f8ea',
    backColor: '#16a34a',
    supportsCustomBackColor: false,
    vfxPreset: 'nature',
    sfxPreset: 'pop',
    previewUrl: null,
    createdAt: 1700000000003,
    sizeBytes: 21273,
    canDelete: false,
  },
  {
    id: 'kirby',
    name: '粉色星之卡比',
    shortName: '星之卡比',
    description: '梦幻星之国全套元素：传送之星筒、星之杖条、元气番茄红中',
    author: '官方内置',
    source: 'builtin',
    schemaVersion: 1,
    contentHash: 'builtin-kirby-v1',
    swatch: '#f472b6',
    swatchSecondary: '#fbbf24',
    bodyColor: '#fdf0f5',
    backColor: '#ec4899',
    supportsCustomBackColor: false,
    vfxPreset: 'star',
    sfxPreset: 'chime',
    previewUrl: null,
    createdAt: 1700000000004,
    sizeBytes: 20759,
    canDelete: false,
  },
];

export const BUILTIN_THEME_ID_SET: ReadonlySet<string> = new Set(BUILTIN_TILE_THEME_IDS);

export function isBuiltinThemeId(id: string): id is BuiltinTileThemeId {
  return BUILTIN_THEME_ID_SET.has(id);
}

export function hexColorToNumber(hex: string, fallback = 0xf0e6d2): number {
  const m = /^#([0-9a-fA-F]{6})$/.exec(hex.trim());
  if (!m) return fallback;
  return parseInt(m[1], 16);
}

// ===================== Tile Code Mapping =====================

const TILE_KEY_MAP: ReadonlyMap<string, TileKind> = (() => {
  const m = new Map<string, TileKind>();
  for (let i = 0; i < 42; i++) m.set(String(i), i);
  for (let r = 1; r <= 9; r++) {
    m.set(`${r}m`, r - 1);
    m.set(`${r}w`, r - 1);
    m.set(`wan${r}`, r - 1);
    m.set(`${r}p`, 9 + r - 1);
    m.set(`tong${r}`, 9 + r - 1);
    m.set(`${r}s`, 18 + r - 1);
    m.set(`tiao${r}`, 18 + r - 1);
  }
  const aliases: Array<[string[], TileKind]> = [
    [['east', 'e', 'dong', '东', '東', '东风'], 27],
    [['south', 's', 'nan', '南', '南风'], 28],
    [['west', 'w', 'xi', '西', '西风'], 29],
    [['north', 'n', 'bei', '北', '北风'], 30],
    [['red', 'zhong', 'chun', '中', '红中'], 31],
    [['green', 'fa', 'hatsu', '发', '發', '发财'], 32],
    [['white', 'bai', 'haku', '白', '白板'], 33],
    [['f1', 'spring', '春'], 34],
    [['f2', 'summer', '夏'], 35],
    [['f3', 'autumn', 'fall', '秋'], 36],
    [['f4', 'winter', '冬'], 37],
    [['f5', 'plum', '梅'], 38],
    [['f6', 'orchid', '兰'], 39],
    [['f7', 'bamboo', '竹'], 40],
    [['f8', 'chrysanthemum', 'chrys', '菊'], 41],
    [['一万'], 0],
    [['一筒'], 9],
    [['一条', '幺鸡'], 18],
  ];
  for (const [keys, kind] of aliases) {
    for (const k of keys) m.set(k, kind);
  }
  return m;
})();

export function parseTileOverrideKey(rawKey: string): TileKind | null {
  const cleaned = rawKey.trim().toLowerCase().replace(/^tile[_-]?/, '').replace(/\.(png|webp|jpg|jpeg|svg)$/, '');
  const found = TILE_KEY_MAP.get(cleaned);
  return found !== undefined ? found : null;
}

// ===================== Strict SVG Sanitizer =====================

const MAX_SVG_BYTES = 64 * 1024;
const MAX_DATA_URL_BYTES = 512 * 1024;

const FORBIDDEN_SVG_TAG_RE =
  /<\s*\/?\s*(script|foreignObject|iframe|object|embed|applet|meta|link|audio|video|base|form|input|textarea|button|handler|set|animateMotion|animateTransform|animate)\b/i;

const DANGEROUS_ATTR_RE =
  /\b(on[a-z0-9_-]+\s*=|formaction\s*=|javascript\s*:|vbscript\s*:|data\s*:\s*text\/html|data\s*:\s*application\/|data\s*:\s*image\/svg)/i;

const EXTERNAL_REF_RE =
  /\b(?:xlink:)?(?:href|src)\s*=\s*["']\s*(?:https?:|\/\/|ftp:|file:)/i;

const CSS_EXTERNAL_RE = /(?:@import|expression\s*\(|behavior\s*:|url\s*\(\s*["']?\s*(?:https?:|\/\/|javascript:|data:))/i;

export interface SvgSanitizeResult {
  ok: boolean;
  svg?: string;
  error?: string;
}

export function sanitizeThemeSvg(raw: string): SvgSanitizeResult {
  if (typeof raw !== 'string') {
    return { ok: false, error: 'SVG 必须是字符串。' };
  }
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return { ok: false, error: 'SVG 内容为空。' };
  }
  if (trimmed.length > MAX_SVG_BYTES) {
    return { ok: false, error: `单个 SVG 体积超过上限（最大 ${Math.round(MAX_SVG_BYTES / 1024)}KB）。` };
  }

  // Strip XML declaration and comments before inspecting
  const stripped = trimmed
    .replace(/<\?xml[\s\S]*?\?>/gi, '')
    .replace(/<!DOCTYPE[\s\S]*?>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .trim();

  const match = /^<svg\b[^>]*>[\s\S]*<\/svg>$/i.exec(stripped);
  if (!match) {
    return { ok: false, error: 'SVG 必须是以 <svg ...> 开头、</svg> 结尾的完整标签。' };
  }

  if (FORBIDDEN_SVG_TAG_RE.test(stripped)) {
    return { ok: false, error: 'SVG 包含不安全标签（禁止 script / foreignObject / iframe / 动画脚本标签）。' };
  }
  if (DANGEROUS_ATTR_RE.test(stripped)) {
    return { ok: false, error: 'SVG 包含不安全事件属性或脚本协议（禁止 on* / javascript:）。' };
  }
  if (EXTERNAL_REF_RE.test(stripped)) {
    return { ok: false, error: 'SVG 禁止引用外部网络链接（http/https href/src）。' };
  }

  // Inspect inline <style> blocks if present
  const styleBlocks = stripped.match(/<style\b[^>]*>[\s\S]*?<\/style>/gi) ?? [];
  for (const block of styleBlocks) {
    if (CSS_EXTERNAL_RE.test(block)) {
      return { ok: false, error: 'SVG 的 <style> 中禁止使用外部 url() 或 @import。' };
    }
  }

  // Also check inline style="..." attributes for external url()
  const inlineStyles = stripped.match(/\bstyle\s*=\s*(?:"[^"]*"|'[^']*')/gi) ?? [];
  for (const st of inlineStyles) {
    if (CSS_EXTERNAL_RE.test(st)) {
      return { ok: false, error: 'SVG 的内联样式中禁止使用外部 url()。' };
    }
  }

  // Ensure xmlns="http://www.w3.org/2000/svg" so Blob -> Image renders reliably on Safari/Chrome/Firefox
  let normalized = stripped;
  const openTagMatch = /^<svg\b([^>]*)>/i.exec(normalized);
  if (openTagMatch && !/\bxmlns\s*=/i.test(openTagMatch[1])) {
    normalized = normalized.replace(/^<svg\b/i, '<svg xmlns="http://www.w3.org/2000/svg"');
  }

  return { ok: true, svg: normalized };
}

export function isSafeRasterDataUrl(val: string): boolean {
  if (typeof val !== 'string' || val.length > MAX_DATA_URL_BYTES) return false;
  return /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=\s]+$/.test(val.trim());
}

export function isSafeRelativeAssetPath(val: string): boolean {
  if (typeof val !== 'string') return false;
  const s = val.trim();
  if (s.length === 0 || s.length > 180) return false;
  if (s.startsWith('/') || s.startsWith('\\') || s.includes('..') || s.includes('\\') || s.includes(':')) {
    return false;
  }
  return /^[A-Za-z0-9_./-]+\.(png|webp|jpg|jpeg|svg)$/i.test(s);
}

// ===================== JSON Extraction & Schema Validation =====================

export function extractJsonFromAiOutput(raw: string): { ok: boolean; data?: unknown; error?: string } {
  if (typeof raw !== 'string' || raw.trim().length === 0) {
    return { ok: false, error: '输入内容为空，请粘贴 AI 生成的 JSON 或上传主题文件。' };
  }

  const trimmed = raw.trim().replace(/^\uFEFF/, '');

  // 1. Direct JSON parse
  try {
    return { ok: true, data: JSON.parse(trimmed) };
  } catch {
    // try extracting from markdown fences or outermost braces
  }

  // 2. Markdown code fence ```json ... ``` or ``` ... ```
  const fenceRegex = /```(?:json|JSON)?\s*\r?\n?([\s\S]*?)```/g;
  let m: RegExpExecArray | null;
  while ((m = fenceRegex.exec(trimmed)) !== null) {
    const candidate = m[1].trim();
    if (!candidate) continue;
    try {
      return { ok: true, data: JSON.parse(candidate) };
    } catch {
      // keep searching
    }
  }

  // 3. Outermost balanced { ... }
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    const slice = trimmed.slice(firstBrace, lastBrace + 1);
    try {
      return { ok: true, data: JSON.parse(slice) };
    } catch (err) {
      return {
        ok: false,
        error: `JSON 解析失败（可能被 AI 截断或存在多余逗号/引号）：${err instanceof Error ? err.message : String(err)}`,
      };
    }
  }

  return { ok: false, error: '未在内容中找到有效的 JSON 对象（请确认包含完整的 {...} 结构）。' };
}

function sanitizeHex(raw: unknown, fallback: string): string {
  if (typeof raw === 'string') {
    const t = raw.trim();
    if (/^#[0-9a-fA-F]{6}$/.test(t)) return t.toLowerCase();
    // Expand 3-digit hex #rgb -> #rrggbb
    const short = /^#([0-9a-fA-F])([0-9a-fA-F])([0-9a-fA-F])$/.exec(t);
    if (short) {
      return `#${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}`.toLowerCase();
    }
  }
  return fallback;
}

function sanitizeCssColor(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const t = raw.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(t) || /^#[0-9a-fA-F]{3}$/.test(t)) {
    return sanitizeHex(t, fallback);
  }
  if (/^rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}(?:\s*,\s*(?:0|1|0?\.\d+))?\s*\)$/.test(t)) {
    return t;
  }
  return fallback;
}

function sanitizeText(raw: unknown, maxLen: number, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.replace(/[\r\n\t]+/g, ' ').trim().slice(0, maxLen);
  return cleaned || fallback;
}

const VALID_VFX_SET = new Set<string>(['classic', 'lightning', 'portal', 'nature', 'star']);
const VALID_SFX_SET = new Set<string>(['classic', 'spark', 'bell', 'pop', 'chime']);
const VALID_ACTOR_SHAPE_SET = new Set<string>([
  'box',
  'cylinder',
  'sphere',
  'cone',
  'torus',
  'ring',
  'disc',
  'plane',
  'star',
  'polyline',
  'group',
]);
const VALID_EASE_SET = new Set<string>(['linear', 'easeOut', 'easeIn', 'easeInOut', 'bounce', 'pulse']);
const VALID_EMITTER_SHAPE_SET = new Set<string>([
  'sphere',
  'box',
  'disc',
  'star',
  'octa',
  'plane',
  'sprite',
]);
const VALID_EMITTER_PATTERN_SET = new Set<string>([
  'fountain',
  'radial',
  'vortex',
  'fall',
  'rise',
  'burst',
]);
const VALID_OSC_WAVE_SET = new Set<string>(['sine', 'triangle', 'square', 'sawtooth']);
const VALID_NOISE_FILTER_SET = new Set<string>(['bandpass', 'highpass', 'lowpass']);

function clampNum(val: unknown, min: number, max: number, fallback: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function sanitizeVec3(raw: unknown, min: number, max: number, fallback: VfxVec3): VfxVec3 {
  if (!Array.isArray(raw)) return fallback;
  return [
    Number(clampNum(raw[0], min, max, fallback[0]).toFixed(3)),
    Number(clampNum(raw[1], min, max, fallback[1]).toFixed(3)),
    Number(clampNum(raw[2], min, max, fallback[2]).toFixed(3)),
  ];
}

function sanitizeScale(raw: unknown, fallback = 1): number | VfxVec3 {
  if (typeof raw === 'number') return Number(clampNum(raw, 0.001, 4.5, fallback).toFixed(3));
  if (Array.isArray(raw)) return sanitizeVec3(raw, 0.001, 4.5, [fallback, fallback, fallback]);
  return fallback;
}

function sanitizeSvgRef(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const s = raw.trim();
  if (/^(back\.artwork|motifs\.[a-zA-Z0-9_.]+|overrides\.[a-zA-Z0-9_]+)$/.test(s)) {
    return s;
  }
  return undefined;
}

export interface ThemeValidationOptions {
  /** If validating a ZIP archive, pass the set of normalized relative paths present in the ZIP */
  availableFiles?: ReadonlySet<string>;
}

export interface ThemeValidationResult {
  ok: boolean;
  manifest?: ThemePackManifest;
  errors: string[];
  warnings: string[];
  stats: {
    motifCount: number;
    overrideCount: number;
    hasBackArtwork: boolean;
  };
}

export function validateAndNormalizeThemePack(
  rawInput: unknown,
  options?: ThemeValidationOptions
): ThemeValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  let parsed: unknown = rawInput;
  if (typeof rawInput === 'string') {
    const ext = extractJsonFromAiOutput(rawInput);
    if (!ext.ok) {
      return {
        ok: false,
        errors: [ext.error ?? 'JSON 格式无效。'],
        warnings: [],
        stats: { motifCount: 0, overrideCount: 0, hasBackArtwork: false },
      };
    }
    parsed = ext.data;
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return {
      ok: false,
      errors: ['主题包根节点必须是一个 JSON 对象。'],
      warnings: [],
      stats: { motifCount: 0, overrideCount: 0, hasBackArtwork: false },
    };
  }

  const root = parsed as Record<string, unknown>;
  const schemaVersion = root.schemaVersion ?? 1;
  if (schemaVersion !== 1) {
    errors.push(`不支持的 schemaVersion：${String(schemaVersion)}（当前仅支持 1）。`);
  }

  // Meta
  const rawMeta = (root.meta && typeof root.meta === 'object' ? root.meta : root) as Record<string, unknown>;
  const name = sanitizeText(rawMeta.name, 24, '');
  if (!name) {
    errors.push('缺少主题名称 meta.name（1~24 字）。');
  }
  const shortName = sanitizeText(rawMeta.shortName, 8, name.slice(0, 6) || '自定义');
  const description = sanitizeText(rawMeta.description, 120, '社区创作的自定义麻将视觉风格');
  const author = sanitizeText(rawMeta.author, 20, '匿名雀士');

  const swatch = sanitizeHex(rawMeta.swatch, '#d97706');
  const swatchSecondary = sanitizeHex(rawMeta.swatchSecondary, '#fef3c7');
  const bodyColor = sanitizeHex(rawMeta.bodyColor, '#f4ecd8');
  const supportsCustomBackColor = Boolean(rawMeta.supportsCustomBackColor);
  const backColor =
    rawMeta.backColor === null || supportsCustomBackColor
      ? null
      : sanitizeHex(rawMeta.backColor, swatch);

  const vfxPreset: ThemeVfxPreset =
    typeof rawMeta.vfxPreset === 'string' && VALID_VFX_SET.has(rawMeta.vfxPreset)
      ? (rawMeta.vfxPreset as ThemeVfxPreset)
      : 'classic';
  const sfxPreset: ThemeSfxPreset =
    typeof rawMeta.sfxPreset === 'string' && VALID_SFX_SET.has(rawMeta.sfxPreset)
      ? (rawMeta.sfxPreset as ThemeSfxPreset)
      : 'classic';

  // Surface
  const rawSurface = (root.surface && typeof root.surface === 'object' ? root.surface : {}) as Record<string, unknown>;
  const rawGrad = Array.isArray(rawSurface.faceGradient) ? rawSurface.faceGradient : [];
  const faceGradient: [string, string, string] = [
    sanitizeHex(rawGrad[0], '#fbf6ea'),
    sanitizeHex(rawGrad[1], bodyColor),
    sanitizeHex(rawGrad[2], '#dfd2b5'),
  ];
  const rawBump = Number(rawSurface.bumpStrength);
  const bumpStrength = Number.isFinite(rawBump) ? Math.max(0, Math.min(2, rawBump)) : 1;
  const surface: ThemeSurfaceConfig = {
    faceGradient,
    borderColor: sanitizeCssColor(rawSurface.borderColor, 'rgba(135, 112, 76, 0.35)'),
    cornerRankColor: sanitizeHex(rawSurface.cornerRankColor, '#1e3a8a'),
    showCornerRank: rawSurface.showCornerRank !== false,
    bumpStrength,
  };

  // Palette
  const rawPal = (root.palette && typeof root.palette === 'object' ? root.palette : {}) as Record<string, unknown>;
  const rawTongCols = Array.isArray(rawPal.tongColors) ? rawPal.tongColors : [];
  const rawTiaoCols = Array.isArray(rawPal.tiaoColors) ? rawPal.tiaoColors : [];
  const palette: ThemePaletteConfig = {
    wanNum: sanitizeHex(rawPal.wanNum, '#1e3a8a'),
    wanChar: sanitizeHex(rawPal.wanChar, '#b91c1c'),
    tongColors: [
      sanitizeHex(rawTongCols[0], '#16a34a'),
      sanitizeHex(rawTongCols[1], '#2563eb'),
      sanitizeHex(rawTongCols[2], '#dc2626'),
    ],
    tiaoColors: [
      sanitizeHex(rawTiaoCols[0], '#15803d'),
      sanitizeHex(rawTiaoCols[1], '#1d4ed8'),
      sanitizeHex(rawTiaoCols[2], '#dc2626'),
    ],
    windColor: sanitizeHex(rawPal.windColor, '#1e293b'),
    redDragonColor: sanitizeHex(rawPal.redDragonColor, '#dc2626'),
    greenDragonColor: sanitizeHex(rawPal.greenDragonColor, '#15803d'),
    whiteDragonColor: sanitizeHex(rawPal.whiteDragonColor, '#1d4ed8'),
    flowerAccent: sanitizeHex(rawPal.flowerAccent, swatch),
  };

  // Helper to validate a single visual asset value (inline SVG, data URL, or relative zip path)
  const validateAsset = (val: unknown, fieldName: string): string | undefined => {
    if (val === undefined || val === null || val === '') return undefined;
    if (typeof val !== 'string') {
      errors.push(`${fieldName} 必须是 SVG 字符串、图片路径或合法 Base64 DataURL。`);
      return undefined;
    }
    const trimmed = val.trim();
    if (trimmed.startsWith('<svg') || trimmed.startsWith('<?xml') || trimmed.includes('<svg')) {
      const res = sanitizeThemeSvg(trimmed);
      if (!res.ok) {
        errors.push(`${fieldName}：${res.error}`);
        return undefined;
      }
      return res.svg;
    }
    if (trimmed.startsWith('data:')) {
      if (!isSafeRasterDataUrl(trimmed)) {
        errors.push(`${fieldName} 的 DataURL 格式不受支持或体积超过 512KB（仅支持 PNG/JPEG/WebP）。`);
        return undefined;
      }
      return trimmed;
    }
    if (isSafeRelativeAssetPath(trimmed)) {
      const norm = trimmed.replace(/^\.\//, '');
      if (options?.availableFiles && !options.availableFiles.has(norm)) {
        errors.push(`${fieldName} 引用的资源文件 "${norm}" 在压缩包中不存在。`);
        return undefined;
      }
      if (!options?.availableFiles) {
        errors.push(`${fieldName} 引用了外部文件路径 "${norm}"，单文件 JSON 模式请直接内联 SVG，或将图片与 manifest.json 一起打包为 ZIP 上传。`);
        return undefined;
      }
      return norm;
    }
    errors.push(`${fieldName} 不是有效的内联 SVG、Base64 图片或安全相对路径。`);
    return undefined;
  };

  // Back
  const rawBack = (root.back && typeof root.back === 'object' ? root.back : {}) as Record<string, unknown>;
  const rawBackGrad = Array.isArray(rawBack.gradient) ? rawBack.gradient : [];
  const backArtwork = validateAsset(rawBack.artwork ?? rawBack.svg ?? rawBack.image, 'back.artwork');
  const back: ThemeBackConfig = {
    artwork: backArtwork,
    gradient: [
      sanitizeHex(rawBackGrad[0], backColor ?? swatch),
      sanitizeHex(rawBackGrad[1], swatchSecondary),
    ],
    borderColor: sanitizeCssColor(rawBack.borderColor, 'rgba(255, 255, 255, 0.72)'),
    badgeText: typeof rawBack.badgeText === 'string' ? sanitizeText(rawBack.badgeText, 4, '') || undefined : undefined,
  };

  // Motifs
  const rawMotifs = (root.motifs && typeof root.motifs === 'object' ? root.motifs : {}) as Record<string, unknown>;
  const motifs: ThemeMotifsConfig = {};
  let motifCount = 0;

  const setMotif = (
    key: Exclude<keyof ThemeMotifsConfig, 'tongDots' | 'tiaoSticks'>,
    value: unknown
  ) => {
    const v = validateAsset(value, `motifs.${key}`);
    if (v) {
      motifs[key] = v;
      motifCount++;
    }
  };

  setMotif('tongDot', rawMotifs.tongDot);
  setMotif('tongOne', rawMotifs.tongOne);
  setMotif('tiaoStick', rawMotifs.tiaoStick);
  setMotif('tiaoOne', rawMotifs.tiaoOne);
  setMotif('wanAccent', rawMotifs.wanAccent);
  setMotif('redDragon', rawMotifs.redDragon);
  setMotif('greenDragon', rawMotifs.greenDragon);
  setMotif('whiteDragon', rawMotifs.whiteDragon);
  setMotif('windAccent', rawMotifs.windAccent);
  setMotif('flowerAccent', rawMotifs.flowerAccent);

  if (Array.isArray(rawMotifs.tongDots)) {
    const arr: [string?, string?, string?] = [];
    for (let i = 0; i < 3; i++) {
      const v = validateAsset(rawMotifs.tongDots[i], `motifs.tongDots[${i}]`);
      if (v) {
        arr[i] = v;
        motifCount++;
      }
    }
    if (arr.some(Boolean)) motifs.tongDots = arr;
  }

  if (Array.isArray(rawMotifs.tiaoSticks)) {
    const arr: [string?, string?, string?] = [];
    for (let i = 0; i < 3; i++) {
      const v = validateAsset(rawMotifs.tiaoSticks[i], `motifs.tiaoSticks[${i}]`);
      if (v) {
        arr[i] = v;
        motifCount++;
      }
    }
    if (arr.some(Boolean)) motifs.tiaoSticks = arr;
  }

  // Overrides
  const rawOverrides =
    root.overrides && typeof root.overrides === 'object' && !Array.isArray(root.overrides)
      ? (root.overrides as Record<string, unknown>)
      : {};
  const overrides: Record<string, string> = {};
  let overrideCount = 0;

  for (const [k, v] of Object.entries(rawOverrides)) {
    const kind = parseTileOverrideKey(k);
    if (kind === null) {
      warnings.push(`已忽略无法识别的覆盖牌键名 "${k}"（支持 "0"~"41" 或 "1m"~"9m"/"1p"~"9p"/"1s"~"9s"/"east"/"red"/"f1" 等）。`);
      continue;
    }
    const validated = validateAsset(v, `overrides.${k}`);
    if (validated) {
      overrides[String(kind)] = validated;
      overrideCount++;
    }
  }

  // Optional AI-Authored Declarative 3D Scene-Graph VFX
  let vfx: ThemeVfxConfig | undefined;
  if (root.vfx && typeof root.vfx === 'object' && !Array.isArray(root.vfx)) {
    const rv = root.vfx as Record<string, unknown>;
    let actorBudget = 16;

    const parseKeyframes = (rawKfs: unknown): VfxKeyframe[] | undefined => {
      if (!Array.isArray(rawKfs) || rawKfs.length === 0) return undefined;
      const list: VfxKeyframe[] = [];
      for (const item of rawKfs.slice(0, 6)) {
        if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
        const rk = item as Record<string, unknown>;
        const kf: VfxKeyframe = {
          t: Number(clampNum(rk.t, 0, 1, 0).toFixed(3)),
        };
        if (rk.pos !== undefined) kf.pos = sanitizeVec3(rk.pos, -4, 6, [0, 0, 0]);
        if (rk.rot !== undefined) kf.rot = sanitizeVec3(rk.rot, -25, 25, [0, 0, 0]);
        if (rk.scale !== undefined) kf.scale = sanitizeScale(rk.scale, 1);
        if (rk.opacity !== undefined) kf.opacity = Number(clampNum(rk.opacity, 0, 1, 1).toFixed(3));
        list.push(kf);
      }
      if (list.length === 0) return undefined;
      list.sort((a, b) => a.t - b.t);
      return list;
    };

    const parseActors = (rawList: unknown, depth: number, pathPrefix: string): VfxActor[] => {
      if (!Array.isArray(rawList) || depth > 2) return [];
      const out: VfxActor[] = [];
      for (let i = 0; i < rawList.length && actorBudget > 0; i++) {
        const item = rawList[i];
        if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
        const ra = item as Record<string, unknown>;
        const shapeRaw = typeof ra.shape === 'string' ? ra.shape.trim() : '';
        if (!VALID_ACTOR_SHAPE_SET.has(shapeRaw)) continue;
        const shape = shapeRaw as VfxActorShape;
        actorBudget--;

        const fieldPath = `${pathPrefix}[${i}]`;
        const svg = validateAsset(ra.svg, `${fieldPath}.svg`);
        const svgRef = sanitizeSvgRef(ra.svgRef);

        const actor: VfxActor = { shape };
        if (Array.isArray(ra.size) && ra.size.length > 0) {
          const s0 = Number(clampNum(ra.size[0], 0.02, 4.5, 0.5).toFixed(3));
          const s1 =
            ra.size[1] !== undefined
              ? Number(clampNum(ra.size[1], 0.02, 4.5, s0).toFixed(3))
              : undefined;
          const s2 =
            ra.size[2] !== undefined
              ? Number(clampNum(ra.size[2], 0.02, 4.5, s0).toFixed(3))
              : undefined;
          actor.size = s2 !== undefined ? [s0, s1, s2] : s1 !== undefined ? [s0, s1] : [s0];
        }
        if (shape === 'polyline' && Array.isArray(ra.points)) {
          const pts: VfxVec3[] = [];
          for (const pt of ra.points.slice(0, 10)) {
            if (Array.isArray(pt)) pts.push(sanitizeVec3(pt, -3.5, 6, [0, 0, 0]));
          }
          if (pts.length >= 2) actor.points = pts;
        }
        if (ra.color !== undefined) actor.color = sanitizeHex(ra.color, swatch);
        if (ra.emissive !== undefined) actor.emissive = sanitizeHex(ra.emissive, swatchSecondary);
        if (ra.emissiveIntensity !== undefined) {
          actor.emissiveIntensity = Number(clampNum(ra.emissiveIntensity, 0, 2, 0.4).toFixed(2));
        }
        if (ra.metalness !== undefined) {
          actor.metalness = Number(clampNum(ra.metalness, 0, 1, 0.1).toFixed(2));
        }
        if (ra.roughness !== undefined) {
          actor.roughness = Number(clampNum(ra.roughness, 0, 1, 0.35).toFixed(2));
        }
        if (ra.blending === 'additive' || ra.blending === 'normal') {
          actor.blending = ra.blending;
        }
        if (svg) actor.svg = svg;
        if (svgRef) actor.svgRef = svgRef;
        if (ra.pos !== undefined) actor.pos = sanitizeVec3(ra.pos, -4, 6, [0, 0, 0]);
        if (ra.rot !== undefined) actor.rot = sanitizeVec3(ra.rot, -25, 25, [0, 0, 0]);
        if (ra.scale !== undefined) actor.scale = sanitizeScale(ra.scale, 1);
        if (ra.opacity !== undefined) {
          actor.opacity = Number(clampNum(ra.opacity, 0, 1, 1).toFixed(3));
        }
        if (typeof ra.ease === 'string' && VALID_EASE_SET.has(ra.ease)) {
          actor.ease = ra.ease as VfxEase;
        }
        const kfs = parseKeyframes(ra.keyframes);
        if (kfs) actor.keyframes = kfs;
        if (shape === 'group' && Array.isArray(ra.children) && depth < 2) {
          const kids = parseActors(ra.children, depth + 1, `${fieldPath}.children`);
          if (kids.length > 0) actor.children = kids;
        }
        out.push(actor);
      }
      return out;
    };

    const actors = parseActors(rv.actors, 0, 'vfx.actors');

    // Emitters (max 3 emitters, max 24 total particles)
    const emitters: VfxEmitter[] = [];
    let particleBudget = 24;
    if (Array.isArray(rv.emitters)) {
      for (let i = 0; i < Math.min(3, rv.emitters.length) && particleBudget > 0; i++) {
        const item = rv.emitters[i];
        if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
        const re = item as Record<string, unknown>;
        const shapeRaw = typeof re.shape === 'string' && VALID_EMITTER_SHAPE_SET.has(re.shape)
          ? (re.shape as VfxEmitterShape)
          : 'octa';
        const patternRaw =
          typeof re.pattern === 'string' && VALID_EMITTER_PATTERN_SET.has(re.pattern)
            ? (re.pattern as VfxEmitterPattern)
            : 'radial';
        const svg = validateAsset(re.svg, `vfx.emitters[${i}].svg`);
        const svgRef = sanitizeSvgRef(re.svgRef);
        const count = Math.min(particleBudget, Math.round(clampNum(re.count, 1, 24, 10)));
        if (count <= 0) continue;
        particleBudget -= count;

        const startAt = Number(clampNum(re.startAt, 0, 0.7, 0).toFixed(3));
        const endAt = Number(clampNum(re.endAt, Math.min(0.95, startAt + 0.25), 1, 1).toFixed(3));

        emitters.push({
          shape: shapeRaw === 'sprite' && !svg && !svgRef ? 'octa' : shapeRaw,
          count,
          color: sanitizeHex(re.color, swatchSecondary),
          secondaryColor: sanitizeHex(re.secondaryColor, swatch),
          size: Number(clampNum(re.size, 0.04, 0.5, 0.12).toFixed(3)),
          ...(svg ? { svg } : {}),
          ...(svgRef ? { svgRef } : {}),
          blending: re.blending === 'normal' ? 'normal' : 'additive',
          origin: sanitizeVec3(re.origin, -1.5, 4.5, [0, 0.15, 0]),
          spread: Number(clampNum(re.spread, 0, 1.2, 0.12).toFixed(3)),
          pattern: patternRaw,
          speed: Number(clampNum(re.speed, 0.2, 3.0, 1.0).toFixed(2)),
          gravity: Number(clampNum(re.gravity, -1, 4, 1.4).toFixed(2)),
          spin: Number(clampNum(re.spin, -12, 12, 4).toFixed(2)),
          startAt,
          endAt,
        });
      }
    }

    // Tile entry animation
    let tileAnim: VfxTileAnim | undefined;
    if (rv.tileAnim && typeof rv.tileAnim === 'object' && !Array.isArray(rv.tileAnim)) {
      const rt = rv.tileAnim as Record<string, unknown>;
      const appearAt = Number(clampNum(rt.appearAt, 0, 0.6, 0).toFixed(3));
      const settleAt = Number(
        clampNum(rt.settleAt, Math.min(0.95, appearAt + 0.2), 0.98, Math.max(0.5, appearAt + 0.35)).toFixed(3)
      );
      tileAnim = {
        appearAt,
        settleAt,
        startOffset: sanitizeVec3(rt.startOffset, -2, 3.5, [0, 1.4, 0.15]),
        arcHeight: Number(clampNum(rt.arcHeight, 0, 1.5, 0).toFixed(3)),
        startScale: Number(clampNum(rt.startScale, 0.1, 1.8, 1.05).toFixed(3)),
        spinTurns: sanitizeVec3(rt.spinTurns, -2, 2, [0, 0, 0]),
        ease:
          typeof rt.ease === 'string' && VALID_EASE_SET.has(rt.ease)
            ? (rt.ease as VfxEase)
            : 'easeOut',
      };
    }

    if (actors.length > 0 || emitters.length > 0 || tileAnim) {
      vfx = {
        durationMs: Math.round(clampNum(rv.durationMs, 350, 900, 600)),
        actors,
        emitters,
        ...(tileAnim ? { tileAnim } : {}),
      };
    }
  }

  // Optional AI-Authored Web Audio Synth SFX (max 8 events: osc with pitch glide + filtered noise)
  let sfx: ThemeSfxConfig | undefined;
  if (root.sfx && typeof root.sfx === 'object') {
    const rawList = Array.isArray(root.sfx)
      ? root.sfx
      : Array.isArray((root.sfx as Record<string, unknown>).events)
        ? ((root.sfx as Record<string, unknown>).events as unknown[])
        : Array.isArray((root.sfx as Record<string, unknown>).notes)
          ? ((root.sfx as Record<string, unknown>).notes as unknown[])
          : [];
    const events: ThemeSfxEvent[] = [];
    for (const item of rawList.slice(0, 8)) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      const re = item as Record<string, unknown>;
      if (re.type === 'noise') {
        const filter: ThemeSfxNoiseFilter =
          typeof re.filter === 'string' && VALID_NOISE_FILTER_SET.has(re.filter)
            ? (re.filter as ThemeSfxNoiseFilter)
            : 'bandpass';
        events.push({
          type: 'noise',
          filter,
          freq: Math.round(clampNum(re.freq, 150, 8000, 1800)),
          q: Number(clampNum(re.q, 0.4, 8, 1.5).toFixed(2)),
          delay: Number(clampNum(re.delay, 0, 0.5, 0).toFixed(3)),
          duration: Number(clampNum(re.duration, 0.02, 0.4, 0.09).toFixed(3)),
          gain: Number(clampNum(re.gain, 0.03, 0.4, 0.18).toFixed(3)),
        });
      } else {
        const rawWave = typeof re.wave === 'string' ? re.wave : 'sine';
        const wave: ThemeSfxOscWave = VALID_OSC_WAVE_SET.has(rawWave)
          ? (rawWave as ThemeSfxOscWave)
          : rawWave === 'chiptune'
            ? 'square'
            : rawWave === 'bell'
              ? 'triangle'
              : 'sine';
        const freqFrom = Math.round(clampNum(re.freqFrom ?? re.freq, 80, 4800, 880));
        const freqTo =
          re.freqTo !== undefined
            ? Math.round(clampNum(re.freqTo, 80, 4800, freqFrom))
            : undefined;
        events.push({
          type: 'osc',
          wave,
          freqFrom,
          ...(freqTo !== undefined && freqTo !== freqFrom ? { freqTo } : {}),
          delay: Number(clampNum(re.delay, 0, 0.5, 0.02).toFixed(3)),
          duration: Number(clampNum(re.duration, 0.02, 0.45, 0.14).toFixed(3)),
          gain: Number(clampNum(re.gain, 0.03, 0.35, 0.15).toFixed(3)),
        });
      }
    }
    if (events.length > 0) {
      sfx = { events };
    }
  }

  // Friendly warnings for partial themes (auto-fallback still works!)
  if (motifCount === 0 && overrideCount === 0) {
    warnings.push('未提供自定义 SVG 图案或单牌贴图，将仅应用配色、底纹与牌背样式（其余牌面自动以经典排版+主题色渲染）。');
  } else {
    if (!motifs.tongDot && !motifs.tongDots && overrideCount < 9) {
      warnings.push('未提供筒子图案（motifs.tongDot），筒子牌将自动使用主题配色的传统花瓣筒兜底。');
    }
    if (!motifs.tiaoStick && !motifs.tiaoSticks && overrideCount < 9) {
      warnings.push('未提供条子图案（motifs.tiaoStick），条子牌将自动使用主题配色的雕刻竹条兜底。');
    }
    if (!back.artwork) {
      warnings.push('未提供牌背插画（back.artwork），将自动使用渐变色与边框绘制牌背。');
    }
  }

  if (errors.length > 0) {
    return {
      ok: false,
      errors,
      warnings,
      stats: { motifCount, overrideCount, hasBackArtwork: Boolean(back.artwork) },
    };
  }

  return {
    ok: true,
    manifest: {
      schemaVersion: 1,
      meta: {
        name,
        shortName,
        description,
        author,
        swatch,
        swatchSecondary,
        bodyColor,
        backColor,
        supportsCustomBackColor,
        vfxPreset,
        sfxPreset,
      },
      surface,
      palette,
      back,
      motifs,
      overrides,
      ...(vfx ? { vfx } : {}),
      ...(sfx ? { sfx } : {}),
    },
    errors: [],
    warnings,
    stats: {
      motifCount,
      overrideCount,
      hasBackArtwork: Boolean(back.artwork),
    },
  };
}

// ===================== AI Theme Creator Prompt Generator =====================

export function generateThemeCreatorPrompt(userIdea?: string, authorName?: string): string {
  const ideaText = (userIdea ?? '').trim() || '【在这里填入你的创作主题，例如：水墨大熊猫 / 赛博朋克霓虹 / 敦煌飞天 / 哈利波特魔法学院 / 宫崎骏龙猫】';
  const authorText = (authorName ?? '').trim() || '你的昵称';

  return `你是一位精通平面设计与矢量插画（SVG）的资深麻将美术总监。请为一款 3D WebGL《中国国标麻将》网页游戏，设计一套完整的**标准化视觉风格主题包（Theme Pack Spec v1）**。

## 一、我的创作主题
- **主题创意**：${ideaText}
- **署名作者**：${authorText}

## 二、核心设计原则（务必遵守！）
1. **一眼辨识、打牌不误认**：这是实战麻将牌！请确保牌面底色柔和干净、主图案轮廓清晰、对比度高，万/筒/条/风/箭/花彼此区分明显。
2. **模块化矢量设计（只需画 8~12 个精致 SVG，引擎会自动精准排版全部 42 张牌）**：
   - 你**不需要**手画 42 张牌！游戏引擎会用你提供的核心 SVG 元件，按正宗麻将几何阵列自动排布出 1~9 筒、2~9 条、1~9 万、东南西北、中发白和 8 张花牌，并自动生成 3D 立体雕刻法线贴图与左上角清晰角标。
3. **纯自包含、安全且精致的 SVG 规范**：
   - 每个 SVG 必须是完整独立的 \`<svg xmlns="http://www.w3.org/2000/svg" viewBox="...">...</svg>\` 字符串（**不要换行转义出错**，使用单行紧凑合法 JSON 字符串）。
   - 善用 \`<defs><linearGradient>\` / \`<radialGradient>\`、圆润描边、高光细节，让 3D 牌面看起来像精致的实体涂装麻将，而不是简陋单色剪影！
   - 绝对禁止 \`<script>\`、\`on*\` 事件、\`<foreignObject>\`、\`http://\` 外部链接。
   - **重要**：由于多个 SVG 可能同时渲染，请给每个 SVG 内的渐变 \`id\` 加上不同前缀（如 \`id="b1"\`、\`id="d1"\`），不要冲突。
4. **原创 3D 出牌特效（\`vfx\`）与合成音效（\`sfx\`）设计指南（非常重要！）**：
   - 不要敷衍套模板！请结合主题灵魂，亲自“导演”一套 0.5~0.75 秒的专属 3D 出牌演出 + Web Audio 合成音效。
   - **3D 坐标系**：落牌中心为 \`[0, 0, 0]\`，\`+y\` 垂直桌面向上，单张麻将牌躺平约宽 \`0.8\`、长 \`1.05\`。
   - **\`vfx.actors\`（自由拼装 1~8 个 3D 物体，支持 \`group\` 父子嵌套与关键帧 \`keyframes\`）**：
     - 可用几何体：\`box\`(\`size:[w,h,d]\`)、\`cylinder\`(\`size:[rTop,rBot,h]\`)、\`sphere\`(\`size:[r]\`)、\`cone\`(\`size:[r,h]\`)、\`torus\`(\`size:[r,tube]\`)、\`ring\`(\`size:[rIn,rOut]\`)、\`disc\`(\`size:[r]\`)、\`plane\`(\`size:[w,h]\`)、\`star\`(\`size:[r]\`)、\`polyline\`(\`size:[粗细]\` + \`points:[[x,y,z],...]\` 画闪电/剑气)、\`group\`(\`children:[...]\` 自由拼装复杂道具，如“管道身+凸缘+黑洞口”、“门框+绕轴推开的门扇”、“剑柄+剑身”)。
     - 贴图支持：\`plane\` / \`disc\` / \`box\` 可直接填 \`svg\`（自绘小 SVG）或填 \`svgRef\` **复用牌面已画好的元件**（如 \`"motifs.tongOne"\`、\`"motifs.tiaoOne"\`、\`"back.artwork"\`），既省字数又统一画风！
     - 关键帧 \`keyframes\`：按归一化时间 \`t\`（\`0\`~ \`1\`）写 \`pos / rot(弧度) / scale / opacity\`，配合 \`ease\`（\`linear | easeOut | easeIn | easeInOut | bounce | pulse\`）。
   - **\`vfx.emitters\`（1~3 组粒子发射器，总数 ≤ 24 颗）**：
     - 形状 \`shape\`：\`sphere | box | disc(旋转硬币/圆片) | star | octa(火花) | plane | sprite\`（配 \`svg\` 或 \`svgRef\` 变成任意 SVG 贴片粒子，如金币/竹叶/樱花/手里剑/闪电）。
     - 运动 \`pattern\`：\`fountain\`(喷泉抛物线) | \`radial\`(四周爆散) | \`vortex\`(螺旋上升) | \`fall\`(空中飘落) | \`rise\`(缓缓升起) | \`burst\`(急速冲击)。
   - **\`vfx.tileAnim\`（牌体自身入场轨迹）**：可指定 \`appearAt\`（出现时机，例如等流星砸地后再现身）、\`settleAt\`、\`startOffset\`、\`arcHeight\`、\`startScale\`、\`spinTurns\`。
   - **\`sfx.events\`（最多 8 个 Web Audio 合成声音事件，与清脆落牌声叠播）**：
     - 振荡器 \`{ "type": "osc", "wave": "sine|triangle|square|sawtooth", "freqFrom": 988, "freqTo": 1319, "delay": 0.02, "duration": 0.16, "gain": 0.16 }\`（善用 \`freqFrom → freqTo\` 滑音做激光/钻管/蹦跳/剑鸣，或方波双音做 8-bit 金币声！）。
     - 噪声 \`{ "type": "noise", "filter": "bandpass|highpass|lowpass", "freq": 2400, "q": 2.0, "delay": 0, "duration": 0.09, "gain": 0.2 }\`（做电流滋啦/水墨刷声/破土沙沙/风声）。
5. **牌面 SVG 推荐画布比例（viewBox）**：
   - \`back.artwork\`（牌背全图）：\`viewBox="0 0 512 680"\`（居中构图，四周留 36px 边框余量）
   - \`motifs.tongDot\` / \`motifs.tongDots\`（筒子圆点）：\`viewBox="0 0 120 120"\`（主体为直径约 108 的正圆或徽章）
   - \`motifs.tongOne\`（一筒大花纹）：\`viewBox="0 0 260 260"\`（华丽圆形主角徽章）
   - \`motifs.tiaoStick\` / \`motifs.tiaoSticks\`（2~9 条的竖直条杆）：\`viewBox="0 0 60 200"\`（竖直修长造型，轮廓醒目）
   - \`motifs.tiaoOne\`（幺鸡专属吉祥物大图）：\`viewBox="0 0 320 380"\`（主题最具代表性的角色/图腾！）
   - \`motifs.redDragon\`（红中）、\`motifs.greenDragon\`（发财）、\`motifs.whiteDragon\`（白板框画）：\`viewBox="0 0 340 460"\`
   - \`motifs.wanAccent\`（万字背景小徽章，半透明点缀不遮字）：\`viewBox="0 0 240 240"\`
   - \`motifs.flowerAccent\`（花牌花环装饰，中间留空放春夏秋冬梅兰竹菊）：\`viewBox="0 0 360 360"\`
   - （可选）\`overrides\`：若想对某几张特定牌完全自定义全牌面（\`viewBox="0 0 512 680"\`），可写入 \`overrides\`，键名支持 \`"1m"~"9m"\`、\`"1p"~"9p"\`、\`"1s"~"9s"\`、\`"east"\`、\`"south"\`、\`"west"\`、\`"north"\`、\`"red"\`、\`"green"\`、\`"white"\`、\`"f1"~"f8"\`。

## 三、输出格式（只输出一个完整的 \`\`\`json 代码块！）
请严格遵循以下 JSON 结构（所有颜色均用 6 位十六进制如 \`#1a2b3c\`）：

\`\`\`json
{
  "schemaVersion": 1,
  "meta": {
    "name": "主题全名（2~12字，如：水墨竹韵大熊猫）",
    "shortName": "简称（2~5字，如：水墨熊猫）",
    "description": "一句话介绍这套麻将的视觉与特效特色（15~45字）",
    "author": "${authorText}",
    "swatch": "#主色hex",
    "swatchSecondary": "#辅色hex",
    "bodyColor": "#浅色柔和的牌身正面底色hex（确保深色图案清晰）",
    "backColor": "#牌背底色hex",
    "supportsCustomBackColor": false,
    "vfxPreset": "classic",
    "sfxPreset": "classic"
  },
  "vfx": {
    "durationMs": 620,
    "actors": [
      {
        "shape": "ring",
        "size": [0.35, 0.56],
        "color": "#主色hex",
        "blending": "additive",
        "pos": [0, 0.025, 0],
        "rot": [-1.571, 0, 0],
        "keyframes": [
          { "t": 0, "scale": 0.4, "opacity": 0.9 },
          { "t": 0.75, "scale": 2.1, "opacity": 0 }
        ]
      },
      {
        "shape": "group",
        "ease": "easeOut",
        "keyframes": [
          { "t": 0, "scale": [1, 0.05, 1], "opacity": 1 },
          { "t": 0.25, "scale": [1, 1, 1], "opacity": 1 },
          { "t": 0.7, "scale": [1, 1, 1], "opacity": 1 },
          { "t": 1, "scale": [1, 0.02, 1], "opacity": 0 }
        ],
        "children": [
          { "shape": "cylinder", "size": [0.42, 0.44, 0.9], "color": "#道具主色hex", "pos": [0, 0.45, 0] },
          { "shape": "cylinder", "size": [0.52, 0.52, 0.2], "color": "#道具辅色hex", "pos": [0, 0.9, 0] }
        ]
      }
    ],
    "emitters": [
      {
        "shape": "sprite",
        "svgRef": "motifs.tongOne",
        "count": 10,
        "size": 0.22,
        "color": "#粒子色hex",
        "origin": [0, 0.4, 0],
        "pattern": "fountain",
        "speed": 1.15,
        "gravity": 2.1,
        "spin": 6,
        "startAt": 0.08,
        "endAt": 0.95
      }
    ],
    "tileAnim": {
      "appearAt": 0.06,
      "settleAt": 0.62,
      "startOffset": [0, -0.15, 0],
      "arcHeight": 0.85,
      "startScale": 0.48,
      "spinTurns": [0, 0, 0],
      "ease": "easeOut"
    }
  },
  "sfx": {
    "events": [
      { "type": "osc", "wave": "triangle", "freqFrom": 740, "freqTo": 1180, "delay": 0.01, "duration": 0.1, "gain": 0.15 },
      { "type": "noise", "filter": "bandpass", "freq": 2200, "q": 1.8, "delay": 0.0, "duration": 0.07, "gain": 0.16 }
    ]
  },
  "surface": {
    "faceGradient": ["#高光底色hex", "#中部底色hex", "#边缘暖/冷阴影底色hex"],
    "borderColor": "rgba(100, 100, 100, 0.35)",
    "cornerRankColor": "#左上角数字角标颜色hex",
    "showCornerRank": true,
    "bumpStrength": 1.0
  },
  "palette": {
    "wanNum": "#万字上方中文数字色hex",
    "wanChar": "#万字下方萬字色hex",
    "tongColors": ["#主色hex", "#副色hex", "#强调色hex"],
    "tiaoColors": ["#主色hex", "#副色hex", "#强调色hex"],
    "windColor": "#东南西北字体色hex",
    "redDragonColor": "#红中主题色hex",
    "greenDragonColor": "#发财主题色hex",
    "whiteDragonColor": "#白板边框色hex",
    "flowerAccent": "#花牌印章主色hex"
  },
  "back": {
    "gradient": ["#牌背渐变顶色hex", "#牌背渐变底色hex"],
    "borderColor": "rgba(255, 255, 255, 0.72)",
    "artwork": "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 512 680'>...</svg>"
  },
  "motifs": {
    "tongDots": [
      "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 120 120'>...配色1的筒子圆章...</svg>",
      "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 120 120'>...配色2的筒子圆章...</svg>",
      "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 120 120'>...配色3的筒子圆章...</svg>"
    ],
    "tongOne": "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 260 260'>...华丽的一筒主角大徽章...</svg>",
    "tiaoSticks": [
      "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 60 200'>...配色1的竖直条杆...</svg>",
      "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 60 200'>...配色2的竖直条杆...</svg>",
      "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 60 200'>...配色3的竖直条杆...</svg>"
    ],
    "tiaoOne": "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 320 380'>...幺鸡专属精美角色插画...</svg>",
    "redDragon": "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 340 460'>...融合主题元素的红中（务必保留清晰的“中”字感）...</svg>",
    "greenDragon": "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 340 460'>...融合主题元素的发财（务必保留清晰的“發”字感）...</svg>",
    "whiteDragon": "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 340 460'>...融合主题元素的白板框画...</svg>",
    "wanAccent": "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 240 240'>...淡雅不遮字的万字装饰背景...</svg>",
    "flowerAccent": "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 360 360'>...中间留空的花牌主题花环...</svg>"
  },
  "overrides": {}
}
\`\`\`

## 四、最后检查清单
- JSON 语法严格合法（SVG 内属性建议使用**单引号** \`'...' \` 以避免与 JSON 双引号冲突！）。
- 请直接输出完整的 \`\`\`json 代码块，不要省略任何 SVG（不要写 \`<!-- 省略 -->\`），确保我复制后就能直接导入游戏使用！`;
}

export function generateThemeFixPrompt(errors: readonly string[]): string {
  const errList = errors.map((e, i) => `${i + 1}. ${e}`).join('\n');
  return `刚才生成的麻将主题包 JSON 在导入游戏校验时遇到以下问题，请帮我修复并重新输出**完整、可直接导入的单一 \`\`\`json 代码块**（不要省略任何字段或 SVG）：

### 需要修复的问题
${errList}

### 修复注意事项
- 确保 JSON 语法严格合法，没有截断、没有注释、没有尾随逗号。
- 所有 SVG 字符串内部属性请使用单引号（如 \`viewBox='0 0 120 120'\`），且开头必须包含 \`xmlns='http://www.w3.org/2000/svg'\`。
- 禁止使用 \`<script>\`、\`<foreignObject>\`、\`on*\` 事件或 \`http://\` 外部链接。
- 所有颜色请使用 6 位十六进制（如 \`#1a2b3c\`）。`;
}
