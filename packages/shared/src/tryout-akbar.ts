/**
 * Semua nilai acara Try Out Akbar ada di sini dan dipakai bersama oleh web dan API.
 * Tanggal acara, batas daftar, dan tanggal hasil diubah Admin dari dashboard;
 * `defaultSchedule` hanya dipakai selama Admin belum pernah mengubahnya.
 */
export const TRYOUT_AKBAR = {
  /** Kunci pendaftaran di database. Ganti untuk acara berikutnya agar pesertanya terpisah. */
  eventKey: 'try-out-akbar-snmb-2027',
  /** Kelas tambahan yang dibuat otomatis; ujian ditugaskan ke kelas ini. */
  className: 'Try Out Akbar SNMB MAN IC 2027',
  /** Penanda tetap kelas di atas (cbt_additional_classes.client_request_id). */
  classRequestId: '7b0c1f52-6d0e-4a3b-9c1d-2027011700a1',
  path: '/try-out-akbar',
  shareUrl: 'https://unelma.id/try-out-akbar',

  /** Baris `acca_settings` tempat jadwal dari Admin disimpan. */
  scheduleSettingKey: 'tryout_akbar_schedule',
  defaultSchedule: { event_date: '2027-01-17', registration_close_date: '2027-01-16', result_date: '2027-01-21' },
  latestStartLabel: '20.00 waktu setempat',
  snmbRegistrationCloseLabel: '31 Januari 2027',
  /** CBT SNMB MAN IC yang asli; dasar hitungan "sekian hari sebelum CBT". */
  cbtDate: '2027-02-12',

  questionCount: 250,
  durationMinutes: 220,

  /** Nomor WhatsApp publik Unelma, sama dengan yang ada di kaki beranda. */
  adminWhatsapp: '6285151263063',
  adminWhatsappLabel: '0851-5126-3063',

  /** Peringkat peserta dan rekap nilai sekolah; disanggupi penyelenggara 2 Januari 2027. */
  showRanking: true,
  showSchoolRecap: true,
} as const;

export const INDONESIA_PROVINCES = [
  'Aceh', 'Sumatera Utara', 'Sumatera Barat', 'Riau', 'Kepulauan Riau', 'Jambi', 'Sumatera Selatan',
  'Kepulauan Bangka Belitung', 'Bengkulu', 'Lampung', 'Banten', 'DKI Jakarta', 'Jawa Barat', 'Jawa Tengah',
  'DI Yogyakarta', 'Jawa Timur', 'Bali', 'Nusa Tenggara Barat', 'Nusa Tenggara Timur', 'Kalimantan Barat',
  'Kalimantan Tengah', 'Kalimantan Selatan', 'Kalimantan Timur', 'Kalimantan Utara', 'Sulawesi Utara',
  'Gorontalo', 'Sulawesi Tengah', 'Sulawesi Barat', 'Sulawesi Selatan', 'Sulawesi Tenggara', 'Maluku',
  'Maluku Utara', 'Papua', 'Papua Barat', 'Papua Barat Daya', 'Papua Selatan', 'Papua Tengah', 'Papua Pegunungan',
] as const;

export interface TryoutRegistrationInput {
  full_name: string;
  school_name: string;
  city: string;
  province: string;
  guardian_whatsapp: string;
  guardian_consent: boolean;
  marketing_opt_in: boolean;
}

export type TryoutRegistrationErrors = Partial<Record<keyof TryoutRegistrationInput, string>>;

/** Tanggal `YYYY-MM-DD`. Pendaftaran ditutup pukul 23.59 WIB pada `registration_close_date`. */
export interface TryoutSchedule {
  event_date: string;
  registration_close_date: string;
  result_date: string;
}

const DAY_MS = 86_400_000;
const DAYS = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const MONTHS = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

const isDate = (value: unknown): value is string => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
};

/** Contoh: `Minggu, 17 Januari 2027`, atau `17 Januari` bila `short`. */
export function tryoutDateLabel(date: string, short = false): string {
  const parsed = new Date(`${date}T00:00:00Z`);
  const dayMonth = `${parsed.getUTCDate()} ${MONTHS[parsed.getUTCMonth()]}`;
  return short ? dayMonth : `${DAYS[parsed.getUTCDay()]}, ${dayMonth} ${parsed.getUTCFullYear()}`;
}

