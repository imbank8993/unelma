import { examPassStatuses, publicPassResult, type ExamPassResult } from '../common/exam-pass-status';
import { asAccumulationAttempt, cpnsPersonalityQuestionIds, cpnsResults } from '../common/cpns-result';
import { examTypeRule } from '../common/exam-type-catalog';
import { assertAnswerKeysReleased } from '../common/answer-key-release';
import { withQuestionTopics } from '../common/exam-question-topics';
import { readExamQuestionVersion } from '../common/exam-question-snapshots';
import {
    BadRequestException,
    ConflictException,
    ForbiddenException,
    HttpException,
    HttpStatus,
    Injectable,
    InternalServerErrorException,
    Logger,
    NotFoundException,
} from '@nestjs/common';
import { buildTopicAnalysis, hasStoredAnswer, publicStudentScores, type AuthUser } from '@acca-cbt/shared';
import { DbService } from '../prisma/prisma-db-adapter';
import { assertExamAccess, canAccessExam, loadExamAudience } from './exam-access';
import { studentExamMetadata } from './student-exam-metadata';
import { findScreenShareException } from '../common/screen-share-exceptions';
import { allowsPaidRetake } from '../common/paid-content';
import { finishedAttemptOrder } from '../common/attempt-history';
import { personalityResultSummary } from '../common/personality-result';

/** Status attempt yang berarti siswa sudah selesai mengerjakan. */
const FINISHED_STATUSES = ['submitted', 'auto_submitted'];

/** Pembahasan satu soal: teks dari bank (atau salinan soal), plus lampiran PDF/video/file HTML. */
export function explanationOf(
    question: { metadata?: unknown },
    bank?: { html: string | null; pdfUrl: string | null; videoUrl: string | null; documentName?: string | null },
): { html: string | null; pdfUrl: string | null; videoUrl: string | null; documentName?: string } | null {
    const text = (value: unknown) => typeof value === 'string' && value.trim() ? value : null;
    const metadata = (question.metadata && typeof question.metadata === 'object' ? question.metadata : {}) as Record<string, unknown>;
    const html = text(bank?.html) ?? text(metadata.pembahasan) ?? text(metadata.explanation);
    const pdfUrl = text(bank?.pdfUrl);
    const videoUrl = text(bank?.videoUrl);
    // Isi file HTML tidak ikut di sini (bisa berukuran MB); siswa memintanya per soal.
    const documentName = text(bank?.documentName);
    if (!html && !pdfUrl && !videoUrl && !documentName) return null;
    return documentName ? { html, pdfUrl, videoUrl, documentName } : { html, pdfUrl, videoUrl };
}

/**
 * Data siswa atas dirinya sendiri: kelas, jadwal ujian, dan hasil.
 *
 * Dipindahkan dari `apps/web/app/actions/siswa.ts`.
 *
 * Satu perubahan menyeluruh: TIDAK ADA fungsi di sini yang menerima `userId`.
 * Versi lama menerimanya sebagai parameter biasa dari browser pada setiap
 * pemanggilan — `getStudentResultsAction(userId)`,
 * `getAttemptDetailsAction(attemptId, userId)`, `listStudentClasses(userId)` —
 * sehingga daftar kelas, riwayat nilai, dan rincian jawaban siswa lain bisa
 * dibaca hanya dengan menukar UUID. Identitasnya kini selalu dari token.
 */
@Injectable()
export class StudentsService {
    private readonly logger = new Logger(StudentsService.name);
    /** Pencatatan percobaan kode kelas yang gagal untuk mencegah brute-force. */
    private readonly failedJoinAttempts = new Map<string, number[]>();

    constructor(private readonly db: DbService) {}

    private assertJoinRateLimit(userId: string) {
        const now = Date.now();
        const windowMs = 60_000; // Jendela 1 menit
        const maxAttempts = 5;

        const timestamps = (this.failedJoinAttempts.get(userId) || []).filter(
            (t) => now - t < windowMs,
        );

        if (timestamps.length >= maxAttempts) {
            throw new HttpException(
                'Terlalu banyak percobaan kode kelas yang salah. Harap tunggu 1 menit.',
                HttpStatus.TOO_MANY_REQUESTS,
            );
        }

        this.failedJoinAttempts.set(userId, timestamps);
    }

