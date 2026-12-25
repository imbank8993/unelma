const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
require('ts-node').register({ project: path.resolve(__dirname, '../tsconfig.json'), transpileOnly: true });
const shared = require('@acca-cbt/shared');
const { fixtureDb } = require('./fixture-db.cjs');
const { GradingService } = require('../src/grading/grading.service.ts');
const { TeachersService } = require('../src/teachers/teachers.service.ts');
const { ExamAttemptsService } = require('../src/students/exam-attempts.service.ts');

const authz = { assertExamStaff: async () => {} };
const mcq = { id: 'pg', type: 'mcq', score_default: 10, metadata: {}, bank_question_options: [{ id: 'benar', is_correct: true }] };
const LAMPIRAN = JSON.stringify({ text: '', fileUrls: ['https://berkas.example/a.pdf'] });

/** PG benar (10) + esai; `essays` memetakan id esai ke jawaban tersimpan (undefined = barisnya tidak ada). */
function setup(essays, { voided = [], examType = 'daily', scoringType = 'classical' } = {}) {
    const questions = [mcq, ...Object.keys(essays).map(id => ({ id, type: 'essay', score_default: 10,
        metadata: voided.includes(id) ? { score_excluded: true } : {}, bank_question_options: [] }))];
    const db = fixtureDb({
        cbt_exams: [{ id: 'ujian', exam_type: examType, scoring_type: scoringType, show_results: true, metadata: {} }],
        cbt_exam_attempts: [{ id: 'a', exam_id: 'ujian', user_id: 'siswa', status: 'submitted', total_score: null, metadata: {},
            started_at: '2026-09-20T00:00:00Z', finished_at: '2026-09-20T00:20:00Z' }],
        cbt_exam_question_snapshots: questions.map((q, i) => ({ id: `s${i}`, exam_id: 'ujian', question_id: q.id, order_number: i, question_snapshot: q })),
        cbt_answers: [{ id: 'j-pg', attempt_id: 'a', question_id: 'pg', selected_option_id: 'benar', essay_answer: null, score: 0, is_correct: null },
            ...Object.entries(essays).filter(([, answer]) => answer !== undefined).map(([id, answer]) => ({ id: `j-${id}`, attempt_id: 'a',
                question_id: id, selected_option_id: null, essay_answer: answer, score: 0, is_correct: null }))],
    });
    const scored = questions.filter(q => !q.metadata.score_excluded);
    const max = scored.length * 10;
    const scoring = { post: async () => ({ items: [{ answer_id: 'pg', question_id: 'pg', score: 10, is_correct: true, dimension_scores: {} }],
        total_score: 10, max_possible_score: max, scaled_score: 1000 / max, dimension_scores: {},
        needs_manual_grading: scored.some(q => q.type === 'essay') }) };
    const grading = new GradingService(db, authz, scoring);
    const row = () => db.tables.cbt_exam_attempts[0];
    return { db, row, scoring, grading, close: () => grading.gradeAttemptFromSavedAnswers('a', false),
        grade: grades => new TeachersService(db, authz, {}, grading).submitEssayGrades({ id: 'guru' }, 'a', grades),
        answer: id => db.tables.cbt_answers.find(a => a.question_id === id),
        seen: () => shared.publicStudentScores(row(), db.tables.cbt_exams[0]).display_score };
}

for (const [label, blank] of [['null', null], ['teks kosong', '  '], ['kiriman kosong', JSON.stringify({ text: '', fileUrls: [] })], ['baris tidak ada', undefined]]) {
    test(`semua esai kosong (${label}): langsung final, dihitung 0`, async () => {
        const t = setup({ e1: blank });
        await t.close();
        assert.equal(t.row().needs_manual_grading, false);
        assert.equal(t.seen(), 50);
    });
}

