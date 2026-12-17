import { useEffect, useRef } from "react";
import * as THREE from "three";

interface RotateDemoProps {
  rotation: {
    x: number;
    y: number;
    z: number;
  };
}

export function RotateDemo({ rotation }: RotateDemoProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const targetRef = useRef(rotation);
  const meshRef = useRef<THREE.Mesh | null>(null);

  targetRef.current = rotation;

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#0a1524");

    const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
    camera.position.set(0, 0.6, 4.2);

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    mount.appendChild(renderer.domElement);

    const ambient = new THREE.AmbientLight(0x9fb7d4, 0.7);
    const key = new THREE.DirectionalLight(0x7ef0e0, 1.2);
    key.position.set(3, 4, 2);
    const fill = new THREE.DirectionalLight(0x4a7cff, 0.55);
    fill.position.set(-3, 1, 2);
    scene.add(ambient, key, fill);

    const geometry = new THREE.IcosahedronGeometry(1.05, 1);
    const material = new THREE.MeshStandardMaterial({
      color: "#3dd6c6",
      metalness: 0.35,
      roughness: 0.35,
      flatShading: true,
    });
    const mesh = new THREE.Mesh(geometry, material);
    meshRef.current = mesh;
    scene.add(mesh);

    const wire = new THREE.LineSegments(
      new THREE.WireframeGeometry(geometry),
      new THREE.LineBasicMaterial({ color: "#d7fff8", transparent: true, opacity: 0.22 }),
    );
    mesh.add(wire);

    const grid = new THREE.GridHelper(8, 16, 0x1f3b4f, 0x142536);
    grid.position.y = -1.35;
    scene.add(grid);

    const resize = () => {
      const width = mount.clientWidth;
      const height = mount.clientHeight;
      camera.aspect = width / Math.max(height, 1);
      camera.updateProjectionMatrix();
      renderer.setSize(width, height, false);
    };
    resize();

    const observer = new ResizeObserver(resize);
    observer.observe(mount);

    let frame = 0;
    const animate = () => {
      frame = requestAnimationFrame(animate);
      const t = targetRef.current;
      mesh.rotation.x = t.x;
      mesh.rotation.y = t.y;
      mesh.rotation.z = t.z;
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      geometry.dispose();
      material.dispose();
      renderer.dispose();
      mount.removeChild(renderer.domElement);
      meshRef.current = null;
    };
  }, []);

  return <div className="demo-stage" ref={mountRef} />;
}
