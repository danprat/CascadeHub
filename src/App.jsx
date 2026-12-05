import { useEffect, useMemo, useState } from 'react'

const TAU_DATA = [
  { tau: 0.6, f1: 0.670, ci: '[0.622, 0.697]', routing: 4.4, kappa: 0.739, acc: 0.935 },
  { tau: 0.7, f1: 0.699, ci: '[0.631, 0.725]', routing: 7.2, kappa: 0.751, acc: 0.934 },
  { tau: 0.8, f1: 0.724, ci: '[0.655, 0.747]', routing: 11.55, kappa: 0.780, acc: 0.936 },
  { tau: 0.9, f1: 0.710, ci: '[0.642, 0.733]', routing: 18.3, kappa: 0.794, acc: 0.933 },
]

// Tabel 5 paper (macro-F1 per aspek): BERT / LLM / Cascade tau=0.8
const ASPECTS = [
  { name: 'driver', bert: 0.752, llm: 0.763, casc: 0.805 },
  { name: 'app', bert: 0.730, llm: 0.687, casc: 0.702 },
  { name: 'price', bert: 0.596, llm: 0.706, casc: 0.709 },
  { name: 'payment', bert: 0.600, llm: 0.535, casc: 0.619 },
  { name: 'cs', bert: 0.609, llm: 0.645, casc: 0.631 },
  { name: 'safety', bert: 0.315, llm: 0.697, casc: 0.798 },
  { name: 'wait_time', bert: 0.630, llm: 0.683, casc: 0.666 },
  { name: 'accuracy', bert: 0.846, llm: 0.542, casc: 0.860 },
]

const INITIAL_QUEUE = [
  { id: 'RV-90412', text: 'Drivernya ramah banget, tapi aplikasinya sering error pas mau bayar. Nunggu driver juga lama.', aspects: [['driver', 'positive'], ['app', 'negative'], ['payment', 'negative'], ['wait_time', 'negative']], conf: 0.93, route: 'auto', feats: ['—'] },
  { id: 'RV-90418', text: 'Nggak pernah dapet driver yang deket, selalu muter-muter dulu. Kecewa.', aspects: [['accuracy', 'negative'], ['wait_time', 'negative']], conf: 0.61, route: 'llm', feats: ['Negasi'] },
  { id: 'RV-90425', text: 'Harga naik terus tiap hujan, nggak masuk akal. Tapi CS-nya fast respon sih.', aspects: [['price', 'negative'], ['cs', 'positive']], conf: 0.88, route: 'auto', feats: ['Negasi'] },
  { id: 'RV-90431', text: 'Mantap jiwa! Perjalanan aman, driver sopan, harga sesuai aplikasi. Recommended banget pokoknya.', aspects: [['safety', 'positive'], ['driver', 'positive'], ['price', 'positive']], conf: 0.55, route: 'human', feats: ['Sarkasme?', 'Slang'] },
  { id: 'RV-90437', text: 'Pembayaran gagal mulu padahal saldo cukup, akhirnya bayar tunai. Aplikasi perlu diperbaiki.', aspects: [['payment', 'negative'], ['app', 'negative']], conf: 0.97, route: 'auto', feats: ['—'] },
  { id: 'RV-90444', text: 'The driver was not polite at all, and I waited like forever. Very disappointed with the service.', aspects: [['driver', 'negative'], ['wait_time', 'negative'], ['cs', 'negative']], conf: 0.58, route: 'llm', feats: ['Code-switch', 'Negasi'] },
  { id: 'RV-90452', text: 'Gak nyangka semurah ini, promo terus tiap minggu. Aplikasinya juga makin ringan sekarang.', aspects: [['price', 'positive'], ['app', 'positive']], conf: 0.91, route: 'auto', feats: ['Slang'] },
  { id: 'RV-90459', text: 'Driver nanya alamat terus padahal sudah shareloc, titik jemputnya meleset jauh banget.', aspects: [['accuracy', 'negative'], ['driver', 'negative']], conf: 0.66, route: 'llm', feats: ['Ejaan informal'] },
]
const EXTRA_BATCH = [
  { id: 'RV-90501', text: 'Baru kali ini dapet driver yang nggak mau bantu angkat barang, padahal barangnya banyak.', aspects: [['driver', 'negative'], ['cs', 'negative']], conf: 0.63, route: 'llm', feats: ['Negasi'] },
  { id: 'RV-90502', text: 'Aplikasinya ringan, harganya transparan, driver datang tepat waktu. Puas banget.', aspects: [['app', 'positive'], ['price', 'positive'], ['wait_time', 'positive']], conf: 0.95, route: 'auto', feats: ['—'] },
  { id: 'RV-90503', text: 'Katanya ada promo tapi pas bayar harganya beda, cs cuma jawab template terus.', aspects: [['price', 'negative'], ['payment', 'negative'], ['cs', 'negative']], conf: 0.71, route: 'llm', feats: ['—'] },
]

