/**
 * script.js — Real vs Fake Image Detection Game
 * -----------------------------------------------
 * Pure vanilla JavaScript. No frameworks, no backend.
 * All images are loaded from /images/real/ and /images/fake/
 *
 * Game flow:
 *  1. Build a shuffled list of {path, label} image objects
 *  2. Show one image per round
 *  3. User guesses "Real" or "Fake"
 *  4. Show feedback + "Next" button
 *  5. After TOTAL_ROUNDS, show final score screen
 */

'use strict';

/* ============================================================
   ── CONFIGURATION ──
   Adjust these values to match your actual image files.
   ============================================================ */

const CONFIG = {
  TOTAL_ROUNDS:   10,     // How many rounds per game

  // Number of real and fake images available in your /images/ folders.
  // The game will pick random subsets up to TOTAL_ROUNDS.
  NUM_REAL_IMAGES: 50,    // e.g. real_0.png ... real_49.png
  NUM_FAKE_IMAGES: 50,    // e.g. fake_0.png ... fake_49.png

  // File naming convention (change if your files are named differently)
  REAL_PREFIX: '../images/real/real_',
  FAKE_PREFIX: '../images/fake/fake_',
  IMG_EXTENSION: '.png',

  // Delay (ms) before showing the "Next" button after an answer
  NEXT_DELAY: 300,

  // Motivational messages by score range (percentage)
  MESSAGES: {
    90: "🧠 Outstanding! You have a sharp eye for AI artifacts. Are you secretly a GAN critic?",
    70: "🎯 Great job! You can spot most fakes, but a few slipped past your radar.",
    50: "🤔 Not bad! The WGAN definitely fooled you a few times. Keep training!",
    30: "😅 The AI had you stumped! WGANs are getting really good at this.",
     0: "🤖 The machine wins this round! Don't worry — even experts get fooled by modern GANs.",
  },
};

/* ============================================================
   ── STATE ──
   Everything that changes during a game lives here.
   ============================================================ */

const state = {
  deck:         [],   // Shuffled array of {src, label, id} objects
  currentIndex: 0,    // Which round we're on (0-based)
  score:        0,    // Number of correct guesses
  answered:     false,// Has the user answered the current round?
};

/* ============================================================
   ── DOM REFERENCES ──
   Grab all elements once at startup.
   ============================================================ */

const DOM = {
  // Scoreboard pills
  scoreDisplay:    document.getElementById('score-display'),
  accuracyDisplay: document.getElementById('accuracy-display'),

  // Progress bar
  progressText:    document.getElementById('progress-text'),
  progressFill:    document.getElementById('progress-fill'),

  // Game card
  gameCard:        document.getElementById('game-card'),

  // Image area
  loader:          document.getElementById('loader'),
  gameImage:       document.getElementById('game-image'),

  // Answer buttons
  btnReal:         document.getElementById('btn-real'),
  btnFake:         document.getElementById('btn-fake'),

  // Feedback
  feedback:        document.getElementById('feedback'),
  feedbackIcon:    document.getElementById('feedback-icon'),
  feedbackTitle:   document.getElementById('feedback-title'),
  feedbackDetail:  document.getElementById('feedback-detail'),

  // Next button
  btnNext:         document.getElementById('btn-next'),

  // Results screen
  resultsScreen:   document.getElementById('results-screen'),
  resultEmoji:     document.getElementById('result-emoji'),
  resultTitle:     document.getElementById('result-title'),
  resultScore:     document.getElementById('result-score'),
  resultSubtitle:  document.getElementById('result-subtitle'),
  resultBarFill:   document.getElementById('result-bar-fill'),
  resultMessage:   document.getElementById('result-message'),
  btnRestart:      document.getElementById('btn-restart'),
};

/* ============================================================
   ── UTILITIES ──
   ============================================================ */

/**
 * Fisher-Yates shuffle — returns a new shuffled array.
 * @param {Array} arr
 * @returns {Array}
 */
function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * Pick `n` random integers from [0, max).
 * @param {number} n
 * @param {number} max
 * @returns {number[]}
 */
function randomIndices(n, max) {
  const indices = Array.from({ length: max }, (_, i) => i);
  return shuffle(indices).slice(0, n);
}

/**
 * Get the motivational message for a given percentage score.
 * @param {number} pct — 0 to 100
 * @returns {string}
 */
function getMessage(pct) {
  const thresholds = Object.keys(CONFIG.MESSAGES)
    .map(Number)
    .sort((a, b) => b - a); // descending

  for (const t of thresholds) {
    if (pct >= t) return CONFIG.MESSAGES[t];
  }
  return CONFIG.MESSAGES[0];
}

