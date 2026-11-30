import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import {
  CSS2DObject,
  CSS2DRenderer,
} from "three/examples/jsm/renderers/CSS2DRenderer.js";
import {
  CONTAMINATION_COLOR_STOPS,
  ELEVATION_COLOR_STOPS,
  getContaminantUnit,
} from "../lib/colors";
import { applyHillshadeToColors, buildHillshade } from "../lib/hillshade";
import {
  buildContaminationTextureData,
  buildOverlayUvs,
  buildStationMarkers,
  sampleGridAt,
} from "../lib/overlay";
import {
  buildTerrainGeometryData,
  computeTerrainCenter,
  unprojectMetersToLonLat,
  type LocalPoint3D,
} from "../lib/terrain";
import { createNoiseTexture } from "../lib/texture";
import type {
  CeldaHoverInfo,
  InterpolacionResponse,
  Malla3DResponse,
  PuntoEstacion,
  TerrainBounds,
} from "../types";
import "./terrain3d.css";

export interface Terrain3DProps {
  malla: Malla3DResponse | null;
  exageracion: number;
  wireframe: boolean;
  resetSignal: number;
  isLoading?: boolean;
  className?: string;

  // Capas y pulido visual (T13)
  interpolacion?: InterpolacionResponse | null;
  estaciones?: PuntoEstacion[] | null;
  mostrarContaminacion?: boolean;
  mostrarEstaciones?: boolean;
  opacidadContaminacion?: number;
  mostrarHillshade?: boolean;
  mostrarTextura?: boolean;
  onEstacionClick?: (estacion: PuntoEstacion) => void;
  onCeldaHover?: (info: CeldaHoverInfo | null) => void;
}

interface TooltipState {
  info: CeldaHoverInfo;
  x: number;
  y: number;
}

interface SceneResources {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  labelRenderer: CSS2DRenderer;
  controls: OrbitControls;
  dirLight: THREE.DirectionalLight;
  noiseTexture: THREE.CanvasTexture;
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> | null;
  overlayMesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> | null;
  overlayTexture: THREE.DataTexture | null;
  stationGroup: THREE.Group;
  stationHitTargets: THREE.Mesh[];
  bounds: TerrainBounds | null;
  terrainCenter: LocalPoint3D;
  baseElevationColors: Float32Array | null;
  hillshadeFactors: Float32Array | null;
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

function disposeStationGroup(res: SceneResources): void {
  res.stationHitTargets = [];
  while (res.stationGroup.children.length > 0) {
    const child = res.stationGroup.children[0];
    res.stationGroup.remove(child);
    child.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => m.dispose());
        } else {
          obj.material.dispose();
        }
      }
      if (obj instanceof CSS2DObject && obj.element.parentElement) {
        obj.element.parentElement.removeChild(obj.element);
      }
    });
  }
}

function disposeOverlay(res: SceneResources): void {
  if (res.overlayMesh) {
    res.scene.remove(res.overlayMesh);
    res.overlayMesh.geometry.dispose();
    res.overlayMesh.material.dispose();
    res.overlayMesh = null;
  }
  if (res.overlayTexture) {
    res.overlayTexture.dispose();
    res.overlayTexture = null;
  }
}

