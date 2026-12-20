# Dokumen Pra-Produksi

## Sistem Informasi Kas Pemuda (SIKP)

**Versi dokumen:** 0.1\
**Status:** Draft untuk review tim Development\
**Tanggal:** 21 Desember 2026\
**Platform:** Web Application + Mobile Responsive\
**Stack utama:** Vue.js 3, TypeScript, Node.js, Express.js, PostgreSQL,
Prisma ORM\
**Tujuan:** Menjadi acuan bersama sebelum desain teknis final dan
implementasi.

------------------------------------------------------------------------

## 1. Ringkasan Eksekutif

Sistem Informasi Kas Pemuda (SIKP) adalah aplikasi web responsif untuk
membantu organisasi pemuda mengelola penerimaan, pengeluaran, saldo kas,
iuran anggota, kontribusi pabrik di sekitar lingkungan RT, serta hasil
penjualan barang rosok/botol bekas.

Sistem dirancang untuk digunakan dalam operasional organisasi nyata.
Karena itu, prioritas utamanya adalah ketepatan pencatatan,
transparansi, pembatasan hak akses, persetujuan transaksi, dan kemampuan
menelusuri histori perubahan.

Dokumen ini merupakan **dokumen pra-produksi**. Dokumen menjelaskan
kebutuhan dan rancangan yang perlu dipahami serta ditinjau oleh tim Dev
sebelum implementasi. Dokumen ini bukan pernyataan bahwa aplikasi,
database, atau migrasi sudah dibuat.

### 1.1 Sasaran Produk

1.  Memusatkan pencatatan keuangan organisasi dalam satu sistem.
2.  Mencatat tiga sumber pemasukan utama secara terpisah dan konsisten.
3.  Mengelola kas tunai dan rekening bank dalam satu sistem.
4.  Memfasilitasi proses pencatatan oleh bendahara dan persetujuan oleh
    ketua.
5.  Memberikan akses kepada anggota untuk melihat iuran pribadi dan
    laporan yang dipublikasikan.
6.  Menyediakan laporan yang dapat ditelusuri kembali ke transaksi
    sumbernya.

### 1.2 Prinsip Produk

-   **Accurate:** nominal dan saldo harus dapat direkonsiliasi.
-   **Transparent:** anggota dapat melihat informasi organisasi yang
    memang dipublikasikan.
-   **Accountable:** transaksi memiliki pencatat, status, waktu, dan
    bukti bila tersedia.
-   **Traceable:** perubahan dan keputusan persetujuan meninggalkan
    jejak audit.
-   **Usable:** alur input harus mudah dipahami oleh pengurus nonteknis.
-   **Secure:** data pribadi dan akses keuangan dibatasi berdasarkan
    peran.

------------------------------------------------------------------------

## 2. Konteks Organisasi dan Model Keuangan

### 2.1 Sumber Pemasukan

  ---------------------------------------------------------------------------
  Kode              Sumber            Karakteristik     Data minimum
  ----------------- ----------------- ----------------- ---------------------
  INC-001           Iuran anggota     Nominal tetap dan Anggota, periode,
                                      periodik          nominal, tanggal
                                                        bayar, akun
                                                        penerimaan

  INC-002           Kontribusi pabrik Nominal tidak     Nama
                    sekitar RT        tetap dan tidak   pabrik/kontributor,
                                      harus periodik    nominal, tanggal,
                                                        akun penerimaan

  INC-003           Penjualan         Nominal tidak     Total hasil
                    rosok/botol bekas tetap, frekuensi  penjualan, tanggal,
                                      penjualan tidak   akun penerimaan,
                                      menentu           keterangan opsional
  ---------------------------------------------------------------------------

**Batasan yang telah diputuskan:** untuk penjualan rosok, versi awal
hanya mencatat total uang hasil penjualan. Sistem tidak mengelola stok,
berat, harga per kilogram, atau inventaris barang rosok.

### 2.2 Pengeluaran

Pengeluaran dicatat berdasarkan kategori yang dapat dikelola oleh
pengurus berwenang. Contoh kategori awal yang dapat dikonfirmasi
organisasi:

-   Kegiatan pemuda
-   Perlengkapan dan inventaris organisasi
-   Konsumsi
-   Operasional
-   Sosial/kemasyarakatan
-   Lain-lain

Daftar di atas merupakan usulan awal, bukan daftar kategori final.

### 2.3 Media Penyimpanan Uang

Organisasi menggunakan: - Kas tunai. - Satu atau lebih rekening bank,
sesuai kondisi organisasi.

Setiap akun keuangan memiliki nama dan jenis. Rekening bank dapat
menyimpan nama bank dan nomor rekening. Nomor rekening tidak boleh
ditampilkan kepada seluruh anggota.

Sistem harus mendukung transfer internal antarakun, misalnya kas tunai
disetorkan ke rekening bank. Transfer bukan pemasukan atau pengeluaran
organisasi dan tidak boleh menggandakan total pemasukan/pengeluaran.

### 2.4 Hal yang Belum Ditetapkan

Nilai berikut belum diberikan dan tidak boleh diasumsikan oleh tim
Dev: - Nominal iuran anggota. - Jadwal iuran (mingguan/bulanan atau
lainnya). - Tanggal jatuh tempo iuran. - Daftar anggota dan jumlah
anggota. - Nama pabrik/kontributor. - Nama bank dan saldo awal
masing-masing akun. - Kategori pengeluaran final. - Batas nominal yang
memerlukan persetujuan khusus. - Apakah bukti transaksi wajib untuk
semua jenis transaksi.

Nilai-nilai tersebut harus dapat dikonfigurasi atau ditentukan saat
onboarding organisasi.

------------------------------------------------------------------------

## 3. Ruang Lingkup Produk

### 3.1 In Scope --- Versi 1

1.  Login dan logout.
2.  Pengelolaan pengguna dan role.
3.  Pengelolaan profil anggota.
4.  Pembuatan periode dan tagihan iuran.
5.  Pencatatan pembayaran iuran.
6.  Pencatatan kontribusi pabrik.
7.  Pencatatan hasil penjualan rosok/botol bekas.
8.  Pencatatan pengeluaran.
9.  Pengelolaan akun kas tunai dan rekening bank.
10. Transfer antarakun keuangan.
11. Workflow persetujuan ketua.
12. Dashboard ringkasan keuangan.
13. Riwayat transaksi dan pencarian/filter.
14. Laporan pemasukan, pengeluaran, saldo, dan status iuran.
15. Akses anggota untuk melihat iuran pribadi dan laporan yang
    dipublikasikan.
