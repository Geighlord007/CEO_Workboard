/** 统一「关系」模型的共享常量（前后端共用）
 * v2：所有阶段/角色/状态标签均提供中英双语（中文为主、英文并列，适配面向西方的业务语境） */

/** 5 种关系类型（导航/筛选标签；底层数据分三张表：accounts / suppliers / investors） */
export const REL_TYPES = ["client", "consultant", "partner", "supplier", "investor"] as const;
export type RelationshipType = (typeof REL_TYPES)[number];

export const REL_TYPE_META: Record<
  RelationshipType,
  { label: string; labelEn: string; short: string; table: "account" | "supplier" | "investor" }
> = {
  client: { label: "客户", labelEn: "Client", short: "客", table: "account" },
  consultant: { label: "顾问", labelEn: "Consultant", short: "顾", table: "account" },
  partner: { label: "合作方", labelEn: "Partner", short: "合", table: "account" },
  supplier: { label: "供应商", labelEn: "Supplier", short: "供", table: "supplier" },
  investor: { label: "投资人", labelEn: "Investor", short: "投", table: "investor" },
};

/** 每种类型的阶段流：stages = 🟢 进行中（按顺序），terminal = 🔴 终态（自动归档） */
export const STAGE_FLOW: Record<RelationshipType, { stages: string[]; terminal: string[] }> = {
  client: { stages: ["prospect", "following", "customer"], terminal: ["inactive", "lost"] },
  consultant: { stages: ["identified", "contacting", "engaged"], terminal: ["ended", "dropped"] },
  partner: { stages: ["candidate", "negotiating", "active"], terminal: ["ended", "failed"] },
  supplier: {
    stages: ["prospecting", "contacting", "quoting", "nda", "contract", "executing"],
    terminal: ["completed", "terminated"],
  },
  investor: {
    stages: ["to_contact", "contacted", "deck", "pitched", "dd", "ts", "closing"],
    terminal: ["funded", "declined", "withdrawn"],
  },
};

/** 阶段中文标签（按类型区分，避免同名冲突） */
export const STAGE_LABELS: Record<RelationshipType, Record<string, string>> = {
  client: { prospect: "潜在", following: "跟进中", customer: "已成交", inactive: "停用", lost: "输单" },
  consultant: { identified: "候选", contacting: "接触洽谈", engaged: "合作中", ended: "聘期结束", dropped: "未谈成" },
  partner: { candidate: "候选评估", negotiating: "洽谈方案", active: "合作中", ended: "合作结束", failed: "洽谈未成" },
  supplier: {
    prospecting: "潜在·未接触", contacting: "交流", quoting: "询价", nda: "保密协议", contract: "合同",
    executing: "执行中", completed: "合同结束", terminated: "终止·弃用",
  },
  investor: {
    to_contact: "待触达", contacted: "初步接触", deck: "材料已发", pitched: "路演", dd: "尽调",
    ts: "条款谈判", closing: "交割中", funded: "投资完成", declined: "婉拒", withdrawn: "放弃",
  },
};

/** 阶段英文标签（面向西方语境的行业说法，非直译） */
export const STAGE_LABELS_EN: Record<RelationshipType, Record<string, string>> = {
  client: { prospect: "Prospect", following: "Following", customer: "Customer", inactive: "Inactive", lost: "Lost" },
  consultant: { identified: "Identified", contacting: "Contacting", engaged: "Engaged", ended: "Ended", dropped: "Dropped" },
  partner: { candidate: "Candidate", negotiating: "Negotiating", active: "Active", ended: "Ended", failed: "Failed" },
  supplier: {
    prospecting: "Prospecting", contacting: "Initial contact", quoting: "RFQ / quoting", nda: "NDA",
    contract: "Contract", executing: "In execution", completed: "Completed", terminated: "Terminated",
  },
  investor: {
    to_contact: "To contact", contacted: "Contacted", deck: "Deck sent", pitched: "Pitched", dd: "Due diligence",
    ts: "Term sheet", closing: "Closing", funded: "Funded", declined: "Declined", withdrawn: "Withdrawn",
  },
};

/** 商机阶段（中英） */
export const OPP_STAGE_META: Record<string, { zh: string; en: string }> = {
  identify: { zh: "识别", en: "Identify" },
  tech_discussion: { zh: "技术交流", en: "Tech discussion" },
  proposal_quote: { zh: "方案与报价", en: "Proposal & quote" },
  sample_poc: { zh: "样品/POC 验证", en: "Sample / POC" },
  contract: { zh: "商务与合同", en: "Contract" },
  delivery: { zh: "交付执行", en: "Delivery" },
  won: { zh: "验收回款(Won)", en: "Won" },
  lost: { zh: "输单(Lost)", en: "Lost" },
};

