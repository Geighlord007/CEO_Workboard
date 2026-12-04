import { useId, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { OPP_STAGE_ORDER } from "@/components/crm/crmMeta";
import { oppStageLabel, relStageLabel, useLocale } from "@/hooks/useLocale";
import { trpc } from "@/providers/trpc";
import { STAGE_FLOW, WAITING_ON_META, WAITING_ON_VALUES, type WaitingOn } from "@contracts/crm";
import type { Opportunity, Supplier } from "@db/schema";

type FollowupRecord = Pick<Supplier, "id" | "nextAction" | "nextActionDue" | "waitingOn" | "waitingWho">;
type SupplierAlert = FollowupRecord & Pick<Supplier, "stage">;
type DealAlert = FollowupRecord & Pick<Opportunity, "stage" | "currency"> & { amountCny: number | null };
type EditorProps = (
  | { kind: "supplier"; record: SupplierAlert }
  | { kind: "deal"; record: DealAlert }
) & { onSaved: () => void; onCancel: () => void };

const supplierHelp: Record<Supplier["stage"], [string, string]> = {
  prospecting: ["Consider this supplier before making contact.", "还没联系，先评估这家供应商是否合适。"],
  contacting: ["Discuss requirements, capabilities and availability.", "已接触，正在了解服务能力、合作需求和档期。"],
  quoting: ["Request or compare pricing, scope and lead times.", "正在索取或对比报价、服务范围和交付周期。"],
  nda: ["Prepare, review or sign the confidentiality agreement.", "正在起草、审核或签署保密协议。"],
  contract: ["Agree on scope, payment terms and the contract.", "正在确认工作范围、付款条款或签署合同。"],
  executing: ["Track delivery, milestones and acceptance during the engagement.", "合作已启动，正在跟踪交付、里程碑或验收。"],
  completed: ["The engagement finished. This stage clears the follow-up alert.", "本次合作已正常完成，记录会退出待跟进预警。"],
  terminated: ["The engagement was stopped or dropped. This stage clears the follow-up alert.", "已停止本次合作或放弃候选，记录会退出待跟进预警。"],
};

const dealHelp: Record<Opportunity["stage"], [string, string]> = {
  identify: ["Identify the customer, their need and a person to contact.", "发现潜在机会，正在确认客户需求和对接人。"],
  tech_discussion: ["Discuss requirements and check technical fit and feasibility.", "正在和客户讨论技术要求、应用场景和可行性。"],
  proposal_quote: ["Prepare or review the proposed scope, quote and delivery terms.", "正在准备或确认方案、报价和交付条件。"],
  sample_poc: ["Send samples or run a proof of concept to validate the solution.", "正在寄样、测试或做概念验证，等结果与反馈。"],
  contract: ["Negotiate commercial terms and finalize or sign the contract.", "正在谈商务条款、确认合同或安排签署。"],
  delivery: ["Track work and deliverables against the agreement.", "已开始按约执行，正在跟踪项目进度和交付。"],
  won: ["Acceptance and payment are complete. The deal leaves the stale list.", "已完成验收和回款，商机会退出停滞预警。"],
  lost: ["The deal did not close. Record the reason to close it.", "本次商机未成交，填写输单原因后即可结案。"],
};

function commonDraft(record: FollowupRecord & { stage: string }) {
  return {
    stage: record.stage,
    nextAction: record.nextAction ?? "",
    nextActionDue: record.nextActionDue ?? "",
    waitingOn: (record.waitingOn || "none") as WaitingOn,
    waitingWho: record.waitingWho ?? "",
  };
}

export function AlertFollowupEditor({ kind, record, onSaved, onCancel }: EditorProps) {
  const { locale, t } = useLocale();
  const hintId = useId();
  const [initial] = useState(() => commonDraft(record));
  const [draft, setDraft] = useState(initial);
  const [initialAmount] = useState(() => "amountCny" in record ? String(record.amountCny ?? "") : "");
  const [amount, setAmount] = useState(initialAmount);
  const [lostReason, setLostReason] = useState("");
  const [note, setNote] = useState("");
  const stageChanged = draft.stage !== initial.stage;
  const isLost = kind === "deal" && draft.stage === "lost";
  const stageOptions: readonly string[] = kind === "deal"
    ? OPP_STAGE_ORDER
    : [...STAGE_FLOW.supplier.stages, ...STAGE_FLOW.supplier.terminal];
  const stageLabel = (value: string) => kind === "deal" ? oppStageLabel(value, locale) : relStageLabel("supplier", value, locale);
  const descriptions: Record<string, [string, string]> = kind === "deal" ? dealHelp : supplierHelp;
  const describe = (value: string) => descriptions[value]?.[locale === "en" ? 0 : 1];

  const saved = () => {
    toast.success(t("Changes saved", "调整已保存"));
    onSaved();
  };
  const dealUpdate = trpc.crm.opportunity.update.useMutation({ onSuccess: saved });
  const supplierUpdate = trpc.crm.supplier.update.useMutation({ onSuccess: saved });
  const logActivity = trpc.crm.activity.create.useMutation({
    onSuccess: () => {
      toast.success(t("Follow-up note saved", "跟进已记录"));
      onSaved();
    },
  });
  const update = kind === "deal" ? dealUpdate : supplierUpdate;
  const busy = update.isPending || logActivity.isPending;
  const hasChanges = stageChanged || draft.nextAction.trim() !== initial.nextAction.trim()
    || draft.nextActionDue !== initial.nextActionDue || draft.waitingOn !== initial.waitingOn
    || draft.waitingWho.trim() !== initial.waitingWho.trim() || amount !== initialAmount;

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !hasChanges || (isLost && !lostReason.trim())) return;
    const nextAction = draft.nextAction.trim();
    const patch = {
      nextAction: nextAction !== initial.nextAction.trim() ? nextAction || null : undefined,
      nextActionDue: draft.nextActionDue !== initial.nextActionDue ? draft.nextActionDue || null : undefined,
      waitingOn: draft.waitingOn !== initial.waitingOn ? draft.waitingOn : undefined,
      waitingWho: draft.waitingWho.trim() !== initial.waitingWho.trim() ? draft.waitingWho.trim() || null : undefined,
    };
    if (kind === "deal") {
      dealUpdate.mutate({ id: record.id, patch: {
        ...patch,
        stage: stageChanged ? draft.stage as Opportunity["stage"] : undefined,
        amountCny: amount !== initialAmount ? (amount ? Number(amount) : null) : undefined,
        lostReason: isLost ? lostReason.trim() : undefined,
      } });
    } else {
      supplierUpdate.mutate({ id: record.id, patch: {
        ...patch,
        stage: stageChanged ? draft.stage as Supplier["stage"] : undefined,
      } });
    }
  }

  return (
    <div className="rounded-xl border border-[var(--n-border)] bg-[var(--n-card)] p-3 sm:p-4">
      <form onSubmit={save}>
        <fieldset disabled={busy} className="min-w-0 space-y-3">
          <div className="grid items-start gap-3 sm:grid-cols-2">
            <label className="grid min-w-0 gap-1 font-medium">
              {t("Target stage", "调整到阶段")}
              <select autoFocus className="nselect w-full" value={draft.stage} aria-describedby={hintId}
                onChange={(event) => setDraft({ ...draft, stage: event.target.value })}>
                {!stageOptions.includes(initial.stage) && <option value={initial.stage}>{stageLabel(initial.stage)}</option>}
                {stageOptions.map((stage) => <option key={stage} value={stage}>{stageLabel(stage)}</option>)}
              </select>
            </label>
            <p id={hintId} className="m-0 pt-1 text-[var(--n-dim)]" aria-live="polite">
              <strong className="block text-[var(--n-text)]">
                {stageChanged ? `${stageLabel(initial.stage)} → ${stageLabel(draft.stage)}` : t(`Current stage · ${stageLabel(initial.stage)}`, `当前阶段 · ${stageLabel(initial.stage)}`)}
              </strong>
              {describe(draft.stage)}
            </p>
          </div>
          <details className="text-[var(--n-dim)]">
            <summary className="cursor-pointer py-1 text-[var(--n-accent)]">{t("See all stages", "查看全部阶段说明")}</summary>
            <dl className="m-0 grid gap-2 py-2 sm:grid-cols-2">
              {stageOptions.map((stage) => (
                <div key={stage}>
                  <dt className="font-medium text-[var(--n-text)]">{stageLabel(stage)}</dt>
                  <dd className="m-0">{describe(stage)}</dd>
                </div>
              ))}
            </dl>
          </details>
          {isLost && (
            <label className="grid gap-1 font-medium">
              {t("Lost reason (required)", "输单原因（必填）")}
              <input className="ninput w-full" required maxLength={255} value={lostReason} onChange={(event) => setLostReason(event.target.value)} />
            </label>
          )}
          <label className="grid gap-1 font-medium">
            {t("Next action", "下一步行动")}
            <input className="ninput w-full" maxLength={500} value={draft.nextAction}
              onChange={(event) => setDraft({ ...draft, nextAction: event.target.value })} />
          </label>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="grid min-w-0 gap-1 font-medium">
              {t("Follow-up date", "下次跟进日期")}
              <input className="ninput min-w-0 w-full" type="date" value={draft.nextActionDue}
                onChange={(event) => setDraft({ ...draft, nextActionDue: event.target.value })} />
            </label>
            <label className="grid min-w-0 gap-1 font-medium">
              {t("Waiting on", "下一步等谁")}
              <select className="nselect w-full" value={draft.waitingOn}
                onChange={(event) => {
                  const waitingOn = event.target.value as WaitingOn;
                  setDraft({ ...draft, waitingOn, waitingWho: waitingOn === initial.waitingOn ? initial.waitingWho : "" });
                }}>
                {WAITING_ON_VALUES.map((value) => <option key={value} value={value}>{WAITING_ON_META[value][locale]}</option>)}
              </select>
            </label>
            {"currency" in record && (
              <label className="grid min-w-0 gap-1 font-medium">
                {t(`Amount (${record.currency})`, `金额（${record.currency}）`)}
                <input className="ninput min-w-0 w-full" type="number" min="0" step="0.01" value={amount}
                  onChange={(event) => setAmount(event.target.value)} />
              </label>
            )}
          </div>
          {draft.waitingOn !== "none" && (
            <label className="grid gap-1 font-medium">
              {t("Person or team (optional)", "联系人或团队（选填）")}
              <input className="ninput w-full" maxLength={120} value={draft.waitingWho}
                onChange={(event) => setDraft({ ...draft, waitingWho: event.target.value })} />
            </label>
          )}
          {update.isError && <p role="alert" className="text-[var(--n-accent)]">{t("Could not save changes. Try again.", "调整未保存，请重试。")}</p>}
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" className="nbtn" onClick={onCancel}>{t("Cancel", "取消")}</button>
            <button type="submit" className="nbtn nbtn-accent" disabled={!hasChanges || (isLost && !lostReason.trim())}>
              {update.isPending ? t("Saving…", "保存中…") : isLost ? t("Confirm lost", "确认输单") : t("Confirm and save", "确认保存")}
            </button>
          </div>
        </fieldset>
      </form>
      {kind === "deal" && (
        <div className="mt-3 flex flex-wrap items-end gap-2 border-t border-[var(--n-border)] pt-3">
          <label className="grid min-w-0 flex-1 basis-48 gap-1 font-medium">
            {t("Quick follow-up note", "快速跟进记录")}
            <input className="ninput w-full" disabled={busy} maxLength={2000} value={note} onChange={(event) => setNote(event.target.value)} />
          </label>
          <button type="button" className="nbtn" disabled={busy || hasChanges || !note.trim()} onClick={() => logActivity.mutate({
            subjectType: "opportunity", subjectId: record.id, kind: "other", summary: note.trim(), nextActionAt: initial.nextActionDue || null,
          })}>{logActivity.isPending ? t("Logging…", "记录中…") : t("Log note", "记跟进")}</button>
          {hasChanges && <p className="m-0 w-full text-[var(--n-dim)]">{t("Confirm your changes before logging a note.", "有待保存的调整，请先「确认保存」。")}</p>}
          {logActivity.isError && <p role="alert" className="m-0 w-full text-[var(--n-accent)]">{t("Could not log the note. Try again.", "跟进未记录，请重试。")}</p>}
        </div>
      )}
    </div>
  );
}
