'use strict';

/* ============================================================
 *  8b. Items / powerups / jetpack (extracted from game.js)
 *  Spawn rules, pickup effects and the flight state machine.
 * ============================================================ */

function laneBlockedAt(l, z) {
  for (let i = 0; i < obstacles.length; i++) {
    const o = obstacles[i];
    if (o.lane !== l) continue;
    const half = (o.depth || 0.6) / 2;
    if (z > o.z - half - 2.5 && z < o.z + half + 2.5) return true;
  }
  for (let i = 0; i < tunnels.length; i++) {
    const t = tunnels[i];
    if (l === 1 && z > t.zEnter - 2 && z < t.zExit + 2) return true;
  }
  return false;
}

/** 按权重随机一个道具类型（地面道具和车顶道具共用） */
function rollPowerType() {
  let total = 0;
  for (let i = 0; i < POWER_WEIGHTS.length; i++) total += POWER_WEIGHTS[i][1];
  let r = Math.random() * total;
  let type = 'magnet';
  for (let i = 0; i < POWER_WEIGHTS.length; i++) {
    r -= POWER_WEIGHTS[i][1];
    if (r <= 0) { type = POWER_WEIGHTS[i][0]; break; }
  }
  if (type === 'key' && (hasKey || reviveUsed)) type = 'magnet';
  return type;
}

/** 当前场上没被拾取的喷气背包数量 */
function aliveJetpackCount() {
  let n = 0;
  for (let i = 0; i < powerups.length; i++) {
    if (!powerups[i].dead && powerups[i].type === 'jetpack') n++;
  }
  return n;
}

/** 是否已达到同屏上限（JET.maxOnScreen，默认 1 个） */
function hasAliveJetpack() {
  return aliveJetpackCount() >= JET.maxOnScreen;
}

/** 喷气背包专用刷新检查：车道前后要干净（没有车、低/高障碍，也不是隧道中柱） */
function lanePickableAt(l, z) {
  for (let i = 0; i < obstacles.length; i++) {
    const o = obstacles[i];
    if (o.lane !== l || o.broken || o.ghost) continue;
    const half = (o.depth || 0.6) / 2;
    if (z > o.z - half - 4 && z < o.z + half + 7) return false;
  }
  for (let i = 0; i < tunnels.length; i++) {
    const t = tunnels[i];
    if (l === 1 && z > t.zEnter - 2 && z < t.zExit + 2) return false;
  }
  return true;
}

function spawnPowerup() {
  // 隧道范围内不生成：洞内只能走一侧，另一侧的道具不可达
  for (let i = 0; i < tunnels.length; i++) {
    const t = tunnels[i];
    if (t.zEnter < 78 && t.zExit > 58) return;
  }

  let type = rollPowerType();
  // 同屏最多 1 个喷气背包
  if (type === 'jetpack' && hasAliveJetpack()) type = 'magnet';

  // 喷气背包只落在干净可到达的车道；其他道具沿用原来的宽松规则
  const lanes = [];
  for (let l = 0; l < 3; l++) {
    const ok = (type === 'jetpack') ? lanePickableAt(l, 68) : !laneBlockedAt(l, 68);
    if (ok) lanes.push(l);
  }
  if (!lanes.length) {
    if (type !== 'jetpack') return;
    // 没有完全干净的车道时退而求其次刷普通道具
    type = 'magnet';
    for (let l = 0; l < 3; l++) if (!laneBlockedAt(l, 68)) lanes.push(l);
    if (!lanes.length) return;
  }
  const lane = lanes[Math.floor(Math.random() * lanes.length)];

  powerups.push({
    kind: 'power', type: type, x: laneX(lane), y: 0.98,
    z: 68, spin: Math.random() * 6.283, seed: Math.random() * 6.283, dead: false
  });
}

function jetActive() {
  return !!(activePower && activePower.type === 'jetpack');
}

/** 某类道具是否正在生效（主槽，或飞行期间并行的副槽；叠加规则见 JET.stack） */
function powerActive(type) {
  if (activePower && activePower.type === type) return true;
  if (auxPower && auxPower.type === type) {
    if (jetActive()) return JET.stack[type] !== false;
    return true;
  }
  return false;
}

