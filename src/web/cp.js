(function () {
  const {
    loadRaw,
    saveRaw,
    initTheme,
    createTimer,
    createNeovimEditor,
  } = window.WorkspaceKit;

  const STORAGE_KEYS = {
    theme: "rubric_theme",
    timerSeconds: "cp_timer_seconds_v1",
    view: "cp_view_v1",
    title: "cp_problem_title_v1",
    question: "cp_problem_text_v1",
    stdin: "cp_stdin_v1",
    code: "cp_python_code_v1",
    vimEnabled: "rubric_vim_enabled_v1",
    relativeNumbers: "rubric_rel_numbers_v1",
  };

  const DEFAULT_CP_TEMPLATE = [
    "import sys",
    "from collections import defaultdict, deque",
    "import heapq",
    "",
    "input = sys.stdin.readline",
    "",
    "",
    "def solve() -> None:",
    "    line = input().strip()",
    "    if not line:",
    '        print("Hello, CP!")',
    "        return",
    "    print(line)",
    "",
    "",
    'if __name__ == "__main__":',
    "    solve()",
    "",
  ].join("\n");

  const viewButtons = Array.from(document.querySelectorAll("[data-view-target]"));
  const titleInput = document.getElementById("cp-problem-title");
  const questionTextarea = document.getElementById("cp-problem-text");
  const stdinTextarea = document.getElementById("cp-stdin");
  const outputPre = document.getElementById("cp-output");
  const runStatusEl = document.getElementById("cp-run-status");

  const runBtn = document.getElementById("cp-run-btn");
  const stopBtn = document.getElementById("cp-stop-btn");
  const newProblemBtn = document.getElementById("cp-new-problem");
  const clearQuestionBtn = document.getElementById("cp-clear-question");
  const clearStdinBtn = document.getElementById("cp-clear-stdin");
  const clearOutputBtn = document.getElementById("cp-clear-output");

  let nvimController = null;
  let worker = null;
  let workerReady = false;
  let isRunning = false;
  let runSeq = 0;

  function setView(viewName) {
    const valid = ["split", "code", "problem"];
    const next = valid.includes(viewName) ? viewName : "split";
    document.body.setAttribute("data-view", next);
    saveRaw(STORAGE_KEYS.view, next);
    for (const btn of viewButtons) {
      btn.classList.toggle("is-active", btn.dataset.viewTarget === next);
    }
    if (nvimController && next !== "problem") {
      requestAnimationFrame(() => nvimController.refresh());
    }
  }

  function setRunStatus(text, tone) {
    runStatusEl.textContent = text;
    runStatusEl.className = "cp-run-status";
    if (tone) {
      runStatusEl.classList.add(`is-${tone}`);
    }
  }

  function setRunningState(running) {
    isRunning = running;
    runBtn.disabled = running;
    stopBtn.hidden = !running;
  }

  function showOutput(text, isError, isEmpty) {
    outputPre.textContent = text;
    outputPre.classList.toggle("is-error", Boolean(isError));
    outputPre.classList.toggle("is-empty", Boolean(isEmpty));
  }

  function spawnWorker() {
    if (worker) {
      worker.terminate();
    }
    workerReady = false;
    const workerUrl = window.__CP_WORKER_URL || "cp-worker.js";
    worker = new Worker(workerUrl);

    worker.onmessage = (event) => {
      const msg = event.data || {};
      if (msg.type === "ready") {
        workerReady = true;
        if (!isRunning) {
          setRunStatus("Python ready", "ready");
        }
        return;
      }

      if (msg.type === "init-error") {
        setRunningState(false);
        setRunStatus("Runtime error", "error");
        showOutput(
          `Could not load Python runtime (Pyodide).\nCheck internet connection and try again.\n\n${msg.error}`,
          true,
          false
        );
        return;
      }

      if (msg.type === "running" && msg.id === runSeq) {
        setRunStatus("Running...", "running");
        return;
      }

      if (msg.type === "result" && msg.id === runSeq) {
        setRunningState(false);
        const out = msg.stdout || "";
        const err = msg.stderr || "";
        const combined = out && err ? `${out.replace(/\n$/, "")}\n\n${err}` : out || err;

        if (msg.ok) {
          setRunStatus(`Done · ${msg.elapsedMs} ms`, "ready");
          if (combined) {
            showOutput(combined, false, false);
          } else {
            showOutput("(Program finished with no output)", false, true);
          }
        } else {
          setRunStatus(`Error · ${msg.elapsedMs} ms`, "error");
          showOutput(combined || "Execution failed.", true, false);
        }
      }
    };

    worker.onerror = (err) => {
      setRunningState(false);
      setRunStatus("Worker error", "error");
      showOutput(err && err.message ? err.message : "Worker crashed.", true, false);
    };

    setRunStatus("Loading Python...", "running");
    worker.postMessage({ type: "init" });
  }

  function runCode() {
    if (!nvimController || isRunning) return;
    if (!worker) {
      spawnWorker();
    }

    runSeq += 1;
    setRunningState(true);
    setRunStatus(workerReady ? "Running..." : "Loading Python...", "running");
    showOutput(
      workerReady
        ? "Running main.py..."
        : "Downloading free Pyodide Python runtime (first load only)...",
      false,
      true
    );

    worker.postMessage({
      type: "run",
      id: runSeq,
      code: nvimController.getCode(),
      stdin: stdinTextarea.value,
    });
  }

  function stopExecution() {
    if (!isRunning) return;
    runSeq += 1;
    setRunningState(false);
    spawnWorker();
    setRunStatus("Stopped", "error");
    showOutput("Execution stopped by user.", true, false);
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

  titleInput.value = loadRaw(STORAGE_KEYS.title, "");
  titleInput.addEventListener("input", () => {
    saveRaw(STORAGE_KEYS.title, titleInput.value);
  });

  questionTextarea.value = loadRaw(STORAGE_KEYS.question, "");
  questionTextarea.addEventListener("input", () => {
    saveRaw(STORAGE_KEYS.question, questionTextarea.value);
  });

  stdinTextarea.value = loadRaw(STORAGE_KEYS.stdin, "");
  stdinTextarea.addEventListener("input", () => {
    saveRaw(STORAGE_KEYS.stdin, stdinTextarea.value);
  });

  clearQuestionBtn.addEventListener("click", () => {
    titleInput.value = "";
    questionTextarea.value = "";
    saveRaw(STORAGE_KEYS.title, "");
    saveRaw(STORAGE_KEYS.question, "");
    questionTextarea.focus();
  });

  clearStdinBtn.addEventListener("click", () => {
    stdinTextarea.value = "";
    saveRaw(STORAGE_KEYS.stdin, "");
    stdinTextarea.focus();
  });

  clearOutputBtn.addEventListener("click", () => {
    setRunStatus(workerReady ? "Python ready" : "Ready", workerReady ? "ready" : "");
    showOutput('Click "▶ Run" or press Ctrl+Enter to execute your Python code.', false, true);
  });

  newProblemBtn.addEventListener("click", () => {
    titleInput.value = "";
    questionTextarea.value = "";
    stdinTextarea.value = "";
    saveRaw(STORAGE_KEYS.title, "");
    saveRaw(STORAGE_KEYS.question, "");
    saveRaw(STORAGE_KEYS.stdin, "");
    timer.reset();
    if (nvimController) {
      nvimController.setCode(DEFAULT_CP_TEMPLATE, "Fresh CP template loaded");
    }
    setRunStatus(workerReady ? "Python ready" : "Ready", workerReady ? "ready" : "");
    showOutput('Click "▶ Run" or press Ctrl+Enter to execute your Python code.', false, true);
  });

  for (const btn of viewButtons) {
    btn.addEventListener("click", () => setView(btn.dataset.viewTarget));
  }

  runBtn.addEventListener("click", runCode);
  stopBtn.addEventListener("click", stopExecution);

  nvimController = createNeovimEditor({
    textarea: document.getElementById("cp-editor"),
    storageKeys: {
      code: STORAGE_KEYS.code,
      vimEnabled: STORAGE_KEYS.vimEnabled,
      relativeNumbers: STORAGE_KEYS.relativeNumbers,
    },
    defaultTemplate: DEFAULT_CP_TEMPLATE,
    fileName: "main.py",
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
    onRun: runCode,
  });

  setView(loadRaw(STORAGE_KEYS.view, "split"));
  spawnWorker();
})();
