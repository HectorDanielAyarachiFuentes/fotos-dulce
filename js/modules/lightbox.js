/**
 * Visor Lightbox de estudio:
 * - Precarga de láminas vecinas y transición suave
 * - Modo presentación (slideshow) con barra de progreso
 * - Tira de miniaturas interactiva
 * - Gestos swipe en móvil y atajos de teclado (← → F Espacio Esc)
 */
import { icons } from './icons.js';

const CATEGORY_LABELS = {
    dulce: 'Dulce',
    juntos: 'Juntos',
    artisticas: 'Creativa',
    hector: 'Hector',
    luna: 'Luna'
};

const SLIDESHOW_MS = 4500;

export class LightboxGallery {
    constructor(favManager, onFavoriteChanged) {
        this.favManager = favManager;
        this.onFavoriteChanged = onFavoriteChanged;

        this.lightbox = document.getElementById('album-lightbox');
        this.stage = document.getElementById('lightbox-stage');
        this.img = document.getElementById('lightbox-img');
        this.title = document.getElementById('lightbox-title');
        this.counter = document.getElementById('lightbox-counter');
        this.category = document.getElementById('lightbox-category');
        this.note = document.getElementById('lightbox-note');
        this.favBtn = document.getElementById('lightbox-fav');
        this.playBtn = document.getElementById('lightbox-play');
        this.playIcon = document.getElementById('lb-play-icon');
        this.playLabel = document.getElementById('lb-play-label');
        this.downloadBtn = document.getElementById('lightbox-download');
        this.downloadIcon = document.getElementById('lb-download-icon');
        this.closeBtn = document.getElementById('lightbox-close');
        this.prevBtn = document.getElementById('lightbox-prev');
        this.nextBtn = document.getElementById('lightbox-next');
        this.filmstrip = document.getElementById('lightbox-filmstrip');
        this.progressBar = document.getElementById('slideshow-progress');

        this.items = [];
        this.currentIndex = -1;
        this.isPlaying = false;
        this.slideTimer = null;
        this.touchStartX = 0;
        this.touchStartY = 0;
        this.loadToken = 0;

        this.init();
    }

    init() {
        if (this.closeBtn) this.closeBtn.innerHTML = icons.close;
        if (this.prevBtn) this.prevBtn.innerHTML = icons.arrowLeft;
        if (this.nextBtn) this.nextBtn.innerHTML = icons.arrowRight;
        if (this.downloadIcon) this.downloadIcon.innerHTML = icons.download;
        this.updatePlayUI();

        this.closeBtn?.addEventListener('click', () => this.close());
        this.prevBtn?.addEventListener('click', () => this.navigate(-1, true));
        this.nextBtn?.addEventListener('click', () => this.navigate(1, true));
        this.playBtn?.addEventListener('click', () => this.toggleSlideshow());
        this.favBtn?.addEventListener('click', () => this.toggleCurrentFavorite());

        this.stage?.addEventListener('click', (e) => {
            if (e.target === this.stage) this.close();
        });

        // Gestos swipe para móvil
        this.stage?.addEventListener('touchstart', (e) => {
            const t = e.touches[0];
            this.touchStartX = t.clientX;
            this.touchStartY = t.clientY;
        }, { passive: true });

        this.stage?.addEventListener('touchend', (e) => {
            if (!this.isOpen()) return;
            const t = e.changedTouches[0];
            const dx = t.clientX - this.touchStartX;
            const dy = t.clientY - this.touchStartY;
            if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.4) {
                this.navigate(dx < 0 ? 1 : -1, true);
            }
        }, { passive: true });

