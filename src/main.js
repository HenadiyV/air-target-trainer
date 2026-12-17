
import './style.css';
import * as THREE from 'three';

// Создание сцены
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x87ceeb);

// Камера
const camera = new THREE.PerspectiveCamera(
  70,
  window.innerWidth / window.innerHeight,
  0.1,
  1000
);

camera.position.set(0, 0, 0);
camera.lookAt(0, 0, -1);
camera.rotation.order = 'YXZ';

// Проверка поддержки датчиков ориентации
console.log(
  'DeviceOrientationEvent:',
  typeof DeviceOrientationEvent
);

console.log(
  'DeviceOrientation permission:',
  typeof DeviceOrientationEvent?.requestPermission
);

// Управление камерой мышью
const maxYaw = THREE.MathUtils.degToRad(35);
const maxPitch = THREE.MathUtils.degToRad(20);

window.addEventListener('pointermove', (event) => {
  // Пока обрабатываем только мышь
  if (event.pointerType !== 'mouse') return;

  const normalizedX =
    (event.clientX / window.innerWidth) * 2 - 1;

  const normalizedY =
    (event.clientY / window.innerHeight) * 2 - 1;

  camera.rotation.y = -normalizedX * maxYaw;
  camera.rotation.x = -normalizedY * maxPitch;
});

// Рендерер
const renderer = new THREE.WebGLRenderer({
  antialias: true
});

renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

document.body.appendChild(renderer.domElement);


// ======================================
// ИГРОВОЙ ИНТЕРФЕЙС (HUD)
// ======================================

const hud = document.createElement('div');
hud.id = 'game-hud';

hud.innerHTML = `
  <div class="hud-top">
    <div class="hud-panel">
      <span class="hud-label">СОСТОЯНИЕ</span>
      <span id="game-status">ОЖИДАНИЕ</span>
    </div>

    <div class="hud-panel">
      <span class="hud-label">ДЕЙСТВИЯ</span>
      <span id="action-count">0</span>
    </div>

    <button id="fullscreen-btn" type="button">
      ⛶
    </button>
  </div>

  <div class="crosshair">
    <div class="crosshair-circle"></div>
    <div class="crosshair-horizontal"></div>
    <div class="crosshair-vertical"></div>
    <div class="crosshair-center"></div>
  </div>

  <button class="action-button left-button"
          id="left-action"
          type="button">
    ДЕЙСТВИЕ
  </button>

  <button class="action-button right-button"
          id="right-action"
          type="button">
    ДЕЙСТВИЕ
  </button>

  <div class="hud-bottom">
    AIR TARGET TRAINER
  </div>
`;

document.body.appendChild(hud);

// Элементы интерфейса
const statusElement = document.getElementById('game-status');
const countElement = document.getElementById('action-count');

const leftButton = document.getElementById('left-action');
const rightButton = document.getElementById('right-action');
const fullscreenButton = document.getElementById('fullscreen-btn');

// Счётчик действий
let actionCount = 0;

// Обработка нажатий
function handleAction(event) {
  event.preventDefault();

  const button = event.currentTarget;

  actionCount++;

  countElement.textContent = actionCount;
  statusElement.textContent = 'ДЕЙСТВИЕ ВЫПОЛНЕНО';

  button.classList.add('active');

  setTimeout(() => {
    button.classList.remove('active');
  }, 150);
}

leftButton.addEventListener('pointerdown', handleAction);
rightButton.addEventListener('pointerdown', handleAction);

// Управление с клавиатуры
const keyboardButtons = {
  a: leftButton,
  arrowleft: leftButton,
  d: rightButton,
  arrowright: rightButton
};

const pressedKeys = new Set();

window.addEventListener('keydown', (event) => {
  const key = event.key.toLowerCase();
  const button = keyboardButtons[key];

  if (!button || pressedKeys.has(key)) return;

  event.preventDefault();
  pressedKeys.add(key);

  actionCount++;
  countElement.textContent = actionCount;

  statusElement.textContent = 'ДЕЙСТВИЕ ВЫПОЛНЕНО';

  button.classList.add('active');
});

window.addEventListener('keyup', (event) => {
  const key = event.key.toLowerCase();
  const button = keyboardButtons[key];

  if (!button) return;

  pressedKeys.delete(key);

  // Убираем подсветку, только если
  // соответствующая кнопка больше не удерживается
  const anotherKeyPressed = [...pressedKeys].some(
    pressed => keyboardButtons[pressed] === button
  );

  if (!anotherKeyPressed) {
    button.classList.remove('active');
  }
});

// Сбрасываем нажатия при потере фокуса
window.addEventListener('blur', () => {
  pressedKeys.clear();
  leftButton.classList.remove('active');
  rightButton.classList.remove('active');
});

// Полноэкранный режим
fullscreenButton.addEventListener('click', async () => {
  try {
    if (!document.fullscreenElement) {
      await document.documentElement.requestFullscreen();
    } else {
      await document.exitFullscreen();
    }
  } catch (error) {
    statusElement.textContent = 'НЕТ ПОДДЕРЖКИ FULLSCREEN';
    console.error('Fullscreen error:', error);
  }
});


// Освещение
const ambientLight = new THREE.HemisphereLight(
  0xffffff,
  0x64748b,
  2
);

scene.add(ambientLight);

const sun = new THREE.DirectionalLight(0xffffff, 2);
sun.position.set(10, 20, 10);
scene.add(sun);

// Горизонт и условная поверхность
const groundGeometry = new THREE.PlaneGeometry(1000, 1000);

const groundMaterial = new THREE.MeshStandardMaterial({
  color: 0x7cba75,
  roughness: 1
});

const ground = new THREE.Mesh(
  groundGeometry,
  groundMaterial
);

ground.rotation.x = -Math.PI / 2;
ground.position.y = -25;

scene.add(ground);

// Создание летающего объекта
const target = new THREE.Group();

// Центральная часть
const bodyGeometry = new THREE.SphereGeometry(0.6, 16, 12);

const bodyMaterial = new THREE.MeshStandardMaterial({
  color: 0xff8800
});

const body = new THREE.Mesh(
  bodyGeometry,
  bodyMaterial
);

target.add(body);

// Крылья
const wingGeometry = new THREE.BoxGeometry(3, 0.12, 0.7);

const wingMaterial = new THREE.MeshStandardMaterial({
  color: 0x333333
});

const wings = new THREE.Mesh(
  wingGeometry,
  wingMaterial
);

target.add(wings);

// Хвост
const tailGeometry = new THREE.BoxGeometry(0.15, 0.7, 0.5);

const tail = new THREE.Mesh(
  tailGeometry,
  wingMaterial
);

tail.position.z = 0.8;
target.add(tail);

// Начальная позиция
target.position.set(0, 3, -35);

scene.add(target);

// Анимация
const timer = new THREE.Timer();
timer.connect(document);

function animate(timestamp) {
  requestAnimationFrame(animate);

  timer.update(timestamp);

  const time = timer.getElapsed();

  // Движение объекта
  target.position.x = Math.sin(time * 0.5) * 12;
  target.position.y = 3 + Math.sin(time * 0.8) * 2;

  // Поворот объекта
  target.rotation.z = Math.cos(time * 0.5) * 0.1;

  renderer.render(scene, camera);
}

requestAnimationFrame(animate);

animate();

// Адаптация под размер экрана
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();

  renderer.setSize(window.innerWidth, window.innerHeight);

  renderer.setPixelRatio(
    Math.min(window.devicePixelRatio, 2)
  );
});
