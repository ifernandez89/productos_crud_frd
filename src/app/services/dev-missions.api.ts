import {
  buildBackendHeaders,
  handleUnauthorizedResponse,
  resolveBackendBaseUrl,
} from "./auth.api";

export type DevMissionPhase =
  | "exploring"
  | "planning"
  | "isolating"
  | "editing"
  | "verifying"
  | "awaiting_approval"
  | "approved"
  | "discarded"
  | "failed";

export interface DevVerificationCheck {
  name: string;
  command: string;
  passed: boolean;
  exitCode: number;
  durationMs: number;
  output: string;
  consoleErrors?: string[];
  pageErrors?: string[];
  pageTitle?: string;
  renderedTextLength?: number;
}

export interface DevMissionChatSummary {
  missionId: string;
  kind: "html_pilot" | "repo_mission";
  objective: string;
  phase: DevMissionPhase;
  modelUsed: string;
  branchName: string;
  planSteps: string[];
  changedFiles: Array<{
    path: string;
    status: "added" | "modified" | "deleted";
    additions: number;
    deletions: number;
  }>;
  unifiedDiff: string;
  verifications: DevVerificationCheck[];
  allVerificationsPassed: boolean;
  previewEntryFile?: string;
  hasHtmlPreview: boolean;
  hasScreenshot: boolean;
  mainWorkspaceUntouched: boolean;
  integratedFiles: string[];
  error?: string;
  durationMs: number;
}

const getBaseUrl = () => resolveBackendBaseUrl();

async function fetchDevJson<T>(path: string, init?: RequestInit): Promise<T> {
  const baseUrl = getBaseUrl();
  const url = `${baseUrl}${path}`;
  const res = await fetch(url, {
    ...init,
    headers: {
      ...buildBackendHeaders({ json: true, accept: true, targetUrl: url }),
      ...(init?.headers ?? {}),
    },
  });
  if (res.status === 401) {
    handleUnauthorizedResponse(res);
    throw new Error("Sesión de operador requerida (401).");
  }
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Error DEV-001 (${res.status}): ${text}`);
  }
  return (await res.json()) as T;
}

export async function getDevMissionPreview(
  missionId: string
): Promise<{ filename: string; html: string }> {
  return fetchDevJson(`/api/jarbees/dev/missions/${encodeURIComponent(missionId)}/preview`, {
    method: "GET",
  });
}

export async function getDevMissionScreenshot(
  missionId: string
): Promise<{ mimeType: string; dataUrl: string }> {
  return fetchDevJson(`/api/jarbees/dev/missions/${encodeURIComponent(missionId)}/screenshot`, {
    method: "GET",
  });
}

export async function approveDevMission(
  missionId: string
): Promise<{ success: boolean; mission: DevMissionChatSummary }> {
  return fetchDevJson(`/api/jarbees/dev/missions/${encodeURIComponent(missionId)}/approve`, {
    method: "POST",
    body: JSON.stringify({}),
  });
}

export async function discardDevMission(
  missionId: string
): Promise<{ success: boolean; mission: DevMissionChatSummary }> {
  return fetchDevJson(`/api/jarbees/dev/missions/${encodeURIComponent(missionId)}/discard`, {
    method: "POST",
    body: JSON.stringify({}),
  });
}
