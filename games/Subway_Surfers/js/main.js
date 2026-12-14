'use strict';

/* ============================================================
 *  11. 主循环
 * ============================================================ */
let lastTime = 0;

function frame(now) {
  requestAnimationFrame(frame);

  if (!lastTime) { lastTime = now; return; }
  let dt = (now - lastTime) / 1000;
  lastTime = now;

  // 防止切后台回来后一帧跳太远
  if (dt > 0.05) dt = 0.05;
  if (dt < 0) dt = 0;

  if (state.mode === 'playing') update(dt);
  else if (state.mode === 'ready') updateIdle(dt);

  updateEffects(dt);
  render(dt);
}

/* ============================================================
 *  12. 启动
 * ============================================================ */
$('bestVal').textContent = best;
$('bankVal').textContent = coinBank;
loadArt();
drawAvatar();
resize();
window.addEventListener('resize', resize);
window.addEventListener('orientationchange', function () {
  setTimeout(resize, 120);
});

resetGame();
requestAnimationFrame(frame);
