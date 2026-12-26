const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
require('ts-node').register({ project: path.resolve(__dirname, '../../web/tsconfig.json'), transpileOnly: true, compilerOptions: { module: 'CommonJS', moduleResolution: 'node' } });
require('tsconfig-paths').register({ baseUrl: path.resolve(__dirname, '../../web'), paths: { '@/*': ['*'] } });
const { mergeCategories, matchCategory } = require('../../web/lib/material-categories.ts');
const { examTopic, groupExamsByTopic, isUrgentExam, DASHBOARD_EXAM_LIMIT } = require('../../web/lib/exam-topics.ts');

const now = Date.parse('2026-12-26T08:00:00Z'), at = hours => new Date(now + hours * 3_600_000).toISOString();
const exam = (title, extra = {}) => ({ id: title, title, is_published: true, isCompleted: false, metadata: { is_public: true, programs: ['umum'] }, ...extra });
const shape = groups => groups.map(group => [group.topic, group.exams.map(item => item.title)]);
const topicOf = (title, metadata) => examTopic({ title, metadata });

test('materi dan nomor paket dibaca dari judul', () => {
    assert.deepEqual(topicOf('Paket 1 - Bahasa Inggris'), { topic: 'Bahasa Inggris', number: 1 });
    assert.deepEqual(topicOf('  PAKET 10 –  Bahasa   Inggris '), { topic: 'Bahasa Inggris', number: 10 });
    assert.deepEqual(topicOf('Bahasa Inggris (Paket 3)'), { topic: 'Bahasa Inggris', number: 3 });
    assert.deepEqual(topicOf('Paket 12 - CPNS - TIU'), { topic: 'CPNS - TIU', number: 12 });
    assert.deepEqual(topicOf('Paket 4'), { topic: 'Lainnya', number: 4 });
    assert.deepEqual(topicOf('Ulangan Harian Matematika'), { topic: 'Lainnya', number: null });
    assert.deepEqual(topicOf('Paketan Soal IPA'), { topic: 'Lainnya', number: null });
});
test('judul tanpa pola ikut programnya; simulasi SKD di bawah CPNS', () => {
    assert.equal(topicOf('Simulasi SKD CPNS 1').topic, 'CPNS');
    assert.equal(topicOf('Tryout Nasional', { programs: ['utbk'] }).topic, 'UTBK-SNBT');
    assert.equal(topicOf('Tryout Nasional', { programs: ['utbk', 'cpns'] }).topic, 'Lainnya');
});
test('paket semateri berkumpul dan diurutkan menurut angka', () => {
    const list = ['Paket 10 - IPA', 'Uji Coba', 'Paket 2 - Bahasa Inggris', 'Paket 2 - IPA', 'Paket 1 - bahasa  inggris', 'Paket 1 - IPA'].map(title => exam(title));
    const copy = [...list];
    assert.deepEqual(shape(groupExamsByTopic(list, now)), [
        ['bahasa inggris', ['Paket 1 - bahasa  inggris', 'Paket 2 - Bahasa Inggris']],
        ['IPA', ['Paket 1 - IPA', 'Paket 2 - IPA', 'Paket 10 - IPA']], ['Lainnya', ['Uji Coba']]]);
    assert.deepEqual(list, copy, 'masukan tidak boleh berubah');
});
test('halaman depan dibatasi dan ujian mendesak tidak tersembunyi', () => {
    const list = [...Array.from({ length: 10 }, (_, i) => exam(`Paket ${i + 1} - A`)),
        exam('Paket 9 - Z', { isInProgress: true }), exam('Paket 1 - Y', { start_time: at(-1), end_time: at(1) }),
        exam('Paket 1 - X', { start_time: at(3), end_time: at(5) }), exam('Ulangan Kelas', { metadata: {} }),
        exam('Paket 1 - W', { start_time: at(96), end_time: at(98) })];
    const shown = groupExamsByTopic(list, now, DASHBOARD_EXAM_LIMIT).flatMap(group => group.exams);
    assert.equal(DASHBOARD_EXAM_LIMIT, 5);
    assert.deepEqual(shown.map(item => item.title), ['Paket 9 - Z', 'Paket 1 - Y', 'Ulangan Kelas', 'Paket 1 - A', 'Paket 2 - A']);
    assert.deepEqual(shown.map(item => isUrgentExam(item, now)), [true, true, false, false, false]);
});
test('pemulihan proktor didahulukan dan paket yang sudah selesai paling akhir', () => {
    const list = [exam('Paket 1 - A', { isCompleted: true, canRetake: true }), exam('Paket 2 - B'), exam('Paket 3 - C', { end_time: at(-2), recoveryUntil: at(1) })];
    assert.deepEqual(groupExamsByTopic(list, now).map(group => group.topic), ['C', 'B', 'A']);
    assert.deepEqual(groupExamsByTopic([], now), []);
});
test('daftar lengkap tidak kehilangan paket dan halaman memakai aturan yang sama', () => {
    const list = Array.from({ length: 40 }, (_, i) => exam(`Paket ${i % 7 + 1} - Materi ${i % 6}`, { id: String(i) }));
    assert.equal(new Set(groupExamsByTopic(list, now).flatMap(group => group.exams)).size, 40);
    const read = file => fs.readFileSync(path.resolve(__dirname, '../../web/app/dashboard/siswa', file), 'utf8');
    const home = read('page.tsx');
    assert.match(home, /Lihat selengkapnya/); assert.doesNotMatch(home, /Lihat agenda/);
    assert.match(home, /scheduleHidden \? Infinity : DASHBOARD_EXAM_LIMIT/, 'paket tetap terjangkau bila halaman Jadwal disembunyikan Admin');
    assert.equal(read('schedule/page.tsx').match(/<ExamTopicGroups /g).length, 3);
});
test('ujian yang belum mulai diurutkan paling akhir menurut waktu dan tidak dianggap mendesak', () => {
    const list = [exam('Paket 1 - W', { start_time: at(96), end_time: at(98) }), exam('Paket 2 - W', { start_time: at(3), end_time: at(5) }), exam('Paket 3 - B')];
    assert.deepEqual(shape(groupExamsByTopic(list, now)), [['B', ['Paket 3 - B']], ['W', ['Paket 2 - W', 'Paket 1 - W']]]);
    assert.ok(!list.some(item => isUrgentExam(item, now)));
    // Begitu waktunya tiba, ujian yang sama menjadi yang terdepan.
    assert.equal(groupExamsByTopic(list, now + 4 * 3_600_000)[0].exams[0].title, 'Paket 2 - W');
    const home = fs.readFileSync(path.resolve(__dirname, '../../web/app/dashboard/siswa/page.tsx'), 'utf8');
    assert.match(home, /const frontExams = scheduleHidden \? visibleExams : visibleExams\.filter\(exam => !upcomingExams\.includes\(exam\)\)/);
});
test('kategori ujian didahulukan dari judul; ujian lama tanpa kategori tetap dari judul', () => {
    const kategori = category => ({ metadata: { is_public: true, programs: ['cpns'], category } });
    assert.deepEqual(topicOf('Paket 3 - Bhs Inggris', { category: ' Bahasa  Inggris ' }), { topic: 'Bahasa Inggris', number: 3 });
    assert.deepEqual(topicOf('Ulangan Bab 1', { category: 'IPA' }), { topic: 'IPA', number: null });
    assert.equal(topicOf('Paket 3 - Kimia', { category: '' }).topic, 'Kimia');
    assert.deepEqual(shape(groupExamsByTopic([exam('Paket 2 - Eng', kategori('bahasa inggris')), exam('Paket 1 - Bahasa Inggris')], now)),
        [['Bahasa Inggris', ['Paket 1 - Bahasa Inggris', 'Paket 2 - Eng']]]);
});
test('daftar kategori tidak menggandakan penulisan yang sama', () => {
    const list = mergeCategories(['IPA', 'Bahasa Inggris'], ['ipa', null, '', 'bahasa-inggris', 'Matematika']);
    assert.deepEqual(list, ['Bahasa Inggris', 'IPA', 'Matematika']);
    assert.equal(matchCategory(' ipa ', list), 'IPA'); assert.equal(matchCategory('Fisika  Dasar', list), 'Fisika Dasar'); assert.equal(matchCategory('', list), '');
});
