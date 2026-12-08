import {NextResponse} from 'next/server';
import {asc,desc,ne} from 'drizzle-orm';
import {db} from '@/db';
import {agents,desks,activityEvents} from '@/db/schema';
import {requireFreshPermission,Permission} from '@/lib/auth/permissions';
import {withApiMetrics} from '@/lib/observability/withApiMetrics';
async function getOfficeScene(req:Request){
 const auth=await requireFreshPermission(req as any,Permission.CAN_READ_STATE);
 if(!auth.authorized)return auth.response!;
 try{
  const [staff,workstations,events]=await Promise.all([
   db.select().from(agents).where(ne(agents.id,'saif-user')).orderBy(asc(agents.createdAt)),
   db.select().from(desks).orderBy(asc(desks.createdAt)),
   db.select().from(activityEvents).orderBy(desc(activityEvents.createdAt)).limit(40)
  ]);
  return NextResponse.json({version:1,snapshotAt:new Date().toISOString(),cursor:events[0]?.createdAt??null,agents:staff,desks:workstations,events,transport:'bounded-polling'},{headers:{'Cache-Control':'no-store, max-age=0'}});
 }catch(error){console.error('Office scene snapshot failed:',error);return NextResponse.json({error:'فشل تحميل حالة المكتب'},{status:500})}
}
export const GET=withApiMetrics(getOfficeScene);