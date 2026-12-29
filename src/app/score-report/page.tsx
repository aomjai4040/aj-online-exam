"use client";
/**
 * /score-report — น้องแจ้งคะแนนภาค ข + ภาค ค + ลำดับที่ หลังประกาศผล (Aj 2026-12-29)
 * ระบบรวมคะแนนให้ + ถามพื้นหลังแบบแตะตอบ — Aj สรุปทำ info ที่ /admin/score-reports
 * แจ้งซ้ำ = แก้ของเดิม (หนึ่งเอกสารต่อสนามต่อคน)
 */
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { doc, getDoc, serverTimestamp, setDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/lib/auth-context";
import { useLoginGuard } from "@/lib/use-login-guard";
import { getUserCourses } from "@/lib/activation";
import { getActiveField } from "@/lib/active-field";
import { FIELD_SHORT } from "@/lib/exam-fields";
import { BRAND } from "@/lib/subjects";
import AccessGuardSpinner from "@/components/AccessGuardSpinner";
import BottomNav from "@/components/BottomNav";
import {
  SCORE_FIELDS, SCORE_MAX, SCORE_REPORT_OPEN, activeQuestions, answersComplete,
  parseScore, parseRank, pruneAnswers, scoreDocId,
  type FinalResult, type ScoreAnswers, type ScoreField,
} from "@/lib/score-report";

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0$/, ""));

