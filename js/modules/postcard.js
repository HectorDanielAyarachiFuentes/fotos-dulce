/**
 * Generador de "Postal para compartir" (1080×1350, listo para WhatsApp / Historias)
 * 100% en navegador con <canvas>, sin dependencias externas.
 */

function loadImage(src) {
    return new Promise((resolve, reject) => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => resolve(img);
        img.onerror = reject;
        img.src = src;
    });
}

function wrapLines(ctx, text, maxWidth, maxLines = 2) {
    const words = text.trim().split(/\s+/);
    const lines = [];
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
    if (current && lines.length < maxLines) {
        lines.push(current);
    }
    // Truncate last line with ellipsis if words remain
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

export async function generateAndSharePostcard(foto, meta = {}) {
    if (document.fonts?.ready) {
        try {
            await document.fonts.ready;
        } catch {
            // Continuar con fuentes del sistema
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

    // Fondo papel editorial cálido
    ctx.fillStyle = '#f5f0e8';
    ctx.fillRect(0, 0, W, H);

    // Marco perimetral muy sutil
    ctx.strokeStyle = 'rgba(28, 25, 23, 0.10)';
    ctx.lineWidth = 2;
    ctx.strokeRect(28, 28, W - 56, H - 56);

    // Cargar imagen original (o miniatura como respaldo)
    const src = `assets/images/${foto.archivo}`;
    const img = await loadImage(src);

    // Área de fotografía
    const frameW = W - padX * 2;
    const noteText = (meta.nota || '').trim();
    const dateText = (meta.fecha || '').trim();
    const frameH = noteText ? 860 : 940;
    const frameX = padX;
    const frameY = padTop;

    // Fondo del paspartú interior
    ctx.fillStyle = foto.fondo === 'claro' ? '#ffffff' : '#ebe4d8';
    ctx.fillRect(frameX, frameY, frameW, frameH);

    // Dibujar foto respetando proporciones (sin cortar orejas)
    const innerPad = foto.fondo === 'claro' ? 36 : 0;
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

    // Línea fina bordeando la lámina
    ctx.strokeStyle = 'rgba(28, 25, 23, 0.12)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(frameX, frameY, frameW, frameH);

    // Epígrafe inferior
    let cursorY = frameY + frameH + 66;
    const plateNum = String(foto._num ?? meta.index ?? 1).padStart(2, '0');

    // Título editorial
    ctx.fillStyle = '#1c1917';
    ctx.font = 'italic 400 50px "Newsreader", Georgia, serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    const titleLines = wrapLines(ctx, foto.descripcion || 'Recuerdo', frameW - 160, 2);
    titleLines.forEach((line, i) => {
        ctx.fillText(line, frameX, cursorY + i * 56);
    });

    // Número de lámina alineado a la derecha
    ctx.fillStyle = '#9e472a';
    ctx.font = '500 22px "IBM Plex Mono", monospace';
    ctx.textAlign = 'right';
    ctx.fillText(`N.º ${plateNum}`, frameX + frameW, cursorY - 6);

    cursorY += (titleLines.length - 1) * 56 + 44;

    // Nota manuscrita/cursiva opcional (conectada con el Dorso de la foto)
    if (noteText) {
        ctx.fillStyle = '#524b44';
        ctx.font = 'italic 400 28px "Newsreader", Georgia, serif';
        ctx.textAlign = 'left';
        const noteLines = wrapLines(ctx, `“${noteText}”`, frameW, 2);
        noteLines.forEach((line, i) => {
            ctx.fillText(line, frameX, cursorY + i * 36);
        });
    }

    // Pie de postal / sello editorial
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
    ctx.fillText(dateText ? dateText.toUpperCase() : 'REC. ORIGINAL', frameX + frameW, footerY);

    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png', 0.96));
    if (!blob) throw new Error('No se pudo generar la postal');

    const filename = `dulce-postal-${plateNum}.png`;
    const file = new File([blob], filename, { type: 'image/png' });

    // Usar compartir nativo en celular si está disponible
    if (navigator.canShare && navigator.canShare({ files: [file] }) && /Mobi|Android/i.test(navigator.userAgent)) {
        try {
            await navigator.share({
                files: [file],
                title: `Dulce & Hector — ${foto.descripcion}`
            });
            return 'shared';
        } catch (err) {
            if (err?.name === 'AbortError') return 'cancelled';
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
