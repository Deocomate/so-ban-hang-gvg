// Lập bù phiếu nhập cho một nhóm hàng đã bán mà chưa có phiếu nhập (xem src/domain/backfill-category.js). Chạy trên máy chủ bằng user sobanhang
// với cùng biến môi trường của dịch vụ, trong /opt/so-ban-hang-gom/server:
//   node scripts/backfill-category.js "<tên sổ>" "<tên NCC>" "<chữ trong nhóm hàng>" <từ ngày yyyy-mm-dd> [--ghi]
// Không có --ghi: chỉ chạy thử, in danh sách. Có --ghi: sao lưu CSDL trước rồi lập phiếu (nên dừng dịch vụ trong lúc ghi).
import { openDb } from '../src/db/index.js';
import { config } from '../src/config.js';
import { callRpc } from '../src/domain/rpc.js';

const [bookName, supName, match, from, flag] = process.argv.slice(2);
if (!bookName || !supName || !match || !from) { console.error('Cách dùng: node scripts/backfill-category.js "<sổ>" "<NCC>" "<nhóm hàng>" <yyyy-mm-dd> [--ghi]'); process.exit(1); }
const db = openDb(config.dbPath);
const book = db.prepare(`select id, name from books where name = ?`).get(bookName);
if (!book) { console.error('Không tìm thấy sổ ' + bookName); process.exit(1); }
const sup = db.prepare(`select id from suppliers where book_id = ? and name = ? and code not like '%{DEL}%'`).get(book.id, supName);
if (!sup) { console.error('Không tìm thấy nhà cung cấp ' + supName); process.exit(1); }
const owner = db.prepare(`select user_id from book_members where book_id = ? and role = 'owner' order by rowid limit 1`).get(book.id);
if (!owner) { console.error('Sổ chưa có chủ sổ'); process.exit(1); }
const ghi = flag === '--ghi';
const r = callRpc(owner.user_id, 'backfill_category_purchases', { book_id: book.id, supplier_id: sup.id, category_match: match, category_label: match === 'âm dương' ? 'ngói âm dương' : match, from,
  dry_run: !ghi, confirm: ghi });
console.log(JSON.stringify(r, null, 1));
