// src/pages/PublicInvoice.jsx
// Halaman publik untuk customer: lihat invoice, ubah diskon, pajak & keterangan, kirim usulan.
import { useEffect, useRef, useState } from 'react';
import { fmt, formatDateID, calcTotals } from '../lib/utils.js';
import { getPublicShare, submitProposal } from '../lib/firebase.js';
import { renderKwitansiCanvas, downloadKwitansiPdf } from '../lib/kwitansiPdf.js';
import { sortedPayments, paymentKwitansiInvoice, paidTotal, outstanding, fmtDT } from '../lib/rental.js';

const inputCls = 'w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm text-right focus:outline-none focus:ring-2 focus:ring-[#0f2544]/25 focus:border-[#0f2544]';

export default function PublicInvoice({ token }) {
  const [share, setShare]   = useState(null);
  const [state, setState]   = useState('loading'); // loading | ok | notfound | error
  const [diskon, setDiskon] = useState('');
  const [pajak, setPajak]   = useState('');
  const [text, setText]     = useState({ items: [], notes: '', kwNote: '' });
  const [sending, setSending] = useState(false);
  const [msg, setMsg]       = useState('');

  const load = async () => {
    try {
      const s = await getPublicShare(token);
      if (!s) return setState('notfound');
      if (s.closed) return setState('closed');
      setShare(s);
      const base = s.proposal && s.proposal.status === 'pending' ? { d: s.proposal.diskon, p: s.proposal.pajak }
                 : { d: s.invoice.diskon, p: s.invoice.ppnAmount };
      setDiskon(String(base.d || 0)); setPajak(String(base.p || 0));
      const t = s.proposal?.status === 'pending' ? s.proposal : {};
      setText({
        items: s.invoice.items.map((it, i) => t.items?.[i] ?? it.description),
        notes: t.notes ?? s.invoice.notes ?? '',
        kwNote: t.kwNote ?? s.invoice.kwNote ?? '',
      });
      document.title = `Invoice ${s.invoice.invoiceNo}`;
      setState('ok');
    } catch (e) { console.error(e); setState('error'); }
  };
  useEffect(() => { load(); }, [token]);

  if (state === 'loading') return <Shell><div className="text-center text-slate-400 py-20">Memuat invoice...</div></Shell>;
  if (state === 'notfound') return <Shell><div className="text-center py-20"><div className="text-4xl mb-2">🔍</div><p className="text-slate-500">Link invoice tidak ditemukan atau sudah dihapus.</p></div></Shell>;
  if (state === 'closed') return <Shell><div className="text-center py-20 px-4"><div className="text-4xl mb-2">🔒</div><p className="font-bold text-[#0f2544] mb-1">Link ini sudah tidak berlaku</p><p className="text-slate-500 text-sm">Perubahan pada invoice sudah dikonfirmasi. Silakan hubungi kami untuk mendapatkan invoice terbaru.</p></div></Shell>;
  if (state === 'error') return <Shell><div className="text-center py-20"><div className="text-4xl mb-2">⚠️</div><p className="text-slate-500">Gagal memuat invoice. Coba muat ulang halaman.</p></div></Shell>;

  const inv = share.invoice, co = share.company || {};
  const paid = !!share.paid;
  const cur = calcTotals({ subtotal: inv.subtotal, diskon: inv.diskon, pajak: inv.ppnAmount, panjar: inv.panjar, minus: !!inv.taxMinus });
  const sim = calcTotals({ subtotal: inv.subtotal, diskon, pajak, panjar: inv.panjar });
  const diskonOver = (Number(diskon) || 0) > inv.subtotal;
  const moneyChanged = !paid && ((Number(diskon) || 0) !== (inv.diskon || 0) || (Number(pajak) || 0) !== (inv.ppnAmount || 0));
  const textChanged = inv.items.some((it, i) => (text.items[i] ?? '').trim() !== it.description.trim())
    || text.notes.trim() !== (inv.notes || '').trim() || text.kwNote.trim() !== (inv.kwNote || '').trim();
  const changed = moneyChanged || textChanged;
  const view = moneyChanged ? sim : cur;
  const pr = share.proposal;

  const send = async () => {
    if (diskonOver) return setMsg('Diskon tidak boleh melebihi subtotal.');
    if ((Number(diskon) || 0) < 0 || (Number(pajak) || 0) < 0) return setMsg('Nilai tidak boleh negatif.');
    if (text.items.some(d => !d.trim())) return setMsg('Keterangan item tidak boleh kosong.');
    setSending(true); setMsg('');
    try {
      await submitProposal(token, { ...text,
        diskon: moneyChanged ? diskon : inv.diskon || 0, pajak: moneyChanged ? pajak : inv.ppnAmount || 0 });
      await load();
      setMsg('✅ Usulan berhasil dikirim. Mohon tunggu konfirmasi dari kami.');
    } catch (e) { console.error(e); setMsg('Gagal mengirim: ' + e.message); }
    setSending(false);
  };

  return (
    <Shell>
      <div className="bg-white rounded-3xl shadow-xl border border-slate-100 overflow-hidden">
        {/* Kop */}
        <div className="p-5 sm:p-6 border-b border-slate-100 flex items-start justify-between gap-4">
          <div>
            <div className="font-black text-[#0f2544] text-lg" style={{ fontFamily: 'Playfair Display,Georgia,serif' }}>{co.companyName || 'Invoice'}</div>
            <div className="text-xs text-slate-400">{[co.address, co.phone].filter(Boolean).join(' · ')}</div>
          </div>
          <div className="text-right">
            <div className="font-black text-2xl text-[#0f2544]" style={{ fontFamily: 'Playfair Display,Georgia,serif' }}>INVOICE</div>
            <div className="font-mono text-xs text-slate-500">{inv.invoiceNo}</div>
            <div className="text-xs text-slate-500">{formatDateID(inv.date)}</div>
          </div>
        </div>

        <div className="p-5 sm:p-6 grid sm:grid-cols-2 gap-3">
          <div className="p-3.5 bg-blue-50 rounded-xl">
            <div className="text-xs text-slate-400 mb-0.5">Kepada Yth.</div>
            <div className="font-bold text-[#0f2544]">{inv.customerName}</div>
          </div>
          {inv.dueDate && (
            <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-xl">
              <div className="text-xs text-amber-600 font-bold mb-0.5">⏰ Jatuh Tempo</div>
              <div className="font-bold text-amber-700">{formatDateID(inv.dueDate)}</div>
            </div>
          )}
        </div>

        {/* Item (hanya baca) */}
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-slate-400 uppercase tracking-wider border-y bg-slate-50/60">
                <th className="px-4 py-3 font-bold w-8">No</th>
                <th className="px-4 py-3 font-bold">Keterangan</th>
                <th className="px-4 py-3 font-bold text-center">Qty</th>
                <th className="px-4 py-3 font-bold text-right">Harga</th>
                <th className="px-4 py-3 font-bold text-right">Jumlah</th>
              </tr>
            </thead>
            <tbody>
              {inv.items.map((it, i) => (
                <tr key={i} className="border-b border-slate-50">
                  <td className="px-4 py-3 text-slate-400">{i + 1}</td>
                  <td className="px-4 py-3">{it.description}</td>
                  <td className="px-4 py-3 text-center">{it.qty}</td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">Rp {fmt(it.price)}</td>
                  <td className="px-4 py-3 text-right font-bold whitespace-nowrap">Rp {fmt(it.qty * it.price)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {inv.notes && <div className="px-5 sm:px-6 pt-4 text-xs text-slate-500 italic">📝 {inv.notes}</div>}

        {/* Form usulan + hasil sementara */}
        <div className="p-4 sm:p-6 flex flex-col gap-5">
          <div className="space-y-3">
            <div className="font-bold text-[#0f2544]">{paid ? 'Ubah Keterangan' : 'Ubah Diskon, Pajak & Keterangan'}</div>
            {paid && <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 text-sm text-emerald-700 font-semibold">✅ Invoice ini sudah dibayar lunas. Hanya keterangan yang dapat diubah.</div>}
            <p className="text-xs text-slate-400">Perubahan baru berlaku setelah kami setujui.</p>
            {!paid && (
              <>
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">🏷️ Diskon (Rp)</label>
                  <input type="number" min="0" inputMode="numeric" value={diskon} onChange={e => setDiskon(e.target.value)} className={inputCls} />
                  {diskonOver && <div className="text-xs text-red-500 mt-1">Melebihi subtotal (Rp {fmt(inv.subtotal)}).</div>}
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">🧾 Pajak (Rp) — mengurangi total</label>
                  <input type="number" min="0" inputMode="numeric" value={pajak} onChange={e => setPajak(e.target.value)} className={inputCls} />
                </div>
              </>
            )}
            {text.items.map((d, i) => (
              <TextField key={i} label={`Keterangan item ${i + 1}`} value={d}
                onChange={v => setText(t => ({ ...t, items: t.items.map((x, j) => j === i ? v : x) }))} />
            ))}
            <TextField label="Keterangan / catatan invoice" value={text.notes} onChange={v => setText(t => ({ ...t, notes: v }))} />
            <TextField label="Keterangan kwitansi" value={text.kwNote} onChange={v => setText(t => ({ ...t, kwNote: v }))} />
                <button onClick={send} disabled={sending || diskonOver || !changed}
                  className="w-full bg-[#0f2544] hover:bg-[#1a3a6b] disabled:opacity-40 text-white font-bold py-3 rounded-xl transition">
                  {sending ? 'Mengirim...' : '📨 Kirim Usulan'}
                </button>
                {!changed && <div className="text-xs text-slate-400">Ubah salah satu isian untuk dapat mengirim.</div>}
                {msg && <div className={`text-sm font-semibold ${msg.startsWith('✅') ? 'text-emerald-600' : 'text-red-500'}`}>{msg}</div>}
                {pr && (
                  <div className={`text-xs rounded-xl p-3 border ${pr.status === 'pending' ? 'bg-amber-50 border-amber-200 text-amber-700'
                    : pr.status === 'applied' ? 'bg-emerald-50 border-emerald-200 text-emerald-700' : 'bg-slate-50 border-slate-200 text-slate-500'}`}>
                    {pr.status === 'pending' && '⏳ Usulan terakhir menunggu konfirmasi.'}
                    {pr.status === 'applied' && '✅ Usulan Anda sudah diterapkan pada invoice di atas.'}
                    {pr.status === 'rejected' && '❌ Usulan terakhir tidak disetujui. Anda dapat mengirim usulan baru.'}
                  </div>
                )}
          </div>

          <div className="bg-slate-50 rounded-2xl p-4 text-sm space-y-2 self-start">
            <div className="text-xs font-bold text-slate-400 uppercase tracking-wider">{paid ? 'Rincian' : 'Hasil Sementara'}</div>
            <Row l="Subtotal" v={`Rp ${fmt(inv.subtotal)}`} />
            {(view.diskonAmt) > 0 && <Row l="🏷️ Diskon" v={`- Rp ${fmt(view.diskonAmt)}`} cls="text-red-500" />}
            {(view.pajak) > 0 && <Row l="Pajak" v={`- Rp ${fmt(view.pajak)}`} cls="text-red-500" />}
            <Row l="TOTAL" v={`Rp ${fmt(view.total)}`} cls="font-black text-[#0f2544] text-base pt-2 border-t-2 border-[#0f2544]" />
            {inv.panjar > 0 && (
              <>
                <Row l="💰 Panjar / DP" v={`- Rp ${fmt(view.panjarAmt)}`} cls="text-amber-600" />
                <Row l="SISA BAYAR" v={`Rp ${fmt(view.sisa)}`} cls="font-black text-emerald-600 text-base pt-2 border-t-2 border-emerald-500" />
              </>
            )}
            {!paid && changed && <div className="text-[11px] text-slate-400 pt-1">Angka di atas masih sementara dan belum final.</div>}
          </div>
        </div>

        {(co.bankName || co.bankAccount) && (
          <div className="px-5 sm:px-6 pb-6 text-sm text-slate-600 flex flex-wrap gap-4">
            {co.bankName && <span>🏦 {co.bankName}</span>}
            {co.bankAccount && <span className="font-mono font-bold">{co.bankAccount}</span>}
            {co.ownerName && <span className="text-slate-400">a/n {co.ownerName}</span>}
          </div>
        )}
      </div>

      {/* Detail sewa */}
      {inv.rental && (
        <div className="mt-5 bg-white rounded-3xl shadow-xl border border-slate-100 p-5 sm:p-6 text-sm">
          <div className="font-black text-[#0f2544] text-lg mb-2" style={{ fontFamily: 'Playfair Display,Georgia,serif' }}>🚗 Detail Sewa</div>
          <div className="grid sm:grid-cols-2 gap-x-6 gap-y-1 text-slate-600">
            <div><span className="text-slate-400">Kendaraan:</span> <strong>{inv.rental.vehicleName}{inv.rental.plate ? ` (${inv.rental.plate})` : ''}</strong></div>
            <div><span className="text-slate-400">Durasi:</span> <strong>{inv.rental.days || '-'} hari</strong>{inv.rental.withDriver ? ' · dengan sopir' : ''}</div>
            <div><span className="text-slate-400">Ambil:</span> <strong>{fmtDT(inv.rental.pickupAt)}</strong></div>
            <div><span className="text-slate-400">Kembali:</span> <strong>{fmtDT(inv.rental.returnAt)}</strong></div>
            {inv.rental.destination && <div className="sm:col-span-2"><span className="text-slate-400">Tujuan:</span> <strong>{inv.rental.destination}</strong></div>}
          </div>
        </div>
      )}

      {/* Riwayat pembayaran bertahap */}
      {(inv.payments || []).length > 0 && (
        <div className="mt-5 bg-white rounded-3xl shadow-xl border border-slate-100 p-5 sm:p-6 text-sm">
          <div className="font-black text-[#0f2544] text-lg mb-3" style={{ fontFamily: 'Playfair Display,Georgia,serif' }}>💳 Riwayat Pembayaran</div>
          <div className="divide-y divide-slate-100">
            {inv.panjar > 0 && <div className="flex justify-between py-2"><span className="text-slate-600">Panjar / DP</span><strong className="text-amber-600">Rp {fmt(inv.panjar)}</strong></div>}
            {sortedPayments(inv).map((p, i) => (
              <div key={p.id} className="flex justify-between py-2">
                <span className="text-slate-600">Pembayaran ke-{i + 1} · {formatDateID(p.date)} <span className="text-xs text-slate-400">{p.method}</span></span>
                <strong className="text-emerald-600">Rp {fmt(p.amount)}</strong>
              </div>
            ))}
          </div>
          <div className="flex justify-between pt-3 mt-1 border-t-2 border-slate-200 font-black">
            <span>{outstanding(inv) > 0 ? 'Sisa tagihan' : 'Lunas'}</span>
            <span className={outstanding(inv) > 0 ? 'text-amber-600' : 'text-emerald-600'}>Rp {fmt(outstanding(inv))}</span>
          </div>
        </div>
      )}

      {/* QRIS */}
      {co.qris && !paid && (
        <div className="mt-5 bg-white rounded-3xl shadow-xl border border-slate-100 p-5 sm:p-6 text-center">
          <div className="font-black text-[#0f2544] mb-2">📲 Bayar via QRIS</div>
          <img src={co.qris} alt="QRIS" className="mx-auto w-48 h-48 object-contain border border-slate-200 rounded-xl" />
          <p className="text-xs text-slate-400 mt-2">Pindai dengan aplikasi bank / e-wallet Anda.</p>
        </div>
      )}

      {/* Kwitansi: satu per pembayaran bila dibayar bertahap, atau satu kwitansi pelunasan */}
      {(inv.payments || []).length > 0
        ? sortedPayments(inv).map((p, i) => (
            <KwitansiSection key={p.id} inv={paymentKwitansiInvoice(inv, p)} co={co} paid paidDate={p.date}
              title={`🧾 Kwitansi Pembayaran ke-${i + 1}`} sub={`${formatDateID(p.date)} · Rp ${fmt(p.amount)}`} suffix={`Pembayaran ${i + 1}`} />
          ))
        : <KwitansiSection inv={inv} co={co} paid={paid} paidDate={inv.paidDate || (share.updatedAt || '').slice(0, 10) || inv.date} />}
    </Shell>
  );
}

// ─── Kwitansi: tampil & bisa diunduh setelah invoice lunas ──────────────────
function KwitansiSection({ inv, co, paid, paidDate, title = '🧾 Kwitansi', sub = '', suffix = '' }) {
  const canvasRef = useRef(null);
  const [img, setImg]     = useState('');
  const [state, setState] = useState(paid ? 'loading' : 'unpaid'); // loading | ok | error | unpaid
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!paid) return;
    let dead = false;
    setState('loading');
    (async () => {
      try {
        const kwInvoice = { ...inv, paidDate };
        const kwSettings = { ...co };
        const canvas = await renderKwitansiCanvas(kwInvoice, kwSettings);
        if (dead) return;
        canvasRef.current = canvas;
        setImg(canvas.toDataURL('image/png'));
        setState('ok');
      } catch (e) { console.error(e); if (!dead) setState('error'); }
    })();
    return () => { dead = true; };
  }, [paid, paidDate, inv.invoiceNo]);

  const download = async () => {
    if (!canvasRef.current) return;
    setSaving(true);
    try { await downloadKwitansiPdf(canvasRef.current, inv, suffix); }
    catch (e) { console.error(e); alert('Gagal membuat PDF: ' + e.message); }
    setSaving(false);
  };

  return (
    <div className="mt-5 bg-white rounded-3xl shadow-xl border border-slate-100 overflow-hidden">
      <div className="p-5 sm:p-6 flex flex-wrap items-center justify-between gap-3 border-b border-slate-100">
        <div>
          <div className="font-black text-[#0f2544] text-lg" style={{ fontFamily: 'Playfair Display,Georgia,serif' }}>{title}</div>
          <div className="text-xs text-slate-400">{sub ? `${sub} · ` : ''}Bukti pembayaran untuk invoice {inv.invoiceNo}</div>
        </div>
        {state === 'ok' && (
          <button onClick={download} disabled={saving}
            className="bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold px-5 py-2.5 rounded-xl transition text-sm">
            {saving ? 'Menyiapkan PDF...' : '⬇️ Download Kwitansi (PDF)'}
          </button>
        )}
      </div>

      <div className="p-4 sm:p-6">
        {state === 'unpaid' && (
          <div className="text-center py-8 text-sm text-slate-500">
            <div className="text-3xl mb-2">⏳</div>
            Kwitansi akan muncul di sini dan bisa diunduh setelah pembayaran dinyatakan lunas.
          </div>
        )}
        {state === 'loading' && <div className="text-center py-10 text-slate-400 text-sm">Menyiapkan kwitansi...</div>}
        {state === 'error' && <div className="text-center py-8 text-sm text-red-500">Kwitansi gagal ditampilkan. Coba muat ulang halaman.</div>}
        {state === 'ok' && (
          <img src={img} alt={`Kwitansi ${inv.invoiceNo}`} className="w-full h-auto rounded-xl border border-slate-200 shadow-sm" />
        )}
      </div>
    </div>
  );
}

// Kotak keterangan: lebar penuh, huruf 16px (HP tidak auto-zoom), tinggi mengikuti isi.
function TextField({ label, value, onChange }) {
  const ref = useRef(null);
  useEffect(() => {
    const fit = () => {
      const el = ref.current;
      if (!el) return;
      el.style.height = 'auto';
      el.style.height = `${el.scrollHeight + 4}px`;
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [value]);
  return (
    <label className="block">
      <span className="flex justify-between gap-3 text-sm font-bold text-slate-600 mb-1.5">
        {label}<span className="text-xs font-normal text-slate-400">{value.length}/500</span>
      </span>
      <textarea ref={ref} rows={3} maxLength={500} value={value} onChange={e => onChange(e.target.value)} placeholder="Ketik keterangan di sini..."
        className="block w-full min-h-[104px] resize-y border-2 border-slate-200 rounded-xl px-4 py-3 text-base leading-relaxed text-left bg-white focus:outline-none focus:ring-4 focus:ring-[#0f2544]/15 focus:border-[#0f2544]" />
    </label>
  );
}

const Row = ({ l, v, cls = '' }) => (
  <div className={`flex justify-between gap-3 ${cls}`}><span>{l}</span><span className="font-bold">{v}</span></div>
);

const Shell = ({ children }) => (
  <div className="min-h-screen bg-slate-100 p-3 sm:p-8" style={{ fontFamily: 'Plus Jakarta Sans,Segoe UI,system-ui,sans-serif' }}>
    <div className="max-w-3xl mx-auto">{children}</div>
  </div>
);
