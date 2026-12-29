/**
 * Visor Lightbox de estudio:
 * - Dorso 3D interactivo (notas/fechas guardadas en localStorage)
 * - Generador de postal descargable (1080×1350)
 * - Modo Presentación de cine (Ken Burns + audio con fade + duración extra para GIFs)
 * - Tira de miniaturas, precarga y gestos swipe en móvil
 */
import { icons } from './icons.js';
import { generateAndSharePostcard } from './postcard.js';

const CATEGORY_LABELS = {
    dulce: 'Dulce',
    juntos: 'Juntos',
    artisticas: 'Creativa',
    hector: 'Hector',
    luna: 'Luna'
};

const NOTES_KEY = 'dulce_notas_v1';
const SLIDESHOW_PHOTO_MS = 4800;
const SLIDESHOW_GIF_MS = 6200;

export class LightboxGallery {
    constructor(favManager, callbacks = {}) {
        this.favManager = favManager;
        this.onFavoriteChanged = callbacks.onFavoriteChanged || (() => false);
        this.onToast = callbacks.onToast || (() => {});
        this.onCinemaStart = callbacks.onCinemaStart || (() => {});
        this.onCinemaStop = callbacks.onCinemaStop || (() => {});

        this.lightbox = document.getElementById('album-lightbox');
        this.stage = document.getElementById('lightbox-stage');
        this.flipCard = document.getElementById('lb-flip-card');
        this.img = document.getElementById('lightbox-img');
        this.title = document.getElementById('lightbox-title');
        this.counter = document.getElementById('lightbox-counter');
        this.category = document.getElementById('lightbox-category');
        this.note = document.getElementById('lightbox-note');

        this.flipBtn = document.getElementById('lightbox-flip');
        this.flipIcon = document.getElementById('lb-flip-icon');
        this.flipLabel = document.getElementById('lb-flip-label');
        this.postcardBtn = document.getElementById('lightbox-postcard');
        this.postcardIcon = document.getElementById('lb-postcard-icon');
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

        // Dorso / Postal
        this.backPlateNum = document.getElementById('back-plate-num');
        this.backTitle = document.getElementById('back-title');
        this.backDateInput = document.getElementById('back-date-input');
        this.backNoteInput = document.getElementById('back-note-input');
        this.backSaveStatus = document.getElementById('back-save-status');
        this.backReturnBtn = document.getElementById('back-return-btn');

        this.notes = this.loadNotes();
        this.items = [];
        this.currentIndex = -1;
        this.isPlaying = false;
        this.isFlipped = false;
        this.slideTimer = null;
        this.touchStartX = 0;
        this.touchStartY = 0;
        this.loadToken = 0;

        this.init();
    }

    loadNotes() {
        try {
            const raw = localStorage.getItem(NOTES_KEY);
            return raw ? JSON.parse(raw) : {};
        } catch {
            return {};
        }
    }

    saveNotes() {
        try {
            localStorage.setItem(NOTES_KEY, JSON.stringify(this.notes));
        } catch {
            // Ignorar si no hay almacenamiento
        }
    }

    getMeta(foto) {
        const local = this.notes[foto.archivo] || {};
        return {
            fecha: local.fecha !== undefined ? local.fecha : (foto.fecha || ''),
            nota: local.nota !== undefined ? local.nota : (foto.nota || '')
        };
    }

