"use client";
import { learningPreviewDocument, openLearningHtmlInNewTab } from '@/lib/learning-preview';
import { ExternalLink, FileCode2, Loader2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';

type LoadResult = { success: true; html: string | null } | { success: false; error: string };

/**
 * File HTML pembahasan (mis. video pembelajaran HTML interaktif) di iframe
 * sandbox ber-origin opaque, dengan aturan yang sama seperti bahan ajar HTML:
 * skrip penulis berjalan, tetapi tidak dapat membaca sesi aplikasi.
 *
 * Isi diambil saat komponen tampil, bukan ikut daftar soal, karena satu file
 * bisa berukuran beberapa MB.
 */
export function ExplanationDocumentFrame({ load, title, height = '70vh' }: {
    load: () => Promise<LoadResult>;
    title: string;
    height?: string;
}) {
    const loader = useRef(load);
    useEffect(() => { loader.current = load; }, [load]);
    const [state, setState] = useState<{ status: 'loading' } | { status: 'ready'; html: string } | { status: 'error'; error: string }>({ status: 'loading' });

    useEffect(() => {
        let active = true;
        setState({ status: 'loading' });
        loader.current().then(res => {
            if (!active) return;
            if (!res.success) setState({ status: 'error', error: res.error });
            else if (!res.html) setState({ status: 'error', error: 'File pembahasan tidak ditemukan.' });
            else setState({ status: 'ready', html: res.html });
        }).catch(() => { if (active) setState({ status: 'error', error: 'File pembahasan belum dapat dimuat.' }); });
        return () => { active = false; };
    }, []);

    const html = state.status === 'ready' ? state.html : '';
    const document = useMemo(() => html ? learningPreviewDocument(html, true) : '', [html]);

    if (state.status === 'loading') {
        return <div className="flex items-center justify-center gap-2 rounded-lg border border-slate-200 bg-slate-50 p-6 text-sm text-slate-500">
            <Loader2 size={16} className="animate-spin" aria-hidden="true" /> Memuat file pembahasan…
        </div>;
    }
    if (state.status === 'error') {
        return <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{state.error}</p>;
    }
    return (
        <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 bg-slate-50 px-3 py-1.5 text-xs text-slate-600">
                <span className="inline-flex min-w-0 items-center gap-1.5 font-semibold"><FileCode2 size={13} aria-hidden="true" /><span className="truncate">{title}</span></span>
                <button type="button" onClick={() => openLearningHtmlInNewTab(html, title)}
                    className="inline-flex shrink-0 items-center gap-1 font-semibold text-blue-700 hover:underline">
                    <ExternalLink size={12} aria-hidden="true" /> Layar penuh
                </button>
            </div>
            <iframe title={`Pembahasan: ${title}`} srcDoc={document} sandbox="allow-scripts" referrerPolicy="no-referrer"
                allow="camera 'none'; microphone 'none'; geolocation 'none'; payment 'none'; usb 'none'; clipboard-read 'none'; clipboard-write 'none'; autoplay"
                className="block w-full border-0 bg-white" style={{ height }} />
        </div>
    );
}
