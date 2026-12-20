#!/usr/bin/env node
import { spawn, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const SERVER_ENTRY = path.join(ROOT_DIR, 'packages', 'server', 'dist', 'index.js');
const CLIENT_INDEX = path.join(ROOT_DIR, 'packages', 'client', 'dist', 'index.html');

const EXIT_CODE_PORT_IN_USE = 98;
const MAX_LOG_BYTES = 10 * 1024 * 1024; // 10 MB

function nowIso() {
  return new Date().toISOString();
}

function isProcessAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err?.code === 'EPERM';
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function readJsonSafe(filePath) {
  try {
    if (!fs.existsSync(filePath)) return null;
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return null;
  }
}

function writeJsonAtomic(filePath, data, mode = 0o600) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, `${JSON.stringify(data, null, 2)}\n`, { encoding: 'utf8', mode });
  try {
    fs.chmodSync(tmpPath, mode);
  } catch {
    // ignore chmod failures on Windows
  }
  fs.renameSync(tmpPath, filePath);
}

function removeFileSafe(filePath) {
  try {
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
  } catch {
    // ignore
  }
}

function getPaths(dataDir) {
  const dir = path.resolve(dataDir);
  return {
    dir,
    watchdogFile: path.join(dir, 'watchdog.json'),
    runtimeFile: path.join(dir, 'runtime.json'),
    inviteStateFile: path.join(dir, 'invite-state.json'),
    lastArgsFile: path.join(dir, 'last-args.json'),
    logFile: path.join(dir, 'server.log'),
  };
}

function hasFlag(args, flag) {
  return args.includes(flag) || args.some((a) => a.startsWith(`${flag}=`));
}

function extractOption(args, flag) {
  const remaining = [];
  let value;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === flag && i + 1 < args.length) {
      value = args[++i];
    } else if (a.startsWith(`${flag}=`)) {
      value = a.slice(flag.length + 1);
    } else {
      remaining.push(a);
    }
  }
  return { value, remaining };
}

function extractBooleanFlag(args, flag) {
  let present = false;
  const remaining = [];
  for (const a of args) {
    if (a === flag) present = true;
    else remaining.push(a);
  }
  return { present, remaining };
}

function parseStartOptions(rawArgs) {
  let args = [...rawArgs];
  const dataDirOpt = extractOption(args, '--data-dir');
  args = dataDirOpt.remaining;
  const buildFlag = extractBooleanFlag(args, '--build');
  args = buildFlag.remaining;
  const newSecretFlag = extractBooleanFlag(args, '--new-secret');
  args = newSecretFlag.remaining;
  const revokeAllFlag = extractBooleanFlag(args, '--revoke-all');
  args = revokeAllFlag.remaining;
  const noInviteFlag = extractBooleanFlag(args, '--no-invite');
  args = noInviteFlag.remaining;
  const inviteSecretOpt = extractOption(args, '--invite-secret');
  args = inviteSecretOpt.remaining;

  const dataDir =
    dataDirOpt.value || process.env.MAHJONG_DATA_DIR || path.join(ROOT_DIR, '.mahjong-server');

  // By default on server deployment, enable invite gate with non-expiring link (host can rotate in lobby)
  const serverArgs = [...args];
  if (!noInviteFlag.present) {
    if (!hasFlag(serverArgs, '--invite')) {
      serverArgs.push('--invite');
    }
    if (!hasFlag(serverArgs, '--invite-ttl') && process.env.INVITE_TTL_MINUTES === undefined) {
      serverArgs.push('--invite-ttl', '0');
    }
  }

  return {
    dataDir,
    forceBuild: buildFlag.present,
    newSecret: newSecretFlag.present,
    revokeAll: revokeAllFlag.present,
    noInvite: noInviteFlag.present,
    explicitInviteSecret: inviteSecretOpt.value?.trim() || undefined,
    serverArgs,
  };
}

function formatDuration(ms) {
  const sec = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const parts = [];
  if (d > 0) parts.push(`${d}天`);
  if (h > 0) parts.push(`${h}小时`);
  if (m > 0) parts.push(`${m}分`);
  parts.push(`${s}秒`);
  return parts.join('');
}

