'use strict';

/* ============================================================
 *  8. 游戏逻辑
 * ============================================================ */
function resetGame() {
  traveled = 0;
  speed = BASE_SPEED;
  score = 0;
  coinScore = 0;
  coinCount = 0;
  mult = 1;
  multBonus = 0;
  coinStreak = 0;
  coinStreakT = 0;
  bankedCoins = 0;
  curve = 0;

  lane = 1;
  prevLane = 1;
  playerX = 0;
  targetX = 0;
  camX = 0;
  playerY = 0;
  vy = 0;
  onGround = true;
  sliding = false;
  slideTimer = 0;
  slideCd = 0;
  runPhase = 0;

  lives = MAX_LIVES;
  regenTimer = 0;
  bumpCd = 0;
  bumpTilt = 0;
  updateLives();

  camY = CAM_HEIGHT;
  camBack = CAM_BACK;
  tunnels = [];
  powerups = [];
  activePower = null;
  auxPower = null;
  jetPhase = 'none';
  jetTargetY = 0;
  jetLandRate = 0;
  jetWarned = false;
  jetGroundBlocked = false;
  jetCoinClock = 0;
  shield = false;
  hasKey = false;
  reviveUsed = false;
  invuln = 0;
  roofTrain = null;
  rampTrain = null;
  jumpFromRoof = null;
  airMoves = 0;
  airStartX = 0;
  jumpBuf = 0;
  coyote = 0;
  slideQueued = false;
  roofIgnoreCd = 0;
  lastFreeLane = 1;
  gapBoost = 1;
  animPose = 'run';
  animPrevPose = 'run';
  animT = 1;
  animDur = 0.12;
  landSquash = 0;
  takeoffSquash = 0;
  roofRunActive = false;
  roofRunObstacles = [];
  tutorialActive = !tutorialDone;
  tutorialStep = 0;
  try { music.playbackRate = 1; } catch (e) { /* 忽略音频异常 */ }
  nextTunnelDist = 1500 + Math.random() * 1200;
  tunnelCd = 30 + Math.random() * 10;
  nextPowerDist = 260 + Math.random() * 100;

  // 每局随机主题与天气；昼夜从随机相位开始
  env.theme = Math.floor(Math.random() * THEMES.length) % THEMES.length;
  env.phase = Math.random();
  envSeed = Math.random() * 1000;
  env.t = 0;
  envSig = '';
  initWeather();
  refreshEnvPalette();

  obstacles = [];
  pickups = [];
  particles = [];

  spawnAcc = 0;
  nextGap = BASE_SPEED * 2.0;
  shake = 0;
  flash = 0;

  shownScore = -1;
  shownCoins = -1;
  shownMult = -1;
  refreshBuffs();
  $('reviveBtn').classList.add('hidden');
  $('toast').classList.remove('show');
  toastTimer = 0;
  hintCd = 0;

  // 预置几排障碍，避免开局长时间空跑
  let seedZ = 25;
  while (seedZ < SPAWN_Z - 12) {
    spawnRow(seedZ);
    seedZ += 20;
  }

  updateHud();
}

function startGame() {
  initAudio();
  resetGame();
  state.mode = 'playing';
  $('startScreen').classList.add('hidden');
  $('overScreen').classList.add('hidden');
  $('pauseScreen').classList.add('hidden');
  startMusic();
}

function pauseGame() {
  if (state.mode !== 'playing') return;
  state.mode = 'paused';
  pointer.active = false;
  $('pauseScreen').classList.remove('hidden');
  stopMusic();
}

function resumeGame() {
  if (state.mode !== 'paused') return;
  state.mode = 'playing';
  $('pauseScreen').classList.add('hidden');
  startMusic();
}

function gameOver() {
  state.mode = 'over';
  pointer.active = false;
  shake = 1;
  flash = 1;
  sfx('crash');

  const final = Math.floor(score);
  let isRecord = false;
  if (final > best) {
    best = final;
    isRecord = true;
    try { localStorage.setItem(BEST_KEY, String(best)); } catch (e) { /* 隐私模式忽略 */ }
  }
  $('bestVal').textContent = best;

  // 金币入存钱罐；复活后继续跑，只结算新增的金币
  const earned = coinCount - bankedCoins;
  if (earned > 0) {
    coinBank += earned;
    bankedCoins = coinCount;
    try { localStorage.setItem(COIN_BANK_KEY, String(coinBank)); } catch (e) { /* 隐私模式忽略 */ }
    $('bankVal').textContent = coinBank;
  }

  // 稍作停顿再弹出结算，让玩家看到撞击瞬间
  setTimeout(function () {
    if (state.mode !== 'over') return;
    // 结算层盖住画面后结束飞行状态，复活 / 重开都不会残留喷气背包
    activePower = null;
    auxPower = null;
    jetPhase = 'none';
    jetTargetY = 0;
    jetLandRate = 0;
    jetWarned = false;
    jetGroundBlocked = false;
    refreshBuffs();
    $('finalScore').textContent = final;
    $('finalBest').textContent = best;
    $('finalCoins').textContent = coinCount;
    $('newRecord').classList.toggle('hidden', !isRecord);
    $('reviveBtn').classList.toggle('hidden', !(hasKey && !reviveUsed));
    $('overScreen').classList.remove('hidden');
  }, 420);
}

/** 钥匙复活：保留分数与位置，清掉身边的车与隧道 */
function reviveGame() {
  if (state.mode !== 'over' || !hasKey || reviveUsed) return;
  hasKey = false;
  reviveUsed = true;
  refreshBuffs();
  $('overScreen').classList.add('hidden');
  $('reviveBtn').classList.add('hidden');

  state.mode = 'playing';
  lives = MAX_LIVES;
  updateLives();
  regenTimer = 0;
  bumpCd = 0;
  invuln = 2.2;
  shake = Math.max(shake, 0.4);

  lane = 1;
  prevLane = 1;
  playerX = 0;
  targetX = 0;
  camX = 0;
  playerY = 0;
  vy = 0;
  onGround = true;
  sliding = false;
  slideTimer = 0;
  roofTrain = null;
  rampTrain = null;
  jumpFromRoof = null;
  airMoves = 0;
  airStartX = playerX;
  roofIgnoreCd = 0;
  activePower = null;
  auxPower = null;
  jetPhase = 'none';
  jetTargetY = 0;
  jetLandRate = 0;
  jetWarned = false;
  jetGroundBlocked = false;
  jetCoinClock = 0;
  shield = false;
  animPose = 'run';
  animPrevPose = 'run';
  animT = 1;
  landSquash = 0;
  takeoffSquash = 0;
  roofRunActive = false;
  roofRunObstacles = [];

  // 清掉撞到身边的车与隧道入口，避免复活即死
  obstacles = obstacles.filter((o) => (o.z - (o.depth || 0) / 2) > 14 || o.z < -4);
  tunnels = tunnels.filter((t) => t.zEnter > 18 || t.zExit < -2);
  powerups = powerups.filter((p) => p.z > 8);

  sfx('revive');
  flash = Math.max(flash, 0.4);
  startMusic();
  showToast('原地复活！还有 ' + MAX_LIVES + ' 条命');
}

function moveLane(dir) {
  if (state.mode !== 'playing') return;
  // 滑铲时不能换道
  if (sliding) {
    shake = Math.max(shake, 0.1);
    if (hintCd <= 0) {
      hintCd = 1.1;
      showToast('滑铲时不能换道');
    }
    return;
  }
  const next = clamp(lane + dir, 0, 2);
  if (next === lane) return;
  // 空中只允许有限次换道，并且限制离起跳点的最大横向距离
  if (!onGround && !roofTrain && !rampTrain && !jetActive()) {
    if (jumpFromRoof && Math.abs(laneX(next) - airStartX) > ROOF.jumpLateral + 0.01) {
      if (hintCd <= 0) {
        hintCd = 0.9;
        showToast('空中横移距离不够');
      }
      return;
    }
    if (airMoves >= ROOF.airMoves) {
      if (hintCd <= 0) {
        hintCd = 0.9;
        showToast('空中只能调整一次方向');
      }
      return;
    }
    airMoves++;
  }
  prevLane = lane;
  lane = next;
  targetX = laneX(lane);
  // 从车顶换道 = 主动跳下车顶
  if (roofTrain) {
    roofTrain = null;
    roofIgnoreCd = 0.38;
    onGround = false;
    vy = Math.min(vy, 0);
    coyote = 0;
  } else if (rampTrain) {
    // 从斜坡侧面跳下：短暂避免被同一列车判定为侧撞
    rampTrain = null;
    roofIgnoreCd = 0.2;
    bumpCd = Math.max(bumpCd, 0.3);
    onGround = false;
    vy = Math.min(vy, 0);
  }
  sfx('move');
}

function tryJump() {
  if (!onGround && coyote <= 0) return;
  jumpBuf = 0;
  coyote = 0;
  jumpFromRoof = roofTrain;
  airMoves = 0;
  airStartX = playerX;
  roofTrain = null;
  rampTrain = null;
  onGround = false;
  sliding = false;
  slideTimer = 0;
  const boost = powerActive('sneakers') ? ROOF.sneakerJump : 1;
  vy = JUMP_V * boost;
  takeoffSquash = 1;
  sfx('jump');
}

function doJump() {
  if (state.mode !== 'playing') return;
  if (jetActive()) { jetRaise(); return; }   // 飞行中：短暂升高
  jumpBuf = 0.16;
  if (onGround || coyote > 0) tryJump();
}

function doSlide() {
  if (state.mode !== 'playing') return;
  if (jetActive()) { jetLower(); return; }   // 飞行中：降低 / 提前结束飞行
  if (sliding || slideCd > 0) return;
  if (!onGround) {
    // 空中下滑：快速落地，落地后接滑铲
    vy = Math.min(vy, -14);
    slideCd = SLIDE_CD;
    slideQueued = true;
    return;
  }
  slideQueued = false;
  sliding = true;
  slideTimer = SLIDE_TIME;
  landSquash = Math.max(landSquash, 0.4);
  sfx('slide');
}

