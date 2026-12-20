# SRS & Backlog Hidup — Sistem Informasi Kas Pemuda (SIKP)

**Acuan Utama (Single Source of Truth):** `/public/assets/aistudio/Dokumen_Pra-Produksi_Sistem_Informasi_Kas_Pemuda_01528f74.md` (v0.1)  
**Terakhir Diperbarui:** 20 Desember 2026

---

## 1. Catatan Adaptasi Teknis (Stack & Arsitektur)

Perubahan stack dari dokumen pra-produksi dicatat secara transparan di sini tanpa mengubah kebutuhan fungsional maupun aturan bisnis:

| Komponen | Dokumen Pra-Produksi v0.1 | Implementasi Workspace Ini | Alasan |
| --- | --- | --- | --- |
| Frontend | Vue.js 3 + Vite + Pinia + Vue Router | React 19 + Vite + TypeScript + Tailwind CSS v4 | Mengikuti runtime template ruang kerja |
| Backend | Node.js + Express.js | Node.js + Express.js (`server.ts`, prefix `/api/v1`) | Sesuai acuan |
| Database | PostgreSQL | Cloud SQL for PostgreSQL (region `asia-southeast1`) | Sesuai acuan |
| ORM | Prisma ORM | Drizzle ORM (`src/db/schema.ts`, `NUMERIC(15,2)`) | Standar integrasi Cloud SQL di AI Studio |
| Autentikasi | Session / JWT | Firebase Auth (Google Sign-In) + verifikasi server `firebase-admin` | Standar integrasi Cloud SQL & RBAC backend |

---

## 2. Keputusan Teknis yang Dikunci untuk Versi 1

| No. | Keputusan (ref. Bagian 20 dokumen) | Nilai Default Aman / Kebijakan | Status |
| --- | --- | --- | --- |
| 1 | Nominal iuran anggota | Dapat dikonfigurasi per periode pada `dues_periods` | Dikonfigurasi saat onboarding |
| 2 | Periode iuran & jatuh tempo | Mendukung `WEEKLY`, `MONTHLY`, `CUSTOM` | Dikonfigurasi saat onboarding |
| 3 | Pembayaran parsial | Dapat diaktifkan/nonaktifkan melalui `org_settings` dan per periode | Konfigurasi aktif |
| 4 | Pembayaran berlebih | Ditolak oleh validasi backend (tidak melebihi sisa tagihan) | Terkunci v1 |
| 5 | Saldo awal kas & bank | Wajib dicatat melalui transaksi `OPENING_BALANCE` yang disetujui Ketua | Terkunci v1 |
| 6 | Nomor rekening bank | Dimasking otomatis bagi selain `TREASURER` / `ADMIN` / `CHAIR` | Terkunci v1 |
| 7 | Kategori pengeluaran | Seed awal usulan Bagian 2.2, dapat dikelola oleh pengurus berwenang | Konfigurasi aktif |
| 8 | Kewajiban bukti transaksi | Opsi kebijakan `requireAttachmentForExpense` di `org_settings` | Konfigurasi aktif |
| 9 | Persetujuan transaksi | Semua transaksi baru `PENDING`; hanya `CHAIR` yang menyetujui/menolak; pembuat dilarang menyetujui transaksi sendiri | Terkunci v1 |
| 10 | Transparansi anggota | Anggota hanya melihat tagihan pribadi dan laporan `report_publications` yang `isPublished = true` | Terkunci v1 |
| 11 | Model alokasi iuran | 1 transaksi `INCOME` (`INC-001`) terhubung ke `dues_payments` tanpa duplikasi pencatatan pemasukan | Terkunci v1 |
| 12 | Penjualan rosok (`INC-003`) | Hanya mencatat total nominal hasil penjualan, tanggal, akun, dan catatan opsional (tanpa stok/berat/harga per kg) | Terkunci v1 |
| 13 | Koreksi transaksi approved | Tidak dapat diedit/dihapus; koreksi melalui transaksi `REVERSAL` terhubung ke transaksi asal dan melalui approval | Terkunci v1 |

---

## 3. Backlog Implementasi & Status

### Phase 1 — Foundation
- [x] Skema PostgreSQL lengkap 16 tabel (`src/db/schema.ts`) dengan `NUMERIC(15,2)`
- [x] Autentikasi Firebase Auth + middleware `requireAuth` & `requireRole`
- [x] Audit log terstruktur (`audit_logs`) & histori status (`transaction_status_history`)

