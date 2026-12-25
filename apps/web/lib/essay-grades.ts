import { hasStoredAnswer } from '@acca-cbt/shared';

/** Isian nilai esai di layar; '' berarti belum dinilai dan tidak boleh dikirim. */
export type EssayGrades = Record<string, number | ''>;

interface EssayAnswer {
    id: string;
    score?: number | null;
    is_correct?: boolean | null;
    essay_answer?: unknown;
    selected_option_id?: unknown;
}

/** Penanda yang sama dengan server: skor 0 dengan `is_correct` null berarti belum dinilai. */
function isGraded(answer: EssayAnswer): boolean {
    return typeof answer.is_correct === 'boolean' && answer.score != null;
}

/** Isian awal: nilai tersimpan, 0 untuk esai yang memang tidak dijawab siswa, atau kosong. */
export function initialEssayGrades(answers: EssayAnswer[]): EssayGrades {
    return Object.fromEntries(answers.map(answer => [
        answer.id,
        isGraded(answer) ? Number(answer.score) : hasStoredAnswer(answer) ? '' : 0,
    ]));
}

export function parseEssayGrade(value: string): number | '' {
    const grade = parseFloat(value);
    return Number.isNaN(grade) ? '' : grade;
}

/**
 * Nilai yang boleh dikirim: hanya kolom yang terisi. Mengosongkan nilai yang
 * sudah tersimpan ditolak supaya tidak diam-diam menjadi 0 atau tetap nilai lama.
 */
export function essayGradesToSubmit(grades: EssayGrades, answers: EssayAnswer[]):
    { grades: Record<string, number>; error?: undefined } | { grades?: undefined; error: string } {
    if (answers.some(answer => grades[answer.id] === '' && isGraded(answer))) {
        return { error: 'Nilai yang sudah tersimpan tidak bisa dikosongkan. Isi angkanya kembali, atau isi 0 jika memang nol.' };
    }
    const filled = Object.entries(grades).filter((entry): entry is [string, number] => entry[1] !== '');
    if (filled.length === 0) return { error: 'Isi nilai setidaknya satu jawaban esai.' };
    return { grades: Object.fromEntries(filled) };
}
