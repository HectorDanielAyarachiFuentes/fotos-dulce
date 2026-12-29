/**
 * Controlador principal — Dulce & Hector · Archivo Fotográfico
 */
import { icons } from './modules/icons.js';
import { FavoritesManager } from './modules/favorites.js';
import { LightboxGallery } from './modules/lightbox.js';
import { GalleryGrid } from './modules/gallery.js';

const THEME_KEY = 'dulce_theme_v2';
const VIEW_KEY = 'dulce_view_mode';
const MONTHS_ES = ['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'];

class DulceAlbumApp {
    constructor() {
        this.todasLasFotos = [];
        this.fotosFiltradas = [];
        this.categoriaActiva = 'todas';
        this.busquedaActual = '';
        this.featuredItems = [];
        this.featuredIdx = 0;
        this.dailyLabel = '';
        this.toastTimer = null;

        // Audio con fade-in / fade-out suave
        this.audio = document.getElementById('album-audio');
        this.playingMusic = false;
        this.cinemaAutoStartedMusic = false;
        this.fadeRaf = null;

        this.favManager = new FavoritesManager();
        this.lightbox = new LightboxGallery(this.favManager, {
            onFavoriteChanged: (archivo) => this.toggleFavorite(archivo),
            onToast: (msg) => this.mostrarToast(msg),
            onCinemaStart: () => {
                if (!this.playingMusic && this.audio) {
                    this.cinemaAutoStartedMusic = true;
                    this.startAudioFadeIn(true);
                }
            },
            onCinemaStop: () => {
                if (this.cinemaAutoStartedMusic) {
                    this.cinemaAutoStartedMusic = false;
                    this.stopAudioFadeOut();
                }
            }
        });

        this.gallery = new GalleryGrid(
            'album-grid',
            'album-empty',
            (idx) => this.lightbox.open(idx),
            (archivo) => this.toggleFavorite(archivo)
        );

        this.init();
    }

    async init() {
        this.inyectarIconosUI();
        this.initTheme();
        this.initViewMode();

        try {
            const res = await fetch('fotos.json');
            const data = await res.json();
            this.todasLasFotos = data.fotos.map((foto, idx) => ({ ...foto, _num: idx + 1 }));

            this.actualizarMetaArchivo();
            this.configurarPortadaDestacada();
            this.actualizarContadoresFiltros();
            this.filtrarYRenderizar();
            this.setupEventListeners();
            this.initMagneticElements();
        } catch (err) {
            console.error('Error al cargar fotos.json:', err);
            this.mostrarToast('No se pudieron cargar las láminas');
        }
    }

    inyectarIconosUI() {
        const setIcon = (id, svg) => {
            const el = document.getElementById(id);
            if (el) el.innerHTML = svg;
        };

        setIcon('search-icon-wrap', icons.search);
        setIcon('clear-search-btn', icons.close);
        setIcon('music-icon-wrap', icons.music);
        setIcon('play-icon-wrap', icons.play);
        setIcon('hero-arrow-wrap', icons.arrowDown);
        setIcon('shuffle-icon-wrap', icons.shuffle);
        setIcon('view-masonry-btn', icons.viewMasonry);
        setIcon('view-contact-btn', icons.viewContact);
    }

    actualizarMetaArchivo() {
        const total = this.todasLasFotos.length;
        const gifs = this.todasLasFotos.filter((f) => this.esGif(f)).length;

        const eyebrow = document.getElementById('archive-eyebrow');
        if (eyebrow) {
            eyebrow.textContent = gifs > 0
                ? `Archivo familiar · ${total} láminas · ${gifs} GIFs`
                : `Archivo familiar · ${total} fotografías`;
        }

        const colophon = document.getElementById('footer-colophon');
        if (colophon) {
            colophon.textContent = `Dulce & Hector — Archivo Fotográfico · ${total} láminas`;
        }
    }

    esGif(foto) {
        return Boolean(foto.esGif || foto.archivo.toLowerCase().endsWith('.gif'));
    }

    elegirLaminaDelDia() {
        const candidatos = this.todasLasFotos.filter((f) => {
            if (this.esGif(f)) return false;
            if (!f.ancho || !f.alto) return true;
            const ratio = f.alto / f.ancho;
            return ratio >= 0.72 && ratio <= 1.65;
        });
        const pool = candidatos.length > 0 ? candidatos : this.todasLasFotos;
        if (pool.length === 0) return null;

        const now = new Date();
        const start = new Date(now.getFullYear(), 0, 0);
        const dayOfYear = Math.floor((now - start) / 86400000);
        const seed = now.getFullYear() * 367 + dayOfYear;
        const chosen = pool[seed % pool.length];

        this.dailyLabel = `Lámina del día · ${now.getDate()} ${MONTHS_ES[now.getMonth()]}`;
        return chosen;
    }