### Phase 2 — Master Data & Iuran
- [x] CRUD Pengguna & Role (`ADMIN`)
- [x] CRUD Anggota (`ADMIN`, `SECRETARY`)
- [x] Periode iuran & generator tagihan snapshot (`TREASURER`, `ADMIN`)
- [x] Pencatatan pembayaran iuran terhubung 1 transaksi (`INC-001`)
- [x] Portal anggota (`Iuran Saya`, `Riwayat Pembayaran`)

### Phase 3 — Transaksi Keuangan
- [x] Manajemen akun kas tunai & bank
- [x] Kontribusi pabrik (`INC-002`) & master kontributor
- [x] Penjualan rosok sederhana (`INC-003`)
- [x] Pengeluaran berkategori & cek kecukupan saldo
- [x] Transfer internal antarakun (dikecualikan dari total pemasukan/pengeluaran)
- [x] Saldo awal (`OPENING_BALANCE`)
- [x] Antrean persetujuan `CHAIR`, proteksi self-approval, reversal transaksi `APPROVED`
- [x] Lampiran bukti transaksi privat dengan validasi MIME & ukuran

### Phase 4 — Dashboard, Laporan & Publikasi
- [x] Dashboard pengurus (total saldo, kas vs bank, pemasukan per sumber, pengeluaran, antrean approval, status iuran)
- [x] Portal transparansi publik & anggota (`report_publications`)
- [x] Rekonsiliasi manual saldo fisik vs saldo sistem
- [x] Ekspor laporan CSV & cetak PDF responsif

### Phase 5 — Verifikasi & Acceptance Criteria (AC-01 s.d. AC-14)
- [x] Unit test perhitungan ledger, iuran, RBAC, reversal, masking rekening, validasi lampiran (`src/lib/ledger.test.ts`)
- [x] Verifikasi compile, lint, dan uji visual desktop & mobile di browser

### Phase 6 — Kontrol Admin Override & Reset ke 0 (ADR-001)
- [x] Edit langsung & hapus permanen transaksi oleh `ADMIN` (dengan hitung ulang tagihan iuran otomatis & hapus file bukti fisik)
- [x] Hapus entri satuan & kosongkan seluruh `audit_logs` oleh `ADMIN`
- [x] Tambah (pra-registrasi email), ubah nama/email/peran/status, & hapus akun pengguna oleh `ADMIN` dengan proteksi hapus akun sendiri dan Admin aktif terakhir
- [x] Edit & hapus data master (akun kas, kategori, kontributor, anggota, periode/tagihan iuran, publikasi laporan, rekonsiliasi) oleh `ADMIN`
- [x] Tab **Kontrol & Reset 0** dengan konfirmasi ganda (`RESET`) di sisi server & modal in-app (`ConfirmModal`)

---

## 4. Changelog & ADR (Keputusan Perubahan Kebutuhan)

### ADR-001 (20 Desember 2026) — Hak Override, Hapus, & Reset 0 Khusus Admin
- **Perubahan:** Atas permintaan eksplisit pengguna, peran `ADMIN` diberikan kewenangan penuh untuk mengedit langsung dan menghapus permanen transaksi (termasuk `APPROVED`), menghapus/mengosongkan `audit_logs`, mengelola (tambah/ubah/hapus) akun pengguna & peran, mengubah/menghapus data master, serta melakukan reset data ke `0` per cakupan (`transactions`, `dues`, `reconciliations`, `publications`, `audit_logs`, `all_financial`, `full_reset`).
- **Dampak terhadap v0.1:** Aturan larangan edit/hapus transaksi `APPROVED` (Bagian 6.1 #7) dan immutabilitas log (Bagian 11 #10) **tetap berlaku ketat** untuk peran selain `ADMIN` (`CHAIR`, `TREASURER`, `SECRETARY`, `MEMBER`).
- **Pengamanan Wajib:**
  - Seluruh endpoint `/api/v1/admin/*` dilindungi `requireAuth` + `requireRole('ADMIN')` di backend.
  - Mencegah penghapusan akun Admin yang sedang aktif digunakan (self-delete) dan mencegah penurunan peran/penonaktifan/penghapusan satu-satunya akun `ADMIN` aktif.
  - Reset massal ke `0` dijalankan atomik dalam transaksi database dan wajib menyertakan teks konfirmasi `RESET` yang divalidasi di server.

