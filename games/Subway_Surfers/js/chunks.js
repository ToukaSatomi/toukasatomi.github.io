'use strict';

/* ============================================================
 *  6b. 环境区块（街屋 / 路灯 / 广告牌 / 站台）
 *
 *  参考 Unity 工程 ChunkSpawnerManager 的“按固定长度切块”思路：
 *  沿轨道每 ENV_CHUNKS.len 个单位算一个区块，区块内容由索引哈希
 *  确定性生成（同一局每次经过同一区块看到的东西一致），玩家前进时
 *  自动绘制前方区块、丢弃身后区块，不需要额外的池对象。
 *
 *  全部是纯视觉装饰，不参与碰撞，也不改变车道与判定。
 * ============================================================ */

const ENV_WALL_X = ROAD_HALF + 1.3;   // 与 drawSideProps 中的墙面位置保持一致
const ENV_SIGN_TEXT = ['站', 'CITY', 'PARK', '→'];

function envHash(i, k) {
  const x = Math.sin((i + 0.5) * 127.1 + (k + 1) * 311.7 + envSeed * 17.13) * 43758.5453;
  return x - Math.floor(x);
}

function envChunkStart(i) {
  return i * ENV_CHUNKS.len;
}

/** 区块类型：station（站台）/ block（成排街屋）/ plain（纯围墙） */
function envChunkType(i) {
  const r = envHash(i, 0);
  if (r < ENV_CHUNKS.stationChance) return 'station';
  if (r < ENV_CHUNKS.stationChance + ENV_CHUNKS.blockChance) return 'block';
  return 'plain';
}

/** 区块内的背景建筑（世界坐标，绘制在围墙后方，只露上半截） */
function envBuildingsOf(i) {
  const type = envChunkType(i);
  const count = type === 'station' ? 1 : (type === 'block' ? 3 : 0);
  const out = [];
  for (let k = 0; k < count; k++) {
    const side = envHash(i, 10 + k * 7) < 0.5 ? -1 : 1;
    const far = envHash(i, 11 + k * 7) < 0.32;
    out.push({
      side: side,
      x: side * (far
        ? 7.4 + envHash(i, 12 + k * 7) * 3.2
        : 4.5 + envHash(i, 12 + k * 7) * 2.7),
      z: envChunkStart(i) + 4 + envHash(i, 13 + k * 7) * (ENV_CHUNKS.len - 9),
      h: ENV_CHUNKS.minHeight + envHash(i, 14 + k * 7) * (ENV_CHUNKS.maxHeight - ENV_CHUNKS.minHeight),
      idx: Math.floor(envHash(i, 15 + k * 7) * envBuildingImgs.length),
      seed: i * 13 + k
    });
  }
  return out;
}

function drawEnvBuilding(b) {
  const img = envBuildingImgs[b.idx];
  if (!img || !img.complete || img.naturalWidth < 2) return;
  const foot = proj(b.x, 0, b.zs);
  const head = proj(b.x, b.h, b.zs);
  const hp = foot.y - head.y;
  if (hp < 5) return;
  const wp = hp * (img.naturalWidth / img.naturalHeight);
  ctx.save();
  ctx.globalAlpha = clamp(1 - b.zs / 130, 0.45, 1);
  if (b.side > 0) {
    ctx.translate(foot.x, head.y);
    ctx.scale(-1, 1);
    ctx.drawImage(img, -wp / 2, 0, wp, hp);
  } else {
    ctx.drawImage(img, foot.x - wp / 2, head.y, wp, hp);
  }
  ctx.restore();
}

/** 背景建筑层：画在砖墙之前，由墙遮住下半截 */
function drawEnvBack() {
  const base = Math.floor(traveled / ENV_CHUNKS.len);
  const list = [];
  for (let i = base - ENV_CHUNKS.behind; i <= base + ENV_CHUNKS.ahead; i++) {
    const arr = envBuildingsOf(i);
    for (let k = 0; k < arr.length; k++) {
      const zs = arr[k].z - traveled;
      if (zs < -2 || zs > 96) continue;
      arr[k].zs = zs;
      list.push(arr[k]);
    }
  }
  list.sort(function (a, b) { return b.zs - a.zs; });
  for (let k = 0; k < list.length; k++) drawEnvBuilding(list[k]);
}

