// Mẫu hợp đồng soạn trên phần mềm, dựng theo 3 mẫu giấy của cửa hàng:
// Hợp đồng kinh tế (đối tác là công ty), Hợp đồng kinh tế cá nhân (đối tác là cá nhân / hộ / chùa…), Hợp đồng nguyên tắc mua bán hàng hóa.
// Chọn loại → các trường cần điền hiện ra (đã điền sẵn từ đơn, khách và đơn vị đứng tên) → dựng HTML in được, xem trước và xuất PDF như mọi chứng từ khác.
// Trường nhiều dòng viết đơn giản: dòng bắt đầu "- " là gạch đầu dòng, "+ " là ý con, "# " là tiêu đề in đậm.
import { fmtNum, phoneFmt, moneyWords, goodsLines, custExtra, isCompany } from './model.js';
import { esc } from './tokens.js';
import { sanitizeHtml } from './templates.js';

export const CONTRACT_KINDS = {
  kinh_te: { label: 'Hợp đồng kinh tế', short: 'HĐKT', sub: 'Đối tác là công ty / doanh nghiệp', suffix: 'HĐKT' },
  ca_nhan: { label: 'Hợp đồng cá nhân', short: 'HĐ cá nhân', sub: 'Đối tác là cá nhân, hộ gia đình, chùa…', suffix: 'HĐKT' },
  nguyen_tac: { label: 'Hợp đồng nguyên tắc', short: 'HĐNT', sub: 'Bạn hàng mua nhiều lô, ký khung một lần', suffix: 'HĐNT' },
};
// Loại gợi ý cho khách: lần trước đã chọn, không thì theo loại khách
export function suggestKind(cust, settings) { const x = custExtra(cust); return CONTRACT_KINDS[x.contract_kind] ? x.contract_kind : isCompany(cust, settings) ? 'kinh_te' : 'ca_nhan'; }

const ALL = ['kinh_te', 'ca_nhan', 'nguyen_tac'];
const SALE = ['kinh_te', 'ca_nhan'];
const F = (key, label, kinds, o = {}) => ({ key, label, kinds, ...o });
// Nhóm trường theo thứ tự điền
export const FIELD_GROUPS = [
  { id: 'chung', label: 'Thông tin chung', fields: [
    F('so_hd', 'Số hợp đồng', ALL), F('ngay_ky', 'Ngày ký', ALL, { type: 'date' }), F('noi_ky', 'Nơi lập (dòng ngày tháng)', ALL),
    F('dia_diem_ky', 'Địa điểm ký', ALL, { hint: 'Câu "Hôm nay, ngày … tại …" — trống thì bỏ câu này', wide: true }),
  ] },
  { id: 'ben_a', label: 'Bên mua (đối tác)', fields: [
    F('a_ten', 'Tên bên mua', ALL, { wide: true }), F('a_dai_dien', 'Người đại diện', ALL, { hint: 'Ghi cả "Ông / Bà"' }), F('a_chuc_vu', 'Chức vụ', ALL),
    F('a_dia_chi', 'Địa chỉ', ALL, { wide: true }), F('a_dien_thoai', 'Điện thoại', ['ca_nhan', 'nguyen_tac']), F('a_mst', 'Mã số thuế', ['kinh_te', 'nguyen_tac']),
    F('a_cccd', 'Số CCCD', ['ca_nhan']), F('a_cccd_cap', 'Nơi cấp, ngày cấp CCCD', ['ca_nhan'], { wide: true }), F('a_theo_doi', 'Người theo dõi hợp đồng', ['ca_nhan']),
    F('a_tai_khoan', 'Tài khoản', ['nguyen_tac'], { type: 'area', rows: 2, hint: 'Mỗi dòng một tài khoản, ghi kèm ngân hàng — vd. 9368299999 – Ngân hàng MB – Chi nhánh Tây Hà Nội' }),
  ] },
  { id: 'ben_b', label: 'Bên bán (bên mình)', fields: [
    F('b_ten', 'Tên bên bán', ALL, { wide: true }), F('b_dai_dien', 'Người đại diện', ALL), F('b_chuc_vu', 'Chức vụ', ALL), F('b_dia_chi', 'Địa chỉ', ALL, { wide: true }),
    F('b_mst', 'Mã số thuế', ALL), F('b_dien_thoai', 'Điện thoại', ALL), F('b_tai_khoan', 'Số tài khoản', ALL), F('b_chu_tk', 'Chủ tài khoản', ALL), F('b_ngan_hang', 'Ngân hàng', ALL, { wide: true }),
  ] },
  { id: 'hang', label: 'Hàng hóa & giá', fields: [
    F('chu_de', 'Hai bên thỏa thuận mua bán', SALE, { wide: true, hint: 'vd. ngói âm dương màu ghi ánh kim' }),
    F('vat_rate', 'Thuế VAT (%)', ['kinh_te'], { hint: 'Bảng giá tự tính dòng VAT và Tổng thanh toán; ghi 0 nếu không tính thuế' }),
    F('ghi_chu_gia', 'Ghi chú dưới bảng giá', SALE, { type: 'area', rows: 4 }),
  ] },
  { id: 'dieu_khoan', label: 'Điều khoản', fields: [
    F('chat_luong', 'Điều 2. Chất lượng hàng hóa', SALE, { type: 'area', rows: 5 }), F('giao_hang', 'Điều 3. Thời gian – phương thức giao hàng', SALE, { type: 'area', rows: 4 }),
    F('doi_tra', 'Điều 4. Điều kiện đổi trả', SALE, { type: 'area', rows: 6 }), F('thanh_toan', 'Điều 5. Hình thức thanh toán', SALE, { type: 'area', rows: 7 }),
    F('trach_nhiem', 'Điều 6. Trách nhiệm hai bên', SALE, { type: 'area', rows: 6 }), F('cam_ket', 'Điều 7. Cam kết chung', SALE, { type: 'area', rows: 4 }),
    F('hieu_luc', 'Điều 8. Hiệu lực hợp đồng', SALE, { type: 'area', rows: 3 }),
    F('thoi_han', 'Thời hạn hợp đồng', ['nguyen_tac'], { hint: 'vd. 12 tháng' }), F('so_ban', 'Số bản lập', ['nguyen_tac']),
    F('dieu_khoan', 'Các điều khoản (Điều 1 – 8)', ['nguyen_tac'], { type: 'area', rows: 18, hint: '"# " tên điều, "1. " khoản đánh số, "- " gạch đầu dòng, "* " gạch đầu dòng ngang hàng khoản; {thoi_han}, {so_ban}, {moi_ben} tự điền' }),
  ] },
];
export const fieldsFor = (kind) => FIELD_GROUPS.map((g) => ({ ...g, fields: g.fields.filter((f) => f.kinds.includes(kind)) })).filter((g) => g.fields.length);

