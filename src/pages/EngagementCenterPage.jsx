import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert, Avatar, Button, Card, Col, Empty, Progress, Row, Select, Space,
  Statistic, Table, Tabs, Tag, Tooltip, Typography, Spin,
} from 'antd';
import {
  LineChartOutlined, AppstoreOutlined, BarChartOutlined, BellOutlined,
  CalendarOutlined, CheckCircleOutlined, ClockCircleOutlined, DownloadOutlined,
  EyeOutlined, FileSearchOutlined, FileTextOutlined, HeartOutlined,
  MessageOutlined, PictureOutlined, ReadOutlined, RiseOutlined,
  TeamOutlined, UserOutlined, WarningOutlined, FormOutlined,
} from '@ant-design/icons';
import { onValue, query, ref, orderByChild, equalTo } from 'firebase/database';
import { httpsCallable } from 'firebase/functions';
import { database, functions } from '../config/firebase';
import { useAuth } from '../context/AuthContext';
import { THEME } from '../theme';
import { safeUnread } from '../utils/messageHelpers';
import './EngagementCenterPage.css';

const { Title, Text } = Typography;
const obj = (v) => v && typeof v === 'object' ? v : {};
const list = (v) => Object.entries(obj(v)).map(([id, item]) => ({ id, ...obj(item) }));
const timestamp = (v) => {
  if (typeof v === 'number') return v;
  if (typeof v === 'string' && /^\\d{4}-\\d{2}-\\d{2}/.test(v)) return new Date(v).getTime();
  const n = Number(v || 0);
  return n > 0 && n < 1e12 ? n * 1000 : n;
};
const inPeriod = (v, period) => {
  const time = timestamp(v);
  if (!time) return false;
  const now = new Date();
  if (period === 'today') {
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    return time >= start && time <= Date.now();
  }
  const age = Date.now() - time;
  return age >= 0 && age <= Number(period) * 86400000;
};
const PanelCard = ({ title, icon, extra, children, className = '' }) => (
  <Card className={`eng-card ${className}`} title={<Space size={9}>{icon}<span>{title}</span></Space>} extra={extra}>{children}</Card>
);
const MetricCard = ({ title, icon, tone, note, value, loading }) => (
  <Card className="eng-metric-card" bordered>
    <div className="eng-metric-top">
      <span className="eng-metric-icon" style={{ color: tone, background: `${tone}15` }}>{icon}</span>
      <Text className="eng-metric-label">{title}</Text>
    </div>
    <div className="eng-metric-value">{loading ? '—' : Number(value || 0).toLocaleString('tr-TR')}</div>
    <div className="eng-metric-foot"><Text type="secondary">{note}</Text><Tag bordered={false} color={loading ? 'default' : 'success'}>{loading ? 'Yükleniyor' : 'Canlı veri'}</Tag></div>
  </Card>
);

const modules = [
  { key: 'messages', name: 'Mesajlar', icon: <MessageOutlined />, color: '#3A7BFF' },
  { key: 'daily', name: 'Günlük Takip', icon: <CalendarOutlined />, color: '#20B45B' },
  { key: 'gallery', name: 'Galeri', icon: <PictureOutlined />, color: '#FF9F1C' },
  { key: 'announcements', name: 'Duyurular', icon: <BellOutlined />, color: '#FF4D6D' },
  { key: 'meals', name: 'Yemek Listesi', icon: <HeartOutlined />, color: '#C98A00' },
  { key: 'events', name: 'Etkinlikler', icon: <CalendarOutlined />, color: '#00B4D8' },
  { key: 'polls', name: 'Anketler', icon: <BarChartOutlined />, color: '#8E44AD' },
  { key: 'support', name: 'Destek', icon: <FileSearchOutlined />, color: '#FF4D6D' },
  { key: 'documents', name: 'Belgeler', icon: <FileTextOutlined />, color: '#3A7BFF' },
];

