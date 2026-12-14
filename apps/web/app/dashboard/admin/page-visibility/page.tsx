"use client";

import { useEffect, useState } from 'react';
import { Button } from '@/app/components/ui/button';
import {
    HIDEABLE_PAGES,
    parseHiddenPages,
    PAGE_AUDIENCE_LABELS,
    type PageAudience,
} from '@/lib/page-visibility-catalog';
import { apiGet } from '@/lib/api/client';
import { savePageVisibility } from '@/lib/page-visibility';

/**
 * Pengaturan → Tampilan Halaman.
 *
 * Admin memilih halaman yang disembunyikan per peran. Menu sidebar langsung
 * mengikuti, dan halaman yang dibuka lewat URL menampilkan "Halaman ini tidak
 * tersedia". Halaman Admin tidak ada di daftar, jadi Admin tidak bisa
 * mengunci dirinya sendiri.
 */
const AUDIENCES: PageAudience[] = ['Siswa', 'Proktor', 'Pengawas', 'Publik'];

export default function AdminPageVisibilityPage() {
    const [hidden, setHidden] = useState<string[]>([]);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [dirty, setDirty] = useState(false);
    const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

    useEffect(() => {
        let active = true;
        // Dibaca langsung (bukan dari cache) agar kegagalan tidak tampil sebagai "semua tampil"
        // lalu tersimpan tanpa sengaja.
        void apiGet<{ visibility: unknown }>('/api/settings/page-visibility').then(result => {
            if (!active) return;
            if (result.success) {
                setHidden(parseHiddenPages(result.visibility));
                setLoading(false);
            } else {
                setFeedback({ type: 'error', text: result.error || 'Pengaturan gagal dimuat. Muat ulang halaman.' });
            }
        });
        return () => { active = false; };
    }, []);

    const toggle = (id: string) => {
        setHidden(list => list.includes(id) ? list.filter(item => item !== id) : [...list, id]);
        setDirty(true);
    };

    const save = async () => {
        setFeedback(null);
        setSaving(true);
        const result = await savePageVisibility(hidden);
        setSaving(false);
        if (!result.success) {
            setFeedback({ type: 'error', text: result.error || 'Pengaturan gagal disimpan.' });
            return;
        }
        setDirty(false);
        setFeedback({ type: 'success', text: 'Tersimpan. Perubahan langsung berlaku.' });
    };

    return (
        <div className="max-w-4xl mx-auto space-y-6 pb-16">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                <p className="max-w-2xl text-sm text-slate-600 dark:text-slate-400">
                    Matikan sakelar untuk menyembunyikan halaman. Menu halaman itu hilang dari sidebar, dan bila dibuka lewat
                    tautan akan tampil &quot;Halaman ini tidak tersedia&quot;. Halaman Admin selalu tampil.
                </p>
                <Button variant="primary" icon="save" isLoading={saving} onClick={() => void save()} disabled={loading || !dirty}>
                    Simpan
                </Button>
            </div>

            {feedback && (
                <div role={feedback.type === 'error' ? 'alert' : 'status'} className={`p-4 rounded-xl text-sm font-medium flex items-center justify-between gap-3 ${feedback.type === 'success' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-red-50 text-red-700 border border-red-200'}`}>
                    <span>{feedback.text}</span>
                    <button type="button" onClick={() => setFeedback(null)} className="font-semibold underline text-xs">Tutup</button>
                </div>
            )}
            {dirty && !saving && (
                <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-medium text-amber-800">
                    Ada perubahan yang belum disimpan.
                </p>
            )}
            {loading && <p className="text-sm text-slate-500">Memuat…</p>}

            {!loading && AUDIENCES.map(audience => (
                <section key={audience} className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
                    <h2 className="border-b border-slate-100 px-4 py-3 text-sm font-bold text-slate-900 dark:border-slate-800 dark:text-slate-100">
                        {PAGE_AUDIENCE_LABELS[audience]}
                    </h2>
                    <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                        {HIDEABLE_PAGES.filter(page => page.audience === audience).map(page => {
                            const visible = !hidden.includes(page.id);
                            return (
                                <li key={page.id} className="flex items-center justify-between gap-4 px-4 py-3">
                                    <div className="min-w-0">
                                        <p className="text-sm font-medium text-slate-800 dark:text-slate-200">{page.label}</p>
                                        <p className="truncate text-[11px] text-slate-400">{page.paths[0]}</p>
                                    </div>
                                    <div className="flex shrink-0 items-center gap-2">
                                        <span className={`text-xs font-semibold ${visible ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-500'}`}>
                                            {visible ? 'Tampil' : 'Disembunyikan'}
                                        </span>
                                        <button
                                            type="button"
                                            role="switch"
                                            aria-checked={visible}
                                            aria-label={`${page.label} untuk ${PAGE_AUDIENCE_LABELS[audience]}`}
                                            onClick={() => toggle(page.id)}
                                            className={`relative h-6 w-11 rounded-full transition-colors ${visible ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-700'}`}
                                        >
                                            <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${visible ? 'left-[22px]' : 'left-0.5'}`} />
                                        </button>
                                    </div>
                                </li>
                            );
                        })}
                    </ul>
                </section>
            ))}
        </div>
    );
}
