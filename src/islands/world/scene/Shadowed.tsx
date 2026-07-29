import { useEffect, useRef } from "react";
import * as THREE from "three";

/** 递归为子树所有 mesh 设置投影/接收阴影（R3F 的 group 不会自动传播） */
export default function Shadowed({
  cast = true,
  receive = false,
  children,
}: {
  cast?: boolean;
  receive?: boolean;
  children: React.ReactNode;
}) {
  const ref = useRef<THREE.Group>(null);
  useEffect(() => {
    ref.current?.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        o.castShadow = cast;
        o.receiveShadow = receive;
      }
    });
  }, [cast, receive]);
  return <group ref={ref}>{children}</group>;
}
