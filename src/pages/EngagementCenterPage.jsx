import React, { useMemo, useState } from 'react';
import {
  Alert, Avatar, Badge, Button, Card, Col, Empty, Progress, Row, Segmented,
  Select, Space, Statistic, Table, Tabs, Tag, Tooltip, Typography,
} from 'antd';
import {
  LineChartOutlined, AppstoreOutlined, BarChartOutlined, BellOutlined,
  CalendarOutlined, CheckCircleOutlined, ClockCircleOutlined, DownloadOutlined,
  EyeOutlined, FileSearchOutlined, FileTextOutlined, HeartOutlined,
  LineChartOutlined, MessageOutlined, PictureOutlined, ReadOutlined,
  RiseOutlined, TeamOutlined, UserOutlined, WarningOutlined,
} from '@ant-design/icons';
import { useAuth } from '../context/AuthContext';
import { THEME } from '../theme';
import './EngagementCenterPage.css';

const { Title, Text } = Typography;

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

const emptyModuleRows = modules.map((item) => ({ ...item, users: null, views: null, rate: null }));
const tabItems = [
  { key: 'overview', label: <span><AppstoreOutlined /> Genel Bakış</span> },
  { key: 'modules', label: <span><BarChartOutlined /> Modül Kullanımı</span> },
  { key: 'content', label: <span><ReadOutlined /> İçerik Etkileşimleri</span> },
  { key: 'users', label: <span><TeamOutlined /> Kullanıcı Analizi</span> },
  { key: 'reports', label: <span><FileTextOutlined /> Detaylı Raporlar</span> },
];

function PanelCard({ title, icon, extra, children, className = '' }) {
  return <Card className={`eng-card ${className}`} title={<Space size={9}>{icon}<span>{title}</span></Space>} extra={extra}>{children}</Card>;
}

function MetricCard({ title, icon, tone, note }) {
  return (
    <Card className="eng-metric-card" bordered>
      <div className="eng-metric-top">
        <span className="eng-metric-icon" style={{ color: tone, background: `${tone}15` }}>{icon}</span>
        <Text className="eng-metric-label">{title}</Text>
      </div>
      <div className="eng-metric-value">—</div>
      <div className="eng-metric-foot"><Text type="secondary">{note}</Text><Tag bordered={false} color="default">Veri bekleniyor</Tag></div>
    </Card>
  );
}

function EmptyChart({ title = 'Henüz kullanım verisi yok', description = 'Mobil uygulamaya kullanım takibi eklendiğinde grafik burada otomatik oluşacak.' }) {
  return (
    <div className="eng-empty-chart">
      <div className="eng-chart-placeholder">
        {[34, 52, 42, 68, 48, 76, 58, 84, 63, 72, 54, 90].map((height, index) => (
          <span key={index} style={{ height: `${height}%`, opacity: 0.22 + index * 0.035 }} />
        ))}
      </div>
      <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={<><Text strong>{title}</Text><br /><Text type="secondary">{description}</Text></>} />
    </div>
  );
}

function ModuleList({ least = false }) {
  const rows = least ? [...emptyModuleRows].reverse().slice(0, 5) : emptyModuleRows.slice(0, 5);
  return (
    <div className="eng-module-list">
      {rows.map((item, index) => (
        <div className="eng-module-row" key={item.key}>
          <span className={`eng-rank ${least ? 'is-low' : ''}`}>{index + 1}</span>
          <span className="eng-module-icon" style={{ color: item.color, background: `${item.color}15` }}>{item.icon}</span>
          <span className="eng-module-name">{item.name}</span>
          <span className="eng-module-rate">—</span>
          <Progress percent={0} showInfo={false} strokeColor={least ? '#F59E0B' : THEME.primary} trailColor="#EEEAF8" />
          <Text type="secondary" className="eng-module-users">— kullanıcı</Text>
        </div>
      ))}
      <Text type="secondary" className="eng-data-note">Sıralamalar, mobil kullanım kayıtları gelmeye başladığında hesaplanacak.</Text>
    </div>
  );
}

