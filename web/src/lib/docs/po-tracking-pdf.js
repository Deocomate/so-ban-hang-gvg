// Tệp PDF "Đơn đặt hàng xưởng": bảng như bảng tính theo dõi đơn (Tên KH · sản phẩm · SL đặt · đã giao theo từng ngày · còn SX · ngày trả)
// thêm cảnh báo hạn giao và thanh tiến độ giao cho từng dòng hàng.
import { qty, dmy } from '../format.js';
import { trackOf, pctText, TRACK_RANK, SOON_DAYS } from '../po-tracking.js';
import { pdfFromDef } from './pdf.js';
import { DEFAULT_BASE } from './model.js';

// Nâng mọi cỡ chữ nhỏ hơn `base` lên bằng `base` trong định nghĩa pdfmake
function floorSizes(node, base) {
  if (Array.isArray(node)) return node.map((n) => floorSizes(n, base));
  if (!node || typeof node !== 'object' || node.canvas) return node;
  const out = {};
  for (const [k, v] of Object.entries(node)) out[k] = k === 'fontSize' ? Math.max(v, base) : typeof v === 'object' && k !== 'layout' ? floorSizes(v, base) : v;
  return out;
}
// Nhân mọi cỡ chữ với hệ số k (tùy chọn "Cỡ chữ tổng thể" lúc xuất)
function scaleSizes(node, k) {
  if (k === 1) return node;
  if (Array.isArray(node)) return node.map((n) => scaleSizes(n, k));
  if (!node || typeof node !== 'object' || node.canvas) return node;
  const out = {};
  for (const [key, v] of Object.entries(node)) out[key] = key === 'fontSize' ? Math.round(v * k * 10) / 10 : typeof v === 'object' && key !== 'layout' ? scaleSizes(v, k) : v;
  return out;
}

// Màu theo trạng thái hạn giao: nền nhóm dòng · thanh tiến độ (chữ để đen; chỉ cột Còn SX và ngày đặt / giao màu đỏ)
const C = {
  late: { fill: '#fde4e1', ink: '#c0392b', bar: '#d64532' },
  soon: { fill: '#fff3d6', ink: '#a86300', bar: '#e09a12' },
  ok: { fill: null, ink: '#1f5fa8', bar: '#2f74c8' },
  nodate: { fill: null, ink: '#555555', bar: '#7a8794' },
  done: { fill: '#e2efda', ink: '#2e7d32', bar: '#3c9a40' },
};
const RED = '#d0021b';
const LINE = '#000000';
const MAX_DATES = 5; // giao quá 5 lần thì gộp các lần đầu vào cột "Trước đó"

function bar(p, w, color, h) {
  const fillW = Math.max(0, Math.min(p, 1)) * w;
  const shapes = [{ type: 'rect', x: 0, y: 0, w, h, r: h / 2, color: '#e3e3e3' }];
  if (fillW > 0) shapes.push({ type: 'rect', x: 0, y: 0, w: Math.max(fillW, h), h, r: h / 2, color });
  return { canvas: shapes, width: w };
}
// Thanh + số % căn giữa ô (hai cột đệm co giãn hai bên)
const barWithPct = (p, w, color) => ({ columns: [{ text: '', width: '*' }, bar(p, w, color, 5), { text: pctText(p), width: 'auto', fontSize: 8.5, bold: true, margin: [4, -1.5, 0, 0] }, { text: '', width: '*' }], columnGap: 0 });

const unitOf = (l) => l.unit || '';
const dm = (iso) => `${Number(iso.slice(8, 10))}/${Number(iso.slice(5, 7))}`; // 22/9 như bảng tính
const legend = () => ({
  columns: [['late', 'Quá hạn'], ['soon', `Sắp đến hạn (≤ ${SOON_DAYS} ngày)`], ['ok', 'Còn hạn'], ['done', 'Đã giao đủ']].map(([k, label]) => ({
    width: 'auto', columns: [{ canvas: [{ type: 'rect', x: 0, y: 1, w: 9, h: 9, color: C[k].fill || '#ffffff', lineColor: C[k].bar, lineWidth: 1 }], width: 13 }, { text: label, fontSize: 8.5, width: 'auto' }], margin: [0, 0, 16, 0],
  })),
  margin: [0, 6, 0, 8],
});

