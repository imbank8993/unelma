"use client";
import { Modal, ModalBody, ModalFooter } from '@/app/components/ui/modal';
import { Button } from '@/components/ui/button';
import { importQuestionExplanations, type ExplanationImportItem } from '@/lib/api/imports';
import { getExplanationDocument, readExplanationHtmlFile, setExplanationDocument, type QuestionRecord } from '@/lib/api/questions';
import { ExplanationDocumentFrame } from './ExplanationDocumentFrame';
import { parseDocxToExplanations, type ParsedExplanation } from '@/lib/doc-parser';
import { getErrorMessage } from '@/lib/errors';
import { Download, Eye, FileCode2, FileText, Lightbulb, Loader2, Trash2, Upload } from 'lucide-react';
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
    const [tab, setTab] = useState<'word' | 'html'>('word');
    // Unggahan file HTML langsung tersimpan; daftar bank dimuat ulang saat modal ditutup.
    const htmlChanged = useRef(false);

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
    const close = () => {
        if (busy) return;
        reset(); setTab('word'); onClose();
        if (htmlChanged.current) { htmlChanged.current = false; void onImported(); }
    };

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
            subtitle="Isi pembahasan per soal dari template Word, atau pasang file HTML per soal">
            <ModalBody>
                <div role="tablist" aria-label="Cara mengisi pembahasan" className="mb-4 inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1 text-sm font-semibold">
                    {([['word', 'Template Word', FileText], ['html', 'File HTML per soal', FileCode2]] as const).map(([key, label, Icon]) => (
                        <button key={key} type="button" role="tab" aria-selected={tab === key} disabled={busy}
                            onClick={() => setTab(key)}
                            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 ${tab === key ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}>
                            <Icon size={14} aria-hidden="true" /> {label}
                        </button>
                    ))}
                </div>
                {tab === 'html' ? <HtmlFilesPanel bankId={bankId} questions={questions} onChanged={() => { htmlChanged.current = true; }} /> :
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
                </div>}
            </ModalBody>
            <ModalFooter>
                <Button type="button" variant="outline" onClick={close} disabled={busy}>Tutup</Button>
                {tab === 'word' && <Button type="button" variant="primary" onClick={() => void runImport()} isLoading={busy && rows.length > 0}
                    disabled={busy || importable.length === 0}>
                    Simpan {importable.length || ''} Pembahasan
                </Button>}
            </ModalFooter>
        </Modal>
    );
}

/**
 * Pasang satu file HTML (mis. video pembelajaran HTML) ke satu soal. Setiap
 * unggahan langsung tersimpan; teks/video/PDF pembahasan soal tidak berubah.
 */
