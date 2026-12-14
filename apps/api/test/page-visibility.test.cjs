const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
require('ts-node').register({ project: path.resolve(__dirname, '../tsconfig.json'), transpileOnly: true });
const { fixtureDb } = require('./fixture-db.cjs');
const {
    HIDEABLE_PAGE_IDS,
    PAGE_VISIBILITY_SETTING_KEY,
    normalizePageVisibility,
    parsePageVisibility,
} = require('../src/common/page-visibility.ts');
const { SettingsService } = require('../src/settings/settings.service.ts');
const catalog = require('../../web/lib/page-visibility-catalog.ts');

const root = path.resolve(__dirname, '../../..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

test('API and web list the same hideable pages', () => {
    assert.deepEqual(catalog.HIDEABLE_PAGES.map((page) => page.id), [...HIDEABLE_PAGE_IDS]);
    assert.equal(catalog.PAGE_VISIBILITY_SETTING_KEY, PAGE_VISIBILITY_SETTING_KEY);
    // Admin tidak boleh bisa mengunci dirinya sendiri.
    for (const page of catalog.HIDEABLE_PAGES) {
        assert.ok(!page.paths.some((p) => p.startsWith('/dashboard/admin')), page.id);
    }
});

test('normalize keeps known ids, drops unknown ones, rejects bad shapes', () => {
    assert.deepEqual(
        normalizePageVisibility({ hidden: ['siswa.tokens', 'admin.everything', 'siswa.tokens', 'public.signup'] }),
        { hidden: ['siswa.tokens', 'public.signup'] },
    );
    assert.throws(() => normalizePageVisibility({ hidden: 'siswa.tokens' }));
    assert.throws(() => normalizePageVisibility({ hidden: [1] }));
    assert.throws(() => normalizePageVisibility(null));
    assert.deepEqual(parsePageVisibility(null), { hidden: [] });
    assert.deepEqual(parsePageVisibility('broken'), { hidden: [] });
});

test('settings service normalizes on save and reads back', async () => {
    const db = fixtureDb({ acca_settings: [] });
    const service = new SettingsService(db);
    await service.upsert(PAGE_VISIBILITY_SETTING_KEY, { hidden: ['proktor.exams', 'bogus'] });
    assert.deepEqual(db.tables.acca_settings[0].value, { hidden: ['proktor.exams'] });
    assert.deepEqual(await service.getPageVisibility(), { hidden: ['proktor.exams'] });
    await assert.rejects(service.upsert(PAGE_VISIBILITY_SETTING_KEY, { hidden: 'x' }));
});

test('hidden pages are blocked per role; admins never', () => {
    const hidden = ['siswa.schedule', 'siswa.learning', 'proktor.exams', 'public.signup'];
    assert.equal(catalog.findHiddenPage('/dashboard/siswa/schedule', 'Siswa', hidden)?.id, 'siswa.schedule');
    assert.equal(catalog.findHiddenPage('/dashboard/siswa/schedule/', 'Siswa', hidden)?.id, 'siswa.schedule');
    assert.equal(catalog.findHiddenPage('/dashboard/learning/abc', 'Siswa', hidden)?.id, 'siswa.learning');
    assert.equal(catalog.findHiddenPage('/dashboard/learning', 'Proktor', hidden), null);
    assert.equal(catalog.findHiddenPage('/dashboard/guru/exams/1', 'Proktor', hidden)?.id, 'proktor.exams');
    assert.equal(catalog.findHiddenPage('/dashboard/siswa/scheduler', 'Siswa', hidden), null);
    assert.equal(catalog.findHiddenPage('/signup', 'Publik', hidden)?.id, 'public.signup');
    for (const role of ['Admin', 'Superadmin']) {
        for (const page of catalog.HIDEABLE_PAGES) {
            for (const p of page.paths) assert.equal(catalog.findHiddenPage(p, role, catalog.HIDEABLE_PAGES.map((x) => x.id)), null);
        }
    }
});

test('sidebar menu drops hidden items and empty groups', () => {
    const menu = [
        { label: 'Dashboard', href: '/dashboard/siswa' },
        { label: 'Jadwal', href: '/dashboard/siswa/schedule' },
        { label: 'Grup', href: '/dashboard/siswa/schedule', children: [{ label: 'Jadwal', href: '/dashboard/siswa/schedule' }] },
        { label: 'Grup2', href: '/dashboard/siswa/schedule', children: [
            { label: 'Jadwal', href: '/dashboard/siswa/schedule' }, { label: 'Token', href: '/dashboard/siswa/tokens' }] },
    ];
    const result = catalog.filterHiddenMenu(menu, 'Siswa', ['siswa.schedule']);
    assert.deepEqual(result.map((item) => item.label), ['Dashboard', 'Grup2']);
    assert.equal(result[1].href, '/dashboard/siswa/tokens');
    assert.equal(catalog.filterHiddenMenu(menu, 'Admin', ['siswa.schedule']).length, 4);
});

test('endpoint is public for reading and only admins can write', () => {
    const controller = read('apps/api/src/settings/settings.controller.ts');
    const visibility = controller.indexOf("@Get('page-visibility')");
    assert.ok(visibility > 0 && visibility < controller.indexOf("@Get(':key')"), 'route must come before :key');
    assert.match(controller.slice(visibility, visibility + 120), /@Public\(\)/);
    assert.match(controller, /@Put\(\)\s+@UseGuards\(RolesGuard\)\s+@Roles\('ADMIN'\)/);
});

test('web wires the guard into the dashboard, sidebar, public pages and admin menu', () => {
    const layout = read('apps/web/app/dashboard/layout.tsx');
    assert.match(layout, /findHiddenPage\(pathname, activeRoleCtx\.role, hiddenPages\)/);
    assert.match(layout, /hiddenPages=\{hiddenPages\}/);
    assert.match(read('apps/web/app/components/PageUnavailable.tsx'), /Halaman ini tidak tersedia/);
    assert.match(read('apps/web/app/components/Sidebar.tsx'), /filterHiddenMenu\(/);
    for (const dir of ['informasi', 'signup', 'ajukan-proktor']) {
        assert.match(read(`apps/web/app/${dir}/layout.tsx`), /PublicPageGate/);
    }
    const nav = read('apps/web/lib/dashboard-navigation.ts');
    assert.equal(nav.split("'/dashboard/admin/page-visibility'").length - 1, 2);
    assert.ok(fs.existsSync(path.join(root, 'apps/web/app/dashboard/admin/page-visibility/page.tsx')));
    assert.ok(fs.existsSync(path.join(root, 'apps/web/app/api/settings/page-visibility/route.ts')));
});
