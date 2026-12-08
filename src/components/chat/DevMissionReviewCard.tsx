"use client";

import React, { useEffect, useState } from "react";
import {
  CheckCircle2,
  XCircle,
  GitBranch,
  FileCode2,
  Eye,
  ShieldCheck,
  Terminal,
  Trash2,
  Check,
  Loader2,
  AlertTriangle,
} from "lucide-react";
import {
  approveDevMission,
  discardDevMission,
  getDevMissionPreview,
  getDevMissionScreenshot,
  type DevMissionChatSummary,
} from "../../app/services/dev-missions.api";

interface DevMissionReviewCardProps {
  mission: DevMissionChatSummary;
  onMissionUpdated?: (updated: DevMissionChatSummary) => void;
}

type ReviewTab = "diff" | "checks" | "preview";

const PHASE_STYLES: Record<
  DevMissionChatSummary["phase"],
  { label: string; badgeClass: string }
> = {
  exploring: {
    label: "Explorando",
    badgeClass: "border-cyan-500/30 bg-cyan-500/10 text-cyan-300",
  },
  planning: {
    label: "Planificando",
    badgeClass: "border-cyan-500/30 bg-cyan-500/10 text-cyan-300",
  },
  isolating: {
    label: "Aislando Worktree",
    badgeClass: "border-cyan-500/30 bg-cyan-500/10 text-cyan-300",
  },
  editing: {
    label: "Editando",
    badgeClass: "border-cyan-500/30 bg-cyan-500/10 text-cyan-300",
  },
  verifying: {
    label: "Verificando",
    badgeClass: "border-amber-500/30 bg-amber-500/10 text-amber-300",
  },
  awaiting_approval: {
    label: "Esperando aprobación",
    badgeClass: "border-amber-400/40 bg-amber-500/15 text-amber-200",
  },
  approved: {
    label: "Integrada",
    badgeClass: "border-emerald-500/40 bg-emerald-500/15 text-emerald-300",
  },
  discarded: {
    label: "Descartada",
    badgeClass: "border-slate-600/50 bg-slate-800/70 text-slate-300",
  },
  failed: {
    label: "Verificación fallida",
    badgeClass: "border-rose-500/40 bg-rose-500/15 text-rose-300",
  },
};

