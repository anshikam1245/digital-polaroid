/**
 * script.js
 * ---------
 * Main application controller for Digital Polaroid.
 * Manages:
 *   - Boot sequence and intro animation
 *   - Step-based capture wizard (3 steps)
 *   - Image upload via FileReader API
 *   - Autofocus and shutter animations
 *   - Mood-reactive background
 *   - Memory stack management
 *   - Live clock in header
 *   - Optional ambient sound (manual activation only)
 *
 * Depends on: polaroid.js (must load first via HTML)
 *
 * Author: Anshika Mittal
 * License: MIT
 */

'use strict';

// ================================================================
// SECTION 1: DOM REFERENCES
// Cached element references to avoid repeated querySelector calls.
// ================================================================
const DOM = {
  bootOverlay:      document.getElementById('boot-overlay'),
  bootStatusText:   document.getElementById('boot-status-text'),
  flashOverlay:     document.getElementById('flash-overlay'),
  app:              document.getElementById('app'),
  atmosphere:       document.getElementById('atmosphere'),

  // Header
  headerTime:       document.getElementById('header-time'),
  soundToggle:      document.getElementById('sound-toggle'),

  // Step wizard
  capturePanel:     document.getElementById('capture-panel'),
  stepDots:         document.querySelectorAll('.step-dot'),
  step1:            document.getElementById('step-1'),
  step2:            document.getElementById('step-2'),
  step3:            document.getElementById('step-3'),

  // Step 1
  memoryText:       document.getElementById('memory-text'),
  charCount:        document.getElementById('char-count'),
  btnStep1Next:     document.getElementById('btn-step1-next'),

  // Step 2
  moodBtns:         document.querySelectorAll('.mood-btn'),
  btnStep2Back:     document.getElementById('btn-step2-back'),
  btnStep2Next:     document.getElementById('btn-step2-next'),

  // Step 3
  imageUpload:      document.getElementById('image-upload'),
  uploadZone:       document.getElementById('upload-zone'),
  uploadPlaceholder:document.getElementById('upload-placeholder'),
  uploadPreview:    document.getElementById('upload-preview'),
  previewImg:       document.getElementById('preview-img'),
  removeImage:      document.getElementById('remove-image'),
  btnStep3Back:     document.getElementById('btn-step3-back'),
  btnCapture:       document.getElementById('btn-capture'),

  // Autofocus
  autofocusAnim:    document.getElementById('autofocus-anim'),

  // Memory stack
  memoryStack:      document.getElementById('memory-stack'),
  polaroidWall:     document.getElementById('polaroid-wall'),
  btnNewCapture:    document.getElementById('btn-new-capture'),

  // Persistent action panel
  actionPanel:          document.getElementById('action-panel'),
  actionNewCapture:     document.getElementById('action-new-capture'),
  actionDownloadLatest: document.getElementById('action-download-latest'),
  actionSoundToggle:    document.getElementById('action-sound-toggle'),
  actionSoundLabel:     document.getElementById('action-sound-label'),
};

// ================================================================
// SECTION 2: APPLICATION STATE
// Single state object for all mutable data.
// ================================================================
const state = {
  currentStep:    1,       // Active step in the wizard (1, 2, or 3)
  selectedMood:   null,    // String: 'warm' | 'nostalgic' | ...
  uploadedImage:  null,    // Data URL string of uploaded image, or null
  memories:       [],      // Array of captured memory objects
  soundEnabled:   false,   // Whether ambient sound is active
  audioCtx:       null,    // Web Audio context (lazy-created)
};

// ================================================================
// SECTION 3: BOOT SEQUENCE
// Simulates a camera startup sequence before showing the UI.
// ================================================================

/**
 * runBootSequence
 * Runs through status messages, then fades out the boot overlay
 * and reveals the main application.
 */
