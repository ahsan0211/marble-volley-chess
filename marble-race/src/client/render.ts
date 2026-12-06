import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { TOY_COLORS } from "../game/builder";
import { poseAt } from "../game/kinematics";
import { MARBLE_R } from "../game/match";
import type { Participant } from "../game/roster";
import { skinOf } from "../game/roster";
import type { BoxDef, StageDef, StaticDef } from "../game/types";
import { feltTexture, marbleTexture, padTexture, skyTexture, woodTexture } from "./textures";

export interface MarblePose {
  pos: THREE.Vector3;
  quat: THREE.Quaternion;
}

/** Everything drawn in WebGL. Knows nothing about networking. */
export class Scene3D {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(62, 1, 0.1, 600);
  private sun: THREE.DirectionalLight;
  private stageGroup = new THREE.Group();
  private kinMeshes: THREE.Group[] = [];
  private stage: StageDef | null = null;
  readonly marbles = new Map<string, THREE.Mesh>();
  private gemPool: THREE.Mesh[] = [];
  /** Solid track meshes the camera should not pass through. */
  private colliders: THREE.Object3D[] = [];
  private ray = new THREE.Raycaster();
  private belts: THREE.Texture[] = [];
  private crown: THREE.Group | null = null;
  private wood = woodTexture();
  private matCache = new Map<string, THREE.Material>();
  private roundedCache = new Map<string, THREE.BufferGeometry>();
  private gemGeo = new THREE.OctahedronGeometry(0.42);
  private gemMat = new THREE.MeshStandardMaterial({ color: "#3de0ff", emissive: "#0b6c8a", roughness: 0.15, metalness: 0.2 });
  private goldMat = new THREE.MeshStandardMaterial({ color: "#ffd23f", emissive: "#8a5a00", roughness: 0.2, metalness: 0.6 });

  constructor(readonly canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.55;

    this.scene.add(new THREE.HemisphereLight("#fff4e0", "#6b4a32", 1.1));
    this.sun = new THREE.DirectionalLight("#ffe8c4", 2.4);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.left = sc.bottom = -38;
    sc.right = sc.top = 38;
    sc.near = 1;
    sc.far = 160;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.03;
    this.scene.add(this.sun, this.sun.target);
    this.scene.add(this.stageGroup);
    this.resize();
  }

  resize() {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.fov = w < h ? 75 : 62;
    this.camera.updateProjectionMatrix();
  }

  private mat(key: string, make: () => THREE.Material) {
    let m = this.matCache.get(key);
    if (!m) {
      m = make();
      m.userData.shared = true;
      this.matCache.set(key, m);
    }
    return m;
  }

  private bumperMat() {
    return this.mat("bumper", () => new THREE.MeshStandardMaterial({ color: "#ff3d6e", emissive: "#ff2255", emissiveIntensity: 0.35, roughness: 0.25, metalness: 0.1 }));
  }

  private toyMat(color: string) {
    return this.mat("toy" + color, () => new THREE.MeshStandardMaterial({ color, roughness: 0.42, metalness: 0 }));
  }

  private rounded(w: number, h: number, d: number) {
    const key = `${w.toFixed(2)},${h.toFixed(2)},${d.toFixed(2)}`;
    let g = this.roundedCache.get(key);
    if (!g) {
      const r = Math.min(0.14, Math.min(w, h, d) * 0.2);
      g = new RoundedBoxGeometry(w, h, d, 2, r);
      this.roundedCache.set(key, g);
    }
    return g;
  }

