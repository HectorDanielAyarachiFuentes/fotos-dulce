/**
 * Galería Editorial con dos vistas:
 * - 'masonry': columnas equilibradas izquierda → derecha con proporciones reales
 * - 'contact': hoja de contacto / mesa de luz estilo fotógrafo
 */
import { icons } from './icons.js';

const CATEGORY_LABELS = {
    dulce: 'Dulce',
    juntos: 'Juntos',
    artisticas: 'Creativa',
    hector: 'Hector',
    luna: 'Luna'
};

export class GalleryGrid {
    constructor(containerId, emptyId, onOpenPhoto, onToggleFav) {
        this.container = document.getElementById(containerId);
        this.emptyState = document.getElementById(emptyId);
        this.onOpenPhoto = onOpenPhoto;
        this.onToggleFav = onToggleFav;

        this.currentPhotos = [];
        this.favManager = null;
        this.viewMode = 'masonry';
        this.currentCols = this.getColumnCount();
        this.observer = null;

        this.initObserver();
        this.bindResize();
    }

    setViewMode(mode) {
        this.viewMode = mode === 'contact' ? 'contact' : 'masonry';
        if (this.currentPhotos.length > 0 && this.favManager) {
            this.render(this.currentPhotos, this.favManager);
        }
    }

    getColumnCount() {
        const w = window.innerWidth;
        if (w >= 980) return 3;
        if (w >= 560) return 2;
        return 1;
    }

    initObserver() {
        this.observer = new IntersectionObserver((entries) => {
            entries.forEach((entry) => {
                if (entry.isIntersecting) {
                    entry.target.classList.add('is-visible');
                    this.observer.unobserve(entry.target);
                }
            });
        }, {
            threshold: 0.04,
            rootMargin: '80px 0px'
        });
    }

    bindResize() {
        let timer = null;
        window.addEventListener('resize', () => {
            if (this.viewMode !== 'masonry') return;
            clearTimeout(timer);
            timer = setTimeout(() => {
                const nextCols = this.getColumnCount();
                if (nextCols !== this.currentCols) {
                    this.currentCols = nextCols;
                    if (this.currentPhotos.length > 0 && this.favManager) {
                        this.render(this.currentPhotos, this.favManager);
                    }
                }
            }, 140);
        });
    }

    createMasonryFigure(foto, index, favManager) {
        const figure = document.createElement('figure');
        figure.className = 'photo-item';
        figure.setAttribute('role', 'button');
        figure.setAttribute('tabindex', '0');
        figure.setAttribute('aria-label', `Abrir lámina: ${foto.descripcion}`);
        figure.dataset.archivo = foto.archivo;

        const isFav = favManager.has(foto.archivo);
        const plateNum = String(foto._num ?? index + 1).padStart(2, '0');
        const isGif = Boolean(foto.esGif || foto.archivo.toLowerCase().endsWith('.gif'));
        const thumbSrc = foto.miniatura || `assets/images/${foto.archivo}`;
        const fallbackSrc = `assets/images/${foto.archivo}`;

        let secondaryTag = '';
        if (isGif) {
            secondaryTag = 'GIF';
        } else if (foto.categorias) {
            const nonDulce = foto.categorias.find((c) => c !== 'dulce');
            if (nonDulce) secondaryTag = CATEGORY_LABELS[nonDulce] || '';
        }

        const aspectAttr = (foto.ancho && foto.alto)
            ? `style="aspect-ratio: ${foto.ancho} / ${foto.alto};"`
            : '';

        const cutoutAttr = foto.fondo === 'claro' ? 'data-cutout="true"' : '';

        figure.innerHTML = `
            <div class="photo-frame" ${cutoutAttr}>
                <button type="button" class="photo-fav-btn ${isFav ? 'is-fav' : ''}" data-file="${foto.archivo}" aria-label="${isFav ? 'Quitar de favoritos' : 'Guardar en favoritos'}" aria-pressed="${isFav}">
                    ${isFav ? icons.heart : icons.heartOutline}
                </button>
                <img class="photo-img" loading="lazy" decoding="async" src="${thumbSrc}" alt="${foto.descripcion}" ${aspectAttr}>
            </div>
            <figcaption class="photo-caption">
                <h3 class="photo-title">${foto.descripcion}</h3>
                <span class="photo-meta">
                    ${secondaryTag ? `<span>${secondaryTag}</span>` : ''}
                    <span>${plateNum}</span>
                </span>
            </figcaption>
        `;

        const img = figure.querySelector('.photo-img');
        if (img && thumbSrc !== fallbackSrc) {
            img.addEventListener('error', () => {
                if (img.dataset.fellBack) return;
                img.dataset.fellBack = '1';
                img.src = fallbackSrc;
            });
        }

        figure.addEventListener('click', (e) => {
            if (e.target.closest('.photo-fav-btn')) {
                e.stopPropagation();
                this.onToggleFav(foto.archivo);
                return;
            }
            this.onOpenPhoto(index);
        });

        figure.addEventListener('keydown', (e) => {
            if (e.target.closest('.photo-fav-btn')) return;
            if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                this.onOpenPhoto(index);
            }
        });

