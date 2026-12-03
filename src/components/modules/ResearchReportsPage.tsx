import { useMemo, useState } from "react";
import { BookOpen, ExternalLink, FolderOpen, Layers, Plus, Scale } from "lucide-react";
import { trpc } from "@/providers/trpc";
import {
  RESEARCH_CATEGORIES,
  RESEARCH_CATEGORY_META,
  RESEARCH_MOLECULES,
  RESEARCH_SOURCE_META,
  RESEARCH_SOURCE_TYPES,
  RESEARCH_STATUSES,
  RESEARCH_STATUS_META,
  type ResearchCategory,
  type ResearchMolecule,
  type ResearchSourceType,
  type ResearchStatus,
} from "@contracts/crm";

const MOL_LABEL: Record<string, string> = {
  bLF: "bLF",
  hOPN: "hOPN",
  BLG: "BLG",
  CHASSIS: "菌株/底盘",
  MULTI: "多分子",
  GENERAL: "通用",
};

const CORE_CATS: ResearchCategory[] = [
  "01_strategy",
  "02_platform",
  "03_molecules",
  "04_markets",
  "05_regulatory",
  "06_companies",
  "08_databases",
];

type TreeSelection = "core" | ResearchCategory;

export function ResearchReportsPage({ isAdmin }: { isAdmin: boolean }) {
  const utils = trpc.useUtils();
  const { data: rows = [], isLoading } = trpc.crm.researchReport.list.useQuery();

  const [selected, setSelected] = useState<TreeSelection>("core");
  const [molFilter, setMolFilter] = useState<"all" | ResearchMolecule>("all");
  const [showArchived, setShowArchived] = useState(false);
  const [search, setSearch] = useState("");
  const [showAdd, setShowAdd] = useState(false);

  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<ResearchCategory>("03_molecules");
  const [topic, setTopic] = useState("");
  const [molecule, setMolecule] = useState<ResearchMolecule>("GENERAL");
  const [sourceType, setSourceType] = useState<ResearchSourceType>("internal");
  const [status, setStatus] = useState<ResearchStatus>("planned");
  const [reportDate, setReportDate] = useState("");
  const [summary, setSummary] = useState("");
  const [driveUrl, setDriveUrl] = useState("");

  const invalidate = () => {
    void utils.crm.researchReport.list.invalidate();
    void utils.ai.briefing.invalidate();
  };

  const create = trpc.crm.researchReport.create.useMutation({
    onSuccess: () => {
      invalidate();
      setTitle(""); setTopic(""); setReportDate(""); setSummary(""); setDriveUrl("");
      setShowAdd(false);
    },
  });
  const update = trpc.crm.researchReport.update.useMutation({ onSuccess: invalidate });
  const remove = trpc.crm.researchReport.remove.useMutation({ onSuccess: invalidate });

  const activeRows = useMemo(
    () => (showArchived ? rows : rows.filter((r) => r.status !== "archived")),
    [rows, showArchived],
  );

  const counts = useMemo(() => {
    const byCat: Record<string, number> = {};
    const byMolIn03: Record<string, number> = { bLF: 0, hOPN: 0, BLG: 0 };
    let coreTotal = 0;
    for (const r of activeRows) {
      byCat[r.category] = (byCat[r.category] ?? 0) + 1;
      if (r.category !== "98_reference") coreTotal += 1;
      if (r.category === "03_molecules" && r.molecule && r.molecule in byMolIn03) {
        byMolIn03[r.molecule] += 1;
      }
    }
    return { byCat, byMolIn03, coreTotal };
  }, [activeRows]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeRows.filter((r) => {
      if (selected === "core") {
        if (r.category === "98_reference") return false;
      } else if (r.category !== selected) {
        return false;
      }
      if (molFilter !== "all" && (r.molecule ?? "GENERAL") !== molFilter) return false;
      if (!q) return true;
      return `${r.title} ${r.topic ?? ""} ${r.summary ?? ""} ${r.tags ?? ""} ${r.author ?? ""}`.toLowerCase().includes(q);
    });
  }, [activeRows, selected, molFilter, search]);

  const groupedByTopic = useMemo(() => {
    const map = new Map<string, { key: string; cat: ResearchCategory; topic: string; items: typeof filtered }>();
    for (const r of filtered) {
      const cat = (r.category in RESEARCH_CATEGORY_META ? r.category : "98_reference") as ResearchCategory;
      const tName = (r.topic ?? "").trim() || RESEARCH_CATEGORY_META[cat].zh;
      const key = `${cat}::${tName}`;
      const bucket = map.get(key);
      if (bucket) bucket.items.push(r);
      else map.set(key, { key, cat, topic: tName, items: [r] });
    }
    return [...map.values()].sort((a, b) => a.cat.localeCompare(b.cat) || b.items.length - a.items.length);
  }, [filtered]);

  const submitCreate = () => {
    if (!title.trim()) return;
    create.mutate({
      title: title.trim(),
      category,
      topic: topic.trim() || undefined,
      molecule,
      sourceType,
      status,
      reportDate: /^\d{4}-\d{2}-\d{2}$/.test(reportDate.trim()) ? reportDate.trim() : undefined,
      summary: summary.trim() || undefined,
      driveUrl: driveUrl.trim() || undefined,
    });
  };

  const inp: React.CSSProperties = {
    padding: "7px 10px",
    borderRadius: 8,
    border: "1px solid #E5E7EB",
    fontSize: 12.5,
    background: "#FFFFFF",
  };

  const treeItemStyle = (active: boolean): React.CSSProperties => ({
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    width: "100%",
    padding: "8px 11px",
    borderRadius: 10,
    border: "none",
    background: active ? "#1F2128" : "transparent",
    color: active ? "#FFFFFF" : "#374151",
    fontSize: 13,
    fontWeight: active ? 600 : 500,
    cursor: "pointer",
    textAlign: "left",
    transition: "all 0.12s ease",
  });

  const activeTitle = selected === "core"
    ? "核心研究总览（01–08）"
    : `${RESEARCH_CATEGORY_META[selected].code} ${RESEARCH_CATEGORY_META[selected].zh}`;

  return (
    <div className="wb-research-shell">
      {/* 左侧严谨编号目录树 */}
      <aside className="ncard wb-research-tree" style={{ padding: 14, gap: 4, alignSelf: "start" }}>
        <div style={{ fontSize: 11.5, fontWeight: 600, color: "#9CA3AF", padding: "2px 10px 6px", letterSpacing: "0.04em" }}>
          知识架构目录树
        </div>
        <button
          type="button"
          style={treeItemStyle(selected === "core" && molFilter === "all")}
          onClick={() => { setSelected("core"); setMolFilter("all"); }}
        >
          <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
            <Layers size={14} /> 核心研究（01–08）
          </span>
          <span style={{ fontSize: 11.5, opacity: 0.75 }}>{counts.coreTotal}</span>
        </button>

        <div style={{ height: 1, background: "#F1F2F4", margin: "6px 4px" }} />

        {CORE_CATS.map((c) => {
          const m = RESEARCH_CATEGORY_META[c];
          const isOn = selected === c && molFilter === "all";
          return (
            <div key={c}>
              <button
                type="button"
                style={treeItemStyle(isOn)}
                onClick={() => { setSelected(c); setMolFilter("all"); }}
              >
                <span style={{ display: "inline-flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                  <span style={{
                    fontSize: 11, fontWeight: 700, padding: "1px 6px", borderRadius: 6,
                    background: isOn ? "rgba(255,255,255,0.18)" : m.bg,
                    color: isOn ? "#FFFFFF" : m.color,
                  }}>
                    {m.code}
                  </span>
                  <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{m.zh}</span>
                </span>
                <span style={{ fontSize: 11.5, opacity: 0.75 }}>{counts.byCat[c] ?? 0}</span>
              </button>
              {c === "03_molecules" && (
                <div style={{ display: "flex", gap: 4, padding: "4px 6px 6px 34px", flexWrap: "wrap" }}>
                  {(["bLF", "hOPN", "BLG"] as const).map((mol) => {
                    const subOn = selected === "03_molecules" && molFilter === mol;
                    return (
                      <button
                        key={mol}
                        type="button"
                        onClick={() => { setSelected("03_molecules"); setMolFilter(mol); }}
                        style={{
                          fontSize: 11.5, padding: "2px 8px", borderRadius: 999, border: "1px solid " + (subOn ? "#4B57E8" : "#E5E7EB"),
                          background: subOn ? "#EEF2FF" : "#FFFFFF", color: subOn ? "#4B57E8" : "#6F767E",
                          fontWeight: subOn ? 600 : 500, cursor: "pointer",
                        }}
                      >
                        {mol} {counts.byMolIn03[mol] > 0 ? `(${counts.byMolIn03[mol]})` : ""}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}

        <div style={{ height: 1, background: "#F1F2F4", margin: "8px 4px 6px" }} />
        <div style={{ fontSize: 11, color: "#9CA3AF", padding: "0 10px 4px" }}>外部参考（与核心隔离）</div>
        <button
          type="button"
          style={treeItemStyle(selected === "98_reference")}
          onClick={() => { setSelected("98_reference"); setMolFilter("all"); }}
        >
          <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
            <span style={{ fontSize: 11, fontWeight: 700, padding: "1px 6px", borderRadius: 6, background: selected === "98_reference" ? "rgba(255,255,255,0.18)" : "#F3F4F6", color: selected === "98_reference" ? "#FFFFFF" : "#6B7280" }}>
              98
            </span>
            <span>外部参考库</span>
          </span>
          <span style={{ fontSize: 11.5, opacity: 0.75 }}>{counts.byCat["98_reference"] ?? 0}</span>
        </button>
      </aside>

      {/* 右侧专题聚合区 */}
      <div style={{ display: "flex", flexDirection: "column", gap: 14, minWidth: 0 }}>
        <div className="ncard wb-card-pad" style={{ gap: 12 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                {selected === "05_regulatory" ? <Scale size={17} color="#7C3AED" /> : <BookOpen size={17} color="#4B57E8" />}
                <span style={{ fontSize: 16, fontWeight: 700, color: "#1F2128" }}>{activeTitle}</span>
                {molFilter !== "all" && (
                  <span style={{ fontSize: 11.5, fontWeight: 600, padding: "2px 8px", borderRadius: 999, background: "#EEF2FF", color: "#4B57E8" }}>
                    {MOL_LABEL[molFilter] ?? molFilter}
                  </span>
                )}
                <span style={{ fontSize: 12, color: "#6F767E" }}>
                  {groupedByTopic.length} 个专题 · {filtered.length} 篇
                </span>
              </div>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="搜索标题 / 专题 / 结论…" style={{ ...inp, minWidth: 190 }} />
              <select value={molFilter} onChange={(e) => setMolFilter(e.target.value as "all" | ResearchMolecule)} style={{ ...inp, fontSize: 12 }}>
                <option value="all">全部分子</option>
                {RESEARCH_MOLECULES.map((m) => <option key={m} value={m}>{MOL_LABEL[m] ?? m}</option>)}
              </select>
              <label style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 12, color: "#6F767E", cursor: "pointer" }}>
                <input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} />
                旧版
              </label>
              <button
                type="button"
                className="nbtn"
                style={{ background: "#1F2128", color: "#FFFFFF", borderColor: "#1F2128", fontWeight: 600, display: "inline-flex", alignItems: "center", gap: 4 }}
                onClick={() => {
                  if (selected !== "core") setCategory(selected);
                  setShowAdd((v) => !v);
                }}
              >
                <Plus size={14} /> {showAdd ? "收起" : "新增报告"}
              </button>
            </div>
          </div>

          {showAdd && (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 8, padding: 12, borderRadius: 12, background: "#F8F9FB", border: "1px solid #ECEEF2" }}>
              <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="报告标题 / 课题名称 *" style={{ ...inp, gridColumn: "span 2" }} />
              <select value={category} onChange={(e) => setCategory(e.target.value as ResearchCategory)} style={inp}>
                {RESEARCH_CATEGORIES.map((c) => <option key={c} value={c}>{RESEARCH_CATEGORY_META[c].code} {RESEARCH_CATEGORY_META[c].zh}</option>)}
              </select>
              <input value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="专题名（如 hOPN 成本与纯化）" style={inp} />
              <select value={molecule} onChange={(e) => setMolecule(e.target.value as ResearchMolecule)} style={inp}>
                {RESEARCH_MOLECULES.map((m) => <option key={m} value={m}>{MOL_LABEL[m] ?? m}</option>)}
              </select>
              <select value={sourceType} onChange={(e) => setSourceType(e.target.value as ResearchSourceType)} style={inp}>
                {RESEARCH_SOURCE_TYPES.map((s) => <option key={s} value={s}>{RESEARCH_SOURCE_META[s].zh}</option>)}
              </select>
              <select value={status} onChange={(e) => setStatus(e.target.value as ResearchStatus)} style={inp}>
                {RESEARCH_STATUSES.map((s) => <option key={s} value={s}>{RESEARCH_STATUS_META[s].zh}</option>)}
              </select>
              <input value={reportDate} onChange={(e) => setReportDate(e.target.value)} placeholder="日期 YYYY-MM-DD" style={inp} />
              <input value={driveUrl} onChange={(e) => setDriveUrl(e.target.value)} placeholder="Google Drive 链接" style={{ ...inp, gridColumn: "span 2" }} />
              <input value={summary} onChange={(e) => setSummary(e.target.value)} placeholder="核心结论 1-2 句" style={{ ...inp, gridColumn: "span 2" }} />
              <button
                type="button"
                onClick={submitCreate}
                disabled={!title.trim() || create.isPending}
                style={{ padding: "7px 14px", borderRadius: 8, border: "none", background: "#4B57E8", color: "#FFFFFF", fontSize: 12.5, fontWeight: 600, cursor: "pointer" }}
              >
                {create.isPending ? "保存中…" : "保存报告"}
              </button>
            </div>
          )}
        </div>

        {isLoading ? (
          <div className="ncard" style={{ padding: 36, textAlign: "center", fontSize: 13, color: "#9CA3AF" }}>正在加载研究报告库…</div>
        ) : groupedByTopic.length === 0 ? (
          <div className="ncard" style={{ padding: 36, textAlign: "center", fontSize: 13, color: "#9CA3AF" }}>该目录下暂无匹配报告</div>
        ) : (
          groupedByTopic.map((grp) => {
            const cm = RESEARCH_CATEGORY_META[grp.cat];
            return (
              <section key={grp.key} className="ncard" style={{ padding: 0, overflow: "hidden" }}>
                <div style={{ padding: "11px 18px", background: "#FAFBFD", borderBottom: "1px solid #EEF0F4", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <FolderOpen size={14} color={cm.color} />
                    {selected === "core" && (
                      <span style={{ fontSize: 11, fontWeight: 700, padding: "1px 7px", borderRadius: 6, background: cm.bg, color: cm.color }}>
                        {cm.code} {cm.zh}
                      </span>
                    )}
                    <span style={{ fontSize: 14, fontWeight: 600, color: "#1F2128" }}>{grp.topic}</span>
                  </div>
                  <span style={{ fontSize: 11.5, color: "#6F767E", fontWeight: 500 }}>{grp.items.length} 篇</span>
                </div>
                <div>
                  {grp.items.map((r, idx) => {
                    const st = RESEARCH_STATUS_META[(r.status as ResearchStatus) || "final"] ?? RESEARCH_STATUS_META.final;
                    return (
                      <div
                        key={r.id}
                        style={{
                          padding: "13px 18px",
                          borderTop: idx > 0 ? "1px solid #F3F4F6" : undefined,
                          display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 14,
                          opacity: r.status === "archived" ? 0.55 : 1,
                        }}
                      >
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap" }}>
                            {r.molecule && r.molecule !== "GENERAL" && (
                              <span style={{ fontSize: 11, fontWeight: 600, padding: "1px 7px", borderRadius: 6, background: "#F3F4F6", color: "#1F2128" }}>
                                {MOL_LABEL[r.molecule] ?? r.molecule}
                              </span>
                            )}
                            <span style={{ fontSize: 13.5, fontWeight: 600, color: "#1F2128" }}>{r.title}</span>
                            {r.reportDate && <span style={{ fontSize: 11.5, color: "#9CA3AF" }}>{r.reportDate}</span>}
                          </div>
                          {r.summary && (
                            <div style={{ fontSize: 12.5, color: "#4B5563", marginTop: 5, lineHeight: 1.55 }}>{r.summary}</div>
                          )}
                        </div>
                        <div style={{ display: "flex", alignItems: "center", gap: 7, flexShrink: 0 }}>
                          <select
                            value={r.status}
                            onChange={(e) => update.mutate({ id: r.id, patch: { status: e.target.value as ResearchStatus } })}
                            style={{ padding: "3px 8px", borderRadius: 999, border: "none", fontSize: 11.5, fontWeight: 600, background: st.bg, color: st.color, cursor: "pointer" }}
                          >
                            {RESEARCH_STATUSES.map((s) => <option key={s} value={s}>{RESEARCH_STATUS_META[s].zh}</option>)}
                          </select>
                          {r.driveUrl && (
                            <a
                              href={r.driveUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              style={{ display: "inline-flex", alignItems: "center", gap: 3, fontSize: 12, fontWeight: 600, padding: "4px 10px", borderRadius: 999, background: "#EEF2FF", color: "#4B57E8", textDecoration: "none" }}
                            >
                              云盘 <ExternalLink size={11} />
                            </a>
                          )}
                          {isAdmin && (
                            <button
                              type="button"
                              title="删除记录"
                              onClick={() => { if (window.confirm(`确认删除「${r.title}」？`)) remove.mutate({ id: r.id }); }}
                              style={{ border: "none", background: "transparent", color: "#9CA3AF", cursor: "pointer", fontSize: 16 }}
                            >
                              ×
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })
        )}
      </div>

      <style>{`
        .wb-research-shell {
          display: grid;
          grid-template-columns: 256px minmax(0, 1fr);
          gap: 18px;
          align-items: start;
        }
        .wb-research-tree {
          position: sticky;
          top: 76px;
        }
        @media (max-width: 960px) {
          .wb-research-shell { grid-template-columns: 1fr; }
          .wb-research-tree { position: static; }
        }
      `}</style>
    </div>
  );
}
