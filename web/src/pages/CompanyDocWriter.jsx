// Soạn giấy tờ theo khách công ty: Hợp đồng nguyên tắc, Đề nghị thanh toán (gộp nhiều đơn), Biên bản xác nhận công nợ.
// Chọn loại → điền các trường (điền sẵn từ khách, các đơn đã chọn và lần thu tiền) → xem trước A4 → sửa trực tiếp nếu cần → lưu, in, tải PDF.
import React, { useEffect, useMemo, useState } from 'react';
import { useApp } from '../lib/store.jsx';
import { money, dmy } from '../lib/format.js';
import { saveFile } from '../lib/excel.js';
import { docSettings } from '../lib/docs/model.js';
import { withBaseSize, applyExportOpts } from '../lib/docs/templates.js';
import { useDocFonts } from '../lib/docs/fonts.js';
import { COMPANY_DOCS, needsOrders, ledgerDueAt, companyFields, companyDefaults, companyHtml, buildCompanyDoc, companyMargin, loadCompanyData, dnttTotals, xncnDue } from '../lib/docs/company-docs.js';
import { DirectEditor } from './ContractWriter.jsx';
import { DocPreview, ExportOpts, useExportOpts } from './Documents.jsx';
import { Btn, Field, Input, TextArea, DateInput, Check, ErrorBox, Loading, Note, Modal } from '../components/ui.jsx';

const sellerType = (p) => { const n = String(p.legal_name || p.name || ''); return /^công ty/i.test(n) ? 'Công ty' : /^(hộ kinh doanh|hkd)/i.test(n) ? 'Hộ kinh doanh' : (p.name || 'Đơn vị'); };
// Các trường tự điền lại theo đơn đã chọn / ngày lập (biên bản công nợ: theo sổ công nợ của khách)
const BY_ORDERS = { dntt: ['can_cu', 'hang_muc', 'da_tt'], xncn: ['dau_ky', 'phat_sinh', 'phat_sinh_ghi', 'da_tt', 'da_tt_ghi', 'den_ngay'] };
// Đổi các ô này thì tính lại các ô trên
const BASIS = ['ngay', 'tu_ngay', 'den_ngay'];

// Số "còn nợ" ghi trong biên bản đã sửa trực tiếp (null: không sửa trực tiếp / không đọc được)
function bodyDue(html) {
  if (!html) return null;
  const m = String(html).replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').match(/còn nợ bên B số tiền là:?\s*(-?[\d.,]+)/i);
  return m ? Number(m[1].replace(/[.,]/g, '')) : null;
}

