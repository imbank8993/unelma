/** Posisi satu halaman PDF di area gulir (piksel layar). */
export interface PageBox { top: number; bottom: number }

/** Nomor halaman dari isian: di luar rentang dibatasi, kosong atau bukan angka bulat menjadi null. */
export function pageFromInput(text: string, total: number): number | null {
    const value = text.trim();
    if (total < 1 || !/^-?\d+$/.test(value)) return null;
    return Math.min(total, Math.max(1, Number(value)));
}

/** Halaman yang sedang dibaca: yang melewati garis tengah area; di sela dua halaman, halaman berikutnya. */
export function pageInView(boxes: PageBox[], view: PageBox): number {
    const middle = (view.top + view.bottom) / 2;
    const index = boxes.findIndex(box => box.bottom > middle);
    return index < 0 ? Math.max(1, boxes.length) : index + 1;
}

/** Halaman yang perlu digambar: yang terlihat dan yang berjarak kurang dari satu layar darinya. */
export function pagesNearView(boxes: PageBox[], view: PageBox): { first: number; last: number } {
    const margin = view.bottom - view.top;
    const near = boxes.flatMap((box, index) => box.bottom > view.top - margin && box.top < view.bottom + margin ? [index + 1] : []);
    return near.length ? { first: near[0], last: near[near.length - 1] } : { first: 1, last: 1 };
}
