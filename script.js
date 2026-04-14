const STORAGE_KEY = "ai-career-clarity-prompt";
const ATTACHMENT_STORAGE_KEY = "ai-career-clarity-attachments";
const DEFAULT_PROMPT = "Cybersecurity student, no internship experience yet.";
const analysisState = {
  prompt: "",
  analysis: null,
  quizSession: null,
  quizUi: null
};

document.addEventListener("DOMContentLoaded", () => {
  if (document.body.classList.contains("landing-page")) {
    setupLandingPage();
  }

  if (document.body.classList.contains("analysis-page")) {
    setupAnalysisPage();
  }
});

function setupLandingPage() {
  const form = document.querySelector("#landingForm");
  const input = document.querySelector("#careerPrompt");
  const uploadTrigger = document.querySelector("#uploadTrigger");
  const fileInput = document.querySelector("#careerFiles");
  const attachmentContainer = document.querySelector("#landingAttachments");

  if (!form || !input || !uploadTrigger || !fileInput || !attachmentContainer) {
    return;
  }

  localStorage.removeItem(STORAGE_KEY);
  saveAttachments([]);

  let attachments = [];
  input.value = "";
  renderLandingAttachments(attachmentContainer, attachments);

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    navigateToAnalysis(input.value, attachments);
  });

  uploadTrigger.addEventListener("click", () => {
    fileInput.click();
  });

  fileInput.addEventListener("change", () => {
    attachments = [
      ...attachments,
      ...Array.from(fileInput.files || []).map(createAttachmentRecord)
    ];

    attachments = dedupeAttachments(attachments);
    saveAttachments(attachments);
    renderLandingAttachments(attachmentContainer, attachments);
    fileInput.value = "";
    input.focus();
  });

  attachmentContainer.addEventListener("click", (event) => {
    const target = event.target;

    if (!(target instanceof HTMLElement)) {
      return;
    }

    const removeButton = target.closest("[data-remove-attachment]");
    if (!removeButton) {
      return;
    }

    attachments = attachments.filter((attachment) => attachment.id !== removeButton.getAttribute("data-remove-attachment"));
    saveAttachments(attachments);
    renderLandingAttachments(attachmentContainer, attachments);
  });

  document.querySelectorAll(".landing-chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      navigateToAnalysis(chip.dataset.sample || DEFAULT_PROMPT, attachments);
    });
  });
}

function setupAnalysisPage() {
  const form = document.querySelector("#analysisForm");
  const input = document.querySelector("#analysisPrompt");
  const initialPrompt = readPromptFromUrl() || localStorage.getItem(STORAGE_KEY) || DEFAULT_PROMPT;

  if (!form || !input) {
    return;
  }

  setupQuizModal();
  input.value = initialPrompt;
  void runAnalysis(initialPrompt, false);

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const prompt = (input.value || "").trim() || DEFAULT_PROMPT;
    void runAnalysis(prompt, true);
  });
}

function readPromptFromUrl() {
  const params = new URLSearchParams(window.location.search);
  return params.get("prompt") || "";
}

async function runAnalysis(prompt, updateUrl) {
  const cleanPrompt = prompt.trim() || DEFAULT_PROMPT;
  localStorage.setItem(STORAGE_KEY, cleanPrompt);
  const analysisPrompt = buildPromptForAnalysis(cleanPrompt);

  if (updateUrl) {
    window.history.replaceState({}, "", `analysis.html?prompt=${encodeURIComponent(cleanPrompt)}`);
  }

  setLoadingState(cleanPrompt);

  try {
    const response = await fetch("/api/analyze", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ prompt: analysisPrompt })
    });

    if (!response.ok) {
      throw new Error(`Analysis request failed with status ${response.status}`);
    }

    const analysis = await response.json();
    renderAnalysis(cleanPrompt, analysis);
  } catch (error) {
    renderError(cleanPrompt, error instanceof Error ? error.message : "Unable to load analysis.");
  }
}

