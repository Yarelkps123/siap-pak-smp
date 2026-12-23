/* ============================================================
   SIAP-PAK-SMP — Default Curriculum Data (Kurikulum Merdeka)
   Pendidikan Agama Kristen dan Budi Pekerti — Fase D (Kelas 7, 8, 9)
   Rujukan CP: Keputusan Kepala BSKAP No. 032/H/KR/2024
   ============================================================ */

(function () {
  const DEFAULT_IDENTITY = {
    instansi: "PEMERINTAH KABUPATEN / KOTA",
    dinas: "DINAS PENDIDIKAN DAN KEBUDAYAAN",
    sekolah: "SMP NEGERI HARAPAN BANGSA",
    npsn: "10203040",
    logoAplikasi: "",
    logoDinas: "",
    logoSekolah: "",
    alamat: "Jl. Pendidikan No. 45, Kec. Tengah, Telp. (021) 555-0192",
    tahunAjaran: "2026/2027",
    fase: "D (Kelas VII, VIII, dan IX SMP)",
    mapel: "Pendidikan Agama Kristen dan Budi Pekerti",
    alokasiMinggu: 2,
    p5Minggu: 1,
    kkmDefault: 75,
    kepalaSekolah: "Drs. Hendra Gunawan, M.Pd.",
    nipKepsek: "19720415 199802 1 003",
    namaGuru: "Maria Kristiana, S.Th.",
    nipGuru: "19890621 201503 2 008",
    kota: "Jakarta",
    tanggalTtd: "13 Juli 2026"
  };

  const CP_UMUM_FASE_D = {
    regulasi: "Keputusan Kepala BSKAP Kemendikbudristek No. 032/H/KR/2024",
    rasional: "Pada Fase D, peserta didik berada pada masa remaja awal yang mengalami pencarian jati diri serta perkembangan berpikir kritis, emosional, dan spiritual. Pembelajaran Pendidikan Agama Kristen dan Budi Pekerti diarahkan agar peserta didik mampu mengaitkan nilai-nilai iman Kristen dengan kehidupan nyata, tantangan modern, serta membangun relasi harmonis dengan Allah, sesama, dan alam.",
    teks: "Pada akhir Fase D, peserta didik memahami karya Allah dalam hidup yang mengubah masa depan manusia dan dunia, serta perkembangan IPTEK yang dihadirkan gereja secara bertanggung jawab. Peserta didik memahami Allah memelihara seluruh ciptaan-Nya dan kehidupan manusia yang dinamis berada dalam pemeliharaan-Nya. Peserta didik memahami teladan Yesus Kristus dalam hidup beriman dan karya Roh Kudus yang memimpin orang beriman dalam menghadapi berbagai tantangan. Peserta didik memahami pergaulan remaja masa kini dan menjalaninya dengan meneladani hidup Yesus Kristus, bersikap rendah hati, menguasai diri, dan peduli terhadap sesama. Peserta didik juga memahami makna kehadiran gereja dalam pelayanan yang membawa pembaruan bagi dunia, model dialog dan kerja sama antarumat beragama dalam rangka penguatan moderasi beragama, serta memahami tugas manusia dari Allah untuk mengolah dan memelihara alam dan lingkungan hidup."
  };

  const ELEMEN = [
    {
      id: "el-1",
      kode: "E1",
      nama: "Allah Berkarya",
      badgeClass: "badge-el-1",
      color: "#1B365D",
      ringkasan: "Memahami Allah yang diimani sebagai Pencipta, Pemelihara, Penyelamat, dan Pembaru kehidupan, serta panggilan manusia sebagai rekan sekerja Allah.",
      subelemen: [
        {
          id: "sub-1a",
          nama: "Allah Pencipta",
          cp: "Peserta didik memahami karya Allah dalam hidup manusia yang mengubah masa depan manusia dan dunia, perkembangan iptek, serta bagaimana karya Allah melalui berbagai perubahan dihadirkan gereja dengan memanfaatkan iptek secara bertanggung jawab."
        },
        {
          id: "sub-1b",
          nama: "Allah Pemelihara",
          cp: "Peserta didik memahami bahwa Allah memelihara seluruh ciptaan-Nya dan kehidupan manusia yang dinamis berada dalam pemeliharaan-Nya, di mana pemeliharaan tersebut memberikan inspirasi dalam kehidupan sehari-hari."
        },
        {
          id: "sub-1c",
          nama: "Allah Penyelamat",
          cp: "Peserta didik memahami teladan Yesus Kristus dalam hidup beriman serta karya penyelamatan dan pengampunan Allah bagi seluruh manusia."
        },
        {
          id: "sub-1d",
          nama: "Allah Pembaru",
          cp: "Peserta didik memahami karya Roh Kudus yang memimpin dan memperbarui hidup orang beriman dalam menghadapi berbagai tantangan masa kini."
        }
      ]
    },
    {
      id: "el-2",
      kode: "E2",
      nama: "Manusia dan Nilai-Nilai Kristiani",
      badgeClass: "badge-el-2",
      color: "#8E5B12",
      ringkasan: "Memahami hakikat manusia sebagai ciptaan Allah yang terbatas namun bernilai, serta mewujudkan hidup sesuai nilai-nilai Kristiani.",
      subelemen: [
        {
          id: "sub-2a",
          nama: "Hakikat Manusia",
          cp: "Peserta didik memahami hakikat dirinya sebagai remaja ciptaan Allah dengan segala kelebihan dan keterbatasan, serta memahami pergaulan remaja masa kini secara bijak dan bertanggung jawab."
        },
        {
          id: "sub-2b",
          nama: "Nilai-nilai Kristiani",
          cp: "Peserta didik menjalani kehidupan dengan meneladani hidup Yesus Kristus, bersikap rendah hati, beriman, berpengharapan, berbuah Roh, menguasai diri, disiplin, dan peduli terhadap sesama dalam kehidupan sehari-hari."
        }
      ]
    },
    {
      id: "el-3",
      kode: "E3",
      nama: "Gereja dan Masyarakat Majemuk",
      badgeClass: "badge-el-3",
      color: "#6C3B6E",
      ringkasan: "Memahami tugas panggilan gereja (bersekutu, bersaksi, melayani) serta mewujudkan solidaritas dan moderasi beragama dalam masyarakat majemuk.",
      subelemen: [
        {
          id: "sub-3a",
          nama: "Tugas Panggilan Gereja",
          cp: "Peserta didik memahami makna kehadiran gereja dalam pelayanan (koinonia, marturia, diakonia) yang membawa pembaruan bagi dunia secara keseluruhan."
        },
        {
          id: "sub-3b",
          nama: "Masyarakat Majemuk",
          cp: "Peserta didik mensyukuri keberagaman suku, budaya, ras, dan agama sebagai anugerah Allah, serta memahami model dialog dan kerja sama antarumat beragama dalam rangka penguatan moderasi beragama."
        }
      ]
    },
    {
      id: "el-4",
      kode: "E4",
      nama: "Alam dan Lingkungan Hidup",
      badgeClass: "badge-el-4",
      color: "#24634E",
      ringkasan: "Memahami pemeliharaan Allah atas alam semesta serta tanggung jawab manusia mengelola, melestarikan, dan menerapkan pola hidup ugahari.",
      subelemen: [
        {
          id: "sub-4a",
          nama: "Alam Ciptaan Allah",
          cp: "Peserta didik memahami bahwa pemeliharaan Allah terus berlangsung terhadap alam dan manusia di segala situasi, serta mengkritisi kerusakan alam akibat ulah manusia."
        },
        {
          id: "sub-4b",
          nama: "Tanggung Jawab Manusia Terhadap Alam",
          cp: "Peserta didik menyadari bahwa manusia diberi tugas oleh Allah untuk mengolah, memelihara, dan melestarikan alam dan lingkungan hidup serta menerapkan gaya hidup ramah lingkungan/ugahari."
        }
      ]
    }
  ];

  // 42 Tujuan Pembelajaran (14 per grade — 72 JP Kls 7, 72 JP Kls 8, 64 JP Kls 9)
  const DEFAULT_TP_LIST = [
    // ==================== KELAS 7 — SEMESTER 1 (36 JP) ====================
    {
      id: "tp-7-1", grade: 7, semester: 1, order: 1, code: "7.1",
      bab: "Bab 1: Karya Allah Mengubah Hidupku",
      elemenId: "el-1", subelemen: "Allah Pencipta",
      tp: "Peserta didik mampu menjelaskan karya Allah yang mengubah hidup dan masa depan manusia serta mengekspresikan rasa syukur melalui refleksi pribadi.",
      lingkupMateri: "Perubahan hidup manusia oleh karya Allah; harapan dan masa depan dalam Tuhan.",
      indikator: "Mengidentifikasi bukti perubahan hidup dalam tokoh Alkitab dan pengalaman pribadi; menulis refleksi syukur.",
      ayat: "Yeremia 29:11; 2 Korintus 5:17",
      dimensiP5: "Beriman & Bertakwa; Mandiri",
      asesmen: "Diagnostik, jurnal refleksi, kuis singkat",
      sumber: "Alkitab, Buku Siswa PAK-BP Kelas VII Kemendikbudristek Bab 1",
      jp: 4
    },
    {
      id: "tp-7-2", grade: 7, semester: 1, order: 2, code: "7.2",
      bab: "Bab 2: Pemeliharaan Allah Nyata dalam Hidupku",
      elemenId: "el-1", subelemen: "Allah Pemelihara",
      tp: "Peserta didik mampu menganalisis bentuk-bentuk pemeliharaan Allah dalam dinamika kehidupan remaja dan meresponsnya dengan sikap percaya.",
      lingkupMateri: "Pemeliharaan Allah dalam suka dan duka; peran keluarga sebagai alat pemeliharaan Allah.",
      indikator: "Menyebutkan contoh pemeliharaan Allah dalam hidup; menyajikan kesaksian/poster syukur.",
      ayat: "Mazmur 23:1-6; Matius 6:25-34",
      dimensiP5: "Beriman & Bertakwa; Bernalar Kritis",
      asesmen: "Observasi diskusi, poster/karya syukur, tes tulis",
      sumber: "Alkitab, Buku Siswa PAK-BP Kelas VII Bab 2",
      jp: 6
    },
    {
      id: "tp-7-3", grade: 7, semester: 1, order: 3, code: "7.3",
      bab: "Bab 3: Alam Semesta Turut Dikasihi-Nya",
      elemenId: "el-4", subelemen: "Alam Ciptaan Allah",
      tp: "Peserta didik mampu memahami bahwa alam semesta adalah ciptaan yang dikasihi Allah sehingga patut dihargai dan disyukuri.",
      lingkupMateri: "Kisah penciptaan; kasih Allah atas seluruh ekosistem dan makhluk hidup.",
      indikator: "Menjelaskan nilai ciptaan berdasarkan Kejadian 1; mengidentifikasi bentuk kasih Allah melalui alam.",
      ayat: "Kejadian 1:1-31; Mazmur 19:1-4",
      dimensiP5: "Beriman & Bertakwa; Berkebinekaan Global",
      asesmen: "LKPD analisis teks Alkitab, presentasi kelompok",
      sumber: "Alkitab, Buku Siswa PAK-BP Kelas VII Bab 3",
      jp: 4
    },
    {
      id: "tp-7-4", grade: 7, semester: 1, order: 4, code: "7.4",
      bab: "Bab 4: Merawat Alam adalah Tanggung Jawabku",
      elemenId: "el-4", subelemen: "Tanggung Jawab Manusia Terhadap Alam",
      tp: "Peserta didik mampu merancang dan mempraktikkan tindakan nyata dalam menjaga, merawat, dan melestarikan lingkungan sekolah maupun rumah.",
      lingkupMateri: "Mandat Allah merawat bumi; pengelolaan sampah, penghematan air dan energi.",
      indikator: "Mengidentifikasi masalah lingkungan sekitar; melaksanakan proyek mini ramah lingkungan.",
      ayat: "Kejadian 2:15; Amsal 12:10",
      dimensiP5: "Gotong Royong; Kreatif",
      asesmen: "Unjuk kerja/proyek aksi hijau, rubrik observasi",
      sumber: "Alkitab, Buku Siswa PAK-BP Kelas VII Bab 4, lingkungan sekolah",
      jp: 6
    },
    {
      id: "tp-7-5", grade: 7, semester: 1, order: 5, code: "7.5",
      bab: "Bab 5: Pengampunan Allah Menyelamatkan Manusia",
      elemenId: "el-1", subelemen: "Allah Penyelamat",
      tp: "Peserta didik mampu menghayati makna pengampunan Allah dalam Yesus Kristus dan menerapkannya dalam relasi dengan sesama yang bersalah.",
      lingkupMateri: "Makna pengampunan tanpa batas; keteladanan Yesus mengampuni.",
      indikator: "Menceritakan kembali perumpamaan pengampunan; mempraktikkan komitmen berdamai.",
      ayat: "Matius 18:21-35; Efesus 4:32",
      dimensiP5: "Beriman & Bertakwa; Berkebinekaan Global",
      asesmen: "Bermain peran (roleplay), refleksi diri, sumatif bab",
      sumber: "Alkitab, Buku Siswa PAK-BP Kelas VII Bab 5",
      jp: 6
    },
    {
      id: "tp-7-6", grade: 7, semester: 1, order: 6, code: "7.6",
      bab: "Bab 6: Gereja Pewarta Kabar Keselamatan",
      elemenId: "el-3", subelemen: "Tugas Panggilan Gereja",
      tp: "Peserta didik mampu menjelaskan peran gereja sebagai persekutuan orang percaya yang mewartakan kabar keselamatan Allah bagi dunia.",
      lingkupMateri: "Sejarah gereja mula-mula; Amanat Agung dan peran remaja dalam gereja.",
      indikator: "Menjelaskan ciri gereja mula-mula; menyebutkan contoh keterlibatan remaja dalam pelayanan.",
      ayat: "Matius 28:18-20; Kisah Para Rasul 2:41-47",
      dimensiP5: "Gotong Royong; Bernalar Kritis",
      asesmen: "Peta konsep, diskusi kelompok, tes tertulis",
      sumber: "Alkitab, Buku Siswa PAK-BP Kelas VII Bab 6",
      jp: 4
    },
    {
      id: "tp-7-7", grade: 7, semester: 1, order: 7, code: "7.7",
      bab: "Bab 7: Kasih Penyelamatan Allah bagi Semua",
      elemenId: "el-1", subelemen: "Allah Penyelamat",
      tp: "Peserta didik mampu mengakui kasih penyelamatan Allah yang bersifat universal bagi semua manusia tanpa membeda-bedakan latar belakang.",
      lingkupMateri: "Inklusivitas kasih Allah; makna pengorbanan Kristus bagi dunia.",
      indikator: "Menyimpulkan bukti kasih universal Allah; membuat kartu/pesan kasih untuk sesama.",
      ayat: "Yohanes 3:16-17; Roma 5:8",
      dimensiP5: "Beriman & Bertakwa; Kreatif",
      asesmen: "Produk kreatif, tes sumatif akhir semester 1",
      sumber: "Alkitab, Buku Siswa PAK-BP Kelas VII Bab 7",
      jp: 6
    },

    // ==================== KELAS 7 — SEMESTER 2 (36 JP) ====================
    {
      id: "tp-7-8", grade: 7, semester: 2, order: 8, code: "7.8",
      bab: "Bab 8: Injil Allah Suluh Langkah Hidupku",
      elemenId: "el-2", subelemen: "Nilai-nilai Kristiani",
      tp: "Peserta didik mampu menjadikan Alkitab dan Injil Allah sebagai pedoman dalam mengambil keputusan sehari-hari sebagai remaja Kristen.",
      lingkupMateri: "Manfaat Firman Tuhan; kebiasaan membaca dan merenungkan Alkitab.",
      indikator: "Menganalisis contoh keputusan bijak sesuai Firman Tuhan; menyusun jadwal saat teduh.",
      ayat: "Mazmur 119:105; 2 Timotius 3:16-17",
      dimensiP5: "Beriman & Bertakwa; Mandiri",
      asesmen: "Jurnal saat teduh 7 hari, kuis pemahaman",
      sumber: "Alkitab, Buku Siswa PAK-BP Kelas VII Bab 8",
      jp: 4
    },
    {
      id: "tp-7-9", grade: 7, semester: 2, order: 9, code: "7.9",
      bab: "Bab 9: Aku Mau Setia Beribadah kepada Tuhan",
      elemenId: "el-2", subelemen: "Hakikat Manusia",
      tp: "Peserta didik mampu memaknai ibadah yang sejati bukan hanya seremonial, melainkan kesetiaan hidup yang memuliakan Tuhan setiap hari.",
      lingkupMateri: "Makna ibadah sejati; kesetiaan bersekutu dan bersyukur.",
      indikator: "Membedakan ibadah seremonial dan ibadah sejati; merencanakan sikap ibadah harian.",
      ayat: "Ibrani 10:25; Roma 12:1",
      dimensiP5: "Beriman & Bertakwa; Mandiri",
      asesmen: "LKPD studi kasus, refleksi pribadi",
      sumber: "Alkitab, Buku Siswa PAK-BP Kelas VII Bab 9",
      jp: 4
    },
    {
      id: "tp-7-10", grade: 7, semester: 2, order: 10, code: "7.10",
      bab: "Bab 10: Roh Kudus Mengubah Hidupku",
      elemenId: "el-1", subelemen: "Allah Pembaru",
      tp: "Peserta didik mampu memahami karya Roh Kudus sebagai Penolong dan Pembaru yang memampukan remaja hidup benar di tengah tantangan.",
      lingkupMateri: "Peran Roh Kudus bagi orang percaya; transformasi karakter remaja.",
      indikator: "Menjelaskan peran Roh Kudus berdasarkan Yohanes 14; mengidentifikasi sikap hidup yang diperbarui.",
      ayat: "Yohanes 14:15-26; Kisah Para Rasul 1:8",
      dimensiP5: "Beriman & Bertakwa; Bernalar Kritis",
      asesmen: "Presentasi kelompok, tes tulis uraian",
      sumber: "Alkitab, Buku Siswa PAK-BP Kelas VII Bab 10",
      jp: 6
    },
    {
      id: "tp-7-11", grade: 7, semester: 2, order: 11, code: "7.11",
      bab: "Bab 11: Buah-buah Roh sebagai Pedoman Hidup",
      elemenId: "el-2", subelemen: "Nilai-nilai Kristiani",
      tp: "Peserta didik mampu menjelaskan kesembilan buah Roh dan mempraktikkannya secara konsisten di rumah, sekolah, dan pergaulan.",
      lingkupMateri: "Kasih, sukacita, damai sejahtera, kesabaran, kemurahan, kebaikan, kesetiaan, kelemahlembutan, penguasaan diri.",
      indikator: "Mengaitkan buah Roh dengan situasi remaja; menyelesaikan tantangan harian buah Roh.",
      ayat: "Galatia 5:22-23",
      dimensiP5: "Beriman & Bertakwa; Kreatif",
      asesmen: "Lembar penilaian diri, infografis/poster, kuis",
      sumber: "Alkitab, Buku Siswa PAK-BP Kelas VII Bab 11",
      jp: 6
    },
    {
      id: "tp-7-12", grade: 7, semester: 2, order: 12, code: "7.12",
      bab: "Bab 12: Bersikap Disiplin dan Bertanggung Jawab",
      elemenId: "el-2", subelemen: "Nilai-nilai Kristiani",
      tp: "Peserta didik mampu mempraktikkan sikap disiplin waktu, belajar, dan tanggung jawab sebagai wujud ketaatan iman Kristen.",
      lingkupMateri: "Disiplin sebagai karakter Kristen; manajemen waktu belajar dan bermain.",
      indikator: "Menyusun jadwal harian seimbang; mengevaluasi penerapan disiplin diri selama satu pekan.",
      ayat: "Amsal 12:1; Kolose 3:23",
      dimensiP5: "Mandiri; Bernalar Kritis",
      asesmen: "Portofolio jadwal harian, observasi sikap",
      sumber: "Alkitab, Buku Siswa PAK-BP Kelas VII Bab 12",
      jp: 6
    },
    {
      id: "tp-7-13", grade: 7, semester: 2, order: 13, code: "7.13",
      bab: "Bab 13: Hidup Rukun dengan Sesama Berbeda Agama",
      elemenId: "el-3", subelemen: "Masyarakat Majemuk",
      tp: "Peserta didik mampu menunjukkan sikap hormat, rendah hati, dan kerukunan terhadap teman serta sesama yang berbeda agama.",
      lingkupMateri: "Toleransi aktif; teladan Orang Samaria yang Baik Hati.",
      indikator: "Memberi contoh sikap rukun di sekolah majemuk; menyusun komitmen anti-intoleransi.",
      ayat: "Roma 12:18; Lukas 10:25-37",
      dimensiP5: "Berkebinekaan Global; Gotong Royong",
      asesmen: "Analisis studi kasus, diskusi panel kelas",
      sumber: "Alkitab, Buku Siswa PAK-BP Kelas VII Bab 13",
      jp: 4
    },
    {
      id: "tp-7-14", grade: 7, semester: 2, order: 14, code: "7.14",
      bab: "Bab 14: Kebersamaan di Tengah Keberagaman",
      elemenId: "el-3", subelemen: "Masyarakat Majemuk",
      tp: "Peserta didik mampu membangun kerja sama dan kebersamaan yang harmonis di tengah keberagaman suku, budaya, dan latar belakang.",
      lingkupMateri: "Keberagaman sebagai anugerah Allah; persatuan dalam perbedaan.",
      indikator: "Merancang kegiatan/kampanye kerukunan kelas; merefleksikan nilai kebersamaan.",
      ayat: "Galatia 3:28; 1 Korintus 12:12-27",
      dimensiP5: "Berkebinekaan Global; Gotong Royong",
      asesmen: "Proyek kolaboratif, tes sumatif akhir tahun",
      sumber: "Alkitab, Buku Siswa PAK-BP Kelas VII Bab 14",
      jp: 6
    },

    // ==================== KELAS 8 — SEMESTER 1 (36 JP) ====================
    {
      id: "tp-8-1", grade: 8, semester: 1, order: 1, code: "8.1",
      bab: "Bab 1: Allah Berkarya Melalui IPTEK",
      elemenId: "el-1", subelemen: "Allah Pencipta",
      tp: "Peserta didik mampu memahami bahwa perkembangan ilmu pengetahuan dan teknologi (IPTEK) merupakan bagian dari mandat dan karya Allah bagi manusia.",
      lingkupMateri: "Sejarah IPTEK dalam perspektif Alkitab; hikmat Tuhan sebagai sumber pengetahuan.",
      indikator: "Menjelaskan hubungan iman dan IPTEK; memberikan contoh karya IPTEK yang memuliakan Allah.",
      ayat: "Kejadian 1:28; Amsal 1:7",
      dimensiP5: "Bernalar Kritis; Beriman & Bertakwa",
      asesmen: "Diskusi kasus, peta konsep, kuis",
      sumber: "Alkitab, Buku Siswa PAK-BP Kelas VIII Kemendikbudristek Bab 1",
      jp: 6
    },
    {
      id: "tp-8-2", grade: 8, semester: 1, order: 2, code: "8.2",
      bab: "Bab 2: Pemanfaatan IPTEK secara Bertanggung Jawab",
      elemenId: "el-1", subelemen: "Allah Pemelihara",
      tp: "Peserta didik mampu mengevaluasi dampak positif dan negatif teknologi serta menggunakannya secara etis dan bertanggung jawab.",
      lingkupMateri: "Etika digital Kristen; pemanfaatan media sosial untuk kebaikan.",
      indikator: "Menyusun pedoman etika bermedia sosial Kristen; mempresentasikan proyek digital positif.",
      ayat: "Kejadian 6:14-22; 1 Korintus 10:23",
      dimensiP5: "Kreatif; Bernalar Kritis",
      asesmen: "Produk digital/poster etika, unjuk kerja",
      sumber: "Alkitab, Buku Siswa PAK-BP Kelas VIII Bab 2",
      jp: 4
    },
    {
      id: "tp-8-3", grade: 8, semester: 1, order: 3, code: "8.3",
      bab: "Bab 3: Hidup Beriman dan Berpengharapan",
      elemenId: "el-2", subelemen: "Nilai-nilai Kristiani",
      tp: "Peserta didik mampu menjelaskan makna hidup beriman dan berpengharapan di tengah berbagai tantangan dan ketidakpastian remaja.",
      lingkupMateri: "Pengertian iman dan pengharapan Kristiani; tokoh-tokoh iman dalam Alkitab.",
      indikator: "Menganalisis kisah tokoh iman (Ibrani 11); menuliskan doa dan harapan pribadi.",
      ayat: "Ibrani 11:1; Roma 15:13",
      dimensiP5: "Beriman & Bertakwa; Mandiri",
      asesmen: "Refleksi tertulis, tes uraian singkat",
      sumber: "Alkitab, Buku Siswa PAK-BP Kelas VIII Bab 3",
      jp: 6
    },
    {
      id: "tp-8-4", grade: 8, semester: 1, order: 4, code: "8.4",
      bab: "Bab 4: Bertumbuh Menuju Kedewasaan Iman",
      elemenId: "el-2", subelemen: "Hakikat Manusia",
      tp: "Peserta didik mampu memahami ciri-ciri pertumbuhan fisik, emosional, sosial, dan spiritual menuju kedewasaan iman remaja.",
      lingkupMateri: "Pertumbuhan holistik remaja; teladan Yesus masa muda.",
      indikator: "Menilai kekuatan dan area bertumbuh diri; membuat rencana pengembangan karakter.",
      ayat: "1 Timotius 4:12; Lukas 2:52",
      dimensiP5: "Mandiri; Beriman & Bertakwa",
      asesmen: "Asesmen diri, portofolio rencana bertumbuh",
      sumber: "Alkitab, Buku Siswa PAK-BP Kelas VIII Bab 4",
      jp: 6
    },
    {
      id: "tp-8-5", grade: 8, semester: 1, order: 5, code: "8.5",
      bab: "Bab 5: Meneladani Yesus yang Rendah Hati",
      elemenId: "el-1", subelemen: "Allah Penyelamat",
      tp: "Peserta didik mampu meneladani sikap kerendahan hati, kasih, dan pengorbanan Yesus Kristus dalam pergaulan di sekolah dan rumah.",
      lingkupMateri: "Teladan Yesus membasuh kaki murid; kerendahan hati melawan sikap egois.",
      indikator: "Menjelaskan makna pelayanan Yesus; mempraktikkan tindakan rendah hati dan melapor.",
      ayat: "Filipi 2:5-11; Yohanes 13:1-17",
      dimensiP5: "Gotong Royong; Beriman & Bertakwa",
      asesmen: "Observasi praktik, jurnal aksi kasih, kuis",
      sumber: "Alkitab, Buku Siswa PAK-BP Kelas VIII Bab 5",
      jp: 6
    },
    {
      id: "tp-8-6", grade: 8, semester: 1, order: 6, code: "8.6",
      bab: "Bab 6: Hikmat Roh Kudus dalam Pilihan Hidup",
      elemenId: "el-1", subelemen: "Allah Pembaru",
      tp: "Peserta didik mampu mengandalkan hikmat dan pimpinan Roh Kudus untuk menguasai diri serta membuat keputusan moral yang benar.",
      lingkupMateri: "Konflik batin remaja; membedakan keinginan daging dan buah Roh.",
      indikator: "Menganalisis dilema moral remaja berdasarkan Firman; menyusun langkah pengambilan keputusan.",
      ayat: "Galatia 5:16-25; Yakobus 1:5",
      dimensiP5: "Bernalar Kritis; Mandiri",
      asesmen: "Studi kasus kelompok, refleksi tertulis",
      sumber: "Alkitab, Buku Siswa PAK-BP Kelas VIII Bab 6",
      jp: 4
    },
    {
      id: "tp-8-7", grade: 8, semester: 1, order: 7, code: "8.7",
      bab: "Bab 7: Jujur, Adil, dan Setia",
      elemenId: "el-2", subelemen: "Nilai-nilai Kristiani",
      tp: "Peserta didik mampu menerapkan nilai kejujuran, keadilan, dan kesetiaan dalam keluarga, sekolah, dan masyarakat.",
      lingkupMateri: "Integritas Kristen; keadilan sosial dan anti-kecurangan akademik.",
      indikator: "Mengidentifikasi praktik ketidakjujuran sekitar; membuat pakta integritas pelajar.",
      ayat: "Amsal 10:9; Mikha 6:8",
      dimensiP5: "Mandiri; Beriman & Bertakwa",
      asesmen: "Pakta integritas, tes sumatif akhir semester 1",
      sumber: "Alkitab, Buku Siswa PAK-BP Kelas VIII Bab 7",
      jp: 4
    },

    // ==================== KELAS 8 — SEMESTER 2 (36 JP) ====================
    {
      id: "tp-8-8", grade: 8, semester: 2, order: 8, code: "8.8",
      bab: "Bab 8: Gereja dan Keluarga yang Membangun",
      elemenId: "el-3", subelemen: "Tugas Panggilan Gereja",
      tp: "Peserta didik mampu memahami peran strategis keluarga Kristen dan gereja dalam membina iman, karakter, dan pelayanan remaja.",
      lingkupMateri: "Sinergi keluarga dan gereja; tugas bersekutu, bersaksi, dan melayani.",
      indikator: "Memetakan peran anggota keluarga dan gereja; menyusun ide kegiatan remaja gereja.",
      ayat: "Ulangan 6:4-9; Efesus 4:11-16",
      dimensiP5: "Gotong Royong; Beriman & Bertakwa",
      asesmen: "Wawancara sederhana orang tua/pendeta, presentasi",
      sumber: "Alkitab, Buku Siswa PAK-BP Kelas VIII Bab 8",
      jp: 6
    },
    {
      id: "tp-8-9", grade: 8, semester: 2, order: 9, code: "8.9",
      bab: "Bab 9: Iman di Tengah Pergumulan Hidup",
      elemenId: "el-2", subelemen: "Nilai-nilai Kristiani",
      tp: "Peserta didik mampu menyikapi penderitaan, kegagalan, dan pergumulan hidup dengan iman serta menjadi penghibur bagi sesama.",
      lingkupMateri: "Perspektif Kristen tentang penderitaan; penghiburan Allah yang menguatkan.",
      indikator: "Menceritakan cara sehat menghadapi stres/kegagalan; menulis pesan penguatan untuk teman.",
      ayat: "2 Korintus 1:3-4; Roma 8:28",
      dimensiP5: "Mandiri; Gotong Royong",
      asesmen: "Surat penguatan, diskusi empati, kuis",
      sumber: "Alkitab, Buku Siswa PAK-BP Kelas VIII Bab 9",
      jp: 4
    },
    {
      id: "tp-8-10", grade: 8, semester: 2, order: 10, code: "8.10",
      bab: "Bab 10: Remaja Kristen dan Gaya Hidup Digital",
      elemenId: "el-2", subelemen: "Hakikat Manusia",
      tp: "Peserta didik mampu bersikap kritis dan bijak menghadapi arus gaya hidup modern, konsumerisme, dan pengaruh media sosial.",
      lingkupMateri: "Identitas diri vs tren media sosial; literasi digital dan kendali diri.",
      indikator: "Mengevaluasi pengaruh tren digital; merancang kampanye bijak bermedia sosial.",
      ayat: "Roma 12:2; 1 Korintus 6:12",
      dimensiP5: "Bernalar Kritis; Kreatif",
      asesmen: "Poster/video pendek kampanye, rubrik proyek",
      sumber: "Alkitab, Buku Siswa PAK-BP Kelas VIII Bab 10",
      jp: 6
    },
    {
      id: "tp-8-11", grade: 8, semester: 2, order: 11, code: "8.11",
      bab: "Bab 11: Menghargai Keberagaman dan Kesetaraan",
      elemenId: "el-3", subelemen: "Masyarakat Majemuk",
      tp: "Peserta didik mampu memahami kesetaraan martabat manusia sebagai gambar Allah serta menolak diskriminasi suku, budaya, ras, dan gender.",
      lingkupMateri: "Imago Dei; keadilan gender, anti-perundungan (bullying) dan diskriminasi.",
      indikator: "Mengidentifikasi kasus diskriminasi/bullying; merumuskan aksi menciptakan kelas ramah.",
      ayat: "Kejadian 1:27; Yakobus 2:1-9",
      dimensiP5: "Berkebinekaan Global; Bernalar Kritis",
      asesmen: "Analisis artikel berita, deklarasi kelas inklusif",
      sumber: "Alkitab, Buku Siswa PAK-BP Kelas VIII Bab 11",
      jp: 6
    },
    {
      id: "tp-8-12", grade: 8, semester: 2, order: 12, code: "8.12",
      bab: "Bab 12: Membangun Dialog dan Kerukunan",
      elemenId: "el-3", subelemen: "Masyarakat Majemuk",
      tp: "Peserta didik mampu merumuskan model dialog dan kerja sama antarumat beragama guna memperkuat moderasi beragama di masyarakat.",
      lingkupMateri: "Dialog kehidupan dan dialog sosial; menjadi pembawa damai.",
      indikator: "Menjelaskan prinsip moderasi beragama; mensimulasikan dialog penuh respek.",
      ayat: "Matius 5:9; Roma 12:9-21",
      dimensiP5: "Berkebinekaan Global; Gotong Royong",
      asesmen: "Simulasi dialog, observasi sikap, tes tulis",
      sumber: "Alkitab, Buku Siswa PAK-BP Kelas VIII Bab 12",
      jp: 4
    },
    {
      id: "tp-8-13", grade: 8, semester: 2, order: 13, code: "8.13",
      bab: "Bab 13: Dampak Kerusakan Alam bagi Kehidupan",
      elemenId: "el-4", subelemen: "Alam Ciptaan Allah",
      tp: "Peserta didik mampu mengkritisi berbagai tindakan manusia yang merusak alam serta memahami dampaknya bagi generasi mendatang.",
      lingkupMateri: "Krisis iklim dan pencemaran; keserakahan manusia versus pemeliharaan Allah.",
      indikator: "Menganalisis penyebab bencana ekologis lokal; menyajikan laporan singkat observasi.",
      ayat: "Yesaya 24:4-6; Kejadian 3:17-19",
      dimensiP5: "Bernalar Kritis; Berkebinekaan Global",
      asesmen: "Laporan observasi lingkungan, presentasi",
      sumber: "Alkitab, Buku Siswa PAK-BP Kelas VIII Bab 13, berita lokal",
      jp: 4
    },
    {
      id: "tp-8-14", grade: 8, semester: 2, order: 14, code: "8.14",
      bab: "Bab 14: Gaya Hidup Ugahari dan Peduli Lingkungan",
      elemenId: "el-4", subelemen: "Tanggung Jawab Manusia Terhadap Alam",
      tp: "Peserta didik mampu menerapkan gaya hidup ugahari (sederhana, cukup, tidak serakah) dan ramah lingkungan dalam keseharian.",
      lingkupMateri: "Makna hidup ugahari; kebiasaan 3R (Reduce, Reuse, Recycle) di rumah dan sekolah.",
      indikator: "Mempraktikkan aksi gaya hidup ugahari selama dua minggu; mempresentasikan hasil.",
      ayat: "Amsal 30:8-9; Lukas 12:15",
      dimensiP5: "Kreatif; Gotong Royong",
      asesmen: "Proyek 3R/ugahari, tes sumatif akhir tahun",
      sumber: "Alkitab, Buku Siswa PAK-BP Kelas VIII Bab 14",
      jp: 6
    },

    // ==================== KELAS 9 — SEMESTER 1 (36 JP) ====================
    {
      id: "tp-9-1", grade: 9, semester: 1, order: 1, code: "9.1",
      bab: "Bab 1: Gereja sebagai Mandataris Tuhan",
      elemenId: "el-3", subelemen: "Tugas Panggilan Gereja",
      tp: "Peserta didik mampu memahami gereja sebagai mandataris Allah yang dipanggil menjadi garam dan terang dunia.",
      lingkupMateri: "Hakikat gereja dalam dunia; peran gereja menghadirkan kasih dan kebenaran.",
      indikator: "Menjelaskan makna garam dan terang dunia; menganalisis tantangan panggilan gereja masa kini.",
      ayat: "Matius 5:13-16; Kisah Para Rasul 1:8",
      dimensiP5: "Beriman & Bertakwa; Bernalar Kritis",
      asesmen: "Diskusi kelompok, esai pendek, kuis",
      sumber: "Alkitab, Buku Siswa PAK-BP Kelas IX Kemendikbudristek Bab 1",
      jp: 6
    },
    {
      id: "tp-9-2", grade: 9, semester: 1, order: 2, code: "9.2",
      bab: "Bab 2: Gereja sebagai Agen Perubahan",
      elemenId: "el-3", subelemen: "Tugas Panggilan Gereja",
      tp: "Peserta didik mampu menganalisis tugas panggilan gereja (koinonia, marturia, diakonia) sebagai agen pembaruan sosial.",
      lingkupMateri: "Tri-tugas gereja; iman yang bekerja melalui perbuatan nyata.",
      indikator: "Mengklasifikasi contoh pelayanan gereja dalam tri-tugas; merancang aksi diakonia kecil.",
      ayat: "Lukas 4:18-19; Yakobus 2:14-17",
      dimensiP5: "Gotong Royong; Kreatif",
      asesmen: "Matriks tri-tugas gereja, proposal aksi sosial",
      sumber: "Alkitab, Buku Siswa PAK-BP Kelas IX Bab 2",
      jp: 4
    },
    {
      id: "tp-9-3", grade: 9, semester: 1, order: 3, code: "9.3",
      bab: "Bab 3: Pemeliharaan Tuhan Sepanjang Masa",
      elemenId: "el-1", subelemen: "Allah Pemelihara",
      tp: "Peserta didik mampu mensyukuri pemeliharaan Allah yang tidak pernah berubah sepanjang sejarah gereja maupun kehidupan pribadinya.",
      lingkupMateri: "Kesetiaan Allah lintas generasi; merefleksikan perjalanan iman di jenjang SMP.",
      indikator: "Menyusun linimasa (timeline) karya pemeliharaan Allah dalam hidup; presentasi syukur.",
      ayat: "Ibrani 13:8; Mazmur 121:1-8",
      dimensiP5: "Beriman & Bertakwa; Mandiri",
      asesmen: "Karya timeline iman, refleksi tertulis",
      sumber: "Alkitab, Buku Siswa PAK-BP Kelas IX Bab 3",
      jp: 6
    },
    {
      id: "tp-9-4", grade: 9, semester: 1, order: 4, code: "9.4",
      bab: "Bab 4: Meneladani Kepemimpinan Yesus",
      elemenId: "el-1", subelemen: "Allah Penyelamat",
      tp: "Peserta didik mampu memahami dan mempraktikkan prinsip kepemimpinan yang melayani (servant leadership) menurut teladan Yesus Kristus.",
      lingkupMateri: "Ciri pemimpin yang melayani; kasih dan pengorbanan dalam kepemimpinan remaja.",
      indikator: "Membandingkan gaya pemimpin duniawi dan pemimpin pelayan; simulasi kepemimpinan kelas.",
      ayat: "Markus 10:42-45; Yohanes 15:12-17",
      dimensiP5: "Gotong Royong; Bernalar Kritis",
      asesmen: "Presentasi studi tokoh, observasi kerja kelompok",
      sumber: "Alkitab, Buku Siswa PAK-BP Kelas IX Bab 4",
      jp: 6
    },
    {
      id: "tp-9-5", grade: 9, semester: 1, order: 5, code: "9.5",
      bab: "Bab 5: Roh Kudus Penolong dalam Kesesakan",
      elemenId: "el-1", subelemen: "Allah Pembaru",
      tp: "Peserta didik mampu menghayati peran Roh Kudus sebagai Penolong (Parakletos) yang memberi keteguhan dan pembaruan di tengah kesesakan.",
      lingkupMateri: "Karya Roh Kudus dalam kelemahan manusia; ketangguhan iman remaja menghadapi tekanan.",
      indikator: "Menjelaskan arti Parakletos; merumuskan strategi menghadapi tekanan secara beriman.",
      ayat: "Yohanes 14:16; Roma 8:26-28",
      dimensiP5: "Beriman & Bertakwa; Mandiri",
      asesmen: "Jurnal refleksi, kuis pemahaman konsep",
      sumber: "Alkitab, Buku Siswa PAK-BP Kelas IX Bab 5",
      jp: 4
    },
    {
      id: "tp-9-6", grade: 9, semester: 1, order: 6, code: "9.6",
      bab: "Bab 6: Tuhan Sumber Kekuatan dan Keberanian",
      elemenId: "el-1", subelemen: "Allah Pencipta",
      tp: "Peserta didik mampu meyakini Allah sebagai pencipta masa depan yang memberikan kekuatan dan keberanian dalam menghadapi ujian hidup.",
      lingkupMateri: "Keberanian berbuat benar; persiapan mental dan spiritual menuju jenjang berikutnya.",
      indikator: "Mengaitkan kisah Yosua dengan tantangan masa depan; menulis surat harapan masa depan.",
      ayat: "Yosua 1:9; Yesaya 41:10",
      dimensiP5: "Mandiri; Beriman & Bertakwa",
      asesmen: "Surat harapan diri, diskusi kelas",
      sumber: "Alkitab, Buku Siswa PAK-BP Kelas IX Bab 6",
      jp: 4
    },
    {
      id: "tp-9-7", grade: 9, semester: 1, order: 7, code: "9.7",
      bab: "Bab 7: Pergaulan Remaja Kristen yang Sehat",
      elemenId: "el-2", subelemen: "Hakikat Manusia",
      tp: "Peserta didik mampu menilai tantangan pergaulan remaja masa kini serta membangun pertemanan yang sehat, kudus, dan saling menghormati.",
      lingkupMateri: "Batasan sehat dalam pergaulan; menjaga kekudusan tubuh dan martabat diri.",
      indikator: "Menganalisis risiko pergaulan bebas; merancang prinsip pergaulan sehat remaja Kristen.",
      ayat: "1 Korintus 15:33; 1 Tesalonika 4:3-5",
      dimensiP5: "Bernalar Kritis; Mandiri",
      asesmen: "Poster panduan pergaulan, sumatif akhir semester 1",
      sumber: "Alkitab, Buku Siswa PAK-BP Kelas IX Bab 7",
      jp: 6
    },

    // ==================== KELAS 9 — SEMESTER 2 (28 JP — 14 minggu efektif) ====================
    {
      id: "tp-9-8", grade: 9, semester: 2, order: 8, code: "9.8",
      bab: "Bab 8: Remaja Kristen yang Berkualitas",
      elemenId: "el-2", subelemen: "Nilai-nilai Kristiani",
      tp: "Peserta didik mampu meneladani karakter unggul Daniel dalam berintegritas, berprestasi, dan tidak kompromi terhadap hal yang salah.",
      lingkupMateri: "Kualitas intelektual, emosional, dan spiritual remaja Kristen.",
      indikator: "Menjelaskan teladan integritas Daniel; merumuskan target karakter menjelang kelulusan.",
      ayat: "Daniel 1:8-20; Kolose 3:12-17",
      dimensiP5: "Mandiri; Bernalar Kritis",
      asesmen: "Peta target diri, tes uraian",
      sumber: "Alkitab, Buku Siswa PAK-BP Kelas IX Bab 8",
      jp: 4
    },
    {
      id: "tp-9-9", grade: 9, semester: 2, order: 9, code: "9.9",
      bab: "Bab 9: Remaja, Gereja, dan Masalah Sosial",
      elemenId: "el-3", subelemen: "Tugas Panggilan Gereja",
      tp: "Peserta didik mampu mengidentifikasi masalah sosial di sekitar serta berperan aktif bersama gereja dalam menghadirkan kepedulian nyata.",
      lingkupMateri: "Kemiskinan, kesenjangan, kesehatan mental remaja, dan peran pelayanan diakonia.",
      indikator: "Menganalisis satu masalah sosial lokal; menyusun rancangan solusi/aksi solidaritas.",
      ayat: "Matius 25:34-40; Amsal 3:27",
      dimensiP5: "Gotong Royong; Bernalar Kritis",
      asesmen: "Proposal aksi sosial kelompok, presentasi",
      sumber: "Alkitab, Buku Siswa PAK-BP Kelas IX Bab 9",
      jp: 4
    },
    {
      id: "tp-9-10", grade: 9, semester: 2, order: 10, code: "9.10",
      bab: "Bab 10: Remaja Kristen dan Toleransi",
      elemenId: "el-3", subelemen: "Masyarakat Majemuk",
      tp: "Peserta didik mampu mempraktikkan sikap toleransi aktif dan menjadi teladan moderasi beragama di sekolah maupun masyarakat.",
      lingkupMateri: "Bhinneka Tunggal Ika dalam terang iman Kristen; merawat perdamaian sosial.",
      indikator: "Mengevaluasi sikap toleran vs intoleran; menyusun narasi kampanye damai di sekolah.",
      ayat: "Roma 14:19; Efesus 4:2-3",
      dimensiP5: "Berkebinekaan Global; Gotong Royong",
      asesmen: "Karya kampanye moderasi, observasi sikap",
      sumber: "Alkitab, Buku Siswa PAK-BP Kelas IX Bab 10",
      jp: 4
    },
    {
      id: "tp-9-11", grade: 9, semester: 2, order: 11, code: "9.11",
      bab: "Bab 11: Solidaritas Kristiani Tanpa Batas",
      elemenId: "el-3", subelemen: "Masyarakat Majemuk",
      tp: "Peserta didik mampu mewujudkan solidaritas Kristiani tanpa memandang perbedaan agama, suku, dan status sosial ekonomi.",
      lingkupMateri: "Solidaritas sejati; tanggung jawab saling menanggung beban sesama.",
      indikator: "Menjelaskan makna solidaritas tanpa batas; melakukan aksi berbagi/bakti sosial sederhana.",
      ayat: "Lukas 10:25-37; Galatia 6:2",
      dimensiP5: "Gotong Royong; Berkebinekaan Global",
      asesmen: "Dokumentasi aksi berbagi, refleksi kelompok",
      sumber: "Alkitab, Buku Siswa PAK-BP Kelas IX Bab 11",
      jp: 4
    },
    {
      id: "tp-9-12", grade: 9, semester: 2, order: 12, code: "9.12",
      bab: "Bab 12: Alam Semesta sebagai Sesama Ciptaan",
      elemenId: "el-4", subelemen: "Alam Ciptaan Allah",
      tp: "Peserta didik mampu menghayati relasi ekologis bahwa alam semesta adalah sesama ciptaan Allah yang turut merindukan pemulihan.",
      lingkupMateri: "Teologi ekologi; keseimbangan dan saling ketergantungan seluruh ciptaan.",
      indikator: "Menjelaskan konsep alam sebagai sesama ciptaan; membuat refleksi puitis/visual ekologis.",
      ayat: "Mazmur 104:10-24; Roma 8:19-22",
      dimensiP5: "Beriman & Bertakwa; Kreatif",
      asesmen: "Karya refleksi ekologis, diskusi kritis",
      sumber: "Alkitab, Buku Siswa PAK-BP Kelas IX Bab 12",
      jp: 4
    },
    {
      id: "tp-9-13", grade: 9, semester: 2, order: 13, code: "9.13",
      bab: "Bab 13: Aksi Nyata Pelestarian Lingkungan",
      elemenId: "el-4", subelemen: "Tanggung Jawab Manusia Terhadap Alam",
      tp: "Peserta didik mampu merancang dan melaksanakan proyek nyata pelestarian lingkungan hidup sebagai warisan kebaikan di sekolah.",
      lingkupMateri: "Proyek ekologi remaja: penanaman pohon, biopori, pengurangan plastik sekali pakai.",
      indikator: "Melaksanakan proyek hijau kelompok; mempresentasikan hasil dan dampak proyek.",
      ayat: "Kejadian 2:15; Nehemia 2:17-18",
      dimensiP5: "Gotong Royong; Kreatif",
      asesmen: "Penilaian proyek akhir & laporan kegiatan",
      sumber: "Alkitab, Buku Siswa PAK-BP Kelas IX Bab 13",
      jp: 4
    },
    {
      id: "tp-9-14", grade: 9, semester: 2, order: 14, code: "9.14",
      bab: "Bab 14: Peran Remaja Kristen bagi Dunia",
      elemenId: "el-2", subelemen: "Nilai-nilai Kristiani",
      tp: "Peserta didik mampu merumuskan visi panggilan hidup dan peran nyatanya sebagai remaja Kristen yang berdampak bagi bangsa dan dunia.",
      lingkupMateri: "Panggilan hidup (vokasi); menjadi agen kebaikan di era global.",
      indikator: "Menulis deklarasi panggilan hidup pribadi; memaparkan rencana kontribusi positif.",
      ayat: "Matius 5:13-16; Yeremia 1:4-10",
      dimensiP5: "Mandiri; Beriman & Bertakwa",
      asesmen: "Portofolio visi hidup, sumatif akhir jenjang",
      sumber: "Alkitab, Buku Siswa PAK-BP Kelas IX Bab 14",
      jp: 4
    }
  ];

  // Kalender Bulan & Pekan untuk Prosem
  // 5 kolom minggu per bulan (minggu ke-5 opsional/tidak aktif sesuai kalender efektif)
  const PROSEM_MONTHS = {
    1: [
      { key: "jul", nama: "Juli", weeks: 4 },
      { key: "agu", nama: "Agustus", weeks: 4 },
      { key: "sep", nama: "September", weeks: 4 },
      { key: "okt", nama: "Oktober", weeks: 4 },
      { key: "nov", nama: "November", weeks: 4 },
      { key: "des", nama: "Desember", weeks: 4 }
    ],
    2: [
      { key: "jan", nama: "Januari", weeks: 4 },
      { key: "feb", nama: "Februari", weeks: 4 },
      { key: "mar", nama: "Maret", weeks: 4 },
      { key: "apr", nama: "April", weeks: 4 },
      { key: "mei", nama: "Mei", weeks: 4 },
      { key: "jun", nama: "Juni", weeks: 4 }
    ]
  };

  // Status minggu: 'efektif' | 'sts' | 'sas' | 'libur' | 'us'
  // Semester 1: 18 minggu efektif x 2 JP = 36 JP (semua kelas)
  // Semester 2 Kls 7 & 8: 18 minggu efektif x 2 JP = 36 JP
  // Semester 2 Kls 9: 14 minggu efektif x 2 JP = 28 JP
  function createDefaultWeekStatus(grade, semester) {
    const status = {};
    const months = PROSEM_MONTHS[semester];
    months.forEach(m => {
      for (let w = 1; w <= m.weeks; w++) {
        status[`${m.key}-${w}`] = "efektif";
      }
    });

    if (semester === 1) {
      // Semester 1: 24 - 6 = 18 minggu efektif (36 JP)
      status["jul-1"] = "libur"; // Libur kenaikan kelas / awal tahun
      status["sep-4"] = "sts";   // Sumatif Tengah Semester
      status["des-1"] = "sas";   // Sumatif Akhir Semester
      status["des-2"] = "libur"; // Remidial / Pengolahan nilai
      status["des-3"] = "libur"; // Pembagian rapor / Libur
      status["des-4"] = "libur"; // Libur Semester 1
    } else if (grade === 9) {
      // Kelas 9 Smt 2: 24 - 10 = 14 minggu efektif (28 JP)
      status["mar-3"] = "sts";   // STS / Try Out
      status["apr-3"] = "libur"; // Libur hari raya
      status["apr-4"] = "us";    // Ujian Sekolah
      status["mei-1"] = "us";    // Ujian Sekolah / Praktik
      status["mei-3"] = "libur"; // Pengolahan nilai kelulusan
      status["mei-4"] = "libur"; // Pengumuman kelulusan
      status["jun-1"] = "libur";
      status["jun-2"] = "libur";
      status["jun-3"] = "libur";
      status["jun-4"] = "libur";
    } else {
      // Kelas 7 & 8 Smt 2: 24 - 6 = 18 minggu efektif (36 JP)
      status["mar-4"] = "sts";   // Sumatif Tengah Semester
      status["apr-3"] = "libur"; // Libur hari raya
      status["jun-1"] = "sas";   // Sumatif Akhir Tahun
      status["jun-2"] = "libur"; // Pengolahan nilai / Class Meeting
      status["jun-3"] = "libur"; // Rapor & Libur
      status["jun-4"] = "libur"; // Libur Kenaikan Kelas
    }
    return status;
  }

  function autoDistributeProsem(tpList, grade, semester, weekStatus, jpPerWeek = 2) {
    const months = PROSEM_MONTHS[semester];
    const effectiveWeeks = [];
    months.forEach(m => {
      for (let w = 1; w <= m.weeks; w++) {
        const key = `${m.key}-${w}`;
        if ((weekStatus[key] || "efektif") === "efektif") {
          effectiveWeeks.push(key);
        }
      }
    });

    const tps = tpList
      .filter(t => t.grade === grade && t.semester === semester)
      .sort((a, b) => a.order - b.order);

    const schedule = {};
    let weekIdx = 0;
    let remainingInWeek = jpPerWeek;

    tps.forEach(tp => {
      schedule[tp.id] = {};
      let remainingTp = Number(tp.jp) || 0;
      while (remainingTp > 0 && weekIdx < effectiveWeeks.length) {
        const wk = effectiveWeeks[weekIdx];
        const put = Math.min(remainingTp, remainingInWeek);
        schedule[tp.id][wk] = (schedule[tp.id][wk] || 0) + put;
        remainingTp -= put;
        remainingInWeek -= put;
        if (remainingInWeek <= 0) {
          weekIdx++;
          remainingInWeek = jpPerWeek;
        }
      }
    });
    return schedule;
  }

  function buildDefaultKktpForTp(tp) {
    const shortTopic = tp.bab.replace(/^Bab\s+\d+:\s*/i, "");
    return {
      rubrik: {
        baru: `Belum mampu mengidentifikasi konsep dasar ${shortTopic.toLowerCase()} dan memerlukan bimbingan penuh untuk memahami ayat rujukan (${tp.ayat}).`,
        layak: `Mampu menjelaskan sebagian konsep ${shortTopic.toLowerCase()} secara sederhana namun belum mengaitkannya secara utuh dengan pengalaman hidup.`,
        cakap: `Mampu menjelaskan dan menganalisis ${shortTopic.toLowerCase()} secara tepat berdasarkan ${tp.ayat} serta memberikan contoh penerapan sehari-hari.`,
        mahir: `Mampu mengevaluasi ${shortTopic.toLowerCase()} secara mendalam, mengaitkannya dengan ${tp.ayat}, dan menjadi teladan aksi nyata di lingkungan sekitar.`
      },
      deskripsi: [
        { teks: `Memahami konsep utama mengenai ${shortTopic} sesuai teks Alkitab (${tp.ayat}).`, memadai: true },
        { teks: `Mampu mengaitkan nilai-nilai iman pada ${tp.subelemen} dengan pengalaman remaja.`, memadai: true },
        { teks: `Menunjukkan sikap/tindakan nyata sesuai indikator: ${tp.indikator}`, memadai: true }
      ],
      interval: {
        kkm: 75,
        b1: "Perlu bimbingan intensif, pendampingan belajar, dan remedial seluruh bagian materi.",
        b2: "Belum mencapai ketuntasan; remedial pada indikator yang belum dikuasai.",
        b3: "Sudah mencapai ketuntasan; tidak perlu remedial dan dapat melanjutkan ke TP berikutnya.",
        b4: "Sudah mencapai ketuntasan sangat baik; diberi pengayaan atau peran mentor sebaya."
      }
    };
  }

  const DEFAULT_LAYOUT = {
    paperSize: "A4",
    orientation: "landscape",
    marginMm: 12,
    fontFamily: "Calibri",
    fontSizePt: 9.5,
    kopLogoMode: "dinas-sekolah"
  };

  function buildDefaultState() {
    const kktpMap = {};
    DEFAULT_TP_LIST.forEach(tp => {
      kktpMap[tp.id] = buildDefaultKktpForTp(tp);
    });

    const prosemWeeks = {};
    const prosemSchedule = {};
    [7, 8, 9].forEach(grade => {
      [1, 2].forEach(sem => {
        const key = `${grade}-${sem}`;
        const wk = createDefaultWeekStatus(grade, sem);
        prosemWeeks[key] = wk;
        prosemSchedule[key] = autoDistributeProsem(DEFAULT_TP_LIST, grade, sem, wk, 2);
      });
    });

    return {
      version: 2,
      meta: { source: "master", clonedAt: null, updatedAt: new Date().toISOString().slice(0, 10) },
      layout: { ...DEFAULT_LAYOUT },
      identity: { ...DEFAULT_IDENTITY },
      cpUmum: { ...CP_UMUM_FASE_D },
      elemen: JSON.parse(JSON.stringify(ELEMEN)),
      tpList: JSON.parse(JSON.stringify(DEFAULT_TP_LIST)),
      kktp: kktpMap,
      prosemWeeks,
      prosemSchedule
    };
  }

  window.SIPAK_DATA = {
    PROSEM_MONTHS,
    DEFAULT_IDENTITY,
    DEFAULT_LAYOUT,
    buildDefaultState,
    buildDefaultKktpForTp,
    createDefaultWeekStatus,
    autoDistributeProsem
  };
})();
