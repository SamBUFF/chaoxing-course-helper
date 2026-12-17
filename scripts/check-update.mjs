#!/usr/bin/env node
/**
 * check-update.mjs — 开工前检查 GitHub 上是否有更新版本
 *
 * 设计目标：更新检查永远不能成为开工的阻碍。
 *   - 远端版本更高：提示先更新（退出码仍为 0，便于 Agent 继续按说明处理）
 *   - 本地已是最新 / 本地领先：直接继续
 *   - 断网、超时、限流、非 2xx、远端版本号无效：一律按本地已是最新继续
 *
 * 用法：
 *   node "$SK/scripts/check-update.mjs"
 *
 * 可选环境变量：
 *   CX_UPDATE_URL         自定义版本文件地址（镜像或测试用）
 *   CX_UPDATE_TIMEOUT_MS  每个地址的查询超时，默认 4000ms
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO_URL = 'https://github.com/SamBUFF/chaoxing-course-helper';
export const CHANGELOG_URL = `${REPO_URL}/blob/main/CHANGELOG.md`;
// 先走 GitHub API（实测在部分网络下 api.github.com 可达而 raw.githubusercontent.com 被重置），
// 失败再试 raw；两个都查不到才按「本地即最新」回退。
export const DEFAULT_VERSION_URLS = [
  'https://api.github.com/repos/SamBUFF/chaoxing-course-helper/contents/VERSION?ref=main',
  'https://raw.githubusercontent.com/SamBUFF/chaoxing-course-helper/main/VERSION',
];
export const DEFAULT_TIMEOUT_MS = 4000;

const SKILL_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LOCAL_VERSION_FILE = path.join(SKILL_DIR, 'VERSION');

/** 解析 SemVer（允许前缀 v、预发布标签和 build metadata）。无效时返回 null。 */
export function parseVersion(input) {
  if (typeof input !== 'string') return null;
  const raw = input.replace(/^\uFEFF/, '').trim().replace(/^v(?=\d)/i, '');
  const m = raw.match(/^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/);
  if (!m) return null;
  return {
    version: raw,
    core: [Number(m[1]), Number(m[2]), Number(m[3])],
    prerelease: m[4] ? m[4].split('.') : [],
  };
}

/** SemVer 优先级比较：a > b 返回 1，相等返回 0，a < b 返回 -1。 */
export function compareVersions(a, b) {
  const va = typeof a === 'string' ? parseVersion(a) : a;
  const vb = typeof b === 'string' ? parseVersion(b) : b;
  if (!va || !vb) throw new Error('无法比较无效版本号');
  for (let i = 0; i < 3; i++) {
    if (va.core[i] !== vb.core[i]) return va.core[i] > vb.core[i] ? 1 : -1;
  }
  if (!va.prerelease.length && !vb.prerelease.length) return 0;
  if (!va.prerelease.length) return 1;
  if (!vb.prerelease.length) return -1;
  const n = Math.max(va.prerelease.length, vb.prerelease.length);
  for (let i = 0; i < n; i++) {
    const x = va.prerelease[i];
    const y = vb.prerelease[i];
    if (x === undefined) return -1;
    if (y === undefined) return 1;
    if (x === y) continue;
    const xn = /^\d+$/.test(x);
    const yn = /^\d+$/.test(y);
    if (xn && yn) return Number(x) > Number(y) ? 1 : -1;
    if (xn !== yn) return xn ? -1 : 1;
    return x > y ? 1 : -1;
  }
  return 0;
}

export function readLocalVersion(file = LOCAL_VERSION_FILE) {
  return parseVersion(fs.readFileSync(file, 'utf8'));
}

export async function fetchRemoteVersion(url = DEFAULT_VERSION_URLS[0], timeoutMs = DEFAULT_TIMEOUT_MS) {
  let target;
  try {
    target = new URL(url);
    target.searchParams.set('_cx_check', String(Date.now()));
  } catch {
    throw new Error('版本地址无效');
  }
  const res = await fetch(target, {
    headers: { accept: 'application/vnd.github.raw+json', 'user-agent': 'chaoxing-course-helper-update-check' },
    cache: 'no-store',
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  let text = (await res.text()).replace(/^\uFEFF/, '').trim();
  // GitHub contents API 在未协商 raw 媒体类型时返回 base64 JSON，顺手兼容。
  if (text.startsWith('{')) {
    try {
      const j = JSON.parse(text);
      if (j && j.encoding === 'base64' && typeof j.content === 'string') {
        text = Buffer.from(j.content, 'base64').toString('utf8').replace(/^\uFEFF/, '').trim();
      }
    } catch { /* 留给版本号校验报错 */ }
  }
  const parsed = parseVersion(text);
  if (!parsed) throw new Error('远端 VERSION 格式无效');
  return parsed;
}

export async function checkForUpdate({ localVersion, url, urls = DEFAULT_VERSION_URLS, timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
  if (!localVersion) return { status: 'local-invalid', reason: '本地 VERSION 缺失或格式无效' };
  const candidates = url ? [url] : (Array.isArray(urls) ? urls : [urls]);
  const errors = [];
  for (const candidate of candidates) {
    try {
      const remote = await fetchRemoteVersion(candidate, timeoutMs);
      const cmp = compareVersions(remote, localVersion);
      return {
        status: cmp > 0 ? 'update-available' : 'current',
        local: localVersion.version,
        remote: remote.version,
        localAhead: cmp < 0,
      };
    } catch (e) {
      let host = 'VERSION';
      try { host = new URL(candidate).host; } catch { /* 用默认标签 */ }
      errors.push(`${host}: ${e?.message || String(e)}`);
      // 单个地址失败就试下一个；全部失败后按「本地即最新」回退。
    }
  }
  return { status: 'unreachable', local: localVersion.version, reason: errors.join('；') || '没有可用的版本地址' };
}

async function main() {
  let local = null;
  try { local = readLocalVersion(); } catch { /* 下面按本地无效继续，不阻塞 */ }
  const rawTimeout = Number(process.env.CX_UPDATE_TIMEOUT_MS || DEFAULT_TIMEOUT_MS);
  const timeoutMs = Number.isFinite(rawTimeout) && rawTimeout > 0 ? rawTimeout : DEFAULT_TIMEOUT_MS;
  const url = process.env.CX_UPDATE_URL || undefined;
  const r = await checkForUpdate({ localVersion: local, url, timeoutMs });

  if (r.status === 'local-invalid') {
    console.log(`[check-update] 无法读取本地版本（${r.reason}）；按本地已是最新继续。`);
  } else if (r.status === 'unreachable') {
    console.log(`[check-update] 无法查询 GitHub 更新（${r.reason}）；按本地 v${r.local} 为最新，继续运行。`);
  } else if (r.status === 'update-available') {
    console.log(`[check-update] 发现新版本 v${r.remote}（本地 v${r.local}）。`);
    console.log(`[check-update] 更新日志：${CHANGELOG_URL}`);
    console.log('[check-update] 请先更新本 skill 并重新读取 SKILL.md，再开始课程操作。');
  } else {
    const suffix = r.localAhead ? '（本地版本领先远端）' : '';
    console.log(`[check-update] 已是最新版本 v${r.local}${suffix}，继续运行。`);
  }
  // 检查本身不返回失败：更新可用和查询失败由上层按提示处理，不阻塞课程任务。
  process.exit(0);
}

function isMain() {
  try {
    return path.resolve(process.argv[1] || '') === fileURLToPath(import.meta.url);
  } catch { return false; }
}

if (isMain()) await main();
