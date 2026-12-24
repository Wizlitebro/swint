import { useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { Download, Image as ImageIcon, ImagePlus, Printer, QrCode, RefreshCw, ScanLine, Trash2 } from 'lucide-react';

const TEMPLATES = [
  { id: 'green-menu', name: 'Green Menu', color: '#075c38', accent: '#ffffff', module: 'rounded', label: 'SCAN ME' },
  { id: 'blue-dots', name: 'Blue Dots', color: '#123b9b', accent: '#ffffff', module: 'dots', label: '' },
  {
    id: 'fedpoly-nekede',
    name: 'FedPoly Nekede',
    color: '#f97316',
    accent: '#0ea5e9',
    module: 'dots',
    label: 'SCAN ME',
    frame: 'card',
  },
  { id: 'orange', name: 'Orange Frame', color: '#d56a00', accent: '#ffffff', module: 'square', label: 'SCAN ME' },
  { id: 'red-frame', name: 'Red Frame', color: '#e93e4d', accent: '#ffffff', module: 'rounded', label: 'SCAN ME' },
  { id: 'edge-pattern', name: 'Edge Pattern', color: '#050505', accent: '#ffffff', module: 'liquid', label: '@SWINT', frame: 'card' },
];

const DYNAMIC_INTERVAL_SECONDS = 30;

function normalizeInput(value) {
  return value.trim();
}

function dynamicPayload(value, bucket, nonce) {
  const token = `${bucket}-${nonce}`;
  try {
    const url = new URL(value);
    const fragment = url.hash.slice(1);
    const params = new URLSearchParams(fragment);
    params.set('swint_qr', token);
    url.hash = params.toString();
    return url.toString();
  } catch {
    return `${value}\nSWINT_QR=${token}`;
  }
}

function currentBucket() {
  return Math.floor(Date.now() / (DYNAMIC_INTERVAL_SECONDS * 1000));
}

function createNonce() {
  return crypto.getRandomValues(new Uint32Array(1))[0].toString(36);
}

function finderPositions(size) {
  return [
    { row: 0, col: 0 },
    { row: 0, col: size - 7 },
    { row: size - 7, col: 0 },
  ];
}

function isFinderCell(row, col, size) {
  return finderPositions(size).some(({ row: startRow, col: startCol }) =>
    row >= startRow - 1 && row <= startRow + 7
    && col >= startCol - 1 && col <= startCol + 7
  );
}

function drawRoundedRect(context, x, y, width, height, radius, fill) {
  context.beginPath();
  context.roundRect(x, y, width, height, radius);
  context.fillStyle = fill;
  context.fill();
}

function destinationCaption(value) {
  const maxLength = 52;
  return value.length > maxLength ? `${value.slice(0, maxLength - 3)}...` : value;
}

function fedpolyCorners(x, y, size, modulePx, quietModules, orange, skyBlue) {
  const quietSpace = quietModules * modulePx;
  const inset = Math.max(2, Math.floor(modulePx * 0.25));
  const length = Math.max(1, Math.min(48, quietSpace - inset * 2));
  return [
    { x: x + inset, y: y + inset, horizontal: 1, vertical: 1, color: orange },
    { x: x + size - inset, y: y + inset, horizontal: -1, vertical: 1, color: skyBlue },
    { x: x + inset, y: y + size - inset, horizontal: 1, vertical: -1, color: skyBlue },
    { x: x + size - inset, y: y + size - inset, horizontal: -1, vertical: -1, color: orange },
  ].map((corner) => ({ ...corner, length }));
}

function drawCardHeading(context) {
  context.save();
  context.strokeStyle = 'rgb(45 58 67 / 0.48)';
  context.lineWidth = 2;
  context.beginPath();
  context.moveTo(112, 82);
  context.lineTo(365, 82);
  context.moveTo(595, 82);
  context.lineTo(848, 82);
  context.moveTo(470, 72);
  context.lineTo(480, 82);
  context.lineTo(490, 72);
  context.lineTo(500, 82);
  context.lineTo(490, 92);
  context.lineTo(480, 82);
  context.lineTo(470, 92);
  context.lineTo(460, 82);
  context.closePath();
  context.stroke();
  context.fillStyle = '#26343d';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.font = '700 78px Georgia, serif';
  context.fillText('SCAN', 480, 145);
  context.font = 'italic 62px "Brush Script MT", "Segoe Script", cursive';
  context.fillText('Here', 480, 210);
  context.restore();
}

function drawFedpolyCorners(context, x, y, size, modulePx, quietModules, orange, skyBlue) {
  const corners = fedpolyCorners(x, y, size, modulePx, quietModules, orange, skyBlue);
  context.save();
  context.lineWidth = Math.min(9, Math.max(2, modulePx * 0.45));
  context.lineCap = 'round';
  context.lineJoin = 'round';
  corners.forEach((corner) => {
    context.beginPath();
    context.moveTo(corner.x, corner.y + corner.vertical * corner.length);
    context.lineTo(corner.x, corner.y);
    context.lineTo(corner.x + corner.horizontal * corner.length, corner.y);
    context.strokeStyle = corner.color;
    context.stroke();
  });
  context.restore();
}

function drawLiquidModule(context, row, col, modulePx, quietModules, offsetX, offsetY, matrix, color) {
  const x = offsetX + (col + quietModules) * modulePx;
  const y = offsetY + (row + quietModules) * modulePx;
  const size = modulePx;
  const radius = size * 0.5;
  const left = col > 0 && matrix.modules.get(row, col - 1) && !isFinderCell(row, col - 1, matrix.modules.size);
  const right = col + 1 < matrix.modules.size && matrix.modules.get(row, col + 1) && !isFinderCell(row, col + 1, matrix.modules.size);
  const up = row > 0 && matrix.modules.get(row - 1, col) && !isFinderCell(row - 1, col, matrix.modules.size);
  const down = row + 1 < matrix.modules.size && matrix.modules.get(row + 1, col) && !isFinderCell(row + 1, col, matrix.modules.size);
  const connected = left || right || up || down;

  context.fillStyle = color;
  if (!connected) {
    context.beginPath();
    context.arc(x + size / 2, y + size / 2, size * 0.46, 0, Math.PI * 2);
    context.fill();
    return;
  }

  context.beginPath();
  context.moveTo(x + radius, y);
  context.lineTo(x + size - radius, y);
  context.arcTo(x + size, y, x + size, y + radius, radius);
  context.lineTo(x + size, y + size - radius);
  context.arcTo(x + size, y + size, x + size - radius, y + size, radius);
  context.lineTo(x + radius, y + size);
  context.arcTo(x, y + size, x, y + size - radius, radius);
  context.lineTo(x, y + radius);
  context.arcTo(x, y, x + radius, y, radius);
  context.closePath();
  context.fill();

  if (right) {
    context.fillRect(x + size * 0.5, y + size * 0.15, size * 0.65, size * 0.7);
  }
  if (left) {
    context.fillRect(x - size * 0.15, y + size * 0.15, size * 0.65, size * 0.7);
  }
  if (down) {
    context.fillRect(x + size * 0.15, y + size * 0.5, size * 0.7, size * 0.65);
  }
  if (up) {
    context.fillRect(x + size * 0.15, y - size * 0.15, size * 0.7, size * 0.65);
  }
}

function drawFinder(context, row, col, modulePx, quietModules, offsetX, offsetY, color, background, moduleShape) {
  const x = offsetX + (col + quietModules) * modulePx;
  const y = offsetY + (row + quietModules) * modulePx;
  const size = modulePx * 7;
  const radius = moduleShape === 'dots' ? size / 2 : modulePx * 0.9;

  context.beginPath();
  context.roundRect(x, y, size, size, radius);
  context.fillStyle = color;
  context.fill();

  context.beginPath();
  context.roundRect(
    x + modulePx,
    y + modulePx,
    modulePx * 5,
    modulePx * 5,
    moduleShape === 'dots' ? modulePx * 2.5 : modulePx * 0.65
  );
  context.fillStyle = background;
  context.fill();

  context.beginPath();
  context.roundRect(
    x + modulePx * 2,
    y + modulePx * 2,
    modulePx * 3,
    modulePx * 3,
    moduleShape === 'dots' ? modulePx * 1.5 : modulePx * 0.42
  );
  context.fillStyle = color;
  context.fill();
}

function renderCanvas(value, template, label, centerImage, centerImageSizePercent) {
  const matrix = QRCode.create(value, { errorCorrectionLevel: 'H' });
  const moduleCount = matrix.modules.size;
  const quietModules = 4;
  const card = template.frame === 'card';
  const labelHeight = label && !card ? 92 : 0;
  const canvasSize = 960;
  const codeSize = card ? 720 : canvasSize - 96;
  const modulePx = Math.floor(codeSize / (moduleCount + quietModules * 2));
  const actualCodeSize = modulePx * (moduleCount + quietModules * 2);
  const offsetX = Math.floor((canvasSize - actualCodeSize) / 2);
  const offsetY = card ? 245 : offsetX;
  const canvas = document.createElement('canvas');
  canvas.width = canvasSize;
  canvas.height = card ? 1200 : canvasSize + labelHeight;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Could not prepare the QR canvas.');

  if (card) {
    const boardGradient = context.createLinearGradient(0, 0, 0, canvas.height);
    boardGradient.addColorStop(0, '#f5fafb');
    boardGradient.addColorStop(0.66, '#e8f0f2');
    boardGradient.addColorStop(1, '#c2d0d6');
    context.fillStyle = boardGradient;
  } else {
    context.fillStyle = '#ffffff';
  }
  context.fillRect(0, 0, canvas.width, canvas.height);

  if (card) {
    if (template.id === 'fedpoly-nekede') {
      const warmGlow = context.createRadialGradient(150, 150, 12, 150, 150, 620);
      warmGlow.addColorStop(0, 'rgb(249 115 22 / 0.14)');
      warmGlow.addColorStop(1, 'rgb(249 115 22 / 0)');
      context.fillStyle = warmGlow;
      context.fillRect(0, 0, canvas.width, canvas.height);
      const skyGlow = context.createRadialGradient(810, 190, 12, 810, 190, 620);
      skyGlow.addColorStop(0, 'rgb(14 165 233 / 0.15)');
      skyGlow.addColorStop(1, 'rgb(14 165 233 / 0)');
      context.fillStyle = skyGlow;
      context.fillRect(0, 0, canvas.width, canvas.height);
    }
    const cardGradient = context.createLinearGradient(0, 48, 0, 1152);
    cardGradient.addColorStop(0, '#ffffff');
    cardGradient.addColorStop(0.78, '#ffffff');
    cardGradient.addColorStop(1, '#f0f4f6');
    context.save();
    context.shadowColor = 'rgb(30 45 54 / 0.22)';
    context.shadowBlur = 28;
    context.shadowOffsetY = 16;
    drawRoundedRect(context, 48, 48, 864, 1104, 56, cardGradient);
    context.restore();
    drawCardHeading(context);
  }

  if (label && !card) {
    context.fillStyle = template.color;
    context.fillRect(0, canvasSize, canvas.width, labelHeight);
    context.fillStyle = '#ffffff';
    context.font = '800 42px Arial, sans-serif';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(label, canvas.width / 2, canvasSize + labelHeight / 2);
  }

  for (let row = 0; row < moduleCount; row += 1) {
    for (let col = 0; col < moduleCount; col += 1) {
      if (!matrix.modules.get(row, col) || isFinderCell(row, col, moduleCount)) continue;
      const x = offsetX + (col + quietModules) * modulePx;
      const y = offsetY + (row + quietModules) * modulePx;
      if (template.module === 'dots') {
        context.beginPath();
        context.arc(x + modulePx / 2, y + modulePx / 2, modulePx * 0.43, 0, Math.PI * 2);
        context.fillStyle = template.id === 'fedpoly-nekede' ? template.accent : template.color;
        context.fill();
      } else if (template.module === 'liquid') {
        drawLiquidModule(context, row, col, modulePx, quietModules, offsetX, offsetY, matrix, template.color);
      } else if (template.module === 'rounded') {
        const margin = 0.08;
        const radius = 0.24;
        const fill = template.color;
        drawRoundedRect(context, x + modulePx * margin, y + modulePx * margin,
          modulePx * (1 - margin * 2), modulePx * (1 - margin * 2),
          modulePx * radius, fill);
      } else {
        context.fillStyle = template.color;
        context.fillRect(x, y, modulePx, modulePx);
      }
    }
  }

  for (const { row, col } of finderPositions(moduleCount)) {
    drawFinder(context, row, col, modulePx, quietModules, offsetX, offsetY, template.color, '#ffffff', template.module);
  }

  if (centerImage) {
    const matrixPx = moduleCount * modulePx;
    const centerX = canvasSize / 2;
    const centerY = offsetY + actualCodeSize / 2;
    const imageSize = Math.max(28, Math.floor(matrixPx * centerImageSizePercent / 100));
    const clearRadius = Math.ceil(imageSize / 1.38);
    context.beginPath();
    context.arc(centerX, centerY, clearRadius, 0, Math.PI * 2);
    context.fillStyle = '#ffffff';
    context.fill();
    context.drawImage(
      centerImage,
      centerX - imageSize / 2,
      centerY - imageSize / 2,
      imageSize,
      imageSize
    );
  }

  if (template.id === 'fedpoly-nekede') {
    drawFedpolyCorners(context, offsetX, offsetY, actualCodeSize, modulePx, quietModules, template.color, template.accent);
  }

  if (label && card) {
    context.fillStyle = '#3d4b52';
    context.font = '500 26px Arial, sans-serif';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(label, canvas.width / 2, 1100, 770);
  }

  return canvas;
}

function svgEscape(value) {
  return value.replace(/[&<>"]/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
  })[character]);
}

