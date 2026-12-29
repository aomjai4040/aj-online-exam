"use client";
/**
 * /admin/score-reports — คะแนนสอบจริงที่น้องแจ้ง (Aj 2026-12-29: ทำ info แนวโน้มคะแนน)
 *
 * ภาพรวม → การกระจายคะแนนรวม → เทียบค่าเฉลี่ยตามพื้นหลัง (จบตรงสาย ประสบการณ์ ฯลฯ)
 * → รายคน · ปุ่ม CSV เปิดใน Excel/Sheets ได้เลย (ภาษาไทยไม่เพี้ยน)
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { collection, getDocs } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { BRAND } from "@/lib/subjects";
import { FIELD_SHORT } from "@/lib/exam-fields";
import {
  SCORE_FIELDS, SCORE_MAX, SCORE_QUESTIONS, LEARNER_GROUP_LABEL, learnerGroup,
  type ScoreAnswers, type ScoreField, type LearnerGroup,
} from "@/lib/score-report";

interface Row {
  email: string; name: string; field: ScoreField;
  partB: number; partC: number; total: number;
  result: string; rank: number | null; listSize: number | null; unit: string;
  answers: ScoreAnswers; group: LearnerGroup; at: string;
}

const avg = (xs: number[]) => xs.length ? Math.round((xs.reduce((s, x) => s + x, 0) / xs.length) * 10) / 10 : null;
const show = (n: number | null) => (n === null ? "–" : String(n));

function choiceLabel(qid: string, v: string): string {
  return SCORE_QUESTIONS.find((q) => q.id === qid)?.choices.find((c) => c.value === v)?.label ?? v;
}

/** แยกกลุ่มแล้วสรุป n / เฉลี่ย ข ค รวม / % ขึ้นบัญชี / ลำดับเฉลี่ย */
function summarize(rows: Row[], keyOf: (r: Row) => string[]) {
  const by = new Map<string, Row[]>();
  for (const r of rows) for (const k of keyOf(r)) (by.get(k) ?? by.set(k, []).get(k)!).push(r);
  return [...by.entries()].map(([k, rs]) => ({
    key: k, n: rs.length,
    b: avg(rs.map((r) => r.partB)), c: avg(rs.map((r) => r.partC)), t: avg(rs.map((r) => r.total)),
    listedPct: Math.round((rs.filter((r) => r.result === "listed").length / rs.length) * 100),
  })).sort((a, b) => (b.t ?? 0) - (a.t ?? 0));
}

