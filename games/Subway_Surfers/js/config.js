'use strict';

/* ============================================================
 *  0. 小工具
 * ============================================================ */
const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const randRange = (a, b) => a + Math.random() * (b - a);

/** 稳定伪随机：同一个 seed 永远得到同一个 0~1 结果 */
function hash(n) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

/* ============================================================
 *  1. 常量配置
 * ============================================================ */
const LANE_GAP = 1.0;      // 相邻车道在世界坐标中的间距
const ROAD_HALF = 1.78;    // 路面半宽
const CAM_BACK = 4.0;      // 摄像机在玩家身后的距离
const CAM_HEIGHT = 2.45;   // 摄像机高度（高于车顶，能看见斜坡后的车顶与前方路面）

const BASE_SPEED = 7.5;    // 初始速度（世界单位 / 秒）
const MAX_SPEED = 17;      // 速度上限
const SPEED_GAIN = 0.02;   // 每前进 1 单位增加的速度

const JUMP_V = 8.2;        // 起跳初速度（可够到车顶）
const GRAVITY = -17.5;     // 重力加速度
const SLIDE_TIME = 0.75;   // 滑铲持续时间
const SLIDE_CD = 0.35;     // 滑铲结束后的冷却

const MAX_LIVES = 2;         // 生命上限
const LIFE_REGEN_TIME = 4.2; // 受伤后回心时间
const BUMP_CD = 1.0;         // 侧撞后的短暂无敌

const SPAWN_Z = 80;        // 障碍物生成距离
const BAND_LEN = 0.8;      // 路面条纹长度
const BAND_COUNT = 42;     // 最多绘制的条带数量
const BEST_KEY = 'subway_canvas_best_v1';
const COIN_BANK_KEY = 'subway_canvas_bank_v1';
const TUTORIAL_KEY = 'subway_canvas_tutorial_v1';

/* ---------- 列车 ---------- */
const TRAIN_H = 2.15;        // 车顶高度
const TRAIN_HALF_W = 0.46;   // 车身半宽
const CAR_LEN = 2.25;        // 单节车厢长度
const CAR_GAP = 0.24;        // 车厢之间的间隙
const ROOF_GRAB = 0.74;      // 下落时“抓住”车顶的垂直容差
const TRAIN_STYLES = [
  { body: '#1f6f45', roof: '#dbe5e9', dark: '#12482c', stripe: '#efc122', win: '#2b3f52', roofMat: '#516578', roofFlat: 0.50, roofDrop: 0.12 },
  { body: '#d9622b', roof: '#e8e2d6', dark: '#a8431a', stripe: '#ffe08a', win: '#31465a', roofMat: '#717271', roofFlat: 0.40, roofDrop: 0.13 },
  { body: '#6d4fc4', roof: '#e2ddf2', dark: '#4c3492', stripe: '#c9b8ff', win: '#2c3550', roofMat: '#3c3544', roofFlat: 0.68, roofDrop: 0.11 },
  { body: '#2a8a8f', roof: '#dcecee', dark: '#1a6266', stripe: '#b7f3ef', win: '#234351', roofMat: '#5f6c43', roofFlat: 0.58, roofDrop: 0.14 }
];
/* roofFlat：中间平台占车顶全宽的比例；roofDrop：折面向外下沉的高度（世界单位） */

/* ---------- 车顶玩法参数（集中调整） ----------
 * 斜坡长度、车顶长度、车顶间隙、空中横移、高度差、道具密度、
 * 斜坡车概率、连续车顶段数都在这里改，改完刷新页面生效。 */
const ROOF = {
  rampLen: 3.2,       // 斜坡长度
  rampHeight: TRAIN_H,// 斜坡顶端高度（正常等于车厢顶面高度）
  rampChance: 0.45,   // 多节静止列车带斜坡车厢的概率
  longChance: 0.7,    // 带斜坡的列车中，使用长车厢车顶的概率
  longLen: 9.0,       // 长车厢车顶长度（约 4 个普通车厢）
  gap: 2.5,           // 两段车顶之间的间隙宽度
  airMoves: 1,        // 一次跳跃中允许的换道次数（空中横向调整）
  jumpLateral: LANE_GAP, // 一次车顶跳跃允许的最大横向位移（世界单位）
  heightDiff: 0,      // 后一段车顶相对前一段的高度差（>0 表示抬高）
  coinStep: 1.5,      // 车顶金币间距
  coinChance: 0.8,    // 长车顶生成金币的概率
  powerChance: 0.06,  // 长车顶生成道具的概率
  maxChain: 2,        // 连续车顶最多段数（1 = 只有斜坡车顶，不生成可跳车顶）
  rampSlow: 0.88,     // 跑上斜坡时的前进速度系数
  grab: 0.16,         // 空中落到平面车顶的抓地容差（比斜坡更严格）
  sneakerJump: 1.9    // 弹跳鞋跳跃倍率：足够越过车顶，可直接落上普通车厢
};

/* 斜坡 / 车顶阶段的俯视相机：抬高并后拉，地面仍用 CAM_HEIGHT / CAM_BACK */
const ROOF_CAM_HEIGHT = 6.2;
const ROOF_CAM_BACK = 6.5;