/**
 * 跑者动作过渡：run / jump / slide / fly 之间做短暂交叉淡化，
 * 起跳拉伸、落地压缩，避免姿势瞬间跳变。
 */
function updateRunnerAnim(dt) {
  let pose = 'run';
  if (jetActive()) pose = 'fly';
  else if (sliding) pose = 'slide';
  else if (!onGround && playerY > 0.02) pose = 'jump';

  if (pose !== animPose) {
    const wasAir = animPose === 'jump' || animPose === 'fly';
    animPrevPose = animPose;
    animPose = pose;
    animT = 0;
    animDur = pose === 'slide' ? 0.10 : (pose === 'jump' ? 0.07 : 0.14);
    if ((pose === 'run' || pose === 'slide') && wasAir) landSquash = 1;
    else if (pose === 'slide') landSquash = Math.max(landSquash, 0.4);
  }
  if (animT < 1) animT = Math.min(1, animT + dt / Math.max(0.001, animDur));
  if (landSquash > 0) landSquash = Math.max(0, landSquash - dt * 5.2);
  if (takeoffSquash > 0) takeoffSquash = Math.max(0, takeoffSquash - dt * 7.5);
}

function updateHud() {
  const sc = Math.floor(score);
  if (sc !== shownScore) {
    shownScore = sc;
    $('scoreVal').textContent = sc;
  }
  if (coinCount !== shownCoins) {
    shownCoins = coinCount;
    $('coinVal').textContent = coinCount;
  }
  if (mult !== shownMult) {
    shownMult = mult;
    const el = $('multVal');
    el.textContent = '×' + mult;
    el.classList.toggle('hot', mult > 1);
  }
}

/** 顶部生命红心 */
function updateLives() {
  let html = '';
  for (let i = 0; i < MAX_LIVES; i++) {
    html += '<i class="heart' + (i < lives ? '' : ' off') + '">&#9829;</i>';
  }
  $('lifeVal').innerHTML = html;
}

/** 道具 / 护盾 / 钥匙状态条 */
function refreshBuffs() {
  let html = '';
  const addBuff = function (p, low) {
    if (!p) return;
    const info = POWER_INFO[p.type];
    if (!info) return;
    const pct = clamp(p.timeLeft / Math.max(0.001, p.max), 0, 1);
    let em = p.timeLeft.toFixed(1) + 's';
    if (p.type === 'jetpack' && (jetPhase === 'landing' || jetPhase === 'glide')) {
      em = jetPhase === 'glide' ? '滑翔' : '降落';
    }
    html += '<span class="buff' + (low ? ' low' : '') + '" style="--c:' + info.color + '"><i>' +
      info.glyph + '</i>' + info.name + '<em>' + em + '</em>' +
      '<span class="bar"><b style="transform:scaleX(' + pct.toFixed(3) + ')"></b></span></span>';
  };
  if (activePower) {
    const warn = activePower.type === 'jetpack' &&
      (jetPhase === 'landing' || jetPhase === 'glide' || activePower.timeLeft <= JET.warnTime);
    addBuff(activePower, warn);
  }
  if (auxPower) addBuff(auxPower, false);
  if (shield) html += '<span class="buff" style="--c:#b98cff"><i>板</i>护盾</span>';
  if (hasKey) html += '<span class="buff" style="--c:#ff6b8a"><i>钥</i>可复活</span>';
  if (html === buffSig) return;
  buffSig = html;
  $('buffBar').innerHTML = html;
}

