// Kiểm thử: nhân viên, ca, lịch làm việc, chấm công, lương theo ca / giờ / ngày công / cố định, % doanh thu, ăn trưa, bảng lương, báo cáo
import { freshDb, makeApi, suite, finish, rid, TODAY, daysAgo } from './harness.js';

const { G, C, E } = suite();
freshDb();
const api = makeApi();
const owner = await api.user('chu@gomsu.vn');
api.as(owner);
const books = await api.call('bootstrap');
const TH = books.find((b) => b.short_name === 'TH').id;
const d0 = daysAgo(6); const d1 = daysAgo(5); const today = TODAY();
const fund = (await api.q('funds', TH))[0].id;
const line = async (ps, code) => (await api.q('paysheet_lines', TH, [['paysheet_id', 'eq', ps]])).find((l) => l.employee_code === code);

G('Thiết lập');
await api.call('save_staff_settings', { book_id: TH, settings: { std_days: 26, std_hours: 8, lunch_rate: 30000 } });
const ca = (await api.call('save_shift', { book_id: TH, name: 'Ca hành chính', start_time: '08:00', end_time: '17:00', hours: 8 })).id;
await E('Giờ ca sai bị chặn', () => api.call('save_shift', { book_id: TH, name: 'X', start_time: '8h', end_time: '17:00' }), 'HH:MM');
const caToi = await api.call('save_shift', { book_id: TH, name: 'Ca tối', start_time: '18:00', end_time: '22:00' });
C('Ca tự tính số giờ', (await api.one('shifts', TH, [['id', 'eq', caToi.id]])).hours, 4);

G('Hồ sơ và cách tính lương');
const P = (await api.call('save_product', { book_id: TH, name: 'Bình hút lộc', price1: 150000 })).id;
const Q = (await api.call('save_product', { book_id: TH, name: 'Đĩa sứ', price1: 100000 })).id;
await api.call('adjust_stock', { book_id: TH, date: d0, reason: 'dau_ky', lines: [{ product_id: P, qty_delta: 100, unit_cost: 80000 }, { product_id: Q, qty_delta: 100, unit_cost: 50000 }] });
const A = await api.call('save_employee', { book_id: TH, name: 'Trần A', pay: { type: 'ngay_cong', rate: 6500000 } });
const B = await api.call('save_employee', { book_id: TH, name: 'Lê B', pay: { type: 'ca', rate: 200000, lunch: false } });
const Cc = await api.call('save_employee', { book_id: TH, name: 'Phạm C', pay: { type: 'gio', rate: 30000, lunch: false } });
const D = await api.call('save_employee', { book_id: TH, name: 'Nguyễn D', title: 'Bán hàng', pay: { type: 'co_dinh', rate: 5000000, revenue_pct: 2, lunch: false } });
C('Mã nhân viên tự tăng', [A.code, D.code], ['NV00001', 'NV00004']);
C('Hồ sơ lưu % doanh thu, không còn phụ cấp / thưởng / hoa hồng', (await api.one('employees', TH, [['id', 'eq', D.id]])).pay,
  { type: 'co_dinh', rate: 5000000, std_days: null, revenue_pct: 2, lunch: false, lunch_rate: null });
await E('Loại lương sai bị chặn', () => api.call('save_employee', { book_id: TH, name: 'X', pay: { type: 'khoan' } }), 'Loại lương');
await E('% doanh thu quá 100 bị chặn', () => api.call('save_employee', { book_id: TH, name: 'X', pay: { type: 'ca', rate: 1, revenue_pct: 120 } }), '% doanh thu');