    private recordFailedJoinAttempt(userId: string) {
        const attempts = this.failedJoinAttempts.get(userId) || [];
        attempts.push(Date.now());
        this.failedJoinAttempts.set(userId, attempts);
    }

    // ── Kelas ────────────────────────────────────────────────────────────────

    /**
     * Kelas yang diikuti siswa: kelas reguler (`cbt_classes`) dan kelas tambahan
     * (`cbt_additional_classes`), yang merupakan dua tabel terpisah dengan tabel
     * keanggotaannya masing-masing.
     */
    async listClasses(user: AuthUser) {
        const [{ data: regular }, { data: additional }] = await Promise.all([
            this.db
                .from('cbt_class_members')
                .select(
                    `classes:cbt_classes(
                        id, name, type, program, organization_id,
                        organizations:cbt_organizations(name)
                    )`,
                )
                .eq('user_id', user.id),
            this.db
                .from('cbt_additional_class_members')
                .select(
                    `classes:cbt_additional_classes(
                        id, name, organization_id,
                        organizations:cbt_organizations(name)
                    )`,
                )
                .eq('user_id', user.id),
        ]);

        return [
            ...this.mapMemberships(regular, 'reguler'),
            ...this.mapMemberships(additional, 'tambahan'),
        ];
    }

    private mapMemberships(rows: unknown, type: 'reguler' | 'tambahan') {
        return ((rows as any[]) || [])
            .map((membership) => {
                // Relasi satu-ke-satu kadang terbaca sebagai array satu elemen,
                // tergantung bagaimana foreign key-nya terdaftar.
                const cls = Array.isArray(membership.classes)
                    ? membership.classes[0]
                    : membership.classes;
                if (!cls) return null;

                const org = Array.isArray(cls.organizations)
                    ? cls.organizations[0]
                    : cls.organizations;

                return {
                    id: cls.id,
                    name: cls.name,
                    type,
                    ...(type === 'reguler' ? { program: cls.program || 'Reguler' } : {}),
                    orgName: org?.name || 'Sekolah',
                };
            })
            .filter((cls): cls is NonNullable<typeof cls> => cls !== null);
    }

    /**
     * Gabung ke kelas tambahan memakai kode undangan.
     *
     * Kelas reguler tidak bisa dimasuki lewat kode: keanggotaannya berasal dari
     * data induk sekolah.
     */
    async joinClass(user: AuthUser, joinCode: string) {
        this.assertJoinRateLimit(user.id);

        const normalizedCode = joinCode.trim().toUpperCase();
        const { data: cls } = await this.db
            .from('cbt_additional_classes')
            .select('id, name, organization_id')
            .eq('join_code', normalizedCode)
            .maybeSingle();

        if (!cls) {
            this.recordFailedJoinAttempt(user.id);
            throw new NotFoundException('Kode kelas tidak valid atau tidak ditemukan.');
        }

        const row = cls as { id: string; name: string; organization_id: string };

        // Kode kelas saja tidak cukup: siswa harus memang anggota sekolah itu.
        // Tanpa pemeriksaan ini, satu kode yang bocor membuka kelas bagi siapa
        // pun yang punya akun.
        const { data: member } = await this.db
            .from('cbt_organization_members')
            .select('id')
            .eq('user_id', user.id)
            .eq('organization_id', row.organization_id)
            .eq('is_active', true)
            .maybeSingle();

        if (!member) {
            this.recordFailedJoinAttempt(user.id);
            throw new ForbiddenException('Anda bukan anggota aktif sekolah pemilik kelas ini.');
        }

        const { data: existing } = await this.db
            .from('cbt_additional_class_members')
            .select('id')
            .eq('class_id', row.id)
            .eq('user_id', user.id)
            .maybeSingle();

        if (existing) throw new ConflictException('Anda sudah terdaftar di kelas ini.');

        const { error } = await this.db
            .from('cbt_additional_class_members')
            .insert({ class_id: row.id, user_id: user.id });

        if (error) throw new BadRequestException(error.message);

        // Bersihkan riwayat gagal jika berhasil bergabung
        this.failedJoinAttempts.delete(user.id);

        return { className: row.name };
    }

