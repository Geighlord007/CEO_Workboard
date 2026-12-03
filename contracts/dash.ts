/** 前后端共享的看板常量与标签（6 大核心工作流 + 3 大分子管线，严格对齐数据库） */

export const TRACK_KEYS = [
  "market_research",
  "process_dev",
  "product_dev",
  "regulatory",
  "commercial",
  "logistics",
] as const;
export type TrackKey = (typeof TRACK_KEYS)[number];

/** 任务清单可选轨道：六大业务主线 + 行政/杂项（报销、差旅等，不混入商业拓展） */
export const TASK_TRACK_KEYS = [...TRACK_KEYS, "ceo"] as const;
export type TaskTrackKey = (typeof TASK_TRACK_KEYS)[number];

/** 兼容旧版轨道值（仅用于平滑读取历史任务） */
export const LEGACY_TRACK_MAP: Record<string, TaskTrackKey> = {
  strain_dev: "process_dev",
  bd: "commercial",
  research: "market_research",
  supplier: "process_dev",
  ceo: "ceo",
};

export function normalizeTrack(raw: string | null | undefined): TaskTrackKey {
  if (!raw) return "commercial";
  if ((TASK_TRACK_KEYS as readonly string[]).includes(raw)) return raw as TaskTrackKey;
  return LEGACY_TRACK_MAP[raw] ?? "commercial";
}

export const TRACK_META: Record<TaskTrackKey, { label: string; en: string; short: string; color: string }> = {
  market_research: { label: "市场与产品调研", en: "Market research", short: "MKT", color: "#1F2128" },
  process_dev: { label: "工艺开发", en: "Process development", short: "PRC", color: "#4B57E8" },
  product_dev: { label: "产品开发", en: "Product development", short: "PRD", color: "#0D9488" },
  regulatory: { label: "法规申报", en: "Regulatory dossier", short: "REG", color: "#7C3AED" },
  commercial: { label: "商业拓展", en: "Commercial development", short: "COM", color: "#B56A00" },
  logistics: { label: "物流寄运", en: "Logistics", short: "LOG", color: "#0284C7" },
  ceo: { label: "行政与杂项", en: "Admin / CEO", short: "ADM", color: "#6F767E" },
};

/** 三大核心分子管线 */
export const MOLECULE_KEYS = ["bLF", "hOPN", "BLG"] as const;
export type MoleculeKey = (typeof MOLECULE_KEYS)[number];
export const MOLECULE_META: Record<MoleculeKey, { label: string; zh: string; color: string; bg: string }> = {
  bLF: { label: "bLF", zh: "牛乳铁蛋白", color: "#4B57E8", bg: "#EEF2FF" },
  hOPN: { label: "hOPN", zh: "人骨桥蛋白", color: "#0D9488", bg: "#E6F7F5" },
  BLG: { label: "BLG", zh: "β-乳球蛋白", color: "#7C3AED", bg: "#F3EEFF" },
};

/** 各主线下的子分类 / 阶段选项（严格对齐六大主线口径） */
export const SUB_TRACK_OPTIONS: Partial<Record<TaskTrackKey, Array<{ value: string; zh: string; en: string }>>> = {
  market_research: [
    { value: "molecule_product", zh: "分子/产品调研", en: "Molecule / Product" },
    { value: "market_segment", zh: "市场/赛道调研", en: "Market / Segment" },
    { value: "company_landscape", zh: "公司/竞品图谱", en: "Company Landscape" },
    { value: "strategy_platform", zh: "战略/平台专题", en: "Strategy / Platform" },
  ],
  process_dev: [
    { value: "lab_scale", zh: "小试", en: "Lab scale" },
    { value: "pilot_scale", zh: "中试", en: "Pilot scale" },
    { value: "purification", zh: "纯化", en: "Purification" },
    { value: "commercial_scale", zh: "大试/放大", en: "Scale-up" },
  ],
  product_dev: [
    { value: "char_ptm", zh: "结构/PTM与理化表征", en: "Characterization & PTM" },
    { value: "bioactivity", zh: "体外活性与消化检测", en: "Bioactivity & Digestion" },
    { value: "cell_assay", zh: "细胞功效检测", en: "Cell & Immune Assays" },
    { value: "formulation", zh: "应用配方与稳定性", en: "Formulation & Stability" },
    { value: "clinical", zh: "临床研究", en: "Clinical Study" },
  ],
  commercial: [
    { value: "customer_research", zh: "客户调研", en: "Customer research" },
    { value: "outreach", zh: "客户外联", en: "Outreach" },
    { value: "deal_closing", zh: "商机推进", en: "Deal closing" },
  ],
  logistics: [
    { value: "strain_shipping", zh: "菌株寄运", en: "Strain shipping" },
    { value: "sample_shipping", zh: "分子样品寄送", en: "Sample shipping" },
  ],
};

export const SUB_TRACK_LABEL: Record<string, { zh: string; en: string }> = {
  molecule_product: { zh: "分子/产品调研", en: "Molecule / Product" },
  market_segment: { zh: "市场/赛道调研", en: "Market / Segment" },
  company_landscape: { zh: "公司/竞品图谱", en: "Company Landscape" },
  strategy_platform: { zh: "战略/平台专题", en: "Strategy / Platform" },
  lab_scale: { zh: "小试", en: "Lab scale" },
  pilot_scale: { zh: "中试", en: "Pilot scale" },
  purification: { zh: "纯化", en: "Purification" },
  commercial_scale: { zh: "大试/放大", en: "Scale-up" },
  char_ptm: { zh: "结构/PTM与理化表征", en: "Characterization & PTM" },
  bioactivity: { zh: "体外活性与消化检测", en: "Bioactivity & Digestion" },
  cell_assay: { zh: "细胞功效检测", en: "Cell Assays" },
  formulation: { zh: "应用配方与稳定性", en: "Formulation & Stability" },
  clinical: { zh: "临床研究", en: "Clinical Study" },
  spec_def: { zh: "SPEC 定型", en: "SPEC" },
  stability_qc: { zh: "理化与稳定性", en: "QC & Stability" },
  sample_tuning: { zh: "客户试样调优", en: "Sample tuning" },
  customer_research: { zh: "客户调研", en: "Customer research" },
  outreach: { zh: "客户外联", en: "Outreach" },
  deal_closing: { zh: "商机推进", en: "Deal closing" },
  strain_shipping: { zh: "菌株寄运", en: "Strain shipping" },
  sample_shipping: { zh: "分子样品寄送", en: "Sample shipping" },
  cro_contract: { zh: "CRO 外包", en: "CRO contract" },
  market_research: { zh: "市场研究", en: "Market research" },
};

export const PRIORITY_LABEL = ["P0", "P1", "P2"] as const;
export const EVENT_KIND_LABEL: Record<string, string> = {
  meeting: "会议", milestone: "里程碑", deadline: "截止日", trip: "出差", other: "事项",
};
export const STAGE_KEYS = ["contact", "proposal", "quote", "won"] as const;
export type StageKey = (typeof STAGE_KEYS)[number];
export const STAGE_LABEL: Record<StageKey, string> = {
  contact: "初谈", proposal: "方案", quote: "报价", won: "签约",
};
export const RISK_LEVEL_LABEL: Record<string, string> = { high: "高", mid: "中", low: "低" };
