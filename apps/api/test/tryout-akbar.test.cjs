const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
require('ts-node').register({ project: path.resolve(__dirname, '../tsconfig.json'), transpileOnly: true });
require('reflect-metadata');
const { TRYOUT_AKBAR, INDONESIA_PROVINCES, isTryoutRegistrationOpen, tryoutScheduleLabels, validateTryoutRegistration,
  validateTryoutSchedule } = require('@acca-cbt/shared');
const { TryoutService } = require('../src/tryout/tryout.service.ts');

const STUDENT = { id: '44444444-4444-4444-8444-444444444444', email: 'siswa@contoh.test', fullName: 'Siswa Uji',
  roles: ['SISWA'], organizationId: '55555555-5555-4555-8555-555555555555' };
const INPUT = { full_name: 'Siswa Uji', school_name: 'MTsN 1 Makassar', city: 'Makassar', province: 'Sulawesi Selatan',
  guardian_whatsapp: '', guardian_consent: true, marketing_opt_in: false };
const SCHEDULE = TRYOUT_AKBAR.defaultSchedule;
const CLOSES = Date.parse('2027-01-17T00:00:00+07:00');

function at(now, run) {
  const original = Date.now;
  Date.now = () => now;
  return Promise.resolve().then(run).finally(() => { Date.now = original; });
}

function fakeDatabase({ duplicate = false, classId = null } = {}) {
  const calls = [];
  const tx = {
    $queryRawUnsafe: async (sql, ...args) => {
      calls.push({ sql, args });
      if (sql.includes('INSERT INTO public.cbt_tryout_registrations')) return duplicate ? [] : [{ id: 'daftar' }];
      if (sql.includes('INSERT INTO public.cbt_additional_classes')) return [{ id: 'kelas-baru' }];
      if (sql.includes('FROM public.cbt_additional_classes')) return classId ? [{ id: classId }] : [];
      if (sql.includes('pg_advisory_xact_lock')) return [];
      throw new Error(`Query tidak dikenal: ${sql}`);
    },
    $executeRawUnsafe: async (sql, ...args) => { calls.push({ sql, args }); return 1; },
  };
  return { calls, prisma: { $transaction: run => run(tx), $queryRawUnsafe: async () => [] } };
}

test('pendaftaran bawaan ditutup tepat setelah 16 Januari 23.59 WIB', () => {
  assert.equal(isTryoutRegistrationOpen(SCHEDULE, CLOSES - 1000), true);
  assert.equal(isTryoutRegistrationOpen(SCHEDULE, CLOSES), false);
});

test('semua teks tanggal mengikuti jadwal', () => {
  assert.deepEqual(tryoutScheduleLabels(SCHEDULE), {
    eventDate: 'Minggu, 17 Januari 2027', eventDateShort: '17 Januari', eventDay: 'Minggu',
    registrationClose: 'Sabtu, 16 Januari 2027', registrationCloseShort: '16 Januari', resultShort: '21 Januari', daysBeforeCbt: 26,
  });
});

test('jadwal yang tidak masuk akal ditolak', () => {
  assert.equal(validateTryoutSchedule(SCHEDULE).error, '');
  assert.equal(validateTryoutSchedule({ ...SCHEDULE, registration_close_date: SCHEDULE.event_date }).error, '');
  assert.match(validateTryoutSchedule({ ...SCHEDULE, registration_close_date: '2027-01-18' }).error, /Batas daftar/);
  assert.match(validateTryoutSchedule({ ...SCHEDULE, result_date: '2027-01-16' }).error, /Tanggal hasil/);
  assert.match(validateTryoutSchedule({ ...SCHEDULE, event_date: '2027-02-12', result_date: '2027-02-13' }).error, /sebelum CBT/);
  for (const event_date of ['2027-02-31', '', null, '17 Januari']) assert.ok(validateTryoutSchedule({ ...SCHEDULE, event_date }).error);
  assert.ok(validateTryoutSchedule(undefined).error);
});

