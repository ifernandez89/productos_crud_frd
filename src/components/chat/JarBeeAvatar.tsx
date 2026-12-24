"use client";

import { useEffect, useRef } from "react";

const sizes = {
  sm: "size-14 sm:size-20",
  md: "size-10",
  lg: "size-24",
  xl: "size-40 sm:size-48",
};

interface JarBeeAvatarProps {
  size?: keyof typeof sizes;
  isListening?: boolean;
  isThinking?: boolean;
  isSpeaking?: boolean;
  beat?: number;
  interactive?: boolean;
}

// Pulso Austral (AetherWalls), adapted to Canvas so chat history needs no WebGL contexts.
export function JarBeeAvatar({
  size = "md", isListening, isThinking, isSpeaking, beat = 0, interactive,
}: JarBeeAvatarProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const pulse = useRef(-Infinity);
  const active = isSpeaking || isThinking || isListening;
  const pixels = size === "xl" ? 384 : size === "md" ? 80 : 160;

  useEffect(() => {
    if (beat) pulse.current = performance.now();
  }, [beat]);

  useEffect(() => {
    const ctx = canvas.current?.getContext("2d");
    if (!ctx) return;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;
    let last = -Infinity;
    const scale = pixels / 100;
    ctx.setTransform(scale, 0, 0, scale, pixels / 2, pixels / 2);
    const tint = ctx.createLinearGradient(-32, 0, 32, 0);
    tint.addColorStop(0, "#40fff1");
    tint.addColorStop(0.48, "#98dcff");
    tint.addColorStop(1, "#bc70ff");

    function draw(now: number) {
      if (!ctx) return;
      const animate = !motion.matches && (active || size !== "sm" || now - pulse.current < 500);
      if (animate) frame = requestAnimationFrame(draw);
      if (animate && now - last < 33) return;
      last = now;
      const t = animate ? now * (active ? 0.004 : 0.001) : 0;
      const kick = animate ? Math.max(0, 1 - (now - pulse.current) / 450) ** 2 : 0;
      const energy = (active ? 0.45 + 0.2 * Math.sin(2 * t) : 0) + kick * 0.55;
      ctx.fillStyle = "#070813";
      ctx.fillRect(-50, -50, 100, 100);
      ctx.globalCompositeOperation = "lighter";
      for (const echo of [true, false]) {
        ctx.beginPath();
        for (let i = 0; i <= 180; i++) {
          const a = i * Math.PI / 90;
          const wave = Math.sin(3 * a + t);
          const signal = energy * (0.5 + 0.5 * Math.sin(8 * a - t * 3));
          const radius = 31 + 4 * energy + 5 * signal;
          const r = echo ? 0.83 * radius - 4 * wave
            : radius + 3 * wave + 1.55 * Math.cos(17 * a - t);
          ctx.lineTo(r * Math.cos(a), r * Math.sin(a));
        }
        ctx.closePath();
        ctx.strokeStyle = echo ? "#ff995c" : tint;
        for (const width of [24, 14, 8, 4, 1.5]) {
          ctx.globalAlpha = (echo ? 0.7 : 1) * Math.min(1, 1.45 / width);
          ctx.lineWidth = width;
          ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";
    }
    function restart() {
      cancelAnimationFrame(frame);
      last = -Infinity;
      draw(performance.now());
    }
    restart();
    motion.addEventListener("change", restart);
    return () => {
      cancelAnimationFrame(frame);
      motion.removeEventListener("change", restart);
    };
  }, [active, pixels, size]);

  return (
    <canvas
      ref={canvas}
      width={pixels}
      height={pixels}
      role="img"
      aria-label="JarBees · Pulso Austral"
      className={`rounded-full shrink-0 ${sizes[size]} ${interactive ? "motion-safe:hover:scale-105 transition-transform" : ""}`}
    />
  );
}
