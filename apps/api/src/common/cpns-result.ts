import {
    ACCUMULATED_MAX_SCORE_KEY, ACCUMULATED_SCORE_KEY, studentScoreType,
} from '@acca-cbt/shared';
import type { DbSession } from '../prisma/prisma-db-adapter';
import { chunk } from './chunk';
import { evaluateExamPass, subtestForTopic, type PassAnswer, type PassAttempt, type PassQuestion } from './exam-pass-status';
import { readExamQuestionVersion } from './exam-question-snapshots';
import { withQuestionTopics } from './exam-question-topics';
import { isScoreExcluded } from './score-exclusion';
import {
    DEFAULT_EXAM_TYPE_CATALOG, EXAM_TYPE_CATALOG_SETTING_KEY, SKD_OFFICIAL_MAX_SCORES, examTypeRule, examTypeRuleSnapshot,
    parseExamTypeCatalog, type ExamSubtestRule, type ExamTypeCatalog, type ExamTypeRuleSnapshot, type SkdSubtest,
} from './exam-type-catalog';

/**
 * Hasil ujian CPNS (SKD) untuk siswa: skor akumulasi dan status passing grade
 * (PG) tiap subtes. Dihitung saat dibaca dengan rumus yang sama seperti jenis
 * ujian SKD dan metode Akumulasi Skor, jadi ujian lama bermetode Klasikal ikut
 * tampil benar tanpa mengubah data tersimpan.
 */
export type CpnsSubtestState = 'passed' | 'failed' | 'pending' | 'incomparable';

export interface CpnsSubtestResult {
    key: SkdSubtest;
    label: string;
    name: string;
    question_count: number;
    score: number | null;
    max_score: number;
    passing_grade: number;
    /** Kekurangan poin menuju PG; hanya diisi bila status `failed`. */
    shortfall: number | null;
    status: CpnsSubtestState;
}

export interface CpnsResult {
    score: number | null;
    max_score: number;
    pending: boolean;
    /** Hanya subtes yang ada di ujian ini; kosong bila subtesnya tidak dapat dipastikan. */
    subtests: CpnsSubtestResult[];
    /** Status keseluruhan; null bila ujian tidak memuat ketiga subtes. */
    status: CpnsSubtestState | null;
    rules: Array<{ key: SkdSubtest; label: string; passing_grade: number }>;
}

type CpnsExam = { id?: string; title?: string | null; exam_type?: string | null; scoring_type?: string | null; metadata?: Record<string, unknown> | null };

const SKD_NAMES: Record<SkdSubtest, RegExp> = {
    twk: /\b(twk|wawasan kebangsaan)\b/,
    tiu: /\b(tiu|intel[ei]gensia? umum)\b/,
    tkp: /\b(tkp|karakteristik pribadi)\b/,
};
/** Seleksi lain punya aturan sendiri; judul yang menyebutnya tidak dianggap SKD CPNS. */
const OTHER_SELECTION = /\b(skb|pppk|p3k|kedinasan|sekdin|ipdn|stan|stis|stin)\b/;