function readTailLines(filePath, count = 40) {
  try {
    if (!fs.existsSync(filePath)) return [];
    const content = fs.readFileSync(filePath, 'utf8');
    const lines = content.split(/\r?\n/);
    if (lines.length > 0 && lines[lines.length - 1] === '') lines.pop();
    return lines.slice(-count);
  } catch {
    return [];
  }
}

function printServerSummary(paths, watchdog, runtime, heading) {
  const wdAlive = Boolean(watchdog && isProcessAlive(watchdog.pid));
  const srvPid = runtime?.pid ?? watchdog?.serverPid ?? null;
  const srvAlive = Boolean(srvPid && isProcessAlive(srvPid));

  console.log('\n==============================================================');
  console.log(`  ${heading}`);
  console.log('==============================================================');
  console.log(
    `  守护进程: ${wdAlive ? `运行中 (PID ${watchdog.pid})` : '未运行'}${
      watchdog ? ` | 自动重启次数: ${watchdog.restartCount ?? 0}` : ''
    }`
  );
  console.log(
    `  游戏服务: ${srvAlive ? `运行中 (PID ${srvPid})` : '未运行'}${
      runtime?.startedAt && srvAlive ? ` | 已运行: ${formatDuration(Date.now() - runtime.startedAt)}` : ''
    }`
  );

  if (runtime) {
    console.log(`  监听地址: ${runtime.host}:${runtime.port}`);
    if (runtime.inviteEnabled) {
      console.log('  安全门禁: 已开启（私密邀请模式 · 异常重启自动沿用原密钥）');
      console.log(`  邀请密钥: ${runtime.inviteToken}`);
      console.log(`  邀请路径: ${runtime.invitePath}`);
      if (runtime.publicUrl) {
        console.log(`  公网链接: ${runtime.publicUrl}${runtime.invitePath}`);
      } else {
        for (const url of runtime.inviteUrls ?? []) {
          console.log(`  邀请链接: ${url}`);
        }
        console.log(
          `  公网拼接: http://<你的服务器公网IP>:${runtime.port}${runtime.invitePath}`
        );
      }
      const ttlLabel = runtime.ttlMinutes > 0 ? `${runtime.ttlMinutes} 分钟` : '永不过期（房主可在大厅手动换链）';
      const sessionLabel =
        runtime.sessionHours > 0 ? `${runtime.sessionHours} 小时` : '永久通行（重启/更新不失效）';
      const capLabel =
        runtime.maxActivations > 0 ? `最多 ${runtime.maxActivations} 台设备` : '不限设备数';
      console.log(`  链接策略: 链接有效期 ${ttlLabel} | 激活上限 ${capLabel}`);
      console.log(`  设备凭证: 已点击过邀请链接的好友 ${sessionLabel}`);
    } else {
      console.log('  安全门禁: 未开启（开放直连模式）');
      for (const url of runtime.addresses ?? []) {
        console.log(`  访问地址: ${url}`);
      }
    }
    if (runtime.config) {
      const c = runtime.config;
      console.log(
        `  房间默认: 花牌:${c.enableFlowers ? '开' : '关'} | 计分:${
          c.scoringMode === 'mcr' ? '国标标准' : '普通包铳'
        } | 出牌:${c.turnTimeoutSec ? `${c.turnTimeoutSec}s` : '不限时'} | 响应:${
          c.claimTimeoutSec ? `${c.claimTimeoutSec}s` : '不限时'
        }${runtime.gmMode ? ' | [GM模式]' : ''}`
      );
    }
  }

  console.log(`  日志文件: ${paths.logFile}`);
  console.log(`  密钥文件: ${paths.inviteStateFile}`);
  console.log('--------------------------------------------------------------');
  console.log('  常用命令:');
  console.log('    一键拉代码更新重启: ./scripts/server.sh update');
  console.log('    查看状态与邀请链接: ./scripts/server.sh info');
  console.log('    实时查看服务日志:   ./scripts/server.sh logs -f');
  console.log('    重启（保留原密钥）: ./scripts/server.sh restart');
  console.log('    换新链接(保留老友): ./scripts/server.sh restart --new-secret');
  console.log('    重置全部设备凭证:   ./scripts/server.sh restart --revoke-all');
  console.log('    停止守护与服务:     ./scripts/server.sh stop');
  console.log('==============================================================\n');
}

