import { useEffect, useRef, useState } from "react";
import * as THREE from "three";

function createStudioEnvCanvas(): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = 1024;
  c.height = 512;
  const g = c.getContext("2d")!;

  const grad = g.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0, "#ffffff");
  grad.addColorStop(0.24, "#e6eeff");
  grad.addColorStop(0.47, "#9bb3f9");
  grad.addColorStop(0.53, "#0d1220");
  grad.addColorStop(0.76, "#dfd8ff");
  grad.addColorStop(1, "#a9bff6");
  g.fillStyle = grad;
  g.fillRect(0, 0, 1024, 512);

  // Studio softboxes for clean liquid-chrome and glass reflections
  g.fillStyle = "rgba(255,255,255,0.98)";
  g.fillRect(60, 36, 340, 82);
  g.fillRect(580, 44, 340, 72);
  g.fillStyle = "rgba(224,234,255,0.9)";
  g.fillRect(390, 138, 240, 44);

  g.fillStyle = "#080b16";
  g.fillRect(190, 275, 220, 115);
  g.fillRect(660, 270, 210, 120);
  return c;
}

function createSoftHaloTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 512;
  const g = c.getContext("2d")!;

  const grad = g.createRadialGradient(256, 256, 16, 256, 256, 248);
  grad.addColorStop(0, "rgba(128, 154, 245, 0.38)");
  grad.addColorStop(0.38, "rgba(167, 150, 248, 0.22)");
  grad.addColorStop(0.72, "rgba(207, 224, 251, 0.10)");
  grad.addColorStop(1, "rgba(207, 224, 251, 0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 512, 512);

  g.strokeStyle = "rgba(128, 154, 245, 0.24)";
  g.lineWidth = 1.5;
  g.beginPath();
  g.arc(256, 256, 166, 0, Math.PI * 2);
  g.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Refined AgentProof 3D Sovereign Control Gimbal & Multi-Agent Neural Core:
 * - Sculpted high-gloss obsidian-titanium dual nucleus with luminous sapphire core seam
 * - Precision multi-axis interlocking metallic & frosted-sapphire gimbal rings
 * - 4 orbiting multi-agent satellites with live animated telemetry signal pulses
 * - Clean studio reflections & grounding aura (no floating 2D badge/logo clutter)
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
    renderer.toneMappingExposure = 1.12;
    renderer.domElement.style.cssText = "width:100%;height:100%;display:block;cursor:grab;";
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 100);
    camera.position.set(0, 1.15, 7.6);
    camera.lookAt(0, 0.08, 0);

    const envTex = new THREE.CanvasTexture(createStudioEnvCanvas());
    envTex.mapping = THREE.EquirectangularReflectionMapping;
    envTex.colorSpace = THREE.SRGBColorSpace;
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTarget = pmrem.fromEquirectangular(envTex);
    scene.environment = envTarget.texture;

    scene.add(new THREE.AmbientLight(0xf5f8ff, 1.55));
    const keyLight = new THREE.DirectionalLight(0xffffff, 2.3);
    keyLight.position.set(-4.5, 7.5, 6);
    scene.add(keyLight);

    const periwinkleRim = new THREE.DirectionalLight(0x8da6f4, 1.85);
    periwinkleRim.position.set(5.5, 2.5, -4);
    scene.add(periwinkleRim);

    const violetUnder = new THREE.PointLight(0xa99af6, 2.2, 11);
    violetUnder.position.set(0, -0.9, 2.5);
    scene.add(violetUnder);

    const root = new THREE.Group();
    scene.add(root);

    // 1. Clean Studio Aura Pedestal
    const haloTex = createSoftHaloTexture();
    const pedestal = new THREE.Mesh(
      new THREE.PlaneGeometry(4.4, 4.4),
      new THREE.MeshBasicMaterial({ map: haloTex, transparent: true, depthWrite: false }),
    );
    pedestal.rotation.x = -Math.PI / 2;
    pedestal.position.y = -1.52;
    root.add(pedestal);

    const baseRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.72, 0.015, 16, 128),
      new THREE.MeshStandardMaterial({
        color: 0xbccbf8,
        metalness: 0.45,
        roughness: 0.24,
        transparent: true,
        opacity: 0.65,
      }),
    );
    baseRing.rotation.x = -Math.PI / 2;
    baseRing.position.y = -1.48;
    root.add(baseRing);

    // 2. Central Sculptural Core: Sculpted Glass-Chrome TorusKnot + Obsidian Diamond Heart
    const coreGroup = new THREE.Group();
    coreGroup.position.y = 0.1;
    root.add(coreGroup);

    const darkChromeMat = new THREE.MeshPhysicalMaterial({
      color: 0x0f1322,
      metalness: 0.94,
      roughness: 0.08,
      clearcoat: 1,
      clearcoatRoughness: 0.03,
      envMapIntensity: 2.1,
    });

    const jewelMat = new THREE.MeshPhysicalMaterial({
      color: 0x6f8bf6,
      emissive: 0x3b4fe4,
      emissiveIntensity: 0.55,
      metalness: 0.25,
      roughness: 0.08,
      clearcoat: 1,
      envMapIntensity: 1.8,
    });

    // Inner obsidian diamond-cut sphere + glowing sapphire latitude band
    const innerSphere = new THREE.Mesh(new THREE.SphereGeometry(0.62, 64, 64), darkChromeMat);
    coreGroup.add(innerSphere);

    const innerBand = new THREE.Mesh(new THREE.TorusGeometry(0.64, 0.028, 24, 96), jewelMat);
    innerBand.rotation.x = Math.PI / 2;
    coreGroup.add(innerBand);

    // Interlocking sculpted metallic-glass continuous weave surrounding core
    const neuralKnot = new THREE.Mesh(
      new THREE.TorusKnotGeometry(0.88, 0.075, 220, 32, 2, 3),
      new THREE.MeshPhysicalMaterial({
        color: 0xdbe5ff,
        metalness: 0.65,
        roughness: 0.14,
        clearcoat: 1,
        clearcoatRoughness: 0.05,
        envMapIntensity: 1.85,
      }),
    );
    coreGroup.add(neuralKnot);

    // 3. Precision Three-Axis Architectural Gimbal Rings
    const gimbalMatA = new THREE.MeshPhysicalMaterial({
      color: 0x8da6f4,
      metalness: 0.55,
      roughness: 0.18,
      clearcoat: 0.9,
      transparent: true,
      opacity: 0.84,
    });
    const gimbalMatB = new THREE.MeshPhysicalMaterial({
      color: 0xa99af6,
      metalness: 0.52,
      roughness: 0.2,
      clearcoat: 0.9,
      transparent: true,
      opacity: 0.72,
    });
    const gimbalMatC = new THREE.MeshStandardMaterial({
      color: 0xc8d5fb,
      metalness: 0.48,
      roughness: 0.22,
      transparent: true,
      opacity: 0.58,
    });

    const makeGimbalRing = (radius: number, tube: number, mat: THREE.Material, rot: [number, number, number]) => {
      const grp = new THREE.Group();
      grp.rotation.set(rot[0], rot[1], rot[2]);
      const torus = new THREE.Mesh(new THREE.TorusGeometry(radius, tube, 20, 144), mat);
      grp.add(torus);
      coreGroup.add(grp);
      return grp;
    };

    const ringA = makeGimbalRing(1.52, 0.022, gimbalMatA, [0.48, 0.22, 0.12]);
    const ringB = makeGimbalRing(1.78, 0.017, gimbalMatB, [-0.54, -0.34, 0.4]);
    const ringC = makeGimbalRing(2.04, 0.013, gimbalMatC, [0.22, 0.64, -0.52]);

    // 4. Orbiting Agent Satellites + Illuminated Telemetry Pulse Beams
    interface SatRef {
      group: THREE.Group;
      satWrap: THREE.Group;
      radius: number;
      angleOffset: number;
      speed: number;
      beamLine: THREE.Line;
      pulseDot: THREE.Mesh;
      phaseOffset: number;
    }
    const satellites: SatRef[] = [];

    const satConfigs: Array<{
      grp: THREE.Group;
      radius: number;
      angle: number;
      speed: number;
      coreCol: number;
      ringCol: number;
      phase: number;
    }> = [
      { grp: ringA, radius: 1.52, angle: 0.25, speed: 0.42, coreCol: 0x111728, ringCol: 0x8da6f4, phase: 0.0 },
      { grp: ringA, radius: 1.52, angle: Math.PI + 0.25, speed: 0.42, coreCol: 0x4f46e5, ringCol: 0xdbeafe, phase: 0.35 },
      { grp: ringB, radius: 1.78, angle: 1.4, speed: -0.32, coreCol: 0x3b82f6, ringCol: 0xc7d2fe, phase: 0.65 },
      { grp: ringC, radius: 2.04, angle: 4.1, speed: 0.24, coreCol: 0x7c3aed, ringCol: 0xe0e7ff, phase: 0.88 },
    ];

    const satCoreGeom = new THREE.SphereGeometry(0.11, 32, 32);
    const satHaloGeom = new THREE.TorusGeometry(0.175, 0.012, 12, 48);
    const pulseGeom = new THREE.SphereGeometry(0.038, 16, 16);

    for (const cfg of satConfigs) {
      const satWrap = new THREE.Group();

      const orb = new THREE.Mesh(
        satCoreGeom,
        new THREE.MeshPhysicalMaterial({
          color: cfg.coreCol,
          metalness: 0.6,
          roughness: 0.14,
          clearcoat: 1,
          envMapIntensity: 1.9,
        }),
      );
      satWrap.add(orb);

      const satHalo = new THREE.Mesh(
        satHaloGeom,
        new THREE.MeshStandardMaterial({
          color: cfg.ringCol,
          metalness: 0.5,
          roughness: 0.2,
          transparent: true,
          opacity: 0.85,
        }),
      );
      satHalo.rotation.x = Math.PI / 3;
      satWrap.add(satHalo);

      cfg.grp.add(satWrap);

      const lineGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(cfg.radius, 0, 0),
      ]);
      const beamLine = new THREE.Line(
        lineGeo,
        new THREE.LineBasicMaterial({ color: 0x8da6f4, transparent: true, opacity: 0.24 }),
      );
      coreGroup.add(beamLine);

      const pulseDot = new THREE.Mesh(
        pulseGeom,
        new THREE.MeshBasicMaterial({ color: 0x6366f1, transparent: true, opacity: 0.9 }),
      );
      coreGroup.add(pulseDot);

      satellites.push({
        group: cfg.grp,
        satWrap,
        radius: cfg.radius,
        angleOffset: cfg.angle,
        speed: cfg.speed,
        beamLine,
        pulseDot,
        phaseOffset: cfg.phase,
      });
    }

    // Interactive pointer parallax + smooth hover boost
    let targetMouseX = 0;
    let targetMouseY = 0;
    let isHovered = false;
    let spinBoost = 1;

    const onPointerMove = (e: PointerEvent) => {
      const rect = host.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      targetMouseX = ((e.clientX - rect.left) / rect.width - 0.5) * 0.58;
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
    const zeroVec = new THREE.Vector3(0, 0, 0);

    const animate = () => {
      raf = requestAnimationFrame(animate);
      const dt = Math.min(clock.getDelta(), 0.05);
      const t = clock.elapsedTime;

      spinBoost += ((isHovered ? 1.65 : 1.0) - spinBoost) * 0.06;

      coreGroup.position.y = 0.1 + Math.sin(t * 1.15) * 0.075;
      neuralKnot.rotation.y += dt * 0.28 * spinBoost;
      neuralKnot.rotation.x += dt * 0.14 * spinBoost;
      innerSphere.rotation.y -= dt * 0.35 * spinBoost;
      innerBand.rotation.z += dt * 0.55 * spinBoost;

      ringA.rotation.z += dt * 0.07 * spinBoost;
      ringB.rotation.x += dt * 0.05 * spinBoost;
      ringC.rotation.y -= dt * 0.06 * spinBoost;

      for (const s of satellites) {
        const a = s.angleOffset + t * s.speed * spinBoost;
        s.satWrap.position.set(Math.cos(a) * s.radius, Math.sin(a) * s.radius, 0);
        s.satWrap.rotation.y += dt * 1.3;
        s.satWrap.rotation.z += dt * 0.8;

        s.satWrap.getWorldPosition(tmpWorld);
        coreGroup.worldToLocal(tmpLocal.copy(tmpWorld));

        const posAttr = s.beamLine.geometry.getAttribute("position") as THREE.BufferAttribute;
        posAttr.setXYZ(0, 0, 0, 0);
        posAttr.setXYZ(1, tmpLocal.x, tmpLocal.y, tmpLocal.z);
        posAttr.needsUpdate = true;

        const progress = (t * 0.68 * spinBoost + s.phaseOffset) % 1;
        s.pulseDot.position.lerpVectors(zeroVec, tmpLocal, progress);
      }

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
      haloTex.dispose();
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
          <div className="size-24 rounded-full border border-[#8da6f4]/50 bg-[#0f1322] shadow-lg" />
        </div>
      </div>
    );
  }

  return <div ref={hostRef} className={`relative select-none ${className}`} aria-label="AgentProof 3D Control Core" />;
}
