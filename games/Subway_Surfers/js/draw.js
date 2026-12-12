'use strict';

/* ============================================================
 *  5. 绘制基础图元
 * ============================================================ */
function poly(pts, fill, stroke, lw) {
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw || 1; ctx.stroke(); }
}

/** 圆角矩形路径（不填充） */
function roundRectPath(x, y, w, h, r) {
  const rad = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

/** 圆角矩形路径（直接填充，颜色由 fillStyle 决定） */
function roundRectFill(x, y, w, h, r) {
  roundRectPath(x, y, w, h, r);
  ctx.fill();
}

/** 画一个立方体（带顶面、侧面、正面） */
function boxFaces(x, halfW, yBottom, yTop, z, depth, col) {
  const zn = z - depth / 2;
  const zf = z + depth / 2;

  const nbl = proj(x - halfW, yBottom, zn);
  const nbr = proj(x + halfW, yBottom, zn);
  const ntl = proj(x - halfW, yTop, zn);
  const ntr = proj(x + halfW, yTop, zn);
  const fbl = proj(x - halfW, yBottom, zf);
  const fbr = proj(x + halfW, yBottom, zf);
  const ftl = proj(x - halfW, yTop, zf);
  const ftr = proj(x + halfW, yTop, zf);

  // 顶面：只有摄像机高于物体顶部时才可见
  if (yTop < CAM_HEIGHT) {
    poly([ntl, ntr, ftr, ftl], col.top);
  }
  // 侧面
  const midX = (nbl.x + nbr.x) * 0.5;
  if (midX < cx) {
    poly([nbr, fbr, ftr, ntr], col.side);
  } else if (midX > cx) {
    poly([nbl, fbl, ftl, ntl], col.side);
  }
  // 正面
  poly([ntl, ntr, nbr, nbl], col.front, 'rgba(18,53,77,0.28)', 1.4);
}

/* ============================================================
 *  6. 场景绘制
 * ============================================================ */
const clouds = [];
for (let i = 0; i < 6; i++) {
  clouds.push({
    x: Math.random(),
    y: 0.06 + Math.random() * 0.26,
    s: 0.55 + Math.random() * 0.9,
    v: 0.004 + Math.random() * 0.008
  });
}

const SKYLINE = (function () {
  const arr = [];
  let x = 0;
  for (let i = 0; i < 34; i++) {
    const w = 34 + hash(i * 3.7) * 78;
    const h = 28 + hash(i * 9.1 + 2.5) * 118;
    arr.push({ x: x, w: w, h: h, tone: hash(i * 5.3 + 7) });
    x += w + 8 + hash(i * 2.2 + 1) * 14;
  }
  return { arr: arr, total: x };
})();

const PROP_PALETTE = [
  { front: '#f2b8c6', top: '#f9d4dd', side: '#d994a6' },
  { front: '#b9dcf5', top: '#d5ebfa', side: '#94bdda' },
  { front: '#d3c6f2', top: '#e5dcfa', side: '#b3a2dc' },
  { front: '#f7dca0', top: '#fcebc4', side: '#dcbe7c' },
  { front: '#a9e0cf', top: '#c9efe4', side: '#84c4b1' }
];

const STARS = (() => {
  const arr = [];
  for (let i = 0; i < 70; i++) {
    arr.push({ x: hash(i * 3.7) * 1.0, y: hash(i * 5.1 + 2) * 0.72, r: 0.6 + hash(i * 7.7) * 1.3, tw: hash(i * 2.3) * 6.28 });
  }
  return arr;
})();

function drawSky(dt) {
  ctx.fillStyle = skyGrad;
  ctx.fillRect(-30, -30, W + 60, horizonY + 34);

  // 星星
  if (nightAmt > 0.02) {
    for (let i = 0; i < STARS.length; i++) {
      const st = STARS[i];
      const a = nightAmt * (0.35 + 0.65 * Math.abs(Math.sin(env.t * 1.3 + st.tw)));
      ctx.globalAlpha = a;
      ctx.fillStyle = '#eaf2ff';
      ctx.beginPath();
      ctx.arc(st.x * W, st.y * horizonY, st.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // 太阳 / 月亮
  const sx = W * 0.74;
  const sy = horizonY * (envPal ? envPal.sunY : 0.34);
  const sr = Math.min(W, H) * 0.30;
  const sunRgb = envPal ? envPal.sun : '255,252,225';
  const sg = ctx.createRadialGradient(sx, sy, 0, sx, sy, sr);
  sg.addColorStop(0, 'rgba(' + sunRgb + ',0.95)');
  sg.addColorStop(0.38, 'rgba(' + sunRgb + ',0.34)');
  sg.addColorStop(1, 'rgba(' + sunRgb + ',0)');
  ctx.fillStyle = sg;
  ctx.beginPath();
  ctx.arc(sx, sy, sr, 0, Math.PI * 2);
  ctx.fill();

  // 月面（夜里画一个清晰的圆）
  if (nightAmt > 0.45) {
    ctx.globalAlpha = clamp((nightAmt - 0.45) / 0.45, 0, 1) * 0.9;
    ctx.fillStyle = 'rgba(232,240,255,0.9)';
    ctx.beginPath();
    ctx.arc(sx, sy, Math.min(W, H) * 0.052, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  // 云（夜里自动变暗）
  ctx.fillStyle = 'rgba(255,255,255,' + (0.72 - nightAmt * 0.58).toFixed(3) + ')';
  for (let i = 0; i < clouds.length; i++) {
    const c = clouds[i];
    c.x -= c.v * dt * 4;
    if (c.x < -0.25) c.x += 1.5;
    const px = c.x * W;
    const py = c.y * horizonY;
    const r = 16 * c.s;
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.arc(px + r * 1.05, py + r * 0.22, r * 0.78, 0, Math.PI * 2);
    ctx.arc(px - r * 1.0, py + r * 0.26, r * 0.66, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawSkyline() {
  const baseY = horizonY + 2;
  const total = SKYLINE.total;
  const shift = -curve * 30;
  const theme = THEMES[env.theme] || THEMES[0];
  let start = ((shift % total) + total) % total - total;

  for (let rep = 0; rep < 3; rep++) {
    const ox = start + rep * total;
    if (ox > W) break;
    for (let i = 0; i < SKYLINE.arr.length; i++) {
      const b = SKYLINE.arr[i];
      const bx = ox + b.x;
      if (bx > W || bx + b.w < 0) continue;
      ctx.fillStyle = b.tone > 0.5 ? theme.skyA : theme.skyB;
      ctx.fillRect(bx, baseY - b.h, b.w, b.h);
    }
  }
}

function drawGround() {
  ctx.fillStyle = groundGrad;
  ctx.fillRect(0, horizonY, W, H - horizonY);
}

/** 铁轨路面：交替色带 + 枕木 + 钢轨 */
function drawRoad() {
  const nearZ = -2.6;
  const theme = THEMES[env.theme] || THEMES[0];

  // 路基底色
  const bl = proj(-ROAD_HALF, 0, nearZ);
  const br = proj(ROAD_HALF, 0, nearZ);
  const fl = proj(-ROAD_HALF, 0, 55);
  const fr = proj(ROAD_HALF, 0, 55);
  poly([bl, br, fr, fl], theme.road);

  const phase = traveled % BAND_LEN;
  const baseIdx = Math.floor(traveled / BAND_LEN);

  for (let i = -4; i < BAND_COUNT; i++) {
    const z1 = i * BAND_LEN - phase;
    const z2 = z1 + BAND_LEN;
    if (z2 <= nearZ) continue;
    if (z2 > 55) break;

    const za = Math.max(z1, nearZ);
    const p1 = proj(-ROAD_HALF, 0, za);
    const p4 = proj(-ROAD_HALF, 0, z2);
    // 太扁了就停止绘制，省性能
    if (p1.y - p4.y < 0.45 && i > 6) break;

    const p2 = proj(ROAD_HALF, 0, za);
    const p3 = proj(ROAD_HALF, 0, z2);
    const idx = baseIdx + i;

    if (idx & 1) {
      poly([p1, p2, p3, p4], theme.band);
    }
    // 枕木（只在近处绘制，远处看不见）
    if (za < 26) drawSleepers(za, Math.min(z2, za + 0.3), theme);

    // 近处路缘高光
    if (za < 12) {
      const e1 = proj(ROAD_HALF - 0.06, 0, za);
      const e2 = proj(ROAD_HALF, 0, za);
      const e3 = proj(ROAD_HALF, 0, z2);
      const e4 = proj(ROAD_HALF - 0.06, 0, z2);
      poly([e1, e2, e3, e4], 'rgba(255,255,255,0.55)');
      const f1 = proj(-ROAD_HALF, 0, za);
      const f2 = proj(-ROAD_HALF + 0.06, 0, za);
      const f3 = proj(-ROAD_HALF + 0.06, 0, z2);
      const f4 = proj(-ROAD_HALF, 0, z2);
      poly([f1, f2, f3, f4], 'rgba(255,255,255,0.55)');
    }
  }

  // 隧道中段：中间车道铺空白地坪，不画枕木与钢轨
  for (let ti = 0; ti < tunnels.length; ti++) {
    const t = tunnels[ti];
    const z0 = Math.max(nearZ, t.zEnter);
    const z1 = Math.min(55, t.zExit);
    if (z1 <= z0 + 0.05) continue;
    const a = proj(-0.5, 0, z0), b = proj(0.5, 0, z0);
    const c = proj(0.5, 0, z1), d = proj(-0.5, 0, z1);
    poly([a, b, c, d], theme.road);
  }

  drawRails();
}

function drawSleepers(za, zb, theme) {
  const col = (theme || THEMES[env.theme] || THEMES[0]).sleeper;
  for (let l = 0; l < 3; l++) {
    if (l === 1 && tunnelAtZ((za + zb) / 2)) continue;
    const lx = laneX(l);
    const a = proj(lx - 0.38, 0.02, za);
    const b = proj(lx + 0.38, 0.02, za);
    const c = proj(lx + 0.38, 0.02, zb);
    const d = proj(lx - 0.38, 0.02, zb);
    poly([a, b, c, d], col);
  }
}

function drawRails() {
  const SEG = 9;
  const zStart = -2.4;
  const zEnd = 42;
  const theme = THEMES[env.theme] || THEMES[0];

  for (let l = 0; l < 3; l++) {
    const lx = laneX(l);
    for (let sgn = -1; sgn <= 1; sgn += 2) {
      const rx = lx + sgn * 0.29;
      for (let s = 0; s < SEG; s++) {
        const z1 = zStart + (zEnd - zStart) * (s / SEG);
        const z2 = zStart + (zEnd - zStart) * ((s + 1) / SEG);
        if (l === 1 && tunnelAtZ((z1 + z2) / 2)) continue;
        const p1 = proj(rx - 0.026, 0.055, z1);
        const p4 = proj(rx - 0.026, 0.055, z2);
        if (Math.abs(p1.y - p4.y) < 0.3 && s > 2) break;
        const p2 = proj(rx + 0.026, 0.055, z1);
        const p3 = proj(rx + 0.026, 0.055, z2);
        poly([p1, p2, p3, p4], s % 2 ? theme.rail : theme.rail2);
      }
    }
  }
}

/** 砖墙贴图的“镜像拼接”母版：两张图左右镜像，接缝处像素连续，避免直接平铺的断层 */
let wallTile = null;
function getWallTile() {
  if (wallTile) return wallTile;
  if (!(wallImg.complete && wallImg.naturalWidth > 2 && wallImg.naturalHeight > 2)) return null;
  const tw = wallImg.naturalWidth, th = wallImg.naturalHeight;
  wallTile = document.createElement('canvas');
  wallTile.width = tw * 2;
  wallTile.height = th;
  const g = wallTile.getContext('2d');
  g.drawImage(wallImg, 0, 0);
  g.save();
  g.translate(tw * 2, 0);
  g.scale(-1, 1);
  g.drawImage(wallImg, 0, 0);
  g.restore();
  return wallTile;
}

/**
 * 两侧连续砖墙，沿轨道一直延伸到远处。
 * 墙面按屏幕列逐段投影：每列的高度由它所在的距离决定，
 * 贴图会随墙一起后退、随距离缩小，不再像平面贴纸一样整体滑动。
 */
function drawSideProps() {
  const img = getWallTile();
  if (!img) return;

  const WALL_X = ROAD_HALF + 1.3;   // 墙面到轨道中心的距离
  const WALL_H = 2.65;              // 墙高
  const Z_NEAR = -3.4, Z_FAR = 76;
  const texW = img.width, texH = img.height;
  const TILE_W = WALL_H * (texW / Math.max(1, texH)); // 保持贴图原比例
  const CAP_H = 0.075, FOOT_H = 0.16;

  const wNear = traveled + Z_NEAR;
  const wFar = traveled + Z_FAR;
  const kFirst = Math.floor(wNear / TILE_W);
  const kLast = Math.floor(wFar / TILE_W);

  for (let side = -1; side <= 1; side += 2) {
    const x = side * WALL_X;
    const cols = [];

    // 墙面进入屏幕的位置：从这里开始逐列绘制，避免在屏幕外空转
    const entryX = side > 0 ? W + 80 : -80;
    const target = entryX - cx;
    let zEnter = Z_NEAR;
    if (Math.abs(target) > 1) {
      let bendNow = 0;
      for (let it = 0; it < 3; it++) {
        const dist = (x - camX + bendNow) * focal / target;
        zEnter = dist - CAM_BACK;
        const zb = Math.max(0, Math.min(45, zEnter));
        bendNow = curve * zb * zb * 0.0035;
      }
    }
    zEnter = Math.max(Z_NEAR, zEnter - 0.05);

    // 每列在屏幕上大约 3px 宽；近处自动加密，远处自动放稀
    for (let k = kFirst; k <= kLast; k++) {
      const tileStart = k * TILE_W;
      const tileEnd = tileStart + TILE_W;
      const zStart = Math.max(zEnter, tileStart - traveled);
      const zEnd = Math.min(Z_FAR, tileEnd - traveled);
      let z0 = zStart;
      let guard = 0;

      while (z0 < zEnd - 1e-4 && guard++ < 1600) {
        const dist = Math.max(0.2, z0 + CAM_BACK);
        let dz = 3 * dist * dist / (focal * WALL_X);
        dz = Math.max(0.002, Math.min(1.5, dz));
        const z1 = Math.min(zEnd, z0 + dz);

        const x0 = proj(x, 0, z0).x;
        const x1 = proj(x, 0, z1).x;
        const t0 = proj(x, WALL_H, z0).y;
        const b0 = proj(x, 0, z0).y;
        const t1 = proj(x, WALL_H, z1).y;
        const b1 = proj(x, 0, z1).y;

        if (Math.max(x0, x1) > -60 && Math.min(x0, x1) < W + 60) {
          cols.push({
            x0: x0, x1: x1, t0: t0, b0: b0, t1: t1, b1: b1,
            z0: z0, z1: z1,
            u0: (traveled + z0 - tileStart) / TILE_W,
            u1: (traveled + z1 - tileStart) / TILE_W
          });
        }
        z0 = z1;
      }
    }

    if (cols.length > 1) {
      const first = cols[0], last = cols[cols.length - 1];

      // 整面墙一次性裁剪，列与列之间不再单独裁剪，避免竖向接缝
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(first.x0, first.t0);
      for (let i = 1; i < cols.length; i++) ctx.lineTo(cols[i].x0, cols[i].t0);
      ctx.lineTo(last.x1, last.t1);
      ctx.lineTo(last.x1, last.b1);
      for (let i = cols.length - 1; i >= 0; i--) ctx.lineTo(cols[i].x0, cols[i].b0);
      ctx.closePath();
      ctx.clip();
      ctx.fillStyle = '#5c3528';
      ctx.fill();

      // 每列独立缩放贴图；相邻列略微重叠，盖住采样接缝
      for (let i = 0; i < cols.length; i++) {
        const c = cols[i];
        const topM = (c.t0 + c.t1) * 0.5;
        const botM = (c.b0 + c.b1) * 0.5;
        const a = c.x1 - c.x0;
        const h = botM - topM;
        if (Math.abs(a) < 0.01 || h < 0.01) continue;
        const pad = 0.9 / Math.max(0.5, Math.abs(a));
        ctx.save();
        ctx.transform(a, 0, 0, h, c.x0, topM);
        ctx.drawImage(img, c.u0 * texW, 0, (c.u1 - c.u0) * texW, texH,
          -pad, 0, 1 + pad * 2, 1);
        ctx.restore();
      }
      ctx.restore();

      // 墙顶压顶石与墙脚，沿整面墙连成一条
      const topLine = [], capLine = [], footLine = [], footTopLine = [];
      for (let i = 0; i < cols.length; i++) {
        const c = cols[i];
        topLine.push({ x: c.x0, y: c.t0 });
        capLine.push({ x: c.x0, y: proj(x, WALL_H - CAP_H, c.z0).y });
        footLine.push({ x: c.x0, y: c.b0 });
        footTopLine.push({ x: c.x0, y: proj(x, FOOT_H, c.z0).y });
      }
      topLine.push({ x: last.x1, y: last.t1 });
      capLine.push({ x: last.x1, y: proj(x, WALL_H - CAP_H, last.z1).y });
      footLine.push({ x: last.x1, y: last.b1 });
      footTopLine.push({ x: last.x1, y: proj(x, FOOT_H, last.z1).y });
      poly(topLine.concat(capLine.slice().reverse()), 'rgba(54,36,30,0.88)');
      poly(footLine.concat(footTopLine.slice().reverse()), 'rgba(52,54,60,0.8)');
    }

    // 壁柱：固定在世界坐标里的墙段立柱，给“墙在后退”提供参照
    const PIL_IN = 0.10;    // 向轨道内侧凸出
    const PIL_OUT = 0.26;   // 墙体厚度（向外）
    const PIL_D = 0.20;     // 壁柱沿 z 的厚度
    const kStart = Math.ceil(wNear / TILE_W);
    const kEnd = Math.floor(wFar / TILE_W);
    for (let k = kStart; k <= kEnd; k++) {
      const z = k * TILE_W - traveled;
      if (z > Z_NEAR + 0.2 && z < Z_FAR - 0.5) {
        const xIn = side * (WALL_X - PIL_IN);
        const xOut = side * (WALL_X + PIL_OUT);
        const zA = z - PIL_D * 0.5, zB = z + PIL_D * 0.5;

        const b0 = proj(xOut, 0, zB), t0 = proj(xOut, WALL_H, zB);
        const b1 = proj(xIn, 0, zB), t1 = proj(xIn, WALL_H, zB);
        const g = ctx.createLinearGradient(0, t0.y, 0, b0.y);
        g.addColorStop(0, 'rgba(122,86,66,0.98)');
        g.addColorStop(0.55, 'rgba(88,60,47,0.98)');
        g.addColorStop(1, 'rgba(58,38,31,0.98)');
        poly([b0, t0, t1, b1], g);

        const s0 = proj(xIn, 0, zA), s1 = proj(xIn, 0, zB);
        const s2 = proj(xIn, WALL_H, zB), s3 = proj(xIn, WALL_H, zA);
        poly([s0, s1, s2, s3], 'rgba(36,24,21,0.92)');

        ctx.strokeStyle = 'rgba(255,214,170,0.18)';
        ctx.lineWidth = Math.max(1, 0.012 * t1.s);
        ctx.beginPath();
        ctx.moveTo(s1.x, s1.y);
        ctx.lineTo(s2.x, s2.y);
        ctx.stroke();

        const c0 = proj(xOut, WALL_H, zB), c1 = proj(xIn, WALL_H, zB);
        const c2 = proj(xIn, WALL_H, zA), c3 = proj(xOut, WALL_H, zA);
        poly([c0, c1, c2, c3], 'rgba(34,22,20,0.95)');
      }
    }
  }
}

