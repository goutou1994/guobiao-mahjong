import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  INVITE_COOKIE_NAME,
  InviteGate,
  loadInviteGateState,
  parseCookies,
  saveInviteGateState,
} from '../inviteGate.js';

interface TestServer {
  baseUrl: string;
  close: () => Promise<void>;
}

async function startGateTestServer(gate: InviteGate): Promise<TestServer> {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(gate.createHttpMiddleware());
  app.get('/', (_req, res) => {
    res.status(200).send('OK_HOME');
  });
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const { port } = server.address() as AddressInfo;

  return {
    baseUrl: `http://127.0.0.1:${port}`,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      }),
  };
}

function extractCookiePair(setCookie: string | null): string {
  if (!setCookie) return '';
  return setCookie.split(';')[0] ?? '';
}

function extractChallengeFromHtml(html: string): string {
  const match = html.match(/var c = "([^"]+)";/);
  return match?.[1] ?? '';
}

async function redeemInvite(
  baseUrl: string,
  token: string,
  headers: Record<string, string> = {}
): Promise<{ getRes: Response; postRes: Response; challenge: string }> {
  const url = `${baseUrl}/join/${encodeURIComponent(token)}`;
  const getRes = await fetch(url, { redirect: 'manual', headers });
  if (getRes.status !== 200) {
    return { getRes, postRes: getRes, challenge: '' };
  }
  const html = await getRes.text();
  const challenge = extractChallengeFromHtml(html);
  const postRes = await fetch(url, {
    method: 'POST',
    redirect: 'manual',
    headers: {
      ...headers,
      'X-Invite-Challenge': challenge,
    },
  });
  return { getRes, postRes, challenge };
}

