'use client';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { RotateCcw, ZoomIn, ZoomOut } from 'lucide-react';
import { clampZoom, readZoom, saveZoom, stepZoom, ZOOM_MAX, ZOOM_MIN, zoomDisplayWidth, type LearningZoom, type LearningZoomKind } from '@/lib/learning-zoom';

const PADDING = 32;

/** Ikon bergaya lucide: panah mendatar di antara dua tepi, dan halaman utuh di dalam bingkai. */
function FitIcon({ fit }: { fit: 'width' | 'page' }) {
    return <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {fit === 'width'
            ? <path d="M2 4v16M22 4v16M6 12h12M9 9l-3 3 3 3M15 9l3 3-3 3" />
            : <><path d="M2 7V4a2 2 0 0 1 2-2h3M17 2h3a2 2 0 0 1 2 2v3M22 17v3a2 2 0 0 1-2 2h-3M7 22H4a2 2 0 0 1-2-2v-3" /><rect x="8" y="6.5" width="8" height="11" rx="1" /></>}
    </svg>;
}

/** Tombol ukuran. Tanpa `onFit`, tombol persentase mengembalikan ukuran ke 100%. */
export function ZoomControls({ percent, zoom, min = ZOOM_MIN, max = ZOOM_MAX, onStep, onFit, onReset }: {
    percent: number; zoom: LearningZoom; min?: number; max?: number;
    onStep: (direction: 1 | -1) => void; onFit?: (zoom: 'width' | 'page') => void; onReset?: () => void;
}) {
    return <div className="learn-zoom" role="group" aria-label="Ukuran tampilan">
        <button type="button" aria-label="Perkecil" title="Perkecil" disabled={percent <= min} onClick={() => onStep(-1)}><ZoomOut size={16} /></button>
        <span className="learn-zoom-value" aria-live="polite" aria-label={`Ukuran ${percent} persen`}>{percent}%</span>
        <button type="button" aria-label="Perbesar" title="Perbesar" disabled={percent >= max} onClick={() => onStep(1)}><ZoomIn size={16} /></button>
        {onFit && <>
            <button type="button" aria-label="Pas lebar" aria-pressed={zoom === 'width'} title="Pas lebar" onClick={() => onFit('width')}><FitIcon fit="width" /></button>
            <button type="button" aria-label="Pas halaman" aria-pressed={zoom === 'page'} title="Pas halaman" onClick={() => onFit('page')}><FitIcon fit="page" /></button>
        </>}
        {onReset && <button type="button" aria-label="Ukuran semula" title="Ukuran semula" disabled={percent === 100} onClick={onReset}><RotateCcw size={16} /></button>}
    </div>;
}

/** Tombol + - 0 tanpa Ctrl/Cmd, supaya zoom peramban tetap bekerja seperti biasa. */
export function zoomKey(event: KeyboardEvent, step: (direction: 1 | -1) => void, reset: () => void) {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === '+' || event.key === '=') step(1);
    else if (event.key === '-') step(-1);
    else if (event.key === '0') reset();
    else return;
    event.preventDefault();
}

/**
 * Area gulir untuk halaman PDF dan gambar: menghitung lebar tampilan, menyimpan pilihan,
 * menjaga posisi baca saat ukuran berubah, dan menerima cubitan dua jari.
 * `page` = ukuran halaman yang sedang dibaca; `layout` = nilai lain yang mengubah susunan isi.
 */
