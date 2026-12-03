import { RULES, answerTime, drawExam, markExam } from "./exam.mjs";
import { pageLanguage, translator } from "./i18n.mjs";

const language = pageLanguage();
const t = translator(language);
const languagePicker = document.querySelector("#language");

const screen = document.querySelector("#screen");
const category = document.querySelector("#category");
const nav = [...document.querySelectorAll("[data-page]")];
const pageNames = { home: t("home"), study: t("study"), exam: t("exam") };
const partNames = { basic: t("basic"), specialist: t("specialist") };
const escapeMap = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const h = value => String(value).replace(/[&<>"']/g, character => escapeMap[character]);
const load = key => {
  try { return JSON.parse(localStorage.getItem(`prawko-${key}`)); } catch { return null; }
};
const save = (key, value) => {
  try { localStorage.setItem(`prawko-${key}`, JSON.stringify(value)); } catch { /* Storage can be disabled. */ }
};

let catalog;
let page = "home";
let study = null;
let exam = null;
let result = null;
let clock = null;
let progress = null;
let hasPjm = false;

const selectedQuestions = () => catalog.questions.filter(q => q.categories.includes(category.value));
const topicLabel = id => id === "all" ? t("topicAll") : language === "pl" ? catalog.topics[id] : t(id);
const categoryHeading = value => value === "PT" ? t("tramLicence") : t("categoryHeading", { category: value });
const untranslatedNotice = () => {
  const count = catalog.untranslated.filter(q => q.categories.includes(category.value)).length;
  return count ? `<p class="notice">${t("untranslated", { count })}</p>` : "";
};
const categoryLabel = value => value === "PT" ? t("tram") : value;
const choiceLabel = (q, answer) => {
  const text = q.choices.find(([key]) => key === answer)?.[1];
  if (!text) return t("noAnswer");
  return q.kind === "basic" ? text : `${answer}. ${text}`;
};
const button = (text, action, { primary = false, disabled = false, value = "" } = {}) =>
  `<button type="button" class="button${primary ? " primary" : ""}" data-action="${action}"
    data-value="${h(value)}"${disabled ? " disabled" : ""}>${h(text)}</button>`;

function heading(title, description = "") {
  return `<header class="heading"><h1 tabindex="-1">${h(title)}</h1>
    ${description ? `<p class="lead">${h(description)}</p>` : ""}</header>`;
}

function focusTitle() {
  screen.querySelector("h1")?.focus({ preventScroll: true });
  screen.querySelector("h1")?.scrollIntoView({ block: "nearest" });
}

function activeAttempt() {
  return Boolean(exam);
}

function updateNavigation() {
  document.querySelector("#section").textContent = pageNames[page];
  for (const item of nav) {
    if (item.closest("nav")) {
      if (item.dataset.page === page) item.setAttribute("aria-current", "page");
      else item.removeAttribute("aria-current");
    }
    item.disabled = activeAttempt();
  }
  category.disabled = activeAttempt() || !catalog;
  languagePicker.disabled = activeAttempt();
}

function showPage(next) {
  if (!catalog || activeAttempt()) return;
  page = next;
  study = null;
  result = null;
  renderPage();
  focusTitle();
}

function renderPage() {
  updateNavigation();
  if (page === "home") renderHome();
  if (page === "study") renderStudy();
  if (page === "exam") renderExamStart();
}

function renderHome() {
  screen.innerHTML = `<section class="hero">
    <h1 tabindex="-1">${t("theory")}</h1>
    <p>${t("intro")}</p>
  </section>
  <div class="tiles">
    <section class="tile">
      <span class="tile-icon" aria-hidden="true">▤</span>
      <h2>${t("studyTopics")}</h2>
      <p>${t("studySummary")}</p>
      ${button(t("chooseTopic"), "open-study", { primary: true })}
    </section>
    <section class="tile">
      <span class="tile-icon" aria-hidden="true">◷</span>
      <h2>${t("exam")}</h2>
      <p>${t("examSummary")}</p>
      ${button(t("openExam"), "open-exam")}
    </section>
  </div>`;
}

function solved(q) {
  return progress[category.value]?.[q.id] === q.revision;
}

function recordCorrect(q) {
  const byCategory = progress[category.value] ??= {};
  byCategory[q.id] = q.revision;
  save("progress", progress);
}

function renderStudy() {
  const questions = selectedQuestions();
  const available = questions.filter(q => !q.missingMedia);
  const missing = questions.length - available.length;
  const tiles = ["all", ...Object.keys(catalog.topics)]
    .map(id => {
      const matching = id === "all" ? available : available.filter(q => q.topics.includes(id));
      const done = matching.filter(solved).length;
      return { id, name: topicLabel(id), total: matching.length, done };
    }).filter(({ total }) => total);

  screen.innerHTML = `${heading(t("studyTopics"), t("studyIntro"))}
    ${missing ? `<p class="notice">${t("unavailable", { count: missing })}</p>` : ""}
    ${untranslatedNotice()}
    <div class="topics">${tiles.map(({ id, name, total, done }) =>
      `<button type="button" class="topic" data-action="start-study" data-value="${h(id)}">
        <strong>${h(name)}</strong><span>${t("progress", { done, total })}</span>
        <progress class="progress" value="${done}" max="${total}" aria-label="${t("solved")}"></progress>
      </button>`).join("")}</div>`;
}

function startStudy(topic) {
  const questions = selectedQuestions().filter(q => !q.missingMedia && (topic === "all" || q.topics.includes(topic)));
  if (!questions.length) return;
  study = {
    name: topicLabel(topic),
    questions: [...questions.filter(q => !solved(q)), ...questions.filter(solved)],
    index: 0,
    answer: null,
    attempted: 0,
    correct: 0,
  };
  renderStudyQuestion();
}

function mediaNode(media, { controlled = true, eager = false } = {}) {
  const element = document.createElement(media.type === "video" ? "video" : "img");
  element.className = "media";
  if (media.type === "video") {
    element.controls = controlled;
    element.playsInline = true;
    element.muted = !controlled;
    element.preload = eager ? "auto" : "metadata";
    element.disablePictureInPicture = !controlled;
    if (!controlled) element.setAttribute("disableRemotePlayback", "");
  } else {
    element.alt = t("mediaAlt");
    element.decoding = "async";
  }
  element.src = new URL(`media/${encodeURIComponent(media.file)}`, import.meta.url).href;
  return element;
}

function mountMedia(container, media, options = {}) {
  if (!media) return null;
  const preview = options.preview && media.type === "video";
  const element = options.element ?? mediaNode(media, { ...options, eager: options.eager || preview });
  if (preview && catalog.videoPosters) {
    element.poster = new URL(`media/${encodeURIComponent(media.file.replace(/\.mp4$/, ".poster.webp"))}`, import.meta.url).href;
  }
  container.replaceChildren(element);
  const reportError = () => {
    if (container.querySelector(".media-error")) return;
    const status = document.createElement("p");
    status.className = "media-error";
    status.setAttribute("role", "status");
    status.textContent = t("mediaError");
    if (options.controlled !== false) {
      const retry = document.createElement("button");
      retry.type = "button";
      retry.className = "button";
      retry.textContent = t("retry");
      retry.addEventListener("click", () => mountMedia(container, media, options));
      status.append(" ", retry);
    }
    container.append(status);
    options.onError?.();
  };
  element.addEventListener("error", reportError, { once: true });
  if (preview) {
    const previewFrame = document.createElement("div");
    previewFrame.className = "video-preview";
    const play = document.createElement("button");
    play.type = "button";
    play.className = "video-play";
    play.setAttribute("aria-label", t("playVideo"));
    element.controls = false;
    element.tabIndex = -1;
    previewFrame.append(element, play);
    container.append(previewFrame);
    play.addEventListener("click", async () => {
      play.disabled = true;
      previewFrame.querySelector("[role=status]")?.remove();
      try {
        await (options.play ? options.play(element) : element.play());
        const focused = document.activeElement === play;
        play.hidden = true;
        element.controls = options.controlled !== false;
        if (element.controls) element.removeAttribute("tabindex");
        if (focused) (options.playFocus ?? element).focus();
      } catch {
        if (!element.error && previewFrame.isConnected) {
          const message = document.createElement("span");
          message.className = "video-play-error";
          message.setAttribute("role", "status");
          message.textContent = t("videoError");
          previewFrame.append(message);
        }
        play.disabled = false;
      }
    });
  }
  if (element.error || (element instanceof HTMLImageElement && element.complete && !element.naturalWidth)) {
    reportError();
  }
  return element;
}

function pjmMarkup(question) {
  return question.pjm ? `<details class="pjm"><summary>${t("pjmTranslation")}</summary>
    <div data-pjm="${h(question.id)}"></div></details>` : "";
}

function mountPjm(container, question) {
  if (!container || container.childElementCount) return;
  for (const [key, media] of Object.entries(question.pjm ?? {})) {
    const label = document.createElement("p");
    label.textContent = key === "question" ? t("pjmQuestion") : t("pjmAnswer", { answer: key });
    const target = document.createElement("div");
    container.append(label, target);
    mountMedia(target, media);
  }
}

function choicesMarkup(question) {
  return `<div class="answers${question.kind === "basic" ? " binary" : ""}" role="group" aria-label="${t("answers")}">
    ${question.choices.map(([key, text]) => `<button type="button" class="answer" data-action="choose"
     data-value="${h(key)}" aria-pressed="false">
      ${question.kind === "specialist" ? `<span class="letter">${h(key)}</span>` : ""}<span>${h(text)}</span></button>`).join("")}
  </div>`;
}

function paintAnswers(chosen, correct = null) {
  for (const option of screen.querySelectorAll(".answer")) {
    const value = option.dataset.value;
    option.classList.toggle("selected", value === chosen);
    option.setAttribute("aria-pressed", String(value === chosen));
    if (correct !== null) {
      option.disabled = true;
      option.classList.toggle("good", value === correct);
      option.classList.toggle("bad", value === chosen && value !== correct);
    }
  }
}

function renderStudyQuestion() {
  const { questions, index, name } = study;
  const q = questions[index];
  screen.innerHTML = `<div class="toolbar">
      ${button(t("topics"), "leave-study")}
      <span class="muted">${h(name)}</span>
    </div>
    <article class="panel question">
      <div class="question-meta"><p>${t("position", { number: index + 1, total: questions.length })}</p>
        <p>${partNames[q.kind]} · ${h(t("questionId", { id: q.id }))}</p></div>
      <h1 tabindex="-1">${h(q.text)}</h1>
      <div id="question-media"></div>${pjmMarkup(q)}
      ${choicesMarkup(q)}
      <p class="feedback" id="feedback" role="status" hidden></p>
      <div class="actions">
        ${button(t("checkAnswer"), "check-study", { primary: true, disabled: true })}
        ${button(index + 1 === questions.length ? t("endStudy") : t("skipQuestion"), "next-study")}
      </div>
    </article>`;
  mountMedia(screen.querySelector("#question-media"), q.media, { preview: true });
  focusTitle();
}

function checkStudy() {
  if (study.answer === null || study.checked) return;
  const q = study.questions[study.index];
  study.checked = true;
  study.attempted++;
  const correct = study.answer === q.answer;
  if (correct) {
    study.correct++;
    recordCorrect(q);
  }
  paintAnswers(study.answer, q.answer);
  const feedback = screen.querySelector("#feedback");
  feedback.classList.add(correct ? "good" : "bad");
  feedback.hidden = false;
  feedback.textContent = correct ? t("correctFeedback") : t("incorrectFeedback", { answer: choiceLabel(q, q.answer) });
  screen.querySelector('[data-action="check-study"]').hidden = true;
  const next = screen.querySelector('[data-action="next-study"]');
  next.classList.add("primary");
  if (study.index + 1 < study.questions.length) next.textContent = t("nextQuestion");
  next.focus();
}

function studyNext() {
  if (study.index + 1 < study.questions.length) {
    study.index++;
    study.checked = false;
    study.answer = null;
    renderStudyQuestion();
    return;
  }
  screen.innerHTML = `${heading(t("studyComplete"), study.name)}
    <section class="panel"><p>${t("studyResult", { correct: study.correct, total: study.attempted })}</p>
      ${button(t("backTopics"), "leave-study", { primary: true })}</section>`;
  focusTitle();
}

function renderExamStart() {
  const pjmOption = hasPjm ? `<div class="exam-options">
    <label><input type="checkbox" id="extended-pjm"> ${t("extendedPjm")}</label>
    <p class="lead">${t("extendedPjmSummary")}</p></div>` : "";
  screen.innerHTML = `${heading(t("exam"), categoryHeading(category.value))}
    ${untranslatedNotice()}
    <section class="panel">
      <dl class="info-grid">
        <div><dt>${t("questions")}</dt><dd>32</dd></div>
        <div><dt>${t("time")}</dt><dd id="exam-duration">25 min</dd></div>
        <div><dt>${t("passMark")}</dt><dd>68 / 74</dd></div>
      </dl>
      <p class="lead exam-options">${t("examIntro")}</p>
      ${pjmOption}
      ${button(t("startExam"), "start-exam", { primary: true })}
    </section>`;
}

function startExam() {
  try {
    const questions = drawExam(catalog.questions, category.value);
    const pjm = screen.querySelector("#extended-pjm")?.checked ?? false;
    const minutes = pjm ? RULES.pjmMinutes : RULES.standardMinutes;
    result = null;
    exam = { questions, pjm, category: category.value, index: 0, answers: [],
      deadline: Date.now() + minutes * 60000, preload: null };
    updateNavigation();
    renderExamQuestion();
    clock = window.setInterval(tickExam, 150);
  } catch {
    exam = null;
    updateNavigation();
    screen.querySelector(".panel").insertAdjacentHTML("beforeend", `<p class="notice" role="alert">${t("examError")}</p>`);
  }
}

function renderExamQuestion() {
  const run = exam;
  const { questions, index, pjm } = run;
  const question = questions[index];
  const basic = question.kind === "basic";
  run.phase = basic ? "reading" : "answering";
  run.phaseDeadline = Date.now() + (basic ? (pjm ? 40 : RULES.basic.reading) : answerTime(question.kind, pjm)) * 1000;
  const existing = run.preload?.index === index ? run.preload.element : null;
  run.preload = null;

  screen.innerHTML = `<div class="toolbar">
    <span class="clock" id="global-time" role="timer" aria-label="${t("examRemaining")}"></span>
    ${button(t("examEnd"), "ask-end-exam")}
  </div>
  <article class="panel question">
    <div class="question-meta"><p>${partNames[question.kind]} · ${basic ? index + 1 : index - 19} / ${basic ? 20 : 12}</p>
      <p>${t("questionPoints", { points: question.points })}</p></div>
    <h1 tabindex="-1">${h(question.text)}</h1>
    <div id="question-media"></div>
    ${pjm ? pjmMarkup(question) : ""}
    <div class="actions">
      <span id="phase-label" role="status"></span>
      <span class="clock" id="question-time" role="timer" aria-label="${t("questionRemaining")}"></span>
    </div>
    ${choicesMarkup(question)}
    <div class="actions">
      ${button(index === questions.length - 1 ? t("showResult") : t("nextQuestion"), "next-exam", { primary: true })}
    </div>
    <p class="notice" id="exam-media-error" role="status" hidden></p>
  </article>
  <dialog id="skip-dialog" aria-labelledby="skip-heading"><h2 id="skip-heading">${t("skipTitle")}</h2>
    <p>${t("skipWarning")}</p>
    <div class="actions">${button(t("backQuestion"), "cancel-skip-exam")}${button(t("skipQuestion"), "confirm-skip-exam")}</div>
  </dialog>
  <dialog id="end-dialog" aria-labelledby="end-heading"><h2 id="end-heading">${t("examEndTitle")}</h2>
    <p>${t("examEndWarning")}</p>
    <div class="actions">${button(t("backQuestion"), "cancel-end-exam")}${button(t("examEnd"), "confirm-end-exam", { primary: true })}</div>
  </dialog>`;

  run.media = mountMedia(screen.querySelector("#question-media"), question.media, {
    element: existing, controlled: false, eager: true, preview: true,
    play: playExamVideo, playFocus: screen.querySelector(".answer"),
    onError: () => {
      if (run !== exam || run.index !== index) return;
      const message = screen.querySelector("#exam-media-error");
      message.textContent = t("examMediaError");
      message.hidden = false;
    },
  });
  syncPhase();
  const ahead = questions[index + 1]?.media;
  if (ahead) run.preload = { index: index + 1, element: mediaNode(ahead, { controlled: false, eager: true }) };
  focusTitle();
  tickExam();
}

function syncPhase() {
  const phase = exam.phase;
  screen.querySelector("#phase-label").textContent = {
    reading: t("reading"),
    playing: t("playing"),
    answering: t("answering"),
  }[phase];
  screen.querySelector("#question-time").hidden = phase === "playing";
  updateClock();
}

function enterAnswer(milliseconds) {
  const question = exam.questions[exam.index];
  exam.phase = "answering";
  exam.phaseDeadline = Date.now() + (milliseconds ?? answerTime(question.kind, exam.pjm) * 1000);
  syncPhase();
}

function playExamVideo(media) {
  const run = exam;
  const { questions, index } = run;
  const now = Date.now();
  if (now >= run.deadline || (run.phase === "answering" && now >= run.phaseDeadline)) {
    tickExam();
    return Promise.reject(new Error("Question time expired"));
  }
  if (questions[index].kind !== "basic") return media.play();

  const remaining = run.phase === "answering" ? run.phaseDeadline - now : undefined;
  run.phase = "playing";
  run.phaseDeadline = run.deadline;
  syncPhase();
  const afterVideo = () => {
    media.removeEventListener("ended", afterVideo);
    media.removeEventListener("error", afterVideo);
    if (run === exam && run.index === index) enterAnswer(remaining);
  };
  media.addEventListener("ended", afterVideo);
  media.addEventListener("error", afterVideo);
  return media.play().catch(error => {
    afterVideo();
    throw error;
  });
}

function examNext() {
  if (!exam) return;
  exam.media?.pause?.();
  if (++exam.index === exam.questions.length) finishExam();
  else renderExamQuestion();
}

function formatTime(seconds) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

function setClock(selector, seconds, display) {
  const node = screen.querySelector(selector);
  if (node.textContent !== display) node.textContent = display;
  node.classList.toggle("urgent", seconds <= 5);
}

function updateClock(now = Date.now()) {
  if (!exam) return;
  const global = Math.max(0, Math.ceil((exam.deadline - now) / 1000));
  const current = Math.max(0, Math.ceil((Math.min(exam.phaseDeadline, exam.deadline) - now) / 1000));
  setClock("#global-time", global, formatTime(global));
  setClock("#question-time", current, `${current} s`);
}

function tickExam() {
  if (!exam) return;
  const now = Date.now();
  if (now >= exam.deadline) { finishExam(); return; }
  if (now >= exam.phaseDeadline) {
    if (exam.phase === "reading") enterAnswer();
    else if (exam.phase === "answering") examNext();
    return;
  }
  updateClock(now);
}

function finishExam() {
  if (!exam) return;
  window.clearInterval(clock);
  exam.media?.pause?.();
  result = { ...markExam(exam.questions, exam.answers), category: exam.category };
  exam = null;
  updateNavigation();
  renderResult();
  focusTitle();
}

function renderResult() {
  const correct = result.rows.filter(row => row.correct).length;
  const omitted = result.rows.filter(row => row.answer === null).length;
  const wrong = result.rows.length - correct - omitted;
  screen.innerHTML = `${heading(t("examResult"), categoryHeading(result.category))}
    <section class="panel">
      <h2 class="${result.passed ? "correct-text" : "incorrect-text"}">${result.passed ? t("passed") : t("failed")} · ${result.points} / 74 ${t("points")}</h2>
      <p class="lead">${t("results", { correct, wrong, omitted })}</p>
      <div class="actions result-actions">${button(t("newExam"), "open-exam", { primary: true })}</div>
    </section>
    <h2 class="review-title">${t("review")}</h2>
    <label class="category">${t("show")}
      <select id="review-filter"><option value="all">${t("all")}</option><option value="errors">${t("errors")}</option><option value="correct">${t("correctOnly")}</option></select>
    </label>
    <div class="review" id="review"></div>`;
  displayReview("all");
}

function displayReview(filter) {
  const review = screen.querySelector("#review");
  review.innerHTML = result.rows.map(({ question: q, answer, correct, points }, i) => {
    if ((filter === "correct" && !correct) || (filter === "errors" && correct)) return "";
    const label = correct ? t("correct") : answer === null ? t("unanswered") : t("incorrect");
    return `<details data-review="${i}"><summary>${i + 1}. ${h(q.text)}
      <span class="${correct ? "correct-text" : "incorrect-text"}">${label} · ${points}/${q.points} ${t("points")}</span>
    </summary><div class="review-content">
      <p>${t("yourAnswer")}: <strong>${h(choiceLabel(q, answer))}</strong></p>
      ${correct ? "" : `<p>${t("correctAnswer")}: <strong>${h(choiceLabel(q, q.answer))}</strong></p>`}
      <div class="review-media"></div>${pjmMarkup(q)}
    </div></details>`;
  }).join("");
  if (!review.childElementCount) review.textContent = t("emptyReview");
}

category.addEventListener("change", () => {
  if (activeAttempt()) return;
  save("category", category.value);
  showPage(page);
});

for (const item of nav) item.addEventListener("click", () => showPage(item.dataset.page));

screen.addEventListener("change", event => {
  if (event.target.id === "review-filter") displayReview(event.target.value);
  if (event.target.id === "extended-pjm") {
    screen.querySelector("#exam-duration").textContent = event.target.checked ? "40 min" : "25 min";
  }
});

screen.addEventListener("toggle", event => {
  const detail = event.target;
  if (!(detail instanceof HTMLDetailsElement)) return;
  if (!detail.open) {
    for (const video of detail.querySelectorAll("video")) video.pause();
    return;
  }
  if (detail.dataset.review !== undefined && result) {
    const mediaTarget = detail.querySelector(".review-media");
    if (!mediaTarget.childElementCount) {
      mountMedia(mediaTarget, result.rows[Number(detail.dataset.review)].question.media, { preview: true });
    }
  }
  if (detail.classList.contains("pjm")) {
    const target = detail.querySelector("[data-pjm]");
    const question = catalog.byId.get(target.dataset.pjm);
    mountPjm(target, question);
  }
}, true);

screen.addEventListener("click", event => {
  const target = event.target.closest("[data-action]");
  if (!target || target.disabled) return;
  const { action, value } = target.dataset;
  if (exam && Date.now() >= exam.deadline && action !== "cancel-end-exam") { finishExam(); return; }
  if (exam?.phase === "answering" && ["choose", "next-exam", "confirm-skip-exam"].includes(action)
      && Date.now() >= exam.phaseDeadline) {
    tickExam();
    return;
  }
  switch (action) {
    case "open-study":
    case "leave-study": showPage("study"); break;
    case "open-exam": showPage("exam"); break;
    case "start-study": startStudy(value); break;
    case "check-study": checkStudy(); break;
    case "next-study": studyNext(); break;
    case "start-exam": startExam(); break;
    case "next-exam":
      if (exam.answers[exam.index] == null) screen.querySelector("#skip-dialog").showModal();
      else examNext();
      break;
    case "cancel-skip-exam": screen.querySelector("#skip-dialog").close(); break;
    case "confirm-skip-exam": examNext(); break;
    case "ask-end-exam": screen.querySelector("#end-dialog").showModal(); break;
    case "cancel-end-exam": screen.querySelector("#end-dialog").close(); break;
    case "confirm-end-exam": finishExam(); break;
    case "choose":
      if (exam) exam.answers[exam.index] = value;
      else if (page === "study" && study && !study.checked) {
        study.answer = value;
        screen.querySelector('[data-action="check-study"]').disabled = false;
      } else break;
      paintAnswers(value);
      break;
  }
});

async function loadCatalog() {
  const pointer = await fetch(new URL("data/current.json", import.meta.url), { cache: "no-store" });
  if (!pointer.ok) throw new Error("No active catalog");
  const { catalog: file, translations, videoPosters } = await pointer.json();
  if (!/^catalog-[a-f0-9]{16}\.json$/.test(file)) throw new Error("Invalid catalog path");
  const response = await fetch(new URL(`data/${file}`, import.meta.url));
  if (!response.ok) throw new Error("Catalog unavailable");
  const contents = await response.json();
  contents.videoPosters = videoPosters === true;
  contents.untranslated = [];
  if (language !== "pl") {
    const translationFile = translations?.[language];
    if (!translationFile || !/^questions-[a-f0-9]{16}-(en|de)\.json$/.test(translationFile)) {
      throw new Error(t("translationUnavailable"));
    }
    const translated = await fetch(new URL(`data/${translationFile}`, import.meta.url));
    if (!translated.ok) throw new Error(t("translationUnavailable"));
    const questions = await translated.json();
    contents.questions = contents.questions.filter(q => {
      const match = questions[q.id];
      if (!match) {
        if (!q.missingMedia) contents.untranslated.push(q);
        return false;
      }
      q.text = match.text;
      q.choices = q.kind === "basic"
        ? [["T", t("yes")], ["N", t("no")]]
        : q.choices.map(([key], index) => [key, match.choices[index]]);
      return true;
    });
  }
  contents.byId = new Map(contents.questions.map(q => [q.id, q]));
  hasPjm = contents.questions.some(q => q.pjm);
  return contents;
}

document.documentElement.lang = language;
document.title = t("title");
for (const node of document.querySelectorAll("[data-i18n]")) node.textContent = t(node.dataset.i18n);
for (const node of document.querySelectorAll("[data-i18n-label]")) {
  node.setAttribute("aria-label", t(node.dataset.i18nLabel));
}
for (const link of document.querySelectorAll("[data-privacy]")) {
  if (language !== "pl") link.href = new URL(`privacy-${language}.html`, import.meta.url);
}
languagePicker.value = language;
languagePicker.addEventListener("change", () => {
  const url = new URL(location.href);
  url.searchParams.set("lang", languagePicker.value);
  try { localStorage.setItem("prawko-language", languagePicker.value); } catch { /* The URL records the choice. */ }
  location.assign(url);
});

try {
  catalog = await loadCatalog();
  const categories = [...new Set(catalog.questions.flatMap(q => q.categories))];
  const order = ["AM", "A1", "A2", "A", "B1", "B", "C1", "C", "D1", "D", "T", "PT"];
  category.innerHTML = order.filter(value => categories.includes(value))
    .map(value => `<option value="${value}">${h(categoryLabel(value))}</option>`).join("");
  const previous = load("category");
  category.value = categories.includes(previous) ? previous : "B";
  const savedProgress = load("progress");
  progress = savedProgress && typeof savedProgress === "object" ? savedProgress : {};
  document.querySelector("#version").textContent = t("version", { version: catalog.version });
  document.querySelector("#source").href = catalog.source;
  document.querySelector("#credits").href = catalog.credits ?? document.querySelector("#credits").href;
  renderPage();
} catch {
  document.querySelector("#version").textContent = t("catalogUnavailable");
  screen.innerHTML = `${heading(t("catalogError"))}
    <p class="panel">${t(language === "pl" ? "reload" : "translationUnavailable")}</p>`;
}
