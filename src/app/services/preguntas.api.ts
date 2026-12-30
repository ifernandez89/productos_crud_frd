// app/services/preguntas.api.ts

import { MAX_MESSAGE_LENGTH } from "@/lib/utils";
import {
  buildBackendHeaders,
  handleUnauthorizedResponse,
  resolveBackendBaseUrl,
} from "./auth.api";
import type { DevMissionChatSummary } from "./dev-missions.api";

export const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL;
const getBaseUrl = () => resolveBackendBaseUrl();

// ─── Keys localStorage ────────────────────────────────────────────────────────
const JARBEES_SESSION_KEY        = "jarbees_session_id";
const LAST_ASSISTANT_MESSAGE_KEY = "jarbees_last_assistant_message";
const ACTIVE_DISCIPLINE_KEY      = "jarbees_active_discipline_mode";
const GEO_CACHE_KEY              = "jarbees_geo_coords";
const GEO_CACHE_TTL_MS           = 24 * 60 * 60 * 1000;

// ─── Tipos ────────────────────────────────────────────────────────────────────
export type JarBeesResponse = {
  answer: string;
  sessionId: string | null;
  lastMessage?: string;
  mode?: string;
  model?: string;
  devMission?: DevMissionChatSummary;
};

export interface Discipline {
  id: string;
  name: string;
  icon: string;
  category?: string;
  model?: string;
  description: string;
  suggestedPrompt: string;
  tags?: string[];
}

export const SUPPORTED_CHAT_DISCIPLINE_IDS = new Set([
  "auto",
  "chatbot",
  "coder",
  "traductor",
  "ocr",
  "rag",
  "planner",
  "tools",
]);

const DISCIPLINE_ORDER = [
  "auto",
  "chatbot",
  "coder",
  "traductor",
  "ocr",
  "rag",
  "planner",
  "tools",
];

export const DEFAULT_DISCIPLINES: Discipline[] = [
  {
    id: "auto",
    name: "Automático (Router)",
    icon: "🧭",
    category: "Enrutador",
    model: "qwen3:8b",
    description: "Detecta y enruta automáticamente la consulta al especialista adecuado.",
    suggestedPrompt: "Escribe un mensaje o haz cualquier pregunta...",
    tags: ["auto", "router", "inteligente"],
  },
  {
    id: "chatbot",
    name: "Chat General",
    icon: "💬",
    category: "Conversación",
    model: "qwen3:8b",
    description: "Conversación fluida, razonamiento cotidiano y asistencia general.",
    suggestedPrompt: "Hola, ¿en qué me puedes ayudar hoy?",
    tags: ["chat", "asistente", "general"],
  },
  {
    id: "coder",
    name: "Código & Desarrollo",
    icon: "💻",
    category: "Programación",
    model: "bonsai25",
    description: "Programación, debugging, refactorización y arquitectura en TypeScript/Python/SQL.",
    suggestedPrompt: "Escribe una función en TypeScript para...",
    tags: ["code", "dev", "typescript", "python"],
  },
  {
    id: "traductor",
    name: "Traductor",
    icon: "🌐",
    category: "Traducción",
    model: "qwen3:8b",
    description: "Traducción directa de textos o PDFs adjuntos al español.",
    suggestedPrompt: "Traduce el siguiente texto al español manteniendo el tono técnico...",
    tags: ["traduccion", "idiomas", "translate", "pdf"],
  },
  {
    id: "ocr",
    name: "PDF & Documentos (OCR)",
    icon: "📄",
    category: "Documentos",
    model: "bonsai25",
    description: "Extracción de texto (OCR), análisis visual de imágenes y documentos.",
    suggestedPrompt: "Extrae el texto y resume el documento adjunto...",
    tags: ["ocr", "pdf", "escaneo", "texto"],
  },
  {
    id: "rag",
    name: "Búsqueda RAG & Memoria",
    icon: "🔎",
    category: "Conocimiento",
    model: "bge-m3:latest",
    description: "Recuperación vectorial sobre documentos y memoria permanente.",
    suggestedPrompt: "Busca en la biblioteca de documentos información sobre...",
    tags: ["rag", "busqueda", "documentos", "memoria"],
  },
  {
    id: "planner",
    name: "JarBees Planner",
    icon: "🧠",
    category: "Planificación",
    model: "JarBees Execution Engine",
    description: "Descomposición multi-paso de objetivos complejos vía /api/jarbees/planner.",
    suggestedPrompt: "Crea un plan paso a paso para desarrollar...",
    tags: ["plan", "planner", "orquestacion"],
  },
  {
    id: "tools",
    name: "Herramientas",
    icon: "🛠️",
    category: "Acciones",
    model: "Tool Execution Engine",
    description: "Clima, búsqueda web, astronomía, calendario maya/hebreo y telemetría.",
    suggestedPrompt: "¿Cómo está el clima hoy?",
    tags: ["tools", "clima", "web", "astronomia"],
  },
];

