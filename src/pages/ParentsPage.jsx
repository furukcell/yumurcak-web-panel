import React, { useEffect, useState, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Typography, Table, Button, Drawer, Form, Input, Select, message, Empty, Tag, Popconfirm, Avatar, Space } from 'antd';
import { PlusOutlined, EyeInvisibleOutlined, EyeTwoTone, DeleteOutlined, EditOutlined, UserOutlined, PhoneOutlined, PrinterOutlined, WhatsAppOutlined, IdcardOutlined } from '@ant-design/icons';
import { ref, onValue, get, update } from 'firebase/database';
import { createUserWithEmailAndPassword, signOut } from 'firebase/auth';
import { database } from '../config/firebase';
import { useAuth } from '../context/AuthContext';
import { generateId, asArray } from '../utils/crudHelpers';
import { usernameToEmail, normalizeUsername } from '../utils/authHelpers';
import { getSecondaryAuth, releaseSecondaryAuth } from '../utils/secondaryAuth';
import { deleteKullaniciHesabi } from '../utils/userDelete';

const { Title, Text } = Typography;

function whatsappTelefonuDuzenle(value) {
  let digits = String(value || '').replace(/\\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.startsWith('0')) digits = '9' + digits;
  else if (digits.length === 10 && digits.startsWith('5')) digits = '90' + digits;
  return digits.length >= 10 && digits.length <= 15 ? digits : null;
}

function veliHesapMesaji(veli, okulAdi) {
  const cocukAdlari = (veli.cocuklar || []).map((c) => c.ad).filter((ad) => ad && ad !== '-');
  const ogrenciAdi = cocukAdlari.length ? cocukAdlari.join(', ') : 'öğrenciniz';
  return [
    `Merhaba ${veli.ad},`,
    '',
    `${ogrenciAdi} için Yumurcak Kreş mobil uygulamasındaki veli hesabınız oluşturulmuştur. 🎉`,
    '',
    'Çocuğunuzun günlük gelişimini, etkinliklerini, fotoğraflarını, duyuruları ve öğretmen bilgilendirmelerini artık uygulamamız üzerinden takip edebilirsiniz.',
    '',
    '📱 Uygulamayı indirmek için:',
    '',
    '🍎 iPhone (App Store):',
    'https://apps.apple.com/tr/app/yumurcak-kre%C5%9F/id6804193733',
    '',
    '🤖 Android (Google Play):',
    'https://play.google.com/store/apps/details?id=com.furukcell.yumurcakapp',
    '',
    '🔐 Veli Giriş Bilgileriniz',
    '',
    `Kullanıcı adı: ${veli.kullaniciAdi}`,
    'Şifre: 123456',
    '',
    '⚠️ Güvenliğiniz için uygulamaya ilk giriş yaptıktan sonra profil bölümünden şifrenizi değiştirmenizi öneririz.',
    '',
    'Keyifli kullanımlar dileriz. 🌸',
    '',
    okulAdi || 'Yumurcak Kreş',
  ].join('\n');
}

