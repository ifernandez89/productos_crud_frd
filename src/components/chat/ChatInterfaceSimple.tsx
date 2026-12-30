"use client";
import { useState, useEffect, useRef, useMemo } from "react";
import { useRouter } from "next/navigation";
import { RotateCcw, Check, Lock, LogOut } from "lucide-react";
import {
  AUTH_CHANGED_EVENT,
  clearAuthSession,
  getAuthSession,
  openOperatorLoginModal,
} from "../../app/services/auth.api";
import { ChatInputSimple } from "./ChatInputSimple";
import { ChatMessageCompact } from "./ChatMessageCompact";
import { DisciplineSelector } from "./DisciplineSelector";
import { JarBeeAvatar } from "./JarBeeAvatar";
import { loadConversation, saveConversation, deleteConversation } from "@/lib/db";
import { MAX_MESSAGE_LENGTH } from "@/lib/utils";
import {
  hacerPregunta,
  classifyError,
  initSession,
  resetSession,
  clearBackendHistory,
  fetchHistory,
  fetchDisciplines,
  DEFAULT_DISCIPLINES,
  getStoredDisciplineMode,
  storeDisciplineMode,
  type Discipline,
  type HistoryMessage,
} from "../../app/services/preguntas.api";
import {
  analyzeImage,
  createPlanner,
  ingestPdf,
  ocrDocument,
  translatePdf,
  getLibraryIndex,
  sendVoiceChat,
  type LibraryIndexItem,
  type VisionMode,
} from "../../app/services/jarbees.api";
import type { AttachedFile } from "./ChatInputSimple";
import type { DevMissionChatSummary } from "../../app/services/dev-missions.api";

interface Message {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
  timestamp: Date;
  responseTime?: number;
  isError?: boolean;
  mode?: string;
  model?: string;
  devMission?: DevMissionChatSummary;
}

interface SpeechRecognitionEventLike extends Event {
  results: {
    [index: number]: {
      [index: number]: {
        transcript: string;
      };
      length: number;
    };
    length: number;
  };
}

interface SpeechRecognitionErrorEventLike extends Event {
  error: string;
}

