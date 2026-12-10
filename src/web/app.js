(function () {
  const {
    loadRaw,
    saveRaw,
    loadJson,
    saveJson,
    initTheme,
    createTimer,
    createNeovimEditor,
  } = window.WorkspaceKit;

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
  const viewButtons = Array.from(document.querySelectorAll("[data-view-target]"));

  let manualOverrides = loadJson(STORAGE_KEYS.manualOverrides, {});
  let autoChecked = {};
  let nvimController = null;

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

  function setView(viewName) {
    const valid = ["split", "checklist", "code"];
    const next = valid.includes(viewName) ? viewName : "split";
    document.body.setAttribute("data-view", next);
    saveRaw(STORAGE_KEYS.view, next);
    for (const btn of viewButtons) {
      btn.classList.toggle("is-active", btn.dataset.viewTarget === next);
    }
    if (nvimController && next !== "checklist") {
      requestAnimationFrame(() => nvimController.refresh());
    }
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

  initTheme({
    storageKey: STORAGE_KEYS.theme,
    toggleBtn: document.getElementById("theme-toggle"),
    sunIcon: document.getElementById("theme-icon-sun"),
    moonIcon: document.getElementById("theme-icon-moon"),
  });

  const timer = createTimer({
    storageKey: STORAGE_KEYS.timerSeconds,
    displayEl: document.getElementById("timer-display"),
    toggleBtn: document.getElementById("timer-toggle"),
    resetBtn: document.getElementById("timer-reset"),
    playIcon: document.getElementById("timer-icon-play"),
    pauseIcon: document.getElementById("timer-icon-pause"),
  });

  function resetProblemSession() {
    manualOverrides = {};
    saveJson(STORAGE_KEYS.manualOverrides, manualOverrides);
    problemInput.value = "";
    saveRaw(STORAGE_KEYS.problem, "");
    timer.reset();

    if (nvimController) {
      nvimController.setCode(DEFAULT_PYTHON_TEMPLATE, "Fresh problem template loaded");
      syncFromEditor(DEFAULT_PYTHON_TEMPLATE);
    } else {
      syncChecklistDOM();
    }
  }

  for (const btn of viewButtons) {
    btn.addEventListener("click", () => setView(btn.dataset.viewTarget));
  }

  problemInput.value = loadRaw(STORAGE_KEYS.problem, "");
  problemInput.addEventListener("input", () => {
    saveRaw(STORAGE_KEYS.problem, problemInput.value);
  });

  resetAllBtn.addEventListener("click", resetProblemSession);
  bannerResetBtn.addEventListener("click", resetProblemSession);

  renderChecklist();

  nvimController = createNeovimEditor({
    textarea: document.getElementById("python-editor"),
    storageKeys: {
      code: STORAGE_KEYS.code,
      vimEnabled: STORAGE_KEYS.vimEnabled,
      relativeNumbers: STORAGE_KEYS.relativeNumbers,
    },
    defaultTemplate: DEFAULT_PYTHON_TEMPLATE,
    previousTemplates: [PREVIOUS_DEFAULT_TEMPLATE],
    fileName: "solution.py",
    vimToggleBtn: document.getElementById("nvim-vim-toggle"),
    rnuToggleBtn: document.getElementById("nvim-rnu-toggle"),
    copyBtn: document.getElementById("nvim-copy"),
    templateBtn: document.getElementById("nvim-template"),
    clearBtn: document.getElementById("nvim-clear"),
    saveDotEl: document.getElementById("nvim-save-dot"),
    modeBadgeEl: document.getElementById("nvim-mode-badge"),
    msgEl: document.getElementById("nvim-msg"),
    cursorPosEl: document.getElementById("nvim-cursor-pos"),
    scrollPctEl: document.getElementById("nvim-scroll-pct"),
    hintsEl: document.getElementById("nvim-hints"),
    onChange: syncFromEditor,
  });

  setView(loadRaw(STORAGE_KEYS.view, "split"));
})();
