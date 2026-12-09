// Kiểm thử báo cáo nhập hàng theo nhà cung cấp (Mua hàng → Thanh Hải Xưởng): mặc định chọn xưởng, dòng kèm tên khách của đơn bán,
// lần nhận đã hủy không tính, quyền xem nhập hàng
import { freshDb, makeApi, suite, finish, rid, TODAY } from './harness.js';

const { G, C, E } = suite();
freshDb();
const api = makeApi();
const owner = await api.user('chu@gomsu.vn');
api.as(owner);
const books = await api.call('bootstrap');
const TH = books.find((b) => b.short_name === 'TH').id;
const d = TODAY(); const year = Number(d.slice(0, 4));
const other = (await api.call('save_party', { book_id: TH, type: 'ncc', name: 'Đông Ký' })).id;
const X = (await api.call('save_party', { book_id: TH, type: 'ncc', name: 'Thanh Hải - Xưởng' })).id;
const cust = (await api.call('save_party', { book_id: TH, type: 'kh', name: 'Lý Phương Hoa' })).id;
const A = (await api.call('save_product', { book_id: TH, name: 'Ngói âm 27 ghi ánh kim', unit: 'Viên', price1: 16000 })).id;
const B = (await api.call('save_product', { book_id: TH, name: 'Diềm dương 27', unit: 'Viên', price1: 12000 })).id;

G('Nhập hàng từ xưởng theo đơn của khách');
const so = await api.call('save_sales_order', { book_id: TH, kind: 'dat_hang', customer_id: cust, status: 'xac_nhan', lines: [{ product_id: A, qty: 4200, unit_price: 16000 }] });
const pn = await api.call('save_purchase_order', { book_id: TH, request_id: rid(), mode: 'nhap', supplier_id: X, order_date: d, receive_now: true, sales_order_id: so.id,
  lines: [{ product_id: A, qty: 4200, unit_price: 12300 }, { product_id: B, qty: 250, unit_price: 20800 }] });
await api.call('save_purchase_order', { book_id: TH, request_id: rid(), mode: 'nhap', supplier_id: X, order_date: d, receive_now: true, lines: [{ product_id: B, qty: 10, unit_price: 20000 }] });
await api.call('save_purchase_order', { book_id: TH, request_id: rid(), mode: 'nhap', supplier_id: other, order_date: d, receive_now: true, lines: [{ product_id: B, qty: 5, unit_price: 1000 }] });
const pn3 = await api.call('save_purchase_order', { book_id: TH, request_id: rid(), mode: 'nhap', supplier_id: X, order_date: d, receive_now: true, lines: [{ product_id: A, qty: 1, unit_price: 5000 }] });
await api.call('cancel_purchase_order', { id: pn3.id });

let r = await api.call('rpt_supplier_buys', { book_id: TH, year });
C('Mặc định chọn nhà cung cấp tên có "Xưởng"', [r.supplier_id, r.year], [X, year]);
C('Chỉ dòng của xưởng, bỏ lần nhận đã hủy', r.lines.length, 3);
const l1 = r.lines.find((l) => l.product_name.startsWith('Ngói âm'));
C('Dòng có ngày, khách, ĐVT, số lượng, đơn giá, thành tiền', [l1.day, l1.customer_name, l1.unit, l1.qty, l1.price, l1.amount], [d, 'Lý Phương Hoa', 'Viên', 4200, 12300, 51660000]);
C('Phiếu không theo đơn để trống khách', r.lines.filter((l) => !l.customer_name).length, 1);
C('Tổng thành tiền', r.lines.reduce((s, l) => s + l.amount, 0), 51660000 + 5200000 + 200000);
C('Danh sách nhà cung cấp để đổi', r.suppliers.map((s) => s.name).sort(), ['Thanh Hải - Xưởng', 'Đông Ký'].sort());

r = await api.call('rpt_supplier_buys', { book_id: TH, year, supplier_id: other });
C('Đổi sang nhà cung cấp khác', [r.supplier_id, r.lines.length, r.lines[0].amount], [other, 1, 5000]);
r = await api.call('rpt_supplier_buys', { book_id: TH, year: year - 1 });
C('Năm khác không có dòng', r.lines.length, 0);

