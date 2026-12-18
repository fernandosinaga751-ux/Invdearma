// src/lib/docsend.js — cetak label / surat pengantar pengiriman dokumen
import { formatDateID } from './utils.js';

const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nl = s => esc(s).replace(/\n/g, '<br>');

// Isi bawaan kolom "Dari" = data perusahaan di Pengaturan (Dearma)
export const defaultFrom = (settings = {}) => ({
  fromName: settings.companyName || 'Dearma Rental Mobil Medan',
  fromAddress: settings.address || '',
  fromPhone: settings.phone || '',
});

export function printDocSend(d, settings = {}) {
  const phoneLine = (label, v) => (v ? `<div class="ph">${label} ${esc(v)}</div>` : '');
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>Kirim Dokumen</title>
<style>
  *{box-sizing:border-box} body{font-family:Arial,Helvetica,sans-serif;color:#111;margin:0;padding:22px 30px}
  .page{border:2px solid #0f2544;border-radius:10px;padding:22px 26px;max-width:720px;margin:0 auto}
  .top{display:flex;align-items:center;gap:12px;border-bottom:3px double #0f2544;padding-bottom:10px;margin-bottom:16px}
  .top img{height:50px;object-fit:contain} .co{font-weight:800;font-size:16px;color:#0f2544}
  .lbl{font-size:11px;font-weight:800;letter-spacing:2px;color:#0f2544;margin-bottom:4px}
  .from{margin-bottom:18px} .from .n{font-weight:700;font-size:15px} .from .a{font-size:13px;color:#333;line-height:1.45}
  .to{border:2.5px solid #111;border-radius:10px;padding:16px 20px;margin-bottom:16px}
  .to .n{font-weight:800;font-size:26px;line-height:1.2} .to .c{font-size:17px;font-weight:700;margin-top:2px}
  .to .a{font-size:19px;line-height:1.5;margin-top:8px} .ph{font-size:16px;font-weight:700;margin-top:8px}
  .meta{display:flex;flex-wrap:wrap;gap:6px 24px;font-size:13px;border-top:1px dashed #999;padding-top:10px}
  .meta b{color:#0f2544} .note{margin-top:10px;font-size:13px;border:1px dashed #999;border-radius:6px;padding:8px 10px}
  @media print{body{padding:10mm} .page{max-width:none}}
</style></head><body><div class="page">
<div class="top">${settings.logo ? `<img src="${esc(settings.logo)}" alt="">` : ''}<div class="co">${esc(d.fromName || '')}</div></div>
<div class="from"><div class="lbl">DARI</div><div class="n">${esc(d.fromName || '')}</div>
  <div class="a">${nl(d.fromAddress || '')}</div>${phoneLine('Telp.', d.fromPhone)}</div>
<div class="to"><div class="lbl">KEPADA</div>
  <div class="n">${esc(d.toName || '')}</div>${d.toCompany ? `<div class="c">${esc(d.toCompany)}</div>` : ''}
  <div class="a">${nl(d.toAddress || '')}</div>${phoneLine('Telp./WA:', d.toPhone)}</div>
<div class="meta">
  ${d.date ? `<div><b>Tanggal:</b> ${esc(formatDateID(d.date))}</div>` : ''}
  ${d.contents ? `<div><b>Isi:</b> ${esc(d.contents)}</div>` : ''}
  ${d.qty ? `<div><b>Jumlah:</b> ${esc(d.qty)}</div>` : ''}
  ${d.courier ? `<div><b>Via:</b> ${esc(d.courier)}</div>` : ''}
</div>
${d.note ? `<div class="note">${nl(d.note)}</div>` : ''}
</div><script>window.onload=function(){setTimeout(function(){window.print()},300)}</script></body></html>`;
  const w = window.open('', '_blank');
  if (!w) return alert('Pop-up diblokir browser. Izinkan pop-up untuk mencetak.');
  w.document.open(); w.document.write(html); w.document.close();
}
