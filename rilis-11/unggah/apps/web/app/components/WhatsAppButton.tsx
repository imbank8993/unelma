'use client';

import { usePathname } from 'next/navigation';
import { ADMIN_WHATSAPP_LINK } from '@/lib/admin-whatsapp';

/**
 * Tombol chat Admin di halaman sebelum login. Di dashboard, siswa memakai menu Chat Admin.
 * Lapisannya (z-30) di bawah menu dan jendela (z-40 ke atas) supaya tidak menutupinya.
 */
export default function WhatsAppButton() {
  const pathname = usePathname();
  if (/^\/dashboard(\/|$)/.test(pathname)) return null;
  return <a href={ADMIN_WHATSAPP_LINK} target="_blank" rel="noopener noreferrer" title="Chat Admin" aria-label="Chat Admin lewat WhatsApp"
    className="fixed z-30 flex h-12 w-12 items-center justify-center rounded-full bg-[#128C7E] text-2xl text-white shadow-lg hover:bg-[#0F766B] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#128C7E] print:hidden"
    style={{ right: 'max(16px, env(safe-area-inset-right))', bottom: 'max(16px, env(safe-area-inset-bottom))' }}>
    <i className="bi bi-whatsapp leading-none" aria-hidden="true" />
  </a>;
}