function ModuleList({ rows, least = false }) {
  const visible = least ? [...rows].sort((a,b) => a.count-b.count).slice(0,5) : [...rows].sort((a,b) => b.count-a.count).slice(0,5);
  const max = Math.max(1, ...visible.map(x => x.count));
  return <div className="eng-module-list">
    {visible.map((item,index) => <div className="eng-module-row" key={item.key}>
      <span className={`eng-rank ${least ? 'is-low' : ''}`}>{index+1}</span>
      <span className="eng-module-icon" style={{color:item.color,background:`${item.color}15`}}>{item.icon}</span>
      <span className="eng-module-name">{item.name}</span>
      <span className="eng-module-rate">{item.count}</span>
      <Progress percent={Math.round(item.count/max*100)} showInfo={false} strokeColor={least ? '#F59E0B' : THEME.primary} trailColor="#EEEAF8" />
      <Text type="secondary" className="eng-module-users">{item.note}</Text>
    </div>)}
    <Text type="secondary" className="eng-data-note">Kayıt sayılarıdır; uygulama açılışı/modül görüntülenmesi değildir.</Text>
  </div>;
}

function AppUsageSummary({ usage, loading, error }) {
  const periods = [
    { key: 'daily', title: 'Bugün', subtitle: 'Bugünkü uygulama açılışları' },
    { key: 'sevenDays', title: 'Son 7 Gün', subtitle: 'Son 7 gündeki uygulama açılışları' },
    { key: 'thirtyDays', title: 'Son 30 Gün', subtitle: 'Son 30 gündeki uygulama açılışları' },
  ];
  if (error) return <Alert showIcon type="warning" message="Uygulama kullanım verileri alınamadı" description={error} />;
  return <Row gutter={[14,14]} className="eng-app-usage-row">
    {periods.map((item) => {
      const value = usage?.[item.key] || {};
      const rate = Math.max(0, Math.min(100, Number(value.rate || 0)));
      return <Col xs={24} md={8} key={item.key}>
        <Card className="eng-card eng-app-usage-card">
          <div className="eng-app-usage-heading">
            <div><Text type="secondary">{item.title}</Text><div><Text strong>{item.subtitle}</Text></div></div>
            <span className="eng-title-icon"><LineChartOutlined /></span>
          </div>
          <Row gutter={12} className="eng-app-usage-stats">
            <Col span={12}><Statistic title="Uygulama açılışı" value={loading ? 0 : Number(value.opens || 0)} loading={loading} /></Col>
            <Col span={12}><Statistic title="Açan kullanıcı" value={loading ? 0 : Number(value.uniqueUsers || 0)} suffix={loading ? '' : `/${Number(value.totalUsers || 0)}`} loading={loading} /></Col>
          </Row>
          <div className="eng-app-usage-rate"><div><Text type="secondary">Kullanım oranı</Text><Text strong>{loading ? '—' : `${rate}%`}</Text></div>
            <Progress percent={loading ? 0 : rate} showInfo={false} strokeColor="#20B45B" trailColor="#EEEAF8" />
          </div>
        </Card>
      </Col>;
    })}
  </Row>;
}