export function useZoomArea<Content extends HTMLElement>(kind: LearningZoomKind, fallback: 'width' | 'page', page: { width: number; height: number } | null, natural = false, layout?: unknown) {
    const viewport = useRef<HTMLDivElement>(null);
    const content = useRef<Content>(null);
    const [area, setArea] = useState({ width: 0, height: 0, ratio: 1 });
    const [zoom, setZoom] = useState<LearningZoom>(() => readZoom(kind, fallback));
    /** Titik materi yang harus tetap di tempatnya: pecahan pada materi dan posisinya pada layar. */
    const anchor = useRef<{ target: Element; fx: number; fy: number; x: number; y: number } | null>(null);

    const hold = useCallback((clientX?: number, clientY?: number) => {
        const box = viewport.current?.getBoundingClientRect(), element = content.current;
        if (!box || !element) return;
        // Pada PDF, patokannya satu halaman: halaman di bawah jari, atau halaman yang sedang dibaca.
        const target = (clientY === undefined ? element.querySelector('[data-current]')
            : Array.from(element.querySelectorAll('[data-page]')).find(item => item.getBoundingClientRect().bottom > clientY)) ?? element;
        const shown = target.getBoundingClientRect();
        if (!shown.width || !shown.height) return;
        const x = clientX ?? box.left + box.width / 2, y = clientY ?? Math.max(box.top, shown.top);
        anchor.current = { target, fx: (x - shown.left) / shown.width, fy: (y - shown.top) / shown.height, x, y };
    }, []);

    useEffect(() => {
        const element = viewport.current;
        if (!element) return;
        let last = { width: 0, height: 0, ratio: 0 };
        const measure = () => {
            const next = { width: Math.max(1, element.clientWidth - PADDING), height: Math.max(1, element.clientHeight - PADDING), ratio: window.devicePixelRatio || 1 };
            if (last.width === next.width && last.height === next.height && last.ratio === next.ratio) return;
            last = next;
            if (!anchor.current) hold();
            setArea(next);
        };
        const observer = new ResizeObserver(measure);
        observer.observe(element);
        window.addEventListener('resize', measure);
        let resolution: MediaQueryList;
        const watchResolution = () => {
            resolution?.removeEventListener('change', watchResolution);
            measure();
            resolution = window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
            resolution.addEventListener('change', watchResolution);
        };
        watchResolution();
        return () => { observer.disconnect(); window.removeEventListener('resize', measure); resolution?.removeEventListener('change', watchResolution); };
    }, [hold]);

    const width = page && area.width ? zoomDisplayWidth(zoom, page, area, natural) : 0;
    const percent = zoom === 'width' ? 100 : typeof zoom === 'number' ? zoom : area.width && width ? Math.max(1, Math.round(width / area.width * 100)) : 100;

    const settle = useCallback(() => {
        const point = anchor.current, shown = point?.target.getBoundingClientRect(), element = viewport.current;
        if (!point || !shown || !element) return;
        element.scrollLeft += shown.left + point.fx * shown.width - point.x;
        element.scrollTop += shown.top + point.fy * shown.height - point.y;
    }, []);
    useLayoutEffect(() => { settle(); anchor.current = null; }, [width, zoom, area, layout, settle]);
    const shownWidth = useRef(width);
    useLayoutEffect(() => { shownWidth.current = width; }, [width]);

    const change = useCallback((next: LearningZoom) => {
        saveZoom(kind, next);
        if (next === zoom) return;
        hold(); setZoom(next);
    }, [hold, kind, zoom]);
    const step = useCallback((direction: 1 | -1) => change(stepZoom(percent, direction)), [change, percent]);

    // Selama cubitan hanya ukuran CSS yang berubah; gambar tajam dibuat sekali setelah jari dilepas.
    const shown = width > 0;
    useEffect(() => {
        const element = viewport.current;
        if (!element || !shown) return;
        let start: { distance: number; percent: number; next: number; width: number; style: string } | null = null;
        const distance = (touches: TouchList) => Math.hypot(touches[0].clientX - touches[1].clientX, touches[0].clientY - touches[1].clientY);
        const begin = (event: TouchEvent) => {
            if (event.touches.length !== 2 || !content.current) return;
            const current = shownWidth.current / area.width * 100;
            start = { distance: Math.max(1, distance(event.touches)), percent: current, next: current, width: content.current.getBoundingClientRect().width, style: content.current.style.width };
            hold((event.touches[0].clientX + event.touches[1].clientX) / 2, (event.touches[0].clientY + event.touches[1].clientY) / 2);
        };
        const move = (event: TouchEvent) => {
            if (!start || event.touches.length !== 2 || !content.current) return;
            if (event.cancelable) event.preventDefault();
            start.next = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, start.percent * distance(event.touches) / start.distance));
            if (anchor.current) {
                anchor.current.x = (event.touches[0].clientX + event.touches[1].clientX) / 2;
                anchor.current.y = (event.touches[0].clientY + event.touches[1].clientY) / 2;
            }
            content.current.style.width = `${start.width * start.next / start.percent}px`;
            settle();
        };
        const end = () => {
            if (!start) return;
            const next = clampZoom(start.next), changed = Math.abs(start.next - start.percent) >= 1;
            if (content.current) content.current.style.width = changed ? `${Math.round(area.width * next / 100)}px` : start.style;
            start = null;
            settle();
            if (changed) { setZoom(next); saveZoom(kind, next); } else anchor.current = null;
        };
        element.addEventListener('touchstart', begin, { passive: true });
        element.addEventListener('touchmove', move, { passive: false });
        element.addEventListener('touchend', end);
        element.addEventListener('touchcancel', end);
        return () => {
            element.removeEventListener('touchstart', begin); element.removeEventListener('touchmove', move);
            element.removeEventListener('touchend', end); element.removeEventListener('touchcancel', end);
        };
    }, [area.width, shown, hold, settle, kind]);

    return { viewport, content, area, zoom, width, percent, change, step, hold };
}

/** Iframe materi diperbesar dari luar: tidak dimuat ulang, isinya tidak disentuh, dan teks tetap tajam. */
export function ZoomFrame({ kind, children }: { kind: 'text' | 'html'; children: ReactNode }) {
    const [percent, setPercent] = useState(() => readZoom(kind, 100, 50, 200) as number);
    const change = (next: number) => { setPercent(next); saveZoom(kind, next); };
    const step = (direction: 1 | -1) => change(stepZoom(percent, direction, 50, 200));
    const scale = percent / 100;
    return <div className="learn-zoom-layout" onKeyDown={event => zoomKey(event, step, () => change(100))}>
        <div className="learn-zoom-bar"><ZoomControls percent={percent} zoom={percent} min={50} max={200} onStep={step} onReset={() => change(100)} /></div>
        <div className="learn-zoom-frame">
            <div style={percent === 100 ? { width: '100%', height: '100%' } : { width: `${100 / scale}%`, height: `${100 / scale}%`, transform: `scale(${scale})`, transformOrigin: '0 0' }}>{children}</div>
        </div>
    </div>;
}