16. Audit log untuk aktivitas penting.
17. Lampiran bukti transaksi bila fitur tersebut diaktifkan.
18. Ekspor laporan PDF/CSV atau Excel setelah kebutuhan format
    dikonfirmasi.

### 3.2 Out of Scope --- Versi 1

-   Integrasi otomatis dengan API bank atau mutasi rekening.
-   Pembayaran online/payment gateway.
-   Pengelolaan inventaris atau stok rosok.
-   Penimbangan dan perhitungan harga per kilogram barang rosok.
-   Akuntansi double-entry penuh, buku besar, neraca, atau laporan
    pajak.
-   Aplikasi native Android/iOS.
-   Multi-organisasi/produk SaaS untuk banyak RT.
-   Notifikasi WhatsApp/SMS otomatis.
-   OCR otomatis bukti transfer.

Fitur di luar ruang lingkup dapat dipertimbangkan pada fase berikutnya
setelah kebutuhan operasional versi 1 stabil.

------------------------------------------------------------------------

## 4. Pengguna, Role, dan Hak Akses

Role awal yang disepakati:

  -----------------------------------------------------------------------
  Role                                Tanggung jawab dan akses utama
  ----------------------------------- -----------------------------------
  ADMIN                               Mengelola konfigurasi sistem, akun
                                      pengguna, master data, dan akses
                                      administratif

  CHAIR (Ketua)                       Meninjau dan menyetujui/menolak
                                      transaksi, melihat laporan
                                      organisasi

  TREASURER (Bendahara)               Mengelola akun keuangan, tagihan,
                                      pencatatan pemasukan/pengeluaran,
                                      dan laporan

  SECRETARY (Sekretaris)              Mengelola data anggota sesuai
                                      kewenangan

  MEMBER (Anggota)                    Melihat tagihan dan riwayat iuran
                                      miliknya serta laporan yang
                                      dipublikasikan
  -----------------------------------------------------------------------

### 4.1 Matriks Hak Akses Awal

  ----------------------------------------------------------------------------------------
  Fitur                          Admin        Ketua    Bendahara   Sekretaris      Anggota
  ----------------------- ------------ ------------ ------------ ------------ ------------
  Kelola pengguna                   Ya        Tidak        Tidak        Tidak        Tidak

  Kelola role                       Ya        Tidak        Tidak        Tidak        Tidak

  Kelola anggota                    Ya        Lihat        Lihat           Ya       Profil
                                                                                   sendiri
                                                                                  terbatas

  Kelola periode/tagihan            Ya        Lihat           Ya        Tidak  Lihat milik
  iuran                                                                            sendiri

  Catat                       Terbatas        Tidak           Ya        Tidak        Tidak
  pemasukan/pengeluaran         sesuai                                        
                             penetapan                                        

  Setujui/tolak transaksi Tidak secara           Ya        Tidak        Tidak        Tidak
                               default                                        

  Lihat semua transaksi             Ya           Ya           Ya       Sesuai        Tidak
  internal                                                          kebutuhan 

  Lihat laporan                     Ya           Ya           Ya           Ya           Ya
  dipublikasikan                                                              

  Lihat nomor rekening        Terbatas       Sesuai           Ya        Tidak        Tidak
  lengkap                                 penetapan                           

  Lihat audit log                   Ya       Sesuai     Terbatas        Tidak        Tidak
                                          penetapan                           
  ----------------------------------------------------------------------------------------

**Catatan otorisasi:** Admin tidak otomatis menjadi penyetuju transaksi.
Persetujuan keuangan dilakukan oleh role CHAIR. Pengguna yang membuat
transaksi tidak boleh menyetujui transaksinya sendiri. Bila organisasi
menghendaki pengecualian, hal tersebut harus diputuskan dan
didokumentasikan secara eksplisit.

Role merupakan dasar akses. Implementasi harus menggunakan middleware
authorization di backend; menyembunyikan tombol di frontend saja tidak
cukup.

------------------------------------------------------------------------

## 5. Kebutuhan Fungsional

  -----------------------------------------------------------------------
  ID                      Modul                   Kebutuhan
  ----------------------- ----------------------- -----------------------
  FR-001                  Auth                    Pengguna dapat login
                                                  dan logout dengan aman

  FR-002                  User                    Admin dapat mengelola
                                                  akun dan status
                                                  pengguna

  FR-003                  Member                  Pengurus berwenang
                                                  dapat menambah,
                                                  melihat, mengubah, dan
                                                  menonaktifkan anggota

  FR-004                  Dues                    Bendahara dapat membuat
                                                  periode iuran dan
                                                  menetapkan nominal

  FR-005                  Dues                    Sistem dapat membuat
                                                  tagihan anggota untuk
                                                  suatu periode

  FR-006                  Dues                    Sistem dapat mencatat
                                                  pembayaran penuh atau
                                                  parsial bila kebijakan
                                                  mengizinkan

  FR-007                  Income                  Bendahara dapat
                                                  mencatat kontribusi
                                                  pabrik dengan nominal
                                                  variabel

  FR-008                  Income                  Bendahara dapat
                                                  mencatat total hasil
                                                  penjualan rosok tanpa
                                                  detail inventaris

  FR-009                  Expense                 Bendahara dapat
                                                  mencatat pengeluaran
                                                  beserta kategori dan
                                                  keterangan

  FR-010                  Account                 Pengurus berwenang
                                                  dapat mengelola akun
                                                  kas tunai dan rekening
                                                  bank

  FR-011                  Transfer                Bendahara dapat
                                                  mencatat transfer
                                                  antarakun

  FR-012                  Approval                Ketua dapat menyetujui
                                                  atau menolak transaksi
                                                  yang menunggu
                                                  persetujuan

  FR-013                  Balance                 Sistem menghitung saldo
                                                  dari transaksi yang
                                                  sudah disetujui

  FR-014                  Report                  Pengurus dapat melihat
                                                  laporan berdasarkan
                                                  rentang tanggal, jenis,
                                                  kategori, dan akun

  FR-015                  Member Portal           Anggota dapat melihat
                                                  tagihan dan pembayaran
                                                  miliknya sendiri

  FR-016                  Publication             Pengurus berwenang
                                                  dapat memublikasikan
                                                  laporan untuk anggota

  FR-017                  Audit                   Sistem mencatat
                                                  aktivitas penting
                                                  pengguna dan perubahan
                                                  status transaksi

  FR-018                  Attachment              Sistem dapat menyimpan
                                                  referensi bukti
                                                  transaksi secara aman

  FR-019                  Export                  Pengguna berwenang
                                                  dapat mengunduh laporan
                                                  sesuai hak akses
  -----------------------------------------------------------------------

