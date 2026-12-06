(function () {
  const STORAGE_KEYS = {
    checked: "rubric_checked_v1",
    problem: "rubric_problem_v1",
    theme: "rubric_theme",
    timerSeconds: "rubric_timer_seconds_v1",
  };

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

  let checkedState = loadJson(STORAGE_KEYS.checked, {});
  let timerSeconds = Number(loadRaw(STORAGE_KEYS.timerSeconds, "0")) || 0;
  let timerInterval = null;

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

  function createCheckSvg() {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("width", "13");
    svg.setAttribute("height", "13");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "3");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");

    const polyline = document.createElementNS("http://www.w3.org/2000/svg", "polyline");
    polyline.setAttribute("points", "20 6 9 17 4 12");
    svg.appendChild(polyline);
    return svg;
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

      const textWrap = document.createElement("div");
      const title = document.createElement("h2");
      title.className = "phase-title";
      title.textContent = phase.title;

      const desc = document.createElement("p");
      desc.className = "phase-desc";
      desc.textContent = phase.description;

      textWrap.appendChild(title);
      textWrap.appendChild(desc);
      titleGroup.appendChild(numBadge);
      titleGroup.appendChild(textWrap);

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
        const isChecked = Boolean(checkedState[item.id]);
        if (isChecked) {
          li.classList.add("is-checked");
        }

        const label = document.createElement("label");
        label.className = "item-label";

        const checkbox = document.createElement("input");
        checkbox.type = "checkbox";
        checkbox.className = "item-checkbox";
        checkbox.checked = isChecked;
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

        const itemDetail = document.createElement("span");
        itemDetail.className = "item-detail";
        itemDetail.textContent = item.detail;

        body.appendChild(itemTitle);
        body.appendChild(itemDetail);

        label.appendChild(checkbox);
        label.appendChild(customBox);
        label.appendChild(body);
        li.appendChild(label);
        list.appendChild(li);

        checkbox.addEventListener("change", () => {
          checkedState[item.id] = checkbox.checked;
          if (!checkbox.checked) {
            delete checkedState[item.id];
          }
          li.classList.toggle("is-checked", checkbox.checked);
          saveJson(STORAGE_KEYS.checked, checkedState);
          updateProgress();
        });
      }

      card.appendChild(list);
      checklistRoot.appendChild(card);
    }

    updateProgress();
  }

  function updateProgress() {
    let totalItems = 0;
    let totalChecked = 0;

    for (const phase of phases) {
      const phaseTotal = phase.items.length;
      let phaseChecked = 0;

      for (const item of phase.items) {
        totalItems += 1;
        if (checkedState[item.id]) {
          totalChecked += 1;
          phaseChecked += 1;
        }
      }

      const card = checklistRoot.querySelector(`[data-phase-id="${phase.id}"]`);
      const countPill = checklistRoot.querySelector(`[data-count-for="${phase.id}"]`);
      if (countPill) {
        countPill.textContent = `${phaseChecked} / ${phaseTotal}`;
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

  function resetChecklist() {
    checkedState = {};
    saveJson(STORAGE_KEYS.checked, checkedState);
    problemInput.value = "";
    saveRaw(STORAGE_KEYS.problem, "");
    resetTimer();
    renderChecklist();
  }

  // Initialize
  problemInput.value = loadRaw(STORAGE_KEYS.problem, "");
  problemInput.addEventListener("input", () => {
    saveRaw(STORAGE_KEYS.problem, problemInput.value);
  });

  themeToggleBtn.addEventListener("click", toggleTheme);
  timerToggleBtn.addEventListener("click", toggleTimer);
  timerResetBtn.addEventListener("click", resetTimer);
  resetAllBtn.addEventListener("click", resetChecklist);
  bannerResetBtn.addEventListener("click", resetChecklist);

  syncThemeIcons();
  renderTimer();
  renderChecklist();
})();
