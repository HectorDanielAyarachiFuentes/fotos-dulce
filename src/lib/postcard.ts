/**
 * Generador de "Postal para compartir" (1080×1350, listo para WhatsApp / Historias)
 */
export interface PostcardInput {
  imageUrl: string;
  descripcion: string;
  plate: string;
  fondo?: 'claro';
  fecha?: string;
  nota?: string;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines = 2): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length === maxLines - 1) break;
    }
  }
  if (current && lines.length < maxLines) lines.push(current);

  const usedWords = lines.join(' ').split(/\s+/).length;
  if (usedWords < words.length && lines.length > 0) {
    let last = lines[lines.length - 1];
    while (last.length > 1 && ctx.measureText(`${last}…`).width > maxWidth) {
      last = last.slice(0, -1);
    }
    lines[lines.length - 1] = `${last.trim()}…`;
  }
  return lines;
}

export async function generateAndSharePostcard(input: PostcardInput): Promise<'shared' | 'downloaded' | 'cancelled'> {
  if (document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // Fallback silencioso
    }
  }

  const W = 1080;
  const H = 1350;
  const padX = 76;
  const padTop = 76;

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas no disponible');

  // Fondo papel editorial cálido
  ctx.fillStyle = '#f5f0e8';
  ctx.fillRect(0, 0, W, H);

  // Marco perimetral fino
  ctx.strokeStyle = 'rgba(28, 25, 23, 0.12)';
  ctx.lineWidth = 2;
  ctx.strokeRect(28, 28, W - 56, H - 56);

  // Marcas de registro en las esquinas
  ctx.strokeStyle = 'rgba(158, 71, 42, 0.45)';
  ctx.lineWidth = 1.5;
  const tick = 14;
  for (const [cx, cy, dx, dy] of [
    [28, 28, 1, 1],
    [W - 28, 28, -1, 1],
    [28, H - 28, 1, -1],
    [W - 28, H - 28, -1, -1],
  ]) {
    ctx.beginPath();
    ctx.moveTo(cx, cy + dy * tick);
    ctx.lineTo(cx, cy);
    ctx.lineTo(cx + dx * tick, cy);
    ctx.stroke();
  }

  const img = await loadImage(input.imageUrl);
  const frameW = W - padX * 2;
  const noteText = (input.nota || '').trim();
  const dateText = (input.fecha || '').trim();
  const frameH = noteText ? 860 : 940;
  const frameX = padX;
  const frameY = padTop;

  ctx.fillStyle = input.fondo === 'claro' ? '#ffffff' : '#ebe4d8';
  ctx.fillRect(frameX, frameY, frameW, frameH);

  const innerPad = input.fondo === 'claro' ? 36 : 0;
  const boxW = frameW - innerPad * 2;
  const boxH = frameH - innerPad * 2;
  const imgRatio = img.naturalWidth / img.naturalHeight;
  const boxRatio = boxW / boxH;

  let drawW = boxW;
  let drawH = boxH;
  if (imgRatio > boxRatio) {
    drawH = boxW / imgRatio;
  } else {
    drawW = boxH * imgRatio;
  }
  const drawX = frameX + innerPad + (boxW - drawW) / 2;
  const drawY = frameY + innerPad + (boxH - drawH) / 2;

  ctx.drawImage(img, drawX, drawY, drawW, drawH);

  ctx.strokeStyle = 'rgba(28, 25, 23, 0.12)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(frameX, frameY, frameW, frameH);

  let cursorY = frameY + frameH + 66;
  ctx.fillStyle = '#1c1917';
  ctx.font = 'italic 400 50px "Newsreader", Georgia, serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  const titleLines = wrapLines(ctx, input.descripcion || 'Recuerdo', frameW - 165, 2);
  titleLines.forEach((line, i) => ctx.fillText(line, frameX, cursorY + i * 56));

  ctx.fillStyle = '#9e472a';
  ctx.font = '500 22px "IBM Plex Mono", monospace';
  ctx.textAlign = 'right';
  ctx.fillText(`N.º ${input.plate}`, frameX + frameW, cursorY - 6);

  cursorY += (titleLines.length - 1) * 56 + 44;

  if (noteText) {
    ctx.fillStyle = '#524b44';
    ctx.font = 'italic 400 28px "Newsreader", Georgia, serif';
    ctx.textAlign = 'left';
    const noteLines = wrapLines(ctx, `“${noteText}”`, frameW, 2);
    noteLines.forEach((line, i) => ctx.fillText(line, frameX, cursorY + i * 36));
  }

  const footerY = H - 72;
  ctx.strokeStyle = 'rgba(28, 25, 23, 0.14)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(frameX, footerY - 36);
  ctx.lineTo(frameX + frameW, footerY - 36);
  ctx.stroke();

  ctx.fillStyle = '#6f675e';
  ctx.font = '500 18px "IBM Plex Mono", monospace';
  ctx.textAlign = 'left';
  ctx.fillText('DULCE & HECTOR · ARCHIVO FOTOGRÁFICO', frameX, footerY);

  ctx.textAlign = 'right';
  ctx.fillText(dateText ? dateText.toUpperCase() : 'LÁMINA ORIGINAL', frameX + frameW, footerY);

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png', 0.96));
  if (!blob) throw new Error('No se pudo generar la postal');

  const filename = `dulce-postal-${input.plate}.png`;
  const file = new File([blob], filename, { type: 'image/png' });

  if (navigator.canShare && navigator.canShare({ files: [file] }) && /Mobi|Android/i.test(navigator.userAgent)) {
    try {
      await navigator.share({
        files: [file],
        title: `Dulce & Hector — ${input.descripcion}`,
      });
      return 'shared';
    } catch (err: unknown) {
      if ((err as { name?: string })?.name === 'AbortError') return 'cancelled';
    }
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  return 'downloaded';
}
