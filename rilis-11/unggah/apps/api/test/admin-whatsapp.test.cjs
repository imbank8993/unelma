const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
require('ts-node').register({ project: path.resolve(__dirname, '../tsconfig.json'), transpileOnly: true });
const { getDashboardMenu } = require('../../web/lib/dashboard-navigation.ts');

const read = file => fs.readFileSync(path.resolve(__dirname, '../../..', file), 'utf8');
const chat = role => getDashboardMenu(role).find(item => item.label === 'Chat Admin');

test('menu Chat Admin siswa langsung menuju WhatsApp Admin', () => {
  const url = new URL(chat('Siswa').href);
  assert.match(url.origin + url.pathname, /^https:\/\/wa\.me\/62\d{9,12}$/);
  assert.match(url.searchParams.get('text'), /^Halo Admin Unelma, /);
  // Nomornya sama dengan footer halaman depan.
  assert.ok(read('apps/web/app/components/landing/LandingFooter.tsx').includes(url.origin + url.pathname));
});

test('menu Chat Admin hanya ada untuk Siswa', () => {
  for (const role of ['Admin', 'Superadmin', 'Proktor', 'Pengawas']) assert.equal(chat(role), undefined, role);
});

test('tombol WhatsApp terpasang di luar dashboard, di bawah lapisan menu', () => {
  assert.match(read('apps/web/app/layout.tsx'), /<WhatsAppButton \/>/);
  const button = read('apps/web/app/components/WhatsAppButton.tsx');
  assert.match(button, /\^\\\/dashboard.*return null/);
  assert.match(button, /href=\{ADMIN_WHATSAPP_LINK\} target="_blank" rel="noopener noreferrer"/);
  assert.match(button, /fixed z-30 /);
});

test('tautan luar di sidebar dibuka di tab baru', () => {
  assert.match(read('apps/web/app/components/Sidebar.tsx'), /item\.href\.startsWith\('https:'\) \? \{ target: '_blank', rel: 'noopener noreferrer' \}/);
});
