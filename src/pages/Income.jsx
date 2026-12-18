// src/pages/Income.jsx — Income bersih per invoice / kwitansi
// Admin memilih invoice, mencatat pengeluaran selama periode sewa, dan menautkan surat jalan
// driver (input pengeluaran driver ikut dihitung). Laba bersih = total invoice − semua pengeluaran.
import { useState } from 'react';
import { Card, Input, Select, Btn, Icons } from '../components/UI.jsx';
import { fmt, formatDateID, todayStr, uid } from '../lib/utils.js';
import { paidTotal } from '../lib/rental.js';
import { TRIP_CAT_EMOJI, ADMIN_EXPENSE_PRESETS, incomeCalc, driverTotal, num } from '../lib/trip.js';
import { addTo, updateIn, removeFrom, pullTripEntries } from '../lib/firebase.js';

const blank = inv => ({
  invoiceId: inv.id, invoiceNo: inv.invoiceNo || '', customerName: inv.customerName || '',
  sheetIds: [], expenses: [], costBasis: 'realisasi', note: '',
});

export default function Income({ incomes, setIncomes, invoices, sheets, setSheets, setPage }) {
  const [month, setMonth]   = useState(todayStr().slice(0, 7));
  const [draft, setDraft]   = useState(null);   // null = tampilan daftar
  const [saving, setSaving] = useState(false);
  const [q, setQ]           = useState('');
  const [busy, setBusy]     = useState('');

  const invOf = id => invoices.find(i => i.id === id);

  // ── Daftar ──
  const rows = incomes
    .map(inc => ({ inc, inv: invOf(inc.invoiceId) }))
    .map(r => ({ ...r, c: incomeCalc(r.inc, r.inv, sheets) }))
    .filter(r => (r.inv?.date || r.inc.createdAt || '').startsWith(month))
    .sort((a, b) => (b.inv?.date || '').localeCompare(a.inv?.date || ''));
  const sum = rows.reduce((s, r) => ({ rev: s.rev + r.c.revenue, cost: s.cost + r.c.totalCost, net: s.net + r.c.net }), { rev: 0, cost: 0, net: 0 });

  // ── Pilih invoice untuk dibuatkan income ──
  const term = q.trim().toLowerCase();
  const candidates = invoices
    .filter(i => !incomes.some(x => x.invoiceId === i.id))
    .filter(i => !term || `${i.invoiceNo} ${i.customerName}`.toLowerCase().includes(term))
    .sort((a, b) => (b.date || '').localeCompare(a.date || '')).slice(0, 15);

  const startNew = inv => setDraft({ ...blank(inv), sheetIds: sheets.filter(s => s.invoiceId === inv.id).map(s => s.id) });
  const edit = inc => setDraft({ ...inc, expenses: (inc.expenses || []).map(e => ({ ...e })) });

  const refreshDriver = async () => {
    setBusy('pull');
    try {
      const patched = await pullTripEntries(sheets.filter(s => s.linkToken && !s.linkClosed));
      if (patched.length) setSheets(l => l.map(s => { const p = patched.find(x => x.id === s.id); return p ? { ...s, ...p.patch } : s; }));
      else alert('Tidak ada input driver yang lebih baru.');
    } catch (e) { alert('Gagal memuat: ' + e.message); }
    setBusy('');
  };

  const save = async () => {
    setSaving(true);
    const data = {
      invoiceId: draft.invoiceId, invoiceNo: draft.invoiceNo, customerName: draft.customerName,
      sheetIds: draft.sheetIds, costBasis: draft.costBasis, note: draft.note || '',
      expenses: draft.expenses.filter(e => num(e.amount) > 0).map(e => ({ ...e, amount: num(e.amount) })),
    };
    try {
      if (draft.id) { await updateIn('incomes', draft.id, data); setIncomes(l => l.map(x => (x.id === draft.id ? { ...x, ...data } : x))); }
      else { const a = await addTo('incomes', data); setIncomes(l => [a, ...l]); }
      setDraft(null);
    } catch (e) { alert('Gagal menyimpan: ' + e.message); }
    setSaving(false);
  };

  const del = async inc => {
    if (!confirm(`Hapus perhitungan income untuk ${inc.invoiceNo}? (Invoice & surat jalan tidak terhapus.)`)) return;
    try { await removeFrom('incomes', inc.id); setIncomes(l => l.filter(x => x.id !== inc.id)); }
    catch (e) { alert('Gagal menghapus: ' + e.message); }
  };

  if (draft) return <Editor draft={draft} setDraft={setDraft} inv={invOf(draft.invoiceId)} sheets={sheets}
    saving={saving} save={save} busy={busy} refreshDriver={refreshDriver} onBack={() => setDraft(null)} setPage={setPage} />;

  return (
    <div className="p-4 sm:p-6 space-y-4">
      <div>
        <h1 className="text-2xl font-black text-[#0f2544]" style={{ fontFamily: 'Playfair Display,Georgia,serif' }}>Income Bersih</h1>
        <p className="text-slate-400 text-sm">Laba bersih per invoice / kwitansi, setelah pengeluaran admin dan input driver.</p>
      </div>

      <div className="grid sm:grid-cols-3 gap-3">
        <Card className="p-4"><div className="text-xs text-slate-400 font-bold uppercase">Pendapatan</div><div className="text-xl font-black text-emerald-600">Rp {fmt(sum.rev)}</div></Card>
        <Card className="p-4"><div className="text-xs text-slate-400 font-bold uppercase">Total Pengeluaran</div><div className="text-xl font-black text-red-500">Rp {fmt(sum.cost)}</div></Card>
        <Card className="p-4"><div className="text-xs text-slate-400 font-bold uppercase">Income Bersih</div><div className={`text-xl font-black ${sum.net >= 0 ? 'text-[#0f2544]' : 'text-red-600'}`}>Rp {fmt(sum.net)}</div></Card>
      </div>

      <div className="flex flex-wrap gap-3 items-end">
        <div className="w-44"><Input label="Bulan (tanggal invoice)" type="month" value={month} onChange={e => setMonth(e.target.value)} /></div>
      </div>

      <Card>
        {rows.length === 0 ? <div className="p-10 text-center text-slate-400 text-sm">Belum ada perhitungan income pada bulan ini. Pilih invoice di bawah untuk memulai.</div> : (
          <div className="overflow-x-auto"><table className="w-full text-sm">
            <thead><tr className="text-left text-xs text-slate-400 uppercase tracking-wider border-b bg-slate-50/50">
              <th className="px-5 py-3">Invoice</th><th className="px-5 py-3 text-right">Pendapatan</th><th className="px-5 py-3 text-right">Peng. Admin</th>
              <th className="px-5 py-3 text-right">Biaya Driver</th><th className="px-5 py-3 text-right">Income Bersih</th><th className="px-5 py-3"></th></tr></thead>
            <tbody>{rows.map(({ inc, inv, c }) => (
              <tr key={inc.id} className="border-b border-slate-50 hover:bg-slate-50 cursor-pointer" onClick={() => edit(inc)}>
                <td className="px-5 py-3"><div className="font-mono text-xs text-slate-600">{inc.invoiceNo}</div><div className="font-semibold">{inc.customerName}</div>
                  {!inv && <div className="text-[10px] text-red-500">Invoice sudah dihapus</div>}</td>
                <td className="px-5 py-3 text-right text-emerald-600 font-bold">Rp {fmt(c.revenue)}</td>
                <td className="px-5 py-3 text-right text-red-500">Rp {fmt(c.adminSum)}</td>
                <td className="px-5 py-3 text-right text-red-500">Rp {fmt(c.tripCost)}</td>
                <td className={`px-5 py-3 text-right font-black ${c.net >= 0 ? 'text-[#0f2544]' : 'text-red-600'}`}>Rp {fmt(c.net)}</td>
                <td className="px-5 py-3" onClick={e => e.stopPropagation()}><div className="flex gap-1 justify-end">
                  <button onClick={() => edit(inc)} className="p-1.5 text-slate-400 hover:text-[#0f2544] hover:bg-slate-100 rounded-lg">{Icons.edit}</button>
                  <button onClick={() => del(inc)} className="p-1.5 text-slate-400 hover:text-red-500 hover:bg-red-50 rounded-lg">{Icons.trash}</button></div></td>
              </tr>))}</tbody>
          </table></div>
        )}
      </Card>

      <Card className="p-4 sm:p-5 space-y-3">
        <div className="font-bold text-[#0f2544] text-sm">➕ Hitung income untuk invoice / kwitansi</div>
        <Input label="Cari invoice" value={q} onChange={e => setQ(e.target.value)} placeholder="No. invoice atau nama customer..." />
        {candidates.length === 0 ? <p className="text-xs text-slate-400">Tidak ada invoice yang belum dihitung.</p> : (
          <div className="divide-y divide-slate-50 border border-slate-100 rounded-xl overflow-hidden">
            {candidates.map(i => (
              <button key={i.id} onClick={() => startNew(i)} className="w-full text-left px-4 py-3 hover:bg-slate-50 flex items-center gap-3">
                <div className="flex-1 min-w-0"><div className="font-mono text-xs text-slate-500">{i.invoiceNo} · {formatDateID(i.date)}</div><div className="font-semibold text-sm truncate">{i.customerName}</div></div>
                <div className="text-right"><div className="font-bold text-sm">Rp {fmt(i.total)}</div><div className="text-[10px] text-slate-400">{i.paidDate ? '✅ lunas' : `diterima Rp ${fmt(paidTotal(i))}`}</div></div>
              </button>))}
          </div>
        )}
        {sheets.length === 0 && <p className="text-xs text-slate-400">Belum ada surat jalan driver. <button className="font-bold text-[#0f2544] hover:underline" onClick={() => setPage('trip-sheets')}>Buat surat jalan →</button></p>}
      </Card>
    </div>
  );
}

