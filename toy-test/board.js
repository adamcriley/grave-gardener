// Six-toy board: checks how the toys read at real game size, how they move, and how fast the phone draws them.
// This is an art test. There are no battle rules here.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { loadKit, buildToy } from './toy.js?v=2';

const COLS = 4, ROWS = 5, SQUARE = 1.3;
const CAMERA_HEIGHT = 48; // degrees above the board
const SPEED_TEST_SECONDS = 10;

// Which way each side looks, in degrees. 0 faces the player, 180 faces away.
const FACINGS = {
  faceoff: { ally: 180, enemy: 0 },
  angled: { ally: 60, enemy: 25 },
  front: { ally: 0, enemy: 0 },
};

// The enemies' squares are the starting ones in the design doc. Zombies stand in for the monsters.
const TOYS = [
  { side: 'enemy', col: 1, row: 1, arm: 'zombie-arm', extras: ['owl-skull'] },
  { side: 'enemy', col: 2, row: 1, arm: 'ram-fist', extras: ['moth-wings'] },
  { side: 'enemy', col: 4, row: 1, arm: 'drake-claw', extras: [], build: 'clarence' },
  { side: 'ally', col: 1, row: 5, arm: 'ram-fist', extras: ['owl-skull'] },
  { side: 'ally', col: 2, row: 5, arm: 'drake-claw', extras: ['moth-wings'], build: 'clarence' },
  { side: 'ally', col: 3, row: 5, arm: 'zombie-arm', extras: ['owl-skull', 'moth-wings'] },
];
const HEADSTONE = { col: 3, row: 2 };
const THORNS = [{ col: 1, row: 3 }, { col: 4, row: 3 }];

const $ = (id) => document.getElementById(id);
const stage = $('stage');
const say = (text) => { $('status').textContent = text; };
const rad = THREE.MathUtils.degToRad;
const same = (a, b) => a.col === b.col && a.row === b.row;
const squareX = (col) => (col - (COLS + 1) / 2) * SQUARE;
const squareZ = (row) => (row - (ROWS + 1) / 2) * SQUARE;

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
stage.append(renderer.domElement);
const scene = new THREE.Scene();
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment()).texture;
scene.environmentIntensity = 0.7;
const sun = new THREE.DirectionalLight(0xffffff, 1.6);
sun.position.set(1, 2.5, 3);
scene.add(sun);
const camera = new THREE.PerspectiveCamera(20, 1, 1, 60);

// ---------- Board ----------
const paint = (color, extra) => new THREE.MeshStandardMaterial({ color, roughness: 0.9, ...extra });
function addMesh(parent, shape, material, x, y, z) {
  const mesh = new THREE.Mesh(shape, material);
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}

function buildBoard() {
  const tile = new THREE.BoxGeometry(SQUARE * 0.96, 0.1, SQUARE * 0.96);
  const colors = [paint(0xb9b59c), paint(0xa9a68c)];
  for (let row = 1; row <= ROWS; row++) {
    for (let col = 1; col <= COLS; col++) {
      addMesh(scene, tile, colors[(row + col) % 2], squareX(col), -0.05, squareZ(row));
    }
  }
  addMesh(scene, new THREE.BoxGeometry(0.75, 0.9, 0.25), paint(0x8b8794), squareX(HEADSTONE.col), 0.45, squareZ(HEADSTONE.row));
  const spike = new THREE.ConeGeometry(0.09, 0.32, 6);
  const thornPaint = paint(0x5c3b4a);
  for (const { col, row } of THORNS) {
    for (let i = 0; i < 7; i++) {
      const a = i * 0.9, r = i ? 0.4 : 0;
      addMesh(scene, spike, thornPaint, squareX(col) + Math.cos(a) * r, 0.16, squareZ(row) + Math.sin(a) * r);
    }
  }
}