function appendLiquidQr(parts, modules, offsetX, offsetY, modulePx, quietModules, color) {
  const count = modules.length;
  const viewBoxSize = count + quietModules * 2;
  const dotRadius = 0.48 * 1.12;
  const dots = [];
  const isFinderArea = (row, col) => (
    (row < 8 && col < 8)
    || (row < 8 && col >= count - 8)
    || (row >= count - 8 && col < 8)
  );

  for (let row = 0; row < count; row += 1) {
    for (let col = 0; col < count; col += 1) {
      if (!modules[row][col] || isFinderArea(row, col)) continue;
      dots.push(`<circle cx="${quietModules + col + 0.5}" cy="${quietModules + row + 0.5}" r="${dotRadius}"/>`);
    }
  }

  const start = 0.5;
  const end = viewBoxSize - 0.5;
  const strokeWidth = 0.55;
  const bracketLength = Math.min(Math.max(3, count * 0.14), quietModules - start - strokeWidth / 2);
  const bracketRadius = Math.min(1.6, bracketLength / 2);
  const finders = [
    { x: 0, y: 0 },
    { x: count - 7, y: 0 },
    { x: 0, y: count - 7 },
  ];

  parts.push(`<g transform="translate(${offsetX} ${offsetY}) scale(${modulePx})">`);
  parts.push(`<g fill="none" stroke="${color}" stroke-width="${strokeWidth}" stroke-linecap="round">
    <path d="M${start} ${start + bracketLength} L${start} ${start + bracketRadius} Q${start} ${start} ${start + bracketRadius} ${start} L${start + bracketLength} ${start}"/>
    <path d="M${end - bracketLength} ${start} L${end - bracketRadius} ${start} Q${end} ${start} ${end} ${start + bracketRadius} L${end} ${start + bracketLength}"/>
    <path d="M${start} ${end - bracketLength} L${start} ${end - bracketRadius} Q${start} ${end} ${start + bracketRadius} ${end} L${start + bracketLength} ${end}"/>
    <path d="M${end - bracketLength} ${end} L${end - bracketRadius} ${end} Q${end} ${end} ${end} ${end - bracketRadius} L${end} ${end - bracketLength}"/>
  </g>`);
  parts.push(`<g filter="url(#swint-liquid-goo)" fill="${color}">${dots.join('')}</g>`);
  finders.forEach(({ x, y }) => {
    parts.push(`<g fill="${color}">
      <rect x="${quietModules + x + 0.5}" y="${quietModules + y + 0.5}" width="6" height="6" rx="1.8" fill="none" stroke="${color}" stroke-width="1"/>
      <rect x="${quietModules + x + 2}" y="${quietModules + y + 2}" width="3" height="3" rx="0.9"/>
    </g>`);
  });
  parts.push('</g>');
}

