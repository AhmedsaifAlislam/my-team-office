'use client';
import React,{useEffect,useMemo,useState} from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import {useChatDock} from '@/context/ChatDockContext';
import s from './VirtualOffice3D.module.css';
import {getAgentZoneAnchor,isOfficeZone} from '@/lib/office/movement-planner';
import {getWorkstationLayout} from '@/lib/office/workstations';
import {officeMovementPosition,type OfficeMovementVisual} from '@/lib/office/movement-visualization';
const VirtualOfficeWebGLScene=dynamic(()=>import('./VirtualOfficeWebGLScene'),{ssr:false});
export interface VirtualOfficeAgent{id:string;name:string;roleTitle:string;roleCode:string;modelId:string;zone:string;status:string;energy:number;morale:number;color:string}
export interface VirtualOfficeDesk{id:string;label:string;agentId:string;x:number;y:number;workstationSlot:number;isOccupied:boolean}
type Z='desk'|'boardroom'|'cafeteria'|'lazy_room';
const zones:Array<{id:Z;label:string;x:number;y:number;w:number;h:number;en:string}>=[
{id:'desk',label:'منطقة العمل',x:80,y:90,w:450,h:315,en:'FOCUS AREA'},
{id:'boardroom',label:'غرفة الاجتماعات',x:625,y:75,w:310,h:220,en:'MEETING ROOM'},
{id:'cafeteria',label:'الكافيتريا',x:665,y:390,w:270,h:195,en:'CAFETERIA'},
{id:'lazy_room',label:'مساحة الاستراحة',x:255,y:485,w:310,h:145,en:'LOUNGE'}];
const zn:Record<string,string>={desk:'منطقة العمل',boardroom:'الاجتماعات',cafeteria:'الكافيتريا',lazy_room:'الاستراحة'};
const st:Record<string,string>={working:'يعمل الآن',discussing:'في اجتماع',chilling:'استراحة',idle:'متاح',offline:'غير متصل',waiting:'بانتظار مهمة',planning:'يخطط',executing:'ينفذ مهمة'};
const colors:Record<string,string>={ops_lead:'#f5b84b',elaraby_sys:'#51b9ed',idea_scout:'#b68af5',app_auditor:'#62d6a0'};
function Staff({a,selected,moving,select,down}:{a:VirtualOfficeAgent;selected:boolean;moving:boolean;select:()=>void;down:(e:React.PointerEvent<HTMLButtonElement>)=>void}){
 const color=colors[a.roleCode]||a.color||'#65bce5',status=a.status.toLowerCase();
 return <button className={[s.agent,selected?s.selected:'',moving?s.moving:''].join(' ')} style={{'--accent':color} as React.CSSProperties} onClick={select} onPointerDown={down} title={a.name+' — '+(st[status]||a.status)} aria-label={a.name}>
 <i className={s.shadow}/><span className={s.person}><i className={s.head}><b/><em/><em/></i><i className={s.torso}><b/><em/><em/></i><i className={s.legs}><b/><b/></i></span><strong className={s.name}>{a.name}</strong><small className={s.state}><i/>{st[status]||a.status}</small></button>
}
function Desk({x,y,label,occupied}:{x:number;y:number;label:string;occupied:boolean}){
 return <div className={s.desk} style={{left:x,top:y}}><div className={s.surface}><div className={s.screen}><i/><i/><i/></div><i className={s.keyboard}/><i className={s.lamp}/></div><div className={s.deskFace}/><div className={s.feet}><i/><i/><i/><i/></div><div className={[s.chair,occupied?s.occupied:''].join('')}/><small>{label}</small></div>
}
export function VirtualOffice3D({agents,desks,movements=[],onMoveAgent,onOpenChat}:{agents:VirtualOfficeAgent[];desks:VirtualOfficeDesk[];movements?:OfficeMovementVisual[];onMoveAgent?:(id:string,zone:string)=>Promise<void>|void;onOpenChat?:(id:string)=>void}){
 const [selectedId,setSelectedId]=useState<string|null>(agents[0]?.id||null),[filter,setFilter]=useState('all'),[manual,setManual]=useState(false),[zoom,setZoom]=useState(.82),[dragId,setDragId]=useState<string|null>(null),[busy,setBusy]=useState<string|null>(null),[batchMoving,setBatchMoving]=useState(false),[error,setError]=useState<string|null>(null),[frameTime,setFrameTime]=useState(()=>Date.now()),[webglReady,setWebglReady]=useState(false),[webglFailed,setWebglFailed]=useState(false);
 const {openChat}=useChatDock(),selected=agents.find(a=>a.id===selectedId)||agents[0]||null;
 const hasActiveMovement=movements.some(m=>m.status==='queued'||m.status==='moving');
 useEffect(()=>{
  if(!hasActiveMovement||(webglReady&&!webglFailed))return;
  const media=window.matchMedia('(prefers-reduced-motion: reduce)');
  if(media.matches)return;
  let frame=0,stopped=false;
  const tick=()=>{if(stopped)return;setFrameTime(Date.now());frame=window.requestAnimationFrame(tick)};
  frame=window.requestAnimationFrame(tick);
  return()=>{stopped=true;window.cancelAnimationFrame(frame)};
 },[hasActiveMovement,webglReady,webglFailed]);
 const visible=useMemo(()=>agents.filter(a=>filter==='all'||a.zone===filter||movements.some(m=>m.agentId===a.id&&(m.status==='queued'||m.status==='moving')&&m.targetZone===filter)),[agents,filter,movements]);
 const active=agents.filter(a=>!['offline','idle'].includes(a.status.toLowerCase())).length;
 const movingCount=movements.filter(m=>m.status==='queued'||m.status==='moving').length;
 const zoneStats=zones.map(zone=>({...zone,occupied:agents.filter(agent=>agent.zone===zone.id).length,incoming:movements.filter(m=>(m.status==='queued'||m.status==='moving')&&m.targetZone===zone.id).length}));
 const recentMovements=[...movements].filter(m=>['queued','moving','arrived','cancelled','failed'].includes(m.status)).sort((a,b)=>Date.parse(b.arrivedAt||b.startedAt||'')-Date.parse(a.arrivedAt||a.startedAt||'')).slice(0,5);
 const agentName=(id:string)=>agents.find(agent=>agent.id===id)?.name||'وكيل غير متاح';
 const movementStatus=(status:string)=>(({queued:'في قائمة الانتظار',moving:'يتحرك الآن',arrived:'وصل',cancelled:'أُلغيت الحركة',failed:'تعذرت الحركة'} as Record<string,string>)[status]||status);
 const movementTime=(value:string|null)=>value?new Date(value).toLocaleTimeString('ar-EG',{hour:'2-digit',minute:'2-digit'}):'بانتظار البدء';
 const toScene=(point:{x:number;y:number})=>({x:20+point.x*1.04,y:20+point.y*.69});
 const pos=(a:VirtualOfficeAgent,i:number)=>{if(a.zone==='desk'){const assignedDesk=desks.find(d=>d.agentId===a.id);if(!assignedDesk)return null;const layout=getWorkstationLayout(assignedDesk.workstationSlot);return layout?toScene(layout.seatPoint):null}const zoneIndex=Math.max(0,agents.filter(v=>v.zone===a.zone).findIndex(v=>v.id===a.id));const point=getAgentZoneAnchor(isOfficeZone(a.zone)?a.zone:'desk',zoneIndex);return point?toScene(point):null};
 const move=async(id:string,z:Z)=>{if(!onMoveAgent)return false;setBusy(id);setError(null);try{await onMoveAgent(id,z);return true}catch(e){setError(e instanceof Error?e.message:'تعذر نقل الموظف');return false}finally{setBusy(null);setDragId(null)}};const moveTeamToDesks=async()=>{if(batchMoving||!onMoveAgent)return;const agentIds=agents.filter(agent=>agent.zone!=='desk').map(agent=>agent.id);if(!agentIds.length)return;setBatchMoving(true);setError(null);try{const response=await fetch('/api/office/movements/batch',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({agentIds,idempotencyKey:'team-return-'+crypto.randomUUID()})});const result=await response.json();if(!response.ok||!result.ok)throw new Error(result.error||'تعذر توزيع الفريق');const count=Array.isArray(result.movements)?result.movements.length:0;const already=Array.isArray(result.alreadyAtDesk)?result.alreadyAtDesk.length:0;setError('تم حجز '+count+' حركة جماعيًا داخل معاملة واحدة.'+(already?' '+already+' موظف موجود بالفعل أمام مكتبه.':''));}catch(e){setError(e instanceof Error?e.message:'تعذر تنفيذ التوزيع الجماعي؛ لم يتم اعتماد أي حركة.')}finally{setBatchMoving(false)}};
 const down=(e:React.PointerEvent<HTMLButtonElement>,id:string)=>{if(!manual||!onMoveAgent)return;e.preventDefault();e.stopPropagation();setSelectedId(id);setDragId(id)};
 const drop=(e:React.PointerEvent<HTMLDivElement>)=>{if(!dragId)return;const r=e.currentTarget.getBoundingClientRect(),x=(e.clientX-r.left-r.width/2)/zoom+550,y=(e.clientY-r.top-r.height/2)/zoom+365,z=zones.find(v=>x>=v.x&&x<=v.x+v.w&&y>=v.y&&y<=v.y+v.h);if(z)void move(dragId,z.id);else setDragId(null)};
 return <section className={s.shell} dir="rtl">
 <header className={s.header}><div className={s.brand}><i/><div><h1>المكتب الافتراضي</h1><small>MY TEAM · LIVE WORKSPACE</small></div></div><div className={s.metrics}><div><b>{agents.length}</b><small>إجمالي الفريق</small></div><div><b>{active}</b><small>نشط الآن</small></div><div><b>{movingCount}</b><small>في حركة</small></div><div><b>{desks.length}</b><small>محطات العمل</small></div></div><div className={s.actions}><span className={s.live}><i/>LIVE</span><button onClick={()=>setZoom(.82)}>إعادة ضبط</button></div></header>
 <div className={s.layout}><div className={s.viewport} onPointerUp={drop} onWheel={e=>{e.preventDefault();setZoom(v=>Math.max(.55,Math.min(1.2,v+(e.deltaY<0?.06:-.06))))}}>
 <VirtualOfficeWebGLScene agents={agents} desks={desks} movements={movements} selectedAgentId={selected?.id||null} manual={manual} filter={filter} zoom={zoom} onSelectAgent={setSelectedId} onMoveAgent={(id,zone)=>move(id,zone).then(()=>undefined)} onReady={()=>{setWebglReady(true);setWebglFailed(false);setError(null)}} onFallback={(cause)=>{setWebglFailed(true);setWebglReady(false);setError('تعذر تشغيل مشهد WebGL: '+cause.message)}}/>
 {(!webglReady||webglFailed)&&<div className={s.worldCamera} style={{transform:'translate(-50%,-50%) scale('+zoom+')'}}><div className={s.world}><div className={s.floor}><i/></div>
 {zones.map(z=><div key={z.id} className={[s.zone,s['zone_'+z.id],filter!=='all'&&filter!==z.id?s.dim:''].join(' ')} style={{left:z.x,top:z.y,width:z.w,height:z.h}}><i className={s.backWall}/><div className={s.zoneFloor}/><div className={s.zoneLabel}><small>{z.en}</small><b>{z.label}</b></div>
 {z.id==='desk'&&[...desks].sort((a,b)=>a.workstationSlot-b.workstationSlot).map((d)=>{const layout=getWorkstationLayout(d.workstationSlot);return layout?<Desk key={d.id} x={layout.deskPixelX-z.x-63.5} y={layout.deskPixelY+34-z.y-70.5} label={d.label} occupied={d.isOccupied}/>:null})}
 {z.id==='boardroom'&&<div className={s.meeting}><i/><i/><i/><i/><i/><i/></div>}
 {z.id==='cafeteria'&&<><div className={s.counter}><i/><i/><i/></div><div className={s.cafeTable}/></>}
 {z.id==='lazy_room'&&<><div className={s.sofa}><i/><i/><i/></div><div className={s.plant}><i/><i/><i/></div></>}
 </div>)}
 <div className={s.people}>{visible.map(a=>{const i=agents.findIndex(v=>v.id===a.id),movement=movements.find(m=>m.agentId===a.id&&(m.status==='queued'||m.status==='moving'||m.status==='arrived')),activeMovement=movement&&(movement.status==='queued'||movement.status==='moving'),point=movement?officeMovementPosition(movement,frameTime):null,p=point?toScene(point):pos(a,i);return <div key={a.id} className={s.personPosition} style={{left:p?.x??0,top:p?.y??0,display:p?'':'none',transition:activeMovement?'none':undefined}}><Staff a={a} selected={selected?.id===a.id} moving={Boolean(activeMovement)||busy===a.id||dragId===a.id} select={()=>setSelectedId(a.id)} down={e=>down(e,a.id)}/></div>})}</div>
 </div></div>}
 <div className={s.hint}>فعّل التحكم اليدوي لسحب الموظف إلى منطقة · اسحب المشهد لتدويره · عجلة الفأرة للتكبير</div><div className={s.zoom}><button onClick={()=>setZoom(v=>Math.min(1.2,v+.08))}>+</button><button onClick={()=>setZoom(v=>Math.max(.55,v-.08))}>−</button></div></div>
 <aside className={s.inspector}><div className={s.inspectorTitle}><small>TEAM CONTROL</small><b>إدارة الفريق</b></div><div className={s.mode}><span>التحكم اليدوي</span><button className={manual?s.on:''} onClick={()=>setManual(v=>!v)} aria-pressed={manual}><i/></button></div>
 <div className={s.filters}>{['all','desk','boardroom','cafeteria','lazy_room'].map(z=><button key={z} className={filter===z?s.activeFilter:''} onClick={()=>setFilter(z)}>{z==='all'?'الكل':zn[z]}</button>)}</div><div className={s.moveControls}><button disabled={batchMoving||Boolean(busy)||agents.every(agent=>agent.zone==='desk')} onClick={()=>void moveTeamToDesks()}>{batchMoving?'جاري توزيع الفريق على المكاتب...':'إعادة الفريق إلى مكاتبه المخصصة'}</button></div>
 <div className={s.rosterTitle}>الموظفون <b>{agents.length}</b></div><div className={s.roster}>{agents.map(a=><button key={a.id} className={[s.rosterItem,selected?.id===a.id?s.rosterSelected:''].join(' ')} onClick={()=>setSelectedId(a.id)}><i style={{'--accent':colors[a.roleCode]||a.color} as React.CSSProperties}>{a.name.slice(0,1)}</i><span><b>{a.name}</b><small>{zn[a.zone]||a.zone} · {st[a.status.toLowerCase()]||a.status}</small></span><em/></button>)}</div>
 {selected&&<div className={s.profile}><div className={s.profileHead}><div><small>EMPLOYEE PROFILE</small><b>{selected.name}</b></div><span>{selected.roleCode}</span></div><p>{selected.roleTitle}</p><div><span>الموقع</span><b>{zn[selected.zone]||selected.zone}</b></div><div><span>الحالة</span><b>{st[selected.status.toLowerCase()]||selected.status}</b></div><div><span>النموذج</span><b>{selected.modelId}</b></div><div className={s.profileActions}><Link href={'/agent/'+selected.id}>ملف الموظف</Link><button onClick={()=>onOpenChat?onOpenChat(selected.id):openChat(selected.id)}>مراسلة</button></div>
 {manual&&<div className={s.moveControls}><small>نقل إلى</small>{zones.map(z=><button key={z.id} disabled={busy===selected.id||selected.zone===z.id} onClick={()=>void move(selected.id,z.id)}>{z.label}</button>)}</div>}</div>}{error&&<p className={s.error} role="alert">{error}</p>}</aside></div>
 <div className={s.operations}>
  <section className={s.utilization} aria-labelledby="office-utilization-title">
   <div className={s.sectionHeading}><div><small>SPACE INTELLIGENCE</small><h2 id="office-utilization-title">إشغال مساحات المكتب</h2><p>الأعداد حسب الموقع الحالي المسجل لكل وكيل؛ الوجهات القادمة معروضة بصورة منفصلة.</p></div><span>{agents.length} وكيل مسجل</span></div>
   <div className={s.zoneCards}>{zoneStats.map(zone=><article key={zone.id} className={s.zoneCard}>
    <div className={s.zoneCardTop}><span className={s.zoneIcon}>{zone.id==='desk'?'⌘':zone.id==='boardroom'?'◫':zone.id==='cafeteria'?'☕':'☾'}</span><span className={s.zoneEnglish}>{zone.en}</span></div>
    <b className={s.zoneCount}>{zone.occupied.toString().padStart(2,'0')}</b><strong>{zone.label}</strong>
    <div className={s.zoneFoot}><span>موجودون حاليًا</span>{zone.incoming>0&&<em>+{zone.incoming} في الطريق</em>}</div>
   </article>)}</div>
  </section>
  <section className={s.activity} aria-labelledby="office-activity-title">
   <div className={s.sectionHeading}><div><small>LIVE MOVEMENT LOG</small><h2 id="office-activity-title">حركة الفريق</h2><p>آخر أوامر الحركة المسجلة في نظام المكتب.</p></div><span>{movingCount} حركة نشطة</span></div>
   {recentMovements.length===0?<div className={s.emptyActivity}>لا توجد حركات مسجلة حتى الآن.</div>:<div className={s.activityList}>{recentMovements.map(m=><article key={m.id} className={s.activityItem}>
    <i className={[s.activityDot,m.status==='failed'?s.activityFailed:m.status==='arrived'?s.activityArrived:''].join(' ')}/>
    <div><b>{agentName(m.agentId)}</b><p>{zn[m.sourceZone]||m.sourceZone} <span>←</span> {zn[m.targetZone]||m.targetZone}</p></div>
    <div className={s.activityMeta}><strong>{movementStatus(m.status)}</strong><small>{movementTime(m.arrivedAt||m.startedAt)}</small></div>
   </article>)}</div>}
  </section>
 </div>
 <footer className={s.footer}><span>{webglReady?'WEBGL 3D':webglFailed?'CSS FALLBACK':'3D SCENE'}</span><span>الحالة مستمدة من بيانات الفريق الحالية</span><span>MY TEAM OFFICE</span></footer></section>;
}