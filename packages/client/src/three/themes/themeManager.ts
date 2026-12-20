import {
  BUILTIN_THEME_CATALOG,
  BUILTIN_THEME_ID_SET,
  isSafeRelativeAssetPath,
  resolveThemeSvgRef,
  sanitizeThemeSvg,
  validateAndNormalizeThemePack,
  type ThemeCatalogItem,
  type ThemePackBundle,
  type ThemePackManifest,
  type ThemeSfxConfig,
  type ThemeVfxConfig,
  type TileThemeId,
  type VfxActor,
} from '@mahjong/shared';
import type { ThemedTileRenderer } from './tileThemeTypes';
import {
  createDeclarativeThemeRenderer,
  preloadBundleImages,
  renderThemePreviewStrip,
} from './declarativeRenderer';
import { parseBrowserZip, uint8ToBase64 } from './browserZipReader';
import {
  deleteCachedServerBundle,
  deleteLocalDraftBundle,
  getCachedServerBundle,
  getLocalDraftBundle,
  listCachedServerBundles,
  listLocalDraftBundles,
  putCachedServerBundle,
  putLocalDraftBundle,
} from './themeIndexedDb';

export type ThemeLoadStatus = 'idle' | 'loading' | 'ready' | 'error';

export interface ThemeChangeEvent {
  type: 'catalog' | 'ready' | 'evicted' | 'deleted';
  themeId?: TileThemeId;
}

type ThemeListener = (ev: ThemeChangeEvent) => void;

const BUILTIN_LOADERS: Record<string, () => Promise<ThemedTileRenderer>> = {
  pikachu: () => import('./pikachuTheme').then((m) => m.pikachuTheme),
  doraemon: () => import('./doraemonTheme').then((m) => m.doraemonTheme),
  peashooter: () => import('./peashooterTheme').then((m) => m.peashooterTheme),
  kirby: () => import('./kirbyTheme').then((m) => m.kirbyTheme),
};

export interface PreviewParseResult {
  ok: boolean;
  errors: string[];
  warnings: string[];
  manifest?: ThemePackManifest;
  bundle?: ThemePackBundle;
  renderer?: ThemedTileRenderer;
  images?: Map<string, HTMLImageElement>;
  previewDataUrl?: string;
  stats?: { motifCount: number; overrideCount: number; hasBackArtwork: boolean };
}

class TileThemeManager {
  private serverCatalog: ThemeCatalogItem[] = [];
  private cachedOfflineCatalog: ThemeCatalogItem[] = [];
  private localDraftCatalog: ThemeCatalogItem[] = [];
  private mergedCatalog: ThemeCatalogItem[] = [...BUILTIN_THEME_CATALOG];
  private catalogMap = new Map<string, ThemeCatalogItem>(
    BUILTIN_THEME_CATALOG.map((t) => [t.id, t])
  );

  private renderers = new Map<string, ThemedTileRenderer>();
  private manifests = new Map<string, ThemePackManifest>();
  private themeImages = new Map<string, Map<string, HTMLImageElement>>();
  private generatedThumbnails = new Map<string, string>();
  private loadStates = new Map<string, ThemeLoadStatus>([['classic', 'ready']]);
  private inFlight = new Map<string, Promise<boolean>>();
  private builtinThumbsStarted = false;
  private listeners = new Set<ThemeListener>();
  private version = 0;
  private initializedLocal = false;

  public getVersion(): number {
    return this.version;
  }