  loadStage(def: StageDef) {
    this.stage = def;
    disposeTree(this.stageGroup);
    this.stageGroup.clear();
    // Cached materials/geometry are reused across stages; per-stage textures are not.
    (this.scene.background as THREE.Texture | null)?.dispose?.();
    for (const g of this.roundedCache.values()) g.dispose();
    this.roundedCache.clear();
    this.kinMeshes = [];
    this.colliders = [];
    this.belts = [];
    this.scene.background = skyTexture(def.sky.top, def.sky.bottom);
    this.scene.fog = new THREE.Fog(def.sky.fog, 70, 260);
    for (const s of def.statics) this.addStatic(s);
    for (const k of def.kinematics) {
      const g = new THREE.Group();
      for (const p of k.parts) {
        const geo =
          p.shape === "cyl"
            ? new THREE.CylinderGeometry(p.size[0] / 2, p.size[0] / 2, p.size[1], 40)
            : this.rounded(p.size[0], p.size[1], p.size[2]);
        // Own material per moving part so it can fade on its own when it blocks the view.
        const base = k.feel === "bouncy" ? this.bumperMat() : this.toyMat(p.color);
        const mat = base.clone();
        mat.userData.shared = false;
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(...p.offset);
        if (p.yaw) mesh.rotation.y = p.yaw;
        mesh.castShadow = mesh.receiveShadow = true;
        g.add(mesh);
      }
      this.stageGroup.add(g);
      this.kinMeshes.push(g);
    }
    this.updateKinematics(0);
    this.crown = null;
    if (def.finish?.kind === "crown") {
      this.crown = makeCrown();
      this.crown.position.set(...def.finish.pos);
      this.stageGroup.add(this.crown);
    }
    for (const g of this.gemPool) g.visible = false;
  }

  private addStatic(s: StaticDef) {
    if (s.kind === "cyl") {
      const felt = s.surface === "felt";
      const mat = felt
        ? this.mat("felt" + s.color, () => new THREE.MeshStandardMaterial({ map: feltTexture(s.color ?? "#2e8b6e"), roughness: 0.95 }))
        : s.surface === "bumper"
          ? this.bumperMat()
          : this.toyMat(s.color ?? "#f5f0e6");
      const mesh = new THREE.Mesh(new THREE.CylinderGeometry(s.radius, s.radius, s.height, felt ? 64 : 24), mat);
      mesh.position.set(...s.pos);
      mesh.castShadow = !felt;
      mesh.receiveShadow = true;
      this.stageGroup.add(mesh);
      if (!s.ghost) this.colliders.push(mesh);
      return;
    }
    if (s.surface === "blocks") return this.addBlockRail(s);
    const quat = new THREE.Quaternion(...s.quat);
    let mesh: THREE.Mesh;
    if (s.surface === "block") {
      mesh = new THREE.Mesh(this.rounded(s.size[0], s.size[1], s.size[2]), this.toyMat(s.color ?? TOY_COLORS[0]));
    } else {
      mesh = new THREE.Mesh(new THREE.BoxGeometry(...s.size), this.surfaceMat(s));
    }
    mesh.position.set(...s.pos);
    mesh.quaternion.copy(quat);
    mesh.castShadow = s.surface !== "boost" && s.surface !== "jump" && s.surface !== "finish";
    mesh.receiveShadow = true;
    this.stageGroup.add(mesh);
    if (!s.ghost) this.colliders.push(mesh);
  }

  private surfaceMat(s: BoxDef): THREE.Material {
    switch (s.surface) {
      case "wood": {
        const t = this.wood.clone();
        t.repeat.set(Math.max(1, s.size[0] / 6), Math.max(1, s.size[2] / 9));
        t.needsUpdate = true;
        return new THREE.MeshStandardMaterial({ map: t, roughness: 0.62, metalness: 0 });
      }
      case "felt":
        return this.mat("felt" + s.color, () => {
          const t = feltTexture(s.color ?? "#2e8b6e");
          t.repeat.set(2, 2);
          return new THREE.MeshStandardMaterial({ map: t, roughness: 0.95 });
        });
      case "boost":
      case "jump":
      case "turn":
        return this.mat(s.surface, () => {
          const t = padTexture(s.surface as "boost");
          return new THREE.MeshStandardMaterial({ map: t, emissive: "#ffffff", emissiveMap: t, emissiveIntensity: 0.35, roughness: 0.4 });
        });
      case "conveyor": {
        // Own texture per belt so its arrows can scroll at the right density.
        const t = padTexture("conveyor");
        t.repeat.set(1, Math.max(1, s.size[2] / 2));
        this.belts.push(t);
        return new THREE.MeshStandardMaterial({ map: t, roughness: 0.6 });
      }
      case "bumper":
        return this.bumperMat();
      case "finish":
        return this.mat("finish", () => {
          const t = padTexture("finish");
          return new THREE.MeshStandardMaterial({ map: t, roughness: 0.5 });
        });
      case "metal":
        return this.mat("metal", () => new THREE.MeshStandardMaterial({ color: "#a8adb5", roughness: 0.3, metalness: 0.8 }));
      default:
        return this.toyMat(s.color ?? "#cccccc");
    }
  }

