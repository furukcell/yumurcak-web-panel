import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Avatar, Badge, Button, Empty, Input, Segmented, Spin, Tag, Tooltip, Typography, message,
} from 'antd';
import {
  MessageOutlined, SearchOutlined, SendOutlined, UserOutlined, TeamOutlined,
  ReadOutlined, FilterOutlined, PlusOutlined, PaperClipOutlined, SmileOutlined,
  PhoneOutlined, VideoCameraOutlined, InfoCircleOutlined, MoreOutlined,
  CheckOutlined, ReloadOutlined,
} from '@ant-design/icons';
import {
  ref, onValue, update, push, get, query, orderByChild, equalTo,
  limitToLast, endBefore, increment,
} from 'firebase/database';
import { database } from '../config/firebase';
import { useAuth } from '../context/AuthContext';
import { useTranslation } from 'react-i18next';
import { THEME } from '../theme';
import {
  formatMessageTime, getParticipantIds, isReadByOtherParticipant,
  mergeMessages, MESSAGE_PAGE_SIZE, normalizeConversationMeta, safeUnread,
} from '../utils/messageHelpers';
import { addConversationIndexUpdates } from '../utils/firebaseIndexHelpers';
import { createUserNotification } from '../utils/notificationCenter';

const { Title, Text } = Typography;

function getConversationId(adminId, role, userId) {
  return `admin_${adminId}_${role}_${userId}`;
}

function getUserName(user, fallback = 'Kullanıcı') {
  return [user?.ad, user?.soyad].filter(Boolean).join(' ').trim()
    || user?.kullaniciAdi || user?.email || fallback;
}

function getInitials(user) {
  const parts = [user?.ad, user?.soyad].filter(Boolean);
  if (parts.length) return parts.map((part) => part[0]).join('').slice(0, 2).toLocaleUpperCase('tr-TR');
  return (user?.kullaniciAdi || user?.email || '?').slice(0, 2).toLocaleUpperCase('tr-TR');
}

function getParentChildrenText(parentId, children, classes) {
  const linked = Object.values(children || {}).filter((child) => child?.veliIds?.includes(parentId));
  if (linked.length === 0) return '';
  return linked.map((child) => {
    const childName = `${child.ad || child.adSoyad || 'Çocuk'} ${child.soyad || ''}`.trim();
    const className = child.sinifId ? classes?.[child.sinifId]?.ad : '';
    return className ? `${childName} · ${className}` : childName;
  }).join(', ');
}

function getTeacherClassText(teacherId, classes) {
  const cls = Object.values(classes || {}).find((item) => Array.isArray(item.ogretmenIds) && item.ogretmenIds.includes(teacherId));
  return cls?.ad || '';
}

function getPreviewTime(value) {
  if (!value) return '';
  return formatMessageTime(value);
}