function showToast(msg, dur) {
  const el = $('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  toastTimer = dur || 1.8;
}

/* ---------------- 生成关卡 ---------------- */
function pickCars(lvl) {
  const r = Math.random();
  if (r < 0.56 - lvl * 0.26) return 1;
  if (r < 0.87 - lvl * 0.12) return 2;
  return 3;
}

/** 安全车道尽量靠近上一条，避免连续横穿两条车道 */
function pickFreeLane() {
  if (Math.random() < 0.62) {
    const cand = [lastFreeLane - 1, lastFreeLane, lastFreeLane + 1].filter(function (l) { return l >= 0 && l <= 2; });
    return cand[Math.floor(Math.random() * cand.length)];
  }
  return Math.floor(Math.random() * 3);
}

function spawnBarrier(type, lane, zNear) {
  const depth = type === 'low' ? 0.6 : 0.52;
  obstacles.push({
    kind: 'obs', type: type, lane: lane, x: laneX(lane),
    z: zNear + depth / 2, depth: depth, checked: false, variant: 0
  });
}

/** 迎面车安全检查：不能和另外两条道的车组成三车道封死 */
function oncomingSafe(lane, z, depth) {
  const near = obstacles.filter(function (o) {
    return o.type === 'full' && !o.broken && !o.ghost && Math.abs(o.z - z) < depth / 2 + 9;
  });
  const others = [0, 1, 2].filter(function (l) { return l !== lane; });
  // 有任意一条其他车道被占，都说明这条道还能走；两条都被占才拒绝
  const lanesHit = {};
  for (let i = 0; i < near.length; i++) {
    if (others.indexOf(near[i].lane) >= 0) lanesHit[near[i].lane] = true;
  }
  return !(lanesHit[others[0]] && lanesHit[others[1]]);
}

/** 长车厢：一段普通车头 + 一长段平车顶，供玩家在顶上跑动 */
function makeRoofCar(lane, zNear, roofH, len) {
  const bodyLen = len || ROOF.longLen;
  const depth = CAR_LEN + CAR_GAP + bodyLen;
  return {
    kind: 'obs', type: 'full', lane: lane, x: laneX(lane),
    z: zNear + depth / 2, depth: depth, cars: 1, carLen: CAR_LEN, gap: CAR_GAP,
    moving: false, extra: 0, variant: Math.floor(Math.random() * 4),
    checked: false, broken: false, ghost: false,
    long: true, roofH: roofH, lastStep: 0
  };
}

/** 车顶金币 / 道具：挂在列车上，随列车一起移动，不会从车顶漂走 */
function spawnRoofLoot(o) {
  const h = o.roofH || TRAIN_H;
  const zn = o.z - o.depth / 2 + 0.9;
  const zf = o.z + o.depth / 2 - 0.9;
  if (Math.random() < ROOF.coinChance) {
    for (let z = zn; z <= zf; z += ROOF.coinStep) {
      pickups.push({
        kind: 'coin', x: o.x, y: h + 0.62, z: z,
        spin: Math.random() * 6.283, seed: Math.random() * 10,
        dead: false, roof: true, owner: o
      });
    }
  }
  if (Math.random() < ROOF.powerChance) {
    // 只有带斜坡、能直接跑上去的长车顶才允许刷喷气背包；同屏最多 1 个
    let type = rollPowerType();
    if (type === 'jetpack' && (!o.ramp || hasAliveJetpack())) type = 'magnet';
    powerups.push({
      kind: 'power', type: type, x: o.x, y: h + 1.02, z: o.z,
      spin: Math.random() * 6.283, seed: Math.random() * 6.283,
      dead: false, owner: o
    });
  }
}

/**
 * 车顶跑酷挑战：三列并排的斜坡车厢开场，随后 18 段长车厢车顶
 * 在三条车道间交替延伸。每段车顶都比最高车速下的跳跃距离更长，
 * 保证玩家在任意速度都能跳到下一段，只需在落地前换好车道。
 */
function startRoofRunChallenge() {
  // 清空远处线路，为三列并排的斜坡让出空间；保留玩家脚下附近的车
  obstacles = obstacles.filter(function (o) {
    return o === roofTrain || (o.z - (o.depth || 0) / 2) < 14 || o.z < -4;
  });
  pickups = pickups.filter(function (c) { return c.z < 14; });
  powerups = powerups.filter(function (p) { return p.z < 14; });
  roofRunObstacles = [];

  const zStart = SPAWN_Z;
  const oldMaxChain = ROOF.maxChain;
  ROOF.maxChain = 1;          // 三列斜坡车顶保持等长，开局高度一致
  for (let l = 0; l < 3; l++) {
    const o = spawnTrain(l, zStart, false, { forceRamp: true });
    if (o) roofRunObstacles.push(o);
  }
  ROOF.maxChain = oldMaxChain;

  let far = zStart;
  for (let i = 0; i < roofRunObstacles.length; i++) {
    const o = roofRunObstacles[i];
    far = Math.max(far, o.z + o.depth / 2);
  }

  let cursor = far + ROOF_RUN.gap;
  for (let i = 0; i < ROOF_RUN.segments; i++) {
    const lane = ROOF_RUN.lanePattern[i % ROOF_RUN.lanePattern.length];
    const o = makeRoofCar(lane, cursor, TRAIN_H, ROOF_RUN.len);
    obstacles.push(o);
    roofRunObstacles.push(o);
    spawnRoofLoot(o);
    cursor += o.depth + ROOF_RUN.gap;
  }

  roofRunActive = true;
  // 挑战期间不刷隧道；结束后再按正常节奏安排下一次
  nextTunnelDist = traveled + 1600 + Math.random() * 1400;
  tunnelCd = 45;
  showToast('车顶跑酷挑战：三列斜坡已就位，沿长车厢顶部连续跳跃！', 4);
  sfx('tunnel');
}

/** 隧道附近不生成车顶平台，避免长车厢和隧道洞口互相穿插 */
function roofBlockedByTunnel(zNear, depth) {
  for (let i = 0; i < tunnels.length; i++) {
    const t = tunnels[i];
    if (t.zEnter < zNear + depth + 7 && t.zExit > zNear - 7) return true;
  }
  return false;
}

/** 前方是否有太近的隧道入口：有的话不生成斜坡车，保证玩家有时间反应 */
function roofTunnelConflict(zNear, depth) {
  for (let i = 0; i < tunnels.length; i++) {
    const t = tunnels[i];
    if (t.zEnter > zNear - 12 && t.zEnter < zNear + depth + 26) return true;
  }
  return false;
}

/** 车顶连段占位检查：目标 z 区间内是否已有静止列车（可排除发起者） */
function roofSlotClear(lane, zn, depth, except) {
  const zf = zn + depth;
  for (let i = 0; i < obstacles.length; i++) {
    const p = obstacles[i];
    if (p === except || p.type !== 'full' || p.broken || p.ghost || p.moving || p.lane !== lane) continue;
    if (zf > p.z - p.depth / 2 - 2 && zn < p.z + p.depth / 2 + 2) return false;
  }
  return true;
}

function spawnTrain(lane, zNear, allowMoving, opts) {
  const lvl = clamp(traveled / 4500, 0, 1);
  const forceRamp = !!(opts && opts.forceRamp);
  const noRamp = !!(opts && opts.noRamp);
  let cars = pickCars(lvl);
  if (forceRamp) cars = Math.max(2, cars);
  let depth = cars * CAR_LEN + (cars - 1) * CAR_GAP;
  let z = zNear + depth / 2;
  let moving = !!allowMoving && traveled > 360 && Math.random() < 0.07 + lvl * 0.35;
  if (moving) {
    // 迎面车速度快，不能生成在任何同车道列车之后，否则会从后面追上并穿模
    for (let i = 0; i < obstacles.length; i++) {
      const p = obstacles[i];
      if (p.type === 'full' && p.lane === lane && !p.broken && !p.ghost && p.z < z + 1.5) {
        moving = false;
        break;
      }
    }
  }
  if (moving && !oncomingSafe(lane, z, depth)) moving = false;

  // 同一车道已有列车（尤其是慢速长车厢）时不再叠放；迎面车也不允许穿过静止车
  for (let i = 0; i < obstacles.length; i++) {
    const p = obstacles[i];
    if (p.type !== 'full' || p.broken || p.ghost || p.lane !== lane) continue;
    if (zNear < p.z + p.depth / 2 + 2.5 && zNear + depth > p.z - p.depth / 2 - 2.5) return null;
    // 长车厢只有半速，后面的车会追尾：给它留出足够长的净空
    if (p.long && zNear >= p.z + p.depth / 2 - 3 && zNear < p.z + p.depth / 2 + 40) return null;
  }

  const o = {
    kind: 'obs', type: 'full', lane: lane, x: laneX(lane),
    z: z, depth: depth, cars: cars, carLen: CAR_LEN, gap: CAR_GAP,
    moving: moving, extra: moving ? speed * 0.6 : 0,
    variant: Math.floor(Math.random() * 4),
    checked: false, broken: false, ghost: false, lastStep: 0
  };

  // 一部分静止多节列车带斜坡车厢；其中一部分再接一段长车厢车顶
  const rampsAllowed = !moving && !noRamp && !roofTunnelConflict(zNear, 12);
  const wantRamp = rampsAllowed &&
    (forceRamp || (cars >= 2 && Math.random() < ROOF.rampChance));
  if (wantRamp) {
    o.ramp = true;
    o.rampLen = ROOF.rampLen;
    o.roofH = ROOF.rampHeight;
    const useLong = (forceRamp || Math.random() < ROOF.longChance) &&
      !roofBlockedByTunnel(zNear, CAR_LEN + CAR_GAP + ROOF.longLen);
    if (useLong) {
      o.long = true;
      o.cars = 1;
      o.depth = CAR_LEN + CAR_GAP + ROOF.longLen;
      o.z = zNear + o.depth / 2;
      z = o.z;
      depth = o.depth;
    }
  }
  if (o.long) {
    // 长车顶会向远处延伸，按真实长度再检查一次，避免和前方列车叠放
    const zn2 = o.z - o.depth / 2, zf2 = o.z + o.depth / 2;
    for (let i = 0; i < obstacles.length; i++) {
      const p = obstacles[i];
      if (p.type !== 'full' || p.broken || p.ghost || p.lane !== lane) continue;
      if (zn2 < p.z + p.depth / 2 + 2.5 && zf2 > p.z - p.depth / 2 - 2.5) return null;
    }
  }
  obstacles.push(o);

  if (o.long) {
    spawnRoofLoot(o);

    // 车顶间跳跃：在前一段车顶结束后留出间隙，再放一段可落脚的车顶。
    // 第二段经常换一条车道，玩家需要在空中横向调整一次。
    if (ROOF.maxChain >= 2 && Math.random() < 0.68) {
      // 后一段更高时把间隙收窄一点，保证跳跃弧线够得着
      const gap2 = ROOF.heightDiff > 0 ? Math.max(1.2, ROOF.gap - 1.0) : ROOF.gap;
      const zn2 = zNear + o.depth + gap2;
      const roofH2 = roofHeightOf(o) + ROOF.heightDiff;
      const len2 = CAR_LEN + CAR_GAP + ROOF.longLen;
      const sideLanes = [lane - 1, lane + 1].filter(function (l) {
        return l >= 0 && l <= 2 && roofSlotClear(l, zn2, len2, o) &&
          !roofBlockedByTunnel(zn2, len2);
      });
      let roofLane2 = lane;
      if (sideLanes.length) {
        roofLane2 = sideLanes[Math.floor(Math.random() * sideLanes.length)];
      }
      if (roofSlotClear(roofLane2, zn2, len2, o) && !roofBlockedByTunnel(zn2, len2)) {
        const c2 = makeRoofCar(roofLane2, zn2, roofH2);
        obstacles.push(c2);
        spawnRoofLoot(c2);
      }
    }
  } else if (!moving && o.ramp && Math.random() < 0.72) {
    // 普通斜坡车顶的金币
    const n = 2 + Math.floor(Math.random() * 3);
    for (let i = 0; i < n; i++) {
      pickups.push({
        kind: 'coin', x: laneX(lane), y: roofHeightOf(o) + 0.62,
        z: zNear + 1.0 + i * 1.35, spin: Math.random() * 6.283,
        seed: Math.random() * 10, dead: false, roof: true, owner: o
      });
    }
  }
  return o;
}

/** 开局教学：前四排固定为 跳 / 滑 / 换道 / 斜坡，接近时弹出提示 */
function spawnTutorialRow(z) {
  const row = TUTORIAL_ROWS[tutorialStep];
  if (!row) { tutorialActive = false; return; }
  tutorialStep++;
  if (tutorialStep >= TUTORIAL_ROWS.length) tutorialActive = false;

  let o = null;
  if (row.type === 'low' || row.type === 'high') {
    spawnBarrier(row.type, row.lane, z);
    o = obstacles[obstacles.length - 1];
  } else {
    o = spawnTrain(row.lane, z, false, row.type === 'ramp' ? { forceRamp: true } : { noRamp: true });
  }
  if (o) o.tip = row.tip;
  lastFreeLane = 1;
}

/** 生成线附近这条车道是否没有静止列车（长车厢很慢，不能按老节奏假设它已经走开） */
function laneClearAt(l, z, pad) {
  for (let i = 0; i < obstacles.length; i++) {
    const o = obstacles[i];
    if (o.type !== 'full' || o.broken || o.ghost || o.lane !== l || o.moving) continue;
    if (o.z + o.depth / 2 > z - pad && o.z - o.depth / 2 < z + pad) return false;
  }
  return true;
}

function spawnRow(startZ) {
  const z = (typeof startZ === 'number') ? startZ : SPAWN_Z;
  const lvl = clamp(traveled / 4500, 0, 1);
  if (roofRunActive) return;   // 车顶挑战期间只刷新挑战 convoy
  if (tunnelCoversSpawn()) return;
  if (tutorialActive) {
    spawnTutorialRow(z);
    return;
  }

  // 固定留出一条完全空着的安全车道；若这条道还停着慢速长车厢，换一条
  let freeLane = pickFreeLane();
  if (!laneClearAt(freeLane, z, 14)) {
    const avail = [0, 1, 2].filter(function (l) { return laneClearAt(l, z, 14); });
    if (!avail.length) return;   // 三条道都还有长车厢，这一拍不生成
    freeLane = avail[Math.floor(Math.random() * avail.length)];
  }
  const others = [0, 1, 2].filter(function (l) {
    return l !== freeLane && laneClearAt(l, z, 9);
  });
  for (let i = others.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const t = others[i]; others[i] = others[j]; others[j] = t;
  }

  // 迎面车就在生成线附近时，这一排只堵一条道，避免三条道被同时封死
  let moverNear = false;
  for (let i = 0; i < obstacles.length; i++) {
    const o = obstacles[i];
    if (o.moving && !o.broken && !o.ghost && Math.abs(o.z - z) < 10) { moverNear = true; break; }
  }

  const count = moverNear ? 1 : (Math.random() < 0.5 + lvl * 0.35 ? 2 : 1);
  const blocked = others.slice(0, count);
  let trains = 0;

  for (let i = 0; i < blocked.length; i++) {
    const l = blocked[i];
    const r = Math.random();
    if (r < 0.56 + lvl * 0.12) {
      spawnTrain(l, z, true);
      trains++;
    } else if (r < 0.8) {
      spawnBarrier('low', l, z);
    } else {
      spawnBarrier('high', l, z);
    }
  }

  // 保证列车出现的频率（把本排的普通障碍替换成列车）
  if (!trains && blocked.length && Math.random() < 0.42) {
    const l = blocked[0];
    obstacles = obstacles.filter(function (o) {
      return !(o.lane === l && Math.abs((o.z - (o.depth || 0) / 2) - z) < 0.8);
    });
    spawnTrain(l, z, true);
  }

  gapBoost = Math.abs(freeLane - lastFreeLane) >= 2 ? 1.3 : 1;
  lastFreeLane = freeLane;

  // 金币铺在安全车道上，兼作路线提示
  if (Math.random() < 0.74) {
    const n = 3 + Math.floor(Math.random() * 3);
    for (let i = 0; i < n; i++) {
      pickups.push({
        kind: 'coin', x: laneX(freeLane), y: 0.62,
        z: z + 4.5 + i * 2.4, spin: Math.random() * 6.283,
        seed: Math.random() * 10, dead: false
      });
    }
  }
}

/* ---------------- 隧道 ---------------- */
function tunnelActive() {
  for (let i = 0; i < tunnels.length; i++) {
    const t = tunnels[i];
    if (t.zEnter <= 0.35 && t.zExit >= 0.35) return t;
  }
  return null;
}

/** 指定 z 是否处在某条隧道内（画空白地坪 / 清理中道列车用） */
function tunnelAtZ(z) {
  for (let i = 0; i < tunnels.length; i++) {
    const t = tunnels[i];
    if (z >= t.zEnter && z <= t.zExit) return t;
  }
  return null;
}

function inTunnel() {
  return !!tunnelActive();
}

function tunnelCoversSpawn() {
  for (let i = 0; i < tunnels.length; i++) {
    const t = tunnels[i];
    if (t.zEnter < SPAWN_Z + 8 && t.zExit > SPAWN_Z - 2) return true;
  }
  return false;
}

function buildTunnel(zEnter, len, side, isLong) {
  // 中柱间隔出现：中间车道在两根立柱之间可以通行，撞柱才致命。
  // 长隧道的立柱间距放大到 3 倍，中间避难走廊更长。
  const pillarOffs = [];
  const pillarGap = isLong ? TUNNEL_PILLAR_GAP_LONG : TUNNEL_PILLAR_GAP;
  for (let off = TUNNEL_PILLAR_FIRST; off < len - 2; off += pillarGap) pillarOffs.push(off);

  const t = {
    zEnter: zEnter, zExit: zEnter + len, len: len, side: side,
    long: !!isLong, warned: false, pillarOffs: pillarOffs
  };
  tunnels.push(t);

  // 短隧道每两根立柱之间最多一列；长隧道立柱间距更大，按更高概率来车，
  // 并有机会在同一侧边道追加一列。追加车与前车同侧，另一侧边道始终畅通，
  // 不会出现两条边道同时封死。
  const trainChance = isLong ? TUNNEL_LONG_TRAIN_CHANCE : TUNNEL_TRAIN_CHANCE;
  for (let i = 0; i + 1 < pillarOffs.length; i++) {
    if (Math.random() >= trainChance) continue;
    const a = pillarOffs[i], b = pillarOffs[i + 1];
    const zNear = zEnter + (a + b) / 2 - CAR_LEN / 2;
    const lane = Math.random() < 0.5 ? 0 : 2;
    addTunnelTrain(zNear, lane);
    if (isLong && Math.random() < TUNNEL_LONG_TRAIN_SECOND_CHANCE) {
      const secondNear = zNear + CAR_LEN + TUNNEL_LONG_TRAIN_GAP;
      if (secondNear + CAR_LEN <= zEnter + len - 2) addTunnelTrain(secondNear, lane);
    }
  }
  return t;
}

/** 洞内迎面车：单节短车厢，比隧道更快地朝玩家驶来 */
function addTunnelTrain(zNear, lane) {
  obstacles.push({
    kind: 'obs', type: 'full', lane: lane, x: laneX(lane),
    z: zNear + CAR_LEN / 2, depth: CAR_LEN, cars: 1, carLen: CAR_LEN, gap: 0,
    moving: true, extra: speed * TUNNEL_TRAIN_EXTRA,
    variant: Math.floor(Math.random() * 4),
    checked: false, broken: false, ghost: false, tunnel: true
  });
}

function spawnTunnel() {
  const lvl = clamp(traveled / 4500, 0, 1);
  const zEnter = SPAWN_Z + 26;

  // 长车厢车顶正处在洞口附近时先不建隧道，避免“刚上顶就撞顶”
  for (let i = 0; i < obstacles.length; i++) {
    const o = obstacles[i];
    if (!o.long || o.broken || o.ghost) continue;
    const zn = o.z - o.depth / 2, zf = o.z + o.depth / 2;
    if (zn < zEnter + 30 && zf > zEnter - 8) {
      nextTunnelDist = traveled + 60;
      tunnelCd = 3;
      return;
    }
  }

  const shortLen = TUNNEL_LEN_MIN + Math.random() * (TUNNEL_LEN_MAX - TUNNEL_LEN_MIN);
  const isLong = Math.random() < TUNNEL_LONG_CHANCE;
  const len = isLong ? shortLen * TUNNEL_LONG_MULT : shortLen;   // 长隧道是短隧道的 10 倍长
  const side = Math.random() < 0.5 ? 0 : 2;         // 放行的一侧
  buildTunnel(zEnter, len, side, isLong);
  nextTunnelDist = traveled + 1500 + Math.random() * 1500 - lvl * 500;
  // 长隧道要在洞里待很久，额外留出冷却，避免出口刚过又立刻刷下一座
  tunnelCd = Math.max(18, 30 + Math.random() * 10 - lvl * 10) + (isLong ? 14 : 0);

  // 入口处常有一列静止车占住另一侧；放行侧保证无车
  const blockLane = side === 0 ? 2 : 0;
  const zNear = zEnter - 6;
  const clear = !obstacles.some(function (o) {
    return o.lane === blockLane && Math.abs(o.z - zNear) < 11;
  });
  if (clear && Math.random() < 0.7) spawnTrain(blockLane, zNear, false);

  sfx('tunnel');
  showToast((isLong ? '前方长隧道' : '前方短隧道') + '：' +
    (side === 0 ? '走左侧' : '走右侧') + '，洞内可进中间躲车', 3);
}

function updateTunnels(dz) {
  for (let i = tunnels.length - 1; i >= 0; i--) {
    const t = tunnels[i];
    t.zEnter -= dz;
    t.zExit -= dz;
    if (t.zExit < -4) {
      tunnels.splice(i, 1);
      // 长隧道出洞后留一段缓冲，别紧接着又进隧道
      if (t.long) {
        tunnelCd = Math.max(tunnelCd, 14);
        nextTunnelDist = Math.max(nextTunnelDist, traveled + 700);
      }
      continue;
    }

    if (!t.warned && t.zEnter < 34) {
      t.warned = true;
      showToast((t.long ? '长隧道入口' : '短隧道入口') + '：' + (t.side === 0 ? '走左侧' : '走右侧'));
    }
    // 车顶玩家：提前提示隧道限高，仍留在车顶会在入口处撞顶
    if (!t.roofWarned && roofTrain && t.zEnter < 52 && t.zEnter > 4) {
      t.roofWarned = true;
      showToast('前方隧道限高！跳跃或换道离开车顶', 3.2);
    }
  }
}

/** 玩家 z≈0 处是否正对着一根立柱 */
function pillarNearPlayer(t, pad) {
  if (!t || !t.pillarOffs) return null;
  const p = pad || 0;
  for (let i = 0; i < t.pillarOffs.length; i++) {
    const pz = t.zEnter + t.pillarOffs[i];
    if (pz <= 0.35 + p && pz + TUNNEL_PILLAR_D >= -0.35 - p) return pz;
  }
  return null;
}

function trainAtPlayer(lane, pad) {
  const p = pad || 0;
  for (let i = 0; i < obstacles.length; i++) {
    const o = obstacles[i];
    if (o.type !== 'full' || o.broken || o.ghost || o.lane !== lane) continue;
    if (o.z - o.depth / 2 <= 0.45 + p && o.z + o.depth / 2 >= -0.45 - p) return o;
  }
  return null;
}

/** 兜底：立柱就在脚下时，绝不允许两条边道同时被列车封死 */
function guardTunnelTriple() {
  const t = tunnelActive();
  if (!t || pillarNearPlayer(t, 0.9) === null) return;
  const a = trainAtPlayer(0, 0.9);
  const b = trainAtPlayer(2, 0.9);
  if (a && b) (a.z > b.z ? a : b).ghost = true;
}

/** 中间车道撞柱判定（喷气背包可飞过） */
function checkTunnelHazard() {
  const t = tunnelActive();
  if (!t) return false;
  if (pillarNearPlayer(t, 0) !== null && Math.abs(playerX) < 0.56 && !jetActive()) {
    fatal('pillar');
    return state.mode !== 'playing';
  }
  return false;
}

/* ---------------- 公平性 / 碰撞 ---------------- */
/** 列车车顶高度（长车厢可以有不同的平台高度） */
function roofHeightOf(o) {
  return (o && o.roofH) || TRAIN_H;
}

/**
 * 列车在玩家脚下 z=0 处的可落脚高度。
 * 返回 -1 表示这里不是车顶/斜坡；斜坡返回坡面高度，平面车顶返回车顶高度。
 * 长车厢（o.long）即使没有斜坡，也返回平面高度，供“车顶间跳跃”落点判定。
 */
function trainTopAt(o, x) {
  if (o.type !== 'full' || o.broken || o.ghost || o.moving) return -1;
  if (Math.abs(x - o.x) > 0.6) return -1;
  const zn = o.z - o.depth / 2;
  const zf = o.z + o.depth / 2;
  const h = roofHeightOf(o);
  if (zf < -0.1) return -1;

  if (o.ramp) {
    // 斜坡的可踩范围以“坡底”为准，不能用“车头距离”挡掉：
    // 否则上坡判定每帧被清空，玩家会一直留在地面，直到车头贴近才瞬移上车顶。
    const base = zn - o.rampLen;
    if (zn > 0) {
      // 坡面：坡底一进入玩家脚下就按坡面高度连续上升
      if (base > 0.45) return -1;
      return Math.max(0.02, h * clamp((0 - base) / o.rampLen, 0, 1));
    }
    return h;   // 已经站上平面车顶
  }
  if (zn > 0.45) return -1;
  if (o.long) return h;  // 无斜坡的长车顶：只能从另一段车顶跳过来
  // 弹跳鞋或从任意车顶起跳时，普通静止车厢顶也可以落脚、继续奔跑
  if (jumpFromRoof || powerActive('sneakers')) return h;
  return -1;
}

function topInfoAt(x) {
  let best = null;
  for (let i = 0; i < obstacles.length; i++) {
    const o = obstacles[i];
    const h = trainTopAt(o, x);
    if (h > 0 && (!best || h > best.h)) {
      const zn = o.z - o.depth / 2;
      // 平面车顶用更严格的抓地容差；坡面仍用宽松容差
      best = { o: o, h: h, flat: !(o.ramp && zn > 0.05) };
    }
  }
  return best;
}

/** 已经踩上斜坡（含继续往上跑）的那列车 */
function rampAt(x) {
  for (let i = 0; i < obstacles.length; i++) {
    const o = obstacles[i];
    if (!o.ramp || o.type !== 'full' || o.broken || o.ghost || o.moving) continue;
    if (Math.abs(x - o.x) > 0.6) continue;
    const zn = o.z - o.depth / 2;
    const zf = o.z + o.depth / 2;
    const base = zn - o.rampLen;
    if (base < 0.45 && zf > -0.1) return o;
  }
  return null;
}

/** 迎面车不能超到“另外两条道都已被占”的位置，避免三条道同时封死 */
function moverClear(o) {
  const others = o.lane === 0 ? [1, 2] : (o.lane === 1 ? [0, 2] : [0, 1]);
  let a = false, b = false;
  for (let i = 0; i < obstacles.length; i++) {
    const p = obstacles[i];
    if (p === o || p.type !== 'full' || p.broken || p.ghost) continue;
    if (Math.abs(p.z - o.z) > 11) continue;
    if (p.lane === others[0]) a = true;
    else if (p.lane === others[1]) b = true;
  }
  return !(a && b);
}

/** 最后一层保险：任何时刻都不允许三条车道同时被列车封死（斜坡可直接跑上去，不算封路） */
function enforceFairness() {
  const near = [];
  for (let i = 0; i < obstacles.length; i++) {
    const o = obstacles[i];
    if (o.type !== 'full' || o.broken || o.ghost || o.ramp) continue;
    if (o.z - o.depth / 2 < 7 && o.z + o.depth / 2 > -2) near.push(o);
  }
  if (near.length < 3) return;
  for (let a = 0; a < near.length; a++) {
    for (let b = a + 1; b < near.length; b++) {
      for (let c = b + 1; c < near.length; c++) {
        const A = near[a], B = near[b], C = near[c];
        if (A.lane === B.lane || B.lane === C.lane || A.lane === C.lane) continue;
        const na = A.z - A.depth / 2, nb = B.z - B.depth / 2, nc = C.z - C.depth / 2;
        if (Math.abs(na - nb) < 3.5 && Math.abs(nb - nc) < 3.5) {
          const arr = [A, B, C].sort(function (p, q) {
            return (q.z - q.depth / 2) - (p.z - p.depth / 2);
          });
          arr[0].ghost = true;
          return;
        }
      }
    }
  }
}

function fatal(kind, o) {
  if (state.mode !== 'playing') return;
  if (invuln > 0) return;

  if (shield) {
    shield = false;
    invuln = 1.6;
    refreshBuffs();
    if (o) { o.broken = true; o.brokenT = 0.7; }
    if (kind === 'pillar') {
      lane = playerX < 0 ? 0 : 2;
      prevLane = lane;
      targetX = laneX(lane);
      playerX = targetX;
    }
    roofTrain = null;
    rampTrain = null;
    onGround = false;
    vy = Math.min(vy, 0);
    shake = Math.max(shake, 0.5);
    flash = Math.max(flash, 0.5);
    sfx('shield');
    showToast('滑板护盾挡下了一次撞击！');
    spawnFloat(playerX, 1.8, 0, '护盾！', '#b98cff');
    return;
  }

  gameOver();
}

/* ---------------- 主更新 ---------------- */
function update(dt) {
  // 速度随距离提升；在斜坡上略微减速（参数 ROOF.rampSlow）
  speed = BASE_SPEED + Math.min(MAX_SPEED - BASE_SPEED, traveled * SPEED_GAIN);
  // 喷气飞行阶段：世界推进速度提高到 4 倍（起飞的 0.32 秒保持原速）
  const flying = jetActive() && (jetPhase === 'fly' || jetPhase === 'glide' || jetPhase === 'landing');
  const speedMult = flying ? JET.speedMult : 1;
  const dz = speed * speedMult * dt * (rampTrain ? ROOF.rampSlow : 1);
  traveled += dz;
  // 长隧道入口附近及洞内取消视觉弯道，避免弯道把深处立柱和出口遮住
  let straightTunnel = false;
  for (let i = 0; i < tunnels.length; i++) {
    const t = tunnels[i];
    if (t.long && t.zExit > 0 && t.zEnter < 30) { straightTunnel = true; break; }
  }
  const curveTarget = straightTunnel ? 0 : Math.sin(traveled * 0.008) * 1.2;
  curve += (curveTarget - curve) * Math.min(1, dt * (straightTunnel ? 10 : 4));

  // 分数倍率：每 800 米 +1，最高 ×6（参考工程 mult）
  const newMult = 1 + Math.min(5, Math.floor(traveled / 800));
  if (newMult !== mult) {
    mult = newMult;
    showToast('分数倍率 ×' + mult);
    sfx('level');
  }
  multBonus += dz * (mult - 1);

  // 背景音乐随速度加快
  const rate = 1 + clamp((speed - BASE_SPEED) / (MAX_SPEED - BASE_SPEED), 0, 1) * 0.22;
  if (Math.abs(music.playbackRate - rate) > 0.01) {
    try { music.playbackRate = rate; } catch (e) { /* 忽略音频异常 */ }
  }

  // 跑出教学区后不再显示
  if (!tutorialDone && traveled > 300) {
    tutorialDone = true;
    try { localStorage.setItem(TUTORIAL_KEY, '1'); } catch (e) { /* 隐私模式忽略 */ }
  }

  updateEnv(dt);
  if (invuln > 0) invuln = Math.max(0, invuln - dt);
  if (hintCd > 0) hintCd = Math.max(0, hintCd - dt);
  if (coinStreakT > 0) {
    coinStreakT = Math.max(0, coinStreakT - dt);
    if (coinStreakT === 0) coinStreak = 0;
  }

  // 道具倒计时
  if (activePower) {
    if (activePower.type === 'jetpack') {
      // 飞行中才消耗燃料；降落 / 滑翔阶段不再计时
      if (jetPhase === 'lift' || jetPhase === 'fly') {
        activePower.timeLeft -= dt;
        if (!jetWarned && activePower.timeLeft <= JET.warnTime) {
          jetWarned = true;
          showToast('燃料不足，准备降落！', 2.2);
          flash = Math.max(flash, 0.12);
        }
        if (activePower.timeLeft <= 0) {
          activePower.timeLeft = 0;
          startJetLanding(false);
        }
      }
    } else {
      activePower.timeLeft -= dt;
      if (activePower.timeLeft <= 0) activePower = null;
    }
  }
  if (auxPower) {
    auxPower.timeLeft -= dt;
    if (auxPower.timeLeft <= 0) auxPower = null;
  }
  refreshBuffs();
  const jet = jetActive();

  // 高空金币：飞行阶段沿航线持续铺金，落地前停止
  if (jet && (jetPhase === 'fly' || jetPhase === 'glide')) {
    jetCoinClock -= dt;
    if (jetCoinClock <= 0) {
      jetCoinClock = JET.coinInterval;
      const z0 = JET.coinZ + Math.random() * 6;
      const y0 = Math.max(playerY + 0.25, JET.cruiseAlt * 0.9);
      for (let l = 0; l < 3; l++) {
        pickups.push({
          kind: 'coin', x: laneX(l), y: y0 + (l === 1 ? 0.3 : 0),
          z: z0 + (l === 1 ? 1.6 : 0), spin: Math.random() * 6.283,
          seed: Math.random() * 10, dead: false, air: true
        });
      }
    }
  } else {
    jetCoinClock = 0;
  }

  // 镜头：踩斜坡 / 车顶时抬高成俯视，提前看清前路与车顶间隙；
  // 离地后仍保持，落到地面再平滑降回普通视角
  const jetLift = jet
    ? (JET.cruiseAlt + 0.7 - CAM_HEIGHT) * clamp(playerY / JET.cruiseAlt, 0, 1) +
      Math.max(0, playerY - JET.cruiseAlt) * 0.95
    : 0;
  let camGoal = CAM_HEIGHT + jetLift;
  let camBackGoal = CAM_BACK;
  let camRate = jet ? 7 : 4.2;
  if (!jet) {
    let high = 0;
    if (roofTrain || jumpFromRoof) high = 1;
    else if (rampTrain) high = clamp(playerY / ROOF.rampHeight, 0, 1);
    if (high > 0) {
      camGoal = CAM_HEIGHT + (ROOF_CAM_HEIGHT - CAM_HEIGHT) * high;
      camBackGoal = CAM_BACK + (ROOF_CAM_BACK - CAM_BACK) * high;
      camRate = 7.5;
    }
  }
  camY += (camGoal - camY) * Math.min(1, dt * camRate);
  camBack += (camBackGoal - camBack) * Math.min(1, dt * camRate);

  // 平滑换道（飞行中使用 JET.laneSpeed 单独调节）
  playerX += (targetX - playerX) * Math.min(1, dt * (jet ? JET.laneSpeed : 16));
  if (Math.abs(targetX - playerX) < 0.003) playerX = targetX;
  camX += (playerX * 0.32 - camX) * Math.min(1, dt * 5);

  // 跳跃缓冲 / 离地宽限
  if (jumpBuf > 0) {
    jumpBuf = Math.max(0, jumpBuf - dt);
    if (onGround || coyote > 0) tryJump();
  }
  if (coyote > 0) coyote = Math.max(0, coyote - dt);

  // 垂直运动
  if (jet) {
    updateJetFlight(dt);
    if (state.mode !== 'playing') return;
  } else if (!onGround) {
    vy += GRAVITY * dt;
    const prevY = playerY;
    playerY += vy * dt;

    // 隧道顶部
    if (tunnelActive() && playerY > TUNNEL_CEIL - 0.25) {
      playerY = TUNNEL_CEIL - 0.25;
      if (vy > 0) vy = 0;
    }

    if (vy <= 0) {
      const info = topInfoAt(playerX);
      // 平面车顶用严格抓地容差，避免从地面起跳“吸”到车顶；
      // 斜坡仍用宽松容差，跑上去 / 跳上斜坡都更顺。
      const grab = info && info.flat ? ROOF.grab : ROOF_GRAB;
      if (info && roofIgnoreCd <= 0 && prevY >= info.h - grab && playerY <= info.h + 0.05) {
        // 落到车顶或斜坡上
        const crossed = jumpFromRoof && jumpFromRoof !== info.o;
        playerY = info.h;
        vy = 0;
        onGround = true;
        airMoves = 0;
        airStartX = playerX;
        jumpFromRoof = null;
        if (info.flat || info.h >= roofHeightOf(info.o) - 0.02) {
          roofTrain = info.o;
          rampTrain = null;
          if (crossed) {
            flash = Math.max(flash, 0.18);
            spawnFloat(playerX, playerY - 0.35, 0, '跨顶成功！', '#7ce0b0');
          } else {
            spawnFloat(playerX, playerY - 0.35, 0, '车顶！', '#7ce0b0');
          }
        } else {
          rampTrain = info.o;
          roofTrain = null;
        }
        if (slideQueued) {
          slideQueued = false;
          sliding = true;
          slideTimer = SLIDE_TIME;
          sfx('slide');
        }
      } else if (playerY <= 0) {
        const fellFromRoof = jumpFromRoof;
        playerY = 0;
        vy = 0;
        onGround = true;
        roofTrain = null;
        rampTrain = null;
        airMoves = 0;
        airStartX = playerX;
        jumpFromRoof = null;
        if (fellFromRoof) spawnFloat(playerX, 0.8, 0, '落回地面', '#7ce0b0');
        if (slideQueued) {
          slideQueued = false;
          sliding = true;
          slideTimer = SLIDE_TIME;
          sfx('slide');
        }
      }
    }
  } else if (roofTrain) {
    playerY = roofHeightOf(roofTrain);
    if (obstacles.indexOf(roofTrain) < 0) {
      roofTrain = null;
      onGround = false;
    }
  } else if (rampTrain) {
    // 沿斜坡往上跑
    const rh = trainTopAt(rampTrain, playerX);
    if (rh < 0 || obstacles.indexOf(rampTrain) < 0) {
      rampTrain = null;
      onGround = false;
      playerY = 0;
    } else {
      playerY = rh;
      if (rh >= roofHeightOf(rampTrain) - 0.02) {
        roofTrain = rampTrain;
        rampTrain = null;
        playerY = roofHeightOf(roofTrain);
        spawnFloat(playerX, playerY - 0.35, 0, '车顶！', '#7ce0b0');
      }
    }
  } else {
    playerY = 0;
  }

  // 弹跳鞋：上升阶段越过车顶高度时直接抓住车顶，随车行驶
  if (powerActive('sneakers') && !onGround && !jetActive() && !roofTrain && !rampTrain && vy > 0) {
    for (let i = 0; i < obstacles.length; i++) {
      const o = obstacles[i];
      if (o.type !== 'full' || o.broken || o.ghost || o.moving) continue;
      if (Math.abs(playerX - o.x) > 0.58) continue;
      const zn = o.z - o.depth / 2, zf = o.z + o.depth / 2;
      if (zf < -0.45 || zn > 0.45) continue;
      const h = roofHeightOf(o);
      if (playerY < h) continue;
      playerY = h;
      vy = 0;
      onGround = true;
      roofTrain = o;
      airMoves = 0;
      airStartX = playerX;
      jumpFromRoof = null;
      flash = Math.max(flash, 0.16);
      spawnFloat(playerX, playerY - 0.35, 0, '车顶！', '#7ce0b0');
      sfx('move');
      break;
    }
  }

  // 动作过渡动画：在落地 / 起跳状态确定后更新
  updateRunnerAnim(dt);

  // 跳跃不能登上普通车顶：身体进入车厢范围即判定撞车
  if (!onGround && !jet && !rampTrain && !roofTrain && roofIgnoreCd <= 0) {
    for (let i = 0; i < obstacles.length; i++) {
      const o = obstacles[i];
      if (o.type !== 'full' || o.broken || o.ghost) continue;
      if (o.ramp && o.z - o.depth / 2 > 0.4) continue; // 坡面本身允许跑上去
      if (Math.abs(playerX - o.x) > 0.58 || playerY >= roofHeightOf(o) - 0.05) continue;
      if (o.z - o.depth / 2 <= 0.4 && o.z + o.depth / 2 >= -0.4) {
        fatal('train', o);
        if (state.mode !== 'playing') return;
        break;
      }
    }
  }

  if (slideCd > 0) slideCd = Math.max(0, slideCd - dt);
  if (bumpCd > 0) bumpCd = Math.max(0, bumpCd - dt);
  if (bumpTilt > 0) bumpTilt = Math.max(0, bumpTilt - dt * 2.2);
  if (roofIgnoreCd > 0) roofIgnoreCd = Math.max(0, roofIgnoreCd - dt);

  // 滑铲
  if (sliding) {
    slideTimer -= dt;
    if (slideTimer <= 0) {
      sliding = false;
      slideCd = SLIDE_CD;
    }
  }

  // 掉血后自动回复一颗心
  if (lives < MAX_LIVES && regenTimer > 0) {
    regenTimer -= dt;
    if (regenTimer <= 0) {
      lives += 1;
      updateLives();
      sfx('regen');
      spawnFloat(playerX, 1.5, 0, '+1♥', '#35c46a');
      if (lives < MAX_LIVES) regenTimer = LIFE_REGEN_TIME;
    }
  }

  runPhase += dt * (onGround ? speed * 0.55 : 3.5);

  // 隧道推进与入口提示
  updateTunnels(dz);
  if (state.mode !== 'playing') return;

  // 喷气背包：隧道是高空障碍，必须升高从上方飞越
  if (jet) {
    for (let i = 0; i < tunnels.length; i++) {
      const t = tunnels[i];
      // 提前预警（每个隧道只提示一次）
      if (t.zEnter > 0 && t.zEnter < 42 && !t.jetWarned && playerY < JET.tunnelClear - 0.05) {
        t.jetWarned = true;
        showToast('前方隧道！按 ↑ 升高飞越', 2.8);
        shake = Math.max(shake, 0.12);
      }
      // 高度不够会在入口撞顶；入口拱门一直可见并带警示灯，不会是无提示的必死障碍
      if (t.zEnter <= 0.35 && t.zEnter > -0.4 && t.zExit > 0.35 && playerY < JET.tunnelClear - 0.05) {
        fatal('ceiling');
        if (state.mode !== 'playing') return;
        break;
      }
    }
  }

  // 隧道限高：车顶玩家在入口处仍不下车，直接撞顶
  if (roofTrain) {
    for (let i = 0; i < tunnels.length; i++) {
      const t = tunnels[i];
      if (!t.roofWarned && t.zEnter < 52 && t.zEnter > 4) {
        t.roofWarned = true;
        showToast('前方隧道限高！跳跃或换道离开车顶', 3.2);
      }
      if (t.zEnter <= 0.45 && t.zExit >= 0) {
        fatal('ceiling');
        if (state.mode !== 'playing') return;
        break;
      }
    }
  }

  // 生成新的一排
  spawnAcc += dz;
  if (spawnAcc >= nextGap) {
    spawnAcc = 0;
    spawnRow();
    const gapTime = Math.max(0.82, 1.6 - traveled / 900);
    nextGap = speed * gapTime * (0.92 + Math.random() * 0.3) * gapBoost;
  }

  // 隧道入口：距离或时间任一到达就生成；
  // 车顶跑酷挑战与长隧道相同概率（30%），占用同一次刷新机会
  tunnelCd -= dt;
  if ((traveled > nextTunnelDist || tunnelCd <= 0) && tunnels.length === 0 && !roofRunActive) {
    if (Math.random() < TUNNEL_LONG_CHANCE) startRoofRunChallenge();
    else spawnTunnel();
  }

  // 道具箱：场上最多 1 个，且刷新间隔拉长
  if (!roofRunActive && traveled > nextPowerDist) {
    let alive = 0;
    for (let i = 0; i < powerups.length; i++) if (!powerups[i].dead) alive++;
    if (alive < 1) {
      spawnPowerup();
      nextPowerDist = traveled + 320 + Math.random() * 100;
    } else {
      nextPowerDist = traveled + 20;
    }
  }

  // 立柱附近绝不允许两条边道同时封死
  guardTunnelTriple();

  // 障碍推进 + 碰撞
  for (let i = 0; i < obstacles.length; i++) {
    const o = obstacles[i];
    let step = dz;
    if (o.moving) {
      step += o.extra * dt;
      // 迎面车超车前先让行，避免和另外两条道的列车并排封死
      if (!moverClear(o)) step = dz;
    }
    o.lastStep = step;
    o.z -= step;

    // 隧道中段是立柱之间的避难走廊：中间车道不允许列车穿过
    if (o.lane === 1 && o !== roofTrain && !o.broken && !o.ghost) {
      const zn = o.z - o.depth / 2;
      if (zn > 2.5) {
        for (let ti = 0; ti < tunnels.length; ti++) {
          const t = tunnels[ti];
          if (o.z + o.depth / 2 > t.zEnter + 0.5 && zn < t.zExit - 0.5) {
            o.dead = true;
            break;
          }
        }
        if (o.dead) continue;
      }
    }

    // 迎面车接近时鸣笛一次
    if (o.moving && !o.tunnel && !o.horned && o.z - o.depth / 2 < 45) {
      o.horned = true;
      sfx('horn');
    }
    // 教学提示：障碍接近时才弹出
    if (o.tip && !o.tipShown && o.z - o.depth / 2 < 26) {
      o.tipShown = true;
      showToast(o.tip, 2.6);
    }

    if (o.broken) {
      o.brokenT -= dt;
      if (o.brokenT <= 0) o.dead = true;
      continue;
    }

    // 用车头（最近的一面）判定；斜坡车以坡底为最前端
    const frontZ = o.z - o.depth / 2 - (o.ramp ? o.rampLen : 0);
    if (!o.checked && frontZ <= 0.35) {
      o.checked = true;
      if (!o.ramp && checkHit(o)) {
        fatal('train', o);
        if (state.mode !== 'playing') return;
      }
    }

    if (checkSideBump(o)) {
      if (o.type === 'full') {
        fatal('train', o);
        if (state.mode !== 'playing') return;
      } else {
        bumpInto();
        if (state.mode !== 'playing') return;
      }
    }
  }

  if (checkTunnelHazard()) return;

  // 斜坡车厢：在车道里直跑即可自动上坡
  if (onGround && !roofTrain) {
    const rt = rampAt(playerX);
    if (rt) rampTrain = rt;
    else rampTrain = null;
  }

  // 车顶尽头：自动落到地面继续跑，不再判负
  if (roofTrain && onGround) {
    const zf = roofTrain.z + roofTrain.depth / 2;
    if (zf < 4.5 && hintCd <= 0) {
      hintCd = 2.4;
      // 前方是否还有一段可落脚的车顶（普通静止车厢顶也可以继续跳）
      let next = null;
      for (let i = 0; i < obstacles.length; i++) {
        const p = obstacles[i];
        if (p === roofTrain || p.type !== 'full' || p.broken || p.ghost || p.moving) continue;
        const pn = p.z - p.depth / 2;
        if (pn < zf - 0.2) continue;
        if (!next || pn < next.z - next.depth / 2) next = p;
      }
      if (next) {
        showToast('车顶到头：按 ↑ 跳到下一段车顶' +
          (Math.abs(next.x - roofTrain.x) > 0.2 ? '，再用 ← → 对准车道' : ''), 2.8);
      } else {
        showToast('车顶到头，准备落地');
      }
    }
    if (zf < 0.25) {
      roofTrain = null;
      onGround = false;
      vy = Math.min(vy, 0);
      roofIgnoreCd = Math.max(roofIgnoreCd, 0.5);
      airMoves = 0;
      airStartX = playerX;
      jumpFromRoof = null;
      spawnFloat(playerX, 1.2, 0, '落到地面', '#7ce0b0');
      sfx('move');
    }
  }

  enforceFairness();

  obstacles = obstacles.filter(function (o) {
    if (o.dead) return false;
    return o.z >= -((o.depth || 0.6) / 2 + 1.8);
  });

  // 车顶挑战：最后一段车顶离场后宣告完成，恢复正常刷车
  if (roofRunActive) {
    let alive = false;
    for (let i = 0; i < roofRunObstacles.length; i++) {
      if (obstacles.indexOf(roofRunObstacles[i]) >= 0) { alive = true; break; }
    }
    if (!alive) {
      roofRunActive = false;
      roofRunObstacles = [];
      nextTunnelDist = traveled + 1500 + Math.random() * 1500;
      tunnelCd = Math.max(tunnelCd, 30 + Math.random() * 10);
      showToast('车顶跑酷挑战完成！', 3);
    }
  }

  // 金币推进 + 磁铁 + 收集
  const magnet = powerActive('magnet');
  const dbl = powerActive('double');
  for (let i = 0; i < pickups.length; i++) {
    const c = pickups[i];
    if (c.dead) continue;
    // 挂在车顶上的金币跟着列车走，不会从车顶漂走
    const cstep = (c.owner && obstacles.indexOf(c.owner) >= 0) ? (c.owner.lastStep || dz) : dz;
    c.z -= cstep;
    c.spin += dt * 5.5;

    if (magnet && c.z < MAGNET_RANGE && c.z > -1.5 && Math.abs(c.x - playerX) < 2.5) {
      c.x += (playerX - c.x) * Math.min(1, dt * 6);
      c.z -= dt * 9;
    }

    const inBody = jet || (c.y > playerY - 0.35 && c.y < playerY + 2.05);
    const coinWin = jet ? 1.5 : 0.9;   // 飞行 4 倍速时放宽拾取窗口，避免跨帧漏金币
    if (c.z < coinWin && c.z > -coinWin && Math.abs(c.x - playerX) < 0.66 && inBody) {
      c.dead = true;
      coinCount++;
      coinStreak = coinStreakT > 0 ? coinStreak + 1 : 1;
      coinStreakT = 0.6;
      const gain = (dbl ? 20 : 10) * mult;
      coinScore += gain;
      sfx('coin', coinStreak);
      spawnFloat(c.x, c.y, c.z, '+' + gain, dbl ? '#ffd23f' : '#ff9d00');
    }
  }
  pickups = pickups.filter(function (c) { return !c.dead && c.z > -2; });

  // 道具箱推进 + 拾取
  for (let i = 0; i < powerups.length; i++) {
    const p = powerups[i];
    if (p.dead) continue;
    const pstep = (p.owner && obstacles.indexOf(p.owner) >= 0) ? (p.owner.lastStep || dz) : dz;
    p.z -= pstep;
    p.spin += dt * 2.1;
    const bodyLow = playerY + 0.15, bodyHigh = playerY + 1.95;
    const inBodyY = jet || (p.y > bodyLow - 0.4 && p.y < bodyHigh + 0.4);
    if (p.z < 1.1 && p.z > -1.1 && Math.abs(p.x - playerX) < 0.78 && inBodyY) {
      p.dead = true;
      applyPower(p.type);
    }
  }
  powerups = powerups.filter(function (p) { return !p.dead && p.z > -2; });

  score = traveled + multBonus + coinScore;
  updateHud();
}

function checkHit(o) {
  if (invuln > 0 || jetActive()) return false;
  if (o.broken || o.ghost) return false;
  if (Math.abs(playerX - o.x) > 0.58) return false;
  if (o.type === 'low') return playerY < 0.5;              // 跳得够高就躲过
  if (o.type === 'high') return !sliding && playerY < 1.55; // 必须滑铲（极高跳可越过）
  if (o.type === 'full') {
    if (o === roofTrain) return false;
    // 仅限“从另一段车顶起跳”且脚已高于目标车顶：视为从车头上方越过
    if (jumpFromRoof && playerY >= roofHeightOf(o) - 0.06) return false;
    // 弹跳鞋高跳：脚已高于车顶时从车头上方越过并落到车顶
    if (powerActive('sneakers') && playerY >= roofHeightOf(o) - 0.06) return false;
    return true;                                // 平地跳向车头仍然撞车
  }
  return false;
}

/** 换道时侧面蹭到障碍物的判定（参考工程：侧撞扣命、弹回原车道） */
function checkSideBump(o) {
  if (bumpCd > 0 || invuln > 0 || jetActive() || roofTrain) return false;
  if (o.broken || o.ghost) return false;
  const move = targetX - playerX;
  if (Math.abs(move) < 0.03) return false;        // 不在换道
  const d = o.depth || 0.6;
  if (o.z - d / 2 > 0.30 || o.z + d / 2 < -0.35) return false;
  const dx = o.x - playerX;
  if (Math.abs(dx) > 0.82) return false;
  if (dx * move < 0 && Math.abs(dx) > 0.06) return false;  // 正在离开它
  if (playerY >= 1.3) return false;
  if (o.type === 'low' && playerY >= 0.5) return false;
  if (o.type === 'high' && sliding) return false;
  return true;
}

function bumpInto() {
  lives -= 1;
  bumpCd = BUMP_CD;
  bumpTilt = 1;
  lane = prevLane;                 // 弹回换道前的车道
  targetX = laneX(lane);
  shake = Math.max(shake, 0.55);
  flash = Math.max(flash, 0.6);
  sfx('bump');
  updateLives();
  spawnFloat(playerX, 1.6, 0, '撞到了！', '#ff4d5d');
  if (lives <= 0) {
    gameOver();
    return;
  }
  if (lives < MAX_LIVES) regenTimer = LIFE_REGEN_TIME;
}

function spawnFloat(x, y, z, text, color) {
  const p = proj(x, y, z);
  particles.push({
    x: p.x,
    y: p.y,
    vy: -70,
    life: 0.7,
    max: 0.7,
    text: text,
    color: color,
    scale: Math.max(0.8, Math.min(1.6, p.s / 160))
  });
}

function updateEffects(dt) {
  if (shake > 0) shake = Math.max(0, shake - dt * 2.2);
  if (flash > 0) flash = Math.max(0, flash - dt * 1.6);
  updateWeather(dt);
  if (toastTimer > 0) {
    toastTimer -= dt;
    if (toastTimer <= 0) $('toast').classList.remove('show');
  }
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.y += p.vy * dt;
    p.vy *= 0.94;
    p.life -= dt;
    if (p.life <= 0) particles.splice(i, 1);
  }
}

