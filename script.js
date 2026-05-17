/* OmniMath — vanilla HTML, CSS, JavaScript only */

const STORAGE_KEY = "omnimath_marksheet_v1";

const config = {
    difficulty: 50,
    totalQuestions: 10,
    timerActive: true,
    negativeActive: true,
    ttsAuto: false
};

const gameState = {
    currentIdx: 0,
    score: 0,
    correctCount: 0,
    activeAnswer: "",
    activeSpeechText: "",
    timeLeft: 60,
    timerInterval: null,
    matchStartMs: 0
};

let markHistory = [];

const COLORS = {
    accent: "#38bdf8",
    green: "#4ade80",
    red: "#f87171",
    muted: "#94a3b8",
    grid: "#1e293b",
    axis: "#475569"
};

const diffSlider = document.getElementById("difficulty-slider");
const diffNum = document.getElementById("difficulty-num");
const qSlider = document.getElementById("questions-slider");
const qNum = document.getElementById("questions-num");
const timerToggle = document.getElementById("timer-toggle");
const negativeToggle = document.getElementById("negative-toggle");
const ttsAutoToggle = document.getElementById("tts-auto-toggle");

const btnInitiate = document.getElementById("btn-initiate");
const btnSubmit = document.getElementById("btn-submit");
const btnReturn = document.getElementById("btn-return");
const answerField = document.getElementById("answer-field");
const audioSpeakBtn = document.getElementById("audio-speak-btn");

const marksheetModal = document.getElementById("marksheet-modal");
const globalHistoryBtn = document.getElementById("floating-history-btn");
const closeMarksheetBtn = document.getElementById("close-marksheet");
const marksheetBody = document.getElementById("marksheet-body");
const btnClearHistory = document.getElementById("btn-clear-history");

function connectInputs(slider, numericInput, min, max) {
    slider.addEventListener("input", function (e) {
        numericInput.value = e.target.value;
    });
    numericInput.addEventListener("change", function (e) {
        let val = parseInt(e.target.value, 10);
        if (isNaN(val)) val = min;
        if (val < min) val = min;
        if (val > max) val = max;
        e.target.value = val;
        slider.value = val;
    });
}

connectInputs(diffSlider, diffNum, 0, 100);
connectInputs(qSlider, qNum, 5, 30);

function loadMarkHistory() {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed)) markHistory = parsed;
        }
    } catch (err) {
        markHistory = [];
    }
}

function saveMarkHistory() {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(markHistory));
    } catch (err) {
        /* storage full or disabled */
    }
}

loadMarkHistory();

globalHistoryBtn.addEventListener("click", openMarksheet);
closeMarksheetBtn.addEventListener("click", function () {
    marksheetModal.classList.add("hidden");
});
marksheetModal.addEventListener("click", function (e) {
    if (e.target === marksheetModal) marksheetModal.classList.add("hidden");
});
btnClearHistory.addEventListener("click", function () {
    if (markHistory.length === 0) return;
    if (confirm("Delete all saved match records from this browser?")) {
        markHistory = [];
        saveMarkHistory();
        openMarksheet();
    }
});

audioSpeakBtn.addEventListener("click", function () {
    triggerTextToSpeech(true);
});

btnInitiate.addEventListener("click", startGame);
btnSubmit.addEventListener("click", evaluateAnswer);
btnReturn.addEventListener("click", resetGame);

function cancelSpeech() {
    if (window.speechSynthesis) window.speechSynthesis.cancel();
    audioSpeakBtn.classList.remove("speaking");
}

function triggerTextToSpeech(manual) {
    if (!window.speechSynthesis) {
        document.getElementById("feedback-line").textContent =
            "Speech is not supported in this browser.";
        return;
    }

    if (window.speechSynthesis.speaking && manual) {
        cancelSpeech();
        return;
    }

    if (!gameState.activeSpeechText) return;

    cancelSpeech();
    const utterance = new SpeechSynthesisUtterance(gameState.activeSpeechText);
    utterance.rate = 0.92;
    utterance.pitch = 1;
    utterance.onstart = function () {
        audioSpeakBtn.classList.add("speaking");
    };
    utterance.onend = utterance.onerror = function () {
        audioSpeakBtn.classList.remove("speaking");
    };
    window.speechSynthesis.speak(utterance);
}

