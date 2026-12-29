import rawData from '../data/fotos.json';

export interface RawPhoto {
  archivo: string;
  descripcion: string;
  categorias: string[];
  ancho?: number;
  alto?: number;
  miniatura?: string;
  fondo?: 'claro';
  esGif?: boolean;
  fecha?: string;
  nota?: string;
}

export interface Photo extends RawPhoto {
  num: number;
  plate: string;
  slug: string;
  isGif: boolean;
  imageUrl: string;
  thumbUrl: string;
  pageUrl: string;
  shareUrl: string;
  primaryTag: string;
}

export const SITE_ORIGIN = 'https://hectordanielayarachifuentes.github.io';

export const CATEGORY_LABELS: Record<string, string> = {
  dulce: 'Dulce',
  juntos: 'Juntos',
  artisticas: 'Creativa',
  hector: 'Hector',
  luna: 'Luna',
};

export function withBase(path: string): string {
  const base = import.meta.env.BASE_URL.replace(/\/$/, '');
  const clean = path.startsWith('/') ? path : `/${path}`;
  return `${base}${clean}`;
}

export function slugifyFilename(filename: string): string {
  return filename
    .replace(/\.[^.]+$/, '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function encodeAssetPath(relativePath: string): string {
  return relativePath
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}

const usedSlugs = new Set<string>();

export const ALL_PHOTOS: Photo[] = (rawData.fotos as RawPhoto[]).map((item, idx) => {
  const num = idx + 1;
  const plate = String(num).padStart(2, '0');

  let slug = slugifyFilename(item.archivo);
  if (usedSlugs.has(slug)) {
    slug = `${slug}-${plate}`;
  }
  usedSlugs.add(slug);

  const isGif = Boolean(item.esGif || item.archivo.toLowerCase().endsWith('.gif'));
  const relImage = `assets/images/${item.archivo}`;
  const relThumb = item.miniatura || relImage;

  const imageUrl = withBase(encodeAssetPath(relImage));
  const thumbUrl = withBase(encodeAssetPath(relThumb));
  const pageUrl = withBase(`foto/${slug}/`);
  const shareUrl = `${SITE_ORIGIN}${pageUrl}`;

  let primaryTag = '';
  if (isGif) {
    primaryTag = 'GIF';
  } else {
    const nonDulce = item.categorias.find((c) => c !== 'dulce');
    if (nonDulce) primaryTag = CATEGORY_LABELS[nonDulce] || nonDulce;
  }

  return {
    ...item,
    num,
    plate,
    slug,
    isGif,
    imageUrl,
    thumbUrl,
    pageUrl,
    shareUrl,
    primaryTag,
  };
});

export function getPhotoCounts() {
  const counts: Record<string, number> = {
    todas: ALL_PHOTOS.length,
    gifs: ALL_PHOTOS.filter((p) => p.isGif).length,
    favoritos: 0,
  };
  for (const p of ALL_PHOTOS) {
    for (const c of p.categorias) {
      counts[c] = (counts[c] || 0) + 1;
    }
  }
  return counts;
}

export function getFeaturedPhotos(): Photo[] {
  const preferred = ['Dulce-Hector.jpg', 'Dulce-oleo-corona.jpg', 'Dulce-retrato-estudio.png', 'Dulce-corazones.jpg'];
  const list = preferred
    .map((name) => ALL_PHOTOS.find((p) => p.archivo === name))
    .filter((p): p is Photo => Boolean(p));
  return list.length > 0 ? list : ALL_PHOTOS.slice(0, 4);
}
