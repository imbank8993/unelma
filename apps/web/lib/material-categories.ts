export const MAX_CATEGORY_LENGTH = 100;
export const cleanCategory = (value: unknown) => String(value ?? '').trim().replace(/\s+/g, ' ').slice(0, MAX_CATEGORY_LENGTH);
/** Kunci pembanding: "bahasa-inggris" dan "Bahasa  Inggris" dianggap kategori yang sama. */
export const categoryKey = (value: string) => value.toLocaleLowerCase('id-ID').replace(/[\s\-–—:|.]+/g, ' ').trim();

/** Gabungkan daftar tanpa penulisan ganda; penulisan yang lebih dulu dipakai, "Lainnya" tidak ikut. */
export function mergeCategories(...lists: Array<Array<string | null | undefined>>): string[] {
    const found = new Map<string, string>();
    for (const value of lists.flat()) {
        const name = cleanCategory(value), key = categoryKey(name);
        if (key && !found.has(key)) found.set(key, name);
    }
    return [...found.values()].sort((a, b) => a.localeCompare(b, 'id-ID', { numeric: true }));
}
/** Penulisan yang sudah ada di daftar, supaya "ipa" tidak menjadi kategori baru di samping "IPA". */
export const matchCategory = (value: string, categories: string[]) =>
    categories.find(item => categoryKey(item) === categoryKey(value)) ?? cleanCategory(value);
