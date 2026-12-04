// Tab "Đơn nhập" trong hộp nhà cung cấp: theo dõi đơn chưa giao (quá hạn / sắp hạn / tiến độ), tích chọn nhiều đơn và xuất một tệp PDF.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useApp } from '../lib/store.jsx';
import { money, dmy, qty, todayVN } from '../lib/format.js';
import { saveFile } from '../lib/excel.js';
import { trackOf, pctText, TRACK_RANK, SOON_DAYS } from '../lib/po-tracking.js';
import { Btn, Icon, Pill, StatusPill, RECEIVE, Loading, ErrorBox, Modal, Field, Select } from '../components/ui.jsx';
import { ExportOpts, useExportOpts, useColumnDrag, drawColumnHandles } from './Documents.jsx';
import { poColsKey } from '../lib/docs/po-tracking-pdf.js';

const TONE = { late: 'bad', soon: 'warn', ok: 'info', nodate: 'neutral', done: 'good', nhap: 'neutral', huy: 'mute' };
const FILTERS = [
  { value: 'open', label: 'Chưa giao xong', test: (t) => t.open },
  { value: 'late', label: 'Quá hạn', test: (t) => t.key === 'late' },
  { value: 'soon', label: `Sắp đến hạn (≤ ${SOON_DAYS} ngày)`, test: (t) => t.key === 'soon' },
  { value: 'done', label: 'Đã giao đủ', test: (t) => t.key === 'done' },
  { value: 'all', label: 'Tất cả', test: () => true },
];
const FIT_KEY = 'po_tracking_fit';
const canPick = (o) => o.status === 'xac_nhan';
const byUrgency = (a, b) => TRACK_RANK[a.t.key] - TRACK_RANK[b.t.key] || String(a.expected_date || '9').localeCompare(String(b.expected_date || '9')) || String(b.order_date).localeCompare(String(a.order_date));

function Progress({ t }) {
  return (
    <div className="po-prog" title={`Đã giao ${qty(t.got)} / ${qty(t.eff)}`}>
      <div className={`po-prog-bar po-${t.key}`}><span style={{ width: `${Math.min(t.pct, 1) * 100}%` }} />{t.timePct != null && t.open && <i style={{ left: `${t.timePct * 100}%` }} title="Mốc thời gian đã trôi qua" />}</div>
      <div className="cell-sub">{pctText(t.pct)} · còn {qty(t.left)}</div>
    </div>
  );
}

