import { useEffect, useRef, useState } from "react";
import * as THREE from "three";

function createSkyEnvCanvas(): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = 1024;
  c.height = 512;
  const g = c.getContext("2d")!;
  const grad = g.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0, "#f2f6ff");
  grad.addColorStop(0.42, "#b5c9f8");
  grad.addColorStop(0.54, "#131724");
  grad.addColorStop(0.68, "#d4cdfa");
  grad.addColorStop(1, "#9cb4ee");
  g.fillStyle = grad;
  g.fillRect(0, 0, 1024, 512);

  g.fillStyle = "rgba(255,255,255,0.92)";
  g.fillRect(100, 70, 240, 52);
  g.fillRect(580, 55, 280, 48);
  g.fillRect(830, 115, 130, 74);

  g.fillStyle = "#0b0e18";
  g.fillRect(390, 165, 110, 145);
  return c;
}

function createAgentProofCrestTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const g = c.getContext("2d")!;
  const rad = g.createLinearGradient(0, 0, 256, 256);
  rad.addColorStop(0, "#839ef5");
  rad.addColorStop(0.55, "#8da6f4");
  rad.addColorStop(1, "#a99af6");
  g.fillStyle = rad;
  g.fillRect(0, 0, 256, 256);

  // AgentProof 'A' orchestration triad + proof checkmark
  g.strokeStyle = "rgba(255,255,255,0.95)";
  g.lineWidth = 12;
  g.lineCap = "round";
  g.lineJoin = "round";
  g.beginPath();
  g.moveTo(128, 66);
  g.lineTo(80, 178);
  g.moveTo(128, 66);
  g.lineTo(176, 178);
  g.stroke();

  g.strokeStyle = "#eaf0ff";
  g.lineWidth = 12;
  g.beginPath();
  g.moveTo(96, 138);
  g.lineTo(120, 160);
  g.lineTo(164, 120);
  g.stroke();

  [
    [128, 66, 15],
    [80, 178, 12],
    [176, 178, 12],
  ].forEach(([cx, cy, r]) => {
    g.fillStyle = "#ffffff";
    g.beginPath();
    g.arc(cx, cy, r, 0, Math.PI * 2);
    g.fill();
  });

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createPedestalGlowTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 512;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(256, 256, 14, 256, 256, 256);
  grad.addColorStop(0, "rgba(141, 166, 244, 0.72)");
  grad.addColorStop(0.45, "rgba(169, 154, 246, 0.45)");
  grad.addColorStop(0.8, "rgba(207, 224, 251, 0.25)");
  grad.addColorStop(1, "rgba(207, 224, 251, 0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 512, 512);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Free-floating transparent Three.js 3D scene for AgentProof:
 * An obsidian faceted AI core guarded by a counter-rotating wireframe polyhedral
 * governance cage, gyroscopic orbital rings with 4 autonomous agent nodes, and a
 * floating cryptographic shield crystal above.
 */
export function AgentCoreScene({ className = "" }: { className?: string }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [webglFallback, setWebglFallback] = useState(false);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch {
      setWebglFallback(true);
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.domElement.style.cssText = "width:100%;height:100%;display:block;";
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 100);
    camera.position.set(0, 1.55, 7.6);
    camera.lookAt(0, 0.45, 0);

    const envTex = new THREE.CanvasTexture(createSkyEnvCanvas());
    envTex.mapping = THREE.EquirectangularReflectionMapping;
    envTex.colorSpace = THREE.SRGBColorSpace;
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTarget = pmrem.fromEquirectangular(envTex);
    scene.environment = envTarget.texture;

    scene.add(new THREE.AmbientLight(0xedf2ff, 1.5));
    const keyLight = new THREE.DirectionalLight(0xffffff, 2.0);
    keyLight.position.set(-4, 7, 5);
    scene.add(keyLight);
    const rimLight = new THREE.DirectionalLight(0xa99af6, 1.1);
    rimLight.position.set(5, -1, -4);
    scene.add(rimLight);

    const root = new THREE.Group();
    scene.add(root);

    // 1. Soft translucent pedestal halo disc at the base (pure sky-periwinkle-lavender)
    const baseHalo = new THREE.Mesh(
      new THREE.CircleGeometry(2.2, 64),
      new THREE.MeshBasicMaterial({
        map: createPedestalGlowTexture(),
        transparent: true,
        depthWrite: false,
      }),
    );
    baseHalo.rotation.x = -Math.PI / 2;
    baseHalo.position.y = -1.12;
    root.add(baseHalo);

    const baseRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.68, 0.032, 24, 96),
      new THREE.MeshStandardMaterial({
        color: 0xc7d5fa,
        roughness: 0.35,
        metalness: 0.1,
        transparent: true,
        opacity: 0.6,
      }),
    );
    baseRing.rotation.x = -Math.PI / 2;
    baseRing.position.y = -1.07;
    root.add(baseRing);

    // 2. Central Sculpted Obsidian-Chrome Core + Silky Governance Gyro-Ring
    const coreGroup = new THREE.Group();
    coreGroup.position.y = 0.25;
    root.add(coreGroup);

    const obsidianMat = new THREE.MeshPhysicalMaterial({
      color: 0x1a1e2b,
      metalness: 0.95,
      roughness: 0.08,
      clearcoat: 1,
      clearcoatRoughness: 0.04,
      envMapIntensity: 1.8,
    });
    const innerCore = new THREE.Mesh(new THREE.SphereGeometry(0.84, 96, 96), obsidianMat);
    coreGroup.add(innerCore);

    // Delicate inner frosted-glass geodesic veil
    const cageEdges = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(1.24, 1)),
      new THREE.LineBasicMaterial({ color: 0x99aef6, transparent: true, opacity: 0.26 }),
    );
    coreGroup.add(cageEdges);

    // 3. Calm Twin Orbital Rings + 3 Harmonized Periwinkle / Lavender / Ice-Silver Satellites
    const orbitGroupA = new THREE.Group();
    orbitGroupA.rotation.set(0.48, 0.18, 0.32);
    coreGroup.add(orbitGroupA);

    const orbitRingA = new THREE.Mesh(
      new THREE.TorusGeometry(1.64, 0.018, 16, 112),
      new THREE.MeshStandardMaterial({
        color: 0x9bb3f7,
        metalness: 0.3,
        roughness: 0.28,
        transparent: true,
        opacity: 0.62,
      }),
    );
    orbitGroupA.add(orbitRingA);

    const orbitGroupB = new THREE.Group();
    orbitGroupB.rotation.set(-0.52, -0.25, -0.4);
    coreGroup.add(orbitGroupB);

    const orbitRingB = new THREE.Mesh(
      new THREE.TorusGeometry(1.9, 0.015, 16, 112),
      new THREE.MeshStandardMaterial({
        color: 0xb5a6f8,
        metalness: 0.3,
        roughness: 0.28,
        transparent: true,
        opacity: 0.52,
      }),
    );
    orbitGroupB.add(orbitRingB);

    const makeAgentNode = (colorHex: number, radius: number, angle: number, target: THREE.Group) => {
      const mat = new THREE.MeshPhysicalMaterial({
        color: colorHex,
        metalness: 0.22,
        roughness: 0.14,
        clearcoat: 1,
        envMapIntensity: 1.4,
      });
      const node = new THREE.Mesh(new THREE.SphereGeometry(0.13, 36, 36), mat);
      node.position.set(Math.cos(angle) * radius, Math.sin(angle) * radius, 0);
      target.add(node);
      return node;
    };

    makeAgentNode(0x8da6f4, 1.64, 0.4, orbitGroupA);
    makeAgentNode(0xdce6fd, 1.64, Math.PI + 0.4, orbitGroupA);
    makeAgentNode(0xa99af6, 1.9, Math.PI * 0.72, orbitGroupB);

    // 4. Smooth Circular Floating Cryptographic Crest Disc
    const emblemTex = createAgentProofCrestTexture();
    const badgeMat = new THREE.MeshPhysicalMaterial({
      map: emblemTex,
      metalness: 0.16,
      roughness: 0.2,
      clearcoat: 1,
    });
    const edgeMat = new THREE.MeshStandardMaterial({ color: 0xe3ebfe, metalness: 0.4, roughness: 0.22 });
    const floatingSeal = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.075, 64), [
      edgeMat,
      badgeMat,
      badgeMat,
    ]);
    floatingSeal.rotation.x = Math.PI / 2;
    floatingSeal.position.set(1.0, 1.72, 0.35);
    root.add(floatingSeal);

    let targetMouseX = 0;
    let targetMouseY = 0;
    const onPointerMove = (e: PointerEvent) => {
      const rect = host.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      targetMouseX = ((e.clientX - rect.left) / rect.width - 0.5) * 0.42;
      targetMouseY = ((e.clientY - rect.top) / rect.height - 0.5) * 0.28;
    };
    host.addEventListener("pointermove", onPointerMove);

    const resize = () => {
      const w = host.clientWidth || 420;
      const h = host.clientHeight || 420;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(host);
    resize();

    let raf = 0;
    const clock = new THREE.Clock();
    const animate = () => {
      raf = requestAnimationFrame(animate);
      const t = clock.getElapsedTime();

      // Gentle, serene float + subtle rotation
      coreGroup.position.y = 0.25 + Math.sin(t * 1.1) * 0.08;
      innerCore.rotation.y = t * 0.22;

      cageEdges.rotation.y = -t * 0.14;
      cageEdges.rotation.z = t * 0.09;

      orbitGroupA.rotation.z = 0.32 + t * 0.34;
      orbitGroupB.rotation.z = -0.4 - t * 0.26;

      floatingSeal.position.y = 1.72 + Math.sin(t * 1.35 + 1) * 0.09;
      floatingSeal.rotation.y = Math.sin(t * 0.55) * 0.35;

      // Smooth pointer parallax
      root.rotation.y += (targetMouseX - root.rotation.y) * 0.05;
      root.rotation.x += (targetMouseY - root.rotation.x) * 0.05;

      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      host.removeEventListener("pointermove", onPointerMove);
      envTex.dispose();
      envTarget.dispose();
      emblemTex.dispose();
      pmrem.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === host) {
        host.removeChild(renderer.domElement);
      }
    };
  }, []);

  if (webglFallback) {
    return (
      <div className={`grid place-items-center ${className}`}>
        <div className="relative grid size-64 place-items-center rounded-full border border-primary/15 bg-card/60 shadow-lg backdrop-blur">
          <div className="size-36 rotate-12 rounded-3xl bg-primary shadow-xl" />
          <span className="absolute bottom-5 rounded-full border bg-card px-3 py-1 text-xs font-medium">
            AgentProof 3D Governance Core
          </span>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={hostRef}
      aria-label="Interactive 3D AgentProof Orchestration & Governance Core"
      className={`select-none ${className}`}
    />
  );
}
