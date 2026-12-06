/**
 * pricing.ts — ราคากลางทั้งแอป (Aj ยืนยัน 2026-07-11)
 * แก้ราคา = แก้ที่นี่ที่เดียว
 */

export const PRICING = {
  // ชื่อ/จุดขายให้ตรงหน้าโปสเตอร์ขายของ Aj (2026-07-29)
  app: {
    price:     299,
    compareAt: 399,          // ป้ายขีดฆ่า
    name:      "App Only",
    tagline:   "สำหรับคนมีพื้นฐานแล้ว ต้องการฝึกข้อสอบ",
    period:    "ใช้ได้ 12 เดือน",
  },
  review: {
    price:   499,
    name:    "ติวเข้ม 14 วัน",
    tagline: "สำหรับคนมีพื้นฐานมาบ้าง ต้องการทบทวนให้ทันสอบ",
    period:  "ใช้ได้ 12 เดือน",
  },
  /** คอร์สเต็ม สป.สธ. — โปรเตรียมพร้อมรอบหน้า (Aj 2026-12-06)
   *  ราคาเต็ม 699 · สมัครภายในปี 2569 (ถึง 31 ธ.ค. 69 เวลาไทย) เหลือ 499 แล้วกลับ 699 เอง
   *  ราคาจริงใช้ fullCurrentPrice() เสมอ (หน้าเว็บ + server ตรงกัน) */
  full: {
    price:   699,
    promoPrice: 499,
    promoLabel: "สมัครภายในปี 2569",
    promoEndsAt: "2027-01-01T00:00:00+07:00",
    name:    "คอร์สเต็ม",
    tagline: "สำหรับคนอยากได้ครบ และถามพี่อ้อมได้ตลอด",
    period:  "ใช้ได้ 12 เดือน",
  },
  /**
   * สนามกรมควบคุมโรค 2569 — คนละสนามกับ สป.สธ. ซื้อแยก (Aj ยืนยันราคา 2026-08-16)
   * ราคาเต็ม 699 · โปรเปิดตัว 499 ถึง 31 ส.ค. · โค้ดแบบประเมิน −100 → เหลือ 399
   * ไทม์ไลน์ทางการ: รับสมัคร 17 ส.ค. – 4 ก.ย. · สอบข้อเขียน 20 ก.ย. 69
   */
  dcd: {
    price:       699,
    launchPrice: 499,
    launchUntil: "2026-08-31",   // ป้ายที่สื่อสาร ("ถึง 31 ส.ค.") — เส้นตายจริงดู launchEndsAt
    /** เส้นตายจริงแบบเป๊ะเวลา (Aj 2026-09-01: ต่อโปรถึงเช้า 08:30 ค่อยขึ้น 699) */
    launchEndsAt: "2026-09-01T08:30:00+07:00",
    /** โปรรอบใหม่ (Aj 2026-12-06): สมัครภายในปี 2569 เหลือ 499 · ตั้งแต่เที่ยงคืน 1 ม.ค. 70 เวลาไทยเป็น 699 */
    promoPrice:  499,
    promoLabel:  "สมัครภายในปี 2569",
    promoEndsAt: "2027-01-01T00:00:00+07:00",
    name:        "ติวเข้มกรมควบคุมโรค",
    tagline:     "นักวิชาการสาธารณสุข กรมควบคุมโรค — วันสอบรอประกาศ",
    period:      "ใช้ได้ 12 เดือน",
  },
  /** App Only ของสนาม คร. (Aj 2026-08-27): ฝึกข้อสอบในแอปอย่างเดียว
   *  ไม่มีคลิปติว / กลุ่ม LINE / เอกสาร — อัปเกรดเป็นติวเข้มจ่ายส่วนต่างจริง */
  dcdApp: {
    price:   299,
    name:    "App Only กรมควบคุมโรค",
    tagline: "สำหรับคนต้องการฝึกข้อสอบสนาม คร. ด้วยตัวเอง",
    period:  "ใช้ได้ 12 เดือน",
  },
  /** เมนูซ้อมภาค ค แยกขาย (Aj 2026-10-17): ห้องซ้อมสัมภาษณ์อย่างเดียว
   *  ไม่มีคลิปสอน/ข้อสอบ/เอกสาร/กลุ่ม LINE — สมาชิกคอร์สหลักใช้เมนูนี้ฟรีอยู่แล้ว
   *  ราคาเดียวไม่มีโปรเปิดตัว · แพ็กคู่ 199 คือตัวจูงใจ (ซื้อ 2 สนามถูกกว่าซื้อแยก 119 บาท) */
  partc: {
    price:    159,
    duoPrice: 199,
    /** ซื้อสนามเดียวไปแล้ว อยากได้อีกสนาม = จ่ายส่วนต่างถึงแพ็กคู่ (199−159) */
    upPrice:  40,
    name:     "ซ้อมสัมภาษณ์ภาค ค",
    tagline:  "คลังคำถาม + กรรมการอวตาร์ + ห้องจำลอง 5 นาที + ห้องกดดัน",
    period:   "ใช้ได้ 12 เดือน",
  },
  /** สนาม อปท. — จ่ายเองในแอปได้แล้ว (Aj 2026-11-28 เลิกขายผ่านแชทอย่างเดียว)
   *  ราคาเต็ม 699 · สมัครภายในปี 2569 (ถึง 31 ธ.ค. 69 เวลาไทย) เหลือ 499 แล้วกลับ 699 เอง
   *  ได้สิทธิ์ local-2569 ตัวเดียวกับโค้ดที่แจกทางแชท (โค้ดเดิมยังใช้ได้ที่ /activate) */
  local: {
    price:      699,
    promoPrice: 499,
    promoLabel: "สมัครภายในปี 2569",
    /** เส้นตายจริง — ตั้งแต่เที่ยงคืน 1 ม.ค. 70 เวลาไทยเป็น 699 */
    promoEndsAt: "2027-01-01T00:00:00+07:00",
    name:       "คอร์สเตรียมสอบ อปท.",
    tagline:    "สายงานสาธารณสุขและสิ่งแวดล้อม องค์กรปกครองส่วนท้องถิ่น",
    period:     "ใช้ได้ 12 เดือน",
  },
  upgradePrice: 400,          // App → คอร์สเต็ม จ่ายส่วนต่าง
  upToReviewPrice: 200,       // App → แพ็กติวทบทวน จ่ายส่วนต่าง
  reviewToFullPrice: 200,     // แพ็กติวทบทวน → คอร์สเต็ม จ่ายส่วนต่าง
} as const;