    async leaveClass(user: AuthUser, classId: string) {
        const { data: cls } = await this.db
            .from('cbt_additional_classes')
            .select('name')
            .eq('id', classId)
            .maybeSingle();

        // Pencarian yang dibatasi ke kelas tambahan sekaligus jadi penjagaannya:
        // kelas reguler tidak ditemukan di sini, dan siswa memang tidak boleh
        // mengeluarkan dirinya dari kelas reguler.
        if (!cls) {
            throw new NotFoundException(
                'Kelas tambahan tidak ditemukan atau tidak dapat ditinggalkan.',
            );
        }

        const { error } = await this.db
            .from('cbt_additional_class_members')
            .delete()
            .eq('class_id', classId)
            .eq('user_id', user.id);

        if (error) throw new BadRequestException(error.message);

        return { className: (cls as { name: string }).name };
    }

    // ── Jadwal ujian ─────────────────────────────────────────────────────────

    /**
     * Ujian yang terlihat oleh siswa.
     *
     * Sumbernya dua: penugasan ke kelasnya (`cbt_exam_targets`) dan kepesertaan
     * perorangan (`cbt_exam_participants`). Konsep "ujian global" dari produk
     * asal — tryout publik lintas sekolah — sudah dihapus; pemasangan ini satu
     * sekolah.
     */
    async listExams(user: AuthUser) {
        const audience = await loadExamAudience(this.db, user);
        if (!audience.organizationId) return [];

        // Ujian yang jendelanya belum dibuka tetap ditampilkan (siswa perlu tahu
        // jadwalnya); riwayat yang sudah ditutup juga tetap ditampilkan.
        const { data: exams, error } = await this.db
            .from('cbt_exams')
            .select(
                `id, organization_id, title, description, status, is_published, start_time, end_time,
                 duration_minutes, exam_type, question_bank_id, created_at, metadata, is_paid, token_price`,
            )
            .eq('organization_id', audience.organizationId)
            .eq('is_published', true)
            .order('start_time', { ascending: true });

        if (error) {
            this.logger.error(`Gagal membaca jadwal ujian siswa: ${error.message}`);
            throw new InternalServerErrorException('Jadwal ujian belum dapat dimuat.');
        }

        const visibleExams = ((exams as any[]) || []).filter(exam => canAccessExam(exam, audience));
        const ids = visibleExams.map(exam => exam.id);
        if (!ids.length) return [];

        const { data: attempts, error: attemptsError } = await this.db
            .from('cbt_exam_attempts')
            .select('exam_id, status, metadata')
            .eq('user_id', user.id)
            .in('exam_id', ids);

        if (attemptsError) throw new InternalServerErrorException('Status pengerjaan ujian belum dapat dimuat.');
        const rows = (attempts as Array<{ exam_id: string; status: string; metadata?: Record<string, unknown> | null }>) || [];
        // Pemulihan dari proktor tetap berlaku setelah jadwal ujian berakhir
        // (server `start` sudah mengizinkannya). Tanpa penanda ini dashboard dan
        // jadwal menyembunyikan ujiannya, sehingga proktor terpaksa mengubah
        // jadwal ujian untuk semua peserta hanya agar satu siswa bisa mengirim.
        const [clock] = await this.db.raw<Array<{ now: Date }>>('SELECT clock_timestamp() AS now');
        const nowMs = new Date(clock?.now ?? Date.now()).getTime();
        const recovery = new Map<string, { recoveryUntil: string; recoverySubmitOnly: boolean; isMakeup: boolean }>();
        for (const row of rows) {
            const until = row.metadata?.proctor_recovery_until;
            if (row.status !== 'in_progress' || typeof until !== 'string' || !(Date.parse(until) > nowMs)) continue;
            recovery.set(row.exam_id, { recoveryUntil: until, recoverySubmitOnly: row.metadata?.recovery_submit_only === true,
                isMakeup: row.metadata?.makeup_exam === true });
        }
        const completed = new Set(
            rows.filter((a) => FINISHED_STATUSES.includes(a.status)).map((a) => a.exam_id),
        );
        const inProgress = new Set(
            rows.filter((a) => a.status === 'in_progress').map((a) => a.exam_id),
        );

        // Tarif token ditampilkan di kartu jadwal/dashboard; ujian berbayar yang
        // sudah dibuka siswa ini tidak perlu menampilkan harga lagi.
        const paidIds = visibleExams
            .filter((exam) => exam.is_paid === true && Number(exam.token_price) > 0)
            .map((exam) => exam.id);
        const unlocked = new Set<string>();
        if (paidIds.length) {
            const { data: unlockedRows, error: unlockedError } = await this.db
                .from('unlocked_items')
                .select('item_id')
                .eq('user_id', user.id)
                .eq('item_type', 'exam')
                .in('item_id', paidIds);
            if (unlockedError) throw new InternalServerErrorException('Status akses ujian berbayar belum dapat dimuat.');
            for (const row of (unlockedRows as Array<{ item_id: string }>) || []) unlocked.add(row.item_id);
        }

        return visibleExams.map((exam) => {
            const tokenPrice = exam.is_paid === true ? Math.max(0, Number(exam.token_price) || 0) : 0;
            return {
                ...exam,
                is_paid: tokenPrice > 0,
                token_price: tokenPrice,
                isUnlocked: tokenPrice > 0 && unlocked.has(exam.id),
                metadata: studentExamMetadata(exam.metadata),
                isCompleted: completed.has(exam.id),
                isInProgress: inProgress.has(exam.id),
                // Ujian berbayar yang sudah dibuka boleh dikerjakan ulang tanpa batas.
                canRetake: completed.has(exam.id) && tokenPrice > 0 && unlocked.has(exam.id) &&
                    allowsPaidRetake({ is_paid: true, token_price: tokenPrice }),
                ...(recovery.get(exam.id) || {}),
            };
        });
    }

