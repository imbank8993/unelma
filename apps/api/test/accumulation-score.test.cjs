const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
require('ts-node').register({ project: path.resolve(__dirname, '../tsconfig.json'), transpileOnly: true });
const shared = require('@acca-cbt/shared');
const { fixtureDb } = require('./fixture-db.cjs');
const { accumulatedScoreMetadata, backfillAccumulatedScores } = require('../src/common/accumulated-score.ts');
const { evaluateExamPass } = require('../src/common/exam-pass-status.ts');
const { GradingService } = require('../src/grading/grading.service.ts');
const { TeachersService } = require('../src/teachers/teachers.service.ts');
const { ExamAdminService } = require('../src/proctor/exam-admin.service.ts');
const { normalizePasExamSettings, pasExamSettingsColumns } = require('../src/common/pas-exam-settings.ts');
const { dashboardScoreSummaries } = require('../../web/lib/student-dashboard-score.ts');

const mcq = (id, topic) => ({ id, type: 'mcq', topic, score_default: 5, metadata: {},
    bank_question_options: [{ id: `${id}-benar`, is_correct: true }, { id: `${id}-salah`, is_correct: false }] });
const weights = id => [0, 1, 2, 3, 4, 5].map(weight => ({ id: `${id}-${weight}`, weight, is_correct: weight === 5 }));
const tkp = id => ({ id, type: 'mcq', topic: 'TKP', score_default: 5, metadata: { option_scoring: 'weighted' }, bank_question_options: weights(id) });
const sjt = id => ({ id, type: 'sjt', topic: 'TKP', score_default: 1, metadata: {}, bank_question_options: weights(id) });
const answer = (question_id, score, option) => ({ question_id, score, selected_option_id: option });
const total = (questions, answers) => {
    const result = accumulatedScoreMetadata(questions, answers);
    return [result.accumulated_score, result.accumulated_max_score];
};

test('TWK/TIU: benar mendapat skor soal; salah dan kosong mendapat 0', () => {
    const questions = [mcq('twk', 'TWK'), mcq('tiu', 'TIU'), mcq('kosong', 'TIU')];
    assert.deepEqual(total(questions, [answer('twk', 5, 'twk-benar'), answer('tiu', 0, 'tiu-salah')]), [5, 15]);
    assert.deepEqual(total(questions, []), [0, 15]);
});

test('TKP: bobot opsi 0–5 dijumlahkan, baik PG berbobot maupun SJT', () => {
    for (const weight of [0, 1, 2, 3, 4, 5]) {
        assert.deepEqual(total([tkp('a')], [answer('a', weight, `a-${weight}`)]), [weight, 5]);
        // Mesin penilaian menyimpan SJT dengan skor akademik 0; poinnya dibaca dari opsi.
        assert.deepEqual(total([sjt('a')], [answer('a', 0, `a-${weight}`)]), [weight, 5]);
    }
});

test('soal yang dibatalkan keluar dari skor dan skor maksimum', () => {
    const voided = { ...mcq('twk', 'TWK'), metadata: { score_excluded: true } };
    assert.deepEqual(total([voided, mcq('tiu', 'TIU')], [answer('twk', 5, 'twk-benar'), answer('tiu', 5, 'tiu-benar')]), [5, 5]);
});

test('akumulasi sama dengan skor mentah pada status kelulusan SKD', () => {
    const questions = [mcq('twk', 'TWK'), tkp('tkp'), sjt('sjt')];
    const answers = [answer('twk', 5, 'twk-benar'), answer('tkp', 3, 'tkp-3'), answer('sjt', 0, 'sjt-4')];
    const pass = evaluateExamPass({ code: 'skd_cpns', label: 'SKD', score_mode: 'raw', pass_rule: { mode: 'none' } },
        { id: 'a', status: 'submitted', total_score: 80 }, questions, answers);
    assert.deepEqual(total(questions, answers), [12, 15]);
    assert.deepEqual([pass.raw_score, pass.raw_max_score], [12, 15]);
});

const exam = { id: 'exam', show_results: true, scoring_type: 'accumulation', metadata: { student_score_type: 'accumulation' } };
const attempt = { id: 'a', status: 'submitted', total_score: 76.67, metadata: { accumulated_score: 460, accumulated_max_score: 550 } };