### 5.1 Kebutuhan Dashboard

Dashboard pengurus sekurang-kurangnya menampilkan: - Total saldo seluruh
akun aktif. - Saldo kas tunai. - Saldo rekening bank (detail sensitif
dibatasi). - Total pemasukan pada periode terpilih. - Total pengeluaran
pada periode terpilih. - Ringkasan pemasukan berdasarkan sumber. -
Transaksi menunggu persetujuan. - Ringkasan status pembayaran iuran. -
Daftar transaksi terbaru.

Dashboard anggota menampilkan: - Tagihan iuran milik anggota tersebut. -
Status pembayaran dan riwayat pembayaran pribadi. - Laporan organisasi
yang telah dipublikasikan.

Angka pada dashboard harus memiliki definisi periode yang jelas. Total
saldo adalah posisi saldo sampai tanggal tertentu, sedangkan
pemasukan/pengeluaran adalah arus transaksi dalam rentang tanggal
terpilih.

------------------------------------------------------------------------

## 6. Aturan Bisnis (Business Rules)

Aturan berikut menjadi kontrak antara tim produk, frontend, backend, dan
QA.

### 6.1 Aturan Umum Transaksi

1.  Setiap transaksi memiliki kode unik, tanggal, nominal positif,
    jenis, kategori, akun terkait, pembuat, dan status.
2.  Nominal disimpan sebagai `NUMERIC/DECIMAL`, bukan floating point.
3.  Mata uang versi 1 adalah IDR. Simpan nilai rupiah sebagai angka
    desimal tanpa konversi kurs.
4.  Transaksi baru berstatus `PENDING`.
5.  Transaksi `PENDING`, `REJECTED`, atau `VOIDED` tidak memengaruhi
    saldo.
6.  Hanya transaksi `APPROVED` yang memengaruhi saldo.
7.  Transaksi yang telah disetujui tidak boleh diedit atau dihapus
    secara langsung.
8.  Kesalahan transaksi yang telah disetujui dikoreksi melalui transaksi
    reversal/penyesuaian yang terhubung ke transaksi asal.
9.  Setiap keputusan approval/rejection menyimpan pengguna, waktu, dan
    catatan keputusan.
10. Pembuat transaksi tidak boleh menjadi penyetuju transaksi yang sama.
11. Perubahan status harus dilakukan secara atomik dan dicatat dalam
    audit log.
12. Backend harus memvalidasi semua aturan; frontend hanya membantu
    validasi awal.

### 6.2 Aturan Iuran

1.  Nominal iuran ditetapkan pada periode iuran dan dapat berubah untuk
    periode berikutnya.
2.  Tagihan menyimpan snapshot nominal pada saat dibuat agar perubahan
    nominal periode lain tidak mengubah tagihan lama.
3.  Tagihan unik untuk kombinasi anggota dan periode.
4.  Status tagihan dihitung dari total pembayaran yang telah disetujui:
    -   `OPEN`: belum ada pembayaran disetujui.
    -   `PARTIAL`: pembayaran disetujui kurang dari nilai tagihan.
    -   `PAID`: total pembayaran disetujui sama dengan nilai tagihan.
5.  Total pembayaran tidak boleh melebihi tagihan kecuali kebijakan
    kelebihan pembayaran disetujui dan dirancang.
6.  Pembayaran yang masih menunggu persetujuan belum mengurangi sisa
    tagihan.
7.  Jika pembayaran parsial tidak dikehendaki organisasi, kebijakan
    dapat diubah menjadi pembayaran penuh saja.

### 6.3 Aturan Kontribusi Pabrik

1.  Pemasukan dicatat setiap kali uang diterima.
2.  Nominal tidak harus sama antartransaksi.
3.  Data kontributor/pabrik dapat dipilih dari master data atau
    ditambahkan oleh bendahara sesuai hak akses.
4.  Nama kontributor dan keterangan transaksi harus dapat ditelusuri.
5.  Tidak diasumsikan bahwa setiap pabrik membayar secara rutin.

### 6.4 Aturan Penjualan Rosok

1.  Setiap penjualan dicatat sebagai transaksi pemasukan.
2.  Nominal adalah total uang yang diterima dari penjualan tersebut.
3.  Tanggal dan akun penerimaan wajib dicatat.
4.  Keterangan bersifat opsional, misalnya "Penjualan botol bekas".
5.  Tidak ada modul stok, berat, atau harga satuan pada versi 1.

### 6.5 Aturan Pengeluaran

1.  Pengeluaran harus memiliki kategori, nominal, tanggal, akun sumber,
    dan deskripsi.
2.  Bukti transaksi disarankan dan kewajiban bukti ditentukan oleh
    kebijakan organisasi.
3.  Pengeluaran hanya memengaruhi saldo setelah disetujui.
4.  Saldo akun tidak boleh menjadi negatif kecuali organisasi secara
    eksplisit mengizinkan saldo minus dan aturan itu diimplementasikan.

### 6.6 Aturan Transfer

1.  Transfer memiliki akun asal dan akun tujuan yang berbeda.
2.  Transfer memiliki nominal positif.
3.  Transfer bukan pemasukan atau pengeluaran organisasi.
4.  Transfer harus disetujui sebelum memengaruhi saldo.
5.  Dampak saldo harus atomik: mengurangi akun asal dan menambah akun
    tujuan.
6.  Laporan arus kas eksternal harus mengecualikan transfer internal
    dari total pemasukan dan pengeluaran.

### 6.7 Saldo Awal

Saldo saat aplikasi mulai digunakan harus dicatat melalui proses saldo
awal yang disetujui, bukan dengan mengedit kolom saldo akun. Setiap akun
dapat memiliki saldo awal dan tanggal efektif. Saldo awal tidak dihitung
sebagai pemasukan operasional periode berjalan.

------------------------------------------------------------------------

## 7. Workflow Utama

### 7.1 Pencatatan dan Persetujuan Transaksi

