/**
 * score-report.ts — น้องแจ้งคะแนนสอบจริงหลังประกาศผล (Aj 2026-12-29)
 * แก้คำถาม/คะแนนเต็ม = แก้ไฟล์นี้ไฟล์เดียว
 *
 * เป้าหมาย: Aj เอาไปทำ info แนวโน้มคะแนน — ภาค ข + ภาค ค + ลำดับที่ขึ้นบัญชี
 * เทียบกับพื้นหลังของน้อง (จบตรงสาย ประสบการณ์ งานปัจจุบัน ฯลฯ)
 * คอร์สที่น้องเรียนกับพี่อ้อม ระบบบันทึกจาก userCourses เอง ไม่ต้องถาม
 *
 * เก็บที่ scoreReports/{field}_{uid} — แก้ทีหลังได้ (เขียนทับเอกสารเดิม)
 */
import type { ExamFieldKey } from "./exam-fields";

export type ScoreField = Extract<ExamFieldKey, "moph" | "dcd">;
export const SCORE_FIELDS: ScoreField[] = ["moph", "dcd"];

/** คะแนนเต็มแต่ละภาคตามประกาศรับสมัคร — ใช้ตรวจตัวเลขที่น้องกรอก + โชว์ "เต็ม X" */
export const SCORE_MAX: Record<ScoreField, { partB: number; partC: number }> = {
  moph: { partB: 100, partC: 100 },
  dcd:  { partB: 100, partC: 100 },
};

/** เปิดรับแจ้งคะแนนสนามไหนบ้าง (การ์ดชวนแจ้งโผล่เฉพาะสนามที่เปิด) */
export const SCORE_REPORT_OPEN: Record<ScoreField, boolean> = {
  moph: true,
  dcd:  true,
};

export type FinalResult = "listed" | "not_listed";

export interface ScoreQuestion {
  id:      string;
  title:   string;
  sub?:    string;
  multi?:  boolean;
  max?:    number;
  /** ถามเฉพาะเมื่อคำตอบอื่นเข้าเงื่อนไข (ไม่เข้า = ไม่ถาม ไม่บังคับ) */
  showIf?: (a: ScoreAnswers) => boolean;
  choices: { value: string; label: string }[];
}

export type ScoreAnswers = Record<string, string | string[]>;

export const SCORE_QUESTIONS: ScoreQuestion[] = [
  {
    id: "degreeMatch",
    title: "วุฒิที่ใช้สมัคร จบตรงสายไหม",
    sub: "ตรงสาย = สาธารณสุขศาสตร์ หรือสาขาที่ประกาศรับสมัครกำหนด",
    choices: [
      { value: "match",    label: "จบตรงสาย" },
      { value: "nomatch",  label: "ไม่ตรงสาย" },
    ],
  },
  {
    id: "degreeLevel",
    title: "วุฒิสูงสุดตอนนี้",
    choices: [
      { value: "bachelor", label: "ปริญญาตรี" },
      { value: "master",   label: "ปริญญาโทขึ้นไป" },
    ],
  },
  {
    id: "gradYears",
    title: "จบปริญญาตรีมาแล้วกี่ปี",
    choices: [
      { value: "lt1", label: "ยังไม่ถึง 1 ปี" },
      { value: "1-3", label: "1–3 ปี" },
      { value: "4-6", label: "4–6 ปี" },
      { value: "gt6", label: "มากกว่า 6 ปี" },
    ],
  },
  {
    id: "gpa",
    title: "เกรดเฉลี่ยตอนจบ",
    choices: [
      { value: "lt250",   label: "ต่ำกว่า 2.50" },
      { value: "250-299", label: "2.50–2.99" },
      { value: "300-349", label: "3.00–3.49" },
      { value: "350+",    label: "3.50 ขึ้นไป" },
      { value: "na",      label: "ไม่ขอระบุ" },
    ],
  },
  {
    id: "expMatch",
    title: "ประสบการณ์ทำงาน",
    choices: [
      { value: "match",   label: "มีประสบการณ์ตรงสาย" },
      { value: "nomatch", label: "มีประสบการณ์ แต่ไม่ตรงสาย" },
      { value: "none",    label: "ยังไม่มีประสบการณ์ทำงาน" },
    ],
  },
  {
    id: "expYears",
    title: "ทำงานมาแล้วกี่ปี",
    showIf: (a) => a.expMatch === "match" || a.expMatch === "nomatch",
    choices: [
      { value: "lt1", label: "ไม่ถึง 1 ปี" },
      { value: "1-3", label: "1–3 ปี" },
      { value: "4-6", label: "4–6 ปี" },
      { value: "gt6", label: "มากกว่า 6 ปี" },
    ],
  },
  {
    id: "job",
    title: "ตอนนี้ทำงานอะไรอยู่",
    choices: [
      { value: "health",   label: "ลูกจ้าง พกส. หรือพนักงานราชการ ในหน่วยงานสาธารณสุข" },
      { value: "gov",      label: "รับราชการตำแหน่งอื่นอยู่แล้ว" },
      { value: "other",    label: "งานเอกชน หรืองานอื่นนอกสายสาธารณสุข" },
      { value: "fulltime", label: "ยังไม่ได้ทำงาน เตรียมสอบเต็มเวลา" },
    ],
  },
  {
    id: "attempts",
    title: "สอบตำแหน่งนี้มาแล้วกี่ครั้ง (นับรวมรอบนี้)",
    choices: [
      { value: "1",  label: "ครั้งแรก" },
      { value: "2",  label: "ครั้งที่ 2" },
      { value: "3+", label: "ครั้งที่ 3 ขึ้นไป" },
    ],
  },
  {
    id: "prepTime",
    title: "เตรียมตัวสอบรอบนี้นานแค่ไหน",
    choices: [
      { value: "lt1", label: "น้อยกว่า 1 เดือน" },
      { value: "1-3", label: "1–3 เดือน" },
      { value: "3-6", label: "3–6 เดือน" },
      { value: "gt6", label: "มากกว่า 6 เดือน" },
    ],
  },
  {
    id: "aids",
    title: "อะไรช่วยน้องได้มากที่สุด (เลือกได้ 3 ข้อ)",
    sub: "พี่อ้อมจะเอาไปปรับคอร์สรอบหน้า",
    multi: true, max: 3,
    choices: [
      { value: "video",    label: "คลิปติวในคอร์ส" },
      { value: "bank",     label: "คลังข้อสอบ" },
      { value: "mock",     label: "Mock Exam" },
      { value: "sheet",    label: "ชีท คู่มือ" },
      { value: "partc",    label: "ห้องซ้อมสัมภาษณ์ภาค ค" },
      { value: "group",    label: "กลุ่ม LINE ติว" },
      { value: "self",     label: "อ่านเองจากแหล่งอื่น" },
      { value: "elsewhere",label: "ติวกับที่อื่น" },
    ],
  },
];

