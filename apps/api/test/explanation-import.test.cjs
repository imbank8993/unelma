const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
require('ts-node').register({ project: path.resolve(__dirname, '../tsconfig.json'), transpileOnly: true });
const { load } = require('../../../tools/question-test-loader.cjs');
const { fixtureDb } = require('./fixture-db.cjs');
const { QuestionsService } = require('../src/questions/questions.service.ts');

const root = path.resolve(__dirname, '../../..');
const read = relative => fs.readFileSync(path.join(root, relative), 'utf8');
const parser = load('apps/web/lib/doc-parser.ts');

const Q1 = '11111111-1111-4111-8111-111111111111';
const Q2 = '22222222-2222-4222-8222-222222222222';
const GONE = '33333333-3333-4333-8333-333333333333';
const OTHER = '44444444-4444-4444-8444-444444444444';

function setup() {
    const db = fixtureDb({
        cbt_question_banks: [{ id: 'bank' }],
        cbt_bank_questions: [
            { id: Q1, bank_id: 'bank', revision: 3, metadata: {}, explanation_html: null },
            { id: Q2, bank_id: 'bank', revision: 1, metadata: {}, explanation_html: '<p>lama</p>', explanation_video_url: null },
            { id: GONE, bank_id: 'bank', revision: 1, metadata: { _deleted: true }, explanation_html: null },
            { id: OTHER, bank_id: 'other', revision: 1, metadata: {}, explanation_html: null },
        ],
        cbt_exam_attempts: [{ id: 'attempt', exam_id: 'exam' }],
    });
    const calls = [];
    const auth = { assertBankAccess: async (user, bankId, access) => { calls.push([bankId, access]); return 'school'; } };
    return { db, calls, service: new QuestionsService(db, auth, {}) };
}
const row = (db, id) => db.tables.cbt_bank_questions.find(q => q.id === id);

