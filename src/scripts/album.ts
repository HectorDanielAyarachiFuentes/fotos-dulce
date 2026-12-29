import { icons } from '../lib/icons';
import { generateAndSharePostcard } from '../lib/postcard';
import type { Photo } from '../lib/photos';
import {
  initGlobalChrome,
  loadFavorites,
  saveFavorites,
  loadNotes,
  saveNotes,
  showToast,
  startMusicFadeIn,
  stopMusicFadeOut,
  isMusicPlaying,
  copyToClipboard,
} from './shared';

const VIEW_KEY = 'dulce_view_mode';
const MONTHS_ES = ['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'];
const SLIDESHOW_PHOTO_MS = 4800;
const SLIDESHOW_GIF_MS = 6200;
const CATEGORY_LABELS: Record<string, string> = {
  dulce: 'Dulce',
  juntos: 'Juntos',
  artisticas: 'Creativa',
  hector: 'Hector',
  luna: 'Luna',
};

let cleanupKeyListener: (() => void) | null = null;
let cleanupResizeListener: (() => void) | null = null;

export function initAlbumPage() {
  initGlobalChrome();

  const dataEl = document.getElementById('photos-data');
  const grid = document.getElementById('album-grid');
  if (!dataEl || !grid) return;

  // Evitar listeners duplicados al volver con ClientRouter
  if (cleanupKeyListener) cleanupKeyListener();
  if (cleanupResizeListener) cleanupResizeListener();

  const allPhotos: Photo[] = JSON.parse(dataEl.textContent || '[]');
  let filteredPhotos: Photo[] = [...allPhotos];
  let activeCategory = 'todas';
  let searchQuery = '';
  let viewMode: 'masonry' | 'contact' = localStorage.getItem(VIEW_KEY) === 'contact' ? 'contact' : 'masonry';

  const favs = loadFavorites();
  const notes = loadNotes();

  const getNoteMeta = (foto: Photo) => {
    const local = notes[foto.archivo] || {};
    return {
      fecha: local.fecha !== undefined ? local.fecha : (foto.fecha || ''),
      nota: local.nota !== undefined ? local.nota : (foto.nota || ''),
    };
  };

  // --- Portada destacada + Lámina del día ---
  const chooseDaily = (): Photo | null => {
    const pool = allPhotos.filter((f) => {
      if (f.isGif) return false;
      if (!f.ancho || !f.alto) return true;
      const ratio = f.alto / f.ancho;
      return ratio >= 0.72 && ratio <= 1.65;
    });
    const list = pool.length > 0 ? pool : allPhotos;
    if (list.length === 0) return null;
    const now = new Date();
    const start = new Date(now.getFullYear(), 0, 0);
    const dayOfYear = Math.floor((now.getTime() - start.getTime()) / 86400000);
    const seed = now.getFullYear() * 367 + dayOfYear;
    return list[seed % list.length];
  };

  const now = new Date();
  const dailyLabel = `Lámina del día · ${now.getDate()} ${MONTHS_ES[now.getMonth()]}`;
  const dailyPhoto = chooseDaily();
  const preferred = ['Dulce-Hector.jpg', 'Dulce-oleo-corona.jpg', 'Dulce-retrato-estudio.png']
    .map((n) => allPhotos.find((p) => p.archivo === n))
    .filter((p): p is Photo => Boolean(p));
  const seen = new Set<string>();
  const featuredItems = [dailyPhoto, ...preferred]
    .filter((p): p is Photo => {
      if (!p || seen.has(p.archivo)) return false;
      seen.add(p.archivo);
      return true;
    })
    .slice(0, 4);
  let featuredIdx = 0;

  const showFeatured = (idx: number, instant = false) => {
    const foto = featuredItems[idx];
    if (!foto) return;
    featuredIdx = idx;
    const img = document.getElementById('featured-plate-img') as HTMLImageElement | null;
    const cap = document.getElementById('featured-plate-caption');
    const stamp = document.getElementById('daily-stamp');
    const badge = document.getElementById('featured-plate-badge');
    const bleed = document.getElementById('hero-ambient-bleed');
    if (img) {
      if (instant) {
        img.src = foto.thumbUrl;
        img.alt = foto.descripcion;
      } else {
        img.classList.add('is-swapping');
        setTimeout(() => {
          img.src = foto.thumbUrl;
          img.alt = foto.descripcion;
          img.classList.remove('is-swapping');
        }, 180);
      }
    }
    if (cap) cap.textContent = foto.descripcion;
    if (stamp) stamp.textContent = idx === 0 ? dailyLabel : '';
    if (badge) badge.textContent = `N.º ${foto.plate}`;
    if (bleed) bleed.style.backgroundImage = `url('${foto.thumbUrl}')`;
    document.querySelectorAll('.plate-tab').forEach((t, i) => {
      t.classList.toggle('active', i === idx);
      t.classList.toggle('text-[var(--ink)]', i === idx);
      t.classList.toggle('border-[var(--accent)]', i === idx);
    });
  };

  const switcher = document.getElementById('featured-switcher');
  if (switcher) {
    switcher.innerHTML = '';
    featuredItems.forEach((foto, i) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'plate-tab cursor-pointer border-b-[1.5px] border-transparent py-0.5 font-mono text-[0.72rem] tabular-nums text-[var(--ink-muted)] transition-colors hover:text-[var(--ink)]';
      btn.textContent = String(i + 1).padStart(2, '0');
      btn.setAttribute('aria-label', i === 0 ? `Lámina del día: ${foto.descripcion}` : `Ver destacada: ${foto.descripcion}`);
      btn.addEventListener('click', () => showFeatured(i));
      switcher.appendChild(btn);
    });
  }
  showFeatured(0, true);

  document.getElementById('featured-plate-btn')?.addEventListener('click', () => {
    const cur = featuredItems[featuredIdx];
    if (!cur) return;
    let idx = filteredPhotos.findIndex((p) => p.archivo === cur.archivo);
    if (idx === -1) {
      activeCategory = 'todas';
      searchQuery = '';
      syncFilterUI();
      renderGallery();
      idx = filteredPhotos.findIndex((p) => p.archivo === cur.archivo);
    }
    if (idx !== -1) openLightbox(idx);
  });

  // --- Magnético sutil en desktop ---
  if (
    window.matchMedia('(hover: hover) and (pointer: fine)').matches &&
    !window.matchMedia('(prefers-reduced-motion: reduce)').matches
  ) {
    document.querySelectorAll<HTMLElement>('[data-magnetic]').forEach((el) => {
      const maxMove = Number(el.dataset.magnetic || 5);
      const innerImg = el.querySelector<HTMLElement>('.magnetic-img');
      el.addEventListener('pointermove', (e) => {
        const r = el.getBoundingClientRect();
        const nx = ((e.clientX - r.left) / r.width) * 2 - 1;
        const ny = ((e.clientY - r.top) / r.height) * 2 - 1;
        el.classList.add('is-magnetic-active');
        el.style.setProperty('--mag-x', `${(nx * maxMove).toFixed(2)}px`);
        el.style.setProperty('--mag-y', `${(ny * maxMove).toFixed(2)}px`);
        if (innerImg) {
          el.style.setProperty('--img-x', `${(-nx * (maxMove * 0.5)).toFixed(2)}px`);
          el.style.setProperty('--img-y', `${(-ny * (maxMove * 0.5)).toFixed(2)}px`);
        }
      });
      el.addEventListener('pointerleave', () => {
        el.classList.remove('is-magnetic-active');
        el.style.setProperty('--mag-x', '0px');
        el.style.setProperty('--mag-y', '0px');
        if (innerImg) {
          el.style.setProperty('--img-x', '0px');
          el.style.setProperty('--img-y', '0px');
        }
      });
    });
  }

  // --- Contadores y favoritos ---
  const updateCounts = () => {
    const counts: Record<string, number> = {
      todas: allPhotos.length,
      favoritos: favs.size,
      gifs: allPhotos.filter((f) => f.isGif).length,
    };
    for (const f of allPhotos) {
      for (const c of f.categorias) counts[c] = (counts[c] || 0) + 1;
    }
    document.querySelectorAll<HTMLElement>('.filter-tab').forEach((btn) => {
      const span = btn.querySelector('.count');
      const key = btn.dataset.category || '';
      if (span) span.textContent = String(counts[key] || 0);
    });
  };

  const syncFavInGrid = (archivo: string, isFav: boolean) => {
    const fig = grid.querySelector(`[data-archivo="${CSS.escape(archivo)}"]`);
    if (!fig) return;
    const btn = fig.querySelector('.photo-fav-btn');
    if (btn) {
      btn.classList.toggle('is-fav', isFav);
      btn.setAttribute('aria-pressed', String(isFav));
      btn.setAttribute('aria-label', isFav ? 'Quitar de favoritos' : 'Guardar en favoritos');
      btn.innerHTML = isFav ? icons.heart : icons.heartOutline;
    }
    const dot = fig.querySelector<HTMLElement>('.contact-fav-dot');
    if (dot) dot.hidden = !isFav;
  };

  const toggleFav = (archivo: string): boolean => {
    const was = favs.has(archivo);
    if (was) favs.delete(archivo);
    else favs.add(archivo);
    saveFavorites(favs);
    updateCounts();
    syncFavInGrid(archivo, !was);
    showToast(!was ? 'Guardada en favoritos' : 'Quitada de favoritos');
    if (activeCategory === 'favoritos' && was) {
      renderGallery();
    }
    return !was;
  };

  // --- Gallery render (Masonry equilibrado / Mesa de luz) ---
  const getColCount = () => (window.innerWidth >= 980 ? 3 : window.innerWidth >= 380 ? 2 : 1);
  let lastCols = getColCount();

  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          observer.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.04, rootMargin: '80px 0px' }
  );

  const createMasonryFigure = (foto: Photo, index: number) => {
    const isFav = favs.has(foto.archivo);
    const fig = document.createElement('figure');
    fig.className = 'photo-item group m-0 cursor-pointer';
    fig.setAttribute('role', 'button');
    fig.setAttribute('tabindex', '0');
    fig.setAttribute('data-archivo', foto.archivo);
    fig.setAttribute('data-slug', foto.slug);
    fig.setAttribute('aria-label', `Abrir lámina: ${foto.descripcion}`);

    const aspect = foto.ancho && foto.alto ? `style="aspect-ratio: ${foto.ancho} / ${foto.alto};"` : '';
    const frameClass = foto.fondo === 'claro'
      ? 'photo-frame relative w-full overflow-hidden rounded-[2px] bg-[var(--bg-cutout)] border border-[var(--rule)] p-2 sm:p-3.5'
      : 'photo-frame relative w-full overflow-hidden rounded-[2px] bg-[var(--bg-mat)]';
    const imgClass = foto.fondo === 'claro' ? 'photo-img block h-auto w-full object-contain' : 'photo-img block h-auto w-full object-cover';

    fig.innerHTML = `
      <div class="${frameClass}" ${foto.fondo === 'claro' ? 'data-cutout="true"' : ''}>
        <button type="button" class="photo-fav-btn ${isFav ? 'is-fav' : ''} absolute right-2 top-2 sm:right-2.5 sm:top-2.5 z-10 flex size-8 sm:size-[34px] items-center justify-center rounded-full bg-[#141311]/60 text-white backdrop-blur-sm hover:scale-105 active:scale-95 cursor-pointer [&_svg]:size-3.5 sm:[&_svg]:size-4" data-file="${foto.archivo}" aria-label="${isFav ? 'Quitar de favoritos' : 'Guardar en favoritos'}" aria-pressed="${isFav}">
          ${isFav ? icons.heart : icons.heartOutline}
        </button>
        <img class="${imgClass}" style="view-transition-name: plate-${foto.slug};${foto.ancho && foto.alto ? `aspect-ratio:${foto.ancho}/${foto.alto};` : ''}" loading="lazy" decoding="async" src="${foto.thumbUrl}" alt="${foto.descripcion}" ${aspect}>
      </div>
      <figcaption class="mt-2 sm:mt-2.5 flex items-baseline justify-between gap-2 sm:gap-3 border-b border-transparent pb-1.5 sm:pb-2 transition-colors group-hover:border-[var(--rule-strong)]">
        <h3 class="m-0 font-serif text-[0.92rem] sm:text-[1.03rem] font-normal leading-snug tracking-[-0.01em] text-[var(--ink)]">${foto.descripcion}</h3>
        <span class="inline-flex shrink-0 items-baseline gap-1.5 sm:gap-2 font-mono text-[0.64rem] sm:text-[0.7rem] tabular-nums text-[var(--ink-muted)]">
          ${foto.primaryTag ? `<span class="hidden sm:inline">${foto.primaryTag}</span>` : ''}
          <span>${foto.plate}</span>
        </span>
      </figcaption>
    `;

    fig.addEventListener('click', (e) => {
      if ((e.target as HTMLElement).closest('.photo-fav-btn')) {
        e.stopPropagation();
        toggleFav(foto.archivo);
        return;
      }
      openLightbox(index);
    });
    fig.addEventListener('keydown', (e) => {
      if ((e.target as HTMLElement).closest('.photo-fav-btn')) return;
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openLightbox(index);
      }
    });
    return fig;
  };

  const createContactItem = (foto: Photo, index: number) => {
    const isFav = favs.has(foto.archivo);
    const fig = document.createElement('figure');
    fig.className = 'contact-item m-0 flex cursor-pointer flex-col';
    fig.setAttribute('role', 'button');
    fig.setAttribute('tabindex', '0');
    fig.setAttribute('data-archivo', foto.archivo);
    fig.setAttribute('aria-label', `Abrir lámina: ${foto.descripcion}`);

    const bg = foto.fondo === 'claro' ? 'bg-[var(--bg-cutout)]' : 'bg-[var(--bg-elevated)]';
    const fit = foto.fondo === 'claro' ? 'object-contain' : 'object-cover';

    fig.innerHTML = `
      <div class="relative aspect-square overflow-hidden rounded-[2px] border border-[var(--rule)] p-2 transition-all hover:-translate-y-0.5 hover:border-[var(--rule-strong)] hover:shadow-[var(--shadow-print)] ${bg}">
        <img loading="lazy" decoding="async" src="${foto.thumbUrl}" alt="${foto.descripcion}" class="block h-full w-full ${fit}">
      </div>
      <figcaption class="mt-1.5 flex items-baseline justify-between gap-1 font-mono text-[0.66rem] tabular-nums text-[var(--ink-muted)]">
        <span>${foto.plate}</span>
        <span class="truncate text-[var(--ink-secondary)]">${foto.descripcion}</span>
        <span class="contact-fav-dot shrink-0 text-[var(--heart)]" ${isFav ? '' : 'hidden'}>♥</span>
      </figcaption>
    `;
    fig.addEventListener('click', () => openLightbox(index));
    fig.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openLightbox(index);
      }
    });
    return fig;
  };

  const bindSSRGrid = () => {
    const items = grid.querySelectorAll<HTMLElement>('.photo-item');
    items.forEach((fig) => {
      const archivo = fig.dataset.archivo || '';
      const isFav = favs.has(archivo);
      syncFavInGrid(archivo, isFav);
      fig.addEventListener('click', (e) => {
        if ((e.target as HTMLElement).closest('.photo-fav-btn')) {
          e.stopPropagation();
          toggleFav(archivo);
          return;
        }
        const idx = filteredPhotos.findIndex((p) => p.archivo === archivo);
        if (idx !== -1) openLightbox(idx);
      });
      fig.addEventListener('keydown', (e) => {
        if ((e.target as HTMLElement).closest('.photo-fav-btn')) return;
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          const idx = filteredPhotos.findIndex((p) => p.archivo === archivo);
          if (idx !== -1) openLightbox(idx);
        }
      });
    });
  };

  const renderGallery = () => {
    const q = searchQuery.toLowerCase();
    filteredPhotos = allPhotos.filter((foto) => {
      let matchCat = true;
      if (activeCategory === 'favoritos') matchCat = favs.has(foto.archivo);
      else if (activeCategory === 'gifs') matchCat = foto.isGif;
      else if (activeCategory !== 'todas') matchCat = foto.categorias.includes(activeCategory);

      const matchQ =
        !q ||
        foto.descripcion.toLowerCase().includes(q) ||
        foto.categorias.some((c) => c.toLowerCase().includes(q)) ||
        (q === 'gif' && foto.isGif);

      return matchCat && matchQ;
    });

    const countEl = document.getElementById('result-count');
    if (countEl) countEl.textContent = `${filteredPhotos.length} de ${allPhotos.length}`;

    const empty = document.getElementById('album-empty');
    grid.innerHTML = '';

    if (filteredPhotos.length === 0) {
      empty?.classList.add('visible');
      buildFilmstrip();
      return;
    }
    empty?.classList.remove('visible');

    if (viewMode === 'contact') {
      grid.className = 'grid grid-cols-3 gap-x-2.5 gap-y-3.5 sm:grid-cols-[repeat(auto-fill,minmax(150px,1fr))] sm:gap-x-4 sm:gap-y-5';
      filteredPhotos.forEach((f, idx) => {
        const el = createContactItem(f, idx);
        grid.appendChild(el);
        observer.observe(el);
      });
    } else {
      grid.className = 'masonry-grid flex items-start gap-3.5 sm:gap-5 md:gap-8';
      const colCount = getColCount();
      lastCols = colCount;
      const cols: HTMLElement[] = [];
      const heights = new Array(colCount).fill(0);
      for (let i = 0; i < colCount; i++) {
        const col = document.createElement('div');
        col.className = 'masonry-col flex min-w-0 flex-1 flex-col gap-6 sm:gap-8 md:gap-11';
        grid.appendChild(col);
        cols.push(col);
      }
      filteredPhotos.forEach((f, idx) => {
        let target = 0;
        for (let c = 1; c < colCount; c++) {
          if (heights[c] < heights[target]) target = c;
        }
        const fig = createMasonryFigure(f, idx);
        cols[target].appendChild(fig);
        observer.observe(fig);
        const ratio = f.ancho && f.alto ? f.alto / f.ancho : 1;
        heights[target] += Math.min(Math.max(ratio, 0.55), 1.9) + 0.18;
      });
    }

    buildFilmstrip();
  };

  const syncFilterUI = () => {
    document.querySelectorAll<HTMLElement>('.filter-tab').forEach((btn) => {
      const active = btn.dataset.category === activeCategory;
      btn.classList.toggle('active', active);
      btn.classList.toggle('font-medium', active);
      btn.classList.toggle('text-[var(--ink)]', active);
      btn.classList.toggle('font-normal', !active);
      btn.classList.toggle('text-[var(--ink-muted)]', !active);
      btn.setAttribute('aria-selected', String(active));
    });
    const input = document.getElementById('album-search') as HTMLInputElement | null;
    const inputM = document.getElementById('album-search-mobile') as HTMLInputElement | null;
    const clearBtn = document.getElementById('clear-search-btn');
    const clearBtnM = document.getElementById('clear-search-mobile');
    if (input) input.value = searchQuery;
    if (inputM) inputM.value = searchQuery;
    [clearBtn, clearBtnM].forEach((b) => {
      b?.classList.toggle('hidden', searchQuery.length === 0);
      b?.classList.toggle('inline-flex', searchQuery.length > 0);
    });
  };

  const applyViewMode = (mode: 'masonry' | 'contact', notify = true) => {
    viewMode = mode;
    localStorage.setItem(VIEW_KEY, mode);
    document.querySelectorAll<HTMLElement>('.view-btn').forEach((btn) => {
      const active = btn.dataset.view === mode;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
    renderGallery();
    if (notify) showToast(mode === 'contact' ? 'Vista mesa de luz' : 'Vista galería');
  };

  // --- Lightbox + Dorso 3D + Postal + Presentación de cine ---
  const lb = document.getElementById('album-lightbox')!;
  const lbStage = document.getElementById('lightbox-stage')!;
  const lbAmbient = document.getElementById('lb-ambient-backdrop');
  const lbFlipCard = document.getElementById('lb-flip-card')!;
  const lbImg = document.getElementById('lightbox-img') as HTMLImageElement;
  const lbTitle = document.getElementById('lightbox-title')!;
  const lbCounter = document.getElementById('lightbox-counter')!;
  const lbCat = document.getElementById('lightbox-category')!;
  const lbNote = document.getElementById('lightbox-note')!;
  const lbFlipLabel = document.getElementById('lb-flip-label')!;
  const lbPlayIcon = document.getElementById('lb-play-icon')!;
  const lbPlayLabel = document.getElementById('lb-play-label')!;
  const lbDownload = document.getElementById('lightbox-download') as HTMLAnchorElement | null;
  const lbDownloadM = document.getElementById('lightbox-download-m') as HTMLAnchorElement | null;
  const lbOpenPage = document.getElementById('lightbox-open-page') as HTMLAnchorElement | null;
  const lbFilmstrip = document.getElementById('lightbox-filmstrip')!;
  const lbProgress = document.getElementById('slideshow-progress')!;
  const backPlateNum = document.getElementById('back-plate-num')!;
  const backTitle = document.getElementById('back-title')!;
  const backDateInput = document.getElementById('back-date-input') as HTMLInputElement;
  const backNoteInput = document.getElementById('back-note-input') as HTMLTextAreaElement;
  const backSaveStatus = document.getElementById('back-save-status')!;

  let currentIdx = -1;
  let isPlaying = false;
  let isFlipped = false;
  let cinemaStartedAudio = false;
  let slideTimer: ReturnType<typeof setTimeout> | null = null;
  let loadToken = 0;
  let touchX = 0;
  let touchY = 0;

  const isLbOpen = () => !lb.hidden && lb.classList.contains('visible');

  const buildFilmstrip = () => {
    lbFilmstrip.innerHTML = '';
    filteredPhotos.forEach((foto, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'filmstrip-thumb size-11 shrink-0 cursor-pointer overflow-hidden rounded-[2px]';
      btn.setAttribute('aria-label', `Ir a ${foto.descripcion}`);
      btn.innerHTML = `<img loading="lazy" decoding="async" src="${foto.thumbUrl}" alt="" class="block h-full w-full object-cover">`;
      btn.addEventListener('click', () => {
        openLightbox(idx);
        if (isPlaying) restartSlideCycle();
      });
      lbFilmstrip.appendChild(btn);
    });
  };

  const renderNoteCaption = (foto: Photo) => {
    const meta = getNoteMeta(foto);
    lbNote.textContent = [meta.fecha, meta.nota.trim()].filter(Boolean).join(' — ');
  };

  const setFlipped = (val: boolean) => {
    isFlipped = val;
    lbFlipCard.classList.toggle('is-flipped', val);
    document.querySelectorAll<HTMLElement>('[data-lb-action="flip"]').forEach((btn) => {
      btn.classList.toggle('is-active', val);
      btn.setAttribute('aria-pressed', String(val));
    });
    lbFlipLabel.textContent = val ? 'Frente' : 'Dorso';
    if (val && isPlaying) stopSlideshow();
  };

  const updatePlayUI = () => {
    document.querySelectorAll<HTMLElement>('[data-lb-action="play"]').forEach((btn) => {
      btn.classList.toggle('is-active', isPlaying);
    });
    lbPlayIcon.innerHTML = isPlaying ? icons.pause : icons.play;
    document.querySelectorAll('.lb-play-icon-m').forEach((el) => {
      el.innerHTML = isPlaying ? icons.pause : icons.play;
    });
    lbPlayLabel.textContent = isPlaying ? 'Pausar' : 'Presentación';
  };

  const restartSlideCycle = () => {
    if (slideTimer) clearTimeout(slideTimer);
    const foto = filteredPhotos[currentIdx];
    const duration = foto?.isGif ? SLIDESHOW_GIF_MS : SLIDESHOW_PHOTO_MS;

    if (foto && !foto.isGif) {
      lbImg.classList.remove('is-kenburns');
      void lbImg.offsetWidth;
      lbImg.classList.add('is-kenburns');
    }

    lbProgress.classList.add('is-running');
    lbProgress.style.transition = 'none';
    lbProgress.style.width = '0%';
    void lbProgress.offsetWidth;
    lbProgress.style.transition = `width ${duration}ms linear`;
    lbProgress.style.width = '100%';

    slideTimer = setTimeout(() => {
      if (!isPlaying || !isLbOpen()) return;
      openLightbox(currentIdx + 1);
      restartSlideCycle();
    }, duration);
  };

  const startSlideshow = () => {
    if (isFlipped) setFlipped(false);
    isPlaying = true;
    lb.classList.add('is-cinema');
    updatePlayUI();
    if (!isMusicPlaying()) {
      cinemaStartedAudio = true;
      startMusicFadeIn(true);
    }
    restartSlideCycle();
  };

  const stopSlideshow = () => {
    const was = isPlaying;
    isPlaying = false;
    if (slideTimer) clearTimeout(slideTimer);
    lb.classList.remove('is-cinema');
    lbImg.classList.remove('is-kenburns');
    updatePlayUI();
    lbProgress.classList.remove('is-running');
    lbProgress.style.transition = 'none';
    lbProgress.style.width = '0%';
    if (was && cinemaStartedAudio) {
      cinemaStartedAudio = false;
      stopMusicFadeOut();
    }
  };

  const syncLbFav = (archivo: string) => {
    const active = favs.has(archivo);
    document.querySelectorAll<HTMLElement>('[data-lb-action="fav"]').forEach((btn) => {
      btn.classList.toggle('is-fav', active);
      btn.setAttribute('aria-pressed', String(active));
      const iconTarget = btn.querySelector('.lb-fav-icon') || btn;
      iconTarget.innerHTML = active ? icons.heart : icons.heartOutline;
    });
  };

  const openLightbox = (index: number, autoPlay = false) => {
    if (!filteredPhotos.length) return;
    currentIdx = ((index % filteredPhotos.length) + filteredPhotos.length) % filteredPhotos.length;
    const foto = filteredPhotos[currentIdx];
    if (isFlipped) setFlipped(false);

    if (lb.hidden) {
      lb.hidden = false;
      requestAnimationFrame(() => lb.classList.add('visible'));
      document.body.style.overflow = 'hidden';
    }

    lbCounter.textContent = `${String(currentIdx + 1).padStart(2, '0')} / ${String(filteredPhotos.length).padStart(2, '0')}`;
    lbTitle.textContent = foto.descripcion;
    const catText = foto.categorias.map((c) => CATEGORY_LABELS[c] || c).join(' · ');
    lbCat.textContent = foto.isGif ? `${catText} · GIF` : catText;
    if (lbDownload) {
      lbDownload.href = foto.imageUrl;
      lbDownload.download = foto.archivo;
    }
    if (lbDownloadM) {
      lbDownloadM.href = foto.imageUrl;
      lbDownloadM.download = foto.archivo;
    }
    if (lbOpenPage) lbOpenPage.href = foto.pageUrl;

    const meta = getNoteMeta(foto);
    backPlateNum.textContent = `Lámina N.º ${foto.plate}`;
    backTitle.textContent = foto.descripcion;
    backDateInput.value = meta.fecha;
    backNoteInput.value = meta.nota;
    backSaveStatus.textContent = meta.fecha || meta.nota ? 'Guardado ✓' : 'Se guarda automáticamente';
    renderNoteCaption(foto);
    syncLbFav(foto.archivo);

    lbFilmstrip.querySelectorAll('.filmstrip-thumb').forEach((t, i) => {
      const act = i === currentIdx;
      t.classList.toggle('is-active', act);
      if (act) t.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    });

    const token = ++loadToken;
    lbImg.classList.add('is-loading');
    lbImg.classList.remove('is-kenburns');
    lbImg.classList.toggle('is-cutout', foto.fondo === 'claro');
    lbImg.alt = foto.descripcion;
    if (lbAmbient) lbAmbient.style.backgroundImage = `url('${foto.thumbUrl}')`;

    const loader = new Image();
    loader.onload = () => {
      if (token !== loadToken) return;
      lbImg.src = foto.imageUrl;
      requestAnimationFrame(() => {
        lbImg.classList.remove('is-loading');
        if (isPlaying && !foto.isGif) {
          void lbImg.offsetWidth;
          lbImg.classList.add('is-kenburns');
        }
      });
    };
    loader.onerror = () => {
      if (token !== loadToken) return;
      lbImg.src = foto.imageUrl;
      lbImg.classList.remove('is-loading');
    };
    loader.src = foto.imageUrl;

    // Precarga vecinas
    [currentIdx - 1, currentIdx + 1].forEach((i) => {
      const f = filteredPhotos[(i + filteredPhotos.length) % filteredPhotos.length];
      if (f) {
        const pre = new Image();
        pre.src = f.imageUrl;
      }
    });

    if (autoPlay && !isPlaying) startSlideshow();
  };

  const closeLightbox = () => {
    stopSlideshow();
    if (isFlipped) setFlipped(false);
    lb.classList.remove('visible');
    document.body.style.overflow = '';
    setTimeout(() => {
      if (!lb.classList.contains('visible')) lb.hidden = true;
    }, 280);
  };

  // Listeners Lightbox (sincronizados en barra superior PC y dock táctil móvil)
  document.getElementById('lightbox-close')?.addEventListener('click', closeLightbox);
  document.getElementById('lightbox-prev')?.addEventListener('click', () => {
    openLightbox(currentIdx - 1);
    if (isPlaying) restartSlideCycle();
  });
  document.getElementById('lightbox-next')?.addEventListener('click', () => {
    openLightbox(currentIdx + 1);
    if (isPlaying) restartSlideCycle();
  });
  document.getElementById('back-return-btn')?.addEventListener('click', () => setFlipped(false));

  document.querySelectorAll<HTMLElement>('[data-lb-action="play"]').forEach((btn) => {
    btn.addEventListener('click', () => (isPlaying ? stopSlideshow() : startSlideshow()));
  });
  document.querySelectorAll<HTMLElement>('[data-lb-action="flip"]').forEach((btn) => {
    btn.addEventListener('click', () => setFlipped(!isFlipped));
  });
  document.querySelectorAll<HTMLElement>('[data-lb-action="fav"]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const f = filteredPhotos[currentIdx];
      if (!f) return;
      toggleFav(f.archivo);
      syncLbFav(f.archivo);
    });
  });
  document.querySelectorAll<HTMLElement>('[data-lb-action="copy"]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const f = filteredPhotos[currentIdx];
      if (!f) return;
      const ok = await copyToClipboard(f.shareUrl);
      showToast(ok ? 'Enlace copiado para compartir' : 'No se pudo copiar');
    });
  });
  document.querySelectorAll<HTMLElement>('[data-lb-action="postcard"]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const f = filteredPhotos[currentIdx];
      if (!f) return;
      const meta = getNoteMeta(f);
      showToast('Generando postal…');
      try {
        const res = await generateAndSharePostcard({
          imageUrl: f.imageUrl,
          descripcion: f.descripcion,
          plate: f.plate,
          fondo: f.fondo,
          fecha: meta.fecha,
          nota: meta.nota,
        });
        if (res === 'downloaded') showToast('Postal descargada');
        else if (res === 'shared') showToast('Postal compartida');
      } catch {
        showToast('No se pudo generar la postal');
      }
    });
  });

  const handleNoteInput = () => {
    const f = filteredPhotos[currentIdx];
    if (!f) return;
    notes[f.archivo] = { fecha: backDateInput.value.trim(), nota: backNoteInput.value };
    saveNotes(notes);
    renderNoteCaption(f);
    backSaveStatus.textContent = 'Guardado ✓';
  };
  backDateInput.addEventListener('input', handleNoteInput);
  backNoteInput.addEventListener('input', handleNoteInput);

  lbStage.addEventListener('click', (e) => {
    if (e.target === lbStage || (e.target as HTMLElement).id === 'lb-flip-scene') closeLightbox();
  });
  lbStage.addEventListener(
    'touchstart',
    (e) => {
      if (isFlipped) return;
      touchX = e.touches[0].clientX;
      touchY = e.touches[0].clientY;
    },
    { passive: true }
  );
  lbStage.addEventListener(
    'touchend',
    (e) => {
      if (!isLbOpen() || isFlipped) return;
      const dx = e.changedTouches[0].clientX - touchX;
      const dy = e.changedTouches[0].clientY - touchY;
      if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.4) {
        openLightbox(currentIdx + (dx < 0 ? 1 : -1));
        if (isPlaying) restartSlideCycle();
      }
    },
    { passive: true }
  );

  const onKeyDown = (e: KeyboardEvent) => {
    if (!isLbOpen()) return;
    const t = e.target as HTMLElement | null;
    const typing = t && (t.tagName === 'TEXTAREA' || t.tagName === 'INPUT');
    if (e.key === 'Escape') {
      if (isFlipped) setFlipped(false);
      else closeLightbox();
      return;
    }
    if (typing) return;
    if (e.key === 'ArrowLeft') {
      openLightbox(currentIdx - 1);
      if (isPlaying) restartSlideCycle();
    } else if (e.key === 'ArrowRight') {
      openLightbox(currentIdx + 1);
      if (isPlaying) restartSlideCycle();
    } else if (e.key === ' ' || e.code === 'Space') {
      e.preventDefault();
      isPlaying ? stopSlideshow() : startSlideshow();
    } else if (e.key === 'f' || e.key === 'F') {
      const f = filteredPhotos[currentIdx];
      if (f) {
        toggleFav(f.archivo);
        syncLbFav(f.archivo);
      }
    } else if (e.key === 'd' || e.key === 'D') {
      setFlipped(!isFlipped);
    }
  };
  window.addEventListener('keydown', onKeyDown);
  cleanupKeyListener = () => window.removeEventListener('keydown', onKeyDown);

  let resizeTimer: ReturnType<typeof setTimeout> | null = null;
  const onResize = () => {
    if (viewMode !== 'masonry') return;
    if (resizeTimer) clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      const next = getColCount();
      if (next !== lastCols) {
        lastCols = next;
        renderGallery();
      }
    }, 150);
  };
  window.addEventListener('resize', onResize);
  cleanupResizeListener = () => window.removeEventListener('resize', onResize);

  // Listeners barra filtros, búsqueda, vistas y presentación
  document.querySelectorAll<HTMLElement>('.filter-tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeCategory = btn.dataset.category || 'todas';
      syncFilterUI();
      renderGallery();
    });
  });
  document.querySelectorAll<HTMLElement>('.view-btn').forEach((btn) => {
    btn.addEventListener('click', () => applyViewMode(btn.dataset.view === 'contact' ? 'contact' : 'masonry', true));
  });
  document.getElementById('reset-filters-btn')?.addEventListener('click', () => {
    activeCategory = 'todas';
    searchQuery = '';
    syncFilterUI();
    renderGallery();
  });
  document.getElementById('album-btn-random')?.addEventListener('click', () => {
    if (!filteredPhotos.length) return;
    openLightbox(Math.floor(Math.random() * filteredPhotos.length));
  });
  const startSlide = () => {
    if (!filteredPhotos.length) return;
    openLightbox(0, true);
  };
  document.getElementById('slideshow-start-btn')?.addEventListener('click', startSlide);
  document.getElementById('hero-slideshow-btn')?.addEventListener('click', startSlide);

  const searchInput = document.getElementById('album-search') as HTMLInputElement | null;
  const searchInputM = document.getElementById('album-search-mobile') as HTMLInputElement | null;
  const clearBtn = document.getElementById('clear-search-btn');
  const clearBtnM = document.getElementById('clear-search-mobile');
  const mobileSearchToggle = document.getElementById('mobile-search-toggle');
  const mobileSearchDrawer = document.getElementById('mobile-search-drawer');

  const applySearchValue = (val: string) => {
    searchQuery = val.trim();
    if (searchInput && searchInput.value !== val) searchInput.value = val;
    if (searchInputM && searchInputM.value !== val) searchInputM.value = val;
    [clearBtn, clearBtnM].forEach((b) => {
      b?.classList.toggle('hidden', !searchQuery);
      b?.classList.toggle('inline-flex', Boolean(searchQuery));
    });
    renderGallery();
  };

  searchInput?.addEventListener('input', (e) => applySearchValue((e.target as HTMLInputElement).value));
  searchInputM?.addEventListener('input', (e) => applySearchValue((e.target as HTMLInputElement).value));
  clearBtn?.addEventListener('click', () => {
    applySearchValue('');
    searchInput?.focus();
  });
  clearBtnM?.addEventListener('click', () => {
    applySearchValue('');
    searchInputM?.focus();
  });
  mobileSearchToggle?.addEventListener('click', () => {
    if (!mobileSearchDrawer) return;
    const willOpen = mobileSearchDrawer.hidden;
    mobileSearchDrawer.hidden = !willOpen;
    mobileSearchToggle.classList.toggle('is-active', willOpen);
    mobileSearchToggle.setAttribute('aria-expanded', String(willOpen));
    if (willOpen) searchInputM?.focus();
  });

  // Tira viva y Selección del curador abren directo en el Lightbox
  document.querySelectorAll<HTMLElement>('[data-open-archivo]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const archivo = btn.dataset.openArchivo || '';
      if (!archivo) return;
      let idx = filteredPhotos.findIndex((p) => p.archivo === archivo);
      if (idx === -1) {
        activeCategory = 'todas';
        searchQuery = '';
        syncFilterUI();
        renderGallery();
        idx = filteredPhotos.findIndex((p) => p.archivo === archivo);
      }
      if (idx !== -1) openLightbox(idx);
    });
  });

  // Inicialización inicial
  updateCounts();
  if (viewMode === 'contact' || getColCount() !== 3) {
    applyViewMode(viewMode, false);
  } else {
    bindSSRGrid();
    buildFilmstrip();
  }
}
