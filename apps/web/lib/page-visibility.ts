import { useEffect, useState } from 'react';
import { apiGet } from './api/client';
import { updateSetting } from './api/settings';
import { PAGE_VISIBILITY_SETTING_KEY, parseHiddenPages } from './page-visibility-catalog';

/**
 * Pemuat daftar halaman tersembunyi (lihat `page-visibility-catalog.ts`).
 *
 * Disimpan sebentar (15 detik) agar perpindahan halaman tidak selalu menembak
 * permintaan baru, tetapi perubahan Admin tetap cepat sampai ke pengguna lain.
 * Kegagalan memuat tidak menyembunyikan apa pun (pakai nilai terakhir yang
 * diketahui); penegakan ini hanya di tampilan.
 */
export const PAGE_VISIBILITY_EVENT = 'page-visibility-updated';
const TTL_MS = 15_000;

let lastValue: string[] = [];
let loadedAt = 0;
let pending: Promise<string[]> | null = null;

export function getKnownHiddenPages(): string[] {
    return lastValue;
}

export function loadHiddenPages(options: { refresh?: boolean } = {}): Promise<string[]> {
    if (!options.refresh && loadedAt && Date.now() - loadedAt < TTL_MS) return Promise.resolve(lastValue);
    if (!options.refresh && pending) return pending;
    const request = apiGet<{ visibility: unknown }>('/api/settings/page-visibility', { timeoutMs: 8_000 })
        .then(result => {
            if (result.success) {
                const next = parseHiddenPages(result.visibility);
                const changed = next.join(',') !== lastValue.join(',');
                lastValue = next;
                loadedAt = Date.now();
                if (changed && typeof window !== 'undefined') window.dispatchEvent(new Event(PAGE_VISIBILITY_EVENT));
            }
            return lastValue;
        })
        .catch(() => lastValue)
        .finally(() => { if (pending === request) pending = null; });
    pending = request;
    return request;
}

export async function savePageVisibility(hidden: string[]) {
    const result = await updateSetting(PAGE_VISIBILITY_SETTING_KEY, { hidden: parseHiddenPages(hidden) });
    if (result.success) await loadHiddenPages({ refresh: true });
    return result;
}

/**
 * Daftar halaman tersembunyi terkini; `null` selama pemuatan pertama.
 * Dimuat ulang setiap `refreshKey` (mis. pathname) berubah.
 */
export function useHiddenPages(refreshKey?: string): string[] | null {
    const [hidden, setHidden] = useState<string[] | null>(loadedAt ? lastValue : null);
    useEffect(() => {
        let active = true;
        void loadHiddenPages().then(value => { if (active) setHidden(value); });
        return () => { active = false; };
    }, [refreshKey]);
    useEffect(() => {
        const onChange = () => setHidden(getKnownHiddenPages());
        window.addEventListener(PAGE_VISIBILITY_EVENT, onChange);
        return () => window.removeEventListener(PAGE_VISIBILITY_EVENT, onChange);
    }, []);
    return hidden;
}
