"use client";

import { Suspense, useEffect, useMemo, useRef } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { ContactShadows, Environment, Lightformer, useGLTF } from "@react-three/drei";
import * as THREE from "three";
import type { CatalogItem, Measures, Swatch } from "@/lib/data";
import type { Outfit } from "@/lib/store";
import { classifyParts, deformMannequin, mannequinBody } from "@/lib/three/mannequin";
import { garmentPieces, resolveOutfit, type Piece } from "@/lib/three/garments";
import { stripes, weaveNormal } from "@/lib/three/textures";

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
  className?: string;
  label: string;
};

/* ---------- Maniquí (modelo real, deformado a las medidas) ---------- */

const MODEL = "/models/mannequin.glb";

function MannequinBody({ measures, color }: { measures: Measures; color: string }) {
  const { scene } = useGLTF(MODEL, false);
  const base = useMemo(() => {
    let geo: THREE.BufferGeometry | null = null;
    scene.traverse((o) => {
      if ((o as THREE.Mesh).isMesh && !geo) geo = (o as THREE.Mesh).geometry;
    });
    return geo as unknown as THREE.BufferGeometry;
  }, [scene]);
  const parts = useMemo(() => classifyParts(base), [base]);
  const geometry = useMemo(() => deformMannequin(base, parts, measures), [base, parts, measures]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <mesh geometry={geometry} castShadow receiveShadow>
      <meshPhysicalMaterial color={color} roughness={0.42} clearcoat={0.35} clearcoatRoughness={0.5} />
    </mesh>
  );
}
useGLTF.preload(MODEL, false);

/* ---------- Prendas ---------- */

/** Balanceo compartido: ángulo de retraso del ruedo respecto del giro (radianes). */
type Swing = { uSwing: { value: number }; uHinge: { value: number }; uLen: { value: number } };
/** Uniforms del balanceo (hay un solo maniquí en pantalla a la vez). */
const SWING: Swing = { uSwing: { value: 0 }, uHinge: { value: 0 }, uLen: { value: 1 } };

/** Inyecta el balanceo en el shader: bajo la cadera, la tela se queda atrás al girar y se abre un poco. */
function swayShader(shader: THREE.WebGLProgramParametersWithUniforms) {
  Object.assign(shader.uniforms, SWING);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nuniform float uSwing; uniform float uHinge; uniform float uLen;")
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        float w = clamp((uHinge - transformed.y) / uLen, 0.0, 1.0);
        w = w * w;
        float ang = uSwing * w;
        float cs = cos(ang), sn = sin(ang);
        transformed.xz = mat2(cs, -sn, sn, cs) * transformed.xz;
        transformed.xz *= 1.0 + abs(uSwing) * 0.45 * w;`,
      );
}

function GarmentMesh({ piece }: { piece: Piece }) {
  const normal = useMemo(() => weaveNormal(), []);
  const map = useMemo(() => (piece.pattern === "rayas" ? stripes(piece.color) : null), [piece.pattern, piece.color]);
  const sheen = useMemo(() => new THREE.Color(piece.color).lerp(new THREE.Color("#ffffff"), 0.35), [piece.color]);
  if (piece.kind === "button")
    return (
      <mesh geometry={piece.geometry} castShadow>
        <meshStandardMaterial color={piece.color} roughness={0.35} metalness={0.2} />
      </mesh>
    );
  return (
    <mesh geometry={piece.geometry} castShadow receiveShadow>
      <meshPhysicalMaterial
        key={piece.sway ? "sway" : "static"}
        color={map ? "#ffffff" : piece.color}
        map={map}
        roughness={0.82}
        sheen={0.9}
        sheenRoughness={0.55}
        sheenColor={sheen}
        normalMap={normal}
        normalScale={new THREE.Vector2(0.18, 0.18)}
        side={THREE.DoubleSide}
        onBeforeCompile={piece.sway ? swayShader : undefined}
        customProgramCacheKey={piece.sway ? () => "lliw-sway" : undefined}
      />
    </mesh>
  );
}

/* ---------- Escena ---------- */

function Turntable({ angle, children }: { angle: number; children: React.ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  // Ángulo continuo: de 359° a 1° gira 2°, no una vuelta entera hacia atrás.
  const cont = useRef({ last: angle, value: angle });
  // Resorte del balanceo: la tela sigue al giro con retraso y oscila hasta asentarse.
  const spring = useRef({ pos: 0, vel: 0 });
  const reduce = useMemo(
    () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    [],
  );
  useFrame((_, rawDt) => {
    if (!ref.current) return;
    const dt = Math.min(rawDt, 1 / 30);
    const c = cont.current;
    if (c.last !== angle) {
      c.value += ((((angle - c.last) % 360) + 540) % 360) - 180;
      c.last = angle;
    }
    const prev = ref.current.rotation.y;
    ref.current.rotation.y = THREE.MathUtils.damp(prev, (c.value * Math.PI) / 180, 7, dt);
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

function Framing({ h }: { h: number }) {
  const { camera, size } = useThree();
  useEffect(() => {
    const cam = camera as THREE.PerspectiveCamera;
    // Encuadra toda la figura con un margen, también en pantallas angostas.
    const aspect = size.width / size.height;
    const fitH = (h * 1.02) / 2 / Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
    // Medio ancho a encuadrar: brazos incluidos, más margen (las siluetas anchas lo necesitan).
    const fitW = (0.78 / aspect) / Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
    const d = Math.max(fitH, fitW);
    cam.position.set(0, h * 0.52, d);
    cam.lookAt(0, h * 0.49, 0);
    cam.updateProjectionMatrix();
  }, [camera, size, h]);
  return null;
}

function Scene({ outfit, measures, palette, catalog, angle, ease = 1, finishColor }: Props) {
  const body = useMemo(() => mannequinBody(measures), [measures]);
  useEffect(() => {
    SWING.uHinge.value = body.Y(0.52);
    SWING.uLen.value = body.Y(0.52) - body.Y(0.27);
  }, [body]);
  const pieces = useMemo(
    () => resolveOutfit(outfit, catalog, palette).flatMap((spec) => garmentPieces(spec, body, ease)),
    [outfit, catalog, palette, body, ease],
  );
  useEffect(() => () => pieces.forEach((p) => p.geometry.dispose()), [pieces]);

  return (
    <>
      <color attach="background" args={["#f4e8ea"]} />
      <Framing h={body.h} />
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

      <Turntable angle={angle}>
        <Suspense fallback={null}>
          <MannequinBody measures={measures} color={finishColor} />
        </Suspense>
        {pieces.map((p) => (
          <GarmentMesh key={p.key + p.color} piece={p} />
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