/**
 * ราคาคอร์ส คร. ณ ตอนนี้ — โปรเปิดตัวถึงสิ้นวัน 31 ส.ค. (เวลาไทย) แล้วกลับราคาเต็มเอง
 * ใช้ทั้งฝั่งแสดงผลและฝั่ง server ตอนสร้างออเดอร์ (แหล่งเดียว ราคาไม่มีทางไม่ตรงกัน)
 */
export function dcdCurrentPrice(now: Date = new Date()): { amount: number; isLaunch: boolean; isPromo: boolean } {
  // เทียบเวลาจริง (มี timezone ในสตริง) — เดิมเทียบแค่วันที่ ทำให้ตัดโปรตอนเที่ยงคืน
  // ทั้งที่ Aj ต้องการตัดตอนเช้า (เคส 1 ก.ย. 69: QR ขึ้น 699 ก่อนเวลา)
  const t = now.getTime();
  const isLaunch = t < new Date(PRICING.dcd.launchEndsAt).getTime();
  // โปร "สมัครภายในปี 2569" — ไม่ทับช่วงโปรเปิดตัว
  const isPromo = !isLaunch && t < new Date(PRICING.dcd.promoEndsAt).getTime();
  const amount = isLaunch ? PRICING.dcd.launchPrice : isPromo ? PRICING.dcd.promoPrice : PRICING.dcd.price;
  return { amount, isLaunch, isPromo };
}

