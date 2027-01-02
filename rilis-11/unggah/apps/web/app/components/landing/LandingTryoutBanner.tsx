'use client';

import { TRYOUT_AKBAR, tryoutScheduleLabels, type TryoutScheduleLabels } from '@acca-cbt/shared';
import { ArrowRight, CalendarDays, Clock, PencilLine } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { getTryoutSchedule } from '@/lib/tryout-api';

export interface TryoutInvite {
  /** `loading` tetap memakan tempat agar tombol lain tidak bergeser saat jadwal tiba. */
  status: 'loading' | 'open' | 'closed';
  labels: TryoutScheduleLabels;
}

/** Dibaca di browser agar beranda yang sudah di-build mengikuti jadwal terbaru dari Admin. */
export function useTryoutInvite(): TryoutInvite {
  const [invite, setInvite] = useState<TryoutInvite>(() => ({
    status: 'loading', labels: tryoutScheduleLabels(TRYOUT_AKBAR.defaultSchedule),
  }));
  useEffect(() => {
    let active = true;
    void getTryoutSchedule().then(result => {
      if (!active) return;
      if (result.success && result.open) setInvite({ status: 'open', labels: tryoutScheduleLabels(result.schedule) });
      else setInvite(current => ({ ...current, status: 'closed' }));
    });
    return () => { active = false; };
  }, []);
  return invite;
}

/** Ajakan ringkas untuk HP dan tablet; di laptop digantikan kartu di kanan. */
export function TryoutInviteStrip({ status, labels }: TryoutInvite) {
  if (status === 'closed') return null;
  return <Link href={TRYOUT_AKBAR.path}
    className={`flex max-w-lg items-center justify-between gap-4 rounded-2xl border-2 border-[#F8A01B] bg-amber-50 px-4 py-3 text-[#030C4D] transition-colors hover:bg-amber-100 lg:hidden ${status === 'loading' ? 'invisible' : ''}`}>
    <span className="min-w-0">
      <span className="block text-sm font-extrabold sm:text-base">Try Out Akbar SNMB MAN IC, gratis</span>
      <span className="mt-0.5 block text-xs text-slate-600 sm:text-sm">{labels.eventDate}, online dari rumah</span>
    </span>
    <span className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[#F8A01B] px-4 py-2.5 text-sm font-extrabold">
      Daftar <ArrowRight size={16} />
    </span>
  </Link>;
}

/** Kartu ajakan di kanan atas beranda pada layar laptop. */
export function TryoutInviteCard({ status, labels }: TryoutInvite) {
  if (status === 'closed') return null;
  const rows = [
    { icon: CalendarDays, label: 'Hari', value: labels.eventDate },
    { icon: Clock, label: 'Isi tes', value: `${TRYOUT_AKBAR.questionCount} soal, ${TRYOUT_AKBAR.durationMinutes} menit` },
    { icon: PencilLine, label: 'Pendaftaran', value: `Sampai ${labels.registrationClose}` },
  ];
  return <div className={`relative mx-auto hidden w-full max-w-md lg:col-span-6 lg:block ${status === 'loading' ? 'invisible' : ''}`}>
    <div className="absolute inset-6 rotate-3 rounded-[2.5rem] bg-gradient-to-br from-[#030C4D] to-[#2563EB]" aria-hidden="true" />
    <section aria-labelledby="tryout-invite-title" className="relative rounded-[2.5rem] border border-slate-200 bg-white p-7 text-[#030C4D] shadow-2xl shadow-slate-300/50">
      <h2 id="tryout-invite-title" className="text-2xl font-extrabold leading-snug">Try Out Akbar SNMB MAN IC</h2>
      <p className="mt-1 text-sm text-slate-600">Gratis untuk siswa kelas 9, online dari rumah.</p>
      <dl className="mt-5 space-y-3.5">
        {rows.map(({ icon: Icon, label, value }) => <div key={label} className="flex items-start gap-3">
          <Icon size={19} className="mt-0.5 shrink-0 text-[#F8A01B]" aria-hidden="true" />
          <div><dt className="text-xs text-slate-500">{label}</dt><dd className="text-sm font-bold">{value}</dd></div>
        </div>)}
      </dl>
      <Link href={TRYOUT_AKBAR.path} className="mt-6 flex items-center justify-center gap-2 rounded-2xl bg-[#F8A01B] px-6 py-3.5 text-sm font-extrabold transition-colors hover:bg-[#ffb545]">
        Daftar gratis <ArrowRight size={17} />
      </Link>
    </section>
  </div>;
}