export default function CompanyDocWriter({ customer_id, type: type0 = 'hdnt', onClose }) {
  useDocFonts();
  const { q, rpc, book, settings, can, toast } = useApp();
  const ds = useMemo(() => docSettings(book, settings), [book, settings]);
  const [data, setData] = useState(null); const [err, setErr] = useState(null);
  const [type, setType] = useState(COMPANY_DOCS[type0] ? type0 : 'hdnt');
  // Bản soạn từng loại: fields = chỉ các trường người dùng đã sửa; body = nội dung sửa trực tiếp (null = dựng từ mẫu)
  const [drafts, setDrafts] = useState({});
  // Khung bên phải: sửa chữ ngay trên văn bản (mặc định) hoặc xem bản in đúng khổ A4
  const [pane, setPane] = useState('edit');
  const [dirty, setDirty] = useState({}); const [busy, setBusy] = useState(false);
  const edit = can('ban_hang');

  useEffect(() => {
    let alive = true;
    loadCompanyData(q, rpc, customer_id).then((d) => {
      if (!alive) return;
      setData(d);
      setDrafts(Object.fromEntries(Object.keys(COMPANY_DOCS).map((t) => [t, { fields: d.saved[t]?.fields || {}, body: d.saved[t]?.body_html || null }])));
    }).catch((e) => alive && setErr(e.message));
    return () => { alive = false; };
  }, [customer_id]);

  const dr = drafts[type] || { fields: {}, body: null };
  // Hợp đồng nguyên tắc vừa sửa (chưa lưu) cũng áp sang đề nghị thanh toán / biên bản (số hợp đồng, thông tin hai bên)
  const live = useMemo(() => (data ? { ...data, saved: { ...data.saved, hdnt: { fields: drafts.hdnt?.fields || {} } } } : null), [data, drafts.hdnt]);
  const defs = useMemo(() => (live ? companyDefaults(type, live, ds, dr.fields) : {}), [live, type, ds, dr.fields]);
  const f = { ...defs, ...dr.fields };
  const [opts, setOpt] = useExportOpts();
  const doc = useMemo(() => (live ? applyExportOpts(buildCompanyDoc(type, dr.fields, live, ds, dr.body), opts) : null), [live, type, dr, ds, opts]);
  const patch = (p) => { setDrafts((s) => ({ ...s, [type]: { ...(s[type] || {}), ...p } })); setDirty((s) => ({ ...s, [type]: true })); };
  const setField = (k, v) => patch({ fields: { ...dr.fields, [k]: v } });
  // Đổi đơn / ngày: bỏ phần đã sửa tay của các ô tính theo đơn để điền lại
  const setBasis = (k, v) => patch({ fields: { ...Object.fromEntries(Object.entries(dr.fields).filter(([x]) => !(BY_ORDERS[type] || []).includes(x))), [k]: v } });
  const refill = () => patch({ fields: Object.fromEntries(Object.entries(dr.fields).filter(([x]) => !(BY_ORDERS[type] || []).includes(x))) });
  const changeSeller = (pid) => {
    if (pid === f.b_profile) return;
    patch({ fields: { ...Object.fromEntries(Object.entries(dr.fields).filter(([x]) => !/^(b_|tk_)/.test(x))), b_profile: pid } });
  };

  const save = async () => {
    if (!edit) return;
    setBusy(true);
    try {
      for (const t of Object.keys(dirty).filter((x) => dirty[x])) await rpc('save_customer_doc', { customer_id, type: t, fields: drafts[t].fields, body_html: drafts[t].body });
      setDirty({}); toast('Đã lưu giấy tờ');
    } catch (e) { toast(e.message, 'err'); } finally { setBusy(false); }
  };
  const exportPdf = async () => {
    if (!doc) return;
    setBusy(true);
    try { const { pdfBlob } = await import('../lib/docs/pdf.js'); if (await saveFile(doc.filename, await pdfBlob(doc))) toast(`Đã tạo ${doc.filename}`); }
    catch (e) { toast('Không tạo được PDF: ' + e.message, 'err'); } finally { setBusy(false); }
  };
  const printNow = async () => { if (!doc) return; try { const { printDocs } = await import('../lib/docs/pdf.js'); await printDocs(doc); } catch (e) { toast('Không in được: ' + e.message, 'err'); } };
  const anyDirty = Object.values(dirty).some(Boolean);
  const close = () => { if (anyDirty && !window.confirm('Giấy tờ chưa lưu. Đóng và bỏ thay đổi?')) return; onClose(); };

  const picked = new Set(String(f.orders || '').split(',').filter(Boolean));
  const toggleOrder = (id) => { const s = new Set(picked); if (s.has(id)) s.delete(id); else s.add(id); setBasis('orders', data.orders.filter((o) => s.has(o.id)).map((o) => o.id).join(',')); };
  const sum = type === 'dntt' ? dnttTotals(f) : null;
  // Biên bản công nợ đã lưu / sửa tay mà không còn khớp sổ công nợ của khách (có giao hàng, thu tiền mới sau khi lập…)
  const cut = f.den_ngay || f.ngay;
  const ledgerDue = type === 'xncn' && data?.ledger ? ledgerDueAt(data, cut) : null;
  const shownDue = type === 'xncn' ? bodyDue(dr.body) ?? xncnDue(f) : 0;
  const offLedger = ledgerDue != null && Math.abs(shownDue - ledgerDue) >= 1;
  return (
    <Modal title="Giấy tờ khách công ty" subtitle={data ? `${data.cust.name}${data.cust.code ? ` · ${data.cust.code}` : ''}` : null} onClose={close} size="xl"
      footer={<>
        <span className="muted small grow">{anyDirty ? 'Có thay đổi chưa lưu.' : dr.body ? 'Nội dung đã sửa trực tiếp.' : 'Nội dung dựng từ mẫu theo các trường đã điền.'}</span>
        <Btn onClick={close}>Đóng</Btn>
        {edit && <Btn kind={anyDirty ? 'soft' : 'ghost'} busy={busy} disabled={!data} onClick={save}>Lưu</Btn>}
        <Btn icon="print" disabled={!doc} onClick={printNow}>In</Btn>
        <Btn kind="primary" icon="dl" busy={busy} disabled={!doc} onClick={exportPdf}>Tải PDF</Btn>
      </>}>
      <ErrorBox error={err} />
      {!data ? !err && <Loading /> : <div className="stack">
        <div className="kind-cards">
          {Object.entries(COMPANY_DOCS).map(([k, x]) => (
            <button key={k} type="button" className={`kind-card${k === type ? ' on' : ''}`} onClick={() => setType(k)}>
              <b>{x.label}{dirty[k] ? ' •' : ''}</b><span className="small muted">{x.sub}</span>
            </button>
          ))}
        </div>
        <div className="doc-wrap cw-wrap">
          <div className="doc-side cw-side">
            <ExportOpts opts={opts} set={setOpt} doc={doc} />
            {dr.body && <Note tone="warn">Giấy tờ đã được sửa trực tiếp nên các trường dưới đây không còn áp vào nội dung.
              {edit && <> <button className="link-btn" onClick={() => { if (window.confirm('Bỏ phần đã sửa trực tiếp và dựng lại từ mẫu theo các trường?')) patch({ body: null }); }}>Dựng lại từ mẫu</button></>}</Note>}
            {ds.profiles.length > 1 && <div className="cw-group stack-s">
              <b>Bên bán đứng tên</b>
              <div className="kind-cards">
                {ds.profiles.map((p) => (
                  <button key={p.id} type="button" className={`kind-card${p.id === f.b_profile ? ' on' : ''}`} disabled={!edit} onClick={() => changeSeller(p.id)}>
                    <b>{sellerType(p)}</b><span className="small muted">{p.legal_name || p.name}</span>
                  </button>
                ))}
              </div>
            </div>}
            {type === 'xncn' && data.ledger && <Note tone={offLedger ? 'warn' : undefined}>
              {offLedger ? <>Số trên biên bản (còn nợ <b>{money(shownDue)}</b>) khác sổ công nợ của khách đến ngày {dmy(cut)}: còn nợ <b>{money(ledgerDue)}</b>.
                {edit && <> <button type="button" className="link-btn" onClick={refill}>Điền lại theo sổ công nợ</button></>}</>
                : <>Số công nợ lấy đúng sổ công nợ của khách (như báo cáo công nợ), gồm mọi hóa đơn, phiếu thu, hàng trả lại đến ngày {dmy(cut)}.</>}
              {dr.body && offLedger && <> Nội dung đang sửa trực tiếp nên phải bấm "Dựng lại từ mẫu" để lấy số mới.</>}
            </Note>}
            {needsOrders(type, data) && <div className="cw-group stack-s">
              <b>Các đơn hàng đưa vào ({picked.size}/{data.orders.length})</b>
              {data.orders.length ? <div className="stack-s" style={{ maxHeight: 220, overflow: 'auto' }}>
                {[...data.orders].reverse().map((o) => (
                  <Check key={o.id} checked={picked.has(o.id)} disabled={!edit} onChange={() => toggleOrder(o.id)}>
                    <b>{o.code}</b> <span className="muted small">{dmy(o.order_date)} · {money(o.net_total ?? o.order_total)}{(o.net_total ?? 0) - (o.paid_net ?? 0) >= 1 ? ` · còn ${money((o.net_total ?? 0) - (o.paid_net ?? 0))}` : ' · đã trả đủ'}</span>
                  </Check>
                ))}
              </div> : <Note>Khách chưa có đơn hàng nào.</Note>}
              <div className="muted small">Mặc định chọn các đơn còn phải thu. Các ô căn cứ, số tiền, lần thanh toán tự điền theo đơn đã chọn và ngày lập.
                {edit && <> <button type="button" className="link-btn small" onClick={refill}>Điền lại theo đơn</button></>}</div>
            </div>}
            {companyFields(type).map((g) => (
              <details key={g.id} className="cw-group" open={!['dieu_khoan', 'ben_b', 'tk'].includes(g.id)}>
                <summary>{g.label}</summary>
                <div className="stack-s">
                  {g.fields.map((x) => (
                    <Field key={x.key} label={x.label} hint={x.hint}>
                      {x.type === 'area' ? <TextArea value={f[x.key] ?? ''} rows={x.rows || 3} onChange={(v) => setField(x.key, v)} disabled={!edit} />
                        : x.type === 'date' ? <DateInput value={f[x.key] || ''} onChange={(v) => (BASIS.includes(x.key) ? setBasis : setField)(x.key, v)} />
                        : <Input value={f[x.key] ?? ''} onChange={(v) => setField(x.key, v)} disabled={!edit} />}
                    </Field>
                  ))}
                </div>
              </details>
            ))}
            {sum && <div className="small">Tổng tiền (1) <b>{money(sum.total)}</b> · Đã thanh toán (2) <b>{money(sum.paidSum)}</b> · Còn (3) <b>{money(sum.due)}</b></div>}
            {type === 'xncn' && <div className="small">Bên A còn nợ: <b>{money(xncnDue(f))}</b> (đầu kỳ + phát sinh − đã thanh toán)</div>}
          </div>
          <div className="doc-main stack-s">
            <div className="seg" role="group" aria-label="Khung bên phải">
              <button type="button" className={pane === 'edit' ? 'on' : ''} onClick={() => setPane('edit')}>Sửa trên văn bản</button>
              <button type="button" className={pane === 'pdf' ? 'on' : ''} onClick={() => setPane('pdf')}>Xem bản in</button>
            </div>
            {pane === 'pdf' ? <DocPreview doc={doc} opts={opts} setOpt={setOpt} /> : <DirectEditor key={type} margin={companyMargin()} html={withBaseSize(dr.body ?? companyHtml(type, f, live), ds.base)} base={ds.base} readOnly={!edit}
          onChange={(h) => patch({ body: h })} edited={!!dr.body} onReset={() => { patch({ body: null }); return withBaseSize(companyHtml(type, f, live), ds.base); }} />}
          </div>
        </div>
      </div>}
    </Modal>
  );
}
