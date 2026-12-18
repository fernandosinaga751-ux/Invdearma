// src/pages/DocSend.jsx — Kirim Dokumen: cetak label/pengantar "Dari" & "Kepada".
// "Dari" otomatis terisi data Dearma (bisa diubah). Setiap pengiriman bisa disimpan,
// lalu dipakai ulang / diedit kapan saja (mis. penerima yang sama).
import { useEffect, useState } from 'react';
import { Card, Input, Textarea, Btn, Icons, Spinner } from '../components/UI.jsx';
import { formatDateID, todayStr } from '../lib/utils.js';
import { defaultFrom, printDocSend } from '../lib/docsend.js';
import { listCol, addTo, updateIn, removeFrom } from '../lib/firebase.js';

const blank = settings => ({
  ...defaultFrom(settings),
  toName: '', toCompany: '', toAddress: '', toPhone: '',
  date: todayStr(), contents: '', qty: '', courier: '', note: '',
});

export default function DocSend({ settings }) {
  const [list, setList]     = useState(null);
  const [form, setForm]     = useState(() => blank(settings));
  const [editId, setEditId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [q, setQ]           = useState('');
  const [err, setErr]       = useState('');

  useEffect(() => {
    listCol('docSends').then(setList).catch(e => { setList([]); setErr('Gagal memuat data tersimpan: ' + e.message + ' — publikasikan Firestore Rules terbaru (lihat README).'); });
  }, []);

  const set = patch => setForm(f => ({ ...f, ...patch }));
  const reset = () => { setForm(blank(settings)); setEditId(null); };

  const valid = () => {
    if (!form.toName.trim() && !form.toCompany.trim()) { alert('Isi nama atau instansi penerima (Kepada).'); return false; }
    return true;
  };

  const save = async () => {
    if (!valid()) return;
    setSaving(true);
    try {
      if (editId) { await updateIn('docSends', editId, form); setList(l => l.map(x => (x.id === editId ? { ...x, ...form } : x))); }
      else { const a = await addTo('docSends', form); setList(l => [a, ...l]); setEditId(a.id); }
    } catch (e) { alert('Gagal menyimpan: ' + e.message); }
    setSaving(false);
  };

  const del = async x => {
    if (!confirm(`Hapus data pengiriman untuk ${x.toName || x.toCompany}?`)) return;
    try { await removeFrom('docSends', x.id); setList(l => l.filter(i => i.id !== x.id)); if (editId === x.id) reset(); }
    catch (e) { alert('Gagal menghapus: ' + e.message); }
  };

  const term = q.trim().toLowerCase();
  const rows = (list || [])
    .filter(x => !term || `${x.toName} ${x.toCompany} ${x.toAddress} ${x.contents}`.toLowerCase().includes(term))
    .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));

  return (
    <div className="p-4 sm:p-6 space-y-4">
      <div>
        <h1 className="text-2xl font-black text-[#0f2544]" style={{ fontFamily: 'Playfair Display,Georgia,serif' }}>Kirim Dokumen</h1>
        <p className="text-slate-400 text-sm">Cetak label / pengantar pengiriman dokumen. “Dari” otomatis Dearma; “Kepada” bisa diedit dan disimpan.</p>
      </div>

      <div className="grid lg:grid-cols-2 gap-4 items-start">
        <div className="space-y-4">
          <Card className="p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="font-bold text-[#0f2544] text-sm">📤 Dari</div>
              <button onClick={() => set(defaultFrom(settings))} className="text-xs font-bold text-[#0f2544] hover:underline">↺ Kembalikan ke Dearma</button>
            </div>
            <Input label="Nama" value={form.fromName} onChange={e => set({ fromName: e.target.value })} />
            <Textarea label="Alamat" value={form.fromAddress} onChange={e => set({ fromAddress: e.target.value })} />
            <Input label="Telepon" value={form.fromPhone} onChange={e => set({ fromPhone: e.target.value })} />
          </Card>

          <Card className="p-5 space-y-3">
            <div className="font-bold text-[#0f2544] text-sm">📥 Kepada {editId && <span className="text-xs font-normal text-amber-600">· mengedit data tersimpan</span>}</div>
            <Input label="Nama Penerima *" value={form.toName} onChange={e => set({ toName: e.target.value })} />
            <Input label="Instansi / Perusahaan" value={form.toCompany} onChange={e => set({ toCompany: e.target.value })} />
            <Textarea label="Alamat Lengkap" value={form.toAddress} onChange={e => set({ toAddress: e.target.value })} />
            <Input label="Telepon / WA" value={form.toPhone} onChange={e => set({ toPhone: e.target.value })} />
          </Card>

          <Card className="p-5 space-y-3">
            <div className="font-bold text-[#0f2544] text-sm">📄 Keterangan Kiriman (opsional)</div>
            <div className="grid grid-cols-2 gap-3">
              <Input label="Tanggal" type="date" value={form.date} onChange={e => set({ date: e.target.value })} />
              <Input label="Jumlah" value={form.qty} onChange={e => set({ qty: e.target.value })} placeholder="mis. 1 amplop" />
            </div>
            <Input label="Isi Dokumen" value={form.contents} onChange={e => set({ contents: e.target.value })} placeholder="mis. Invoice & Kwitansi" />
            <Input label="Via / Ekspedisi" value={form.courier} onChange={e => set({ courier: e.target.value })} placeholder="mis. JNE, Kurir, Diantar langsung" />
            <Textarea label="Catatan" value={form.note} onChange={e => set({ note: e.target.value })} />
          </Card>

          <div className="flex flex-wrap gap-3">
            <Btn onClick={() => valid() && printDocSend(form, settings)}>{Icons.print} Cetak</Btn>
            <Btn variant="gold" onClick={save} disabled={saving}>{Icons.save} {saving ? 'Menyimpan...' : editId ? 'Simpan Perubahan' : 'Simpan'}</Btn>
            {editId && <Btn variant="ghost" onClick={() => { setEditId(null); }}>Simpan sebagai baru (lepas dari data ini)</Btn>}
            <Btn variant="ghost" onClick={reset}>Kosongkan</Btn>
          </div>
        </div>

        <Card className="p-5 space-y-3">
          <div className="font-bold text-[#0f2544] text-sm">🗂️ Tersimpan</div>
          <Input value={q} onChange={e => setQ(e.target.value)} placeholder="Cari penerima, alamat, isi..." />
          {err && <p className="text-xs text-red-600 bg-red-50 rounded-lg px-3 py-2">{err}</p>}
          {list === null ? <Spinner /> : rows.length === 0 ? <p className="text-xs text-slate-400">Belum ada data tersimpan.</p> : (
            <div className="divide-y divide-slate-50 border border-slate-100 rounded-xl overflow-hidden max-h-[70vh] overflow-y-auto">
              {rows.map(x => (
                <div key={x.id} className={`px-4 py-3 flex items-start gap-2 ${editId === x.id ? 'bg-amber-50' : 'hover:bg-slate-50'}`}>
                  <button className="flex-1 min-w-0 text-left" onClick={() => { setForm({ ...blank(settings), ...x }); setEditId(x.id); window.scrollTo?.({ top: 0, behavior: 'smooth' }); }}>
                    <div className="font-semibold text-sm truncate">{x.toName || x.toCompany}</div>
                    {x.toName && x.toCompany && <div className="text-xs text-slate-500 truncate">{x.toCompany}</div>}
                    <div className="text-xs text-slate-400 truncate">{x.toAddress || '—'}</div>
                    <div className="text-[10px] text-slate-400">{x.contents ? `${x.contents} · ` : ''}{formatDateID(x.date)}</div>
                  </button>
                  <button onClick={() => printDocSend(x, settings)} className="p-1.5 text-slate-400 hover:text-[#0f2544] hover:bg-slate-100 rounded-lg" title="Cetak">{Icons.print}</button>
                  <button onClick={() => del(x)} className="p-1.5 text-slate-400 hover:text-red-500 hover:bg-red-50 rounded-lg" title="Hapus">{Icons.trash}</button>
                </div>))}
            </div>
          )}
          <p className="text-[11px] text-slate-400">Klik data untuk memuat & mengedit; “Simpan Perubahan” memperbarui data tersebut.</p>
        </Card>
      </div>
    </div>
  );
}
