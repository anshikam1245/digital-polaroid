/**
 * polaroid.js
 * -----------
 * Polaroid rendering module for Digital Polaroid.
 * Handles:
 *   - Building polaroid DOM cards from memory data
 *   - Film development animation sequencing
 *   - Canvas-based PNG download rendering
 *
 * Author: Anshika Mittal
 * License: MIT
 */

'use strict';

// ----------------------------------------------------------------
// MOOD COLOR MAP
// Used for the tint overlay on each polaroid and background theme.
// ----------------------------------------------------------------
const MOOD_COLORS = {
  warm:      { tint: '#e8622a', label: 'warm' },
  nostalgic: { tint: '#c8903a', label: 'nostalgic' },
  dreamy:    { tint: '#7060b0', label: 'dreamy' },
  quiet:     { tint: '#608090', label: 'quiet' },
  bright:    { tint: '#e8d020', label: 'bright' },
  midnight:  { tint: '#2030a0', label: 'midnight' },
};

// ----------------------------------------------------------------
// POLAROID BUILDER
// Creates a polaroid card DOM element from a memory object.
//
// @param {Object} memory
//   @prop {string} text       - The memory caption text
//   @prop {string} mood       - Mood key (warm, nostalgic, etc.)
//   @prop {string|null} image - Data URL of uploaded image, or null
//   @prop {string} timestamp  - Formatted timestamp string
//   @prop {number} index      - Position index (for tilt variation)
//
// @returns {HTMLElement} The fully assembled polaroid card element.
// ----------------------------------------------------------------
function buildPolaroidCard(memory) {
  const { text, mood, image, timestamp, index } = memory;

  // Calculate a subtle random tilt based on index for variety
  const tiltValues = [-3.5, 2.8, -1.8, 3.2, -2.5, 1.5, -3, 2, -1.2, 3.8];
  const tilt = tiltValues[index % tiltValues.length];

  const moodData = MOOD_COLORS[mood] || MOOD_COLORS.warm;

  // ---- Card wrapper ----
  const card = document.createElement('div');
  card.className = 'polaroid-card';
  card.style.setProperty('--tilt', `${tilt}deg`);
  card.dataset.memoryIndex = index;

  // ---- Photo area ----
  const photo = document.createElement('div');
  photo.className = 'polaroid-photo developing';

  if (image) {
    // User uploaded an image — display it fitted
    const img = document.createElement('img');
    img.src = image;
    img.alt = 'Memory photo';
    photo.appendChild(img);
  } else {
    // No image — render text-based photo area
    const textBox = document.createElement('div');
    textBox.className = 'polaroid-photo-text';
    const memText = document.createElement('p');
    memText.className = 'polaroid-memory-text';
    memText.textContent = `"${text}"`;
    textBox.appendChild(memText);
    photo.appendChild(textBox);
  }

  // Mood tint color overlay on the photo
  const tint = document.createElement('div');
  tint.className = 'polaroid-tint';
  tint.style.background = moodData.tint;
  photo.appendChild(tint);

  card.appendChild(photo);

  // ---- Caption area ----
  const caption = document.createElement('div');
  caption.className = 'polaroid-caption';

  // Caption text (the memory label, truncated via CSS)
  const captionText = document.createElement('p');
  captionText.className = 'polaroid-caption-text';
  captionText.textContent = text;
  caption.appendChild(captionText);

  // Timestamp
  const ts = document.createElement('span');
  ts.className = 'polaroid-timestamp';
  ts.textContent = timestamp;
  caption.appendChild(ts);

  card.appendChild(caption);

  // ---- Mood tag (bottom right of card) ----
  const moodTag = document.createElement('span');
  moodTag.className = 'polaroid-mood-tag';
  moodTag.textContent = moodData.label;
  card.appendChild(moodTag);

  // ---- Download button ----
  const dlBtn = document.createElement('button');
  dlBtn.className = 'polaroid-download';
  dlBtn.textContent = 'Save PNG';
  dlBtn.title = 'Download polaroid as PNG';
  dlBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    downloadPolaroid(memory, card);
  });
  card.appendChild(dlBtn);

  // ---- Trigger caption/timestamp reveal after development completes ----
  // The developing CSS animation runs for 3.5s.
  // Caption and timestamp CSS transitions are delayed to match.
  setTimeout(() => {
    captionText.classList.add('revealed');
    ts.classList.add('revealed');
  }, 100); // Add class early; CSS transition-delay handles timing

  return card;
}