function ensureBuilt(forceBuild) {
  const needsBuild = forceBuild || !fs.existsSync(SERVER_ENTRY) || !fs.existsSync(CLIENT_INDEX);
  if (!needsBuild) return;
  console.log('[mahjong-daemon] 正在执行生产构建 (npm run build)...');
  const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const res = spawnSync(npmCmd, ['run', 'build'], {
    cwd: ROOT_DIR,
    stdio: 'inherit',
  });
  if (res.status !== 0) {
    console.error('[mahjong-daemon] 构建失败，已中止启动。');
    process.exit(res.status || 1);
  }
}

function rotateLogIfNeeded(logFile) {
  try {
    if (fs.existsSync(logFile)) {
      const stat = fs.statSync(logFile);
      if (stat.size >= MAX_LOG_BYTES) {
        const backup = `${logFile}.1`;
        removeFileSafe(backup);
        fs.renameSync(logFile, backup);
      }
    }
  } catch {
    // ignore log rotation error
  }
}

async function runWatchdog(rawArgs) {
  const dataDirOpt = extractOption(rawArgs, '--data-dir');
  const dataDir =
    dataDirOpt.value || process.env.MAHJONG_DATA_DIR || path.join(ROOT_DIR, '.mahjong-server');
  const serverArgs = dataDirOpt.remaining;
  const paths = getPaths(dataDir);
  fs.mkdirSync(paths.dir, { recursive: true });

  const logStream = fs.createWriteStream(paths.logFile, { flags: 'a' });
  const writeLog = (msg) => {
    const line = `[${nowIso()}] [watchdog] ${msg}\n`;
    try {
      logStream.write(line);
    } catch {
      // ignore
    }
  };

  // Ignore SIGHUP so disconnecting an SSH terminal never kills the background daemon
  if (process.platform !== 'win32') {
    process.on('SIGHUP', () => {});
  }

  let stopping = false;
  let child = null;
  let restartTimer = null;
  let restartCount = 0;
  let rapidCrashes = 0;
  const watchdogStartedAt = Date.now();

  const updateWatchdogState = (extra = {}) => {
    writeJsonAtomic(paths.watchdogFile, {
      pid: process.pid,
      startedAt: watchdogStartedAt,
      restartCount,
      serverPid: child?.pid ?? null,
      serverArgs,
      ...extra,
    });
  };

  const cleanupAndExit = (code = 0) => {
    if (restartTimer) {
      clearTimeout(restartTimer);
      restartTimer = null;
    }
    const current = readJsonSafe(paths.watchdogFile);
    if (!current || current.pid === process.pid) {
      removeFileSafe(paths.watchdogFile);
    }
    logStream.end(() => process.exit(code));
    setTimeout(() => process.exit(code), 800).unref();
  };

  const handleStopSignal = (sig) => {
    if (stopping) return;
    stopping = true;
    writeLog(`收到停止信号 ${sig}，正在关闭游戏服务...`);
    if (restartTimer) {
      clearTimeout(restartTimer);
      restartTimer = null;
    }
    if (child && child.pid && isProcessAlive(child.pid)) {
      const target = child;
      const forceTimer = setTimeout(() => {
        if (target.pid && isProcessAlive(target.pid)) {
          writeLog(`游戏服务 (PID ${target.pid}) 未在限定时间内退出，执行强制结束。`);
          try {
            process.kill(target.pid, 'SIGKILL');
          } catch {
            // ignore
          }
        }
        cleanupAndExit(0);
      }, 4000);
      forceTimer.unref();
      target.once('exit', () => {
        clearTimeout(forceTimer);
        writeLog('游戏服务已安全关闭，守护进程退出。');
        cleanupAndExit(0);
      });
      try {
        target.kill('SIGTERM');
      } catch {
        cleanupAndExit(0);
      }
    } else {
      cleanupAndExit(0);
    }
  };

  process.on('SIGTERM', () => handleStopSignal('SIGTERM'));
  process.on('SIGINT', () => handleStopSignal('SIGINT'));

  const launchChild = () => {
    if (stopping) return;
    const spawnStartedAt = Date.now();
    const fullArgs = [
      SERVER_ENTRY,
      ...serverArgs,
      '--invite-state-file',
      paths.inviteStateFile,
      '--runtime-info-file',
      paths.runtimeFile,
    ];

    writeLog(
      `${restartCount === 0 ? '首次启动' : `第 ${restartCount} 次自动重启`}游戏服务: node ${fullArgs.join(' ')}`
    );

    const logFd = fs.openSync(paths.logFile, 'a');
    child = spawn(process.execPath, fullArgs, {
      cwd: ROOT_DIR,
      stdio: ['ignore', logFd, logFd],
      windowsHide: true,
      env: { ...process.env },
    });
    fs.closeSync(logFd);

    updateWatchdogState();

    child.on('error', (err) => {
      writeLog(`启动子进程失败: ${err.message}`);
    });

    child.on('exit', (code, signal) => {
      const ranMs = Date.now() - spawnStartedAt;
      child = null;

      if (stopping) return;

      // If port is already occupied right on initial startup, fail fast so user gets immediate feedback
      if (code === EXIT_CODE_PORT_IN_USE && restartCount === 0 && ranMs < 10_000) {
        writeLog('端口已被占用 (EADDRINUSE)，中止守护进程。');
        cleanupAndExit(EXIT_CODE_PORT_IN_USE);
        return;
      }

      if (ranMs >= 30_000) {
        rapidCrashes = 0;
      } else {
        rapidCrashes += 1;
      }

      const backoffTable = [1000, 2000, 4000, 8000, 15000, 30000];
      const delayMs = backoffTable[Math.min(rapidCrashes - 1, backoffTable.length - 1)] ?? 1000;
      restartCount += 1;

      writeLog(
        `游戏服务异常退出 (code=${code ?? 'null'}, signal=${signal ?? 'null'}, 存活 ${formatDuration(
          ranMs
        )})，${Math.round(delayMs / 1000)} 秒后自动重启（沿用已持久化密钥，不换链接）...`
      );
      updateWatchdogState({
        lastExitCode: code,
        lastExitSignal: signal,
        lastRestartAt: Date.now(),
      });

      restartTimer = setTimeout(() => {
        restartTimer = null;
        launchChild();
      }, delayMs);
    });
  };

  updateWatchdogState();
  launchChild();
}

