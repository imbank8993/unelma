import React from 'react';
import { CheckCircle2, Clock, Info, XCircle } from 'lucide-react';
import { formatScore, PASS_STATE_LABELS, type CpnsResult, type CpnsSubtestState, type ExamPassResult } from '@/lib/exam-type-catalog';

/**
 * Status kelulusan jenis ujian kustom (Pengaturan → Jenis Ujian).
 * Dipakai di hasil siswa dan tabel monitoring staf.
 */
const STATE_CLASS: Record<ExamPassResult['status'], string> = {
    passed: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-500/30',
    failed: 'bg-red-50 text-red-700 border-red-200 dark:bg-red-500/10 dark:text-red-300 dark:border-red-500/30',
    pending: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:border-amber-500/30',
    unmapped: 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
    none: '',
};

export function PassResultBadge({ result, className = '' }: { result?: ExamPassResult | null; className?: string }) {
    if (!result || result.status === 'none') return null;
    const title = result.status === 'unmapped'
        ? 'Ada subtes tanpa soal. Periksa materi kisi-kisi soal dan pemetaan di Pengaturan → Jenis Ujian.'
        : undefined;
    return (
        <span title={title} className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold ${STATE_CLASS[result.status]} ${className}`}>
            {PASS_STATE_LABELS[result.status]}
        </span>
    );
}

/** Ringkasan satu baris: "Skor 412/550 · TWK 90 · TIU 120 · TKP 202". */
export function passResultSummary(result?: ExamPassResult | null): string | null {
    if (!result) return null;
    const parts: string[] = [];
    if (result.score_mode === 'raw') parts.push(`Skor ${formatScore(result.raw_score)}/${formatScore(result.raw_max_score)}`);
    if (result.mode === 'kkm' && result.kkm != null) parts.push(`KKM ${formatScore(result.kkm)}`);
    for (const subtest of result.subtests || []) {
        parts.push(`${subtest.name.split(' (')[0]} ${formatScore(subtest.score)}/${formatScore(subtest.passing_grade)}`);
    }
    return parts.length ? parts.join(' · ') : null;
}

/** Rincian per subtes untuk halaman hasil. */
export function PassResultDetail({ result }: { result?: ExamPassResult | null }) {
    if (!result) return null;
    return (
        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                    <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{result.type_label}</p>
                    {result.score_mode === 'raw' && (
                        <p className="text-lg font-semibold tabular-nums text-[#030C4D] dark:text-white">
                            {formatScore(result.raw_score)}
                            <span className="ml-1 text-xs font-normal text-slate-400">/ {formatScore(result.raw_max_score)} skor mentah</span>
                        </p>
                    )}
                    {result.mode === 'kkm' && result.kkm != null && (
                        <p className="text-xs text-slate-500 dark:text-slate-400">KKM {formatScore(result.kkm)}</p>
                    )}
                </div>
                <PassResultBadge result={result} className="text-xs" />
            </div>
            {!!result.subtests?.length && (
                <table className="mt-3 w-full text-xs">
                    <thead>
                        <tr className="text-left text-slate-500 dark:text-slate-400">
                            <th className="py-1 font-medium">Subtes</th>
                            <th className="py-1 font-medium text-right">Skor</th>
                            <th className="py-1 font-medium text-right">Passing Grade</th>
                            <th className="py-1 font-medium text-right">Status</th>
                        </tr>
                    </thead>
                    <tbody>
                        {result.subtests.map(subtest => (
                            <tr key={subtest.key} className="border-t border-slate-100 dark:border-slate-800">
                                <td className="py-1.5 text-slate-700 dark:text-slate-200">{subtest.name}</td>
                                <td className="py-1.5 text-right tabular-nums">{formatScore(subtest.score)} / {formatScore(subtest.max_score)}</td>
                                <td className="py-1.5 text-right tabular-nums">{formatScore(subtest.passing_grade)}</td>
                                <td className={`py-1.5 text-right font-semibold ${subtest.question_count === 0 ? 'text-slate-400' : subtest.passed ? 'text-emerald-600' : 'text-red-600'}`}>
                                    {subtest.question_count === 0 ? 'Tanpa soal' : subtest.passed ? 'Memenuhi' : 'Belum'}
                                </td>
                            </tr>
                        ))}
                    </tbody>
                    {result.total_passing_grade != null && (
                        <tfoot>
                            <tr className="border-t border-slate-200 font-semibold dark:border-slate-700">
                                <td className="py-1.5">Total</td>
                                <td className="py-1.5 text-right tabular-nums">{formatScore(result.subtests.reduce((sum, row) => sum + row.score, 0))}</td>
                                <td className="py-1.5 text-right tabular-nums">{formatScore(result.total_passing_grade)}</td>
                                <td />
                            </tr>
                        </tfoot>
                    )}
                </table>
            )}
        </div>
    );
}

const CPNS_STATE: Record<CpnsSubtestState, { icon: typeof Info; badge: string; card: string }> = {
    passed: { icon: CheckCircle2, badge: STATE_CLASS.passed, card: 'border-emerald-300 bg-emerald-50/60 dark:border-emerald-500/40 dark:bg-emerald-500/10' },
    failed: { icon: XCircle, badge: STATE_CLASS.failed, card: 'border-red-200 bg-red-50/50 dark:border-red-500/30 dark:bg-red-500/10' },
    pending: { icon: Clock, badge: STATE_CLASS.unmapped, card: 'border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900' },
    incomparable: { icon: Info, badge: STATE_CLASS.unmapped, card: 'border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900' },
};

function CpnsBadge({ status, children }: { status: CpnsSubtestState; children: React.ReactNode }) {
    const { icon: Icon, badge } = CPNS_STATE[status];
    return <span className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${badge}`}>
        <Icon size={13} className="shrink-0" aria-hidden="true" />{children}
    </span>;
}

