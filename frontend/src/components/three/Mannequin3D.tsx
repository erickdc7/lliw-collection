"use client";

import { useEffect, useMemo, useRef } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { ContactShadows, Environment, Lightformer } from "@react-three/drei";
import * as THREE from "three";
import type { CatalogItem, Measures, Swatch } from "@/lib/data";
import type { Outfit } from "@/lib/store";
import { bodyModel, type BodyModel } from "@/lib/three/body";
import { garmentPieces, resolveOutfit, type Piece } from "@/lib/three/garments";
import { loft } from "@/lib/three/loft";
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

/* ---------- Maniquí ---------- */

function useBodyGeometries(b: BodyModel) {
  const geos = useMemo(() => {
    const head = new THREE.SphereGeometry(b.head.r, 40, 28);
    head.scale(0.82, 1.12, 0.95);
    head.translate(0, b.head.y, 0.006);
    const feet = b.feet.map((f) => {
      const g = new THREE.SphereGeometry(0.05, 24, 16);
      g.scale(0.62, 0.42, 1.85);
      g.translate(f.x, f.y + 0.004, f.z);
      return g;
    });
    return [
      loft(b.torso, { capTop: true }),
      ...b.legs.map((l) => loft(l, { capBottom: true })),
      ...b.arms.map((a) => loft(a, { capBottom: true })),
      head,
      ...feet,
    ];
  }, [b]);
  useEffect(() => () => geos.forEach((g) => g.dispose()), [geos]);
  return geos;
}

function MannequinBody({ body, color }: { body: BodyModel; color: string }) {
  const geos = useBodyGeometries(body);
  return (
    <group>
      {geos.map((g, i) => (
        <mesh key={i} geometry={g} castShadow receiveShadow>
          <meshPhysicalMaterial color={color} roughness={0.42} clearcoat={0.35} clearcoatRoughness={0.5} side={THREE.DoubleSide} />
        </mesh>
      ))}
    </group>
  );
}

/* ---------- Prendas ---------- */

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
        color={map ? "#ffffff" : piece.color}
        map={map}
        roughness={0.82}
        sheen={0.9}
        sheenRoughness={0.55}
        sheenColor={sheen}
        normalMap={normal}
        normalScale={new THREE.Vector2(0.18, 0.18)}
        side={THREE.DoubleSide}
      />
    </mesh>
  );
}

/* ---------- Escena ---------- */

function Turntable({ angle, children }: { angle: number; children: React.ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  // Ángulo continuo: de 359° a 1° gira 2°, no una vuelta entera hacia atrás.
  const cont = useRef({ last: angle, value: angle });
  useFrame((_, dt) => {
    if (!ref.current) return;
    const c = cont.current;
    if (c.last !== angle) {
      c.value += ((((angle - c.last) % 360) + 540) % 360) - 180;
      c.last = angle;
    }
    ref.current.rotation.y = THREE.MathUtils.damp(ref.current.rotation.y, (c.value * Math.PI) / 180, 7, dt);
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
    const fitW = (0.62 / aspect) / Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
    const d = Math.max(fitH, fitW);
    cam.position.set(0, h * 0.52, d);
    cam.lookAt(0, h * 0.49, 0);
    cam.updateProjectionMatrix();
  }, [camera, size, h]);
  return null;
}

function Scene({ outfit, measures, palette, catalog, angle, ease = 1, finishColor }: Props) {
  const body = useMemo(() => bodyModel(measures), [measures]);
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
        <MannequinBody body={body} color={finishColor} />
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
