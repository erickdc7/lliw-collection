"use client";

import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { ContactShadows, Environment, Lightformer, useGLTF } from "@react-three/drei";
import * as THREE from "three";
import type { CatalogItem, Measures, SilhouetteKey, Swatch } from "@/lib/data";
import type { Outfit } from "@/lib/store";
import { classifyParts, deformMannequin, DEFAULT_SHAPE, mannequinBody, modelUrl } from "@/lib/three/mannequin";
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
  /** Ajustar a las medidas exactas (false: forma de la silueta tal cual). */
  fitMeasures?: boolean;
  /** Balanceo suave automático (vitrina de la portada). */
  idle?: boolean;
  /** Color de fondo de la escena. */
  background?: string;
  className?: string;
  label: string;
};

/* ---------- Maniquí de la silueta (modelo propio, adaptado a las medidas) ---------- */

function MannequinBody({
  measures,
  color,
  shape,
  fit = true,
}: {
  measures: Measures;
  color: string;
  shape?: SilhouetteKey | null;
  fit?: boolean;
}) {
  const { scene } = useGLTF(modelUrl(shape), false);
  const base = useMemo(() => {
    let geo: THREE.BufferGeometry | null = null;
    scene.traverse((o) => {
      if ((o as THREE.Mesh).isMesh && !geo) geo = (o as THREE.Mesh).geometry;
    });
    return geo as unknown as THREE.BufferGeometry;
  }, [scene]);
  const parts = useMemo(() => classifyParts(base, shape), [base, shape]);
  const geometry = useMemo(() => deformMannequin(base, parts, measures, shape, fit), [base, parts, measures, shape, fit]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <mesh geometry={geometry} castShadow receiveShadow>
      <meshPhysicalMaterial color={color} roughness={0.42} clearcoat={0.35} clearcoatRoughness={0.5} />
    </mesh>
  );
}
useGLTF.preload(modelUrl(DEFAULT_SHAPE), false);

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
function patchShader(shader: THREE.WebGLProgramParametersWithUniforms, sway: boolean, photo: PhotoUniforms | null) {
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
  if (photo)
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        uniform sampler2D uPhoto; uniform vec4 uBox; uniform vec4 uRect;
        varying vec3 vLocal; varying vec3 vLocalN;`,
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

function GarmentMesh({ piece, rect }: { piece: Piece; rect?: THREE.Vector4 }) {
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
  const onBeforeCompile = useMemo(
    () => (sway || uniforms ? (sh: THREE.WebGLProgramParametersWithUniforms) => patchShader(sh, sway, uniforms) : undefined),
    [sway, uniforms],
  );
  const cacheKey = `lliw-${sway ? "s" : ""}${uniforms ? "p" : ""}`;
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

/* ---------- Escena ---------- */

function Turntable({
  angleRef,
  idle,
  children,
}: {
  /** Ángulo objetivo (grados), leído en cada cuadro: el arrastre lo cambia sin redibujar React. */
  angleRef: React.RefObject<number>;
  idle?: boolean;
  children: React.ReactNode;
}) {
  const ref = useRef<THREE.Group>(null);
  // Ángulo continuo: de 359° a 1° gira 2°, no una vuelta entera hacia atrás.
  const cont = useRef<{ last: number; value: number } | null>(null);
  // Resorte del balanceo: la tela sigue al giro con retraso y oscila hasta asentarse.
  const spring = useRef({ pos: 0, vel: 0 });
  const reduce = useMemo(
    () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    [],
  );
  useFrame((state, rawDt) => {
    if (!ref.current) return;
    // Tiempo real (con tope solo para saltos grandes, p. ej. al volver a la pestaña): si la computadora
    // dibuja pocos cuadros, el giro igual sigue al dedo en vez de quedarse atrás.
    const dt = Math.min(rawDt, 0.1);
    const angle = angleRef.current;
    const c = (cont.current ??= { last: angle, value: angle });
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

function Scene({
  outfit: outfitProp,
  measures: measuresProp,
  palette,
  catalog,
  angleRef,
  ease = 1,
  finishColor,
  shape,
  idle,
  background,
  fitMeasures = true,
}: Props & { angleRef: React.RefObject<number> }) {
  // Medidas y look se comparan por contenido: quien los pasa puede crearlos de nuevo en cada redibujado,
  // y rearmar el maniquí y la ropa por eso es lo más caro de toda la escena.
  const mKey = JSON.stringify(measuresProp);
  const oKey = JSON.stringify(outfitProp);
  const measures = useMemo(() => JSON.parse(mKey) as Measures, [mKey]);
  const outfit = useMemo(() => JSON.parse(oKey) as Outfit, [oKey]);
  const body = useMemo(() => mannequinBody(measures, shape, fitMeasures), [measures, shape, fitMeasures]);
  useEffect(() => {
    SWING.uHinge.value = body.Y(0.52);
    SWING.uLen.value = body.Y(0.52) - body.Y(0.27);
  }, [body]);
  const pieces = useMemo(
    () => {
      const specs = resolveOutfit(outfit, catalog, palette);
      const outer = specs.find((sp) => sp.slot === "bz");
      return specs.flatMap((spec) => garmentPieces(spec, body, ease, spec.slot === "bz" ? undefined : outer));
    },
    [outfit, catalog, palette, body, ease],
  );
  useEffect(() => () => pieces.forEach((p) => p.geometry.dispose()), [pieces]);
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

      <Turntable angleRef={angleRef} idle={idle}>
        <Suspense fallback={null}>
          <MannequinBody measures={measures} color={finishColor} shape={shape} fit={fitMeasures} />
        </Suspense>
        {pieces.map((p) => (
          <GarmentMesh key={p.key + p.color} piece={p} rect={rects[p.slot]} />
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

/** Grados que gira la figura por cada píxel arrastrado (media vuelta con ~260 px). */
const DRAG_DEG_PER_PX = 0.7;

export default function Mannequin3D(props: Props) {
  const drag = useRef<{ x: number; a: number } | null>(null);
  // El ángulo que se dibuja. Al arrastrar cambia aquí, sin redibujar la página en cada píxel; al soltar se
  // avisa con onAngle (vistas, texto accesible). Si la página cambia el ángulo (botones), se sigue.
  const live = useRef(props.angle);
  useEffect(() => {
    live.current = props.angle;
  }, [props.angle]);
  const end = () => {
    if (!drag.current) return;
    drag.current = null;
    props.onAngle?.(live.current);
  };
  return (
    <div
      className={`relative touch-pan-y select-none ${props.onAngle ? "cursor-grab active:cursor-grabbing" : ""} ${props.className ?? ""}`}
      role="img"
      aria-label={props.label}
      onPointerDown={(e) => {
        if (!props.onAngle) return;
        drag.current = { x: e.clientX, a: live.current };
        (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (!drag.current) return;
        const next = drag.current.a + (e.clientX - drag.current.x) * DRAG_DEG_PER_PX;
        live.current = ((next % 360) + 360) % 360;
      }}
      onPointerUp={end}
      onPointerCancel={end}
    >
      <Canvas
        shadows
        dpr={[1, 2]}
        camera={{ fov: 26, near: 0.1, far: 30 }}
        fallback={<p className="p-6 text-sm text-mute">Tu navegador no puede mostrar el maniquí 3D.</p>}
      >
        <Scene {...props} angleRef={live} />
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

export type SnapshotItem = { id: string; measures: Measures; shape: SilhouetteKey; fit?: boolean };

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
          <MannequinBody measures={current.measures} color={color} shape={current.shape} fit={current.fit ?? true} />
          <ContactShadows position={[0, 0.001, 0]} opacity={0.35} scale={1.2} blur={2.4} far={0.8} resolution={256} />
          <Capture id={current.id} onDone={done} />
        </Suspense>
      </Canvas>
    </div>
  );
}
