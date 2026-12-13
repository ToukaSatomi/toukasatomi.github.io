'use strict';

/* ============================================================
 *  2. 画布 / 透视投影
 * ============================================================ */
const canvas = $('game');
const ctx = canvas.getContext('2d');

let W = 1, H = 1, DPR = 1;
let focal = 400;      // 焦距（像素），决定透视强弱
let horizonY = 200;   // 地平线所在高度
let cx = 200;         // 画面中心 X

let skyGrad = null, groundGrad = null, fogGrad = null;

function resize() {
  const rect = canvas.getBoundingClientRect();
  W = Math.max(1, Math.round(rect.width || window.innerWidth));
  H = Math.max(1, Math.round(rect.height || window.innerHeight));
  DPR = Math.min(window.devicePixelRatio || 1, 2);

  canvas.width = Math.round(W * DPR);
  canvas.height = Math.round(H * DPR);
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);

  // 焦距同时受宽高约束：宽度决定路面在屏幕上占多宽，高度决定角色有多大
  // 摄像机拉远 + 焦距加大 => 近景不变、远景放大，障碍物更早看清
  // 竖屏时允许路面略微超出屏幕宽度，换取角色足够大
  focal = Math.min(W * 1.25, H * 0.78);
  horizonY = H * 0.40;
  cx = W / 2;

  buildEnvGradients();
}

function hexToRgb(h) {
  const s = h.replace('#', '');
  return [
    parseInt(s.slice(0, 2), 16),
    parseInt(s.slice(2, 4), 16),
    parseInt(s.slice(4, 6), 16)
  ];
}

function mixColor(a, b, t) {
  const A = hexToRgb(a), B = hexToRgb(b);
  const r = Math.round(A[0] + (B[0] - A[0]) * t);
  const g = Math.round(A[1] + (B[1] - A[1]) * t);
  const bl = Math.round(A[2] + (B[2] - A[2]) * t);
  return 'rgb(' + r + ',' + g + ',' + bl + ')';
}

function mixRgb(a, b, t) {
  const A = a.split(',').map(Number), B = b.split(',').map(Number);
  return Math.round(A[0] + (B[0] - A[0]) * t) + ',' +
    Math.round(A[1] + (B[1] - A[1]) * t) + ',' +
    Math.round(A[2] + (B[2] - A[2]) * t);
}

/** 根据当前昼夜相位生成色板（每秒最多重建几次渐变） */
function refreshEnvPalette() {
  const f = (env.phase % 1) * 4;
  const i = Math.floor(f) % 4;
  const j = (i + 1) % 4;
  const k = f - Math.floor(f);
  const A = ENV_STOPS[i], B = ENV_STOPS[j];
  const sky = [
    mixColor(A.sky[0], B.sky[0], k),
    mixColor(A.sky[1], B.sky[1], k),
    mixColor(A.sky[2], B.sky[2], k)
  ];
  const ground = [mixColor(A.ground[0], B.ground[0], k), mixColor(A.ground[1], B.ground[1], k)];
  const fog = mixRgb(A.fog, B.fog, k);
  const sun = mixRgb(A.sun, B.sun, k);
  const tint = mixColor(A.tint, B.tint, k);
  const night = A.night + (B.night - A.night) * k;
  const sunY = A.sunY + (B.sunY - A.sunY) * k;
  const sig = sky.join('|') + ground.join('|') + fog + sun + tint + Math.round(night * 100) + Math.round(sunY * 100);
  if (sig === envSig) return;
  envSig = sig;
  envPal = { sky: sky, ground: ground, fog: fog, sun: sun, tint: tint, night: night, sunY: sunY };
  nightAmt = night;
  buildEnvGradients();
}

function buildEnvGradients() {
  const pal = envPal;
  const sky = pal ? pal.sky : ['#8dd9ef', '#c2effa', '#effcff'];
  const ground = pal ? pal.ground : ['#ddf2e2', '#a2d4b8'];
  const fog = pal ? pal.fog : '236,251,255';
  if (!W || !H) return;

  skyGrad = ctx.createLinearGradient(0, 0, 0, horizonY + 4);
  skyGrad.addColorStop(0, sky[0]);
  skyGrad.addColorStop(0.55, sky[1]);
  skyGrad.addColorStop(1, sky[2]);

  groundGrad = ctx.createLinearGradient(0, horizonY, 0, H);
  groundGrad.addColorStop(0, ground[0]);
  groundGrad.addColorStop(1, ground[1]);

  fogGrad = ctx.createLinearGradient(0, horizonY - H * 0.02, 0, horizonY + H * 0.13);
  fogGrad.addColorStop(0, 'rgba(' + fog + ',0.96)');
  fogGrad.addColorStop(0.38, 'rgba(' + fog + ',0.36)');
  fogGrad.addColorStop(1, 'rgba(' + fog + ',0)');
}

/**
 * 世界坐标 -> 屏幕坐标
 * @param {number} x 横向（车道方向）
 * @param {number} y 高度（0 = 地面）
 * @param {number} z 距离玩家的纵深（越大越远）
 */
