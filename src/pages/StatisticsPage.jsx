import { useTranslation } from 'react-i18next';
import React, { useEffect, useMemo, useState } from 'react';
import { Typography, Tabs, Row, Col, Card, Progress, Tag, Spin, Empty, Statistic, Button, Space } from 'antd';
import { FileExcelOutlined, PrinterOutlined } from '@ant-design/icons';
import { ref, onValue, query, orderByChild, equalTo, limitToLast } from 'firebase/database';
import { database } from '../config/firebase';
import { useAuth } from '../context/AuthContext';
import { THEME, cardStyle } from '../theme';
import {
  NODE_KEYS,
  STATISTICS_RECORD_LIMIT,
  toList,
  buildStatistics,
  formatTL,
  formatDateTimeTr,
} from '../utils/statisticsHelpers';
import { exportStatisticsToExcel } from '../utils/statisticsExport';
import './StatisticsPage.css';

const { Title, Text, Paragraph } = Typography;

// Mobildeki AdminStatisticsScreen.js'in web karşılığı — aynı veri mantığı
// (bkz. src/utils/statisticsHelpers.js), UI antd bileşenleriyle kuruldu.
export default function StatisticsPage() {
  const { kullanici, kres } = useAuth();
  const { t, i18n } = useTranslation();
  const kresId = kullanici?.kresId || null;
  const [raw, setRaw] = useState({});
  const [loading, setLoading] = useState(true);
  const [institutionCapacity, setInstitutionCapacity] = useState(0);

  useEffect(() => {
    let mounted = true;
    const loaded = {};
    setLoading(true);

    if (!kresId) { setLoading(false); return undefined; }

    const unsubscribers = NODE_KEYS.map((node) => {
      const target = query(ref(database, node), orderByChild('kresId'), equalTo(kresId), limitToLast(STATISTICS_RECORD_LIMIT));

      return onValue(
        target,
        (snap) => {
          if (!mounted) return;
          loaded[node] = true;
          setRaw((prev) => ({ ...prev, [node]: toList(snap.val()) }));
          if (NODE_KEYS.every((key) => loaded[key])) setLoading(false);
        },
        () => {
          loaded[node] = true;
          if (mounted) {
            setRaw((prev) => ({ ...prev, [node]: [] }));
            if (NODE_KEYS.every((key) => loaded[key])) setLoading(false);
          }
        }
      );
    });

    return () => {
      mounted = false;
      unsubscribers.forEach((unsubscribe) => unsubscribe && unsubscribe());
    };
  }, [kresId]);

  const stats = useMemo(() => buildStatistics(raw, kresId), [raw, kresId]);

  useEffect(() => {
    if (!kresId) { setInstitutionCapacity(0); return undefined; }
    return onValue(ref(database, `kresler/${kresId}`), (snap) => setInstitutionCapacity(Number(snap.val()?.kapasite) || 0));
  }, [kresId]);

  const items = [
    { key: 'genel', label: t('statistics.general'), children: <GeneralTab stats={stats} /> },
    { key: 'ogretmen', label: t('statistics.teachers'), children: <TeacherTab teachers={stats.teacherStats} /> },
    { key: 'cocuk', label: t('statistics.children'), children: <ChildrenTab childList={stats.childStats} /> },
    { key: 'risk', label: t('statistics.risks'), children: <RiskTab riskGroups={stats.riskGroups} /> },
    { key: 'aktivite', label: t('statistics.activity'), children: <ActivityTab entries={stats.activityLog} /> },
  ];

  return (
    <div className="statistics-page">
      <div
        className="statistics-hero no-print"
        style={{ marginBottom: 20 }}
      >
        <div>
          <Title level={3} style={{ color: '#fff', margin: 0 }}>{t('statistics.title')}</Title>
          <Text style={{ color: 'rgba(255,255,255,0.82)' }}>
            {t('statistics.subtitle')}
          </Text>
        </div>
        {!loading && (
          <Space>
            <Button icon={<FileExcelOutlined />} onClick={() => exportStatisticsToExcel(stats, kres?.ad || 'Kurum')}>
              {t('statistics.exportExcel')}
            </Button>
            <Button icon={<PrinterOutlined />} onClick={() => window.print()}>
              {t('statistics.printPdf')}
            </Button>
          </Space>
        )}
      </div>

      <div className="print-only" style={{ display: 'none', marginBottom: 16 }}>
        <Title level={3} style={{ margin: 0 }}>📊 {kres?.ad || 'Kurum'} — {t('statistics.reportTitle')}</Title>
        <Text type="secondary">{new Date().toLocaleDateString(i18n.language, { day: '2-digit', month: 'long', year: 'numeric' })} {t('statistics.asOf')}</Text>
      </div>

      {loading ? (
        <div style={{ textAlign: 'center', padding: 60 }}>
          <Spin size="large" />
          <Paragraph type="secondary" style={{ marginTop: 12 }}>{t('statistics.preparing')}</Paragraph>
        </div>
      ) : (
        <>
          <Card className="statistics-panel" style={{ marginBottom: 16 }} title="Genel Kurum Doluluğu">
            <ProgressLine label={`Aktif öğrenci: ${stats.totalChildren} / ${institutionCapacity || 'Kapasite tanımlanmamış'}`} percent={institutionCapacity > 0 ? Math.min(100, Math.round(stats.totalChildren / institutionCapacity * 100)) : 0} color={THEME.blue} />
          </Card>
          <Tabs items={items} />
        </>
      )}
    </div>
  );
}

