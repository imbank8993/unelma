'use client';
import { useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ModalField } from '@/components/ui/modal';
import { SearchableSelect } from '@/components/ui/SearchableSelect';
import { listOrganizationExams, listSubjects } from '@/lib/api/proctor';
import { listQuestionBanks } from '@/lib/api/questions';
import { MAX_CATEGORY_LENGTH, cleanCategory, matchCategory, mergeCategories } from '@/lib/material-categories';

/** Pilihan kategori yang sama untuk formulir ujian dan bank soal: mata pelajaran, lalu kategori yang pernah dipakai. */
export function useMaterialCategories(enabled: boolean): string[] {
    const [categories, setCategories] = useState<string[]>([]);
    useEffect(() => {
        if (!enabled) return;
        let active = true;
        void Promise.all([
            listSubjects().catch(() => []), listQuestionBanks().catch(() => []), listOrganizationExams().catch(() => []),
        ]).then(([subjects, banks, exams]) => {
            if (active) setCategories(mergeCategories(subjects.map(item => item.name), banks.map(item => item.subject), exams.map(item => cleanCategory(item.metadata?.category))));
        });
        return () => { active = false; };
    }, [enabled]);
    return categories;
}

/** Pilihan kategori materi untuk formulir ujian dan bank soal, dengan tombol menambah kategori baru. */
export function CategoryField({ value, onChange, categories, hint }: {
    value: string; onChange: (value: string) => void; categories: string[]; hint?: string;
}) {
    const [adding, setAdding] = useState(false);
    const [draft, setDraft] = useState('');
    // Kategori yang sedang terpakai selalu ada di daftar, walau baru ditambahkan atau tidak lagi di data master.
    const options = value && !categories.includes(value) ? [...mergeCategories(categories).filter(item => item !== matchCategory(value, categories)), value] : categories;
    const add = () => {
        const name = cleanCategory(draft);
        if (!name) return;
        onChange(matchCategory(name, options));
        setDraft('');
        setAdding(false);
    };
    return (
        <ModalField label="Kategori Materi (Mata Pelajaran)" hint={hint}>
            <div className="space-y-2">
                <SearchableSelect
                    value={value}
                    onChange={next => onChange(String(next ?? ''))}
                    options={[{ value: '', label: '— Tanpa Kategori —' }, ...options.map(item => ({ value: item, label: item }))]}
                    placeholder="Pilih kategori materi"
                    ariaLabel="Kategori materi"
                    searchPlaceholder="Cari kategori materi..."
                    className="w-full"
                />
                {adding ? (
                    <div className="flex gap-1.5">
                        <input type="text" autoFocus aria-label="Nama kategori baru" placeholder="Contoh: Bahasa Inggris" maxLength={MAX_CATEGORY_LENGTH} value={draft}
                            onChange={event => setDraft(event.target.value)}
                            onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); add(); } }}
                            className="min-w-0 flex-1" />
                        <Button type="button" size="sm" variant="secondary" onClick={add} disabled={!draft.trim()} className="shrink-0"><Plus size={13} /> Tambah</Button>
                    </div>
                ) : (
                    <button type="button" onClick={() => setAdding(true)} className="inline-flex min-h-8 items-center gap-1 text-xs font-semibold text-[#2563EB] hover:underline"><Plus size={13} /> Kategori baru</button>
                )}
            </div>
        </ModalField>
    );
}
