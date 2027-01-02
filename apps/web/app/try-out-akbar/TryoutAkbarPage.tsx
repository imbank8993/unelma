'use client';

import {
  TRYOUT_AKBAR as EVENT, isTryoutRegistrationOpen, tryoutScheduleLabels,
  type TryoutSchedule, type TryoutScheduleLabels,
} from '@acca-cbt/shared';
import { ArrowLeft, CalendarDays, ChevronDown, Clock, PencilLine } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import RegistrationPanel from './RegistrationPanel';

const adminLink = `https://wa.me/${EVENT.adminWhatsapp}?text=${encodeURIComponent('Halo Admin Unelma, saya mau bertanya tentang Try Out Akbar SNMB MAN IC.')}`;

const benefits = [
  { title: 'Latih kecepatan.', text: 'Rata-rata hanya 40 detik per soal potensi dan 72 detik per soal akademik.' },
  { title: 'Tahu bagian yang lemah.', text: 'Skor potensi dan akademik ditampilkan terpisah.' },
  ...(EVENT.showRanking ? [{ title: 'Lihat posisimu.', text: 'Bandingkan hasilmu dengan peserta lain.' }] : []),
];

const parts = [
  { name: 'Tes Potensi', topics: 'Kepribadian dan karakter, verbal, numerik, analitik dan figural', count: 150, time: '100 menit' },
  { name: 'Tes Akademik', topics: 'Penalaran Matematika, IPA, Literasi Keislaman, Bahasa Indonesia, Bahasa Inggris', count: 100, time: '120 menit' },
];

const stepsFor = (labels: TryoutScheduleLabels) => [
  { title: 'Masuk dengan akun Google', text: 'Akun Unelma dibuat otomatis, tanpa kata sandi baru.' },
  { title: 'Lengkapi data', text: `Paling lambat ${labels.registrationCloseShort} pukul 23.59 WIB.` },
  { title: 'Kerjakan', text: `Kapan saja pada ${labels.eventDateShort} dengan akun Google yang sama. Siapkan ${EVENT.durationMinutes} menit tanpa gangguan.` },
  { title: 'Lihat hasil', text: `Di akunmu, paling lambat ${labels.resultShort}.` },
];

const faqsFor = (labels: TryoutScheduleLabels): Array<[string, React.ReactNode]> => [
  ['Apakah benar-benar gratis?', 'Ya. Mendaftar, mengerjakan, dan melihat skor tidak dipungut biaya.'],
  ['Siapa yang boleh ikut?', 'Siswa kelas 9 MTs atau SMP yang ingin berlatih untuk tes MAN IC.'],
  ['Apakah harus sudah daftar SNMB?', `Tidak. Tapi pendaftaran SNMB jalur tes ditutup ${EVENT.snmbRegistrationCloseLabel}. Daftarnya terpisah, di snmb-madrasah.kemenag.go.id.`],
  ['Apakah hasilnya memengaruhi kelulusan SNMB?', 'Tidak. Try out ini hanya untuk latihan.'],
  ['Apakah soalnya sama dengan tes asli?', 'Tidak. Soalnya soal latihan dari Unelma, bukan bocoran dan bukan salinan soal ujian.'],
  ['Belum punya akun Google sendiri?', 'Boleh pakai akun orang tua. Satu akun untuk satu peserta, dan pakai akun yang sama saat try out.'],
  ['Jam berapa mulainya?', `Bebas, sepanjang hari ${labels.eventDate}. Mulai paling lambat pukul ${EVENT.latestStartLabel} supaya kamu mendapat waktu penuh ${EVENT.durationMinutes} menit. Mau suasananya mirip tes asli? Coba mulai pukul 07.30.`],
  ['Perlu menyiapkan apa?', 'HP atau laptop, internet yang stabil, kertas coretan, dan alat tulis. Jangan pakai kalkulator, supaya terbiasa.'],
  ['Bagaimana kalau ada kendala saat mengerjakan?', <>Hubungi admin di WhatsApp <a href={adminLink} target="_blank" rel="noopener noreferrer" className="font-bold text-[#030C4D] underline">{EVENT.adminWhatsappLabel}</a>.</>],
];