export default function AdminScoreReportsPage() {
  const [all, setAll] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [field, setField] = useState<ScoreField>("moph");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const snap = await getDocs(collection(db, "scoreReports"));
      setAll(snap.docs.map((d) => {
        const x = d.data();
        const f = (x.field === "dcd" ? "dcd" : "moph") as ScoreField;
        return {
          email: String(x.email ?? ""), name: String(x.displayName ?? ""), field: f,
          partB: Number(x.partB ?? 0), partC: Number(x.partC ?? 0), total: Number(x.total ?? 0),
          result: String(x.result ?? ""), rank: x.rank ?? null, listSize: x.listSize ?? null,
          unit: String(x.unit ?? ""), answers: (x.answers ?? {}) as ScoreAnswers,
          group: learnerGroup(f, Array.isArray(x.courses) ? x.courses : []),
          at: x.updatedAt?.toDate?.()?.toLocaleString("th-TH", { timeZone: "Asia/Bangkok" }) ?? "",
        };
      }));
    } catch (e) { console.error(e); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const rows = useMemo(() => all.filter((r) => r.field === field)
    .sort((a, b) => {
      // ขึ้นบัญชีเรียงตามลำดับที่ก่อน แล้วตามคะแนนรวม
      if ((a.result === "listed") !== (b.result === "listed")) return a.result === "listed" ? -1 : 1;
      if (a.rank !== null && b.rank !== null && a.rank !== b.rank) return a.rank - b.rank;
      return b.total - a.total;
    }), [all, field]);

  const max = SCORE_MAX[field];
  const listed = rows.filter((r) => r.result === "listed");
  const totals = rows.map((r) => r.total);

  // การกระจายคะแนนรวม ช่วงละ 10% ของคะแนนเต็ม
  const full = max.partB + max.partC;
  const step = full / 10;
  const buckets = Array.from({ length: 10 }, (_, i) => {
    const lo = i * step, hi = (i + 1) * step;
    const inB = rows.filter((r) => r.total >= lo && (i === 9 ? r.total <= hi : r.total < hi));
    return { label: `${Math.round(lo)}–${Math.round(hi)}`, n: inB.length, listed: inB.filter((r) => r.result === "listed").length };
  }).filter((b, i, arr) => b.n > 0 || arr.slice(0, i).some((x) => x.n > 0) && arr.slice(i).some((x) => x.n > 0));
  const bucketMax = Math.max(1, ...buckets.map((b) => b.n));

  function downloadCsv() {
    const qs = SCORE_QUESTIONS;
    const head = ["สนาม", "อีเมล", "ชื่อ", "ภาค ข", "ภาค ค", "รวม", "ผล", "ลำดับที่", "ขึ้นบัญชีทั้งหมด",
      "จังหวัด/หน่วย", "กลุ่มผู้เรียน", ...qs.map((q) => q.title), "แจ้งเมื่อ"];
    const lines = rows.map((r) => [
      FIELD_SHORT[r.field], r.email, r.name, r.partB, r.partC, r.total,
      r.result === "listed" ? "ขึ้นบัญชี" : "ไม่ได้ขึ้นบัญชี", r.rank ?? "", r.listSize ?? "", r.unit,
      LEARNER_GROUP_LABEL[r.group],
      ...qs.map((q) => {
        const v = r.answers[q.id];
        return Array.isArray(v) ? v.map((x) => choiceLabel(q.id, x)).join(" / ") : v ? choiceLabel(q.id, v) : "";
      }),
      r.at,
    ]);
    const esc = (v: unknown) => `"${String(v).replace(/"/g, '""')}"`;
    const csv = "\uFEFF" + [head, ...lines].map((l) => l.map(esc).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url; a.download = `score-reports-${field}.csv`; a.click();
    URL.revokeObjectURL(url);
  }

  const groupTables: { title: string; data: ReturnType<typeof summarize>; label: (k: string) => string }[] = [
    { title: "กลุ่มผู้เรียน", data: summarize(rows, (r) => [r.group]), label: (k) => LEARNER_GROUP_LABEL[k as LearnerGroup] },
    { title: "ผลสอบ", data: summarize(rows, (r) => [r.result]), label: (k) => k === "listed" ? "ขึ้นบัญชี" : "ไม่ได้ขึ้นบัญชี" },
    ...SCORE_QUESTIONS.map((q) => ({
      title: q.title,
      data: summarize(rows.filter((r) => r.answers[q.id]), (r) => {
        const v = r.answers[q.id];
        return Array.isArray(v) ? v : [String(v)];
      }),
      label: (k: string) => choiceLabel(q.id, k),
    })),
  ];

  return (
    <div className="min-h-screen" style={{ backgroundColor: "#F5FAF9" }}>
      <div className="max-w-4xl mx-auto px-5 pt-6 pb-16">

        <div className="flex items-start justify-between gap-3 mb-4">
          <div>
            <h1 className="text-[19px] font-bold text-gray-900">คะแนนสอบที่น้องแจ้ง</h1>
            <p className="text-[13px] mt-0.5" style={{ color: "#A8A8A6" }}>
              ลิงก์ให้น้องกรอก: aj-exam-online.vercel.app/score-report
            </p>
          </div>
          <div className="flex gap-2">
            <button onClick={downloadCsv} disabled={!rows.length}
              className="text-[12px] font-semibold px-3 py-1.5 rounded-lg disabled:opacity-40 text-white"
              style={{ backgroundColor: BRAND.primary }}>
              โหลด CSV
            </button>
            <button onClick={load} disabled={loading}
              className="text-[12px] font-semibold px-3 py-1.5 rounded-lg disabled:opacity-50"
              style={{ backgroundColor: "#EBF5F3", color: BRAND.primary }}>
              {loading ? "กำลังโหลด…" : "รีเฟรช"}
            </button>
          </div>
        </div>

        <div className="flex gap-1.5 mb-4">
          {SCORE_FIELDS.map((f) => (
            <button key={f} onClick={() => setField(f)}
              className="px-4 py-1.5 rounded-full text-[13px] font-bold"
              style={field === f ? { backgroundColor: BRAND.primary, color: "white" }
                : { backgroundColor: "white", color: "#6B7280", border: "1px solid #E0DFDC" }}>
              {FIELD_SHORT[f]} · {all.filter((r) => r.field === f).length}
            </button>
          ))}
        </div>

        {rows.length === 0 ? (
          <div className="bg-white rounded-2xl p-10 text-center" style={{ border: "1px solid #EBEBEA" }}>
            <p className="text-[15px] font-semibold text-gray-800">{loading ? "กำลังโหลด…" : "ยังไม่มีน้องแจ้งคะแนนสนามนี้"}</p>
          </div>
        ) : (
          <>
            {/* ภาพรวม */}
            <div className="grid grid-cols-2 md:grid-cols-5 gap-2.5 mb-4">
              {[
                { l: "คนแจ้ง", v: rows.length },
                { l: "ขึ้นบัญชี", v: listed.length },
                { l: `เฉลี่ยภาค ข /${max.partB}`, v: show(avg(rows.map((r) => r.partB))) },
                { l: `เฉลี่ยภาค ค /${max.partC}`, v: show(avg(rows.map((r) => r.partC))) },
                { l: `เฉลี่ยรวม /${full}`, v: show(avg(totals)) },
              ].map((k) => (
                <div key={k.l} className="bg-white rounded-2xl p-4" style={{ border: "1px solid #EBEBEA" }}>
                  <div className="text-[22px] font-extrabold leading-none mb-1" style={{ color: BRAND.primary }}>{k.v}</div>
                  <div className="text-[12px] font-semibold text-gray-500">{k.l}</div>
                </div>
              ))}
            </div>
            {listed.length > 0 && (
              <p className="text-[12.5px] mb-4 text-gray-600">
                คนที่ขึ้นบัญชี คะแนนรวมต่ำสุด <b>{Math.min(...listed.map((r) => r.total))}</b>
                {" "}เฉลี่ย <b>{show(avg(listed.map((r) => r.total)))}</b>
                {" "}สูงสุด <b>{Math.max(...listed.map((r) => r.total))}</b>
              </p>
            )}

            {/* การกระจายคะแนนรวม */}
            <div className="bg-white rounded-2xl p-5 mb-3" style={{ border: "1px solid #EBEBEA" }}>
              <p className="text-[14.5px] font-bold text-gray-900 mb-3">การกระจายคะแนนรวม</p>
              {buckets.map((bk) => (
                <div key={bk.label} className="flex items-center gap-3 mb-1.5">
                  <span className="w-16 text-[12px] text-gray-600 flex-shrink-0">{bk.label}</span>
                  <div className="flex-1 h-4 rounded" style={{ backgroundColor: "#F3F2F0" }}>
                    <div className="h-full rounded" style={{ width: `${(bk.n / bucketMax) * 100}%`, backgroundColor: "#8ECFBF" }} />
                  </div>
                  <span className="w-24 text-[12px] text-right text-gray-600 flex-shrink-0">
                    {bk.n} คน{bk.listed ? ` · ขึ้นบัญชี ${bk.listed}` : ""}
                  </span>
                </div>
              ))}
            </div>

            {/* เทียบตามพื้นหลัง */}
            {groupTables.filter((g) => g.data.length > 0).map((g) => (
              <div key={g.title} className="bg-white rounded-2xl p-5 mb-3" style={{ border: "1px solid #EBEBEA" }}>
                <p className="text-[14.5px] font-bold text-gray-900 mb-2">{g.title}</p>
                <table className="w-full text-[12.5px]">
                  <thead>
                    <tr className="text-left" style={{ color: "#A8A8A6" }}>
                      <th className="font-semibold py-1">กลุ่ม</th>
                      <th className="font-semibold py-1 text-right">คน</th>
                      <th className="font-semibold py-1 text-right">ข</th>
                      <th className="font-semibold py-1 text-right">ค</th>
                      <th className="font-semibold py-1 text-right">รวม</th>
                      <th className="font-semibold py-1 text-right">ขึ้นบัญชี</th>
                    </tr>
                  </thead>
                  <tbody>
                    {g.data.map((d) => (
                      <tr key={d.key} style={{ borderTop: "1px solid #F3F2F0" }}>
                        <td className="py-1.5 pr-2 text-gray-800">{g.label(d.key)}</td>
                        <td className="py-1.5 text-right text-gray-600">{d.n}</td>
                        <td className="py-1.5 text-right text-gray-600">{show(d.b)}</td>
                        <td className="py-1.5 text-right text-gray-600">{show(d.c)}</td>
                        <td className="py-1.5 text-right font-bold" style={{ color: BRAND.primary }}>{show(d.t)}</td>
                        <td className="py-1.5 text-right text-gray-600">{d.listedPct}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ))}

            {/* รายคน */}
            <div className="bg-white rounded-2xl p-5 mb-3 overflow-x-auto" style={{ border: "1px solid #EBEBEA" }}>
              <p className="text-[14.5px] font-bold text-gray-900 mb-2">รายคน ({rows.length})</p>
              <table className="w-full text-[12.5px] min-w-[640px]">
                <thead>
                  <tr className="text-left" style={{ color: "#A8A8A6" }}>
                    <th className="font-semibold py-1">อีเมล</th>
                    <th className="font-semibold py-1 text-right">ข</th>
                    <th className="font-semibold py-1 text-right">ค</th>
                    <th className="font-semibold py-1 text-right">รวม</th>
                    <th className="font-semibold py-1 text-right">ลำดับ</th>
                    <th className="font-semibold py-1 pl-3">หน่วย</th>
                    <th className="font-semibold py-1 pl-3">กลุ่ม</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.email + r.field} style={{ borderTop: "1px solid #F3F2F0" }}>
                      <td className="py-1.5 pr-2 text-gray-800 truncate max-w-[220px]">{r.email}</td>
                      <td className="py-1.5 text-right text-gray-600">{r.partB}</td>
                      <td className="py-1.5 text-right text-gray-600">{r.partC}</td>
                      <td className="py-1.5 text-right font-bold" style={{ color: BRAND.primary }}>{r.total}</td>
                      <td className="py-1.5 text-right text-gray-600">
                        {r.result === "listed" ? `${r.rank ?? "?"}${r.listSize ? `/${r.listSize}` : ""}` : "ไม่ขึ้น"}
                      </td>
                      <td className="py-1.5 pl-3 text-gray-600">{r.unit || "–"}</td>
                      <td className="py-1.5 pl-3 text-gray-500">{LEARNER_GROUP_LABEL[r.group]}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        <Link href="/admin" className="btn-secondary w-full py-3 text-[14px] block text-center mt-5">
          ← กลับ Admin
        </Link>
      </div>
    </div>
  );
}
