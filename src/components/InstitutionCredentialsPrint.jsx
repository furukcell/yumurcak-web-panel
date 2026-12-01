import React, { useState } from 'react';
import { Button, message } from 'antd';
import { PrinterOutlined } from '@ant-design/icons';
import { get, ref } from 'firebase/database';
import { database } from '../config/firebase';

const esc = (v) => String(v ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#039;');

export default function InstitutionCredentialsPrint({ kresId }) {
  const [loading, setLoading] = useState(false);
  const print = async () => {
    if (!kresId) return;
    setLoading(true);
    try {
      const [indexSnap, kurumSnap] = await Promise.all([
        get(ref(database, `kresKullanicilari/${kresId}`)),
        get(ref(database, `kresler/${kresId}`)),
      ]);
      const indexes = indexSnap.val() || {};
      const kurum = kurumSnap.val() || {};
      const roles = [['yoneticiler','Yönetici'],['ogretmenler','Öğretmen'],['veliler','Veli']];
      const rows = [];
      for (const [indexKey, role] of roles) {
        const ids = Object.keys(indexes[indexKey] || {});
        const records = await Promise.all(ids.map(id => get(ref(database, `kullanicilar/${id}`)).then(s => s.exists() ? s.val() : null)));
        records.filter(Boolean).forEach(u => rows.push({role, ad: u.adSoyad || u.adsoyad || u.isimSoyisim || u.fullName || u.name || [u.ad || u.isim, u.soyad || u.soyisim].filter(Boolean).join(' ') || '—', username:u.kullaniciAdi || '—', password:u.sifre || 'Kayıtlı değil', phone:u.telefon || u.tel || '—', active:u.aktif !== false}));
      }
      if (!rows.length) { message.info('Kurum hesabı bulunamadı.'); return; }
      const popup=window.open('','_blank','width=1000,height=800');
      if (!popup) { message.error('Yazdırma penceresi açılamadı; pop-up iznini kontrol edin.'); return; }
      const date=new Intl.DateTimeFormat('tr-TR',{dateStyle:'long'}).format(new Date());
      popup.document.write(`<!doctype html><html lang="tr"><head><meta charset="utf-8"><title>${esc(kurum.ad || kresId)} - Hesaplar</title><style>@page{size:A4;margin:15mm}body{font-family:Arial;color:#172033}.header{display:flex;align-items:center;gap:16px;border-bottom:3px solid #6c3deb;padding-bottom:14px;margin-bottom:20px}.logo{width:70px;height:70px;object-fit:contain}.title{font-size:22px;font-weight:bold}.meta{color:#667085;margin-top:8px;font-size:13px}table{width:100%;border-collapse:collapse;font-size:12px}th{background:#f2f5fa;text-align:left}th,td{border:1px solid #d9dee8;padding:8px}tr{page-break-inside:avoid}.note{margin-top:20px;font-size:11px;color:#475467}</style></head><body><div class="header">${kurum.logoUrl ? `<img class="logo" src="${esc(kurum.logoUrl)}">` : ''}<div><div class="title">${esc(kurum.ad || kurum.kresAdi || 'Kurum')}</div><div class="meta">Kullanıcı hesapları ve giriş bilgileri • ${esc(date)}</div></div></div><table><thead><tr><th>Rol</th><th>Ad Soyad</th><th>Telefon</th><th>Kullanıcı adı</th><th>Şifre</th><th>Durum</th></tr></thead><tbody>${rows.map(x=>`<tr><td>${esc(x.role)}</td><td>${esc(x.ad)}</td><td>${esc(x.phone)}</td><td>${esc(x.username)}</td><td>${esc(x.password)}</td><td>${x.active?'Aktif':'Pasif'}</td></tr>`).join('')}</tbody></table><div class="note">Bu belge giriş bilgileri içerir. Güvenli saklayın ve paylaşımına dikkat edin.</div></body></html>`);
      popup.document.close(); popup.focus(); setTimeout(()=>popup.print(),300);
    } catch(e) { message.error(e?.message || 'Hesap listesi hazırlanamadı.'); }
    finally { setLoading(false); }
  };
  return <Button icon={<PrinterOutlined />} loading={loading} onClick={print}>Tüm kurum hesaplarını PDF / Yazdır</Button>;
}
