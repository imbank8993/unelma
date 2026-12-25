export const STUDENT_SCORE_TYPES = ['classical', 'irt_1pl', 'irt_2pl', 'irt_3pl', 'accumulation'] as const;
export type StudentScoreType = typeof STUDENT_SCORE_TYPES[number];
export const STUDENT_SCORE_LABELS: Record<StudentScoreType, string> = {
    classical: 'Klasikal', irt_1pl: 'IRT 1PL', irt_2pl: 'IRT 2PL', irt_3pl: 'IRT 3PL',
    accumulation: 'Akumulasi Skor',
};
/** Jumlah mentah skor bank soal, disimpan API di `metadata` pengerjaan setiap kali dinilai. */
export const ACCUMULATED_SCORE_KEY = 'accumulated_score';
export const ACCUMULATED_MAX_SCORE_KEY = 'accumulated_max_score';
type ScoreExam = { scoring_type?: string | null; exam_type?: string | null; show_results?: boolean; metadata?: Record<string, unknown> | null };
type ScoreAttempt = { total_score?: unknown; score_irt?: unknown; detailed_scores?: Record<string, unknown> | null;
    needs_manual_grading?: boolean; metadata?: Record<string, unknown> | null; status?: string };

export function availableStudentScoreTypes(scoringType?: string | null): StudentScoreType[] {
    const enabled = (scoringType || '').split(',').map(value => value.trim());
    return STUDENT_SCORE_TYPES.filter(type => type === 'classical' || enabled.includes(type));
}
export function usesAccumulationScoring(scoringType?: string | null): boolean {
    return availableStudentScoreTypes(scoringType).includes('accumulation');
}
export function studentScoreType(exam?: ScoreExam | null): StudentScoreType {
    const enabled = availableStudentScoreTypes(exam?.scoring_type);
    const requested = exam?.metadata?.student_score_type as StudentScoreType;
    if (enabled.includes(requested)) return requested;
    return (['irt_3pl', 'irt_2pl', 'irt_1pl', 'accumulation'] as StudentScoreType[]).find(type => enabled.includes(type)) || 'classical';
}
/**
 * Skala pelaporan IRT lokal: 500 + 100θ, dibatasi 200–800.
 * θ asli tetap tersimpan (score_irt, irt_theta, detailed_scores); skala ini hanya untuk
 * dilaporkan. 500 adalah titik acuan θ = 0, bukan jaminan rerata peserta atau nasional.
 */
export const IRT_REPORT_SCALE = { mean: 500, sd: 100, min: 200, max: 800 } as const;
export function irtScaledScore(theta: number): number {
    const scaled = IRT_REPORT_SCALE.mean + IRT_REPORT_SCALE.sd * theta;
    return Math.round(Math.min(IRT_REPORT_SCALE.max, Math.max(IRT_REPORT_SCALE.min, scaled)) * 100) / 100;
}
export function hasThetaIrtScale(attempt: Pick<ScoreAttempt, 'metadata'>): boolean {
    return attempt.metadata?.irt_score_scale === 'theta';
}
function finiteScore(value: unknown, classical = false): number | null {
    if (!(typeof value === 'number' || typeof value === 'string') || (typeof value === 'string' && !value.trim())) return null;
    const score = Number(value);
    return Number.isFinite(score) && (!classical || (score >= 0 && score <= 100)) ? score : null;
}
/** Akumulasi skor pengerjaan yang sudah dinilai; null selama nilainya masih diproses. */
function accumulatedScore(attempt: ScoreAttempt): number | null {
    if (attempt.needs_manual_grading || attempt.total_score === null) return null;
    return finiteScore(attempt.metadata?.[ACCUMULATED_SCORE_KEY]);
}
/** Skor maksimum yang mungkin diperoleh pada metode Akumulasi Skor. */
export function accumulatedMaxScore(attempt: Pick<ScoreAttempt, 'metadata'>): number | null {
    return finiteScore(attempt.metadata?.[ACCUMULATED_MAX_SCORE_KEY]);
}
export function selectedStudentScore(attempt: ScoreAttempt, exam?: ScoreExam | null): number | null {
    // Penalti kecepatan kuis tidak memengaruhi akumulasi, jadi tidak perlu ditunggu.
    if (studentScoreType(exam) === 'accumulation') return accumulatedScore(attempt);
    // Nilai relatif hanya ada pada kuis; penanda lama yang tertinggal di jenis ujian lain diabaikan.
    const relativePending = attempt.metadata?.relative_scoring_pending === true && (!exam?.exam_type || exam.exam_type === 'quiz');
    if (attempt.needs_manual_grading || relativePending) return null;
    const type = studentScoreType(exam);
    if (type === 'classical') return finiteScore(attempt.total_score, true);
    // Legacy 0–100 scores cannot be inverted reliably (clipping/essay blending).
    if (!hasThetaIrtScale(attempt)) return null;
    // Nilai siswa IRT dilaporkan pada skala 200–800, bukan θ mentah.
    const detailed = finiteScore(attempt.detailed_scores?.[type]);
    if (detailed !== null) return irtScaledScore(detailed);
    const defaultType = studentScoreType({ scoring_type: exam?.scoring_type });
    const theta = type === defaultType ? finiteScore(attempt.score_irt) : null;
    return theta === null ? null : irtScaledScore(theta);
}
export function publicStudentScores(attempt: ScoreAttempt, exam?: ScoreExam | null) {
    const type = studentScoreType(exam);
    const score = exam?.show_results === true && ['submitted', 'auto_submitted'].includes(attempt.status || '')
        ? selectedStudentScore(attempt, exam) : null;
    return { display_score: score, score_type: type, score_label: STUDENT_SCORE_LABELS[type],
        total_score: type === 'classical' ? score : null, score_irt: type.startsWith('irt_') ? score : null,
        ...(type === 'accumulation' ? { score_max: score === null ? null : accumulatedMaxScore(attempt) } : {}) };
}
