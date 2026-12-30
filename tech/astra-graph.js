(function () {
  "use strict";

  const reducedMotionQuery = window.matchMedia
    ? window.matchMedia("(prefers-reduced-motion: reduce)")
    : { matches: false };

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function hexToRgba(hex, alpha) {
    if (!hex || typeof hex !== "string") return "rgba(56, 189, 248, " + alpha + ")";
    const clean = hex.replace("#", "").trim();
    if (clean.length !== 6) return hex;
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return "rgba(" + r + ", " + g + ", " + b + ", " + alpha + ")";
  }

  function buildBgStars(seed, count) {
    const rng = mulberry32(seed);
    const stars = [];
    for (let i = 0; i < count; i++) {
      stars.push({
        u: rng(),
        v: rng(),
        r: rng() < 0.14 ? 1.45 : rng() < 0.45 ? 0.95 : 0.6,
        a: 0.14 + rng() * 0.34,
        tint: rng() < 0.2 ? "#bae6fd" : rng() < 0.35 ? "#ddd6fe" : "#e2e8f0"
      });
    }
    return stars;
  }

  function createGraph(canvas, dataset, options) {
    const opts = Object.assign(
      {
        mode: "global",
        centerId: null,
        hops: 1,
        showSemantic: true,
        showUnresolved: true,
        onSelectNode: null,
        onOpenNode: null,
        onHoverNode: null,
        onZoomChange: null
      },
      options || {}
    );

    const ctx = canvas.getContext("2d");
    const container = canvas.parentElement || canvas;
    const bgStars = buildBgStars(20261230, opts.mode === "local" ? 55 : 150);

    const groups = dataset.groups || {};
    const allNodesRaw = [
      ...(dataset.articles || []).map(function (a) {
        return Object.assign({}, a, { kind: a.kind || "note" });
      }),
      ...(dataset.unresolved || []).map(function (u) {
        return Object.assign({}, u, { kind: "unresolved" });
      })
    ];

    const state = {
      theme: document.documentElement.getAttribute("data-theme") || "astra-dark",
      width: 600,
      height: 400,
      dpr: 1,
      view: { x: 0, y: 0, scale: 1 },
      nodes: [],
      nodeById: new Map(),
      edges: [],
      adjacency: new Map(),
      activeTag: null,
      matchedIds: null,
      showSemantic: Boolean(opts.showSemantic),
      showUnresolved: Boolean(opts.showUnresolved),
      hops: opts.hops || 1,
      hoveredId: null,
      selectedId: opts.mode === "local" ? opts.centerId : null,
      alpha: 0,
      rafId: 0,
      pulseTime: 0,
      lastFrameTime: 0,
      drag: {
        mode: "none",
        node: null,
        pointerId: null,
        startX: 0,
        startY: 0,
        lastX: 0,
        lastY: 0,
        moved: false
      },
      touches: new Map(),
      lastPinchDist: 0,
      lastClickTime: 0,
      lastClickNodeId: null,
      destroyed: false
    };

    function isDark() {
      return state.theme !== "astra-light";
    }

    function getNodeColor(node) {
      if (node.kind === "unresolved") {
        return isDark() ? "#64748b" : "#64748b";
      }
      const g = groups[node.group];
      if (g && g.color) {
        if (!isDark()) {
          if (node.group === "algorithm") return "#0284c7";
          if (node.group === "math") return "#7c3aed";
          if (node.group === "solution") return "#059669";
          if (node.group === "architecture") return "#2563eb";
          if (node.group === "guide") return "#db2777";
        }
        return g.color;
      }
      return isDark() ? "#38bdf8" : "#0284c7";
    }

    function computeSubgraph() {
      const nodeMap = new Map(allNodesRaw.map(function (n) { return [n.id, n]; }));
      const rawEdges = (dataset.edges || []).filter(function (e) {
        return nodeMap.has(e.source) && nodeMap.has(e.target);
      });

      let allowedIds = null;
      if (opts.mode === "local" && opts.centerId && nodeMap.has(opts.centerId)) {
        allowedIds = new Set([opts.centerId]);
        let frontier = new Set([opts.centerId]);
        for (let step = 0; step < state.hops; step++) {
          const next = new Set();
          rawEdges.forEach(function (e) {
            if (!state.showSemantic && e.type === "semantic") return;
            const sNode = nodeMap.get(e.source);
            const tNode = nodeMap.get(e.target);
            if (!state.showUnresolved && (sNode.kind === "unresolved" || tNode.kind === "unresolved")) return;
            if (frontier.has(e.source) && !allowedIds.has(e.target)) {
              allowedIds.add(e.target);
              next.add(e.target);
            }
            if (frontier.has(e.target) && !allowedIds.has(e.source)) {
              allowedIds.add(e.source);
              next.add(e.source);
            }
          });
          frontier = next;
        }
      }

      const nodes = [];
      const nodeById = new Map();
      const adjacency = new Map();

      allNodesRaw.forEach(function (raw) {
        if (allowedIds && !allowedIds.has(raw.id)) return;
        const mag = typeof raw.magnitude === "number" ? raw.magnitude : 2;
        const baseRadius = opts.mode === "local"
          ? (raw.id === opts.centerId ? 11.5 : 6.2 + mag * 1.1)
          : (raw.kind === "unresolved" ? 6.5 : 5.5 + mag * 2.1);

        const node = {
          id: raw.id,
          data: raw,
          kind: raw.kind || "note",
          group: raw.group || "guide",
          magnitude: mag,
          degree: raw.degree || 0,
          radius: baseRadius,
          x: typeof raw.x === "number" ? raw.x : 0,
          y: typeof raw.y === "number" ? raw.y : 0,
          vx: 0,
          vy: 0
        };
        nodes.push(node);
        nodeById.set(node.id, node);
        adjacency.set(node.id, []);
      });

      const edges = [];
      rawEdges.forEach(function (raw) {
        const s = nodeById.get(raw.source);
        const t = nodeById.get(raw.target);
        if (!s || !t) return;
        const edge = {
          sourceId: raw.source,
          targetId: raw.target,
          source: s,
          target: t,
          type: raw.type || "explicit",
          label: raw.label || "",
          weight: typeof raw.weight === "number" ? raw.weight : 0.6
        };
        edges.push(edge);
        adjacency.get(edge.sourceId).push({ neighborId: edge.targetId, edge: edge, dir: "out" });
        adjacency.get(edge.targetId).push({ neighborId: edge.sourceId, edge: edge, dir: "in" });
      });

      // Local mode arranges 1-hop / 2-hop cleanly around center if nodes are too sparse or wide
      if (opts.mode === "local" && opts.centerId && nodeById.has(opts.centerId)) {
        const center = nodeById.get(opts.centerId);
        center.x = 0;
        center.y = 0;
        const hop1 = [];
        const seen = new Set([center.id]);
        edges.forEach(function (e) {
          if (!state.showSemantic && e.type === "semantic") return;
          if (!state.showUnresolved && (e.source.kind === "unresolved" || e.target.kind === "unresolved")) return;
          const other = e.sourceId === center.id ? e.target : e.targetId === center.id ? e.source : null;
          if (other && !seen.has(other.id)) {
            seen.add(other.id);
            hop1.push(other);
          }
        });
        const r1 = 88;
        hop1.forEach(function (n, idx) {
          const ang = (idx / Math.max(1, hop1.length)) * Math.PI * 2 - Math.PI / 2;
          n.x = Math.cos(ang) * r1;
          n.y = Math.sin(ang) * r1;
        });
        const hop2 = nodes.filter(function (n) { return !seen.has(n.id); });
        const r2 = 158;
        hop2.forEach(function (n, idx) {
          const ang = (idx / Math.max(1, hop2.length)) * Math.PI * 2 - Math.PI / 3;
          n.x = Math.cos(ang) * r2;
          n.y = Math.sin(ang) * r2;
        });
      }

      state.nodes = nodes;
      state.nodeById = nodeById;
      state.edges = edges;
      state.adjacency = adjacency;
    }

    function isNodeVisible(node) {
      if (!state.showUnresolved && node.kind === "unresolved") return false;
      return true;
    }

    function isEdgeVisible(edge) {
      if (!state.showSemantic && edge.type === "semantic") return false;
      if (!isNodeVisible(edge.source) || !isNodeVisible(edge.target)) return false;
      return true;
    }

    function resize() {
      if (state.destroyed) return;
      const rect = container.getBoundingClientRect();
      const w = Math.max(100, Math.floor(rect.width));
      const h = Math.max(100, Math.floor(rect.height));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const prevW = state.width;
      const prevH = state.height;

      state.width = w;
      state.height = h;
      state.dpr = dpr;
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      canvas.style.width = w + "px";
      canvas.style.height = h + "px";

      if (state.view.x === 0 && state.view.y === 0) {
        state.view.x = w / 2;
        state.view.y = h / 2;
      } else if (prevW > 0 && prevH > 0) {
        if (Math.abs(w - prevW) > 120 || Math.abs(h - prevH) > 120) {
          fitView(false);
          return;
        }
        state.view.x += (w - prevW) / 2;
        state.view.y += (h - prevH) / 2;
      }
      requestDraw();
    }

    function fitView(smooth) {
      const visible = state.nodes.filter(isNodeVisible);
      if (!visible.length) {
        state.view.x = state.width / 2;
        state.view.y = state.height / 2;
        state.view.scale = 1;
        if (opts.onZoomChange) opts.onZoomChange(state.view.scale);
        requestDraw();
        return;
      }
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      const padX = opts.mode === "local" ? 56 : 110;
      const padY = opts.mode === "local" ? 42 : 66;
      visible.forEach(function (n) {
        minX = Math.min(minX, n.x - n.radius - padX);
        maxX = Math.max(maxX, n.x + n.radius + padX);
        minY = Math.min(minY, n.y - n.radius - padY);
        maxY = Math.max(maxY, n.y + n.radius + padY);
      });
      const bw = Math.max(160, maxX - minX);
      const bh = Math.max(140, maxY - minY);
      const maxScale = opts.mode === "local" ? 1.1 : 1.18;
      const minScale = opts.mode === "local" ? 0.5 : 0.36;
      const ratioX = opts.mode === "local" ? 0.94 : 0.88;
      const ratioY = opts.mode === "local" ? 0.9 : 0.8;
      const targetScale = Math.max(minScale, Math.min(maxScale, Math.min((state.width * ratioX) / bw, (state.height * ratioY) / bh)));
      const cx = (minX + maxX) / 2;
      const cy = (minY + maxY) / 2;
      const targetX = state.width / 2 - cx * targetScale;
      const targetY = state.height / 2 - cy * targetScale - (opts.mode === "global" ? 6 : 0);

      if (!smooth || reducedMotionQuery.matches) {
        state.view.x = targetX;
        state.view.y = targetY;
        state.view.scale = targetScale;
        if (opts.onZoomChange) opts.onZoomChange(state.view.scale);
        requestDraw();
        return;
      }

      const startX = state.view.x;
      const startY = state.view.y;
      const startScale = state.view.scale;
      const t0 = performance.now();
      const dur = 260;

      function step(now) {
        if (state.destroyed) return;
        const p = Math.min(1, (now - t0) / dur);
        const e = 1 - Math.pow(1 - p, 3);
        state.view.x = startX + (targetX - startX) * e;
        state.view.y = startY + (targetY - startY) * e;
        state.view.scale = startScale + (targetScale - startScale) * e;
        if (opts.onZoomChange) opts.onZoomChange(state.view.scale);
        draw();
        if (p < 1) requestAnimationFrame(step);
      }
      requestAnimationFrame(step);
    }

    function focusNode(nodeId) {
      const node = state.nodeById.get(nodeId);
      if (!node) return;
      const targetScale = Math.max(0.85, Math.min(1.18, state.view.scale));
      const targetX = state.width / 2 - node.x * targetScale - (state.width > 960 && opts.mode === "global" ? 165 : 0);
      const targetY = state.height * 0.54 - node.y * targetScale;

      if (reducedMotionQuery.matches) {
        state.view.x = targetX;
        state.view.y = targetY;
        state.view.scale = targetScale;
        if (opts.onZoomChange) opts.onZoomChange(state.view.scale);
        requestDraw();
        return;
      }
      const startX = state.view.x;
      const startY = state.view.y;
      const startScale = state.view.scale;
      const t0 = performance.now();
      const dur = 260;
      function step(now) {
        if (state.destroyed) return;
        const p = Math.min(1, (now - t0) / dur);
        const e = 1 - Math.pow(1 - p, 3);
        state.view.x = startX + (targetX - startX) * e;
        state.view.y = startY + (targetY - startY) * e;
        state.view.scale = startScale + (targetScale - startScale) * e;
        if (opts.onZoomChange) opts.onZoomChange(state.view.scale);
        draw();
        if (p < 1) requestAnimationFrame(step);
      }
      requestAnimationFrame(step);
    }

    function zoomAt(sx, sy, factor) {
      const oldS = state.view.scale;
      const nextS = Math.max(0.32, Math.min(3.2, oldS * factor));
      const wx = (sx - state.view.x) / oldS;
      const wy = (sy - state.view.y) / oldS;
      state.view.scale = nextS;
      state.view.x = sx - wx * nextS;
      state.view.y = sy - wy * nextS;
      if (opts.onZoomChange) opts.onZoomChange(nextS);
      requestDraw();
    }

    function stepPhysics() {
      const nodes = state.nodes;
      const n = nodes.length;
      if (n <= 1) return;
      const alpha = state.alpha;
      const rep = opts.mode === "local" ? 5200 : 32000;

      for (let i = 0; i < n; i++) {
        const a = nodes[i];
        if (state.drag.mode === "node" && state.drag.node === a) continue;
        a.vx += -a.x * 0.008 * alpha;
        a.vy += -a.y * 0.008 * alpha;
        for (let j = i + 1; j < n; j++) {
          const b = nodes[j];
          let dx = b.x - a.x;
          let dy = b.y - a.y;
          let d2 = dx * dx + dy * dy;
          if (d2 < 4) { dx = 2; dy = 0; d2 = 4; }
          const d = Math.sqrt(d2);
          const f = (rep / d2) * alpha;
          const fx = (dx / d) * f;
          const fy = (dy / d) * f;
          if (!(state.drag.mode === "node" && state.drag.node === a)) { a.vx -= fx; a.vy -= fy; }
          if (!(state.drag.mode === "node" && state.drag.node === b)) { b.vx += fx; b.vy += fy; }
        }
      }

      state.edges.forEach(function (edge) {
        const a = edge.source;
        const b = edge.target;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.max(1, Math.sqrt(dx * dx + dy * dy));
        const targetLen = opts.mode === "local"
          ? 88
          : edge.type === "mutual" || edge.type === "embed" ? 185 : edge.type === "semantic" ? 275 : 225;
        const k = edge.type === "mutual" || edge.type === "embed" ? 0.055 : edge.type === "semantic" ? 0.015 : 0.036;
        const f = (dist - targetLen) * k * alpha;
        const fx = (dx / dist) * f;
        const fy = (dy / dist) * f;
        if (!(state.drag.mode === "node" && state.drag.node === a)) { a.vx += fx; a.vy += fy; }
        if (!(state.drag.mode === "node" && state.drag.node === b)) { b.vx -= fx; b.vy -= fy; }
      });

      const damping = 0.78;
      for (let i = 0; i < n; i++) {
        const node = nodes[i];
        if (state.drag.mode === "node" && state.drag.node === node) {
          node.vx = 0;
          node.vy = 0;
          continue;
        }
        node.vx *= damping;
        node.vy *= damping;
        const sp = Math.hypot(node.vx, node.vy);
        if (sp > 16) {
          node.vx = (node.vx / sp) * 16;
          node.vy = (node.vy / sp) * 16;
        }
        node.x += node.vx;
        node.y += node.vy;
      }
    }

    function drawBackdrop(dark) {
      if (dark) {
        ctx.fillStyle = "#060913";
        ctx.fillRect(0, 0, state.width, state.height);

        const g1 = ctx.createRadialGradient(state.width * 0.28, state.height * 0.24, 0, state.width * 0.28, state.height * 0.24, Math.max(state.width, state.height) * 0.55);
        g1.addColorStop(0, "rgba(56, 189, 248, 0.06)");
        g1.addColorStop(1, "rgba(6, 9, 19, 0)");
        ctx.fillStyle = g1;
        ctx.fillRect(0, 0, state.width, state.height);

        const g2 = ctx.createRadialGradient(state.width * 0.74, state.height * 0.72, 0, state.width * 0.74, state.height * 0.72, Math.max(state.width, state.height) * 0.48);
        g2.addColorStop(0, "rgba(167, 139, 250, 0.055)");
        g2.addColorStop(1, "rgba(6, 9, 19, 0)");
        ctx.fillStyle = g2;
        ctx.fillRect(0, 0, state.width, state.height);

        // Distant micro-stars
        for (let i = 0; i < bgStars.length; i++) {
          const st = bgStars[i];
          ctx.globalAlpha = st.a;
          ctx.fillStyle = st.tint;
          ctx.beginPath();
          ctx.arc(st.u * state.width, st.v * state.height, st.r, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      } else {
        ctx.fillStyle = "#f4f7fb";
        ctx.fillRect(0, 0, state.width, state.height);
        ctx.fillStyle = "rgba(15, 23, 42, 0.11)";
        const step = 28;
        for (let gx = (state.view.x % step + step) % step; gx < state.width; gx += step) {
          for (let gy = (state.view.y % step + step) % step; gy < state.height; gy += step) {
            ctx.fillRect(gx, gy, 1.25, 1.25);
          }
        }
      }
    }

    function draw() {
      if (state.destroyed) return;
      const dark = isDark();
      const textPrimary = dark ? "#e6edf7" : "#0f172a";
      const textSecondary = dark ? "#cbd5e1" : "#334155";
      const labelHalo = dark ? "rgba(6, 9, 19, 0.92)" : "rgba(244, 247, 251, 0.94)";
      const cyan = dark ? "#38bdf8" : "#0284c7";
      const violet = dark ? "#a78bfa" : "#7c3aed";
      const rose = dark ? "#f472b6" : "#db2777";
      const slate = dark ? "#475569" : "#64748b";

      ctx.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);
      drawBackdrop(dark);

      const scale = state.view.scale;
      const padWorld = 120 / scale;
      const minWX = -state.view.x / scale - padWorld;
      const maxWX = (state.width - state.view.x) / scale + padWorld;
      const minWY = -state.view.y / scale - padWorld;
      const maxWY = (state.height - state.view.y) / scale + padWorld;

      const activeId = state.hoveredId || (opts.mode === "global" ? state.selectedId : null);
      const focusNeighbors = new Set();
      if (activeId) {
        focusNeighbors.add(activeId);
        (state.adjacency.get(activeId) || []).forEach(function (rel) {
          if (isEdgeVisible(rel.edge)) focusNeighbors.add(rel.neighborId);
        });
      }

      ctx.save();
      ctx.translate(state.view.x, state.view.y);
      ctx.scale(scale, scale);

      // Subtle megastructure polar coordinate rings around origin
      ctx.save();
      ctx.strokeStyle = dark ? "rgba(148, 163, 184, 0.065)" : "rgba(15, 23, 42, 0.055)";
      ctx.lineWidth = 1 / scale;
      const ringSet = opts.mode === "local" ? [88, 158] : [160, 310, 460];
      ringSet.forEach(function (r) {
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.stroke();
      });
      ctx.restore();

      // Draw edges with frustum culling
      state.edges.forEach(function (edge) {
        if (!isEdgeVisible(edge)) return;
        const a = edge.source;
        const b = edge.target;
        if (
          Math.max(a.x, b.x) < minWX ||
          Math.min(a.x, b.x) > maxWX ||
          Math.max(a.y, b.y) < minWY ||
          Math.min(a.y, b.y) > maxWY
        ) {
          return;
        }

        const isIncident = activeId && (edge.sourceId === activeId || edge.targetId === activeId);
        const bothMatch = !state.matchedIds || (state.matchedIds.has(edge.sourceId) && state.matchedIds.has(edge.targetId));

        let alpha = bothMatch ? 1 : 0.12;
        if (activeId && !isIncident) alpha = 0.12;
        ctx.globalAlpha = alpha;

        ctx.save();
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);

        if (edge.type === "mutual") {
          const grad = ctx.createLinearGradient(a.x, a.y, b.x, b.y);
          grad.addColorStop(0, rose);
          grad.addColorStop(1, cyan);
          ctx.strokeStyle = grad;
          ctx.lineWidth = (isIncident ? 2.8 : 2.1) / Math.sqrt(scale);
          if (dark && (isIncident || !activeId)) {
            ctx.shadowColor = hexToRgba(rose, 0.55);
            ctx.shadowBlur = isIncident ? 10 : 5;
          }
          ctx.stroke();
        } else if (edge.type === "embed") {
          ctx.setLineDash([7 / scale, 4 / scale, 2 / scale, 4 / scale]);
          ctx.strokeStyle = violet;
          ctx.lineWidth = (isIncident ? 2.1 : 1.55) / Math.sqrt(scale);
          ctx.stroke();
        } else if (edge.type === "semantic") {
          ctx.setLineDash([3 / scale, 5 / scale]);
          ctx.strokeStyle = isIncident ? violet : hexToRgba(violet, dark ? 0.36 : 0.42);
          ctx.lineWidth = (isIncident ? 1.5 : 1.05) / Math.sqrt(scale);
          ctx.stroke();
        } else {
          ctx.strokeStyle = isIncident ? cyan : hexToRgba(cyan, dark ? 0.34 : 0.42);
          ctx.lineWidth = (isIncident ? 1.9 : 1.15) / Math.sqrt(scale);
          ctx.stroke();
        }
        ctx.restore();

        // Directional synapse pulse particle when hovering/focusing an incident edge
        if (isIncident && !reducedMotionQuery.matches && edge.type !== "semantic") {
          const t = (state.pulseTime * 0.72 + (edge.sourceId.length * 0.17)) % 1;
          const px = a.x + (b.x - a.x) * t;
          const py = a.y + (b.y - a.y) * t;
          ctx.save();
          ctx.globalAlpha = 0.95;
          ctx.fillStyle = edge.type === "mutual" ? rose : edge.type === "embed" ? violet : cyan;
          if (dark) {
            ctx.shadowColor = ctx.fillStyle;
            ctx.shadowBlur = 9;
          }
          ctx.beginPath();
          ctx.arc(px, py, (opts.mode === "local" ? 2.8 : 3.4) / Math.sqrt(scale), 0, Math.PI * 2);
          ctx.fill();

          if (edge.type === "mutual") {
            const t2 = 1 - t;
            const px2 = a.x + (b.x - a.x) * t2;
            const py2 = a.y + (b.y - a.y) * t2;
            ctx.fillStyle = cyan;
            ctx.beginPath();
            ctx.arc(px2, py2, (opts.mode === "local" ? 2.6 : 3.1) / Math.sqrt(scale), 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        }
      });

      // Draw edge labels only for focused/hovered edges in global mode
      if (activeId && opts.mode === "global") {
        const fs = Math.max(10, 11 / Math.sqrt(scale));
        ctx.font = "500 " + fs + "px Inter, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        state.edges.forEach(function (edge) {
          if (!isEdgeVisible(edge) || !edge.label) return;
          if (edge.sourceId !== activeId && edge.targetId !== activeId) return;
          const mx = (edge.source.x + edge.target.x) / 2;
          const my = (edge.source.y + edge.target.y) / 2;
          const tw = ctx.measureText(edge.label).width;
          const pw = tw + 12 / Math.sqrt(scale);
          const ph = fs + 6 / Math.sqrt(scale);
          ctx.fillStyle = dark ? "rgba(15, 23, 42, 0.9)" : "rgba(255, 255, 255, 0.94)";
          ctx.beginPath();
          ctx.roundRect(mx - pw / 2, my - ph / 2, pw, ph, ph / 2);
          ctx.fill();
          ctx.strokeStyle = edge.type === "mutual" ? hexToRgba(rose, 0.45) : edge.type === "embed" || edge.type === "semantic" ? hexToRgba(violet, 0.45) : hexToRgba(cyan, 0.45);
          ctx.lineWidth = 1 / scale;
          ctx.stroke();
          ctx.fillStyle = edge.type === "mutual" ? rose : edge.type === "embed" || edge.type === "semantic" ? violet : cyan;
          ctx.fillText(edge.label, mx, my + 0.5);
        });
      }

      function traceEightPointStar(cx, cy, outerLong, outerDiag, inner) {
        ctx.beginPath();
        for (let k = 0; k < 16; k++) {
          const angle = -Math.PI / 2 + (k * Math.PI) / 8;
          const r = k % 2 === 1 ? inner : (k % 4 === 0 ? outerLong : outerDiag);
          const px = cx + Math.cos(angle) * r;
          const py = cy + Math.sin(angle) * r;
          if (k === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
      }

      // Draw star nodes with frustum culling & LOD labels
      state.nodes.forEach(function (node) {
        if (!isNodeVisible(node)) return;
        if (node.x < minWX || node.x > maxWX || node.y < minWY || node.y > maxWY) return;

        const isSelected = node.id === state.selectedId || (opts.mode === "local" && node.id === opts.centerId);
        const isHovered = node.id === state.hoveredId;
        const isNeighbor = !activeId || focusNeighbors.has(node.id);
        const isMatch = !state.matchedIds || state.matchedIds.has(node.id);
        const color = getNodeColor(node);

        let alpha = 1;
        if (activeId && !isNeighbor) alpha = 0.12;
        if (!isMatch) alpha = Math.min(alpha, 0.12);
        ctx.globalAlpha = alpha;

        if (node.kind === "unresolved") {
          // Hollow dashed asymmetric 8-pointed dark-star node
          const boost = isHovered || isSelected ? 2 : 0;
          ctx.save();
          traceEightPointStar(
            node.x,
            node.y,
            node.radius * 1.48 + boost,
            node.radius * 0.80 + boost * 0.55,
            node.radius * 0.34
          );
          ctx.setLineDash([4 / scale, 3 / scale]);
          ctx.strokeStyle = isHovered || isSelected ? cyan : slate;
          ctx.lineWidth = 1.45 / Math.sqrt(scale);
          ctx.fillStyle = dark ? "rgba(6, 9, 19, 0.88)" : "rgba(244, 247, 251, 0.92)";
          ctx.fill();
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.beginPath();
          ctx.arc(node.x, node.y, 1.7, 0, Math.PI * 2);
          ctx.fillStyle = slate;
          ctx.fill();
          ctx.restore();
        } else {
          // Soft bounded radial bloom scaled by apparent magnitude
          const bloomRadius = node.radius * (isHovered || isSelected ? 3.2 : 2.55);
          if (dark) {
            const bloom = ctx.createRadialGradient(node.x, node.y, node.radius * 0.2, node.x, node.y, bloomRadius);
            bloom.addColorStop(0, hexToRgba(color, isHovered || isSelected ? 0.45 : 0.24));
            bloom.addColorStop(0.45, hexToRgba(color, isHovered || isSelected ? 0.16 : 0.08));
            bloom.addColorStop(1, "rgba(0, 0, 0, 0)");
            ctx.fillStyle = bloom;
            ctx.beginPath();
            ctx.arc(node.x, node.y, bloomRadius, 0, Math.PI * 2);
            ctx.fill();
          } else if (isHovered || isSelected) {
            ctx.beginPath();
            ctx.arc(node.x, node.y, node.radius * 1.55 + 4, 0, Math.PI * 2);
            ctx.fillStyle = hexToRgba(color, 0.14);
            ctx.fill();
          }

          // Selection / hover outer halo ring
          if (isSelected || isHovered) {
            ctx.save();
            traceEightPointStar(
              node.x,
              node.y,
              node.radius * 1.92,
              node.radius * 1.06,
              node.radius * 0.48
            );
            ctx.strokeStyle = isSelected ? textPrimary : color;
            ctx.lineWidth = 1.25 / Math.sqrt(scale);
            ctx.globalAlpha = alpha * 0.72;
            ctx.stroke();
            ctx.restore();
          }

          // Asymmetric 8-pointed star body (cardinal rays elongated)
          const outerLong = node.radius * 1.62;
          const outerDiag = node.radius * 0.86;
          const inner = node.radius * 0.34;
          const core = ctx.createRadialGradient(node.x, node.y, 0, node.x, node.y, outerLong);
          if (dark) {
            core.addColorStop(0, "#ffffff");
            core.addColorStop(0.26, "#f8fafc");
            core.addColorStop(0.55, color);
            core.addColorStop(1, hexToRgba(color, 0.9));
          } else {
            core.addColorStop(0, "#ffffff");
            core.addColorStop(0.22, color);
            core.addColorStop(1, color);
          }
          traceEightPointStar(node.x, node.y, outerLong, outerDiag, inner);
          ctx.fillStyle = core;
          ctx.fill();

          if (dark) {
            ctx.beginPath();
            ctx.arc(node.x, node.y, Math.max(1.2, node.radius * 0.24), 0, Math.PI * 2);
            ctx.fillStyle = "#ffffff";
            ctx.fill();
          }
        }

        // Label LOD: hide low-magnitude unfocused labels when zoomed out
        const showLabel =
          isHovered ||
          isSelected ||
          opts.mode === "local" ||
          scale >= 0.65 ||
          node.magnitude >= 3 ||
          (activeId && isNeighbor);

        if (showLabel) {
          const maxLen = opts.mode === "local" ? 10 : 16;
          const rawTitle = node.data.title || node.id;
          const label = rawTitle.length > maxLen ? rawTitle.slice(0, maxLen - 1) + "…" : rawTitle;
          const fs = opts.mode === "local" ? (isSelected ? 11 : 10) : (isSelected || isHovered ? 12.5 : 11.5);
          ctx.font = (isSelected || isHovered ? "600 " : "500 ") + fs + "px Inter, PingFang SC, Microsoft YaHei, sans-serif";
          ctx.textAlign = "center";
          ctx.textBaseline = "top";
          ctx.lineJoin = "round";
          ctx.lineWidth = 4 / Math.sqrt(scale);
          ctx.strokeStyle = labelHalo;
          const labelY = node.y + node.radius * (isSelected || isHovered ? 1.98 : 1.72) + 6;
          ctx.strokeText(label, node.x, labelY);
          ctx.fillStyle = node.kind === "unresolved"
            ? slate
            : (isSelected || isHovered ? textPrimary : textSecondary);
          ctx.fillText(label, node.x, labelY);
        }
      });

      ctx.restore();
      ctx.globalAlpha = 1;
    }

    function needsPulseLoop() {
      return !reducedMotionQuery.matches && !document.hidden && Boolean(state.hoveredId || (opts.mode === "global" && state.selectedId));
    }

    function frame(now) {
      state.rafId = 0;
      if (state.destroyed) return;
      const dt = state.lastFrameTime ? Math.min(0.05, (now - state.lastFrameTime) / 1000) : 0.016;
      state.lastFrameTime = now;

      let keepRunning = false;
      if (state.alpha >= 0.005) {
        stepPhysics();
        state.alpha *= 0.96;
        keepRunning = true;
      } else {
        state.alpha = 0;
      }

      if (needsPulseLoop()) {
        state.pulseTime += dt;
        keepRunning = true;
      }

      draw();
      if (keepRunning) {
        state.rafId = requestAnimationFrame(frame);
      } else {
        state.lastFrameTime = 0;
      }
    }

    function ensureLoop() {
      if (!state.rafId && !state.destroyed) {
        state.rafId = requestAnimationFrame(frame);
      }
    }

    function requestDraw() {
      ensureLoop();
    }

    function hitTest(sx, sy) {
      const wx = (sx - state.view.x) / state.view.scale;
      const wy = (sy - state.view.y) / state.view.scale;
      const pad = 9 / state.view.scale;
      for (let i = state.nodes.length - 1; i >= 0; i--) {
        const node = state.nodes[i];
        if (!isNodeVisible(node)) continue;
        const r = node.radius * 1.35 + pad;
        const dx = wx - node.x;
        const dy = wy - node.y;
        if (dx * dx + dy * dy <= r * r) return node;
      }
      return null;
    }

    function getPos(e) {
      const rect = canvas.getBoundingClientRect();
      return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    }

    function onPointerDown(e) {
      state.touches.set(e.pointerId, getPos(e));
      if (state.touches.size === 2) {
        const pts = Array.from(state.touches.values());
        state.lastPinchDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        state.drag.mode = "pinch";
        return;
      }
      if (e.button !== 0 && e.pointerType === "mouse") return;
      const pos = getPos(e);
      const hit = hitTest(pos.x, pos.y);
      state.drag.pointerId = e.pointerId;
      state.drag.startX = pos.x;
      state.drag.startY = pos.y;
      state.drag.lastX = pos.x;
      state.drag.lastY = pos.y;
      state.drag.moved = false;
      if (hit) {
        state.drag.mode = "node";
        state.drag.node = hit;
        canvas.classList.add("is-dragging-node");
      } else {
        state.drag.mode = "pan";
        state.drag.node = null;
        canvas.classList.add("is-panning");
      }
      try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
    }

    function onPointerMove(e) {
      const pos = getPos(e);
      if (state.touches.has(e.pointerId)) state.touches.set(e.pointerId, pos);

      if (state.drag.mode === "pinch" && state.touches.size === 2) {
        const pts = Array.from(state.touches.values());
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        if (state.lastPinchDist > 10 && dist > 10) {
          const midX = (pts[0].x + pts[1].x) / 2;
          const midY = (pts[0].y + pts[1].y) / 2;
          zoomAt(midX, midY, dist / state.lastPinchDist);
        }
        state.lastPinchDist = dist;
        return;
      }

      if (state.drag.mode !== "none" && state.drag.pointerId === e.pointerId) {
        const dx = pos.x - state.drag.lastX;
        const dy = pos.y - state.drag.lastY;
        state.drag.lastX = pos.x;
        state.drag.lastY = pos.y;
        if (!state.drag.moved && Math.hypot(pos.x - state.drag.startX, pos.y - state.drag.startY) > 5) {
          state.drag.moved = true;
        }
        if (state.drag.mode === "pan") {
          state.view.x += dx;
          state.view.y += dy;
          requestDraw();
        } else if (state.drag.mode === "node" && state.drag.node) {
          state.drag.node.x += dx / state.view.scale;
          state.drag.node.y += dy / state.view.scale;
          if (!reducedMotionQuery.matches) {
            state.alpha = Math.max(state.alpha, 0.24);
          }
          requestDraw();
        }
        return;
      }

      const hit = hitTest(pos.x, pos.y);
      const nextId = hit ? hit.id : null;
      if (nextId !== state.hoveredId) {
        state.hoveredId = nextId;
        canvas.classList.toggle("is-hover-node", Boolean(hit));
        if (opts.onHoverNode) opts.onHoverNode(hit ? hit.data : null);
        requestDraw();
      }
    }

    function onPointerUp(e) {
      state.touches.delete(e.pointerId);
      if (state.drag.mode === "pinch") {
        if (state.touches.size < 2) state.drag.mode = "none";
        return;
      }
      if (state.drag.pointerId !== e.pointerId) return;
      const mode = state.drag.mode;
      const node = state.drag.node;
      const moved = state.drag.moved;

      state.drag.mode = "none";
      state.drag.node = null;
      state.drag.pointerId = null;
      canvas.classList.remove("is-panning", "is-dragging-node");
      try { canvas.releasePointerCapture(e.pointerId); } catch (err) {}

      if (!moved) {
        if (mode === "node" && node) {
          const now = Date.now();
          if (opts.mode === "local" && node.kind !== "unresolved") {
            if (opts.onOpenNode) opts.onOpenNode(node.data);
            return;
          }
          if (state.lastClickNodeId === node.id && now - state.lastClickTime < 340) {
            if (node.kind !== "unresolved" && opts.onOpenNode) opts.onOpenNode(node.data);
            return;
          }
          state.lastClickNodeId = node.id;
          state.lastClickTime = now;
          state.selectedId = node.id;
          if (opts.onSelectNode) opts.onSelectNode(node.data);
          requestDraw();
        } else if (mode === "pan" && opts.mode === "global") {
          state.selectedId = null;
          if (opts.onSelectNode) opts.onSelectNode(null);
          requestDraw();
        }
      }
    }

    function onPointerLeave() {
      if (state.drag.mode === "none" && state.hoveredId !== null) {
        state.hoveredId = null;
        canvas.classList.remove("is-hover-node");
        if (opts.onHoverNode) opts.onHoverNode(null);
        requestDraw();
      }
    }

    function onWheel(e) {
      e.preventDefault();
      const pos = getPos(e);
      const factor = e.deltaY < 0 ? 1.12 : 0.89;
      zoomAt(pos.x, pos.y, factor);
    }

    const ro = typeof ResizeObserver === "function" ? new ResizeObserver(resize) : null;
    if (ro) ro.observe(container);
    else window.addEventListener("resize", resize);

    canvas.addEventListener("pointerdown", onPointerDown);
    canvas.addEventListener("pointermove", onPointerMove);
    canvas.addEventListener("pointerup", onPointerUp);
    canvas.addEventListener("pointercancel", onPointerUp);
    canvas.addEventListener("pointerleave", onPointerLeave);
    canvas.addEventListener("wheel", onWheel, { passive: false });

    computeSubgraph();
    resize();
    fitView(false);

    return {
      zoomIn: function () { zoomAt(state.width / 2, state.height / 2, 1.2); },
      zoomOut: function () { zoomAt(state.width / 2, state.height / 2, 0.83); },
      fitView: fitView,
      focusNode: focusNode,
      setSelected: function (id) {
        state.selectedId = id || null;
        requestDraw();
      },
      setHovered: function (id) {
        if (state.hoveredId !== id) {
          state.hoveredId = id || null;
          requestDraw();
        }
      },
      setMatchedIds: function (ids) {
        state.matchedIds = ids || null;
        requestDraw();
      },
      setFilters: function (next) {
        if (typeof next.showSemantic === "boolean") state.showSemantic = next.showSemantic;
        if (typeof next.showUnresolved === "boolean") state.showUnresolved = next.showUnresolved;
        if (opts.mode === "local") computeSubgraph();
        fitView(false);
        requestDraw();
      },
      setHops: function (h) {
        state.hops = h === 2 ? 2 : 1;
        computeSubgraph();
        fitView(false);
        requestDraw();
      },
      setTheme: function (theme) {
        state.theme = theme;
        requestDraw();
      },
      restartLayout: function () {
        if (reducedMotionQuery.matches) return;
        state.alpha = 0.85;
        requestDraw();
      },
      getStats: function () {
        const visibleNodes = state.nodes.filter(isNodeVisible).length;
        const visibleEdges = state.edges.filter(isEdgeVisible).length;
        return { nodes: visibleNodes, edges: visibleEdges, scale: state.view.scale };
      },
      destroy: function () {
        state.destroyed = true;
        if (state.rafId) cancelAnimationFrame(state.rafId);
        if (ro) ro.disconnect();
        else window.removeEventListener("resize", resize);
        canvas.removeEventListener("pointerdown", onPointerDown);
        canvas.removeEventListener("pointermove", onPointerMove);
        canvas.removeEventListener("pointerup", onPointerUp);
        canvas.removeEventListener("pointercancel", onPointerUp);
        canvas.removeEventListener("pointerleave", onPointerLeave);
        canvas.removeEventListener("wheel", onWheel);
      }
    };
  }

  window.AstraGraph = { create: createGraph };
})();