function renderSvg(value, template, label, centerImageDataUrl, centerImageSizePercent) {
  const gooeyness = 0.32;
  const raw = QRCode.create(value, {
    errorCorrectionLevel: 'H',
  }).modules;
  const size = raw.size;
  const modules = Array.from({ length: size }, (_, row) =>
    Array.from({ length: size }, (_, col) => Boolean(raw.get(row, col)))
  );
  const quietModules = 4;
  const card = template.frame === 'card';
  const modulePx = card ? Math.floor(720 / (size + quietModules * 2)) : 10;
  const actualCodeSize = (size + quietModules * 2) * modulePx;
  const codeSize = card ? 720 : actualCodeSize;
  const svgWidth = card ? 960 : codeSize;
  const labelHeight = label && !card ? 92 : 0;
  const svgHeight = card ? 1200 : codeSize + labelHeight;
  const offsetX = card ? Math.floor((svgWidth - actualCodeSize) / 2) : 0;
  const offsetY = card ? 245 : 0;
  const boardDefs = card ? `
    <linearGradient id="qr-board-gradient" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#f5fafb"/>
      <stop offset=".66" stop-color="#e8f0f2"/>
      <stop offset="1" stop-color="#c2d0d6"/>
    </linearGradient>
    <linearGradient id="qr-card-gradient" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#ffffff"/>
      <stop offset=".78" stop-color="#ffffff"/>
      <stop offset="1" stop-color="#f0f4f6"/>
    </linearGradient>
    <radialGradient id="qr-fedpoly-warm" cx="12%" cy="18%" r="85%">
      <stop offset="0" stop-color="#f97316" stop-opacity=".14"/>
      <stop offset="1" stop-color="#f97316" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="qr-fedpoly-sky" cx="88%" cy="22%" r="85%">
      <stop offset="0" stop-color="#0ea5e9" stop-opacity=".15"/>
      <stop offset="1" stop-color="#0ea5e9" stop-opacity="0"/>
    </radialGradient>` : '';
  const liquidDefs = template.id === 'edge-pattern' ? `
    <filter id="swint-liquid-goo" x="-10%" y="-10%" width="120%" height="120%">
      <feGaussianBlur in="SourceGraphic" stdDeviation="${gooeyness}" result="blur"/>
      <feColorMatrix in="blur" mode="matrix" values="1 0 0 0 0 0 1 0 0 0 0 0 1 0 0 0 0 0 19 -9" result="goo"/>
      <feComposite in="SourceGraphic" in2="goo" operator="atop"/>
    </filter>` : '';
  const parts = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${svgWidth}" height="${svgHeight}" viewBox="0 0 ${svgWidth} ${svgHeight}">`,
    ...(card || liquidDefs ? [`<defs>${boardDefs}${liquidDefs}</defs>`] : []),
    `<title>QR code destination: ${svgEscape(value)}</title>`,
    `<rect width="${svgWidth}" height="${svgHeight}" fill="${card ? 'url(#qr-board-gradient)' : '#ffffff'}"/>`,
  ];

  if (card) {
    if (template.id === 'fedpoly-nekede') {
      parts.push('<rect width="960" height="1200" fill="url(#qr-fedpoly-warm)"/><rect width="960" height="1200" fill="url(#qr-fedpoly-sky)"/>');
    }
    parts.push('<rect x="48" y="48" width="864" height="1104" rx="56" fill="url(#qr-card-gradient)"/>');
    parts.push('<path d="M112 82H365 M595 82H848 M470 72 480 82 490 72 500 82 490 92 480 82 470 92 460 82Z" fill="none" stroke="#66747c" stroke-opacity=".62" stroke-width="2"/>');
    parts.push('<text x="480" y="145" text-anchor="middle" dominant-baseline="middle" fill="#26343d" font-family="Georgia,serif" font-size="78" font-weight="700">SCAN</text>');
    parts.push('<text x="480" y="210" text-anchor="middle" dominant-baseline="middle" fill="#26343d" font-family="cursive" font-size="62" font-style="italic">Here</text>');
  }

  if (template.id === 'edge-pattern') {
    appendLiquidQr(parts, modules, offsetX, offsetY, modulePx, quietModules, template.color);
  } else {
    for (let row = 0; row < size; row += 1) {
      for (let col = 0; col < size; col += 1) {
        if (!modules[row][col] || isFinderCell(row, col, size)) continue;
        const x = offsetX + (col + quietModules) * modulePx;
        const y = offsetY + (row + quietModules) * modulePx;
        if (template.module === 'dots') {
          const dotColor = template.id === 'fedpoly-nekede' ? template.accent : template.color;
          parts.push(`<circle cx="${x + modulePx / 2}" cy="${y + modulePx / 2}" r="${modulePx * 0.43}" fill="${dotColor}"/>`);
        } else if (template.module === 'liquid') {
          const left = col > 0 && modules[row][col - 1] && !isFinderCell(row, col - 1, size);
          const right = col + 1 < size && modules[row][col + 1] && !isFinderCell(row, col + 1, size);
          const up = row > 0 && modules[row - 1][col] && !isFinderCell(row - 1, col, size);
          const down = row + 1 < size && modules[row + 1][col] && !isFinderCell(row + 1, col, size);
          const connected = left || right || up || down;
          const radius = connected ? modulePx * 0.5 : modulePx * 0.46;
          parts.push(`<circle cx="${x + modulePx / 2}" cy="${y + modulePx / 2}" r="${radius}" fill="${template.color}"/>`);
          if (right) parts.push(`<rect x="${x + modulePx * 0.5}" y="${y + modulePx * 0.15}" width="${modulePx * 0.65}" height="${modulePx * 0.7}" fill="${template.color}"/>`);
          if (left) parts.push(`<rect x="${x - modulePx * 0.15}" y="${y + modulePx * 0.15}" width="${modulePx * 0.65}" height="${modulePx * 0.7}" fill="${template.color}"/>`);
          if (down) parts.push(`<rect x="${x + modulePx * 0.15}" y="${y + modulePx * 0.5}" width="${modulePx * 0.7}" height="${modulePx * 0.65}" fill="${template.color}"/>`);
          if (up) parts.push(`<rect x="${x + modulePx * 0.15}" y="${y - modulePx * 0.15}" width="${modulePx * 0.7}" height="${modulePx * 0.65}" fill="${template.color}"/>`);
        } else if (template.module === 'rounded') {
          const margin = 0.08;
          const radius = 0.24;
          const moduleSize = modulePx * (1 - margin * 2);
          parts.push(`<rect x="${x + modulePx * margin}" y="${y + modulePx * margin}" width="${moduleSize}" height="${moduleSize}" rx="${modulePx * radius}" fill="${template.color}"/>`);
        } else {
          parts.push(`<rect x="${x}" y="${y}" width="${modulePx}" height="${modulePx}" fill="${template.color}"/>`);
        }
      }
    }

    for (const { row, col } of finderPositions(size)) {
      const x = offsetX + (col + quietModules) * modulePx;
      const y = offsetY + (row + quietModules) * modulePx;
      const radius = template.module === 'dots' ? modulePx * 3.5 : modulePx * 0.9;
      parts.push(`<rect x="${x}" y="${y}" width="${modulePx * 7}" height="${modulePx * 7}" rx="${radius}" fill="${template.color}"/>`);
      parts.push(`<rect x="${x + modulePx}" y="${y + modulePx}" width="${modulePx * 5}" height="${modulePx * 5}" rx="${modulePx * 0.65}" fill="#ffffff"/>`);
      parts.push(`<rect x="${x + modulePx * 2}" y="${y + modulePx * 2}" width="${modulePx * 3}" height="${modulePx * 3}" rx="${modulePx * 0.42}" fill="${template.color}"/>`);
    }
  }

  if (centerImageDataUrl) {
    const matrixPx = size * modulePx;
    const centerX = card ? svgWidth / 2 : codeSize / 2;
    const centerY = offsetY + actualCodeSize / 2;
    const imageSize = Math.max(28, Math.floor(matrixPx * centerImageSizePercent / 100));
    const clearRadius = Math.ceil(imageSize / 1.38);
    parts.push(`<circle cx="${centerX}" cy="${centerY}" r="${clearRadius}" fill="#ffffff"/>`);
    parts.push(`<image href="${svgEscape(centerImageDataUrl)}" x="${centerX - imageSize / 2}" y="${centerY - imageSize / 2}" width="${imageSize}" height="${imageSize}" preserveAspectRatio="xMidYMid slice"/>`);
  }

  if (template.id === 'fedpoly-nekede') {
    const corners = fedpolyCorners(offsetX, offsetY, actualCodeSize, modulePx, quietModules, template.color, template.accent);
    const lineWidth = Math.min(9, Math.max(2, modulePx * 0.45));
    corners.forEach((corner) => {
      parts.push(`<path d="M${corner.x} ${corner.y + corner.vertical * corner.length} L${corner.x} ${corner.y} L${corner.x + corner.horizontal * corner.length} ${corner.y}" fill="none" stroke="${corner.color}" stroke-width="${lineWidth}" stroke-linecap="round" stroke-linejoin="round"/>`);
    });
  }

  if (label && !card) {
    parts.push(`<rect x="0" y="${codeSize}" width="${codeSize}" height="${labelHeight}" fill="${template.color}"/>`);
    parts.push(`<text x="${codeSize / 2}" y="${codeSize + labelHeight / 2}" text-anchor="middle" dominant-baseline="middle" fill="#ffffff" font-family="Arial,sans-serif" font-size="32" font-weight="800">${svgEscape(label)}</text>`);
  }
  if (label && card) {
    parts.push(`<text x="${svgWidth / 2}" y="1100" text-anchor="middle" dominant-baseline="middle" fill="#3d4b52" font-family="Arial,sans-serif" font-size="26">${svgEscape(label)}</text>`);
  }
  parts.push('</svg>');
  return parts.join('');
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export default function SuperAdminQrGenerator({ showAdminLabel = true }) {
  const [input, setInput] = useState('');
  const [mode, setMode] = useState('static');
  const [templateId, setTemplateId] = useState('green-menu');
  const [bucket, setBucket] = useState(currentBucket());
  const [remaining, setRemaining] = useState(DYNAMIC_INTERVAL_SECONDS);
  const [error, setError] = useState('');
  const [centerImageDataUrl, setCenterImageDataUrl] = useState('');
  const [centerImageName, setCenterImageName] = useState('');
  const [centerImage, setCenterImage] = useState(null);
  const [centerImageUrl, setCenterImageUrl] = useState('');
  const [loadingCenterImageUrl, setLoadingCenterImageUrl] = useState(false);
  const [centerImageSizePercent, setCenterImageSizePercent] = useState(16);
  const [edgeCanvasResult, setEdgeCanvasResult] = useState({ svg: '', canvas: null, error: '' });
  const nonceRef = useRef(createNonce());
  const template = TEMPLATES.find((item) => item.id === templateId) || TEMPLATES[0];
  const value = normalizeInput(input);

  useEffect(() => {
    if (mode !== 'dynamic') return undefined;
    const timer = setInterval(() => {
      const nextBucket = currentBucket();
      setBucket(nextBucket);
      setRemaining(DYNAMIC_INTERVAL_SECONDS - (Math.floor(Date.now() / 1000) % DYNAMIC_INTERVAL_SECONDS));
    }, 250);
    return () => clearInterval(timer);
  }, [mode]);

  useEffect(() => {
    if (!centerImageDataUrl) {
      setCenterImage(null);
      return undefined;
    }
    const image = new Image();
    image.onload = () => setCenterImage(image);
    image.onerror = () => {
      setCenterImage(null);
      setError('That image could not be loaded. Choose a PNG, JPG, WebP, or SVG file.');
    };
    image.src = centerImageDataUrl;
    return () => {
      image.onload = null;
      image.onerror = null;
    };
  }, [centerImageDataUrl]);

  const payload = useMemo(() => {
    if (!value) return '';
    return mode === 'dynamic' ? dynamicPayload(value, bucket, nonceRef.current) : value;
  }, [bucket, mode, value]);

  const edgeSvgResult = useMemo(() => {
    if (!payload || template.id !== 'edge-pattern') return { svg: '', error: '' };
    try {
      return {
        svg: renderSvg(payload, template, destinationCaption(payload), centerImageDataUrl, centerImageSizePercent),
        error: '',
      };
    } catch (renderError) {
      return { svg: '', error: renderError.message };
    }
  }, [centerImageDataUrl, centerImageSizePercent, payload, template]);

  useEffect(() => {
    if (!edgeSvgResult.svg) {
      setEdgeCanvasResult({ svg: '', canvas: null, error: '' });
      return undefined;
    }

    let cancelled = false;
    const svg = edgeSvgResult.svg;
    const image = new Image();
    const imageUrl = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    setEdgeCanvasResult({ svg, canvas: null, error: '' });
    image.onload = () => {
      if (cancelled) return;
      try {
        const canvas = document.createElement('canvas');
        canvas.width = image.naturalWidth;
        canvas.height = image.naturalHeight;
        const context = canvas.getContext('2d');
        if (!context) throw new Error('Could not prepare the Edge Pattern QR canvas.');
        context.drawImage(image, 0, 0);
        setEdgeCanvasResult({ svg, canvas, error: '' });
      } catch (renderError) {
        setEdgeCanvasResult({ svg, canvas: null, error: renderError.message });
      }
    };
    image.onerror = () => {
      if (!cancelled) setEdgeCanvasResult({ svg, canvas: null, error: 'Could not render the Edge Pattern QR code.' });
    };
    image.src = imageUrl;
    return () => {
      cancelled = true;
      image.onload = null;
      image.onerror = null;
      URL.revokeObjectURL(imageUrl);
    };
  }, [edgeSvgResult.error, edgeSvgResult.svg]);

  const renderResult = useMemo(() => {
    if (!payload) return null;
    if (template.id === 'edge-pattern') {
      const currentRender = Boolean(edgeSvgResult.svg) && edgeCanvasResult.svg === edgeSvgResult.svg;
      return {
        canvas: currentRender ? edgeCanvasResult.canvas : null,
        error: edgeSvgResult.error || (currentRender ? edgeCanvasResult.error : ''),
      };
    }
    try {
      const activeLabel = template.frame === 'card' ? destinationCaption(payload) : template.label;
      return {
        canvas: renderCanvas(payload, template, activeLabel, centerImage, centerImageSizePercent),
        error: '',
      };
    } catch (renderError) {
      return { canvas: null, error: renderError.message };
    }
  }, [edgeCanvasResult, centerImage, centerImageSizePercent, edgeSvgResult.error, edgeSvgResult.svg, payload, template]);

  const canvas = renderResult?.canvas || null;
  const pngData = canvas?.toDataURL('image/png') || '';
  const displayError = renderResult?.error || error;

  const downloadPng = () => {
    if (!canvas) return;
    canvas.toBlob((blob) => {
      if (blob) downloadBlob(blob, `swint-qr-${template.id}.png`);
    }, 'image/png');
  };

  const downloadSvg = () => {
    if (!payload) return;
    const activeLabel = template.frame === 'card' ? destinationCaption(payload) : template.label;
    const svg = template.id === 'edge-pattern'
      ? edgeSvgResult.svg
      : renderSvg(payload, template, activeLabel, centerImageDataUrl, centerImageSizePercent);
    if (!svg) {
      setError(edgeSvgResult.error || 'Could not generate the QR SVG.');
      return;
    }
    downloadBlob(new Blob([svg], { type: 'image/svg+xml' }), `swint-qr-${template.id}.svg`);
  };

  const chooseCenterImage = (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Choose a PNG, JPG, WebP, or SVG image.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('Choose an image smaller than 5 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setCenterImageDataUrl(String(reader.result));
      setCenterImageName(file.name);
      setError('');
    };
    reader.onerror = () => setError('That image could not be read. Try another file.');
    reader.readAsDataURL(file);
  };

  const loadCenterImageFromUrl = async () => {
    const url = centerImageUrl.trim();
    if (!url) {
      setError('Enter the full image URL.');
      return;
    }
    let parsed;
    try {
      parsed = new URL(url);
    } catch {
      setError('Enter a valid image URL beginning with http:// or https://.');
      return;
    }
    if (!['http:', 'https:'].includes(parsed.protocol)) {
      setError('Enter a valid image URL beginning with http:// or https://.');
      return;
    }
    setLoadingCenterImageUrl(true);
    setError('');
    try {
      const response = await fetch(url, { mode: 'cors' });
      if (!response.ok) throw new Error('The image URL returned an error.');
      const blob = await response.blob();
      if (!blob.type.startsWith('image/')) throw new Error('The URL did not return an image.');
      if (blob.size > 5 * 1024 * 1024) throw new Error('Choose an image smaller than 5 MB.');
      const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('The image could not be read.'));
        reader.readAsDataURL(blob);
      });
      setCenterImageDataUrl(dataUrl);
      setCenterImageName(parsed.hostname);
    } catch (loadError) {
      setError(`${loadError.message} The remote server may block cross-origin image loading; upload the image instead.`);
    } finally {
      setLoadingCenterImageUrl(false);
    }
  };

  const removeCenterImage = () => {
    setCenterImageDataUrl('');
    setCenterImageName('');
    setCenterImage(null);
    setCenterImageUrl('');
  };

  const printQr = () => {
    if (!pngData) return;
    const printWindow = window.open('', '_blank', 'noopener,noreferrer');
    if (!printWindow) {
      setError('The browser blocked the print window. Allow pop-ups and try again.');
      return;
    }
    printWindow.document.write(`<html><head><title>Print QR code</title></head><body style="margin:0;display:grid;place-items:center;min-height:100vh"><img src="${pngData}" style="max-width:90vw;max-height:90vh" /></body></html>`);
    printWindow.document.close();
    printWindow.focus();
    printWindow.onload = () => printWindow.print();
  };

  return (
    <div className="qr-generator-page">
      <header className="admin-page-heading">
        <div>
          {showAdminLabel && <p className="admin-overline">SUPER ADMIN TOOL</p>}
          <h1>QR Code Generator</h1>
          <p>Create a static QR for printing or a QR that rotates every 30 seconds while keeping the same destination.</p>
        </div>
      </header>

      <div className="qr-generator-layout">
        <section className="qr-generator-panel">
          <label className="field">
            <span>URL or text</span>
            <input
              className="input qr-generator-content-input"
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder="https://school.example/event"
              autoComplete="url"
            />
          </label>

          <div className="qr-generator-image-url qr-generator-image-url--under-content">
            <input
              className="input"
              type="url"
              value={centerImageUrl}
              onChange={(event) => setCenterImageUrl(event.target.value)}
              placeholder="Centre image URL (optional)"
            />
            <button type="button" className="btn btn-ghost btn-sm" onClick={loadCenterImageFromUrl} disabled={loadingCenterImageUrl || !centerImageUrl.trim()}>
              {loadingCenterImageUrl ? 'Loading...' : 'Use image URL'}
            </button>
          </div>

          <div className="qr-generator-mode" role="group" aria-label="QR code mode">
            <button type="button" className={mode === 'static' ? 'is-active' : ''} onClick={() => setMode('static')}>
              <QrCode size={18} /> Static
            </button>
            <button type="button" className={mode === 'dynamic' ? 'is-active' : ''} onClick={() => setMode('dynamic')}>
              <RefreshCw size={18} /> Dynamic · 30 sec
            </button>
          </div>

          {mode === 'dynamic' && value && (
            <p className="qr-generator-countdown">
              <ScanLine size={16} /> New QR payload in {remaining} seconds
            </p>
          )}

          <div className="qr-generator-template-heading">
            <span>Choose a style</span>
            <small>QR data stays valid for the entered URL or text.</small>
          </div>

          <div className="qr-generator-center-image">
            <label className="qr-generator-image-upload">
              <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" onChange={chooseCenterImage} />
              <ImagePlus size={18} />
              <span>{centerImageName ? 'Replace centre image' : 'Upload centre image (optional)'}</span>
            </label>
            {centerImageName && (
              <div className="qr-generator-image-selected">
                <span>{centerImageName}</span>
                <button type="button" onClick={removeCenterImage} aria-label="Remove centre image">
                  <Trash2 size={15} />
                </button>
              </div>
            )}
            <label className="qr-generator-image-size">
              <span>Centre image size <b>{centerImageSizePercent}%</b></span>
              <input
                type="range"
                min="10"
                max="30"
                step="1"
                value={centerImageSizePercent}
                onChange={(event) => setCenterImageSizePercent(Number(event.target.value))}
              />
            </label>
          </div>
          <div className="qr-generator-templates">
            {TEMPLATES.map((item) => (
              <button
                type="button"
                key={item.id}
                className={templateId === item.id ? 'is-active' : ''}
                onClick={() => setTemplateId(item.id)}
              >
                <span
                  className={`qr-template-swatch qr-template-swatch--${item.module}${item.id === 'fedpoly-nekede' ? ' qr-template-swatch--fedpoly' : item.id === 'green-menu' ? ' qr-template-swatch--green' : item.id === 'red-frame' ? ' qr-template-swatch--red' : ''}`}
                  style={{
                    '--qr-template-color': item.color,
                    '--qr-template-accent': item.accent,
                  }}
                />
                <span>{item.name}</span>
              </button>
            ))}
          </div>
          {template.frame === 'card' && <p className="qr-generator-card-note">The card prints the QR destination below the code; long links are shortened with an ellipsis.</p>}

          {displayError && <p className="error" role="alert">{displayError}</p>}
          <p className="note">Dynamic mode changes the QR payload every 30 seconds but preserves the destination URL. It is a visual rotation feature, not an expiry or security control.</p>
        </section>

        <section className="qr-generator-preview">
          <div className="qr-generator-preview-stage">
            {pngData
              ? <img src={pngData} alt={`Generated QR code for ${payload}`} title={payload} />
              : <div className="qr-generator-empty"><QrCode size={56} /><span>Enter a URL or text to generate a QR code.</span></div>}
          </div>
          <div className="qr-generator-actions">
            <button type="button" className="btn btn-primary" onClick={downloadPng} disabled={!pngData}>
              <Download size={17} /> Download PNG
            </button>
            <button type="button" className="btn btn-ghost" onClick={downloadSvg} disabled={!payload}>
              <ImageIcon size={17} /> Download SVG
            </button>
            <button type="button" className="btn btn-ghost" onClick={printQr} disabled={!pngData}>
              <Printer size={17} /> Print
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
