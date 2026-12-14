import { useEffect, useRef, useState } from "react";
import * as THREE from "three";

const CYBORG_COLOR_URL = "/assets/cyborg-color.webp";
const CYBORG_DEPTH_URL = "/assets/cyborg-depth.png";

/**
 * Interactive 3D Cyborg Hero Visual tuned to AgentProof's brand palette:
 * - Volumetric 3D depth-displacement relief shader with cool titanium grading
 * - Periwinkle (#8DA6F4) + Lavender (#A99AF6) Fresnel rim lighting & animated neural scan pulse
 * - Floating 3D background halo rings & ambient telemetry particles behind the cyborg silhouette
 * - Smooth cursor parallax, drag-to-tilt, and non-blocking scroll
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

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.domElement.style.cssText = "width:100%;height:100%;display:block;cursor:grab;touch-action:pan-y;";
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 50);
    camera.position.set(0, 0.04, 5.75);

    const heroGroup = new THREE.Group();
    scene.add(heroGroup);

    // Subtle 3D orbital governance rings behind the cyborg silhouette (AgentProof palette)
    const backArcA = new THREE.Mesh(
      new THREE.TorusGeometry(1.48, 0.012, 14, 112),
      new THREE.MeshBasicMaterial({ color: 0x8da6f4, transparent: true, opacity: 0.44 }),
    );
    backArcA.position.set(0.05, 0.08, -0.45);
    backArcA.rotation.set(0.45, -0.35, 0.28);
    heroGroup.add(backArcA);

    const backArcB = new THREE.Mesh(
      new THREE.TorusGeometry(1.72, 0.009, 14, 112),
      new THREE.MeshBasicMaterial({ color: 0xa99af6, transparent: true, opacity: 0.34 }),
    );
    backArcB.position.set(0.05, 0.08, -0.58);
    backArcB.rotation.set(-0.55, 0.3, -0.42);
    heroGroup.add(backArcB);

    // Floating ambient telemetry motes in brand periwinkle & lavender
    const moteCount = 28;
    const motePositions = new Float32Array(moteCount * 3);
    const moteSpeeds = new Float32Array(moteCount);
    for (let i = 0; i < moteCount; i++) {
      const ang = (i / moteCount) * Math.PI * 2 + (i % 3) * 0.4;
      const rad = 1.15 + (i % 5) * 0.24;
      motePositions[i * 3] = Math.cos(ang) * rad;
      motePositions[i * 3 + 1] = -1.6 + ((i * 0.37) % 3.2);
      motePositions[i * 3 + 2] = -0.35 - (i % 4) * 0.12;
      moteSpeeds[i] = 0.18 + (i % 4) * 0.07;
    }
    const moteGeo = new THREE.BufferGeometry();
    moteGeo.setAttribute("position", new THREE.BufferAttribute(motePositions, 3));
    const moteMat = new THREE.PointsMaterial({
      color: 0x7c97f8,
      size: 0.048,
      transparent: true,
      opacity: 0.65,
    });
    const motes = new THREE.Points(moteGeo, moteMat);
    heroGroup.add(motes);

    // Load Cyborg RGBA + Depth Map Textures
    const loader = new THREE.TextureLoader();
    const colorTex = loader.load(CYBORG_COLOR_URL);
    colorTex.colorSpace = THREE.SRGBColorSpace;
    colorTex.minFilter = THREE.LinearFilter;
    colorTex.magFilter = THREE.LinearFilter;

    const depthTex = loader.load(CYBORG_DEPTH_URL);
    depthTex.minFilter = THREE.LinearFilter;
    depthTex.magFilter = THREE.LinearFilter;

    const uniforms = {
      uColorMap: { value: colorTex },
      uDepthMap: { value: depthTex },
      uDepthScale: { value: 0.62 },
      uLightDir: { value: new THREE.Vector3(-0.45, 0.55, 0.75).normalize() },
      uRimIntensity: { value: 0.42 },
      uTime: { value: 0.0 },
      uParallax: { value: new THREE.Vector2(0, 0) },
      uHover: { value: 0.0 },
    };

    const vertexShader = `
      varying vec2 vUv;
      varying vec3 vViewPos;

      void main() {
        vUv = uv;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mvPosition.xyz;
        gl_Position = projectionMatrix * mvPosition;
      }
    `;

    const fragmentShader = `
      uniform sampler2D uColorMap;
      uniform sampler2D uDepthMap;
      uniform float uDepthScale;
      uniform vec3 uLightDir;
      uniform float uRimIntensity;
      uniform float uTime;
      uniform vec2 uParallax;
      uniform float uHover;
      varying vec2 vUv;
      varying vec3 vViewPos;

      void main() {
        float baseDepth = texture2D(uDepthMap, vUv).r;
        vec2 pUv = clamp(vUv + uParallax * (baseDepth * uDepthScale * 0.09), 0.001, 0.999);
        float d = texture2D(uDepthMap, pUv).r;

        vec4 texColor = texture2D(uColorMap, pUv);
        if (texColor.a < 0.03) discard;

        float eps = 0.008;
        float dL = texture2D(uDepthMap, pUv - vec2(eps, 0.0)).r;
        float dR = texture2D(uDepthMap, pUv + vec2(eps, 0.0)).r;
        float dD = texture2D(uDepthMap, pUv - vec2(0.0, eps)).r;
        float dU = texture2D(uDepthMap, pUv + vec2(0.0, eps)).r;

        vec3 n = normalize(vec3((dL - dR) * uDepthScale * 9.5, (dD - dU) * uDepthScale * 9.5, 1.0));
        vec3 lightDir = normalize(uLightDir);
        vec3 viewDir = normalize(vViewPos);

        float diff = max(dot(n, lightDir), 0.0);
        vec3 halfVec = normalize(lightDir + viewDir);
        float spec = pow(max(dot(n, halfVec), 0.0), 44.0);
        float fresnel = pow(1.0 - max(dot(n, viewDir), 0.0), 2.6);

        // Brand-aligned cool titanium-indigo color grade (harmonizes with #8DA6F4 / #A99AF6)
        vec3 cooled = texColor.rgb * vec3(0.91, 0.94, 1.04);

        // Animated neural scan wave sweeping gently across armor/visor contours
        float scanPos = fract(uTime * 0.22);
        float scanBand = exp(-pow((pUv.y - (1.0 - scanPos)) * 9.5, 2.0));
        float pulse = 0.5 + 0.5 * sin(uTime * 2.1);

        // Dual-brand rim accent: periwinkle blue (#8DA6F4) + lavender (#A99AF6)
        vec3 brandRim = mix(vec3(0.553, 0.651, 0.957), vec3(0.663, 0.604, 0.965), clamp(pUv.x + 0.15 * sin(uTime), 0.0, 1.0));
        float rimStrength = uRimIntensity * (1.0 + 0.35 * uHover + 0.18 * pulse);

        vec3 litColor = cooled * (0.90 + 0.16 * diff)
                      + vec3(0.86, 0.91, 1.0) * spec * 0.18 * d
                      + brandRim * fresnel * rimStrength * (0.45 + 0.55 * d)
                      + brandRim * scanBand * 0.14 * (0.35 + 0.65 * d);

        float bottomFade = smoothstep(0.0, 0.085, vUv.y);
        gl_FragColor = vec4(litColor, texColor.a * bottomFade);
      }
    `;

    const robotMat = new THREE.ShaderMaterial({
      uniforms,
      vertexShader,
      fragmentShader,
      transparent: true,
      depthWrite: true,
      side: THREE.DoubleSide,
    });

    const robotGeo = new THREE.PlaneGeometry(2.78, 3.7, 16, 16);
    const robotMesh = new THREE.Mesh(robotGeo, robotMat);
    robotMesh.position.set(0, -0.06, 0);
    heroGroup.add(robotMesh);

    // Interactive cursor parallax + drag-to-tilt
    let isDragging = false;
    let prevX = 0;
    let prevY = 0;
    let dragRotY = 0;
    let dragRotX = 0;
    let targetDragRotY = 0;
    let targetDragRotX = 0;
    let pointerNX = 0;
    let pointerNY = 0;
    let isHovered = false;

    const onPointerDown = (e: PointerEvent) => {
      isDragging = true;
      prevX = e.clientX;
      prevY = e.clientY;
      renderer.domElement.style.cursor = "grabbing";
    };

    const onPointerMove = (e: PointerEvent) => {
      const rect = host.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      pointerNX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNY = ((e.clientY - rect.top) / rect.height) * 2 - 1;

      if (!isDragging) return;
      const dx = e.clientX - prevX;
      const dy = e.clientY - prevY;
      prevX = e.clientX;
      prevY = e.clientY;

      targetDragRotY = Math.max(-0.32, Math.min(0.32, targetDragRotY + dx * 0.004));
      targetDragRotX = Math.max(-0.2, Math.min(0.2, targetDragRotX + dy * 0.004));
    };

    const onPointerUp = () => {
      isDragging = false;
      renderer.domElement.style.cursor = "grab";
    };

    const onPointerEnter = () => {
      isHovered = true;
    };
    const onPointerLeave = () => {
      isHovered = false;
      isDragging = false;
      pointerNX = 0;
      pointerNY = 0;
      targetDragRotX = 0;
      targetDragRotY = 0;
      renderer.domElement.style.cursor = "grab";
    };

    host.addEventListener("pointerdown", onPointerDown);
    host.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    host.addEventListener("pointerenter", onPointerEnter);
    host.addEventListener("pointerleave", onPointerLeave);

    const resize = () => {
      const w = host.clientWidth || 440;
      const h = host.clientHeight || 480;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    };
    const ro = new ResizeObserver(resize);
    ro.observe(host);
    resize();

    let raf = 0;
    const clock = new THREE.Clock();
    const animate = () => {
      raf = requestAnimationFrame(animate);
      const dt = Math.min(clock.getDelta(), 0.05);
      const t = clock.elapsedTime;
      uniforms.uTime.value = t;
      uniforms.uHover.value += ((isHovered ? 1 : 0) - uniforms.uHover.value) * 0.06;

      dragRotY += (targetDragRotY - dragRotY) * 0.08;
      dragRotX += (targetDragRotX - dragRotX) * 0.08;

      const px = pointerNX * 0.17;
      const py = pointerNY * 0.1;

      heroGroup.rotation.y = dragRotY + px + Math.sin(t * 0.7) * 0.035;
      heroGroup.rotation.x = dragRotX + py + Math.cos(t * 0.85) * 0.02;
      heroGroup.position.y = Math.sin(t * 1.2) * 0.04;

      uniforms.uParallax.value.set(dragRotY + px, -(dragRotX + py));
      uniforms.uLightDir.value.set(-0.45 + pointerNX * 0.4, 0.55 - pointerNY * 0.3, 0.75).normalize();

      backArcA.rotation.z += dt * 0.14;
      backArcB.rotation.z -= dt * 0.11;

      const attr = moteGeo.getAttribute("position") as THREE.BufferAttribute;
      for (let i = 0; i < moteCount; i++) {
        let y = attr.getY(i) + dt * moteSpeeds[i];
        if (y > 1.75) y = -1.65;
        attr.setY(i, y);
      }
      attr.needsUpdate = true;

      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      host.removeEventListener("pointerdown", onPointerDown);
      host.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      host.removeEventListener("pointerenter", onPointerEnter);
      host.removeEventListener("pointerleave", onPointerLeave);
      colorTex.dispose();
      depthTex.dispose();
      robotGeo.dispose();
      robotMat.dispose();
      moteGeo.dispose();
      moteMat.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === host) {
        host.removeChild(renderer.domElement);
      }
    };
  }, []);

  if (webglFallback) {
    return (
      <div className={`relative flex items-center justify-center ${className}`}>
        <img
          src={CYBORG_COLOR_URL}
          alt="AgentProof 3D Cyborg Guardian"
          className="h-full w-auto object-contain drop-shadow-[0_18px_38px_rgba(141,166,244,0.35)]"
        />
      </div>
    );
  }

  return <div ref={hostRef} className={`relative select-none ${className}`} aria-label="AgentProof 3D Cyborg Hero Visual" />;
}