function SectionTitle({ children }) {
  return <Title level={5} className="statistics-section-title">{children}</Title>;
}

function StatBlock({ icon, value, label, color }) {
  return (
    <Card size="small" className="statistics-stat-card" style={{ textAlign: 'center', '--stat-accent': color }}>
      <div className="statistics-stat-icon" style={{ background: `${color}18`, color }}>{icon}</div>
      <Statistic value={value} valueStyle={{ color, fontWeight: 900, fontSize: 22 }} />
      <Text type="secondary" style={{ fontWeight: 700, fontSize: 12 }}>{label}</Text>
    </Card>
  );
}

function ProgressLine({ label, percent: value, color }) {
  const safePercent = Math.max(0, Math.min(100, Number(value) || 0));
  return (
    <div style={{ marginTop: 10 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
        <Text style={{ fontWeight: 700, fontSize: 13 }}>{label}</Text>
        <Text type="secondary" style={{ fontWeight: 800, fontSize: 12 }}>%{safePercent}</Text>
      </div>
      <Progress percent={safePercent} showInfo={false} strokeColor={color} trailColor="#F1EEF9" />
    </div>
  );
}

function ChangeTag({ value, suffix }) {
  const { t } = useTranslation();
  if (value === null || value === undefined || Number.isNaN(value)) return null;
  const positive = value >= 0;
  return (
    <Tag color={positive ? 'green' : 'red'} style={{ marginLeft: 8 }}>
      {positive ? '▲' : '▼'} {Math.abs(value)}{suffix || ` ${t('statistics.pointsVsLastMonth')}`}
    </Tag>
  );
}

function GeneralTab({ stats }) {
  const { t } = useTranslation();
  return (
    <>
      <SectionTitle>{t('statistics.institutionOverview')}</SectionTitle>
      <Row gutter={[12, 12]} style={{ marginBottom: 8 }}>
        <Col xs={12} md={6}><StatBlock icon="👶" value={stats.totalChildren} label={t('statistics.totalChildren')} color={THEME.orange} /></Col>
        <Col xs={12} md={6}><StatBlock icon="👨‍🏫" value={stats.totalTeachers} label={t('statistics.teacher')} color={THEME.primary} /></Col>
        <Col xs={12} md={6}><StatBlock icon="👨‍👩‍👧" value={stats.totalParents} label={t('statistics.parent')} color={THEME.green} /></Col>
        <Col xs={12} md={6}><StatBlock icon="🏫" value={stats.totalClasses} label={t('statistics.class')} color={THEME.blue} /></Col>
      </Row>

      <Card className="statistics-panel attendance-panel" style={{ marginBottom: 14 }} title={t('statistics.attendanceToday')}>
        <ProgressLine label={t('statistics.attendanceProgress', { present: stats.todayPresent, total: stats.todayAttendanceTotal })} percent={stats.todayAttendanceRate} color={THEME.green} />
        <Paragraph type="secondary" style={{ marginTop: 8, marginBottom: 0 }}>{t('statistics.absentToday', { count: stats.todayAbsent })}</Paragraph>
        <Paragraph type="secondary" style={{ marginBottom: 8 }}>{t('statistics.dailyReportsToday', { count: stats.todayReportCount })}</Paragraph>
        <div style={{ borderTop: `1px solid ${THEME.border}`, paddingTop: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center' }}>
            <Text style={{ fontWeight: 700, fontSize: 13 }}>{t('statistics.monthlyAttendance')}</Text>
            <ChangeTag value={stats.monthlyAttendanceRateChange} />
          </div>
          <ProgressLine label={t('statistics.thisMonth', { rate: stats.monthlyAttendanceRate })} percent={stats.monthlyAttendanceRate} color={THEME.green} />
        </div>
      </Card>

      <Card
        className="statistics-panel enrollment-panel" style={{ marginBottom: 14 }}
        title={<span>{t('statistics.enrollment')}</span>}
      >
        <div style={{ display: 'flex', alignItems: 'flex-end', gap: 10, height: 110, marginBottom: 8 }}>
          {stats.enrollmentTrend.map((m, idx) => {
            const maxVal = Math.max(1, ...stats.enrollmentTrend.map((x) => Math.max(x.yeni, x.ayrilan)));
            return (
              <div key={m.ay + idx} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3 }}>
                <div style={{ display: 'flex', alignItems: 'flex-end', gap: 3, height: 74 }}>
                  <div title={t('statistics.newEnrollmentTitle', { count: m.yeni })} style={{ width: 12, borderRadius: 4, background: THEME.green, height: Math.max(3, (m.yeni / maxVal) * 74) }} />
                  <div title={t('statistics.leftTitle', { count: m.ayrilan })} style={{ width: 12, borderRadius: 4, background: THEME.red, height: Math.max(3, (m.ayrilan / maxVal) * 74) }} />
                </div>
                <Text style={{ fontSize: 11, color: THEME.muted }}>{m.ay}</Text>
              </div>
            );
          })}
        </div>
        <div style={{ display: 'flex', gap: 14, marginBottom: 8 }}>
          <Text style={{ fontSize: 12 }}><span style={{ display: 'inline-block', width: 9, height: 9, borderRadius: 3, background: THEME.green, marginRight: 5 }} />{t('statistics.newEnrollment')}</Text>
          <Text style={{ fontSize: 12 }}><span style={{ display: 'inline-block', width: 9, height: 9, borderRadius: 3, background: THEME.red, marginRight: 5 }} />{t('statistics.left')}</Text>
        </div>
        <Paragraph type="secondary" style={{ marginBottom: 0 }}>
          {t('statistics.netChange', { value: `${stats.enrollmentTrend[stats.enrollmentTrend.length - 1]?.net >= 0 ? '+' : ''}${stats.enrollmentTrend[stats.enrollmentTrend.length - 1]?.net ?? 0}` })}
        </Paragraph>
        {stats.ayrilanChildrenCount > 0 && (
          <Paragraph type="secondary" style={{ marginBottom: 0 }}>{t('statistics.totalLeft', { count: stats.ayrilanChildrenCount })}</Paragraph>
        )}
      </Card>

      <Card className="statistics-panel class-panel" style={{ marginBottom: 14 }} title={t('statistics.classOccupancy')}>
        {stats.classOccupancy.length ? (
          stats.classOccupancy.map((cls, index) => (
            <div key={cls.id} style={{ paddingTop: index === 0 ? 0 : 10, borderTop: index === 0 ? 'none' : `1px solid ${THEME.border}`, marginTop: index === 0 ? 0 : 10 }}>
              {cls.rate === null ? (
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text style={{ fontWeight: 700, fontSize: 13 }}>{cls.name}</Text>
                  <Tag>{t('statistics.childrenCapacity', { count: cls.childCount })}</Tag>
                </div>
              ) : (
                <ProgressLine
                  label={t('statistics.classChildren', { name: cls.name, count: cls.childCount, capacity: cls.kapasite })}
                  percent={Math.min(cls.rate, 100)}
                  color={cls.rate >= 100 ? THEME.red : cls.rate >= 80 ? THEME.orange : THEME.blue}
                />
              )}
            </div>
          ))
        ) : (
          <Text type="secondary">{t('statistics.noClasses')}</Text>
        )}
      </Card>

      <Card className="statistics-panel payment-panel" style={{ marginBottom: 14 }} title={<span>{t('statistics.paymentStatus')}<ChangeTag value={stats.paymentCollectionRateChange} /></span>}>
        <ProgressLine label={t('statistics.collectionRate', { rate: stats.paymentCollectionRate })} percent={stats.paymentCollectionRate} color={THEME.gold} />
        <Paragraph type="secondary" style={{ marginTop: 8, marginBottom: 0 }}>{t('statistics.paid', { amount: formatTL(stats.paidAmount) })}</Paragraph>
        <Paragraph type="secondary" style={{ marginBottom: 0 }}>{t('statistics.pendingLate', { amount: formatTL(stats.pendingAmount) })}</Paragraph>
        <Paragraph type="secondary" style={{ marginBottom: 0 }}>{t('statistics.pendingPaymentRecords', { count: stats.pendingPaymentCount })}</Paragraph>
      </Card>

      <Card className="statistics-panel interaction-panel" title={t('statistics.parentInteraction')}>
        <ProgressLine label={t('statistics.pollAnswers', { count: stats.pollAnswerCount })} percent={Math.min(100, stats.pollAnswerCount * 10)} color={THEME.purple} />
        <Paragraph type="secondary" style={{ marginTop: 8, marginBottom: 0 }}>{t('statistics.activePolls', { count: stats.activePollCount })}</Paragraph>
        <Paragraph type="secondary" style={{ marginBottom: 0 }}>{t('statistics.bellNotifications', { count: stats.bellCount })}</Paragraph>
        <Paragraph type="secondary" style={{ marginBottom: 0 }}>{t('statistics.pendingBell', { count: stats.pendingBellCount })}</Paragraph>
      </Card>
    </>
  );
}

function TeacherTab({ teachers }) {
  const { t } = useTranslation();
  if (!teachers.length) {
    return <EmptyBlock icon="👨‍🏫" title={t('statistics.noTeacherStats')} desc={t('statistics.noTeacherData')} />;
  }

  return (
    <>
      <SectionTitle>{t('statistics.teacherClassUsage')}</SectionTitle>
      {teachers.map((teacher) => (
        <Card key={teacher.id} className="statistics-panel" style={{ marginBottom: 14 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <div>
              <Text strong>{teacher.name}</Text>
              <div><Text type="secondary">{teacher.classNames || t('statistics.noClassInfo')}</Text></div>
            </div>
            <Tag color="purple">{t('statistics.childrenCount', { count: teacher.childCount })}</Tag>
          </div>
          <ProgressLine label={t('statistics.dailyReports', { count: teacher.reportCount })} percent={Math.min(100, teacher.reportCount * 5)} color={THEME.primary} />
          <ProgressLine label={t('statistics.attendanceRegularity', { rate: teacher.attendanceRate })} percent={teacher.attendanceRate} color={THEME.green} />
          <Paragraph type="secondary" style={{ marginTop: 8, marginBottom: 0 }}>{t('statistics.eventRecords', { count: teacher.eventCount })}</Paragraph>
          <Paragraph type="secondary" style={{ marginBottom: 0 }}>
            {t('statistics.missingReport', { status: teacher.reportCount < 5 ? t('statistics.followUp') : t('statistics.normal') })}
          </Paragraph>
        </Card>
      ))}
    </>
  );
}

function ChildrenTab({ childList }) {
  const { t } = useTranslation();
  if (!childList.length) {
    return <EmptyBlock icon="👶" title={t('statistics.noChildStats')} desc={t('statistics.noChildData')} />;
  }

  return (
    <>
      <SectionTitle>{t('statistics.childDevelopmentRisk')}</SectionTitle>
      {childList.map((child) => (
        <Card key={child.id} style={{ ...cardStyle(), marginBottom: 14 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <div>
              <Text strong>{child.name}</Text>
              <div><Text type="secondary">{child.className || t('statistics.noClassInfo')}</Text></div>
            </div>
            <RiskBadge riskCount={child.risks.length} />
          </div>

          <ProgressLine label={t('statistics.attendanceRate', { rate: child.attendanceRate })} percent={child.attendanceRate} color={child.attendanceRate < 80 ? THEME.red : THEME.green} />
          <ProgressLine label={t('statistics.mealGood', { rate: child.mealGoodRate })} percent={child.mealGoodRate} color={child.mealGoodRate < 65 ? THEME.orange : THEME.green} />
          <ProgressLine label={t('statistics.eventParticipation', { rate: child.eventJoinRate })} percent={child.eventJoinRate} color={child.eventJoinRate < 70 ? THEME.red : THEME.purple} />

          <Paragraph type="secondary" style={{ marginTop: 8, marginBottom: 0 }}>{t('statistics.sleep')}: {child.sleepSummary}</Paragraph>
          <Paragraph type="secondary" style={{ marginBottom: 0 }}>{t('statistics.mood')}: {child.moodSummary}</Paragraph>
          <Paragraph type="secondary" style={{ marginBottom: 8 }}>{t('statistics.comment')}: {child.comment}</Paragraph>

          <div>
            {child.risks.length
              ? child.risks.map((risk) => <Tag color="red" key={risk} style={{ marginBottom: 4 }}>{risk}</Tag>)
              : <Tag color="green">{t('statistics.noClearRisk')}</Tag>}
          </div>
        </Card>
      ))}
    </>
  );
}

function RiskTab({ riskGroups }) {
  const { t } = useTranslation();
  const groupList = [
    { key: 'meal', title: t('statistics.mealRisk'), empty: t('statistics.noMealRisk') },
    { key: 'event', title: t('statistics.eventRisk'), empty: t('statistics.noEventRisk') },
    { key: 'attendance', title: t('statistics.attendanceRisk'), empty: t('statistics.noAttendanceRisk') },
    { key: 'mood', title: t('statistics.moodRisk'), empty: t('statistics.noMoodRisk') },
    { key: 'sleep', title: t('statistics.sleepRisk'), empty: t('statistics.noSleepRisk') },
  ];

  return (
    <>
      <SectionTitle>{t('statistics.riskList')}</SectionTitle>
      {groupList.map((group) => (
        <Card key={group.key} style={{ ...cardStyle(), marginBottom: 14 }} title={group.title}>
          {riskGroups[group.key].length ? (
            riskGroups[group.key].map((item, index) => (
              <div
                key={`${group.key}-${item.id}`}
                style={{
                  padding: '10px 0',
                  borderTop: index === 0 ? 'none' : `1px solid ${THEME.border}`,
                }}
              >
                <Text strong>{item.name}</Text>
                <div><Text type="secondary">{item.reason}</Text></div>
              </div>
            ))
          ) : (
            <Text type="secondary">{group.empty}</Text>
          )}
        </Card>
      ))}
    </>
  );
}

function ActivityTab({ entries }) {
  const { t } = useTranslation();
  if (!entries.length) {
    return <EmptyBlock icon="🕓" title={t('statistics.activityNoRecords')} desc={t('statistics.activityNoData')} />;
  }

  return (
    <>
      <SectionTitle>{t('statistics.teacherLog')}</SectionTitle>
      <Paragraph type="secondary" style={{ marginBottom: 12 }}>
        {t('statistics.activityDescription', { count: entries.length })}
      </Paragraph>
      <Card className="statistics-panel">
        {entries.map((entry, index) => (
          <div
            key={entry.id}
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: 10,
              padding: '12px 0',
              borderBottom: index === entries.length - 1 ? 'none' : `1px solid ${THEME.border}`,
            }}
          >
            <div style={{ fontSize: 18 }}>{entry.icon}</div>
            <div style={{ flex: 1 }}>
              <Text strong>{entry.detail}</Text>
              <div>
                <Text type="secondary" style={{ fontSize: 12 }}>
                  {entry.teacherName} · {entry.nodeLabel} · {formatDateTimeTr(entry.time)}
                </Text>
              </div>
            </div>
          </div>
        ))}
      </Card>
    </>
  );
}

function RiskBadge({ riskCount }) {
  const { t } = useTranslation();
  const hasRisk = riskCount > 0;
  return <Tag color={hasRisk ? 'red' : 'green'}>{hasRisk ? t('statistics.riskCount', { count: riskCount }) : t('statistics.normal')}</Tag>;
}

function EmptyBlock({ icon, title, desc }) {
  return (
    <Card style={{ textAlign: 'center', padding: 20, borderColor: THEME.border }}>
      <Empty
        image={Empty.PRESENTED_IMAGE_SIMPLE}
        description={
          <div>
            <div style={{ fontSize: 32, marginBottom: 8 }}>{icon}</div>
            <Text strong>{title}</Text>
            <div><Text type="secondary">{desc}</Text></div>
          </div>
        }
      />
    </Card>
  );
}