// ─── Editor satu income ───────────────────────────────────────────────────
function Editor({ draft, setDraft, inv, sheets, saving, save, busy, refreshDriver, onBack, setPage }) {
  const c = incomeCalc(draft, inv, sheets);
  const set = patch => setDraft(d => ({ ...d, ...patch }));
  const setExp = (id, patch) => set({ expenses: draft.expenses.map(e => (e.id === id ? { ...e, ...patch } : e)) });
  const addExp = (label = '') => set({ expenses: [...draft.expenses, { id: uid(), label, amount: '', note: '' }] });
  const toggleSheet = id => set({ sheetIds: draft.sheetIds.includes(id) ? draft.sheetIds.filter(x => x !== id) : [...draft.sheetIds, id] });

  const related = sheets.filter(s => s.invoiceId === draft.invoiceId || draft.sheetIds.includes(s.id));
  const others = sheets.filter(s => !related.some(r => r.id === s.id));

  return (
    <div className="p-4 sm:p-6 space-y-4 max-w-4xl">
      <button onClick={onBack} className="flex items-center gap-1.5 text-sm font-bold text-[#0f2544] hover:underline">{Icons.back} Kembali</button>
      <Card className="p-5">
        <div className="flex flex-wrap items-start gap-3">
          <div className="flex-1 min-w-[12rem]">
            <div className="font-mono text-xs text-slate-400">{draft.invoiceNo}{inv?.date ? ` · ${formatDateID(inv.date)}` : ''}</div>
            <div className="text-xl font-black text-[#0f2544]" style={{ fontFamily: 'Playfair Display,Georgia,serif' }}>{draft.customerName}</div>
            {inv?.rental?.vehicleName && <div className="text-xs text-slate-500 mt-0.5">🚗 {inv.rental.vehicleName} {inv.rental.plate ? `(${inv.rental.plate})` : ''}</div>}
            {!inv && <div className="text-xs text-red-500 mt-1">Invoice asli tidak ditemukan (mungkin dihapus) — pendapatan dihitung Rp 0.</div>}
          </div>
          <div className="text-right"><div className="text-[10px] text-slate-400 uppercase font-bold">Total Invoice</div><div className="text-xl font-black text-emerald-600">Rp {fmt(c.revenue)}</div>
            {inv && <div className="text-[10px] text-slate-400">{inv.paidDate ? '✅ lunas' : `baru diterima Rp ${fmt(paidTotal(inv))}`}</div>}</div>
        </div>
      </Card>

      {/* Pengeluaran admin */}
      <Card className="p-5 space-y-3">
        <div className="font-bold text-[#0f2544] text-sm">🧰 Pengeluaran admin selama periode ini</div>
        {draft.expenses.length === 0 && <p className="text-xs text-slate-400">Belum ada. Tambah dari pilihan cepat di bawah.</p>}
        {draft.expenses.map(e => (
          <div key={e.id} className="grid grid-cols-12 gap-2 items-end">
            <div className="col-span-12 sm:col-span-4"><Input label="Keterangan" value={e.label} onChange={ev => setExp(e.id, { label: ev.target.value })} /></div>
            <div className="col-span-7 sm:col-span-3"><Input label="Jumlah (Rp)" type="number" min="0" value={e.amount} onChange={ev => setExp(e.id, { amount: ev.target.value })} /></div>
            <div className="col-span-5 sm:col-span-4"><Input label="Catatan" value={e.note || ''} onChange={ev => setExp(e.id, { note: ev.target.value })} /></div>
            <div className="col-span-12 sm:col-span-1 text-right"><button onClick={() => set({ expenses: draft.expenses.filter(x => x.id !== e.id) })} className="p-2 text-slate-400 hover:text-red-500 hover:bg-red-50 rounded-lg">{Icons.trash}</button></div>
          </div>))}
        <div className="flex flex-wrap gap-2 pt-1">
          {ADMIN_EXPENSE_PRESETS.map(p => <button key={p} onClick={() => addExp(p === 'Lainnya' ? '' : p)} className="px-3 py-1.5 rounded-full border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50">＋ {p}</button>)}
        </div>
        <div className="text-right text-sm text-slate-500">Subtotal admin: <strong className="text-red-500">Rp {fmt(c.adminSum)}</strong></div>
      </Card>

      {/* Surat jalan & input driver */}
      <Card className="p-5 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="font-bold text-[#0f2544] text-sm flex-1">🧾 Surat jalan & input driver</div>
          <Btn variant="outline" onClick={refreshDriver} disabled={busy === 'pull'} className="text-xs px-3 py-1.5">{busy === 'pull' ? 'Memuat...' : '🔄 Muat input driver terbaru'}</Btn>
        </div>
        {related.length === 0 ? (
          <p className="text-xs text-slate-400">Belum ada surat jalan untuk invoice ini. <button className="font-bold text-[#0f2544] hover:underline" onClick={() => setPage('trip-sheets')}>Buat surat jalan →</button> (pilih invoice ini di formulirnya agar otomatis tertaut).</p>
        ) : (
          <div className="space-y-2">{related.map(s => (
            <label key={s.id} className="flex items-center gap-3 border border-slate-100 rounded-xl px-4 py-3 cursor-pointer hover:bg-slate-50">
              <input type="checkbox" checked={draft.sheetIds.includes(s.id)} onChange={() => toggleSheet(s.id)} className="w-4 h-4" />
              <div className="flex-1 min-w-0"><div className="font-mono text-xs text-slate-500">{s.sjNo}</div><div className="text-sm font-semibold">{s.driverName} <span className="text-xs text-slate-400 font-normal">· {formatDateID(s.startDate)}</span></div></div>
              <div className="text-right text-xs"><div className="text-slate-400">Uang jalan Rp {fmt(s.uangJalan)}</div><div className="font-bold text-red-500">Input Rp {fmt(driverTotal(s))}</div></div>
            </label>))}</div>
        )}
        {others.length > 0 && (
          <Select label="Tautkan surat jalan lain" value="" onChange={e => e.target.value && toggleSheet(e.target.value)}>
            <option value="">— pilih surat jalan —</option>{others.map(s => <option key={s.id} value={s.id}>{s.sjNo} — {s.driverName}</option>)}
          </Select>
        )}

        {c.driverRows.length > 0 && (
          <div className="overflow-x-auto"><table className="w-full text-sm">
            <thead><tr className="text-left text-xs text-slate-400 uppercase tracking-wider border-b"><th className="py-2">Tgl</th><th>Driver</th><th>Jenis</th><th>Catatan</th><th className="text-right">Jumlah</th></tr></thead>
            <tbody>{c.driverRows.sort((a, b) => (a.date || '').localeCompare(b.date || '')).map(e => (
              <tr key={e.sheet.id + e.id} className="border-b border-slate-50">
                <td className="py-2 text-xs text-slate-500">{formatDateID(e.date)}</td><td className="text-xs">{e.sheet.driverName}</td>
                <td className="font-semibold">{TRIP_CAT_EMOJI[e.cat] || '📝'} {e.cat === 'Lainnya' && e.label ? e.label : e.cat}</td>
                <td className="text-xs text-slate-500">{e.note || ''}</td><td className="text-right font-bold text-red-500">Rp {fmt(e.amount)}</td></tr>))}</tbody>
          </table></div>
        )}

        <div className="bg-slate-50 rounded-xl p-3 space-y-2 text-sm">
          <div className="text-xs font-bold text-slate-500 uppercase tracking-wider">Biaya perjalanan yang dihitung</div>
          <label className="flex items-start gap-2 cursor-pointer"><input type="radio" checked={c.basis === 'realisasi'} onChange={() => set({ costBasis: 'realisasi' })} className="mt-1" />
            <span><strong>Realisasi input driver</strong> — Rp {fmt(c.driverSum)} <span className="text-xs text-slate-400">(sisa uang jalan dianggap dikembalikan driver)</span></span></label>
          <label className="flex items-start gap-2 cursor-pointer"><input type="radio" checked={c.basis === 'uangjalan'} onChange={() => set({ costBasis: 'uangjalan' })} className="mt-1" />
            <span><strong>Uang jalan yang diberikan</strong> — Rp {fmt(c.uangJalanSum)} <span className="text-xs text-slate-400">(sisa tidak dikembalikan)</span></span></label>
          {c.linked.length > 0 && <div className={`text-xs ${c.sisaUangJalan >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>
            {c.sisaUangJalan >= 0 ? `Sisa uang jalan yang harus kembali ke kas: Rp ${fmt(c.sisaUangJalan)}` : `Driver menalangi: Rp ${fmt(-c.sisaUangJalan)}`}</div>}
        </div>
      </Card>

      <Card className="p-5">
        <Input label="Catatan" value={draft.note || ''} onChange={e => set({ note: e.target.value })} />
        <div className="mt-4 space-y-1.5 text-sm">
          <Row k="Pendapatan (total invoice)" v={`Rp ${fmt(c.revenue)}`} cls="text-emerald-600" />
          <Row k="− Pengeluaran admin" v={`Rp ${fmt(c.adminSum)}`} cls="text-red-500" />
          <Row k={`− Biaya perjalanan driver (${c.basis === 'uangjalan' ? 'uang jalan' : 'realisasi'})`} v={`Rp ${fmt(c.tripCost)}`} cls="text-red-500" />
          <div className="border-t pt-2 mt-2 flex justify-between items-center">
            <span className="font-black text-[#0f2544]">INCOME BERSIH</span>
            <span className={`text-2xl font-black ${c.net >= 0 ? 'text-[#0f2544]' : 'text-red-600'}`}>Rp {fmt(c.net)}</span></div>
          {c.revenue > 0 && <div className="text-right text-xs text-slate-400">Margin {Math.round((c.net / c.revenue) * 100)}%</div>}
        </div>
        <div className="flex gap-3 mt-5">
          <Btn onClick={save} disabled={saving} className="flex-1 justify-center py-3">{Icons.save} {saving ? 'Menyimpan...' : 'Simpan Income'}</Btn>
          <Btn variant="ghost" onClick={onBack}>Batal</Btn>
        </div>
      </Card>
    </div>
  );
}

const Row = ({ k, v, cls }) => <div className="flex justify-between"><span className="text-slate-600">{k}</span><span className={`font-bold ${cls}`}>{v}</span></div>;
