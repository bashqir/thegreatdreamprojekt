// Панорамный атлас 1536×1024. Границы рядов сняты с рисунка, координаты от верха.
// Один купол на игру, включая поездки. Никакой генерации текстур на смене комнаты.
import * as THREE from 'three';


const rows = {
  // верх, низ, цвет зенита, поворот в оборотах
  forest:       [  1, 168, 0x224557, .18],
  town:         [172, 339, 0x09112c, .73],
  construction: [344, 509, 0x38283f, .23],
  highway:      [513, 679, 0x181935, .35],
  port:         [683, 849, 0x07192b, .21],
  skyscraper:   [854,1022, 0x0c0921, .61],
};

let dome, home, ready = false, active = false;
export function initSky(scene) {
  home = scene;
  const atlas = new THREE.TextureLoader().load(new URL('../assets/sky-horizons.png', import.meta.url).href,
    () => { ready = true; }, undefined, () => console.warn('Не загрузились панорамы неба'));
  atlas.colorSpace = THREE.SRGBColorSpace;
  atlas.minFilter = atlas.magFilter = THREE.NearestFilter;
  atlas.generateMipmaps = false;
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      atlas: { value: atlas }, band: { value: new THREE.Vector2() },
      azimuth: { value: 0 }, zenith: { value: new THREE.Color() },
      haze: { value: new THREE.Color() },
    },
    vertexShader: `
      varying vec2 skyUV;
      void main() {
        skyUV = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }`,
    fragmentShader: `
      uniform sampler2D atlas;
      uniform vec2 band;
      uniform vec3 zenith, haze;
      uniform float azimuth;
      varying vec2 skyUV;
      vec3 panorama(float u, float v) {
        // Сшиваем концы на последних 56 пикселях. Координата шва непрерывна.
        float x = u * 1480.;
        float y = mix(band.y, band.x, v);
        vec3 c = texture2D(atlas, vec2((x + .5)/1536., y)).rgb;
        if (x < 56.) {
          vec3 end = texture2D(atlas, vec2((1480.5 + x)/1536., y)).rgb;
          c = mix(end, c, smoothstep(0.,56.,x));
        }
        return c;
      }
      void main() {
        float u = fract(azimuth + .25 - skyUV.x);
        float el = (skyUV.y - .5) * 3.14159265;
        // Выше верхушек облаков продолжение растягивается до зенита.
        float v = (el + .035) / .70;
        if (v > .74) v = .74 + .26 * (1. - exp(-3.84615 * (v - .74)));
        vec3 c = panorama(u, clamp(v,0.,1.));
        c = mix(c, zenith, smoothstep(.49,1.31,el));
        c = mix(haze,c,smoothstep(-.035,.035,el));
        gl_FragColor = vec4(c,1.);
        #include <colorspace_fragment>
      }`,
  });
  dome = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 32), material);
  dome.renderOrder = -30;
  dome.frustumCulled = dome.visible = false;
  dome.raycast = () => {};
  scene.add(dome);
}

function select(scene, id, fog) {
  const row = rows[id];
  active = !!row;
  dome.visible = false;
  if (!row) return false;
  if (dome.parent !== scene) scene.add(dome);
  const [a,b,color,turn] = row, u = dome.material.uniforms;
  u.band.value.set(1 - (a + .5)/1024, 1 - (b + .5)/1024);
  u.zenith.value.setHex(color);
  u.haze.value.setHex(fog);
  u.azimuth.value = turn;
  return true;
}

export function applySky(room, zoneId) {
  if (!dome) return;
  skyBack();
  const view = zoneId === 'office' && room.cell?.outer?.some(Boolean);
  select(home, view ? 'town' : room.indoor ? null : zoneId, view ? 0x1b223b : home.fog.color.getHex());
}
export function skyTo(scene, zoneId, fog) {
  return !!dome && select(scene, zoneId, fog);
}
export function skyBack() {
  if (dome && dome.parent !== home) home.add(dome);
}
export function updateSky(dt, cam) {
  if (!dome || !cam) return;
  dome.visible = active && ready && !cam.isOrthographicCamera;
  if (!dome.visible) return;
  dome.position.copy(cam.position);
  dome.scale.setScalar(cam.far * .8);
}
