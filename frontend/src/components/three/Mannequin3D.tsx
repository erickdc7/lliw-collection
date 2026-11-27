"use client";

import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { ContactShadows, Environment, Lightformer, useGLTF } from "@react-three/drei";
import * as THREE from "three";
import type { CatalogItem, Measures, SilhouetteKey, Slot, Swatch } from "@/lib/data";
import { fitGarment, mergeScene } from "@/lib/three/fit";
import type { BodyModel } from "@/lib/three/body";
import type { Outfit } from "@/lib/store";
import { classifyParts, deformMannequin, mannequinBody } from "@/lib/three/mannequin";
import { garmentPieces, resolveOutfit, type Piece } from "@/lib/three/garments";
import { stripes, weaveNormal } from "@/lib/three/textures";
import { loadGarmentPhoto, type GarmentPhoto } from "@/lib/three/photo";

export type Finish = "blanco" | "piel" | "negro";
export const FINISH_COLOR: Record<Exclude<Finish, "piel">, string> = { blanco: "#ECE7E3", negro: "#2B2527" };

type Props = {
  outfit: Outfit;
  measures: Measures;
  palette: Swatch[];
  catalog: CatalogItem[];
  /** Ángulo objetivo en grados; la figura gira suavemente hacia él. */
  angle: number;
  onAngle?: (deg: number) => void;
  ease?: number;
  finishColor: string;
  /** Rasgos de forma de una silueta (hombros, abdomen, muslos). */
  shape?: SilhouetteKey | null;
  /** Balanceo suave automático (vitrina de la portada). */
  idle?: boolean;
  /** Color de fondo de la escena. */
  background?: string;
  /** Experimental: prenda 3D generada por IA (GLB) que reemplaza a la prenda generada por código. */
  aiGarment?: { slot: Slot; url: string; color?: string };
  className?: string;
  label: string;
};

/* ---------- Maniquí (modelo real, deformado a las medidas) ---------- */

const MODEL = "/models/mannequin.glb";

function MannequinBody({
  measures,
  color,
  shape,
  hideArmsAbove,
  torsoUnder,
  sleeveColor = "#1d1d22",
}: {
  measures: Measures;
  color: string;
  shape?: SilhouetteKey | null;
  /** Por encima de esta altura los brazos quedan dentro de mangas largas: se pintan del color de la manga. */
  hideArmsAbove?: number;
  /** Tramo del torso cubierto por la prenda (se pinta del color de la tela por si asoma). */
  torsoUnder?: [number, number];
  sleeveColor?: string;
}) {
  const { scene } = useGLTF(MODEL, false);
  const base = useMemo(() => {
    let geo: THREE.BufferGeometry | null = null;
    scene.traverse((o) => {
      if ((o as THREE.Mesh).isMesh && !geo) geo = (o as THREE.Mesh).geometry;
    });
    return geo as unknown as THREE.BufferGeometry;
  }, [scene]);
  const parts = useMemo(() => classifyParts(base), [base]);
  const geometry = useMemo(() => {
    const g = deformMannequin(base, parts, measures, shape);
    g.setAttribute("part", new THREE.BufferAttribute(Float32Array.from(parts), 1));
    return g;
  }, [base, parts, measures, shape]);
  const hide = hideArmsAbove ?? 0;
  const sleeveRGB = new THREE.Color(sleeveColor)
    .toArray()
    .map((v) => v.toFixed(3))
    .join(", ");
  const onBeforeCompile = useMemo(
    () =>
      hide
        ? (sh: THREE.WebGLProgramParametersWithUniforms) => {
            sh.vertexShader = sh.vertexShader
              .replace("#include <common>", "#include <common>\nattribute float part; varying float vPart; varying float vY;")
              .replace("#include <begin_vertex>", "#include <begin_vertex>\nvPart = part; vY = position.y;");
            sh.fragmentShader = sh.fragmentShader
              .replace("#include <common>", "#include <common>\nvarying float vPart; varying float vY;")
              .replace(
                "#include <map_fragment>",
                `#include <map_fragment>\nif ((vPart > 2.5 && vY > ${hide.toFixed(4)}) || (vPart < 0.5 && vY > ${(torsoUnder?.[0] ?? 9).toFixed(4)} && vY < ${(torsoUnder?.[1] ?? -9).toFixed(4)})) diffuseColor.rgb = vec3(${sleeveRGB});`,
              );
          }
        : undefined,
    [hide, sleeveRGB, torsoUnder],
  );
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <mesh geometry={geometry} castShadow receiveShadow>
      <meshPhysicalMaterial
        key={`${hide}-${sleeveRGB}-${torsoUnder?.join(",")}`}
        color={color}
        roughness={0.42}
        clearcoat={0.35}
        clearcoatRoughness={0.5}
        onBeforeCompile={onBeforeCompile}
        customProgramCacheKey={() => `mq-${hide}-${sleeveRGB}-${torsoUnder?.join(",")}`}
      />
    </mesh>
  );
}
useGLTF.preload(MODEL, false);