export type HistoryMessage = {
  role: "user" | "assistant";
  content: string;
  timestamp?: string;
};

type GeoCoords = { latitude: number; longitude: number };
type GeoCache  = GeoCoords & { timestamp: number };

// ─── Mensajes de error ────────────────────────────────────────────────────────
export const SERVICE_ERRORS = {
  auth_required:       "🔒 Sesión de operador requerida o expirada (401). Iniciá sesión arriba para usar JarBees.",
  backend_unreachable: "⚠️ No pude conectarme al servidor. Verificá que el backend esté corriendo.",
  ollama_down:         "⚠️ El modelo de IA (Ollama) no está disponible en este momento. Intentá más tarde.",
  timeout:             "⚠️ La respuesta tardó demasiado. El servidor puede estar bajo carga, intentá de nuevo.",
  server_error:        "⚠️ Error interno del servidor. Si el problema persiste, reiniciá el backend.",
  network_error:       "⚠️ Sin conexión a internet. Verificá tu red e intentá de nuevo.",
  unknown:             "⚠️ Ocurrió un error inesperado. Intentá de nuevo.",
} as const;

export function classifyError(error: unknown): string {
  if (!(error instanceof Error)) return SERVICE_ERRORS.unknown;
  const msg = error.message.toLowerCase();

  if (
    msg.includes("401") ||
    msg.includes("unauthorized") ||
    msg.includes("sesión de operador") ||
    msg.includes("operador autenticado") ||
    msg.includes("jwt")
  ) {
    return SERVICE_ERRORS.auth_required;
  }
  if (
    msg.includes("failed to fetch") ||
    msg.includes("networkerror") ||
    msg.includes("network request failed") ||
    msg.includes("econnrefused")
  ) {
    return typeof navigator !== "undefined" && !navigator.onLine
      ? SERVICE_ERRORS.network_error
      : SERVICE_ERRORS.backend_unreachable;
  }
  if (msg.includes("timeout") || msg.includes("aborted") || msg.includes("timed out"))
    return SERVICE_ERRORS.timeout;
  if (
    msg.includes("ollama") ||
    msg.includes("11434") ||
    msg.includes("503") ||
    msg.includes("service unavailable")
  )
    return SERVICE_ERRORS.ollama_down;
  if (
    msg.includes("500") || msg.includes("502") ||
    msg.includes("504") || msg.includes("error en la api")
  )
    return SERVICE_ERRORS.server_error;

  return `⚠️ ${error.message}`;
}

// ─── localStorage helpers ─────────────────────────────────────────────────────
const getStoredSessionId = (): string | null => {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(JARBEES_SESSION_KEY);
};

const storeSessionId = (sessionId: string | null) => {
  if (typeof window === "undefined" || !sessionId) return;
  window.localStorage.setItem(JARBEES_SESSION_KEY, sessionId);
};

const storeLastAssistantMessage = (message: string | null) => {
  if (typeof window === "undefined" || message === null) return;
  window.localStorage.setItem(LAST_ASSISTANT_MESSAGE_KEY, message);
};

export const clearStoredSession = () => {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(JARBEES_SESSION_KEY);
  window.localStorage.removeItem(LAST_ASSISTANT_MESSAGE_KEY);
};

export const getLastAssistantMessage = (): string | null => {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(LAST_ASSISTANT_MESSAGE_KEY);
};

export const getStoredDisciplineMode = (): string => {
  if (typeof window === "undefined") return "auto";
  const stored = window.localStorage.getItem(ACTIVE_DISCIPLINE_KEY) || "auto";
  return SUPPORTED_CHAT_DISCIPLINE_IDS.has(stored) ? stored : "auto";
};

export const storeDisciplineMode = (mode: string) => {
  if (typeof window === "undefined") return;
  const safeMode = SUPPORTED_CHAT_DISCIPLINE_IDS.has(mode) ? mode : "auto";
  window.localStorage.setItem(ACTIVE_DISCIPLINE_KEY, safeMode);
};

