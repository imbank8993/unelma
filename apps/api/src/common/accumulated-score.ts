import { BadRequestException } from '@nestjs/common';
import { ACCUMULATED_MAX_SCORE_KEY, ACCUMULATED_SCORE_KEY, usesAccumulationScoring } from '@acca-cbt/shared';
import type { DbSession } from '../prisma/prisma-db-adapter';
import { chunk } from './chunk';
import { readExamQuestionVersion } from './exam-question-snapshots';
import type { PassAnswer, PassQuestion } from './exam-pass-status';
import { isPersonalityType, personalityMaxPoints, personalityPoints } from './personality-points';
import { isScoreExcluded } from './score-exclusion';

/**
 * Metode penilaian "Akumulasi Skor": jumlah mentah skor yang diatur di bank
 * soal, tanpa diskalakan ke 0–100 (mis. SKD CPNS: TWK/TIU = skor soal bila
 * benar, TKP = bobot opsi yang dipilih).
 *
 * Aturannya sama dengan "skor mentah" jenis ujian (`exam-pass-status.ts`):
 * soal akademik memakai `cbt_answers.score`, soal kepribadian memakai poin
 * jawabannya, dan soal yang dibatalkan tidak ikut dihitung.
 *
 * Hasilnya disimpan di `metadata` pengerjaan setiap kali nilai ditulis, untuk
 * semua ujian; hanya ditampilkan bila ujian memakai metode ini.
 */
export function accumulatedScoreMetadata(questions: PassQuestion[], answers: Iterable<PassAnswer>) {
    const byQuestion = new Map([...answers].map(answer => [answer.question_id, answer]));
    let score = 0;
    let max = 0;
    for (const question of questions) {
        if (isScoreExcluded(question)) continue;
        const answer = byQuestion.get(question.id);
        if (isPersonalityType(question.type)) {
            score += personalityPoints(question, answer?.essay_answer ?? answer?.selected_option_id ?? null);
            max += personalityMaxPoints(question);
        } else {
            score += Number(answer?.score) || 0;
            max += Number(question.score_default) || 0;
        }
    }
    const round = (value: number) => Math.round(value * 100) / 100;
    return { [ACCUMULATED_SCORE_KEY]: round(score), [ACCUMULATED_MAX_SCORE_KEY]: round(max) };
}

/**
 * Isi akumulasi untuk pengerjaan yang sudah dinilai sebelum metode ini ada.
 * Dipanggil saat pengaturan ujian disimpan; pengerjaan yang sudah punya
 * akumulasi dan ujian yang tidak memakai metode ini tidak disentuh.
 */
export async function backfillAccumulatedScores(db: DbSession, examId: string, scoringType?: string | null): Promise<void> {
    if (!usesAccumulationScoring(scoringType)) return;
    const { data, error } = await db.from('cbt_exam_attempts').select('id, total_score, metadata')
        .eq('exam_id', examId).in('status', ['submitted', 'auto_submitted']);
    if (error) throw new BadRequestException('Akumulasi skor belum dapat dihitung.');
    const missing = ((data || []) as Array<{ id: string; total_score: unknown; metadata?: Record<string, unknown> | null }>)
        .filter(row => row.total_score != null && row.metadata?.[ACCUMULATED_SCORE_KEY] == null);
    if (!missing.length) return;
    const questions = await readExamQuestionVersion(db, examId);
    if (!questions.length) return;
    for (const ids of chunk(missing.map(row => row.id), 300)) {
        const saved = await db.from('cbt_answers').select('attempt_id, question_id, score, selected_option_id, essay_answer').in('attempt_id', ids);
        if (saved.error) throw new BadRequestException('Akumulasi skor belum dapat dihitung.');
        const answers = new Map<string, PassAnswer[]>(ids.map(id => [id, []]));
        for (const row of (saved.data || []) as Array<PassAnswer & { attempt_id: string }>) answers.get(row.attempt_id)?.push(row);
        // Digabung di database dan hanya bila masih kosong, supaya penilaian yang
        // berjalan bersamaan tidak pernah tertimpa nilai yang lebih lama.
        await db.raw(
            `UPDATE public.cbt_exam_attempts a
                SET metadata = COALESCE(a.metadata, '{}'::jsonb) || v.patch
               FROM jsonb_to_recordset($1::jsonb) AS v(id uuid, patch jsonb)
              WHERE a.id = v.id AND a.total_score IS NOT NULL
                AND a.metadata->>'${ACCUMULATED_SCORE_KEY}' IS NULL
             RETURNING a.id`,
            JSON.stringify(ids.map(id => ({ id, patch: accumulatedScoreMetadata(questions as PassQuestion[], answers.get(id)!) }))),
        );
    }
}
