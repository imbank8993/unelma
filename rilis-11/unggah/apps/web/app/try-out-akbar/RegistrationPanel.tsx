'use client';

import {
  INDONESIA_PROVINCES, TRYOUT_AKBAR as EVENT, validateTryoutRegistration,
  type TryoutRegistrationErrors, type TryoutRegistrationInput, type TryoutScheduleLabels,
} from '@acca-cbt/shared';
import { CheckCircle2, Loader2, Share2 } from 'lucide-react';
import Link from 'next/link';
import Script from 'next/script';
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { clearActiveRoleInStorage } from '@/lib/rbac';
import { clearSessionCache } from '@/lib/session';
import { getMyTryout, registerTryout, type MyTryout } from '@/lib/tryout-api';

const GOOGLE_CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || '15496733034-vlkqs2ft95fgi3nnkbdm7eiq6i1ommem.apps.googleusercontent.com';

type GoogleId = {
  initialize: (options: unknown) => void;
  renderButton: (element: HTMLElement, options: unknown) => void;
};
const googleId = () => (window as unknown as { google?: { accounts?: { id?: GoogleId } } }).google?.accounts?.id;

const EMPTY: TryoutRegistrationInput = {
  full_name: '', school_name: '', city: '', province: '', guardian_whatsapp: '',
  guardian_consent: false, marketing_opt_in: false,
};
const FIELD_ORDER: Array<keyof TryoutRegistrationInput> = ['full_name', 'school_name', 'city', 'province', 'guardian_whatsapp', 'guardian_consent'];

const shareLinkFor = (labels: TryoutScheduleLabels) => `https://wa.me/?text=${encodeURIComponent(
  `Aku ikut Try Out Akbar SNMB MAN IC, ${labels.eventDay} ${labels.eventDateShort}. Gratis dan online, ${EVENT.questionCount} soal dalam ${EVENT.durationMinutes} menit. Yang mau tes MAN IC, ikut yuk! Daftar sampai ${labels.registrationCloseShort} pakai akun Google: ${EVENT.shareUrl}`,
)}`;

const card = 'mx-auto max-w-2xl rounded-3xl border border-slate-200 bg-white p-6 shadow-lg shadow-slate-200/60 sm:p-9';
const title = 'text-2xl font-extrabold tracking-tight text-[#030C4D]';
const primary = 'inline-flex items-center justify-center gap-2 rounded-2xl bg-[#030C4D] px-6 py-3.5 text-sm font-extrabold text-white hover:bg-[#0a1a5c] disabled:opacity-60';

type View = { kind: 'loading' } | { kind: 'login' } | { kind: 'error'; text: string } | { kind: 'ready'; me: MyTryout };

