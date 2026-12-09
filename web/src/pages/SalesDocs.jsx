// Tài liệu bán hàng (menu Nhân viên): mỗi nhóm sản phẩm một tab, báo giá PDF xem xổ thẳng trên trang hoặc mở / tải file.
// Tab Ngói âm dương có thêm cấu tạo, kích thước, tính khối lượng (số viên theo diện tích mái) và tính trọng lượng hàng (số liệu từ bảng tính cân của xưởng).
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useApp, useRpcData } from '../lib/store.jsx';
import { saveFile } from '../lib/excel.js';
import { loadPdfjs } from '../lib/docs/image.js';
import { Btn, Icon, Tabs, ErrorBox, Loading, Note, NumInput, Select, Check, usePageTab } from '../components/ui.jsx';

// Nhóm sản phẩm theo danh mục trên website gomsuxaydung.vn; slug = thư mục file PDF trên máy chủ (DATA_DIR/tai-lieu-ban-hang/<slug>)
export const SALES_DOC_CATS = [
  { value: 'ngoi-am-duong', label: 'Ngói âm dương' },
  { value: 'ngoi-hai', label: 'Ngói hài Văn Miếu' },
  { value: 'gach-thong-gio', label: 'Gạch hoa thông gió' },
  { value: 'phu-kien-ngoi', label: 'Phụ kiện ngói' },
  { value: 'gach-trang-tri', label: 'Gạch trang trí' },
  { value: 'lan-can', label: 'Lan can gốm sứ' },
  { value: 'gach-co', label: 'Gạch cổ Bát Tràng' },
  { value: 'linh-vat', label: 'Linh vật phong thủy' },
  { value: 'den-gom', label: 'Đèn gốm sứ' },
];

export function SalesDocsPage(props) {
  const [tab, setTab] = usePageTab(props, 'ngoi-am-duong', SALES_DOC_CATS.map((c) => c.value));
  const docs = useRpcData('sales_docs', {});
  const cat = SALES_DOC_CATS.find((c) => c.value === tab);
  const files = docs.data?.[tab] || [];
  const [preset, setPreset] = useState(null); // số viên chuyển từ Tính khối lượng sang Tính trọng lượng
  return (
    <div className="stack">
      <div className="page-head"><div className="grow"><h1 className="page-title">Tài liệu bán hàng</h1>
        <div className="page-sub">Báo giá và tài liệu theo nhóm sản phẩm — bấm tên báo giá để xem ngay trên trang.</div></div></div>
      <Tabs tabs={SALES_DOC_CATS.map((c) => ({ ...c, count: docs.data?.[c.value]?.length || undefined }))} value={tab} onChange={setTab} />
      <ErrorBox error={docs.error} />
      {tab === 'ngoi-am-duong' && <AmDuongInfo />}
      <section className="section">
        <div className="section-head"><h3>Báo giá {cat.label.toLowerCase()}</h3></div>
        {docs.loading && !docs.data ? <Loading /> : files.length
          ? <div className="sd-docs">{files.map((f, i) => <PdfDoc key={f.file} slug={tab} f={f} defaultOpen={i === 0 && files.length === 1 && f.size < 15e6} />)}</div>
          : <div className="muted">Chưa có báo giá cho nhóm này. Gửi file PDF báo giá cho người phụ trách phần mềm để thêm vào đây.</div>}
      </section>
      {tab === 'ngoi-am-duong' && <VolumeCalc onWeigh={setPreset} />}
      {tab === 'ngoi-am-duong' && <WeightCalc preset={preset} />}
    </div>
  );
}

// ---------- Báo giá PDF ----------
const blobCache = new Map(); // tải mỗi file một lần trong phiên
function useDocBlob() {
  const { backend, bookId } = useApp();
  return (slug, file) => {
    const k = `${bookId}/${slug}/${file}`;
    if (!blobCache.has(k)) {
      const p = backend.fetchBlob(`/tai-lieu/${encodeURIComponent(slug)}/${encodeURIComponent(file)}?book=${encodeURIComponent(bookId)}`);
      p.catch(() => blobCache.delete(k));
      blobCache.set(k, p);
    }
    return blobCache.get(k);
  };
}
const mb = (n) => (n >= 1e6 ? `${(n / 1e6).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`);

