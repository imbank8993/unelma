"use client";
import { Modal, ModalBody, ModalFooter } from '@/app/components/ui/modal';
import { Button } from '@/components/ui/button';
import { importQuestionExplanations, type ExplanationImportItem } from '@/lib/api/imports';
import type { QuestionRecord } from '@/lib/api/questions';
import { parseDocxToExplanations, type ParsedExplanation } from '@/lib/doc-parser';
import { getErrorMessage } from '@/lib/errors';
import { Download, FileText, Lightbulb, Upload } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';

export const EXPLANATION_TEMPLATE_URL = '/template_pembahasan.docx?v=20261216';

const plain = (html: string | null | undefined, max = 90) => {
    const text = (html || '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
    return text.length > max ? `${text.slice(0, max)}…` : text;
};

const hasExplanation = (question: QuestionRecord) =>
    Boolean(plain(question.explanation_html) || question.explanation_video_url || question.explanation_pdf_url
        || /<img/i.test(question.explanation_html || ''));

type PreviewRow = {
    number: number;
    item: ParsedExplanation;
    question?: QuestionRecord;
    status: 'baru' | 'ganti' | 'dilewati' | 'tidak ditemukan';
};

const STATUS_STYLE: Record<PreviewRow['status'], string> = {
    baru: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    ganti: 'bg-amber-50 text-amber-700 border-amber-200',
    dilewati: 'bg-slate-50 text-slate-500 border-slate-200',
    'tidak ditemukan': 'bg-rose-50 text-rose-700 border-rose-200',
};

/**
 * Impor pembahasan dari template terpisah. Nomor di template = nomor soal
 * pada daftar bank soal (urutan yang sama dengan yang dilihat guru).
 */
export default function ExplanationImportModal({ isOpen, onClose, bankId, questions, onImported }: {
    isOpen: boolean;
    onClose: () => void;
    bankId: string;
    questions: QuestionRecord[];
    onImported: () => void | Promise<void>;
}) {
    const fileRef = useRef<HTMLInputElement>(null);
    const [parsed, setParsed] = useState<ParsedExplanation[]>([]);
    const [fileName, setFileName] = useState('');
    const [overwrite, setOverwrite] = useState(false);
    const [busy, setBusy] = useState(false);
    const [progress, setProgress] = useState('');
    const [error, setError] = useState('');
    const [done, setDone] = useState('');

    const rows = useMemo<PreviewRow[]>(() => {
        // Nomor yang muncul lebih dari sekali: baris terakhir yang dipakai.
        const byNumber = new Map<number, ParsedExplanation>();
        for (const item of parsed) for (const number of item.numbers) byNumber.set(number, item);
        return [...byNumber.entries()].sort((a, b) => a[0] - b[0]).map(([number, item]) => {
            const question = questions[number - 1];
            const status = !question ? 'tidak ditemukan' : !hasExplanation(question) ? 'baru' : overwrite ? 'ganti' : 'dilewati';
            return { number, item, question, status };
        });
    }, [parsed, questions, overwrite]);

    const importable = rows.filter(row => row.question && row.status !== 'dilewati');
    const reset = () => {
        setParsed([]); setFileName(''); setError(''); setDone(''); setProgress(''); setOverwrite(false);
        if (fileRef.current) fileRef.current.value = '';
    };
    const close = () => { if (busy) return; reset(); onClose(); };

    const readFile = async (file: File | undefined) => {
        if (!file) return;
        setBusy(true); setError(''); setDone(''); setParsed([]); setFileName(file.name);
        try {
            const items = await parseDocxToExplanations(file);
            if (items.length === 0) setError('Tidak ada pembahasan terbaca. Pastikan memakai template pembahasan (kolom "No" dan "Pembahasan").');
            setParsed(items);
        } catch (err) {
            setError('Gagal membaca file: ' + getErrorMessage(err));
        } finally {
            setBusy(false);
        }
    };

    const runImport = async () => {
        if (importable.length === 0) return;
        setBusy(true); setError(''); setProgress('');
        const items: ExplanationImportItem[] = importable.map(row => ({
            questionId: row.question!.id,
            html: row.item.html || undefined,
            videoUrl: row.item.videoUrl || undefined,
            pdfUrl: row.item.pdfUrl || undefined,
        }));
        const res = await importQuestionExplanations(bankId, items, overwrite, {
            onImageProgress: ({ done: sent, total }) => setProgress(`Mengunggah gambar ${sent}/${total}…`),
        });
        setProgress('');
        setBusy(false);
        if (!res.success) { setError(res.error); return; }
        setParsed([]);
        if (fileRef.current) fileRef.current.value = '';
        setDone(`${res.result.updated} pembahasan tersimpan${res.result.skipped ? `, ${res.result.skipped} dilewati` : ''}.`);
        await onImported();
    };

    const counts = rows.reduce((acc, row) => ({ ...acc, [row.status]: (acc[row.status] || 0) + 1 }), {} as Record<string, number>);

    return (
        <Modal open={isOpen} onClose={close} size="xl" title="Impor Pembahasan" icon={<Lightbulb size={18} />}
            subtitle="Isi pembahasan per soal dari template Word terpisah">
            <ModalBody>
                <div className="space-y-4">
                    <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                        <p className="font-semibold">Cara pakai</p>
                        <ol className="mt-1 list-decimal space-y-0.5 pl-5 text-xs sm:text-sm">
                            <li>Unduh template, isi kolom <b>No</b> sesuai nomor soal di daftar bank ini.</li>
                            <li>Tulis pembahasan seperti menulis soal: boleh tebal, gambar, tabel, dan rumus Equation.</li>
                            <li>Kolom <b>Video</b> dan <b>PDF</b> boleh dikosongkan. Satu baris boleh untuk beberapa nomor, mis. <b>3-5</b>.</li>
                        </ol>
                        <Button type="button" variant="outline" size="sm" className="mt-3"
                            onClick={() => window.open(EXPLANATION_TEMPLATE_URL, '_blank')} leftIcon={<Download size={16} />}>
                            Unduh Template Pembahasan
                        </Button>
                    </div>

                    <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 p-6 text-center hover:border-primary/50">
                        <Upload size={22} className="text-slate-400" aria-hidden="true" />
                        <span className="text-sm font-semibold text-slate-700">{fileName || 'Pilih file template pembahasan (.docx)'}</span>
                        <span className="text-xs text-slate-500">{questions.length} soal di bank ini</span>
                        <input ref={fileRef} type="file" accept=".docx" className="sr-only" disabled={busy}
                            onChange={event => void readFile(event.target.files?.[0])} />
                    </label>

                    {rows.length > 0 && <>
                        <div className="flex flex-wrap items-center justify-between gap-3">
                            <p className="text-xs text-slate-600">
                                {rows.length} nomor terbaca
                                {(['baru', 'ganti', 'dilewati', 'tidak ditemukan'] as const).filter(key => counts[key]).map(key => ` · ${counts[key]} ${key}`).join('')}
                            </p>
                            <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700">
                                <input type="checkbox" checked={overwrite} onChange={event => setOverwrite(event.target.checked)} />
                                Timpa pembahasan yang sudah ada
                            </label>
                        </div>
                        <div className="max-h-80 overflow-y-auto rounded-xl border border-slate-200">
                            <table className="w-full text-left text-xs">
                                <thead className="sticky top-0 bg-slate-50 text-slate-500">
                                    <tr><th className="px-3 py-2 w-12">No</th><th className="px-3 py-2">Soal</th><th className="px-3 py-2">Pembahasan</th><th className="px-3 py-2 w-28">Status</th></tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {rows.map(row => <tr key={row.number} className="align-top">
                                        <td className="px-3 py-2 font-bold text-slate-700">{row.number}</td>
                                        <td className="px-3 py-2 text-slate-600">{row.question ? plain(row.question.question_text, 70) || '(gambar/rumus)' : '—'}</td>
                                        <td className="px-3 py-2 text-slate-700">
                                            {plain(row.item.html, 90) || (row.item.html ? '(gambar/rumus)' : '')}
                                            {(row.item.videoUrl || row.item.pdfUrl) && <span className="mt-1 flex gap-2 text-[11px] text-blue-600">
                                                {row.item.videoUrl && <span>▶ Video</span>}{row.item.pdfUrl && <span className="inline-flex items-center gap-1"><FileText size={11} />PDF</span>}
                                            </span>}
                                        </td>
                                        <td className="px-3 py-2"><span className={`inline-block rounded-md border px-2 py-0.5 text-[11px] font-semibold capitalize ${STATUS_STYLE[row.status]}`}>{row.status}</span></td>
                                    </tr>)}
                                </tbody>
                            </table>
                        </div>
                    </>}

                    {progress && <p role="status" className="text-xs font-semibold text-blue-700">{progress}</p>}
                    {error && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
                    {done && <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{done}</p>}
                </div>
            </ModalBody>
            <ModalFooter>
                <Button type="button" variant="outline" onClick={close} disabled={busy}>Tutup</Button>
                <Button type="button" variant="primary" onClick={() => void runImport()} isLoading={busy && rows.length > 0}
                    disabled={busy || importable.length === 0}>
                    Simpan {importable.length || ''} Pembahasan
                </Button>
            </ModalFooter>
        </Modal>
    );
}