function OverviewTab({ stats, loading, period }) {
  const usageRate = stats.userTotal ? Math.round(stats.activeUsers / stats.userTotal * 100) : 0;
  const tiles = [
    ['Duyurular', <BellOutlined />, '#FF4D6D', stats.announcements.length],
    ['Galeri', <PictureOutlined />, '#3A7BFF', stats.gallery.length],
    ['Etkinlikler', <CalendarOutlined />, '#FF9F1C', stats.events.length],
    ['Anketler', <BarChartOutlined />, '#8E44AD', stats.pollAnswers],
    ['Mesajlar', <MessageOutlined />, '#3A7BFF', stats.messages.length],
  ];
  return <div className="eng-tab-content">
    <Row gutter={[14,14]}>
      <Col xs={24} sm={12} xl={6}><MetricCard title="Aktif Veli" icon={<UserOutlined />} tone="#3A7BFF" value={stats.parents} loading={loading} note="Kayıtlı aktif veli hesabı" /></Col>
      <Col xs={24} sm={12} xl={6}><MetricCard title="Aktif Öğretmen" icon={<TeamOutlined />} tone="#8E44AD" value={stats.teachers} loading={loading} note="Kayıtlı aktif öğretmen hesabı" /></Col>
      <Col xs={24} sm={12} xl={6}><MetricCard title="Duyuru" icon={<BellOutlined />} tone="#20B45B" value={stats.announcements.length} loading={loading} note="Seçilen dönemde oluşturulan" /></Col>
      <Col xs={24} sm={12} xl={6}><MetricCard title="Anket Yanıtı" icon={<BarChartOutlined />} tone="#FF9F1C" value={stats.pollAnswers} loading={loading} note="Seçilen dönemdeki anketlerde" /></Col>
    </Row>
    <Row gutter={[14,14]} className="eng-overview-charts">
      <Col xs={24} xl={15}><PanelCard title="Modül Kullanımı (kayıt sayısı)" icon={<LineChartOutlined className="eng-purple" />}>
        <ModuleList rows={stats.moduleRows} />
      </PanelCard></Col>
      <Col xs={24} xl={9}><PanelCard title="Duyuru Görüntülenme" icon={<EyeOutlined className="eng-purple" />}>
        <div className="eng-usage-empty"><Progress type="circle" percent={stats.readRate} size={142} strokeColor="#20B45B" format={() => `${stats.readRate}%`} />
          <div className="eng-usage-legend"><div>Görüntüleyen / Hedeflenen <b>{stats.readCount} / {stats.targetCount}</b></div><Text type="secondary">Mevcut duyuru okundu raporlarından hesaplanır.</Text></div>
        </div>
      </PanelCard></Col>
    </Row>
    <Row gutter={[14,14]}>
      <Col xs={24} xl={12}><PanelCard title="En Çok Kayıt Oluşturulan 5 Modül" icon={<RiseOutlined className="eng-gold" />}><ModuleList rows={stats.moduleRows} /></PanelCard></Col>
      <Col xs={24} xl={12}><PanelCard title="En Az Kayıt Oluşturulan 5 Modül" icon={<WarningOutlined className="eng-orange" />}><ModuleList rows={stats.moduleRows} least /></PanelCard></Col>
    </Row>
    <Row gutter={[14,14]} className="eng-bottom-grid">
      <Col xs={24} xl={14}><PanelCard title="İçerik Etkileşimleri" icon={<ReadOutlined className="eng-purple" />}>
        <div className="eng-interaction-tiles">{tiles.map(([label,icon,color,value]) => <div className="eng-interaction-tile" key={label}><span style={{color}}>{icon}</span><b>{label}</b><strong>{Number(value||0).toLocaleString('tr-TR')}</strong><small>Seçilen dönem</small></div>)}</div>
      </PanelCard></Col>
      <Col xs={24} md={12} xl={5}><PanelCard title="Kullanıcı Analizi" icon={<TeamOutlined className="eng-purple" />}>
        <div className="eng-role-card"><Avatar icon={<UserOutlined />} style={{background:'#EAF2FF',color:'#3A7BFF'}}/><span>Veliler</span><b>{stats.parents}</b><small>Aktif hesap</small></div>
        <div className="eng-role-card"><Avatar icon={<TeamOutlined />} style={{background:'#F2EAFE',color:'#8E44AD'}}/><span>Öğretmenler</span><b>{stats.teachers}</b><small>Aktif hesap</small></div>
      </PanelCard></Col>
      <Col xs={24} md={12} xl={5}><PanelCard title="Dikkat Gerekenler" icon={<WarningOutlined className="eng-orange" />}>
        <div className="eng-attention-empty"><CheckCircleOutlined /><Text type="secondary">{stats.unread > 0 ? `${stats.unread} okunmamış mesaj sayacı bulunuyor.` : 'Mevcut mesaj sayaçlarında okunmamış kayıt görünmüyor.'}</Text></div>
      </PanelCard></Col>
    </Row>
  </div>;
}