/* ---------- 车顶跑酷挑战关卡 ---------- */
const ROOF_RUN = {
  gap: 2.6,              // 相邻长车厢车顶之间的空隙
  len: 14.5,             // 每段车顶的平直长度（保证最高车速也不会跳过整段）
  segments: 18,          // 连续长车厢段数
  // 相邻两段最多跨一条车道，保证空中一次换道就能接上
  lanePattern: [1, 0, 1, 1, 2, 1, 2, 2, 1, 0, 1, 0, 0, 1, 2, 2, 1, 0, 1, 2, 1, 1]
};

/* ---------- 开局教学（参考工程 tutorialChunk） ---------- */
const TUTORIAL_ROWS = [
  { type: 'low', lane: 1, tip: '↑ / 上滑 跳过矮障碍' },
  { type: 'high', lane: 1, tip: '↓ / 下滑 滑铲穿过横杆' },
  { type: 'train', lane: 1, tip: '← → 换道躲开列车' },
  { type: 'ramp', lane: 0, tip: '从斜坡跑上车顶，到尽头会自动落地' }
];

/* ---------- 隧道 ---------- */
const TUNNEL_CEIL = 4.4;     // 隧道净高
const TUNNEL_HALF_W = 1.58;  // 隧道半宽（中间立柱 + 左右两条可走隧道）
const TUNNEL_PILLAR_FIRST = 4.0;   // 洞内第一根立柱距入口
const TUNNEL_PILLAR_GAP = 12.5;    // 立柱间距：中间车道可借此空隙躲车
const TUNNEL_PILLAR_GAP_LONG = TUNNEL_PILLAR_GAP * 3; // 长隧道立柱间距 = 短隧道 ×3
const TUNNEL_PILLAR_D = 0.5;       // 立柱沿 z 的厚度
const TUNNEL_PILLAR_HW = 0.36;     // 立柱半宽
const TUNNEL_LEN_MIN = 20;         // 短隧道长度下限（原隧道长度）
const TUNNEL_LEN_MAX = 33;         // 短隧道长度上限
const TUNNEL_LONG_MULT = 10;       // 长隧道 = 短隧道长度 × 10
const TUNNEL_LONG_CHANCE = 0.3;    // 长隧道出现概率
const TUNNEL_TRAIN_EXTRA = 0.45;   // 洞内短车的迎面速度（相对隧道额外加速，×当前速度）
const TUNNEL_TRAIN_CHANCE = 0.62;  // 两根立柱之间出现一列短车的概率
const TUNNEL_LONG_TRAIN_CHANCE = 0.92;        // 长隧道每段立柱区间的来车概率
const TUNNEL_LONG_TRAIN_SECOND_CHANCE = 0.6;  // 长隧道同侧边道再追加一列的概率
const TUNNEL_LONG_TRAIN_GAP = 7;              // 长隧道同侧两列车的间距

/* ---------- 喷气背包参数（集中定义，调这里即可） ---------- */
const JET = {
  spawnWeight: 5,        // 刷新权重：与滑板、弹跳鞋同为 5
  maxOnScreen: 1,        // 同一屏幕最多同时存在 1 个喷气背包
  duration: 7,           // 飞行持续时间（秒），默认 6~8
  takeoffTime: 0.32,     // 从地面平滑升到巡航高度的时间（0.2~0.4 秒）
  landTime: 0.9,         // 从巡航高度平滑降到地面的时间
  cruiseAlt: 6.8,        // 巡航高度（翻倍后的高空）
  minAlt: 5.2,           // 飞行中的最低高度（仍高于车顶）
  maxAlt: 12.4,          // 最大飞行高度（翻倍）
  tunnelClear: 5.35,     // 飞越隧道所需的脚下高度（高于隧道拱顶）
  speedMult: 4,          // 飞行中的前进速度倍率
  coinInterval: 0.06,    // 高空金币每批间隔（秒）
  coinZ: 46,             // 高空金币生成距离
  climbSpeed: 6.0,       // 按 ↑ 时的上升速度（世界单位/秒）
  sinkSpeed: 5.0,        // 按 ↓ 时的下降速度
  altitudeStep: 1.15,    // 每次点按 ↑ / ↓ 调整的目标高度
  laneSpeed: 16,         // 飞行中换道横向插值速度（与地面手感一致）
  warnTime: 1.8,         // 结束前预警时间（1.5~2 秒）
  landTolerance: 0.32,   // 落地判定高度容差
  guidePad: 1.0,         // 落地安全判定的纵向容差（米）
  stack: {
    magnet: true,        // 飞行中磁铁继续生效，可吸附金币
    double: true,        // 飞行中金币仍享受双倍得分
    shield: true,        // 滑板护盾保留，落地撞击可抵挡一次
    refresh: true        // 再次拾取只刷新持续时间，不叠加飞行状态
  }
};

/* ---------- 道具 ---------- */
const POWER_INFO = {
  magnet:     { name: '磁铁',     glyph: 'U',  dur: 10, color: '#3fd0ff' },
  double:     { name: '双倍分',   glyph: '×2', dur: 12, color: '#ffd23f' },
  sneakers:   { name: '弹跳鞋',   glyph: '鞋', dur: 10, color: '#63e07a' },
  jetpack:    { name: '喷气背包', glyph: '飞', dur: JET.duration, color: '#ff8a3d' },
  skateboard: { name: '滑板护盾', glyph: '板', dur: 0,  color: '#b98cff' },
  key:        { name: '复活钥匙', glyph: '钥', dur: 0,  color: '#ff6b8a' }
};
const POWER_WEIGHTS = [
  ['magnet', 10], ['double', 10], ['sneakers', 5],
  ['jetpack', JET.spawnWeight], ['skateboard', 5], ['key', 1]
];
/* 钥匙 : 滑板 : 喷气背包 : 磁铁 : 双倍 = 1 : 5 : 5 : 10；弹跳鞋按 5 保留刷新 */
const MAGNET_RANGE = 14;

