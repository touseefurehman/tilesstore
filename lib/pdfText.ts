import type { TextItem } from "./invoiceText";

/** Takes the text out of a PDF in the browser (nothing is uploaded). Each page is a list of positioned pieces of text. */
export async function pdfText(file: File): Promise<TextItem[][]> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  const doc = await task.promise;
  const pages: TextItem[][] = [];
  for (let n = 1; n <= Math.min(doc.numPages, 20); n++) {
    const page = await doc.getPage(n);
    const height = page.getViewport({ scale: 1 }).height;
    const content = await page.getTextContent();
    pages.push(content.items.flatMap((i) => ("str" in i && i.str.trim() ? [{ str: i.str, x: i.transform[4], y: height - i.transform[5], w: i.width }] : [])));
  }
  await task.destroy();
  return pages;
}

/** Reads a PDF with `read`, or explains why it can't be. */
export async function readPdf<T>(file: File, read: (pages: TextItem[][]) => T): Promise<{ data?: T; error?: string }> {
  if (file.type !== "application/pdf" && !/\.pdf$/i.test(file.name)) return { error: "Only PDF files can be read automatically. For a photo or scan, type the details in below." };
  try {
    const pages = await pdfText(file);
    if (!pages.some((p) => p.length)) return { error: "This PDF is a scan or picture, so it has no text to read. Type the details in below." };
    return { data: read(pages) };
  } catch {
    return { error: "That PDF could not be opened. It may be damaged or password-protected." };
  }
}
