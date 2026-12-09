// Giấy tờ theo khách công ty (không gắn một đơn): Hợp đồng nguyên tắc, Giấy đề nghị thanh toán theo hợp đồng nguyên tắc
// (gộp nhiều đơn đặt hàng), Biên bản xác nhận công nợ. Dựng theo 3 mẫu giấy "HDNT", "DNTT CHO HDNT", "BB XAC NHAN CONG NO".
// Mỗi loại lưu bản soạn gần nhất của khách (get_customer_doc / save_customer_doc): chỉ các trường người dùng đã sửa + nội dung sửa trực tiếp.
// Ô "Hạng mục" / "Đã thanh toán" viết mỗi dòng một khoản, các cột cách nhau bằng dấu "|".
import { fmtNum, moneyWords, custExtra, phoneFmt } from './model.js';
import { esc } from './tokens.js';
import { sanitizeHtml } from './templates.js';
import { contractDefaults, contractHtml, contractProfile, fieldsFor, KS, KP, B, I, rich, center, dateParts, partyNT, signNT, nationalNT } from './contract-templates.js';

export const COMPANY_DOCS = {
  hdnt: { label: 'Hợp đồng nguyên tắc', sub: 'Ký khung một lần, mua nhiều đơn' },
  dntt: { label: 'Đề nghị thanh toán', sub: 'Theo hợp đồng nguyên tắc, gộp nhiều đơn' },
  xncn: { label: 'Biên bản xác nhận công nợ', sub: 'Chốt công nợ đến một ngày' },
};
// Loại cần chọn đơn hàng (biên bản công nợ chỉ chọn đơn khi không đọc được sổ công nợ của khách)
export const NEEDS_ORDERS = ['dntt', 'xncn'];
export const needsOrders = (type, data) => NEEDS_ORDERS.includes(type) && !(type === 'xncn' && data?.ledger);

const N = (v) => fmtNum(Math.round(Number(v) || 0), '.');
const today = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
const dmy = (iso) => { const p = dateParts(iso); return p ? `${p.d}/${p.m}/${p.y}` : ''; };
const longDate = (iso) => { const p = dateParts(iso); return p ? `ngày ${p.d} tháng ${p.m} năm ${p.y}` : 'ngày ...... tháng ...... năm ........'; };
export const parseMoney = (v) => { const s = String(v ?? '').replace(/[^\d-]/g, ''); return s && s !== '-' ? Number(s) : 0; };
const upper = (s) => String(s || '').toUpperCase();
// "ĐẶNG TRẦN NGỮ" / "Ông Đặng Trần Ngữ" → "Đặng Trần Ngữ" (tên dưới chữ ký)
const signName = (s) => String(s || '').replace(/^(ông|bà|anh|chị)\s+/i, '').trim().toLocaleLowerCase('vi').replace(/(^|\s)(\S)/g, (m, a, c) => a + c.toLocaleUpperCase('vi'));
// Tên viết thường trong câu: tên in hoa toàn bộ thì dùng tên khách trong sổ
const plainName = (cust) => { const t = String(custExtra(cust).tax_name || '').trim(); return t && t !== t.toUpperCase() ? t : cust.name; };

// Đơn đã chọn (fields.orders = "id1,id2"; trống = các đơn còn phải thu)
export function pickedOrders(data, f) {
  const ids = String(f.orders || '').split(',').filter(Boolean);
  return data.orders.filter((o) => ids.includes(o.id));
}
export function defaultOrderIds(data) {
  const due = data.orders.filter((o) => (Number(o.net_total) || 0) - (Number(o.paid_net) || 0) >= 1);
  return (due.length ? due : data.orders.slice(-1)).map((o) => o.id).join(',');
}
// Các lần khách trả của những đơn đã chọn, đến hết ngày chốt: Đặt cọc / TT lần n / Hoàn tiền
function payRows(data, orders, until) {
  const rows = [];
  for (const o of orders) {
    const ps = data.pays.filter((p) => p.doc_id === o.id && Number(p.signed_amount) && (!until || p.pay_date <= until)).sort((a, b) => String(a.pay_date).localeCompare(String(b.pay_date)));
    ps.forEach((p, i) => {
      const v = Number(p.signed_amount);
      const what = v < 0 ? 'Hoàn tiền' : i === 0 && p.purpose === 'coc' ? 'Đặt cọc' : i === 0 ? 'Thanh toán' : `TT lần ${i + 1}`;
      rows.push({ date: p.pay_date, text: `${what} Đơn hàng ${o.code}`, amount: v });
    });
  }
  return rows.sort((a, b) => String(a.date).localeCompare(String(b.date)));
}