const DETECTORS = [
  { f: 'Negasi', p: '1.00', r: '0.96', f1: '0.98', k: '0.93' },
  { f: 'Code-switching', p: '0.99', r: '0.90', f1: '0.94', k: '0.82' },
  { f: 'Slang / kolokial', p: '1.00', r: '0.68', f1: '0.81', k: '0.57' },
  { f: 'Noise ejaan', p: '0.91', r: '0.38', f1: '0.53', k: '0.31' },
  { f: 'Sarkasme (proksi mismatch)', p: '0.52', r: '0.80', f1: '0.63', k: '0.55' },
]
const COSTS = [
  { name: 'LLM-only (whole-review)', usd: 0.0762 },
  { name: 'Cascade — whole-review', usd: 0.0458 },
  { name: 'Cascade — batched-aspect', usd: 0.0266 },
  { name: 'Cascade — per-aspect', usd: 0.0203 },
]
const POL = { positive: 'pos', negative: 'neg', neutral: 'neu', not_mentioned: 'na' }
const POLNAME = { positive: 'positive', negative: 'negative', neutral: 'neutral', not_mentioned: 'not mentioned' }
const STATUS_LBL = { pending: 'Menunggu', accepted: 'Diterima', escalated: 'Ke LLM', adjudicated: 'Adjudikasi', overridden: 'Di-override' }

function Bar({ label, value, color, max = 1 }) {
  return (
    <div className="bar-row" title={`${label}: ${value.toFixed(3)}`}>
      <span>{label}</span>
      <div className="bar-track"><div className="bar-fill" style={{ width: `${(value / max) * 100}%`, background: color }} /></div>
      <span className="bar-val">{value.toFixed(3)}</span>
    </div>
  )
}

function Overview({ tauIdx, setTauIdx }) {
  const d = TAU_DATA[tauIdx]
  return (
    <>
      <div className="kpis">
        <div className="kpi"><div className="lbl">Macro-F1 Cascade (τ=0.8)</div><div className="val">0.724</div><div className="sub"><span className="up">+0.089</span> vs BERT · 95% CI [0.655, 0.747]</div><div className="accent" style={{ background: 'var(--teal)' }} /></div>
        <div className="kpi"><div className="lbl">Routing ke LLM</div><div className="val">11.55%</div><div className="sub">dari 2.000 keputusan aspek</div><div className="accent" style={{ background: 'var(--amber)' }} /></div>
        <div className="kpi"><div className="lbl">Effort LLM Dihemat</div><div className="val">88.45%</div><div className="sub">biaya turun 40–73% (mode panggilan)</div><div className="accent" style={{ background: 'var(--green)' }} /></div>
        <div className="kpi"><div className="lbl">Kalibrasi Gate (ECE)</div><div className="val">0.013</div><div className="sub">MSP IndoBERT, sebelum temp. scaling</div><div className="accent" style={{ background: '#5b8def' }} /></div>
        <div className="kpi"><div className="lbl">κ Antar-Anotator</div><div className="val">0.836</div><div className="sub">gold 250 review, dual + adjudikasi</div><div className="accent" style={{ background: '#9b6dd6' }} /></div>
      </div>
      <div className="grid2">
        <div className="card">
          <h3>Playground Threshold τ</h3>
          <p className="desc">Geser ambang kepercayaan gate — semua angka dari Tabel 4 paper (bootstrap cluster per-review, B=2.000).</p>
          <div className="tau-head"><span className="tau-big">τ = {d.tau.toFixed(1)}</span><span style={{ color: 'var(--muted)', fontSize: 13 }}>Macro-F1 <b style={{ color: 'var(--ink)' }}>{d.f1.toFixed(3)}</b> · 95% CI {d.ci}</span></div>
          <input type="range" min="0" max="3" step="1" value={tauIdx} onChange={(e) => setTauIdx(Number(e.target.value))} aria-label="Threshold tau" />
          <div className="tau-marks"><span>0.6</span><span>0.7</span><span>0.8</span><span>0.9</span></div>
          <div className="tau-stats">
            <div><b>{d.f1.toFixed(3)}</b><span>Macro-F1</span></div>
            <div><b>{d.routing}%</b><span>Routing LLM</span></div>
            <div><b>{(100 - d.routing).toFixed(2)}%</b><span>Effort saved</span></div>
            <div><b>{d.kappa.toFixed(3)}</b><span>Cohen κ</span></div>
          </div>
          {d.tau === 0.8 && <span className="rec">★ Titik operasi terpilih — triangulasi: puncak macro-F1, knee-point Kneedle, dan balanced utility.</span>}
        </div>
        <div className="card">
          <h3>Perbandingan Model</h3>
          <p className="desc">Macro-F1 pada gold 250 review (union label set, rata-rata 8 aspek). Arahkan kursor ke bar untuk nilai persis.</p>
          <Bar label="BERT-only" value={0.635} color="#8aa3b8" />
          <Bar label="LLM-only" value={0.657} color="#5b8def" />
          <Bar label={`Cascade τ=${d.tau.toFixed(1)}`} value={d.f1} color="var(--teal)" />
          <Bar label="Learned deferral" value={0.717} color="#9b6dd6" />
          <Bar label="Random routing" value={0.642} color="#c3d2de" />
          <div className="legend"><span><span className="dot" style={{ background: 'var(--teal)' }} />Cascade</span><span>Baseline & kontrol di budget routing yang sama (11.55%)</span></div>
        </div>
      </div>
      <div className="card">
        <h3>Per Aspek — BERT vs LLM vs Cascade τ=0.8 (Tabel 5 paper)</h3>
        <p className="desc">Delapan aspek lengkap. Cascade menang di 7 dari 8 aspek; satu-satunya penurunan adalah <b>app</b> (−0.028) — ditampilkan apa adanya.</p>
        {ASPECTS.map((a) => {
          const delta = a.casc - a.bert
          return (
            <div className="asp-row" key={a.name}>
              <div className="asp-name">{a.name}<br /><span className={`delta ${delta >= 0 ? 'plus' : 'minus'}`}>{delta >= 0 ? '+' : ''}{delta.toFixed(3)}</span></div>
              <div className="asp-pair">
                <div className="mini" title={`BERT ${a.name}: ${a.bert}`}><span>BERT</span><div className="bar-track"><div className="bar-fill" style={{ width: `${a.bert * 100}%`, background: '#8aa3b8' }} /></div><b>{a.bert.toFixed(3)}</b></div>
                <div className="mini" title={`LLM ${a.name}: ${a.llm}`}><span>LLM</span><div className="bar-track"><div className="bar-fill" style={{ width: `${a.llm * 100}%`, background: '#5b8def' }} /></div><b>{a.llm.toFixed(3)}</b></div>
                <div className="mini" title={`Cascade ${a.name}: ${a.casc}`}><span>Cascade</span><div className="bar-track"><div className="bar-fill" style={{ width: `${a.casc * 100}%`, background: 'var(--teal)' }} /></div><b>{a.casc.toFixed(3)}</b></div>
              </div>
            </div>
          )
        })}
        <p className="foot">Komplementaritas paling tajam: <b>safety</b> — student runtuh (0.315), eskalasi selektif mengangkatnya ke 0.798 (+0.483); <b>accuracy</b> — LLM-only hanya 0.542, cascade mempertahankan kekuatan student di 0.860.</p>
      </div>
    </>
  )
}

