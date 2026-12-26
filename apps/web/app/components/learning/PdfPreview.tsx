'use client';
import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { pageFromInput, pageInView, pagesNearView } from '@/lib/pdf-pages';
import { pdfRenderSize } from '@/lib/pdf-render-size';
import { zoomDisplayWidth } from '@/lib/learning-zoom';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { useZoomArea, ZoomControls, zoomKey } from './LearningZoom';

/** Jarak halaman tujuan dari tepi atas area; sama dengan padding isi. */
const PAGE_OFFSET = 16;
interface PageSize { width: number; height: number }

/**
 * Render pages as pixels; never run embedded PDF actions/scripts in an app-origin document.
 * `zoomable` (halaman baca): semua halaman tersusun ke bawah. Tanpa itu, satu halaman seperti semula.
 */
export function PdfPreview({ url, zoomable = false }: { url: string; zoomable?: boolean }) {
    const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
    /** Ukuran asli tiap halaman; sebelum semuanya terbaca, dianggap sama dengan halaman pertama. */
    const [sizes, setSizes] = useState<PageSize[]>([]);
    const [page, setPage] = useState(1);
    const [near, setNear] = useState({ first: 1, last: 1 });
    const [drawn, setDrawn] = useState<ReadonlySet<number>>(() => new Set());
    const [error, setError] = useState('');
    const { viewport: container, content: column, area, zoom: savedZoom, percent, change, step, hold } = useZoomArea<HTMLDivElement>('pdf', 'width', sizes[page - 1] ?? null, false, sizes);
    const zoom = zoomable ? savedZoom : 'width';
    /** Halaman tujuan tetap menjadi halaman sekarang sampai pembaca menggulir, juga bila halamannya kecil. */
    const pinned = useRef<{ page: number; top: number } | null>(null);
    useEffect(() => {
        setPdf(null); setSizes([]); setPage(1); setNear({ first: 1, last: 1 }); setDrawn(new Set()); setError(''); pinned.current = null;
        let cancelled = false; let task: { destroy(): Promise<void> } | undefined;
        void (async () => {
            try {
                const pdfjs = await import('pdfjs-dist');
                if (cancelled) return;
                pdfjs.GlobalWorkerOptions.workerSrc = `/pdfjs/lms.worker.min.mjs?v=${pdfjs.version}`;
                const loading = pdfjs.getDocument({ url, isEvalSupported: false }); task = loading;
                const document = await loading.promise;
                const read = async (number: number): Promise<PageSize> => {
                    const { width, height } = (await document.getPage(number)).getViewport({ scale: 1 });
                    return { width, height };
                };
                const first = await read(1);
                if (cancelled) return;
                setPdf(document); setSizes(Array.from({ length: document.numPages }, () => first));
                const all = [first];
                while (all.length < document.numPages) {
                    const start = all.length + 1;
                    all.push(...await Promise.all(Array.from({ length: Math.min(25, document.numPages - all.length) }, (_, index) => read(start + index).catch(() => first))));
                    if (cancelled) return;
                }
                if (all.every(size => size.width === first.width && size.height === first.height)) return;
                hold(); setSizes(all);
            } catch { if (!cancelled) setError('PDF tidak dapat dipratinjau. Gunakan unduhan berkas asli.'); }
        })();
        return () => { cancelled = true; void task?.destroy(); };
    }, [url, hold]);

    const track = useCallback(() => {
        const element = container.current, pages = column.current?.children;
        if (!zoomable || !element?.clientHeight || !pages?.length) return;
        const { top } = element.getBoundingClientRect(), view = { top, bottom: top + element.clientHeight };
        const boxes = Array.from(pages, item => item.getBoundingClientRect());
        const next = pagesNearView(boxes, view);
        setNear(previous => previous.first === next.first && previous.last === next.last ? previous : next);
        if (pinned.current && Math.abs(pinned.current.top - element.scrollTop) <= 1) { setPage(pinned.current.page); return; }
        pinned.current = null;
        setPage(pageInView(boxes, view));
    }, [zoomable, container, column]);
    // Ukuran berubah: posisi baca sudah dikembalikan oleh useZoomArea, jadi halaman sekarang tidak ikut berganti.
    const current = useRef(page);
    useLayoutEffect(() => { current.current = page; }, [page]);
    useLayoutEffect(() => {
        const element = container.current, shown = column.current?.children[current.current - 1]?.getBoundingClientRect();
        if (!zoomable || !element || !shown) return;
        const { top } = element.getBoundingClientRect();
        if (shown.bottom > top && shown.top < top + element.clientHeight) pinned.current = { page: current.current, top: element.scrollTop };
        track();
    }, [zoomable, container, column, track, sizes, zoom, area]);

    const total = pdf?.numPages ?? 0;
    const go = (target: number) => {
        const element = container.current, shown = column.current?.children[target - 1];
        if (zoomable && element && shown) {
            if (target === 1) element.scrollTop = 0;
            else element.scrollTop += shown.getBoundingClientRect().top - element.getBoundingClientRect().top - PAGE_OFFSET;
            pinned.current = { page: target, top: element.scrollTop };
        }
        setPage(target); track();
    };
    const markDrawn = useCallback((number: number, ready: boolean) => setDrawn(previous => {
        if (previous.has(number) === ready) return previous;
        const next = new Set(previous);
        if (ready) next.add(number); else next.delete(number);
        return next;
    }), []);

    const widths = area.width ? sizes.map(size => zoomDisplayWidth(zoom, size, area)) : [];
    const columnWidth = widths.reduce((widest, width) => Math.max(widest, width), 0);
    const numbers = !columnWidth ? [] : zoomable ? sizes.map((_, index) => index + 1) : [page];
    return <div className={zoomable ? 'learn-zoom-layout' : 'learn-pdf'} onKeyDown={zoomable ? event => { if (!(event.target instanceof HTMLInputElement)) zoomKey(event, step, () => change('width')); } : undefined}>
        {!error && <div className={`learn-actions ${zoomable ? 'learn-zoom-bar' : 'learn-pdf-bar'}`}>
            <div className="learn-pdf-pages">
                <button disabled={!pdf || page <= 1} onClick={() => go(page - 1)}>Sebelumnya</button>
                <PageField page={page} total={total} onGo={go} onEnter={input => { if (window.matchMedia('(pointer: coarse)').matches) input.blur(); else container.current?.focus({ preventScroll: true }); }} />
                <button disabled={!pdf || page >= total} onClick={() => go(page + 1)}>Berikutnya</button>
            </div>
            {zoomable && <ZoomControls percent={percent} zoom={zoom} onStep={step} onFit={change} />}
        </div>}
        <div ref={container} onScroll={zoomable ? track : undefined} className={zoomable ? 'learn-zoom-area learn-pdf-scroll' : 'learn-pdf-area'} tabIndex={zoomable ? 0 : undefined} role={zoomable ? 'region' : undefined} aria-label={zoomable ? 'Halaman PDF' : undefined}>
            {error ? <p role="alert">{error}</p> : <div className={zoomable ? 'learn-zoom-content' : undefined}>
                {/* Lebar halaman berupa persen dari kolom, sehingga cubitan cukup mengubah lebar kolom. */}
                <div ref={column} className="learn-pdf-column" style={{ width: zoomable && columnWidth ? `${columnWidth}px` : '100%' }}>
                    {pdf && numbers.map(number => <div key={number} data-page={number} data-current={number === page || undefined} className="learn-pdf-page"
                        style={{ width: `${widths[number - 1] / columnWidth * 100}%`, aspectRatio: `${sizes[number - 1].width} / ${sizes[number - 1].height}` }}>
                        {(!zoomable || number >= near.first && number <= near.last) && <PdfPage pdf={pdf} number={number} width={widths[number - 1]} ratio={area.ratio} onDrawn={markDrawn} />}
                    </div>)}
                </div>
            </div>}
        </div>
        {!error && !drawn.has(page) && <p role="status" className="learn-pdf-status">Memuat halaman PDF…</p>}
    </div>;
}