function PdfDoc({ slug, f, defaultOpen }) {
  const { toast } = useApp();
  const getBlob = useDocBlob();
  const [open, setOpen] = useState(!!defaultOpen);
  const [busy, setBusy] = useState('');
  // Mở thẻ mới ngay lúc bấm (tránh trình duyệt chặn cửa sổ bật lên), tải xong mới đưa file vào
  const openTab = async () => {
    const w = window.open('', '_blank');
    setBusy('tab');
    try { const url = URL.createObjectURL(await getBlob(slug, f.file)); if (w) w.location = url; else location.href = url; }
    catch (e) { if (w) w.close(); toast(e.message, 'bad'); }
    finally { setBusy(''); }
  };
  const download = async () => {
    setBusy('dl');
    try { await saveFile(f.file.replace(/^\d+\.\s*/, ''), await getBlob(slug, f.file)); }
    catch (e) { toast(e.message, 'bad'); }
    finally { setBusy(''); }
  };
  return (
    <div className={`sd-doc${open ? ' open' : ''}`}>
      <div className="sd-doc-head">
        <button type="button" className="sd-doc-title" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
          <Icon name="down" className="sd-chev" /><Icon name="file" /><span className="grow">{f.name}</span><span className="muted small">PDF · {mb(f.size)}</span>
        </button>
        <div className="row gap-xs">
          <Btn small icon="ext" busy={busy === 'tab'} onClick={openTab}>Mở PDF</Btn>
          <Btn small icon="dl" busy={busy === 'dl'} onClick={download}>Tải về</Btn>
        </div>
      </div>
      {open && <PdfInline load={() => getBlob(slug, f.file)} />}
    </div>
  );
}