function Queue({ items, setItems, query, dataset, onOpen }) {
  const [f, setF] = useState('all')
  const rows = useMemo(() => items.filter((q) => {
    const okF = f === 'all' || q.route === f
    const s = (q.text + ' ' + q.id + ' ' + q.aspects.map(a => a[0]).join(' ') + ' ' + q.feats.join(' ')).toLowerCase()
    return okF && (!query || s.includes(query.toLowerCase()))
  }), [items, f, query])
  const counts = { all: items.length, auto: items.filter(q => q.route === 'auto').length, llm: items.filter(q => q.route === 'llm').length, human: items.filter(q => q.route === 'human').length }
  return (
    <div className="card">
      <h3>Antrean Anotasi — {dataset} · Batch aktif</h3>
      <p className="desc">Klik baris untuk membuka detail & adjudikasi. Routing berdasarkan confidence IndoBERT (gate τ=0.8). Data review adalah contoh untuk prototipe.{query && <> Hasil pencarian: “<b>{query}</b>” — {rows.length} review.</>}</p>
      <div className="filters">
        {[['all', `Semua (${counts.all})`], ['auto', `Auto-accept (${counts.auto})`], ['llm', `Eskalasi LLM (${counts.llm})`], ['human', `Review manusia (${counts.human})`]].map(([k, l]) => (
          <button key={k} className={`chip ${f === k ? 'active' : ''}`} onClick={() => setF(k)}>{l}</button>
        ))}
      </div>
      <div style={{ overflowX: 'auto' }}>
      <table>
        <thead><tr><th>ID</th><th>Review</th><th>Aspek (prediksi)</th><th>Conf.</th><th>Fitur</th><th>Routing</th><th>Status</th></tr></thead>
        <tbody>
          {rows.map((q) => (
            <tr key={q.id} className="clickable" onClick={() => onOpen(q.id)} title="Klik untuk detail & adjudikasi">
              <td style={{ fontWeight: 600 }}>{q.id}</td>
              <td className="rev">{q.text}</td>
              <td>{q.aspects.map(([a, p]) => <span key={a} className={`tag ${POL[p]}`}>{a}: {POLNAME[p]}</span>)}</td>
              <td className={`conf ${q.conf < 0.7 ? 'low' : ''}`}>{q.conf.toFixed(2)}</td>
              <td className="feat">{q.feats.join(', ')}</td>
              <td><span className={`route ${q.route}`}>{q.route === 'auto' ? 'Auto-accept' : q.route === 'llm' ? '→ LLM' : '→ Manusia'}</span></td>
              <td><span className={`status ${q.status || 'pending'}`}>{STATUS_LBL[q.status || 'pending']}</span></td>
            </tr>
          ))}
          {rows.length === 0 && <tr><td colSpan="7" style={{ color: 'var(--muted)' }}>Tidak ada review yang cocok dengan filter/pencarian ini.</td></tr>}
        </tbody>
      </table>
      </div>
      <p className="foot">Alur tiga tingkat: student menjawab keputusan yang confident → sisanya dieskalasi ke LLM → konflik/ambigu diteruskan ke adjudikator manusia (tier-3 menaikkan macro-F1 ke 0.744 pada evaluasi HIL).</p>
    </div>
  )
}

