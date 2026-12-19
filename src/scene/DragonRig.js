import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import {
  createDragonScaleTextures,
  createWingMembraneTextures,
} from './textures.js';

/**
 * Generates a watertight, outward-wound, twist-free sculpted organic lofted mesh along a 3D spine curve.
 * Guarantees deterministic anatomical axes (cos = left/right, sin = dorsal +Y / ventral -Y),
 * strictly outward (+1) triangle normals, and smoothly rounded closed end caps so no angle is ever see-through.
 */
function createSculptedLoft(curve, radiusFn, tubularSegs = 32, radialSegs = 18, shapeFn = null, uvRepeatY = 2.8, closedCaps = true) {
  const positions = [];
  const uvs = [];
  const indices = [];

  const pt = new THREE.Vector3();
  const v = new THREE.Vector3();
  const worldUp = new THREE.Vector3(0, 1, 0);
  const altUp = new THREE.Vector3(0, 0, 1);

  // Build deterministic twist-free orthonormal frames (R, U, T) where R x U = +T
  const tangents = [];
  const rights = [];
  const ups = [];
  let prevU = null;

  for (let i = 0; i <= tubularSegs; i++) {
    const t = i / tubularSegs;
    const T = curve.getTangentAt(t).normalize();
    const R = new THREE.Vector3();
    const U = new THREE.Vector3();

    if (Math.abs(T.y) < 0.92) {
      // Non-vertical anatomical segment: keep U locked to world +Y (dorsal up, ventral down)
      R.crossVectors(worldUp, T).normalize();
      U.crossVectors(T, R).normalize();
    } else if (prevU) {
      // Smooth parallel transport through vertical bends (horns, claws, limbs)
      U.copy(prevU).addScaledVector(T, -prevU.dot(T));
      if (U.lengthSq() < 1e-6) {
        U.copy(altUp).addScaledVector(T, -altUp.dot(T));
      }
      U.normalize();
      R.crossVectors(U, T).normalize();
      U.crossVectors(T, R).normalize();
    } else {
      R.crossVectors(altUp, T).normalize();
      U.crossVectors(T, R).normalize();
    }

    prevU = U.clone();
    tangents.push(T);
    rights.push(R);
    ups.push(U);
  }

  const pushRing = (center, R, U, t, scaleFactor, uvV) => {
    const rBase = radiusFn(t);
    for (let j = 0; j <= radialSegs; j++) {
      const s = j / radialSegs;
      const angle = s * Math.PI * 2;
      const cosA = Math.cos(angle);
      const sinA = Math.sin(angle);

      let rx = typeof rBase === 'number' ? rBase : rBase[0];
      let ry = typeof rBase === 'number' ? rBase : rBase[1];

      if (shapeFn) {
        const mod = shapeFn(t, angle, rx, ry);
        rx = mod[0];
        ry = mod[1];
      }

      rx = Math.max(0.0005, rx * scaleFactor);
      ry = Math.max(0.0005, ry * scaleFactor);

      v.copy(center)
        .addScaledVector(R, cosA * rx)
        .addScaledVector(U, sinA * ry);
      positions.push(v.x, v.y, v.z);
      uvs.push(s * 1.4, uvV);
    }
  };

  const row = radialSegs + 1;
  const connectRings = (ringA, ringB) => {
    for (let j = 0; j < radialSegs; j++) {
      const a = ringA * row + j;
      const b = ringB * row + j;
      const c = ringB * row + (j + 1);
      const d = ringA * row + (j + 1);
      // Outward winding: (d - a) x (b - a) = U x T = +R (strictly +1 outward!)
      indices.push(a, d, b);
      indices.push(b, d, c);
    }
  };

  let ringCount = 0;

  // Optional rounded bevel ring at start (t = 0)
  const r0Raw = radiusFn(0);
  const r0Min = Math.min(typeof r0Raw === 'number' ? r0Raw : r0Raw[0], typeof r0Raw === 'number' ? r0Raw : r0Raw[1]);
  const startCenter = curve.getPointAt(0);
  const startBevelCenter = startCenter.clone().addScaledVector(tangents[0], -r0Min * 0.24);
  if (closedCaps && r0Min > 0.002) {
    pushRing(startBevelCenter, rights[0], ups[0], 0, 0.58, -0.08 * uvRepeatY);
    ringCount++;
  }

  const bodyStartRing = ringCount;
  for (let i = 0; i <= tubularSegs; i++) {
    const t = i / tubularSegs;
    curve.getPointAt(t, pt);
    pushRing(pt, rights[i], ups[i], t, 1.0, t * uvRepeatY);
    ringCount++;
  }
  const bodyEndRing = ringCount - 1;

  // Optional rounded bevel ring at end (t = 1, e.g., rounded dragon snout & chin tip!)
  const r1Raw = radiusFn(1);
  const r1Min = Math.min(typeof r1Raw === 'number' ? r1Raw : r1Raw[0], typeof r1Raw === 'number' ? r1Raw : r1Raw[1]);
  const endCenter = curve.getPointAt(1);
  const endBevelCenter = endCenter.clone().addScaledVector(tangents[tubularSegs], r1Min * 0.28);
  if (closedCaps && r1Min > 0.002) {
    pushRing(endBevelCenter, rights[tubularSegs], ups[tubularSegs], 1, 0.56, 1.08 * uvRepeatY);
    ringCount++;
  }

  for (let r = 0; r < ringCount - 1; r++) {
    connectRings(r, r + 1);
  }

  // Close watertight pole fans at both ends
  if (closedCaps) {
    // Start cap facing -T[0]
    const startPole = startCenter.clone().addScaledVector(tangents[0], -r0Min * 0.44);
    const startPoleIdx = positions.length / 3;
    positions.push(startPole.x, startPole.y, startPole.z);
    uvs.push(0.5, -0.15 * uvRepeatY);
    for (let j = 0; j < radialSegs; j++) {
      indices.push(j + 1, j, startPoleIdx);
    }

    // End cap facing +T[tubularSegs]
    const endPole = endCenter.clone().addScaledVector(tangents[tubularSegs], r1Min * 0.48);
    const endPoleIdx = positions.length / 3;
    positions.push(endPole.x, endPole.y, endPole.z);
    uvs.push(0.5, 1.15 * uvRepeatY);
    const lastRingOffset = (ringCount - 1) * row;
    for (let j = 0; j < radialSegs; j++) {
      indices.push(lastRingOffset + j, lastRingOffset + j + 1, endPoleIdx);
    }
  }

  // Keep references to bodyStartRing / bodyEndRing cleanly scoped
  void bodyStartRing;
  void bodyEndRing;

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Generates a high-segment billowed scalloped bat-wing membrane bay with organic torn edge notches.
 */
function createMembraneBay(curveA, curveB, segU = 20, segV = 16, scallopDepth = 0.28, notchPos = -1, camber = 0.22) {
  const positions = [];
  const uvs = [];
  const indices = [];
  const pA = new THREE.Vector3();
  const pB = new THREE.Vector3();
  const p = new THREE.Vector3();
  const dir = new THREE.Vector3();

  for (let i = 0; i <= segU; i++) {
    const u = i / segU;
    curveA.getPointAt(u, pA);
    curveB.getPointAt(u, pB);
    dir.subVectors(pB, pA);
    const span = Math.max(0.01, dir.length());
    const billow = Math.sin(u * Math.PI) * camber * Math.min(2.0, span * 0.42);

    for (let j = 0; j <= segV; j++) {
      const v = j / segV;
      const scallop = Math.sin(v * Math.PI) * scallopDepth * Math.pow(u, 1.75);
      // Organic jagged battle-worn tear notches along trailing membrane rim
      let tear = 0;
      if (notchPos > 0) {
        const d1 = Math.abs(v - notchPos);
        const d2 = Math.abs(v - (1.0 - notchPos * 0.72));
        if (d1 < 0.09 && u > 0.68) {
          tear += (1 - d1 / 0.09) * 0.16 * ((u - 0.68) / 0.32);
        }
        if (d2 < 0.06 && u > 0.78) {
          tear += (1 - d2 / 0.06) * 0.10 * ((u - 0.78) / 0.22);
        }
      }

      const uu = Math.max(0, u - scallop - tear);
      curveA.getPointAt(uu, pA);
      curveB.getPointAt(uu, pB);
      p.lerpVectors(pA, pB, v);
      // Taut leathery rippling folds perpendicular to membrane span
      const ripple = Math.sin(v * Math.PI * 5.0) * 0.025 * Math.sin(u * Math.PI);
      p.y += Math.sin(v * Math.PI) * billow + ripple;
      p.z -= Math.sin(v * Math.PI) * billow * 0.55;

      positions.push(p.x, p.y, p.z);
      uvs.push(v, uu);
    }
  }

  const row = segV + 1;
  for (let i = 0; i < segU; i++) {
    for (let j = 0; j < segV; j++) {
      const a = i * row + j;
      const b = (i + 1) * row + j;
      const c = (i + 1) * row + (j + 1);
      const d = i * row + (j + 1);
      indices.push(a, b, d);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Generates a curved organic horn / claw / osteoderm blade geometry aligned along +Y.
 */
function createCurvedBladeGeo(length, baseRadius, curveZ = 0.25, flattenX = 0.68, segs = 10, rad = 8) {
  const pts = [];
  for (let i = 0; i <= 4; i++) {
    const t = i / 4;
    pts.push(new THREE.Vector3(0, t * length, Math.pow(t, 1.85) * length * curveZ));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  return createSculptedLoft(
    curve,
    (t) => {
      const taper = Math.pow(1.0 - t * 0.96, 1.12);
      const rings = 1.0 + Math.sin(t * 26.0) * 0.045 * (1.0 - t);
      return [baseRadius * taper * flattenX * rings, baseRadius * taper * rings];
    },
    segs,
    rad,
    null,
    1.5
  );
}

/**
 * Injects stormy moonlight rim Fresnel, real-time fiery orange bounce light from the fire torrent,
 * and animated pulsing magma fissures directly into a MeshStandardMaterial via onBeforeCompile.
 */
function injectDragonLightingShader(material, sharedUniforms, options = {}) {
  const { rimStrength = 0.95, fireBounce = 1.35, magmaBoost = 1.0, isWing = false } = options;

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = sharedUniforms.uTime;
    shader.uniforms.uIgnition = sharedUniforms.uIgnition;
    shader.uniforms.uFirePos = sharedUniforms.uFirePos;
    shader.uniforms.uRimStrength = { value: rimStrength };
    shader.uniforms.uFireBounce = { value: fireBounce };
    shader.uniforms.uMagmaBoost = { value: magmaBoost };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vDragonWorldPos;
        varying vec3 vDragonWorldNormal;
        varying vec2 vDragonUv;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vec4 dwp = modelMatrix * vec4(transformed, 1.0);
        vDragonWorldPos = dwp.xyz;
        vDragonWorldNormal = normalize(mat3(modelMatrix) * objectNormal);
        vDragonUv = uv;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;
        uniform float uIgnition;
        uniform vec3 uFirePos;
        uniform float uRimStrength;
        uniform float uFireBounce;
        uniform float uMagmaBoost;
        varying vec3 vDragonWorldPos;
        varying vec3 vDragonWorldNormal;
        varying vec2 vDragonUv;`
      )
      .replace(
        '#include <opaque_fragment>',
        `
        // Use Three.js normal-mapped view-space normal + dark obsidian diffuseColor so scales keep sharp pitch-black contrast!
        vec3 Nv = normalize(normal);
        vec3 Vv = normalize(vViewPosition);
        vec3 Nw = normalize(vDragonWorldNormal);
        float fresnel = pow(1.0 - clamp(abs(dot(Nv, Vv)), 0.0, 1.0), 3.0);

        // 1. Crisp stormy silver-blue moonlight rim outlining horns, wings, and scale bevels
        float topRim = smoothstep(-0.2, 0.85, Nw.y) * 0.85 + 0.15;
        vec3 moonRim = vec3(0.36, 0.52, 0.78) * fresnel * topRim * uRimStrength * 0.65;

        // 2. Real-time flickering fiery orange rim & bounce light modulated by obsidian albedo (ZERO washed-out caramel plastic!)
        vec3 toFire = uFirePos - vDragonWorldPos;
        float fireDist = max(1.2, length(toFire));
        vec3 fireDir = toFire / fireDist;
        float atten = 1.0 / (1.0 + fireDist * fireDist * 0.095);
        float flick = 0.88 + 0.12 * sin(uTime * 23.0 + vDragonWorldPos.x * 2.5);
        float roarPower = 0.14 + smoothstep(0.06, 0.94, uIgnition) * 1.45;
        ${
          isWing
            ? `
        // Deep blood-crimson to molten amber backlit subsurface wing glow preserving dark charred borders
        float trans = (0.35 + 0.65 * abs(dot(Nw, fireDir))) * atten;
        float edgeMask = sin(clamp(vDragonUv.x, 0.0, 1.0) * 3.14159) * pow(sin(clamp(vDragonUv.y, 0.0, 1.0) * 3.14159), 0.65);
        vec3 sssCol = mix(vec3(0.62, 0.05, 0.004), vec3(1.0, 0.26, 0.015), edgeMask);
        outgoingLight += diffuseColor.rgb * sssCol * trans * (0.28 + edgeMask * 1.15) * roarPower * flick * uFireBounce;
        outgoingLight += moonRim * 0.45;
            `
            : `
        float fireDiff = clamp(dot(Nw, fireDir), 0.0, 1.0);
        float fireRim = fresnel * clamp(dot(Nw, fireDir) + 0.25, 0.0, 1.0);
        // Multiply diffuse bounce by dark charcoal diffuseColor so obsidian scales stay DARK with blazing orange specular rims!
        vec3 fireBounceCol = (diffuseColor.rgb * fireDiff * 1.45 + vec3(0.65, 0.18, 0.015) * fireRim * 1.35) * vec3(1.0, 0.42, 0.08) * atten * roarPower * flick * uFireBounce;

        // Subtle molten heartbeat deep inside chest/throat fissures
        float heartDist = length(vDragonWorldPos - vec3(0.75, 0.12, 0.35));
        float chestFurnace = smoothstep(2.2, 0.35, heartDist) * uMagmaBoost;
        float pulse = 0.72 + 0.28 * sin(uTime * 3.2 - vDragonWorldPos.y * 2.2);
        vec3 furnaceGlow = diffuseColor.rgb * vec3(1.0, 0.22, 0.01) * chestFurnace * (0.08 + uIgnition * 0.32) * pulse;

        outgoingLight += moonRim + fireBounceCol + furnaceGlow;
            `
        }
        #include <opaque_fragment>
        `
      );
  };
  material.customProgramCacheKey = () => `dragon_lit_${isWing ? 'w' : 's'}_${rimStrength}_${fireBounce}`;
}

/**
 * Fiery glowing molten reptilian slit-pupil eye shader.
 */
function createEyeMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uIgnition: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uIgnition;
      varying vec2 vUv;

      void main() {
        vec2 p = vUv - 0.5;
        float pupil = smoothstep(0.028, 0.064, abs(p.x * 2.25)) + smoothstep(0.24, 0.34, abs(p.y));
        float iris = smoothstep(0.45, 0.04, length(p));
        float pulse = 0.90 + 0.10 * sin(uTime * 5.2);

        vec3 outer = vec3(0.85, 0.07, 0.002);
        vec3 mid = vec3(1.0, 0.42, 0.015);
        vec3 core = vec3(1.0, 0.88, 0.26);

        vec3 col = mix(outer, mid, iris);
        col = mix(col, core, pow(iris, 2.4));
        col *= clamp(pupil, 0.02, 1.0);
        float intensity = (1.35 + 1.05 * uIgnition) * pulse;
        gl_FragColor = vec4(col * intensity, 1.0);
      }
    `,
  });
}

/**
 * Helper to batch dozens of spikes / fangs / armored chest scutes into a single InstancedMesh!
 */
function addInstancedDetails(parent, geo, mat, transforms) {
  if (!transforms.length) return null;
  const inst = new THREE.InstancedMesh(geo, mat, transforms.length);
  const dummy = new THREE.Object3D();
  transforms.forEach((tr, i) => {
    dummy.position.copy(tr.pos);
    if (tr.quat) {
      dummy.quaternion.copy(tr.quat);
    } else if (tr.rot) {
      dummy.rotation.copy(tr.rot);
    } else {
      dummy.rotation.set(0, 0, 0);
    }
    if (tr.scale instanceof THREE.Vector3) {
      dummy.scale.copy(tr.scale);
    } else {
      dummy.scale.setScalar(tr.scale ?? 1);
    }
    dummy.updateMatrix();
    inst.setMatrixAt(i, dummy.matrix);
  });
  inst.instanceMatrix.needsUpdate = true;
  inst.castShadow = true;
  inst.receiveShadow = true;
  parent.add(inst);
  return inst;
}

/**
 * Builds an articulated, gnarly, heavily muscled clawed dragon hand/foot gripping onto rock ridges.
 */
function createSculptedClawFoot(scaleMat, hornMat, size = 1.0) {
  const foot = new THREE.Group();

  // Armored gnarled metacarpal wrist/knuckle ridge (NOT a smooth oval ball!)
  const palmCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.14 * size, -0.06 * size),
    new THREE.Vector3(0, 0.02 * size, 0.08 * size),
    new THREE.Vector3(0, -0.04 * size, 0.20 * size),
  ]);
  const palm = new THREE.Mesh(
    createSculptedLoft(palmCurve, (t) => [0.24 * size * (1.0 - t * 0.2), 0.13 * size * (1.0 - t * 0.25)], 8, 10),
    scaleMat
  );
  palm.castShadow = true;
  palm.receiveShadow = true;
  foot.add(palm);

  // 4 thick articulated reptilian fingers with joint knuckles and vicious curved talons
  const toeAngles = [-0.66, -0.22, 0.22, 0.68];
  const toeLens = [0.56, 0.70, 0.65, 0.52];
  const talonGeo = createCurvedBladeGeo(0.42 * size, 0.072 * size, 0.72, 0.65, 9, 8);

  toeAngles.forEach((ang, idx) => {
    const toePivot = new THREE.Group();
    toePivot.rotation.y = ang;
    const len = toeLens[idx] * size;

    const fingerCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.04 * size, 0.08 * size),
      new THREE.Vector3(0, 0.01 * size, len * 0.42),
      new THREE.Vector3(0, -0.14 * size, len * 0.80),
      new THREE.Vector3(0, -0.28 * size, len),
    ]);
    const finger = new THREE.Mesh(
      createSculptedLoft(
        fingerCurve,
        (t) => {
          const knuckle = 1.0 + Math.sin(t * Math.PI * 3.0) * 0.18;
          return (0.098 - t * 0.04) * size * knuckle;
        },
        10,
        9
      ),
      scaleMat
    );
    finger.castShadow = true;
    finger.receiveShadow = true;
    toePivot.add(finger);

    const talon = new THREE.Mesh(talonGeo, hornMat);
    talon.position.set(0, -0.28 * size, len);
    talon.rotation.x = Math.PI * 0.78;
    talon.castShadow = true;
    toePivot.add(talon);

    foot.add(toePivot);
  });

  // Heavy rear thumb dewclaw spur
  const dewClaw = new THREE.Mesh(talonGeo, hornMat);
  dewClaw.position.set(0, 0.02 * size, -0.22 * size);
  dewClaw.rotation.set(-Math.PI * 0.66, 0, 0);
  dewClaw.scale.setScalar(0.85);
  foot.add(dewClaw);

  return foot;
}

