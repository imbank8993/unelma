import { isPersonalityType } from './personality-points';

type SummaryQuestion = { type?: string; score_default?: unknown; metadata?: unknown };

/** Soal akademik yang benar-benar menyumbang nilai: tidak dibatalkan dan berbobot > 0. */
function countsAcademically(question: SummaryQuestion): boolean {
    if (isPersonalityType(question.type)) return false;
    const metadata = (question.metadata && typeof question.metadata === 'object' ? question.metadata : {}) as Record<string, unknown>;
    if (metadata.score_excluded === true) return false;
    const max = Number(question.score_default ?? 1);
    return !Number.isFinite(max) || max > 0;
}

/** Public result aggregates only: never include frozen questions or answer keys. */
export function personalityResultSummary(questions: SummaryQuestion[], metadata: Record<string, unknown> | null | undefined, graded: boolean) {
    const personalityQuestions = questions.filter(question => isPersonalityType(question.type)).length;
    // Ujian kepribadian yang hanya diselingi soal dibatalkan atau bernilai 0 tetap
    // "kepribadian saja": nilai akademiknya selalu 0 dan tidak bermakna.
    const academicQuestions = questions.filter(countsAcademically).length;
    const scores = metadata?.dimension_scores;
    const values = scores && typeof scores === 'object' && !Array.isArray(scores) ? Object.values(scores) : null;
    const valid = values !== null && values.every(value => typeof value === 'number' && Number.isFinite(value));
    // Empty dimensions after completed grading mean no points (e.g. all unanswered).
    // Missing/invalid metadata must not look like a zero score.
    const total = valid && (values.length > 0 || graded) ? values.reduce<number>((sum, value) => sum + (value as number), 0) : null;
    return { academicQuestions, personalityQuestions, totalScore: personalityQuestions && total !== null && Number.isFinite(total) ? total : null,
        dimensionCount: valid ? values.length : 0 };
}
