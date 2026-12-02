import React, { useEffect, useMemo, useState } from 'react';
import { Typography, Card, InputNumber, Button, Table, Tag, Modal, Form, Input, Space, message, Alert } from 'antd';
import { EditOutlined, SaveOutlined } from '@ant-design/icons';
import { onValue, ref, update, query, orderByChild, equalTo } from 'firebase/database';
import { database } from '../config/firebase';
import { useAuth } from '../context/AuthContext';
import { THEME } from '../theme';
import { denetimKaydiYaz } from '../utils/auditLog';

const { Title, Text } = Typography;
const money = (v) => `${Number(v || 0).toLocaleString('tr-TR')} ₺`;
const object = (v) => v && typeof v === 'object' && !Array.isArray(v) ? v : {};

export default function FeeSettingsPage() {
  const { kullanici } = useAuth();
  const kresId = kullanici?.kresId || kullanici?.kurumId || 'kres001';
  const [generalFee, setGeneralFee] = useState(0);
  const [overrides, setOverrides] = useState({});
  const [children, setChildren] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form] = Form.useForm();

  useEffect(() => {
    const feeUnsub = onValue(ref(database, `kresler/${kresId}/ucretTarifesi`), (snap) => {
      const data = object(snap.val());
      setGeneralFee(Number(data.genelAylikUcret) || 0);
      setOverrides(object(data.ogrenciUcretleri));
    }, () => message.error('Ücret tarifesi yüklenemedi.'));
    const childQuery = query(ref(database, 'cocuklar'), orderByChild('kresId'), equalTo(kresId));
    const childUnsub = onValue(childQuery, (snap) => {
      const rows = Object.entries(object(snap.val())).map(([id, c]) => ({ id, ...c, adSoyad: `${c.ad || ''} ${c.soyad || ''}`.trim() || c.ad || 'İsimsiz öğrenci' }))
        .filter((c) => c.durum !== 'ayrildi').sort((a, b) => a.adSoyad.localeCompare(b.adSoyad, 'tr'));
      setChildren(rows);
      setLoading(false);
    }, () => { setLoading(false); message.error('Öğrenci listesi yüklenemedi.'); });
    return () => { feeUnsub(); childUnsub(); };
  }, [kresId]);

  const saveGeneral = async () => {
    if (!(Number(generalFee) > 0)) { message.error('Genel aylık ücret sıfırdan büyük olmalı.'); return; }
    setSaving(true);
    try {
      await update(ref(database, `kresler/${kresId}/ucretTarifesi`), { genelAylikUcret: Number(generalFee), updatedAt: Date.now(), updatedBy: kullanici?.uid || kullanici?.id || '' });
      message.success('Genel kreş ücreti kaydedildi.');
      denetimKaydiYaz({ kresId, kullanici, islem: 'guncelle', modul: 'Ücret Tarifesi', hedef: 'Genel aylık ücret', detay: money(generalFee) });
    } catch { message.error('Genel ücret kaydedilemedi.'); }
    finally { setSaving(false); }
  };

  const openEdit = (child) => {
    const current = object(overrides[child.id]);
    setEditing(child);
    form.setFieldsValue({ ozelUcret: current.ozelUcret ?? null, indirim: current.indirim ?? 0, not: current.not || '' });
  };

  const saveOverride = async () => {
    let values;
    try { values = await form.validateFields(); } catch { return; }
    if (!editing) return;
    const custom = values.ozelUcret === null || values.ozelUcret === undefined || values.ozelUcret === '' ? null : Number(values.ozelUcret);
    const discount = Number(values.indirim || 0);
    if (custom !== null && custom < 0) { message.error('Özel ücret negatif olamaz.'); return; }
    if (discount < 0 || discount > (custom ?? generalFee)) { message.error('İndirim, uygulanacak ücretten büyük olamaz.'); return; }
    setSaving(true);
    try {
      const path = `kresler/${kresId}/ucretTarifesi/ogrenciUcretleri/${editing.id}`;
      if (custom === null && discount === 0 && !String(values.not || '').trim()) {
        await update(ref(database, path.split('/').slice(0, -1).join('/')), { [editing.id]: null });
      } else {
        await update(ref(database, path), { ozelUcret: custom, indirim: discount, not: String(values.not || '').trim(), updatedAt: Date.now() });
      }
      message.success(`${editing.adSoyad} için ücret tanımı kaydedildi.`);
      denetimKaydiYaz({ kresId, kullanici, islem: 'guncelle', modul: 'Ücret Tarifesi', hedef: editing.adSoyad, detay: `Özel ücret: ${custom === null ? 'Genel tarife' : money(custom)} · İndirim: ${money(discount)}` });
      setEditing(null);
    } catch { message.error('Öğrenci ücreti kaydedilemedi.'); }
    finally { setSaving(false); }
  };

  const rows = useMemo(() => children.map((c) => {
    const x = object(overrides[c.id]);
    const base = x.ozelUcret === null || x.ozelUcret === undefined || x.ozelUcret === '' ? generalFee : Number(x.ozelUcret);
    const discount = Number(x.indirim || 0);
    return { ...c, base, discount, final: Math.max(0, base - discount), custom: x.ozelUcret !== null && x.ozelUcret !== undefined && x.ozelUcret !== '' };
  }), [children, overrides, generalFee]);

  return <div>
    <div style={{ marginBottom: 18 }}>
      <Title level={3} style={{ margin: 0 }}>Ücret Tarifesi</Title>
      <Text type="secondary">Genel kreş ücretini belirleyin; öğrenciye özel ücret veya indirim tanımlayın.</Text>
    </div>
    <Card style={{ borderColor: THEME.border, marginBottom: 16 }}>
      <Title level={5} style={{ marginTop: 0 }}>Genel aylık kreş ücreti</Title>
      <Space.Compact style={{ width: '100%', maxWidth: 460 }}>
        <InputNumber min={0} precision={2} value={generalFee || null} onChange={(v) => setGeneralFee(Number(v) || 0)} placeholder="Örn. 7500" style={{ width: '100%' }} addonAfter="₺" />
        <Button type="primary" icon={<SaveOutlined />} loading={saving} onClick={saveGeneral}>Kaydet</Button>
      </Space.Compact>
      <Alert type="info" showIcon style={{ marginTop: 14 }} message="Yeni ödeme kaydı oluştururken bu ücret otomatik önerilir. Ücret değişikliği daha önce oluşturulmuş borçları geriye dönük değiştirmez." />
    </Card>
    <Card style={{ borderColor: THEME.border }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
        <div><Title level={5} style={{ margin: 0 }}>Öğrenci bazında ücretler</Title><Text type="secondary">Özel ücret veya indirim tanımlanmayan öğrenciler genel tarifeyi kullanır.</Text></div>
        <Tag color="purple">{rows.length} öğrenci</Tag>
      </div>
      <Table rowKey="id" loading={loading} dataSource={rows} pagination={{ pageSize: 10, showSizeChanger: false }} columns={[
        { title: 'Öğrenci', dataIndex: 'adSoyad', render: (v) => <Text strong>{v}</Text> },
        { title: 'Uygulanan tarife', render: (_, r) => r.custom ? <Tag color="blue">Özel ücret</Tag> : <Tag>Genel tarife</Tag> },
        { title: 'Ücret', dataIndex: 'base', render: money },
        { title: 'İndirim', dataIndex: 'discount', render: (v) => v ? <Text type="success">− {money(v)}</Text> : '—' },
        { title: 'Aylık net', dataIndex: 'final', render: (v) => <Text strong style={{ color: THEME.green }}>{money(v)}</Text> },
        { title: '', align: 'right', render: (_, r) => <Button icon={<EditOutlined />} onClick={() => openEdit(r)}>Düzenle</Button> },
      ]} />
    </Card>
    <Modal open={!!editing} title={editing ? `${editing.adSoyad} · Ücret tanımı` : ''} onCancel={() => setEditing(null)} onOk={saveOverride} confirmLoading={saving} okText="Kaydet" cancelText="Vazgeç" destroyOnHidden>
      {editing && <Form form={form} layout="vertical">
        <Alert type="info" showIcon style={{ marginBottom: 16 }} message={`Genel aylık ücret: ${money(generalFee)}. Özel ücret alanını boş bırakırsanız genel tarife uygulanır.`} />
        <Form.Item name="ozelUcret" label="Öğrenciye özel aylık ücret (₺)">
          <InputNumber min={0} precision={2} style={{ width: '100%' }} placeholder="Boş bırakılırsa genel ücret" />
        </Form.Item>
        <Form.Item name="indirim" label="Aylık indirim (₺)" rules={[{ validator: (_, v) => Number(v || 0) >= 0 ? Promise.resolve() : Promise.reject(new Error('İndirim negatif olamaz.')) }]}>
          <InputNumber min={0} precision={2} style={{ width: '100%' }} />
        </Form.Item>
        <Form.Item name="not" label="Açıklama"><Input.TextArea rows={2} placeholder="Örn. kardeş indirimi, erken kayıt..." /></Form.Item>
      </Form>}
    </Modal>
  </div>;
}