// ─── Geolocalización ─────────────────────────────────────────────────────────
const getCachedGeoCoords = (): GeoCoords | null => {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(GEO_CACHE_KEY);
    if (!raw) return null;
    const cache = JSON.parse(raw) as GeoCache;
    if (Date.now() - cache.timestamp > GEO_CACHE_TTL_MS) {
      window.localStorage.removeItem(GEO_CACHE_KEY);
      return null;
    }
    return { latitude: cache.latitude, longitude: cache.longitude };
  } catch { return null; }
};

const storeGeoCoords = (coords: GeoCoords) => {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      GEO_CACHE_KEY,
      JSON.stringify({ ...coords, timestamp: Date.now() })
    );
  } catch { /* ignore */ }
};

const getCurrentPosition = (): Promise<GeoCoords> =>
  new Promise((resolve, reject) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      reject(new Error("Geolocalización no soportada")); return;
    }
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ latitude: p.coords.latitude, longitude: p.coords.longitude }),
      reject,
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 600000 }
    );
  });

const isWeatherQuery = (message: string) =>
  /\b(clima|tiempo|temperatura|lluvia|pron[oó]stico|meteorolog[ií]a|nublado|soleado|viento|tormenta|nevado|helada|humedad)\b/
    .test(message.toLowerCase());

const resolveGeoCoords = async (message: string): Promise<GeoCoords | null> => {
  if (!isWeatherQuery(message)) return null;
  const cached = getCachedGeoCoords();
  if (cached) return cached;
  try {
    const coords = await getCurrentPosition();
    storeGeoCoords(coords);
    return coords;
  } catch { return null; }
};

// ─── Headers helper ───────────────────────────────────────────────────────────
const buildHeaders = (targetUrl?: string): Record<string, string> =>
  buildBackendHeaders({ json: true, accept: true, targetUrl });

// ─── Catálogo Dinámico de Especialistas / Disciplinas ─────────────────────────
export async function fetchDisciplines(): Promise<Discipline[]> {
  const baseUrl = getBaseUrl();
  const endpoints = [
    `${baseUrl}/api/aichat/disciplines`,
    `${baseUrl}/api/jarbees/disciplines`,
  ];

  for (const url of endpoints) {
    try {
      const res = await fetch(url, {
        method: "GET",
        headers: buildHeaders(url),
      });

      if (res.status === 401) {
        handleUnauthorizedResponse(res);
        break;
      }

      if (res.ok) {
        const data = await res.json();
        const list = data?.disciplines || (Array.isArray(data) ? data : []);
        if (Array.isArray(list) && list.length > 0) {
          // Merge with curated chat defaults and filter unsupported/redundant modes
          const map = new Map<string, Discipline>();
          DEFAULT_DISCIPLINES.forEach((d) => map.set(d.id, d));
          list.forEach((item: Discipline) => {
            if (item && item.id && SUPPORTED_CHAT_DISCIPLINE_IDS.has(item.id)) {
              const existing = map.get(item.id);
              map.set(item.id, existing ? { ...existing, ...item } : item);
            }
          });
          return Array.from(map.values()).sort((a, b) => {
            const idxA = DISCIPLINE_ORDER.indexOf(a.id);
            const idxB = DISCIPLINE_ORDER.indexOf(b.id);
            return (idxA === -1 ? 999 : idxA) - (idxB === -1 ? 999 : idxB);
          });
        }
      }
    } catch {
      // Intentar el siguiente endpoint
    }
  }

  return DEFAULT_DISCIPLINES;
}

// ─── NIVEL 1: Obtener / crear sesión ─────────────────────────────────────────
/**
 * Llama a GET /api/jarbees/session?sessionId=xxx una sola vez al inicio.
 * Si el backend no tiene esa sesión, crea una nueva y la devuelve.
 * Guarda el sessionId resultante en localStorage.
 */
export async function initSession(): Promise<string | null> {
  try {
    const baseUrl = getBaseUrl();
    const stored = getStoredSessionId();
    const url = stored
      ? `${baseUrl}/api/jarbees/session?sessionId=${stored}`
      : `${baseUrl}/api/jarbees/session`;

    const res = await fetch(url, { method: "GET", headers: buildHeaders(url) });
    if (!res.ok) {
      handleUnauthorizedResponse(res);
      return stored;
    }

    const data = (await res.json()) as { sessionId: string };
    storeSessionId(data.sessionId);
    return data.sessionId;
  } catch {
    return getStoredSessionId();
  }
}

// ─── NIVEL 1: Recuperar historial al recargar ─────────────────────────────────
/**
 * Llama a GET /api/jarbees/history?sessionId=xxx para reconstruir el chat.
 */