// ---------- Nội dung mặc định (theo mẫu giấy) ----------
const T = {
  chat_luong_cty: '- Đảm bảo chất lượng đúng chủng loại như mẫu đã thống nhất giữa hai bên ký hợp đồng.\n- Do đặc tính thủ công nên sản phẩm sẽ có kích thước chênh lệch +/-1.5cm. Bề mặt sẽ có 1 số vết chấm lỗ.',
  chat_luong_cn: '- Đảm bảo chất lượng đúng chủng loại như mẫu đã thống nhất giữa hai bên ký hợp đồng.\n- Do đặc tính thủ công nên sản phẩm sẽ có những tính chất đặc biệt như sau:\n+ Kích thước chênh lệch 10-12%.\n+ Màu sắc ảnh hưởng nhiều bởi nhiệt độ lò đun thủ công nên cũng sẽ có sự chênh lệch màu sắc 8-10%.\n+ Sản phẩm sẽ có độ cong vênh nhất định do ảnh hưởng bởi nhiệt độ cao trong lò (Nhiệt độ lên tới hơn 1300 độ C).\n+ Bề mặt ngói sẽ có những khuyết tật thủ công: Chấm lỗ.',
  doi_tra: '- Hàng đổi trả phải còn nguyên đai nguyên kiện, không bị sứt mẻ và dính bẩn, không nhận lại các viên lẻ không đủ hộp.\n- Số lượng hàng trả lại không vượt quá 10% tổng số lượng hàng đã mua.\n- Hàng được đổi trả trong vòng 30 ngày kể từ ngày mua hàng. Quá 30 ngày, hàng đổi trả được nhận lại trừ 10% giá trị đơn hàng.\n- Quá 45 ngày, hàng đổi trả được nhận lại trừ 20% giá trị đơn hàng. Quá 60 ngày, Công ty không nhận lại hàng đổi trả.\n- Chi phí vận chuyển đến kho do khách hàng chịu.',
  trach_nhiem: '# 1. Trách nhiệm bên bán:\n- Đáp ứng đủ kịp thời cho bên mua theo ngày như đã ký.\n- Đảm bảo đúng tiến độ giao hàng.\n# 2. Trách nhiệm bên mua:\n- Có trách nhiệm kiểm tra số lượng, quy cách, chất lượng hàng hóa do bên B giao.\n- Thanh toán đầy đủ đúng hạn như quy định.',
  cam_ket: '- Hai bên cam kết thực hiện các điều khoản ghi trong hợp đồng.\n- Nếu một bên gặp khó khăn hoặc thay đổi các điều khoản của hợp đồng thì phải thông báo cho bên kia biết để cùng tìm cách giải quyết trên tinh thần bình đẳng, hợp tác, tôn trọng lẫn nhau.\n- Mọi tranh chấp hai bên không tự giải quyết được sẽ được tòa án kinh tế TP Hà Nội phán quyết theo đúng pháp lệnh HĐKT.',
  hieu_luc: '- Hợp đồng này có giá trị kể từ ngày ký cho đến khi thanh lý hợp đồng.\n- Hợp đồng được lập thành 02 bản, bên A giữ 01 bản, bên B giữ 01 bản và có giá trị pháp lý như nhau.',
  // Hợp đồng kinh tế (công ty): theo mẫu Word "_MẪU HĐKT_CÔNG TY" (12/2026)
  kt_ghi_chu: '- Đơn giá trên đã bao gồm chi phí bốc hàng lên, chưa bao gồm chi phí vận chuyển, chưa bao gồm chi phí dỡ hàng xuống.\n- Trong quá trình thực hiện hợp đồng này, nếu bên A đặt thêm khối lượng đơn hàng mới cùng chủng loại hàng hóa thì hai bên sẽ tiến hành ký thêm phụ lục hợp đồng.\n- Số lượng đặt hàng trên là số lượng tạm tính, số lượng làm cơ sở thanh toán sẽ là số lượng giao nhận thực tế và có biên bản bàn giao.',
  kt_chat_luong: '- Đảm bảo chất lượng đúng chủng loại như viên mẫu đã thống nhất giữa hai bên ký hợp đồng.\n- Do đặc tính thủ công nên sản phẩm sẽ có những tính chất đặc biệt như sau:\n+ Màu sắc có thể bị ảnh hưởng nhiều bởi nhiệt độ lò đun thủ công nên cũng sẽ có sự chênh lệch màu sắc 7-10.\n+ Bề mặt sản phẩm sẽ có những khuyết tật thủ công: Chấm lỗ.\n+ Sản phẩm sẽ có độ cong vênh nhất định do ảnh hưởng bởi nhiệt độ cao trong lò (Nhiệt độ lên tới hơn 1300 độ C).',
  kt_doi_tra: 'Do sản phẩm được sản xuất riêng theo yêu cầu của khách hàng, Quý khách vui lòng cân nhắc và xác nhận kỹ số lượng, quy cách trước khi đặt hàng. Sau khi số lượng trong hợp đồng đã được xác nhận và đưa vào sản xuất, Công ty không nhận đổi hoặc trả hàng do khách hàng thay đổi nhu cầu hoặc đặt dư số lượng. Trường hợp hàng hóa không đúng với nội dung đã thỏa thuận trong hợp đồng, hai bên sẽ kiểm tra và xử lý theo các điều khoản của hợp đồng.',
  kt_trach_nhiem: '# 1. Trách nhiệm bên bán:\n- Đáp ứng đủ kịp thời cho bên mua theo ngày như đã ký.\n- Đảm bảo đúng tiến độ giao hàng.\n- Điều chỉnh giá: Trong thời gian thực hiện hợp đồng, nếu nguồn cung hoặc giá nguyên vật liệu, đặc biệt là nhiên liệu phục vụ sản xuất, biến động làm thay đổi đáng kể chi phí sản xuất, bên bán có quyền đề xuất điều chỉnh đơn giá và cung cấp căn cứ cho bên mua. Giá điều chỉnh chỉ áp dụng cho phần hàng chưa sản xuất sau khi hai bên thống nhất bằng văn bản hoặc phụ lục hợp đồng; nếu chưa thống nhất, đơn giá đã ký tiếp tục được áp dụng.\n# 2. Trách nhiệm bên mua:\n- Có trách nhiệm kiểm tra số lượng, quy cách, chất lượng hàng hóa do bên B giao.\n- Thanh toán đầy đủ đúng hạn như quy định.',
  // Hợp đồng nguyên tắc: theo mẫu "HDNT" (12/2026). "# " tên điều, "1. " khoản đánh số, "- " gạch đầu dòng
  nguyen_tac: `# ĐIỀU 1. MỤC ĐÍCH HỢP ĐỒNG
Hợp đồng nguyên tắc này được ký kết nhằm xác lập các nguyên tắc chung cho việc Bên B cung cấp các sản phẩm ngói âm dương cho Bên A trong quá trình hợp tác lâu dài.
Hợp đồng này là cơ sở pháp lý để Hai Bên ký kết các hợp đồng kinh tế, đơn đặt hàng, phụ lục hợp đồng cho từng dự án, từng đợt mua bán cụ thể.
# ĐIỀU 2. PHẠM VI VÀ NỘI DUNG HỢP TÁC
1. Bên B cung cấp cho Bên A các sản phẩm gốm xây dựng do Bên B sản xuất hoặc phân phối, bao gồm nhưng không giới hạn:
- Ngói âm – ngói dương
- Diềm âm – diềm dương
- Phụ kiện gốm
- Các sản phẩm gốm xây dựng khác theo thỏa thuận.
Chủng loại, quy cách, số lượng, đơn giá, thời gian giao hàng sẽ được quy định cụ thể tại từng hợp đồng hoặc phụ lục ký sau.
# ĐIỀU 3. CHẤT LƯỢNG SẢN PHẨM
1. Sản phẩm do Bên B cung cấp phải đúng chủng loại, mẫu mã đã được Hai Bên thống nhất.
2. Hai Bên thống nhất chấp nhận đặc tính của sản phẩm gốm thủ công:
- Kích thước chênh lệch 8-10%.
- Màu sắc ảnh hưởng nhiều bởi nhiệt độ lò đun thủ công cũng sẽ có sự chênh lệch màu sắc 9-10.
- Sản phẩm sẽ có độ cong vênh nhất định do ảnh hưởng bởi nhiệt độ cao trong lò (Nhiệt độ lên tới hơn 1300 độ C).
- Bề mặt ngói sẽ có những khuyết tật thủ công: Chấm lỗ trên bề mặt (không nhiều).
# ĐIỀU 4. GIÁ CẢ – THANH TOÁN
1. Đơn giá sản phẩm sẽ được thỏa thuận cụ thể trong từng đơn hàng cụ thể.
2. Hình thức thanh toán: chuyển khoản hoặc tiền mặt theo quy định pháp luật.
3. Hồ sơ thanh toán gồm:
- Đề nghị thanh toán;
- Biên bản giao nhận hàng hóa;
- Hóa đơn giá trị gia tăng hợp lệ.
# ĐIỀU 5. GIAO HÀNG – ĐỔI TRẢ
1. Địa điểm và thời gian giao hàng được quy định tại từng đơn hàng cụ thể.
2. Điều kiện đổi trả:
- Hàng trả: Bên bán chỉ nhận lại hàng trả lại khi hàng còn nguyên đai nguyên kiện, không bị sứt mẻ và dính bẩn, không nhận lại các viên lẻ không đủ hộp.
- Số lượng hàng trả lại không vượt quá 10% tổng số lượng hàng đã mua.
- Hàng được đổi trả trong vòng 30 ngày kể từ ngày mua hàng. Quá 30 ngày, hàng đổi trả được nhận lại trừ 10% giá trị đơn hàng.
- Quá 45 ngày, hàng đổi trả được nhận lại trừ 20% giá trị đơn hàng. Quá 60 ngày, Công ty không nhận lại hàng đổi trả.
- Chi phí vận chuyển đến kho do khách hàng chịu.
# ĐIỀU 6. QUYỀN VÀ NGHĨA VỤ CỦA CÁC BÊN
1. Bên B:
- Cung cấp hàng hóa đúng chất lượng, tiến độ;
- Phối hợp xử lý các vấn đề phát sinh liên quan đến sản phẩm.
2. Bên A:
- Kiểm tra hàng hóa khi nhận;
- Thanh toán đúng hạn theo thỏa thuận;
- Phối hợp với Bên B trong quá trình thực hiện hợp đồng.
# ĐIỀU 7. GIẢI QUYẾT TRANH CHẤP
* Trong trường hợp xảy ra tranh chấp, hai Bên cố gắng cùng nhau bàn bạc các biện pháp giải quyết trên tinh thần hòa giải, có thiện chí và hợp tác. Nếu vẫn không thống nhất cách giải quyết thì hai Bên sẽ đưa vụ việc ra Tòa án Kinh tế, toàn bộ chi phí xét xử do Bên thua chịu.
* Hai Bên cam kết thực hiện đúng những điều ghi trên Hợp đồng này.
* Nếu một trong hai Bên cố ý vi phạm các điều khoản của Hợp đồng này sẽ phải chịu trách nhiệm tài sản về các hành vi vi phạm đó.
* Quyết định của Tòa án sẽ mang tính chung thẩm và có giá trị ràng buộc các Bên thi hành.
* Trong thời gian Tòa án thụ lý và chưa đưa ra phán quyết, các Bên vẫn phải tiếp tục thi hành nghĩa vụ và trách nhiệm của mình theo quy định của Hợp đồng này.
# ĐIỀU 8. HIỆU LỰC
* Hợp đồng này chỉ chính thức hết hiệu lực khi hai Bên đã quyết toán xong toàn bộ hàng hóa và công nợ.
* Hợp đồng nguyên tắc này có giá trị {thoi_han} kể từ ngày ký kết. Hết thời hạn trên, nếu hai Bên không có ý kiến gì thì Hợp đồng được tự động kéo dài {thoi_han} tiếp theo và tối đa không quá 2 năm.
* Văn bản được lập thành {so_ban} bản, mỗi bên giữ {moi_ben} bản có giá trị pháp lý như nhau.
* Các Hợp đồng bán hàng, Đơn đặt hàng cũng như các sửa đổi, bổ sung được coi như các phụ lục và là một phần không thể tách rời của Hợp đồng này.`,
};