function drawEnvLamp(p) {
  const z = p.zs;
  const poleX = p.side * (ENV_WALL_X - 0.22);
  const col = { front: '#3a434c', top: '#59636d', side: '#2b333a' };
  boxFaces(poleX, 0.045, 0, 3.25, z, 0.09, col);
  boxFaces(p.side * (ENV_WALL_X - 0.42), 0.2, 3.16, 3.25, z, 0.08, col);
  const head = proj(p.side * (ENV_WALL_X - 0.62), 3.06, z);
  const s = head.s;
  ctx.fillStyle = '#222a30';
  roundRectPath(head.x - 0.14 * s, head.y - 0.1 * s, 0.28 * s, 0.16 * s, 0.05 * s);
  ctx.fill();
}

function drawEnvSign(p, theme) {
  const z = p.zs;
  const board = proj(p.side * 2.55, 2.25, z);
  const s = board.s;
  if (s <= 0) return;
  const w = 1.35 * s, h = 0.62 * s;
  const wall = proj(p.side * ENV_WALL_X, 2.25, z);

  ctx.strokeStyle = 'rgba(40,46,52,0.9)';
  ctx.lineWidth = Math.max(1, 0.03 * s);
  ctx.beginPath();
  ctx.moveTo(wall.x, wall.y);
  ctx.lineTo(board.x + (p.side < 0 ? w / 2 : -w / 2), board.y);
  ctx.stroke();

  ctx.fillStyle = theme.accent;
  roundRectPath(board.x - w / 2, board.y - h / 2, w, h, 0.08 * s);
  ctx.fill();
  ctx.strokeStyle = 'rgba(20,24,28,0.9)';
  ctx.lineWidth = Math.max(1, 0.02 * s);
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold ' + (0.31 * s).toFixed(1) + 'px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(p.glyph, board.x, board.y + 0.02 * s);
  ctx.textAlign = 'start';
  ctx.textBaseline = 'alphabetic';
}

function drawEnvStation(p) {
  const side = p.side;
  const zc = p.zs;
  if (zc < -8 || zc > 86) return;
  const z0 = zc - p.half, z1 = zc + p.half;
  const xIn = side * 1.98, xOut = side * 2.98;
  const deckY = 0.30;

  // 站台：顶面 + 朝轨道侧面 + 近端断面
  poly([proj(xIn, deckY, z1), proj(xOut, deckY, z1), proj(xOut, deckY, z0), proj(xIn, deckY, z0)], '#b9c1c8');
  poly([proj(xIn, 0, z1), proj(xIn, deckY, z1), proj(xIn, deckY, z0), proj(xIn, 0, z0)], '#7d8791');
  poly([proj(xIn, 0, z1), proj(xOut, 0, z1), proj(xOut, deckY, z1), proj(xIn, deckY, z1)], '#68727c');
  // 站台边缘黄线
  poly([
    proj(xIn + side * 0.07, deckY + 0.002, z1), proj(xIn + side * 0.15, deckY + 0.002, z1),
    proj(xIn + side * 0.15, deckY + 0.002, z0), proj(xIn + side * 0.07, deckY + 0.002, z0)
  ], '#f2c93a');

  // 顶棚底面（摄像机低于棚顶时能看到）
  poly([
    proj(xIn - side * 0.14, 2.72, z1), proj(xOut, 2.72, z1),
    proj(xOut, 2.72, z0), proj(xIn - side * 0.14, 2.72, z0)
  ], 'rgba(38,44,50,0.92)');
  boxFaces(side * 2.5, 0.62, 2.72, 2.92, zc, Math.max(2, z1 - z0 - 2),
    { front: '#39434c', top: '#55616c', side: '#2b323a' });

  // 立柱
  for (let k = -1; k <= 1; k++) {
    boxFaces(side * 2.72, 0.055, deckY, 2.72, zc + k * 3.1, 0.1,
      { front: '#4a545e', top: '#5f6b76', side: '#363f47' });
  }
}

