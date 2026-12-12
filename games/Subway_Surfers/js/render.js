'use strict';

/* ============================================================
 *  9. 渲染主流程
 * ============================================================ */
function render(dt) {
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  ctx.clearRect(0, 0, W, H);

  // 撞击震屏
  if (shake > 0.001) {
    const m = shake * 16;
    ctx.translate((Math.random() - 0.5) * m, (Math.random() - 0.5) * m);
  }

  drawSky(dt);
  drawSkyline();
  drawGround();
  drawRoad();
  drawEnvBack();
  drawSideProps();
  drawEnvFront();
  drawTunnels();
  drawFog();
  applySceneTint();
  drawEnvLights();   // 夜间灯光画在雾/色调之后，避免被压暗
  if (state.mode !== 'ready') drawEntities();   // 开始界面只展示空轨道
  drawPlayer();
  drawJetTunnelWarning();   // 画在角色之上，居中飞行时也能看到隧道预警
  drawParticles();
  drawWeather();

  // 撞击红闪
  if (flash > 0.001) {
    const g = ctx.createRadialGradient(cx, H * 0.6, Math.min(W, H) * 0.1, cx, H * 0.6, Math.max(W, H) * 0.75);
    g.addColorStop(0, 'rgba(255,80,60,0)');
    g.addColorStop(1, 'rgba(255,60,40,' + (flash * 0.55).toFixed(3) + ')');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }
}