G('Lịch làm việc và chấm công');
await api.call('save_schedule', { book_id: TH, employee_id: A.id, items: [0, 1, 2, 3, 4, 5, 6].map((w) => ({ shift_id: ca, weekday: w })) });
const fill = await api.call('fill_timesheets', { book_id: TH, from: d0, to: today, employee_ids: [A.id] });
C('Chấm theo lịch tạo đủ 7 ngày', fill.created, 7);
C('Chấm lại không tạo trùng', (await api.call('fill_timesheets', { book_id: TH, from: d0, to: today })).created, 0);
await api.call('save_timesheet', { book_id: TH, employee_id: A.id, work_date: d0, shift_id: ca, status: 'nghi_phep' });
await api.call('save_timesheet', { book_id: TH, employee_id: A.id, work_date: d1, shift_id: ca, status: 'di_lam', lunch: false, check_in: '08:20', check_out: '17:00', ot_hours: 2 });
const t1 = await api.one('timesheets', TH, [['employee_id', 'eq', A.id], ['work_date', 'eq', d1]]);
C('Chấm theo ngày: bỏ qua giờ vào / ra và làm thêm, giờ làm theo ca', [t1.check_in, t1.ot_hours, t1.late_minutes, t1.hours, t1.status_label], [null, 0, 0, 8, 'Đủ công']);
await api.call('save_timesheet', { book_id: TH, employee_id: A.id, work_date: daysAgo(4), shift_id: ca, status: 'nghi_khong_phep' });
for (const d of [d0, d1, daysAgo(4)]) await api.call('save_timesheet', { book_id: TH, employee_id: B.id, work_date: d, status: 'di_lam' });
await api.call('save_timesheet', { book_id: TH, employee_id: B.id, work_date: daysAgo(3), status: 'nghi_phep' });
for (const d of [d0, d1]) await api.call('save_timesheet', { book_id: TH, employee_id: Cc.id, work_date: d, status: d === d0 ? 'nua_ngay' : 'di_lam' });
await E('Không chấm công ngày tương lai', () => api.call('save_timesheet', { book_id: TH, employee_id: B.id, work_date: '2099-01-01' }), 'chưa tới');

G('Doanh số người bán (báo cáo) và doanh thu nhân viên (lương)');
const kh = (await api.call('save_party', { book_id: TH, type: 'kh', name: 'Khách lẻ D' })).id;
await api.call('save_sales_order', { book_id: TH, request_id: rid(), customer_id: kh, order_date: today, staff: 'nguyễn d ', deliver_now: true,
  lines: [{ product_id: P, qty: 10, unit_price: 150000 }, { product_id: Q, qty: 2, unit_price: 100000 }] });
const rv = await api.call('save_staff_revenue', { book_id: TH, employee_id: D.id, rev_date: d1, amount: 3000000, note: 'Bán bộ ấm' });
await api.call('save_staff_revenue', { book_id: TH, employee_id: D.id, rev_date: today, amount: 2000000 });
await api.call('save_staff_revenue', { book_id: TH, id: rv.id, employee_id: D.id, rev_date: d1, amount: 3500000, note: 'Bán bộ ấm' });
await E('Không nhập doanh thu ngày chưa tới', () => api.call('save_staff_revenue', { book_id: TH, employee_id: D.id, rev_date: '2099-01-01', amount: 1 }), 'chưa tới');
await E('Doanh thu phải có số tiền', () => api.call('save_staff_revenue', { book_id: TH, employee_id: D.id, rev_date: today, amount: 0 }), 'số tiền');
const tmp = await api.call('save_staff_revenue', { book_id: TH, employee_id: A.id, rev_date: today, amount: 999 });
await api.call('delete_staff_revenue', { book_id: TH, id: tmp.id });
C('Đặt nhanh % doanh thu', (await api.call('set_revenue_pct', { book_id: TH, employee_id: D.id, pct: 3 })).revenue_pct, 3);

