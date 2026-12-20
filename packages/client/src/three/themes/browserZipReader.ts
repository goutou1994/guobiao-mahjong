const MAX_ZIP_BYTES = 8 * 1024 * 1024;
const MAX_ENTRIES = 64;
const MAX_ENTRY_UNCOMPRESSED = 2 * 1024 * 1024;
const MAX_TOTAL_UNCOMPRESSED = 16 * 1024 * 1024;

async function inflateRawBrowser(compressed: Uint8Array, maxOutput: number): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('当前浏览器不支持原生 ZIP 解压，请升级浏览器或改用单文件 JSON 导入。');
  }
  const ds = new DecompressionStream('deflate-raw');
  const writer = ds.writable.getWriter();
  const writeBuf = new Uint8Array(compressed.byteLength);
  writeBuf.set(compressed);
  void writer.write(writeBuf).then(() => writer.close()).catch(() => {});

  const reader = ds.readable.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      total += value.byteLength;
      if (total > maxOutput) {
        await reader.cancel().catch(() => {});
        throw new Error('ZIP 内单文件解压体积超过安全上限。');
      }
      chunks.push(value);
    }
  }

  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.byteLength;
  }
  return out;
}

export async function parseBrowserZip(arrayBuffer: ArrayBuffer): Promise<{
  ok: boolean;
  entries?: Map<string, Uint8Array>;
  error?: string;
}> {
  if (arrayBuffer.byteLength > MAX_ZIP_BYTES) {
    return { ok: false, error: 'ZIP 文件超过 8MB 上限。' };
  }
  const bytes = new Uint8Array(arrayBuffer);
  if (bytes.length < 22) {
    return { ok: false, error: '无效的 ZIP 文件。' };
  }

  const view = new DataView(arrayBuffer);
  const minEocd = Math.max(0, bytes.length - 65557);
  let eocdOffset = -1;
  for (let i = bytes.length - 22; i >= minEocd; i--) {
    if (
      bytes[i] === 0x50 &&
      bytes[i + 1] === 0x4b &&
      bytes[i + 2] === 0x05 &&
      bytes[i + 3] === 0x06
    ) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) {
    return { ok: false, error: '无效的 ZIP 文件（未找到中央目录结尾）。' };
  }

  const totalEntries = view.getUint16(eocdOffset + 10, true);
  const cdSize = view.getUint32(eocdOffset + 12, true);
  const cdOffset = view.getUint32(eocdOffset + 16, true);
  if (totalEntries === 0 || cdOffset + cdSize > eocdOffset) {
    return { ok: false, error: 'ZIP 中央目录为空或已损坏。' };
  }

  const decoder = new TextDecoder('utf-8');
  const rawEntries: Array<{ path: string; data: Uint8Array }> = [];
  let cursor = cdOffset;
  let totalUncompressed = 0;

  for (let idx = 0; idx < totalEntries; idx++) {
    if (cursor + 46 > cdOffset + cdSize || view.getUint32(cursor, true) !== 0x02014b50) {
      return { ok: false, error: 'ZIP 中央目录头损坏。' };
    }

    const flags = view.getUint16(cursor + 8, true);
    const method = view.getUint16(cursor + 10, true);
    const compressedSize = view.getUint32(cursor + 20, true);
    const uncompressedSize = view.getUint32(cursor + 24, true);
    const nameLen = view.getUint16(cursor + 28, true);
    const extraLen = view.getUint16(cursor + 30, true);
    const commentLen = view.getUint16(cursor + 32, true);
    const localHeaderOffset = view.getUint32(cursor + 42, true);

    const nameStart = cursor + 46;
    const rawName = decoder.decode(bytes.subarray(nameStart, nameStart + nameLen));
    cursor = nameStart + nameLen + extraLen + commentLen;

    if (rawName.endsWith('/')) continue;
    const baseName = rawName.split('/').pop() ?? '';
    if (rawName.startsWith('__MACOSX/') || rawName.includes('/__MACOSX/') || baseName === '.DS_Store') {
      continue;
    }
    if (
      rawName.includes('\0') ||
      rawName.includes('\\') ||
      rawName.startsWith('/') ||
      rawName.includes('..') ||
      /^[A-Za-z]:/.test(rawName)
    ) {
      return { ok: false, error: `ZIP 包含不安全路径："${rawName}"。` };
    }
    if (flags & 0x1) {
      return { ok: false, error: 'ZIP 不能设置密码加密。' };
    }
    if (method !== 0 && method !== 8) {
      return { ok: false, error: `不支持的 ZIP 压缩算法（${rawName}）。` };
    }
    if (rawEntries.length >= MAX_ENTRIES) {
      return { ok: false, error: `ZIP 内文件数超过上限（最多 ${MAX_ENTRIES} 个）。` };
    }
    if (uncompressedSize > MAX_ENTRY_UNCOMPRESSED) {
      return { ok: false, error: `文件 "${rawName}" 解压后超过 2MB 上限。` };
    }

    if (localHeaderOffset + 30 > bytes.length || view.getUint32(localHeaderOffset, true) !== 0x04034b50) {
      return { ok: false, error: `ZIP 本地文件头损坏："${rawName}"。` };
    }
    const localNameLen = view.getUint16(localHeaderOffset + 26, true);
    const localExtraLen = view.getUint16(localHeaderOffset + 28, true);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > bytes.length) {
      return { ok: false, error: `ZIP 文件内容截断："${rawName}"。` };
    }

    const slice = bytes.subarray(dataStart, dataEnd);
    let data: Uint8Array;
    if (method === 0) {
      data = slice.slice();
    } else {
      try {
        data = await inflateRawBrowser(slice, MAX_ENTRY_UNCOMPRESSED);
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : `解压 "${rawName}" 失败。` };
      }
    }

    totalUncompressed += data.byteLength;
    if (totalUncompressed > MAX_TOTAL_UNCOMPRESSED) {
      return { ok: false, error: 'ZIP 解压后总大小超过 16MB 上限。' };
    }
    rawEntries.push({ path: rawName.replace(/^\.\//, ''), data });
  }

  if (rawEntries.length === 0) {
    return { ok: false, error: 'ZIP 中未找到有效文件。' };
  }

  const hasRootManifest = rawEntries.some(
    (e) => e.path.toLowerCase() === 'manifest.json' || e.path.toLowerCase() === 'theme.json'
  );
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

  const map = new Map<string, Uint8Array>();
  for (const e of rawEntries) {
    const norm = prefixToStrip ? e.path.slice(prefixToStrip.length) : e.path;
    map.set(norm, e.data);
  }
  return { ok: true, entries: map };
}

export function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}