/* ---------- Prendas ---------- */

/** Balanceo compartido: ángulo de retraso del ruedo respecto del giro (radianes). */
type Swing = { uSwing: { value: number }; uHinge: { value: number }; uLen: { value: number } };
/** Uniforms del balanceo (hay un solo maniquí en pantalla a la vez). */
const SWING: Swing = { uSwing: { value: 0 }, uHinge: { value: 0 }, uLen: { value: 1 } };

type PhotoUniforms = { uPhoto: { value: THREE.Texture | null }; uBox: { value: THREE.Vector4 }; uRect: { value: THREE.Vector4 } };

/**
 * Modifica el shader de la tela:
 * - balanceo: bajo la cadera, la tela se queda atrás al girar y se abre un poco;
 * - foto: la foto real de la prenda se proyecta de frente sobre la cara delantera; costados y espalda
 *   quedan con el color de la tela (las normales del loft miran hacia adentro, por eso el signo).
 */
function patchShader(
  shader: THREE.WebGLProgramParametersWithUniforms,
  sway: boolean,
  photo: PhotoUniforms | null,
  under?: { color: string; full: boolean },
) {
  if (sway) Object.assign(shader.uniforms, SWING);
  if (photo) Object.assign(shader.uniforms, photo);
  shader.vertexShader = shader.vertexShader
    .replace(
      "#include <common>",
      `#include <common>
      uniform float uSwing; uniform float uHinge; uniform float uLen;
      varying vec3 vLocal; varying vec3 vLocalN;`,
    )
    .replace(
      "#include <begin_vertex>",
      `#include <begin_vertex>
      vLocal = position; vLocalN = normal;
      ${
        sway
          ? `float w = clamp((uHinge - transformed.y) / uLen, 0.0, 1.0);
      w = w * w;
      float ang = uSwing * w;
      float cs = cos(ang), sn = sin(ang);
      transformed.xz = mat2(cs, -sn, sn, cs) * transformed.xz;
      transformed.xz *= 1.0 + abs(uSwing) * 0.45 * w;`
          : ""
      }`,
    );
  if (under) {
    const c = new THREE.Color(under.color).toArray().map((v) => v.toFixed(3)).join(", ");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vLocal; varying vec3 vLocalN;")
      .replace(
        "#include <map_fragment>",
        `#include <map_fragment>
        diffuseColor.rgb = mix(vec3(${c}), diffuseColor.rgb, ${under.full ? "0.0" : "smoothstep(0.1, 0.6, -normalize(vLocalN).z)"});`,
      );
  }
  if (photo)
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        uniform sampler2D uPhoto; uniform vec4 uBox; uniform vec4 uRect;
        ${under ? "" : "varying vec3 vLocal; varying vec3 vLocalN;"}`,
      )
      .replace(
        "#include <map_fragment>",
        `#include <map_fragment>
        vec2 q = vec2((vLocal.x - uRect.x) / (uRect.y - uRect.x), (vLocal.y - uRect.z) / (uRect.w - uRect.z));
        vec2 puv = vec2(mix(uBox.x, uBox.z, q.x), mix(uBox.y, uBox.w, q.y));
        float inside = step(0.0, q.x) * step(q.x, 1.0) * step(0.0, q.y) * step(q.y, 1.0);
        vec4 ph = texture2D(uPhoto, puv);
        float front = smoothstep(0.08, 0.6, -normalize(vLocalN).z);
        diffuseColor.rgb = mix(diffuseColor.rgb, ph.rgb, front * ph.a * inside);`,
      );
}

function GarmentMesh({ piece, rect, under }: { piece: Piece; rect?: THREE.Vector4; under?: string }) {
  const normal = useMemo(() => weaveNormal(), []);
  const map = useMemo(() => (piece.pattern === "rayas" ? stripes(piece.color) : null), [piece.pattern, piece.color]);
  const sheen = useMemo(() => new THREE.Color(piece.color).lerp(new THREE.Color("#ffffff"), 0.35), [piece.color]);
  const [photo, setPhoto] = useState<GarmentPhoto | null>(null);
  useEffect(() => {
    if (!piece.image) return;
    let alive = true;
    loadGarmentPhoto(piece.image)
      .then((p) => alive && setPhoto(p))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [piece.image]);
  const usePhoto = !!(piece.image && photo && rect);
  const uniforms = useMemo<PhotoUniforms | null>(
    () => (usePhoto ? { uPhoto: { value: photo!.texture }, uBox: { value: photo!.box }, uRect: { value: rect! } } : null),
    [usePhoto, photo, rect],
  );
  const sway = !!piece.sway;
  const underSpec = useMemo(
    () => (under ? { color: under, full: piece.key.includes("sleeve") } : undefined),
    [under, piece.key],
  );
  const onBeforeCompile = useMemo(
    () =>
      sway || uniforms || underSpec
        ? (sh: THREE.WebGLProgramParametersWithUniforms) => patchShader(sh, sway, uniforms, underSpec)
        : undefined,
    [sway, uniforms, underSpec],
  );
  const cacheKey = `lliw-${sway ? "s" : ""}${uniforms ? "p" : ""}${underSpec ? `u${underSpec.full ? "f" : ""}${under}` : ""}`;
  if (piece.kind === "button")
    return (
      <mesh geometry={piece.geometry} castShadow>
        <meshStandardMaterial color={piece.color} roughness={0.35} metalness={0.2} />
      </mesh>
    );
  return (
    <mesh geometry={piece.geometry} castShadow receiveShadow>
      <meshPhysicalMaterial
        key={cacheKey + (uniforms ? piece.image : "")}
        color={map ? "#ffffff" : piece.color}
        map={map}
        roughness={0.8}
        sheen={uniforms ? 0.5 : 0.9}
        sheenRoughness={0.55}
        sheenColor={sheen}
        normalMap={normal}
        normalScale={new THREE.Vector2(0.14, 0.14)}
        side={THREE.DoubleSide}
        onBeforeCompile={onBeforeCompile}
        customProgramCacheKey={() => cacheKey}
      />
    </mesh>
  );
}

/** Prenda 3D generada por IA, ajustada al maniquí. */
/** Color medio de una textura (lineal), ignorando el fondo negro vacío del atlas. */
function averageColor(tex: THREE.Texture | null): THREE.Color | null {
  const img = tex?.image as CanvasImageSource & { width: number; height: number } | undefined;
  if (!img || !img.width) return null;
  const c = document.createElement("canvas");
  const W = 64;
  const H = 64;
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(img, 0, 0, W, H);
  const d = ctx.getImageData(0, 0, W, H).data;
  const acc = new THREE.Color(0, 0, 0);
  let n = 0;
  const tmp = new THREE.Color();
  for (let i = 0; i < d.length; i += 4) {
    if (d[i] + d[i + 1] + d[i + 2] < 6) continue;
    tmp.setRGB(d[i] / 255, d[i + 1] / 255, d[i + 2] / 255, THREE.SRGBColorSpace);
    acc.r += tmp.r;
    acc.g += tmp.g;
    acc.b += tmp.b;
    n++;
  }
  return n ? acc.multiplyScalar(1 / n) : null;
}

/**
 * Prenda 3D generada por IA, ajustada al maniquí.
 * La IA solo vio la foto de frente: su textura se usa adelante (corregida al color real del
 * catálogo) y la espalda y los costados llevan el color real de la tela con su tejido.
 */
function AiGarment({
  url,
  body,
  target,
  color,
}: {
  url: string;
  body: BodyModel;
  target: { x0: number; x1: number; y0: number; y1: number };
  color: string;
}) {
  const { scene } = useGLTF(url, false);
  const merged = useMemo(() => mergeScene(scene), [scene]);
  const geometry = useMemo(() => fitGarment(merged.geometry, body, target), [merged, body, target]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  const material = useMemo(() => {
    const src = merged.material as THREE.MeshStandardMaterial | null;
    const map = src?.map ?? null;
    const fabric = new THREE.Color(color); // lineal
    const avg = averageColor(map);
    // Ganancia por canal para que la textura de la IA tenga el color real (acotada para no quemar).
    const gain = avg
      ? new THREE.Vector3(
          THREE.MathUtils.clamp(fabric.r / Math.max(avg.r, 1e-3), 0.6, 4),
          THREE.MathUtils.clamp(fabric.g / Math.max(avg.g, 1e-3), 0.6, 4),
          THREE.MathUtils.clamp(fabric.b / Math.max(avg.b, 1e-3), 0.6, 4),
        )
      : new THREE.Vector3(1, 1, 1);
    const m = new THREE.MeshStandardMaterial({
      map,
      color: 0xffffff,
      roughness: 0.82,
      metalness: 0,
      side: THREE.DoubleSide,
      normalMap: weaveNormal(),
      normalScale: new THREE.Vector2(0.1, 0.1),
    });
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uBack = { value: fabric };
      sh.uniforms.uGain = { value: gain };
      sh.vertexShader = sh.vertexShader
        .replace("#include <common>", "#include <common>\nattribute float front; varying float vFront;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvFront = front;");
      sh.fragmentShader = sh.fragmentShader
        .replace("#include <common>", "#include <common>\nuniform vec3 uBack; uniform vec3 uGain; varying float vFront;")
        .replace(
          "#include <map_fragment>",
          `#include <map_fragment>
          diffuseColor.rgb = mix(uBack, diffuseColor.rgb * uGain, vFront);`,
        );
    };
    m.customProgramCacheKey = () => "lliw-ai";
    return m;
  }, [merged, color]);
  useEffect(() => () => material.dispose(), [material]);
  return <mesh geometry={geometry} material={material} castShadow receiveShadow />;
}

/* ---------- Escena ---------- */

function Turntable({ angle, idle, children }: { angle: number; idle?: boolean; children: React.ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  // Ángulo continuo: de 359° a 1° gira 2°, no una vuelta entera hacia atrás.
  const cont = useRef({ last: angle, value: angle });
  // Resorte del balanceo: la tela sigue al giro con retraso y oscila hasta asentarse.
  const spring = useRef({ pos: 0, vel: 0 });
  const reduce = useMemo(
    () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    [],
  );
  useFrame((state, rawDt) => {
    if (!ref.current) return;
    const dt = Math.min(rawDt, 1 / 30);
    const c = cont.current;
    if (c.last !== angle) {
      c.value += ((((angle - c.last) % 360) + 540) % 360) - 180;
      c.last = angle;
    }
    const prev = ref.current.rotation.y;
    // En vitrina, un vaivén lento de ±22° muestra la prenda de frente y en tres cuartos.
    const sway = idle && !reduce ? Math.sin(state.clock.elapsedTime * 0.45) * 0.38 : 0;
    ref.current.rotation.y = THREE.MathUtils.damp(prev, (c.value * Math.PI) / 180 + sway, 7, dt);
    if (reduce || dt === 0) return;
    const angVel = (ref.current.rotation.y - prev) / dt; // rad/s
    const { pos, vel } = spring.current;
    const target = THREE.MathUtils.clamp(-angVel * 0.07, -0.32, 0.32);
    const nextVel = vel + (60 * (target - pos) - 7 * vel) * dt;
    spring.current = { pos: pos + nextVel * dt, vel: nextVel };
    SWING.uSwing.value = spring.current.pos;
  });
  return <group ref={ref}>{children}</group>;
}

function Framing({ h, halfWidth = 0.78 }: { h: number; halfWidth?: number }) {
  const { camera, size } = useThree();
  useEffect(() => {
    const cam = camera as THREE.PerspectiveCamera;
    // Encuadra toda la figura con un margen, también en pantallas angostas.
    const aspect = size.width / size.height;
    const fitH = (h * 1.02) / 2 / Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
    // Medio ancho a encuadrar: brazos incluidos, más margen (las siluetas anchas lo necesitan).
    const fitW = (halfWidth / aspect) / Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
    const d = Math.max(fitH, fitW);
    cam.position.set(0, h * 0.52, d);
    cam.lookAt(0, h * 0.49, 0);
    cam.updateProjectionMatrix();
  }, [camera, size, h, halfWidth]);
  return null;
}

function StudioLights() {
  return (
    <>
      <ambientLight intensity={0.25} />
      <directionalLight
        position={[1.8, 3.4, 2.6]}
        intensity={2.1}
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-bias={-0.0004}
        shadow-camera-left={-1}
        shadow-camera-right={1}
        shadow-camera-top={2}
        shadow-camera-bottom={-0.2}
      />
      <directionalLight position={[-2.5, 1.8, -2]} intensity={0.9} color="#ffe6ec" />
      <Environment resolution={128} frames={1}>
        <Lightformer form="rect" intensity={2.2} position={[0, 2.5, 3]} scale={[4, 1.5, 1]} />
        <Lightformer form="rect" intensity={1.2} position={[-3, 1.2, 0]} rotation-y={Math.PI / 2} scale={[3, 2, 1]} color="#fff1f3" />
        <Lightformer form="rect" intensity={1.2} position={[3, 1.2, -1]} rotation-y={-Math.PI / 2} scale={[3, 2, 1]} />
        <Lightformer form="ring" intensity={0.8} position={[0, 4, -2]} scale={2} />
      </Environment>
    </>
  );
}

function Scene({ outfit, measures, palette, catalog, angle, ease = 1, finishColor, shape, idle, background, aiGarment }: Props) {
  const body = useMemo(() => mannequinBody(measures, shape), [measures, shape]);
  useEffect(() => {
    SWING.uHinge.value = body.Y(0.52);
    SWING.uLen.value = body.Y(0.52) - body.Y(0.27);
  }, [body]);
  const pieces = useMemo(
    () => resolveOutfit(outfit, catalog, palette).flatMap((spec) => garmentPieces(spec, body, ease)),
    [outfit, catalog, palette, body, ease],
  );
  useEffect(() => () => pieces.forEach((p) => p.geometry.dispose()), [pieces]);
  // Recuadro que ocupa la prenda generada por código: ahí se encaja la prenda de IA.
  const aiTarget = useMemo(() => {
    if (!aiGarment) return null;
    const box = new THREE.Box3();
    for (const p of pieces)
      if (p.slot === aiGarment.slot && p.kind === "fabric") {
        p.geometry.computeBoundingBox();
        box.union(p.geometry.boundingBox!);
      }
    return box.isEmpty() ? null : { x0: box.min.x, x1: box.max.x, y0: box.min.y, y1: box.max.y + 0.02 };
  }, [aiGarment, pieces]);
  const rects = useMemo(() => {
    const out: Partial<Record<string, THREE.Vector4>> = {};
    for (const slot of new Set(pieces.filter((p) => p.image).map((p) => p.slot))) {
      const box = new THREE.Box3();
      for (const p of pieces) if (p.slot === slot && p.kind === "fabric") {
        p.geometry.computeBoundingBox();
        box.union(p.geometry.boundingBox!);
      }
      out[slot] = new THREE.Vector4(box.min.x, box.max.x, box.min.y, box.max.y);
    }
    return out;
  }, [pieces]);

  return (
    <>
      <color attach="background" args={[background ?? "#f4e8ea"]} />
      <Framing h={body.h} />
      <StudioLights />

      <Turntable angle={angle} idle={idle}>
        <Suspense fallback={null}>
          <MannequinBody
            measures={measures}
            color={finishColor}
            shape={shape}
            hideArmsAbove={aiGarment && (aiGarment.slot === "bz" || aiGarment.slot === "tp") ? body.Y(0.5) : undefined}
            sleeveColor={aiGarment?.color}
            torsoUnder={aiGarment && aiTarget && aiGarment.slot === "bz" ? [aiTarget.y0, body.Y(0.79)] : undefined}
          />
          {aiGarment && aiTarget && (
            <AiGarment url={aiGarment.url} body={body} target={aiTarget} color={aiGarment.color ?? "#333333"} />
          )}
        </Suspense>
        {pieces
          .filter((p) => !aiGarment || p.slot !== aiGarment.slot)
          .map((p) => (
            <GarmentMesh
              key={p.key + p.color}
              piece={p}
              rect={rects[p.slot]}
              under={aiGarment?.slot === "bz" && p.slot === "tp" ? aiGarment.color : undefined}
            />
          ))}
      </Turntable>

      {/* Base del maniquí: disco vino como la marca. */}
      <mesh position={[0, -0.012, 0]} receiveShadow>
        <cylinderGeometry args={[0.36, 0.38, 0.024, 64]} />
        <meshStandardMaterial color="#7b0d26" roughness={0.5} />
      </mesh>
      <ContactShadows position={[0, 0.001, 0]} opacity={0.45} scale={1.6} blur={2.2} far={1} resolution={512} />
    </>
  );
}

export default function Mannequin3D(props: Props) {
  const drag = useRef<{ x: number; a: number } | null>(null);
  return (
    <div
      className={`relative touch-pan-y select-none ${props.onAngle ? "cursor-grab active:cursor-grabbing" : ""} ${props.className ?? ""}`}
      role="img"
      aria-label={props.label}
      onPointerDown={(e) => {
        if (!props.onAngle) return;
        drag.current = { x: e.clientX, a: props.angle };
        (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (!drag.current || !props.onAngle) return;
        const next = drag.current.a + (e.clientX - drag.current.x) * 0.6;
        props.onAngle(((next % 360) + 360) % 360);
      }}
      onPointerUp={() => (drag.current = null)}
      onPointerCancel={() => (drag.current = null)}
    >
      <Canvas
        shadows
        dpr={[1, 2]}
        camera={{ fov: 26, near: 0.1, far: 30 }}
        fallback={<p className="p-6 text-sm text-mute">Tu navegador no puede mostrar el maniquí 3D.</p>}
      >
        <Scene {...props} />
      </Canvas>
    </div>
  );
}

/* ---------- Imágenes de siluetas ---------- */

const SNAP_CACHE = new Map<string, string>();

function Capture({ id, onDone }: { id: string; onDone: (url: string) => void }) {
  const { gl, scene, camera } = useThree();
  useEffect(() => {
    let n = 0;
    let raf = 0;
    // Unos cuadros para que carguen luces y sombras antes de capturar.
    const tick = () => {
      if (++n < 4) {
        raf = requestAnimationFrame(tick);
        return;
      }
      gl.render(scene, camera);
      onDone(gl.domElement.toDataURL("image/png"));
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [id, gl, scene, camera, onDone]);
  return null;
}

export type SnapshotItem = { id: string; measures: Measures; shape: SilhouetteKey };

/**
 * Renderiza una vez una imagen realista (PNG transparente) del maniquí 3D por cada silueta,
 * con un solo lienzo oculto. Así las tarjetas muestran el maniquí real sin 5 escenas 3D en vivo.
 */
export function MannequinSnapshots({
  items,
  color,
  onShot,
}: {
  items: SnapshotItem[];
  color: string;
  onShot: (id: string, url: string) => void;
}) {
  const pending = useMemo(() => items.filter((it) => !SNAP_CACHE.has(`${it.id}:${color}`)), [items, color]);
  const [i, setI] = useState(0);
  useEffect(() => {
    for (const it of items) {
      const hit = SNAP_CACHE.get(`${it.id}:${color}`);
      if (hit) onShot(it.id, hit);
    }
  }, [items, color, onShot]);
  const current = pending[i];
  const done = useMemo(
    () => (url: string) => {
      if (!current) return;
      SNAP_CACHE.set(`${current.id}:${color}`, url);
      onShot(current.id, url);
      setI((n) => n + 1);
    },
    [current, color, onShot],
  );
  if (!current) return null;
  return (
    <div aria-hidden className="pointer-events-none fixed top-0 -left-[9999px] h-[480px] w-[300px]">
      <Canvas shadows dpr={2} gl={{ preserveDrawingBuffer: true, alpha: true }} camera={{ fov: 26, near: 0.1, far: 30 }}>
        <Framing h={current.measures.H / 100} halfWidth={0.46} />
        <StudioLights />
        <Suspense fallback={null}>
          <MannequinBody measures={current.measures} color={color} shape={current.shape} />
          <ContactShadows position={[0, 0.001, 0]} opacity={0.35} scale={1.2} blur={2.4} far={0.8} resolution={256} />
          <Capture id={current.id} onDone={done} />
        </Suspense>
      </Canvas>
    </div>
  );
}
