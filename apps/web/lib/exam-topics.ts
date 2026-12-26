import type { StudentScheduledExam } from './api/students';
import { examProgramsOf, learningProgramLabel } from './learning-catalog';
import { categoryKey, cleanCategory } from './material-categories';
import { recoveryActive, scheduleState } from './student-schedule';

/** Jumlah paket terbanyak di halaman depan siswa; sisanya ada di halaman Jadwal. */
export const DASHBOARD_EXAM_LIMIT = 5;
export const OTHER_TOPIC = 'Lainnya';

/** Kategori yang dipilih pembuat ujian; tanpa itu, materi dan nomor paket dibaca dari judul: "Paket 2 - Bahasa Inggris" atau "Bahasa Inggris - Paket 2". */
export function examTopic(exam: Pick<StudentScheduledExam, 'title' | 'metadata'>): { topic: string; number: number | null } {
    const fromTitle = titleTopic(exam), category = cleanCategory(exam.metadata?.category);
    return category ? { ...fromTitle, topic: category } : fromTitle;
}
function titleTopic(exam: Pick<StudentScheduledExam, 'title' | 'metadata'>): { topic: string; number: number | null } {
    const title = (exam.title || '').trim().replace(/\s+/g, ' ');
    const first = /^paket\s*(\d+)\b[\s\-–—:|.]*(.*)$/i.exec(title);
    if (first?.[2]) return { topic: first[2], number: Number(first[1]) };
    const last = /^(.*?[^\s\-–—:|(])[\s\-–—:|(]+paket\s*(\d+)\)?$/i.exec(title);
    if (last) return { topic: last[1], number: Number(last[2]) };
    // Tanpa pola "Paket N": ikut program ujian bila hanya satu, supaya simulasi SKD tetap di bawah CPNS.
    const programs = examProgramsOf(exam.metadata).filter(program => program !== 'umum');
    const topic = /\b(CPNS|SKD)\b/i.test(title) ? 'CPNS' : programs.length === 1 ? learningProgramLabel(programs[0]) : OTHER_TOPIC;
    return { topic, number: first ? Number(first[1]) : null };
}

/** 0–1 = mendesak: sedang dikerjakan/pemulihan, atau berjadwal dan sedang terbuka. */
export function examPriority(exam: StudentScheduledExam, now: number): number {
    const state = scheduleState(exam, now);
    if (state === 'open') {
        if (exam.isInProgress || recoveryActive(exam, now)) return 0;
        if (exam.isCompleted) return 4;
        if (exam.end_time) return 1;
        return exam.metadata?.is_public !== true ? 2 : 3;
    }
    return state === 'upcoming' ? 5 : 6;
}
export const isUrgentExam = (exam: StudentScheduledExam, now: number) => examPriority(exam, now) <= 1;

export interface ExamTopicGroup { key: string; topic: string; exams: StudentScheduledExam[]; urgent: boolean }

const text = new Intl.Collator('id-ID', { numeric: true, sensitivity: 'base' });

/** Urut mendesak, lalu materi (A–Z, "Lainnya" terakhir), lalu nomor paket. `limit` memotong setelah diurutkan. */
export function groupExamsByTopic(exams: StudentScheduledExam[], now: number, limit = Infinity): ExamTopicGroup[] {
    const rows = exams.map(exam => {
        const { topic, number } = examTopic(exam), priority = examPriority(exam, now);
        const time = priority === 1 ? exam.end_time : priority === 5 ? exam.start_time : null;
        return { exam, topic, key: categoryKey(topic), number: number ?? Infinity, priority, time: time ? Date.parse(time) : 0 };
    });
    type Row = (typeof rows)[number];
    const byPackage = (a: Row, b: Row) => (a.number === b.number ? 0 : a.number - b.number) || text.compare(a.exam.title, b.exam.title);
    const other = categoryKey(OTHER_TOPIC);
    rows.sort((a, b) => a.priority - b.priority || a.time - b.time
        || Number(a.key === other) - Number(b.key === other) || text.compare(a.key, b.key) || byPackage(a, b));
    const groups = new Map<string, Row[]>();
    for (const row of rows.slice(0, limit)) groups.set(row.key, [...(groups.get(row.key) || []), row]);
    const rank = (row: Row) => row.priority <= 1 ? row.priority : row.priority === 5 ? 3 : 2;
    return [...groups].map(([key, items]) => ({
        key, topic: items[0].topic, urgent: items.some(item => item.priority <= 1),
        exams: items.sort((a, b) => rank(a) - rank(b) || a.time - b.time || byPackage(a, b)).map(item => item.exam),
    }));
}