1.  Bendahara login.
2.  Bendahara memilih jenis transaksi.
3.  Bendahara mengisi tanggal, nominal, akun, kategori, dan keterangan.
4.  Sistem memvalidasi input.
5.  Sistem menyimpan transaksi dengan status `PENDING`.
6.  Ketua melihat daftar transaksi menunggu persetujuan.
7.  Ketua memeriksa detail dan bukti.
8.  Ketua menyetujui atau menolak, disertai catatan bila diperlukan.
9.  Jika disetujui, sistem mengubah status menjadi `APPROVED` secara
    atomik.
10. Saldo dan laporan dihitung ulang dari transaksi yang disetujui.
11. Audit log merekam keputusan.

### 7.2 Pembayaran Iuran

1.  Bendahara membuat periode iuran dan nominal.
2.  Sistem membuat tagihan untuk anggota yang memenuhi kriteria.
3.  Pembayaran dicatat untuk tagihan anggota.
4.  Pembayaran menghasilkan transaksi pemasukan yang terhubung.
5.  Ketua menyetujui transaksi.
6.  Setelah disetujui, total pembayaran dan status tagihan diperbarui.
7.  Anggota dapat melihat status pembayaran miliknya.

**Catatan desain:** hindari membuat satu transaksi pembayaran terpisah
dan satu transaksi pemasukan kedua yang menggandakan nilai. Satu
pembayaran iuran harus direpresentasikan oleh satu transaksi keuangan
yang terhubung ke data pembayaran/tagihan.

### 7.3 Koreksi Transaksi

-   Transaksi pending dapat dibatalkan oleh pembuat atau bendahara
    sesuai kebijakan.
-   Transaksi approved tidak dihapus.
-   Koreksi dilakukan dengan reversal yang merujuk transaksi asal, lalu
    membuat transaksi pengganti jika diperlukan.
-   Reversal mengikuti persetujuan yang sama.
-   Histori transaksi asal tetap dapat dilihat.

------------------------------------------------------------------------

## 8. Rancangan Data dan ERD

### 8.1 Entitas Inti

  -----------------------------------------------------------------------
  Entitas                             Fungsi
  ----------------------------------- -----------------------------------
  `users`                             Akun autentikasi dan role

  `members`                           Profil anggota organisasi

  `cash_accounts`                     Kas tunai dan rekening bank

  `transaction_categories`            Kategori pemasukan/pengeluaran

  `contributors`                      Master pabrik atau kontributor

  `dues_periods`                      Periode dan nominal iuran

  `dues_invoices`                     Tagihan anggota per periode

  `transactions`                      Catatan keuangan utama

  `dues_payments`                     Pengalokasian pembayaran ke tagihan

  `waste_sales`                       Keterangan sederhana penjualan
                                      rosok

  `transaction_attachments`           Referensi bukti transaksi

  `audit_logs`                        Histori aktivitas penting

  `report_publications`               Status dan periode laporan yang
                                      dipublikasikan
  -----------------------------------------------------------------------

`report_publications` adalah tabel tambahan yang direkomendasikan agar
laporan yang boleh dilihat anggota dapat dikendalikan secara eksplisit,
bukan dengan membuka seluruh data transaksi internal.

### 8.2 Relasi Utama

-   `users` 1 --- 0..1 `members`.
-   `members` 1 --- N `dues_invoices`.
-   `dues_periods` 1 --- N `dues_invoices`.
-   `dues_invoices` 1 --- N `dues_payments`.
-   `transactions` 1 --- 0..N `dues_payments` bila satu transaksi dapat
    dialokasikan ke beberapa tagihan; atau 1 --- 0..1 jika kebijakan
    membatasi satu pembayaran untuk satu tagihan. **Keputusan ini perlu
    dikunci sebelum migration.**
-   `cash_accounts` 1 --- N `transactions` melalui akun
    penerimaan/pengeluaran.
-   `cash_accounts` 1 --- N `transactions` sebagai akun asal transfer.
-   `cash_accounts` 1 --- N `transactions` sebagai akun tujuan transfer.
-   `transaction_categories` 1 --- N `transactions`.
-   `contributors` 1 --- N `transactions`.
-   `transactions` 1 --- 0..1 `waste_sales`.
-   `transactions` 1 --- N `transaction_attachments`.
-   `users` 1 --- N `audit_logs`.

### 8.3 Catatan Koreksi terhadap Draft Prisma Awal

Draft Prisma yang dibahas sebelumnya adalah titik awal, belum boleh
dianggap schema produksi. Tim Dev harus meninjau hal-hal berikut sebelum
migration:

1.  Tambahkan tipe transaksi `OPENING_BALANCE`.
2.  Tentukan apakah role disimpan sebagai enum atau tabel
    role/permission. Enum lebih sederhana untuk satu organisasi; tabel
    role lebih fleksibel bila hak akses akan dikonfigurasi.
3.  Tambahkan `report_publications` atau mekanisme publikasi laporan
    yang eksplisit.
4.  Rancang relasi pembayaran iuran agar tidak menggandakan transaksi
    pemasukan.
5.  Tentukan kebijakan pembayaran parsial dan alokasi pembayaran.
6.  Tambahkan validasi SQL untuk kombinasi kolom berdasarkan jenis
    transaksi.
7.  Cegah pengguna menyetujui transaksi yang dibuat sendiri.
8.  Pastikan akun tujuan transfer dan akun sumber berbeda.
9.  Pastikan transaksi approved tidak dapat diubah/dihapus tanpa
    reversal.
10. Pertimbangkan tabel `transaction_status_history` agar riwayat status
    dapat diaudit secara terstruktur, bukan hanya mengandalkan status
    terakhir.
11. Tambahkan constraint untuk nominal positif dan konsistensi data
    approval.
12. Pastikan perhitungan saldo tidak menggandakan baris akibat JOIN ke
    beberapa relasi.
13. Tentukan apakah saldo dihitung langsung dari ledger atau menggunakan
    tabel ringkasan/materialized view yang diperbarui secara aman. Untuk
    versi awal, perhitungan dari transaksi approved lebih mudah
    diverifikasi.

### 8.4 ERD Konseptual (Mermaid)