// Moves the camera back until the whole board and the toys' heads fit on the screen.
function fitCamera() {
  const w = stage.clientWidth, h = stage.clientHeight;
  renderer.setSize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  const halfW = COLS * SQUARE / 2, halfD = ROWS * SQUARE / 2;
  const corners = [];
  for (const x of [-halfW, halfW]) {
    corners.push(new THREE.Vector3(x, 0, halfD), new THREE.Vector3(x, 0, -halfD), new THREE.Vector3(x, 2.05, squareZ(1)));
  }
  const a = rad(CAMERA_HEIGHT);
  const back = new THREE.Vector3(0, Math.sin(a), Math.cos(a));
  const up = new THREE.Vector3(0, Math.cos(a), -Math.sin(a));
  const target = new THREE.Vector3();
  for (let distance = 8; distance < 50; distance += 0.2) {
    let low, high, side;
    for (let pass = 0; pass < 3; pass++) {
      camera.position.copy(target).addScaledVector(back, distance);
      camera.lookAt(target);
      camera.updateMatrixWorld();
      const seen = corners.map((c) => c.clone().project(camera));
      low = Math.min(...seen.map((p) => p.y));
      high = Math.max(...seen.map((p) => p.y));
      side = Math.max(...seen.map((p) => Math.abs(p.x)));
      target.addScaledVector(up, (low + high) / 2 * distance * Math.tan(rad(camera.fov / 2)));
    }
    if (side < 0.98 && high < 0.98 && low > -0.98) break;
  }
}

// ---------- Movements, all made in code ----------
const running = new Set();
function animate(ms, draw) {
  return new Promise((done) => running.add({ ms, draw, done, start: null }));
}
function stepAnimations(now) {
  for (const a of running) {
    a.start ??= now;
    const t = Math.min((now - a.start) / a.ms, 1);
    a.draw(t);
    if (t === 1) { running.delete(a); a.done(); }
  }
}

// Leans a toy backward. The base lifts a little so its edge stays on the board.
function lean(toy, angle) {
  toy.tip.rotation.x = -angle;
  toy.tip.position.y = Math.abs(Math.sin(angle)) * 0.36;
}

async function hopTo(toy, square) {
  const from = toy.root.position.clone();
  const to = new THREE.Vector3(squareX(square.col), 0, squareZ(square.row));
  await animate(260, (t) => {
    toy.root.position.lerpVectors(from, to, t);
    toy.jump.position.y = Math.sin(t * Math.PI) * 0.45;
    toy.shadow.scale.setScalar(1 - Math.sin(t * Math.PI) * 0.3);
  });
  await animate(110, (t) => { // squash on landing
    const s = Math.sin(t * Math.PI) * 0.12;
    toy.jump.scale.set(1 + s, 1 - s, 1 + s);
  });
}
const getHit = (toy) => animate(480, (t) => lean(toy, Math.sin(t * Math.PI * 3) * (1 - t) * 0.5));
async function toppleOver(toy) {
  toy.fallen = true;
  await animate(420, (t) => lean(toy, t * t * Math.PI / 2));
  await animate(200, (t) => lean(toy, Math.PI / 2 - Math.sin(t * Math.PI) * 0.14)); // one small bounce
}
async function standUp(toy) {
  await animate(350, (t) => lean(toy, (1 - t) * (1 - t) * Math.PI / 2));
  toy.fallen = false;
}

// ---------- Toys ----------
const toys = [];
let chosen = null;
let testing = false;

function addToy(kit, plan) {
  const toy = buildToy(kit, plan.build ?? 'round-zombie');
  toy.side = plan.side;
  toy.square = { col: plan.col, row: plan.row };
  toy.busy = false;
  toy.fallen = false;
  toy.setArm(plan.arm);
  for (const name of plan.extras) toy.setExtra(name, true);

  // root = place on the board, jump = height and squash, tip = leaning, group = the toy itself
  toy.root = new THREE.Group();
  toy.jump = new THREE.Group();
  toy.tip = new THREE.Group();
  toy.tip.add(toy.group);
  toy.jump.add(toy.tip);
  toy.root.add(toy.jump);
  toy.root.position.set(squareX(plan.col), 0, squareZ(plan.row));
  toy.shadow = addMesh(toy.root, new THREE.CircleGeometry(0.5, 32), new THREE.MeshBasicMaterial({ color: 0x2c2633, transparent: true, opacity: 0.3 }), 0, 0.01, 0);
  toy.ring = addMesh(toy.root, new THREE.RingGeometry(0.5, 0.6, 40), new THREE.MeshBasicMaterial({ color: plan.side === 'ally' ? 0x6a45a8 : 0xb4472e }), 0, 0.012, 0);
  for (const flat of [toy.shadow, toy.ring]) flat.rotation.x = -Math.PI / 2;
  scene.add(toy.root);
  toys.push(toy);
}