function ModulesTab({ stats }) {
  const [role, setRole] = useState('Tümü');
  return <div className="eng-tab-content">
    <div className="eng-section-toolbar"><div><Title level={5}>Modül bazlı kayıt özeti</Title><Text type="secondary">Firebase'deki gerçek kayıtları modüllere göre inceleyin.</Text></div>
      <Select value={role} onChange={setRole} options={['Tümü','Veliler','Öğretmenler'].map(value=>({label:value,value}))} style={{width:150}} />
    </div>
    <PanelCard title="Modül kayıt sıralaması" icon={<BarChartOutlined className="eng-purple" />}>
      <Table rowKey="key" pagination={false} dataSource={stats.moduleRows} columns={[
        {title:'Modül',dataIndex:'name',render:(_,r)=><Space><span style={{color:r.color}}>{r.icon}</span><Text strong>{r.name}</Text></Space>},
        {title:'Kayıt',dataIndex:'count',align:'right'},
        {title:'Bilgi',dataIndex:'note'},
      ]}/>
      <Alert style={{marginTop:14}} showIcon type="info" message="Bu sayılar içerik/konuşma kayıtlarıdır. Gerçek modül açılış sayısı ve kullanıcı bazlı kullanım için mobil uygulamaya ayrıca analitik olayları eklenmelidir."/>
    </PanelCard>
  </div>;
}

function ContentTab({ stats }) {
  return <div className="eng-tab-content">
    <div className="eng-section-toolbar"><div><Title level={5}>İçerik etkileşim özeti</Title><Text type="secondary">Duyuru okunma ve anket yanıt kayıtları.</Text></div></div>
    <PanelCard title="Duyuru okunma raporu" icon={<BellOutlined className="eng-purple" />}>
      <Table rowKey="id" pagination={{pageSize:8}} dataSource={stats.announcementRows} columns={[
        {title:'Duyuru',dataIndex:'title'}, {title:'Hedeflenen',dataIndex:'target'}, {title:'Okuyan',dataIndex:'read'}, {title:'Okumayan',dataIndex:'unread'},
        {title:'Okunma oranı',dataIndex:'rate',render:v=>v===null?'—':<Progress percent={v} size="small"/>}
      ]}/>
    </PanelCard>
    <PanelCard title="Anket yanıtları" icon={<FormOutlined className="eng-purple" />}>
      <Row gutter={[12,12]} style={{marginBottom:14}}>
        <Col xs={24} sm={8}><MetricCard title="Anket sayısı" icon={<FormOutlined/>} tone="#8E44AD" value={stats.polls.length} note="Seçilen dönem"/></Col>
        <Col xs={24} sm={8}><MetricCard title="Toplam yanıt" icon={<CheckCircleOutlined/>} tone="#20B45B" value={stats.pollAnswers} note="Anket yanıt kayıtları"/></Col>
        <Col xs={24} sm={8}><MetricCard title="Aktif veli" icon={<TeamOutlined/>} tone="#3A7BFF" value={stats.parents} note="Katılım oranı hesabının paydası"/></Col>
      </Row>
      <Table rowKey="id" pagination={{pageSize:8}} dataSource={stats.pollRows} columns={[
        {title:'Anket',dataIndex:'title'},
        {title:'Yanıt',dataIndex:'answers'},
        {title:'Katılım',dataIndex:'rate',render:(v,r)=>v===null?'—':<Progress percent={v} size="small" format={()=>`${r.answers}/${r.eligible}`}/>},
        {title:'Seçenek dağılımı',dataIndex:'options',render:rows=>rows?.length?rows.map(row=><Tag key={row.label}>{row.label}: {row.count}</Tag>):'—'},
        {title:'Durum',dataIndex:'status',render:v=><Tag color={v==='Aktif'?'green':'default'}>{v}</Tag>}
      ]}/>
    </PanelCard>
    <PanelCard title="Galeri paylaşımları" icon={<PictureOutlined className="eng-purple"/>}>
      <Row gutter={[12,12]} style={{marginBottom:14}}>
        <Col xs={12} md={8}><MetricCard title="Paylaşım" icon={<PictureOutlined/>} tone="#3A7BFF" value={stats.gallery.length} note="Galeri kaydı"/></Col>
        <Col xs={12} md={8}><MetricCard title="Toplam medya" icon={<FileTextOutlined/>} tone="#20B45B" value={stats.galleryMediaCount} note="Fotoğraf + video"/></Col>
        <Col xs={12} md={8}><MetricCard title="Video" icon={<LineChartOutlined/>} tone="#FF9F1C" value={stats.galleryVideoCount} note={`Fotoğraf: ${stats.galleryImageCount}`}/></Col>
      </Row>
      <Table rowKey="id" pagination={{pageSize:8}} dataSource={stats.galleryRows} columns={[
        {title:'Paylaşım',dataIndex:'title'},
        {title:'Yükleyen',dataIndex:'uploader'},
        {title:'Hedef',dataIndex:'target'},
        {title:'Medya',dataIndex:'mediaCount'},
        {title:'Fotoğraf',dataIndex:'imageCount'},
        {title:'Video',dataIndex:'videoCount'},
        {title:'Tarih',dataIndex:'date',render:v=>v?new Date(v).toLocaleDateString('tr-TR'):'—'}
      ]}/>
    </PanelCard>
    <Alert showIcon type="info" message="Galeri görüntülenme geçmişi Firebase'de tutulmuyor. Bu rapor mevcut paylaşım, fotoğraf ve video kayıtlarını gösterir; görüntülenme sayısı içermez."/>
  </div>;
}

