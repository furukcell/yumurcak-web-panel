import React, { useEffect, useState } from 'react';
import { Typography, Spin, Tag } from 'antd';
import {
  ReadOutlined, SmileOutlined, TeamOutlined, ContactsOutlined,
  NotificationOutlined, CalendarOutlined, GiftOutlined, RightOutlined, WalletOutlined,
  PlusOutlined, SendOutlined, BellOutlined, BarChartOutlined, ExclamationCircleOutlined,
} from '@ant-design/icons';
import { ref, onValue, get, query, orderByChild, equalTo } from 'firebase/database';
import { useNavigate } from 'react-router-dom';
import { database } from '../config/firebase';
import { useAuth } from '../context/AuthContext';
import { THEME } from '../theme';
import { parseChildBirthDate } from '../utils/childDates';
import { useUnreadMessagesCount } from '../utils/messageHelpers';
import { getSubscriptionStatus } from '../utils/subscriptionStatus';
import DailySummary from '../components/DailySummary';
import { useTranslation } from 'react-i18next';
import './DashboardPage.css';

const { Title, Text, Paragraph } = Typography;

function safeObject(v) { return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; }
function toNumber(value) {
  if (typeof value === 'number') return value;
  const clean = String(value || '0').replace(/\./g, '').replace(',', '.').replace(/[^0-9.-]/g, '');
  const number = Number(clean);
  return Number.isFinite(number) ? number : 0;
}
function formatMoney(value, locale = 'tr-TR') {
  const number = toNumber(value);
  return number > 0 ? `${number.toLocaleString(locale)} ₺` : '-';
}
function daysUntilDue(value) {
  if (!value) return null;
  const raw = String(value).trim();
  let due;
  if (/^\\d{4}-\\d{2}-\\d{2}$/.test(raw)) {
    const [year, month, day] = raw.split('-').map(Number);
    due = new Date(year, month - 1, day);
  } else {
    const parsed = new Date(raw);
    if (Number.isNaN(parsed.getTime())) return null;
    due = new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
  }
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((due - today) / 86400000);
}
function normalizeDurum(item = {}) {
  const v = String(item.durum || item.status || '').toLowerCase().trim();
  if (['odendi', 'ödendi', 'paid', 'tamamlandi', 'tamamlandı'].includes(v)) return 'odendi';
  if (['gecikti', 'geçti', 'late', 'overdue'].includes(v)) return 'gecikti';
  const left = daysUntilDue(item.sonOdemeTarihi || item.dueDate);
  if (left !== null && left < 0) return 'gecikti';
  return 'bekliyor';
}
function getChildName(cocuk = {}, odeme = {}, t) {
  return `${cocuk.ad || ''} ${cocuk.soyad || ''}`.trim() || cocuk.adSoyad || cocuk.isim || odeme.cocukAd || odeme.cocukAdi || odeme.childName || t('dashboard.childFallback');
}
function getMonthKey(o = {}) {
  if (o.tarih && String(o.tarih).length >= 7) return String(o.tarih).slice(0, 7);
  const yil = Number(o.yil || o.year);
  const ay = Number(o.ay || o.month);
  if (yil && ay) return `${yil}-${String(ay).padStart(2, '0')}`;
  return '';
}

const OZET_ITEMS = [
  { key: 'sinifSayisi', labelKey: 'classes', icon: <ReadOutlined />, color: THEME.blue, route: '/siniflar' },
  { key: 'cocukSayisi', labelKey: 'children', icon: <SmileOutlined />, color: THEME.orange, route: '/cocuklar' },
  { key: 'ogretmenSayisi', labelKey: 'teachers', icon: <TeamOutlined />, color: THEME.primary, route: '/ogretmenler' },
  { key: 'veliSayisi', labelKey: 'parents', icon: <ContactsOutlined />, color: THEME.green, route: '/veliler' },
];

const EMPTY_STATS = {
  sinifSayisi: 0,
  cocukSayisi: 0,
  ogretmenSayisi: 0,
  veliSayisi: 0,
};

