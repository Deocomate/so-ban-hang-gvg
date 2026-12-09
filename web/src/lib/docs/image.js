// Chuyển tệp PDF chứng từ thành ảnh PNG độ phân giải cao để gửi khách xem trên điện thoại.
// Vẽ lại chính tệp PDF (pdf.js) nên ảnh giống hệt PDF: mỗi trang khổ giấy là một ảnh, không nối thành ảnh dài.
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';

let pdfjsP = null;
export function loadPdfjs() {
  if (!pdfjsP) pdfjsP = import('pdfjs-dist/legacy/build/pdf.mjs').then((m) => { m.GlobalWorkerOptions.workerSrc = workerUrl; return m; });
  return pdfjsP;
}

// pdfBlob → mỗi trang một canvas; scale(số trang) chọn độ nét
export async function pdfPages(pdfBlob, scaleOf = () => 2) {
  const pdfjs = await loadPdfjs();
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(await pdfBlob.arrayBuffer()) }).promise;
  try {
    const scale = scaleOf(pdf.numPages);
    const pages = [];
    for (let n = 1; n <= pdf.numPages; n++) {
      const page = await pdf.getPage(n);
      // Trang rất dài (ảnh một trang): giảm độ nét để canvas không vượt giới hạn của trình duyệt (~32.000 px)
      const one = page.getViewport({ scale: 1 });
      const vp = page.getViewport({ scale: Math.min(scale, 30000 / one.height, 30000 / one.width) });
      const c = document.createElement('canvas'); c.width = Math.ceil(vp.width); c.height = Math.ceil(vp.height);
      c.dataset.w = one.width; c.dataset.h = one.height; // kích thước trang (pt)
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
      await page.render({ canvasContext: g, viewport: vp }).promise;
      pages.push(c);
    }
    return pages;
  } finally { pdf.destroy(); }
}

const png = (c) => new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Không tạo được ảnh'))), 'image/png'));

// items: [{ name: 'ten-tep' (không đuôi), pdf: Blob }] → tệp để lưu { name, blob }.
// Tổng cộng một trang → một ảnh .png; nhiều trang → các ảnh (ten-tep_trang-1.png …) gộp trong zipName.zip.
// scale 3 ≈ 216 dpi: A4 rộng khoảng 1785 px.
export async function imagesFile(items, zipName) {
  const files = [];
  for (const it of items) {
    const pages = await pdfPages(it.pdf, () => 3);
    for (let i = 0; i < pages.length; i++) files.push({ name: pages.length > 1 ? `${it.name}_trang-${i + 1}.png` : `${it.name}.png`, blob: await png(pages[i]) });
  }
  if (files.length === 1) return { name: `${items[0].name}.png`, blob: files[0].blob, count: 1 };
  const { makeZip } = await import('../zip.js');
  const data = await Promise.all(files.map(async (f) => ({ name: f.name, data: new Uint8Array(await f.blob.arrayBuffer()) })));
  return { name: `${zipName}.zip`, blob: await makeZip(data), count: files.length };
}
