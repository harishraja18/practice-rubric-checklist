(function () {
  let vimMappingsRegistered = false;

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
      // Ignore storage quota or privacy mode restrictions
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

  function initTheme(opts) {
    const storageKey = (opts && opts.storageKey) || "rubric_theme";
    const toggleBtn = opts && opts.toggleBtn;
    const sunIcon = opts && opts.sunIcon;
    const moonIcon = opts && opts.moonIcon;

    function syncIcons() {
      const theme = document.documentElement.getAttribute("data-theme") || "light";
      const isDark = theme === "dark";
      if (sunIcon) sunIcon.toggleAttribute("hidden", !isDark);
      if (moonIcon) moonIcon.toggleAttribute("hidden", isDark);
    }

    function toggle() {
      const current = document.documentElement.getAttribute("data-theme") || "light";
      const next = current === "dark" ? "light" : "dark";
      document.documentElement.setAttribute("data-theme", next);
      saveRaw(storageKey, next);
      syncIcons();
    }

    if (toggleBtn) {
      toggleBtn.addEventListener("click", toggle);
    }
    syncIcons();

    return { syncIcons, toggle };
  }

  function formatTime(totalSeconds) {
    const mins = Math.floor(totalSeconds / 60);
    const secs = totalSeconds % 60;
    return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }

  function createTimer(opts) {
    const storageKey = opts.storageKey;
    const displayEl = opts.displayEl;
    const toggleBtn = opts.toggleBtn;
    const resetBtn = opts.resetBtn;
    const playIcon = opts.playIcon;
    const pauseIcon = opts.pauseIcon;

    let seconds = Number(loadRaw(storageKey, "0")) || 0;
    let intervalId = null;

    function render() {
      if (displayEl) {
        displayEl.textContent = formatTime(seconds);
      }
      const running = intervalId !== null;
      if (playIcon) playIcon.toggleAttribute("hidden", running);
      if (pauseIcon) pauseIcon.toggleAttribute("hidden", !running);
    }

    function toggle() {
      if (intervalId !== null) {
        clearInterval(intervalId);
        intervalId = null;
      } else {
        intervalId = setInterval(() => {
          seconds += 1;
          saveRaw(storageKey, String(seconds));
          render();
        }, 1000);
      }
      render();
    }

    function reset() {
      if (intervalId !== null) {
        clearInterval(intervalId);
        intervalId = null;
      }
      seconds = 0;
      saveRaw(storageKey, "0");
      render();
    }

    if (toggleBtn) toggleBtn.addEventListener("click", toggle);
    if (resetBtn) resetBtn.addEventListener("click", reset);
    render();

    return { render, toggle, reset };
  }

  function ensureVimMappings() {
    if (vimMappingsRegistered || !window.CodeMirror || !window.CodeMirror.Vim) {
      return;
    }
    const Vim = window.CodeMirror.Vim;
    if (typeof Vim.setOption === "function") {
      Vim.setOption("insertModeEscKeysTimeout", 300);
    }
    if (typeof Vim.map === "function") {
      Vim.map("jk", "<Esc>", "insert");
    }
    vimMappingsRegistered = true;
  }

  function createNeovimEditor(opts) {
    const textarea = opts.textarea;
    if (typeof window.CodeMirror === "undefined" || !textarea) {
      return null;
    }

    const storageKeys = opts.storageKeys;
    const defaultTemplate = opts.defaultTemplate || "";
    const previousTemplates = opts.previousTemplates || [];
    const fileName = opts.fileName || "solution.py";
    const onChangeCallback = opts.onChange;
    const onRunCallback = opts.onRun;

    const vimToggleBtn = opts.vimToggleBtn;
    const rnuToggleBtn = opts.rnuToggleBtn;
    const copyBtn = opts.copyBtn;
    const templateBtn = opts.templateBtn;
    const clearBtn = opts.clearBtn;
    const saveDotEl = opts.saveDotEl;
    const modeBadgeEl = opts.modeBadgeEl;
    const msgEl = opts.msgEl;
    const cursorPosEl = opts.cursorPosEl;
    const scrollPctEl = opts.scrollPctEl;
    const hintsEl = opts.hintsEl;

    let vimEnabled = loadRaw(storageKeys.vimEnabled, "true") !== "false";
    let relativeNumbers = loadRaw(storageKeys.relativeNumbers, "true") !== "false";
    let msgTimeout = null;

    ensureVimMappings();

    let savedCode = loadRaw(storageKeys.code, "");
    const matchesOldTemplate = previousTemplates.some(
      (tpl) => savedCode.trim() === tpl.trim()
    );
    if (!savedCode || matchesOldTemplate) {
      savedCode = defaultTemplate;
      saveRaw(storageKeys.code, savedCode);
    }

    const extraKeys = {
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
    };

    if (typeof onRunCallback === "function") {
      extraKeys["Ctrl-Enter"] = () => onRunCallback();
      extraKeys["Cmd-Enter"] = () => onRunCallback();
    }

    const editor = window.CodeMirror.fromTextArea(textarea, {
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
      extraKeys,
    });

    editor.setValue(savedCode);

    function flashMessage(text) {
      if (!msgEl) return;
      msgEl.textContent = text;
      if (msgTimeout) {
        clearTimeout(msgTimeout);
      }
      msgTimeout = setTimeout(() => {
        msgEl.textContent = "";
      }, 2400);
    }

    function updateModeBadge(modeRaw) {
      if (!modeBadgeEl) return;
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
      const cursor = editor.getCursor();
      const lineCount = editor.lineCount();
      if (cursorPosEl) {
        cursorPosEl.textContent = `Ln ${cursor.line + 1}, Col ${cursor.ch + 1}`;
      }
      if (scrollPctEl) {
        if (lineCount <= 1 || cursor.line === 0) {
          scrollPctEl.textContent = "Top";
        } else if (cursor.line === lineCount - 1) {
          scrollPctEl.textContent = "Bot";
        } else {
          const pct = Math.round(((cursor.line + 1) / lineCount) * 100);
          scrollPctEl.textContent = `${pct}%`;
        }
      }
    }

    function refreshLineNumbers() {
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

    function syncToggles() {
      if (vimToggleBtn) {
        vimToggleBtn.textContent = vimEnabled ? "Vim: ON" : "Vim: OFF";
        vimToggleBtn.classList.toggle("is-active", vimEnabled);
      }
      if (rnuToggleBtn) {
        rnuToggleBtn.classList.toggle("is-active", relativeNumbers);
      }
      if (hintsEl) {
        const runHint =
          typeof onRunCallback === "function"
            ? " · <code>Ctrl+Enter</code> run"
            : "";
        hintsEl.innerHTML = vimEnabled
          ? `<span>Insert: <code>jk</code> → Esc · Normal: <code>i</code> insert · <code>v</code> visual · <code>/</code> search · <code>gcc</code> comment · <code>:w</code> save · <code>u</code> undo${runHint}</span>`
          : `<span>Standard mode: <code>Tab</code> 4 spaces · <code>Shift-Tab</code> dedent${runHint} · Auto-saved locally</span>`;
      }
    }

    function toggleVimMode() {
      vimEnabled = !vimEnabled;
      saveRaw(storageKeys.vimEnabled, String(vimEnabled));
      editor.setOption("keyMap", vimEnabled ? "vim" : "default");
      updateModeBadge(vimEnabled ? "normal" : "standard");
      editor.focus();
      syncToggles();
      flashMessage(vimEnabled ? "Vim keymap enabled (jk → Esc)" : "Standard keymap enabled");
    }

    function setRelativeNumbers(enabled) {
      relativeNumbers = enabled;
      saveRaw(storageKeys.relativeNumbers, String(relativeNumbers));
      syncToggles();
      refreshLineNumbers();
      flashMessage(relativeNumbers ? "relativenumber on" : "relativenumber off");
    }

    function setCode(value, message) {
      editor.setValue(value);
      saveRaw(storageKeys.code, value);
      if (saveDotEl) saveDotEl.textContent = "saved";
      if (message) flashMessage(message);
    }

    if (window.CodeMirror.Vim) {
      const Vim = window.CodeMirror.Vim;
      Vim.defineEx("write", "w", () => {
        saveRaw(storageKeys.code, editor.getValue());
        if (saveDotEl) saveDotEl.textContent = "saved";
        flashMessage(`"${fileName}" written`);
      });

      Vim.defineEx("template", "template", () => {
        setCode(defaultTemplate, "Template loaded");
      });

      Vim.defineEx("clear", "clear", () => {
        setCode("", "Buffer cleared");
      });

      Vim.defineEx("set", "set", (_cm, params) => {
        const arg = (params.args && params.args[0]) || "";
        if (arg === "rnu" || arg === "relativenumber") {
          setRelativeNumbers(true);
        } else if (arg === "nornu" || arg === "norelativenumber") {
          setRelativeNumbers(false);
        } else {
          flashMessage(`Unsupported :set ${arg}`);
        }
      });

      if (typeof onRunCallback === "function") {
        Vim.defineEx("run", "run", () => {
          onRunCallback();
        });
      }
    }

    editor.on("change", () => {
      const value = editor.getValue();
      saveRaw(storageKeys.code, value);
      if (saveDotEl) saveDotEl.textContent = "saved";
      updateCursorStatus();
      if (typeof onChangeCallback === "function") {
        onChangeCallback(value);
      }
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

    if (vimToggleBtn) vimToggleBtn.addEventListener("click", toggleVimMode);
    if (rnuToggleBtn) {
      rnuToggleBtn.addEventListener("click", () => setRelativeNumbers(!relativeNumbers));
    }
    if (copyBtn) {
      copyBtn.addEventListener("click", async () => {
        try {
          await navigator.clipboard.writeText(editor.getValue());
          flashMessage("Copied to clipboard");
        } catch {
          flashMessage("Copy failed");
        }
      });
    }
    if (templateBtn) {
      templateBtn.addEventListener("click", () => {
        setCode(defaultTemplate, "Template loaded");
        editor.focus();
      });
    }
    if (clearBtn) {
      clearBtn.addEventListener("click", () => {
        setCode("", "Buffer cleared");
        editor.focus();
      });
    }

    syncToggles();
    refreshLineNumbers();
    updateCursorStatus();
    updateModeBadge(vimEnabled ? "normal" : "standard");
    if (typeof onChangeCallback === "function") {
      onChangeCallback(savedCode);
    }

    return {
      editor,
      getCode: () => editor.getValue(),
      setCode,
      flashMessage,
      refresh: () => editor.refresh(),
    };
  }

  window.WorkspaceKit = {
    loadRaw,
    saveRaw,
    loadJson,
    saveJson,
    initTheme,
    createTimer,
    createNeovimEditor,
  };
})();