    /**
     * Keterangan satu ujian untuk layar pengerjaan, beserta identitas peserta.
     *
     * Kolomnya dipilih satu per satu, bukan `select('*')`: baris ujian memuat
     * hal yang tidak boleh sampai ke peserta — antara lain `scoring_type` dan
     * pembuatnya — dan layar ujian memang tidak membutuhkannya.
     *
     * Identitas ikut dikembalikan karena kepala layar ujian menampilkan
     * "Nama | NISN | Kelas" (kelas reguler siswa). Sebelumnya halaman
     * menanyakannya sendiri ke basis data dari BROWSER; itu jalur terakhir di
     * aplikasi ini yang menyentuh database tanpa melewati NestJS.
     */
    async getExamForAttempt(user: AuthUser, examId: string) {
        const { data } = await this.db
            .from('cbt_exams')
            .select(
                `id, organization_id, title, description, exam_type, duration_minutes, question_bank_id,
                 start_time, end_time, is_published, status, show_results, metadata, is_paid, token_price,
                 question_banks:cbt_question_banks(id, title)`,
            )
            .eq('id', examId)
            .maybeSingle();

        if (!data) throw new NotFoundException('Ujian tidak ditemukan.');

        await assertExamAccess(this.db, user, data);

        let screenShareException: { reason: string } | null = null;
        if ((data as any).metadata?.screenshot_enabled === true) {
            screenShareException = await findScreenShareException(this.db, examId, user.id).catch(() => {
                throw new BadRequestException('Izin pengecualian berbagi layar belum dapat diperiksa.');
            });
        }

        const [{ data: profile }, className] = await Promise.all([
            this.db
                .from('cbt_profiles')
                .select('full_name, identity_number')
                .eq('id', user.id)
                .maybeSingle(),
            this.regularClassName(user.id, (data as { organization_id?: string | null }).organization_id ?? null),
        ]);

        // Pemeriksaan ini hanya membaca status; membuka layar persiapan tidak
        // boleh membuat attempt atau mengubah batas waktu siswa.
        // Ujian berbayar boleh dikerjakan ulang: pengerjaan yang sudah selesai
        // tidak dihitung "sudah dimulai", sehingga pengerjaan ulang tetap melewati
        // layar persiapan (konfirmasi, layar penuh) seperti pengerjaan pertama.
        const { data: startedAttempt, error: attemptError } = await this.db
            .from('cbt_exam_attempts')
            .select('id, status, metadata, device_fingerprint')
            .eq('exam_id', examId)
            .eq('user_id', user.id)
            .in('status', allowsPaidRetake(data as { is_paid?: boolean; token_price?: number })
                ? ['in_progress'] : ['in_progress', 'submitted', 'auto_submitted'])
            .order('started_at', { ascending: false })
            .limit(1)
            .maybeSingle();
        if (attemptError) throw new BadRequestException('Status pengerjaan belum dapat diperiksa.');

        const metadata = studentExamMetadata(data.metadata);
        // Pemulihan "kirim saja" tidak membuka soal dan tidak mengubah jawaban;
        // mewajibkan berbagi layar di sini hanya menghalangi pengiriman.
        const submitOnlyRecovery = (startedAttempt as { status?: string; metadata?: Record<string, unknown> | null } | null)?.status === 'in_progress' &&
            (startedAttempt as { metadata?: Record<string, unknown> | null }).metadata?.recovery_submit_only === true;
        if (submitOnlyRecovery) metadata.screenshot_enabled = false;
        if (screenShareException) {
            metadata.screenshot_enabled = false;
            metadata.screen_share_exception = true;
            metadata.screen_share_exception_reason = (screenShareException as { reason: string }).reason;
        }
        // Susulan yang belum pernah dibuka di perangkat mana pun tetap melewati
        // layar persiapan (petunjuk, layar penuh, berbagi layar) seperti ujian baru.
        const started = startedAttempt as { status?: string; metadata?: Record<string, unknown> | null; device_fingerprint?: string | null } | null;
        const unopenedMakeup = started?.status === 'in_progress' && started.metadata?.makeup_exam === true && !started.device_fingerprint;
        return { exam: { ...data, metadata },
            profile: profile ? { ...profile, class_name: className } : null,
            hasStartedAttempt: Boolean(started) && !unopenedMakeup };
    }

