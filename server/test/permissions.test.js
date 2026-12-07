// Kiểm thử phân quyền: vai trò mẫu, chỉnh riêng từng ô, quyền xem tách khỏi quyền sửa, chỉ Tổng quản trị cấp quyền — chạy: node test/permissions.test.js
import { freshDb, makeApi, suite, finish, rid, TODAY } from './harness.js';

const { G, C, E } = suite();
freshDb();
const api = makeApi();
const admin = await api.user('chu@gomsu.vn');
api.as(admin);
const books = await api.call('bootstrap');
const TH = books.find((b) => b.short_name === 'TH').id;
const VG = books.find((b) => b.short_name === 'VG').id;
const ov = await api.call('admin_overview');
const role = (n) => ov.roles.find((r) => r.name === n).id;
const kh = (await api.q('customers', TH))[0].id;
const sku = (await api.call('save_product', { book_id: TH, sku: 'SP1', name: 'Ngói', unit: 'Viên', price1: 10000 })).id;

G('Tổng quản trị');
C('Người đầu tiên là Tổng quản trị', (await api.sql(`select is_admin from users where id = ?`, [admin]))[0].is_admin, 1);
C('Danh mục quyền theo nhóm', ov.perm_groups.map((g) => g.group), ['Bán hàng', 'Mua hàng', 'Sổ quỹ', 'Hàng hóa & kho', 'Nhân sự', 'Báo cáo']);
C('Có 7 vai trò mẫu', ov.roles.length, 7);

G('Vai trò mẫu và chỉnh riêng');
const xem = await api.user('xem@gomsu.vn');
const ban = await api.user('ban@gomsu.vn');
await api.call('admin_save_user', { id: xem, books: { [TH]: { access: 'staff', role_id: role('Chỉ xem') } } });
await api.call('admin_save_user', { id: ban, books: { [TH]: { access: 'staff', role_id: role('Nhân viên bán hàng'), perms: { thu_chi: false, danh_muc: true } } } });
const permsOf = async (u) => { api.as(u); const r = (await api.call('my_books')).find((b) => b.id === TH); api.as(admin); return r?.perms; };
C('Vai trò "Chỉ xem" chỉ có quyền xem', Object.keys(await permsOf(xem)).sort(), ['xem_ban_hang', 'xem_bao_cao', 'xem_chi_phi', 'xem_nhap_hang', 'xem_thu_chi']);
C('Chỉnh riêng: bỏ thu chi, thêm sửa danh mục', Object.keys(await permsOf(ban)).sort(), ['ban_hang', 'danh_muc', 'xem_ban_hang']);

api.as(xem);
C('Quyền xem: đọc được đơn bán', Array.isArray(await api.q('sales_orders', TH)), true);
C('Quyền xem: đọc được phiếu thu chi', Array.isArray(await api.q('payments', TH)), true);
await E('Quyền xem: không tạo được đơn bán', () => api.call('save_sales_order', { book_id: TH, request_id: rid(), customer_id: kh, order_date: TODAY(), status: 'xac_nhan',
  lines: [{ product_id: sku, qty: 1, unit_price: 10000 }] }), 'Bán hàng|ban_hang|Tạo / sửa đơn bán');
await E('Không mở được sổ không được cấp', () => api.q('products', VG), 'không có quyền truy cập');

api.as(ban);
C('Bán hàng: tạo được đơn', !!(await api.call('save_sales_order', { book_id: TH, request_id: rid(), customer_id: kh, order_date: TODAY(), status: 'xac_nhan',
  lines: [{ product_id: sku, qty: 1, unit_price: 10000 }] })).id, true);
await E('Bị bỏ thu chi: không xem phiếu thu chi', () => api.q('payments', TH), 'Xem phiếu thu chi');
await E('Không có quyền xem đơn nhập', () => api.q('purchase_orders', TH), 'Xem đơn nhập');
await E('Nhân viên không cấp quyền cho người khác', () => api.call('admin_save_user', { id: xem, books: { [TH]: { access: 'owner' } } }), 'Tổng quản trị');
await E('Nhân viên không gọi được upsert_member', () => api.call('upsert_member', { book_id: TH, email: 'xem@gomsu.vn', role: 'owner' }), 'Tổng quản trị');

