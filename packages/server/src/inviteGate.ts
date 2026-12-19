import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type http from 'node:http';
import type { NextFunction, Request, Response } from 'express';
import type { Socket } from 'socket.io';
import type { InviteGateView } from '@mahjong/shared';

export const INVITE_COOKIE_NAME = 'mcr_gate';

const DEFAULT_TTL_MINUTES = 720; // 12 hours
const DEFAULT_SESSION_HOURS = 0; // 0 = permanent (browser 400-day sliding cookie, survives restarts when signingKey is persisted)
const PERMANENT_COOKIE_MAX_AGE_SEC = 400 * 24 * 3600; // 400 days (browser maximum per RFC 6265bis)
const CHALLENGE_TTL_MS = 5 * 60 * 1000; // 5 minutes
const CONSUMED_CHALLENGE_MAX_ENTRIES = 2048;
const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000; // 10 minutes
const RATE_LIMIT_MAX_FAILURES = 10;
const RATE_LIMIT_BLOCK_MS = 15 * 60 * 1000; // 15 minutes
const RATE_LIMIT_MAX_ENTRIES = 4096;

export interface ActivationEvent {
  ip: string;
  userAgent: string;
  activationsUsed: number;
  maxActivations: number;
}

export interface InviteGatePersistedState {
  inviteToken: string;
  signingKey: string;
  createdAt: number;
  expiresAt: number | null;
}

export interface InviteGateOptions {
  enabled: boolean;
  /** Fixed invite secret; auto-generated when omitted or blank */
  secret?: string;
  /** Optional persisted HMAC signing key (base64url) so session cookies survive restarts */
  signingKey?: string;
  /** Optional persisted creation timestamp */
  persistedCreatedAt?: number;
  /** Optional persisted expiration timestamp */
  persistedExpiresAt?: number | null;
  /** Invite link lifetime in minutes (0 = never expires, default 720) */
  ttlMinutes?: number;
  /** Max new devices that can activate the current invite link (0 = unlimited) */
  maxActivations?: number;
  /** Issued session cookie lifetime in hours (0 = permanent with 400-day sliding cookie, default 0) */
  sessionHours?: number;
  /** Injectable clock for deterministic testing */
  now?: () => number;
  /** Optional callback fired when a new device activates the invite link */
  onActivation?: (event: ActivationEvent) => void;
}

interface RateLimitEntry {
  failures: number;
  windowStart: number;
  blockedUntil: number;
}

function sha256(input: string): Buffer {
  return crypto.createHash('sha256').update(input, 'utf8').digest();
}

function safeEqualString(a: string, b: string): boolean {
  return crypto.timingSafeEqual(sha256(a), sha256(b));
}

function generateRandomToken(bytes = 24): string {
  return crypto.randomBytes(bytes).toString('base64url');
}

function resolveSigningKey(raw?: string): Buffer {
  if (typeof raw === 'string' && raw.trim().length > 0) {
    const trimmed = raw.trim();
    const decoded = Buffer.from(trimmed, 'base64url');
    if (decoded.length === 32 && decoded.toString('base64url') === trimmed) {
      return decoded;
    }
    return sha256(trimmed);
  }
  return crypto.randomBytes(32);
}

export function loadInviteGateState(filePath: string): InviteGatePersistedState | null {
  try {
    if (!fs.existsSync(filePath)) return null;
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw) as Partial<InviteGatePersistedState>;
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      typeof parsed.inviteToken !== 'string' ||
      parsed.inviteToken.trim().length === 0 ||
      typeof parsed.signingKey !== 'string' ||
      parsed.signingKey.trim().length === 0
    ) {
      return null;
    }
    return {
      inviteToken: parsed.inviteToken.trim(),
      signingKey: parsed.signingKey.trim(),
      createdAt: typeof parsed.createdAt === 'number' && Number.isFinite(parsed.createdAt) ? parsed.createdAt : Date.now(),
      expiresAt:
        parsed.expiresAt === null
          ? null
          : typeof parsed.expiresAt === 'number' && Number.isFinite(parsed.expiresAt)
            ? parsed.expiresAt
            : null,
    };
  } catch {
    return null;
  }
}

