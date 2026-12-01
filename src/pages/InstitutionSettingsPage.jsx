import React, { useEffect, useState } from 'react';
import { Typography, Input, Button, Upload, message, Spin, Card } from 'antd';
import { CameraOutlined, DeleteOutlined, DownloadOutlined } from '@ant-design/icons';
import { ref, get, update } from 'firebase/database';
import { ref as storageRef, uploadBytes, getDownloadURL } from 'firebase/storage';
import { database, storage } from '../config/firebase';
import { useAuth } from '../context/AuthContext';
import { THEME } from '../theme';
import { useNavigate } from 'react-router-dom';
import { kurumVerisiniDisaAktar } from '../utils/institutionDataExport';
import { useTranslation } from 'react-i18next';

const { Title, Text, Paragraph } = Typography;

function buildAdminName(user) {
  return `${user?.ad || ''} ${user?.soyad || ''}`.trim() || user?.kullaniciAdi || '';
}

// Mobildeki AdminInstitutionSettingsScreen.js'in web karşılığı.
export default function InstitutionSettingsPage() {
  const { kullanici } = useAuth();
  const { t } = useTranslation();
  const kresId = kullanici?.kresId || 'kres001';
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [logoUrl, setLogoUrl] = useState('');
  const [exporting, setExporting] = useState(false);

  const [form, setForm] = useState({ ad: '', adres: '', telefon: '', email: '', yoneticiAd: '', yoneticiTelefon: '', whatsapp: '', website: '', calismaSaatleri: '', not: '', ibanAdSoyad: '', iban: '' });

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const snap = await get(ref(database, `kresler/${kresId}`));
        const data = snap.val() || {};
        if (!mounted) return;
        setLogoUrl(data.logoUrl || '');
        setForm({
          ad: data.ad || '', adres: data.adres || '', telefon: data.telefon || '', email: data.email || '',
          yoneticiAd: data.yoneticiAd || buildAdminName(kullanici), yoneticiTelefon: data.yoneticiTelefon || kullanici?.telefon || '',
          whatsapp: data.whatsapp || data.telefon || '', website: data.website || '', calismaSaatleri: data.calismaSaatleri || '', not: data.not || '',\n          ibanAdSoyad: data.ibanAdSoyad || '', iban: data.iban || data.IBAN || data.bankaIban || data.hesapIban || '',
        });
      } catch {
        message.error(t('institution.loadError'));
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => { mounted = false; };
  }, [kresId]);

  const setValue = (key, value) => setForm((prev) => ({ ...prev, [key]: value }));

  const save = async () => {
    if (!form.ad.trim()) { message.error(t('institution.required')); return; }
    setSaving(true);
    try {
      await update(ref(database, `kresler/${kresId}`), {
        ...form,
        ad: form.ad.trim(), adres: form.adres.trim(), telefon: form.telefon.trim(), email: form.email.trim(),
        yoneticiAd: form.yoneticiAd.trim(), yoneticiTelefon: form.yoneticiTelefon.trim(), whatsapp: form.whatsapp.trim(),
        website: form.website.trim(), calismaSaatleri: form.calismaSaatleri.trim(), not: form.not.trim(),\n        ibanAdSoyad: form.ibanAdSoyad.trim(), iban: form.iban.trim().replace(/\\s+/g, '').toUpperCase(),
        yoneticiId: kullanici?.uid || kullanici?.id || '', updatedAt: Date.now(),
      });
      message.success(t('institution.saved'));
    } catch {
      message.error(t('institution.saveError'));
    } finally {
      setSaving(false);
    }
  };

  const handleLogoUpload = async (file) => {
    setUploadingLogo(true);
    try {
      const fileRef = storageRef(storage, `kurumLogolari/${kresId}.jpg`);
      await uploadBytes(fileRef, file, { contentType: file.type || 'image/jpeg' });
      const downloadUrl = await getDownloadURL(fileRef);
      await update(ref(database, `kresler/${kresId}`), { logoUrl: downloadUrl, logoUpdatedAt: Date.now(), updatedAt: Date.now() });
      setLogoUrl(downloadUrl);
      message.success(t('institution.photoUpdated'));
    } catch {
      message.error(t('institution.photoError'));
    } finally {
      setUploadingLogo(false);
    }
    return false; // antd Upload'un kendi yüklemesini engelle, biz manuel yapıyoruz
  };

  const removeLogo = async () => {
    try {
      await update(ref(database, `kresler/${kresId}`), { logoUrl: '', updatedAt: Date.now() });
      setLogoUrl('');
      message.success(t('institution.removed'));
    } catch {
      message.error(t('institution.removeError'));
    }
  };

  const handleExport = async () => {
    setExporting(true);
    try {
      const sonuc = await kurumVerisiniDisaAktar(kresId, form.ad || 'Kurum');
      message.success(
        `Excel indirildi: ${sonuc.cocukSayisi} çocuk, ${sonuc.veliSayisi} veli, ${sonuc.ogretmenSayisi} öğretmen, ${sonuc.odemeSayisi} ödeme kaydı.`
      );
    } catch (error) {
      console.error(error);
      message.error(t('institution.exportError'));
    } finally {
      setExporting(false);
    }
  };

  if (loading) return <div style={{ textAlign: 'center', padding: 60 }}><Spin size="large" /></div>;

  return (
    <div>
      <div style={{ background: THEME.primary, borderRadius: 20, padding: '24px', textAlign: 'center', marginBottom: 20 }}>
        <div style={{ width: 84, height: 84, borderRadius: 42, background: 'rgba(255,255,255,0.16)', margin: '0 auto 10px', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
          {logoUrl ? <img src={logoUrl} alt="logo" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <span style={{ fontSize: 36 }}>🏫</span>}
        </div>
        <Title level={3} style={{ color: '#fff', margin: 0 }}>{t('institution.title')}</Title>
        <Text style={{ color: 'rgba(255,255,255,0.82)' }}>{t('institution.subtitle')}</Text>
        <div style={{ marginTop: 10, display: 'flex', gap: 16, justifyContent: 'center' }}>
          <Upload showUploadList={false} beforeUpload={handleLogoUpload} accept="image/*">
            <Button type="link" loading={uploadingLogo} icon={<CameraOutlined />} style={{ color: '#fff', fontWeight: 700 }}>{logoUrl ? t('institution.changePhoto') : t('institution.addPhoto')}</Button>
          </Upload>
          {logoUrl && <Button type="link" icon={<DeleteOutlined />} onClick={removeLogo} style={{ color: '#FFD9DF', fontWeight: 700 }}>{t('institution.remove')}</Button>}
        </div>
      </div>

      <Card style={{ marginBottom: 16, borderColor: THEME.border }}>
        <Text strong>{t('institution.legal')}</Text>
        <Paragraph type="secondary" style={{ marginTop: 4, marginBottom: 10 }}>{t('institution.legalDesc')}</Paragraph>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <Button block onClick={() => navigate('/yasal-belgeler?doc=terms')}>{t('institution.terms')}</Button>
          <Button block onClick={() => navigate('/yasal-belgeler?doc=privacy')}>{t('institution.privacy')}</Button>
          <Button block onClick={() => navigate('/yasal-belgeler?doc=kvkk')}>{t('institution.kvkk')}</Button>
        </div>
      </Card>

      <Card style={{ marginBottom: 16, borderColor: THEME.border }}>
        <Text strong>{t('institution.backup')}</Text>
        <Paragraph type="secondary" style={{ marginTop: 4, marginBottom: 10 }}>
          {t('institution.backupDesc')}
        </Paragraph>
        <Button block icon={<DownloadOutlined />} loading={exporting} onClick={handleExport}>
          Tüm Kurum Verilerini Dışa Aktar (Excel)
        </Button>
      </Card>

      <FormField label={t('institution.name')} value={form.ad} onChange={(v) => setValue('ad', v)} placeholder="Yumurcak Kreş" />
      <FormField label={t('institution.address')} value={form.adres} onChange={(v) => setValue('adres', v)} placeholder="Mahalle, cadde, no..." multiline />
      <FormField label={t('institution.phone')} value={form.telefon} onChange={(v) => setValue('telefon', v)} placeholder="05xx xxx xx xx" />
      <FormField label={t('institution.email')} value={form.email} onChange={(v) => setValue('email', v)} placeholder="info@..." />
      <FormField label={t('institution.adminName')} value={form.yoneticiAd} onChange={(v) => setValue('yoneticiAd', v)} placeholder="Yönetici adı soyadı" />
      <FormField label={t('institution.adminPhone')} value={form.yoneticiTelefon} onChange={(v) => setValue('yoneticiTelefon', v)} placeholder="05xx xxx xx xx" />
      <FormField label={t('institution.whatsapp')} value={form.whatsapp} onChange={(v) => setValue('whatsapp', v)} placeholder="05xx xxx xx xx" />
      <FormField label={t('institution.website')} value={form.website} onChange={(v) => setValue('website', v)} placeholder="https://..." />
      <FormField label={t('institution.hours')} value={form.calismaSaatleri} onChange={(v) => setValue('calismaSaatleri', v)} placeholder="08:00 - 18:00" />
      <FormField label={t('institution.note')} value={form.not} onChange={(v) => setValue('not', v)} placeholder="Servis, kayıt, görüşme notu..." multiline />\n\n      <Card style={{ marginBottom: 16, borderColor: THEME.border }}>\n        <Title level={4} style={{ marginTop: 0 }}>Banka / IBAN Bilgileri</Title>\n        <Paragraph type=\"secondary\">Velilerin ödeme ekranında görüntüleyebileceği hesap bilgileri.</Paragraph>\n        <FormField label=\"Hesap sahibi adı soyadı\" value={form.ibanAdSoyad} onChange={(v) => setValue('ibanAdSoyad', v)} placeholder=\"Ad Soyad\" />\n        <FormField label=\"IBAN\" value={form.iban} onChange={(v) => setValue('iban', v)} placeholder=\"TR00 0000 0000 0000 0000 0000 00\" />\n      </Card>

      <Button type="primary" block loading={saving} onClick={save} style={{ height: 46, marginTop: 8 }}>{t('institution.save')}</Button>
    </div>
  );
}

function FormField({ label, value, onChange, placeholder, multiline }) {
  return (
    <div style={{ marginBottom: 14 }}>
      <Text strong style={{ display: 'block', marginBottom: 6 }}>{label}</Text>
      {multiline ? (
        <Input.TextArea rows={3} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} />
      ) : (
        <Input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} />
      )}
    </div>
  );
}