G('Bảng lương');
const ps = await api.call('create_paysheet', { book_id: TH, name: 'Lương tuần thử', from: d0, to: today });
C('Bảng lương có 4 người', ps.lines, 4);
const la = await line(ps.id, A.code);
C('Ngày công chuẩn: 6 ngày (gồm 1 ngày phép có lương, không tính 1 ngày không lương) × 250.000', la.base, 1500000);
C('Không còn làm thêm / thưởng / giảm trừ', [la.ot, la.bonus, la.deduction], [0, 0, 0]);
C('Ăn trưa 4 ngày đi làm có tick × 30.000', la.allowance, 120000);
C('Tổng lương A', la.total, 1620000);
C('Theo ca: (3 ca + 1 ngày phép có lương) × 200.000', (await line(ps.id, B.code)).total, 800000);
C('Theo giờ: (4 + 8) giờ × 30.000', (await line(ps.id, Cc.code)).total, 360000);
const ld = await line(ps.id, D.code);
C('Cố định + 3% doanh thu nhập tay (5.500.000)', [ld.base, ld.commission, ld.allowance, ld.total], [5000000, 165000, 0, 5165000]);
C('Chi tiết ghi doanh thu và %', [ld.breakdown.revenue, ld.breakdown.revenue_pct], [5500000, 3]);
await api.call('adjust_paysheet_line', { book_id: TH, id: la.id, adjust: 380000, note: 'Thưởng chuyên cần' });
await api.call('recalc_paysheet', { book_id: TH, id: ps.id });
const la2 = await line(ps.id, A.code);
C('Tính lại giữ khoản cộng tay', [la2.adjust, la2.total, la2.breakdown.adjust_note], [380000, 2000000, 'Thưởng chuyên cần']);
await api.call('close_paysheet', { book_id: TH, id: ps.id });
const sheet = await api.one('paysheets', TH, [['id', 'eq', ps.id]]);
C('Chốt: tổng và còn phải trả', [sheet.status_label, sheet.total, sheet.unpaid], ['Đã chốt', 8325000, 8325000]);
const exA = await api.one('expenses', TH, [['id', 'eq', (await line(ps.id, A.code)).expense_id]]);
C('Chốt sinh chi phí Lương nhóm Nhân sự', [exA.category, exA.expense_group, exA.amount], ['Lương', 'Nhân sự', 2000000]);
await E('Không sửa chấm công trong kỳ đã chốt', () => api.call('save_timesheet', { book_id: TH, employee_id: A.id, work_date: d1, shift_id: ca, status: 'nghi_phep' }), 'đã chốt');
await E('Không sửa doanh thu trong kỳ đã chốt', () => api.call('delete_staff_revenue', { book_id: TH, id: rv.id }), 'đã chốt');
await api.call('create_payment', { book_id: TH, request_id: rid(), kind: 'chi_phi', fund_id: fund, amount: 2000000, date: today, allocations: [{ doc_type: 'chi_phi', doc_id: exA.id, amount: 2000000 }] });
const la3 = await line(ps.id, A.code);
C('Trả lương A', [la3.paid, la3.unpaid], [2000000, 0]);
await E('Đã trả lương thì không hủy được', () => api.call('cancel_paysheet', { book_id: TH, id: ps.id }), 'hủy phiếu chi');
const pl = await api.call('rpt_overview', { book_id: TH, from: d0, to: today });
C('Lương vào chi phí vận hành', pl.expenses, 8325000);

const thang = await api.call('create_paysheet', { book_id: TH, name: 'Lương cả tháng', from: d0, to: '2099-12-31', employee_ids: [B.id] });
await api.call('close_paysheet', { book_id: TH, id: thang.id });
const exT = await api.one('expenses', TH, [['id', 'eq', (await line(thang.id, B.code)).expense_id]]);
C('Chốt trước hết kỳ: chi phí ghi ngày không quá hôm nay', exT.exp_date <= today, true);
await api.call('cancel_paysheet', { book_id: TH, id: thang.id });
C('Hủy bảng lương chưa trả: chi phí bị hủy', (await api.one('expenses', TH, [['id', 'eq', exT.id]])).voided, true);

G('Báo cáo');
const rs = await api.call('rpt_staff', { book_id: TH, from: d0, to: today });
C('Báo cáo nhân viên: doanh số, lãi gộp của D', (({ orders, revenue, gross_profit }) => [orders, revenue, gross_profit])(rs.find((x) => x.code === D.code)), [1, 1700000, 800000]);
const eod = await api.call('rpt_end_of_day', { book_id: TH, date: today });
C('Cuối ngày: doanh thu, số lần giao, chi lương', [eod.summary.revenue, eod.summary.deliveries, eod.summary.cash_out], [1700000, 1, 2000000]);
C('Cuối ngày: hàng bán theo mặt hàng', eod.products.map((x) => [x.name, x.qty]), [['Bình hút lộc', 10], ['Đĩa sứ', 2]]);

G('Quyền');
const nv = await api.user('nv@gomsu.vn');
await api.call('upsert_member', { book_id: TH, email: 'nv@gomsu.vn', role: 'staff', perms: { cham_cong: true } });
const F = await api.call('save_employee', { book_id: TH, name: 'Võ F', pay: { type: 'ca', rate: 180000 } });
api.as(nv);
await api.call('save_timesheet', { book_id: TH, employee_id: F.id, work_date: today, status: 'di_lam' });
C('Nhân viên có quyền chấm công chấm được', (await api.q('timesheets', TH, [['employee_id', 'eq', F.id]])).length, 1);
C('Nhân viên không xem được cách tính lương', (await api.one('employees', TH, [['id', 'eq', A.id]])).pay ?? null, null);
await E('Nhân viên không lập bảng lương', () => api.call('create_paysheet', { book_id: TH, from: d0, to: today }), 'Quản lý lương');
await E('Nhân viên không xem bảng lương', () => api.q('paysheets', TH), 'Quản lý lương');
await E('Nhân viên không nhập doanh thu', () => api.call('save_staff_revenue', { book_id: TH, employee_id: F.id, rev_date: today, amount: 1 }), 'Quản lý lương');

finish('Nhân viên · chấm công · bảng lương');