function proj(x, y, z) {
  const d = Math.max(0.2, z + camBack);
  const s = focal / d;
  // 远处道路的轻微弯道，纯视觉，不影响判定
  const zb = z > 0 ? (z < 45 ? z : 45) : 0;
  const bend = curve * zb * zb * 0.0035;
  return {
    x: cx + (x - camX + bend) * s,
    y: horizonY + (camY - y) * s,
    s: s
  };
}

/* ============================================================
 *  3. 游戏状态
 * ============================================================ */
const state = {
  mode: 'ready',   // ready | playing | paused | over
};

let traveled = 0;     // 累计前进距离
let speed = BASE_SPEED;
let score = 0;
let coinScore = 0;
let coinCount = 0;      // 本局金币数（HUD / 存钱罐）
let mult = 1;           // 分数倍率：每 800 米 +1，最高 ×6
let multBonus = 0;      // 倍率带来的额外分数
let coinStreak = 0;     // 0.6 秒内连吃金币的连击数
let coinStreakT = 0;
let bankedCoins = 0;    // 本局已经存入存钱罐的金币（复活后继续累计）
let curve = 0;        // 弯道强度

let lane = 1;         // 当前目标车道
let prevLane = 1;     // 换道前的车道（侧撞时弹回）
let playerX = 0;      // 平滑后的实际 X
let targetX = 0;
let camX = 0;         // 镜头横向跟随（阻尼）
let playerY = 0;      // 跳跃高度
let vy = 0;
let onGround = true;
let sliding = false;
let slideTimer = 0;
let slideCd = 0;
let runPhase = 0;

/* 动作过渡动画状态 */
let animPose = 'run';      // run | jump | slide | fly
let animPrevPose = 'run';
let animT = 1;             // 0~1 过渡进度
let animDur = 0.12;        // 当前过渡时长
let landSquash = 0;        // 落地压缩
let takeoffSquash = 0;     // 起跳蓄力

/* 车顶跑酷挑战 */
let roofRunActive = false;
let roofRunObstacles = [];

let lives = MAX_LIVES;
let regenTimer = 0;
let bumpCd = 0;
let bumpTilt = 0;

let obstacles = [];
let pickups = [];     // 金币
let particles = [];   // 加分飘字

let spawnAcc = 0;
let nextGap = 24;
let shake = 0;
let flash = 0;

let best = 0;
try { best = parseInt(localStorage.getItem(BEST_KEY) || '0', 10) || 0; } catch (e) { best = 0; }
let coinBank = 0;
try { coinBank = parseInt(localStorage.getItem(COIN_BANK_KEY) || '0', 10) || 0; } catch (e) { coinBank = 0; }
let tutorialDone = false;
try { tutorialDone = localStorage.getItem(TUTORIAL_KEY) === '1'; } catch (e) { tutorialDone = false; }
let tutorialActive = false;
let tutorialStep = 0;

let shownScore = -1;
let shownCoins = -1;
let shownMult = -1;

/* ---------- 扩展状态：列车 / 隧道 / 道具 / 环境 ---------- */
let camY = CAM_HEIGHT;      // 摄像机高度（踩车顶时平滑抬高）
let camBack = CAM_BACK;     // 摄像机后退距离（车顶俯视时拉远）
let tunnels = [];           // { zEnter, zExit, len, side, pillarOffs, warned }
let powerups = [];          // { kind:'power', type, x, z, y, spin, dead }
let activePower = null;     // { type, timeLeft, max }
let auxPower = null;        // 喷气背包飞行期间并行保留的磁铁 / 双倍 / 弹跳鞋
let jetPhase = 'none';      // none | lift | fly | landing | glide
let jetTargetY = 0;         // 飞行目标高度（受升降速度和上限限制）
let jetLandRate = 0;        // 本次降落的下降速度
let jetWarned = false;      // 本次飞行是否已发出“燃料不足”预警
let jetGroundBlocked = false; // 降落时当前车道正下方不安全
let jetCoinClock = 0;       // 飞行中高空金币的生成计时
let shield = false;         // 滑板护盾
let hasKey = false;         // 复活钥匙
let reviveUsed = false;     // 每局只能用一次钥匙
let invuln = 0;             // 护盾破碎后的短暂无敌
let roofTrain = null;       // 正在踩着的车顶
let rampTrain = null;       // 正在跑上去的斜坡车厢
let jumpFromRoof = null;    // 本次跳跃从哪段车顶起跳（用于跨顶提示）
let airMoves = 0;           // 本次跳跃已经换道的次数
let airStartX = 0;          // 本次跳跃起跳时的横向位置（限制空中横移距离）
let jumpBuf = 0;            // 跳跃缓冲
let coyote = 0;             // 离地宽限
let slideQueued = false;    // 空中按下滑铲，落地后自动滑
let roofIgnoreCd = 0;       // 主动跳下车顶后的短暂“不再落顶”

const env = { theme: 0, weather: 'clear', phase: 0, t: 0 };
let envSeed = 0;          // 每局随机：决定环境区块里建筑/路灯/广告牌的布局
let envPal = null;
let envSig = '';
let nightAmt = 0;
let weatherParts = [];

let nextTunnelDist = 0;
let tunnelCd = 0;           // 隧道的最长时间间隔（秒）
let nextPowerDist = 0;
let lastFreeLane = 1;
let gapBoost = 1;
let buffSig = '';
let toastTimer = 0;
let hintCd = 0;

