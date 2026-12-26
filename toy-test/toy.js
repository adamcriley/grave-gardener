// Shared by the swap page and the board: loads the models and places each part where parts.json says.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

// Wraps a model so that its pivot point (the middle of the shoulder) sits at the wrapper's centre.
function place(model, pivot, { position, rotation, scale }) {
  const wrapper = new THREE.Group();
  const copy = model.clone();
  copy.position.sub(new THREE.Vector3(...pivot));
  wrapper.add(copy);
  wrapper.position.set(...position);
  const [x, y, z] = rotation.map(THREE.MathUtils.degToRad);
  wrapper.rotation.set(x, y, z, 'ZYX'); // turn on its own axis first, then lean outward
  wrapper.scale.setScalar(scale);
  return wrapper;
}

export async function loadKit() {
  const reply = await fetch('parts.json', { cache: 'no-cache' });
  if (!reply.ok) throw new Error(`parts.json gave error ${reply.status}`);
  const config = await reply.json();
  const loader = new GLTFLoader();
  const models = Object.fromEntries(await Promise.all(
    Object.entries(config.models).map(async ([name, m]) => [name, (await loader.loadAsync(m.file)).scene])
  ));
  return { config, models };
}

// Builds one ally wearing nothing extra. Every part is already in place; swapping only shows or hides it.
export function buildToy({ config, models }, allyName) {
  const ally = config.allies[allyName];
  const make = (name, fit) => place(models[name], config.models[name].pivot, fit);
  const group = new THREE.Group();
  for (const [name, fit] of Object.entries({ ...ally.body, ...ally.head })) group.add(make(name, fit));

  // The left arm is the right zombie arm flipped left to right.
  const left = new THREE.Group();
  left.add(make(ally.leftArm.mirrorOf, ally.rightArm[ally.leftArm.mirrorOf]));
  left.scale.x = -1;
  group.add(left);

  const arms = {};
  for (const [name, fit] of Object.entries(ally.rightArm)) group.add(arms[name] = make(name, fit));
  const extras = {};
  for (const [name, fit] of Object.entries({ ...ally.hood, ...ally.back })) {
    group.add(extras[name] = make(name, fit));
    extras[name].visible = false;
  }

  const toy = {
    group,
    arm: '',
    setArm(name) {
      toy.arm = name;
      for (const key in arms) arms[key].visible = key === name;
    },
    hasExtra: (name) => extras[name].visible,
    setExtra(name, on) { extras[name].visible = on; },
  };
  toy.setArm('zombie-arm');
  return toy;
}
