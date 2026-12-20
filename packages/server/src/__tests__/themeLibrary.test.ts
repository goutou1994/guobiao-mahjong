import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { afterEach, describe, expect, it } from 'vitest';
import { MahjongGameEngine } from '@mahjong/shared';
import { inspectRasterImage, parseSafeZipBuffer, ThemeLibrary } from '../themeLibrary.js';

/** Minimal valid 1x1 PNG buffer (with customizable width/height in IHDR for dimension testing) */
function makePng(width = 64, height = 64): Buffer {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const ihdrChunk = Buffer.concat([
    Buffer.from([0, 0, 0, 13]),
    Buffer.from('IHDR', 'ascii'),
    ihdr,
    Buffer.alloc(4),
  ]);
  const iendChunk = Buffer.concat([
    Buffer.from([0, 0, 0, 0]),
    Buffer.from('IEND', 'ascii'),
    Buffer.alloc(4),
  ]);
  return Buffer.concat([sig, ihdrChunk, iendChunk]);
}

/** Builds a standard Store/Deflate ZIP buffer for testing */
function buildTestZip(
  files: Array<{ name: string; data: Buffer; compress?: boolean; declaredUncompressed?: number }>
): Buffer {
  const localParts: Buffer[] = [];
  const cdParts: Buffer[] = [];
  let offset = 0;

  for (const f of files) {
    const nameBuf = Buffer.from(f.name, 'utf8');
    const method = f.compress ? 8 : 0;
    const payload = f.compress ? zlib.deflateRawSync(f.data) : f.data;
    const uncompressedSize = f.declaredUncompressed ?? f.data.length;

    const lfh = Buffer.alloc(30);
    lfh.writeUInt32LE(0x04034b50, 0);
    lfh.writeUInt16LE(20, 4);
    lfh.writeUInt16LE(0, 6);
    lfh.writeUInt16LE(method, 8);
    lfh.writeUInt32LE(payload.length, 18);
    lfh.writeUInt32LE(uncompressedSize, 22);
    lfh.writeUInt16LE(nameBuf.length, 26);
    lfh.writeUInt16LE(0, 28);

    localParts.push(lfh, nameBuf, payload);

    const cdh = Buffer.alloc(46);
    cdh.writeUInt32LE(0x02014b50, 0);
    cdh.writeUInt16LE(20, 4);
    cdh.writeUInt16LE(20, 6);
    cdh.writeUInt16LE(0, 8);
    cdh.writeUInt16LE(method, 10);
    cdh.writeUInt32LE(payload.length, 20);
    cdh.writeUInt32LE(uncompressedSize, 24);
    cdh.writeUInt16LE(nameBuf.length, 28);
    cdh.writeUInt32LE(offset, 42);

    cdParts.push(cdh, nameBuf);
    offset += lfh.length + nameBuf.length + payload.length;
  }

  const cdBuf = Buffer.concat(cdParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(cdBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);

  return Buffer.concat([...localParts, cdBuf, eocd]);
}

const tempDirs: string[] = [];
function createTempThemesDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mcr-themes-test-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('ThemeLibrary server storage, ZIP security & permissions', () => {
  it('validates raster image magic bytes and rejects oversized dimensions (>1024)', () => {
    expect(inspectRasterImage(makePng(512, 680)).ok).toBe(true);
    expect(inspectRasterImage(makePng(2048, 2048)).ok).toBe(false);
    expect(inspectRasterImage(Buffer.from('not a png at all 1234567890')).ok).toBe(false);
  });

  it('uploads JSON theme, persists across restarts, and enforces owner/host delete permissions', () => {
    const dir = createTempThemesDir();
    const lib = new ThemeLibrary({ themesDir: dir });

    const upload = lib.uploadJsonTheme({
      rawJson: {
        schemaVersion: 1,
        meta: {
          name: '赛博霓虹',
          shortName: '赛博',
          description: '霓虹紫蓝麻将',
          author: '小张',
          swatch: '#a855f7',
          swatchSecondary: '#06b6d4',
          vfxPreset: 'lightning',
          sfxPreset: 'spark',
        },
        motifs: {
          tongDot: `<svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="50" fill="#a855f7"/></svg>`,
        },
      },
      uploaderToken: 'token-alice',
      clientIp: '127.0.0.1',
    });

    expect(upload.ok).toBe(true);
    expect(upload.item?.id).toMatch(/^u_/);
    const id = upload.item!.id;

    // Reload from disk in a fresh ThemeLibrary instance
    const reloaded = new ThemeLibrary({ themesDir: dir });
    expect(reloaded.hasTheme(id)).toBe(true);
    const bundle = reloaded.getBundle(id);
    expect(bundle?.manifest.meta.name).toBe('赛博霓虹');

    // Catalog permissions: stranger cannot delete, uploader & host can
    const strangerCat = reloaded.listCatalog('token-stranger', false).find((t) => t.id === id);
    const ownerCat = reloaded.listCatalog('token-alice', false).find((t) => t.id === id);
    const hostCat = reloaded.listCatalog('token-host', true).find((t) => t.id === id);
    expect(strangerCat?.canDelete).toBe(false);
    expect(ownerCat?.canDelete).toBe(true);
    expect(hostCat?.canDelete).toBe(true);

    // Built-in theme cannot be deleted even by host
    expect(reloaded.deleteTheme('pikachu', 'token-host', true).ok).toBe(false);
    // Stranger cannot delete community theme
    expect(reloaded.deleteTheme(id, 'token-stranger', false).ok).toBe(false);
    // Uploader can delete
    expect(reloaded.deleteTheme(id, 'token-alice', false).ok).toBe(true);
    expect(reloaded.hasTheme(id)).toBe(false);
  });

  it('accepts valid ZIP theme pack (including wrapped folder + DEFLATE PNG/SVG) and serves safe assets', () => {
    const dir = createTempThemesDir();
    const lib = new ThemeLibrary({ themesDir: dir });

    const manifest = JSON.stringify({
      schemaVersion: 1,
      meta: { name: '像素冒险', shortName: '像素', swatch: '#22c55e' },
      motifs: {
        tongDot: 'assets/dot.svg',
        tiaoOne: 'tiles/bird.png',
      },
    });
    const zip = buildTestZip([
      { name: 'pixel-pack/manifest.json', data: Buffer.from(manifest, 'utf8'), compress: true },
      {
        name: 'pixel-pack/assets/dot.svg',
        data: Buffer.from('<svg viewBox="0 0 120 120"><rect x="20" y="20" width="80" height="80" fill="#22c55e"/></svg>', 'utf8'),
        compress: true,
      },
      { name: 'pixel-pack/tiles/bird.png', data: makePng(320, 380), compress: true },
    ]);

    const res = lib.uploadZipTheme({ zipBuffer: zip, uploaderToken: 'token-bob', clientIp: '127.0.0.1' });
    expect(res.ok).toBe(true);
    const id = res.item!.id;

    const svgAsset = lib.resolveAssetPath(id, 'assets/dot.svg');
    expect(svgAsset?.isSvg).toBe(true);
    const pngAsset = lib.resolveAssetPath(id, 'tiles/bird.png');
    expect(pngAsset?.contentType).toBe('image/png');
    // Traversal attempt blocked
    expect(lib.resolveAssetPath(id, '../manifest.json')).toBeNull();
  });

  it('blocks Zip Slip path traversal, Zip Bomb inflation, and XSS SVG inside ZIP', () => {
    const dir = createTempThemesDir();
    const lib = new ThemeLibrary({ themesDir: dir });

    // 1. Zip Slip
    const slipZip = buildTestZip([
      { name: '../evil.png', data: makePng(32, 32) },
    ]);
    expect(parseSafeZipBuffer(slipZip).ok).toBe(false);

    // 2. Zip Bomb (3MB of zeros compressed with deflate > 2MB entry limit, lying about uncompressedSize=100)
    const bombPayload = Buffer.alloc(3 * 1024 * 1024, 0);
    const bombZip = buildTestZip([
      { name: 'manifest.json', data: bombPayload, compress: true, declaredUncompressed: 100 },
    ]);
    expect(parseSafeZipBuffer(bombZip).ok).toBe(false);

    // 3. XSS SVG inside ZIP
    const xssZip = buildTestZip([
      {
        name: 'manifest.json',
        data: Buffer.from(
          JSON.stringify({
            schemaVersion: 1,
            meta: { name: '恶意主题' },
            motifs: { tongDot: 'dot.svg' },
          })
        ),
      },
      {
        name: 'dot.svg',
        data: Buffer.from('<svg><script>alert(1)</script></svg>'),
      },
    ]);
    const xssRes = lib.uploadZipTheme({ zipBuffer: xssZip, clientIp: '127.0.0.1' });
    expect(xssRes.ok).toBe(false);
    expect(xssRes.errors?.some((e) => e.includes('安全校验'))).toBe(true);
  });

  it('integrates with MahjongGameEngine validator and resets deleted themes cleanly', () => {
    const dir = createTempThemesDir();
    const lib = new ThemeLibrary({ themesDir: dir });
    const engine = new MahjongGameEngine();
    engine.tileThemeValidator = (id) => lib.hasTheme(id);

    const up = lib.uploadJsonTheme({
      rawJson: { schemaVersion: 1, meta: { name: '敦煌金箔' } },
      uploaderToken: 'tok1',
    });
    expect(up.ok).toBe(true);
    const customId = up.item!.id;

    // Unknown theme falls back to classic
    engine.joinHuman('tok1', '玩家1', null, 'u_nonexistent_1234', '#16805f');
    expect(engine.players[0]?.tileTheme).toBe('classic');

    // Valid community theme is accepted
    expect(engine.updateTileStyle('tok1', customId).ok).toBe(true);
    expect(engine.players[0]?.tileTheme).toBe(customId);

    // Deleting theme resets affected player to classic
    expect(lib.deleteTheme(customId, 'tok1', false).ok).toBe(true);
    expect(engine.resetDeletedTileTheme(customId)).toBe(true);
    expect(engine.players[0]?.tileTheme).toBe('classic');
  });
});
