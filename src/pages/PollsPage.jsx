import React, { useEffect, useMemo, useState } from 'react';
import { Avatar, Button, Card, Col, Divider, Drawer, Empty, Input, List, Modal, Popconfirm, Progress, Row, Segmented, Space, Spin, Statistic, Tag, Typography, message } from 'antd';
import { PlusOutlined, MinusCircleOutlined, DeleteOutlined, FormOutlined, SearchOutlined, BarChartOutlined, ClockCircleOutlined, TeamOutlined, CalendarOutlined, MessageOutlined, EyeOutlined, PauseCircleOutlined, PlayCircleOutlined, UserOutlined } from '@ant-design/icons';
import { ref, onValue, push, update, remove, query, orderByChild, equalTo } from 'firebase/database';
import { database } from '../config/firebase';
import { useAuth } from '../context/AuthContext';
import { useTranslation } from 'react-i18next';
import { THEME, cardStyle } from '../theme';

const { Title, Text, Paragraph } = Typography;
const obj = (v) => v && typeof v === 'object' && !Array.isArray(v) ? v : {};
const entries = (v) => Object.entries(obj(v)).map(([id, item]) => ({ id, ...obj(item) }));
const arr = (v) => Array.isArray(v) ? v : v && typeof v === 'object' ? Object.values(v) : v ? [v] : [];
const optionsOf = (v) => (typeof v === 'string' ? v.split('\n') : arr(v).map((x) => typeof x === 'string' ? x : x?.label || x?.text || x?.value || x?.baslik || '')).map((x) => String(x || '').trim()).filter(Boolean);
const answersOf = (p) => obj(p.cevaplar || p.answers || p.responses);
const answerValue = (v) => typeof v === 'string' || typeof v === 'number' ? String(v) : String(v?.secenek || v?.cevap || v?.answer || v?.value || v?.label || v?.yanit || '');
const dateOf = (v, locale) => v && !Number.isNaN(new Date(v).getTime()) ? new Date(v).toLocaleDateString(locale || 'tr-TR') : '—';
const optionId = () => `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

export default function PollsPage() {
  const { kullanici } = useAuth();
  const { t, i18n } = useTranslation();
  const kresId = kullanici?.kresId || kullanici?.kurumId || null;
  const [polls, setPolls] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [answersOpen, setAnswersOpen] = useState(false);
  const [baslik, setBaslik] = useState('');
  const [aciklama, setAciklama] = useState('');
  const [optionInputs, setOptionInputs] = useState([{ id: optionId(), value: 'Evet' }, { id: optionId(), value: 'Hayır' }]);

  useEffect(() => {
    setLoading(true);
    const target = kresId ? query(ref(database, 'anketler'), orderByChild('kresId'), equalTo(kresId)) : ref(database, 'anketler');
    const unsub = onValue(target, (snap) => {
      const list = entries(snap.val()).filter((p) => !kresId || !p.kresId || p.kresId === kresId || p.kurumId === kresId)
        .map((p) => ({ ...p, baslik: p.baslik || p.title || 'Anket', aciklama: p.aciklama || p.description || '', secenekler: optionsOf(p.secenekler || p.options || p.choices), cevaplar: answersOf(p) }))
        .sort((a, b) => Number(b.createdAt || b.updatedAt || 0) - Number(a.createdAt || a.updatedAt || 0));
      setPolls(list); setLoading(false);
    }, (error) => { console.error('Anketler yüklenemedi:', error); setPolls([]); setLoading(false); message.error('Anketler yüklenemedi. Erişim izinlerini kontrol edin.'); });
    return () => unsub();
  }, [kresId]);

  const activeCount = polls.filter((p) => p.aktif !== false).length;
  const inactiveCount = polls.length - activeCount;
  const totalAnswers = polls.reduce((n, p) => n + Object.keys(answersOf(p)).length, 0);
  const selected = polls.find((p) => p.id === selectedId) || polls[0] || null;
  useEffect(() => { if (selected && !selectedId) setSelectedId(selected.id); if (selectedId && !polls.some((p) => p.id === selectedId)) setSelectedId(polls[0]?.id || null); }, [polls, selectedId, selected]);

  const visible = useMemo(() => polls.filter((p) => {
    if (filter === 'active' && p.aktif === false) return false;
    if (filter === 'inactive' && p.aktif !== false) return false;
    const q = search.trim().toLocaleLowerCase('tr-TR');
    return !q || `${p.baslik} ${p.aciklama}`.toLocaleLowerCase('tr-TR').includes(q);
  }), [polls, filter, search]);

  const createPoll = async () => {
    const title = baslik.trim();
    const choices = optionInputs.map((x) => x.value.trim()).filter(Boolean);
    if (!title) return message.error(t('polls.titleRequired'));
    if (choices.length < 2) return message.error(t('polls.minTwoOptions'));
    setSaving(true);
    try {
      const created = await push(ref(database, 'anketler'), { kresId, kurumId: kresId, baslik: title, title, aciklama: aciklama.trim(), description: aciklama.trim(), secenekler: choices, options: choices, aktif: true, cevaplar: {}, createdAt: Date.now(), updatedAt: Date.now() });
      setBaslik(''); setAciklama(''); setOptionInputs([{ id: optionId(), value: 'Evet' }, { id: optionId(), value: 'Hayır' }]); setCreateOpen(false);
      if (created?.key) setSelectedId(created.key);
      message.success(t('polls.created'));
    } catch (e) { console.error(e); message.error(t('polls.createError')); } finally { setSaving(false); }
  };
  const toggleActive = async (p) => {
    if (!p?.id || busyId) return;
    setBusyId(p.id);
    try { await update(ref(database, `anketler/${p.id}`), { aktif: p.aktif === false, updatedAt: Date.now() }); }
    catch (e) { console.error(e); message.error(t('polls.statusError')); } finally { setBusyId(null); }
  };
  const deletePoll = async (p) => {
    if (!p?.id || busyId) return;
    setBusyId(p.id);
    try { await remove(ref(database, `anketler/${p.id}`)); if (selectedId === p.id) setSelectedId(null); message.success(t('polls.deleted')); }
    catch (e) { console.error(e); message.error(t('polls.deleteError')); } finally { setBusyId(null); }
  };

  const responseRows = selected ? Object.entries(answersOf(selected)).map(([id, value]) => {
    const v = obj(value);
    return { id, name: v.veliAdi || v.kullaniciAdi || v.adSoyad || v.ad || v.name || v.email || `Katılımcı ${id.slice(0, 6)}`, answer: answerValue(value), date: v.createdAt || v.tarih || v.timestamp };
  }) : [];

  return <div className="ym-polls-page" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
      <Space size={13}><Avatar shape="square" size={46} icon={<FormOutlined />} style={{ background: THEME.primarySoft, color: THEME.primary, borderRadius: 14 }} /><div><Title level={3} style={{ margin: 0 }}>Anketler</Title><Text type="secondary">Velilerden hızlı ve etkili geri bildirim alın.</Text></div></Space>
      <Button type="primary" size="large" icon={<PlusOutlined />} onClick={() => setCreateOpen(true)}>Yeni Anket</Button>
    </div>

    <Row gutter={[12, 12]}>
      <Col xs={12} lg={6}><Card style={cardStyle(THEME.primary)}><Statistic title="Toplam Anket" value={polls.length} prefix={<FormOutlined style={{ color: THEME.primary }} />} /></Card></Col>
      <Col xs={12} lg={6}><Card style={cardStyle(THEME.green)}><Statistic title="Aktif Anket" value={activeCount} prefix={<PlayCircleOutlined style={{ color: THEME.green }} />} /></Card></Col>
      <Col xs={12} lg={6}><Card style={cardStyle(THEME.orange)}><Statistic title="Pasif Anket" value={inactiveCount} prefix={<ClockCircleOutlined style={{ color: THEME.orange }} />} /></Card></Col>
      <Col xs={12} lg={6}><Card style={cardStyle(THEME.blue)}><Statistic title="Toplam Yanıt" value={totalAnswers} prefix={<MessageOutlined style={{ color: THEME.blue }} />} /></Card></Col>
    </Row>

    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
      <Segmented value={filter} onChange={setFilter} options={[{ label: 'Tümü', value: 'all' }, { label: <><PlayCircleOutlined /> Aktif</>, value: 'active' }, { label: <><ClockCircleOutlined /> Pasif</>, value: 'inactive' }]} />
      <Input allowClear prefix={<SearchOutlined />} placeholder="Anketlerde ara..." value={search} onChange={(e) => setSearch(e.target.value)} style={{ width: 300, maxWidth: '100%' }} />
    </div>

    <div className="ym-polls-layout" style={{ display: 'grid', gridTemplateColumns: 'minmax(300px, .82fr) minmax(0, 1.18fr)', gap: 16, alignItems: 'stretch' }}>
      <Card bordered={false} style={{ border: `1px solid ${THEME.border}`, borderRadius: 16, boxShadow: THEME.shadow, minHeight: 540 }} bodyStyle={{ padding: 12 }}>
        <div style={{ padding: '4px 8px 12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}><Text strong>Anket listesi</Text><Tag>{visible.length} kayıt</Tag></div>
        {loading ? <div style={{ padding: 50, textAlign: 'center' }}><Spin /></div> : visible.length === 0 ? <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={search ? 'Aramanızla eşleşen anket yok.' : t('polls.empty')} /> :
          <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>{visible.map((p) => {
            const active = p.aktif !== false, isSelected = selected?.id === p.id;
            return <button key={p.id} type="button" onClick={() => setSelectedId(p.id)} style={{ width: '100%', padding: 14, textAlign: 'left', cursor: 'pointer', borderRadius: 13, border: isSelected ? `1px solid ${THEME.primary}66` : `1px solid ${THEME.border}`, background: isSelected ? THEME.primarySoft : '#fff' }}>
              <div style={{ display: 'flex', gap: 11, alignItems: 'center' }}>
                <Avatar shape="square" size={42} icon={<FormOutlined />} style={{ background: '#F1ECFF', color: THEME.primary, borderRadius: 12 }} />
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}><Text strong ellipsis style={{ flex: 1 }}>{p.baslik}</Text><Tag color={active ? 'success' : 'default'}>{active ? 'Aktif' : 'Pasif'}</Tag></div>
                  <Space size={12} style={{ marginTop: 6 }}><Text type="secondary" style={{ fontSize: 11 }}><CalendarOutlined /> {dateOf(p.createdAt, i18n.language)}</Text><Text type="secondary" style={{ fontSize: 11 }}><MessageOutlined /> {Object.keys(answersOf(p)).length} yanıt</Text></Space>
                </div>
              </div>
            </button>;
          })}</div>}
      </Card>

      <Card bordered={false} style={{ border: `1px solid ${THEME.border}`, borderRadius: 16, boxShadow: THEME.shadow, minHeight: 540 }} bodyStyle={{ padding: 0 }}>
        {!selected ? <div style={{ minHeight: 500, display: 'grid', placeItems: 'center' }}><Empty description="Detaylarını görmek için bir anket seçin." /></div> : <>
          <div style={{ padding: '20px 22px 16px', borderBottom: `1px solid ${THEME.border}` }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
              <Space align="start" size={12}><Avatar shape="square" size={48} icon={<FormOutlined />} style={{ background: THEME.primarySoft, color: THEME.primary, borderRadius: 14 }} /><div><Title level={4} style={{ margin: '1px 0 7px' }}>{selected.baslik}</Title><Space wrap size={12}><Text type="secondary" style={{ fontSize: 12 }}><CalendarOutlined /> Oluşturma: {dateOf(selected.createdAt, i18n.language)}</Text><Text type="secondary" style={{ fontSize: 12 }}><TeamOutlined /> Hedef: Veliler</Text></Space></div></Space>
              <Space wrap><Tag color={selected.aktif !== false ? 'success' : 'default'}>{selected.aktif !== false ? 'Aktif' : 'Pasif'}</Tag><Button shape="circle" icon={selected.aktif !== false ? <PauseCircleOutlined /> : <PlayCircleOutlined />} loading={busyId === selected.id} onClick={() => toggleActive(selected)} /><Popconfirm title={t('polls.deleteConfirm')} okText={t('common.delete')} cancelText={t('common.cancel')} okButtonProps={{ danger: true }} onConfirm={() => deletePoll(selected)}><Button danger shape="circle" icon={<DeleteOutlined />} loading={busyId === selected.id} /></Popconfirm></Space>
            </div>
            {selected.aciklama && <Paragraph type="secondary" style={{ margin: '12px 0 0 60px' }}>{selected.aciklama}</Paragraph>}
          </div>
          <div style={{ padding: '12px 20px', borderBottom: `1px solid ${THEME.border}`, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}><Tag color="processing"><BarChartOutlined /> Sonuçlar</Tag><Button type="link" icon={<TeamOutlined />} onClick={() => setAnswersOpen(true)}>Yanıtlar ({responseRows.length})</Button></div>
          <div style={{ padding: 20 }}>
            {selected.secenekler.length === 0 ? <Empty description={t('polls.noOptions')} /> : <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>{selected.secenekler.map((label, i) => {
              const count = Object.values(answersOf(selected)).filter((a) => answerValue(a) === label).length;
              const percent = responseRows.length ? Math.round(count / responseRows.length * 100) : 0;
              return <div key={`${selected.id}-${i}`} style={{ padding: '14px 15px', border: `1px solid ${THEME.border}`, borderRadius: 12 }}><div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, marginBottom: 9 }}><Text strong>{i + 1}. {label}</Text><Text type="secondary"><strong style={{ color: THEME.text }}>%{percent}</strong>　({count})</Text></div><Progress percent={percent} showInfo={false} strokeColor={THEME.primary} trailColor={THEME.primarySoft} strokeWidth={9} /></div>;
            })}</div>}
            <Divider />
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}><div><Text strong>Katılımcı yanıtları</Text><br /><Text type="secondary" style={{ fontSize: 12 }}>Yanıt veren velilerin listesini görüntüleyin.</Text></div><Button icon={<EyeOutlined />} onClick={() => setAnswersOpen(true)}>Yanıtları Gör</Button></div>
          </div>
        </>}
      </Card>
    </div>

    <Modal title={<Space><PlusOutlined /> Yeni Anket Oluştur</Space>} open={createOpen} onCancel={() => setCreateOpen(false)} onOk={createPoll} okText="Anketi Oluştur" cancelText={t('common.cancel')} confirmLoading={saving} width={680} destroyOnClose>
      <div style={{ paddingTop: 12 }}><Text strong>{t('polls.titleLabel')}</Text><Input size="large" value={baslik} onChange={(e) => setBaslik(e.target.value)} placeholder={t('polls.titlePlaceholder')} style={{ marginTop: 7, marginBottom: 16 }} /><Text strong>{t('polls.descriptionOptional')}</Text><Input.TextArea rows={3} value={aciklama} onChange={(e) => setAciklama(e.target.value)} placeholder={t('polls.descriptionPlaceholder')} style={{ marginTop: 7, marginBottom: 16 }} /><Text strong>{t('polls.options')}</Text>
        <div style={{ marginTop: 8 }}>{optionInputs.map((opt, i) => <Space key={opt.id} style={{ display: 'flex', marginBottom: 8 }}><Input value={opt.value} onChange={(e) => setOptionInputs((prev) => prev.map((x) => x.id === opt.id ? { ...x, value: e.target.value } : x))} placeholder={`${i + 1}. ${t('polls.optionPlaceholder')}`} /><Button danger type="text" icon={<MinusCircleOutlined />} onClick={() => setOptionInputs((prev) => prev.length <= 2 ? (message.warning(t('polls.minTwoOptions')), prev) : prev.filter((x) => x.id !== opt.id))} /></Space>)}</div>
        <Button icon={<PlusOutlined />} onClick={() => setOptionInputs((prev) => [...prev, { id: optionId(), value: '' }])}>Seçenek Ekle</Button>
      </div>
    </Modal>

    <Drawer title={<Space><TeamOutlined /> Yanıtlar ({responseRows.length})</Space>} open={answersOpen} onClose={() => setAnswersOpen(false)} width={520}>
      {responseRows.length === 0 ? <Empty description="Bu ankete henüz yanıt verilmemiş." /> : <List dataSource={responseRows} renderItem={(row, i) => <List.Item><List.Item.Meta avatar={<Avatar icon={<UserOutlined />} style={{ background: THEME.primarySoft, color: THEME.primary }} />} title={<Text strong>{row.name}</Text>} description={<><Text type="secondary" style={{ fontSize: 12 }}>Yanıt {i + 1}</Text><br /><Text>{row.answer || 'Yanıt içeriği bulunamadı'}</Text></>} /></List.Item>} />}
    </Drawer>
    <style>{`@media (max-width: 1000px) { .ym-polls-layout { grid-template-columns: minmax(0, 1fr) !important; } }`}</style>
  </div>;
}