    configurarPortadaDestacada() {
        const laminaDia = this.elegirLaminaDelDia();
        const preferidas = ['Dulce-Hector.jpg', 'Dulce-oleo-corona.jpg', 'Dulce-retrato-estudio.png']
            .map((name) => this.todasLasFotos.find((f) => f.archivo === name))
            .filter(Boolean);

        // 01 = Lámina del día automática, 02..04 = destacadas icónicas sin repetir
        const seen = new Set();
        this.featuredItems = [laminaDia, ...preferidas]
            .filter((f) => {
                if (!f || seen.has(f.archivo)) return false;
                seen.add(f.archivo);
                return true;
            })
            .slice(0, 4);

        const switcher = document.getElementById('featured-switcher');
        if (switcher) {
            switcher.innerHTML = '';
            this.featuredItems.forEach((foto, i) => {
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = `plate-tab ${i === 0 ? 'active' : ''}`;
                btn.textContent = String(i + 1).padStart(2, '0');
                btn.setAttribute('aria-label', i === 0 ? `Lámina del día: ${foto.descripcion}` : `Ver destacada: ${foto.descripcion}`);
                btn.addEventListener('click', () => this.mostrarDestacada(i));
                switcher.appendChild(btn);
            });
        }

        const plateBtn = document.getElementById('featured-plate-btn');
        plateBtn?.addEventListener('click', () => {
            const actual = this.featuredItems[this.featuredIdx];
            if (!actual) return;
            const idxEnFiltradas = this.fotosFiltradas.findIndex((f) => f.archivo === actual.archivo);
            if (idxEnFiltradas !== -1) {
                this.lightbox.open(idxEnFiltradas);
            } else {
                this.categoriaActiva = 'todas';
                this.busquedaActual = '';
                this.sincronizarUIFiltros();
                this.filtrarYRenderizar();
                const idx = this.fotosFiltradas.findIndex((f) => f.archivo === actual.archivo);
                if (idx !== -1) this.lightbox.open(idx);
            }
        });

        this.mostrarDestacada(0, true);
    }

    mostrarDestacada(index, instant = false) {
        const foto = this.featuredItems[index];
        if (!foto) return;
        this.featuredIdx = index;

        const img = document.getElementById('featured-plate-img');
        const caption = document.getElementById('featured-plate-caption');
        const stamp = document.getElementById('daily-stamp');
        const src = foto.miniatura || `assets/images/${foto.archivo}`;

        if (img) {
            if (instant) {
                img.src = src;
                img.alt = foto.descripcion;
            } else {
                img.classList.add('is-swapping');
                setTimeout(() => {
                    img.src = src;
                    img.alt = foto.descripcion;
                    img.classList.remove('is-swapping');
                }, 180);
            }
        }
        if (caption) caption.textContent = foto.descripcion;
        if (stamp) stamp.textContent = index === 0 ? this.dailyLabel : '';

        document.querySelectorAll('.plate-tab').forEach((tab, i) => {
            tab.classList.toggle('active', i === index);
        });
    }

    toggleFavorite(archivo) {
        const nuevoEstado = this.favManager.toggle(archivo);
        this.actualizarContadoresFiltros();
        this.gallery.updateFavoriteState(archivo, nuevoEstado);
        this.mostrarToast(nuevoEstado ? 'Guardada en favoritos' : 'Quitada de favoritos');

        if (this.categoriaActiva === 'favoritos' && !nuevoEstado) {
            this.filtrarYRenderizar();
        }
        return nuevoEstado;
    }

    filtrarYRenderizar() {
        const q = this.busquedaActual.toLowerCase();

        this.fotosFiltradas = this.todasLasFotos.filter((foto) => {
            let matchCat = true;
            if (this.categoriaActiva === 'favoritos') {
                matchCat = this.favManager.has(foto.archivo);
            } else if (this.categoriaActiva === 'gifs') {
                matchCat = this.esGif(foto);
            } else if (this.categoriaActiva !== 'todas') {
                matchCat = Boolean(foto.categorias && foto.categorias.includes(this.categoriaActiva));
            }

            const matchQuery = !q
                || foto.descripcion.toLowerCase().includes(q)
                || (foto.categorias && foto.categorias.some((c) => c.toLowerCase().includes(q)))
                || (q === 'gif' && this.esGif(foto));

            return matchCat && matchQuery;
        });

        this.lightbox.setItems(this.fotosFiltradas);
        this.gallery.render(this.fotosFiltradas, this.favManager);

        const countEl = document.getElementById('result-count');
        if (countEl) {
            countEl.textContent = `${this.fotosFiltradas.length} de ${this.todasLasFotos.length}`;
        }
    }