export default function ScoreReportPage() {
  const guard = useLoginGuard();
  const { user } = useAuth();

  const openFields = SCORE_FIELDS.filter((f) => SCORE_REPORT_OPEN[f]);
  const [field, setField] = useState<ScoreField>(openFields[0] ?? "moph");
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("field");
    const pref = q === "dcd" || q === "moph" ? q : getActiveField();
    if ((pref === "moph" || pref === "dcd") && SCORE_REPORT_OPEN[pref]) setField(pref);
  }, []);

  const [partB, setPartB]       = useState("");
  const [partC, setPartC]       = useState("");
  const [result, setResult]     = useState<FinalResult | "">("");
  const [rank, setRank]         = useState("");
  const [listSize, setListSize] = useState("");
  const [unit, setUnit]         = useState("");
  const [answers, setAnswers]   = useState<ScoreAnswers>({});
  const [consent, setConsent]   = useState(false);

  const [loaded, setLoaded] = useState(false);
  const [hadReport, setHadReport] = useState(false);
  const [busy, setBusy]   = useState(false);
  const [err, setErr]     = useState("");
  const [done, setDone]   = useState(false);

  // โหลดของเดิมของสนามนี้ (แก้ไขได้) — สลับสนามแล้วโหลดใหม่
  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    setLoaded(false); setDone(false); setErr("");
    getDoc(doc(db, "scoreReports", scoreDocId(field, user.uid)))
      .then((d) => {
        if (cancelled) return;
        const x = d.data();
        setHadReport(d.exists());
        setPartB(x?.partB != null ? String(x.partB) : "");
        setPartC(x?.partC != null ? String(x.partC) : "");
        setResult((x?.result as FinalResult) ?? "");
        setRank(x?.rank != null ? String(x.rank) : "");
        setListSize(x?.listSize != null ? String(x.listSize) : "");
        setUnit(String(x?.unit ?? ""));
        setAnswers((x?.answers as ScoreAnswers) ?? {});
        setConsent(x?.consent === true);
      })
      .catch(() => { if (!cancelled) setHadReport(false); })
      .finally(() => { if (!cancelled) setLoaded(true); });
    return () => { cancelled = true; };
  }, [user, field]);

  const max = SCORE_MAX[field];
  const b = parseScore(partB, max.partB);
  const c = parseScore(partC, max.partC);
  const total = b !== null && c !== null ? Math.round((b + c) * 100) / 100 : null;
  const rankN = parseRank(rank);
  const listN = listSize.trim() ? parseRank(listSize) : null;

  const questions = useMemo(() => activeQuestions(answers), [answers]);

  function pick(qid: string, value: string, multi?: boolean, maxPick?: number) {
    setAnswers((prev) => {
      if (!multi) return { ...prev, [qid]: value };
      const cur = Array.isArray(prev[qid]) ? (prev[qid] as string[]) : [];
      const next = cur.includes(value) ? cur.filter((v) => v !== value)
        : maxPick && cur.length >= maxPick ? cur : [...cur, value];
      return { ...prev, [qid]: next };
    });
  }

  /** ข้อแรกที่ยังขาด — บอกน้องตรง ๆ ว่าติดตรงไหน */
  function missing(): string {
    if (b === null) return `กรอกคะแนนภาค ข เป็นตัวเลข 0–${max.partB}`;
    if (c === null) return `กรอกคะแนนภาค ค เป็นตัวเลข 0–${max.partC}`;
    if (!result) return "เลือกผลสอบรอบนี้";
    if (result === "listed" && rankN === null) return "กรอกลำดับที่ขึ้นบัญชี";
    if (listSize.trim() && listN === null) return "จำนวนคนขึ้นบัญชีต้องเป็นตัวเลข";
    if (listN !== null && rankN !== null && rankN > listN) return "ลำดับที่มากกว่าจำนวนคนขึ้นบัญชีทั้งหมด ลองเช็คอีกครั้งนะคะ";
    if (!answersComplete(answers)) {
      const q = questions.find((q) => {
        const v = answers[q.id];
        return Array.isArray(v) ? v.length === 0 : !v;
      });
      return q ? `ตอบข้อ "${q.title}"` : "ตอบคำถามให้ครบ";
    }
    if (!consent) return "ติ๊กยินยอมให้ใช้ข้อมูลก่อนส่ง";
    return "";
  }
  const blocker = missing();

  async function submit() {
    if (!user || busy) return;
    if (blocker) { setErr(blocker); return; }
    setBusy(true); setErr("");
    try {
      const courses = await getUserCourses(user.uid)
        .then((cs) => cs.map((x) => String(x.courseId ?? "").toLowerCase()))
        .catch(() => [] as string[]);
      await setDoc(doc(db, "scoreReports", scoreDocId(field, user.uid)), {
        uid:         user.uid,
        email:       user.email ?? "",
        displayName: user.displayName ?? "",
        field,
        partB:       b,
        partC:       c,
        total,
        result,
        rank:        result === "listed" ? rankN : null,
        listSize:    result === "listed" ? listN : null,
        unit:        unit.trim().slice(0, 80),
        answers:     pruneAnswers(answers),
        courses,
        consent:     true,
        updatedAt:   serverTimestamp(),
        ...(hadReport ? {} : { createdAt: serverTimestamp() }),
      }, { merge: true });
      setHadReport(true);
      setDone(true);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch {
      setErr("ส่งไม่สำเร็จ ลองใหม่อีกครั้งนะคะ");
    } finally { setBusy(false); }
  }

  if (guard !== "allowed") return <AccessGuardSpinner />;

  const inputCls = "w-full rounded-xl px-3.5 py-3 text-[16px] font-semibold text-gray-900 bg-white outline-none focus:ring-2";

  return (
    <div className="min-h-screen bg-stone-50 pb-28">
      <div className="max-w-lg mx-auto px-5 pt-6">

        <h1 className="text-[21px] font-bold text-gray-900">แจ้งคะแนนสอบกับพี่อ้อม</h1>
        <p className="text-[13px] mt-1 leading-relaxed" style={{ color: "#7A7A78" }}>
          ประกาศผลแล้ว มาบอกพี่หน่อยนะคะว่าได้คะแนนเท่าไหร่
          พี่จะรวมของทุกคนมาทำสรุปแนวโน้มคะแนนให้รุ่นต่อไปได้ดูกัน
          ใช้เวลาไม่ถึง 2 นาที และไม่เปิดเผยชื่อใครแน่นอนค่ะ
        </p>

        {/* สนาม */}
        {openFields.length > 1 && (
          <div className="flex gap-1.5 mt-4">
            {openFields.map((f) => (
              <button key={f} type="button" onClick={() => setField(f)}
                className="px-4 py-2 rounded-full text-[13px] font-bold transition-colors"
                style={field === f
                  ? { backgroundColor: BRAND.primary, color: "white" }
                  : { backgroundColor: "white", color: "#6B7280", border: "1px solid #E0DFDC" }}>
                สนาม {FIELD_SHORT[f]}
              </button>
            ))}
          </div>
        )}

        {done && (
          <div className="rounded-2xl px-4 py-4 mt-4"
            style={{ backgroundColor: "#FFFDF5", border: "1px solid #F3EAD3" }}>
            <p className="text-[15px] font-bold text-gray-900">ขอบคุณมากนะคะ บันทึกแล้ว</p>
            <p className="text-[13px] mt-1 leading-relaxed text-gray-700">
              คะแนนรวมของน้องสนาม {FIELD_SHORT[field]} คือ{" "}
              <b style={{ color: BRAND.primary }}>{total !== null ? fmt(total) : "-"}</b>{" "}
              จาก {max.partB + max.partC} คะแนน
              {result === "listed" && rankN !== null && <> ขึ้นบัญชีลำดับที่ <b>{rankN}</b></>}
              {" "}ถ้าพิมพ์อะไรผิด แก้ด้านล่างแล้วกดส่งใหม่ได้เลยค่ะ
            </p>
            <Link href="/" className="inline-block mt-2.5 text-[13px] font-semibold underline"
              style={{ color: BRAND.primary }}>
              กลับหน้าคอร์ส
            </Link>
          </div>
        )}

        {!loaded ? (
          <p className="text-[13px] text-center py-10" style={{ color: "#A8A8A6" }}>กำลังโหลด…</p>
        ) : (
          <>
            {/* ── คะแนน ── */}
            <div className="card-elev px-4 py-4 mt-4">
              <p className="text-[14.5px] font-bold text-gray-900 mb-3">คะแนนที่ได้</p>
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-[12.5px] font-semibold text-gray-600">ภาค ข (เต็ม {max.partB})</span>
                  <input inputMode="decimal" value={partB} onChange={(e) => setPartB(e.target.value)}
                    placeholder="เช่น 72.5" className={`${inputCls} mt-1`}
                    style={{ border: `1.5px solid ${partB && b === null ? "#FCA5A5" : "#E0DFDC"}` }} />
                </label>
                <label className="block">
                  <span className="text-[12.5px] font-semibold text-gray-600">ภาค ค (เต็ม {max.partC})</span>
                  <input inputMode="decimal" value={partC} onChange={(e) => setPartC(e.target.value)}
                    placeholder="เช่น 85" className={`${inputCls} mt-1`}
                    style={{ border: `1.5px solid ${partC && c === null ? "#FCA5A5" : "#E0DFDC"}` }} />
                </label>
              </div>
              <div className="rounded-xl px-3.5 py-3 mt-3 flex items-baseline justify-between"
                style={{ backgroundColor: "#EBF5F3" }}>
                <span className="text-[13px] font-semibold" style={{ color: BRAND.primary }}>คะแนนรวม ข + ค</span>
                <span>
                  <span className="text-[22px] font-extrabold" style={{ color: BRAND.primary }}>
                    {total !== null ? fmt(total) : "–"}
                  </span>
                  <span className="text-[12.5px] ml-1" style={{ color: "#5B8F87" }}>
                    / {max.partB + max.partC}
                  </span>
                </span>
              </div>
            </div>

            {/* ── ผล + ลำดับ ── */}
            <div className="card-elev px-4 py-4 mt-3">
              <p className="text-[14.5px] font-bold text-gray-900 mb-2.5">ผลสอบรอบนี้</p>
              <div className="grid grid-cols-2 gap-2">
                {([["listed", "ขึ้นบัญชีผู้สอบได้"], ["not_listed", "ไม่ได้ขึ้นบัญชี"]] as [FinalResult, string][]).map(([v, l]) => (
                  <button key={v} type="button" onClick={() => setResult(v)}
                    className="py-2.5 rounded-xl text-[13.5px] font-bold transition-colors"
                    style={result === v
                      ? { backgroundColor: BRAND.primary, color: "white" }
                      : { backgroundColor: "white", color: "#4B5563", border: "1px solid #E0DFDC" }}>
                    {l}
                  </button>
                ))}
              </div>
              {result === "listed" && (
                <div className="grid grid-cols-2 gap-3 mt-3">
                  <label className="block">
                    <span className="text-[12.5px] font-semibold text-gray-600">ลำดับที่</span>
                    <input inputMode="numeric" value={rank} onChange={(e) => setRank(e.target.value)}
                      placeholder="เช่น 12" className={`${inputCls} mt-1`}
                      style={{ border: `1.5px solid ${rank && rankN === null ? "#FCA5A5" : "#E0DFDC"}` }} />
                  </label>
                  <label className="block">
                    <span className="text-[12.5px] font-semibold text-gray-600">ขึ้นบัญชีทั้งหมดกี่คน</span>
                    <input inputMode="numeric" value={listSize} onChange={(e) => setListSize(e.target.value)}
                      placeholder="ถ้ารู้" className={`${inputCls} mt-1`}
                      style={{ border: `1.5px solid ${listSize && listN === null ? "#FCA5A5" : "#E0DFDC"}` }} />
                  </label>
                </div>
              )}
              <label className="block mt-3">
                <span className="text-[12.5px] font-semibold text-gray-600">จังหวัดหรือหน่วยงานที่เลือกสอบ (ไม่บังคับ)</span>
                <input value={unit} onChange={(e) => setUnit(e.target.value)} maxLength={80}
                  placeholder={field === "dcd" ? "เช่น สคร.7 ขอนแก่น" : "เช่น สสจ.ขอนแก่น"}
                  className="w-full rounded-xl px-3.5 py-3 text-[15px] text-gray-900 bg-white outline-none mt-1"
                  style={{ border: "1.5px solid #E0DFDC" }} />
              </label>
            </div>

            {/* ── พื้นหลัง ── */}
            {questions.map((q) => {
              const cur = answers[q.id];
              return (
                <div key={q.id} className="card-elev px-4 py-4 mt-3">
                  <p className="text-[14.5px] font-bold text-gray-900">{q.title}</p>
                  {q.sub && <p className="text-[12px] mt-0.5" style={{ color: "#A8A8A6" }}>{q.sub}</p>}
                  <div className="flex flex-wrap gap-2 mt-2.5">
                    {q.choices.map((ch) => {
                      const on = Array.isArray(cur) ? cur.includes(ch.value) : cur === ch.value;
                      return (
                        <button key={ch.value} type="button"
                          onClick={() => pick(q.id, ch.value, q.multi, q.max)}
                          className="px-3.5 py-2 rounded-xl text-[13px] font-semibold text-left transition-colors"
                          style={on
                            ? { backgroundColor: "#EBF5F3", color: BRAND.primary, border: `1.5px solid ${BRAND.primary}` }
                            : { backgroundColor: "white", color: "#4B5563", border: "1.5px solid #E0DFDC" }}>
                          {ch.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}

            {/* ── ยินยอม + ส่ง ── */}
            <label className="flex items-start gap-2.5 mt-4 px-1 cursor-pointer">
              <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)}
                className="mt-1 w-4 h-4 flex-shrink-0" style={{ accentColor: BRAND.primary }} />
              <span className="text-[12.5px] leading-relaxed text-gray-600">
                ยินยอมให้พี่อ้อมนำคะแนนและข้อมูลนี้ไปสรุปเป็นภาพรวมแบบไม่ระบุชื่อ
                เพื่อทำข้อมูลแนวโน้มคะแนนให้น้องรุ่นต่อไป
              </span>
            </label>

            {err && <p className="text-[13px] mt-3 text-center" style={{ color: "#DC2626" }}>{err}</p>}

            <button type="button" onClick={submit} disabled={busy}
              className="w-full py-3.5 mt-4 rounded-xl text-[15px] font-bold text-white active:scale-[0.98] transition-transform disabled:opacity-60"
              style={{ backgroundColor: blocker ? "#9CC9C2" : BRAND.primary }}>
              {busy ? "กำลังส่ง…" : hadReport ? "บันทึกการแก้ไข" : "ส่งคะแนนให้พี่อ้อม"}
            </button>
            {blocker && !err && (
              <p className="text-[12px] mt-2 text-center" style={{ color: "#A8A8A6" }}>{blocker}</p>
            )}
          </>
        )}
      </div>
      <BottomNav />
    </div>
  );
}