/** 结束喷气背包状态；飞行期间并行的普通道具恢复为主道具 */
function releaseJetPower() {
  jetPhase = 'none';
  jetTargetY = 0;
  jetLandRate = 0;
  jetWarned = false;
  jetGroundBlocked = false;
  jetCoinClock = 0;
  // 落地后不再有高空收集判定，清掉尚未飞到的空中金币
  pickups = pickups.filter(function (c) { return !c.air; });
  if (activePower && activePower.type === 'jetpack') activePower = null;
  if (auxPower) {
    activePower = auxPower;
    auxPower = null;
  }
  refreshBuffs();
}

/** 落地车道是否安全：能落到长车厢车顶/斜坡，或地面没有障碍 */
function laneLandingSafe(l) {
  const x = laneX(l);
  const top = topInfoAt(x);
  if (top && top.h > 0.5) return true;   // 长车顶 / 斜坡可以直接落
  for (let i = 0; i < obstacles.length; i++) {
    const o = obstacles[i];
    if (o.broken || o.ghost) continue;
    if (o.type !== 'full' && o.type !== 'low' && o.type !== 'high') continue;
    if (Math.abs(x - o.x) > 0.62) continue;
    const half = (o.depth || 0.6) / 2;
    if (o.z + half < -0.55 - JET.guidePad || o.z - half > 0.95 + JET.guidePad) continue;
    // 长车厢车顶 / 斜坡是可以落脚的，交给 topInfoAt 判定
    if (o.type === 'full' && (o.long || o.ramp)) continue;
    return false;
  }
  const t = tunnelActive();
  if (t && Math.abs(x) < 0.56 && pillarNearPlayer(t, 0.5) !== null) return false;
  return true;
}

/** 降落时优先把玩家引导到最近的安全车道 */
function guideLaneForLanding(verbose) {
  if (laneLandingSafe(lane)) {
    jetGroundBlocked = false;
    return false;
  }
  const order = [lane - 1, lane + 1, lane - 2, lane + 2];
  for (let i = 0; i < order.length; i++) {
    const l = order[i];
    if (l < 0 || l > 2) continue;
    if (!laneLandingSafe(l)) continue;
    prevLane = lane;
    lane = l;
    targetX = laneX(l);
    jetGroundBlocked = false;
    if (verbose) {
      showToast('喷气背包自动引导到安全车道', 1.6);
      flash = Math.max(flash, 0.1);
    }
    return true;
  }
  jetGroundBlocked = true;
  return false;
}

/** 下降过程中会撞到的障碍（短车厢 / 低障碍 / 横杆） */
function jetDescentObstacle(x) {
  for (let i = 0; i < obstacles.length; i++) {
    const o = obstacles[i];
    if (o.broken || o.ghost) continue;
    if (o.type !== 'full' && o.type !== 'low' && o.type !== 'high') continue;
    if (Math.abs(x - o.x) > 0.62) continue;
    const half = (o.depth || 0.6) / 2;
    if (o.z + half < -0.55 || o.z - half > 0.95) continue;
    return o;
  }
  return null;
}

function obstacleTopOf(o) {
  if (!o) return 0;
  if (o.type === 'low') return 1.05;
  if (o.type === 'high') return 2.15;
  return roofHeightOf(o);
}

/** 开始降落：时间到或玩家主动结束 */
function startJetLanding(early) {
  if (!jetActive() || jetPhase === 'none' || jetPhase === 'landing') return;
  if (activePower) activePower.timeLeft = Math.max(0, activePower.timeLeft);
  // 隧道上方不能直接落地，先滑翔到出口
  if (tunnelActive()) {
    jetPhase = 'glide';
    showToast('隧道上方无法降落，滑翔到出口', 2.2);
    return;
  }
  jetPhase = 'landing';
  jetLandRate = Math.max(2.0, Math.max(0, playerY) / JET.landTime);
  guideLaneForLanding(true);
  showToast(early ? '提前降落' : '燃料耗尽，准备降落', 1.8);
}