/* ---------- 环境：昼夜 4 个色板关键帧 ---------- */
const ENV_STOPS = [
  { sky: ['#79cde8', '#bdeaf7', '#eafbff'], ground: ['#d9eddc', '#9ecdb2'], fog: '236,251,255', sun: '255,252,225', tint: '#ffffff', night: 0, sunY: 0.34 },
  { sky: ['#59619d', '#e79a6d', '#ffcf9a'], ground: ['#c7b2a0', '#8d7a6c'], fog: '255,208,162', sun: '255,178,96', tint: '#ffc7a2', night: 0.16, sunY: 0.50 },
  { sky: ['#081026', '#111e3a', '#24385c'], ground: ['#31404c', '#21303a'], fog: '146,178,214', sun: '214,230,255', tint: '#7d88ba', night: 1, sunY: 0.30 },
  { sky: ['#4b5c96', '#a8bce6', '#ffd9d8'], ground: ['#c4d2ce', '#93aab0'], fog: '226,236,248', sun: '255,236,220', tint: '#ccd6f0', night: 0.24, sunY: 0.22 }
];

/* ---------- 环境：3 套原创主题（只改配色，不影响判定） ---------- */
const THEMES = [
  {
    name: '都市霓虹',
    road: '#c3c4c0', band: '#d1d2cd', sleeper: '#a98a63', rail: '#86929f', rail2: '#a8b5c2',
    skyA: 'rgba(150,189,222,0.85)', skyB: 'rgba(176,209,236,0.85)',
    accent: '#ff4fa8', glow: '255,90,180'
  },
  {
    name: '工业隧道',
    road: '#b3aca1', band: '#c3bcb1', sleeper: '#8d6a4a', rail: '#7e7a76', rail2: '#9e9890',
    skyA: 'rgba(126,118,116,0.9)', skyB: 'rgba(152,143,138,0.9)',
    accent: '#ffb03c', glow: '255,176,60'
  },
  {
    name: '冰雪轨道',
    road: '#d8e7ef', band: '#e9f4fa', sleeper: '#9fb9c8', rail: '#93a9b6', rail2: '#bfd5df',
    skyA: 'rgba(176,205,226,0.85)', skyB: 'rgba(202,226,242,0.85)',
    accent: '#43d7ff', glow: '80,210,255'
  }
];

/* ---------- 环境区块（参考 ChunkSpawnerManager 的随机区块思路） ----------
 * 沿轨道按固定长度切块，每块按索引确定性生成建筑 / 路灯 / 站台，
 * 玩家前进时自动补充前方区块，不需要额外的对象池状态。 */
const ENV_CHUNKS = {
  len: 36,              // 单个区块长度（世界单位）
  behind: 1,            // 玩家身后仍然绘制的区块数
  ahead: 4,             // 玩家前方提前绘制的区块数
  stationChance: 0.2,   // 出现站台雨棚的区块概率
  blockChance: 0.45,    // 出现成排街屋的区块概率（其余为纯围墙段）
  lampStep: 13,         // 路灯间距
  signChance: 0.4,      // 每个区块出现墙面广告牌的概率
  minHeight: 5.6,       // 背景建筑最小高度
  maxHeight: 9.8        // 背景建筑最大高度
};

/** 车道号 -> 世界坐标 X（0/1/2 三车道） */
const laneX = (lane) => (lane - 1) * LANE_GAP;

/* ------------------------------------------------------------
 *  官方素材接入（可选开关）
 *
 *  本文件内部不包含任何 SYBO 的官方图片或商标。
 *  如果你持有官方素材的使用授权，把图片放到同目录 assets/ 下，
 *  再把 USE_CUSTOM_ART 改成 true，游戏会自动换成官方美术：
 *
 *    assets/player.png   角色（透明底，脚底贴图片底边、水平居中）
 *    assets/coin.png     金币
 *    assets/train.png    全高障碍（列车）
 *    assets/barrier.png  低矮障碍
 *    assets/beam.png     高空横梁
 *    assets/logo.png     开始界面标题图
 *
 *  任何一张图缺失都不会报错，会自动回退到内置矢量画法。
 * ------------------------------------------------------------ */
/* ---- 素材版本：更新素材后改这里，强制浏览器重新拉取 ---- */
const ASSET_VERSION = '20261213a';
const ASSET_VER = '?v=' + ASSET_VERSION;

/* 单文件版会注入 data: URI；多文件版继续用相对路径 */
function assetSrc(path) {
  const embedded = window.GAME_EMBEDDED_ASSETS;
  if (embedded && embedded[path]) return embedded[path];
  return path + ASSET_VER;
}

function assetIsInline(src) {
  return /^(data|blob):/i.test(src);
}

/* ------------------------------------------------------------
 * 弱网素材加载
 * 1) 优先读 Cache Storage（同一版本只下载一次）
 * 2) 同源加载失败后自动切换 jsDelivr 镜像（gcore / testingcf）
 * 3) 每次请求有超时，失败按退避重试
 * 4) 网络恢复 / 页面重新可见时，再次尝试未完成的贴图
 * ------------------------------------------------------------ */