test('EXPL-01: template pembahasan terbaca: nomor, rentang, rumus, video, dan PDF', async () => {
    const buffer = fs.readFileSync(path.join(root, 'apps/web/public/template_pembahasan.docx'));
    const file = new File([buffer], 'pembahasan.docx');
    const items = await parser.parseDocxToExplanations(file);
    assert.deepEqual(items.map(item => item.numbers), [[1], [2], [3, 4]]);
    assert.match(items[0].html, /<strong>Langkah 1: <\/strong>/);
    assert.match(items[1].html, /<math|\\\(/, 'rumus Equation Word harus ikut terbaca');
    assert.equal(items[1].videoUrl, 'https://www.youtube.com/watch?v=contoh');
    assert.equal(items[2].pdfUrl, 'https://contoh.sch.id/pembahasan-3-4.pdf');
    assert.equal(items[0].videoUrl, '');
});

test('EXPL-02: impor hanya mengisi kolom pembahasan, menaikkan revisi, dan melewati yang sudah ada', async () => {
    const { db, calls, service } = setup();
    const result = await service.importExplanations({ id: 'guru' }, 'bank', [
        { questionId: Q1, html: '<p>baru</p>', videoUrl: 'https://youtu.be/x' },
        { questionId: Q2, html: '<p>ganti</p>', pdfUrl: 'https://contoh.id/a.pdf' },
        { questionId: GONE, html: '<p>x</p>' },
        { questionId: OTHER, html: '<p>x</p>' },
    ], false);
    assert.deepEqual(calls, [['bank', undefined]], 'butuh hak tulis bank, bukan izin impor soal');
    assert.equal(result.updated, 2);
    assert.deepEqual(result.missing.sort(), [GONE, OTHER].sort());
    assert.equal(row(db, Q1).explanation_html, '<p>baru</p>');
    assert.equal(row(db, Q1).explanation_video_url, 'https://youtu.be/x');
    assert.equal(row(db, Q1).revision, 4);
    assert.equal(row(db, Q2).explanation_html, '<p>lama</p>', 'tanpa timpa, pembahasan lama dipertahankan');
    assert.equal(row(db, Q2).explanation_pdf_url, 'https://contoh.id/a.pdf', 'kolom kosong tetap diisi');
    assert.equal(row(db, OTHER).explanation_html, null);
    for (const write of db.writes.filter(w => w.table === 'cbt_bank_questions')) {
        assert.deepEqual(Object.keys(write.payload).filter(key => !key.startsWith('explanation_') && key !== 'revision'), []);
    }
});

test('EXPL-03: timpa mengganti pembahasan lama; tautan non-http ditolak', async () => {
    const { db, service } = setup();
    await service.importExplanations({ id: 'guru' }, 'bank', [{ questionId: Q2, html: '<p>ganti</p>' }], true);
    assert.equal(row(db, Q2).explanation_html, '<p>ganti</p>');
    await assert.rejects(service.importExplanations({ id: 'guru' }, 'bank',
        [{ questionId: Q1, videoUrl: 'javascript:alert(1)' }], true), /http/);
    await assert.rejects(service.importExplanations({ id: 'guru' }, 'bank',
        [{ questionId: Q1, html: 'a' }, { questionId: Q1, html: 'b' }], true), /satu pembahasan/);
});

test('EXPL-04: route Next merender rumus setelah izin, modal bank soal dan template terpasang', () => {
    const route = read('apps/web/app/api/question-banks/[bankId]/explanations/route.ts');
    assert.ok(route.indexOf('explanation-permission') < route.indexOf('renderEquationsToImages(item.html'),
        'izin harus diperiksa sebelum mengunggah SVG rumus');
    assert.match(route, /rejectCrossOriginMutation/);
    const page = read('apps/web/app/components/questions/QuestionBankDetailPage.tsx');
    assert.match(page, /<ExplanationImportModal/);
    const modal = read('apps/web/app/components/questions/ExplanationImportModal.tsx');
    assert.match(modal, /questions\[number - 1\]/, 'nomor template = nomor di daftar bank soal');
    assert.match(modal, /template_pembahasan\.docx/);
});

// ── File HTML pembahasan per soal ────────────────────────────────────────────
const { explanationOf } = require('../src/students/students.service.ts');



function setupDocument() {
    const db = fixtureDb({
        cbt_question_banks: [{ id: 'bank' }],
        cbt_bank_questions: [
            { id: Q1, bank_id: 'bank', revision: 3, metadata: {}, explanation_html: '<p>teks</p>' },
            { id: GONE, bank_id: 'bank', revision: 1, metadata: { _deleted: true } },
            { id: OTHER, bank_id: 'other', revision: 1, metadata: {} },
        ],
    });
    const calls = [];
    const auth = { assertBankAccess: async (user, bankId, access) => { calls.push([bankId, access]); return 'school'; } };
    return { db, calls, service: new QuestionsService(db, auth, {}) };
}
const PAGE = '<!doctype html><html><body><h1>Pembahasan</h1><script>1</script></body></html>';

test('EXPLDOC-01: file HTML terpasang per soal tanpa menyentuh kolom lain atau revisi', async () => {
    const { db, calls, service } = setupDocument();
    const result = await service.setExplanationDocument({ id: 'guru' }, 'bank', Q1, PAGE, 'soal/1.html');
    assert.deepEqual(result, { questionId: Q1, name: 'soal_1.html', hasDocument: true });
    assert.deepEqual(calls[0], ['bank', undefined], 'butuh hak tulis bank');
    assert.equal(row(db, Q1).explanation_document_html, PAGE);
    assert.equal(row(db, Q1).explanation_html, '<p>teks</p>', 'teks pembahasan tetap');
    assert.equal(row(db, Q1).revision, 3, 'revisi tidak naik agar editor yang terbuka tidak konflik');
    for (const write of db.writes.filter(w => w.table === 'cbt_bank_questions')) {
        assert.deepEqual(Object.keys(write.payload).sort(), ['explanation_document_html', 'explanation_document_name']);
    }

    const doc = await service.getExplanationDocument({ id: 'guru' }, 'bank', Q1);
    assert.deepEqual(doc, { html: PAGE, name: 'soal_1.html' });
    assert.deepEqual(calls.at(-1), ['bank', 'read']);

    await service.setExplanationDocument({ id: 'guru' }, 'bank', Q1, null, null);
    assert.equal(row(db, Q1).explanation_document_html, null);
    assert.equal(row(db, Q1).explanation_document_name, null);
});

test('EXPLDOC-02: bukan HTML, soal terhapus, atau soal bank lain ditolak', async () => {
    const { service } = setupDocument();
    await assert.rejects(service.setExplanationDocument({ id: 'guru' }, 'bank', Q1, 'teks biasa', 'a.html'), /bukan dokumen HTML/);
    await assert.rejects(service.setExplanationDocument({ id: 'guru' }, 'bank', GONE, PAGE, 'a.html'), /tidak ditemukan/);
    await assert.rejects(service.setExplanationDocument({ id: 'guru' }, 'bank', OTHER, PAGE, 'a.html'), /tidak ditemukan/);
});

test('EXPLDOC-03: daftar bank hanya membawa tanda ada file, bukan isinya', async () => {
    const { db, service } = setupDocument();
    row(db, Q1).explanation_document_html = PAGE;
    row(db, Q1).explanation_document_name = 'a.html';
    const [question] = await service.listByBank({ id: 'guru' }, 'bank');
    assert.equal(question.has_explanation_document, true);
    assert.equal(question.explanation_document_name, 'a.html');
    assert.equal('explanation_document_html' in question, false);
});

test('EXPLDOC-04: hasil siswa menandai file HTML; isinya diambil per soal dengan aturan rilis pembahasan', () => {
    assert.deepEqual(explanationOf({}, { html: null, pdfUrl: null, videoUrl: null, documentName: 'a.html' }),
        { html: null, pdfUrl: null, videoUrl: null, documentName: 'a.html' });
    assert.equal(explanationOf({}, { html: null, pdfUrl: null, videoUrl: null, documentName: null }), null);

    const service = read('apps/api/src/students/students.service.ts');
    const method = service.slice(service.indexOf('async getExplanationDocument('));
    assert.ok(method.indexOf('readReviewableAttempt') < method.indexOf('assertAnswerKeysReleased'));
    assert.ok(method.indexOf('assertAnswerKeysReleased') < method.indexOf('explanation_document_html'),
        'isi file hanya dibaca setelah pembahasan dirilis');
    assert.match(method, /readExamQuestionVersion/, 'soal harus bagian dari ujian ini');

    const frame = read('apps/web/app/components/questions/ExplanationDocumentFrame.tsx');
    assert.match(frame, /sandbox="allow-scripts"/);
    assert.doesNotMatch(frame, /allow-same-origin/);
    assert.match(frame, /learningPreviewDocument\(html, true\)/, 'CSP bahan ajar HTML dipakai ulang');
    const page = read('apps/web/app/dashboard/siswa/results/[attemptId]/page.tsx');
    assert.match(page, /getAttemptExplanationDocument\(attemptId, answer\.question\.id\)/);
    const modal = read('apps/web/app/components/questions/ExplanationImportModal.tsx');
    assert.match(modal, /<HtmlFilesPanel/);
});