        window.addEventListener('keydown', (e) => {
            if (!this.isOpen()) return;
            if (e.key === 'Escape') this.close();
            if (e.key === 'ArrowLeft') this.navigate(-1, true);
            if (e.key === 'ArrowRight') this.navigate(1, true);
            if (e.key === ' ' || e.code === 'Space') {
                e.preventDefault();
                this.toggleSlideshow();
            }
            if (e.key === 'f' || e.key === 'F') {
                this.toggleCurrentFavorite();
            }
        });
    }

    isOpen() {
        return Boolean(this.lightbox && !this.lightbox.hidden && this.lightbox.classList.contains('visible'));
    }

    setItems(items) {
        this.items = items;
        this.buildFilmstrip();
    }

    buildFilmstrip() {
        if (!this.filmstrip) return;
        this.filmstrip.innerHTML = '';

        this.items.forEach((foto, idx) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'filmstrip-thumb';
            btn.setAttribute('aria-label', `Ir a ${foto.descripcion}`);
            const src = foto.miniatura || `assets/images/${foto.archivo}`;
            btn.innerHTML = `<img loading="lazy" decoding="async" src="${src}" alt="">`;
            btn.addEventListener('click', () => {
                this.open(idx);
                if (this.isPlaying) this.restartSlideCycle();
            });
            this.filmstrip.appendChild(btn);
        });
    }

    open(index, autoPlay = false) {
        if (!this.items.length) return;
        this.currentIndex = ((index % this.items.length) + this.items.length) % this.items.length;
        const foto = this.items[this.currentIndex];
        if (!foto) return;

        // Mostrar modal
        if (this.lightbox.hidden) {
            this.lightbox.hidden = false;
            requestAnimationFrame(() => {
                this.lightbox.classList.add('visible');
            });
            document.body.style.overflow = 'hidden';
        }

        // Metadatos
        const pad = String(this.currentIndex + 1).padStart(2, '0');
        const totalPad = String(this.items.length).padStart(2, '0');
        this.counter.textContent = `${pad} / ${totalPad}`;
        this.title.textContent = foto.descripcion;

        const isGif = Boolean(foto.esGif || foto.archivo.toLowerCase().endsWith('.gif'));
        const catText = (foto.categorias || []).map((c) => CATEGORY_LABELS[c] || c).join(' · ');
        this.category.textContent = isGif ? `${catText} · GIF` : catText;

        const noteParts = [foto.fecha, foto.nota].filter(Boolean);
        this.note.textContent = noteParts.join(' — ');

        if (this.downloadBtn) {
            this.downloadBtn.href = `assets/images/${foto.archivo}`;
            this.downloadBtn.download = foto.archivo;
        }

        this.updateFavUI(foto.archivo);
        this.updateFilmstripActive();

        // Carga suave con cross-fade y precarga
        const token = ++this.loadToken;
        const targetSrc = `assets/images/${foto.archivo}`;
        this.img.classList.add('is-loading');
        this.img.classList.toggle('is-cutout', foto.fondo === 'claro');
        this.img.alt = foto.descripcion;

        const loader = new Image();
        loader.onload = () => {
            if (token !== this.loadToken) return;
            this.img.src = targetSrc;
            requestAnimationFrame(() => {
                this.img.classList.remove('is-loading');
            });
        };
        loader.onerror = () => {
            if (token !== this.loadToken) return;
            this.img.src = targetSrc;
            this.img.classList.remove('is-loading');
        };
        loader.src = targetSrc;

        this.preloadNeighbors();

        if (autoPlay && !this.isPlaying) {
            this.startSlideshow();
        }
    }

    preloadNeighbors() {
        if (this.items.length < 2) return;
        const prev = this.items[(this.currentIndex - 1 + this.items.length) % this.items.length];
        const next = this.items[(this.currentIndex + 1) % this.items.length];
        [prev, next].forEach((f) => {
            if (!f) return;
            const img = new Image();
            img.src = `assets/images/${f.archivo}`;
        });
    }

    updateFilmstripActive() {
        if (!this.filmstrip) return;
        const thumbs = this.filmstrip.querySelectorAll('.filmstrip-thumb');
        thumbs.forEach((t, i) => {
            const active = i === this.currentIndex;
            t.classList.toggle('is-active', active);
            if (active) {
                t.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
            }
        });
    }

    updateFavUI(archivo) {
        if (!this.favBtn) return;
        const isFav = this.favManager.has(archivo);
        this.favBtn.classList.toggle('is-fav', isFav);
        this.favBtn.innerHTML = isFav ? icons.heart : icons.heartOutline;
        this.favBtn.setAttribute('aria-pressed', String(isFav));
    }

    toggleCurrentFavorite() {
        const foto = this.items[this.currentIndex];
        if (!foto) return;
        const nuevoEstado = this.onFavoriteChanged(foto.archivo);
        this.updateFavUI(foto.archivo);
        return nuevoEstado;
    }

    navigate(direction, fromUser = false) {
        if (!this.items.length) return;
        this.open(this.currentIndex + direction);
        if (fromUser && this.isPlaying) {
            this.restartSlideCycle();
        }
    }

    toggleSlideshow() {
        if (this.isPlaying) {
            this.stopSlideshow();
        } else {
            this.startSlideshow();
        }
    }

    startSlideshow() {
        this.isPlaying = true;
        this.updatePlayUI();
        this.restartSlideCycle();
    }

    restartSlideCycle() {
        clearTimeout(this.slideTimer);
        if (this.progressBar) {
            this.progressBar.classList.add('is-running');
            this.progressBar.style.transition = 'none';
            this.progressBar.style.width = '0%';
            void this.progressBar.offsetWidth;
            this.progressBar.style.transition = `width ${SLIDESHOW_MS}ms linear`;
            this.progressBar.style.width = '100%';
        }
        this.slideTimer = setTimeout(() => {
            if (!this.isPlaying || !this.isOpen()) return;
            this.navigate(1, false);
            this.restartSlideCycle();
        }, SLIDESHOW_MS);
    }

    stopSlideshow() {
        this.isPlaying = false;
        clearTimeout(this.slideTimer);
        this.updatePlayUI();
        if (this.progressBar) {
            this.progressBar.classList.remove('is-running');
            this.progressBar.style.transition = 'none';
            this.progressBar.style.width = '0%';
        }
    }

    updatePlayUI() {
        if (this.playBtn) this.playBtn.classList.toggle('is-active', this.isPlaying);
        if (this.playIcon) this.playIcon.innerHTML = this.isPlaying ? icons.pause : icons.play;
        if (this.playLabel) this.playLabel.textContent = this.isPlaying ? 'Pausar' : 'Presentación';
    }

    close() {
        this.stopSlideshow();
        this.lightbox.classList.remove('visible');
        document.body.style.overflow = '';
        setTimeout(() => {
            if (!this.lightbox.classList.contains('visible')) {
                this.lightbox.hidden = true;
            }
        }, 280);
    }
}