// Đơn vị đứng tên hợp đồng (bên bán): chọn trên trình soạn (fields.b_profile), không thì theo hợp đồng, không thì đơn vị đầu tiên
export const contractProfile = (ds, k, pick) => ds.profiles.find((p) => p.id === pick) || ds.profiles.find((p) => p.id === k?.profile_id) || ds.profiles[0];
const upper = (s) => String(s || '').toUpperCase();
const N = (v) => fmtNum(v, '.');

// Giá trị mặc định khi mới chọn loại: data = loadDocData({kind:'contract'})
// pick: id đơn vị bên bán đã chọn (công ty / hộ kinh doanh) — thông tin bên bán lấy theo đơn vị đó ở Cài đặt → Mẫu in
export function contractDefaults(kind, data, ds, pick) {
  const k = data.k; const o = data.o; const c = data.cust || {}; const x = custExtra(c); const prof = contractProfile(ds, k, pick);
  const [acct, ...bank] = String(prof.bank_line || '').split(' - ');
  const vatIn = Number(o.vat_rate) > 0;
  const adv = Number(k?.advance_amount) || 0;
  // Đơn chưa có hợp đồng: ngày ký hôm nay, số theo ngày ký như cách máy chủ tự cấp (1009/2026/HĐKT)
  const sign = k?.sign_date || new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
  const code = k?.code || `${sign.slice(8, 10)}${sign.slice(5, 7)}/${sign.slice(0, 4)}/HĐKT`;
  const base = {
    b_profile: prof.id, so_hd: kind === 'nguyen_tac' ? code.replace(/HĐKT$/, 'HĐNT') : code, ngay_ky: sign, noi_ky: 'Hà Nội', dia_diem_ky: '',
    a_ten: upper(x.tax_name || o.customer_name), a_dai_dien: k?.rep_name || c.contact || '', a_chuc_vu: k?.rep_title || '', a_dia_chi: x.tax_address || c.address || o.customer_address || '',
    a_dien_thoai: phoneFmt(o.customer_phone || c.phone), a_mst: k?.tax_code || x.tax_code || '', a_cccd: '', a_cccd_cap: '', a_theo_doi: '', a_tai_khoan: '', a_chu_tk: '', a_ngan_hang: '',
    b_ten: upper(prof.legal_name || prof.name), b_dai_dien: prof.representative || '', b_chuc_vu: prof.rep_title || '', b_dia_chi: prof.address || '', b_mst: prof.tax_code || '',
    b_dien_thoai: prof.phone || '', b_tai_khoan: bank.length ? acct.trim() : String(prof.bank_line || ''), b_chu_tk: prof.legal_name || '', b_ngan_hang: bank.join(' - ').trim(),
  };
  if (kind === 'nguyen_tac') return { ...base, dia_diem_ky: `Văn phòng ${prof.legal_name || prof.name || ''}`, thoi_han: '12 tháng', so_ban: '04', dieu_khoan: T.nguyen_tac };
  const names = goodsLines('don_dat_hang', data).map((l) => l.name).filter(Boolean);
  if (kind === 'kinh_te') {
    // Thuế theo đơn nếu đơn có tính thuế, không thì mặc định 8%
    const rate = vatIn ? fmtNum(o.vat_rate) : '8';
    return {
      ...base,
      chu_de: names.length ? names.slice(0, 3).join(', ').toLowerCase() + (names.length > 3 ? '…' : '') + '.' : '',
      vat_rate: rate,
      ghi_chu_gia: `- Đơn giá trên đã bao gồm ${rate}% VAT.\n${T.kt_ghi_chu}`,
      chat_luong: T.kt_chat_luong,
      giao_hang: `- Địa điểm giao hàng: ${data.orderInfo?.recv_address || o.customer_address || ''}\n- Thời gian giao hàng: ........ ngày kể từ ngày bên B nhận đặt cọc.`,
      doi_tra: T.kt_doi_tra,
      thanh_toan: `${adv > 0 ? `- Đặt cọc: **${N(adv)} đồng** *(Bằng chữ: ${moneyWords(adv)})*` : '- Đặt cọc: **................ đồng** *(Bằng chữ: ................................)*'}\n- Phần giá trị còn lại của đơn hàng sẽ được Bên A thanh toán cho Bên B ngay sau khi nhận đủ hàng tại công trình.\n- Thanh toán: Chuyển khoản.\n- Hồ sơ thanh toán bao gồm:\n+ Biên bản giao nhận hàng hóa có chữ ký của hai bên.\n+ Giấy đề nghị thanh toán.\n+ Hóa đơn VAT (Hóa đơn GTGT sẽ được xuất sau mỗi đợt giao hàng).`,
      trach_nhiem: T.kt_trach_nhiem, cam_ket: T.cam_ket, hieu_luc: T.hieu_luc,
    };
  }
  return {
    ...base,
    chu_de: names.length ? names.slice(0, 3).join(', ').toLowerCase() + (names.length > 3 ? '…' : '') : '',
    ghi_chu_gia: `- Đơn giá trên đã bao gồm chi phí bốc hàng lên, chưa bao gồm chi phí vận chuyển, chưa bao gồm chi phí dỡ hàng xuống.\n- Đơn giá trên ${vatIn ? 'đã' : 'chưa'} bao gồm ${vatIn ? fmtNum(o.vat_rate) : 8}% VAT.`,
    chat_luong: kind === 'ca_nhan' ? T.chat_luong_cn : T.chat_luong_cty,
    giao_hang: `- Địa điểm giao hàng: ${data.orderInfo?.recv_address || o.customer_address || '................................'}\n- Thời gian giao hàng: ................................`,
    doi_tra: T.doi_tra,
    thanh_toan: `${adv > 0 ? `- Đặt cọc: ${N(adv)} đồng (Bằng chữ: ${moneyWords(adv)}) ngay sau khi ký hợp đồng.` : '- Đặt cọc: ................ đồng ngay sau khi ký hợp đồng.'}\n- Số còn lại thanh toán ngay sau khi nhận đủ hàng tại công trình.\n- Thanh toán: Chuyển khoản.\n- Hồ sơ thanh toán bao gồm:\n+ Biên bản giao nhận hàng hóa có chữ ký của hai bên.${kind === 'ca_nhan' ? '\n+ Giấy đề nghị thanh toán.' : ''}${vatIn ? '\n+ Hóa đơn VAT.' : ''}`,
    trach_nhiem: T.trach_nhiem, cam_ket: T.cam_ket, hieu_luc: T.hieu_luc,
  };
}