async function cmdStart(rawArgs) {
  const opts = parseStartOptions(rawArgs);
  const paths = getPaths(opts.dataDir);
  fs.mkdirSync(paths.dir, { recursive: true });

  const existingWd = readJsonSafe(paths.watchdogFile);
  if (existingWd && isProcessAlive(existingWd.pid)) {
    const runtime = readJsonSafe(paths.runtimeFile);
    printServerSummary(
      paths,
      existingWd,
      runtime,
      '麻将守护进程已在运行中（如需修改参数请执行 restart）'
    );
    return;
  }

  ensureBuilt(opts.forceBuild);

  if (opts.revokeAll) {
    removeFileSafe(paths.inviteStateFile);
    console.log('[mahjong-daemon] 已重置全部密钥与设备会话凭证，所有设备需重新点击新邀请链接。');
  } else if (opts.newSecret && !opts.noInvite) {
    // Rotate ONLY the inviteToken while preserving signingKey so already-invited friends keep permanent access
    const existingState = readJsonSafe(paths.inviteStateFile);
    writeJsonAtomic(paths.inviteStateFile, {
      inviteToken: crypto.randomBytes(24).toString('base64url'),
      signingKey:
        typeof existingState?.signingKey === 'string' && existingState.signingKey.trim().length > 0
          ? existingState.signingKey.trim()
          : crypto.randomBytes(32).toString('base64url'),
      createdAt: Date.now(),
      expiresAt: null,
    });
    console.log('[mahjong-daemon] 已生成全新邀请链接（已激活的老好友通行证保持有效）。');
  }

  if (opts.explicitInviteSecret && !opts.noInvite) {
    const existingState = readJsonSafe(paths.inviteStateFile);
    writeJsonAtomic(paths.inviteStateFile, {
      inviteToken: opts.explicitInviteSecret,
      signingKey:
        typeof existingState?.signingKey === 'string' && existingState.signingKey.trim().length > 0
          ? existingState.signingKey.trim()
          : crypto.randomBytes(32).toString('base64url'),
      createdAt: Date.now(),
      expiresAt: null,
    });
  }

  // Save launch options for convenient `restart` / `update` without retyping all flags
  // Strip one-shot flags and explicit --invite-secret (already persisted in invite-state.json so lobby rotations are preserved)
  const sanitizedSavedArgs = extractOption(
    rawArgs.filter((a) => a !== '--new-secret' && a !== '--revoke-all' && a !== '--build'),
    '--invite-secret'
  ).remaining;
  writeJsonAtomic(paths.lastArgsFile, {
    rawArgs: sanitizedSavedArgs,
    savedAt: Date.now(),
  });

  rotateLogIfNeeded(paths.logFile);

  // Remove stale runtime file so we reliably detect when the newly launched server is listening
  removeFileSafe(paths.runtimeFile);
  removeFileSafe(paths.watchdogFile);

  const launchTime = Date.now();
  const watchdogArgs = [__filename, '--watchdog', '--data-dir', paths.dir, ...opts.serverArgs];
  const logFd = fs.openSync(paths.logFile, 'a');
  const wdChild = spawn(process.execPath, watchdogArgs, {
    cwd: ROOT_DIR,
    detached: true,
    stdio: ['ignore', logFd, logFd],
    windowsHide: true,
    env: { ...process.env },
  });
  fs.closeSync(logFd);
  wdChild.unref();

  const wdPid = wdChild.pid;

  // Wait up to 20s for the game server to finish listening and write runtime.json
  const deadline = Date.now() + 20_000;
  let runtime = null;
  let watchdog = null;
  while (Date.now() < deadline) {
    await sleep(150);
    runtime = readJsonSafe(paths.runtimeFile);
    watchdog = readJsonSafe(paths.watchdogFile);
    if (
      runtime &&
      typeof runtime.startedAt === 'number' &&
      runtime.startedAt >= launchTime - 2000 &&
      isProcessAlive(runtime.pid)
    ) {
      break;
    }
    if (wdPid && !isProcessAlive(wdPid)) {
      console.error('\n[mahjong-daemon] 后台服务启动失败！最近日志如下：\n');
      for (const line of readTailLines(paths.logFile, 30)) {
        console.error(`  ${line}`);
      }
      process.exit(1);
    }
  }

  if (!runtime || !isProcessAlive(runtime.pid)) {
    console.error('\n[mahjong-daemon] 等待服务启动超时，请查看日志排查：\n');
    for (const line of readTailLines(paths.logFile, 30)) {
      console.error(`  ${line}`);
    }
    process.exit(1);
  }

  printServerSummary(
    paths,
    watchdog ?? { pid: wdPid, restartCount: 0, serverPid: runtime.pid },
    runtime,
    '中国国标麻将服务已在后台启动（含自动拉起守护进程）'
  );
}

