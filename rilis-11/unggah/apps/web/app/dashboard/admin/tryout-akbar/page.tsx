'use client';

import { TRYOUT_AKBAR, tryoutDateLabel, validateTryoutSchedule, type TryoutSchedule } from '@acca-cbt/shared';
import { Download, ExternalLink, Search } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { tryoutRegistrationsCsv } from '@/lib/tryout-csv';
import { getTryoutRegistrations, updateTryoutSchedule, type TryoutRegistration } from '@/lib/tryout-api';

const dateTime = (value: string) => new Date(value).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' });

const SCHEDULE_FIELDS: Array<[keyof TryoutSchedule, string]> = [
  ['registration_close_date', 'Batas daftar (23.59 WIB)'], ['event_date', 'Hari try out'], ['result_date', 'Hasil paling lambat'],
];

function ScheduleForm({ initial, onSaved }: { initial: TryoutSchedule; onSaved: (schedule: TryoutSchedule, open: boolean) => void }) {
  const [draft, setDraft] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const changed = SCHEDULE_FIELDS.some(([key]) => draft[key] !== initial[key]);

  async function save(event: FormEvent) {
    event.preventDefault();
    const { value, error } = validateTryoutSchedule(draft);
    if (error) { setStatus({ ok: false, text: error }); return; }
    setSaving(true);
    setStatus(null);
    const result = await updateTryoutSchedule(value);
    setSaving(false);
    if (!result.success) { setStatus({ ok: false, text: result.error }); return; }
    setStatus({ ok: true, text: 'Jadwal tersimpan dan sudah tampil di laman.' });
    onSaved(result.schedule, result.open);
  }

  return <form onSubmit={save} className="rounded-2xl border border-slate-200 bg-white p-5">
    <h2 className="text-lg font-bold">Jadwal di laman</h2>
    <p className="mt-1 text-sm text-slate-500">Mengubah tanggal di laman pendaftaran dan beranda saja. Jam buka ujiannya tetap diatur di menu ujian.</p>
    <div className="mt-4 flex flex-wrap items-end gap-4">
      {SCHEDULE_FIELDS.map(([key, label]) => <label key={key} className="text-sm font-semibold">{label}
        <input type="date" required value={draft[key]} onChange={event => { setDraft(previous => ({ ...previous, [key]: event.target.value })); setStatus(null); }}
          className="mt-1.5 block rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal" /></label>)}
      <button type="submit" disabled={saving || !changed} className="rounded-xl bg-[#030C4D] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50">{saving ? 'Menyimpan…' : 'Simpan jadwal'}</button>
    </div>
    {status && <p role={status.ok ? 'status' : 'alert'} className={`mt-3 text-sm ${status.ok ? 'text-emerald-700' : 'text-red-700'}`}>{status.text}</p>}
  </form>;
}

export default function AdminTryoutPage() {
  const [schedule, setSchedule] = useState<TryoutSchedule | null>(null);
  const [rows, setRows] = useState<TryoutRegistration[]>([]);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    void getTryoutRegistrations().then(result => {
      if (!active) return;
      if (result.success) { setRows(result.registrations); setOpen(result.open); setSchedule(result.schedule); }
      else setError(result.error);
      setLoading(false);
    });
    return () => { active = false; };
  }, []);

  const visible = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase('id-ID');
    return needle ? rows.filter(row => [row.full_name, row.school_name, row.city, row.province, row.email]
      .some(value => value.toLocaleLowerCase('id-ID').includes(needle))) : rows;
  }, [rows, query]);

  function download() {
    const url = URL.createObjectURL(new Blob([tryoutRegistrationsCsv(rows)], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'peserta-try-out-akbar.csv';
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return <main className="mx-auto max-w-7xl space-y-5 pb-16 text-slate-900">
    <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5">
      <div>
        <h2 className="text-lg font-bold">{loading ? 'Memuat peserta…' : error ? 'Peserta belum dapat dimuat' : `${rows.length} peserta terdaftar`}</h2>
        <p className="mt-1 text-sm text-slate-500">{!schedule ? '' : open ? `Pendaftaran dibuka sampai ${tryoutDateLabel(schedule.registration_close_date)}, pukul 23.59 WIB. ` : 'Pendaftaran sudah ditutup. '}Tugaskan ujiannya ke kelas “{TRYOUT_AKBAR.className}”.</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Link href={TRYOUT_AKBAR.path} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold"><ExternalLink size={16} /> Lihat laman</Link>
        <button type="button" onClick={download} disabled={!rows.length} className="inline-flex items-center gap-2 rounded-xl bg-[#030C4D] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50"><Download size={16} /> Unduh CSV</button>
      </div>
    </section>

    {error && <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}

    {schedule && <ScheduleForm initial={schedule} onSaved={(next, nextOpen) => { setSchedule(next); setOpen(nextOpen); }} />}

    {!loading && !error && <section className="rounded-2xl border border-slate-200 bg-white p-5">
      <label className="flex max-w-md items-center gap-2 rounded-xl border border-slate-300 px-3 py-2.5 text-slate-500"><Search size={16} />
        <input value={query} onChange={event => setQuery(event.target.value)} aria-label="Cari peserta" placeholder="Cari nama, sekolah, atau kota" className="w-full bg-transparent text-sm text-slate-900 outline-none" /></label>
      {visible.length ? <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[820px] text-left text-sm">
        <thead className="border-b border-slate-200 text-slate-500"><tr>{['Nama', 'Asal sekolah', 'Kota dan provinsi', 'WhatsApp wali', 'Info program', 'Waktu daftar'].map(name => <th key={name} className="py-2.5 pr-4 font-semibold">{name}</th>)}</tr></thead>
        <tbody className="divide-y divide-slate-100">{visible.map(row => <tr key={row.id} className="align-top">
          <td className="py-3 pr-4"><span className="font-semibold">{row.full_name}</span><span className="block text-xs text-slate-500">{row.email}</span></td>
          <td className="py-3 pr-4">{row.school_name}</td><td className="py-3 pr-4">{row.city}, {row.province}</td>
          <td className="py-3 pr-4">{row.guardian_whatsapp || '-'}</td><td className="py-3 pr-4">{row.marketing_opt_in ? 'Bersedia' : 'Tidak'}</td>
          <td className="whitespace-nowrap py-3 pr-4">{dateTime(row.created_at)}</td>
        </tr>)}</tbody></table></div>
        : <p className="mt-4 rounded-lg border border-dashed border-slate-200 p-6 text-sm text-slate-500">{rows.length ? 'Tidak ada peserta yang cocok.' : 'Belum ada peserta yang mendaftar.'}</p>}
    </section>}
  </main>;
}