/** 落到地面 */
function finishJetLanding() {
  playerY = 0;
  vy = 0;
  onGround = true;
  roofTrain = null;
  rampTrain = null;
  jumpFromRoof = null;
  airMoves = 0;
  airStartX = playerX;
  releaseJetPower();
  spawnFloat(playerX, 0.9, 0, '安全落地', '#7ce0b0');
  sfx('move');
}

/** 落到长车厢车顶或斜坡 */
function landOnRoofOrRamp(top) {
  const o = top.o;
  playerY = top.h;
  vy = 0;
  onGround = true;
  jumpFromRoof = null;
  airMoves = 0;
  airStartX = playerX;
  if (top.flat || top.h >= roofHeightOf(o) - 0.02) {
    roofTrain = o;
    rampTrain = null;
  } else {
    rampTrain = o;
    roofTrain = null;
  }
  releaseJetPower();
  spawnFloat(playerX, playerY - 0.35, 0, '落到车顶！', '#7ce0b0');
  sfx('move');
}

/** 落点不安全：结束飞行并按碰撞处理（护盾可以挡一次） */
function crashJetLanding(o) {
  if (!jetActive()) return;
  releaseJetPower();
  if (state.mode !== 'playing') return;
  fatal('train', o);
  if (state.mode === 'playing') {
    onGround = false;
    vy = Math.min(vy, 0);
    roofTrain = null;
    rampTrain = null;
    invuln = Math.max(invuln, 0.4);
  }
}

/** 把高度朝目标推进一步（受升 / 降速度限制） */
function moveJetAltitude(cur, target, dt) {
  const rate = target > cur ? JET.climbSpeed : JET.sinkSpeed;
  const step = clamp(target - cur, -rate * dt, rate * dt);
  return clamp(cur + step, 0, JET.maxAlt);
}

/** ↑：短暂升高（有高度上限和速度限制） */
function jetRaise() {
  if (!jetActive()) return;
  if (jetPhase === 'lift' || jetPhase === 'fly') {
    jetTargetY = clamp(jetTargetY + JET.altitudeStep, JET.minAlt, JET.maxAlt);
    if (tunnelActive()) jetTargetY = Math.max(jetTargetY, JET.tunnelClear + 0.1);
    sfx('jump');
  }
}

/** ↓：降低高度；已经最低时提前结束飞行 */
function jetLower() {
  if (!jetActive()) return;
  if (jetPhase === 'glide' || jetPhase === 'landing') return;
  if (jetTargetY <= JET.minAlt + 0.02 || playerY <= JET.minAlt + 0.03) {
    startJetLanding(true);
  } else {
    jetTargetY = Math.max(JET.minAlt, jetTargetY - JET.altitudeStep);
    sfx('move');
  }
}

/** 飞行 / 升降 / 降落的主状态机 */
function updateJetFlight(dt) {
  if (!jetActive() || jetPhase === 'none') return;
  vy = 0;
  onGround = false;
  slideQueued = false;
  const t = tunnelActive();

  if (jetPhase === 'lift') {
    // 0.2~0.4 秒平滑升到巡航高度（飞行途中按 ↑ 也能一起升得更高）
    const rate = Math.max(4.5, JET.cruiseAlt / JET.takeoffTime);
    playerY = Math.min(jetTargetY, playerY + rate * dt);
    if (playerY >= jetTargetY - 0.02) jetPhase = 'fly';
  } else if (jetPhase === 'fly') {
    playerY = moveJetAltitude(playerY, jetTargetY, dt);
  } else if (jetPhase === 'glide') {
    // 隧道上方没有落脚点：保持高度滑翔到出口
    playerY = moveJetAltitude(playerY, Math.max(JET.tunnelClear + 0.12, Math.min(playerY, JET.maxAlt)), dt);
    if (!t) startJetLanding(false);
  } else if (jetPhase === 'landing') {
    if (t) {
      jetPhase = 'glide';
      showToast('隧道上方无法降落，滑翔到出口', 2.2);
    } else {
      playerY -= jetLandRate * dt;
      const top = topInfoAt(playerX);
      if (top && top.h > 0.5 && playerY <= top.h + JET.landTolerance) {
        landOnRoofOrRamp(top);
        return;
      }
      const hit = jetDescentObstacle(playerX);
      if (hit && playerY <= obstacleTopOf(hit) + 0.05) {
        crashJetLanding(hit);
        return;
      }
      if (playerY <= 0) {
        playerY = 0;
        if (laneLandingSafe(lane)) {
          finishJetLanding();
          return;
        }
        if (guideLaneForLanding(true)) {
          playerY = JET.minAlt;   // 悬停换道，再继续下降
        } else if (!laneLandingSafe(lane)) {
          crashJetLanding(jetDescentObstacle(playerX));
          return;
        }
      }
    }
  }

  // 飞越隧道时不能低于隧道净空
  if (t && playerY < JET.tunnelClear) {
    playerY = Math.min(JET.maxAlt, playerY + JET.climbSpeed * dt);
    jetTargetY = Math.max(jetTargetY, JET.tunnelClear + 0.1);
  }
  playerY = clamp(playerY, 0, JET.maxAlt);
}

