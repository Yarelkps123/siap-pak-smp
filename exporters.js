/* ============================================================
   SIAP-PAK-SMP — Multi-Format Export & Print Layout Engine
   - Dynamic @page CSS (A4 / F4, Portrait / Landscape, Margin, Font)
   - Real Word (.docx) via docx.js (with styled .doc offline fallback)
   - Real Excel (.xlsx) via SheetJS (with SUM formulas + All-Sheets Bundle)
   ============================================================ */

(function () {
  const PAPER_SIZES = {
    A4: { label: "A4 (210 × 297 mm)", css: "210mm 297mm", cssLand: "297mm 210mm", wTwip: 11906, hTwip: 16838 },
    F4: { label: "F4 / Folio (215 × 330 mm)", css: "215mm 330mm", cssLand: "330mm 215mm", wTwip: 12189, hTwip: 18709 }
  };

  const FONT_FAMILIES = {
    Calibri: { label: "Calibri (Modern)", css: "'Calibri', 'Plus Jakarta Sans', 'Segoe UI', Arial, sans-serif", docx: "Calibri" },
    "Times New Roman": { label: "Times New Roman (Resmi)", css: "'Times New Roman', 'Lora', Georgia, serif", docx: "Times New Roman" },
    Arial: { label: "Arial (Bersih)", css: "'Arial', 'Helvetica Neue', sans-serif", docx: "Arial" },
    Georgia: { label: "Georgia (Editorial)", css: "'Georgia', 'Lora', serif", docx: "Georgia" }
  };

  function getLayoutConfig(state) {
    const raw = (state && state.layout) || {};
    return {
      paperSize: raw.paperSize === "F4" ? "F4" : "A4",
      orientation: raw.orientation === "portrait" ? "portrait" : "landscape",
      marginMm: [10, 12, 15, 20].includes(Number(raw.marginMm)) ? Number(raw.marginMm) : 12,
      fontFamily: FONT_FAMILIES[raw.fontFamily] ? raw.fontFamily : "Calibri",
      fontSizePt: [8.5, 9.5, 10.5].includes(Number(raw.fontSizePt)) ? Number(raw.fontSizePt) : 9.5,
      kopLogoMode: ["dinas-sekolah", "sekolah", "none"].includes(raw.kopLogoMode) ? raw.kopLogoMode : "dinas-sekolah"
    };
  }

  function applyPrintLayoutCss(state) {
    const styleEl = document.getElementById("dynamicPrintStyle");
    if (!styleEl) return;
    const cfg = getLayoutConfig(state);
    const paper = PAPER_SIZES[cfg.paperSize];
    const pageSize = cfg.orientation === "portrait" ? paper.css : paper.cssLand;
    const fontCss = FONT_FAMILIES[cfg.fontFamily].css;
    styleEl.textContent = `
      @media print {
        @page {
          size: ${pageSize};
          margin: ${cfg.marginMm}mm;
        }
        body {
          font-family: ${fontCss} !important;
          font-size: ${cfg.fontSizePt}pt !important;
        }
        table.data-table, table.prosem-table, table.modul-kv-table {
          font-size: ${Math.max(7.5, cfg.fontSizePt - 0.8)}pt !important;
        }
      }
    `;
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1200);
  }

  function stripHtmlToText(html) {
    const div = document.createElement("div");
    div.innerHTML = String(html || "")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/p>/gi, "\n")
      .replace(/<\/tr>/gi, "\n");
    return (div.textContent || "").replace(/\u00a0/g, " ").trim();
  }

  function dataUrlToUint8Array(dataUrl) {
    try {
      const m = String(dataUrl || "").match(/^data:image\/(png|jpeg|jpg|webp);base64,(.+)$/i);
      if (!m) return null;
      const bin = atob(m[2]);
      const arr = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      return { bytes: arr, type: m[1].toLowerCase() === "jpeg" ? "jpg" : m[1].toLowerCase() };
    } catch (e) {
      return null;
    }
  }

  // ==================== REAL WORD (.DOCX) VIA DOCX.JS ====================
  async function exportRealDocx({ state, title, subtitle, gradeRoman, tableHtml, filename, fallbackFn }) {
    if (!window.docx || !window.docx.Document) {
      if (fallbackFn) fallbackFn();
      return { mode: "fallback-doc" };
    }
    const {
      Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell,
      WidthType, AlignmentType, BorderStyle, HeadingLevel, PageOrientation, ShadingType, ImageRun
    } = window.docx;

    const cfg = getLayoutConfig(state);
    const id = state.identity || {};
    const paper = PAPER_SIZES[cfg.paperSize];
    const isLand = cfg.orientation === "landscape";
    const marginTwip = Math.round(cfg.marginMm * 56.6929);
    const fontName = FONT_FAMILIES[cfg.fontFamily].docx;
    const baseSize = Math.round(cfg.fontSizePt * 2); // half-points
    const tableFontSize = Math.max(15, Math.round((cfg.fontSizePt - 1) * 2));

    const noBorders = {
      top: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
      bottom: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
      left: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
      right: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
      insideHorizontal: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
      insideVertical: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" }
    };
    const thinBorders = {
      top: { style: BorderStyle.SINGLE, size: 4, color: "374151" },
      bottom: { style: BorderStyle.SINGLE, size: 4, color: "374151" },
      left: { style: BorderStyle.SINGLE, size: 4, color: "374151" },
      right: { style: BorderStyle.SINGLE, size: 4, color: "374151" },
      insideHorizontal: { style: BorderStyle.SINGLE, size: 4, color: "6B7280" },
      insideVertical: { style: BorderStyle.SINGLE, size: 4, color: "6B7280" }
    };

    const children = [];

    // 1. Kop Surat (with optional Logo Dinas & Logo Sekolah for PNG/JPG)
    const kopMode = cfg.kopLogoMode;
    const showDinasLogo = kopMode === "dinas-sekolah" && id.logoDinas;
    const showSekolahLogo = (kopMode === "dinas-sekolah" || kopMode === "sekolah") && id.logoSekolah;
    const dinasImg = showDinasLogo ? dataUrlToUint8Array(id.logoDinas) : null;
    const sekolahImg = showSekolahLogo ? dataUrlToUint8Array(id.logoSekolah) : null;

    const kopCenterParas = [
      new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 20 }, children: [new TextRun({ text: String(id.instansi || "").toUpperCase(), bold: true, font: fontName, size: baseSize + 2 })] }),
      new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 20 }, children: [new TextRun({ text: String(id.dinas || "").toUpperCase(), bold: true, font: fontName, size: baseSize + 2 })] }),
      new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 30 }, children: [new TextRun({ text: String(id.sekolah || "").toUpperCase(), bold: true, font: fontName, size: baseSize + 8 })] }),
      new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 0 }, children: [new TextRun({ text: `${id.alamat || ""} ${id.npsn ? "• NPSN: " + id.npsn : ""}`, font: fontName, size: baseSize - 2, color: "374151" })] })
    ];

    if (dinasImg || sekolahImg) {
      const cells = [];
      if (dinasImg) {
        cells.push(new TableCell({
          width: { size: 12, type: WidthType.PERCENTAGE },
          borders: { top: { style: BorderStyle.NONE }, left: { style: BorderStyle.NONE }, right: { style: BorderStyle.NONE }, bottom: { style: BorderStyle.DOUBLE, size: 12, color: "111827" } },
          children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new ImageRun({ data: dinasImg.bytes, type: dinasImg.type, transformation: { width: 58, height: 58 } })] })]
        }));
      }
      cells.push(new TableCell({
        width: { size: dinasImg && sekolahImg ? 76 : 88, type: WidthType.PERCENTAGE },
        borders: { top: { style: BorderStyle.NONE }, left: { style: BorderStyle.NONE }, right: { style: BorderStyle.NONE }, bottom: { style: BorderStyle.DOUBLE, size: 12, color: "111827" } },
        children: kopCenterParas
      }));
      if (sekolahImg) {
        cells.push(new TableCell({
          width: { size: 12, type: WidthType.PERCENTAGE },
          borders: { top: { style: BorderStyle.NONE }, left: { style: BorderStyle.NONE }, right: { style: BorderStyle.NONE }, bottom: { style: BorderStyle.DOUBLE, size: 12, color: "111827" } },
          children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new ImageRun({ data: sekolahImg.bytes, type: sekolahImg.type, transformation: { width: 58, height: 58 } })] })]
        }));
      }
      children.push(new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows: [new TableRow({ children: cells })] }));
    } else {
      kopCenterParas[kopCenterParas.length - 1] = new Paragraph({
        alignment: AlignmentType.CENTER,
        border: { bottom: { style: BorderStyle.DOUBLE, size: 12, color: "111827", space: 6 } },
        spacing: { after: 120 },
        children: [new TextRun({ text: `${id.alamat || ""} ${id.npsn ? "• NPSN: " + id.npsn : ""}`, font: fontName, size: baseSize - 2, color: "374151" })]
      });
      children.push(...kopCenterParas);
    }

    // 2. Document Title & Subtitle
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        heading: HeadingLevel.HEADING_2,
        spacing: { before: 180, after: 40 },
        children: [new TextRun({ text: String(title || ""), bold: true, font: fontName, size: baseSize + 5, color: "122542" })]
      }),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 160 },
        children: [new TextRun({ text: subtitle || `${id.mapel || ""} • Kelas ${gradeRoman} (Fase D) • TA ${id.tahunAjaran || ""}`, font: fontName, size: baseSize, color: "4B5563" })]
      })
    );

    // 3. Parse tableHtml into native DOCX paragraphs & tables
    const parser = new DOMParser();
    const docDom = parser.parseFromString(`<div>${tableHtml || ""}</div>`, "text/html");
    const rootEl = docDom.body.firstChild;

    Array.from(rootEl.children).forEach(node => {
      if (node.tagName === "P") {
        children.push(new Paragraph({
          spacing: { after: 80 },
          children: [new TextRun({ text: stripHtmlToText(node.innerHTML), font: fontName, size: baseSize })]
        }));
      } else if (node.tagName === "TABLE") {
        const docxRows = [];
        node.querySelectorAll("tr").forEach(tr => {
          const cells = [];
          tr.querySelectorAll("th, td").forEach(cell => {
            const isHdr = cell.tagName === "TH";
            const colSpan = Number(cell.getAttribute("colspan")) || 1;
            const rowSpan = Number(cell.getAttribute("rowspan")) || 1;
            const alignCenter = (cell.getAttribute("style") || "").includes("text-align:center");
            const alignRight = (cell.getAttribute("style") || "").includes("text-align:right");
            const lines = stripHtmlToText(cell.innerHTML).split("\n");
            const cellParas = lines.map(ln => new Paragraph({
              alignment: alignCenter || isHdr ? AlignmentType.CENTER : alignRight ? AlignmentType.RIGHT : AlignmentType.LEFT,
              spacing: { after: 20 },
              children: [new TextRun({
                text: ln,
                bold: isHdr || (tr.getAttribute("style") || "").includes("font-weight:bold"),
                color: isHdr ? "FFFFFF" : "111827",
                font: fontName,
                size: tableFontSize
              })]
            }));
            const cellOpts = {
              children: cellParas.length ? cellParas : [new Paragraph("")],
              shading: isHdr ? { type: ShadingType.CLEAR, color: "auto", fill: "1B365D" } : undefined
            };
            if (colSpan > 1) cellOpts.columnSpan = colSpan;
            if (rowSpan > 1) cellOpts.rowSpan = rowSpan;
            cells.push(new TableCell(cellOpts));
          });
          if (cells.length) docxRows.push(new TableRow({ children: cells }));
        });
        if (docxRows.length) {
          children.push(new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            borders: thinBorders,
            rows: docxRows
          }));
          children.push(new Paragraph({ text: "", spacing: { after: 120 } }));
        }
      }
    });

    // 4. Signature Block
    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        borders: noBorders,
        rows: [
          new TableRow({
            children: [
              new TableCell({
                width: { size: 50, type: WidthType.PERCENTAGE },
                children: [
                  new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: "Mengetahui,", font: fontName, size: baseSize })] }),
                  new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 520 }, children: [new TextRun({ text: "Kepala Sekolah", font: fontName, size: baseSize })] }),
                  new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: String(id.kepalaSekolah || "-"), bold: true, underline: {}, font: fontName, size: baseSize })] }),
                  new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: `NIP. ${id.nipKepsek || "-"}`, font: fontName, size: baseSize - 1 })] })
                ]
              }),
              new TableCell({
                width: { size: 50, type: WidthType.PERCENTAGE },
                children: [
                  new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: `${id.kota || ""}, ${id.tanggalTtd || ""}`, font: fontName, size: baseSize })] }),
                  new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 520 }, children: [new TextRun({ text: "Guru Mata Pelajaran", font: fontName, size: baseSize })] }),
                  new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: String(id.namaGuru || "-"), bold: true, underline: {}, font: fontName, size: baseSize })] }),
                  new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: `NIP. ${id.nipGuru || "-"}`, font: fontName, size: baseSize - 1 })] })
                ]
              })
            ]
          })
        ]
      })
    );

    const doc = new Document({
      sections: [{
        properties: {
          page: {
            size: {
              width: paper.wTwip,
              height: paper.hTwip,
              orientation: isLand ? PageOrientation.LANDSCAPE : PageOrientation.PORTRAIT
            },
            margin: { top: marginTwip, right: marginTwip, bottom: marginTwip, left: marginTwip }
          }
        },
        children
      }]
    });

    const blob = await Packer.toBlob(doc);
    downloadBlob(blob, filename.endsWith(".docx") ? filename : `${filename}.docx`);
    return { mode: "docx" };
  }

  // ==================== REAL EXCEL (.XLSX) VIA SHEETJS ====================
  function buildSheetFromAoa(aoa, colWidths) {
    const ws = window.XLSX.utils.aoa_to_sheet(aoa);
    if (colWidths && colWidths.length) {
      ws["!cols"] = colWidths.map(wch => ({ wch }));
    }
    return ws;
  }

  function appendSheetCP(wb, state) {
    const id = state.identity || {};
    const aoa = [
      [id.sekolah || ""],
      [`CAPAIAN PEMBELAJARAN (CP) FASE D — ${id.mapel || ""}`],
      [`Rujukan: ${(state.cpUmum && state.cpUmum.regulasi) || ""}`],
      [],
      ["No", "Elemen", "Subelemen", "Rumusan Capaian Pembelajaran"]
    ];
    let n = 1;
    (state.elemen || []).forEach(el => {
      (el.subelemen || []).forEach(sub => {
        aoa.push([n++, el.nama, sub.nama, sub.cp]);
      });
    });
    window.XLSX.utils.book_append_sheet(wb, buildSheetFromAoa(aoa, [6, 28, 30, 80]), "CP Fase D");
  }

  function appendSheetTP(wb, state, grade, gradeRoman) {
    const list = state.tpList.filter(t => t.grade === grade).sort((a, b) => a.semester - b.semester || a.order - b.order);
    const getEl = id => (state.elemen.find(e => e.id === id) || { nama: "" }).nama;
    const aoa = [
      [`TUJUAN PEMBELAJARAN (TP) — KELAS ${gradeRoman}`],
      [`${state.identity.sekolah || ""} | ${state.identity.mapel || ""} | TA ${state.identity.tahunAjaran || ""}`],
      [],
      ["Kode", "Semester", "Elemen", "Subelemen", "Bab", "Rumusan TP", "Ayat Alkitab", "Dimensi P5", "Alokasi JP"]
    ];
    list.forEach(tp => {
      aoa.push([tp.code, tp.semester, getEl(tp.elemenId), tp.subelemen, tp.bab, tp.tp, tp.ayat, tp.dimensiP5, Number(tp.jp) || 0]);
    });
    const lastDataRow = 4 + list.length;
    aoa.push(["", "", "", "", "", "", "", "TOTAL JP", { f: `SUM(I5:I${lastDataRow})` }]);
    window.XLSX.utils.book_append_sheet(wb, buildSheetFromAoa(aoa, [8, 10, 24, 24, 28, 56, 22, 24, 12]), `TP Kelas ${gradeRoman}`);
  }

  function appendSheetATP(wb, state, grade, gradeRoman) {
    const list = state.tpList.filter(t => t.grade === grade).sort((a, b) => a.semester - b.semester || a.order - b.order);
    const getEl = id => (state.elemen.find(e => e.id === id) || { nama: "" }).nama;
    const aoa = [
      [`ALUR TUJUAN PEMBELAJARAN (ATP) — KELAS ${gradeRoman}`],
      [`${state.identity.sekolah || ""} | TA ${state.identity.tahunAjaran || ""}`],
      [],
      ["No", "Kode", "Smt", "Elemen", "Subelemen", "Bab & TP", "Indikator", "Dimensi P5", "Asesmen", "Sumber Belajar", "JP", "Kum. JP"]
    ];
    list.forEach((tp, idx) => {
      const r = 5 + idx;
      const kumFormula = idx === 0 ? { f: `K${r}` } : { f: `L${r - 1}+K${r}` };
      aoa.push([idx + 1, tp.code, tp.semester, getEl(tp.elemenId), tp.subelemen, `${tp.bab}\n${tp.tp}`, tp.indikator, tp.dimensiP5, tp.asesmen, tp.sumber, Number(tp.jp) || 0, kumFormula]);
    });
    window.XLSX.utils.book_append_sheet(wb, buildSheetFromAoa(aoa, [5, 8, 6, 22, 22, 48, 36, 22, 24, 26, 8, 10]), `ATP Kelas ${gradeRoman}`);
  }

  function appendSheetKKTP(wb, state, grade, gradeRoman) {
    const list = state.tpList.filter(t => t.grade === grade).sort((a, b) => a.semester - b.semester || a.order - b.order);
    const aoa = [
      [`KKTP (RUBRIK & INTERVAL) — KELAS ${gradeRoman}`],
      [`${state.identity.sekolah || ""} | TA ${state.identity.tahunAjaran || ""}`],
      [],
      ["Kode", "Smt", "Bab", "Baru Berkembang", "Layak", "Cakap (Tuntas)", "Mahir", "KKM"]
    ];
    list.forEach(tp => {
      const k = state.kktp[tp.id] || window.SIPAK_DATA.buildDefaultKktpForTp(tp);
      aoa.push([tp.code, tp.semester, tp.bab, k.rubrik.baru, k.rubrik.layak, k.rubrik.cakap, k.rubrik.mahir, k.interval.kkm]);
    });
    window.XLSX.utils.book_append_sheet(wb, buildSheetFromAoa(aoa, [8, 6, 28, 34, 34, 34, 34, 8]), `KKTP Kelas ${gradeRoman}`);
  }

  function appendSheetProta(wb, state, grade, gradeRoman) {
    const s1 = state.tpList.filter(t => t.grade === grade && t.semester === 1).sort((a, b) => a.order - b.order);
    const s2 = state.tpList.filter(t => t.grade === grade && t.semester === 2).sort((a, b) => a.order - b.order);
    const getEl = id => (state.elemen.find(e => e.id === id) || { nama: "" }).nama;
    const aoa = [
      [`PROGRAM TAHUNAN (PROTA) — KELAS ${gradeRoman}`],
      [`${state.identity.sekolah || ""} | ${state.identity.mapel || ""} | TA ${state.identity.tahunAjaran || ""}`],
      [],
      ["No", "Semester", "Kode TP", "Elemen", "Bab / Materi Pokok", "Rumusan TP", "Alokasi (JP)"]
    ];
    let r = 5;
    const s1Start = r;
    s1.forEach((tp, i) => { aoa.push([i + 1, 1, tp.code, getEl(tp.elemenId), tp.bab, tp.tp, Number(tp.jp) || 0]); r++; });
    const s1End = r - 1;
    const s1TotalRow = r;
    aoa.push(["", "", "", "", "", "SUBTOTAL SEMESTER 1", { f: `SUM(G${s1Start}:G${s1End})` }]);
    r++;
    const s2Start = r;
    s2.forEach((tp, i) => { aoa.push([s1.length + i + 1, 2, tp.code, getEl(tp.elemenId), tp.bab, tp.tp, Number(tp.jp) || 0]); r++; });
    const s2End = r - 1;
    const s2TotalRow = r;
    aoa.push(["", "", "", "", "", "SUBTOTAL SEMESTER 2", { f: `SUM(G${s2Start}:G${s2End})` }]);
    r++;
    aoa.push(["", "", "", "", "", "TOTAL PROGRAM TAHUNAN", { f: `G${s1TotalRow}+G${s2TotalRow}` }]);
    window.XLSX.utils.book_append_sheet(wb, buildSheetFromAoa(aoa, [6, 10, 10, 24, 30, 56, 14]), `Prota ${gradeRoman}`);
  }

  function appendSheetProsem(wb, state, grade, gradeRoman, sem) {
    const months = window.SIPAK_DATA.PROSEM_MONTHS[sem];
    const key = `${grade}-${sem}`;
    const weeks = state.prosemWeeks[key] || {};
    const schedule = state.prosemSchedule[key] || {};
    const list = state.tpList.filter(t => t.grade === grade && t.semester === sem).sort((a, b) => a.order - b.order);

    const weekKeys = [];
    const headerMonths = ["Kode", "Materi / TP", "Target JP", "Terisi JP"];
    const headerWeeks = ["", "", "", ""];
    months.forEach(m => {
      for (let w = 1; w <= m.weeks; w++) {
        headerMonths.push(w === 1 ? m.nama : "");
        headerWeeks.push(`M${w}`);
        weekKeys.push(`${m.key}-${w}`);
      }
    });

    const aoa = [
      [`PROGRAM SEMESTER ${sem} (${sem === 1 ? "GANJIL" : "GENAP"}) — KELAS ${gradeRoman}`],
      [`${state.identity.sekolah || ""} | TA ${state.identity.tahunAjaran || ""}`],
      [],
      headerMonths,
      headerWeeks
    ];

    const colLetter = (idx) => window.XLSX.utils.encode_col(idx);
    const firstWkCol = colLetter(4);
    const lastWkCol = colLetter(4 + weekKeys.length - 1);

    list.forEach((tp, idx) => {
      const rowNum = 6 + idx;
      const tpSched = schedule[tp.id] || {};
      const row = [tp.code, tp.bab, Number(tp.jp) || 0, { f: `SUM(${firstWkCol}${rowNum}:${lastWkCol}${rowNum})` }];
      weekKeys.forEach(wk => {
        const st = weeks[wk] || "efektif";
        if (st !== "efektif") row.push(st.toUpperCase());
        else row.push(Number(tpSched[wk]) || "");
      });
      aoa.push(row);
    });

    const lastRow = 5 + list.length;
    const totalRow = ["", "TOTAL JP PER PEKAN", { f: `SUM(C6:C${lastRow})` }, { f: `SUM(D6:D${lastRow})` }];
    weekKeys.forEach((_, wi) => {
      const c = colLetter(4 + wi);
      totalRow.push({ f: `SUM(${c}6:${c}${lastRow})` });
    });
    aoa.push(totalRow);

    const widths = [8, 32, 10, 10, ...weekKeys.map(() => 5.5)];
    window.XLSX.utils.book_append_sheet(wb, buildSheetFromAoa(aoa, widths), `Prosem ${gradeRoman} S${sem}`);
  }

  function exportRealXlsx({ state, page, grade, gradeRoman, semester, bundleAll = false, fallbackFn }) {
    if (!window.XLSX) {
      if (fallbackFn) fallbackFn();
      return { mode: "fallback-xls" };
    }
    const wb = window.XLSX.utils.book_new();
    if (bundleAll) {
      appendSheetCP(wb, state);
      appendSheetTP(wb, state, grade, gradeRoman);
      appendSheetATP(wb, state, grade, gradeRoman);
      appendSheetKKTP(wb, state, grade, gradeRoman);
      appendSheetProta(wb, state, grade, gradeRoman);
      appendSheetProsem(wb, state, grade, gradeRoman, 1);
      appendSheetProsem(wb, state, grade, gradeRoman, 2);
      const fname = `Paket-Administrasi-PAK-Kelas-${gradeRoman}.xlsx`;
      window.XLSX.writeFile(wb, fname);
      return { mode: "xlsx", filename: fname };
    }

    if (page === "cp") appendSheetCP(wb, state);
    else if (page === "tp") appendSheetTP(wb, state, grade, gradeRoman);
    else if (page === "atp") appendSheetATP(wb, state, grade, gradeRoman);
    else if (page === "kktp") appendSheetKKTP(wb, state, grade, gradeRoman);
    else if (page === "prosem") appendSheetProsem(wb, state, grade, gradeRoman, semester);
    else appendSheetProta(wb, state, grade, gradeRoman);

    const fname = `${page}-pak-kelas-${grade}.xlsx`;
    window.XLSX.writeFile(wb, fname);
    return { mode: "xlsx", filename: fname };
  }

  window.SIAP_EXPORT = {
    PAPER_SIZES,
    FONT_FAMILIES,
    getLayoutConfig,
    applyPrintLayoutCss,
    exportRealDocx,
    exportRealXlsx
  };
})();