// ---------- Dựng HTML ----------
const S = 'font-size:12pt';
const P = (inner, st = '') => `<p style="${S}; line-height:1.5${st ? '; ' + st : ''}">${inner}</p>`;
export const B = (s) => `<strong>${s}</strong>`;
export const I = (s) => `<em>${s}</em>`;
export const center = 'text-align:center';
// Văn bản nhiều dòng: "# " tiêu đề đậm, "- " gạch đầu dòng, "+ " ý con
function block(txt, vals = {}) {
  const fill = (s) => s.replace(/\{([a-z_]+)\}/g, (m, k) => (vals[k] !== undefined ? vals[k] : m));
  return String(txt || '').split('\n').map((ln) => {
    const t = fill(ln.trimEnd());
    if (!t.trim()) return '';
    if (t.startsWith('# ')) return P(B(I(esc(t.slice(2)))), 'margin-top:3pt');
    if (t.startsWith('+ ')) return P(`+&nbsp; ${esc(t.slice(2))}`, 'margin-left:22pt; text-align:justify');
    if (t.startsWith('- ')) return P(`-&nbsp; ${esc(t.slice(2))}`, 'margin-left:8pt; text-align:justify');
    return P(esc(t), 'text-align:justify');
  }).join('');
}
const article = (title, body) => P(B(`<u>${esc(title)}</u>`), 'margin-top:8pt; margin-bottom:2pt') + body;
// Dòng "Nhãn : giá trị" trong phần thông tin hai bên (dòng trống thì bỏ)
const line = (label, value, extra = '') => (String(value || '').trim() ? P(`${B(label)}: ${esc(value)}${extra}`) : '');
function party(title, f, p, kind) {
  const rep = String(f[`${p}_dai_dien`] || '').trim();
  const role = String(f[`${p}_chuc_vu`] || '').trim();
  let h = P(`${B(`${esc(title)}: ${esc(f[`${p}_ten`] || '')}`)}`, 'margin-top:4pt');
  if (rep || role) h += P(`${B('Đại diện')}: ${B(esc(rep))}${role ? `&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;${B('Chức vụ')}: ${esc(role)}` : ''}`);
  h += line('Địa chỉ', f[`${p}_dia_chi`]) + line('Điện thoại', f[`${p}_dien_thoai`]);
  if (p === 'a' && kind === 'ca_nhan') h += line('CCCD', f.a_cccd, f.a_cccd_cap ? ` ${esc(f.a_cccd_cap)}` : '') + line('Người theo dõi hợp đồng', f.a_theo_doi);
  else h += line('Mã số thuế', f[`${p}_mst`]);
  h += line('Tài khoản', f[`${p}_tai_khoan`]) + line('Chủ tài khoản', f[`${p}_chu_tk`]) + line('Ngân hàng', f[`${p}_ngan_hang`]);
  return h;
}
export function dateParts(iso) { const [y, m, d] = String(iso || '').slice(0, 10).split('-'); return y ? { d, m, y } : null; }