function runBootSequence() {
  const statusMessages = [
    { text: 'INITIALIZING...', delay: 0 },
    { text: 'LOADING SENSOR...', delay: 700 },
    { text: 'CALIBRATING LENS...', delay: 1400 },
    { text: 'MEMORY SYSTEM OK', delay: 2100 },
    { text: 'READY.', delay: 2700 },
  ];

  statusMessages.forEach(({ text, delay }) => {
    setTimeout(() => {
      DOM.bootStatusText.textContent = text;
    }, delay);
  });

  // Fade out boot overlay and show app after sequence completes
  setTimeout(() => {
    DOM.bootOverlay.classList.add('fade-out');

    // FIX: Immediately kill pointer-events so the fading overlay
    // cannot block interaction even during the 0.8s opacity transition.
    DOM.bootOverlay.style.pointerEvents = 'none';

    DOM.app.classList.remove('hidden');

    // FIX: Use transitionend instead of a hardcoded second timeout.
    // This guarantees display:none fires exactly when the CSS opacity
    // transition completes, with no race condition.
    DOM.bootOverlay.addEventListener('transitionend', () => {
      DOM.bootOverlay.style.display = 'none';
    }, { once: true });

    // Slight delay so the app fade-in begins after overlay starts fading
    setTimeout(() => {
      DOM.app.classList.add('visible');
    }, 100);
  }, 3400);
}

// ================================================================
// SECTION 4: LIVE CLOCK
// Updates the header timestamp every second.
// ================================================================
function updateClock() {
  const now  = new Date();
  const hh   = String(now.getHours()).padStart(2, '0');
  const mm   = String(now.getMinutes()).padStart(2, '0');
  const ss   = String(now.getSeconds()).padStart(2, '0');
  DOM.headerTime.textContent = `${hh}:${mm}:${ss}`;
}

// ================================================================
// SECTION 5: STEP NAVIGATION
// Controls progression between wizard steps.
// ================================================================

/**
 * goToStep
 * Transitions the wizard to the given step number.
 *
 * @param {number} stepNum - Target step (1, 2, or 3)
 */
function goToStep(stepNum) {
  // Hide all panels
  DOM.step1.classList.remove('active');
  DOM.step2.classList.remove('active');
  DOM.step3.classList.remove('active');

  // Show target panel
  const targetPanel = document.getElementById(`step-${stepNum}`);
  if (targetPanel) targetPanel.classList.add('active');

  // Update step indicator dots
  DOM.stepDots.forEach((dot, i) => {
    const dotStep = i + 1;
    dot.classList.remove('active', 'done');
    if (dotStep === stepNum) dot.classList.add('active');
    if (dotStep < stepNum)   dot.classList.add('done');
  });

  state.currentStep = stepNum;
}

// ================================================================
// SECTION 6: IMAGE UPLOAD HANDLING
// Uses FileReader API to convert the selected file to a data URL.
// ================================================================

/**
 * handleImageUpload
 * Reads the selected image file and stores it in state.
 *
 * @param {File} file - The File object from the input element
 */
function handleImageUpload(file) {
  if (!file || !file.type.startsWith('image/')) return;

  const reader = new FileReader();

  reader.onload = (e) => {
    state.uploadedImage = e.target.result;

    // Show preview, hide placeholder
    DOM.previewImg.src = state.uploadedImage;
    DOM.uploadPlaceholder.classList.add('hidden');
    DOM.uploadPreview.classList.remove('hidden');
  };

  reader.onerror = () => {
    console.error('FileReader: Failed to read image file.');
  };

  reader.readAsDataURL(file);
}

/**
 * clearImageUpload
 * Removes the currently uploaded image and resets the upload zone.
 */
function clearImageUpload() {
  state.uploadedImage = null;
  DOM.previewImg.src = '';
  DOM.imageUpload.value = '';
  DOM.uploadPreview.classList.add('hidden');
  DOM.uploadPlaceholder.classList.remove('hidden');
}

// ================================================================
// SECTION 7: MOOD SELECTION & ATMOSPHERE
// Updates the selected mood and applies the CSS body class.
// ================================================================

/**
 * selectMood
 * Marks the chosen mood button as selected and applies the
 * mood class to the body for the atmosphere transition.
 *
 * @param {string} mood - The mood key string
 */
