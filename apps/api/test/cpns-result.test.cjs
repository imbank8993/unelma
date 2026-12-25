const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
require('ts-node').register({ project: path.resolve(__dirname, '../tsconfig.json'), transpileOnly: true, compilerOptions: { jsx: 'react-jsx' } });
const { fixtureDb } = require('./fixture-db.cjs');
const { DEFAULT_EXAM_TYPE_CATALOG, examTypeRuleSnapshot } = require('../src/common/exam-type-catalog.ts');
const { cpnsRecognition, evaluateCpns } = require('../src/common/cpns-result.ts');
const { StudentsService } = require('../src/students/students.service.ts');
const { StudentAnalyticsService } = require('../src/analytics/student-analytics.service.ts');
const { dashboardResultScore, dashboardScoreSummaries } = require('../../web/lib/student-dashboard-score.ts');

const RULE = examTypeRuleSnapshot(DEFAULT_EXAM_TYPE_CATALOG.types.find(type => type.code === 'skd_cpns'));
const SKD = { exam_type: 'skd_cpns', title: 'Simulasi', scoring_type: 'classical', metadata: { exam_type_rule: RULE } };
const TIU = { exam_type: 'tryout', title: 'Paket 12 - CPNS - TIU', scoring_type: 'classical', metadata: {} };
const DONE = { id: 'a', status: 'submitted', total_score: 50, needs_manual_grading: false };

/** `earned` poin dibagi ke `count` soal bertopik `topic`, masing-masing maksimum `each`. */
function part(topic, count, earned, each = 5, prefix = topic || 'x') {
    const questions = Array.from({ length: count }, (_, i) => ({ id: `${prefix}-${i}`, type: 'mcq', topic, score_default: each, metadata: {} }));
    let left = earned;
    return { questions, answers: questions.map(q => { const score = Math.min(each, left); left -= score; return { question_id: q.id, score, is_correct: score === each }; }) };
}
const join = (...parts) => ({ questions: parts.flatMap(p => p.questions), answers: parts.flatMap(p => p.answers) });
const run = (exam, data, attempt = DONE) => evaluateCpns(exam, attempt, data.questions, data.answers);

test('CPNS dikenali dari jenis ujian, lalu judul, lalu label program; seleksi lain tidak', () => {
    const by = (title, extra = {}) => cpnsRecognition({ exam_type: 'tryout', title, scoring_type: 'classical', metadata: {}, ...extra });
    assert.equal(cpnsRecognition(SKD), 'type');
    for (const title of ['Paket 12 - CPNS - TIU', 'Tryout SKD #3', 'cpns 2026']) assert.equal(by(title), 'title', title);
    for (const title of ['SKB CPNS Guru', 'PPPK dan CPNS', 'SKD Kedinasan', 'SKDR Matematika', 'Ulangan TIU', 'Matematika', null]) assert.equal(by(title), null, String(title));
    assert.equal(by('Paket 1', { metadata: { programs: ['cpns'] } }), 'program');
    assert.equal(by('Paket 1', { metadata: { programs: ['cpns', 'pppk'] } }), null);
    assert.equal(by('CPNS TIU', { exam_type: 'assignment' }), null);
    assert.equal(by('CPNS TIU', { scoring_type: 'classical,irt_2pl' }), null);
    assert.equal(by('CPNS TIU', { metadata: { exam_type_rule: { ...RULE, code: 'tryout', pass_rule: { mode: 'kkm', kkm: 70 } } } }), null);
});

test('Paket 12 TIU 35 soal, 8 benar: 40/175, belum lulus, kurang 40', () => {
    const result = run(TIU, part(null, 35, 40));
    assert.deepEqual([result.score, result.max_score, result.status], [40, 175, null]);
    assert.equal(result.subtests.length, 1);
    const [tiu] = result.subtests;
    assert.deepEqual([tiu.key, tiu.passing_grade, tiu.status, tiu.shortfall, tiu.question_count], ['tiu', 80, 'failed', 40, 35]);
    assert.deepEqual(result.rules.map(r => [r.label, r.passing_grade]), [['TWK', 65], ['TIU', 80], ['TKP', 166]]);
});

test('tepat di batas passing grade', () => {
    for (const [topic, count, limit] of [['TWK', 30, 65], ['TIU', 35, 80], ['TKP', 45, 166]]) {
        for (const [earned, status, shortfall] of [[limit - 1, 'failed', 1], [limit, 'passed', null], [limit + 1, 'passed', null]]) {
            const [row] = run({ ...TIU, title: 'CPNS' }, part(topic, count, earned)).subtests;
            assert.deepEqual([row.score, row.status, row.shortfall], [earned, status, shortfall], `${topic} ${earned}`);
        }
    }
});