function navigateToAnalysis(rawPrompt, attachments) {
  const cleanPrompt = (rawPrompt || "").trim() || DEFAULT_PROMPT;
  localStorage.setItem(STORAGE_KEY, cleanPrompt);
  saveAttachments(attachments);
  window.location.href = `analysis.html?prompt=${encodeURIComponent(cleanPrompt)}`;
}

function loadStoredAttachments() {
  try {
    const raw = window.sessionStorage.getItem(ATTACHMENT_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch (error) {
    return [];
  }
}

function saveAttachments(attachments) {
  window.sessionStorage.setItem(ATTACHMENT_STORAGE_KEY, JSON.stringify(Array.isArray(attachments) ? attachments : []));
}

function createAttachmentRecord(file) {
  return {
    id: `${file.name}-${file.lastModified}-${file.size}`,
    name: file.name,
    kind: describeAttachmentKind(file)
  };
}

function dedupeAttachments(attachments) {
  const seen = new Set();
  return attachments.filter((attachment) => {
    if (seen.has(attachment.id)) {
      return false;
    }

    seen.add(attachment.id);
    return true;
  });
}

function describeAttachmentKind(file) {
  const extension = file.name.split(".").pop()?.toLowerCase() || "";

  if (file.type.startsWith("image/") || ["png", "jpg", "jpeg", "gif", "webp"].includes(extension)) {
    return "image";
  }

  if (extension === "pdf") {
    return "pdf";
  }

  if (["doc", "docx", "txt", "md", "rtf"].includes(extension)) {
    return "document";
  }

  if (["csv", "xls", "xlsx", "json"].includes(extension)) {
    return "data";
  }

  return "file";
}

function renderLandingAttachments(container, attachments) {
  if (!attachments.length) {
    container.innerHTML = "";
    return;
  }

  container.innerHTML = attachments
    .map((attachment) => `
      <div class="attachment-chip">
        <strong>${escapeHtml(attachment.name)}</strong>
        <span class="attachment-kind">${escapeHtml(attachment.kind)}</span>
        <button type="button" class="attachment-remove" data-remove-attachment="${escapeHtml(attachment.id)}" aria-label="Remove ${escapeHtml(attachment.name)}">x</button>
      </div>
    `)
    .join("");
}

function buildPromptForAnalysis(prompt) {
  const attachments = loadStoredAttachments();

  if (!attachments.length) {
    return prompt;
  }

  const attachmentSummary = attachments
    .map((attachment) => `- ${attachment.name} (${attachment.kind})`)
    .join("\n");

  return `${prompt}\n\nUploaded files:\n${attachmentSummary}`;
}

function setupQuizModal() {
  const button = document.querySelector("#careerQuizButton");
  const modal = document.querySelector("#careerQuizModal");
  const content = document.querySelector("#quizContent");
  const progress = document.querySelector("#quizProgress");
  const nextButton = document.querySelector("#quizNextButton");
  const closeButton = document.querySelector("#quizCloseButton");
  const title = document.querySelector("#quizModalTitle");

  if (!button || !modal || !content || !progress || !nextButton || !closeButton || !title) {
    return;
  }

  analysisState.quizUi = { button, modal, content, progress, nextButton, closeButton, title };
  setQuizAvailability(false);

  button.addEventListener("click", () => {
    if (!analysisState.analysis) {
      return;
    }

    if (!analysisState.quizSession || analysisState.quizSession.prompt !== analysisState.prompt) {
      analysisState.quizSession = createQuizSession(analysisState.prompt, analysisState.analysis);
    }

    openCareerQuizModal();
    renderQuizView();
  });

  closeButton.addEventListener("click", closeCareerQuizModal);
  nextButton.addEventListener("click", moveToNextQuizStep);

  modal.addEventListener("click", (event) => {
    const target = event.target;

    if (!(target instanceof HTMLElement)) {
      return;
    }

    if (target.closest("[data-quiz-close]")) {
      closeCareerQuizModal();
      return;
    }

    const optionButton = target.closest("[data-quiz-option]");
    if (optionButton) {
      submitQuizAnswer(optionButton.getAttribute("data-quiz-option") || "");
      return;
    }

    const retakeButton = target.closest("[data-quiz-retake]");
    if (retakeButton) {
      analysisState.quizSession = createQuizSession(analysisState.prompt, analysisState.analysis);
      renderQuizView();
    }
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && analysisState.quizUi && !analysisState.quizUi.modal.hidden) {
      closeCareerQuizModal();
    }
  });
}

function setQuizAvailability(enabled) {
  if (!analysisState.quizUi?.button) {
    return;
  }

  analysisState.quizUi.button.disabled = !enabled;
}

function resetQuizState() {
  analysisState.quizSession = null;
  closeCareerQuizModal();
}

function openCareerQuizModal() {
  if (!analysisState.quizUi) {
    return;
  }

  analysisState.quizUi.modal.hidden = false;
  document.body.classList.add("modal-open");
}

function closeCareerQuizModal() {
  if (!analysisState.quizUi) {
    return;
  }

  analysisState.quizUi.modal.hidden = true;
  document.body.classList.remove("modal-open");
}

function createQuizSession(prompt, analysis) {
  const focusRole = pickFocusRole(prompt, analysis);
  const questions = buildQuizQuestions(analysis, focusRole);

  return {
    prompt,
    focusRole,
    questions,
    currentIndex: 0,
    score: 0,
    answered: false,
    selectedOptionId: "",
    completed: false
  };
}

function pickFocusRole(prompt, analysis) {
  const roles = Array.isArray(analysis?.jobs) ? [...analysis.jobs] : [];
  const text = (prompt || "").toLowerCase();

  const explicitRole = roles.find((role) => roleMatchesPrompt(role, text));
  if (explicitRole) {
    return explicitRole;
  }

  return roles.sort((left, right) => rolePriority(right) - rolePriority(left))[0] || {
    title: "Recommended role",
    field: analysis?.insights?.sector_focus || "Career pathway",
    why_fit: analysis?.summary || "This role aligns well with the current profile.",
    next_step: analysis?.insights?.best_next_move || "Build one small proof-of-skill project."
  };
}

function roleMatchesPrompt(role, promptText) {
  const title = (role?.title || "").toLowerCase();
  if (!title) {
    return false;
  }

  if (promptText.includes(title)) {
    return true;
  }

  return title
    .split(/\s+/)
    .filter((word) => word.length > 4)
    .some((word) => promptText.includes(word));
}

function rolePriority(role) {
  return (Number(role?.fit_score) || 0) * 1.2 - (Number(role?.ai_takeover_score) || 0) * 0.45;
}

function buildQuizQuestions(analysis, focusRole) {
  const roles = Array.isArray(analysis?.jobs) ? [...analysis.jobs] : [];
  const courses = Array.isArray(analysis?.courses) ? [...analysis.courses] : [];
  const axes = Array.isArray(analysis?.radar_axes) ? [...analysis.radar_axes] : [];
  const sortedRoles = [...roles].sort((left, right) => rolePriority(right) - rolePriority(left));
  const highestRiskRole = [...roles].sort((left, right) => (right.ai_takeover_score || 0) - (left.ai_takeover_score || 0))[0] || focusRole;
  const strongestAxis = [...axes].sort((left, right) => (right.fit_score || 0) - (left.fit_score || 0))[0] || { label: "Core strength", fit_score: 0 };
  const recommendedCourse = pickRecommendedCourse(courses);

  return [
    createQuizQuestion(
      `Which role is the strongest current fit for this profile?`,
      focusRole.title,
      sortedRoles.map((role) => role.title),
      `${focusRole.title} is the strongest fit because ${focusRole.why_fit}`,
      0
    ),
    createQuizQuestion(
      `Which field best describes what ${focusRole.title} is about?`,
      focusRole.field,
      roles.map((role) => role.field),
      `${focusRole.title} sits in ${focusRole.field}, which is the main career lane this prompt is leaning toward.`,
      1,
      [
        "General operations",
        "Routine admin support",
        "Client-facing sales only"
      ]
    ),
    createQuizQuestion(
      `What is the best next step for someone targeting ${focusRole.title}?`,
      focusRole.next_step,
      sortedRoles.map((role) => role.next_step),
      `The analysis recommends this next step because it prepares the profile directly for ${focusRole.title}.`,
      2
    ),
    createQuizQuestion(
      `Which learning option best supports this pathway right now?`,
      recommendedCourse.name,
      courses.map((course) => course.name),
      `${recommendedCourse.name} is the strongest support option here because ${recommendedCourse.reason}`,
      3,
      [
        "General productivity workshop",
        "Unrelated communication bootcamp",
        "Basic office admin course"
      ]
    ),
    createQuizQuestion(
      `Which area or role in this analysis faces the highest AI pressure?`,
      highestRiskRole.title,
      roles.map((role) => role.title),
      `${highestRiskRole.title} has the highest AI takeover score in this result, so it should be treated more carefully or used as a stepping-stone.`,
      4,
      [
        strongestAxis.label,
        focusRole.field,
        "No role has AI pressure"
      ]
    )
  ].slice(0, 5);
}

function pickRecommendedCourse(courses) {
  return courses[0] || {
    name: "Practical role-readiness course",
    reason: "It helps build the next skill signal this profile needs."
  };
}

function createQuizQuestion(prompt, correctText, sourceOptions, explanation, questionIndex, fallbackDistractors = []) {
  const uniqueOptions = [];

  [correctText, ...sourceOptions, ...fallbackDistractors].forEach((optionText) => {
    if (!optionText || uniqueOptions.includes(optionText)) {
      return;
    }

    uniqueOptions.push(optionText);
  });

  const selectedOptions = uniqueOptions.slice(0, 3);
  const paddedOptions = selectedOptions.length >= 3
    ? selectedOptions
    : [...selectedOptions, ...fallbackDistractors.filter((item) => !selectedOptions.includes(item))].slice(0, 3);

  const options = rotateOptions(
    paddedOptions.map((optionText, index) => ({
      id: `q${questionIndex}-o${index}`,
      text: optionText,
      isCorrect: optionText === correctText
    })),
    questionIndex % 3
  );

  return {
    prompt,
    explanation,
    options
  };
}

function rotateOptions(options, shiftCount) {
  if (!options.length) {
    return options;
  }

  const shift = shiftCount % options.length;
  return options.slice(shift).concat(options.slice(0, shift));
}

function renderQuizView() {
  if (!analysisState.quizUi || !analysisState.quizSession) {
    return;
  }

  if (analysisState.quizSession.completed) {
    renderQuizResults();
    return;
  }

  const session = analysisState.quizSession;
  const question = session.questions[session.currentIndex];
  const selectedOption = question.options.find((option) => option.id === session.selectedOptionId);
  const isCorrect = Boolean(selectedOption?.isCorrect);

  analysisState.quizUi.title.textContent = `Learn about ${session.focusRole.title}`;
  analysisState.quizUi.progress.textContent = `Question ${session.currentIndex + 1} of ${session.questions.length}`;
  analysisState.quizUi.nextButton.hidden = false;
  analysisState.quizUi.nextButton.disabled = !session.answered;
  analysisState.quizUi.nextButton.textContent = session.currentIndex === session.questions.length - 1 ? "See results" : "Next question";

  analysisState.quizUi.content.innerHTML = `
    <div class="quiz-focus-role"><span>Focus role</span><strong>${escapeHtml(session.focusRole.title)}</strong></div>
    <h3 class="quiz-question">${escapeHtml(question.prompt)}</h3>
    <p class="quiz-helper">Choose one option. After you answer, we will show the correct answer before moving on.</p>
    <div class="quiz-options">
      ${question.options.map((option, index) => `
        <button
          type="button"
          class="quiz-option${session.answered ? getQuizOptionState(option, session.selectedOptionId) : ""}"
          data-quiz-option="${escapeHtml(option.id)}"
          ${session.answered ? "disabled" : ""}
        >
          <span class="quiz-option-index">${String.fromCharCode(65 + index)}</span>
          <span>${escapeHtml(option.text)}</span>
        </button>
      `).join("")}
    </div>
    ${session.answered ? `
      <div class="quiz-feedback ${isCorrect ? "quiz-feedback-correct" : "quiz-feedback-wrong"}">
        <strong>${isCorrect ? "Correct" : "Not quite"}</strong>
        <p>${escapeHtml(question.explanation)}</p>
        <p class="quiz-answer-line">Correct answer: <strong>${escapeHtml(question.options.find((option) => option.isCorrect)?.text || "")}</strong></p>
      </div>
    ` : ""}
  `;
}

function getQuizOptionState(option, selectedOptionId) {
  if (option.isCorrect) {
    return " is-correct";
  }

  if (option.id === selectedOptionId) {
    return " is-wrong";
  }

  return "";
}

function submitQuizAnswer(optionId) {
  const session = analysisState.quizSession;
  if (!session || session.answered || session.completed) {
    return;
  }

  const question = session.questions[session.currentIndex];
  const selectedOption = question.options.find((option) => option.id === optionId);

  if (!selectedOption) {
    return;
  }

  session.selectedOptionId = optionId;
  session.answered = true;

  if (selectedOption.isCorrect) {
    session.score += 1;
  }

  renderQuizView();
}

function moveToNextQuizStep() {
  const session = analysisState.quizSession;
  if (!session || !session.answered) {
    return;
  }

  if (session.currentIndex === session.questions.length - 1) {
    session.completed = true;
    renderQuizView();
    return;
  }

  session.currentIndex += 1;
  session.answered = false;
  session.selectedOptionId = "";
  renderQuizView();
}

function renderQuizResults() {
  if (!analysisState.quizUi || !analysisState.quizSession) {
    return;
  }

  const session = analysisState.quizSession;
  const scoreLine = `${session.score} / ${session.questions.length}`;

  analysisState.quizUi.title.textContent = `${session.focusRole.title} quiz complete`;
  analysisState.quizUi.progress.textContent = "Completed";
  analysisState.quizUi.nextButton.hidden = true;
  analysisState.quizUi.nextButton.disabled = false;
  analysisState.quizUi.content.innerHTML = `
    <div class="quiz-result">
      <p class="panel-label">Congratulations</p>
      <div class="quiz-score">${escapeHtml(scoreLine)}</div>
      <p class="quiz-result-copy">You finished the career quiz for <strong>${escapeHtml(session.focusRole.title)}</strong>. Use this score to see how clearly you understand the role, the pathway into it, and the AI pressure around it.</p>
      <p class="quiz-result-copy">If you want, close this popup and refresh the analysis with a different prompt to generate a new quiz for another role.</p>
      <button type="button" class="quiz-next" data-quiz-retake>Retake quiz</button>
    </div>
  `;
}

function setLoadingState(prompt) {
  const status = document.querySelector("#analysisStatus");
  const title = document.querySelector("#personaTitle");
  const summary = document.querySelector("#resultSummary");
  const preview = document.querySelector("#resultPrompt");
  const insightList = document.querySelector("#insightList");
  const roleList = document.querySelector("#roleList");
  const courseList = document.querySelector("#courseList");

  if (status) {
    status.textContent = "Generating";
  }

  analysisState.prompt = prompt;
  analysisState.analysis = null;
  setQuizAvailability(false);
  resetQuizState();

  if (title) {
    title.textContent = "Personalizing your career view...";
  }

  if (summary) {
    summary.textContent = "Reading the prompt and shaping a sector-specific analysis.";
  }

  if (preview) {
    preview.textContent = prompt;
  }

  resetRadar();

  if (insightList) {
    insightList.innerHTML = "";
  }

  if (roleList) {
    roleList.innerHTML = '<div class="empty-state">Building role suggestions...</div>';
  }

  if (courseList) {
    courseList.innerHTML = '<div class="empty-state">Finding relevant courses...</div>';
  }
}

function renderAnalysis(prompt, analysis) {
  const status = document.querySelector("#analysisStatus");
  const title = document.querySelector("#personaTitle");
  const summary = document.querySelector("#resultSummary");
  const preview = document.querySelector("#resultPrompt");

  if (status) {
    status.textContent = analysis?.meta?.mode === "openai"
      ? `${analysis.meta.model} live`
      : "Fallback demo mode";
  }

  analysisState.prompt = prompt;
  analysisState.analysis = analysis;
  setQuizAvailability(true);
  resetQuizState();

  if (title) {
    title.textContent = analysis.persona_title || "Career Clarity analysis";
  }

  if (summary) {
    summary.textContent = analysis.summary || "A prompt-specific analysis is ready.";
  }

  if (preview) {
    preview.textContent = prompt;
  }

  renderInsights(analysis.insights || {});
  renderRadar(Array.isArray(analysis.radar_axes) ? analysis.radar_axes : []);
  renderRoles(Array.isArray(analysis.jobs) ? analysis.jobs : []);
  renderCourses(Array.isArray(analysis.courses) ? analysis.courses : []);
}

function renderInsights(insights) {
  const container = document.querySelector("#insightList");
  if (!container) {
    return;
  }

  const items = [
    { label: "Sector", value: insights.sector_focus || "General career path" },
    { label: "Strength", value: insights.top_strength || "Profile fit is being assessed" },
    { label: "Gap", value: insights.biggest_gap || "More prompt detail can sharpen this" },
    { label: "Next move", value: insights.best_next_move || "Focus on one role family and build proof quickly" }
  ];

  container.innerHTML = items
    .map(
      (item) => `
        <article class="insight-item">
          <span>${item.label}</span>
          <strong>${item.value}</strong>
        </article>
      `
    )
    .join("");
}

function resetRadar() {
  const grid = document.querySelector("#radarGrid");
  const labels = document.querySelector("#radarLabels");
  const fitShape = document.querySelector("#fitShape");
  const riskShape = document.querySelector("#riskShape");
  const fitDots = document.querySelector("#fitDots");
  const riskDots = document.querySelector("#riskDots");

  if (!grid || !labels || !fitShape || !riskShape || !fitDots || !riskDots) {
    return;
  }

  grid.innerHTML = "";
  labels.innerHTML = "";
  fitDots.innerHTML = "";
  riskDots.innerHTML = "";
  fitShape.removeAttribute("points");
  riskShape.removeAttribute("points");
}

function renderRadar(axes) {
  const chart = document.querySelector("#radarChart");
  const grid = document.querySelector("#radarGrid");
  const labels = document.querySelector("#radarLabels");
  const fitShape = document.querySelector("#fitShape");
  const riskShape = document.querySelector("#riskShape");
  const fitDots = document.querySelector("#fitDots");
  const riskDots = document.querySelector("#riskDots");

  if (!chart || !grid || !labels || !fitShape || !riskShape || !fitDots || !riskDots || !axes.length) {
    return;
  }

  const center = 310;
  const radius = 214;
  const angleStep = (Math.PI * 2) / axes.length;

  grid.innerHTML = "";
  labels.innerHTML = "";
  fitDots.innerHTML = "";
  riskDots.innerHTML = "";

  [0.2, 0.4, 0.6, 0.8, 1].forEach((layer) => {
    const layerPoints = axes.map((_, index) => {
      const angle = -Math.PI / 2 + index * angleStep;
      const x = center + Math.cos(angle) * radius * layer;
      const y = center + Math.sin(angle) * radius * layer;
      return `${x},${y}`;
    });

    const polygon = document.createElementNS("http://www.w3.org/2000/svg", "polygon");
    polygon.setAttribute("points", layerPoints.join(" "));
    polygon.setAttribute("class", "radar-layer");
    grid.appendChild(polygon);
  });

  axes.forEach((axisData, index) => {
    const angle = -Math.PI / 2 + index * angleStep;
    const outerX = center + Math.cos(angle) * radius;
    const outerY = center + Math.sin(angle) * radius;

    const axis = document.createElementNS("http://www.w3.org/2000/svg", "line");
    axis.setAttribute("x1", String(center));
    axis.setAttribute("y1", String(center));
    axis.setAttribute("x2", String(outerX));
    axis.setAttribute("y2", String(outerY));
    axis.setAttribute("class", "radar-axis");
    grid.appendChild(axis);

    const label = document.createElementNS("http://www.w3.org/2000/svg", "text");
    label.setAttribute("x", String(center + Math.cos(angle) * (radius + 52)));
    label.setAttribute("y", String(center + Math.sin(angle) * (radius + 52)));
    label.setAttribute("text-anchor", labelAnchor(angle));
    label.setAttribute("dominant-baseline", "middle");
    label.setAttribute("class", "radar-label");
    label.textContent = axisData.label;
    labels.appendChild(label);
    fitRadarLabel(label, chart);
  });

  const fitPoints = buildRadarPoints(axes, "fit_score", center, radius, angleStep);
  const riskPoints = buildRadarPoints(axes, "ai_takeover_score", center, radius, angleStep);

  fitShape.setAttribute("points", fitPoints.map((point) => `${point.x},${point.y}`).join(" "));
  riskShape.setAttribute("points", riskPoints.map((point) => `${point.x},${point.y}`).join(" "));

  renderDots(fitDots, fitPoints, "fit-dot");
  renderDots(riskDots, riskPoints, "risk-dot");
}

function fitRadarLabel(label, chart) {
  const viewBox = chart.viewBox?.baseVal;

  if (!viewBox) {
    return;
  }

  const minX = viewBox.x + 16;
  const minY = viewBox.y + 16;
  const maxX = viewBox.x + viewBox.width - 16;
  const maxY = viewBox.y + viewBox.height - 16;

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const box = label.getBBox();
    let nextX = Number(label.getAttribute("x") || 0);
    let nextY = Number(label.getAttribute("y") || 0);

    if (box.x < minX) {
      nextX += minX - box.x;
    }

    if (box.x + box.width > maxX) {
      nextX -= (box.x + box.width) - maxX;
    }

    if (box.y < minY) {
      nextY += minY - box.y;
    }

    if (box.y + box.height > maxY) {
      nextY -= (box.y + box.height) - maxY;
    }

    const currentX = Number(label.getAttribute("x") || 0);
    const currentY = Number(label.getAttribute("y") || 0);

    if (nextX === currentX && nextY === currentY) {
      break;
    }

    label.setAttribute("x", String(nextX));
    label.setAttribute("y", String(nextY));
  }
}

