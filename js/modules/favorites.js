/**
 * Gestión de favoritos con persistencia local (sin efectos estridentes)
 */
const STORAGE_KEY = 'dulce_favoritos';

export class FavoritesManager {
    constructor() {
        try {
            const raw = localStorage.getItem(STORAGE_KEY);
            this.favoritos = new Set(raw ? JSON.parse(raw) : []);
        } catch {
            this.favoritos = new Set();
        }
    }

    has(archivo) {
        return this.favoritos.has(archivo);
    }

    toggle(archivo) {
        const yaEsFav = this.favoritos.has(archivo);
        if (yaEsFav) {
            this.favoritos.delete(archivo);
        } else {
            this.favoritos.add(archivo);
        }
        this.guardar();
        return !yaEsFav;
    }

    count() {
        return this.favoritos.size;
    }

    guardar() {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify([...this.favoritos]));
        } catch {
            // Ignorar si localStorage no está disponible
        }
    }
}
