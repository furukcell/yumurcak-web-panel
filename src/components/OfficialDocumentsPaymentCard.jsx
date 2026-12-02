import React, { useEffect, useState } from 'react';
import { Alert, Button, Card, Form, Input, Select, Space, Tag, Typography, Upload, message } from 'antd';
import { CopyOutlined, DeleteOutlined, FilePdfOutlined, PrinterOutlined, UploadOutlined } from '@ant-design/icons';
import { onValue, ref as dbRef, set } from 'firebase/database';
import { deleteObject, getDownloadURL, ref as storageRef, uploadBytes } from 'firebase/storage';
import { database, storage } from '../config/firebase';

const { Text } = Typography;
const PATH = 'platformAyarlar/resmiBelgelerOdeme';
const FILE_PATH = 'resmiBelgelerOdeme/current.pdf';
const MAX_BYTES = 10 * 1024 * 1024;

const normalizeIban = (value) => String(value || '').replace(/\s+/g, '').toUpperCase();
const isValidTurkishIban = (value) => {
  const iban = normalizeIban(value);
  if (!/^TR\d{24}$/.test(iban)) return false;
  const rearranged = iban.slice(4) + iban.slice(0, 4);
  const numeric = [...rearranged].map(char => /[A-Z]/.test(char) ? String(char.charCodeAt(0) - 55) : char).join('');
  return BigInt(numeric) % 97n === 1n;
};