// Hợp đồng nguyên tắc của khách: dùng chung trình dựng với hợp đồng theo đơn; không có đơn nên dữ liệu đơn là thông tin khách
function hdntData(data) {
  const c = data.cust;
  return { k: null, cust: c, o: { customer_name: c.name, customer_address: c.address, customer_phone: c.phone, vat_rate: 0 }, orderInfo: null, lines: [], prods: {} };
}
// Thông tin hai bên đã điền ở hợp đồng nguyên tắc (biên bản công nợ, đề nghị thanh toán dùng lại); bên bán chỉ khi cùng đơn vị đứng tên
function hdntFields(data, ds, pick) {
  const saved = data.saved?.hdnt?.fields || {};
  const f = { ...contractDefaults('nguyen_tac', hdntData(data), ds, saved.b_profile), ...saved };
  if (pick && pick !== f.b_profile) {
    const fresh = contractDefaults('nguyen_tac', hdntData(data), ds, pick);
    for (const k of Object.keys(fresh)) if (k.startsWith('b_')) f[k] = fresh[k];
  }
  return f;
}

const F = (key, label, o = {}) => ({ key, label, ...o });
const GROUPS = {
  dntt: [
    { id: 'chung', label: 'Thông tin chung', fields: [F('ngay', 'Ngày lập', { type: 'date' }), F('noi', 'Nơi lập'), F('kinh_gui', 'Kính gửi', { wide: true }), F('dia_chi', 'Địa chỉ', { wide: true })] },
    { id: 'can_cu', label: 'Căn cứ', fields: [F('loi_dau', 'Lời đầu', { type: 'area', rows: 3 }), F('can_cu', 'Căn cứ theo (mỗi dòng một văn bản, tự đánh số)', { type: 'area', rows: 4 }),
      F('ky_giua', 'Được ký kết giữa', { type: 'area', rows: 2 })] },
    { id: 'tien', label: 'Số tiền', fields: [F('hang_muc', 'Các khoản (Nội dung | Số tiền)', { type: 'area', rows: 4, hint: 'Cộng thành Tổng tiền (1)' }),
      F('da_tt', 'Đã thanh toán (Ngày | Nội dung | Số tiền)', { type: 'area', rows: 4, hint: 'Cộng thành Đã thanh toán (2); còn lại (3) = (1) − (2)' })] },
    { id: 'tk', label: 'Chuyển khoản & người đề nghị', fields: [F('tk_chu', 'Chủ tài khoản', { wide: true }), F('tk_so', 'Số tài khoản'), F('tk_ngan_hang', 'Ngân hàng', { wide: true }), F('nguoi', 'Tên người đề nghị (để trống nếu ký tay)')] },
  ],
  xncn: [
    { id: 'chung', label: 'Thông tin chung', fields: [F('ngay', 'Ngày lập biên bản', { type: 'date' }), F('dia_diem', 'Địa điểm', { wide: true }), F('can_cu', 'Căn cứ', { type: 'area', rows: 2 })] },
    { id: 'ben_a', label: 'Bên A (khách)', fields: [F('a_ten', 'Tên', { wide: true }), F('a_dai_dien', 'Đại diện', { hint: 'Ghi cả "Ông / Bà"' }), F('a_chuc_vu', 'Chức vụ'), F('a_dia_chi', 'Địa chỉ', { wide: true }),
      F('a_dien_thoai', 'Điện thoại'), F('a_mst', 'Mã số thuế'), F('a_tai_khoan', 'Tài khoản (mỗi dòng một tài khoản)', { type: 'area', rows: 2 })] },
    { id: 'ben_b', label: 'Bên B (bên mình)', fields: [F('b_ten', 'Tên', { wide: true }), F('b_dai_dien', 'Đại diện'), F('b_chuc_vu', 'Chức vụ'), F('b_dia_chi', 'Địa chỉ', { wide: true }),
      F('b_mst', 'Mã số thuế'), F('b_dien_thoai', 'Điện thoại'), F('b_tai_khoan', 'Tài khoản'), F('b_chu_tk', 'Chủ tài khoản'), F('b_ngan_hang', 'Ngân hàng', { wide: true })] },
    { id: 'cong_no', label: 'Công nợ', fields: [F('dau_ky', 'Công nợ đầu kỳ (đồng)', { money: true }), F('phat_sinh', 'Số phát sinh trong kỳ (đồng)', { money: true }),
      F('phat_sinh_ghi', 'Ghi chú phát sinh', { wide: true }), F('da_tt', 'Số tiền bên A đã thanh toán (đồng)', { money: true }), F('da_tt_ghi', 'Ghi chú đã thanh toán', { wide: true }),
      F('tu_ngay', 'Từ ngày (trống = từ lúc bắt đầu mua)', { type: 'date', hint: 'Nợ trước ngày này thành công nợ đầu kỳ' }), F('den_ngay', 'Tính đến ngày', { type: 'date' }), F('so_ban', 'Số bản lập')] },
  ],
};
export const companyFields = (type) => (type === 'hdnt' ? fieldsFor('nguyen_tac') : GROUPS[type]);