/** 前景装饰层：路灯、广告牌、站台，画在围墙之后（遮挡墙脚） */
function drawEnvFront() {
  const base = Math.floor(traveled / ENV_CHUNKS.len);
  const props = [];
  for (let i = base - ENV_CHUNKS.behind; i <= base + ENV_CHUNKS.ahead; i++) {
    const start = envChunkStart(i);
    if (envHash(i, 30) < ENV_CHUNKS.signChance) {
      props.push({
        kind: 'sign',
        side: envHash(i, 31) < 0.5 ? -1 : 1,
        z: start + 6 + envHash(i, 32) * (ENV_CHUNKS.len - 12),
        glyph: ENV_SIGN_TEXT[Math.floor(envHash(i, 33) * ENV_SIGN_TEXT.length)]
      });
    }
    if (envChunkType(i) === 'station') {
      props.push({
        kind: 'station',
        side: envHash(i, 34) < 0.5 ? -1 : 1,
        z: start + ENV_CHUNKS.len * 0.5,
        half: 5.2
      });
    }
  }
  // 路灯按世界间距排布，跨区块也保持等距
  const step = ENV_CHUNKS.lampStep;
  const first = Math.floor((traveled - 8) / step) * step;
  for (let w = first; w <= traveled + 72; w += step) {
    const k = Math.round(w / step);
    props.push({ kind: 'lamp', side: k % 2 ? 1 : -1, z: w });
  }

  for (let k = 0; k < props.length; k++) props[k].zs = props[k].z - traveled;
  props.sort(function (a, b) { return b.zs - a.zs; });

  const theme = THEMES[env.theme] || THEMES[0];
  for (let k = 0; k < props.length; k++) {
    const p = props[k];
    if (p.zs < 1.4 || p.zs > 78) continue;
    if (p.kind === 'lamp') drawEnvLamp(p);
    else if (p.kind === 'sign') drawEnvSign(p, theme);
    else if (p.kind === 'station') drawEnvStation(p);
  }
}

/** 夜间灯光层：在雾/色调之后绘制，保证路灯、站台灯与窗户在夜里可见 */
function drawEnvLights() {
  if (nightAmt < 0.25) return;
  const base = Math.floor(traveled / ENV_CHUNKS.len);

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';

  // 路灯
  const step = ENV_CHUNKS.lampStep;
  const first = Math.floor((traveled - 8) / step) * step;
  for (let w = first; w <= traveled + 72; w += step) {
    const zs = w - traveled;
    if (zs < 1.4 || zs > 78) continue;
    const side = Math.round(w / step) % 2 ? 1 : -1;
    const g = proj(side * (ENV_WALL_X - 0.62), 2.98, zs);
    if (g.s > 1) radialGlow(g.x, g.y, 0.8 * g.s, '255,214,150', 0.55 * nightAmt);
  }

  // 站台雨棚灯
  for (let i = base - ENV_CHUNKS.behind; i <= base + ENV_CHUNKS.ahead; i++) {
    if (envChunkType(i) !== 'station') continue;
    const side = envHash(i, 34) < 0.5 ? -1 : 1;
    const zc = envChunkStart(i) + ENV_CHUNKS.len * 0.5 - traveled;
    if (zc < 1.4 || zc > 78) continue;
    for (let k = -1; k <= 1; k += 2) {
      const q = proj(side * 2.45, 2.5, zc + k * 2.4);
      if (q.s > 1) radialGlow(q.x, q.y, 0.62 * q.s, '255,222,160', 0.5 * nightAmt);
    }
  }

  // 背景建筑窗户（每栋 3 盏暖灯）
  for (let i = base - ENV_CHUNKS.behind; i <= base + ENV_CHUNKS.ahead; i++) {
    const arr = envBuildingsOf(i);
    for (let k2 = 0; k2 < arr.length; k2++) {
      const b = arr[k2];
      const zs = b.z - traveled;
      if (zs < 2 || zs > 78) continue;
      const img = envBuildingImgs[b.idx];
      if (!img || !img.complete || img.naturalWidth < 2) continue;
      const foot = proj(b.x, 0, zs);
      const head = proj(b.x, b.h, zs);
      const hp = foot.y - head.y;
      if (hp < 22) continue;
      const wp = hp * (img.naturalWidth / img.naturalHeight);
      const left = foot.x - wp / 2;
      for (let d = 0; d < 3; d++) {
        const u = 0.16 + envHash(b.seed, 50 + d) * 0.68;
        const v = 0.12 + envHash(b.seed, 60 + d) * 0.5;
        ctx.fillStyle = 'rgba(255,216,140,' + (0.5 * nightAmt).toFixed(3) + ')';
        ctx.fillRect(left + wp * u, head.y + hp * v, Math.max(1.5, 0.05 * foot.s), Math.max(2, 0.07 * foot.s));
      }
    }
  }

  ctx.restore();
}
