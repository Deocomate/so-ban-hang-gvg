// Theo dõi công nợ nhà cung cấp theo năm, giống bảng tính tay của cửa hàng: nợ cũ từ các năm trước, tổng quan 12 tháng
// (nợ đầu tháng, phát sinh, đã trả, còn nợ cuối tháng) và chi tiết từng tháng — bên mua hàng và bên thanh toán (tài khoản trả, ghi chú tên khách).
import React, { useEffect, useMemo, useState } from 'react';
import { useApp, useRpcData } from '../lib/store.jsx';
import { useSuppliers } from '../lib/lookups.js';
import { money, dmy, todayVN } from '../lib/format.js';
import { exportXlsx } from '../lib/excel.js';
import { Btn, Pill, Select, Loading, ErrorBox, Empty, Table, Section } from '../components/ui.jsx';

const LS_KEY = 'gomsu.debt_board_supplier';
const lsGet = () => { try { return localStorage.getItem(LS_KEY) || ''; } catch (e) { return ''; } };
const lsSet = (v) => { try { localStorage.setItem(LS_KEY, v); } catch (e) { /* bỏ qua */ } };
const FUND_TONES = ['info', 'good', 'accent', 'warn', 'neutral'];
const isPay = (r) => r.type === 'tra' || r.type === 'hoan';
// Ghi chú như sổ tay: tên khách mua hàng; chưa gắn khách thì lấy ghi chú của chứng từ
const noteOf = (r) => [r.customer, r.note && r.note !== r.customer ? r.note : null].filter(Boolean).join(' · ');

