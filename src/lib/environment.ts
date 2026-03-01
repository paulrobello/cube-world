import * as THREE from "three";

/**
 * Environment system: gradient sky dome, sun with glow, clouds, stars, day/night cycle.
 * The cycle period is ~60 seconds.
 */

const CYCLE_DURATION = 60; // seconds for a full day/night cycle

export class Environment {
  group: THREE.Group;
  private skyDome: THREE.Mesh;
  private skyMat: THREE.ShaderMaterial;
  private sun: THREE.Group;
  private sunLight: THREE.PointLight;
  private clouds: THREE.Group;
  private stars: THREE.Points;
  private starsMat: THREE.PointsMaterial;

  // Day/night state (0 = noon, 0.5 = midnight, 1 = noon again)
  dayTime = 0;

  constructor() {
    this.group = new THREE.Group();

    // === Sky Dome ===
    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uTopColor: { value: new THREE.Color(0x0a0a2e) },
        uMidColor: { value: new THREE.Color(0x4488cc) },
        uBotColor: { value: new THREE.Color(0xffaa55) },
        uExponent: { value: 0.6 },
      },
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uTopColor;
        uniform vec3 uMidColor;
        uniform vec3 uBotColor;
        uniform float uExponent;
        varying vec3 vWorldPos;
        void main() {
          float h = normalize(vWorldPos).y;
          vec3 col;
          if (h > 0.0) {
            col = mix(uMidColor, uTopColor, pow(h, uExponent));
          } else {
            col = mix(uMidColor, uBotColor, pow(-h, 0.5));
          }
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.skyDome = new THREE.Mesh(new THREE.SphereGeometry(50, 32, 32), this.skyMat);
    this.group.add(this.skyDome);

    // === Sun ===
    this.sun = new THREE.Group();
    const sunCore = new THREE.Mesh(
      new THREE.SphereGeometry(1.2, 16, 16),
      new THREE.MeshBasicMaterial({ color: 0xffee88 })
    );
    this.sun.add(sunCore);
    // Glow sprite with radial gradient texture
    const glowCanvas = document.createElement("canvas");
    glowCanvas.width = 128;
    glowCanvas.height = 128;
    const ctx = glowCanvas.getContext("2d")!;
    const grad = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    grad.addColorStop(0, "rgba(255, 240, 120, 0.8)");
    grad.addColorStop(0.3, "rgba(255, 200, 60, 0.3)");
    grad.addColorStop(0.7, "rgba(255, 180, 40, 0.08)");
    grad.addColorStop(1, "rgba(255, 150, 30, 0.0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
    const glowTex = new THREE.CanvasTexture(glowCanvas);
    const glowMat = new THREE.SpriteMaterial({
      map: glowTex,
      color: 0xffdd44,
      transparent: true,
      opacity: 0.6,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const glow = new THREE.Sprite(glowMat);
    glow.scale.set(6, 6, 1);
    this.sun.add(glow);
    this.sunLight = new THREE.PointLight(0xffee88, 0.5, 100);
    this.sun.add(this.sunLight);
    this.sun.position.set(15, 20, 10);
    this.group.add(this.sun);

    // === Clouds ===
    this.clouds = new THREE.Group();
    const cloudMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.6,
      depthWrite: false,
    });
    for (let i = 0; i < 8; i++) {
      const cloud = this.createCloud(cloudMat);
      const angle = (i / 8) * Math.PI * 2 + Math.random() * 0.5;
      const r = 12 + Math.random() * 6;
      const y = 4 + Math.random() * 8;
      cloud.position.set(Math.cos(angle) * r, y, Math.sin(angle) * r);
      cloud.scale.setScalar(0.8 + Math.random() * 0.8);
      cloud.userData.orbitAngle = angle;
      cloud.userData.orbitR = r;
      cloud.userData.orbitY = y;
      cloud.userData.orbitSpeed = 0.03 + Math.random() * 0.03;
      this.clouds.add(cloud);
    }
    this.group.add(this.clouds);

    // === Stars ===
    const starCount = 600;
    const starPositions = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const r = 45;
      starPositions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      starPositions[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
      starPositions[i * 3 + 2] = r * Math.cos(phi);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute("position", new THREE.BufferAttribute(starPositions, 3));
    this.starsMat = new THREE.PointsMaterial({
      color: 0xffffff,
      size: 0.3,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.stars = new THREE.Points(starGeo, this.starsMat);
    this.group.add(this.stars);
  }

  private createCloud(mat: THREE.MeshBasicMaterial): THREE.Group {
    const cloud = new THREE.Group();
    const puffs = 3 + Math.floor(Math.random() * 3);
    for (let i = 0; i < puffs; i++) {
      const size = 0.5 + Math.random() * 0.8;
      const puff = new THREE.Mesh(new THREE.SphereGeometry(size, 8, 6), mat);
      puff.position.set(
        (Math.random() - 0.5) * 2,
        (Math.random() - 0.5) * 0.5,
        (Math.random() - 0.5) * 1
      );
      puff.scale.y = 0.5;
      cloud.add(puff);
    }
    return cloud;
  }

  // "cycle" = auto, "day" = forced day, "night" = forced night
  mode: "cycle" | "day" | "night" = "cycle";

  /** Call every frame with elapsed time */
  update(
    dt: number,
    elapsed: number,
    ambientLight: THREE.AmbientLight,
    dirLight: THREE.DirectionalLight,
    fillLight: THREE.DirectionalLight
  ): void {
    if (this.mode === "day") {
      this.dayTime = 0; // noon
    } else if (this.mode === "night") {
      this.dayTime = 0.5; // midnight
    } else {
      this.dayTime = (elapsed % CYCLE_DURATION) / CYCLE_DURATION;
    }
    // sunAngle: 0 at noon, PI at midnight
    const sunAngle = this.dayTime * Math.PI * 2;
    const dayFactor = Math.max(0, Math.cos(sunAngle)); // 1 at noon, 0 at dusk/dawn, 0 at night
    const nightFactor = Math.max(0, -Math.cos(sunAngle));

    // === Sun position ===
    const sunDist = 20;
    // sunAngle=0 at noon → sun should be overhead (high Y)
    // sunAngle=PI at midnight → sun below horizon
    this.sun.position.set(
      Math.sin(sunAngle) * sunDist * 0.5,
      Math.cos(sunAngle) * sunDist,
      Math.sin(sunAngle * 0.3) * sunDist * 0.3
    );
    this.sun.visible = this.sun.position.y > -2;

    // === Sky colors ===
    const topDay = new THREE.Color(0x1a6aaa);
    const topNight = new THREE.Color(0x050510);
    const midDay = new THREE.Color(0x88bbdd);
    const midNight = new THREE.Color(0x0a0a1e);
    const botDay = new THREE.Color(0xc8ddef);
    const botNight = new THREE.Color(0x0a0a18);

    const t = dayFactor;
    (this.skyMat.uniforms.uTopColor.value as THREE.Color).copy(topNight).lerp(topDay, t);
    (this.skyMat.uniforms.uMidColor.value as THREE.Color).copy(midNight).lerp(midDay, t);
    (this.skyMat.uniforms.uBotColor.value as THREE.Color).copy(botNight).lerp(botDay, t);

    // === Scene lights ===
    ambientLight.intensity = THREE.MathUtils.lerp(0.08, 0.5, t);
    ambientLight.color.copy(new THREE.Color(0x223344).lerp(new THREE.Color(0xffffff), t));
    dirLight.intensity = THREE.MathUtils.lerp(0.05, 1.0, t);
    dirLight.position.copy(this.sun.position).normalize().multiplyScalar(8);
    dirLight.color.copy(new THREE.Color(0x334466).lerp(new THREE.Color(0xffffff), t));
    fillLight.intensity = THREE.MathUtils.lerp(0.05, 0.3, t);
    this.sunLight.intensity = THREE.MathUtils.lerp(0, 0.5, t);

    // === Stars ===
    this.starsMat.opacity = THREE.MathUtils.lerp(0, 0.9, nightFactor);

    // === Clouds orbit ===
    for (const cloud of this.clouds.children) {
      const a = cloud.userData.orbitAngle + elapsed * cloud.userData.orbitSpeed;
      const r = cloud.userData.orbitR;
      cloud.position.x = Math.cos(a) * r;
      cloud.position.z = Math.sin(a) * r;
      // Dim clouds at night
      ((cloud as THREE.Group).children[0] as THREE.Mesh).material &&
        ((cloud as THREE.Group).children.forEach((c) => {
          const m = (c as THREE.Mesh).material as THREE.MeshBasicMaterial;
          m.opacity = THREE.MathUtils.lerp(0.15, 0.6, t);
        }));
    }
  }

  /** Returns 0 (full night) to 1 (full day) */
  get dayFactor(): number {
    const sunAngle = this.dayTime * Math.PI * 2;
    return Math.max(0, Math.cos(sunAngle));
  }
}