/**
 * Generates instanced dorsal spine fin blades + dual flanking osteoderm ridge spikes along a curve.
 */
function buildSpineArmorTransforms(curve, count, sizeFn, tiltBack = 0.72, tStart = 0.04, tEnd = 0.96, sideSpikes = false) {
  const transforms = [];
  const pt = new THREE.Vector3();
  const tan = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);

  for (let i = 0; i < count; i++) {
    const t = tStart + (tEnd - tStart) * (i / Math.max(1, count - 1));
    curve.getPointAt(t, pt);
    curve.getTangentAt(t, tan);
    const sz = sizeFn(t);

    const quat = new THREE.Quaternion().setFromUnitVectors(
      up,
      new THREE.Vector3(-tan.x * tiltBack, 1.0, -tan.z * tiltBack).normalize()
    );
    transforms.push({
      pos: pt.clone(),
      quat,
      scale: new THREE.Vector3(sz * 0.56, sz * 1.15, sz * 1.15),
    });

    if (sideSpikes && i % 2 === 0) {
      for (const s of [-1, 1]) {
        const sQuat = new THREE.Quaternion().setFromUnitVectors(
          up,
          new THREE.Vector3(s * 0.85 - tan.x * 0.45, 0.62, -tan.z * 0.65).normalize()
        );
        transforms.push({
          pos: pt.clone().add(new THREE.Vector3(s * sz * 0.42, -sz * 0.25, 0)),
          quat: sQuat,
          scale: new THREE.Vector3(sz * 0.38, sz * 0.72, sz * 0.72),
        });
      }
    }
  }
  return transforms;
}

/**
 * Generates curved overlapping ventral armor scutes along the throat & chest sternum.
 */
