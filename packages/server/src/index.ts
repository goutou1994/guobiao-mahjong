import cors from 'cors';
import express from 'express';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Server } from 'socket.io';
import type {
  MatchLength,
  PlayerActionPayload,
  RoomConfig,
  ScoringMode,
  TileThemeId,
} from '@mahjong/shared';
import { MahjongGameEngine } from './gameEngine.js';
import { InviteGate, loadInviteGateState, saveInviteGateState } from './inviteGate.js';
import { MAX_ZIP_UPLOAD_BYTES, ThemeLibrary } from './themeLibrary.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function parseCliAndEnvConfig(): {
  host: string;
  port: number;
  gmMode: boolean;
  inviteEnabled: boolean;
  inviteSecret?: string;
  inviteStateFile?: string;
  runtimeInfoFile?: string;
  themesDir: string;
  inviteTtlMinutes?: number;
  inviteSessionHours?: number;
  maxInvites?: number;
  publicUrl?: string;
  roomConfig: Partial<RoomConfig>;
} {
  const args = process.argv.slice(2);
  const getArg = (flag: string): string | undefined => {
    const idx = args.indexOf(flag);
    if (idx >= 0 && idx + 1 < args.length) return args[idx + 1];
    const eq = args.find((a) => a.startsWith(`${flag}=`));
    if (eq) return eq.slice(flag.length + 1);
    return undefined;
  };

  const hostRaw = (getArg('--host') ?? process.env.HOST ?? '0.0.0.0').trim();
  const host = hostRaw || '0.0.0.0';
  const rawPort = Number(getArg('--port') ?? process.env.PORT ?? 3000);
  const port = Number.isInteger(rawPort) && rawPort > 0 && rawPort <= 65535 ? rawPort : 3000;
  const gmMode =
    args.includes('--gm') ||
    args.includes('-gm') ||
    process.env.GM_MODE === 'true' ||
    process.env.GM === '1' ||
    process.env.GM === 'true';

  const inviteSecret = (getArg('--invite-secret') ?? process.env.INVITE_SECRET)?.trim() || undefined;
  const inviteStateFileRaw = (getArg('--invite-state-file') ?? process.env.INVITE_STATE_FILE)?.trim();
  const inviteStateFile = inviteStateFileRaw ? path.resolve(inviteStateFileRaw) : undefined;
  const runtimeInfoFileRaw = (getArg('--runtime-info-file') ?? process.env.RUNTIME_INFO_FILE)?.trim();
  const runtimeInfoFile = runtimeInfoFileRaw ? path.resolve(runtimeInfoFileRaw) : undefined;
  const themesDirRaw = (getArg('--themes-dir') ?? process.env.THEMES_DIR)?.trim();
  const themesDir = themesDirRaw
    ? path.resolve(themesDirRaw)
    : path.resolve(__dirname, '../../../data/themes');
  const inviteEnabled =
    args.includes('--invite') ||
    process.env.INVITE_MODE === 'true' ||
    process.env.INVITE_MODE === '1' ||
    Boolean(inviteSecret);
  const inviteTtlRaw = getArg('--invite-ttl') ?? process.env.INVITE_TTL_MINUTES;
  const inviteSessionHoursRaw = getArg('--session-hours') ?? process.env.INVITE_SESSION_HOURS;
  const maxInvitesRaw = getArg('--max-invites') ?? process.env.MAX_INVITES;
  const publicUrlRaw = (getArg('--public-url') ?? process.env.PUBLIC_URL)?.trim();
  const publicUrl = publicUrlRaw ? publicUrlRaw.replace(/\/+$/, '') : undefined;

  const turnTimeoutRaw = getArg('--turn-timeout') ?? process.env.TURN_TIMEOUT;
  const claimTimeoutRaw = getArg('--claim-timeout') ?? process.env.CLAIM_TIMEOUT;
  const offlineGraceRaw = getArg('--offline-grace') ?? process.env.OFFLINE_GRACE;
  const scoringRaw = getArg('--scoring') ?? process.env.SCORING_MODE;
  const matchLengthRaw = getArg('--match-length') ?? process.env.MATCH_LENGTH;
  const noFlowers = args.includes('--no-flowers') || process.env.ENABLE_FLOWERS === 'false';

  const roomConfig: Partial<RoomConfig> = {};
  const parseCliInt = (raw: string, min: number, max: number, fallback: number): number => {
    const n = Math.floor(Number(raw));
    return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
  };
  if (turnTimeoutRaw !== undefined) roomConfig.turnTimeoutSec = parseCliInt(turnTimeoutRaw, 0, 300, 0);
  if (claimTimeoutRaw !== undefined) roomConfig.claimTimeoutSec = parseCliInt(claimTimeoutRaw, 0, 120, 30);
  if (offlineGraceRaw !== undefined) roomConfig.offlineGraceSec = parseCliInt(offlineGraceRaw, 5, 180, 20);
  if (scoringRaw === 'mcr' || scoringRaw === 'simple') roomConfig.scoringMode = scoringRaw as ScoringMode;
  if (matchLengthRaw === 'single' || matchLengthRaw === 'round' || matchLengthRaw === 'full') {
    roomConfig.matchLength = matchLengthRaw as MatchLength;
  }
  if (noFlowers) roomConfig.enableFlowers = false;

  const inviteTtlMinutes =
    inviteTtlRaw !== undefined ? parseCliInt(inviteTtlRaw, 0, 43200, 720) : undefined;
  const inviteSessionHours =
    inviteSessionHoursRaw !== undefined ? parseCliInt(inviteSessionHoursRaw, 0, 87600, 0) : undefined;
  const maxInvites =
    maxInvitesRaw !== undefined ? parseCliInt(maxInvitesRaw, 0, 500, 0) : undefined;

  return {
    host,
    port,
    gmMode,
    inviteEnabled,
    inviteSecret,
    inviteStateFile,
    runtimeInfoFile,
    themesDir,
    inviteTtlMinutes,
    inviteSessionHours,
    maxInvites,
    publicUrl,
    roomConfig,
  };
}

