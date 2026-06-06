(function () {
  const storageKey = "law-exam-progress-v2";

  const tickets = (window.LAW_TICKETS || []).map((ticket) => ({
    ...ticket,
    title: cleanText(ticket.title),
    summary: cleanText(ticket.summary),
    theory: cleanText(ticket.theory),
  }));

  const ticketById = new Map(tickets.map((ticket) => [ticket.id, ticket]));

  const questions = buildQuestions(tickets);

  function buildQuestions(allTickets) {
    const statementPool = [];
    const generatedQuestions = [];
    let nextId = 1;

    for (const ticket of allTickets) {
      const statements = extractStatements(ticket);
      for (const statement of statements) {
        statementPool.push(statement);
      }
    }

    for (const statement of statementPool) {
      const prompt = statement.section
        ? `Какое утверждение соответствует билету ${statement.ticketId} по разделу «${statement.section}»?`
        : `Какое утверждение соответствует билету ${statement.ticketId}?`;
      const distractors = pickDistractors(statement, statementPool);
      const options = shuffle([statement.text, ...distractors]);
      const correctIndex = options.indexOf(statement.text);
      const explanation = statement.section
        ? `В билете ${statement.ticketId} в разделе «${statement.section}» указано: ${statement.text}`
        : `В билете ${statement.ticketId} указано: ${statement.text}`;

      generatedQuestions.push({
        id: nextId++,
        ticketId: statement.ticketId,
        prompt,
        options,
        correctIndex,
        explanation,
      });
    }

    return generatedQuestions;
  }

  function extractStatements(ticket) {
    const statements = [];
    const lines = ticket.theory
      .split("\n")
      .map((line) => normalizeLine(line))
      .filter(Boolean);

    let section = "";

    for (const line of lines) {
      if (isHeading(line)) {
        section = stripTrailingColon(stripEnumeratedPrefix(line));
        continue;
      }

      if (line.startsWith("Вывод:")) {
        statements.push({
          ticketId: ticket.id,
          section: section || "Вывод",
          text: line,
        });
        continue;
      }

      const sentence = stripEnumeratedPrefix(line);
      if (sentence.length < 18) {
        continue;
      }

      statements.push({
        ticketId: ticket.id,
        section,
        text: sentence,
      });
    }

    return statements;
  }

  function pickDistractors(statement, pool) {
    const local = pool.filter((item) => (
      item.ticketId === statement.ticketId &&
      item.text !== statement.text &&
      item.section !== statement.section
    ));
    const sameTicket = pool.filter((item) => (
      item.ticketId === statement.ticketId &&
      item.text !== statement.text
    ));
    const global = pool.filter((item) => item.ticketId !== statement.ticketId);

    const picked = [];
    pushUniqueTexts(picked, local);
    pushUniqueTexts(picked, sameTicket);
    pushUniqueTexts(picked, global);

    return picked.slice(0, 3);
  }

  function pushUniqueTexts(target, source) {
    for (const item of source) {
      if (target.length >= 3) {
        return;
      }
      if (!target.includes(item.text) && item.text.length > 12) {
        target.push(item.text);
      }
    }
  }

  function normalizeLine(line) {
    return line
      .replace(/\t/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function isHeading(line) {
    if (line.endsWith(":")) {
      return true;
    }

    const plain = stripEnumeratedPrefix(line);
    if (plain.length > 100) {
      return false;
    }

    if (/[.;!?]$/.test(plain)) {
      return false;
    }

    if (plain.includes(" — ")) {
      return false;
    }

    return /^[А-ЯЁA-Z0-9«]/u.test(plain);
  }

  function stripEnumeratedPrefix(line) {
    return line
      .replace(/^[•o]\s*/u, "")
      .replace(/^\d+\.\s*/u, "")
      .trim();
  }

  function stripTrailingColon(line) {
    return line.replace(/:\s*$/u, "").trim();
  }


  const questionsByTicket = new Map();
  for (const question of questions) {
    const list = questionsByTicket.get(question.ticketId) || [];
    list.push(question);
    questionsByTicket.set(question.ticketId, list);
  }

  const state = {
    mode: "exam",
    search: "",
    examOrder: shuffle(questions.map((question) => question.id)),
    examIndex: 0,
    examLocked: false,
    selectedTicketId: tickets[0]?.id || 1,
    ticketIndex: 0,
    ticketLocked: false,
    results: loadProgress(),
  };

  const elements = {
    statTickets: document.getElementById("stat-tickets"),
    statQuestions: document.getElementById("stat-questions"),
    statCorrect: document.getElementById("stat-correct"),
    progressText: document.getElementById("progress-text"),
    progressFill: document.getElementById("progress-fill"),
    modeSwitch: document.getElementById("mode-switch"),
    ticketList: document.getElementById("ticket-list"),
    search: document.getElementById("search"),
    examView: document.getElementById("exam-view"),
    ticketView: document.getElementById("ticket-view"),
    questionMeta: document.getElementById("question-meta"),
    questionTitle: document.getElementById("question-title"),
    options: document.getElementById("options"),
    feedback: document.getElementById("feedback"),
    theory: document.getElementById("theory"),
    theoryText: document.getElementById("theory-text"),
    nextQuestion: document.getElementById("next-question"),
    startRandom: document.getElementById("start-random"),
    restartExam: document.getElementById("restart-exam"),
    ticketMeta: document.getElementById("ticket-meta"),
    ticketTitle: document.getElementById("ticket-title"),
    ticketSummary: document.getElementById("ticket-summary"),
    ticketQuestionMeta: document.getElementById("ticket-question-meta"),
    ticketQuestionTitle: document.getElementById("ticket-question-title"),
    ticketOptions: document.getElementById("ticket-options"),
    ticketFeedback: document.getElementById("ticket-feedback"),
    ticketTheory: document.getElementById("ticket-theory"),
    ticketTheoryText: document.getElementById("ticket-theory-text"),
    nextTicketQuestion: document.getElementById("next-ticket-question"),
    prevTicket: document.getElementById("prev-ticket"),
    nextTicket: document.getElementById("next-ticket"),
    resetTicket: document.getElementById("reset-ticket"),
  };

  bindEvents();
  updateStats();
  renderMode();
  renderTicketList();
  renderExam();
  renderTicketQuiz();

  function bindEvents() {
    elements.modeSwitch.addEventListener("click", (event) => {
      const button = event.target.closest("button[data-mode]");
      if (!button) {
        return;
      }
      state.mode = button.dataset.mode;
      renderMode();
      renderTicketList();
    });

    elements.search.addEventListener("input", (event) => {
      state.search = event.target.value.trim().toLowerCase();
      renderTicketList();
    });

    elements.startRandom.addEventListener("click", () => {
      state.examOrder = shuffle(questions.map((question) => question.id));
      state.examIndex = 0;
      state.examLocked = false;
      renderExam();
      renderTicketList();
    });

    elements.restartExam.addEventListener("click", () => {
      state.results = {};
      state.examIndex = 0;
      state.ticketIndex = 0;
      state.examLocked = false;
      state.ticketLocked = false;
      persistProgress();
      updateStats();
      renderExam();
      renderTicketQuiz();
      renderTicketList();
    });

    elements.nextQuestion.addEventListener("click", () => {
      state.examIndex = (state.examIndex + 1) % state.examOrder.length;
      state.examLocked = false;
      renderExam();
      renderTicketList();
    });

    elements.prevTicket.addEventListener("click", () => {
      moveTicket(-1);
    });

    elements.nextTicket.addEventListener("click", () => {
      moveTicket(1);
    });

    elements.resetTicket.addEventListener("click", () => {
      const ticketQuestions = getSelectedTicketQuestions();
      for (const question of ticketQuestions) {
        delete state.results[question.id];
        delete state.results[`wrong:${question.id}`];
      }
      state.ticketIndex = 0;
      state.ticketLocked = false;
      persistProgress();
      updateStats();
      renderTicketQuiz();
      renderTicketList();
    });

    elements.nextTicketQuestion.addEventListener("click", () => {
      const ticketQuestions = getSelectedTicketQuestions();
      state.ticketIndex = (state.ticketIndex + 1) % ticketQuestions.length;
      state.ticketLocked = false;
      renderTicketQuiz();
      renderTicketList();
    });
  }

  function renderMode() {
    elements.examView.classList.toggle("hidden", state.mode !== "exam");
    elements.ticketView.classList.toggle("hidden", state.mode !== "ticket");
    for (const button of elements.modeSwitch.querySelectorAll("button[data-mode]")) {
      button.classList.toggle("active", button.dataset.mode === state.mode);
    }
    updateStats();
    if (state.mode === "exam") {
      renderExam();
    } else {
      renderTicketQuiz();
    }
  }

  function renderExam() {
    const question = getExamQuestion();
    const ticket = ticketById.get(question.ticketId);
    const answered = typeof state.results[question.id] === "boolean";
    elements.questionMeta.textContent = `Общий режим • Вопрос ${state.examIndex + 1} из ${questions.length} • Билет ${ticket.id}`;
    elements.questionTitle.textContent = question.prompt;
    renderQuestionBlock({
      container: elements.options,
      question,
      answered,
      wrongIndex: findWrongOption(question.id),
      onAnswer: (choice) => {
        storeAnswer(question.id, choice === question.correctIndex, choice);
        state.examLocked = true;
        renderExam();
        renderTicketList();
      },
    });
    renderFeedbackBlock({
      question,
      ticket,
      answered,
      feedbackEl: elements.feedback,
      theoryEl: elements.theory,
      theoryTextEl: elements.theoryText,
      nextButtonEl: elements.nextQuestion,
    });
  }

  function renderTicketQuiz() {
    const ticket = ticketById.get(state.selectedTicketId);
    const ticketQuestions = getSelectedTicketQuestions();
    const question = ticketQuestions[state.ticketIndex] || ticketQuestions[0];
    const answered = question ? typeof state.results[question.id] === "boolean" : false;
    const answeredCount = ticketQuestions.filter((item) => typeof state.results[item.id] === "boolean").length;

    elements.ticketMeta.textContent = `Билет ${ticket.id} • ${answeredCount} из ${ticketQuestions.length} вопросов отвечено`;
    elements.ticketTitle.textContent = ticket.title;
    elements.ticketSummary.innerHTML = `<strong>Тема билета</strong><div class="theory-text">${escapeHtml(ticket.summary)}</div>`;

    if (!question) {
      elements.ticketQuestionMeta.textContent = "Вопросы по билету не найдены";
      elements.ticketQuestionTitle.textContent = "";
      elements.ticketOptions.innerHTML = "";
      elements.ticketFeedback.className = "feedback hidden";
      elements.ticketTheory.classList.add("hidden");
      elements.nextTicketQuestion.classList.add("hidden");
      return;
    }

    elements.ticketQuestionMeta.textContent = `Вопрос ${state.ticketIndex + 1} из ${ticketQuestions.length} по билету ${ticket.id}`;
    elements.ticketQuestionTitle.textContent = question.prompt;

    renderQuestionBlock({
      container: elements.ticketOptions,
      question,
      answered,
      wrongIndex: findWrongOption(question.id),
      onAnswer: (choice) => {
        storeAnswer(question.id, choice === question.correctIndex, choice);
        state.ticketLocked = true;
        renderTicketQuiz();
        renderTicketList();
      },
    });

    renderFeedbackBlock({
      question,
      ticket,
      answered,
      feedbackEl: elements.ticketFeedback,
      theoryEl: elements.ticketTheory,
      theoryTextEl: elements.ticketTheoryText,
      nextButtonEl: elements.nextTicketQuestion,
    });
  }

  function renderQuestionBlock({ container, question, answered, wrongIndex, onAnswer }) {
    container.innerHTML = "";
    question.options.forEach((option, index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "option";
      const label = String.fromCharCode(1040 + index);
      button.innerHTML = `<span class="option-mark">${label}</span><span>${escapeHtml(option)}</span>`;
      if (answered) {
        if (index === question.correctIndex) {
          button.classList.add("correct");
        }
        if (wrongIndex === index) {
          button.classList.add("wrong");
        }
        button.disabled = true;
      } else {
        button.addEventListener("click", () => onAnswer(index));
      }
      container.appendChild(button);
    });
  }

  function renderFeedbackBlock({ question, ticket, answered, feedbackEl, theoryEl, theoryTextEl, nextButtonEl }) {
    if (!answered) {
      feedbackEl.className = "feedback hidden";
      theoryEl.classList.add("hidden");
      nextButtonEl.classList.add("hidden");
      return;
    }

    const wasCorrect = Boolean(state.results[question.id]);
    feedbackEl.className = `feedback ${wasCorrect ? "good" : "bad"}`;
    feedbackEl.innerHTML = wasCorrect
      ? `<strong>Верно.</strong> Ответ соответствует содержанию билета ${ticket.id}.`
      : `<strong>Неверно.</strong> ${escapeHtml(question.explanation)}`;
    theoryEl.classList.remove("hidden");
    theoryTextEl.textContent = ticket.theory;
    nextButtonEl.classList.remove("hidden");
  }

  function renderTicketList() {
    const query = state.search;
    const currentTicketId = state.mode === "ticket" ? state.selectedTicketId : getExamQuestion().ticketId;
    const filtered = tickets.filter((ticket) => {
      if (!query) {
        return true;
      }
      return `${ticket.title} ${ticket.summary} ${ticket.theory}`.toLowerCase().includes(query);
    });

    elements.ticketList.innerHTML = "";
    filtered.forEach((ticket) => {
      const relatedQuestions = questionsByTicket.get(ticket.id) || [];
      const answeredCount = relatedQuestions.filter((item) => typeof state.results[item.id] === "boolean").length;
      const button = document.createElement("button");
      button.type = "button";
      button.className = "ticket-chip";
      button.classList.toggle("active", ticket.id === currentTicketId);
      button.textContent = `Билет ${ticket.id} • ${answeredCount}/${relatedQuestions.length} • ${ticket.title}`;
      button.addEventListener("click", () => {
        state.selectedTicketId = ticket.id;
        state.ticketIndex = 0;
        state.ticketLocked = false;
        if (state.mode === "ticket") {
          renderTicketQuiz();
        } else {
          const firstQuestion = relatedQuestions[0];
          const examPosition = state.examOrder.findIndex((id) => id === firstQuestion?.id);
          if (examPosition >= 0) {
            state.examIndex = examPosition;
            state.examLocked = false;
            renderExam();
          }
        }
        renderTicketList();
      });
      elements.ticketList.appendChild(button);
    });
  }

  function moveTicket(direction) {
    const index = tickets.findIndex((ticket) => ticket.id === state.selectedTicketId);
    const nextIndex = (index + direction + tickets.length) % tickets.length;
    state.selectedTicketId = tickets[nextIndex].id;
    state.ticketIndex = 0;
    state.ticketLocked = false;
    renderTicketQuiz();
    renderTicketList();
  }

  function getExamQuestion() {
    const id = state.examOrder[state.examIndex] || questions[0].id;
    return questions.find((question) => question.id === id) || questions[0];
  }

  function getSelectedTicketQuestions() {
    return questionsByTicket.get(state.selectedTicketId) || [];
  }

  function storeAnswer(questionId, isCorrect, choiceIndex) {
    state.results[questionId] = isCorrect;
    state.results[`wrong:${questionId}`] = isCorrect ? "" : String(choiceIndex);
    persistProgress();
    updateStats();
  }

  function findWrongOption(questionId) {
    const raw = state.results[`wrong:${questionId}`];
    return raw === "" || raw == null ? -1 : Number(raw);
  }

  function updateStats() {
    const answered = questions.filter((question) => typeof state.results[question.id] === "boolean");
    const correct = answered.filter((question) => state.results[question.id]).length;
    const percent = answered.length ? Math.round((correct / answered.length) * 100) : 0;
    const total = state.mode === "ticket" ? getSelectedTicketQuestions().length : questions.length;
    const currentAnswered = state.mode === "ticket"
      ? getSelectedTicketQuestions().filter((question) => typeof state.results[question.id] === "boolean").length
      : answered.length;

    elements.statTickets.textContent = String(tickets.length);
    elements.statQuestions.textContent = String(questions.length);
    elements.statCorrect.textContent = `${percent}%`;
    elements.progressText.textContent = state.mode === "ticket"
      ? `${currentAnswered} из ${total} вопросов по выбранному билету отвечено`
      : `${currentAnswered} из ${total} вопросов общего банка отвечено`;
    elements.progressFill.style.width = `${total ? Math.round((currentAnswered / total) * 100) : 0}%`;
  }

  function loadProgress() {
    try {
      return JSON.parse(localStorage.getItem(storageKey) || "{}");
    } catch {
      return {};
    }
  }

  function persistProgress() {
    localStorage.setItem(storageKey, JSON.stringify(state.results));
  }

  function cleanText(value) {
    return String(value || "")
      .replace(/^Алиса\s*/u, "")
      .replace(/\bru\.wikipedia\.org\*/gu, "")
      .replace(/\b[a-zа-я0-9.-]+\.[a-zа-я]{2,}(?:\s*\+\d+)?/giu, "")
      .replace(/[ \t]+\n/g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .replace(/[ \t]{2,}/g, " ")
      .trim();
  }

  function escapeHtml(value) {
    return String(value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function shuffle(items) {
    const copy = [...items];
    for (let index = copy.length - 1; index > 0; index -= 1) {
      const randomIndex = Math.floor(Math.random() * (index + 1));
      [copy[index], copy[randomIndex]] = [copy[randomIndex], copy[index]];
    }
    return copy;
  }
})();
