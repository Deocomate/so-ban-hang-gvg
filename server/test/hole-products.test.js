// Hàng khoan lỗ / có lỗ theo mã gốc: quy cách, định mức, đặc điểm như mã gốc; giá, bảng giá, giá vốn + 500 đ — chạy: node test/hole-products.test.js
import { freshDb, makeApi, suite, finish } from './harness.js';

freshDb();
const api = makeApi();
const { G, C } = suite();
const owner = await api.user('chu@gomsu.vn'); const staff = await api.user('nv@gomsu.vn');
api.as(owner);
const books = await api.call('bootstrap');
const TH = books.find((b) => b.short_name === 'TH').id;
await api.call('upsert_member', { book_id: TH, email: 'nv@gomsu.vn', role: 'staff', perms: { danh_muc: true } });
const get = (id) => api.sql(`select * from products where id = ?`, [id]).then((r) => r[0]);
const avg = async (id) => { const p = await get(id); return p.on_hand > 0 ? p.stock_value / p.on_hand : p.last_cost; };

G('1. Mã có lỗ lấy theo mã gốc');
const spec = { unit: 'Viên', units_per_pack: 100, pack_unit: 'thùng', unit_weight: 2.1, pack_weight: 210, norm_m2: 22, norm_m: 3.5,
  material: 'Gốm', size: '27', color: 'Xanh đồng', pattern: 'Trơn', category: 'Ngói', width: 18, length: 27 };
const g = await api.call('save_product', { book_id: TH, name: 'Ngói âm 27 xanh đồng', ...spec, price1: 10000, price2: 9000, price3: 0,
  cost: 6000, opening_qty: 1000, units: [{ name: 'Thùng', conv: 100, prices: [950000, null] }] });
const h = await api.call('save_product', { book_id: TH, name: 'Ngói âm 27 xanh đồng khoan 1 lỗ', unit: 'Viên', price1: 1, price3: 7777, cost: 5000, opening_qty: 200 });
let hp = await get(h.id);
C('Quy cách, định mức, đặc điểm như mã gốc', Object.fromEntries(Object.keys(spec).map((k) => [k, hp[k]])), spec);
C('Giá bán + 500 đ; mức giá mã gốc để trống thì giữ của mã có lỗ', [hp.price1, hp.price2, hp.price3], [10500, 9500, 7777]);
const units = (await api.sql(`select name, conv, prices from product_units where product_id = ?`, [h.id])).map((u) => [u.name, u.conv, JSON.parse(u.prices)]);
C('Đơn vị quy đổi như mã gốc, giá ghi riêng + 500 đ × số viên', units, [['Thùng', 100, [1000000, null]]]);
C('Giá vốn = mã gốc + 500 đ (tồn kho tính lại theo giá mới)', [await avg(h.id), hp.fixed_cost], [6500, 6500]);
C('Mã gốc không đổi', [(await get(g.id)).price1, await avg(g.id)], [10000, 6000]);

const d = await api.call('save_product', { book_id: TH, name: 'Diềm âm 27 xanh đồng sen bông - L180 x W190 x D8 - 1.34', unit: 'Viên', price1: 20000 });
const dh = await api.call('save_product', { book_id: TH, name: 'Diềm âm 27 xanh đồng sen bông có lỗ - L180 x W190 x D8 - 1.34', unit: 'Viên', price1: 0 });
const n1 = await api.call('save_product', { book_id: TH, name: 'Ngói dương 27 xanh đồng', unit: 'Viên', price1: 8000 });
const n2 = await api.call('save_product', { book_id: TH, name: 'Diềm dương 27 xanh đồng khoan lỗ', unit: 'Viên', price1: 30000 });
const n3 = await api.call('save_product', { book_id: TH, name: 'Ngói dương 27 xanh đồng khoan 1 lỗ', unit: 'Cái', price1: 30000 });
C('Tên có kích thước sau chữ "có lỗ" vẫn nhận đúng mã gốc', (await get(dh.id)).price1, 20500);
C('Không có mã gốc cùng tên / cùng đơn vị: giữ nguyên', [(await get(n2.id)).price1, (await get(n3.id)).price1, (await get(n1.id)).price1], [30000, 30000, 8000]);

G('2. Sửa mã gốc, bảng giá');
await api.call('save_product', { book_id: TH, id: g.id, name: 'Ngói âm 27 xanh đồng', ...spec, norm_m2: 23, price1: 11000, price2: 9000, units: [] });
hp = await get(h.id);
C('Sửa giá, định mức mã gốc: mã có lỗ theo', [hp.price1, hp.norm_m2], [11500, 23]);
await api.call('save_product', { book_id: TH, id: h.id, name: 'Ngói âm 27 xanh đồng khoan 1 lỗ', unit: 'Viên', price1: 99999 });
C('Sửa tay giá mã có lỗ: vẫn về đúng mã gốc + 500 đ', (await get(h.id)).price1, 11500);
await api.call('save_prices', { book_id: TH, rows: [{ id: g.id, price1: 12000 }] });
C('Sửa nhanh trên màn Bảng giá: mã có lỗ theo', (await get(h.id)).price1, 12500);
const pb = await api.call('save_price_book', { book_id: TH, name: 'Đại lý' });
await api.call('save_price_book_items', { book_id: TH, price_book_id: pb.id, rows: [{ product_id: g.id, price: 9800 }] });
const item = async () => (await api.sql(`select price from price_book_items where price_book_id = ? and product_id = ?`, [pb.id, h.id]))[0]?.price;
C('Bảng giá khác: mã có lỗ = giá mã gốc + 500 đ', await item(), 10300);
await api.call('save_price_book_items', { book_id: TH, price_book_id: pb.id, rows: [{ product_id: g.id, price: 9900 }] });
C('Sửa giá mã gốc trong bảng giá: mã có lỗ theo', await item(), 10400);

G('3. Giá vốn');
await api.call('save_product', { book_id: TH, id: g.id, name: 'Ngói âm 27 xanh đồng', ...spec, price1: 12000, price2: 9000, new_avg_cost: 7000 });
C('Sửa giá vốn mã gốc: mã có lỗ = giá vốn mới + 500 đ', await avg(h.id), 7500);
api.as(staff);
await api.call('save_product', { book_id: TH, id: g.id, name: 'Ngói âm 27 xanh đồng', ...spec, price1: 13000, price2: 9000 });
api.as(owner);
await api.sql(`update products set stock_value = on_hand * 8000, last_cost = 8000 where id = ?`, [g.id]);
await api.call('save_prices', { book_id: TH, rows: [{ id: g.id, price1: 13000 }] });
C('Giá vốn chỉ đồng bộ khi người sửa được xem giá vốn', await avg(h.id), 8500);
api.as(staff);
await api.sql(`update products set stock_value = on_hand * 9000, last_cost = 9000 where id = ?`, [g.id]);
await api.call('save_prices', { book_id: TH, rows: [{ id: g.id, price1: 14000 }] });
C('Nhân viên không xem giá vốn: giá bán vẫn theo, giá vốn giữ nguyên', [(await get(h.id)).price1, await avg(h.id)], [14500, 8500]);

finish('Hàng khoan lỗ theo mã gốc');