// Ô "Ngày trả dự kiến" của một đơn
function dueCell(o, t, rs) {
  const col = C[t.key] || C.nodate;
  const stack = [
    { text: [{ text: 'Đặt: ', bold: true }, dmy(o.order_date)], color: RED, fontSize: 9.5 },
    { text: [{ text: 'Giao: ', bold: true }, { text: o.expected_date ? dmy(o.expected_date) : 'chưa hẹn', bold: true }], color: RED, fontSize: 9.5, margin: [0, 2, 0, 4] },
    { text: t.label, bold: true, fontSize: 10 },
  ];
  if (t.open && t.behind && t.key !== 'late') stack.push({ text: 'Chậm so với kế hoạch', fontSize: 8.5, bold: true });
  if (t.open && t.perDay) stack.push({ text: `Cần giao ~${qty(t.perDay)}/ngày để kịp hạn`, fontSize: 8.5, margin: [0, 2, 0, 0] });
  if (t.open && t.key === 'late') stack.push({ text: `Còn ${qty(t.left)} chưa giao`, fontSize: 8.5, margin: [0, 2, 0, 0] });
  return { stack, rowSpan: rs, alignment: 'center', fillColor: col.fill || undefined, margin: [0, 1, 0, 1] };
}

// Số đã giao theo ngày cho từng dòng đơn: { cols: [{ label, dates }], val(lineId, col) }; quá MAX_DATES ngày thì cột đầu là "Trước đó".
// entries: [{ date, lineId, qty }] lấy từ phiếu nhập của NCC hoặc phiếu giao cho khách (tùy dòng nào giao nhiều hơn)
function deliveriesOf(entries) {
  const by = {}; // ngày → po_line_id → số lượng
  for (const e of entries) { by[e.date] ||= {}; by[e.date][e.lineId] = (by[e.date][e.lineId] || 0) + e.qty; }
  const all = Object.keys(by).sort();
  const cut = all.length > MAX_DATES ? all.length - (MAX_DATES - 1) : 0;
  const cols = cut ? [{ label: 'Trước đó', dates: all.slice(0, cut) }, ...all.slice(cut).map((d) => ({ label: dm(d), dates: [d] }))] : all.map((d) => ({ label: dm(d), dates: [d] }));
  return { cols, val: (lineId, c) => c.dates.reduce((s, d) => s + (by[d][lineId] || 0), 0) };
}
// Đã giao của một dòng đặt: số lớn hơn giữa đã nhận từ NCC và đã xuất cho khách của dòng đơn bán giữ hàng này
// (xưởng giao thẳng cho khách thì chỉ ghi giao ở đơn bán); còn SX = số đặt − đã giao
const sentOf = (l) => Math.max(Number(l.received_qty) || 0, Number(l.so_delivered_qty) || 0);
const leftOf = (l) => Math.max(l.open_qty ?? (l.eff_qty - sentOf(l)), 0);
const byCustomer = (l) => (Number(l.so_delivered_qty) || 0) > (Number(l.received_qty) || 0);