// Boş/olmayan index "yüklenmedi" değil "0" olarak sayılır (mobil ile aynı
// FAZ 19 düzeltmesi — bkz. mobil DashboardScreen.js).
function countIndex(data) {
  if (!data || typeof data !== 'object') return 0;
  return Object.values(data).filter((value) => value !== false && value !== null).length;
}

function hasSummaryCounts(data) {
  if (!data || typeof data !== 'object') return false;
  return ['sinifSayisi', 'cocukSayisi', 'ogretmenSayisi', 'veliSayisi'].some((key) => typeof data[key] === 'number');
}

function normalizeStats(data = {}) {
  return {
    sinifSayisi: Number(data.sinifSayisi || 0),
    cocukSayisi: Number(data.cocukSayisi || 0),
    ogretmenSayisi: Number(data.ogretmenSayisi || 0),
    veliSayisi: Number(data.veliSayisi || 0),
  };
}

// utils/subscriptionStatus.js'deki getSubscriptionStatus()'un ürettiği
// remainingDays'i banner metnine ekleyen web'e özgü küçük yardımcı.
function getSubscriptionBannerText(sub, status, t) {
  if (!sub) return t('dashboard.freeTrial');
  if (status.key === 'expired') return t('dashboard.subscriptionExpired');

  const isDemo = String(sub.durum || sub.status || '').toLowerCase().includes('demo');
  if (isDemo) {
    return status.remainingDays != null ? t('dashboard.demoDays', { days: status.remainingDays }) : t('dashboard.demoActive');
  }
  if (status.aktif) {
    const planText = sub.plan === 'yillik' ? t('dashboard.annualActive') : t('dashboard.monthlyActive');
    return status.remainingDays != null ? t('dashboard.subscriptionDays', { plan: planText, days: status.remainingDays }) : planText;
  }
  return status.message || t('dashboard.subscriptionCheck');
}

