import { BadRequestException } from '@nestjs/common';

/**
 * Halaman yang disembunyikan Admin (Pengaturan → Tampilan Halaman).
 *
 * Disimpan sebagai satu baris `acca_settings` (key `page_visibility`) berisi
 * `{ hidden: string[] }`. Setiap id mewakili satu halaman untuk satu peran
 * (mis. `siswa.schedule`), jadi halaman yang sama bisa disembunyikan untuk
 * siswa tetapi tetap tampil untuk proktor.
 *
 * Halaman Admin sengaja tidak ada di daftar: Admin tidak boleh mengunci
 * dirinya sendiri dari menu pengaturan. Daftar ini harus sama dengan
 * `HIDEABLE_PAGES` di `apps/web/lib/page-visibility-catalog.ts` (diperiksa tes).
 */
export const PAGE_VISIBILITY_SETTING_KEY = 'page_visibility';

export const HIDEABLE_PAGE_IDS = [
    'siswa.learning',
    'siswa.classes',
    'siswa.schedule',
    'siswa.results',
    'siswa.tokens',
    'siswa.ajukan-proktor',
    'proktor.learning',
    'proktor.classes',
    'proktor.questions',
    'proktor.exams',
    'proktor.monitoring',
    'proktor.commissions',
    'pengawas.monitoring',
    'pengawas.administration',
    'public.informasi',
    'public.signup',
    'public.ajukan-proktor',
] as const;

export type HideablePageId = (typeof HIDEABLE_PAGE_IDS)[number];

export interface PageVisibilitySettings {
    hidden: HideablePageId[];
}

function pickHidden(value: unknown): unknown {
    if (Array.isArray(value)) return value;
    if (value && typeof value === 'object') return (value as { hidden?: unknown }).hidden;
    return undefined;
}

/** Bacaan longgar: nilai rusak/kosong berarti tidak ada yang disembunyikan. */
export function parsePageVisibility(value: unknown): PageVisibilitySettings {
    const list = pickHidden(value);
    if (!Array.isArray(list)) return { hidden: [] };
    const hidden = HIDEABLE_PAGE_IDS.filter((id) => list.includes(id));
    return { hidden };
}

/** Validasi saat menyimpan. Id yang tidak dikenal dibuang; bentuk yang salah ditolak. */
export function normalizePageVisibility(value: unknown): PageVisibilitySettings {
    const list = pickHidden(value);
    if (!Array.isArray(list) || list.some((id) => typeof id !== 'string')) {
        throw new BadRequestException('Format pengaturan tampilan halaman tidak valid.');
    }
    return { hidden: HIDEABLE_PAGE_IDS.filter((id) => list.includes(id)) };
}
