import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { checkForUpdate, compareVersions, parseVersion } from '../scripts/check-update.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LOCAL_VERSION = fs.readFileSync(path.join(ROOT, 'VERSION'), 'utf8').trim();

const server = http.createServer((req, res) => {
  const pathname = new URL(req.url, 'http://127.0.0.1').pathname;
  if (pathname === '/new') { res.writeHead(200).end('9.9.9\n'); return; }
  if (pathname === '/same') { res.writeHead(200).end(`${LOCAL_VERSION}\n`); return; }
  if (pathname === '/invalid') { res.writeHead(200).end('not-a-version\n'); return; }
  if (pathname === '/fail') { res.writeHead(503).end('unavailable'); return; }
  if (pathname === '/hang') { /* 故意不响应，验证超时回退 */ return; }
  res.writeHead(404).end();
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const BASE = `http://127.0.0.1:${server.address().port}`;
after(() => { server.closeAllConnections(); server.close(); });

function runCli(env) {
  return new Promise((resolve, reject) => {
    const p = spawn(process.execPath, ['scripts/check-update.mjs'], {
      cwd: ROOT,
      env: { ...process.env, CX_UPDATE_POPUP: '0', ...env },
    });
    let stdout = '';
    let stderr = '';
    p.stdout.on('data', (d) => { stdout += d; });
    p.stderr.on('data', (d) => { stderr += d; });
    p.on('error', reject);
    p.on('close', (status) => resolve({ status, stdout, stderr }));
  });
}

test('SemVer 解析与比较', () => {
  assert.deepEqual(parseVersion(' v0.4.0 ').core, [0, 4, 0]);
  assert.equal(parseVersion('4.0'), null);
  assert.equal(compareVersions('0.5.0', '0.4.9'), 1);
  assert.equal(compareVersions('v0.4.0', '0.4.0'), 0);
  assert.equal(compareVersions('0.4.0', '0.4.0-rc.1'), 1);
  assert.equal(compareVersions('0.4.0-rc.2', '0.4.0-rc.10'), -1);
  assert.equal(compareVersions('0.4.0-alpha', '0.4.0-alpha.1'), -1);
});

test('远端版本更高时报告可更新', async () => {
  const r = await checkForUpdate({ localVersion: parseVersion(LOCAL_VERSION), url: `${BASE}/new`, timeoutMs: 2000 });
  assert.equal(r.status, 'update-available');
  assert.equal(r.remote, '9.9.9');
});

test('远端同版本报告最新', async () => {
  const r = await checkForUpdate({ localVersion: parseVersion(LOCAL_VERSION), url: `${BASE}/same`, timeoutMs: 2000 });
  assert.equal(r.status, 'current');
  assert.equal(r.localAhead, false);
});

test('HTTP 错误、无效版本号、超时都按本地最新回退', async () => {
  const localVersion = parseVersion(LOCAL_VERSION);
  for (const p of ['fail', 'invalid']) {
    const r = await checkForUpdate({ localVersion, url: `${BASE}/${p}`, timeoutMs: 2000 });
    assert.equal(r.status, 'unreachable', p);
    assert.equal(r.local, LOCAL_VERSION);
  }
  const r = await checkForUpdate({ localVersion, url: `${BASE}/hang`, timeoutMs: 150 });
  assert.equal(r.status, 'unreachable');
});

test('CLI 查询失败退出 0 且明确按本地最新继续', async () => {
  const r = await runCli({ CX_UPDATE_URL: `${BASE}/fail`, CX_UPDATE_TIMEOUT_MS: '2000' });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /无法查询 GitHub 更新/);
  assert.match(r.stdout, /按本地 v.+ 为最新，继续运行/);
});

test('CLI 发现新版本时提示先更新再开工', async () => {
  const r = await runCli({ CX_UPDATE_URL: `${BASE}/new`, CX_UPDATE_TIMEOUT_MS: '2000' });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /发现新版本 v9\.9\.9/);
  assert.match(r.stdout, /CHANGELOG\.md/);
  assert.match(r.stdout, /请先更新本 skill 并重新读取 SKILL\.md/);
});

test('VERSION 与 package.json 版本保持一致', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.equal(pkg.version, LOCAL_VERSION);
});