// Mobildeki DashboardScreen.js'deki özet kart mantığının web karşılığı:
// önce kresOzetleri/{kresId} okunur (Cloud Function tarafından
// hesaplanmış toplu sayılar); orada rakam yoksa canlı index node'larından
// (kresSiniflari, kresCocuklari, kresKullanicilari/...) sayılır.
export default function DashboardPage() {
  const { kullanici, kres } = useAuth();
  const { t, i18n } = useTranslation();
  const kresId = kullanici?.kresId || 'kres001';
  const navigate = useNavigate();
  const unreadMessages = useUnreadMessagesCount(kullanici?.uid || kullanici?.id);

  const [istatistik, setIstatistik] = useState(EMPTY_STATS);
  const [abonelik, setAbonelik] = useState(null);
  const [yukleniyor, setYukleniyor] = useState(true);

  const [duyurular, setDuyurular] = useState([]);
  const [etkinlikler, setEtkinlikler] = useState([]);
  const [dogumGunleri, setDogumGunleri] = useState([]);
  const [bekleyenOdemeler, setBekleyenOdemeler] = useState([]);
  const [ozetYukleniyor, setOzetYukleniyor] = useState(true);
  const [doluluk, setDoluluk] = useState({ toplamKapasite: 0, kapasiteGirilenSinif: 0 });
  const [kurumKapasitesi, setKurumKapasitesi] = useState(0);
  const [gelirTrendi, setGelirTrendi] = useState([]);

  useEffect(() => {
    const subUnsub = onValue(ref(database, `abonelikler/${kresId}`), (snap) => {
      setAbonelik(snap.val() || null);
    });
    const kurumUnsub = onValue(ref(database, `kresler/${kresId}`), (snap) => setKurumKapasitesi(Number(snap.val()?.kapasite) || 0));

    let summaryActive = false;
    const indexCounts = {
      sinifSayisi: 0,
      cocukSayisi: 0,
      ogretmenSayisi: 0,
      veliSayisi: 0,
    };

    const publishIndexCounts = () => {
      if (summaryActive) return;
      setIstatistik({ ...indexCounts });
      setYukleniyor(false);
    };

    // NOT: kresOzetleri sadece Cloud Function servis hesabı tarafından
    // okunabiliyor (bkz. database.rules.json), normal admin/yönetici
    // rolü bu node'u okuyamaz — bu yüzden pratikte her zaman aşağıdaki
    // canlı index fallback'i devreye girer. Mobil ile aynı davranış.
    const summaryUnsub = onValue(
      ref(database, `kresOzetleri/${kresId}`),
      (snap) => {
        const data = snap.val();
        if (hasSummaryCounts(data)) {
          summaryActive = true;
          setIstatistik(normalizeStats(data));
          setYukleniyor(false);
          return;
        }
        summaryActive = false;
        publishIndexCounts();
      },
      () => {
        // İzin reddi bekleniyor (bkz. yukarıdaki not) — sessizce fallback'e geç.
        summaryActive = false;
        publishIndexCounts();
      }
    );

    const indexListeners = [
      ['sinifSayisi', `kresSiniflari/${kresId}`],
      ['cocukSayisi', `kresCocuklari/${kresId}`],
      ['ogretmenSayisi', `kresKullanicilari/${kresId}/ogretmenler`],
      ['veliSayisi', `kresKullanicilari/${kresId}/veliler`],
    ].map(([key, path]) =>
      onValue(ref(database, path), (snap) => {
        indexCounts[key] = countIndex(snap.val());
        publishIndexCounts();
      })
    );

    return () => {
      subUnsub();
      kurumUnsub();
      summaryUnsub();
      indexListeners.forEach((unsub) => unsub && unsub());
    };
  }, [kresId]);

  // Bugünkü Özet: son duyurular + yaklaşan etkinlikler + yaklaşan doğum
  // günleri. Sayfalardaki (Announcements/Events/BirthdayCalendar) aynı
  // Firebase yollarını okur, sadece burada en yakın 3 kayıt gösterilir.
  useEffect(() => {
    if (!kresId) { setOzetYukleniyor(false); return; }
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const duyuruUnsub = onValue(
      query(ref(database, 'duyurular'), orderByChild('kresId'), equalTo(kresId)),
      (snap) => {
        const data = snap.val();
        const list = data ? Object.entries(data).map(([id, v]) => ({ id, ...v })) : [];
        list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
        setDuyurular(list.slice(0, 3));
      },
      () => setDuyurular([])
    );

    const etkinlikUnsub = onValue(
      query(ref(database, 'etkinlikler'), orderByChild('kresId'), equalTo(kresId)),
      (snap) => {
        const data = snap.val();
        const list = data ? Object.entries(data).map(([id, v]) => ({ id, ...v })) : [];
        const upcoming = list
          .filter((e) => e.aktif !== false)
          .map((e) => ({ ...e, _date: parseChildBirthDate(e.tarih) }))
          .filter((e) => e._date && e._date >= today)
          .sort((a, b) => a._date - b._date);
        setEtkinlikler(upcoming.slice(0, 3));
      },
      () => setEtkinlikler([])
    );

    const cocukIndexUnsub = onValue(
      ref(database, `kresCocuklari/${kresId}`),
      async (snap) => {
        const idsData = snap.val();
        if (!idsData) { setDogumGunleri([]); setOzetYukleniyor(false); return; }
        const ids = Object.keys(idsData);
        const results = await Promise.all(
          ids.map((id) => get(ref(database, `cocuklar/${id}`)).then((s) => (s.exists() ? { id, ...s.val() } : null)))
        );
        const withNextBirthday = results
          .filter(Boolean)
          .map((child) => {
            const birth = parseChildBirthDate(child.dogumTarihi);
            if (!birth) return null;
            const next = new Date(today.getFullYear(), birth.getMonth(), birth.getDate());
            if (next < today) next.setFullYear(next.getFullYear() + 1);
            return { id: child.id, ad: `${child.ad || ''} ${child.soyad || ''}`.trim(), next, gunKala: Math.round((next - today) / 86400000) };
          })
          .filter(Boolean)
          .sort((a, b) => a.next - b.next);
        setDogumGunleri(withNextBirthday.slice(0, 3));
        setOzetYukleniyor(false);
      },
      () => setOzetYukleniyor(false)
    );

    return () => { duyuruUnsub(); etkinlikUnsub(); cocukIndexUnsub(); };
  }, [kresId]);

  // Ana sayfada yalnızca geciken ve önümüzdeki 7 gün içinde vadesi gelen
  // ödemeler gösterilir. Daha ileri tarihli taksitler Ödemeler sayfasında kalır.
  useEffect(() => {
    if (!kresId) return;
    let odemelerData = {};
    let childrenData = {};
    let odemelerLoaded = false;
    let childrenLoaded = false;

    function build() {
      if (!odemelerLoaded || !childrenLoaded) return;
      const liste = Object.entries(odemelerData)
        .map(([id, o]) => ({ id, ...safeObject(o) }))
        .filter((o) => !o.kresId || o.kresId === kresId || o.kurumId === kresId)
        .map((o) => {
          const cocuk = safeObject(childrenData[o.cocukId] || childrenData[o.childId]);
          const dueDate = o.sonOdemeTarihi || o.dueDate || '';
          const monthKey = getMonthKey(o);
          const monthLabel = o.donem || (monthKey
            ? new Date(monthKey + '-01T12:00:00').toLocaleDateString(i18n.language || 'tr-TR', { month: 'long', year: 'numeric' })
            : '');
          return {
            id: o.id,
            durum: normalizeDurum(o),
            gunKaldi: daysUntilDue(dueDate),
            cocukAd: getChildName(cocuk, o, t),
            donem: monthLabel,
            tutar: formatMoney(o.tutar || o.amount, i18n.language),
            monthKey,
          };
        })
        .filter((o) => o.durum === 'gecikti' || (o.gunKaldi !== null && o.gunKaldi >= 0 && o.gunKaldi <= 7))
        .sort((a, b) => {
          if (a.durum !== b.durum) return a.durum === 'gecikti' ? -1 : 1;
          if (a.gunKaldi !== b.gunKaldi) return (a.gunKaldi ?? -1) - (b.gunKaldi ?? -1);
          return (a.monthKey || '').localeCompare(b.monthKey || '');
        });
      setBekleyenOdemeler(liste.slice(0, 3));

      // Aylık gelir trendi: son 6 ay, sadece durum='odendi' olan ödemelerin
      // toplamı (ay = ödemenin ait olduğu dönem, `tarih`/`ay`+`yil` alanı).
      const now = new Date();
      const aylar = Array.from({ length: 6 }, (_, i) => {
        const d = new Date(now.getFullYear(), now.getMonth() - (5 - i), 1);
        return { key: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`, label: d.toLocaleDateString(i18n.language, { month: 'short' }) };
      });
      const odenenler = Object.values(odemelerData)
        .map((o) => safeObject(o))
        .filter((o) => (!o.kresId || o.kresId === kresId || o.kurumId === kresId) && normalizeDurum(o) === 'odendi');
      const trend = aylar.map(({ key, label }) => ({
        ay: label,
        tutar: odenenler.filter((o) => getMonthKey(o) === key).reduce((sum, o) => sum + toNumber(o.tutar || o.amount), 0),
      }));
      setGelirTrendi(trend);
    }

    const odemelerUnsub = onValue(
      query(ref(database, 'odemeler'), orderByChild('kresId'), equalTo(kresId)),
      (snap) => { odemelerData = safeObject(snap.val()); odemelerLoaded = true; build(); },
      () => { odemelerLoaded = true; build(); }
    );
    const childrenUnsub = onValue(
      query(ref(database, 'cocuklar'), orderByChild('kresId'), equalTo(kresId)),
      (snap) => { childrenData = safeObject(snap.val()); childrenLoaded = true; build(); },
      () => { childrenLoaded = true; build(); }
    );

    return () => { odemelerUnsub(); childrenUnsub(); };
  }, [kresId, i18n.language]);

  // Genel doluluk, merkezi kurum kapasitesine göre hesaplanır; sınıf kapasiteleri sınıf kırılımında kullanılır.
  useEffect(() => {
    if (!kresId) return;
    const unsub = onValue(
      query(ref(database, 'siniflar'), orderByChild('kresId'), equalTo(kresId)),
      (snap) => {
        const list = Object.values(safeObject(snap.val()));
        const kapasiteliler = list.filter((s) => Number(s.kapasite) > 0);
        setDoluluk({
          toplamKapasite: kapasiteliler.reduce((sum, s) => sum + Number(s.kapasite), 0),
          kapasiteGirilenSinif: kapasiteliler.length,
        });
      },
      () => setDoluluk({ toplamKapasite: 0, kapasiteGirilenSinif: 0 })
    );
    return () => unsub();
  }, [kresId]);

  const adSoyad = `${kullanici?.ad || ''} ${kullanici?.soyad || ''}`.trim() || kullanici?.kullaniciAdi || t('common.administrator');
  const subStatus = getSubscriptionStatus(abonelik);
  const subUrgent = subStatus.key === 'expiring_soon' || subStatus.key === 'expired';

  const todayLabel = new Date().toLocaleDateString(i18n.language, { day: 'numeric', month: 'long', year: 'numeric', weekday: 'long' });
  const genelKapasite = kurumKapasitesi || doluluk.toplamKapasite;
  const dolulukOrani = genelKapasite > 0 ? Math.round((istatistik.cocukSayisi / genelKapasite) * 100) : 0;
  const kpiItems = [
    { key: 'sinifSayisi', label: t('navigation.classes'), icon: <ReadOutlined />, route: '/siniflar' },
    { key: 'cocukSayisi', label: t('navigation.children'), icon: <SmileOutlined />, route: '/cocuklar' },
    { key: 'ogretmenSayisi', label: t('navigation.teachers'), icon: <TeamOutlined />, route: '/ogretmenler' },
    { key: 'veliSayisi', label: t('navigation.parents'), icon: <ContactsOutlined />, route: '/veliler' },
  ];

  // Kreşin seçtiği tema (THEME, runtime'da mutate ediliyor) CSS değişkenlerine
  // aktarılır — dashboard.css'te sabit renk yok, her tema dashboard'a da uygulanır.
  const themeVars = {
    '--pri': THEME.primary, '--pri-dark': THEME.primaryDark, '--soft': THEME.primarySoft,
    '--text': THEME.text, '--muted': THEME.muted, '--border': THEME.border,
    '--blue': THEME.blue, '--orange': THEME.orange, '--green': THEME.green, '--red': THEME.red,
    '--teal': THEME.teal, '--gold': THEME.gold, '--purple': THEME.purple,
  };
  const ringCirc = 2 * Math.PI * 40;
  const ringFill = (Math.min(dolulukOrani, 100) / 100) * ringCirc;

  return (
    <div className="dashboard-page" style={themeVars}>
      {subUrgent && (
        <div className="dashboard-sub-banner" role="button" tabIndex={0} onClick={() => navigate('/ayarlar/abonelik')}>
          <ExclamationCircleOutlined />
          <span>{getSubscriptionBannerText(abonelik, subStatus, t)}</span>
          <RightOutlined />
        </div>
      )}

      <section className="dashboard-hero">
        <div className="dashboard-hero-top">
          <div>
            <span className="dashboard-hero-date"><CalendarOutlined /> {todayLabel}</span>
            <Title className="dashboard-hero-title">{t('dashboard.welcome')},<br />{adSoyad}</Title>
            <span className="dashboard-hero-subtitle">{kres?.ad || 'Yumurcak Kreş'} · {t('dashboard.dailySummary')}</span>
          </div>
          <div className="dashboard-occupancy">
            <svg width="70" height="70" viewBox="0 0 100 100" role="img" aria-label={`%${dolulukOrani}`}>
              <circle cx="50" cy="50" r="40" fill="none" stroke="rgba(255,255,255,.28)" strokeWidth="12" />
              <circle cx="50" cy="50" r="40" fill="none" stroke="#FBBF24" strokeWidth="12" strokeLinecap="round"
                strokeDasharray={`${ringFill} ${ringCirc}`} transform="rotate(-90 50 50)" />
            </svg>
            <div>
              <small>{t('common.todayCapacity')}</small>
              <b>{istatistik.cocukSayisi} / {genelKapasite || '—'} · %{dolulukOrani}</b>
            </div>
          </div>
        </div>
        <div className="dashboard-kpi-strip">
          {kpiItems.map((item) => (
            <div key={item.key} className="dashboard-kpi" role="button" tabIndex={0} onClick={() => navigate(item.route)}>
              <span className="dashboard-kpi-icon">{item.icon}</span>
              <div>
                <strong>{yukleniyor ? '–' : istatistik[item.key]}</strong>
                <span>{item.label}</span>
              </div>
            </div>
          ))}
        </div>
      </section>

      <div className="dashboard-main">
        <div className="dashboard-col">
          <DailySummary navigate={navigate} kresId={kresId} />
          <RevenueTrendCard trend={gelirTrendi} onClick={() => navigate('/odemeler')} t={t} />
        </div>

        <aside className="dashboard-col">
          <div className="dashboard-card">
            <div className="dashboard-card-title">{t('common.quickActions')}</div>
            <div className="dashboard-quick-grid">
              <button className="dashboard-quick is-primary" onClick={() => navigate('/duyurular')}><NotificationOutlined />{t('common.quickAnnouncements')}</button>
              <button className="dashboard-quick tone-purple" onClick={() => navigate('/etkinlikler')}><CalendarOutlined />{t('dashboard.upcomingEvents')}</button>
              <button className="dashboard-quick tone-orange" onClick={() => navigate('/cocuklar')}><PlusOutlined />{t('navigation.children')}</button>
              <button className="dashboard-quick tone-blue" onClick={() => navigate('/mesajlar')}><SendOutlined />{t('common.quickMessages')}</button>
            </div>
          </div>

          <div className="dashboard-card">
            <div className="dashboard-card-title">{t('dashboard.attention')}</div>
            <ListRow icon={<BellOutlined />} tone="red" title={`${t('common.quickInstitutionBell')}${unreadMessages > 0 ? ' · ' + unreadMessages : ''}`}
              sub={t('dashboard.noNotificationsToday')} alert={unreadMessages > 0} onClick={() => navigate('/ayarlar/kurum-zili')} />
            <ListRow icon={<WalletOutlined />} tone="gold" title={t('dashboard.pendingPayments')}
              sub={bekleyenOdemeler.length ? t('dashboard.pendingCount', { count: bekleyenOdemeler.length }) : t('dashboard.noPendingPayments')}
              alert={bekleyenOdemeler.length > 0} onClick={() => navigate('/odemeler')} />
            {bekleyenOdemeler.map((o) => (
              <div className="dashboard-pay-line" key={o.id}>
                <span className={`dashboard-pay-dot ${o.durum === 'gecikti' ? 'is-late' : ''}`} />
                <span className="dashboard-pay-name">{o.cocukAd}{o.donem ? <small style={{ display: 'block', color: '#9293A5', fontSize: 10 }}>{o.donem}</small> : null}</span>
                <span>{o.tutar} · {o.durum === 'gecikti' ? t('dashboard.late') : o.gunKaldi === 0 ? 'Bugün' : o.gunKaldi + ' gün içinde'}</span>
              </div>
            ))}
            <ListRow icon={<BarChartOutlined />} tone="blue" title={t('navigation.statistics')}
              sub={`%${dolulukOrani} ${t('common.todayCapacity')}`} onClick={() => navigate('/istatistik')} />
          </div>

          <div className="dashboard-card">
            <div className="dashboard-card-title">{t('dashboard.upcomingEvents')}</div>
            <ListRow icon={<NotificationOutlined />} tone="purple" title={t('dashboard.recentAnnouncements')}
              sub={duyurular.length ? '' : t('dashboard.noAnnouncements')} onClick={() => navigate('/duyurular')}>
              {duyurular.map((d) => (
                <div className="dashboard-feed-line" key={d.id}>
                  <span>{d.title || d.baslik || t('dashboard.announcementFallback')}</span>
                  <small>{d.createdAt ? new Date(d.createdAt).toLocaleDateString(i18n.language) : ''}</small>
                </div>
              ))}
            </ListRow>
            <ListRow icon={<CalendarOutlined />} tone="teal" title={t('dashboard.upcomingEvents')}
              sub={etkinlikler.length ? '' : t('dashboard.noUpcomingEvents')} onClick={() => navigate('/etkinlikler')}>
              {etkinlikler.map((e) => (
                <div className="dashboard-feed-line" key={e.id}>
                  <span>{e.baslik || t('dashboard.eventFallback')}</span>
                  <small>{e.tarih || ''}{e.saat ? ' · ' + e.saat : ''}</small>
                </div>
              ))}
            </ListRow>
            <ListRow icon={<GiftOutlined />} tone="pink" title={t('dashboard.upcomingBirthdays')}
              sub={dogumGunleri.length ? '' : t('dashboard.noUpcomingBirthdays')} onClick={() => navigate('/dogum-gunleri')}>
              {dogumGunleri.map((c) => (
                <div className="dashboard-feed-line" key={c.id}>
                  <span>{c.ad || t('dashboard.childFallback')}</span>
                  <small>{c.gunKala === 0 ? t('dashboard.today') : c.gunKala === 1 ? t('dashboard.tomorrow') : t('dashboard.daysLater', { days: c.gunKala })}</small>
                </div>
              ))}
            </ListRow>
          </div>
        </aside>
      </div>
    </div>
  );
}

// Sağ paneldeki tek satır: renkli ikon kutusu + başlık + alt metin (+ varsa
// altında kayıt listesi). `alert` true ise sağda dikkat noktası yanar.
function ListRow({ icon, tone, title, sub, alert, onClick, children }) {
  return (
    <div className={`dashboard-row tone-${tone}`}>
      <div className="dashboard-row-main" role="button" tabIndex={0} onClick={onClick}>
        <span className="dashboard-tile">{icon}</span>
        <div className="dashboard-row-text"><b>{title}</b>{sub ? <span>{sub}</span> : null}</div>
        {alert ? <i className="dashboard-row-alert" /> : <RightOutlined className="dashboard-row-go" />}
      </div>
      {children}
    </div>
  );
}

// Dashboard'daki mini özet panelleri (duyurular / etkinlikler / doğum
// günleri / bekleyen ödemeler) için tekrar kullanılan kart bileşeni.
// Aylık gelir trendi: son 6 ayda tahsil edilmiş (durum='odendi') ödeme
// tutarlarının toplamı, basit dikey çubuk grafik — ekstra kütüphane
// gerekmesin diye salt div/CSS ile çizildi.
function RevenueTrendCard({ trend, onClick, t }) {
  const maxTutar = Math.max(1, ...trend.map((x) => x.tutar));
  const hasData = trend.some((x) => x.tutar > 0);
  const buAy = trend[trend.length - 1]?.tutar || 0;
  const oncekiAy = trend[trend.length - 2]?.tutar || 0;
  const fark = oncekiAy > 0 ? Math.round(((buAy - oncekiAy) / oncekiAy) * 100) : null;

  return (
    <div className="dashboard-card dashboard-rev tone-gold" role="button" tabIndex={0} onClick={onClick}>
      <div className="dashboard-card-head">
        <div className="dashboard-card-headline"><span className="dashboard-tile"><WalletOutlined /></span><b>{t('dashboard.monthlyRevenue')}</b></div>
        {fark !== null && (
          <Tag color={fark >= 0 ? 'green' : 'red'}>{fark >= 0 ? '▲' : '▼'} %{Math.abs(fark)} {t('dashboard.vsLastMonth')}</Tag>
        )}
      </div>
      <div className="dashboard-rev-bars">
        {trend.map((m, idx) => (
          <div key={m.ay + idx} className="dashboard-rev-col">
            <small>{m.tutar > 0 ? `${Math.round(m.tutar / 1000)}b` : ''}</small>
            <i className={hasData && m.tutar > 0 ? (idx === trend.length - 1 ? 'is-now' : 'is-fill') : 'is-ghost'}
              style={{ height: hasData && m.tutar > 0 ? Math.max(6, (m.tutar / maxTutar) * 84) : 10 }} />
            <span>{m.ay}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
