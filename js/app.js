/**
 * Controlador principal — Dulce & Hector · Archivo Fotográfico
 */
import { icons } from './modules/icons.js';
import { FavoritesManager } from './modules/favorites.js';
import { LightboxGallery } from './modules/lightbox.js';
import { GalleryGrid } from './modules/gallery.js';

const THEME_KEY = 'dulce_theme_v2';

class DulceAlbumApp {
    constructor() {
        this.todasLasFotos = [];
        this.fotosFiltradas = [];
        this.categoriaActiva = 'todas';
        this.busquedaActual = '';
        this.featuredItems = [];
        this.featuredIdx = 0;
        this.toastTimer = null;

        this.favManager = new FavoritesManager();
        this.lightbox = new LightboxGallery(this.favManager, (archivo) => this.toggleFavorite(archivo));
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

    configurarPortadaDestacada() {
        const preferidas = ['Dulce-Hector.jpg', 'Dulce-retrato-estudio.png', 'Dulce-oleo-corona.jpg', 'Dulce-corazones.jpg'];
        this.featuredItems = preferidas
            .map((name) => this.todasLasFotos.find((f) => f.archivo === name))
            .filter(Boolean);

        if (this.featuredItems.length === 0) {
            this.featuredItems = this.todasLasFotos.slice(0, 3);
        }

        const switcher = document.getElementById('featured-switcher');
        if (switcher) {
            switcher.innerHTML = '';
            this.featuredItems.forEach((foto, i) => {
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = `plate-tab ${i === 0 ? 'active' : ''}`;
                btn.textContent = String(i + 1).padStart(2, '0');
                btn.setAttribute('aria-label', `Ver destacada: ${foto.descripcion}`);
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

    setupEventListeners() {
        // Filtros
        document.querySelectorAll('.filter-tab').forEach((btn) => {
            btn.addEventListener('click', () => {
                this.categoriaActiva = btn.dataset.category;
                this.sincronizarUIFiltros();
                this.filtrarYRenderizar();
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

        // Música
        const musicBtn = document.getElementById('music-toggle-btn');
        const audio = document.getElementById('album-audio');
        let playingMusic = false;

        if (musicBtn && audio) {
            musicBtn.addEventListener('click', () => {
                const iconWrap = document.getElementById('music-icon-wrap');
                const label = document.getElementById('music-label');

                if (!playingMusic) {
                    audio.play().then(() => {
                        playingMusic = true;
                        musicBtn.classList.add('is-active');
                        if (iconWrap) iconWrap.innerHTML = icons.volume;
                        if (label) label.textContent = 'Sonando';
                    }).catch(() => {
                        this.mostrarToast('No se pudo reproducir el audio');
                    });
                } else {
                    audio.pause();
                    playingMusic = false;
                    musicBtn.classList.remove('is-active');
                    if (iconWrap) iconWrap.innerHTML = icons.music;
                    if (label) label.textContent = 'Música';
                }
            });
        }

        // Modo presentación
        const startSlideshow = () => {
            if (this.fotosFiltradas.length === 0) return;
            this.lightbox.open(0, true);
        };
        document.getElementById('slideshow-start-btn')?.addEventListener('click', startSlideshow);
        document.getElementById('hero-slideshow-btn')?.addEventListener('click', startSlideshow);

        // Volver arriba suavemente (evita el bug de #top en headers sticky)
        document.querySelectorAll('a[href="#top"]').forEach((link) => {
            link.addEventListener('click', (e) => {
                e.preventDefault();
                window.scrollTo({ top: 0, behavior: 'smooth' });
            });
        });

        // Al azar (sin confeti)
        document.getElementById('album-btn-random')?.addEventListener('click', () => {
            if (this.fotosFiltradas.length === 0) return;
            const azar = Math.floor(Math.random() * this.fotosFiltradas.length);
            this.lightbox.open(azar);
        });

        // Tema (claro editorial por defecto / oscuro museo)
        const themeBtn = document.getElementById('theme-toggle-btn');
        themeBtn?.addEventListener('click', () => {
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
        }, 2000);
    }
}

document.addEventListener('DOMContentLoaded', () => {
    new DulceAlbumApp();
});
