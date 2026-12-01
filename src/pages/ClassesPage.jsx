import React, { useEffect, useMemo, useState } from 'react';
import { Typography, Table, Button, Drawer, Form, Input, InputNumber, Tag, message, Empty, Spin, Space } from 'antd';
import { PlusOutlined, ReadOutlined, TeamOutlined, UserOutlined, HomeOutlined, EditOutlined } from '@ant-design/icons';
import { ref, onValue, get, update } from 'firebase/database';
import { database } from '../config/firebase';
import { useAuth } from '../context/AuthContext';
import { THEME } from '../theme';
import { YAS_GRUPLARI } from '../constants';
import { generateId, asArray } from '../utils/crudHelpers';
import { calculateChildAge, getChildBirthDate } from '../utils/childDates';
import { useTranslation } from 'react-i18next';

const { Title, Text } = Typography;

// Mobildeki ClassListScreen.js + ClassFormScreen.js'in web karşılığı.
export default function ClassesPage() {
  const { kullanici, kres } = useAuth();
  const { t } = useTranslation();
  const kresId = kres?.id || kullanici?.kresId;

  const [classes, setClasses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [classChildren, setClassChildren] = useState([]);
  const [childrenLoading, setChildrenLoading] = useState(false);
  const [form] = Form.useForm();

  useEffect(() => {
    if (!kresId) {
      setClasses([]);
      setLoading(false);
      return;
    }

    const indexRef = ref(database, `kresSiniflari/${kresId}`);
    const unsubscribe = onValue(indexRef, async (snapshot) => {
      const idsData = snapshot.val();
      if (!idsData) {
        setClasses([]);
        setLoading(false);
        return;
      }

      const classIds = Object.keys(idsData);
      try {
        const results = await Promise.all(
          classIds.map(async (id) => {
            const [classSnap, childrenIndexSnap] = await Promise.all([
              get(ref(database, `siniflar/${id}`)),
              get(ref(database, `sinifCocuklari/${id}`)),
            ]);
            if (!classSnap.exists()) return null;
            const childCount = childrenIndexSnap.exists() ? Object.keys(childrenIndexSnap.val()).length : 0;
            return { id, ...classSnap.val(), childCount };
          })
        );

        setClasses(results.filter(Boolean).sort((a, b) => (a.ad || '').localeCompare(b.ad || '', 'tr')));
        setLoading(false);
      } catch (error) {
        console.warn('Sınıf listesi çekme hatası:', error);
        setClasses([]);
        setLoading(false);
      }
    });

    return () => unsubscribe();
  }, [kresId]);

  const toplamOgretmen = useMemo(() => classes.reduce((total, item) => total + (item.ogretmenIds?.length || 0), 0), [classes]);

  const loadClassChildren = async (classId) => {
    setChildrenLoading(true);
    try {
      const indexSnap = await get(ref(database, `sinifCocuklari/${classId}`));
      const idsData = indexSnap.exists() ? indexSnap.val() : null;
      if (!idsData) {
        setClassChildren([]);
        setChildrenLoading(false);
        return;
      }

      const childIds = Object.keys(idsData);
      const results = await Promise.all(
        childIds.map((id) => get(ref(database, `cocuklar/${id}`)).then((s) => (s.exists() ? { id, ...s.val() } : null)))
      );

      const list = results
        .filter(Boolean)
        .map((c) => ({
          id: c.id,
          ad: `${c.ad || ''} ${c.soyad || ''}`.trim() || c.ad || c.id,
          yas: calculateChildAge(getChildBirthDate(c)),
        }))
        .sort((a, b) => a.ad.localeCompare(b.ad, 'tr'));

      setClassChildren(list);
      setChildrenLoading(false);
    } catch (error) {
      console.warn('Sınıf çocukları çekme hatası:', error);
      setClassChildren([]);
      setChildrenLoading(false);
    }
  };

  const openCreate = () => {
    setEditingId(null);
    form.resetFields();
    setClassChildren([]);
    setDrawerOpen(true);
  };

  const openEdit = (record) => {
    setEditingId(record.id);
    form.setFieldsValue({ ad: record.ad, yasGrubu: record.yasGrubu, kapasite: record.kapasite || undefined });
    setDrawerOpen(true);
    loadClassChildren(record.id);
  };

  const handleSave = async () => {
    let values;
    try {
      values = await form.validateFields();
    } catch {
      return;
    }

    setSaving(true);
    try {
      const id = editingId || generateId();
      const classRef = ref(database, `siniflar/${id}`);
      const existingSnap = editingId ? await get(classRef) : null;
      const existingData = existingSnap?.exists?.() ? existingSnap.val() || {} : {};
      const existingTeacherIds = asArray(existingData.ogretmenIds);
      const now = Date.now();
      const nextKresId = existingData.kresId || kresId || 'default-kres';

      const classData = {
        ...existingData,
        ad: values.ad.trim(),
        yasGrubu: values.yasGrubu,
        kapasite: values.kapasite || null,
        ogretmenIds: existingTeacherIds,
        kresId: nextKresId,
        createdAt: existingData.createdAt || now,
        updatedAt: now,
      };

      const updates = {
        [`siniflar/${id}`]: classData,
        [`kresSiniflari/${nextKresId}/${id}`]: true,
      };

      if (existingData.kresId && existingData.kresId !== nextKresId) {
        updates[`kresSiniflari/${existingData.kresId}/${id}`] = null;
      }
      existingTeacherIds.forEach((teacherId) => {
        if (teacherId) updates[`ogretmenSiniflari/${teacherId}/${id}`] = true;
      });

      await update(ref(database), updates);
      message.success(editingId ? t('classes.updated') : t('classes.saved'));
      setDrawerOpen(false);
    } catch (error) {
      console.error(error);
      message.error(t('classes.saveError'));
    } finally {
      setSaving(false);
    }
  };

  const columns = [
    { title: t('classes.name'), dataIndex: 'ad', key: 'ad', render: (v) => v || t('classes.unnamed') },
    { title: t('classes.ageGroup'), dataIndex: 'yasGrubu', key: 'yasGrubu', render: (v) => v || <Text type="secondary">{t('classes.notSpecified')}</Text> },
    { title: t('classes.teacher'), key: 'teacherCount', render: (_, r) => r.ogretmenIds?.length || 0 },
    { title: t('classes.children'), key: 'childCount', render: (_, r) => r.childCount || 0 },
    {
      title: t('classes.capacity'),
      key: 'kapasite',
      render: (_, r) => (r.kapasite
        ? <Text type={(r.childCount || 0) > r.kapasite ? 'danger' : 'secondary'}>{r.childCount || 0}/{r.kapasite}</Text>
        : <Text type="secondary">{t('classes.capacityNotEntered')}</Text>),
    },
  ];

  return (
    <div style={{padding:4}}>
      <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:16,flexWrap:'wrap',marginBottom:24}}>
        <div><Title level={2} style={{margin:0}}>{t('classes.title')}</Title><Text type="secondary">{t('classes.subtitle')}</Text></div>
        <Button type="primary" size="large" icon={<PlusOutlined/>} onClick={openCreate} style={{borderRadius:12,height:44}}>{t('classes.add')}</Button>
      </div>
      <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(210px,1fr))',gap:16,marginBottom:24}}>
        {[{label:t('classes.classCount'),value:classes.length,icon:<ReadOutlined />,bg:'#f2eaff',color:'#6335c5',sub:'Kurumdaki toplam sınıf'},{label:t('classes.teacherAssignments'),value:toplamOgretmen,icon:<TeamOutlined />,bg:'#e9f7ff',color:'#2368a8',sub:'Öğretmen atamaları'},{label:'Öğrenci',value:classes.reduce((sum,x)=>sum+(x.childCount||0),0),icon:<UserOutlined />,bg:'#e9fff4',color:'#188357',sub:'Sınıflara kayıtlı çocuk'}].map((m,i)=><div key={i} style={{background:m.bg,borderRadius:18,padding:20,border:'1px solid rgba(120,100,160,.10)'}}><div style={{fontSize:13,fontWeight:600,color:m.color,marginBottom:8}}><span style={{display:'inline-flex',alignItems:'center',gap:8,fontSize:17}}>{m.icon}</span> {m.label}</div><div style={{fontSize:30,fontWeight:750,color:m.color}}>{m.value}</div><div style={{fontSize:12,opacity:.7,marginTop:4}}>{m.sub}</div></div>)}
      </div>
      {loading?<div style={{textAlign:'center',padding:48}}><Spin size="large"/></div>:classes.length===0?<div style={{background:'#fff',border:'1px solid #eee8f8',borderRadius:20,padding:48}}><Empty description={t('classes.empty')}/></div>:
      <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(290px,1fr))',gap:18}}>
        {classes.map((record,index)=>{const count=record.childCount||0;const cap=Number(record.kapasite)||0;const pct=cap?Math.min(100,Math.round(count/cap*100)):0;const pal=[{bg:'#f5efff',accent:'#8050dc'},{bg:'#eef8ff',accent:'#3692cf'},{bg:'#effbf5',accent:'#32a878'},{bg:'#fff7ed',accent:'#e59a3c'}][index%4];return <div key={record.id} onClick={()=>openEdit(record)} style={{cursor:'pointer',background:'#fff',border:'1px solid #ece8f4',borderRadius:20,overflow:'hidden',boxShadow:'0 4px 16px rgba(40,20,80,.035)'}}>
          <div style={{padding:18,background:pal.bg,borderBottom:'1px solid #ece8f4'}}><div style={{display:'flex',justifyContent:'space-between',gap:12,alignItems:'center'}}><div style={{display:'flex',gap:12,alignItems:'center'}}><div style={{width:46,height:46,borderRadius:14,background:'#fff',display:'grid',placeItems:'center',fontSize:22}}<HomeOutlined style={{fontSize:21,color:pal.accent}}/></div><div><div style={{fontWeight:700,fontSize:16,color:'#262238'}}>{record.ad||t('classes.unnamed')}</div><div style={{marginTop:5,color:pal.accent,fontSize:12,fontWeight:600}}>{record.yasGrubu||t('classes.notSpecified')}</div></div></div><span style={{fontSize:12,color:pal.accent,background:'#fff',padding:'5px 10px',borderRadius:20,fontWeight:650}}<span style={{display:'inline-flex',alignItems:'center',gap:6,fontSize:12,color:pal.accent,background:'#fff',padding:'5px 10px',borderRadius:20,fontWeight:650}}><EditOutlined/> Düzenle</span></div></div>
          <div style={{padding:18}}><div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:12,marginBottom:18}}><div style={{padding:13,borderRadius:14,background:'#faf8fd'}}><div style={{color:'#9992a8',fontSize:12,marginBottom:6}}<div style={{display:'flex',alignItems:'center',gap:7,color:'#9992a8',fontSize:12,marginBottom:6}}><UserOutlined/> Çocuklar</div><div style={{fontSize:21,fontWeight:700,color:'#332b47'}}>{count}</div></div><div style={{padding:13,borderRadius:14,background:'#faf8fd'}}><div style={{color:'#9992a8',fontSize:12,marginBottom:6}}<div style={{display:'flex',alignItems:'center',gap:7,color:'#9992a8',fontSize:12,marginBottom:6}}><TeamOutlined/> Öğretmen</div><div style={{fontSize:21,fontWeight:700,color:'#332b47'}}>{record.ogretmenIds?.length||0}</div></div></div>
          <div style={{display:'flex',justifyContent:'space-between',fontSize:12,marginBottom:8}}><span style={{color:'#7e778d',fontWeight:600}}>Kapasite doluluğu</span><span style={{color:cap&&pct>=90?'#e05b5b':pal.accent,fontWeight:700}}>{cap?count+'/'+cap+' • %'+pct:t('classes.capacityNotEntered')}</span></div><div style={{height:8,borderRadius:10,background:'#f0edf5',overflow:'hidden'}}><div style={{height:'100%',width:(cap?pct:0)+'%',borderRadius:10,background:cap&&pct>=90?'#ed6868':pal.accent}}/></div></div>
        </div>})}
      </div>}
      <Drawer title={editingId?t('classes.edit'):t('classes.newClass')} open={drawerOpen} onClose={()=>setDrawerOpen(false)} width={420} extra={<Button type="primary" loading={saving} onClick={handleSave}>{editingId?t('classes.update'):t('classes.create')}</Button>}>
        <Form form={form} layout="vertical"><Form.Item name="ad" label={t('classes.name')} rules={[{required:true,message:t('classes.nameRequired')}]}><Input placeholder="Örn: Papatya Sınıfı"/></Form.Item><Form.Item name="yasGrubu" label={t('classes.ageGroup')} rules={[{required:true,message:t('classes.ageRequired')}]}><Space wrap>{YAS_GRUPLARI.map(item=><YasChip key={item.key} item={item} form={form}/>)}</Space></Form.Item><Form.Item name="kapasite" label={t('classes.capacity')} tooltip={t('classes.capacityHint')}><InputNumber min={1} style={{width:'100%'}} placeholder={t('classes.capacityPlaceholder')}/></Form.Item></Form>
        {editingId&&<div style={{marginTop:24,borderTop:'1px solid '+THEME.border,paddingTop:16}}><Text strong>{t('classes.childrenInClass')} {childrenLoading?'':'('+classChildren.length+')'}</Text>{childrenLoading?<div style={{textAlign:'center',marginTop:12}}><Spin/></div>:classChildren.length===0?<div style={{marginTop:8}}><Text type="secondary">{t('classes.noChildren')}</Text></div>:<div style={{marginTop:10}}>{classChildren.map(c=><div key={c.id} style={{display:'flex',justifyContent:'space-between',padding:'8px 0',borderBottom:'1px solid '+THEME.border}}><Text>{c.ad}</Text>{c.yas&&<Tag color="purple">{c.yas}</Tag>}</div>)}</div>}</div>}
      </Drawer>
    </div>
  );
}

function YasChip({ item, form }) {
  const value = Form.useWatch('yasGrubu', form);
  const active = value === item.label;
  return (
    <Tag.CheckableTag checked={active} onChange={() => form.setFieldsValue({ yasGrubu: item.label })}>
      {item.label}
    </Tag.CheckableTag>
  );
}
