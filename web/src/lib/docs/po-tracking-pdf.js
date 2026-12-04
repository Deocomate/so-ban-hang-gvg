// Tệp PDF "Đơn đặt hàng xưởng": bảng như bảng tính theo dõi đơn (Tên KH · sản phẩm · SL đặt · tổng đã giao · còn SX · ngày trả)
// tô màu theo hạn giao và thanh tiến độ giao cho từng dòng hàng.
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
// Thu nhỏ đều mọi kích thước (chữ, độ rộng cột, lề, khoảng đệm, nét kẻ, hình vẽ) theo hệ số s — như "vừa trang" khi in
const SIZE_KEYS = new Set(['fontSize', 'width', 'height', 'w', 'h', 'x', 'y', 'x1', 'x2', 'y1', 'y2', 'r', 'lineWidth', 'columnGap']);
function scaleDef(node, s) {
  if (Array.isArray(node)) return node.map((n) => scaleDef(n, s));
  if (!node || typeof node !== 'object') return node;
  const out = {};
  for (const [k, v] of Object.entries(node)) {
    if (SIZE_KEYS.has(k) && typeof v === 'number') out[k] = v * s;
    else if (k === 'margin') out[k] = Array.isArray(v) ? v.map((x) => x * s) : typeof v === 'number' ? v * s : v;
    else if (k === 'widths') out[k] = v.map((x) => (typeof x === 'number' ? x * s : x));
    else if (k === 'layout' && v && typeof v === 'object') {
      out[k] = Object.fromEntries(Object.entries(v).map(([lk, f]) => [lk, typeof f === 'function' ? (...a) => { const r = f(...a); return typeof r === 'number' ? r * s : r; } : f]));
    } else out[k] = typeof v === 'object' ? scaleDef(v, s) : v;
  }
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

function bar(p, w, color, h) {
  const fillW = Math.max(0, Math.min(p, 1)) * w;
  const shapes = [{ type: 'rect', x: 0, y: 0, w, h, r: h / 2, color: '#e3e3e3' }];
  if (fillW > 0) shapes.push({ type: 'rect', x: 0, y: 0, w: Math.max(fillW, h), h, r: h / 2, color });
  return { canvas: shapes, width: w };
}
// Thanh + số % căn giữa ô (hai cột đệm co giãn hai bên)
const barWithPct = (p, w, color) => ({ columns: [{ text: '', width: '*' }, bar(p, w, color, 5), { text: pctText(p), width: 'auto', fontSize: 8.5, bold: true, margin: [4, -1.5, 0, 0] }, { text: '', width: '*' }], columnGap: 0 });

const unitOf = (l) => l.unit || '';
const legend = () => ({
  columns: [['late', 'Quá hạn'], ['soon', `Sắp đến hạn (≤ ${SOON_DAYS} ngày)`], ['ok', 'Còn hạn'], ['done', 'Đã giao đủ']].map(([k, label]) => ({
    width: 'auto', columns: [{ canvas: [{ type: 'rect', x: 0, y: 1, w: 9, h: 9, color: C[k].fill || '#ffffff', lineColor: C[k].bar, lineWidth: 1 }], width: 13 }, { text: label, fontSize: 8.5, width: 'auto' }], margin: [0, 0, 16, 0],
  })),
  margin: [0, 6, 0, 8],
});

// Ô "Ngày trả dự kiến" của một đơn: chỉ ngày đặt và ngày giao (trạng thái hạn giao thể hiện bằng màu nền)
function dueCell(o, t, rs) {
  const col = C[t.key] || C.nodate;
  const stack = [
    { text: [{ text: 'Đặt: ', bold: true }, dmy(o.order_date)], color: RED, fontSize: 9.5 },
    { text: [{ text: 'Giao: ', bold: true }, { text: o.expected_date ? dmy(o.expected_date) : 'chưa hẹn', bold: true }], color: RED, fontSize: 9.5, margin: [0, 2, 0, 0] },
  ];
  return { stack, rowSpan: rs, alignment: 'center', fillColor: col.fill || undefined, margin: [0, 1, 0, 1] };
}

// Đã giao của một dòng đặt: số lớn hơn giữa đã nhận từ NCC và đã xuất cho khách của đơn bán giữ hàng này
// (so_delivered_qty của v_purchase_order_lines, cộng mọi hóa đơn của đơn bán); còn SX = số đặt − đã giao
const sentOf = (l) => Math.max(Number(l.received_qty) || 0, Number(l.so_delivered_qty) || 0);
const leftOf = (l) => Math.max(l.open_qty ?? (l.eff_qty - sentOf(l)), 0);

// Khóa lưu độ rộng cột đã kéo (opts.cols của tùy chọn xuất) theo hướng giấy
export const poColsKey = (orient) => `po_tracking_v2:${orient === 'portrait' ? 'portrait' : 'landscape'}`;
// opts: { orient: '' | 'portrait' | 'landscape' (mặc định ngang), scale: hệ số cỡ chữ, cols: độ rộng cột đã kéo,
//         fit: 'one' = gộp vừa một trang (thu nhỏ đều cả bảng cho vừa một trang A4, như "vừa trang" khi in) }
// Trả về { blob, geo, pages }: geo là vị trí bảng chính (pt) để kéo đường kẻ cột trên bản xem trước
export async function poTrackingPdf({ supplier, orders, lines, today, opts = {} }) {
  const orient = opts.orient === 'portrait' ? 'portrait' : 'landscape';
  const want = Number(opts.scale) || 1;
  const byPo = {};
  for (const l of lines) (byPo[l.po_id] ||= []).push(l);
  // Tiến độ đơn tính theo từng dòng: phần đã xuất cho khách cũng tính là đã giao
  const list = orders.map((o) => {
    const ls = byPo[o.id] || [];
    if (!ls.length) return { ...o, t: o.t || trackOf(o, today) };
    const got = ls.reduce((s, l) => s + Math.min(sentOf(l), l.eff_qty), 0); const left = ls.reduce((s, l) => s + leftOf(l), 0);
    return { ...o, t: trackOf({ ...o, sent_qty: got, open_qty: left }, today) };
  }).sort((a, b) => TRACK_RANK[a.t.key] - TRACK_RANK[b.t.key] || String(a.expected_date || '9').localeCompare(String(b.expected_date || '9')));
  const [yy, mm] = today.split('-');
  const build = (fit) => buildPdf({ supplier, list, byPo, today, yy, mm, orient, opts, scale: want, fit });

  const first = await build(null);
  if (opts.fit !== 'one' || first.pages <= 1) return first;
  // Gộp một trang: dựng một lần trên trang rất cao để đo chiều cao cả bảng, rồi thu nhỏ đều mọi thứ cho vừa một trang A4
  const m = await build({ measure: true });
  const room = PAGE_H[orient] - TOP - BOTTOM;
  let k = Math.min(1, room / Math.max(1, m.height)) * 0.98;
  for (let i = 0; i < 3; i++) { const r = await build({ s: k }); if (r.pages <= 1) return r; k *= 0.94; }
  return build({ s: k });
}

const PAGE_W = { landscape: 841.89, portrait: 595.28 };
const PAGE_H = { landscape: 595.28, portrait: 841.89 };
const TOP = 24; const BOTTOM = 30; const SIDE = 24; const TALL = 14400;
// Dựng tệp PDF. fit: null = chia trang bình thường; { measure: true } = một trang rất cao để đo chiều cao nội dung;
// { s } = thu nhỏ đều theo hệ số s, căn giữa trên một trang A4
async function buildPdf({ supplier, list, byPo, today, yy, mm, orient, opts, scale, fit }) {
  const VP = 3.5;
  const content = [
    { text: `ĐƠN ĐẶT HÀNG XƯỞNG ${yy} - THÁNG ${Number(mm)}`, fontSize: 22, bold: true, alignment: 'center' },
    { text: [{ text: 'Xưởng / NCC: ', color: '#555555' }, { text: supplier.name, bold: true }, supplier.phone ? `  ·  ${supplier.phone}` : '', { text: `   ·   Cập nhật ngày ${dmy(today)}`, color: '#555555' }], alignment: 'center', fontSize: 10.5, margin: [0, 3, 0, 6] },
  ];

  content.push(legend());

  // ---------- Bảng chi tiết ----------
  // Mỗi đơn là MỘT dòng của bảng chính, trong đó là bảng con (gộp ô Tên KH / Ngày trả theo số dòng hàng)
  // → đơn không bị cắt đôi khi sang trang, tiêu đề cột lặp lại mỗi trang. Bảng chính không có lề trong; bảng con lề PAD
  // nên độ rộng bảng con = độ rộng cột chính − 2·PAD, các cột thẳng hàng với dòng tiêu đề.
  // Cột "Đã giao" chỉ ghi tổng đã giao của dòng hàng (đã nhận từ NCC hoặc đã xuất cho khách), không liệt kê từng ngày.
  // Khổ dọc hẹp hơn: thu các cột cố định theo tỷ lệ, chừa ~110pt cho cột Tên sản phẩm
  const PAD = 4; const avail = (orient === 'portrait' ? 595.28 : 841.89) - 48;
  const WK = Math.min(1, (avail - 110) / 498);
  // Độ rộng đã kéo (tỷ lệ theo bề rộng trang) thì dùng; không thì độ rộng mặc định, cột Tên sản phẩm co giãn
  const saved = opts.cols?.[poColsKey(orient)]?.[0];
  // Cột Tên sản phẩm luôn co giãn ('*') để tổng bảng đúng bằng bề rộng trang (đường kẻ không làm bảng tràn lề)
  const WIDTHS = saved?.n === 8 ? saved.w.map((r, i) => (i === 1 ? '*' : Math.max(20, Math.round(r * avail))))
    : [110, '*', 56, 46, 60, 50, 66, 110].map((w) => (w === '*' ? w : Math.round(w * WK)));
  const fixedSum = WIDTHS.reduce((s, w) => s + (w === '*' ? 0 : w), 0);
  const colsPt = WIDTHS.map((w) => (w === '*' ? avail - fixedSum : w));
  const inner = (w) => (w === '*' ? '*' : w - 2 * PAD);
  const hd = (text, color) => ({ text, bold: true, alignment: 'center', color, fillColor: '#f2f2f2', fontSize: 10.5, margin: [PAD, VP, PAD, VP] });
  const body = [[hd('Tên KH'), hd('Tên sản phẩm'), hd('Số lượng đặt'), hd('ĐVT'), hd('Đã giao'), hd('Còn SX', RED), hd('Tiến độ'), hd('Ngày trả dự kiến')]];
  const innerLayout = {
    hLineWidth: (i, node) => (i === 0 || i === node.table.body.length ? 0 : 0.6), vLineWidth: (i, node) => (i === 0 || i === node.table.widths.length ? 0 : 0.6),
    hLineColor: () => LINE, vLineColor: () => LINE, paddingLeft: () => PAD, paddingRight: () => PAD, paddingTop: () => VP, paddingBottom: () => VP,
  };
  for (const o of list) {
    const ls = (byPo[o.id] || []).filter((l) => l.eff_qty > 0);
    if (!ls.length) continue;
    const t = o.t; const col = C[t.key] || C.nodate; const fill = col.fill || undefined;
    const rs = ls.length;
    const nameCell = { text: o.sales_customer_name || o.code, bold: true, fontSize: 11, rowSpan: rs, fillColor: fill, margin: [0, 1, 0, 1] };
    const widths = WIDTHS.map(inner);
    const rows = [];
    ls.forEach((l, i) => {
      const sent = sentOf(l); const got = Math.min(sent, l.eff_qty); const p = l.eff_qty > 0 ? got / l.eff_qty : 0; const left = leftOf(l);
      const first = i === 0;
      rows.push([
        first ? nameCell : {},
        { stack: [{ text: l.product_name, fontSize: 10 }, l.note ? { text: l.note, fontSize: 8, italics: true, color: '#555555' } : ''], fillColor: fill },
        { text: qty(l.eff_qty), alignment: 'center', fillColor: fill },
        { text: unitOf(l), alignment: 'center', fillColor: fill },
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
  content.push({ text: ' ', id: 'po-end', fontSize: 1 }); // mốc cuối nội dung để đo chiều cao

  // Cùng chuẩn giấy tờ: Times New Roman, chữ không nhỏ hơn cỡ cơ bản 13
  const base = Math.round(DEFAULT_BASE * scale * 10) / 10;
  const k = fit?.s || 1; const side = SIDE + (avail * (1 - k)) / 2;
  let def = scaleSizes(floorSizes(content, DEFAULT_BASE), scale);
  if (k !== 1) def = scaleDef(def, k);
  let head = null; let pages = 1; let end = null;
  const blob = await pdfFromDef({
    // Vị trí đầu bảng chính: khi bảng dài sang nhiều trang, pdfmake ghi số trang của startPosition thành trang cuối
    // (độ cao top vẫn đúng) nên lấy trang bắt đầu = trang nhỏ nhất trong pageNumbers
    pageBreakBefore: (node) => {
      if (node.id === 'po-table' && node.startPosition) head = { page: Math.min(...(node.pageNumbers?.length ? node.pageNumbers : [node.startPosition.pageNumber])), top: node.startPosition.top };
      if (node.id === 'po-end' && node.startPosition) end = node.startPosition;
      return false;
    },
    pageSize: fit?.measure ? { width: PAGE_W[orient], height: TALL } : 'A4', pageOrientation: fit?.measure ? undefined : orient,
    pageMargins: [side, TOP, side, BOTTOM], content: def,
    info: { title: `Đơn đặt hàng xưởng – ${supplier.name}`, creator: 'Sổ bán hàng gốm sứ' },
    defaultStyle: { font: 'Tinos', fontSize: base * k, lineHeight: 1.05 },
    footer: (page, n) => { pages = n; const fs = Math.max(base * k, 7); return { columns: [{ text: `${supplier.name} · ${list.length} đơn · xuất ngày ${dmy(today)}`, fontSize: fs, color: '#777777' }, { text: `Trang ${page}/${n}`, alignment: 'right', fontSize: fs, color: '#777777' }], margin: [side, 8, side, 0] }; },
  });
  const pageH = PAGE_H[orient];
  // Chiều cao nội dung (chỉ dùng khi đo trên trang rất cao)
  const height = end ? (end.pageNumber - 1) * (TALL - TOP - BOTTOM) + end.top - TOP : 0;
  return { blob, geo: { cols: colsPt.map((w) => w * k), left: side, head: head || { page: 1, top: TOP }, bottom: pageH - BOTTOM }, pages, height };
}