/* ============================================================
   ── DECK BUILDER ──
   Creates a balanced, shuffled array of image descriptors.
   ============================================================ */

function buildDeck() {
  const half     = Math.ceil(CONFIG.TOTAL_ROUNDS / 2);
  const realHalf = Math.floor(CONFIG.TOTAL_ROUNDS / 2);

  // Pick random indices for real and fake images
  const realIdx = randomIndices(half,     CONFIG.NUM_REAL_IMAGES);
  const fakeIdx = randomIndices(realHalf, CONFIG.NUM_FAKE_IMAGES);

  const realCards = realIdx.map(i => ({
    src:   `${CONFIG.REAL_PREFIX}${i}${CONFIG.IMG_EXTENSION}`,
    label: 'real',
    id:    `real_${i}`,
  }));

  const fakeCards = fakeIdx.map(i => ({
    src:   `${CONFIG.FAKE_PREFIX}${i}${CONFIG.IMG_EXTENSION}`,
    label: 'fake',
    id:    `fake_${i}`,
  }));

  // Merge and shuffle, then slice to TOTAL_ROUNDS
  return shuffle([...realCards, ...fakeCards]).slice(0, CONFIG.TOTAL_ROUNDS);
}

/* ============================================================
   ── GAME LOGIC ──
   ============================================================ */

/** Initialise (or restart) the game. */
function initGame() {
  // Reset state
  state.deck         = buildDeck();
  state.currentIndex = 0;
  state.score        = 0;
  state.answered     = false;

  // Reset UI
  DOM.resultsScreen.classList.remove('show');
  DOM.gameCard.style.display = 'flex';

  updateScoreboard();
  loadRound();
}

/** Load the current round's image and reset per-round UI. */
function loadRound() {
  state.answered = false;

  const card = state.deck[state.currentIndex];

  // --- Reset UI state ---
  DOM.btnReal.disabled = false;
  DOM.btnFake.disabled = false;

  DOM.feedback.className = 'feedback';          // Remove show/correct/wrong
  DOM.btnNext.classList.remove('show');

  // Show loader, hide image
  DOM.loader.classList.remove('hidden');
  DOM.gameImage.classList.remove('loaded');
  DOM.gameImage.src = '';

  // Update progress
  updateProgress();

  // Load image
  const img = new Image();

  img.onload = () => {
    DOM.gameImage.src = card.src;
    // Small tick to allow DOM to paint src before fading in
    requestAnimationFrame(() => {
      DOM.loader.classList.add('hidden');
      DOM.gameImage.classList.add('loaded');
    });
  };

  img.onerror = () => {
    // Fallback: hide loader and show a placeholder
    DOM.loader.classList.add('hidden');
    DOM.gameImage.src = generatePlaceholderSVG(card.label);
    DOM.gameImage.classList.add('loaded');
    console.warn(`Image not found: ${card.src}. Using placeholder.`);
  };

  // Start loading
  img.src = card.src;
}

/** Called when the user clicks Real or Fake. */
function handleGuess(guess) {
  if (state.answered) return; // Prevent double-clicks
  state.answered = true;

  const card      = state.deck[state.currentIndex];
  const isCorrect = guess === card.label;

  // Update score
  if (isCorrect) state.score++;

  // Disable buttons
  DOM.btnReal.disabled = true;
  DOM.btnFake.disabled = true;

  // Show feedback
  showFeedback(isCorrect, card.label);
  updateScoreboard();

  // Show "Next" button after a short delay
  setTimeout(() => {
    DOM.btnNext.classList.add('show');
  }, CONFIG.NEXT_DELAY);
}

/** Show the feedback banner. */
function showFeedback(isCorrect, trueLabel) {
  DOM.feedback.classList.remove('correct', 'wrong', 'show');

  if (isCorrect) {
    DOM.feedbackIcon.textContent   = '✅';
    DOM.feedbackTitle.textContent  = 'Correct!';
    DOM.feedbackDetail.textContent = `It was indeed a ${trueLabel} image.`;
    DOM.feedback.classList.add('correct');
  } else {
    const wrongGuess = trueLabel === 'real' ? 'fake' : 'real';
    DOM.feedbackIcon.textContent   = '❌';
    DOM.feedbackTitle.textContent  = 'Wrong!';
    DOM.feedbackDetail.textContent = `You said ${wrongGuess}, but it was actually ${trueLabel}.`;
    DOM.feedback.classList.add('wrong');
  }

  // Trigger animation on next frame
  requestAnimationFrame(() => DOM.feedback.classList.add('show'));
}

