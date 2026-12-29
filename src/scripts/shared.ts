import { icons } from '../lib/icons';

export const THEME_KEY = 'dulce_theme_v2';
export const FAV_KEY = 'dulce_favoritos';
export const NOTES_KEY = 'dulce_notas_v1';

let toastTimer: ReturnType<typeof setTimeout> | null = null;
let fadeRaf: number | null = null;
let globalPlaying = false;

export function showToast(msg: string) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('visible');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('visible'), 2100);
}

export function loadFavorites(): Set<string> {
  try {
    const raw = localStorage.getItem(FAV_KEY);
    return new Set(raw ? (JSON.parse(raw) as string[]) : []);
  } catch {
    return new Set();
  }
}

export function saveFavorites(set: Set<string>) {
  try {
    localStorage.setItem(FAV_KEY, JSON.stringify([...set]));
  } catch {
    // ignore
  }
}

export interface NoteEntry {
  fecha?: string;
  nota?: string;
}

export function loadNotes(): Record<string, NoteEntry> {
  try {
    const raw = localStorage.getItem(NOTES_KEY);
    return raw ? (JSON.parse(raw) as Record<string, NoteEntry>) : {};
  } catch {
    return {};
  }
}

export function saveNotes(map: Record<string, NoteEntry>) {
  try {
    localStorage.setItem(NOTES_KEY, JSON.stringify(map));
  } catch {
    // ignore
  }
}

function getAudio(): HTMLAudioElement | null {
  return document.getElementById('album-audio') as HTMLAudioElement | null;
}

export function isMusicPlaying(): boolean {
  const audio = getAudio();
  return Boolean(audio && !audio.paused && globalPlaying);
}

function fadeVolume(audio: HTMLAudioElement, target: number, ms: number, onDone?: () => void) {
  if (fadeRaf !== null) cancelAnimationFrame(fadeRaf);
  const start = audio.volume;
  const t0 = performance.now();
  const step = (now: number) => {
    const t = Math.min(1, (now - t0) / ms);
    const eased = t * (2 - t);
    audio.volume = Math.max(0, Math.min(1, start + (target - start) * eased));
    if (t < 1) {
      fadeRaf = requestAnimationFrame(step);
    } else if (onDone) {
      onDone();
    }
  };
  fadeRaf = requestAnimationFrame(step);
}

export function updateMusicUI() {
  const audio = getAudio();
  const active = Boolean(audio && !audio.paused);
  globalPlaying = active;
  const btn = document.getElementById('music-toggle-btn');
  const iconWrap = document.getElementById('music-icon-wrap');
  const label = document.getElementById('music-label');
  btn?.classList.toggle('is-active', active);
  if (iconWrap) iconWrap.innerHTML = active ? icons.volume : icons.music;
  if (label) label.textContent = active ? 'Sonando' : 'Música';
}

export function startMusicFadeIn(silent = false) {
  const audio = getAudio();
  if (!audio) return;
  if (!audio.paused) {
    updateMusicUI();
    return;
  }
  audio.volume = 0;
  audio
    .play()
    .then(() => {
      globalPlaying = true;
      updateMusicUI();
      fadeVolume(audio, 0.7, 1300);
    })
    .catch(() => {
      if (!silent) showToast('No se pudo reproducir el audio');
    });
}

export function stopMusicFadeOut() {
  const audio = getAudio();
  if (!audio) return;
  globalPlaying = false;
  const btn = document.getElementById('music-toggle-btn');
  const iconWrap = document.getElementById('music-icon-wrap');
  const label = document.getElementById('music-label');
  btn?.classList.remove('is-active');
  if (iconWrap) iconWrap.innerHTML = icons.music;
  if (label) label.textContent = 'Música';
  fadeVolume(audio, 0, 750, () => {
    if (!globalPlaying) audio.pause();
  });
}

export function initGlobalChrome() {
  // Tema claro/oscuro
  const themeBtn = document.getElementById('theme-toggle-btn');
  if (themeBtn && !themeBtn.dataset.bound) {
    themeBtn.dataset.bound = '1';
    const syncTooltip = () => {
      const cur = document.documentElement.getAttribute('data-theme') || 'light';
      themeBtn.setAttribute('data-tooltip', cur === 'light' ? 'Modo galería oscura' : 'Modo papel editorial');
    };
    syncTooltip();
    themeBtn.addEventListener('click', () => {
      const cur = document.documentElement.getAttribute('data-theme') || 'light';
      const next = cur === 'light' ? 'dark' : 'light';
      document.documentElement.setAttribute('data-theme', next);
      localStorage.setItem(THEME_KEY, next);
      syncTooltip();
      showToast(next === 'dark' ? 'Modo galería oscura' : 'Modo papel editorial');
    });
  }

  // Música persistente
  const musicBtn = document.getElementById('music-toggle-btn');
  if (musicBtn && !musicBtn.dataset.bound) {
    musicBtn.dataset.bound = '1';
    updateMusicUI();
    musicBtn.addEventListener('click', () => {
      if (!isMusicPlaying()) startMusicFadeIn(false);
      else stopMusicFadeOut();
    });
  } else {
    updateMusicUI();
  }

  // Volver arriba suave (funciona siempre con sticky header)
  document.querySelectorAll<HTMLAnchorElement>('a[data-scroll-top]').forEach((link) => {
    if (link.dataset.bound) return;
    link.dataset.bound = '1';
    link.addEventListener('click', (e) => {
      e.preventDefault();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  });

  // Barra de progreso de scroll en el header
  const bar = document.getElementById('scroll-progress');
  const updateProgress = () => {
    if (!bar) return;
    const max = document.documentElement.scrollHeight - window.innerHeight;
    const progress = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
    bar.style.setProperty('--scroll-progress', String(progress));
  };
  updateProgress();
  const win = window as unknown as { __dulceScrollBound?: boolean };
  if (!win.__dulceScrollBound) {
    win.__dulceScrollBound = true;
    window.addEventListener('scroll', updateProgress, { passive: true });
    window.addEventListener('resize', updateProgress, { passive: true });
  }
}

export async function copyToClipboard(url: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(url);
    return true;
  } catch {
    try {
      const ta = document.createElement('textarea');
      ta.value = url;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }
}
