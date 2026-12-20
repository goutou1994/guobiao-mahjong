import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import {
  BUILTIN_THEME_CATALOG,
  BUILTIN_THEME_ID_SET,
  isSafeRasterDataUrl,
  isSafeRelativeAssetPath,
  sanitizeThemeSvg,
  validateAndNormalizeThemePack,
  type ThemeCatalogItem,
  type ThemePackBundle,
  type ThemePackManifest,
} from '@mahjong/shared';

export const MAX_JSON_UPLOAD_BYTES = 1536 * 1024; // 1.5MB
export const MAX_ZIP_UPLOAD_BYTES = 8 * 1024 * 1024; // 8MB
export const MAX_ZIP_ENTRIES = 64;
export const MAX_ZIP_ENTRY_UNCOMPRESSED = 2 * 1024 * 1024; // 2MB per file
export const MAX_ZIP_TOTAL_UNCOMPRESSED = 16 * 1024 * 1024; // 16MB total uncompressed
export const MAX_IMAGE_DIMENSION = 1024;
export const MAX_COMMUNITY_THEMES = 100;
export const MAX_TOTAL_STORAGE_BYTES = 250 * 1024 * 1024; // 250MB
const MAX_PREVIEW_DATA_URL_BYTES = 200 * 1024;

interface StoredThemeRecord {
  catalog: ThemeCatalogItem;
  ownerTokenHash: string | null;
  previewFile: string | null;
}

interface PersistedIndex {
  version: 1;
  themes: StoredThemeRecord[];
}

export interface ThemeLibraryOptions {
  themesDir: string;
  maxCommunityThemes?: number;
  maxTotalStorageBytes?: number;
  rateLimitMaxUploads?: number;
  rateLimitWindowMs?: number;
  now?: () => number;
}

export interface UploadResult {
  ok: boolean;
  item?: ThemeCatalogItem;
  warnings?: string[];
  errors?: string[];
  statusCode?: number;
}

function sha256Hex(input: string | Buffer): string {
  return crypto.createHash('sha256').update(input).digest('hex');
}

function hashOwnerToken(token?: string | null): string | null {
  if (!token || typeof token !== 'string') return null;
  const trimmed = token.trim();
  if (!trimmed || trimmed.length > 128) return null;
  return sha256Hex(`mcr-theme-owner:${trimmed}`);
}

function makeThemeSlug(name: string): string {
  const ascii = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 18);
  const rand = crypto.randomBytes(4).toString('hex');
  return ascii ? `u_${ascii}_${rand}` : `u_theme_${rand}`;
}

// ===================== Image Magic Bytes & Dimension Verification =====================

export interface RasterInspectResult {
  ok: boolean;
  mime?: 'image/png' | 'image/jpeg' | 'image/webp';
  width?: number;
  height?: number;
  error?: string;
}