/** Move to the next round or end the game. */
function nextRound() {
  state.currentIndex++;

  if (state.currentIndex >= CONFIG.TOTAL_ROUNDS) {
    showResults();
  } else {
    loadRound();
  }
}

/* ============================================================
   ── UI UPDATE HELPERS ──
   ============================================================ */

/** Update score pills in the header. */
function updateScoreboard() {
  const total   = state.currentIndex + (state.answered ? 1 : 0);
  const pct     = total > 0 ? Math.round((state.score / total) * 100) : 0;

  DOM.scoreDisplay.textContent    = `${state.score} / ${total}`;
  DOM.accuracyDisplay.textContent = `${pct}%`;
}

/** Update the progress bar and text. */
function updateProgress() {
  const current = state.currentIndex + 1;
  const total   = CONFIG.TOTAL_ROUNDS;
  const pct     = ((state.currentIndex) / total) * 100;

  DOM.progressText.textContent    = `Round ${current} of ${total}`;
  DOM.progressFill.style.width    = `${pct}%`;
}

/* ============================================================
   ── RESULTS SCREEN ──
   ============================================================ */

function showResults() {
  const total = CONFIG.TOTAL_ROUNDS;
  const score = state.score;
  const pct   = Math.round((score / total) * 100);

  // Determine emoji based on score
  let emoji = '😐';
  if (pct >= 90)      emoji = '🏆';
  else if (pct >= 70) emoji = '🥇';
  else if (pct >= 50) emoji = '👍';
  else if (pct >= 30) emoji = '😅';
  else                emoji = '🤖';

  let title = 'Game Over!';
  if (pct >= 90)      title = 'You\'re a Detector!';
  else if (pct >= 70) title = 'Sharp Eye!';
  else if (pct >= 50) title = 'Not Bad!';

  // Populate results screen
  DOM.resultEmoji.textContent     = emoji;
  DOM.resultTitle.textContent     = title;
  DOM.resultScore.textContent     = `${score} / ${total}`;
  DOM.resultSubtitle.textContent  = `${pct}% accuracy`;
  DOM.resultMessage.textContent   = getMessage(pct);

  // Animate bar after a tick
  setTimeout(() => {
    DOM.resultBarFill.style.width = `${pct}%`;
  }, 50);

  // Update final progress bar to 100%
  DOM.progressFill.style.width = '100%';
  DOM.progressText.textContent = `Completed ${total}/${total}`;

  // Switch screens
  DOM.gameCard.style.display = 'none';
  DOM.resultsScreen.classList.add('show');
}

/* ============================================================
   ── PLACEHOLDER FALLBACK ──
   Generates a simple SVG data URI if an image file is missing.
   Useful during development before real images are added.
   ============================================================ */

function generatePlaceholderSVG(label) {
  const isReal = label === 'real';
  const color1 = isReal ? '#a8d8f0' : '#f0b8c8';
  const color2 = isReal ? '#7cb8e0' : '#e090a8';
  const text   = isReal ? 'REAL IMAGE' : 'FAKE IMAGE';
  const emoji  = isReal ? '📷' : '🤖';

  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="260" height="260">
      <defs>
        <linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="${color1}"/>
          <stop offset="100%" stop-color="${color2}"/>
        </linearGradient>
      </defs>
      <rect width="260" height="260" fill="url(#g)" rx="8"/>
      <text x="130" y="110" text-anchor="middle" font-size="52">${emoji}</text>
      <text x="130" y="155" text-anchor="middle" font-family="sans-serif"
            font-size="14" font-weight="bold" fill="white" opacity="0.9">${text}</text>
      <text x="130" y="178" text-anchor="middle" font-family="sans-serif"
            font-size="11" fill="white" opacity="0.6">(placeholder — add images)</text>
    </svg>
  `.trim();

  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}

/* ============================================================
   ── EVENT LISTENERS ──
   ============================================================ */

DOM.btnReal.addEventListener('click',    () => handleGuess('real'));
DOM.btnFake.addEventListener('click',    () => handleGuess('fake'));
DOM.btnNext.addEventListener('click',    nextRound);
DOM.btnRestart.addEventListener('click', initGame);

// Keyboard shortcuts (accessibility)
document.addEventListener('keydown', (e) => {
  if (e.key === 'r' || e.key === 'R') DOM.btnReal.click();
  if (e.key === 'f' || e.key === 'F') DOM.btnFake.click();
  if (e.key === 'Enter' || e.key === 'ArrowRight') DOM.btnNext.click();
});

/* ============================================================
   ── BOOT ──
   ============================================================ */

// Start the game when the DOM is ready
document.addEventListener('DOMContentLoaded', initGame);
