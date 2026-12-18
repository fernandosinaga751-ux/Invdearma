// src/pages/TripSheets.jsx — Surat Jalan Driver
// Admin membuat surat jalan + mengisi uang jalan, lalu mengirim link ke driver untuk mengisi
// pengeluaran (BBM, tol, parkir, uang makan). Driver tidak bisa melihat uang jalan / invoice.
import { useState } from 'react';
import { Card, Input, Select, Textarea, Btn, Modal, Badge, Icons } from '../components/UI.jsx';
import { fmt, formatDateID, todayStr, normalizeWaNumber } from '../lib/utils.js';
import {
  TRIP_CATS, TRIP_CAT_EMOJI, driverTotal, num, linkStatus, genSjNo, buildTripWaText, printTripSheet,
} from '../lib/trip.js';
import {
  addTo, updateIn, removeFrom, ensureTripLink, closeTripLink, getTripLink, deleteTripLink, syncTripLink, tripUrl,
} from '../lib/firebase.js';

const EMPTY = () => ({
  invoiceId: '', invoiceNo: '', customerName: '', driverId: '', driverName: '', driverPhone: '',
  vehicleName: '', plate: '', startDate: todayStr(), endDate: todayStr(), destination: '',
  uangJalan: '', uangJalanNote: '', expiresAt: '', note: '',
});

const STATUS = {
  none:    { label: 'Link belum dibuat', color: 'slate' },
  active:  { label: 'Link aktif',        color: 'green' },
  closed:  { label: 'Link diakhiri',     color: 'red'   },
  expired: { label: 'Link kedaluwarsa',  color: 'amber' },
};