async function cmdStop(rawArgs) {
  const dataDirOpt = extractOption(rawArgs, '--data-dir');
  const dataDir =
    dataDirOpt.value || process.env.MAHJONG_DATA_DIR || path.join(ROOT_DIR, '.mahjong-server');
  const paths = getPaths(dataDir);

  const watchdog = readJsonSafe(paths.watchdogFile);
  const runtime = readJsonSafe(paths.runtimeFile);

  const wdPid = watchdog?.pid;
  const srvPid = watchdog?.serverPid ?? runtime?.pid;

  const wdAlive = isProcessAlive(wdPid);
  const srvAlive = isProcessAlive(srvPid);

  if (!wdAlive && !srvAlive) {
    removeFileSafe(paths.watchdogFile);
    console.log('[mahjong-daemon] 服务当前未运行。');
    return;
  }

  if (process.platform === 'win32') {
    // On Windows, SIGTERM terminates immediately without running JS handlers,
    // so stop watchdog first (to prevent respawn) and then stop the child server.
    if (wdAlive) {
      try {
        process.kill(wdPid);
      } catch {
        // ignore
      }
    }
    if (srvAlive) {
      try {
        process.kill(srvPid);
      } catch {
        // ignore
      }
    }
  } else {
    // On POSIX, send SIGTERM to watchdog so it gracefully shuts down the child server.
    if (wdAlive) {
      try {
        process.kill(wdPid, 'SIGTERM');
      } catch {
        // ignore
      }
    } else if (srvAlive) {
      try {
        process.kill(srvPid, 'SIGTERM');
      } catch {
        // ignore
      }
    }
  }

  const deadline = Date.now() + 6000;
  while (Date.now() < deadline) {
    if (!isProcessAlive(wdPid) && !isProcessAlive(srvPid)) break;
    await sleep(120);
  }

  // Force kill stragglers if any
  if (isProcessAlive(wdPid)) {
    try {
      process.kill(wdPid, 'SIGKILL');
    } catch {
      // ignore
    }
  }
  if (isProcessAlive(srvPid)) {
    try {
      process.kill(srvPid, 'SIGKILL');
    } catch {
      // ignore
    }
  }

  removeFileSafe(paths.watchdogFile);
  console.log('[mahjong-daemon] 守护进程与游戏服务已停止（邀请密钥已保留，下次启动不换链）。');
}