// Giá trị mặc định (phụ thuộc đơn vị đứng tên, đơn đã chọn, ngày lập)
export function companyDefaults(type, data, ds, fields = {}) {
  if (type === 'hdnt') return contractDefaults('nguyen_tac', hdntData(data), ds, fields.b_profile);
  const c = data.cust; const x = custExtra(c);
  const prof = contractProfile(ds, null, fields.b_profile || data.saved?.hdnt?.fields?.b_profile || ds.profiles.find((p) => /^công ty/i.test(String(p.legal_name || p.name || '').trim()))?.id);
  const legal = prof.legal_name || prof.name || '';
  const nt = hdntFields(data, ds, prof.id);
  const orderIds = fields.orders ?? defaultOrderIds(data);
  let orders = pickedOrders(data, { orders: orderIds });
  const day = fields.ngay || today();
  const base = { b_profile: prof.id, orders: orderIds, ngay: day };
  if (type === 'dntt') {
    const [acct, ...bank] = String(prof.bank_line || '').split(' - ');
    return {
      ...base, noi: 'Hà Nội', kinh_gui: upper(x.tax_name || c.name), dia_chi: x.tax_address || c.address || '',
      loi_dau: `Lời đầu tiên, ${legal} xin trân trọng cảm ơn sự hợp tác và tin cậy của Quý công ty trong thời gian vừa qua.`,
      can_cu: [`Hợp đồng nguyên tắc mua bán hàng hóa số ${nt.so_hd} ký ngày ${dmy(nt.ngay_ky)}`, ...orders.map((o) => `Đơn đặt hàng số ${o.code} ký ngày ${dmy(o.order_date)}`)].join('\n'),
      ky_giua: `được ký kết giữa ${plainName(c)} và ${legal}.`,
      hang_muc: orders.map((o) => `Tổng giá trị Đơn đặt hàng ${o.code} | ${N(o.net_total ?? o.order_total)}`).join('\n'),
      da_tt: payRows(data, orders, day).map((p) => `${dmy(p.date)} | ${p.text} | ${N(p.amount)}`).join('\n'),
      tk_chu: legal, tk_so: bank.length ? acct.trim() : String(prof.bank_line || ''), tk_ngan_hang: bank.join(' - ').trim(), nguoi: '',
    };
  }
  // Biên bản xác nhận công nợ: số lấy từ sổ công nợ của khách
  if (data.ledger) return { ...base, ...xncnParties(nt, legal), ...xncnFromLedger(data, fields.tu_ngay || '', fields.den_ngay || day) };
  // Không đọc được sổ công nợ (người không có quyền xem thu chi): tính theo đơn đã chọn — chỉ các đơn lập đến ngày chốt;
  // phát sinh = giá trị đã giao (đơn chưa giao: giá trị đơn); đã thanh toán đến ngày chốt
  orders = orders.filter((o) => !o.order_date || o.order_date <= day);
  const pays = payRows(data, orders, day);
  const invs = data.taxInv.filter((t) => orders.some((o) => o.id === t.order_id) && t.direction === 'ra' && !t.voided && (!t.inv_date || t.inv_date <= day));
  return {
    ...base, ...xncnParties(nt, legal), dau_ky: '0',
    phat_sinh: N(orders.reduce((s, o) => s + (Number(o.delivered_value) > 0 ? Number(o.delivered_value) : Number(o.net_total ?? o.order_total) || 0), 0)),
    phat_sinh_ghi: invs.length ? `Theo Hóa đơn giá trị gia tăng số ${invs.map((t) => t.inv_no).join(', ')}` : orders.length ? `Theo Đơn đặt hàng số ${orders.map((o) => o.code).join(', ')}` : '',
    da_tt: N(pays.reduce((s, p) => s + p.amount, 0)),
    da_tt_ghi: pays.map((p) => `${p.text}${p.date ? ` ngày ${dmy(p.date)}` : ''}`).join('; '),
    den_ngay: day,
  };
}
const xncnParties = (nt, legal) => ({ dia_diem: nt.dia_diem_ky || `Văn phòng ${legal}`, can_cu: '- Căn cứ vào biên bản giao nhận hàng hóa;\n- Căn cứ vào thoả thuận giữa hai bên;',
  so_ban: '02', ...Object.fromEntries(Object.entries(nt).filter(([k]) => /^[ab]_/.test(k))) });

