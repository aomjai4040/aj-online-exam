"use client";
/**
 * ScoreReportCard — ชวนน้องแจ้งคะแนนสอบหลังประกาศผล (Aj 2026-12-29)
 * วางบนหน้าคอร์ส + เมนูภาค ค · ยังไม่แจ้ง = โน้ตครีมชวนแจ้ง · แจ้งแล้ว = แถบเล็กแก้ไขได้
 */
import { useEffect, useState } from "react";
import Link from "next/link";
import { doc, getDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/lib/auth-context";
import type { ExamFieldKey } from "@/lib/exam-fields";
import { BRAND } from "@/lib/subjects";
import { SCORE_REPORT_OPEN, scoreDocId, type ScoreField } from "@/lib/score-report";

export default function ScoreReportCard({ field }: { field: ExamFieldKey }) {
  const { user } = useAuth();
  const open = (field === "moph" || field === "dcd") && SCORE_REPORT_OPEN[field];
  const [total, setTotal] = useState<number | null | undefined>(undefined); // undefined = กำลังเช็ค

  useEffect(() => {
    if (!user || !open) return;
    let cancelled = false;
    getDoc(doc(db, "scoreReports", scoreDocId(field as ScoreField, user.uid)))
      .then((d) => { if (!cancelled) setTotal(d.exists() ? Number(d.data()?.total ?? 0) : null); })
      .catch(() => { if (!cancelled) setTotal(null); });
    return () => { cancelled = true; };
  }, [user, open, field]);

  if (!user || !open || total === undefined) return null;
  const href = `/score-report?field=${field}`;

  if (total !== null) {
    return (
      <Link href={href} className="block rounded-xl px-3.5 py-2.5 mb-4 text-[12.5px]"
        style={{ backgroundColor: "#FFFDF5", border: "1px solid #F3EAD3", color: "#6B6B69" }}>
        แจ้งคะแนนกับพี่อ้อมแล้ว รวม <b style={{ color: BRAND.primary }}>{total}</b> คะแนน ขอบคุณนะคะ{" "}
        <span className="underline" style={{ color: BRAND.primary }}>แก้ไข</span>
      </Link>
    );
  }

  return (
    <div className="rounded-2xl px-4 py-4 mb-4"
      style={{ backgroundColor: "#FFFDF5", border: "1px solid #F3EAD3" }}>
      <p className="text-[14.5px] font-bold text-gray-900">ประกาศผลแล้ว ได้คะแนนเท่าไหร่บอกพี่หน่อยนะคะ</p>
      <p className="text-[13px] mt-1 leading-relaxed text-gray-700 pl-2.5"
        style={{ borderLeft: "2px solid #F3EAD3" }}>
        กรอกคะแนนภาค ข ภาค ค กับลำดับที่ได้ ระบบรวมคะแนนให้เอง
        พี่จะเอาของทุกคนมาสรุปเป็นแนวโน้มคะแนนให้รุ่นน้องได้ดู ไม่เปิดเผยชื่อค่ะ
      </p>
      <Link href={href}
        className="block w-full text-center py-3 mt-3 rounded-xl text-[14px] font-bold text-white active:scale-[0.98] transition-transform"
        style={{ backgroundColor: BRAND.primary }}>
        แจ้งคะแนนสอบ
      </Link>
    </div>
  );
}