function UsersTab({ stats }) {
  const rows = stats.users.map(u=>({...u,name:[u.ad,u.soyad].filter(Boolean).join(' ')||u.kullaniciAdi||u.email||u.id,role:u.rol==='veli'?'Veli':'Öğretmen'}));
  return <div className="eng-tab-content">
    <Row gutter={[14,14]}>
      <Col xs={24} md={12}><MetricCard title="Aktif Veliler" icon={<UserOutlined />} tone="#3A7BFF" value={stats.parents} note="Kayıtlı aktif hesap" /></Col>
      <Col xs={24} md={12}><MetricCard title="Aktif Öğretmenler" icon={<TeamOutlined />} tone="#8E44AD" value={stats.teachers} note="Kayıtlı aktif hesap" /></Col>
    </Row>
    <PanelCard title="Kullanıcı listesi" icon={<TeamOutlined className="eng-purple" />}>
      <Table rowKey="id" pagination={{pageSize:10}} dataSource={rows} columns={[
        {title:'Kullanıcı',dataIndex:'name',render:v=><Space><Avatar icon={<UserOutlined/>}/>{v}</Space>},
        {title:'Rol',dataIndex:'role'}, {title:'Durum',render:()=> <Tag color="success">Aktif</Tag>}
      ]} locale={{emptyText:<Empty description="Aktif veli veya öğretmen hesabı bulunamadı."/>}}/>
    </PanelCard>
    <Alert showIcon type="info" message="Son giriş zamanı kullanıcı kayıtlarında doğrulanmadığı için burada gösterilmez."/>
  </div>;
}