function OverviewTab() {
  return (
    <div className="eng-tab-content">
      <Row gutter={[14, 14]}>
        <Col xs={24} sm={12} xl={6}><MetricCard title="Bugün Aktif Kullanıcı" icon={<UserOutlined />} tone="#3A7BFF" note="Bugün uygulamayı açan farklı kişiler" /></Col>
        <Col xs={24} sm={12} xl={6}><MetricCard title="Son 7 Gün Aktif Kullanıcı" icon={<CalendarOutlined />} tone="#8E44AD" note="Son 7 günde en az bir giriş" /></Col>
        <Col xs={24} sm={12} xl={6}><MetricCard title="Son 30 Gün Aktif Kullanıcı" icon={<LineChartOutlined />} tone="#20B45B" note="Son 30 günde en az bir giriş" /></Col>
        <Col xs={24} sm={12} xl={6}><MetricCard title="Toplam Uygulama Açılışı" icon={<RiseOutlined />} tone="#FF9F1C" note="Seçilen dönemdeki toplam açılış" /></Col>
      </Row>

      <Row gutter={[14, 14]} className="eng-overview-charts">
        <Col xs={24} xl={15}>
          <PanelCard title="Uygulama Kullanım Trendi" icon={<LineChartOutlined className="eng-purple" />} extra={<Segmented options={['Günlük', '7 Günlük', '30 Günlük']} defaultValue="Günlük" />}>
            <EmptyChart />
          </PanelCard>
        </Col>
        <Col xs={24} xl={9}>
          <PanelCard title="Kullanım Oranı" icon={<LineChartOutlined className="eng-purple" />}>
            <div className="eng-usage-empty">
              <Progress type="circle" percent={0} size={142} strokeColor="#20B45B" format={() => '—'} />
              <div className="eng-usage-legend">
                <div><span className="eng-dot" style={{ background: '#20B45B' }} /> Günlük kullanım <b>—</b></div>
                <div><span className="eng-dot" style={{ background: '#3A7BFF' }} /> 7 günlük kullanım <b>—</b></div>
                <div><span className="eng-dot" style={{ background: '#8E44AD' }} /> 30 günlük kullanım <b>—</b></div>
                <Text type="secondary">Kullanıcı aktifliği hesaplanacak.</Text>
              </div>
            </div>
          </PanelCard>
        </Col>
      </Row>

      <Row gutter={[14, 14]}>
        <Col xs={24} xl={12}><PanelCard title="En Çok Kullanılan 5 Modül" icon={<RiseOutlined className="eng-gold" />}><ModuleList /></PanelCard></Col>
        <Col xs={24} xl={12}><PanelCard title="En Az Kullanılan 5 Modül" icon={<WarningOutlined className="eng-orange" />}><ModuleList least /></PanelCard></Col>
      </Row>

      <Row gutter={[14, 14]} className="eng-bottom-grid">
        <Col xs={24} xl={14}>
          <PanelCard title="İçerik Etkileşimleri" icon={<ReadOutlined className="eng-purple" />}>
            <div className="eng-interaction-tiles">
              {[
                ['Duyurular', <BellOutlined />, '#FF4D6D'],
                ['Galeri', <PictureOutlined />, '#3A7BFF'],
                ['Etkinlikler', <CalendarOutlined />, '#FF9F1C'],
                ['Anketler', <BarChartOutlined />, '#8E44AD'],
                ['Mesajlar', <MessageOutlined />, '#3A7BFF'],
              ].map(([label, icon, color]) => <div className="eng-interaction-tile" key={label}>
                <span style={{ color }}>{icon}</span><b>{label}</b><strong>—</strong><small>Veri bekleniyor</small>
              </div>)}
            </div>
          </PanelCard>
        </Col>
        <Col xs={24} md={12} xl={5}>
          <PanelCard title="Kullanıcı Analizi" icon={<TeamOutlined className="eng-purple" />}>
            <div className="eng-role-card"><Avatar icon={<UserOutlined />} style={{ background: '#EAF2FF', color: '#3A7BFF' }} /><span>Veliler</span><b>—</b><small>Aktif kullanıcı</small></div>
            <div className="eng-role-card"><Avatar icon={<TeamOutlined />} style={{ background: '#F2EAFE', color: '#8E44AD' }} /><span>Öğretmenler</span><b>—</b><small>Aktif kullanıcı</small></div>
          </PanelCard>
        </Col>
        <Col xs={24} md={12} xl={5}>
          <PanelCard title="Dikkat Gerekenler" icon={<WarningOutlined className="eng-orange" />}>
            <div className="eng-attention-empty"><CheckCircleOutlined /><Text type="secondary">Kullanım verileri oluştuğunda düşük katılım ve uzun süredir giriş yapmayan kullanıcılar burada gösterilecek.</Text></div>
          </PanelCard>
        </Col>
      </Row>
    </div>
  );
}