/** ส่วนต่างอัปเกรด App Only คร. → ติวเข้ม คร. (ราคา ณ ตอนนั้น: โปร 499 = +200 · หลังโปร 699 = +400) */
export function dcdUpgradePrice(now: Date = new Date()): number {
  return dcdCurrentPrice(now).amount - PRICING.dcdApp.price;
}

/** ราคาคอร์ส อปท. ณ ตอนนี้ — โปร 499 ทั้งปี 2569 แล้วกลับ 699 เอง (ใช้ทั้งหน้าเว็บและ server) */
export function localCurrentPrice(now: Date = new Date()): { amount: number; isPromo: boolean } {
  const isPromo = now.getTime() < new Date(PRICING.local.promoEndsAt).getTime();
  return { amount: isPromo ? PRICING.local.promoPrice : PRICING.local.price, isPromo };
}

/** ราคาคอร์สเต็ม สป.สธ. ณ ตอนนี้ — โปร 499 ทั้งปี 2569 แล้วกลับ 699 เอง (ใช้ทั้งหน้าเว็บและ server) */
export function fullCurrentPrice(now: Date = new Date()): { amount: number; isPromo: boolean } {
  const isPromo = now.getTime() < new Date(PRICING.full.promoEndsAt).getTime();
  return { amount: isPromo ? PRICING.full.promoPrice : PRICING.full.price, isPromo };
}

/** ส่วนต่าง App Only → คอร์สเต็ม ณ ตอนนั้น (โปร 499 = +200 · หลังโปร 699 = +400)
 *  กันคนมี App จ่ายรวมแพงกว่าคนซื้อคอร์สเต็มใหม่ช่วงโปร */
export function fullUpgradePrice(now: Date = new Date()): number {
  return fullCurrentPrice(now).amount - PRICING.app.price;
}

/** ช่องทางติดต่อสั่งซื้อ — LINE OA ของ Aj */
export const CONTACT_URL = "https://line.me/R/ti/p/@481ccrkj";

/**
 * ทรัพยากรสำหรับสมาชิก "คอร์สเต็ม" (แสดงหลังซื้อ/อัปเกรด)
 * เว้นว่าง = ปุ่มไม่แสดง — ใส่ลิงก์จริงของ Aj แล้วจะโผล่อัตโนมัติ
 */
export const COURSE_RESOURCES = {
  lineOpenChat: "https://line.me/ti/g2/YrFWnValWt4n1raglN3PZ88YlOaiRa7l4HYFIw?utm_source=invitation&utm_medium=link_copy&utm_campaign=default",
  driveDocs:    "https://drive.google.com/drive/folders/1bVYpGvSQXr_KRpDnRlR4F8S2Zv19LlkL?usp=sharing",
  // ชีทประเด็นสำคัญของแพ็กติวเข้ม 14 วัน (โชว์ใน /final-review ให้ทั้ง 499 และคอร์สเต็ม)
  // โฟลเดอร์เดียว — Aj ทยอยอัปไฟล์เพิ่มตามวันติว (เริ่มวันที่ 1 เมื่อ 2026-07-31)
  reviewDocs:   "https://drive.google.com/drive/folders/15ytbYc0tYB0j_Z8_8V0UbbVXiGGh-nlY?usp=sharing",
  // "ชีททวนก่อนสอบ" (21 หัวข้อ 34 หน้า) — แจกสมาชิกทุกแพ็ก (299/499/699)
  // ⚠️ ต้องเป็นลิงก์แชร์ "เฉพาะไฟล์" ไม่ใช่ทั้งโฟลเดอร์ (กันแพ็ก 299 เห็นชีทรายวันของ 499)
  // ลิงก์เฉพาะไฟล์ (2026-08-12) — 21 หัวข้อ 34 หน้า
  preExamSheet: "https://drive.google.com/file/d/1-JlERZU8pkAeo0RhIvp9Mal-DmBKwzP6/view?usp=sharing",
};
