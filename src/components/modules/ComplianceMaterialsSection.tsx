import { useState } from "react";
import { trpc } from "@/providers/trpc";
import { mondayOf, parseDay, thisMondayStr, todayStr } from "@/lib/dates";
import {
  COMPLIANCE_MATERIAL_META,
  COMPLIANCE_MATERIAL_STATUSES,
  type ComplianceMaterialStatus,
} from "@contracts/crm";
import type { MoleculeKey } from "@contracts/dash";

const GRAS_TEMPLATES = [
  { title: "[01] 签署《保密协议》(NDA) 并填写《IN-TAKE》表", owner: "Adam" },
  { title: "[02] 取得美安康免费《初评报告》（含能否免毒理初判）", owner: "美安康 ACC" },
  { title: "[03] 召开线上商务会议（讲解初评报告、明确申报需求）", owner: "Adam / 美安康" },
  { title: "[04] 收到美安康《报价单》和《时间表》", owner: "美安康 ACC" },
  { title: "[05] 双方签署《服务合同》", owner: "Adam / 法务" },
  { title: "[06] 召开首次现场会议（审厂 + ACC三件套 + 书面确认法规路径）", owner: "项目组 / CDMO" },
  { title: "[06-07] 确认版生产工艺流程图 & 厂房/车间/仓库平面图", owner: "工艺 / CDMO" },
  { title: "[06-07] 原辅料、加工助剂、包材 FDA 食品级证明文件", owner: "采购 / 质量" },
  { title: "[06-07] cGMP & HACCP（21 CFR Part 117）体系审核与差距关闭", owner: "质量 / CDMO" },
  { title: "[07] ≥5 批中试/大试样品、COA 送检（USP/FCC/AOAC）、SPEC 及稳定性实验", owner: "研发 / 质检" },
  { title: "[07-08] 毒理方案 / 毒理 CRO（确认免做时选「免做/不适用」）", owner: "外部 CRO" },
  { title: "[07-08] 蛋白专项检测：体外消化 / PDCAAS / 过敏原筛查（按需）", owner: "研发 / 外检" },
  { title: "[08] 前半部分 Dossier 撰写 + 专家组可行性评估与差距分析", owner: "美安康 ACC" },
  { title: "[09] 补齐差距 → 完整 Dossier → 独立专家组 Self-GRAS 签批发证", owner: "美安康 / Adam" },
  { title: "[10] （按需）递交 FDA 并沟通答疑，完成 FDA GRAS 签批", owner: "美安康 / Adam" },
];