async function cmdRestart(rawArgs) {
  const dataDirOpt = extractOption(rawArgs, '--data-dir');
  const dataDir =
    dataDirOpt.value || process.env.MAHJONG_DATA_DIR || path.join(ROOT_DIR, '.mahjong-server');
  const paths = getPaths(dataDir);

  await cmdStop(dataDirOpt.value ? ['--data-dir', dataDirOpt.value] : []);

  // If user didn't pass custom server args (only maybe --new-secret / --revoke-all / --build / --data-dir),
  // reuse previously saved server args so `restart` preserves port/public-url/rules!
  const controlFlags = new Set(['--new-secret', '--revoke-all', '--build']);
  const extraFlags = dataDirOpt.remaining.filter((a) => !controlFlags.has(a));
  let startArgs = [...rawArgs];
  if (extraFlags.length === 0) {
    const saved = readJsonSafe(paths.lastArgsFile);
    if (saved && Array.isArray(saved.rawArgs) && saved.rawArgs.length > 0) {
      startArgs = [...saved.rawArgs, ...rawArgs.filter((a) => controlFlags.has(a))];
      if (dataDirOpt.value && !hasFlag(startArgs, '--data-dir')) {
        startArgs.push('--data-dir', dataDirOpt.value);
      }
    }
  }

  await cmdStart(startArgs);
}

function runStepOrExit(cmd, args, label) {
  console.log(`[mahjong-daemon] ${label}...`);
  const res = spawnSync(cmd, args, { cwd: ROOT_DIR, stdio: 'inherit' });
  if (res.status !== 0) {
    console.error(`[mahjong-daemon] ${label}失败（退出码 ${res.status ?? 1}），旧服务未受影响。`);
    process.exit(res.status || 1);
  }
}

