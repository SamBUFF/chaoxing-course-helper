/**
 * lib-cdn.mjs — 视频播放线路选择的纯逻辑（便于单元测试）
 *
 * 超星播放器会把官方线路挂在 `player.options_.playlines`，形如：
 *   [{ indexorder: 0, label: '公网1', ispublic: true, prefix: 's2' },
 *    { indexorder: 1, label: '公网2', ispublic: true, prefix: 's1' },
 *    { indexorder: 1, label: '本校', url: 'http://10.x.x.x' }]
 *
 * 注意 `indexorder` 会重复，`player.selectCDN(i)` 要的是数组下标，不是 indexorder。
 * 这里只决定「下一条可尝试的公网线路」，不碰播放进度和倍速。
 */

/** 正常 2x 播放时，6 秒应前进约 12 秒；低于期望的 50% 记为偏慢。 */
export function isSlowPlayback({ advancedSeconds, elapsedSeconds, playbackRate }) {
  if (!(advancedSeconds >= 0) || !(elapsedSeconds >= 4) || !(playbackRate > 0)) return false;
  return advancedSeconds < elapsedSeconds * playbackRate * 0.5;
}

/**
 * 从 playlines 中选出下一条尚未试过的公网线路。
 * @param {Array<{label?:string,prefix?:string,ispublic?:boolean}>} lines
 * @param {string} currentPrefix 当前线路 prefix，如 s2
 * @param {Iterable<string>} triedPrefixes 已试过的 prefix（含当前线路）
 * @returns {{index:number,label:string,prefix:string,net?:string}|null}
 */
export function pickNextPlayline(lines, currentPrefix = '', triedPrefixes = []) {
  const tried = new Set(triedPrefixes || []);
  if (currentPrefix) tried.add(currentPrefix);
  for (let index = 0; index < (lines || []).length; index++) {
    const line = lines[index];
    if (!line || !line.prefix || tried.has(line.prefix)) continue;
    // 只自动切公开发线路；「本校」通常是 10.x 内网地址，校外/非校园网不可用。
    if (!line.ispublic) continue;
    return {
      index,
      label: String(line.label || line.prefix),
      prefix: String(line.prefix),
      net: line.net ? String(line.net) : '',
    };
  }
  return null;
}