    actualizarContadoresFiltros() {
        const counts = {
            todas: this.todasLasFotos.length,
            favoritos: this.favManager.count(),
            gifs: this.todasLasFotos.filter((f) => this.esGif(f)).length
        };

        this.todasLasFotos.forEach((f) => {
            (f.categorias || []).forEach((cat) => {
                counts[cat] = (counts[cat] || 0) + 1;
            });
        });

        document.querySelectorAll('.filter-tab').forEach((btn) => {
            const cat = btn.dataset.category;
            const countSpan = btn.querySelector('.count');
            if (countSpan) countSpan.textContent = String(counts[cat] || 0);
        });
    }

    sincronizarUIFiltros() {
        document.querySelectorAll('.filter-tab').forEach((btn) => {
            const active = btn.dataset.category === this.categoriaActiva;
            btn.classList.toggle('active', active);
            btn.setAttribute('aria-selected', String(active));
        });
        const searchInput = document.getElementById('album-search');
        const clearBtn = document.getElementById('clear-search-btn');
        if (searchInput) searchInput.value = this.busquedaActual;
        clearBtn?.classList.toggle('visible', this.busquedaActual.length > 0);
    }

    initViewMode() {
        const saved = localStorage.getItem(VIEW_KEY) || 'masonry';
        this.applyViewMode(saved, false);
    }

    applyViewMode(mode, notify = true) {
        const clean = mode === 'contact' ? 'contact' : 'masonry';
        localStorage.setItem(VIEW_KEY, clean);
        this.gallery.setViewMode(clean);

        document.querySelectorAll('.view-btn').forEach((btn) => {
            const active = btn.dataset.view === clean;
            btn.classList.toggle('active', active);
            btn.setAttribute('aria-pressed', String(active));
        });

        if (notify) {
            this.mostrarToast(clean === 'contact' ? 'Vista mesa de luz' : 'Vista galería');
        }
    }

    fadeVolume(target, durationMs, onDone) {
        if (!this.audio) return;
        cancelAnimationFrame(this.fadeRaf);
        const startVol = this.audio.volume;
        const startTime = performance.now();

        const step = (now) => {
            const t = Math.min(1, (now - startTime) / durationMs);
            const eased = t * (2 - t);
            this.audio.volume = Math.max(0, Math.min(1, startVol + (target - startVol) * eased));
            if (t < 1) {
                this.fadeRaf = requestAnimationFrame(step);
            } else if (onDone) {
                onDone();
            }
        };
        this.fadeRaf = requestAnimationFrame(step);
    }

    updateMusicUI() {
        const musicBtn = document.getElementById('music-toggle-btn');
        const iconWrap = document.getElementById('music-icon-wrap');
        const label = document.getElementById('music-label');
        musicBtn?.classList.toggle('is-active', this.playingMusic);
        if (iconWrap) iconWrap.innerHTML = this.playingMusic ? icons.volume : icons.music;
        if (label) label.textContent = this.playingMusic ? 'Sonando' : 'Música';
    }

    startAudioFadeIn(silentFail = false) {
        if (!this.audio) return;
        this.audio.volume = 0;
        this.audio.play().then(() => {
            this.playingMusic = true;
            this.updateMusicUI();
            this.fadeVolume(0.7, 1400);
        }).catch(() => {
            this.cinemaAutoStartedMusic = false;
            if (!silentFail) this.mostrarToast('No se pudo reproducir el audio');
        });
    }

    stopAudioFadeOut() {
        if (!this.audio) return;
        this.playingMusic = false;
        this.updateMusicUI();
        this.fadeVolume(0, 800, () => {
            if (!this.playingMusic) this.audio.pause();
        });
    }