    /**
     * Nama kelas reguler siswa untuk kepala layar ujian (bukan ruang PAS dan
     * bukan kelas tambahan). Bila siswa tercatat di lebih dari satu kelas
     * reguler, kelas di sekolah penyelenggara ujian diutamakan. Hanya untuk
     * tampilan: kegagalan membaca kelas tidak boleh menghalangi ujian.
     */
    private async regularClassName(userId: string, organizationId: string | null): Promise<string | null> {
        try {
            const { data: memberships, error } = await this.db
                .from('cbt_class_members')
                .select('class_id')
                .eq('user_id', userId);
            const ids = [...new Set(((memberships as { class_id?: string | null }[] | null) || [])
                .map(row => row.class_id).filter((id): id is string => Boolean(id)))];
            if (error || ids.length === 0) return null;
            const { data: classes, error: classError } = await this.db
                .from('cbt_classes')
                .select('id, name, organization_id')
                .in('id', ids);
            if (classError) return null;
            const rows = ((classes as { name?: string | null; organization_id?: string | null }[] | null) || [])
                .filter(row => (row.name || '').trim());
            const chosen = rows.find(row => organizationId && row.organization_id === organizationId) || rows[0];
            return chosen?.name?.trim() || null;
        } catch {
            return null;
        }
    }

    // ── Hasil ────────────────────────────────────────────────────────────────