export default function MessagesPage() {
  const { kullanici } = useAuth();
  const { t } = useTranslation();
  const adminId = kullanici?.uid || kullanici?.id;
  const kresId = kullanici?.kresId || 'kres001';

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [users, setUsers] = useState({});
  const [classes, setClasses] = useState({});
  const [children, setChildren] = useState({});
  const [conversations, setConversations] = useState({});
  const [tab, setTab] = useState('all');
  const [search, setSearch] = useState('');
  const [selectedContact, setSelectedContact] = useState(null);

  useEffect(() => {
    if (!kresId) {
      setLoading(false);
      setLoadError(true);
      return undefined;
    }
    const unsubs = [];
    let pending = 4;
    setLoading(true);
    setLoadError(false);
    const listenFiltered = (path, setter) => {
      const target = query(ref(database, path), orderByChild('kresId'), equalTo(kresId));
      const unsub = onValue(target, (snap) => {
        setter(snap.val() || {});
        pending -= 1;
        if (pending <= 0) setLoading(false);
      }, (error) => {
        console.error(`Mesajlar verisi okunamadı (${path}):`, error);
        setLoadError(true);
        pending -= 1;
        if (pending <= 0) setLoading(false);
      });
      unsubs.push(unsub);
    };
    listenFiltered('kullanicilar', setUsers);
    listenFiltered('siniflar', setClasses);
    listenFiltered('cocuklar', setChildren);
    listenFiltered('mesajKonusmalari', setConversations);
    return () => unsubs.forEach((unsub) => unsub && unsub());
  }, [kresId]);

  const contacts = useMemo(() => Object.entries(users)
    .map(([id, user]) => ({ id, ...user }))
    .filter((user) => user.aktif !== false && user.id !== adminId)
    .filter((user) => user.rol === 'veli' || user.rol === 'ogretmen')
    .filter((user) => !user.kresId || user.kresId === kresId)
    .map((user) => {
      const role = user.rol;
      const conversationId = getConversationId(adminId, role, user.id);
      const meta = conversations[conversationId] || {};
      const childInfo = role === 'veli'
        ? getParentChildrenText(user.id, children, classes)
        : getTeacherClassText(user.id, classes);
      return {
        ...user, role, conversationId, childInfo,
        sonMesaj: meta.sonMesaj || '',
        sonMesajAt: meta.sonMesajAt || 0,
        unread: safeUnread(meta, adminId),
      };
    })
    .filter((user) => tab === 'all' || user.role === tab)
    .filter((user) => {
      const needle = search.trim().toLocaleLowerCase('tr-TR');
      if (!needle) return true;
      return `${getUserName(user)} ${user.childInfo || ''} ${user.sonMesaj || ''}`.toLocaleLowerCase('tr-TR').includes(needle);
    })
    .sort((a, b) => Number(b.sonMesajAt || 0) - Number(a.sonMesajAt || 0)
      || getUserName(a).localeCompare(getUserName(b), 'tr')), [users, children, classes, conversations, adminId, kresId, tab, search]);

  const openChat = (contact) => {
    // Sohbeti görüntülemek için veritabanına metadata yazmıyoruz.
    // Böylece eski/henüz açılmamış konuşmalar da yalnızca seçilerek açılabilir.
    setSelectedContact({ ...contact, conversationMeta: conversations[contact.conversationId] || {} });
  };

  const unreadTotal = contacts.reduce((sum, contact) => sum + contact.unread, 0);

  return (
    <div className="ym-messages-page" style={{ height: 'calc(100vh - 168px)', minHeight: 560, display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="ym-messages-heading" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <div style={{ width: 46, height: 46, borderRadius: 14, display: 'grid', placeItems: 'center', background: THEME.primarySoft, color: THEME.primary, fontSize: 22 }}>
            <MessageOutlined />
          </div>
          <div>
            <Title level={3} style={{ margin: 0 }}>{t('messages.title')}</Title>
            <Text type="secondary">Veliler ve öğretmenlerle güvenli iletişim kurun.</Text>
          </div>
        </div>
        <Tag color="blue" style={{ border: 0, padding: '5px 12px', borderRadius: 20 }}>
          <MessageOutlined /> {contacts.length} kişi {unreadTotal > 0 ? `· ${unreadTotal} okunmamış` : ''}
        </Tag>
      </div>

      <div className="ym-messages-workspace" style={{ flex: 1, minHeight: 0, display: 'grid', gridTemplateColumns: 'minmax(290px, 0.38fr) minmax(0, 1fr)', gap: 0, border: `1px solid ${THEME.border}`, borderRadius: 16, overflow: 'hidden', background: '#fff', boxShadow: THEME.shadow }}>
        <section style={{ display: 'flex', flexDirection: 'column', minHeight: 0, borderRight: `1px solid ${THEME.border}`, background: '#fff' }}>
          <div style={{ padding: 18, borderBottom: `1px solid ${THEME.border}` }}>
            <Segmented
              block value={tab} onChange={setTab}
              options={[
                { label: t('messages.all'), value: 'all' },
                { label: t('messages.parents'), value: 'veli' },
                { label: t('messages.teachers'), value: 'ogretmen' },
              ]}
              style={{ marginBottom: 14 }}
            />
            <Input
              allowClear prefix={<SearchOutlined style={{ color: THEME.muted }} />}
              placeholder="Kişi veya mesaj ara..."
              value={search} onChange={(event) => setSearch(event.target.value)}
              size="large"
            />
          </div>

          <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '8px 10px' }}>
            {loading ? (
              <div style={{ padding: 48, textAlign: 'center' }}><Spin /></div>
            ) : loadError ? (
              <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Mesaj listesi yüklenemedi">
                <Button icon={<ReloadOutlined />} onClick={() => window.location.reload()}>Yeniden dene</Button>
              </Empty>
            ) : contacts.length === 0 ? (
              <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={search ? 'Aramanızla eşleşen kişi yok' : t('messages.noPeople')} style={{ marginTop: 42 }} />
            ) : contacts.map((contact) => {
              const active = selectedContact?.id === contact.id && selectedContact?.role === contact.role;
              const RoleIcon = contact.role === 'veli' ? UserOutlined : ReadOutlined;
              return (
                <button
                  type="button" key={`${contact.role}_${contact.id}`}
                  onClick={() => openChat(contact)}
                  style={{
                    width: '100%', display: 'flex', alignItems: 'center', gap: 12, textAlign: 'left',
                    padding: '13px 12px', border: active ? `1px solid ${THEME.primary}35` : '1px solid transparent',
                    borderRadius: 13, marginBottom: 4, cursor: 'pointer',
                    background: active ? THEME.primarySoft : 'transparent', transition: 'background .15s ease',
                  }}
                >
                  <Badge dot={contact.unread > 0} color={THEME.blue} offset={[-3, 3]}>
                    <Avatar size={44} style={{ background: contact.role === 'veli' ? '#EDE8FF' : '#E6F4FF', color: contact.role === 'veli' ? THEME.primary : THEME.blue, fontWeight: 700 }}>
                      {getInitials(contact)}
                    </Avatar>
                  </Badge>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                      <Text strong ellipsis style={{ color: THEME.text, maxWidth: '78%' }}>{getUserName(contact, t('messages.user'))}</Text>
                      <Text type="secondary" style={{ fontSize: 11, flexShrink: 0 }}>{getPreviewTime(contact.sonMesajAt)}</Text>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 3 }}>
                      <Text type="secondary" ellipsis style={{ fontSize: 12 }}>{contact.sonMesaj || contact.childInfo || (contact.role === 'veli' ? t('messages.parent') : t('messages.teacher'))}</Text>
                      {contact.unread > 0 && <Badge count={contact.unread > 99 ? '99+' : contact.unread} style={{ backgroundColor: THEME.blue }} />}
                    </div>
                  </div>
                  <RoleIcon style={{ color: '#B5B2C5', fontSize: 13 }} />
                </button>
              );
            })}
          </div>
          <div style={{ padding: '10px 16px', borderTop: `1px solid ${THEME.border}`, color: THEME.muted, fontSize: 11 }}>
            <TeamOutlined /> {contacts.length} kurum kullanıcısı
          </div>
        </section>

        <section style={{ display: 'flex', flexDirection: 'column', minWidth: 0, minHeight: 0, background: '#FCFCFF' }}>
          {selectedContact ? (
            <ChatPanel
              key={selectedContact.conversationId}
              contact={selectedContact}
              adminId={adminId}
              kullanici={kullanici}
              kresId={kresId}
              onConversationMeta={(meta) => setSelectedContact((current) => current ? ({ ...current, conversationMeta: meta }) : current)}
            />
          ) : (
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
              <div style={{ width: 76, height: 76, display: 'grid', placeItems: 'center', borderRadius: 24, background: THEME.primarySoft, color: THEME.primary, fontSize: 32, marginBottom: 18 }}>
                <MessageOutlined />
              </div>
              <Title level={4} style={{ marginBottom: 6 }}>Mesajlaşmaya başlayın</Title>
              <Text type="secondary">{t('messages.selectPerson')}</Text>
            </div>
          )}
        </section>
      </div>

      <style>{`
        @media (max-width: 900px) {
          .ym-messages-page { height: auto !important; min-height: calc(100vh - 150px) !important; }
          .ym-messages-workspace { grid-template-columns: minmax(0, 1fr) !important; min-height: 720px; }
          .ym-messages-workspace > section:first-child { max-height: 340px; border-right: 0 !important; border-bottom: 1px solid ${THEME.border}; }
          .ym-messages-workspace > section:last-child { min-height: 480px; }
        }
      `}</style>
    </div>
  );
}