export function saveInviteGateState(filePath: string, state: InviteGatePersistedState): void {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, `${JSON.stringify(state, null, 2)}\n`, {
    encoding: 'utf8',
    mode: 0o600,
  });
  try {
    fs.chmodSync(tmpPath, 0o600);
  } catch {
    // Windows / restricted FS: ignore chmod failure
  }
  fs.renameSync(tmpPath, filePath);
}

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const eqIdx = part.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();
    if (!key) continue;
    try {
      result[key] = decodeURIComponent(val);
    } catch {
      result[key] = val;
    }
  }
  return result;
}

function isHttpsRequest(req: Request): boolean {
  if (req.secure) return true;
  const forwarded = req.headers['x-forwarded-proto'];
  const raw = Array.isArray(forwarded) ? forwarded[0] : forwarded;
  if (!raw) return false;
  const first = raw.split(',')[0]?.trim().toLowerCase();
  return first === 'https';
}

function getClientIp(req: Request): string {
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

function getClientUserAgent(req: Request): string {
  const raw = req.headers['user-agent'];
  const ua = Array.isArray(raw) ? raw[0] : raw;
  return ua?.trim().slice(0, 160) || 'unknown';
}

function isPrefetchOrPreviewRequest(req: Request): boolean {
  const headers = [
    req.headers['sec-purpose'],
    req.headers['purpose'],
    req.headers['x-purpose'],
    req.headers['x-moz'],
  ];
  for (const h of headers) {
    const val = (Array.isArray(h) ? h.join(',') : h ?? '').toLowerCase();
    if (val.includes('prefetch') || val.includes('preview')) {
      return true;
    }
  }
  return false;
}

function escapeHtmlAttr(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function sendSilentNotFound(res: Response): void {
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.setHeader('Cache-Control', 'no-store');
  res.status(404).type('text/plain').end();
}

export class InviteGate {
  public readonly enabled: boolean;
  public readonly ttlMinutes: number;
  public readonly maxActivations: number;
  public readonly sessionHours: number;

  private inviteToken: string;
  private readonly signingKey: Buffer;
  private createdAt: number;
  private expiresAt: number | null;
  private activationsUsed = 0;
  private readonly now: () => number;
  private onActivation?: (event: ActivationEvent) => void;
  private readonly rateLimits = new Map<string, RateLimitEntry>();
  private readonly consumedChallenges = new Map<string, number>();

  constructor(options: InviteGateOptions) {
    this.enabled = Boolean(options.enabled);
    this.now = options.now ?? (() => Date.now());
    this.onActivation = options.onActivation;
    this.ttlMinutes =
      options.ttlMinutes !== undefined && Number.isFinite(options.ttlMinutes)
        ? Math.max(0, Math.floor(options.ttlMinutes))
        : DEFAULT_TTL_MINUTES;
    this.maxActivations =
      options.maxActivations !== undefined && Number.isFinite(options.maxActivations)
        ? Math.max(0, Math.floor(options.maxActivations))
        : 0;
    this.sessionHours =
      options.sessionHours !== undefined && Number.isFinite(options.sessionHours)
        ? Math.max(0, Math.floor(options.sessionHours))
        : DEFAULT_SESSION_HOURS;

    const trimmedSecret = typeof options.secret === 'string' ? options.secret.trim() : '';
    this.inviteToken = trimmedSecret.length > 0 ? trimmedSecret : generateRandomToken(24);
    this.signingKey = resolveSigningKey(options.signingKey);

    const nowTs = this.now();
    if (this.ttlMinutes === 0) {
      this.createdAt =
        typeof options.persistedCreatedAt === 'number' && Number.isFinite(options.persistedCreatedAt)
          ? options.persistedCreatedAt
          : nowTs;
      this.expiresAt = null;
    } else if (
      typeof options.persistedExpiresAt === 'number' &&
      Number.isFinite(options.persistedExpiresAt) &&
      options.persistedExpiresAt > nowTs
    ) {
      this.createdAt =
        typeof options.persistedCreatedAt === 'number' && Number.isFinite(options.persistedCreatedAt)
          ? options.persistedCreatedAt
          : nowTs;
      this.expiresAt = Math.min(options.persistedExpiresAt, nowTs + this.ttlMinutes * 60 * 1000);
    } else {
      this.createdAt = nowTs;
      this.expiresAt = nowTs + this.ttlMinutes * 60 * 1000;
    }
  }

  public exportState(): InviteGatePersistedState {
    return {
      inviteToken: this.inviteToken,
      signingKey: this.signingKey.toString('base64url'),
      createdAt: this.createdAt,
      expiresAt: this.expiresAt,
    };
  }

  public getInviteToken(): string {
    return this.inviteToken;
  }

  public getInvitePath(): string {
    return `/join/${encodeURIComponent(this.inviteToken)}`;
  }

  public getExpiresAt(): number | null {
    return this.expiresAt;
  }

  public setOnActivation(cb: ((event: ActivationEvent) => void) | undefined): void {
    this.onActivation = cb;
  }

  public getActivationsUsed(): number {
    return this.activationsUsed;
  }

  /**
   * Generate a brand-new invite link immediately.
   * Old links stop working for new visitors; existing authenticated session cookies remain valid.
   */
  public rotateInvite(): string {
    this.inviteToken = generateRandomToken(24);
    this.createdAt = this.now();
    this.expiresAt = this.ttlMinutes > 0 ? this.createdAt + this.ttlMinutes * 60 * 1000 : null;
    this.activationsUsed = 0;
    this.consumedChallenges.clear();
    return this.inviteToken;
  }

  public getViewForClient(isHost: boolean): InviteGateView | undefined {
    if (!this.enabled) return undefined;
    return {
      enabled: true,
      ...(isHost ? { invitePath: this.getInvitePath() } : {}),
      expiresAt: this.expiresAt,
      activationsUsed: this.activationsUsed,
      maxActivations: this.maxActivations,
    };
  }

  public createSessionCookieValue(): string {
    const deviceId = generateRandomToken(12);
    const expiresAt = this.sessionHours > 0 ? this.now() + this.sessionHours * 3600 * 1000 : 0;
    const payload = `${deviceId}.${expiresAt}`;
    const sig = crypto.createHmac('sha256', this.signingKey).update(payload).digest('base64url');
    return `${payload}.${sig}`;
  }

  public verifySessionCookieValue(value: string | undefined): boolean {
    if (!value || typeof value !== 'string') return false;
    const parts = value.split('.');
    if (parts.length !== 3) return false;
    const [deviceId, expRaw, sig] = parts;
    if (!deviceId || !expRaw || !sig) return false;
    if (!/^\d+$/.test(expRaw)) return false;

    const expiresAt = Number(expRaw);
    if (!Number.isSafeInteger(expiresAt) || (expiresAt !== 0 && expiresAt <= this.now())) {
      return false;
    }

    const payload = `${deviceId}.${expRaw}`;
    const expectedSig = crypto
      .createHmac('sha256', this.signingKey)
      .update(payload)
      .digest('base64url');
    return safeEqualString(sig, expectedSig);
  }

  public verifyCookieHeader(cookieHeader: string | undefined): boolean {
    if (!this.enabled) return true;
    const cookies = parseCookies(cookieHeader);
    return this.verifySessionCookieValue(cookies[INVITE_COOKIE_NAME]);
  }

  public buildSetCookieHeader(cookieValue: string, isHttps: boolean): string {
    const maxAgeSec =
      this.sessionHours > 0 ? this.sessionHours * 3600 : PERMANENT_COOKIE_MAX_AGE_SEC;
    const attrs = [
      `${INVITE_COOKIE_NAME}=${cookieValue}`,
      'Path=/',
      'HttpOnly',
      'SameSite=Lax',
      `Max-Age=${maxAgeSec}`,
    ];
    if (isHttps) {
      attrs.push('Secure');
    }
    return attrs.join('; ');
  }

  private isRateLimited(ip: string): boolean {
    const entry = this.rateLimits.get(ip);
    if (!entry) return false;
    const now = this.now();
    if (entry.blockedUntil > now) {
      return true;
    }
    if (now - entry.windowStart > RATE_LIMIT_WINDOW_MS) {
      this.rateLimits.delete(ip);
    }
    return false;
  }

  private recordFailedAttempt(ip: string): void {
    const now = this.now();
    this.pruneRateLimits(now);

    const existing = this.rateLimits.get(ip);
    if (!existing || now - existing.windowStart > RATE_LIMIT_WINDOW_MS) {
      this.rateLimits.set(ip, {
        failures: 1,
        windowStart: now,
        blockedUntil: 0,
      });
      return;
    }

    existing.failures += 1;
    if (existing.failures >= RATE_LIMIT_MAX_FAILURES) {
      existing.blockedUntil = now + RATE_LIMIT_BLOCK_MS;
    }
  }

  private pruneRateLimits(now: number): void {
    if (this.rateLimits.size < RATE_LIMIT_MAX_ENTRIES) return;
    for (const [key, entry] of this.rateLimits.entries()) {
      if (entry.blockedUntil <= now && now - entry.windowStart > RATE_LIMIT_WINDOW_MS) {
        this.rateLimits.delete(key);
      }
    }
    // Hard cap fallback: evict oldest entries if still full
    while (this.rateLimits.size >= RATE_LIMIT_MAX_ENTRIES) {
      const oldestKey = this.rateLimits.keys().next().value;
      if (oldestKey === undefined) break;
      this.rateLimits.delete(oldestKey);
    }
  }

  private verifyInviteToken(candidate: string): boolean {
    if (!candidate) return false;
    if (this.expiresAt !== null && this.now() >= this.expiresAt) {
      return false;
    }
    return safeEqualString(candidate, this.inviteToken);
  }

  private createActivationChallenge(): string {
    const issuedAt = this.now();
    const nonce = generateRandomToken(8);
    const payload = `${issuedAt}.${nonce}`;
    const sig = crypto
      .createHmac('sha256', this.signingKey)
      .update(`activate:${this.inviteToken}:${payload}`)
      .digest('base64url');
    return `${payload}.${sig}`;
  }

  private pruneConsumedChallenges(now: number): void {
    for (const [key, expiresAt] of this.consumedChallenges.entries()) {
      if (expiresAt <= now) {
        this.consumedChallenges.delete(key);
      }
    }
    while (this.consumedChallenges.size >= CONSUMED_CHALLENGE_MAX_ENTRIES) {
      const oldestKey = this.consumedChallenges.keys().next().value;
      if (oldestKey === undefined) break;
      this.consumedChallenges.delete(oldestKey);
    }
  }

  private verifyActivationChallenge(challenge: string | undefined): { valid: boolean; sig?: string } {
    if (!challenge || typeof challenge !== 'string') return { valid: false };
    const parts = challenge.split('.');
    if (parts.length !== 3) return { valid: false };
    const [issuedAtRaw, nonce, sig] = parts;
    if (!issuedAtRaw || !nonce || !sig) return { valid: false };
    if (!/^\d+$/.test(issuedAtRaw)) return { valid: false };

    const issuedAt = Number(issuedAtRaw);
    const now = this.now();
    if (!Number.isSafeInteger(issuedAt)) return { valid: false };
    if (now - issuedAt > CHALLENGE_TTL_MS || issuedAt - now > 30_000) {
      return { valid: false };
    }

    const payload = `${issuedAtRaw}.${nonce}`;
    const expectedSig = crypto
      .createHmac('sha256', this.signingKey)
      .update(`activate:${this.inviteToken}:${payload}`)
      .digest('base64url');
    if (!safeEqualString(sig, expectedSig)) {
      return { valid: false };
    }

    const consumedUntil = this.consumedChallenges.get(sig);
    if (consumedUntil !== undefined && consumedUntil > now) {
      return { valid: false };
    }

    return { valid: true, sig };
  }

  private markChallengeConsumed(sig: string): void {
    const now = this.now();
    this.pruneConsumedChallenges(now);
    this.consumedChallenges.set(sig, now + CHALLENGE_TTL_MS);
  }

  private renderActivationPage(challenge: string): string {
    const formAction = escapeHtmlAttr(`${this.getInvitePath()}?c=${encodeURIComponent(challenge)}`);
    return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<meta name="referrer" content="no-referrer">
<link rel="icon" href="data:,">
<title></title>
</head>
<body style="margin:0;background:#071124;color:#d6e4fb;font-family:system-ui,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh">
<noscript>
<form method="POST" action="${formAction}">
<button type="submit" style="padding:10px 20px;border-radius:8px;border:1px solid #d4a955;background:#12264d;color:#fae09e;font-size:14px;cursor:pointer">Continue</button>
</form>
</noscript>
<script>
(function(){
  var c = ${JSON.stringify(challenge)};
  function go(){
    fetch(window.location.pathname, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'X-Invite-Challenge': c }
    }).then(function(r){
      if (r.ok) {
        window.location.replace('/');
      } else {
        document.body.textContent = '';
      }
    }).catch(function(){});
  }
  if (document.prerendering) {
    document.addEventListener('prerenderingchange', go, { once: true });
  } else {
    go();
  }
})();
</script>
</body>
</html>`;
  }

  public createHttpMiddleware() {
    return (req: Request, res: Response, next: NextFunction): void => {
      if (!this.enabled) {
        next();
        return;
      }

      res.setHeader('X-Robots-Tag', 'noindex, nofollow');

      // Handle invite redemption: two-step GET -> POST /join/:token (exact single path segment)
      // Passive GET requests (chat link previews, URL scanners, browser prefetches) never consume activation slots.
      if ((req.method === 'GET' || req.method === 'POST') && req.path.startsWith('/join/')) {
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('Referrer-Policy', 'no-referrer');

        const rawSegment = req.path.slice('/join/'.length);
        // Reject nested paths like /join/foo/bar
        if (!rawSegment || rawSegment.includes('/')) {
          sendSilentNotFound(res);
          return;
        }

        const ip = getClientIp(req);
        if (this.isRateLimited(ip)) {
          sendSilentNotFound(res);
          return;
        }

        let candidate: string;
        try {
          candidate = decodeURIComponent(rawSegment);
        } catch {
          this.recordFailedAttempt(ip);
          sendSilentNotFound(res);
          return;
        }

        if (!this.verifyInviteToken(candidate)) {
          this.recordFailedAttempt(ip);
          sendSilentNotFound(res);
          return;
        }

        // If this device already holds a valid session cookie, redirect without consuming another activation slot
        const alreadyAuthed = this.verifyCookieHeader(req.headers.cookie);

        if (req.method === 'GET') {
          if (alreadyAuthed) {
            const cookieVal = this.createSessionCookieValue();
            res.setHeader('Set-Cookie', this.buildSetCookieHeader(cookieVal, isHttpsRequest(req)));
            res.redirect(302, '/');
            return;
          }

          if (isPrefetchOrPreviewRequest(req)) {
            res.status(204).end();
            return;
          }

          if (this.maxActivations > 0 && this.activationsUsed >= this.maxActivations) {
            sendSilentNotFound(res);
            return;
          }

          const challenge = this.createActivationChallenge();
          res.status(200).type('text/html; charset=utf-8').send(this.renderActivationPage(challenge));
          return;
        }

        // POST /join/:token — completes device activation and issues the HttpOnly session cookie
        const rawHeaderChallenge = req.headers['x-invite-challenge'];
        const headerChallenge =
          (Array.isArray(rawHeaderChallenge) ? rawHeaderChallenge[0] : rawHeaderChallenge)?.trim() ?? '';
        const rawQueryChallenge = req.query?.c;
        const queryChallenge = typeof rawQueryChallenge === 'string' ? rawQueryChallenge.trim() : '';
        const isFetchActivation = headerChallenge.length > 0;

        if (alreadyAuthed) {
          const cookieVal = this.createSessionCookieValue();
          res.setHeader('Set-Cookie', this.buildSetCookieHeader(cookieVal, isHttpsRequest(req)));
          if (isFetchActivation) {
            res.status(204).end();
          } else {
            res.redirect(303, '/');
          }
          return;
        }

        const challenge = headerChallenge || queryChallenge;
        const verified = this.verifyActivationChallenge(challenge);
        if (!verified.valid || !verified.sig) {
          this.recordFailedAttempt(ip);
          sendSilentNotFound(res);
          return;
        }

        if (this.maxActivations > 0 && this.activationsUsed >= this.maxActivations) {
          sendSilentNotFound(res);
          return;
        }

        this.markChallengeConsumed(verified.sig);
        this.activationsUsed += 1;
        this.onActivation?.({
          ip,
          userAgent: getClientUserAgent(req),
          activationsUsed: this.activationsUsed,
          maxActivations: this.maxActivations,
        });

        const cookieVal = this.createSessionCookieValue();
        res.setHeader('Set-Cookie', this.buildSetCookieHeader(cookieVal, isHttpsRequest(req)));
        if (isFetchActivation) {
          res.status(204).end();
        } else {
          res.redirect(303, '/');
        }
        return;
      }

      // All other HTTP routes require a valid signed session cookie
      if (this.verifyCookieHeader(req.headers.cookie)) {
        // In permanent session mode (sessionHours === 0), refresh the browser's 400-day cookie
        // on page navigation to `/` so returning friends keep access indefinitely (and old finite cookies upgrade cleanly).
        if (this.sessionHours === 0 && req.method === 'GET' && req.path === '/') {
          const cookies = parseCookies(req.headers.cookie);
          const existing = cookies[INVITE_COOKIE_NAME];
          const refreshed =
            existing && existing.split('.')[1] === '0'
              ? existing
              : this.createSessionCookieValue();
          res.setHeader('Set-Cookie', this.buildSetCookieHeader(refreshed, isHttpsRequest(req)));
        }
        next();
        return;
      }

      sendSilentNotFound(res);
    };
  }

  /**
   * Engine.IO `allowRequest` hook: blocks unauthorized HTTP polling & WebSocket upgrades
   * before an Engine.IO session or sid is ever created.
   */
  public createEngineAllowRequest() {
    return (
      req: http.IncomingMessage,
      fn: (err: string | null | undefined, success: boolean) => void
    ): void => {
      if (!this.enabled) {
        fn(null, true);
        return;
      }
      if (this.verifyCookieHeader(req.headers.cookie)) {
        fn(null, true);
        return;
      }
      fn('Unauthorized', false);
    };
  }

  /**
   * Socket.IO namespace middleware (defense in depth alongside `allowRequest`).
   */
  public createSocketMiddleware() {
    return (socket: Socket, next: (err?: Error) => void): void => {
      if (!this.enabled) {
        next();
        return;
      }
      if (this.verifyCookieHeader(socket.handshake.headers.cookie)) {
        next();
        return;
      }
      next(new Error('Unauthorized'));
    };
  }
}