// Biên bản xác nhận công nợ theo sổ công nợ của khách (cùng nguồn với báo cáo công nợ / tuổi nợ), không theo từng đơn:
// đầu kỳ = số dư trước "từ ngày"; phát sinh = hàng đã giao (trừ hàng trả lại), nợ cũ, điều chỉnh giảm nợ; đã thanh toán = phiếu thu − hoàn tiền,
// kể cả tiền khách trả chung không gắn đơn nào. Đầu kỳ + phát sinh − đã thanh toán = số dư sổ công nợ đến hết ngày chốt.
export function xncnFromLedger(data, from, to) {
  const rows = data.ledger || [];
  const before = from ? rows.filter((r) => r.date < from) : [];
  const inRange = rows.filter((r) => (!from || r.date >= from) && r.date <= to);
  const isPay = (r) => r.type === 'thu' || r.type === 'hoan';
  const sales = inRange.filter((r) => r.type === 'ban_hang');
  const orderIds = new Set(sales.map((r) => r.order_id));
  const invs = data.taxInv.filter((t) => orderIds.has(t.order_id) && t.direction === 'ra' && !t.voided && (!t.inv_date || t.inv_date <= to));
  const codes = [...new Set(sales.map((r) => r.code))];
  const notes = [invs.length ? `Theo Hóa đơn giá trị gia tăng số ${invs.map((t) => t.inv_no).join(', ')}` : codes.length ? `Theo hóa đơn bán hàng số ${codes.join(', ')}` : '',
    inRange.some((r) => r.type === 'no_cu') && 'gồm nợ cũ', inRange.some((r) => r.type === 'tra_hang') && 'đã trừ hàng trả lại',
    inRange.some((r) => r.type === 'dieu_chinh') && 'đã trừ điều chỉnh giảm nợ'].filter(Boolean);
  return {
    dau_ky: N(before.length ? before[before.length - 1].balance : 0),
    phat_sinh: N(inRange.reduce((s, r) => s + (isPay(r) ? 0 : r.debt - r.paid), 0)), phat_sinh_ghi: notes.join(', '),
    da_tt: N(inRange.reduce((s, r) => s + (isPay(r) ? r.paid : 0), 0)),
    da_tt_ghi: inRange.filter(isPay).map((r) => `${r.type === 'hoan' ? 'Hoàn tiền' : 'Thanh toán'}${r.code ? ` ${r.code}` : ''} ngày ${dmy(r.date)}`).join('; '),
    den_ngay: to,
  };
}
// Còn nợ theo sổ công nợ đến hết ngày chốt (báo khi biên bản đã lưu / sửa tay không còn khớp sổ)
export function ledgerDueAt(data, to) {
  const rows = (data.ledger || []).filter((r) => r.date <= to);
  return rows.length ? Math.round(rows[rows.length - 1].balance) : 0;
}

