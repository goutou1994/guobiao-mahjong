import React, { useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
  generateThemeCreatorPrompt,
  generateThemeFixPrompt,
  THEME_SFX_PRESETS,
  THEME_VFX_PRESETS,
  tileKindToZh,
  type ThemeCatalogItem,
  type TileKind,
} from '@mahjong/shared';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  CloudUpload,
  Copy,
  Eye,
  FileArchive,
  HardDrive,
  Loader2,
  Palette,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import { CLASSIC_BACK_PRESETS, useGameStore } from '../store/gameStore';
import { VfxPreviewCanvas } from './VfxPreviewCanvas';
import {
  tileThemeManager,
  type PreviewParseResult,
} from '../three/themes/themeManager';
import {
  renderClassicPreviewStrip,
  renderPreviewTileDataUrl,
} from '../three/tileTextureFactory';

const subscribeThemes = (cb: () => void) => tileThemeManager.subscribe(cb);
const getThemeVersion = () => tileThemeManager.getVersion();

const IDEA_CHIPS = [
  '红色马里奥水管与金币',
  '水墨竹韵大熊猫',
  '赛博朋克霓虹都市',
  '敦煌飞天金箔壁画',
  '魔法学院猫头鹰与魔杖',
  '樱花和风浮世绘',
];

const KEY_PREVIEW_TILES: readonly (TileKind | 'back')[] = [
  'back',
  0,
  4,
  9,
  13,
  18,
  22,
  27,
  31,
  32,
  33,
  34,
];

const ALL_PREVIEW_TILES: readonly (TileKind | 'back')[] = [
  'back',
  ...Array.from({ length: 42 }, (_, i) => i as TileKind),
];

