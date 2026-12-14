/**
 * Poin soal kepribadian per soal, untuk skor mentah jenis ujian (mis. TKP SKD
 * yang dibuat sebagai SJT/Likert). Mesin penilaian menyimpan poin ini hanya
 * sebagai skor dimensi (`cbt_answers.score` = 0), sehingga tanpa ini subtes TKP
 * selalu 0 / 0. Aturannya meniru `apps/scoring/app/services/grading.py`.
 */
export const PERSONALITY_TYPES = new Set(['sjt', 'likert', 'forced_choice', 'checklist', 'ranking', 'paired_comparison']);

type Option = { id?: string; weight?: unknown; metadata?: unknown };
export type PersonalityQuestion = { type?: string; bank_question_options?: unknown };

const weightOf = (option: Option | undefined, fallback: number) => {
    const value = Number(option?.weight);
    return option?.weight !== null && option?.weight !== undefined && Number.isFinite(value) ? value : fallback;
};

function parse(raw: unknown): unknown {
    if (typeof raw !== 'string') return raw;
    try { return JSON.parse(raw); } catch { return raw; }
}

export function isPersonalityType(type: string | null | undefined): boolean {
    return PERSONALITY_TYPES.has((type || '').toLowerCase());
}

/** Poin maksimum satu soal kepribadian. */
export function personalityMaxPoints(question: PersonalityQuestion): number {
    const options = (Array.isArray(question.bank_question_options) ? question.bank_question_options : []) as Option[];
    switch ((question.type || '').toLowerCase()) {
        case 'likert': return 5;
        case 'sjt': return Math.max(0, ...options.map(option => weightOf(option, 0)));
        case 'forced_choice':
        case 'paired_comparison': return Math.max(0, ...options.map(option => weightOf(option, 1)));
        case 'checklist': return options.reduce((sum, option) => sum + Math.max(0, weightOf(option, 1)), 0);
        case 'ranking': return (options.length * (options.length + 1)) / 2;
        default: return 0;
    }
}

/** Poin yang diperoleh dari jawaban mentah (`essay_answer` atau `selected_option_id`). */
export function personalityPoints(question: PersonalityQuestion, rawAnswer: unknown): number {
    if (rawAnswer === null || rawAnswer === undefined || rawAnswer === '') return 0;
    const options = (Array.isArray(question.bank_question_options) ? question.bank_question_options : []) as Option[];
    const byId = new Map(options.map(option => [String(option.id), option]));
    const value = parse(rawAnswer);
    switch ((question.type || '').toLowerCase()) {
        case 'likert': {
            const score = Number(value);
            return Number.isFinite(score) && score >= 1 && score <= 5 ? score : 0;
        }
        case 'sjt': return Math.max(0, weightOf(byId.get(String(value).trim()), 0));
        case 'forced_choice':
        case 'paired_comparison': {
            const selected = byId.get(String(value).trim());
            return selected ? Math.max(0, weightOf(selected, 1)) : 0;
        }
        case 'checklist': {
            if (!Array.isArray(value)) return 0;
            const ids = new Set(value.map(String));
            return [...ids].reduce((sum, id) => sum + Math.max(0, weightOf(byId.get(id), byId.has(id) ? 1 : 0)), 0);
        }
        case 'ranking': {
            if (!Array.isArray(value)) return 0;
            const order = value.map(String).filter(id => byId.has(id));
            // Peringkat pertama = n poin, terakhir = 1 poin; jumlah seluruhnya tetap.
            return order.reduce((sum, _id, index) => sum + (options.length - index), 0);
        }
        default: return 0;
    }
}