export function ComplianceMaterialsSection({
  complianceId,
  category,
  molecule,
  dossierTitle,
}: {
  complianceId: number;
  category: string;
  molecule?: string | null;
  dossierTitle?: string;
}) {
  const utils = trpc.useUtils();
  const { data: items = [] } = trpc.crm.compliance.material.list.useQuery({ complianceId });
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState("");
  const [owner, setOwner] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [docUrl, setDocUrl] = useState("");
  const [seeding, setSeeding] = useState(false);
  const [pushedIds, setPushedIds] = useState<number[]>([]);
  const [editing, setEditing] = useState<null | {
    id: number; title: string; owner: string; dueDate: string; docUrl: string; note: string;
  }>(null);

  const refresh = () => {
    void utils.crm.compliance.material.list.invalidate({ complianceId });
    void utils.crm.compliance.list.invalidate();
    void utils.ai.briefing.invalidate();
  };
  const create = trpc.crm.compliance.material.create.useMutation({
    onSuccess: () => {
      refresh();
      setTitle(""); setOwner(""); setDueDate(""); setDocUrl(""); setAdding(false);
    },
  });
  const update = trpc.crm.compliance.material.update.useMutation({ onSuccess: refresh });
  const remove = trpc.crm.compliance.material.remove.useMutation({ onSuccess: refresh });
  const createTask = trpc.task.create.useMutation({
    onSuccess: () => {
      void utils.task.listWeek.invalidate();
      void utils.task.counts.invalidate();
      void utils.task.listDated.invalidate();
      void utils.ai.briefing.invalidate();
    },
  });

  const seedGras = async () => {
    setSeeding(true);
    try {
      for (const tpl of GRAS_TEMPLATES) {
        await create.mutateAsync({ complianceId, title: tpl.title, owner: tpl.owner, status: "todo" });
      }
    } finally {
      setSeeding(false);
    }
  };
  const pushToTask = (m: (typeof items)[number]) => {
    const prefix = molecule ? `[${molecule} 法规]` : dossierTitle ? `[${dossierTitle.slice(0, 12)}]` : "[法规]";
    const weekOf = m.dueDate ? mondayOf(parseDay(m.dueDate)) : thisMondayStr();
    createTask.mutate(
      {
        title: `${prefix} ${m.title}`,
        weekOf,
        track: "regulatory",
        molecule: (molecule as MoleculeKey) || null,
        priority: 1,
        dueDate: m.dueDate ?? null,
      },
      { onSuccess: () => setPushedIds((prev) => (prev.includes(m.id) ? prev : [...prev, m.id])) },
    );
  };
  const today = todayStr();
  const activeItems = items.filter((i) => i.status !== "na");
  const naCnt = items.length - activeItems.length;
  const doneCnt = activeItems.filter((i) => i.status === "done").length;
  const pct = activeItems.length > 0 ? Math.round((doneCnt / activeItems.length) * 100) : 0;

  return (
    <section style={{ borderTop: "1px solid #F1F2F4", paddingTop: 12, marginTop: 10 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap", marginBottom: 6 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span style={{ fontSize: 12, fontWeight: 600, color: "#1F2128" }}>
            流程与材料清单 ({doneCnt}/{activeItems.length}{naCnt > 0 ? ` · ${naCnt}项免做` : ""})
          </span>
          {activeItems.length > 0 && (
            <span style={{ fontSize: 11, fontWeight: 600, color: pct === 100 ? "#138A53" : "#4B57E8", background: pct === 100 ? "#E7F7EF" : "#EEF2FF", padding: "1px 7px", borderRadius: 999 }}>
              {pct}%
            </span>
          )}
        </div>
        <div style={{ display: "flex", gap: 6 }}>
          {category === "regulatory" && items.length === 0 && (
            <button className="nbtn" style={{ fontSize: 11, padding: "3px 9px" }} disabled={seeding} onClick={() => void seedGras()}>
              {seeding ? "导入中…" : "一键导入美安康 GRAS 15步清单"}
            </button>
          )}
          <button className="nbtn" style={{ fontSize: 11, padding: "3px 9px" }} onClick={() => setAdding((v) => !v)}>
            {adding ? "取消" : "＋ 添加步骤/材料"}
          </button>
        </div>
      </div>
      <div style={{ fontSize: 11, color: "#6F767E", background: "#F8F9FB", padding: "5px 9px", borderRadius: 8, marginBottom: 8 }}>
        时间联动：直接给任意步骤设截止日期，到期前 <strong>14 天</strong>自动同步到「待办页顶部」，到期前 <strong>7 天</strong>进入「首页待处理预警」与「Slack 每日提醒」；也可点「→ 待办」一键转成周任务。
      </div>

      {adding && (
        <div style={{ display: "grid", gridTemplateColumns: "1.6fr 1fr 1fr auto", gap: 6, marginBottom: 10, padding: 10, borderRadius: 10, background: "#F8F9FB" }}>
          <input className="ninput" style={{ fontSize: 12 }} placeholder="材料名（如：毒理报告 / COA）*" value={title} onChange={(e) => setTitle(e.target.value)} />
          <input className="ninput" style={{ fontSize: 12 }} placeholder="责任方（如：外部CRO）" value={owner} onChange={(e) => setOwner(e.target.value)} />
          <input type="date" className="ninput" style={{ fontSize: 12 }} value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
          <button className="nbtn nbtn-accent" style={{ fontSize: 11 }} disabled={!title.trim() || create.isPending} onClick={() => create.mutate({ complianceId, title: title.trim(), owner: owner.trim() || null, dueDate: dueDate || null, docUrl: docUrl.trim() || null })}>
            保存
          </button>
          <input className="ninput" style={{ gridColumn: "1 / -1", fontSize: 12 }} placeholder="材料文件链接（Google Drive / 邮件，可选）" value={docUrl} onChange={(e) => setDocUrl(e.target.value)} />
        </div>
      )}

      {items.length === 0 ? (
        <div style={{ fontSize: 12, color: "#8B919A" }}>暂无材料准备清单，点击右上角添加具体材料或一键导入 GRAS 模板。</div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {items.map((m) => {
            const st = COMPLIANCE_MATERIAL_META[(m.status as ComplianceMaterialStatus) || "todo"] ?? COMPLIANCE_MATERIAL_META.todo;
            const isNa = m.status === "na";
            const overdue = m.status !== "done" && !isNa && m.dueDate != null && m.dueDate < today;
            const pushed = pushedIds.includes(m.id);
            const isEdit = editing?.id === m.id;
            return (
              <div key={m.id} style={{ display: "flex", flexDirection: "column", gap: 6, padding: "7px 10px", borderRadius: 9, background: overdue || m.status === "blocked" ? "#FDECEC" : "#F8F9FB", opacity: isNa ? 0.62 : 1, fontSize: 12 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap" }}>
                  <input
                    type="checkbox"
                    checked={m.status === "done"}
                    disabled={isNa}
                    onChange={(e) => update.mutate({ id: m.id, patch: { status: e.target.checked ? "done" : "in_progress" } })}
                    title={isNa ? "已标免做" : "标记齐备"}
                  />
                  <span style={{ fontWeight: 500, color: m.status === "done" || isNa ? "#8B919A" : "#1F2128", textDecoration: m.status === "done" || isNa ? "line-through" : "none" }}>
                    {m.title}
                  </span>
                  {m.owner && <span style={{ fontSize: 11, color: "#6F767E" }}>· {m.owner}</span>}
                  {m.note && <span style={{ fontSize: 11, color: "#4B5563", background: "#EEF0F4", padding: "1px 6px", borderRadius: 6 }}>{m.note}</span>}
                  {m.docUrl && <a href={m.docUrl} target="_blank" rel="noopener noreferrer" style={{ fontSize: 11, color: "#4B57E8" }}>文件 ↗</a>}
                  <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 5, flexWrap: "wrap" }}>
                    <input
                      type="date"
                      className="ninput"
                      title="设置截止日期（到期前自动进入待办/预警/Slack提醒）"
                      style={{ width: 122, fontSize: 11, padding: "2px 5px", color: overdue ? "#D64545" : m.dueDate ? "#1F2128" : "#9CA3AF", borderColor: overdue ? "#F5B5B5" : undefined }}
                      value={m.dueDate ?? ""}
                      onChange={(e) => update.mutate({ id: m.id, patch: { dueDate: e.target.value || null } })}
                    />
                    {m.status !== "done" && !isNa && (
                      <button
                        className="nbtn"
                        style={{ fontSize: 10.5, padding: "2px 7px", color: pushed ? "#138A53" : "#4B57E8", background: pushed ? "#E7F7EF" : "#EEF2FF", borderColor: "transparent" }}
                        disabled={createTask.isPending}
                        onClick={() => pushToTask(m)}
                        title="推送一条任务到本周/对应周待办清单"
                      >
                        {pushed ? "✓ 已推待办" : "→ 待办"}
                      </button>
                    )}
                    <select
                      className="nselect"
                      style={{ width: 92, fontSize: 11, padding: "2px 6px", color: st.color, background: st.bg, borderColor: "transparent" }}
                      value={m.status}
                      onChange={(e) => update.mutate({ id: m.id, patch: { status: e.target.value as ComplianceMaterialStatus } })}
                    >
                      {COMPLIANCE_MATERIAL_STATUSES.map((s) => <option key={s} value={s}>{COMPLIANCE_MATERIAL_META[s].zh}</option>)}
                    </select>
                    <button
                      className="nicon"
                      style={{ fontSize: 11, color: "#6F767E" }}
                      title="编辑责任人/时间备注/链接"
                      onClick={() => setEditing(isEdit ? null : {
                        id: m.id, title: m.title, owner: m.owner ?? "", dueDate: m.dueDate ?? "", docUrl: m.docUrl ?? "", note: m.note ?? "",
                      })}
                    >
                      ✎
                    </button>
                    <button className="nicon" style={{ fontSize: 12, color: "#8B919A" }} title="删除材料" onClick={() => remove.mutate({ id: m.id })}>×</button>
                  </div>
                </div>
                {isEdit && editing && (
                  <div style={{ display: "grid", gridTemplateColumns: "1.4fr 0.8fr 1fr auto", gap: 6, paddingTop: 6, borderTop: "1px dashed #E5E7EB" }}>
                    <input className="ninput" style={{ fontSize: 11.5 }} placeholder="步骤名称" value={editing.title} onChange={(e) => setEditing({ ...editing, title: e.target.value })} />
                    <input className="ninput" style={{ fontSize: 11.5 }} placeholder="责任方" value={editing.owner} onChange={(e) => setEditing({ ...editing, owner: e.target.value })} />
                    <input className="ninput" style={{ fontSize: 11.5 }} placeholder="具体时间点/备注（如 周三 14:00 线上会）" value={editing.note} onChange={(e) => setEditing({ ...editing, note: e.target.value })} />
                    <div style={{ display: "flex", gap: 4 }}>
                      <button className="nbtn nbtn-accent" style={{ fontSize: 11, padding: "2px 8px" }} onClick={() => {
                        update.mutate({
                          id: editing.id,
                          patch: {
                            title: editing.title.trim() || m.title,
                            owner: editing.owner.trim() || null,
                            note: editing.note.trim() || null,
                            docUrl: editing.docUrl.trim() || null,
                          },
                        });
                        setEditing(null);
                      }}>保存</button>
                      <button className="nbtn" style={{ fontSize: 11, padding: "2px 6px" }} onClick={() => setEditing(null)}>取消</button>
                    </div>
                    <input className="ninput" style={{ gridColumn: "1 / -1", fontSize: 11.5 }} placeholder="文件链接（Google Drive / 邮件，可选）" value={editing.docUrl} onChange={(e) => setEditing({ ...editing, docUrl: e.target.value })} />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