const plain = (value: unknown) => (typeof value === 'string' ? value : '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** Subtes yang disebut sebuah teks, mis. "TIU - Deret Angka" → ['tiu']. */
export function mentionedSubtests(value: unknown): SkdSubtest[] {
    const text = plain(value);
    return (Object.keys(SKD_NAMES) as SkdSubtest[]).filter(key => SKD_NAMES[key].test(text));
}

function skdKey(subtest: ExamSubtestRule): SkdSubtest | null {
    const found = mentionedSubtests([subtest.key, subtest.name, ...subtest.materi].join(' '));
    return found.length === 1 ? found[0] : null;
}

function isSkdRule(rule: ExamTypeRuleSnapshot | null): boolean {
    return !!rule && rule.pass_rule.mode === 'passing_grade' && rule.pass_rule.subtests.length > 0 &&
        rule.pass_rule.subtests.every(subtest => skdKey(subtest) !== null);
}

/** Aturan SKD dari katalog jenis ujian; katalog bawaan bila Admin sudah menghapusnya. */
export function catalogSkdRule(catalog: ExamTypeCatalog): ExamTypeRuleSnapshot {
    const complete = (types: ExamTypeCatalog['types']) => types.map(examTypeRuleSnapshot).find(rule => isSkdRule(rule) &&
        rule.pass_rule.mode === 'passing_grade' && new Set(rule.pass_rule.subtests.map(skdKey)).size === 3);
    return complete(catalog.types) ?? complete(DEFAULT_EXAM_TYPE_CATALOG.types)!;
}

/**
 * Cara ujian dikenali sebagai CPNS:
 *  - `type`    : jenis ujiannya memakai passing grade TWK/TIU/TKP (penanda resmi);
 *  - `title`   : judul memuat kata CPNS atau SKD, tanpa SKB/PPPK/kedinasan;
 *  - `program` : hanya berlabel program CPNS, jadi subtes seluruh soalnya harus jelas.
 * Tugas, ujian yang menampilkan nilai IRT, dan jenis ujian dengan aturan
 * kelulusan lain (mis. KKM) tetap memakai tampilannya sendiri.
 */
export function cpnsRecognition(exam: CpnsExam | null | undefined): 'type' | 'title' | 'program' | null {
    if (!exam || exam.exam_type === 'assignment' || studentScoreType(exam).startsWith('irt_')) return null;
    const rule = examTypeRule(exam as Parameters<typeof examTypeRule>[0]);
    if (isSkdRule(rule)) return 'type';
    if (rule && rule.pass_rule.mode !== 'none') return null;
    const title = plain(exam.title);
    if (OTHER_SELECTION.test(title)) return null;
    if (/\b(cpns|skd)\b/.test(title)) return 'title';
    const programs = exam.metadata?.programs ?? [exam.metadata?.program];
    return Array.isArray(programs) && programs.length === 1 && programs[0] === 'cpns' ? 'program' : null;
}

/** Petakan soal ke subtes: kategori soal dulu, lalu judul bila tepat satu subtes disebut. Null = tidak pasti. */
function mapSubtests(exam: CpnsExam, rule: ExamTypeRuleSnapshot, questions: PassQuestion[]): PassQuestion[] | null {
    const subtests = rule.pass_rule.mode === 'passing_grade' ? rule.pass_rule.subtests : [];
    const byKey = new Map(subtests.map(subtest => [skdKey(subtest), subtest]));
    const keys = questions.map(question => {
        const official = subtestForTopic(subtests, question.topic);
        const found = official ? [skdKey(official)!] : mentionedSubtests(question.topic);
        return found.length === 1 ? found[0] : null;
    });
    const titled = mentionedSubtests(exam.title);
    const fallback = titled.length === 1 && keys.every(key => key === null || key === titled[0]) ? titled[0] : null;
    if (keys.some(key => (key ?? fallback) === null)) return null;
    return questions.map((question, index) => ({ ...question, topic: byKey.get(keys[index] ?? fallback)!.materi[0] }));
}

/** Hitung hasil satu pengerjaan. Murni — tanpa akses database. */
export function evaluateCpns(exam: CpnsExam, attempt: PassAttempt, questions: PassQuestion[], answers: PassAnswer[],
    catalog: ExamTypeCatalog = DEFAULT_EXAM_TYPE_CATALOG): CpnsResult | null {
    const recognition = cpnsRecognition(exam);
    questions = questions.filter(question => !isScoreExcluded(question));
    if (!recognition || !questions.length) return null;
    const rule = recognition === 'type' ? examTypeRule(exam as Parameters<typeof examTypeRule>[0])! : catalogSkdRule(catalog);
    const mapped = recognition === 'type' ? questions : mapSubtests(exam, rule, questions);
    if (!mapped && recognition === 'program') return null;
    const result = evaluateExamPass({ ...rule, score_mode: 'raw' }, attempt, mapped ?? questions, answers)!;
    const pending = evaluateExamPass({ ...rule, pass_rule: { mode: 'none' } }, attempt)!.status === 'pending';
    const all = result.subtests || [];
    const rules = (rule.pass_rule.mode === 'passing_grade' ? rule.pass_rule.subtests : []).map(subtest => {
        const key = skdKey(subtest)!;
        return { id: subtest.key, key, label: key.toUpperCase(), passing_grade: subtest.passing_grade };
    });
    const subtests = (mapped ? all : []).filter(row => row.question_count > 0).map((row): CpnsSubtestResult => {
        const { key, label } = rules.find(item => item.id === row.key)!;
        const official = SKD_OFFICIAL_MAX_SCORES[key];
        // Paket pendek yang tetap mencapai PG sudah pasti memenuhi; paket yang lebih besar tidak setara.
        const status: CpnsSubtestState = pending ? 'pending'
            : row.score >= row.passing_grade && row.max_score <= official ? 'passed'
                : row.max_score === official ? 'failed' : 'incomparable';
        return {
            key, label, name: row.name, question_count: row.question_count,
            score: pending ? null : row.score, max_score: row.max_score, passing_grade: row.passing_grade,
            shortfall: status === 'failed' ? Math.round((row.passing_grade - row.score) * 100) / 100 : null, status,
        };
    });
    const complete = subtests.length === all.length && new Set(subtests.map(row => row.key)).size === 3;
    const totalShort = result.total_passing_grade != null && result.raw_score < result.total_passing_grade;
    const status: CpnsSubtestState | null = !complete ? null
        : pending ? 'pending'
            : subtests.some(row => row.status === 'failed') ? 'failed'
                : subtests.some(row => row.status === 'incomparable') ? 'incomparable'
                    : totalShort ? 'failed' : 'passed';
    return {
        score: pending ? null : result.raw_score, max_score: result.raw_max_score, pending, subtests, status,
        rules: rules.map(({ key, label, passing_grade }) => ({ key, label, passing_grade })),
    };
}

/** Soal TKP tidak punya benar/salah, juga bila dibuat sebagai pilihan ganda berbobot. */
export function cpnsPersonalityQuestionIds(exam: CpnsExam, questions: PassQuestion[]): Set<string> {
    const recognition = cpnsRecognition(exam);
    if (!recognition) return new Set();
    const onlyTkp = mentionedSubtests(exam.title);
    return new Set(questions.filter(question => {
        const found = mentionedSubtests(question.topic);
        return found.length ? found.length === 1 && found[0] === 'tkp' : onlyTkp.length === 1 && onlyTkp[0] === 'tkp';
    }).map(question => question.id));
}

async function readCatalog(db: DbSession): Promise<ExamTypeCatalog> {
    const { data, error } = await db.from('acca_settings').select('value').eq('key', EXAM_TYPE_CATALOG_SETTING_KEY).maybeSingle();
    return error ? DEFAULT_EXAM_TYPE_CATALOG : parseExamTypeCatalog((data as { value?: unknown } | null)?.value);
}

/**
 * Hasil CPNS banyak pengerjaan. Hanya ujian yang hasilnya sudah dibuka yang
 * dihitung; ujian lain tidak ada di Map.
 */
export async function cpnsResults(db: DbSession, rows: Array<PassAttempt & { exam_id?: string; exams?: any }>): Promise<Map<string, CpnsResult>> {
    const results = new Map<string, CpnsResult>();
    const byExam = new Map<string, typeof rows>();
    for (const row of rows) {
        const examId = row.exam_id || row.exams?.id;
        if (!examId || row.exams?.show_results !== true || !cpnsRecognition(row.exams)) continue;
        byExam.set(examId, [...(byExam.get(examId) || []), row]);
    }
    if (!byExam.size) return results;
    const catalog = await readCatalog(db);
    for (const [examId, attempts] of byExam) {
        const questions = await withQuestionTopics(db, await readExamQuestionVersion(db, examId) as any) as PassQuestion[];
        const answers = new Map<string, PassAnswer[]>();
        for (const ids of chunk(attempts.map(attempt => attempt.id), 300)) {
            const { data, error } = await db.from('cbt_answers')
                .select('attempt_id, question_id, score, selected_option_id, essay_answer').in('attempt_id', ids);
            // Tampilan lama tetap jalan bila rinciannya gagal dibaca.
            if (error) return results;
            for (const row of (data || []) as Array<PassAnswer & { attempt_id: string }>) {
                const list = answers.get(row.attempt_id) || [];
                list.push(row);
                answers.set(row.attempt_id, list);
            }
        }
        for (const attempt of attempts) {
            const result = evaluateCpns(attempt.exams, attempt, questions, answers.get(attempt.id) || [], catalog);
            if (result) results.set(attempt.id, result);
        }
    }
    return results;
}

/** Baris pengerjaan yang sama, dibaca sebagai metode Akumulasi Skor. Data tersimpan tidak diubah. */
export function asAccumulationAttempt<T extends { metadata?: any; exams?: any }>(row: T, result: CpnsResult | undefined): T {
    if (!result) return row;
    return {
        ...row,
        metadata: { ...(row.metadata || {}), [ACCUMULATED_SCORE_KEY]: result.score, [ACCUMULATED_MAX_SCORE_KEY]: result.max_score },
        exams: { ...row.exams, scoring_type: 'accumulation',
            metadata: { ...(row.exams?.metadata || {}), student_score_type: 'accumulation' } },
    };
}