function setFacing(name) {
  for (const toy of toys) toy.jump.rotation.y = rad(FACINGS[name][toy.side]);
  for (const b of document.querySelectorAll('[data-facing]')) b.setAttribute('aria-pressed', b.dataset.facing === name);
}

function refresh() {
  for (const toy of toys) toy.ring.scale.setScalar(toy === chosen ? 1.08 : 1);
  marker.visible = !testing;
  marker.position.set(chosen.root.position.x, 0.008, chosen.root.position.z);
  for (const b of document.querySelectorAll('[data-arm]')) b.setAttribute('aria-pressed', b.dataset.arm === chosen.arm);
  for (const b of document.querySelectorAll('[data-extra]')) b.setAttribute('aria-pressed', chosen.hasExtra(b.dataset.extra));
  $('topple').textContent = chosen.fallen ? 'Stand up' : 'Topple';
  for (const b of document.querySelectorAll('button')) b.disabled = testing;
  $('tilt').disabled = testing || chosen.fallen;
}
const marker = new THREE.Mesh(new THREE.PlaneGeometry(SQUARE * 0.94, SQUARE * 0.94), new THREE.MeshBasicMaterial({ color: 0xffe08a }));
marker.rotation.x = -Math.PI / 2;
scene.add(marker);

// Runs one movement at a time per toy, so taps cannot pile up.
async function act(toy, movement) {
  if (toy.busy || testing) return;
  toy.busy = true;
  await movement();
  toy.busy = false;
  refresh();
}

// Shortest way there in steps up, down, left or right, going around toys and the headstone.
function findPath(from, to) {
  const key = (s) => `${s.col},${s.row}`;
  const cameFrom = new Map([[key(from), null]]);
  const queue = [from];
  while (queue.length) {
    const here = queue.shift();
    if (same(here, to)) {
      const path = [];
      for (let s = here; s; s = cameFrom.get(key(s))) path.unshift(s);
      return path.slice(1);
    }
    for (const [dc, dr] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
      const next = { col: here.col + dc, row: here.row + dr };
      const onBoard = next.col >= 1 && next.col <= COLS && next.row >= 1 && next.row <= ROWS;
      if (!onBoard || cameFrom.has(key(next)) || same(next, HEADSTONE) || toys.some((t) => same(t.square, next))) continue;
      cameFrom.set(key(next), here);
      queue.push(next);
    }
  }
  return null;
}

const raycaster = new THREE.Raycaster();
const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
function tap(event) {
  if (testing) return;
  const box = renderer.domElement.getBoundingClientRect();
  raycaster.setFromCamera(new THREE.Vector2(
    (event.clientX - box.left) / box.width * 2 - 1,
    1 - (event.clientY - box.top) / box.height * 2
  ), camera);

  const point = raycaster.ray.intersectPlane(ground, new THREE.Vector3());
  const square = point && {
    col: Math.floor(point.x / SQUARE + COLS / 2) + 1,
    row: Math.floor(point.z / SQUARE + ROWS / 2) + 1,
  };
  let nearest = null;
  for (const toy of toys) {
    // Hidden parts must not catch taps.
    const shown = [];
    toy.group.traverseVisible((o) => { if (o.isMesh) shown.push(o); });
    const hit = raycaster.intersectObjects(shown, false)[0];
    if (hit && (!nearest || hit.distance < nearest.distance)) nearest = { toy, distance: hit.distance };
  }
  const touched = nearest?.toy ?? toys.find((t) => square && same(t.square, square));
  if (touched) {
    chosen = touched;
    refresh();
    say('Tap an empty square to hop there, or change its parts.');
    return;
  }
  if (!square || square.col < 1 || square.col > COLS || square.row < 1 || square.row > ROWS || same(square, HEADSTONE)) return;
  const mover = chosen;
  if (mover.busy) return;
  if (mover.fallen) return say('Stand this toy up before moving it.');
  const path = findPath(mover.square, square);
  if (!path) return say('There is no clear way to that square.');
  mover.square = square; // reserve the square, so another toy cannot hop onto it
  act(mover, async () => {
    for (const step of path) {
      await hopTo(mover, step);
      refresh();
    }
  });
}

