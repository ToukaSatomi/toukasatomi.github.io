'use strict';

/* ============================================================
 *  7. 障碍物 / 金币 / 角色
 * ============================================================ */
function radialGlow(x, y, r, rgb, a) {
  if (r <= 0.5) return;
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, 'rgba(' + rgb + ',' + a + ')');
  g.addColorStop(1, 'rgba(' + rgb + ',0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

/** 列车侧面：车贴着镜头经过时仍然可见 */
function drawTrainSide(o, zn, zf, style) {
  if (zf <= 0.15) return;
  const zA = Math.max(0.18, zn);
  if (zf <= zA + 0.01) return;

  const sideX = o.x < camX ? o.x + TRAIN_HALF_W : o.x - TRAIN_HALF_W;
  const p1 = proj(sideX, 0, zA), p2 = proj(sideX, TRAIN_H, zA);
  const p3 = proj(sideX, TRAIN_H, zf), p4 = proj(sideX, 0, zf);
  if (Math.min(p1.x, p3.x) > W + 120 || Math.max(p1.x, p3.x) < -120) return;

  // 车身：近处偏暗、远处提亮，避免整块纯色“纸片”
  const bodyGrad = ctx.createLinearGradient(p1.x, p1.y, p3.x, p3.y);
  bodyGrad.addColorStop(0, style.dark);
  bodyGrad.addColorStop(0.55, style.body);
  bodyGrad.addColorStop(1, style.body);
  poly([p1, p2, p3, p4], bodyGrad);

  // 车顶浅色檐
  const t1 = proj(sideX, TRAIN_H - 0.18, zA), t2 = proj(sideX, TRAIN_H, zA);
  const t3 = proj(sideX, TRAIN_H, zf), t4 = proj(sideX, TRAIN_H - 0.18, zf);
  poly([t1, t2, t3, t4], 'rgba(150,161,167,0.95)');

  // 腰线
  const s1 = proj(sideX, 0.94, zA), s2 = proj(sideX, 1.08, zA);
  const s3 = proj(sideX, 1.08, zf), s4 = proj(sideX, 0.94, zf);
  poly([s1, s2, s3, s4], style.stripe);

  // 统一按“车段”画车窗、车门和接缝；长车厢也按普通车厢节距分段
  const carLen = o.carLen || CAR_LEN;
  const gap = o.gap || CAR_GAP;
  const stepZ = carLen + gap;
  const segNum = o.long ? Math.max(1, Math.ceil(o.depth / stepZ)) : (o.cars || 1);

  for (let c = 0; c < segNum; c++) {
    const zc = zn + c * stepZ;
    if (zc > zf) break;

    const band = function (hLow, hHigh, off1, off2, fill, stroke) {
      const z1 = Math.max(zA, zc + off1);
      const z2 = Math.min(zf, zc + off2);
      if (z2 <= z1 + 0.005) return;
      poly([
        proj(sideX, hLow, z1), proj(sideX, hHigh, z1),
        proj(sideX, hHigh, z2), proj(sideX, hLow, z2)
      ], fill, stroke, 1);
    };

    // 两扇侧窗
    band(1.34, 1.80, 0.28, 0.72, style.win);
    band(1.34, 1.80, 1.62, 2.06, style.win);
    // 中间车门 + 门上小窗
    band(0.34, 1.88, 0.94, 1.48, 'rgba(10,24,31,0.55)');
    band(1.32, 1.64, 1.02, 1.40, 'rgba(150,185,200,0.35)');
    // 门缝
    const zmid = zc + 1.21;
    if (zmid > zA && zmid < zf) {
      const m1 = proj(sideX, 0.34, zmid), m2 = proj(sideX, 1.88, zmid);
      ctx.strokeStyle = 'rgba(6,14,18,0.6)';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(m1.x, m1.y); ctx.lineTo(m2.x, m2.y); ctx.stroke();
    }
    // 车厢接缝
    if (c > 0) {
      const zs = zc - gap / 2;
      if (zs > zA && zs < zf) {
        const q1 = proj(sideX, 0.08, zs), q2 = proj(sideX, TRAIN_H - 0.06, zs);
        ctx.strokeStyle = 'rgba(6,14,18,0.55)';
        ctx.lineWidth = Math.max(1, 0.018 * q1.s);
        ctx.beginPath(); ctx.moveTo(q1.x, q1.y); ctx.lineTo(q2.x, q2.y); ctx.stroke();
      }
    }
  }

  // 窗下饰条
  const r1 = proj(sideX, 1.26, zA), r2 = proj(sideX, 1.31, zA);
  const r3 = proj(sideX, 1.31, zf), r4 = proj(sideX, 1.26, zf);
  poly([r1, r2, r3, r4], 'rgba(255,255,255,0.16)');

  // 底部转向架暗影
  const b1 = proj(sideX, 0, zA), b2 = proj(sideX, 0.22, zA);
  const b3 = proj(sideX, 0.22, zf), b4 = proj(sideX, 0, zf);
  poly([b1, b2, b3, b4], 'rgba(16,22,28,0.55)');
}

const roofTileCache = new Map();

/** 按涂装把车顶金属贴图染成与车头顶部边缘相近的材质 */
function getRoofTile(style) {
  if (!style || !style.roofMat) return trainRoofImg;
  if (roofTileCache.has(style)) return roofTileCache.get(style);
  if (!(trainRoofImg.complete && trainRoofImg.naturalWidth > 0)) return null;
  const c = document.createElement('canvas');
  c.width = trainRoofImg.naturalWidth;
  c.height = trainRoofImg.naturalHeight;
  const g = c.getContext('2d');
  g.drawImage(trainRoofImg, 0, 0);
  g.globalCompositeOperation = 'source-atop';
  g.globalAlpha = 0.62;
  g.fillStyle = style.roofMat;
  g.fillRect(0, 0, c.width, c.height);
  g.globalAlpha = 1;
  g.globalCompositeOperation = 'source-over';
  roofTileCache.set(style, c);
  return c;
}

/** 车顶：中间平台贴图 + 两侧多面体斜面，材质跟随该车头顶部 */
function drawTrainRoof(o, zn, zf, style, roofY) {
  const zA = Math.max(0.05, zn);
  if (zf <= zA) return;
  const hy = roofY || TRAIN_H;
  const flatFrac = style.roofFlat || 0.6;
  const dropH = style.roofDrop || 0.12;
  const edgeY = hy - dropH;
  const x0 = o.x - TRAIN_HALF_W, x1 = o.x + TRAIN_HALF_W;
  const flatHalf = flatFrac * TRAIN_HALF_W;
  const xC0 = o.x - flatHalf, xC1 = o.x + flatHalf;
  const a = proj(xC0, hy, zA), b = proj(xC1, hy, zA);
  const c = proj(xC1, hy, zf), d = proj(xC0, hy, zf);

  const img = getRoofTile(style);
  const mat = style.roofMat || '#516578';
  const carLen = o.carLen || CAR_LEN;
  const gap = (typeof o.gap === 'number') ? o.gap : CAR_GAP;
  const step = carLen + gap;

  // 两侧斜面：把顶面做成多面体，边缘低于中间平台
  for (let sd = -1; sd <= 1; sd += 2) {
    const xOut = sd < 0 ? x0 : x1;
    const xIn = sd < 0 ? xC0 : xC1;
    const o0 = proj(xOut, edgeY, zA), i0 = proj(xIn, hy, zA);
    const i1 = proj(xIn, hy, zf), o1 = proj(xOut, edgeY, zf);
    const g = ctx.createLinearGradient(i0.x, i0.y, o0.x, o0.y);
    g.addColorStop(0, mixColor(mat, '#ffffff', 0.12));
    g.addColorStop(1, mixColor(mat, '#000000', sd < 0 ? 0.24 : 0.36));
    poly([o0, i0, i1, o1], g);
  }

  // 中间平台只裁剪一次，贴图条带之间不会留下竖向接缝
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.lineTo(c.x, c.y);
  ctx.lineTo(d.x, d.y);
  ctx.closePath();
  ctx.clip();

  // 材质底色：贴图未就绪时也不会露出空白
  const deck = ctx.createLinearGradient(a.x, a.y, d.x, d.y);
  deck.addColorStop(0, mixColor(mat, '#000000', 0.12));
  deck.addColorStop(0.55, mat);
  deck.addColorStop(1, mixColor(mat, '#ffffff', 0.22));
  ctx.fillStyle = deck;
  ctx.fill();

  if (img && img.complete && img.naturalWidth > 0) {
    const texW = img.naturalWidth, texH = img.naturalHeight;
    let z = zA;
    let guard = 0;
    while (z < zf - 1e-4 && guard++ < 500) {
      const dist = Math.max(0.2, z + CAM_BACK);
      const dh = Math.max(0.5, Math.abs(camY - hy));
      let dz = 3 * dist * dist / (focal * dh);
      dz = Math.max(0.02, Math.min(1.5, dz));
      let z1 = Math.min(zf, z + dz);

      // 不跨车厢边界，保证每节车正好循环一张贴图
      const cs = Math.floor((z - zn) / step);
      const base = zn + cs * step;
      const carEnd = base + step;
      if (z1 > carEnd) z1 = carEnd;
      if (z1 <= z + 1e-4) { z = carEnd; continue; }

      const xl0 = proj(xC0, hy, z).x, xr0 = proj(xC1, hy, z).x;
      const xl1 = proj(xC0, hy, z1).x, xr1 = proj(xC1, hy, z1).x;
      const y0 = proj(xC0, hy, z).y, y1 = proj(xC0, hy, z1).y;

      if (Math.max(xl0, xr0, xl1, xr1) > -40 && Math.min(xl0, xr0, xl1, xr1) < W + 40) {
        const v0 = clamp((z - base) / step, 0, 1);
        const v1 = clamp((z1 - base) / step, 0, 1);
        const my = y1 - y0;
        if (Math.abs(my) > 0.01 && Math.abs(xr0 - xl0) > 0.01) {
          const padV = 0.8 / Math.max(1, Math.abs(my));
          ctx.save();
          ctx.transform(xr0 - xl0, 0, (xl1 + xr1 - xl0 - xr0) * 0.5, my, xl0, y0);
          ctx.drawImage(img, 0, v0 * texH, texW, Math.max(0.5, (v1 - v0) * texH),
            -0.003, -padV, 1.006, 1 + padV * 2);
          ctx.restore();
        }
      }
      z = z1;
    }
  }
  ctx.restore();

  // 平台与斜面的棱线
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  for (let sd = -1; sd <= 1; sd += 2) {
    const ex = sd < 0 ? xC0 : xC1;
    const e1 = proj(ex, hy + 0.004, zA), e2 = proj(ex, hy + 0.004, zf);
    ctx.lineWidth = Math.max(1, 0.008 * e1.s);
    ctx.beginPath();
    ctx.moveTo(e1.x, e1.y);
    ctx.lineTo(e2.x, e2.y);
    ctx.stroke();
  }

  // 前缘高光（只覆盖中间平台）
  poly([a, b, proj(xC1, hy, Math.min(zf, zA + 0.35)), proj(xC0, hy, Math.min(zf, zA + 0.35))], 'rgba(255,255,255,0.22)');

  // 横向车厢接缝
  const cars = o.cars || 1;
  ctx.strokeStyle = 'rgba(22,32,38,0.45)';
  for (let i = 1; i < cars; i++) {
    const zc = zn + i * step - gap / 2;
    if (zc < zA || zc > zf) continue;
    const e = proj(xC0, hy, zc), f = proj(xC1, hy, zc);
    ctx.lineWidth = Math.max(1, 0.016 * e.s);
    ctx.beginPath();
    ctx.moveTo(e.x, e.y);
    ctx.lineTo(f.x, f.y);
    ctx.stroke();
  }
}

/**
 * 长车厢车顶：顶面 + 侧边高亮 + 末端跳台信标。
 * 无论玩家是否站在上面都绘制，远处也能看出哪里可以落脚。
 */
function drawLongRoof(o, zn, zf, style) {
  const h = roofHeightOf(o);
  const zA = Math.max(0.05, zn);
  if (zf <= zA + 0.05) return;
  const x0 = o.x - TRAIN_HALF_W, x1 = o.x + TRAIN_HALF_W;
  const flatHalf = (style.roofFlat || 0.6) * TRAIN_HALF_W;
  const xC0 = o.x - flatHalf, xC1 = o.x + flatHalf;
  const edgeY = h - (style.roofDrop || 0.12);

  if (h > TRAIN_H + 0.01) {
    // 抬高平台：补一圈围板
    for (let s = -1; s <= 1; s += 2) {
      const x = o.x + s * TRAIN_HALF_W;
      const a = proj(x, TRAIN_H, zA), b = proj(x, h, zA);
      const c = proj(x, h, zf), d = proj(x, TRAIN_H, zf);
      poly([a, b, c, d], style.dark);
    }
    // 前沿封板
    const za = Math.max(0.08, zn);
    poly([
      proj(x0, TRAIN_H, za), proj(x1, TRAIN_H, za),
      proj(x1, h, za), proj(x0, h, za)
    ], style.body);
  }

  drawTrainRoof(o, zn, zf, style, h);

  // 车顶横向接缝，让长度更清楚
  ctx.strokeStyle = 'rgba(52,66,76,0.5)';
  for (let z = zn + CAR_LEN + CAR_GAP; z < zf - 0.2; z += CAR_LEN + CAR_GAP) {
    if (z < zA) continue;
    const e = proj(xC0, h + 0.005, z), f = proj(xC1, h + 0.005, z);
    ctx.lineWidth = Math.max(1, 0.012 * e.s);
    ctx.beginPath();
    ctx.moveTo(e.x, e.y);
    ctx.lineTo(f.x, f.y);
    ctx.stroke();
  }

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';

  // 两侧高亮边线：沿斜面外缘，标记车顶边界
  for (let s = -1; s <= 1; s += 2) {
    const x = o.x + s * (TRAIN_HALF_W - 0.012);
    const e1 = proj(x, edgeY + 0.02, zA), e2 = proj(x, edgeY + 0.02, zf);
    ctx.strokeStyle = 'rgba(112,238,255,0.9)';
    ctx.lineWidth = Math.max(1.6, 0.03 * e1.s);
    ctx.beginPath();
    ctx.moveTo(e1.x, e1.y);
    ctx.lineTo(e2.x, e2.y);
    ctx.stroke();
  }

  // 前端 / 末端的横边，远处就能看出平台范围
  const ze = Math.max(zA, Math.min(zf, zn));
  const a1 = proj(xC0, h + 0.02, ze), a2 = proj(xC1, h + 0.02, ze);
  ctx.strokeStyle = 'rgba(255,210,74,0.9)';
  ctx.lineWidth = Math.max(1.6, 0.03 * a1.s);
  ctx.beginPath();
  ctx.moveTo(a1.x, a1.y);
  ctx.lineTo(a2.x, a2.y);
  ctx.stroke();

  if (zf > 0.6) {
    const b1 = proj(xC0, h + 0.02, zf), b2 = proj(xC1, h + 0.02, zf);
    ctx.strokeStyle = 'rgba(255,168,60,0.95)';
    ctx.lineWidth = Math.max(2, 0.035 * b1.s);
    ctx.beginPath();
    ctx.moveTo(b1.x, b1.y);
    ctx.lineTo(b2.x, b2.y);
    ctx.stroke();

    // 末端两角的警示信标：从地面看也能看见车顶到这里结束
    for (let s = -1; s <= 1; s += 2) {
      const x = o.x + s * (TRAIN_HALF_W - 0.02);
      const p = proj(x, h, zf);
      const q = proj(x, h + 0.9, zf);
      ctx.strokeStyle = 'rgba(255,190,60,0.9)';
      ctx.lineWidth = Math.max(1.5, 0.026 * p.s);
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(q.x, q.y);
      ctx.stroke();
      const flag = proj(x - s * 0.28, h + 0.8, zf);
      ctx.strokeStyle = 'rgba(255,214,90,0.95)';
      ctx.beginPath();
      ctx.moveTo(q.x, q.y);
      ctx.lineTo(flag.x, flag.y);
      ctx.stroke();
      radialGlow(q.x, q.y, 0.12 * q.s, '255,196,70', 0.55);
    }
  }
  ctx.restore();
}

/** 用贴图画列车：多节车厢、侧面、车顶、迎面头灯 */
function drawTrain(o) {
  const timg = trainImgs[o.variant || 0];
  if (!(timg && timg.complete && timg.naturalWidth > 0)) return false;

  const d = o.depth || 2.2;
  const zn = o.z - d / 2;
  const zf = o.z + d / 2;
  if (zf < -0.8) return true;

  const style = TRAIN_STYLES[(o.variant || 0) % TRAIN_STYLES.length];

  // 侧面（站在车顶上时侧面临近摄像机，会投影成贯穿屏幕的尖刺，省略）
  if (o !== roofTrain) drawTrainSide(o, zn, zf, style);

  // 车顶先画：车顶在车头正面后方，晚画会盖住车头造成穿模
  if (o.long) drawLongRoof(o, zn, zf, style);
  else drawTrainRoof(o, zn, zf, style, roofHeightOf(o));

  // 迎面列车整体提亮（只作用于车头贴图）
  const bright = o.moving;
  if (bright) {
    ctx.save();
    ctx.filter = 'brightness(1.38) saturate(1.18)';
  }

  // 只画最靠近玩家的一节车头正面；后方车厢被前车挡住，逐节画会互相穿模
  const zc = zn;
  if (zc >= 0.08 && zc <= 102 && o !== roofTrain) {
    const bl = proj(o.x - TRAIN_HALF_W, 0, zc);
    const tr = proj(o.x + TRAIN_HALF_W, TRAIN_H, zc);
    const w = tr.x - bl.x, h = bl.y - tr.y;
    if (w >= 0.8 && h >= 0.8) {
      // 车头贴图顶部是圆肩：按同一条折面轮廓补顶盖，让车顶折面与正面画的折面接上
      const flatFrac = style.roofFlat || 0.6;
      const dropPx = (style.roofDrop || 0.12) * bl.s;
      const capMat = style.roofMat || '#516578';
      const xFlatL = bl.x + (0.5 - flatFrac * 0.5) * w;
      const xFlatR = bl.x + (0.5 + flatFrac * 0.5) * w;
      const capGrad = ctx.createLinearGradient(0, tr.y, 0, tr.y + dropPx);
      capGrad.addColorStop(0, mixColor(capMat, '#ffffff', 0.16));
      capGrad.addColorStop(1, mixColor(capMat, '#000000', 0.30));
      ctx.fillStyle = capGrad;
      ctx.beginPath();
      ctx.moveTo(bl.x, tr.y);
      ctx.lineTo(bl.x, tr.y + dropPx);
      ctx.lineTo(xFlatL, tr.y);
      ctx.lineTo(xFlatR, tr.y);
      ctx.lineTo(tr.x, tr.y + dropPx);
      ctx.lineTo(tr.x, tr.y);
      ctx.closePath();
      ctx.fill();
      ctx.drawImage(timg, bl.x, tr.y, w, h);
    }
  }

  if (bright) ctx.restore();

  // 斜坡车厢位于车头前方，最后画以正确遮挡车头
  drawTrainRamp(o, zn);

  // 迎面车灯：更亮、会闪，车顶再加一颗红色警示灯
  if (o.moving && zn > -0.6) {
    const pulse = 0.62 + 0.38 * Math.sin(env.t * 16 + o.z * 1.7);
    const p1 = proj(o.x - 0.20, 0.60, zn);
    const p2 = proj(o.x + 0.20, 0.60, zn);
    const r = 0.34 * p1.s;
    ctx.globalCompositeOperation = 'lighter';
    radialGlow(p1.x, p1.y, r, '255,244,190', (0.7 * pulse).toFixed(3));
    radialGlow(p2.x, p2.y, r, '255,244,190', (0.7 * pulse).toFixed(3));
    radialGlow(p1.x, p1.y, r * 0.34, '255,255,255', (0.9 * pulse).toFixed(3));
    radialGlow(p2.x, p2.y, r * 0.34, '255,255,255', (0.9 * pulse).toFixed(3));
    const bp = proj(o.x, TRAIN_H - 0.08, zn);
    const flash = 0.35 + 0.65 * Math.abs(Math.sin(env.t * 7 + o.z));
    radialGlow(bp.x, bp.y, 0.26 * bp.s, '255,70,60', flash.toFixed(3));
    ctx.globalCompositeOperation = 'source-over';
  }

  return true;
}

/** 斜坡车厢：从坡底一路跑到车顶 */
function drawTrainRamp(o, zn) {
  if (!o.ramp) return;
  const base = zn - o.rampLen;
  if (zn < 0.05) return;
  // 近端不要截在玩家前方：坡面要一直铺到玩家脚下，
  // 否则上坡时黄色坡面会从前方“升起”并吞掉角色，看起来像走进斜坡里再弹上车顶。
  const zA = Math.max(-0.35, base);
  const zB = zn;
  if (zB <= zA + 0.02) return;
  const hTop = roofHeightOf(o);

  const hA = hTop * clamp((zA - base) / o.rampLen, 0, 1);
  const x0 = o.x - TRAIN_HALF_W, x1 = o.x + TRAIN_HALF_W;
  const sideX = o.x < camX ? x1 : x0;

  // 侧板：只画到玩家身前一点，避免近处侧板在屏幕下方拖出一条“挂下来的布”
  const zSide = Math.max(0.02, zA);
  const hSide = hTop * clamp((zSide - base) / o.rampLen, 0, 1);
  const s1 = proj(sideX, 0, zSide), s2 = proj(sideX, hSide, zSide);
  const s3 = proj(sideX, hTop, zB), s4 = proj(sideX, 0, zB);
  poly([s1, s2, s3, s4], '#2b3134');

  // 坡面：黄色防滑板，与白色车顶明确区分
  const a = proj(x0, hA + 0.02, zA), b = proj(x1, hA + 0.02, zA);
  const c = proj(x1, hTop + 0.02, zB), d = proj(x0, hTop + 0.02, zB);
  poly([a, b, c, d], '#dfa71b');

  // 深色防滑横条
  ctx.strokeStyle = 'rgba(24,28,26,0.72)';
  for (let t = 0.14; t < 1; t += 0.16) {
    const z = base + o.rampLen * t;
    if (z < zA || z > zB) continue;
    const h = hTop * t + 0.03;
    const p1 = proj(x0, h, z), p2 = proj(x1, h, z);
    ctx.lineWidth = Math.max(1.5, 0.026 * p1.s);
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.stroke();
  }

  // 两侧黑边，强调“坡道”轮廓
  for (let s = -1; s <= 1; s += 2) {
    const x = o.x + s * (TRAIN_HALF_W - 0.03);
    const e1 = proj(x, hA + 0.03, zA), e2 = proj(x, hTop + 0.03, zB);
    ctx.strokeStyle = 'rgba(18,22,24,0.9)';
    ctx.lineWidth = Math.max(2, 0.04 * e1.s);
    ctx.beginPath();
    ctx.moveTo(e1.x, e1.y);
    ctx.lineTo(e2.x, e2.y);
    ctx.stroke();
  }

  // 上坡箭头：远处也能看出“这里能跑上车顶”
  ctx.save();
  ctx.strokeStyle = 'rgba(24,28,30,0.9)';
  for (let i = 0; i < 3; i++) {
    const t = 0.3 + i * 0.22;
    const z = base + o.rampLen * t;
    if (z < zA + 0.12 || z > zB - 0.12) continue;
    const h = hTop * t + 0.045;
    const tip = proj(o.x, h, Math.min(zB, z + 0.2));
    const l = proj(o.x - 0.19, h, z - 0.14);
    const r = proj(o.x + 0.19, h, z - 0.14);
    ctx.lineWidth = Math.max(1.5, 0.03 * tip.s);
    ctx.beginPath();
    ctx.moveTo(l.x, l.y);
    ctx.lineTo(tip.x, tip.y);
    ctx.lineTo(r.x, r.y);
    ctx.stroke();
  }
  ctx.restore();
}

function drawEntities() {
  const all = [];
  for (let i = 0; i < obstacles.length; i++) all.push(obstacles[i]);
  for (let i = 0; i < pickups.length; i++) if (!pickups[i].dead) all.push(pickups[i]);
  for (let i = 0; i < powerups.length; i++) if (!powerups[i].dead) all.push(powerups[i]);
  // 按“最近的一面”排序，长列车不会盖住更近的物体
  all.sort((a, b) => (b.z - (b.depth || 0) / 2) - (a.z - (a.depth || 0) / 2));

  for (let i = 0; i < all.length; i++) {
    const e = all[i];
    if (e.z > 110 || e.z < -8) continue;
    if (e.kind === 'coin') drawCoin(e);
    else if (e.kind === 'power') drawPowerup(e);
    else drawObstacle(e);
  }
}

function drawObstacle(o) {
  const d = o.depth || 0.6;
  // 远处淡入、完全跑过去之后淡出，避免突然出现/消失
  let alpha = clamp((revealZ() - o.z) / 20, 0, 1);
  if (o.z < 0) alpha *= clamp((o.z + d / 2 + 1.4) / (d / 2 + 1.4), 0, 1);
  if (o.ghost) alpha *= 0.3;
  if (o.broken) alpha *= 0.32;
  if (alpha <= 0.01) return;
  ctx.globalAlpha = alpha;

  if (o.type === 'low') {
    // 低矮障碍：跳跃通过
    if (art.barrier) {
      drawBillboard(art.barrier, o.x, 0, 0.62, o.z);
    } else {
      boxFaces(o.x, 0.46, 0, 0.62, o.z, d, {
        front: '#ff6b4a', top: '#ffb199', side: '#d94b26'
      });
      const zn = o.z - d / 2;
      const q1 = proj(o.x - 0.46, 0.20, zn);
      const q2 = proj(o.x + 0.46, 0.20, zn);
      const q3 = proj(o.x + 0.46, 0.36, zn);
      const q4 = proj(o.x - 0.46, 0.36, zn);
      poly([q1, q2, q3, q4], 'rgba(255,255,255,0.92)');
    }

  } else if (o.type === 'high') {
    // 高空横梁：滑铲通过
    if (art.beam) {
      drawBillboard(art.beam, o.x, 0, 2.5, o.z);
    } else {
      const col = { front: '#9a7bf5', top: '#d6c7ff', side: '#6f4fd6' };
      boxFaces(o.x - 0.50, 0.075, 0, 2.6, o.z, 0.18, col);   // 左立柱
      boxFaces(o.x + 0.50, 0.075, 0, 2.6, o.z, 0.18, col);   // 右立柱
      boxFaces(o.x, 0.55, 1.15, 1.85, o.z, d, col);          // 横梁
      const zn = o.z - d / 2;
      const q1 = proj(o.x - 0.55, 1.30, zn);
      const q2 = proj(o.x + 0.55, 1.30, zn);
      const q3 = proj(o.x + 0.55, 1.44, zn);
      const q4 = proj(o.x - 0.55, 1.44, zn);
      poly([q1, q2, q3, q4], 'rgba(255,214,90,0.95)');
    }

  } else if (!drawTrain(o)) {
    // 兜底：贴图未加载时用矢量车头
    // 全高障碍：RailRush 渲染的地铁/棚车车头（四种涂装），只能换道
    const timg = trainImgs[o.variant || 0];
    if (art.train) {
      drawBillboard(art.train, o.x, 0, 2.2, o.z - d / 2);
    } else if (timg.complete && timg.naturalWidth > 0) {
      // 3D 渲染车头贴图，按列车正面矩形拉伸
      const zn = o.z - d / 2;
      const bl = proj(o.x - 0.46, 0, zn);
      const tr = proj(o.x + 0.46, 2.30, zn);
      ctx.drawImage(timg, bl.x, tr.y, tr.x - bl.x, bl.y - tr.y);
    } else {
      const zn = o.z - d / 2;
      const zf = o.z + d / 2;
      const midX = proj(o.x, 1, zn).x;

      // 转向架 / 缓冲梁
      boxFaces(o.x, 0.40, 0, 0.26, o.z, d, { front: '#26303a', top: '#39434d', side: '#171e25' });
      // 墨绿色车身
      boxFaces(o.x, 0.46, 0.26, 2.05, o.z, d, { front: '#1c6b3c', top: '#2f8a55', side: '#124d2a' });
      // 浅灰车顶
      boxFaces(o.x, 0.49, 2.05, 2.17, o.z, d, { front: '#d7dfe3', top: '#eef3f5', side: '#b0bcc2' });

      // ---- 侧面：黄腰带 + 侧窗 + 扶手 ----
      if (midX < cx || midX > cx) {
        const sx = midX < cx ? o.x + 0.46 : o.x - 0.46;
        const b1 = proj(sx, 0.90, zn), b2 = proj(sx, 0.90, zf);
        const b3 = proj(sx, 1.06, zf), b4 = proj(sx, 1.06, zn);
        poly([b1, b2, b3, b4], '#efc122');

        for (let k = 0; k < 3; k++) {
          const z1 = zn + 0.34 + k * 0.52;
          const z2 = z1 + 0.34;
          if (z2 > zf - 0.24) break;
          const w1 = proj(sx, 1.34, z1), w2 = proj(sx, 1.34, z2);
          const w3 = proj(sx, 1.76, z2), w4 = proj(sx, 1.76, z1);
          poly([w1, w2, w3, w4], '#2b3f52');
        }

        const h1 = proj(sx, 0.60, zn + 0.10), h2 = proj(sx, 1.28, zn + 0.10);
        ctx.strokeStyle = 'rgba(226,236,239,0.8)';
        ctx.lineWidth = Math.max(1, 0.02 * h1.s);
        ctx.beginPath();
        ctx.moveTo(h1.x, h1.y);
        ctx.lineTo(h2.x, h2.y);
        ctx.stroke();
      }

      // ---- 正面 ----
      // 车顶前照灯
      const l1 = proj(o.x - 0.16, 2.17, zn), l2 = proj(o.x + 0.16, 2.17, zn);
      const l3 = proj(o.x + 0.13, 2.38, zn), l4 = proj(o.x - 0.13, 2.38, zn);
      poly([l1, l2, l3, l4], '#c9d3d8');
      const lc = proj(o.x, 2.29, zn);
      ctx.beginPath();
      ctx.arc(lc.x, lc.y, Math.max(1, 0.068 * lc.s), 0, Math.PI * 2);
      ctx.fillStyle = '#1b2126';
      ctx.fill();

      // 前窗：浅色窗框 + 两块主窗 + 两侧转角窗
      const f1 = proj(o.x - 0.445, 1.28, zn), f2 = proj(o.x + 0.445, 1.28, zn);
      const f3 = proj(o.x + 0.445, 1.82, zn), f4 = proj(o.x - 0.445, 1.82, zn);
      poly([f1, f2, f3, f4], '#c9d3d8');

      const pane = (x1, x2) => {
        const a = proj(o.x + x1, 1.32, zn), b = proj(o.x + x2, 1.32, zn);
        const c = proj(o.x + x2, 1.78, zn), e = proj(o.x + x1, 1.78, zn);
        poly([a, b, c, e], '#2b3f52');
        const g = proj(o.x + x1, 1.68, zn), h = proj(o.x + x2, 1.68, zn);
        const i = proj(o.x + x2, 1.78, zn), j = proj(o.x + x1, 1.78, zn);
        poly([g, h, i, j], 'rgba(170,205,225,0.35)');
      };
      pane(-0.34, -0.05);
      pane(0.05, 0.34);
      pane(-0.445, -0.385);
      pane(0.385, 0.445);

      // 雨刷
      ctx.strokeStyle = 'rgba(235,244,247,0.9)';
      ctx.lineWidth = Math.max(1, 0.016 * proj(o.x, 1.5, zn).s);
      ctx.beginPath();
      const w1 = proj(o.x - 0.26, 1.34, zn), w2 = proj(o.x - 0.14, 1.60, zn);
      ctx.moveTo(w1.x, w1.y);
      ctx.lineTo(w2.x, w2.y);
      const w3 = proj(o.x + 0.14, 1.60, zn), w4 = proj(o.x + 0.26, 1.34, zn);
      ctx.moveTo(w3.x, w3.y);
      ctx.lineTo(w4.x, w4.y);
      ctx.stroke();

      // 黄色 V 形色带
      const v1 = proj(o.x - 0.455, 1.04, zn), v2 = proj(o.x, 0.70, zn);
      const v3 = proj(o.x, 0.54, zn), v4 = proj(o.x - 0.455, 0.88, zn);
      poly([v1, v2, v3, v4], '#efc122');
      const v5 = proj(o.x, 0.70, zn), v6 = proj(o.x + 0.455, 1.04, zn);
      const v7 = proj(o.x + 0.455, 0.88, zn), v8 = proj(o.x, 0.54, zn);
      poly([v5, v6, v7, v8], '#efc122');

      // 白色路徽（简化）
      const ep = proj(o.x, 1.12, zn);
      const er = 0.14 * ep.s;
      ctx.strokeStyle = '#f4f8f9';
      ctx.lineWidth = Math.max(1, 0.03 * ep.s);
      ctx.beginPath();
      ctx.arc(ep.x, ep.y, er, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(ep.x, ep.y - er * 0.9);
      ctx.lineTo(ep.x, ep.y + er * 0.9);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(ep.x - er * 0.58, ep.y - er * 0.22);
      ctx.lineTo(ep.x + er * 0.58, ep.y - er * 0.22);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(ep.x, ep.y + er * 0.06, er * 0.62, Math.PI * 0.1, Math.PI * 0.9);
      ctx.stroke();

      // 下部灯组：银壳 + 红灯 / 白灯
      const lamp = (dx) => {
        const a = proj(o.x + dx - 0.10, 0.50, zn), b = proj(o.x + dx + 0.10, 0.50, zn);
        const c = proj(o.x + dx + 0.10, 0.68, zn), e = proj(o.x + dx - 0.10, 0.68, zn);
        poly([a, b, c, e], '#e6ebee');
        const p1 = proj(o.x + dx - 0.078, 0.525, zn), p2 = proj(o.x + dx + 0.078, 0.525, zn);
        const p3 = proj(o.x + dx + 0.078, 0.655, zn), p4 = proj(o.x + dx - 0.078, 0.655, zn);
        poly([p1, p2, p3, p4], '#20272d');
        const r1 = proj(o.x + dx - 0.038, 0.59, zn);
        ctx.beginPath();
        ctx.arc(r1.x, r1.y, Math.max(1.2, 0.032 * r1.s), 0, Math.PI * 2);
        ctx.fillStyle = '#c0392b';
        ctx.fill();
        const r2 = proj(o.x + dx + 0.040, 0.59, zn);
        ctx.beginPath();
        ctx.arc(r2.x, r2.y, Math.max(1.2, 0.034 * r2.s), 0, Math.PI * 2);
        ctx.fillStyle = '#fff3c4';
        ctx.fill();
      };
      lamp(-0.30);
      lamp(0.30);

      // 车头底部黄边 + 车钩
      const c1 = proj(o.x - 0.46, 0.32, zn), c2 = proj(o.x + 0.46, 0.32, zn);
      const c3 = proj(o.x + 0.46, 0.43, zn), c4 = proj(o.x - 0.46, 0.43, zn);
      poly([c1, c2, c3, c4], '#efc122');
      const k1 = proj(o.x - 0.10, 0.06, zn), k2 = proj(o.x + 0.10, 0.06, zn);
      const k3 = proj(o.x + 0.10, 0.28, zn), k4 = proj(o.x - 0.10, 0.28, zn);
      poly([k1, k2, k3, k4], '#262c33');
    }
  }

  ctx.globalAlpha = 1;
}

function drawCoin(c) {
  const p = proj(c.x, c.y, c.z);
  if (p.s <= 0) return;
  const r = 0.30 * p.s;
  if (r < 0.7) return;

  let alpha = clamp((revealZ() - c.z) / 20, 0, 1);
  if (c.z < 0) alpha *= clamp((c.z + 1.6) / 1.6, 0, 1);
  if (alpha <= 0.01) return;
  ctx.globalAlpha = alpha;

  // 夜里金币自带光晕，保证醒目
  if (nightAmt > 0.12) {
    ctx.globalCompositeOperation = 'lighter';
    radialGlow(p.x, p.y, r * 2.6, '255,205,80', (nightAmt * 0.42).toFixed(3));
    ctx.globalCompositeOperation = 'source-over';
  }

  const coinArt = art.coin || (coinImg.complete && coinImg.naturalWidth > 0 ? coinImg : null);
  if (coinArt) {
    const ar = coinArt.width / Math.max(1, coinArt.height);
    const fullW = r * 2 * ar;
    const w = Math.max(fullW * 0.18, fullW * Math.abs(Math.cos(c.spin)));
    ctx.drawImage(coinArt, p.x - w / 2, p.y - r, w, r * 2);
    ctx.globalAlpha = 1;
    return;
  }

  // 旋转造成的横向压缩
  const spinW = Math.max(0.16, Math.abs(Math.cos(c.spin))) * r;

  ctx.beginPath();
  ctx.ellipse(p.x, p.y, spinW, r, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#ffcb33';
  ctx.fill();
  ctx.lineWidth = Math.max(1, r * 0.14);
  ctx.strokeStyle = '#e59a00';
  ctx.stroke();

  // 高光
  if (spinW > r * 0.35) {
    ctx.beginPath();
    ctx.ellipse(p.x - spinW * 0.28, p.y - r * 0.3, spinW * 0.24, r * 0.34, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

/** 悬浮道具箱 */
function drawPowerup(p) {
  const info = POWER_INFO[p.type];
  if (!info) return;
  const bob = Math.sin(p.spin * 1.7 + p.seed) * 0.09;
  const base = proj(p.x, p.y + bob, p.z);
  const s = base.s;
  if (s <= 0) return;
  const half = 0.30 * s;
  if (half < 1) return;

  let alpha = clamp((revealZ() - p.z) / 16, 0, 1);
  if (p.z < 0) alpha *= clamp((p.z + 1.2) / 1.2, 0, 1);
  if (alpha <= 0.01) return;
  ctx.globalAlpha = alpha;

  // 光晕
  ctx.globalCompositeOperation = 'lighter';
  radialGlow(base.x, base.y, half * 2.4, hexToRgb(info.color).join(','), 0.34);
  ctx.globalCompositeOperation = 'source-over';

  // 箱子（随旋转微微缩放，像漂浮的立方体）
  const wob = Math.abs(Math.cos(p.spin));
  const w = half * (0.62 + wob * 0.38);
  const h = half * (0.9 + Math.sin(p.spin * 1.3) * 0.05);

  ctx.fillStyle = 'rgba(9,26,40,0.9)';
  ctx.strokeStyle = info.color;
  ctx.lineWidth = Math.max(2, half * 0.12);
  roundRectPath(base.x - w, base.y - h, w * 2, h * 2, half * 0.32);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = info.color;
  ctx.font = '900 ' + Math.max(8, Math.round(half * 0.82)) + 'px "PingFang SC", "Microsoft YaHei", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(info.glyph, base.x, base.y + half * 0.03);

  ctx.globalAlpha = 1;
}

/** 角色主体（背影）：蓝色长卷发 + 鲸鳍耳 + 女仆头饰 + 藏青女仆裙 + 鲸尾，脚底为原点 */
function drawRunnerBody() {
  const t = runPhase;
  const sw = Math.sin(t);
  const sw2 = Math.sin(t + Math.PI);
  const bob = Math.abs(Math.sin(t)) * 0.02;
  const sway = Math.sin(t * 0.45);

  const SKIN = '#f2cdb0';
  const DRESS = '#232f52';
  const DRESS_HI = '#36456f';
  const WHITE = '#f7f9fd';
  const GOLD = '#d9b979';
  const SHOE = '#23375c';

  ctx.save();
  ctx.translate(0, -bob);

  // 白袜
  ctx.fillStyle = '#eef2f9';
  roundRectFill(-0.150, -0.44 + sw * 0.03, 0.108, 0.40 - sw * 0.03, 0.05);
  roundRectFill(0.042, -0.44 + sw2 * 0.03, 0.108, 0.40 - sw2 * 0.03, 0.05);
  ctx.fillStyle = 'rgba(150,172,208,0.35)';
  roundRectFill(-0.150, -0.44 + sw * 0.03, 0.026, 0.40 - sw * 0.03, 0.026);
  roundRectFill(0.124, -0.44 + sw2 * 0.03, 0.026, 0.40 - sw2 * 0.03, 0.026);

  // 深蓝玛丽珍鞋
  ctx.fillStyle = SHOE;
  roundRectFill(-0.170, -0.088 + sw * 0.03, 0.155, 0.062, 0.028);
  roundRectFill(0.015, -0.088 + sw2 * 0.03, 0.155, 0.062, 0.028);
  ctx.fillStyle = '#2c4370';
  roundRectFill(-0.170, -0.100 + sw * 0.03, 0.155, 0.020, 0.010);
  roundRectFill(0.015, -0.100 + sw2 * 0.03, 0.155, 0.020, 0.010);
  ctx.fillStyle = GOLD;
  roundRectFill(-0.098, -0.094 + sw * 0.03, 0.022, 0.015, 0.005);
  roundRectFill(0.076, -0.094 + sw2 * 0.03, 0.022, 0.015, 0.005);

  // 藏青 A 字裙
  ctx.fillStyle = DRESS;
  ctx.beginPath();
  ctx.moveTo(-0.178, -0.605);
  ctx.lineTo(0.178, -0.605);
  ctx.quadraticCurveTo(0.255, -0.470, 0.292, -0.352);
  ctx.quadraticCurveTo(0, -0.318, -0.292, -0.352);
  ctx.quadraticCurveTo(-0.255, -0.470, -0.178, -0.605);
  ctx.closePath();
  ctx.fill();
  // 裙褶
  ctx.strokeStyle = 'rgba(120,150,205,0.20)';
  ctx.lineWidth = 0.012;
  for (const fx of [-0.14, -0.05, 0.05, 0.14]) {
    ctx.beginPath();
    ctx.moveTo(fx * 0.62, -0.600);
    ctx.quadraticCurveTo(fx * 0.86, -0.470, fx, -0.348);
    ctx.stroke();
  }
  // 金色滚边
  ctx.strokeStyle = 'rgba(217,185,121,0.85)';
  ctx.lineWidth = 0.009;
  ctx.beginPath();
  ctx.moveTo(-0.262, -0.385);
  ctx.quadraticCurveTo(0, -0.352, 0.262, -0.385);
  ctx.stroke();
  // 白色荷叶裙边
  ctx.fillStyle = WHITE;
  ctx.beginPath();
  ctx.moveTo(-0.286, -0.360);
  ctx.quadraticCurveTo(0, -0.322, 0.286, -0.360);
  ctx.lineTo(0.278, -0.322);
  ctx.quadraticCurveTo(0, -0.284, -0.278, -0.322);
  ctx.closePath();
  ctx.fill();
  for (let i = -4; i <= 4; i++) {
    const fx = i * 0.062;
    const fy = -0.322 - Math.abs(i) * 0.003;
    ctx.beginPath();
    ctx.ellipse(fx, fy, 0.038, 0.030, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // 鲸尾（裙后探出的尾鳍）
  ctx.save();
  ctx.translate(sway * 0.005, 0);
  ctx.rotate(sway * 0.07);
  ctx.fillStyle = '#1d2a49';
  ctx.beginPath();
  ctx.moveTo(0, -0.405);
  ctx.quadraticCurveTo(-0.035, -0.310, -0.090, -0.255);
  ctx.quadraticCurveTo(-0.175, -0.215, -0.225, -0.148);
  ctx.quadraticCurveTo(-0.135, -0.175, -0.050, -0.208);
  ctx.quadraticCurveTo(0, -0.196, 0.050, -0.208);
  ctx.quadraticCurveTo(0.135, -0.175, 0.225, -0.148);
  ctx.quadraticCurveTo(0.175, -0.215, 0.090, -0.255);
  ctx.quadraticCurveTo(0.035, -0.310, 0, -0.405);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(120,160,215,0.30)';
  ctx.lineWidth = 0.012;
  ctx.beginPath();
  ctx.moveTo(0, -0.400);
  ctx.quadraticCurveTo(-0.010, -0.300, -0.020, -0.210);
  ctx.stroke();
  ctx.restore();

  // 背后白围裙飘带
  ctx.fillStyle = WHITE;
  ctx.beginPath();
  ctx.moveTo(-0.150, -0.548);
  ctx.quadraticCurveTo(-0.268, -0.562, -0.300, -0.492);
  ctx.quadraticCurveTo(-0.220, -0.500, -0.160, -0.512);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(0.150, -0.548);
  ctx.quadraticCurveTo(0.268, -0.562, 0.300, -0.492);
  ctx.quadraticCurveTo(0.220, -0.500, 0.160, -0.512);
  ctx.closePath();
  ctx.fill();

  // 上身
  ctx.fillStyle = DRESS;
  ctx.beginPath();
  ctx.moveTo(-0.198, -0.605);
  ctx.lineTo(-0.192, -0.775);
  ctx.quadraticCurveTo(0, -0.845, 0.192, -0.775);
  ctx.lineTo(0.198, -0.605);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(150,180,235,0.25)';
  ctx.lineWidth = 0.014;
  ctx.beginPath();
  ctx.moveTo(-0.185, -0.775);
  ctx.quadraticCurveTo(0, -0.842, 0.185, -0.775);
  ctx.stroke();

  // 脖子
  ctx.fillStyle = '#e3b795';
  roundRectFill(-0.055, -0.900, 0.110, 0.120, 0.030);

  // 长卷发（左右两大片，腰后分开）
  ctx.save();
  ctx.translate(sway * 0.007, 0);
  const hg = ctx.createLinearGradient(0, -1.06, 0, -0.34);
  hg.addColorStop(0, '#2c4a88');
  hg.addColorStop(0.45, '#3f6cb2');
  hg.addColorStop(0.8, '#6ea9db');
  hg.addColorStop(1, '#8cc2ea');
  ctx.fillStyle = hg;

  ctx.beginPath();
  ctx.moveTo(0, -1.095);
  ctx.bezierCurveTo(-0.150, -1.075, -0.205, -1.000, -0.198, -0.900);
  ctx.bezierCurveTo(-0.245, -0.800, -0.310, -0.660, -0.300, -0.545);
  ctx.bezierCurveTo(-0.295, -0.460, -0.250, -0.385, -0.190, -0.362);
  ctx.bezierCurveTo(-0.135, -0.395, -0.100, -0.460, -0.085, -0.530);
  ctx.bezierCurveTo(-0.060, -0.620, -0.045, -0.700, -0.020, -0.800);
  ctx.bezierCurveTo(-0.012, -0.920, -0.010, -1.020, 0, -1.095);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(0, -1.095);
  ctx.bezierCurveTo(0.150, -1.075, 0.205, -1.000, 0.198, -0.900);
  ctx.bezierCurveTo(0.245, -0.800, 0.310, -0.660, 0.300, -0.545);
  ctx.bezierCurveTo(0.295, -0.460, 0.250, -0.385, 0.190, -0.362);
  ctx.bezierCurveTo(0.135, -0.395, 0.100, -0.460, 0.085, -0.530);
  ctx.bezierCurveTo(0.060, -0.620, 0.045, -0.700, 0.020, -0.800);
  ctx.bezierCurveTo(0.012, -0.920, 0.010, -1.020, 0, -1.095);
  ctx.closePath();
  ctx.fill();

  // 发丝
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(198,232,252,0.40)';
  ctx.lineWidth = 0.013;
  ctx.beginPath();
  ctx.moveTo(-0.050, -0.950);
  ctx.bezierCurveTo(-0.140, -0.860, -0.200, -0.720, -0.205, -0.580);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-0.020, -0.900);
  ctx.bezierCurveTo(-0.100, -0.780, -0.150, -0.620, -0.145, -0.500);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(0.050, -0.950);
  ctx.bezierCurveTo(0.140, -0.860, 0.200, -0.720, 0.205, -0.580);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(0.020, -0.900);
  ctx.bezierCurveTo(0.100, -0.780, 0.150, -0.620, 0.145, -0.500);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(24,42,84,0.22)';
  ctx.beginPath();
  ctx.moveTo(-0.090, -0.930);
  ctx.bezierCurveTo(-0.180, -0.840, -0.240, -0.700, -0.245, -0.560);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(0.090, -0.930);
  ctx.bezierCurveTo(0.180, -0.840, 0.240, -0.700, 0.245, -0.560);
  ctx.stroke();

  // 发尾的浅色卷尖
  ctx.fillStyle = 'rgba(146,204,240,0.85)';
  ctx.beginPath();
  ctx.ellipse(-0.200, -0.395, 0.030, 0.045, -0.35, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(0.200, -0.395, 0.030, 0.045, 0.35, 0, Math.PI * 2);
  ctx.fill();

  // 腰后白色蝴蝶结
  ctx.fillStyle = WHITE;
  ctx.beginPath();
  ctx.ellipse(-0.042, -0.548, 0.048, 0.030, -0.35, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(0.042, -0.548, 0.048, 0.030, 0.35, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(0, -0.548, 0.024, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(190,205,228,0.9)';
  ctx.lineWidth = 0.007;
  ctx.beginPath();
  ctx.arc(0, -0.548, 0.024, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // 手臂（泡泡袖 + 白荷叶袖口 + 手），画在头发前面
  const armL = -0.800 + sw2 * 0.05;
  const armR = -0.800 + sw * 0.05;
  ctx.fillStyle = DRESS;
  roundRectFill(-0.292, armL, 0.102, 0.255, 0.048);
  roundRectFill(0.190, armR, 0.102, 0.255, 0.048);
  ctx.fillStyle = DRESS_HI;
  roundRectFill(-0.292, armL, 0.102, 0.055, 0.040);
  roundRectFill(0.190, armR, 0.102, 0.055, 0.040);
  ctx.fillStyle = WHITE;
  roundRectFill(-0.298, armL + 0.232, 0.114, 0.045, 0.020);
  roundRectFill(0.184, armR + 0.232, 0.114, 0.045, 0.020);
  ctx.fillStyle = SKIN;
  roundRectFill(-0.286, armL + 0.272, 0.090, 0.072, 0.032);
  roundRectFill(0.196, armR + 0.272, 0.090, 0.072, 0.032);

  // 鲸鳍耳
  function drawFin(dir) {
    ctx.save();
    ctx.scale(dir, 1);
    ctx.fillStyle = '#263a63';
    ctx.beginPath();
    ctx.moveTo(0.112, -0.995);
    ctx.quadraticCurveTo(0.185, -1.035, 0.245, -0.985);
    ctx.quadraticCurveTo(0.215, -0.955, 0.155, -0.945);
    ctx.quadraticCurveTo(0.125, -0.955, 0.112, -0.995);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(150,190,240,0.35)';
    ctx.lineWidth = 0.009;
    ctx.beginPath();
    ctx.moveTo(0.125, -0.985);
    ctx.quadraticCurveTo(0.180, -0.990, 0.225, -0.978);
    ctx.stroke();
    ctx.fillStyle = WHITE;
    ctx.beginPath();
    ctx.arc(0.132, -0.952, 0.016, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0.158, -0.944, 0.014, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  drawFin(-1);
  drawFin(1);

  // 后脑
  ctx.fillStyle = '#2b4785';
  ctx.beginPath();
  ctx.arc(0, -0.965, 0.133, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(190,228,250,0.45)';
  ctx.lineWidth = 0.020;
  ctx.beginPath();
  ctx.arc(0, -0.965, 0.106, Math.PI * 1.08, Math.PI * 1.62);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(24,42,84,0.25)';
  ctx.beginPath();
  ctx.arc(0, -0.965, 0.118, Math.PI * 1.70, Math.PI * 1.95);
  ctx.stroke();

  // 白色女仆头饰
  ctx.strokeStyle = WHITE;
  ctx.lineWidth = 0.052;
  ctx.lineCap = 'butt';
  ctx.beginPath();
  ctx.arc(0, -0.965, 0.132, Math.PI * 1.10, Math.PI * 1.90);
  ctx.stroke();
  ctx.fillStyle = WHITE;
  for (let i = 0; i <= 6; i++) {
    const a = Math.PI * 1.10 + Math.PI * 0.80 * (i / 6);
    ctx.beginPath();
    ctx.arc(Math.cos(a) * 0.162, -0.965 + Math.sin(a) * 0.162, 0.018, 0, Math.PI * 2);
    ctx.fill();
  }
  // 头顶小蝴蝶结
  ctx.fillStyle = '#2c4677';
  ctx.beginPath();
  ctx.ellipse(-0.045, -1.098, 0.038, 0.022, -0.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(0.045, -1.098, 0.038, 0.022, 0.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#1e3050';
  ctx.beginPath();
  ctx.arc(0, -1.098, 0.016, 0, Math.PI * 2);
  ctx.fill();

  // 呆毛（鲸喷）
  ctx.strokeStyle = '#3c62a6';
  ctx.lineWidth = 0.016;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0.004, -1.096);
  ctx.bezierCurveTo(0.020, -1.150, 0.090, -1.160, 0.095, -1.115);
  ctx.bezierCurveTo(0.100, -1.080, 0.040, -1.100, 0.030, -1.130);
  ctx.stroke();

  ctx.restore();
}

/**
 * 原创喷气火焰（局部坐标：+y 为喷射方向）。
 * 外层橙红 + 内层蓝白，长度随升降变化；燃料不足时整体闪烁。
 */
function drawJetFlamesLocal(x, y, s, len, seed, alpha) {
  const fl = 0.88 + 0.12 * Math.sin(env.t * 36 + seed * 3.1);
  const L = Math.max(0.12 * s, len * fl);
  const a = alpha == null ? 1 : alpha;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = a;

  // 外焰：蓝白核心 → 橙色 → 透明
  const g = ctx.createLinearGradient(x, y, x, y + L);
  g.addColorStop(0, 'rgba(210,245,255,0.95)');
  g.addColorStop(0.22, 'rgba(255,214,120,0.9)');
  g.addColorStop(0.55, 'rgba(255,130,45,0.62)');
  g.addColorStop(1, 'rgba(255,60,20,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(x - 0.085 * s, y);
  ctx.quadraticCurveTo(x - 0.15 * s, y + L * 0.45, x, y + L);
  ctx.quadraticCurveTo(x + 0.15 * s, y + L * 0.45, x + 0.085 * s, y);
  ctx.closePath();
  ctx.fill();

  // 内焰
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.beginPath();
  ctx.moveTo(x - 0.035 * s, y);
  ctx.quadraticCurveTo(x - 0.06 * s, y + L * 0.4, x, y + L * 0.62);
  ctx.quadraticCurveTo(x + 0.06 * s, y + L * 0.4, x + 0.035 * s, y);
  ctx.closePath();
  ctx.fill();

  // 火星粒子
  for (let i = 0; i < 5; i++) {
    const k = (env.t * 1.6 + i * 0.21 + seed) % 1;
    const px = x + Math.sin((env.t * 7 + i * 1.9 + seed) * 2.3) * 0.055 * s * (0.35 + k);
    const py = y + L * (0.32 + k * 0.85);
    ctx.fillStyle = 'rgba(255,190,110,' + (0.5 * (1 - k) * a).toFixed(3) + ')';
    ctx.beginPath();
    ctx.arc(px, py, (0.018 + 0.02 * (1 - k)) * s, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  ctx.globalAlpha = 1;
}

/** 原创喷气背包外观：金属背板 + 两个储气罐 + 橙色警示条 */
function drawJetPackLocal(s, ih) {
  const pw = 0.30 * ih, ph = 0.36 * ih;
  const cx = 0, cy = -0.03 * ih;
  ctx.save();

  // 背板
  const g = ctx.createLinearGradient(cx - pw / 2, cy, cx + pw / 2, cy);
  g.addColorStop(0, '#22303a');
  g.addColorStop(0.45, '#566974');
  g.addColorStop(1, '#1c262d');
  ctx.fillStyle = g;
  roundRectPath(cx - pw / 2, cy - ph / 2, pw, ph, pw * 0.18);
  ctx.fill();
  ctx.strokeStyle = 'rgba(10,16,20,0.92)';
  ctx.lineWidth = Math.max(1, 0.018 * s);
  ctx.stroke();

  // 橙色警示条
  ctx.fillStyle = 'rgba(255,170,40,0.95)';
  ctx.fillRect(cx - pw * 0.42, cy - ph * 0.1, pw * 0.84, ph * 0.085);

  // 两个储气罐（上端圆头）
  for (let sd = -1; sd <= 1; sd += 2) {
    const tx = cx + sd * pw * 0.28;
    const tw = pw * 0.26, th = ph * 0.52;
    ctx.fillStyle = '#6b7f8b';
    roundRectPath(tx - tw / 2, cy - ph * 0.66, tw, th, tw * 0.42);
    ctx.fill();
    ctx.strokeStyle = 'rgba(14,20,24,0.85)';
    ctx.lineWidth = Math.max(1, 0.012 * s);
    ctx.stroke();
    // 喷嘴
    ctx.fillStyle = '#2d3840';
    roundRectPath(tx - tw * 0.32, cy + ph * 0.22, tw * 0.64, ph * 0.16, tw * 0.18);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,150,70,0.9)';
    ctx.beginPath();
    ctx.arc(tx, cy + ph * 0.4, tw * 0.24, 0, Math.PI * 2);
    ctx.fill();
  }

  // 背带
  ctx.strokeStyle = 'rgba(20,28,34,0.9)';
  ctx.lineWidth = Math.max(1.5, 0.028 * s);
  ctx.beginPath();
  ctx.moveTo(cx - pw * 0.34, cy - ph * 0.44);
  ctx.quadraticCurveTo(cx - pw * 0.52, cy, cx - pw * 0.3, cy + ph * 0.42);
  ctx.moveTo(cx + pw * 0.34, cy - ph * 0.44);
  ctx.quadraticCurveTo(cx + pw * 0.52, cy, cx + pw * 0.3, cy + ph * 0.42);
  ctx.stroke();
  ctx.restore();
}

/** 贴图加载失败时的极简跑者兜底，避免回退到旧版鲸鱼造型 */
function drawSimpleRunner() {
  const SKIN = '#f2cdb0', SHIRT = '#f8fafd', PANTS = '#5b3aa8', SHOE = '#f4f1e8';
  ctx.fillStyle = PANTS;
  roundRectFill(-0.15, -0.50, 0.12, 0.44, 0.05);
  roundRectFill(0.03, -0.50, 0.12, 0.44, 0.05);
  ctx.fillStyle = SHOE;
  roundRectFill(-0.175, -0.095, 0.15, 0.062, 0.025);
  roundRectFill(0.025, -0.095, 0.15, 0.062, 0.025);
  ctx.fillStyle = SHIRT;
  roundRectFill(-0.17, -0.88, 0.34, 0.40, 0.10);
  ctx.fillStyle = SKIN;
  ctx.beginPath();
  ctx.arc(0, -0.99, 0.135, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#3a2a20';
  ctx.beginPath();
  ctx.arc(0, -1.045, 0.135, Math.PI, Math.PI * 2);
  ctx.fill();
}

function drawPlayer() {
  const p = proj(playerX, 0, 0);
  const s = p.s;
  const groundY = p.y;

  // 影子
  const shrink = clamp(1 - playerY * 0.42, 0.42, 1);
  ctx.globalAlpha = 0.26 * shrink;
  ctx.fillStyle = '#17394a';
  ctx.beginPath();
  ctx.ellipse(p.x, groundY, 0.46 * s * shrink, 0.15 * s * shrink, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;

  // 车顶上的影子：落在脚下最近的车顶平面上，帮助判断高度
  const underRoof = (playerY > 0.5) ? topInfoAt(playerX) : null;
  if (underRoof && underRoof.h > 1.2) {
    const shrink2 = clamp(1 - Math.max(0, playerY - underRoof.h) * 0.5, 0.5, 1);
    ctx.globalAlpha = 0.16 * shrink2;
    ctx.fillStyle = '#0d2633';
    ctx.beginPath();
    ctx.ellipse(p.x, groundY - underRoof.h * s, 0.42 * s * shrink2, 0.13 * s * shrink2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  const feetY = groundY - playerY * s;

  // 磁铁光环（飞行时挂在身体中心）
  const auraY = jetActive() ? feetY - 0.68 * s : feetY - 0.06 * s;
  if (powerActive('magnet')) {
    ctx.globalCompositeOperation = 'lighter';
    radialGlow(p.x, auraY, 0.9 * s, '80,210,255', 0.22);
    ctx.globalCompositeOperation = 'source-over';
  }

  // 滑板护盾：地面是脚下的滑板，飞行时是环绕身体的紫色护罩
  if (shield) {
    if (jetActive()) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      radialGlow(p.x, feetY - 0.68 * s, 0.95 * s, '170,120,255', 0.26);
      ctx.globalCompositeOperation = 'source-over';
      ctx.strokeStyle = 'rgba(185,140,255,0.75)';
      ctx.lineWidth = Math.max(1.5, 0.02 * s);
      ctx.beginPath();
      ctx.ellipse(p.x, feetY - 0.68 * s, 0.62 * s, 0.44 * s, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    } else {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      radialGlow(p.x, feetY, 0.85 * s, '170,120,255', 0.26);
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = '#2a1745';
      roundRectPath(p.x - 0.42 * s, feetY + 0.015 * s, 0.84 * s, 0.09 * s, 0.045 * s);
      ctx.fill();
      ctx.strokeStyle = '#b98cff';
      ctx.lineWidth = Math.max(1.5, 0.016 * s);
      ctx.stroke();
      ctx.fillStyle = '#ffd23f';
      ctx.beginPath();
      ctx.arc(p.x - 0.24 * s, feetY + 0.10 * s, 0.045 * s, 0, Math.PI * 2);
      ctx.arc(p.x + 0.24 * s, feetY + 0.10 * s, 0.045 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  // 无敌闪烁
  let bodyAlpha = 1;
  if (invuln > 0) bodyAlpha = 0.55 + 0.45 * Math.abs(Math.sin(env.t * 22));

  // 姿态交叉淡化 + 起跳拉伸 / 落地压缩
  const ease = animT >= 1 ? 1 : animT * animT * (3 - 2 * animT);
  const sqX = 1 + 0.15 * landSquash - 0.07 * takeoffSquash;
  const sqY = 1 - 0.18 * landSquash + 0.13 * takeoffSquash +
    (animPose === 'jump' ? clamp(vy * 0.010, -0.05, 0.08) : 0);

  // Blender 烘焙的 3D 贴图（8 帧跑步循环 / 跳跃 / 滑铲）
  if (heroRunImg.complete && heroRunImg.naturalWidth > 0) {
    const ih = 2.0 * s;          // 贴图 320px 对应 2.0 个世界单位
    const iw = ih * 0.8;
    const slideReady = heroSlideImg.complete && heroSlideImg.naturalWidth > 0;
    const jumpReady = heroJumpImg.complete && heroJumpImg.naturalWidth > 0;
    const frameFor = function (pose) {
      if (pose === 'slide' && slideReady) return { img: heroSlideImg, sx: 0 };
      if ((pose === 'jump' || pose === 'fly') && jumpReady) return { img: heroJumpImg, sx: 0 };
      const cyc = (runPhase / (Math.PI * 2)) % 1;
      return { img: heroRunImg, sx: (Math.floor(cyc * 8) % 8) * 256 };
    };
    const cur = frameFor(animPose);
    const prev = frameFor(animPrevPose);
    const img = cur.img;
    const sx = cur.sx;

    // 飞行：保持直立、身体略微前倾，头朝飞行方向；背上是喷气背包
    if (jetActive()) {
      const lean = -0.16 + clamp((targetX - playerX) * 0.10, -0.10, 0.10);
      const pivotY = feetY - ih * 0.5;
      const thrust = clamp(0.82 + (jetTargetY - playerY) * 0.55, 0.5, 1.5);
      const lowFuel = jetWarned && activePower &&
        (jetPhase === 'lift' || jetPhase === 'fly') &&
        activePower.timeLeft <= JET.warnTime;
      const flick = lowFuel ? 0.45 + 0.55 * Math.abs(Math.sin(env.t * 24)) : 1;
      const flameLen = 0.5 * ih * thrust * flick;
      ctx.save();
      ctx.translate(p.x, pivotY);
      ctx.rotate(lean);
      ctx.globalAlpha = bodyAlpha;
      // 火焰先画（位于角色身后，从背包下方喷出）
      drawJetFlamesLocal(-0.084 * ih, 0.115 * ih, s, flameLen, 0.4, 0.95);
      drawJetFlamesLocal(0.084 * ih, 0.115 * ih, s, flameLen, 1.7, 0.95);
      // 角色本体：直立微前倾，头在屏幕上方（朝前）
      const flyImg = jumpReady ? heroJumpImg : img;
      ctx.drawImage(flyImg, 0, 0, 256, 320, -iw / 2, -ih * 0.5, iw, ih);
      // 背包画在背上，跟随身体倾斜
      drawJetPackLocal(s, ih);
      ctx.restore();
      ctx.globalAlpha = 1;
      return;
    }

    ctx.save();
    ctx.translate(p.x, feetY);
    ctx.rotate(clamp((targetX - playerX) * 0.28, -0.22, 0.22) + bumpTilt * 0.3);
    ctx.scale(sqX, sqY);
    // 上一姿态的残影：短暂淡出，让跑→跳→滑的切换不生硬
    if (animT < 1 && (prev.img !== cur.img || prev.sx !== cur.sx)) {
      ctx.globalAlpha = bodyAlpha * (1 - ease);
      ctx.drawImage(prev.img, prev.sx, 0, 256, 320, -iw / 2, -ih, iw, ih);
    }
    ctx.globalAlpha = bodyAlpha * ease;
    ctx.drawImage(cur.img, cur.sx, 0, 256, 320, -iw / 2, -ih, iw, ih);
    ctx.restore();
    ctx.globalAlpha = 1;
    return;
  }

  if (art.player) {
    const h = 1.09 * s;
    const w = h * (art.player.width / Math.max(1, art.player.height));
    ctx.save();
    ctx.translate(p.x, feetY);
    const leanS = clamp((targetX - playerX) * 0.28, -0.22, 0.22);
    ctx.rotate(leanS);
    ctx.scale(sqX, sqY);
    ctx.globalAlpha = bodyAlpha;
    if (sliding) ctx.drawImage(art.player, -w / 2, -h * 0.55, w, h * 0.55);
    else ctx.drawImage(art.player, -w / 2, -h, w, h);
    ctx.restore();
    ctx.globalAlpha = 1;
    return;
  }

  ctx.save();
  ctx.translate(p.x, feetY);
  // 换道时身体轻微倾斜
  const lean = clamp((targetX - playerX) * 0.28, -0.22, 0.22);
  ctx.rotate(lean);
  ctx.scale(s * sqX, s * sqY);
  if (sliding) ctx.scale(1.12, 0.52);
  ctx.globalAlpha = bodyAlpha;
  drawSimpleRunner();
  ctx.restore();
  ctx.globalAlpha = 1;
}

function drawParticles() {
  for (let i = 0; i < particles.length; i++) {
    const pt = particles[i];
    const a = clamp(pt.life / pt.max, 0, 1);
    ctx.globalAlpha = a;
    ctx.fillStyle = pt.color || '#ff9d00';
    ctx.font = '800 ' + Math.round(16 * pt.scale) + 'px "PingFang SC", "Microsoft YaHei", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(pt.text, pt.x, pt.y);
  }
  ctx.globalAlpha = 1;
}

/** 天气只影响“看得多远”，不改判定 */
function revealZ() {
  if (env.weather === 'fog') return 50;
  if (env.weather === 'rain') return 68;
  return 80;
}

function drawFog() {
  ctx.globalAlpha = env.weather === 'fog' ? 0.85 : 0.55;
  ctx.fillStyle = fogGrad;
  ctx.fillRect(0, horizonY - H * 0.02, W, H * 0.13);
  ctx.globalAlpha = 1;
  if (env.weather === 'fog') {
    // 近景薄雾，但障碍仍保留清晰轮廓（在 drawObstacle 里单独处理）
    ctx.fillStyle = 'rgba(226,236,248,0.16)';
    ctx.fillRect(0, horizonY, W, H - horizonY);
  }
}

function initWeather(force) {
  const r = Math.random();
  env.weather = force || (r < 0.40 ? 'clear' : r < 0.64 ? 'rain' : r < 0.85 ? 'snow' : 'fog');
  weatherParts = [];
  if (env.weather === 'rain') {
    for (let i = 0; i < 110; i++) {
      weatherParts.push({ x: Math.random(), y: Math.random(), v: 0.85 + Math.random() * 0.8, l: 10 + Math.random() * 16 });
    }
  } else if (env.weather === 'snow') {
    for (let i = 0; i < 80; i++) {
      weatherParts.push({ x: Math.random(), y: Math.random(), v: 0.12 + Math.random() * 0.28, s: 1 + Math.random() * 2.4, ph: Math.random() * 6.28 });
    }
  }
}

function updateWeather(dt) {
  for (let i = 0; i < weatherParts.length; i++) {
    const p = weatherParts[i];
    if (env.weather === 'rain') {
      p.y += p.v * dt * 1.9;
      p.x -= dt * 0.10;
    } else if (env.weather === 'snow') {
      p.y += p.v * dt * 0.32;
      p.x += Math.sin(env.t * 1.4 + p.ph) * dt * 0.035;
    }
    if (p.y > 1.05) { p.y -= 1.12; p.x = Math.random(); }
    if (p.x < -0.05) p.x += 1.1;
    if (p.x > 1.05) p.x -= 1.1;
  }
}

function drawWeather() {
  if (env.weather === 'rain') {
    ctx.strokeStyle = 'rgba(196,224,244,0.55)';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    for (let i = 0; i < weatherParts.length; i++) {
      const p = weatherParts[i];
      const x = p.x * W, y = p.y * H;
      ctx.moveTo(x, y);
      ctx.lineTo(x - p.l * 0.28, y + p.l);
    }
    ctx.stroke();
  } else if (env.weather === 'snow') {
    ctx.fillStyle = 'rgba(255,255,255,0.82)';
    for (let i = 0; i < weatherParts.length; i++) {
      const p = weatherParts[i];
      ctx.beginPath();
      ctx.arc(p.x * W, p.y * H, p.s, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (env.weather === 'fog') {
    const g = ctx.createLinearGradient(0, horizonY * 0.5, 0, H);
    g.addColorStop(0, 'rgba(226,236,248,0)');
    g.addColorStop(0.55, 'rgba(226,236,248,0.18)');
    g.addColorStop(1, 'rgba(226,236,248,0.06)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }
}

/** 场景整体染色：昼夜/主题只改变观感，不影响碰撞 */
function applySceneTint() {
  if (!envPal) return;
  const t = envPal.tint;
  if (t === 'rgb(255,255,255)') return;
  ctx.globalCompositeOperation = 'multiply';
  ctx.fillStyle = t;
  ctx.fillRect(0, 0, W, H);
  ctx.globalCompositeOperation = 'source-over';
}

function updateEnv(dt) {
  env.t += dt;
  env.phase = (env.phase + dt / 96) % 1;
  refreshEnvPalette();
}