test('sebagian kosong: menunggu esai yang dijawab saja', async () => {
    const t = setup({ e1: 'jawaban', e2: null });
    await t.close();
    assert.equal(t.seen(), null);
    await t.grade({ 'j-e1': 8 });
    assert.equal(t.row().needs_manual_grading, false);
    assert.equal(t.seen(), 60);
});

test('esai berisi lampiran atau gambar tidak dianggap kosong', async () => {
    for (const answer of [LAMPIRAN, '<p><img src="a.png"></p>']) {
        const t = setup({ e1: answer });
        await t.close();
        assert.equal(t.row().needs_manual_grading, true);
        assert.equal(t.seen(), null);
    }
});

test('jawaban yang datang belakangan kembali menunggu, juga setelah guru menyimpan 0 pada esai kosong', async () => {
    const t = setup({ e1: 'jawaban', e2: null });
    await t.close();
    await t.grade({ 'j-e1': 8, 'j-e2': 0 });
    assert.equal(t.seen(), 60);
    assert.equal(t.answer('e2').is_correct, null);
    t.answer('e2').essay_answer = 'jawaban susulan';
    await t.close();
    assert.equal(t.seen(), null);
    await t.grade({ 'j-e2': 10 });
    assert.ok(Math.abs(t.seen() - 280 / 3) < 1e-9);
});

test('0 yang disengaja pada esai yang dijawab tetap final', async () => {
    const t = setup({ e1: 'jawaban' });
    await t.close();
    await t.grade({ 'j-e1': 0 });
    assert.equal(t.answer('e1').is_correct, false);
    assert.equal(t.seen(), 50);
});

test('soal dibatalkan tidak menahan nilai dan tidak masuk skor maksimum', async () => {
    const t = setup({ e1: 'jawaban', e2: null }, { voided: ['e1'] });
    await t.close();
    assert.equal(t.seen(), 50);
});

test('tugas tetap menunggu penilaian guru walau esainya kosong', async () => {
    const t = setup({ e1: null }, { examType: 'assignment' });
    await t.close();
    assert.equal(t.row().needs_manual_grading, true);
});

test('Akumulasi Skor: esai kosong 0 poin, langsung final', async () => {
    const t = setup({ e1: null }, { scoringType: 'accumulation' });
    await t.close();
    assert.equal(t.seen(), 10);
});

/** Layanan pengerjaan siswa dengan ketergantungan yang dipakai jalur ini saja. */
function attempts(t) {
    const service = Object.create(ExamAttemptsService.prototype);
    return Object.assign(service, { db: t.db, scoring: t.scoring, grading: t.grading, logger: { error() {}, warn() {}, log() {} } });
}

test('pengumpulan normal: status menunggu hanya bila ada esai yang dijawab', async () => {
    const t = setup({ e1: null, e2: null });
    const grade = answers => attempts(t).gradeSubmission('ujian', answers);
    assert.equal((await grade({ pg: 'benar' })).needsManualGrading, false);
    assert.equal((await grade({ pg: 'benar', e1: '' })).needsManualGrading, false);
    assert.equal((await grade({ pg: 'benar', e1: 'isi' })).needsManualGrading, true);
    assert.equal((await grade({ pg: 'benar', e2: LAMPIRAN })).needsManualGrading, true);
});

test('jawaban susulan melepas penanda 0 lama pada esai kosong, tetapi tidak pada esai yang sudah dijawab', async () => {
    const t = setup({ e1: null, e2: 'jawaban' });
    Object.assign(t.answer('e1'), { is_correct: false });
    Object.assign(t.answer('e2'), { is_correct: true, score: 7 });
    t.db.raw = async () => [{ now: new Date('2026-09-20T00:30:00Z') }];
    await attempts(t).upsertAnswers('a', [{ questionId: 'e1', essay_answer: 'susulan', revision: 1 }], t.db);
    assert.equal(t.answer('e1').essay_answer, 'susulan');
    assert.equal(t.answer('e1').is_correct, null);
    assert.deepEqual([t.answer('e2').is_correct, t.answer('e2').score], [true, 7]);
});