// Bảng Điều 1: khối lượng, đơn giá theo hàng trong đơn; VAT, vận chuyển lấy từ đơn
function goodsTable(data) {
  const o = data.o; const g = goodsLines('don_dat_hang', data);
  const goods = g.reduce((s, l) => s + l.total, 0);
  const vat = Number(o.vat_total || 0); const total = Number(o.order_total || 0);
  const ship = Math.max(0, total - Number(o.goods_total || 0) - vat);
  const disc = Math.max(0, goods - Number(o.goods_total || 0));
  const td = (h, st = '') => `<td style="vertical-align:middle${st ? '; ' + st : ''}"><p style="font-size:11pt${st.includes('right') ? '; text-align:right' : st.includes('center') ? '; text-align:center' : ''}">${h}</p></td>`;
  const head = ['STT', 'Tên sản phẩm', 'Số lượng', 'ĐVT', 'Đơn giá', 'Thành tiền'].map((x) => td(B(x), 'text-align:center')).join('');
  const rows = g.map((l, i) => `<tr>${td(String(i + 1), 'text-align:center')}${td(esc(l.name) + (l.sub ? `<br>${I(esc(l.sub).replace(/\n/g, '<br>'))}` : ''))}${td(N(l.qty), 'text-align:center')}${td(esc(l.unit || ''), 'text-align:center')}${td(N(l.price), 'text-align:right')}${td(N(l.total), 'text-align:right')}</tr>`).join('');
  const sum = (label, v) => `<tr>${td('')}${td('')}<td colspan="3" style="vertical-align:middle"><p style="font-size:11pt; text-align:center">${B(label)}</p></td>${td(B(N(v)), 'text-align:right')}</tr>`;
  const words = `<tr><td colspan="6"><p style="font-size:11pt">${B(I(`Bằng chữ: ${esc(moneyWords(total, true))}./.`))}</p></td></tr>`;
  return `<table data-border="1" style="font-size:11pt; margin-top:4pt"><colgroup><col style="width:40px"><col><col style="width:80px"><col style="width:52px"><col style="width:80px"><col style="width:104px"></colgroup><tbody>
<tr>${head}</tr>${rows}${sum('Tổng tiền', goods)}${disc > 0 ? sum('Chiết khấu', -disc) : ''}${Number(o.vat_rate) > 0 ? sum(`VAT ${fmtNum(o.vat_rate)}%`, vat) : ''}${ship > 0 ? sum('Vận chuyển', ship) : ''}${sum('Tổng thanh toán', total)}${words}</tbody></table>`;
}
function signs(leftTitle, rightTitle, leftNote, rightNote, leftName, rightName) {
  const cell = (t, n, name) => `<td><p style="${S}; ${center}">${B(t)}</p>${n ? `<p style="font-size:11pt; ${center}">${I(n)}</p>` : ''}<p style="${S}">&nbsp;</p><p style="${S}">&nbsp;</p><p style="${S}">&nbsp;</p><p style="${S}">&nbsp;</p><p style="${S}; ${center}">${B(esc(name || ''))}</p></td>`;
  return `<table data-border="0" style="margin-top:12pt"><colgroup><col><col></colgroup><tbody><tr>${cell(leftTitle, leftNote, leftName)}${cell(rightTitle, rightNote, rightName)}</tr></tbody></table>`;
}
const bareName = (s) => upper(String(s || '').replace(/^(ông|bà|anh|chị)\s+/i, ''));