export function inspectRasterImage(buf: Buffer): RasterInspectResult {
  if (buf.length < 16) {
    return { ok: false, error: '图片文件过小或已损坏。' };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A, IHDR width@16, height@20
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    if (buf.length < 24 || buf.toString('ascii', 12, 16) !== 'IHDR') {
      return { ok: false, error: 'PNG 文件头无效。' };
    }
    const width = buf.readUInt32BE(16);
    const height = buf.readUInt32BE(20);
    return validateDimensions('image/png', width, height);
  }

  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    let offset = 2;
    while (offset + 9 < buf.length) {
      if (buf[offset] !== 0xff) {
        offset++;
        continue;
      }
      while (offset < buf.length && buf[offset] === 0xff) offset++;
      if (offset >= buf.length) break;
      const marker = buf[offset++];
      if (marker === 0xd8 || marker === 0xd9 || marker === 0x01) continue;
      if (offset + 2 > buf.length) break;
      const segLen = buf.readUInt16BE(offset);
      if (segLen < 2 || offset + segLen > buf.length) break;
      // SOF0..SOF3, SOF5..SOF7, SOF9..SOF11, SOF13..SOF15
      const isSof =
        (marker >= 0xc0 && marker <= 0xc3) ||
        (marker >= 0xc5 && marker <= 0xc7) ||
        (marker >= 0xc9 && marker <= 0xcb) ||
        (marker >= 0xcd && marker <= 0xcf);
      if (isSof && offset + 7 <= buf.length) {
        const height = buf.readUInt16BE(offset + 3);
        const width = buf.readUInt16BE(offset + 5);
        return validateDimensions('image/jpeg', width, height);
      }
      offset += segLen;
    }
    return { ok: false, error: '无法解析 JPEG 图片尺寸。' };
  }

  // WebP: RIFF .... WEBP
  if (
    buf.toString('ascii', 0, 4) === 'RIFF' &&
    buf.toString('ascii', 8, 12) === 'WEBP' &&
    buf.length >= 30
  ) {
    const chunk = buf.toString('ascii', 12, 16);
    if (chunk === 'VP8X') {
      const width = 1 + (buf[24] | (buf[25] << 8) | (buf[26] << 16));
      const height = 1 + (buf[27] | (buf[28] << 8) | (buf[29] << 16));
      return validateDimensions('image/webp', width, height);
    }
    if (chunk === 'VP8 ' && buf[23] === 0x9d && buf[24] === 0x01 && buf[25] === 0x2a) {
      const width = buf.readUInt16LE(26) & 0x3fff;
      const height = buf.readUInt16LE(28) & 0x3fff;
      return validateDimensions('image/webp', width, height);
    }
    if (chunk === 'VP8L' && buf[20] === 0x2f) {
      const bits = buf.readUInt32LE(21);
      const width = (bits & 0x3fff) + 1;
      const height = ((bits >> 14) & 0x3fff) + 1;
      return validateDimensions('image/webp', width, height);
    }
    return { ok: false, error: '无法解析 WebP 图片尺寸。' };
  }

  return { ok: false, error: '不支持的图片二进制格式（仅支持 PNG / JPEG / WebP）。' };
}

function validateDimensions(
  mime: 'image/png' | 'image/jpeg' | 'image/webp',
  width: number,
  height: number
): RasterInspectResult {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
    return { ok: false, error: '图片宽高无效。' };
  }
  if (width > MAX_IMAGE_DIMENSION || height > MAX_IMAGE_DIMENSION) {
    return {
      ok: false,
      error: `图片分辨率 ${width}×${height} 超过上限（单张最大 ${MAX_IMAGE_DIMENSION}×${MAX_IMAGE_DIMENSION}，以保护全桌显存）。`,
    };
  }
  return { ok: true, mime, width, height };
}

// ===================== Safe Zero-Dependency ZIP Reader =====================

export interface ParsedZipEntry {
  path: string;
  data: Buffer;
}