// Mobildeki VeliListScreen.js + VeliFormScreen.js'in web karşılığı.
export default function ParentsPage() {
  const { t } = useTranslation();
  const { kullanici, kres } = useAuth();
  const kresId = kres?.id || kullanici?.kresId;

  const [veliler, setVeliler] = useState([]);
  const [loading, setLoading] = useState(true);
  const [siniflar, setSiniflar] = useState([]);
  const [seciliSinifId, setSeciliSinifId] = useState(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState(null);
  const [aramaMetni, setAramaMetni] = useState('');
  const [form] = Form.useForm();

  // ── Sınıf filtresi listesi ──────────────────────────────────────
  useEffect(() => {
    if (!kresId) {
      setSiniflar([]);
      return;
    }
    const unsubscribe = onValue(ref(database, `kresSiniflari/${kresId}`), async (snap) => {
      const idsData = snap.val();
      if (!idsData) {
        setSiniflar([]);
        return;
      }
      const ids = Object.keys(idsData);
      const results = await Promise.all(ids.map((id) => get(ref(database, `siniflar/${id}`)).then((s) => (s.exists() ? { id, ...s.val() } : null))));
      setSiniflar(results.filter(Boolean).sort((a, b) => (a.ad || '').localeCompare(b.ad || '', 'tr')));
    });
    return () => unsubscribe();
  }, [kresId]);

  // ── Veli listesi (mobildeki VeliListScreen.js mantığı) ──────────
  useEffect(() => {
    if (!kresId) {
      setVeliler([]);
      setLoading(false);
      return;
    }

    const veliIndexRef = ref(database, `kresKullanicilari/${kresId}/veliler`);
    const cocukIndexRef = ref(database, `kresCocuklari/${kresId}`);

    let veliIds = [];
    let cocukIds = [];
    let veliLoaded = false;
    let cocukLoaded = false;

    async function buildList() {
      if (!veliLoaded || !cocukLoaded) return;
      try {
        const veliResults = await Promise.all(
          veliIds.map((id) => get(ref(database, `kullanicilar/${id}`)).then((s) => (s.exists() ? [id, s.val()] : null)))
        );
        const kullanicilarMap = Object.fromEntries(veliResults.filter(Boolean));

        const cocukResults = await Promise.all(
          cocukIds.map((id) => get(ref(database, `cocuklar/${id}`)).then((s) => (s.exists() ? [id, s.val()] : null)))
        );
        const cocuklarMap = Object.fromEntries(cocukResults.filter(Boolean));

        const sinifIdSet = new Set();
        Object.values(cocuklarMap).forEach((c) => {
          if (c.sinifId) sinifIdSet.add(c.sinifId);
        });

        const sinifResults = await Promise.all(
          Array.from(sinifIdSet).map((id) => get(ref(database, `siniflar/${id}`)).then((s) => (s.exists() ? [id, s.val()] : null)))
        );
        const siniflarMap = Object.fromEntries(sinifResults.filter(Boolean));

        const liste = veliIds
          .filter((id) => kullanicilarMap[id])
          .map((id) => {
            const v = kullanicilarMap[id];
            const bagliCocuklar = Object.entries(cocuklarMap)
              .filter(([, c]) => asArray(c.veliIds).includes(id))
              .map(([cocukId, c]) => {
                const sinif = c.sinifId ? siniflarMap[c.sinifId] : null;
                return {
                  id: cocukId,
                  ad: `${c.ad || ''} ${c.soyad || ''}`.trim() || '-',
                  sinifId: c.sinifId || null,
                  sinifAd: sinif ? sinif.ad : c.sinifId || null,
                };
              });

            return {
              id,
              ad: `${v.ad || ''} ${v.soyad || ''}`.trim() || v.kullaniciAdi || t('parents.unnamed'),
              kullaniciAdi: v.kullaniciAdi || '-',
              telefon: v.telefon || '-',
              cocuklar: bagliCocuklar,
              cocukSinifIds: bagliCocuklar.map((c) => c.sinifId).filter(Boolean),
            };
          })
          .sort((a, b) => a.ad.localeCompare(b.ad, 'tr'));

        setVeliler(liste);
        setLoading(false);
      } catch (error) {
        console.warn('Veli listesi çekme hatası:', error);
        setVeliler([]);
        setLoading(false);
      }
    }

    const veliUnsub = onValue(veliIndexRef, (snap) => {
      const data = snap.val();
      veliIds = data ? Object.keys(data) : [];
      veliLoaded = true;
      buildList();
    });
    const cocukUnsub = onValue(cocukIndexRef, (snap) => {
      const data = snap.val();
      cocukIds = data ? Object.keys(data) : [];
      cocukLoaded = true;
      buildList();
    });

    return () => {
      veliUnsub();
      cocukUnsub();
    };
  }, [kresId]);

  const filteredVeliler = useMemo(() => {
    if (!seciliSinifId) return veliler;
    return veliler.filter((v) => v.cocukSinifIds.includes(seciliSinifId));
  }, [veliler, seciliSinifId]);

  const openCreate = () => {
    setEditingId(null);
    form.resetFields();
    setDrawerOpen(true);
  };

  const openEdit = (record) => {
    setEditingId(record.id);
    form.setFieldsValue({ kullaniciAdi: record.kullaniciAdi, ad: record.ad, telefon: record.telefon === '-' ? '' : record.telefon, sifre: '' });
    setDrawerOpen(true);
  };

  const handleSave = async () => {
    let values;
    try {
      values = await form.validateFields();
    } catch {
      return;
    }

    setSaving(true);
    try {
      const id = editingId || generateId();
      const now = Date.now();
      // Yeni veli eklerken (editingId yok) henüz var olmayan bir id için get()
      // çağırmıyoruz: database.rules.json'daki .read kuralı admin.kresId'i
      // data.child('kresId').val() ile karşılaştırıyor, veri hiç yoksa bu null
      // olup koşul hep false'a düşüyor → permission_denied. Yeni kayıtta zaten
      // oldVeli'ye ihtiyacımız yok, boş obje yeterli.
      let oldVeli = {};
      if (editingId) {
        const veliSnap = await get(ref(database, `kullanicilar/${id}`));
        oldVeli = veliSnap.exists() ? veliSnap.val() || {} : {};
      }

      if (editingId && oldVeli.authUid && (values.sifre || '').trim()) {
        message.error(t('parents.authPassword'));
        setSaving(false);
        return;
      }

      const kaydedilenSifre = (values.sifre || '').trim() || oldVeli.sifre || '123456';
      if (kaydedilenSifre.length < 6) {
        message.error(t('parents.passwordMin'));
        setSaving(false);
        return;
      }

      const email = oldVeli.email || usernameToEmail(values.kullaniciAdi.trim());
      let authUid = oldVeli.authUid || null;

      if (!authUid) {
        const secondaryAuth = getSecondaryAuth('yumurcak-parent-create');
        const credential = await createUserWithEmailAndPassword(secondaryAuth, email, kaydedilenSifre);
        authUid = credential.user.uid;
        await signOut(secondaryAuth).catch(() => {});
        await releaseSecondaryAuth('yumurcak-parent-create');
      }

      const nextKresId = oldVeli.kresId || kresId || 'default-kres';
      const nextUsername = values.kullaniciAdi.trim();
      const cleanNewUsername = normalizeUsername(nextUsername);
      const cleanOldUsername = oldVeli.kullaniciAdi ? normalizeUsername(oldVeli.kullaniciAdi) : null;

      const updates = {};
      updates[`kullanicilar/${id}`] = {
        ...oldVeli,
        kullaniciAdi: nextUsername,
        sifre: kaydedilenSifre,
        ad: values.ad.trim(),
        telefon: (values.telefon || '').trim(),
        rol: 'veli',
        kresId: nextKresId,
        authUid,
        email,
        authProvider: 'firebase',
        authCreatedAt: oldVeli.authCreatedAt || now,
        authUpdatedAt: now,
        createdAt: oldVeli.createdAt || now,
        updatedAt: now,
      };
      updates[`authKullaniciIndex/${authUid}`] = id;
      updates[`kresKullanicilari/${nextKresId}/veliler/${id}`] = true;
      updates[`kullaniciKresleri/${id}/${nextKresId}`] = true;
      if (oldVeli.kresId && oldVeli.kresId !== nextKresId) updates[`kresKullanicilari/${oldVeli.kresId}/veliler/${id}`] = null;

      if (cleanNewUsername) updates[`kullaniciAdiIndex/${cleanNewUsername}`] = id;
      if (cleanOldUsername && cleanOldUsername !== cleanNewUsername) updates[`kullaniciAdiIndex/${cleanOldUsername}`] = null;

      await update(ref(database), updates);
      message.success(editingId ? t('parents.updated') : t('parents.saved'));
      setDrawerOpen(false);
    } catch (error) {
      console.error(error);
      if (error?.code === 'auth/email-already-in-use') {
        message.error(t('parents.authExists'));
      } else {
        message.error(`${t('parents.saveError')} ${error?.code || error?.message || ''}`);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (record) => {
    setDeletingId(record.id);
    try {
      await deleteKullaniciHesabi(record.id);
      message.success(t('parents.deleted'));
    } catch (error) {
      console.error(error);
      message.error(`${t('parents.deleteError')} ${error?.message || ''}`);
    } finally {
      setDeletingId(null);
    }
  };

  const columns = [
    { title: t('parents.name'), dataIndex: 'ad', key: 'ad', render: (v) => <Space size={10}><Avatar style={{ background: '#dcfce7', color: '#15803d', fontWeight: 700 }}>{(v || '?').charAt(0)}</Avatar><Text strong>{v}</Text></Space> },
    { title: t('parents.username'), dataIndex: 'kullaniciAdi', key: 'kullaniciAdi', render: (v) => <Tag bordered={false} color='green'><UserOutlined /> @{v}</Tag> },
    { title: t('parents.phone'), dataIndex: 'telefon', key: 'telefon', render: (v, record) => {
      const phone = whatsappTelefonuDuzenle(v);
      return <Space size={8}><span style={{ color: '#64748b' }}><PhoneOutlined style={{ marginRight: 8, color: '#16a34a' }} />{v}</span><Button type="text" size="small" disabled={!phone} title={phone ? 'WhatsApp sohbetini aç' : 'Geçerli telefon numarası yok'} icon={<WhatsAppOutlined style={{ color: '#25D366', fontSize: 18 }} />} onClick={(e) => { e.stopPropagation(); window.open(`https://wa.me/${phone}`, '_blank', 'noopener,noreferrer'); }} /><Button type="text" size="small" disabled={!phone || !record.kullaniciAdi || record.kullaniciAdi === '-'} title={phone ? 'Yumurcak hesap bilgilerini WhatsApp ile gönder' : 'Geçerli telefon numarası yok'} icon={<IdcardOutlined style={{ color: '#7c3aed', fontSize: 18 }} />} onClick={(e) => { e.stopPropagation(); const messageText = veliHesapMesaji(record, kres?.ad || kres?.isim || kres?.kurumAdi); window.open(`https://wa.me/${phone}?text=${encodeURIComponent(messageText)}`, '_blank', 'noopener,noreferrer'); }} /></Space>;
    } },
    {
      title: t('parents.children'),
      key: 'cocuklar',
      render: (_, r) =>
        r.cocuklar.length ? (
          <>
            {r.cocuklar.map((c) => (
              <Tag key={c.id} bordered={false} color={['purple','blue','green','orange'][r.cocuklar.indexOf(c)%4]} style={{ marginBottom: 4 }}>{c.ad}{c.sinifAd ? ` · ${c.sinifAd}` : ''}</Tag>
            ))}
          </>
        ) : (
          <Text type="secondary">{t('parents.noChildren')}</Text>
        ),
    },
    {
      title: '',
      key: 'sil',
      width: 48,
      render: (_, r) => (
        <Popconfirm
          title={t('parents.deleteTitle')}
          description={t('parents.deleteDesc')}
          okText={t('parents.delete')}
          okButtonProps={{ danger: true }}
          cancelText={t('parents.cancel')}
          onConfirm={(e) => {
            e?.stopPropagation();
            handleDelete(r);
          }}
          onCancel={(e) => e?.stopPropagation()}
        >
          <Button danger type="text" icon={<DeleteOutlined />} loading={deletingId === r.id} onClick={(e) => e.stopPropagation()} />
        </Popconfirm>
      ),
    },
  ];

  return (
    <div className="parents-page">
      <style>{`@media print { @page { size: A4 landscape; margin: 8mm; } body * { visibility:hidden !important; } .parents-print-area, .parents-print-area * { visibility:visible !important; } .parents-print-area { position:absolute !important; left:0 !important; top:0 !important; width:100% !important; max-width:100% !important; } .parents-page .print-list-title { display:block !important; font-size:16pt !important; margin:0 0 5mm !important; } .parents-page > div:first-of-type, .parents-page > .ant-space, .parents-print-area .ant-table-pagination { display:none !important; } .parents-print-area .ant-table-container, .parents-print-area table { width:100% !important; table-layout:auto !important; } .parents-print-area .ant-table-content { overflow:visible !important; } .parents-print-area th,.parents-print-area td { padding:4px 5px !important; font-size:8pt !important; line-height:1.2 !important; white-space:normal !important; overflow-wrap:anywhere !important; } .parents-print-area tr { break-inside:avoid !important; page-break-inside:avoid !important; } .parents-page .ant-table { border:0 !important; } .parents-page .ant-table-thead > tr > th { background:#eee !important; -webkit-print-color-adjust:exact; print-color-adjust:exact; } } .parents-page .print-list-title { display:none; }`}</style>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16 }}>
        <div>
          <Title level={3} style={{ margin: 0 }}>{t('parents.title')}</Title>
          <Text type="secondary">{t('parents.summary', { count: veliler.length })}</Text>
        </div>
        <Space><Button icon={<PrinterOutlined />} onClick={() => window.print()}>Listeyi Yazdır</Button><Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>{t('parents.add')}</Button></Space>
      </div>

      <Space wrap style={{ marginBottom: 16, width: '100%' }}>
        <Input.Search placeholder={t('parents.filter')} allowClear style={{ width: 320 }} value={aramaMetni} onChange={e=>setAramaMetni(e.target.value)} />
      <div style={{ maxWidth: 320 }}>
        <Select
          allowClear
          placeholder={t('parents.filter')}
          style={{ width: '100%' }}
          value={seciliSinifId}
          onChange={setSeciliSinifId}
          options={siniflar.map((s) => ({ value: s.id, label: s.ad }))}
        />
      </div></Space>

      <div className="parents-print-area"><div className="print-list-title">Veli Listesi</div><Table
        rowKey="id"
        loading={loading}
        columns={columns}
        dataSource={filteredVeliler}
        onRow={(record) => ({ onClick: () => openEdit(record), style: { cursor: 'pointer' } })}
        locale={{ emptyText: <Empty description={t('parents.empty')} /> }}
        pagination={{ pageSize: 1000 }}
      /></div>

      <Drawer
        title={editingId ? t('parents.edit') : t('parents.new')}
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        width={420}
        extra={<Button type="primary" loading={saving} onClick={handleSave}>{editingId ? t('parents.update') : t('parents.create')}</Button>}
      >
        <Form form={form} layout="vertical">
          <Form.Item name="kullaniciAdi" label={t('parents.username')} rules={[{ required: true, message: t('parents.usernameRequired') }]}>
            <Input placeholder={t('parents.usernamePlaceholder')} autoCapitalize="none" />
          </Form.Item>
          <Form.Item name="ad" label={t('parents.name')} rules={[{ required: true, message: t('parents.nameRequired') }]}>
            <Input placeholder={t('parents.namePlaceholder')} />
          </Form.Item>
          <Form.Item name="telefon" label={t('parents.phone')}>
            <Input placeholder={t('parents.phonePlaceholder')} />
          </Form.Item>
          <Form.Item
            name="sifre"
            label={t('parents.password')}
            extra={editingId ? t('parents.passwordKeep') : t('parents.passwordDefault')}
          >
            <Input.Password placeholder={editingId ? t('parents.passwordUnchanged') : t('parents.passwordDefaultShort')} iconRender={(visible) => (visible ? <EyeTwoTone /> : <EyeInvisibleOutlined />)} />
          </Form.Item>
        </Form>
      </Drawer>
    </div>
  );
}
