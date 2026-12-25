const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
require('ts-node').register({ project: path.resolve(__dirname, '../tsconfig.json'), transpileOnly: true });
const shared = require('@acca-cbt/shared');
const { fixtureDb } = require('./fixture-db.cjs');
const { GradingService } = require('../src/grading/grading.service.ts');
const { TeachersService } = require('../src/teachers/teachers.service.ts');
const { analyticsScore } = require('../src/analytics/student-analytics.service.ts');

const guru = { id: 'guru' };
const authz = { assertExamStaff: async () => {} };
const mcq = { id: 'pg', type: 'mcq', score_default: 10, metadata: {}, bank_question_options: [{ id: 'benar', is_correct: true }] };
const essay = id => ({ id, type: 'essay', score_default: 10, metadata: {}, bank_question_options: [] });

/** Satu pengerjaan baru dikumpulkan: PG benar (10), esai belum dinilai. */
async function submitted({ essays = ['e1'], scoringType = 'classical', shown, examType = 'daily', relativeFails = false } = {}) {
    const questions = [mcq, ...essays.map(essay)];
    const db = fixtureDb({
        cbt_exams: [{ id: 'ujian', exam_type: examType, scoring_type: scoringType, show_results: true,
            metadata: shown ? { student_score_type: shown } : {} }],
        cbt_exam_attempts: [{ id: 'a', exam_id: 'ujian', user_id: 'siswa', status: 'submitted', total_score: null, metadata: {},
            started_at: '2026-09-20T00:00:00Z', finished_at: '2026-09-20T00:20:00Z' }],
        cbt_exam_question_snapshots: questions.map((q, i) => ({ id: `s${i}`, exam_id: 'ujian', question_id: q.id, order_number: i, question_snapshot: q })),
        cbt_answers: [{ id: 'j-pg', attempt_id: 'a', question_id: 'pg', selected_option_id: 'benar', essay_answer: null, score: 0, is_correct: null },
            ...essays.map(id => ({ id: `j-${id}`, attempt_id: 'a', question_id: id, selected_option_id: null, essay_answer: 'jawaban', score: 0, is_correct: null }))],
    });
    const grading = new GradingService(db, authz, { post: async (url, body) => {
        if (url === '/grading/relative') {
            if (relativeFails) throw new Error('layanan mati');
            return { scores: Object.fromEntries(body.attempts.map(a => [a.attempt_id, a.base_score])) };
        }
        return { items: [{ answer_id: 'pg', question_id: 'pg', score: 10, is_correct: true, dimension_scores: {} }],
            total_score: 10, max_possible_score: questions.length * 10, scaled_score: 0, dimension_scores: {} };
    } });
    await grading.gradeAttemptFromSavedAnswers('a');
    const teacher = new TeachersService(db, authz, {}, grading);
    const row = () => db.tables.cbt_exam_attempts[0];
    return { db, grading, row, grade: grades => teacher.submitEssayGrades(guru, 'a', grades),
        seen: () => shared.publicStudentScores(row(), db.tables.cbt_exams[0]).display_score };
}

test('satu esai: menunggu sebelum dinilai, final sesudahnya', async () => {
    const t = await submitted();
    assert.equal(t.seen(), null);
    await t.grade({ 'j-e1': 8 });
    assert.equal(t.seen(), 90);
});

test('beberapa esai: tetap menunggu sampai semuanya dinilai; nilai 0 dihitung sudah dinilai', async () => {
    const t = await submitted({ essays: ['e1', 'e2', 'e3'] });
    await t.grade({ 'j-e1': 10 });
    assert.equal(t.seen(), null);
    await t.grade({ 'j-e2': 10 });
    assert.equal(t.seen(), null);
    await t.grade({ 'j-e3': 0 });
    assert.equal(t.seen(), 75);
});

test('penilaian ulang oleh guru dan regrade sistem tetap final', async () => {
    const t = await submitted();
    await t.grade({ 'j-e1': 0 });
    assert.equal(t.seen(), 50);
    await t.grade({ 'j-e1': 6 });
    assert.equal(t.seen(), 80);
    await t.grading.regradeAttempt('a');
    assert.equal(t.seen(), 80);
});

test('ujian tanpa esai langsung final', async () => {
    assert.equal((await submitted({ essays: [] })).seen(), 100);
});

test('Klasikal + IRT: IRT tampil setelah esai selesai dan IRT dihitung; theta tidak diubah nilai esai', async () => {
    for (const [shown, expected] of [['classical', 90], ['irt_2pl', 620]]) {
        const t = await submitted({ scoringType: 'classical,irt_2pl', shown });
        const irt = () => { const row = t.row(); Object.assign(row, { score_irt: 1.2, detailed_scores: { irt_2pl: 1.2 },
            metadata: { ...row.metadata, irt_score_scale: 'theta' } }); };
        await t.grade({ 'j-e1': 8 });
        if (shown !== 'classical') assert.equal(t.seen(), null, 'IRT belum dihitung');
        irt();
        assert.equal(t.seen(), expected);
        await t.grade({ 'j-e1': 4 });
        assert.equal(t.seen(), shown === 'classical' ? 70 : expected);
        assert.equal(t.row().score_irt, 1.2);
    }
});

test('Akumulasi Skor: sebagian menunggu, lengkap menjadi jumlah poin', async () => {
    const t = await submitted({ essays: ['e1', 'e2'], scoringType: 'accumulation', shown: 'accumulation' });
    await t.grade({ 'j-e1': 7 });
    assert.equal(t.seen(), null);
    await t.grade({ 'j-e2': 0 });
    assert.equal(t.seen(), 17);
});

test('kuis tetap menunggu nilai relatif bila layanan gagal, dan final bila berhasil', async () => {
    const failed = await submitted({ examType: 'quiz', relativeFails: true });
    await failed.grade({ 'j-e1': 8 });
    assert.equal(failed.row().metadata.relative_scoring_pending, true);
    assert.equal(failed.seen(), null);
    const ok = await submitted({ examType: 'quiz' });
    await ok.grade({ 'j-e1': 8 });
    assert.equal(ok.seen(), 90);
});

test('pengerjaan lama yang tertahan pulih saat dibaca; kuis dan esai belum lengkap tetap menunggu', () => {
    const stuck = { status: 'submitted', total_score: 90, needs_manual_grading: false, metadata: { relative_scoring_pending: true } };
    const exam = exam_type => ({ exam_type, scoring_type: 'classical', show_results: true });
    assert.equal(shared.publicStudentScores(stuck, exam('daily')).display_score, 90);
    assert.equal(analyticsScore({ ...stuck, exams: exam('daily') }), 90);
    assert.equal(shared.publicStudentScores(stuck, exam('quiz')).display_score, null);
    assert.equal(shared.publicStudentScores({ ...stuck, needs_manual_grading: true }, exam('daily')).display_score, null);
    // Jenis ujian tidak diketahui: jangan menganggap nilainya final.
    assert.equal(shared.selectedStudentScore(stuck, { scoring_type: 'classical' }), null);
});
