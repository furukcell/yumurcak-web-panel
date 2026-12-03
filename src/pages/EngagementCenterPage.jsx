import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Avatar, Card, Col, Empty, Progress, Row, Select, Space, Statistic, Table, Tabs, Tag, Typography, Spin } from 'antd';
import { AppstoreOutlined, BarChartOutlined, BellOutlined, CalendarOutlined, ClockCircleOutlined, EyeOutlined, FileTextOutlined, FormOutlined, LineChartOutlined, MessageOutlined, PictureOutlined, TeamOutlined, UserOutlined } from '@ant-design/icons';
import { onValue, query, ref, orderByChild, equalTo } from 'firebase/database';
import { httpsCallable } from 'firebase/functions';
import { database, functions } from '../config/firebase';
import { useAuth } from '../context/AuthContext';
import './EngagementCenterPage.css';

const { Title, Text } = Typography;
const obj = (v) => v && typeof v === 'object' ? v : {};
const list = (v) => Object.entries(obj(v)).map(([id, item]) => ({ id, ...obj(item) }));
const dateValue = (v) => Number(v || 0);
const inPeriod = (v, period) => {
  const time = dateValue(v);
  if (!time) return false;
  const age = Date.now() - time;
  return age >= 0 && age <= (period === 'today' ? 86400000 : Number(period) * 86400000);
};
const PanelCard = ({ title, icon, children }) => <Card className="eng-card" title={<Space size={9}>{icon}<span>{title}</span></Space>}>{children}</Card>;
const Metric = ({ title, value, note }) => <Card className="eng-metric-card"><Text type="secondary">{title}</Text><div className="eng-metric-value">{Number(value || 0).toLocaleString('tr-TR')}</div><Text type="secondary">{note}</Text></Card>;