const heading = 'text-2xl font-extrabold tracking-tight text-[#030C4D] sm:text-3xl';
const cta = 'inline-flex items-center justify-center rounded-2xl bg-[#F8A01B] px-7 py-3.5 text-sm font-extrabold text-[#030C4D] hover:bg-[#ffb545] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F8A01B]';

export default function TryoutAkbarPage({ schedule }: { schedule: TryoutSchedule }) {
  const [open, setOpen] = useState(true);
  const labels = tryoutScheduleLabels(schedule);

  useEffect(() => {
    // Laman publik selalu terang, sama seperti beranda.
    const root = document.documentElement;
    const wasDark = root.classList.contains('dark');
    const previous = { scheme: root.style.colorScheme, background: root.style.backgroundColor };
    root.classList.remove('dark');
    root.style.colorScheme = 'light';
    root.style.backgroundColor = '#ffffff';
    const check = () => setOpen(isTryoutRegistrationOpen(schedule));
    const first = window.setTimeout(check, 0);
    const timer = window.setInterval(check, 30_000);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(timer);
      if (wasDark) root.classList.add('dark');
      root.style.colorScheme = previous.scheme;
      root.style.backgroundColor = previous.background;
    };
  }, [schedule]);

  return <main className="min-h-screen bg-white font-sans text-slate-900 [color-scheme:light]">
    <section className="bg-[#030C4D] text-white">
      <div className="mx-auto max-w-5xl px-4 pb-14 pt-5 sm:px-6 sm:pb-20">
        <nav className="flex items-center justify-between gap-4">
          <Link href="/" className="flex items-center gap-2.5 font-extrabold">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white"><Image src="/unelma-mark.png" alt="" width={32} height={32} className="object-contain" /></span>
            Unelma
          </Link>
          <Link href="/" className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-200 hover:text-white"><ArrowLeft size={16} /> Beranda</Link>
        </nav>
        <div className="mt-12 max-w-3xl sm:mt-16">
          <h1 className="text-balance text-4xl font-extrabold leading-[1.12] tracking-tight sm:text-5xl">
            Rasakan <span className="text-[#F8A01B]">{EVENT.questionCount} soal</span> dalam <span className="text-[#F8A01B]">{EVENT.durationMinutes} menit</span>, sebelum tes aslinya.
          </h1>
          <p className="mt-5 max-w-2xl text-base leading-relaxed text-slate-200 sm:text-lg">
            Try Out Akbar SNMB MAN IC untuk siswa kelas 9. Gratis, dikerjakan online dari rumah.
          </p>
          <a href="#daftar" className={`${cta} mt-8`}>{open ? 'Daftar gratis' : 'Lihat info pendaftaran'}</a>
        </div>
        <dl className="mt-12 grid gap-6 border-t border-white/20 pt-7 sm:grid-cols-3">
          {[
            { icon: CalendarDays, label: 'Hari', value: labels.eventDate },
            { icon: Clock, label: 'Waktu', value: `Bebas mulai kapan saja, paling lambat pukul ${EVENT.latestStartLabel}` },
            { icon: PencilLine, label: 'Pendaftaran', value: `Ditutup ${labels.registrationClose}, pukul 23.59 WIB` },
          ].map(item => <div key={item.label} className="flex gap-3">
            <item.icon size={20} className="mt-0.5 shrink-0 text-[#F8A01B]" />
            <div><dt className="text-sm text-slate-300">{item.label}</dt><dd className="mt-0.5 font-bold leading-snug">{item.value}</dd></div>
          </div>)}
        </dl>
        <p className="mt-8 text-sm text-slate-300">Format mengikuti pola tes 2026. Try out ini diselenggarakan Unelma, bukan Kemenag atau MAN IC.</p>
      </div>
    </section>

    <div className="mx-auto max-w-5xl space-y-16 px-4 py-14 sm:space-y-20 sm:px-6 sm:py-20">
      <section>
        <h2 className={`${heading} max-w-2xl text-balance`}>{labels.daysBeforeCbt} hari sebelum CBT, kamu masih sempat memperbaiki yang lemah.</h2>
        <div className={`mt-7 grid gap-6 ${benefits.length > 2 ? 'md:grid-cols-3' : 'md:grid-cols-2'}`}>
          {benefits.map(item => <div key={item.title} className="border-t-4 border-[#F8A01B] pt-4">
            <h3 className="font-extrabold text-[#030C4D]">{item.title}</h3>
            <p className="mt-1.5 leading-relaxed text-slate-600">{item.text}</p>
          </div>)}
        </div>
      </section>

      <section>
        <h2 className={heading}>Yang dikerjakan</h2>
        <div className="mt-6 divide-y divide-slate-200 rounded-2xl border border-slate-200">
          {parts.map(part => <div key={part.name} className="grid gap-2 p-5 sm:grid-cols-[1fr_auto] sm:items-center sm:gap-8">
            <div><h3 className="font-extrabold text-[#030C4D]">{part.name}</h3><p className="mt-1 leading-relaxed text-slate-600">{part.topics}</p></div>
            <p className="font-bold tabular-nums text-slate-900">{part.count} soal, {part.time}</p>
          </div>)}
          <div className="flex flex-wrap justify-between gap-2 rounded-b-2xl bg-amber-50 p-5 font-extrabold text-[#030C4D]">
            <span>Jumlah</span><span className="tabular-nums">{EVENT.questionCount} soal, {EVENT.durationMinutes} menit</span>
          </div>
        </div>
        <p className="mt-3 text-sm leading-relaxed text-slate-500">Jumlah soal dan waktu mengacu pada tes 2026. Juknis 2027/2028 tidak menyebut jumlah soal dan durasi. Pembagian materi disusun oleh Unelma.</p>
      </section>

      <section>
        <h2 className={heading}>Cara ikut</h2>
        <ol className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {stepsFor(labels).map((step, index) => <li key={step.title}>
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#030C4D] text-sm font-extrabold text-white">{index + 1}</span>
            <h3 className="mt-3 font-extrabold text-[#030C4D]">{step.title}</h3>
            <p className="mt-1 leading-relaxed text-slate-600">{step.text}</p>
          </li>)}
        </ol>
      </section>

      <section id="daftar" className="scroll-mt-6">
        <RegistrationPanel open={open} labels={labels} />
      </section>

      {EVENT.showSchoolRecap && <section className="flex flex-col gap-5 rounded-2xl bg-amber-50 p-6 sm:flex-row sm:items-center sm:justify-between sm:p-8">
        <div><h2 className="text-xl font-extrabold text-[#030C4D]">Punya siswa yang mau ke MAN IC?</h2>
          <p className="mt-1 text-slate-700">Sekolah dengan minimal 20 peserta mendapat rekap nilai siswanya, gratis.</p></div>
        <a href={adminLink} target="_blank" rel="noopener noreferrer" className="inline-flex shrink-0 justify-center rounded-2xl bg-[#030C4D] px-6 py-3.5 text-sm font-extrabold text-white">Hubungi admin</a>
      </section>}

      <section>
        <h2 className={heading}>Pertanyaan yang sering muncul</h2>
        <div className="mt-5 divide-y divide-slate-200 border-y border-slate-200">
          {faqsFor(labels).map(([question, answer]) => <details key={question} className="group py-1">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-4 font-bold text-slate-900 [&::-webkit-details-marker]:hidden">
              {question}<ChevronDown size={18} className="shrink-0 text-slate-500 transition-transform group-open:rotate-180" />
            </summary>
            <p className="max-w-3xl pb-5 leading-relaxed text-slate-600">{answer}</p>
          </details>)}
        </div>
      </section>

      {open && <section className="text-center">
        <h2 className={`${heading} text-balance`}>Tes aslinya cuma sekali. Latihannya bisa sekarang.</h2>
        <a href="#daftar" className={`${cta} mt-6`}>Daftar gratis</a>
      </section>}
    </div>
  </main>;
}
