import { useEffect, useRef, useState } from "react";
import * as THREE from "three";

function createStudioEnvCanvas(): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = 1024;
  c.height = 512;
  const g = c.getContext("2d")!;

  const grad = g.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0, "#ffffff");
  grad.addColorStop(0.28, "#dde7ff");
  grad.addColorStop(0.5, "#9bb3f9");
  grad.addColorStop(0.56, "#161b2e");
  grad.addColorStop(0.75, "#e3dcff");
  grad.addColorStop(1, "#b4c6f7");
  g.fillStyle = grad;
  g.fillRect(0, 0, 1024, 512);

  // Soft studio softbox highlights for crisp metallic & glass reflections
  g.fillStyle = "rgba(255,255,255,0.95)";
  g.fillRect(80, 48, 300, 72);
  g.fillRect(600, 40, 320, 64);
  g.fillStyle = "rgba(220,230,255,0.85)";
  g.fillRect(420, 130, 180, 50);

  g.fillStyle = "#0e1222";
  g.fillRect(220, 270, 200, 110);
  g.fillRect(680, 260, 180, 120);
  return c;
}

function createRadarPedestalTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 512;
  const g = c.getContext("2d")!;

  const grad = g.createRadialGradient(256, 256, 18, 256, 256, 252);
  grad.addColorStop(0, "rgba(124, 152, 245, 0.42)");
  grad.addColorStop(0.42, "rgba(167, 150, 248, 0.24)");
  grad.addColorStop(0.78, "rgba(207, 224, 251, 0.12)");
  grad.addColorStop(1, "rgba(207, 224, 251, 0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 512, 512);

  // Precision concentric telemetry graduation ticks
  [132, 182, 228].forEach((r, idx) => {
    g.strokeStyle = idx === 1 ? "rgba(120, 146, 242, 0.36)" : "rgba(148, 163, 214, 0.25)";
    g.lineWidth = idx === 1 ? 2 : 1.25;
    g.beginPath();
    g.arc(256, 256, r, 0, Math.PI * 2);
    g.stroke();
  });

  g.strokeStyle = "rgba(116, 144, 242, 0.35)";
  g.lineWidth = 2;
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2;
    const inner = i % 3 === 0 ? 172 : 178;
    const outer = 186;
    g.beginPath();
    g.moveTo(256 + Math.cos(a) * inner, 256 + Math.sin(a) * inner);
    g.lineTo(256 + Math.cos(a) * outer, 256 + Math.sin(a) * outer);
    g.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createShieldCrestTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const g = c.getContext("2d")!;

  const grad = g.createLinearGradient(0, 0, 256, 256);
  grad.addColorStop(0, "#101629");
  grad.addColorStop(0.55, "#1f2a4d");
  grad.addColorStop(1, "#3b4988");
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 256);

  // Subtle hex grid lines
  g.strokeStyle = "rgba(141, 166, 244, 0.22)";
  g.lineWidth = 2;
  g.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 - Math.PI / 2;
    const x = 128 + Math.cos(a) * 96;
    const y = 128 + Math.sin(a) * 96;
    if (i === 0) g.moveTo(x, y);
    else g.lineTo(x, y);
  }
  g.closePath();
  g.stroke();

  // AgentProof Triad + Proof Checkmark
  g.strokeStyle = "#ffffff";
  g.lineWidth = 13;
  g.lineCap = "round";
  g.lineJoin = "round";
  g.beginPath();
  g.moveTo(128, 62);
  g.lineTo(78, 180);
  g.moveTo(128, 62);
  g.lineTo(178, 180);
  g.stroke();

  g.strokeStyle = "#93b4ff";
  g.lineWidth = 12;
  g.beginPath();
  g.moveTo(96, 138);
  g.lineTo(120, 162);
  g.lineTo(166, 118);
  g.stroke();

  [
    [128, 62, 14],
    [78, 180, 11],
    [178, 180, 11],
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

/**
 * Interactive AgentProof 3D Control Tower Prism:
 * - Sculpted multi-layer obsidian-titanium octahedron prism inside a frosted crystal governance lattice
 * - 3 precision counter-rotating gyroscopic telemetry rings
 * - 4 orbiting autonomous agent satellite nodes connected by animated verification pulses
 * - Rotating radar graduation pedestal & faceted hexagonal Sovereign Proof Emblem
 */
export function AgentCoreScene({ className = "" }: { className?: string }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [webglFallback, setWebglFallback] = useState(false);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
    } catch {
      setWebglFallback(true);
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.domElement.style.cssText = "width:100%;height:100%;display:block;cursor:grab;";
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100);
    camera.position.set(0, 1.35, 7.8);
    camera.lookAt(0, 0.22, 0);

    const envTex = new THREE.CanvasTexture(createStudioEnvCanvas());
    envTex.mapping = THREE.EquirectangularReflectionMapping;
    envTex.colorSpace = THREE.SRGBColorSpace;
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTarget = pmrem.fromEquirectangular(envTex);
    scene.environment = envTarget.texture;

    scene.add(new THREE.AmbientLight(0xf3f6ff, 1.4));
    const keyLight = new THREE.DirectionalLight(0xffffff, 2.2);
    keyLight.position.set(-4, 7, 6);
    scene.add(keyLight);

    const indigoRim = new THREE.DirectionalLight(0x8da6f4, 1.6);
    indigoRim.position.set(5, 2, -4);
    scene.add(indigoRim);

    const lavenderFill = new THREE.PointLight(0xa99af6, 2.4, 10);
    lavenderFill.position.set(0, -0.5, 2.4);
    scene.add(lavenderFill);

    const root = new THREE.Group();
    scene.add(root);

    // 1. Telemetry Pedestal Halo + Rotating Radar Tick Disc
    const pedestalTex = createRadarPedestalTexture();
    const pedestal = new THREE.Mesh(
      new THREE.PlaneGeometry(4.3, 4.3),
      new THREE.MeshBasicMaterial({ map: pedestalTex, transparent: true, depthWrite: false }),
    );
    pedestal.rotation.x = -Math.PI / 2;
    pedestal.position.y = -1.32;
    root.add(pedestal);

    const pedestalRim = new THREE.Mesh(
      new THREE.TorusGeometry(1.75, 0.018, 16, 96),
      new THREE.MeshStandardMaterial({
        color: 0xc2d0f7,
        metalness: 0.4,
        roughness: 0.25,
        transparent: true,
        opacity: 0.72,
      }),
    );
    pedestalRim.rotation.x = -Math.PI / 2;
    pedestalRim.position.y = -1.28;
    root.add(pedestalRim);

    // 2. Sculpted Multi-Tier Control Core (Faceted Obsidian Prism + Luminous Cobalt Heart + Glass Lattice)
    const coreGroup = new THREE.Group();
    coreGroup.position.y = 0.22;
    root.add(coreGroup);

    const obsidianPrismMat = new THREE.MeshPhysicalMaterial({
      color: 0x101423,
      metalness: 0.88,
      roughness: 0.14,
      clearcoat: 1,
      clearcoatRoughness: 0.06,
      envMapIntensity: 1.9,
      flatShading: true,
    });

    // Upper & lower faceted control prisms separated by an illuminated verification waist
    const mainPrism = new THREE.Mesh(new THREE.OctahedronGeometry(0.92, 0), obsidianPrismMat);
    mainPrism.scale.set(0.96, 1.12, 0.96);
    coreGroup.add(mainPrism);

    const prismWire = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.OctahedronGeometry(0.935, 0)),
      new THREE.LineBasicMaterial({ color: 0x9ab3ff, transparent: true, opacity: 0.75 }),
    );
    prismWire.scale.set(0.96, 1.12, 0.96);
    coreGroup.add(prismWire);

    // Equatorial cobalt-lavender energy ring hugging the prism
    const equatorHalo = new THREE.Mesh(
      new THREE.TorusGeometry(0.98, 0.022, 16, 96),
      new THREE.MeshStandardMaterial({
        color: 0x7c97f8,
        emissive: 0x4f46e5,
        emissiveIntensity: 0.65,
        metalness: 0.5,
        roughness: 0.18,
      }),
    );
    equatorHalo.rotation.x = Math.PI / 2;
    coreGroup.add(equatorHalo);

    // Outer frosted crystal dodecahedron governance shield
    const shieldCage = new THREE.Group();
    const shieldShell = new THREE.Mesh(
      new THREE.DodecahedronGeometry(1.36, 0),
      new THREE.MeshPhysicalMaterial({
        color: 0xeaf0ff,
        metalness: 0.05,
        roughness: 0.12,
        transmission: 0.68,
        thickness: 0.4,
        transparent: true,
        opacity: 0.34,
        ior: 1.38,
      }),
    );
    shieldCage.add(shieldShell);

    const shieldEdges = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.DodecahedronGeometry(1.375, 0)),
      new THREE.LineBasicMaterial({ color: 0x8da6f4, transparent: true, opacity: 0.48 }),
    );
    shieldCage.add(shieldEdges);
    coreGroup.add(shieldCage);

    // 3. Three Precision Gyroscopic Rings + 4 Agent Satellite Nodes
    interface SatelliteRef {
      node: THREE.Mesh;
      group: THREE.Group;
      radius: number;
      angleOffset: number;
      speed: number;
      beamLine: THREE.Line;
      pulseDot: THREE.Mesh;
      phaseOffset: number;
    }
    const satellites: SatelliteRef[] = [];

    const createOrbitRing = (
      radius: number,
      tube: number,
      colorHex: number,
      rot: [number, number, number],
      opacity = 0.72,
    ) => {
      const grp = new THREE.Group();
      grp.rotation.set(rot[0], rot[1], rot[2]);
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(radius, tube, 16, 128),
        new THREE.MeshStandardMaterial({
          color: colorHex,
          metalness: 0.55,
          roughness: 0.22,
          transparent: true,
          opacity,
        }),
      );
      grp.add(ring);
      coreGroup.add(grp);
      return grp;
    };

    const ring1 = createOrbitRing(1.74, 0.017, 0x8da6f4, [0.46, 0.24, 0.15], 0.78);
    const ring2 = createOrbitRing(1.98, 0.015, 0xa99af6, [-0.55, -0.35, 0.42], 0.65);
    const ring3 = createOrbitRing(2.2, 0.012, 0xbecdf9, [0.18, 0.65, -0.58], 0.5);

    const satSpecs: Array<{
      grp: THREE.Group;
      radius: number;
      angle: number;
      speed: number;
      color: number;
      phase: number;
    }> = [
      { grp: ring1, radius: 1.74, angle: 0.3, speed: 0.42, color: 0x1e293b, phase: 0.0 },
      { grp: ring1, radius: 1.74, angle: Math.PI + 0.3, speed: 0.42, color: 0x6366f1, phase: 0.35 },
      { grp: ring2, radius: 1.98, angle: 1.2, speed: -0.31, color: 0x3b82f6, phase: 0.65 },
      { grp: ring3, radius: 2.2, angle: 3.9, speed: 0.24, color: 0x7c3aed, phase: 0.9 },
    ];

    const satGeom = new THREE.OctahedronGeometry(0.125, 0);
    const pulseGeom = new THREE.SphereGeometry(0.045, 16, 16);

    for (const s of satSpecs) {
      const node = new THREE.Mesh(
        satGeom,
        new THREE.MeshPhysicalMaterial({
          color: s.color,
          metalness: 0.45,
          roughness: 0.16,
          clearcoat: 1,
          envMapIntensity: 1.7,
        }),
      );
      s.grp.add(node);

      const linePts = [new THREE.Vector3(0, 0, 0), new THREE.Vector3(s.radius, 0, 0)];
      const lineGeo = new THREE.BufferGeometry().setFromPoints(linePts);
      const beamLine = new THREE.Line(
        lineGeo,
        new THREE.LineBasicMaterial({ color: 0x8da6f4, transparent: true, opacity: 0.28 }),
      );
      coreGroup.add(beamLine);

      const pulseDot = new THREE.Mesh(
        pulseGeom,
        new THREE.MeshBasicMaterial({ color: 0x6366f1, transparent: true, opacity: 0.92 }),
      );
      coreGroup.add(pulseDot);

      satellites.push({
        node,
        group: s.grp,
        radius: s.radius,
        angleOffset: s.angle,
        speed: s.speed,
        beamLine,
        pulseDot,
        phaseOffset: s.phase,
      });
    }

    // 4. Faceted Floating Hexagonal Sovereign Proof Seal (top-right accent)
    const crestTex = createShieldCrestTexture();
    const crestGroup = new THREE.Group();
    crestGroup.position.set(1.22, 1.85, 0.3);
    root.add(crestGroup);

    const crestBody = new THREE.Mesh(
      new THREE.CylinderGeometry(0.36, 0.36, 0.08, 6),
      [
        new THREE.MeshStandardMaterial({ color: 0xc7d5fa, metalness: 0.65, roughness: 0.2 }),
        new THREE.MeshPhysicalMaterial({ map: crestTex, metalness: 0.2, roughness: 0.18, clearcoat: 1 }),
        new THREE.MeshPhysicalMaterial({ map: crestTex, metalness: 0.2, roughness: 0.18, clearcoat: 1 }),
      ],
    );
    crestBody.rotation.x = Math.PI / 2;
    crestGroup.add(crestBody);

    const crestHalo = new THREE.Mesh(
      new THREE.TorusGeometry(0.45, 0.012, 12, 48),
      new THREE.MeshStandardMaterial({ color: 0x8da6f4, metalness: 0.5, roughness: 0.25 }),
    );
    crestGroup.add(crestHalo);

    // Interactive pointer parallax + smooth hover boost
    let targetMouseX = 0;
    let targetMouseY = 0;
    let isHovered = false;
    let spinBoost = 1;

    const onPointerMove = (e: PointerEvent) => {
      const rect = host.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      targetMouseX = ((e.clientX - rect.left) / rect.width - 0.5) * 0.55;
      targetMouseY = ((e.clientY - rect.top) / rect.height - 0.5) * 0.34;
    };
    const onPointerEnter = () => {
      isHovered = true;
    };
    const onPointerLeave = () => {
      isHovered = false;
      targetMouseX = 0;
      targetMouseY = 0;
    };

    host.addEventListener("pointermove", onPointerMove);
    host.addEventListener("pointerenter", onPointerEnter);
    host.addEventListener("pointerleave", onPointerLeave);

    const resize = () => {
      const w = host.clientWidth || 440;
      const h = host.clientHeight || 440;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(host);
    resize();

    let raf = 0;
    const clock = new THREE.Clock();
    const tmpWorld = new THREE.Vector3();
    const tmpLocal = new THREE.Vector3();

    const animate = () => {
      raf = requestAnimationFrame(animate);
      const dt = Math.min(clock.getDelta(), 0.05);
      const t = clock.elapsedTime;

      spinBoost += ((isHovered ? 1.55 : 1.0) - spinBoost) * 0.06;

      // Floating vertical cadence
      coreGroup.position.y = 0.22 + Math.sin(t * 1.15) * 0.075;
      mainPrism.rotation.y += dt * 0.36 * spinBoost;
      prismWire.rotation.y = mainPrism.rotation.y;
      equatorHalo.rotation.z += dt * 0.5 * spinBoost;

      shieldCage.rotation.y -= dt * 0.18 * spinBoost;
      shieldCage.rotation.x = Math.sin(t * 0.45) * 0.12;

      pedestal.rotation.z += dt * 0.08;

      ring1.rotation.z += dt * 0.06;
      ring2.rotation.x += dt * 0.04;
      ring3.rotation.y -= dt * 0.05;

      // Update orbiting agent nodes + dynamic core-to-agent verification pulses
      for (const s of satellites) {
        const a = s.angleOffset + t * s.speed * spinBoost;
        s.node.position.set(Math.cos(a) * s.radius, Math.sin(a) * s.radius, 0);
        s.node.rotation.y += dt * 1.4;
        s.node.rotation.x += dt * 0.9;

        s.node.getWorldPosition(tmpWorld);
        coreGroup.worldToLocal(tmpLocal.copy(tmpWorld));

        const posAttr = s.beamLine.geometry.getAttribute("position") as THREE.BufferAttribute;
        posAttr.setXYZ(0, 0, 0, 0);
        posAttr.setXYZ(1, tmpLocal.x, tmpLocal.y, tmpLocal.z);
        posAttr.needsUpdate = true;

        const pulseProgress = (t * 0.65 * spinBoost + s.phaseOffset) % 1;
        s.pulseDot.position.lerpVectors(new THREE.Vector3(0, 0, 0), tmpLocal, pulseProgress);
      }

      crestGroup.position.y = 1.85 + Math.sin(t * 1.4 + 0.8) * 0.075;
      crestBody.rotation.z = Math.sin(t * 0.7) * 0.28;
      crestHalo.rotation.y = t * 0.65;

      root.rotation.y += (targetMouseX - root.rotation.y) * 0.055;
      root.rotation.x += (targetMouseY - root.rotation.x) * 0.055;

      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      host.removeEventListener("pointermove", onPointerMove);
      host.removeEventListener("pointerenter", onPointerEnter);
      host.removeEventListener("pointerleave", onPointerLeave);
      envTex.dispose();
      envTarget.dispose();
      pedestalTex.dispose();
      crestTex.dispose();
      pmrem.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === host) {
        host.removeChild(renderer.domElement);
      }
    };
  }, []);

  if (webglFallback) {
    return (
      <div className={`relative flex items-center justify-center ${className}`}>
        <div className="relative flex size-64 items-center justify-center rounded-full border border-[#8da6f4]/40 bg-gradient-to-br from-[#eef2ff] to-[#f8faff] shadow-sm">
          <div className="flex size-32 rotate-45 items-center justify-center rounded-2xl border border-[#8da6f4]/50 bg-[#101423] shadow-lg">
            <span className="-rotate-45 font-display text-sm font-semibold text-white">AgentProof</span>
          </div>
          <div className="absolute -bottom-3 rounded-full border bg-white/95 px-3 py-1 text-[11px] font-medium text-foreground shadow-xs">
            AgentProof 3D Governance Core
          </div>
        </div>
      </div>
    );
  }

  return <div ref={hostRef} className={`relative select-none ${className}`} aria-label="AgentProof 3D Governance Core" />;
}