export default function RegistrationPanel({ open, labels }: { open: boolean; labels: TryoutScheduleLabels }) {
  const [view, setView] = useState<View>({ kind: 'loading' });
  const [form, setForm] = useState<TryoutRegistrationInput>(EMPTY);
  const [errors, setErrors] = useState<TryoutRegistrationErrors>({});
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const [inAppBrowser, setInAppBrowser] = useState(false);
  const [googleLoaded, setGoogleLoaded] = useState(false);
  const googleButton = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    const result = await getMyTryout();
    if (!result.success) {
      setView(result.unauthorized ? { kind: 'login' } : { kind: 'error', text: result.error });
      return;
    }
    setForm(previous => ({ ...previous, full_name: previous.full_name || result.full_name }));
    setView({ kind: 'ready', me: result });
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      // Google menolak login di browser bawaan Instagram, Facebook, dan sejenisnya.
      setInAppBrowser(/Instagram|FBAN|FBAV|FB_IAB|musical_ly|BytedanceWebview|\bLine\//i.test(navigator.userAgent));
      if (googleId()) setGoogleLoaded(true);
      void load();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const signIn = useCallback(async (response: { credential?: string }) => {
    setMessage('');
    setView({ kind: 'loading' });
    try {
      const result = await fetch('/api/auth/google', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ credential: response.credential }),
      });
      const data = await result.json().catch(() => ({}));
      if (!result.ok || !data.success) throw new Error(data.error || 'Gagal masuk dengan akun Google.');
      clearSessionCache();
      clearActiveRoleInStorage();
      await load();
    } catch (error) {
      setMessage((error as Error).message);
      setView({ kind: 'login' });
    }
  }, [load]);

  const showGoogle = open && view.kind === 'login';
  useEffect(() => {
    const element = googleButton.current;
    const api = googleLoaded ? googleId() : undefined;
    if (!showGoogle || !element || !api) return;
    api.initialize({ client_id: GOOGLE_CLIENT_ID, callback: signIn });
    element.innerHTML = '';
    api.renderButton(element, { theme: 'outline', size: 'large', text: 'signin_with', locale: 'id', width: Math.min(element.offsetWidth || 300, 360) });
  }, [showGoogle, googleLoaded, signIn]);

  const update = <K extends keyof TryoutRegistrationInput>(key: K, value: TryoutRegistrationInput[K]) => {
    setForm(previous => ({ ...previous, [key]: value }));
    setErrors(previous => ({ ...previous, [key]: undefined }));
  };

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    const checked = validateTryoutRegistration(form);
    setErrors(checked.errors);
    setMessage('');
    const firstInvalid = FIELD_ORDER.find(key => checked.errors[key]);
    if (firstInvalid) { document.getElementById(`tryout-${firstInvalid}`)?.focus(); return; }
    setSaving(true);
    const result = await registerTryout(checked.value);
    if (result.success) {
      setView(previous => previous.kind === 'ready' ? { kind: 'ready', me: { ...previous.me, registration: result.registration } } : previous);
      document.getElementById('daftar')?.scrollIntoView({ behavior: 'smooth' });
    } else if (result.unauthorized) setView({ kind: 'login' });
    else setMessage(result.error);
    setSaving(false);
  }

  const registration = view.kind === 'ready' ? view.me.registration : null;
  let content: ReactNode;

  if (registration) {
    content = <div className="text-center">
      <CheckCircle2 size={48} className="mx-auto text-emerald-600" />
      <h2 className={`${title} mt-4`}>Kamu sudah terdaftar!</h2>
      <p className="mx-auto mt-3 max-w-lg leading-relaxed text-slate-600">
        Try out dibuka sepanjang hari {labels.eventDate}. Mulai paling lambat pukul {EVENT.latestStartLabel}. Masuk lagi ke unelma.id dengan akun Google ini: <strong className="break-all text-slate-900">{registration.email}</strong>
      </p>
      <div className="mt-7 flex flex-col justify-center gap-3 sm:flex-row">
        <a href={shareLinkFor(labels)} target="_blank" rel="noopener noreferrer" className={primary}><Share2 size={17} /> Bagikan ke WhatsApp</a>
        <Link href="/dashboard" className="inline-flex items-center justify-center rounded-2xl border border-slate-300 px-6 py-3.5 text-sm font-bold text-[#030C4D] hover:border-[#030C4D]">Buka dashboard</Link>
      </div>
      <p className="mt-5 text-sm text-slate-600"><strong>Ajak teman sekelasmu.</strong> Latihan lebih semangat kalau bareng.</p>
    </div>;
  } else if (view.kind === 'loading') {
    content = <p role="status" className="flex items-center justify-center gap-3 py-8 text-slate-600"><Loader2 size={20} className="animate-spin" /> Memuat pendaftaran…</p>;
  } else if (!open || (view.kind === 'ready' && !view.me.open)) {
    content = <div className="text-center"><h2 className={title}>Pendaftaran sudah ditutup.</h2>
      <p className="mt-3 text-slate-600">Sambil menunggu info berikutnya, latihan dulu di unelma.id.</p>
      <Link href="/" className={`${primary} mt-6`}>Latihan di Unelma</Link></div>;
  } else if (view.kind === 'error') {
    content = <div className="text-center"><h2 className={title}>Pendaftaran belum dapat dimuat</h2>
      <p role="alert" className="mt-3 text-slate-600">{view.text}</p>
      <button type="button" onClick={() => { setView({ kind: 'loading' }); void load(); }} className={`${primary} mt-6`}>Coba lagi</button></div>;
  } else if (view.kind === 'login') {
    content = <div className="text-center"><h2 className={title}>Masuk dulu, ya</h2>
      <p className="mx-auto mt-3 max-w-lg leading-relaxed text-slate-600">Pakai akun Google yang akan kamu gunakan saat try out. Belum punya akun Unelma? Akunnya dibuat otomatis saat pertama masuk.</p>
      {inAppBrowser && <p className="mx-auto mt-5 max-w-lg rounded-xl bg-amber-50 p-4 text-left text-sm leading-relaxed text-amber-950">Kamu membuka laman ini dari dalam aplikasi lain, dan Google biasanya menolak login di sini. Ketuk menu titik tiga, lalu pilih <strong>Buka di browser</strong>.</p>}
      {message && <p role="alert" className="mx-auto mt-5 max-w-lg rounded-xl bg-red-50 p-4 text-sm text-red-700">{message}</p>}
      <div ref={googleButton} className="mt-6 flex min-h-11 justify-center" />
      {!googleLoaded && <p className="mt-2 text-sm text-slate-500">Menyiapkan tombol Google…</p>}
    </div>;
  } else if (!view.me.is_student) {
    content = <div className="text-center"><h2 className={title}>Akun ini bukan akun Siswa</h2>
      <p className="mx-auto mt-3 max-w-lg leading-relaxed text-slate-600">Kamu masuk sebagai <strong className="break-all">{view.me.email}</strong>. Try out hanya bisa diikuti akun Siswa. Keluar dulu dari dashboard, lalu masuk dengan akun Google lain.</p>
      <Link href="/dashboard" className={`${primary} mt-6`}>Buka dashboard</Link></div>;
  } else {
    const inputClass = (key: keyof TryoutRegistrationInput) =>
      `mt-1.5 w-full rounded-xl border bg-white px-4 py-3 text-base text-slate-900 outline-none focus:border-[#030C4D] focus:ring-2 focus:ring-[#030C4D]/20 ${errors[key] ? 'border-red-500' : 'border-slate-300'}`;
    const errorText = (key: keyof TryoutRegistrationInput) => errors[key] &&
      <span id={`tryout-${key}-error`} role="alert" className="mt-1.5 block text-sm font-medium text-red-700">{errors[key]}</span>;
    const textInput = (key: 'full_name' | 'school_name' | 'city' | 'guardian_whatsapp', label: string, options: { help?: string; placeholder?: string; max?: number; tel?: boolean; complete?: string } = {}) =>
      <div><label htmlFor={`tryout-${key}`} className="text-sm font-bold text-slate-800">{label}</label>
        <input id={`tryout-${key}`} value={form[key]} onChange={event => update(key, event.target.value)} maxLength={options.max} placeholder={options.placeholder}
          type={options.tel ? 'tel' : 'text'} autoComplete={options.complete || 'off'} aria-invalid={!!errors[key]} aria-describedby={errors[key] ? `tryout-${key}-error` : undefined} className={inputClass(key)} />
        {errorText(key)}
        {options.help && <span className="mt-1.5 block text-sm text-slate-500">{options.help}</span>}</div>;

    content = <form onSubmit={submit} noValidate>
      <h2 className={title}>Sedikit lagi, lengkapi datamu</h2>
      <div className="mt-6 space-y-5">
        <div><span className="text-sm font-bold text-slate-800">Email</span>
          <p className="mt-1.5 break-all rounded-xl bg-slate-100 px-4 py-3 text-slate-700">{view.me.email}</p></div>
        {textInput('full_name', 'Nama lengkap', { max: 100, complete: 'name' })}
        {textInput('school_name', 'Asal sekolah', { max: 120, placeholder: 'Contoh: MTsN 1 Makassar' })}
        <div className="grid gap-5 sm:grid-cols-2">
          {textInput('city', 'Kota/kabupaten', { max: 100, placeholder: 'Contoh: Makassar' })}
          <div><label htmlFor="tryout-province" className="text-sm font-bold text-slate-800">Provinsi</label>
            <select id="tryout-province" value={form.province} onChange={event => update('province', event.target.value)} aria-invalid={!!errors.province} aria-describedby={errors.province ? 'tryout-province-error' : undefined} className={inputClass('province')}>
              <option value="">Pilih provinsi</option>{INDONESIA_PROVINCES.map(name => <option key={name}>{name}</option>)}
            </select>{errorText('province')}</div>
        </div>
        {textInput('guardian_whatsapp', 'Nomor WhatsApp orang tua/wali (boleh kosong)', { max: 20, tel: true, placeholder: '081234567890', help: 'Isi kalau mau menerima pengingat lewat WhatsApp.' })}
        <div><label className="flex cursor-pointer items-start gap-3 text-sm leading-relaxed text-slate-700">
          <input id="tryout-guardian_consent" type="checkbox" checked={form.guardian_consent} onChange={event => update('guardian_consent', event.target.checked)} aria-invalid={!!errors.guardian_consent} aria-describedby={errors.guardian_consent ? 'tryout-guardian_consent-error' : undefined} className="mt-0.5 h-5 w-5 shrink-0 accent-[#030C4D]" />
          <span>Orang tua/wali saya mengizinkan saya ikut dan menyetujui data ini dipakai untuk pendaftaran, pelaksanaan, dan pengiriman hasil try out.</span>
        </label>{errorText('guardian_consent')}</div>
        <label className="flex cursor-pointer items-start gap-3 text-sm leading-relaxed text-slate-700">
          <input type="checkbox" checked={form.marketing_opt_in} onChange={event => update('marketing_opt_in', event.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-[#030C4D]" />
          <span>Orang tua/wali saya bersedia menerima info program Unelma. (Boleh dikosongkan)</span>
        </label>
        <p className="text-sm leading-relaxed text-slate-500">{EVENT.showRanking && 'Di daftar peringkat, kami hanya menampilkan nama depan dan asal sekolah. '}Kami tidak meminta NIK, NISN, atau kata sandi akun SNMB.</p>
      </div>
      {message && <p role="alert" className="mt-5 rounded-xl bg-red-50 p-4 text-sm text-red-700">{message}</p>}
      <button type="submit" disabled={saving} className={`${primary} mt-6 w-full`}>{saving ? <><Loader2 size={17} className="animate-spin" /> Menyimpan…</> : 'Ikut Try Out Akbar'}</button>
    </form>;
  }

  return <div className={card}>
    {open && <Script src="https://accounts.google.com/gsi/client" strategy="afterInteractive" onReady={() => setGoogleLoaded(true)} />}
    {content}
  </div>;
}