const ASSET_CACHE_NAME = 'subway-assets-' + ASSET_VERSION;
/* 仓库/游戏路径变更时，这里也要同步修改 */
const ASSET_CDN_BASES = [
  'https://gcore.jsdelivr.net/gh/ToukaSatomi/toukasatomi.github.io@main/games/Subway_Surfers/',
  'https://testingcf.jsdelivr.net/gh/ToukaSatomi/toukasatomi.github.io@main/games/Subway_Surfers/'
];
const ASSET_RETRY_DELAYS = [0, 700, 1600, 3200, 6000, 10000, 15000, 22000];
const ASSET_MAX_ATTEMPTS = 9;
const ASSET_TIMEOUT = 7000;
const assetSprites = [];
const assetStartedAt = Date.now();
let assetStatusTimer = 0;

function assetCanFetch() {
  return (location.protocol === 'http:' || location.protocol === 'https:') &&
    typeof fetch === 'function';
}

function assetSources(src) {
  const list = [src];
  if (!assetIsInline(src) && (location.protocol === 'http:' || location.protocol === 'https:')) {
    const rel = src.replace(/^\.\//, '');
    for (let i = 0; i < ASSET_CDN_BASES.length; i++) list.push(ASSET_CDN_BASES[i] + rel);
  }
  return list;
}

function assetCacheSupported() {
  return typeof caches !== 'undefined' && typeof Response !== 'undefined';
}

function assetCacheOpen() {
  if (!assetCacheSupported()) return Promise.resolve(null);
  return caches.open(ASSET_CACHE_NAME).catch(function () { return null; });
}

function assetCacheCleanup() {
  if (!assetCacheSupported()) return;
  caches.keys().then(function (keys) {
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      if (k.indexOf('subway-assets-') === 0 && k !== ASSET_CACHE_NAME) caches.delete(k);
    }
  }).catch(function () {});
}

function assetCacheLookup(urls) {
  return assetCacheOpen().then(function (cache) {
    if (!cache) return null;
    let chain = Promise.resolve(null);
    urls.forEach(function (url) {
      chain = chain.then(function (found) {
        if (found) return found;
        return cache.match(url).then(function (res) {
          if (!res || !res.ok) return null;
          return res.blob().then(function (blob) {
            return blob && blob.size ? { url: url, blob: blob } : null;
          }).catch(function () { return null; });
        });
      });
    });
    return chain;
  }).catch(function () { return null; });
}

function assetCachePut(url, blob) {
  if (!assetCacheSupported()) return;
  assetCacheOpen().then(function (cache) {
    if (!cache) return;
    const headers = { 'Content-Type': blob.type || 'image/png' };
    cache.put(url, new Response(blob, { headers: headers })).catch(function () {});
  }).catch(function () {});
}

function assetCacheDelete(url) {
  assetCacheOpen().then(function (cache) {
    if (cache) return cache.delete(url);
  }).catch(function () {});
}

function assetRetryUrl(url, n) {
  if (!n) return url;
  return url + (url.indexOf('?') >= 0 ? '&' : '?') + 'r=' + n + '_' + Date.now();
}

function applyBlobToSprite(state, blob) {
  return new Promise(function (resolve, reject) {
    const img = state.img;
    const objUrl = URL.createObjectURL(blob);
    let settled = false;
    function cleanup() { img.onload = null; img.onerror = null; }
    img.onload = function () {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(objUrl);
    };
    img.onerror = function () {
      if (settled) return;
      settled = true;
      cleanup();
      URL.revokeObjectURL(objUrl);
      reject(new Error('decode'));
    };
    img.src = objUrl;
  });
}

function applyDirectToSprite(state, url) {
  return new Promise(function (resolve, reject) {
    const img = state.img;
    let settled = false;
    const timer = setTimeout(function () {
      if (settled) return;
      settled = true;
      img.onload = null;
      img.onerror = null;
      img.src = '';
      reject(new Error('timeout'));
    }, ASSET_TIMEOUT);
    img.onload = function () {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      img.onload = null;
      img.onerror = null;
      resolve();
    };
    img.onerror = function () {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      img.onload = null;
      img.onerror = null;
      reject(new Error('load'));
    };
    img.src = url;
  });
}

function fetchAssetBlob(url) {
  return new Promise(function (resolve, reject) {
    if (typeof fetch !== 'function') { reject(new Error('no-fetch')); return; }
    let ctrl = null;
    try { ctrl = new AbortController(); } catch (e) { ctrl = null; }
    const timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, ASSET_TIMEOUT);
    fetch(url, ctrl ? { signal: ctrl.signal } : {}).then(function (res) {
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.blob();
    }).then(function (blob) {
      clearTimeout(timer);
      if (!blob || !blob.size) throw new Error('empty');
      resolve(blob);
    }).catch(function (err) {
      clearTimeout(timer);
      reject(err);
    });
  });
}

function finishAsset(state) {
  if (state.ok) return;
  state.ok = true;
  state.done = true;
  if (state.timer) {
    clearTimeout(state.timer);
    state.timer = 0;
  }
  if (state.onload) {
    try { state.onload(); } catch (e) { /* 忽略贴图回调异常 */ }
  }
  queueAssetStatus();
}

function scheduleAssetAttempt(state, immediate) {
  if (state.ok || state.done || state.loading || state.checking || state.timer) return;
  if (state.attempt >= ASSET_MAX_ATTEMPTS) { state.done = true; return; }
  const delay = immediate ? 0 :
    ASSET_RETRY_DELAYS[Math.min(state.attempt - 1, ASSET_RETRY_DELAYS.length - 1)];
  state.timer = setTimeout(function () {
    state.timer = 0;
    runAssetAttempt(state);
  }, delay);
}