// ---------- Giấy đề nghị thanh toán (theo hợp đồng nguyên tắc) ----------
const cells = (ln) => String(ln).split('|').map((x) => x.trim());
const lines = (v) => String(v || '').split('\n').map((x) => x.trim()).filter(Boolean);
export function dnttTotals(f) {
  const items = lines(f.hang_muc).map((ln) => { const c = cells(ln); return { text: c.length > 1 ? c.slice(0, -1).join(' | ') : c[0], amount: c.length > 1 ? parseMoney(c[c.length - 1]) : 0 }; });
  const paid = lines(f.da_tt).map((ln) => { const c = cells(ln); return c.length >= 3 ? { date: c[0], text: c.slice(1, -1).join(' | '), amount: parseMoney(c[c.length - 1]) } : { date: '', text: c[0], amount: c.length > 1 ? parseMoney(c[1]) : 0 }; });
  const total = items.reduce((s, x) => s + x.amount, 0); const paidSum = paid.reduce((s, x) => s + x.amount, 0);
  return { items, paid, total, paidSum, due: total - paidSum };
}
function dnttHtml(f) {
  const t = dnttTotals(f); const P1 = (h, st = '') => KP(h, `text-align:justify; text-indent:2em${st ? '; ' + st : ''}`);
  const td = (h, al = '', span = 1) => `<td${span > 1 ? ` colspan="${span}"` : ''} style="vertical-align:middle"><p style="${KS}; line-height:1.3${al ? `; text-align:${al}` : ''}">${h}</p></td>`;
  const rows = t.items.map((x, i) => `<tr>${td(String(i + 1), 'center')}${td(esc(x.text))}${td(N(x.amount), 'right')}</tr>`).join('')
    + `<tr>${td('')}${td(B('Tổng tiền (1)'))}${td(B(N(t.total)), 'right')}</tr>`
    + `<tr>${td('')}${td(B('Đã thanh toán (2)'))}${td(B(N(t.paidSum)), 'right')}</tr>`
    + t.paid.map((x) => `<tr>${td('')}${td(I(`${x.date ? `${esc(x.date)}&nbsp;&nbsp;&nbsp;&nbsp;` : ''}${esc(x.text)}`))}${td(I(N(x.amount)), 'right')}</tr>`).join('')
    + `<tr>${td('')}${td(B('Tổng thanh toán (3) = (1) - (2)'))}${td(B(N(t.due)), 'right')}</tr>`;
  const sign = `<table data-border="0" style="margin-top:6pt"><colgroup><col><col></colgroup><tbody><tr><td></td><td><p style="${KS}; ${center}">${I(`${esc(f.noi || 'Hà Nội')}, ${longDate(f.ngay)}`)}</p><p style="${KS}; ${center}">${B('Người đề nghị thanh toán')}</p><p style="${KS}">&nbsp;</p><p style="${KS}">&nbsp;</p><p style="${KS}">&nbsp;</p>${String(f.nguoi || '').trim() ? `<p style="${KS}; ${center}">${B(esc(f.nguoi))}</p>` : ''}</td></tr></tbody></table>`;
  return nationalNT()
    + `<p style="font-size:16pt; line-height:1.3; ${center}; margin-top:12pt; margin-bottom:8pt">${B('GIẤY ĐỀ NGHỊ THANH TOÁN')}</p>`
    + KP(`${B('<u>Kính gửi</u>:')} ${B(esc(f.kinh_gui || ''))}`, center)
    + (String(f.dia_chi || '').trim() ? KP(`Địa chỉ: ${esc(f.dia_chi)}`, `${center}; margin-bottom:6pt`) : '')
    + P1(rich(f.loi_dau || ''))
    + P1('Căn cứ theo:')
    + lines(f.can_cu).map((x, i) => KP(`${i + 1}.&nbsp;&nbsp;${rich(x)}`, 'margin-left:3.2em; text-indent:-1.2em; text-align:justify')).join('')
    + KP(rich(f.ky_giua || ''), 'text-align:justify')
    + P1('Chúng tôi kính đề nghị Quý công ty thanh toán số tiền cụ thể như sau:')
    + `<table data-border="1" style="${KS}; margin-top:4pt"><colgroup><col style="width:44px"><col><col style="width:120px"></colgroup><tbody><tr>${td(B('STT'), 'center')}${td(B('Nội dung'), 'center')}${td(B('Số tiền'), 'center')}</tr>${rows}</tbody></table>`
    + KP(B(I(`Bằng chữ: ${esc(moneyWords(t.due, false))}.`)), 'margin-top:4pt; text-indent:2em')
    + KP('Quý công ty thanh toán cho chúng tôi bằng chuyển khoản theo thông tin sau:', 'text-align:justify')
    + KP(B('Thông tin chuyển khoản:'))
    + KP(`Chủ tài khoản: ${esc(f.tk_chu || '')}`) + KP(`Số tài khoản: ${esc(f.tk_so || '')}`) + (String(f.tk_ngan_hang || '').trim() ? KP(esc(f.tk_ngan_hang)) : '')
    + KP(B(I('Rất mong sự hợp tác của Quý công ty!')), `${center}; margin-top:4pt`)
    + sign;
}

