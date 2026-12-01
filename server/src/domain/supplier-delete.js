// Xóa nhà cung cấp. NCC chưa có chứng từ nào thì xóa thẳng. Còn dữ liệu liên kết thì xem trước từng bước (bảng, số bản ghi,
// ảnh hưởng tới tồn kho / sổ quỹ / công nợ), rồi chạy lần lượt từ bảng con lên bảng NCC trong một giao dịch: lỗi ở bước nào thì
// không bước nào được ghi. Máy chủ sao lưu CSDL trước khi xóa (BACKUP_FIRST trong rpc.js); trigger audit ghi nhật ký từng dòng bị xóa.
// Chi phí, hóa đơn đầu vào, khách hàng gắn NCC chỉ bỏ tên NCC (giữ lại số liệu lãi lỗ, thuế, khách).
import { fail, one, all, run, rnd, dmy, vnd } from '../lib/context.js';
import { requirePerm, setting } from './access.js';
import { dropDocMoves } from './costing.js';

const J = (x) => JSON.stringify(x);
const IN = '(select value from json_each(?))';
const ids = (sql, ...a) => all(sql, ...a).map((r) => r.id);

function supplierOf(p) {
  const s = one(`select * from suppliers where id = ? and book_id = ?`, p.id, p.book_id);
  if (!s) fail('Không tìm thấy nhà cung cấp');
  return s;
}

// Mọi bản ghi giữ NCC này, chia theo bước xóa
function collect(b, sid) {
  const pos = ids(`select id from purchase_orders where book_id = ? and supplier_id = ?`, b, sid);
  const rets = ids(`select id from supplier_returns where book_id = ? and (supplier_id = ? or po_id in ${IN})`, b, sid, J(pos));
  const recs = ids(`select id from goods_receipts where po_id in ${IN}`, J(pos));
  const debts = ids(`select id from opening_debts where book_id = ? and party_type = 'ncc' and party_id = ?`, b, sid);
  const exps = ids(`select id from expenses where book_id = ? and supplier_id = ?`, b, sid);
  // Phiếu chi chỉ để trả chi phí (gắn khoản chi phí, hoặc mọi phân bổ là chi phí): giữ lại thành phiếu chi phí không ghi NCC,
  // quỹ và khoản chi phí không đổi. Các phiếu thu chi khác của NCC bị xóa.
  const pays = all(`select p.id, p.code, p.direction, p.amount, p.fund_id, p.pay_date, p.voided,
      (exists (select 1 from expenses e where e.settled_payment_id = p.id)
        or (exists (select 1 from payment_allocations a where a.payment_id = p.id)
          and not exists (select 1 from payment_allocations a where a.payment_id = p.id and a.doc_type <> 'chi_phi'))) as keep
    from payments p where p.book_id = ? and p.party_type = 'ncc' and p.party_id = ?`, b, sid);
  const payDel = pays.filter((x) => !x.keep);
  const payKeep = pays.filter((x) => x.keep).map((x) => x.id);
  // Phân bổ của phiếu khác (không thuộc NCC này) vào đơn nhập / nợ đầu kỳ sắp xóa
  const allocs = ids(`select a.id from payment_allocations a where a.doc_id in ${IN} and a.payment_id not in ${IN}`, J([...pos, ...debts]), J(payDel.map((x) => x.id)));
  const soLinks = one(`select count(*) as n from sales_order_lines where po_line_id in (select id from purchase_order_lines where po_id in ${IN})`, J(pos)).n;
  const taxInv = one(`select count(*) as n from tax_invoices where supplier_id = ?`, sid).n;
  const custs = one(`select count(*) as n from customers where supplier_id = ?`, sid).n;
  return { pos, rets, recs, debts, exps, payDel, payKeep, allocs, soLinks, taxInv, custs };
}

const lineCount = (tbl, col, list) => one(`select count(*) as n from ${tbl} where ${col} in ${IN}`, J(list)).n;

// Tồn kho thay đổi khi bỏ dòng sổ kho của phiếu nhập (giảm) và phiếu trả hàng nhập (tăng lại)
function stockImpact(b, x) {
  return all(`select m.product_id, p.sku, p.name, p.on_hand, -sum(m.qty) as change from stock_moves m join products p on p.id = m.product_id
    where m.book_id = ? and ((m.doc_type = 'nhap' and m.doc_id in ${IN}) or (m.doc_type = 'tra_ncc' and m.doc_id in ${IN}))
    group by m.product_id having round(sum(m.qty), 6) <> 0 order by p.sku`, b, J(x.recs), J(x.rets))
    .map((r) => ({ sku: r.sku, name: r.name, on_hand: r.on_hand, change: rnd(r.change, 6), after: rnd(r.on_hand + r.change, 6) }));
}