function runAssetAttempt(state) {
  if (state.ok || state.done || state.loading) return;
  if (assetCanFetch() && !navigator.onLine) return;   // 恢复联网时由 online 事件重新启动
  const candidate = state.candidates[state.attempt % state.candidates.length];
  const attemptNo = state.attempt++;
  const inline = assetIsInline(candidate);
  const url = inline ? candidate : assetRetryUrl(candidate, attemptNo);
  state.loading = true;
  let task;
  if (inline) {
    task = applyDirectToSprite(state, url);
  } else if (assetCanFetch()) {
    task = fetchAssetBlob(url).then(function (blob) {
      return applyBlobToSprite(state, blob).then(function () {
        assetCachePut(candidate, blob);
      });
    });
  } else {
    task = applyDirectToSprite(state, url);
  }
  task.then(function () {
    state.loading = false;
    finishAsset(state);
  }).catch(function () {
    state.loading = false;
    scheduleAssetAttempt(state, false);
    queueAssetStatus();
  });
}

function startAssetLoad(state) {
  if (state.ok || state.loading || state.checking || state.timer) return;
  state.done = false;
  if (assetIsInline(state.candidates[0]) || !assetCacheSupported()) {
    scheduleAssetAttempt(state, true);
    return;
  }
  state.checking = true;
  assetCacheLookup(state.candidates).then(function (hit) {
    state.checking = false;
    if (state.ok) return;
    if (!hit) {
      scheduleAssetAttempt(state, true);
      return;
    }
    state.loading = true;
    applyBlobToSprite(state, hit.blob).then(function () {
      state.loading = false;
      finishAsset(state);
    }).catch(function () {
      state.loading = false;
      assetCacheDelete(hit.url);
      scheduleAssetAttempt(state, true);
    });
  }).catch(function () {
    state.checking = false;
    scheduleAssetAttempt(state, true);
  });
}

function retryPendingAssets() {
  for (let i = 0; i < assetSprites.length; i++) {
    const s = assetSprites[i];
    if (s.ok || s.loading || s.checking || s.timer) continue;
    s.attempt = 0;
    s.done = false;
    startAssetLoad(s);
  }
  queueAssetStatus();
}

/** 开始界面上的弱网提示：全部贴图加载完成后自动隐藏 */
function updateAssetStatus() {
  const el = document.getElementById('assetState');
  if (!el) return;
  let pending = 0, retrying = 0, failed = 0;
  for (let i = 0; i < assetSprites.length; i++) {
    const s = assetSprites[i];
    if (s.ok) continue;
    pending++;
    if (s.done) failed++;
    if (s.attempt > 0) retrying++;
  }
  if (!pending) {
    el.classList.add('hidden');
    el.classList.remove('retry');
    return;
  }
  if (Date.now() - assetStartedAt < 1500) {
    el.classList.add('hidden');
    return;
  }
  el.classList.remove('hidden');
  if (failed > 0) {
    el.textContent = '部分素材未加载，联网后会自动重试';
    el.classList.add('retry');
  } else if (retrying > 0) {
    el.textContent = '网络较慢，正在重试素材…';
    el.classList.add('retry');
  } else {
    el.textContent = '素材加载中…';
    el.classList.remove('retry');
  }
}

function queueAssetStatus() {
  if (assetStatusTimer) return;
  assetStatusTimer = setTimeout(function () {
    assetStatusTimer = 0;
    updateAssetStatus();
  }, 120);
}

/** 创建图片：缓存优先 + 超时重试 + 镜像备用源，弱网也能逐步补齐贴图 */
function makeSprite(src, onload) {
  const img = new Image();
  const state = {
    img: img, src: src, onload: onload || null,
    candidates: assetSources(src), attempt: 0,
    ok: false, done: false, loading: false, checking: false, timer: 0
  };
  assetSprites.push(state);
  startAssetLoad(state);
  queueAssetStatus();
  return img;
}

assetCacheCleanup();
window.addEventListener('online', retryPendingAssets);
document.addEventListener('visibilitychange', function () {
  if (!document.hidden) retryPendingAssets();
});
setInterval(function () {
  if (!document.hidden) retryPendingAssets();
}, 60000);
setTimeout(updateAssetStatus, 1700);

/* 调试用：查看每张贴图是否加载成功 */
window.assetLoadReport = function () {
  return assetSprites.map(function (s) {
    return { src: s.src, ok: s.ok, done: s.done, attempt: s.attempt };
  });
};

/* ---- 主角贴图：由 Blender 从 deepseek_pure.blend 烘焙（256x320，8 帧跑步循环） ---- */
const HERO_RUN_SRC = assetSrc('assets/sprites/hero_run.png');
const HERO_JUMP_SRC = assetSrc('assets/sprites/hero_jump.png');
const HERO_SLIDE_SRC = assetSrc('assets/sprites/hero_slide.png');

const heroRunImg = makeSprite(HERO_RUN_SRC);
const heroJumpImg = makeSprite(HERO_JUMP_SRC);
const heroSlideImg = makeSprite(HERO_SLIDE_SRC);

