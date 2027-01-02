import { TRYOUT_AKBAR, tryoutScheduleLabels, type TryoutSchedule } from '@acca-cbt/shared';
import type { Metadata } from 'next';
import { cache } from 'react';
import { nestFetchInternal } from '@/lib/nest-api';
import TryoutAkbarPage from './TryoutAkbarPage';

// Jadwal dapat diubah Admin kapan saja, jadi laman tidak dibekukan saat build.
export const dynamic = 'force-dynamic';

/** Bila API tidak menjawab, laman tetap tampil dengan jadwal bawaan. */
const loadSchedule = cache(async (): Promise<TryoutSchedule> => {
  const { status, body } = await nestFetchInternal<{ schedule?: TryoutSchedule }>('/tryout-akbar/schedule');
  return status === 200 && body?.schedule ? body.schedule : TRYOUT_AKBAR.defaultSchedule;
});

export async function generateMetadata(): Promise<Metadata> {
  const labels = tryoutScheduleLabels(await loadSchedule());
  const title = 'Try Out SNMB MAN IC 2027 Gratis | Unelma';
  const description = `Try out online gratis untuk siswa kelas 9, ${labels.eventDate}. ${TRYOUT_AKBAR.questionCount} soal, ${TRYOUT_AKBAR.durationMinutes} menit, mengikuti pola tes 2026. Daftar sampai ${labels.registrationCloseShort}.`;
  return {
    title: { absolute: title },
    description,
    openGraph: { title, description, url: TRYOUT_AKBAR.shareUrl, locale: 'id_ID', type: 'website' },
  };
}

export default async function Page() {
  return <TryoutAkbarPage schedule={await loadSchedule()} />;
}
