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

  async function exportModulPptx(tp, modul, state) {
    if (!window.PptxGenJS) {
      return {
        ok: false,
        message: "Pustaka PptxGenJS belum termuat (pastikan terhubung ke internet lalu muat ulang halaman)."
      };
    }

    const id = (state && state.identity) || {};
    const m = modul || {};
    const gradeRoman = tp.grade === 7 ? "VII" : tp.grade === 8 ? "VIII" : "IX";
    const slidesSource = (Array.isArray(m.pptSlides) && m.pptSlides.length > 0)
      ? m.pptSlides
      : (window.SIAP_MODUL && window.SIAP_MODUL.buildDefaultSlidesForTp
        ? window.SIAP_MODUL.buildDefaultSlidesForTp(tp, m, state)
        : []);
    const videos = Array.isArray(m.videos) ? m.videos : [];
    const safeUrl = (u) => /^https?:\/\/[^\s<>"']+$/i.test(String(u || "").trim()) ? String(u).trim() : "";

    const pptx = new window.PptxGenJS();
    pptx.layout = "LAYOUT_16x9";
    pptx.author = id.namaGuru || "SIAP-PAK-SMP";
    pptx.company = id.sekolah || "SIAP-PAK-SMP";
    pptx.subject = `${id.mapel || "PAK-BP"} — ${tp.bab}`;
    pptx.title = m.pptTitle || `${tp.code} — ${tp.bab}`;

    const NAVY = "1B365D";
    const NAVY_DARK = "122540";
    const GOLD = "D4A437";
    const CREAM = "FAF9F5";
    const INK = "1E293B";
    const MUTED = "64748B";
    const SOFT_BLUE = "EBF1F8";

    // Slide 1: Cover
    const cover = pptx.addSlide();
    cover.background = { color: NAVY };
    cover.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: 0.22, h: 5.625, fill: { color: GOLD } });
    cover.addShape(pptx.ShapeType.rect, { x: 0, y: 4.88, w: 10, h: 0.745, fill: { color: NAVY_DARK } });
    cover.addText((id.sekolah || "SIAP-PAK-SMP").toUpperCase(), {
      x: 0.75, y: 0.6, w: 8.6, h: 0.35, fontSize: 12, bold: true, color: "F3D27D", fontFace: "Calibri"
    });
    cover.addText(m.pptTitle || tp.bab, {
      x: 0.75, y: 1.35, w: 8.6, h: 1.65, fontSize: 30, bold: true, color: "FFFFFF", fontFace: "Georgia", valign: "middle"
    });
    cover.addText(`${id.mapel || "Pendidikan Agama Kristen dan Budi Pekerti"}\nKelas ${gradeRoman} / Fase D • Semester ${tp.semester} • TP ${tp.code} • ${tp.jp} JP`, {
      x: 0.75, y: 3.15, w: 8.6, h: 0.9, fontSize: 14.5, color: "DCE6F4", fontFace: "Calibri", lineSpacingMultiple: 1.3
    });
    if (tp.ayat) {
      cover.addText(`Ayat Rujukan: ${tp.ayat}`, {
        x: 0.75, y: 4.18, w: 6.5, h: 0.4, fontSize: 13, italic: true, bold: true, color: "F3D27D", fontFace: "Calibri"
      });
    }
    cover.addText(`Guru: ${id.namaGuru || "-"}   |   TA ${id.tahunAjaran || "2026/2027"}`, {
      x: 0.75, y: 5.08, w: 8.6, h: 0.35, fontSize: 11.5, color: "CBD5E1", fontFace: "Calibri"
    });

    // Content Slides
    for (let i = 0; i < slidesSource.length; i++) {
      const s = slidesSource[i];
      const slide = pptx.addSlide();
      slide.background = { color: CREAM };
      slide.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: 10, h: 0.85, fill: { color: NAVY } });
      slide.addShape(pptx.ShapeType.rect, { x: 0, y: 0.85, w: 10, h: 0.06, fill: { color: GOLD } });
      slide.addText(s.title || `Slide ${i + 1}`, {
        x: 0.55, y: 0.16, w: 8.3, h: 0.52, fontSize: 20, bold: true, color: "FFFFFF", fontFace: "Georgia", valign: "middle"
      });
      slide.addText(`${i + 2}`, {
        x: 9.0, y: 0.24, w: 0.6, h: 0.35, fontSize: 12, bold: true, color: "F3D27D", align: "right", fontFace: "Calibri"
      });

      const imgSrc = String(s.imageUrl || "").trim();
      const isDataImg = /^data:image\/(png|jpeg|jpg|webp);base64,/i.test(imgSrc);
      const isHttpImg = !!safeUrl(imgSrc);
      const hasImg = isDataImg || isHttpImg;

      const bodyW = hasImg ? 5.35 : 8.9;
      const lines = String(s.bullets || "")
        .split(/\r?\n/)
        .map(l => l.replace(/^[•\-*]\s*/, "").trim())
        .filter(Boolean);

      if (lines.length > 0) {
        const textItems = lines.map(line => ({
          text: line,
          options: { bullet: true, breakLine: true, fontSize: 15, color: INK, fontFace: "Calibri", paraSpaceAfter: 8 }
        }));
        slide.addText(textItems, {
          x: 0.6, y: 1.18, w: bodyW, h: 3.35, valign: "top", lineSpacingMultiple: 1.2
        });
      }

      if (hasImg) {
        let imgAdded = false;
        if (isDataImg) {
          try {
            slide.addImage({ data: imgSrc, x: 6.18, y: 1.2, w: 3.25, h: 2.95, sizing: { type: "contain", w: 3.25, h: 2.95 } });
            imgAdded = true;
          } catch (e) {}
        }
        if (!imgAdded && isHttpImg) {
          slide.addShape(pptx.ShapeType.roundRect, { x: 6.18, y: 1.25, w: 3.25, h: 2.35, fill: { color: SOFT_BLUE }, line: { color: "C7D6EA", pt: 1 } });
          slide.addText("Ilustrasi / Gambar Materi\n(Klik tautan di bawah untuk membuka)", {
            x: 6.32, y: 1.75, w: 2.97, h: 1.0, fontSize: 11.5, color: NAVY, align: "center", valign: "middle", fontFace: "Calibri"
          });
          slide.addText("Buka Gambar", {
            x: 6.5, y: 2.85, w: 2.6, h: 0.4, fontSize: 11.5, bold: true, color: "1D4ED8", align: "center", underline: true,
            hyperlink: { url: imgSrc, tooltip: imgSrc }
          });
        }
      }

      const vidLink = safeUrl(s.videoUrl);
      if (vidLink) {
        slide.addShape(pptx.ShapeType.roundRect, { x: 0.6, y: 4.66, w: 8.85, h: 0.44, fill: { color: SOFT_BLUE }, line: { color: "C7D6EA", pt: 0.75 } });
        slide.addText([
          { text: "Video Terkait: ", options: { bold: true, color: NAVY } },
          { text: vidLink, options: { color: "1D4ED8", underline: true, hyperlink: { url: vidLink, tooltip: "Buka video pembelajaran" } } }
        ], { x: 0.78, y: 4.71, w: 8.5, h: 0.34, fontSize: 10.5, fontFace: "Calibri", valign: "middle" });
      }

      slide.addText(`${tp.code} • ${tp.bab} — ${id.sekolah || "SIAP-PAK-SMP"}`, {
        x: 0.55, y: 5.22, w: 8.9, h: 0.28, fontSize: 9, color: MUTED, fontFace: "Calibri"
      });
    }

    // Closing Slide: Video References & External PPT Link
    const endSlide = pptx.addSlide();
    endSlide.background = { color: NAVY };
    endSlide.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: 0.22, h: 5.625, fill: { color: GOLD } });
    endSlide.addText("Sumber Video & Tindak Lanjut", {
      x: 0.75, y: 0.6, w: 8.6, h: 0.6, fontSize: 26, bold: true, color: "FFFFFF", fontFace: "Georgia"
    });
    const refItems = [];
    if (safeUrl(m.pptLink)) {
      refItems.push({ text: "Presentasi Eksternal (Canva/Slides/Drive): ", options: { bold: true, color: "F3D27D", fontSize: 13 } });
      refItems.push({ text: safeUrl(m.pptLink), options: { color: "93C5FD", underline: true, fontSize: 12, breakLine: true, hyperlink: { url: safeUrl(m.pptLink) } } });
    }
    videos.forEach((v, idx) => {
      const vu = safeUrl(v.url);
      if (!vu) return;
      refItems.push({ text: `Video ${idx + 1}: ${v.title || "Video Pembelajaran"} — `, options: { bold: true, color: "FFFFFF", fontSize: 12.5 } });
      refItems.push({ text: vu, options: { color: "93C5FD", underline: true, fontSize: 11, breakLine: true, hyperlink: { url: vu } } });
    });
    if (refItems.length === 0) {
      refItems.push({ text: "Terima kasih telah mengikuti pembelajaran hari ini.\nTerus praktikkan nilai iman Kristen dalam kehidupan sehari-hari.", options: { color: "DCE6F4", fontSize: 16 } });
    }
    endSlide.addText(refItems, { x: 0.75, y: 1.45, w: 8.6, h: 3.1, valign: "top", lineSpacingMultiple: 1.45, fontFace: "Calibri" });
    endSlide.addText(m.pptNotes ? `Catatan Guru: ${m.pptNotes}` : `Disusun dengan SIAP-PAK-SMP • ${id.namaGuru || ""}`, {
      x: 0.75, y: 4.82, w: 8.6, h: 0.45, fontSize: 10.5, color: "CBD5E1", fontFace: "Calibri"
    });

    const slugCode = String(tp.code || "modul").replace(/[^a-zA-Z0-9_-]/g, "-").toLowerCase();
    const fname = `ppt-${slugCode}-kelas-${tp.grade}.pptx`;
    await pptx.writeFile({ fileName: fname });
    return { ok: true, filename: fname };
  }

  window.SIAP_EXPORT = {
    PAPER_SIZES,
    FONT_FAMILIES,
    getLayoutConfig,
    applyPrintLayoutCss,
    exportRealDocx,
    exportRealXlsx,
    exportModulPptx
  };
})();