// Số dư quỹ thay đổi khi xóa phiếu thu chi còn hiệu lực: phiếu chi xóa → quỹ tăng lại, phiếu thu xóa → quỹ giảm
function fundImpact(x) {
  const m = new Map();
  for (const p of x.payDel) {
    if (p.voided) continue;
    const d = p.direction === 'chi' ? p.amount : p.direction === 'thu' ? -p.amount : 0;
    m.set(p.fund_id, (m.get(p.fund_id) || 0) + d);
  }
  return [...m].filter(([, v]) => rnd(v)).map(([id, change]) => ({ fund: one(`select name from funds where id = ?`, id)?.name ?? '?', change: rnd(change) }));
}

function earliestDate(x) {
  const q = (sql, list) => (list.length ? one(sql.replace('$', IN), J(list)).d : null);
  return [
    q(`select min(order_date) as d from purchase_orders where id in $`, x.pos),
    q(`select min(receipt_date) as d from goods_receipts where id in $`, x.recs),
    q(`select min(return_date) as d from supplier_returns where id in $`, x.rets),
    q(`select min(debt_date) as d from opening_debts where id in $`, x.debts),
    q(`select min(pay_date) as d from payments where id in $`, x.payDel.map((p) => p.id)),
  ].filter(Boolean).sort()[0] ?? null;
}

// Các bước theo đúng thứ tự chạy (bảng con trước, bảng NCC cuối)
function plan(b, s, x) {
  const recLines = lineCount('goods_receipt_lines', 'receipt_id', x.recs);
  const retLines = lineCount('supplier_return_lines', 'return_id', x.rets);
  const poLines = lineCount('purchase_order_lines', 'po_id', x.pos);
  const payIds = x.payDel.map((p) => p.id);
  const payAllocs = lineCount('payment_allocations', 'payment_id', payIds);
  const stock = stockImpact(b, x);
  const funds = fundImpact(x);
  const steps = [
    { key: 'tra_ncc', table: 'supplier_returns, supplier_return_lines', label: 'Xóa phiếu trả hàng nhập (kèm dòng hàng)', count: x.rets.length, detail: retLines ? `${retLines} dòng hàng` : null,
      warn: x.rets.length ? 'Hàng đã trả NCC được tính lại vào tồn kho.' : null },
    { key: 'phieu_nhap', table: 'goods_receipts, goods_receipt_lines', label: 'Xóa phiếu nhập kho của các đơn nhập (kèm dòng hàng)', count: x.recs.length, detail: recLines ? `${recLines} dòng hàng` : null,
      warn: x.recs.length ? 'Hàng đã nhập bị trừ khỏi tồn kho; giá vốn được tính lại từ ngày phiếu nhập sớm nhất.' : null },
    { key: 'thu_chi', table: 'payments, payment_allocations', label: 'Xóa phiếu chi trả NCC / phiếu thu NCC hoàn tiền', count: x.payDel.length,
      detail: payAllocs ? `${payAllocs} dòng phân bổ` : null, warn: x.payDel.length ? 'Sổ quỹ thay đổi: tiền đã chi cho NCC được cộng lại vào quỹ.' : null },
    { key: 'phan_bo', table: 'payment_allocations', label: 'Bỏ phân bổ của phiếu thu chi khác vào đơn nhập / nợ đầu kỳ của NCC', count: x.allocs.length },
    { key: 'don_nhap', table: 'purchase_orders, purchase_order_lines', label: 'Xóa đơn nhập / đơn đặt xưởng (kèm dòng hàng)', count: x.pos.length,
      detail: [poLines && `${poLines} dòng hàng`, x.soLinks && `bỏ liên kết ${x.soLinks} dòng đơn bán`].filter(Boolean).join(', ') || null },
    { key: 'no_dau_ky', table: 'opening_debts', label: 'Xóa nợ đầu kỳ của NCC', count: x.debts.length },
    { key: 'chi_phi', table: 'expenses', label: 'Bỏ tên NCC khỏi khoản chi phí (giữ chi phí và phiếu chi)', count: x.exps.length,
      detail: x.payKeep.length ? `${x.payKeep.length} phiếu chi chuyển thành phiếu chi phí` : null },
    { key: 'hoa_don_vao', table: 'tax_invoices', label: 'Bỏ liên kết NCC khỏi hóa đơn đầu vào (giữ hóa đơn)', count: x.taxInv },
    { key: 'khach_hang', table: 'customers', label: 'Bỏ liên kết NCC khỏi khách hàng', count: x.custs },
  ].filter((st) => st.count > 0);
  steps.push({ key: 'ncc', table: 'suppliers', label: `Xóa nhà cung cấp ${s.code} — ${s.name}`, count: 1 });
  const bal = one(`select balance from v_suppliers where id = ?`, s.id)?.balance ?? 0;
  const lock = setting(b, 'lock_date') || null; const first = earliestDate(x);
  const warnings = [];
  if (rnd(bal) > 0) warnings.push(`Công nợ còn phải trả NCC ${vnd(bal)} sẽ không còn trong sổ.`);
  if (rnd(bal) < 0) warnings.push(`Khoản đã trả trước cho NCC ${vnd(-bal)} sẽ không còn trong sổ.`);
  const neg = stock.filter((r) => r.after < 0);
  if (neg.length) warnings.push(`${neg.length} mã hàng sẽ bị âm kho sau khi trừ hàng đã nhập: ${neg.slice(0, 5).map((r) => `${r.sku} (còn ${r.after})`).join(', ')}${neg.length > 5 ? '…' : ''}.`);
  if (lock && first && first <= lock) warnings.push(`Có chứng từ từ ngày ${dmy(first)}, trong kỳ đã khóa sổ (đến ${dmy(lock)}): số liệu các kỳ đã khóa sẽ thay đổi.`);
  return { steps, stock, funds, warnings, balance: rnd(bal) };
}