function speakFeedback(text) {
    if (!config.ttsAuto || !window.speechSynthesis) return;
    cancelSpeech();
    const u = new SpeechSynthesisUtterance(text);
    u.rate = 1;
    window.speechSynthesis.speak(u);
}

function startGame() {
    config.difficulty = parseInt(diffSlider.value, 10);
    config.totalQuestions = parseInt(qSlider.value, 10);
    config.timerActive = timerToggle.checked;
    config.negativeActive = negativeToggle.checked;
    config.ttsAuto = ttsAutoToggle.checked;

    gameState.currentIdx = 0;
    gameState.score = 0;
    gameState.correctCount = 0;
    gameState.matchStartMs = Date.now();

    document.getElementById("setup-panel").classList.add("hidden");
    document.getElementById("game-panel").classList.remove("hidden");
    document.getElementById("end-panel").classList.add("hidden");

    const timerWrap = document.getElementById("timer-display-wrapper");
    if (config.timerActive) timerWrap.classList.remove("hidden");
    else timerWrap.classList.add("hidden");

    answerField.addEventListener("keydown", handleKeypress);
    renderNextTurn();
}

function handleKeypress(e) {
    if (e.key === "Enter") evaluateAnswer();
}

function renderNextTurn() {
    clearInterval(gameState.timerInterval);
    cancelSpeech();

    document.getElementById("feedback-line").textContent = "";
    answerField.value = "";
    answerField.focus();

    if (gameState.currentIdx >= config.totalQuestions) {
        endMatch();
        return;
    }

    document.getElementById("current-question-count").textContent =
        (gameState.currentIdx + 1) + "/" + config.totalQuestions;
    document.getElementById("live-score").textContent = gameState.score.toFixed(2);

    const dataset = craftMathematicalProblem(config.difficulty);
    document.getElementById("question-box").textContent = dataset.statement;
    gameState.activeSpeechText = dataset.speechText || dataset.statement;
    gameState.activeAnswer = String(dataset.answer);

    const canvas = document.getElementById("graph-canvas");
    if (dataset.renderVisual) {
        canvas.classList.remove("hidden");
        dataset.renderVisual(canvas);
        canvas.setAttribute("aria-label", dataset.visualLabel || "Diagram for this question");
    } else {
        canvas.classList.add("hidden");
        canvas.removeAttribute("aria-label");
    }

    if (config.ttsAuto) {
        setTimeout(function () {
            triggerTextToSpeech(false);
        }, 400);
    }

    if (config.timerActive) {
        gameState.timeLeft = 60;
        document.getElementById("timer-clock").textContent = gameState.timeLeft + "s";
        gameState.timerInterval = setInterval(function () {
            gameState.timeLeft--;
            document.getElementById("timer-clock").textContent = gameState.timeLeft + "s";
            if (gameState.timeLeft <= 0) {
                clearInterval(gameState.timerInterval);
                processScore(false, true);
            }
        }, 1000);
    }
}

function normalizeAnswer(s) {
    return s
        .trim()
        .toLowerCase()
        .replace(/\s+/g, "")
        .replace(/°/g, "")
        .replace(/√/g, "sqrt");
}

function answersMatch(given, expected) {
    if (given === expected) return true;
    if (given === "sqrt3/3" && expected === "0.577") return true;
    if (given === "sqrt3" && (expected === "1.732" || expected === "1.732")) return true;
    if (given === "1" && expected === "1") return true;
    const gn = parseFloat(given);
    const en = parseFloat(expected);
    if (!isNaN(gn) && !isNaN(en)) return Math.abs(gn - en) < 0.02;
    return false;
}

function evaluateAnswer() {
    const given = normalizeAnswer(answerField.value);
    const expected = normalizeAnswer(gameState.activeAnswer);
    if (given === "") return;
    processScore(answersMatch(given, expected), false);
}

