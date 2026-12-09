// Công nợ khách theo từng chứng từ, tính cả tiền khách đã trả mà chưa gắn chứng từ cụ thể (v_kh_debts):
// tiền cọc / các đợt trả cho đơn đặt hàng trừ vào các hóa đơn HD của đơn, phiếu thu chung của khách trừ vào chứng từ cũ nhất trước.
// Dùng ở mọi chỗ xem "Đã thu / Còn nợ / Tuổi nợ" của từng hóa đơn để khớp đúng số khách đã trả thực tế.
import { useMemo } from 'react';
import { useQ } from './store.jsx';
import { progressStatement, payRatio } from './pay-term.js';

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

// Đơn thanh toán theo tiến độ giao hàng: công nợ tính như bảng đối chiếu công nợ của đơn — mỗi chuyến (hóa đơn HD) chỉ đến hạn
// ratio % giá trị hàng (+ cước của chuyến), tiền cọc giữ lại không trừ; tiền thanh toán, cọc đã cấn trừ và quyết toán trừ / cộng theo chuyến cũ nhất trước.
// Trả về: orderIds (các đơn theo tiến độ, bỏ khỏi v_kh_debts) và rows (dòng công nợ từng chuyến còn phải thu, cùng dạng v_kh_debts).
export function useProgressDebts(enabled = true, partyId = null) {
  const os = useQ('sales_orders', [['pay_term', 'eq', 'don_lon'], ['status', 'neq', 'huy'], ...(partyId ? [['customer_id', 'eq', partyId]] : [])], 'order_date', 5000, enabled);
  const ids = (os.data || []).map((o) => o.id);
  const on = enabled && ids.length > 0;
  const invs = useQ('order_invoices', [['order_id', 'in', ids]], 'delivery_date', 20000, on);
  const pays = useQ('doc_payments', [['doc_id', 'in', ids]], 'pay_date', 20000, on);
  const adjs = useQ('order_adjustments', [['order_id', 'in', ids]], 'adj_date', 20000, on);
  const custs = useQ('customers', partyId ? [['id', 'eq', partyId]] : [], 'name', 10000, on);
  return useMemo(() => {
    const ready = !enabled || (!!os.data && (!ids.length || (!!invs.data && !!pays.data && !!adjs.data && !!custs.data)));
    const error = os.error || invs.error || pays.error || adjs.error || custs.error;
    if (!ready) return { ready, error, orderIds: new Set(), rows: [] };
    const credit = Object.fromEntries((custs.data || []).map((c) => [c.id, Number(c.credit_days) || 0]));
    const rows = [];
    for (const o of os.data || []) {
      const st = progressStatement({ ratio: payRatio(o), invoices: (invs.data || []).filter((x) => x.order_id === o.id),
        pays: (pays.data || []).filter((p) => p.doc_id === o.id), adjustments: (adjs.data || []).filter((a) => a.order_id === o.id) });
      const inv = Object.fromEntries((invs.data || []).filter((x) => x.order_id === o.id).map((x) => [x.id, x]));
      // Quyết toán: đưa phần chưa đến hạn của các chuyến cũ nhất vào số đến hạn
      let settle = st.settled; let pay = st.paid + st.offset;
      for (const tr of st.trips) {
        const add = Math.max(Math.min(settle, tr.value - tr.due), 0); settle -= add;
        const due = tr.due + add; const got = Math.max(Math.min(pay, due), 0); pay -= got;
        if (due - got < 0.5) continue;
        const d = inv[tr.id] || {};
        const dueDate = addDays(tr.date, credit[o.customer_id] || 0);
        rows.push({ book_id: o.book_id, doc_type: 'hoa_don', doc_id: tr.id, code: tr.code, doc_date: tr.date, debt_date: tr.date, party_id: o.customer_id, party_type: 'kh',
          order_id: o.id, order_code: o.code, total: tr.value, due_now: due, paid_net: got, paid_all: got, remaining_due: due - got, debt_left: due - got,
          due_date: dueDate, status: d.order_status || o.status, ratio: st.ratio, progress: true });
      }
    }
    return { ready, error, orderIds: new Set(ids), rows };
  }, [enabled, os.data, invs.data, pays.data, adjs.data, custs.data]);
}
const addDays = (iso, n) => { const t = new Date(`${String(iso).slice(0, 10)}T00:00:00Z`); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
