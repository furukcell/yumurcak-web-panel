import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Typography, List, Button, Drawer, Form, Input, Switch, Tag, message, Empty, Space, Card, Segmented, Statistic, Popconfirm, Modal, Table, Progress } from 'antd';
import { PlusOutlined, EditOutlined, DeleteOutlined, NotificationOutlined, TeamOutlined, ReadOutlined, UserOutlined, ExclamationCircleOutlined, BellOutlined, SendOutlined, EyeOutlined } from '@ant-design/icons';
import { ref, onValue, get, set, push, remove, query, orderByChild, equalTo } from 'firebase/database';
import { database, functions } from '../config/firebase';
import { httpsCallable } from 'firebase/functions';
import { useAuth } from '../context/AuthContext';
import { THEME } from '../theme';
import { createRoleNotification, createUserNotification } from '../utils/notificationCenter';

const { Title, Text, Paragraph } = Typography;

const getTargetOptions = (t) => [
  { key: 'all', label: t('announcements.all'), icon: <TeamOutlined /> },
  { key: 'veli', label: 'Tüm Veliler', icon: <UserOutlined /> },
  { key: 'ogretmen', label: t('announcements.teachers'), icon: <ReadOutlined /> },
  { key: 'sinif', label: 'Sınıf Velileri', icon: <TeamOutlined /> },
];

