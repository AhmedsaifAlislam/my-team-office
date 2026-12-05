import { detectConflicts, extractOrdersHeuristic, parseOrderBlock, scoreOrder } from "../src/lib/pipeline/extract";

const demo = `بيانات تجريبية — طلبان (يمكن حذفها من الـ Inbox)
---
رقم البلاغ: CAS1234567890
الاسم: محمد أحمد
التليفون: 01012345678
العنوان: 15 شارع النصر، مدينة نصر، القاهرة
الجهاز: تكييف
الماركة: كاريير
الموديل: 53KHS
السيريال: 1234567890
العطل: التكييف لا يبرد وصوت عالي
الفني: أحمد
---
رقم البلاغ: CAS0987654321
الاسم: سارة علي
التليفون: 01198765432
العنوان: 8 شارع الجيش، المهندسين، الجيزة
الجهاز: ثلاجة
الماركة: توشيبا
الموديل: GR-70
العطل: لا تبرد نهائيًا`;

const orders = extractOrdersHeuristic(demo);
console.log(JSON.stringify(orders, null, 2));
for (const order of orders) {
  console.log("---");
  console.log("CAS:", order.erpOrderId);
  console.log("phone:", order.phone);
  console.log("score:", scoreOrder(order));
  console.log("conflicts:", await detectConflicts(order));
}

const phoneSample = `رقم البلاغ: CAS1234567890
الاسم: محمد أحمد - 01012345678
التليفون: 01198765432
الجهاز: تكييف كاريير
سيريال: 1234567890`;
const parsedPhone = parseOrderBlock(phoneSample);
console.log("---");
console.log("phone-only:", parsedPhone.phone, "name:", parsedPhone.customerName);
if (parsedPhone.phone !== "01198765432") throw new Error("FAIL: رقم الهاتف لم يُقرأ من سطر التليفون");