export default function TripSheets({ sheets, setSheets, invoices, drivers, vehicles, settings }) {
  const [form, setForm]       = useState(null);
  const [editId, setEditId]   = useState(null);
  const [saving, setSaving]   = useState(false);
  const [detailId, setDetailId] = useState(null);
  const [filter, setFilter]   = useState('semua'); // semua | aktif | selesai
  const [q, setQ]             = useState('');

  const detail = sheets.find(s => s.id === detailId) || null;
  const patchSheet = (id, patch) => setSheets(list => list.map(s => (s.id === id ? { ...s, ...patch } : s)));

  const term = q.trim().toLowerCase();
  const rows = sheets
    .filter(s => filter === 'semua' || (filter === 'aktif' ? linkStatus(s) === 'active' : linkStatus(s) !== 'active'))
    .filter(s => !term || `${s.sjNo} ${s.driverName} ${s.plate} ${s.vehicleName} ${s.invoiceNo} ${s.destination}`.toLowerCase().includes(term))
    .sort((a, b) => (b.startDate || '').localeCompare(a.startDate || '') || (b.createdAt || '').localeCompare(a.createdAt || ''));

  // ── Pilih invoice → isi otomatis dari data sewa ──
  const pickInvoice = id => {
    const inv = invoices.find(i => i.id === id);
    if (!inv) return setForm(f => ({ ...f, invoiceId: '', invoiceNo: '', customerName: '' }));
    const r = inv.rental || {};
    const drv = drivers.find(d => d.id === r.driverId);
    setForm(f => ({
      ...f, invoiceId: inv.id, invoiceNo: inv.invoiceNo || '', customerName: inv.customerName || '',
      vehicleName: r.vehicleName || f.vehicleName, plate: r.plate || f.plate,
      startDate: r.pickupAt ? r.pickupAt.slice(0, 10) : f.startDate,
      endDate: r.returnAt ? r.returnAt.slice(0, 10) : f.endDate,
      destination: r.destination || f.destination,
      driverId: r.driverId || f.driverId, driverName: r.driverName || f.driverName, driverPhone: drv?.phone || f.driverPhone,
    }));
  };
  const pickDriver = id => {
    const d = drivers.find(x => x.id === id);
    setForm(f => ({ ...f, driverId: id, driverName: d ? d.name : f.driverName, driverPhone: d ? (d.phone || '') : f.driverPhone }));
  };

  const save = async () => {
    if (!form.driverName.trim()) return alert('Nama driver wajib diisi.');
    if (!form.startDate) return alert('Isi tanggal mulai tugas.');
    if (form.endDate && form.endDate < form.startDate) return alert('Tanggal selesai tidak boleh sebelum tanggal mulai.');
    setSaving(true);
    const data = { ...form, driverName: form.driverName.trim(), uangJalan: num(form.uangJalan) };
    try {
      if (editId) {
        await updateIn('tripSheets', editId, data);
        const merged = { ...sheets.find(s => s.id === editId), ...data };
        patchSheet(editId, data);
        syncTripLink(merged, settings); // perbarui info di link driver (diam-diam)
      } else {
        const full = { ...data, sjNo: genSjNo(sheets, data.startDate), driverEntries: [], driverEntriesAt: '', linkToken: '', linkClosed: false };
        const a = await addTo('tripSheets', full);
        setSheets(l => [a, ...l]);
        setDetailId(a.id);
      }
      setForm(null); setEditId(null);
    } catch (e) { alert('Gagal menyimpan: ' + e.message); }
    setSaving(false);
  };

  const del = async s => {
    if (!confirm(`Hapus surat jalan ${s.sjNo}? Link driver ikut dihapus dan input driver hilang.`)) return;
    try {
      if (s.linkToken) await deleteTripLink(s.linkToken);
      await removeFrom('tripSheets', s.id);
      setSheets(l => l.filter(x => x.id !== s.id));
      if (detailId === s.id) setDetailId(null);
    } catch (e) { alert('Gagal menghapus: ' + e.message); }
  };

  const activeCount = sheets.filter(s => linkStatus(s) === 'active').length;

  return (
    <div className="p-4 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black text-[#0f2544]" style={{ fontFamily: 'Playfair Display,Georgia,serif' }}>Surat Jalan Driver</h1>
          <p className="text-slate-400 text-sm">{sheets.length} surat jalan · {activeCount} link driver aktif</p>
        </div>
        <Btn onClick={() => { setEditId(null); setForm(EMPTY()); }}>{Icons.plus} Buat Surat Jalan</Btn>
      </div>

      <div className="flex flex-wrap gap-3 items-end">
        <div className="w-full sm:w-64"><Input label="Cari" value={q} onChange={e => setQ(e.target.value)} placeholder="No. SJ, driver, plat, invoice..." /></div>
        <div className="flex gap-1.5">
          {[['semua', 'Semua'], ['aktif', 'Link aktif'], ['selesai', 'Selesai / belum']].map(([id, l]) => (
            <button key={id} onClick={() => setFilter(id)}
              className={`px-3 py-2 rounded-xl text-xs font-bold transition ${filter === id ? 'bg-[#0f2544] text-white' : 'bg-white border border-slate-200 text-slate-500 hover:bg-slate-50'}`}>{l}</button>
          ))}
        </div>
      </div>

      <Card>
        {rows.length === 0 ? (
          <div className="p-10 text-center text-slate-400 text-sm">
            {sheets.length === 0 ? 'Belum ada surat jalan. Klik "Buat Surat Jalan" untuk memulai.' : 'Tidak ada surat jalan pada filter ini.'}
          </div>
        ) : (
          <div className="overflow-x-auto"><table className="w-full text-sm">
            <thead><tr className="text-left text-xs text-slate-400 uppercase tracking-wider border-b bg-slate-50/50">
              <th className="px-5 py-3">No. SJ</th><th className="px-5 py-3">Driver / Mobil</th><th className="px-5 py-3">Periode</th>
              <th className="px-5 py-3 text-right">Uang Jalan</th><th className="px-5 py-3 text-right">Input Driver</th><th className="px-5 py-3">Link</th><th className="px-5 py-3"></th></tr></thead>
            <tbody>{rows.map(s => {
              const st = STATUS[linkStatus(s)];
              return (
                <tr key={s.id} className="border-b border-slate-50 hover:bg-slate-50 cursor-pointer" onClick={() => setDetailId(s.id)}>
                  <td className="px-5 py-3 font-mono text-xs text-slate-600">{s.sjNo}{s.invoiceNo && <div className="text-[10px] text-slate-400">Inv: {s.invoiceNo}</div>}</td>
                  <td className="px-5 py-3"><div className="font-semibold">{s.driverName}</div><div className="text-xs text-slate-400">{[s.vehicleName, s.plate].filter(Boolean).join(' · ') || '—'}</div></td>
                  <td className="px-5 py-3 text-xs text-slate-500">{formatDateID(s.startDate)}{s.endDate && s.endDate !== s.startDate ? <> – {formatDateID(s.endDate)}</> : null}</td>
                  <td className="px-5 py-3 text-right font-bold text-[#0f2544]">Rp {fmt(s.uangJalan)}</td>
                  <td className="px-5 py-3 text-right font-bold text-red-500">{(s.driverEntries || []).length ? `Rp ${fmt(driverTotal(s))}` : <span className="text-slate-300 font-normal">—</span>}</td>
                  <td className="px-5 py-3"><Badge color={st.color}>{st.label}</Badge></td>
                  <td className="px-5 py-3" onClick={e => e.stopPropagation()}><div className="flex gap-1 justify-end">
                    <button onClick={() => { setEditId(s.id); setForm({ ...EMPTY(), ...s, uangJalan: s.uangJalan || '' }); }} className="p-1.5 text-slate-400 hover:text-[#0f2544] hover:bg-slate-100 rounded-lg" title="Edit">{Icons.edit}</button>
                    <button onClick={() => del(s)} className="p-1.5 text-slate-400 hover:text-red-500 hover:bg-red-50 rounded-lg" title="Hapus">{Icons.trash}</button></div></td>
                </tr>
              );
            })}</tbody>
          </table></div>
        )}
      </Card>

      {/* ── Form buat / edit ── */}
      {form && (
        <Modal title={editId ? 'Edit Surat Jalan' : 'Buat Surat Jalan'} subtitle="Data di sini hanya terlihat admin; driver hanya melihat info tugas." wide
          onClose={() => { setForm(null); setEditId(null); }}
          footer={<><Btn onClick={save} disabled={saving} className="flex-1 justify-center py-3">{Icons.save} {saving ? 'Menyimpan...' : 'Simpan'}</Btn><Btn variant="ghost" onClick={() => { setForm(null); setEditId(null); }}>Batal</Btn></>}>
          <div className="grid sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <Select label="Invoice / Kwitansi terkait (opsional)" value={form.invoiceId} onChange={e => pickInvoice(e.target.value)}>
                <option value="">— tanpa invoice —</option>
                {[...invoices].sort((a, b) => (b.date || '').localeCompare(a.date || '')).slice(0, 150).map(i => (
                  <option key={i.id} value={i.id}>{i.invoiceNo} — {i.customerName}</option>))}
              </Select>
              <p className="text-[11px] text-slate-400 mt-1">Memilih invoice mengisi otomatis mobil, periode, tujuan & driver dari data sewa. Nilai invoice tidak pernah dikirim ke driver.</p>
            </div>
            {drivers.length > 0 && (
              <Select label="Pilih Driver (data armada)" value={form.driverId} onChange={e => pickDriver(e.target.value)}>
                <option value="">— ketik manual —</option>{drivers.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
              </Select>
            )}
            <Input label="Nama Driver *" value={form.driverName} onChange={e => setForm({ ...form, driverName: e.target.value })} />
            <Input label="No. HP Driver (untuk WhatsApp)" value={form.driverPhone} onChange={e => setForm({ ...form, driverPhone: e.target.value })} placeholder="08xxxxxxxxxx" />
            {vehicles.length > 0 ? (
              <Select label="Mobil" value={vehicles.find(v => v.plate === form.plate && v.name === form.vehicleName)?.id || ''}
                onChange={e => { const v = vehicles.find(x => x.id === e.target.value); setForm({ ...form, vehicleName: v?.name || '', plate: v?.plate || '' }); }}>
                <option value="">— pilih / isi manual di bawah —</option>{vehicles.map(v => <option key={v.id} value={v.id}>{v.name} — {v.plate}</option>)}
              </Select>
            ) : <div />}
            <Input label="Nama Mobil" value={form.vehicleName} onChange={e => setForm({ ...form, vehicleName: e.target.value })} />
            <Input label="Plat Nomor" value={form.plate} onChange={e => setForm({ ...form, plate: e.target.value })} />
            <Input label="Tanggal Mulai *" type="date" value={form.startDate} onChange={e => setForm({ ...form, startDate: e.target.value })} />
            <Input label="Tanggal Selesai" type="date" value={form.endDate} onChange={e => setForm({ ...form, endDate: e.target.value })} />
            <div className="sm:col-span-2"><Input label="Tujuan / Rute" value={form.destination} onChange={e => setForm({ ...form, destination: e.target.value })} placeholder="mis. Medan – Danau Toba – Medan" /></div>
            <Input label="Uang Jalan (Rp)" type="number" min="0" value={form.uangJalan} onChange={e => setForm({ ...form, uangJalan: e.target.value })} />
            <Input label="Keterangan Uang Jalan" value={form.uangJalanNote} onChange={e => setForm({ ...form, uangJalanNote: e.target.value })} placeholder="mis. BBM + makan 2 hari" />
            <Input label="Link driver berlaku sampai (opsional)" type="date" value={form.expiresAt} onChange={e => setForm({ ...form, expiresAt: e.target.value })} />
            <div className="sm:col-span-2"><Textarea label="Catatan (tercetak di surat jalan)" value={form.note} onChange={e => setForm({ ...form, note: e.target.value })} /></div>
          </div>
        </Modal>
      )}

      {/* ── Detail & link driver ── */}
      {detail && <SheetDetail sheet={detail} settings={settings} patchSheet={patchSheet}
        onEdit={() => { setDetailId(null); setEditId(detail.id); setForm({ ...EMPTY(), ...detail, uangJalan: detail.uangJalan || '' }); }}
        onClose={() => setDetailId(null)} />}
    </div>
  );
}

// ─── Detail surat jalan: link driver + input driver ────────────────────────
function SheetDetail({ sheet, settings, patchSheet, onEdit, onClose }) {
  const [busy, setBusy]     = useState('');
  const [err, setErr]       = useState('');
  const [copied, setCopied] = useState(false);
  const [waText, setWaText] = useState(null);

  const st = linkStatus(sheet);
  const token = sheet.linkToken || '';
  const link = token ? tripUrl(token) : '';
  const entries = sheet.driverEntries || [];
  const total = driverTotal(sheet);
  const sisa = num(sheet.uangJalan) - total;
  const byCat = {}; entries.forEach(e => { const k = e.cat === 'Lainnya' && e.label ? e.label : e.cat; byCat[k] = (byCat[k] || 0) + num(e.amount); });
  const phone = normalizeWaNumber(sheet.driverPhone);
  const phoneOk = phone.length >= 9;

  const run = async (name, fn) => { setBusy(name); setErr(''); try { await fn(); } catch (e) { setErr(e.message || String(e)); } setBusy(''); };

  const makeLink = (forceNew = false) => {
    if (forceNew && st === 'active' && !confirm('Buat link baru? Link lama langsung mati. Input driver yang sudah ada dibawa ke link baru.')) return;
    return run('create', async () => {
      const { token: t, carry } = await ensureTripLink(sheet, settings, { forceNew });
      patchSheet(sheet.id, { linkToken: t, linkClosed: false, ...(carry ? { driverEntries: carry } : {}) });
    });
  };
  const refresh = () => run('refresh', async () => {
    const l = await getTripLink(token);
    if (!l) throw new Error('Link tidak ditemukan di server (mungkin sudah dihapus).');
    if (Array.isArray(l.expenses) && (l.entriesAt || '') > (sheet.driverEntriesAt || '')) {
      const patch = { driverEntries: l.expenses, driverEntriesAt: l.entriesAt };
      await updateIn('tripSheets', sheet.id, patch); patchSheet(sheet.id, patch);
    }
  });
  const endLink = () => {
    if (!confirm('Akhiri link driver? Driver tidak bisa membuka link ini lagi. Input yang sudah masuk tetap tersimpan.')) return;
    return run('close', async () => { const patch = await closeTripLink(sheet); if (patch) patchSheet(sheet.id, patch); });
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(link); } catch { window.prompt('Salin link ini:', link); }
    setCopied(true); setTimeout(() => setCopied(false), 1800);
  };
  const openWa = () => setWaText(buildTripWaText(sheet, settings, link));

  return (
    <>
    <Modal wide title={sheet.sjNo} subtitle={`${sheet.driverName} · ${[sheet.vehicleName, sheet.plate].filter(Boolean).join(' · ') || 'tanpa mobil'}`} onClose={onClose}
      footer={<>
        <Btn variant="outline" onClick={() => printTripSheet(sheet, settings)}>{Icons.print} Cetak Surat Jalan</Btn>
        <Btn variant="ghost" onClick={onEdit}>{Icons.edit} Edit</Btn>
        <Btn variant="ghost" onClick={onClose} className="ml-auto">Tutup</Btn></>}>
      <div className="space-y-4">
        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="bg-slate-50 rounded-xl p-3"><div className="text-[10px] text-slate-400 uppercase font-bold">Uang Jalan</div><div className="font-black text-[#0f2544]">Rp {fmt(sheet.uangJalan)}</div></div>
          <div className="bg-slate-50 rounded-xl p-3"><div className="text-[10px] text-slate-400 uppercase font-bold">Input Driver</div><div className="font-black text-red-500">Rp {fmt(total)}</div></div>
          <div className={`rounded-xl p-3 ${sisa >= 0 ? 'bg-emerald-50' : 'bg-red-50'}`}>
            <div className="text-[10px] text-slate-400 uppercase font-bold">{sisa >= 0 ? 'Sisa Uang Jalan' : 'Kurang (talangan driver)'}</div>
            <div className={`font-black ${sisa >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>Rp {fmt(Math.abs(sisa))}</div></div>
        </div>
        {(sheet.invoiceNo || sheet.destination) && (
          <div className="text-xs text-slate-500 bg-slate-50 rounded-xl px-4 py-2.5">
            {sheet.invoiceNo && <div>🧾 Invoice: <strong>{sheet.invoiceNo}</strong>{sheet.customerName ? ` — ${sheet.customerName}` : ''}</div>}
            {sheet.destination && <div>📍 {sheet.destination}</div>}
          </div>
        )}

        {/* Link driver */}
        <div className="border border-slate-200 rounded-2xl p-4 space-y-3">
          <div className="flex items-center gap-2 flex-wrap">
            <div className="font-bold text-[#0f2544] text-sm">🔗 Link Input Pengeluaran Driver</div>
            <Badge color={STATUS[st].color}>{STATUS[st].label}</Badge>
            {sheet.expiresAt && <span className="text-[11px] text-slate-400">berlaku s/d {formatDateID(sheet.expiresAt)}</span>}
          </div>

          {st === 'none' && (
            <div className="flex items-center gap-3 flex-wrap">
              <p className="text-xs text-slate-400 flex-1 min-w-[12rem]">Buat link, lalu kirim ke driver. Driver hanya bisa mengisi pengeluaran — tanpa login, tanpa melihat uang jalan atau invoice.</p>
              <Btn onClick={() => makeLink(false)} disabled={busy === 'create'} className="text-xs px-3 py-2">{busy === 'create' ? 'Membuat...' : 'Buat Link Driver'}</Btn>
            </div>
          )}

          {(st === 'active' || st === 'expired') && (
            <>
              <div className="font-mono text-[11px] text-slate-500 bg-slate-50 rounded-lg px-3 py-2 break-all">{link}</div>
              {st === 'expired' && <p className="text-xs text-amber-700 bg-amber-50 rounded-lg px-3 py-2">Masa berlaku link sudah lewat — driver tidak bisa menyimpan lagi. Ubah tanggal di Edit, atau buat link baru.</p>}
              <div className="flex flex-wrap gap-2">
                <Btn variant="green" onClick={openWa} disabled={!phoneOk || st === 'expired'} className="text-xs px-3 py-2" title={phoneOk ? '' : 'Isi nomor HP driver lewat Edit'}>💬 Kirim via WA</Btn>
                <Btn variant="outline" onClick={copy} className="text-xs px-3 py-2">{copied ? '✅ Tersalin' : '📋 Salin Link'}</Btn>
                <Btn variant="outline" onClick={refresh} disabled={busy === 'refresh'} className="text-xs px-3 py-2">{busy === 'refresh' ? 'Memuat...' : '🔄 Muat input driver'}</Btn>
                <Btn variant="ghost" onClick={() => makeLink(true)} disabled={!!busy} className="text-xs px-3 py-2">Link Baru</Btn>
                <Btn variant="danger" onClick={endLink} disabled={!!busy} className="text-xs px-3 py-2">⛔ Akhiri Link</Btn>
              </div>
              {!phoneOk && <p className="text-xs text-amber-600 bg-amber-50 rounded-lg px-3 py-2">Nomor HP driver belum diisi/valid — tombol WhatsApp aktif setelah diisi lewat Edit.</p>}
            </>
          )}

          {st === 'closed' && (
            <div className="flex items-center gap-3 flex-wrap">
              <p className="text-xs text-slate-500 flex-1 min-w-[12rem]">Link sudah diakhiri{sheet.linkClosedAt ? ` (${new Date(sheet.linkClosedAt).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })})` : ''}. Driver tidak bisa membukanya lagi. Perlu menambah input? Buka link baru — input sebelumnya ikut dibawa.</p>
              <Btn variant="outline" onClick={() => makeLink(true)} disabled={busy === 'create'} className="text-xs px-3 py-2">🔓 Buka Link Baru</Btn>
            </div>
          )}
          {err && <p className="text-xs text-red-600 bg-red-50 rounded-lg px-3 py-2">{err}</p>}
          {token && st !== 'closed' && (
            <p className="text-xs text-slate-500">{sheet.driverEntriesAt
              ? <>✅ Terakhir diisi driver: <strong>{new Date(sheet.driverEntriesAt).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })}</strong></>
              : '⏳ Driver belum mengisi.'}</p>
          )}
        </div>

        {/* Input driver */}
        <div>
          <div className="font-bold text-[#0f2544] text-sm mb-2">Pengeluaran yang diinput driver</div>
          {entries.length === 0 ? <p className="text-xs text-slate-400">Belum ada input dari driver.</p> : (
            <>
              <div className="flex flex-wrap gap-2 mb-2">
                {Object.entries(byCat).map(([c, v]) => (
                  <span key={c} className="text-xs bg-slate-100 rounded-full px-3 py-1 font-semibold text-slate-600">{TRIP_CAT_EMOJI[c] || '📝'} {c}: Rp {fmt(v)}</span>))}
              </div>
              <div className="overflow-x-auto"><table className="w-full text-sm">
                <thead><tr className="text-left text-xs text-slate-400 uppercase tracking-wider border-b"><th className="py-2">Tgl</th><th>Jenis</th><th>Catatan</th><th className="text-right">Jumlah</th></tr></thead>
                <tbody>{[...entries].sort((a, b) => (a.date || '').localeCompare(b.date || '')).map(e => (
                  <tr key={e.id} className="border-b border-slate-50">
                    <td className="py-2 text-xs text-slate-500">{formatDateID(e.date)}</td>
                    <td className="font-semibold">{TRIP_CAT_EMOJI[e.cat] || '📝'} {e.cat === 'Lainnya' && e.label ? e.label : e.cat}</td>
                    <td className="text-xs text-slate-500">{e.note || ''}</td>
                    <td className="text-right font-bold text-red-500">Rp {fmt(e.amount)}</td></tr>))}</tbody>
              </table></div>
            </>
          )}
        </div>
      </div>

    </Modal>
      {waText !== null && (
        <Modal title="Kirim Link ke Driver" subtitle={`Akan dikirim ke +${phone}`} onClose={() => setWaText(null)}
          footer={<><Btn variant="green" className="flex-1 justify-center py-3"
            onClick={() => window.open(`https://wa.me/${phone}?text=${encodeURIComponent(waText)}`, '_blank', 'noopener')}>💬 Buka WhatsApp & Kirim</Btn>
            <Btn variant="ghost" onClick={() => setWaText(null)}>Tutup</Btn></>}>
          <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">Isi pesan (bisa diedit)</label>
          <textarea value={waText} onChange={e => setWaText(e.target.value)} rows={11}
            className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-mono leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#0f2544]/25 focus:border-[#0f2544]" />
        </Modal>
      )}
    </>
  );
}
