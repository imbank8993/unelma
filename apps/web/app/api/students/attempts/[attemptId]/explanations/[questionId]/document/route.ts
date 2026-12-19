import { proxyGet } from '@/lib/nest-proxy';
import { NextRequest } from 'next/server';

/** File HTML pembahasan satu soal pada hasil ujian siswa. */
export async function GET(
    request: NextRequest,
    context: { params: Promise<{ attemptId: string; questionId: string }> },
) {
    const { attemptId, questionId } = await context.params;
    return proxyGet(request,
        `/students/attempts/${encodeURIComponent(attemptId)}/explanations/${encodeURIComponent(questionId)}/document`);
}
