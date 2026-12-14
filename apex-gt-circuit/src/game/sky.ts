import * as THREE from 'three';

export interface ProceduralSkyDome {
  mesh: THREE.Mesh;
  update: (
    centerX: number,
    centerZ: number,
    nightFactor: number,
    wetness: number,
    timeSec: number,
  ) => void;
  getHorizonColor: (out: THREE.Color) => THREE.Color;
  dispose: () => void;
}

export function createProceduralSkyDome(): ProceduralSkyDome {
  const geo = new THREE.SphereGeometry(920, 32, 24);
  const uniforms = {
    uNight: { value: 0.08 },
    uWet: { value: 0.0 },
    uTime: { value: 0.0 },
    uSunDir: { value: new THREE.Vector3(0.45, 0.35, -0.78).normalize() },
  };

  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms,
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      varying vec3 vWorldDir;
      uniform float uNight;
      uniform float uWet;
      uniform float uTime;
      uniform vec3 uSunDir;

      float hash(vec3 p) {
        p = fract(p * 0.3183099 + 0.1);
        p *= 17.0;
        return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
      }

      float noise(vec3 x) {
        vec3 i = floor(x);
        vec3 f = fract(x);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(mix(hash(i + vec3(0,0,0)), hash(i + vec3(1,0,0)), f.x),
              mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
          mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x),
              mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
      }

      void main() {
        vec3 dir = normalize(vWorldDir);
        float h = clamp(dir.y, 0.0, 1.0);

        // Day / Golden Hour gradient
        vec3 dayZenith = vec3(0.18, 0.44, 0.78);
        vec3 dayHorizon = vec3(0.68, 0.80, 0.92);
        vec3 daySky = mix(dayHorizon, dayZenith, pow(h, 0.55));

        // Dusk / Sunset warm glow
        float duskWeight = smoothstep(0.0, 0.45, uNight) * (1.0 - smoothstep(0.45, 0.95, uNight));
        vec3 duskZenith = vec3(0.15, 0.18, 0.36);
        vec3 duskHorizon = vec3(0.92, 0.46, 0.25);
        vec3 duskSky = mix(duskHorizon, duskZenith, pow(h, 0.5));

        // Night gradient
        vec3 nightZenith = vec3(0.015, 0.024, 0.055);
        vec3 nightHorizon = vec3(0.055, 0.085, 0.16);
        vec3 nightSky = mix(nightHorizon, nightZenith, pow(h, 0.6));

        vec3 col = mix(daySky, nightSky, smoothstep(0.15, 0.92, uNight));
        col = mix(col, duskSky, duskWeight * 0.88);

        // Soft drifting clouds
        if (dir.y > 0.02) {
          vec3 cloudCoord = vec3(dir.x / (dir.y + 0.18) * 1.4 + uTime * 0.012, dir.z / (dir.y + 0.18) * 1.4, 0.5);
          float c = noise(cloudCoord * 2.2) * 0.65 + noise(cloudCoord * 5.1) * 0.35;
          float cloudMask = smoothstep(0.52 - uWet * 0.22, 0.82, c) * smoothstep(0.02, 0.18, dir.y);
          vec3 cloudColor = mix(vec3(0.98, 0.96, 0.94), vec3(0.95, 0.62, 0.45), duskWeight);
          cloudColor = mix(cloudColor, vec3(0.14, 0.18, 0.26), smoothstep(0.35, 0.95, uNight));
          col = mix(col, cloudColor, cloudMask * (0.55 + uWet * 0.35));
        }

        // Overcast rain storm tint
        vec3 stormColor = mix(vec3(0.28, 0.33, 0.40), vec3(0.04, 0.055, 0.095), uNight);
        col = mix(col, stormColor, uWet * 0.62);

        // Sun disc & halo (fades in rain & night)
        float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
        float sunVis = (1.0 - uNight * 0.95) * (1.0 - uWet * 0.85);
        col += vec3(1.0, 0.84, 0.55) * pow(sunDot, 28.0) * 0.45 * sunVis;
        col += vec3(1.0, 0.95, 0.85) * smoothstep(0.9982, 0.9994, sunDot) * 1.6 * sunVis;

        // Subtle stars at night
        if (uNight > 0.45 && dir.y > 0.08) {
          float starGrid = hash(floor(dir * 260.0));
          float star = step(0.9965, starGrid) * smoothstep(0.45, 0.95, uNight) * (1.0 - uWet * 0.9);
          col += vec3(0.85, 0.92, 1.0) * star * 0.9;
        }

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;

  const _dayH = new THREE.Color(0xaecce8);
  const _duskH = new THREE.Color(0xd97d54);
  const _nightH = new THREE.Color(0x0d1528);
  const _stormDay = new THREE.Color(0x475569);
  const _stormNight = new THREE.Color(0x0a0e1a);
  const _tmp = new THREE.Color();

  return {
    mesh,
    update: (cx, cz, nightFactor, wetness, timeSec) => {
      mesh.position.set(cx, 0, cz);
      uniforms.uNight.value = nightFactor;
      uniforms.uWet.value = wetness;
      uniforms.uTime.value = timeSec;
      // Sun descends as nightFactor rises
      const sunElev = THREE.MathUtils.lerp(0.42, -0.08, nightFactor);
      uniforms.uSunDir.value.set(0.48, sunElev, -0.78).normalize();
    },
    getHorizonColor: (out: THREE.Color) => {
      const n = uniforms.uNight.value;
      const w = uniforms.uWet.value;
      if (n < 0.5) {
        out.copy(_dayH).lerp(_duskH, n * 2);
      } else {
        out.copy(_duskH).lerp(_nightH, (n - 0.5) * 2);
      }
      _tmp.copy(_stormDay).lerp(_stormNight, n);
      out.lerp(_tmp, w * 0.62);
      return out;
    },
    dispose: () => {
      geo.dispose();
      mat.dispose();
    },
  };
}
