import * as THREE from 'three';
import { TeamKit } from './types';

export function createPitchTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const width = 2048;
  const height = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  // Total plane represents 116m x 78m (pitch 105x68 inside a 5.5m / 5m lush grass border)
  const totalW = 116;
  const totalH = 78;
  const pitchW = 105;
  const pitchH = 68;
  const ox = ((totalW - pitchW) / 2 / totalW) * width;
  const oy = ((totalH - pitchH) / 2 / totalH) * height;
  const pw = (pitchW / totalW) * width;
  const ph = (pitchH / totalH) * height;

  // Base rich turf
  ctx.fillStyle = '#1f6a2e';
  ctx.fillRect(0, 0, width, height);

  // Mowed alternating grass stripes (18 stripes along length)
  const stripeCount = 18;
  const stripeW = pw / stripeCount;
  for (let i = 0; i < stripeCount; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#247734' : '#1e662d';
    ctx.fillRect(ox + i * stripeW, oy - 24, stripeW + 0.5, ph + 48);
  }

  // Subtle cross-cut pattern near center & subtle turf variation
  ctx.fillStyle = 'rgba(255,255,255,0.02)';
  for (let r = 0; r < 10; r++) {
    if (r % 2 === 0) {
      ctx.fillRect(ox, oy + (r * ph) / 10, pw, ph / 10);
    }
  }

  // Fine organic grass blade micro-grain
  const imgData = ctx.getImageData(0, 0, width, height);
  const data = imgData.data;
  let seed = 1337;
  for (let i = 0; i < data.length; i += 4) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const n = ((seed & 255) - 128) * 0.06;
    data[i] = Math.max(0, Math.min(255, data[i] + n));
    data[i + 1] = Math.max(0, Math.min(255, data[i + 1] + n * 1.15));
    data[i + 2] = Math.max(0, Math.min(255, data[i + 2] + n * 0.6));
  }
  ctx.putImageData(imgData, 0, 0);

  // Subtle worn wear patches in front of both goal mouths
  const m2pxX = pw / pitchW;
  const m2pxY = ph / pitchH;
  const drawWear = (cx: number, cy: number) => {
    const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, 4.5 * m2pxX);
    grad.addColorStop(0, 'rgba(92, 102, 54, 0.25)');
    grad.addColorStop(1, 'rgba(92, 102, 54, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, 4.5 * m2pxX, 0, Math.PI * 2);
    ctx.fill();
  };
  drawWear(ox + 2.5 * m2pxX, oy + ph / 2);
  drawWear(ox + pw - 2.5 * m2pxX, oy + ph / 2);

  // Crisp white chalk pitch markings
  ctx.strokeStyle = 'rgba(248, 250, 252, 0.92)';
  ctx.fillStyle = 'rgba(248, 250, 252, 0.92)';
  ctx.lineWidth = 3.2;

  // Outer touchlines & goal lines
  ctx.strokeRect(ox, oy, pw, ph);

  // Halfway line
  const midX = ox + pw / 2;
  const midY = oy + ph / 2;
  ctx.beginPath();
  ctx.moveTo(midX, oy);
  ctx.lineTo(midX, oy + ph);
  ctx.stroke();

  // Center circle (9.15m radius)
  ctx.beginPath();
  ctx.arc(midX, midY, 9.15 * m2pxX, 0, Math.PI * 2);
  ctx.stroke();

  // Center spot
  ctx.beginPath();
  ctx.arc(midX, midY, 4.5, 0, Math.PI * 2);
  ctx.fill();

  // Penalty area (16.5m deep, 40.32m wide), goal area (5.5m deep, 18.32m wide)
  const penW = 16.5 * m2pxX;
  const penH = 40.32 * m2pxY;
  const goalBoxW = 5.5 * m2pxX;
  const goalBoxH = 18.32 * m2pxY;
  const penSpotDist = 11 * m2pxX;
  const arcR = 9.15 * m2pxX;

  // Left (Home) end
  ctx.strokeRect(ox, midY - penH / 2, penW, penH);
  ctx.strokeRect(ox, midY - goalBoxH / 2, goalBoxW, goalBoxH);
  ctx.beginPath();
  ctx.arc(ox + penSpotDist, midY, 4, 0, Math.PI * 2);
  ctx.fill();
  const arcAngle = Math.acos((16.5 - 11) / 9.15);
  ctx.beginPath();
  ctx.arc(ox + penSpotDist, midY, arcR, -arcAngle, arcAngle);
  ctx.stroke();

  // Right (Away) end
  ctx.strokeRect(ox + pw - penW, midY - penH / 2, penW, penH);
  ctx.strokeRect(ox + pw - goalBoxW, midY - goalBoxH / 2, goalBoxW, goalBoxH);
  ctx.beginPath();
  ctx.arc(ox + pw - penSpotDist, midY, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(ox + pw - penSpotDist, midY, arcR, Math.PI - arcAngle, Math.PI + arcAngle);
  ctx.stroke();

  // Four corner arcs (1m radius)
  const cR = 1.2 * m2pxX;
  ctx.beginPath();
  ctx.arc(ox, oy, cR, 0, Math.PI / 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(ox + pw, oy, cR, Math.PI / 2, Math.PI);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(ox + pw, oy + ph, cR, Math.PI, Math.PI * 1.5);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(ox, oy + ph, cR, Math.PI * 1.5, Math.PI * 2);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

export function createBallTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, 512, 256);

  // Subtle leather grain
  ctx.fillStyle = 'rgba(15, 23, 42, 0.04)';
  for (let i = 0; i < 600; i++) {
    ctx.fillRect((i * 73) % 512, (i * 37) % 256, 2, 2);
  }

  // Modern tournament geometric star/pentagon panels
  const centers = [
    [64, 64],
    [192, 64],
    [320, 64],
    [448, 64],
    [128, 160],
    [256, 160],
    [384, 160],
    [0, 160],
    [512, 160],
    [64, 235],
    [320, 235],
  ];

  for (const [cx, cy] of centers) {
    ctx.beginPath();
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2 - Math.PI / 2;
      const r = 24;
      const x = cx + Math.cos(a) * r;
      const y = cy + Math.sin(a) * r;
      if (k === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fillStyle = '#111827';
    ctx.fill();

    // Accent trim
    ctx.strokeStyle = '#0ea5e9';
    ctx.lineWidth = 3;
    ctx.stroke();
  }

  // Panel seams
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
  ctx.lineWidth = 2;
  for (let x = 0; x <= 512; x += 128) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 64, 256);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

export function createAdBoardTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 2048;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  const sponsors = [
    { bg: '#0f172a', accent: '#38bdf8', text: 'PITCH ELITE 26' },
    { bg: '#1e1b4b', accent: '#f59e0b', text: 'CHAMPIONS CUP SERIES' },
    { bg: '#064e3b', accent: '#34d399', text: 'APEX SPORTS TELEMETRY' },
    { bg: '#450a0a', accent: '#f87171', text: 'WORLD TOURNAMENT' },
  ];

  const segW = canvas.width / sponsors.length;
  sponsors.forEach((s, idx) => {
    const x = idx * segW;
    ctx.fillStyle = s.bg;
    ctx.fillRect(x, 0, segW, 128);
    ctx.fillStyle = s.accent;
    ctx.fillRect(x, 0, segW, 8);
    ctx.fillRect(x, 120, segW, 8);
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 44px "Barlow Condensed", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(s.text, x + segW / 2, 66);
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

export function createJerseyTexture(
  kit: TeamKit,
  number: number,
  isGoalkeeper: boolean,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  const primary = isGoalkeeper ? kit.gkPrimary : kit.primary;
  const secondary = isGoalkeeper ? kit.gkSecondary : kit.secondary;

  ctx.fillStyle = primary;
  ctx.fillRect(0, 0, 256, 256);

  if (!isGoalkeeper) {
    if (kit.pattern === 'stripes') {
      ctx.fillStyle = secondary;
      for (let x = 0; x < 256; x += 48) {
        ctx.fillRect(x, 0, 22, 256);
      }
    } else if (kit.pattern === 'hoops') {
      ctx.fillStyle = secondary;
      for (let y = 0; y < 256; y += 52) {
        ctx.fillRect(0, y, 256, 22);
      }
    } else if (kit.pattern === 'sash') {
      ctx.fillStyle = secondary;
      ctx.beginPath();
      ctx.moveTo(0, 200);
      ctx.lineTo(256, 40);
      ctx.lineTo(256, 84);
      ctx.lineTo(0, 244);
      ctx.closePath();
      ctx.fill();
    }
  }

  // Collar trim
  ctx.fillStyle = secondary;
  ctx.fillRect(0, 0, 256, 16);

  // Back number (rendered on back face UV region around x=192)
  ctx.save();
  ctx.fillStyle = isDarkColor(primary) ? '#ffffff' : '#0f172a';
  ctx.strokeStyle = isDarkColor(primary) ? 'rgba(0,0,0,0.45)' : 'rgba(255,255,255,0.5)';
  ctx.lineWidth = 4;
  ctx.font = '800 72px "Barlow Condensed", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  // Back panel on BoxGeometry UV / Cylinder wrap: place on both sides clearly
  ctx.strokeText(String(number), 128, 128);
  ctx.fillText(String(number), 128, 128);
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function isDarkColor(hex: string): boolean {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.substring(0, 2), 16);
  const g = parseInt(clean.substring(2, 4), 16);
  const b = parseInt(clean.substring(4, 6), 16);
  return r * 0.299 + g * 0.587 + b * 0.114 < 150;
}
