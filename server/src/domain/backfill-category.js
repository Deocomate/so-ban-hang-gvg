// Lập bù phiếu nhập cho một nhóm hàng đã bán mà chưa có phiếu nhập (hàng 100% nhập từ NCC), vd. ngói âm dương năm 2026 → Thanh Hải - Xưởng.
// Phần thiếu của từng mặt hàng = số tồn kho đang âm do bán vượt số đã nhập (tồn đầu kỳ âm của năm trước không tính), nên hàng đã có
// phiếu nhập (nhập thường, tự nhập khi NCC giao thẳng, lập từ hóa đơn) không bao giờ bị nhập lại; chạy lại lần nữa không lập thêm.
// Phần thiếu gán cho các hóa đơn gần nhất trước (lùi dần), mỗi hóa đơn một phiếu nhập cùng ngày hóa đơn, gắn hóa đơn nguồn,
// giá nhập theo lần nhập gần nhất từ NCC đó (chưa có thì giá vốn gần nhất của mặt hàng).
// Kèm theo: đơn nhập của NCC đã xóa (mã có {DEL}) chuyển sang NCC này. dry_run (mặc định): chỉ liệt kê, không ghi.
import { ctx, fail, one, all, run, uuid, rnd, asDate } from '../lib/context.js';
import { isOwner } from './access.js';
import { save_purchase_order } from './purchases.js';
import { moveDocPayments } from './cash.js';

export function backfill_category_purchases(p) {
  const b = p.book_id;
  if (!isOwner(b)) fail('Chỉ chủ sổ được lập bù phiếu nhập');
  const dry = p.dry_run !== false;
  const from = asDate(p.from) || fail('Thiếu ngày bắt đầu');
  const sup = one(`select * from suppliers where id = ? and book_id = ?`, p.supplier_id, b) || fail('Không tìm thấy nhà cung cấp');
  const match = String(p.category_match || '').trim().toLowerCase();
  if (!match) fail('Thiếu nhóm hàng');
  const prods = all(`select id, sku, name, category, last_cost from products where book_id = ? and is_kit = 0 and coalesce(product_type, '') <> 'dich_vu'`, b)
    .filter((x) => (x.category || '').toLowerCase().includes(match));
  const lastPrice = (pid) => one(`select gl.unit_cost from goods_receipt_lines gl join goods_receipts g on g.id = gl.receipt_id join purchase_orders po on po.id = g.po_id
    where gl.product_id = ? and po.supplier_id = ? and g.cancelled_at is null order by g.receipt_date desc, g.created_at desc limit 1`, pid, sup.id)?.unit_cost;
  const byDel = new Map(); // hóa đơn → [{product_id, qty, price}]
  for (const pr of prods) {
    const start = one(`select coalesce(sum(qty), 0) as s from stock_moves where product_id = ? and move_date < ?`, pr.id, from).s;
    const moves = all(`select qty, doc_type, doc_id, move_date from stock_moves where product_id = ? and move_date >= ? order by move_date, id`, pr.id, from);
    let need = -(Math.max(start, 0) + moves.reduce((s, m) => s + m.qty, 0));
    if (need <= 1e-6) continue;
    const price = lastPrice(pr.id) ?? pr.last_cost ?? 0;
    for (const m of [...moves].reverse()) {
      if (need <= 1e-6) break;
      if (m.doc_type !== 'giao' || m.qty >= 0) continue;
      const q = Math.min(need, -m.qty); need -= q;
      const list = byDel.get(m.doc_id) || []; list.push({ product_id: pr.id, sku: pr.sku, qty: rnd(q, 4), price }); byDel.set(m.doc_id, list);
    }
  }
  const items = []; const skipped = [];
  for (const [did, lines] of byDel) {
    const d = one(`select d.id, d.code, d.delivery_date, o.id as order_id, o.code as order_code, o.kind from deliveries d join sales_orders o on o.id = d.order_id where d.id = ?`, did);
    if (!d) continue;
    const item = { invoice: d.code, order: d.order_code, date: d.delivery_date, lines: lines.length, qty: rnd(lines.reduce((s, l) => s + l.qty, 0), 4),
      value: Math.round(lines.reduce((s, l) => s + l.qty * l.price, 0)) };
    if (dry) { items.push(item); continue; }
    try {
      const r = ctx.db.transaction(() => save_purchase_order({ book_id: b, request_id: uuid(), mode: 'nhap', supplier_id: sup.id, order_date: d.delivery_date, status: 'xac_nhan',
        receive_now: true, note: `Lập bù: ${p.category_label || 'hàng'} bán theo hóa đơn ${d.code} (đơn ${d.order_code}), NCC ${sup.name}`,
        src_order_id: d.kind === 'dat_hang' ? null : d.order_id, src_delivery_id: d.kind === 'dat_hang' ? d.id : null,
        lines: lines.map((l) => ({ product_id: l.product_id, qty: l.qty, unit_price: l.price })) }))();
      items.push({ ...item, receipt: r.code });
    } catch (e) { skipped.push({ ...item, reason: e.message }); }
  }
  items.sort((x, y) => (x.date < y.date ? -1 : 1));
  // Đơn nhập còn mang NCC đã xóa trên KiotViet (mã {DEL}) chuyển sang NCC này
  const moved = [];
  for (const po of all(`select po.id, po.code, s.name from purchase_orders po join suppliers s on s.id = po.supplier_id where po.book_id = ? and s.code like '%{DEL}%' and po.status <> 'huy'`, b)) {
    if (!dry) { moveDocPayments(b, 'don_mua', po.id, po.code, sup.id, 'nhà cung cấp'); run(`update purchase_orders set supplier_id = ? where id = ?`, sup.id, po.id); }
    moved.push(`${po.code} (${po.name})`);
  }
  return { dry_run: dry, supplier: sup.name, products: prods.length, count: items.length, total_qty: rnd(items.reduce((s, x) => s + x.qty, 0), 4),
    total_value: items.reduce((s, x) => s + x.value, 0), items, skipped, moved, backup_file: p.backup_file ?? null };
}
