/**
 * Membuat apps/web/public/template_pembahasan.docx — template impor pembahasan
 * per soal (terpisah dari template soal). Dibaca parseDocxToExplanations di
 * apps/web/lib/doc-parser.ts: tabel berkolom No | Pembahasan | Video | PDF.
 *
 *   node tools/generate-explanation-template.cjs
 */
const {
    AlignmentType, BorderStyle, Document, Math: OMath, MathFraction, MathRun, Packer,
    PageOrientation, Paragraph, ShadingType, Table, TableCell, TableRow, TextRun, VerticalAlign, WidthType,
} = require('docx');
const fs = require('fs');
const path = require('path');

const OUT = path.join(__dirname, '..', 'apps', 'web', 'public', 'template_pembahasan.docx');
const FONT = 'Calibri';
const BORDER = { style: BorderStyle.SINGLE, size: 4, color: 'BBBBBB' };
const BORDERS = { top: BORDER, bottom: BORDER, left: BORDER, right: BORDER };
const WIDTHS = [900, 6200, 2400, 2400];

const run = (text, opts = {}) => new TextRun({ text, font: FONT, size: 20, ...opts });
const para = (children, opts = {}) => new Paragraph({ spacing: { after: 60 }, ...opts, children: Array.isArray(children) ? children : [children] });

function header(text, width) {
    return new TableCell({
        width: { size: width, type: WidthType.DXA },
        shading: { type: ShadingType.SOLID, color: '1E3A5F' },
        verticalAlign: VerticalAlign.CENTER,
        borders: BORDERS,
        children: [para(run(text, { bold: true, color: 'FFFFFF' }), { alignment: AlignmentType.CENTER })],
    });
}

function cell(paragraphs, width, align = AlignmentType.LEFT) {
    return new TableCell({
        width: { size: width, type: WidthType.DXA },
        verticalAlign: VerticalAlign.TOP,
        borders: BORDERS,
        children: paragraphs.map(p => typeof p === 'string' ? para(run(p), { alignment: align }) : p),
    });
}

const row = (no, explanation, video = '', pdf = '') => new TableRow({
    children: [
        cell([no], WIDTHS[0], AlignmentType.CENTER),
        cell(explanation, WIDTHS[1]),
        cell([video], WIDTHS[2]),
        cell([pdf], WIDTHS[3]),
    ],
});

const table = new Table({
    width: { size: WIDTHS.reduce((a, b) => a + b, 0), type: WidthType.DXA },
    columnWidths: WIDTHS,
    rows: [
        new TableRow({ tableHeader: true, children: ['No', 'Pembahasan', 'Video (URL)', 'PDF (URL)'].map((text, i) => header(text, WIDTHS[i])) }),
        row('1', [
            para([run('Langkah 1: ', { bold: true }), run('kerjakan perkalian lebih dulu, 3 × 4 = 12.')]),
            para([run('Langkah 2: ', { bold: true }), run('jumlahkan, 2 + 12 = 14.')]),
            para([run('Jawaban: '), run('C (14)', { bold: true })]),
        ]),
        row('2', [
            para(run('Rumus Equation Word ikut terbaca, misalnya:')),
            para(new OMath({ children: [new MathRun('x = '), new MathFraction({ numerator: [new MathRun('a + b')], denominator: [new MathRun('2')] })] })),
            para(run('Gambar dan tabel juga boleh disisipkan di sel ini.', { italics: true })),
        ], 'https://www.youtube.com/watch?v=contoh'),
        row('3-4', [
            para(run('Satu pembahasan untuk beberapa soal: tulis nomornya 3-4 atau 3, 4.')),
        ], '', 'https://contoh.sch.id/pembahasan-3-4.pdf'),
        row('', [para(run(''))]),
    ],
});

const note = text => para(run(text, { size: 18, color: '475569' }));

const doc = new Document({
    creator: 'UNELMA CBT',
    title: 'Template Pembahasan Soal',
    sections: [{
        properties: { page: { size: { orientation: PageOrientation.LANDSCAPE } } },
        children: [
            para(run('TEMPLATE PEMBAHASAN SOAL', { bold: true, size: 28, color: '1E3A5F' })),
            note('• Kolom No = nomor soal pada daftar bank soal (soal pertama = 1). Satu baris boleh untuk beberapa nomor: 3-5 atau 3, 4, 5.'),
            note('• Tulis pembahasan seperti menulis soal: teks tebal/miring, daftar, gambar, tabel, dan rumus Equation Word akan ikut terbaca.'),
            note('• Kolom Video dan PDF opsional, isi dengan tautan lengkap (https://...). Kosongkan bila tidak ada.'),
            note('• Hapus baris contoh lalu tambah baris sesuai kebutuhan. Jangan ubah judul kolom.'),
            para(run('')),
            table,
        ],
    }],
});

Packer.toBuffer(doc).then(buffer => {
    fs.writeFileSync(OUT, buffer);
    console.log('Wrote', OUT, buffer.length, 'bytes');
});
