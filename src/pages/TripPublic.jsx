// src/pages/TripPublic.jsx
// Halaman publik (tanpa login) untuk DRIVER: mengisi pengeluaran selama bertugas
// (BBM, tol, parkir, uang makan, dll). Driver TIDAK melihat uang jalan, data invoice,
// maupun total kwitansi — dokumen link memang tidak memuat data itu.
// Setelah admin mengakhiri link (atau masa berlakunya habis) halaman ini tidak bisa dibuka lagi.
import { useEffect, useRef, useState } from 'react';
import { fmt, formatDateID, todayStr, uid } from '../lib/utils.js';
import { TRIP_CATS, TRIP_CAT_EMOJI } from '../lib/trip.js';
import { getPublicTrip, submitTripEntries } from '../lib/firebase.js';

const newRow = (cat, date) => ({ id: uid(), cat, label: '', amount: '', date: date || todayStr(), note: '' });
const onlyDigits = v => String(v || '').replace(/[^\d]/g, '');

export default function TripPublic({ token }) {
  const [state, setState] = useState('loading'); // loading | ok | notfound | closed | error
  const [link, setLink]   = useState(null);
  const [rows, setRows]   = useState([]);
  const [busy, setBusy]   = useState(false);
  const [msg, setMsg]     = useState(null);
  const [dirty, setDirty] = useState(false);
  const [savedAt, setSavedAt] = useState('');
  const dirtyRef = useRef(false);
  dirtyRef.current = dirty;

  useEffect(() => {
    (async () => {
      try {
        const l = await getPublicTrip(token);
        if (!l) return setState('notfound');
        if (l.closed) return setState('closed');
        if (l.expiresAtMs && Date.now() > l.expiresAtMs) return setState('closed');
        setLink(l);
        const start = l.info?.startDate || todayStr();
        const existing = Array.isArray(l.expenses) ? l.expenses : [];
        setRows(existing.length ? existing.map(e => ({ ...e, amount: String(e.amount || '') })) : [newRow('BBM', start <= todayStr() ? todayStr() : start)]);
        setSavedAt(l.entriesAt || '');
        document.title = 'Pengeluaran Driver';
        setState('ok');
      } catch (e) { console.error(e); setState('error'); }
    })();
  }, [token]);

  useEffect(() => {
    const f = e => { if (dirtyRef.current) { e.preventDefault(); e.returnValue = ''; } };
    window.addEventListener('beforeunload', f);
    return () => window.removeEventListener('beforeunload', f);
  }, []);

  if (state === 'loading')  return <Shell><Center emoji="⏳" text="Memuat..." /></Shell>;
  if (state === 'notfound') return <Shell><Center emoji="🔍" text="Link tidak ditemukan atau sudah dinonaktifkan. Hubungi admin jika perlu link baru." /></Shell>;
  if (state === 'closed')   return <Shell><Center emoji="🔒" text="Link ini sudah berakhir dan tidak bisa dibuka lagi. Terima kasih atas tugasnya." /></Shell>;
  if (state === 'error')    return <Shell><Center emoji="⚠️" text="Gagal memuat. Periksa koneksi internet lalu muat ulang halaman." /></Shell>;

  const info = link.info || {}, co = link.company || {};
  const total = rows.reduce((s, r) => s + (Number(r.amount) || 0), 0);
  const set = (id, patch) => { setRows(l => l.map(r => (r.id === id ? { ...r, ...patch } : r))); setDirty(true); setMsg(null); };
  const add = cat => { setRows(l => [...l, newRow(cat, l[l.length - 1]?.date)]); setDirty(true); setMsg(null); };
  const remove = id => { setRows(l => l.filter(r => r.id !== id)); setDirty(true); setMsg(null); };

  const save = async () => {
    const filled = rows.filter(r => Number(r.amount) > 0);
    if (rows.some(r => !(Number(r.amount) > 0) && (r.note || r.label))) {
      return setMsg({ ok: false, text: 'Ada baris yang belum diisi jumlahnya. Isi jumlah atau hapus barisnya.' });
    }
    setBusy(true); setMsg(null);
    try {
      const res = await submitTripEntries(token, filled);
      setRows(res.entries.length ? res.entries.map(e => ({ ...e, amount: String(e.amount) })) : [newRow('BBM')]);
      setSavedAt(res.entriesAt); setDirty(false);
      setMsg({ ok: true, text: 'Tersimpan. Anda bisa menambah pengeluaran lagi kapan saja selama link masih aktif.' });
    } catch (e) {
      if (/tidak berlaku|kedaluwarsa|tidak ditemukan/i.test(e.message || '')) return setState('closed');
      setMsg({ ok: false, text: 'Gagal menyimpan: ' + (e.message || 'periksa koneksi lalu coba lagi.') });
    }
    setBusy(false);
  };

  const field = 'w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#0f2544]/25 focus:border-[#0f2544]';

  return (
    <Shell>
      <div className="max-w-xl mx-auto px-4 pb-32 pt-5 space-y-4">
        <div className="rounded-2xl p-5 text-white" style={{ background: 'linear-gradient(135deg,#0f2544,#1e4080)' }}>
          <div className="text-xs text-white/60">{co.companyName || 'Dearma Rental Mobil Medan'}</div>
          <h1 className="text-xl font-black mt-0.5" style={{ fontFamily: 'Playfair Display,Georgia,serif' }}>Pengeluaran Selama Tugas</h1>
          <div className="mt-3 text-sm space-y-0.5 text-white/90">
            <div>👤 {info.driverName || '-'}</div>
            {(info.vehicleName || info.plate) && <div>🚗 {[info.vehicleName, info.plate].filter(Boolean).join(' · ')}</div>}
            {info.startDate && <div>📅 {formatDateID(info.startDate)}{info.endDate && info.endDate !== info.startDate ? ` – ${formatDateID(info.endDate)}` : ''}</div>}
            {info.destination && <div>📍 {info.destination}</div>}
          </div>
        </div>

        <p className="text-xs text-slate-500">Catat setiap pengeluaran selama bertugas. Tekan <strong>Simpan</strong> setiap selesai mengisi. Anda hanya mengisi pengeluaran — tidak ada data lain yang tampil di halaman ini.</p>

        <div className="space-y-3">
          {rows.map(r => (
            <div key={r.id} className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 space-y-2.5">
              <div className="flex items-center gap-2">
                <select value={r.cat} onChange={e => set(r.id, { cat: e.target.value })} className={field + ' font-bold flex-1'}>
                  {TRIP_CATS.map(c => <option key={c} value={c}>{TRIP_CAT_EMOJI[c]} {c}</option>)}
                </select>
                <button onClick={() => remove(r.id)} className="text-slate-300 hover:text-red-500 text-lg px-2" aria-label="Hapus baris">🗑</button>
              </div>
              {r.cat === 'Lainnya' && (
                <input value={r.label} onChange={e => set(r.id, { label: e.target.value })} maxLength={40} placeholder="Keterangan (mis. cuci mobil, tambal ban)" className={field} />
              )}
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold text-slate-400">Rp</span>
                <input inputMode="numeric" value={r.amount ? fmt(r.amount) : ''} onChange={e => set(r.id, { amount: onlyDigits(e.target.value) })} placeholder="0" className={field + ' text-right font-bold text-lg'} />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input type="date" value={r.date || ''} onChange={e => set(r.id, { date: e.target.value })} className={field} />
                <input value={r.note} onChange={e => set(r.id, { note: e.target.value })} maxLength={120} placeholder="Catatan (opsional)" className={field} />
              </div>
            </div>
          ))}
        </div>

        <div>
          <div className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">Tambah kolom</div>
          <div className="flex flex-wrap gap-2">
            {TRIP_CATS.map(c => (
              <button key={c} onClick={() => add(c)} className="px-3.5 py-2 rounded-full border-2 border-[#0f2544]/20 text-[#0f2544] text-sm font-bold hover:bg-[#0f2544] hover:text-white transition">
                ＋ {TRIP_CAT_EMOJI[c]} {c}
              </button>
            ))}
          </div>
        </div>

        {msg && <p className={`text-sm rounded-xl px-4 py-3 ${msg.ok ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-600'}`}>{msg.ok ? '✅ ' : '⚠️ '}{msg.text}</p>}
        {savedAt && !msg && <p className="text-xs text-slate-400 text-center">Terakhir disimpan: {new Date(savedAt).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })}</p>}
      </div>

      <div className="fixed bottom-0 inset-x-0 bg-white border-t border-slate-200 px-4 py-3 shadow-[0_-4px_16px_rgba(0,0,0,0.06)]">
        <div className="max-w-xl mx-auto flex items-center gap-3">
          <div className="flex-1">
            <div className="text-[10px] uppercase font-bold text-slate-400">Total pengeluaran Anda</div>
            <div className="font-black text-[#0f2544] text-lg">Rp {fmt(total)}</div>
          </div>
          <button onClick={save} disabled={busy || !dirty}
            className="bg-[#d4a017] hover:bg-[#b8870f] disabled:opacity-40 text-white font-black px-7 py-3 rounded-xl text-sm transition">
            {busy ? 'Menyimpan...' : dirty ? '💾 Simpan' : 'Tersimpan'}
          </button>
        </div>
      </div>
    </Shell>
  );
}

const Shell = ({ children }) => (
  <div className="min-h-screen bg-slate-50" style={{ fontFamily: 'Plus Jakarta Sans,Segoe UI,system-ui,sans-serif' }}>{children}</div>
);
const Center = ({ emoji, text }) => (
  <div className="min-h-screen flex flex-col items-center justify-center gap-3 p-8 text-center">
    <div className="text-5xl">{emoji}</div><p className="text-slate-500 text-sm max-w-xs">{text}</p>
  </div>
);
