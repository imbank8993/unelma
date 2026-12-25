const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
require('ts-node').register({ project: path.resolve(__dirname, '../../web/tsconfig.json'), transpileOnly: true, compilerOptions: { module: 'CommonJS', moduleResolution: 'node' } });

// WEB_DIR memungkinkan tes yang sama dijalankan pada versi halaman lain.
const web = process.env.WEB_DIR || path.resolve(__dirname, '../../web');
const helper = require('../../web/lib/essay-grades.ts');
const outcomes = require('../../web/lib/answer-stats.ts');

const essay = (id, score, is_correct, essay_answer = 'jawaban') => ({
    id, score, is_correct, essay_answer, is_answered: essay_answer !== null, question_id: 'q' + id,
    bank_questions: { id: 'q' + id, type: 'essay', question_text: 'Soal ' + id, score_default: 10, bank_question_options: [] },
});

/** Jalankan halaman sungguhan dengan React tiruan: muat data, ubah isian, lalu simpan. */
async function openPage(file, answers) {
    const code = ts.transpileModule(fs.readFileSync(path.join(web, 'app/dashboard', file), 'utf8'),
        { compilerOptions: { jsx: ts.JsxEmit.React, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
    const state = []; let cursor = 0; const effects = []; const sent = []; const messages = [];
    const useState = initial => {
        const i = cursor++; if (!(i in state)) state[i] = typeof initial === 'function' ? initial() : initial;
        return [state[i], next => { state[i] = typeof next === 'function' ? next(state[i]) : next; }];
    };
    const attempt = { id: 'a1', status: 'submitted', needs_manual_grading: true, total_score: 0, metadata: {}, profiles: { full_name: 'Siswa' }, exams: { title: 'Ujian', scoring_type: 'classical' } };
    const stub = new Proxy(() => '', { get: (_, key) => key === Symbol.toPrimitive ? () => '' : stub, apply: () => '' });
    const modules = {
        react: { useState, useEffect: run => effects.push(run), useMemo: run => run(), useCallback: run => run, useRef: v => ({ current: v }) },
        'next/navigation': { useParams: () => ({ attemptId: 'a1' }), useRouter: () => ({ push() {}, back() {} }) },
        '@/lib/useMemoryState': { useMemoryState: (_key, initial) => useState(initial) },
        '@/lib/confirm-dialog': { confirmDialog: async () => true, alertDialog: async m => { messages.push(m.text); }, notify: async m => { messages.push(m); } },
        '@/lib/api/teachers': {
            submitEssayGrades: async (_id, grades) => { sent.push(grades); return { success: true, totalScore: 0 }; },
            getAttemptDetailsForGrading: async () => ({ attempt, essayAnswers: answers }),
            parseEssaySubmission: value => ({ text: String(value ?? ''), fileUrls: [], videoUrl: '', topicId: '' }),
        },
        '@/lib/answer-stats': outcomes, '@/lib/essay-grades': helper,
    };
    const details = async () => ({ attempt, answers, securityLogs: [], canManage: true });
    const React = { Fragment: 'fragment', createElement: (type, props, ...children) => ({ type, props: props || {}, children }) };
    const mod = { exports: {} };
    const fallback = new Proxy({}, { get: (_, key) => key === 'getAttemptFullDetailsAction' ? details
        : key === 'matchesQuestionSearch' ? () => true : key === 'formatStudentName' ? v => v
        : key === 'motion' ? new Proxy({}, { get: (_t, tag) => tag }) : /^[A-Z]/.test(String(key)) ? String(key) : stub });
    new Function('require', 'module', 'exports', 'React', code)(id => modules[id] || fallback, mod, mod.exports, React);
    const render = () => { cursor = 0; effects.length = 0; return mod.exports.default(); };
    const find = (node, match, out = []) => {
        if (Array.isArray(node)) node.forEach(item => find(item, match, out));
        else if (node && typeof node === 'object') { if (match(node)) out.push(node); find(node.children, match, out); }
        return out;
    };
    render(); effects.slice().forEach(run => run()); await new Promise(setImmediate);
    const inputs = () => find(render(), n => n.type === 'input' && n.props.type === 'number');
    return {
        sent, messages, values: () => inputs().map(n => n.props.value),
        type: (index, value) => inputs()[index].props.onChange({ target: { value } }),
        save: async () => { const button = find(render(), n => n.type === 'button' && /handleSave/.test(n.props.onClick?.name || ''))[0]; await button.props.onClick(); },
    };
}

const monitoring = ['proktor', 'guru', 'admin'].map(role => `${role}/monitoring/[attemptId]/page.tsx`);
const grading = 'guru/grading/[attemptId]/page.tsx';
const reviewer = 'guru/grading/assignment/[attemptId]/page.tsx';

for (const file of [...monitoring, grading]) {
    test(`${file}: esai kosong tidak terkirim sebagai 0`, async () => {
        const page = await openPage(file, [essay('1', 0, null), essay('2', 0, null)]);
        assert.deepEqual(page.values(), ['', '']);
        page.type(0, '8'); await page.save();
        assert.deepEqual(page.sent, [{ 1: 8 }]);
    });
    test(`${file}: 0 yang diketik terkirim; nilai lama tetap tampil`, async () => {
        const page = await openPage(file, [essay('1', 8, true), essay('2', 0, null)]);
        assert.deepEqual(page.values(), [8, '']);
        page.type(1, '0'); await page.save();
        assert.deepEqual(page.sent, [{ 1: 8, 2: 0 }]);
        const reopened = await openPage(file, [essay('1', 8, true), essay('2', 0, false)]);
        assert.deepEqual(reopened.values(), [8, 0]);
    });
    test(`${file}: mengosongkan nilai tersimpan ditolak dan tidak mengirim apa pun`, async () => {
        const page = await openPage(file, [essay('1', 8, true), essay('2', 5, true)]);
        page.type(0, ''); await page.save();
        assert.deepEqual(page.sent, []);
        assert.match(page.messages.join(' '), /tidak bisa dikosongkan/);
    });
}

test(`${reviewer}: hanya esai yang diisi yang terkirim`, async () => {
    const page = await openPage(reviewer, [essay('1', 0, null), essay('2', 0, null)]);
    assert.deepEqual(page.values(), ['']);
    page.type(0, '8'); await page.save();
    assert.deepEqual(page.sent, [{ 1: 8 }]);
});

test('halaman guru: esai yang tidak dijawab siswa tetap bernilai 0 seperti sebelumnya', async () => {
    const page = await openPage(grading, [essay('1', 0, null), essay('2', 0, null, null)]);
    page.type(0, '8'); await page.save();
    assert.deepEqual(page.sent, [{ 1: 8, 2: 0 }]);
});

test('semua kolom kosong: tidak ada yang dikirim', async () => {
    const page = await openPage(monitoring[0], [essay('1', 0, null)]);
    await page.save();
    assert.deepEqual(page.sent, []);
    assert.match(page.messages.join(' '), /setidaknya satu/);
});