function ReportsTab({ stats }) {
  const rows = [
    ['Duyuru',stats.announcements.length],['Anket',stats.polls.length],['Anket yanıtı',stats.pollAnswers],
    ['Konuşma kaydı',stats.messages.length],['Etkinlik kaydı',stats.events.length],['Galeri paylaşımı',stats.gallery.length],['Galeri medyası',stats.galleryMediaCount],['Galeri fotoğrafı',stats.galleryImageCount],['Galeri videosu',stats.galleryVideoCount],
    ['Okunmamış mesaj sayacı',stats.unread],
  ].map(([name,value])=>({name,value}));
  return <div className="eng-tab-content">
    <div className="eng-section-toolbar"><div><Title level={5}>Detaylı raporlar</Title><Text type="secondary">Seçilen dönemdeki kurum kayıtlarının özeti.</Text></div></div>
    <PanelCard title="Dönem özeti" icon={<FileTextOutlined className="eng-purple" />}>
      <Table rowKey="name" pagination={false} dataSource={rows} columns={[{title:'Kalem',dataIndex:'name'},{title:'Adet',dataIndex:'value',align:'right'}]}/>
    </PanelCard>
  </div>;
}

export default function EngagementCenterPage() {
  const { kres, kullanici } = useAuth();
  const kresId = kres?.id || kullanici?.kresId || kullanici?.kurumId || null;
  const adminId = kullanici?.uid || kullanici?.id || '';
  const [activeTab,setActiveTab] = useState('overview');
  const [period,setPeriod] = useState('30');
  const [data,setData] = useState({announcements:[],polls:[],messages:[],users:[],events:[],gallery:[]});
  const [readStats,setReadStats] = useState({});
  const [appUsage,setAppUsage] = useState(null);
  const [appUsageLoading,setAppUsageLoading] = useState(true);
  const [appUsageError,setAppUsageError] = useState('');
  const [loading,setLoading] = useState(true);
  useEffect(()=>{
    if(!kresId){setLoading(false);return undefined;}
    setLoading(true);
    const sources=[['announcements','duyurular'],['polls','anketler'],['messages','mesajKonusmalari'],['users','kullanicilar'],['events','etkinlikler'],['gallery','galeri']];
    let remaining=sources.length;
    const unsubs=sources.map(([key,path])=>onValue(
      query(ref(database,path),orderByChild('kresId'),equalTo(kresId)),
      snap=>{setData(prev=>({...prev,[key]:list(snap.val())}));remaining-=1;if(remaining===0)setLoading(false);},
      error=>{console.error('Etkileşim verisi okunamadı:',path,error);setData(prev=>({...prev,[key]:[]}));remaining-=1;if(remaining===0)setLoading(false);}
    ));
    return ()=>unsubs.forEach(unsub=>unsub());
  },[kresId]);
  useEffect(() => {
    let cancelled = false;
    if (!kresId) { setAppUsageLoading(false); return undefined; }
    setAppUsageLoading(true);
    setAppUsageError('');
    httpsCallable(functions, 'getInstitutionAppUsageStats')({})
      .then((result) => { if (!cancelled) setAppUsage(result.data || null); })
      .catch((error) => {
        console.error('Uygulama kullanım istatistikleri alınamadı:', error);
        if (!cancelled) setAppUsageError(error?.message || 'Kullanım istatistikleri şu anda alınamıyor.');
      })
      .finally(() => { if (!cancelled) setAppUsageLoading(false); });
    return () => { cancelled = true; };
  }, [kresId]);
  useEffect(()=>{
    let cancelled=false;
    const recent=[...data.announcements].sort((a,b)=>timestamp(b.createdAt)-timestamp(a.createdAt)).slice(0,30);
    if(!recent.length){setReadStats({});return undefined;}
    const callable=httpsCallable(functions,'getAnnouncementReadStats');
    Promise.all(recent.map(async item=>{
      try{const result=await callable({announcementId:item.id});return [item.id,result.data||{}];}
      catch(error){console.warn('Duyuru okunma raporu alınamadı:',item.id,error?.message);return [item.id,null];}
    })).then(pairs=>{if(!cancelled)setReadStats(Object.fromEntries(pairs));});
    return ()=>{cancelled=true;};
  },[data.announcements]);
  const periodData=useMemo(()=>{
    const announcements=data.announcements.filter(x=>inPeriod(x.createdAt||x.tarih,period));
    const polls=data.polls.filter(x=>inPeriod(x.createdAt||x.updatedAt,period));
    const messages=data.messages.filter(x=>inPeriod(x.sonMesajAt||x.updatedAt||x.createdAt,period));
    const events=data.events.filter(x=>inPeriod(x.createdAt,period));
    const gallery=data.gallery.filter(x=>inPeriod(x.createdAt,period));
    const activeUsers=data.users.filter(u=>u.aktif!==false&&(u.rol==='veli'||u.rol==='ogretmen'));
    const parents=activeUsers.filter(u=>u.rol==='veli').length;
    const teachers=activeUsers.filter(u=>u.rol==='ogretmen').length;
    const pollAnswers=polls.reduce((sum,p)=>sum+Object.keys(obj(p.cevaplar||p.answers||p.responses)).length,0);
    const unread=data.messages.reduce((sum,item)=>sum+safeUnread(item,adminId),0);
    const announcementRows=announcements.map(a=>{
      const s=readStats[a.id]||{};
      const target=Number(s.hedeflenen||0),read=Number(s.goruntulenen||0);
      return {id:a.id,title:a.baslik||a.title||'Duyuru',target:target||'—',read:read||'—',unread:s.goruntulenmeyen??(target?Math.max(0,target-read):'—'),rate:target?Math.round(read/target*100):null};
    });
    const targetCount=announcements.reduce((n,a)=>n+Number(readStats[a.id]?.hedeflenen||0),0);
    const readCount=announcements.reduce((n,a)=>n+Number(readStats[a.id]?.goruntulenen||0),0);
    const moduleRows=[
      {...modules.find(x=>x.key==='messages'),count:messages.length,note:'Konuşma kaydı'},
      {...modules.find(x=>x.key==='announcements'),count:announcements.length,note:'Duyuru kaydı'},
      {...modules.find(x=>x.key==='polls'),count:polls.length,note:'Anket kaydı'},
      {...modules.find(x=>x.key==='events'),count:events.length,note:'Yeni etkinlik kaydı'},
      {...modules.find(x=>x.key==='gallery'),count:gallery.length,note:'Galeri paylaşımı'},
    ];
    return {announcements,polls,messages,events,gallery,users:activeUsers,parents,teachers,userTotal:activeUsers.length,activeUsers:activeUsers.length,pollAnswers,unread,announcementRows,
      pollRows:polls.map(p=>{
        const answers=obj(p.cevaplar||p.answers||p.responses);
        const options=Array.isArray(p.secenekler||p.options)?(p.secenekler||p.options):[];
        const optionRows=options.map((option,index)=>{
          const label=typeof option==='string'?option:String(option?.label||option?.text||option?.baslik||`Seçenek ${index+1}`);
          return {label,count:Object.values(answers).filter(answer=>(answer?.secenek||answer?.option||answer?.answer)===label).length};
        });
        const answerCount=Object.keys(answers).length;
        return {id:p.id,title:p.baslik||p.title||'Anket',answers:answerCount,eligible:parents,rate:parents?Math.min(100,Math.round(answerCount/parents*100)):null,options:optionRows,status:p.aktif===false?'Pasif':'Aktif'};
      }),
      galleryRows:gallery.map(item=>{
        const media=Array.isArray(item.mediaItems)?item.mediaItems:[];
        const mediaCount=Number(item.mediaCount||media.length||1);
        const videoCount=media.length?media.filter(x=>x?.type==='video').length:(item.type==='video'?1:0);
        return {id:item.id,title:item.baslik||item.title||item.aciklama||'Galeri paylaşımı',uploader:item.yukleyenAd||item.kullaniciAdi||'—',target:item.hedefAdi||'—',mediaCount,videoCount,imageCount:Math.max(0,mediaCount-videoCount),date:timestamp(item.createdAt)};
      }),
      galleryMediaCount:gallery.reduce((sum,item)=>sum+Number(item.mediaCount||(Array.isArray(item.mediaItems)?item.mediaItems.length:1)),0),
      galleryVideoCount:gallery.reduce((sum,item)=>{
        const media=Array.isArray(item.mediaItems)?item.mediaItems:[];
        return sum+(media.length?media.filter(x=>x?.type==='video').length:(item.type==='video'?1:0));
      },0),
      galleryImageCount:gallery.reduce((sum,item)=>{
        const media=Array.isArray(item.mediaItems)?item.mediaItems:[];
        const total=Number(item.mediaCount||media.length||1);
        const videos=media.length?media.filter(x=>x?.type==='video').length:(item.type==='video'?1:0);
        return sum+Math.max(0,total-videos);
      },0),
      targetCount,readCount,readRate:targetCount?Math.round(readCount/targetCount*100):0,moduleRows};
  },[data,period,readStats,adminId]);
  const tabItems=[
    {key:'overview',label:<span><AppstoreOutlined/> Genel Bakış</span>},
    {key:'modules',label:<span><BarChartOutlined/> Modül Kullanımı</span>},
    {key:'content',label:<span><ReadOutlined/> İçerik Etkileşimleri</span>},
    {key:'users',label:<span><TeamOutlined/> Kullanıcı Analizi</span>},
    {key:'reports',label:<span><FileTextOutlined/> Detaylı Raporlar</span>},
  ];
  const periodLabel=period==='today'?'Bugün':`Son ${period} Gün`;
  return <div className="engagement-page">
    <div className="eng-page-heading">
      <div className="eng-heading-copy">
        <div className="eng-breadcrumb"><Text type="secondary">Ana Sayfa</Text><span>›</span><Text strong>Kurum Etkileşim Merkezi</Text></div>
        <div className="eng-title-row"><span className="eng-title-icon"><LineChartOutlined/></span><div><Title level={3}>Kurum Etkileşim Merkezi</Title><Text type="secondary">{kres?.ad||kres?.isim||'Kurum'} · Firebase canlı kurum verileri</Text></div></div>
      </div>
      <Space wrap className="eng-heading-actions">
        <Select value={period} onChange={setPeriod} options={[{value:'today',label:'Bugün'},{value:'7',label:'Son 7 Gün'},{value:'30',label:'Son 30 Gün'}]} style={{minWidth:150}}/>
        <Tooltip title="Rapor dışa aktarma sonraki geliştirme adımında etkinleştirilecek"><Button type="primary" icon={<DownloadOutlined/>} disabled>Raporu İndir</Button></Tooltip>
      </Space>
    </div>
    <Tabs className="eng-main-tabs" activeKey={activeTab} onChange={setActiveTab} items={tabItems}/>
    <div className="eng-period-caption"><ClockCircleOutlined/> {periodLabel} · {loading?'Firebase verileri yükleniyor…':'Firebase verileri güncel'}</div>
    {loading?<div style={{padding:48,textAlign:'center'}}><Spin size="large"/></div>:!kresId?<Alert type="warning" showIcon message="Kurum bilgisi bulunamadı" description="Oturum kullanıcısının kurum kimliği okunamadı."/>:<>
      {activeTab==='overview'&&<><AppUsageSummary usage={appUsage} loading={appUsageLoading} error={appUsageError}/><OverviewTab stats={periodData} loading={loading} period={period}/></>}
      {activeTab==='modules'&&<ModulesTab stats={periodData}/>}
      {activeTab==='content'&&<ContentTab stats={periodData}/>}
      {activeTab==='users'&&<UsersTab stats={periodData}/>}
      {activeTab==='reports'&&<ReportsTab stats={periodData}/>}
    </>}
  </div>;
}
