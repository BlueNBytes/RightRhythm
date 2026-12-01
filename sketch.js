const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");

// ── LANE CONFIGURATION ──
const LANES = [
    { key: "d", x: 100, color: "#5ce1e6", label: "D" },
    { key: "f", x: 200, color: "#ffffff", label: "F" },
    { key: "j", x: 300, color: "#71c6e2", label: "J" },
    { key: "k", x: 400, color: "#ffd447", label: "K" }
];

const LANES2 = [
   { key: "ArrowLeft", x: 100, color: "#5ce1e6", label: "←" }, 
   { key: "ArrowDown", x: 200, color: "#ffffff", label: "↓" }, 
   { key: "ArrowUp", x: 300, color: "#71c6e2", label: "↑" }, 
   { key: "ArrowRight", x: 400, color: "#ffd447", label: "→" }
];

const TARGET_Y = 530;
const NOTE_SPEED = 0.4;
const HIT_WINDOW = 250;

// ── KEYBIND STATE ──
let activeLanes = LANES; // default: DFJK

// ── GAME STATE ──
let notes = [];
let originalNotes = [];
let score = 0;
let combo = 0;
let maxCombo = 0;
let totalNotes = 0;
let perfectHits = 0;
let goodHits = 0;
let missCount = 0;
let isPlaying = false;
let gameStartTime = 0;
let audioCtx = null;
let currentSongId = null;
let songAudio = null;
let countdownTimer = null;
let audioHasEnded = false;
let audioEndedOffset = 0;
let audioEndedPerfTime = 0;
let audioPlaybackBlocked = false;

// ── VISUAL TIMERS ──
let laneFlashes = [0, 0, 0, 0];

// ── KEYBIND SWITCHING ──
function setKeybinds(mode) {
    if (isPlaying) return; // don't allow switching mid-track
    activeLanes = (mode === "Lane2") ? LANES2 : LANES;
    localStorage.setItem('rhythmrush_keybinds', mode);
    drawLanes(); // redraw immediately so labels update
}

function loadSavedKeybinds() {
    const saved = localStorage.getItem('rhythmrush_keybinds') || 'Lanes';
    activeLanes = (saved === 'Lane2') ? LANES2 : LANES;
    const select = document.getElementById('choices');
    if (select) select.value = saved;
}

// ── DRAWING ──
function drawLanes() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Deep navy backdrop
    const bg = ctx.createLinearGradient(0, 0, 0, canvas.height);
    bg.addColorStop(0, "#0a1128");
    bg.addColorStop(1, "#162340");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const now = performance.now();

    // Slow-drifting hazard-tape stripes (matches the site background)
    ctx.save();
    ctx.strokeStyle = "rgba(113, 198, 226, 0.07)";
    ctx.lineWidth = 18;
    const shift = (now / 45) % 90;
    for (let x = -canvas.height - 90 + shift; x < canvas.width + 90; x += 90) {
        ctx.beginPath();
        ctx.moveTo(x, canvas.height);
        ctx.lineTo(x + canvas.height * 0.45, 0);
        ctx.stroke();
    }
    ctx.restore();

    activeLanes.forEach((lane, i) => {
        // Lane separator lines
        ctx.strokeStyle = "rgba(92, 225, 230, 0.28)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(lane.x - 45, 0);
        ctx.lineTo(lane.x - 45, canvas.height);
        ctx.stroke();

        if (i === activeLanes.length - 1) {
            ctx.beginPath();
            ctx.moveTo(lane.x + 45, 0);
            ctx.lineTo(lane.x + 45, canvas.height);
            ctx.stroke();
        }

        // Key-press flash: colour rises from the hit line
        let pulse = 0;
        if (laneFlashes[i] > now) {
            pulse = Math.min(1, (laneFlashes[i] - now) / 160);
            const grad = ctx.createLinearGradient(0, TARGET_Y, 0, TARGET_Y - 260);
            grad.addColorStop(0, hexToRgba(lane.color, 0.38 * pulse));
            grad.addColorStop(1, hexToRgba(lane.color, 0));
            ctx.fillStyle = grad;
            ctx.fillRect(lane.x - 45, TARGET_Y - 260, 90, 300);
        }

        // Target receptor (swells when pressed)
        ctx.fillStyle = "rgba(255, 255, 255, 0.06)";
        ctx.strokeStyle = lane.color;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(lane.x, TARGET_Y, 22 + 6 * pulse, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Key label
        ctx.fillStyle = "#ffffff";
        ctx.font = "15px 'Permanent Marker', 'Outfit', sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(lane.label, lane.x, TARGET_Y + 1);
    });

    // Horizontal target line
    ctx.strokeStyle = "rgba(92, 225, 230, 0.55)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(50, TARGET_Y);
    ctx.lineTo(450, TARGET_Y);
    ctx.stroke();
}