test('siswa melihat jumlah poin di atas 100 tanpa dianggap persen atau IRT', () => {
    assert.deepEqual(shared.publicStudentScores(attempt, exam), { display_score: 460, score_type: 'accumulation',
        score_label: 'Akumulasi Skor', total_score: null, score_irt: null, score_max: 550 });
    const result = score => ({ status: 'submitted', score_type: 'accumulation', display_score: score, exams: { show_results: true } });
    assert.deepEqual(dashboardScoreSummaries([result(460), result(300)]),
        [{ type: 'accumulation', label: 'Akumulasi Skor', count: 2, average: 380 }]);
});

test('nilai yang masih diproses, menunggu esai, atau belum dibuka tidak tampil', () => {
    for (const change of [{ total_score: null }, { needs_manual_grading: true }, { metadata: {} }]) {
        assert.equal(shared.publicStudentScores({ ...attempt, ...change }, exam).display_score, null);
    }
    assert.equal(shared.publicStudentScores(attempt, { ...exam, show_results: false }).display_score, null);
    assert.equal(shared.publicStudentScores(attempt, { ...exam, show_results: false }).score_max, null);
});

test('pilihan bawaan: akumulasi bila dipilih, IRT tetap didahulukan, klasikal tidak berubah', () => {
    assert.equal(shared.studentScoreType({ scoring_type: 'accumulation' }), 'accumulation');
    assert.equal(shared.studentScoreType({ scoring_type: 'classical,accumulation,irt_1pl' }), 'irt_1pl');
    assert.equal(shared.studentScoreType({ scoring_type: 'classical' }), 'classical');
    assert.equal(shared.studentScoreType({ scoring_type: null }), 'classical');
    assert.equal(shared.selectedStudentScore(attempt, { scoring_type: 'classical' }), 76.67);
});

test('formulir ujian dan pengaturan folder menerima metode baru; tugas menolaknya', () => {
    const service = new ExamAdminService(null, null, null);
    const metadata = service.buildMetadata('skd_cpns', { scoringType: 'accumulation', studentScoreType: 'accumulation' }, {});
    assert.equal(metadata.student_score_type, 'accumulation');
    assert.throws(() => service.buildMetadata('assignment', { scoringType: 'accumulation' }, {}), /tidak tersedia untuk tugas/);
    const { defaults } = normalizePasExamSettings({ defaults: { scoring: 'accumulation' } });
    const { columns, metadata: folder } = pasExamSettingsColumns(defaults);
    assert.equal(columns.scoring_type, 'classical,accumulation');
    assert.equal(folder.student_score_type, 'accumulation');
});

function gradedExam(extra = {}) {
    const questions = [mcq('twk', 'TWK'), tkp('tkp'), sjt('sjt')];
    const db = fixtureDb({
        cbt_exams: [{ id: 'exam', exam_type: 'skd_cpns', scoring_type: 'accumulation', metadata: {} }],
        cbt_exam_attempts: [{ id: 'a', exam_id: 'exam', status: 'submitted', total_score: null, metadata: { retained: true } }],
        cbt_exam_question_snapshots: [...questions, ...(extra.questions || [])].map((question, index) =>
            ({ exam_id: 'exam', order_number: index + 1, question_snapshot: question })),
        cbt_answers: [['twk', 'twk-benar'], ['tkp', 'tkp-4'], ['sjt', 'sjt-3']].map(([question_id, option]) =>
            ({ id: `ans-${question_id}`, attempt_id: 'a', question_id, selected_option_id: option, essay_answer: null, score: 0 }))
            .concat(extra.answers || []),
    });
    // Meniru mesin penilaian untuk PG biasa dan PG berbobot; SJT bernilai akademik 0.
    const scoring = { post: async (_url, { items }) => {
        const scored = items.filter(item => item.question.type !== 'essay').map(({ question, answer_id, raw_answer }) => {
            const option = question.bank_question_options.find(row => row.id === raw_answer);
            const excluded = question.metadata?.score_excluded === true;
            const score = excluded || question.type === 'sjt' ? 0
                : question.metadata?.option_scoring === 'weighted' ? option?.weight ?? 0 : option?.is_correct ? question.score_default : 0;
            return { answer_id, question_id: question.id, score, is_correct: score > 0, dimension_scores: {} };
        });
        return { items: scored, total_score: scored.reduce((sum, row) => sum + row.score, 0), max_possible_score: 10,
            scaled_score: 0, needs_manual_grading: false, dimension_scores: {} };
    } };
    return { db, row: () => db.tables.cbt_exam_attempts[0], grading: new GradingService(db, {}, scoring) };
}
const stored = row => [row.metadata.accumulated_score, row.metadata.accumulated_max_score];