export function Terrain3D({
  malla,
  exageracion,
  wireframe,
  resetSignal,
  isLoading = false,
  className,
  interpolacion = null,
  estaciones = null,
  mostrarContaminacion = true,
  mostrarEstaciones = true,
  opacidadContaminacion = 0.72,
  mostrarHillshade = true,
  mostrarTextura = true,
  onEstacionClick,
  onCeldaHover,
}: Terrain3DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const resourcesRef = useRef<SceneResources | null>(null);
  const [tooltip, setTooltip] = useState<TooltipState | null>(null);

  const exageracionRef = useRef(exageracion);
  const wireframeRef = useRef(wireframe);
  const mostrarContaminacionRef = useRef(mostrarContaminacion);
  const mostrarEstacionesRef = useRef(mostrarEstaciones);
  const opacidadContaminacionRef = useRef(opacidadContaminacion);
  const mostrarHillshadeRef = useRef(mostrarHillshade);
  const mostrarTexturaRef = useRef(mostrarTextura);
  const mallaRef = useRef(malla);
  const interpolacionRef = useRef(interpolacion);
  const onEstacionClickRef = useRef(onEstacionClick);
  const onCeldaHoverRef = useRef(onCeldaHover);

  exageracionRef.current = exageracion;
  wireframeRef.current = wireframe;
  mostrarContaminacionRef.current = mostrarContaminacion;
  mostrarEstacionesRef.current = mostrarEstaciones;
  opacidadContaminacionRef.current = opacidadContaminacion;
  mostrarHillshadeRef.current = mostrarHillshade;
  mostrarTexturaRef.current = mostrarTextura;
  mallaRef.current = malla;
  interpolacionRef.current = interpolacion;
  onEstacionClickRef.current = onEstacionClick;
  onCeldaHoverRef.current = onCeldaHover;

  const showContaminationLegend = Boolean(mostrarContaminacion && interpolacion);

  const elevationGradient = useMemo(() => {
    const parts = ELEVATION_COLOR_STOPS.map(
      (stop) => `${stop.hex} ${Math.round(stop.t * 100)}%`,
    );
    return `linear-gradient(to top, ${parts.join(", ")})`;
  }, []);

  const contaminationGradient = useMemo(() => {
    const parts = CONTAMINATION_COLOR_STOPS.map(
      (stop) => `${stop.hex} ${Math.round(stop.t * 100)}%`,
    );
    return `linear-gradient(to top, ${parts.join(", ")})`;
  }, []);

  // Inicializar escena, cámara, luces, OrbitControls, CSS2DRenderer, raycaster y loop de animación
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

    const labelRenderer = new CSS2DRenderer();
    labelRenderer.setSize(width, height);
    labelRenderer.domElement.className = "terrain-labels-layer";
    labelRenderer.domElement.style.position = "absolute";
    labelRenderer.domElement.style.top = "0";
    labelRenderer.domElement.style.left = "0";
    labelRenderer.domElement.style.pointerEvents = "none";
    container.appendChild(labelRenderer.domElement);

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

    const stationGroup = new THREE.Group();
    scene.add(stationGroup);

    const noiseTexture = createNoiseTexture(128, 42);

    resourcesRef.current = {
      scene,
      camera,
      renderer,
      labelRenderer,
      controls,
      dirLight,
      noiseTexture,
      mesh: null,
      overlayMesh: null,
      overlayTexture: null,
      stationGroup,
      stationHitTargets: [],
      bounds: null,
      terrainCenter: { x: 0, y: 0, z: 0 },
      baseElevationColors: null,
      hillshadeFactors: null,
    };

    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    let pointerDownPos: { x: number; y: number } | null = null;

    const getPointerCoords = (event: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      const relX = event.clientX - rect.left;
      const relY = event.clientY - rect.top;
      pointerNdc.x = (relX / Math.max(rect.width, 1)) * 2 - 1;
      pointerNdc.y = -(relY / Math.max(rect.height, 1)) * 2 + 1;
      return { relX, relY, width: rect.width, height: rect.height };
    };

    const handlePointerDown = (event: PointerEvent) => {
      pointerDownPos = { x: event.clientX, y: event.clientY };
    };

    const handlePointerUp = (event: PointerEvent) => {
      if (!pointerDownPos) return;
      const moved = Math.hypot(
        event.clientX - pointerDownPos.x,
        event.clientY - pointerDownPos.y,
      );
      pointerDownPos = null;
      if (moved > 6) return;

      const res = resourcesRef.current;
      if (!res || !mostrarEstacionesRef.current || res.stationHitTargets.length === 0) {
        return;
      }

      getPointerCoords(event);
      raycaster.setFromCamera(pointerNdc, res.camera);
      const hits = raycaster.intersectObjects(res.stationHitTargets, false);
      if (hits.length > 0) {
        const estacion = hits[0].object.userData.estacion as
          | PuntoEstacion
          | undefined;
        if (estacion) {
          onEstacionClickRef.current?.(estacion);
        }
      }
    };

    const handlePointerMove = (event: PointerEvent) => {
      const res = resourcesRef.current;
      if (!res) return;

      const { relX, relY, width: rectW, height: rectH } = getPointerCoords(event);
      raycaster.setFromCamera(pointerNdc, res.camera);

      // Hover sobre pines de estaciones
      if (mostrarEstacionesRef.current && res.stationHitTargets.length > 0) {
        const stationHits = raycaster.intersectObjects(
          res.stationHitTargets,
          false,
        );
        renderer.domElement.style.cursor =
          stationHits.length > 0 ? "pointer" : "";
      } else {
        renderer.domElement.style.cursor = "";
      }

      // Hover sobre terreno para tooltip de concentración
      const currentMalla = mallaRef.current;
      const currentInterp = interpolacionRef.current;
      if (
        !res.mesh ||
        !currentMalla ||
        !currentInterp ||
        !mostrarContaminacionRef.current
      ) {
        setTooltip((prev) => {
          if (prev !== null) onCeldaHoverRef.current?.(null);
          return null;
        });
        return;
      }

      const terrainHits = raycaster.intersectObject(res.mesh, false);
      if (terrainHits.length === 0) {
        setTooltip((prev) => {
          if (prev !== null) onCeldaHoverRef.current?.(null);
          return null;
        });
        return;
      }

      const pt = terrainHits[0].point;
      const { lat, lon } = unprojectMetersToLonLat(
        pt.x,
        pt.z,
        currentMalla.bbox,
        res.terrainCenter,
      );
      const sampled = sampleGridAt(lat, lon, currentInterp);

      if (!sampled) {
        setTooltip((prev) => {
          if (prev !== null) onCeldaHoverRef.current?.(null);
          return null;
        });
        return;
      }

      const info: CeldaHoverInfo = {
        latitud: lat,
        longitud: lon,
        contaminante: currentInterp.contaminante,
        valorEstimado: sampled.valor,
        varianzaError: sampled.varianza,
        esEstimacion: true,
        unidad: getContaminantUnit(currentInterp.contaminante),
      };

      const clampedX = Math.min(Math.max(relX + 14, 10), Math.max(rectW - 220, 10));
      const clampedY = Math.min(Math.max(relY + 14, 10), Math.max(rectH - 120, 10));

      setTooltip({ info, x: clampedX, y: clampedY });
      onCeldaHoverRef.current?.(info);
    };

    const handlePointerLeave = () => {
      renderer.domElement.style.cursor = "";
      setTooltip((prev) => {
        if (prev !== null) onCeldaHoverRef.current?.(null);
        return null;
      });
    };

    renderer.domElement.addEventListener("pointerdown", handlePointerDown);
    renderer.domElement.addEventListener("pointerup", handlePointerUp);
    renderer.domElement.addEventListener("pointermove", handlePointerMove);
    renderer.domElement.addEventListener("pointerleave", handlePointerLeave);

    const handleResize = () => {
      const nextWidth = Math.max(container.clientWidth, 1);
      const nextHeight = Math.max(container.clientHeight, 1);
      camera.aspect = nextWidth / nextHeight;
      camera.updateProjectionMatrix();
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      renderer.setSize(nextWidth, nextHeight);
      labelRenderer.setSize(nextWidth, nextHeight);
    };

    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(container);
    window.addEventListener("resize", handleResize);

    let frameId = 0;
    const animate = () => {
      frameId = window.requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
      labelRenderer.render(scene, camera);
    };
    animate();

    return () => {
      window.cancelAnimationFrame(frameId);
      resizeObserver.disconnect();
      window.removeEventListener("resize", handleResize);
      renderer.domElement.removeEventListener("pointerdown", handlePointerDown);
      renderer.domElement.removeEventListener("pointerup", handlePointerUp);
      renderer.domElement.removeEventListener("pointermove", handlePointerMove);
      renderer.domElement.removeEventListener("pointerleave", handlePointerLeave);
      controls.dispose();

      const res = resourcesRef.current;
      if (res) {
        disposeStationGroup(res);
        disposeOverlay(res);
        if (res.mesh) {
          scene.remove(res.mesh);
          res.mesh.geometry.dispose();
          res.mesh.material.dispose();
        }
        res.noiseTexture.dispose();
      }
      renderer.dispose();
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
      if (labelRenderer.domElement.parentElement === container) {
        container.removeChild(labelRenderer.domElement);
      }
      resourcesRef.current = null;
    };
  }, []);

  // Reconstruir malla cuando cambia el DEM cargado
  useEffect(() => {
    const res = resourcesRef.current;
    if (!res) return;

    disposeOverlay(res);
    disposeStationGroup(res);

    if (res.mesh) {
      res.scene.remove(res.mesh);
      res.mesh.geometry.dispose();
      res.mesh.material.dispose();
      res.mesh = null;
      res.bounds = null;
      res.baseElevationColors = null;
      res.hillshadeFactors = null;
    }

    if (!malla || malla.vertices.length < 9 || malla.indices.length < 3) {
      return;
    }

    const data = buildTerrainGeometryData(malla);
    const hillshade = buildHillshade(malla);
    const uvs = buildOverlayUvs(malla, malla.bbox);
    const initialColors = mostrarHillshadeRef.current
      ? applyHillshadeToColors(data.colors, hillshade)
      : new Float32Array(data.colors);

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
      "position",
      new THREE.BufferAttribute(data.positions, 3),
    );
    geometry.setAttribute("color", new THREE.BufferAttribute(initialColors, 3));
    geometry.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
    geometry.setIndex(new THREE.BufferAttribute(data.indices, 1));
    geometry.computeVertexNormals();

    const material = new THREE.MeshStandardMaterial({
      vertexColors: !wireframeRef.current,
      color: wireframeRef.current ? "#e2e8f0" : "#ffffff",
      map:
        !wireframeRef.current && mostrarTexturaRef.current
          ? res.noiseTexture
          : null,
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
    res.terrainCenter = computeTerrainCenter(malla);
    res.baseElevationColors = data.colors;
    res.hillshadeFactors = hillshade;

    fitCameraToBounds(res.camera, res.controls, res.dirLight, data.bounds);
  }, [malla]);

  // Construir / actualizar capa de concentración drapeada sobre el terreno
  useEffect(() => {
    const res = resourcesRef.current;
    setTooltip(null);
    onCeldaHoverRef.current?.(null);

    if (!res) return;

    disposeOverlay(res);

    if (!malla || !interpolacion || !res.mesh) {
      return;
    }

    try {
      const { data, width, height } =
        buildContaminationTextureData(interpolacion);
      const texture = new THREE.DataTexture(
        data,
        width,
        height,
        THREE.RGBAFormat,
      );
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.minFilter = THREE.LinearFilter;
      texture.magFilter = THREE.LinearFilter;
      texture.wrapS = THREE.ClampToEdgeWrapping;
      texture.wrapT = THREE.ClampToEdgeWrapping;
      texture.flipY = false;
      texture.needsUpdate = true;

      const overlayGeometry = res.mesh.geometry.clone();
      const overlayUvs = buildOverlayUvs(malla, interpolacion.bbox);
      overlayGeometry.setAttribute(
        "uv",
        new THREE.BufferAttribute(overlayUvs, 2),
      );

      // Colores en escala de grises a partir de hillshade para modular la textura
      const vertexCount = Math.floor(malla.vertices.length / 3);
      const shadeColors = new Float32Array(vertexCount * 3);
      const hs = res.hillshadeFactors;
      for (let i = 0; i < vertexCount; i++) {
        const f = hs ? Math.min(1, hs[i]) : 1;
        shadeColors[i * 3] = f;
        shadeColors[i * 3 + 1] = f;
        shadeColors[i * 3 + 2] = f;
      }
      overlayGeometry.setAttribute(
        "color",
        new THREE.BufferAttribute(shadeColors, 3),
      );

      const overlayMaterial = new THREE.MeshBasicMaterial({
        map: texture,
        vertexColors: mostrarHillshadeRef.current,
        transparent: true,
        opacity: Math.max(0, Math.min(1, opacidadContaminacionRef.current)),
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
        side: THREE.DoubleSide,
      });

      const overlayMesh = new THREE.Mesh(overlayGeometry, overlayMaterial);
      overlayMesh.scale.y = exageracionRef.current;
      overlayMesh.visible = mostrarContaminacionRef.current;
      overlayMesh.renderOrder = 2;

      res.scene.add(overlayMesh);
      res.overlayMesh = overlayMesh;
      res.overlayTexture = texture;
    } catch {
      // Si la respuesta de interpolación está incompleta, omitimos la capa sin romper el visor
    }

    return () => {
      setTooltip(null);
      onCeldaHoverRef.current?.(null);
    };
  }, [malla, interpolacion]);

  // Construir / actualizar pines 3D y etiquetas CSS2D de estaciones
  useEffect(() => {
    const res = resourcesRef.current;
    if (!res) return;

    disposeStationGroup(res);

    if (!malla || !estaciones || estaciones.length === 0 || !res.bounds) {
      return;
    }

    const markers = buildStationMarkers(malla, estaciones, interpolacion);
    const pinHeight = Math.max(res.bounds.width * 0.025, 40);
    const stemHeight = pinHeight * 0.72;
    const stemRadius = Math.max(pinHeight * 0.09, 6);
    const headRadius = Math.max(pinHeight * 0.22, 14);
    const unit = getContaminantUnit(interpolacion?.contaminante ?? "PM2.5");

    for (const marker of markers) {
      const pinGroup = new THREE.Group();
      pinGroup.position.set(
        marker.x,
        marker.y * exageracionRef.current,
        marker.z,
      );
      pinGroup.userData.baseY = marker.y;
      pinGroup.userData.estacion = marker.estacion;

      const stemGeom = new THREE.CylinderGeometry(
        stemRadius,
        stemRadius * 1.35,
        stemHeight,
        12,
      );
      const stemMat = new THREE.MeshStandardMaterial({
        color: "#0f172a",
        roughness: 0.45,
        metalness: 0.3,
      });
      const stemMesh = new THREE.Mesh(stemGeom, stemMat);
      stemMesh.position.y = stemHeight / 2;
      stemMesh.userData.estacion = marker.estacion;
      pinGroup.add(stemMesh);

      const headGeom = new THREE.SphereGeometry(headRadius, 16, 16);
      const headMat = new THREE.MeshStandardMaterial({
        color: marker.colorHex,
        emissive: marker.colorHex,
        emissiveIntensity: 0.45,
        roughness: 0.3,
        metalness: 0.1,
      });
      const headMesh = new THREE.Mesh(headGeom, headMat);
      headMesh.position.y = stemHeight + headRadius * 0.7;
      headMesh.userData.estacion = marker.estacion;
      pinGroup.add(headMesh);

      res.stationHitTargets.push(stemMesh, headMesh);

      const labelEl = document.createElement("div");
      labelEl.className = "station-label";

      const dotEl = document.createElement("span");
      dotEl.className = "station-label-dot";
      dotEl.style.backgroundColor = marker.colorHex;

      const codeEl = document.createElement("span");
      codeEl.className = "station-label-code";
      codeEl.textContent = marker.estacion.codigo || marker.estacion.estacionId;

      const valEl = document.createElement("span");
      valEl.className = "station-label-value";
      valEl.textContent = `${marker.estacion.valorReal.toFixed(1)} ${unit}`;

      labelEl.appendChild(dotEl);
      labelEl.appendChild(codeEl);
      labelEl.appendChild(valEl);

      const labelObj = new CSS2DObject(labelEl);
      labelObj.position.set(0, stemHeight + headRadius * 4.2, 0);
      labelObj.visible = mostrarEstacionesRef.current;
      pinGroup.add(labelObj);

      res.stationGroup.add(pinGroup);
    }

    res.stationGroup.visible = mostrarEstacionesRef.current;
  }, [malla, estaciones, interpolacion]);

  // Actualizar exageración vertical sin reconstruir geometrías
  useEffect(() => {
    const res = resourcesRef.current;
    if (!res) return;

    if (res.mesh) {
      res.mesh.scale.y = exageracion;
    }
    if (res.overlayMesh) {
      res.overlayMesh.scale.y = exageracion;
    }
    for (const pinGroup of res.stationGroup.children) {
      const baseY = pinGroup.userData.baseY as number | undefined;
      if (typeof baseY === "number") {
        pinGroup.position.y = baseY * exageracion;
      }
    }
  }, [exageracion]);

  // Actualizar modo wireframe sin reconstruir la geometría
  useEffect(() => {
    const res = resourcesRef.current;
    if (!res?.mesh) return;
    res.mesh.material.wireframe = wireframe;
    res.mesh.material.vertexColors = !wireframe;
    res.mesh.material.color.set(wireframe ? "#e2e8f0" : "#ffffff");
    res.mesh.material.map =
      !wireframe && mostrarTexturaRef.current ? res.noiseTexture : null;
    res.mesh.material.needsUpdate = true;
  }, [wireframe]);

  // Toggle hillshade en terreno y capa de contaminación
  useEffect(() => {
    const res = resourcesRef.current;
    if (!res) return;

    if (res.mesh && res.baseElevationColors && res.hillshadeFactors) {
      const nextColors = mostrarHillshade
        ? applyHillshadeToColors(res.baseElevationColors, res.hillshadeFactors)
        : new Float32Array(res.baseElevationColors);
      res.mesh.geometry.setAttribute(
        "color",
        new THREE.BufferAttribute(nextColors, 3),
      );
    }

    if (res.overlayMesh) {
      res.overlayMesh.material.vertexColors = mostrarHillshade;
      res.overlayMesh.material.needsUpdate = true;
    }
  }, [mostrarHillshade]);

  // Toggle textura procedural en terreno
  useEffect(() => {
    const res = resourcesRef.current;
    if (!res?.mesh) return;
    res.mesh.material.map =
      !wireframeRef.current && mostrarTextura ? res.noiseTexture : null;
    res.mesh.material.needsUpdate = true;
  }, [mostrarTextura]);

  // Toggle visibilidad y opacidad de capa de contaminación
  useEffect(() => {
    const res = resourcesRef.current;
    if (!res?.overlayMesh) return;
    res.overlayMesh.visible = mostrarContaminacion;
    res.overlayMesh.material.opacity = Math.max(
      0,
      Math.min(1, opacidadContaminacion),
    );
    if (!mostrarContaminacion) {
      setTooltip(null);
      onCeldaHoverRef.current?.(null);
    }
  }, [mostrarContaminacion, opacidadContaminacion]);

  // Toggle visibilidad de estaciones y etiquetas
  useEffect(() => {
    const res = resourcesRef.current;
    if (!res) return;
    res.stationGroup.visible = mostrarEstaciones;
    res.stationGroup.traverse((obj) => {
      if (obj instanceof CSS2DObject) {
        obj.visible = mostrarEstaciones;
      }
    });
  }, [mostrarEstaciones]);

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

  const interpUnit = interpolacion
    ? getContaminantUnit(interpolacion.contaminante)
    : "µg/m³";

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
              México o sube tu propio archivo DEM en formato <code>.asc</code>,{" "}
              <code>.csv</code>, <code>.json</code>, <code>.xyz</code> o{" "}
              <code>.tif</code>.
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

      {tooltip && (
        <div
          className="terrain-tooltip"
          style={{ left: `${tooltip.x}px`, top: `${tooltip.y}px` }}
          role="status"
        >
          <div className="terrain-tooltip-header">
            <span className="terrain-tooltip-pollutant">
              {tooltip.info.contaminante}
            </span>
            <span className="terrain-tooltip-badge">Valor estimado</span>
          </div>
          <div className="terrain-tooltip-value">
            {tooltip.info.valorEstimado.toFixed(2)}{" "}
            <span>{tooltip.info.unidad}</span>
          </div>
          {tooltip.info.varianzaError !== null && (
            <div className="terrain-tooltip-row">
              Varianza de error:{" "}
              <strong>{tooltip.info.varianzaError.toFixed(2)}</strong>
            </div>
          )}
          <div className="terrain-tooltip-coords">
            {tooltip.info.latitud.toFixed(4)}°,{" "}
            {tooltip.info.longitud.toFixed(4)}°
          </div>
        </div>
      )}

      {malla && (
        <>
          <div className="north-badge" title="Orientación del terreno">
            N ↑
          </div>

          <aside
            className="elevation-legend"
            aria-label={
              showContaminationLegend
                ? "Leyenda de concentración"
                : "Leyenda de elevación"
            }
          >
            {showContaminationLegend && interpolacion ? (
              <>
                <span className="legend-title">
                  {interpolacion.contaminante} ({interpUnit})
                </span>
                <div className="legend-body">
                  <div
                    className="legend-bar"
                    style={{ background: contaminationGradient }}
                  />
                  <div className="legend-labels">
                    <span>{interpolacion.estadisticas.maximo.toFixed(1)}</span>
                    <span>
                      {interpolacion.estadisticas.promedio.toFixed(1)} prom
                    </span>
                    <span>{interpolacion.estadisticas.minimo.toFixed(1)}</span>
                  </div>
                </div>
                <div className="legend-meta">
                  <span>{interpolacion.metodo}</span>
                  <span>·</span>
                  <span>{interpolacion.estacionesUsadas} est.</span>
                </div>
              </>
            ) : (
              <>
                <span className="legend-title">Elevación (m)</span>
                <div className="legend-body">
                  <div
                    className="legend-bar"
                    style={{ background: elevationGradient }}
                  />
                  <div className="legend-labels">
                    <span>{malla.elevacionMax.toFixed(1)} m</span>
                    <span>
                      {elevMid !== null ? `${elevMid.toFixed(1)} m` : ""}
                    </span>
                    <span>{malla.elevacionMin.toFixed(1)} m</span>
                  </div>
                </div>
              </>
            )}
          </aside>
        </>
      )}
    </div>
  );
}

export default Terrain3D;