test('SKD lengkap lulus hanya bila ketiga subtes lulus', () => {
    const full = (twk, tiu, tkp) => run(SKD, join(part('TWK - Pancasila', 30, twk), part('TIU', 35, tiu), part('TKP', 45, tkp)));
    const pass = full(65, 80, 166);
    assert.deepEqual([pass.status, pass.score, pass.max_score], ['passed', 311, 550]);
    assert.deepEqual(pass.subtests.map(s => s.status), ['passed', 'passed', 'passed']);
    const high = full(150, 175, 165);
    assert.deepEqual([high.status, high.subtests[2].status, high.subtests[2].shortfall], ['failed', 'failed', 1]);
});

test('paket pendek atau skor soal tidak standar tidak pernah merah', () => {
    assert.deepEqual(run(TIU, part(null, 10, 40)).subtests.map(s => [s.status, s.shortfall]), [['incomparable', null]]);
    assert.equal(run(TIU, part(null, 35, 8, 1)).subtests[0].status, 'incomparable');
    assert.equal(run(TIU, part(null, 20, 85)).subtests[0].status, 'passed');
    assert.equal(run(TIU, part(null, 100, 85)).subtests[0].status, 'incomparable');
    const mixed = run(SKD, join(part('TWK', 30, 150), part('TIU', 35, 175), part('TKP', 10, 50)));
    assert.equal(mixed.status, 'incomparable');
});

test('subtes tidak ditebak: total tampil tanpa status PG', () => {
    const unclear = run({ ...TIU, title: 'Tryout CPNS' }, join(part('TIU', 5, 25), part('Aljabar', 5, 10)));
    assert.deepEqual([unclear.score, unclear.max_score, unclear.subtests, unclear.status], [35, 50, [], null]);
    // Kategori soal bertentangan dengan judul.
    assert.deepEqual(run(TIU, join(part('TWK', 5, 25), part(null, 5, 0))).subtests, []);
    // Kategori soal menang atas judul.
    assert.equal(run(TIU, part('Tes Wawasan Kebangsaan', 30, 70)).subtests[0].key, 'twk');
    // Hanya berlabel program CPNS: tanpa subtes yang jelas, tampilannya tidak diubah.
    const program = { ...TIU, title: 'Paket 1', metadata: { programs: ['cpns'] } };
    assert.equal(run(program, part('Aljabar', 5, 10)), null);
    assert.equal(run(program, part('TIU', 35, 80)).subtests[0].status, 'passed');
});

test('soal dibatalkan tidak dihitung; nilai yang menunggu tidak membocorkan skor', () => {
    const data = part('TIU', 36, 80);
    data.questions[35].metadata = { score_excluded: true };
    data.answers[35].score = 5;
    assert.deepEqual([run(TIU, data).score, run(TIU, data).max_score], [80, 175]);
    for (const attempt of [{ ...DONE, total_score: null }, { ...DONE, needs_manual_grading: true }]) {
        const result = run(SKD, join(part('TWK', 30, 65), part('TIU', 35, 80), part('TKP', 45, 166)), attempt);
        assert.deepEqual([result.score, result.status, result.subtests.map(s => s.score)], [null, 'pending', [null, null, null]]);
    }
});

function setup(exam, data, attempt = {}) {
    const row = { ...DONE, user_id: 's', exam_id: 'e', total_score: 22.857142857142858, started_at: '2026-12-01T00:00:00Z', finished_at: '2026-12-01T01:00:00Z',
        metadata: {}, ...attempt, exams: { id: 'e', organization_id: 'o', show_results: true, end_time: null, ...exam, metadata: { show_answer_keys: true, ...exam.metadata } } };
    return fixtureDb({ cbt_exam_attempts: [row], cbt_exams: [row.exams],
        cbt_organization_members: [{ organization_id: 'o', user_id: 's', is_active: true }],
        cbt_exam_question_snapshots: data.questions.map((q, i) => ({ exam_id: 'e', order_number: i, question_snapshot: { ...q, bank_question_options: [] } })),
        cbt_answers: data.answers.map((a, i) => ({ id: `j${i}`, attempt_id: 'a', selected_option_id: `o${i}`, ...a })) });
}

