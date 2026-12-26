const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
require('ts-node').register({ project: path.resolve(__dirname, '../tsconfig.json'), transpileOnly: true });
const { pageFromInput, pageInView, pagesNearView } = require('../../web/lib/pdf-pages.ts');

/** Susunan halaman dengan jarak 16px, digeser sejauh `scroll`. */
const stack = (heights, scroll = 0) => { let top = 16 - scroll; return heights.map(height => { const box = { top, bottom: top + height }; top += height + 16; return box; }); };
const view = { top: 0, bottom: 700 };

test('nomor halaman dibatasi ke halaman pertama dan terakhir', () => {
    assert.equal(pageFromInput('7', 22), 7); assert.equal(pageFromInput(' 08 ', 22), 8);
    assert.equal(pageFromInput('0', 22), 1); assert.equal(pageFromInput('-4', 22), 1);
    assert.equal(pageFromInput('23', 22), 22); assert.equal(pageFromInput('9'.repeat(400), 22), 22);
});
test('isian kosong atau bukan angka bulat diabaikan', () => {
    for (const text of ['', '  ', 'abc', '3a', '2.5', '1e2', '-']) assert.equal(pageFromInput(text, 22), null, text);
    assert.equal(pageFromInput('1', 0), null);
});
test('halaman sekarang mengikuti gulir, juga pada tinggi campuran', () => {
    const heights = [1000, 500, 1000, 500];
    assert.equal(pageInView(stack(heights), view), 1);
    assert.equal(pageInView(stack(heights, 660), view), 1);
    assert.equal(pageInView(stack(heights, 700), view), 2);
    assert.equal(pageInView(stack(heights, 1300), view), 3);
    assert.equal(pageInView(stack(heights, 9000), view), 4);
    assert.equal(pageInView([], view), 1);
});
test('hanya halaman di sekitar layar yang digambar pada PDF panjang', () => {
    const heights = Array(200).fill(1000);
    assert.deepEqual(pagesNearView(stack(heights), view), { first: 1, last: 2 });
    const middle = pagesNearView(stack(heights, 1016 * 99), view);
    assert.ok(middle.first <= 100 && middle.last >= 100 && middle.last - middle.first <= 3, JSON.stringify(middle));
    assert.deepEqual(pagesNearView(stack(heights, 1e7), view), { first: 1, last: 1 });
});