export function SupplierDebtBoardPage() {
  const { open } = useApp();
  const sups = useSuppliers();
  const [sid, setSid] = useState(lsGet);
  const thisYear = Number(todayVN().slice(0, 4));
  const [year, setYear] = useState(thisYear);
  const [month, setMonth] = useState(0); // 0 = cả năm
  // Chưa chọn (hoặc NCC đã bị xóa): mặc định NCC mình đang nợ nhiều nhất
  useEffect(() => {
    if (!sups.data || (sid && sups.data.some((s) => s.id === sid))) return;
    const top = [...sups.data].sort((a, b) => (b.payable || 0) - (a.payable || 0))[0];
    if (top) setSid(top.id);
  }, [sups.data, sid]);
  const pick = (v) => { setSid(v); lsSet(v); };
  const brd = useRpcData('supplier_debt_board', { supplier_id: sid, year }, !!sid);
  const d = brd.data;
  const years = useMemo(() => {
    const ys = new Set([thisYear, year, ...(d?.years || [])]);
    return [...ys].sort((a, b) => b - a).map((y) => ({ value: y, label: `Năm ${y}` }));
  }, [d, year, thisYear]);
  const funds = useMemo(() => [...new Set((d?.rows || []).filter(isPay).map((r) => r.fund).filter(Boolean))], [d]);
  const supOpts = useMemo(() => (sups.data || []).map((s) => ({ value: s.id, label: s.name + (s.payable > 0 ? ` — còn nợ ${money(s.payable)}` : '') })), [sups.data]);

  const openRow = (r) => (r.payment_id ? open('pay-detail', { id: r.payment_id }) : r.receipt_id ? open('goods-receipt', { id: r.receipt_id }) : r.po_id ? open('po', { id: r.po_id })
    : r.return_id ? open('sret', { id: r.return_id }) : null);

  const sel = d && month ? d.months[month - 1] : null;
  const shown = d ? d.rows.filter((r) => !month || r.month === month) : [];
  const buys = shown.filter((r) => !isPay(r));
  const pays = shown.filter(isPay);
  const sumAmt = (list, sign = 1) => list.reduce((t, r) => t + sign * r.amount, 0);
  const head = sel ? { opening: sel.opening, debt: sel.debt, paid: sel.paid, closing: sel.closing }
    : d ? { opening: d.opening, debt: d.total_debt, paid: d.total_paid, closing: d.closing } : null;
  const periodName = month ? `tháng ${month}/${year}` : `năm ${year}`;

  const doExport = () => exportXlsx(`theo-doi-cong-no-${d.supplier.name}-${year}.xlsx`, [
    { name: 'Tổng quan 12 tháng', rows: [{ m: `Nợ cũ trước ${year}`, closing: d.opening },
      ...d.months.map((m) => ({ m: `Tháng ${m.month}`, opening: m.opening, debt: m.debt, paid: m.paid, closing: m.closing })),
      { m: `Cả năm ${year}`, opening: d.opening, debt: d.total_debt, paid: d.total_paid, closing: d.closing }],
    columns: [{ key: 'm', label: 'Tháng' }, { key: 'opening', label: 'Nợ đầu tháng' }, { key: 'debt', label: 'Phát sinh (mua hàng)' }, { key: 'paid', label: 'Đã thanh toán' }, { key: 'closing', label: 'Còn nợ cuối tháng' }] },
    { name: 'Mua hàng', rows: d.rows.filter((r) => !isPay(r)).map((r) => ({ ...r, note2: noteOf(r) })), columns: [
      { key: 'date', label: 'Ngày', type: 'date' }, { key: 'code', label: 'Chứng từ' }, { key: 'title', label: 'Diễn giải' }, { key: 'amount', label: 'Số tiền' }, { key: 'note2', label: 'Ghi chú (khách)' }] },
    { name: 'Thanh toán', rows: d.rows.filter(isPay).map((r) => ({ ...r, paid2: -r.amount, note2: noteOf(r) })), columns: [
      { key: 'date', label: 'Ngày', type: 'date' }, { key: 'fund', label: 'Tài khoản' }, { key: 'paid2', label: 'Số tiền' }, { key: 'code', label: 'Phiếu' }, { key: 'note2', label: 'Ghi chú (khách)' }] },
  ]);

  return (
    <div className="stack">
      <div className="page-head">
        <div className="grow"><h1 className="page-title">Theo dõi công nợ NCC</h1>
          <div className="page-sub">Nợ cũ các năm trước, tổng quan 12 tháng và chi tiết mua hàng / thanh toán từng tháng của một nhà cung cấp.</div></div>
        <div className="row gap-s wrap">
          <Select value={sid} onChange={pick} options={supOpts} placeholder="Chọn nhà cung cấp" style={{ minWidth: 260 }} />
          <Select value={year} onChange={(v) => { setYear(Number(v)); setMonth(0); }} options={years} />
          {d && <Btn icon="dl" onClick={doExport}>Xuất Excel</Btn>}
        </div>
      </div>
      {sups.data && !sups.data.length && <Empty title="Chưa có nhà cung cấp">Thêm nhà cung cấp ở Mua hàng → Nhà cung cấp.</Empty>}
      <ErrorBox error={brd.error || sups.error} />
      {sid && !d && !brd.error && <Loading />}
      {d && <>
        <div className="kpis kpis-4">
          <div className={`kpi ${d.opening > 0 ? 'alertk' : ''}`}><span className="kpi-label">Nợ cũ trước {year}</span><span className="kpi-value">{money(d.opening)}</span><span className="kpi-sub">còn nợ đến hết 31/12/{year - 1}</span></div>
          <div className="kpi"><span className="kpi-label">Mua hàng năm {year}</span><span className="kpi-value">{money(d.total_debt)}</span><span className="kpi-sub">nhập hàng − trả hàng nhập</span></div>
          <div className="kpi"><span className="kpi-label">Đã thanh toán năm {year}</span><span className="kpi-value good">{money(d.total_paid)}</span></div>
          <div className={`kpi ${d.closing > 0 ? 'key' : ''}`}><span className="kpi-label">{d.closing < 0 ? 'Đã trả trước' : year >= thisYear ? 'Tổng còn nợ hiện tại' : `Còn nợ cuối năm ${year}`}</span>
            <span className="kpi-value">{money(Math.abs(d.closing))}</span><span className="kpi-sub">nợ cũ + mua hàng − đã trả</span></div>
        </div>

        <Section title={`Tổng quan 12 tháng năm ${year}`} className="dbb-year">
          <div className="muted small">Bấm vào một tháng để xem chi tiết bên dưới.</div>
          <Table dense rowKey="key" rows={[{ key: 'old', label: `Nợ cũ trước ${year}`, closing: d.opening, old: true },
            ...d.months.map((m) => ({ ...m, key: m.month, label: `Tháng ${m.month}` }))]}
            onRow={(r) => (r.old ? setMonth(0) : setMonth(month === r.month ? 0 : r.month))}
            rowClass={(r) => (r.old ? 'dbb-old' : r.month === month ? 'row-sel' : r.count === 0 ? 'dbb-empty' : '')}
            columns={[
              { key: 'l', label: 'Tháng', render: (r) => <b>{r.label}</b> },
              { key: 'o', label: 'Nợ đầu tháng', align: 'right', render: (r) => (r.old ? '' : money(r.opening)) },
              { key: 'd', label: 'Phát sinh (mua hàng)', align: 'right', render: (r) => (r.old ? '' : r.debt ? money(r.debt) : '—') },
              { key: 'p', label: 'Đã thanh toán', align: 'right', render: (r) => (r.old ? '' : r.paid ? <span className="good">{money(r.paid)}</span> : '—') },
              { key: 'c', label: 'Còn nợ cuối tháng', align: 'right', render: (r) => <b className={r.closing > 0 ? 'bad' : ''}>{money(r.closing)}</b> },
            ]}
            foot={{ l: <b>Cả năm {year}</b>, o: money(d.opening), d: <b>{money(d.total_debt)}</b>, p: <b className="good">{money(d.total_paid)}</b>, c: <b className={d.closing > 0 ? 'bad' : ''}>{money(d.closing)}</b> }} />
        </Section>

        <div className="seg dbb-months" role="tablist">
          <button type="button" className={month === 0 ? 'on' : ''} onClick={() => setMonth(0)}>Cả năm</button>
          {d.months.map((m) => <button type="button" key={m.month} className={month === m.month ? 'on' : ''} onClick={() => setMonth(m.month)}>T{m.month}</button>)}
        </div>
        <div className="dbb-sum">
          <span>Nợ đầu {month ? 'tháng' : 'năm'} <b>{money(head.opening)}</b></span><span>+ Mua hàng <b>{money(head.debt)}</b></span>
          <span>− Đã trả <b className="good">{money(head.paid)}</b></span><span>= Còn nợ <b className={head.closing > 0 ? 'bad' : ''}>{money(head.closing)}</b></span>
        </div>

        <div className="dbb-grid">
          <section className="dbb-panel">
            <div className="dbb-bar"><span>MUA HÀNG</span><b>{money(sumAmt(buys))}</b></div>
            <Table dense rowKey="key" rows={buys} onRow={openRow} empty={`Không mua hàng trong ${periodName}`} columns={[
              { key: 'd', label: 'Ngày', className: 'nowrap', render: (r) => dmy(r.date) },
              { key: 'c', label: 'Chứng từ', render: (r) => <><b>{r.code}</b>{r.type !== 'nhap' && <div className="cell-sub">{r.title}</div>}</> },
              { key: 'a', label: 'Số tiền', align: 'right', render: (r) => <span className={r.amount < 0 ? 'good' : ''}>{money(r.amount)}</span> },
              { key: 'n', label: 'Ghi chú', render: (r) => noteOf(r) || <span className="muted">—</span> },
            ]} />
          </section>
          <section className="dbb-panel">
            <div className="dbb-bar"><span>THANH TOÁN</span><b>{money(sumAmt(pays, -1))}</b></div>
            <Table dense rowKey="key" rows={pays} onRow={openRow} empty={`Chưa thanh toán trong ${periodName}`} columns={[
              { key: 'd', label: 'Ngày', className: 'nowrap', render: (r) => dmy(r.date) },
              { key: 'f', label: 'Tài khoản', render: (r) => (r.fund ? <Pill tone={FUND_TONES[funds.indexOf(r.fund) % FUND_TONES.length]}>{r.fund}</Pill> : '—') },
              { key: 'a', label: 'Số tiền', align: 'right', render: (r) => (r.type === 'hoan' ? <span title="NCC hoàn tiền">−{money(r.amount)}</span> : money(-r.amount)) },
              { key: 'n', label: 'Ghi chú', render: (r) => noteOf(r) || <span className="muted">{r.allocs?.length ? 'trả cho ' + r.allocs.join(', ') : '—'}</span> },
            ]} />
          </section>
        </div>
      </>}
    </div>
  );
}
