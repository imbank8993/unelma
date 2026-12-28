import { examTopic, OTHER_TOPIC } from './exam-topics';
import { categoryKey, cleanCategory } from './material-categories';

/** Nilai filter: semua, tanpa kategori, atau `k:<kunci>` untuk satu kategori. */
export const ALL_CATEGORIES = 'all';
export const NO_CATEGORY = 'none';

const collator = new Intl.Collator('id-ID', { numeric: true, sensitivity: 'base' });
const byName = ([a, x]: [string, string], [b, y]: [string, string]) =>
    Number(a === NO_CATEGORY) - Number(b === NO_CATEGORY) || collator.compare(x, y);

type CategorizedExam = { title: string; metadata?: Record<string, unknown> | null };

/** Kategori ujian menurut aturan yang sama dengan halaman siswa: pilihan pembuat ujian, lalu judulnya. */
export function examCategory(exam: CategorizedExam): { value: string; name: string; fromTitle: boolean } {
    const { topic } = examTopic({ title: exam.title, metadata: exam.metadata ?? undefined } as Parameters<typeof examTopic>[0]);
    const key = categoryKey(topic);
    if (!key || key === categoryKey(OTHER_TOPIC)) return { value: NO_CATEGORY, name: 'Tanpa kategori', fromTitle: false };
    return { value: `k:${key}`, name: topic, fromTitle: !cleanCategory(exam.metadata?.category) };
}

export const matchesCategory = (exam: CategorizedExam, filter: string) => filter === ALL_CATEGORIES || examCategory(exam).value === filter;

/**
 * Pilihan menu beserta jumlah ujian yang akan tampil bila dipilih. `matching` = ujian yang lolos
 * filter lain; kategori yang sedang dipilih tetap ada walau jumlahnya nol.
 */
export function examCategoryOptions(exams: CategorizedExam[], matching: CategorizedExam[], selected: string): { value: string; label: string }[] {
    const names = new Map<string, { name: string; fromTitle: boolean }>();
    for (const exam of exams) {
        const { value, name, fromTitle } = examCategory(exam), known = names.get(value);
        // Penulisan yang dipilih pembuat ujian diutamakan daripada penulisan di judul.
        if (!known || (known.fromTitle && !fromTitle)) names.set(value, { name, fromTitle });
    }
    if (selected !== ALL_CATEGORIES && !names.has(selected)) names.set(selected, { name: selected === NO_CATEGORY ? 'Tanpa kategori' : selected.slice(2), fromTitle: false });
    const counts = new Map<string, number>();
    for (const exam of matching) { const { value } = examCategory(exam); counts.set(value, (counts.get(value) || 0) + 1); }
    return [{ value: ALL_CATEGORIES, label: 'Semua Kategori' }, ...[...names]
        .filter(([value]) => counts.has(value) || value === selected)
        .sort(([a, x], [b, y]) => byName([a, x.name], [b, y.name]))
        .map(([value, { name }]) => ({ value, label: `${name} (${counts.get(value) || 0})` }))];
}