function ChatPanel({ contact, adminId, kullanici, kresId, onConversationMeta }) {
  const { t } = useTranslation();
  const conversationId = contact.conversationId;
  const conversationMeta = contact.conversationMeta || {};
  const currentUserId = adminId;
  const currentRole = 'yonetici';
  const listRef = useRef(null);
  const isFirstLoadRef = useRef(true);

  const [liveMessages, setLiveMessages] = useState([]);
  const [olderMessages, setOlderMessages] = useState([]);
  const [conversation, setConversation] = useState(conversationMeta);
  const [text, setText] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [sending, setSending] = useState(false);
  const allMessages = useMemo(() => mergeMessages(olderMessages, liveMessages), [olderMessages, liveMessages]);

  useEffect(() => {
    if (!conversationId) { setLoading(false); return undefined; }
    isFirstLoadRef.current = true;
    setLoading(true);
    const unsubConversation = onValue(ref(database, `mesajKonusmalari/${conversationId}`), (snap) => {
      const meta = snap.val() || conversationMeta || {};
      setConversation(meta);
      onConversationMeta?.(meta);
    }, (error) => {
      console.error('Sohbet bilgisi okunamadı:', error);
      message.error('Sohbet bilgileri yüklenemedi.');
    });
    const messagesQuery = query(ref(database, `mesajlar/${conversationId}`), orderByChild('createdAt'), limitToLast(MESSAGE_PAGE_SIZE));
    const unsubMessages = onValue(messagesQuery, (snap) => {
      const data = snap.val();
      const list = data ? Object.entries(data).map(([id, item]) => ({ id, ...item })) : [];
      list.sort((a, b) => Number(a.createdAt || 0) - Number(b.createdAt || 0));
      setLiveMessages(list);
      setHasMore(list.length === MESSAGE_PAGE_SIZE);
      setLoading(false);
      if (isFirstLoadRef.current) {
        isFirstLoadRef.current = false;
        requestAnimationFrame(() => {
          if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
        });
      }
    }, (error) => {
      console.error('Mesajlar okunamadı:', error);
      setLoading(false);
      message.error('Bu konuşmanın mesajları yüklenemedi. Erişim iznini kontrol edin.');
    });
    return () => { unsubConversation(); unsubMessages(); };
  }, [conversationId]);

  useEffect(() => {
    if (!conversationId || !currentUserId) return undefined;
    const now = Date.now();
    update(ref(database, `mesajKonusmalari/${conversationId}`), {
      [`okunmamisSayac/${currentUserId}`]: 0,
      [`sonOkuma/${currentUserId}`]: now,
      [`lastSeenAt/${currentUserId}`]: now,
    }).catch((error) => {
      // Okundu bilgisi yazılamasa da sohbet ekranı açılmaya devam eder.
      console.warn('Mesaj okundu bilgisi güncellenemedi:', error);
    });
  }, [conversationId, currentUserId]);

  const loadOlderMessages = async () => {
    if (!conversationId || loadingMore || allMessages.length === 0) return;
    const oldestTime = Number(allMessages[0]?.createdAt || 0);
    if (!oldestTime) { setHasMore(false); return; }
    setLoadingMore(true);
    try {
      const olderQuery = query(ref(database, `mesajlar/${conversationId}`), orderByChild('createdAt'), endBefore(oldestTime), limitToLast(MESSAGE_PAGE_SIZE));
      const snapshot = await get(olderQuery);
      const data = snapshot.val();
      const list = data ? Object.entries(data).map(([id, item]) => ({ id, ...item })) : [];
      list.sort((a, b) => Number(a.createdAt || 0) - Number(b.createdAt || 0));
      if (list.length === 0) { setHasMore(false); return; }
      setOlderMessages((prev) => mergeMessages(list, prev));
      if (list.length < MESSAGE_PAGE_SIZE) setHasMore(false);
    } catch (error) {
      console.error('Eski mesajlar yüklenemedi:', error);
      message.error('Eski mesajlar yüklenemedi.');
    } finally { setLoadingMore(false); }
  };

  const sendMessage = async () => {
    const clean = text.trim();
    if (!clean || sending || !conversationId || !currentUserId) return;
    setSending(true);
    try {
      const now = Date.now();
      const senderName = getUserName(kullanici, t('messages.admin'));
      const mergedMeta = normalizeConversationMeta({ ...conversationMeta, ...conversation });
      const participants = getParticipantIds(mergedMeta).filter(Boolean);
      if (!participants.includes(currentUserId)) participants.push(currentUserId);
      if (!participants.includes(contact.id)) participants.push(contact.id);

      await push(ref(database, `mesajlar/${conversationId}`), {
        gonderenId: currentUserId, gonderenRol: currentRole, gonderenAdi: senderName,
        metin: clean, createdAt: now, okunduBy: { [currentUserId]: now },
      });

      const { okunmamisSayac, sonOkuma, ...metaWithoutCounters } = mergedMeta;
      const updates = {
        ...metaWithoutCounters, id: conversationId, tip: contact.role === 'veli' ? 'admin_veli' : 'admin_ogretmen',
        kresId, adminId: currentUserId, hedefId: contact.id, hedefRol: contact.role,
        katilimcilar: { ...(mergedMeta.katilimcilar || {}), [currentUserId]: true, [contact.id]: true },
        roller: { ...(mergedMeta.roller || {}), [currentUserId]: currentRole, [contact.id]: contact.role },
        sonMesaj: clean, sonMesajAt: now, sonGonderenId: currentUserId,
        sonGonderenAdi: senderName, adminAdi: senderName, aktif: true, updatedAt: now,
        [`sonOkuma/${currentUserId}`]: now, [`okunmamisSayac/${currentUserId}`]: 0,
      };
      participants.forEach((participantId) => {
        if (participantId && participantId !== currentUserId) {
          updates[`okunmamisSayac/${participantId}`] = increment(1);
        }
      });
      const rootUpdates = {};
      addConversationIndexUpdates(rootUpdates, conversationId, { ...metaWithoutCounters, kresId, adminId: currentUserId, hedefId: contact.id, katilimcilar: updates.katilimcilar });
      if (Object.keys(rootUpdates).length) await update(ref(database), rootUpdates);
      await update(ref(database, `mesajKonusmalari/${conversationId}`), updates);
      setText('');
      const receiverIds = participants.filter((id) => id && id !== currentUserId);
      if (receiverIds.length) {
        createUserNotification({
          kresId, userIds: receiverIds, baslik: `💬 ${senderName}`,
          mesaj: clean.length > 80 ? `${clean.slice(0, 80)}...` : clean,
          tip: 'mesaj', routeName: 'MessageDetail', routeParams: { conversationId }, createdBy: currentUserId,
        }).catch((error) => console.warn('Mesaj bildirimi oluşturulamadı:', error));
      }
      requestAnimationFrame(() => {
        if (listRef.current) listRef.current.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' });
      });
    } catch (error) {
      console.error('Mesaj gönderilemedi:', error);
      message.error(t('messages.sendError'));
    } finally { setSending(false); }
  };

  return (
    <>
      <header style={{ padding: '16px 20px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, background: '#fff', borderBottom: `1px solid ${THEME.border}` }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
          <Avatar size={46} style={{ background: contact.role === 'veli' ? '#EDE8FF' : '#E6F4FF', color: THEME.primary, fontWeight: 700 }}>{getInitials(contact)}</Avatar>
          <div style={{ minWidth: 0 }}>
            <Text strong style={{ display: 'block', fontSize: 16 }}>{getUserName(contact, t('messages.user'))}</Text>
            <Text type="secondary" style={{ fontSize: 12 }}>{contact.role === 'veli' ? t('messages.parent') : t('messages.teacher')}{contact.childInfo ? ` · ${contact.childInfo}` : ''}</Text>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <Tooltip title="Kişi bilgileri"><Button shape="circle" icon={<InfoCircleOutlined />} /></Tooltip>
          <Tooltip title="Diğer işlemler"><Button shape="circle" icon={<MoreOutlined />} /></Tooltip>
        </div>
      </header>

      <div ref={listRef} style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '22px clamp(14px, 3vw, 34px)', background: '#FAFAFE' }}>
        {loading ? <div style={{ textAlign: 'center', paddingTop: 48 }}><Spin /></div> : (
          <>
            {hasMore && <div style={{ textAlign: 'center', marginBottom: 18 }}><Button size="small" loading={loadingMore} onClick={loadOlderMessages}>Daha eski mesajları yükle</Button></div>}
            {allMessages.length === 0 ? (
              <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Henüz mesaj yok. İlk mesajı siz gönderin." style={{ marginTop: 70 }} />
            ) : allMessages.map((item) => {
              const mine = item.gonderenId === currentUserId;
              const read = isReadByOtherParticipant(item, conversation, currentUserId);
              return (
                <div key={item.id} style={{ display: 'flex', justifyContent: mine ? 'flex-end' : 'flex-start', marginBottom: 13 }}>
                  <div style={{ maxWidth: 'min(76%, 620px)' }}>
                    {!mine && item.gonderenAdi && <Text type="secondary" style={{ display: 'block', fontSize: 11, margin: '0 0 4px 8px' }}>{item.gonderenAdi}</Text>}
                    <div style={{
                      padding: '11px 15px', borderRadius: mine ? '17px 17px 5px 17px' : '17px 17px 17px 5px',
                      background: mine ? 'linear-gradient(135deg, #E7F0FF, #DCEBFF)' : '#fff',
                      border: mine ? '1px solid #D7E6FF' : `1px solid ${THEME.border}`,
                      boxShadow: '0 2px 6px rgba(30,40,80,.035)',
                    }}>
                      <div style={{ color: THEME.text, fontSize: 14, lineHeight: 1.6, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{item.metin}</div>
                      <div style={{ display: 'flex', gap: 7, alignItems: 'center', justifyContent: 'flex-end', marginTop: 5 }}>
                        <Text type="secondary" style={{ fontSize: 10 }}>{formatMessageTime(item.createdAt)}</Text>
                        {mine && <Tooltip title={read ? 'Okundu' : 'Gönderildi'}><span style={{ color: read ? THEME.blue : '#9CA3AF', fontSize: 12 }}>{read ? <><CheckOutlined /><CheckOutlined /></> : <CheckOutlined />}</span></Tooltip>}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </>
        )}
      </div>

      <footer style={{ padding: 12, background: '#fff', borderTop: `1px solid ${THEME.border}` }}>
        <div style={{ display: 'flex', alignItems: 'flex-end', gap: 9 }}>
          <Input.TextArea
            value={text} onChange={(event) => setText(event.target.value)}
            placeholder={t('messages.writePlaceholder')} autoSize={{ minRows: 1, maxRows: 4 }}
            onPressEnter={(event) => { if (!event.shiftKey) { event.preventDefault(); sendMessage(); } }}
            disabled={sending} style={{ borderRadius: 12, padding: '10px 13px', resize: 'none' }}
          />
          <Button type="primary" shape="circle" size="large" icon={<SendOutlined />} onClick={sendMessage} disabled={!text.trim() || sending} loading={sending} style={{ width: 44, height: 44, flexShrink: 0 }} />
        </div>
        <Text type="secondary" style={{ display: 'block', fontSize: 10, margin: '6px 4px 0' }}>Enter ile gönder · Shift + Enter ile yeni satır</Text>
      </footer>
    </>
  );
}
