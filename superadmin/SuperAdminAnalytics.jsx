import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Card, Col, Row, Select, Table, Tag, Typography, Statistic, Progress, Empty, Button } from 'antd';
import { ThunderboltOutlined, ApartmentOutlined, TeamOutlined, LoginOutlined, RiseOutlined, ClockCircleOutlined, CalendarOutlined, EyeOutlined } from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import { getPlatformSnapshot, getUsageLogs, normalizeUsageLogs, usageSummary, monthlyUsageSeries, getAvailableUsageYears, getTrialInfo } from './superadminService';

const { Title, Text } = Typography;
const card = { borderRadius: 16, border: '1px solid #ECECF2', boxShadow: '0 8px 24px rgba(26,20,56,.05)' };
const DAY = 24 * 60 * 60 * 1000;
function dateText(ts) { return ts ? new Date(Number(ts)).toLocaleString('tr-TR') : '—'; }
function getInstitutionName(institution, id) { return institution?.ad || institution?.adSoyad || institution?.isim || institution?.kresAdi || id; }
function health(score) { if (score >= 75) return { label: 'Çok aktif', color: 'green' }; if (score >= 50) return { label: 'Aktif', color: 'blue' }; if (score >= 20) return { label: 'Düşük kullanım', color: 'orange' }; return { label: 'Pasif', color: 'red' }; }
function getModuleLabel(log) {
 const raw=String(log.screen||log.modul||log.module||'').trim(), key=raw.toLowerCase().replace(/[^a-z0-9]/g,'');
 const labels={teachmeals:'Yemek Listesi',parentmeals:'Yemek Listesi',parentsummary:'Günlük Özet',childreport:'Gelişim Raporu',parentreports:'Gelişim Raporları',teachermessages:'Mesajlar',parentmessages:'Mesajlar',parentmessagestab:'Mesajlar',messagedetail:'Mesajlar',teachergallery:'Galeri',parentgallery:'Galeri',teacherannouncements:'Duyurular',parentannouncements:'Duyurular',announcementlist:'Duyurular',teacherevents:'Etkinlikler',parentevents:'Etkinlikler',teacherschedule:'Ders Programı',parentschedule:'Ders Programı',teacherattendance:'Yoklama',parentattendance:'Yoklama',teachersupport:'Destek',parentsupport:'Destek',teacherbirthdays:'Doğum Günleri',parentbirthdays:'Doğum Günleri',teacherphysicaldevelopment:'Fiziksel Gelişim',parentdevelopmenttab:'Gelişim Takibi',teachermedical:'Sağlık Takibi',parentservice:'Servis',teacherchildren:'Çocuklar',childlist:'Çocuklar',institutionsettings:'Kurum Ayarları',legaldocuments:'Yasal Belgeler',paymentlist:'Ödeme Yönetimi',parentpayments:'Ödemeler',adminfeesettings:'Ücret Tarifesi',teacherdutyroster:'Nöbet Çizelgesi',teacherdashboard:'Ana Sayfa',parentdashboard:'Ana Sayfa',dashboard:'Ana Sayfa',parenttabs:'Veli Paneli',teachertabs:'Öğretmen Paneli',admintabs:'Yönetici Paneli',teacherprofile:'Profil',parentprofile:'Profil',adminprofile:'Profil',profile:'Profil'};
 return labels[key]||raw.replace(/([a-z])([A-Z])/g,'$1 $2').replace(/[_-]+/g,' ')||'Diğer';
}
function isModuleEntry(log){const a=String(log.action||log.islem||'').toLowerCase(),s=String(log.screen||'').toLowerCase();return a==='screen_view'&&!['login','parenttabs','teachertabs','admintabs'].includes(s);}

