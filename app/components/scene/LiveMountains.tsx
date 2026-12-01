import { useEffect, useRef } from "react";

import { FRAGMENT_SHADER, VERTEX_SHADER } from "./terrainShader";

/**
 * The live mountain backdrop, rendered by the graphics card (see
 * terrainShader.ts). It is an enhancement over the illustrated scene drawn
 * underneath it: when WebGL is missing or fails, nothing changes and the
 * illustration stays.
 *
 * Kept light on purpose:
 * - drawn at reduced resolution and stretched (the scene is soft and hazy, so
 *   it does not show), and capped at 30 frames per second;
 * - paused while off-screen or while the tab is in the background;
 * - for visitors who ask for reduced motion, one still frame and no loop.
 *
 * When the first frame is on screen the parent gets data-live="true", which
 * fades the canvas in and hides the illustrated ridges (see site.css).
 */
export function LiveMountains({ framing = "hero" }: { framing?: "hero" | "band" }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const scene = canvas?.parentElement;
    if (!canvas || !scene) return;

    const gl = canvas.getContext("webgl", { antialias: false, alpha: false, powerPreference: "low-power" });
    if (!gl) return;

    const compile = (type: number, source: string) => {
      const shader = gl.createShader(type);
      if (!shader) return null;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        console.warn("Live mountains unavailable:", gl.getShaderInfoLog(shader));
        return null;
      }
      return shader;
    };
    const vs = compile(gl.VERTEX_SHADER, VERTEX_SHADER);
    const fs = compile(gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
    if (!vs || !fs) return;
    const program = gl.createProgram();
    if (!program) return;
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      console.warn("Live mountains unavailable:", gl.getProgramInfoLog(program));
      return;
    }
    gl.useProgram(program);

    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const aPos = gl.getAttribLocation(program, "aPos");
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

    const uRes = gl.getUniformLocation(program, "uRes");
    const uTime = gl.getUniformLocation(program, "uTime");
    const uLook = gl.getUniformLocation(program, "uLook");
    const uFrame = gl.getUniformLocation(program, "uFrame");
    gl.uniform1f(uFrame, framing === "band" ? 1 : 0);

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const phone = window.matchMedia("(max-width: 720px)").matches;
    // Pixels drawn per CSS pixel. The scene is atmospheric, so a soft upscale is invisible.
    const scale = Math.min(window.devicePixelRatio || 1, 2) * (phone ? 0.42 : 0.5);

    const resize = () => {
      const w = Math.max(1, Math.round(canvas.clientWidth * scale));
      const h = Math.max(1, Math.round(canvas.clientHeight * scale));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
        gl.viewport(0, 0, w, h);
      }
      gl.uniform2f(uRes, w, h);
    };

    const look = { x: 0, y: 0, tx: 0, ty: 0 };
    const onPointer = (e: PointerEvent) => {
      look.tx = (e.clientX / window.innerWidth) * 2 - 1;
      look.ty = (e.clientY / window.innerHeight) * 2 - 1;
    };

    // A fixed start time keeps the still frame identical for every reduced-motion visitor.
    const start = performance.now() - 40_000;
    let shown = false;
    const draw = (now: number) => {
      look.x += (look.tx - look.x) * 0.04;
      look.y += (look.ty - look.y) * 0.04;
      resize();
      gl.uniform1f(uTime, (now - start) / 1000);
      gl.uniform2f(uLook, look.x, -look.y);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (!shown) {
        shown = true;
        scene.dataset.live = "true";
      }
    };

    if (reduced) {
      draw(start + 40_000);
      return () => {
        delete scene.dataset.live;
      };
    }

    let frame = 0;
    let last = 0;
    let visible = true;
    const loop = (now: number) => {
      frame = requestAnimationFrame(loop);
      if (!visible || document.hidden) return;
      if (now - last < 33) return; // about 30 frames per second
      last = now;
      draw(now);
    };
    frame = requestAnimationFrame(loop);

    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
    });
    observer.observe(canvas);
    window.addEventListener("pointermove", onPointer, { passive: true });

    const onLost = (e: Event) => {
      e.preventDefault();
      cancelAnimationFrame(frame);
      delete scene.dataset.live;
    };
    canvas.addEventListener("webglcontextlost", onLost);

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("pointermove", onPointer);
      canvas.removeEventListener("webglcontextlost", onLost);
      delete scene.dataset.live;
      // Free what this effect created. Never destroy the context itself: the
      // canvas keeps it, and a remount (React runs effects twice in
      // development) would receive a dead context and silently fall back.
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
    };
  }, [framing]);

  return <canvas ref={canvasRef} className="scene__live" aria-hidden="true" />;
}