G('Nhân viên bán hàng được thu tiền nhưng không thấy chi phí vận hành');
api.as(admin);
const tm = (await api.q('funds', TH)).find((f) => f.name === 'Tiền mặt').id;
await api.call('save_expense', { book_id: TH, request_id: rid(), date: TODAY(), category: 'Thuê mặt bằng', amount: 500000, pay_now: { fund_id: tm } });
C('Chủ sổ thấy phiếu trả chi phí', (await api.q('payments', TH)).some((x) => x.kind === 'chi_phi'), true);
const thu = await api.user('thu@gomsu.vn');
await api.call('admin_save_user', { id: thu, books: { [TH]: { access: 'staff', role_id: role('Nhân viên bán hàng') } } });
api.as(thu);
const seen = await api.q('payments', TH);
C('Mở được sổ quỹ nhưng không thấy phiếu trả chi phí', seen.some((x) => x.kind === 'chi_phi'), false);
await E('Không xem được chi phí vận hành', () => api.q('expenses', TH), 'Xem chi phí');
api.as(admin);
G('Nhân viên bán hàng thêm / sửa được khách hàng, không đổi mức giá và công nợ');
const bh = await api.user('bh@gomsu.vn');
await api.call('admin_save_user', { id: bh, books: { [TH]: { access: 'staff', role_id: role('Bán hàng (chỉ đơn hàng)') } } });
api.as(bh);
const nk = await api.call('save_party', { book_id: TH, type: 'kh', name: 'Chị Thuỷ', phone: '0963233833', price_tier: 3, credit_limit: 9000000 });
api.as(admin);
let ck = await api.one('customers', TH, [['id', 'eq', nk.id]]);
C('Thêm khách mới; mức giá / hạn mức theo mặc định', [ck.name, ck.price_tier, ck.credit_limit], ['Chị Thuỷ', 1, 0]);
await api.call('save_party', { book_id: TH, type: 'kh', id: nk.id, name: 'Chị Thuỷ', price_tier: 2, credit_days: 15 });
api.as(bh);
await api.call('save_party', { book_id: TH, type: 'kh', id: nk.id, name: 'Chị Thuỷ Bình Phú', address: 'Thạch Thất', price_tier: 4, credit_days: 90 });
api.as(admin);
ck = await api.one('customers', TH, [['id', 'eq', nk.id]]);
C('Sửa địa chỉ được; mức giá, số ngày nợ chủ sổ đặt giữ nguyên', [ck.name, ck.address, ck.price_tier, ck.credit_days], ['Chị Thuỷ Bình Phú', 'Thạch Thất', 2, 15]);
api.as(bh);
await E('Không thêm được nhà cung cấp', () => api.call('save_party', { book_id: TH, type: 'ncc', name: 'Xưởng X' }), 'Sửa hàng hóa');
await E('Đổi nhóm cho 1 khách ở màn tạo đơn: được (chỉ báo nhóm không có)', () => api.call('set_customer_group', { book_id: TH, customer_ids: [nk.id], name: 'Nhóm lạ' }), 'Không có nhóm');
C('Bỏ nhóm của 1 khách được', (await api.call('set_customer_group', { book_id: TH, customer_ids: [nk.id], name: null })).updated, 1);
await E('Đổi nhóm hàng loạt cần quyền danh mục', () => api.call('set_customer_group', { book_id: TH, customer_ids: [nk.id, kh], name: null }), 'Sửa hàng hóa');
api.as(admin);
G('Thu tiền khách trên đơn mà không xem sổ quỹ');
api.as(admin);
const tt = await api.user('tt@gomsu.vn');
await api.call('admin_save_user', { id: tt, books: { [TH]: { access: 'staff', role_id: null, perms: { ban_hang: true, thu_tien: true } } } });
api.as(tt);
const od = await api.call('save_sales_order', { book_id: TH, request_id: rid(), customer_id: kh, order_date: TODAY(), status: 'xac_nhan', lines: [{ product_id: sku, qty: 2, unit_price: 10000 }],
  deposit: { amount: 5000, fund_id: tm, method: 'Tiền mặt' } });
