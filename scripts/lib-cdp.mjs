/**
 * lib-cdp.mjs — 学习通脚本共用的原生 CDP 连接层
 *
 * 为什么不走 web-access proxy：
 *   proxy 会对自己创建的 tab 常驻 attach，之后再从别的连接 flatten attach 会报
 *   `No target with given id found`。所以驱动器自建 tab 并独占它。
 *
 * 关键能力：Emulation.setFocusEmulationEnabled(true)
 *   让后台 tab 的 document.visibilityState 变成 visible，视频不会因窗口被遮挡而暂停，
 *   也不需要 Page.bringToFront 抢用户焦点（焦点模拟随连接断开而失效，需每次连接后重设）。
 *
 * 连接顺序：CX_CDP_WS 环境变量 > 本地常驻中继 ws://127.0.0.1:9333 > 直连 Chrome 调试端口。
 *   中继见 scripts/relay.mjs：只跟 Chrome 建一条长连接，避免每条命令都弹「允许调试」。
 *   中继没起时会自动回落直连，行为与旧版一致。
 *
 * 工作 tab 的恢复（2026-12-15 实测）：
 *   Chrome 重启 / 会话恢复后，旧 targetId 会失效，但原来的 studentstudy 页仍在。
 *   connect() 在旧 id 附加失败时，会按 .chaoxing/state.json 的 courseid 找回同课程
 *   的学习页并接管，避免误建新 tab、把旧学习页留在后台。接管只是恢复工作 tab；
 *   后续 verify/run 会重新导航，实际学习进度仍以平台 verify 的 N/M 为准。
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function devtoolsWs() {
  const cands = [];
  if (process.env.LOCALAPPDATA) {
    cands.push(path.join(process.env.LOCALAPPDATA, 'Google/Chrome/User Data/DevToolsActivePort'));
    cands.push(path.join(process.env.LOCALAPPDATA, 'Microsoft/Edge/User Data/DevToolsActivePort'));
  }
  const home = os.homedir();
  cands.push(
    path.join(home, 'Library/Application Support/Google/Chrome/DevToolsActivePort'),
    path.join(home, '.config/google-chrome/DevToolsActivePort'),
  );
  for (const p of cands) {
    try {
      const lines = fs.readFileSync(p, 'utf8').trim().split(/\r?\n/);
      if (lines[0] && lines[1]) return `ws://127.0.0.1:${lines[0]}${lines[1]}`;
    } catch { /* next */ }
  }
  throw new Error('找不到 DevToolsActivePort：Chrome 需以调试端口启动（先跑 web-access 的 check-deps.mjs）');
}

function queryValue(search, name) {
  for (const [k, v] of new URLSearchParams(search)) {
    if (k.toLowerCase() === name) return v;
  }
  return '';
}

/**
 * 从 CDP target 列表里选出可接管的同课程学习页（纯函数，供测试与 connect 共用）。
 * 只接管 studentstudy 页：不碰用户的课程首页 tab，也绝不会接管 detect 风控页。
 */
export function pickRecoverableTarget(targetInfos, courseId) {
  if (!courseId) return null;
  const id = String(courseId);
  const hits = [];
  for (const t of targetInfos || []) {
    if (!t || t.type !== 'page' || typeof t.url !== 'string') continue;
    let u;
    try { u = new URL(t.url); } catch { continue; }
    if (!/(^|\.)chaoxing\.com$/i.test(u.hostname)) continue;
    if (queryValue(u.search, 'courseid') !== id) continue;
    if (!/\/mycourse\/studentstudy/i.test(u.pathname) || !queryValue(u.search, 'chapterid')) continue;
    hits.push({ targetId: t.targetId, url: t.url });
  }
  return hits[0] || null;
}

function courseIdForWorker(targetFile) {
  if (!targetFile || path.basename(targetFile) !== 'worker-tab.txt') return '';
  try {
    const st = JSON.parse(fs.readFileSync(path.join(path.dirname(targetFile), 'state.json'), 'utf8'));
    return st.courseid ? String(st.courseid) : '';
  } catch {
    return '';
  }
}

/**
 * 连接（必要时新建）工作 tab。
 * @param {string} targetFile 保存 targetId 的文件，便于下次复用
 */