function processScore(isCorrect, isTimeout) {
    clearInterval(gameState.timerInterval);
    cancelSpeech();

    const feedbackEl = document.getElementById("feedback-line");
    const deduction = config.negativeActive ? 1.25 : 0;

    if (isCorrect) {
        gameState.score += 10;
        gameState.correctCount++;
        feedbackEl.style.color = "var(--correct-green)";
        feedbackEl.textContent = "Correct! +10 points";
        speakFeedback("Correct. Plus ten points.");
    } else {
        gameState.score -= deduction;
        feedbackEl.style.color = "var(--wrong-red)";
        const msg = isTimeout
            ? "Time is up. The answer was " + gameState.activeAnswer + "."
            : "Incorrect. The answer was " + gameState.activeAnswer + ".";
        feedbackEl.textContent = isTimeout
            ? "Time's up! Answer: " + gameState.activeAnswer + (deduction ? " (−" + deduction + ")" : "")
            : "Wrong. Answer: " + gameState.activeAnswer + (deduction ? " (−" + deduction + ")" : "");
        speakFeedback(msg);
    }

    gameState.currentIdx++;
    setTimeout(renderNextTurn, 2200);
}

/* ---------- Canvas helpers ---------- */

function clearCanvas(ctx, canvas) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
}

function drawGrid(ctx, canvas) {
    ctx.strokeStyle = COLORS.grid;
    ctx.lineWidth = 1;
    for (let i = 20; i < canvas.width; i += 20) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i, canvas.height);
        ctx.stroke();
    }
    for (let j = 20; j < canvas.height; j += 20) {
        ctx.beginPath();
        ctx.moveTo(0, j);
        ctx.lineTo(canvas.width, j);
        ctx.stroke();
    }
    ctx.strokeStyle = COLORS.axis;
    ctx.lineWidth = 1.5;
    const cx = canvas.width / 2;
    const cy = canvas.height / 2;
    ctx.beginPath();
    ctx.moveTo(cx, 0);
    ctx.lineTo(cx, canvas.height);
    ctx.moveTo(0, cy);
    ctx.lineTo(canvas.width, cy);
    ctx.stroke();
}

function drawRightTriangle(ctx, ox, oy, baseLen, heightLen, angleDeg, labels) {
    const bx = ox + baseLen;
    const by = oy;
    const ax = bx;
    const ay = oy - heightLen;

    ctx.strokeStyle = COLORS.accent;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(ox, oy);
    ctx.lineTo(bx, by);
    ctx.lineTo(ax, ay);
    ctx.closePath();
    ctx.stroke();

    ctx.strokeStyle = COLORS.muted;
    ctx.lineWidth = 1;
    const sq = 12;
    ctx.strokeRect(bx - sq, by - sq, sq, sq);

    ctx.fillStyle = COLORS.accent;
    ctx.font = "bold 13px sans-serif";
    ctx.fillText(angleDeg + "°", ox + 14, oy - 8);
    if (labels) {
        ctx.fillStyle = COLORS.muted;
        ctx.font = "11px sans-serif";
        if (labels.base) ctx.fillText(labels.base, (ox + bx) / 2 - 10, oy + 18);
        if (labels.height) ctx.fillText(labels.height, ax + 8, (oy + ay) / 2);
        if (labels.hyp) ctx.fillText(labels.hyp, (ox + ax) / 2 - 30, (oy + ay) / 2 - 6);
    }
}

function drawUnitCircleAngle(ctx, canvas, angleDeg) {
    const cx = canvas.width / 2;
    const cy = canvas.height / 2 + 15;
    const r = 75;
    const rad = (angleDeg * Math.PI) / 180;

    ctx.strokeStyle = COLORS.grid;
    ctx.lineWidth = 1;
    drawGrid(ctx, canvas);

    ctx.strokeStyle = COLORS.accent;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, 2 * Math.PI);
    ctx.stroke();

    ctx.strokeStyle = COLORS.green;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + r, cy);
    ctx.stroke();

    ctx.strokeStyle = COLORS.red;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + r * Math.cos(rad), cy - r * Math.sin(rad));
    ctx.stroke();

    ctx.fillStyle = COLORS.accent;
    ctx.font = "12px sans-serif";
    ctx.fillText(angleDeg + "°", cx + 28, cy - 12);
    ctx.fillText("1", cx + r / 2, cy + 16);
}

/* ---------- Question bank ---------- */

function craftMathematicalProblem(tier) {
    if (tier <= 33) {
        const pool = [
            craftTrigTanQuestion,
            craftTrigSinQuestion,
            craftTrigCosQuestion,
            craftLogQuestion,
            craftPythagorasEasy
        ];
        return pool[Math.floor(Math.random() * pool.length)]();
    }
    if (tier <= 66) {
        const pool = [
            craftCoordinateTriangle,
            craftDotProduct,
            craftTrigIdentity
        ];
        return pool[Math.floor(Math.random() * pool.length)]();
    }
    const pool = [craftEllipseFocus, craftPerpendicularSlope, craftCircleChord];
    return pool[Math.floor(Math.random() * pool.length)]();
}