/** 人脉角色（中英） */
export const CONTACT_ROLE_META: Record<string, { zh: string; en: string }> = {
  academic: { zh: "学术", en: "Academic" },
  founder: { zh: "创始人/CEO", en: "Founder / CEO" },
  industryExec: { zh: "产业高管", en: "Industry executive" },
  industrySales: { zh: "行业销售", en: "Industry sales" },
  consultant: { zh: "顾问", en: "Consultant" },
  investor: { zh: "投资人", en: "Investor" },
  retiredExec: { zh: "退休高管", en: "Retired executive" },
  other: { zh: "其他", en: "Other" },
};

/** 人脉外联状态（中英）：领英获客漏斗五档 + 结束 */
export const OUTREACH_STAGE_META: Record<string, { zh: string; en: string }> = {
  toContact: { zh: "待触达", en: "To reach out" },
  invited: { zh: "已邀约", en: "Invited" },
  meeting: { zh: "已约会议", en: "Meeting booked" },
  engaging: { zh: "推进交流", en: "Engaging" },
  signed: { zh: "已签约", en: "Signed (consultant)" },
  closed: { zh: "结束", en: "Closed" },
};

/** 中英并列标签：浏览器英文模式下优先显示英文；中文/服务端保留双语 */
export function dual(zh: string, en?: string): string {
  const doc = (globalThis as { document?: { documentElement?: { lang?: string } } }).document;
  if (doc?.documentElement?.lang === "en" && en) {
    return en;
  }
  return en && en !== zh ? `${zh} (${en})` : zh;
}

/** 某类型某阶段的双语标签 */
export function stageLabelDual(type: RelationshipType, stage: string | null | undefined): string {
  if (!stage) return "—";
  const zh = STAGE_LABELS[type]?.[stage] ?? stage;
  const en = STAGE_LABELS_EN[type]?.[stage];
  return dual(zh, en);
}

/** 判断某关系当前是否处于「历史/终态」 */
export function isArchivedStage(type: RelationshipType, stage: string): boolean {
  return STAGE_FLOW[type].terminal.includes(stage);
}

/** 某类型当前阶段在「进行中」顺序里的位置（0 起）；终态返回 stages.length（结果位） */
export function stageIndex(type: RelationshipType, stage: string): number {
  const { stages, terminal } = STAGE_FLOW[type];
  const i = stages.indexOf(stage);
  if (i >= 0) return i;
  return terminal.includes(stage) ? stages.length : 0;
}

/** 多币种支持（CNY / USD / EUR） */
export const CURRENCIES = ["CNY", "USD", "EUR"] as const;
export type CurrencyCode = (typeof CURRENCIES)[number];
export const CURRENCY_SYMBOL: Record<CurrencyCode, string> = { CNY: "¥", USD: "$", EUR: "€" };

export function formatAmount(amount: string | number | null | undefined, currency?: string | null): string {
  if (amount === null || amount === undefined || amount === "") return "—";
  const n = Number(amount);
  if (!Number.isFinite(n)) return String(amount);
  const sym = CURRENCY_SYMBOL[(currency as CurrencyCode) || "CNY"] ?? "¥";
  return `${sym}${new Intl.NumberFormat("zh-CN").format(Math.round(n))}`;
}

/** 球在谁脚下（Waiting On） */
export const WAITING_ON_VALUES = ["none", "me", "them", "internal"] as const;
export type WaitingOn = (typeof WAITING_ON_VALUES)[number];
export const WAITING_ON_META: Record<WaitingOn, { zh: string; en: string; color: string }> = {
  none: { zh: "正常推进", en: "On track", color: "#6F767E" },
  me: { zh: "卡在我方", en: "Waiting on us", color: "#D64545" },
  internal: { zh: "等内部同事", en: "Waiting internal", color: "#B56A00" },
  them: { zh: "等对方回复", en: "Waiting on them", color: "#4B57E8" },
};

/** 协议/文件签署状态 */
export const DOC_SIGN_STATUSES = ["draft", "waiting_us", "waiting_them", "signed", "expired"] as const;
export type DocSignStatus = (typeof DOC_SIGN_STATUSES)[number];
export const DOC_SIGN_STATUS_META: Record<DocSignStatus, { zh: string; en: string; color: string }> = {
  draft: { zh: "草稿/审阅中", en: "Draft", color: "#6F767E" },
  waiting_us: { zh: "待我方签", en: "Waiting us", color: "#D64545" },
  waiting_them: { zh: "待对方签", en: "Waiting them", color: "#B56A00" },
  signed: { zh: "已双签", en: "Signed", color: "#138A53" },
  expired: { zh: "已到期", en: "Expired", color: "#8B919A" },
};

