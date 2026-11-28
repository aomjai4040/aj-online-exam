"use client";
/**
 * InterviewTabs — 3 แท็บของเมนู "ภาค ค สัมภาษณ์" (/interview)
 *   QuestionBank  คลังคำถาม + แนวทางตอบ (กางทีละข้อ) — มีป้าย ▶ ข้อที่มีคลิปอวตาร์
 *   PracticeMode  ซ้อมตอบ 2 โหมด (handoff Aj 2026-10-17):
 *                   เก็บข้อ = สุ่ม 5 ข้อ · จำลองห้อง = แนะนำตัว 1 นาที + สุ่ม 3 ข้อ นาฬิการวมเดินตลอด
 *                 ข้อที่มีคลิป: กด "เริ่มฟังคำถาม" ก่อน (มือถือบล็อก autoplay เสียง)
 *                 → คลิปจบนับเวลาตอบ 1 นาทีอัตโนมัติ เตือนเหลือ 15 วิ เกินเวลาไม่ตัดแต่โชว์
 *   Checklist     เช็คลิสต์เตรียมตัว (ติ๊กแล้วจำใน localStorage ต่อสนาม)
 *
 * โหมดทดลองฟรี (ยังไม่สมัคร/ยังไม่ login): เห็นคลังทั้งหมดแบบล็อก ซ้อมได้เฉพาะข้อ 🎁
 * จบแล้วเจอการ์ดชวนสมัคร — เนื้อหามาจาก src/lib/interview.ts · คลิปจาก lib/interview-clips.ts
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ExamFieldKey } from "@/lib/exam-fields";
import { EXAM_FIELDS } from "@/lib/exam-fields";
import { CONTACT_URL, PRICING } from "@/lib/pricing";
import { BRAND } from "@/lib/subjects";
import {
  INTERVIEW_CATS, catOf, questionsForField, pickPracticeSet,
  loadPracticeStats, recordPracticeRating, practiceProgress,
  ANSWER_PRINCIPLES, INTERVIEW_CHECKLIST, PRACTICE_CONFIG,
  PRESSURE_JABS, PRESSURE_CLIPS, clipVariantMeta, TUTOR_CLIPS, PART_C_MANUAL_URL,
  type InterviewCat, type InterviewQuestion, type PracticeRating,
} from "@/lib/interview";
import { fetchClipUrl, type InterviewClip } from "@/lib/interview-clips";
import { useAuth } from "@/lib/auth-context";
import CourseVideoPlayer from "@/components/CourseVideoPlayer";
import { doc, increment, serverTimestamp, setDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";

/** ของที่ทุกแท็บใช้ร่วม — หน้า /interview โหลดคลิปครั้งเดียวแล้วส่งลงมา */
export interface TabCtx {
  field: ExamFieldKey;
  isMember: boolean;
  /** ถือแพ็กซ้อมอีกสนามอยู่ — การ์ดชวนสมัครต้องชี้ไปอัป ฿40 ไม่ใช่ 159/199 */
  upgrade?: boolean;
  clips: Map<string, InterviewClip>;
  getToken: () => Promise<string | null>;
}

const playableClip = (c?: InterviewClip) =>
  Boolean(c && (c.videoPath || c.hasYt) && c.status === "published");

// ── คลิปหลายเวอร์ชันต่อข้อ (Aj 2026-10-17: ข้อแนะนำตัวอัดหลายแบบ
//    กันน้องซ้อมหลายรอบเจอคลิปเดิมทุกครั้ง) ──
// ตั้งชื่อไฟล์: SPS-C-001.mp4 = แบบแรก · SPS-C-001-v2.mp4 ถึง -v9 = แบบถัดไป
// (รูปแบบเก่า -2..-9 ก็ยังรับ) ทุกเวอร์ชันแชร์รหัสคำถามเดิม —
// ตัวสุ่มเลือกให้เอง ไม่ซ้ำแบบที่เพิ่งเจอ · เวอร์ชันที่มีบทพูดต่างจากข้อหลัก
// ใส่ข้อความ/เวลาตอบไว้ใน CLIP_VARIANT_META (lib/interview.ts)

/** คลิปตัวนี้ขึ้นสนามนี้ไหม — ไม่ติด tag = ขึ้นทุกสนามตามคำถาม (Aj 2026-10-18) */
const clipAllowsField = (c: InterviewClip, field: ExamFieldKey) =>
  !c.fields || c.fields.length === 0 || c.fields.includes(field);

/** ทุกเวอร์ชันที่เล่นได้ของข้อนี้ในสนามนี้ (freeOnly = เอาเฉพาะข้อ 🎁 สำหรับ guest) */
function clipVariants(
  clips: Map<string, InterviewClip>, code: string, field: ExamFieldKey, freeOnly = false,
): InterviewClip[] {
  const out: InterviewClip[] = [];
  const keep = (c?: InterviewClip) => {
    if (playableClip(c) && clipAllowsField(c!, field)
      && (!freeOnly || c!.isFreePreview)) out.push(c!);
  };
  keep(clips.get(code));
  for (let i = 2; i <= 9; i++) {
    keep(clips.get(`${code}-V${i}`)); // ชื่อไฟล์ -v2 → รหัสเก็บเป็นตัวใหญ่ V2
    keep(clips.get(`${code}-${i}`));
  }
  return out;
}

/** สุ่มเวอร์ชันมาเล่น — จำแบบล่าสุดไว้ใน localStorage กันสุ่มซ้ำติดกัน */
function pickClipVariant(
  clips: Map<string, InterviewClip>, code: string, field: ExamFieldKey, freeOnly = false,
): InterviewClip | undefined {
  const vs = clipVariants(clips, code, field, freeOnly);
  if (vs.length === 0) return undefined;
  if (vs.length === 1) return vs[0];
  const key = `interview-clip-last-${code}`;
  let last = "";
  try { last = localStorage.getItem(key) ?? ""; } catch {}
  const fresh = vs.filter((v) => v.code !== last);
  const from = fresh.length > 0 ? fresh : vs;
  const pick = from[Math.floor(Math.random() * from.length)];
  try { localStorage.setItem(key, pick.code); } catch {}
  return pick;
}

// ─── การ์ดชวนสมัคร (จบโหมดทดลองฟรี — handoff 2.6) ────────────────────────────

export function JoinCta({ field, upgrade = false }: {
  field: ExamFieldKey;
  /** มีแพ็กซ้อมอีกสนามอยู่แล้ว — ทางเดียวที่ถูกคืออัป ฿40 (ปุ่ม 159/199 จะโดน server ปฏิเสธ) */
  upgrade?: boolean;
}) {
  // ขายแพ็กซ้อมภาค ค แยก (สนามเดียว 159 · สองสนาม 199) — เขียนเป็นโน้ตจากพี่อ้อม
  // โทนเดียวกับกล่อง "พี่อ้อมแนะนำ" ไม่ใช่กล่องโปรโมชันจัดกลาง (Aj 2026-10-18)
  const meta = EXAM_FIELDS.find((f) => f.id === field);
  const partcHref = field === "dcd" ? "/checkout/partc-dcd" : "/checkout/partc-moph";
  if (upgrade) {
    return (
      <div className="rounded-2xl px-4 py-4"
        style={{ backgroundColor: "#FFFDF5", border: "1px solid #F3EAD3" }}>
        <p className="text-[12px] font-bold mb-2" style={{ color: "#92400E" }}>💬 จากพี่อ้อม</p>
        <p className="text-[13.5px] leading-relaxed text-gray-700 pl-2.5 mb-3.5"
          style={{ borderLeft: "2px solid #F3EAD3" }}>
          น้องมีห้องซ้อมของอีกสนามอยู่แล้ว เพิ่มสนาม {meta?.code ?? ""} เป็นแพ็กคู่
          จ่ายแค่ส่วนต่าง {PRICING.partc.upPrice} บาท แล้วสลับซ้อมได้ทั้งสองสนามเลยค่ะ
        </p>
        <a href="/checkout/partc-up"
          className="block w-full py-3 rounded-xl text-[14.5px] font-bold text-white text-center active:scale-[0.98] transition-transform"
          style={{ backgroundColor: BRAND.primary }}>
          เพิ่มสนาม {meta?.code ?? ""} — จ่ายเพิ่ม {PRICING.partc.upPrice} บาท
        </a>
      </div>
    );
  }
  return (
    <div className="rounded-2xl px-4 py-4"
      style={{ backgroundColor: "#FFFDF5", border: "1px solid #F3EAD3" }}>
      <p className="text-[12px] font-bold mb-2" style={{ color: "#92400E" }}>💬 จากพี่อ้อม</p>
      <p className="text-[13.5px] leading-relaxed text-gray-700 pl-2.5 mb-2"
        style={{ borderLeft: "2px solid #F3EAD3" }}>
        ซ้อมรอบแรกเป็นยังไงบ้างคะ พร้อมแค่ไหนแล้ว
        ห้องนี้พี่ตั้งใจทำให้เหมือนวันจริงที่สุด เพราะคนที่เคยซ้อมมาก่อนจะนิ่งกว่าเสมอ
      </p>
      <p className="text-[13.5px] leading-relaxed text-gray-700 pl-2.5 mb-3.5"
        style={{ borderLeft: "2px solid #F3EAD3" }}>
        ในเวอร์ชันเต็มพี่เตรียมไว้ให้หมดแล้วนะ คลังคำถามครบทุกหมวดพร้อมแนวตอบ
        คลิปกรรมการถามอีกหลายสิบข้อ ห้องจำลองที่ซ้อมกี่รอบก็ได้
        แล้วก็ห้องกดดันไว้ฝึกรับมือกรรมการสายจี้โดยเฉพาะ
      </p>
      <a href={partcHref}
        className="block w-full py-3 rounded-xl text-[14.5px] font-bold text-white text-center active:scale-[0.98] transition-transform"
        style={{ backgroundColor: BRAND.primary }}>
        สมัครซ้อมภาค ค {meta?.code ?? ""} 159 บาท
      </a>
      <a href="/checkout/partc-duo"
        className="block text-center text-[13px] font-semibold mt-2.5 underline"
        style={{ color: BRAND.primary }}>
        เตรียมสอบทั้ง สป.สธ. และ คร. เอาแพ็กคู่ 199 บาทคุ้มกว่าค่ะ
      </a>
      <a href={CONTACT_URL} target="_blank" rel="noopener noreferrer"
        className="block text-center text-[12.5px] mt-2 underline"
        style={{ color: "#07A94D" }}>
        ยังลังเลอยู่ ทักไลน์มาคุยกับพี่อ้อมก่อนได้นะคะ
      </a>
      <p className="text-[11.5px] mt-3 text-center" style={{ color: "#A8A8A6" }}>
        น้องที่เรียนคอร์สหลักกับพี่อ้อมอยู่แล้ว เมนูนี้ใช้ฟรีเลย แค่เข้าสู่ระบบค่ะ
      </p>
    </div>
  );
}