function craftTrigTanQuestion() {
    const angles = [30, 45, 60];
    const angle = angles[Math.floor(Math.random() * angles.length)];
    const answers = { 30: "0.577", 45: "1", 60: "1.732" };
    const approx = { 30: "√3/3", 45: "1", 60: "√3" };
    return {
        statement: "In the right triangle shown, find tan(" + angle + "°). Round to 3 decimals or use exact form (√3, √3/3, 1).",
        speechText: "In the right triangle shown, find tangent of " + angle + " degrees. Round to three decimals or use exact form.",
        answer: answers[angle],
        visualLabel: "Right triangle with angle " + angle + " degrees",
        renderVisual: function (canvas) {
            const ctx = canvas.getContext("2d");
            clearCanvas(ctx, canvas);
            const heights = { 30: 58, 45: 70, 60: 86 };
            drawRightTriangle(ctx, 70, 170, 120, heights[angle], angle, {
                base: "adjacent",
                height: "opposite",
                hyp: "hypotenuse"
            });
            ctx.fillStyle = COLORS.muted;
            ctx.font = "11px sans-serif";
            ctx.fillText("Exact: " + approx[angle], 16, 24);
        }
    };
}

function craftTrigSinQuestion() {
    const angle = Math.random() > 0.5 ? 30 : 60;
    const answer = angle === 30 ? "0.5" : "0.866";
    return {
        statement: "Using the unit circle diagram, find sin(" + angle + "°). (3 decimals OK)",
        speechText: "Using the unit circle diagram, find sine of " + angle + " degrees.",
        answer: answer,
        visualLabel: "Unit circle showing angle " + angle + " degrees",
        renderVisual: function (canvas) {
            const ctx = canvas.getContext("2d");
            clearCanvas(ctx, canvas);
            drawUnitCircleAngle(ctx, canvas, angle);
        }
    };
}

function craftTrigCosQuestion() {
    const angle = 45;
    return {
        statement: "In the triangle below, θ = 45°. Find cos(θ).",
        speechText: "In the triangle below, theta equals 45 degrees. Find cosine of theta.",
        answer: "0.707",
        visualLabel: "Right triangle with 45 degree angle",
        renderVisual: function (canvas) {
            const ctx = canvas.getContext("2d");
            clearCanvas(ctx, canvas);
            drawRightTriangle(ctx, 80, 175, 110, 110, 45, { base: "a", height: "b", hyp: "c" });
        }
    };
}

function craftLogQuestion() {
    return {
        statement: "Solve for x: log₂(16) = x",
        speechText: "Solve for x: log base 2 of 16 equals x",
        answer: "4"
    };
}

function craftPythagorasEasy() {
    const a = 3;
    const b = 4;
    return {
        statement: "A right triangle has legs 3 and 4 (see diagram). Find the hypotenuse.",
        speechText: "A right triangle has legs 3 and 4. Find the hypotenuse.",
        answer: "5",
        visualLabel: "Right triangle with legs 3 and 4",
        renderVisual: function (canvas) {
            const ctx = canvas.getContext("2d");
            clearCanvas(ctx, canvas);
            drawRightTriangle(ctx, 90, 175, 90, 120, 37, {
                base: "4",
                height: "3",
                hyp: "?"
            });
        }
    };
}

function craftCoordinateTriangle() {
    return {
        statement: "Triangle with vertices O(0,0), A(4,0), B(4,3) on the grid. Find |AB| (hypotenuse).",
        speechText: "Triangle with vertices O at 0 0, A at 4 0, and B at 4 3. Find the length of A B.",
        answer: "5",
        visualLabel: "Coordinate triangle on grid",
        renderVisual: function (canvas) {
            const ctx = canvas.getContext("2d");
            clearCanvas(ctx, canvas);
            drawGrid(ctx, canvas);
            const cx = canvas.width / 2;
            const cy = canvas.height / 2;
            const scale = 22;
            ctx.strokeStyle = COLORS.accent;
            ctx.lineWidth = 2.5;
            ctx.beginPath();
            ctx.moveTo(cx, cy);
            ctx.lineTo(cx + 4 * scale, cy);
            ctx.lineTo(cx + 4 * scale, cy - 3 * scale);
            ctx.closePath();
            ctx.stroke();
            ctx.fillStyle = COLORS.green;
            [[cx, cy, "O"], [cx + 4 * scale, cy, "A(4,0)"], [cx + 4 * scale, cy - 3 * scale, "B(4,3)"]].forEach(function (p) {
                ctx.beginPath();
                ctx.arc(p[0], p[1], 4, 0, 2 * Math.PI);
                ctx.fill();
                ctx.fillStyle = COLORS.muted;
                ctx.font = "11px sans-serif";
                ctx.fillText(p[2], p[0] + 6, p[1] - 6);
                ctx.fillStyle = COLORS.green;
            });
        }
    };
}

