import { useEffect, useState } from "react";
import { Check, X } from "lucide-react";
import { toast } from "sonner";
import {
  EmptyState,
  ErrorState,
  fmtTime,
  LoadingState,
  PageHeader,
  PillButton,
  SectionHeading,
  SeverityBadge,
  StatusBadge,
} from "@/components/ap/Kit";
import { Modal } from "@/components/ui/Modal";
import { apiRequest, getCachedApi } from "@/services/api";
import { hasCapability } from "@/services/rbac";
import type { ApprovalItem, RoleName } from "@/types";

export function ApprovalsPage({
  workspaceId,
  userRole,
  onApprovalsChanged,
}: {
  workspaceId: string;
  userRole: RoleName;
  onApprovalsChanged: () => void;
}) {
  const canDecide = hasCapability(userRole, "approvals.decide");
  const initialCached = getCachedApi<{ items: ApprovalItem[] }>("/approvals?status=all", workspaceId);
  const [items, setItems] = useState<ApprovalItem[]>(initialCached?.items ?? []);
  const [filter, setFilter] = useState<"all" | "pending" | "approved" | "rejected">("all");
  const [loading, setLoading] = useState(!initialCached);
  const [error, setError] = useState<string | null>(null);

  const [reviewing, setReviewing] = useState<{ item: ApprovalItem; decision: "approved" | "rejected" } | null>(null);
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const load = () => {
    const reqPath = `/approvals?status=${filter}`;
    const cached = getCachedApi<{ items: ApprovalItem[] }>(reqPath, workspaceId);
    if (cached) {
      setItems(cached.items);
      setLoading(false);
    } else {
      setLoading(true);
    }
    setError(null);
    apiRequest<{ items: ApprovalItem[] }>(reqPath)
      .then((res) => setItems(res.items))
      .catch((e) => {
        if (!getCachedApi(reqPath, workspaceId)) setError(e.message);
      })
      .finally(() => setLoading(false));
  };

  useEffect(load, [workspaceId, filter]);

  const submitDecision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewing) return;
    setSubmitting(true);
    try {
      await apiRequest(`/approvals/${reviewing.item.id}/decide`, {
        method: "POST",
        body: JSON.stringify({ decision: reviewing.decision, reviewerNotes: notes }),
      });
      toast.success(
        reviewing.decision === "approved"
          ? `Approved ${reviewing.item.agent_name} — paused workflow resumed!`
          : `Rejected ${reviewing.item.agent_name} action — workflow halted.`,
      );
      setReviewing(null);
      setNotes("");
      load();
      onApprovalsChanged();
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return <LoadingState label="Loading human-in-the-loop approval queue…" />;
  if (error) return <ErrorState title="Failed to load approvals" description={error} retry={load} />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Human-in-the-Loop Approvals"
        description="Review high-risk agent tool requests paused by Governance policies. Approving resumes paused multi-agent workflows automatically."
      />

      <div className="flex flex-wrap gap-2">
        {(["all", "pending", "approved", "rejected"] as const).map((st) => (
          <PillButton
            key={st}
            size="sm"
            variant={filter === st ? "primary" : "outline"}
            onClick={() => setFilter(st)}
            className="capitalize"
          >
            {st}
          </PillButton>
        ))}
      </div>

      {items.length === 0 ? (
        <EmptyState
          title="No approval requests in this view"
          description="Execute a workflow containing sensitive tools (e.g. deploy_patch or execute_payout) to trigger a human approval gate."
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {items.map((ap) => (
            <div key={ap.id} className="min-w-0 flex flex-col justify-between rounded-3xl border bg-card p-4 shadow-xs sm:p-6">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <SeverityBadge severity={ap.risk_level} label={`${ap.risk_level} risk`} />
                    <StatusBadge status={ap.status} />
                  </div>
                  <span className="mono break-all text-xs text-muted-foreground">{ap.id}</span>
                </div>

                <h3 className="mt-3 font-display text-lg font-medium text-foreground">{ap.action_summary}</h3>
                <p className="mt-1 text-sm text-muted-foreground">{ap.reason}</p>

                <div className="mt-4 grid grid-cols-1 gap-2 rounded-2xl border bg-secondary/40 p-3 text-xs sm:grid-cols-2">
                  <div>
                    <span className="text-muted-foreground">Agent:</span>{" "}
                    <strong className="text-foreground">{ap.agent_name}</strong>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Tool:</span>{" "}
                    <span className="mono font-medium text-foreground">{ap.tool_name}</span>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Workflow:</span>{" "}
                    <span className="text-foreground">{ap.workflow_name}</span>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Requested:</span>{" "}
                    <span className="text-foreground">{fmtTime(ap.requested_at)}</span>
                  </div>
                </div>

                {Object.keys(ap.context).length > 0 && (
                  <pre className="mono mt-3 overflow-x-auto rounded-2xl border bg-secondary/25 p-3 text-[11px] text-muted-foreground">
                    {JSON.stringify(ap.context, null, 2)}
                  </pre>
                )}
              </div>

              <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t pt-4">
                {ap.status === "pending" ? (
                  canDecide ? (
                    <>
                      <span className="text-xs text-muted-foreground">Awaiting reviewer decision</span>
                      <div className="flex gap-2">
                        <PillButton
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setReviewing({ item: ap, decision: "rejected" });
                            setNotes("");
                          }}
                        >
                          <X className="size-3.5" /> Reject
                        </PillButton>
                        <PillButton
                          size="sm"
                          onClick={() => {
                            setReviewing({ item: ap, decision: "approved" });
                            setNotes("Verified parameters and risk context.");
                          }}
                        >
                          <Check className="size-3.5" /> Approve & Resume
                        </PillButton>
                      </div>
                    </>
                  ) : (
                    <span className="text-xs text-muted-foreground">
                      Awaiting Approver or Admin review (read-only for {userRole})
                    </span>
                  )
                ) : (
                  <div className="w-full text-xs text-muted-foreground">
                    <SectionHeading title="" />
                    Reviewed by <strong className="text-foreground">{ap.reviewer_name ?? "Operator"}</strong> at{" "}
                    {fmtTime(ap.reviewed_at)} — <em>{ap.reviewer_notes || "No notes"}</em>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal
        open={Boolean(reviewing)}
        onClose={() => setReviewing(null)}
        title={reviewing?.decision === "approved" ? "Approve & Resume Workflow" : "Reject Agent Action"}
        description={reviewing?.item.action_summary}
      >
        <form onSubmit={submitDecision} className="space-y-4">
          <div>
            <label className="text-xs font-medium text-muted-foreground">Reviewer Justification / Notes</label>
            <textarea
              required
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Record review justification for the immutable SHA-256 audit chain…"
              className="mt-1 w-full rounded-xl border bg-background p-3 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <PillButton variant="outline" onClick={() => setReviewing(null)}>
              Cancel
            </PillButton>
            <PillButton
              type="submit"
              variant={reviewing?.decision === "rejected" ? "danger" : "primary"}
              disabled={submitting}
            >
              {submitting ? "Submitting…" : reviewing?.decision === "approved" ? "Confirm Approval" : "Confirm Rejection"}
            </PillButton>
          </div>
        </form>
      </Modal>
    </div>
  );
}