// ---------- Hợp đồng kinh tế (công ty): dựng theo mẫu Word của công ty ----------
// Times 13, giãn dòng 1,5; khoảng cách tính theo cỡ chữ (em) để in "chữ 80%" vẫn đúng tỷ lệ.
// Gạch đầu dòng thụt treo: dấu "-"/"+" cộng vài dấu cách cứng đúng bằng phần thụt, các dòng sau thẳng hàng với chữ.
export const KS = 'font-size:13pt';
export const KP = (inner, st = '', lh = 1.5) => `<p style="${KS}; line-height:${lh}${st ? '; ' + st : ''}">${inner}</p>`;
// Chữ trong ô nhiều dòng: **đậm**, *nghiêng*
export const rich = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/\*(.+?)\*/g, '<em>$1</em>');
const GLYPH = { '-': 0.333, '+': 0.564 }; // độ rộng dấu theo em (Times / Tinos), dấu cách cứng 0,25 em
export function li(mark, text, left, n, st = '') {
  const hang = (GLYPH[mark] + n * 0.25).toFixed(3);
  return KP(`${mark}${'&nbsp;'.repeat(n)}${rich(text)}`, `margin-left:${left}em; text-indent:-${hang}em; text-align:justify${st ? '; ' + st : ''}`);
}
// Mức thụt theo mẫu: "rong" (Điều 1, 2, 5: chữ cách lề 0,75 cm, ý con 1,25 cm), "hep" (Điều 3, 6, 7, 8: 0,5 cm)
const LV = { rong: { '-': [1.635, 4], '+': [2.725, 3] }, hep: { '-': [1.09, 3], '+': [1.9, 3] } };
function blockKT(txt, lv = 'rong', st = '') {
  return String(txt || '').split('\n').map((ln) => {
    const t = ln.trimEnd();
    if (!t.trim()) return '';
    if (t.startsWith('# ')) return KP(B(I(rich(t.slice(2)))), st);
    const mk = t[0]; if ((mk === '-' || mk === '+') && t[1] === ' ') { const [left, n] = LV[lv][mk]; return li(mk, t.slice(2).trim(), left, n, st); }
    return KP(rich(t), `text-indent:2.18em; text-align:justify${st ? '; ' + st : ''}`);
  }).join('');
}
const articleKT = (title, body) => KP(B(`<u>${esc(title)}</u>`), 'margin-top:10pt') + body;
// Dòng thông tin hai bên: nhãn đậm; bên mua để trống vẫn giữ nhãn để ghi tay như mẫu
const lineKT = (label, value, keep) => (String(value || '').trim() || keep ? KP(`${B(`${label}:`)} ${esc(value || '')}`, '', 1.7) : '');
function partyKT(title, f, p) {
  const keep = p === 'a'; const rep = String(f[`${p}_dai_dien`] || '').trim(); const role = String(f[`${p}_chuc_vu`] || '').trim();
  let h = KP(B(`${esc(title)}: ${esc(f[`${p}_ten`] || '')}`), 'margin-top:4pt', 1.7);
  if (rep || role || keep) h += KP(`${B(`Đại diện: ${esc(rep)}`)}${'&nbsp;'.repeat(rep ? 6 : 40)}${B('Chức vụ:')} ${esc(role)}`, '', 1.7);
  h += lineKT('Địa chỉ', f[`${p}_dia_chi`], keep) + lineKT('Mã số thuế', f[`${p}_mst`], keep);
  if (p === 'b') h += lineKT('Điện thoại', f.b_dien_thoai) + lineKT('Tài khoản', f.b_tai_khoan) + lineKT('Chủ tài khoản', f.b_chu_tk) + lineKT('Ngân hàng', f.b_ngan_hang);
  return h;
}
// Thuế suất ghi trên hợp đồng (ô "Thuế VAT (%)"), trống thì 8%
export const contractVatRate = (f) => { const s = String(f?.vat_rate ?? '').trim(); if (!s) return 8; const n = Number(s.replace(',', '.')); return Number.isFinite(n) && n > 0 ? n : 0; };
// Số tiền bảng Điều 1: tiền hàng theo đơn, thuế tính sẵn theo thuế suất hợp đồng (đơn đã tính thuế cùng mức thì lấy đúng số của đơn)
export function contractTotals(data, f) {
  const o = data.o; const g = goodsLines('don_dat_hang', data);
  const goods = g.reduce((s, l) => s + l.total, 0);
  const net = Number(o.goods_total || 0); const disc = Math.max(0, goods - net);
  const rate = contractVatRate(f);
  const vat = rate && Number(o.vat_rate) === rate ? Number(o.vat_total || 0) : Math.round((net * rate) / 100);
  const ship = Math.max(0, Number(o.order_total || 0) - net - Number(o.vat_total || 0));
  return { g, goods, disc, rate, vat, ship, total: net + vat + ship };
}
function goodsTableKT(data, f) {
  const t = contractTotals(data, f);
  const td = (h, al = '', span = 1) => `<td${span > 1 ? ` colspan="${span}"` : ''} style="vertical-align:middle"><p style="${KS}; line-height:1.2${al ? `; text-align:${al}` : ''}">${h}</p></td>`;
  const head = ['STT', 'Tên sản phẩm', 'Số lượng', 'ĐVT', 'Đơn giá', 'Thành tiền'].map((x) => td(B(x), 'center')).join('');
  const rows = t.g.map((l, i) => `<tr>${td(String(i + 1), 'center')}${td(esc(l.name) + (l.sub ? `<br>${I(esc(l.sub).replace(/\n/g, '<br>'))}` : ''))}${td(N(l.qty), 'center')}${td(esc(l.unit || ''), 'center')}${td(N(l.price), 'right')}${td(N(l.total), 'right')}</tr>`).join('');
  const sum = (label, v, bold) => `<tr>${td('')}${td('')}${td(B(label), 'left', 3)}${td(bold ? B(N(v)) : N(v), 'right')}</tr>`;
  return `<table data-border="1" style="${KS}; margin-top:4pt"><colgroup><col style="width:45px"><col><col style="width:78px"><col style="width:62px"><col style="width:82px"><col style="width:104px"></colgroup><tbody>
<tr>${head}</tr>${rows}${sum('Tổng tiền', t.goods)}${t.disc > 0 ? sum('Chiết khấu', -t.disc) : ''}${t.rate ? sum(`VAT ${fmtNum(t.rate)}%`, t.vat, true) : ''}${t.ship > 0 ? sum('Vận chuyển', t.ship) : ''}${sum('Tổng thanh toán', t.total, true)}</tbody></table>`
    + KP(B(I(`Bằng chữ: ${esc(moneyWords(t.total))}.`)), 'margin-top:4pt; text-indent:0.6em');
}
function contractHtmlKT(f, data) {
  const dp = dateParts(f.ngay_ky);
  const dateTxt = `${esc(f.noi_ky || 'Hà Nội')}, ngày ${dp ? `${dp.d} tháng ${dp.m} năm ${dp.y}` : '...... tháng ...... năm ........'}`;
  const at = String(f.dia_diem_ky || '').trim();
  const can = (s) => KP(`-&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;${I(s)}`, 'text-align:justify');
  const signCell = (t, name) => `<td><p style="${KS}; ${center}">${B(t)}</p><p style="${KS}">&nbsp;</p><p style="${KS}">&nbsp;</p><p style="${KS}">&nbsp;</p><p style="${KS}">&nbsp;</p><p style="${KS}; ${center}">${B(esc(name || ''))}</p></td>`;
  return KP(B('CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM'), center) + KP(B('Độc lập – Tự do – Hạnh phúc'), center) + KP(B('---------------'), center)
    + KP(B(I(dateTxt)), 'text-align:right; margin-top:12pt; margin-bottom:12pt')
    + `<p style="font-size:20pt; line-height:1.2; ${center}; margin-bottom:6pt">${B('HỢP ĐỒNG KINH TẾ')}</p>`
    + KP(B(`Số: ${esc(f.so_hd || '')}`), `${center}; margin-bottom:12pt`)
    + can('Căn cứ pháp lệnh HĐKT ngày 25/9/1989 của hội đồng nhà nước và các văn bản hướng dẫn thi hành của các cấp các ngành.')
    + can('Căn cứ nghị định số 17/HĐBT ngày 16/01/1990 của chính phủ quy định chi tiết thi hành pháp lệnh hợp đồng kinh tế.')
    + can('Căn cứ nhu cầu của hai bên.')
    + (at ? KP(`${dp ? `Hôm nay, ngày ${dp.d}/${dp.m}/${dp.y}` : 'Hôm nay, ngày ..... tháng ..... năm ......'} tại ${esc(at)},`) : '')
    + KP('Chúng tôi gồm:', 'margin-bottom:8pt')
    + partyKT('BÊN A ( Bên mua )', f, 'a') + partyKT('BÊN B ( Bên bán )', f, 'b')
    + KP(B(I(`Hai bên thỏa thuận ký kết hợp đồng kinh tế mua bán: ${esc(f.chu_de || '')}`)), 'margin-top:6pt; margin-bottom:10pt')
    + articleKT('Điều 1: KHỐI LƯỢNG, ĐƠN GIÁ, QUY CÁCH HÀNG HÓA:', goodsTableKT(data, f) + blockKT(f.ghi_chu_gia, 'rong', 'font-style:italic'))
    + articleKT('Điều 2. CHẤT LƯỢNG HÀNG HÓA:', blockKT(f.chat_luong))
    + articleKT('Điều 3. THỜI GIAN – PHƯƠNG THỨC GIAO HÀNG:', blockKT(f.giao_hang, 'hep'))
    + articleKT('Điều 4. ĐIỀU KIỆN ĐỔI TRẢ:', blockKT(f.doi_tra))
    + articleKT('Điều 5. HÌNH THỨC THANH TOÁN:', blockKT(f.thanh_toan))
    + articleKT('Điều 6. TRÁCH NHIỆM HAI BÊN:', blockKT(f.trach_nhiem, 'hep'))
    + articleKT('Điều 7. CAM KẾT CHUNG:', blockKT(f.cam_ket, 'hep'))
    + articleKT('Điều 8. HIỆU LỰC HỢP ĐỒNG:', blockKT(f.hieu_luc, 'hep'))
    + `<table data-border="0" style="margin-top:12pt"><colgroup><col><col></colgroup><tbody><tr>${signCell('ĐẠI DIỆN BÊN A', bareName(f.a_dai_dien))}${signCell('ĐẠI DIỆN BÊN B', bareName(f.b_dai_dien))}</tr></tbody></table>`;
}
// ---------- Hợp đồng nguyên tắc: dựng theo mẫu "HDNT" của công ty ----------
// Cùng chữ Times 13, giãn dòng 1,5, lề như hợp đồng kinh tế. Thông tin hai bên là bảng không viền: nhãn | ":" | nội dung (như cột tab của mẫu Word).
const NTC = `${KS}; line-height:1.5`;
const ntRow = (label, html) => `<tr><td><p style="${NTC}">${label ? esc(label) : ''}</p></td><td><p style="${NTC}">:</p></td><td><p style="${NTC}">${html}</p></td></tr>`;
const ntLines = (v) => String(v || '').split('\n').map((x) => x.trim()).filter(Boolean);
// Bên mua (a): để trống vẫn giữ nhãn để ghi tay; bên bán (b): đại diện và chức vụ chung một dòng như mẫu
// join: đại diện và chức vụ chung một dòng (mặc định bên bán; biên bản xác nhận công nợ: cả hai bên)
export function partyNT(title, f, p, join = p === 'b') {
  const keep = p === 'a'; const rows = [];
  const add = (label, v, bold) => { const t = String(v || '').trim(); if (t || keep) rows.push(ntRow(label, bold ? B(esc(t)) : esc(t))); };
  const rep = String(f[`${p}_dai_dien`] || '').trim(); const role = String(f[`${p}_chuc_vu`] || '').trim();
  if (join) { if (rep || role || keep) rows.push(ntRow('Đại diện', `${B(esc(rep))}${'&nbsp;'.repeat(rep ? 8 : 40)}Chức vụ: ${esc(role)}`)); }
  else { add('Đại diện', rep, true); add('Chức vụ', role); }
  add('Địa chỉ', f[`${p}_dia_chi`]);
  if (p === 'a') { add('Điện thoại', f.a_dien_thoai); add('Mã số thuế', f.a_mst); } else { add('Mã số thuế', f.b_mst); add('Điện thoại', f.b_dien_thoai); }
  const acc = ntLines(f[`${p}_tai_khoan`]);
  if (acc.length) acc.forEach((x, i) => rows.push(ntRow(i ? '' : 'Tài khoản', esc(x)))); else add('Tài khoản', '');
  // Chủ tài khoản, ngân hàng: chỉ in khi có (bên bán luôn có; hợp đồng cũ có thể đã ghi cho bên mua)
  const owner = String(f[`${p}_chu_tk`] || '').trim(); const bank = String(f[`${p}_ngan_hang`] || '').trim();
  if (owner) rows.push(`<tr><td colspan="3"><p style="${NTC}">Chủ tài khoản: ${esc(owner)}</p></td></tr>`);
  if (bank) rows.push(ntRow('Ngân hàng', esc(bank)));
  return KP(B(`${esc(title)}: ${esc(f[`${p}_ten`] || '')}`), 'margin-top:6pt')
    + `<table data-border="0"><colgroup><col style="width:112px"><col style="width:14px"><col></colgroup><tbody>${rows.join('')}</tbody></table>`;
}
// Điều khoản: "# " tên điều (đậm), "1. " khoản đánh số, "- " / "+ " gạch đầu dòng, "* " gạch đầu dòng ngang hàng khoản; dòng thường canh đều
export function blockNT(txt, vals = {}) {
  const fill = (x) => x.replace(/\{([a-z_]+)\}/g, (m, k) => (vals[k] !== undefined ? vals[k] : m));
  return String(txt || '').split('\n').map((ln) => {
    const s0 = fill(ln.trim());
    if (!s0) return '';
    if (s0.startsWith('# ')) return KP(B(rich(s0.slice(2))), 'margin-top:6pt; text-align:justify');
    const num = /^(\d+(?:\.\d+)*\.)\s+(.*)$/.exec(s0);
    if (num) return KP(`${num[1]}${'&nbsp;'.repeat(3)}${rich(num[2])}`, `margin-left:1.6em; text-indent:-${(num[1].length * 0.38 + 0.75).toFixed(2)}em; text-align:justify`);
    if (s0.startsWith('* ')) return li('-', s0.slice(2).trim(), 1.6, 5);
    if (s0.startsWith('- ')) return li('-', s0.slice(2).trim(), 2.1, 7);
    if (s0.startsWith('+ ')) return li('+', s0.slice(2).trim(), 2.9, 4);
    return KP(rich(s0), 'text-align:justify');
  }).join('');
}
// Bảng ký hai bên: tên bên (đậm), ghi chú nghiêng, chỗ ký; tên người ký nếu có
export function signNT(left, right) {
  const cell = ([t, n, name]) => `<td><p style="${KS}; ${center}">${B(t)}</p>${n ? `<p style="${KS}; ${center}">${I(n)}</p>` : ''}<p style="${KS}">&nbsp;</p><p style="${KS}">&nbsp;</p><p style="${KS}">&nbsp;</p><p style="${KS}">&nbsp;</p>${name ? `<p style="${KS}; ${center}">${B(esc(name))}</p>` : ''}</td>`;
  return `<table data-border="0" style="margin-top:14pt"><colgroup><col><col></colgroup><tbody><tr>${cell(left)}${cell(right)}</tr></tbody></table>`;
}
export const nationalNT = () => KP(B('CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM'), center) + KP(B('Độc lập – Tự do – Hạnh phúc'), center) + KP(B('---------------'), center);
function contractHtmlNT(f) {
  const dp = dateParts(f.ngay_ky); const at = String(f.dia_diem_ky || '').trim();
  const so = String(f.so_ban || '04').trim(); const half = Number(so) > 0 ? String(Math.floor(Number(so) / 2)).padStart(so.length, '0') : '....';
  const can = (x) => KP(`–&nbsp;&nbsp;${I(x)}`, 'text-align:justify');
  return nationalNT()
    + `<p style="font-size:18pt; line-height:1.3; ${center}; margin-top:14pt">${B('HỢP ĐỒNG NGUYÊN TẮC MUA BÁN HÀNG HÓA')}</p>`
    + KP(B(`Số: ${esc(f.so_hd || '....../HĐNT')}`), `${center}; margin-bottom:10pt`)
    + can('Căn cứ theo Luật Thương mại năm 2006;') + can('Căn cứ nhu cầu, khả năng và sự thỏa thuận của hai Bên.')
    + KP(`${dp ? `Hôm nay, ngày ${dp.d} tháng ${dp.m} năm ${dp.y}` : 'Hôm nay, ngày ...... tháng ...... năm ........'}${at ? ` tại ${esc(at)}` : ''}, chúng tôi gồm:`, 'margin-top:4pt; text-align:justify')
    + partyNT('BÊN A ( Bên mua )', f, 'a') + partyNT('BÊN B ( Bên bán )', f, 'b')
    + KP('Hai Bên cùng đồng ý ký kết Hợp đồng nguyên tắc mua bán hàng hóa với các điều khoản sau:', 'margin-top:8pt; text-align:justify')
    + blockNT(f.dieu_khoan, { thoi_han: esc(f.thoi_han || '12 tháng'), so_ban: esc(so), moi_ben: half })
    + signNT(['BÊN BÁN', '(Đại diện bên bán ký và đóng dấu)'], ['BÊN MUA', '(Đại diện bên mua ký và đóng dấu)']);
}
// Lề trang (mm): hợp đồng công ty theo lề mẫu Word (trên 1,75 cm, dưới 1,7 cm, trái phải 2,54 cm)
export const contractMargin = (kind) => (kind === 'kinh_te' || kind === 'nguyen_tac' ? { top: 17.5, right: 25.4, bottom: 17, left: 25.4 } : { top: 15, right: 15, bottom: 15, left: 20 });