        return figure;
    }

    createContactItem(foto, index, favManager) {
        const figure = document.createElement('figure');
        figure.className = 'contact-item';
        figure.setAttribute('role', 'button');
        figure.setAttribute('tabindex', '0');
        figure.setAttribute('aria-label', `Abrir lámina: ${foto.descripcion}`);
        figure.dataset.archivo = foto.archivo;

        const isFav = favManager.has(foto.archivo);
        const plateNum = String(foto._num ?? index + 1).padStart(2, '0');
        const thumbSrc = foto.miniatura || `assets/images/${foto.archivo}`;
        const cutoutAttr = foto.fondo === 'claro' ? 'data-cutout="true"' : '';

        figure.innerHTML = `
            <div class="contact-frame" ${cutoutAttr}>
                <img class="contact-img" loading="lazy" decoding="async" src="${thumbSrc}" alt="${foto.descripcion}">
            </div>
            <figcaption class="contact-meta">
                <span>${plateNum}</span>
                <span class="contact-name">${foto.descripcion}</span>
                <span class="contact-fav-dot" ${isFav ? '' : 'hidden'}>♥</span>
            </figcaption>
        `;

        figure.addEventListener('click', () => this.onOpenPhoto(index));
        figure.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                this.onOpenPhoto(index);
            }
        });

        return figure;
    }

    updateFavoriteState(archivo, isFav) {
        const esc = CSS.escape(archivo);
        const fig = this.container?.querySelector(`[data-archivo="${esc}"]`);
        if (!fig) return;

        const btn = fig.querySelector('.photo-fav-btn');
        if (btn) {
            btn.classList.toggle('is-fav', isFav);
            btn.setAttribute('aria-pressed', String(isFav));
            btn.setAttribute('aria-label', isFav ? 'Quitar de favoritos' : 'Guardar en favoritos');
            btn.innerHTML = isFav ? icons.heart : icons.heartOutline;
        }

        const dot = fig.querySelector('.contact-fav-dot');
        if (dot) dot.hidden = !isFav;
    }

    render(photos, favManager) {
        this.currentPhotos = photos;
        this.favManager = favManager;
        this.container.innerHTML = '';

        if (photos.length === 0) {
            this.emptyState?.classList.add('visible');
            return;
        }
        this.emptyState?.classList.remove('visible');

        if (this.viewMode === 'contact') {
            this.container.className = 'contact-sheet';
            photos.forEach((foto, index) => {
                const item = this.createContactItem(foto, index, favManager);
                this.container.appendChild(item);
                this.observer.observe(item);
            });
            return;
        }

        this.container.className = 'masonry-grid';
        const colCount = this.getColumnCount();
        this.currentCols = colCount;

        const columns = [];
        const colHeights = new Array(colCount).fill(0);

        for (let c = 0; c < colCount; c++) {
            const col = document.createElement('div');
            col.className = 'masonry-col';
            this.container.appendChild(col);
            columns.push(col);
        }

        photos.forEach((foto, index) => {
            let targetCol = 0;
            for (let c = 1; c < colCount; c++) {
                if (colHeights[c] < colHeights[targetCol]) {
                    targetCol = c;
                }
            }

            const figure = this.createMasonryFigure(foto, index, favManager);
            columns[targetCol].appendChild(figure);

            const ratio = (foto.ancho && foto.alto) ? (foto.alto / foto.ancho) : 1;
            colHeights[targetCol] += Math.min(Math.max(ratio, 0.55), 1.9) + 0.18;

            this.observer.observe(figure);
        });
    }
}