  public subscribe(listener: ThemeListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(ev: ThemeChangeEvent): void {
    this.version++;
    for (const fn of this.listeners) {
      try {
        fn(ev);
      } catch (err) {
        console.error('[themeManager] listener error:', err);
      }
    }
  }

  private rebuildMergedCatalog(): void {
    const map = new Map<string, ThemeCatalogItem>();
    const list: ThemeCatalogItem[] = [];

    // 1. Built-in themes (classic first, then the 4 official themes)
    for (const item of BUILTIN_THEME_CATALOG) {
      const serverOverride = this.serverCatalog.find((s) => s.id === item.id);
      const merged = serverOverride ?? item;
      map.set(merged.id, merged);
      list.push(merged);
    }

    // 2. Local drafts (user's private drafts saved in IndexedDB)
    for (const draft of [...this.localDraftCatalog].sort((a, b) => b.createdAt - a.createdAt)) {
      if (!map.has(draft.id)) {
        map.set(draft.id, draft);
        list.push(draft);
      }
    }

    // 3. Community themes from server (or offline IndexedDB cache when disconnected)
    const communitySource =
      this.serverCatalog.length > 0
        ? this.serverCatalog.filter((c) => !BUILTIN_THEME_ID_SET.has(c.id))
        : this.cachedOfflineCatalog.filter((c) => !BUILTIN_THEME_ID_SET.has(c.id));

    for (const item of communitySource) {
      if (!map.has(item.id)) {
        map.set(item.id, item);
        list.push(item);
      }
    }

    this.catalogMap = map;
    this.mergedCatalog = list;
  }

  public getCatalog(): readonly ThemeCatalogItem[] {
    return this.mergedCatalog;
  }

  public getThemeMeta(id: TileThemeId): ThemeCatalogItem | undefined {
    return this.catalogMap.get(id);
  }

  public getLoadStatus(id: TileThemeId): ThemeLoadStatus {
    if (id === 'classic') return 'ready';
    return this.loadStates.get(id) ?? 'idle';
  }

  public getRendererIfReady(id: TileThemeId): ThemedTileRenderer | null {
    return this.renderers.get(id) ?? null;
  }

  public getThemeVfx(id: TileThemeId): ThemeVfxConfig | null {
    return this.manifests.get(id)?.vfx ?? null;
  }

  public getThemeSfx(id: TileThemeId): ThemeSfxConfig | null {
    return this.manifests.get(id)?.sfx ?? null;
  }

  public resolveThemeVfxImage(
    id: TileThemeId,
    svg?: string,
    svgRef?: string
  ): HTMLImageElement | null {
    const imgs = this.themeImages.get(id);
    if (!imgs) return null;
    if (svg) {
      const hit = imgs.get(svg);
      if (hit) return hit;
    }
    if (svgRef) {
      const manifest = this.manifests.get(id);
      if (manifest) {
        const refVal = resolveThemeSvgRef(manifest, svgRef);
        if (refVal) return imgs.get(refVal) ?? null;
      }
    }
    return null;
  }

  private registerBundleExtras(
    id: TileThemeId,
    manifest: ThemePackManifest,
    images: Map<string, HTMLImageElement>
  ): void {
    this.manifests.set(id, manifest);
    this.themeImages.set(id, images);
  }

  private clearThemeMemory(id: TileThemeId): void {
    this.renderers.delete(id);
    this.manifests.delete(id);
    this.themeImages.delete(id);
    this.generatedThumbnails.delete(id);
    this.loadStates.delete(id);
  }

  /** Returns a cached preview strip URL if available (from server previewUrl or rendered thumbnail cache) */
  public getThumbnailIfReady(id: TileThemeId): string | null {
    const meta = this.catalogMap.get(id);
    if (meta?.previewUrl) return meta.previewUrl;
    const cached = this.generatedThumbnails.get(id);
    if (cached) return cached;
    const renderer = this.renderers.get(id);
    if (renderer && typeof document !== 'undefined') {
      const url = renderThemePreviewStrip(renderer);
      this.generatedThumbnails.set(id, url);
      return url;
    }
    return null;
  }

  /**
   * Lazily generates crisp 4-tile thumbnails for the 4 built-in themes (~3.5KB gzip each)
   * only when the user actually opens the Theme Library modal. Zero WebGL GPU memory allocated.
   */
  public ensureBuiltinThumbnails(): void {
    if (this.builtinThumbsStarted || typeof document === 'undefined') return;
    this.builtinThumbsStarted = true;
    for (const id of Object.keys(BUILTIN_LOADERS)) {
      if (this.generatedThumbnails.has(id)) continue;
      void this.ensureThemeLoaded(id).then((ok) => {
        if (!ok) return;
        const renderer = this.renderers.get(id);
        if (renderer && !this.generatedThumbnails.has(id)) {
          this.generatedThumbnails.set(id, renderThemePreviewStrip(renderer));
          this.emit({ type: 'catalog', themeId: id });
        }
      });
    }
  }

  public isLocalDraft(id: TileThemeId): boolean {
    const meta = this.catalogMap.get(id);
    return meta?.source === 'local' || id.startsWith('local_');
  }

  /** Hydrates local drafts and previously cached server themes from IndexedDB */
  public async initLocalCache(): Promise<void> {
    if (this.initializedLocal || typeof window === 'undefined') return;
    this.initializedLocal = true;
    try {
      const [drafts, cached] = await Promise.all([
        listLocalDraftBundles(),
        listCachedServerBundles(),
      ]);
      this.localDraftCatalog = drafts.map((b) => ({ ...b.catalog, source: 'local', canDelete: true }));
      this.cachedOfflineCatalog = cached.map((b) => ({ ...b.catalog, canDelete: false }));
      this.rebuildMergedCatalog();
      this.emit({ type: 'catalog' });
    } catch {
      // ignore IndexedDB errors in private browsing modes
    }
  }

  /** Fetches the lightweight catalog metadata from server (zero full bundle downloads!) */
  public async refreshServerCatalog(sessionToken?: string): Promise<ThemeCatalogItem[]> {
    await this.initLocalCache();
    try {
      const headers: Record<string, string> = {};
      if (sessionToken) headers['X-Session-Token'] = sessionToken;
      const res = await fetch('/api/themes', {
        credentials: 'same-origin',
        headers,
        cache: 'no-store',
      });
      if (!res.ok) return this.mergedCatalog;
      const data = (await res.json()) as { themes?: ThemeCatalogItem[] };
      if (!Array.isArray(data.themes)) return this.mergedCatalog;

      const prevIds = new Set(
        this.serverCatalog.filter((t) => t.source === 'community').map((t) => t.id)
      );
      const nextIds = new Set(data.themes.map((t) => t.id));
      for (const oldId of prevIds) {
        if (!nextIds.has(oldId)) {
          this.clearThemeMemory(oldId);
          void deleteCachedServerBundle(oldId);
          this.emit({ type: 'deleted', themeId: oldId });
        }
      }

      this.serverCatalog = data.themes;
      this.rebuildMergedCatalog();
      this.emit({ type: 'catalog' });
      return this.mergedCatalog;
    } catch {
      return this.mergedCatalog;
    }
  }

  /** Lazily loads a theme renderer (built-in chunk, IndexedDB cache, or server bundle) */
  public async ensureThemeLoaded(themeId: TileThemeId): Promise<boolean> {
    if (!themeId || themeId === 'classic') return true;
    if (this.renderers.has(themeId)) return true;

    const existing = this.inFlight.get(themeId);
    if (existing) return existing;

    const promise = (async () => {
      this.loadStates.set(themeId, 'loading');
      this.emit({ type: 'catalog', themeId });

      try {
        // 1. Built-in 4 themes -> Vite lazy dynamic chunk import
        const builtinLoader = BUILTIN_LOADERS[themeId];
        if (builtinLoader) {
          const renderer = await builtinLoader();
          this.renderers.set(themeId, renderer);
          this.loadStates.set(themeId, 'ready');
          this.emit({ type: 'ready', themeId });
          return true;
        }

        // 2. Local draft stored in IndexedDB
        if (themeId.startsWith('local_')) {
          const draft = await getLocalDraftBundle(themeId);
          if (!draft) {
            this.loadStates.set(themeId, 'error');
            return false;
          }
          const imgs = await preloadBundleImages(draft);
          const renderer = createDeclarativeThemeRenderer(draft.manifest, imgs);
          this.renderers.set(themeId, renderer);
          this.registerBundleExtras(themeId, draft.manifest, imgs);
          this.loadStates.set(themeId, 'ready');
          this.emit({ type: 'ready', themeId });
          return true;
        }

        // 3. Community theme: check IndexedDB cache matching contentHash first
        const meta = this.catalogMap.get(themeId);
        const expectedHash = meta?.contentHash;
        let bundle = await getCachedServerBundle(themeId, expectedHash);

        if (!bundle) {
          const vQuery = expectedHash ? `?v=${encodeURIComponent(expectedHash)}` : '';
          const res = await fetch(`/api/themes/${encodeURIComponent(themeId)}/bundle${vQuery}`, {
            credentials: 'same-origin',
          });
          if (!res.ok) {
            this.loadStates.set(themeId, 'error');
            return false;
          }
          bundle = (await res.json()) as ThemePackBundle;
          if (!bundle?.manifest || !bundle?.catalog) {
            this.loadStates.set(themeId, 'error');
            return false;
          }
          // Ensure catalog knows this theme's metadata even if it arrived before catalog refresh
          if (!this.catalogMap.has(themeId)) {
            this.serverCatalog = [...this.serverCatalog, bundle.catalog];
            this.rebuildMergedCatalog();
          }
          void putCachedServerBundle(bundle);
        }

        const imgs = await preloadBundleImages(bundle);
        const renderer = createDeclarativeThemeRenderer(bundle.manifest, imgs);
        this.renderers.set(themeId, renderer);
        this.registerBundleExtras(themeId, bundle.manifest, imgs);
        this.loadStates.set(themeId, 'ready');
        this.emit({ type: 'ready', themeId });
        return true;
      } catch (err) {
        console.error(`[themeManager] Failed to load theme "${themeId}":`, err);
        this.loadStates.set(themeId, 'error');
        return false;
      } finally {
        this.inFlight.delete(themeId);
      }
    })();

    this.inFlight.set(themeId, promise);
    return promise;
  }

  /** Locally parses, validates, and builds a sandbox preview renderer for JSON text or a ZIP file */
  public async parseAndPreviewTheme(
    input: { kind: 'json'; text: string } | { kind: 'zip'; file: File }
  ): Promise<PreviewParseResult> {
    if (input.kind === 'json') {
      const val = validateAndNormalizeThemePack(input.text);
      if (!val.ok || !val.manifest) {
        return { ok: false, errors: val.errors, warnings: val.warnings, stats: val.stats };
      }
      const catalog: ThemeCatalogItem = this.manifestToCatalogItem(
        `preview_${Date.now()}`,
        val.manifest,
        'local',
        new Blob([JSON.stringify(val.manifest)]).size
      );
      const bundle: ThemePackBundle = { catalog, manifest: val.manifest };
      const imgs = await preloadBundleImages(bundle);
      const renderer = createDeclarativeThemeRenderer(val.manifest, imgs);
      const previewDataUrl = renderThemePreviewStrip(renderer);
      bundle.catalog.previewUrl = previewDataUrl;
      return {
        ok: true,
        errors: [],
        warnings: val.warnings,
        manifest: val.manifest,
        bundle,
        renderer,
        images: imgs,
        previewDataUrl,
        stats: val.stats,
      };
    }

    // ZIP file local parsing & preview
    const buf = await input.file.arrayBuffer();
    const parsedZip = await parseBrowserZip(buf);
    if (!parsedZip.ok || !parsedZip.entries) {
      return { ok: false, errors: [parsedZip.error ?? 'ZIP 解析失败。'], warnings: [] };
    }

    const entries = parsedZip.entries;
    const manifestKey =
      [...entries.keys()].find((k) => k.toLowerCase() === 'manifest.json') ??
      [...entries.keys()].find((k) => k.toLowerCase() === 'theme.json');
    if (!manifestKey) {
      return {
        ok: false,
        errors: ['ZIP 压缩包中缺少 manifest.json（或 theme.json）清单文件。'],
        warnings: [],
      };
    }

    const decoder = new TextDecoder('utf-8');
    const manifestRaw = decoder.decode(entries.get(manifestKey)!);
    const availableFiles = new Set<string>();
    const inlineAssets: Record<string, string> = {};
    const assetErrors: string[] = [];

    for (const [relPath, bytes] of entries.entries()) {
      if (relPath === manifestKey) continue;
      if (!isSafeRelativeAssetPath(relPath)) {
        assetErrors.push(`压缩包包含不受支持的文件："${relPath}"（仅允许 manifest.json 和 PNG/JPEG/WebP/SVG）。`);
        continue;
      }
      const lower = relPath.toLowerCase();
      if (lower.endsWith('.svg')) {
        const svgStr = decoder.decode(bytes);
        const san = sanitizeThemeSvg(svgStr);
        if (!san.ok || !san.svg) {
          assetErrors.push(`SVG "${relPath}" 校验失败：${san.error}`);
          continue;
        }
        inlineAssets[relPath] = san.svg;
        availableFiles.add(relPath);
      } else {
        const mime = lower.endsWith('.webp')
          ? 'image/webp'
          : lower.endsWith('.jpg') || lower.endsWith('.jpeg')
            ? 'image/jpeg'
            : 'image/png';
        inlineAssets[relPath] = `data:${mime};base64,${uint8ToBase64(bytes)}`;
        availableFiles.add(relPath);
      }
    }

    if (assetErrors.length > 0) {
      return { ok: false, errors: assetErrors, warnings: [] };
    }

    const val = validateAndNormalizeThemePack(manifestRaw, { availableFiles });
    if (!val.ok || !val.manifest) {
      return { ok: false, errors: val.errors, warnings: val.warnings, stats: val.stats };
    }

    const catalog = this.manifestToCatalogItem(
      `preview_${Date.now()}`,
      val.manifest,
      'local',
      input.file.size
    );
    const bundle: ThemePackBundle = {
      catalog,
      manifest: val.manifest,
      inlineAssets,
    };
    const imgs = await preloadBundleImages(bundle);
    const renderer = createDeclarativeThemeRenderer(val.manifest, imgs);
    const previewDataUrl = renderThemePreviewStrip(renderer);
    bundle.catalog.previewUrl = previewDataUrl;

    return {
      ok: true,
      errors: [],
      warnings: val.warnings,
      manifest: val.manifest,
      bundle,
      renderer,
      images: imgs,
      previewDataUrl,
      stats: val.stats,
    };
  }

  private manifestToCatalogItem(
    id: string,
    manifest: ThemePackManifest,
    source: 'local' | 'community',
    sizeBytes: number
  ): ThemeCatalogItem {
    return {
      id,
      name: manifest.meta.name,
      shortName: manifest.meta.shortName,
      description: manifest.meta.description,
      author: manifest.meta.author,
      source,
      schemaVersion: 1,
      contentHash: `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
      swatch: manifest.meta.swatch,
      swatchSecondary: manifest.meta.swatchSecondary,
      bodyColor: manifest.meta.bodyColor,
      backColor: manifest.meta.backColor,
      supportsCustomBackColor: manifest.meta.supportsCustomBackColor,
      vfxPreset: manifest.meta.vfxPreset,
      sfxPreset: manifest.meta.sfxPreset,
      previewUrl: null,
      createdAt: Date.now(),
      sizeBytes,
      canDelete: true,
    };
  }

  /** Saves a parsed theme locally into IndexedDB for private local trial before publishing */
  public async saveLocalDraft(
    previewBundle: ThemePackBundle,
    renderer: ThemedTileRenderer
  ): Promise<ThemeCatalogItem> {
    const id = `local_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const catalog: ThemeCatalogItem = {
      ...previewBundle.catalog,
      id,
      source: 'local',
      createdAt: Date.now(),
      canDelete: true,
    };
    const stored: ThemePackBundle = {
      ...previewBundle,
      catalog,
    };
    await putLocalDraftBundle(stored);
    const imgs = await preloadBundleImages(stored);
    this.localDraftCatalog = [catalog, ...this.localDraftCatalog.filter((d) => d.id !== id)];
    this.renderers.set(id, renderer);
    this.registerBundleExtras(id, stored.manifest, imgs);
    this.loadStates.set(id, 'ready');
    this.rebuildMergedCatalog();
    this.emit({ type: 'ready', themeId: id });
    return catalog;
  }

  public async deleteLocalDraft(id: string): Promise<void> {
    await deleteLocalDraftBundle(id);
    this.localDraftCatalog = this.localDraftCatalog.filter((d) => d.id !== id);
    this.clearThemeMemory(id);
    this.rebuildMergedCatalog();
    this.emit({ type: 'deleted', themeId: id });
  }

  public async publishJsonTheme(
    manifest: ThemePackManifest,
    previewDataUrl: string | null,
    sessionToken: string
  ): Promise<{ ok: boolean; item?: ThemeCatalogItem; errors?: string[]; warnings?: string[] }> {
    const res = await fetch('/api/themes/upload-json', {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        'X-Session-Token': sessionToken,
      },
      body: JSON.stringify({
        manifest,
        previewDataUrl,
      }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      item?: ThemeCatalogItem;
      errors?: string[];
      warnings?: string[];
    };
    if (!res.ok || !data.ok || !data.item) {
      return { ok: false, errors: data.errors ?? ['上传失败，请检查网络连接或主题格式。'] };
    }
    await this.refreshServerCatalog(sessionToken);
    return { ok: true, item: data.item, warnings: data.warnings };
  }

  public async publishZipTheme(
    zipFile: File,
    previewDataUrl: string | null,
    sessionToken: string
  ): Promise<{ ok: boolean; item?: ThemeCatalogItem; errors?: string[]; warnings?: string[] }> {
    const buf = await zipFile.arrayBuffer();
    const res = await fetch('/api/themes/upload-zip', {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/zip',
        'X-Session-Token': sessionToken,
      },
      body: buf,
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      item?: ThemeCatalogItem;
      errors?: string[];
      warnings?: string[];
    };
    if (!res.ok || !data.ok || !data.item) {
      return { ok: false, errors: data.errors ?? ['ZIP 上传失败，请检查文件格式与大小。'] };
    }
    if (previewDataUrl) {
      await fetch(`/api/themes/${encodeURIComponent(data.item.id)}/preview`, {
        method: 'PUT',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-Session-Token': sessionToken,
        },
        body: JSON.stringify({ previewDataUrl }),
      }).catch(() => {});
    }
    await this.refreshServerCatalog(sessionToken);
    return { ok: true, item: data.item, warnings: data.warnings };
  }

  /** Publishes an existing IndexedDB local draft (inlining any assets as SVG/DataURL) to the server */
  public async publishLocalDraftToServer(
    draftId: string,
    sessionToken: string
  ): Promise<{ ok: boolean; item?: ThemeCatalogItem; errors?: string[] }> {
    const draft = await getLocalDraftBundle(draftId);
    if (!draft) {
      return { ok: false, errors: ['未找到该本地试用主题。'] };
    }

    // Inline any relative asset references so the server receives a self-contained JSON manifest
    const inlineMap = draft.inlineAssets ?? {};
    const resolveVal = (v?: string): string | undefined => {
      if (!v) return v;
      return inlineMap[v] ?? v;
    };
    const manifest: ThemePackManifest = {
      ...draft.manifest,
      back: {
        ...draft.manifest.back,
        artwork: resolveVal(draft.manifest.back.artwork),
      },
      motifs: {
        ...draft.manifest.motifs,
        tongDot: resolveVal(draft.manifest.motifs.tongDot),
        tongOne: resolveVal(draft.manifest.motifs.tongOne),
        tiaoStick: resolveVal(draft.manifest.motifs.tiaoStick),
        tiaoOne: resolveVal(draft.manifest.motifs.tiaoOne),
        wanAccent: resolveVal(draft.manifest.motifs.wanAccent),
        redDragon: resolveVal(draft.manifest.motifs.redDragon),
        greenDragon: resolveVal(draft.manifest.motifs.greenDragon),
        whiteDragon: resolveVal(draft.manifest.motifs.whiteDragon),
        windAccent: resolveVal(draft.manifest.motifs.windAccent),
        flowerAccent: resolveVal(draft.manifest.motifs.flowerAccent),
        tongDots: draft.manifest.motifs.tongDots?.map((x) => resolveVal(x)) as
          | [string?, string?, string?]
          | undefined,
        tiaoSticks: draft.manifest.motifs.tiaoSticks?.map((x) => resolveVal(x)) as
          | [string?, string?, string?]
          | undefined,
      },
      overrides: Object.fromEntries(
        Object.entries(draft.manifest.overrides).map(([k, v]) => [k, resolveVal(v) ?? v])
      ),
      ...(draft.manifest.vfx
        ? {
            vfx: (() => {
              const inlineActors = (actors: readonly VfxActor[]): VfxActor[] =>
                actors.map((a) => ({
                  ...a,
                  ...(a.svg ? { svg: resolveVal(a.svg) } : {}),
                  ...(a.children ? { children: inlineActors(a.children) } : {}),
                }));
              return {
                ...draft.manifest.vfx,
                actors: inlineActors(draft.manifest.vfx.actors),
                emitters: draft.manifest.vfx.emitters.map((e) => ({
                  ...e,
                  ...(e.svg ? { svg: resolveVal(e.svg) } : {}),
                })),
              };
            })(),
          }
        : {}),
      ...(draft.manifest.sfx ? { sfx: draft.manifest.sfx } : {}),
    };

    const res = await this.publishJsonTheme(
      manifest,
      draft.catalog.previewUrl ?? null,
      sessionToken
    );
    if (res.ok) {
      await this.deleteLocalDraft(draftId);
    }
    return res;
  }

  public async deleteServerTheme(
    id: string,
    sessionToken: string
  ): Promise<{ ok: boolean; error?: string }> {
    const res = await fetch(`/api/themes/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      credentials: 'same-origin',
      headers: {
        'X-Session-Token': sessionToken,
      },
    });
    const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
    if (!res.ok || !data.ok) {
      return { ok: false, error: data.error ?? '删除失败。' };
    }
    this.clearThemeMemory(id);
    await deleteCachedServerBundle(id);
    await this.refreshServerCatalog(sessionToken);
    this.emit({ type: 'deleted', themeId: id });
    return { ok: true };
  }
}

export const tileThemeManager = new TileThemeManager();
