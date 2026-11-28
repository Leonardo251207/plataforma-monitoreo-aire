import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { ELEVATION_COLOR_STOPS } from "../lib/colors";
import { buildTerrainGeometryData } from "../lib/terrain";
import type { Malla3DResponse, TerrainBounds } from "../types";
import "./terrain3d.css";

export interface Terrain3DProps {
  malla: Malla3DResponse | null;
  exageracion: number;
  wireframe: boolean;
  resetSignal: number;
  isLoading?: boolean;
  className?: string;
}

interface SceneResources {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  controls: OrbitControls;
  dirLight: THREE.DirectionalLight;
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> | null;
  bounds: TerrainBounds | null;
}

function fitCameraToBounds(
  camera: THREE.PerspectiveCamera,
  controls: OrbitControls,
  dirLight: THREE.DirectionalLight,
  bounds: TerrainBounds,
): void {
  const span = Math.max(bounds.width, bounds.depth, 50);
  const radius = Math.max(bounds.radius, 25);
  const distance = span * 1.15;

  camera.near = Math.max(1, Math.min(10, radius * 0.001));
  camera.far = Math.max(100_000, radius * 20);
  camera.position.set(distance * 0.65, distance * 0.62, distance * 0.82);
  camera.lookAt(0, 0, 0);
  camera.updateProjectionMatrix();

  controls.target.set(0, 0, 0);
  controls.minDistance = Math.max(10, radius * 0.15);
  controls.maxDistance = Math.max(2000, radius * 6);
  controls.update();

  // Luz direccional desde el noroeste (-X oeste, +Y arriba, -Z norte)
  dirLight.position.set(-span * 0.9, span * 1.15, -span * 0.75);
}