C('Lên đơn kèm thu tiền khách được', !!od.id, true);
C('Thu thêm tiền trên đơn được', !!(await api.call('create_payment', { book_id: TH, kind: 'thu_khach', date: TODAY(), fund_id: tm, party_id: kh, amount: 3000,
  allocations: [{ doc_type: 'don_ban', doc_id: od.id, amount: 3000 }] })).code, true);
const mine = await api.q('payments', TH);
C('Chỉ thấy phiếu thu do mình lập (để in), không thấy sổ quỹ', [mine.length, mine.every((x) => x.kind === 'thu_khach' && x.created_by === tt)], [2, true]);
await E('Không lập phiếu chi', () => api.call('create_payment', { book_id: TH, kind: 'chi_khac', date: TODAY(), fund_id: tm, amount: 1000 }), 'chỉ được thu tiền khách');
await E('Phiếu thu không gắn đơn bị chặn', () => api.call('create_payment', { book_id: TH, kind: 'thu_khach', date: TODAY(), fund_id: tm, party_id: kh, amount: 1000 }), 'Chọn đơn');
api.as(admin);
G('Sửa vai trò áp dụng cho mọi người dùng vai trò đó');
api.as(admin);
await api.call('admin_save_role', { id: role('Chỉ xem'), name: 'Chỉ xem', perms: ['xem_ban_hang'] });
C('Người có vai trò "Chỉ xem" mất quyền đã bỏ', Object.keys(await permsOf(xem)), ['xem_ban_hang']);
await E('Không xóa vai trò đang dùng', () => api.call('admin_delete_role', { id: role('Chỉ xem') }), 'đang dùng');
C('Vai trò không quyền nào (chỉ chấm công cá nhân) tạo được', !!(await api.call('admin_save_role', { name: 'Trống', perms: [] })).id, true);
await E('Quyền lạ bị chặn', () => api.call('admin_save_role', { name: 'Lạ', perms: ['xoa_so'] }), 'không có');
await E('Tên vai trò không trùng', () => api.call('admin_save_role', { name: 'thủ kho', perms: ['kho'] }), 'Đã có');
const r2 = await api.call('admin_save_role', { name: 'Giao hàng', description: 'Xem đơn để đi giao', perms: ['xem_ban_hang'] });
C('Thêm vai trò mới', (await api.call('admin_overview')).roles.some((r) => r.id === r2.id && r.used === 0), true);
C('Xóa vai trò chưa ai dùng', (await api.call('admin_delete_role', { id: r2.id })).ok, true);

G('Gỡ quyền, Quản lý sổ, Tổng quản trị');
await api.call('admin_save_user', { id: xem, books: { [TH]: { access: 'none' }, [VG]: { access: 'owner' } } });
C('Gỡ khỏi sổ Thanh Hải, thành Quản lý sổ Vũ Gia', (await api.sql(`select book_id, role from book_members where user_id = ?`, [xem])).map((m) => [m.book_id === VG, m.role]), [[true, 'owner']]);
await api.call('admin_save_user', { id: ban, is_admin: true });
C('Cấp Tổng quản trị → Quản lý cả 3 sổ', (await api.sql(`select role from book_members where user_id = ? order by role`, [ban])).map((m) => m.role), ['owner', 'owner', 'owner']);
await E('Không hạ quyền sổ của Tổng quản trị', () => api.call('upsert_member', { book_id: TH, email: 'ban@gomsu.vn', role: 'staff' }), 'Tổng quản trị luôn');
await api.call('admin_save_user', { id: ban, is_admin: false, books: { [TH]: { access: 'staff', role_id: role('Thủ kho') }, [VG]: { access: 'none' }, [books.find((b) => b.short_name === 'AN').id]: { access: 'none' } } });
C('Bỏ Tổng quản trị → theo quyền được chọn lại', (await api.sql(`select is_admin from users where id = ?`, [ban]))[0].is_admin, 0);
C('… còn đúng 1 sổ với vai trò Thủ kho', Object.keys(await permsOf(ban)).sort(), ['kho', 'nhap_hang', 'xem_ban_hang', 'xem_nhap_hang']);
const log = await api.call('admin_security_log', {});
C('Mọi lần cấp quyền ghi vào nhật ký bảo mật', log.filter((x) => x.event === 'user_updated').length, 8);

finish('Phân quyền');
