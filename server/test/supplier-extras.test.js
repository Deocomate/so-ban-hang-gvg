// Kiểm thử bảng TRẢ HÀNG và CHI PHÍ KHÁC dưới bảng nhập hàng theo tháng (Sổ công nợ / Thanh Hải Xưởng): đúng nhà cung cấp,
// phiếu hủy không tính, giảm giá trả hàng thành dòng âm, chi phí khác cộng vào công nợ, quyền
import { freshDb, makeApi, suite, finish, rid, TODAY } from './harness.js';

const { G, C, E } = suite();
freshDb();
const api = makeApi();
const owner = await api.user('chu@gomsu.vn');
api.as(owner);
const books = await api.call('bootstrap');
const TH = books.find((b) => b.short_name === 'TH').id;
const d = TODAY(); const year = Number(d.slice(0, 4));
const X = (await api.call('save_party', { book_id: TH, type: 'ncc', name: 'Thanh Hải - Xưởng' })).id;
const other = (await api.call('save_party', { book_id: TH, type: 'ncc', name: 'Đông Ký' })).id;
const A = (await api.call('save_product', { book_id: TH, name: 'Ngói âm 27', unit: 'Viên', price1: 16000 })).id;
await api.call('save_purchase_order', { book_id: TH, request_id: rid(), mode: 'nhap', supplier_id: X, order_date: d, receive_now: true, lines: [{ product_id: A, qty: 100, unit_price: 12000 }] });
await api.call('save_purchase_order', { book_id: TH, request_id: rid(), mode: 'nhap', supplier_id: other, order_date: d, receive_now: true, lines: [{ product_id: A, qty: 10, unit_price: 10000 }] });

G('Trả hàng');
const r1 = await api.call('supplier_return', { book_id: TH, request_id: rid(), supplier_id: X, date: d, reason: 'Vỡ', discount: 5000, lines: [{ product_id: A, qty: 10, unit_price: 12000 }] });
const r2 = await api.call('supplier_return', { book_id: TH, request_id: rid(), supplier_id: X, date: d, lines: [{ product_id: A, qty: 2, unit_price: 12000 }] });
await api.call('supplier_return', { book_id: TH, request_id: rid(), supplier_id: other, date: d, lines: [{ product_id: A, qty: 1, unit_price: 10000 }] });
await api.call('cancel_supplier_return', { id: r2.id });
let r = await api.call('rpt_supplier_extras', { book_id: TH, supplier_id: X, year });
C('Chỉ phiếu của xưởng, bỏ phiếu đã hủy; giảm giá là dòng âm', r.returns.map((x) => [x.product_name, x.qty, x.amount]),
  [['Ngói âm 27', 10, 120000], ['Giảm giá trả hàng', 0, -5000]]);
C('Dòng trả hàng có mã phiếu, ngày, lý do', [r.returns[0].code, r.returns[0].day, r.returns[0].reason, r.returns[0].return_id], [r1.code, d, 'Vỡ', r1.id]);

G('Chi phí khác');
const before = (await api.q('suppliers', TH)).find((s) => s.id === X).payable;
const e1 = await api.call('save_expense', { book_id: TH, request_id: rid(), service: true, supplier_id: X, date: d, expense_group: 'Quản lý & khác', category: 'Chi phí khác', description: 'Bốc xếp', amount: 300000 });
await api.call('save_expense', { book_id: TH, request_id: rid(), service: true, supplier_id: other, date: d, category: 'Chi phí khác', amount: 1000 });
const e3 = await api.call('save_expense', { book_id: TH, request_id: rid(), service: true, supplier_id: X, date: d, category: 'Chi phí khác', description: 'Nhầm', amount: 7000 });
await api.call('void_expense', { id: e3.id, reason: 'Nhầm' });
r = await api.call('rpt_supplier_extras', { book_id: TH, supplier_id: X, year });
C('Chỉ chi phí của xưởng, bỏ khoản đã hủy', r.costs.map((x) => [x.code, x.description, x.amount, x.paid]), [[e1.code, 'Bốc xếp', 300000, 0]]);
C('Chi phí khác cộng vào công nợ phải trả', (await api.q('suppliers', TH)).find((s) => s.id === X).payable - before, 300000);
C('Năm khác không có dòng nào', (await api.call('rpt_supplier_extras', { book_id: TH, supplier_id: X, year: year - 1 })).returns.length, 0);

G('Ghi nợ / giảm nợ theo sổ công nợ');
await api.call('save_opening_debt', { book_id: TH, party_type: 'ncc', party_id: X, amount: 14370000, debt_date: d, note: 'Lương tháng 4' });
await api.call('save_opening_debt', { book_id: TH, party_type: 'ncc', party_id: X, amount: -6130000, debt_date: d, note: 'Hàng trả theo sổ' });
r = await api.call('rpt_supplier_extras', { book_id: TH, supplier_id: X, year });
C('Ghi nợ vào chi phí khác', r.costs.filter((x) => x.adjust).map((x) => [x.description, x.amount]), [['Lương tháng 4', 14370000]]);
C('Giảm nợ vào trả hàng', r.returns.filter((x) => x.adjust).map((x) => [x.product_name, x.amount]), [['Hàng trả theo sổ', 6130000]]);

G('Quyền');
await api.user('nv@gomsu.vn');
await api.call('upsert_member', { book_id: TH, email: 'nv@gomsu.vn', role: 'staff', perms: { xem_nhap_hang: true, xem_chi_phi: false } });
api.as(await api.user('nv@gomsu.vn'));
r = await api.call('rpt_supplier_extras', { book_id: TH, supplier_id: X, year });
C('Không có quyền xem chi phí: không thấy chi phí khác', [r.returns.length, r.costs.map((x) => x.description)], [3, ['Lương tháng 4']]);
api.as(owner);
await api.call('upsert_member', { book_id: TH, email: 'nv@gomsu.vn', role: 'staff', perms: { xem_nhap_hang: false, nhap_hang: false } });
api.as(await api.user('nv@gomsu.vn'));
await E('Không có quyền xem nhập hàng bị chặn', () => api.call('rpt_supplier_extras', { book_id: TH, supplier_id: X, year }), 'quyền');

finish('Trả hàng và chi phí khác dưới bảng nhập hàng');