    setupEventListeners() {
        // Filtros
        document.querySelectorAll('.filter-tab').forEach((btn) => {
            btn.addEventListener('click', () => {
                this.categoriaActiva = btn.dataset.category;
                this.sincronizarUIFiltros();
                this.filtrarYRenderizar();
            });
        });

        // Switcher de vista
        document.querySelectorAll('.view-btn').forEach((btn) => {
            btn.addEventListener('click', () => {
                this.applyViewMode(btn.dataset.view, true);
            });
        });

        // Reset desde estado vacío
        document.getElementById('reset-filters-btn')?.addEventListener('click', () => {
            this.categoriaActiva = 'todas';
            this.busquedaActual = '';
            this.sincronizarUIFiltros();
            this.filtrarYRenderizar();
        });

        // Búsqueda
        const searchInput = document.getElementById('album-search');
        const clearBtn = document.getElementById('clear-search-btn');

        searchInput?.addEventListener('input', (e) => {
            this.busquedaActual = e.target.value.trim();
            clearBtn?.classList.toggle('visible', this.busquedaActual.length > 0);
            this.filtrarYRenderizar();
        });

        clearBtn?.addEventListener('click', () => {
            if (!searchInput) return;
            searchInput.value = '';
            this.busquedaActual = '';
            clearBtn.classList.remove('visible');
            this.filtrarYRenderizar();
            searchInput.focus();
        });

        // Música con fade suave
        document.getElementById('music-toggle-btn')?.addEventListener('click', () => {
            this.cinemaAutoStartedMusic = false;
            if (!this.playingMusic) {
                this.startAudioFadeIn(false);
            } else {
                this.stopAudioFadeOut();
            }
        });

        // Modo presentación de cine
        const startSlideshow = () => {
            if (this.fotosFiltradas.length === 0) return;
            this.lightbox.open(0, true);
        };
        document.getElementById('slideshow-start-btn')?.addEventListener('click', startSlideshow);
        document.getElementById('hero-slideshow-btn')?.addEventListener('click', startSlideshow);

        // Volver arriba suavemente (evita bug de #top en headers sticky)
        document.querySelectorAll('a[href="#top"]').forEach((link) => {
            link.addEventListener('click', (e) => {
                e.preventDefault();
                window.scrollTo({ top: 0, behavior: 'smooth' });
            });
        });

        // Al azar
        document.getElementById('album-btn-random')?.addEventListener('click', () => {
            if (this.fotosFiltradas.length === 0) return;
            const azar = Math.floor(Math.random() * this.fotosFiltradas.length);
            this.lightbox.open(azar);
        });

        // Tema
        document.getElementById('theme-toggle-btn')?.addEventListener('click', () => {
            const current = document.documentElement.getAttribute('data-theme') || 'light';
            const next = current === 'light' ? 'dark' : 'light';
            document.documentElement.setAttribute('data-theme', next);
            localStorage.setItem(THEME_KEY, next);
            this.actualizarIconoTema(next);
            this.mostrarToast(next === 'dark' ? 'Modo galería oscura' : 'Modo papel editorial');
        });
    }

    initMagneticElements() {
        const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
        const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        if (!finePointer || reduceMotion) return;

        const attach = (el, maxMove, parallaxImg = null, imgMove = 0) => {
            if (!el) return;
            el.addEventListener('pointermove', (e) => {
                const r = el.getBoundingClientRect();
                const nx = ((e.clientX - r.left) / r.width) * 2 - 1;
                const ny = ((e.clientY - r.top) / r.height) * 2 - 1;
                el.classList.add('is-magnetic-active');
                el.style.setProperty('--mag-x', `${(nx * maxMove).toFixed(2)}px`);
                el.style.setProperty('--mag-y', `${(ny * maxMove).toFixed(2)}px`);
                if (parallaxImg && imgMove) {
                    el.style.setProperty('--img-x', `${(-nx * imgMove).toFixed(2)}px`);
                    el.style.setProperty('--img-y', `${(-ny * imgMove).toFixed(2)}px`);
                }
            });
            el.addEventListener('pointerleave', () => {
                el.classList.remove('is-magnetic-active');
                el.style.setProperty('--mag-x', '0px');
                el.style.setProperty('--mag-y', '0px');
                if (parallaxImg) {
                    el.style.setProperty('--img-x', '0px');
                    el.style.setProperty('--img-y', '0px');
                }
            });
        };

        attach(
            document.getElementById('featured-plate-btn'),
            8,
            document.getElementById('featured-plate-img'),
            4
        );
        attach(document.querySelector('.btn-primary'), 4);
    }

    initTheme() {
        const saved = localStorage.getItem(THEME_KEY) || 'light';
        document.documentElement.setAttribute('data-theme', saved);
        this.actualizarIconoTema(saved);
    }

    actualizarIconoTema(theme) {
        const themeBtn = document.getElementById('theme-toggle-btn');
        if (!themeBtn) return;
        themeBtn.innerHTML = theme === 'light' ? icons.moon : icons.sun;
        themeBtn.setAttribute('data-tooltip', theme === 'light' ? 'Modo galería oscura' : 'Modo papel editorial');
    }

    mostrarToast(msg) {
        const toast = document.getElementById('toast');
        if (!toast) return;
        toast.textContent = msg;
        toast.classList.add('visible');
        clearTimeout(this.toastTimer);
        this.toastTimer = setTimeout(() => {
            toast.classList.remove('visible');
        }, 2100);
    }
}

document.addEventListener('DOMContentLoaded', () => {
    new DulceAlbumApp();
});
