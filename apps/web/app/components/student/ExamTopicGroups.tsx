'use client';
import type { ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import type { StudentScheduledExam } from '@/lib/api/students';
import { groupExamsByTopic, OTHER_TOPIC } from '@/lib/exam-topics';

/**
 * Daftar ujian per materi yang bisa dibuka dan ditutup. Status buka-tutup disimpan
 * pemanggil karena daftar dipasang ulang setiap jadwal disegarkan. Bila semua ujian
 * masuk "Lainnya", judul kelompok tidak berguna dan daftar tampil seperti biasa.
 */
export function ExamTopicGroups({ id, exams, now, initial, toggled, onToggle, expandAll = false, plainLimit = Infinity, children }: {
    id: string; exams: StudentScheduledExam[]; now: number;
    /** Kelompok yang terbuka sebelum disentuh siswa. Kelompok berisi ujian mendesak selalu terbuka. */
    initial: 'all' | 'first' | 'none';
    toggled: Record<string, boolean>; onToggle: (key: string, open: boolean) => void;
    expandAll?: boolean; plainLimit?: number;
    children: (exam: StudentScheduledExam) => ReactNode;
}) {
    const groups = groupExamsByTopic(exams, now);
    if (groups.length === 1 && groups[0].topic === OTHER_TOPIC) return <div className="space-y-3">{exams.slice(0, plainLimit).map(children)}</div>;
    return <div className="space-y-3">
        {groups.map((group, index) => {
            const key = `${id}:${group.key}`, panel = `topic-${id}-${group.key.replace(/[^a-z0-9]+/g, '-')}`;
            const open = expandAll || (toggled[key] ?? (group.urgent || initial === 'all' || (initial === 'first' && index === 0)));
            return <div key={key} className="rounded-2xl border border-slate-200/80 bg-slate-50/60 dark:border-slate-800 dark:bg-slate-900/40">
                <h4>
                    <button type="button" aria-expanded={open} aria-controls={panel} disabled={expandAll} onClick={() => onToggle(key, !open)}
                        className="flex min-h-12 w-full items-center gap-3 rounded-2xl px-4 py-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]">
                        <span className="min-w-0 flex-1 break-words text-sm font-semibold text-slate-800 dark:text-slate-100">{group.topic}</span>
                        <span className="shrink-0 text-xs font-medium text-slate-500 dark:text-slate-400">{group.exams.length} {group.topic === OTHER_TOPIC ? 'ujian' : 'paket'}</span>
                        <ChevronDown size={16} aria-hidden="true" className={`shrink-0 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} />
                    </button>
                </h4>
                {open && <div id={panel} className="space-y-3 px-3 pb-3">{group.exams.map(children)}</div>}
            </div>;
        })}
    </div>;
}