test('ujian lama Klasikal: daftar, detail, beranda, dan analisis menampilkan angka yang sama tanpa menulis database', async () => {
    const db = setup(TIU, part(null, 35, 40));
    const [listed] = await new StudentsService(db).listResults({ id: 's' });
    const detail = await new StudentsService(db).getAttemptDetails({ id: 's' }, 'a');
    const analytics = await new StudentAnalyticsService(db).overview({ id: 's' });
    for (const row of [listed, detail.attempt]) {
        assert.deepEqual([row.display_score, row.score_max, row.score_type, row.total_score], [40, 175, 'accumulation', null]);
        assert.equal(row.cpns_result.subtests[0].shortfall, 40);
    }
    assert.equal(dashboardResultScore(listed), 40);
    assert.equal(dashboardScoreSummaries([listed])[0].type, 'accumulation');
    assert.deepEqual([analytics.overview.scoreType, analytics.overview.averageScore], ['accumulation', 40]);
    assert.equal(db.writes.length, 0);
});

test('nilai disembunyikan: skor, subtes, dan status PG tidak dikirim', async () => {
    const db = setup({ ...TIU, show_results: false }, part(null, 35, 100));
    const [listed] = await new StudentsService(db).listResults({ id: 's' });
    assert.deepEqual([listed.display_score, listed.score_max ?? null, listed.cpns_result, listed.pass_result], [null, null, null, null]);
    await assert.rejects(new StudentsService(db).getAttemptDetails({ id: 's' }, 'a'));
});

test('jenis SKD resmi hanya mengirim satu status; TKP berbobot tidak dihitung benar/salah', async () => {
    const db = setup(SKD, join(part('TWK', 30, 65), part('TIU', 35, 80), part('TKP', 45, 166)));
    const detail = await new StudentsService(db).getAttemptDetails({ id: 's' }, 'a');
    assert.equal(detail.attempt.pass_result, null);
    assert.equal(detail.attempt.cpns_result.status, 'passed');
    assert.equal(detail.answers.filter(a => a.pointsOnly).length, 45);
    assert.deepEqual(detail.topicAnalysis.topics.map(t => t.name).sort(), ['TIU', 'TWK']);
    assert.equal((await new StudentsService(db).listResults({ id: 's' }))[0].pass_result, null);
    db.tables.cbt_exam_question_snapshots.forEach(row => { row.question_snapshot.difficulty = 'easy'; });
    const analytics = await new StudentAnalyticsService(db).overview({ id: 's' });
    assert.equal(analytics.difficultyPerformance.find(row => row.totalQuestions).totalQuestions, 65);
});

test('ujian lain tidak berubah', async () => {
    const db = setup({ ...TIU, title: 'Ulangan Matematika' }, part('Aljabar', 35, 40));
    const [listed] = await new StudentsService(db).listResults({ id: 's' });
    assert.deepEqual([listed.display_score, listed.score_type, listed.cpns_result], [22.857142857142858, 'classical', null]);
    const kkm = { exam_type: 'to', title: 'Tryout', scoring_type: 'classical', metadata: { exam_type_rule: { ...RULE, code: 'to', score_mode: 'scaled', pass_rule: { mode: 'kkm', kkm: 20 } } } };
    const [other] = await new StudentsService(setup(kkm, part('Aljabar', 35, 40))).listResults({ id: 's' });
    assert.deepEqual([other.pass_result.status, other.cpns_result], ['passed', null]);
});

test('kartu PG menulis status sebagai teks dan ikon, bukan hanya warna', () => {
    const fs = require('node:fs'), ts = require('typescript'), React = require('react');
    const { renderToStaticMarkup } = require('react-dom/server');
    const source = fs.readFileSync(path.resolve(__dirname, '../../web/components/exams/PassResultBadge.tsx'), 'utf8');
    const code = ts.transpileModule(source, { compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
    const loaded = { exports: {} };
    new Function('module', 'exports', 'require', code)(loaded, loaded.exports, name => name === '@/lib/exam-type-catalog'
        ? require('../../web/lib/exam-type-catalog.ts') : name === 'lucide-react' ? new Proxy({}, { get: () => () => React.createElement('svg') }) : require(name));
    const html = result => renderToStaticMarkup(React.createElement(loaded.exports.CpnsResultDetail, { result }));
    const failed = html(run(TIU, part(null, 35, 40)));
    assert.match(failed, /<svg><\/svg>Belum lulus PG, kurang 40 poin/);
    assert.match(failed, /<p class="[^"]*text-\[10px\][^"]*">\* Passing grade formasi umum: TWK 65, TIU 80, TKP 166\./);
    assert.match(html(run(TIU, part(null, 35, 80))), /emerald[^>]*><svg><\/svg>Lulus PG/);
    const short = html(run(TIU, part(null, 10, 10)));
    assert.match(short, /status PG tidak dapat dibandingkan/);
    assert.doesNotMatch(short, /red-|Belum lulus/);
});