export async function connect(targetFile) {
  // 优先走本地常驻中继（只跟 Chrome 建一次连接，避免每次都要点「允许调试」），失败再直连 Chrome
  const cands = [];
  if (process.env.CX_CDP_WS) {
    cands.push(process.env.CX_CDP_WS);
  } else {
    cands.push('ws://127.0.0.1:9333');
    try { cands.push(devtoolsWs()); } catch { /* 没有 DevToolsActivePort */ }
  }
  let lastErr;
  for (const u of cands) {
    try { return await openWs(u, targetFile); } catch (e) { lastErr = e; }
  }
  throw lastErr || new Error('没有可用的 CDP 连接（中继与调试端口都不可达）');
}

export async function openWs(wsUrl, targetFile) {
  const ws = new WebSocket(wsUrl);
  let id = 0;
  const pending = new Map();
  const send = (method, params = {}, sessionId) => new Promise((res, rej) => {
    if (ws.readyState !== 1) { rej(new Error('CDP WebSocket 已断开')); return; }
    const msgId = ++id;
    pending.set(msgId, { res, rej });
    ws.send(JSON.stringify({ id: msgId, method, params, ...(sessionId ? { sessionId } : {}) }));
  });
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) {
      const { res, rej } = pending.get(m.id);
      pending.delete(m.id);
      m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result);
    }
  };
  await new Promise((res, rej) => {
    ws.onopen = res;
    ws.onerror = () => rej(new Error('CDP WebSocket 连接失败'));
    ws.onclose = () => rej(new Error('CDP WebSocket 连接在就绪前断开'));
  });
  // 已建立连接后，断线时必须拒绝所有在途请求；否则上层会永远挂在 await 上。
  ws.onclose = () => {
    const err = new Error('CDP WebSocket 连接已断开');
    for (const { rej } of pending.values()) rej(err);
    pending.clear();
  };

  const attach = async (targetId) => {
    try {
      const r = await send('Target.attachToTarget', { targetId, flatten: true });
      return r && r.sessionId ? r.sessionId : '';
    } catch (e) {
      // 仅把「该 target 不存在」当作可恢复错误；连接断开等传输错误要向上抛，交给 connect 换通道重试。
      if (ws.readyState !== 1) throw e;
      return '';
    }
  };

  let targetId = '';
  let sessionId = '';
  const saved = targetFile && fs.existsSync(targetFile) ? fs.readFileSync(targetFile, 'utf8').trim() : '';
  if (saved) {
    sessionId = await attach(saved);
    if (sessionId) targetId = saved;
  }
  if (!targetId) {
    const courseId = courseIdForWorker(targetFile);
    if (courseId) {
      try {
        const { targetInfos } = await send('Target.getTargets');
        const recovered = pickRecoverableTarget(targetInfos, courseId);
        if (recovered) {
          const recoveredSession = await attach(recovered.targetId);
          if (recoveredSession) {
            targetId = recovered.targetId;
            sessionId = recoveredSession;
            fs.writeFileSync(targetFile, targetId);
          }
        }
      } catch { /* 找不到就按原逻辑新建 */ }
    }
  }
  if (!targetId) {
    const r = await send('Target.createTarget', { url: 'about:blank', background: true });
    targetId = r.targetId;
    if (targetFile) fs.writeFileSync(targetFile, targetId);
    sessionId = await attach(targetId);
    if (!sessionId) { ws.close(); throw new Error('无法附加到新建的 CDP 工作 tab'); }
  }

  const call = (method, params) => send(method, params, sessionId);
  const ev = async (expr) => {
    const r = await call('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error('JS: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text).slice(0, 300));
    return r.result.value;
  };
  const focusOn = () => call('Emulation.setFocusEmulationEnabled', { enabled: true }).catch(() => {});
  await focusOn();

  return { send, call, ev, focusOn, targetId, sessionId, close: () => ws.close() };
}

/** 导航并等到 readyJs 为真 */
export async function navigate(s, url, { readyJs = 'true', timeoutMs = 30000, settleMs = 1200 } = {}) {
  await s.call('Page.navigate', { url });
  await sleep(settleMs);
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    try {
      if (await s.ev(`document.readyState==='complete' && (${readyJs})`)) return true;
    } catch { /* 导航中 */ }
    await sleep(700);
  }
  return false;
}
