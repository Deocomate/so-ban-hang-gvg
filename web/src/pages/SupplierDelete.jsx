import React, { useEffect, useState } from 'react';
import { useApp } from '../lib/store.jsx';
import { money } from '../lib/format.js';
import { Btn, Icon, Check, Loading, ErrorBox, Note, Table, Modal } from '../components/ui.jsx';

// Xóa nhà cung cấp: xem trước các bảng còn giữ NCC (số bản ghi, thứ tự dọn từ bảng con lên NCC, ảnh hưởng tồn kho / sổ quỹ / công nợ),
// xác nhận rồi máy chủ chạy hết các bước trong một lần. NCC chưa có chứng từ thì xóa thẳng.
export function SupplierDeleteDialog({ id, onClose, onDeleted }) {
  const { rpc, refresh, toast, can } = useApp();
  const [pv, setPv] = useState(null); const [err, setErr] = useState('');
  const [agree, setAgree] = useState(false);
  const [phase, setPhase] = useState('xem');   // xem → dang_chay → xong
  const [result, setResult] = useState(null);
  useEffect(() => { rpc('supplier_delete_preview', { id }).then(setPv, (e) => setErr(e.message)); }, [id]);

  const linked = pv?.linked > 0;
  const blocked = linked && !can('owner');
  const go = async () => {
    setPhase('dang_chay'); setErr('');
    try {
      const r = await rpc('delete_supplier', { id, confirm: linked });
      setResult(r); setPhase('xong'); refresh(); toast(`Đã xóa nhà cung cấp ${r.code}`);
    } catch (e) { setErr(e.message); setPhase('xem'); }
  };
  const status = (st) => (phase === 'dang_chay' ? <span className="spin" />
    : phase === 'xong' && result?.steps.find((x) => x.key === st.key)?.done ? <span className="good"><Icon name="check" size={15} /> Xong</span>
      : <span className="muted">Chờ</span>);
  const title = pv ? `Xóa nhà cung cấp ${pv.supplier.code} — ${pv.supplier.name}` : 'Xóa nhà cung cấp';
  const footer = phase === 'xong'
    ? <Btn kind="primary" onClick={() => { onClose(); onDeleted?.(); }}>Đóng</Btn>
    : <><Btn onClick={onClose} disabled={phase === 'dang_chay'}>Thôi</Btn>
      {pv && <Btn kind="danger" icon="trash" busy={phase === 'dang_chay'} disabled={blocked || (linked && !agree)} onClick={go}>
        {linked ? `Chạy ${pv.steps.length} bước và xóa NCC` : 'Xóa nhà cung cấp'}</Btn>}</>;

  return (
    <Modal title={title} onClose={phase === 'dang_chay' ? () => {} : onClose} size={linked ? 'lg' : 'md'} footer={footer}>
      {!pv ? (err ? <ErrorBox error={err} /> : <Loading />) : <div className="stack">
        {!linked && phase !== 'xong' && <Note>Nhà cung cấp này chưa có đơn nhập, phiếu nhập, phiếu thu chi hay nợ đầu kỳ nào — có thể xóa ngay.</Note>}
        {linked && phase !== 'xong' && <Note tone="warn">
          Nhà cung cấp còn dữ liệu ở {pv.steps.length - 1} bảng liên kết. Khi xác nhận, máy chủ sao lưu dữ liệu rồi chạy lần lượt các bước dưới đây,
          từ bảng con lên tới bảng nhà cung cấp, trong <b>một lần</b>: lỗi ở bước nào thì không có gì bị xóa.
          Chỉ muốn ẩn NCC mà giữ số liệu: dùng <b>Sửa thông tin</b> → bỏ chọn "Đang giao dịch".</Note>}
        {phase === 'xong' && <Note tone="good">Đã xóa nhà cung cấp {result.code}{linked ? ' và toàn bộ dữ liệu liên kết' : ''}.</Note>}
        {linked && <Table dense rowKey="key" rows={pv.steps.map((s, i) => ({ ...s, n: i + 1 }))} columns={[
          { key: 'n', label: '#', width: 32, render: (s) => s.n },
          { key: 'l', label: 'Bước', render: (s) => <><b>{s.label}</b><div className="cell-sub">Bảng {s.table}{s.detail ? ' · ' + s.detail : ''}</div>{s.warn && <div className="cell-sub warn">{s.warn}</div>}</> },
          { key: 'c', label: 'Số bản ghi', align: 'right', render: (s) => s.count },
          { key: 's', label: 'Trạng thái', width: 90, render: status },
        ]} />}
        {linked && pv.stock.length > 0 && <div>
          <div className="strong">Tồn kho thay đổi</div>
          <Table dense rowKey="sku" rows={pv.stock} columns={[
            { key: 'k', label: 'Mã hàng', render: (r) => <><b>{r.sku}</b><div className="cell-sub">{r.name}</div></> },
            { key: 'h', label: 'Tồn hiện tại', align: 'right', render: (r) => r.on_hand },
            { key: 'c', label: 'Thay đổi', align: 'right', render: (r) => <span className={r.change < 0 ? 'bad' : 'good'}>{r.change > 0 ? '+' : ''}{r.change}</span> },
            { key: 'a', label: 'Tồn sau khi xóa', align: 'right', render: (r) => <span className={r.after < 0 ? 'bad strong' : ''}>{r.after}</span> },
          ]} />
        </div>}
        {linked && pv.funds.length > 0 && <div>
          <div className="strong">Sổ quỹ thay đổi</div>
          {pv.funds.map((f) => <div key={f.fund} className="row gap-s"><span>{f.fund}:</span><b className={f.change < 0 ? 'bad' : 'good'}>{f.change > 0 ? '+' : ''}{money(f.change)}</b></div>)}
        </div>}
        {linked && pv.warnings.length > 0 && <Note tone="warn"><b>Lưu ý:</b><ul>{pv.warnings.map((w) => <li key={w}>{w}</li>)}</ul></Note>}
        {blocked && <Note tone="bad">Chỉ chủ cửa hàng (Quản lý sổ) được xóa nhà cung cấp còn dữ liệu liên kết.</Note>}
        {linked && phase === 'xem' && !blocked && <Check checked={agree} onChange={setAgree}>Tôi đã xem các bước trên và đồng ý xóa nhà cung cấp cùng dữ liệu liên kết</Check>}
        <ErrorBox error={err && (linked ? `${err} — chưa có gì bị xóa.` : err)} />
      </div>}
    </Modal>
  );
}
