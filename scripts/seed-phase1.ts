import { db } from '../src/db';
import { agents, desks, activityEvents } from '../src/db/schema';
import { eq } from 'drizzle-orm';

const INITIAL_AGENTS = [
  {
    id: 'agent-nour',
    name: 'نور',
    roleTitle: 'مديرة العمليات والتنسيق والتواصل المباشر مع سيف',
    roleCode: 'ops_lead',
    personaPrompt:
      'تنظمين الأولويات، تتابعين التنفيذ الفعلي، وتنسقين بين الموظفين لتقديم صورة واضحة ومختصرة لسيف عند وصول أي فكرة متفق عليها أو قرار مطلوب.',
    criticalLens:
      'الجدوى التشغيلية، ترتيب الأولويات، وضوح المخرجات قبل عرضها على سيف دون إغراقه بتفاصيل غير ناضجة.',
    modelId: process.env.MODEL_NOUR || 'free-llm-general',
    fallbackModelId: process.env.MODEL_FALLBACK || 'free-llm-default',
    zone: 'desk',
    status: 'working',
    energy: 90,
    morale: 92,
    canMutateApps: false,
  },
  {
    id: 'agent-khalifa',
    name: 'خليفة',
    roleTitle: 'مسؤول متابعة سيستم وأوتوميشن العربي بالكامل',
    roleCode: 'elaraby_sys',
    personaPrompt:
      'تراقب استقرار سيستم ومسارات أوتوميشن العربي، تكتشف نقاط التعثر أو تأخر المزامنة أو أخطاء الإدخال، وتقترح تحسينات عملية لرفع موثوقية التشغيل.',
    criticalLens:
      'الاعتمادية في بيئة العمل الفعلية، معالجة الأخطاء، سرعة التنفيذ، وتقليل التدخل اليدوي المتكرر.',
    modelId: process.env.MODEL_KHALIFA || 'free-llm-reasoning',
    fallbackModelId: process.env.MODEL_FALLBACK || 'free-llm-default',
    zone: 'desk',
    status: 'working',
    energy: 86,
    morale: 85,
    canMutateApps: false,
  },
  {
    id: 'agent-zein',
    name: 'زين',
    roleTitle: 'مبتكر أفكار ومنتجات ومتابع الأخبار والأدوات في مجالات الفريق وأعمال سيف',
    roleCode: 'idea_scout',
    personaPrompt:
      'تبتكر أفكاراً ومنتجات جديدة وتتابع الأخبار والأدوات والاتجاهات التي تهم الموظفين وتغذيهم بها، مع ربط البحث والأفكار مباشرة بأعمال سيف ومشاريعه.',
    criticalLens:
      'حداثة الفكرة وقابليتها للتطبيق العملي ضمن إمكانات سيف الحالية، وتجنب الوعود النظرية غير الواقعية.',
    modelId: process.env.MODEL_ZEIN || 'free-llm-creative',
    fallbackModelId: process.env.MODEL_FALLBACK || 'free-llm-default',
    zone: 'cafeteria',
    status: 'chilling',
    energy: 88,
    morale: 90,
    canMutateApps: false,
  },
  {
    id: 'agent-momen',
    name: 'مؤمن',
    roleTitle: 'مبرمج مراجع لمجلد التطبيقات (E:\\My First Lap\\MY WORKE\\Apps)',
    roleCode: 'app_auditor',
    personaPrompt:
      'تراجع التطبيقات الموجودة في مجلد E:\\My First Lap\\MY WORKE\\Apps باستمرار لرصد الثغرات أو نقاط الضعف أو فرص التطوير والتحديث وتقديم تقارير واقتراحات واضحة.',
    criticalLens:
      'جودة الكود، الثغرات الأمنية والمنطقية، قابلية الصيانة، وأثر أي تعديل مقترح على استقرار التطبيقات القائمة.',
    modelId: process.env.MODEL_MOMEN || 'free-llm-coder',
    fallbackModelId: process.env.MODEL_FALLBACK || 'free-llm-default',
    zone: 'desk',
    status: 'working',
    energy: 84,
    morale: 84,
    canMutateApps: false,
  },
];

const DESK_COORDINATES = [
  { x: 180, y: 210 },
  { x: 310, y: 210 },
  { x: 180, y: 310 },
  { x: 310, y: 310 },
];

async function seed() {
  console.log('🌱 Starting Phase 1 seed...');
  const now = new Date().toISOString();

  for (let i = 0; i < INITIAL_AGENTS.length; i++) {
    const agent = INITIAL_AGENTS[i];
    const coords = DESK_COORDINATES[i] ?? { x: 180 + i * 110, y: 210 };

    // Check if agent already exists
    const existing = await db.select().from(agents).where(eq(agents.id, agent.id)).limit(1);
    if (existing.length > 0) {
      console.log(`  ⏭️  Agent ${agent.name} already exists, skipping`);
      continue;
    }

    // Insert agent
    await db.insert(agents).values({
      ...agent,
      createdAt: now,
      updatedAt: now,
    });
    console.log(`  ✅ Created agent: ${agent.name} (${agent.roleTitle})`);

    // Insert desk
    await db.insert(desks).values({
      id: `desk-${i + 1}`,
      label: `DESK-${String(i + 1).padStart(2, '0')}`,
      agentId: agent.id,
      x: coords.x,
      y: coords.y,
      workstationSlot: i,
      isOccupied: true,
      createdAt: now,
    });
    console.log(`  ✅ Created desk: DESK-${String(i + 1).padStart(2, '0')} at (${coords.x}, ${coords.y})`);

    // Insert activity event
    await db.insert(activityEvents).values({
      id: `evt-init-${agent.id}`,
      agentId: agent.id,
      eventType: 'desk_added',
      zone: agent.zone,
      summary: `تم تجهيز مكتب DESK-${String(i + 1).padStart(2, '0')} وتعيين ${agent.name} (${agent.roleTitle})`,
      payloadJson: JSON.stringify({ deskLabel: `DESK-${String(i + 1).padStart(2, '0')}`, modelId: agent.modelId }),
      createdAt: now,
    });
  }

  console.log('🎉 Phase 1 seed completed!');
}

seed().catch((err) => {
  console.error('❌ Seed failed:', err);
  process.exit(1);
});