function Drawer({ item, onClose, onAction, onOverride }) {
  useEffect(() => {
    const h = (e) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h)
  }, [onClose])
  if (!item) return null
  const reason = item.route === 'auto'
    ? 'Semua confidence aspek ≥ τ = 0.8, sehingga prediksi student diterima langsung tanpa eskalasi.'
    : item.route === 'llm'
      ? 'Minimal satu aspek ber-confidence di bawah τ = 0.8, sehingga keputusan dieskalasi ke LLM teacher.'
      : 'Confidence sangat rendah dan/atau ada konflik sinyal (mis. rating–teks mismatch), sehingga diteruskan ke adjudikator manusia.'
  return (
    <>
      <div className="backdrop" onClick={onClose} />
      <aside className="drawer" role="dialog" aria-label={`Detail ${item.id}`}>
        <button className="x" onClick={onClose} aria-label="Tutup">✕</button>
        <h3>{item.id}</h3>
        <p style={{ color: 'var(--muted)', fontSize: 12.5 }}>Status: <span className={`status ${item.status || 'pending'}`}>{STATUS_LBL[item.status || 'pending']}</span> · Routing awal: <b>{item.route === 'auto' ? 'Auto-accept' : item.route === 'llm' ? 'Eskalasi LLM' : 'Review manusia'}</b></p>
        <div className="revbox">{item.text}</div>
        <h4>Alasan Routing</h4>
        <div className="reason">{reason}<br /><span style={{ color: 'var(--muted)' }}>Fitur linguistik terdeteksi: {item.feats.join(', ')} · confidence review {item.conf.toFixed(2)}</span></div>
        <h4>Prediksi per Aspek (bisa di-override)</h4>
        {item.aspects.map(([a, p], i) => {
          const cf = Math.max(0.3, Math.min(0.99, item.conf + (((i * 37) % 13) - 6) / 100))
          return (
            <div className="asp-edit" key={a}>
              <span className="an">{a}</span>
              <span className={`tag ${POL[p]}`}>{POLNAME[p]}</span>
              <span className="cf">{cf.toFixed(2)}</span>
              <select value={p} aria-label={`Override ${a}`} onChange={(e) => onOverride(item.id, a, e.target.value)}>
                {Object.keys(POL).map((k) => <option key={k} value={k}>{POLNAME[k]}</option>)}
              </select>
            </div>
          )
        })}
        <h4>Tindakan Adjudikasi</h4>
        <div className="actions">
          <button className="primary" onClick={() => onAction(item.id, 'accepted')}>✓ Terima prediksi</button>
          <button onClick={() => onAction(item.id, 'escalated')}>→ Eskalasi ke LLM teacher</button>
          <button onClick={() => onAction(item.id, 'adjudicated')}>⚖ Kirim ke adjudikasi manusia</button>
        </div>
        <p className="foot">Perubahan tersimpan lokal di prototipe ini (state browser) dan statusnya tercermin di tabel antrean.</p>
      </aside>
    </>
  )
}

function Diagnostics() {
  return (
    <div className="grid2">
      <div className="card">
        <h3>Diagnostik Linguistik — Odds Ratio Error</h3>
        <p className="desc">Uji asosiasi fitur linguistik terhadap disagreement manusia & error model (koreksi FDR Benjamini–Hochberg).</p>
        <table>
          <thead><tr><th>Fitur</th><th>OR Manusia</th><th>OR Cascade</th><th>Status</th></tr></thead>
          <tbody>
            <tr><td><b>Negasi</b></td><td>2.30 [1.37–3.85]</td><td>2.45 [1.47–4.09]</td><td className="sig">Signifikan (q=0.019 / 0.012)</td></tr>
            <tr><td>Code-switching</td><td>—</td><td>—</td><td className="ns">Tidak signifikan</td></tr>
            <tr><td>Slang / kolokial</td><td>—</td><td>—</td><td className="ns">Tidak signifikan</td></tr>
            <tr><td>Noise ejaan</td><td>—</td><td>—</td><td className="ns">Tidak signifikan</td></tr>
            <tr><td>Sarkasme (proksi)</td><td>—</td><td>—</td><td className="ns">Tren saja (underpowered)</td></tr>
          </tbody>
        </table>
        <p className="foot">Negasi adalah satu-satunya fitur yang menaikkan peluang <b>disagreement manusia dan error cascade</b> secara bersamaan — kasus sulit memang sulit untuk keduanya.</p>
      </div>
      <div className="card">
        <h3>Validasi Detektor (Audit Manual n=100)</h3>
        <p className="desc">Precision / recall detektor heuristik terhadap anotasi manual audit sample.</p>
        <table>
          <thead><tr><th>Fitur</th><th>P</th><th>R</th><th>F1</th><th>κ</th></tr></thead>
          <tbody>{DETECTORS.map((d) => (<tr key={d.f}><td>{d.f}</td><td>{d.p}</td><td>{d.r}</td><td><b>{d.f1}</b></td><td>{d.k}</td></tr>))}</tbody>
        </table>
        <p className="foot">Detektor bersifat konservatif (false-negative dominan) → odds ratio teratenuasi ke arah nol, bukan artefak. Miss negasi hanya pada bentuk kolokial terkompresi: <i>gamau, jngn, ngak</i>.</p>
      </div>
    </div>
  )
}

