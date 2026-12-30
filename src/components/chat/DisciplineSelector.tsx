"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, X } from "lucide-react";
import type { Discipline } from "@/app/services/preguntas.api";

interface DisciplineSelectorProps {
  disciplines: Discipline[];
  selectedMode: string;
  onSelectMode: (discipline: Discipline) => void;
  isLoading?: boolean;
  placement?: "top" | "bottom";
}

const SHORT_LABELS: Record<string, string> = {
  auto: "Auto",
  chatbot: "Chat",
  coder: "Código",
  traductor: "Traductor",
  ocr: "OCR / PDF",
  rag: "RAG",
  planner: "Planner",
  tools: "Tools",
};

const GROUPS: Array<{ label: string; ids: string[] }> = [
  { label: "Enrutamiento", ids: ["auto"] },
  { label: "Asistentes", ids: ["chatbot", "coder", "traductor"] },
  { label: "Documentos y acciones", ids: ["ocr", "rag", "planner", "tools"] },
];

function formatModelBadge(model?: string): string | null {
  if (!model) return null;
  const cleaned = model
    .replace("RogerBen/", "")
    .replace("sematre/", "")
    .replace("yemifo/", "")
    .replace(":latest", "");
  if (cleaned.length > 18) return cleaned.split(" ")[0];
  return cleaned;
}

export function DisciplineSelector({
  disciplines,
  selectedMode,
  onSelectMode,
  isLoading = false,
  placement = "top",
}: DisciplineSelectorProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const currentDiscipline = useMemo(
    () => disciplines.find((d) => d.id === selectedMode) || disciplines[0],
    [disciplines, selectedMode]
  );

  const autoDiscipline = useMemo(
    () => disciplines.find((d) => d.id === "auto") || disciplines[0],
    [disciplines]
  );

  const groupedDisciplines = useMemo(() => {
    const byId = new Map(disciplines.map((d) => [d.id, d]));
    const assigned = new Set<string>();
    const sections = GROUPS.map((group) => {
      const items = group.ids
        .map((id) => byId.get(id))
        .filter((item): item is Discipline => Boolean(item));
      items.forEach((item) => assigned.add(item.id));
      return { label: group.label, items };
    }).filter((section) => section.items.length > 0);

    const remaining = disciplines.filter((d) => !assigned.has(d.id));
    if (remaining.length > 0) {
      sections.push({ label: "Otros", items: remaining });
    }
    return sections;
  }, [disciplines]);

  useEffect(() => {
    if (!open) return;

    const handleClickOutside = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  if (!currentDiscipline) return null;

  const isCustomMode = currentDiscipline.id !== "auto";
  const shortLabel =
    SHORT_LABELS[currentDiscipline.id] || currentDiscipline.name;

  return (
    <div ref={containerRef} className="relative inline-flex items-center">
      {/* Trigger Pill */}
      <div
        className={`inline-flex items-center rounded-full border text-xs transition ${
          isCustomMode
            ? "border-[#0078d7]/45 bg-[#0078d7]/15 text-[#7cc4ff]"
            : "border-white/[0.08] bg-[#202020] text-[#b4b4b4] hover:border-white/[0.16] hover:text-white"
        }`}
      >
        <button
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          disabled={isLoading}
          aria-haspopup="listbox"
          aria-expanded={open}
          title={`Modo actual: ${currentDiscipline.name} — ${currentDiscipline.description}`}
          className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 font-medium transition disabled:opacity-50"
        >
          <span className="text-xs leading-none" aria-hidden="true">
            {currentDiscipline.icon}
          </span>
          <span className="max-w-[96px] truncate">{shortLabel}</span>
          <ChevronDown
            className={`h-3 w-3 opacity-70 transition-transform duration-150 ${
              open ? "rotate-180" : ""
            }`}
          />
        </button>

        {isCustomMode && autoDiscipline && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onSelectMode(autoDiscipline);
              setOpen(false);
            }}
            disabled={isLoading}
            title="Volver a Automático (Router)"
            aria-label="Volver a modo automático"
            className="mr-1 rounded-full p-0.5 text-[#7cc4ff]/80 transition hover:bg-[#0078d7]/25 hover:text-white"
          >
            <X className="h-3 w-3" />
          </button>
        )}
      </div>

      {/* Subtle Grouped Popover */}
      {open && (
        <div
          role="listbox"
          aria-label="Seleccionar modo de JarBees"
          className={`absolute -left-10 sm:left-0 z-50 w-[min(19.5rem,calc(100vw-1.5rem))] overflow-hidden rounded-2xl border border-white/[0.12] bg-[#141414]/95 p-1.5 shadow-2xl backdrop-blur-2xl ${
            placement === "top" ? "bottom-full mb-2" : "top-full mt-2"
          }`}
        >
          <div className="max-h-80 overflow-y-auto space-y-2 p-0.5">
            {groupedDisciplines.map((group) => (
              <div key={`group-${group.label}`}>
                <div className="px-2.5 pb-1 pt-1 text-[10px] font-semibold uppercase tracking-wider text-[#737373]">
                  {group.label}
                </div>
                <div className="space-y-0.5">
                  {group.items.map((item, idx) => {
                    const isSelected = item.id === currentDiscipline.id;
                    const modelBadge = formatModelBadge(item.model);

                    return (
                      <button
                        key={`mode-option-${item.id}-${idx}`}
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        onClick={() => {
                          onSelectMode(item);
                          setOpen(false);
                        }}
                        className={`flex w-full items-start gap-2.5 rounded-xl px-2.5 py-2 text-left transition ${
                          isSelected
                            ? "bg-[#0078d7]/18 text-white"
                            : "text-[#d4d4d4] hover:bg-white/[0.06]"
                        }`}
                      >
                        <span
                          className="mt-0.5 text-sm leading-none shrink-0"
                          aria-hidden="true"
                        >
                          {item.icon}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate text-xs font-medium text-white">
                              {item.name}
                            </span>
                            <div className="flex items-center gap-1.5 shrink-0">
                              {modelBadge && (
                                <span className="rounded bg-white/[0.05] px-1.5 py-0.5 font-mono text-[9px] text-[#8e8e8e]">
                                  {modelBadge}
                                </span>
                              )}
                              {isSelected && (
                                <Check className="h-3.5 w-3.5 text-[#429ce3]" />
                              )}
                            </div>
                          </div>
                          <p className="mt-0.5 line-clamp-1 text-[11px] text-[#8e8e8e]">
                            {item.description}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