function selectMood(mood) {
  state.selectedMood = mood;

  // Update button states
  DOM.moodBtns.forEach((btn) => {
    btn.classList.toggle('selected', btn.dataset.mood === mood);
  });

  // Remove all mood classes and apply the new one
  document.body.className = document.body.className
    .replace(/\bmood-\S+/g, '')
    .trim();
  document.body.classList.add(`mood-${mood}`);

  // Enable the Next button now that a mood is chosen
  DOM.btnStep2Next.disabled = false;
}

// ================================================================
// SECTION 8: CAPTURE FLOW
// Coordinates the autofocus -> flash -> polaroid creation sequence.
// ================================================================

/**
 * triggerCapture
 * Runs the full capture sequence:
 *   1. Show autofocus animation
 *   2. Trigger screen flash
 *   3. (Optionally) play shutter click sound
 *   4. Create and display the polaroid
 *   5. Show the memory stack
 */
function triggerCapture() {
  const text = DOM.memoryText.value.trim();

  // Validation: ensure some text was entered
  if (!text) {
    DOM.memoryText.focus();
    return;
  }

  // Build memory object
  const memory = {
    text,
    mood:      state.selectedMood || 'warm',
    image:     state.uploadedImage,
    timestamp: formatTimestamp(new Date()),
    index:     state.memories.length,
  };

  // Step 1: Show autofocus animation
  DOM.autofocusAnim.classList.remove('hidden');

  setTimeout(() => {
    DOM.autofocusAnim.classList.add('hidden');

    // Step 2: Trigger screen flash
    DOM.flashOverlay.classList.add('flash-active');

    // Play shutter sound if enabled
    if (state.soundEnabled && state.audioCtx) {
      playShutterSound();
    }

    // Remove flash class after animation ends
    DOM.flashOverlay.addEventListener('animationend', () => {
      DOM.flashOverlay.classList.remove('flash-active');
    }, { once: true });

    // Step 3: Add polaroid to stack after flash
    setTimeout(() => {
      addMemoryToStack(memory);
    }, 200);

  }, 600); // Autofocus duration
}

/**
 * addMemoryToStack
 * Pushes a memory into the state array and renders it as a polaroid card.
 * After the first capture the memory wall stays visible permanently —
 * the capture panel slides back in when the user clicks "Capture Another".
 *
 * @param {Object} memory - The memory data object
 */