function getLocalAddresses(port: number, bindHost: string): string[] {
  const urls: string[] = [`http://localhost:${port}`];
  if (bindHost === '127.0.0.1' || bindHost === 'localhost' || bindHost === '::1') {
    return urls;
  }
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] ?? []) {
      if (net.family === 'IPv4' && !net.internal) {
        urls.push(`http://${net.address}:${port}`);
      }
    }
  }
  return urls;
}

const {
  host,
  port,
  gmMode,
  inviteEnabled,
  inviteSecret,
  inviteStateFile,
  runtimeInfoFile,
  themesDir,
  inviteTtlMinutes,
  inviteSessionHours,
  maxInvites,
  publicUrl,
  roomConfig,
} = parseCliAndEnvConfig();
const themeLibrary = new ThemeLibrary({ themesDir });
const engine = new MahjongGameEngine(roomConfig);
engine.tileThemeValidator = (id) => themeLibrary.hasTheme(id);
engine.gmMode = gmMode;
const addresses = getLocalAddresses(port, host);
engine.serverAddresses = addresses;

const persistedInviteState =
  inviteEnabled && inviteStateFile ? loadInviteGateState(inviteStateFile) : null;
const reusingPersistedToken =
  Boolean(persistedInviteState) &&
  (!inviteSecret || inviteSecret === persistedInviteState?.inviteToken);

const inviteGate = new InviteGate({
  enabled: inviteEnabled,
  secret: inviteSecret ?? persistedInviteState?.inviteToken,
  signingKey: persistedInviteState?.signingKey,
  persistedCreatedAt: reusingPersistedToken ? persistedInviteState?.createdAt : undefined,
  persistedExpiresAt: reusingPersistedToken ? persistedInviteState?.expiresAt : undefined,
  ttlMinutes: inviteTtlMinutes,
  sessionHours: inviteSessionHours,
  maxActivations: maxInvites,
});

function persistInviteState(): void {
  if (!inviteGate.enabled || !inviteStateFile) return;
  try {
    saveInviteGateState(inviteStateFile, inviteGate.exportState());
  } catch (err) {
    console.error('[mahjong] 保存邀请密钥状态失败:', err);
  }
}

