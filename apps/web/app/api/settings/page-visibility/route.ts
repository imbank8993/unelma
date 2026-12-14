import { nestFetchInternal } from '@/lib/nest-api';
import { NextResponse } from 'next/server';

/** Halaman yang disembunyikan Admin. Publik: halaman tanpa login juga memeriksanya. */
export async function GET() {
    const { status, body } = await nestFetchInternal<Record<string, unknown>>('/settings/page-visibility');
    return NextResponse.json(status === 200 ? { success: true, ...body } :
        { success: false, error: body?.message || body?.error || 'Pengaturan halaman belum dapat dimuat.' }, { status });
}