export default function OfficialDocumentsPaymentCard({ editable = false }) {
  const [data, setData] = useState({});
  const [busy, setBusy] = useState(false);
  const [documentForm] = Form.useForm();
  const [bankForm] = Form.useForm();

  useEffect(() => onValue(dbRef(database, PATH), snap => {
    const value = snap.val() || {};
    setData(value);
    bankForm.setFieldsValue({ hesapSahibi: value.hesapSahibi || '', iban: value.iban || '' });
    documentForm.setFieldsValue({ belgeTuru: value.belgeTuru || 'vergi_muafiyet', belgeAdi: value.belgeAdi || '' });
  }, () => message.error('Resmî belge ve ödeme bilgileri yüklenemedi.')), [bankForm, documentForm]);

  const saveBank = async () => {
    try {
      const values = await bankForm.validateFields(['hesapSahibi', 'iban']);
      const normalizedValues = { ...values, iban: normalizeIban(values.iban) };
      if (!isValidTurkishIban(normalizedValues.iban)) {
        bankForm.setFields([{ name: 'iban', errors: ['Geçerli bir TR IBAN gir.'] }]);
        return;
      }
      setBusy(true);
      await set(dbRef(database, PATH), { ...data, ...normalizedValues, updatedAt: Date.now() });
      message.success('Banka hesap bilgileri kaydedildi.');
    } catch (error) {
      if (!error?.errorFields) message.error(error?.message || 'Bilgiler kaydedilemedi.');
    } finally { setBusy(false); }
  };

  const uploadDocument = async (file) => {
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      message.error('Yalnızca PDF dosyası yükleyebilirsin.');
      return Upload.LIST_IGNORE;
    }
    if (file.size > MAX_BYTES) {
      message.error('PDF dosyası en fazla 10 MB olabilir.');
      return Upload.LIST_IGNORE;
    }
    try {
      const values = await documentForm.validateFields(['belgeTuru', 'belgeAdi']);
      setBusy(true);
      const target = storageRef(storage, FILE_PATH);
      await uploadBytes(target, file, { contentType: 'application/pdf', cacheControl: 'private, max-age=0, no-cache' });
      const url = await getDownloadURL(target);
      await set(dbRef(database, PATH), {
        ...data, ...values,
        belge: { url, path: FILE_PATH, dosyaAdi: file.name, boyut: file.size, belgeTuru: values.belgeTuru, belgeAdi: values.belgeAdi || '', yuklenmeTarihi: Date.now() },
        updatedAt: Date.now(),
      });
      message.success('Resmî belge yüklendi.');
    } catch (error) { message.error(error?.message || 'Belge yüklenemedi.'); }
    finally { setBusy(false); }
    return false;
  };

  const removeDocument = async () => {
    try {
      setBusy(true);
      if (data.belge?.path) await deleteObject(storageRef(storage, data.belge.path));
      const next = { ...data };
      delete next.belge;
      await set(dbRef(database, PATH), { ...next, updatedAt: Date.now() });
      message.success('Belge kaldırıldı.');
    } catch (error) { message.error(error?.message || 'Belge kaldırılamadı.'); }
    finally { setBusy(false); }
  };

  const copyIban = async () => {
    try { await navigator.clipboard.writeText(data.iban || ''); message.success('IBAN kopyalandı.'); }
    catch { message.error('IBAN kopyalanamadı.'); }
  };

  return <Card title="Resmî Belgeler ve Ödeme Bilgileri" style={{ marginTop: 20, borderRadius: 16 }} extra={editable ? <Tag color="purple">Süperadmin Yönetimi</Tag> : null}>
    <div style={{ marginBottom: 22 }}>
      <Text strong style={{ display: 'block', marginBottom: 10 }}>Vergi ve Resmî Belgeler</Text>
      {editable ? <>
        <Form form={documentForm} layout="vertical">
          <Form.Item name="belgeTuru" label="Belge türü" rules={[{ required: true }]}>
            <Select options={[{ value: 'vergi_muafiyet', label: 'Vergi Muafiyet Belgesi' }, { value: 'vergi_levhasi', label: 'Vergi Levhası' }, { value: 'diger', label: 'Diğer Resmî Belge' }]} />
          </Form.Item>
          <Form.Item name="belgeAdi" label="Belge adı" extra="İsteğe bağlı. Örn. Vergi Levhası 2026">
            <Input maxLength={100} placeholder="Belge adı" />
          </Form.Item>
        </Form>
        {data.belge ? <Alert type="success" showIcon message={data.belge.belgeAdi || data.belge.dosyaAdi || 'Mevcut belge'} description={`Yüklenme: ${new Date(data.belge.yuklenmeTarihi || 0).toLocaleDateString('tr-TR')}`} action={<Space><Button size="small" href={data.belge.url} target="_blank">Görüntüle</Button><Button danger size="small" icon={<DeleteOutlined />} disabled={busy} onClick={removeDocument}>Kaldır</Button></Space>} style={{ marginBottom: 12 }} /> : <Text type="secondary">Henüz belge yüklenmedi.</Text>}
        <Upload accept="application/pdf,.pdf" maxCount={1} showUploadList={false} beforeUpload={uploadDocument}>
          <Button icon={<UploadOutlined />} loading={busy}>{data.belge ? 'Belgeyi Değiştir (PDF)' : 'PDF Belgesi Yükle'}</Button>
        </Upload>
        <Text type="secondary" style={{ display: 'block', marginTop: 6 }}>PDF, en fazla 10 MB.</Text>
      </> : data.belge ? <Space wrap>
        <FilePdfOutlined style={{ fontSize: 24, color: '#cf1322' }} />
        <div><Text strong>{data.belge.belgeAdi || data.belge.dosyaAdi || 'Resmî Belge'}</Text><br/><Text type="secondary">{data.belge.belgeTuru === 'vergi_levhasi' ? 'Vergi Levhası' : data.belge.belgeTuru === 'diger' ? 'Diğer Resmî Belge' : 'Vergi Muafiyet Belgesi'}</Text></div>
        <Button type="primary" href={data.belge.url} target="_blank" rel="noopener noreferrer">Belgeyi Aç</Button>
        <Button icon={<PrinterOutlined />} onClick={() => { const w = window.open(data.belge.url, '_blank', 'noopener,noreferrer'); if (w) w.addEventListener('load', () => w.print()); }}>Yazdır</Button>
      </Space> : <Text type="secondary">Henüz resmî belge paylaşılmadı.</Text>}
    </div>
    <div style={{ borderTop: '1px solid #f0f0f0', paddingTop: 18 }}>
      <Text strong style={{ display: 'block', marginBottom: 10 }}>Banka Hesap Bilgileri</Text>
      {editable ? <Form form={bankForm} layout="vertical">
        <Form.Item name="hesapSahibi" label="Hesap sahibi adı soyadı" rules={[{ required: true, whitespace: true, message: 'Hesap sahibi bilgisini gir.' }]}>
          <Input maxLength={120} placeholder="Ad Soyad / Şirket Ünvanı" />
        </Form.Item>
        <Form.Item name="iban" label="IBAN" rules={[{ required: true, whitespace: true, message: 'IBAN bilgisini gir.' }, { pattern: /^TR(?:\s*\d){24}$/, message: 'Geçerli bir TR IBAN gir.' }]}>
          <Input maxLength={34} placeholder="TR00 0000 0000 0000 0000 0000 00" />
        </Form.Item>
        <Button type="primary" onClick={saveBank} loading={busy}>Banka Bilgilerini Kaydet</Button>
      </Form> : data.iban ? <Space direction="vertical" size={8} style={{ width: '100%' }}>
        <Text type="secondary">Hesap sahibi</Text><Text strong>{data.hesapSahibi || '—'}</Text>
        <Text type="secondary">IBAN</Text><Space wrap><Text strong copyable={{ text: data.iban }}>{data.iban}</Text><Button size="small" icon={<CopyOutlined />} onClick={copyIban}>IBAN'ı Kopyala</Button></Space>
      </Space> : <Text type="secondary">Banka hesap bilgileri henüz eklenmedi.</Text>}
    </div>
  </Card>;
}