const CPNS_STATE_TEXT: Record<CpnsSubtestState, string> = {
    passed: 'Lulus PG', failed: 'Belum lulus PG', pending: 'Menunggu penilaian', incomparable: 'PG tidak dapat dibandingkan',
};

/** Status ringkas untuk daftar hasil: keseluruhan untuk SKD lengkap, per subtes untuk paket satu subtes. */
export function CpnsResultBadges({ result }: { result: CpnsResult }) {
    if (result.pending) return null;
    if (result.status) return <CpnsBadge status={result.status}>{CPNS_STATE_TEXT[result.status]}</CpnsBadge>;
    return <>{result.subtests.map(subtest => <CpnsBadge key={subtest.key} status={subtest.status}>{subtest.label}: {CPNS_STATE_TEXT[subtest.status]}</CpnsBadge>)}</>;
}

/** Skor dan passing grade per subtes SKD CPNS, beserta aturannya. */
export function CpnsResultDetail({ result }: { result: CpnsResult }) {
    return (
        <section aria-label="Passing grade SKD CPNS" className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-semibold text-slate-900 dark:text-white">Passing grade (PG) SKD CPNS</h2>
                {result.status && <CpnsBadge status={result.status}>
                    {result.status === 'passed' ? 'Lulus PG semua subtes' : result.status === 'failed' ? 'Belum lulus PG keseluruhan' : CPNS_STATE_TEXT[result.status]}
                </CpnsBadge>}
            </div>
            {result.subtests.length > 0 ? (
                <ul className={`mt-4 grid grid-cols-1 gap-3 ${result.subtests.length === 3 ? 'md:grid-cols-3' : result.subtests.length === 2 ? 'md:grid-cols-2' : ''}`}>
                    {result.subtests.map(subtest => (
                        <li key={subtest.key} className={`rounded-xl border p-4 ${CPNS_STATE[subtest.status].card}`}>
                            <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">{subtest.name}</p>
                            <p className="mt-2 text-2xl font-semibold tabular-nums text-slate-900 dark:text-white">
                                {subtest.score == null ? '—' : formatScore(subtest.score)}
                                <span className="ml-1 text-sm font-normal text-slate-500 dark:text-slate-400">/ {formatScore(subtest.max_score)}</span>
                            </p>
                            <p className="mb-2 mt-1 text-xs text-slate-600 dark:text-slate-300">Batas PG {formatScore(subtest.passing_grade)} · {subtest.question_count} soal</p>
                            <CpnsBadge status={subtest.status}>
                                {subtest.status === 'failed' ? `Belum lulus PG, kurang ${formatScore(subtest.shortfall)} poin` : CPNS_STATE_TEXT[subtest.status]}
                            </CpnsBadge>
                            {subtest.status === 'incomparable' && <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">
                                Jumlah atau skor soal berbeda dari SKD resmi, status PG tidak dapat dibandingkan.
                            </p>}
                        </li>
                    ))}
                </ul>
            ) : <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">Subtes soal pada ujian ini belum dikenali, jadi hanya skor totalnya yang ditampilkan.</p>}
            <p className="mt-3 text-[10px] leading-relaxed text-slate-500 dark:text-slate-400">
                * Passing grade formasi umum: {result.rules.map(rule => `${rule.label} ${formatScore(rule.passing_grade)}`).join(', ')}. Tiap subtes harus mencapai batasnya sendiri. Formasi khusus berbeda, dan lulus PG belum berarti lolos seleksi karena masih ada peringkat.
            </p>
        </section>
    );
}