function buildRadarPoints(data, key, center, radius, angleStep) {
  return data.map((item, index) => {
    const angle = -Math.PI / 2 + index * angleStep;
    const scaledRadius = radius * (clamp(item[key] ?? 0, 0, 100) / 100);

    return {
      x: center + Math.cos(angle) * scaledRadius,
      y: center + Math.sin(angle) * scaledRadius
    };
  });
}

function renderDots(group, points, className) {
  points.forEach((point) => {
    const dot = document.createElementNS("http://www.w3.org/2000/svg", "circle");
    dot.setAttribute("cx", String(point.x));
    dot.setAttribute("cy", String(point.y));
    dot.setAttribute("r", "6");
    dot.setAttribute("class", className);
    group.appendChild(dot);
  });
}

function renderRoles(roles) {
  const container = document.querySelector("#roleList");
  if (!container) {
    return;
  }

  if (!roles.length) {
    container.innerHTML = '<div class="empty-state">No role matches were returned.</div>';
    return;
  }

  container.innerHTML = roles
    .map((role) => {
      const statusTone = role.fit_score >= role.ai_takeover_score ? "yellow" : "red";
      const statusText = role.fit_score >= role.ai_takeover_score ? "Good target" : "Higher AI pressure";

      return `
        <article class="role-item">
          <div class="role-top">
            <div class="role-title-wrap">
              <strong>${role.title}</strong>
              <div class="role-field">${role.field}</div>
            </div>
            <span class="role-tag role-tag-${statusTone}">${statusText}</span>
          </div>

          <p class="role-why">${role.why_fit}</p>

          <div class="meter-stack">
            <div class="meter meter-fit">
              <span class="meter-label">Fit</span>
              <div class="meter-track"><span class="meter-fill" style="width:${clamp(role.fit_score, 0, 100)}%;"></span></div>
              <span class="meter-value">${clamp(role.fit_score, 0, 100)}</span>
            </div>
            <div class="meter meter-risk">
              <span class="meter-label">AI</span>
              <div class="meter-track"><span class="meter-fill" style="width:${clamp(role.ai_takeover_score, 0, 100)}%;"></span></div>
              <span class="meter-value">${clamp(role.ai_takeover_score, 0, 100)}</span>
            </div>
          </div>

          <p class="role-next">${role.next_step}</p>
        </article>
      `;
    })
    .join("");
}