    async listResults(user: AuthUser) {
        const { data, error } = await this.db
            .from('cbt_exam_attempts')
            .select(
                `id, exam_id, total_score, score_irt, detailed_scores, finished_at, status, needs_manual_grading, metadata,
                 exams:cbt_exams(title, duration_minutes, show_results, scoring_type, metadata, exam_type)`,
            )
            .eq('user_id', user.id)
            .in('status', FINISHED_STATUSES)
            .order('finished_at', { ascending: false });

        if (error) {
            this.logger.error(`Gagal membaca riwayat nilai: ${error.message}`);
            throw new InternalServerErrorException('Hasil ujian belum dapat dimuat. Silakan coba lagi.');
        }
        const rows = (data as any[]) || [];
        const attemptOrder = finishedAttemptOrder(rows);
        const passResults = await this.studentPassResults(rows);
        const cpns = await cpnsResults(this.db, rows);
        // Ujian CPNS memakai satu status saja: passing grade per subtes di `cpns_result`.
        for (const id of cpns.keys()) passResults.delete(id);
        return rows.map(row => asAccumulationAttempt(row, cpns.get(row.id))).map(row => ({
            id: row.id, finished_at: row.finished_at, status: row.status, needs_manual_grading: row.needs_manual_grading,
            // Ujian berbayar dapat dikerjakan ulang: semua pengerjaan tetap tampil
            // sebagai riwayat, tetapi hanya yang terakhir menjadi nilai resmi.
            ...attemptOrder.get(row.id),
            ...publicStudentScores(row, row.exams),
            exams: row.exams ? { title: row.exams.title, duration_minutes: row.exams.duration_minutes,
                show_results: row.exams.show_results, scoring_type: row.exams.scoring_type } : null,
            pass_result: publicPassResult(passResults.get(row.id)),
            cpns_result: cpns.get(row.id) || null,
        }));
    }

    /**
     * Status kelulusan/skor mentah jenis ujian kustom, hanya untuk ujian yang
     * hasilnya sudah dibuka (aturan yang sama dengan nilai di `publicStudentScores`).
     */
    private async studentPassResults(rows: any[]): Promise<Map<string, ExamPassResult>> {
        const byExam = new Map<string, any[]>();
        for (const row of rows) {
            if (row.exams?.show_results !== true || !examTypeRule(row.exams)) continue;
            const list = byExam.get(row.exam_id) || [];
            list.push(row);
            byExam.set(row.exam_id, list);
        }
        const merged = new Map<string, ExamPassResult>();
        for (const [examId, attempts] of byExam) {
            const statuses = await examPassStatuses(this.db, { id: examId, ...attempts[0].exams }, attempts);
            for (const [id, status] of statuses) merged.set(id, status);
        }
        return merged;
    }

    /** Pengerjaan milik siswa ini yang sudah selesai dan hasilnya dibuka. */
    private async readReviewableAttempt(user: AuthUser, attemptId: string): Promise<any> {
        const { data: attempt, error: attemptError } = await this.db
            .from('cbt_exam_attempts')
            .select(
                `id, total_score, status, needs_manual_grading, user_id, started_at, finished_at,
                 personal_end_time, score_irt, detailed_scores, metadata,
                 exams:cbt_exams(id, title, show_results, question_bank_id, scoring_type, end_time, duration_minutes, metadata, exam_type)`,
            )
            .eq('id', attemptId)
            .maybeSingle();

        if (attemptError) throw new InternalServerErrorException('Hasil ujian belum dapat dimuat. Silakan coba lagi.');
        if (!attempt) throw new NotFoundException('Hasil ujian tidak ditemukan.');

        const row = attempt as any;
        if (row.user_id !== user.id) {
            throw new ForbiddenException('Anda hanya dapat melihat hasil ujian Anda sendiri.');
        }
        if (!FINISHED_STATUSES.includes(row.status)) {
            throw new ForbiddenException('Hasil hanya tersedia setelah pengerjaan selesai.');
        }
        if (row.exams?.show_results !== true) {
            throw new ForbiddenException('Hasil ujian ini belum dibuka oleh guru.');
        }
        return row;
    }

