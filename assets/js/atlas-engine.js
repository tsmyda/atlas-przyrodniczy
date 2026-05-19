/* =========================================================
   atlas-engine.js
   Wspólna logika dla wszystkich atlasów (ptaki, małpy, ...).
   Dane są przekazane przez globalną zmienną ATLAS_DATA,
   zdefiniowaną w osobnym pliku <atlas>/data.js.
   ========================================================= */

(function () {
  "use strict";

  if (typeof window.ATLAS_DATA === "undefined") {
    console.error("Brak ATLAS_DATA. Czy data.js został podłączony przed atlas-engine.js?");
    return;
  }

  const SPECIES = window.ATLAS_DATA.species;
  const CONFIG = window.ATLAS_DATA.config || {};
  const KIND = CONFIG.kind || "species"; // np. "ptak" / "małpa"
  const QUIZ_LEN = CONFIG.quizLength || 10;
  const IMG_DIR = CONFIG.imgDir || "img/";          // ścieżka względna do obrazków
  const IMG_EXT = CONFIG.imgExt || ".jpg";

  // ----- Placeholder w razie braku zdjęcia -----
  function placeholderSVG(name) {
    return 'data:image/svg+xml;utf8,' + encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300">
        <rect width="400" height="300" fill="#efe5d0"/>
        <text x="200" y="155" text-anchor="middle" font-family="Georgia, serif" font-style="italic" font-size="18" fill="#5a4a35">${name}</text>
      </svg>`
    );
  }

  // ----- Mapowanie nazwy łacińskiej na nazwę pliku -----
  // "Passer domesticus" -> "passer-domesticus.jpg"
  function slugFromLatin(lat) {
    return lat.toLowerCase().replace(/\s+/g, "-").replace(/[^a-z0-9-]/g, "");
  }

  // ----- Inicjalizacja URL-i obrazków -----
  SPECIES.forEach(s => {
    s._slug = slugFromLatin(s.lat);
    s.img = IMG_DIR + s._slug + IMG_EXT;
    s.imgPlaceholder = placeholderSVG(s.pl);
  });

  // ----- Opcjonalny overlay z xc_ids.json (uzupełnia brakujące xc) -----
  // Skrypt tools/fetch_media.py wypisuje { slug: "123456" }.
  // Jeśli pliku nie ma, fetch tu po prostu zakończy się błędem 404
  // i nic się nie wydarzy - to OK.
  fetch("xc_ids.json", { cache: "no-cache" })
    .then(r => r.ok ? r.json() : null)
    .then(overlay => {
      if (!overlay) return;
      let changed = false;
      SPECIES.forEach(s => {
        if (!s.xc && overlay[s._slug]) {
          s.xc = String(overlay[s._slug]);
          changed = true;
        }
      });
      // Jeżeli aktywny jest któryś widok korzystający z xc, odśwież go
      if (changed) {
        const active = document.querySelector(".view.active");
        if (active) {
          if (active.id === "view-learn")        renderLearn && renderLearn();
          if (active.id === "view-quiz-sound")   startQuiz && startQuiz("sound");
        }
      }
    })
    .catch(() => { /* brak overlay - nic nie robimy */ });

  // ----- Pojedyncza obsługa błędu obrazka: podstaw placeholder -----
  function attachImgFallback(img, species) {
    img.addEventListener("error", function onErr() {
      img.removeEventListener("error", onErr);
      img.src = species.imgPlaceholder;
      img.classList.remove("loading-img");
    }, { once: true });
    img.addEventListener("load", function onLoad() {
      img.classList.remove("loading-img");
    }, { once: true });
  }

  // ----- Box z dźwiękiem (xeno-canto) -----
  function soundBoxHTML(s) {
    if (!s.xc) {
      return `
        <div class="sound-box">
          <h3>Posłuchaj</h3>
          <p class="no-audio">Dla tego gatunku nie udało się jeszcze dobrać nagrania.</p>
        </div>`;
    }
    return `
      <div class="sound-box">
        <h3>Posłuchaj</h3>
        <iframe src="https://xeno-canto.org/${s.xc}/embed?simple=1" height="115" scrolling="no" frameborder="0" loading="lazy"></iframe>
        <div class="credit">Nagranie: <a href="https://xeno-canto.org/${s.xc}" target="_blank" rel="noopener">xeno-canto.org/${s.xc}</a></div>
      </div>`;
  }

  // ----- Pasek "pigułek" z metadanymi -----
  function metaRowHTML(s) {
    const pills = [];
    if (s.size)    pills.push(`<span class="meta-pill"><strong>Wielkość:</strong> ${s.size}</span>`);
    if (s.season)  pills.push(`<span class="meta-pill"><strong>Sezon:</strong> ${s.season}</span>`);
    if (s.range)   pills.push(`<span class="meta-pill"><strong>Zasięg:</strong> ${s.range}</span>`);
    if (s.status)  pills.push(`<span class="meta-pill"><strong>Status:</strong> ${s.status}</span>`);
    if (!pills.length) return "";
    return `<div class="meta-row">${pills.join("")}</div>`;
  }

  // ----- Pola opisowe (wspólne dla modala i nauki) -----
  function fieldsHTML(s) {
    return `
      ${metaRowHTML(s)}
      <div class="field"><h3>Wygląd</h3><p>${s.look}</p></div>
      <div class="field"><h3>Głos</h3><p>${s.sound}</p></div>
      <div class="field"><h3>Gdzie żyje</h3><p>${s.habitat}</p></div>
      ${s.food ? `<div class="field"><h3>Co je</h3><p>${s.food}</p></div>` : ""}
      <div class="field"><h3>Czy wiesz, że</h3><p>${s.fact}</p></div>
      ${soundBoxHTML(s)}
    `;
  }

  // ============================================================
  //  Zakładki
  // ============================================================
  const tabs  = document.querySelectorAll(".tab");
  const views = document.querySelectorAll(".view");
  tabs.forEach(t => {
    t.addEventListener("click", () => {
      tabs.forEach(x => x.classList.remove("active"));
      t.classList.add("active");
      const view = t.dataset.view;
      views.forEach(v => v.classList.toggle("active", v.id === "view-" + view));
      if (view === "learn")        renderLearn();
      if (view === "quiz-image")   startQuiz("image");
      if (view === "quiz-sound")   startQuiz("sound");
    });
  });

  // ============================================================
  //  Widok: Przeglądaj
  // ============================================================
  const grid = document.getElementById("grid");
  function renderGrid() {
    grid.innerHTML = "";
    SPECIES.forEach((s, i) => {
      const card = document.createElement("article");
      card.className = "card";
      card.innerHTML = `
        <div class="img-wrap">
          <span class="num">${String(i + 1).padStart(2, "0")}</span>
          <img class="loading-img" src="${s.img}" alt="${s.pl}" loading="lazy">
        </div>
        <div class="label">
          <div class="pl-name">${s.pl}</div>
          <div class="lat-name">${s.lat}</div>
        </div>
      `;
      const img = card.querySelector("img");
      attachImgFallback(img, s);
      card.addEventListener("click", () => openModal(s));
      grid.appendChild(card);
    });
  }
  renderGrid();

  // ============================================================
  //  Modal
  // ============================================================
  const modalOverlay = document.getElementById("modal-overlay");
  const modal        = document.getElementById("modal");

  function openModal(s) {
    modal.innerHTML = `
      <button class="close" aria-label="Zamknij">&times;</button>
      <div class="modal-hero"><img src="${s.img}" alt="${s.pl}"></div>
      <div class="modal-body">
        <h2>${s.pl}</h2>
        <div class="lat">${s.lat}</div>
        ${fieldsHTML(s)}
      </div>
    `;
    attachImgFallback(modal.querySelector(".modal-hero img"), s);
    modal.querySelector(".close").addEventListener("click", closeModal);
    modalOverlay.classList.add("active");
    document.body.style.overflow = "hidden";
  }
  function closeModal() {
    modalOverlay.classList.remove("active");
    modal.innerHTML = "";
    document.body.style.overflow = "";
  }
  modalOverlay.addEventListener("click", e => { if (e.target === modalOverlay) closeModal(); });
  document.addEventListener("keydown", e => { if (e.key === "Escape") closeModal(); });

  // ============================================================
  //  Widok: Nauka
  // ============================================================
  let learnIndex = 0;
  function renderLearn() {
    const c = document.getElementById("learn-container");
    const s = SPECIES[learnIndex];
    c.innerHTML = `
      <div class="learn-card">
        <div class="learn-hero"><img src="${s.img}" alt="${s.pl}"></div>
        <div class="learn-body">
          <h2>${s.pl}</h2>
          <div class="lat">${s.lat}</div>
          ${fieldsHTML(s)}
          <div class="learn-nav">
            <button id="learn-prev">Poprzedni</button>
            <span class="counter">${learnIndex + 1} z ${SPECIES.length}</span>
            <button id="learn-next">Następny</button>
          </div>
        </div>
      </div>
    `;
    attachImgFallback(c.querySelector(".learn-hero img"), s);
    document.getElementById("learn-prev").addEventListener("click", () => {
      learnIndex = (learnIndex - 1 + SPECIES.length) % SPECIES.length;
      renderLearn();
    });
    document.getElementById("learn-next").addEventListener("click", () => {
      learnIndex = (learnIndex + 1) % SPECIES.length;
      renderLearn();
    });
  }

  // ============================================================
  //  Quiz
  // ============================================================
  let quizMode = "image";
  let quizQuestions = [];
  let quizIndex = 0;
  let quizScore = 0;
  let quizAnswered = false;

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function startQuiz(mode) {
    quizMode = mode;
    quizIndex = 0;
    quizScore = 0;
    quizAnswered = false;

    // dla quizu dźwiękowego losujemy tylko spośród gatunków, które mają xc
    const pool0 = mode === "sound"
      ? SPECIES.filter(s => s.xc)
      : SPECIES;

    // jeżeli zbyt mało nagrań dla quizu dźwięku, pokaż komunikat
    const containerId = mode === "image" ? "quiz-image-container" : "quiz-sound-container";
    const c = document.getElementById(containerId);
    if (pool0.length < 4) {
      c.innerHTML = `
        <div class="quiz-frame">
          <div class="quiz-end">
            <h2>Quiz niedostępny</h2>
            <p style="color:var(--ink-soft);font-style:italic;">
              Za mało dostępnych nagrań, by ułożyć pytania.
            </p>
          </div>
        </div>`;
      return;
    }

    const pool = shuffle(pool0).slice(0, Math.min(QUIZ_LEN, pool0.length));
    quizQuestions = pool.map(correct => {
      const distractors = shuffle(SPECIES.filter(s => s.pl !== correct.pl)).slice(0, 3);
      const options = shuffle([correct, ...distractors]);
      return { correct, options };
    });
    renderQuiz();
  }

  function renderQuiz() {
    const containerId = quizMode === "image" ? "quiz-image-container" : "quiz-sound-container";
    const c = document.getElementById(containerId);

    if (quizIndex >= quizQuestions.length) {
      const pct = Math.round((quizScore / quizQuestions.length) * 100);
      let msg = "";
      if (pct === 100)      msg = "Komplet. Robi wrażenie.";
      else if (pct >= 80)   msg = "Bardzo dobry wynik.";
      else if (pct >= 60)   msg = "Nieźle, kilka brakuje do bardzo dobrego.";
      else                  msg = "Pora wrócić do nauki i spróbować jeszcze raz.";
      c.innerHTML = `
        <div class="quiz-frame">
          <div class="quiz-end">
            <h2>Koniec</h2>
            <div class="final-score">${quizScore} z ${quizQuestions.length} poprawnych odpowiedzi (${pct}%)</div>
            <p style="margin-bottom:18px;color:var(--ink-soft);font-style:italic;">${msg}</p>
            <button class="next-btn" id="quiz-restart">Zagraj jeszcze raz</button>
          </div>
        </div>
      `;
      document.getElementById("quiz-restart").addEventListener("click", () => startQuiz(quizMode));
      return;
    }

    const q = quizQuestions[quizIndex];
    let prompt, media;
    if (quizMode === "image") {
      prompt = `Co to za ${KIND}?`;
      media  = `<img src="${q.correct.img}" alt="${KIND}">`;
    } else {
      prompt = `Posłuchaj. Co to za ${KIND}?`;
      media  = `<iframe src="https://xeno-canto.org/${q.correct.xc}/embed?simple=1" height="140" scrolling="no" frameborder="0"></iframe>`;
    }

    c.innerHTML = `
      <div class="quiz-frame">
        <div class="quiz-header">
          <div class="quiz-progress">Pytanie ${quizIndex + 1} z ${quizQuestions.length}</div>
          <div class="score">Wynik: <span>${quizScore}</span></div>
        </div>
        <div class="quiz-question">
          <h2>${prompt}</h2>
          <div class="quiz-media">${media}</div>
          <div class="quiz-options">
            ${q.options.map((opt, i) => `<button class="opt" data-i="${i}">${opt.pl}</button>`).join("")}
          </div>
          <div class="feedback" id="feedback"></div>
          <button class="next-btn" id="next-q" disabled>Dalej</button>
        </div>
      </div>
    `;

    if (quizMode === "image") {
      attachImgFallback(c.querySelector(".quiz-media img"), q.correct);
    }

    quizAnswered = false;
    const optBtns  = c.querySelectorAll(".opt");
    const feedback = c.querySelector("#feedback");
    const nextBtn  = c.querySelector("#next-q");

    optBtns.forEach(btn => {
      btn.addEventListener("click", () => {
        if (quizAnswered) return;
        quizAnswered = true;
        const chosen  = q.options[parseInt(btn.dataset.i, 10)];
        const correct = chosen.pl === q.correct.pl;
        optBtns.forEach(b => {
          b.disabled = true;
          const o = q.options[parseInt(b.dataset.i, 10)];
          if (o.pl === q.correct.pl) b.classList.add("correct");
          else if (b === btn)        b.classList.add("wrong");
        });
        if (correct) {
          quizScore++;
          feedback.className = "feedback show-correct";
          feedback.textContent = "Dobrze.";
        } else {
          feedback.className = "feedback show-wrong";
          feedback.textContent = "Niestety nie. To " + q.correct.pl.toLowerCase() + ".";
        }
        nextBtn.disabled = false;
      });
    });

    nextBtn.addEventListener("click", () => {
      quizIndex++;
      renderQuiz();
    });
  }
})();