/** 开始界面的待机滚动 */
function updateIdle(dt) {
  traveled += 7 * dt;
  curve = Math.sin(traveled * 0.004) * 1.2;
  runPhase += dt * 6;
  updateEnv(dt);
}

/* ---------------- 隧道绘制 ---------------- */
function drawTunnelPillar(z) {
  const w = TUNNEL_PILLAR_HW;
  const ch = TUNNEL_CEIL;
  const d = TUNNEL_PILLAR_D;

  // 可见侧面：相机在玩家一侧，只画朝向相机的那面
  const sx = playerX < 0 ? -w : w;
  const s1 = proj(sx, 0, z), s2 = proj(sx, 0, z + d);
  const s3 = proj(sx, ch, z + d), s4 = proj(sx, ch, z);
  poly([s1, s2, s3, s4], 'rgba(29,36,46,0.99)');

  // 正面
  const a = proj(-w, 0, z), b = proj(w, 0, z);
  const c = proj(w, ch, z), dd = proj(-w, ch, z);
  poly([a, b, c, dd], '#3d4755');

  // 警示斜纹
  for (let i = 0; i < 3; i++) {
    const y0 = 0.1 + i * 0.24;
    const p1 = proj(-w, y0, z), p2 = proj(w, y0, z);
    const p3 = proj(w, y0 + 0.13, z), p4 = proj(-w, y0 + 0.13, z);
    poly([p1, p2, p3, p4], i % 2 ? 'rgba(255,200,70,0.9)' : 'rgba(30,36,44,0.9)');
  }
  // 反光竖条
  const r1 = proj(-0.05, 0.75, z), r2 = proj(0.05, 0.75, z);
  const r3 = proj(0.05, ch - 0.35, z), r4 = proj(-0.05, ch - 0.35, z);
  poly([r1, r2, r3, r4], 'rgba(235,248,255,0.7)');
  // 顶部警示灯
  const lp = proj(0, ch - 0.5, z);
  ctx.globalCompositeOperation = 'lighter';
  radialGlow(lp.x, lp.y, 0.34 * lp.s, '255,190,80', 0.6);
  ctx.globalCompositeOperation = 'source-over';
}