function craftDotProduct() {
    return {
        statement: "Compute A · B where A = 3i + 2j and B = 2i + 5j.",
        speechText: "Compute the dot product of vector A equals 3 i plus 2 j and vector B equals 2 i plus 5 j.",
        answer: "16"
    };
}

function craftTrigIdentity() {
    const angle = 60;
    return {
        statement: "For θ = 60° on the diagram, find sin(θ) × 2.",
        speechText: "For theta equals 60 degrees on the diagram, find sine of theta times 2.",
        answer: "1.732",
        visualLabel: "Unit circle at 60 degrees",
        renderVisual: function (canvas) {
            const ctx = canvas.getContext("2d");
            clearCanvas(ctx, canvas);
            drawUnitCircleAngle(ctx, canvas, angle);
        }
    };
}

function craftEllipseFocus() {
    return {
        statement: "Ellipse: x²/100 + y²/64 = 1. Find focal distance c (c² = a² − b², a²=100, b²=64).",
        speechText: "For the ellipse x squared over 100 plus y squared over 64 equals 1, find the focal distance c, where c squared equals a squared minus b squared.",
        answer: "6",
        visualLabel: "Ellipse with foci marked",
        renderVisual: function (canvas) {
            const ctx = canvas.getContext("2d");
            clearCanvas(ctx, canvas);
            drawGrid(ctx, canvas);
            const cx = canvas.width / 2;
            const cy = canvas.height / 2;
            ctx.strokeStyle = COLORS.accent;
            ctx.lineWidth = 2.5;
            ctx.beginPath();
            ctx.ellipse(cx, cy, 90, 60, 0, 0, 2 * Math.PI);
            ctx.stroke();
            ctx.fillStyle = COLORS.green;
            ctx.beginPath();
            ctx.arc(cx - 54, cy, 4, 0, 2 * Math.PI);
            ctx.fill();
            ctx.beginPath();
            ctx.arc(cx + 54, cy, 4, 0, 2 * Math.PI);
            ctx.fill();
            ctx.fillStyle = COLORS.muted;
            ctx.font = "11px sans-serif";
            ctx.fillText("F₁", cx - 62, cy - 10);
            ctx.fillText("F₂", cx + 48, cy - 10);
        }
    };
}

function craftPerpendicularSlope() {
    const m = 4;
    return {
        statement: "A tangent line has slope m = −1/4. Find the slope of a line perpendicular to it.",
        speechText: "A tangent line has slope m equals negative one fourth. Find the slope of a perpendicular line.",
        answer: String(m)
    };
}

function craftCircleChord() {
    return {
        statement: "A circle has radius 5. A chord of length 8 is drawn. Find the distance from the center to the chord. (Hint: half-chord = 4)",
        speechText: "A circle has radius 5. A chord of length 8 is drawn. Find the distance from the center to the chord. Half the chord is 4.",
        answer: "3",
        visualLabel: "Circle with chord",
        renderVisual: function (canvas) {
            const ctx = canvas.getContext("2d");
            clearCanvas(ctx, canvas);
            const cx = canvas.width / 2;
            const cy = canvas.height / 2;
            const r = 80;
            ctx.strokeStyle = COLORS.accent;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(cx, cy, r, 0, 2 * Math.PI);
            ctx.stroke();
            ctx.strokeStyle = COLORS.red;
            ctx.beginPath();
            ctx.moveTo(cx - 64, cy - 48);
            ctx.lineTo(cx + 64, cy - 48);
            ctx.stroke();
            ctx.strokeStyle = COLORS.green;
            ctx.setLineDash([4, 4]);
            ctx.beginPath();
            ctx.moveTo(cx, cy);
            ctx.lineTo(cx, cy - 48);
            ctx.stroke();
            ctx.setLineDash([]);
            ctx.fillStyle = COLORS.muted;
            ctx.font = "11px sans-serif";
            ctx.fillText("r = 5", cx + r + 4, cy);
            ctx.fillText("chord = 8", cx - 20, cy - 56);
        }
    };
}