function buildVentralScuteTransforms(curve, count, widthFn, tStart = 0.08, tEnd = 0.94) {
  const transforms = [];
  const pt = new THREE.Vector3();
  const tan = new THREE.Vector3();
  const forward = new THREE.Vector3(0, 0, 1);

  for (let i = 0; i < count; i++) {
    const t = tStart + (tEnd - tStart) * (i / Math.max(1, count - 1));
    curve.getPointAt(t, pt);
    curve.getTangentAt(t, tan);
    const w = widthFn(t);
    const quat = new THREE.Quaternion().setFromUnitVectors(forward, tan.clone().normalize());
    transforms.push({
      pos: pt.clone(),
      quat,
      scale: new THREE.Vector3(w, w * 0.34, w * 0.56),
    });
  }
  return transforms;
}

/**
 * Builds one monumental cathedral-arch bat wing with gnarled muscular arms, thumb claw,
 * ribbed bony finger struts, and high-segment scalloped backlit membranes.
 */
function buildWingAssembly(side, scaleMat, hornMat, membraneMat) {
  const wingPivot = new THREE.Group();
  wingPivot.name = side > 0 ? 'Wing_L' : 'Wing_R';
  const s = side;

  const shoulderPos = new THREE.Vector3(0, 0, 0);
  const elbowPos = new THREE.Vector3(s * 1.15, 0.96, -0.58);
  const wristPos = new THREE.Vector3(s * 2.02, 2.52, -0.18);

  // Heavy muscular upper arm & wing forearm with armored wrist joint
  const armCurve = new THREE.CatmullRomCurve3([shoulderPos, elbowPos, wristPos]);
  const armMesh = new THREE.Mesh(
    createSculptedLoft(
      armCurve,
      (t) => {
        const elbowBulge = Math.exp(-Math.pow((t - 0.5) * 4.5, 2.0)) * 0.06;
        return (0.24 - t * 0.08 + elbowBulge);
      },
      24,
      12
    ),
    scaleMat
  );
  armMesh.castShadow = true;
  armMesh.receiveShadow = true;
  wingPivot.add(armMesh);

  // Sharp curved elbow spur & massive wrist thumb talon
  const elbowSpur = new THREE.Mesh(createCurvedBladeGeo(0.55, 0.095, -0.35, 0.65), hornMat);
  elbowSpur.position.copy(elbowPos);
  elbowSpur.rotation.set(-0.95, 0, -s * 0.45);
  wingPivot.add(elbowSpur);

  const thumbClaw = new THREE.Mesh(createCurvedBladeGeo(0.88, 0.115, 0.52, 0.68), hornMat);
  thumbClaw.position.copy(wristPos);
  thumbClaw.rotation.set(0.42, 0, -s * 0.36);
  thumbClaw.castShadow = true;
  wingPivot.add(thumbClaw);

  // 4 sweeping cathedral-arch bat-wing finger struts
  const fingerTips = [
    new THREE.Vector3(s * 4.65, 3.25, -0.78),
    new THREE.Vector3(s * 4.35, 1.72, -1.42),
    new THREE.Vector3(s * 3.28, 0.48, -1.72),
    new THREE.Vector3(s * 2.02, -0.45, -1.65),
  ];

  const fingerCurves = fingerTips.map((tip, idx) => {
    const mid = new THREE.Vector3()
      .lerpVectors(wristPos, tip, 0.50)
      .add(new THREE.Vector3(s * (0.36 - idx * 0.05), 0.58 - idx * 0.11, 0.22));
    const c = new THREE.CatmullRomCurve3([wristPos, mid, tip]);
    const r0 = 0.11 - idx * 0.014;
    const bone = new THREE.Mesh(
      createSculptedLoft(c, (t) => r0 * (1.0 - t * 0.78), 18, 9),
      scaleMat
    );
    bone.castShadow = true;
    bone.receiveShadow = true;
    wingPivot.add(bone);

    const tipClaw = new THREE.Mesh(createCurvedBladeGeo(0.32, 0.038, 0.25, 0.65), hornMat);
    tipClaw.position.copy(tip);
    tipClaw.rotation.set(0.38, 0, -s * 1.18);
    wingPivot.add(tipClaw);
    return c;
  });

  // Flank anchor curve running down the muscular ribcage
  const flankCurve = new THREE.CatmullRomCurve3([
    shoulderPos.clone().add(new THREE.Vector3(s * 0.05, -0.14, -0.16)),
    new THREE.Vector3(s * 0.58, -0.52, -0.92),
    new THREE.Vector3(s * 0.52, -0.96, -1.58),
  ]);

  // Leading-edge patagium membrane
  const patagiumGeo = createMembraneBay(
    new THREE.CatmullRomCurve3([
      shoulderPos.clone().add(new THREE.Vector3(s * 0.06, -0.02, 0.1)),
      elbowPos.clone().add(new THREE.Vector3(0, -0.1, 0.06)),
      wristPos.clone(),
    ]),
    new THREE.CatmullRomCurve3([
      shoulderPos.clone().add(new THREE.Vector3(s * 0.04, -0.32, -0.22)),
      new THREE.Vector3(s * 0.85, 0.42, -0.52),
      wristPos.clone().add(new THREE.Vector3(-s * 0.18, -0.32, -0.16)),
    ]),
    12,
    10,
    0.04,
    -1,
    0.1
  );
  const patagium = new THREE.Mesh(patagiumGeo, membraneMat);
  patagium.castShadow = true;
  patagium.receiveShadow = true;
  wingPivot.add(patagium);

  // Scalloped translucent bat-wing bays with subtle tattered rim notches
  const bays = [
    { a: fingerCurves[0], b: fingerCurves[1], scallop: 0.26, notch: 0.44 },
    { a: fingerCurves[1], b: fingerCurves[2], scallop: 0.30, notch: 0.62 },
    { a: fingerCurves[2], b: fingerCurves[3], scallop: 0.28, notch: 0.36 },
    { a: fingerCurves[3], b: flankCurve, scallop: 0.24, notch: 0.52 },
  ];

  for (const bay of bays) {
    const mGeo = createMembraneBay(bay.a, bay.b, 20, 14, bay.scallop, bay.notch, 0.20 * s);
    const mesh = new THREE.Mesh(mGeo, membraneMat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    wingPivot.add(mesh);
  }

  return wingPivot;
}

/**
 * Constructs a heavily muscled, battle-scarred, high-detail Western volcanic fire dragon
 * with custom moonlight rim Fresnel, dynamic fire bounce, Sobel scale normals, and instanced armor.
 */
function buildProceduralDragon(sharedUniforms) {
  const root = new THREE.Group();
  root.name = 'ProceduralDragon';

  const scaleTex = createDragonScaleTextures(512);
  const wingTex = createWingMembraneTextures(512);

  const scaleMat = new THREE.MeshStandardMaterial({
    color: 0x2d2828,
    map: scaleTex.map,
    normalMap: scaleTex.normalMap,
    normalScale: new THREE.Vector2(2.25, 2.25),
    roughnessMap: scaleTex.roughnessMap,
    roughness: 0.62,
    metalness: 0.36,
    emissive: new THREE.Color(0xff3e04),
    emissiveMap: scaleTex.emissiveMap,
    emissiveIntensity: 0.55,
  });
  injectDragonLightingShader(scaleMat, sharedUniforms, {
    rimStrength: 0.88,
    fireBounce: 1.15,
    magmaBoost: 1.0,
    isWing: false,
  });

  // Glowing molten furnace throat & chest armor plate material
  const throatMat = new THREE.MeshStandardMaterial({
    color: 0x241a18,
    map: scaleTex.map,
    normalMap: scaleTex.normalMap,
    normalScale: new THREE.Vector2(2.4, 2.4),
    roughness: 0.58,
    metalness: 0.32,
    emissive: new THREE.Color(0xff4a06),
    emissiveMap: scaleTex.emissiveMap,
    emissiveIntensity: 1.55,
  });
  injectDragonLightingShader(throatMat, sharedUniforms, {
    rimStrength: 0.45,
    fireBounce: 1.25,
    magmaBoost: 2.2,
    isWing: false,
  });

  // Dark weathered volcanic obsidian horn/spike/talon material
  const hornMat = new THREE.MeshStandardMaterial({
    color: 0x282220,
    normalMap: scaleTex.normalMap,
    normalScale: new THREE.Vector2(0.95, 0.95),
    roughness: 0.52,
    metalness: 0.22,
  });
  injectDragonLightingShader(hornMat, sharedUniforms, {
    rimStrength: 1.05,
    fireBounce: 0.95,
    magmaBoost: 0.0,
    isWing: false,
  });

  // Aged charred ivory fang material
  const fangMat = new THREE.MeshStandardMaterial({
    color: 0x8f7d67,
    roughness: 0.48,
    metalness: 0.08,
    emissive: new THREE.Color(0x3a0e02),
    emissiveIntensity: 0.04,
  });

  // Deep recessed internal molten gullet glow
  const magmaCoreMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(1.05, 0.24, 0.01),
  });

  // Translucent backlit leathery bat-wing membrane material (deep blood-crimson veins -> fiery orange SSS)
  const membraneMat = new THREE.MeshStandardMaterial({
    color: 0x4a2216,
    map: wingTex.map,
    normalMap: wingTex.normalMap,
    normalScale: new THREE.Vector2(1.65, 1.65),
    roughness: 0.74,
    metalness: 0.08,
    emissive: new THREE.Color(0xff3203),
    emissiveMap: wingTex.emissiveMap,
    emissiveIntensity: 0.72,
    side: THREE.DoubleSide,
  });
  injectDragonLightingShader(membraneMat, sharedUniforms, {
    rimStrength: 0.55,
    fireBounce: 1.25,
    magmaBoost: 0.0,
    isWing: true,
  });

  const eyeMat = createEyeMaterial();

  // Broad triangular swept dorsal fin plates (thick organic silhouette — never thin toothpicks!)
  const spineBladeGeo = createCurvedBladeGeo(1.0, 0.24, -0.34, 0.36, 8, 7);
  const scuteGeo = new THREE.BoxGeometry(1.0, 0.48, 0.65, 3, 2, 2);
  // Gently round & ridge the scute plate
  {
    const p = scuteGeo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const y = p.getY(i);
      const z = p.getZ(i);
      const arch = -x * x * 0.35;
      p.setXYZ(i, x * (1.0 - z * 0.25), y + arch, z);
    }
    scuteGeo.computeVertexNormals();
  }
  const fangGeo = createCurvedBladeGeo(1.0, 0.17, 0.32, 0.78, 6, 6);

  // ---- CHEST / POWERFUL BARREL TORSO ----
  const chestBone = new THREE.Group();
  chestBone.name = 'Chest';
  chestBone.position.set(0, 0.36, 0);
  root.add(chestBone);

  const torsoCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.52, -1.78), // Muscular pelvis
    new THREE.Vector3(0, -0.18, -0.92), // Taut reptilian waist
    new THREE.Vector3(0, 0.26, 0.18),   // Massive ribcage
    new THREE.Vector3(0, 0.56, 1.05),   // Broad vaulted pectoral chest
  ]);
  const torsoGeo = createSculptedLoft(
    torsoCurve,
    (t) => [
      0.46 + Math.pow(Math.sin(t * Math.PI * 0.90), 0.72) * 0.58,
      0.40 + Math.pow(Math.sin(t * Math.PI * 0.85), 0.68) * 0.64,
    ],
    40,
    24,
    (t, ang, rx, ry) => {
      // Sculpt muscular ribcage, broad pectoral slabs, and dorsal spine ridge
      const dorsalKeel = Math.pow(Math.max(0, Math.sin(ang)), 5.0) * 0.12;
      const pecFlare = t > 0.55 ? Math.pow(Math.max(0, Math.abs(Math.cos(ang))), 2.2) * (t - 0.55) * 0.38 : 0;
      const ribRelief = Math.sin(t * Math.PI * 14.0) * 0.022 * Math.max(0, -Math.sin(ang));
      return [rx + pecFlare, ry + dorsalKeel + ribRelief];
    },
    3.5
  );
  const torso = new THREE.Mesh(torsoGeo, scaleMat);
  torso.castShadow = true;
  torso.receiveShadow = true;
  chestBone.add(torso);

  // Overlapping armored sternum chest plates glowing with molten crevices between scutes
  const sternumCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.52, -0.78),
    new THREE.Vector3(0, -0.34, 0.18),
    new THREE.Vector3(0, 0.06, 1.02),
    new THREE.Vector3(0, 0.42, 1.38),
  ]);
  addInstancedDetails(
    chestBone,
    scuteGeo,
    throatMat,
    buildVentralScuteTransforms(sternumCurve, 13, (t) => 0.48 + Math.sin(t * Math.PI) * 0.36)
  );

  // Heavy serrated dorsal spine crest + flanking armor spikes
  const backRidgeCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.10, -1.68),
    new THREE.Vector3(0, 0.38, -0.82),
    new THREE.Vector3(0, 0.92, 0.18),
    new THREE.Vector3(0, 1.06, 0.96),
  ]);
  addInstancedDetails(
    chestBone,
    spineBladeGeo,
    hornMat,
    buildSpineArmorTransforms(backRidgeCurve, 15, (t) => 0.36 + Math.sin(t * Math.PI) * 0.24, 0.78, 0.04, 0.96, true)
  );

  // ---- MASSIVE MUSCULAR CLAWED FORELIMBS GRIPPING THE OBSIDIAN CLIFF ----
  for (const s of [-1, 1]) {
    const legGroup = new THREE.Group();
    const shoulder = new THREE.Vector3(s * 0.74, 0.32, 0.78);
    const bicep = new THREE.Vector3(s * 1.08, -0.12, 0.68);
    const elbow = new THREE.Vector3(s * 1.12, -0.48, 0.48);
    const wrist = new THREE.Vector3(s * (s < 0 ? 0.98 : 0.86), -1.16, s < 0 ? 1.24 : 0.98);

    const limbCurve = new THREE.CatmullRomCurve3([shoulder, bicep, elbow, wrist]);
    const limb = new THREE.Mesh(
      createSculptedLoft(
        limbCurve,
        (t) => {
          const deltoid = Math.exp(-Math.pow((t - 0.12) * 4.5, 2.0)) * 0.18;
          const forearm = Math.exp(-Math.pow((t - 0.66) * 4.5, 2.0)) * 0.08;
          return 0.28 - t * 0.11 + deltoid + forearm;
        },
        24,
        16
      ),
      scaleMat
    );
    limb.castShadow = true;
    limb.receiveShadow = true;
    legGroup.add(limb);

    // Seamless organic shoulder-blade muscle curve + sharp elbow armor spikes (zero detached cylinder caps!)
    const elbowSpikes = [
      { pos: elbow.clone(), rot: new THREE.Euler(-1.05, 0, -s * 0.58), scale: 0.44 },
      { pos: elbow.clone().add(new THREE.Vector3(s * 0.04, 0.14, -0.06)), rot: new THREE.Euler(-1.25, 0, -s * 0.48), scale: 0.32 },
      { pos: shoulder.clone().add(new THREE.Vector3(s * 0.10, 0.18, -0.08)), rot: new THREE.Euler(-0.8, 0, -s * 0.68), scale: 0.34 },
    ];
    addInstancedDetails(legGroup, spineBladeGeo, hornMat, elbowSpikes);

    const foot = createSculptedClawFoot(scaleMat, hornMat, 1.18);
    foot.position.copy(wrist).add(new THREE.Vector3(0, -0.02, 0.06));
    foot.rotation.set(0.24, s * -0.14, 0);
    legGroup.add(foot);

    chestBone.add(legGroup);
  }

  // ---- POWERFUL CROUCHED HINDLIMBS PLANTED ON VOLCANIC CREST ----
  for (const s of [-1, 1]) {
    const hip = new THREE.Vector3(s * 0.56, -0.36, -1.12);
    const knee = new THREE.Vector3(s * 0.94, -0.58, -0.78);
    const hock = new THREE.Vector3(s * 0.78, -1.26, -1.42);
    const ankle = new THREE.Vector3(s * 0.80, -1.72, -1.04);

    const hindCurve = new THREE.CatmullRomCurve3([hip, knee, hock, ankle]);
    const hind = new THREE.Mesh(
      createSculptedLoft(
        hindCurve,
        (t) => {
          const thigh = Math.exp(-Math.pow((t - 0.15) * 3.8, 2.0)) * 0.16;
          return 0.30 * (1.0 - t * 0.56) + thigh;
        },
        22,
        14
      ),
      scaleMat
    );
    hind.castShadow = true;
    hind.receiveShadow = true;
    chestBone.add(hind);

    const kneeSpur = new THREE.Mesh(createCurvedBladeGeo(0.42, 0.08, -0.3), hornMat);
    kneeSpur.position.copy(knee);
    kneeSpur.rotation.set(0.65, 0, -s * 0.55);
    chestBone.add(kneeSpur);

    const hindFoot = createSculptedClawFoot(scaleMat, hornMat, 1.05);
    hindFoot.position.copy(ankle);
    hindFoot.rotation.set(0.18, s * -0.10, 0);
    chestBone.add(hindFoot);
  }

  // ---- LONG SPIKED SERPENTINE TAIL CURLING HIGH ON RIGHT ----
  const tailPivot = new THREE.Group();
  tailPivot.name = 'Tail';
  tailPivot.position.set(0, -0.48, -1.68);
  chestBone.add(tailPivot);

  const tailCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.45, -0.45, -1.35),
    new THREE.Vector3(1.32, -0.25, -2.75),
    new THREE.Vector3(1.85, 0.78, -3.78),
    new THREE.Vector3(1.38, 1.78, -4.08),
    new THREE.Vector3(0.75, 2.15, -3.65),
  ]);
  const tailMesh = new THREE.Mesh(
    createSculptedLoft(tailCurve, (t) => 0.42 * Math.pow(1.0 - t * 0.88, 1.08), 38, 14),
    scaleMat
  );
  tailMesh.castShadow = true;
  tailMesh.receiveShadow = true;
  tailPivot.add(tailMesh);

  const tailRidgeCurve = new THREE.CatmullRomCurve3(
    tailCurve.getPoints(12).map((p, i) => p.clone().add(new THREE.Vector3(0, 0.34 * (1 - i / 13), 0)))
  );
  addInstancedDetails(
    tailPivot,
    spineBladeGeo,
    hornMat,
    buildSpineArmorTransforms(tailRidgeCurve, 22, (t) => 0.34 * (1.0 - t * 0.62), 0.9, 0.04, 0.92, false)
  );

  // Wicked curved tail-tip blade barb
  const spade = new THREE.Mesh(createCurvedBladeGeo(0.85, 0.16, 0.35, 0.36, 10, 8), hornMat);
  spade.position.set(0.75, 2.12, -3.62);
  spade.rotation.set(1.15, 0.48, 0.18);
  tailPivot.add(spade);

  // ---- MONUMENTAL SWEEPING CATHEDRAL-ARCH WINGS ----
  // Wing_L (viewer-right) sweeps cleanly below top navbar; Wing_R (viewer-left) flares wide behind horned head!
  const wingL = buildWingAssembly(1, scaleMat, hornMat, membraneMat);
  wingL.position.set(0.62, 0.62, 0.22);
  wingL.rotation.set(0.06, -0.34, -0.14);
  wingL.scale.setScalar(0.84);
  chestBone.add(wingL);

  const wingR = buildWingAssembly(-1, scaleMat, hornMat, membraneMat);
  wingR.position.set(-0.62, 0.64, 0.22);
  wingR.rotation.set(0.08, -0.52, 0.14);
  wingR.scale.setScalar(0.92);
  chestBone.add(wingR);

  // ---- THICK COILED MUSCULAR S-CURVED NECK (Neck -> NeckUpper -> Head) ----
  const neckBone = new THREE.Group();
  neckBone.name = 'Neck';
  neckBone.position.set(0, 0.62, 0.95);
  chestBone.add(neckBone);

  const neckLowerCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, 0.38, 0.42),
    new THREE.Vector3(0, 0.84, 0.62),
  ]);
  const neckLower = new THREE.Mesh(
    createSculptedLoft(
      neckLowerCurve,
      (t) => [0.46 - t * 0.08, 0.52 - t * 0.08],
      20,
      16,
      (t, ang, rx, ry) => {
        // Thick muscular lateral neck cords & dorsal spine crest
        const cord = Math.pow(Math.abs(Math.cos(ang)), 3.0) * 0.055;
        return [rx + cord, ry];
      }
    ),
    scaleMat
  );
  neckLower.castShadow = true;
  neckLower.receiveShadow = true;
  neckBone.add(neckLower);

  // Glowing segmented armored throat scutes on lower neck
  const neckThroat1 = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.22, 0.24),
    new THREE.Vector3(0, 0.18, 0.68),
    new THREE.Vector3(0, 0.66, 0.92),
  ]);
  addInstancedDetails(
    neckBone,
    scuteGeo,
    throatMat,
    buildVentralScuteTransforms(neckThroat1, 8, (t) => 0.44 - t * 0.08)
  );

  const neckRidge1 = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.38, -0.18),
    new THREE.Vector3(0, 0.72, 0.15),
    new THREE.Vector3(0, 1.12, 0.38),
  ]);
  addInstancedDetails(
    neckBone,
    spineBladeGeo,
    hornMat,
    buildSpineArmorTransforms(neckRidge1, 7, (t) => 0.34 + t * 0.06, 0.85, 0.08, 0.94, true)
  );

  const neckUpperBone = new THREE.Group();
  neckUpperBone.name = 'NeckUpper';
  neckUpperBone.position.set(0, 0.82, 0.58);
  neckBone.add(neckUpperBone);

  const neckUpperCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, 0.34, 0.28),
    new THREE.Vector3(0, 0.54, 0.68),
  ]);
  const neckUpper = new THREE.Mesh(
    createSculptedLoft(neckUpperCurve, (t) => [0.38 - t * 0.05, 0.42 - t * 0.05], 18, 16),
    scaleMat
  );
  neckUpper.castShadow = true;
  neckUpper.receiveShadow = true;
  neckUpperBone.add(neckUpper);

  const neckThroat2 = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.14, 0.22),
    new THREE.Vector3(0, 0.14, 0.52),
    new THREE.Vector3(0, 0.32, 0.82),
  ]);
  addInstancedDetails(
    neckUpperBone,
    scuteGeo,
    throatMat,
    buildVentralScuteTransforms(neckThroat2, 7, (t) => 0.36 - t * 0.06)
  );

  const neckRidge2 = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.32, -0.14),
    new THREE.Vector3(0, 0.64, 0.14),
    new THREE.Vector3(0, 0.84, 0.46),
  ]);
  addInstancedDetails(
    neckUpperBone,
    spineBladeGeo,
    hornMat,
    buildSpineArmorTransforms(neckRidge2, 6, (t) => 0.38 - t * 0.04, 0.88, 0.08, 0.92, true)
  );

  // ---- MASSIVE FEROCIOUS SCULPTED DRAGON HEAD ----
  const headBone = new THREE.Group();
  headBone.name = 'Head';
  headBone.position.set(0, 0.56, 0.64);
  neckUpperBone.add(headBone);

  // Sculpted wide armored cranium + smoothly tapered reptilian snout + flared glowing nostrils
  const skullCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.08, -0.24),
    new THREE.Vector3(0, 0.22, 0.25),
    new THREE.Vector3(0, 0.12, 0.86),
    new THREE.Vector3(0, 0.00, 1.44),
  ]);
  const skull = new THREE.Mesh(
    createSculptedLoft(
      skullCurve,
      (t) => [
        0.50 * (1.0 - Math.pow(t, 1.05) * 0.68),
        0.40 * (1.0 - Math.pow(t, 1.15) * 0.68),
      ],
      28,
      20,
      (t, ang, rx, ry) => {
        const isTop = Math.sin(ang) > 0.2;
        const isSide = Math.abs(Math.cos(ang)) > 0.68;
        const browOverhang = (t > 0.18 && t < 0.48 && isTop) ? 0.085 : 0;
        const socketDip = (t > 0.24 && t < 0.44 && isSide && Math.sin(ang) > -0.1 && Math.sin(ang) < 0.45) ? -0.065 : 0;
        const cheekFlare = (t < 0.36 && isSide) ? 0.12 : 0;
        const nostrilFlare = (t > 0.78 && t < 0.96 && isTop) ? 0.055 : 0;
        const snoutBridge = (t > 0.42 && Math.sin(ang) > 0.72) ? 0.048 : 0;
        return [rx + cheekFlare + socketDip, ry + browOverhang + nostrilFlare + snoutBridge];
      }
    ),
    scaleMat
  );
  skull.castShadow = true;
  skull.receiveShadow = true;
  headBone.add(skull);

  // Flared smoldering glowing nostrils sculpted atop the snout tip
  for (const s of [-1, 1]) {
    const nostrilRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.036, 0.016, 8, 12),
      hornMat
    );
    nostrilRing.position.set(s * 0.105, 0.095, 1.24);
    nostrilRing.rotation.set(Math.PI * 0.32, s * 0.48, 0);
    headBone.add(nostrilRing);

    const nostrilGlow = new THREE.Mesh(
      new THREE.SphereGeometry(0.024, 8, 8),
      magmaCoreMat
    );
    nostrilGlow.position.set(s * 0.098, 0.082, 1.23);
    headBone.add(nostrilGlow);
  }

  // Recessed glowing molten slit-pupil eyes, angry armored brow crests, massive crown horns, cheek frills & 18 upper fangs
  const headHornTransforms = [];
  const upperFangTransforms = [];

  for (const s of [-1, 1]) {
    // Angry overhanging sculpted brow horn ridge
    const browCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(s * 0.20, 0.34, 0.56),
      new THREE.Vector3(s * 0.36, 0.38, 0.28),
      new THREE.Vector3(s * 0.48, 0.48, -0.14),
    ]);
    const browRidge = new THREE.Mesh(
      createSculptedLoft(browCurve, (t) => [0.095 * (1.0 - t * 0.45), 0.075], 12, 9),
      hornMat
    );
    browRidge.castShadow = true;
    headBone.add(browRidge);

    // Recessed dark eye socket rim + glowing fiery slit-pupil eye seated proudly in the sculpted socket
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.072, 16, 14), eyeMat);
    eye.position.set(s * 0.36, 0.22, 0.42);
    eye.rotation.set(0, s * 0.48, 0);
    headBone.add(eye);

    // Monumental sweeping double-curved ribbed main crown horns
    const mainHornCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(s * 0.26, 0.36, 0.05),
      new THREE.Vector3(s * 0.58, 0.76, -0.45),
      new THREE.Vector3(s * 0.72, 1.28, -1.04),
      new THREE.Vector3(s * 0.58, 1.82, -1.24),
    ]);
    const mainHorn = new THREE.Mesh(
      createSculptedLoft(
        mainHornCurve,
        (t) => 0.145 * Math.pow(1.0 - t * 0.94, 0.92) * (1.0 + Math.sin(t * 42.0) * 0.09),
        28,
        12
      ),
      hornMat
    );
    mainHorn.castShadow = true;
    headBone.add(mainHorn);

    // Secondary swept temple crown horn
    const templeCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(s * 0.36, 0.22, -0.02),
      new THREE.Vector3(s * 0.72, 0.38, -0.48),
      new THREE.Vector3(s * 0.92, 0.66, -0.88),
    ]);
    const templeHorn = new THREE.Mesh(
      createSculptedLoft(templeCurve, (t) => 0.095 * (1.0 - t * 0.92) * (1.0 + Math.sin(t * 28.0) * 0.06), 18, 9),
      hornMat
    );
    templeHorn.castShadow = true;
    headBone.add(templeHorn);

    // Swept jagged cheek frill spikes (5 layered spikes flaring outward-back per cheek)
    for (let k = 0; k < 5; k++) {
      const len = 0.46 - k * 0.055;
      headHornTransforms.push({
        pos: new THREE.Vector3(s * (0.44 - k * 0.02), 0.14 - k * 0.065, -0.08 + k * 0.09),
        rot: new THREE.Euler(-1.35 + k * 0.08, s * (0.48 + k * 0.06), s * (-0.75 + k * 0.08)),
        scale: new THREE.Vector3(len * 0.55, len, len * 0.75),
      });
    }

    // Serrated upper snout ridge spikes & 9 curved interlocking upper fangs per side
    for (let f = 0; f < 9; f++) {
      const tz = 0.34 + f * 0.115;
      const isCanine = f === 1 || f === 6 || f === 7;
      const fangLen = isCanine ? 0.22 : 0.115 + (f % 2) * 0.035;
      const xOff = 0.31 - f * 0.017;
      upperFangTransforms.push({
        pos: new THREE.Vector3(s * xOff, -0.06 + (f > 6 ? 0.02 : 0), tz),
        rot: new THREE.Euler(Math.PI + 0.14, 0, s * -0.10),
        scale: new THREE.Vector3(fangLen * 0.65, fangLen, fangLen * 0.72),
      });
    }
  }

  // Prominent nasal bridge ridge horns running up the snout
  for (let n = 0; n < 4; n++) {
    headHornTransforms.push({
      pos: new THREE.Vector3(0, 0.22 - n * 0.032, 0.55 + n * 0.22),
      rot: new THREE.Euler(-0.55 - n * 0.12, 0, 0),
      scale: new THREE.Vector3(0.18, 0.26 - n * 0.03, 0.24),
    });
  }

  addInstancedDetails(headBone, spineBladeGeo, hornMat, headHornTransforms);
  addInstancedDetails(headBone, fangGeo, fangMat, upperFangTransforms);

  // Recessed molten inner throat palate (visible ONLY deep inside the open jaws during roar)
  const throatGlow = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 10), magmaCoreMat);
  throatGlow.position.set(0, -0.05, 0.14);
  throatGlow.scale.set(0.72, 0.45, 1.15);
  headBone.add(throatGlow);

  // ---- SCULPTED DARK ARMORED LOWER JAW (HINGED) ----
  const jawBone = new THREE.Group();
  jawBone.name = 'Jaw';
  jawBone.position.set(0, -0.08, 0.08);
  headBone.add(jawBone);

  // Sculpted horseshoe-shaped armored dark obsidian mandible (U-shaped jaw walls, dark inner mouth cavity!)
  const jawCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, -0.12),
    new THREE.Vector3(0, -0.08, 0.42),
    new THREE.Vector3(0, -0.10, 1.12),
  ]);
  const jawMesh = new THREE.Mesh(
    createSculptedLoft(
      jawCurve,
      (t) => [0.34 - t * 0.17, 0.16 - t * 0.06],
      18,
      14,
      (t, ang, rx, ry) => {
        // Concave inner gullet groove + angular chin keel underneath
        const keel = Math.sin(ang) < -0.5 ? 0.055 : 0;
        const innerDip = Math.sin(ang) > 0.3 ? -0.055 : 0;
        return [rx, ry + keel + innerDip];
      }
    ),
    scaleMat
  );
  jawMesh.castShadow = true;
  jawMesh.receiveShadow = true;
  jawBone.add(jawMesh);

  // Deep fiery inner gullet strip tucked neatly inside the dark mandible walls
  const tongue = new THREE.Mesh(
    createSculptedLoft(
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, -0.01, 0.08),
        new THREE.Vector3(0, -0.03, 0.42),
        new THREE.Vector3(0, -0.06, 0.72),
      ]),
      (t) => [0.095 * (1.0 - t * 0.72), 0.035],
      10,
      8
    ),
    magmaCoreMat
  );
  jawBone.add(tongue);

  // Jagged spiked dragon chin beard & 14 curved lower fangs
  const jawSpikeTransforms = [];
  const lowerFangTransforms = [];
  for (let c = 0; c < 5; c++) {
    const sz = 0.34 - c * 0.035;
    jawSpikeTransforms.push({
      pos: new THREE.Vector3(0, -0.19 + c * 0.012, 0.96 - c * 0.17),
      rot: new THREE.Euler(Math.PI - 0.38 - c * 0.08, 0, 0),
      scale: new THREE.Vector3(sz * 0.52, sz, sz * 0.72),
    });
  }
  for (const s of [-1, 1]) {
    jawSpikeTransforms.push({
      pos: new THREE.Vector3(s * 0.16, -0.16, 0.72),
      rot: new THREE.Euler(Math.PI - 0.42, s * 0.3, s * 0.45),
      scale: new THREE.Vector3(0.14, 0.28, 0.18),
    });
    for (let f = 0; f < 7; f++) {
      const tz = 0.28 + f * 0.125;
      const fangLen = f === 5 || f === 1 ? 0.185 : 0.105;
      lowerFangTransforms.push({
        pos: new THREE.Vector3(s * (0.24 - f * 0.018), 0.02, tz),
        rot: new THREE.Euler(-0.14, 0, s * 0.12),
        scale: new THREE.Vector3(fangLen * 0.62, fangLen, fangLen * 0.68),
      });
    }
  }
  addInstancedDetails(jawBone, spineBladeGeo, hornMat, jawSpikeTransforms);
  addInstancedDetails(jawBone, fangGeo, fangMat, lowerFangTransforms);

  // Mouth fire emission anchor placed cleanly between the roaring fangs
  const mouthAnchor = new THREE.Object3D();
  mouthAnchor.name = 'MouthAnchor';
  mouthAnchor.position.set(0, -0.06, 0.74);
  headBone.add(mouthAnchor);

  return {
    root,
    bones: {
      chest: chestBone,
      neck: neckBone,
      neckUpper: neckUpperBone,
      head: headBone,
      jaw: jawBone,
      wingL,
      wingR,
      tail: tailPivot,
    },
    mouthAnchor,
    materials: {
      scaleMat,
      throatMat,
      membraneMat,
      eyeMat,
      magmaCoreMat,
    },
    source: 'procedural',
    mixer: null,
  };
}

