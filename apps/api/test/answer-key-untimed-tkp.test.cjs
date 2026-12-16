const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
require('ts-node').register({ project: path.resolve(__dirname, '../tsconfig.json'), transpileOnly: true });
const { fixtureDb } = require('./fixture-db.cjs');
const { assertAnswerKeysReleased } = require('../src/common/answer-key-release.ts');
const { explanationOf } = require('../src/students/students.service.ts');

const denied = error => error.getStatus?.() === 403;
const web = file => fs.readFileSync(path.resolve(__dirname, '../../web', file), 'utf8');

function fixture(exam, attempts = []) {
    const db = fixtureDb({ cbt_exams: [exam], cbt_exam_attempts: attempts }, [], { now: '2026-09-21T00:00:00Z' });
    return db;
}

test('an untimed exam opens the discussion as soon as the student has finished, despite other active sessions', async () => {
    const exam = { id: 'exam', show_results: true, end_time: null, scoring_type: 'classical', metadata: { show_answer_keys: true } };
    const db = fixture(exam, [
        { id: 'done', exam_id: 'exam', status: 'submitted', started_at: '2026-09-20T23:00:00Z' },
        { id: 'busy', exam_id: 'exam', status: 'in_progress', started_at: '2026-09-20T23:50:00Z', personal_end_time: '2026-09-21T01:00:00Z' },
    ]);
    await assertAnswerKeysReleased(db, exam);
});

test('an untimed exam still respects the teacher switches and the IRT rule', async () => {
    const closed = { id: 'exam', show_results: true, end_time: null, scoring_type: 'classical', metadata: {} };
    await assert.rejects(assertAnswerKeysReleased(fixture(closed), closed), denied);
    const irt = { id: 'exam', show_results: true, end_time: null, scoring_type: 'classical,irt_1pl', metadata: { show_answer_keys: true } };
    await assert.rejects(assertAnswerKeysReleased(fixture(irt, [{ id: 'a', exam_id: 'exam', status: 'submitted', score_irt: null }]), irt), denied);
});

test('a missing end_time column is not mistaken for an untimed exam', async () => {
    const partial = { id: 'exam', show_results: true, scoring_type: 'classical', metadata: { show_answer_keys: true } };
    await assert.rejects(assertAnswerKeysReleased(fixture(partial), partial), error => denied(error) && /jadwal/.test(error.message));
});

test('timed exams still wait for the schedule to end', async () => {
    const exam = { id: 'exam', show_results: true, end_time: '2026-09-22T00:00:00Z', scoring_type: 'classical', metadata: { show_answer_keys: true } };
    await assert.rejects(assertAnswerKeysReleased(fixture(exam), exam), denied);
});

test('the written explanation reaches the student result, from the bank or the frozen question', () => {
    assert.deepEqual(explanationOf({ metadata: {} }, { html: '<p>Bank</p>', pdfUrl: 'https://x/p.pdf', videoUrl: null }),
        { html: '<p>Bank</p>', pdfUrl: 'https://x/p.pdf', videoUrl: null });
    assert.deepEqual(explanationOf({ metadata: { pembahasan: '<p>Salinan</p>' } }),
        { html: '<p>Salinan</p>', pdfUrl: null, videoUrl: null });
    assert.equal(explanationOf({ metadata: { pembahasan: '  ' } }), null);
    const page = web('app/dashboard/siswa/results/[attemptId]/page.tsx');
    // Pembahasan dibuka lewat tombol per soal ke modal, bukan menempel di bawah soal.
    assert.match(page, /onOpenExplanation=\{openExplanation\(answer\)\}/);
    assert.match(page, /<QuestionExplanation key=\{answer\.id\} explanation=\{answer\.question\.explanation\} \/>/);
});

test('weighted (TKP) options show their points and a lower-weight choice is not marked wrong', () => {
    const renderer = web('app/components/questions/QuestionRenderer.tsx');
    assert.match(renderer, /const weighted = metadata\?\.option_scoring === 'weighted'/);
    assert.match(renderer, /isCorrect = weighted \? optWeight >= maxWeight/);
    assert.match(renderer, /\{optWeight\} poin/);
});
