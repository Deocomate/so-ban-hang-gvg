// Sổ công nợ / Thanh Hải Xưởng: ngay dưới bảng nhập hàng theo tháng có thêm TRẢ HÀNG (các dòng trả hàng nhập cho nhà cung cấp)
// và CHI PHÍ KHÁC (các khoản chi phí ghi nợ nhà cung cấp — như phiếu mua dịch vụ, cộng vào công nợ phải trả). Phiếu đã hủy không tính.
// Các khoản ghi nợ / giảm nợ trong năm (nợ cũ, chép từ sổ công nợ tay: lương, tiền vay, quảng cáo…) cũng nằm ở đây:
// khoản tăng nợ vào CHI PHÍ KHÁC, khoản giảm nợ (hàng trả theo sổ) vào TRẢ HÀNG — để tổng còn nợ khớp sổ công nợ.
import { allN, rnd, today } from '../lib/context.js';
import { requirePerm, can } from './access.js';

export function rpt_supplier_extras(p) {
  const b = p.book_id;
  requirePerm(b, 'xem_nhap_hang');
  const year = Number(p.year) || Number(today().slice(0, 4));
  const o = { b, s: p.supplier_id || '', d1: `${year}-01-01`, d2: `${year}-12-31` };
  // Đơn vị theo dòng đơn nhập gốc (nếu trả theo phiếu nhập) để khớp với bảng nhập hàng
  const returns = allN(`select x.id, r.id as return_id, r.code, r.return_date as day, r.reason, p.name as product_name,
      coalesce(nullif(l.unit_name, ''), p.unit) as unit, coalesce(nullif(l.unit_conv, 0), 1) as conv, x.qty as base_qty, x.unit_price
    from supplier_return_lines x join supplier_returns r on r.id = x.return_id join products p on p.id = x.product_id
      left join goods_receipt_lines gl on gl.id = x.receipt_line_id left join purchase_order_lines l on l.id = gl.po_line_id
    where r.book_id = @b and r.supplier_id = @s and r.cancelled_at is null and r.return_date between @d1 and @d2
    order by r.return_date, r.created_at, r.code`, o).map(({ conv, base_qty, unit_price, ...x }) => {
    // Giá trả lại trước giảm giá; giảm giá của phiếu ghi thành dòng âm bên dưới (tổng = số NCC phải trả lại)
    const qty = rnd(base_qty / conv, 4); const amount = rnd(base_qty * unit_price);
    return { ...x, qty, amount, price: qty ? rnd(amount / qty, 2) : 0 };
  });
  const disc = allN(`select id, code, return_date as day, discount from supplier_returns
    where book_id = @b and supplier_id = @s and cancelled_at is null and discount > 0 and return_date between @d1 and @d2`, o);
  for (const r of disc) {
    const at = returns.map((x) => x.return_id).lastIndexOf(r.id);
    returns.splice(at + 1, 0, { id: `disc:${r.id}`, return_id: r.id, code: r.code, day: r.day, product_name: 'Giảm giá trả hàng', unit: '', qty: 0, price: 0, amount: -rnd(r.discount) });
  }
  const adj = allN(`select id, code, debt_date as day, amount, note from opening_debts where book_id = @b and party_type = 'ncc' and party_id = @s and debt_date between @d1 and @d2 order by debt_date, created_at`, o);
  for (const a of adj.filter((x) => x.amount < 0)) {
    returns.push({ id: `od:${a.id}`, return_id: null, code: a.code, day: a.day, reason: null, product_name: a.note || 'Ghi giảm nợ', unit: '', qty: 0, price: 0, amount: rnd(-a.amount), adjust: true });
  }
  returns.sort((x, y) => (x.day < y.day ? -1 : x.day > y.day ? 1 : 0));
  const exps = can(b, 'xem_chi_phi') ? allN(`select e.id, e.code, e.exp_date as day, e.category, e.description, e.note, e.amount,
      coalesce((select sum(a.amount) from payment_allocations a join payments py on py.id = a.payment_id where a.doc_type = 'chi_phi' and a.doc_id = e.id and py.voided = 0), 0) as paid
    from expenses e where e.book_id = @b and e.supplier_id = @s and e.voided = 0 and e.split_of is null and e.exp_date between @d1 and @d2
    order by e.exp_date, e.created_at`, o) : [];
  const costs = [...exps, ...adj.filter((x) => x.amount > 0).map((a) => ({ id: `od:${a.id}`, code: a.code, day: a.day, category: 'Ghi nợ', description: a.note || 'Ghi nợ', amount: a.amount, paid: null, adjust: true }))]
    .sort((x, y) => (x.day < y.day ? -1 : x.day > y.day ? 1 : 0));
  return { year, returns, costs };
}