export default function SuperAdminAnalytics() {
  const navigate = useNavigate();
  const [snapshot, setSnapshot] = useState(null);
  const [logs, setLogs] = useState([]);
  const [kresId, setKresId] = useState('all');
  const [year, setYear] = useState(new Date().getFullYear());
  const [error, setError] = useState('');

  useEffect(() => {
    Promise.all([getPlatformSnapshot(), getUsageLogs()])
      .then(([s, raw]) => { const normalized = normalizeUsageLogs(raw); setSnapshot(s); setLogs(normalized); const years = getAvailableUsageYears(normalized); if (years.length) setYear(years[0]); })
      .catch((e) => setError(e?.message || 'Analitik verileri alınamadı.'));
  }, []);

  const filtered = useMemo(() => kresId === 'all' ? logs : logs.filter((x) => x.kresId === kresId), [logs, kresId]);
  const moduleVisitLogs = useMemo(() => filtered.filter(isModuleEntry), [filtered]);
  const summary = useMemo(() => usageSummary(moduleVisitLogs), [moduleVisitLogs]);
  const availableYears = useMemo(() => getAvailableUsageYears(moduleVisitLogs), [moduleVisitLogs]);

  const trend = useMemo(() => {
    const rows = [];
    const now = Date.now();
    for (let i = 29; i >= 0; i -= 1) {
      const start = new Date(now - i * DAY); start.setHours(0, 0, 0, 0);
      const from = start.getTime();
      const dayLogs = moduleVisitLogs.filter((x) => Number(x.timestamp) >= from && Number(x.timestamp) < from + DAY);
      rows.push({ key: start.toISOString().slice(0, 10), label: start.toLocaleDateString('tr-TR', { day: '2-digit', month: 'short' }), events: dayLogs.length, users: new Set(dayLogs.map((x) => x.kullaniciId).filter(Boolean)).size, institutions: new Set(dayLogs.map((x) => x.kresId).filter(Boolean)).size });
    }
    return rows;
  }, [moduleVisitLogs]);
  const trendMax = Math.max(1, ...trend.map((x) => x.events));

  // App açılışı metrikleri: sadece mobil takipçinin app_open olayı sayılır.
  const appOpenLogs = useMemo(() => filtered.filter((x) => String(x.action || x.islem || '').toLowerCase() === 'app_open'), [filtered]);
  const appOpenTodayStart = useMemo(() => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); }, []);
  const appOpen7Start = Date.now() - 7 * DAY;
  const appOpen30Start = Date.now() - 30 * DAY;
  const appOpensToday = appOpenLogs.filter((x) => Number(x.timestamp) >= appOpenTodayStart);
  const appOpens7 = appOpenLogs.filter((x) => Number(x.timestamp) >= appOpen7Start);
  const appOpens30 = appOpenLogs.filter((x) => Number(x.timestamp) >= appOpen30Start);
  const getOpenRate = useMemo(() => {
    const denominator = kresId === 'all'
      ? Object.values(snapshot?.usersByKres || {}).reduce((sum, value) => sum + Number(value || 0), 0)
      : (snapshot?.usersByKres?.[kresId] || 0);
    const count = (from) => new Set(appOpenLogs
      .filter((x) => Number(x.timestamp) >= from)
      .map((x) => x.kullaniciId || x.userId)
      .filter(Boolean)).size;
    const todayUsers = count(appOpenTodayStart);
    const weekUsers = count(appOpen7Start);
    const monthUsers = count(appOpen30Start);
    return {
      denominator,
      today: { users: todayUsers, percent: denominator ? Math.round(todayUsers / denominator * 100) : 0 },
      week: { users: weekUsers, percent: denominator ? Math.round(weekUsers / denominator * 100) : 0 },
      month: { users: monthUsers, percent: denominator ? Math.round(monthUsers / denominator * 100) : 0 }
    };
  }, [appOpenLogs, appOpenTodayStart, appOpen7Start, appOpen30Start, snapshot, kresId]);
  const appOpenTrend = useMemo(() => Array.from({ length: 30 }, (_, index) => {
    const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - (29 - index));
    const from = d.getTime(); const rows = appOpenLogs.filter((x) => Number(x.timestamp) >= from && Number(x.timestamp) < from + DAY);
    return { key: d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(), label: d.toLocaleDateString('tr-TR', { day: '2-digit', month: 'short' }), opens: rows.length, users: new Set(rows.map((x) => x.kullaniciId || x.userId).filter(Boolean)).size };
  }), [appOpenLogs]);
  const appOpenTrendMax = Math.max(1, ...appOpenTrend.map((x) => x.opens));
  const appOpenUsers = useMemo(() => {
    const map = {};
    appOpenLogs.forEach((x) => {
      const uid = x.kullaniciId || x.userId; if (!uid) return;
      if (!map[uid]) map[uid] = { id: uid, name: x.kullaniciAdi || x.userName || uid, role: x.rol || x.role || '—', today: 0, last7: 0, last30: 0, total: 0, last: 0 };
      const row = map[uid]; const ts = Number(x.timestamp || 0); row.total += 1; row.last = Math.max(row.last, ts);
      if (ts >= appOpenTodayStart) row.today += 1; if (ts >= appOpen7Start) row.last7 += 1; if (ts >= appOpen30Start) row.last30 += 1;
    });
    return Object.values(map).sort((x, y) => y.total - x.total);
  }, [appOpenLogs, appOpenTodayStart, appOpen7Start, appOpen30Start]);

  const yearlyMonthly = useMemo(() => monthlyUsageSeries(moduleVisitLogs, year), [moduleVisitLogs, year]);
  const monthlyMax = Math.max(1, ...yearlyMonthly.map((x) => x.events));
  const selectedYearTotal = useMemo(() => yearlyMonthly.reduce((sum, x) => sum + x.events, 0), [yearlyMonthly]);
  const selectedYearUsers = useMemo(() => new Set(moduleVisitLogs.filter((x) => { const ts = Number(x.timestamp); return ts > 0 && new Date(ts).getFullYear() === year; }).map((x) => x.kullaniciId).filter(Boolean)).size, [moduleVisitLogs, year]);
  const selectedYearInstitutions = useMemo(() => new Set(moduleVisitLogs.filter((x) => { const ts = Number(x.timestamp); return ts > 0 && new Date(ts).getFullYear() === year; }).map((x) => x.kresId).filter(Boolean)).size, [moduleVisitLogs, year]);

  const users = useMemo(() => {
    const map = {};
    moduleVisitLogs.forEach((x) => {
      const id=x.kullaniciId||x.userId; if(!id)return;
      if(!map[id])map[id]={id,events:0,last:0,today:0,last7:0,modules:new Set(),lastPlaces:[],name:x.kullaniciAdi||x.userName||id,role:x.rol||x.role||'—'};
      const row=map[id],ts=Number(x.timestamp||0); row.events+=1; row.last=Math.max(row.last,ts); row.modules.add(getModuleLabel(x));
      if(ts>=summary.todayStart)row.today+=1; if(ts>=summary.last7Start)row.last7+=1;
      row.lastPlaces.push({label:getModuleLabel(x),timestamp:ts});
    });
    return Object.values(map).map((x)=>({...x,modules:[...x.modules].join(', ')||'—',lastPlaces:x.lastPlaces.sort((a,b)=>b.timestamp-a.timestamp).slice(0,5)})).sort((a,b)=>b.events-a.events);
  }, [moduleVisitLogs, summary]);

  const moduleRows = useMemo(() => {
    const map = {};
    moduleVisitLogs.forEach((x)=>{const key=getModuleLabel(x);map[key]=(map[key]||0)+1;});
    return Object.entries(map).map(([modul,events])=>({modul,events})).sort((a,b)=>b.events-a.events);
  }, [moduleVisitLogs]);

  const institutionRows = useMemo(() => {
    const map = {}, userSets = {}, lastByInstitution = {}, moduleSets = {}, openToday = {}, open7 = {}, open30 = {}, openAll = {};
    moduleVisitLogs.forEach((x)=>{const id=x.kresId;if(!id)return;map[id]=(map[id]||0)+1;if(!userSets[id])userSets[id]=new Set();if(x.kullaniciId)userSets[id].add(x.kullaniciId);if(!moduleSets[id])moduleSets[id]=new Set();moduleSets[id].add(getModuleLabel(x));lastByInstitution[id]=Math.max(lastByInstitution[id]||0,Number(x.timestamp||0));});
    appOpenLogs.forEach((x)=>{const id=x.kresId;if(!id)return;const ts=Number(x.timestamp||0);openAll[id]=(openAll[id]||0)+1;if(ts>=appOpenTodayStart)openToday[id]=(openToday[id]||0)+1;if(ts>=appOpen7Start)open7[id]=(open7[id]||0)+1;if(ts>=appOpen30Start)open30[id]=(open30[id]||0)+1;});
    return (snapshot?.institutions || []).map((institution) => {
      const id = institution.id, events = map[id] || 0, activeUsers = userSets[id]?.size || 0, totalUsers = snapshot?.usersByKres?.[id] || 0;
      const usage = totalUsers ? Math.min(100, Math.round(activeUsers / totalUsers * 100)) : (events ? 100 : 0);
      const score = Math.min(100, Math.round(usage * .55 + Math.min(events, 100) * .25 + (lastByInstitution[id] && Date.now() - lastByInstitution[id] < 7 * DAY ? 20 : 0)));
      return { id, name: getInstitutionName(institution, id), events, activeUsers, totalUsers, usage, score, last: lastByInstitution[id] || 0, modules: moduleSets[id]?.size || 0, appOpensToday: openToday[id] || 0, appOpens7: open7[id] || 0, appOpens30: open30[id] || 0, appOpensTotal: openAll[id] || 0 };
    }).filter((row) => kresId === 'all' || row.id === kresId).sort((a, b) => b.score - a.score || b.events - a.events);
  }, [moduleVisitLogs, appOpenLogs, snapshot, kresId, appOpenTodayStart, appOpen7Start, appOpen30Start]);
  const overallHealth = useMemo(() => institutionRows.length ? Math.round(institutionRows.reduce((sum, x) => sum + x.score, 0) / institutionRows.length) : 0, [institutionRows]);

  const trialRows = useMemo(() => (snapshot?.institutions || []).map((institution) => {
    const id = institution.id; const sub = snapshot?.subscriptionsByKres?.[id]; const info = getTrialInfo(sub, moduleVisitLogs.filter((x) => x.kresId === id));
    return info ? { id, name: getInstitutionName(institution, id), ...info } : null;
  }).filter(Boolean).filter((x) => kresId === 'all' || x.id === kresId).sort((a, b) => Number(a.ended) - Number(b.ended) || a.remainingDays - b.remainingDays), [snapshot, moduleVisitLogs, kresId]);

  const kresOptions = snapshot?.institutions.map((r) => ({ value: r.id, label: getInstitutionName(r, r.id) })) || [];
  if (error) return <Alert type="error" showIcon message="Analitik yüklenemedi" description={error} />;
  if (!snapshot) return <Card loading style={card} />;

  return <div style={{ maxWidth: 1500, margin: '0 auto' }}>
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 16, alignItems: 'flex-end', marginBottom: 20 }}>
      <div><Title level={2} style={{ margin: 0 }}>Kullanım Analitiği</Title><Text type="secondary">Uygulama açılışlarını ve kullanıcıların girdiği bölümleri ayrı ayrı takip edin.</Text></div>
      <Select value={kresId} onChange={setKresId} style={{ minWidth: 260 }} options={[{ value: 'all', label: 'Tüm kurumlar' }, ...kresOptions]} showSearch optionFilterProp="label" />
    </div>

    <Row gutter={[16, 16]}>
      <Col xs={24} sm={12} lg={6}><Card style={card}><Statistic title="Bugünkü modül girişleri" value={summary.todayEvents} prefix={<ThunderboltOutlined />} /></Card></Col>
      <Col xs={24} sm={12} lg={6}><Card style={card}><Statistic title="Bugün aktif kullanıcı" value={summary.activeUsersToday} prefix={<TeamOutlined />} /></Card></Col>
      <Col xs={24} sm={12} lg={6}><Card style={card}><Statistic title="7 günde modül kullanan kullanıcı" value={summary.activeUsers7d} prefix={<LoginOutlined />} /></Card></Col>
      <Col xs={24} sm={12} lg={6}><Card style={card}><Statistic title="Bugün aktif kurum" value={summary.activeInstitutionsToday} prefix={<ApartmentOutlined />} /></Card></Col>
    </Row>

    <Row gutter={[16, 16]} style={{ marginTop: 16 }}>
      <Col xs={24} sm={12} lg={6}><Card style={card}><Statistic title="Bugün uygulama açılışı" value={appOpensToday.length} prefix={<LoginOutlined />} /></Card></Col>
      <Col xs={24} sm={12} lg={6}><Card style={card}><Statistic title="Son 7 gün açılış" value={appOpens7.length} prefix={<LoginOutlined />} /></Card></Col>
      <Col xs={24} sm={12} lg={6}><Card style={card}><Statistic title="Son 30 gün açılış" value={appOpens30.length} prefix={<LoginOutlined />} /></Card></Col>
      <Col xs={24} sm={12} lg={6}><Card style={card}><Statistic title="30 günde açan kullanıcı" value={new Set(appOpens30.map((x) => x.kullaniciId || x.userId).filter(Boolean)).size} prefix={<TeamOutlined />} /></Card></Col>
    </Row>
    <Card style={{ ...card, marginTop: 16 }} title={<span><LoginOutlined /> Son 30 Gün — Uygulama Açılış Trendi</span>} extra={<Text type="secondary">Açılış / gün</Text>}>
      {appOpenTrend.some((x) => x.opens) ? <div style={{ height: 220, display: 'flex', alignItems: 'flex-end', gap: 4, padding: '18px 4px 8px', overflowX: 'auto' }}>{appOpenTrend.map((x) => <div key={x.key} title={x.label + ': ' + x.opens + ' açılış, ' + x.users + ' kullanıcı'} style={{ minWidth: 25, flex: 1, maxWidth: 42, height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', alignItems: 'center' }}><Text style={{ fontSize: 10 }}>{x.opens || ''}</Text><div style={{ width: '70%', minHeight: x.opens ? 4 : 2, height: Math.max(1, x.opens / appOpenTrendMax * 100) + '%', background: 'linear-gradient(180deg,#1677ff,#69b1ff)', borderRadius: '6px 6px 2px 2px' }} /><Text type="secondary" style={{ fontSize: 9, marginTop: 5, whiteSpace: 'nowrap' }}>{x.label}</Text></div>)}</div> : <Empty description="Henüz uygulama açılışı kaydı yok" />}
    </Card>
    <Card style={{ ...card, marginTop: 16 }} title="Kullanıcı Bazlı Uygulama Açılışları">
      <Table rowKey="id" size="small" pagination={{ pageSize: 10 }} dataSource={appOpenUsers} columns={[{ title: 'Kullanıcı', dataIndex: 'name', render: (v, r) => <div><Text strong>{v}</Text><br /><Text type="secondary" style={{ fontSize: 11 }}>{r.role}</Text></div> }, { title: 'Bugün', dataIndex: 'today' }, { title: 'Son 7 gün', dataIndex: 'last7' }, { title: 'Son 30 gün', dataIndex: 'last30' }, { title: 'Toplam açılış', dataIndex: 'total' }, { title: 'Son açılış', dataIndex: 'last', render: dateText }]} locale={{ emptyText: 'Uygulama açılışı bulunamadı' }} />
    </Card>

    <Row gutter={[16, 16]} style={{ marginTop: 16 }}>
      <Col xs={24} lg={17}><Card style={card} title={<span><RiseOutlined /> 30 Günlük Modül Kullanım Trendi</span>} extra={<Text type="secondary">Modül girişi / gün</Text>}>
        {trend.some((x) => x.events) ? <div style={{ height: 230, display: 'flex', alignItems: 'flex-end', gap: 4, padding: '18px 4px 8px', overflowX: 'auto' }}>{trend.map((x) => <div key={x.key} title={`${x.label}: ${x.events} aktivite, ${x.users} kullanıcı, ${x.institutions} kurum`} style={{ minWidth: 25, flex: 1, maxWidth: 42, height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', alignItems: 'center' }}><Text style={{ fontSize: 10, marginBottom: 4 }}>{x.events || ''}</Text><div style={{ width: '70%', minHeight: x.events ? 4 : 2, height: `${Math.max(1, x.events / trendMax * 100)}%`, background: 'linear-gradient(180deg,#1677ff,#69b1ff)', borderRadius: '6px 6px 2px 2px' }} /><Text type="secondary" style={{ fontSize: 9, marginTop: 5, whiteSpace: 'nowrap' }}>{x.label}</Text></div>)}</div> : <Empty description="Henüz trend verisi oluşmadı" />}
      </Card></Col>
      <Col xs={24} lg={7}><Card style={card} title="Platform Kullanım Oranı" extra={<Tag color="blue">Benzersiz kullanıcı</Tag>}>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: 14, padding: '8px 2px' }}>
          {[{ key: 'month', label: 'Son 30 gün', data: getOpenRate.month, color: '#16a34a' }, { key: 'week', label: 'Son 7 gün', data: getOpenRate.week, color: '#1677ff' }, { key: 'today', label: 'Bugün', data: getOpenRate.today, color: '#722ed1' }].map((item) => (
            <div key={item.key}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 5 }}>
                <Text type="secondary">{item.label}</Text>
                <Text strong style={{ fontSize: 20, color: item.color }}>{item.data.percent}%</Text>
              </div>
              <Progress percent={item.data.percent} showInfo={false} strokeColor={item.color} />
              <Text type="secondary" style={{ fontSize: 11 }}>{item.data.users} / {getOpenRate.denominator} kullanıcı uygulamayı açtı</Text>
            </div>
          ))}
        </div>
        <Text type="secondary" style={{ display: 'block', marginTop: 8, fontSize: 11 }}>Her kullanıcı ilgili dönemde en az bir kez açtıysa bir kez sayılır.</Text>
      </Card></Col>
    </Row>

    <Card style={{ ...card, marginTop: 16 }} title={<span><CalendarOutlined /> Yıllık Kullanım — Ay Ay</span>} extra={<Select size="small" value={year} onChange={setYear} options={availableYears.map((y) => ({ value: y, label: `${y}` }))} />}>
      <Row gutter={[12, 12]} style={{ marginBottom: 12 }}><Col xs={24} sm={8}><Statistic title={`${year} toplam aktivite`} value={selectedYearTotal} /></Col><Col xs={24} sm={8}><Statistic title={`${year} aktif kullanıcı`} value={selectedYearUsers} /></Col><Col xs={24} sm={8}><Statistic title={`${year} aktif kurum`} value={selectedYearInstitutions} /></Col></Row>
      {yearlyMonthly.some((x) => x.events) ? <div style={{ height: 250, display: 'flex', alignItems: 'flex-end', gap: 10, padding: '18px 8px 8px', overflowX: 'auto' }}>{yearlyMonthly.map((x) => <div key={x.key} title={`${x.label}: ${x.events} aktivite, ${x.users} kullanıcı, ${x.institutions} kurum, ${x.modules} modül`} style={{ minWidth: 52, flex: 1, maxWidth: 100, height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', alignItems: 'center' }}><Text style={{ fontSize: 11, marginBottom: 4 }}>{x.events || ''}</Text><div style={{ width: '65%', minHeight: x.events ? 5 : 2, height: `${Math.max(1, x.events / monthlyMax * 100)}%`, background: 'linear-gradient(180deg,#722ed1,#b37feb)', borderRadius: '7px 7px 2px 2px' }} /><Text type="secondary" style={{ fontSize: 11, marginTop: 7, whiteSpace: 'nowrap', textTransform: 'capitalize' }}>{x.label}</Text></div>)}</div> : <Empty description={`${year} yılı için henüz kullanım verisi yok`} />}
      <Table style={{ marginTop: 12 }} size="small" pagination={false} rowKey="key" dataSource={yearlyMonthly} columns={[{ title: 'Ay', dataIndex: 'label', render: (v) => <Text style={{ textTransform: 'capitalize' }}>{v}</Text> }, { title: 'Aktivite', dataIndex: 'events', align: 'right' }, { title: 'Aktif kullanıcı', dataIndex: 'users', align: 'right' }, { title: 'Aktif kurum', dataIndex: 'institutions', align: 'right' }, { title: 'Modül', dataIndex: 'modules', align: 'right' }]} />
    </Card>

    <Card style={{ ...card, marginTop: 16 }} title={<span><ClockCircleOutlined /> 15 Günlük Deneme Takibi</span>} extra={<Text type="secondary">Gerçek kullanım üzerinden satış takibi</Text>}>
      <Table rowKey="id" size="small" pagination={{ pageSize: 10 }} dataSource={trialRows} locale={{ emptyText: 'Aktif veya kayıtlı demo dönemi bulunamadı' }} columns={[{ title: 'Kurum', dataIndex: 'name', ellipsis: true }, { title: 'Dönem', render: (_, r) => `${r.start.toLocaleDateString('tr-TR')} → ${r.end.toLocaleDateString('tr-TR')}` }, { title: 'Gün', render: (_, r) => r.ended ? <Tag color="red">Tamamlandı</Tag> : <Tag color="blue">{r.elapsedDay}/15</Tag> }, { title: 'Kalan', render: (_, r) => r.ended ? <Tag color="red">Süre doldu</Tag> : <Tag color={r.remainingDays <= 3 ? 'orange' : 'green'}>{r.remainingDays} gün</Tag> }, { title: 'Aktif kullanıcı', dataIndex: 'activeUsers' }, { title: 'Aktivite', dataIndex: 'totalEvents' }, { title: 'Modül', dataIndex: 'modules' }, { title: 'Satış sinyali', render: (_, r) => r.activeUsers >= 3 && r.totalEvents >= 20 ? <Tag color="green">Satışa hazır</Tag> : r.totalEvents > 0 ? <Tag color="orange">Takip gerekli</Tag> : <Tag color="red">Kullanım yok</Tag> }]} />
    </Card>

    <Card style={{ ...card, marginTop: 16 }} title="Kurum Bazlı Kullanım" extra={<Text type="secondary">Kurum adına veya Detay'a tıklayarak ayrıntılı analizi aç</Text>}>
      <Table rowKey="id" size="small" pagination={{ pageSize: 12 }} onRow={(record) => ({ onClick: () => navigate(`/superadmin/kresler/${record.id}`), style: { cursor: 'pointer' } })} columns={[{ title: 'Kurum', dataIndex: 'name', ellipsis: true, render: (name, r) => <Button type="link" style={{ padding: 0, fontWeight: 600 }} onClick={(e) => { e.stopPropagation(); navigate(`/superadmin/kresler/${r.id}`); }}>{name}</Button> }, { title: 'Durum', dataIndex: 'score', render: (v) => { const h = health(v); return <Tag color={h.color}>{h.label}</Tag>; } }, { title: 'Aktif kullanıcı', render: (_, r) => `${r.activeUsers} / ${r.totalUsers}` }, { title: 'Aktivite', dataIndex: 'events' }, { title: 'Bugün açılış', dataIndex: 'appOpensToday' }, { title: '7 gün açılış', dataIndex: 'appOpens7' }, { title: '30 gün açılış', dataIndex: 'appOpens30' }, { title: 'Toplam açılış', dataIndex: 'appOpensTotal' }, { title: 'Modül', dataIndex: 'modules' }, { title: 'Kullanım', dataIndex: 'usage', render: (v) => <Progress percent={v} size="small" /> }, { title: 'Son aktivite', dataIndex: 'last', render: dateText }, { title: '', align: 'right', render: (_, r) => <Button icon={<EyeOutlined />} onClick={(e) => { e.stopPropagation(); navigate(`/superadmin/kresler/${r.id}`); }}>Detay</Button> }]} dataSource={institutionRows} locale={{ emptyText: 'Henüz kullanım verisi yok' }} />
    </Card>

    {!logs.length && <Alert style={{ marginTop: 16 }} type="warning" showIcon message="Henüz modül giriş kaydı bulunmuyor." description="Takip altyapısı artık aktif. Kullanıcılar Yemek Listesi, Mesajlar, Galeri ve diğer bölümlere girdikçe veriler burada oluşacak." />}

    <Card style={{ ...card, marginTop: 16 }} title="Kullanıcı Aktivitesi"><Table rowKey="id" size="small" pagination={{ pageSize: 15 }} columns={[{ title: 'Kullanıcı', dataIndex: 'name', render: (v, r) => <div><Text strong>{v}</Text><br /><Text type="secondary" style={{ fontSize: 11 }}>{r.role}</Text></div> }, { title: 'Bugün', dataIndex: 'today' }, { title: 'Son 7 gün', dataIndex: 'last7' }, { title: 'Toplam aktivite', dataIndex: 'events', sorter: (a, b) => a.events - b.events }, { title: 'Son girilen yerler', dataIndex: 'lastPlaces', render: (items) => <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>{(items || []).map((item, i) => <Tag key={i}>{item.label} · {dateText(item.timestamp)}</Tag>)}</div> }, { title: 'Son aktivite', dataIndex: 'last', render: dateText }]} dataSource={users} /></Card>
    <Card style={{ ...card, marginTop: 16 }} title="Modül Girişleri"><Table rowKey="modul" size="small" pagination={false} columns={[{ title: 'Modül', dataIndex: 'modul' }, { title: 'Olay', dataIndex: 'events', align: 'right' }]} dataSource={moduleRows} locale={{ emptyText: 'Kayıt yok' }} /></Card>
    <Card style={{ ...card, marginTop: 16 }} title="Son Modül Girişleri"><Table rowKey="id" size="small" pagination={{ pageSize: 20 }} dataSource={moduleVisitLogs.slice(0, 300)} columns={[{ title: 'Zaman', dataIndex: 'timestamp', render: dateText }, { title: 'Kullanıcı', dataIndex: 'kullaniciAdi', render: (v, r) => v || r.userName || r.kullaniciId || r.userId || '—' }, { title: 'Kurum', dataIndex: 'kresId', render: (v) => getInstitutionName(snapshot.institutions.find((i) => i.id === v), v) }, { title: 'Bölüm', render: (_, r) => getModuleLabel(r) }, { title: 'İşlem', render: () => <Tag color="blue">Modüle giriş</Tag> }]} /></Card>
  </div>;
}
