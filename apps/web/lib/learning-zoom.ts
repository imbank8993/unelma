/** Ukuran tampilan materi: pas lebar, pas halaman, atau persen terhadap lebar area baca (100 = pas lebar). */
export type LearningZoom = 'width' | 'page' | number;
export type LearningZoomKind = 'pdf' | 'image' | 'text' | 'html';

export const ZOOM_MIN = 25;
export const ZOOM_MAX = 300;
const STEPS = [25, 33, 50, 67, 80, 90, 100, 110, 125, 150, 175, 200, 250, 300];

export function clampZoom(percent: number, min = ZOOM_MIN, max = ZOOM_MAX): number {
    return Math.min(max, Math.max(min, Math.round(percent)));
}

/** Tingkat berikutnya dari ukuran yang sedang tampil, juga bila ukuran itu bukan salah satu tingkat. */
export function stepZoom(percent: number, direction: 1 | -1, min = ZOOM_MIN, max = ZOOM_MAX): number {
    const steps = STEPS.filter(step => step >= min && step <= max);
    const next = direction > 0 ? steps.find(step => step > percent) : [...steps].reverse().find(step => step < percent);
    return next ?? (direction > 0 ? max : min);
}

/** Lebar tampilan dalam piksel CSS. `natural` membatasi "pas halaman" agar gambar kecil tidak diregangkan. */
export function zoomDisplayWidth(zoom: LearningZoom, page: { width: number; height: number }, area: { width: number; height: number }, natural = false): number {
    if (zoom === 'width') return area.width;
    if (zoom === 'page') return Math.max(1, Math.floor(Math.min(area.width, area.height * page.width / page.height, natural ? page.width : Infinity)));
    return Math.max(1, Math.round(area.width * zoom / 100));
}

const storageKey = (kind: LearningZoomKind) => `learning-zoom:${kind}`;

export function readZoom(kind: LearningZoomKind, fallback: LearningZoom, min = ZOOM_MIN, max = ZOOM_MAX): LearningZoom {
    try {
        const saved = localStorage.getItem(storageKey(kind));
        if (saved === 'width' || saved === 'page') return typeof fallback === 'number' ? fallback : saved;
        const percent = saved ? Number(saved) : NaN;
        return Number.isFinite(percent) && percent > 0 ? clampZoom(percent, min, max) : fallback;
    } catch { return fallback; }
}

export function saveZoom(kind: LearningZoomKind, zoom: LearningZoom): void {
    try { localStorage.setItem(storageKey(kind), String(zoom)); } catch { /* Ukuran tetap berlaku selama halaman terbuka. */ }
}