/** 样品/菌株流向 */
export const SAMPLE_DIRECTIONS = ["outbound_client", "outbound_vendor", "inbound"] as const;
export type SampleDirection = (typeof SAMPLE_DIRECTIONS)[number];
export const SAMPLE_DIRECTION_META: Record<SampleDirection, { zh: string; en: string }> = {
  outbound_client: { zh: "寄给客户", en: "To client" },
  outbound_vendor: { zh: "外发合作方/CDMO/高校", en: "To partner/CDMO/Lab" },
  inbound: { zh: "采购/寄入", en: "Inbound" },
};

/** 付款节点开票与结算状态 */
export const PAYMENT_INVOICE_META: Record<string, { zh: string; en: string }> = {
  none: { zh: "未开票", en: "No invoice" },
  received: { zh: "已收票", en: "Invoice recvd" },
  issued: { zh: "已开票", en: "Invoiced" },
};
export const PAYMENT_PAID_META: Record<string, { zh: string; en: string; color: string }> = {
  pending: { zh: "待付/待收", en: "Pending", color: "#B56A00" },
  sent: { zh: "已付待确认", en: "Sent/Unconfirmed", color: "#4B57E8" },
  settled: { zh: "已核销", en: "Settled", color: "#138A53" },
};

/** 合规/IP/治理专项台账 */
export const COMPLIANCE_CATEGORIES = ["regulatory", "strain_ip", "governance"] as const;
export type ComplianceCategory = (typeof COMPLIANCE_CATEGORIES)[number];
export const COMPLIANCE_CATEGORY_META: Record<ComplianceCategory, { zh: string; en: string }> = {
  regulatory: { zh: "GRAS / FDA 申报", en: "GRAS / FDA" },
  strain_ip: { zh: "Novel Food / 欧盟备案", en: "Novel Food / EU" },
  governance: { zh: "中国新原料 / 其他申报", en: "CN / Other Dossier" },
};
/** 法规申报主流程阶段（对齐美安康 ACC 01-10 流程，兼容旧值） */
export const COMPLIANCE_MAIN_STAGES = [
  "intake_eval",
  "contracting",
  "kickoff_audit",
  "dossier_gap",
  "self_gras",
  "fda_filing",
  "completed",
] as const;
export const COMPLIANCE_STAGES = [...COMPLIANCE_MAIN_STAGES, "restricted"] as const;
export type ComplianceStage = (typeof COMPLIANCE_STAGES)[number];
const LEGACY_COMPLIANCE_STAGE: Record<string, ComplianceStage> = {
  evaluating: "intake_eval",
  active: "dossier_gap",
  waiting: "fda_filing",
};
export function normalizeComplianceStage(raw: string | null | undefined): ComplianceStage {
  if (!raw) return "intake_eval";
  if ((COMPLIANCE_STAGES as readonly string[]).includes(raw)) return raw as ComplianceStage;
  return LEGACY_COMPLIANCE_STAGE[raw] ?? "intake_eval";
}
export const COMPLIANCE_STAGE_META: Record<ComplianceStage, { zh: string; short: string; en: string; color: string }> = {
  intake_eval: { zh: "01-03 填表与初评", short: "01-03 初评", en: "Intake & Pre-eval", color: "#6F767E" },
  contracting: { zh: "04-05 报价与签约", short: "04-05 签约", en: "Quote & Contract", color: "#0B69A3" },
  kickoff_audit: { zh: "06 首次现场会", short: "06 现场会", en: "Kickoff & Audit", color: "#7C3AED" },
  dossier_gap: { zh: "07-08 材料与差距分析", short: "07-08 差距", en: "Dossier & Gap", color: "#4B57E8" },
  self_gras: { zh: "09 Self-GRAS 评审发证", short: "09 Self-GRAS", en: "Self-GRAS Panel", color: "#B56A00" },
  fda_filing: { zh: "10 FDA 递交与答疑", short: "10 FDA递交", en: "FDA Submission", color: "#0284C7" },
  completed: { zh: "FDA GRAS 已获批", short: "已获批", en: "FDA Approved", color: "#138A53" },
  restricted: { zh: "卡点 / 补材料", short: "卡点", en: "Blocked", color: "#D64545" },
};

