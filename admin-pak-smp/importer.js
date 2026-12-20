/* ============================================================
   SIAP-PAK-SMP — Word (.docx/.doc) & PDF (.pdf) Auto-Reader
   Membaca file secara otomatis di sisi browser (tanpa server)
   dan memetakan isi dokumen ke CP, TP, ATP, dan KKTP.
   ============================================================ */

(function () {
  const PDF_WORKER_URL = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";

  const BIBLE_BOOKS_RE = /(Kejadian|Keluaran|Imamat|Bilangan|Ulangan|Yosua|Hakim-hakim|Rut|1\s*Samuel|2\s*Samuel|1\s*Raja-raja|2\s*Raja-raja|1\s*Tawarikh|2\s*Tawarikh|Ezra|Nehemia|Ester|Ayub|Mazmur|Amsal|Pengkhotbah|Kidung Agung|Yesaya|Yeremia|Ratapan|Yehezkiel|Daniel|Hosea|Yoel|Amos|Obaja|Yunus|Mikha|Nahum|Habakuk|Zefanya|Hagai|Zakharia|Maleakhi|Matius|Markus|Lukas|Yohanes|Kisah Para Rasul|Kis\.|Roma|1\s*Korintus|2\s*Korintus|Galatia|Efesus|Filipi|Kolose|1\s*Tesalonika|2\s*Tesalonika|1\s*Timotius|2\s*Timotius|Titus|Filemon|Ibrani|Yakobus|1\s*Petrus|2\s*Petrus|1\s*Yohanes|2\s*Yohanes|3\s*Yohanes|Yudas|Wahyu)\s+\d+(?::\d+(?:\s*[-–]\s*\d+)?)?(?:\s*;\s*(?:[1-3]\s*)?[A-Za-z.]+\s+\d+(?::\d+(?:\s*[-–]\s*\d+)?)?)*/gi;

  // ==================== HELPERS ====================
  function cleanText(s) {
    return String(s || "")
      .replace(/\u00a0/g, " ")
      .replace(/\r/g, "")
      .replace(/[ \t]+/g, " ")
      .trim();
  }

  function norm(s) {
    return cleanText(s).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  }

  function isLikelyHeaderRow(cells) {
    const joined = norm(cells.join(" "));
    if (!joined) return true;
    const headerHits = ["kode", "elemen", "subelemen", "capaian", "tujuan pembelajaran", "alokasi", "jp", "semester", "smt", "baru berkembang", "layak", "cakap", "mahir", "deskripsi kriteria", "interval", "kkm", "indikator", "materi"].filter(k => joined.includes(k)).length;
    return headerHits >= 2;
  }

  function isSubtotalRow(cells) {
    const joined = norm(cells.join(" "));
    return /^(total|jumlah|subtotal)\b/.test(joined) || joined.includes("total jp") || joined.includes("total alokasi");
  }

  function isSignatureOrKopNoise(text) {
    const n = norm(text);
    return (
      n.startsWith("mengetahui") ||
      n.startsWith("kepala sekolah") ||
      n.startsWith("guru mata pelajaran") ||
      n.startsWith("nip ") ||
      n.startsWith("pemerintah kabupaten") ||
      n.startsWith("dinas pendidikan")
    );
  }

  function extractTablesFromHtml(htmlString) {
    const parser = new DOMParser();
    const doc = parser.parseFromString(htmlString || "", "text/html");
    const tables = [];
    doc.querySelectorAll("table").forEach(tbl => {
      // Skip signature tables
      const tblText = norm(tbl.textContent || "");
      if (tblText.includes("mengetahui") && tblText.includes("kepala sekolah")) return;
      const rows = [];
      tbl.querySelectorAll("tr").forEach(tr => {
        const cells = [];
        tr.querySelectorAll("th, td").forEach(cell => {
          // Keep inner line breaks as newlines for multi-line cells
          const clone = cell.cloneNode(true);
          clone.querySelectorAll("br, p, div, li").forEach(el => {
            if (el.tagName === "BR") el.replaceWith("\n");
            else el.append("\n");
          });
          cells.push(
            String(clone.textContent || "")
              .replace(/\u00a0/g, " ")
              .split("\n")
              .map(l => l.replace(/[ \t]+/g, " ").trim())
              .filter(Boolean)
              .join("\n")
          );
        });
        if (cells.some(c => c.length > 0)) rows.push(cells);
      });
      if (rows.length > 0) tables.push(rows);
    });

    // Also extract clean plain text lines from paragraphs/headings/divs
    const textLines = [];
    const clonedBody = doc.body ? doc.body.cloneNode(true) : null;
    if (clonedBody) {
      clonedBody.querySelectorAll("style, script").forEach(el => el.remove());
      clonedBody.querySelectorAll("br").forEach(br => br.replaceWith("\n"));
      clonedBody.querySelectorAll("p, h1, h2, h3, h4, h5, h6, li, tr").forEach(el => el.append("\n"));
      const raw = String(clonedBody.textContent || "");
      raw.split("\n").forEach(line => {
        const c = cleanText(line);
        if (c) textLines.push(c);
      });
    }

    return { tables, textLines };
  }

  function detectElemenFromText(text, elemenList) {
    const n = norm(text);
    if (!n) return null;
    // Check subelemen first for high precision
    for (const el of elemenList) {
      for (const sub of el.subelemen) {
        if (n.includes(norm(sub.nama))) {
          return { elemenId: el.id, subelemen: sub.nama };
        }
      }
    }
    // Check elemen names
    for (const el of elemenList) {
      if (n.includes(norm(el.nama)) || n.includes(norm(el.kode))) {
        return { elemenId: el.id, subelemen: el.subelemen[0].nama };
      }
    }
    // Keyword heuristic for PAK-BP Fase D
    if (/pencipta|pemelihara|penyelamat|pembaru|roh kudus|iptek|yesus kristus|pengampunan/.test(n)) {
      let sub = "Allah Pencipta";
      if (/pemelihara/.test(n)) sub = "Allah Pemelihara";
      else if (/penyelamat|pengampunan|salib|yesus/.test(n)) sub = "Allah Penyelamat";
      else if (/pembaru|roh kudus/.test(n)) sub = "Allah Pembaru";
      return { elemenId: "el-1", subelemen: sub };
    }
    if (/buah.{0,5}roh|nilai.{0,5}kristiani|ibadah|injil|disiplin|jujur|iman|pengharapan|pergaulan remaja|hakikat manusia|karakter/.test(n)) {
      const sub = /hakikat|pergaulan|pertumbuhan|ibadah|gaya hidup/.test(n) ? "Hakikat Manusia" : "Nilai-nilai Kristiani";
      return { elemenId: "el-2", subelemen: sub };
    }
    if (/gereja|majemuk|toleransi|moderasi|agama|solidaritas|keberagaman|dialog|kesetaraan/.test(n)) {
      const sub = /gereja|pelayanan|koinonia|marturia|diakonia/.test(n) ? "Tugas Panggilan Gereja" : "Masyarakat Majemuk";
      return { elemenId: "el-3", subelemen: sub };
    }
    if (/alam|lingkungan|ekologi|ugahari|sampah|iklim|bumi|ciptaan/.test(n)) {
      const sub = /tanggung jawab|merawat|melestarikan|ugahari|aksi/.test(n) ? "Tanggung Jawab Manusia Terhadap Alam" : "Alam Ciptaan Allah";
      return { elemenId: "el-4", subelemen: sub };
    }
    return null;
  }

  function extractBibleVerses(text) {
    const matches = String(text || "").match(BIBLE_BOOKS_RE);
    if (!matches) return "";
    return [...new Set(matches.map(m => cleanText(m)))].slice(0, 3).join("; ");
  }

  function extractJp(text, fallback = 4) {
    const m = String(text || "").match(/(\d{1,2})\s*(?:jp|jam pelajaran|jpl)\b/i);
    if (m) {
      const val = Number(m[1]);
      if (val >= 1 && val <= 24) return val;
    }
    return fallback;
  }

  function extractSemester(text, fallback = 1) {
    const s = cleanText(text || "");
    if (/^(?:2|ii|genap)$/i.test(s)) return 2;
    if (/^(?:1|i|ganjil)$/i.test(s)) return 1;
    if (/\b(?:smt|semester)\s*2\b|\bgenap\b|\bii\b/i.test(s)) return 2;
    if (/\b(?:smt|semester)\s*1\b|\bganjil\b/i.test(s)) return 1;
    return fallback;
  }

  // ==================== FILE READERS ====================
  async function waitForGlobal(name, timeoutMs = 6000) {
    const start = Date.now();
    while (!window[name] && Date.now() - start < timeoutMs) {
      await new Promise(r => setTimeout(r, 120));
    }
    return !!window[name];
  }

  async function readDocxFile(file) {
    const ready = await waitForGlobal("mammoth");
    if (!ready) {
      throw new Error("Pustaka pembaca Word (.docx) belum termuat. Pastikan perangkat terhubung ke internet lalu muat ulang halaman.");
    }
    const buf = await file.arrayBuffer();
    const [htmlRes, textRes] = await Promise.all([
      window.mammoth.convertToHtml({ arrayBuffer: buf }),
      window.mammoth.extractRawText({ arrayBuffer: buf })
    ]);
    const parsed = extractTablesFromHtml(htmlRes.value);
    const rawLines = String(textRes.value || "").split(/\r?\n/).map(cleanText).filter(Boolean);
    return {
      format: "DOCX",
      fileName: file.name,
      html: htmlRes.value,
      tables: parsed.tables,
      rawText: rawLines.join("\n"),
      lines: rawLines.length ? rawLines : parsed.textLines
    };
  }

  async function readDocFile(file) {
    const buf = await file.arrayBuffer();
    const bytes = new Uint8Array(buf);
    // Detect binary OLE2 .doc signature (D0 CF 11 E0)
    const isBinaryOle = bytes.length >= 4 && bytes[0] === 0xD0 && bytes[1] === 0xCF && bytes[2] === 0x11 && bytes[3] === 0xE0;
    if (isBinaryOle) {
      throw new Error("File .doc ini menggunakan format biner Microsoft Word lama (97–2003). Silakan buka di Microsoft Word/LibreOffice lalu Save As sebagai .docx atau .pdf agar dapat dibaca otomatis.");
    }
    // Check if zip-based (.docx renamed as .doc)
    if (bytes.length >= 2 && bytes[0] === 0x50 && bytes[1] === 0x4B) {
      return readDocxFile(file);
    }
    // Otherwise treat as HTML/XML-based .doc (e.g. exported from SIAP-PAK-SMP or Word HTML)
    let text = new TextDecoder("utf-8").decode(bytes);
    text = text.replace(/^\uFEFF/, "");
    const isHtml = /<(?:html|table|body|div|p|tr|td)\b/i.test(text);
    if (isHtml) {
      const parsed = extractTablesFromHtml(text);
      return {
        format: "DOC",
        fileName: file.name,
        html: text,
        tables: parsed.tables,
        rawText: parsed.textLines.join("\n"),
        lines: parsed.textLines
      };
    }
    const lines = text.split(/\r?\n/).map(cleanText).filter(Boolean);
    return {
      format: "DOC",
      fileName: file.name,
      html: "",
      tables: [],
      rawText: lines.join("\n"),
      lines
    };
  }

  async function readPdfFile(file) {
    const ready = await waitForGlobal("pdfjsLib");
    if (!ready) {
      throw new Error("Pustaka pembaca PDF belum termuat. Pastikan perangkat terhubung ke internet lalu muat ulang halaman.");
    }
    if (window.pdfjsLib.GlobalWorkerOptions) {
      window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDF_WORKER_URL;
    }
    const buf = await file.arrayBuffer();
    const pdf = await window.pdfjsLib.getDocument({ data: buf }).promise;
    const allLines = [];
    const pseudoTableRows = [];

    for (let p = 1; p <= pdf.numPages; p++) {
      const page = await pdf.getPage(p);
      const content = await page.getTextContent();
      // Group text items by rounded Y coordinate (row reconstruction)
      const rowMap = new Map();
      content.items.forEach(item => {
        const str = cleanText(item.str);
        if (!str) return;
        const y = Math.round((item.transform[5] || 0) / 4) * 4;
        const x = item.transform[4] || 0;
        const width = item.width || 0;
        if (!rowMap.has(y)) rowMap.set(y, []);
        rowMap.get(y).push({ x, width, str });
      });

      const sortedYs = [...rowMap.keys()].sort((a, b) => b - a);
      sortedYs.forEach(y => {
        const items = rowMap.get(y).sort((a, b) => a.x - b.x);
        const cols = [];
        let cur = items[0].str;
        let prevEnd = items[0].x + items[0].width;
        for (let i = 1; i < items.length; i++) {
          const gap = items[i].x - prevEnd;
          if (gap > 22) {
            cols.push(cleanText(cur));
            cur = items[i].str;
          } else {
            cur += " " + items[i].str;
          }
          prevEnd = Math.max(prevEnd, items[i].x + items[i].width);
        }
        cols.push(cleanText(cur));
        const filteredCols = cols.filter(Boolean);
        if (filteredCols.length) {
          allLines.push(filteredCols.join(" | "));
          if (filteredCols.length >= 3) pseudoTableRows.push(filteredCols);
        }
      });
    }

    const rawText = allLines.join("\n");
    if (!rawText.trim()) {
      throw new Error("PDF tidak berisi teks yang bisa dibaca (kemungkinan berupa hasil scan/gambar). Gunakan PDF berbasis teks atau file Word (.docx).");
    }

    return {
      format: "PDF",
      pageCount: pdf.numPages,
      fileName: file.name,
      html: "",
      tables: pseudoTableRows.length >= 2 ? [pseudoTableRows] : [],
      rawText,
      lines: allLines
    };
  }

  async function readTxtFile(file) {
    const text = (await file.text()).replace(/^\uFEFF/, "");
    const lines = text.split(/\r?\n/).map(cleanText).filter(Boolean);
    return {
      format: "TXT",
      fileName: file.name,
      html: "",
      tables: [],
      rawText: lines.join("\n"),
      lines
    };
  }

  async function readDocumentFile(file) {
    const ext = (file.name.split(".").pop() || "").toLowerCase();
    if (ext === "docx") return readDocxFile(file);
    if (ext === "doc") return readDocFile(file);
    if (ext === "pdf") return readPdfFile(file);
    if (ext === "txt" || ext === "md" || ext === "csv") return readTxtFile(file);
    throw new Error(`Format file ".${ext}" belum didukung. Gunakan file .docx, .doc, .pdf, atau .txt.`);
  }

  // ==================== PARSER: CP ====================
  function parseCP(extracted, state) {
    const result = {
      regulasi: "",
      rasional: "",
      cpUmum: "",
      subelemenUpdates: [] // { elemenId, elemenNama, subId, subNama, cp }
    };

    const fullText = extracted.rawText || "";

    // Extract regulasi / rujukan
    const regMatch = fullText.match(/(?:rujukan|regulasi|keputusan kepala bskap)[^\n:]*:?\s*([^\n]{10,160})/i);
    if (regMatch) {
      const candidate = cleanText(regMatch[0].replace(/^rujukan\s*:\s*/i, ""));
      if (candidate.length >= 12) result.regulasi = candidate;
    }

    // Extract Rasional & CP Umum from lines
    const lines = extracted.lines || [];
    for (let i = 0; i < lines.length; i++) {
      const ln = lines[i];
      if (/^rasional\b/i.test(ln)) {
        const inline = cleanText(ln.replace(/^rasional[^:]*:?\s*/i, ""));
        if (inline.length > 35) result.rasional = inline;
        else if (lines[i + 1] && lines[i + 1].length > 30) result.rasional = lines[i + 1];
      }
      if (/^(?:cp umum|deskripsi akhir fase d|capaian pembelajaran umum)\b/i.test(ln)) {
        const inline = cleanText(ln.replace(/^(?:cp umum|deskripsi akhir fase d|capaian pembelajaran umum)[^:]*:?\s*/i, ""));
        if (inline.length > 40) result.cpUmum = inline;
        else if (lines[i + 1] && lines[i + 1].length > 40) result.cpUmum = lines[i + 1];
      }
    }

    // 1. Try table extraction first
    const seenSubIds = new Set();
    let currentEl = null;
    extracted.tables.forEach(rows => {
      rows.forEach(cells => {
        if (cells.length < 2 || isLikelyHeaderRow(cells)) return;
        const rowJoined = cells.join(" ");
        // Match element name in row
        const matchedEl = state.elemen.find(e => norm(rowJoined).includes(norm(e.nama)));
        if (matchedEl) currentEl = matchedEl;

        // Try match subelemen across cells
        for (const el of state.elemen) {
          for (const sub of el.subelemen) {
            const subNorm = norm(sub.nama);
            const cellIdx = cells.findIndex(c => norm(c).includes(subNorm));
            if (cellIdx >= 0 && !seenSubIds.has(sub.id)) {
              // Pick longest remaining cell as CP text
              const candidates = cells.filter((_, idx) => idx !== cellIdx && norm(cells[idx]) !== norm(el.nama));
              const cpText = cleanText(candidates.sort((a, b) => b.length - a.length)[0] || "");
              if (cpText.length >= 25) {
                seenSubIds.add(sub.id);
                result.subelemenUpdates.push({
                  elemenId: el.id,
                  elemenNama: el.nama,
                  subId: sub.id,
                  subNama: sub.nama,
                  cp: cpText
                });
              }
            }
          }
        }
        // If no subelemen matched directly but element matched & there's a long paragraph
        if (currentEl && cells.length >= 3) {
          const maybeSub = cleanText(cells[1]);
          const maybeCp = cleanText(cells[cells.length - 1]);
          const exactSub = currentEl.subelemen.find(s => norm(s.nama) === norm(maybeSub));
          if (exactSub && !seenSubIds.has(exactSub.id) && maybeCp.length >= 25) {
            seenSubIds.add(exactSub.id);
            result.subelemenUpdates.push({
              elemenId: currentEl.id,
              elemenNama: currentEl.nama,
              subId: exactSub.id,
              subNama: exactSub.nama,
              cp: maybeCp
            });
          }
        }
      });
    });

    // 2. Fallback: scan free text lines for subelemen mentions
    if (result.subelemenUpdates.length === 0) {
      for (const el of state.elemen) {
        for (const sub of el.subelemen) {
          if (seenSubIds.has(sub.id)) continue;
          const idx = lines.findIndex(l => norm(l).includes(norm(sub.nama)));
          if (idx >= 0) {
            const line = lines[idx];
            // Same line after colon / pipe / dash
            const parts = line.split(/[:|–-]\s*/);
            let cpText = "";
            if (parts.length >= 2 && parts.slice(1).join(": ").length >= 30) {
              cpText = cleanText(parts.slice(1).join(": "));
            } else if (lines[idx + 1] && lines[idx + 1].length >= 30 && !isSignatureOrKopNoise(lines[idx + 1])) {
              cpText = cleanText(lines[idx + 1]);
            }
            if (cpText.length >= 25) {
              seenSubIds.add(sub.id);
              result.subelemenUpdates.push({
                elemenId: el.id,
                elemenNama: el.nama,
                subId: sub.id,
                subNama: sub.nama,
                cp: cpText
              });
            }
          }
        }
      }
    }

    return result;
  }

  // ==================== PARSER: TP & ATP ====================
  function parseTPorATP(extracted, state, moduleName, activeGrade) {
    const items = [];
    const defaultSource = `Alkitab, Buku Siswa PAK-BP Kelas ${activeGrade === 7 ? "VII" : activeGrade === 8 ? "VIII" : "IX"}`;

    function detectCols(headerRow) {
      const map = { no: -1, code: -1, sem: -1, elemen: -1, subelemen: -1, tp: -1, materi: -1, indikator: -1, ayat: -1, p5: -1, asesmen: -1, sumber: -1, jp: -1 };
      headerRow.forEach((h, i) => {
        const n = norm(h);
        if (n === "no" || n === "nomor") map.no = i;
        else if (n.includes("kode")) map.code = i;
        else if (n === "smt" || n.includes("semester")) map.sem = i;
        else if (n.includes("elemen") && !n.includes("sub")) map.elemen = i;
        else if (n.includes("subelemen")) map.subelemen = i;
        else if (n.includes("p5") || n.includes("asesmen") || n.includes("sumber")) {
          if (n.includes("p5")) map.p5 = i;
          if (n.includes("asesmen")) map.asesmen = i;
          if (n.includes("sumber")) map.sumber = i;
        } else if (n.includes("ayat") || n.includes("alkitab") || n.includes("rujukan")) map.ayat = i;
        else if (n.includes("indikator")) map.indikator = i;
        else if (n.includes("jp") || n.includes("alokasi") || n.includes("jam")) map.jp = i;
        else if (n.includes("tujuan") || n.includes("bab") || n.includes("materi") || n.includes("tp")) {
          if (map.tp === -1) map.tp = i;
          else if (map.materi === -1) map.materi = i;
        }
      });
      return map;
    }

    function parseBabAndTp(raw) {
      const lines = String(raw || "").split("\n").map(cleanText).filter(Boolean);
      let bab = "";
      let tpText = "";
      let materi = "";
      let indikator = "";
      lines.forEach(l => {
        if (/^indikator\s*:/i.test(l)) {
          indikator = cleanText(l.replace(/^indikator\s*:\s*/i, ""));
        } else if (/^materi\s*:/i.test(l)) {
          materi = cleanText(l.replace(/^materi\s*:\s*/i, ""));
        } else if (/^bab\s*\d+/i.test(l) && !bab) {
          bab = l;
        } else if (!bab && lines.length >= 2 && l.length <= 75) {
          bab = l;
        } else {
          tpText = tpText ? `${tpText} ${l}` : l;
        }
      });
      if (!tpText && bab) {
        tpText = bab;
        bab = bab.length > 52 ? bab.slice(0, 52).replace(/\s+\S*$/, "") + "..." : bab;
      }
      if (!bab && tpText) {
        bab = tpText.length > 48 ? tpText.slice(0, 48).replace(/\s+\S*$/, "") + "..." : tpText;
      }
      return { bab, tp: tpText, materi, indikator };
    }

    function parsePackedMeta(raw) {
      const out = { dimensiP5: "", asesmen: "", sumber: "" };
      String(raw || "").split("\n").forEach(l => {
        if (/^p5\s*:/i.test(l)) out.dimensiP5 = cleanText(l.replace(/^p5\s*:\s*/i, ""));
        else if (/^asesmen\s*:/i.test(l)) out.asesmen = cleanText(l.replace(/^asesmen\s*:\s*/i, ""));
        else if (/^sumber\s*:/i.test(l)) out.sumber = cleanText(l.replace(/^sumber\s*:\s*/i, ""));
      });
      return out;
    }

    // 1. Parse tables first
    extracted.tables.forEach(rows => {
      if (!rows.length) return;
      let colMap = null;
      let startIdx = 0;
      if (isLikelyHeaderRow(rows[0])) {
        colMap = detectCols(rows[0]);
        startIdx = 1;
      }
      let currentSem = 1;
      for (let r = startIdx; r < rows.length; r++) {
        const cells = rows[r];
        if (!cells.length || isSubtotalRow(cells)) continue;
        const rowJoined = cells.join(" ");
        if (/semester\s*2|genap/i.test(rowJoined) && cells.length <= 2) { currentSem = 2; continue; }
        if (/semester\s*1|ganjil/i.test(rowJoined) && cells.length <= 2) { currentSem = 1; continue; }
        if (isSignatureOrKopNoise(rowJoined)) continue;

        let code = "";
        let sem = currentSem;
        let elText = "";
        let tpRaw = "";
        let ayat = "";
        let p5 = "";
        let asesmen = "";
        let sumber = "";
        let indikator = "";
        let jp = 4;

        if (colMap && colMap.tp >= 0) {
          if (colMap.code >= 0) {
            const cVal = cleanText(cells[colMap.code] || "");
            const cMatch = cVal.match(/\b([789]\.\d{1,2})\b/);
            code = cMatch ? cMatch[1] : cVal.split(/\n/)[0].slice(0, 10);
            if (/smt\s*2|genap/i.test(cVal)) sem = 2;
            else if (/smt\s*1|ganjil/i.test(cVal)) sem = 1;
          }
          if (colMap.sem >= 0 && cells[colMap.sem]) sem = extractSemester(cells[colMap.sem], currentSem);
          if (colMap.elemen >= 0) elText = cells[colMap.elemen] || "";
          if (colMap.subelemen >= 0 && cells[colMap.subelemen]) elText += " " + cells[colMap.subelemen];
          tpRaw = cells[colMap.tp] || "";
          if (colMap.materi >= 0 && cells[colMap.materi]) tpRaw += "\nMateri: " + cells[colMap.materi];
          if (colMap.indikator >= 0 && cells[colMap.indikator]) indikator = cleanText(cells[colMap.indikator]);
          if (colMap.ayat >= 0 && cells[colMap.ayat]) ayat = cleanText(cells[colMap.ayat]);
          if (colMap.p5 >= 0 && cells[colMap.p5]) {
            const packed = parsePackedMeta(cells[colMap.p5]);
            if (packed.dimensiP5 || packed.asesmen || packed.sumber) {
              p5 = packed.dimensiP5; asesmen = packed.asesmen; sumber = packed.sumber;
            } else {
              p5 = cleanText(cells[colMap.p5]);
            }
          }
          if (colMap.asesmen >= 0 && !asesmen && cells[colMap.asesmen] && colMap.asesmen !== colMap.p5) {
            asesmen = cleanText(cells[colMap.asesmen]);
          }
          if (colMap.sumber >= 0 && !sumber && cells[colMap.sumber] && colMap.sumber !== colMap.p5) {
            sumber = cleanText(cells[colMap.sumber]);
          }
          if (colMap.jp >= 0 && cells[colMap.jp]) {
            jp = extractJp(cells[colMap.jp], parseInt(cells[colMap.jp], 10) || 4);
            if (jp > 24 || jp < 1) jp = 4;
          }
        } else {
          // Headerless row heuristic (PDF pseudo-tables, etc.)
          const codeMatch = rowJoined.match(/\b([789]\.\d{1,2}|TP\s*\d{1,2})\b/i);
          if (codeMatch) code = codeMatch[1].replace(/\s+/g, "");
          sem = extractSemester(rowJoined, currentSem);
          jp = extractJp(rowJoined, 4);
          elText = rowJoined;
          // Longest cell is usually TP description
          const sorted = [...cells].sort((a, b) => b.length - a.length);
          tpRaw = sorted[0] || "";
        }

        const { bab, tp, materi, indikator: parsedInd } = parseBabAndTp(tpRaw);
        if (!tp || tp.length < 12) continue;

        const cleanedAyat = ayat || extractBibleVerses(tpRaw + " " + rowJoined);
        const cleanTp = tp.replace(/📖\s*[^\n]+/g, "").trim();
        const elGuess = detectElemenFromText(elText + " " + bab + " " + cleanTp, state.elemen) || {
          elemenId: state.elemen[0].id,
          subelemen: state.elemen[0].subelemen[0].nama
        };

        items.push({
          checked: true,
          code: code || `${activeGrade}.${items.length + 1}`,
          grade: activeGrade,
          semester: sem,
          elemenId: elGuess.elemenId,
          subelemen: elGuess.subelemen,
          bab: bab.replace(/^📖.*$/, "").trim() || `Materi ${activeGrade}.${items.length + 1}`,
          tp: cleanTp,
          lingkupMateri: materi || bab,
          indikator: indikator || parsedInd || `Memahami dan menerapkan ${bab.replace(/^Bab\s*\d+:\s*/i, "").toLowerCase()}.`,
          ayat: cleanedAyat,
          dimensiP5: p5 || "Beriman & Bertakwa; Bernalar Kritis",
          asesmen: asesmen || "Diskusi, refleksi, tes tulis",
          sumber: sumber || defaultSource,
          jp: jp >= 1 && jp <= 24 ? jp : 4
        });
      }
    });

    // 2. Fallback: parse structured text lines (e.g. numbered lists / "7.1 ...")
    if (items.length === 0) {
      let currentSem = 1;
      extracted.lines.forEach(line => {
        if (/semester\s*2|genap/i.test(line) && line.length < 40) { currentSem = 2; return; }
        if (/semester\s*1|ganjil/i.test(line) && line.length < 40) { currentSem = 1; return; }
        if (isSignatureOrKopNoise(line) || line.length < 18) return;

        // Match lines starting with code (7.1, TP 1, 1., etc.) or containing "peserta didik"
        const m = line.match(/^(?:TP\s*)?([789]\.\d{1,2}|\d{1,2})\s*[.):–-]\s*(.+)/i);
        const hasTpVerb = /peserta didik|memahami|menjelaskan|menganalisis|menerapkan|menghayati|meneladani|mempraktikkan/i.test(line);
        if (!m && !hasTpVerb) return;

        let code = m ? m[1] : `${activeGrade}.${items.length + 1}`;
        let content = m ? cleanText(m[2]) : line;
        // Strip trailing "| 4 JP" metadata if present
        const jp = extractJp(content, 4);
        const sem = extractSemester(content, currentSem);
        const ayat = extractBibleVerses(content);
        const elGuess = detectElemenFromText(content, state.elemen) || {
          elemenId: state.elemen[0].id,
          subelemen: state.elemen[0].subelemen[0].nama
        };
        // Split bab and tp if separated by ":" or "|"
        const parts = content.split(/\s*\|\s*/);
        const mainText = cleanText(parts.sort((a, b) => b.length - a.length)[0]);
        if (mainText.length < 16) return;

        const shortBab = mainText.length > 52 ? mainText.slice(0, 52).replace(/\s+\S*$/, "") + "..." : mainText;
        items.push({
          checked: true,
          code: /^\d+$/.test(code) ? `${activeGrade}.${code}` : code,
          grade: activeGrade,
          semester: sem,
          elemenId: elGuess.elemenId,
          subelemen: elGuess.subelemen,
          bab: shortBab,
          tp: mainText,
          lingkupMateri: shortBab,
          indikator: `Memahami dan menerapkan materi ${code}.`,
          ayat,
          dimensiP5: "Beriman & Bertakwa; Mandiri",
          asesmen: "Observasi, refleksi, tes tulis",
          sumber: defaultSource,
          jp
        });
      });
    }

    return { items, moduleName };
  }

  // ==================== PARSER: KKTP ====================
  function parseKKTP(extracted, state, activeGrade, fallbackMode) {
    const fullNorm = norm(extracted.rawText);
    let mode = fallbackMode || "rubrik";
    if (fullNorm.includes("baru berkembang") || (fullNorm.includes("cakap") && fullNorm.includes("mahir"))) {
      mode = "rubrik";
    } else if (fullNorm.includes("0 40") || fullNorm.includes("41 65") || fullNorm.includes("66 85") || fullNorm.includes("interval nilai")) {
      mode = "interval";
    } else if (fullNorm.includes("deskripsi kriteria") || fullNorm.includes("memadai")) {
      mode = "deskripsi";
    }

    const gradeTps = state.tpList.filter(t => t.grade === activeGrade);
    const matches = []; // { checked, tpId, tpCode, tpBab, data }

    function findTpByCodeOrText(codeStr, textStr) {
      const cm = String(codeStr || "").match(/\b([789]\.\d{1,2})\b/);
      if (cm) {
        const found = state.tpList.find(t => t.code === cm[1]);
        if (found) return found;
      }
      const tn = norm(textStr);
      if (tn.length >= 6) {
        const found = gradeTps.find(t => {
          const bn = norm(t.bab.replace(/^bab\s*\d+:\s*/i, ""));
          return bn.length >= 5 && (tn.includes(bn) || bn.includes(tn));
        });
        if (found) return found;
      }
      return null;
    }

    if (mode === "rubrik") {
      extracted.tables.forEach(rows => {
        rows.forEach(cells => {
          if (cells.length < 5 || isLikelyHeaderRow(cells)) return;
          const tp = findTpByCodeOrText(cells[0], cells[1]);
          if (!tp) return;
          // Support both 6-column (Kode | TP | Baru | Layak | Cakap | Mahir) and 5-column
          const offset = cells.length >= 6 ? 2 : 1;
          matches.push({
            checked: true,
            tpId: tp.id,
            tpCode: tp.code,
            tpBab: tp.bab,
            data: {
              baru: cleanText(cells[offset] || ""),
              layak: cleanText(cells[offset + 1] || ""),
              cakap: cleanText(cells[offset + 2] || ""),
              mahir: cleanText(cells[offset + 3] || "")
            }
          });
        });
      });
    } else if (mode === "deskripsi") {
      const grouped = new Map();
      let lastTp = null;
      extracted.tables.forEach(rows => {
        rows.forEach(cells => {
          if (cells.length < 2 || isLikelyHeaderRow(cells)) return;
          const maybeTp = findTpByCodeOrText(cells[0], cells[1]);
          if (maybeTp) lastTp = maybeTp;
          if (!lastTp) return;
          const descCell = cells.length >= 4 ? cells[2] : (cells.length === 3 ? cells[1] : cells[0]);
          const statusCell = cells[cells.length - 1] || "";
          const teks = cleanText(descCell);
          if (!teks || teks.length < 8) return;
          const memadai = !/belum|tidak/i.test(statusCell);
          if (!grouped.has(lastTp.id)) grouped.set(lastTp.id, { tp: lastTp, items: [] });
          grouped.get(lastTp.id).items.push({ teks, memadai });
        });
      });
      grouped.forEach(({ tp, items }) => {
        matches.push({ checked: true, tpId: tp.id, tpCode: tp.code, tpBab: tp.bab, data: items });
      });
    } else {
      extracted.tables.forEach(rows => {
        rows.forEach(cells => {
          if (cells.length < 6 || isLikelyHeaderRow(cells)) return;
          const tp = findTpByCodeOrText(cells[0], cells[1]);
          if (!tp) return;
          const kkmNum = parseInt(cells[2], 10);
          const hasKkm = !Number.isNaN(kkmNum) && kkmNum >= 50 && kkmNum <= 100;
          const off = hasKkm ? 3 : 2;
          matches.push({
            checked: true,
            tpId: tp.id,
            tpCode: tp.code,
            tpBab: tp.bab,
            data: {
              kkm: hasKkm ? kkmNum : 75,
              b1: cleanText(cells[off] || ""),
              b2: cleanText(cells[off + 1] || ""),
              b3: cleanText(cells[off + 2] || ""),
              b4: cleanText(cells[off + 3] || "")
            }
          });
        });
      });
    }

    return { mode, matches };
  }

  window.SIPAK_IMPORTER = {
    readDocumentFile,
    parseCP,
    parseTPorATP,
    parseKKTP
  };
})();
