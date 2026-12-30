(function () {
  "use strict";

  const THEME_KEY = "tm_tech_theme";
  const STACKED_KEY = "tm_tech_stacked";
  const KATEX_MACROS = {
    "\\Complex": "\\mathbb{C}",
    "\\Rarr": "\\Rightarrow",
    "\\infin": "\\infty",
    "\\reals": "\\mathbb{R}",
    "\\N": "\\mathbb{N}",
    "\\Z": "\\mathbb{Z}",
    "\\R": "\\mathbb{R}",
    "\\Q": "\\mathbb{Q}",
    "\\C": "\\mathbb{C}"
  };

  const EDGE_TYPE_LABELS = {
    mutual: "双向共振",
    explicit: "显式引用",
    embed: "模板嵌入",
    semantic: "隐式语义"
  };

  const root = document.documentElement;
  const pageType = document.body.getAttribute("data-page") || "graph";
  const currentSlug = document.body.getAttribute("data-slug") || "";
  const graphJsonUrl = pageType === "graph" ? "./graph.json" : "../graph.json";
  const techBasePath = pageType === "graph" ? "./" : "../";

  const graphs = [];
  let dataset = null;
  let nodeById = new Map();
  let articleById = new Map();
  let adjacency = new Map();

  let currentTheme = loadTheme();
  let stackedMode = loadStackedPref();
  let activeTagFilter = null;
  let cmdkOpen = false;
  let cmdkIndex = 0;
  let cmdkItems = [];
  let lastTriggerEl = null;
  let globalModalGraph = null;
  let localGraph = null;
  let mainGraph = null;

  // Theme management
  function loadTheme() {
    try {
      const saved = localStorage.getItem(THEME_KEY);
      if (saved === "astra-light" || saved === "light") return "astra-light";
      if (saved === "astra-dark" || saved === "dark") return "astra-dark";
    } catch (e) {}
    return "astra-dark";
  }

  function applyTheme(theme) {
    currentTheme = theme === "astra-light" ? "astra-light" : "astra-dark";
    root.setAttribute("data-theme", currentTheme);
    const meta = document.getElementById("themeMeta");
    if (meta) meta.setAttribute("content", currentTheme === "astra-light" ? "#f4f7fb" : "#060913");
    try { localStorage.setItem(THEME_KEY, currentTheme); } catch (e) {}
    document.querySelectorAll("[data-theme-toggle]").forEach(function (btn) {
      const label = btn.querySelector(".theme-label");
      if (label) label.textContent = currentTheme === "astra-light" ? "深空模式" : "浅色模式";
      btn.setAttribute("aria-label", currentTheme === "astra-light" ? "切换为深空暗色模式" : "切换为浅色模式");
    });
    graphs.forEach(function (g) { g.setTheme(currentTheme); });
  }

  function loadStackedPref() {
    try {
      const saved = localStorage.getItem(STACKED_KEY);
      if (saved === "0") return false;
      if (saved === "1") return true;
    } catch (e) {}
    return true;
  }

  function getGroupColor(groupKey) {
    if (!dataset || !dataset.groups || !dataset.groups[groupKey]) return "#38bdf8";
    const dark = currentTheme !== "astra-light";
    if (!dark) {
      if (groupKey === "algorithm") return "#0284c7";
      if (groupKey === "math") return "#7c3aed";
      if (groupKey === "solution") return "#059669";
      if (groupKey === "architecture") return "#2563eb";
      if (groupKey === "guide") return "#db2777";
    }
    return dataset.groups[groupKey].color || "#38bdf8";
  }

  function getGroupLabel(groupKey) {
    if (!dataset || !dataset.groups || !dataset.groups[groupKey]) return groupKey || "未分组";
    return dataset.groups[groupKey].label || groupKey;
  }

  function resolveNoteUrl(id) {
    const a = articleById.get(id);
    if (!a) return "";
    return pageType === "graph" ? a.url : "../" + a.id + "/index.html";
  }

  // CJK-aware tokenization & fuzzy score
  function tokenizeQuery(str) {
    const clean = str.trim().toLowerCase();
    if (!clean) return [];
    const tokens = new Set();
    clean.split(/\s+/).forEach(function (part) {
      if (!part) return;
      tokens.add(part);
      if (typeof Intl !== "undefined" && typeof Intl.Segmenter === "function") {
        const seg = new Intl.Segmenter("zh", { granularity: "word" });
        for (const s of seg.segment(part)) {
          if (s.isWordLike && s.segment.trim()) tokens.add(s.segment.trim());
        }
      } else if (/[\u4e00-\u9fff]/.test(part) && part.length >= 2) {
        for (let i = 0; i < part.length - 1; i++) tokens.add(part.slice(i, i + 2));
      }
    });
    return Array.from(tokens);
  }

  function scoreSearch(blob, title, query) {
    const q = query.trim().toLowerCase();
    if (!q) return 1;
    const t = title.toLowerCase();
    const b = blob.toLowerCase();
    if (t === q) return 100;
    let score = 0;
    if (t.indexOf(q) !== -1) score += 40;
    if (b.indexOf(q) !== -1) score += 18;
    const toks = tokenizeQuery(q);
    let hits = 0;
    toks.forEach(function (tk) {
      if (t.indexOf(tk) !== -1) { score += 12; hits++; }
      else if (b.indexOf(tk) !== -1) { score += 5; hits++; }
    });
    return hits > 0 || score > 0 ? score : 0;
  }

  // KaTeX + Highlight.js + copy button + internal note link enhancement
  function stripMathDelimiters(raw) {
    const s = raw.trim();
    if (s.startsWith("\\(") && s.endsWith("\\)")) return s.slice(2, -2).trim();
    if (s.startsWith("\\[") && s.endsWith("\\]")) return s.slice(2, -2).trim();
    if (s.startsWith("$$") && s.endsWith("$$") && s.length >= 4) return s.slice(2, -2).trim();
    if (s.startsWith("$") && s.endsWith("$") && s.length >= 2) return s.slice(1, -1).trim();
    return s;
  }

  function enhanceArticleContent(container, articleSlug) {
    if (!container) return;

    // Rewrite relative image paths when injected inside a stacked pane from another slug
    if (articleSlug && articleSlug !== currentSlug) {
      container.querySelectorAll("img[src]").forEach(function (img) {
        const src = img.getAttribute("src") || "";
        if (src.startsWith("./")) {
          img.setAttribute("src", "../" + articleSlug + "/" + src.slice(2));
        }
      });
    }

    // Tag internal links inside article prose with data-astra-note
    container.querySelectorAll("a[href]").forEach(function (a) {
      const href = a.getAttribute("href") || "";
      const match = href.match(/^\.\.\/([a-z0-9-]+)(?:\/index\.html)?\/?(?:#.*)?$/i);
      if (match) {
        a.setAttribute("data-astra-note", match[1]);
      }
    });

    // KaTeX rendering
    if (window.katex && typeof window.katex.render === "function") {
      container.querySelectorAll(".math.inline, .math.display").forEach(function (el) {
        if (el.querySelector(".katex")) return;
        const tex = stripMathDelimiters(el.textContent || "");
        if (!tex) return;
        window.katex.render(tex, el, {
          displayMode: el.classList.contains("display"),
          throwOnError: false,
          strict: "ignore",
          macros: KATEX_MACROS
        });
      });
    }
    if (typeof window.renderMathInElement === "function") {
      window.renderMathInElement(container, {
        delimiters: [
          { left: "$$", right: "$$", display: true },
          { left: "\\[", right: "\\]", display: true },
          { left: "$", right: "$", display: false },
          { left: "\\(", right: "\\)", display: false }
        ],
        ignoredTags: ["script", "noscript", "style", "textarea", "pre", "code"],
        throwOnError: false,
        strict: "ignore",
        macros: KATEX_MACROS
      });
    }

    // Highlight.js + copy button wrapper
    container.querySelectorAll("pre").forEach(function (pre) {
      if (pre.parentElement && pre.parentElement.classList.contains("code-block")) return;
      const code = pre.querySelector("code");
      if (code && window.hljs && typeof window.hljs.highlightElement === "function") {
        try { window.hljs.highlightElement(code); } catch (e) {}
      }
      let lang = "code";
      if (code && code.className) {
        const m = code.className.match(/language-([a-z0-9_+-]+)/i);
        if (m) lang = m[1].toLowerCase();
      }
      const wrapper = document.createElement("div");
      wrapper.className = "code-block";
      const header = document.createElement("div");
      header.className = "code-header";
      const label = document.createElement("span");
      label.textContent = lang;
      const copyBtn = document.createElement("button");
      copyBtn.type = "button";
      copyBtn.className = "copy-code-btn";
      copyBtn.textContent = "复制代码";
      copyBtn.addEventListener("click", function () {
        const text = code ? code.textContent : pre.textContent;
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(function () {
            copyBtn.textContent = "已复制";
            setTimeout(function () { copyBtn.textContent = "复制代码"; }, 1400);
          }).catch(function () {});
        }
      });
      header.appendChild(label);
      header.appendChild(copyBtn);
      pre.parentNode.insertBefore(wrapper, pre);
      wrapper.appendChild(header);
      wrapper.appendChild(pre);
    });
  }

  // Hover Popover (200ms intent delay)
  let popoverEl = null;
  let popoverShowTimer = 0;
  let popoverHideTimer = 0;

  function ensurePopover() {
    if (popoverEl) return popoverEl;
    popoverEl = document.createElement("div");
    popoverEl.className = "astra-popover";
    popoverEl.id = "astraPopover";
    popoverEl.setAttribute("role", "tooltip");
    popoverEl.setAttribute("aria-hidden", "true");
    popoverEl.addEventListener("mouseenter", function () {
      clearTimeout(popoverHideTimer);
    });
    popoverEl.addEventListener("mouseleave", function () {
      scheduleHidePopover();
    });
    document.body.appendChild(popoverEl);
    return popoverEl;
  }

  function showPopoverFor(anchorEl, noteId) {
    const node = nodeById.get(noteId);
    if (!node) return;
    const pop = ensurePopover();
    pop.textContent = "";

    const meta = document.createElement("div");
    meta.className = "preview-meta";
    const dot = document.createElement("span");
    dot.className = "preview-group-dot";
    if (node.kind === "unresolved") {
      dot.style.border = "1.5px dashed #64748b";
    } else {
      dot.style.backgroundColor = getGroupColor(node.group);
    }
    meta.appendChild(dot);

    const gSpan = document.createElement("span");
    gSpan.textContent = node.kind === "unresolved" ? "待补全暗星" : getGroupLabel(node.group);
    meta.appendChild(gSpan);
    if (node.date) {
      const sep = document.createElement("span");
      sep.textContent = "·";
      const d = document.createElement("span");
      d.textContent = node.date;
      meta.appendChild(sep);
      meta.appendChild(d);
    }
    const deg = document.createElement("span");
    deg.textContent = "· " + (node.degree || 0) + " 连接";
    meta.appendChild(deg);

    const title = document.createElement("div");
    title.className = "popover-title";
    title.textContent = node.title;

    const excerpt = document.createElement("p");
    excerpt.className = "popover-excerpt";
    excerpt.textContent = node.excerpt || node.summary || "点击打开完整笔记。";

    const tags = document.createElement("div");
    tags.className = "preview-tags";
    (node.tags || []).slice(0, 4).forEach(function (t) {
      const chip = document.createElement("span");
      chip.className = "tag-chip";
      chip.textContent = t;
      tags.appendChild(chip);
    });

    pop.appendChild(meta);
    pop.appendChild(title);
    pop.appendChild(excerpt);
    if (tags.children.length) pop.appendChild(tags);

    pop.setAttribute("aria-hidden", "false");
    pop.classList.add("is-open");

    const rect = anchorEl.getBoundingClientRect();
    const popW = Math.min(320, window.innerWidth - 24);
    const popH = Math.max(120, pop.offsetHeight || 160);
    let left = rect.left;
    if (left + popW > window.innerWidth - 12) left = window.innerWidth - popW - 12;
    if (left < 12) left = 12;
    let top = rect.bottom + 8;
    if (top + popH > window.innerHeight - 12 && rect.top > popH + 16) {
      top = Math.max(12, rect.top - popH - 8);
    }
    pop.style.left = left + "px";
    pop.style.top = top + "px";
  }

  let activePopoverAnchor = null;
  let globalPopoverDelegated = false;

  function ensureDelegatedPopover() {
    if (globalPopoverDelegated) return;
    globalPopoverDelegated = true;

    document.addEventListener("pointerover", function (e) {
      const anchor = e.target && e.target.closest ? e.target.closest("[data-astra-note]") : null;
      if (!anchor) return;
      if (activePopoverAnchor === anchor && popoverEl && popoverEl.classList.contains("is-open")) return;
      const noteId = anchor.getAttribute("data-astra-note");
      if (!noteId) return;
      activePopoverAnchor = anchor;
      clearTimeout(popoverHideTimer);
      clearTimeout(popoverShowTimer);
      popoverShowTimer = setTimeout(function () {
        showPopoverFor(anchor, noteId);
      }, 200);
    });

    document.addEventListener("pointerout", function (e) {
      const anchor = e.target && e.target.closest ? e.target.closest("[data-astra-note]") : null;
      if (!anchor) return;
      const related = e.relatedTarget;
      if (related && (anchor.contains(related) || (popoverEl && popoverEl.contains(related)))) return;
      activePopoverAnchor = null;
      scheduleHidePopover();
    });

    document.addEventListener("focusin", function (e) {
      const anchor = e.target && e.target.closest ? e.target.closest("[data-astra-note]") : null;
      if (!anchor) return;
      const noteId = anchor.getAttribute("data-astra-note");
      if (!noteId) return;
      activePopoverAnchor = anchor;
      clearTimeout(popoverHideTimer);
      clearTimeout(popoverShowTimer);
      popoverShowTimer = setTimeout(function () {
        showPopoverFor(anchor, noteId);
      }, 200);
    });

    document.addEventListener("focusout", function (e) {
      const anchor = e.target && e.target.closest ? e.target.closest("[data-astra-note]") : null;
      if (!anchor) return;
      activePopoverAnchor = null;
      scheduleHidePopover();
    });
  }

  function hidePopover() {
    clearTimeout(popoverShowTimer);
    clearTimeout(popoverHideTimer);
    activePopoverAnchor = null;
    if (popoverEl) {
      popoverEl.classList.remove("is-open");
      popoverEl.setAttribute("aria-hidden", "true");
    }
  }

  function scheduleHidePopover() {
    clearTimeout(popoverShowTimer);
    clearTimeout(popoverHideTimer);
    popoverHideTimer = setTimeout(hidePopover, 120);
  }

  function bindPopoverAndLinks(scope) {
    ensureDelegatedPopover();
    (scope || document).querySelectorAll("[data-astra-note]").forEach(function (el) {
      if (el.dataset.astraBound === "1") return;
      el.dataset.astraBound = "1";
      const noteId = el.getAttribute("data-astra-note");
      if (!noteId) return;

      el.addEventListener("mouseenter", function () {
        clearTimeout(popoverHideTimer);
        clearTimeout(popoverShowTimer);
        popoverShowTimer = setTimeout(function () {
          showPopoverFor(el, noteId);
        }, 200);
      });

      if (el.tagName === "A" && pageType === "article") {
        el.addEventListener("click", function (e) {
          if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
          if (stackedMode && window.innerWidth >= 1024 && articleById.has(noteId)) {
            e.preventDefault();
            hidePopover();
            openStackedPane(noteId);
          }
        });
      }
    });
  }

  // Stacked Panes (Desktop Andy Matuschak style)
  async function openStackedPane(noteId) {
    const track = document.getElementById("stackedTrack");
    const stage = document.getElementById("readingStage");
    if (!track || !stage) return;

    const existing = track.querySelector('.note-pane[data-pane-slug="' + noteId + '"]');
    if (existing) {
      existing.scrollIntoView({ behavior: "smooth", inline: "end", block: "nearest" });
      return;
    }

    const articleMeta = articleById.get(noteId);
    if (!articleMeta) return;
    const url = "../" + noteId + "/index.html";

    const pane = document.createElement("section");
    pane.className = "note-pane";
    pane.setAttribute("data-pane-slug", noteId);

    const spine = document.createElement("div");
    spine.className = "pane-spine";
    const spineTitle = document.createElement("button");
    spineTitle.type = "button";
    spineTitle.className = "pane-spine-title";
    spineTitle.textContent = articleMeta.title;
    spineTitle.addEventListener("click", function () {
      pane.scrollIntoView({ behavior: "smooth", inline: "start", block: "nearest" });
    });
    const spineIdx = document.createElement("span");
    spineIdx.className = "pane-spine-index";
    spineIdx.textContent = String(track.children.length + 1).padStart(2, "0");
    spine.appendChild(spineTitle);
    spine.appendChild(spineIdx);

    const scroll = document.createElement("div");
    scroll.className = "pane-scroll";
    const toolbar = document.createElement("div");
    toolbar.className = "pane-toolbar";
    const openStandalone = document.createElement("a");
    openStandalone.className = "pane-action-btn";
    openStandalone.setAttribute("href", url);
    openStandalone.textContent = "独立打开";
    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "pane-action-btn";
    closeBtn.textContent = "关闭分栏";
    closeBtn.addEventListener("click", function () {
      pane.remove();
      syncStackedClass();
    });
    toolbar.appendChild(openStandalone);
    toolbar.appendChild(closeBtn);
    scroll.appendChild(toolbar);

    const placeholder = document.createElement("article");
    placeholder.className = "astra-article";
    placeholder.innerHTML = "<p>正在加载「" + articleMeta.title + "」…</p>";
    scroll.appendChild(placeholder);

    pane.appendChild(spine);
    pane.appendChild(scroll);
    track.appendChild(pane);
    syncStackedClass();
    pane.scrollIntoView({ behavior: "smooth", inline: "end", block: "nearest" });

    try {
      const resp = await fetch(url);
      if (!resp.ok) throw new Error("HTTP " + resp.status);
      const htmlText = await resp.text();
      const doc = new DOMParser().parseFromString(htmlText, "text/html");
      const fetchedArticle = doc.querySelector("article.astra-article");
      if (!fetchedArticle) throw new Error("未找到文章正文容器");
      const imported = document.importNode(fetchedArticle, true);
      placeholder.replaceWith(imported);
      enhanceArticleContent(imported.querySelector(".post-content"), noteId);
      bindPopoverAndLinks(imported);
    } catch (err) {
      placeholder.innerHTML = "<p>加载分栏失败：" + (err && err.message ? err.message : String(err)) + "</p>";
    }
  }

  function syncStackedClass() {
    const track = document.getElementById("stackedTrack");
    const stage = document.getElementById("readingStage");
    if (!track || !stage) return;
    stage.classList.toggle("is-stacked", stackedMode);
    track.classList.toggle("has-multiple", track.children.length > 1);
    document.querySelectorAll("[data-stacked-toggle]").forEach(function (btn) {
      btn.setAttribute("aria-pressed", stackedMode ? "true" : "false");
      const label = btn.querySelector(".stacked-label");
      if (label) label.textContent = stackedMode ? "堆叠分栏" : "单页模式";
    });
  }

  // Command Palette (Cmd/Ctrl + K)
  let cmdkBackdrop = null;
  let cmdkInput = null;
  let cmdkResults = null;

  function ensureCommandPalette() {
    if (cmdkBackdrop) return;
    cmdkBackdrop = document.createElement("div");
    cmdkBackdrop.className = "astra-modal-backdrop";
    cmdkBackdrop.id = "cmdkModal";
    cmdkBackdrop.hidden = true;
    cmdkBackdrop.setAttribute("role", "dialog");
    cmdkBackdrop.setAttribute("aria-modal", "true");
    cmdkBackdrop.setAttribute("aria-label", "命令与搜索面板");

    const dialog = document.createElement("div");
    dialog.className = "cmdk-dialog";

    const inputWrap = document.createElement("div");
    inputWrap.className = "cmdk-input-wrap";
    inputWrap.innerHTML =
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">' +
      '<circle cx="11" cy="11" r="7"></circle><line x1="20" y1="20" x2="16.2" y2="16.2"></line></svg>';

    cmdkInput = document.createElement("input");
    cmdkInput.type = "search";
    cmdkInput.className = "cmdk-input";
    cmdkInput.placeholder = "搜索文章标题、小节、标签或执行快捷指令…";
    cmdkInput.setAttribute("aria-label", "搜索文章与指令");
    inputWrap.appendChild(cmdkInput);

    const escHint = document.createElement("span");
    escHint.className = "kbd-badge";
    escHint.textContent = "ESC";
    inputWrap.appendChild(escHint);

    cmdkResults = document.createElement("div");
    cmdkResults.className = "cmdk-results";
    cmdkResults.setAttribute("role", "listbox");

    const footer = document.createElement("div");
    footer.className = "cmdk-footer";
    footer.innerHTML = "<span>↑↓ 选择 · Enter 跳转</span><span>G 全局星图 · Esc 关闭</span>";

    dialog.appendChild(inputWrap);
    dialog.appendChild(cmdkResults);
    dialog.appendChild(footer);
    cmdkBackdrop.appendChild(dialog);
    document.body.appendChild(cmdkBackdrop);

    cmdkBackdrop.addEventListener("click", function (e) {
      if (e.target === cmdkBackdrop) closeCommandPalette();
    });
    cmdkInput.addEventListener("input", renderCmdkResults);
    cmdkInput.addEventListener("keydown", function (e) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        cmdkIndex = (cmdkIndex + 1) % Math.max(1, cmdkItems.length);
        highlightCmdkItem();
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        cmdkIndex = (cmdkIndex - 1 + Math.max(1, cmdkItems.length)) % Math.max(1, cmdkItems.length);
        highlightCmdkItem();
      } else if (e.key === "Enter" && cmdkItems[cmdkIndex]) {
        e.preventDefault();
        const item = cmdkItems[cmdkIndex];
        closeCommandPalette();
        item.action();
      }
    });
  }

  function highlightCmdkItem() {
    cmdkResults.querySelectorAll(".cmdk-item").forEach(function (el, idx) {
      el.classList.toggle("is-active", idx === cmdkIndex);
      if (idx === cmdkIndex) el.scrollIntoView({ block: "nearest" });
    });
  }

  function renderCmdkResults() {
    const query = (cmdkInput.value || "").trim();
    cmdkItems = [];

    if (dataset && Array.isArray(dataset.articles)) {
      const scored = dataset.articles.map(function (a) {
        const blob = [a.title, a.summary, (a.tags || []).join(" "), (a.headings || []).join(" "), getGroupLabel(a.group)].join(" ");
        return { article: a, score: scoreSearch(blob, a.title, query) };
      }).filter(function (r) { return r.score > 0; });

      scored.sort(function (a, b) { return b.score - a.score; });
      scored.slice(0, 10).forEach(function (entry) {
        const a = entry.article;
        cmdkItems.push({
          title: a.title,
          sub: getGroupLabel(a.group) + (a.date ? " · " + a.date : "") + (a.tags && a.tags.length ? " · " + a.tags.slice(0, 3).join(", ") : ""),
          badge: "笔记",
          action: function () {
            if (pageType === "article" && stackedMode && window.innerWidth >= 1024 && a.id !== currentSlug) {
              openStackedPane(a.id);
            } else {
              window.location.href = resolveNoteUrl(a.id);
            }
          }
        });
      });
    }

    const actions = [
      {
        title: currentTheme === "astra-light" ? "切换为深空暗色模式 (Astra Dark)" : "切换为浅色模式 (Astra Light)",
        sub: "主题切换 · 同步所有星图与文章页面",
        badge: "指令",
        action: function () { applyTheme(currentTheme === "astra-light" ? "astra-dark" : "astra-light"); }
      },
      {
        title: pageType === "graph" ? "回到全局星图中心视图" : "打开全屏全局星图 (G)",
        sub: "查看 12 篇正式笔记与暗星概念节点",
        badge: "星图",
        action: function () {
          if (pageType === "graph" && mainGraph) mainGraph.fitView(true);
          else openGlobalGraphModal();
        }
      }
    ];
    if (pageType === "article") {
      actions.push({
        title: stackedMode ? "切换为单页阅读模式" : "切换为桌面堆叠分栏模式",
        sub: "Andy Matuschak 风格横向分栏",
        badge: "布局",
        action: function () {
          stackedMode = !stackedMode;
          try { localStorage.setItem(STACKED_KEY, stackedMode ? "1" : "0"); } catch (e) {}
          syncStackedClass();
        }
      });
    } else {
      actions.push({
        title: "切换可访问邻接表视图",
        sub: "为键盘与读屏用户提供结构化连边清单",
        badge: "无障碍",
        action: function () { toggleAdjacencyView(); }
      });
    }

    actions.forEach(function (act) {
      if (!query || scoreSearch(act.title + " " + act.sub, act.title, query) > 0) {
        cmdkItems.push(act);
      }
    });

    cmdkResults.textContent = "";
    cmdkIndex = 0;
    if (!cmdkItems.length) {
      const empty = document.createElement("div");
      empty.className = "sidebar-state";
      empty.textContent = "没有找到匹配「" + query + "」的笔记或指令。";
      cmdkResults.appendChild(empty);
      return;
    }

    cmdkItems.forEach(function (item, idx) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "cmdk-item" + (idx === 0 ? " is-active" : "");
      btn.setAttribute("role", "option");

      const main = document.createElement("div");
      main.className = "cmdk-item-main";
      const t = document.createElement("span");
      t.className = "cmdk-item-title";
      t.textContent = item.title;
      const s = document.createElement("span");
      s.className = "cmdk-item-sub";
      s.textContent = item.sub;
      main.appendChild(t);
      main.appendChild(s);

      const badge = document.createElement("span");
      badge.className = "tag-chip" + (item.badge === "星图" ? " is-cyan" : item.badge === "指令" ? " is-violet" : "");
      badge.textContent = item.badge;

      btn.appendChild(main);
      btn.appendChild(badge);
      btn.addEventListener("click", function () {
        closeCommandPalette();
        item.action();
      });
      cmdkResults.appendChild(btn);
    });
  }

  function openCommandPalette(prefill) {
    ensureCommandPalette();
    hidePopover();
    lastTriggerEl = document.activeElement;
    cmdkOpen = true;
    cmdkBackdrop.hidden = false;
    requestAnimationFrame(function () {
      cmdkBackdrop.classList.add("is-open");
      cmdkInput.value = prefill || "";
      renderCmdkResults();
      cmdkInput.focus();
    });
  }

  function closeCommandPalette() {
    if (!cmdkBackdrop || !cmdkOpen) return;
    cmdkOpen = false;
    cmdkBackdrop.classList.remove("is-open");
    setTimeout(function () { cmdkBackdrop.hidden = true; }, 160);
    if (lastTriggerEl && typeof lastTriggerEl.focus === "function") {
      try { lastTriggerEl.focus(); } catch (e) {}
    }
  }

  // Adjacency List View builder
  function populateAdjacencyView(container) {
    if (!container || !dataset) return;
    const inner = document.createElement("div");
    inner.className = "adjacency-inner";

    const header = document.createElement("div");
    header.className = "adjacency-header";
    const info = document.createElement("div");
    const heading = document.createElement("h2");
    heading.className = "adjacency-title";
    heading.textContent = "可访问邻接表视图";
    const intro = document.createElement("p");
    intro.className = "adjacency-subtitle";
    intro.textContent = "共 " + nodeById.size + " 个节点：支持完整键盘 Tab 遍历与读屏访问。";
    info.appendChild(heading);
    info.appendChild(intro);

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "chrome-btn";
    closeBtn.id = "adjacencyCloseBtn";
    closeBtn.setAttribute("aria-label", "关闭可访问邻接表视图");
    closeBtn.textContent = "返回星图 (Esc)";
    closeBtn.addEventListener("click", toggleAdjacencyView);

    header.appendChild(info);
    header.appendChild(closeBtn);
    inner.appendChild(header);

    Array.from(nodeById.values()).forEach(function (node) {
      const card = document.createElement("section");
      card.className = "adjacency-card";

      const head = document.createElement("div");
      head.className = "adjacency-card-head";

      if (node.kind === "unresolved") {
        const title = document.createElement("span");
        title.className = "adjacency-card-title";
        title.textContent = node.title + "（待补全暗星）";
        head.appendChild(title);
      } else {
        const link = document.createElement("a");
        link.className = "adjacency-card-title";
        link.setAttribute("href", resolveNoteUrl(node.id));
        link.setAttribute("data-astra-note", node.id);
        const dot = document.createElement("span");
        dot.className = "preview-group-dot";
        dot.style.backgroundColor = getGroupColor(node.group);
        link.appendChild(dot);
        link.appendChild(document.createTextNode(node.title));
        head.appendChild(link);
      }

      const degBadge = document.createElement("span");
      degBadge.className = "tag-chip";
      const rels = adjacency.get(node.id) || [];
      degBadge.textContent = rels.length + " 条连接";
      head.appendChild(degBadge);

      const ul = document.createElement("ul");
      ul.className = "adjacency-links";
      rels.forEach(function (rel) {
        const target = nodeById.get(rel.neighborId);
        if (!target) return;
        const li = document.createElement("li");
        const typeTxt = EDGE_TYPE_LABELS[rel.edge.type] || rel.edge.type;
        if (target.kind === "unresolved") {
          const sp = document.createElement("span");
          sp.className = "unresolved-node-link";
          sp.textContent = "[" + typeTxt + "] " + target.title + "（暗星）";
          li.appendChild(sp);
        } else {
          const a = document.createElement("a");
          a.setAttribute("href", resolveNoteUrl(target.id));
          a.setAttribute("data-astra-note", target.id);
          a.textContent = "[" + typeTxt + "] " + target.title + (rel.edge.label ? " · " + rel.edge.label : "");
          li.appendChild(a);
        }
        ul.appendChild(li);
      });

      card.appendChild(head);
      card.appendChild(ul);
      inner.appendChild(card);
    });

    container.textContent = "";
    container.appendChild(inner);
    bindPopoverAndLinks(container);
  }

  function toggleAdjacencyView() {
    const view = document.getElementById("adjacencyView");
    const btn = document.getElementById("adjacencyToggleBtn");
    if (!view) return;
    const willOpen = view.hidden;
    view.hidden = !willOpen;
    if (btn) btn.setAttribute("aria-pressed", willOpen ? "true" : "false");
    if (willOpen && !view.dataset.built) {
      populateAdjacencyView(view);
      view.dataset.built = "1";
    }
  }

  // Global Star Map Modal for Article Pages
  let globalModalBackdrop = null;

  function openGlobalGraphModal() {
    if (!dataset) return;
    if (!globalModalBackdrop) {
      globalModalBackdrop = document.createElement("div");
      globalModalBackdrop.className = "astra-modal-backdrop";
      globalModalBackdrop.id = "globalGraphModal";
      globalModalBackdrop.hidden = true;
      globalModalBackdrop.setAttribute("role", "dialog");
      globalModalBackdrop.setAttribute("aria-modal", "true");
      globalModalBackdrop.setAttribute("aria-label", "全局星图");

      const dialog = document.createElement("div");
      dialog.className = "global-modal-dialog";

      const head = document.createElement("div");
      head.className = "global-modal-head";
      head.innerHTML = '<span class="brand-title">Astra Brain · 全局星图</span>';
      const headRight = document.createElement("div");
      headRight.style.display = "flex";
      headRight.style.gap = "6px";

      const linkHome = document.createElement("a");
      linkHome.className = "chrome-btn";
      linkHome.setAttribute("href", "../index.html");
      linkHome.textContent = "打开图谱主页";

      const closeBtn = document.createElement("button");
      closeBtn.type = "button";
      closeBtn.className = "chrome-btn";
      closeBtn.textContent = "关闭 (Esc)";
      closeBtn.addEventListener("click", closeGlobalGraphModal);

      headRight.appendChild(linkHome);
      headRight.appendChild(closeBtn);
      head.appendChild(headRight);

      const body = document.createElement("div");
      body.className = "global-modal-body";
      const cv = document.createElement("canvas");
      cv.className = "astra-canvas";
      body.appendChild(cv);

      dialog.appendChild(head);
      dialog.appendChild(body);
      globalModalBackdrop.appendChild(dialog);
      document.body.appendChild(globalModalBackdrop);

      globalModalBackdrop.addEventListener("click", function (e) {
        if (e.target === globalModalBackdrop) closeGlobalGraphModal();
      });
    }

    globalModalBackdrop.hidden = false;
    requestAnimationFrame(function () {
      globalModalBackdrop.classList.add("is-open");
      if (!globalModalGraph) {
        const cv = globalModalBackdrop.querySelector("canvas");
        globalModalGraph = window.AstraGraph.create(cv, dataset, {
          mode: "global",
          showSemantic: true,
          showUnresolved: true,
          onOpenNode: function (node) {
            if (node.kind === "unresolved") return;
            closeGlobalGraphModal();
            if (stackedMode && window.innerWidth >= 1024 && node.id !== currentSlug) {
              openStackedPane(node.id);
            } else {
              window.location.href = resolveNoteUrl(node.id);
            }
          }
        });
        graphs.push(globalModalGraph);
      } else {
        globalModalGraph.setTheme(currentTheme);
        globalModalGraph.fitView(false);
      }
      globalModalGraph.setSelected(currentSlug);
    });
  }

  function closeGlobalGraphModal() {
    if (!globalModalBackdrop || globalModalBackdrop.hidden) return;
    globalModalBackdrop.classList.remove("is-open");
    setTimeout(function () { globalModalBackdrop.hidden = true; }, 160);
  }

  // Mobile Drawers on Article Pages
  function closeMobileDrawers() {
    const nav = document.getElementById("navPane");
    const syn = document.getElementById("synapsePane");
    const scrim = document.getElementById("drawerScrim");
    if (nav) nav.classList.remove("is-open");
    if (syn) syn.classList.remove("is-open");
    if (scrim) scrim.classList.remove("is-open");
  }

  function toggleMobileDrawer(which) {
    const nav = document.getElementById("navPane");
    const syn = document.getElementById("synapsePane");
    const scrim = document.getElementById("drawerScrim");
    const target = which === "nav" ? nav : syn;
    const other = which === "nav" ? syn : nav;
    if (!target || !scrim) return;
    const willOpen = !target.classList.contains("is-open");
    if (other) other.classList.remove("is-open");
    target.classList.toggle("is-open", willOpen);
    scrim.classList.toggle("is-open", willOpen);
  }

  // Build data indexes from graph.json
  function indexDataset(raw) {
    dataset = raw;
    nodeById = new Map();
    articleById = new Map();
    adjacency = new Map();

    (raw.articles || []).forEach(function (a, i) {
      const enriched = Object.assign({}, a, { order: i + 1, kind: "note" });
      articleById.set(a.id, enriched);
      nodeById.set(a.id, enriched);
      adjacency.set(a.id, []);
    });
    (raw.unresolved || []).forEach(function (u) {
      const enriched = Object.assign({}, u, { kind: "unresolved" });
      nodeById.set(u.id, enriched);
      adjacency.set(u.id, []);
    });
    (raw.edges || []).forEach(function (e) {
      if (!nodeById.has(e.source) || !nodeById.has(e.target)) return;
      adjacency.get(e.source).push({ neighborId: e.target, edge: e, dir: "out" });
      adjacency.get(e.target).push({ neighborId: e.source, edge: e, dir: "in" });
    });
  }

  // Init Global Star Map page (/tech/index.html)
  function initGraphPage() {
    const statsPill = document.getElementById("statsPill");
    const legendEl = document.getElementById("graphLegend");
    const searchInput = document.getElementById("articleSearchInput");
    const searchBox = document.getElementById("searchBox");
    const searchClearBtn = document.getElementById("searchClearBtn");
    const tagNebulaEl = document.getElementById("tagNebula");
    const countText = document.getElementById("sidebarCountText");
    const listEl = document.getElementById("articleList");
    const stateOverlay = document.getElementById("graphState");
    const previewEl = document.getElementById("nodePreview");
    const semanticBtn = document.getElementById("toggleSemanticBtn");
    const unresolvedBtn = document.getElementById("toggleUnresolvedBtn");
    const adjBtn = document.getElementById("adjacencyToggleBtn");
    const sidebar = document.getElementById("articleSidebar");
    const sidebarToggleBtn = document.getElementById("sidebarToggleBtn");

    let showSemantic = true;
    let showUnresolved = true;
    let selectedId = null;
    const rowEls = new Map();

    function updateStats() {
      if (!statsPill || !mainGraph) return;
      const st = mainGraph.getStats();
      statsPill.textContent = st.nodes + " 星体 · " + st.edges + " 连边";
    }

    function renderLegend() {
      if (!legendEl || !dataset) return;
      legendEl.textContent = "";
      Object.keys(dataset.groups || {}).forEach(function (key) {
        const pill = document.createElement("span");
        pill.className = "legend-pill";
        const dot = document.createElement("span");
        dot.className = "legend-dot";
        dot.style.backgroundColor = getGroupColor(key);
        pill.appendChild(dot);
        pill.appendChild(document.createTextNode(getGroupLabel(key)));
        legendEl.appendChild(pill);
      });
      const darkPill = document.createElement("span");
      darkPill.className = "legend-pill";
      const darkDot = document.createElement("span");
      darkDot.className = "legend-dot is-hollow";
      darkPill.appendChild(darkDot);
      darkPill.appendChild(document.createTextNode("待补全暗星"));
      legendEl.appendChild(darkPill);
    }

    function renderTagNebula() {
      if (!tagNebulaEl || !dataset) return;
      const counts = new Map();
      (dataset.articles || []).forEach(function (a) {
        (a.tags || []).forEach(function (t) {
          counts.set(t, (counts.get(t) || 0) + 1);
        });
      });
      const topTags = Array.from(counts.entries())
        .sort(function (a, b) { return b[1] - a[1]; })
        .slice(0, 10)
        .map(function (e) { return e[0]; });
      tagNebulaEl.textContent = "";
      topTags.forEach(function (tag) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "nebula-chip";
        btn.textContent = tag;
        btn.setAttribute("aria-pressed", activeTagFilter === tag ? "true" : "false");
        btn.addEventListener("click", function () {
          activeTagFilter = activeTagFilter === tag ? null : tag;
          renderTagNebula();
          renderList();
        });
        tagNebulaEl.appendChild(btn);
      });
    }

    function renderPreview(nodeData) {
      if (!previewEl) return;
      const hint = document.getElementById("graphHint");
      if (!nodeData) {
        previewEl.hidden = true;
        if (hint) hint.style.display = "";
        return;
      }
      const meta = document.getElementById("previewMeta");
      const title = document.getElementById("previewTitle");
      const summary = document.getElementById("previewSummary");
      const neighborsWrap = document.getElementById("previewNeighbors");
      const tagsWrap = document.getElementById("previewTags");
      const openBtn = document.getElementById("previewOpenLink");

      meta.textContent = "";
      const dot = document.createElement("span");
      dot.className = "preview-group-dot";
      if (nodeData.kind === "unresolved") dot.style.border = "1.5px dashed #64748b";
      else dot.style.backgroundColor = getGroupColor(nodeData.group);
      meta.appendChild(dot);
      meta.appendChild(document.createTextNode(nodeData.kind === "unresolved" ? "待补全暗星节点" : getGroupLabel(nodeData.group)));
      if (nodeData.date) meta.appendChild(document.createTextNode(" · " + nodeData.date));
      meta.appendChild(document.createTextNode(" · " + (nodeData.degree || 0) + " 连接"));

      title.textContent = nodeData.title;
      summary.textContent = nodeData.summary || nodeData.excerpt || "点击打开完整笔记。";

      if (nodeData.kind === "unresolved") {
        openBtn.hidden = true;
      } else {
        openBtn.hidden = false;
        openBtn.setAttribute("href", nodeData.url);
      }

      neighborsWrap.textContent = "";
      const rels = adjacency.get(nodeData.id) || [];
      rels.slice(0, 6).forEach(function (rel) {
        const target = nodeById.get(rel.neighborId);
        if (!target) return;
        const chip = document.createElement("button");
        chip.type = "button";
        chip.className = "neighbor-chip" + (rel.edge.type === "mutual" ? " is-mutual" : "") + (target.kind === "unresolved" ? " is-unresolved" : "");
        const cDot = document.createElement("span");
        cDot.className = "preview-group-dot";
        if (target.kind === "unresolved") cDot.style.border = "1.5px dashed #64748b";
        else cDot.style.backgroundColor = getGroupColor(target.group);
        chip.appendChild(cDot);
        chip.appendChild(document.createTextNode(target.title.length > 14 ? target.title.slice(0, 13) + "…" : target.title));
        chip.addEventListener("click", function () {
          selectedId = target.id;
          mainGraph.setSelected(target.id);
          mainGraph.focusNode(target.id);
          renderPreview(target);
          syncRowSelection();
        });
        neighborsWrap.appendChild(chip);
      });
      neighborsWrap.hidden = neighborsWrap.children.length === 0;

      tagsWrap.textContent = "";
      (nodeData.tags || []).slice(0, 3).forEach(function (tag) {
        const s = document.createElement("span");
        s.className = "tag-chip";
        s.textContent = tag;
        tagsWrap.appendChild(s);
      });

      if (hint) hint.style.display = "none";
      previewEl.hidden = false;
    }

    function syncRowSelection() {
      rowEls.forEach(function (row, id) {
        row.classList.toggle("is-selected", id === selectedId);
      });
    }

    function renderList() {
      if (!listEl || !dataset) return;
      const query = (searchInput ? searchInput.value : "").trim();
      if (searchBox) searchBox.classList.toggle("has-value", query.length > 0);

      const filtered = (dataset.articles || []).filter(function (a) {
        if (activeTagFilter && (a.tags || []).indexOf(activeTagFilter) === -1) return false;
        if (!query) return true;
        const blob = [a.id, a.title, a.summary, getGroupLabel(a.group), (a.tags || []).join(" "), (a.headings || []).join(" ")].join(" ");
        return scoreSearch(blob, a.title, query) > 0;
      });

      if (mainGraph) {
        mainGraph.setMatchedIds(query || activeTagFilter ? new Set(filtered.map(function (a) { return a.id; })) : null);
      }

      if (countText) {
        countText.textContent = query || activeTagFilter
          ? "显示 " + filtered.length + " / " + dataset.articles.length + " 篇"
          : "共 " + dataset.articles.length + " 篇文章";
      }

      listEl.textContent = "";
      rowEls.clear();

      if (!filtered.length) {
        const empty = document.createElement("div");
        empty.className = "sidebar-state";
        empty.innerHTML = "<p>没有匹配当前筛选条件的文章。</p>";
        const resetBtn = document.createElement("button");
        resetBtn.type = "button";
        resetBtn.className = "chrome-btn";
        resetBtn.textContent = "清空筛选";
        resetBtn.addEventListener("click", function () {
          if (searchInput) searchInput.value = "";
          activeTagFilter = null;
          renderTagNebula();
          renderList();
        });
        empty.appendChild(resetBtn);
        listEl.appendChild(empty);
        return;
      }

      const frag = document.createDocumentFragment();
      filtered.forEach(function (a, i) {
        const order = articleById.get(a.id).order;
        const row = document.createElement("div");
        row.className = "article-row" + (a.id === selectedId ? " is-selected" : "");
        row.setAttribute("role", "listitem");

        const link = document.createElement("a");
        link.className = "article-row-link";
        link.setAttribute("href", a.url);
        link.setAttribute("data-astra-note", a.id);

        const top = document.createElement("div");
        top.className = "article-row-top";
        const idxEl = document.createElement("span");
        idxEl.className = "article-index";
        idxEl.textContent = String(order).padStart(2, "0");
        const dot = document.createElement("span");
        dot.className = "article-group-dot";
        dot.style.backgroundColor = getGroupColor(a.group);
        const titleEl = document.createElement("span");
        titleEl.className = "article-title";
        titleEl.textContent = a.title;
        titleEl.title = a.title;
        top.appendChild(idxEl);
        top.appendChild(dot);
        top.appendChild(titleEl);

        const sub = document.createElement("div");
        sub.className = "article-row-sub";
        if (a.date) {
          const d = document.createElement("span");
          d.textContent = a.date;
          sub.appendChild(d);
        }
        const deg = document.createElement("span");
        deg.textContent = (a.degree || 0) + " 连接";
        sub.appendChild(deg);
        if (a.tags && a.tags.length) {
          const tw = document.createElement("span");
          tw.className = "article-row-tags";
          a.tags.slice(0, 2).forEach(function (tg) {
            const c = document.createElement("span");
            c.className = "tag-chip";
            c.textContent = tg;
            tw.appendChild(c);
          });
          sub.appendChild(tw);
        }

        link.appendChild(top);
        link.appendChild(sub);

        const locateBtn = document.createElement("button");
        locateBtn.type = "button";
        locateBtn.className = "locate-btn";
        locateBtn.setAttribute("aria-label", "在星图中定位 " + a.title);
        locateBtn.title = "在星图中定位";
        locateBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="3"></circle><circle cx="12" cy="12" r="8"></circle><line x1="12" y1="2" x2="12" y2="5"></line><line x1="12" y1="19" x2="12" y2="22"></line><line x1="2" y1="12" x2="5" y2="12"></line><line x1="19" y1="12" x2="22" y2="12"></line></svg>';
        locateBtn.addEventListener("click", function (e) {
          e.preventDefault();
          e.stopPropagation();
          selectedId = a.id;
          mainGraph.setSelected(a.id);
          mainGraph.focusNode(a.id);
          renderPreview(nodeById.get(a.id));
          syncRowSelection();
        });

        row.addEventListener("mouseenter", function () { if (mainGraph) mainGraph.setHovered(a.id); });
        row.addEventListener("mouseleave", function () { if (mainGraph) mainGraph.setHovered(null); });

        row.appendChild(link);
        row.appendChild(locateBtn);
        frag.appendChild(row);
        rowEls.set(a.id, row);
      });

      listEl.appendChild(frag);
      bindPopoverAndLinks(listEl);
    }

    const canvas = document.getElementById("graphCanvas");
    if (canvas) {
      mainGraph = window.AstraGraph.create(canvas, dataset, {
        mode: "global",
        showSemantic: showSemantic,
        showUnresolved: showUnresolved,
        onSelectNode: function (nodeData) {
          selectedId = nodeData ? nodeData.id : null;
          renderPreview(nodeData);
          syncRowSelection();
          if (selectedId && rowEls.has(selectedId)) {
            rowEls.get(selectedId).scrollIntoView({ block: "nearest" });
          }
        },
        onOpenNode: function (nodeData) {
          if (nodeData && nodeData.kind !== "unresolved") window.location.href = nodeData.url;
        },
        onZoomChange: function (sc) {
          const ro = document.getElementById("zoomReadout");
          if (ro) ro.textContent = Math.round(sc * 100) + "%";
        }
      });
      graphs.push(mainGraph);
    }

    if (stateOverlay) stateOverlay.hidden = true;
    renderLegend();
    renderTagNebula();
    renderList();
    updateStats();

    if (searchInput) searchInput.addEventListener("input", renderList);
    if (searchClearBtn) searchClearBtn.addEventListener("click", function () {
      searchInput.value = "";
      renderList();
      searchInput.focus();
    });
    const zoomInBtn = document.getElementById("zoomInBtn");
    const zoomOutBtn = document.getElementById("zoomOutBtn");
    const zoomFitBtn = document.getElementById("zoomFitBtn");
    const fitViewBtn = document.getElementById("fitViewBtn");
    const previewCloseBtn = document.getElementById("previewCloseBtn");
    if (zoomInBtn) zoomInBtn.addEventListener("click", function () { mainGraph.zoomIn(); });
    if (zoomOutBtn) zoomOutBtn.addEventListener("click", function () { mainGraph.zoomOut(); });
    if (zoomFitBtn) zoomFitBtn.addEventListener("click", function () { mainGraph.fitView(true); });
    if (fitViewBtn) fitViewBtn.addEventListener("click", function () { mainGraph.fitView(true); });
    if (previewCloseBtn) previewCloseBtn.addEventListener("click", function () {
      selectedId = null;
      mainGraph.setSelected(null);
      renderPreview(null);
      syncRowSelection();
    });

    if (semanticBtn) semanticBtn.addEventListener("click", function () {
      showSemantic = !showSemantic;
      semanticBtn.setAttribute("aria-pressed", showSemantic ? "true" : "false");
      mainGraph.setFilters({ showSemantic: showSemantic });
      updateStats();
    });
    if (unresolvedBtn) unresolvedBtn.addEventListener("click", function () {
      showUnresolved = !showUnresolved;
      unresolvedBtn.setAttribute("aria-pressed", showUnresolved ? "true" : "false");
      mainGraph.setFilters({ showUnresolved: showUnresolved });
      updateStats();
    });
    if (adjBtn) adjBtn.addEventListener("click", toggleAdjacencyView);
    if (sidebarToggleBtn && sidebar) sidebarToggleBtn.addEventListener("click", function () {
      const collapsed = sidebar.classList.toggle("is-collapsed");
      sidebarToggleBtn.setAttribute("aria-pressed", collapsed ? "false" : "true");
    });

    document.querySelectorAll("[data-theme-toggle]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        applyTheme(currentTheme === "astra-light" ? "astra-dark" : "astra-light");
        renderLegend();
        renderList();
        if (selectedId && nodeById.has(selectedId)) renderPreview(nodeById.get(selectedId));
      });
    });
  }

  // Init 3-Pane Article Workspace page
  function initArticlePage() {
    const clusterTree = document.getElementById("clusterTree");
    const tagNebulaEl = document.getElementById("navTagNebula");
    const backlinksEl = document.getElementById("backlinksList");
    const localCanvas = document.getElementById("localGraphCanvas");
    const hopToggleBtn = document.getElementById("hopToggleBtn");
    const expandGraphBtn = document.getElementById("expandGraphBtn");
    const navTriggerBtn = document.getElementById("navDrawerBtn");
    const synTriggerBtn = document.getElementById("synapseDrawerBtn");
    const scrim = document.getElementById("drawerScrim");

    syncStackedClass();

    // Cluster tree grouped by category
    if (clusterTree && dataset) {
      clusterTree.textContent = "";
      Object.keys(dataset.groups || {}).forEach(function (groupKey) {
        const items = (dataset.articles || []).filter(function (a) { return a.group === groupKey; });
        if (!items.length) return;
        const details = document.createElement("details");
        details.className = "cluster-group";
        const hasCurrent = items.some(function (a) { return a.id === currentSlug; });
        if (hasCurrent || groupKey === "algorithm") details.open = true;

        const summary = document.createElement("summary");
        const left = document.createElement("span");
        left.className = "cluster-summary-left";
        const dot = document.createElement("span");
        dot.className = "preview-group-dot";
        dot.style.backgroundColor = getGroupColor(groupKey);
        left.appendChild(dot);
        left.appendChild(document.createTextNode(getGroupLabel(groupKey)));
        const count = document.createElement("span");
        count.className = "cluster-count";
        count.textContent = String(items.length);
        summary.appendChild(left);
        summary.appendChild(count);

        const wrap = document.createElement("div");
        wrap.className = "cluster-items";
        items.forEach(function (a) {
          const link = document.createElement("a");
          link.className = "tree-link" + (a.id === currentSlug ? " is-current" : "");
          link.setAttribute("href", "../" + a.id + "/index.html");
          link.setAttribute("data-astra-note", a.id);
          const span = document.createElement("span");
          span.className = "tree-title";
          span.textContent = a.title;
          link.appendChild(span);
          wrap.appendChild(link);
        });

        details.appendChild(summary);
        details.appendChild(wrap);
        clusterTree.appendChild(details);
      });
    }

    // Tag nebula opens command palette prefilled with tag
    if (tagNebulaEl && dataset) {
      const counts = new Map();
      (dataset.articles || []).forEach(function (a) {
        (a.tags || []).forEach(function (t) { counts.set(t, (counts.get(t) || 0) + 1); });
      });
      tagNebulaEl.textContent = "";
      Array.from(counts.entries())
        .sort(function (a, b) { return b[1] - a[1]; })
        .slice(0, 12)
        .forEach(function (pair) {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "nebula-chip";
          btn.textContent = pair[0];
          btn.addEventListener("click", function () { openCommandPalette(pair[0]); });
          tagNebulaEl.appendChild(btn);
        });
    }

    // Local Synapse Canvas 2D Graph
    let currentHops = 1;
    if (localCanvas && dataset) {
      localGraph = window.AstraGraph.create(localCanvas, dataset, {
        mode: "local",
        centerId: currentSlug,
        hops: currentHops,
        showSemantic: true,
        showUnresolved: true,
        onOpenNode: function (node) {
          if (node.kind === "unresolved" || node.id === currentSlug) return;
          if (stackedMode && window.innerWidth >= 1024) openStackedPane(node.id);
          else window.location.href = "../" + node.id + "/index.html";
        }
      });
      graphs.push(localGraph);
    }

    if (hopToggleBtn && localGraph) {
      hopToggleBtn.addEventListener("click", function () {
        currentHops = currentHops === 1 ? 2 : 1;
        hopToggleBtn.textContent = currentHops + "-hop";
        hopToggleBtn.setAttribute("aria-pressed", currentHops === 2 ? "true" : "false");
        localGraph.setHops(currentHops);
      });
    }
    if (expandGraphBtn) {
      expandGraphBtn.addEventListener("click", openGlobalGraphModal);
    }

    // Contextual Backlinks panel
    if (backlinksEl && dataset) {
      const entries = (dataset.backlinksBySlug && dataset.backlinksBySlug[currentSlug]) || [];
      backlinksEl.textContent = "";
      if (!entries.length) {
        const empty = document.createElement("p");
        empty.style.fontSize = "0.78rem";
        empty.style.color = "var(--text-muted)";
        empty.style.margin = "0 4px";
        empty.textContent = "暂无来自其他笔记的反向引用。";
        backlinksEl.appendChild(empty);
      } else {
        entries.forEach(function (bl) {
          const card = document.createElement("a");
          card.className = "backlink-card";
          card.setAttribute("href", "../" + bl.sourceId + "/index.html");
          card.setAttribute("data-astra-note", bl.sourceId);

          const head = document.createElement("div");
          head.className = "backlink-head";
          const t = document.createElement("span");
          t.className = "backlink-title";
          t.textContent = bl.sourceTitle;
          const badge = document.createElement("span");
          badge.className = "tag-chip " + (bl.edgeType === "mutual" ? "is-rose" : bl.edgeType === "embed" || bl.edgeType === "semantic" ? "is-violet" : "is-cyan");
          badge.textContent = EDGE_TYPE_LABELS[bl.edgeType] || bl.edgeType;
          head.appendChild(t);
          head.appendChild(badge);

          const ex = document.createElement("div");
          ex.className = "backlink-excerpt";
          ex.textContent = bl.excerpt || bl.label || "关联引用此笔记。";

          card.appendChild(head);
          card.appendChild(ex);
          if (bl.heading) {
            const anc = document.createElement("div");
            anc.className = "backlink-anchor";
            anc.textContent = "# " + bl.heading;
            card.appendChild(anc);
          }
          backlinksEl.appendChild(card);
        });
      }
    }

    // Topbar toggles
    document.querySelectorAll("[data-stacked-toggle]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        stackedMode = !stackedMode;
        try { localStorage.setItem(STACKED_KEY, stackedMode ? "1" : "0"); } catch (e) {}
        syncStackedClass();
      });
    });

    document.querySelectorAll("[data-theme-toggle]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        applyTheme(currentTheme === "astra-light" ? "astra-dark" : "astra-light");
      });
    });

    if (navTriggerBtn) navTriggerBtn.addEventListener("click", function () { toggleMobileDrawer("nav"); });
    if (synTriggerBtn) synTriggerBtn.addEventListener("click", function () { toggleMobileDrawer("syn"); });
    if (scrim) scrim.addEventListener("click", closeMobileDrawers);

    bindPopoverAndLinks(document);
  }

  // Global keyboard shortcuts
  function bindGlobalKeys() {
    document.querySelectorAll("[data-open-cmdk]").forEach(function (btn) {
      btn.addEventListener("click", function () { openCommandPalette(""); });
    });

    document.addEventListener("keydown", function (e) {
      const tag = document.activeElement ? document.activeElement.tagName : "";
      const typing = tag === "INPUT" || tag === "TEXTAREA" || (document.activeElement && document.activeElement.isContentEditable);

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (cmdkOpen) closeCommandPalette();
        else openCommandPalette("");
        return;
      }

      if (e.key === "Escape") {
        if (cmdkOpen) { closeCommandPalette(); return; }
        if (globalModalBackdrop && !globalModalBackdrop.hidden) { closeGlobalGraphModal(); return; }
        const adjView = document.getElementById("adjacencyView");
        if (adjView && !adjView.hidden) { toggleAdjacencyView(); return; }
        if (popoverEl && popoverEl.classList.contains("is-open")) { hidePopover(); return; }
        closeMobileDrawers();
        return;
      }

      if (typing) return;

      if (e.key === "/") {
        if (pageType === "graph") {
          const inp = document.getElementById("articleSearchInput");
          if (inp) { e.preventDefault(); inp.focus(); }
        } else {
          e.preventDefault();
          openCommandPalette("");
        }
      } else if (e.key.toLowerCase() === "g") {
        if (pageType === "graph" && mainGraph) {
          e.preventDefault();
          mainGraph.fitView(true);
        } else {
          e.preventDefault();
          if (globalModalBackdrop && !globalModalBackdrop.hidden) closeGlobalGraphModal();
          else openGlobalGraphModal();
        }
      }
    });
  }

  async function boot() {
    window.__techMathDone = false;
    applyTheme(currentTheme);
    bindGlobalKeys();

    if (pageType === "article") {
      document.querySelectorAll(".post-content").forEach(function (el) {
        enhanceArticleContent(el, currentSlug);
      });
      window.__techMathDone = true;
    }

    try {
      const resp = await fetch(graphJsonUrl, { cache: "no-store" });
      if (!resp.ok) throw new Error("无法加载 " + graphJsonUrl + "（HTTP " + resp.status + "）");
      const raw = await resp.json();
      indexDataset(raw);
      if (pageType === "graph") initGraphPage();
      else initArticlePage();
    } catch (err) {
      if (pageType === "graph") {
        const title = document.getElementById("graphStateTitle");
        const desc = document.getElementById("graphStateDesc");
        const overlay = document.getElementById("graphState");
        if (title) title.textContent = "星图索引加载失败";
        if (desc) desc.textContent = err && err.message ? err.message : String(err);
        if (overlay) overlay.hidden = false;
      }
    }
  }

  if (document.readyState === "complete") {
    boot();
  } else {
    window.addEventListener("load", boot);
  }
})();