G('Ghi tay tên khách cho dòng hàng nhập');
r = await api.call('rpt_supplier_buys', { book_id: TH, year });
const free = r.lines.find((l) => !l.customer_name);
const payBefore = (await api.one('suppliers', TH, [['id', 'eq', X]])).payable;
await api.call('set_buy_customer', { book_id: TH, po_line_ids: free.po_line_ids, customer_name: '  Anh Hạnh ' });
r = await api.call('rpt_supplier_buys', { book_id: TH, year });
C('Dòng không theo đơn hiện tên ghi tay', r.lines.find((l) => l.po_line_ids[0] === free.po_line_ids[0]).customer_name, 'Anh Hạnh');
C('Ghi tay không đổi công nợ NCC', (await api.one('suppliers', TH, [['id', 'eq', X]])).payable, payBefore);
const linked = r.lines.find((l) => l.customer_name === 'Lý Phương Hoa');
await api.call('set_buy_customer', { book_id: TH, po_line_ids: linked.po_line_ids, customer_name: 'Chị Hoa (công trình 2)' });
r = await api.call('rpt_supplier_buys', { book_id: TH, year });
C('Tên ghi tay ưu tiên hơn khách của đơn bán', r.lines.find((l) => l.po_line_ids[0] === linked.po_line_ids[0]).customer_name, 'Chị Hoa (công trình 2)');
await api.call('set_buy_customer', { book_id: TH, po_line_ids: linked.po_line_ids, customer_name: '' });
r = await api.call('rpt_supplier_buys', { book_id: TH, year });
C('Xóa tên ghi tay: quay về khách của đơn bán', r.lines.find((l) => l.po_line_ids[0] === linked.po_line_ids[0]).customer_name, 'Lý Phương Hoa');
await E('Dòng không thuộc sổ bị chặn', () => api.call('set_buy_customer', { book_id: TH, po_line_ids: ['khong-co'], customer_name: 'X' }), 'không thuộc sổ');

G('Hàng nhập theo hóa đơn giao cho khách: ngày giao hàng, gộp các phiếu của cùng lần giao');
const day0 = new Date(Date.parse(d) - 2 * 864e5).toISOString().slice(0, 10);
const hd = await api.call('save_sales_order', { book_id: TH, customer_id: cust, order_date: day0, status: 'xac_nhan', lines: [{ product_id: B, qty: 4000, unit_price: 30000 }] });
for (const q of [3830, 170]) await api.call('save_purchase_order', { book_id: TH, request_id: rid(), mode: 'nhap', supplier_id: X, order_date: d, receive_now: true, src_order_id: hd.id,
  lines: [{ product_id: B, qty: q, unit_price: q === 170 ? 21000 : 20000 }] });
r = await api.call('rpt_supplier_buys', { book_id: TH, year });
const g = r.lines.filter((l) => l.qty === 4000);
C('Hai phiếu của cùng lần giao gộp thành một dòng 4.000 viên', [g.length, g[0]?.amount, g[0]?.po_line_ids.length], [1, 3830 * 20000 + 170 * 21000, 2]);
C('Ngày ghi nhận là ngày giao hàng, không phải ngày lập phiếu nhập', g[0]?.day, day0);
C('Mỗi lần nhập có vận chuyển và tiền về đâu', [typeof r.groups[g[0].receipt_id]?.ship, Array.isArray(r.groups[g[0].receipt_id]?.funds)], ['number', true]);

G('Quyền');
const staff = await api.user('nv@gomsu.vn');
await api.call('upsert_member', { book_id: TH, email: 'nv@gomsu.vn', role: 'staff', perms: ['ban_hang'] });
api.as(staff);
await E('Nhân viên không có quyền xem nhập hàng bị chặn', () => api.call('rpt_supplier_buys', { book_id: TH, year }), 'quyền');

finish('Nhập hàng theo nhà cung cấp (Thanh Hải Xưởng)');