``` mermaid
erDiagram
    USERS ||--o| MEMBERS : profile
    USERS ||--o{ TRANSACTIONS : creates
    USERS ||--o{ TRANSACTIONS : approves
    USERS ||--o{ AUDIT_LOGS : generates

    MEMBERS ||--o{ DUES_INVOICES : receives
    DUES_PERIODS ||--o{ DUES_INVOICES : defines
    DUES_INVOICES ||--o{ DUES_PAYMENTS : paid_by
    TRANSACTIONS ||--o{ DUES_PAYMENTS : allocates

    CASH_ACCOUNTS ||--o{ TRANSACTIONS : account
    CASH_ACCOUNTS ||--o{ TRANSACTIONS : transfer_from
    CASH_ACCOUNTS ||--o{ TRANSACTIONS : transfer_to

    TRANSACTION_CATEGORIES ||--o{ TRANSACTIONS : classifies
    CONTRIBUTORS ||--o{ TRANSACTIONS : contributes

    TRANSACTIONS ||--o| WASTE_SALES : describes
    TRANSACTIONS ||--o{ TRANSACTION_ATTACHMENTS : has
    TRANSACTIONS ||--o{ TRANSACTION_STATUS_HISTORY : tracks
    REPORT_PUBLICATIONS }o--|| USERS : published_by
```

------------------------------------------------------------------------

## 9. Rancangan Arsitektur Aplikasi

### 9.1 Arsitektur Tingkat Tinggi

``` mermaid
flowchart TB
    U1[Pengurus melalui Browser]
    U2[Anggota melalui Smartphone/Browser]

    U1 --> WEB[Vue.js 3 Responsive Web]
    U2 --> WEB

    WEB --> API[REST API - Node.js / Express]
    API --> AUTH[Authentication & Authorization]
    API --> MOD[Business Modules]
    MOD --> DB[(PostgreSQL)]
    MOD --> FILE[Private File Storage]
    MOD --> AUDIT[Audit Logging]
```

### 9.2 Teknologi

  -----------------------------------------------------------------------
  Layer                   Teknologi               Tanggung jawab
  ----------------------- ----------------------- -----------------------
  Frontend                Vue.js 3 + Vite         UI web responsif

  Language                TypeScript              Type safety

  Styling                 Tailwind CSS            Desain responsif

  State                   Pinia                   State aplikasi

  Routing                 Vue Router              Navigasi dan route
                                                  guard

  Backend                 Node.js + Express.js    REST API dan business
                                                  logic

  ORM                     Prisma                  Akses database dan
                                                  migration

  Database                PostgreSQL              Penyimpanan data
                                                  relasional

  Validation              Zod atau alternatif     Validasi request
                          setara                  

  Authentication          Session/JWT dengan      Autentikasi
                          strategi aman           

  File storage            Private object storage  Bukti transaksi
                          atau penyimpanan server 
                          terlindungi             

  Deployment              Docker + Nginx + VPS    Hosting dan reverse
                                                  proxy
  -----------------------------------------------------------------------

Pemilihan versi package dilakukan saat kickoff implementasi. Gunakan
versi stabil yang masih mendapat dukungan keamanan; jangan mengunci
versi usang hanya karena tercantum dalam dokumen.

### 9.3 Pola Backend

Gunakan **modular monolith** pada versi 1. Modul berada dalam satu
aplikasi backend tetapi memiliki batas tanggung jawab yang jelas.

Modul yang disarankan: - `auth` - `users` - `members` -
`cash-accounts` - `dues` - `contributors` - `income` - `expenses` -
`transactions` - `approvals` - `reports` - `attachments` - `audit`

Controller menangani HTTP request/response, service menangani business
logic, repository/data access menangani query bila diperlukan. Hindari
menaruh seluruh business logic di controller.

------------------------------------------------------------------------

## 10. Rancangan REST API Awal

Prefix API: `/api/v1`

  ---------------------------------------------------------------------------------------------
  Method            Endpoint                                Fungsi            Role utama
  ----------------- --------------------------------------- ----------------- -----------------
  POST              `/auth/login`                           Login             Semua

  POST              `/auth/logout`                          Logout            Semua

  GET               `/auth/me`                              Profil pengguna   Semua
                                                            login             

  GET/POST          `/members`                              Daftar/tambah     Admin, Sekretaris
                                                            anggota           

  GET/PATCH         `/members/:id`                          Detail/ubah       Sesuai role
                                                            anggota           

  GET/POST          `/dues/periods`                         Daftar/buat       Bendahara
                                                            periode iuran     

  POST              `/dues/periods/:id/generate-invoices`   Membuat tagihan   Bendahara

  GET               `/dues/invoices`                        Daftar tagihan    Bendahara

  GET               `/me/dues`                              Tagihan anggota   Anggota
                                                            login             

  POST              `/dues/payments`                        Mencatat          Bendahara
                                                            pembayaran        

  GET/POST          `/contributors`                         Master            Bendahara/Admin
                                                            kontributor       

  GET/POST          `/transactions`                         Daftar/buat       Bendahara
                                                            transaksi         

  GET               `/transactions/:id`                     Detail transaksi  Sesuai role

  POST              `/transactions/:id/approve`             Menyetujui        Ketua
                                                            transaksi         

  POST              `/transactions/:id/reject`              Menolak transaksi Ketua

  POST              `/transactions/:id/reverse`             Membuat reversal  Role berwenang

  GET/POST          `/cash-accounts`                        Daftar/tambah     Admin/Bendahara
                                                            akun kas          

  POST              `/transfers`                            Membuat transfer  Bendahara
                                                            internal          

  GET               `/reports/summary`                      Ringkasan laporan Pengurus

  GET               `/reports/public`                       Laporan yang      Anggota
                                                            dipublikasikan    

  POST              `/reports/publications`                 Publikasi laporan Ketua/Admin
                                                                              sesuai kebijakan

  GET               `/audit-logs`                           Audit log         Admin/role
                                                                              tertentu
  ---------------------------------------------------------------------------------------------

### 10.1 Standar API

-   Gunakan HTTP status code yang konsisten.
-   Validasi request di backend.
-   Terapkan pagination untuk daftar transaksi dan anggota.
-   Gunakan filter tanggal, status, jenis, kategori, dan akun.
-   Jangan mengembalikan `password_hash` atau data sensitif.
-   Terapkan rate limiting pada endpoint autentikasi.
-   Gunakan idempotency key untuk operasi keuangan yang berisiko dikirim
    ulang, terutama pembuatan pembayaran atau transaksi.
-   Semua endpoint harus menerapkan authorization berdasarkan objek dan
    role, bukan hanya autentikasi.

Contoh format respons:

``` json
{
  "success": true,
  "data": {},
  "meta": {
    "requestId": "server-generated-id"
  }
}
```