function Costs() {
  return (
    <>
      <div className="card" style={{ marginBottom: 16 }}>
        <h3>Biaya per 1.000 Review (USD)</h3>
        <p className="desc">Harga termeterai guru terarsip. Penghematan uang bergantung granularitas panggilan; penghematan keputusan selalu 88.45%.</p>
        {COSTS.map((c) => <Bar key={c.name} label={c.name} value={c.usd} max={0.08} color={c.name.startsWith('LLM') ? '#5b8def' : 'var(--teal)'} />)}
        <p className="foot">Mode batched ≈ <b>Rp 430</b> vs <b>Rp 1.220</b> per 1.000 review (kurs indikatif Rp16.000/USD). Replikasi guru terukur penuh (gpt-6-luna): LLM-only $0.101 vs cascade $0.061 per 1.000 review.</p>
      </div>
      <div className="kpis">
        <div className="kpi"><div className="lbl">Latensi Student (p50)</div><div className="val">10.3 ms</div><div className="sub">per review, GPU</div><div className="accent" style={{ background: 'var(--teal)' }} /></div>
        <div className="kpi"><div className="lbl">Latensi Panggilan LLM (p50)</div><div className="val">5,219 ms</div><div className="sub">≈ 5.2 detik per panggilan API</div><div className="accent" style={{ background: 'var(--amber)' }} /></div>
        <div className="kpi"><div className="lbl">Token Guru / Review</div><div className="val">266 / 149</div><div className="sub">input / output (gpt-6-luna)</div><div className="accent" style={{ background: '#5b8def' }} /></div>
        <div className="kpi"><div className="lbl">Prompt Sistem</div><div className="val">211 token</div><div className="sub">zero-shot, temperature 0</div><div className="accent" style={{ background: '#9b6dd6' }} /></div>
      </div>
    </>
  )
}

const ASPECT_KW = {
  driver: ['driver', 'supir', 'sopir', 'pengemudi'],
  app: ['aplikasi', 'app', 'error', 'bug', 'lemot', 'loading', 'update'],
  price: ['harga', 'mahal', 'murah', 'tarif', 'promo', 'diskon', 'ongkos', 'biaya', 'semurah'],
  payment: ['bayar', 'pembayaran', 'saldo', 'gopay', 'ovo', 'dana', 'tunai', 'cash', 'qris'],
  cs: ['cs', 'customer service', 'admin', 'respon', 'komplain', 'layanan'],
  safety: ['aman', 'ngebut', 'ugal', 'keselamatan', 'berbahaya', 'takut', 'helm'],
  wait_time: ['lama', 'nunggu', 'menunggu', 'telat', 'nungguin', 'delay'],
  accuracy: ['titik', 'alamat', 'shareloc', 'jemput', 'meleset', 'lokasi', 'maps', 'nyasar', 'muter'],
}
const POS_WORDS = ['bagus', 'baik', 'ramah', 'sopan', 'puas', 'mantap', 'nyaman', 'recommended', 'bersih', 'tepat', 'ringan', 'transparan', 'membantu', 'suka', 'keren', 'lancar', 'enak', 'sempurna', 'profesional', 'memuaskan', 'cepat', 'polite', 'great', 'excellent']
const NEG_WORDS = ['kecewa', 'buruk', 'jelek', 'gagal', 'marah', 'kasar', 'parah', 'mengecewakan', 'disappointed', 'salah', 'beda', 'template', 'susah', 'ribet', 'zonk', 'kapok', 'rude', 'crashing', 'terrible', 'worst', 'kelamaan', 'sejam', 'kepotong', 'takut', 'meleset', 'nyasar']
const NEGATORS = ['nggak', 'ngak', 'gak', 'ga', 'tidak', 'bukan', 'jangan', 'ngga', 'enggak', 'kagak', 'not', 'never']
const SLANG_WORDS = ['banget', 'mulu', 'sih', 'dong', 'nih', 'kok', 'gamau', 'jngn', 'mantap jiwa', 'semurah ini']
const EN_WORDS = ['the', 'was', 'very', 'and', 'with', 'service', 'waited', 'like', 'forever', 'at', 'all', 'i', 'my', 'this', 'really', 'good', 'bad']

