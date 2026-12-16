import { extractRequestToken } from '@/lib/app-jwt';
import { renderEquationsToImages } from '@/lib/math-equations';
import { nestFetchAsUser } from '@/lib/nest-api';
import { proxy, rejectCrossOriginMutation } from '@/lib/nest-proxy';
import { NextRequest, NextResponse } from 'next/server';

const BODY_LIMIT_BYTES = 10 * 1024 * 1024;

type ExplanationItem = { questionId?: unknown; html?: unknown; videoUrl?: unknown; pdfUrl?: unknown };

/**
 * Impor pembahasan per soal. Seperti impor soal, persamaan MathML dirender
 * menjadi SVG di sini (hanya apps/web memegang kredensial penyimpanan) setelah
 * NestJS mengizinkan; penulisan basis data tetap di NestJS.
 */
export async function POST(
    request: NextRequest,
    context: { params: Promise<{ bankId: string }> },
) {
    const originError = rejectCrossOriginMutation(request, 'POST');
    if (originError) return originError;
    const { bankId } = await context.params;

    const declaredBytes = Number(request.headers.get('content-length') || 0);
    const tooLarge = () => NextResponse.json({
        success: false,
        error: 'Data pembahasan terlalu besar (maksimal 10 MB). Impor dalam beberapa bagian.',
    }, { status: 413 });
    if (declaredBytes > BODY_LIMIT_BYTES) return tooLarge();

    let payload: { items?: ExplanationItem[]; overwrite?: boolean };
    try {
        payload = await request.json();
    } catch {
        if (declaredBytes >= BODY_LIMIT_BYTES) return tooLarge();
        return NextResponse.json({ success: false, error: 'Muatan permintaan bukan JSON yang sah.' }, { status: 400 });
    }
    const items = payload?.items;
    if (!Array.isArray(items) || items.length === 0) {
        return NextResponse.json({ success: false, error: 'Tidak ada pembahasan untuk diimpor.' }, { status: 400 });
    }

    const token = extractRequestToken(request);
    if (!token) {
        return NextResponse.json({ success: false, error: 'Sesi tidak valid. Silakan login ulang.' }, { status: 401 });
    }
    const permission = await nestFetchAsUser<{ error?: string }>(
        `/question-banks/${encodeURIComponent(bankId)}/explanation-permission`,
        token,
    );
    if (permission.status !== 200) {
        return NextResponse.json(
            { success: false, error: permission.body?.error || 'Permintaan ditolak.' },
            { status: permission.status },
        );
    }

    for (const item of items) {
        if (typeof item?.html === 'string') item.html = await renderEquationsToImages(item.html, bankId);
    }

    return proxy(request, `/question-banks/${encodeURIComponent(bankId)}/explanations`, {
        method: 'POST',
        body: JSON.stringify({ items, overwrite: payload.overwrite === true }),
    });
}
