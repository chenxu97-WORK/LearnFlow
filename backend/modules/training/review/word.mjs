import { Document, HeadingLevel, Packer, Paragraph, TextRun } from "docx";

export function wordWorkbook({ name, paragraphs }) {
  const headings = [undefined, HeadingLevel.TITLE, HeadingLevel.HEADING_1, HeadingLevel.HEADING_2];
  const children = paragraphs.map(({ text, level, newPage }) => new Paragraph({
    heading: headings[level],
    pageBreakBefore: Boolean(newPage),
    keepNext: Boolean(level),
    spacing: { before: level ? 160 : 0, after: level ? 100 : 70 },
    children: text.split(/\r\n|\r|\n/).map((line, i) => new TextRun({
      text: line, break: i ? 1 : 0, size: level ? [0, 40, 32, 24][level] : 22,
      bold: Boolean(level), color: level === 1 ? "171717" : level ? "25476A" : "242424",
    })),
  }));
  return Packer.toBuffer(new Document({
    title: name + " 错题与不确定题复习册",
    styles: { default: { document: { run: { font: { ascii: "Calibri", eastAsia: "等线" }, size: 22 } } } },
    sections: [{ properties: { page: {
      size: { width: 11906, height: 16838 },
      margin: { top: 1200, bottom: 1200, left: 1380, right: 1380 },
    } }, children }],
  }));
}
