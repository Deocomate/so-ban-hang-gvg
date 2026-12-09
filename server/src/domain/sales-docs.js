// Tài liệu bán hàng: file PDF báo giá theo nhóm sản phẩm. File để trong thư mục dữ liệu (DATA_DIR/tai-lieu-ban-hang/<nhóm>/*.pdf),
// không đưa lên git, không công khai: chỉ thành viên của sổ (mọi nhân viên, không cần quyền riêng) mới tải được. Chép file lên máy chủ: scripts/upload-sales-docs.sh
import fs from 'node:fs';
import path from 'node:path';
import { config } from '../config.js';
import { AppError } from '../lib/context.js';
import { requirePerm, setUser } from './access.js';

export const DOCS_DIR = () => path.join(config.dataDir, 'tai-lieu-ban-hang');
const SLUG = /^[a-z0-9-]{1,40}$/;

// Tên hiển thị: bỏ đuôi .pdf và số thứ tự đầu tên ("1. Giá bán lẻ.pdf" → "Giá bán lẻ")
const label = (f) => f.replace(/\.pdf$/i, '').replace(/^\d+\.\s*/, '');

// { nhóm: [{ file, name, size }] } — sắp theo tên file (số thứ tự đầu tên quyết định thứ tự)
export function sales_docs(p) {
  requirePerm(p.book_id, null);
  const root = DOCS_DIR(); const out = {};
  let dirs = [];
  try { dirs = fs.readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory() && SLUG.test(d.name)); } catch { return out; }
  for (const d of dirs) {
    const files = fs.readdirSync(path.join(root, d.name)).filter((f) => /\.pdf$/i.test(f)).sort((a, b) => a.localeCompare(b, 'vi', { numeric: true }));
    out[d.name] = files.map((f) => ({ file: f, name: label(f), size: fs.statSync(path.join(root, d.name, f)).size }));
  }
  return out;
}

// Đường dẫn file cho GET /api/tai-lieu/<nhóm>/<file>?book=<sổ> (đã kiểm tra quyền); không có thì báo 404
export function salesDocFile(uid, book, slug, file) {
  setUser(uid);
  try { requirePerm(book, null); } finally { setUser(null); }
  const name = String(file || '').normalize('NFC');
  if (!SLUG.test(String(slug || '')) || !/\.pdf$/i.test(name) || /[/\\]|\.\./.test(name)) throw new AppError('Không có tài liệu này', 404);
  const dir = path.join(DOCS_DIR(), slug);
  // Tên file trên đĩa có thể lưu dạng Unicode khác (NFD) — so theo dạng chuẩn
  const hit = (() => { try { return fs.readdirSync(dir).find((f) => f.normalize('NFC') === name); } catch { return null; } })();
  if (!hit) throw new AppError('Không có tài liệu này', 404);
  return path.join(dir, hit);
}
