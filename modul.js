/* ============================================================
   SIAP-PAK-SMP — Modul Ajar Pembelajaran Mendalam (Deep Learning)
   Format Terbaru Kemendikdasmen 2025/2026:
   - Identifikasi (Murid, Materi, 8 Dimensi Profil Lulusan)
   - Desain Pembelajaran (CP, Lintas Disiplin, TP, Kerangka 4 Pilar)
   - Pengalaman Belajar (Prinsip: Berkesadaran, Bermakna, Menggembirakan;
     Tahapan: Memahami, Mengaplikasi, Merefleksi)
   - Asesmen (Awal/Diagnostik, Proses/Formatif, Akhir/Sumatif)
   - Lampiran (LKPD, Bahan Bacaan, Rubrik KKTP, Refleksi)
   ============================================================ */

(function () {
  const DPL_LIST = [
    { id: "dpl1", kode: "DPL 1", nama: "Keimanan & Ketakwaan", full: "Keimanan dan Ketakwaan kepada Tuhan Yang Maha Esa" },
    { id: "dpl2", kode: "DPL 2", nama: "Kewargaan", full: "Kewargaan (Citizenship & Toleransi)" },
    { id: "dpl3", kode: "DPL 3", nama: "Penalaran Kritis", full: "Penalaran Kritis" },
    { id: "dpl4", kode: "DPL 4", nama: "Kreativitas", full: "Kreativitas" },
    { id: "dpl5", kode: "DPL 5", nama: "Kolaborasi", full: "Kolaborasi" },
    { id: "dpl6", kode: "DPL 6", nama: "Kemandirian", full: "Kemandirian" },
    { id: "dpl7", kode: "DPL 7", nama: "Kesehatan", full: "Kesehatan (Fisik, Mental & Spiritual)" },
    { id: "dpl8", kode: "DPL 8", nama: "Komunikasi", full: "Komunikasi" }
  ];

  const PRINSIP_LIST = [
    { id: "berkesadaran", nama: "Berkesadaran (Mindful)" },
    { id: "bermakna", nama: "Bermakna (Meaningful)" },
    { id: "menggembirakan", nama: "Menggembirakan (Joyful)" }
  ];

  function mapDplFromTp(tp) {
    const text = `${tp.dimensiP5 || ""} ${tp.elemenId || ""} ${tp.bab || ""} ${tp.tp || ""}`.toLowerCase();
    const chosen = new Set(["dpl1"]); // PAK-BP selalu terkait Keimanan & Ketakwaan
    if (/kritis|evaluasi|analisis|iptek|dilema|bijak|mengkritisi/.test(text)) chosen.add("dpl3");
    if (/kreatif|poster|proyek|karya|merancang|video|infografis|timeline/.test(text)) chosen.add("dpl4");
    if (/gotong royong|kelompok|kolaborasi|kerukunan|pelayanan|bakti|gereja|keluarga/.test(text)) chosen.add("dpl5");
    if (/mandiri|disiplin|saat teduh|refleksi|target|pribadi|keputusan/.test(text)) chosen.add("dpl6");
    if (/kebinekaan|toleransi|majemuk|agama|keberagaman|solidaritas|kesetaraan|alam|lingkungan|ugahari/.test(text)) chosen.add("dpl2");
    if (/sehat|pergaulan|mental|stres|penderitaan|penguasaan diri/.test(text)) chosen.add("dpl7");
    if (/dialog|presentasi|komunikasi|berbagi|kesaksian|mewartakan/.test(text)) chosen.add("dpl8");

    // Batasi 3–4 DPL paling relevan sesuai panduan Pembelajaran Mendalam
    const arr = Array.from(chosen);
    if (arr.length < 3) {
      if (!chosen.has("dpl3")) arr.push("dpl3");
      if (arr.length < 3 && !chosen.has("dpl5")) arr.push("dpl5");
    }
    return arr.slice(0, 4);
  }

  function pickPedagogy(tp) {
    const txt = `${tp.bab} ${tp.tp} ${tp.asesmen || ""}`.toLowerCase();
    if (/proyek|aksi|merancang|poster|video|kampanye|3r|hijau/.test(txt)) {
      return "Project-Based Learning (PjBL) & Refleksi Iman";
    }
    if (/studi kasus|dilema|masalah|mengkritisi|menganalisis|evaluasi/.test(txt)) {
      return "Problem-Based Learning (PBL) & Diskusi Kontekstual";
    }
    if (/dialog|simulasi|bermain peran|roleplay|panel/.test(txt)) {
      return "Cooperative Learning & Bermain Peran (Roleplay)";
    }
    return "Inquiry / Discovery Learning & Kontemplasi Alkitab";
  }

  function pickLintasDisiplin(tp) {
    switch (tp.elemenId) {
      case "el-1":
        return "Informatika (literasi digital bijak), IPA (hikmat penciptaan), dan Bahasa Indonesia (menulis refleksi).";
      case "el-2":
        return "PPKn (integritas & karakter), BK (pengembangan diri remaja), dan Bahasa Indonesia (komunikasi santun).";
      case "el-3":
        return "PPKn (Bhinneka Tunggal Ika & moderasi beragama), IPS (interaksi sosial & budaya), dan Seni Budaya.";
      case "el-4":
        return "IPA (ekosistem & perubahan iklim), IPS (dampak sosial lingkungan), dan Prakarya (aksi daur ulang/3R).";
      default:
        return "PPKn, Bahasa Indonesia, dan BK.";
    }
  }

  function pickKemitraan(tp) {
    if (tp.elemenId === "el-3") {
      return "Teman sebaya lintas kelas/agama, wali kelas, guru PPKn, pengurus OSIS, tokoh agama/pendeta lokal, dan orang tua.";
    }
    if (tp.elemenId === "el-4") {
      return "Orang tua di rumah, tim Adiwiyata/kebersihan sekolah, guru IPA, komunitas peduli lingkungan sekitar.";
    }
    return "Orang tua (pendampingan refleksi di rumah), guru BK/wali kelas, pembina rohani/gereja lokal, dan teman sebaya.";
  }

  function pickDigital(tp) {
    const txt = `${tp.bab} ${tp.asesmen || ""}`.toLowerCase();
    if (/iptek|digital|media sosial|video/.test(txt)) {
      return "Alkitab digital (YouVersion/Sabda), video studi kasus etika digital, Canva untuk poster kampanye, dan Padlet/Google Form untuk refleksi.";
    }
    return "Alkitab digital, slide/infografis interaktif, video pendek inspiratif kontekstual, kuis interaktif (Quizizz/Kahoot), dan lembar refleksi digital/Canva.";
  }

  function buildDefaultModulForTp(tp, state) {
    const id = state.identity || {};
    const jp = Number(tp.jp) || 4;
    const jpPerPertemuan = Number(id.alokasiMinggu) || 2;
    const pertemuan = Math.max(1, Math.ceil(jp / jpPerPertemuan));
    const totalMenit = jp * 40;
    const shortTopic = tp.bab.replace(/^Bab\s+\d+:\s*/i, "");
    const elObj = (state.elemen || []).find(e => e.id === tp.elemenId) || { nama: "Allah Berkarya", subelemen: [] };
    const subObj = (elObj.subelemen || []).find(s => s.nama === tp.subelemen);
    const cpText = subObj ? subObj.cp : ((state.cpUmum && state.cpUmum.teks) || "");
    const dpl = mapDplFromTp(tp);
    const model = pickPedagogy(tp);
    const ayat = tp.ayat || "Matius 22:37-39";
    const gradeRoman = tp.grade === 7 ? "VII" : tp.grade === 8 ? "VIII" : "IX";

    const menitAwal = Math.round(totalMenit * 0.12);
    const menitMemahami = Math.round(totalMenit * 0.28);
    const menitMengaplikasi = Math.round(totalMenit * 0.34);
    const menitMerefleksi = Math.round(totalMenit * 0.16);
    const menitPenutup = Math.max(10, totalMenit - (menitAwal + menitMemahami + menitMengaplikasi + menitMerefleksi));

    return {
      customized: false,
      updatedAt: new Date().toISOString().slice(0, 10),
      pertemuan,
      durasiMenit: totalMenit,
      topikKontekstual: shortTopic,
      lintasDisiplin: pickLintasDisiplin(tp),
      identifikasiMurid:
        `Peserta didik Kelas ${gradeRoman} berada pada masa remaja awal (usia 12–15 tahun) dengan latar belakang keluarga, gereja, dan tingkat literasi Alkitab yang beragam. Sebagian murid antusias melalui diskusi visual/karya kreatif, sementara sebagian lainnya memerlukan pertanyaan pemantik konkret dan pendampingan bertahap untuk mengaitkan iman dengan situasi nyata.`,
      analisisMateri:
        `Materi "${shortTopic}" mencakup pengetahuan faktual (teks Alkitab ${ayat}), konseptual (makna iman pada subelemen ${tp.subelemen}), dan prosedural/aksi nyata (${tp.indikator}). Tingkat kesulitan sedang–kontekstual, sangat relevan dengan dinamika pergaulan remaja masa kini serta menanamkan karakter Kristiani.`,
      dpl,
      cpTeks: cpText,
      praktikPedagogis: model,
      kemitraan: pickKemitraan(tp),
      lingkunganBelajar:
        `Ruang kelas inklusif, hangat, dan bebas perundungan yang ditata fleksibel (berkelompok 4–5 orang) agar setiap murid berani berbagi pengalaman dan refleksi iman. Pemanfaatan ruang luar/halaman sekolah atau pojok literasi Alkitab bila relevan.`,
      pemanfaatanDigital: pickDigital(tp),
      prinsipAktif: ["berkesadaran", "bermakna", "menggembirakan"],
      pertanyaanPemantik:
        `1. Pernahkah kamu mengalami situasi nyata yang berkaitan dengan "${shortTopic.toLowerCase()}"? Bagaimana perasaan dan responmu saat itu?\n2. Menurut pandangan iman Kristen (${ayat}), nilai apa yang paling penting kita terapkan menghadapi situasi tersebut?`,
      kegiatanAwal:
        `(${menitAwal} menit total) • Guru membuka pembelajaran dengan salam hangat, doa bersama, dan sapaan empatik untuk membangun suasana Berkesadaran & Menggembirakan.\n• Ice breaking singkat yang relevan dengan topik "${shortTopic}".\n• Apersepsi dan penyampaian pertanyaan pemantik serta tujuan pembelajaran yang akan dicapai.\n• Asesmen awal (diagnostik) singkat melalui pertanyaan lisan/polling cepat.`,
      langkahMemahami:
        `(${menitMemahami} menit — Berkesadaran & Bermakna)\n• Murid membaca dan mencermati teks Alkitab rujukan (${ayat}) serta bahan bacaan/video singkat mengenai "${shortTopic}".\n• Secara berkelompok, murid menandai kata kunci, makna utama, dan pesan Allah dalam teks tersebut.\n• Guru memfasilitasi dialog terbuka agar murid menghubungkan isi Firman Tuhan dengan pengalaman pribadi dan tantangan remaja masa kini (${tp.lingkupMateri}).`,
      langkahMengaplikasi:
        `(${menitMengaplikasi} menit — Bermakna & Menggembirakan)\n• Kelompok menganalisis studi kasus kontekstual atau merancang karya nyata sesuai indikator: ${tp.indikator}\n• Murid bekerja sama menyiapkan luaran kreatif (poster, peta konsep, drama singkat, rencana aksi, atau presentasi kelompok) yang mencerminkan nilai iman Kristen.\n• Setiap kelompok mempresentasikan hasilnya dan saling memberi umpan balik santun yang membangun (peer feedback).`,
      langkahMerefleksi:
        `(${menitMerefleksi} menit — Berkesadaran & Bermakna)\n• Murid menuliskan jurnal refleksi pribadi: (a) hal baru apa yang aku pahami hari ini?, (b) sikap/kebiasaan apa yang perlu aku perbaiki?, (c) komitmen aksi nyata apa yang akan aku lakukan pekan ini?\n• Beberapa murid secara sukarela membagikan refleksi/komitmennya di hadapan kelas.\n• Guru memberikan penguatan positif dan mengaitkan pembelajaran dengan profil lulusan terpilih.`,
      kegiatanPenutup:
        `(${menitPenutup} menit total) • Guru bersama murid merangkum inti pembelajaran "${shortTopic}".\n• Guru menyampaikan informasi singkat tentang tindak lanjut/aksi rumah dan materi pertemuan berikutnya.\n• Pembelajaran ditutup dengan nyanyian pujian singkat dan doa penutup yang dipimpin salah satu murid.`,
      asesmenAwal:
        `Diagnostik kognitif & non-kognitif: pertanyaan lisan/polling singkat tentang pengalaman awal murid terkait "${shortTopic}" serta kesiapan belajar/emosional sebelum masuk materi.`,
      asesmenProses:
        `Formatif (Assessment as/for Learning): observasi keaktifan diskusi, kolaborasi kelompok, keterlibatan saat membaca Alkitab (${ayat}), lembar kerja kelompok (LKPD), dan umpan balik teman sebaya.`,
      asesmenAkhir:
        `Sumatif (Assessment of Learning): ${tp.asesmen || "tes tertulis/unjuk kerja/produk kreatif"} yang diukur menggunakan rubrik KKTP 4 level (Baru Berkembang, Layak, Cakap, Mahir) sesuai indikator ketercapaian TP ${tp.code}.`,
      pengayaanRemedial:
        `Pengayaan: Murid yang mencapai level Mahir diminta menjadi mentor sebaya atau menyusun karya refleksi/aksi lanjutan (artikel singkat/video inspirasi).\nRemedial: Murid yang masih di level Baru Berkembang/Layak mendapat pendampingan personal/kelompok kecil untuk memahami ulang inti ayat (${ayat}) dan memperbaiki tugas indikator yang belum tuntas.`,
      lkpdRingkas:
        `Judul LKPD: "${shortTopic}" (TP ${tp.code})\n1. Bacalah ${ayat}, lalu tuliskan 3 pesan utama Firman Tuhan dengan bahasamu sendiri.\n2. Diskusikan dalam kelompok: contoh situasi nyata remaja yang berkaitan dengan "${shortTopic.toLowerCase()}" dan bagaimana sikap yang benar menurut ajaran Kristus.\n3. Buatlah 1 rencana aksi nyata / karya kreatif kelompok yang bisa diterapkan minggu ini di sekolah atau rumah.\n4. Tuliskan 1 kalimat doa komitmen pribadi.`,
      bahanBacaan:
        `• Alkitab (${ayat}).\n• ${tp.sumber || `Buku Siswa & Buku Panduan Guru PAK-BP Kelas ${gradeRoman} Kemendikbudristek`}.\n• Lembar konteks/artikel aktual remaja yang dipilih guru sesuai topik "${shortTopic}".`,
      refleksiGuru:
        `1. Apakah seluruh murid tampak antusias dan merasakan suasana Berkesadaran, Bermakna, dan Menggembirakan?\n2. Bagian mana dari tahapan Memahami/Mengaplikasi/Merefleksi yang perlu diperbaiki pada pertemuan berikutnya?\n3. Murid mana yang membutuhkan pendampingan lebih lanjut atau tantangan pengayaan?`,
      videos: [],
      pptTitle: `Materi Ajar — ${shortTopic}`,
      pptLink: "",
      pptNotes: "",
      pptSlides: []
    };
  }

  function isSafeHttpUrl(url) {
    const s = String(url || "").trim();
    return /^https?:\/\/[^\s<>"']+$/i.test(s);
  }

  function getYouTubeId(url) {
    const s = String(url || "").trim();
    if (!isSafeHttpUrl(s)) return "";
    const patterns = [
      /[?&]v=([A-Za-z0-9_-]{11})(?:[&#?]|$)/,
      /youtu\.be\/([A-Za-z0-9_-]{11})(?:[&#?]|$)/,
      /youtube\.com\/embed\/([A-Za-z0-9_-]{11})(?:[&#?]|$)/,
      /youtube\.com\/shorts\/([A-Za-z0-9_-]{11})(?:[&#?]|$)/,
      /youtube\.com\/live\/([A-Za-z0-9_-]{11})(?:[&#?]|$)/
    ];
    for (let i = 0; i < patterns.length; i++) {
      const m = s.match(patterns[i]);
      if (m && m[1]) return m[1];
    }
    return "";
  }

  function buildDefaultSlidesForTp(tp, modul, state) {
    const m = modul || buildDefaultModulForTp(tp, state);
    const shortTopic = String(tp.bab || "").replace(/^Bab\s+\d+:\s*/i, "");
    const gradeRoman = tp.grade === 7 ? "VII" : tp.grade === 8 ? "VIII" : "IX";
    const ayat = tp.ayat || "Matius 22:37-39";
    const firstVideoUrl = Array.isArray(m.videos) && m.videos.length ? (m.videos[0].url || "") : "";
    const nowId = Date.now();
    return [
      {
        id: `sl-${nowId}-1`,
        title: `${tp.bab}`,
        bullets: `Kelas ${gradeRoman} / Fase D • Semester ${tp.semester}\nAlokasi: ${tp.jp} JP (${m.pertemuan || 2} Pertemuan)\nAyat Alkitab: ${ayat}`,
        imageUrl: "",
        videoUrl: ""
      },
      {
        id: `sl-${nowId}-2`,
        title: "Tujuan Pembelajaran & Pemantik",
        bullets: `TP ${tp.code}: ${tp.tp}\nIndikator: ${tp.indikator || "-"}\nPertanyaan Pemantik:\n${String(m.pertanyaanPemantik || "").split("\n")[0] || ""}`.trim(),
        imageUrl: "",
        videoUrl: ""
      },
      {
        id: `sl-${nowId}-3`,
        title: `Memahami Firman Tuhan (${ayat})`,
        bullets: `Topik: ${shortTopic}\nLingkup Materi: ${tp.lingkupMateri || "-"}\nDiskusikan pesan utama Allah dalam ${ayat} dan kaitannya dengan kehidupan remaja masa kini.`,
        imageUrl: "",
        videoUrl: firstVideoUrl
      },
      {
        id: `sl-${nowId}-4`,
        title: "Mengaplikasi (Aksi Nyata Kelompok)",
        bullets: `Model: ${m.praktikPedagogis || "Diskusi & Proyek"}\nTugas kelompok: ${tp.indikator || "Buat karya kreatif yang mencerminkan iman Kristen."}\nSiapkan presentasi dan umpan balik santun.`,
        imageUrl: "",
        videoUrl: ""
      },
      {
        id: `sl-${nowId}-5`,
        title: "Merefleksi (Jurnal Pribadi)",
        bullets: `Hal baru apa yang aku pahami hari ini?\nSikap/kebiasaan apa yang perlu aku perbaiki?\nKomitmen aksi nyata apa yang akan kulakukan minggu ini?`,
        imageUrl: "",
        videoUrl: ""
      },
      {
        id: `sl-${nowId}-6`,
        title: "Penutup & Doa Komitmen",
        bullets: `Rangkuman inti materi: "${shortTopic}"\nSumber belajar: Alkitab (${ayat}) & ${tp.sumber || "Buku PAK-BP SMP"}\nTindak lanjut: Terapkan komitmen kasih dalam keseharian.`,
        imageUrl: "",
        videoUrl: ""
      }
    ];
  }

  window.SIAP_MODUL = {
    DPL_LIST,
    PRINSIP_LIST,
    buildDefaultModulForTp,
    buildDefaultSlidesForTp,
    isSafeHttpUrl,
    getYouTubeId
  };
})();