export default function AnnouncementsPage() {
  const { t } = useTranslation();
  const { kullanici, kres } = useAuth();
  const kresId = kres?.id || kullanici?.kresId || 'default-kres';
  const [announcements, setAnnouncements] = useState([]);
  const [loading, setLoading] = useState(true);
  const [classes, setClasses] = useState([]);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [targetRole, setTargetRole] = useState('all');
  const [selectedClassId, setSelectedClassId] = useState('');
  const [listFilter, setListFilter] = useState('all');
  const [readStatsOpen, setReadStatsOpen] = useState(false);
  const [readStatsLoading, setReadStatsLoading] = useState(false);
  const [readStats, setReadStats] = useState(null);
  const [selectedAnnouncement, setSelectedAnnouncement] = useState(null);
  const [readStatsFilter, setReadStatsFilter] = useState('all');
  const [form] = Form.useForm();
  const TARGET_OPTIONS = getTargetOptions(t);

  useEffect(() => {
    if (!kresId) { setAnnouncements([]); setLoading(false); return; }
    const q = query(ref(database, 'duyurular'), orderByChild('kresId'), equalTo(kresId));
    const unsubscribe = onValue(q, (snap) => {
      const data = snap.val();
      const list = data ? Object.entries(data).map(([id, val]) => ({ id, ...val })) : [];
      list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      setAnnouncements(list); setLoading(false);
    }, () => { setAnnouncements([]); setLoading(false); });
    return () => unsubscribe();
  }, [kresId]);

  useEffect(() => {
    (async () => {
      try {
        const q = query(ref(database, 'siniflar'), orderByChild('kresId'), equalTo(kresId));
        const snap = await get(q);
        const data = snap.val() || {};
        setClasses(Object.entries(data).map(([id, value]) => ({ id, ...value })).sort((a,b) => String(a.ad || '').localeCompare(String(b.ad || ''), 'tr')));
      } catch (err) { console.warn('Sınıflar yüklenemedi:', err); }
    })();
  }, [kresId]);

  const getClassTeacherUserIds = async (sinifId) => {
    try {
      const snap = await get(ref(database, `siniflar/${sinifId}`));
      const d = snap.val() || {};
      const ids = d.ogretmenIds ? (Array.isArray(d.ogretmenIds) ? d.ogretmenIds : Object.keys(d.ogretmenIds)) : [];
      return [...new Set(ids.filter(Boolean))];
    } catch { return []; }
  };

  const openCreate = () => { setEditingId(null); form.resetFields(); setTargetRole('all'); setSelectedClassId(''); setDrawerOpen(true); };
  const openEdit = (record) => {
    setEditingId(record.id);
    form.setFieldsValue({ title: record.title || record.baslik, message: record.message || record.icerik, isUrgent: record.priority === 'urgent' });
    setTargetRole(record.targetRole || 'all'); setSelectedClassId(record.sinifId || ''); setDrawerOpen(true);
  };

  const handleSave = async () => {
    let values;
    try { values = await form.validateFields(); } catch { return; }
    if (targetRole === 'sinif' && !selectedClassId) { message.error(t('announcements.classRequired')); return; }
    setSaving(true);
    try {
      const senderName = `${kullanici?.ad || ''} ${kullanici?.soyad || ''}`.trim() || kullanici?.kullaniciAdi || t('announcements.admin');
      const data = {
        title: values.title.trim(), baslik: values.title.trim(), message: values.message.trim(), icerik: values.message.trim(),
        kresId, sentBy: 'admin', senderName, senderId: kullanici?.uid || kullanici?.id || '',
        priority: values.isUrgent ? 'urgent' : 'normal', targetRole, sinifId: targetRole === 'sinif' ? selectedClassId : '', updatedAt: Date.now(),
      };
      if (editingId) {
        const snap = await get(ref(database, `duyurular/${editingId}`)); const existing = snap.exists() ? snap.val() : {};
        await set(ref(database, `duyurular/${editingId}`), { ...existing, ...data, senderName: existing.senderName || data.senderName, senderId: existing.senderId || data.senderId, createdAt: existing.createdAt || Date.now() });
      } else {
        await push(ref(database, 'duyurular'), { ...data, createdAt: Date.now() });
        const notificationTitle = values.isUrgent ? '🚨 Acil duyuru' : '📢 Yeni duyuru';
        const createdBy = kullanici?.uid || kullanici?.id || '';
        if (targetRole === 'sinif') {
          const teacherIds = await getClassTeacherUserIds(selectedClassId);
          if (teacherIds.length) await createUserNotification({ kresId, userIds: teacherIds, baslik: notificationTitle, mesaj: values.title.trim(), tip: 'duyuru', routeName: 'TeacherAnnouncements', createdBy });
        } else if (targetRole === 'ogretmen' || targetRole === 'all') {
          await createRoleNotification({ kresId, roles: ['ogretmen'], baslik: notificationTitle, mesaj: values.title.trim(), tip: 'duyuru', routeName: 'TeacherAnnouncements', createdBy });
        }
      }
      message.success(editingId ? t('announcements.updated') : t('announcements.sent')); setDrawerOpen(false);
    } catch (error) { console.error(error); message.error(t('announcements.error')); }
    finally { setSaving(false); }
  };

  const handleDelete = async (item) => {
    try {
      const snap = await get(ref(database, `duyurular/${item.id}`));
      if (!snap.exists()) {
        message.warning('Duyuru zaten silinmiş.');
        return;
      }
      const current = snap.val() || {};
      if (current.kresId && current.kresId !== kresId) {
        message.error('Bu duyuruyu silme yetkiniz yok.');
        return;
      }
      await remove(ref(database, `duyurular/${item.id}`));
      message.success('Duyuru silindi.');
    } catch (error) {
      console.error('Duyuru silinemedi:', error);
      message.error('Duyuru silinemedi. Lütfen tekrar deneyin.');
    }
  };

  const openReadStats = async (item) => {
    setSelectedAnnouncement(item);
    setReadStatsOpen(true);
    setReadStatsLoading(true);
    setReadStats(null);
    setReadStatsFilter('all');
    try {
      const callable = httpsCallable(functions, 'getAnnouncementReadStats');
      const response = await callable({ announcementId: item.id });
      setReadStats({ ...response.data, title: item.title || item.baslik || 'Duyuru' });
    } catch (error) {
      console.error('Duyuru görüntülenme istatistikleri alınamadı:', error);
      message.error(error?.message || 'Duyuru istatistikleri alınamadı.');
      setReadStatsOpen(false);
    } finally {
      setReadStatsLoading(false);
    }
  };

  const readRecipients = (readStats?.recipients || []).filter((person) => {
    if (readStatsFilter === 'read') return person.goruldu;
    if (readStatsFilter === 'unread') return !person.goruldu;
    return true;
  });

  const readColumns = [
    { title: 'Kullanıcı', dataIndex: 'adSoyad', key: 'adSoyad', render: (value, person) => <div><Text strong>{value}</Text>{person.sinif ? <div><Text type="secondary" style={{fontSize:11}}>{person.sinif}</Text></div> : null}</div> },
    { title: 'Rol', dataIndex: 'rol', key: 'rol', width: 110, render: (value) => <Tag color={value === 'veli' ? 'green' : 'blue'}>{value === 'veli' ? 'Veli' : 'Öğretmen'}</Tag> },
    { title: 'Durum', dataIndex: 'goruldu', key: 'goruldu', width: 145, render: (value) => value ? <Tag color="success">Görüntüledi</Tag> : <Tag color="default">Görüntülemedi</Tag> },
    { title: 'Görüntüleme zamanı', dataIndex: 'gorulduAt', key: 'gorulduAt', width: 180, render: (value) => value ? new Date(value).toLocaleString('tr-TR') : <Text type="secondary">Henüz yok</Text> },
  ];

  const classNameFor = (id) => classes.find((c) => c.id === id)?.ad || 'Sınıf';
  const targetLabel = (item) => item.targetRole === 'sinif' ? `Sınıf Velileri · ${classNameFor(item.sinifId)}` : TARGET_OPTIONS.find((o) => o.key === item.targetRole)?.label || 'Tüm Kurum';
  const filtered = listFilter === 'urgent' ? announcements.filter(a => a.priority === 'urgent') : listFilter === 'all' ? announcements : announcements.filter(a => a.targetRole === listFilter);

  return (
    <div style={{ paddingBottom: 24 }}>
      <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', gap:16, marginBottom:20, flexWrap:'wrap' }}>
        <div><Title level={3} style={{ margin:0 }}><NotificationOutlined style={{ color:THEME.primary, marginRight:8 }} />Duyurular</Title><Text type="secondary">{announcements.length} duyuru · Kurum iletişim merkezi</Text></div>
        <Button type="primary" size="large" icon={<PlusOutlined />} onClick={openCreate}>Duyuru Ekle</Button>
      </div>
      <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fit,minmax(180px,1fr))', gap:12, marginBottom:20 }}>
        <Card size="small"><Statistic title="Toplam Duyuru" value={announcements.length} prefix={<NotificationOutlined style={{color:'#6d45d8'}} />} /></Card>
        <Card size="small"><Statistic title="Acil Duyuru" value={announcements.filter(a=>a.priority==='urgent').length} prefix={<ExclamationCircleOutlined style={{color:'#ef4444'}} />} /></Card>
        <Card size="small"><Statistic title="Veli Duyuruları" value={announcements.filter(a=>a.targetRole==='veli'||a.targetRole==='sinif').length} prefix={<UserOutlined style={{color:'#16a34a'}} />} /></Card>
        <Card size="small"><Statistic title="Öğretmen Duyuruları" value={announcements.filter(a=>a.targetRole==='ogretmen'||a.targetRole==='all').length} prefix={<ReadOutlined style={{color:'#0ea5e9'}} />} /></Card>
      </div>
      <Card bordered={false} style={{borderRadius:18, boxShadow:'0 4px 18px rgba(25,25,50,.05)', padding:4}}>
        <div style={{display:'flex',justifyContent:'space-between',gap:12,alignItems:'center',flexWrap:'wrap',marginBottom:18}}>
          <div><Title level={5} style={{margin:0}}>Gönderilen Duyurular</Title><Text type="secondary" style={{fontSize:12}}>Duyuruları hedef kitleye göre görüntüleyin</Text></div>
          <Segmented value={listFilter} onChange={setListFilter} options={[{label:'Tümü',value:'all'},{label:'Veliler',value:'veli'},{label:'Sınıf',value:'sinif'},{label:'Öğretmen',value:'ogretmen'},{label:'Acil',value:'urgent'}]} />
        </div>
        <List loading={loading} dataSource={filtered} locale={{emptyText:<Empty description="Bu filtrede duyuru bulunmuyor" />}} renderItem={(item)=>(
          <List.Item style={{padding:0,border:0,marginBottom:14}}>
            <div onClick={()=>openReadStats(item)} role="button" tabIndex={0} onKeyDown={(event)=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();openReadStats(item);}}} style={{cursor:'pointer',width:'100%',padding:'20px 22px',background:item.priority==='urgent'?'linear-gradient(135deg,#fff7f7,#fff)':'linear-gradient(135deg,#fff,#fafaff)',border:'1px solid '+(item.priority==='urgent'?'#fecaca':'#e8eaf2'),borderLeft:'5px solid '+(item.priority==='urgent'?'#ef4444':'#7046e8'),borderRadius:16,transition:'all .18s',boxShadow:'0 2px 8px rgba(20,20,40,.025)'}}>
              <div style={{display:'flex',justifyContent:'space-between',gap:16,alignItems:'flex-start',flexWrap:'wrap'}}>
                <div style={{minWidth:0,flex:1}}>
                  <div style={{display:'flex',alignItems:'center',gap:10,flexWrap:'wrap',marginBottom:8}}><Text strong style={{fontSize:16,color:'#26243a'}}>{item.title||item.baslik}</Text>{item.priority==='urgent'&&<Tag color="red" icon={<ExclamationCircleOutlined />}>Acil</Tag>}</div>
                  <Paragraph type="secondary" ellipsis={{rows:3}} style={{marginBottom:12,lineHeight:1.65}}>{item.message||item.icerik}</Paragraph>
                  <Space wrap size={[8,8]}><Tag icon={item.targetRole==='sinif'?<TeamOutlined />:item.targetRole==='veli'?<UserOutlined />:item.targetRole==='ogretmen'?<ReadOutlined />:<NotificationOutlined />} color={item.targetRole==='sinif'?'blue':item.targetRole==='veli'?'green':item.targetRole==='ogretmen'?'orange':'purple'}>{targetLabel(item)}</Tag><Text type="secondary" style={{fontSize:12}}>{item.senderName||''}{item.senderName?' · ':''}{item.createdAt?new Date(item.createdAt).toLocaleDateString('tr-TR'):''}</Text></Space>
                </div>
                <Space>
                  <Button type="default" icon={<EyeOutlined />} onClick={(event) => { event.stopPropagation(); openReadStats(item); }}>Detay / Görüntülenme</Button>
                  <Button type="default" shape="circle" icon={<EditOutlined />} aria-label="Duyuruyu düzenle" onClick={(event) => { event.stopPropagation(); openEdit(item); }} />
                  <Popconfirm
                    title="Duyuruyu sil"
                    description={`“${item.title || item.baslik || 'Bu duyuru'}” kalıcı olarak silinecek. Emin misiniz?`}
                    okText="Evet, sil"
                    cancelText="Vazgeç"
                    okButtonProps={{ danger: true }}
                    onConfirm={(event) => { event?.stopPropagation?.(); handleDelete(item); }}
                    onCancel={(event) => event?.stopPropagation?.()}
                  >
                    <Button danger type="default" shape="circle" icon={<DeleteOutlined />} aria-label="Duyuruyu sil" onClick={(event) => event.stopPropagation()} />
                  </Popconfirm>
                </Space>
              </div>
            </div>
          </List.Item>
        )}/>
      </Card>
      <Modal
        title={<Space><NotificationOutlined style={{color:THEME.primary}} />Duyuru Detayı ve Görüntülenme</Space>}
        open={readStatsOpen}
        onCancel={() => setReadStatsOpen(false)}
        footer={<Button onClick={() => setReadStatsOpen(false)}>Kapat</Button>}
        width={900}
        destroyOnClose
      >
        {readStatsLoading ? <div style={{padding:36,textAlign:'center'}}>Duyuru detayları ve istatistikler yükleniyor...</div> : readStats ? <>
          <Card size="small" bordered style={{marginBottom:18,background:'#fafaff'}}>
            <div style={{display:'flex',justifyContent:'space-between',alignItems:'flex-start',gap:12,flexWrap:'wrap'}}>
              <div style={{minWidth:0,flex:1}}>
                <Title level={4} style={{margin:'0 0 8px'}}>{selectedAnnouncement?.title || selectedAnnouncement?.baslik || readStats.title}</Title>
                <Paragraph style={{whiteSpace:'pre-wrap',marginBottom:12}}>{selectedAnnouncement?.message || selectedAnnouncement?.icerik || 'Duyuru içeriği bulunamadı.'}</Paragraph>
                <Space wrap>
                  <Tag color={selectedAnnouncement?.targetRole==='sinif'?'blue':selectedAnnouncement?.targetRole==='veli'?'green':selectedAnnouncement?.targetRole==='ogretmen'?'orange':'purple'}>{selectedAnnouncement ? targetLabel(selectedAnnouncement) : 'Hedef kitle'}</Tag>
                  {selectedAnnouncement?.priority==='urgent' && <Tag color="red" icon={<ExclamationCircleOutlined />}>Acil duyuru</Tag>}
                </Space>
                <div style={{marginTop:10}}><Text type="secondary" style={{fontSize:12}}>{selectedAnnouncement?.senderName || 'Kurum yöneticisi'}{selectedAnnouncement?.createdAt ? ` · ${new Date(selectedAnnouncement.createdAt).toLocaleString('tr-TR')}` : ''}</Text></div>
              </div>
              {selectedAnnouncement && <Space wrap><Button icon={<EditOutlined />} onClick={()=>{setReadStatsOpen(false);openEdit(selectedAnnouncement);}}>Düzenle</Button></Space>}
            </div>
          </Card>
          <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(150px,1fr))',gap:12,marginBottom:18}}>
            <Card size="small"><Statistic title="Hedeflenen kullanıcı" value={readStats.hedeflenen} /></Card>
            <Card size="small"><Statistic title="Görüntüleyen" value={readStats.goruntulenen} valueStyle={{color:'#16a34a'}} /></Card>
            <Card size="small"><Statistic title="Görüntülemeyen" value={readStats.goruntulenmeyen} valueStyle={{color:'#d97706'}} /></Card>
          </div>
          <div style={{marginBottom:18}}>
            <div style={{display:'flex',justifyContent:'space-between',marginBottom:6}}><Text strong>Görüntülenme oranı</Text><Text strong>{readStats.hedeflenen ? Math.round(readStats.goruntulenen / readStats.hedeflenen * 100) : 0}%</Text></div>
            <Progress percent={readStats.hedeflenen ? Math.round(readStats.goruntulenen / readStats.hedeflenen * 100) : 0} showInfo={false} strokeColor="#16a34a" />
          </div>
          <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:12,flexWrap:'wrap',marginBottom:12}}>
            <Text type="secondary">Kullanıcı bazında ilk görüntülenme bilgisi</Text>
            <Segmented value={readStatsFilter} onChange={setReadStatsFilter} options={[{label:'Tümü',value:'all'},{label:'Görüntüleyen',value:'read'},{label:'Görüntülemeyen',value:'unread'}]} />
          </div>
          <Table rowKey="userId" size="small" columns={readColumns} dataSource={readRecipients} pagination={{pageSize:8,showSizeChanger:false}} locale={{emptyText:'Bu filtrede kullanıcı bulunamadı'}} scroll={{x:650}} />
        </> : null}
      </Modal>
      <Drawer title={<Space><NotificationOutlined style={{color:THEME.primary}} />{editingId?'Duyuruyu Düzenle':'Yeni Duyuru'}</Space>} open={drawerOpen} onClose={()=>setDrawerOpen(false)} width={480} extra={<Button type="primary" icon={<SendOutlined />} loading={saving} onClick={handleSave}>{editingId?'Güncelle':'Gönder'}</Button>}>
        <Form form={form} layout="vertical">
          <Form.Item name="title" label="Başlık" rules={[{required:true,message:'Duyuru başlığı gerekli'}]}><Input size="large" placeholder="Duyuru başlığı" /></Form.Item>
          <Form.Item name="message" label="Mesaj" rules={[{required:true,message:'Duyuru mesajı gerekli'}]}><Input.TextArea rows={5} placeholder="Duyuru mesajını yazın..." /></Form.Item>
          <Form.Item label="Duyuru Hedefi">
            <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:10}}>
              {TARGET_OPTIONS.map(opt=><Button key={opt.key} size="large" type={targetRole===opt.key?'primary':'default'} icon={opt.icon} onClick={()=>{setTargetRole(opt.key);setSelectedClassId('');}} style={{height:46,justifyContent:'flex-start'}}>{opt.label}</Button>)}
            </div>
          </Form.Item>
          {targetRole==='sinif'&&<Form.Item label="Sınıf Velileri" required><div style={{display:'flex',flexWrap:'wrap',gap:8}}>{classes.length===0?<Text type="secondary">Henüz sınıf yok</Text>:classes.map(c=><Button key={c.id} type={selectedClassId===c.id?'primary':'default'} onClick={()=>setSelectedClassId(c.id)}>{c.ad}</Button>)}</div></Form.Item>}
          <Form.Item name="isUrgent" label={<Space><BellOutlined />Acil Duyuru</Space>} valuePropName="checked"><Switch /></Form.Item>
        </Form>
      </Drawer>
    </div>
  );
}