// Vẽ các trang PDF thẳng trên trang (pdf.js, chạy cả trên điện thoại); trang chỉ vẽ khi cuộn tới
function PdfInline({ load }) {
  const [st, setSt] = useState({ pages: null, error: null });
  const docRef = useRef(null);
  useEffect(() => {
    let alive = true; let doc = null;
    (async () => {
      try {
        const [pdfjs, blob] = await Promise.all([loadPdfjs(), load()]);
        doc = await pdfjs.getDocument({ data: new Uint8Array(await blob.arrayBuffer()) }).promise;
        if (!alive) { doc.destroy(); return; }
        const pages = [];
        for (let n = 1; n <= doc.numPages; n++) { const vp = (await doc.getPage(n)).getViewport({ scale: 1 }); pages.push({ n, w: vp.width, h: vp.height }); }
        docRef.current = doc;
        if (alive) setSt({ pages, error: null });
      } catch (e) { if (alive) setSt({ pages: null, error: e.message || 'Không mở được file PDF' }); }
    })();
    return () => { alive = false; docRef.current = null; doc?.destroy(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (st.error) return <div className="sd-pdf"><ErrorBox error={st.error} /></div>;
  if (!st.pages) return <div className="sd-pdf"><Loading text="Đang tải báo giá…" /></div>;
  return <div className="sd-pdf">{st.pages.map((p) => <PdfPage key={p.n} p={p} docRef={docRef} />)}</div>;
}

function PdfPage({ p, docRef }) {
  const ref = useRef(null);
  const [done, setDone] = useState(false);
  useEffect(() => {
    const box = ref.current; if (!box) return undefined;
    let task = null; let started = false;
    const draw = async () => {
      if (started || !docRef.current) return; started = true;
      try {
        const page = await docRef.current.getPage(p.n);
        const scale = Math.min(3, (box.clientWidth * (window.devicePixelRatio || 1)) / p.w, 12000 / p.h);
        const vp = page.getViewport({ scale });
        const c = document.createElement('canvas'); c.width = Math.ceil(vp.width); c.height = Math.ceil(vp.height);
        const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
        task = page.render({ canvasContext: g, viewport: vp });
        await task.promise;
        if (ref.current) { ref.current.replaceChildren(c); setDone(true); }
      } catch (e) { /* trang bị hủy khi đóng / chuyển tab */ }
    };
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { io.disconnect(); draw(); } }, { rootMargin: '600px 0px' });
    io.observe(box);
    return () => { io.disconnect(); try { task?.cancel(); } catch (e) { /* bỏ qua */ } };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return <div ref={ref} className={`sd-page${done ? '' : ' wait'}`} style={{ aspectRatio: `${p.w} / ${p.h}` }} aria-label={`Trang ${p.n}`} />;
}

// ---------- Ngói âm dương: cấu tạo, kích thước ----------
// Cỡ ngói: tên gọi theo số cặp/m² (27 = cỡ L…); diềm tính theo cặp/m dài
const SIZES = [
  { k: '15', code: 'XL', name: 'Đại', m2: 15, m: 3, fit: 'Mái rộng trên 1000 m²', dem: '260 × 150 mm, sâu 262 mm', duong: 'Ø140 mm, dài 255 mm' },
  { k: '27', code: 'L', name: 'Lớn', m2: 27, m: 5, fit: 'Mái rộng trên 200 m²', dem: '195 × 100 mm, sâu 200 mm', duong: 'Ø95 mm, dài 155 mm' },
  { k: '43', code: 'M', name: 'Vừa', m2: 43, m: 6, fit: 'Mái rộng 50 – 200 m²', dem: '165 × 80 mm, sâu 145 mm', duong: 'Ø80 mm, dài 140 mm' },
  { k: '80', code: 'S', name: 'Nhỏ', m2: 80, m: 8, fit: 'Mái bé khoảng 10 m², mái miếu, mộ, bờ rào', dem: '117 × 60 mm, sâu 102 mm', duong: 'Ø60 mm, dài 105 mm' },
];

function AmDuongInfo() {
  return (
    <div className="sd-info">
      <section className="section">
        <div className="section-head"><h3>Cấu tạo ngói âm dương</h3></div>
        <div className="sd-parts">
          <div><b>Thân mái</b> gồm 2 mảnh: <b>ngói âm</b> (nằm ngửa, hứng nước) và <b>ngói dương</b> (úp lên mép hai hàng ngói âm).</div>
          <div><b>Diềm mái</b> (hàng ngói ở mép mái) gồm 2 mảnh: <b>diềm âm</b> và <b>diềm dương</b> có hoa văn ở đầu.</div>
        </div>
        <a href="./tai-lieu/ngoi-am-duong-cau-tao.png" target="_blank" rel="noopener" className="sd-img"><img src="./tai-lieu/ngoi-am-duong-cau-tao.png" alt="Cấu tạo ngói âm dương: ngói âm, ngói dương, diềm âm, diềm dương" loading="lazy" /></a>
      </section>
      <section className="section">
        <div className="section-head"><h3>Kích thước ngói âm dương</h3></div>
        <a href="./tai-lieu/ngoi-am-duong-kich-thuoc.jpg" target="_blank" rel="noopener" className="sd-img"><img src="./tai-lieu/ngoi-am-duong-kich-thuoc.jpg" alt="Kích thước 4 cỡ ngói âm dương XL, L, M, S" loading="lazy" /></a>
        <div className="table-wrap">
          <table className="tbl">
            <thead><tr><th>Cỡ</th><th className="r">Ngói (cặp/m²)</th><th className="r">Diềm (cặp/m)</th><th>Diềm âm</th><th>Ngói dương</th><th>Phù hợp</th></tr></thead>
            <tbody>{SIZES.map((s) => (
              <tr key={s.k}><td><b>{s.name} ({s.code})</b> <span className="muted">· ngói {s.k}</span></td><td className="r">{s.m2}</td><td className="r">{s.m}</td><td>{s.dem}</td><td>{s.duong}</td><td>{s.fit}</td></tr>
            ))}</tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

// ---------- Tính khối lượng (số viên theo diện tích mái) ----------
// Mỗi mảng mái một hình; cạnh "tính diềm" là mép mái lắp diềm. Hao hụt: 5% sợ hỏng vỡ, 15% khi tính cả độ dốc mái.
// Diềm âm = diềm dương = md diềm × cặp/m; ngói âm = ngói dương = m² × cặp/m² − diềm (hàng diềm thay chỗ hàng ngói ở mép mái).
const SHAPES = {
  rect: { label: 'Hình chữ nhật', f: [['a', 'Chiều dài', true], ['b', 'Chiều rộng']], area: (v) => v.a * v.b },
  trap: { label: 'Hình thang', f: [['a', 'Đáy lớn', true], ['b', 'Đáy bé'], ['c', 'Chiều cao']], area: (v) => ((v.a + v.b) / 2) * v.c },
  tri: { label: 'Tam giác', f: [['a', 'Cạnh đáy', true], ['c', 'Chiều cao']], area: (v) => (v.a * v.c) / 2 },
};
const newArea = () => ({ id: Math.random().toString(36).slice(2), shape: 'rect', a: null, b: null, c: null, n: 1 });

function VolumeCalc({ onWeigh }) {
  const [size, setSize] = useState('27');
  const [areas, setAreas] = useState(() => [newArea()]);
  const [waste, setWaste] = useState(false);
  const [pct, setPct] = useState(5);
  const s = SIZE_OF[size];
  const num = (v) => Number(v) || 0;
  // Số mái: mảng mái giống hệt nhau (vd. 2 mái hai bên) nhân lên cả diện tích lẫn chiều dài diềm
  const cnt = (x) => (x.n == null || x.n === '' ? 1 : num(x.n));
  const m2 = areas.reduce((t, x) => t + SHAPES[x.shape].area({ a: num(x.a), b: num(x.b), c: num(x.c) }) * cnt(x), 0);
  const md = areas.reduce((t, x) => t + num(x.a) * cnt(x), 0);
  const k = waste ? 1 + num(pct) / 100 : 1;
  const eave = Math.ceil(md * s.m * k - 1e-9);
  const body = Math.max(0, Math.ceil(m2 * s.m2 * k - 1e-9) - eave);
  const set = (id, patch) => setAreas((l) => l.map((x) => (x.id === id ? { ...x, ...patch } : x)));
  const res = [['Ngói âm', m2, 'm²', `${s.m2} viên/m²`, body], ['Ngói dương', m2, 'm²', `${s.m2} viên/m²`, body],
    ['Diềm âm', md, 'md', `${s.m} viên/md`, eave], ['Diềm dương', md, 'md', `${s.m} viên/md`, eave]];
  return (
    <section className="section">
      <div className="section-head"><h3>Tính khối lượng</h3>
        <Btn small icon="refresh" onClick={() => { setAreas([newArea()]); setWaste(false); }}>Xóa số</Btn></div>
      <div className="sd-vol">
        <div className="stack-s">
          <label className="sd-area">Cỡ ngói <Select value={size} onChange={setSize}
            options={SIZES.map((x) => ({ value: x.k, label: `${x.m2} cặp/m² — cỡ ${x.name.toLowerCase()} (${x.code})` }))} /></label>
          {areas.map((x, i) => (
            <div key={x.id} className="sd-varea">
              <b className="sd-varea-n">Diện tích {i + 1}</b>
              <Select value={x.shape} onChange={(v) => set(x.id, { shape: v })} options={Object.entries(SHAPES).map(([v, o]) => ({ value: v, label: o.label }))} />
              {SHAPES[x.shape].f.map(([fk, lb, edge]) => (
                <label key={fk} className="sd-vf"><span>{lb}{edge && <em> (tính diềm)</em>}</span>
                  <NumInput money={false} min={0} value={x[fk]} onChange={(v) => set(x.id, { [fk]: v })} suffix="m" /></label>
              ))}
              <label className="sd-vf sd-vn"><span>Số mái</span>
                <NumInput money={false} min={0} value={x.n} onChange={(v) => set(x.id, { n: v })} suffix="mái" /></label>
              {areas.length > 1 && <button type="button" className="link-btn small" onClick={() => setAreas((l) => l.filter((y) => y.id !== x.id))}>Bỏ</button>}
            </div>
          ))}
          <div><button type="button" className="link-btn" onClick={() => setAreas((l) => [...l, newArea()])}>+ Thêm diện tích</button></div>
          <div className="row gap-s wrap"><Check checked={waste} onChange={setWaste}>Cộng thêm hao hụt</Check>
            {waste && <label className="sd-area"><NumInput money={false} min={0} max={50} value={pct} onChange={setPct} suffix="%" /></label>}
            {[5, 15].map((v) => <Btn key={v} small kind={waste && num(pct) === v ? 'primary' : 'ghost'} onClick={() => { setWaste(true); setPct(v); }}>{v}%</Btn>)}</div>
          <div className="muted small"><b>Hao hụt:</b> 5% nếu khách sợ hỏng vỡ; 15% nếu khách yêu cầu tính cả độ dốc mái.</div>
          <div className="muted small">Cạnh ghi “tính diềm” là mép mái lắp diềm. Mái có nhiều mảng giống nhau thì nhập số mái; mảng khác hình thì thêm diện tích.</div>
        </div>
        <div className="stack-s">
          <div className="table-wrap">
            <table className="tbl">
              <thead><tr><th>Kết quả</th><th className="r">Khối lượng</th><th className="r">Định mức</th><th className="r">Số lượng</th></tr></thead>
              <tbody>{res.map(([n, q, u, dm, v]) => (
                <tr key={n}><td>{n}</td><td className="r">{fx(q)} {u}</td><td className="r muted">{dm}</td><td className="r"><b>{fx(v, 0)} viên</b></td></tr>
              ))}</tbody>
            </table>
          </div>
          <div className="muted small">Ngói âm = m² × {s.m2} − diềm âm; ngói dương = m² × {s.m2} − diềm dương; diềm = md × {s.m}{waste ? `; đã cộng ${fx(pct)}% hao hụt` : ''}.</div>
          {size === '15'
            ? <div className="muted small">Cỡ đại (XL) chưa có số cân nên chưa chuyển sang tính trọng lượng được.</div>
            : <div><Btn small kind="soft" icon="scale" disabled={!body && !eave} onClick={() => onWeigh({ size, body, eave, at: Date.now() })}>Tính trọng lượng với số này</Btn></div>}
        </div>
      </div>
    </section>
  );
}

// ---------- Tính trọng lượng hàng ----------
// Theo bảng tính cân của xưởng: số thùng = số viên ÷ viên/thùng; số cân = số thùng × kg/thùng.
// Dòng "cặp" (gốm Hà Nội cỡ 43) và "viên" (ngói bò) cân theo kg/cặp, kg/viên.
const row = (name, per, kg) => ({ name, per, kg });
const AM_DUONG = (a, b, c, d) => [row('Ngói âm', ...a), row('Ngói dương', ...b), row('Diềm âm', ...c), row('Diềm dương', ...d)];
const SU = {
  27: AM_DUONG([40, 35], [45, 24], [16, 28], [48, 38]),
  43: AM_DUONG([60, 29], [88, 25], [36, 29], [72, 28]),
  80: AM_DUONG([140, 28], [170, 34], [100, 30], [144, 29]),
};
const KINDS = [
  { k: 'su', label: 'Hàng sứ (men)', sizes: SU, extra: [{ name: 'Ngói bò A đại', unit: 'viên', kgEach: 10 }] },
  { k: 'gom', label: 'Hàng gốm', sizes: {
    27: AM_DUONG([36, 37], [36, 28], [16, 24], [36, 33]),
    43: AM_DUONG([50, 22.5], [50, 19], [22, 21.5], [56, 28]),
    80: SU[80],
  } },
  { k: 'gom-hn', label: 'Hàng gốm Hà Nội', sizes: {
    27: SU[27],
    43: [{ name: 'Cặp ngói âm dương', unit: 'cặp', kgEach: 0.7, pair: 'm2' }, { name: 'Cặp diềm âm dương', unit: 'cặp', kgEach: 1, pair: 'm' }],
  } },
];
const SIZE_OF = Object.fromEntries(SIZES.map((s) => [s.k, s]));
const fx = (v, d = 2) => Number(v || 0).toLocaleString('vi-VN', { maximumFractionDigits: d });

function WeightCalc({ preset }) {
  const [kind, setKind] = useState('su');
  const [n, setN] = useState({});            // số viên theo khóa loại/cỡ/dòng
  const [area, setArea] = useState({});      // diện tích mái, chiều dài diềm theo cỡ
  const K = KINDS.find((x) => x.k === kind);
  const key = (size, i) => `${kind}/${size}/${i}`;
  const lines = useMemo(() => {
    const out = [];
    for (const [size, rows] of Object.entries(K.sizes)) rows.forEach((r, i) => out.push({ size, i, r, q: Number(n[key(size, i)]) || 0 }));
    (K.extra || []).forEach((r, i) => out.push({ size: 'extra', i, r, q: Number(n[key('extra', i)]) || 0 }));
    return out.map((l) => ({ ...l, boxes: l.r.per ? l.q / l.r.per : null, kg: l.r.per ? (l.q / l.r.per) * l.r.kg : l.q * l.r.kgEach }));
  }, [kind, n]);
  const total = lines.reduce((s, l) => ({ q: s.q + l.q, boxes: s.boxes + (l.boxes || 0), kg: s.kg + l.kg }), { q: 0, boxes: 0, kg: 0 });
  // Điền nhanh từ diện tích mái (m²) và chiều dài diềm (m) theo định mức của cỡ ngói
  const fill = (size, field, v) => {
    const a = { ...area[`${kind}/${size}`], [field]: v };
    setArea((x) => ({ ...x, [`${kind}/${size}`]: a }));
    const s = SIZE_OF[size]; const eave = Math.ceil((Number(a.m) || 0) * s.m - 1e-9);
    setRows(size, Math.max(0, Math.ceil((Number(a.m2) || 0) * s.m2 - 1e-9) - eave), eave);
  };
  // Ghi số viên cho một cỡ: ngói âm = ngói dương = body, diềm âm = diềm dương = eave
  const setRows = (size, body, eave, k = kind) => setN((x) => {
    const y = { ...x };
    KINDS.find((z) => z.k === k).sizes[size].forEach((r, i) => {
      const isEave = r.pair ? r.pair === 'm' : /^Diềm/.test(r.name);
      y[`${k}/${size}/${i}`] = (isEave ? eave : body) || '';
    });
    return y;
  });
  const ref = useRef(null);
  useEffect(() => {
    if (!preset) return;
    // Cỡ không có trong loại hàng đang chọn (vd. gốm Hà Nội không có cỡ 80): chuyển sang hàng sứ
    const k = KINDS.find((z) => z.k === kind).sizes[preset.size] ? kind : 'su';
    setKind(k); setArea((x) => ({ ...x, [`${k}/${preset.size}`]: {} }));
    setRows(preset.size, preset.body, preset.eave, k);
    ref.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preset]);
  const clear = () => { setN({}); setArea({}); };
  return (
    <section className="section" ref={ref}>
      <div className="section-head"><h3>Tính trọng lượng hàng</h3><Btn small icon="refresh" onClick={clear}>Xóa số</Btn></div>
      <div className="sd-sum">
        <div className="sd-total">
          <div><span className="muted">Tổng số viên / cặp</span><b>{fx(total.q, 0)}</b></div>
          <div><span className="muted">Tổng số thùng</span><b>{fx(total.boxes)}</b></div>
          <div><span className="muted">Tổng số cân</span><b>{fx(total.kg, 1)} kg</b></div>
          <div><span className="muted">Quy ra tấn</span><b>{fx(total.kg / 1000, 3)} tấn</b></div>
        </div>
        <Drivers kg={total.kg} />
      </div>
      <Tabs tabs={KINDS.map((x) => ({ value: x.k, label: x.label }))} value={kind} onChange={setKind} />
      <div className="muted small">Nhập số viên từng loại (hoặc nhập diện tích mái và chiều dài diềm để tự tính số viên theo định mức: ngói = m² × cặp/m² − diềm). Số thùng = số viên ÷ viên/thùng; số cân = số thùng × kg/thùng.</div>
      {Object.entries(K.sizes).map(([size, rows]) => {
        const s = SIZE_OF[size]; const a = area[`${kind}/${size}`] || {};
        const sub = lines.filter((l) => l.size === size);
        return (
          <div key={size} className="sd-calc">
            <div className="sd-calc-head">
              <b className="grow">Ngói {size} · cỡ {s.name.toLowerCase()} ({s.code}) <span className="muted small">— {s.m2} cặp/m², diềm {s.m} cặp/m</span></b>
              <label className="sd-area">Mái <NumInput money={false} min={0} value={a.m2 ?? ''} onChange={(v) => fill(size, 'm2', v)} suffix="m²" /></label>
              <label className="sd-area">Diềm <NumInput money={false} min={0} value={a.m ?? ''} onChange={(v) => fill(size, 'm', v)} suffix="m" /></label>
            </div>
            <CalcTable rows={rows} sub={sub} n={n} setN={setN} k={(i) => key(size, i)} />
          </div>
        );
      })}
      {K.extra && <div className="sd-calc"><div className="sd-calc-head"><b className="grow">Hàng khác</b></div>
        <CalcTable rows={K.extra} sub={lines.filter((l) => l.size === 'extra')} n={n} setN={setN} k={(i) => key('extra', i)} /></div>}
      {kind !== 'gom-hn' && <Note>Ngói cỡ đại (XL, 15 cặp/m²) chưa có số cân trong bảng tính — hỏi xưởng khi cần.</Note>}
    </section>
  );
}

// Lái xe hay chở hàng và loại xe; fits(kg): xe hợp với khối lượng đang tính (gợi ý, người bán tự quyết)
const DRIVERS = [
  { name: 'Nguyễn An Giang', phone: '0977.937.690', car: 'Xe 7 tấn', fits: (kg) => kg > 2500 && kg <= 7000 },
  { name: 'Tâm Shipper', phone: '0335.895.555', car: 'Xe máy chở chuyến hoặc xe ghép Hà Nội', fits: (kg) => kg < 500 },
  { name: 'Đào Trọng Thực', phone: '0989.672.271', car: 'Xe 5 tạ đến 2,5 tấn', fits: (kg) => kg >= 500 && kg <= 2500 },
];
function Drivers({ kg }) {
  return (
    <div className="sd-drivers">
      <div className="sd-drivers-title">Lái xe</div>
      {DRIVERS.map((d) => {
        const hit = kg > 0 && d.fits(kg);
        return (
          <div key={d.name} className={`sd-driver${hit ? ' hit' : ''}`}>
            <div className="grow"><b>{d.name}</b> <a className="muted small" href={`tel:${d.phone.replace(/\D/g, '')}`}>{d.phone}</a>
              <div className="small">{d.car}</div></div>
            {hit && <span className="sd-fit">Hợp xe</span>}
          </div>
        );
      })}
      {kg > 7000 && <div className="small muted">Hàng trên 7 tấn: chia nhiều chuyến.</div>}
    </div>
  );
}

function CalcTable({ rows, sub, n, setN, k }) {
  return (
    <div className="table-wrap">
      <table className="tbl sd-calc-tbl">
        <thead><tr><th>Tên hàng</th><th className="r">Số lượng</th><th className="r">Quy cách</th><th className="r">Số thùng</th><th className="r">Số cân (kg)</th></tr></thead>
        <tbody>{rows.map((r, i) => {
          const l = sub[i];
          return (
            <tr key={r.name}>
              <td>{r.name}</td>
              <td className="r"><NumInput money={false} min={0} value={n[k(i)] ?? ''} onChange={(v) => setN((x) => ({ ...x, [k(i)]: v }))} suffix={r.unit || 'viên'} /></td>
              <td className="r muted small">{r.per ? `${r.per} viên/thùng · ${fx(r.kg, 1)} kg/thùng` : `${fx(r.kgEach, 1)} kg/${r.unit}`}</td>
              <td className="r">{l?.boxes ? <>{fx(l.boxes)}{l.boxes % 1 > 1e-9 && <span className="muted small"> (≈ {Math.ceil(l.boxes)})</span>}</> : '—'}</td>
              <td className="r"><b>{l?.kg ? fx(l.kg, 1) : '—'}</b></td>
            </tr>
          );
        })}</tbody>
      </table>
    </div>
  );
}
