// Kiểm thử xóa nhà cung cấp: NCC chưa có chứng từ xóa thẳng; còn liên kết thì xem trước từng bước, cần xác nhận, chạy từ bảng con
// lên bảng NCC, tồn kho / sổ quỹ / chi phí đúng như báo trước — chạy: node test/supplier-delete.test.js
import { freshDb, makeApi, suite, finish, rid, daysAgo as D } from './harness.js';

freshDb();
const api = makeApi();
const { G, C, E } = suite();

const owner = await api.user('chu@gomsu.vn');
api.as(owner);
const books = await api.call('bootstrap');
const TH = books.find((b) => b.short_name === 'TH').id;
await api.call('import_products', { book_id: TH, request_id: rid(), opening_date: D(30), rows: [{ sku: 'BINH', name: 'Bình gốm', unit: 'Cái', cost: 500, price1: 1000, qty: 100 }] });
const P = (await api.one('products', TH, [['sku', 'eq', 'BINH']])).id;
const fund = (await api.q('funds', TH))[0];
const fundBal = async () => (await api.one('funds', TH, [['id', 'eq', fund.id]])).balance;
const prod = async () => api.one('products', TH, [['id', 'eq', P]]);
const X = (await api.call('save_party', { book_id: TH, type: 'ncc', name: 'Xưởng gốm' })).id;
const Y = (await api.call('save_party', { book_id: TH, type: 'ncc', name: 'NCC tạo nhầm' })).id;
const K = (await api.call('save_party', { book_id: TH, type: 'kh', name: 'Anh Tuấn', supplier_id: X })).id;
const count = async (sql, ...a) => (await api.sql(sql, a))[0].n;

G('1. NCC chưa có chứng từ: xóa thẳng, không cần xác nhận');
const pv0 = await api.call('supplier_delete_preview', { book_id: TH, id: Y });
C('Không có liên kết, chỉ một bước xóa NCC', [pv0.linked, pv0.steps.map((s) => s.key)], [0, ['ncc']]);
await api.call('delete_supplier', { book_id: TH, id: Y });
C('NCC đã xóa', await count('select count(*) as n from suppliers where id = ?', Y), 0);

G('2. NCC có chứng từ: xem trước từng bước và ảnh hưởng');
const pn = await api.call('save_purchase_order', { book_id: TH, request_id: rid(), mode: 'nhap', supplier_id: X, order_date: D(10), receive_now: true,
  lines: [{ product_id: P, qty: 20, unit_price: 800 }] });
await api.call('supplier_return', { book_id: TH, supplier_id: X, request_id: rid(), date: D(5), lines: [{ product_id: P, qty: 5, unit_price: 500 }] });
await api.call('create_payment', { book_id: TH, request_id: rid(), kind: 'tra_ncc', date: D(4), fund_id: fund.id, party_id: X, amount: 10000,
  allocations: [{ doc_type: 'don_mua', doc_id: pn.id, amount: 10000 }] });
await api.call('save_opening_debt', { book_id: TH, party_type: 'ncc', party_id: X, amount: 3000, debt_date: D(20), due_date: D(10) });
const ex = await api.call('save_expense', { book_id: TH, request_id: rid(), date: D(3), category: 'Vận chuyển', amount: 2000, supplier_id: X,
  pay_now: { fund_id: fund.id, amount: 2000 } });
const bal0 = await fundBal();
const pv = await api.call('supplier_delete_preview', { book_id: TH, id: X });
C('Các bước theo thứ tự từ bảng con lên NCC', pv.steps.map((s) => s.key), ['tra_ncc', 'phieu_nhap', 'thu_chi', 'don_nhap', 'no_dau_ky', 'chi_phi', 'khach_hang', 'ncc']);
C('Số bản ghi từng bước', pv.steps.map((s) => s.count), [1, 1, 1, 1, 1, 1, 1, 1]);
C('Tồn kho: trừ 20 đã nhập, cộng lại 5 đã trả → 100', pv.stock.map((r) => [r.sku, r.change, r.after]), [['BINH', -15, 100]]);
C('Sổ quỹ: phiếu chi trả NCC 10.000 được cộng lại', pv.funds.map((f) => f.change), [10000]);
C('Cảnh báo công nợ còn phải trả', pv.warnings.some((w) => /phải trả NCC/.test(w)), true);

G('3. Phải xác nhận, rồi chạy hết các bước trong một lần');
await E('Không xác nhận thì không xóa', () => api.call('delete_supplier', { book_id: TH, id: X }), 'xác nhận');
C('Chưa xóa gì', await count('select count(*) as n from purchase_orders where supplier_id = ?', X), 1);
const r = await api.call('delete_supplier', { book_id: TH, id: X, confirm: true });
C('Trả về kết quả từng bước', r.steps.map((s) => s.done), pv.steps.map(() => true));
C('NCC, đơn nhập, phiếu nhập, trả hàng, nợ đầu kỳ đều đã xóa', [
  await count('select count(*) as n from suppliers where id = ?', X),
  await count('select count(*) as n from purchase_orders where id = ?', pn.id),
  await count('select count(*) as n from goods_receipts where po_id = ?', pn.id),
  await count('select count(*) as n from supplier_returns where supplier_id = ?', X),
  await count(`select count(*) as n from opening_debts where party_id = ?`, X),
  await count(`select count(*) as n from payments where party_id = ?`, X)], [0, 0, 0, 0, 0, 0]);
C('Thẻ kho không còn dòng nhập / trả của NCC, tồn về 100', [await count(`select count(*) as n from stock_moves where doc_type in ('nhap','tra_ncc')`), (await prod()).on_hand], [0, 100]);
C('Giá trị tồn về giá đầu kỳ', Math.round((await prod()).stock_value), 50000);
C('Quỹ tăng lại đúng 10.000', (await fundBal()) - bal0, 10000);
const e = (await api.sql('select e.supplier_id, p.kind, p.party_id from expenses e join payment_allocations a on a.doc_id = e.id join payments p on p.id = a.payment_id where e.id = ?', [ex.id]))[0];
C('Chi phí giữ lại, bỏ tên NCC; phiếu chi thành phiếu chi phí', [e.supplier_id, e.kind, e.party_id], [null, 'chi_phi', null]);
C('Khách hàng bỏ liên kết NCC', (await api.sql('select supplier_id from customers where id = ?', [K]))[0].supplier_id, null);
C('Nhật ký ghi dòng xóa NCC', await count(`select count(*) as n from audit_log where table_name = 'suppliers' and op = 'DELETE' and row_id = ?`, X), 1);

finish('Xóa nhà cung cấp');
