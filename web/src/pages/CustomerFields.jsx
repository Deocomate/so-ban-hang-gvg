// Biểu mẫu khách hàng (thông tin chung, xuất hóa đơn, giao hàng).
import React, { useState } from 'react';
import { useApp, useRpcData } from '../lib/store.jsx';
import { useSuppliers } from '../lib/lookups.js';
import { NeedChecks, DOC_LABEL } from './OrderDocs.jsx';
import { isCompanyGroup } from '../lib/docs/model.js';
import { Field, Input, TextArea, Select, DateInput, NumInput, Check, Tabs, Section, Picker } from '../components/ui.jsx';

export function CustomerFields({ f, set, id }) {
  const { settings, can } = useApp();
  // Nhân viên bán hàng (không có quyền danh mục): sửa được thông tin liên hệ, không đổi mức giá / công nợ
  const full = can('danh_muc');
  // Thông tin bắt buộc theo Thiết lập → Khách hàng
  const req = (k) => !!settings.customer_required_on && (settings.customer_required || []).includes(k);
  const staff = useRpcData('book_staff', {}, !!settings.customer_owner && can('owner'));
  const sups = useSuppliers();
  const owners = Array.isArray(f.owner_ids) ? f.owner_ids : [];
  const [tab, setTab] = useState('chung');
  const x = f.extra || {};
  const setX = (k, v) => set('extra', { ...(f.extra || {}), [k]: v });
  const pn = settings.price_names || [];
  const same = !!x.ship_same;
  const toggleSame = (v) => set('extra', { ...x, ship_same: v, ...(v ? { ship_name: f.name, ship_phone: f.phone, ship_address: f.address, ship_province: x.province, ship_ward: x.ward } : {}) });
  const groups = settings.customer_groups || [];
  return (
    <>
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'chung', label: 'Thông tin chung' }, { value: 'hd', label: 'Thông tin xuất hóa đơn' }]} />
      {tab === 'hd' && <div className="grid">
        <Field label="Tên đơn vị" wide required={req('tax_name')}><Input value={x.tax_name} onChange={(v) => setX('tax_name', v)} /></Field>
        <Field label="Mã số thuế" required={req('tax_code')}><Input value={x.tax_code} onChange={(v) => setX('tax_code', v)} /></Field>
        <Field label="Email nhận hóa đơn"><Input value={x.tax_email} onChange={(v) => setX('tax_email', v)} /></Field>
        <Field label="Địa chỉ xuất hóa đơn" wide required={req('tax_address')}><Input value={x.tax_address} onChange={(v) => setX('tax_address', v)} /></Field>
        <Field label="Theo dõi giấy tờ đơn hàng" wide hint="Hợp đồng, biên bản giao hàng, chứng nhận xuất xưởng, hóa đơn VAT của từng đơn">
          <Select value={x.docs_track || ''} onChange={(v) => setX('docs_track', v || undefined)} options={[{ value: '', label: 'Theo nhóm khách / tự động (theo dõi khi khách thuộc nhóm công ty hoặc có mã số thuế)' },
            { value: 'on', label: 'Luôn theo dõi' }, { value: 'off', label: 'Không theo dõi' }]} /></Field>
        <Field label="Giấy tờ khách này thường cần" wide hint="Mặc định cho đơn mới của khách; từng đơn vẫn chọn lại được">
          <NeedChecks value={x.docs_need != null ? String(x.docs_need).split(',').filter(Boolean) : Object.keys(DOC_LABEL)}
            onChange={(v) => setX('docs_need', v.length === Object.keys(DOC_LABEL).length ? undefined : v.join(','))} /></Field>
      </div>}
      {tab === 'chung' && <>
        <div className="cust-tabs-grid">
          <Section title="Thông tin khách hàng"><div className="grid">
            <Field label="Mã khách hàng" hint={id ? '' : 'Để trống: tự cấp'}><Input value={f.code} onChange={(v) => set('code', v)} /></Field>
            <Field label="Tên khách hàng" required><Input value={f.name} onChange={(v) => set('name', v)} autoFocus /></Field>
            <Field label="Điện thoại" required={req('phone')}><Input value={f.phone} onChange={(v) => set('phone', v)} inputMode="tel" /></Field>
            <Field label="Người liên hệ" required={req('contact')}><Input value={f.contact} onChange={(v) => set('contact', v)} /></Field>
            <Field label="Địa chỉ khách hàng" wide required={req('address')}><Input value={f.address} onChange={(v) => set('address', v)} /></Field>
            <Field label="Khu vực (Tỉnh/TP)"><Input value={x.province} onChange={(v) => setX('province', v)} /></Field>
            <Field label="Phường/Xã"><Input value={x.ward} onChange={(v) => setX('ward', v)} /></Field>
            {/* Khách là doanh nghiệp: mã số thuế dùng chung với tab xuất hóa đơn; đưa vào hợp đồng, đơn đặt hàng */}
            <Field label="Mã số thuế" required={req('tax_code')}><Input value={x.tax_code} onChange={(v) => setX('tax_code', v)} /></Field>
            <Field label="Tài khoản ngân hàng"><Input value={x.bank_account} onChange={(v) => setX('bank_account', v)} placeholder="Số tài khoản - Tên ngân hàng" /></Field>
            <Field label="Người đại diện"><Input value={x.representative} onChange={(v) => setX('representative', v)} /></Field>
            <Field label="Chức vụ người đại diện"><Input value={x.rep_title} onChange={(v) => setX('rep_title', v)} placeholder="vd. Giám đốc" /></Field>
          </div></Section>
          <Section title="Thông tin bổ sung"><div className="grid">
            <Field label="Nhóm khách" required={req('kind')} hint={isCompanyGroup(settings, f.kind) ? 'Nhóm công ty: xuất hóa đơn VAT, theo dõi giấy tờ đơn hàng' : f.kind && !groups.includes(f.kind) ? 'Nhóm mới, sẽ được thêm vào danh sách nhóm khi lưu' : 'Chọn nhóm có sẵn hoặc gõ tên nhóm mới'}>
              <Input value={f.kind} onChange={(v) => set('kind', v)} list="cust-groups" placeholder="vd. Khách lẻ, Công ty" /><datalist id="cust-groups">{groups.map((g) => <option key={g} value={g} />)}</datalist></Field>
            <Field label="Mức giá áp dụng" hint={full ? '' : 'Chủ sổ đặt'}><Select disabled={!full} value={String(f.price_tier)} onChange={(v) => set('price_tier', Number(v))} options={pn.map((n, i) => ({ value: String(i + 1), label: n }))} /></Field>
            <Field label="Giai đoạn"><Select value={f.stage || 'moi'} onChange={(v) => set('stage', v)} options={[{ value: 'moi', label: 'Khách mới' }, { value: 'tu_van', label: 'Đã tư vấn' }]} /></Field>
            <Field label="Ngày sinh" required={req('birthday')}><DateInput value={x.birthday || ''} onChange={(v) => setX('birthday', v)} /></Field>
            <Field label="Giới tính" required={req('gender')}><Select value={x.gender || ''} onChange={(v) => setX('gender', v)} options={['Nam', 'Nữ']} placeholder="Chọn" /></Field>
            <Field label="Email" required={req('email')}><Input value={x.email} onChange={(v) => setX('email', v)} /></Field>
            <Field label="Facebook"><Input value={x.facebook} onChange={(v) => setX('facebook', v)} /></Field>
            <Field label="Số ngày được nợ" hint="Hạn trả = ngày giao + số ngày này"><NumInput money={false} min={0} suffix="ngày" value={f.credit_days} onChange={(v) => set('credit_days', v || 0)} disabled={!full} /></Field>
            <Field label="Hạn mức nợ" hint="0 = không giới hạn"><NumInput value={f.credit_limit} onChange={(v) => set('credit_limit', v || 0)} disabled={!full} /></Field>
            {settings.customer_supplier && full && <Field label="Đồng thời là nhà cung cấp" wide hint="Công nợ phải thu và phải trả hiện cùng nhau để bù trừ">
              <Picker items={sups.data} value={f.supplier_id || null} onChange={(v) => set('supplier_id', v)} getLabel={(s) => s.name} getSub={(s) => s.code} placeholder="Không" /></Field>}
            {settings.customer_owner && can('owner') && <Field label="Người phụ trách" wide>
              <div className="taglist">{(staff.data || []).map((m) => <Check key={m.user_id} checked={owners.includes(m.user_id)} onChange={(v) => set('owner_ids', v ? [...owners, m.user_id] : owners.filter((u) => u !== m.user_id))}>{m.name}</Check>)}</div></Field>}
            <Field label="Ghi chú" wide><TextArea value={f.note} onChange={(v) => set('note', v)} /></Field>
          </div></Section>
        </div>
        <div className="ship-box stack">
          <div className="row gap"><b>Thông tin giao hàng</b><Check checked={same} onChange={toggleSame}>Giống thông tin khách hàng</Check></div>
          <div className="grid">
            <Field label="Người nhận"><Input value={x.ship_name} onChange={(v) => setX('ship_name', v)} /></Field>
            <Field label="Số điện thoại người nhận"><Input value={x.ship_phone} onChange={(v) => setX('ship_phone', v)} inputMode="tel" /></Field>
            <Field label="Địa chỉ giao hàng" wide><Input value={x.ship_address} onChange={(v) => setX('ship_address', v)} /></Field>
            <Field label="Khu vực giao hàng"><Input value={x.ship_province} onChange={(v) => setX('ship_province', v)} /></Field>
            <Field label="Phường/Xã giao hàng"><Input value={x.ship_ward} onChange={(v) => setX('ship_ward', v)} /></Field>
            <Field label="Ghi chú giao hàng" wide><Input value={x.ship_note} onChange={(v) => setX('ship_note', v)} placeholder="Ví dụ: Liên hệ người nhận trước khi giao" /></Field>
          </div>
        </div>
      </>}
    </>
  );
}
