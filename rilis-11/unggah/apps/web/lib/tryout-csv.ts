import type { TryoutRegistration } from './tryout-api';

/** Isian peserta yang diawali = + - @ diberi apostrof agar tidak dijalankan Excel sebagai rumus. */
function cell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function tryoutRegistrationsCsv(rows: TryoutRegistration[]): string {
  const header = ['Nama lengkap', 'Email', 'Asal sekolah', 'Kota/kabupaten', 'Provinsi', 'WhatsApp orang tua/wali',
    'Izin orang tua/wali', 'Info program Unelma', 'Waktu daftar (WIB)'];
  const time = (value: string) => new Date(value).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', dateStyle: 'short', timeStyle: 'short' });
  const lines = rows.map(row => [row.full_name, row.email, row.school_name, row.city, row.province, row.guardian_whatsapp || '',
    time(row.guardian_consent_at), row.marketing_opt_in ? 'Bersedia' : 'Tidak', time(row.created_at)]);
  // BOM membuat Excel membaca huruf beraksen dengan benar.
  return '\uFEFF' + [header, ...lines].map(line => line.map(cell).join(',')).join('\r\n');
}