function findBoneByAliases(root, aliases) {
  let match = null;
  root.traverse((obj) => {
    if (match || (!obj.isBone && !obj.isObject3D)) return;
    const lower = obj.name.toLowerCase();
    for (const a of aliases) {
      if (lower === a || lower.includes(a)) {
        match = obj;
        break;
      }
    }
  });
  return match;
}

/**
 * Creates the articulated fire dragon rig, attempting `/models/dragon.glb` via manifest + GLTFLoader/DRACOLoader
 * and seamlessly activating the sculpted high-detail procedural dragon with custom rim/fire shaders.
 */
export async function createDragonRig(scene, onProgress = null) {
  const rigRoot = new THREE.Group();
  rigRoot.name = 'DragonRigRoot';
  // Perched heroically right-of-center atop the craggy volcanic cliff, facing viewer-left (-X, +Z)
  rigRoot.position.set(1.52, -0.76, -0.15);
  rigRoot.rotation.y = -1.16;
  scene.add(rigRoot);

  const sharedUniforms = {
    uTime: { value: 0 },
    uIgnition: { value: 0 },
    uFirePos: { value: new THREE.Vector3(-2.5, -0.6, 1.2) },
    uHeadYaw: { value: 0 },
    uHeadPitch: { value: 0 },
    uTailWag: { value: 0.025 },
    uTailPhase: { value: 0 },
  };

  let glbAttempted = false;
  let glbStatus = 'Sculpted Procedural Rig Active';
  let active = null;
  const rest = {};

  // Calibrated flickering warm orange PointLight illuminating face, fangs, wings, and cliff
  const mouthLight = new THREE.PointLight(0xff6214, 2.5, 18, 1.45);
  mouthLight.position.set(-0.25, -0.12, 1.6);

  const captureRest = (rig) => {
    rest.chest = rig.bones.chest ? rig.bones.chest.rotation.clone() : new THREE.Euler();
    rest.neck = rig.bones.neck ? rig.bones.neck.rotation.clone() : new THREE.Euler();
    rest.neckUpper = rig.bones.neckUpper ? rig.bones.neckUpper.rotation.clone() : new THREE.Euler();
    rest.head = rig.bones.head ? rig.bones.head.rotation.clone() : new THREE.Euler();
    rest.jaw = rig.bones.jaw ? rig.bones.jaw.rotation.clone() : new THREE.Euler();
    rest.wingL = rig.bones.wingL ? rig.bones.wingL.rotation.clone() : new THREE.Euler();
    rest.wingR = rig.bones.wingR ? rig.bones.wingR.rotation.clone() : new THREE.Euler();
    rest.tail = rig.bones.tail ? rig.bones.tail.rotation.clone() : new THREE.Euler();
    rest.chestPos = rig.bones.chest ? rig.bones.chest.position.clone() : new THREE.Vector3();
  };

  // Injects organic head/jaw/wing/tail deformation (WITH matching objectNormal rotation so PBR shading tracks motion!),
  // pulsing molten magma veins, cool moonlight Fresnel rim, and fiery orange bounce light on the sculpted GLB material.
  const injectGLBLivingShader = (material) => {
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = sharedUniforms.uTime;
      shader.uniforms.uIgnition = sharedUniforms.uIgnition;
      shader.uniforms.uFirePos = sharedUniforms.uFirePos;
      shader.uniforms.uHeadYaw = sharedUniforms.uHeadYaw;
      shader.uniforms.uHeadPitch = sharedUniforms.uHeadPitch;
      shader.uniforms.uTailWag = sharedUniforms.uTailWag;
      shader.uniforms.uTailPhase = sharedUniforms.uTailPhase;

      const deformHelpers = `
        uniform float uTime;
        uniform float uIgnition;
        uniform vec3 uFirePos;
        uniform float uHeadYaw;
        uniform float uHeadPitch;
        uniform float uTailWag;
        uniform float uTailPhase;

        vec3 applyHeadRot(vec3 v, float pitch, float yaw) {
          float cp = cos(pitch);
          float sp = sin(pitch);
          float cy = cos(yaw);
          float sy = sin(yaw);
          float py = v.y * cp - v.z * sp;
          float pz = v.y * sp + v.z * cp;
          float px = v.x * cy + pz * sy;
          pz = -v.x * sy + pz * cy;
          return vec3(px, py, pz);
        }

        vec3 applyWingRot(vec3 v, float ang, float wingSide) {
          float cf = cos(ang);
          float sf = sin(ang);
          return vec3(v.x * cf - v.y * sf * wingSide, v.x * sf * wingSide + v.y * cf, v.z);
        }

        vec3 deformDragonVertex(vec3 pos, inout vec3 norm) {
          float roarV = smoothstep(0.06, 0.96, uIgnition);

          // Exact raw GLB neck-to-head mask
          float headMask = smoothstep(0.34, 0.48, pos.z)
                         * smoothstep(-0.20, -0.05, pos.y)
                         * (1.0 - smoothstep(0.20, 0.36, abs(pos.x)));

          // Wing mask computed before head transform
          float wingSide = pos.x >= 0.0 ? 1.0 : -1.0;
          float wingDist = abs(pos.x);
          float wingMask = smoothstep(0.18, 0.38, wingDist) * (1.0 - smoothstep(0.32, 0.48, pos.z));

          vec3 outPos = pos;

          // 1. Head/neck tracking + anatomical skull-joint rotational jaw hinge
          if (headMask > 0.001) {
            vec3 jawPivot = vec3(0.0, -0.02, 0.45);
            float jawMask = smoothstep(-0.04, -0.10, pos.y) * smoothstep(0.45, 0.56, pos.z) * headMask;
            float jawAng = -jawMask * roarV * 0.26;
            if (jawMask > 0.001) {
              vec3 jp = outPos - jawPivot;
              float cj = cos(jawAng);
              float sj = sin(jawAng);
              outPos = jawPivot + vec3(jp.x, jp.y * cj - jp.z * sj, jp.y * sj + jp.z * cj);
              norm = vec3(norm.x, norm.y * cj - norm.z * sj, norm.y * sj + norm.z * cj);
            }
            vec3 neckPivot = vec3(0.0, 0.01, 0.41);
            outPos = neckPivot + applyHeadRot(outPos - neckPivot, uHeadPitch * headMask, uHeadYaw * headMask);
            norm = applyHeadRot(norm, uHeadPitch * headMask, uHeadYaw * headMask);
          }

          // 2. Shoulder-pivoted scroll-driven wing flapping + normal rotation
          if (wingMask > 0.001) {
            float scrollFlap = sin(uIgnition * 12.56637) * 0.28 + roarV * 0.22;
            float idleFlap = sin(uTime * 1.45) * 0.075;
            float tipLag = sin(uTime * 1.45 - wingDist * 1.9 + uIgnition * 6.0) * 0.045 * smoothstep(0.35, 0.94, wingDist);
            float flapAngle = (scrollFlap + idleFlap + tipLag) * wingMask;
            vec3 shPivot = vec3(wingSide * 0.20, 0.04, 0.0);
            outPos = shPivot + applyWingRot(outPos - shPivot, flapAngle, wingSide);
            norm = applyWingRot(norm, flapAngle, wingSide);
            outPos.z += wingMask * (sin(uIgnition * 12.56637) * 0.08 - roarV * 0.06);
          }

          // 3. Rhythmic chest breathing expansion
          float chestMask = exp(-dot(pos.xy * vec2(2.6, 2.2), pos.xy * vec2(2.6, 2.2))) * (1.0 - headMask);
          outPos *= 1.0 + chestMask * sin(uTime * 1.65) * 0.020;

          // 4. Random-interval sinuous tail swag + approximate yaw derivative rotated onto tail normal
          float tailMask = smoothstep(0.16, 0.60, -pos.z)
                         * (1.0 - smoothstep(0.09, 0.16, abs(pos.x)))
                         * (1.0 - smoothstep(-0.08, 0.04, pos.y));
          if (tailMask > 0.001) {
            float tailFlex = pow(tailMask, 1.35);
            float phase = uTailPhase - tailMask * 3.6;
            float whipWave = sin(phase);
            float idleDrift = sin(uTime * 0.85 - tailMask * 2.4) * 0.022;
            float dxTail = whipWave * uTailWag * tailFlex + idleDrift * tailFlex;
            outPos.x += dxTail;
            outPos.y += (abs(whipWave) * uTailWag * 0.36 + sin(uTailPhase * 0.5) * uTailWag * 0.14) * tailFlex;
            outPos.z += abs(dxTail) * 0.18 * tailMask;
            // Derivative d(dxTail)/d(-z) rotates tail normals cleanly around Y as tail curves
            float tailSlope = cos(phase) * uTailWag * tailMask * 2.2;
            float ct = cos(tailSlope);
            float st = sin(tailSlope);
            norm = vec3(norm.x * ct + norm.z * st, norm.y, -norm.x * st + norm.z * ct);
          }

          norm = normalize(norm);
          return outPos;
        }
      `;

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          ${deformHelpers}
          varying vec3 vGlbWorldPos;
          varying vec3 vGlbWorldNorm;`
        )
        .replace(
          '#include <beginnormal_vertex>',
          `#include <beginnormal_vertex>
          vec3 _tmpNorm = objectNormal;
          deformDragonVertex(position, _tmpNorm);
          objectNormal = _tmpNorm;`
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          vec3 _unusedNorm = vec3(0.0, 1.0, 0.0);
          transformed = deformDragonVertex(transformed, _unusedNorm);`
        )
        .replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>
          vec4 gwp = modelMatrix * vec4(transformed, 1.0);
          vGlbWorldPos = gwp.xyz;
          vGlbWorldNorm = normalize(mat3(modelMatrix) * objectNormal);`
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform float uTime;
          uniform float uIgnition;
          uniform vec3 uFirePos;
          varying vec3 vGlbWorldPos;
          varying vec3 vGlbWorldNorm;`
        )
        .replace(
          '#include <opaque_fragment>',
          `
          vec3 Nw = normalize(vGlbWorldNorm);
          vec3 Vw = normalize(cameraPosition - vGlbWorldPos);
          float fresnel = pow(1.0 - clamp(abs(dot(Nw, Vw)), 0.0, 1.0), 2.8);
          float roarF = smoothstep(0.05, 0.95, uIgnition);
          float flick = 0.88 + 0.12 * sin(uTime * 21.0 + vGlbWorldPos.x * 2.2);

          // Detect baked fiery-orange magma veins, glowing eyes, & thin backlit wing embers in the PBR baseColor!
          float warmth = max(0.0, diffuseColor.r - diffuseColor.b * 1.48);
          float veinMask = smoothstep(0.06, 0.34, warmth);
          float pulse = 0.78 + 0.22 * sin(uTime * 2.6 - vGlbWorldPos.y * 1.8);
          vec3 magmaGlow = vec3(1.0, 0.24, 0.015) * veinMask * (0.55 + roarF * 2.15) * pulse;

          // Cool stormy silver-blue moonlight rim outlining horns, wing edges, and obsidian ridges
          float topRim = smoothstep(-0.15, 0.88, Nw.y) * 0.85 + 0.15;
          vec3 moonRim = vec3(0.42, 0.60, 0.88) * fresnel * topRim * 0.68;

          // Tight fiery orange bounce light modulated by obsidian scale albedo (keeps scales dark charcoal with blazing rims!)
          vec3 toFire = uFirePos - vGlbWorldPos;
          float fDist = max(1.2, length(toFire));
          vec3 fDir = toFire / fDist;
          float fAtten = 1.0 / (1.0 + fDist * fDist * 0.085);
          float fDiff = clamp(dot(Nw, fDir), 0.0, 1.0);
          vec3 fireBounce = (diffuseColor.rgb * fDiff * 0.95 + vec3(0.95, 0.28, 0.02) * fresnel * 0.85) * fAtten * (0.08 + roarF * 0.95) * flick;

          outgoingLight += magmaGlow + moonRim + fireBounce;
          #include <opaque_fragment>
          `
        );
    };
    material.customProgramCacheKey = () => 'rodin_dragon_living_v3';
  };

  // Attempt loading custom sculpted `/models/dragon.glb` FIRST so zero flash of procedural fallback occurs
  const tryLoadCustomGLB = async () => {
    if (glbAttempted) return false;
    glbAttempted = true;
    try {
      const mRes = await fetch('./models/manifest.json');
      if (!mRes.ok) return false;
      const manifest = await mRes.json();
      if (!manifest || !manifest.hasCustomModel) return false;

      const modelUrl = manifest.modelPath || './models/dragon.glb';

      const dracoLoader = new DRACOLoader();
      dracoLoader.setDecoderPath('./draco/');
      const gltfLoader = new GLTFLoader();
      gltfLoader.setDRACOLoader(dracoLoader);

      const gltf = await new Promise((resolve, reject) => {
        gltfLoader.load(
          modelUrl,
          resolve,
          (xhr) => {
            if (onProgress && xhr.lengthComputable && xhr.total > 0) {
              onProgress(Math.min(1, xhr.loaded / xhr.total), 'Streaming sculpted wyrm...');
            }
          },
          reject
        );
      });
      const model = gltf.scene;
      model.traverse((node) => {
        if (node.isMesh) {
          node.castShadow = false; // Avoid re-rasterizing 100K shadow tris every frame on integrated GPUs
          node.receiveShadow = true;
          const mats = Array.isArray(node.material) ? node.material : [node.material];
          for (const mat of mats) {
            if (mat && mat.isMeshStandardMaterial) {
              mat.color.setHex(0xb8a6a0);
              mat.envMapIntensity = 0.85;
              mat.metalness = Math.min(0.45, mat.metalness ?? 0.25);
              mat.roughness = Math.max(0.44, mat.roughness ?? 0.64);
              mat.side = THREE.DoubleSide;
              injectGLBLivingShader(mat);
              mat.needsUpdate = true;
            }
          }
        }
      });

      // Normalize scale uniformly to monumental hero wingspan (11.2 units wide), center X/Z, ground feet onto cliff crest
      const rawBox = new THREE.Box3().setFromObject(model);
      const rawSize = new THREE.Vector3();
      const rawCenter = new THREE.Vector3();
      rawBox.getSize(rawSize);
      rawBox.getCenter(rawCenter);

      const targetSpan = 11.4;
      const normScale = targetSpan / Math.max(0.001, rawSize.x);
      model.scale.setScalar(normScale);
      model.position.set(
        -rawCenter.x * normScale,
        -rawBox.min.y * normScale,
        -rawCenter.z * normScale
      );

      // Expose normalized bounds for live calibration via debug handle
      const wrapper = new THREE.Group();
      wrapper.name = 'SculptedDragonGLB';
      wrapper.add(model);

      // Position perched heroically right-of-center; claws rest precisely on the leveled obsidian summit shelf at y=-1.98
      rigRoot.position.set(1.55, -2.02, -0.18);
      rigRoot.rotation.set(0, -0.52, 0);
      rigRoot.add(wrapper);

      const bones = {
        chest: findBoneByAliases(model, ['chest', 'spine', 'torso', 'upperbody']),
        neck: findBoneByAliases(model, ['neck_01', 'neckbase', 'neck']),
        neckUpper: findBoneByAliases(model, ['neck_02', 'neck_upper', 'neckmid']),
        head: findBoneByAliases(model, ['head', 'skull', 'cranium']),
        jaw: findBoneByAliases(model, ['jaw', 'mandible', 'lower_jaw']),
        wingL: findBoneByAliases(model, ['wing_l', 'leftwing', 'wing.l', 'l_wing']),
        wingR: findBoneByAliases(model, ['wing_r', 'rightwing', 'wing.r', 'r_wing']),
        tail: findBoneByAliases(model, ['tail_01', 'tail']),
      };

      let mouthAnchor = findBoneByAliases(model, ['mouthanchor', 'mouth']);
      if (!mouthAnchor) {
        mouthAnchor = new THREE.Object3D();
        mouthAnchor.name = 'MouthAnchor';
        // Exact measured open roaring mouth cavity center in wrapper local space (raw (0,-0.045,0.575) * 6.0243)
        mouthAnchor.position.set(0.01, 2.10, 3.47);
        wrapper.add(mouthAnchor);
      }

      let mixer = null;
      if (gltf.animations && gltf.animations.length > 0) {
        mixer = new THREE.AnimationMixer(model);
        mixer.clipAction(gltf.animations[0]).play();
      }

      mouthAnchor.add(mouthLight);

      // Subtle inner molten throat furnace glow nestled inside open jaws (enhances tight close-ups)
      const throatCoreMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(0.95, 0.28, 0.03),
        transparent: true,
        opacity: 0.48,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const throatCore = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 10), throatCoreMat);
      throatCore.scale.set(1.05, 0.72, 1.55);
      throatCore.position.set(0, 0.03, -0.22);
      mouthAnchor.add(throatCore);

      // Nostril world-tracking anchors matching flared snout vents (raw (±0.028, +0.005, 0.618))
      const nostrilL = new THREE.Object3D();
      const nostrilR = new THREE.Object3D();
      wrapper.add(nostrilL, nostrilR);

      active = {
        root: wrapper,
        bones,
        mouthAnchor,
        nostrilL,
        nostrilR,
        throatCoreMat,
        materials: null,
        source: 'glb',
        mixer,
      };
      captureRest(active);
      glbStatus = 'Hyper3D Rodin Gen-2.5 (50K PBR) Loaded';
      return true;
    } catch {
      return false;
    }
  };

  const loadedGLB = await tryLoadCustomGLB();
  if (!loadedGLB) {
    const procedural = buildProceduralDragon(sharedUniforms);
    rigRoot.add(procedural.root);
    procedural.mouthAnchor.add(mouthLight);
    active = procedural;
    captureRest(active);
  }

  const current = { headYaw: 0, headPitch: 0, jawOpen: 0.16 };
  // Random-interval predatory tail swag scheduler (calm idle drift punctuated by organic sweeping whip bursts)
  const tailState = {
    cooldown: 0.9, // Trigger first noticeable swag shortly after load so users see it immediately
    active: false,
    elapsed: 0,
    duration: 2.2,
    amp: 0.125,
    speed: 3.1,
    dir: 1,
    phase: 0,
    wag: 0.015,
  };
  const fireTargetDir = new THREE.Vector3(-0.78, -0.32, 0.54).normalize();
  const headWorldQuat = new THREE.Quaternion();
  const headForward = new THREE.Vector3();
  const tmpMouthPos = new THREE.Vector3();
  const tmpDir = new THREE.Vector3();
  // Exact GPU neck pivot & mouth offset inside wrapper space so fire tracks head rotation 1:1
  const glbNeckPivot = new THREE.Vector3(0.0, 2.43, 2.48);
  const glbMouthRel = new THREE.Vector3(0.01, 2.10 - 2.43, 3.47 - 2.48);
  const glbNostrilLRel = new THREE.Vector3(0.17, -0.03, 1.25);
  const glbNostrilRRel = new THREE.Vector3(-0.17, -0.03, 1.25);
  const glbHeadEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  const tmpMouthLocal = new THREE.Vector3();
  const tmpNostrilLocal = new THREE.Vector3();

  return {
    rigRoot,
    mouthLight,
    getStatus: () => glbStatus,
    getSource: () => active.source,
    getMappedBones: () =>
      active.source === 'glb' && !active.bones.head
        ? ['GPU_NeckPivot', 'GPU_Head', 'GPU_Jaw', 'GPU_Wings', 'GPU_Chest', 'GPU_Tail']
        : Object.entries(active.bones)
            .filter(([, b]) => Boolean(b))
            .map(([k]) => k),
    getTelemetry: () => ({
      headYawDeg: +(current.headYaw * (180 / Math.PI)).toFixed(1),
      headPitchDeg: +(current.headPitch * (180 / Math.PI)).toFixed(1),
      jawOpenDeg: +(current.jawOpen * (180 / Math.PI)).toFixed(1),
    }),
    getNostrilWorldPositions(outL, outR) {
      if (active.nostrilL && active.nostrilR) {
        active.nostrilL.updateWorldMatrix(true, false);
        active.nostrilR.updateWorldMatrix(true, false);
        active.nostrilL.getWorldPosition(outL);
        active.nostrilR.getWorldPosition(outR);
      } else {
        active.mouthAnchor.getWorldPosition(outL);
        outR.copy(outL);
        outL.y += 0.28;
        outR.y += 0.28;
        outL.x += 0.16;
        outR.x -= 0.16;
      }
    },
    getMouthWorldTransform(outPos, outDir, ignition) {
      active.mouthAnchor.updateWorldMatrix(true, false);
      active.mouthAnchor.getWorldPosition(outPos);
      active.mouthAnchor.getWorldQuaternion(headWorldQuat);
      if (active.source === 'glb' && !active.bones.head) {
        headForward.set(0, -0.22, 1.0).applyQuaternion(headWorldQuat).normalize();
        outDir.copy(headForward).lerp(fireTargetDir, 0.35 + 0.15 * ignition).normalize();
      } else {
        headForward.set(0, -0.34, 1.0).applyQuaternion(headWorldQuat).normalize();
        outDir.copy(headForward).lerp(fireTargetDir, 0.72 + 0.24 * ignition).normalize();
      }
    },
    update(time, dt, mouse, ignition) {
      if (active.mixer) {
        active.mixer.update(dt);
      }

      const charge = THREE.MathUtils.smoothstep(ignition, 0.0, 0.16);
      const roar = THREE.MathUtils.smoothstep(ignition, 0.12, 0.96);

      const trackWeight = 1.0 - roar * 0.35;
      const targetYaw = THREE.MathUtils.clamp(mouse.x * 0.48 * trackWeight, -0.48, 0.48);
      const targetPitch = THREE.MathUtils.clamp(-mouse.y * 0.30 * trackWeight + roar * 0.10, -0.28, 0.36);

      current.headYaw = THREE.MathUtils.lerp(current.headYaw, targetYaw, Math.min(1, dt * 7.5));
      current.headPitch = THREE.MathUtils.lerp(current.headPitch, targetPitch, Math.min(1, dt * 7.5));

      const idleSnarl = 0.14 + Math.sin(time * 1.45) * 0.03;
      const targetJaw = idleSnarl + charge * 0.20 + roar * 0.44;
      current.jawOpen = THREE.MathUtils.lerp(current.jawOpen, targetJaw, Math.min(1, dt * 7.5));

      const breath = Math.sin(time * 1.65);
      if (active.bones.chest) {
        active.bones.chest.position.y = rest.chestPos.y + breath * 0.036 - roar * 0.04;
        active.bones.chest.position.z = rest.chestPos.z + charge * 0.08 + roar * 0.14;
        active.bones.chest.rotation.x = rest.chest.x + breath * 0.022 + charge * 0.06 + roar * 0.09;
      }

      if (active.bones.neck) {
        active.bones.neck.rotation.y = rest.neck.y + current.headYaw * 0.34;
        active.bones.neck.rotation.x = rest.neck.x + current.headPitch * 0.26 + breath * 0.025 + charge * 0.05;
      }
      if (active.bones.neckUpper) {
        active.bones.neckUpper.rotation.y = rest.neckUpper.y + current.headYaw * 0.30;
        active.bones.neckUpper.rotation.x = rest.neckUpper.x + current.headPitch * 0.24 - roar * 0.06;
      }
      if (active.bones.head) {
        active.bones.head.rotation.y = rest.head.y + current.headYaw * 0.54;
        active.bones.head.rotation.x = rest.head.x + current.headPitch * 0.46;
      }
      if (active.bones.jaw) {
        active.bones.jaw.rotation.x = rest.jaw.x + current.jawOpen;
      }

      // Rhythmic muscular wing flexing & menacing flare as inferno builds
      const wingWave = Math.sin(time * 1.15);
      const wingFlare = roar * 0.15;
      if (active.bones.wingL) {
        active.bones.wingL.rotation.z = rest.wingL.z + wingWave * 0.055 + wingFlare * 0.55;
        active.bones.wingL.rotation.y = rest.wingL.y - wingWave * 0.035 - wingFlare * 0.42;
      }
      if (active.bones.wingR) {
        active.bones.wingR.rotation.z = rest.wingR.z - wingWave * 0.055 - wingFlare * 0.55;
        active.bones.wingR.rotation.y = rest.wingR.y + wingWave * 0.035 + wingFlare * 0.42;
      }

      // Advance random-interval tail swag burst envelope
      if (tailState.active) {
        tailState.elapsed += dt;
        const p = Math.min(1, tailState.elapsed / tailState.duration);
        // Smooth raised-sine ease-in/out whip burst
        const env = Math.sin(p * Math.PI);
        const burstAmp = tailState.amp * Math.pow(env, 0.85) * (1.0 + roar * 0.25);
        tailState.wag = THREE.MathUtils.lerp(tailState.wag, burstAmp, Math.min(1, dt * 8.0));
        tailState.phase += dt * tailState.speed * tailState.dir * (1.0 + roar * 0.25);
        if (p >= 1) {
          tailState.active = false;
          tailState.cooldown = (2.4 + Math.random() * 3.4) * (1.0 - roar * 0.35);
        }
      } else {
        tailState.wag = THREE.MathUtils.lerp(tailState.wag, 0.012, Math.min(1, dt * 3.5));
        tailState.phase += dt * 0.95 * tailState.dir;
        tailState.cooldown -= dt * (1.0 + roar * 0.45);
        if (tailState.cooldown <= 0) {
          tailState.active = true;
          tailState.elapsed = 0;
          tailState.duration = 1.9 + Math.random() * 1.5;
          tailState.amp = 0.095 + Math.random() * 0.06;
          tailState.speed = 2.6 + Math.random() * 1.5;
          tailState.dir = Math.random() < 0.5 ? -1 : 1;
        }
      }

      if (active.bones.tail) {
        const wagAmt = Math.sin(tailState.phase) * tailState.wag * 3.2;
        active.bones.tail.rotation.y = rest.tail.y + Math.sin(time * 0.92) * 0.08 + wagAmt;
        active.bones.tail.rotation.x = rest.tail.x + Math.cos(time * 0.72) * 0.045 + Math.abs(wagAmt) * 0.22;
      }

      // For un-rigged sculpted GLB mesh, rotate the actual GPU head/neck around neckPivot AND sync mouthAnchor 1:1!
      if (active.source === 'glb' && !active.bones.head) {
        glbHeadEuler.set(current.headPitch, current.headYaw, 0, 'YXZ');
        tmpMouthLocal.copy(glbMouthRel);
        tmpMouthLocal.y -= roar * 0.14;
        tmpMouthLocal.applyEuler(glbHeadEuler).add(glbNeckPivot);
        active.mouthAnchor.position.copy(tmpMouthLocal);
        active.mouthAnchor.rotation.copy(glbHeadEuler);
        if (active.nostrilL && active.nostrilR) {
          tmpNostrilLocal.copy(glbNostrilLRel).applyEuler(glbHeadEuler).add(glbNeckPivot);
          active.nostrilL.position.copy(tmpNostrilLocal);
          tmpNostrilLocal.copy(glbNostrilRRel).applyEuler(glbHeadEuler).add(glbNeckPivot);
          active.nostrilR.position.copy(tmpNostrilLocal);
        }
        if (active.throatCoreMat) {
          const glowFlick = 0.85 + 0.15 * Math.sin(time * 18.0);
          active.throatCoreMat.opacity = (0.28 + roar * 0.62) * glowFlick;
          active.throatCoreMat.color.setRGB(
            0.95 + roar * 1.15,
            0.22 + roar * 0.56,
            0.02 + roar * 0.16
          );
        }
        // Subtle whole-body stance shift & roar lean (feet remain solidly locked on the obsidian summit!)
        rigRoot.rotation.y = THREE.MathUtils.lerp(rigRoot.rotation.y, -0.52 + current.headYaw * 0.08, Math.min(1, dt * 5.0));
        rigRoot.rotation.x = THREE.MathUtils.lerp(rigRoot.rotation.x, roar * 0.03, Math.min(1, dt * 5.0));
      }

      // Update world fire center for custom fire-bounce & subsurface wing shader
      this.getMouthWorldTransform(tmpMouthPos, tmpDir, ignition);
      sharedUniforms.uTime.value = time;
      sharedUniforms.uIgnition.value = ignition;
      sharedUniforms.uHeadYaw.value = current.headYaw;
      sharedUniforms.uHeadPitch.value = current.headPitch;
      sharedUniforms.uTailWag.value = tailState.wag;
      sharedUniforms.uTailPhase.value = tailState.phase;
      sharedUniforms.uFirePos.value.copy(tmpMouthPos).addScaledVector(tmpDir, 2.2 + roar * 1.4);

      if (active.materials) {
        const veinPulse = 0.5 + 0.5 * Math.sin(time * 2.6);
        active.materials.scaleMat.emissiveIntensity =
          0.42 + veinPulse * 0.22 + charge * 0.55 + roar * 0.95;
        active.materials.throatMat.emissiveIntensity =
          0.95 + veinPulse * 0.45 + charge * 1.45 + roar * 1.95;
        active.materials.membraneMat.emissiveIntensity =
          0.52 + veinPulse * 0.18 + roar * 0.85;
        active.materials.eyeMat.uniforms.uTime.value = time;
        active.materials.eyeMat.uniforms.uIgnition.value = ignition;
        active.materials.magmaCoreMat.color.setRGB(
          0.25 + ignition * 1.85,
          0.04 + ignition * 0.72,
          0.005 + ignition * 0.18
        );
      }

      const flicker = 0.86 + 0.14 * Math.sin(time * 24.0) + 0.10 * Math.sin(time * 39.7 + 1.4);
      mouthLight.intensity = (1.2 + charge * 3.2 + roar * 8.5) * flicker;
      mouthLight.color.setRGB(
        1.0,
        THREE.MathUtils.lerp(0.32, 0.52, roar),
        THREE.MathUtils.lerp(0.02, 0.09, roar)
      );
    },
  };
}