/** Periksa jadwal dari Admin; `error` kosong berarti boleh disimpan. */
export function validateTryoutSchedule(raw: unknown): { value: TryoutSchedule; error: string } {
  const source = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const value = {
    event_date: source.event_date, registration_close_date: source.registration_close_date, result_date: source.result_date,
  } as TryoutSchedule;
  let error = '';
  if (!isDate(value.event_date) || !isDate(value.registration_close_date) || !isDate(value.result_date)) error = 'Isi ketiga tanggal dengan benar.';
  else if (value.registration_close_date > value.event_date) error = 'Batas daftar tidak boleh setelah hari try out.';
  else if (value.result_date < value.event_date) error = 'Tanggal hasil tidak boleh sebelum hari try out.';
  else if (value.event_date >= TRYOUT_AKBAR.cbtDate) error = `Try out harus sebelum CBT SNMB, ${tryoutDateLabel(TRYOUT_AKBAR.cbtDate)}.`;
  return { value, error };
}

/** Semua teks tanggal di laman berasal dari sini agar tidak ada yang tertinggal saat jadwal berubah. */
export function tryoutScheduleLabels(schedule: TryoutSchedule) {
  const eventDate = tryoutDateLabel(schedule.event_date);
  return {
    eventDate,
    eventDateShort: tryoutDateLabel(schedule.event_date, true),
    eventDay: eventDate.split(',')[0],
    registrationClose: tryoutDateLabel(schedule.registration_close_date),
    registrationCloseShort: tryoutDateLabel(schedule.registration_close_date, true),
    resultShort: tryoutDateLabel(schedule.result_date, true),
    daysBeforeCbt: Math.round((Date.parse(TRYOUT_AKBAR.cbtDate) - Date.parse(schedule.event_date)) / DAY_MS),
  };
}
export type TryoutScheduleLabels = ReturnType<typeof tryoutScheduleLabels>;

export function isTryoutRegistrationOpen(schedule: TryoutSchedule, now: number = Date.now()): boolean {
  return now < Date.parse(`${schedule.registration_close_date}T00:00:00+07:00`) + DAY_MS;
}

const text = (value: unknown) => (typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '');

/** Aturan isian yang sama untuk browser dan server. */
export function validateTryoutRegistration(raw: unknown): {
  value: TryoutRegistrationInput;
  errors: TryoutRegistrationErrors;
} {
  const source = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const value: TryoutRegistrationInput = {
    full_name: text(source.full_name),
    school_name: text(source.school_name),
    city: text(source.city),
    province: text(source.province),
    guardian_whatsapp: text(source.guardian_whatsapp).replace(/[\s.-]/g, '').replace(/^\+?62(?=8)/, '0'),
    guardian_consent: source.guardian_consent === true,
    marketing_opt_in: source.marketing_opt_in === true,
  };
  const errors: TryoutRegistrationErrors = {};
  const length = (key: 'full_name' | 'school_name' | 'city', label: string, max: number) => {
    if (!value[key]) errors[key] = 'Bagian ini belum diisi.';
    else if (value[key].length < 3 || value[key].length > max) errors[key] = `${label} harus 3–${max} huruf.`;
  };
  length('full_name', 'Nama lengkap', 100);
  length('school_name', 'Asal sekolah', 120);
  length('city', 'Kota/kabupaten', 100);
  if (!value.province) errors.province = 'Bagian ini belum diisi.';
  else if (!(INDONESIA_PROVINCES as readonly string[]).includes(value.province)) errors.province = 'Pilih provinsi dari daftar.';
  if (value.guardian_whatsapp && !/^08\d{8,11}$/.test(value.guardian_whatsapp)) {
    errors.guardian_whatsapp = 'Periksa lagi nomor WhatsApp-nya. Contoh: 081234567890.';
  }
  if (!value.guardian_consent) errors.guardian_consent = 'Minta izin orang tua/wali dulu, lalu centang bagian ini.';
  return { value, errors };
}