const serverStartedAt = Date.now();
function writeRuntimeInfo(): void {
  if (!runtimeInfoFile) return;
  try {
    const dir = path.dirname(runtimeInfoFile);
    fs.mkdirSync(dir, { recursive: true });
    const invitePath = inviteGate.enabled ? inviteGate.getInvitePath() : null;
    const inviteUrls = inviteGate.enabled
      ? publicUrl
        ? [`${publicUrl}${invitePath}`]
        : addresses.map((url) => `${url}${invitePath}`)
      : [];
    const payload = {
      pid: process.pid,
      startedAt: serverStartedAt,
      updatedAt: Date.now(),
      host,
      port,
      addresses,
      publicUrl: publicUrl ?? null,
      inviteEnabled: inviteGate.enabled,
      inviteToken: inviteGate.enabled ? inviteGate.getInviteToken() : null,
      invitePath,
      inviteUrls,
      ttlMinutes: inviteGate.ttlMinutes,
      sessionHours: inviteGate.sessionHours,
      expiresAt: inviteGate.getExpiresAt(),
      maxActivations: inviteGate.maxActivations,
      gmMode,
      config: engine.config,
    };
    const tmpPath = `${runtimeInfoFile}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmpPath, `${JSON.stringify(payload, null, 2)}\n`, {
      encoding: 'utf8',
      mode: 0o600,
    });
    try {
      fs.chmodSync(tmpPath, 0o600);
    } catch {
      // ignore on platforms without POSIX chmod
    }
    fs.renameSync(tmpPath, runtimeInfoFile);
  } catch (err) {
    console.error('[mahjong] 写入运行时状态文件失败:', err);
  }
}

persistInviteState();

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
if (!inviteGate.enabled) {
  app.use(cors());
}
app.use(inviteGate.createHttpMiddleware());

const getRequesterInfo = (req: express.Request): { token: string | null; isHost: boolean } => {
  const raw = req.header('x-session-token');
  const token = typeof raw === 'string' && raw.trim().length > 0 && raw.length <= 128 ? raw.trim() : null;
  if (!token) return { token: null, isHost: false };
  const seat = engine.findSeatByToken(token);
  const isHost = seat !== null && Boolean(engine.players[seat]?.isHost);
  return { token, isHost };
};

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, phase: engine.phase, addresses });
});

// ===================== Tile Theme Library APIs =====================

app.get('/api/themes', (req, res) => {
  const { token, isHost } = getRequesterInfo(req);
  res.setHeader('Cache-Control', 'no-store');
  res.json({ themes: themeLibrary.listCatalog(token, isHost) });
});

app.get('/api/themes/:id/bundle', (req, res) => {
  const bundle = themeLibrary.getBundle(req.params.id);
  if (!bundle) {
    res.status(404).json({ ok: false, error: '未找到该主题资源包。' });
    return;
  }
  const etag = `"${bundle.catalog.contentHash}"`;
  res.setHeader('ETag', etag);
  if (req.query.v === bundle.catalog.contentHash) {
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  } else {
    res.setHeader('Cache-Control', 'public, max-age=300');
  }
  if (req.header('if-none-match') === etag) {
    res.status(304).end();
    return;
  }
  res.json(bundle);
});

app.get('/api/themes/:id/preview', (req, res) => {
  const resolved = themeLibrary.resolvePreviewPath(req.params.id);
  if (!resolved) {
    res.status(404).end();
    return;
  }
  res.setHeader('Content-Type', resolved.contentType);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  res.sendFile(resolved.filePath);
});

app.get('/api/themes/:id/assets/*', (req, res) => {
  const wildcard = (req.params as unknown as Record<string, string | string[]>)[0];
  const relPath = Array.isArray(wildcard) ? wildcard.join('/') : (wildcard ?? '');
  const resolved = themeLibrary.resolveAssetPath(req.params.id, relPath);
  if (!resolved) {
    res.status(404).end();
    return;
  }
  res.setHeader('Content-Type', resolved.contentType);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (resolved.isSvg) {
    res.setHeader('Content-Security-Policy', "sandbox; default-src 'none'; style-src 'unsafe-inline'");
  }
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  res.sendFile(resolved.filePath);
});

app.post('/api/themes/upload-json', express.json({ limit: '2mb' }), (req, res) => {
  const { token } = getRequesterInfo(req);
  const body = req.body as {
    rawJson?: unknown;
    manifest?: unknown;
    previewDataUrl?: string | null;
  } | null;

  const payload = body && typeof body === 'object' && ('rawJson' in body || 'manifest' in body)
    ? (body.rawJson ?? body.manifest)
    : body;

  const result = themeLibrary.uploadJsonTheme({
    rawJson: payload,
    previewDataUrl: body && typeof body === 'object' ? body.previewDataUrl : null,
    uploaderToken: token,
    clientIp: req.ip,
  });

  if (!result.ok) {
    res.status(result.statusCode ?? 400).json({
      ok: false,
      errors: result.errors ?? ['上传失败。'],
      warnings: result.warnings ?? [],
    });
    return;
  }

  io.emit('themes:updated', { action: 'added', themeId: result.item!.id });
  res.status(201).json({ ok: true, item: result.item, warnings: result.warnings ?? [] });
});

app.post(
  '/api/themes/upload-zip',
  express.raw({
    type: ['application/zip', 'application/x-zip-compressed', 'application/octet-stream'],
    limit: MAX_ZIP_UPLOAD_BYTES + 1024,
  }),
  (req, res) => {
    if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
      res.status(400).json({ ok: false, errors: ['未收到有效的 ZIP 文件内容。'] });
      return;
    }
    const { token } = getRequesterInfo(req);
    const result = themeLibrary.uploadZipTheme({
      zipBuffer: req.body,
      uploaderToken: token,
      clientIp: req.ip,
    });

    if (!result.ok) {
      res.status(result.statusCode ?? 400).json({
        ok: false,
        errors: result.errors ?? ['ZIP 上传失败。'],
        warnings: result.warnings ?? [],
      });
      return;
    }

    io.emit('themes:updated', { action: 'added', themeId: result.item!.id });
    res.status(201).json({ ok: true, item: result.item, warnings: result.warnings ?? [] });
  }
);

app.put('/api/themes/:id/preview', express.json({ limit: '320kb' }), (req, res) => {
  const { token, isHost } = getRequesterInfo(req);
  const previewDataUrl = typeof req.body?.previewDataUrl === 'string' ? req.body.previewDataUrl : '';
  const result = themeLibrary.setThemePreview(req.params.id, previewDataUrl, token, isHost);
  if (!result.ok) {
    res.status(result.statusCode ?? 400).json({ ok: false, error: result.error });
    return;
  }
  io.emit('themes:updated', { action: 'updated', themeId: req.params.id });
  res.json({ ok: true, previewUrl: result.previewUrl });
});

app.delete('/api/themes/:id', (req, res) => {
  const { token, isHost } = getRequesterInfo(req);
  const id = req.params.id;
  const result = themeLibrary.deleteTheme(id, token, isHost);
  if (!result.ok) {
    res.status(result.statusCode ?? 400).json({ ok: false, error: result.error ?? '删除失败。' });
    return;
  }

  const affected = engine.resetDeletedTileTheme(id);
  io.emit('themes:updated', { action: 'deleted', themeId: id });
  if (affected) {
    broadcastState();
  }
  res.json({ ok: true });
});

app.use(express.json());

// Serve built client static files in production (single-port LAN / public invite mode)
const clientDistDir = path.resolve(__dirname, '../../client/dist');
if (fs.existsSync(clientDistDir)) {
  // Disable automatic index.html serving so we can enforce Cache-Control: no-store on HTML
  // (prevents Safari from serving a stale cached page after server restart or invite rotation)
  app.use(
    express.static(clientDistDir, {
      index: false,
      setHeaders: (res, filePath) => {
        if (filePath.endsWith(`${path.sep}sw.js`) || filePath.endsWith('/sw.js')) {
          res.setHeader('Cache-Control', 'no-cache');
          res.setHeader('Service-Worker-Allowed', '/');
        } else if (filePath.endsWith('.webmanifest')) {
          res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
          res.setHeader('Cache-Control', 'no-cache');
        }
      },
    })
  );
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/socket.io') || req.path.startsWith('/api')) return next();
    res.setHeader('Cache-Control', 'no-store');
    res.sendFile(path.join(clientDistDir, 'index.html'));
  });
}

const httpServer = http.createServer(app);
const io = new Server(httpServer, {
  ...(inviteGate.enabled ? {} : { cors: { origin: '*' } }),
  allowRequest: inviteGate.createEngineAllowRequest(),
  pingInterval: 10000,
  pingTimeout: 10000,
});
io.use(inviteGate.createSocketMiddleware());

const socketToToken = new Map<string, string>();
const offlineTimers = new Map<string, NodeJS.Timeout>();
let deadlineTimer: NodeJS.Timeout | null = null;
let autoActionTimer: NodeJS.Timeout | null = null;
let scheduledAutoKey: string | null = null;

function clearOfflineTimer(token: string): void {
  const prev = offlineTimers.get(token);
  if (prev) {
    clearTimeout(prev);
    offlineTimers.delete(token);
  }
}

function clearAllOfflineTimers(): void {
  for (const timer of offlineTimers.values()) {
    clearTimeout(timer);
  }
  offlineTimers.clear();
}

function scheduleOfflineTimer(token: string): void {
  clearOfflineTimer(token);
  const graceMs = engine.config.offlineGraceSec * 1000;
  const timer = setTimeout(() => {
    offlineTimers.delete(token);
    const curSeat = engine.findSeatByToken(token);
    if (curSeat === null) return;
    const p = engine.players[curSeat];
    if (!p || p.connected) return;
    if (engine.phase === 'lobby') {
      // Prevent lobby deadlock if host went offline while other connected humans are waiting
      if (engine.transferHostIfOffline()) {
        broadcastState();
      }
      return;
    }
    let changed = false;
    if (!p.autoPlay) {
      p.autoPlay = true;
      changed = true;
    }
    if (engine.transferHostIfOffline()) {
      changed = true;
    }
    // Settlement abandoned with no connected human left (e.g. solo host + 3 bots
    // left between rounds or at match end): fall back to lobby so the room never deadlocks.
    if (engine.resetAbandonedSettlementToLobby()) {
      clearAllOfflineTimers();
      broadcastState();
      return;
    }
    if (changed) {
      broadcastState();
    }
  }, graceMs);
  offlineTimers.set(token, timer);
}

function buildStateViewForSeat(seat: number | null) {
  const view = engine.getStateViewForSeat(seat);
  if (inviteGate.enabled) {
    const isHost = seat !== null && Boolean(engine.players[seat]?.isHost);
    view.inviteGate = inviteGate.getViewForClient(isHost);
  }
  return view;
}

function broadcastState(): void {
  for (const [, socket] of io.sockets.sockets) {
    const token = socketToToken.get(socket.id);
    const seat = token ? engine.findSeatByToken(token) : null;
    socket.emit('game:state', buildStateViewForSeat(seat));
  }
  scheduleTimers();
}

inviteGate.setOnActivation((event) => {
  const cap =
    event.maxActivations > 0
      ? `${event.activationsUsed}/${event.maxActivations}`
      : `${event.activationsUsed}`;
  console.log(
    `[mahjong] 邀请门禁已激活新设备 (${cap}) | IP: ${event.ip} | UA: ${event.userAgent}`
  );
  broadcastState();
});

function scheduleTimers(): void {
  if (deadlineTimer) {
    clearTimeout(deadlineTimer);
    deadlineTimer = null;
  }

  // Schedule turn/claim timeout
  if (engine.turnDeadline !== null) {
    const delay = Math.max(50, engine.turnDeadline - Date.now());
    deadlineTimer = setTimeout(() => {
      deadlineTimer = null;
      try {
        if (engine.executeTimeout()) {
          broadcastState();
        }
      } catch (err) {
        console.error('[mahjong] executeTimeout error:', err);
      }
    }, delay);
  }

  // Schedule bots & hosted autoPlay actions with natural readable pacing
  const pendingAuto = engine.getPendingAutomatedSeats();
  if (pendingAuto.length === 0) {
    if (autoActionTimer) {
      clearTimeout(autoActionTimer);
      autoActionTimer = null;
      scheduledAutoKey = null;
    }
    return;
  }

  const first = pendingAuto[0];
  const nextKey = `${engine.phase}:${engine.lastEvent?.seq ?? 0}:${first.seat}:${first.kind}`;
  // Avoid resetting an already-scheduled bot/autoplay timer on unrelated cosmetic updates
  if (autoActionTimer && scheduledAutoKey === nextKey) {
    return;
  }

  if (autoActionTimer) {
    clearTimeout(autoActionTimer);
    autoActionTimer = null;
  }

  scheduledAutoKey = nextKey;
  const isRoundOpening = engine.lastEvent?.type === 'round_start';
  const delayMs = isRoundOpening ? 3350 : first.kind === 'bot' ? 680 : 480;
  autoActionTimer = setTimeout(() => {
    autoActionTimer = null;
    scheduledAutoKey = null;
    try {
      let ok =
        first.kind === 'bot'
          ? engine.executeBotForSeat(first.seat)
          : engine.executeAutoPlayForSeat(first.seat);
      // Safe fallback so a bot/autoplay seat can never deadlock the room
      if (!ok) {
        if (engine.phase === 'waiting_claims') {
          ok = engine.handleAction(first.seat, { type: 'pass' }).ok;
        } else if (engine.phase === 'playing_turn' && engine.currentTurnSeat === first.seat) {
          ok = engine.executeTimeout();
        }
      }
      if (ok) {
        broadcastState();
      } else {
        scheduleTimers();
      }
    } catch (err) {
      console.error('[mahjong] automated action error:', err);
      try {
        if (engine.phase === 'waiting_claims') {
          engine.handleAction(first.seat, { type: 'pass' });
          broadcastState();
        } else if (engine.phase === 'playing_turn' && engine.currentTurnSeat === first.seat) {
          if (engine.executeTimeout()) broadcastState();
        }
      } catch (fallbackErr) {
        console.error('[mahjong] automated fallback error:', fallbackErr);
      }
    }
  }, delayMs);
}

io.on('connection', (socket) => {
  // Send initial spectator state
  socket.emit('game:state', buildStateViewForSeat(null));

  socket.on(
    'room:join',
    (payload: {
      token: string;
      name: string;
      avatar?: string | null;
      tileTheme?: TileThemeId | null;
      customBackColor?: string | null;
    }) => {
      if (
        !payload ||
        typeof payload !== 'object' ||
        typeof payload.token !== 'string' ||
        payload.token.trim().length === 0 ||
        payload.token.length > 128
      ) {
        socket.emit('room:error', '无效的会话标识。');
        return;
      }

      const token = payload.token.trim();
      const prevToken = socketToToken.get(socket.id);
      const safeName = typeof payload.name === 'string' ? payload.name : '麻友';

      const res = engine.joinHuman(
        token,
        safeName || '麻友',
        payload.avatar,
        payload.tileTheme,
        payload.customBackColor
      );
      if (!res.ok) {
        socket.emit('room:error', res.error ?? '加入房间失败。');
        return;
      }

      // Only cancel offline timer & unbind stale sockets AFTER join succeeds
      clearOfflineTimer(token);

      for (const [sid, t] of socketToToken.entries()) {
        if (t === token && sid !== socket.id) {
          socketToToken.delete(sid);
          io.sockets.sockets
            .get(sid)
            ?.emit('room:error', '你的账号已在其他窗口重连，当前页面已切换为观战模式。');
        }
      }

      socketToToken.set(socket.id, token);
      // If this socket previously held a different seated token, cleanly disconnect/vacate that previous seat
      if (prevToken && prevToken !== token) {
        const stillBound = [...socketToToken.values()].includes(prevToken);
        if (!stillBound) {
          const prevSeat = engine.disconnectHuman(prevToken);
          if (prevSeat !== null && engine.phase !== 'lobby') {
            scheduleOfflineTimer(prevToken);
          }
        }
      }
      // If current host is offline and no offline timer is pending (e.g. timer fired before this human joined),
      // transfer host immediately or schedule transfer so lobby never deadlocks.
      const offlineHost = engine.players.find((p) => p && !p.isBot && p.isHost && !p.connected);
      if (offlineHost && !offlineTimers.has(offlineHost.token)) {
        if (!engine.transferHostIfOffline()) {
          scheduleOfflineTimer(offlineHost.token);
        }
      }
      broadcastState();
    }
  );

  socket.on(
    'room:takeover_bot',
    (payload: {
      token: string;
      name: string;
      seat?: number;
      avatar?: string | null;
      tileTheme?: TileThemeId | null;
      customBackColor?: string | null;
    }) => {
      if (
        !payload ||
        typeof payload !== 'object' ||
        typeof payload.token !== 'string' ||
        payload.token.trim().length === 0 ||
        payload.token.length > 128
      ) {
        socket.emit('room:error', '无效的会话标识。');
        return;
      }

      const token = payload.token.trim();
      const prevToken = socketToToken.get(socket.id);
      if (prevToken && prevToken !== token && engine.findSeatByToken(prevToken) !== null) {
        socket.emit('room:error', '你已在当前牌桌入座，无法再顶替其他 AI 座位。');
        return;
      }
      const safeName = typeof payload.name === 'string' ? payload.name : '麻友';
      const preferredSeat =
        typeof payload.seat === 'number' && Number.isInteger(payload.seat)
          ? payload.seat
          : undefined;

      const res = engine.takeOverBotSeat(
        token,
        safeName || '麻友',
        preferredSeat,
        payload.avatar,
        payload.tileTheme,
        payload.customBackColor
      );
      if (!res.ok) {
        socket.emit('room:error', res.error ?? '顶替 AI 入座失败。');
        return;
      }

      clearOfflineTimer(token);
      for (const [sid, t] of socketToToken.entries()) {
        if (t === token && sid !== socket.id) {
          socketToToken.delete(sid);
          io.sockets.sockets
            .get(sid)
            ?.emit('room:error', '你的账号已在其他窗口重连，当前页面已切换为观战模式。');
        }
      }

      socketToToken.set(socket.id, token);
      // If current host is offline and no offline timer is pending (e.g. timer fired while only bots remained),
      // transfer host immediately or schedule transfer so the match/lobby never deadlocks.
      const offlineHost = engine.players.find((p) => p && !p.isBot && p.isHost && !p.connected);
      if (offlineHost && !offlineTimers.has(offlineHost.token)) {
        if (!engine.transferHostIfOffline()) {
          scheduleOfflineTimer(offlineHost.token);
        }
      }
      if (res.replacedBotName) {
        console.log(
          `[mahjong] 观战玩家「${safeName.trim() || '麻友'}」顶替了座位 ${(res.seat ?? 0) + 1} 的 ${res.replacedBotName}`
        );
      }
      broadcastState();
    }
  );

  socket.on('room:update_avatar', (payload: { avatar: string | null }) => {
    const token = socketToToken.get(socket.id);
    if (!token) return;
    const res = engine.updateAvatar(token, payload?.avatar ?? null);
    if (!res.ok) socket.emit('room:error', res.error);
    else broadcastState();
  });

  socket.on('room:update_name', (payload: { name: string }) => {
    const token = socketToToken.get(socket.id);
    if (!token) return;
    const res = engine.updateName(token, payload?.name ?? '');
    if (!res.ok) socket.emit('room:error', res.error ?? '昵称更新失败。');
    else broadcastState();
  });

  socket.on(
    'room:update_tile_style',
    (payload: { tileTheme?: TileThemeId; customBackColor?: string }) => {
      const token = socketToToken.get(socket.id);
      if (!token) return;
      const res = engine.updateTileStyle(token, payload?.tileTheme, payload?.customBackColor);
      if (!res.ok) socket.emit('room:error', res.error);
      else broadcastState();
    }
  );

  socket.on('room:leave', () => {
    const token = socketToToken.get(socket.id);
    if (!token) return;
    if (engine.leaveSeatInLobby(token)) {
      clearOfflineTimer(token);
      socketToToken.delete(socket.id);
      broadcastState();
    }
  });

  socket.on('room:update_config', (patch: Partial<RoomConfig>) => {
    const token = socketToToken.get(socket.id);
    if (!token) return;
    const res = engine.updateConfig(token, patch);
    if (!res.ok) socket.emit('room:error', res.error);
    else broadcastState();
  });

  socket.on('room:add_bot', () => {
    const token = socketToToken.get(socket.id);
    if (!token) return;
    const res = engine.addBot(token);
    if (!res.ok) socket.emit('room:error', res.error);
    else broadcastState();
  });

  socket.on('room:remove_bot', (payload: { seat: number }) => {
    const token = socketToToken.get(socket.id);
    if (!token || !payload || typeof payload.seat !== 'number') return;
    const res = engine.removeBot(token, payload.seat);
    if (!res.ok) socket.emit('room:error', res.error);
    else broadcastState();
  });

  socket.on('room:kick_offline', (payload: { seat: number }) => {
    const token = socketToToken.get(socket.id);
    if (!token || !payload || typeof payload.seat !== 'number') return;
    const res = engine.kickOfflinePlayerInLobby(token, payload.seat);
    if (!res.ok) {
      socket.emit('room:error', res.error);
    } else {
      if (res.kickedToken) {
        clearOfflineTimer(res.kickedToken);
        for (const [sid, t] of socketToToken.entries()) {
          if (t === res.kickedToken) socketToToken.delete(sid);
        }
      }
      broadcastState();
    }
  });

  socket.on('room:start_game', () => {
    const token = socketToToken.get(socket.id);
    if (!token) return;
    const res = engine.startMatch(token);
    if (!res.ok) {
      socket.emit('room:error', res.error);
    } else {
      // Ensure any human who disconnected in lobby before match start enters autoPlay after grace period
      for (const p of engine.players) {
        if (p && !p.isBot && !p.connected && !p.autoPlay) {
          scheduleOfflineTimer(p.token);
        }
      }
      broadcastState();
    }
  });

  socket.on('room:next_round', () => {
    const token = socketToToken.get(socket.id);
    if (!token) return;
    const res = engine.startNextRound(token);
    if (!res.ok) {
      socket.emit('room:error', res.error);
    } else {
      // Ensure any offline human without autoPlay/timer enters autoPlay after grace period
      for (const p of engine.players) {
        if (p && !p.isBot && !p.connected && !p.autoPlay && !offlineTimers.has(p.token)) {
          scheduleOfflineTimer(p.token);
        }
      }
      broadcastState();
    }
  });

  socket.on('room:return_lobby', () => {
    const token = socketToToken.get(socket.id);
    if (!token) return;
    const res = engine.returnToLobby(token);
    if (!res.ok) {
      socket.emit('room:error', res.error);
    } else {
      clearAllOfflineTimers();
      broadcastState();
    }
  });

  socket.on('room:rotate_invite', () => {
    const token = socketToToken.get(socket.id);
    if (!token) return;
    if (!inviteGate.enabled) {
      socket.emit('room:error', '当前未开启邀请链接门禁模式。');
      return;
    }
    const seat = engine.findSeatByToken(token);
    if (seat === null || !engine.players[seat]?.isHost) {
      socket.emit('room:error', '仅房主可以更换邀请链接。');
      return;
    }
    inviteGate.rotateInvite();
    persistInviteState();
    writeRuntimeInfo();
    console.log(`[mahjong] 房主已更换新邀请路径: ${inviteGate.getInvitePath()}`);
    broadcastState();
  });

  socket.on('game:toggle_autoplay', (payload?: { enabled?: boolean }) => {
    const token = socketToToken.get(socket.id);
    if (!token) return;
    const seat = engine.findSeatByToken(token);
    if (seat === null) return;
    const enabled = typeof payload?.enabled === 'boolean' ? payload.enabled : undefined;
    engine.toggleAutoPlay(seat, enabled);
    broadcastState();
  });

  socket.on('game:action', (action: PlayerActionPayload) => {
    try {
      const token = socketToToken.get(socket.id);
      if (!token || !action || typeof action !== 'object') return;
      const seat = engine.findSeatByToken(token);
      if (seat === null) return;
      const res = engine.handleAction(seat, action);
      if (!res.ok) {
        socket.emit('room:error', res.error);
      } else {
        broadcastState();
      }
    } catch (err) {
      console.error('[mahjong] game:action error:', err);
      socket.emit('room:error', '操作处理异常，请重试。');
    }
  });

  socket.on('disconnect', () => {
    const token = socketToToken.get(socket.id);
    if (!token) return;
    socketToToken.delete(socket.id);

    // Check if another socket already took over this token
    const stillBound = [...socketToToken.values()].includes(token);
    if (stillBound) return;

    const seat = engine.disconnectHuman(token);
    if (seat !== null) {
      broadcastState();
      // In active matches, auto-enable hosting after offlineGraceSec (in lobby, disconnectHuman already vacated the seat)
      if (engine.phase !== 'lobby') {
        scheduleOfflineTimer(token);
      }
    }
  });
});

httpServer.on('error', (err: NodeJS.ErrnoException) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`[mahjong] 端口 ${port} 已被占用，请使用 --port <端口> 或 PORT=<端口> 指定其他端口。`);
    process.exit(98);
  } else {
    console.error('[mahjong] HTTP 服务启动失败:', err);
  }
  process.exit(1);
});

function shutdownGracefully(signal: string): void {
  console.log(`\n[mahjong] 收到 ${signal}，正在关闭服务...`);
  if (deadlineTimer) clearTimeout(deadlineTimer);
  if (autoActionTimer) clearTimeout(autoActionTimer);
  clearAllOfflineTimers();
  io.close(() => {
    httpServer.close(() => process.exit(0));
  });
  setTimeout(() => process.exit(0), 2000).unref();
}

process.on('SIGINT', () => shutdownGracefully('SIGINT'));
process.on('SIGTERM', () => shutdownGracefully('SIGTERM'));

httpServer.listen(port, host, () => {
  persistInviteState();
  writeRuntimeInfo();
  console.log('\n======================================================');
  console.log('  中国国标麻将（WebGL 3D 多人联机版）服务已启动！');
  console.log('======================================================');
  console.log(`  监听地址: ${host}:${port}`);
  if (inviteGate.enabled) {
    const inviteToken = inviteGate.getInviteToken();
    const invitePath = inviteGate.getInvitePath();
    console.log('  安全门禁: [已开启邀请链接模式] 未携带有效通行证的直接访问将返回 404');
    console.log(
      `  邀请密钥: ${inviteToken}${reusingPersistedToken ? '（沿用持久化密钥，重启不变）' : ''}`
    );
    if (publicUrl) {
      console.log(`  邀请链接: ${publicUrl}${invitePath}`);
    } else {
      for (const url of addresses) {
        console.log(`  邀请链接: ${url}${invitePath}`);
      }
      console.log(`  邀请路径: ${invitePath}（公网访问请拼为 http://<公网IP>:${port}${invitePath}）`);
    }
    const ttlLabel = inviteGate.ttlMinutes > 0 ? `${inviteGate.ttlMinutes} 分钟` : '永不过期';
    const sessionLabel = inviteGate.sessionHours > 0 ? `${inviteGate.sessionHours} 小时` : '永久通行（自动续期）';
    const capLabel =
      inviteGate.maxActivations > 0 ? `最多 ${inviteGate.maxActivations} 台设备` : '不限设备数';
    console.log(`  链接策略: 链接有效期 ${ttlLabel} | 已激活设备 ${sessionLabel} | 激活上限 ${capLabel}`);
  } else {
    for (const url of addresses) {
      console.log(`  访问地址: ${url}`);
    }
  }
  console.log(
    `  默认配置: 8番起和(花牌不计起和) | 花牌:${engine.config.enableFlowers ? '开' : '关'} | 计分:${engine.config.scoringMode === 'mcr' ? '国标标准' : '普通包铳'} | 出牌:${engine.config.turnTimeoutSec ? `${engine.config.turnTimeoutSec}s` : '不限时'} | 响应:${engine.config.claimTimeoutSec ? `${engine.config.claimTimeoutSec}s` : '不限时'}${gmMode ? ' | [GM 调试模式已开启]' : ''}`
  );
  console.log('======================================================\n');
});