function drawTunnelArch(z, hw, ch, label) {
  const post = 0.22;

  // 两侧门柱
  for (let s = -1; s <= 1; s += 2) {
    const x = s * (hw + post * 0.6);
    const a = proj(x - post, 0, z), b = proj(x + post, 0, z);
    const c = proj(x + post, ch + 0.42, z), d = proj(x - post, ch + 0.42, z);
    poly([a, b, c, d], '#333d4a');
    const e1 = proj(x - post, 0.15, z), e2 = proj(x + post, 0.15, z);
    const e3 = proj(x + post, 0.5, z), e4 = proj(x - post, 0.5, z);
    poly([e1, e2, e3, e4], 'rgba(255,196,70,0.75)');
  }

  // 顶梁
  const a = proj(-hw - post, ch, z), b = proj(hw + post, ch, z);
  const c = proj(hw + post, ch + 0.62, z), d = proj(-hw - post, ch + 0.62, z);
  poly([a, b, c, d], '#333d4a');

  // 霓虹描边
  const n1 = proj(-hw, 0.02, z), n2 = proj(hw, 0.02, z);
  const n3 = proj(hw, ch, z), n4 = proj(-hw, ch, z);
  ctx.strokeStyle = 'rgba(120,214,255,0.9)';
  ctx.lineWidth = Math.max(1.5, 0.05 * n1.s);
  ctx.beginPath();
  ctx.moveTo(n1.x, n1.y);
  ctx.lineTo(n2.x, n2.y);
  ctx.lineTo(n3.x, n3.y);
  ctx.lineTo(n4.x, n4.y);
  ctx.closePath();
  ctx.stroke();

  // 入口指示灯
  for (let i = -2; i <= 2; i++) {
    const p = proj(i * 0.52, ch + 0.31, z);
    ctx.globalCompositeOperation = 'lighter';
    radialGlow(p.x, p.y, 0.2 * p.s, '160,230,255', 0.6);
    ctx.globalCompositeOperation = 'source-over';
  }

  // 隧道牌
  const sp = proj(0, ch + 0.3, z);
  if (sp.s > 6) {
    const bw = 0.86 * sp.s, bh = 0.34 * sp.s;
    ctx.fillStyle = 'rgba(12,30,46,0.9)';
    roundRectPath(sp.x - bw / 2, sp.y - bh / 2, bw, bh, bh * 0.25);
    ctx.fill();
    ctx.strokeStyle = 'rgba(120,214,255,0.8)';
    ctx.lineWidth = Math.max(1, bh * 0.06);
    ctx.stroke();
    ctx.fillStyle = '#dff4ff';
    ctx.font = '800 ' + Math.max(9, Math.round(bh * 0.62)) + 'px "PingFang SC", "Microsoft YaHei", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label || '隧道', sp.x, sp.y + bh * 0.02);
  }
}

