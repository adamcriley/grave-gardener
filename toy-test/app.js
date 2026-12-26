// Toy test page: puts the body and arms together and swaps its parts.
// All fitting numbers live in parts.json, so a part can be moved without touching this file.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { loadKit, buildToy } from './toy.js?v=2';

const stage = document.getElementById('stage');
const status = document.getElementById('status');
const GAME_SIZE = [90, 130]; // pixels: one column of a 4-column board on a 390-pixel phone, and room for the head

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
stage.append(renderer.domElement);

const scene = new THREE.Scene();
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment()).texture;
scene.environmentIntensity = 0.7;
const sun = new THREE.DirectionalLight(0xffffff, 1.6);
sun.position.set(1, 2.5, 3);
scene.add(sun);

const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 20);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enablePan = false;
controls.minDistance = 1.5;
controls.maxDistance = 8;

function turnTo(degrees) {
  const a = THREE.MathUtils.degToRad(degrees);
  controls.target.set(0, 1, 0);
  camera.position.set(Math.sin(a) * 5, 1.9, Math.cos(a) * 5);
  controls.update();
}

let small = false;
function resize() {
  const w = small ? GAME_SIZE[0] : stage.clientWidth;
  const h = small ? GAME_SIZE[1] : stage.clientHeight;
  renderer.setSize(w, h);
  camera.aspect = w / h;
  camera.fov = small ? 25 : w < h ? 30 * Math.min(h / w, 1.6) : 30;
  camera.updateProjectionMatrix();
}

async function start() {
  const kit = await loadKit();
  const toys = Object.fromEntries(Object.keys(kit.config.allies).map((name) => [name, buildToy(kit, name)]));
  const everyToy = Object.values(toys);
  for (const toy of everyToy) scene.add(toy.group);

  // Both allies wear the same parts, so switching ally shows the same set on a different body.
  const allyButtons = [...document.querySelectorAll('[data-ally]')];
  const showAlly = (name) => {
    for (const key in toys) toys[key].group.visible = key === name;
    for (const b of allyButtons) b.setAttribute('aria-pressed', b.dataset.ally === name);
  };
  for (const b of allyButtons) b.onclick = () => showAlly(b.dataset.ally);

  // The hood and wings can be switched on or off.
  for (const b of document.querySelectorAll('[data-extra]')) {
    b.onclick = () => {
      const on = !everyToy[0].hasExtra(b.dataset.extra);
      for (const toy of everyToy) toy.setExtra(b.dataset.extra, on);
      b.setAttribute('aria-pressed', on);
    };
  }

  const armButtons = [...document.querySelectorAll('[data-arm]')];
  const showArm = (name) => {
    for (const toy of everyToy) toy.setArm(name);
    for (const b of armButtons) b.setAttribute('aria-pressed', b.dataset.arm === name);
  };
  for (const b of armButtons) b.onclick = () => showArm(b.dataset.arm);
  for (const b of document.querySelectorAll('[data-turn]')) b.onclick = () => turnTo(Number(b.dataset.turn));
  document.getElementById('small').onclick = (e) => {
    small = !small;
    e.currentTarget.setAttribute('aria-pressed', small);
    resize();
  };

  showAlly('round-zombie');
  showArm('zombie-arm');
  turnTo(0);
  new ResizeObserver(() => resize()).observe(stage);
  resize();
  renderer.setAnimationLoop(() => renderer.render(scene, camera));
  status.textContent = 'Drag to turn the toy.';
  document.body.dataset.ready = 'yes';
}

start().catch((error) => {
  console.error(error);
  status.textContent = `The toy could not load: ${error.message}`;
});