export function Terrain3D({
  malla,
  exageracion,
  wireframe,
  resetSignal,
  isLoading = false,
  className,
}: Terrain3DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const resourcesRef = useRef<SceneResources | null>(null);
  const exageracionRef = useRef(exageracion);
  const wireframeRef = useRef(wireframe);

  exageracionRef.current = exageracion;
  wireframeRef.current = wireframe;

  const legendGradient = useMemo(() => {
    const parts = ELEVATION_COLOR_STOPS.map(
      (stop) => `${stop.hex} ${Math.round(stop.t * 100)}%`,
    );
    return `linear-gradient(to top, ${parts.join(", ")})`;
  }, []);

  // Inicializar escena, cámara, luces, OrbitControls y loop de animación
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const width = Math.max(container.clientWidth, 1);
    const height = Math.max(container.clientHeight, 1);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#0b1120");

    const camera = new THREE.PerspectiveCamera(50, width / height, 1, 100_000);
    camera.position.set(20_000, 18_000, 24_000);
    camera.lookAt(0, 0, 0);

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: "high-performance",
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    container.appendChild(renderer.domElement);

    const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 0.85);
    scene.add(hemiLight);

    const dirLight = new THREE.DirectionalLight(0xffffff, 1.35);
    dirLight.position.set(-25_000, 32_000, -20_000);
    scene.add(dirLight);

    const ambientLight = new THREE.AmbientLight(0x94a3b8, 0.25);
    scene.add(ambientLight);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.05;
    controls.maxPolarAngle = Math.PI / 2 - 0.05;
    controls.screenSpacePanning = true;
    controls.minDistance = 50;
    controls.maxDistance = 80_000;

    resourcesRef.current = {
      scene,
      camera,
      renderer,
      controls,
      dirLight,
      mesh: null,
      bounds: null,
    };

    const handleResize = () => {
      const nextWidth = Math.max(container.clientWidth, 1);
      const nextHeight = Math.max(container.clientHeight, 1);
      camera.aspect = nextWidth / nextHeight;
      camera.updateProjectionMatrix();
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      renderer.setSize(nextWidth, nextHeight);
    };

    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(container);
    window.addEventListener("resize", handleResize);

    let frameId = 0;
    const animate = () => {
      frameId = window.requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      window.cancelAnimationFrame(frameId);
      resizeObserver.disconnect();
      window.removeEventListener("resize", handleResize);
      controls.dispose();

      const res = resourcesRef.current;
      if (res?.mesh) {
        scene.remove(res.mesh);
        res.mesh.geometry.dispose();
        res.mesh.material.dispose();
      }
      renderer.dispose();
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
      resourcesRef.current = null;
    };
  }, []);

  // Reconstruir malla cuando cambia el DEM cargado
  useEffect(() => {
    const res = resourcesRef.current;
    if (!res) return;

    if (res.mesh) {
      res.scene.remove(res.mesh);
      res.mesh.geometry.dispose();
      res.mesh.material.dispose();
      res.mesh = null;
      res.bounds = null;
    }

    if (!malla || malla.vertices.length < 9 || malla.indices.length < 3) {
      return;
    }

    const data = buildTerrainGeometryData(malla);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
      "position",
      new THREE.BufferAttribute(data.positions, 3),
    );
    geometry.setAttribute("color", new THREE.BufferAttribute(data.colors, 3));
    geometry.setIndex(new THREE.BufferAttribute(data.indices, 1));
    geometry.computeVertexNormals();

    const material = new THREE.MeshStandardMaterial({
      vertexColors: !wireframeRef.current,
      color: wireframeRef.current ? "#e2e8f0" : "#ffffff",
      roughness: 0.9,
      metalness: 0.05,
      side: THREE.DoubleSide,
      wireframe: wireframeRef.current,
    });

    const mesh = new THREE.Mesh(geometry, material);
    mesh.scale.y = exageracionRef.current;
    res.scene.add(mesh);
    res.mesh = mesh;
    res.bounds = data.bounds;

    fitCameraToBounds(res.camera, res.controls, res.dirLight, data.bounds);
  }, [malla]);

  // Actualizar exageración vertical sin reconstruir la geometría
  useEffect(() => {
    const mesh = resourcesRef.current?.mesh;
    if (mesh) {
      mesh.scale.y = exageracion;
    }
  }, [exageracion]);

  // Actualizar modo wireframe sin reconstruir la geometría
  useEffect(() => {
    const mesh = resourcesRef.current?.mesh;
    if (!mesh) return;
    mesh.material.wireframe = wireframe;
    // En wireframe usamos líneas claras; en sólido, colores por elevación.
    mesh.material.vertexColors = !wireframe;
    mesh.material.color.set(wireframe ? "#e2e8f0" : "#ffffff");
    mesh.material.needsUpdate = true;
  }, [wireframe]);

  // Reset de cámara
  useEffect(() => {
    if (resetSignal === 0) return;
    const res = resourcesRef.current;
    if (!res || !res.bounds) return;
    fitCameraToBounds(res.camera, res.controls, res.dirLight, res.bounds);
  }, [resetSignal]);

  const elevMid = malla
    ? (malla.elevacionMin + malla.elevacionMax) / 2
    : null;

  return (
    <div className={`terrain-canvas-shell ${className ?? ""}`}>
      <div
        ref={containerRef}
        className="terrain-canvas"
        aria-label="Visor 3D del terreno"
      />

      {!malla && !isLoading && (
        <div className="terrain-empty-overlay">
          <div className="terrain-empty-card">
            <span className="terrain-empty-badge">Visor Topográfico 3D</span>
            <h2>Carga un Modelo Digital de Elevación</h2>
            <p>
              Pulsa <strong>DEM de ejemplo</strong> para visualizar el Valle de
              México (120×120) o sube tu propio archivo DEM en formato{" "}
              <code>.asc</code>, <code>.csv</code>, <code>.json</code>,{" "}
              <code>.xyz</code> o <code>.tif</code>.
            </p>
          </div>
        </div>
      )}

      {isLoading && (
        <div className="terrain-loading-overlay" role="status">
          <div className="spinner" aria-hidden="true" />
          <span>Procesando DEM y generando malla 3D…</span>
        </div>
      )}

      {malla && (
        <>
          <div className="north-badge" title="Orientación del terreno">
            N ↑
          </div>

          <aside
            className="elevation-legend"
            aria-label="Leyenda de elevación"
          >
            <span className="legend-title">Elevación (m)</span>
            <div className="legend-body">
              <div
                className="legend-bar"
                style={{ background: legendGradient }}
              />
              <div className="legend-labels">
                <span>{malla.elevacionMax.toFixed(1)} m</span>
                <span>{elevMid !== null ? `${elevMid.toFixed(1)} m` : ""}</span>
                <span>{malla.elevacionMin.toFixed(1)} m</span>
              </div>
            </div>
          </aside>
        </>
      )}
    </div>
  );
}

export default Terrain3D;