// ─── คลิปติวจากพี่อ้อม (ก่อนเข้าห้องซ้อม — Aj 2026-10-18) ─────────────────────
// ยังไม่มีคลิปเผยแพร่ของสนามนั้น = การ์ด "กำลังอัด อัปให้เร็ว ๆ นี้"
// คลิปติวยาว ใช้ controls ของเบราว์เซอร์ได้ (ต้องเลื่อนดูย้อนได้ ไม่เหมือนคลิปคำถาม)

export function TutorClips({ ctx, mode = "inline", onExpand }: {
  ctx: TabCtx;
  /** inline = อยู่แท็บคลิปติว · mini = อยู่แท็บอื่น (คลิปย่อเป็นจอเล็กลอย ฟังต่อได้ —
   *  น้องขอ 2026-11-03) · off = อยู่ห้องซ้อม (ปิดคลิปให้ เสียงจะได้ไม่ตีกัน)
   *  component นี้ mount ค้างเสมอ — ย่อ/ขยายด้วย CSS ล้วน player ไม่โหลดคลิปใหม่ */
  mode?: "inline" | "mini" | "off";
  onExpand?: () => void;
}) {
  const { field, isMember, clips, getToken } = ctx;
  const { user } = useAuth(); // ลายน้ำบน player YouTube (กันแคปแชร์)
  const [playingCode, setPlayingCode] = useState<string | null>(null);
  const [media, setMedia] = useState<{
    videoUrl?: string; posterUrl?: string; docUrl?: string; ytId?: string;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const panelRef = useRef<HTMLDivElement>(null);

  const close = useCallback(() => { setPlayingCode(null); setMedia(null); }, []);
  useEffect(() => { if (mode === "off") close(); }, [mode, close]);

  const slots = TUTOR_CLIPS.filter((t) => t.field === field);
  const avail = slots.filter((t) => playableClip(clips.get(t.code)));
  const playingTitle = slots.find((t) => t.code === playingCode)?.title ?? "";
  const mini = mode === "mini";

  async function open(code: string) {
    if (busy) return;
    setBusy(true); setErr(""); setPlayingCode(code); setMedia(null);
    const m = await fetchClipUrl(code, await getToken());
    setBusy(false);
    if (!m) { setErr("เปิดคลิปไม่สำเร็จ ลองใหม่อีกครั้งนะคะ"); return; }
    setMedia(m);
    // แผงกำลังเล่นอยู่เหนือรายการ EP — เลื่อนขึ้นไปให้เห็นเอง
    requestAnimationFrame(() =>
      panelRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }));
    // จดว่าใครเข้าเรียน EP ไหน — Aj ดูยอด+อีเมลรายตอนที่ /admin/interview-clips
    if (user) {
      setDoc(doc(db, "tutorViews", `${code}_${user.uid}`), {
        code,
        uid: user.uid,
        email: user.email ?? "",
        displayName: user.displayName ?? "",
        lastAt: serverTimestamp(),
        plays: increment(1),
      }, { merge: true }).catch(() => {});
    }
  }

  return (
    <>
    {/* แผงกำลังเล่น — อยู่นอกการ์ด (ตำแหน่ง React คงที่): แท็บอื่นการ์ดซ่อน
        แต่แผงนี้สลับเป็นจอเล็กลอยมุมขวาล่างแทน คลิปเล่นต่อไม่สะดุด */}
    {playingCode && media && (
      <div ref={panelRef}
        className={mini
          ? "fixed right-3 z-[60] w-[216px] rounded-xl overflow-hidden shadow-2xl bg-black"
          : "card-elev px-3 py-3 mb-4 relative"}
        style={mini ? { bottom: "calc(76px + env(safe-area-inset-bottom, 0px))" } : undefined}>
        {!mini && (
          <p className="text-[13px] font-bold text-gray-900 mb-2 pr-8">▶ {playingTitle}</p>
        )}
        <div className={mini ? "" : "rounded-xl overflow-hidden"}>
          {media.ytId ? (
            // EP แบบวางลิงก์ YouTube — ใช้ player คอร์สวิดีโอ (ลายน้ำ + ไม่มีปุ่มดูบน YouTube)
            <CourseVideoPlayer ytId={media.ytId} userLabel={user?.email ?? ""}
              hasNext={false} onNext={() => {}} />
          ) : media.videoUrl ? (
            <video controls playsInline autoPlay preload="metadata"
              poster={media.posterUrl} src={media.videoUrl}
              className="w-full bg-black"
              style={mini ? undefined : { maxHeight: "60vh" }} />
          ) : null}
        </div>
        {/* ปุ่มบนจอเล็ก: ขยายกลับแท็บคลิปติว / ปิดคลิป */}
        {mini && (
          <div className="absolute top-1 left-1 right-1 z-40 flex justify-between">
            <button type="button" onClick={onExpand} aria-label="ขยายคลิป"
              className="w-7 h-7 rounded-full text-white text-[13px] leading-none"
              style={{ backgroundColor: "rgba(0,0,0,0.6)" }}>⤢</button>
            <button type="button" onClick={close} aria-label="ปิดคลิป"
              className="w-7 h-7 rounded-full text-white text-[13px] leading-none"
              style={{ backgroundColor: "rgba(0,0,0,0.6)" }}>✕</button>
          </div>
        )}
        {!mini && (
          <button type="button" onClick={close} aria-label="ปิดคลิป"
            className="absolute top-2 right-2.5 w-7 h-7 rounded-full text-[13px] leading-none"
            style={{ backgroundColor: "#F4F4F2", color: "#7A7A78" }}>✕</button>
        )}
        {/* เอกสารประกอบใต้คลิป — EP ไหนมีไฟล์ .pdf ของตัวเองใช้ไฟล์นั้น
            ไม่มีก็เปิดคู่มือติวฉบับเต็มแทน (เฉพาะมุมมอง สป.สธ. — คู่มือเป็นของสนามนั้น) */}
        {!mini && (media.docUrl || field === "moph") && (
          <a href={media.docUrl ?? PART_C_MANUAL_URL} target="_blank" rel="noopener noreferrer"
            className="block w-full text-center py-2.5 mt-2 rounded-xl text-[13.5px] font-bold"
            style={{ border: `1.5px solid ${BRAND.primary}`, color: BRAND.primary }}>
            {media.docUrl ? "📄 โหลดเอกสารประกอบ EP นี้" : "📄 เปิดคู่มือประกอบ EP นี้"}
          </a>
        )}
        {!mini && (
          <p className="text-[11px] mt-1.5" style={{ color: "#A8A8A6" }}>
            สลับไปแท็บอื่นได้เลยนะคะ คลิปจะย่อเป็นจอเล็กเล่นต่อให้เอง
          </p>
        )}
      </div>
    )}

    <div className={mode === "inline" ? "card-elev px-4 py-4 mb-4" : "hidden"}>
      <div className="flex items-center gap-2.5 mb-1">
        <div className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 text-[17px]"
          style={{ background: "linear-gradient(135deg, #10857A, #0B6E65)" }}>
          🎬
        </div>
        <div className="min-w-0">
          <p className="text-[15px] font-bold text-gray-900">คลิปติวจากพี่อ้อม</p>
          <p className="text-[12px]" style={{ color: "#A8A8A6" }}>
            ซีรีส์ติวภาค ค 9 EP พร้อมเอกสารประกอบ — ดูก่อนเข้าห้องซ้อม จะตอบเป็นระบบขึ้นเยอะ
          </p>
        </div>
      </div>

      {/* คู่มือติวฉบับเต็ม — เป็นคู่มือ "สป.สธ. 69" โชว์เฉพาะสมาชิกฝั่ง สป.สธ. ในมุมมอง สป.สธ.
          (บั๊กเดิม: เช็คแค่ isMember → น้อง คร. เห็นคู่มือ สป.สธ. ทั้งที่ไม่ได้สมัคร — Aj 2026-11-09) */}
      {isMember && field === "moph" && (
        <a href={PART_C_MANUAL_URL} target="_blank" rel="noopener noreferrer"
          className="block w-full text-center py-3 mt-2.5 rounded-xl text-[14px] font-bold text-white active:scale-[0.98] transition-transform"
          style={{ backgroundColor: BRAND.primary }}>
          📘 เปิดคู่มือติวภาค ค ฉบับเต็ม
        </a>
      )}

      {avail.length === 0 ? (
        // ยังไม่มีคลิป — บอกน้องตรง ๆ ว่ากำลังมา (Aj สั่ง 2026-10-18)
        <div className="rounded-xl px-3.5 py-3 mt-2.5"
          style={{ backgroundColor: "#FFFDF5", border: "1px dashed #E8D9B5" }}>
          <p className="text-[13px] leading-relaxed" style={{ color: "#92400E" }}>
            พี่อ้อมกำลังทยอยอัดซีรีส์ติว 9 EP อยู่ค่ะ อัปให้เร็ว ๆ นี้ —
            ระหว่างนี้เข้าห้องซ้อมได้เลย ไม่ต้องรอ
          </p>
        </div>
      ) : (
        <div className="mt-2.5 space-y-2">
          {avail.map((t) => {
            const c = clips.get(t.code)!;
            const active = playingCode === t.code;
            return (
              <div key={t.code}>
                <button type="button" onClick={() => (isMember ? open(t.code) : undefined)}
                  className="w-full text-left rounded-xl px-3.5 py-3 flex items-center gap-3 active:scale-[0.99] transition-transform"
                  style={{
                    backgroundColor: active ? "#EBF5F3" : "#FAFAF8",
                    border: `1.5px solid ${active ? BRAND.primary : "#EBEBEA"}`,
                    opacity: isMember ? 1 : 0.75,
                  }}>
                  <span className="text-[16px] flex-shrink-0">{isMember ? "▶" : "🔒"}</span>
                  <span className="flex-1 min-w-0">
                    <span className="block text-[13.5px] font-semibold text-gray-900 leading-snug">{t.title}</span>
                    {c.durationSec ? (
                      <span className="text-[11.5px]" style={{ color: "#A8A8A6" }}>
                        {Math.ceil(c.durationSec / 60)} นาที
                      </span>
                    ) : null}
                  </span>
                </button>
                {active && busy && (
                  <p className="text-[12px] text-center py-2" style={{ color: "#A8A8A6" }}>กำลังเปิดคลิป…</p>
                )}
                {active && err && (
                  <p className="text-[12px] text-center py-2" style={{ color: "#DC2626" }}>{err}</p>
                )}
              </div>
            );
          })}
          {!isMember && (
            <p className="text-[11.5px]" style={{ color: "#A8A8A6" }}>
              คลิปติวเปิดให้สมาชิกค่ะ — ปลดล็อกแพ็กซ้อมภาค ค แล้วดูได้ทันที
            </p>
          )}
        </div>
      )}
    </div>
    </>
  );
}