Format error:

``` json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Data transaksi tidak valid",
    "details": []
  }
}
```

------------------------------------------------------------------------

## 11. Keamanan dan Perlindungan Data

1.  Password disimpan menggunakan algoritma password hashing yang kuat
    seperti Argon2id atau bcrypt dengan konfigurasi yang sesuai.
2.  Gunakan HTTPS pada lingkungan produksi.
3.  Cookie session harus memiliki `HttpOnly`, `Secure`, dan `SameSite`
    yang sesuai jika menggunakan cookie.
4.  Jika menggunakan JWT, rancang masa berlaku, refresh, pencabutan
    token, dan penyimpanan token dengan hati-hati.
5.  Terapkan RBAC dan pemeriksaan kepemilikan data.
6.  Anggota hanya dapat membaca data iuran miliknya sendiri.
7.  Nomor rekening lengkap dan data pribadi tidak ditampilkan di halaman
    publik.
8.  Bukti transaksi disimpan di lokasi privat; akses file melalui
    endpoint yang memeriksa hak akses atau signed URL berumur pendek.
9.  Validasi MIME type, ukuran, dan nama file; jangan percaya ekstensi
    file dari pengguna.
10. Audit log tidak boleh dapat diubah oleh pengguna biasa.
11. Rahasia aplikasi dan database tidak boleh disimpan di repository.
12. Lakukan backup database berkala dan uji proses restore.
13. Terapkan proteksi CSRF jika menggunakan autentikasi berbasis cookie.
14. Catat aktivitas login penting dan percobaan autentikasi yang
    mencurigakan tanpa menyimpan password atau token.
15. Batasi data laporan publik pada informasi yang disetujui organisasi.

------------------------------------------------------------------------

## 12. Desain UI/UX dan Halaman

### 12.1 Navigasi Pengurus

-   Dashboard
-   Data Anggota
-   Iuran Anggota
-   Pemasukan
-   Pengeluaran
-   Transfer Kas
-   Persetujuan Transaksi
-   Riwayat Transaksi
-   Laporan Keuangan
-   Pengaturan

Menu ditampilkan sesuai role. Ketua perlu memiliki akses cepat ke daftar
transaksi pending. Bendahara perlu memiliki akses cepat ke input
transaksi dan tagihan.

### 12.2 Navigasi Anggota

-   Ringkasan
-   Iuran Saya
-   Riwayat Pembayaran
-   Laporan Organisasi
-   Profil Saya

### 12.3 Prinsip UI

-   Mobile-first dan responsif.
-   Form transaksi dibuat singkat, dengan label yang jelas.
-   Nominal rupiah menggunakan format lokal Indonesia.
-   Status transaksi menggunakan teks dan indikator visual, tidak hanya
    warna.
-   Tampilkan konfirmasi sebelum aksi penting.
-   Sediakan tampilan kosong, loading, error, dan sukses.
-   Filter laporan mudah digunakan pada layar kecil.
-   Jangan menampilkan nomor rekening penuh kepada anggota.
-   Gunakan bahasa Indonesia yang konsisten dan mudah dimengerti.

------------------------------------------------------------------------

## 13. Laporan dan Definisi Perhitungan

Laporan minimal: 1. Ringkasan saldo per akun. 2. Total pemasukan per
periode. 3. Pemasukan berdasarkan sumber. 4. Total pengeluaran per
periode dan kategori. 5. Riwayat transfer internal. 6. Status iuran per
anggota dan periode. 7. Daftar transaksi pending, approved, rejected,
dan voided. 8. Laporan pertanggungjawaban periode yang dipublikasikan.

### 13.1 Definisi Saldo

Untuk akun tertentu pada waktu tertentu:

`Saldo = Saldo Awal + Pemasukan Disetujui - Pengeluaran Disetujui + Transfer Masuk - Transfer Keluar`

Transaksi pending/rejected/voided tidak masuk perhitungan saldo.

### 13.2 Definisi Total Pemasukan dan Pengeluaran

-   Total pemasukan hanya menghitung transaksi `INCOME` yang approved.
-   Total pengeluaran hanya menghitung transaksi `EXPENSE` yang
    approved.
-   `TRANSFER` dikecualikan dari total pemasukan dan pengeluaran
    organisasi.
-   `OPENING_BALANCE` menjadi bagian saldo awal, bukan pemasukan
    operasional.
-   Reversal harus memiliki perlakuan pelaporan yang konsisten dan
    terdokumentasi agar tidak menghitung transaksi asal dua kali.

### 13.3 Rekonsiliasi

Sistem perlu menyediakan proses rekonsiliasi manual dengan saldo fisik
kas dan saldo rekening bank. Versi 1 tidak terhubung otomatis ke bank.
Selisih hasil pemeriksaan dicatat melalui transaksi penyesuaian yang
memiliki alasan, pembuat, dan persetujuan.

------------------------------------------------------------------------

## 14. Non-Functional Requirements

  -----------------------------------------------------------------------
  Area                                Target kebutuhan
  ----------------------------------- -----------------------------------
  Responsiveness                      Mendukung smartphone, tablet, dan
                                      desktop

  Performance                         Halaman umum dan API lazimnya
                                      merespons cepat pada beban
                                      organisasi kecil; target numerik
                                      ditetapkan setelah pengukuran

  Availability                        Target operasional disepakati
                                      sebelum produksi

  Data integrity                      Operasi keuangan atomik dan
                                      konsisten

  Security                            HTTPS, password hashing, RBAC,
                                      validasi input

  Maintainability                     Modular monolith, TypeScript,
                                      dokumentasi API

  Backup                              Backup terjadwal dan uji restore

  Auditability                        Perubahan status dan aksi penting
                                      dapat ditelusuri

  Accessibility                       Kontras, label form, navigasi
                                      keyboard, dan status yang tidak
                                      bergantung pada warna
  -----------------------------------------------------------------------

Jangan menetapkan klaim kapasitas atau SLA sebelum infrastruktur dan
pola penggunaan nyata diketahui.

------------------------------------------------------------------------

## 15. Struktur Repository yang Disarankan

