// Text from a transcript PDF, read in the browser with pdf.js. The file never
// leaves the page; only its text is used.

let pdfjsPromise = null;

async function loadPdfjs() {
  if (!pdfjsPromise) {
    // The worker code runs on the page itself (pdf.js picks it up from
    // globalThis.pdfjsWorker), which keeps the single-file build smaller than
    // an inlined worker. A transcript is a page or two, so this is quick.
    pdfjsPromise = Promise.all([
      import('pdfjs-dist/legacy/build/pdf.min.mjs'),
      import('pdfjs-dist/legacy/build/pdf.worker.min.mjs'),
    ]).then(([pdfjs, worker]) => {
      globalThis.pdfjsWorker = worker;
      return pdfjs;
    });
  }
  return pdfjsPromise;
}

// Group positioned text runs into lines, top to bottom, left to right. A wide
// gap between runs becomes two spaces so columns stay apart.
function itemsToLines(items) {
  const runs = items
    .filter((it) => it.str && it.str.trim())
    .map((it) => ({
      x: it.transform[4],
      y: it.transform[5],
      w: it.width || 0,
      h: Math.abs(it.transform[3]) || it.height || 10,
      str: it.str,
    }));
  runs.sort((a, b) => (b.y - a.y) || (a.x - b.x));
  const lines = [];
  for (const r of runs) {
    const line = lines.find((l) => Math.abs(l.y - r.y) <= Math.max(2, Math.min(l.h, r.h) * 0.45));
    if (line) line.runs.push(r);
    else lines.push({ y: r.y, h: r.h, runs: [r] });
  }
  lines.sort((a, b) => b.y - a.y);
  return lines.map((l) => {
    l.runs.sort((a, b) => a.x - b.x);
    let out = '';
    let end = null;
    for (const r of l.runs) {
      if (end != null) {
        const gap = r.x - end;
        if (gap > r.h * 1.5) out += '  ';
        else if (gap > r.h * 0.15 && !out.endsWith(' ') && !r.str.startsWith(' ')) out += ' ';
      }
      out += r.str;
      end = r.x + r.w;
    }
    return out;
  });
}

// Some transcripts print two columns per page. When almost nothing crosses the
// middle of the page and both halves list courses, read the left column first.
function splitColumns(items, width) {
  const mid = width / 2;
  const text = items.filter((it) => it.str && it.str.trim());
  if (text.length < 20) return [text];
  const crossing = text.filter((it) => it.transform[4] < mid - 4 && it.transform[4] + (it.width || 0) > mid + 4);
  const left = text.filter((it) => it.transform[4] + (it.width || 0) <= mid + 4);
  const right = text.filter((it) => it.transform[4] >= mid - 4 && !left.includes(it));
  // A one-column table also leaves the middle empty (titles left, grades
  // right), so both halves must start rows with course codes.
  const codes = (list) => list.filter((it) => /^\s*[A-Z]{2,5}\s?-?\s?\d{3}/.test(it.str)).length;
  const twoCol = crossing.length / text.length < 0.03
    && left.length > text.length * 0.25 && right.length > text.length * 0.25
    && codes(left) >= 3 && codes(right) >= 3;
  return twoCol ? [left, right] : [text];
}

export async function pdfToText(file) {
  const pdfjs = await loadPdfjs();
  const data = new Uint8Array(await file.arrayBuffer());
  const task = pdfjs.getDocument({ data, isEvalSupported: false });
  const doc = await task.promise;
  const out = [];
  try {
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      const { width } = page.getViewport({ scale: 1 });
      const content = await page.getTextContent();
      for (const col of splitColumns(content.items, width)) out.push(...itemsToLines(col));
    }
  } finally {
    await task.destroy();
  }
  return out.join('\n');
}
