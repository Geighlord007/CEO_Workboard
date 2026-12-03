import { createContext, useContext } from "react";
import { OPP_STAGE_META, STAGE_LABELS, STAGE_LABELS_EN, type RelationshipType } from "@contracts/crm";

export type Locale = "en" | "zh";

export const LOCALE_STORAGE_KEY = "workboard-locale";

export function readInitialLocale(): Locale {
  try {
    const saved = localStorage.getItem(LOCALE_STORAGE_KEY);
    return saved === "zh" ? "zh" : "en";
  } catch {
    return "en";
  }
}

export interface LocaleApi {
  locale: Locale;
  isEn: boolean;
  setLocale: (l: Locale) => void;
  toggleLocale: () => void;
  t: (en: string, zh: string) => string;
}

export const LocaleCtx = createContext<LocaleApi | null>(null);

export function useLocale(): LocaleApi {
  const ctx = useContext(LocaleCtx);
  if (ctx) return ctx;
  return {
    locale: "en",
    isEn: true,
    setLocale: () => {},
    toggleLocale: () => {},
    t: (en) => en,
  };
}

const OPP_SHORT_EN: Record<string, string> = {
  identify: "Lead",
  tech_discussion: "Tech",
  proposal_quote: "Quote",
  sample_poc: "POC",
  contract: "Contract",
  delivery: "Delivery",
  won: "Won",
};
const OPP_SHORT_ZH: Record<string, string> = {
  identify: "识别",
  tech_discussion: "技术",
  proposal_quote: "报价",
  sample_poc: "打样",
  contract: "合同",
  delivery: "交付",
  won: "回款",
};

export function oppStageLabel(stage: string, locale: Locale): string {
  const meta = OPP_STAGE_META[stage];
  if (!meta) return stage;
  return locale === "en" ? meta.en : meta.zh;
}

export function oppStageShort(stage: string, locale: Locale): string {
  return (locale === "en" ? OPP_SHORT_EN[stage] : OPP_SHORT_ZH[stage]) ?? oppStageLabel(stage, locale);
}

export function relStageLabel(type: RelationshipType, stage: string, locale: Locale): string {
  const map = locale === "en" ? STAGE_LABELS_EN[type] : STAGE_LABELS[type];
  return map?.[stage] ?? stage;
}

const TRACK_EN: Record<string, string> = {
  market_research: "Market research", process_dev: "Process dev", product_dev: "Product dev",
  regulatory: "Regulatory", commercial: "Commercial", logistics: "Logistics",
  ceo: "Admin / CEO",
  strain_dev: "Process dev", bd: "Commercial", research: "Market research", supplier: "Process dev",
};
const TRACK_ZH: Record<string, string> = {
  market_research: "市场与产品调研 · Market research", process_dev: "工艺开发 · Process dev", product_dev: "产品开发 · Product dev",
  regulatory: "法规申报 · Regulatory", commercial: "商业拓展 · Commercial", logistics: "物流寄运 · Logistics",
  ceo: "行政与杂项 · Admin / CEO",
  strain_dev: "工艺开发 · Process dev", bd: "商业拓展 · Commercial", research: "市场与产品调研 · Market research", supplier: "工艺开发 · Process dev",
};
export function trackLabel(track: string, locale: Locale): string {
  return (locale === "en" ? TRACK_EN[track] : TRACK_ZH[track]) ?? track;
}

const EV_EN: Record<string, string> = { meeting: "Meeting", milestone: "Milestone", deadline: "Deadline", trip: "Trip", other: "Other" };
const EV_ZH: Record<string, string> = { meeting: "会议", milestone: "里程碑", deadline: "截止", trip: "出差", other: "事项" };
export function eventKindLabel(kind: string, locale: Locale): string {
  return (locale === "en" ? EV_EN[kind] : EV_ZH[kind]) ?? kind;
}

const RISK_EN: Record<string, string> = { high: "High", mid: "Medium", low: "Low" };
const RISK_ZH: Record<string, string> = { high: "高", mid: "中", low: "低" };
export function riskLevelLabel(level: string, locale: Locale): string {
  return (locale === "en" ? RISK_EN[level] : RISK_ZH[level]) ?? level;
}

const SUP_CAT_EN: Record<string, string> = {
  gene_synthesis: "Gene Synth", primer: "Primer", sequencing: "Sequencing", reagent: "Reagent",
  consumable: "Consumable", equipment: "Equipment", cdmo: "CDMO", instrument_cro: "Instrument CRO",
  wetlab: "Wet Lab", pilot: "Pilot Process", logistics: "Logistics", other: "Other",
};
const SUP_CAT_ZH: Record<string, string> = {
  gene_synthesis: "基因合成", primer: "引物", sequencing: "测序", reagent: "试剂",
  consumable: "耗材", equipment: "设备", cdmo: "CDMO", instrument_cro: "仪器CRO/CMO",
  wetlab: "湿实验", pilot: "小试工艺开发", logistics: "物流", other: "其他",
};
export function supCatLabel(cat: string, locale: Locale): string {
  return (locale === "en" ? SUP_CAT_EN[cat] : SUP_CAT_ZH[cat]) ?? cat;
}

export function fmtCurrency(v: number, locale: Locale): string {
  if (!v) return "¥0";
  if (locale === "en") {
    if (v >= 1_000_000) return `¥${(v / 1_000_000).toFixed(1)}M`;
    if (v >= 1_000) return `¥${(v / 1_000).toFixed(1)}k`;
    return `¥${Math.round(v)}`;
  }
  if (v >= 10_000) return `¥${(v / 10_000).toFixed(1)}万`;
  return `¥${Math.round(v).toLocaleString()}`;
}