export function contractHtml(kind, f, data) {
  if (kind === 'kinh_te') return contractHtmlKT(f, data);
  if (kind === 'nguyen_tac') return contractHtmlNT(f);
  const dp = dateParts(f.ngay_ky);
  const dateTxt = dp ? `${esc(f.noi_ky || 'Hà Nội')}, ngày ${dp.d} tháng ${dp.m} năm ${dp.y}` : `${esc(f.noi_ky || 'Hà Nội')}, ngày ...... tháng ...... năm ........`;
  let h = P(B('CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM'), center) + P(B('Độc lập – Tự do – Hạnh phúc'), center) + P('---------------', center)
    + P(I(B(dateTxt)), 'text-align:right; margin-top:4pt');
  const at = String(f.dia_diem_ky || '').trim();
  const today = dp ? `Hôm nay, ngày ${dp.d}/${dp.m}/${dp.y}` : 'Hôm nay, ngày ..... tháng ..... năm ......';
  h += P(`<span style="font-size:16pt">${B('HỢP ĐỒNG KINH TẾ')}</span>`, `${center}; margin-top:8pt`) + P(B(`Số: ${esc(f.so_hd || '')}`), center)
    + P(I('- Căn cứ pháp lệnh HĐKT ngày 25/9/1989 của hội đồng nhà nước và các văn bản hướng dẫn thi hành của các cấp các ngành.'), 'margin-top:6pt; text-align:justify')
    + P(I('- Căn cứ nghị định số 17/HĐBT ngày 16/01/1990 của chính phủ quy định chi tiết thi hành pháp lệnh hợp đồng kinh tế.'), 'text-align:justify')
    + P(I('- Căn cứ nhu cầu của hai bên.'))
    + (at ? P(`${today} tại ${esc(at)},`) : '') + P('Chúng tôi gồm:')
    + party('BÊN A ( Bên mua )', f, 'a', kind) + party('BÊN B ( Bên bán )', f, 'b', kind)
    + P(I(B(`Hai bên thỏa thuận ký kết hợp đồng kinh tế mua bán: ${esc(f.chu_de || '')}`)), 'margin-top:6pt')
    + article('Điều 1: KHỐI LƯỢNG, ĐƠN GIÁ, QUY CÁCH HÀNG HÓA:', goodsTable(data) + (String(f.ghi_chu_gia || '').trim() ? P(B(I('Ghi chú :')), 'margin-top:4pt') + block(f.ghi_chu_gia).replace(/<p style="/g, '<p style="font-style:italic; ') : ''))
    + article('Điều 2. CHẤT LƯỢNG HÀNG HÓA:', block(f.chat_luong))
    + article('Điều 3. THỜI GIAN – PHƯƠNG THỨC GIAO HÀNG:', block(f.giao_hang))
    + article('Điều 4. ĐIỀU KIỆN ĐỔI TRẢ:', block(f.doi_tra))
    + article('Điều 5. HÌNH THỨC THANH TOÁN:', block(f.thanh_toan))
    + article('Điều 6. TRÁCH NHIỆM HAI BÊN:', block(f.trach_nhiem))
    + article('Điều 7. CAM KẾT CHUNG:', block(f.cam_ket))
    + article('Điều 8. HIỆU LỰC HỢP ĐỒNG:', block(f.hieu_luc))
    + signs('ĐẠI DIỆN BÊN A', 'ĐẠI DIỆN BÊN B', '', '', bareName(f.a_dai_dien), bareName(f.b_dai_dien));
  return h;
}

// Chứng từ in được (cùng dạng với buildPrintDoc): nội dung đã sửa tay nếu có, không thì dựng từ mẫu
export function buildContractDoc(kind, fields, data, ds, bodyHtml) {
  const f = { ...contractDefaults(kind, data, ds, fields?.b_profile), ...(fields || {}) };
  const html = bodyHtml ? sanitizeHtml(bodyHtml) : contractHtml(kind, f, data);
  const code = f.so_hd || data.k?.code || '';
  return { html, font: 'Tinos', base: ds?.base ?? 0, paper: 'A4', orient: 'portrait', margin: contractMargin(kind),
    filename: `hop-dong_${String(code).replace(/[/:*?"<>|\\]+/g, '-')}.pdf`, title: CONTRACT_KINDS[kind].label, code, type: `hop_dong_${kind}` };
}