/** คำถามที่ต้องตอบ ณ ตอนนี้ (ตัดข้อที่ showIf ไม่เข้า) */
export function activeQuestions(a: ScoreAnswers): ScoreQuestion[] {
  return SCORE_QUESTIONS.filter((q) => !q.showIf || q.showIf(a));
}

/** ล้างคำตอบของข้อที่ไม่ได้ถามแล้ว (เช่น เปลี่ยนเป็น "ยังไม่มีประสบการณ์" → ลบจำนวนปี) */
export function pruneAnswers(a: ScoreAnswers): ScoreAnswers {
  const keep = new Set(activeQuestions(a).map((q) => q.id));
  return Object.fromEntries(Object.entries(a).filter(([k]) => keep.has(k)));
}

export function answersComplete(a: ScoreAnswers): boolean {
  return activeQuestions(a).every((q) => {
    const v = a[q.id];
    return Array.isArray(v) ? v.length > 0 : typeof v === "string" && v !== "";
  });
}

/** อ่านตัวเลขคะแนนที่น้องพิมพ์ ("72.5", "72,5", " 80 ") — null = ไม่ใช่ตัวเลขที่ใช้ได้ */
export function parseScore(raw: string, max: number): number | null {
  const s = raw.trim().replace(",", ".");
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(s)) return null;
  const n = Number(s);
  return n >= 0 && n <= max ? n : null;
}

export function parseRank(raw: string): number | null {
  const s = raw.trim();
  if (!/^\d{1,5}$/.test(s)) return null;
  const n = Number(s);
  return n >= 1 ? n : null;
}

export interface ScoreReport {
  uid:         string;
  email:       string;
  displayName: string;
  field:       ScoreField;
  partB:       number;
  partC:       number;
  total:       number;
  result:      FinalResult;
  rank:        number | null;
  /** จำนวนคนขึ้นบัญชีทั้งหมดในบัญชีเดียวกัน (ถ้าน้องรู้) — ไว้คิดว่าอยู่ช่วงบนหรือล่าง */
  listSize:    number | null;
  /** จังหวัด/หน่วยที่เลือกสอบ (พิมพ์เอง ไม่บังคับ) */
  unit:        string;
  answers:     ScoreAnswers;
  /** courseId ที่ถืออยู่ตอนแจ้ง (ตัวเล็ก) — แยกกลุ่มเรียนคอร์สหลัก/เฉพาะภาค ค/ไม่ได้เรียน */
  courses:     string[];
  consent:     true;
}

export function scoreDocId(field: ScoreField, uid: string): string {
  return `${field}_${uid}`;
}

/** กลุ่มผู้เรียนของสนามนั้น จาก courseId ที่ถือ */
export type LearnerGroup = "main" | "partc" | "none";
export function learnerGroup(field: ScoreField, courses: string[]): LearnerGroup {
  const cs = courses.map((c) => c.toLowerCase());
  const main = field === "dcd"
    ? cs.some((c) => c.startsWith("dcd-"))
    : cs.some((c) => !c.startsWith("dcd-") && !c.startsWith("partc-") && !c.startsWith("local-"));
  if (main) return "main";
  const partc = cs.some((c) => c.startsWith("partc-duo") || c.startsWith(`partc-${field}`));
  return partc ? "partc" : "none";
}

export const LEARNER_GROUP_LABEL: Record<LearnerGroup, string> = {
  main:  "เรียนคอร์สหลักกับพี่อ้อม",
  partc: "ซื้อเฉพาะห้องซ้อมภาค ค",
  none:  "ไม่ได้ซื้อคอร์ส",
};
