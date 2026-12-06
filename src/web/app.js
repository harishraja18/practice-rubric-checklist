(function () {
  const STORAGE_KEYS = {
    manualOverrides: "rubric_manual_overrides_v2",
    problem: "rubric_problem_v1",
    theme: "rubric_theme",
    timerSeconds: "rubric_timer_seconds_v1",
    view: "rubric_view_v1",
    code: "rubric_python_code_v1",
    vimEnabled: "rubric_vim_enabled_v1",
    relativeNumbers: "rubric_rel_numbers_v1",
  };

  const PREVIOUS_DEFAULT_TEMPLATE = [
    "from typing import List, Optional",
    "from collections import defaultdict, deque",
    "import heapq",
    "",
    "",
    "class Solution:",
    "    def solve(self) -> None:",
    "        pass",
    "",
    "",
    'if __name__ == "__main__":',
    "    sol = Solution()",
    "    print(sol.solve())",
    "",
  ].join("\n");

  const DEFAULT_PYTHON_TEMPLATE = [
    '"""',
    "Problem: ",
    "Read Twice: [ ]",
    "",
    "[1. Understand]",
    "I/O: ",
    "Constraints: ",
    "Restate: ",
    "Examples: ",
    "",
    "[2. Pattern & Complexity]",
    "Brute Force: ",
    "Pattern: ",
    "Invariant: ",
    "Time / Space: ",
    "",
    "[3. Edge Cases & Plan]",
    "Edge Cases: ",
    "Plan: ",
    "Bounds: ",
    "",
    "[5. Dry Run & Verify]",
    "Trace Normal: ",
    "Trace Edge: ",
    "Termination OK: [ ]",
    "Final Big-O: ",
    "",
    "[6. Post-Solve Review]",
    "Friction: ",
    "Takeaway: ",
    "Clean Recall: [ ]",
    "Review: ",
    '"""',
    "",
    "from typing import List, Optional",
    "from collections import defaultdict, deque",
    "import heapq",
    "",
    "",
    "class Solution:",
    "    def solve(self) -> None:",
    "        pass",
    "",
    "",
    'if __name__ == "__main__":',
    "    sol = Solution()",
    "    print(sol.solve())",
    "",
  ].join("\n");

  const dataEl = document.getElementById("rubric-data");
  const rubric = JSON.parse(dataEl.textContent);
  const phases = rubric.phases || [];

  const checklistRoot = document.getElementById("checklist-root");
  const overallProgressFill = document.getElementById("overall-progress-fill");
  const overallProgressBar = document.getElementById("overall-progressbar");
  const overallProgressLabel = document.getElementById("overall-progress-label");
  const completeBanner = document.getElementById("complete-banner");
  const problemInput = document.getElementById("problem-input");
  const resetAllBtn = document.getElementById("reset-all");
  const bannerResetBtn = document.getElementById("banner-reset");

  // View controls
  const viewButtons = Array.from(document.querySelectorAll("[data-view-target]"));

  // Theme controls
  const themeToggleBtn = document.getElementById("theme-toggle");
  const sunIcon = document.getElementById("theme-icon-sun");
  const moonIcon = document.getElementById("theme-icon-moon");

  // Timer controls
  const timerDisplay = document.getElementById("timer-display");
  const timerToggleBtn = document.getElementById("timer-toggle");
  const timerResetBtn = document.getElementById("timer-reset");
  const timerPlayIcon = document.getElementById("timer-icon-play");
  const timerPauseIcon = document.getElementById("timer-icon-pause");

  // Neovim editor controls
  const editorTextarea = document.getElementById("python-editor");
  const vimToggleBtn = document.getElementById("nvim-vim-toggle");
  const rnuToggleBtn = document.getElementById("nvim-rnu-toggle");
  const copyBtn = document.getElementById("nvim-copy");
  const templateBtn = document.getElementById("nvim-template");
  const clearBtn = document.getElementById("nvim-clear");
  const saveDotEl = document.getElementById("nvim-save-dot");
  const modeBadgeEl = document.getElementById("nvim-mode-badge");
  const nvimMsgEl = document.getElementById("nvim-msg");
  const cursorPosEl = document.getElementById("nvim-cursor-pos");
  const scrollPctEl = document.getElementById("nvim-scroll-pct");
  const nvimHintsEl = document.getElementById("nvim-hints");

  let manualOverrides = loadJson(STORAGE_KEYS.manualOverrides, {});
  let autoChecked = {};
  let timerSeconds = Number(loadRaw(STORAGE_KEYS.timerSeconds, "0")) || 0;
  let timerInterval = null;
  let vimEnabled = loadRaw(STORAGE_KEYS.vimEnabled, "true") !== "false";
  let relativeNumbers = loadRaw(STORAGE_KEYS.relativeNumbers, "true") !== "false";
  let editor = null;
  let msgTimeout = null;

  const DOCSTRING_LABELS = collectDocstringLabels();

  function collectDocstringLabels() {
    const labels = ["Problem:"];
    for (const phase of phases) {
      for (const item of phase.items) {
        if (item.sync && item.sync.label) {
          labels.push(item.sync.label);
        }
      }
    }
    return labels;
  }

  function loadRaw(key, fallback) {
    try {
      const val = localStorage.getItem(key);
      return val === null ? fallback : val;
    } catch {
      return fallback;
    }
  }

  function saveRaw(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch {
      // Ignore storage quota / privacy mode errors
    }
  }

  function loadJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function saveJson(key, value) {
    saveRaw(key, JSON.stringify(value));
  }

  function setView(viewName) {
    const valid = ["split", "checklist", "code"];
    const next = valid.includes(viewName) ? viewName : "split";
    document.body.setAttribute("data-view", next);
    saveRaw(STORAGE_KEYS.view, next);
    for (const btn of viewButtons) {
      btn.classList.toggle("is-active", btn.dataset.viewTarget === next);
    }
    if (editor && next !== "checklist") {
      requestAnimationFrame(() => editor.refresh());
    }
  }

  function syncThemeIcons() {
    const theme = document.documentElement.getAttribute("data-theme") || "light";
    const isDark = theme === "dark";
    sunIcon.toggleAttribute("hidden", !isDark);
    moonIcon.toggleAttribute("hidden", isDark);
  }

  function toggleTheme() {
    const current = document.documentElement.getAttribute("data-theme") || "light";
    const next = current === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    saveRaw(STORAGE_KEYS.theme, next);
    syncThemeIcons();
  }

  function formatTime(totalSeconds) {
    const mins = Math.floor(totalSeconds / 60);
    const secs = totalSeconds % 60;
    return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }

  function renderTimer() {
    timerDisplay.textContent = formatTime(timerSeconds);
    const running = timerInterval !== null;
    timerPlayIcon.toggleAttribute("hidden", running);
    timerPauseIcon.toggleAttribute("hidden", !running);
  }

  function toggleTimer() {
    if (timerInterval !== null) {
      clearInterval(timerInterval);
      timerInterval = null;
    } else {
      timerInterval = setInterval(() => {
        timerSeconds += 1;
        saveRaw(STORAGE_KEYS.timerSeconds, String(timerSeconds));
        renderTimer();
      }, 1000);
    }
    renderTimer();
  }

  function resetTimer() {
    if (timerInterval !== null) {
      clearInterval(timerInterval);
      timerInterval = null;
    }
    timerSeconds = 0;
    saveRaw(STORAGE_KEYS.timerSeconds, "0");
    renderTimer();
  }

  // Docstring + Python code parser for automatic rubric syncing
  function parseDocstringAndCode(sourceText) {
    const text = sourceText || "";
    const docMatch = text.match(/^\s*(?:"""([\s\S]*?)"""|'''([\s\S]*?)''')/);
    const docstring = docMatch ? (docMatch[1] ?? docMatch[2] ?? "") : "";
    const codeBody = docMatch ? text.slice(docMatch[0].length) : text;

    const fields = {};
    const labelMap = new Map(DOCSTRING_LABELS.map((l) => [l.toLowerCase(), l]));
    let activeLabel = null;

    for (const rawLine of docstring.split(/\r?\n/)) {
      const trimmed = rawLine.trim();
      if (/^\[[^\]]+\]$/.test(trimmed)) {
        activeLabel = null;
        continue;
      }

      const colonIdx = trimmed.indexOf(":");
      let matchedLabel = null;
      if (colonIdx !== -1) {
        const candidate = trimmed.slice(0, colonIdx + 1).toLowerCase();
        if (labelMap.has(candidate)) {
          matchedLabel = labelMap.get(candidate);
        }
      }

      if (matchedLabel) {
        activeLabel = matchedLabel;
        const remainder = trimmed.slice(colonIdx + 1).trim();
        fields[activeLabel] = remainder ? [remainder] : [];
      } else if (activeLabel && trimmed) {
        fields[activeLabel].push(trimmed);
      }
    }

    const joinedFields = {};
    for (const [k, lines] of Object.entries(fields)) {
      joinedFields[k] = lines.join(" ").trim();
    }

    const codeRules = analyzePythonCode(codeBody);
    return { fields: joinedFields, codeRules };
  }

  function analyzePythonCode(codeBody) {
    const lines = codeBody
      .split(/\r?\n/)
      .map((l) => l.replace(/#.*$/, "").trim())
      .filter((l) => l.length > 0);

    // Exclude untouched boilerplate lines
    const boilerplate = new Set([
      "from typing import List, Optional",
      "from collections import defaultdict, deque",
      "import heapq",
      "class Solution:",
      "def solve(self) -> None:",
      "pass",
      'if __name__ == "__main__":',
      "if __name__ == '__main__':",
      "sol = Solution()",
      "print(sol.solve())",
    ]);

    const meaningful = lines.filter((l) => !boilerplate.has(l) && l !== "...");
    const hasCustomMethod = lines.some(
      (l) => l.startsWith("def ") && l !== "def solve(self) -> None:"
    );
    const hasImplementation = meaningful.length > 0 || hasCustomMethod;
    const hasGuard = meaningful.some(
      (l) => /^if\b/.test(l) || /^elif\b/.test(l)
    );
    const hasLogicFlow =
      meaningful.some((l) => /^return\b/.test(l)) &&
      meaningful.some(
        (l) => /^(for|while|if)\b/.test(l) || meaningful.length >= 2
      );

    return { hasImplementation, hasGuard, hasLogicFlow };
  }

  function isFieldFilled(val) {
    if (!val) return false;
    const cleaned = val
      .replace(/\[\s*\]/g, "")
      .replace(/^[-*.\s]+$/g, "")
      .trim();
    return cleaned.length > 0;
  }

  function isCheckboxChecked(val) {
    if (!val) return false;
    return /\[\s*[xX✓]\s*\]|\b(yes|done|true)\b/i.test(val);
  }

  function syncFromEditor(sourceText) {
    const { fields, codeRules } = parseDocstringAndCode(sourceText);
    const nextAuto = {};

    for (const phase of phases) {
      for (const item of phase.items) {
        const rule = item.sync;
        if (!rule) continue;

        let matched = false;
        if (rule.type === "field") {
          matched = isFieldFilled(fields[rule.label]);
        } else if (rule.type === "checkbox") {
          matched = isCheckboxChecked(fields[rule.label]);
        } else if (rule.type === "code") {
          matched = Boolean(codeRules[rule.rule]);
        }

        if (matched) {
          nextAuto[item.id] = true;
        }
      }
    }

    autoChecked = nextAuto;

    const docProblem = fields["Problem:"];
    if (docProblem !== undefined && document.activeElement !== problemInput) {
      problemInput.value = docProblem;
      saveRaw(STORAGE_KEYS.problem, docProblem);
    }

    syncChecklistDOM();
  }

  function isItemChecked(itemId) {
    if (Object.prototype.hasOwnProperty.call(manualOverrides, itemId)) {
      return Boolean(manualOverrides[itemId]);
    }
    return Boolean(autoChecked[itemId]);
  }

  function createCheckSvg() {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "3.2");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");

    const polyline = document.createElementNS("http://www.w3.org/2000/svg", "polyline");
    polyline.setAttribute("points", "20 6 9 17 4 12");
    svg.appendChild(polyline);
    return svg;
  }

  function getBadgeLabel(item) {
    if (!item.sync) return "";
    if (item.sync.label) return item.sync.label.replace(/:$/, "");
    if (item.sync.type === "code") return "code";
    return "";
  }

  function renderChecklist() {
    checklistRoot.innerHTML = "";

    for (const phase of phases) {
      const card = document.createElement("section");
      card.className = "phase-card";
      card.dataset.phaseId = phase.id;

      const header = document.createElement("div");
      header.className = "phase-header";

      const titleGroup = document.createElement("div");
      titleGroup.className = "phase-title-group";

      const numBadge = document.createElement("span");
      numBadge.className = "phase-num";
      numBadge.textContent = phase.number;

      const title = document.createElement("h2");
      title.className = "phase-title";
      title.textContent = phase.title;

      titleGroup.appendChild(numBadge);
      titleGroup.appendChild(title);

      const meta = document.createElement("div");
      meta.className = "phase-meta";

      if (phase.timeGuide) {
        const timePill = document.createElement("span");
        timePill.className = "time-pill";
        timePill.textContent = phase.timeGuide;
        meta.appendChild(timePill);
      }

      const countPill = document.createElement("span");
      countPill.className = "count-pill";
      countPill.dataset.countFor = phase.id;
      meta.appendChild(countPill);

      header.appendChild(titleGroup);
      header.appendChild(meta);
      card.appendChild(header);

      const list = document.createElement("ul");
      list.className = "items-list";

      for (const item of phase.items) {
        const li = document.createElement("li");
        li.className = "item-row";
        li.dataset.rowFor = item.id;

        const label = document.createElement("label");
        label.className = "item-label";
        label.title = item.detail;

        const checkbox = document.createElement("input");
        checkbox.type = "checkbox";
        checkbox.className = "item-checkbox";
        checkbox.dataset.itemId = item.id;

        const customBox = document.createElement("span");
        customBox.className = "custom-box";
        customBox.setAttribute("aria-hidden", "true");
        customBox.appendChild(createCheckSvg());

        const body = document.createElement("span");
        body.className = "item-body";

        const itemTitle = document.createElement("span");
        itemTitle.className = "item-title";
        itemTitle.textContent = item.title;

        const badge = document.createElement("span");
        badge.className = "item-badge";
        badge.dataset.badgeFor = item.id;
        badge.textContent = getBadgeLabel(item);

        body.appendChild(itemTitle);
        body.appendChild(badge);

        label.appendChild(checkbox);
        label.appendChild(customBox);
        label.appendChild(body);
        li.appendChild(label);
        list.appendChild(li);

        checkbox.addEventListener("change", () => {
          manualOverrides[item.id] = checkbox.checked;
          saveJson(STORAGE_KEYS.manualOverrides, manualOverrides);
          syncChecklistDOM();
        });
      }

      card.appendChild(list);
      checklistRoot.appendChild(card);
    }

    syncChecklistDOM();
  }

  function syncChecklistDOM() {
    let totalItems = 0;
    let totalChecked = 0;

    for (const phase of phases) {
      const phaseTotal = phase.items.length;
      let phaseChecked = 0;

      for (const item of phase.items) {
        totalItems += 1;
        const checked = isItemChecked(item.id);
        const isAuto = checked && Boolean(autoChecked[item.id]) && manualOverrides[item.id] !== true;
        if (checked) {
          totalChecked += 1;
          phaseChecked += 1;
        }

        const row = checklistRoot.querySelector(`[data-row-for="${item.id}"]`);
        const checkbox = checklistRoot.querySelector(`input[data-item-id="${item.id}"]`);
        const badge = checklistRoot.querySelector(`[data-badge-for="${item.id}"]`);
        if (checkbox) {
          checkbox.checked = checked;
        }
        if (row) {
          row.classList.toggle("is-checked", checked);
          row.classList.toggle("is-auto", isAuto);
        }
        if (badge) {
          badge.textContent = isAuto ? "auto" : getBadgeLabel(item);
        }
      }

      const card = checklistRoot.querySelector(`[data-phase-id="${phase.id}"]`);
      const countPill = checklistRoot.querySelector(`[data-count-for="${phase.id}"]`);
      if (countPill) {
        countPill.textContent = `${phaseChecked}/${phaseTotal}`;
      }
      if (card) {
        card.classList.toggle("is-complete", phaseTotal > 0 && phaseChecked === phaseTotal);
      }
    }

    const percent = totalItems > 0 ? Math.round((totalChecked / totalItems) * 100) : 0;
    overallProgressFill.style.width = `${percent}%`;
    overallProgressBar.setAttribute("aria-valuenow", String(percent));
    overallProgressLabel.textContent = `${totalChecked} / ${totalItems} (${percent}%)`;

    completeBanner.hidden = totalItems === 0 || totalChecked !== totalItems;
  }

  function resetProblemSession() {
    manualOverrides = {};
    saveJson(STORAGE_KEYS.manualOverrides, manualOverrides);
    problemInput.value = "";
    saveRaw(STORAGE_KEYS.problem, "");
    resetTimer();

    if (editor) {
      editor.setValue(DEFAULT_PYTHON_TEMPLATE);
      saveRaw(STORAGE_KEYS.code, DEFAULT_PYTHON_TEMPLATE);
      syncFromEditor(DEFAULT_PYTHON_TEMPLATE);
      flashNvimMessage("Fresh problem template loaded");
    } else {
      syncChecklistDOM();
    }
  }

  // Neovim Python Editor Setup
  function flashNvimMessage(text) {
    nvimMsgEl.textContent = text;
    if (msgTimeout) {
      clearTimeout(msgTimeout);
    }
    msgTimeout = setTimeout(() => {
      nvimMsgEl.textContent = "";
    }, 2400);
  }

  function updateModeBadge(modeRaw) {
    if (!vimEnabled) {
      modeBadgeEl.textContent = "STANDARD";
      modeBadgeEl.className = "status-mode mode-standard";
      return;
    }

    const modeMap = {
      normal: { label: "NORMAL", cls: "mode-normal" },
      insert: { label: "INSERT", cls: "mode-insert" },
      visual: { label: "VISUAL", cls: "mode-visual" },
      "visual-line": { label: "V-LINE", cls: "mode-visual" },
      "visual-block": { label: "V-BLOCK", cls: "mode-visual" },
      replace: { label: "REPLACE", cls: "mode-replace" },
    };

    const info = modeMap[modeRaw] || modeMap.normal;
    modeBadgeEl.textContent = info.label;
    modeBadgeEl.className = `status-mode ${info.cls}`;
  }

  function updateCursorStatus() {
    if (!editor) return;
    const cursor = editor.getCursor();
    const lineCount = editor.lineCount();
    cursorPosEl.textContent = `Ln ${cursor.line + 1}, Col ${cursor.ch + 1}`;

    if (lineCount <= 1 || cursor.line === 0) {
      scrollPctEl.textContent = "Top";
    } else if (cursor.line === lineCount - 1) {
      scrollPctEl.textContent = "Bot";
    } else {
      const pct = Math.round(((cursor.line + 1) / lineCount) * 100);
      scrollPctEl.textContent = `${pct}%`;
    }
  }

  function refreshLineNumbers() {
    if (!editor) return;
    const activeLine = editor.getCursor().line;
    editor.setOption("lineNumberFormatter", (lineNum) => {
      if (!relativeNumbers) {
        return String(lineNum);
      }
      const zeroIdx = lineNum - 1;
      if (zeroIdx === activeLine) {
        return String(lineNum);
      }
      return String(Math.abs(zeroIdx - activeLine));
    });
  }

  function syncEditorToggles() {
    vimToggleBtn.textContent = vimEnabled ? "Vim: ON" : "Vim: OFF";
    vimToggleBtn.classList.toggle("is-active", vimEnabled);
    rnuToggleBtn.classList.toggle("is-active", relativeNumbers);
    if (nvimHintsEl) {
      nvimHintsEl.innerHTML = vimEnabled
        ? "<span>Normal: <code>i</code> insert · <code>v</code> visual · <code>/</code> search · <code>gcc</code> comment · <code>:w</code> save · <code>:set rnu</code> rel# · <code>u</code> undo · <code>Ctrl-r</code> redo</span>"
        : "<span>Standard mode: <code>Tab</code> 4 spaces · <code>Shift-Tab</code> dedent · Auto-saved locally</span>";
    }
  }

  function toggleVimMode() {
    vimEnabled = !vimEnabled;
    saveRaw(STORAGE_KEYS.vimEnabled, String(vimEnabled));
    if (editor) {
      editor.setOption("keyMap", vimEnabled ? "vim" : "default");
      updateModeBadge(vimEnabled ? "normal" : "standard");
      editor.focus();
    }
    syncEditorToggles();
    flashNvimMessage(vimEnabled ? "Vim keymap enabled" : "Standard keymap enabled");
  }

  function setRelativeNumbers(enabled) {
    relativeNumbers = enabled;
    saveRaw(STORAGE_KEYS.relativeNumbers, String(relativeNumbers));
    syncEditorToggles();
    refreshLineNumbers();
    flashNvimMessage(relativeNumbers ? "relativenumber on" : "relativenumber off");
  }

  function initNeovimEditor() {
    if (typeof window.CodeMirror === "undefined" || !editorTextarea) {
      return;
    }

    let savedCode = loadRaw(STORAGE_KEYS.code, "");
    if (!savedCode || savedCode.trim() === PREVIOUS_DEFAULT_TEMPLATE.trim()) {
      savedCode = DEFAULT_PYTHON_TEMPLATE;
      saveRaw(STORAGE_KEYS.code, savedCode);
    }

    editor = window.CodeMirror.fromTextArea(editorTextarea, {
      mode: "python",
      keyMap: vimEnabled ? "vim" : "default",
      lineNumbers: true,
      styleActiveLine: true,
      matchBrackets: true,
      autoCloseBrackets: true,
      indentUnit: 4,
      tabSize: 4,
      indentWithTabs: false,
      smartIndent: true,
      lineWrapping: false,
      extraKeys: {
        Tab: (cm) => {
          if (cm.somethingSelected()) {
            cm.indentSelection("add");
          } else {
            cm.replaceSelection("    ", "end");
          }
        },
        "Shift-Tab": (cm) => {
          cm.indentSelection("subtract");
        },
      },
    });

    editor.setValue(savedCode);

    if (window.CodeMirror.Vim) {
      window.CodeMirror.Vim.defineEx("write", "w", () => {
        saveRaw(STORAGE_KEYS.code, editor.getValue());
        saveDotEl.textContent = "saved";
        flashNvimMessage('"solution.py" written');
      });

      window.CodeMirror.Vim.defineEx("template", "template", () => {
        editor.setValue(DEFAULT_PYTHON_TEMPLATE);
        saveRaw(STORAGE_KEYS.code, DEFAULT_PYTHON_TEMPLATE);
        flashNvimMessage("Template loaded");
      });

      window.CodeMirror.Vim.defineEx("clear", "clear", () => {
        editor.setValue("");
        saveRaw(STORAGE_KEYS.code, "");
        flashNvimMessage("Buffer cleared");
      });

      window.CodeMirror.Vim.defineEx("set", "set", (_cm, params) => {
        const arg = (params.args && params.args[0]) || "";
        if (arg === "rnu" || arg === "relativenumber") {
          setRelativeNumbers(true);
        } else if (arg === "nornu" || arg === "norelativenumber") {
          setRelativeNumbers(false);
        } else {
          flashNvimMessage(`Unsupported :set ${arg}`);
        }
      });
    }

    editor.on("change", () => {
      const value = editor.getValue();
      saveRaw(STORAGE_KEYS.code, value);
      saveDotEl.textContent = "saved";
      updateCursorStatus();
      syncFromEditor(value);
    });

    editor.on("cursorActivity", () => {
      updateCursorStatus();
      if (relativeNumbers) {
        refreshLineNumbers();
      }
    });

    editor.on("vim-mode-change", (event) => {
      let mode = event.mode || "normal";
      if (mode === "visual" && event.subMode) {
        mode = `visual-${event.subMode}`;
      }
      updateModeBadge(mode);
    });

    syncEditorToggles();
    refreshLineNumbers();
    updateCursorStatus();
    updateModeBadge(vimEnabled ? "normal" : "standard");
    syncFromEditor(savedCode);
  }

  // Bind UI Events
  for (const btn of viewButtons) {
    btn.addEventListener("click", () => setView(btn.dataset.viewTarget));
  }

  problemInput.value = loadRaw(STORAGE_KEYS.problem, "");
  problemInput.addEventListener("input", () => {
    saveRaw(STORAGE_KEYS.problem, problemInput.value);
  });

  themeToggleBtn.addEventListener("click", toggleTheme);
  timerToggleBtn.addEventListener("click", toggleTimer);
  timerResetBtn.addEventListener("click", resetTimer);
  resetAllBtn.addEventListener("click", resetProblemSession);
  bannerResetBtn.addEventListener("click", resetProblemSession);

  vimToggleBtn.addEventListener("click", toggleVimMode);
  rnuToggleBtn.addEventListener("click", () => setRelativeNumbers(!relativeNumbers));

  copyBtn.addEventListener("click", async () => {
    if (!editor) return;
    try {
      await navigator.clipboard.writeText(editor.getValue());
      flashNvimMessage("Copied to clipboard");
    } catch {
      flashNvimMessage("Copy failed");
    }
  });

  templateBtn.addEventListener("click", () => {
    if (!editor) return;
    editor.setValue(DEFAULT_PYTHON_TEMPLATE);
    saveRaw(STORAGE_KEYS.code, DEFAULT_PYTHON_TEMPLATE);
    editor.focus();
    flashNvimMessage("Template loaded");
  });

  clearBtn.addEventListener("click", () => {
    if (!editor) return;
    editor.setValue("");
    saveRaw(STORAGE_KEYS.code, "");
    editor.focus();
    flashNvimMessage("Buffer cleared");
  });

  syncThemeIcons();
  renderTimer();
  renderChecklist();
  initNeovimEditor();
  setView(loadRaw(STORAGE_KEYS.view, "split"));
})();