test('jadwal hanya diubah Admin dan langsung menentukan buka tutupnya pendaftaran', () => at(CLOSES, async () => {
  let saved;
  const service = new TryoutService({
    $queryRawUnsafe: async () => saved ? [{ value: saved }] : [],
    $executeRawUnsafe: async (sql, key, value) => { assert.equal(key, TRYOUT_AKBAR.scheduleSettingKey); saved = JSON.parse(value); return 1; },
  });
  const later = { event_date: '2027-01-24', registration_close_date: '2027-01-23', result_date: '2027-01-28' };
  assert.deepEqual(await service.publicSchedule(), { schedule: SCHEDULE, open: false });
  await assert.rejects(service.updateSchedule(STUDENT, later), /Hanya Admin/);
  await assert.rejects(service.updateSchedule({ ...STUDENT, roles: ['ADMIN'] }, { ...later, result_date: 'besok' }), /ketiga tanggal/);
  assert.equal(saved, undefined);
  await service.updateSchedule({ ...STUDENT, roles: ['ADMIN'] }, { ...later, lain: 'diabaikan' });
  assert.deepEqual(saved, later);
  assert.deepEqual(await service.publicSchedule(), { schedule: later, open: true });
}));

test('validasi isian mengikuti aturan formulir', () => {
  assert.equal(INDONESIA_PROVINCES.length, 38);
  assert.deepEqual(validateTryoutRegistration(INPUT).errors, {});
  assert.deepEqual(Object.keys(validateTryoutRegistration({}).errors).sort(),
    ['city', 'full_name', 'guardian_consent', 'province', 'school_name']);
  assert.ok(validateTryoutRegistration({ ...INPUT, guardian_whatsapp: '12345' }).errors.guardian_whatsapp);
  assert.equal(validateTryoutRegistration({ ...INPUT, guardian_whatsapp: '+62 812-3456-7890' }).value.guardian_whatsapp, '081234567890');
  assert.ok(validateTryoutRegistration({ ...INPUT, guardian_consent: 'true' }).errors.guardian_consent);
  assert.ok(validateTryoutRegistration({ ...INPUT, province: 'Atlantis' }).errors.province);
});

test('pendaftar pertama membuat kelas lalu menjadi anggotanya', () => at(CLOSES - 1000, async () => {
  const { calls, prisma } = fakeDatabase();
  const result = await new TryoutService(prisma).register(STUDENT, { ...INPUT, email: 'palsu@contoh.test', user_id: 'palsu' });
  assert.equal(result.registration.id, 'daftar');
  const insert = calls.find(call => call.sql.includes('INSERT INTO public.cbt_tryout_registrations'));
  assert.equal(insert.args[1], STUDENT.id);
  assert.equal(insert.args[2], STUDENT.email);
  assert.ok(calls.some(call => call.sql.includes('pg_advisory_xact_lock')));
  const member = calls.find(call => call.sql.includes('INSERT INTO public.cbt_additional_class_members'));
  assert.deepEqual(member.args, ['kelas-baru', STUDENT.id]);
}));

test('pendaftar berikutnya memakai kelas yang sudah ada', () => at(CLOSES - 1000, async () => {
  const { calls, prisma } = fakeDatabase({ classId: 'kelas-lama' });
  await new TryoutService(prisma).register(STUDENT, INPUT);
  assert.ok(!calls.some(call => call.sql.includes('INSERT INTO public.cbt_additional_classes')));
  assert.equal(calls.at(-1).args[0], 'kelas-lama');
}));

test('daftar dua kali, bukan siswa, isian salah, dan lewat batas ditolak', async () => {
  const blocked = new TryoutService({ $queryRawUnsafe: async () => [], $transaction: async () => { throw new Error('database tidak boleh dipakai'); } });
  await at(CLOSES - 1000, async () => {
    await assert.rejects(new TryoutService(fakeDatabase({ duplicate: true }).prisma).register(STUDENT, INPUT), /sudah terdaftar/);
    await assert.rejects(blocked.register({ ...STUDENT, roles: ['PROKTOR'] }, INPUT), /akun Siswa/);
    await assert.rejects(blocked.register(STUDENT, { ...INPUT, guardian_consent: false }), /izin orang tua/);
  });
  await at(CLOSES, () => assert.rejects(blocked.register(STUDENT, INPUT), /sudah ditutup/));
});

test('daftar peserta hanya terbuka untuk Admin', async () => {
  const service = new TryoutService({ $queryRawUnsafe: async () => [] });
  await assert.rejects(service.list(STUDENT), /Hanya Admin/);
  await assert.rejects(service.list({ ...STUDENT, roles: ['PROKTOR'] }), /Hanya Admin/);
  assert.deepEqual((await service.list({ ...STUDENT, roles: ['ADMIN'] })).registrations, []);
});