export function parseSafeZipBuffer(zipBuf: Buffer): {
  ok: boolean;
  entries?: Map<string, Buffer>;
  error?: string;
} {
  if (zipBuf.length > MAX_ZIP_UPLOAD_BYTES) {
    return {
      ok: false,
      error: `ZIP 压缩包体积超过上限（最大 ${Math.round(MAX_ZIP_UPLOAD_BYTES / (1024 * 1024))}MB）。`,
    };
  }
  if (zipBuf.length < 22) {
    return { ok: false, error: '无效的 ZIP 文件（文件过短）。' };
  }

  // Locate End of Central Directory (EOCD) signature 0x06054b50
  const minEocdOffset = Math.max(0, zipBuf.length - 65557);
  let eocdOffset = -1;
  for (let i = zipBuf.length - 22; i >= minEocdOffset; i--) {
    if (
      zipBuf[i] === 0x50 &&
      zipBuf[i + 1] === 0x4b &&
      zipBuf[i + 2] === 0x05 &&
      zipBuf[i + 3] === 0x06
    ) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) {
    return { ok: false, error: '无效的 ZIP 文件（缺少中央目录结尾标识）。' };
  }

  const totalEntries = zipBuf.readUInt16LE(eocdOffset + 10);
  const cdSize = zipBuf.readUInt32LE(eocdOffset + 12);
  const cdOffset = zipBuf.readUInt32LE(eocdOffset + 16);

  if (totalEntries === 0) {
    return { ok: false, error: 'ZIP 压缩包为空。' };
  }
  if (totalEntries > MAX_ZIP_ENTRIES * 2) {
    return { ok: false, error: `ZIP 内文件数量过多（最多允许 ${MAX_ZIP_ENTRIES} 个有效文件）。` };
  }
  if (cdOffset + cdSize > eocdOffset) {
    return { ok: false, error: 'ZIP 中央目录越界或已损坏。' };
  }

  const rawEntries: ParsedZipEntry[] = [];
  let cursor = cdOffset;
  let totalUncompressed = 0;

  for (let idx = 0; idx < totalEntries; idx++) {
    if (cursor + 46 > cdOffset + cdSize) {
      return { ok: false, error: 'ZIP 中央目录记录截断。' };
    }
    if (zipBuf.readUInt32LE(cursor) !== 0x02014b50) {
      return { ok: false, error: 'ZIP 中央目录头签名无效。' };
    }

    const versionMadeBy = zipBuf.readUInt16LE(cursor + 4);
    const flags = zipBuf.readUInt16LE(cursor + 8);
    const method = zipBuf.readUInt16LE(cursor + 10);
    const compressedSize = zipBuf.readUInt32LE(cursor + 20);
    const uncompressedSize = zipBuf.readUInt32LE(cursor + 24);
    const nameLen = zipBuf.readUInt16LE(cursor + 28);
    const extraLen = zipBuf.readUInt16LE(cursor + 30);
    const commentLen = zipBuf.readUInt16LE(cursor + 32);
    const externalAttr = zipBuf.readUInt32LE(cursor + 38);
    const localHeaderOffset = zipBuf.readUInt32LE(cursor + 42);

    const nameStart = cursor + 46;
    const nameEnd = nameStart + nameLen;
    if (nameEnd + extraLen + commentLen > cdOffset + cdSize) {
      return { ok: false, error: 'ZIP 文件名元数据越界。' };
    }
    const rawName = zipBuf.toString('utf8', nameStart, nameEnd);
    cursor = nameEnd + extraLen + commentLen;

    // Skip directories & macOS metadata junk
    if (rawName.endsWith('/')) continue;
    if (rawName.startsWith('__MACOSX/') || rawName.includes('/__MACOSX/') || path.posix.basename(rawName) === '.DS_Store') {
      continue;
    }

    // Reject Zip Slip / suspicious paths
    if (
      rawName.includes('\0') ||
      rawName.includes('\\') ||
      rawName.startsWith('/') ||
      rawName.includes('..') ||
      /^[A-Za-z]:/.test(rawName)
    ) {
      return { ok: false, error: `ZIP 包含不安全路径（疑似路径穿越）："${rawName}"。` };
    }

    // Reject symlinks (Unix file type 0o120000 in upper 16 bits of externalAttr when created on Unix)
    if ((versionMadeBy >> 8) === 3) {
      const unixMode = (externalAttr >>> 16) & 0o170000;
      if (unixMode === 0o120000) {
        return { ok: false, error: `ZIP 禁止包含符号链接："${rawName}"。` };
      }
    }

    // Reject encrypted entries
    if (flags & 0x1) {
      return { ok: false, error: 'ZIP 压缩包不能加密，请使用无密码标准 ZIP。' };
    }

    if (method !== 0 && method !== 8) {
      return { ok: false, error: `ZIP 文件 "${rawName}" 使用了不支持的压缩算法（仅支持 Store/Deflate）。` };
    }

    if (rawEntries.length >= MAX_ZIP_ENTRIES) {
      return { ok: false, error: `ZIP 内文件数量超过上限（最多 ${MAX_ZIP_ENTRIES} 个文件）。` };
    }

    if (uncompressedSize > MAX_ZIP_ENTRY_UNCOMPRESSED) {
      return {
        ok: false,
        error: `文件 "${rawName}" 解压后超过单文件上限（最大 ${Math.round(MAX_ZIP_ENTRY_UNCOMPRESSED / (1024 * 1024))}MB）。`,
      };
    }

    if (localHeaderOffset + 30 > zipBuf.length) {
      return { ok: false, error: `ZIP 本地文件头越界："${rawName}"。` };
    }
    if (zipBuf.readUInt32LE(localHeaderOffset) !== 0x04034b50) {
      return { ok: false, error: `ZIP 本地文件头签名无效："${rawName}"。` };
    }
    const localNameLen = zipBuf.readUInt16LE(localHeaderOffset + 26);
    const localExtraLen = zipBuf.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > zipBuf.length) {
      return { ok: false, error: `ZIP 文件数据截断："${rawName}"。` };
    }

    const compressedSlice = zipBuf.subarray(dataStart, dataEnd);
    let data: Buffer;
    if (method === 0) {
      if (compressedSlice.length > MAX_ZIP_ENTRY_UNCOMPRESSED) {
        return { ok: false, error: `文件 "${rawName}" 体积超过上限。` };
      }
      data = Buffer.from(compressedSlice);
    } else {
      try {
        data = zlib.inflateRawSync(compressedSlice, {
          maxOutputLength: MAX_ZIP_ENTRY_UNCOMPRESSED,
        });
      } catch {
        return { ok: false, error: `解压 "${rawName}" 失败（文件损坏或疑似压缩炸弹超限）。` };
      }
    }

    totalUncompressed += data.length;
    if (totalUncompressed > MAX_ZIP_TOTAL_UNCOMPRESSED) {
      return {
        ok: false,
        error: `ZIP 解压后总大小超过上限（最大 ${Math.round(MAX_ZIP_TOTAL_UNCOMPRESSED / (1024 * 1024))}MB）。`,
      };
    }

    rawEntries.push({ path: rawName.replace(/^\.\//, ''), data });
  }

  if (rawEntries.length === 0) {
    return { ok: false, error: 'ZIP 中未找到有效文件。' };
  }

  // Strip a single common top-level wrapper folder if manifest.json lives inside it
  const hasRootManifest = rawEntries.some((e) => e.path.toLowerCase() === 'manifest.json' || e.path.toLowerCase() === 'theme.json');
  let prefixToStrip = '';
  if (!hasRootManifest) {
    const firstParts = new Set(rawEntries.map((e) => e.path.split('/')[0]));
    if (firstParts.size === 1) {
      const onlyRoot = [...firstParts][0];
      if (rawEntries.every((e) => e.path.startsWith(`${onlyRoot}/`))) {
        prefixToStrip = `${onlyRoot}/`;
      }
    }
  }

  const result = new Map<string, Buffer>();
  for (const entry of rawEntries) {
    const normPath = prefixToStrip ? entry.path.slice(prefixToStrip.length) : entry.path;
    if (!normPath || normPath.includes('..') || normPath.startsWith('/')) {
      return { ok: false, error: `ZIP 内部路径不合法："${entry.path}"。` };
    }
    result.set(normPath, entry.data);
  }

  return { ok: true, entries: result };
}

// ===================== Persistent Theme Library =====================

function getDirectorySizeBytes(dir: string): number {
  if (!fs.existsSync(dir)) return 0;
  let total = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) total += getDirectorySizeBytes(full);
    else if (entry.isFile()) total += fs.statSync(full).size;
  }
  return total;
}