function analyzeComment(text, rating) {
  const raw = text.trim()
  const norm = ' ' + raw.toLowerCase().replace(/[^a-zà-ÿ\s]/gi, ' ').replace(/\s+/g, ' ') + ' '
  const clauses = raw.split(/[,.;]|\btapi\b|\btetapi\b|\bnamun\b|\bcuma\b|\bbut\b/i).map(c => c.toLowerCase())
  const hasKw = (clause, kw) => kw.some(k => clause.includes(k))
  const results = []
  for (const [aspect, kws] of Object.entries(ASPECT_KW)) {
    let best = null
    for (const clause of clauses) {
      if (!hasKw(clause, kws)) continue
      const toks = clause.split(/\s+/)
      let pol = null, strength = 0
      toks.forEach((tok, i) => {
        let p = POS_WORDS.includes(tok) ? 'positive' : NEG_WORDS.includes(tok) ? 'negative' : null
        if (p) {
          const negated = toks.slice(Math.max(0, i - 3), i).some(t => NEGATORS.includes(t))
          if (negated) p = p === 'positive' ? 'negative' : 'positive'
          pol = p; strength++
        }
      })
      if (aspect === 'price' && !pol) { if (clause.includes('mahal') || clause.includes('naik')) pol = 'negative'; if (clause.includes('murah') || clause.includes('semurah')) pol = 'positive' }
      if (aspect === 'safety' && clause.includes('aman') && !pol) pol = 'positive'
      const conf = Math.max(0.45, Math.min(0.98, 0.66 + 0.09 * strength + (pol ? 0.12 : -0.04) - (NEGATORS.some(n => clause.includes(' ' + n + ' ') || clause.startsWith(n + ' ')) ? 0.1 : 0)))
      if (!best || conf > best.conf) best = { aspect, pol: pol || 'neutral', conf }
    }
    if (best) results.push(best)
  }
  const feats = []
  if (NEGATORS.some(n => norm.includes(' ' + n + ' '))) feats.push('Negasi')
  if (SLANG_WORDS.some(s => norm.includes(s)) || /\b(gak|nggak|ga)\b/.test(norm)) feats.push('Slang')
  const enCount = norm.split(' ').filter(t => EN_WORDS.includes(t)).length
  if (enCount >= 2) feats.push('Code-switch')
  if (/(\w)\1{2,}/.test(raw.toLowerCase()) || /\b(mulu|terus)\b/.test(norm) && /[a-z]{2,}\d/.test(raw)) feats.push('Noise ejaan')
  const anyNeg = results.some(r => r.pol === 'negative'), anyPos = results.some(r => r.pol === 'positive')
  const sarcasm = rating >= 4 && anyNeg && !anyPos
  if (sarcasm) feats.push('Sarkasme? (rating–teks mismatch)')
  const minConf = results.length ? Math.min(...results.map(r => r.conf)) : 0
  const route = results.length === 0 ? 'human' : sarcasm || minConf < 0.50 ? 'human' : minConf < 0.8 ? 'llm' : 'auto'
  return { results, feats: feats.length ? feats : ['—'], route, minConf }
}

const EXAMPLES = [
  { label: 'Negasi', rating: 1, text: 'Drivernya nggak sopan sama sekali, titik jemputnya juga meleset jauh. Kecewa banget!' },
  { label: 'Positif multi-aspek', rating: 5, text: 'Aplikasinya makin ringan, harga transparan, driver datang cepat. Puas banget pokoknya.' },
  { label: 'Sarkasme ★5', rating: 5, text: 'Mantap jiwa! Nunggu sejam lebih, harga naik dua kali lipat pas hujan. Recommended banget.' },
  { label: 'Code-switch (Inggris)', rating: 2, text: 'The driver was rude and the app kept crashing, waited like forever for nothing.' },
  { label: 'Safety', rating: 1, text: 'Supirnya ngebut banget di jalan tol, sampai takut. Penumpang juga nggak dikasih helm.' },
  { label: 'Pembayaran ganda', rating: 2, text: 'Saldo kepotong dua kali tapi perjalanannya nggak tercatat. Akhirnya bayar lagi pakai tunai.' },
  { label: 'CS template', rating: 1, text: 'Komplain dari kemarin cuma dijawab template sama admin, nggak ada solusi sama sekali.' },
  { label: 'Promo + negasi di app', rating: 4, text: 'Dapet promo 50% hari ini, ongkosnya jadi murah banget. Aplikasinya juga nggak error lagi.' },
  { label: 'Netral ringan', rating: 3, text: 'Perjalanan biasa saja, driver datang sesuai titik jemput. Tidak ada masalah berarti.' },
  { label: 'Tanpa aspek', rating: 1, text: 'Kecewa.' },
  { label: 'Netral murni', rating: 3, text: 'Tadi pesan ojek online dari aplikasi, drivernya datang lalu saya bayar pakai saldo.' },
  { label: 'Campuran: netral + positif', rating: 4, text: 'Harga standar, aplikasinya biasa saja, tapi drivernya ramah banget.' },
]

