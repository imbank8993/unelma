-- Pembahasan berupa file HTML utuh (mis. video pembelajaran HTML interaktif),
-- satu file per soal. Isinya disimpan di basis data, bukan di penyimpanan berkas,
-- karena penyimpanan berkas sengaja menolak .html; dokumen hanya ditampilkan di
-- iframe sandbox ber-origin opaque. Aman dijalankan ulang.
BEGIN;
ALTER TABLE public.cbt_bank_questions
  ADD COLUMN IF NOT EXISTS explanation_document_html text,
  ADD COLUMN IF NOT EXISTS explanation_document_name text;
COMMIT;
