/**
 * Daftar halaman yang boleh disembunyikan Admin (Pengaturan → Tampilan Halaman).
 *
 * Berkas ini sengaja tanpa import agar bisa diuji langsung oleh tes node di
 * `apps/api/test/page-visibility.test.cjs`. Id-nya harus sama dengan
 * `HIDEABLE_PAGE_IDS` di `apps/api/src/common/page-visibility.ts`.
 *
 * Halaman Admin tidak ada di sini, dan peran Admin/Superadmin tidak pernah
 * diblokir, sehingga Admin tidak bisa mengunci dirinya sendiri.
 */
export const PAGE_VISIBILITY_SETTING_KEY = 'page_visibility';

export type PageAudience = 'Siswa' | 'Proktor' | 'Pengawas' | 'Publik';

export interface HideablePage {
    id: string;
    audience: PageAudience;
    label: string;
    /** Awalan URL halaman ini (termasuk subhalamannya). */
    paths: string[];
}

export const PAGE_AUDIENCE_LABELS: Record<PageAudience, string> = {
    Siswa: 'Siswa',
    Proktor: 'Guru / Proktor',
    Pengawas: 'Pengawas',
    Publik: 'Halaman Publik (tanpa login)',
};

export const HIDEABLE_PAGES: HideablePage[] = [
    { id: 'siswa.learning', audience: 'Siswa', label: 'Ruang Belajar', paths: ['/dashboard/learning'] },
    { id: 'siswa.classes', audience: 'Siswa', label: 'Kelas', paths: ['/dashboard/siswa/classes'] },
    { id: 'siswa.schedule', audience: 'Siswa', label: 'Jadwal', paths: ['/dashboard/siswa/schedule'] },
    { id: 'siswa.results', audience: 'Siswa', label: 'Hasil & Analisis', paths: ['/dashboard/siswa/results', '/dashboard/siswa/analytics'] },
    { id: 'siswa.tokens', audience: 'Siswa', label: 'Token Saya', paths: ['/dashboard/siswa/tokens'] },
    { id: 'siswa.ajukan-proktor', audience: 'Siswa', label: 'Ajukan Proktor', paths: ['/dashboard/siswa/ajukan-proktor', '/dashboard/ajukan-proktor'] },
    { id: 'proktor.learning', audience: 'Proktor', label: 'Ruang Belajar', paths: ['/dashboard/learning'] },
    { id: 'proktor.classes', audience: 'Proktor', label: 'Kelas', paths: ['/dashboard/proktor/classes'] },
    { id: 'proktor.questions', audience: 'Proktor', label: 'Bank Soal', paths: ['/dashboard/proktor/questions'] },
    { id: 'proktor.exams', audience: 'Proktor', label: 'Ujian', paths: ['/dashboard/proktor/exams'] },
    { id: 'proktor.monitoring', audience: 'Proktor', label: 'Monitoring', paths: ['/dashboard/proktor/monitoring'] },
    { id: 'proktor.commissions', audience: 'Proktor', label: 'Komisi Saya', paths: ['/dashboard/proktor/commissions'] },
    { id: 'pengawas.monitoring', audience: 'Pengawas', label: 'Monitoring', paths: ['/dashboard/pengawas/monitoring'] },
    { id: 'pengawas.administration', audience: 'Pengawas', label: 'Administrasi', paths: ['/dashboard/pengawas/administration'] },
    { id: 'public.informasi', audience: 'Publik', label: 'Informasi PDF', paths: ['/informasi'] },
    { id: 'public.signup', audience: 'Publik', label: 'Daftar Akun', paths: ['/signup'] },
    { id: 'public.ajukan-proktor', audience: 'Publik', label: 'Ajukan Proktor', paths: ['/ajukan-proktor'] },
];

/** Nilai tersimpan → daftar id yang dikenal. Nilai rusak berarti semua tampil. */
export function parseHiddenPages(value: unknown): string[] {
    const list = Array.isArray(value) ? value : (value && typeof value === 'object' ? (value as { hidden?: unknown }).hidden : null);
    if (!Array.isArray(list)) return [];
    return HIDEABLE_PAGES.filter(page => list.includes(page.id)).map(page => page.id);
}

function normalizePath(pathname: string): string {
    // Rute Guru lama dilayani untuk peran Proktor.
    return (pathname.replace(/\/+$/, '') || '/').replace(/^\/dashboard\/guru(?=\/|$)/, '/dashboard/proktor');
}

function matchesPath(path: string, prefix: string): boolean {
    return path === prefix || path.startsWith(`${prefix}/`);
}

/**
 * Halaman tersembunyi yang cocok dengan URL ini bagi peran tersebut, atau null.
 * `role` = peran aktif di dasbor, atau 'Publik' untuk halaman tanpa login.
 */
export function findHiddenPage(pathname: string, role: string | undefined, hidden: readonly string[]): HideablePage | null {
    if (!role || !hidden.length) return null;
    const path = normalizePath(pathname);
    return HIDEABLE_PAGES.find(page =>
        page.audience === role && hidden.includes(page.id) && page.paths.some(prefix => matchesPath(path, prefix)),
    ) ?? null;
}

export function isHrefHidden(href: string, role: string | undefined, hidden: readonly string[]): boolean {
    return findHiddenPage(href, role, hidden) !== null;
}

/** Buang item menu (dan submenu) yang disembunyikan untuk peran ini. */
export function filterHiddenMenu<T extends { href: string; children?: T[] }>(
    items: T[],
    role: string | undefined,
    hidden: readonly string[],
): T[] {
    if (!hidden.length) return items;
    return items.flatMap(item => {
        if (!item.children) return isHrefHidden(item.href, role, hidden) ? [] : [item];
        const children = filterHiddenMenu(item.children, role, hidden);
        if (!children.length) return [];
        return [{ ...item, children, href: children.some(child => child.href === item.href) ? item.href : children[0].href }];
    });
}