    init() {
        if (this.closeBtn) this.closeBtn.innerHTML = icons.close;
        if (this.prevBtn) this.prevBtn.innerHTML = icons.arrowLeft;
        if (this.nextBtn) this.nextBtn.innerHTML = icons.arrowRight;
        if (this.downloadIcon) this.downloadIcon.innerHTML = icons.download;
        if (this.flipIcon) this.flipIcon.innerHTML = icons.flip;
        if (this.postcardIcon) this.postcardIcon.innerHTML = icons.postcard;
        this.updatePlayUI();

        this.closeBtn?.addEventListener('click', () => this.close());
        this.prevBtn?.addEventListener('click', () => this.navigate(-1, true));
        this.nextBtn?.addEventListener('click', () => this.navigate(1, true));
        this.playBtn?.addEventListener('click', () => this.toggleSlideshow());
        this.favBtn?.addEventListener('click', () => this.toggleCurrentFavorite());
        this.flipBtn?.addEventListener('click', () => this.toggleFlip());
        this.backReturnBtn?.addEventListener('click', () => this.setFlipped(false));
        this.postcardBtn?.addEventListener('click', () => this.exportPostcard());

        // Auto-guardado de fecha y nota del dorso
        const handleNoteEdit = () => {
            const foto = this.items[this.currentIndex];
            if (!foto) return;
            this.notes[foto.archivo] = {
                fecha: this.backDateInput?.value.trim() || '',
                nota: this.backNoteInput?.value || ''
            };
            this.saveNotes();
            this.renderNoteCaption(foto);
            if (this.backSaveStatus) this.backSaveStatus.textContent = 'Guardado ✓';
        };

        this.backDateInput?.addEventListener('input', handleNoteEdit);
        this.backNoteInput?.addEventListener('input', handleNoteEdit);

        this.stage?.addEventListener('click', (e) => {
            if (e.target === this.stage || e.target.id === 'lb-flip-scene') {
                this.close();
            }
        });

        // Gestos swipe en móvil (no interferir cuando está volteada)
        this.stage?.addEventListener('touchstart', (e) => {
            if (this.isFlipped) return;
            const t = e.touches[0];
            this.touchStartX = t.clientX;
            this.touchStartY = t.clientY;
        }, { passive: true });

        this.stage?.addEventListener('touchend', (e) => {
            if (!this.isOpen() || this.isFlipped) return;
            const t = e.changedTouches[0];
            const dx = t.clientX - this.touchStartX;
            const dy = t.clientY - this.touchStartY;
            if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.4) {
                this.navigate(dx < 0 ? 1 : -1, true);
            }
        }, { passive: true });