describe('InviteGate (invite-link gatekeeper)', () => {
  const servers: TestServer[] = [];

  afterEach(async () => {
    while (servers.length > 0) {
      const s = servers.pop();
      if (s) await s.close();
    }
  });

  it('passes all requests through unchanged when disabled', async () => {
    const gate = new InviteGate({ enabled: false });
    const srv = await startGateTestServer(gate);
    servers.push(srv);

    const res = await fetch(`${srv.baseUrl}/`);
    expect(res.status).toBe(200);
    expect(await res.text()).toBe('OK_HOME');
    expect(gate.getViewForClient(true)).toBeUndefined();
    expect(gate.verifyCookieHeader(undefined)).toBe(true);
  });

  it('returns silent empty 404 for unauthenticated HTTP & API requests with no fingerprint', async () => {
    const gate = new InviteGate({ enabled: true, secret: 'super-secret-token' });
    const srv = await startGateTestServer(gate);
    servers.push(srv);

    for (const path of ['/', '/api/health', '/assets/index.js', '/join/', '/join/wrong', '/join/a/b']) {
      const res = await fetch(`${srv.baseUrl}${path}`, { redirect: 'manual' });
      expect(res.status).toBe(404);
      expect(await res.text()).toBe('');
      expect(res.headers.get('x-robots-tag')).toBe('noindex, nofollow');
      expect(res.headers.get('x-powered-by')).toBeNull();
    }
  });

  it('does not consume activation slots on passive GET (link previews) or browser prefetch/preview requests', async () => {
    const gate = new InviteGate({ enabled: true, secret: 'preview-safe-secret', maxActivations: 1 });
    const srv = await startGateTestServer(gate);
    servers.push(srv);

    // Simulate chat app link preview bots / URL scanners making repeated GET requests without executing JS
    for (let i = 0; i < 10; i++) {
      const preview = await fetch(`${srv.baseUrl}/join/preview-safe-secret`, {
        redirect: 'manual',
        headers: { 'User-Agent': 'MicroMessenger-LinkPreview/1.0' },
      });
      expect(preview.status).toBe(200);
      expect(preview.headers.get('set-cookie')).toBeNull();
      expect(preview.headers.get('x-robots-tag')).toBe('noindex, nofollow');
      expect(preview.headers.get('cache-control')).toBe('no-store');
      const html = await preview.text();
      expect(html.toLowerCase()).not.toContain('mahjong');
      expect(html).not.toContain('麻将');
      expect(extractChallengeFromHtml(html)).toBeTruthy();
    }
    expect(gate.getActivationsUsed()).toBe(0);

    // Simulate browser address-bar prefetch / prerender / Safari preview headers
    for (const prefetchHeaders of [
      { 'Sec-Purpose': 'prefetch' },
      { 'Sec-Purpose': 'prefetch;prerender' },
      { Purpose: 'prefetch' },
      { 'X-Purpose': 'preview' },
      { 'X-Moz': 'prefetch' },
    ] as Record<string, string>[]) {
      const pf = await fetch(`${srv.baseUrl}/join/preview-safe-secret`, {
        redirect: 'manual',
        headers: prefetchHeaders,
      });
      expect(pf.status).toBe(204);
      expect(pf.headers.get('set-cookie')).toBeNull();
    }
    expect(gate.getActivationsUsed()).toBe(0);

    // Real browser completing the two-step activation still succeeds cleanly (1/1)
    const { postRes } = await redeemInvite(srv.baseUrl, 'preview-safe-secret');
    expect(postRes.status).toBe(204);
    expect(postRes.headers.get('set-cookie')).toContain(`${INVITE_COOKIE_NAME}=`);
    expect(gate.getActivationsUsed()).toBe(1);
  });

  it('redeems valid /join/:token via two-step JS POST and noscript form fallback, handling HTTP vs HTTPS Secure cookie', async () => {
    const gate = new InviteGate({ enabled: true, secret: 'play-mahjong-2026' });
    const srv = await startGateTestServer(gate);
    servers.push(srv);

    // Plain HTTP request (e.g., direct public IP without domain) via JS fetch POST
    const { getRes, postRes } = await redeemInvite(srv.baseUrl, 'play-mahjong-2026');
    expect(getRes.status).toBe(200);
    expect(getRes.headers.get('referrer-policy')).toBe('no-referrer');
    expect(getRes.headers.get('cache-control')).toBe('no-store');
    expect(postRes.status).toBe(204);
    expect(postRes.headers.get('referrer-policy')).toBe('no-referrer');
    expect(postRes.headers.get('cache-control')).toBe('no-store');

    const httpSetCookie = postRes.headers.get('set-cookie');
    expect(httpSetCookie).toContain(`${INVITE_COOKIE_NAME}=`);
    expect(httpSetCookie).toContain('HttpOnly');
    expect(httpSetCookie).toContain('SameSite=Lax');
    expect(httpSetCookie).not.toContain('Secure');

    const cookiePair = extractCookiePair(httpSetCookie);
    // Authenticated requests succeed
    const homeRes = await fetch(`${srv.baseUrl}/`, { headers: { Cookie: cookiePair } });
    expect(homeRes.status).toBe(200);
    expect(await homeRes.text()).toBe('OK_HOME');

    const healthRes = await fetch(`${srv.baseUrl}/api/health`, { headers: { Cookie: cookiePair } });
    expect(healthRes.status).toBe(200);
    expect(await healthRes.json()).toEqual({ ok: true });

    // HTTPS proxy request (e.g., Cloudflare Quick Tunnel) via <noscript> form POST fallback
    const getHttps = await fetch(`${srv.baseUrl}/join/play-mahjong-2026`, {
      redirect: 'manual',
      headers: { 'X-Forwarded-Proto': 'https' },
    });
    expect(getHttps.status).toBe(200);
    const challenge = extractChallengeFromHtml(await getHttps.text());
    const formPostHttps = await fetch(
      `${srv.baseUrl}/join/play-mahjong-2026?c=${encodeURIComponent(challenge)}`,
      {
        method: 'POST',
        redirect: 'manual',
        headers: { 'X-Forwarded-Proto': 'https' },
      }
    );
    expect(formPostHttps.status).toBe(303);
    expect(formPostHttps.headers.get('location')).toBe('/');
    expect(formPostHttps.headers.get('set-cookie')).toContain('Secure');
  });

  it('rejects missing, invalid, expired, or replayed activation challenges on POST /join/:token', async () => {
    let now = 1_700_000_000_000;
    const gate = new InviteGate({
      enabled: true,
      secret: 'challenge-secret',
      maxActivations: 3,
      now: () => now,
    });
    const srv = await startGateTestServer(gate);
    servers.push(srv);

    // Direct POST without challenge is rejected
    const noChallenge = await fetch(`${srv.baseUrl}/join/challenge-secret`, {
      method: 'POST',
      redirect: 'manual',
    });
    expect(noChallenge.status).toBe(404);
    expect(gate.getActivationsUsed()).toBe(0);

    // Direct POST with forged challenge is rejected
    const badChallenge = await fetch(`${srv.baseUrl}/join/challenge-secret`, {
      method: 'POST',
      redirect: 'manual',
      headers: { 'X-Invite-Challenge': `${now}.fake.invalid` },
    });
    expect(badChallenge.status).toBe(404);
    expect(gate.getActivationsUsed()).toBe(0);

    // Valid challenge works once, then replay is rejected (prevents concurrent double-counting)
    const { postRes, challenge } = await redeemInvite(srv.baseUrl, 'challenge-secret');
    expect(postRes.status).toBe(204);
    expect(gate.getActivationsUsed()).toBe(1);

    const replay = await fetch(`${srv.baseUrl}/join/challenge-secret`, {
      method: 'POST',
      redirect: 'manual',
      headers: { 'X-Invite-Challenge': challenge },
    });
    expect(replay.status).toBe(404);
    expect(gate.getActivationsUsed()).toBe(1);

    // Challenge expires after 5 minutes
    const getLater = await fetch(`${srv.baseUrl}/join/challenge-secret`, { redirect: 'manual' });
    const staleChallenge = extractChallengeFromHtml(await getLater.text());
    now += 6 * 60 * 1000;
    const expiredPost = await fetch(`${srv.baseUrl}/join/challenge-secret`, {
      method: 'POST',
      redirect: 'manual',
      headers: { 'X-Invite-Challenge': staleChallenge },
    });
    expect(expiredPost.status).toBe(404);
    expect(gate.getActivationsUsed()).toBe(1);
  });

  it('rejects tampered or expired session cookies', () => {
    let now = 1_700_000_000_000;
    const gate = new InviteGate({
      enabled: true,
      secret: 'tok-abc',
      sessionHours: 2,
      now: () => now,
    });

    const valid = gate.createSessionCookieValue();
    expect(gate.verifySessionCookieValue(valid)).toBe(true);

    // Tamper signature
    const parts = valid.split('.');
    expect(gate.verifySessionCookieValue(`${parts[0]}.${parts[1]}.tampered_sig`)).toBe(false);
    // Tamper expiry
    expect(gate.verifySessionCookieValue(`${parts[0]}.${Number(parts[1]) + 1000}.${parts[2]}`)).toBe(false);
    // Malformed
    expect(gate.verifySessionCookieValue('not-a-valid-cookie')).toBe(false);

    // Advance past 2 hours -> expired
    now += 2 * 3600 * 1000 + 1;
    expect(gate.verifySessionCookieValue(valid)).toBe(false);
  });

  it('enforces invite TTL expiration while keeping already-issued cookies valid', async () => {
    let now = 1_700_000_000_000;
    const gate = new InviteGate({
      enabled: true,
      secret: 'ttl-secret',
      ttlMinutes: 30,
      sessionHours: 24,
      now: () => now,
    });
    const srv = await startGateTestServer(gate);
    servers.push(srv);

    const { postRes: okJoin } = await redeemInvite(srv.baseUrl, 'ttl-secret');
    expect(okJoin.status).toBe(204);
    const cookiePair = extractCookiePair(okJoin.headers.get('set-cookie'));

    // Advance 31 minutes: invite link expires
    now += 31 * 60 * 1000;
    const expiredJoin = await fetch(`${srv.baseUrl}/join/ttl-secret`, { redirect: 'manual' });
    expect(expiredJoin.status).toBe(404);

    // Existing authenticated session still works
    const stillOk = await fetch(`${srv.baseUrl}/`, { headers: { Cookie: cookiePair } });
    expect(stillOk.status).toBe(200);
  });

  it('enforces maxActivations cap without double-counting an already-authenticated device', async () => {
    const activationEvents: Array<{ ip: string; userAgent: string; activationsUsed: number; maxActivations: number }> = [];
    const gate = new InviteGate({
      enabled: true,
      secret: 'cap-secret',
      maxActivations: 2,
      onActivation: (event) => {
        activationEvents.push(event);
      },
    });
    const srv = await startGateTestServer(gate);
    servers.push(srv);

    // Device 1 activates
    const { postRes: d1 } = await redeemInvite(srv.baseUrl, 'cap-secret', {
      'User-Agent': 'TestBrowser/1.0',
    });
    expect(d1.status).toBe(204);
    const d1Cookie = extractCookiePair(d1.headers.get('set-cookie'));
    expect(gate.getActivationsUsed()).toBe(1);
    expect(activationEvents).toHaveLength(1);
    expect(activationEvents[0]?.userAgent).toBe('TestBrowser/1.0');
    expect(activationEvents[0]?.activationsUsed).toBe(1);
    expect(activationEvents[0]?.maxActivations).toBe(2);

    // Device 1 clicks invite link again with existing cookie -> immediately redirects 302 and does NOT consume a second slot
    const d1Again = await fetch(`${srv.baseUrl}/join/cap-secret`, {
      redirect: 'manual',
      headers: { Cookie: d1Cookie },
    });
    expect(d1Again.status).toBe(302);
    expect(d1Again.headers.get('location')).toBe('/');
    expect(gate.getActivationsUsed()).toBe(1);
    expect(activationEvents).toHaveLength(1);

    // Device 2 activates -> cap reached (2/2)
    const { postRes: d2 } = await redeemInvite(srv.baseUrl, 'cap-secret');
    expect(d2.status).toBe(204);
    expect(gate.getActivationsUsed()).toBe(2);
    expect(activationEvents).toHaveLength(2);

    // Device 3 rejected with silent 404 on GET
    const d3 = await fetch(`${srv.baseUrl}/join/cap-secret`, { redirect: 'manual' });
    expect(d3.status).toBe(404);
    expect(gate.getActivationsUsed()).toBe(2);
  });

  it('rotates invite link: invalidates old link, resets counter, preserves existing sessions', async () => {
    const gate = new InviteGate({ enabled: true, secret: 'old-secret', maxActivations: 2 });
    const srv = await startGateTestServer(gate);
    servers.push(srv);

    const { postRes: joinOld } = await redeemInvite(srv.baseUrl, 'old-secret');
    expect(joinOld.status).toBe(204);
    const oldSessionCookie = extractCookiePair(joinOld.headers.get('set-cookie'));
    expect(gate.getActivationsUsed()).toBe(1);

    const newSecret = gate.rotateInvite();
    expect(newSecret).not.toBe('old-secret');
    expect(gate.getActivationsUsed()).toBe(0);

    // Old invite link no longer works
    const oldLinkAgain = await fetch(`${srv.baseUrl}/join/old-secret`, { redirect: 'manual' });
    expect(oldLinkAgain.status).toBe(404);

    // Existing player's session cookie still works
    const homeWithOldCookie = await fetch(`${srv.baseUrl}/`, {
      headers: { Cookie: oldSessionCookie },
    });
    expect(homeWithOldCookie.status).toBe(200);

    // New invite link works
    const { postRes: joinNew } = await redeemInvite(srv.baseUrl, newSecret);
    expect(joinNew.status).toBe(204);
    expect(gate.getActivationsUsed()).toBe(1);
  });

  it('rate-limits repeated invalid /join/:token guesses per IP', async () => {
    let now = 1_700_000_000_000;
    const gate = new InviteGate({ enabled: true, secret: 'real-secret', now: () => now });
    const srv = await startGateTestServer(gate);
    servers.push(srv);

    // 10 failed attempts from same IP trigger a 15-minute lockout
    for (let i = 0; i < 10; i++) {
      const bad = await fetch(`${srv.baseUrl}/join/wrong-${i}`, {
        redirect: 'manual',
        headers: { 'X-Forwarded-For': '203.0.113.50' },
      });
      expect(bad.status).toBe(404);
    }

    // Even the real secret is now blocked from that IP
    const blocked = await fetch(`${srv.baseUrl}/join/real-secret`, {
      redirect: 'manual',
      headers: { 'X-Forwarded-For': '203.0.113.50' },
    });
    expect(blocked.status).toBe(404);

    // Another IP is unaffected
    const { postRes: otherIp } = await redeemInvite(srv.baseUrl, 'real-secret', {
      'X-Forwarded-For': '198.51.100.77',
    });
    expect(otherIp.status).toBe(204);

    // After 16 minutes the blocked IP can try again
    now += 16 * 60 * 1000;
    const { postRes: unblocked } = await redeemInvite(srv.baseUrl, 'real-secret', {
      'X-Forwarded-For': '203.0.113.50',
    });
    expect(unblocked.status).toBe(204);
  });

  it('guards Engine.IO allowRequest and Socket.IO handshake middleware and exposes invitePath only to host', () => {
    const gate = new InviteGate({ enabled: true, secret: 'ws-secret' });
    const validCookie = `${INVITE_COOKIE_NAME}=${gate.createSessionCookieValue()}`;

    // Host vs guest view culling
    const hostView = gate.getViewForClient(true);
    const guestView = gate.getViewForClient(false);
    expect(hostView?.enabled).toBe(true);
    expect(hostView?.invitePath).toBe('/join/ws-secret');
    expect(guestView?.enabled).toBe(true);
    expect(guestView?.invitePath).toBeUndefined();

    // Engine.IO allowRequest
    const allowRequest = gate.createEngineAllowRequest();
    let unauthRes: [string | null | undefined, boolean] = [undefined, true];
    allowRequest({ headers: {} } as http.IncomingMessage, (err, ok) => {
      unauthRes = [err, ok];
    });
    expect(unauthRes[1]).toBe(false);
    expect(unauthRes[0]).toBe('Unauthorized');

    let authRes: [string | null | undefined, boolean] = ['err', false];
    allowRequest({ headers: { cookie: validCookie } } as http.IncomingMessage, (err, ok) => {
      authRes = [err, ok];
    });
    expect(authRes).toEqual([null, true]);

    // Socket.IO middleware
    const sockMiddleware = gate.createSocketMiddleware();
    let sockErr: Error | undefined;
    sockMiddleware({ handshake: { headers: {} } } as never, (err) => {
      sockErr = err;
    });
    expect(sockErr?.message).toBe('Unauthorized');

    let sockOkErr: Error | undefined = new Error('should clear');
    sockMiddleware({ handshake: { headers: { cookie: validCookie } } } as never, (err) => {
      sockOkErr = err;
    });
    expect(sockOkErr).toBeUndefined();

    // parseCookies helper sanity check
    expect(parseCookies(`foo=1; ${validCookie}; bar=2`)[INVITE_COOKIE_NAME]).toBeTruthy();
  });

  it('persists and restores inviteToken & signingKey across restarts so links and session cookies survive crashes', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mcr-invite-test-'));
    const stateFile = path.join(tmpDir, 'invite-state.json');
    try {
      let now = 1_700_000_000_000;
      const gate1 = new InviteGate({
        enabled: true,
        ttlMinutes: 60,
        now: () => now,
      });
      const initialToken = gate1.getInviteToken();
      const cookieBeforeCrash = gate1.createSessionCookieValue();
      expect(gate1.verifySessionCookieValue(cookieBeforeCrash)).toBe(true);

      saveInviteGateState(stateFile, gate1.exportState());

      // Simulate server crash + automatic restart 5 minutes later loading persisted state
      now += 5 * 60 * 1000;
      const loaded = loadInviteGateState(stateFile);
      expect(loaded).not.toBeNull();
      const gate2 = new InviteGate({
        enabled: true,
        secret: loaded!.inviteToken,
        signingKey: loaded!.signingKey,
        persistedCreatedAt: loaded!.createdAt,
        persistedExpiresAt: loaded!.expiresAt,
        ttlMinutes: 60,
        now: () => now,
      });

      // Exact same invite token, preserved expiration, and existing cookie stays valid!
      expect(gate2.getInviteToken()).toBe(initialToken);
      expect(gate2.getExpiresAt()).toBe(gate1.getExpiresAt());
      expect(gate2.verifySessionCookieValue(cookieBeforeCrash)).toBe(true);

      // Host rotates link -> save -> subsequent crash-restart preserves the NEW rotated token and keeps cookie valid
      const rotatedToken = gate2.rotateInvite();
      expect(rotatedToken).not.toBe(initialToken);
      saveInviteGateState(stateFile, gate2.exportState());

      const loadedAfterRotate = loadInviteGateState(stateFile);
      const gate3 = new InviteGate({
        enabled: true,
        secret: loadedAfterRotate!.inviteToken,
        signingKey: loadedAfterRotate!.signingKey,
        persistedCreatedAt: loadedAfterRotate!.createdAt,
        persistedExpiresAt: loadedAfterRotate!.expiresAt,
        ttlMinutes: 60,
        now: () => now,
      });
      expect(gate3.getInviteToken()).toBe(rotatedToken);
      expect(gate3.verifySessionCookieValue(cookieBeforeCrash)).toBe(true);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('grants permanent sliding session access by default (sessionHours = 0) across restarts and link rotations', async () => {
    let now = 1_700_000_000_000;
    const gate = new InviteGate({
      enabled: true,
      secret: 'perm-invite',
      now: () => now,
    });
    expect(gate.sessionHours).toBe(0);

    const srv = await startGateTestServer(gate);
    servers.push(srv);

    // Redeem invite once -> receives permanent cookie with 400-day Max-Age
    const { postRes } = await redeemInvite(srv.baseUrl, 'perm-invite');
    expect(postRes.status).toBe(204);
    const setCookie = postRes.headers.get('set-cookie') ?? '';
    expect(setCookie).toContain('Max-Age=34560000');
    const cookiePair = extractCookiePair(setCookie);
    expect(cookiePair.split('.')[1]).toBe('0');

    // Forged permanent cookie must still be rejected
    expect(gate.verifySessionCookieValue('forgedDevice.0.fakeSig')).toBe(false);

    // Advance clock by 2 years + rotate invite link -> existing friend STILL accesses `/` seamlessly
    now += 730 * 24 * 3600 * 1000;
    gate.rotateInvite();

    const homeRes = await fetch(`${srv.baseUrl}/`, { headers: { Cookie: cookiePair } });
    expect(homeRes.status).toBe(200);
    // Sliding renewal refreshes the browser's 400-day Max-Age on navigation to `/`
    expect(homeRes.headers.get('set-cookie')).toContain('Max-Age=34560000');
    expect(homeRes.headers.get('set-cookie')).toContain(cookiePair);
  });
});
