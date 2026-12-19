"use client";
import { getExplanationDocument, readExplanationHtmlFile, setExplanationDocument } from '@/lib/api/questions';
import { confirmDialog } from '@/lib/confirm-dialog';
import { Eye, EyeOff, FileCode2, Loader2, Trash2, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import { ExplanationDocumentFrame } from './ExplanationDocumentFrame';

/**
 * File HTML pembahasan satu soal di editor soal. Tersimpan langsung lewat
 * endpoint tersendiri (bukan tombol Simpan soal), jadi soal baru perlu
 * disimpan dulu agar punya id.
 */
export function ExplanationDocumentField({ bankId, questionId, initialName, onChanged }: {
    bankId: string;
    questionId: string | null | undefined;
    initialName: string | null;
    onChanged?: () => void | Promise<void>;
}) {
    const fileRef = useRef<HTMLInputElement>(null);
    const [name, setName] = useState<string | null>(initialName);
    const [busy, setBusy] = useState(false);
    const [preview, setPreview] = useState(false);
    const [error, setError] = useState('');

    if (!questionId) {
        return <p className="rounded-lg border border-dashed border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-500">
            Simpan soal ini terlebih dahulu untuk melampirkan file HTML pembahasan.
        </p>;
    }

    const upload = async (file: File | undefined) => {
        if (!file) return;
        setError('');
        const read = await readExplanationHtmlFile(file);
        if ('error' in read) { setError(read.error); return; }
        setBusy(true);
        const res = await setExplanationDocument(bankId, questionId, read.html, read.name);
        setBusy(false);
        if (!res.success) { setError(res.error); return; }
        setName(res.name); setPreview(false);
        await onChanged?.();
    };

    const remove = async () => {
        const ok = await confirmDialog({ title: 'Hapus file HTML pembahasan?', text: `File ${name} akan dilepas dari soal ini.`, confirmText: 'Hapus', variant: 'danger' });
        if (!ok) return;
        setBusy(true); setError('');
        const res = await setExplanationDocument(bankId, questionId, null, null);
        setBusy(false);
        if (!res.success) { setError(res.error); return; }
        setName(null); setPreview(false);
        await onChanged?.();
    };

    return (
        <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
                {name
                    ? <span className="inline-flex min-w-0 items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700">
                        <FileCode2 size={13} aria-hidden="true" /><span className="max-w-[16rem] truncate" title={name}>{name}</span>
                    </span>
                    : <span className="text-xs text-slate-400">Belum ada file HTML.</span>}
                <button type="button" onClick={() => { if (fileRef.current) { fileRef.current.value = ''; fileRef.current.click(); } }} disabled={busy}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
                    {busy ? <Loader2 size={13} className="animate-spin" aria-hidden="true" /> : <Upload size={13} aria-hidden="true" />}
                    {name ? 'Ganti file' : 'Pilih file .html'}
                </button>
                {name && <>
                    <button type="button" onClick={() => setPreview(value => !value)} disabled={busy} aria-expanded={preview}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
                        {preview ? <EyeOff size={13} aria-hidden="true" /> : <Eye size={13} aria-hidden="true" />} {preview ? 'Tutup pratinjau' : 'Pratinjau'}
                    </button>
                    <button type="button" onClick={() => void remove()} disabled={busy}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-50 disabled:opacity-50">
                        <Trash2 size={13} aria-hidden="true" /> Hapus
                    </button>
                </>}
                <input ref={fileRef} type="file" accept=".html,.htm,text/html" className="sr-only" tabIndex={-1} aria-hidden="true"
                    onChange={event => void upload(event.target.files?.[0])} />
            </div>
            <p className="text-[11px] text-slate-400">Tersimpan langsung · maks. 5 MB · gambar, font, dan audio harus di dalam file (tanpa CDN/tautan luar).</p>
            {error && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">{error}</p>}
            {preview && name && <ExplanationDocumentFrame title={name} height="50vh" load={() => getExplanationDocument(bankId, questionId)} />}
        </div>
    );
}
