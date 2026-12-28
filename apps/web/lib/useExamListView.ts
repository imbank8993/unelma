'use client';

import { useLayoutEffect } from 'react';
import { ALL_CATEGORIES } from './exam-category-filter';
import { useMonitoringFilterState } from './useMonitoringFilterState';

/**
 * Pilihan filter halaman Ujian. Tersimpan per tab peramban, sehingga tetap sama saat kembali dari
 * halaman lain atau memuat ulang.
 */
export function useExamListView<Tab extends string, Sort extends string>(firstTab: Tab, firstSort: Sort) {
    const [searchQuery, setSearchQuery] = useMonitoringFilterState('examSearch', '');
    const [activeTab, setActiveTab] = useMonitoringFilterState<Tab>('examTab', firstTab);
    const [typeFilter, saveType] = useMonitoringFilterState('examType', 'all');
    const [categoryFilter, saveCategory] = useMonitoringFilterState('examCategory', ALL_CATEGORIES);
    const [sortBy, setSortBy] = useMonitoringFilterState<Sort>('examSort', firstSort);
    const [paging, setPaging] = useMonitoringFilterState('examPage', { filter: '', page: 1 });
    // Halaman hanya berlaku untuk filter yang sama; filter lain mulai lagi dari halaman 1.
    const filterKey = JSON.stringify([activeTab, searchQuery, typeFilter, categoryFilter, sortBy]);

    return {
        searchQuery, setSearchQuery, activeTab, setActiveTab, sortBy, setSortBy, typeFilter, categoryFilter,
        // Tombol Reset di ponsel mengirim nilai kosong; artinya kembali ke "Semua".
        setTypeFilter: (value: string) => saveType(value || 'all'),
        setCategoryFilter: (value: string) => saveCategory(value || ALL_CATEGORIES),
        currentPage: paging.filter === filterKey ? paging.page : 1,
        setCurrentPage: (page: number) => setPaging({ filter: filterKey, page }),
    };
}

/**
 * Kembalikan posisi gulir setelah daftar selesai dimuat (`ready`) dan setelah jendela dialog ditutup:
 * saat dialog mengunci gulir halaman, peramban menaruh halaman kembali di atas.
 */
export function useKeptScroll(ready: boolean) {
    useLayoutEffect(() => {
        if (!ready) return;
        const path = window.location.pathname, key = `monitoring:${path}:examScroll`;
        let target = 0, tries = 0, timer = 0, locked = false;
        const isLocked = () => document.body.style.overflow === 'hidden';
        const stop = () => { window.clearTimeout(timer); target = 0; };
        const step = () => {
            if (!target) return;
            window.scrollTo({ top: target, behavior: 'instant' });
            // Daftar bisa belum setinggi semula; coba lagi sebentar, kecuali pengguna mulai menggulir.
            if (Math.abs(window.scrollY - target) > 2 && ++tries < 20) timer = window.setTimeout(step, 50);
            else target = 0;
        };
        const restore = () => {
            window.clearTimeout(timer);
            try { target = Number(sessionStorage.getItem(key)) || 0; } catch { target = 0; }
            tries = 0;
            timer = window.setTimeout(step, 30);
        };
        const save = () => {
            if (target || isLocked() || window.location.pathname !== path) return;
            try { sessionStorage.setItem(key, String(Math.round(window.scrollY))); } catch { /* Penyimpanan tidak tersedia. */ }
        };
        const dialogs = new MutationObserver(() => {
            if (locked && !isLocked()) restore();
            locked = isLocked();
        });
        restore();
        dialogs.observe(document.body, { attributes: true, attributeFilter: ['style'] });
        window.addEventListener('scroll', save, { passive: true });
        window.addEventListener('wheel', stop, { passive: true });
        window.addEventListener('touchstart', stop, { passive: true });
        return () => {
            window.clearTimeout(timer);
            dialogs.disconnect();
            window.removeEventListener('scroll', save);
            window.removeEventListener('wheel', stop);
            window.removeEventListener('touchstart', stop);
        };
    }, [ready]);
}