function ModulesTab() {
  const [role, setRole] = useState('Tümü');
  return <div className="eng-tab-content">
    <div className="eng-section-toolbar">
      <div><Title level={5}>Modül bazlı kullanım</Title><Text type="secondary">Hangi özelliklerin ne sıklıkla kullanıldığını inceleyin.</Text></div>
      <Select value={role} onChange={setRole} options={['Tümü', 'Veliler', 'Öğretmenler'].map((value) => ({ label: value, value }))} style={{ width: 150 }} />
    </div>
    <Row gutter={[14, 14]}>
      <Col xs={24} md={8}><MetricCard title="Toplam Modül Kullanımı" icon={<AppstoreOutlined />} tone="#6C3DEB" note={role === 'Tümü' ? 'Tüm kullanıcı rolleri' : role} /></Col>
      <Col xs={24} md={8}><MetricCard title="Modül Kullanan Kişi" icon={<TeamOutlined />} tone="#20B45B" note="Benzersiz kullanıcı sayısı" /></Col>
      <Col xs={24} md={8}><MetricCard title="Ortalama Kullanım" icon={<BarChartOutlined />} tone="#FF9F1C" note="Kullanıcı başına modül kullanımı" /></Col>
    </Row>
    <PanelCard title="Modül kullanım sıralaması" icon={<BarChartOutlined className="eng-purple" />}>
      <Table rowKey="key" pagination={false} dataSource={emptyModuleRows} columns={[
        { title: 'Modül', dataIndex: 'name', render: (_, row) => <Space><span style={{ color: row.color }}>{row.icon}</span><Text strong>{row.name}</Text></Space> },
        { title: 'Benzersiz kullanıcı', dataIndex: 'users', render: () => '—' },
        { title: 'Toplam kullanım', dataIndex: 'views', render: () => '—' },
        { title: 'Aktif kullanıcı oranı', dataIndex: 'rate', render: () => <Progress percent={0} showInfo={false} /> },
        { title: 'Durum', render: () => <Tag>Veri bekleniyor</Tag> },
      ]} />
    </PanelCard>
    <Alert showIcon type="info" message="Bu ekran mobil uygulamadan modül açılış kayıtları gelmeye başladığında gerçek sıralamaları gösterecek." />
  </div>;
}

function ContentTab() {
  const contentRows = [
    { key: 'announcements', name: 'Duyurular', icon: <BellOutlined />, status: 'Mevcut okundu bilgisi kullanılabilir.' },
    { key: 'gallery', name: 'Galeri', icon: <PictureOutlined />, status: 'Görüntüleme takibi için mobil kayıt gerekli.' },
    { key: 'events', name: 'Etkinlikler', icon: <CalendarOutlined />, status: 'Görüntüleme takibi için mobil kayıt gerekli.' },
    { key: 'polls', name: 'Anketler', icon: <BarChartOutlined />, status: 'Yanıt kayıtları incelenerek raporlanacak.' },
    { key: 'messages', name: 'Mesajlar', icon: <MessageOutlined />, status: 'Mevcut okundu / okunmadı alanları incelenecek.' },
  ];
  return <div className="eng-tab-content">
    <div className="eng-section-toolbar"><div><Title level={5}>İçerik etkileşim özeti</Title><Text type="secondary">Paylaşılan içeriklerin veli ve öğretmenlere erişimini takip edin.</Text></div></div>
    <Row gutter={[14, 14]}>{contentRows.map((item) => <Col xs={24} sm={12} xl={8} key={item.key}>
      <Card className="eng-content-card"><div className="eng-content-icon">{item.icon}</div><Title level={5}>{item.name}</Title><Statistic value="—" suffix="%" /><Progress percent={0} showInfo={false} /><Text type="secondary">{item.status}</Text></Card>
    </Col>)}</Row>
  </div>;
}

