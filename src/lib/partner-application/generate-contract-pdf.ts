import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createConverter } from "@deepseek-ai/libreoffice-kit";

import JSZip from "jszip";

async function fitCoverForPdf(docx: Buffer) {
  const archive = await JSZip.loadAsync(docx);
  const part = "word/document.xml";
  const xml = await archive.file(part)!.async("string");
  const pageBreak = xml.indexOf('<w:br w:type="page"');
  if (pageBreak < 0) return docx;
  // The two contracting parties must share a single centered cover line.
  // Use a conservative glyph-width budget within the template's page margins.
  // Only this paragraph is resized; the title, dates and body stay unchanged.
  const fitPartyLine = (paragraph: string) => {
    const visible = [...paragraph.matchAll(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>/g)]
      .map(match => match[1]).join("")
      .replace(/&amp;|&lt;|&gt;|&quot;|&apos;/g, "X");
    if (!/오케스트로\s*주식회사\s+\S/.test(visible)) return paragraph;
    const units = [...visible.trim()].reduce((sum, char) =>
      sum + (/\s/u.test(char) ? 0.42 : /^[\x20-\x7e]$/.test(char) ? 0.8 : 1.08), 0);
    // A4 template text width is about 487 pt; 420 pt leaves a safety margin.
    const halfPoints = Math.max(2, Math.min(52, Math.floor(840 / Math.max(units, 1))));
    return paragraph.replace(/<w:sz(?:Cs)?\b[^>]*\/>/g, tag =>
      tag.replace(/w:val="\d+"/, `w:val="${halfPoints}"`));
  };
  // Word's empty cover spacer paragraphs expand with the PDF renderer's font metrics.
  const cover = xml.slice(0, pageBreak).replace(/<w:p\b[^>]*>[\s\S]*?<\/w:p>/g, paragraph => {
    const fitted = fitPartyLine(paragraph);
    if (fitted !== paragraph) return fitted;
    const spacerStyle = /<w:pStyle w:val="a0"\s*\/>/;
    if (!spacerStyle.test(paragraph) ||
        /<w:(?:r|t|drawing|pict|br|sectPr)\b/.test(paragraph)) return paragraph;
    return paragraph.replace(spacerStyle,
      '<w:pStyle w:val="a0"/><w:spacing w:before="0" w:after="0" w:line="80" w:lineRule="exact"/>');
  });
  archive.file(part, cover + xml.slice(pageBreak));
  return archive.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}

export async function renderPartnerContractPdf(docx: Buffer) {
  const directory = await mkdtemp(path.join(tmpdir(), "partner-contract-"));
  try {
    const inputPath = path.join(directory, "contract.docx");
    const outputPath = path.join(directory, "contract.pdf");
    await writeFile(inputPath, await fitCoverForPdf(docx));
    const converter = await createConverter({
      timeoutMs: 90_000,
      fontDirectories: [path.join(process.cwd(), "node_modules/pretendard/dist/public/static"), path.join(process.cwd(), "assets/fonts")]
    });
    try {
      await converter.render({ inputPath, outputPath });
      return await readFile(outputPath);
    } finally {
      await converter.dispose();
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