/* ---------- End match & marksheet ---------- */

function formatDuration(ms) {
    const totalSec = Math.floor(ms / 1000);
    const min = Math.floor(totalSec / 60);
    const sec = totalSec % 60;
    if (min === 0) return sec + "s";
    return min + "m " + sec + "s";
}

function formatDateTime(iso) {
    const d = new Date(iso);
    return d.toLocaleString(undefined, {
        month: "short",
        day: "numeric",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit"
    });
}

function endMatch() {
    document.getElementById("game-panel").classList.add("hidden");
    document.getElementById("end-panel").classList.remove("hidden");
    answerField.removeEventListener("keydown", handleKeypress);

    const durationMs = Date.now() - gameState.matchStartMs;
    const finalScore = gameState.score.toFixed(2);
    const pct = Math.round((gameState.correctCount / config.totalQuestions) * 100);

    document.getElementById("final-score-display").textContent = finalScore;
    document.getElementById("accuracy-report").textContent =
        "Correct: " + gameState.correctCount + " / " + config.totalQuestions + " (" + pct + "% accuracy)";

    const entry = {
        matchId: markHistory.length + 1,
        playedAt: new Date().toISOString(),
        difficulty: config.difficulty,
        items: config.totalQuestions,
        timer: config.timerActive,
        negative: config.negativeActive,
        correct: gameState.correctCount,
        durationMs: durationMs,
        finalScore: finalScore
    };

    markHistory.push(entry);
    saveMarkHistory();

    const dl = document.getElementById("session-detail-list");
    dl.innerHTML =
        "<dt>Difficulty:</dt><dd>" + config.difficulty + "%</dd>" +
        "<dt>Questions:</dt><dd>" + config.totalQuestions + "</dd>" +
        "<dt>Timer:</dt><dd>" + (config.timerActive ? "On" : "Off") + "</dd>" +
        "<dt>Negative marking:</dt><dd>" + (config.negativeActive ? "−1.25" : "Off") + "</dd>" +
        "<dt>Time taken:</dt><dd>" + formatDuration(durationMs) + "</dd>" +
        "<dt>Speech mode:</dt><dd>" + (config.ttsAuto ? "Auto-read on" : "Manual") + "</dd>";

    if (config.ttsAuto) {
        speakFeedback("Match complete. Your score is " + finalScore + " points.");
    }
}

function openMarksheet() {
    marksheetBody.innerHTML = "";
    if (markHistory.length === 0) {
        marksheetBody.innerHTML =
            '<tr><td colspan="9" style="text-align:center;color:var(--text-muted);padding:24px;">' +
            "No matches saved yet. Finish a game and your settings, score, and time will appear here.</td></tr>";
    } else {
        const rows = markHistory.slice().reverse();
        rows.forEach(function (entry, idx) {
            const row = document.createElement("tr");
            const scoreNum = parseFloat(entry.finalScore);
            row.innerHTML =
                "<td>#" + entry.matchId + "</td>" +
                "<td>" + formatDateTime(entry.playedAt) + "</td>" +
                "<td>" + entry.difficulty + "%</td>" +
                "<td>" + entry.items + "</td>" +
                "<td>" + (entry.timer ? "On" : "Off") + "</td>" +
                "<td>" + (entry.negative ? "−1.25" : "Off") + "</td>" +
                "<td>" + entry.correct + "/" + entry.items + "</td>" +
                "<td>" + formatDuration(entry.durationMs) + "</td>" +
                '<td style="font-weight:700;color:' +
                (scoreNum >= 0 ? "var(--correct-green)" : "var(--wrong-red)") +
                '">' +
                entry.finalScore +
                "</td>";
            marksheetBody.appendChild(row);
        });
    }
    marksheetModal.classList.remove("hidden");
}

function resetGame() {
    cancelSpeech();
    document.getElementById("end-panel").classList.add("hidden");
    document.getElementById("setup-panel").classList.remove("hidden");
}
