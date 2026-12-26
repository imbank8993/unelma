// Kategori materi ujian (cbt_exams.metadata.category).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
require('ts-node').register({ project: path.resolve(__dirname, '../tsconfig.json'), transpileOnly: true });
const { ExamAdminService } = require('../src/proctor/exam-admin.service.ts');
const { studentExamMetadata } = require('../src/students/student-exam-metadata.ts');

test('API menyimpan, mempertahankan, dan menghapus kategori, lalu mengirimkannya ke siswa', () => {
    const simpan = (dto, lama = {}) => ExamAdminService.prototype.buildMetadata.call({}, 'tryout', dto, lama, !Object.keys(lama).length);
    assert.equal(simpan({ category: ' Bahasa  Inggris ' }).category, 'Bahasa Inggris');
    assert.equal(simpan({}, { category: 'IPA' }).category, 'IPA');
    assert.equal(simpan({ category: '' }, { category: 'IPA' }).category, undefined);
    assert.ok(!('category' in JSON.parse(JSON.stringify(simpan({}, { is_public: true })))));
    assert.deepEqual(studentExamMetadata({ category: 'IPA', rahasia: 1 }), { category: 'IPA' });
});