// ---------- Speed ----------
let frames = null; // times between frames while a speed test runs
let lastFrame = 0, counted = 0, countStart = 0;
function countFrame(now) {
  if (frames && lastFrame) frames.push(now - lastFrame);
  lastFrame = now;
  counted++;
  if (now - countStart >= 1000) {
    $('fps').textContent = `${Math.round(counted * 1000 / (now - countStart))} fps`;
    counted = 0;
    countStart = now;
  }
}

async function speedTest() {
  if (toys.some((t) => t.busy)) return say('Wait for the toys to stop moving, then try again.');
  testing = true;
  let interrupted = false;
  const onHide = () => { interrupted = true; };
  document.addEventListener('visibilitychange', onHide);
  refresh();
  say(`Testing for ${SPEED_TEST_SECONDS} seconds. All six toys are moving.`);
  frames = [];
  const end = performance.now() + SPEED_TEST_SECONDS * 1000;
  const wasFallen = toys.filter((t) => t.fallen);
  await Promise.all(toys.map(async (toy) => {
    if (toy.fallen) await standUp(toy);
    while (performance.now() < end) {
      await hopTo(toy, toy.square);
      await getHit(toy);
      await toppleOver(toy);
      await standUp(toy);
    }
    if (wasFallen.includes(toy)) await toppleOver(toy);
  }));
  const times = frames;
  frames = null;
  document.removeEventListener('visibilitychange', onHide);
  testing = false;
  refresh();
  if (interrupted) return say('The page was hidden during the test, so the result does not count. Try again.');
  const total = times.reduce((a, b) => a + b, 0);
  const average = times.length * 1000 / total;
  const slow = times.filter((t) => t > 40).length / times.length * 100; // 40 ms is clearly slower than 30 fps
  const passed = average >= 29.5 && slow <= 5; // phones locked to 30 fps can measure a hair under
  say(`${passed ? 'Pass' : 'Too slow'}: ${Math.round(average)} fps on average, ${slow.toFixed(1)}% slow frames, longest ${Math.round(Math.max(...times))} ms.`);
}

// ---------- Start ----------
async function start() {
  const kit = await loadKit();
  buildBoard();
  for (const plan of TOYS) addToy(kit, plan);
  chosen = toys[4];

  for (const b of document.querySelectorAll('[data-arm]')) b.onclick = () => { chosen.setArm(b.dataset.arm); refresh(); };
  for (const b of document.querySelectorAll('[data-extra]')) {
    b.onclick = () => { chosen.setExtra(b.dataset.extra, !chosen.hasExtra(b.dataset.extra)); refresh(); };
  }
  for (const b of document.querySelectorAll('[data-facing]')) b.onclick = () => setFacing(b.dataset.facing);
  $('tilt').onclick = () => { const toy = chosen; if (!toy.fallen) act(toy, () => getHit(toy)); };
  $('topple').onclick = () => { const toy = chosen; act(toy, () => (toy.fallen ? standUp(toy) : toppleOver(toy))); };
  $('speed').onclick = speedTest;
  renderer.domElement.addEventListener('click', tap);

  setFacing('faceoff');
  refresh();
  new ResizeObserver(fitCamera).observe(stage);
  fitCamera();
  renderer.setAnimationLoop((now) => {
    countFrame(now);
    stepAnimations(now);
    renderer.render(scene, camera);
  });
  say('Tap a toy to choose it, then tap an empty square.');
  document.body.dataset.ready = 'yes';
}

start().catch((error) => {
  console.error(error);
  say(`The board could not load: ${error.message}`);
});