// ---------- Biên bản xác nhận công nợ ----------
export const xncnDue = (f) => parseMoney(f.dau_ky) + parseMoney(f.phat_sinh) - parseMoney(f.da_tt);
function xncnHtml(f) {
  const due = xncnDue(f);
  const money = (label, v, note) => KP(`${label}: ${B(`${N(parseMoney(v))} đồng`)}${String(note || '').trim() ? ` (${esc(note)})` : ''}`, 'text-align:justify');
  const so = String(f.so_ban || '02').trim(); const half = Number(so) > 0 ? String(Math.floor(Number(so) / 2)).padStart(so.length, '0') : '....';
  return nationalNT()
    + `<p style="font-size:16pt; line-height:1.3; ${center}; margin-top:12pt; margin-bottom:8pt">${B('BIÊN BẢN XÁC NHẬN CÔNG NỢ')}</p>`
    + lines(f.can_cu).map((x) => KP(I(esc(x)), 'text-align:justify')).join('')
    + KP(`Hôm nay, ${longDate(f.ngay)}${String(f.dia_diem || '').trim() ? `, tại ${esc(f.dia_diem)}` : ''}, chúng tôi gồm:`, 'margin-top:4pt; text-align:justify')
    + partyNT('BÊN A', f, 'a', true) + partyNT('BÊN B', f, 'b', true)
    + KP('Cùng nhau xác nhận về công nợ, cụ thể như sau:', 'margin-top:8pt')
    + money('Công nợ đầu kỳ', f.dau_ky) + money('Số phát sinh trong kỳ', f.phat_sinh, f.phat_sinh_ghi) + money('Số tiền bên A đã thanh toán', f.da_tt, f.da_tt_ghi)
    + KP(B(`Tính đến ${longDate(f.den_ngay || f.ngay)} bên A còn nợ bên B số tiền là: ${N(due)} đồng`), 'text-align:justify')
    + KP(I(`(Bằng chữ: ${esc(moneyWords(due, false))})`))
    + KP(`Biên bản được lập thành ${esc(so)} bản, mỗi bên giữ ${half} bản.`)
    + signNT(['Bên A', '(Đại diện bên A ký và đóng dấu)', signName(f.a_dai_dien)], ['Bên B', '(Đại diện bên B ký và đóng dấu)', signName(f.b_dai_dien)]);
}