/* ---------- 道具效果表：新增道具只需在表里加一项 ----------
 * 每个 handler 负责“拾取后发生什么”，通用流程（音效、闪光、刷新 HUD）
 * 由 applyPower 统一处理；磁铁 / 双倍 / 弹跳鞋共用计时类实现。 */
function applySkateboard() {
  shield = true;
  showToast('滑板护盾：可抵挡一次撞击');
}

function applyKey() {
  hasKey = true;
  showToast('复活钥匙：本局可原地复活一次');
}

function applyJetpackPower() {
  if (jetActive()) {
    // 已在飞行：只刷新持续时间，不叠加多个飞行状态
    if (!JET.stack.refresh) {
      showToast('喷气背包正在使用中');
      return;
    }
    activePower.timeLeft = JET.duration;
    activePower.max = JET.duration;
    jetWarned = false;
    if (jetPhase === 'landing' || jetPhase === 'glide') {
      // 正在降落时又吃到一个：重新飞起来
      jetPhase = 'lift';
      jetTargetY = Math.max(playerY, JET.cruiseAlt);
      showToast('喷气背包续上！继续飞行', 1.8);
    } else {
      showToast('喷气背包已刷新 · ' + JET.duration + ' 秒');
    }
  } else {
    // 普通道具暂存到副槽，飞行结束后继续计时（磁铁/双倍/弹跳鞋不丢失）
    if (activePower) auxPower = activePower;
    activePower = { type: 'jetpack', timeLeft: JET.duration, max: JET.duration };
    jetPhase = 'lift';
    jetTargetY = JET.cruiseAlt;
    jetWarned = false;
    jetGroundBlocked = false;
    jetLandRate = 0;
    vy = 0;
    onGround = false;
    roofTrain = null;
    rampTrain = null;
    jumpFromRoof = null;
    airMoves = 0;
    airStartX = playerX;
    sliding = false;
    slideTimer = 0;
    slideQueued = false;
    spawnFloat(playerX, playerY + 1.8, 0, '喷气背包！', '#ff8a3d');
    showToast('喷气背包：← → 换道，↑ 升高，↓ 降落', 2.6);
  }
}

/** 磁铁 / 双倍 / 弹跳鞋：同一套计时逻辑，飞行中进入副槽并行生效 */
function applyTimedPower(type) {
  const info = POWER_INFO[type];
  if (jetActive()) {
    if (auxPower && auxPower.type === type) {
      auxPower.timeLeft = info.dur;
      auxPower.max = info.dur;
    } else {
      auxPower = { type: type, timeLeft: info.dur, max: info.dur };
    }
    showToast(info.name + ' · 飞行中并行生效');
  } else {
    activePower = { type: type, timeLeft: info.dur, max: info.dur };
    showToast(info.name + ' · ' + info.dur + ' 秒');
  }
}

const POWER_HANDLERS = {
  skateboard: applySkateboard,
  key: applyKey,
  jetpack: applyJetpackPower,
  magnet: applyTimedPower,
  double: applyTimedPower,
  sneakers: applyTimedPower
};

function applyPower(type) {
  const info = POWER_INFO[type];
  if (!info) return;
  sfx('power');
  flash = Math.max(flash, 0.22);
  const handler = POWER_HANDLERS[type];
  if (handler) handler(type);
  refreshBuffs();
}