function Analyze({ onAdd }) {
  const [text, setText] = useState('')
  const [rating, setRating] = useState(0)
  const [out, setOut] = useState(null)
  const run = (t, r) => { if ((t || text).trim()) setOut(analyzeComment(t || text, r !== undefined ? r : rating)) }
  return (
    <div className="grid2" style={{ gridTemplateColumns: '1fr 1.2fr' }}>
      <div className="card">
        <h3>Input Komentar Pengguna</h3>
        <p className="desc">Tulis atau tempel komentar ulasan ride-hailing, lalu kategorikan ke 8 aspek ABSA. Klasifikasi berjalan lokal (simulasi student IndoBERT + gate τ=0.8).</p>
        <label style={{ fontSize: 12.5, fontWeight: 600 }}>Rating bintang (opsional — untuk deteksi mismatch sarkasme)</label>
        <div className="stars" role="radiogroup" aria-label="Rating">
          {[1, 2, 3, 4, 5].map(s => <button key={s} className={rating >= s ? 'on' : ''} onClick={() => setRating(rating === s ? 0 : s)} aria-label={`${s} bintang`}>★</button>)}
          <span style={{ fontSize: 12, color: 'var(--muted)' }}>{rating ? `${rating}/5` : 'belum dipilih'}</span>
        </div>
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows="5" placeholder="Contoh: Drivernya ramah, tapi aplikasinya sering error pas mau bayar…" aria-label="Teks komentar" />
        <button className="btn btn-primary" style={{ width: '100%', marginTop: 10 }} onClick={() => run()}>Kategorikan Komentar</button>
        <h4 style={{ fontSize: 12, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '.6px', margin: '16px 0 8px' }}>Coba contoh</h4>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {EXAMPLES.map((ex, i) => <button key={i} className="exbtn" onClick={() => { setText(ex.text); setRating(ex.rating); run(ex.text, ex.rating) }}><span className="tag neu" style={{ marginBottom: 4 }}>{ex.label} · ★{ex.rating}</span><br />“{ex.text}”</button>)}
        </div>
      </div>
      <div className="card">
        <h3>Hasil Kategorisasi</h3>
        {!out && <p className="desc">Belum ada komentar dianalisis. Hasil akan menampilkan aspek yang terdeteksi, polaritas, confidence per aspek, fitur linguistik, dan keputusan routing cascade-nya.</p>}
        {out && out.results.length === 0 && <p className="desc">Tidak ada aspek yang terdeteksi dari komentar ini — pada sistem nyata, kasus seperti ini diteruskan ke adjudikator manusia.</p>}
        {out && out.results.length > 0 && (
          <>
            <p style={{ fontSize: 13, marginBottom: 6 }}>
              <b>Ringkasan kategori:</b>{' '}
              <span className="tag pos">{out.results.filter(r => r.pol === 'positive').length} positif</span>{' '}
              <span className="tag neg">{out.results.filter(r => r.pol === 'negative').length} negatif</span>{' '}
              <span className="tag neu">{out.results.filter(r => r.pol === 'neutral').length} netral</span>{' '}
              <span className="tag na">{8 - out.results.length} tidak disebut</span>
            </p>
            {out.results.map(r => (
              <div className="res-row" key={r.aspect}>
                <span className="an">{r.aspect}</span>
                <span className={`tag ${POL[r.pol]}`}>{POLNAME[r.pol]}</span>
                <div className="bar-track" style={{ flex: 1 }} title={`Confidence ${r.aspect}: ${r.conf.toFixed(2)}`}><div className="bar-fill" style={{ width: `${r.conf * 100}%`, background: r.conf < 0.8 ? 'var(--amber)' : 'var(--teal)' }} /></div>
                <b style={{ width: 38, textAlign: 'right' }}>{r.conf.toFixed(2)}</b>
              </div>
            ))}
            {Object.keys(ASPECT_KW).filter(a => !out.results.some(r => r.aspect === a)).map(a => (
              <div className="res-row" key={a} style={{ opacity: 0.45 }}>
                <span className="an">{a}</span>
                <span className="tag na">not mentioned</span>
                <div className="bar-track" style={{ flex: 1 }}><div className="bar-fill" style={{ width: '100%', background: '#d3dde5' }} /></div>
                <b style={{ width: 38, textAlign: 'right' }}>—</b>
              </div>
            ))}
            <div className={`route-banner ${out.route}`}>
              {out.route === 'auto' && <>✓ <b>Auto-accept</b> — semua confidence aspek ≥ τ=0.8, prediksi student diterima langsung.</>}
              {out.route === 'llm' && <>→ <b>Eskalasi ke LLM</b> — ada aspek ber-confidence di bawah τ=0.8 ({out.minConf.toFixed(2)}), dieskalasi ke teacher.</>}
              {out.route === 'human' && <>⚖ <b>Review manusia</b> — confidence sangat rendah / ada konflik sinyal, diteruskan ke adjudikator.</>}
            </div>
            <p className="foot">Fitur linguistik terdeteksi: <b>{out.feats.join(', ')}</b>{out.feats.includes('Negasi') && ' — hati-hati: negasi adalah prediktor error terkuat di paper ini (OR 2.30–2.45).'}</p>
            <button className="btn btn-primary" onClick={() => onAdd(text, rating, out)}>+ Masukkan ke Antrean Anotasi</button>
          </>
        )}
      </div>
    </div>
  )
}

