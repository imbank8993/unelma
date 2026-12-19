import { proxyGet, proxyJson } from '@/lib/nest-proxy';
import { NextRequest, NextResponse } from 'next/server';

/** Sedikit di atas 5 MB isi HTML, untuk pembungkus JSON dan escape karakter. */
const BODY_LIMIT_BYTES = 8 * 1024 * 1024;

type Context = { params: Promise<{ bankId: string; questionId: string }> };

const path = async (context: Context) => {
    const { bankId, questionId } = await context.params;
    return `/question-banks/${encodeURIComponent(bankId)}/questions/${encodeURIComponent(questionId)}/explanation-document`;
};

/** File HTML pembahasan satu soal (pratinjau guru). */
export async function GET(request: NextRequest, context: Context) {
    return proxyGet(request, await path(context));
}

/** Pasang/ganti/hapus file HTML pembahasan; otorisasi di NestJS. */
export async function PUT(request: NextRequest, context: Context) {
    if (Number(request.headers.get('content-length') || 0) > BODY_LIMIT_BYTES) {
        return NextResponse.json({ success: false, error: 'File HTML pembahasan terlalu besar (maksimal 5 MB).' }, { status: 413 });
    }
    return proxyJson(request, await path(context), 'PUT');
}
