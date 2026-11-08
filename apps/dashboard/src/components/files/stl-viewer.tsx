"use client";

import { Bounds, OrbitControls } from "@react-three/drei";
import { Canvas } from "@react-three/fiber";
import { useEffect, useState } from "react";
import type { BufferGeometry } from "three";
import { STLLoader } from "three/addons/loaders/STLLoader.js";
import { Spinner } from "../ui";

/** Renders an STL scan (intra-oral scan, model) fetched through the API. */
export function StlViewer({ url }: { url: string }) {
  const [geometry, setGeometry] = useState<BufferGeometry | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch(url, { credentials: "include" })
      .then((r) => {
        if (!r.ok) throw new Error(String(r.status));
        return r.arrayBuffer();
      })
      .then((buffer) => {
        if (cancelled) return;
        const geo = new STLLoader().parse(buffer);
        geo.computeVertexNormals();
        geo.center();
        setGeometry(geo);
      })
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [url]);

  if (failed) return <p className="py-10 text-center text-sm text-danger">STL</p>;
  if (!geometry) return <Spinner />;

  return (
    <div className="h-[60vh] w-full overflow-hidden rounded-xl bg-gradient-to-b from-surface-muted to-surface">
      <Canvas camera={{ position: [0, 0, 120], fov: 45 }} dpr={[1, 2]}>
        <ambientLight intensity={0.6} />
        <directionalLight position={[50, 80, 100]} intensity={1.1} />
        <directionalLight position={[-60, -40, -80]} intensity={0.4} />
        <Bounds fit clip observe margin={1.2}>
          <mesh geometry={geometry} rotation={[-Math.PI / 2, 0, 0]}>
            <meshStandardMaterial color="#f3ead8" roughness={0.45} metalness={0.05} />
          </mesh>
        </Bounds>
        <OrbitControls makeDefault enableDamping />
      </Canvas>
    </div>
  );
}
