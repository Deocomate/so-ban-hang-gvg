// Kiểm thử ô "Thời gian sản xuất" của báo giá: điền vào dòng lưu ý, để trống thì in chỗ trống viết tay
import { suite, finish } from './harness.js';
import { DEFAULT_TEXTS, prodTime, withProdTime, quoteForPrint, editableFields } from '../../web/src/lib/docs/model.js';

const { G, C } = suite();
const line = (t) => t.split('\n').find((l) => l.includes('Thời gian sản xuất'));
const ngoi = DEFAULT_TEXTS.quote_ngoi;

G('Đọc / điền thời gian sản xuất');
C('Mẫu ngói mặc định đang để trống', prodTime(ngoi), '');
C('Mẫu mosaic đọc ra số ngày', prodTime(DEFAULT_TEXTS.quote_mosaic), '35-40 ngày');
C('Lưu ý không có dòng này', prodTime('- Giá đã gồm VAT.'), null);
let t = ngoi; for (const ch of '20 ngày') t = withProdTime(t, prodTime(t) + ch);
C('Gõ từng chữ (có dấu cách) vào ô', line(t), '- Thời gian sản xuất: 20 ngày kể từ ngày bên bán nhận được tiền đặt cọc.');
C('Xóa trống thì trở lại chỗ trống viết tay', line(withProdTime(t, '')), line(ngoi));
C('Các dòng khác giữ nguyên', withProdTime(t, '').replace(line(ngoi), ''), ngoi.replace(line(ngoi), ''));

G('Hộp in báo giá');
const data = { kind: 'quote', q: { body: { terms: ngoi } }, info: {} };
C('Có ô Thời gian sản xuất', editableFields('bao_gia', data, {}).map((f) => f.key), ['prod_time']);
C('Không có dòng thì không hiện ô', editableFields('bao_gia', { ...data, q: { body: { terms: 'abc' } } }, {}).length, 0);
C('Điền ở hộp in thì thay vào lưu ý', line(quoteForPrint(data, { prod_time: ' 30 ngày ' }).q.body.terms), '- Thời gian sản xuất: 30 ngày kể từ ngày bên bán nhận được tiền đặt cọc.');
C('Để trống thì giữ như báo giá', quoteForPrint(data, { prod_time: '' }), data);

finish('Thời gian sản xuất trong báo giá');
