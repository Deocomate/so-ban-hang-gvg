// Bảng báo giá dùng chung cho mẫu in sửa được (HTML) và bản dựng sẵn (khối PDF).
// Cột phụ (quy cách, hình ảnh, khối lượng, định mức, ĐVT) không có thông tin ở dòng nào thì tự ẩn.
// Dòng tổng theo thứ tự: Tổng tiền → VAT (nếu cộng thêm) → Vận chuyển → Tổng thanh toán.
import { specText } from '../format.js';
import { fmtNum } from './model.js';

const mu = (u) => String(u || '').replace(/^m2$/i, 'm²').replace(/^m3$/i, 'm³');
const filled = (c) => !!(c && (c.h || c.image || String(c.text ?? '').trim()));

// Nhãn dòng vận chuyển: tính theo khối lượng thì ghi kèm cách tính, tự nhập tiền thì chỉ ghi "Vận chuyển"
export const shipLabel = (s, N) => (!s.manual && Number(s.qty) && Number(s.price) ? `Vận chuyển (${N(s.qty)} ${s.unit || ''} × ${N(s.price)})` : 'Vận chuyển');

// image(src) → ô ảnh theo kiểu bảng đích; filler: ô đệm sau ô gộp cột (khối PDF cần đủ số ô mỗi dòng, HTML thì không)
export function quoteGrid(q, N, { image, normWidth = 54, filler } = {}) {
  const b = q.body || { groups: [] }; const mosaic = q.template === 'mosaic'; const showNorm = !mosaic && b.show_norm;
  // Định mức ghi kèm đơn vị (vd. 42 viên/m²) để người đọc hiểu là bao nhiêu cái trên một đơn vị khối lượng
  const normText = (l) => (l.norm ? `${N(l.norm)}${l.unit ? ` ${l.unit}` : ''}${l.measure_unit ? `/${mu(l.measure_unit)}` : ''}` : '');
  const cols = [
    { h: 'STT', w: 22, keep: true, cell: (l, i) => ({ text: String(i + 1), align: 'center' }) },
    { h: 'Tên sản phẩm', w: '*', keep: true, cell: (l) => (l.note ? { text: l.name, sub: l.note } : { text: l.name }) },
    { h: 'Quy cách', w: 78, cell: (l) => ({ text: specText(l.spec) }) },
    { h: 'Hình ảnh', w: 44, cell: (l) => (l.image && /^data:image\//.test(l.image) ? image(l.image) : { text: '' }) },
    { h: 'Khối lượng', w: 46, cell: (l) => ({ text: l.measure ? `${N(l.measure)} ${mu(l.measure_unit)}` : (mosaic ? N(l.qty) : ''), align: 'center' }) },
    showNorm && { h: 'Định mức', w: normWidth, cell: (l) => ({ text: normText(l), align: 'center' }) },
    !mosaic && { h: 'Số lượng', w: 44, keep: true, cell: (l) => ({ text: N(l.qty), align: 'right' }) },
    { h: 'ĐVT', w: 26, cell: (l) => ({ text: l.unit || '', align: 'center' }) },
    { h: mosaic ? 'Giá bán' : 'Đơn giá', w: 52, keep: true, cell: (l) => ({ text: N(l.price), align: 'right' }) },
    { h: 'Thành tiền', w: 62, keep: true, cell: (l) => ({ text: N(l.amount), align: 'right' }) },
  ].filter(Boolean);
  const lines = b.groups.flatMap((g) => g.lines.map((l, i) => ({ l, i })));
  const shown = cols.filter((c) => c.keep || lines.some(({ l, i }) => filled(c.cell(l, i))));
  const n = shown.length; const pad = (k) => (filler ? Array(Math.max(0, k)).fill(filler) : []);
  const multi = b.groups.filter((g) => g.lines.length).length > 1 || b.groups[0]?.name;
  const roman = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X']; const rows = [];
  b.groups.forEach((g, gi) => {
    if (multi) {
      const sum = g.lines.reduce((s, l) => s + l.amount, 0);
      rows.push([{ text: roman[gi] || String(gi + 1), align: 'center', b: true }, { text: g.name || '', sub: g.note || undefined, colSpan: n - 2, b: true }, ...pad(n - 3), { text: N(sum), align: 'right', b: true }]);
    }
    g.lines.forEach((l, i) => rows.push(shown.map((c) => c.cell(l, i))));
  });
  const total = (label, val, bold) => [{ text: label, colSpan: n - 1, align: 'right', b: bold }, ...pad(n - 2), { text: N(val), align: 'right', b: bold }];
  rows.push(total('Tổng tiền', b.goods, true));
  if (b.vat_mode === 'them') rows.push(total(`VAT ${fmtNum(b.vat_rate)}%`, b.vat));
  if (b.ship?.amount) rows.push(total(shipLabel(b.ship, N), b.ship.amount));
  rows.push(total('Tổng thanh toán', b.total, true));
  return { head: shown.map((c) => c.h), widths: shown.map((c) => c.w), rows };
}