  /** Guard rails drawn as a row of chunky toy blocks. */
  private addBlockRail(s: BoxDef) {
    const along = s.size[2] >= s.size[0] ? 2 : 0;
    const total = s.size[along];
    const n = Math.max(1, Math.round(total / 2.1));
    const seg = total / n;
    const q = new THREE.Quaternion(...s.quat);
    const centre = new THREE.Vector3(...s.pos);
    const size = [...s.size] as [number, number, number];
    size[along] = seg - 0.06;
    const geo = this.rounded(size[0], size[1], size[2]);
    const seed = Math.abs(Math.round(s.pos[0] * 7 + s.pos[2] * 3));
    for (let i = 0; i < n; i++) {
      const off = new THREE.Vector3();
      off.setComponent(along, -total / 2 + seg * (i + 0.5));
      off.applyQuaternion(q).add(centre);
      const mesh = new THREE.Mesh(geo, this.toyMat(TOY_COLORS[(i + seed) % TOY_COLORS.length]));
      mesh.position.copy(off);
      mesh.quaternion.copy(q);
      mesh.castShadow = mesh.receiveShadow = true;
      this.stageGroup.add(mesh);
      this.colliders.push(mesh);
    }
  }

  /** Place the camera at `want`, pulled in front of any wall between it and the focus. */
  placeCamera(focus: THREE.Vector3, want: THREE.Vector3) {
    const from = focus.clone();
    from.y += 0.6;
    const dir = want.clone().sub(from);
    const dist = dir.length();
    dir.divideScalar(dist || 1);
    this.ray.set(from, dir);
    this.ray.far = dist;
    const hit = this.ray.intersectObjects(this.colliders, false)[0];
    // Pull in front of the wall, but not so close that the marble drops out of frame.
    const d = hit ? Math.max(1.6, hit.distance - 0.35) : dist;
    this.camera.position.copy(from).addScaledVector(dir, d);
  }

