// Builds a plain PDF that holds `text`, one line per text line, so a controlled server can serve a
// committed anúncio text as the Diário da República serves its PDFs. Helvetica with WinAnsi
// encoding covers the Portuguese letters; a character outside Latin-1 becomes «?».

const linesPerPage = 60;

function escaped(line: string) {
  const latin1 = [...line].map((char) => (char.charCodeAt(0) <= 0xff ? char : "?")).join("");

  return latin1.replaceAll("\\", "\\\\").replaceAll("(", "\\(").replaceAll(")", "\\)");
}

export function textPdf(text: string): Uint8Array {
  const lines = text.split("\n");
  const pages: string[][] = [];

  for (let start = 0; start < lines.length; start += linesPerPage)
    pages.push(lines.slice(start, start + linesPerPage));

  if (pages.length === 0) pages.push([""]);

  const objects: string[] = [];
  const font = 3;
  const firstPage = 4;
  const kids = pages.map((_, index) => `${firstPage + index * 2} 0 R`).join(" ");

  objects[1] = "<< /Type /Catalog /Pages 2 0 R >>";
  objects[2] = `<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`;
  objects[font] =
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>";

  pages.forEach((page, index) => {
    const pageObject = firstPage + index * 2;

    const content = [
      "BT",
      "/F1 9 Tf",
      "11 TL",
      "40 800 Td",
      ...page.map((line) => `(${escaped(line)}) Tj T*`),
      "ET",
    ].join("\n");

    objects[pageObject] =
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 ${font} 0 R >> >> /Contents ${pageObject + 1} 0 R >>`;
    objects[pageObject + 1] =
      `<< /Length ${Buffer.byteLength(content, "latin1")} >>\nstream\n${content}\nendstream`;
  });

  let body = "%PDF-1.4\n";
  const offsets: number[] = [];

  for (let number = 1; number < objects.length; number += 1) {
    offsets[number] = Buffer.byteLength(body, "latin1");
    body += `${number} 0 obj\n${objects[number]}\nendobj\n`;
  }

  const xref = Buffer.byteLength(body, "latin1");

  body += `xref\n0 ${objects.length}\n0000000000 65535 f \n`;

  for (let number = 1; number < objects.length; number += 1)
    body += `${String(offsets[number]).padStart(10, "0")} 00000 n \n`;

  body += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;

  return new Uint8Array(Buffer.from(body, "latin1"));
}