``` text
sistem-informasi-kas-pemuda/
├── frontend/
│   ├── src/
│   │   ├── assets/
│   │   ├── components/
│   │   ├── layouts/
│   │   ├── pages/
│   │   │   ├── dashboard/
│   │   │   ├── members/
│   │   │   ├── dues/
│   │   │   ├── income/
│   │   │   ├── expenses/
│   │   │   ├── approvals/
│   │   │   ├── transactions/
│   │   │   ├── reports/
│   │   │   └── settings/
│   │   ├── router/
│   │   ├── stores/
│   │   ├── services/
│   │   ├── composables/
│   │   └── types/
│   └── package.json
├── backend/
│   ├── src/
│   │   ├── config/
│   │   ├── middleware/
│   │   ├── modules/
│   │   │   ├── auth/
│   │   │   ├── users/
│   │   │   ├── members/
│   │   │   ├── cash-accounts/
│   │   │   ├── dues/
│   │   │   ├── contributors/
│   │   │   ├── transactions/
│   │   │   ├── approvals/
│   │   │   ├── reports/
│   │   │   ├── attachments/
│   │   │   └── audit/
│   │   ├── utils/
│   │   └── app.ts
│   ├── prisma/
│   │   ├── schema.prisma
│   │   ├── migrations/
│   │   └── seed.ts
│   └── package.json
├── docs/
│   ├── SRS.md
│   ├── ERD.md
│   ├── API.md
│   └── DEPLOYMENT.md
├── docker-compose.yml
├── .gitignore
└── README.md
```

Struktur ini adalah rekomendasi awal. Tim boleh menyesuaikan penamaan
dan pemisahan folder selama batas modul dan tanggung jawab tetap jelas.

------------------------------------------------------------------------

## 16. Rencana Tahapan Pengembangan

### Phase 0 --- Discovery dan Finalisasi Kebutuhan

-   Konfirmasi nominal dan periode iuran.
-   Konfirmasi daftar role dan kewenangan.
-   Konfirmasi kebijakan pembayaran parsial.
-   Konfirmasi kebutuhan bukti transaksi.
-   Konfirmasi saldo awal kas dan rekening.
-   Konfirmasi kategori pemasukan/pengeluaran.
-   Konfirmasi aturan publikasi laporan.

**Output:** SRS final, business rules final, dan backlog yang disetujui.

### Phase 1 --- Foundation

-   Inisialisasi repository.
-   Setup Vue, Express, TypeScript, PostgreSQL, dan Prisma.
-   Konfigurasi environment.
-   Schema dan migration.
-   Seed role, kategori, dan akun awal.
-   Authentication dan authorization.
-   Logging dan error handling.

**Output:** aplikasi dapat dijalankan di development dan pengguna dapat
login dengan role yang benar.

### Phase 2 --- Master Data dan Iuran

-   Manajemen pengguna dan anggota.
-   Periode iuran.
-   Pembuatan tagihan.
-   Pencatatan pembayaran.
-   Status tagihan.
-   Portal iuran anggota.

**Output:** siklus iuran dapat diuji dari pembuatan periode sampai
pembayaran disetujui.

### Phase 3 --- Transaksi Keuangan

-   Akun kas tunai dan bank.
-   Pemasukan pabrik.
-   Pemasukan rosok.
-   Pengeluaran.
-   Transfer internal.
-   Approval ketua.
-   Reversal dan audit trail.

**Output:** saldo akun dan histori transaksi konsisten.

### Phase 4 --- Dashboard dan Laporan

-   Dashboard pengurus.
-   Dashboard anggota.
-   Filter transaksi.
-   Laporan sumber pemasukan.
-   Laporan pengeluaran.
-   Publikasi laporan.
-   Ekspor laporan.

**Output:** laporan dapat direkonsiliasi dengan transaksi sumber.

### Phase 5 --- QA, Security, dan Deployment

-   Unit test dan integration test.
-   Pengujian role/permission.
-   Pengujian saldo dan transfer.
-   Pengujian approval dan reversal.
-   Pengujian responsivitas.
-   Backup dan restore.
-   Deployment staging lalu production.
-   UAT bersama pengurus.

**Output:** release candidate yang telah melewati kriteria penerimaan.

------------------------------------------------------------------------

## 17. Kriteria Penerimaan (Acceptance Criteria)

Produk tidak dinyatakan siap produksi hanya karena halaman dapat dibuka.
Minimal skenario berikut harus lulus.

  -----------------------------------------------------------------------
  ID                      Skenario                Hasil yang diharapkan
  ----------------------- ----------------------- -----------------------
  AC-01                   Bendahara mencatat      Transaksi tersimpan
                          pemasukan iuran         pending dan tagihan
                                                  belum dianggap lunas
                                                  sebelum approval

  AC-02                   Ketua menyetujui        Transaksi masuk
                          pembayaran              perhitungan saldo dan
                                                  status tagihan
                                                  diperbarui

  AC-03                   Ketua menolak transaksi Saldo tidak berubah dan
                                                  alasan penolakan
                                                  tercatat

  AC-04                   Bendahara membuat       Nominal variabel
                          kontribusi pabrik       tersimpan dengan
                                                  identitas kontributor

  AC-05                   Bendahara mencatat      Total hasil penjualan
                          penjualan rosok         tercatat tanpa
                                                  kebutuhan stok

  AC-06                   Bendahara mencatat      Saldo belum berkurang
                          pengeluaran             sampai transaksi
                                                  disetujui

  AC-07                   Bendahara mencatat      Saldo kas turun, saldo
                          transfer kas ke bank    bank naik, total aset
                                                  kas tidak berubah

  AC-08                   Anggota membuka tagihan Anggota hanya melihat
                                                  tagihan miliknya

  AC-09                   Anggota membuka laporan Hanya laporan yang
                                                  telah dipublikasikan
                                                  yang terlihat

  AC-10                   Pengguna mencoba        Sistem menolak aksi
                          menyetujui transaksi    
                          sendiri                 

  AC-11                   Transaksi approved      Sistem menolak
                          hendak dihapus          penghapusan langsung

  AC-12                   Transaksi direversal    Transaksi asal tetap
                                                  ada dan dampak koreksi
                                                  dapat ditelusuri

  AC-13                   Pengguna mengunggah     Sistem menolak file
                          file tidak valid        sesuai kebijakan
                                                  keamanan

  AC-14                   Pengguna tanpa hak      API mengembalikan 403
                          akses membuka endpoint  atau respons aman yang
                          terlarang               sesuai
  -----------------------------------------------------------------------

### 17.1 Pengujian Perhitungan Saldo

QA harus menyiapkan skenario dengan: - Saldo awal kas dan bank. -
Pemasukan tunai. - Pemasukan ke rekening. - Pengeluaran tunai. -
Pengeluaran dari rekening. - Transfer tunai ke bank. - Transaksi pending
dan rejected. - Reversal transaksi.