  setRoster(roster: Participant[]) {
    for (const m of this.marbles.values()) this.scene.remove(m);
    this.marbles.clear();
    const geo = new THREE.SphereGeometry(MARBLE_R, 40, 28);
    roster.forEach((p, i) => {
      const skin = skinOf(p.skin);
      const mat = new THREE.MeshPhysicalMaterial({
        map: marbleTexture(skin.colors, p.skin * 31 + i),
        roughness: 0.08,
        metalness: 0.05,
        clearcoat: 1,
        clearcoatRoughness: 0.04,
        envMapIntensity: 1.4,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = true;
      mesh.visible = false;
      this.scene.add(mesh);
      this.marbles.set(p.id, mesh);
    });
  }

  updateMarbles(poses: Map<string, MarblePose>) {
    for (const [id, mesh] of this.marbles) {
      const p = poses.get(id);
      mesh.visible = !!p;
      if (p) {
        mesh.position.copy(p.pos);
        mesh.quaternion.copy(p.quat);
      }
    }
  }

  updateKinematics(t: number) {
    if (!this.stage) return;
    this.stage.kinematics.forEach((k, i) => {
      const pose = poseAt(k, t);
      this.kinMeshes[i].position.set(...pose.pos);
      this.kinMeshes[i].quaternion.set(...pose.quat);
    });
  }

  updateGems(gems: [number, number, number][], y: number, time: number) {
    while (this.gemPool.length < gems.length) {
      const m = new THREE.Mesh(this.gemGeo, this.gemMat);
      m.castShadow = true;
      this.scene.add(m);
      this.gemPool.push(m);
    }
    this.gemPool.forEach((m, i) => {
      const g = gems[i];
      m.visible = !!g;
      if (!g) return;
      m.material = g[2] > 1 ? this.goldMat : this.gemMat;
      m.scale.setScalar(g[2] > 1 ? 1.35 : 1);
      m.position.set(g[0], y + Math.sin(time * 3 + i) * 0.12, g[1]);
      m.rotation.y = time * 2 + i;
    });
  }

  /** Fade moving obstacles that sit between the camera and the marble being followed. */
  private seeThrough(focus: THREE.Vector3) {
    this.scene.updateMatrixWorld();
    const meshes = this.kinMeshes.flatMap((g) => g.children as THREE.Mesh[]);
    for (const m of meshes) {
      const mat = m.material as THREE.MeshStandardMaterial;
      if (mat.opacity < 1) {
        mat.opacity = Math.min(1, mat.opacity + 0.08);
        if (mat.opacity >= 1) {
          mat.transparent = false;
          mat.depthWrite = true;
          mat.needsUpdate = true; // switching transparency changes the shader
        }
      }
    }
    const fade = (m: THREE.Object3D) => {
      const mat = (m as THREE.Mesh).material as THREE.MeshStandardMaterial;
      if (!mat.transparent) {
        mat.transparent = true;
        mat.depthWrite = false;
        mat.needsUpdate = true;
      }
      mat.opacity = 0.25;
    };
    const cam = this.camera.position;
    const to = focus.clone();
    to.y += 0.3;
    const dir = to.clone().sub(cam);
    const dist = dir.length();
    if (dist < 0.01) return;
    dir.divideScalar(dist);
    // Cast both ways: a ray starting inside a part doesn't hit that part's faces.
    this.ray.set(cam, dir);
    this.ray.far = dist - 0.6;
    for (const hit of this.ray.intersectObjects(meshes, false)) fade(hit.object);
    this.ray.set(to, dir.clone().negate());
    this.ray.far = dist;
    for (const hit of this.ray.intersectObjects(meshes, false)) fade(hit.object);
    // And anything the camera is sitting inside.
    const box = new THREE.Box3();
    for (const m of meshes) {
      if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
      box.copy(m.geometry.boundingBox!).applyMatrix4(m.matrixWorld).expandByScalar(0.4);
      if (box.containsPoint(cam)) fade(m);
    }
  }

  render(focus: THREE.Vector3, time: number) {
    this.seeThrough(focus);
    this.sun.position.set(focus.x + 22, focus.y + 45, focus.z + 18);
    this.sun.target.position.copy(focus);
    if (this.crown) this.crown.rotation.y = time * 1.5;
    for (const t of this.belts) t.offset.y = time * 1.2;
    this.renderer.render(this.scene, this.camera);
  }
}

/** Free GPU memory for everything under `root`, except shared cached materials. */
function disposeTree(root: THREE.Object3D) {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    const mats = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
    for (const m of mats) {
      if (m.userData.shared) continue;
      (m as THREE.MeshStandardMaterial).map?.dispose();
      m.dispose();
    }
  });
}

function makeCrown() {
  const g = new THREE.Group();
  const gold = new THREE.MeshStandardMaterial({ color: "#ffcf33", emissive: "#7a4d00", emissiveIntensity: 0.4, metalness: 0.85, roughness: 0.2 });
  const band = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.0, 0.7, 32, 1, true), gold);
  band.material.side = THREE.DoubleSide;
  g.add(band);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.8, 12), gold);
    spike.position.set(Math.cos(a) * 1.02, 0.7, Math.sin(a) * 1.02);
    g.add(spike);
    const jewel = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 8), new THREE.MeshStandardMaterial({ color: ["#e8304a", "#2f7fe0", "#3fae5a"][i % 3], roughness: 0.1 }));
    jewel.position.set(Math.cos(a) * 1.1, 0.05, Math.sin(a) * 1.1);
    g.add(jewel);
  }
  const glow = new THREE.PointLight("#ffd36b", 30, 12);
  glow.position.y = 1;
  g.add(glow);
  g.traverse((o) => (o.castShadow = true));
  return g;
}
