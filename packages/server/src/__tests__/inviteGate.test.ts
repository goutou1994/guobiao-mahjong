import express from 'express';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { INVITE_COOKIE_NAME, InviteGate, parseCookies } from '../inviteGate.js';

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

  it('redeems valid /join/:token, sets HttpOnly cookie, omits Secure on plain HTTP, and adds Secure behind HTTPS proxy', async () => {
    const gate = new InviteGate({ enabled: true, secret: 'play-mahjong-2026' });
    const srv = await startGateTestServer(gate);
    servers.push(srv);

    // Plain HTTP request (e.g., direct public IP without domain)
    const joinHttp = await fetch(`${srv.baseUrl}/join/play-mahjong-2026`, { redirect: 'manual' });
    expect(joinHttp.status).toBe(302);
    expect(joinHttp.headers.get('location')).toBe('/');
    expect(joinHttp.headers.get('referrer-policy')).toBe('no-referrer');
    expect(joinHttp.headers.get('cache-control')).toBe('no-store');

    const httpSetCookie = joinHttp.headers.get('set-cookie');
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

    // HTTPS proxy request (e.g., Cloudflare Quick Tunnel)
    const joinHttps = await fetch(`${srv.baseUrl}/join/play-mahjong-2026`, {
      redirect: 'manual',
      headers: { 'X-Forwarded-Proto': 'https' },
    });
    expect(joinHttps.status).toBe(302);
    expect(joinHttps.headers.get('set-cookie')).toContain('Secure');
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

    const okJoin = await fetch(`${srv.baseUrl}/join/ttl-secret`, { redirect: 'manual' });
    expect(okJoin.status).toBe(302);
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
    let activationCallbacks = 0;
    const gate = new InviteGate({
      enabled: true,
      secret: 'cap-secret',
      maxActivations: 2,
      onActivation: () => {
        activationCallbacks += 1;
      },
    });
    const srv = await startGateTestServer(gate);
    servers.push(srv);

    // Device 1 activates
    const d1 = await fetch(`${srv.baseUrl}/join/cap-secret`, { redirect: 'manual' });
    expect(d1.status).toBe(302);
    const d1Cookie = extractCookiePair(d1.headers.get('set-cookie'));
    expect(gate.getActivationsUsed()).toBe(1);
    expect(activationCallbacks).toBe(1);

    // Device 1 clicks invite link again with existing cookie -> does NOT consume a second slot
    const d1Again = await fetch(`${srv.baseUrl}/join/cap-secret`, {
      redirect: 'manual',
      headers: { Cookie: d1Cookie },
    });
    expect(d1Again.status).toBe(302);
    expect(gate.getActivationsUsed()).toBe(1);
    expect(activationCallbacks).toBe(1);

    // Device 2 activates -> cap reached (2/2)
    const d2 = await fetch(`${srv.baseUrl}/join/cap-secret`, { redirect: 'manual' });
    expect(d2.status).toBe(302);
    expect(gate.getActivationsUsed()).toBe(2);

    // Device 3 rejected with silent 404
    const d3 = await fetch(`${srv.baseUrl}/join/cap-secret`, { redirect: 'manual' });
    expect(d3.status).toBe(404);
    expect(gate.getActivationsUsed()).toBe(2);
  });

  it('rotates invite link: invalidates old link, resets counter, preserves existing sessions', async () => {
    const gate = new InviteGate({ enabled: true, secret: 'old-secret', maxActivations: 2 });
    const srv = await startGateTestServer(gate);
    servers.push(srv);

    const joinOld = await fetch(`${srv.baseUrl}/join/old-secret`, { redirect: 'manual' });
    expect(joinOld.status).toBe(302);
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
    const joinNew = await fetch(`${srv.baseUrl}/join/${encodeURIComponent(newSecret)}`, {
      redirect: 'manual',
    });
    expect(joinNew.status).toBe(302);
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
    const otherIp = await fetch(`${srv.baseUrl}/join/real-secret`, {
      redirect: 'manual',
      headers: { 'X-Forwarded-For': '198.51.100.77' },
    });
    expect(otherIp.status).toBe(302);

    // After 16 minutes the blocked IP can try again
    now += 16 * 60 * 1000;
    const unblocked = await fetch(`${srv.baseUrl}/join/real-secret`, {
      redirect: 'manual',
      headers: { 'X-Forwarded-For': '203.0.113.50' },
    });
    expect(unblocked.status).toBe(302);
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
});