/* ---- 列车贴图：由 RailRush 工程的 subway_train.usdz 渲染（透明背景） ---- */
const TRAIN_FRONT_SRC = assetSrc('assets/sprites/train_front.png');
const trainFrontImg = makeSprite(TRAIN_FRONT_SRC);

/* ---- 金币 / 街景贴图：RailRush 工程 USDZ 渲染（透明背景） ---- */
const COIN_SRC = assetSrc('assets/sprites/coin.png');
const coinImg = makeSprite(COIN_SRC);
const BLDG_SHOP_SRC = assetSrc('assets/sprites/bldg_shop.png');
const bldgShopImg = makeSprite(BLDG_SHOP_SRC);
const BLDG_CITY_SRC = assetSrc('assets/sprites/bldg_city.png');
const bldgCityImg = makeSprite(BLDG_CITY_SRC);
const BLDG_APT_SRC = assetSrc('assets/sprites/bldg_apt.png');
const bldgAptImg = makeSprite(BLDG_APT_SRC);
const GRAFFITI_WALL_SRC = assetSrc('assets/sprites/graffiti_wall.png');
const wallImg = makeSprite(GRAFFITI_WALL_SRC);


/* ---- 音频：RailRush 背景音乐与音效（base64 内嵌） ---- */
const MUSIC_SRC = assetSrc('assets/audio/music.mp3');
const SFX_JUMP_SRC = assetSrc('assets/audio/sfx_jump.mp3');
const SFX_COIN_SRC = assetSrc('assets/audio/sfx_coin.mp3');
const SFX_CRASH_SRC = assetSrc('assets/audio/sfx_crash.mp3');
const music = new Audio(MUSIC_SRC);
music.loop = true;
music.volume = 0.28;
music.preload = 'none';   // 先保证贴图带宽，点击开始时再加载音乐
const sfxJump = new Audio(SFX_JUMP_SRC);
const sfxCoin = new Audio(SFX_COIN_SRC);
const sfxCrash = new Audio(SFX_CRASH_SRC);

/* ---- 另外三种列车涂装：RailRush 渲染车头贴图 ---- */
const TRAIN_ORANGE_SRC = assetSrc('assets/sprites/train_orange.png');
const trainOrangeImg = makeSprite(TRAIN_ORANGE_SRC);
const TRAIN_PURPLE_SRC = assetSrc('assets/sprites/train_purple.png');
const trainPurpleImg = makeSprite(TRAIN_PURPLE_SRC);
const TRAIN_GREEN_SRC = assetSrc('assets/sprites/train_green.png');
const trainGreenImg = makeSprite(TRAIN_GREEN_SRC);

/* ---- 车顶俯视贴图：subway_train.usdz 顶部渲染，一节车一张 ---- */
const TRAIN_ROOF_SRC = assetSrc('assets/sprites/train_roof.png');
const trainRoofImg = makeSprite(TRAIN_ROOF_SRC);

const trainImgs = [trainFrontImg, trainOrangeImg, trainPurpleImg, trainGreenImg];

/* ---- 环境建筑贴图池：现有街景大楼 + TS 版 house1-5.glb 渲染贴图 ---- */
const envHouseImgs = [];
for (let hk = 1; hk <= 5; hk++) {
  envHouseImgs.push(makeSprite(assetSrc('assets/env/house' + hk + '.png')));
}
const envBuildingImgs = [bldgShopImg, bldgCityImg, bldgAptImg].concat(envHouseImgs);

/* ---- 开始界面头像：RailRush 跑者 ---- */
const AVATAR_SRC = assetSrc('assets/sprites/avatar.png');
const avatarImg = makeSprite(AVATAR_SRC, function () { drawAvatar(); });

const USE_CUSTOM_ART = false;
const ART_FILES = {
  player: 'assets/player.png',
  coin: 'assets/coin.png',
  train: 'assets/train.png',
  barrier: 'assets/barrier.png',
  beam: 'assets/beam.png',
  logo: 'assets/logo.png'
};
const art = {};

function loadArt() {
  if (!USE_CUSTOM_ART) return;
  Object.keys(ART_FILES).forEach(function (key) {
    const img = new Image();
    img.onload = function () {
      art[key] = img;
      if (key === 'logo') applyLogo(img);
    };
    img.src = ART_FILES[key];
  });
}

function applyLogo(img) {
  const el = document.querySelector('#startScreen .logo');
  if (!el) return;
  el.style.background = 'none';
  el.style.width = '70%';
  el.style.margin = '0 auto';
  el.innerHTML = '';
  const im = new Image();
  im.src = img.src;
  im.alt = '地铁跑酷';
  im.style.width = '100%';
  im.style.height = 'auto';
  im.style.display = 'block';
  el.appendChild(im);
}

