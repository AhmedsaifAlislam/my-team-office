import {NextResponse} from 'next/server';
import {asc,desc,ne,inArray,gte} from 'drizzle-orm';
import {db} from '@/db';
import {agents,desks,activityEvents,officeMovementsV2} from '@/db/schema';
import {requireFreshPermission,Permission} from '@/lib/auth/permissions';
import {withApiMetrics} from '@/lib/observability/withApiMetrics';

async function getOfficeScene(req:Request){
 const auth=await requireFreshPermission(req as any,Permission.CAN_READ_STATE);
 if(!auth.authorized)return auth.response!;
 try{
  const recentArrivalCutoff=new Date(Date.now()-120_000).toISOString();
  const [staff,workstations,events,activeMovements,recentArrivals]=await Promise.all([
   db.select().from(agents).where(ne(agents.id,'saif-user')).orderBy(asc(agents.createdAt)),
   db.select().from(desks).orderBy(asc(desks.workstationSlot)),
   db.select().from(activityEvents).orderBy(desc(activityEvents.createdAt)).limit(40),
   db.select().from(officeMovementsV2).where(inArray(officeMovementsV2.status,['queued','moving'])).orderBy(asc(officeMovementsV2.createdAt)),
   db.select().from(officeMovementsV2).where(gte(officeMovementsV2.arrivedAt,recentArrivalCutoff)).orderBy(desc(officeMovementsV2.arrivedAt)).limit(50),
  ]);
  const movements=[...activeMovements,...recentArrivals.filter(item=>item.status==='arrived')].map(item=>({
   id:item.id,agentId:item.agentId,status:item.status,sourceZone:item.sourceZone,targetZone:item.targetZone,
   originX:item.originX,originY:item.originY,destinationX:item.destinationX,destinationY:item.destinationY,
   waypointsJson:item.waypointsJson,durationMs:item.durationMs,startedAt:item.startedAt,
   estimatedArrivalAt:item.estimatedArrivalAt,arrivedAt:item.arrivedAt,
  }));
  return NextResponse.json({version:2,snapshotAt:new Date().toISOString(),cursor:events[0]?.createdAt??null,agents:staff,desks:workstations,events,movements,transport:'bounded-polling'},{headers:{'Cache-Control':'no-store, max-age=0'}});
 }catch(error){
  console.error('Office scene snapshot failed:',error);
  return NextResponse.json({error:'فشل تحميل حالة المكتب'},{status:500});
 }
}
export const GET=withApiMetrics(getOfficeScene);
