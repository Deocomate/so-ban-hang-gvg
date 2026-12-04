// Kiểm thử xóa phiếu trả hàng lập nhầm — chạy: node test/return-delete.test.js
import { freshDb, makeApi, suite, finish, rid, daysAgo as D } from './harness.js';

freshDb();
const api = makeApi();
const { G, C, E } = suite();

const owner = await api.user('chu@gomsu.vn');
api.as(owner);
const books = await api.call('bootstrap');
const TH = books.find((b) => b.short_name === 'TH').id;
const TM = (await api.q('funds', TH))[0].id;
await api.call('import_products', { book_id: TH, request_id: rid(), opening_date: D(30), rows: [
  { sku: 'BINH', name: 'Bình gốm', unit: 'Cái', cost: 500, price1: 1000, qty: 100 },
  { sku: 'LO', name: 'Lọ hoa', unit: 'Cái', cost: 200, price1: 400, qty: 3 }] });
const P = (await api.one('products', TH, [['sku', 'eq', 'BINH']])).id;
const Q = (await api.one('products', TH, [['sku', 'eq', 'LO']])).id;
const A = (await api.call('save_party', { book_id: TH, type: 'kh', name: 'Chị Lan' })).id;
const stock = async (pid) => (await api.one('products', TH, [['id', 'eq', pid]])).on_hand;
const order = async (id) => api.one('sales_orders', TH, [['id', 'eq', id]]);
const sale = async (ls, extra = {}) => (await api.call('save_sales_order', { book_id: TH, request_id: rid(), customer_id: A, kind: 'ban_san', order_date: D(0), deliver_now: true, lines: ls, ...extra })).id;
const dlOf = async (o) => (await api.q('delivery_lines', TH, [['order_id', 'eq', o]]))[0];
const giveBack = async (o, dl, qty, { restock = true, top = {} } = {}) => api.call('sales_return', { book_id: TH, request_id: rid(), order_id: o, date: D(0), reason: 'Khách đổi ý',
  lines: [{ delivery_line_id: dl.id, qty, restock }], ...top });
const del = async (id) => api.call('delete_sales_return', { book_id: TH, request_id: rid(), id, reason: 'Lập nhầm' });

G('1. Xóa phiếu trả có phí và hoàn tiền: mọi thứ trở lại như trước, rồi hủy được hóa đơn');
const o1 = await sale([{ product_id: P, qty: 5, unit_price: 1000 }], { deposit: { amount: 5000, fund_id: TM } });
const before = { stock: await stock(P), order: await order(o1) };
const dl1 = await dlOf(o1);
const r1 = await giveBack(o1, dl1, 2, { top: { fee_pct: 10, refund: { amount: 1800, fund_id: TM } } });
C('Trả 2 cái: tồn kho tăng 2', await stock(P), before.stock + 2);
C('Đơn ghi nhận hàng trả', (await order(o1)).returned_value > 0, true);
await E('Đơn đã có phiếu trả thì chưa hủy được', () => api.call('cancel_sales_order', { book_id: TH, request_id: rid(), id: o1 }), 'phiếu trả hàng');
const res = await del(r1.id);
C('Xóa thành công, có hủy phiếu hoàn tiền', [res.ok, res.refunds], [true, 1]);
C('Tồn kho về như trước', await stock(P), before.stock);
C('Số đã trả của dòng giao về 0', (await dlOf(o1)).returned_qty, 0);
const after = await order(o1);
C('Doanh thu và công nợ như trước khi trả', [after.delivered_value, after.receivable, after.paid_net], [before.order.delivered_value, before.order.receivable, before.order.paid_net]);
C('Phiếu trả không còn', (await api.q('sales_returns', TH, [['id', 'eq', r1.id]])).length, 0);
C('Phiếu chi hoàn tiền đã hủy', (await api.q('payments', TH, [['kind', 'eq', 'hoan_khach']])).every((x) => x.voided), true);
C('Lịch sử đơn ghi việc xóa', (await api.q('order_events', TH, [['order_id', 'eq', o1]], 'id')).at(-1).action, 'xoa_tra_hang');
await E('Xóa lần hai báo không tìm thấy', () => del(r1.id), 'Không tìm thấy');
await giveBack(o1, dl1, 5);
C('Sau khi xóa trả lại được đủ số lượng', (await dlOf(o1)).returned_qty, 5);

G('2. Phiếu trả hàng lỗi (không nhập kho): xóa luôn phiếu xuất hủy đi kèm');
const o2 = await sale([{ product_id: P, qty: 3, unit_price: 1000 }]);
const s2 = await stock(P);
const r2 = await giveBack(o2, await dlOf(o2), 1, { restock: false });
C('Hàng lỗi không đổi tồn kho', await stock(P), s2);
C('Có phiếu xuất hủy', (await api.q('adjustments', TH, [['reason', 'eq', 'hang_tra_loi']])).length, 1);
await del(r2.id);
C('Tồn kho giữ nguyên', await stock(P), s2);
C('Phiếu xuất hủy đã bỏ', (await api.q('adjustments', TH, [['reason', 'eq', 'hang_tra_loi']])).length, 0);
C('Số đã trả về 0', (await dlOf(o2)).returned_qty, 0);

G('3. Hàng trả đã bán tiếp thì không xóa được (tồn kho sẽ âm)');
const o3 = await sale([{ product_id: Q, qty: 3, unit_price: 400 }]);
const r3 = await giveBack(o3, await dlOf(o3), 1);
await sale([{ product_id: Q, qty: 1, unit_price: 400 }]);
C('Kho hết hàng', await stock(Q), 0);
await api.call('update_book_settings', { book_id: TH, settings: { allow_oversell: false } });
await E('Không xóa khi sẽ làm tồn kho âm', () => del(r3.id), 'tồn kho âm');
C('Phiếu trả còn nguyên sau khi từ chối', (await api.q('sales_returns', TH, [['id', 'eq', r3.id]])).length, 1);
C('Tồn kho và số đã trả không bị đổi', [await stock(Q), (await dlOf(o3)).returned_qty], [0, 1]);

finish('Xóa phiếu trả hàng');