        window.addEventListener('keydown', (e) => {
            if (!this.isOpen()) return;
            const typing = e.target && (e.target.tagName === 'TEXTAREA' || e.target.tagName === 'INPUT');

            if (e.key === 'Escape') {
                if (this.isFlipped) {
                    this.setFlipped(false);
                } else {
                    this.close();
                }
                return;
            }

            if (typing) return;

            if (e.key === 'ArrowLeft') this.navigate(-1, true);
            if (e.key === 'ArrowRight') this.navigate(1, true);
            if (e.key === ' ' || e.code === 'Space') {
                e.preventDefault();
                this.toggleSlideshow();
            }
            if (e.key === 'f' || e.key === 'F') {
                this.toggleCurrentFavorite();
            }
            if (e.key === 'd' || e.key === 'D') {
                this.toggleFlip();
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

    renderNoteCaption(foto) {
        const meta = this.getMeta(foto);
        const parts = [meta.fecha, meta.nota.trim()].filter(Boolean);
        this.note.textContent = parts.join(' — ');
    }

    setFlipped(flipped) {
        this.isFlipped = flipped;
        this.flipCard?.classList.toggle('is-flipped', flipped);
        this.flipBtn?.classList.toggle('is-active', flipped);
        this.flipBtn?.setAttribute('aria-pressed', String(flipped));
        if (this.flipLabel) this.flipLabel.textContent = flipped ? 'Frente' : 'Dorso';

        // Pausar presentación al dar vuelta para escribir tranquilo
        if (flipped && this.isPlaying) {
            this.stopSlideshow();
        }
    }

    toggleFlip() {
        this.setFlipped(!this.isFlipped);
    }

    async exportPostcard() {
        const foto = this.items[this.currentIndex];
        if (!foto) return;
        const meta = this.getMeta(foto);
        this.onToast('Generando postal…');
        try {
            const result = await generateAndSharePostcard(foto, {
                index: this.currentIndex + 1,
                fecha: meta.fecha,
                nota: meta.nota
            });
            if (result === 'downloaded') this.onToast('Postal descargada');
            else if (result === 'shared') this.onToast('Postal compartida');
        } catch (err) {
            console.error('Error al generar postal:', err);
            this.onToast('No se pudo generar la postal');
        }
    }

    open(index, autoPlay = false) {
        if (!this.items.length) return;
        this.currentIndex = ((index % this.items.length) + this.items.length) % this.items.length;
        const foto = this.items[this.currentIndex];
        if (!foto) return;

        // Volver siempre al frente al cambiar de lámina
        if (this.isFlipped) {
            this.setFlipped(false);
        }

        if (this.lightbox.hidden) {
            this.lightbox.hidden = false;
            requestAnimationFrame(() => {
                this.lightbox.classList.add('visible');
            });
            document.body.style.overflow = 'hidden';
        }

        const pad = String(this.currentIndex + 1).padStart(2, '0');
        const totalPad = String(this.items.length).padStart(2, '0');
        const plateNum = String(foto._num ?? this.currentIndex + 1).padStart(2, '0');
        this.counter.textContent = `${pad} / ${totalPad}`;
        this.title.textContent = foto.descripcion;

        const isGif = Boolean(foto.esGif || foto.archivo.toLowerCase().endsWith('.gif'));
        const catText = (foto.categorias || []).map((c) => CATEGORY_LABELS[c] || c).join(' · ');
        this.category.textContent = isGif ? `${catText} · GIF` : catText;

        // Poblar dorso
        const meta = this.getMeta(foto);
        if (this.backPlateNum) this.backPlateNum.textContent = `Lámina N.º ${plateNum}`;
        if (this.backTitle) this.backTitle.textContent = foto.descripcion;
        if (this.backDateInput) this.backDateInput.value = meta.fecha;
        if (this.backNoteInput) this.backNoteInput.value = meta.nota;
        if (this.backSaveStatus) {
            this.backSaveStatus.textContent = (meta.fecha || meta.nota) ? 'Guardado ✓' : 'Se guarda automáticamente';
        }

        this.renderNoteCaption(foto);

        if (this.downloadBtn) {
            this.downloadBtn.href = `assets/images/${foto.archivo}`;
            this.downloadBtn.download = foto.archivo;
        }

        this.updateFavUI(foto.archivo);
        this.updateFilmstripActive();

        const token = ++this.loadToken;
        const targetSrc = `assets/images/${foto.archivo}`;
        this.img.classList.add('is-loading');
        this.img.classList.remove('is-kenburns');
        this.img.classList.toggle('is-cutout', foto.fondo === 'claro');
        this.img.alt = foto.descripcion;

        const loader = new Image();
        loader.onload = () => {
            if (token !== this.loadToken) return;
            this.img.src = targetSrc;
            requestAnimationFrame(() => {
                this.img.classList.remove('is-loading');
                if (this.isPlaying && !isGif) {
                    void this.img.offsetWidth;
                    this.img.classList.add('is-kenburns');
                }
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
        if (this.isFlipped) this.setFlipped(false);
        this.isPlaying = true;
        this.lightbox.classList.add('is-cinema');
        this.updatePlayUI();
        this.onCinemaStart();
        this.restartSlideCycle();
    }

    restartSlideCycle() {
        clearTimeout(this.slideTimer);
        const foto = this.items[this.currentIndex];
        const isGif = Boolean(foto && (foto.esGif || foto.archivo.toLowerCase().endsWith('.gif')));
        const duration = isGif ? SLIDESHOW_GIF_MS : SLIDESHOW_PHOTO_MS;

        if (!isGif && this.img) {
            this.img.classList.remove('is-kenburns');
            void this.img.offsetWidth;
            this.img.classList.add('is-kenburns');
        }

        if (this.progressBar) {
            this.progressBar.classList.add('is-running');
            this.progressBar.style.transition = 'none';
            this.progressBar.style.width = '0%';
            void this.progressBar.offsetWidth;
            this.progressBar.style.transition = `width ${duration}ms linear`;
            this.progressBar.style.width = '100%';
        }

        this.slideTimer = setTimeout(() => {
            if (!this.isPlaying || !this.isOpen()) return;
            this.navigate(1, false);
            this.restartSlideCycle();
        }, duration);
    }

    stopSlideshow() {
        const wasPlaying = this.isPlaying;
        this.isPlaying = false;
        clearTimeout(this.slideTimer);
        this.lightbox.classList.remove('is-cinema');
        this.img?.classList.remove('is-kenburns');
        this.updatePlayUI();
        if (this.progressBar) {
            this.progressBar.classList.remove('is-running');
            this.progressBar.style.transition = 'none';
            this.progressBar.style.width = '0%';
        }
        if (wasPlaying) this.onCinemaStop();
    }

    updatePlayUI() {
        if (this.playBtn) this.playBtn.classList.toggle('is-active', this.isPlaying);
        if (this.playIcon) this.playIcon.innerHTML = this.isPlaying ? icons.pause : icons.play;
        if (this.playLabel) this.playLabel.textContent = this.isPlaying ? 'Pausar' : 'Presentación';
    }

    close() {
        this.stopSlideshow();
        if (this.isFlipped) this.setFlipped(false);
        this.lightbox.classList.remove('visible');
        document.body.style.overflow = '';
        setTimeout(() => {
            if (!this.lightbox.classList.contains('visible')) {
                this.lightbox.hidden = true;
            }
        }, 280);
    }
}
