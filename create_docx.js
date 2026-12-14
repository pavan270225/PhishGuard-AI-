const { Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, WidthType, BorderStyle, AlignmentType, HeadingLevel, PageOrientation } = require('docx');
const fs = require('fs');

const doc = new Document({
  sections: [{
    properties: {
      page: {
        size: { orientation: PageOrientation.PORTRAIT },
        margin: { top: 1440, bottom: 1440, left: 1440, right: 1440 }
      }
    },
    children: [
      new Paragraph({
        heading: HeadingLevel.TITLE,
        alignment: AlignmentType.CENTER,
        spacing: { after: 240 },
        children: [new TextRun({ text: "MCA Project Phase 1", bold: true, size: 32, font: "Arial" })]
      }),
      new Paragraph({
        heading: HeadingLevel.HEADING_1,
        alignment: AlignmentType.CENTER,
        spacing: { after: 240 },
        children: [new TextRun({ text: "Literature Review Format", bold: true, size: 28, font: "Arial" })]
      }),
      new Paragraph({ spacing: { after: 120 }, children: [new TextRun({ text: "", size: 24 })] }),
      new Paragraph({
        children: [
          new TextRun({ text: "Project Domain:", bold: true, size: 24, font: "Arial" }),
          new TextRun({ text: "  ", size: 24 }),
          new TextRun({ text: "________________________________________", size: 24 })
        ]
      }),
      new Paragraph({
        children: [
          new TextRun({ text: "Problem Statement:", bold: true, size: 24, font: "Arial" }),
          new TextRun({ text: "  ", size: 24 }),
          new TextRun({ text: "________________________________________", size: 24 })
        ]
      }),
      new Paragraph({
        children: [
          new TextRun({ text: "Literature Survey:", bold: true, size: 24, font: "Arial" }),
          new TextRun({ text: "  ", size: 24 }),
          new TextRun({ text: "________________________________________", size: 24 })
        ]
      }),
      new Paragraph({ spacing: { after: 120 }, children: [new TextRun({ text: "", size: 24 })] }),
      new Paragraph({
        children: [
          new TextRun({ text: "Student Name:", bold: true, size: 24, font: "Arial" }),
          new TextRun({ text: "  Sai Likitha  ", size: 24, underline: {} }),
          new TextRun({ text: "Guide Name:", bold: true, size: 24, font: "Arial" }),
          new TextRun({ text: "  Yashwanth Kumar  ", size: 24, underline: {} })
        ]
      }),
      new Paragraph({ spacing: { after: 120 }, children: [new TextRun({ text: "", size: 24 })] }),
      new Table({
        width: { size: 10000, type: WidthType.PERCENTAGE },
        columnWidths: [800, 1800, 2200, 2200, 3000],
        borders: {
          top: { style: BorderStyle.SINGLE, size: 1 },
          bottom: { style: BorderStyle.SINGLE, size: 1 },
          left: { style: BorderStyle.SINGLE, size: 1 },
          right: { style: BorderStyle.SINGLE, size: 1 },
          insideHorizontal: { style: BorderStyle.SINGLE, size: 1 },
          insideVertical: { style: BorderStyle.SINGLE, size: 1 }
        },
        rows: [
          new TableRow({
            tableHeader: true,
            children: [
              new TableCell({ width: { size: 800, type: WidthType.DXA }, children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: "Sl_no", bold: true, size: 20 })] })] }),
              new TableCell({ width: { size: 1800, type: WidthType.DXA }, children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: "Author Name", bold: true, size: 20 })] })] }),
              new TableCell({ width: { size: 2200, type: WidthType.DXA }, children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: "Paper Title with Year of Publication", bold: true, size: 20 })] })] }),
              new TableCell({ width: { size: 2200, type: WidthType.DXA }, children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: "Methodology / Technology used along with its purpose", bold: true, size: 20 })] })] }),
              new TableCell({ width: { size: 3000, type: WidthType.DXA }, children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: "Remarks on Pros and Cons of the paper", bold: true, size: 20 })] })] })
            ]
          }),
          ...Array.from({ length: 15 }, (_, i) => new TableRow({
            children: [
              new TableCell({ width: { size: 800, type: WidthType.DXA }, children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: String(i + 1), size: 20 })] })] }),
              new TableCell({ width: { size: 1800, type: WidthType.DXA }, children: [new Paragraph({ children: [new TextRun({ text: "", size: 20 })] })] }),
              new TableCell({ width: { size: 2200, type: WidthType.DXA }, children: [new Paragraph({ children: [new TextRun({ text: "", size: 20 })] })] }),
              new TableCell({ width: { size: 2200, type: WidthType.DXA }, children: [new Paragraph({ children: [new TextRun({ text: "", size: 20 })] })] }),
              new TableCell({ width: { size: 3000, type: WidthType.DXA }, children: [new Paragraph({ children: [new TextRun({ text: "", size: 20 })] })] })
            ]
          }))
        ]
      }),
      new Paragraph({ spacing: { before: 240, after: 120 }, children: [new TextRun({ text: "", size: 24 })] }),
      new Paragraph({
        children: [
          new TextRun({ text: "Overall Findings on the Research Gap from the Literature Survey:", bold: true, size: 24, font: "Arial" }),
          new TextRun({ text: "  ", size: 24 }),
          new TextRun({ text: "________________________________________", size: 24 })
        ]
      }),
      new Paragraph({ children: [new TextRun({ text: "________________________________________________________________________________", size: 24 })] }),
      new Paragraph({ children: [new TextRun({ text: "________________________________________________________________________________", size: 24 })] }),
      new Paragraph({ children: [new TextRun({ text: "________________________________________________________________________________", size: 24 })] }),
      new Paragraph({ spacing: { before: 240, after: 120 }, children: [new TextRun({ text: "", size: 24 })] }),
      new Paragraph({
        children: [
          new TextRun({ text: "Student Signature:", bold: true, size: 24, font: "Arial" }),
          new TextRun({ text: "  ", size: 24 }),
          new TextRun({ text: "______________________________", size: 24 })
        ]
      }),
      new Paragraph({
        children: [
          new TextRun({ text: "Guide Signature:", bold: true, size: 24, font: "Arial" }),
          new TextRun({ text: "  ", size: 24 }),
          new TextRun({ text: "______________________________", size: 24 })
        ]
      })
    ]
  }]
});

Packer.toBuffer(doc).then((buffer) => {
  fs.writeFileSync('/tmp/Literature_Review_Sai_Likitha.docx', buffer);
  console.log('Document created successfully!');
});
