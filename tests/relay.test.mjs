import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { sleep } from '../scripts/lib-cdp.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function sendFrame(socket, obj) {
  const payload = Buffer.from(JSON.stringify(obj));
  let head;
  if (payload.length < 126) head = Buffer.from([0x81, payload.length]);
  else { head = Buffer.alloc(4); head[0] = 0x81; head[1] = 126; head.writeUInt16BE(payload.length, 2); }
  socket.write(Buffer.concat([head, payload]));
}

/** 极简 mock Chrome CDP WebSocket 服务端：只处理文本帧，自动回显 echo 请求。 */
function mockUpstream() {
  const connections = [];
  const server = http.createServer();
  server.on('upgrade', (req, socket) => {
    const accept = crypto.createHash('sha1')
      .update(req.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
    socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + accept + '\r\n\r\n');
    const conn = { socket, messages: [] };
    connections.push(conn);
    let buf = Buffer.alloc(0);
    socket.on('data', (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      while (buf.length >= 2) {
        const first = buf[0];
        let len = buf[1] & 0x7f;
        let off = 2;
        if (len === 126) { if (buf.length < 4) return; len = buf.readUInt16BE(2); off = 4; }
        const masked = (buf[1] & 0x80) !== 0;
        const maskLen = masked ? 4 : 0;
        if (buf.length < off + maskLen + len) return;
        const mask = masked ? buf.slice(off, off + 4) : null;
        const opcode = first & 0x0f;
        const payload = Buffer.from(buf.slice(off + maskLen, off + maskLen + len));
        if (mask) for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i % 4];
        buf = buf.slice(off + maskLen + len);
        if (opcode === 0x8) { socket.end(); return; }
        if (opcode !== 0x1 || !payload.length) continue;
        const msg = JSON.parse(payload.toString('utf8'));
        conn.messages.push(msg);
        if (msg.method === 'echo') sendFrame(socket, { id: msg.id, result: { tag: msg.params?.tag } });
        // method === 'never' 故意不回，用于制造在途请求
      }
    });
    socket.on('error', () => {});
  });
  return { server, connections };
}

async function waitUntil(fn, timeoutMs = 8000, label = 'condition') {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    if (await fn()) return;
    await sleep(50);
  }
  throw new Error('等待超时: ' + label);
}

test('relay 断线拒绝在途与断线期间的新请求，重连后不补发旧命令', { timeout: 20000 }, async (t) => {
  const upstream = mockUpstream();
  await new Promise((r) => upstream.server.listen(0, '127.0.0.1', r));
  const upstreamPort = upstream.server.address().port;

  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'cx-relay-test-'));
  const profile = path.join(tempRoot, 'profile');
  const chromeDir = path.join(profile, 'Google', 'Chrome', 'User Data');
  const work = path.join(tempRoot, 'work');
  fs.mkdirSync(chromeDir, { recursive: true });
  fs.mkdirSync(work, { recursive: true });
  fs.writeFileSync(path.join(chromeDir, 'DevToolsActivePort'), `${upstreamPort}\n/devtools/browser/mock\n`);

  // 先拿一个空闲端口给本地 relay
  const probe = http.createServer();
  await new Promise((r) => probe.listen(0, '127.0.0.1', r));
  const relayPort = probe.address().port;
  await new Promise((r) => probe.close(r));

  const child = spawn(process.execPath, [path.join(ROOT, 'scripts', 'relay.mjs')], {
    cwd: work,
    env: { ...process.env, LOCALAPPDATA: profile, RELAY_PORT: String(relayPort) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let relayLog = '';
  child.stdout.on('data', (d) => { relayLog += d; });
  child.stderr.on('data', (d) => { relayLog += d; });

  let ws;
  t.after(async () => {
    try { ws?.close(); } catch { /* ignore */ }
    try { child.kill(); } catch { /* ignore */ }
    await sleep(150);
    upstream.server.closeAllConnections();
    upstream.server.close();
    try { fs.rmSync(tempRoot, { recursive: true, force: true }); } catch { /* ignore */ }
  });

  await waitUntil(async () => {
    try { return (await fetch(`http://127.0.0.1:${relayPort}/`)).ok; } catch { return false; }
  }, 5000, 'relay HTTP 就绪');
  await waitUntil(() => upstream.connections.length === 1, 5000, 'relay 首次连接 mock Chrome');

  ws = new WebSocket(`ws://127.0.0.1:${relayPort}`);
  const inbox = new Map();
  const waitForId = (id, timeoutMs = 4000) => new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`等待响应超时 id=${id}; log=${relayLog}`)), timeoutMs);
    inbox.set(id, (m) => { clearTimeout(timer); resolve(m); });
  });
  ws.addEventListener('message', (ev) => {
    const m = JSON.parse(ev.data);
    const fn = inbox.get(m.id);
    if (fn) { inbox.delete(m.id); fn(m); }
  });
  await new Promise((resolve, reject) => { ws.addEventListener('open', resolve, { once: true }); ws.addEventListener('error', reject, { once: true }); });

  // 1. 正常请求
  const p1 = waitForId(101);
  ws.send(JSON.stringify({ id: 101, method: 'echo', params: { tag: 'first' } }));
  assert.deepEqual((await p1).result, { tag: 'first' });

  // 2. 在途请求遇到上游断开 → 立刻收到错误
  const p2 = waitForId(102);
  ws.send(JSON.stringify({ id: 102, method: 'never', params: { tag: 'inflight-before-drop' } }));
  await waitUntil(() => upstream.connections[0].messages.some((m) => m.params?.tag === 'inflight-before-drop'), 2000, '在途请求到达 mock');
  upstream.connections[0].socket.write(Buffer.from([0x88, 0x00])); // 服务端发 close 帧
  const r2 = await p2;
  assert.match(r2.error?.message || '', /上游连接断开/);

  // 3. 断线重连窗口内的新请求 → 立即报错，不排队
  const p3 = waitForId(103, 1000);
  ws.send(JSON.stringify({ id: 103, method: 'echo', params: { tag: 'rejected-while-down' } }));
  const r3 = await p3;
  assert.match(r3.error?.message || '', /正在重连/);
  await sleep(100);
  assert.equal(upstream.connections.flatMap((c) => c.messages).some((m) => m.params?.tag === 'rejected-while-down'), false);

  // 4. relay 5 秒后重连成功：旧请求不被补发，新请求恢复正常
  await waitUntil(() => upstream.connections.length >= 2, 8000, 'relay 重连 mock Chrome');
  await sleep(150);
  const p4 = waitForId(104);
  ws.send(JSON.stringify({ id: 104, method: 'echo', params: { tag: 'after-reconnect' } }));
  assert.deepEqual((await p4).result, { tag: 'after-reconnect' });
  const newConnTags = upstream.connections[1].messages.map((m) => m.params?.tag).filter(Boolean);
  assert.equal(newConnTags.includes('inflight-before-drop'), false);
  assert.equal(newConnTags.includes('rejected-while-down'), false);
  assert.equal(newConnTags.includes('after-reconnect'), true);
});
