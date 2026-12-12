'use strict';

/* ============================================================
 *  4. 音效（Web Audio 合成，无外部文件）
 * ============================================================ */
let actx = null;
let soundOn = true;

function initAudio() {
  try {
    if (!actx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) actx = new AC();
    }
    if (actx && actx.state === 'suspended') actx.resume();
  } catch (e) {
    actx = null;
  }
}

function tone(f1, f2, dur, type, vol) {
  if (!soundOn || !actx) return;
  try {
    const t0 = actx.currentTime;
    const o = actx.createOscillator();
    const g = actx.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(f1, t0);
    if (f2 && f2 !== f1) o.frequency.exponentialRampToValueAtTime(Math.max(30, f2), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g);
    g.connect(actx.destination);
    o.start(t0);
    o.stop(t0 + dur + 0.03);
  } catch (e) { /* 忽略音频异常 */ }
}

/** 播放内嵌采样音效（可同时触发多个副本，金币连吃不会互相打断） */
function playSample(a, vol) {
  if (!soundOn || !a) return;
  try {
    const inst = a.cloneNode(true);
    inst.volume = vol;
    const p = inst.play();
    if (p && p.catch) p.catch(function () {});
  } catch (e) { /* 忽略音频异常 */ }
}

function startMusic() {
  if (!soundOn) return;
  try {
    const p = music.play();
    if (p && p.catch) p.catch(function () {});
  } catch (e) { /* 忽略音频异常 */ }
}

function stopMusic() {
  try { music.pause(); } catch (e) { /* 忽略音频异常 */ }
}

function sfx(name, arg) {
  if (name === 'jump') { playSample(sfxJump, 0.5); tone(420, 760, 0.12, 'sine', 0.02); }
  else if (name === 'slide') tone(320, 150, 0.16, 'triangle', 0.06);
  else if (name === 'move') tone(520, 620, 0.06, 'square', 0.025);
  else if (name === 'coin') {
    playSample(sfxCoin, 0.55);
    // 连击越高，音高越高（参考工程 coin(streak)）
    const st = Math.min(arg || 0, 12);
    const f = 880 * Math.pow(2, (st % 6) / 12);
    tone(f, f * 1.5, 0.1, 'sine', 0.03);
  }
  else if (name === 'crash') { playSample(sfxCrash, 0.7); tone(240, 60, 0.4, 'sawtooth', 0.05); }
  else if (name === 'bump') tone(180, 70, 0.22, 'square', 0.08);
  else if (name === 'regen') tone(660, 990, 0.16, 'sine', 0.04);
  else if (name === 'power') { tone(520, 1040, 0.18, 'triangle', 0.05); tone(780, 1560, 0.22, 'sine', 0.03); }
  else if (name === 'shield') { tone(300, 120, 0.3, 'sawtooth', 0.06); tone(900, 300, 0.2, 'square', 0.02); }
  else if (name === 'tunnel') tone(240, 120, 0.45, 'sine', 0.05);
  else if (name === 'revive') { tone(440, 880, 0.22, 'sine', 0.05); tone(660, 1320, 0.3, 'triangle', 0.04); }
  else if (name === 'level') { tone(660, 880, 0.12, 'triangle', 0.05); tone(990, 1320, 0.18, 'sine', 0.035); }
  else if (name === 'horn') { tone(311, 311, 0.42, 'sawtooth', 0.045); tone(466, 466, 0.42, 'square', 0.022); }
}