export class ThemeLibrary {
  public readonly themesDir: string;
  private readonly indexFile: string;
  private readonly maxCommunityThemes: number;
  private readonly maxTotalStorageBytes: number;
  private readonly rateLimitMaxUploads: number;
  private readonly rateLimitWindowMs: number;
  private readonly now: () => number;

  private records = new Map<string, StoredThemeRecord>();
  private uploadTimestampsByIp = new Map<string, number[]>();

  constructor(options: ThemeLibraryOptions) {
    this.themesDir = path.resolve(options.themesDir);
    this.indexFile = path.join(this.themesDir, 'index.json');
    this.maxCommunityThemes = options.maxCommunityThemes ?? MAX_COMMUNITY_THEMES;
    this.maxTotalStorageBytes = options.maxTotalStorageBytes ?? MAX_TOTAL_STORAGE_BYTES;
    this.rateLimitMaxUploads = options.rateLimitMaxUploads ?? 10;
    this.rateLimitWindowMs = options.rateLimitWindowMs ?? 10 * 60 * 1000;
    this.now = options.now ?? (() => Date.now());

    fs.mkdirSync(this.themesDir, { recursive: true });
    this.loadIndex();
  }

  private loadIndex(): void {
    this.records.clear();
    if (!fs.existsSync(this.indexFile)) return;
    try {
      const raw = fs.readFileSync(this.indexFile, 'utf8');
      const parsed = JSON.parse(raw) as Partial<PersistedIndex>;
      if (!parsed || !Array.isArray(parsed.themes)) return;
      for (const rec of parsed.themes) {
        if (!rec?.catalog?.id || BUILTIN_THEME_ID_SET.has(rec.catalog.id)) continue;
        const manifestPath = path.join(this.themesDir, rec.catalog.id, 'manifest.json');
        if (!fs.existsSync(manifestPath)) continue;
        this.records.set(rec.catalog.id, rec);
      }
    } catch (err) {
      console.error('[mahjong] 读取主题库索引失败:', err);
    }
  }