Hasil akhir harus cocok dengan perhitungan manual yang telah disetujui
tester.

------------------------------------------------------------------------

## 18. Risiko dan Mitigasi

  -----------------------------------------------------------------------
  Risiko                  Dampak                  Mitigasi
  ----------------------- ----------------------- -----------------------
  Salah input nominal     Saldo dan laporan       Validasi, konfirmasi,
                          keliru                  approval, reversal

  Persetujuan ganda       Saldo tercatat ganda    Atomic update,
                                                  idempotency,
                                                  concurrency control

  Pengguna melihat data   Kebocoran data          RBAC dan object-level
  yang tidak berhak                               authorization

  Transaksi approved      Histori tidak dapat     Immutability dan
  diubah                  dipercaya               reversal

  Transfer dihitung       Laporan menyesatkan     Jenis transaksi
  sebagai pemasukan                               transfer terpisah

  Bukti transaksi         Risiko privasi          Private storage dan
  terekspos                                       kontrol akses

  Database rusak/hilang   Operasional terganggu   Backup dan uji restore

  Kebutuhan organisasi    Rework                  Konfigurasi master data
  berubah                                         dan change control
  -----------------------------------------------------------------------

------------------------------------------------------------------------

## 19. Panduan untuk Tim Development

Sebelum mulai coding, seluruh anggota tim perlu menyepakati hal berikut:

1.  Dokumen ini menjadi acuan awal, bukan pengganti klarifikasi dengan
    pengurus.
2.  Jangan mengarang nominal, jadwal, data anggota, atau kebijakan
    organisasi.
3.  Jangan membuat fitur inventaris rosok pada versi 1.
4.  Jangan menghitung transaksi pending sebagai saldo.
5.  Jangan menghapus transaksi approved.
6.  Jangan mempercayai validasi frontend sebagai satu-satunya validasi.
7.  Jangan membuka seluruh data keuangan kepada akun anggota.
8.  Jangan melakukan perubahan schema produksi secara manual tanpa
    migration yang tercatat.
9.  Setiap perubahan kebutuhan harus diperbarui pada dokumen dan
    backlog.
10. Setiap fitur keuangan harus memiliki unit test atau integration test
    yang relevan.

### Definition of Done

Sebuah fitur dianggap selesai apabila: - Business rule telah diterapkan
di backend. - Hak akses telah diuji. - Validasi input dan error state
tersedia. - Perubahan database memiliki migration. - Audit log tersedia
untuk aksi penting. - Unit/integration test lulus. - UI responsif dan
telah diuji pada ukuran layar utama. - Dokumentasi API atau penggunaan
diperbarui. - Tidak ada data sensitif yang terekspos.

------------------------------------------------------------------------

## 20. Daftar Keputusan yang Harus Dikunci Sebelum Produksi

Daftar ini merupakan pekerjaan lanjutan untuk Product Owner/pengurus dan
tim Dev.

  ------------------------------------------------------------------------
                           No. Keputusan             Status
  ---------------------------- --------------------- ---------------------
                             1 Nominal iuran anggota Belum ditetapkan

                             2 Periode iuran dan     Belum ditetapkan
                               jatuh tempo           

                             3 Pembayaran parsial    Perlu konfirmasi
                               diperbolehkan atau    
                               tidak                 

                             4 Pembayaran berlebih   Perlu konfirmasi
                               dan pengembalian dana 

                             5 Saldo awal kas tunai  Belum diinput
                               dan rekening          

                             6 Daftar rekening dan   Perlu konfirmasi
                               pengelola rekening    

                             7 Daftar kategori       Perlu konfirmasi
                               pengeluaran           

                             8 Bukti transaksi wajib Perlu konfirmasi
                               atau opsional         

                             9 Batas nominal dan     Perlu konfirmasi
                               aturan persetujuan    

                            10 Anggota boleh melihat Perlu konfirmasi
                               laporan agregat       
                               sedetail apa          

                            11 Format dan periode    Perlu konfirmasi
                               publikasi laporan     

                            12 Kebijakan retensi     Perlu ditetapkan
                               data dan backup       

                            13 Apakah satu           Perlu konfirmasi
                               pembayaran dapat      
                               dialokasikan ke       
                               beberapa tagihan      

                            14 Siapa yang melakukan  Perlu konfirmasi
                               rekonsiliasi kas dan  
                               bank                  
  ------------------------------------------------------------------------

------------------------------------------------------------------------

## 21. Rekomendasi Langkah Pertama Tim

Urutan kerja yang direkomendasikan:

1.  **Product Owner/pengurus:** memvalidasi bagian 2, 4, 6, dan 20.
2.  **System Analyst:** menyelesaikan SRS, use case, activity diagram,
    dan ERD fisik.
3.  **Backend Developer:** memfinalisasi Prisma schema, constraint
    PostgreSQL, migration, dan seed.
4.  **Frontend Developer/UI Designer:** membuat wireframe berdasarkan
    role dan workflow.
5.  **QA:** menyusun test case dari acceptance criteria.
6.  **Seluruh tim:** melakukan design review sebelum sprint
    implementasi.

### Gate sebelum coding transaksi keuangan

Implementasi modul transaksi belum boleh dimulai sebelum: - Struktur
transaksi dan transfer disetujui. - Aturan saldo awal disepakati. -
Aturan approval dan reversal disepakati. - Model pembayaran iuran dan
alokasinya disepakati. - ERD dan migration direview backend lead. - Test
case perhitungan saldo tersedia.

------------------------------------------------------------------------

## 22. Penutup

Sistem Informasi Kas Pemuda ditujukan untuk menjadi alat kerja
operasional yang sederhana bagi pengurus, tetapi tetap kuat dalam
menjaga integritas data keuangan.

Keberhasilan sistem tidak diukur dari banyaknya fitur, melainkan dari
kemampuan sistem mencatat setiap uang masuk dan keluar secara benar,
menjelaskan perubahan saldo, membatasi akses sesuai kewenangan, dan
menyediakan laporan yang dapat dipertanggungjawabkan kepada anggota.

**Prinsip akhir: setiap rupiah harus memiliki sumber, tujuan, status,
dan jejak pencatatan yang jelas.**

------------------------------------------------------------------------

**Akhir Dokumen --- Dokumen Pra-Produksi SIKP v0.1**
