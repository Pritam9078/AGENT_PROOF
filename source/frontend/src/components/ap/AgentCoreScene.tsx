import { useEffect, useRef, useState } from "react";
import {
  Clock,
  DoubleSide,
  Group,
  LinearFilter,
  Mesh,
  PerspectiveCamera,
  PlaneGeometry,
  SRGBColorSpace,
  Scene,
  ShaderMaterial,
  TextureLoader,
  Vector2,
  Vector3,
  WebGLRenderer,
} from "three";

const CYBORG_COLOR_URL = "/assets/cyborg-color.webp";
const CYBORG_DEPTH_URL = "/assets/cyborg-depth.png";

/**
 * Dedicated AgentProof 3D Cyborg Hero Visual:
 * - Clean, standalone volumetric 3D relief cyborg (no orbital rings or clutter)
 * - Monochrome obsidian-black & titanium-white contrast tuned with subtle
 *   AgentProof periwinkle (#8DA6F4) + lavender (#A99AF6) studio rim & specular accents
 * - Smooth breathing cadence, subtle armor scan shimmer, cursor parallax & drag-to-tilt
 */
export function AgentCoreScene({ className = "" }: { className?: string }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [webglFallback, setWebglFallback] = useState(false);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    let renderer: WebGLRenderer;
    try {
      renderer = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
    } catch {
      setWebglFallback(true);
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = SRGBColorSpace;
    renderer.domElement.style.cssText = "width:100%;height:100%;display:block;cursor:grab;touch-action:pan-y;";
    host.appendChild(renderer.domElement);

    const scene = new Scene();
    const camera = new PerspectiveCamera(34, 1, 0.1, 50);
    camera.position.set(0, 0.0, 4.55);

    const heroGroup = new Group();
    scene.add(heroGroup);

    const loader = new TextureLoader();
    const colorTex = loader.load(CYBORG_COLOR_URL);
    colorTex.colorSpace = SRGBColorSpace;
    colorTex.minFilter = LinearFilter;
    colorTex.magFilter = LinearFilter;

    const depthTex = loader.load(CYBORG_DEPTH_URL);
    depthTex.minFilter = LinearFilter;
    depthTex.magFilter = LinearFilter;

    const uniforms = {
      uColorMap: { value: colorTex },
      uDepthMap: { value: depthTex },
      uDepthScale: { value: 0.64 },
      uLightDir: { value: new Vector3(-0.48, 0.58, 0.72).normalize() },
      uRimIntensity: { value: 0.46 },
      uTime: { value: 0.0 },
      uParallax: { value: new Vector2(0, 0) },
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
        vec2 pUv = clamp(vUv + uParallax * (baseDepth * uDepthScale * 0.088), 0.001, 0.999);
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
        float spec = pow(max(dot(n, halfVec), 0.0), 48.0);
        float fresnel = pow(1.0 - max(dot(n, viewDir), 0.0), 2.5);

        // Crisp Black & White monochrome grade (eliminates muddy warm/peach hues)
        // blended subtly with cool AgentProof titanium-white highlights
        float lum = dot(texColor.rgb, vec3(0.299, 0.587, 0.114));
        float contrasted = smoothstep(0.05, 0.94, lum);
        vec3 monochrome = mix(vec3(0.04, 0.05, 0.09), vec3(0.97, 0.98, 1.0), contrasted);
        // Preserve tiny touch of original detail while staying strictly B&W + brand cool
        vec3 baseTone = mix(monochrome, texColor.rgb * vec3(0.92, 0.95, 1.04), 0.28);

        // Animated brand telemetry shimmer across visor & hydraulic ridges
        float scanPos = fract(uTime * 0.20);
        float scanBand = exp(-pow((pUv.y - (1.0 - scanPos)) * 10.0, 2.0));
        float pulse = 0.5 + 0.5 * sin(uTime * 2.0);

        // Brand Accent Gradient: Periwinkle (#8DA6F4) + Lavender (#A99AF6)
        vec3 periwinkle = vec3(0.553, 0.651, 0.957);
        vec3 lavender = vec3(0.663, 0.604, 0.965);
        vec3 brandRim = mix(periwinkle, lavender, clamp(1.0 - pUv.y + 0.12 * sin(uTime * 0.8), 0.0, 1.0));
        float rimStrength = uRimIntensity * (1.0 + 0.35 * uHover + 0.16 * pulse);

        vec3 litColor = baseTone * (0.90 + 0.18 * diff)
                      + mix(vec3(1.0), periwinkle, 0.25) * spec * 0.24 * d
                      + brandRim * fresnel * rimStrength * (0.42 + 0.58 * d)
                      + brandRim * scanBand * 0.12 * (0.35 + 0.65 * d);

        float bottomFade = smoothstep(0.0, 0.075, vUv.y);
        gl_FragColor = vec4(litColor, texColor.a * bottomFade);
      }
    `;

    const robotMat = new ShaderMaterial({
      uniforms,
      vertexShader,
      fragmentShader,
      transparent: true,
      depthWrite: true,
      side: DoubleSide,
    });

    // Dedicated large 3:4 sculptural plane positioned slightly right and upper inside the Hero panel
    const robotGeo = new PlaneGeometry(2.85, 3.8, 16, 16);
    const robotMesh = new Mesh(robotGeo, robotMat);
    robotMesh.position.set(0.18, 0.14, 0);
    heroGroup.add(robotMesh);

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

      targetDragRotY = Math.max(-0.28, Math.min(0.28, targetDragRotY + dx * 0.004));
      targetDragRotX = Math.max(-0.18, Math.min(0.18, targetDragRotX + dy * 0.004));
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
      const w = host.clientWidth || 480;
      const h = host.clientHeight || 560;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    };
    const ro = new ResizeObserver(resize);
    ro.observe(host);
    resize();

    let raf = 0;
    const clock = new Clock();
    const animate = () => {
      raf = requestAnimationFrame(animate);
      const t = clock.getElapsedTime();
      uniforms.uTime.value = t;
      uniforms.uHover.value += ((isHovered ? 1 : 0) - uniforms.uHover.value) * 0.06;

      dragRotY += (targetDragRotY - dragRotY) * 0.08;
      dragRotX += (targetDragRotX - dragRotX) * 0.08;

      const px = pointerNX * 0.16;
      const py = pointerNY * 0.09;

      heroGroup.rotation.y = dragRotY + px + Math.sin(t * 0.72) * 0.032;
      heroGroup.rotation.x = dragRotX + py + Math.cos(t * 0.85) * 0.018;
      heroGroup.position.y = Math.sin(t * 1.15) * 0.038;

      uniforms.uParallax.value.set(dragRotY + px, -(dragRotX + py));
      uniforms.uLightDir.value.set(-0.48 + pointerNX * 0.4, 0.58 - pointerNY * 0.3, 0.72).normalize();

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
          className="h-full w-auto object-contain grayscale contrast-110 drop-shadow-[0_20px_42px_rgba(141,166,244,0.32)]"
        />
      </div>
    );
  }

  return (
    <div
      ref={hostRef}
      role="img"
      className={`relative select-none ${className}`}
      aria-label="AgentProof 3D Cyborg Hero Visual"
    />
  );
}