    /**
     * Rincian hasil satu pengerjaan, termasuk kunci jawaban.
     *
     * Nilai mengikuti show_results; rincian jawaban mengikuti izin pembahasan
     * yang terpisah. Pembahasan tertutup tidak boleh menghalangi ringkasan nilai.
     */
    async getAttemptDetails(user: AuthUser, attemptId: string) {
        const row = await this.readReviewableAttempt(user, attemptId);

        const cpnsResult = (await cpnsResults(this.db, [row])).get(row.id) || null;
        const shown = asAccumulationAttempt(row, cpnsResult || undefined);
        const passResult = cpnsResult ? null : publicPassResult((await examPassStatuses(this.db, row.exams, [row])).get(row.id));
        // Classification and aggregate scores are results, independent of discussion release.
        const questionVersion = await readExamQuestionVersion(this.db, row.exams.id);
        const personalitySummary = personalityResultSummary(questionVersion, row.metadata, row.total_score != null);
        // Never return exam configuration or submission metadata in a score summary.
        const publicAttempt = {
            pass_result: passResult,
            cpns_result: cpnsResult,
            id: row.id, ...publicStudentScores(shown, shown.exams),
            status: row.status, needs_manual_grading: row.needs_manual_grading,
            started_at: row.started_at, finished_at: row.finished_at,
            personal_end_time: row.personal_end_time,
            metadata: { dimension_scores: row.metadata?.dimension_scores || {} },
            exams: { id: row.exams.id, title: row.exams.title, show_results: true,
                question_bank_id: row.exams.question_bank_id, scoring_type: shown.exams.scoring_type,
                exam_type: row.exams.exam_type ?? null },
        };
        const bankId = row.exams?.question_bank_id;
        // Profil kepribadian adalah hasil, bukan kunci jawaban: skornya sudah
        // ikut di `publicAttempt.metadata`, jadi nama dimensi dan teks
        // interpretasinya mengikuti show_results, bukan izin pembahasan.
        const { dimensions, interpretations } = await this.loadPersonalityProfile(bankId);
        try {
            await assertAnswerKeysReleased(this.db, row.exams);
        } catch (error) {
            if (!(error instanceof ForbiddenException)) throw error;
            return {
                attempt: publicAttempt, answerKeysReleased: false,
                answerKeysMessage: error.message,
                dimensions, interpretations, personalitySummary, answers: [],
            };
        }

        const { data: answers, error } = await this.db
            .from('cbt_answers')
            .select(
                'id, selected_option_id, essay_answer, is_correct, score, question_id',
            )
            .eq('attempt_id', attemptId);

        if (error) throw new BadRequestException(error.message);
        // Review the full exam version, including questions with no saved answer.
        // Bank edits must not change the keys shown for an existing exam snapshot.
        const questions = await withQuestionTopics(this.db, questionVersion);
        const answersByQuestion = new Map(((answers as any[]) || []).map(answer => [answer.question_id, answer]));
        // TKP dinilai per poin: tidak ikut hitungan benar/salah.
        const pointsOnly = cpnsResult ? cpnsPersonalityQuestionIds(row.exams, questions) : new Set<string>();
        const explanations = await this.loadExplanations(questions.map((question: any) => question.id));

        return {
            attempt: publicAttempt,
            answerKeysReleased: true,
            answerKeysMessage: null,
            personalitySummary,
            topicAnalysis: buildTopicAnalysis(questions.filter(question => !pointsOnly.has(question.id)), [attemptId], ((answers as any[]) || []).map(answer => ({
                participantId: attemptId, questionId: answer.question_id,
                answered: hasStoredAnswer(answer), isCorrect: answer.is_correct,
            }))),
            dimensions,
            interpretations,
            answers: questions.map(question => {
                const answer = answersByQuestion.get(question.id);
                return {
                    id: answer?.id || `unanswered:${attemptId}:${question.id}`,
                    questionId: question.id,
                    selectedOptionId: answer?.selected_option_id ?? null,
                    essayAnswer: answer?.essay_answer ?? null,
                    isCorrect: answer ? answer.is_correct : false,
                    score: answer?.score ?? 0,
                    ...(pointsOnly.has(question.id) ? { pointsOnly: true } : {}),
                    question: {
                        id: question.id, topic: question.topic, question_text: question.question_text,
                        type: question.type, score_default: question.score_default,
                        metadata: question.metadata,
                        options: question.bank_question_options || [],
                        explanation: explanationOf(question, explanations.get(question.id)),
                    },
                };
            }),
        };
    }