export function DevMissionReviewCard({
  mission: initialMission,
  onMissionUpdated,
}: DevMissionReviewCardProps) {
  const [mission, setMission] = useState<DevMissionChatSummary>(initialMission);
  const [activeTab, setActiveTab] = useState<ReviewTab>(
    initialMission.hasHtmlPreview ? "preview" : "diff"
  );
  const [previewHtml, setPreviewHtml] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [screenshotUrl, setScreenshotUrl] = useState<string | null>(null);
  const [actionBusy, setActionBusy] = useState<"approve" | "discard" | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    setMission(initialMission);
  }, [initialMission]);

  useEffect(() => {
    let cancelled = false;
    if (activeTab === "preview" && mission.hasHtmlPreview && previewHtml === null) {
      setPreviewLoading(true);
      getDevMissionPreview(mission.missionId)
        .then((res) => {
          if (!cancelled) setPreviewHtml(res.html);
        })
        .catch((err) => {
          if (!cancelled) {
            setActionError(
              err instanceof Error ? err.message : "No se pudo cargar la vista previa."
            );
          }
        })
        .finally(() => {
          if (!cancelled) setPreviewLoading(false);
        });
    }
    if (activeTab === "checks" && mission.hasScreenshot && screenshotUrl === null) {
      getDevMissionScreenshot(mission.missionId)
        .then((res) => {
          if (!cancelled) setScreenshotUrl(res.dataUrl);
        })
        .catch(() => {
          // captura opcional
        });
    }
    return () => {
      cancelled = true;
    };
  }, [activeTab, mission.missionId, mission.hasHtmlPreview, mission.hasScreenshot, previewHtml, screenshotUrl]);

  const handleApprove = async () => {
    setActionBusy("approve");
    setActionError(null);
    try {
      const res = await approveDevMission(mission.missionId);
      setMission(res.mission);
      onMissionUpdated?.(res.mission);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Error aprobando misión.");
    } finally {
      setActionBusy(null);
    }
  };

  const handleDiscard = async () => {
    setActionBusy("discard");
    setActionError(null);
    try {
      const res = await discardDevMission(mission.missionId);
      setMission(res.mission);
      onMissionUpdated?.(res.mission);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Error descartando misión.");
    } finally {
      setActionBusy(null);
    }
  };

  const phaseMeta = PHASE_STYLES[mission.phase] ?? PHASE_STYLES.awaiting_approval;
  const diffLines = (mission.unifiedDiff || "").split("\n");

  return (
    <div className="mt-3 overflow-hidden rounded-xl border border-white/[0.10] bg-[#101216] shadow-xl">
      {/* Top Status Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] bg-[#161a20] px-3.5 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold tracking-wide ${phaseMeta.badgeClass}`}
          >
            {phaseMeta.label}
          </span>
          <span className="inline-flex items-center gap-1 rounded-md border border-white/[0.08] bg-[#0d1014] px-2 py-0.5 font-mono text-[10px] text-slate-300">
            <GitBranch className="h-3 w-3 text-[#429ce3]" />
            {mission.branchName || mission.missionId}
          </span>
          <span className="rounded-md border border-white/[0.08] bg-[#0d1014] px-2 py-0.5 font-mono text-[10px] text-cyan-300">
            {mission.modelUsed}
          </span>
        </div>

        <div className="flex items-center gap-1.5 text-[11px]">
          <ShieldCheck
            className={`h-3.5 w-3.5 ${
              mission.mainWorkspaceUntouched ? "text-emerald-400" : "text-cyan-400"
            }`}
          />
          <span
            className={
              mission.mainWorkspaceUntouched ? "text-emerald-300" : "text-cyan-300"
            }
          >
            {mission.mainWorkspaceUntouched
              ? "Workspace principal intacto"
              : `Integrado (${mission.integratedFiles.length} archivo/s)`}
          </span>
        </div>
      </div>

      {/* Changed Files Strip */}
      {mission.changedFiles.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 border-b border-white/[0.06] bg-[#12151a] px-3.5 py-2">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            Archivos:
          </span>
          {mission.changedFiles.map((f) => (
            <span
              key={f.path}
              className="inline-flex items-center gap-1.5 rounded border border-white/[0.08] bg-[#191e26] px-2 py-0.5 font-mono text-[11px] text-slate-200"
            >
              <span
                className={
                  f.status === "added"
                    ? "text-emerald-400"
                    : f.status === "deleted"
                    ? "text-rose-400"
                    : "text-amber-300"
                }
              >
                {f.status === "added" ? "A" : f.status === "deleted" ? "D" : "M"}
              </span>
              <span>{f.path}</span>
              <span className="text-[10px] text-emerald-400">+{f.additions}</span>
              {f.deletions > 0 && (
                <span className="text-[10px] text-rose-400">-{f.deletions}</span>
              )}
            </span>
          ))}
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex items-center gap-1 border-b border-white/[0.08] bg-[#13171d] px-3 pt-2">
        {mission.hasHtmlPreview && (
          <button
            type="button"
            onClick={() => setActiveTab("preview")}
            className={`inline-flex items-center gap-1.5 rounded-t-lg border-x border-t px-3 py-1.5 text-xs font-medium transition ${
              activeTab === "preview"
                ? "border-white/[0.10] bg-[#101216] text-white"
                : "border-transparent text-slate-400 hover:text-slate-200"
            }`}
          >
            <Eye className="h-3.5 w-3.5 text-cyan-400" />
            Vista previa
          </button>
        )}
        <button
          type="button"
          onClick={() => setActiveTab("diff")}
          className={`inline-flex items-center gap-1.5 rounded-t-lg border-x border-t px-3 py-1.5 text-xs font-medium transition ${
            activeTab === "diff"
              ? "border-white/[0.10] bg-[#101216] text-white"
              : "border-transparent text-slate-400 hover:text-slate-200"
          }`}
        >
          <FileCode2 className="h-3.5 w-3.5 text-[#429ce3]" />
          Diff ({mission.changedFiles.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("checks")}
          className={`inline-flex items-center gap-1.5 rounded-t-lg border-x border-t px-3 py-1.5 text-xs font-medium transition ${
            activeTab === "checks"
              ? "border-white/[0.10] bg-[#101216] text-white"
              : "border-transparent text-slate-400 hover:text-slate-200"
          }`}
        >
          <Terminal className="h-3.5 w-3.5 text-emerald-400" />
          Verificaciones ({mission.verifications.filter((v) => v.passed).length}/
          {mission.verifications.length})
        </button>
      </div>

      {/* Tab Body */}
      <div className="p-3.5">
        {activeTab === "preview" && mission.hasHtmlPreview && (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <span>
                Renderizado aislado (<code>sandbox=&quot;allow-scripts&quot;</code>) de{" "}
                <code className="text-cyan-300">{mission.previewEntryFile}</code>
              </span>
            </div>
            {previewLoading ? (
              <div className="flex h-72 items-center justify-center rounded-lg border border-white/[0.08] bg-[#0b0d10] text-xs text-slate-400">
                <Loader2 className="mr-2 h-4 w-4 animate-spin text-cyan-400" />
                Cargando vista previa aislada...
              </div>
            ) : previewHtml ? (
              <iframe
                title={`Vista previa ${mission.missionId}`}
                srcDoc={previewHtml}
                sandbox="allow-scripts"
                className="h-80 w-full rounded-lg border border-white/[0.12] bg-white"
              />
            ) : (
              <div className="rounded-lg border border-white/[0.08] bg-[#0b0d10] p-4 text-xs text-slate-400">
                No se pudo cargar la vista previa HTML.
              </div>
            )}
          </div>
        )}

        {activeTab === "diff" && (
          <div className="max-h-80 overflow-auto rounded-lg border border-white/[0.08] bg-[#0b0d10] font-mono text-[11px] leading-5">
            {mission.unifiedDiff ? (
              diffLines.map((line, i) => {
                const lineClass = line.startsWith("+") && !line.startsWith("+++")
                  ? "bg-emerald-500/12 text-emerald-300"
                  : line.startsWith("-") && !line.startsWith("---")
                  ? "bg-rose-500/12 text-rose-300"
                  : line.startsWith("@@") || line.startsWith("diff --git")
                  ? "bg-cyan-500/10 text-cyan-300 font-semibold"
                  : "text-slate-300";
                return (
                  <div key={i} className={`whitespace-pre px-3 ${lineClass}`}>
                    {line || " "}
                  </div>
                );
              })
            ) : (
              <div className="p-4 text-slate-400">Sin diferencias registradas.</div>
            )}
          </div>
        )}

        {activeTab === "checks" && (
          <div className="space-y-2.5">
            {mission.verifications.map((check, idx) => (
              <div
                key={idx}
                className={`rounded-lg border p-3 ${
                  check.passed
                    ? "border-emerald-500/25 bg-emerald-950/20"
                    : "border-rose-500/30 bg-rose-950/20"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-white">
                    {check.passed ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                    ) : (
                      <XCircle className="h-4 w-4 text-rose-400" />
                    )}
                    <span>{check.name}</span>
                  </div>
                  <span className="font-mono text-[10px] text-slate-400">
                    exit {check.exitCode} · {check.durationMs} ms
                  </span>
                </div>
                <p className="mt-1.5 font-mono text-[11px] text-slate-300 break-words">
                  {check.output}
                </p>
              </div>
            ))}

            {screenshotUrl && (
              <div className="overflow-hidden rounded-lg border border-white/[0.10] bg-[#0b0d10]">
                <div className="border-b border-white/[0.06] px-3 py-1.5 text-[11px] text-slate-400">
                  Captura visual tomada por Playwright (headless offline)
                </div>
                <img
                  src={screenshotUrl}
                  alt={`Captura de verificación ${mission.missionId}`}
                  className="max-h-72 w-full object-contain bg-black"
                />
              </div>
            )}
          </div>
        )}

        {actionError && (
          <div className="mt-3 flex items-center gap-2 rounded-lg border border-rose-500/30 bg-rose-950/30 px-3 py-2 text-xs text-rose-200">
            <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
            <span>{actionError}</span>
          </div>
        )}
      </div>

      {/* Footer Approval / Discard Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.08] bg-[#14181e] px-3.5 py-2.5">
        <span className="font-mono text-[10px] text-slate-400">
          ID: {mission.missionId} · {(mission.durationMs / 1000).toFixed(1)}s
        </span>

        {mission.phase === "awaiting_approval" ? (
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={actionBusy !== null}
              onClick={handleDiscard}
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs font-medium text-rose-200 transition hover:bg-rose-500/20 disabled:opacity-50"
            >
              {actionBusy === "discard" ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Trash2 className="h-3.5 w-3.5" />
              )}
              Descartar
            </button>
            <button
              type="button"
              disabled={actionBusy !== null}
              onClick={handleApprove}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-500 disabled:opacity-50"
            >
              {actionBusy === "approve" ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Check className="h-3.5 w-3.5" />
              )}
              Aprobar e integrar
            </button>
          </div>
        ) : mission.phase === "approved" ? (
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-300">
            <CheckCircle2 className="h-4 w-4" />
            Cambios integrados: {mission.integratedFiles.join(", ")}
          </span>
        ) : mission.phase === "discarded" ? (
          <span className="text-xs text-slate-400">
            Cambios descartados · worktree eliminado
          </span>
        ) : (
          <span className="text-xs text-rose-300">
            No se aplicó ningún cambio al workspace principal
          </span>
        )}
      </div>
    </div>
  );
}