// Khóa lưu độ rộng cột đã kéo (opts.cols của tùy chọn xuất) theo hướng giấy
export const poColsKey = (orient) => `po_tracking:${orient === 'portrait' ? 'portrait' : 'landscape'}`;
// opts: { orient: '' | 'portrait' | 'landscape' (mặc định ngang), scale: hệ số cỡ chữ, cols: độ rộng cột đã kéo }
// Trả về { blob, geo }: geo là vị trí bảng chính (pt) để kéo đường kẻ cột trên bản xem trước
export async function poTrackingPdf({ supplier, orders, lines, receipts = [], deliveries = [], today, opts = {} }) {
  const orient = opts.orient === 'portrait' ? 'portrait' : 'landscape';
  const scale = Number(opts.scale) || 1;
  const byPo = {}; const rcByPo = {};
  for (const l of lines) (byPo[l.po_id] ||= []).push(l);
  // Tiến độ đơn tính lại theo từng dòng: phần đã xuất cho khách cũng tính là đã giao
  const list = orders.map((o) => {
    const ls = byPo[o.id] || [];
    if (!ls.length) return { ...o, t: o.t || trackOf(o, today) };
    const got = ls.reduce((s, l) => s + Math.min(sentOf(l), l.eff_qty), 0); const left = ls.reduce((s, l) => s + leftOf(l), 0);
    return { ...o, t: trackOf({ ...o, received_qty: got, remaining_qty: left }, today) };
  }).sort((a, b) => TRACK_RANK[a.t.key] - TRACK_RANK[b.t.key] || String(a.expected_date || '9').localeCompare(String(b.expected_date || '9')));
  // Ngày giao từng dòng: dòng đã xuất cho khách nhiều hơn số nhận từ NCC thì theo các phiếu giao khách, không thì theo phiếu nhập
  const lineById = Object.fromEntries(lines.map((l) => [l.id, l]));
  const bySoLine = {}; for (const l of lines) if (l.sales_order_line_id && byCustomer(l)) bySoLine[l.sales_order_line_id] = l;
  for (const r of receipts) {
    if (r.cancelled_at) continue;
    const rl = typeof r.lines === 'string' ? JSON.parse(r.lines || '[]') : r.lines || [];
    for (const x of rl) {
      const l = x && lineById[x.po_line_id];
      if (l && !byCustomer(l)) (rcByPo[l.po_id] ||= []).push({ date: String(r.receipt_date).slice(0, 10), lineId: l.id, qty: Number(x.qty) || 0 });
    }
  }
  for (const d of deliveries) {
    const l = bySoLine[d.order_line_id]; const n = (Number(d.qty) || 0) - (Number(d.returned_qty) || 0);
    if (l && n > 0) (rcByPo[l.po_id] ||= []).push({ date: String(d.delivery_date).slice(0, 10), lineId: l.id, qty: n });
  }
  const [yy, mm] = today.split('-');

  const content = [
    { text: `ĐƠN ĐẶT HÀNG XƯỞNG ${yy} - THÁNG ${Number(mm)}`, fontSize: 22, bold: true, alignment: 'center' },
    { text: [{ text: 'Xưởng / NCC: ', color: '#555555' }, { text: supplier.name, bold: true }, supplier.phone ? `  ·  ${supplier.phone}` : '', { text: `   ·   Cập nhật ngày ${dmy(today)}`, color: '#555555' }], alignment: 'center', fontSize: 10.5, margin: [0, 3, 0, 6] },
  ];

  // ---------- Cần chú ý: đơn quá hạn / sắp hạn / đang chậm ----------
  const watch = list.filter((o) => o.t.key === 'late' || o.t.key === 'soon' || (o.t.open && o.t.behind));
  if (watch.length) {
    content.push({ text: 'CẦN CHÚ Ý', bold: true, fontSize: 11, margin: [0, 4, 0, 3] });
    content.push({
      ul: watch.map((o) => {
        const who = o.sales_customer_name ? `${o.sales_customer_name} (${o.code})` : o.code;
        return { text: [
          { text: who, bold: true }, ': ',
          { text: o.t.key === 'ok' ? 'chậm so với kế hoạch' : o.t.label.toLowerCase(), bold: true },
          ` — hạn giao ${dmy(o.expected_date)}, mới giao ${pctText(o.t.pct)} (${qty(o.t.got)}/${qty(o.t.eff)}), còn ${qty(o.t.left)} chưa giao`,
          o.t.perDay ? `, cần ~${qty(o.t.perDay)}/ngày` : '',
        ], fontSize: 9.5, margin: [0, 1, 0, 1] };
      }),
    });
  }
  content.push(legend());

  // ---------- Bảng chi tiết ----------
  // Mỗi đơn là MỘT dòng của bảng chính, trong đó là bảng con (gộp ô Tên KH / Ngày trả theo số dòng hàng)
  // → đơn không bị cắt đôi khi sang trang, tiêu đề cột lặp lại mỗi trang. Bảng chính không có lề trong; bảng con lề PAD
  // nên độ rộng bảng con = độ rộng cột chính − 2·PAD, các cột thẳng hàng với dòng tiêu đề.
  // Cột "Đã giao" của bảng con chia đều thành từng ngày giao của đơn đó và cột cuối "Tổng" (tổng đã giao của dòng hàng),
  // dòng đầu bảng con ghi các ngày. Chưa giao lần nào thì chỉ một ô tổng.
  // Khổ dọc hẹp hơn: thu các cột cố định theo tỷ lệ, chừa ~110pt cho cột Tên sản phẩm
  const PAD = 4; const avail = (orient === 'portrait' ? 595.28 : 841.89) - 48;
  const WK = Math.min(1, (avail - 110) / 608);
  // Độ rộng đã kéo (tỷ lệ theo bề rộng trang) thì dùng; không thì độ rộng mặc định, cột Tên sản phẩm co giãn
  const saved = opts.cols?.[poColsKey(orient)]?.[0];
  // Cột Tên sản phẩm luôn co giãn ('*') để tổng bảng đúng bằng bề rộng trang (đường kẻ không làm bảng tràn lề)
  const WIDTHS = saved?.n === 8 ? saved.w.map((r, i) => (i === 1 ? '*' : Math.max(20, Math.round(r * avail))))
    : [110, '*', 56, 46, 170, 50, 66, 110].map((w) => (w === '*' ? w : Math.round(w * WK)));
  const fixedSum = WIDTHS.reduce((s, w) => s + (w === '*' ? 0 : w), 0);
  const colsPt = WIDTHS.map((w) => (w === '*' ? avail - fixedSum : w));
  const inner = (w) => (w === '*' ? '*' : w - 2 * PAD);
  const hd = (text, color) => ({ text, bold: true, alignment: 'center', color, fillColor: '#f2f2f2', fontSize: 10.5, margin: [PAD, 3.5, PAD, 3.5] });
  const body = [[hd('Tên KH'), hd('Tên sản phẩm'), hd('Số lượng đặt'), hd('ĐVT'), hd('Đã giao'), hd('Còn SX', RED), hd('Tiến độ'), hd('Ngày trả dự kiến')]];
  const innerLayout = {
    hLineWidth: (i, node) => (i === 0 || i === node.table.body.length ? 0 : 0.6), vLineWidth: (i, node) => (i === 0 || i === node.table.widths.length ? 0 : 0.6),
    hLineColor: () => LINE, vLineColor: () => LINE, paddingLeft: () => PAD, paddingRight: () => PAD, paddingTop: () => 3.5, paddingBottom: () => 3.5,
  };
  for (const o of list) {
    const ls = (byPo[o.id] || []).filter((l) => l.eff_qty > 0);
    if (!ls.length) continue;
    const t = o.t; const col = C[t.key] || C.nodate; const fill = col.fill || undefined;
    const dv = deliveriesOf(rcByPo[o.id] || []);
    const k = dv.cols.length + 1;
    const head = dv.cols.length > 0; const rs = ls.length + (head ? 1 : 0);
    const nameCell = { text: o.sales_customer_name || o.code, bold: true, fontSize: 11, rowSpan: rs, fillColor: fill, margin: [0, 1, 0, 1] };
    const widths = [inner(WIDTHS[0]), inner(WIDTHS[1]), inner(WIDTHS[2]), inner(WIDTHS[3]), ...Array(k).fill(WIDTHS[4] / k - 2 * PAD), inner(WIDTHS[5]), inner(WIDTHS[6]), inner(WIDTHS[7])];
    const rows = [];
    if (head) {
      const sub = { text: '', fillColor: '#f7f7f7' };
      rows.push([nameCell, sub, sub, sub, ...dv.cols.map((c) => ({ text: c.label, bold: true, alignment: 'center', fontSize: 9.5, fillColor: '#f7f7f7' })), { text: 'Tổng', bold: true, alignment: 'center', fontSize: 9.5, fillColor: '#f7f7f7' }, sub, sub, dueCell(o, t, rs)]);
    }
    ls.forEach((l, i) => {
      const sent = sentOf(l); const got = Math.min(sent, l.eff_qty); const p = l.eff_qty > 0 ? got / l.eff_qty : 0; const left = leftOf(l);
      const first = !head && i === 0;
      rows.push([
        first ? nameCell : {},
        { stack: [{ text: l.product_name, fontSize: 10 }, l.note ? { text: l.note, fontSize: 8, italics: true, color: '#555555' } : ''], fillColor: fill },
        { text: qty(l.eff_qty), alignment: 'center', fillColor: fill },
        { text: unitOf(l), alignment: 'center', fillColor: fill },
        ...dv.cols.map((c) => { const v = dv.val(l.id, c); return { text: v ? qty(v) : '', alignment: 'center', fillColor: fill }; }),
        { text: qty(sent), alignment: 'center', bold: true, fillColor: fill },
        { text: qty(left), alignment: 'center', bold: true, color: RED, fillColor: left > 0 ? fill : C.done.fill },
        { ...barWithPct(p, Math.round(32 * WK), (left <= 0 ? C.done : col).bar), fillColor: fill, margin: [0, 3, 0, 0] },
        first ? dueCell(o, t, rs) : {},
      ]);
    });
    body.push([{ table: { widths, body: rows }, layout: innerLayout, colSpan: 8 }, {}, {}, {}, {}, {}, {}, {}]);
  }
  content.push({
    id: 'po-table',
    table: { headerRows: 1, dontBreakRows: true, widths: WIDTHS, body },
    layout: { hLineWidth: () => 0.6, vLineWidth: () => 0.6, hLineColor: () => LINE, vLineColor: () => LINE, paddingLeft: () => 0, paddingRight: () => 0, paddingTop: () => 0, paddingBottom: () => 0 },
  });

  // Cùng chuẩn giấy tờ: Times New Roman, chữ không nhỏ hơn cỡ cơ bản 13
  const base = Math.round(DEFAULT_BASE * scale * 10) / 10;
  let head = null;
  const blob = await pdfFromDef({
    // Vị trí đầu bảng chính: khi bảng dài sang nhiều trang, pdfmake ghi số trang của startPosition thành trang cuối
    // (độ cao top vẫn đúng) nên lấy trang bắt đầu = trang nhỏ nhất trong pageNumbers
    pageBreakBefore: (node) => { if (node.id === 'po-table' && node.startPosition) head = { page: Math.min(...(node.pageNumbers?.length ? node.pageNumbers : [node.startPosition.pageNumber])), top: node.startPosition.top }; return false; },
    pageSize: 'A4', pageOrientation: orient, pageMargins: [24, 24, 24, 30], content: scaleSizes(floorSizes(content, DEFAULT_BASE), scale),
    info: { title: `Đơn đặt hàng xưởng – ${supplier.name}`, creator: 'Sổ bán hàng gốm sứ' },
    defaultStyle: { font: 'Tinos', fontSize: base, lineHeight: 1.05 },
    footer: (page, pages) => ({ columns: [{ text: `${supplier.name} · ${list.length} đơn · xuất ngày ${dmy(today)}`, fontSize: base, color: '#777777' }, { text: `Trang ${page}/${pages}`, alignment: 'right', fontSize: base, color: '#777777' }], margin: [24, 8, 24, 0] }),
  });
  const pageH = orient === 'portrait' ? 841.89 : 595.28;
  return { blob, geo: { cols: colsPt, left: 24, head: head || { page: 1, top: 24 }, bottom: pageH - 30 } };
}
