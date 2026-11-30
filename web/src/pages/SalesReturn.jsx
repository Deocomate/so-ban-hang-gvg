// Chi tiết một phiếu trả hàng của khách (bấm dòng ở trang Trả hàng, lịch sử bán / trả hàng của khách và của đơn) và bản in
// "Hóa đơn trả hàng". Giá trị trả của từng dòng là số giảm doanh thu cộng phí trả hàng cửa hàng giữ lại của dòng đó.
import React from 'react';
import { useApp, useQ } from '../lib/store.jsx';
import { money, qty as fq, dmy, dmyhm } from '../lib/format.js';
import { moneyWords } from '../lib/docs/model.js';
import { Btn, ErrorBox, Loading, Modal, Table } from '../components/ui.jsx';

const linesOf = (r) => (typeof r.lines === 'string' ? JSON.parse(r.lines || '[]') : r.lines || []).filter(Boolean)
  .map((l, i) => { const value = (Number(l.revenue) || 0) + (Number(l.fee) || 0); return { ...l, key: i, value, price: l.qty ? value / l.qty : 0 }; });
const totals = (r, ls) => { const value = ls.reduce((s, l) => s + l.value, 0); const fee = Number(r.fee) || ls.reduce((s, l) => s + (Number(l.fee) || 0), 0); return { value, fee, net: value - fee }; };

function useReturn(id) {
  const q = useQ('sales_returns', [['id', 'eq', id]]);
  return { r: q.data?.[0], error: q.error, loading: !q.data };
}

export function SalesReturnDetail({ id, onClose }) {
  const { open } = useApp();
  const { r, error } = useReturn(id);
  if (!r) return <Modal title="Phiếu trả hàng" onClose={onClose} size="lg">{error ? <ErrorBox error={error} /> : <Loading />}</Modal>;
  const ls = linesOf(r); const t = totals(r, ls);
  const src = r.invoice_code || r.order_code;
  const openSrc = () => { onClose(); open('sale-invoice', { orderId: r.order_id, deliveryId: r.invoice_id || null }); };
  return (
    <Modal title={r.customer_name || 'Phiếu trả hàng'} onClose={onClose} size="xl" subtitle={`${r.code} · Trả hàng từ hóa đơn ${src}`}
      footer={<>
        <Btn icon="order" onClick={openSrc}>Mở hóa đơn {src}</Btn>
        <span className="grow" />
        <Btn kind="primary" icon="print" onClick={() => open('sale-return-print', { id })}>In hóa đơn trả hàng</Btn>
      </>}>
      <div className="od-info">
        <label><span>Ngày trả</span><b>{dmy(r.return_date)}</b></label>
        <label><span>Hóa đơn gốc</span><b>{src}</b></label>
        <label><span>Khách hàng</span><a href="#" onClick={(e) => { e.preventDefault(); open('party-detail', { type: 'kh', id: r.customer_id }); }}>{r.customer_name}{r.customer_code ? ` (${r.customer_code})` : ''}</a></label>
        {r.reason && <label><span>Lý do</span><b>{r.reason}</b></label>}
        {r.note && <label><span>Ghi chú</span><b>{r.note}</b></label>}
      </div>
      <Table dense rows={ls} rowKey="key" empty="Phiếu không có dòng hàng" columns={[
        { key: 'sku', label: 'Mã hàng', render: (l) => l.sku },
        { key: 'n', label: 'Tên hàng', render: (l) => <>{l.name}{l.unit ? ` (${l.unit})` : ''}{!l.restock && <div className="cell-sub">hàng lỗi, không nhập lại kho</div>}</> },
        { key: 'q', label: 'Số lượng', align: 'right', render: (l) => fq(l.qty) },
        { key: 'p', label: 'Giá trả', align: 'right', render: (l) => money(l.price) },
        { key: 't', label: 'Thành tiền', align: 'right', render: (l) => <b>{money(l.value)}</b> },
      ]} />
      <div className="od-foot">
        <div />
        <div className="totals od-totals">
          <span>Tổng tiền hàng trả</span><span className="r">{money(t.value)}</span>
          {t.fee > 0 && <><span>Phí trả hàng</span><span className="r">−{money(t.fee)}</span></>}
          <span className="strong">Giảm công nợ / hoàn khách</span><span className="r strong">{money(t.net)}</span>
        </div>
      </div>
    </Modal>
  );
}

export function SalesReturnSlip({ id, onClose }) {
  const { book, settings } = useApp();
  const { r, error } = useReturn(id);
  const R = { textAlign: 'right' };
  const ls = r ? linesOf(r) : []; const t = r ? totals(r, ls) : null;
  return (
    <Modal title="In hóa đơn trả hàng" onClose={onClose} size="lg"
      footer={<><span className="grow" /><Btn onClick={onClose}>Đóng</Btn><Btn kind="primary" icon="print" disabled={!r} onClick={() => { try { window.print(); } catch (e) { /* bỏ qua */ } }}>In</Btn></>}>
      <ErrorBox error={error} />
      {!r ? !error && <Loading /> : (
        <div className="slip">
          <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <div><b style={{ fontSize: 15 }}>{book.name}</b>{settings.shop_address && <div>{settings.shop_address}</div>}{settings.shop_phone && <div>ĐT: {settings.shop_phone}</div>}</div>
            <div style={R}>Số: <b>{r.code}</b><div>Ngày: {dmy(r.return_date)}</div></div>
          </div>
          <h2>HÓA ĐƠN TRẢ HÀNG</h2>
          <div>Khách hàng: <b>{r.customer_name}</b>{r.customer_phone ? ` · ĐT: ${r.customer_phone}` : ''}</div>
          {r.customer_address && <div>Địa chỉ: {r.customer_address}</div>}
          <div>Trả hàng từ hóa đơn: <b>{r.invoice_code || r.order_code}</b></div>
          {r.reason && <div>Lý do trả: {r.reason}</div>}
          <table>
            <thead><tr><th>STT</th><th>Mã hàng</th><th>Tên hàng</th><th>ĐVT</th><th>SL</th><th>Đơn giá</th><th>Thành tiền</th></tr></thead>
            <tbody>{ls.map((l, i) => <tr key={l.key}><td style={{ textAlign: 'center' }}>{i + 1}</td><td>{l.sku}</td><td>{l.name}</td><td>{l.unit}</td><td style={R}>{fq(l.qty)}</td><td style={R}>{money(l.price)}</td><td style={R}>{money(l.value)}</td></tr>)}</tbody>
          </table>
          <table style={{ marginTop: 6 }}><tbody>
            <tr><td>Tổng tiền hàng trả</td><td style={R}>{money(t.value)}</td></tr>
            {t.fee > 0 && <tr><td>Phí trả hàng</td><td style={R}>−{money(t.fee)}</td></tr>}
            <tr><td><b>Giảm công nợ / hoàn khách</b></td><td style={R}><b>{money(t.net)} đ</b></td></tr>
          </tbody></table>
          <div style={{ marginTop: 6 }}><i>Bằng chữ: {moneyWords(t.net)}</i></div>
          {r.note && <div>Ghi chú: {r.note}</div>}
          <div className="sign" style={{ gridTemplateColumns: '1fr 1fr' }}>
            <div><b>Khách hàng</b><div className="small">(ký, ghi rõ họ tên)</div></div>
            <div><b>Người lập phiếu</b><div className="small">(ký, ghi rõ họ tên)</div></div>
          </div>
          <div className="small" style={{ marginTop: 16, color: '#666' }}>In lúc {dmyhm(new Date().toISOString())}</div>
        </div>
      )}
    </Modal>
  );
}