const VIEWS = ['overview', 'queue', 'analyze', 'diagnostics', 'costs']
export default function App() {
  const [view, setView] = useState(() => { const h = window.location.hash.replace('#', ''); return VIEWS.includes(h) ? h : 'overview' })
  const [tauIdx, setTauIdx] = useState(2)
  const [items, setItems] = useState(() => INITIAL_QUEUE.map(q => ({ ...q, status: 'pending' })))
  const [selId, setSelId] = useState(null)
  const [query, setQuery] = useState('')
  const [dataset, setDataset] = useState('Gold-250')
  const [toast, setToast] = useState('')
  const [batchAdded, setBatchAdded] = useState(false)

  useEffect(() => {
    const onHash = () => { const h = window.location.hash.replace('#', ''); if (VIEWS.includes(h)) setView(h) }
    window.addEventListener('hashchange', onHash); return () => window.removeEventListener('hashchange', onHash)
  }, [])
  const go = (v) => { window.location.hash = v; setView(v) }
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(''), 3200); return () => clearTimeout(t) }, [toast])

  const sel = items.find(q => q.id === selId) || null
  const act = (id, status) => { setItems(prev => prev.map(q => q.id === id ? { ...q, status } : q)); setToast(`${id}: status → ${STATUS_LBL[status]}`) }
  const override = (id, aspect, val) => {
    setItems(prev => prev.map(q => q.id === id ? { ...q, aspects: q.aspects.map(([a, p]) => a === aspect ? [a, val] : [a, p]), status: 'overridden' } : q))
    setToast(`${id}: aspek ${aspect} di-override → ${POLNAME[val]}`)
  }
  const addBatch = () => {
    if (batchAdded) { setToast('Batch contoh sudah ditambahkan (prototipe)'); return }
    setItems(prev => [...prev, ...EXTRA_BATCH.map(q => ({ ...q, status: 'pending' }))]); setBatchAdded(true); setToast('Batch #129 ditambahkan: 3 review contoh masuk antrean'); go('queue')
  }
  const titles = {
    overview: ['Ringkasan Cascade', 'Human–AI Collaborative Confidence Cascade · ABSA ulasan ride-hailing Indonesia'],
    queue: ['Antrean Anotasi', 'Routing keputusan: student → LLM → manusia'],
    analyze: ['Analisis Komentar', 'Input komentar pengguna → kategorisasi aspek ABSA + routing cascade'],
    diagnostics: ['Diagnostik Linguistik', 'Mengapa anotator dan model sama-sama kesulitan'],
    costs: ['Biaya & Latensi', 'Ekonomi operasi cascade pada skala produksi'],
  }
  const navBtn = (v, ic, lbl, badge) => (
    <button className={view === v ? 'active' : ''} onClick={() => go(v)} aria-current={view === v ? 'page' : undefined}><span className="ic">{ic}</span><span className="lbl">{lbl}</span>{badge && <span className="badge">{badge}</span>}</button>
  )
  return (
    <div className="app">
      <aside className="sidebar">
        <div className="logo"><div className="logo-mark">C</div><div><b>CascadeHub</b><small>ABSA Annotation Console</small></div></div>
        <nav className="nav">
          {navBtn('overview', '▦', 'Ringkasan')}
          {navBtn('queue', '☰', 'Antrean Anotasi', items.filter(q => q.status === 'pending').length)}
          {navBtn('analyze', '✎', 'Analisis Komentar')}
          {navBtn('diagnostics', '◈', 'Diagnostik Linguistik')}
          {navBtn('costs', '◔', 'Biaya & Latensi')}
        </nav>
        <div className="side-foot">
          <div className="proto-note">Prototipe UI/UX — angka headline & per-aspek dari paper JBCS (Tabel 4–5), data antrean adalah contoh.</div>
          <div className="usercard"><div className="avatar">DP</div><div className="uinfo"><b>Dany Pratmanto</b><small>Univ. Bina Sarana Informatika</small></div></div>
        </div>
      </aside>
      <main className="main">
        <div className="topbar">
          <div><h1>{titles[view][0]}</h1><p>{titles[view][1]}</p></div>
          <div className="search"><span aria-hidden="true">⌕</span><input placeholder="Cari review, aspek, ID…" value={query} aria-label="Cari di antrean" onChange={(e) => { setQuery(e.target.value); if (view !== 'queue') go('queue') }} /></div>
          <select className="dataset" value={dataset} aria-label="Pilih dataset" onChange={(e) => { setDataset(e.target.value); setToast(`Dataset aktif: ${e.target.value} (prototipe — angka headline tetap Gold-250)`) }}>
            <option>Gold-250</option><option>Dev-491</option><option>Legacy-500</option>
          </select>
          <button className="btn btn-primary" onClick={addBatch}>+ Batch Baru</button>
        </div>
        <div className="mobilenav">
          {[['overview', 'Ringkasan'], ['queue', 'Antrean'], ['analyze', 'Analisis'], ['diagnostics', 'Diagnostik'], ['costs', 'Biaya']].map(([v, l]) => (
            <button key={v} className={view === v ? 'active' : ''} onClick={() => go(v)}>{l}</button>
          ))}
        </div>
        {view === 'overview' && <Overview tauIdx={tauIdx} setTauIdx={setTauIdx} />}
        {view === 'queue' && <Queue items={items} setItems={setItems} query={query} dataset={dataset} onOpen={setSelId} />}
        {view === 'analyze' && <Analyze onAdd={(text, rating, out) => {
          const nid = 'RV-' + (90510 + items.length)
          setItems(prev => [{ id: nid, text, aspects: out.results.map(r => [r.aspect, r.pol]), conf: out.minConf, route: out.route, feats: out.feats, status: 'pending' }, ...prev])
          setToast(`${nid} ditambahkan ke antrean (routing: ${out.route === 'auto' ? 'Auto-accept' : out.route === 'llm' ? 'Eskalasi LLM' : 'Review manusia'})`)
          go('queue')
        }} />}
        {view === 'diagnostics' && <Diagnostics />}
        {view === 'costs' && <Costs />}
        <p className="foot">CascadeHub — prototipe pendamping paper “Human–AI Collaborative Confidence Cascade for Cost-Effective ABSA on Indonesian Ride-Hailing Reviews” (JBCS, revisi Round 1). Angka performa: Tabel 4–5 paper; bootstrap cluster per-review B=2.000, seed 42. Tautan per halaman: #overview · #queue · #analyze · #diagnostics · #costs.</p>
      </main>
      <Drawer item={sel} onClose={() => setSelId(null)} onAction={act} onOverride={override} />
      {toast && <div className="toast" role="status">{toast}</div>}
    </div>
  )
}