export function companyHtml(type, f, data) {
  if (type === 'hdnt') return contractHtml('nguyen_tac', f, hdntData(data));
  return type === 'dntt' ? dnttHtml(f) : xncnHtml(f);
}
export const companyMargin = () => ({ top: 17.5, right: 25.4, bottom: 17, left: 25.4 });

// Chứng từ in được (cùng dạng với hợp đồng): nội dung đã sửa tay nếu có, không thì dựng từ mẫu
export function buildCompanyDoc(type, fields, data, ds, bodyHtml) {
  const f = { ...companyDefaults(type, data, ds, fields), ...(fields || {}) };
  const html = bodyHtml ? sanitizeHtml(bodyHtml) : companyHtml(type, f, data);
  const code = type === 'hdnt' ? f.so_hd || '' : data.cust.code || '';
  const slug = { hdnt: 'hop-dong-nguyen-tac', dntt: 'de-nghi-thanh-toan', xncn: 'xac-nhan-cong-no' }[type];
  const tail = type === 'hdnt' ? String(code).replace(/[/:*?"<>|\\]+/g, '-') : `${data.cust.code || 'khach'}_${String(f.ngay || '').replace(/-/g, '')}`;
  return { html, font: 'Tinos', base: ds?.base ?? 0, paper: 'A4', orient: 'portrait', margin: companyMargin(),
    filename: `${slug}_${tail}.pdf`, title: COMPANY_DOCS[type].label, code, type: `kh_${type}` };
}

// Dữ liệu một khách: đơn (bỏ nháp, đã hủy), các lần thu của đơn, hóa đơn VAT đã xuất (người không xem được báo cáo thuế: bỏ qua), bản soạn đã lưu,
// sổ công nợ của khách (người không có quyền xem thu chi: null — biên bản công nợ tính theo đơn đã chọn)
export async function loadCompanyData(q, rpc, customerId) {
  const [custs, orders] = await Promise.all([q('customers', [['id', 'eq', customerId]]), q('sales_orders', [['customer_id', 'eq', customerId]], 'order_date', 2000)]);
  const cust = custs[0];
  if (!cust) throw new Error('Không tìm thấy khách hàng');
  const os = orders.filter((o) => !['huy', 'nhap'].includes(o.status));
  const ids = os.map((o) => o.id);
  const [ledger, pays, taxInv, ...saved] = await Promise.all([
    rpc('customer_ledger', { customer_id: customerId }).then((r) => r.rows).catch(() => null),
    ids.length ? q('doc_payments', [['doc_id', 'in', ids]], 'pay_date', 5000) : [],
    ids.length ? q('tax_invoices', [['order_id', 'in', ids]], 'inv_date', 2000).catch(() => []) : [],
    ...Object.keys(COMPANY_DOCS).map((t) => rpc('get_customer_doc', { customer_id: customerId, type: t })),
  ]);
  return { cust: { ...cust, phone: phoneFmt(cust.phone) }, orders: os, pays, taxInv, ledger, saved: Object.fromEntries(Object.keys(COMPANY_DOCS).map((t, i) => [t, saved[i]])) };
}