async function cmdUpdate(rawArgs) {
  let args = [...rawArgs];
  const dataDirOpt = extractOption(args, '--data-dir');
  args = dataDirOpt.remaining;
  const forceInstallFlag = extractBooleanFlag(args, '--install');
  args = forceInstallFlag.remaining;
  const noPullFlag = extractBooleanFlag(args, '--no-pull');
  args = noPullFlag.remaining;

  const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';

  const getHead = () => {
    const res = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT_DIR, encoding: 'utf8' });
    return res.status === 0 ? res.stdout.trim() : null;
  };

  const oldHead = getHead();
  if (!noPullFlag.present) {
    runStepOrExit('git', ['pull', '--ff-only'], '正在拉取最新代码 (git pull --ff-only)');
  }
  const newHead = getHead();

  // Automatically run npm install if package.json / package-lock.json changed, or --install passed, or node_modules missing
  let needInstall = forceInstallFlag.present || !fs.existsSync(path.join(ROOT_DIR, 'node_modules'));
  if (!needInstall && oldHead && newHead && oldHead !== newHead) {
    const diffRes = spawnSync('git', ['diff', '--name-only', oldHead, newHead], {
      cwd: ROOT_DIR,
      encoding: 'utf8',
    });
    if (diffRes.status === 0) {
      const changedFiles = diffRes.stdout.split(/\r?\n/);
      needInstall = changedFiles.some(
        (f) => f === 'package-lock.json' || f === 'package.json' || f.endsWith('/package.json')
      );
    }
  }

  if (needInstall) {
    runStepOrExit(npmCmd, ['install'], '检测到依赖变化，正在安装依赖 (npm install)');
  }

  // Build BEFORE restarting so old server stays online during compilation (~1s switchover downtime)
  runStepOrExit(npmCmd, ['run', 'build'], '正在重新构建前后端 (npm run build)');

  // Spawn a fresh daemon CLI subprocess to restart so even updates to scripts/server-daemon.mjs take effect immediately
  const restartArgs = [__filename, 'restart', ...args];
  if (dataDirOpt.value) {
    restartArgs.push('--data-dir', dataDirOpt.value);
  }
  console.log('[mahjong-daemon] 构建完成，正在无缝重启服务（保留原邀请链接与所有好友永久通行证）...');
  const restartRes = spawnSync(process.execPath, restartArgs, {
    cwd: ROOT_DIR,
    stdio: 'inherit',
  });
  process.exit(restartRes.status ?? 0);
}

function cmdStatus(rawArgs) {
  const dataDirOpt = extractOption(rawArgs, '--data-dir');
  const dataDir =
    dataDirOpt.value || process.env.MAHJONG_DATA_DIR || path.join(ROOT_DIR, '.mahjong-server');
  const paths = getPaths(dataDir);

  const watchdog = readJsonSafe(paths.watchdogFile);
  const runtime = readJsonSafe(paths.runtimeFile);
  const wdAlive = Boolean(watchdog && isProcessAlive(watchdog.pid));
  const srvPid = runtime?.pid ?? watchdog?.serverPid;
  const srvAlive = Boolean(srvPid && isProcessAlive(srvPid));

  if (!wdAlive && !srvAlive) {
    console.log('\n[mahjong-daemon] 当前状态: 未运行');
    const savedSecret = readJsonSafe(paths.inviteStateFile);
    if (savedSecret?.inviteToken) {
      console.log(`  已持久化邀请密钥: ${savedSecret.inviteToken}`);
      console.log(`  邀请路径:         /join/${encodeURIComponent(savedSecret.inviteToken)}`);
    }
    console.log('  启动命令:         ./scripts/server.sh start\n');
    process.exitCode = 1;
    return;
  }

  printServerSummary(paths, watchdog, runtime, '中国国标麻将服务运行状态与当前邀请链接');
}

async function cmdLogs(rawArgs) {
  let args = [...rawArgs];
  const dataDirOpt = extractOption(args, '--data-dir');
  args = dataDirOpt.remaining;
  const linesOpt = extractOption(args, '--lines');
  args = linesOpt.remaining;
  const shortLinesOpt = extractOption(args, '-n');
  args = shortLinesOpt.remaining;
  const followLong = extractBooleanFlag(args, '--follow');
  args = followLong.remaining;
  const followShort = extractBooleanFlag(args, '-f');
  const follow = followLong.present || followShort.present;

  const lineCount = Math.max(1, Math.min(2000, Number(linesOpt.value ?? shortLinesOpt.value ?? 60) || 60));
  const dataDir =
    dataDirOpt.value || process.env.MAHJONG_DATA_DIR || path.join(ROOT_DIR, '.mahjong-server');
  const paths = getPaths(dataDir);

  if (!fs.existsSync(paths.logFile)) {
    console.log(`[mahjong-daemon] 暂无日志文件：${paths.logFile}`);
    return;
  }

  const tail = readTailLines(paths.logFile, lineCount);
  if (tail.length > 0) {
    console.log(tail.join('\n'));
  }

  if (!follow) return;

  console.log('--- 正在实时跟踪日志 (按 Ctrl+C 退出) ---');
  let offset = fs.statSync(paths.logFile).size;
  const poll = () => {
    try {
      if (!fs.existsSync(paths.logFile)) return;
      const stat = fs.statSync(paths.logFile);
      if (stat.size < offset) {
        offset = 0;
      }
      if (stat.size > offset) {
        const fd = fs.openSync(paths.logFile, 'r');
        const buf = Buffer.alloc(stat.size - offset);
        fs.readSync(fd, buf, 0, buf.length, offset);
        fs.closeSync(fd);
        offset = stat.size;
        process.stdout.write(buf.toString('utf8'));
      }
    } catch {
      // ignore transient read errors
    }
  };

  const interval = setInterval(poll, 300);
  process.on('SIGINT', () => {
    clearInterval(interval);
    process.exit(0);
  });
}

