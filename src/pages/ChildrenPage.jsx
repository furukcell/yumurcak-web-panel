import { useTranslation } from 'react-i18next';
import React, { useEffect, useState } from 'react';
import { Typography, Table, Button, Drawer, Form, Input, Select, Radio, Segmented, Tag, message, Empty, Space, Popconfirm } from 'antd';
import { PlusOutlined, DeleteOutlined, TeamOutlined, BookOutlined, LinkOutlined, CalendarOutlined, SearchOutlined, FilterOutlined, EyeOutlined, EditOutlined, CheckCircleFilled, UserOutlined, PrinterOutlined } from '@ant-design/icons';
import { ref, onValue, get, update } from 'firebase/database';
import { database } from '../config/firebase';
import { useAuth } from '../context/AuthContext';
import { THEME } from '../theme';
import { generateId, asArray, bugunKey } from '../utils/crudHelpers';
import { calculateChildAge, formatChildBirthDate, getChildBirthDate, normalizeChildBirthDate, parseChildBirthDate } from '../utils/childDates';
import { denetimKaydiYaz } from '../utils/auditLog';
import { deleteCocukKaydi } from '../utils/childDelete';

const { Title, Text } = Typography;

// Mobildeki ChildListScreen.js + ChildFormScreen.js'in web karşılığı.
export default function ChildrenPage() {
  const { kullanici, kres } = useAuth();
  const { t } = useTranslation();
  const kresId = kres?.id || kullanici?.kresId;

  const [children, setChildren] = useState([]);
  const [loading, setLoading] = useState(true);
  const [siniflar, setSiniflar] = useState([]);
  const [veliler, setVeliler] = useState([]);
  const [ogrenciLimiti, setOgrenciLimiti] = useState(null);
  const [kurumKapasitesi, setKurumKapasitesi] = useState(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState(null);
  const [yeniBaslayan, setYeniBaslayan] = useState(false);
  const [uyumDurumu, setUyumDurumu] = useState('pasif');
  const [durum, setDurum] = useState('aktif');
  const [durumFilter, setDurumFilter] = useState('aktif');
  const [aramaMetni, setAramaMetni] = useState('');
  const [form] = Form.useForm();

  // ── Çocuk listesi (mobildeki ChildListScreen.js mantığı) ──────────
  useEffect(() => {
    if (!kresId) {
      setChildren([]);
      setLoading(false);
      return;
    }

    const cocukIndexRef = ref(database, `kresCocuklari/${kresId}`);
    const unsubscribe = onValue(cocukIndexRef, async (snapshot) => {
      const idsData = snapshot.val();
      if (!idsData) {
        setChildren([]);
        setLoading(false);
        return;
      }

      try {
        const cocukIds = Object.keys(idsData);
        const cocukResults = await Promise.all(
          cocukIds.map((id) => get(ref(database, `cocuklar/${id}`)).then((s) => (s.exists() ? { id, ...s.val() } : null)))
        );
        const cocuklarArr = cocukResults.filter(Boolean);

        const sinifIdSet = new Set();
        const veliIdSet = new Set();
        cocuklarArr.forEach((c) => {
          if (c.sinifId) sinifIdSet.add(c.sinifId);
          asArray(c.veliIds).forEach((vid) => vid && veliIdSet.add(vid));
        });

        const sinifResults = await Promise.all(
          Array.from(sinifIdSet).map((id) => get(ref(database, `siniflar/${id}`)).then((s) => (s.exists() ? [id, s.val()] : null)))
        );
        const siniflarMap = Object.fromEntries(sinifResults.filter(Boolean));

        Object.values(siniflarMap).forEach((sinif) => {
          asArray(sinif.ogretmenIds).forEach((oid) => oid && veliIdSet.add(oid));
        });

        const kullaniciResults = await Promise.all(
          Array.from(veliIdSet).map((id) => get(ref(database, `kullanicilar/${id}`)).then((s) => (s.exists() ? [id, s.val()] : null)))
        );
        const kullanicilarMap = Object.fromEntries(kullaniciResults.filter(Boolean));

        const liste = cocuklarArr
          .map((c) => {
            const sinif = c.sinifId ? siniflarMap[c.sinifId] : null;
            const birthDate = getChildBirthDate(c);

            const veliBilgileri = asArray(c.veliIds)
              .filter((vid) => kullanicilarMap[vid])
              .map((vid) => {
                const v = kullanicilarMap[vid];
                return { ad: `${v.ad || ''} ${v.soyad || ''}`.trim() || v.kullaniciAdi || vid, telefon: v.telefon || null };
              });

            let ogretmenAd = null;
            const ogretmenIds = sinif ? asArray(sinif.ogretmenIds) : [];
            if (ogretmenIds.length > 0) {
              const og = kullanicilarMap[ogretmenIds[0]];
              if (og) ogretmenAd = `${og.ad || ''} ${og.soyad || ''}`.trim() || og.kullaniciAdi || null;
            }

            return {
              id: c.id,
              ad: `${c.ad || ''} ${c.soyad || ''}`.trim() || c.ad || c.id,
              dogumTarihi: birthDate,
              yas: calculateChildAge(birthDate),
              sinifId: c.sinifId || null,
              sinifAd: sinif ? sinif.ad : c.sinifId || null,
              veliler: veliBilgileri,
              ogretmenAd,
              veliIds: c.veliIds || [],
              adres: c.adres || '',
              yeniBaslayan: c.yeniBaslayan === true || c.uyumTakibiAktif === true || c.uyumDurumu === 'aktif',
              uyumDurumu: c.uyumDurumu || (c.uyumTakibiAktif ? 'aktif' : 'pasif'),
              uyumBaslangicTarihi: c.uyumBaslangicTarihi || '',
              durum: c.durum === 'ayrildi' ? 'ayrildi' : 'aktif',
              ayrilmaTarihi: c.ayrilmaTarihi || '',
              createdAt: c.createdAt || null,
            };
          })
          .sort((a, b) => a.ad.localeCompare(b.ad, 'tr'));

        setChildren(liste);
        setLoading(false);
      } catch (error) {
        console.warn('Çocuk listesi çekme hatası:', error);
        setChildren([]);
        setLoading(false);
      }
    });

    return () => unsubscribe();
  }, [kresId]);

  // ── Form için sınıf + veli listesi (mobildeki ChildFormScreen.js) ─
  useEffect(() => {
    if (!kresId) {
      setSiniflar([]);
      setVeliler([]);
      return;
    }

    const sinifUnsub = onValue(ref(database, `kresSiniflari/${kresId}`), async (snap) => {
      if (!snap.exists()) {
        setSiniflar([]);
        return;
      }
      const ids = Object.keys(snap.val());
      const results = await Promise.all(ids.map((id) => get(ref(database, `siniflar/${id}`)).then((s) => (s.exists() ? { id, ...s.val() } : null))));
      setSiniflar(results.filter(Boolean));
    });

    const veliUnsub = onValue(ref(database, `kresKullanicilari/${kresId}/veliler`), async (snap) => {
      if (!snap.exists()) {
        setVeliler([]);
        return;
      }
      const ids = Object.keys(snap.val());
      const results = await Promise.all(ids.map((id) => get(ref(database, `kullanicilar/${id}`)).then((s) => (s.exists() ? { id, ...s.val() } : null))));
      setVeliler(results.filter(Boolean));
    });

    return () => {
      sinifUnsub();
      veliUnsub();
    };
  }, [kresId]);

  // Abonelik öğrenci limiti — mobildeki ChildFormScreen.js'teki aynı kontrol.
  useEffect(() => {
    if (!kresId) { setOgrenciLimiti(null); setKurumKapasitesi(null); return; }
    const unsub = onValue(ref(database, `abonelikler/${kresId}`), (snap) => {
      const abonelik = snap.val();
      setOgrenciLimiti(abonelik?.ogrenciLimiti ? Number(abonelik.ogrenciLimiti) : null);
    }, () => setOgrenciLimiti(null));
    const kurumUnsub = onValue(ref(database, `kresler/${kresId}`), (snap) => setKurumKapasitesi(Number(snap.val()?.kapasite) || null));
    return () => { unsub(); kurumUnsub(); };
  }, [kresId]);

  const aktifCocuklar = children.filter((c) => c.durum !== 'ayrildi');
  const etkinLimit = [ogrenciLimiti, kurumKapasitesi].filter((v) => v != null && v > 0).reduce((min, v) => Math.min(min, v), Infinity);
  const limitDoldu = Number.isFinite(etkinLimit) && aktifCocuklar.length >= etkinLimit;

  // Sınıf etiket renkleri: alfabetik sınıf sırasına göre mor, yeşil, turuncu, mavi döngüsü.
  const classColorPalette = [
    { bg: '#F3E8FF', border: '#DCC7FF', color: '#7C3AED' },
    { bg: '#DCFCE7', border: '#BBF7D0', color: '#15803D' },
    { bg: '#FFEDD5', border: '#FED7AA', color: '#C2410C' },
    { bg: '#DBEAFE', border: '#BFDBFE', color: '#1D4ED8' },
  ];
  const classColorMap = Object.fromEntries(
    [...siniflar].sort((a, b) => (a.ad || '').localeCompare(b.ad || '', 'tr'))
      .map((s, i) => [s.id, classColorPalette[i % classColorPalette.length]])
  );
  const gorunenCocuklar = children.filter((c) => {
    if (durumFilter === 'tumu') { /* devam */ }
    else if (durumFilter === 'ayrildi' && c.durum !== 'ayrildi') return false;
    else if (durumFilter !== 'ayrildi' && c.durum === 'ayrildi') return false;

    if (!aramaMetni.trim()) return true;
    const q = aramaMetni.trim().toLocaleLowerCase('tr');
    const veliAdlari = (c.veliler || []).map((v) => v.ad || '').join(' ');
    return `${c.ad || ''} ${c.sinifAd || ''} ${c.ogretmenAd || ''} ${veliAdlari}`.toLocaleLowerCase('tr').includes(q);
  });

  const openCreate = () => {
    if (limitDoldu) {
      message.error(`Öğrenci limitiniz doldu (${aktifCocuklar.length}/${etkinLimit}). Yeni öğrenci eklemek için abonelik / paket yükseltme talebi göndermeniz gerekiyor.`);
      return;
    }
    setEditingId(null);
    form.resetFields();
    setYeniBaslayan(false);
    setUyumDurumu('pasif');
    setDurum('aktif');
    setDrawerOpen(true);
  };

  const openEdit = (record) => {
    setEditingId(record.id);
    form.setFieldsValue({
      ad: record.ad,
      dogumTarihi: formatChildBirthDate(record.dogumTarihi) === 'Belirtilmemiş' ? '' : formatChildBirthDate(record.dogumTarihi),
      sinifId: record.sinifId,
      adres: record.adres,
      veliIds: record.veliIds,
      uyumBaslangicTarihi: record.uyumBaslangicTarihi || bugunKey(),
      ayrilmaTarihi: record.ayrilmaTarihi || bugunKey(),
    });
    setYeniBaslayan(record.yeniBaslayan);
    setUyumDurumu(record.uyumDurumu);
    setDurum(record.durum || 'aktif');
    setDrawerOpen(true);
  };

  const handleSave = async () => {
    let values;
    try {
      values = await form.validateFields();
    } catch {
      return;
    }

    const normalizedBirthDate = normalizeChildBirthDate(values.dogumTarihi);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(normalizedBirthDate)) {
      message.error('Doğum tarihini 15.05.2022 veya 2022-05-15 formatında gir.');
      return;
    }
    const uyumBaslangicTarihi = values.uyumBaslangicTarihi || bugunKey();
    if (yeniBaslayan && !/^\d{4}-\d{2}-\d{2}$/.test(uyumBaslangicTarihi)) {
      message.error('Uyum başlangıç tarihini 2026-06-26 formatında gir.');
      return;
    }
    const ayrilmaTarihi = values.ayrilmaTarihi || bugunKey();
    if (durum === 'ayrildi' && !/^\d{4}-\d{2}-\d{2}$/.test(ayrilmaTarihi)) {
      message.error('Ayrılma tarihini 2026-06-26 formatında gir.');
      return;
    }

    // Yeni çocuk eklerken abonelik öğrenci limiti aşılıyorsa engelle
    // (openCreate'de de kontrol var, burada aynı kontrol race-condition'a karşı ikinci güvence).
    if (!editingId && limitDoldu) {
      message.error(`Öğrenci limitiniz doldu (${aktifCocuklar.length}/${ogrenciLimiti}). Yeni öğrenci eklemek için abonelik / paket yükseltme talebi göndermeniz gerekiyor.`);
      return;
    }

    setSaving(true);
    try {
      const id = editingId || generateId();
      const existingSnap = editingId ? await get(ref(database, `cocuklar/${editingId}`)) : null;
      const existing = existingSnap?.exists?.() ? existingSnap.val() : {};
      const uyumAktif = yeniBaslayan && uyumDurumu !== 'tamamlandi';
      const seciliVeliIds = values.veliIds || [];
      const finalKresId = kresId || existing?.kresId || 'default-kres';

      const childPayload = {
        ...existing,
        ad: values.ad.trim(),
        dogumTarihi: normalizedBirthDate,
        sinifId: values.sinifId,
        kresId: finalKresId,
        adres: (values.adres || '').trim(),
        adresKonum: (values.adres || '').trim() !== (existing?.adres || '') ? null : existing?.adresKonum || null,
        veliIds: seciliVeliIds,
        yeniBaslayan,
        uyumTakibiAktif: uyumAktif,
        uyumBaslangicTarihi: yeniBaslayan ? uyumBaslangicTarihi : existing?.uyumBaslangicTarihi || '',
        uyumSureGun: 30,
        uyumDurumu: yeniBaslayan ? (uyumDurumu === 'tamamlandi' ? 'tamamlandi' : 'aktif') : 'pasif',
        durum,
        ayrilmaTarihi: durum === 'ayrildi' ? ayrilmaTarihi : '',
        createdAt: existing?.createdAt || Date.now(),
        updatedAt: Date.now(),
      };

      const updates = {
        [`cocuklar/${id}`]: childPayload,
        [`kresCocuklari/${finalKresId}/${id}`]: true,
        [`sinifCocuklari/${values.sinifId}/${id}`]: true,
      };

      if (existing?.kresId && existing.kresId !== finalKresId) updates[`kresCocuklari/${existing.kresId}/${id}`] = null;
      if (existing?.sinifId && existing.sinifId !== values.sinifId) updates[`sinifCocuklari/${existing.sinifId}/${id}`] = null;

      const oldParents = [...asArray(existing?.veliIds), existing?.veliId, existing?.parentId].filter(Boolean);
      oldParents.forEach((veliId) => {
        if (!seciliVeliIds.includes(veliId)) updates[`veliCocuklari/${veliId}/${id}`] = null;
      });
      seciliVeliIds.forEach((veliId) => {
        if (veliId) updates[`veliCocuklari/${veliId}/${id}`] = true;
      });

      await update(ref(database), updates);
      message.success(editingId ? t('children.saveSuccess') : t('children.created'));
      setDrawerOpen(false);

      denetimKaydiYaz({
        kresId: finalKresId,
        kullanici,
        islem: editingId ? 'guncelle' : 'ekle',
        modul: 'Çocuklar',
        hedef: childPayload.ad,
        detay: durum === 'ayrildi' ? 'Durum: Ayrıldı olarak işaretlendi' : '',
      });
    } catch (error) {
      console.error(error);
      message.error(t('children.saveError'));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (record) => {
    setDeletingId(record.id);
    try {
      await deleteCocukKaydi(record.id);
      message.success(t('children.deleteSuccess'));
      denetimKaydiYaz({
        kresId: kresId || 'default-kres',
        kullanici,
        islem: 'sil',
        modul: 'Çocuklar',
        hedef: record.ad,
        detay: 'Ayrıldı listesinden kalıcı olarak silindi',
      });
    } catch (error) {
      console.error(error);
      message.error(`Çocuk silinemedi. ${error?.message || ''}`);
    } finally {
      setDeletingId(null);
    }
  };


  const printColumns = [
    { title: 'Çocuk Adı Soyadı', dataIndex: 'ad', key: 'ad' },
    { title: 'Sınıf', dataIndex: 'sinifAd', key: 'sinifAd', render: (v) => v || '—' },
    { title: 'Doğum Tarihi', dataIndex: 'dogumTarihi', key: 'dogumTarihi', render: (v) => formatChildBirthDate(v) },
    { title: 'Veli', key: 'veliler', render: (_, r) => (r.veliler || []).map((v) => v.ad).join(', ') || '—' },
  ];

  const columns = [
    { title: 'Ad Soyad', dataIndex: 'ad', key: 'ad', render: (v) => <Space><span className="child-avatar">{(v || '?').charAt(0).toLocaleUpperCase('tr')}</span><Text strong>{v}</Text></Space> },
    { title: t('children.class'), dataIndex: 'sinifAd', key: 'sinifAd', render: (v, r) => v ? <Tag className="class-pill" style={classColorMap[r.sinifId] || classColorPalette[0]}><BookOutlined /> {v}</Tag> : <Text type="secondary">{t('children.notSpecified')}</Text> },
    { title: 'Yaş', dataIndex: 'yas', key: 'yas', render: (v) => <Space><CalendarOutlined className="table-icon" />{v || '—'}</Space> },
    { title: 'Öğretmen', dataIndex: 'ogretmenAd', key: 'ogretmenAd', render: (v) => v ? <Space><UserOutlined className="table-icon" />{v}</Space> : <Text type="secondary">Atanmamış</Text> },
    { title: t('children.parent'), key: 'veli', render: (_, r) => r.veliler.length ? <Tag className="parent-pill"><LinkOutlined /> {r.veliler.map((v) => v.ad).join(', ')}</Tag> : <Tag className="parent-pill unlinked"><LinkOutlined /> Bağlı değil</Tag> },
    { title: t('children.adaptation'), key: 'uyum', render: (_, r) => r.yeniBaslayan ? <Tag color={r.uyumDurumu === 'tamamlandi' ? 'purple' : 'green'}>{r.uyumDurumu === 'tamamlandi' ? 'Tamamlandı' : 'Aktif'}</Tag> : <Text type="secondary">—</Text> },
    { title: 'Durum', key: 'durum', render: (_, r) => r.durum === 'ayrildi' ? <Tag color="red">Ayrıldı{r.ayrilmaTarihi ? ` · ${formatChildBirthDate(r.ayrilmaTarihi)}` : ''}</Tag> : <Tag className="active-pill"><CheckCircleFilled /> {t('children.active')}</Tag> },
    { title: 'İşlemler', key: 'actions', width: 108, render: (_, r) => <Space size={2}><Button type="text" className="action-btn" icon={<EyeOutlined />} aria-label="Görüntüle" onClick={(e) => { e.stopPropagation(); openEdit(r); }} /><Button type="text" className="action-btn" icon={<EditOutlined />} aria-label="Düzenle" onClick={(e) => { e.stopPropagation(); openEdit(r); }} />{r.durum === 'ayrildi' && <Popconfirm title={t('children.deleteTitle')} description={t('children.deleteDesc')} okText={t('children.delete')} okButtonProps={{ danger: true }} cancelText="Vazgeç" onConfirm={(e) => { e?.stopPropagation(); handleDelete(r); }} onCancel={(e) => e?.stopPropagation()}><Button danger type="text" className="action-btn" icon={<DeleteOutlined />} loading={deletingId === r.id} onClick={(e) => e.stopPropagation()} /></Popconfirm>}</Space> },
  ];

  return (
    <div className="children-page">
      <style>{`
        .children-page { color: #17153b; }
        .children-page .children-head { display:flex; justify-content:space-between; align-items:flex-start; gap:16px; margin-bottom:20px; }
        .children-page .children-head h3 { margin:0 !important; font-weight:750; }
        .children-page .metric-grid { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:14px; margin:18px 0 22px; }
        .children-page .metric-card { border:1px solid #ece7ff; border-radius:18px; padding:17px 18px; display:flex; align-items:center; gap:14px; min-height:92px; box-shadow:0 4px 14px rgba(77,45,155,.04); }
        .children-page .metric-card.purple { background:linear-gradient(120deg,#f5edff,#fbf9ff); }
        .children-page .metric-card.blue { background:linear-gradient(120deg,#eff7ff,#fbfdff); border-color:#e3efff; }
        .children-page .metric-card.green { background:linear-gradient(120deg,#effcf4,#fbfffd); border-color:#e0f4e8; }
        .children-page .metric-card.orange { background:linear-gradient(120deg,#fff7ed,#fffdfa); border-color:#ffeddb; }
        .children-page .metric-icon { width:58px;height:58px;border-radius:17px;display:flex;align-items:center;justify-content:center;font-size:24px; }
        .children-page .purple .metric-icon {background:#eadbff;color:#722ed1}.children-page .blue .metric-icon {background:#dceeff;color:#1677ff}.children-page .green .metric-icon {background:#d8f7e4;color:#16a34a}.children-page .orange .metric-icon {background:#ffebd3;color:#d97706}
        .children-page .metric-value { font-size:25px; font-weight:800; line-height:1.1; }
        .children-page .metric-label { font-size:13px; margin-top:4px; font-weight:600; opacity:.8; }
        .children-page .table-toolbar { display:flex; justify-content:space-between; align-items:center; gap:12px; flex-wrap:wrap; margin-bottom:14px; }
        .children-page .toolbar-search { width:min(460px,100%); }
        .children-page .ant-table { border:1px solid #eee9ff; border-radius:16px; overflow:hidden; }
        .children-page .ant-table-thead > tr > th { background:#f4efff !important; color:#29214b; font-weight:700; }
        .children-page .ant-table-tbody > tr > td { border-bottom:1px solid #f0edfa; transition:background .15s; }
        .children-page .ant-table-tbody > tr:nth-child(even) > td { background:#faf8ff; }
        .children-page .ant-table-tbody > tr:hover > td { background:#f0eaff !important; }
        .children-page .child-avatar { display:inline-flex; width:36px;height:36px;border-radius:50%;align-items:center;justify-content:center;background:#eee3ff;color:#722ed1;font-weight:800;font-size:15px; }
        .children-page .class-pill { border-radius:999px;background:#f3eaff;color:#6f35c9;border:1px solid #e9dcff;padding:4px 10px;font-weight:600; }
        .children-page .parent-pill { border-radius:999px;background:#fff6e9;color:#b96b0b;border:1px solid #ffebd1;padding:4px 10px; }
        .children-page .parent-pill.unlinked { color:#b96b0b; }
        .children-page .active-pill { border:0;border-radius:999px;background:#e9f9ee;color:#159447;padding:4px 10px;font-weight:700; }
        .children-page .table-icon { color:#722ed1; }
        .children-page .action-btn { color:#5b35b5;border-radius:9px; }
        .children-page .action-btn:hover { background:#eee5ff;color:#722ed1; }
        @media(max-width:1050px){.children-page .metric-grid{grid-template-columns:repeat(2,minmax(0,1fr));}}
        @media print { @page { size: A4 landscape; margin: 8mm; } body * { visibility:hidden !important; } .children-print-area, .children-print-area * { visibility:visible !important; } .children-print-area { position:absolute !important; left:0 !important; top:0 !important; width:100% !important; max-width:100% !important; } .children-page .print-list-title { display:block !important; font-size:16pt !important; margin:0 0 5mm !important; } .children-page .children-head, .children-page .metric-grid, .children-page .table-toolbar, .children-page .ant-table-pagination, .children-page .action-btn, .children-page .screen-child-table { display:none !important; } .children-page .print-child-table { display:block !important; } .children-print-area .ant-table-container, .children-print-area table { width:100% !important; table-layout:auto !important; } .children-print-area .ant-table-content { overflow:visible !important; } .children-print-area th,.children-print-area td { padding:4px 5px !important; font-size:8pt !important; line-height:1.2 !important; white-space:normal !important; overflow-wrap:anywhere !important; } .children-print-area tr { break-inside:avoid !important; page-break-inside:avoid !important; } .children-print-area .ant-table { border:0 !important; } .children-print-area .ant-table-thead > tr > th { background:#eee !important; -webkit-print-color-adjust:exact; print-color-adjust:exact; } }\n.children-page .print-list-title { display:none; } .children-page .print-child-table { display:none; }\n        @media(max-width:640px){.children-page .metric-grid{grid-template-columns:1fr 1fr;gap:8px}.children-page .metric-card{padding:12px;min-height:75px}.children-page .metric-icon{width:42px;height:42px;font-size:19px}.children-page .metric-value{font-size:20px}.children-page .children-head{flex-direction:column}}
      `}</style>
      <div className="children-head">
        <div><Title level={3} style={{ margin: 0 }}>{t('children.title')}</Title><Text type="secondary">{t('children.subtitle', 'Kuruma kayıtlı çocukları yönetin, sınıflara atayın ve gelişimlerini takip edin.')}</Text></div>
        <Space wrap><Button icon={<PrinterOutlined />} onClick={() => window.print()}>Listeyi Yazdır</Button><Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>{t('children.add')}</Button></Space>
      </div>

      <div className="metric-grid">
        <div className="metric-card purple"><div className="metric-icon"><TeamOutlined /></div><div><div className="metric-value">{aktifCocuklar.length}</div><div className="metric-label">Aktif Çocuk</div></div></div>
        <div className="metric-card blue"><div className="metric-icon"><BookOutlined /></div><div><div className="metric-value">{siniflar.length}</div><div className="metric-label">Sınıf</div></div></div>
        <div className="metric-card green"><div className="metric-icon"><LinkOutlined /></div><div><div className="metric-value">{aktifCocuklar.filter(c => c.veliler?.length).length}</div><div className="metric-label">Velisi Bağlı</div></div></div>
        <div className="metric-card orange"><div className="metric-icon"><CalendarOutlined /></div><div><div className="metric-value">{aktifCocuklar.filter(c=>c.yeniBaslayan && c.uyumDurumu === 'aktif').length}</div><div className="metric-label">Uyum Takibinde</div></div></div>
      </div>

      {limitDoldu && (
        <div style={{ background: '#FFE8EE', border: '1px solid #FFC2D1', borderRadius: 10, padding: '10px 14px', marginBottom: 16, color: '#B3123A', fontWeight: 600, fontSize: 13 }}>
          ⚠️ Öğrenci limitiniz doldu ({aktifCocuklar.length}/{ogrenciLimiti}). Yeni öğrenci eklemek için abonelik / paket yükseltme talebi göndermeniz gerekiyor.
        </div>
      )}

      <div className="table-toolbar">
        <Segmented value={durumFilter} onChange={setDurumFilter} options={[{ label: `Aktif (${aktifCocuklar.length})`, value: 'aktif' },{ label: `Ayrılan (${children.length-aktifCocuklar.length})`, value: 'ayrildi' },{ label: `Tümü (${children.length})`, value: 'tumu' }]} />
        <Space wrap><Input className="toolbar-search" prefix={<SearchOutlined />} placeholder={t('children.search')} allowClear value={aramaMetni} onChange={(e)=>setAramaMetni(e.target.value)} /><Button icon={<FilterOutlined />} onClick={()=>{setAramaMetni('');setDurumFilter('aktif');}}>Filtreleri sıfırla</Button></Space>
      </div>

      <div className="children-print-area"><div className="print-list-title">Çocuk Listesi</div><div className="screen-child-table"><Table rowKey="id" loading={loading} columns={columns} dataSource={gorunenCocuklar} locale={{ emptyText: <Empty description={t('children.empty')} /> }} pagination={{ pageSize: 1000 }} scroll={{ x: 1100 }} /></div><div className="print-child-table"><Table rowKey="id" columns={printColumns} dataSource={gorunenCocuklar} pagination={false} /></div></div>

      <Drawer
        title={editingId ? t('children.edit') : t('children.new')}
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        width={460}
        extra={<Button type="primary" loading={saving} onClick={handleSave}>{editingId ? 'Güncelle' : 'Oluştur'}</Button>}
      >
        <Form form={form} layout="vertical">
          <Form.Item name="ad" label={t('children.name')} rules={[{ required: true, message: 'Ad soyad zorunlu' }]}>
            <Input placeholder="Örn: Ali Yılmaz" />
          </Form.Item>
          <Form.Item
            name="dogumTarihi"
            label={t('children.birth')}
            rules={[{ required: true, message: 'Doğum tarihi zorunlu' }]}
            extra="Kaydedilince sistem 2022-05-15 olarak saklar, ekranlarda 15.05.2022 gösterir."
          >
            <Input placeholder="15.05.2022" />
          </Form.Item>
          <Form.Item name="sinifId" label={t('children.class')} rules={[{ required: true, message: 'Sınıf seçimi zorunlu' }]}>
            <Select
              placeholder={siniflar.length === 0 ? t('children.noClass') : t('children.selectClass')}
              disabled={siniflar.length === 0}
              options={siniflar.map((s) => ({ value: s.id, label: `${s.ad} — ${s.yasGrubu}` }))}
            />
          </Form.Item>

          <div style={{ background: '#F4FBF5', border: '1px solid #DDEFE3', borderRadius: 14, padding: 14, marginBottom: 20 }}>
            <Text strong>🌱 Uyum Modülü</Text>
            <div style={{ color: THEME.muted, fontWeight: 600, fontSize: 13, marginTop: 4, marginBottom: 10 }}>
              Bu çocuk kreşe yeni başlayan öğrenci mi? Seçilirse 30 günlük uyum takibi öğretmen ve veli tarafında açılır.
            </div>
            <Radio.Group
              value={yeniBaslayan}
              onChange={(e) => {
                setYeniBaslayan(e.target.value);
                setUyumDurumu(e.target.value ? 'aktif' : 'pasif');
              }}
              optionType="button"
              buttonStyle="solid"
            >
              <Radio.Button value={false}>Mevcut öğrenci</Radio.Button>
              <Radio.Button value>Yeni başlayan</Radio.Button>
            </Radio.Group>

            {yeniBaslayan && (
              <div style={{ marginTop: 12 }}>
                <Form.Item name="uyumBaslangicTarihi" label="Uyum başlangıç tarihi" extra="30 gün sonunda aktif takip kapanır, kayıtlar veli geçmişinde kalır." style={{ marginBottom: 10 }}>
                  <Input placeholder="2026-06-26" />
                </Form.Item>
                {editingId && (
                  <Radio.Group value={uyumDurumu} onChange={(e) => setUyumDurumu(e.target.value)} optionType="button" buttonStyle="solid">
                    <Radio.Button value="aktif">Aktif</Radio.Button>
                    <Radio.Button value="tamamlandi">{t('children.completed')}</Radio.Button>
                  </Radio.Group>
                )}
              </div>
            )}
          </div>

          <Form.Item name="adres" label="Servis / Ev Adresi" extra="Servis kullanıyorsa buraya girilen adres, servisçinin rota ekranında konum/yol tarifi için kullanılır.">
            <Input.TextArea rows={3} placeholder="Örn: Muğla Mah. Deniz Sok. No:5 Bodrum" />
          </Form.Item>

          <Form.Item name="veliIds" label={t('children.parent')}>
            <Select
              mode="multiple"
              placeholder={veliler.length === 0 ? t('children.noParent') : t('children.selectParent')}
              disabled={veliler.length === 0}
              options={veliler.map((v) => ({ value: v.id, label: `${v.ad || ''} (${v.kullaniciAdi || '-'})` }))}
            />
          </Form.Item>

          {editingId && (
            <div style={{ background: '#FFF5F5', border: '1px solid #FFDCE0', borderRadius: 14, padding: 14 }}>
              <Text strong>🚪 Kayıt Durumu</Text>
              <div style={{ color: THEME.muted, fontWeight: 600, fontSize: 13, marginTop: 4, marginBottom: 10 }}>
                Çocuk kreşten ayrıldıysa kaydı silme — geçmiş yoklama/rapor verileri kalsın diye burada "Ayrıldı" olarak işaretle.
              </div>
              <Radio.Group value={durum} onChange={(e) => setDurum(e.target.value)} optionType="button" buttonStyle="solid">
                <Radio.Button value="aktif">Aktif</Radio.Button>
                <Radio.Button value="ayrildi">Ayrıldı</Radio.Button>
              </Radio.Group>

              {durum === 'ayrildi' && (
                <Form.Item name="ayrilmaTarihi" label="Ayrılma tarihi" style={{ marginTop: 12, marginBottom: 0 }}>
                  <Input placeholder="2026-06-26" />
                </Form.Item>
              )}
            </div>
          )}
        </Form>
      </Drawer>
    </div>
  );
}