function UsersTab() {
  const columns = [
    { title: 'Kullanıcı', dataIndex: 'name', render: () => <Space><Avatar size="small" icon={<UserOutlined />} /><span>—</span></Space> },
    { title: 'Rol', dataIndex: 'role', render: () => '—' },
    { title: 'Sınıf', dataIndex: 'className', render: () => '—' },
    { title: 'Son giriş', dataIndex: 'lastSeen', render: () => '—' },
    { title: 'Durum', render: () => <Tag>Veri bekleniyor</Tag> },
  ];
  return <div className="eng-tab-content">
    <Row gutter={[14, 14]}>
      <Col xs={24} md={12}><MetricCard title="Aktif Veliler" icon={<UserOutlined />} tone="#3A7BFF" note="Seçilen dönemde giriş yapanlar" /></Col>
      <Col xs={24} md={12}><MetricCard title="Aktif Öğretmenler" icon={<TeamOutlined />} tone="#8E44AD" note="Seçilen dönemde giriş yapanlar" /></Col>
    </Row>
    <PanelCard title="Kullanıcı aktivite listesi" icon={<TeamOutlined className="eng-purple" />} extra={<Select defaultValue="all" style={{ width: 150 }} options={[{ value: 'all', label: 'Tüm kullanıcılar' }, { value: 'parent', label: 'Veliler' }, { value: 'teacher', label: 'Öğretmenler' }]} />}>
      <Table rowKey="key" columns={columns} dataSource={[]} locale={{ emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Kullanıcı giriş kayıtları henüz bulunmuyor." /> }} pagination={{ pageSize: 8 }} />
    </PanelCard>
    <Alert showIcon type="info" message="Son giriş ve aktiflik listesi, mobil uygulamanın oturum kayıtlarıyla beslenecek." />
  </div>;
}

function ReportsTab() {
  return <div className="eng-tab-content">
    <div className="eng-section-toolbar"><div><Title level={5}>Detaylı raporlar</Title><Text type="secondary">Kurum kullanımını tarih ve kullanıcı grubuna göre inceleyin.</Text></div></div>
    <Row gutter={[14, 14]}>
      {[
        { title: 'Uygulama kullanım raporu', desc: 'Günlük, haftalık ve aylık aktif kullanıcılar', icon: <LineChartOutlined /> },
        { title: 'Modül kullanım raporu', desc: 'Modüllerin kullanım sıklığı ve kullanıcı dağılımı', icon: <AppstoreOutlined /> },
        { title: 'İçerik etkileşim raporu', desc: 'Duyuru, galeri, etkinlik ve anket etkileşimleri', icon: <EyeOutlined /> },
        { title: 'Kullanıcı aktivite raporu', desc: 'Veli ve öğretmen giriş / aktiflik bilgileri', icon: <TeamOutlined /> },
      ].map((item) => <Col xs={24} md={12} key={item.title}><Card className="eng-report-card"><div className="eng-report-icon">{item.icon}</div><div><Text strong>{item.title}</Text><div><Text type="secondary">{item.desc}</Text></div><Tag color="default">Veri kaynağı bekleniyor</Tag></div><Button disabled icon={<DownloadOutlined />}>Dışa aktar</Button></Card></Col>)}
    </Row>
  </div>;
}

export default function EngagementCenterPage() {
  const { kres } = useAuth();
  const [activeTab, setActiveTab] = useState('overview');
  const [period, setPeriod] = useState('30');
  const periodLabel = useMemo(() => ({ '7': 'Son 7 Gün', '30': 'Son 30 Gün', 'today': 'Bugün' }[period]), [period]);

  return (
    <div className="engagement-page">
      <div className="eng-page-heading">
        <div className="eng-heading-copy">
          <div className="eng-breadcrumb"><Text type="secondary">Ana Sayfa</Text><span>›</span><Text strong>Kurum Etkileşim Merkezi</Text></div>
          <div className="eng-title-row"><span className="eng-title-icon"><LineChartOutlined /></span><div><Title level={3}>Kurum Etkileşim Merkezi</Title><Text type="secondary">{kres?.ad || kres?.isim || 'Kurum'} · Uygulama kullanımı, modül etkileşimleri ve veli-öğretmen analizleri</Text></div></div>
        </div>
        <Space wrap className="eng-heading-actions">
          <Select value={period} onChange={setPeriod} options={[{ value: 'today', label: 'Bugün' }, { value: '7', label: 'Son 7 Gün' }, { value: '30', label: 'Son 30 Gün' }]} style={{ minWidth: 150 }} />
          <Tooltip title="Gerçek kullanım verileri bağlandığında rapor dışa aktarılabilecek"><Button type="primary" icon={<DownloadOutlined />} disabled>Raporu İndir</Button></Tooltip>
        </Space>
      </div>

      <Tabs className="eng-main-tabs" activeKey={activeTab} onChange={setActiveTab} items={tabItems.map((item) => ({ ...item, children: null }))} />
      <div className="eng-period-caption"><ClockCircleOutlined /> {periodLabel} · Gerçek kullanım kayıtları bağlandığında veriler burada gösterilecek.</div>
      {activeTab === 'overview' && <OverviewTab />}
      {activeTab === 'modules' && <ModulesTab />}
      {activeTab === 'content' && <ContentTab />}
      {activeTab === 'users' && <UsersTab />}
      {activeTab === 'reports' && <ReportsTab />}
    </div>
  );
}
