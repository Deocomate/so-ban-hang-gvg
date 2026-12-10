// Hàng khoan lỗ / có lỗ (vd. "Ngói âm 27 xanh đồng khoan 1 lỗ") theo mã gốc cùng tên bỏ chữ "khoan … lỗ" / "có lỗ", cùng đơn vị:
// định mức, quy cách, đặc điểm lấy y mã gốc; giá bán các mức, giá đơn vị quy đổi, bảng giá và giá vốn = mã gốc + 500 đ mỗi đơn vị.
// Tự chạy khi lưu hàng (mã gốc hoặc mã có lỗ), sửa nhanh giá, sửa bảng giá, và một lần cho cả sổ khi nâng cấp.
import { ctx, all, run, rnd, json, nowIso, PRICE_KEYS } from '../lib/context.js';
import { can } from './access.js';
import { costMethod, fixedCostOf, setFixedCost, setAvgCost } from './costing.js';
import { saveUnits } from './stock.js';

export const HOLE_EXTRA = 500;
const SPEC_KEYS = ['category', 'brand', 'pattern', 'size', 'color', 'material', 'pack_unit', 'units_per_pack', 'pack_weight', 'unit_weight',
  'norm_m2', 'norm_m', 'width', 'length', 'dim_unit'];
const HOLE_RE = /\s+(?:khoan\s+(?:\d+\s+)?lỗ|có\s+(?:\d+\s+)?lỗ|\d+\s+lỗ)(?=\s|$)/iu;
const key = (name, unit) => `${String(name).replace(/\s+/g, ' ').trim().toLowerCase()}|${String(unit ?? '').toLowerCase()}`;
const isHole = (name) => HOLE_RE.test(name || '');

// Tên mã gốc có thể có: bỏ đúng cụm chữ lỗ (giữ phần sau, vd. kích thước), hoặc chỉ lấy phần trước cụm chữ lỗ
function baseNames(name) {
  const m = HOLE_RE.exec(name);
  if (!m) return [];
  const cut = `${name.slice(0, m.index)}${name.slice(m.index + m[0].length)}`.replace(/\s+/g, ' ').trim();
  const head = name.slice(0, m.index).trim();
  return [...new Set([cut, head])].filter(Boolean);
}

// Các cặp [mã gốc, mã có lỗ] của sổ; ids: chỉ những cặp có một trong các mã này
function pairs(b, ids) {
  const prods = all(`select * from products where book_id = ? and is_kit = 0 and product_type <> 'dich_vu'`, b);
  const bases = new Map();
  for (const p of prods) {
    if (p.name.includes('lỗ')) continue;
    const k = key(p.name, p.unit);
    const cur = bases.get(k);
    if (!cur || (!cur.active && p.active)) bases.set(k, p);
  }
  const want = ids ? new Set(ids) : null;
  const out = [];
  for (const h of prods) {
    if (!isHole(h.name)) continue;
    const base = baseNames(h.name).map((n) => bases.get(key(n, h.unit))).find(Boolean);
    if (base && (!want || want.has(h.id) || want.has(base.id))) out.push([base, h]);
  }
  return out;
}

const baseCost = (b, p) => (costMethod(b) === 'fixed' ? fixedCostOf(p) : p.on_hand > 0 ? p.stock_value / p.on_hand : p.last_cost);

function syncOne(b, base, h, { cost }) {
  const plus = (v) => (Number(v) > 0 ? rnd(Number(v) + HOLE_EXTRA, 2) : null);
  const set = Object.fromEntries(SPEC_KEYS.map((k) => [k, base[k]]));
  for (const k of PRICE_KEYS) if (plus(base[k]) != null) set[k] = plus(base[k]);
  const keys = Object.keys(set);
  run(`update products set ${keys.map((k) => `${k} = ?`).join(', ')}, updated_at = ? where id = ?`, ...keys.map((k) => set[k]), nowIso(), h.id);
  // Đơn vị quy đổi: như mã gốc, giá ghi riêng của từng đơn vị cộng 500 đ × số viên quy đổi
  const units = all(`select * from product_units where product_id = ? order by sort, conv`, base.id);
  if (units.length) {
    saveUnits(b, h.id, h.unit, units.map((u) => ({ name: u.name, conv: u.conv, sell_direct: u.sell_direct,
      prices: json(u.prices, []).map((x) => (x == null ? null : rnd(Number(x) + HOLE_EXTRA * u.conv, 2))) })));
  }
  // Bảng giá: bảng nào có giá mã gốc thì mã có lỗ = giá đó + 500 đ
  run(`insert into price_book_items (price_book_id, product_id, price) select price_book_id, ?, price + ? from price_book_items where product_id = ?
    on conflict (price_book_id, product_id) do update set price = excluded.price`, h.id, HOLE_EXTRA, base.id);
  // Giá vốn: chỉ khi người sửa được xem giá vốn (hoặc khi nâng cấp) và mã gốc đã có giá vốn
  if (!cost) return;
  const c = baseCost(b, base);
  if (!(c > 0)) return;
  const target = rnd(c + HOLE_EXTRA, 2);
  // Sổ đã khóa ngày hôm nay thì không ghi được dòng sửa giá vốn: bỏ qua phần giá vốn, không chặn việc lưu
  try {
    setFixedCost(b, h.id, target);
    if (costMethod(b) === 'avg') setAvgCost(b, h.id, target);
  } catch (e) { console.warn(`Không đổi được giá vốn hàng có lỗ ${h.sku}: ${e.message}`); }
}

// Đồng bộ các mã có lỗ của sổ theo mã gốc; ids = các mã vừa sửa (mã gốc hoặc mã có lỗ), bỏ trống = cả sổ
export function syncHoleProducts(b, ids = null, { system = false } = {}) {
  const cost = system || can(b, 'xem_gia_von');
  let n = 0;
  for (const [base, h] of pairs(b, ids)) {
    if (system) {
      // Nâng cấp: mã nào lỗi (vd. sổ đã khóa ngày) thì bỏ qua mã đó, không chặn khởi động
      try { syncOne(b, base, h, { cost }); n++; } catch (e) { console.warn(`Bỏ qua đồng bộ hàng có lỗ ${h.sku}: ${e.message}`); }
    } else { syncOne(b, base, h, { cost }); n++; }
  }
  return n;
}

// Chạy một lần cho mọi sổ khi nâng cấp CSDL (quyền như quản lý sổ, không gắn người dùng)
export function syncAllHoleProducts() {
  const saved = ctx.members;
  try {
    let n = 0;
    for (const { id } of all(`select id from books`)) {
      ctx.members = new Map([[id, { role: 'owner', perms: {} }]]);
      n += syncHoleProducts(id, null, { system: true });
    }
    return n;
  } finally { ctx.members = saved; }
}