function printHelp() {
  console.log(`
中国国标麻将 — 后台开服与自动重启守护脚本

用法:
  ./scripts/server.sh <命令> [参数...]
  node scripts/server-daemon.mjs <命令> [参数...]

命令:
  start   [参数]    后台启动守护进程与游戏服务，并打印邀请链接（默认开启邀请门禁且持久化密钥）
  update            一键更新上线：git pull → 自动装依赖 → 构建 → 保留原密钥与老好友凭证平滑重启
  info / status     查看运行状态、重启次数与当前最新的邀请链接
  logs [-f] [-n 60] 查看服务日志（加 -f 实时跟踪）
  restart [参数]    重启服务（默认沿用上次参数、原邀请链接与老好友凭证）
  stop              停止守护进程与游戏服务（保留持久化密钥）

常用启动参数:
  --port <端口>             指定端口（默认 3000，例如 --port 18888）
  --host <地址>             指定监听地址（默认 0.0.0.0；配合反代/隧道可设 127.0.0.1）
  --public-url <前缀>       公网访问前缀，启动后直接拼出完整邀请链接（例如 http://1.2.3.4:18888）
  --max-invites <数量>      限制最多可激活的新设备数（例如 --max-invites 6）
  --invite-ttl <分钟>       邀请链接有效期（守护脚本默认 0 = 永不过期，可在大厅随时手动换链）
  --session-hours <小时>    已激活设备通行证有效期（默认 0 = 永久通行，每次访问自动续期）
  --invite-secret <密钥>    手动指定固定邀请密钥
  --new-secret              更换新的邀请链接（已点击过旧链接的老好友继续永久通行）
  --revoke-all              重置全部密钥与设备凭证（踢出所有旧设备，所有人需重新点新链接）
  --no-invite               关闭邀请门禁（局域网开放直连）
  --build                   启动前强制重新执行 npm run build
  --data-dir <目录>         自定义 PID/日志/密钥持久化目录（默认 .mahjong-server）

其余游戏参数（--turn-timeout / --claim-timeout / --scoring / --match-length / --no-flowers / --gm）均支持原样透传。

示例:
  ./scripts/server.sh start --port 18888 --public-url http://1.2.3.4:18888 --max-invites 6
  ./scripts/server.sh update
  ./scripts/server.sh info
  ./scripts/server.sh restart --new-secret
  ./scripts/server.sh stop
`);
}

async function main() {
  const argv = process.argv.slice(2);
  if (argv[0] === '--watchdog') {
    await runWatchdog(argv.slice(1));
    return;
  }

  const cmd = argv[0];
  const rest = argv.slice(1);

  if (!cmd || cmd === 'help' || cmd === '--help' || cmd === '-h') {
    printHelp();
    return;
  }

  switch (cmd) {
    case 'start':
      await cmdStart(rest);
      break;
    case 'stop':
      await cmdStop(rest);
      break;
    case 'restart':
      await cmdRestart(rest);
      break;
    case 'update':
      await cmdUpdate(rest);
      break;
    case 'status':
    case 'info':
      cmdStatus(rest);
      break;
    case 'logs':
      await cmdLogs(rest);
      break;
    default:
      console.error(`[mahjong-daemon] 未知命令: ${cmd}`);
      printHelp();
      process.exit(1);
  }
}

main().catch((err) => {
  console.error('[mahjong-daemon] 执行异常:', err);
  process.exit(1);
});
