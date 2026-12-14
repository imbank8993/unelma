import Link from 'next/link';

/** Pesan untuk halaman yang disembunyikan Admin (Pengaturan → Tampilan Halaman). */
export default function PageUnavailable({ homeHref, homeLabel = 'Ke Dashboard' }: { homeHref: string; homeLabel?: string }) {
    return (
        <div className="flex min-h-[50vh] items-center justify-center p-6">
            <div role="alert" className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm dark:border-slate-800 dark:bg-slate-900">
                <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100">Halaman ini tidak tersedia</h1>
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">Halaman ini sedang dinonaktifkan oleh admin.</p>
                <Link href={homeHref} className="mt-5 inline-block rounded-lg bg-[#030C4D] px-4 py-2 text-sm font-semibold text-white">
                    {homeLabel}
                </Link>
            </div>
        </div>
    );
}
