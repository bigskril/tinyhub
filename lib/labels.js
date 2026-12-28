// Puts shipping labels into one PDF, each with your own text on it. Works on this device only and saves nothing.
import './pdf-lib.min.js'; // pdf-lib 1.17.1, unchanged. It sets the global PDFLib

const STRIP = 16; // points kept free at the bottom of a label for the text

/** The label shrinks a little to make room, so the text can never cover a barcode or an address. */
function write(page, text, font) {
  const { x, y, width: w, height: h } = page.getCropBox(), turn = ((page.getRotation().angle % 360) + 360) % 360;
  const side = turn % 180 !== 0, wide = side ? h : w, k = ((side ? w : h) - STRIP) / (side ? w : h), midX = x + (w - w * k) / 2, midY = y + (h - h * k) / 2;
  // Where the shrunk label goes, and where the text starts, for a page that is shown turned.
  const [toX, toY, atX, atY] = { 0: [midX, y + h - h * k, x + 10, y + 5], 90: [x, midY, x + w - 5, y + 10], 180: [midX, y, x + w - 10, y + h - 5], 270: [x + w - w * k, midY, x + 5, y + h - 10] }[turn];
  page.scaleContent(k, k); page.translateContent(toX - x * k, toY - y * k);
  page.getContentStream(false); // starts after the shrunk part. Without it the text shrinks and moves with the label
  page.drawText(text, { x: atX, y: atY, size: Math.min(11, (11 * (wide - 20)) / font.widthOfTextAtSize(text, 11)), font, rotate: PDFLib.degrees(turn) });
}

/** list: [{ pdf: Blob, text }]. Returns the PDF, and the numbers of the labels that could not be read. */
export async function joinLabels(list) {
  const out = await PDFLib.PDFDocument.create(), font = await out.embedFont(PDFLib.StandardFonts.HelveticaBold), bad = [];
  for (const [n, { pdf, text }] of list.entries()) {
    try {
      const from = await PDFLib.PDFDocument.load(await pdf.arrayBuffer()), pages = await out.copyPages(from, from.getPageIndices());
      const plain = text.replace(/[^\x20-\x7e\xa0-\xff]/g, '').trim(); // the built-in font has no other letters
      for (const p of pages) { if (plain) write(p, plain, font); out.addPage(p); }
    } catch { bad.push(n); }
  }
  return { pdf: bad.length < list.length ? new Blob([await out.save()], { type: 'application/pdf' }) : null, bad };
}