interface SpeechRecognitionLike {
  start: () => void;
  stop: () => void;
  abort: () => void;
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onstart: ((event: Event) => void) | null;
  onend: ((event: Event) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
}

export default function ChatInterfaceSimple() {
  const router = useRouter();
  const [messages, setMessages] = useState<Message[]>([]);
  const [inputValue, setInputValue] = useState("");
  const [inputError, setInputError] = useState<string | null>(null);
  const [isTyping, setIsTyping] = useState(false);
  const [attachedFile, setAttachedFile] = useState<AttachedFile | null>(null);
  const [audioEnabled] = useState(true);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [beat, setBeat] = useState(0);
  const speechRequest = useRef(0);
  const isSpeaking = speakingId !== null;

  useEffect(() => () => {
    speechRequest.current++;
    window.speechSynthesis?.cancel();
  }, []);
  const [speechSupported, setSpeechSupported] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const voiceRef = useRef<SpeechSynthesisVoice | null>(null);
  const [librarySuggestions, setLibrarySuggestions] = useState<LibraryIndexItem[]>([]);
  const [isClearing, setIsClearing] = useState(false);
  const [justCleared, setJustCleared] = useState(false);

  // Autenticación de operador (Security Kernel B1)
  const [authOperator, setAuthOperator] = useState<string | null>(null);
  const [isAuthenticated, setIsAuthenticated] = useState(false);

  useEffect(() => {
    const syncAuth = () => {
      const session = getAuthSession();
      setIsAuthenticated(session.isAuthenticated);
      setAuthOperator(session.operatorId);
    };
    syncAuth();
    window.addEventListener(AUTH_CHANGED_EVENT, syncAuth);
    return () => window.removeEventListener(AUTH_CHANGED_EVENT, syncAuth);
  }, []);

  // Especialistas / Disciplinas
  const [disciplines, setDisciplines] = useState<Discipline[]>(DEFAULT_DISCIPLINES);
  const [selectedMode, setSelectedMode] = useState<string>("auto");

  // Cargar catálogo de disciplinas y recuperar modo persistente
  useEffect(() => {
    let mounted = true;
    const storedMode = getStoredDisciplineMode();
    setSelectedMode(storedMode);
    if (!isAuthenticated) return () => { mounted = false; };

    (async () => {
      try {
        const list = await fetchDisciplines();
        if (mounted && list.length > 0) {
          setDisciplines(list);
        }
      } catch (err) {
        console.warn("No se pudo cargar disciplinas:", err);
      }
    })();
    return () => { mounted = false; };
  }, [isAuthenticated]);

  const handleSelectDiscipline = (disc: Discipline) => {
    setSelectedMode(disc.id);
    storeDisciplineMode(disc.id);
  };

  const activeDiscipline = useMemo(() => {
    return disciplines.find((d) => d.id === selectedMode) || disciplines[0] || DEFAULT_DISCIPLINES[0];
  }, [disciplines, selectedMode]);

  // Cargar índice de la biblioteca para autocompletado
  useEffect(() => {
    let mounted = true;
    if (!isAuthenticated) return () => { mounted = false; };

    (async () => {
      try {
        const docs = await getLibraryIndex();
        if (mounted) {
          setLibrarySuggestions(docs);
        }
      } catch (error) {
        console.warn("No se pudo cargar el índice de la biblioteca para autocompletado:", error);
      }
    })();
    return () => { mounted = false; };
  }, [isAuthenticated]);

  const MAX_IN_MEMORY = 200;

  // Nombres de voces masculinas conocidas
  const MALE_VOICE_NAMES = [
    "Microsoft Pablo", "Microsoft Jorge", "Google español",
    "Jorge", "Pablo", "Diego", "Carlos", "Ricardo", "Miguel",
  ];

  const FEMALE_KEYWORDS = ["female", "femenina", "mujer", "woman", "laura", "helena",
    "mónica", "monica", "paulina", "luciana", "isabela", "rosa", "sabina", "lupe"];

  const selectMaleVoice = (): SpeechSynthesisVoice | null => {
    const voices = window.speechSynthesis.getVoices();
    if (!voices.length) return null;

    const esVoices = voices.filter((v) =>
      v.lang.startsWith("es") || v.lang.startsWith("ES"),
    );
    const pool = esVoices.length ? esVoices : voices;

    for (const name of MALE_VOICE_NAMES) {
      const match = pool.find((v) =>
        v.name.toLowerCase().includes(name.toLowerCase()),
      );
      if (match) return match;
    }

    const nonFemale = pool.filter(
      (v) => !FEMALE_KEYWORDS.some((kw) => v.name.toLowerCase().includes(kw)),
    );
    return nonFemale[0] ?? pool[0] ?? null;
  };

  const getOrLoadVoice = (callback: (voice: SpeechSynthesisVoice | null) => void) => {
    if (voiceRef.current) {
      callback(voiceRef.current);
      return;
    }
    const voices = window.speechSynthesis.getVoices();
    if (voices.length) {
      voiceRef.current = selectMaleVoice();
      callback(voiceRef.current);
    } else {
      window.speechSynthesis.onvoiceschanged = () => {
        voiceRef.current = selectMaleVoice();
        window.speechSynthesis.onvoiceschanged = null;
        callback(voiceRef.current);
      };
    }
  };

  const sanitizeForSpeech = (text: string): string =>
    text
      // emojis y símbolos Unicode
      .replace(/[\u{1F000}-\u{1FFFF}]/gu, "")
      .replace(/[\u{2600}-\u{27BF}]/gu, "")
      // markdown: negrita, cursiva, código, encabezados, listas, separadores
      .replace(/#{1,6}\s*/g, "")
      .replace(/\*{1,3}([^*]*)\*{1,3}/g, "$1")
      .replace(/_{1,2}([^_]*)_{1,2}/g, "$1")
      .replace(/`{1,3}[^`]*`{1,3}/g, "")
      .replace(/^[-*•·]\s+/gm, "")
      .replace(/^\d+\.\s+/gm, "")
      .replace(/^>\s*/gm, "")
      .replace(/[-]{3,}/g, "")
      // URLs
      .replace(/https?:\/\/\S+/g, "")
      // espacios múltiples y líneas vacías extra
      .replace(/\n{3,}/g, "\n\n")
      .trim();

  const speakText = (text: string, id: string) => {
    if (!speechSupported || !audioEnabled) return;
    const request = ++speechRequest.current;
    setSpeakingId(null);
    window.speechSynthesis.cancel();
    getOrLoadVoice((voice) => {
      if (request !== speechRequest.current) return;
      const utterance = new SpeechSynthesisUtterance(sanitizeForSpeech(text));
      utterance.lang = "es-ES";
      utterance.rate = 0.92;
      utterance.pitch = 0.75;
      utterance.volume = 1;
      if (voice) utterance.voice = voice;
      utterance.onstart = () => {
        if (request === speechRequest.current) setSpeakingId(id);
      };
      utterance.onboundary = () => {
        if (request === speechRequest.current) setBeat(value => value + 1);
      };
      utterance.onend = utterance.onerror = () => {
        if (request === speechRequest.current) setSpeakingId(null);
      };
      window.speechSynthesis.speak(utterance);
    });
  };

  const stopSpeaking = () => {
    speechRequest.current++;
    window.speechSynthesis.cancel();
    setSpeakingId(null);
  };

  // ─── NIVEL 1: Init sesión + recuperar historial del backend ─────────────────
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        if (!isAuthenticated) {
          // Sin JWT: restaurar historial local de IndexedDB sin disparar 401 innecesarios al arranque
          const saved = await loadConversation("default");
          if (mounted && saved?.messages) {
            const msgs = Array.isArray(saved.messages) ? saved.messages : [];
            setMessages(msgs.slice(-MAX_IN_MEMORY));
          }
          return;
        }

        // 1. Obtener / crear sessionId en el backend
        const sessionId = await initSession();

        if (!mounted) return;

        if (sessionId) {
          // 2. Recuperar historial del backend para reconstruir el chat
          const history = await fetchHistory(sessionId);

          if (mounted && history.length > 0) {
            const msgs: Message[] = history.map((h: HistoryMessage, i: number) => ({
              id: `history-${i}`,
              role: h.role,
              content: h.content,
              timestamp: h.timestamp ? new Date(h.timestamp) : new Date(),
            }));
            setMessages(msgs.slice(-MAX_IN_MEMORY));
          } else {
            // 3. Fallback: IndexedDB local si el backend no tiene historial
            const saved = await loadConversation("default");
            if (mounted && saved?.messages) {
              const msgs = Array.isArray(saved.messages) ? saved.messages : [];
              setMessages(msgs.slice(-MAX_IN_MEMORY));
            }
          }
        }
      } catch (error) {
        // Si todo falla, arrancamos con chat vacío
        void error;
      }
    })();

    return () => { mounted = false; };
  }, [isAuthenticated]);

  // Save conversation
  useEffect(() => {
    const t = setTimeout(() => {
      try {
        saveConversation('default', messages);
      } catch {
        // ignore
      }
    }, 1000);
    return () => clearTimeout(t);
  }, [messages]);

  // Check browser support
  useEffect(() => {
    const SpeechRecognitionAPI = (window as unknown as Record<string, unknown>).SpeechRecognition || (window as unknown as Record<string, unknown>).webkitSpeechRecognition;
    if (SpeechRecognitionAPI) {
      const recognition = new (SpeechRecognitionAPI as unknown as new () => SpeechRecognitionLike)();
      recognition.lang = "es-ES";
      recognition.continuous = true;
      recognition.interimResults = true;

      recognition.onstart = () => setIsListening(true);

      recognition.onend = () => {
        setIsListening(false);
      };

      recognition.onresult = (event: SpeechRecognitionEventLike) => {
        const lastResultIndex = event.results.length - 1;
        const transcript = event.results[lastResultIndex][0].transcript;
        setInputValue(transcript);
      };

      recognition.onerror = (event: SpeechRecognitionErrorEventLike) => {
        if (event.error !== "network" && event.error !== "aborted" && event.error !== "no-speech") {
          console.warn("Speech recognition error:", event.error);
        }
      };

      recognitionRef.current = recognition;
    }

    if ("speechSynthesis" in window) {
      setSpeechSupported(true);
    }
  }, []);

  // Auto-scroll
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const addMessage = (msg: Message) => {
    setMessages((prev) => {
      const next = [...prev, msg];
      if (next.length > MAX_IN_MEMORY) return next.slice(-MAX_IN_MEMORY);
      return next;
    });
  };

  // ─── Limpiar y reiniciar conversación del Chat General ─────────────────────
  const handleClearChat = async () => {
    if (isClearing) return;
    setIsClearing(true);
    stopSpeaking();

    if (isListening && recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      setIsListening(false);
    }

    try {
      // 1. Limpiar estado en memoria
      setMessages([]);
      setInputValue("");
      setInputError(null);
      setAttachedFile(null);
      setIsTyping(false);

      // 2. Limpiar base de datos local (IndexedDB)
      try {
        await deleteConversation("default");
        await saveConversation("default", []);
      } catch (err) {
        console.warn("No se pudo limpiar IndexedDB:", err);
      }

      // 3. Limpiar sesión en el backend y solicitar una sesión limpia
      try {
        await clearBackendHistory();
      } catch {
        // endpoint opcional
      }

      try {
        await resetSession();
      } catch (err) {
        console.warn("No se pudo reiniciar la sesión en backend:", err);
      }

      setJustCleared(true);
      setTimeout(() => {
        setJustCleared(false);
      }, 1800);
    } finally {
      setIsClearing(false);
    }
  };

  const toggleVoiceInput = () => {
    if (isListening) {
      try {
        recognitionRef.current?.stop();
      } catch (error) {
        console.warn("Error al detener el reconocimiento de voz:", error);
      }
      setIsListening(false);
    } else {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.start();
        } catch (error) {
          console.warn("No se pudo iniciar el reconocimiento de voz:", error);
        }
      }
    }
  };

  const handleVoiceRecorded = async (audioBlob: Blob, durationSeconds: number) => {
    if (!getAuthSession().isAuthenticated) {
      openOperatorLoginModal("Iniciá sesión como operador para enviar mensajes de voz a JarBees.");
      return;
    }
    stopSpeaking();
    setIsTyping(true);
    const startTime = performance.now();
    const sessionId =
      typeof window !== "undefined"
        ? (window.localStorage.getItem("jarbees_session_id") ?? undefined)
        : undefined;

    const userMsgId = Date.now().toString();
    addMessage({
      id: userMsgId,
      role: "user",
      content: `🎙️ Audio (${durationSeconds}s)... procesando`,
      timestamp: new Date(),
    });

    try {
      const result = await sendVoiceChat(audioBlob, { sessionId });
      const responseTime = performance.now() - startTime;

      setMessages((prev) =>
        prev.map((m) =>
          m.id === userMsgId
            ? { ...m, content: `🎙️ "${result.transcription}"` }
            : m
        )
      );

      const answer = result.answer || "He recibido tu mensaje de audio.";
      const assistantId = (Date.now() + 1).toString();
      addMessage({
        id: assistantId,
        role: "assistant",
        content: "",
        timestamp: new Date(),
        responseTime,
        mode: selectedMode,
      });

      const tokens = answer.split(/(\s+)/);
      let accumulated = "";
      tokens.forEach((tok, idx) => {
        setTimeout(() => {
          accumulated += tok;
          setMessages((prev) =>
            prev.map((m) => (m.id === assistantId ? { ...m, content: accumulated } : m))
          );
          if (idx === tokens.length - 1) {
            setIsTyping(false);
            speakText(answer, assistantId);
          }
        }, 35 * idx);
      });
    } catch (error) {
      console.warn("Fallo al enviar mensaje de voz:", error);
      setIsTyping(false);
      setMessages((prev) =>
        prev.map((m) =>
          m.id === userMsgId
            ? {
                ...m,
                content: `🎙️ Audio (${durationSeconds}s) [No procesado: backend de voz desconectado]`,
              }
            : m
        )
      );
      addMessage({
        id: (Date.now() + 1).toString(),
        role: "system",
        content:
          "⚠️ El servicio de voz del backend no respondió. Verificá que el backend tenga activo el endpoint /api/jarbees/voice/chat o usá dictado de texto.",
        timestamp: new Date(),
        isError: true,
      });
    }
  };

  const handleSubmit = async () => {
    const trimmedInput = inputValue.trim();

    if (!trimmedInput && !attachedFile) return;

    if (!getAuthSession().isAuthenticated) {
      openOperatorLoginModal("Iniciá sesión como operador para consultar a JarBees.");
      return;
    }

    // Pausar inmediatamente cualquier dictado/respuesta de voz en curso
    stopSpeaking();

    if (trimmedInput.toLowerCase() === "/limpiar" || trimmedInput.toLowerCase() === "/clear") {
      setInputValue("");
      await handleClearChat();
      return;
    }

    if (trimmedInput.length > MAX_MESSAGE_LENGTH) {
      setInputError(`Mensaje máximo: ${MAX_MESSAGE_LENGTH} caracteres.`);
      return;
    }

    setInputError(null);

    const userContent = attachedFile
      ? trimmedInput
        ? `[${attachedFile.type === "image" ? "Imagen" : "PDF"}: ${attachedFile.file.name}] ${trimmedInput}`
        : `[${attachedFile.type === "image" ? "Imagen" : "PDF"}: ${attachedFile.file.name}]`
      : trimmedInput;

    addMessage({
      id: Date.now().toString(),
      role: "user",
      content: userContent,
      timestamp: new Date(),
    });

    setInputValue("");
    setInputError(null);
    const currentFile = attachedFile;
    setAttachedFile(null);
    setIsTyping(true);

    const startTime = performance.now();
    const sessionId =
      typeof window !== "undefined"
        ? (window.localStorage.getItem("jarbees_session_id") ?? undefined)
        : undefined;

    try {
      let answer: string;
      let responseTime: number;
      let resolvedMode: string = selectedMode;
      let resolvedModel: string | undefined;
      let devMission: DevMissionChatSummary | undefined;

      if (currentFile?.type === "image") {
        const visionMode: VisionMode = selectedMode === "ocr" ? "ocr" : "general";
        const result = await analyzeImage(currentFile.file, {
          question: trimmedInput || undefined,
          mode: visionMode,
          sessionId,
        });
        responseTime = result.latencyMs ?? performance.now() - startTime;
        answer = result.answer;
        resolvedMode = visionMode;
        resolvedModel = result.model;

      } else if (currentFile?.type === "pdf") {
        const cleanTitle = currentFile.file.name.replace(/\.pdf$/i, "");

        if (selectedMode === "traductor") {
          const result = await translatePdf(currentFile.file, {
            customTitle: cleanTitle,
          });
          responseTime = performance.now() - startTime;
          resolvedMode = "traductor";
          answer =
            result.message ||
            `🌐 Traducción iniciada para **"${result.title || cleanTitle}"**${
              result.jobId ? ` (Job \`${result.jobId}\`)` : ""
            }. Al finalizar aparecerá disponible en tu **Lector** (\`/reader\`).`;
        } else if (selectedMode === "ocr" && !trimmedInput) {
          const result = await ocrDocument(currentFile.file);
          responseTime = result.latencyMs ?? performance.now() - startTime;
          resolvedMode = "ocr";
          resolvedModel = result.model;
          answer =
            result.text ||
            result.extractedText ||
            result.answer ||
            "OCR completado sin texto extraído.";
        } else {
          const result = await ingestPdf(currentFile.file, {
            title: cleanTitle,
            question: trimmedInput || undefined,
            sessionId,
          });
          responseTime = performance.now() - startTime;
          answer = result.answer
            ? result.answer
            : `✅ PDF "${result.title}" guardado en tu biblioteca. Se procesaron ${result.chunks} fragmentos y ya está disponible para consultas.`;
        }

      } else if (selectedMode === "planner") {
        try {
          const planRes = await createPlanner(trimmedInput, sessionId);
          responseTime = performance.now() - startTime;
          resolvedMode = "planner";
          const steps = planRes.plan?.steps ?? [];
          if (steps.length > 0) {
            const stepsMarkdown = steps
              .map((s) => `${s.stepNumber}. ${s.description}`)
              .join("\n");
            answer = `### 🧠 Plan: ${planRes.plan.objective}\n\n${stepsMarkdown}`;
          } else {
            const fallback = await hacerPregunta(trimmedInput, undefined, {
              autoGeolocation: true,
              mode: "planner",
            });
            responseTime = performance.now() - startTime;
            answer = fallback.answer;
            resolvedModel = fallback.model;
          }
        } catch (plannerErr) {
          if (plannerErr instanceof Error && plannerErr.message.includes("401")) {
            throw plannerErr;
          }
          const fallback = await hacerPregunta(trimmedInput, undefined, {
            autoGeolocation: true,
            mode: "planner",
          });
          responseTime = performance.now() - startTime;
          answer = fallback.answer;
          resolvedMode = fallback.mode ?? "planner";
          resolvedModel = fallback.model;
        }

      } else {
        const result = await hacerPregunta(trimmedInput, undefined, {
          autoGeolocation: true,
          mode: selectedMode,
        });
        responseTime = performance.now() - startTime;
        answer = result.answer;
        resolvedMode = result.mode ?? selectedMode;
        resolvedModel = result.model;
        devMission = result.devMission;
      }

      const assistantId = (Date.now() + 1).toString();
      addMessage({
        id: assistantId,
        role: "assistant",
        content: "",
        timestamp: new Date(),
        responseTime,
        mode: resolvedMode,
        model: resolvedModel,
        devMission,
      });

      const tokens = answer.split(/(\s+)/);
      let accumulated = "";
      tokens.forEach((tok, idx) => {
        setTimeout(() => {
          accumulated += tok;
          setMessages((prev) =>
            prev.map((m) => (m.id === assistantId ? { ...m, content: accumulated } : m))
          );
          if (idx === tokens.length - 1) {
            setIsTyping(false);
            speakText(answer, assistantId);
          }
        }, 40 * idx);
      });

    } catch (error) {
      const errorMsg = classifyError(error);
      setIsTyping(false);
      addMessage({
        id: (Date.now() + 1).toString(),
        role: "system",
        content: errorMsg,
        timestamp: new Date(),
        isError: true,
      });
    }
  };

  return (
    <div className="flex h-[100dvh] w-full max-w-full flex-col overflow-x-hidden bg-black text-white">
      {/* Header */}
      <header className="w-full shrink-0 border-b border-white/[0.08] bg-black px-3 py-2.5 sm:px-4 sm:py-3 backdrop-blur-2xl">
        <div className="mx-auto flex w-full max-w-3xl items-center justify-between gap-2 min-w-0">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <JarBeeAvatar
              size="md"
              isListening={isListening}
              isThinking={isTyping}
              isSpeaking={isSpeaking} beat={isSpeaking ? beat : 0}
              interactive={true}
            />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 min-w-0">
                <h1 className="truncate text-sm sm:text-base font-semibold text-white">JarBees</h1>
                {isListening && (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#0078d7]/20 border border-[#0078d7]/40 px-1.5 py-0.5 text-[9px] font-mono text-[#429ce3] animate-pulse">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#429ce3] animate-ping" />
                    <span className="hidden sm:inline">Escuchando</span>
                  </span>
                )}
                {isTyping && (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-cyan-500/20 border border-cyan-500/40 px-1.5 py-0.5 text-[9px] font-mono text-cyan-300">
                    <span className="h-1.5 w-1.5 rounded-full bg-cyan-300 animate-pulse sm:hidden" />
                    <span className="hidden sm:inline">Procesando...</span>
                  </span>
                )}
                {isSpeaking && (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-500/20 border border-emerald-500/40 px-1.5 py-0.5 text-[9px] font-mono text-emerald-300">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse sm:hidden" />
                    <span className="hidden sm:inline">Hablando</span>
                  </span>
                )}
              </div>
              <p className="hidden sm:block truncate text-xs text-[#9e9e9e]">Asistente modular por disciplinas</p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            {isAuthenticated ? (
              <div className="flex items-center gap-1 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2 py-1 sm:px-2.5 text-xs text-emerald-300">
                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400" />
                <span className="max-w-[64px] sm:max-w-[90px] truncate font-medium">
                  {authOperator || "operador"}
                </span>
                <button
                  type="button"
                  onClick={clearAuthSession}
                  className="ml-0.5 rounded p-0.5 text-emerald-300/80 transition hover:bg-emerald-500/20 hover:text-white"
                  title="Cerrar sesión de operador"
                  aria-label="Cerrar sesión de operador"
                >
                  <LogOut className="h-3 w-3" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => openOperatorLoginModal()}
                className="flex items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/15 px-2.5 py-1.5 sm:px-3 text-xs font-semibold text-cyan-300 transition hover:bg-cyan-500/25 hover:text-white shadow-sm"
                title="Iniciar sesión de operador (JWT)"
              >
                <Lock className="h-3.5 w-3.5 shrink-0" />
                <span className="hidden sm:inline">Iniciar sesión</span>
                <span className="sm:hidden">Entrar</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => router.push("/reader")}
              className="flex items-center gap-1.5 rounded-lg border border-white/[0.12] bg-[#1c1c1c] px-2.5 py-1.5 sm:px-3 text-xs font-medium text-[#d4d4d4] transition hover:bg-[#282828] hover:border-[#0078d7] hover:text-white shadow-sm"
              title="Abrir Lector de Audiolibros"
              aria-label="Abrir Lector de Audiolibros"
            >
              <span aria-hidden="true">🎧</span>
              <span className="hidden sm:inline">Lector</span>
            </button>

            {/* Botón sutil para limpiar y actualizar los mensajes del chat general */}
            <button
              type="button"
              onClick={handleClearChat}
              disabled={messages.length === 0 && !isTyping && !isClearing}
              className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 sm:px-3 text-xs font-medium transition shadow-sm ${
                justCleared
                  ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-400"
                  : messages.length === 0 && !isTyping
                  ? "border-white/[0.05] bg-[#141414]/60 text-[#555555] cursor-not-allowed opacity-40"
                  : "border-white/[0.10] bg-[#1c1c1c] text-[#a0a0a0] hover:border-white/[0.20] hover:bg-[#252525] hover:text-white"
              }`}
              title={
                messages.length === 0
                  ? "No hay mensajes para limpiar"
                  : "Limpiar y actualizar mensajes del chat general"
              }
              aria-label="Limpiar mensajes del chat general"
            >
              {justCleared ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                  <span className="hidden sm:inline">Limpio</span>
                </>
              ) : isClearing ? (
                <>
                  <RotateCcw className="h-3.5 w-3.5 animate-spin text-[#9e9e9e]" />
                  <span className="hidden sm:inline">Limpiando...</span>
                </>
              ) : (
                <>
                  <RotateCcw className="h-3.5 w-3.5 text-[#9e9e9e] transition group-hover:text-white" />
                  <span className="hidden sm:inline">Limpiar</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Fila secundaria compacta: Detener lectura (cuando habla) + Cafecito */}
        <div className="mx-auto mt-1.5 flex w-full max-w-3xl items-center justify-between gap-2">
          <div>
            {isSpeaking && (
              <button
                type="button"
                onClick={stopSpeaking}
                className="inline-flex items-center gap-1.5 rounded-full border border-red-500/35 bg-red-500/10 px-2.5 py-1 text-[11px] font-medium text-red-400 transition hover:bg-red-500/20"
                title="Detener lectura"
              >
                <span className="relative flex h-2 w-2 shrink-0">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-400 opacity-75" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-red-500" />
                </span>
                <span>Detener lectura</span>
              </button>
            )}
          </div>
          <a
            href="https://cafecito.app/ifernandez89"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] text-slate-300 hover:bg-white/10 focus-visible:outline focus-visible:outline-2"
          >
            <span aria-hidden="true">&#9749;</span> Cafecito
          </a>
        </div>
      </header>

      {/* Messages */}
      <div className="flex-1 w-full overflow-y-auto overflow-x-hidden">
        {messages.length === 0 && !isTyping && (
          <div className="flex h-full items-center justify-center px-4 py-10">
            <div className="max-w-lg text-center flex flex-col items-center">
              <div className="mb-3">
                <JarBeeAvatar
                  size="xl"
                  isListening={isListening}
                  isThinking={isTyping}
                  isSpeaking={isSpeaking} beat={isSpeaking ? beat : 0}
                  interactive={true}
                />
              </div>

              <h2 className="text-xl font-bold text-white flex items-center gap-2">
                {selectedMode === "auto" ? "JarBees" : activeDiscipline.name}
              </h2>
              <p className="mt-1.5 text-xs text-[#9e9e9e] max-w-sm leading-relaxed">
                {activeDiscipline.description}
              </p>

              {!isAuthenticated && (
                <div className="mt-4 w-full rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-left">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <p className="text-xs font-semibold text-amber-200">
                        🔒 Sesión de operador requerida
                      </p>
                      <p className="mt-0.5 text-[11px] text-amber-100/80">
                        Iniciá sesión contra <code className="font-mono">/api/auth/login</code> para cargar disciplinas, biblioteca y chatear.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => openOperatorLoginModal()}
                      className="shrink-0 rounded-xl bg-[#0078d7] px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-[#106ebe]"
                    >
                      Conectar
                    </button>
                  </div>
                </div>
              )}

              {/* Suggested Prompt Card */}
              {activeDiscipline.suggestedPrompt && (
                <div className="mt-5 w-full">
                  <button
                    type="button"
                    onClick={() => {
                      setInputValue(activeDiscipline.suggestedPrompt);
                    }}
                    className="group w-full rounded-2xl border border-white/[0.08] bg-[#161616]/80 p-4 text-left shadow-lg backdrop-blur-sm transition hover:border-[#0078d7] hover:bg-[#1a1a1a]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] uppercase font-bold tracking-wider text-[#429ce3]">
                        💡 Sugerencia para {activeDiscipline.name}
                      </span>
                      <span className="text-[11px] text-[#737373] group-hover:text-white transition">
                        Click para probar →
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs font-mono text-[#d4d4d4] leading-relaxed">
                      &ldquo;{activeDiscipline.suggestedPrompt}&rdquo;
                    </p>
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {messages.map((msg, index) => (
          <ChatMessageCompact
            key={`msg-${msg.id || index}-${index}`}
            role={msg.role}
            content={msg.content}
            timestamp={msg.timestamp}
            responseTime={msg.responseTime}
            isError={msg.isError}
            mode={msg.mode}
            model={msg.model}
            devMission={msg.devMission}
            onDevMissionUpdated={(updated) => {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === msg.id ? { ...m, devMission: updated } : m
                )
              );
            }}
            onSpeak={speakingId === msg.id ? stopSpeaking : text => speakText(text, msg.id)}
            isSpeakingThis={speakingId === msg.id}
            beat={speakingId === msg.id ? beat : 0}
            isThinking={isTyping && index === messages.length - 1}
          />
        ))}

        {isTyping && messages[messages.length - 1]?.role !== "assistant" && (
          <ChatMessageCompact
            role="assistant"
            isThinking
            content="Escribiendo..."
            mode={selectedMode}
          />
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Input */}
      <ChatInputSimple
        value={inputValue}
        onChange={(value) => {
          if (value.length > MAX_MESSAGE_LENGTH) {
            setInputError(`Mensaje máximo: ${MAX_MESSAGE_LENGTH} caracteres.`);
            setInputValue(value.slice(0, MAX_MESSAGE_LENGTH));
          } else {
            setInputError(null);
            setInputValue(value);
          }
        }}
        onSubmit={handleSubmit}
        onVoiceToggle={toggleVoiceInput}
        onVoiceRecorded={handleVoiceRecorded}
        isListening={isListening}
        isTyping={isTyping}
        maxLength={MAX_MESSAGE_LENGTH}
        errorMessage={inputError ?? undefined}
        placeholder={activeDiscipline.suggestedPrompt || "Escribe un mensaje..."}
        suggestedPrompt={activeDiscipline.suggestedPrompt}
        modeSelector={
          <DisciplineSelector
            disciplines={disciplines}
            selectedMode={selectedMode}
            onSelectMode={handleSelectDiscipline}
            isLoading={isTyping}
            placement="top"
          />
        }
        attachedFile={attachedFile}
        onFileAttach={setAttachedFile}
        suggestions={librarySuggestions}
      />
    </div>
  );
}