function drawTunnels() {
  for (let i = 0; i < tunnels.length; i++) {
    const t = tunnels[i];
    if (t.zExit < 0.2 || t.zEnter > 110) continue;
    const zA = Math.max(0.24, t.zEnter);
    const zB = t.zExit;
    if (zB <= zA + 0.2) continue;
    // 长隧道出口可能在两百米外；超过这个距离的灯只会挤在灭点附近，不必绘制
    const lightEnd = Math.min(zB, 86);
    const hw = TUNNEL_HALF_W;
    const ch = TUNNEL_CEIL;

    // 已经在洞内：遮住两侧洞体外部，避免看到街景
    if (t.zEnter <= 0.4) {
      const lx = proj(-hw, 0, zA).x;
      const rx = proj(hw, 0, zA).x;
      ctx.fillStyle = 'rgba(15,19,26,0.99)';
      if (lx > 0) ctx.fillRect(0, 0, lx, H);
      if (rx < W) ctx.fillRect(rx, 0, W - rx, H);
    }

    // 出口的亮光
    const ea = proj(-hw, 0, zB), eb = proj(hw, 0, zB);
    const ec = proj(hw, ch, zB), ed = proj(-hw, ch, zB);
    ctx.globalCompositeOperation = 'lighter';
    poly([ea, eb, ec, ed], 'rgba(180,220,255,0.16)');
    ctx.globalCompositeOperation = 'source-over';

    // 左右侧墙
    for (let s = -1; s <= 1; s += 2) {
      const x = s * hw;
      const a = proj(x, 0, zA), b = proj(x, ch, zA);
      const c = proj(x, ch, zB), d = proj(x, 0, zB);
      if (Math.min(a.x, d.x) > W + 300 || Math.max(a.x, d.x) < -300) continue;
      poly([a, b, c, d], s < 0 ? 'rgba(45,53,65,0.98)' : 'rgba(39,47,59,0.98)');

      for (let z = zA + 1.4; z < lightEnd; z += 3.6) {
        const p = proj(x - s * 0.03, 1.85, z);
        if (p.y < -30 || p.y > H + 30) continue;
        ctx.globalCompositeOperation = 'lighter';
        radialGlow(p.x, p.y, 0.3 * p.s, '255,212,140', 0.45);
        ctx.globalCompositeOperation = 'source-over';
      }

      const k1 = proj(x - s * 0.02, 0, zA), k2 = proj(x - s * 0.02, 0.5, zA);
      const k3 = proj(x - s * 0.02, 0.5, zB), k4 = proj(x - s * 0.02, 0, zB);
      poly([k1, k2, k3, k4], 'rgba(255,190,60,0.42)');
    }

    // 顶棚
    const c1 = proj(-hw, ch, zA), c2 = proj(hw, ch, zA);
    const c3 = proj(hw, ch, zB), c4 = proj(-hw, ch, zB);
    poly([c1, c2, c3, c4], 'rgba(26,32,41,0.99)');

    // 顶灯
    for (let z = zA + 2; z < lightEnd; z += 4.4) {
      const p = proj(0, ch - 0.09, z);
      if (p.y < -30 || p.y > H + 30) continue;
      ctx.globalCompositeOperation = 'lighter';
      radialGlow(p.x, p.y, 0.46 * p.s, '255,236,180', 0.5);
      ctx.globalCompositeOperation = 'source-over';
    }

    // 间隔立柱：中间车道可以进入，撞柱才致命
    if (t.pillarOffs) {
      for (let k = 0; k < t.pillarOffs.length; k++) {
        const pz = t.zEnter + t.pillarOffs[k];
        if (pz < -1.4 || pz > 108) continue;
        drawTunnelPillar(pz);
      }
    }

    // 入口拱门
    if (t.zEnter > 0.25) drawTunnelArch(t.zEnter, hw, ch, t.long ? '长隧道' : '短隧道');

    // 限高梁：车顶玩家在入口处会撞上它，对应下方的隧道限高判定
    const bz = t.zEnter + 0.9;
    if (bz > 0.3 && bz < zB) {
      const by = 3.98, bh = 0.22;
      const b1 = proj(-hw, by, bz), b2 = proj(hw, by, bz);
      const b3 = proj(hw, by + bh, bz), b4 = proj(-hw, by + bh, bz);
      poly([b1, b2, b3, b4], '#2b333f');
      for (let i = 0; i < 6; i += 2) {
        const x0 = -hw + (i / 6) * hw * 2;
        const x1 = -hw + ((i + 1) / 6) * hw * 2;
        poly([
          proj(x0, by, bz), proj(x1, by, bz),
          proj(x1, by + bh, bz), proj(x0, by + bh, bz)
        ], 'rgba(255,196,60,0.85)');
      }
      const lp = proj(0, by - 0.08, bz);
      ctx.globalCompositeOperation = 'lighter';
      radialGlow(lp.x, lp.y, 0.16 * lp.s, '255,90,60', 0.6);
      ctx.globalCompositeOperation = 'source-over';
    }
  }
}