function formatBytes(bytes: number): string {
  if (bytes <= 0) return '内置';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fallback below
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

export const ThemeLibraryModal: React.FC = () => {
  const showThemeLibrary = useGameStore((s) => s.showThemeLibrary);
  const initialTab = useGameStore((s) => s.themeLibraryTab);
  const setShowThemeLibrary = useGameStore((s) => s.setShowThemeLibrary);
  const tileTheme = useGameStore((s) => s.tileTheme);
  const setTileTheme = useGameStore((s) => s.setTileTheme);
  const customBackColor = useGameStore((s) => s.customBackColor);
  const setCustomBackColor = useGameStore((s) => s.setCustomBackColor);
  const offlineMode = useGameStore((s) => s.offlineMode);
  const token = useGameStore((s) => s.token);
  const playerName = useGameStore((s) => s.playerName);
  const showToast = useGameStore((s) => s.showToast);
  const refreshThemeCatalog = useGameStore((s) => s.refreshThemeCatalog);

  const themeVersion = useSyncExternalStore(subscribeThemes, getThemeVersion, getThemeVersion);
  const catalog = useMemo(() => {
    void themeVersion;
    return tileThemeManager.getCatalog();
  }, [themeVersion]);

  const [activeTab, setActiveTab] = useState<'library' | 'create'>(initialTab);
  const [search, setSearch] = useState('');
  const [sourceFilter, setSourceFilter] = useState<'all' | 'builtin' | 'community' | 'local'>('all');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  // AI Creator & Import Studio state
  const [ideaInput, setIdeaInput] = useState('');
  const [showPromptPreview, setShowPromptPreview] = useState(false);
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [copiedFix, setCopiedFix] = useState(false);
  const [pastedJson, setPastedJson] = useState('');
  const [uploadedZipFile, setUploadedZipFile] = useState<File | null>(null);
  const [parsing, setParsing] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [previewResult, setPreviewResult] = useState<PreviewParseResult | null>(null);
  const [showAllPreviewTiles, setShowAllPreviewTiles] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  React.useEffect(() => {
    if (showThemeLibrary) {
      setActiveTab(initialTab);
      setConfirmDeleteId(null);
      tileThemeManager.ensureBuiltinThumbnails();
    }
  }, [showThemeLibrary, initialTab]);

  const promptText = useMemo(
    () => generateThemeCreatorPrompt(ideaInput, playerName || '雀士'),
    [ideaInput, playerName]
  );

  const previewTilesData = useMemo(() => {
    if (!previewResult?.ok || !previewResult.renderer) return [];
    const list = showAllPreviewTiles ? ALL_PREVIEW_TILES : KEY_PREVIEW_TILES;
    return list.map((kind) => ({
      kind,
      label: kind === 'back' ? '牌背' : tileKindToZh(kind),
      url: renderPreviewTileDataUrl(previewResult.renderer!, kind, 112, 148),
    }));
  }, [previewResult, showAllPreviewTiles]);

  const filteredCatalog = useMemo(() => {
    const q = search.trim().toLowerCase();
    return catalog.filter((item) => {
      if (sourceFilter !== 'all' && item.source !== sourceFilter) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.shortName.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.author.toLowerCase().includes(q)
      );
    });
  }, [catalog, search, sourceFilter]);

  if (!showThemeLibrary) return null;

  const vfxLabelMap = new Map(THEME_VFX_PRESETS.map((v) => [v.id, v.label]));
  const sfxLabelMap = new Map(THEME_SFX_PRESETS.map((s) => [s.id, s.label]));

  const handleSelectTheme = async (item: ThemeCatalogItem) => {
    setTileTheme(item.id);
    if (item.id !== 'classic' && tileThemeManager.getLoadStatus(item.id) !== 'ready') {
      showToast(`正在按需加载「${item.name}」...`);
      const ok = await tileThemeManager.ensureThemeLoaded(item.id);
      if (ok) {
        showToast(`已切换麻将风格：${item.name}`);
      } else {
        showToast(`加载「${item.name}」失败，已回退原版。`);
        setTileTheme('classic');
      }
    } else {
      showToast(
        item.source === 'local'
          ? `已切换本地试用主题：${item.name}（仅自己可见，发布后全桌可见）`
          : `已切换麻将风格：${item.name}`
      );
    }
  };

  const handleDeleteTheme = async (item: ThemeCatalogItem) => {
    setBusyId(item.id);
    try {
      if (item.source === 'local') {
        await tileThemeManager.deleteLocalDraft(item.id);
        if (tileTheme === item.id) setTileTheme('classic');
        showToast(`已删除本地试用主题「${item.name}」`);
      } else {
        const res = await tileThemeManager.deleteServerTheme(item.id, token);
        if (res.ok) {
          if (tileTheme === item.id) setTileTheme('classic');
          showToast(`已从服务器主题库删除「${item.name}」`);
        } else {
          showToast(res.error ?? '删除失败');
        }
      }
    } finally {
      setBusyId(null);
      setConfirmDeleteId(null);
    }
  };

  const handlePublishLocalDraft = async (item: ThemeCatalogItem) => {
    if (offlineMode) {
      showToast('离线单机模式无法发布到服务器，请联机后发布。');
      return;
    }
    setBusyId(item.id);
    try {
      const res = await tileThemeManager.publishLocalDraftToServer(item.id, token);
      if (res.ok && res.item) {
        setTileTheme(res.item.id);
        showToast(`「${res.item.name}」已发布到服务器主题库，全桌玩家立即可选！`);
      } else {
        showToast(res.errors?.[0] ?? '发布失败');
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleCopyPrompt = async () => {
    const ok = await copyTextToClipboard(promptText);
    if (ok) {
      setCopiedPrompt(true);
      showToast('已复制 AI 主题创作提示词！直接发送给 ChatGPT / Claude / DeepSeek / Gemini 即可');
      setTimeout(() => setCopiedPrompt(false), 2200);
    } else {
      showToast('自动复制失败，请展开提示词手动全选复制。');
      setShowPromptPreview(true);
    }
  };

  const handleCopyFixPrompt = async () => {
    if (!previewResult || previewResult.ok) return;
    const fixText = generateThemeFixPrompt(previewResult.errors);
    const ok = await copyTextToClipboard(fixText);
    if (ok) {
      setCopiedFix(true);
      showToast('已复制修复提示词！贴回给刚才的 AI 对话即可自动修正');
      setTimeout(() => setCopiedFix(false), 2200);
    }
  };

  const handleParsePastedJson = async () => {
    if (!pastedJson.trim()) {
      showToast('请先粘贴 AI 生成的 JSON 内容或选择文件。');
      return;
    }
    setUploadedZipFile(null);
    setParsing(true);
    setShowAllPreviewTiles(false);
    try {
      const res = await tileThemeManager.parseAndPreviewTheme({ kind: 'json', text: pastedJson });
      setPreviewResult(res);
      if (res.ok) {
        showToast(`校验通过！已生成「${res.manifest?.meta.name}」实时预览`);
      }
    } finally {
      setParsing(false);
    }
  };

  const handleFileSelected = async (file: File | null) => {
    if (!file) return;
    const lower = file.name.toLowerCase();
    setParsing(true);
    setShowAllPreviewTiles(false);
    try {
      if (lower.endsWith('.zip')) {
        setUploadedZipFile(file);
        setPastedJson('');
        const res = await tileThemeManager.parseAndPreviewTheme({ kind: 'zip', file });
        setPreviewResult(res);
        if (res.ok) {
          showToast(`ZIP 校验通过！已生成「${res.manifest?.meta.name}」预览`);
        }
      } else {
        const text = await file.text();
        setUploadedZipFile(null);
        setPastedJson(text);
        const res = await tileThemeManager.parseAndPreviewTheme({ kind: 'json', text });
        setPreviewResult(res);
        if (res.ok) {
          showToast(`JSON 校验通过！已生成「${res.manifest?.meta.name}」预览`);
        }
      }
    } catch (err) {
      setPreviewResult({
        ok: false,
        errors: [`读取文件失败：${err instanceof Error ? err.message : String(err)}`],
        warnings: [],
      });
    } finally {
      setParsing(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSaveLocalTrial = async () => {
    if (!previewResult?.ok || !previewResult.bundle || !previewResult.renderer) return;
    setPublishing(true);
    try {
      const saved = await tileThemeManager.saveLocalDraft(
        previewResult.bundle,
        previewResult.renderer
      );
      setTileTheme(saved.id);
      setActiveTab('library');
      showToast(`已保存并启用本地试用主题「${saved.name}」（满意后可在主题库一键发布给全员）`);
    } finally {
      setPublishing(false);
    }
  };

  const handlePublishToServer = async () => {
    if (!previewResult?.ok || !previewResult.manifest) return;
    if (offlineMode) {
      showToast('当前处于离线单机模式，请先点「仅本地试用」保存，联机后再发布到服务器。');
      return;
    }
    setPublishing(true);
    try {
      const res = uploadedZipFile
        ? await tileThemeManager.publishZipTheme(
            uploadedZipFile,
            previewResult.previewDataUrl ?? null,
            token
          )
        : await tileThemeManager.publishJsonTheme(
            previewResult.manifest,
            previewResult.previewDataUrl ?? null,
            token
          );

      if (res.ok && res.item) {
        setTileTheme(res.item.id);
        setPreviewResult(null);
        setPastedJson('');
        setUploadedZipFile(null);
        setActiveTab('library');
        showToast(`「${res.item.name}」已加入服务器主题库，所有玩家立即可选！`);
      } else {
        setPreviewResult({
          ...previewResult,
          ok: false,
          errors: res.errors ?? ['上传服务器失败。'],
        });
      }
    } finally {
      setPublishing(false);
    }
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await refreshThemeCatalog();
      showToast('主题库列表已刷新');
    } finally {
      setRefreshing(false);
    }
  };

  const communityCount = catalog.filter((t) => t.source === 'community').length;
  const localCount = catalog.filter((t) => t.source === 'local').length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-[#030916]/75 backdrop-blur-sm">
      <div className="w-full max-w-5xl max-h-[92vh] rounded-2xl ms-panel flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-[#d4a955]/30 flex flex-wrap items-center justify-between gap-3 bg-[#091733]/90">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#f2cb74] to-[#b57920] flex items-center justify-center shadow-lg">
              <Palette className="w-5 h-5 text-[#1b1203]" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-extrabold text-[#fff4d4] leading-tight flex items-center gap-2">
                <span>麻将视觉主题库</span>
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[#153061] border border-[#d4a955]/40 text-[#f3d68f]">
                  共 {catalog.length} 套 · 按需懒加载
                </span>
              </h2>
              <p className="text-[11px] text-[#9eb9e2]">
                每人自选、全桌可见 · 支持复制 AI 提示词创作并上传共享（单文件 JSON / ZIP 贴图包）
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-xl p-1 bg-[#061024] border border-[#2d487a]">
              <button
                type="button"
                onClick={() => setActiveTab('library')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 ${
                  activeTab === 'library'
                    ? 'bg-gradient-to-b from-[#f3cf7b] to-[#c9922c] text-[#1c1203] shadow'
                    : 'text-[#a8c3ea] hover:text-white'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>主题库</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('create')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 ${
                  activeTab === 'create'
                    ? 'bg-gradient-to-b from-[#f3cf7b] to-[#c9922c] text-[#1c1203] shadow'
                    : 'text-[#a8c3ea] hover:text-white'
                }`}
              >
                <Wand2 className="w-3.5 h-3.5" />
                <span>AI 创作与上传</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => setShowThemeLibrary(false)}
              className="p-2 rounded-xl bg-[#0d1e40] hover:bg-[#163063] border border-[#304d82] text-[#bfd5f5]"
              title="关闭"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {activeTab === 'library' ? (
            <>
              {/* Toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex items-center gap-1.5 flex-wrap">
                  {(
                    [
                      ['all', `全部 (${catalog.length})`],
                      ['builtin', '官方内置 (5)'],
                      ['community', `社区共享 (${communityCount})`],
                      ...(localCount > 0 ? [['local', `本地试用 (${localCount})`]] : []),
                    ] as Array<['all' | 'builtin' | 'community' | 'local', string]>
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setSourceFilter(key)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-all ${
                        sourceFilter === key
                          ? 'bg-[#1d3f7a] border-[#f2cb74] text-[#fff6df]'
                          : 'bg-[#08152e] border-[#294373] text-[#9eb9e2] hover:border-[#d4a955]/50'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-2 flex-1 sm:flex-initial justify-end">
                  <div className="relative flex-1 sm:w-56">
                    <Search className="w-3.5 h-3.5 text-[#7f9cc9] absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="搜索主题名、作者..."
                      className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-[#07132a] border border-[#2c4678] text-xs text-[#f3e6c8] placeholder-[#6b86b5] focus:outline-none focus:border-[#f2cb74]"
                    />
                  </div>
                  {!offlineMode && (
                    <button
                      type="button"
                      onClick={handleRefresh}
                      disabled={refreshing}
                      title="刷新服务器主题库"
                      className="p-2 rounded-lg bg-[#0b1b3a] hover:bg-[#142c5c] border border-[#2e4b80] text-[#bcd4f5]"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                    </button>
                  )}
                </div>
              </div>

              {/* Classic Back Color Customization Bar when classic is selected */}
              {tileTheme === 'classic' && (
                <div className="p-3 rounded-xl ms-card flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-bold text-[#f3d68f]">原版牌背自定义颜色：</span>
                    {CLASSIC_BACK_PRESETS.map((preset) => {
                      const isSel = customBackColor.toLowerCase() === preset.hex.toLowerCase();
                      return (
                        <button
                          key={preset.hex}
                          type="button"
                          title={preset.name}
                          onClick={() => setCustomBackColor(preset.hex)}
                          className={`w-5 h-5 rounded-full border transition-transform ${
                            isSel
                              ? 'border-[#fff7dd] scale-115 ring-2 ring-[#e8be66]'
                              : 'border-white/30 hover:scale-110'
                          }`}
                          style={{ backgroundColor: preset.hex }}
                        />
                      );
                    })}
                  </div>
                  <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#081329] border border-[#d4a955]/40 hover:border-[#f2cb74] cursor-pointer text-[11px] text-[#f3e5c3]">
                    <input
                      type="color"
                      value={customBackColor}
                      onChange={(e) => setCustomBackColor(e.target.value)}
                      className="w-4 h-4 rounded cursor-pointer bg-transparent border-0 p-0"
                    />
                    <span>自由调色</span>
                    <span className="font-mono text-[10px] text-[#9cb7de] uppercase">
                      {customBackColor}
                    </span>
                  </label>
                </div>
              )}

              {/* Theme Cards Grid */}
              {filteredCatalog.length === 0 ? (
                <div className="py-12 text-center space-y-3 rounded-2xl bg-[#071228]/70 border border-[#243d6b]">
                  <p className="text-sm text-[#9eb9e2]">没有找到匹配的主题</p>
                  <button
                    type="button"
                    onClick={() => setActiveTab('create')}
                    className="px-4 py-2 rounded-xl ms-btn-gold text-xs font-extrabold inline-flex items-center gap-1.5"
                  >
                    <Wand2 className="w-3.5 h-3.5" />
                    <span>去用 AI 创作一套专属主题</span>
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {filteredCatalog.map((item) => {
                    const isActive = tileTheme === item.id;
                    const loadStatus = tileThemeManager.getLoadStatus(item.id);
                    const isReady = loadStatus === 'ready';
                    const isLoading = loadStatus === 'loading';
                    const isBusy = busyId === item.id;
                    const swatchBg =
                      item.id === 'classic'
                        ? `linear-gradient(135deg, ${customBackColor} 55%, ${item.swatchSecondary} 55%)`
                        : `linear-gradient(135deg, ${item.swatch} 50%, ${item.swatchSecondary} 50%)`;

                    return (
                      <div
                        key={item.id}
                        className={`rounded-xl p-3.5 border transition-all flex flex-col justify-between gap-3 ${
                          isActive
                            ? 'bg-[#173366]/95 border-[#f2cb74] ring-1 ring-[#f2cb74]/50 shadow-[0_0_20px_rgba(242,203,116,0.16)]'
                            : 'bg-[#08152f]/90 border-[#284273] hover:border-[#d4a955]/60'
                        }`}
                      >
                        <div className="space-y-2.5">
                          {/* Title & Source badge */}
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className="w-5 h-5 rounded-full shrink-0 border border-white/50 shadow"
                                style={{ background: swatchBg }}
                              />
                              <div className="min-w-0">
                                <div className="text-sm font-extrabold text-[#fff6df] truncate">
                                  {item.name}
                                </div>
                                <div className="text-[10px] text-[#8ca8d4] truncate">
                                  作者：{item.author} · {formatBytes(item.sizeBytes)}
                                </div>
                              </div>
                            </div>

                            <span
                              className={`shrink-0 text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                                item.source === 'builtin'
                                  ? 'bg-[#122a54] border-[#5b86cc]/40 text-[#9dc4ff]'
                                  : item.source === 'local'
                                    ? 'bg-amber-950/60 border-amber-400/50 text-amber-200'
                                    : 'bg-emerald-950/60 border-emerald-400/50 text-emerald-200'
                              }`}
                            >
                              {item.source === 'builtin'
                                ? '官方内置'
                                : item.source === 'local'
                                  ? '本地试用'
                                  : '社区共享'}
                            </span>
                          </div>

                          {/* Lazy-safe 4-Tile Thumbnail Area */}
                          {(() => {
                            const thumbUrl =
                              item.id === 'classic'
                                ? renderClassicPreviewStrip(customBackColor)
                                : tileThemeManager.getThumbnailIfReady(item.id);
                            return (
                              <div
                                className="h-[84px] rounded-lg border border-white/15 overflow-hidden flex items-center justify-center px-2 relative"
                                style={{
                                  background: `linear-gradient(135deg, ${item.swatch}30, #061022 65%, ${item.swatchSecondary}28)`,
                                }}
                              >
                                {thumbUrl ? (
                                  <img
                                    src={thumbUrl}
                                    alt={`${item.name} 预览缩略图`}
                                    loading="lazy"
                                    className="h-[74px] w-auto max-w-full object-contain drop-shadow-[0_4px_8px_rgba(0,0,0,0.45)]"
                                  />
                                ) : (
                                  <div className="flex items-center gap-1.5">
                                    {[
                                      { ch: '萬', fg: item.swatch },
                                      { ch: '筒', fg: item.swatchSecondary },
                                      { ch: '中', fg: '#dc2626' },
                                    ].map((t, idx) => (
                                      <div
                                        key={idx}
                                        className="w-11 h-[60px] rounded-[5px] border border-white/35 shadow flex items-center justify-center font-black text-base"
                                        style={{
                                          backgroundColor: item.bodyColor,
                                          color: t.fg,
                                          fontFamily: '"KaiTi", "STKaiti", serif',
                                        }}
                                      >
                                        {t.ch}
                                      </div>
                                    ))}
                                    <div
                                      className="w-11 h-[60px] rounded-[5px] border border-white/40 shadow flex items-center justify-center text-[10px] font-bold text-white/90"
                                      style={{
                                        background: `linear-gradient(155deg, ${item.backColor ?? item.swatch}, #081224)`,
                                      }}
                                    >
                                      {item.shortName.slice(0, 2)}
                                    </div>
                                  </div>
                                )}
                              </div>
                            );
                          })()}

                          <p className="text-[11px] text-[#b8cef0] leading-relaxed line-clamp-2 min-h-[32px]">
                            {item.description}
                          </p>

                          <div className="flex items-center gap-1.5 flex-wrap text-[10px] text-[#8eaad6]">
                            <span className="px-1.5 py-0.5 rounded bg-[#071226] border border-[#243d6b]">
                              特效：{vfxLabelMap.get(item.vfxPreset) ?? '经典光晕'}
                            </span>
                            <span className="px-1.5 py-0.5 rounded bg-[#071226] border border-[#243d6b]">
                              音效：{sfxLabelMap.get(item.sfxPreset) ?? '清脆骨牌'}
                            </span>
                            {isReady && item.id !== 'classic' && (
                              <span className="px-1.5 py-0.5 rounded bg-emerald-950/50 border border-emerald-500/30 text-emerald-300">
                                已缓存本地
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Actions */}
                        <div className="flex items-center gap-1.5 pt-1">
                          <button
                            type="button"
                            disabled={isLoading || isBusy}
                            onClick={() => void handleSelectTheme(item)}
                            className={`flex-1 px-3 py-1.5 rounded-lg text-xs font-extrabold transition-all inline-flex items-center justify-center gap-1.5 ${
                              isActive
                                ? 'bg-emerald-600/90 text-white border border-emerald-400/60'
                                : 'ms-btn-gold'
                            }`}
                          >
                            {isLoading ? (
                              <>
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                <span>加载中...</span>
                              </>
                            ) : isActive ? (
                              <>
                                <Check className="w-3.5 h-3.5" />
                                <span>使用中</span>
                              </>
                            ) : (
                              <span>选用此风格</span>
                            )}
                          </button>

                          {item.source === 'local' && !offlineMode && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handlePublishLocalDraft(item)}
                              title="发布到服务器主题库，让所有玩家都能选用"
                              className="px-2.5 py-1.5 rounded-lg bg-[#16366b] hover:bg-[#1e498f] border border-[#5f96e8]/50 text-[#d8e9ff] text-[11px] font-bold inline-flex items-center gap-1"
                            >
                              {isBusy ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <CloudUpload className="w-3.5 h-3.5" />
                              )}
                              <span>发布</span>
                            </button>
                          )}

                          {(item.canDelete || item.source === 'local') &&
                            item.source !== 'builtin' &&
                            (confirmDeleteId === item.id ? (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleDeleteTheme(item)}
                                className="px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-bold"
                              >
                                确认删
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => setConfirmDeleteId(item.id)}
                                title={
                                  item.source === 'local'
                                    ? '删除此本地试用主题'
                                    : '从服务器主题库删除（上传者/房主可用）'
                                }
                                className="p-1.5 rounded-lg bg-[#0d1d3d] hover:bg-rose-950/70 border border-[#2c477a] hover:border-rose-400/50 text-[#8faad6] hover:text-rose-300"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          ) : (
            /* ==================== Tab 2: AI Creator & Upload Studio ==================== */
            <div className="space-y-4">
              {/* Step 1: Copy AI Prompt */}
              <div className="p-4 rounded-xl ms-card space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="w-6 h-6 rounded-full bg-[#f2cb74] text-[#1c1203] text-xs font-black flex items-center justify-center">
                      1
                    </span>
                    <span className="text-sm font-extrabold text-[#fff4d4]">
                      生成并复制 AI 主题创作提示词
                    </span>
                  </div>
                  <span className="text-[11px] text-[#9eb9e2]">
                    喂给 ChatGPT / Claude / Gemini / DeepSeek 即可一键产出完整主题
                  </span>
                </div>

                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={ideaInput}
                    onChange={(e) => setIdeaInput(e.target.value)}
                    placeholder="输入你想创作的主题灵感，例如：水墨大熊猫、赛博朋克霓虹、敦煌飞天..."
                    className="flex-1 px-3 py-2 rounded-xl bg-[#071228] border border-[#2f4c82] text-xs text-[#fff4d4] placeholder-[#6c88b8] focus:outline-none focus:border-[#f2cb74]"
                  />
                  <button
                    type="button"
                    onClick={() => void handleCopyPrompt()}
                    className="px-4 py-2 rounded-xl ms-btn-gold text-xs font-extrabold inline-flex items-center justify-center gap-1.5 shrink-0"
                  >
                    {copiedPrompt ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                    <span>{copiedPrompt ? '已复制提示词！' : '一键复制 AI 提示词'}</span>
                  </button>
                </div>

                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-[11px] text-[#8ba8d6]">灵感示例：</span>
                  {IDEA_CHIPS.map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => setIdeaInput(chip)}
                      className="px-2 py-0.5 rounded-full text-[11px] bg-[#0b1b3a] hover:bg-[#17346b] border border-[#2f4b80] text-[#bfd6f7] transition-colors"
                    >
                      {chip}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setShowPromptPreview((v) => !v)}
                    className="ml-auto text-[11px] text-[#f2cb74] hover:underline inline-flex items-center gap-0.5"
                  >
                    <span>{showPromptPreview ? '收起提示词原文' : '查看提示词原文'}</span>
                    {showPromptPreview ? (
                      <ChevronUp className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>

                {showPromptPreview && (
                  <pre className="max-h-56 overflow-y-auto p-3 rounded-xl bg-[#050c1c] border border-[#263f6e] text-[11px] leading-relaxed text-[#bdd3f5] whitespace-pre-wrap font-mono">
                    {promptText}
                  </pre>
                )}
              </div>

              {/* Step 2: Import / Paste */}
              <div className="p-4 rounded-xl ms-card space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="w-6 h-6 rounded-full bg-[#f2cb74] text-[#1c1203] text-xs font-black flex items-center justify-center">
                      2
                    </span>
                    <span className="text-sm font-extrabold text-[#fff4d4]">
                      直接粘贴 AI 回复，或上传标准主题文件（.json / .zip）
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".json,.zip,application/json,application/zip"
                      className="hidden"
                      onChange={(e) => void handleFileSelected(e.target.files?.[0] ?? null)}
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="px-3 py-1.5 rounded-lg bg-[#143062] hover:bg-[#1c4185] border border-[#5487d9]/50 text-xs font-bold text-[#e2eeff] inline-flex items-center gap-1.5"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>选择 .json / .zip 文件</span>
                    </button>
                  </div>
                </div>

                {uploadedZipFile ? (
                  <div className="p-3 rounded-xl bg-[#07142d] border border-emerald-400/40 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs text-emerald-200">
                      <FileArchive className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span className="font-bold">{uploadedZipFile.name}</span>
                      <span className="text-[11px] text-[#9eb9e2]">
                        ({formatBytes(uploadedZipFile.size)})
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setUploadedZipFile(null);
                        setPreviewResult(null);
                      }}
                      className="text-[11px] text-rose-300 hover:underline"
                    >
                      清除重选
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <textarea
                      rows={5}
                      value={pastedJson}
                      onChange={(e) => setPastedJson(e.target.value)}
                      placeholder="把 AI 返回的整段回复（包含 ```json ... ``` 也没关系，会自动提取）直接粘贴到这里，然后点击「解析并实时预览」..."
                      className="w-full p-3 rounded-xl bg-[#061024] border border-[#2c477a] text-xs font-mono text-[#d4e5ff] placeholder-[#5e7aa8] focus:outline-none focus:border-[#f2cb74]"
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] text-[#8ca8d4]">
                        支持单文件矢量 JSON（≤1.5MB）及含 manifest.json + PNG/WebP/SVG 的 ZIP 包（≤8MB，单图 ≤1024×1024）
                      </span>
                      <button
                        type="button"
                        disabled={parsing || !pastedJson.trim()}
                        onClick={() => void handleParsePastedJson()}
                        className="px-4 py-1.5 rounded-lg ms-btn-navy border border-[#f2cb74]/50 text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
                      >
                        {parsing ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Eye className="w-3.5 h-3.5 text-[#f2cb74]" />
                        )}
                        <span>解析并实时预览</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Step 3 & 4: Diagnostic Report + Sandbox Preview + Publish */}
              {previewResult && (
                <div className="p-4 rounded-xl ms-card space-y-3.5">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2">
                      <span className="w-6 h-6 rounded-full bg-[#f2cb74] text-[#1c1203] text-xs font-black flex items-center justify-center">
                        3
                      </span>
                      <span className="text-sm font-extrabold text-[#fff4d4]">
                        {previewResult.ok ? '本地校验通过 · 牌面实时预览' : '校验未通过 · 请按以下提示修复'}
                      </span>
                    </div>
                  </div>

                  {/* Errors + Fix Prompt Helper */}
                  {!previewResult.ok && previewResult.errors.length > 0 && (
                    <div className="p-3.5 rounded-xl bg-rose-950/55 border border-rose-400/45 space-y-2.5">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-rose-200">
                        <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                        <span>发现 {previewResult.errors.length} 处格式或安全问题：</span>
                      </div>
                      <ul className="list-disc pl-5 space-y-1 text-xs text-rose-100/90">
                        {previewResult.errors.map((err, i) => (
                          <li key={i}>{err}</li>
                        ))}
                      </ul>
                      <button
                        type="button"
                        onClick={() => void handleCopyFixPrompt()}
                        className="px-3.5 py-1.5 rounded-lg bg-rose-500/90 hover:bg-rose-500 text-white text-xs font-bold inline-flex items-center gap-1.5"
                      >
                        {copiedFix ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copiedFix ? '已复制修复提示词！' : '一键复制「修复提示词」贴回给 AI'}</span>
                      </button>
                    </div>
                  )}

                  {/* Warnings (non-blocking) */}
                  {previewResult.warnings.length > 0 && (
                    <div className="p-3 rounded-xl bg-amber-950/45 border border-amber-400/40 space-y-1">
                      <div className="text-[11px] font-bold text-amber-200">友好提示（引擎已自动兜底，不影响使用）：</div>
                      <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-amber-100/85">
                        {previewResult.warnings.map((w, i) => (
                          <li key={i}>{w}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* Live Tile Showcase & Publish Buttons */}
                  {previewResult.ok && previewResult.manifest && (
                    <>
                      <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-[#071329] border border-[#294478]">
                        <div className="flex items-center gap-2.5">
                          <span
                            className="w-7 h-7 rounded-full border border-white/50 shadow"
                            style={{
                              background: `linear-gradient(135deg, ${previewResult.manifest.meta.swatch} 50%, ${previewResult.manifest.meta.swatchSecondary} 50%)`,
                            }}
                          />
                          <div>
                            <div className="text-sm font-extrabold text-[#fff4d4]">
                              {previewResult.manifest.meta.name}
                              <span className="ml-2 text-xs font-normal text-[#9eb9e2]">
                                ({previewResult.manifest.meta.shortName})
                              </span>
                            </div>
                            <div className="text-[11px] text-[#9eb9e2]">
                              {previewResult.manifest.meta.description}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 text-[10px] text-[#b4cbed]">
                          <span className="px-2 py-0.5 rounded bg-[#10254b]">
                            元件 {previewResult.stats?.motifCount ?? 0} 个
                          </span>
                          <span className="px-2 py-0.5 rounded bg-[#10254b]">
                            单牌覆盖 {previewResult.stats?.overrideCount ?? 0} 张
                          </span>
                          <span className="px-2 py-0.5 rounded bg-[#10254b]">
                            特效：
                            {previewResult.manifest.vfx
                              ? 'AI 原创 3D'
                              : vfxLabelMap.get(previewResult.manifest.meta.vfxPreset)}
                          </span>
                        </div>
                      </div>

                      {/* Read-Only Live 3D VFX & SFX Preview of what AI designed (zero manual dropdowns!) */}
                      {previewResult.renderer && (
                        <VfxPreviewCanvas
                          manifest={previewResult.manifest}
                          renderer={previewResult.renderer}
                          images={previewResult.images}
                        />
                      )}

                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-[#f3d68f]">
                            实时渲染预览（{showAllPreviewTiles ? '全部 42 张 + 牌背' : '核心代表牌 11 张 + 牌背'}）
                          </span>
                          <button
                            type="button"
                            onClick={() => setShowAllPreviewTiles((v) => !v)}
                            className="text-[11px] text-[#8bc2ff] hover:underline"
                          >
                            {showAllPreviewTiles ? '收起为代表牌' : '展开查看全部 42 张牌'}
                          </button>
                        </div>

                        <div className="grid grid-cols-4 sm:grid-cols-6 md:grid-cols-8 lg:grid-cols-12 gap-2 p-3 rounded-xl bg-[#050d1e]/90 border border-[#243d6b]">
                          {previewTilesData.map((t) => (
                            <div key={String(t.kind)} className="flex flex-col items-center gap-1">
                              <img
                                src={t.url}
                                alt={t.label}
                                className="w-12 h-16 rounded-[5px] border border-white/25 shadow-md object-cover"
                              />
                              <span className="text-[10px] text-[#9eb9e2] truncate max-w-full">
                                {t.label}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* Final Step Buttons */}
                      <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-[#d4a955]/25">
                        <button
                          type="button"
                          disabled={publishing}
                          onClick={() => void handleSaveLocalTrial()}
                          className="px-4 py-2 rounded-xl ms-btn-navy border border-[#d4a955]/45 text-xs font-bold inline-flex items-center gap-1.5"
                        >
                          <HardDrive className="w-3.5 h-3.5 text-[#f2cb74]" />
                          <span>先本地试用（仅自己可见）</span>
                        </button>

                        <button
                          type="button"
                          disabled={publishing || offlineMode}
                          title={offlineMode ? '离线单机模式无法发布到服务器' : '上传后所有人都能在主题库选择'}
                          onClick={() => void handlePublishToServer()}
                          className="px-5 py-2 rounded-xl ms-btn-gold text-xs font-extrabold inline-flex items-center gap-1.5 disabled:opacity-50"
                        >
                          {publishing ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <CloudUpload className="w-4 h-4" />
                          )}
                          <span>
                            {offlineMode
                              ? '联机后可发布到服务器'
                              : '发布到服务器主题库（全员可选）'}
                          </span>
                        </button>
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