const linkedCount = (steps) => steps.filter((st) => st.key !== 'ncc').reduce((n, st) => n + st.count, 0);

export function supplier_delete_preview(p) {
  requirePerm(p.book_id, 'danh_muc');
  const s = supplierOf(p);
  const r = plan(p.book_id, s, collect(p.book_id, s.id));
  return { supplier: { id: s.id, code: s.code, name: s.name }, linked: linkedCount(r.steps), ...r };
}

export function delete_supplier(p) {
  const b = p.book_id;
  requirePerm(b, 'danh_muc');
  const s = supplierOf(p);
  const x = collect(b, s.id);
  const { steps } = plan(b, s, x);
  if (linkedCount(steps)) {
    requirePerm(b, 'owner');
    if (p.confirm !== true) fail('Nhà cung cấp còn dữ liệu liên kết — cần xác nhận quy trình xóa trước');
  }
  // 1. Phiếu trả hàng nhập: bỏ dòng sổ kho (tồn tăng lại), dòng hàng xóa theo khóa ngoại
  if (x.rets.length) {
    const from = one(`select min(return_date) as d from supplier_returns where id in ${IN}`, J(x.rets)).d;
    dropDocMoves(b, 'tra_ncc', x.rets, from);
    run(`delete from supplier_returns where id in ${IN}`, J(x.rets));
  }
  // 2. Phiếu nhập kho: bỏ dòng sổ kho (tồn giảm), tính lại giá vốn
  if (x.recs.length) {
    const from = one(`select min(receipt_date) as d from goods_receipts where id in ${IN}`, J(x.recs)).d;
    dropDocMoves(b, 'nhap', x.recs, from);
    run(`delete from goods_receipts where id in ${IN}`, J(x.recs));
  }
  // 3. Phiếu thu chi của NCC (phân bổ xóa theo khóa ngoại); giao dịch ngân hàng đã ghi bằng phiếu này quay về chờ ghi
  const payIds = J(x.payDel.map((q) => q.id));
  if (x.payDel.length) {
    for (const t of all(`select id, payment_ids from bank_txns where exists (select 1 from json_each(payment_ids) where value in ${IN})`, payIds)) {
      const rest = JSON.parse(t.payment_ids || '[]').filter((id) => !x.payDel.some((q) => q.id === id));
      if (rest.length) run(`update bank_txns set payment_ids = ? where id = ?`, J(rest), t.id);
      else run(`update bank_txns set status = 'cho_xu_ly', payment_ids = '[]', order_id = null, handled_by = null, handled_at = null, match_note = ? where id = ?`,
        `Phiếu của NCC ${s.code} đã xóa — giao dịch chờ ghi lại`, t.id);
    }
    run(`delete from doc_info where ref_type = 'payment' and ref_id in ${IN}`, payIds);
    run(`delete from payments where id in ${IN}`, payIds);
  }
  // 4. Phân bổ của phiếu khác vào chứng từ sắp xóa
  if (x.allocs.length) run(`delete from payment_allocations where id in ${IN}`, J(x.allocs));
  // 5. Đơn nhập (dòng hàng xóa theo khóa ngoại); dòng đơn bán gắn đơn đặt xưởng bỏ liên kết
  if (x.pos.length) {
    run(`update sales_order_lines set po_line_id = null where po_line_id in (select id from purchase_order_lines where po_id in ${IN})`, J(x.pos));
    run(`delete from purchase_orders where id in ${IN}`, J(x.pos));
  }
  // 6. Nợ đầu kỳ
  if (x.debts.length) run(`delete from opening_debts where id in ${IN}`, J(x.debts));
  // 7. Chi phí: bỏ tên NCC; phiếu chi trả chi phí thành phiếu chi phí không ghi NCC (quỹ, chi phí không đổi)
  if (x.payKeep.length) run(`update payments set kind = 'chi_phi', party_type = null, party_id = null where id in ${IN}`, J(x.payKeep));
  run(`update expenses set supplier_id = null where supplier_id = ?`, s.id);
  // 8-9. Hóa đơn đầu vào, khách hàng gắn NCC
  run(`update tax_invoices set supplier_id = null where supplier_id = ?`, s.id);
  run(`update customers set supplier_id = null where supplier_id = ?`, s.id);
  // 10. Nhà cung cấp
  run(`delete from suppliers where id = ?`, s.id);
  return { ok: true, code: s.code, steps: steps.map((st) => ({ key: st.key, label: st.label, count: st.count, done: true })), backup_file: p.backup_file ?? null };
}