export async function fetchHistory(sessionId: string): Promise<HistoryMessage[]> {
  try {
    const url = `${getBaseUrl()}/api/jarbees/history?sessionId=${sessionId}`;
    const res = await fetch(url, { method: "GET", headers: buildHeaders(url) });
    if (!res.ok) {
      handleUnauthorizedResponse(res);
      return [];
    }
    const data = (await res.json()) as { messages: HistoryMessage[] };
    return Array.isArray(data.messages) ? data.messages : [];
  } catch {
    return [];
  }
}

// ─── Limpiar historial y reiniciar sesión ─────────────────────────────────────
/**
 * Intenta eliminar el historial en el backend para la sesión activa o especificada.
 */
export async function clearBackendHistory(sessionId?: string): Promise<boolean> {
  const sid = sessionId || getStoredSessionId();
  if (!sid) return false;
  try {
    const url = `${getBaseUrl()}/api/jarbees/history?sessionId=${sid}`;
    const res = await fetch(url, { method: "DELETE", headers: buildHeaders(url) });
    if (!res.ok) handleUnauthorizedResponse(res);
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Reinicia la sesión: borra el sessionId de localStorage e inicializa una nueva sesión en el backend.
 */
export async function resetSession(): Promise<string | null> {
  clearStoredSession();
  return initSession();
}

// ─── NIVEL 1/2/3: Enviar pregunta con modo de especialista ───────────────────
export async function hacerPregunta(
  message: string,
  provider?: "llamacpp" | "ollama" | "openrouter",
  options?: {
    mode?: string;
    latitude?: number;
    longitude?: number;
    autoGeolocation?: boolean;
  }
): Promise<JarBeesResponse> {
  if (message.length > MAX_MESSAGE_LENGTH) {
    throw new Error(`Mensaje demasiado largo. Máximo ${MAX_MESSAGE_LENGTH} caracteres.`);
  }

  try {
    const baseUrl = getBaseUrl();
    const sessionId = getStoredSessionId();
    const mode = options?.mode || getStoredDisciplineMode();

    let latitude: number | undefined;
    let longitude: number | undefined;

    if (options?.latitude !== undefined && options?.longitude !== undefined) {
      latitude = options.latitude;
      longitude = options.longitude;
    } else if (options?.autoGeolocation) {
      const coords = await resolveGeoCoords(message);
      if (coords) { latitude = coords.latitude; longitude = coords.longitude; }
    }

    const body: Record<string, unknown> = {
      message,
      pregunta: message,
      sessionId,
      mode,
    };

    if (provider) {
      body.provider = provider;
    }

    if (latitude !== undefined && longitude !== undefined) {
      body.latitude = latitude;
      body.longitude = longitude;
    }

    // Intentar primero con el endpoint principal de consulta
    const url = `${baseUrl}/api/jarbees/query`;
    let res = await fetch(url, {
      method: "POST",
      headers: buildHeaders(url),
      body: JSON.stringify(body),
    });

    if (res.status === 401) {
      handleUnauthorizedResponse(res);
      throw new Error("Sesión de operador requerida (401): iniciá sesión para consultar a JarBees.");
    }

    if (!res.ok) {
      // Fallback a /api/aichat/preguntar (con prefijo /api)
      try {
        const altUrl = `${baseUrl}/api/aichat/preguntar`;
        const altRes = await fetch(altUrl, {
          method: "POST",
          headers: buildHeaders(altUrl),
          body: JSON.stringify(body),
        });
        if (altRes.status === 401) {
          handleUnauthorizedResponse(altRes);
          throw new Error("Sesión de operador requerida (401): iniciá sesión para consultar a JarBees.");
        }
        if (altRes.ok) {
          res = altRes;
        }
      } catch (fallbackErr) {
        if (fallbackErr instanceof Error && fallbackErr.message.includes("401")) {
          throw fallbackErr;
        }
        // mantener el error original si falla fallback
      }
    }

    if (!res.ok) {
      if (res.status === 401) {
        handleUnauthorizedResponse(res);
      }
      const errorBody = await res.text();
      throw new Error(`Error en la API (${res.status}): ${errorBody}`);
    }

    const data = (await res.json()) as JarBeesResponse;
    if (data.sessionId) storeSessionId(data.sessionId);

    const lastMessage = data.lastMessage ?? data.answer;
    storeLastAssistantMessage(lastMessage);

    return {
      ...data,
      lastMessage,
      mode: data.mode ?? mode,
      model: data.model,
    };
  } catch (error) {
    throw error instanceof Error ? error : new Error("Ocurrió un error desconocido.");
  }
}