    /**
     * Pembahasan tidak ikut salinan soal ujian (tidak memengaruhi nilai), jadi
     * dibaca dari bank soal. Soal yang sudah dihapus dari bank tetap memakai
     * `metadata.pembahasan` dari salinannya. Gagal baca = tanpa lampiran, bukan error.
     */
    private async loadExplanations(questionIds: string[]) {
        const rows = new Map<string, { html: string | null; pdfUrl: string | null; videoUrl: string | null; documentName: string | null }>();
        if (!questionIds.length) return rows;
        let data: any[];
        try {
            // Hanya ada/tidaknya file HTML yang dibaca, bukan isinya.
            data = await this.db.raw<any[]>(
                `SELECT id, explanation_html, explanation_pdf_url, explanation_video_url,
                        CASE WHEN COALESCE(btrim(explanation_document_html), '') <> ''
                             THEN COALESCE(NULLIF(btrim(explanation_document_name), ''), 'pembahasan.html') END AS document_name
                   FROM public.cbt_bank_questions WHERE id = ANY($1::uuid[])`,
                questionIds,
            );
        } catch {
            // Mis. migrasi file pembahasan belum dijalankan: tetap tampilkan teks/PDF/video.
            const { data: fallback, error } = await this.db.from('cbt_bank_questions')
                .select('id, explanation_html, explanation_pdf_url, explanation_video_url').in('id', questionIds);
            if (error) return rows;
            data = (fallback as any[]) || [];
        }
        for (const row of data || []) {
            rows.set(row.id, { html: row.explanation_html || null, pdfUrl: row.explanation_pdf_url || null,
                videoUrl: row.explanation_video_url || null, documentName: row.document_name || null });
        }
        return rows;
    }

    /**
     * File HTML pembahasan satu soal untuk siswa. Aturan aksesnya sama dengan
     * rincian jawaban: pengerjaan milik sendiri, selesai, hasil dibuka, dan
     * pembahasan sudah dirilis; soalnya harus bagian dari versi ujian ini.
     */
    async getExplanationDocument(user: AuthUser, attemptId: string, questionId: string) {
        const row = await this.readReviewableAttempt(user, attemptId);
        await assertAnswerKeysReleased(this.db, row.exams);
        const questions = await readExamQuestionVersion(this.db, row.exams.id);
        if (!questions.some((question: any) => question.id === questionId)) {
            throw new NotFoundException('Soal tidak termasuk dalam ujian ini.');
        }
        const { data, error } = await this.db.from('cbt_bank_questions')
            .select('id, explanation_document_html, explanation_document_name').eq('id', questionId).maybeSingle();
        if (error) throw new InternalServerErrorException('Pembahasan belum dapat dimuat. Silakan coba lagi.');
        const html = (data as any)?.explanation_document_html;
        if (typeof html !== 'string' || !html.trim()) throw new NotFoundException('Soal ini tidak memiliki file pembahasan.');
        return { html, name: (data as any).explanation_document_name || 'pembahasan.html' };
    }

    /**
     * Dimensi dan interpretasi kepribadian, dibatasi ke bank soal ujian ini.
     * Versi lama membaca SELURUH `cbt_question_dimensions` tanpa filter, yang
     * berarti mengirimkan dimensi milik bank lain ke browser siswa.
     */
    private async loadPersonalityProfile(bankId: string | null | undefined) {
        if (!bankId) return { dimensions: [] as any[], interpretations: [] as any[] };
        const [{ data: dimensions }, { data: interpretations }] = await Promise.all([
            this.db.from('cbt_question_dimensions').select('id, name').eq('bank_id', bankId),
            this.db.from('cbt_dimension_interpretations')
                .select('*, question_dimensions:cbt_question_dimensions!inner(bank_id)')
                .eq('question_dimensions.bank_id', bankId)
                .order('min_score', { ascending: true }),
        ]);
        return {
            dimensions: (dimensions as any[]) || [],
            interpretations: (interpretations as any[]) || [],
        };
    }
}