// ─── กล่องแนวทางตอบ ──────────────────────────────────────────────────────────

function HintBox({ hints, title }: { hints: string[]; title: string }) {
  // โทนโน้ตพี่อ้อมเขียนถึงน้อง — ไม่ใช้ ✓/ลูกศร ให้อ่านเหมือนคำแนะนำ ไม่ใช่แผนผัง
  return (
    <div className="rounded-xl px-3.5 py-3"
      style={{ backgroundColor: "#FFFDF5", border: "1px solid #F3EAD3" }}>
      <p className="text-[12px] font-bold mb-2" style={{ color: "#92400E" }}>💬 {title}</p>
      <div className="space-y-2">
        {hints.map((h, i) => (
          <p key={i} className="text-[13px] leading-relaxed text-gray-700 pl-2.5"
            style={{ borderLeft: "2px solid #F3EAD3" }}>
            {h}
          </p>
        ))}
      </div>
    </div>
  );
}

// ─── คลังคำถาม ────────────────────────────────────────────────────────────────

export function QuestionBank({ ctx }: { ctx: TabCtx }) {
  const { field, isMember, clips } = ctx;
  const [openIds, setOpenIds] = useState<Set<string>>(new Set());
  const [showPrinciples, setShowPrinciples] = useState(false);
  const questions = useMemo(() => questionsForField(field), [field]);
  // guest เห็นเฉพาะข้อ 🎁 ทดลองฟรี — ตัวคำถามทั้งคลัง+แนวตอบ+หลักการตอบ
  // เป็นของสมาชิก ไม่เปิดให้อ่านก่อนซื้อ (Aj 2026-10-18)
  const visible = useMemo(() => isMember
    ? questions
    : questions.filter((q) => clipVariants(clips, q.code, field, true).length > 0),
  [isMember, questions, clips, field]);
  const lockedCount = questions.length - visible.length;

  const toggle = (id: string) =>
    setOpenIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });

  return (
    <div>
      {/* หลักการตอบ — กล่องเดียวกางได้ (เฉพาะสมาชิก) */}
      {isMember && (
      <button type="button" onClick={() => setShowPrinciples((v) => !v)}
        className="card-elev w-full px-4 py-3.5 mb-4 text-left active:scale-[0.99]">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0"
            style={{ background: "linear-gradient(135deg, #FBBF24, #F59E0B)" }}>
            <svg viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="1.75"
              strokeLinecap="round" strokeLinejoin="round" className="w-5 h-5">
              <circle cx="12" cy="12" r="10" />
              <path d="M9.09 9a3 3 0 015.83 1c0 2-3 3-3 3" />
              <line x1="12" y1="17" x2="12.01" y2="17" />
            </svg>
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-[15px] font-bold text-gray-900">หลักการตอบสัมภาษณ์ อ่านก่อนซ้อม</p>
            <p className="text-[12px] text-gray-500 mt-0.5">โครงคำตอบ · สิ่งที่กรรมการดู · ข้อห้าม</p>
          </div>
          <svg viewBox="0 0 24 24" fill="none" stroke="#A8A8A6" strokeWidth="2"
            strokeLinecap="round" strokeLinejoin="round"
            className={`w-4 h-4 flex-shrink-0 transition-transform ${showPrinciples ? "rotate-90" : ""}`}>
            <polyline points="9 18 15 12 9 6" />
          </svg>
        </div>
        {showPrinciples && (
          <div className="mt-3 pt-3 space-y-3" style={{ borderTop: "1px solid #F0F0EE" }}>
            {ANSWER_PRINCIPLES.map((p) => (
              <div key={p.title}>
                <p className="text-[13.5px] font-bold mb-1" style={{ color: "#B45309" }}>{p.title}</p>
                <ul className="space-y-1">
                  {p.points.map((pt, i) => (
                    <li key={i} className="text-[13px] leading-relaxed text-gray-700 flex gap-2">
                      <span className="flex-shrink-0" style={{ color: "#F59E0B" }}>•</span>{pt}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </button>
      )}

      {INTERVIEW_CATS.map((cat) => {
        const list = visible.filter((q) => q.cat === cat.key);
        if (list.length === 0) return null;
        return (
          <section key={cat.key} className="mb-5">
            <div className="flex items-center gap-2 mb-1 px-1">
              <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: cat.color }} />
              <p className="text-[15.5px] font-bold text-gray-900">{cat.name}</p>
              <span className="text-[12px] text-gray-400">{list.length} ข้อ</span>
            </div>
            <p className="text-[12.5px] text-gray-500 mb-2.5 px-1 leading-relaxed">{cat.desc}</p>
            <div className="space-y-2">
              {list.map((q) => {
                const open = openIds.has(q.id);
                const vs = clipVariants(clips, q.code, field);
                const hasClip = vs.length > 0;
                const free = vs.some((v) => v.isFreePreview);
                const locked = !isMember && !free;
                return (
                  <div key={q.id} className="card-elev overflow-hidden"
                    style={locked ? { opacity: 0.8 } : undefined}>
                    <button type="button" onClick={() => toggle(q.id)}
                      className="w-full px-4 py-3 flex items-start gap-3 text-left active:bg-stone-50">
                      <div className="flex-1 min-w-0">
                        <p className="text-[14.5px] font-semibold text-gray-900 leading-snug">{q.q}</p>
                        {(hasClip || free) && (
                          <p className="text-[11px] mt-1 flex items-center gap-1.5">
                            {hasClip && (
                              <span className="font-semibold px-1.5 py-0.5 rounded"
                                style={{ backgroundColor: "#EBF5F3", color: BRAND.primary }}>
                                ▶ มีคลิปกรรมการถาม
                              </span>
                            )}
                            {free && (
                              <span className="font-semibold px-1.5 py-0.5 rounded"
                                style={{ backgroundColor: "#FDF6E9", color: "#B45309" }}>
                                🎁 ทดลองฟรี
                              </span>
                            )}
                          </p>
                        )}
                      </div>
                      {locked ? (
                        <svg viewBox="0 0 24 24" fill="none" stroke="#C4C4C0" strokeWidth="2"
                          strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4 flex-shrink-0 mt-0.5">
                          <rect x="3" y="11" width="18" height="11" rx="2" />
                          <path d="M7 11V7a5 5 0 0110 0v4" />
                        </svg>
                      ) : (
                        <svg viewBox="0 0 24 24" fill="none" stroke="#A8A8A6" strokeWidth="2"
                          strokeLinecap="round" strokeLinejoin="round"
                          className={`w-4 h-4 flex-shrink-0 mt-0.5 transition-transform ${open ? "rotate-90" : ""}`}>
                          <polyline points="9 18 15 12 9 6" />
                        </svg>
                      )}
                    </button>
                    {open && (
                      <div className="px-4 pb-3.5">
                        {locked ? (
                          <p className="text-[12.5px] rounded-xl px-3 py-2.5 leading-relaxed"
                            style={{ backgroundColor: "#F5FAF9", color: "#6B7280" }}>
                            🔒 แนวทางตอบของพี่อ้อมเปิดให้สมาชิกคอร์สค่ะ —
                            ลองซ้อมข้อที่มีป้าย 🎁 ได้ฟรีในแท็บ &quot;ซ้อมตอบ&quot; เลย
                          </p>
                        ) : (
                          <HintBox hints={q.hints} title="พี่อ้อมแนะนำ" />
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        );
      })}

      {/* guest: บอกว่าคลังเต็มมีอีกเท่าไร โดยไม่เผยตัวคำถาม */}
      {!isMember && lockedCount > 0 && (
        <div className="card-elev px-4 py-4 mb-4 text-center">
          <p className="text-[14.5px] font-bold text-gray-800">
            🔒 ในคลังเต็มยังมีอีก {lockedCount} ข้อ ครบทุกหมวด
          </p>
          <p className="text-[12.5px] mt-1 leading-relaxed" style={{ color: "#A8A8A6" }}>
            ทุกข้อมีแนวตอบที่พี่อ้อมเขียนให้ อ่านแล้วซ้อมต่อได้ทันที
            รวมหมวดที่กรรมการยุคนี้ชอบถามอย่าง PDPA และสัมภาษณ์ภาษาอังกฤษด้วยค่ะ
          </p>
        </div>
      )}
      {!isMember && <div className="mt-2 mb-4"><JoinCta field={field} upgrade={ctx.upgrade} /></div>}
    </div>
  );
}

// ─── ซ้อมตอบ ─────────────────────────────────────────────────────────────────

type Rating = PracticeRating;

const RATING_META: Record<Rating, { label: string; emoji: string; color: string; bg: string }> = {
  good: { label: "ตอบได้ลื่น",   emoji: "😄", color: "#15803D", bg: "#EBF5EF" },
  ok:   { label: "พอได้ มีสะดุด", emoji: "🙂", color: "#B45309", bg: "#FDF6E9" },
  weak: { label: "ยังตะกุกตะกัก", emoji: "😖", color: "#B91C1C", bg: "#FDEEEE" },
};

function fmtTime(s: number): string {
  const a = Math.abs(s);
  return `${Math.floor(a / 60)}:${String(a % 60).padStart(2, "0")}`;
}

type Mode = "drill" | "sim" | "pressure";
type Sub = "listen" | "answer" | "pressure-listen" | "pressure" | "revealed";

/** คำจี้ index นี้เข้ากับหมวดคำถามที่เพิ่งตอบไหม — ไม่ระบุ cats = เข้าได้ทุกหมวด
 *  (Aj 2026-10-18: เคยเจอ "ถ้าทำไปไม่ได้ผลล่ะ" หลังแนะนำตัวภาษาอังกฤษ) */
const jabFitsCat = (i: number, cat: InterviewCat | null) => {
  const cats = PRESSURE_JABS[i]?.cats;
  return !cat || !cats || cats.includes(cat);
};

/** สุ่มคำถามจี้ให้เข้ากับหมวดข้อที่เพิ่งตอบ แบบไม่ซ้ำจนกว่าจะวนครบ (จำใน localStorage) */
function pickPressurePrompt(cat: InterviewCat | null): string {
  const KEY = "interview-pressure-seen";
  let seen: number[] = [];
  try { seen = JSON.parse(localStorage.getItem(KEY) ?? "[]") as number[]; } catch {}
  const fits = PRESSURE_JABS.map((_, i) => i).filter((i) => jabFitsCat(i, cat));
  let unseen = fits.filter((i) => !seen.includes(i));
  if (unseen.length === 0) {
    // คำจี้ของหมวดนี้วนครบแล้ว — ล้างเฉพาะชุดนี้ให้เริ่มรอบใหม่ หมวดอื่นไม่กระทบ
    seen = seen.filter((i) => !fits.includes(i));
    unseen = fits;
  }
  const pick = unseen[Math.floor(Math.random() * unseen.length)];
  try { localStorage.setItem(KEY, JSON.stringify([...seen, pick])); } catch {}
  return PRESSURE_JABS[pick].text;
}

/** จี้ด้วยคลิปอวตาร์ (PRS-P-001..005) ถ้ามีคลิปเผยแพร่และเข้ากับหมวดข้อนั้น —
 *  สุ่มไม่ซ้ำตัวล่าสุด · ไม่มีคลิปที่เข้ากัน (หรือโหลดพลาด) ใช้ข้อความจี้แทน */
function pickPressureJab(
  clips: Map<string, InterviewClip>, field: ExamFieldKey, cat: InterviewCat | null,
): { clip?: InterviewClip; text: string } {
  const avail: { clip: InterviewClip; text: string }[] = [];
  PRESSURE_CLIPS.forEach((p, i) => {
    if (!jabFitsCat(i, cat)) return; // คลิปจี้ตัวที่ i ใช้บทเดียวกับคำจี้ตัวที่ i
    // เวอร์ชันสำรองของคลิปจี้ (-v2..-v9) ใช้บทพูดเดียวกับตัวหลัก
    clipVariants(clips, p.code, field).forEach((c) =>
      avail.push({ clip: c, text: PRESSURE_JABS[i]?.text ?? p.label }));
  });
  if (avail.length === 0) return { text: pickPressurePrompt(cat) };
  const KEY = "interview-pressure-clip-last";
  let last = "";
  try { last = localStorage.getItem(KEY) ?? ""; } catch {}
  const fresh = avail.filter((x) => x.clip.code !== last);
  const from = fresh.length > 0 ? fresh : avail;
  const pick = from[Math.floor(Math.random() * from.length)];
  try { localStorage.setItem(KEY, pick.clip.code); } catch {}
  return pick;
}

/** โหมดทดลองห้องซ้อมจริงของ guest — ฟรี 1 รอบต่อสนาม (Aj 2026-10-17) */
const trialKey = (field: ExamFieldKey) => `interview-sim-trial-${field}`;
function trialUsed(field: ExamFieldKey): boolean {
  try { return localStorage.getItem(trialKey(field)) === "1"; } catch { return false; }
}

/** 1 ขั้นของรอบซ้อม — โหมดจำลองห้องมีขั้น "แนะนำตัว" นำหน้า */
interface Step {
  kind: "intro" | "question";
  q?: InterviewQuestion;
  title: string;
}

export function PracticeMode({ ctx, onExit }: { ctx: TabCtx; onExit?: () => void }) {
  const { field, isMember, clips, getToken } = ctx;
  const CFG = PRACTICE_CONFIG;

  const [mode, setMode]         = useState<Mode>("drill");
  const [steps, setSteps]       = useState<Step[]>([]);
  const [idx, setIdx]           = useState(0);
  const [phase, setPhase]       = useState<"idle" | "run" | "done">("idle");
  const [sub, setSub]           = useState<Sub>("answer");
  const [secs, setSecs]         = useState(CFG.answerSeconds); // ติดลบ = เกินเวลา
  const [ratings, setRatings]   = useState<(Rating | null)[]>([]);
  const [used, setUsed]         = useState<number[]>([]); // วินาทีที่ใช้จริงต่อขั้น
  const [progress, setProgress] = useState<{ seen: number; total: number } | null>(null);
  const [clipMedia, setClipMedia] = useState<{ videoUrl?: string; posterUrl?: string; captionsUrl?: string } | null>(null);
  const [clipLoading, setClipLoading] = useState(false);
  // หน่วง 3 วิ ก่อนคลิปเล่น — เว้นจังหวะให้ตั้งสติเหมือนห้องจริง (Aj 2026-10-17)
  const [preCount, setPreCount] = useState<number | null>(null);
  // ห้องกดดัน: คำจี้ของข้อปัจจุบัน + เวลาตอบช่วงแรก (ไว้รวมเวลาใช้จริง)
  const [pressureText, setPressureText] = useState("");
  const answerUsedRef = useRef<number | null>(null);
  // เวอร์ชันคลิปที่สุ่มได้ของขั้นนี้ — บทพูดต่างจากข้อหลัก = ข้อความ/เวลาตอบเปลี่ยนตาม
  const [variantMeta, setVariantMeta] = useState<{ q: string; answerSeconds?: number } | null>(null);
  // เวลาที่จัดให้ขั้นนี้จริง (เวอร์ชัน v4 ให้ 30 วิ ไม่ใช่ค่ามาตรฐานของขั้น)
  const allotRef = useRef<number>(PRACTICE_CONFIG.answerSeconds);
  // กันคลิปข้อเก่าที่โหลดช้ามาโผล่ทับข้อใหม่ (กดไวบนเน็ตช้า) —
  // ทุกครั้งที่เปลี่ยนขั้น เลขนี้ขยับ ผลลัพธ์ fetch รอบเก่าถูกทิ้ง
  const clipReqRef = useRef(0);
  const pressureCountRef = useRef(0);
  // guest: ทดลองห้องซ้อมจริงฟรี 1 รอบ
  const [simTrialUsed, setSimTrialUsed] = useState(false);
  useEffect(() => { setSimTrialUsed(trialUsed(field)); }, [field]);
  // นาฬิการวมของโหมดจำลองห้อง — เดินตลอดเหมือนเวลาจริงในห้อง (handoff 2.5)
  // หยุดเฉพาะตอนเปิดแนวทาง/ให้คะแนน (ช่วงนั้นหลุดจากบทสมมติแล้ว)
  const [simTotal, setSimTotal] = useState(0);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const totalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  // player คุมเอง — ไม่ใช้แถบควบคุมของเบราว์เซอร์ (ปุ่มหยุด/±10 วิ ของ iOS
  // ลอยบังหน้ากรรมการตอนคำถามกำลังถาม — Aj แจ้ง 2026-10-17)
  // คลิปเล่นอยู่ = จอโล่งทั้งใบ · หยุด/เล่นไม่ได้ = ปุ่ม ▶ กลางจอปุ่มเดียว
  const [clipPaused, setClipPaused] = useState(true);
  const [clipEnded, setClipEnded] = useState(false);

  // ── อัดเสียงคำตอบไว้ฟังทบทวน (handoff 2.8) ──
  // เก็บเฉพาะในหน่วยความจำของรอบนี้ ไม่อัปโหลดขึ้นเซิร์ฟเวอร์เด็ดขาด (ข้อมูลส่วนบุคคล)
  // ขอไมค์เมื่อผู้ใช้กดเองเท่านั้น · iOS Safari ใช้ audio/mp4 · Chrome ใช้ audio/webm
  // ไม่ได้สิทธิ์ก็ซ้อมต่อได้ตามปกติ
  const [recEnabled, setRecEnabled] = useState(false);
  const [recDenied, setRecDenied] = useState(false);
  const [recLive, setRecLive] = useState(false);
  const [recordings, setRecordings] = useState<Record<number, string>>({});
  const recordingsRef = useRef<Record<number, string>>({});
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  const startRec = useCallback(() => {
    const stream = streamRef.current;
    if (!stream || typeof MediaRecorder === "undefined") return;
    try {
      const mime = MediaRecorder.isTypeSupported("audio/mp4") ? "audio/mp4" : "audio/webm";
      const rec = new MediaRecorder(stream, { mimeType: mime });
      chunksRef.current = [];
      rec.ondataavailable = (e) => { if (e.data.size > 0) chunksRef.current.push(e.data); };
      rec.start();
      recorderRef.current = rec;
      setRecLive(true);
    } catch { setRecLive(false); }
  }, []);

  const stopRec = useCallback((saveIdx: number | null) => {
    const rec = recorderRef.current;
    setRecLive(false);
    if (!rec || rec.state === "inactive") return;
    rec.onstop = () => {
      if (saveIdx !== null && chunksRef.current.length > 0) {
        const blob = new Blob(chunksRef.current, { type: rec.mimeType });
        const url = URL.createObjectURL(blob);
        recordingsRef.current = { ...recordingsRef.current, [saveIdx]: url };
        setRecordings(recordingsRef.current);
      }
      chunksRef.current = [];
    };
    try { rec.stop(); } catch {}
  }, []);

  async function enableRec() {
    try {
      streamRef.current = await navigator.mediaDevices.getUserMedia({ audio: true });
      setRecEnabled(true);
      setRecDenied(false);
      if (phase === "run" && sub === "answer") startRec();
    } catch {
      setRecDenied(true);
    }
  }

  // เริ่มอัดอัตโนมัติเมื่อเข้าช่วงตอบ (ถ้าเปิดอัดไว้แล้ว) — ข้อถัดไปไม่ต้องกดซ้ำ
  useEffect(() => {
    if (phase === "run" && sub === "answer" && recEnabled && !recLive) startRec();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, sub, idx, recEnabled]);

  // จบรอบ/ออกจากซ้อม → คืนไมค์ให้เครื่อง (ไฟล์เสียงที่อัดไว้ยังฟังได้จนกว่าจะเริ่มรอบใหม่)
  useEffect(() => {
    if (phase === "run") return;
    stopRec(null);
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setRecEnabled(false);
  }, [phase, stopRec]);

  // คลังที่ซ้อมได้: สมาชิก = ทั้งสนาม · ทดลองฟรี = เฉพาะข้อ 🎁 ที่มีคลิปเผยแพร่
  const pool = useMemo(() => {
    const all = questionsForField(field);
    if (isMember) return all;
    return all.filter((q) => clipVariants(clips, q.code, field, true).length > 0);
  }, [field, isMember, clips]);

  useEffect(() => {
    if (phase === "run") return;
    setProgress(practiceProgress(field, loadPracticeStats(field)));
  }, [field, phase]);

  // นาฬิกาเดินช่วงตอบและช่วงโดนจี้ — เกินเวลาไม่หยุด (นับติดลบ เพื่อโชว์เวลาที่เกิน)
  useEffect(() => {
    if (phase !== "run" || (sub !== "answer" && sub !== "pressure")) {
      if (timerRef.current) { clearInterval(timerRef.current); timerRef.current = null; }
      return;
    }
    timerRef.current = setInterval(() => setSecs((s) => s - 1), 1000);
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, [phase, sub, idx]);

  // นาฬิการวม (โหมดจำลองห้อง/ห้องกดดัน) — เดินทั้งช่วงฟังคำถามและช่วงตอบ
  useEffect(() => {
    if (phase !== "run" || mode === "drill" || sub === "revealed") {
      if (totalRef.current) { clearInterval(totalRef.current); totalRef.current = null; }
      return;
    }
    totalRef.current = setInterval(() => setSimTotal((s) => s + 1), 1000);
    return () => { if (totalRef.current) clearInterval(totalRef.current); };
  }, [phase, mode, sub]);

  // นับถอยหลังตั้งสติ 3..2..1 ก่อนคลิปเล่น
  useEffect(() => {
    if (preCount === null) return;
    if (preCount <= 0) {
      setPreCount(null);
      videoRef.current?.play().catch(() => {});
      return;
    }
    const t = setTimeout(() => setPreCount((c) => (c === null ? null : c - 1)), 1000);
    return () => clearTimeout(t);
  }, [preCount]);

  /** เวลาเริ่มต้นของขั้นนี้ */
  const stepSeconds = (s: Step) => (s.kind === "intro" ? CFG.simIntroSeconds : CFG.answerSeconds);

  const playClip = useCallback(async (clipCode: string) => {
    const req = ++clipReqRef.current;
    setClipLoading(true);
    const media = await fetchClipUrl(clipCode, await getToken());
    if (clipReqRef.current !== req) return; // ข้ามไปขั้นอื่นแล้ว — ทิ้งผลรอบเก่า
    setClipLoading(false);
    // โหลดคลิปไม่ได้ (หรือไม่มีไฟล์วิดีโอ) → ใช้การ์ดข้อความ ไม่พัง flow
    if (!media?.videoUrl) { setSub("answer"); return; }
    setClipMedia(media);
    setClipPaused(true);
    setClipEnded(false);
    // หน่วงสั้น ๆ 1 วิ แล้วเล่นเลย (Aj 2026-10-18: 3 วิทำให้ซ้อมไม่สมูท) —
    // ถ้าเครื่องไหนบล็อก autoplay น้องเห็นตัวเล่นพร้อมปุ่ม play จิ้มเองได้ ไม่ค้าง
    setPreCount(PRACTICE_CONFIG.preClipDelaySeconds);
  }, [getToken]);

  /** เล่นคลิปกรรมการจี้ (ห้องกดดัน) — จี้ต่อทันที ไม่มีช่วงตั้งสติ 3 วิ */
  const playJab = useCallback(async (clipCode: string) => {
    const req = ++clipReqRef.current;
    setClipLoading(true);
    const media = await fetchClipUrl(clipCode, await getToken());
    if (clipReqRef.current !== req) return; // เปลี่ยนขั้นไปแล้ว — ทิ้งผลรอบเก่า
    setClipLoading(false);
    // โหลดพลาด (หรือไม่มีไฟล์วิดีโอ) → จี้ด้วยข้อความ นาฬิกาเริ่มเลย
    if (!media?.videoUrl) { setSub("pressure"); return; }
    setClipMedia(media);
    setClipPaused(true);
    setClipEnded(false);
    setPreCount(0); // เล่นทันทีที่ขึ้นจอ (ปุ่มตอบจบที่เพิ่งกด = gesture ปลดบล็อก autoplay แล้ว)
  }, [getToken]);

  const beginStep = useCallback(async (list: Step[], i: number) => {
    const step = list[i];
    setIdx(i);
    clipReqRef.current++; // ยกเลิกผลโหลดคลิปของขั้นก่อนที่อาจยังค้างอยู่
    setClipMedia(null);
    setPreCount(null);
    setPressureText("");
    answerUsedRef.current = null;
    // สุ่มเวอร์ชันคลิปของข้อนี้ (ข้อที่อัดหลายแบบ เช่น แนะนำตัว จะไม่เจอแบบเดิมซ้ำ)
    // guest เล่นได้เฉพาะเวอร์ชัน 🎁 — ข้อล็อกเป็นการ์ดข้อความตามเดิม
    const clip = step.q ? pickClipVariant(clips, step.q.code, field, !isMember) : undefined;
    // เวอร์ชันที่บทพูดต่างจากข้อหลัก: ข้อความใต้คลิป + เวลาตอบ เปลี่ยนตามปากกรรมการ
    const meta = clip ? clipVariantMeta(clip.code) : undefined;
    setVariantMeta(meta ?? null);
    allotRef.current = meta?.answerSeconds ?? stepSeconds(step);
    setSecs(allotRef.current);
    if (clip && step.q) {
      setSub("listen");
      playClip(clip.code);
    } else {
      setSub("answer");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clips, playClip]);

  /** สุ่มแบบ "ข้อที่มีคลิปมาก่อนเสมอ" (Aj 2026-10-17) — คลิปไม่พอค่อยเติมการ์ดข้อความ
   *  Aj ผลิตคลิปเพิ่มเรื่อย ๆ ระบบจะดึงข้อใหม่ที่มีคลิปเข้ารอบซ้อมเองอัตโนมัติ */
  const pickWithClipsFirst = useCallback((n: number, exclude: string[] = []) => {
    const stats = loadPracticeStats(field);
    const ok = (q: InterviewQuestion) => !exclude.includes(q.id);
    const clipQs = pool.filter((q) => ok(q) && clipVariants(clips, q.code, field).length > 0);
    const textQs = pool.filter((q) => ok(q) && clipVariants(clips, q.code, field).length === 0);
    const picked = pickPracticeSet(field, n, stats, clipQs);
    if (picked.length < n) {
      picked.push(...pickPracticeSet(field, n - picked.length, stats, textQs));
    }
    return picked.slice(0, n);
  }, [field, pool, clips]);

  const start = (m: Mode) => {
    let list: Step[];
    if (m !== "drill") {
      // จำลองห้อง/ห้องกดดัน: แนะนำตัว + สุ่มคำถาม (คลิปมาก่อน) —
      // guest ที่ใช้สิทธิ์ทดลอง 1 รอบ ใช้คลังเต็มเหมือนสมาชิก (ข้อล็อกเป็นการ์ดข้อความ)
      const all = questionsForField(field);
      const intro = all.find((q) => q.id === "intro-self");
      const stats = loadPracticeStats(field);
      const pickFrom = (n: number, fromPool: InterviewQuestion[]) => {
        // guest เล่นได้เฉพาะคลิป 🎁 — รอบทดลองจึงดันข้อที่มีคลิปฟรีมาก่อน
        // จะได้เจอกรรมการอวตาร์จริงในรอบเดียวที่มี (Aj 2026-10-18)
        const clipQs = fromPool.filter((q) => clipVariants(clips, q.code, field, !isMember).length > 0);
        const textQs = fromPool.filter((q) => clipVariants(clips, q.code, field, !isMember).length === 0);
        const out = pickPracticeSet(field, n, stats, clipQs);
        if (out.length < n) out.push(...pickPracticeSet(field, n - out.length, stats, textQs));
        return out;
      };
      const base = all.filter((q) => q.id !== "intro-self");
      let rest = pickFrom(CFG.simQuestionCount, base);
      // ภาษาอังกฤษไม่เกิน 1 ข้อต่อรอบจำลอง (Aj 2026-10-18) —
      // กันห้องซ้อม 5 นาทีกลายเป็นห้องสอบภาษา ข้อที่เกินตัดออกแล้วเติมหมวดอื่นแทน
      let engSeen = 0;
      rest = rest.filter((q) => q.cat !== "english" || ++engSeen <= 1);
      if (rest.length < CFG.simQuestionCount) {
        const got = new Set(rest.map((q) => q.id));
        rest.push(...pickFrom(CFG.simQuestionCount - rest.length,
          base.filter((q) => q.cat !== "english" && !got.has(q.id))));
      }
      // "มีอะไรอยากถามกรรมการไหม" (SPS-C-014) ถ้าสุ่มติดมา ต้องเป็นข้อปิดท้าย
      // เสมอเหมือนห้องจริง — กรรมการไม่ถามข้อนี้กลางวง
      rest = [
        ...rest.filter((q) => q.code !== "SPS-C-014"),
        ...rest.filter((q) => q.code === "SPS-C-014"),
      ];
      list = [
        { kind: "intro", q: intro, title: "แนะนำตัวเอง" },
        ...rest.map((q) => ({ kind: "question" as const, q, title: q.q })),
      ];
      pressureCountRef.current = 0;
    } else {
      // ทดลองฟรี: คลังเล็ก สุ่มจากที่มี (อาจน้อยกว่า 5)
      const picked = isMember
        ? pickWithClipsFirst(5)
        : [...pool].sort(() => Math.random() - 0.5).slice(0, 5);
      list = picked.map((q) => ({ kind: "question" as const, q, title: q.q }));
    }
    if (list.length === 0) return;
    // รอบใหม่ — ล้างไฟล์เสียงรอบก่อน (เก็บเฉพาะในหน่วยความจำ ไม่อัปโหลด)
    Object.values(recordingsRef.current).forEach((u) => { if (u) URL.revokeObjectURL(u); });
    recordingsRef.current = {};
    setRecordings({});
    setMode(m);
    setSteps(list);
    setRatings([]);
    setUsed([]);
    setSimTotal(0);
    setPhase("run");
    beginStep(list, 0);
  };

  function replay() {
    const v = videoRef.current;
    if (!v) return;
    v.currentTime = 0;
    v.play().catch(() => {});
  }

  /** แตะที่คลิป = สลับเล่น/หยุด (จบแล้วแตะ = เล่นใหม่ตั้งแต่ต้น) */
  function toggleClip() {
    const v = videoRef.current;
    if (!v) return;
    if (v.ended) { v.currentTime = 0; v.play().catch(() => {}); return; }
    if (v.paused) v.play().catch(() => {}); else v.pause();
  }

  const finishStep = (r: Rating | null) => {
    const step = steps[idx];
    if (step.q && r) recordPracticeRating(field, step.q.id, r);
    setRatings((p) => [...p, r]);
    // เวลาใช้จริง: ข้อที่โดนจี้ = เวลาตอบหลัก + เวลาตอบคำจี้
    const timeUsed = answerUsedRef.current !== null
      ? answerUsedRef.current + (CFG.pressureSeconds - secs)
      : allotRef.current - secs;
    setUsed((p) => [...p, timeUsed]);
    if (idx + 1 >= steps.length) {
      // guest จบรอบไหนก็ตาม = ใช้สิทธิ์ทดลองฟรี 1 รอบแล้ว เสนอขายเลย
      // (Aj 2026-10-18: เดิมกดลองซ้ำวนคำถามใหม่ได้เรื่อย ๆ)
      if (!isMember) {
        try { localStorage.setItem(trialKey(field), "1"); } catch {}
        setSimTrialUsed(true);
      }
      setPhase("done");
      return;
    }
    beginStep(steps, idx + 1);
  };

  /** กดตอบจบในช่วงตอบหลัก — ห้องกดดันมีโอกาสโดนกรรมการจี้ต่อก่อนเปิดแนวทาง */
  const finishAnswer = () => {
    const step = steps[idx];
    if (step.kind === "intro") {
      if (recEnabled) stopRec(idx);
      finishStep(null);
      return;
    }
    const isLast = idx + 1 >= steps.length;
    const shouldPress = mode === "pressure" && answerUsedRef.current === null &&
      (Math.random() < CFG.pressureChance || (isLast && pressureCountRef.current === 0));
    if (shouldPress) {
      answerUsedRef.current = allotRef.current - secs;
      pressureCountRef.current += 1;
      // มีคลิปจี้อวตาร์ → เล่นคลิปก่อน นาฬิกา 30 วิเริ่มเมื่อกรรมการพูดจบ
      // ยังไม่มีคลิป → การ์ดข้อความจี้ นาฬิกาเริ่มทันทีแบบเดิม
      // คำจี้เลือกเฉพาะตัวที่เข้ากับหมวดข้อที่เพิ่งตอบ (แนะนำตัว/อังกฤษ ไม่โดนจี้เรื่องแผนงาน)
      const jab = pickPressureJab(clips, field, step.q?.cat ?? null);
      setPressureText(jab.text);
      setSecs(CFG.pressureSeconds);
      if (jab.clip) {
        setClipMedia(null); // ถอดคลิปคำถามออกก่อน ให้ตัวเล่น mount ใหม่กับคลิปจี้
        setSub("pressure-listen");
        playJab(jab.clip.code);
      } else {
        setSub("pressure");
      }
      return; // ไมค์อัดต่อเนื่อง — เสียงช่วงโดนจี้คือของดีไว้ฟังย้อน
    }
    if (recEnabled) stopRec(idx);
    setSub("revealed");
  };

  // ── จอเริ่ม ──
  if (phase === "idle") {
    return (
      <div className="space-y-3">
        {/* จำลองห้องสัมภาษณ์ — สมาชิกเต็มรูปแบบ · guest ลองฟรี 1 รอบ (Aj 2026-10-17) */}
        {(isMember || !simTrialUsed) && (
          <div className="card-elev px-5 py-5">
            <div className="flex items-center gap-2 mb-1">
              <p className="text-[16px] font-bold text-gray-900">จำลองห้องสัมภาษณ์ 5 นาที</p>
              <span className="text-[10.5px] font-bold px-1.5 py-0.5 rounded"
                style={{ backgroundColor: "#FDEEEE", color: "#B91C1C" }}>
                {isMember ? "เหมือนจริง" : "ลองฟรี 1 รอบ"}
              </span>
            </div>
            <p className="text-[13px] text-gray-500 leading-relaxed mb-3.5">
              แนะนำตัว {Math.round(CFG.simIntroSeconds / 60)} นาที แล้วตอบต่ออีก {CFG.simQuestionCount} ข้อ
              ข้อละ {Math.round(CFG.answerSeconds / 60)} นาที — นาฬิกาเดินยาวเหมือนนั่งอยู่หน้ากรรมการจริง
              จบแล้วสรุปว่าใช้เวลาข้อละเท่าไร
            </p>
            <button type="button" onClick={() => start("sim")}
              className="w-full py-3 rounded-2xl text-[14.5px] font-bold text-white active:scale-[0.98]"
              style={{ backgroundColor: "#B91C1C" }}>
              🎬 เข้าห้องสัมภาษณ์{!isMember && " (ฟรี 1 รอบ)"}
            </button>
          </div>
        )}

        {/* guest ใช้สิทธิ์ทดลองแล้ว → บอกให้ชัดว่ารอบฟรีถูกใช้ไป แล้วชวนสมัคร */}
        {!isMember && simTrialUsed && (
          <>
            <div className="rounded-xl px-3.5 py-2.5 text-[12.5px] leading-relaxed text-center"
              style={{ backgroundColor: "#F5FAF9", border: "1px solid #E7F0EE", color: "#6B7280" }}>
              เครื่องนี้ใช้สิทธิ์ซ้อมทดลองฟรี 1 รอบไปแล้วค่ะ — สมัครแล้วกลับมาซ้อมต่อได้ทันที
            </div>
            <JoinCta field={field} upgrade={ctx.upgrade} />
          </>
        )}

        {/* ห้องกดดัน — เฉพาะสมาชิก (Aj 2026-10-17: กรรมการจริงจี้เพื่อวัดการคุมอารมณ์) */}
        {isMember && (
          <div className="card-elev px-5 py-5" style={{ border: "1.5px solid #FCA5A5" }}>
            <div className="flex items-center gap-2 mb-1">
              <p className="text-[16px] font-bold text-gray-900">ห้องกดดัน</p>
              <span className="text-[10.5px] font-bold px-1.5 py-0.5 rounded"
                style={{ backgroundColor: "#7F1D1D", color: "white" }}>
                🔥 วัดการคุมสติ
              </span>
            </div>
            <p className="text-[13px] text-gray-500 leading-relaxed mb-3.5">
              เหมือนจำลองห้อง แต่ตอบจบแล้วกรรมการอาจ &ldquo;จี้ต่อทันที&rdquo; แบบห้องจริง —
              รีวิวรุ่นพี่บอกตรงกันว่าบางห้องกดดันเพื่อดูความนิ่ง ซ้อมรับแรงจี้ไว้ก่อน วันจริงจะไม่ลน
            </p>
            <button type="button" onClick={() => start("pressure")}
              className="w-full py-3 rounded-2xl text-[14.5px] font-bold text-white active:scale-[0.98]"
              style={{ backgroundColor: "#7F1D1D" }}>
              🔥 เข้าห้องกดดัน
            </button>
          </div>
        )}

        {/* ซ้อมเก็บข้อ — guest ที่ใช้สิทธิ์ทดลองไปแล้วไม่เห็นปุ่มเริ่มรอบใหม่ */}
        {(isMember || (pool.length > 0 && !simTrialUsed)) && (
        <div className="card-elev px-5 py-5">
          <p className="text-[16px] font-bold text-gray-900 mb-1">
            {isMember ? "ซ้อมเก็บข้อ" : "ทดลองซ้อมฟรี"}
          </p>
          <p className="text-[13px] text-gray-500 leading-relaxed mb-3.5">
            {isMember
              ? `สุ่ม 5 คำถามคละหมวด ข้อละ ${Math.round(CFG.answerSeconds / 60)} นาที — ข้อที่มีคลิป กรรมการอวตาร์จะถามเอง พูดตอบออกเสียงเหมือนอยู่หน้าห้องจริง`
              : `ลองซ้อมข้อทดลองฟรี ${pool.length} ข้อ ครบทุกขั้นเหมือนสมาชิก — กรรมการอวตาร์ถามแล้วจับเวลาตอบจริง`}
          </p>
          <button type="button" onClick={() => start("drill")}
            className="w-full py-3 rounded-2xl text-[14.5px] font-bold text-white active:scale-[0.98]"
            style={{ backgroundColor: BRAND.primary }}>
            {isMember ? `เริ่มซ้อม 5 ข้อ` : `ลองซ้อมฟรี ${pool.length} ข้อ`}
          </button>
          <p className="text-[12px] text-gray-400 mt-2.5 text-center">
            {progress && progress.seen > 0
              ? `เจอคำถามไปแล้ว ${progress.seen}/${progress.total} ข้อ — ข้อใหม่มาก่อน ข้อที่ยังไม่ลื่นวนกลับมาซ้ำ`
              : "ระบบจำให้ว่าเจอข้อไหนแล้ว ไม่สุ่มซ้ำจนกว่าจะครบคลัง"}
          </p>
        </div>
        )}
      </div>
    );
  }

  // ── จอสรุป ──
  if (phase === "done") {
    const qRatings = ratings.filter((r): r is Rating => r !== null);
    const count = (r: Rating) => qRatings.filter((x) => x === r).length;
    const good = count("good");
    const totalUsed = used.reduce((a, b) => a + b, 0);
    const msg =
      good >= Math.max(2, qRatings.length - 1) ? "เยี่ยมมาก! รักษาความลื่นนี้ไว้ ซ้อมทวนวันเว้นวันพอ" :
      good >= 1 ? "มาถูกทางแล้ว — ข้อที่ยังสะดุด กลับไปอ่านแนวทางในคลังคำถามแล้วซ้อมซ้ำ" :
      "ไม่เป็นไร ทุกคนเริ่มแบบนี้ — ซ้อมวันละรอบ อีกไม่กี่วันจะลื่นขึ้นชัดเจน";
    return (
      <div className="space-y-3">
        <div className="card-elev px-5 py-6">
          <p className="text-[17px] font-bold text-gray-900 text-center mb-1">
            {mode === "pressure" ? "รอดจากห้องกดดันแล้ว 🔥" : mode === "sim" ? "ออกจากห้องสัมภาษณ์ 🎉" : "จบรอบซ้อม 🎉"}
          </p>
          {mode !== "drill" && (
            <p className="text-[13px] text-gray-500 text-center mb-4">
              อยู่ในห้องรวม {fmtTime(simTotal)} นาที (เวลาตอบจริง {fmtTime(totalUsed)} นาที)
              {mode === "pressure" && ` · โดนจี้ ${pressureCountRef.current} ครั้ง`}
            </p>
          )}
          {mode !== "drill" ? (
            <div className="space-y-1.5 mb-4">
              {steps.map((s, i) => {
                const over = used[i] > stepSeconds(s);
                return (
                  <div key={i} className="flex items-center gap-2 text-[13px] rounded-xl px-3 py-2"
                    style={{ backgroundColor: "#F5FAF9" }}>
                    <span className="flex-1 truncate text-gray-700">
                      {s.kind === "intro" ? "แนะนำตัว" : s.q?.q}
                    </span>
                    <span className="font-bold tabular-nums flex-shrink-0"
                      style={{ color: over ? "#B91C1C" : BRAND.primary }}>
                      {fmtTime(used[i])}{over ? " (เกิน)" : ""}
                    </span>
                    {ratings[i] && <span className="flex-shrink-0">{RATING_META[ratings[i]!].emoji}</span>}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="flex justify-center gap-3 mb-4 mt-3">
              {(Object.keys(RATING_META) as Rating[]).map((r) => (
                <div key={r} className="flex-1 rounded-xl px-2 py-3 text-center"
                  style={{ backgroundColor: RATING_META[r].bg }}>
                  <p className="text-[22px] leading-none mb-1">{RATING_META[r].emoji}</p>
                  <p className="text-[20px] font-extrabold leading-none" style={{ color: RATING_META[r].color }}>
                    {count(r)}
                  </p>
                  <p className="text-[11px] mt-1" style={{ color: RATING_META[r].color }}>
                    {RATING_META[r].label}
                  </p>
                </div>
              ))}
            </div>
          )}
          <p className="text-[13.5px] text-gray-600 text-center leading-relaxed mb-5">{msg}</p>
          {Object.keys(recordings).length > 0 && (
            <div className="mb-5">
              <p className="text-[13px] font-bold text-gray-700 mb-2">
                🎧 เสียงคำตอบของเรารอบนี้ <span className="font-normal text-gray-400">(อยู่ในเครื่องเท่านั้น หายเมื่อเริ่มรอบใหม่)</span>
              </p>
              <div className="space-y-2">
                {steps.map((s, i) => recordings[i] ? (
                  <div key={i} className="rounded-xl px-3 py-2" style={{ backgroundColor: "#F5FAF9" }}>
                    <p className="text-[12px] text-gray-600 truncate mb-1">
                      {s.kind === "intro" ? "แนะนำตัว" : s.q?.q}
                    </p>
                    <audio controls src={recordings[i]} className="w-full" style={{ height: 36 }} />
                  </div>
                ) : null)}
              </div>
            </div>
          )}
          {/* guest ไม่มีปุ่มลองซ้ำ — ทดลองได้ 1 รอบแล้วเจอโน้ตชวนสมัครด้านล่าง (Aj 2026-10-18) */}
          {isMember && (
            <button type="button" onClick={() => start(mode)}
              className="w-full py-3.5 rounded-2xl text-[15px] font-bold text-white active:scale-[0.98]"
              style={{ backgroundColor: BRAND.primary }}>
              ซ้อมอีกรอบ (สุ่มชุดใหม่)
            </button>
          )}
          <button type="button"
            onClick={() => { setPhase("idle"); onExit?.(); }}
            className="w-full py-3 mt-2 rounded-2xl text-[14px] font-semibold active:scale-[0.98]"
            style={{ backgroundColor: "white", border: "1px solid #E0DFDC", color: "#6B7280" }}>
            ✓ ซ้อมเสร็จแล้ว — กลับหน้าเมนูภาค ค
          </button>
        </div>
        {!isMember && <JoinCta field={field} upgrade={ctx.upgrade} />}
      </div>
    );
  }

  // ── จอซ้อม ──
  const step = steps[idx];
  const q = step.q;
  const cat = q ? catOf(q.cat) : null;
  const hasClip = q ? clipVariants(clips, q.code, field, !isMember).length > 0 : false;
  const overtime = secs < 0;
  const warning = !overtime && secs <= CFG.warnAtSeconds;

  return (
    <div className="card-elev px-5 py-5">
      <div className="flex items-center justify-between mb-4">
        {step.kind === "intro" ? (
          <span className="text-[12px] font-bold px-2.5 py-1 rounded-full"
            style={{ backgroundColor: "#FDEEEE", color: "#B91C1C" }}>
            เปิดห้อง
          </span>
        ) : (
          <span className="text-[12px] font-bold px-2.5 py-1 rounded-full"
            style={{ backgroundColor: `${cat!.color}18`, color: cat!.color }}>
            {cat!.short}
          </span>
        )}
        <span className="text-[13px] font-semibold text-gray-400 tabular-nums">
          {mode !== "drill"
            ? <>ขั้นที่ {idx + 1}/{steps.length} · <span style={{ color: "#B91C1C" }}>⏱ {fmtTime(simTotal)}</span></>
            : `ข้อ ${idx + 1}/${steps.length}`}
        </span>
      </div>

      <p className="text-[17px] font-bold text-gray-900 leading-snug mb-4">
        {/* เวอร์ชันคลิปที่บทพูดต่าง → โชว์ตามปากกรรมการ ไม่ใช่ข้อความกลางของข้อ */}
        {variantMeta?.q ?? (step.kind === "intro"
          ? "เชิญแนะนำตัวเองให้คณะกรรมการรู้จักค่ะ (ไม่เกิน 1 นาที)"
          : q!.q)}
      </p>

      {/* กำลังเชิญกรรมการ (โหลดคลิป) — เล่นต่อเองทันทีที่พร้อม */}
      {(sub === "listen" || sub === "pressure-listen") && !clipMedia && clipLoading && (
        <div className="w-full py-6 rounded-2xl text-center mb-4"
          style={{ backgroundColor: sub === "pressure-listen" ? "#FDEEEE" : "#F5FAF9" }}>
          <span className="inline-block w-5 h-5 border-[3px] border-[#C3E5DE] border-t-[#0B6E65] rounded-full animate-spin align-middle mr-2" />
          <span className="text-[13.5px] font-semibold"
            style={{ color: sub === "pressure-listen" ? "#B91C1C" : BRAND.primary }}>
            {sub === "pressure-listen" ? "กรรมการกำลังจะถามต่อ…" : "กรรมการกำลังจะถาม…"}
          </span>
        </div>
      )}

      {/* จังหวะสั้น ๆ ก่อนกรรมการถาม (1 วิ — Aj 2026-10-18: หน่วงนานแล้วไม่สมูท) */}
      {preCount !== null && preCount > 0 && (
        <p className="text-[12.5px] font-semibold text-center mb-2"
          style={{ color: BRAND.primary }}>
          กรรมการกำลังจะถาม หายใจลึก ๆ ค่ะ
        </p>
      )}
      {clipMedia && (
        <div className="mb-4">
          <div className="relative">
            <video ref={videoRef} playsInline preload="metadata"
              poster={clipMedia.posterUrl}
              onClick={toggleClip}
              onPlay={() => { setClipPaused(false); setClipEnded(false); }}
              onPause={(e) => {
                // ตอนคลิปจบ event pause มาก่อน ended — เซ็ต ended ตรงนี้ด้วย
                // กันปุ่ม ▶ แวบขึ้นหนึ่งเฟรมก่อนเปลี่ยนไปช่วงตอบ
                setClipPaused(true);
                if (e.currentTarget.ended) setClipEnded(true);
              }}
              onEnded={() => {
                setClipEnded(true);
                if (sub === "listen") setSub("answer");
                else if (sub === "pressure-listen") setSub("pressure"); // จี้จบ → เริ่มนับ 30 วิ
              }}
              className="w-full rounded-2xl bg-black"
              style={{ maxHeight: "60vh" }}>
              <source src={clipMedia.videoUrl} type="video/mp4" />
              {clipMedia.captionsUrl && (
                <track src={clipMedia.captionsUrl} kind="subtitles" srcLang="th" label="ไทย" default />
              )}
            </video>
            {/* ปุ่มเล่นโผล่เฉพาะตอนคลิปหยุดจริง ๆ (ไม่โผล่ช่วงนับ 3..2..1 ตั้งสติ) —
                เครื่องที่บล็อก autoplay น้องแตะปุ่มนี้เริ่มเองได้ ไม่ค้าง */}
            {clipPaused && !clipEnded && preCount === null && (
              <button type="button" onClick={toggleClip} aria-label="เล่นคลิปคำถาม"
                className="absolute inset-0 flex items-center justify-center">
                <span className="w-16 h-16 rounded-full flex items-center justify-center"
                  style={{ backgroundColor: "rgba(0,0,0,0.45)" }}>
                  <svg viewBox="0 0 24 24" fill="white" className="w-8 h-8 ml-1">
                    <path d="M8 5v14l11-7z" />
                  </svg>
                </span>
              </button>
            )}
          </div>
          {sub === "listen" && (
            <button type="button" onClick={() => setSub("answer")}
              className="w-full py-2 mt-2 text-[12.5px] font-semibold underline" style={{ color: "#6B7280" }}>
              ข้ามไปเริ่มตอบเลย
            </button>
          )}
          {sub === "pressure-listen" && (
            <button type="button" onClick={() => setSub("pressure")}
              className="w-full py-2 mt-2 text-[12.5px] font-semibold underline" style={{ color: "#6B7280" }}>
              ข้ามไปตอบเลย
            </button>
          )}
        </div>
      )}

      {sub === "answer" && (
        <>
          {hasClip && clipMedia && (
            <button type="button" onClick={replay}
              className="text-[12px] font-semibold underline mb-2 block" style={{ color: BRAND.primary }}>
              🔁 ฟังคำถามซ้ำ (นาฬิกาเดินต่อนะ)
            </button>
          )}
          <div className="rounded-2xl px-4 py-4 text-center mb-4"
            style={{ backgroundColor: overtime ? "#FDEEEE" : warning ? "#FDF6E9" : "#F5FAF9" }}>
            <p className="text-[30px] font-extrabold tabular-nums leading-none"
              style={{ color: overtime ? "#B91C1C" : warning ? "#B45309" : BRAND.primary }}>
              {overtime ? `+${fmtTime(secs)}` : fmtTime(secs)}
            </p>
            <p className="text-[12.5px] mt-1.5"
              style={{ color: overtime ? "#B91C1C" : warning ? "#B45309" : "#6B7280" }}>
              {overtime
                ? "เกินเวลาแล้ว — สนามจริงกรรมการจะขัดตรงนี้ รีบสรุปให้จบประโยคสวย ๆ"
                : warning
                ? `เหลือ ${secs} วินาที — เริ่มสรุปปิดท้ายได้แล้ว`
                : "พูดตอบออกเสียงเลย เหมือนกรรมการนั่งอยู่ตรงหน้า"}
            </p>
          </div>
          {/* อัดเสียงคำตอบ — ขอไมค์เมื่อผู้ใช้กดเองเท่านั้น เก็บในเครื่อง ไม่อัปโหลด */}
          {!recEnabled && !recDenied && (
            <button type="button" onClick={enableRec}
              className="w-full py-2.5 mb-2.5 rounded-xl text-[12.5px] font-semibold"
              style={{ backgroundColor: "white", border: "1px dashed #D4D4D0", color: "#6B7280" }}>
              🎙 อัดเสียงคำตอบไว้ฟังทบทวน (เก็บในเครื่อง ไม่ส่งขึ้นระบบ)
            </button>
          )}
          {recLive && (
            <p className="text-[12px] font-semibold text-center mb-2.5" style={{ color: "#B91C1C" }}>
              <span className="inline-block w-2 h-2 rounded-full mr-1.5 animate-pulse"
                style={{ backgroundColor: "#B91C1C" }} />
              กำลังอัดเสียง — จะหยุดเองตอนกดตอบจบ
            </p>
          )}
          {recDenied && (
            <p className="text-[11.5px] text-center mb-2.5 text-gray-400">
              ไม่ได้รับสิทธิ์ไมค์ — ซ้อมต่อได้ตามปกติ (เปิดสิทธิ์ได้ในตั้งค่าเบราว์เซอร์)
            </p>
          )}
          <button type="button" onClick={finishAnswer}
            className="w-full py-3.5 rounded-2xl text-[15px] font-bold text-white active:scale-[0.98]"
            style={{ backgroundColor: BRAND.primary }}>
            ตอบจบแล้ว → {step.kind === "intro" ? "ไปข้อถัดไป" : "เปิดแนวทาง"}
          </button>
        </>
      )}

      {/* ── กรรมการจี้ต่อ (ห้องกดดัน) — ช่วงคลิปจี้เล่นอยู่โชว์การ์ดคำจี้ก่อน
          นาฬิกา 30 วิกับปุ่มตอบจบค่อยโผล่เมื่อกรรมการพูดจบ ── */}
      {(sub === "pressure" || sub === "pressure-listen") && (
        <>
          <div className="rounded-2xl px-4 py-3.5 mb-3"
            style={{ backgroundColor: "#FDEEEE", border: "1.5px solid #FCA5A5" }}>
            <p className="text-[11.5px] font-bold mb-1" style={{ color: "#B91C1C" }}>
              กรรมการถามต่อทันที
            </p>
            <p className="font-exam text-[16px] font-semibold leading-snug" style={{ color: "#7F1D1D" }}>
              &ldquo;{pressureText}&rdquo;
            </p>
          </div>
        </>
      )}
      {sub === "pressure" && (
        <>
          <div className="rounded-2xl px-4 py-4 text-center mb-4"
            style={{ backgroundColor: secs < 0 ? "#FDEEEE" : "#FFF7ED" }}>
            <p className="text-[30px] font-extrabold tabular-nums leading-none"
              style={{ color: secs < 0 ? "#B91C1C" : "#C2410C" }}>
              {secs < 0 ? `+${fmtTime(secs)}` : fmtTime(secs)}
            </p>
            <p className="text-[12.5px] mt-1.5" style={{ color: "#C2410C" }}>
              นิ่งไว้ หายใจ แล้วตอบสั้น ๆ ให้ตรงคำถาม — กรรมการวัดการคุมอารมณ์ ไม่ได้วัดความยาว
            </p>
          </div>
          <button type="button"
            onClick={() => { if (recEnabled) stopRec(idx); setSub("revealed"); }}
            className="w-full py-3.5 rounded-2xl text-[15px] font-bold text-white active:scale-[0.98]"
            style={{ backgroundColor: "#B91C1C" }}>
            ตอบจบแล้ว → เปิดแนวทาง
          </button>
        </>
      )}

      {sub === "revealed" && q && (
          <>
            {recordings[idx] && (
              <div className="mb-3 rounded-xl px-3 py-2.5" style={{ backgroundColor: "#F5FAF9" }}>
                <p className="text-[12px] font-semibold mb-1.5" style={{ color: BRAND.primary }}>
                  🎧 ฟังเสียงคำตอบของเราก่อนเทียบแนวทาง
                </p>
                <audio controls src={recordings[idx]} className="w-full" style={{ height: 36 }} />
              </div>
            )}
            <div className="mb-4">
              <HintBox hints={q.hints} title="พี่อ้อมแนะนำ — ลองเทียบดูว่าที่เราตอบครบไหม" />
            </div>
            <p className="text-[13px] font-semibold text-gray-600 text-center mb-2.5">
              รอบนี้ตอบได้แค่ไหน (ตามตรงนะ)
            </p>
            <div className="grid grid-cols-3 gap-2">
              {(Object.keys(RATING_META) as Rating[]).map((r) => (
                <button key={r} type="button" onClick={() => finishStep(r)}
                  className="rounded-xl px-2 py-3 text-center active:scale-[0.96] transition-transform"
                  style={{ backgroundColor: RATING_META[r].bg }}>
                  <p className="text-[20px] leading-none mb-1">{RATING_META[r].emoji}</p>
                  <p className="text-[12px] font-bold" style={{ color: RATING_META[r].color }}>
                    {RATING_META[r].label}
                  </p>
                </button>
              ))}
            </div>
          </>
      )}
    </div>
  );
}

// ─── เช็คลิสต์ ────────────────────────────────────────────────────────────────

export function Checklist({ field }: { field: ExamFieldKey }) {
  const storageKey = `interview-check-${field}`;
  const [done, setDone] = useState<Set<string>>(new Set());
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) setDone(new Set(JSON.parse(raw) as string[]));
    } catch {}
    setLoaded(true);
  }, [storageKey]);

  const toggle = (id: string) => {
    setDone((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      try { localStorage.setItem(storageKey, JSON.stringify([...next])); } catch {}
      return next;
    });
  };

  if (!loaded) return null;

  return (
    <div className="space-y-4">
      {INTERVIEW_CHECKLIST.map((group) => {
        const checked = group.items.filter((it) => done.has(it.id)).length;
        return (
          <section key={group.key} className="card-elev px-4 py-4">
            <div className="flex items-center justify-between mb-2.5">
              <p className="text-[15px] font-bold text-gray-900">{group.title}</p>
              <span className="text-[12px] font-semibold"
                style={{ color: checked === group.items.length ? "#15803D" : "#A8A8A6" }}>
                {checked}/{group.items.length}
              </span>
            </div>
            <div className="space-y-1">
              {group.items.map((it) => {
                const isDone = done.has(it.id);
                return (
                  <button key={it.id} type="button" onClick={() => toggle(it.id)}
                    className="w-full flex items-start gap-2.5 px-2 py-1.5 rounded-xl text-left active:bg-stone-50">
                    <span className="w-5 h-5 rounded-md flex-shrink-0 mt-0.5 flex items-center justify-center text-[11px] font-bold"
                      style={isDone
                        ? { backgroundColor: BRAND.primary, color: "white" }
                        : { border: "1.5px solid #D4D4D0", color: "transparent" }}>
                      ✓
                    </span>
                    <span className={`text-[13.5px] leading-relaxed ${isDone ? "line-through text-gray-400" : "text-gray-700"}`}>
                      {it.text}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}
