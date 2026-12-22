// Face sheets contain six visemes across and two eye states for each emotion down.
export const emotions = Object.freeze(['neutral', 'joy', 'angry', 'sad']);
export const mouths = Object.freeze(['rest', 'A', 'EI', 'O', 'U', 'MBP']);
const characters = ['Kanna', 'Patch', 'Rivet', 'Wick', 'Mora', 'Doc', 'Sanko', 'Medic'];
const blinkFrame = 1 / 12;

export function attachDialogueFace(root, { autoBlink = true, random = Math.random } = {}) {
  const materials = new Map();
  const maps = new Map();
  const bindings = [];
  function cloneMap(source) {
    if (!maps.has(source)) maps.set(source, source.clone());
    return maps.get(source);
  }
  function bind(original) {
    if (!original?.name.startsWith('DialogueFace_')) return original;
    if (!materials.has(original)) {
      const material = original.clone();
      material.onBeforeCompile = original.onBeforeCompile;
      material.customProgramCacheKey = original.customProgramCacheKey;
      material.map = cloneMap(original.map);
      if (original.emissiveMap?.channel === original.map.channel) material.emissiveMap = cloneMap(original.emissiveMap);
      materials.set(original, material);
    }
    return materials.get(original);
  }
  root.traverse(object => {
    if (!object.isMesh) return;
    const original = object.material;
    const installed = Array.isArray(original) ? original.map(bind) : bind(original);
    if (Array.isArray(original) ? installed.every((m, i) => m === original[i]) : installed === original) return;
    object.material = installed;
    bindings.push({ object, original, installed });
  });
  if (!maps.size) throw new Error('The model has no DialogueFace material.');

  let emotion = 0, mouth = 0, closedFor = 0, lastFrame = -1;
  const nextBlink = () => 2.8 + random() * 2.8;
  let untilBlink = nextBlink();
  let speech = null;
  function apply() {
    const row = emotion * 2 + Number(closedFor > 0);
    const frame = row * mouths.length + mouth;
    if (frame === lastFrame) return;
    for (const texture of maps.values()) {
      texture.offset.set(mouth / mouths.length, row / (emotions.length * 2));
      texture.updateMatrix();
    }
    lastFrame = frame;
  }
  function index(names, value) {
    const i = names.indexOf(value);
    if (i === -1) throw new RangeError('Unknown face state: ' + value);
    return i;
  }
  function sampleSpeech() {
    if (!speech) return;
    if (speech.time >= speech.duration) { speech = null; mouth = 0; return; }
    while (speech.cursor < speech.cues.length && speech.cues[speech.cursor].time <= speech.time) {
      mouth = speech.cues[speech.cursor++].mouth;
    }
  }
  apply();
  return {
    setEmotion(value) { emotion = index(emotions, value); apply(); },
    setMouth(value) { const i = index(mouths, value); speech = null; mouth = i; apply(); },
    blink() { closedFor = blinkFrame; untilBlink = nextBlink(); apply(); },
    // Times and duration in seconds, relative to the start of the audio line.
    speak(cues, duration) {
      if (!Array.isArray(cues) || !Number.isFinite(duration) || duration < 0) throw new RangeError('Invalid dialogue timing.');
      let previous = 0;
      const timeline = cues.map(({ time, mouth: pose }) => {
        if (!Number.isFinite(time) || time < previous || time > duration) throw new RangeError('Invalid viseme time.');
        previous = time;
        return { time, mouth: index(mouths, pose) };
      });
      mouth = 0; speech = { cues: timeline, duration, time: 0, cursor: 0 }; sampleSpeech(); apply();
    },
    update(dt) {
      if (!Number.isFinite(dt) || dt < 0) throw new RangeError('Invalid delta time.');
      closedFor = Math.max(0, closedFor - dt);
      if (autoBlink) {
        untilBlink -= dt;
        if (untilBlink <= 0) { closedFor = blinkFrame; untilBlink = nextBlink(); }
      }
      if (speech) { speech.time += dt; sampleSpeech(); }
      apply();
    },
    dispose() {
      for (const { object, original, installed } of bindings) {
        if (object.material === installed) object.material = original;
      }
      for (const material of materials.values()) material.dispose();
      for (const texture of maps.values()) texture.dispose();
      bindings.length = 0; materials.clear(); maps.clear(); speech = null;
    }
  };
}

export async function loadDialogueCharacter(id, options) {
  if (!characters.includes(id)) throw new RangeError('Unknown dialogue character: ' + id);
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
  const url = new URL('../assets/dialogue-faces/' + id + '.glb', import.meta.url);
  const gltf = await new GLTFLoader().loadAsync(url.href);
  return { ...gltf, face: attachDialogueFace(gltf.scene, options) };
}
