// Bảng THANH TOÁN dưới màn hình Mua hàng → Thanh Hải Xưởng (như bảng tính sổ công nợ): các phiếu trả tiền nhà cung cấp trong năm.
// Số tiền = số đã chuyển; Thực trả = số trừ vào công nợ. Tiền chuyển từ tài khoản công ty tính sau trừ 8% (chia 1,08).
import { allN, oneN, rnd, today } from '../lib/context.js';
import { requirePerm } from './access.js';

export const VAT_DIV = 1.08;
export const isCompany = (name) => /công ty|cty/i.test(String(name || ''));
// Số đã chuyển từ số thực trả (cộng lại 8%): làm tròn về nghìn khi chỉ lệch do làm tròn lúc chia (18.518.519 → 20.000.000)
export const grossOf = (paid) => { const g = paid * VAT_DIV; const k = Math.round(g / 1000) * 1000; return Math.abs(g - k) < VAT_DIV ? k : rnd(g); };

// "Lý Phương Hoa (chuyển 170.000.000, tính 157.407.407 sau trừ 8%) – sổ công nợ Mai T3/2026" → số chuyển 170.000.000, ghi chú "Lý Phương Hoa"
export function parsePayNote(note) {
  const s = String(note || '');
  const m = s.match(/chuyển\s+([\d.,]+)/i);
  const gross = m ? Number(m[1].replace(/[.,]/g, '')) || null : null;
  const text = s.replace(/\s*\(chuyển[^)]*\)/i, '').replace(/\s*[–-]\s*sổ công nợ.*$/i, '').trim();
  return { gross, text };
}

export function rpt_supplier_pays(p) {
  const b = p.book_id;
  requirePerm(b, 'xem_nhap_hang');
  const year = Number(p.year) || Number(today().slice(0, 4));
  const o = { b, s: p.supplier_id, d1: `${year}-01-01`, d2: `${year}-12-31` };
  const rows = allN(`select p.id, p.code, p.pay_date as day, p.kind, f.name as fund, p.amount, p.note from payments p join funds f on f.id = p.fund_id
    where p.book_id = @b and p.party_type = 'ncc' and p.party_id = @s and p.voided = 0 and p.kind in ('tra_ncc', 'ncc_hoan') and p.pay_date between @d1 and @d2
    order by p.pay_date, p.created_at`, o);
  // Ngày phiếu trả tiền gần nhất (mọi năm): các lần nhập sau ngày này mới tự tính "mặc định đã trả" theo nơi nhận tiền của khách
  const last = oneN(`select max(pay_date) as d from payments where book_id = @b and party_type = 'ncc' and party_id = @s and voided = 0 and kind = 'tra_ncc'`, o).d;
  return {
    year, last_pay_date: last || null,
    pays: rows.map((r) => {
      const { gross, text } = parsePayNote(r.note);
      const sign = r.kind === 'ncc_hoan' ? -1 : 1;
      const paid = sign * r.amount;
      const amount = sign * (gross ?? (isCompany(r.fund) ? grossOf(r.amount) : r.amount));
      return { id: r.id, code: r.code, day: r.day, fund: r.fund, amount, paid, note: text || null, refund: sign < 0 };
    }),
  };
}
