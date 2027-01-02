import { BadRequestException, ConflictException, ForbiddenException, GoneException, Injectable } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import {
  TRYOUT_AKBAR, isTryoutRegistrationOpen, validateTryoutRegistration, validateTryoutSchedule,
  type AuthUser, type TryoutSchedule,
} from '@acca-cbt/shared';
import { advisoryTransactionLock } from '../common/transaction-lock';
import { PrismaService } from '../prisma/prisma.service';

type Queryable = { $queryRawUnsafe<T = unknown>(sql: string, ...params: unknown[]): Promise<T> };

export interface TryoutRegistrationRow {
  id: string;
  email: string;
  full_name: string;
  school_name: string;
  city: string;
  province: string;
  guardian_whatsapp: string | null;
  guardian_consent_at: Date;
  marketing_opt_in: boolean;
  created_at: Date;
}

const COLUMNS = `id, email, full_name, school_name, city, province, guardian_whatsapp,
  guardian_consent_at, marketing_opt_in, created_at`;

/**
 * Pendaftaran Try Out Akbar. Pendaftar langsung menjadi anggota satu kelas
 * tambahan, sehingga akses ujiannya memakai penugasan kelas yang sudah ada.
 */
@Injectable()
export class TryoutService {
  constructor(private readonly prisma: PrismaService) {}

  private hasRole(user: AuthUser, ...wanted: string[]): boolean {
    return (user.roles || []).some(role => wanted.includes(String(role).toUpperCase()));
  }

  assertAdmin(user: AuthUser): void {
    if (!user.isPlatformAdmin && user.resolved?.superadmin !== true && !this.hasRole(user, 'ADMIN', 'SUPERADMIN')) {
      throw new ForbiddenException('Hanya Admin yang dapat mengelola Try Out Akbar.');
    }
  }

  /** Jadwal dari Admin; nilai bawaan dipakai bila belum pernah diubah. */
  async schedule(): Promise<TryoutSchedule> {
    const [row] = await this.prisma.$queryRawUnsafe<{ value: unknown }[]>(
      'SELECT value FROM public.acca_settings WHERE key = $1 LIMIT 1', TRYOUT_AKBAR.scheduleSettingKey);
    const { value, error } = validateTryoutSchedule(row?.value);
    return error ? { ...TRYOUT_AKBAR.defaultSchedule } : value;
  }

  async publicSchedule() {
    const schedule = await this.schedule();
    return { schedule, open: isTryoutRegistrationOpen(schedule) };
  }

  async updateSchedule(user: AuthUser, body: unknown) {
    this.assertAdmin(user);
    const { value, error } = validateTryoutSchedule(body);
    if (error) throw new BadRequestException(error);
    await this.prisma.$executeRawUnsafe(`
      INSERT INTO public.acca_settings (key, value, updated_at) VALUES ($1, $2::jsonb, now())
      ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
      TRYOUT_AKBAR.scheduleSettingKey, JSON.stringify(value));
    return { schedule: value, open: isTryoutRegistrationOpen(value) };
  }

  async mine(user: AuthUser) {
    const [registration] = await this.prisma.$queryRawUnsafe<TryoutRegistrationRow[]>(`
      SELECT ${COLUMNS} FROM public.cbt_tryout_registrations
      WHERE event_key = $1 AND user_id = $2::uuid LIMIT 1`, TRYOUT_AKBAR.eventKey, user.id);
    return {
      open: isTryoutRegistrationOpen(await this.schedule()),
      email: user.email,
      full_name: user.fullName || '',
      is_student: this.hasRole(user, 'SISWA'),
      registration: registration || null,
    };
  }

  async register(user: AuthUser, body: unknown) {
    if (!isTryoutRegistrationOpen(await this.schedule())) throw new GoneException('Pendaftaran sudah ditutup.');
    // Hanya peran Siswa yang dapat mengerjakan ujian.
    if (!this.hasRole(user, 'SISWA')) {
      throw new ForbiddenException('Pendaftaran hanya untuk akun Siswa. Masuk dengan akun Google lain.');
    }
    const { value, errors } = validateTryoutRegistration(body);
    const firstError = Object.values(errors)[0];
    if (firstError) throw new BadRequestException(firstError);

    return this.prisma.$transaction(async tx => {
      const [registration] = await tx.$queryRawUnsafe<TryoutRegistrationRow[]>(`
        INSERT INTO public.cbt_tryout_registrations
          (event_key, user_id, email, full_name, school_name, city, province,
           guardian_whatsapp, guardian_consent_at, marketing_opt_in)
        VALUES ($1, $2::uuid, $3, $4, $5, $6, $7, $8, now(), $9::boolean)
        ON CONFLICT (event_key, user_id) DO NOTHING
        RETURNING ${COLUMNS}`,
        TRYOUT_AKBAR.eventKey, user.id, user.email, value.full_name, value.school_name, value.city,
        value.province, value.guardian_whatsapp || null, value.marketing_opt_in);
      if (!registration) throw new ConflictException('Akun ini sudah terdaftar di Try Out Akbar.');

      const classId = await this.ensureClass(tx, user.organizationId);
      await tx.$executeRawUnsafe(`
        INSERT INTO public.cbt_additional_class_members (class_id, user_id)
        SELECT $1::uuid, $2::uuid
        WHERE NOT EXISTS (SELECT 1 FROM public.cbt_additional_class_members
          WHERE class_id = $1::uuid AND user_id = $2::uuid)`, classId, user.id);
      return { registration };
    });
  }

  private async findClass(db: Queryable, organizationId: string): Promise<string | null> {
    const [row] = await db.$queryRawUnsafe<{ id: string }[]>(`
      SELECT id FROM public.cbt_additional_classes
      WHERE organization_id = $1::uuid AND client_request_id = $2::uuid LIMIT 1`,
      organizationId, TRYOUT_AKBAR.classRequestId);
    return row?.id || null;
  }

  /** Kelas dibuat oleh pendaftar pertama; kunci mencegah dua kelas kembar. */
  private async ensureClass(tx: Queryable, organizationId: string): Promise<string> {
    const existing = await this.findClass(tx, organizationId);
    if (existing) return existing;
    await advisoryTransactionLock(
      { raw: (sql: string, ...params: unknown[]) => tx.$queryRawUnsafe(sql, ...params) } as never,
      `tryout-class:${TRYOUT_AKBAR.eventKey}`,
    );
    const created = await this.findClass(tx, organizationId);
    if (created) return created;
    const [row] = await tx.$queryRawUnsafe<{ id: string }[]>(`
      INSERT INTO public.cbt_additional_classes (organization_id, name, join_code, client_request_id)
      VALUES ($1::uuid, $2, $3, $4::uuid) RETURNING id`,
      organizationId, TRYOUT_AKBAR.className, randomBytes(4).toString('hex').toUpperCase(), TRYOUT_AKBAR.classRequestId);
    return row.id;
  }

  async list(user: AuthUser) {
    this.assertAdmin(user);
    const registrations = await this.prisma.$queryRawUnsafe<TryoutRegistrationRow[]>(`
      SELECT ${COLUMNS} FROM public.cbt_tryout_registrations
      WHERE event_key = $1 ORDER BY created_at DESC`, TRYOUT_AKBAR.eventKey);
    return { ...(await this.publicSchedule()), class_name: TRYOUT_AKBAR.className, registrations };
  }
}