/**
 * 飞行高度不足时的隧道警示。
 * 画在雾气和昼夜色调之后，保证夜间 / 雾天也能清楚看到“升高”标记。
 */
function drawJetTunnelWarning() {
  if (!jetActive() || playerY >= JET.tunnelClear - 0.05) return;
  for (let i = 0; i < tunnels.length; i++) {
    const t = tunnels[i];
    if (t.zEnter <= -1 || t.zEnter > 55) continue;
    const zW = Math.max(0.8, Math.min(t.zEnter, 40));
    const wp = proj(0, TUNNEL_CEIL + 1.05, zW);
    const pulse = 0.55 + 0.45 * Math.abs(Math.sin(env.t * 9));
    ctx.globalCompositeOperation = 'lighter';
    radialGlow(wp.x, wp.y, (0.55 + pulse * 0.3) * wp.s * 0.6, '255,70,50', (0.28 + pulse * 0.3).toFixed(3));
    ctx.globalCompositeOperation = 'source-over';
    const aw = 0.36 * wp.s, ah = 0.52 * wp.s;
    ctx.save();
    ctx.globalAlpha = 0.55 + pulse * 0.45;
    ctx.fillStyle = 'rgba(255,90,60,0.95)';
    ctx.beginPath();
    ctx.moveTo(wp.x, wp.y - ah * 0.55);
    ctx.lineTo(wp.x + aw, wp.y + ah * 0.1);
    ctx.lineTo(wp.x + aw * 0.38, wp.y + ah * 0.1);
    ctx.lineTo(wp.x + aw * 0.38, wp.y + ah * 0.55);
    ctx.lineTo(wp.x - aw * 0.38, wp.y + ah * 0.55);
    ctx.lineTo(wp.x - aw * 0.38, wp.y + ah * 0.1);
    ctx.lineTo(wp.x - aw, wp.y + ah * 0.1);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}

