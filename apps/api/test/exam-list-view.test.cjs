const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
require('ts-node').register({ project: path.resolve(__dirname, '../../web/tsconfig.json'), transpileOnly: true, compilerOptions: { module: 'CommonJS', moduleResolution: 'node' } });
require('tsconfig-paths').register({ baseUrl: path.resolve(__dirname, '../../web'), paths: { '@/*': ['*'] } });

const web = path.resolve(__dirname, '../../web');
const { examCategory, examCategoryOptions, matchesCategory, ALL_CATEGORIES, NO_CATEGORY } = require('../../web/lib/exam-category-filter.ts');
const exam = (title, category) => ({ title, metadata: category ? { category } : {} });
const exams = [exam('Paket 2 - IPA'), exam('Latihan bebas'), exam('Ujian A', 'ipa'), exam('Paket 1 - Bahasa Inggris'), exam('Paket 9 - IPA', 'Fisika')];

test('the chosen category wins, old exams fall back to their title, the rest have none', () => {
    assert.deepEqual(exams.map(item => examCategory(item).name), ['IPA', 'Tanpa kategori', 'ipa', 'Bahasa Inggris', 'Fisika']);
    assert.deepEqual(exams.map(item => examCategory(item).fromTitle), [true, false, false, true, false]);
    assert.equal(examCategory({ title: 'Tanpa metadata', metadata: null }).value, NO_CATEGORY);
});

test('menu counts equal what the filter shows; spelling variants share one entry; no category comes last', () => {
    const options = examCategoryOptions(exams, exams, ALL_CATEGORIES);
    assert.deepEqual(options.map(option => option.label), ['Semua Kategori', 'Bahasa Inggris (1)', 'Fisika (1)', 'ipa (2)', 'Tanpa kategori (1)']);
    for (const { value, label } of options.slice(1)) assert.equal(exams.filter(item => matchesCategory(item, value)).length, Number(label.match(/\((\d+)\)$/)[1]), label);
    assert.equal(exams.every(item => matchesCategory(item, ALL_CATEGORIES)), true);
});

test('the selected category stays in the menu when other filters leave it empty', () => {
    const selected = examCategory(exams[3]).value;
    assert.deepEqual(examCategoryOptions(exams, [exams[0]], selected).map(option => option.label), ['Semua Kategori', 'Bahasa Inggris (0)', 'ipa (1)']);
});

test('admin and proctor pages filter by category next to the existing filters', () => {
    for (const role of ['admin', 'proktor']) {
        const page = fs.readFileSync(path.join(web, `app/dashboard/${role}/exams/page.tsx`), 'utf8');
        assert.match(page, /if \(!matchesCategory\(e, category\)\) return false;/);
        assert.match(page, /label="Jenis Ujian"[\s\S]*label="Kategori Materi"[\s\S]*label="Urutkan"/);
    }
});
