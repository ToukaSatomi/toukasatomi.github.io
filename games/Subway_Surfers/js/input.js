'use strict';

/* ============================================================
 *  10. 输入：键盘 / 指针 / 屏幕按钮
 * ============================================================ */
const pointer = {
  active: false,
  id: null,
  startX: 0,
  startY: 0,
  fired: false
};

function onPointerDown(e) {
  // 只在游戏进行时接收滑动，避免结算界面误触
  if (state.mode !== 'playing') return;
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  if (pointer.active) return;

  initAudio();
  pointer.active = true;
  pointer.id = e.pointerId;
  pointer.startX = e.clientX;
  pointer.startY = e.clientY;
  pointer.fired = false;

  try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* 某些浏览器不支持 */ }
  if (e.cancelable) e.preventDefault();
}

function onPointerMove(e) {
  if (!pointer.active || e.pointerId !== pointer.id || pointer.fired) return;

  const dx = e.clientX - pointer.startX;
  const dy = e.clientY - pointer.startY;
  // 滑动阈值：避免轻触误触发
  const th = Math.max(18, Math.min(W, H) * 0.045);

  if (Math.abs(dx) < th && Math.abs(dy) < th) return;

  pointer.fired = true;   // 一次手势只触发一个动作

  if (Math.abs(dx) > Math.abs(dy)) {
    moveLane(dx > 0 ? 1 : -1);
  } else {
    if (dy > 0) doSlide();
    else doJump();
  }
  if (e.cancelable) e.preventDefault();
}

function onPointerUp(e) {
  if (e.pointerId !== pointer.id) return;
  pointer.active = false;
  pointer.id = null;
  pointer.fired = false;
}

canvas.addEventListener('pointerdown', onPointerDown, { passive: false });
canvas.addEventListener('pointermove', onPointerMove, { passive: false });
canvas.addEventListener('pointerup', onPointerUp);
canvas.addEventListener('pointercancel', onPointerUp);
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

// 屏幕上的四个方向按钮
const btns = document.querySelectorAll('.tbtn');
for (let i = 0; i < btns.length; i++) {
  (function (btn) {
    btn.addEventListener('pointerdown', function (e) {
      e.preventDefault();
      e.stopPropagation();
      initAudio();
      const act = btn.getAttribute('data-act');
      if (act === 'left') moveLane(-1);
      else if (act === 'right') moveLane(1);
      else if (act === 'jump') doJump();
      else if (act === 'slide') doSlide();
    }, { passive: false });
    btn.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  })(btns[i]);
}

// 键盘
window.addEventListener('keydown', function (e) {
  const raw = e.key;
  const k = raw.length === 1 ? raw.toLowerCase() : raw;

  if (k === ' ' || k === 'ArrowUp' || k === 'ArrowDown' || k === 'ArrowLeft' || k === 'ArrowRight') {
    e.preventDefault();
  }

  if (state.mode === 'ready') {
    if (k === ' ' || k === 'Enter') startGame();
    return;
  }
  if (state.mode === 'over') {
    if (k === 'Enter' || k === ' ') startGame();
    return;
  }
  if (state.mode === 'paused') {
    if (k === 'Escape' || k === 'p' || k === 'Enter') resumeGame();
    return;
  }

  if (e.repeat) return;

  switch (k) {
    case 'ArrowLeft': case 'a': moveLane(-1); break;
    case 'ArrowRight': case 'd': moveLane(1); break;
    case 'ArrowUp': case 'w': case ' ': doJump(); break;
    case 'ArrowDown': case 's': doSlide(); break;
    case 'Escape': case 'p': pauseGame(); break;
  }
});

/* ---------- 按钮 / 弹层事件 ---------- */
$('startBtn').addEventListener('click', startGame);
$('restartBtn').addEventListener('click', startGame);
$('resumeBtn').addEventListener('click', resumeGame);
$('reviveBtn').addEventListener('click', reviveGame);

$('pauseBtn').addEventListener('click', function () {
  if (state.mode === 'playing') pauseGame();
  else if (state.mode === 'paused') resumeGame();
});

$('soundBtn').addEventListener('click', function () {
  soundOn = !soundOn;
  $('soundBtn').classList.toggle('muted', !soundOn);
  if (soundOn) {
    initAudio();
    sfx('coin');
    if (state.mode === 'playing' || state.mode === 'over') startMusic();
  } else {
    stopMusic();
  }
});

// 失焦 / 切后台自动暂停，避免“盲跑”撞死
window.addEventListener('blur', function () {
  if (state.mode === 'playing') pauseGame();
});
document.addEventListener('visibilitychange', function () {
  if (document.hidden && state.mode === 'playing') pauseGame();
});

(function setupGestureGuard() {
  const appRoot = document.getElementById('app');
  const isEditableElement = function (target) {
    if (!target || typeof target.closest !== 'function') return false;
    if (target.closest('#app')) return false;
    const tag = target.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || Boolean(target.isContentEditable);
  };

  const blockRightGesture = function (e) {
    if (e.button === 3 || e.button === 4) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    if (e.button === 1 && !isEditableElement(e.target)) {
      e.preventDefault();
    }
    if (e.button === 2 && e.target && typeof e.target.closest === 'function' && e.target.closest('#app')) {
      e.preventDefault();
    }
  };

  window.addEventListener('contextmenu', function (e) {
    if (!isEditableElement(e.target)) {
      e.preventDefault();
    }
  }, { capture: true, passive: false });

  window.addEventListener('mousedown', blockRightGesture, { capture: true, passive: false });
  window.addEventListener('mouseup', blockRightGesture, { capture: true, passive: false });
  window.addEventListener('pointerdown', blockRightGesture, { capture: true, passive: false });
  window.addEventListener('pointerup', blockRightGesture, { capture: true, passive: false });

  window.addEventListener('auxclick', function (e) {
    if (e.button === 1 || e.button === 2 || e.button === 3 || e.button === 4) {
      e.preventDefault();
    }
  }, { capture: true, passive: false });

  const blockRightDragMove = function (e) {
    if ((e.buttons & 2) !== 0 && e.target && typeof e.target.closest === 'function' && e.target.closest('#app')) {
      e.preventDefault();
    }
  };
  window.addEventListener('mousemove', blockRightDragMove, { capture: true, passive: false });
  window.addEventListener('pointermove', blockRightDragMove, { capture: true, passive: false });

  window.addEventListener('dragstart', function (e) {
    if (!isEditableElement(e.target)) {
      e.preventDefault();
    }
  }, { capture: true, passive: false });

  if (appRoot) {
    appRoot.addEventListener('selectstart', function (e) {
      e.preventDefault();
    }, { capture: true, passive: false });
  }

  const blockSafariGesture = function (e) {
    e.preventDefault();
  };
  document.addEventListener('gesturestart', blockSafariGesture, { capture: true, passive: false });
  document.addEventListener('gesturechange', blockSafariGesture, { capture: true, passive: false });
  document.addEventListener('gestureend', blockSafariGesture, { capture: true, passive: false });

  window.addEventListener('wheel', function (e) {
    if (e.ctrlKey || (e.target && typeof e.target.closest === 'function' && e.target.closest('#app'))) {
      e.preventDefault();
    }
  }, { capture: true, passive: false });
})();

