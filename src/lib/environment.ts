import * as THREE from "three";

/**
 * Environment system: gradient sky dome, sun/moon, clouds, stars,
 * shooting stars, satellites, bird flocks, day/night cycle.
 */

const CYCLE_DURATION = 60;

export class Environment {
  group: THREE.Group;
  private skyDome: THREE.Mesh;
  private skyMat: THREE.ShaderMaterial;
  private sun: THREE.Group;
  private sunCore: THREE.Mesh;
  private sunCoreMat: THREE.MeshBasicMaterial;
  private sunGlowMat: THREE.SpriteMaterial;
  private sunLight: THREE.PointLight;
  private moon: THREE.Group;
  private moonLight: THREE.DirectionalLight;
  private clouds: THREE.Group;
  private stars: THREE.Points;
  private starsMat: THREE.PointsMaterial;

  // Shooting stars
  private shootingStars: { mesh: THREE.Mesh; vel: THREE.Vector3; life: number; maxLife: number }[] = [];
  private shootingStarTimer = 0;

  // Satellites
  private satellites: { mesh: THREE.Mesh; orbitAngle: number; orbitSpeed: number; orbitTilt: number; orbitR: number }[] = [];

  // Bird flocks
  private flocks: { group: THREE.Group; angle: number; speed: number; orbitR: number; tiltX: number; tiltZ: number; birds: THREE.Mesh[] }[] = [];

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
    this.sunCoreMat = new THREE.MeshBasicMaterial({ color: 0xffee88 });
    this.sunCore = new THREE.Mesh(new THREE.SphereGeometry(1.2, 16, 16), this.sunCoreMat);
    this.sun.add(this.sunCore);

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
    this.sunGlowMat = new THREE.SpriteMaterial({
      map: glowTex,
      color: 0xffdd44,
      transparent: true,
      opacity: 0.6,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const glow = new THREE.Sprite(this.sunGlowMat);
    glow.scale.set(6, 6, 1);
    this.sun.add(glow);
    this.sunLight = new THREE.PointLight(0xffee88, 0.5, 100);
    this.sun.add(this.sunLight);
    this.sun.position.set(15, 20, 10);
    this.group.add(this.sun);

    // === Moon ===
    this.moon = new THREE.Group();
    const moonCore = new THREE.Mesh(
      new THREE.SphereGeometry(0.8, 16, 16),
      new THREE.MeshBasicMaterial({ color: 0xddddcc })
    );
    this.moon.add(moonCore);
    // Craters
    const craterMat = new THREE.MeshBasicMaterial({ color: 0xbbbbaa });
    const craterPositions = [
      [0.2, 0.3, 0.65], [-0.3, 0.1, 0.7], [0.1, -0.2, 0.72], [-0.15, 0.4, 0.6],
    ];
    for (const [cx, cy, cz] of craterPositions) {
      const crater = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 8), craterMat);
      crater.position.set(cx, cy, cz);
      this.moon.add(crater);
    }
    // Moon glow
    const moonGlowCanvas = document.createElement("canvas");
    moonGlowCanvas.width = 128;
    moonGlowCanvas.height = 128;
    const mctx = moonGlowCanvas.getContext("2d")!;
    const mgrad = mctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    mgrad.addColorStop(0, "rgba(200, 210, 255, 0.4)");
    mgrad.addColorStop(0.5, "rgba(150, 170, 220, 0.1)");
    mgrad.addColorStop(1, "rgba(100, 120, 180, 0.0)");
    mctx.fillStyle = mgrad;
    mctx.fillRect(0, 0, 128, 128);
    const moonGlowTex = new THREE.CanvasTexture(moonGlowCanvas);
    const moonGlowSprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: moonGlowTex,
      color: 0xaabbff,
      transparent: true,
      opacity: 0.5,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }));
    moonGlowSprite.scale.set(4, 4, 1);
    this.moon.add(moonGlowSprite);
    this.moon.visible = false;
    this.group.add(this.moon);

    // Moon directional light (dim blue-white)
    this.moonLight = new THREE.DirectionalLight(0x8899cc, 0);
    this.group.add(this.moonLight);

    // === Clouds ===
    this.clouds = new THREE.Group();
    const cloudMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.6,
      depthWrite: false,
    });
    for (let i = 0; i < 12; i++) {
      const cloud = this.createCloud(cloudMat);
      // Scatter on a sphere around the cube
      const r = 10 + Math.random() * 5;
      // Random point on sphere using spherical coordinates
      const theta = Math.random() * Math.PI * 2; // longitude
      const phi = Math.acos(2 * Math.random() - 1); // latitude (uniform)
      const x = r * Math.sin(phi) * Math.cos(theta);
      const y = r * Math.sin(phi) * Math.sin(theta);
      const z = r * Math.cos(phi);
      cloud.position.set(x, y, z);
      // Face outward from cube center
      cloud.lookAt(0, 0, 0);
      cloud.rotateX(Math.PI / 2); // flat side faces outward
      cloud.scale.setScalar(0.8 + Math.random() * 0.8);
      // Orbit around a random axis through the origin
      cloud.userData.orbitAxis = new THREE.Vector3(
        Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5
      ).normalize();
      cloud.userData.orbitSpeed = 0.02 + Math.random() * 0.02;
      cloud.userData.orbitR = r;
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

    // === Satellites (1-2) ===
    const satCount = 1 + Math.floor(Math.random() * 2);
    for (let i = 0; i < satCount; i++) {
      const satGroup = new THREE.Group();

      // Main body (gold foil box)
      const bodyMat = new THREE.MeshBasicMaterial({ color: 0xccaa44, transparent: true, opacity: 0 });
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.04, 0.04), bodyMat);
      satGroup.add(body);

      // Solar panels (blue, reflective)
      const panelMat = new THREE.MeshBasicMaterial({ color: 0x2244aa, transparent: true, opacity: 0 });
      const panelGeo = new THREE.BoxGeometry(0.12, 0.002, 0.05);
      const panelL = new THREE.Mesh(panelGeo, panelMat);
      panelL.position.set(-0.09, 0, 0);
      satGroup.add(panelL);
      const panelR = new THREE.Mesh(panelGeo, panelMat);
      panelR.position.set(0.09, 0, 0);
      satGroup.add(panelR);

      // Panel frame struts
      const strutMat = new THREE.MeshBasicMaterial({ color: 0x888888, transparent: true, opacity: 0 });
      const strutGeo = new THREE.BoxGeometry(0.06, 0.003, 0.003);
      const strutL = new THREE.Mesh(strutGeo, strutMat);
      strutL.position.set(-0.06, 0, 0);
      satGroup.add(strutL);
      const strutR = new THREE.Mesh(strutGeo, strutMat);
      strutR.position.set(0.06, 0, 0);
      satGroup.add(strutR);

      // Antenna dish
      const dishMat = new THREE.MeshBasicMaterial({ color: 0xdddddd, transparent: true, opacity: 0 });
      const dish = new THREE.Mesh(new THREE.ConeGeometry(0.015, 0.025, 6), dishMat);
      dish.position.set(0, 0.03, 0);
      satGroup.add(dish);

      // Small blinking light (red)
      const blinkMat = new THREE.MeshBasicMaterial({ color: 0xff0000, transparent: true, opacity: 0 });
      const blink = new THREE.Mesh(new THREE.SphereGeometry(0.006, 4, 4), blinkMat);
      blink.position.set(0, -0.025, 0);
      blink.userData.isBlink = true;
      satGroup.add(blink);

      // Store all materials for opacity animation
      satGroup.userData.allMats = [bodyMat, panelMat, strutMat, dishMat, blinkMat];

      this.group.add(satGroup);
      this.satellites.push({
        mesh: satGroup as any,
        orbitAngle: Math.random() * Math.PI * 2,
        orbitSpeed: 0.08 + Math.random() * 0.06,
        orbitTilt: Math.random() * Math.PI * 0.6 - 0.3,
        orbitR: 3 + Math.random() * 1,
      });
    }

    // === Bird flocks (3) ===
    this.createFlocks();
  }

  private createFlocks(): void {
    for (let i = 0; i < 3; i++) {
      const flockGroup = new THREE.Group();
      const birdMat = new THREE.MeshBasicMaterial({
        color: 0x222222,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
      });
      const birds: THREE.Mesh[] = [];
      const birdCount = 5 + Math.floor(Math.random() * 6);
      for (let b = 0; b < birdCount; b++) {
        const bird = this.createBird(birdMat);
        bird.position.set(
          (Math.random() - 0.5) * 2,
          (Math.random() - 0.5) * 0.5,
          (Math.random() - 0.5) * 2
        );
        bird.userData.wingPhase = Math.random() * Math.PI * 2;
        bird.userData.wingSpeed = 6 + Math.random() * 4;
        flockGroup.add(bird);
        birds.push(bird);
      }
      const angle = Math.random() * Math.PI * 2;
      const r = 2.2 + Math.random() * 0.8;
      // Each flock gets a random orbital tilt so they circle different planes around the cube
      const tiltX = Math.random() * Math.PI * 2;
      const tiltZ = Math.random() * Math.PI * 2;
      flockGroup.position.set(Math.cos(angle) * r, Math.sin(angle) * r, 0);
      this.group.add(flockGroup);
      this.flocks.push({
        group: flockGroup,
        angle: angle,
        speed: 0.08 + Math.random() * 0.06,
        orbitR: r,
        tiltX,
        tiltZ,
        birds,
      });
    }
  }

  private createBird(mat: THREE.MeshBasicMaterial): THREE.Mesh {
    // Simple V-shape bird using a custom geometry
    const shape = new THREE.Shape();
    shape.moveTo(-0.15, 0.06);
    shape.lineTo(-0.02, 0);
    shape.lineTo(0, 0.01);
    shape.lineTo(0.02, 0);
    shape.lineTo(0.15, 0.06);
    shape.lineTo(0.02, 0.015);
    shape.lineTo(0, 0.025);
    shape.lineTo(-0.02, 0.015);
    shape.lineTo(-0.15, 0.06);
    const geo = new THREE.ShapeGeometry(shape);
    const bird = new THREE.Mesh(geo, mat);
    bird.scale.setScalar(0.375);
    return bird;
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

  mode: "cycle" | "day" | "night" = "cycle";

  update(
    dt: number,
    elapsed: number,
    ambientLight: THREE.AmbientLight,
    dirLight: THREE.DirectionalLight,
    fillLight: THREE.DirectionalLight
  ): void {
    if (this.mode === "day") {
      this.dayTime = 0;
    } else if (this.mode === "night") {
      this.dayTime = 0.5;
    } else {
      this.dayTime = (elapsed % CYCLE_DURATION) / CYCLE_DURATION;
    }
    const sunAngle = this.dayTime * Math.PI * 2;
    const dayFactor = Math.max(0, Math.cos(sunAngle));
    const nightFactor = Math.max(0, -Math.cos(sunAngle));

    // === Sun position & visibility ===
    const sunDist = 20;
    this.sun.position.set(
      Math.sin(sunAngle) * sunDist * 0.5,
      Math.cos(sunAngle) * sunDist,
      Math.sin(sunAngle * 0.3) * sunDist * 0.3
    );
    this.sun.visible = this.sun.position.y > -2;

    // === Moon (opposite side from sun) ===
    const moonDist = 18;
    this.moon.position.set(
      -Math.sin(sunAngle) * moonDist * 0.4,
      -Math.cos(sunAngle) * moonDist,
      -Math.sin(sunAngle * 0.3) * moonDist * 0.3
    );
    this.moon.visible = this.moon.position.y > -2;
    // Moonlight — dim illumination at night
    this.moonLight.position.copy(this.moon.position).normalize();
    this.moonLight.intensity = this.moon.visible ? (1 - dayFactor) * 0.15 : 0;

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
    ambientLight.intensity = THREE.MathUtils.lerp(0.2, 0.5, t);
    ambientLight.color.copy(new THREE.Color(0x334466).lerp(new THREE.Color(0xffffff), t));
    dirLight.intensity = THREE.MathUtils.lerp(0.05, 1.0, t);
    dirLight.position.copy(this.sun.position).normalize().multiplyScalar(8);
    dirLight.color.copy(new THREE.Color(0x334466).lerp(new THREE.Color(0xffffff), t));
    fillLight.intensity = THREE.MathUtils.lerp(0.05, 0.3, t);
    this.sunLight.intensity = THREE.MathUtils.lerp(0, 0.5, t);

    // === Stars ===
    this.starsMat.opacity = THREE.MathUtils.lerp(0, 0.9, nightFactor);

    // === Shooting stars (night only) ===
    this.shootingStarTimer -= dt;
    if (nightFactor > 0.3 && this.shootingStarTimer <= 0 && this.shootingStars.length < 3) {
      this.spawnShootingStar();
      this.shootingStarTimer = 1.5 + Math.random() * 3; // every 1.5-4.5 seconds
    }
    for (let i = this.shootingStars.length - 1; i >= 0; i--) {
      const ss = this.shootingStars[i];
      ss.life -= dt;
      ss.mesh.position.add(ss.vel.clone().multiplyScalar(dt));
      const mat = ss.mesh.material as THREE.MeshBasicMaterial;
      mat.opacity = Math.max(0, (ss.life / ss.maxLife) * nightFactor);
      if (ss.life <= 0) {
        this.group.remove(ss.mesh);
        ss.mesh.geometry.dispose();
        mat.dispose();
        this.shootingStars.splice(i, 1);
      }
    }

    // === Satellites (night only) ===
    for (const sat of this.satellites) {
      sat.orbitAngle += sat.orbitSpeed * dt;
      const a = sat.orbitAngle;
      sat.mesh.position.set(
        Math.cos(a) * sat.orbitR,
        Math.sin(a) * sat.orbitR * Math.cos(sat.orbitTilt),
        Math.sin(a) * sat.orbitR * Math.sin(sat.orbitTilt)
      );
      // Rotate satellite to face direction of travel + slow tumble
      sat.mesh.rotation.y = a;
      sat.mesh.rotation.x = elapsed * 0.2;

      const satOpacity = nightFactor > 0.3 ? nightFactor * 0.8 : 0;
      const mats = sat.mesh.userData.allMats as THREE.MeshBasicMaterial[] | undefined;
      if (mats) {
        for (const m of mats) {
          m.opacity = satOpacity;
        }
        // Blink the red light
        const blinkMat = mats[mats.length - 1];
        blinkMat.opacity = satOpacity > 0 ? (Math.sin(elapsed * 4) > 0.3 ? satOpacity : 0) : 0;
      } else {
        (sat.mesh as any).material.opacity = satOpacity;
      }
    }

    // === Bird flocks (day only) ===
    for (const flock of this.flocks) {
      flock.angle += flock.speed * dt;
      const a = flock.angle;
      const r = flock.orbitR + Math.sin(elapsed * 0.2 + a) * 0.3;

      // Orbit in a tilted plane around the cube
      // Start with a circle in XY, then rotate by tiltX and tiltZ
      let x = Math.cos(a) * r;
      let y = Math.sin(a) * r;
      let z = 0;
      // Rotate around X axis by tiltX
      const cosX = Math.cos(flock.tiltX), sinX = Math.sin(flock.tiltX);
      const y2 = y * cosX - z * sinX;
      const z2 = y * sinX + z * cosX;
      y = y2; z = z2;
      // Rotate around Z axis by tiltZ
      const cosZ = Math.cos(flock.tiltZ), sinZ = Math.sin(flock.tiltZ);
      const x3 = x * cosZ - y * sinZ;
      const y3 = x * sinZ + y * cosZ;
      x = x3; y = y3;

      flock.group.position.set(x, y, z);

      // Look ahead along orbit for facing direction
      const aNext = a + 0.1;
      let nx = Math.cos(aNext) * r, ny = Math.sin(aNext) * r, nz = 0;
      const ny2 = ny * cosX - nz * sinX; const nz2 = ny * sinX + nz * cosX;
      ny = ny2; nz = nz2;
      const nx3 = nx * cosZ - ny * sinZ; const ny3 = nx * sinZ + ny * cosZ;
      nx = nx3; ny = ny3;
      // Orient birds: forward = travel direction, up = outward from cube center
      const pos = flock.group.position;
      const forward = new THREE.Vector3(nx - pos.x, ny - pos.y, nz - pos.z).normalize();
      const up = pos.clone().normalize(); // outward from cube
      const right = new THREE.Vector3().crossVectors(forward, up).normalize();
      const correctedUp = new THREE.Vector3().crossVectors(right, forward).normalize();
      const m = new THREE.Matrix4().makeBasis(right, correctedUp, forward.negate());
      flock.group.quaternion.setFromRotationMatrix(m);
      // Visibility + wing flapping
      for (const bird of flock.birds) {
        const bmat = bird.material as THREE.MeshBasicMaterial;
        bmat.opacity = dayFactor > 0.2 ? dayFactor * 0.7 : 0;
        // Wing flap via Y scale oscillation
        const wingPhase = bird.userData.wingPhase + elapsed * bird.userData.wingSpeed;
        bird.scale.y = 0.4 + Math.abs(Math.sin(wingPhase)) * 0.6;
      }
    }

    // === Clouds orbit around random axes ===
    for (const cloud of this.clouds.children) {
      const axis = cloud.userData.orbitAxis as THREE.Vector3;
      const speed = cloud.userData.orbitSpeed as number;
      // Rotate position around the axis
      const q = new THREE.Quaternion().setFromAxisAngle(axis, speed * dt);
      cloud.position.applyQuaternion(q);
      // Keep facing outward
      cloud.lookAt(0, 0, 0);
      cloud.rotateX(Math.PI / 2);
      (cloud as THREE.Group).children.forEach((c) => {
        const m = (c as THREE.Mesh).material as THREE.MeshBasicMaterial;
        m.opacity = THREE.MathUtils.lerp(0.15, 0.6, t);
      });
    }
  }

  private spawnShootingStar(): void {
    // Random start position on the sky sphere
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.PI * 0.15 + Math.random() * Math.PI * 0.35; // upper sky
    const r = 14;
    const start = new THREE.Vector3(
      r * Math.sin(phi) * Math.cos(theta),
      r * Math.cos(phi),
      r * Math.sin(phi) * Math.sin(theta)
    );

    // Streak direction (roughly downward + sideways)
    const vel = new THREE.Vector3(
      (Math.random() - 0.5) * 15,
      -8 - Math.random() * 6,
      (Math.random() - 0.5) * 15
    );

    // Elongated mesh for the streak
    const geo = new THREE.CylinderGeometry(0.08, 0, 2.5, 4);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(start);
    // Orient along velocity
    const dir = vel.clone().normalize();
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);

    this.group.add(mesh);
    const maxLife = 0.5 + Math.random() * 0.8;
    this.shootingStars.push({ mesh, vel, life: maxLife, maxLife });
  }

  get dayFactor(): number {
    const sunAngle = this.dayTime * Math.PI * 2;
    return Math.max(0, Math.cos(sunAngle));
  }
}
