import { db } from '../src/db';
import { agents, desks, activityEvents, discussions, discussionMessages } from '../src/db/schema';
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
    modelId: process.env.MODEL_NOUR || 'auto',
    fallbackModelId: process.env.MODEL_FALLBACK || 'auto',
    zone: 'desk',
    status: 'working',
    energy: 90,
    morale: 92,
    canMutateApps: false,
    color: '#38bdf8',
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
    modelId: process.env.MODEL_KHALIFA || 'auto',
    fallbackModelId: process.env.MODEL_FALLBACK || 'auto',
    zone: 'desk',
    status: 'working',
    energy: 86,
    morale: 85,
    canMutateApps: false,
    color: '#f472b6',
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
    modelId: process.env.MODEL_ZEIN || 'auto',
    fallbackModelId: process.env.MODEL_FALLBACK || 'auto',
    zone: 'cafeteria',
    status: 'chilling',
    energy: 88,
    morale: 90,
    canMutateApps: false,
    color: '#22c55e',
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
    modelId: process.env.MODEL_MOMEN || 'auto',
    fallbackModelId: process.env.MODEL_FALLBACK || 'auto',
    zone: 'lazy_room',
    status: 'chilling',
    energy: 84,
    morale: 84,
    canMutateApps: false,
    color: '#f97316',
  },
];

// System user for chat messages
const SYSTEM_USER = {
  id: 'saif-user',
  name: 'سيف السلطان',
  roleTitle: 'المالك',
  roleCode: 'owner',
  personaPrompt: 'المالك والمدير التنفيذي لفريق MY TEAM.',
  criticalLens: 'القرارات الاستراتيجية وأولويات العمل.',
  modelId: 'auto',
  fallbackModelId: 'auto',
  zone: 'desk',
  status: 'working',
  energy: 100,
  morale: 100,
  canMutateApps: true,
  color: '#eab308',
};

const DESK_COORDINATES = [
  { x: 180, y: 210 },
  { x: 310, y: 210 },
  { x: 180, y: 310 },
  { x: 310, y: 310 },
];

async function fixDatabase() {
  console.log('🔧 Starting database fix...');
  const now = new Date().toISOString();

  // 1. Delete all existing data (in correct order due to FK constraints)
  console.log('🗑️  Cleaning existing data...');
  await db.delete(discussionMessages);
  await db.delete(discussions);
  await db.delete(activityEvents);
  await db.delete(desks);
  await db.delete(agents);

  // 2. Insert system user first
  console.log('  ✅ Creating system user: سيف السلطان');
  await db.insert(agents).values({
    ...SYSTEM_USER,
    createdAt: now,
    updatedAt: now,
  });

  // 3. Insert agents
  for (let i = 0; i < INITIAL_AGENTS.length; i++) {
    const agent = INITIAL_AGENTS[i];
    const coords = DESK_COORDINATES[i] ?? { x: 180 + i * 110, y: 210 };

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
      isOccupied: true,
      createdAt: now,
    });
    console.log(`  ✅ Created desk: DESK-${String(i + 1).padStart(2, '0')} at (${coords.x}, ${coords.y})`);
  }

  console.log('🎉 Database fix completed!');
}

fixDatabase().catch((err) => {
  console.error('❌ Fix failed:', err);
  process.exit(1);
});