function HtmlFilesPanel({ bankId, questions, onChanged }: {
    bankId: string;
    questions: QuestionRecord[];
    onChanged: () => void;
}) {
    const fileRef = useRef<HTMLInputElement>(null);
    const target = useRef<string | null>(null);
    // Nama file per soal setelah unggah/hapus di modal ini (menimpa data daftar bank).
    const [names, setNames] = useState<Record<string, string | null>>({});
    const [busyId, setBusyId] = useState<string | null>(null);
    const [previewId, setPreviewId] = useState<string | null>(null);
    const [message, setMessage] = useState<{ tone: 'error' | 'ok'; text: string } | null>(null);

    const nameOf = (question: QuestionRecord) => question.id in names ? names[question.id]
        : question.has_explanation_document ? (question.explanation_document_name || 'pembahasan.html') : null;
    const attached = questions.filter(question => nameOf(question)).length;

    const pick = (questionId: string) => {
        target.current = questionId;
        if (fileRef.current) { fileRef.current.value = ''; fileRef.current.click(); }
    };

    const upload = async (file: File | undefined) => {
        const questionId = target.current;
        if (!file || !questionId) return;
        const number = questions.findIndex(question => question.id === questionId) + 1;
        setMessage(null);
        const read = await readExplanationHtmlFile(file);
        if ('error' in read) { setMessage({ tone: 'error', text: `Soal ${number}: ${read.error}` }); return; }
        setBusyId(questionId);
        const res = await setExplanationDocument(bankId, questionId, read.html, read.name);
        setBusyId(null);
        if (!res.success) { setMessage({ tone: 'error', text: `Soal ${number}: ${res.error}` }); return; }
        setNames(prev => ({ ...prev, [questionId]: res.name }));
        setPreviewId(current => current === questionId ? null : current);
        setMessage({ tone: 'ok', text: `File ${read.name} terpasang di soal ${number}.` });
        onChanged();
    };

    const remove = async (questionId: string) => {
        const number = questions.findIndex(question => question.id === questionId) + 1;
        if (!window.confirm(`Hapus file HTML pembahasan soal ${number}?`)) return;
        setBusyId(questionId); setMessage(null);
        const res = await setExplanationDocument(bankId, questionId, null, null);
        setBusyId(null);
        if (!res.success) { setMessage({ tone: 'error', text: `Soal ${number}: ${res.error}` }); return; }
        setNames(prev => ({ ...prev, [questionId]: null }));
        setPreviewId(current => current === questionId ? null : current);
        setMessage({ tone: 'ok', text: `File HTML pembahasan soal ${number} dihapus.` });
        onChanged();
    };

    return (
        <div className="space-y-4">
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                <p className="font-semibold">File HTML per soal</p>
                <ul className="mt-1 list-disc space-y-0.5 pl-5 text-xs sm:text-sm">
                    <li>Pilih satu file <b>.html</b> untuk tiap soal; file langsung tersimpan (maksimal 5 MB).</li>
                    <li>Siswa melihatnya di pembahasan soal, bersama teks/video/PDF bila ada.</li>
                    <li>File harus mandiri: gambar, font, dan audio di dalam file (SVG/data URI). Tautan ke luar dan CDN diblokir.</li>
                </ul>
            </div>
            <input ref={fileRef} type="file" accept=".html,.htm,text/html" className="sr-only" tabIndex={-1} aria-hidden="true"
                onChange={event => void upload(event.target.files?.[0])} />
            <p className="text-xs text-slate-600">{attached} dari {questions.length} soal memiliki file HTML pembahasan</p>
            {message && <p role={message.tone === 'error' ? 'alert' : 'status'}
                className={`rounded-lg border px-3 py-2 text-sm ${message.tone === 'error' ? 'border-rose-200 bg-rose-50 text-rose-700' : 'border-emerald-200 bg-emerald-50 text-emerald-700'}`}>{message.text}</p>}
            <div className="max-h-[26rem] overflow-y-auto rounded-xl border border-slate-200">
                <table className="w-full text-left text-xs">
                    <thead className="sticky top-0 z-10 bg-slate-50 text-slate-500">
                        <tr><th className="w-12 px-3 py-2">No</th><th className="px-3 py-2">Soal</th><th className="px-3 py-2">File HTML</th><th className="w-48 px-3 py-2 text-right">Aksi</th></tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                        {questions.map((question, index) => {
                            const name = nameOf(question);
                            const busy = busyId === question.id;
                            return [
                                <tr key={question.id} className="align-top">
                                    <td className="px-3 py-2 font-bold text-slate-700">{index + 1}</td>
                                    <td className="px-3 py-2 text-slate-600">{plain(question.question_text, 70) || '(gambar/rumus)'}</td>
                                    <td className="px-3 py-2">
                                        {name ? <span className="inline-flex max-w-[14rem] items-center gap-1 font-semibold text-emerald-700"><FileCode2 size={12} aria-hidden="true" /><span className="truncate" title={name}>{name}</span></span>
                                            : <span className="text-slate-400">—</span>}
                                    </td>
                                    <td className="px-3 py-2">
                                        <div className="flex justify-end gap-1.5">
                                            {busy ? <Loader2 size={16} className="animate-spin text-slate-400" aria-label="Menyimpan" /> : <>
                                                <button type="button" onClick={() => pick(question.id)} disabled={!!busyId}
                                                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40">
                                                    <Upload size={12} aria-hidden="true" /> {name ? 'Ganti' : 'Pilih .html'}
                                                </button>
                                                {name && <>
                                                    <button type="button" onClick={() => setPreviewId(current => current === question.id ? null : question.id)}
                                                        aria-label={`Pratinjau file pembahasan soal ${index + 1}`} aria-expanded={previewId === question.id}
                                                        className="rounded-lg border border-slate-200 p-1 text-slate-600 hover:bg-slate-50"><Eye size={14} /></button>
                                                    <button type="button" onClick={() => void remove(question.id)} disabled={!!busyId}
                                                        aria-label={`Hapus file pembahasan soal ${index + 1}`}
                                                        className="rounded-lg border border-rose-200 p-1 text-rose-600 hover:bg-rose-50 disabled:opacity-40"><Trash2 size={14} /></button>
                                                </>}
                                            </>}
                                        </div>
                                    </td>
                                </tr>,
                                previewId === question.id && name ? <tr key={`${question.id}:preview`}>
                                    <td colSpan={4} className="bg-slate-50 px-3 py-3">
                                        <ExplanationDocumentFrame title={name} height="55vh" load={() => getExplanationDocument(bankId, question.id)} />
                                    </td>
                                </tr> : null,
                            ];
                        })}
                    </tbody>
                </table>
            </div>
        </div>
    );
}
