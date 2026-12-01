// Chấm công theo tháng (giao diện như app lịch công việc): nhân viên tự chấm trên trang riêng, chủ cửa hàng xem công và lương cả nhóm.
// Chấm theo ngày (đủ công / nửa ngày / nghỉ có phép có lương / nghỉ có phép không lương), không ghi giờ vào / ra.
// Quyền: nhân viên chỉ thấy và chấm của chính mình (hồ sơ nhân viên gắn với tài khoản đăng nhập), không tự đổi tick ăn trưa;
// người có quyền "Chấm công" thấy và sửa của mọi người; chỉ chủ cửa hàng (Quản lý sổ) thấy lương của người khác.
// Dùng chung bản ghi chấm công với bảng lương: chốt bảng lương thì ngày trong kỳ bị khóa với tất cả mọi người.
import { ctx, fail, one, all, nz, today, json, addDays, addMonths, inList } from '../lib/context.js';
import { requirePerm, can } from './access.js';
import { calcPay, writeTimesheet, removeTimesheet, staffSettings } from './staff.js';

// Hồ sơ nhân viên của người đang đăng nhập trong sổ này (nếu có)
export const myEmployee = (b) => one(`select * from employees where book_id = ? and user_id = ? and active = 1 order by created_at limit 1`, b, ctx.uid);
const NOT_LINKED = 'Tài khoản của bạn chưa gắn với hồ sơ nhân viên — nhờ chủ cửa hàng gắn ở Nhân viên › Danh sách nhân viên (ô "Tài khoản đăng nhập")';

// Được ghi chấm công cho nhân viên này không: người có quyền chấm công, hoặc chính người đó
function writer(b, employeeId) {
  requirePerm(b, null);
  if (can(b, 'cham_cong')) return { self: false };
  const me = myEmployee(b);
  if (me && me.id === employeeId) return { self: true };
  fail(me ? 'Bạn chỉ chấm công được cho chính mình' : NOT_LINKED, 403);
}

export function att_month(p) {
  const b = p.book_id;
  requirePerm(b, null);
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(p.month || '') ? p.month : today().slice(0, 7);
  const from = `${month}-01`;
  const to = addDays(addMonths(from, 1), -1);
  const me = myEmployee(b);
  const manage = can(b, 'cham_cong'); const owner = can(b, 'quan_ly_luong');
  // Người quản lý thấy nhân viên đang làm + người đã nghỉ nhưng còn chấm công trong tháng
  const emps = manage
    ? all(`select * from employees e where book_id = ? and (active = 1 or exists (select 1 from timesheets t where t.employee_id = e.id and t.work_date between ? and ?))
      order by active desc, code`, b, from, to)
    : me ? [me] : [];
  const ids = emps.map((e) => e.id);
  const entries = ids.length ? all(`select t.id, t.employee_id, t.work_date, t.shift_id, t.status, t.hours, t.note, t.self_marked, t.no_lunch,
      s.name as shift_name, s.start_time, s.end_time
    from timesheets t left join shifts s on s.id = t.shift_id where t.employee_id in ${inList(ids)} and t.work_date between ? and ?
    order by t.work_date, s.start_time`, ...ids, from, to) : [];
  const locks = ids.length ? all(`select l.employee_id, s.period_from, s.period_to, s.code from paysheet_lines l join paysheets s on s.id = l.paysheet_id
    where s.status = 'chot' and s.period_from <= ? and s.period_to >= ? and l.employee_id in ${inList(ids)}`, to, from, ...ids) : [];
  const schedules = ids.length ? all(`select w.employee_id, w.weekday, w.shift_id, s.name, s.start_time, s.end_time from work_schedules w
    join shifts s on s.id = w.shift_id where s.active = 1 and w.employee_id in ${inList(ids)} order by s.start_time`, ...ids) : [];
  // Doanh thu nhân viên trong tháng: người quản lý lương thấy của mọi người, nhân viên thấy của chính mình
  const revIds = ids.filter((id) => owner || id === me?.id);
  const revenues = revIds.length ? all(`select id, employee_id, rev_date, amount, note from staff_revenues where employee_id in ${inList(revIds)} and rev_date between ? and ?
    order by rev_date desc, created_at desc`, ...revIds, from, to) : [];
  const people = emps.map((e) => {
    const c = calcPay(b, e, from, to);
    const mine = entries.filter((t) => t.employee_id === e.id);
    const showPay = owner || e.id === me?.id;
    return {
      id: e.id, code: e.code, name: e.name, title: e.title, active: !!e.active, linked: !!e.user_id, is_me: e.id === me?.id,
      summary: { ...c.detail, rate: undefined, revenue: showPay ? c.detail.revenue : null, revenue_pct: showPay ? c.detail.revenue_pct : null,
        self_count: mine.filter((t) => t.self_marked).length, marked_days: new Set(mine.map((t) => t.work_date)).size },
      pay: showPay ? { type: c.detail.type, rate: c.detail.rate, base: c.base, revenue_share: c.commission, lunch: c.allowance, total: c.total } : null,
    };
  });
  const payslips = me ? all(`select l.id, s.code, s.name, s.period_from, s.period_to, s.status, l.base, l.ot, l.bonus, l.commission, l.allowance, l.deduction, l.adjust,
      l.total, l.paid, l.unpaid, l.breakdown
    from v_paysheet_lines l join paysheets s on s.id = l.paysheet_id where l.employee_id = ? and s.status <> 'huy' order by s.period_from desc limit 12`, me.id)
    .map((x) => ({ ...x, breakdown: json(x.breakdown) })) : [];
  const st = staffSettings(b);
  return {
    month, from, to, today: today(), me_id: me?.id || null, can_manage: manage, can_pay: owner,
    linked: !!me, employees: people, entries, locks, schedules, revenues,
    shifts: all(`select id, name, start_time, end_time, hours from shifts where book_id = ? and active = 1 order by start_time`, b),
    payslips, settings: { std_hours: st.std_hours, lunch_rate: st.lunch_rate || 0, std_days: st.std_days },
  };
}

// Chấm một ngày (bấm ô trên lưới tháng). status 'xoa' = về "Chưa chấm".
export function att_save_day(p) {
  const b = p.book_id;
  const { self } = writer(b, p.employee_id);
  const d = p.work_date;
  const sid = nz(p.shift_id);
  const prev = one(`select * from timesheets where employee_id = ? and work_date = ? and coalesce(shift_id, '') = ?`, p.employee_id, d, sid || '');
  if (p.status === 'xoa') {
    if (prev) removeTimesheet(prev);
    return { removed: !!prev };
  }
  // Nhân viên không tự đổi tick ăn trưa (ảnh hưởng tiền lương): giữ nguyên như quản lý đã chấm
  const keepLunch = prev ? !prev.no_lunch : true;
  const lunch = self || typeof p.lunch !== 'boolean' ? keepLunch : p.lunch;
  return writeTimesheet(b, { employee_id: p.employee_id, work_date: d, shift_id: sid, status: p.status, note: p.note ?? prev?.note ?? null, lunch });
}

export function att_delete(p) {
  const t = one(`select * from timesheets where id = ?`, p.id);
  if (!t) fail('Không tìm thấy dòng chấm công');
  writer(t.book_id, t.employee_id);
  return removeTimesheet(t);
}
