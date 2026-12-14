'use client';

import PageUnavailable from '@/app/components/PageUnavailable';
import { findHiddenPage } from '@/lib/page-visibility-catalog';
import { useHiddenPages } from '@/lib/page-visibility';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';

/** Penjaga halaman publik (tanpa login) yang bisa disembunyikan Admin. */
export default function PublicPageGate({ children }: { children: ReactNode }) {
    const pathname = usePathname() || '/';
    const hidden = useHiddenPages(pathname);
    if (hidden === null) return null;
    if (findHiddenPage(pathname, 'Publik', hidden)) {
        return (
            <main className="min-h-screen bg-slate-50 dark:bg-slate-950">
                <PageUnavailable homeHref="/" homeLabel="Ke Beranda" />
            </main>
        );
    }
    return <>{children}</>;
}
