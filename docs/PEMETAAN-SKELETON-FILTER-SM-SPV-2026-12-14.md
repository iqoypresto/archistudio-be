# Pemetaan skeleton saat filter SM dan SPV

Status: pemetaan awal telah diterapkan pada 14 Desember 2026. Temuan di bawah disimpan sebagai catatan sebelum perbaikan. Implementasi dan verifikasi terbaru dijelaskan di [PERBAIKAN-FILTER-SM-SPV-2026-12-14.md](./PERBAIKAN-FILTER-SM-SPV-2026-12-14.md).

## Aturan batas loading

Skeleton mengikuti unit data yang belum tersedia. Header, navigasi, kontrol filter, tab dan isian form tidak ikut diganti ketika hasil query berubah. `AsyncStateView` tetap mengatur loading/empty/error/success di batas data tersebut.

| Interaksi | Bagian yang berubah | Bagian yang dipertahankan | Target indikator |
|---|---|---|---|
| Reload atau masuk route tanpa data | Data halaman tujuan | Frame dan judul route | Skeleton sesuai role/route |
| Refresh query yang sama | Data dari query yang sama | Semua konten cache yang masih diizinkan | Status memperbarui; tanpa skeleton |
| Pagination atau sort daftar | Daftar dan metadata halaman | Header, kontrol, ringkasan di luar daftar | Daftar lama + status memperbarui; tandai sebagai hasil sebelumnya, cegah aksi/pagination ganda |
| Filter pencarian/jenis/tanggal dalam cakupan sama | Hasil daftar dan total hasil filter | Kontrol dan bagian independen | Pertahankan hasil sebelumnya dengan status; empty hanya setelah respons sukses |
| Pindah project/area/minggu | Angka, grafik dan daftar yang bergantung pada cakupan | Shell, pilihan filter, tab, tombol periode | Skeleton lokal bila cakupan baru belum punya cache; jangan tampilkan angka lama sebagai milik cakupan baru |
| Pindah record detail | Isi record tujuan | Shell dan header yang diketahui | Skeleton lokal detail jika belum ada cache record itu |
| Pindah tab | Isi tab tujuan | Header, tab dan kontrol bersama | Cache tab bila tersedia; skeleton hanya pada isi tab yang belum tersedia |
| Filter lokal atas data yang sudah dimuat | Tampilan hasil lokal | Semua data dan kontrol | Tidak perlu skeleton atau request tambahan |
| Form mengubah area/tanggal atau menyimpan | Opsi turunan/status validasi/submit | Input yang diketik, foto dan draft | Indikator lokal/disabled submit; jangan mengganti form dengan skeleton |
| API menolak akses atau record hilang | Konten yang ditolak | Shell aman dan kontrol yang relevan | Error/empty sesuai kontrak; konten lama disembunyikan |

Data sebelumnya untuk pagination/pencarian hanya boleh dipertahankan dalam role, endpoint, project/area dan domain data yang sama. `keepPreviousData` tidak dipasang global. Batas scope dibandingkan di hook; query key tetap mencakup seluruh filter. Detail/form/export/aksi pada hasil lama tidak boleh mengirim scope filter baru dengan data lama.

## Temuan dari kode

1. **Keuangan SM — prioritas utama.** `ManagerFinanceContent.tsx` mengembalikan `ManagerPageLoading` ketika context atau projectSummary pertama dimuat untuk key baru. Pergantian minggu/project bisa mengganti seluruh header, controls dan tabs. Batas ini perlu dipersempit menjadi context selector (bila memang belum tersedia), ringkasan, dan daftar. Wrapper summary saat ini juga membungkus `Tabs` dan filter transaksi; pergantian area/kategori dapat membuat tab/filter ikut menghilang. Project summary independen dari page/sort/area/kategori transaksi; hanya ringkasan hasil filter + daftar yang perlu memperbarui. Saat sort/page berubah, total/grafik project tidak perlu skeleton.
2. **Keuangan SPV.** `SupervisorFinancePage.tsx` memberi `key={areaId:weekStart}` pada `ExpenseSummaryAndHistory`, menyebabkan remount ketika area/minggu berubah. Hilangkan remount jika state lokal tidak perlu direset; pertahankan kontrol minggu. Tetap pisahkan loading summary dan list. Pagination list tidak memerlukan reload summary. Cakupan area/minggu baru yang belum tercache memakai skeleton pada angka/grafik/list saja.
3. **Riwayat laporan SM, laporan SPV yang dilihat SM, dan riwayat SPV.** Hook menggunakan query key filter baru tanpa placeholder sebelumnya. Skeleton daftar pada key baru saat ini wajar secara teknis, tetapi bisa diganti hasil sebelumnya + status saat scope tetap sama. Filter, tab dan header tetap di luar wrapper hasil. Jumlah hasil harus berasal dari respons yang ditandai, bukan dianggap hasil terbaru sebelum request selesai.
4. **Kewajiban laporan SM/SPV.** Pagination/filter memengaruhi daftar. Toolbar Segarkan, project filter dan tab tidak membutuhkan skeleton ulang. Hook work-items SPV belum menyediakan placeholder walaupun pagination membaca `isPlaceholderData`.
5. **Project.** Daftar project SPV sudah mengaktifkan `keepPreviousData` pada hook untuk pagination; pola ini dapat dipertahankan. Daftar project SM belum menggunakannya. Detail project baru tetap memakai skeleton khusus record, bukan data project sebelumnya.
6. **Gambar dan Comms.** Pencarian mengganti query server; hook belum mempertahankan hasil sebelumnya. Nama project, tab arah dan input pencarian tidak perlu skeleton. Daftar boleh dipertahankan untuk pencarian dalam project dan arah yang sama; pergantian project/arah tidak boleh menampilkan dokumen lama sebagai hasil baru. Cakupan yang belum tersedia menggunakan skeleton daftar saja. Debounce pencarian perlu dinilai terpisah untuk mengurangi request, bukan ditambahkan ke animasi skeleton.
7. **Beranda dan form.** Tidak perlu dipasangi placeholder lintas filter secara global. Beranda memperbarui kartu sesuai query masing-masing; form mempertahankan draft selama refetch konteks yang sama. Loading draft awal/pilihan turunan tidak boleh menghapus input lain.

## Urutan tindak lanjut

1. Pisahkan batas data dari header/filter/tab pada keuangan SM; hapus pemicu full-page skeleton saat filter berubah.
2. Stabilkan mounting kontrol minggu SPV dan pisahkan summary/list.
3. Tambahkan placeholder yang dibatasi scope pada list/history/pagination yang relevan, dengan status dan aksi yang aman.
4. Uji request tertunda, respons kosong, error jaringan, 403/404, dan pergantian filter cepat. Verifikasi DOM kontrol tetap mounted, fokus/scroll/input terjaga, hasil request lama tidak menggantikan pilihan baru, serta ringkasan independen tidak membuat request/skeleton tambahan.