function hexToRgba(hex, a) {
    const n = parseInt(hex.slice(1), 16);
    return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

function drawNote(lane, noteY) {
    const laneData = activeLanes[lane];

    // Ink outline
    ctx.fillStyle = "#000000";
    ctx.beginPath();
    ctx.arc(laneData.x, noteY, 21, 0, Math.PI * 2);
    ctx.fill();

    // Coloured body
    ctx.fillStyle = laneData.color;
    ctx.beginPath();
    ctx.arc(laneData.x, noteY, 17, 0, Math.PI * 2);
    ctx.fill();

    // White inner ring + highlight, like the poster lettering
    ctx.strokeStyle = "rgba(255, 255, 255, 0.85)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(laneData.x, noteY, 12, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = "rgba(255, 255, 255, 0.55)";
    ctx.beginPath();
    ctx.arc(laneData.x - 6, noteY - 6, 3, 0, Math.PI * 2);
    ctx.fill();
}

// ── INITIALIZE ──
async function initGame() {
    loadSavedKeybinds();
    drawLanes();
    updateRating("READY", "#71c6e2");

    combo = 0;
    maxCombo = 0;
    perfectHits = 0;
    goodHits = 0;
    missCount = 0;
    updateComboUI();

    const btn = document.getElementById("btn");
    if (btn) {
        btn.innerText = "Start Track";
        btn.style.display = "inline-flex";
        btn.onclick = startGame;
    }

    const overlay = document.getElementById("resultsOverlay");
    if (overlay) overlay.classList.remove("visible");

    try {
        const urlParams = new URLSearchParams(window.location.search);
        const songParam = urlParams.get('song') || 'songs/cosmic_hyperdrive.json';
        const isCustom = urlParams.get('custom') === 'true';

        let songData = null;

        if (isCustom) {
            songData = await loadCustomChart();
            if (!songData) {
                const rawCustom = sessionStorage.getItem('custom_chart');
                songData = rawCustom ? JSON.parse(rawCustom) : null;
            }
            if (!songData) throw new Error("No custom chart found.");
        } else {
            const response = await fetch(songParam);
            if (!response.ok) {
                // Fallback to demo_song.json if path not found
                const fallback = await fetch('demo_song.json');
                if (!fallback.ok) throw new Error(`HTTP error! status: ${response.status}`);
                songData = await fallback.json();
            } else {
                songData = await response.json();
            }
        }

        songData = normalizeChart(songData);
        currentSongId = songData.id || songData.songTitle;

        if (songAudio) songAudio.pause();
        songAudio = songData.audioData ? new Audio(songData.audioData) : null;
        audioHasEnded = false;
        audioPlaybackBlocked = false;
        if (songAudio) {
            songAudio.addEventListener('ended', () => {
                // currentTime freezes once playback ends, so switch to a
                // performance.now()-based clock picking up from that point,
                // otherwise trailing notes (after the audio's raw duration)
                // can never be scored and the game hangs indefinitely.
                audioHasEnded = true;
                audioEndedOffset = songAudio.currentTime * 1000;
                audioEndedPerfTime = performance.now();
            });
        }

        const titleEl = document.getElementById("songTitleText");
        if (titleEl) titleEl.innerText = songData.songTitle || "Unknown Track";

        const artistEl = document.getElementById("songArtistText");
        if (artistEl) artistEl.innerText = songData.artist ? `by ${songData.artist}` : "";

        const hs = localStorage.getItem('highscore_' + currentSongId) || 0;
        const hsEl = document.getElementById("highScoreText");
        if (hsEl) hsEl.innerText = hs;

        originalNotes = preparePlaybackNotes(JSON.parse(JSON.stringify(songData.notes)));
        notes = JSON.parse(JSON.stringify(originalNotes));
        totalNotes = originalNotes.length;

        console.log(`Loaded chart: ${songData.songTitle} (${totalNotes} notes)`);
    } catch (error) {
        console.error("Failed to load chart:", error);
        updateRating("LOAD ERROR", "#ff5c7a");
        if (btn) {
            btn.style.display = "inline-flex";
            btn.innerText = "Retry";
            btn.onclick = initGame;
        }
    }
}

// ── START GAME ──
function startGame() {
    if (!audioCtx) {
        audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    }
    if (audioCtx.state === 'suspended') {
        audioCtx.resume();
    }

    if (originalNotes.length > 0) {
        notes = JSON.parse(JSON.stringify(originalNotes));
    }

    const btn = document.getElementById("btn");
    if (btn) btn.style.display = "none";

    const overlay = document.getElementById("resultsOverlay");
    if (overlay) overlay.classList.remove("visible");

    score = 0;
    combo = 0;
    maxCombo = 0;
    perfectHits = 0;
    goodHits = 0;
    missCount = 0;
    audioHasEnded = false;
    audioPlaybackBlocked = false;

    updateComboUI();
    document.getElementById("scoreText").innerText = "0";
    clearInterval(countdownTimer);
    let secondsLeft = 3;
    drawCountdown(secondsLeft);
    countdownTimer = setInterval(() => {
        secondsLeft--;
        drawCountdown(secondsLeft);
        if (secondsLeft <= 0) {
            clearInterval(countdownTimer);
            updateRating("GO", "#5ce1e6");
            isPlaying = true;
            gameStartTime = performance.now();
            if (songAudio) {
                songAudio.currentTime = 0;
                songAudio.play().catch(error => {
                    console.warn("Chart audio could not start.", error);
                    // Fall back fully to the performance-timer clock instead
                    // of hanging on a stalled currentTime of 0.
                    audioPlaybackBlocked = true;
                });
            }
            requestAnimationFrame(gameLoop);
        }
    }, 1000);
}

function drawCountdown(secondsLeft) {
    drawLanes();
    ctx.fillStyle = "#ffd447";
    ctx.font = "54px 'Permanent Marker', 'Outfit', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(secondsLeft > 0 ? secondsLeft : "GO!", 250, TARGET_Y - 120);
}

function getPlaybackTime(timestamp) {
    if (songAudio && !audioPlaybackBlocked) {
        if (audioHasEnded) {
            // Audio's currentTime is frozen at its duration; keep the game
            // clock moving so trailing notes can still be hit/missed and
            // the track can actually finish.
            return audioEndedOffset + (timestamp - audioEndedPerfTime);
        }
        return songAudio.currentTime * 1000;
    }
    return timestamp - gameStartTime;
}

// ── GAME LOOP ──
function gameLoop(timestamp) {
    if (!isPlaying) return;

    const currentTime = getPlaybackTime(timestamp);

    drawLanes();

    // Draw & update notes
    for (let i = notes.length - 1; i >= 0; i--) {
        const note = notes[i];
        const msRemaining = note.targetTime - currentTime;
        const noteY = TARGET_Y - (msRemaining * NOTE_SPEED);

        // Missed
        if (msRemaining < -HIT_WINDOW) {
            notes.splice(i, 1);
            onMiss();
            continue;
        }

        if (noteY > -25 && noteY < canvas.height + 25) {
            drawNote(note.lane, noteY);
        }
    }

    // Combo counter
    if (combo > 1) {
        ctx.fillStyle = "#ffd447";
        ctx.font = "28px 'Permanent Marker', 'Outfit', sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(`${combo}x`, 250, 50);

        ctx.fillStyle = "#7f93b8";
        ctx.font = "11px 'Outfit', sans-serif";
        ctx.fillText("COMBO", 250, 68);
    }

    // End of track
    if (notes.length === 0) {
        isPlaying = false;
        showResults();
        return;
    }

    requestAnimationFrame(gameLoop);
}

// ── INPUT HANDLING ──
// Keys that either lane layout could use (DFJK or arrow keys). Space/PageUp/
// PageDown/Home/End are also blocked while a track is active since browsers
// scroll on those too, and none of them are needed to play.
const SCROLL_KEYS = new Set([
    "arrowup", "arrowdown", "arrowleft", "arrowright",
    "d", "f", "j", "k", " ", "spacebar", "pageup", "pagedown", "home", "end"
]);

window.addEventListener("keydown", (e) => {
    const keyHit = e.key.toLowerCase();

    // Stop the browser from scrolling the page on arrow keys / space while a
    // track is in progress, but never hijack keys while the player is
    // typing into an input, select, or textarea (e.g. the keybind picker).
    const target = e.target;
    const isFormField = target && /^(input|select|textarea)$/i.test(target.tagName);
    if (isPlaying && !isFormField && SCROLL_KEYS.has(keyHit)) {
        e.preventDefault();
    }

    if (!isPlaying) return;

    const laneIndex = activeLanes.findIndex(l => l.key.toLowerCase() === keyHit);

    if (laneIndex === -1) return;

    laneFlashes[laneIndex] = performance.now() + 120;

    const tapTime = getPlaybackTime(performance.now());
    const noteIndex = notes.findIndex(n => n.lane === laneIndex);

    if (noteIndex !== -1) {
        const note = notes[noteIndex];
        const delta = Math.abs(tapTime - note.targetTime);

        if (delta <= HIT_WINDOW) {
            notes.splice(noteIndex, 1);
            beep(laneIndex, note.pitch);

            if (delta < 40) {
                combo++;
                perfectHits++;
                const bonus = Math.min(combo, 20);
                score += 100 + (bonus * 5);
                updateRating("PERFECT", "#5ce1e6");
            } else if (delta < 100) {
                combo++;
                goodHits++;
                const bonus = Math.min(combo, 20);
                score += 50 + (bonus * 2);
                updateRating("GOOD", "#ffffff");
            } else {
                onMiss();
            }

            maxCombo = Math.max(maxCombo, combo);
            document.getElementById("scoreText").innerText = score;
            updateComboUI();
        }
    }
});

function onMiss() {
    combo = 0;
    missCount++;
    updateRating("MISS", "#ff5c7a");
    updateComboUI();
}

// ── RESULTS ──
function showResults() {
    if (songAudio) songAudio.pause();
    saveHighScore();

    const accuracy = totalNotes > 0
        ? Math.round(((perfectHits + goodHits) / totalNotes) * 100)
        : 0;

    if (window.RhythmDB) {
        RhythmDB.recordScore({
            score,
            songId: currentSongId,
            mode: "solo",
            accuracy,
            maxCombo
        });
    }

    let grade = "F";
    let gradeColor = "#ff5c7a";
    if (accuracy >= 95 && missCount === 0) { grade = "S+"; gradeColor = "#ffd447"; }
    else if (accuracy >= 90) { grade = "S"; gradeColor = "#ffd447"; }
    else if (accuracy >= 80) { grade = "A"; gradeColor = "#5ce1e6"; }
    else if (accuracy >= 70) { grade = "B"; gradeColor = "#ffffff"; }
    else if (accuracy >= 60) { grade = "C"; gradeColor = "#71c6e2"; }
    else if (accuracy >= 40) { grade = "D"; gradeColor = "#ff9f5c"; }

    updateRating(`GRADE: ${grade}`, gradeColor);

    const overlay = document.getElementById("resultsOverlay");
    if (overlay) {
        document.getElementById("resultGrade").innerText = grade;
        document.getElementById("resultGrade").style.color = gradeColor;
        document.getElementById("resultScore").innerText = score.toLocaleString();
        document.getElementById("resultMaxCombo").innerText = maxCombo + "x";
        document.getElementById("resultPerfects").innerText = perfectHits;
        document.getElementById("resultGoods").innerText = goodHits;
        document.getElementById("resultMisses").innerText = missCount;
        document.getElementById("resultAccuracy").innerText = accuracy + "%";
        overlay.classList.add("visible");
    }

    const btn = document.getElementById("btn");
    if (btn) {
        btn.style.display = "inline-flex";
        btn.innerText = "Play Again";
        btn.onclick = startGame;
    }
}

function saveHighScore() {
    if (currentSongId) {
        const hs = parseInt(localStorage.getItem('highscore_' + currentSongId) || 0);
        if (score > hs) {
            localStorage.setItem('highscore_' + currentSongId, score);
            const hsEl = document.getElementById("highScoreText");
            if (hsEl) hsEl.innerText = score;
            updateRating("NEW HIGH SCORE", "#ffd447");
        }
    }
}

function updateComboUI() {
    const comboEl = document.getElementById("comboText");
    if (comboEl) {
        comboEl.innerText = combo + "x";
    }
}

function updateRating(text, color) {
    const el = document.getElementById("ratingText");
    if (el) {
        el.innerText = text;
        el.style.color = color;
    }
}

function beep(laneIndex = 0, pitch) {
    if (!audioCtx) return;
    let osc = audioCtx.createOscillator();
    let gain = audioCtx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(frequencyForPitch(pitch, laneIndex), audioCtx.currentTime);
    gain.gain.setValueAtTime(0.12, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.1);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + 0.1);
}