function renderCourses(courses) {
  const container = document.querySelector("#courseList");
  if (!container) {
    return;
  }

  if (!courses.length) {
    container.innerHTML = '<div class="empty-state">No course suggestions were returned.</div>';
    return;
  }

  container.innerHTML = courses
    .map(
      (course) => `
        <article class="course-item">
          <strong>${course.name}</strong>
          <span class="course-provider">${course.provider}</span>
          <p class="course-reason">${course.reason}</p>
        </article>
      `
    )
    .join("");
}

function renderError(prompt, message) {
  const status = document.querySelector("#analysisStatus");
  const title = document.querySelector("#personaTitle");
  const summary = document.querySelector("#resultSummary");
  const preview = document.querySelector("#resultPrompt");
  const roleList = document.querySelector("#roleList");
  const courseList = document.querySelector("#courseList");
  const insightList = document.querySelector("#insightList");

  if (status) {
    status.textContent = "Connection issue";
  }

  analysisState.prompt = prompt;
  analysisState.analysis = null;
  setQuizAvailability(false);
  resetQuizState();

  if (title) {
    title.textContent = "We couldn’t generate the analysis yet.";
  }

  if (summary) {
    summary.textContent = "Start the local server and add an OpenAI API key to enable live GPT analysis.";
  }

  if (preview) {
    preview.textContent = prompt;
  }

  resetRadar();

  if (insightList) {
    insightList.innerHTML = `<article class="insight-item insight-item-error"><span>Status</span><strong>${message}</strong></article>`;
  }

  if (roleList) {
    roleList.innerHTML = '<div class="empty-state">No live role data available.</div>';
  }

  if (courseList) {
    courseList.innerHTML = '<div class="empty-state">No live course data available.</div>';
  }
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function clamp(value, min, max) {
  return Math.min(Math.max(Number(value) || 0, min), max);
}

function labelAnchor(angle) {
  const cosine = Math.cos(angle);

  if (cosine > 0.35) {
    return "start";
  }

  if (cosine < -0.35) {
    return "end";
  }

  return "middle";
}
