// src/lib/trip.js
// Logika murni (tanpa Firebase/React) untuk Surat Jalan Driver & Income Bersih.
import { fmt, formatDateID, todayStr, ROMAN, terbilang } from './utils.js';

// Kategori pengeluaran yang diisi driver lewat link
export const TRIP_CATS = ['BBM', 'Tol', 'Parkir', 'Uang Makan', 'Lainnya'];
export const TRIP_CAT_EMOJI = { 'BBM': '⛽', 'Tol': '🛣️', 'Parkir': '🅿️', 'Uang Makan': '🍽️', 'Lainnya': '📝' };

export const num = v => Math.max(0, Math.round(Number(v) || 0));
export const sumAmount = (list = []) => list.reduce((s, x) => s + num(x.amount), 0);
export const driverTotal = sheet => sumAmount(sheet?.driverEntries || []);

export const sheetExpired = (sheet, today = todayStr()) =>
  !!(sheet?.expiresAt && sheet.expiresAt < today);

// Status link: none | active | closed | expired
export function linkStatus(sheet) {
  if (!sheet?.linkToken) return 'none';
  if (sheet.linkClosed) return 'closed';
  if (sheetExpired(sheet)) return 'expired';
  return 'active';
}

// Nomor surat jalan: NNN/SJ/DRM/BULAN-ROMAWI/TAHUN (urutan reset tiap bulan)
export function genSjNo(sheets, dateStr, code = 'DRM') {
  let d = new Date(String(dateStr || '') + 'T00:00:00');
  if (isNaN(d)) d = new Date();
  const suffix = `/SJ/${code}/${ROMAN[d.getMonth()]}/${d.getFullYear()}`;
  const used = new Set((sheets || []).map(s => String(s.sjNo || '').trim()));
  let max = 0;
  for (const no of used) {
    if (!no.endsWith(suffix)) continue;
    const m = no.match(/^(\d+)\//);
    if (m) max = Math.max(max, parseInt(m[1], 10));
  }
  let n = max + 1;
  const make = k => `${String(k).padStart(3, '0')}${suffix}`;
  while (used.has(make(n))) n++;
  return make(n);
}

// Pesan WhatsApp ke driver berisi link input pengeluaran
export function buildTripWaText(sheet, settings = {}, link = '') {
  const L = [];
  L.push(`Halo ${sheet.driverName || 'Pak'},`);
  L.push('');
  L.push(`Berikut link untuk mengisi *pengeluaran selama perjalanan* (BBM, tol, parkir, uang makan) — ${settings.companyName || 'Dearma Rental Mobil Medan'}.`);
  L.push('');
  if (sheet.vehicleName || sheet.plate) L.push(`Mobil: ${[sheet.vehicleName, sheet.plate].filter(Boolean).join(' · ')}`);
  if (sheet.startDate) L.push(`Periode: ${formatDateID(sheet.startDate)}${sheet.endDate && sheet.endDate !== sheet.startDate ? ` – ${formatDateID(sheet.endDate)}` : ''}`);
  if (sheet.destination) L.push(`Tujuan: ${sheet.destination}`);
  L.push('');
  L.push('Catat setiap pengeluaran di link ini selama bertugas, lalu tekan *Simpan*:');
  L.push(link);
  L.push('');
  L.push('Link akan ditutup oleh admin setelah tugas selesai. Terima kasih 🙏');
  return L.join('\n');
}

// ─── Income ─────────────────────────────────────────────────────────
// income = { invoiceId, sheetIds: [], expenses: [{id,label,amount,note}], costBasis: 'realisasi' | 'uangjalan' }
// costBasis 'realisasi' → biaya perjalanan = total input driver (default)
//           'uangjalan' → biaya perjalanan = uang jalan yang diberikan admin
export function incomeCalc(income, invoice, sheets = []) {
  const linked = (income?.sheetIds || []).map(id => sheets.find(s => s.id === id)).filter(Boolean);
  const revenue = Number(invoice?.total) || 0;
  const driverRows = [];
  linked.forEach(s => (s.driverEntries || []).forEach(e => driverRows.push({ ...e, sheet: s })));
  const driverSum = linked.reduce((a, s) => a + driverTotal(s), 0);
  const uangJalanSum = linked.reduce((a, s) => a + num(s.uangJalan), 0);
  const adminSum = sumAmount(income?.expenses || []);
  const basis = income?.costBasis === 'uangjalan' ? 'uangjalan' : 'realisasi';
  const tripCost = basis === 'uangjalan' ? uangJalanSum : driverSum;
  const totalCost = adminSum + tripCost;
  return { linked, revenue, driverRows, driverSum, uangJalanSum, sisaUangJalan: uangJalanSum - driverSum, adminSum, tripCost, totalCost, net: revenue - totalCost, basis };
}

export const ADMIN_EXPENSE_PRESETS = ['Gaji / upah driver', 'Cuci mobil', 'BBM tambahan', 'Komisi / fee', 'Servis / perbaikan', 'Penginapan driver', 'Lainnya'];

// ─── Cetak Surat Jalan ──────────────────────────────────────────────
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function printTripSheet(sheet, settings = {}) {
  const period = sheet.startDate
    ? `${formatDateID(sheet.startDate)}${sheet.endDate && sheet.endDate !== sheet.startDate ? ' s/d ' + formatDateID(sheet.endDate) : ''}`
    : '-';
  const uj = num(sheet.uangJalan);
  const row = (k, v) => `<tr><td class="k">${esc(k)}</td><td class="c">:</td><td>${v}</td></tr>`;
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>Surat Jalan ${esc(sheet.sjNo)}</title>
<style>
  *{box-sizing:border-box} body{font-family:Arial,Helvetica,sans-serif;color:#111;margin:0;padding:28px 36px;font-size:13px}
  .head{display:flex;gap:14px;align-items:center;border-bottom:3px double #0f2544;padding-bottom:10px;margin-bottom:14px}
  .head img{height:56px;object-fit:contain} .co{font-weight:800;font-size:17px;color:#0f2544}
  .sm{font-size:11px;color:#555} h1{text-align:center;margin:6px 0 2px;font-size:19px;letter-spacing:2px;color:#0f2544}
  .no{text-align:center;font-family:monospace;margin-bottom:14px}
  table.d{width:100%;border-collapse:collapse;margin-bottom:12px} table.d td{padding:5px 4px;vertical-align:top}
  td.k{width:150px;font-weight:700} td.c{width:12px}
  .box{border:1.5px solid #0f2544;border-radius:8px;padding:10px 14px;margin:10px 0 16px}
  .amt{font-size:20px;font-weight:800;color:#0f2544} .ter{font-style:italic;color:#444;margin-top:2px}
  .note{font-size:12px;color:#444;border:1px dashed #999;border-radius:6px;padding:8px 10px;margin-bottom:18px}
  .sign{display:flex;justify-content:space-between;text-align:center;margin-top:26px}
  .sign div{width:30%} .sign .line{height:70px;border-bottom:1px solid #111;margin-bottom:4px}
  @media print{body{padding:14mm 16mm}}
</style></head><body>
<div class="head">${settings.logo ? `<img src="${esc(settings.logo)}" alt="">` : ''}
  <div><div class="co">${esc(settings.companyName || 'Dearma Rental Mobil Medan')}</div>
  <div class="sm">${esc(settings.address || '')}${settings.phone ? ' · Telp ' + esc(settings.phone) : ''}</div></div></div>
<h1>SURAT JALAN DRIVER</h1><div class="no">No. ${esc(sheet.sjNo || '-')}</div>
<table class="d">
  ${row('Nama Driver', esc(sheet.driverName || '-'))}
  ${sheet.driverPhone ? row('No. HP Driver', esc(sheet.driverPhone)) : ''}
  ${row('Kendaraan', esc([sheet.vehicleName, sheet.plate].filter(Boolean).join(' — ') || '-'))}
  ${row('Periode Tugas', esc(period))}
  ${row('Tujuan', esc(sheet.destination || '-'))}
  ${sheet.invoiceNo ? row('Ref. Invoice', esc(sheet.invoiceNo)) : ''}
</table>
<div class="box"><div class="sm" style="font-weight:700">UANG JALAN DITERIMA DRIVER</div>
  <div class="amt">Rp ${fmt(uj)}</div>
  <div class="ter">Terbilang: ${esc(terbilang(uj))} rupiah</div>
  ${sheet.uangJalanNote ? `<div class="sm" style="margin-top:4px">${esc(sheet.uangJalanNote)}</div>` : ''}</div>
${sheet.note ? `<div class="note"><b>Catatan:</b> ${esc(sheet.note)}</div>` : ''}
<div class="note">Driver wajib mencatat seluruh pengeluaran perjalanan (BBM, tol, parkir, uang makan) pada link yang dikirim admin, dan mengembalikan sisa uang jalan setelah tugas selesai.</div>
<div class="sign"><div><div class="line"></div>Admin</div><div><div class="line"></div>Driver</div><div><div class="line"></div>Mengetahui</div></div>
<script>window.onload=function(){setTimeout(function(){window.print()},300)}</script>
</body></html>`;
  const w = window.open('', '_blank');
  if (!w) return alert('Pop-up diblokir browser. Izinkan pop-up untuk mencetak.');
  w.document.open(); w.document.write(html); w.document.close();
}