/** Satu halaman yang sedang dekat dengan area baca. Kanvasnya dilepas begitu halaman menjauh. */
const PdfPage = memo(function PdfPage({ pdf, number, width, ratio, onDrawn }: {
    pdf: PDFDocumentProxy; number: number; width: number; ratio: number; onDrawn: (number: number, ready: boolean) => void;
}) {
    const canvas = useRef<HTMLCanvasElement>(null);
    const [failed, setFailed] = useState(false);
    useEffect(() => {
        let cancelled = false; let task: { cancel(): void } | undefined;
        void (async () => {
            try {
                const documentPage = await pdf.getPage(number);
                if (cancelled) return;
                const natural = documentPage.getViewport({ scale: 1 });
                // iOS menolak kanvas di atas 16,7 juta piksel; perangkat sentuh juga lebih terbatas memorinya.
                const size = pdfRenderSize(natural.width, natural.height, width, ratio,
                    window.matchMedia('(pointer: coarse)').matches ? 16_000_000 : undefined);
                const viewport = documentPage.getViewport({ scale: size.scale });
                // Render into a private canvas so cancelled renders cannot race over the visible canvas.
                const buffer = document.createElement('canvas');
                buffer.width = size.width; buffer.height = size.height;
                try {
                    const context = buffer.getContext('2d'); if (!context) throw new Error();
                    const render = documentPage.render({ canvasContext: context, viewport }); task = render;
                    await render.promise;
                    if (cancelled || !canvas.current) return;
                    canvas.current.width = size.width; canvas.current.height = size.height;
                    const target = canvas.current.getContext('2d'); if (!target) throw new Error();
                    target.drawImage(buffer, 0, 0);
                } finally { buffer.width = 0; buffer.height = 0; }
                setFailed(false); onDrawn(number, true);
            } catch { if (!cancelled) { setFailed(true); onDrawn(number, true); } }
        })();
        return () => { cancelled = true; task?.cancel(); onDrawn(number, false); };
    }, [pdf, number, width, ratio, onDrawn]);
    // Peramban ponsel baru mengembalikan memori kanvas setelah ukurannya dinolkan.
    useEffect(() => {
        const element = canvas.current;
        return () => { if (element) { element.width = 0; element.height = 0; } };
    }, []);
    return <>
        <canvas ref={canvas} aria-label={`Pratinjau halaman ${number} PDF`} />
        {failed && <p role="alert" className="learn-pdf-failed">Halaman PDF tidak dapat ditampilkan.</p>}
    </>;
});

/** Nomor halaman yang bisa diisi. Angka yang sedang diketik tidak tertimpa oleh gulir. */
function PageField({ page, total, onGo, onEnter }: { page: number; total: number; onGo: (page: number) => void; onEnter: (input: HTMLInputElement) => void }) {
    const [draft, setDraft] = useState<string | null>(null);
    const commit = () => {
        const target = draft === null ? null : pageFromInput(draft, total);
        setDraft(null);
        if (target !== null) onGo(target);
    };
    return <span className="learn-pdf-number">Halaman
        <input type="text" inputMode="numeric" enterKeyHint="go" autoComplete="off" aria-label="Nomor halaman" title="Isi nomor halaman, lalu tekan Enter"
            disabled={!total} value={draft ?? String(page)} onChange={event => setDraft(event.target.value)}
            onFocus={event => event.target.select()} onBlur={commit}
            onKeyDown={event => {
                if (event.key === 'Enter') { event.preventDefault(); commit(); onEnter(event.currentTarget); }
                else if (event.key === 'Escape') { event.stopPropagation(); setDraft(null); }
            }} />
        / {total || '…'}</span>;
}