// Xem trước tệp PDF trước khi tải về: vẽ từng trang bằng pdf.js nên điện thoại cũng xem được.
// make(opts) dựng lại tệp khi đổi hướng giấy / cỡ chữ / độ rộng cột; Tải về lưu đúng bản đang xem.
// Kéo đường kẻ dọc giữa hai cột của bảng trên trang để chỉnh độ rộng cột (nhớ trên máy này theo hướng giấy).
function PdfPreview({ make, name, count, onClose, onSave }) {
  const box = useRef(null); const blobRef = useRef(null); const geo = useRef({ tables: [] });
  const [state, setState] = useState({ ready: false, error: null, pages: 0 });
  const [saving, setSaving] = useState(false);
  const [baseOpts, setOpt] = useExportOpts();
  // Chia trang: tách nhiều trang (mặc định) hoặc gộp vừa một trang; nhớ trên máy này
  const [fit, setFitState] = useState(() => { try { return localStorage.getItem(FIT_KEY) === 'one' ? 'one' : ''; } catch (e) { return ''; } });
  const setFit = (v) => { setFitState(v); try { localStorage.setItem(FIT_KEY, v); } catch (e) { /* bỏ qua */ } };
  const opts = useMemo(() => ({ ...baseOpts, fit }), [baseOpts, fit]);
  useEffect(() => {
    let alive = true; setState((s) => ({ ...s, ready: false, error: null }));
    (async () => {
      try {
        const { blob, geo: g } = await make(opts);
        const { pdfPages } = await import('../lib/docs/image.js');
        const pages = await pdfPages(blob, () => 2);
        if (!alive || !box.current) return;
        const sheets = pages.map((c, i) => {
          const w = document.createElement('div'); w.className = 'pdf-sheet'; w.dataset.page = String(i + 1);
          c.className = 'pdf-sheet-canvas'; c.setAttribute('aria-label', `Trang ${i + 1}`); w.appendChild(c); return w;
        });
        // Bảng chính: trang có dòng tiêu đề tính từ dòng tiêu đề, các trang sau tính từ lề trên
        const bands = Object.fromEntries(pages.map((_, i) => i + 1).filter((p) => p >= g.head.page).map((p) => [p, { top: p === g.head.page ? g.head.top - 4 : 24, bottom: g.bottom }]));
        geo.current = { tables: [{ n: g.cols.length, cols: g.cols, left: g.left, pages: bands }] };
        drawColumnHandles(sheets, geo.current.tables);
        box.current.replaceChildren(...sheets); blobRef.current = blob;
        setState({ ready: true, error: null, pages: pages.length });
      } catch (e) { if (alive) setState({ ready: false, error: e.message, pages: 0 }); }
    })();
    return () => { alive = false; };
  }, [make, opts]);
  const key = poColsKey(opts.orient || 'landscape');
  const saveRef = useRef(null);
  saveRef.current = (ti, ws) => { const total = ws.reduce((a, b) => a + b, 0); setOpt('cols', { ...(opts.cols || {}), [key]: { 0: { n: ws.length, w: ws.map((w) => Math.round((w / total) * 10000) / 10000) } } }); };
  useColumnDrag(true, box, geo, saveRef);
  const custom = !!opts.cols?.[key];
  return createPortal(
    <Modal title="Xem trước PDF" subtitle={`${name} · ${count} đơn${state.pages ? ` · ${state.pages} trang` : ''}`} size="xl" onClose={onClose}
      footer={<><Btn onClick={onClose}>Đóng</Btn><span className="grow" />
        <Btn icon="dl" busy={saving === 'img'} disabled={!state.ready || !!saving} title="Mỗi trang một ảnh PNG; nhiều trang thì gộp trong một tệp .zip"
          onClick={async () => { setSaving('img'); try { await onSave(blobRef.current, true); } finally { setSaving(false); } }}>Tải ảnh</Btn>
        <Btn kind="primary" icon="dl" busy={saving === 'pdf'} disabled={!state.ready || !!saving}
          onClick={async () => { setSaving('pdf'); try { await onSave(blobRef.current); } finally { setSaving(false); } }}>Tải PDF về</Btn></>}>
      <div className="row gap" style={{ flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <div style={{ minWidth: 200 }}><ExportOpts opts={{ ...opts, orient: opts.orient || 'landscape' }} set={setOpt} /></div>
        <div style={{ minWidth: 200 }}>
          <Field label="Chia trang">
            <Select value={fit} onChange={setFit}
              options={[{ value: '', label: 'Tách nhiều trang' }, { value: 'one', label: 'Gộp vừa 1 trang' }]} />
          </Field>
        </div>
        <div className="stack-s">
          <span className="muted small">Kéo các vạch xanh giữa hai cột trên trang (sang trái / phải) để chỉnh độ rộng cột.</span>
          {custom && <button type="button" className="link-btn small" onClick={() => { const n = { ...(opts.cols || {}) }; delete n[key]; setOpt('cols', n); }}>Dùng lại độ rộng cột tự động</button>}
        </div>
      </div>
      {!state.ready && !state.error && <Loading />}
      {state.error && <ErrorBox error={'Không xem trước được: ' + state.error} />}
      <div ref={box} className="pdf-preview pdf-sheets doc-resizable" hidden={!state.ready} />
    </Modal>,
    document.body,
  );
}

export function SupplierOrdersTab({ supplier, orders }) {
  const { open, q, toast } = useApp();
  const today = todayVN();
  const rows = useMemo(() => (orders.data || []).map((o) => ({ ...o, t: trackOf(o, today) })), [orders.data, today]);
  const count = useMemo(() => Object.fromEntries(FILTERS.map((f) => [f.value, rows.filter((o) => f.test(o.t)).length])), [rows]);
  const [filter, setFilter] = useState(null);
  const cur = filter || (count.open ? 'open' : 'all'); // có đơn đang chờ hàng thì mở thẳng danh sách cần theo dõi
  const shown = useMemo(() => {
    const f = FILTERS.find((x) => x.value === cur);
    const list = rows.filter((o) => f.test(o.t));
    return cur === 'all' || cur === 'done' ? list : [...list].sort(byUrgency);
  }, [rows, cur]);
  const [sel, setSel] = useState(() => new Set());
  const [busy, setBusy] = useState(null);
  // Đơn đã chọn mà không còn trong danh sách (bị hủy, tải lại) thì bỏ chọn
  useEffect(() => { setSel((s) => { const ids = new Set(rows.filter(canPick).map((o) => o.id)); const n = new Set([...s].filter((id) => ids.has(id))); return n.size === s.size ? s : n; }); }, [rows]);

  const pickable = shown.filter(canPick);
  const allOn = pickable.length > 0 && pickable.every((o) => sel.has(o.id));
  const someOn = pickable.some((o) => sel.has(o.id));
  const headRef = useRef(null);
  useEffect(() => { if (headRef.current) headRef.current.indeterminate = someOn && !allOn; }, [someOn, allOn]);
  const toggle = (id) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const toggleAll = () => setSel((s) => { const n = new Set(s); pickable.forEach((o) => (allOn ? n.delete(o.id) : n.add(o.id))); return n; });

  const openRows = rows.filter((o) => o.t.open).sort(byUrgency);
  const chosen = rows.filter((o) => sel.has(o.id)).sort(byUrgency);
  const chosenLeft = chosen.reduce((s, o) => s + o.t.left, 0);

  const exportPdf = async (list, which) => {
    if (!list.length) return;
    setBusy(which);
    try {
      const ids = list.map((o) => o.id);
      // Dòng đặt kèm số đã giao (đã nhận từ NCC hoặc đã xuất cho khách của đơn bán giữ hàng)
      const lines = await q('purchase_order_lines', [['po_id', 'in', ids]], 'line_no', 10000);
      const { poTrackingPdf } = await import('../lib/docs/po-tracking-pdf.js');
      const make = (opts) => poTrackingPdf({ supplier, orders: list, lines, today, opts });
      setPreview({ make, name: `theo-doi-don-dat_${supplier.code || 'ncc'}_${today}.pdf`, count: list.length });
    } catch (e) { toast('Không tạo được PDF: ' + e.message, 'err'); } finally { setBusy(null); }
  };
  const [preview, setPreview] = useState(null);
  // asImage: đổi đúng bản PDF đang xem thành ảnh PNG (một trang một ảnh, nhiều trang gộp .zip)
  const savePreview = async (blob, asImage = false) => {
    const { name, count } = preview;
    try {
      let file = { name, blob };
      if (asImage) {
        const { imagesFile } = await import('../lib/docs/image.js');
        const base = name.replace(/\.pdf$/i, '');
        file = await imagesFile([{ name: base, pdf: blob }], base);
      }
      if (await saveFile(file.name, file.blob)) { toast(`Đã tải ${file.name} (${count} đơn)`); setPreview(null); }
    } catch (e) { toast('Không tải được: ' + e.message, 'err'); }
  };

  if (!orders.data) return <Loading />;
  return (
    <div className="stack po-track">
      <div className="po-track-head">
        <div className="seg" role="tablist" aria-label="Lọc đơn nhập">
          {FILTERS.map((f) => (
            <button key={f.value} role="tab" aria-selected={cur === f.value} className={cur === f.value ? 'on' : ''} onClick={() => setFilter(f.value)}>
              {f.label} <span className={`po-count ${count[f.value] && (f.value === 'late' ? 'bad' : f.value === 'soon' ? 'warn' : '')}`}>{count[f.value]}</span>
            </button>
          ))}
        </div>
        <span className="grow" />
        <Btn kind="primary" icon="dl" busy={busy === 'open'} disabled={!openRows.length || !!busy} onClick={() => exportPdf(openRows, 'open')}
          title="Gộp mọi đơn chưa giao xong vào một tệp PDF, xếp đơn gấp lên đầu">
          Xuất tất cả đơn chưa giao ({openRows.length})
        </Btn>
      </div>

      {/* Thanh chọn luôn chiếm chỗ để bảng không nhảy khi tích đơn đầu tiên */}
      <div className={`po-selbar${sel.size ? ' on' : ''}`} role="status">
        <Icon name={sel.size ? 'check' : 'info'} size={16} />
        {sel.size
          ? <span>Đã chọn <b>{sel.size}</b> đơn · còn phải giao <b>{qty(chosenLeft)}</b></span>
          : <span>Tích ô đầu dòng để chọn nhiều đơn và xuất chung một tệp PDF</span>}
        <span className="grow" />
        {sel.size > 0 && <Btn small onClick={() => setSel(new Set())}>Bỏ chọn</Btn>}
        <Btn small kind="primary" icon="dl" busy={busy === 'sel'} disabled={!sel.size || !!busy} onClick={() => exportPdf(chosen, 'sel')}>Xuất PDF {sel.size || ''} đơn đã chọn</Btn>
      </div>

      <div className="table-wrap">
        <table className="tbl dense po-tbl">
          <thead><tr>
            <th className="po-ck"><input ref={headRef} type="checkbox" checked={allOn} disabled={!pickable.length} onChange={toggleAll} aria-label="Chọn tất cả đơn đang hiện" /></th>
            <th>Đơn</th><th>Tiến độ giao</th><th>Hạn giao</th><th className="r">Tổng</th><th className="r">Còn nợ</th><th>Trạng thái</th>
          </tr></thead>
          <tbody>
            {!shown.length && <tr><td colSpan={7} className="tbl-empty">{cur === 'open' ? 'Không có đơn nào đang chờ giao' : 'Không có đơn'}</td></tr>}
            {shown.map((o) => {
              const on = sel.has(o.id);
              return (
                <tr key={o.id} className={`clickable${on ? ' po-on' : ''}${o.t.key === 'late' ? ' row-late' : ''}`} onClick={() => open('po', { id: o.id })}>
                  <td className="po-ck" onClick={(e) => { e.stopPropagation(); if (canPick(o)) toggle(o.id); }}>
                    <input type="checkbox" checked={on} disabled={!canPick(o)} onChange={() => {}} aria-label={`Chọn đơn ${o.code}`} />
                  </td>
                  <td><b>{o.code}</b><div className="cell-sub">{dmy(o.order_date)}{o.sales_customer_name ? ` · ${o.sales_customer_name}` : ''}</div></td>
                  <td>{o.status === 'huy' || o.status === 'nhap' ? <span className="muted">—</span> : <Progress t={o.t} />}</td>
                  <td>{o.expected_date ? dmy(o.expected_date) : <span className="muted">—</span>}
                    {o.status === 'xac_nhan' && <div className="row gap-s po-due"><Pill tone={TONE[o.t.key]}>{o.t.label}</Pill>{o.t.behind && o.t.key !== 'late' && <Pill tone="warn">Chậm tiến độ</Pill>}</div>}
                  </td>
                  <td className="r num">{money(o.order_total)}</td>
                  <td className="r num">{o.payable > 0 ? <b className={o.overdue_days > 0 ? 'bad' : ''}>{money(o.payable)}</b> : '—'}</td>
                  <td><StatusPill map={RECEIVE} value={o.receive_status} /></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {preview && <PdfPreview {...preview} onClose={() => setPreview(null)} onSave={savePreview} />}
      <p className="muted small">Vạch dọc trên thanh tiến độ là mốc thời gian đã trôi qua từ ngày đặt tới hạn giao — thanh xanh nằm sau vạch là đang giao chậm hơn kế hoạch.</p>
    </div>
  );
}
