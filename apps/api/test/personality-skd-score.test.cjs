const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
require('ts-node').register({ project: path.resolve(__dirname, '../tsconfig.json'), transpileOnly: true });
const { evaluateExamPass } = require('../src/common/exam-pass-status.ts');
const { personalityResultSummary } = require('../src/common/personality-result.ts');
const { personalityPoints, personalityMaxPoints } = require('../src/common/personality-points.ts');
const { answerKeysMayBeVisible, assertAnswerKeysReleased } = require('../src/common/answer-key-release.ts');
const { fixtureDb } = require('./fixture-db.cjs');

const skd = {
    code: 'skd_cpns', label: 'SKD CPNS', score_mode: 'raw',
    pass_rule: { mode: 'passing_grade', total_passing_grade: null, subtests: [
        { key: 'twk', name: 'TWK', materi: ['TWK'], passing_grade: 65 },
        { key: 'tkp', name: 'TKP', materi: ['TKP'], passing_grade: 6 },
    ] },
};
const sjt = id => ({ id, type: 'sjt', topic: 'TKP', score_default: 1, metadata: {},
    bank_question_options: [{ id: `${id}a`, weight: 1 }, { id: `${id}b`, weight: 3 }, { id: `${id}c`, weight: 5 }] });

test('TKP built from SJT questions earns the chosen option weights in the SKD subtest', () => {
    const questions = [sjt('q1'), sjt('q2'), { id: 'q3', type: 'mcq', topic: 'TWK', score_default: 5, metadata: {} }];
    const result = evaluateExamPass(skd, { id: 'a', status: 'submitted', total_score: 100 }, questions, [
        { question_id: 'q1', score: 0, selected_option_id: 'q1c' },
        { question_id: 'q2', score: 0, selected_option_id: 'q2b' },
        { question_id: 'q3', score: 5, selected_option_id: 'x' },
    ]);
    const tkp = result.subtests.find(row => row.key === 'tkp');
    assert.deepEqual([tkp.score, tkp.max_score, tkp.question_count, tkp.passed], [8, 10, 2, true]);
    assert.deepEqual([result.raw_score, result.raw_max_score], [13, 15]);
});

test('personality points mirror the scoring engine for each type', () => {
    assert.equal(personalityPoints({ type: 'likert' }, '4'), 4);
    assert.equal(personalityPoints({ type: 'likert' }, '9'), 0);
    assert.equal(personalityMaxPoints(sjt('q')), 5);
    const checklist = { type: 'checklist', bank_question_options: [{ id: 'a', weight: 2 }, { id: 'b' }, { id: 'c', weight: 0 }] };
    assert.equal(personalityPoints(checklist, JSON.stringify(['a', 'b', 'zz'])), 3);
    assert.equal(personalityMaxPoints(checklist), 3);
    assert.equal(personalityPoints(sjt('q'), null), 0);
});

test('voided or zero-point academic questions do not hide the personality total', () => {
    const summary = personalityResultSummary([
        { type: 'sjt' }, { type: 'likert' }, { type: 'mcq', metadata: { score_excluded: true } }, { type: 'mcq', score_default: 0 },
    ], { dimension_scores: { a: 25, b: 24 } }, true);
    assert.deepEqual([summary.academicQuestions, summary.personalityQuestions, summary.totalScore], [0, 2, 49]);
    assert.equal(personalityResultSummary([{ type: 'sjt' }, { type: 'mcq' }], {}, true).academicQuestions, 1);
});

test('a scheduled exam can open the discussion right after each student finishes', async () => {
    const exam = { id: 'exam', show_results: true, end_time: '2026-12-31T00:00:00Z', scoring_type: 'classical',
        metadata: { show_answer_keys: true, answer_keys_after_finish: true } };
    const db = fixtureDb({ cbt_exams: [exam], cbt_exam_attempts: [
        { id: 'busy', exam_id: 'exam', status: 'in_progress', started_at: '2026-09-21T00:00:00Z', personal_end_time: '2026-09-21T02:00:00Z' },
    ] }, [], { now: '2026-09-21T00:30:00Z' });
    await assertAnswerKeysReleased(db, exam);
    exam.metadata.answer_keys_after_finish = false;
    await assert.rejects(assertAnswerKeysReleased(db, exam), error => error.getStatus?.() === 403);
});

test('makeup sessions are refused once keys may already be visible', () => {
    const now = new Date('2026-09-21T00:00:00Z');
    const base = { show_results: true, end_time: '2026-12-31T00:00:00Z', metadata: { show_answer_keys: true } };
    assert.equal(answerKeysMayBeVisible(base, now), false);
    assert.equal(answerKeysMayBeVisible({ ...base, metadata: { ...base.metadata, answer_keys_after_finish: true } }, now), true);
    assert.equal(answerKeysMayBeVisible({ ...base, end_time: null }, now), true);
    assert.equal(answerKeysMayBeVisible({ ...base, end_time: '2026-09-20T00:00:00Z' }, now), true);
    assert.equal(answerKeysMayBeVisible({ ...base, metadata: {} }, now), false);
});

test('results page receives the personality summary and shows TKP as one total', () => {
    const fs = require('node:fs');
    const root = path.resolve(__dirname, '../../web');
    const client = fs.readFileSync(path.join(root, 'lib/api/students.ts'), 'utf8');
    assert.match(client, /personalitySummary: res\.personalitySummary/);
    const page = fs.readFileSync(path.join(root, 'app/dashboard/siswa/results/[attemptId]/page.tsx'), 'utf8');
    assert.match(page, /totalOnlyPersonality = attempt\.exams\?\.exam_type === 'skd_cpns'/);
    assert.match(page, /hasDimensionScores && !totalOnlyPersonality && <PersonalityProfile/);
    const service = fs.readFileSync(path.resolve(__dirname, '../src/students/students.service.ts'), 'utf8');
    assert.match(service, /exam_type: row\.exams\.exam_type \?\? null/);
});