/** 法规申报材料准备子清单状态（na = 免做/不适用，不计入完成率与逾期） */
export const COMPLIANCE_MATERIAL_STATUSES = ["todo", "in_progress", "review", "done", "blocked", "na"] as const;
export type ComplianceMaterialStatus = (typeof COMPLIANCE_MATERIAL_STATUSES)[number];
export const COMPLIANCE_MATERIAL_META: Record<ComplianceMaterialStatus, { zh: string; en: string; color: string; bg: string }> = {
  todo: { zh: "待准备", en: "To do", color: "#6F767E", bg: "#F5F6F8" },
  in_progress: { zh: "准备中", en: "In progress", color: "#4B57E8", bg: "#EEF2FF" },
  review: { zh: "审核中", en: "In review", color: "#B56A00", bg: "#FEF4E6" },
  done: { zh: "已齐备", en: "Done", color: "#138A53", bg: "#E7F7EF" },
  blocked: { zh: "卡点", en: "Blocked", color: "#D64545", bg: "#FDECEC" },
  na: { zh: "免做/不适用", en: "N/A", color: "#8B919A", bg: "#F1F2F4" },
};

/** 研究报告 01–98 严谨编号目录树 + 来源性质 + 状态 */
export const RESEARCH_CATEGORIES = [
  "01_strategy",
  "02_platform",
  "03_molecules",
  "04_markets",
  "05_regulatory",
  "06_companies",
  "08_databases",
  "98_reference",
] as const;
export type ResearchCategory = (typeof RESEARCH_CATEGORIES)[number];
export const RESEARCH_CATEGORY_META: Record<ResearchCategory, { code: string; zh: string; en: string; color: string; bg: string }> = {
  "01_strategy": { code: "01", zh: "战略基础", en: "Strategy Foundation", color: "#1F2128", bg: "#EEF0F4" },
  "02_platform": { code: "02", zh: "平台与能力", en: "Platform & Capabilities", color: "#0284C7", bg: "#E0F2FE" },
  "03_molecules": { code: "03", zh: "分子与产品档案", en: "Molecules & Dossiers", color: "#4B57E8", bg: "#EEF2FF" },
  "04_markets": { code: "04", zh: "市场与应用场景", en: "Markets & Applications", color: "#0D9488", bg: "#E6F7F5" },
  "05_regulatory": { code: "05", zh: "法规与法律准入", en: "Regulatory & Legal", color: "#7C3AED", bg: "#F3EEFF" },
  "06_companies": { code: "06", zh: "公司图谱", en: "Company Landscapes", color: "#B56A00", bg: "#FEF4E6" },
  "08_databases": { code: "08", zh: "数据库", en: "Databases", color: "#138A53", bg: "#E7F7EF" },
  "98_reference": { code: "98", zh: "外部参考库", en: "Reference Library", color: "#6B7280", bg: "#F3F4F6" },
};

export const RESEARCH_SOURCE_TYPES = ["internal", "external", "paper_patent"] as const;
export type ResearchSourceType = (typeof RESEARCH_SOURCE_TYPES)[number];
export const RESEARCH_SOURCE_META: Record<ResearchSourceType, { zh: string; en: string; color: string; bg: string }> = {
  internal: { zh: "内部原创", en: "Internal", color: "#138A53", bg: "#E7F7EF" },
  external: { zh: "外部行研", en: "External", color: "#4B5563", bg: "#F3F4F6" },
  paper_patent: { zh: "文献/法规原卷", en: "Paper / Filing", color: "#6B7280", bg: "#F3F4F6" },
};

export const RESEARCH_STATUSES = ["planned", "writing", "final", "archived"] as const;
export type ResearchStatus = (typeof RESEARCH_STATUSES)[number];
export const RESEARCH_STATUS_META: Record<ResearchStatus, { zh: string; en: string; color: string; bg: string }> = {
  planned: { zh: "计划撰写", en: "Planned", color: "#6F767E", bg: "#F1F2F4" },
  writing: { zh: "撰写中", en: "Writing", color: "#4B57E8", bg: "#EEF2FF" },
  final: { zh: "已定稿", en: "Final", color: "#138A53", bg: "#E7F7EF" },
  archived: { zh: "历史旧版", en: "Archived", color: "#9CA3AF", bg: "#F8F9FB" },
};

export const RESEARCH_MOLECULES = ["bLF", "hOPN", "BLG", "CHASSIS", "MULTI", "GENERAL"] as const;
export type ResearchMolecule = (typeof RESEARCH_MOLECULES)[number];