  private saveIndex(): void {
    fs.mkdirSync(this.themesDir, { recursive: true });
    const payload: PersistedIndex = {
      version: 1,
      themes: [...this.records.values()],
    };
    const tmp = `${this.indexFile}.${process.pid}.${this.now()}.tmp`;
    fs.writeFileSync(tmp, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
    fs.renameSync(tmp, this.indexFile);
  }

  private checkRateLimit(clientKey: string): boolean {
    const t = this.now();
    const list = (this.uploadTimestampsByIp.get(clientKey) ?? []).filter(
      (ts) => t - ts < this.rateLimitWindowMs
    );
    if (list.length >= this.rateLimitMaxUploads) {
      this.uploadTimestampsByIp.set(clientKey, list);
      return false;
    }
    list.push(t);
    this.uploadTimestampsByIp.set(clientKey, list);
    return true;
  }

  private checkQuota(incomingBytes: number): string | null {
    if (this.records.size >= this.maxCommunityThemes) {
      return `服务器主题库数量已达上限（最多 ${this.maxCommunityThemes} 套），请先删除不用的旧主题。`;
    }
    const used = getDirectorySizeBytes(this.themesDir);
    if (used + incomingBytes > this.maxTotalStorageBytes) {
      return `服务器主题库存储空间已达上限（最大 ${Math.round(this.maxTotalStorageBytes / (1024 * 1024))}MB）。`;
    }
    return null;
  }

  public hasTheme(id: string): boolean {
    return BUILTIN_THEME_ID_SET.has(id) || this.records.has(id);
  }

  public listCatalog(requesterToken?: string | null, isHost = false): ThemeCatalogItem[] {
    const reqHash = hashOwnerToken(requesterToken);
    const community = [...this.records.values()]
      .sort((a, b) => b.catalog.createdAt - a.catalog.createdAt)
      .map((rec) => ({
        ...rec.catalog,
        canDelete: Boolean(
          isHost || (reqHash && rec.ownerTokenHash && reqHash === rec.ownerTokenHash)
        ),
      }));
    return [...BUILTIN_THEME_CATALOG.map((b) => ({ ...b, canDelete: false })), ...community];
  }

  public getBundle(id: string): ThemePackBundle | null {
    const rec = this.records.get(id);
    if (!rec) return null;
    const manifestPath = path.join(this.themesDir, id, 'manifest.json');
    if (!fs.existsSync(manifestPath)) return null;
    try {
      const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as ThemePackManifest;
      return {
        catalog: rec.catalog,
        manifest,
        assetBaseUrl: `/api/themes/${encodeURIComponent(id)}/assets/`,
      };
    } catch {
      return null;
    }
  }

  public resolveAssetPath(id: string, relPath: string): { filePath: string; contentType: string; isSvg: boolean } | null {
    if (!this.records.has(id)) return null;
    if (!isSafeRelativeAssetPath(relPath)) return null;
    const assetsRoot = path.resolve(this.themesDir, id, 'assets');
    const resolved = path.resolve(assetsRoot, relPath);
    if (!resolved.startsWith(assetsRoot + path.sep)) return null;
    if (!fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) return null;

    const ext = path.extname(resolved).toLowerCase();
    const map: Record<string, string> = {
      '.png': 'image/png',
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.webp': 'image/webp',
      '.svg': 'image/svg+xml; charset=utf-8',
    };
    const contentType = map[ext];
    if (!contentType) return null;
    return { filePath: resolved, contentType, isSvg: ext === '.svg' };
  }

  public resolvePreviewPath(id: string): { filePath: string; contentType: string } | null {
    const rec = this.records.get(id);
    if (!rec?.previewFile) return null;
    const filePath = path.resolve(this.themesDir, id, rec.previewFile);
    const themeRoot = path.resolve(this.themesDir, id);
    if (!filePath.startsWith(themeRoot + path.sep) || !fs.existsSync(filePath)) return null;
    const ext = path.extname(filePath).toLowerCase();
    const contentType =
      ext === '.webp' ? 'image/webp' : ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg' : 'image/png';
    return { filePath, contentType };
  }

  private saveOptionalPreview(
    themeDir: string,
    previewDataUrl?: string | null
  ): { fileName: string; bytes: number } | null {
    if (!previewDataUrl || typeof previewDataUrl !== 'string') return null;
    if (previewDataUrl.length > MAX_PREVIEW_DATA_URL_BYTES) return null;
    if (!isSafeRasterDataUrl(previewDataUrl)) return null;
    const m = /^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=\s]+)$/.exec(previewDataUrl.trim());
    if (!m) return null;
    const buf = Buffer.from(m[2], 'base64');
    const inspected = inspectRasterImage(buf);
    if (!inspected.ok) return null;
    const ext = inspected.mime === 'image/webp' ? '.webp' : inspected.mime === 'image/jpeg' ? '.jpg' : '.png';
    const fileName = `preview${ext}`;
    fs.writeFileSync(path.join(themeDir, fileName), buf);
    return { fileName, bytes: buf.length };
  }

  public uploadJsonTheme(params: {
    rawJson: string | unknown;
    previewDataUrl?: string | null;
    uploaderToken?: string | null;
    clientIp?: string;
  }): UploadResult {
    const rateKey = params.clientIp || 'local';
    if (!this.checkRateLimit(rateKey)) {
      return { ok: false, statusCode: 429, errors: ['上传过于频繁，请稍后再试。'] };
    }

    const rawText = typeof params.rawJson === 'string' ? params.rawJson : JSON.stringify(params.rawJson ?? '');
    const rawBytes = Buffer.byteLength(rawText, 'utf8');
    if (rawBytes > MAX_JSON_UPLOAD_BYTES) {
      return {
        ok: false,
        statusCode: 413,
        errors: [`JSON 主题文件超过上限（最大 ${Math.round(MAX_JSON_UPLOAD_BYTES / 1024)}KB）。`],
      };
    }

    const validation = validateAndNormalizeThemePack(params.rawJson);
    if (!validation.ok || !validation.manifest) {
      return { ok: false, statusCode: 400, errors: validation.errors, warnings: validation.warnings };
    }

    const manifestJson = JSON.stringify(validation.manifest);
    const manifestBytes = Buffer.byteLength(manifestJson, 'utf8');
    const quotaErr = this.checkQuota(manifestBytes);
    if (quotaErr) {
      return { ok: false, statusCode: 507, errors: [quotaErr] };
    }

    const id = makeThemeSlug(validation.manifest.meta.shortName || validation.manifest.meta.name);
    const contentHash = sha256Hex(manifestJson).slice(0, 12);
    const tmpDir = path.join(this.themesDir, `.tmp_${id}_${this.now()}`);
    const finalDir = path.join(this.themesDir, id);

    try {
      fs.mkdirSync(tmpDir, { recursive: true });
      fs.writeFileSync(path.join(tmpDir, 'manifest.json'), manifestJson, 'utf8');
      const prev = this.saveOptionalPreview(tmpDir, params.previewDataUrl);
      fs.renameSync(tmpDir, finalDir);

      const totalBytes = manifestBytes + (prev?.bytes ?? 0);
      const catalog: ThemeCatalogItem = {
        id,
        name: validation.manifest.meta.name,
        shortName: validation.manifest.meta.shortName,
        description: validation.manifest.meta.description,
        author: validation.manifest.meta.author,
        source: 'community',
        schemaVersion: 1,
        contentHash,
        swatch: validation.manifest.meta.swatch,
        swatchSecondary: validation.manifest.meta.swatchSecondary,
        bodyColor: validation.manifest.meta.bodyColor,
        backColor: validation.manifest.meta.backColor,
        supportsCustomBackColor: validation.manifest.meta.supportsCustomBackColor,
        vfxPreset: validation.manifest.meta.vfxPreset,
        sfxPreset: validation.manifest.meta.sfxPreset,
        previewUrl: prev ? `/api/themes/${encodeURIComponent(id)}/preview?v=${contentHash}` : null,
        createdAt: this.now(),
        sizeBytes: totalBytes,
        canDelete: true,
      };

      this.records.set(id, {
        catalog,
        ownerTokenHash: hashOwnerToken(params.uploaderToken),
        previewFile: prev?.fileName ?? null,
      });
      this.saveIndex();

      return { ok: true, statusCode: 201, item: catalog, warnings: validation.warnings };
    } catch (err) {
      fs.rmSync(tmpDir, { recursive: true, force: true });
      fs.rmSync(finalDir, { recursive: true, force: true });
      return {
        ok: false,
        statusCode: 500,
        errors: [`保存主题失败：${err instanceof Error ? err.message : String(err)}`],
      };
    }
  }

  public uploadZipTheme(params: {
    zipBuffer: Buffer;
    previewDataUrl?: string | null;
    uploaderToken?: string | null;
    clientIp?: string;
  }): UploadResult {
    const rateKey = params.clientIp || 'local';
    if (!this.checkRateLimit(rateKey)) {
      return { ok: false, statusCode: 429, errors: ['上传过于频繁，请稍后再试。'] };
    }

    const parsedZip = parseSafeZipBuffer(params.zipBuffer);
    if (!parsedZip.ok || !parsedZip.entries) {
      return { ok: false, statusCode: 400, errors: [parsedZip.error ?? 'ZIP 解析失败。'] };
    }

    const entries = parsedZip.entries;
    const manifestEntryKey =
      [...entries.keys()].find((k) => k.toLowerCase() === 'manifest.json') ??
      [...entries.keys()].find((k) => k.toLowerCase() === 'theme.json');

    if (!manifestEntryKey) {
      return {
        ok: false,
        statusCode: 400,
        errors: ['ZIP 压缩包根目录下缺少 manifest.json（或 theme.json）清单文件。'],
      };
    }

    const manifestRaw = entries.get(manifestEntryKey)!.toString('utf8');
    const availableFiles = new Set<string>();
    const validatedAssets = new Map<string, Buffer>();
    const assetErrors: string[] = [];

    for (const [entryPath, data] of entries.entries()) {
      if (entryPath === manifestEntryKey) continue;
      if (!isSafeRelativeAssetPath(entryPath)) {
        assetErrors.push(`ZIP 包含不受支持的文件路径或扩展名："${entryPath}"（仅允许 manifest.json 与 PNG/JPEG/WebP/SVG 资源）。`);
        continue;
      }
      if (entryPath.toLowerCase().endsWith('.svg')) {
        const svgRes = sanitizeThemeSvg(data.toString('utf8'));
        if (!svgRes.ok || !svgRes.svg) {
          assetErrors.push(`SVG 资源 "${entryPath}" 安全校验未通过：${svgRes.error}`);
          continue;
        }
        validatedAssets.set(entryPath, Buffer.from(svgRes.svg, 'utf8'));
        availableFiles.add(entryPath);
      } else {
        const imgRes = inspectRasterImage(data);
        if (!imgRes.ok) {
          assetErrors.push(`图片资源 "${entryPath}" 校验未通过：${imgRes.error}`);
          continue;
        }
        validatedAssets.set(entryPath, data);
        availableFiles.add(entryPath);
      }
    }

    if (assetErrors.length > 0) {
      return { ok: false, statusCode: 400, errors: assetErrors };
    }

    const validation = validateAndNormalizeThemePack(manifestRaw, { availableFiles });
    if (!validation.ok || !validation.manifest) {
      return { ok: false, statusCode: 400, errors: validation.errors, warnings: validation.warnings };
    }

    const manifestJson = JSON.stringify(validation.manifest);
    let totalBytes = Buffer.byteLength(manifestJson, 'utf8');
    for (const b of validatedAssets.values()) totalBytes += b.length;

    const quotaErr = this.checkQuota(totalBytes);
    if (quotaErr) {
      return { ok: false, statusCode: 507, errors: [quotaErr] };
    }

    const id = makeThemeSlug(validation.manifest.meta.shortName || validation.manifest.meta.name);
    const hasher = crypto.createHash('sha256').update(manifestJson);
    for (const [k, b] of [...validatedAssets.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
      hasher.update(k).update(b);
    }
    const contentHash = hasher.digest('hex').slice(0, 12);

    const tmpDir = path.join(this.themesDir, `.tmp_${id}_${this.now()}`);
    const finalDir = path.join(this.themesDir, id);

    try {
      fs.mkdirSync(path.join(tmpDir, 'assets'), { recursive: true });
      fs.writeFileSync(path.join(tmpDir, 'manifest.json'), manifestJson, 'utf8');

      for (const [relPath, data] of validatedAssets.entries()) {
        const dest = path.resolve(tmpDir, 'assets', relPath);
        if (!dest.startsWith(path.resolve(tmpDir, 'assets') + path.sep)) {
          throw new Error(`非法资源目标路径：${relPath}`);
        }
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        fs.writeFileSync(dest, data);
      }

      const prev = this.saveOptionalPreview(tmpDir, params.previewDataUrl);
      fs.renameSync(tmpDir, finalDir);

      const catalog: ThemeCatalogItem = {
        id,
        name: validation.manifest.meta.name,
        shortName: validation.manifest.meta.shortName,
        description: validation.manifest.meta.description,
        author: validation.manifest.meta.author,
        source: 'community',
        schemaVersion: 1,
        contentHash,
        swatch: validation.manifest.meta.swatch,
        swatchSecondary: validation.manifest.meta.swatchSecondary,
        bodyColor: validation.manifest.meta.bodyColor,
        backColor: validation.manifest.meta.backColor,
        supportsCustomBackColor: validation.manifest.meta.supportsCustomBackColor,
        vfxPreset: validation.manifest.meta.vfxPreset,
        sfxPreset: validation.manifest.meta.sfxPreset,
        previewUrl: prev ? `/api/themes/${encodeURIComponent(id)}/preview?v=${contentHash}` : null,
        createdAt: this.now(),
        sizeBytes: totalBytes + (prev?.bytes ?? 0),
        canDelete: true,
      };

      this.records.set(id, {
        catalog,
        ownerTokenHash: hashOwnerToken(params.uploaderToken),
        previewFile: prev?.fileName ?? null,
      });
      this.saveIndex();

      return { ok: true, statusCode: 201, item: catalog, warnings: validation.warnings };
    } catch (err) {
      fs.rmSync(tmpDir, { recursive: true, force: true });
      fs.rmSync(finalDir, { recursive: true, force: true });
      return {
        ok: false,
        statusCode: 500,
        errors: [`保存 ZIP 主题失败：${err instanceof Error ? err.message : String(err)}`],
      };
    }
  }

  public setThemePreview(
    id: string,
    previewDataUrl: string,
    requesterToken?: string | null,
    isHost = false
  ): { ok: boolean; previewUrl?: string; error?: string; statusCode?: number } {
    const rec = this.records.get(id);
    if (!rec) return { ok: false, statusCode: 404, error: '未找到该主题。' };
    const reqHash = hashOwnerToken(requesterToken);
    const isOwner = Boolean(reqHash && rec.ownerTokenHash && reqHash === rec.ownerTokenHash);
    if (!isHost && !isOwner) {
      return { ok: false, statusCode: 403, error: '无权更新该主题缩略图。' };
    }
    const themeDir = path.join(this.themesDir, id);
    const prev = this.saveOptionalPreview(themeDir, previewDataUrl);
    if (!prev) {
      return { ok: false, statusCode: 400, error: '无效的缩略图数据。' };
    }
    rec.previewFile = prev.fileName;
    rec.catalog.previewUrl = `/api/themes/${encodeURIComponent(id)}/preview?v=${rec.catalog.contentHash}`;
    this.saveIndex();
    return { ok: true, statusCode: 200, previewUrl: rec.catalog.previewUrl };
  }

  public deleteTheme(
    id: string,
    requesterToken?: string | null,
    isHost = false
  ): { ok: boolean; error?: string; statusCode?: number } {
    if (BUILTIN_THEME_ID_SET.has(id)) {
      return { ok: false, statusCode: 403, error: '官方内置主题不可删除。' };
    }
    const rec = this.records.get(id);
    if (!rec) {
      return { ok: false, statusCode: 404, error: '未找到该主题。' };
    }

    const reqHash = hashOwnerToken(requesterToken);
    const isOwner = Boolean(reqHash && rec.ownerTokenHash && reqHash === rec.ownerTokenHash);
    if (!isHost && !isOwner) {
      return { ok: false, statusCode: 403, error: '仅主题上传者本人或当前房主可以删除该主题。' };
    }

    this.records.delete(id);
    this.saveIndex();
    try {
      fs.rmSync(path.join(this.themesDir, id), { recursive: true, force: true });
    } catch (err) {
      console.error('[mahjong] 删除主题目录失败:', err);
    }
    return { ok: true, statusCode: 200 };
  }
}
