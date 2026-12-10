// Kiểm thử bảng THANH TOÁN của màn hình Thanh Hải Xưởng: số chuyển / thực trả, tài khoản công ty trừ 8%, phiếu hủy không tính, quyền
import { freshDb, makeApi, suite, finish, rid, TODAY } from './harness.js';
import { parsePayNote } from '../src/domain/supplier-pays.js';

const { G, C, E } = suite();
freshDb();
const api = makeApi();
const owner = await api.user('chu@gomsu.vn');
api.as(owner);
const books = await api.call('bootstrap');
const TH = books.find((b) => b.short_name === 'TH').id;
const d = TODAY(); const year = Number(d.slice(0, 4));
const X = (await api.call('save_party', { book_id: TH, type: 'ncc', name: 'Thanh Hải - Xưởng' })).id;
const cty = (await api.call('save_fund', { book_id: TH, name: 'TK Công ty' })).id;
const cash = (await api.q('funds', TH)).find((f) => f.name !== 'TK Công ty').id;

G('Đọc ghi chú sổ công nợ');
C('Tách số chuyển và tên khách', parsePayNote('Lý Phương Hoa (chuyển 170.000.000, tính 157.407.407 sau trừ 8%) – sổ công nợ Mai T3/2026'), { gross: 170000000, text: 'Lý Phương Hoa' });
C('Ghi chú thường giữ nguyên', parsePayNote('Mai đưa mẹ – sổ công nợ Mai T9/2026'), { gross: null, text: 'Mai đưa mẹ' });

G('Phiếu trả tiền xưởng');
await api.call('create_payment', { book_id: TH, request_id: rid(), kind: 'tra_ncc', date: d, fund_id: cty, party_id: X, amount: 157407407,
  note: 'Lý Phương Hoa (chuyển 170.000.000, tính 157.407.407 sau trừ 8%) – sổ công nợ Mai T3/2026' });
await api.call('create_payment', { book_id: TH, request_id: rid(), kind: 'tra_ncc', date: d, fund_id: cty, party_id: X, amount: 18518519, note: 'CT Thăng Long' });
const p3 = await api.call('create_payment', { book_id: TH, request_id: rid(), kind: 'tra_ncc', date: d, fund_id: cash, party_id: X, amount: 30000000, note: 'Mai đưa mẹ' });
await api.call('create_payment', { book_id: TH, request_id: rid(), kind: 'tra_ncc', date: d, fund_id: cash, party_id: X, amount: 5000000, note: 'Nhầm' });
const wrong = (await api.q('payments', TH)).find((x) => x.note === 'Nhầm');
await api.call('void_payment', { id: wrong.id, reason: 'Nhập nhầm' });
const r = await api.call('rpt_supplier_pays', { book_id: TH, supplier_id: X, year });
C('Phiếu đã hủy không tính', r.pays.length, 3);
const [a, b, c] = r.pays;
C('Công ty: số chuyển lấy theo ghi chú, thực trả theo phiếu', [a.fund, a.amount, a.paid, a.note], ['TK Công ty', 170000000, 157407407, 'Lý Phương Hoa']);
C('Công ty không ghi số chuyển: tự cộng lại 8%', [b.amount, b.paid], [20000000, 18518519]);
C('Tiền mặt: số chuyển = thực trả', [c.amount, c.paid, c.id], [30000000, 30000000, p3.id]);
C('Ngày trả tiền gần nhất', r.last_pay_date, d);

G('Quyền');
await api.user('nv@gomsu.vn');
await api.call('upsert_member', { book_id: TH, email: 'nv@gomsu.vn', role: 'staff', perms: ['ban_hang'] });
api.as(await api.user('nv@gomsu.vn'));
await E('Không có quyền xem nhập hàng bị chặn', () => api.call('rpt_supplier_pays', { book_id: TH, supplier_id: X, year }), 'quyền');

finish('Bảng thanh toán Thanh Hải Xưởng');