/** 开始界面的正脸头像：蓝色长卷发 + 鲸鳍耳 + 女仆头饰 + 藏青女仆装 */
function drawAvatar() {
  const cv = $('avatar');
  if (!cv) return;
  const g = cv.getContext('2d');

  // RailRush 跑者头像（图片就绪后优先使用）
  if (avatarImg.complete && avatarImg.naturalWidth > 0) {
    g.clearRect(0, 0, 128, 128);
    g.save();
    g.beginPath();
    g.arc(64, 64, 64, 0, Math.PI * 2);
    g.clip();
    const abg = g.createLinearGradient(0, 0, 0, 128);
    abg.addColorStop(0, '#eaf7fd');
    abg.addColorStop(1, '#a9d8f0');
    g.fillStyle = abg;
    g.fillRect(0, 0, 128, 128);
    g.drawImage(avatarImg, 0, 0, 128, 128);
    g.restore();
    return;
  }

  // 头像图未就绪：优先用跑步首帧，仍不可用则显示中性占位
  if (heroRunImg.complete && heroRunImg.naturalWidth > 0) {
    g.clearRect(0, 0, 128, 128);
    g.save();
    g.beginPath();
    g.arc(64, 64, 64, 0, Math.PI * 2);
    g.clip();
    g.fillStyle = '#eaf7fd';
    g.fillRect(0, 0, 128, 128);
    const fw = heroRunImg.naturalWidth / 8;
    g.drawImage(heroRunImg, 0, 0, fw, heroRunImg.naturalHeight, 4, 6, 120, 140);
    g.restore();
    return;
  }

  g.clearRect(0, 0, 128, 128);
  g.fillStyle = '#dff2fb';
  g.fillRect(0, 0, 128, 128);
  g.fillStyle = '#12354d';
  g.font = '800 46px "PingFang SC", "Microsoft YaHei", system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('跑', 64, 66);
  return;

  // 旧矢量头像（已停用，保留源码备查）
  const SKIN = '#f7d6bb';
  const SKIN_SH = '#e7b997';
  const DRESS = '#222e55';
  const WHITE = '#f8fafd';

  g.clearRect(0, 0, 128, 128);
  g.save();
  g.beginPath();
  g.arc(64, 64, 64, 0, Math.PI * 2);
  g.clip();

  // 背景
  const bg = g.createLinearGradient(0, 0, 0, 128);
  bg.addColorStop(0, '#eaf7fd');
  bg.addColorStop(1, '#a9d8f0');
  g.fillStyle = bg;
  g.fillRect(0, 0, 128, 128);

  // 身后的大波浪长发
  const hg = g.createLinearGradient(0, 20, 0, 128);
  hg.addColorStop(0, '#2f4f93');
  hg.addColorStop(0.5, '#4879c1');
  hg.addColorStop(1, '#8cc4ec');
  g.fillStyle = hg;
  g.beginPath();
  g.moveTo(64, 24);
  g.bezierCurveTo(42, 22, 26, 38, 28, 64);
  g.bezierCurveTo(24, 84, 18, 100, 24, 118);
  g.bezierCurveTo(40, 127, 88, 127, 104, 118);
  g.bezierCurveTo(110, 100, 104, 84, 100, 64);
  g.bezierCurveTo(102, 38, 86, 22, 64, 24);
  g.closePath();
  g.fill();
  // 发丝
  g.lineCap = 'round';
  g.strokeStyle = 'rgba(205,236,255,0.45)';
  g.lineWidth = 2.4;
  g.beginPath();
  g.moveTo(32, 46);
  g.bezierCurveTo(26, 72, 30, 96, 26, 116);
  g.stroke();
  g.beginPath();
  g.moveTo(96, 46);
  g.bezierCurveTo(102, 72, 98, 96, 102, 116);
  g.stroke();
  g.strokeStyle = 'rgba(24,44,88,0.22)';
  g.beginPath();
  g.moveTo(40, 50);
  g.bezierCurveTo(36, 74, 42, 100, 38, 118);
  g.stroke();
  g.beginPath();
  g.moveTo(88, 50);
  g.bezierCurveTo(92, 74, 86, 100, 90, 118);
  g.stroke();

  // 脖子
  g.fillStyle = SKIN_SH;
  g.fillRect(55, 84, 18, 20);

  // 肩膀（藏青女仆装）
  g.fillStyle = DRESS;
  g.beginPath();
  g.moveTo(0, 128);
  g.lineTo(0, 118);
  g.bezierCurveTo(8, 104, 26, 98, 44, 96);
  g.quadraticCurveTo(64, 108, 84, 96);
  g.bezierCurveTo(102, 98, 120, 104, 128, 118);
  g.lineTo(128, 128);
  g.closePath();
  g.fill();

  // 白色围裙上缘
  g.fillStyle = WHITE;
  g.beginPath();
  g.moveTo(46, 112);
  g.quadraticCurveTo(64, 105, 82, 112);
  g.lineTo(86, 128);
  g.lineTo(42, 128);
  g.closePath();
  g.fill();

  // 鲸鳍耳
  function fin(dir) {
    g.save();
    g.translate(64, 66);
    g.scale(dir, 1);
    g.fillStyle = '#263a63';
    g.beginPath();
    g.moveTo(20, -9);
    g.quadraticCurveTo(36, -20, 48, -6);
    g.quadraticCurveTo(40, 2, 26, 6);
    g.quadraticCurveTo(21, -1, 20, -9);
    g.closePath();
    g.fill();
    g.strokeStyle = 'rgba(150,190,240,0.35)';
    g.lineWidth = 1.4;
    g.beginPath();
    g.moveTo(24, -7);
    g.quadraticCurveTo(36, -13, 45, -5);
    g.stroke();
    g.fillStyle = WHITE;
    g.beginPath();
    g.arc(27, 2, 4.2, 0, Math.PI * 2);
    g.fill();
    g.beginPath();
    g.arc(34, -0.5, 3.6, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }
  fin(-1);
  fin(1);

  // 脸
  g.fillStyle = SKIN;
  g.beginPath();
  g.ellipse(64, 62, 26, 30, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = 'rgba(214,160,124,0.16)';
  g.beginPath();
  g.ellipse(64, 86, 17, 7, 0, 0, Math.PI);
  g.fill();

  // 刘海
  g.fillStyle = '#31528f';
  g.beginPath();
  g.moveTo(36, 60);
  g.bezierCurveTo(30, 30, 48, 18, 64, 18);
  g.bezierCurveTo(80, 18, 98, 30, 92, 60);
  g.bezierCurveTo(90, 48, 86, 40, 80, 36);
  g.quadraticCurveTo(72, 44, 64, 42);
  g.quadraticCurveTo(56, 44, 48, 36);
  g.bezierCurveTo(42, 40, 38, 48, 36, 60);
  g.closePath();
  g.fill();
  // 两侧长发
  g.beginPath();
  g.moveTo(35, 48);
  g.quadraticCurveTo(30, 66, 33, 84);
  g.quadraticCurveTo(39, 70, 40, 54);
  g.closePath();
  g.fill();
  g.beginPath();
  g.moveTo(93, 48);
  g.quadraticCurveTo(98, 66, 95, 84);
  g.quadraticCurveTo(89, 70, 88, 54);
  g.closePath();
  g.fill();
  // 刘海高光
  g.fillStyle = 'rgba(255,255,255,0.12)';
  g.beginPath();
  g.ellipse(52, 33, 15, 5.5, -0.35, 0, Math.PI * 2);
  g.fill();

  // 眉毛
  g.strokeStyle = '#2c4a80';
  g.lineWidth = 2.2;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(45, 50);
  g.quadraticCurveTo(50, 46.5, 55, 49);
  g.moveTo(73, 49);
  g.quadraticCurveTo(78, 46.5, 83, 50);
  g.stroke();

  // 眼睛
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.ellipse(51, 62, 7.5, 8.5, 0, 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.ellipse(77, 62, 7.5, 8.5, 0, 0, Math.PI * 2);
  g.fill();
  const ig = g.createLinearGradient(0, 54, 0, 72);
  ig.addColorStop(0, '#1e4a86');
  ig.addColorStop(0.5, '#3f7fc4');
  ig.addColorStop(1, '#8fd0f0');
  g.fillStyle = ig;
  g.beginPath();
  g.ellipse(51, 63, 5.4, 6.6, 0, 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.ellipse(77, 63, 5.4, 6.6, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#14305c';
  g.beginPath();
  g.ellipse(51, 63.5, 2.4, 3.2, 0, 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.ellipse(77, 63.5, 2.4, 3.2, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.arc(49, 60, 1.9, 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.arc(75, 60, 1.9, 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.arc(53, 66, 1, 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.arc(79, 66, 1, 0, Math.PI * 2);
  g.fill();
  // 上眼睑
  g.strokeStyle = '#233a66';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(44, 55);
  g.quadraticCurveTo(51, 51.8, 58, 55);
  g.moveTo(70, 55);
  g.quadraticCurveTo(77, 51.8, 84, 55);
  g.stroke();

  // 腮红
  g.fillStyle = 'rgba(240,150,150,0.20)';
  g.beginPath();
  g.ellipse(44, 76, 7, 4, 0, 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.ellipse(84, 76, 7, 4, 0, 0, Math.PI * 2);
  g.fill();

  // 鼻子
  g.strokeStyle = 'rgba(200,145,110,0.7)';
  g.lineWidth = 1.6;
  g.beginPath();
  g.moveTo(63, 73);
  g.quadraticCurveTo(65, 75.5, 67, 74);
  g.stroke();

  // 嘴
  g.fillStyle = '#c95f63';
  g.beginPath();
  g.moveTo(59, 80);
  g.quadraticCurveTo(64, 86, 69, 80);
  g.quadraticCurveTo(64, 83, 59, 80);
  g.closePath();
  g.fill();

  // 白色女仆头饰
  g.strokeStyle = WHITE;
  g.lineWidth = 6;
  g.beginPath();
  g.arc(64, 60, 31, Math.PI * 1.12, Math.PI * 1.88);
  g.stroke();
  g.fillStyle = WHITE;
  for (let i = 0; i <= 6; i++) {
    const a = Math.PI * 1.10 + Math.PI * 0.80 * (i / 6);
    g.beginPath();
    g.arc(64 + Math.cos(a) * 35, 60 + Math.sin(a) * 35, 2.6, 0, Math.PI * 2);
    g.fill();
  }
  // 头饰上的小蝴蝶结
  g.fillStyle = '#2b4373';
  g.beginPath();
  g.ellipse(36, 42, 7, 4.5, -0.5, 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.ellipse(43, 49, 7, 4.5, 0.7, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#1f3355';
  g.beginPath();
  g.arc(39.5, 45.5, 3, 0, Math.PI * 2);
  g.fill();

  // 头顶的呆毛（鲸喷）
  g.strokeStyle = '#3c62a6';
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(64, 20);
  g.bezierCurveTo(66, 8, 78, 6, 76, 15);
  g.bezierCurveTo(75, 20, 68, 18, 68, 13);
  g.stroke();

  g.restore();
}

/** 把图片按广告牌方式贴进世界：底边对齐 yBottom，顶边对齐 yTop */
function drawBillboard(img, x, yBottom, yTop, z) {
  const base = proj(x, yBottom, z);
  const top = proj(x, yTop, z);
  const h = base.y - top.y;
  if (h <= 0.5) return;
  const w = h * (img.width / Math.max(1, img.height));
  ctx.drawImage(img, base.x - w / 2, top.y, w, h);
}