// ----------------------------------------------------------------
// DOWNLOAD POLAROID AS PNG
// Uses the Canvas API to render a polaroid-styled image for export.
//
// @param {Object} memory   - The memory data object
// @param {HTMLElement} card - The DOM card element (used for sizing ref)
// ----------------------------------------------------------------
function downloadPolaroid(memory, card) {
  const canvas = document.getElementById('render-canvas');
  const ctx = canvas.getContext('2d');

  // Canvas dimensions: 440x540 (2x retina-quality render)
  const W = 440;
  const H = 540;
  canvas.width  = W;
  canvas.height = H;

  // ---- Background: polaroid paper ----
  ctx.fillStyle = '#f5f0e8';
  ctx.fillRect(0, 0, W, H);

  // ---- Border shadow effect ----
  ctx.shadowColor = 'rgba(0,0,0,0.3)';
  ctx.shadowBlur  = 18;
  ctx.shadowOffsetX = 3;
  ctx.shadowOffsetY = 6;
  ctx.fillStyle = '#f5f0e8';
  ctx.fillRect(4, 4, W - 8, H - 8);
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur  = 0;

  const photoTop    = 14;
  const photoLeft   = 14;
  const photoW      = W - 28;
  const photoH      = W - 28; // Square photo area
  const captionTop  = photoTop + photoH + 12;

  // ---- Draw photo area ----
  if (memory.image) {
    // Draw uploaded image
    const img = new Image();
    img.onload = () => {
      // Cover-fit the image in the square photo area
      const scale = Math.max(photoW / img.width, photoH / img.height);
      const sw = img.width  * scale;
      const sh = img.height * scale;
      const sx = photoLeft + (photoW - sw) / 2;
      const sy = photoTop  + (photoH - sh) / 2;

      ctx.save();
      ctx.beginPath();
      ctx.rect(photoLeft, photoTop, photoW, photoH);
      ctx.clip();
      ctx.drawImage(img, sx, sy, sw, sh);
      ctx.restore();

      // Apply mood tint over image
      drawMoodTint(ctx, memory.mood, photoLeft, photoTop, photoW, photoH);

      // Draw the rest (caption, etc.)
      drawPolaroidCaption(ctx, memory, W, captionTop);

      // Trigger download
      triggerCanvasDownload(canvas, memory.timestamp);
    };
    img.src = memory.image;
  } else {
    // Text-only photo area
    const grad = ctx.createLinearGradient(photoLeft, photoTop, photoLeft + photoW, photoTop + photoH);
    grad.addColorStop(0, '#1e1812');
    grad.addColorStop(1, '#2a211a');
    ctx.fillStyle = grad;
    ctx.fillRect(photoLeft, photoTop, photoW, photoH);

    // Draw memory text centered in photo
    ctx.fillStyle = 'rgba(240, 234, 216, 0.9)';
    ctx.font = 'italic 16px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    wrapCanvasText(ctx, `"${memory.text}"`, photoLeft + photoW / 2, photoTop + photoH / 2, photoW - 32, 24);

    drawMoodTint(ctx, memory.mood, photoLeft, photoTop, photoW, photoH);
    drawPolaroidCaption(ctx, memory, W, captionTop);
    triggerCanvasDownload(canvas, memory.timestamp);
  }
}

// Helper: draw the mood tint overlay on canvas
function drawMoodTint(ctx, mood, x, y, w, h) {
  const moodData = MOOD_COLORS[mood] || MOOD_COLORS.warm;
  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  ctx.globalAlpha = 0.18;
  ctx.fillStyle = moodData.tint;
  ctx.fillRect(x, y, w, h);
  ctx.restore();
}

// Helper: draw caption and timestamp below the photo
function drawPolaroidCaption(ctx, memory, canvasW, captionTop) {
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';

  // Caption text
  ctx.fillStyle = '#2a2018';
  ctx.font = 'italic 13px Georgia, serif';
  const maxWidth = canvasW - 28;
  const shortText = memory.text.length > 80 ? memory.text.slice(0, 80) + '…' : memory.text;
  wrapCanvasText(ctx, shortText, 14, captionTop, maxWidth, 20);

  // Timestamp
  ctx.fillStyle = '#8a7a5a';
  ctx.font = '11px "Courier New", monospace';
  ctx.fillText(memory.timestamp, 14, captionTop + 42);

  // Mood tag bottom right
  ctx.textAlign = 'right';
  ctx.fillStyle = '#b0a080';
  ctx.font = '10px "Courier New", monospace';
  ctx.fillText((MOOD_COLORS[memory.mood] || MOOD_COLORS.warm).label, canvasW - 14, captionTop + 42);
}

// Helper: wrap text onto canvas across multiple lines
function wrapCanvasText(ctx, text, x, y, maxWidth, lineHeight) {
  const words = text.split(' ');
  let line = '';
  let lineY = y;
  const maxLines = 2;
  let lineCount = 0;

  for (let i = 0; i < words.length; i++) {
    const testLine = line + words[i] + ' ';
    const metrics = ctx.measureText(testLine);
    if (metrics.width > maxWidth && i > 0) {
      ctx.fillText(line.trim(), x, lineY);
      line = words[i] + ' ';
      lineY += lineHeight;
      lineCount++;
      if (lineCount >= maxLines) break;
    } else {
      line = testLine;
    }
  }
  if (lineCount < maxLines) {
    ctx.fillText(line.trim(), x, lineY);
  }
}

// Helper: trigger browser file download from canvas
function triggerCanvasDownload(canvas, timestamp) {
  const safeTs = timestamp.replace(/[^a-zA-Z0-9]/g, '-');
  const link = document.createElement('a');
  link.download = `digital-polaroid-${safeTs}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}

// ----------------------------------------------------------------
// EXPORTS
// Expose functions needed by script.js via the global window object.
// (No module bundler used — plain vanilla JS.)
// ----------------------------------------------------------------
window.PolaroidModule = {
  buildPolaroidCard,
  downloadPolaroid,
  MOOD_COLORS,
};
