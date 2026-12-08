// Công nợ khách theo từng chứng từ, tính cả tiền khách đã trả mà chưa gắn chứng từ cụ thể (v_kh_debts):
// tiền cọc / các đợt trả cho đơn đặt hàng trừ vào các hóa đơn HD của đơn, phiếu thu chung của khách trừ vào chứng từ cũ nhất trước.
// Dùng ở mọi chỗ xem "Đã thu / Còn nợ / Tuổi nợ" của từng hóa đơn để khớp đúng số khách đã trả thực tế.
import { useMemo } from 'react';
import { useQ } from './store.jsx';

// filters: lọc thêm (vd. theo khách, theo đơn); chỉ lấy chứng từ có tiền được trừ thêm (credited > 0)
export function useKhCredits(filters = [], enabled = true) {
  const q = useQ('kh_debts', [...filters, ['credited', 'gt', 0]], 'debt_date', 10000, enabled);
  const map = useMemo(() => new Map((q.data || []).map((d) => [d.doc_id, d])), [q.data]);
  return { map, ready: !enabled || !!q.data || !!q.error, error: q.error };
}

// Áp số đã thu / còn nợ sau khi trừ tiền chưa gắn chứng từ vào một dòng hóa đơn (đơn bán ngay hoặc hóa đơn HD)
export function withCredit(row, d) {
  if (!d || !(d.credited > 0)) return row;
  const debt = Math.max(Math.round(d.debt_left), 0);
  return { ...row, paid_net: d.paid_all, paid: d.paid_all, receivable: debt, debt, remaining_to_pay: debt, credited: d.credited,
    overdue_days: debt > 0 ? row.overdue_days : 0, is_late: debt > 0 ? row.is_late : false,
    ...(row.payment_status ? { payment_status: debt > 0 ? 'thanh_toan_mot_phan' : 'da_thanh_toan_du' } : {}) };
}
