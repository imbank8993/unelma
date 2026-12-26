const { test, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
require('ts-node').register({ project: path.resolve(__dirname, '../tsconfig.json'), transpileOnly: true });
const { clampZoom, stepZoom, zoomDisplayWidth, readZoom, saveZoom, ZOOM_MIN, ZOOM_MAX } = require('../../web/lib/learning-zoom.ts');
const { pdfRenderSize } = require('../../web/lib/pdf-render-size.ts');
const source = name => fs.readFileSync(path.resolve(__dirname, '../../web/app/components/learning', name), 'utf8');

const portrait = { width: 595, height: 842 }, landscape = { width: 842, height: 595 }, area = { width: 1200, height: 700 };
const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
const useStorage = value => Object.defineProperty(globalThis, 'localStorage', { configurable: true, value });
beforeEach(() => { const data = new Map(); useStorage({ getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) }); });
afterEach(() => { if (original) Object.defineProperty(globalThis, 'localStorage', original); else delete globalThis.localStorage; });

test('pas lebar mengisi area baca, sama seperti sebelum ada pengatur ukuran', () => {
    assert.equal(zoomDisplayWidth('width', portrait, area), 1200);
    assert.equal(zoomDisplayWidth(100, portrait, area), 1200);
});
test('pas halaman menampilkan halaman utuh, tegak maupun mendatar', () => {
    for (const page of [portrait, landscape]) for (const box of [area, { width: 340, height: 600 }]) {
        const width = zoomDisplayWidth('page', page, box);
        assert.ok(width <= box.width && width * page.height / page.width <= box.height);
        assert.ok(width >= box.width - 1 || width * page.height / page.width >= box.height - 2);
    }
});
test('pas halaman tidak meregangkan gambar yang lebih kecil dari area', () => {
    assert.equal(zoomDisplayWidth('page', { width: 200, height: 100 }, area, true), 200);
});
test('langkah ukuran naik dan turun tanpa melewati batas', () => {
    let percent = ZOOM_MIN;
    for (let i = 0; i < 30; i++) { const next = stepZoom(percent, 1); assert.ok(next >= percent); percent = next; }
    assert.equal(percent, ZOOM_MAX);
    for (let i = 0; i < 30; i++) percent = stepZoom(percent, -1);
    assert.equal(percent, ZOOM_MIN);
    assert.equal(stepZoom(37, 1), 50); assert.equal(stepZoom(37, -1), 33);
    assert.equal(stepZoom(200, 1, 50, 200), 200); assert.equal(stepZoom(50, -1, 50, 200), 50);
    assert.equal(clampZoom(9999), 300); assert.equal(clampZoom(1), 25);
});
test('pilihan ukuran tersimpan terpisah per jenis materi', () => {
    saveZoom('pdf', 150); saveZoom('image', 'width');
    assert.equal(readZoom('pdf', 'width'), 150); assert.equal(readZoom('image', 'page'), 'width'); assert.equal(readZoom('text', 100, 50, 200), 100);
    saveZoom('pdf', 'page'); assert.equal(readZoom('pdf', 'width'), 'page');
});
test('nilai tersimpan yang rusak atau penyimpanan yang tidak tersedia kembali ke bawaan', () => {
    for (const value of ['abc', '', '-5', 'NaN', 'Infinity', '0']) { localStorage.setItem('learning-zoom:pdf', value); assert.equal(readZoom('pdf', 'width'), 'width', value); }
    localStorage.setItem('learning-zoom:pdf', '5000'); assert.equal(readZoom('pdf', 'width'), 300);
    localStorage.setItem('learning-zoom:text', 'page'); assert.equal(readZoom('text', 100, 50, 200), 100);
    useStorage({ getItem() { throw new Error('ditolak'); }, setItem() { throw new Error('penuh'); } });
    assert.equal(readZoom('pdf', 'width'), 'width'); assert.doesNotThrow(() => saveZoom('pdf', 150));
});
test('ukuran terbesar di ponsel tetap di bawah batas kanvas iOS', () => {
    const size = pdfRenderSize(595, 842, zoomDisplayWidth(300, portrait, { width: 1000, height: 700 }), 3, 16_000_000);
    assert.ok(size.width * size.height < 16_777_216);
});
test('mengubah ukuran tidak memuat ulang iframe dan tidak melonggarkan sandbox', () => {
    const preview = source('MaterialPreview.tsx');
    assert.match(preview, /sandbox=\{material\.format === 'html' \? 'allow-scripts' : ''\}/);
    assert.equal(preview.match(/srcDoc=/g).length, 1);
    const frame = source('LearningZoom.tsx').split('export function ZoomFrame')[1];
    assert.doesNotMatch(frame, /key=|postMessage|contentWindow/);
    assert.equal(frame.match(/\{children\}/g).length, 1);
});
test('tombol ukuran berupa ikon, tetapi namanya tetap terbaca lewat label dan tooltip', () => {
    const controls = source('LearningZoom.tsx').split('export function ZoomControls')[1].split('export function zoomKey')[0];
    for (const name of ['Perkecil', 'Perbesar', 'Pas lebar', 'Pas halaman', 'Ukuran semula']) {
        assert.ok(controls.includes(`aria-label="${name}"`) && controls.includes(`title="${name}"`), name);
        assert.ok(!controls.includes(`>${name}<`), name);
    }
    assert.equal(controls.match(/aria-pressed=/g).length, 2);
});