test('penilaian menyimpan akumulasi, dan koreksi kunci/pembatalan soal memperbaruinya', async () => {
    const { db, row, grading } = gradedExam();
    await grading.gradeAttemptFromSavedAnswers('a');
    assert.deepEqual(stored(row()), [12, 15]);
    assert.equal(row().total_score, 90, 'nilai klasikal tetap 9 dari 10 poin akademik');
    assert.equal(row().metadata.retained, true);
    db.tables.cbt_exams[0].metadata = { voided_questions: { twk: { at: 'x', actorId: 'g', reason: 'cacat' } } };
    await grading.regradeAttempt('a');
    assert.deepEqual(stored(row()), [7, 10]);
});

test('nilai esai dari guru ikut dijumlahkan', async () => {
    const essay = { id: 'esai', type: 'essay', score_default: 10, metadata: {}, bank_question_options: [] };
    const { db, row, grading } = gradedExam({ questions: [essay],
        answers: [{ id: 'ans-esai', attempt_id: 'a', question_id: 'esai', essay_answer: 'jawaban', selected_option_id: null, score: 0, is_correct: null }] });
    await grading.gradeAttemptFromSavedAnswers('a');
    assert.equal(shared.selectedStudentScore(row(), exam), null, 'menunggu koreksi esai');
    const teacher = new TeachersService(db, { assertExamStaff: async () => {} }, {}, grading);
    await teacher.submitEssayGrades({ id: 'guru' }, 'a', { 'ans-esai': 8 });
    assert.deepEqual(stored(row()), [20, 25]);
    assert.equal(shared.selectedStudentScore(row(), exam), 20);
});

test('pengerjaan lama dihitung saat metode diaktifkan; metode lain tidak disentuh', async () => {
    const { db } = gradedExam();
    Object.assign(db.tables.cbt_exam_attempts[0], { total_score: 90 });
    for (const [id, score] of [['ans-twk', 5], ['ans-tkp', 4]]) db.tables.cbt_answers.find(row => row.id === id).score = score;
    const calls = [];
    db.raw = async (sql, ...params) => { calls.push({ sql, params }); return []; };
    await backfillAccumulatedScores(db, 'exam', 'classical,irt_1pl');
    assert.equal(calls.length, 0);
    await backfillAccumulatedScores(db, 'exam', 'classical,accumulation');
    assert.equal(calls.length, 1);
    assert.deepEqual(JSON.parse(calls[0].params[0]), [{ id: 'a', patch: { accumulated_score: 12, accumulated_max_score: 15 } }]);
    db.tables.cbt_exam_attempts[0].metadata = { accumulated_score: 12 };
    await backfillAccumulatedScores(db, 'exam', 'accumulation');
    assert.equal(calls.length, 1, 'yang sudah terisi tidak dihitung ulang');
});

test('tabel monitoring menampilkan akumulasi hanya untuk ujian yang memakainya', () => {
    const fs = require('node:fs');
    const ts = require('typescript');
    const React = require('react');
    const { renderToStaticMarkup } = require('react-dom/server');
    const { monitoringScoreModels } = require('../../web/lib/monitoring-score-models.ts');
    const source = fs.readFileSync(path.resolve(__dirname, '../../web/app/components/monitoring/MonitoringResultsTable.tsx'), 'utf8');
    const code = ts.transpileModule(source, { compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
    const loaded = { exports: {} };
    const none = () => null;
    const dependencies = {
        '@/app/components/ui/modal': { Modal: none, ModalHeader: none, ModalBody: none, ModalFooter: none },
        '@/app/components/ui/button': { Button: none },
        '@/lib/monitoring-health': { formatStudentName: name => name, getScoreColorClass: () => '' },
        '@/lib/monitoring-score-models': { monitoringScoreModels },
        '@/lib/monitoring-answer-count': { savedAnswerCount: () => 1 },
        './ParticipantRoomInfo': { ParticipantRoomInfo: none },
        '@/components/exams/PassResultBadge': { PassResultBadge: none, PassResultDetail: none, passResultSummary: none },
    };
    new Function('require', 'module', 'exports', code)(name => name.endsWith('.css') ? {} : dependencies[name] || require(name), loaded, loaded.exports);
    const render = extra => renderToStaticMarkup(React.createElement(loaded.exports.MonitoringResultsTable, {
        attempts: [{ ...attempt, profiles: { full_name: 'Peserta' }, ...extra }], hasAnyAttempts: true, onViewDetails: none }));
    assert.match(render({ uses_accumulation: true }), /Akumulasi 460\/550/);
    assert.doesNotMatch(render({}), /Akumulasi/);
});