export default function EngagementCenterPage() {
  const { kres, kullanici } = useAuth();
  const kresId = kres?.id || kullanici?.kresId || kullanici?.kurumId || null;
  const [period, setPeriod] = useState('30');
  const [activeTab, setActiveTab] = useState('overview');
  const [data, setData] = useState({ announcements: [], polls: [], messages: [], users: [], events: [], gallery: [] });
  const [loading, setLoading] = useState(true);
  const [readStats, setReadStats] = useState({});

  useEffect(() => {
    if (!kresId) { setLoading(false); return undefined; }
    const sources = [
      ['announcements', 'duyurular'], ['polls', 'anketler'], ['messages', 'mesajKonusmalari'],
      ['users', 'kullanicilar'], ['events', 'etkinlikler'], ['gallery', 'galeri'],
    ];
    let pending = sources.length;
    const unsubs = sources.map(([key, path]) => {
      const target = query(ref(database, path), orderByChild('kresId'), equalTo(kresId));
      return onValue(target, (snap) => {
        setData((prev) => ({ ...prev, [key]: list(snap.val()) }));
        pending -= 1;
        if (pending <= 0) setLoading(false);
      }, (error) => {
        console.error('Etkileşim verisi okunamadı:', path, error);
        setData((prev) => ({ ...prev, [key]: [] }));
        pending -= 1;
        if (pending <= 0) setLoading(false);
      });
    });
    return () => unsubs.forEach((unsub) => unsub && unsub());
  }, [kresId]);

  useEffect(() => {
    let cancelled = false;
    const recent = [...data.announcements].sort((a,b) => dateValue(b.createdAt)-dateValue(a.createdAt)).slice(0, 30);
    if (!recent.length) { setReadStats({}); return undefined; }
    (async () => {
      const callable = httpsCallable(functions, 'getAnnouncementReadStats');
      const pairs = await Promise.all(recent.map(async (item) => {
        try { const result = await callable({ announcementId: item.id }); return [item.id, result.data || {}]; }
        catch (error) { console.warn('Duyuru okunma özeti alınamadı:', item.id, error?.message); return [item.id, null]; }
      }));
      if (!cancelled) setReadStats(Object.fromEntries(pairs));
    })();
    return () => { cancelled = true; };
  }, [data.announcements]);

  const periodAnnouncements = data.announcements.filter(x => inPeriod(x.createdAt, period));
  const periodPolls = data.polls.filter(x => inPeriod(x.createdAt || x.updatedAt, period));
  const periodMessages = data.messages.filter(x => inPeriod(x.sonMesajAt || x.updatedAt || x.createdAt, period));
  const totalPollAnswers = periodPolls.reduce((sum, p) => sum + Object.keys(obj(p.cevaplar || p.answers || p.responses)).length, 0);
  const totalUnread = data.messages.reduce((sum, item) => {
    const unread = obj(item.unreadCounts || item.okunmamis || item.unread);
    return sum + Object.values(unread).reduce((a,v) => a + (Number(v) || 0), 0);
  }, 0);
  const readTotals = periodAnnouncements.reduce((acc, item) => {
    const stats = readStats[item.id];
    if (!stats) return acc;
    acc.target += Number(stats.hedeflenen || 0);
    acc.read += Number(stats.goruntulenen || 0);
    return acc;
  }, { target: 0, read: 0 });
  const pollRows = periodPolls.map(p => ({ key:p.id, title:p.baslik || p.title || 'Anket', answers:Object.keys(obj(p.cevaplar || p.answers || p.responses)).length, status:p.aktif === false ? 'Pasif' : 'Aktif' }));
  const announcementRows = periodAnnouncements.map(a => {
    const stats = readStats[a.id] || {};
    return { key:a.id, title:a.title || a.baslik || 'Duyuru', target:stats.hedeflenen ?? '—', read:stats.goruntulenen ?? '—', rate:stats.hedeflenen ? Math.round(stats.goruntulenen / stats.hedeflenen * 100) : null };
  });
  const activeUsers = data.users.filter(u => u.aktif !== false && (u.rol === 'veli' || u.rol === 'ogretmen'));
  const parentCount = activeUsers.filter(u => u.rol === 'veli').length;
  const teacherCount = activeUsers.filter(u => u.rol === 'ogretmen').length;
  const modules = [
    { key:'announcements', name:'Duyurular', count:periodAnnouncements.length, icon:<BellOutlined /> },
    { key:'polls', name:'Anketler', count:periodPolls.length, icon:<FormOutlined /> },
    { key:'messages', name:'Mesajlar', count:periodMessages.length, icon:<MessageOutlined /> },
    { key:'events', name:'Etkinlikler', count:data.events.filter(x=>inPeriod(x.createdAt || x.tarih,period)).length, icon:<CalendarOutlined /> },
    { key:'gallery', name:'Galeri', count:data.gallery.filter(x=>inPeriod(x.createdAt || x.tarih,period)).length, icon:<PictureOutlined /> },
  ].sort((a,b)=>b.count-a.count);

  const tabItems = [
    { key:'overview', label:<span><AppstoreOutlined /> Genel Bakış</span> },
    { key:'modules', label:<span><BarChartOutlined /> Modül Kullanımı</span> },
    { key:'content', label:<span><EyeOutlined /> İçerik Etkileşimleri</span> },
    { key:'users', label:<span><TeamOutlined /> Kullanıcı Analizi</span> },
    { key:'reports', label:<span><FileTextOutlined /> Detaylı Raporlar</span> },
  ];
  const periodLabel = period === 'today' ? 'Bugün' : 'Son ' + period + ' gün';

  return <div className="engagement-page">
    <div className="eng-page-heading">
      <div className="eng-heading-copy">
        <div className="eng-breadcrumb"><Text type="secondary">Ana Sayfa</Text><span>›</span><Text strong>Etkileşim Merkezi</Text></div>
        <div className="eng-title-row"><span className="eng-title-icon"><LineChartOutlined /></span><div><Title level={3}>Etkileşim Merkezi</Title><Text type="secondary">{kres?.ad || kres?.isim || 'Kurum'} · Firebase'den canlı kurum verileri</Text></div></div>
      </div>
      <Select value={period} onChange={setPeriod} options={[{value:'today',label:'Bugün'},{value:'7',label:'Son 7 Gün'},{value:'30',label:'Son 30 Gün'}]} style={{minWidth:150}} />
    </div>
    <Tabs className="eng-main-tabs" activeKey={activeTab} onChange={setActiveTab} items={tabItems} />
    <div className="eng-period-caption"><ClockCircleOutlined /> {periodLabel} · {loading ? 'Veriler yükleniyor…' : 'Firebase verileri güncel'}</div>
    {loading ? <div style={{padding:48,textAlign:'center'}}><Spin size="large" /></div> : !kresId ? <Alert type="warning" showIcon message="Kurum bilgisi bulunamadı" description="Oturum kullanıcısının kresId/kurumId alanı okunamadı." /> :
    <>
      {activeTab === 'overview' && <div className="eng-tab-content">
        <Row gutter={[14,14]}>
          <Col xs={24} sm={12} xl={6}><Metric title="Aktif Veli" value={parentCount} note="Kayıtlı aktif veli hesabı" /></Col>
          <Col xs={24} sm={12} xl={6}><Metric title="Aktif Öğretmen" value={teacherCount} note="Kayıtlı aktif öğretmen hesabı" /></Col>
          <Col xs={24} sm={12} xl={6}><Metric title="Duyuru" value={periodAnnouncements.length} note="Seçilen dönemde oluşturulan" /></Col>
          <Col xs={24} sm={12} xl={6}><Metric title="Anket Yanıtı" value={totalPollAnswers} note="Seçilen dönemdeki anketlerde" /></Col>
        </Row>
        <Row gutter={[14,14]}>
          <Col xs={24} xl={12}><PanelCard title="Modül Kullanımı (kayıt sayısı)" icon={<BarChartOutlined />}><Table size="small" pagination={false} rowKey="key" dataSource={modules} columns={[{title:'Modül',dataIndex:'name',render:(v,r)=><Space>{r.icon}{v}</Space>},{title:'Kayıt',dataIndex:'count',align:'right'}]} /></PanelCard></Col>
          <Col xs={24} xl={12}><PanelCard title="Duyuru Görüntülenme" icon={<EyeOutlined />}><Statistic title="Görüntüleyen / Hedeflenen" value={readTotals.read} suffix={'/ '+readTotals.target} /><Progress percent={readTotals.target ? Math.round(readTotals.read/readTotals.target*100) : 0} /><Text type="secondary">Son 30 duyuru için mevcut okundu raporlarından hesaplanır.</Text></PanelCard></Col>
        </Row>
        <Row gutter={[14,14]}>
          <Col xs={24} md={8}><Metric title="Konuşma / Mesaj Kaydı" value={periodMessages.length} note="Son mesaj tarihi döneme düşen konuşmalar" /></Col>
          <Col xs={24} md={8}><Metric title="Okunmamış" value={totalUnread} note="Mevcut konuşma sayaçlarından" /></Col>
          <Col xs={24} md={8}><Metric title="Etkinlik / Galeri" value={data.events.length + data.gallery.length} note="Toplam mevcut içerik kaydı" /></Col>
        </Row>
      </div>}
      {activeTab === 'modules' && <div className="eng-tab-content"><PanelCard title="Modül kayıt özeti" icon={<BarChartOutlined />}><Table rowKey="key" pagination={false} dataSource={modules} columns={[{title:'Modül',dataIndex:'name',render:(v,r)=><Space>{r.icon}{v}</Space>},{title:'Seçilen dönemdeki kayıt',dataIndex:'count',align:'right'}]} /><Alert style={{marginTop:14}} type="info" showIcon message="Bu sayılar modül açılış sayısı değil, ilgili modülde oluşturulmuş içerik/kayıt sayısıdır. Gerçek kullanım analitiği için mobil uygulamaya olay kaydı eklenmelidir." /></PanelCard></div>}
      {activeTab === 'content' && <div className="eng-tab-content">
        <PanelCard title="Duyuru okunma raporu" icon={<BellOutlined />}><Table rowKey="key" pagination={{pageSize:8}} dataSource={announcementRows} columns={[{title:'Duyuru',dataIndex:'title'},{title:'Hedef',dataIndex:'target'},{title:'Görüntüleyen',dataIndex:'read'},{title:'Oran',dataIndex:'rate',render:v=>v===null?'Veri yok':<Progress percent={v} size="small" /> }]} /></PanelCard>
        <PanelCard title="Anket yanıtları" icon={<FormOutlined />}><Table rowKey="key" pagination={{pageSize:8}} dataSource={pollRows} columns={[{title:'Anket',dataIndex:'title'},{title:'Yanıt',dataIndex:'answers'},{title:'Durum',dataIndex:'status',render:v=><Tag color={v==='Aktif'?'green':'default'}>{v}</Tag>}]} /></PanelCard>
        <Alert type="info" showIcon message="Galeri ve etkinlik görüntülenme geçmişi mevcut Firebase şemasında tutulmuyor; burada görüntülenme sayısı uydurulmaz." />
      </div>}
      {activeTab === 'users' && <div className="eng-tab-content"><Row gutter={[14,14]}><Col xs={24} md={12}><Metric title="Veliler" value={parentCount} note="Aktif hesap" /></Col><Col xs={24} md={12}><Metric title="Öğretmenler" value={teacherCount} note="Aktif hesap" /></Col></Row><PanelCard title="Kullanıcı listesi" icon={<TeamOutlined />}><Table rowKey="id" pagination={{pageSize:10}} dataSource={activeUsers} columns={[{title:'Kullanıcı',render:(_,u)=><Space><Avatar icon={<UserOutlined />} />{[u.ad,u.soyad].filter(Boolean).join(' ') || u.kullaniciAdi || u.email || u.id}</Space>},{title:'Rol',dataIndex:'rol',render:v=>v==='veli'?'Veli':'Öğretmen'},{title:'Durum',render:()=> <Tag color="success">Aktif</Tag>}]} /></PanelCard><Alert type="info" showIcon message="Son giriş zamanı alanı mevcut kullanıcı şemasında doğrulanmadı; bu nedenle aktif kullanıcı hesabı sayısı gösterilir, son giriş iddiası gösterilmez." /></div>}
      {activeTab === 'reports' && <div className="eng-tab-content"><PanelCard title="Dönem özeti" icon={<FileTextOutlined />}><Table pagination={false} rowKey="key" dataSource={[{key:'ann',name:'Duyuru',value:periodAnnouncements.length},{key:'poll',name:'Anket',value:periodPolls.length},{key:'answer',name:'Anket yanıtı',value:totalPollAnswers},{key:'message',name:'Konuşma kaydı',value:periodMessages.length},{key:'event',name:'Etkinlik (toplam)',value:data.events.length},{key:'gallery',name:'Galeri kaydı (toplam)',value:data.gallery.length}]} columns={[{title:'Kalem',dataIndex:'name'},{title:'Adet',dataIndex:'value',align:'right'}]} /></PanelCard></div>}
    </>}
  </div>;
}
