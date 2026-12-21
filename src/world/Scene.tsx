"use client";

import { Canvas, useFrame } from "@react-three/fiber";
import { useRef } from "react";
import type { Mesh } from "three";

function SpinningCube() {
  const ref = useRef<Mesh>(null);
  // Mutate via ref inside useFrame so the frame loop never triggers React renders.
  useFrame((_, delta) => {
    if (ref.current) ref.current.rotation.y += delta;
  });
  return (
    <mesh ref={ref} position={[0, 1, 0]} castShadow>
      <boxGeometry args={[2, 2, 2]} />
      <meshStandardMaterial color="#e07a5f" />
    </mesh>
  );
}

export function Scene() {
  return (
    <Canvas shadows="percentage" camera={{ position: [6, 5, 8], fov: 50 }}>
      <color attach="background" args={["#bfe3f5"]} />
      <ambientLight intensity={0.6} />
      <directionalLight position={[5, 8, 3]} intensity={1.4} castShadow />
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[40, 40]} />
        <meshStandardMaterial color="#8fbf6a" />
      </mesh>
      <SpinningCube />
    </Canvas>
  );
}