function addMemoryToStack(memory) {
  state.memories.push(memory);

  // Build polaroid DOM card via the PolaroidModule
  const card = window.PolaroidModule.buildPolaroidCard(memory);
  DOM.polaroidWall.prepend(card); // Most recent memory appears first

  // Hide the capture wizard — the user has completed a capture
  DOM.capturePanel.classList.add('hidden');

  // Show the memory stack section (stays visible from now on)
  DOM.memoryStack.classList.remove('hidden');

  // Show the persistent action panel (hidden until first capture)
  DOM.actionPanel.classList.remove('hidden');

  // Update the Download Latest button to target this newest memory
  updateDownloadLatestButton();

  // Scroll to top so the user sees the freshly developed polaroid
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

// ================================================================
// SECTION 9: RESET WIZARD
// Clears all form state to allow a fresh capture.
// ================================================================

/**
 * resetWizard
 * Resets the step wizard back to step 1 with cleared inputs.
 * The memory stack remains visible — existing polaroids are preserved.
 * The capture panel slides back in above the wall.
 */
function resetWizard() {
  // Clear all form inputs
  DOM.memoryText.value = '';
  DOM.charCount.textContent = '0';
  clearImageUpload();

  // Deselect mood and re-disable the Next button
  DOM.moodBtns.forEach((btn) => btn.classList.remove('selected'));
  DOM.btnStep2Next.disabled = true;
  state.selectedMood = null;

  // Return wizard to step 1
  goToStep(1);

  // Show capture panel again — memory stack remains visible below it
  DOM.capturePanel.classList.remove('hidden');

  // Scroll up so the user sees the fresh wizard at the top
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

// ================================================================
// SECTION 10: AMBIENT SOUND (Web Audio API)
// Creates a subtle ambient drone when activated.
// IMPORTANT: Only activates on explicit user interaction.
// ================================================================

/**
 * initAudioContext
 * Lazily creates the Web Audio context on first user activation.
 */
function initAudioContext() {
  if (!state.audioCtx) {
    state.audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  }
  // Resume if suspended (browser policy requires user gesture first)
  if (state.audioCtx.state === 'suspended') {
    state.audioCtx.resume();
  }
}

/**
 * playShutterSound
 * Synthesizes a brief shutter click using the Web Audio API.
 */
function playShutterSound() {
  const ctx = state.audioCtx;
  if (!ctx) return;

  // Short noise burst to simulate shutter click
  const bufferSize = ctx.sampleRate * 0.06; // 60ms of noise
  const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
  const data   = buffer.getChannelData(0);

  for (let i = 0; i < bufferSize; i++) {
    // Decaying noise envelope
    const envelope = 1 - (i / bufferSize);
    data[i] = (Math.random() * 2 - 1) * envelope * 0.5;
  }

  const source = ctx.createBufferSource();
  source.buffer = buffer;

  // High-pass filter for clicky character
  const filter = ctx.createBiquadFilter();
  filter.type = 'highpass';
  filter.frequency.value = 2000;

  const gain = ctx.createGain();
  gain.gain.value = 0.6;

  source.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);
  source.start();
}

/**
 * toggleAmbientSound
 * Toggles the ambient sound state on/off.
 * Updates both the header toggle and the action panel button via
 * updateActionSoundUI() to keep them in sync at all times.
 */
function toggleAmbientSound() {
  if (!state.soundEnabled) {
    // First activation: initialize the audio context
    initAudioContext();
    state.soundEnabled = true;
  } else {
    state.soundEnabled = false;
  }
  // Sync all sound UI elements to the new state
  updateActionSoundUI();
}

// ================================================================
// SECTION 11: UTILITY FUNCTIONS
// ================================================================

/**
 * formatTimestamp
 * Returns a formatted timestamp string for a Date object.
 *
 * @param {Date} date
 * @returns {string} e.g. "2024.03.15 — 14:32"
 */
function formatTimestamp(date) {
  const yyyy = date.getFullYear();
  const mm   = String(date.getMonth() + 1).padStart(2, '0');
  const dd   = String(date.getDate()).padStart(2, '0');
  const hh   = String(date.getHours()).padStart(2, '0');
  const min  = String(date.getMinutes()).padStart(2, '0');
  return `${yyyy}.${mm}.${dd} — ${hh}:${min}`;
}

/**
 * updateDownloadLatestButton
 * Enables the "Download Latest PNG" action panel button and wires it
 * to the most recently captured memory. Called after each capture.
 * The button re-runs downloadPolaroid each time it is clicked,
 * always targeting state.memories[state.memories.length - 1].
 */
function updateDownloadLatestButton() {
  // Remove any previously attached handler by replacing the element
  // with a clone — avoids stacking duplicate event listeners.
  const oldBtn = DOM.actionDownloadLatest;
  const newBtn = oldBtn.cloneNode(true);
  oldBtn.parentNode.replaceChild(newBtn, oldBtn);

  // Update the cached reference
  DOM.actionDownloadLatest = newBtn;

  newBtn.addEventListener('click', () => {
    const latest = state.memories[state.memories.length - 1];
    if (latest) {
      window.PolaroidModule.downloadPolaroid(latest, null);
    }
  });
}

/**
 * updateActionSoundUI
 * Syncs both the header sound toggle and the action panel sound
 * button to reflect the current state.soundEnabled value.
 */
function updateActionSoundUI() {
  // Header toggle (existing)
  const offSpan = DOM.soundToggle.querySelector('.sound-off');
  const onSpan  = DOM.soundToggle.querySelector('.sound-on');
  if (state.soundEnabled) {
    offSpan.classList.add('hidden');
    onSpan.classList.remove('hidden');
  } else {
    onSpan.classList.add('hidden');
    offSpan.classList.remove('hidden');
  }

  // Action panel button
  if (DOM.actionSoundLabel) {
    DOM.actionSoundLabel.textContent = state.soundEnabled ? 'SFX ON' : 'SFX OFF';
  }
  if (DOM.actionSoundToggle) {
    DOM.actionSoundToggle.classList.toggle('sound-active', state.soundEnabled);
    // Update the icon character: filled square when on, dash when off
    const iconEl = DOM.actionSoundToggle.querySelector('.action-btn-icon');
    if (iconEl) {
      iconEl.textContent = state.soundEnabled ? '\u25A0' : '\u25AC';
    }
  }
}

// ================================================================
// SECTION 12: EVENT LISTENERS
// All user interaction bindings.
// ================================================================
function bindEvents() {

  // ---- Step 1: Text input and character counter ----
  DOM.memoryText.addEventListener('input', () => {
    DOM.charCount.textContent = DOM.memoryText.value.length;
  });

  DOM.btnStep1Next.addEventListener('click', () => {
    if (DOM.memoryText.value.trim().length > 0) {
      goToStep(2);
    } else {
      DOM.memoryText.focus();
    }
  });

  // Allow Enter + Shift to add newline, Enter alone advances step
  DOM.memoryText.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (DOM.memoryText.value.trim().length > 0) goToStep(2);
    }
  });

  // ---- Step 2: Mood selection ----
  DOM.moodBtns.forEach((btn) => {
    btn.addEventListener('click', () => selectMood(btn.dataset.mood));
  });

  DOM.btnStep2Back.addEventListener('click', () => goToStep(1));
  DOM.btnStep2Next.addEventListener('click', () => goToStep(3));

  // ---- Step 3: Image upload ----
  DOM.imageUpload.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (file) handleImageUpload(file);
  });

  DOM.removeImage.addEventListener('click', (e) => {
    e.stopPropagation();
    clearImageUpload();
  });

  // Drag-and-drop support for upload zone
  DOM.uploadZone.addEventListener('dragover', (e) => {
    e.preventDefault();
    DOM.uploadZone.classList.add('drag-over');
  });

  DOM.uploadZone.addEventListener('dragleave', () => {
    DOM.uploadZone.classList.remove('drag-over');
  });

  DOM.uploadZone.addEventListener('drop', (e) => {
    e.preventDefault();
    DOM.uploadZone.classList.remove('drag-over');
    const file = e.dataTransfer.files[0];
    if (file) handleImageUpload(file);
  });

  DOM.btnStep3Back.addEventListener('click', () => goToStep(2));
  DOM.btnCapture.addEventListener('click', triggerCapture);

  // ---- Stack header "Capture Another" button ----
  DOM.btnNewCapture.addEventListener('click', resetWizard);

  // ---- Sound toggle (header) ----
  DOM.soundToggle.addEventListener('click', toggleAmbientSound);

  // ---- Persistent action panel buttons ----
  // "Capture Another Memory" — shows capture wizard, keeps existing stack
  DOM.actionNewCapture.addEventListener('click', resetWizard);

  // "Download Latest PNG" — wired dynamically after each capture
  // (see updateDownloadLatestButton). Initial state: no-op until first capture.
  DOM.actionDownloadLatest.addEventListener('click', () => {
    const latest = state.memories[state.memories.length - 1];
    if (latest) window.PolaroidModule.downloadPolaroid(latest, null);
  });

  // Sound toggle (action panel) — delegates to the same handler
  DOM.actionSoundToggle.addEventListener('click', toggleAmbientSound);

}

// ================================================================
// SECTION 13: INITIALISATION
// Entry point called on DOMContentLoaded.
// ================================================================
function init() {
  // Start the live clock
  updateClock();
  setInterval(updateClock, 1000);

  // Bind all event listeners
  bindEvents();

  // Run the boot sequence animation
  runBootSequence();
}

// Wait for DOM to be fully parsed before initializing
document.addEventListener('DOMContentLoaded', init);
