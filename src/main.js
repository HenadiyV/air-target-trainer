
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

// Управление камерой мышью
// Широкий поворот: мишени появляются сбоку, за краем экрана
const maxYaw = THREE.MathUtils.degToRad(100);
const maxPitch = THREE.MathUtils.degToRad(45);

// Куда смотрит прицел; камера плавно догоняет его в animate(),
// чтобы дрожание датчика не трясло картинку
const aim = { yaw: 0, pitch: 0 };
const AIM_SMOOTHING = 12; // чем больше, тем быстрее и менее плавно

function aimCamera(yaw, pitch) {
  aim.yaw = THREE.MathUtils.clamp(yaw, -maxYaw, maxYaw);
  // Ниже горизонта прицел не опускается: целей там нет
  aim.pitch = THREE.MathUtils.clamp(pitch, 0, maxPitch);
}

function updateCameraAim(delta) {
  const k = 1 - Math.exp(-AIM_SMOOTHING * delta);
  camera.rotation.y += (aim.yaw - camera.rotation.y) * k;
  camera.rotation.x += (aim.pitch - camera.rotation.x) * k;
}

window.addEventListener('pointermove', (event) => {
  // Пока обрабатываем только мышь
  if (event.pointerType !== 'mouse') return;

  const normalizedX =
    (event.clientX / window.innerWidth) * 2 - 1;

  const normalizedY =
    (event.clientY / window.innerHeight) * 2 - 1;

  // Низ экрана — горизонт, верх — максимальный подъём прицела
  aimCamera(-normalizedX * maxYaw, (1 - normalizedY) / 2 * maxPitch);
});

// ======================================
// ПРИЦЕЛИВАНИЕ ГИРОСКОПОМ (телефон)
// ======================================

// Ориентация телефона -> ориентация камеры.
// R — поворот телефона относительно Земли (как в спецификации
// DeviceOrientation), камера = C · R · Rz(-угол экрана), где C переводит
// оси Земли (Z вверх) в оси three.js (Y вверх) и разворачивает взгляд
// из задней стороны телефона.
const deviceRotation = new THREE.Quaternion();
const cameraQuaternion = new THREE.Quaternion();
const aimEuler = new THREE.Euler(0, 0, 0, 'YXZ');
const screenTransform = new THREE.Quaternion();
const zAxis = new THREE.Vector3(0, 0, 1);
const earthToScene = new THREE.Quaternion(-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5));
const orientationEuler = new THREE.Euler();

// Положение телефона, которое считается «прямо вперёд» и «на горизонте»
let gyroBase = null;
let gyroEnabled = false;
// Пришли данные от датчика-кватерниона: углы deviceorientation больше не нужны
let sensorActive = false;

function screenAngle() {
  return THREE.MathUtils.degToRad(
    screen.orientation?.angle ?? window.orientation ?? 0
  );
}

function aimFromDeviceRotation() {
  cameraQuaternion
    .copy(earthToScene)
    .multiply(deviceRotation)
    .multiply(screenTransform.setFromAxisAngle(zAxis, -screenAngle()));

  aimEuler.setFromQuaternion(cameraQuaternion, 'YXZ');

  if (!gyroBase) {
    gyroBase = { yaw: aimEuler.y, pitch: aimEuler.x };
    statusElement.textContent = 'ГИРОСКОП ВКЛ';
  }

  // Разница углов с переходом через ±180°
  const yaw = Math.atan2(
    Math.sin(aimEuler.y - gyroBase.yaw),
    Math.cos(aimEuler.y - gyroBase.yaw)
  );

  aimCamera(yaw, aimEuler.x - gyroBase.pitch);
}

function onDeviceOrientation(event) {
  // На ПК событие может прийти с пустыми значениями
  if (sensorActive || event.alpha === null || event.beta === null) return;

  const d = THREE.MathUtils.degToRad;

  // R = Rz(alpha) · Rx(beta) · Ry(gamma)
  orientationEuler.set(d(event.beta), d(event.gamma), d(event.alpha), 'ZXY');
  deviceRotation.setFromEuler(orientationEuler);
  aimFromDeviceRotation();
}

// Chrome на Android отдаёт поворот телефона сразу кватернионом.
// В альбомном хвате углы alpha/beta/gamma у горизонта перескакивают на 180°,
// а кватернион — нет, поэтому где он есть, берём его.
function startOrientationSensor() {
  if (!('RelativeOrientationSensor' in window)) return;

  try {
    const sensor = new RelativeOrientationSensor({ frequency: 60 });

    sensor.addEventListener('reading', () => {
      sensorActive = true;
      deviceRotation.fromArray(sensor.quaternion);
      aimFromDeviceRotation();
    });

    sensor.addEventListener('error', (event) => {
      console.error('Orientation sensor error:', event.error);
      sensor.stop();
      sensorActive = false;
    });

    sensor.start();
  } catch (error) {
    console.error('Orientation sensor error:', error);
  }
}

async function enableGyro() {
  if (gyroEnabled || typeof DeviceOrientationEvent === 'undefined') return;
  gyroEnabled = true;

  // iOS спрашивает разрешение, и только по жесту пользователя
  if (typeof DeviceOrientationEvent.requestPermission === 'function') {
    try {
      const state = await DeviceOrientationEvent.requestPermission();

      if (state !== 'granted') {
        statusElement.textContent = 'ГИРОСКОП ЗАПРЕЩЁН';
        return;
      }
    } catch (error) {
      // Разрешение не выдано (например, вызов не по жесту) — попробуем снова при следующем касании
      gyroEnabled = false;
      console.error('Gyro permission error:', error);
      return;
    }
  }

  // deviceorientation — запасной вариант, пока (или если) датчик молчит
  window.addEventListener('deviceorientation', onDeviceOrientation);
  startOrientationSensor();
}

// Включаем по первому касанию: на iOS pointerdown не считается жестом, touchend — считается
window.addEventListener('touchend', enableGyro);

// Центр НЕ сбрасываем при повороте экрана: направление взгляда от этого
// не меняется, а сброс заставлял прицел и цели прыгать по экрану.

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
      <span class="hud-label">ОЧКИ</span>
      <span id="score">0</span>
    </div>

    <div class="hud-panel">
      <span class="hud-label">УРОВЕНЬ</span>
      <span id="level">1</span>
    </div>

    <div class="hud-panel">
      <span class="hud-label">ТОЧНОСТЬ</span>
      <span id="accuracy">0 / 0</span>
    </div>

    <button id="pause-btn" type="button" title="Пауза (P)">
      ⏸
    </button>

    <button id="center-btn" type="button" title="Прицел в центр">
      ⌖
    </button>

    <button id="fullscreen-btn" type="button">
      ⛶
    </button>
  </div>

  <div class="crosshair" id="crosshair">
    <div class="crosshair-circle"></div>
    <div class="crosshair-horizontal"></div>
    <div class="crosshair-vertical"></div>
    <div class="crosshair-center"></div>
  </div>

  <button class="action-button left-button"
          id="left-action"
          type="button">
    ОГОНЬ
  </button>

  <button class="action-button right-button"
          id="right-action"
          type="button">
    ОГОНЬ
  </button>

  <button id="pause-overlay" type="button">
    ПАУЗА<br><small>нажмите, чтобы продолжить</small>
  </button>

  <div class="hud-bottom">
    AIR TARGET TRAINER
  </div>
`;

document.body.appendChild(hud);

// Элементы интерфейса
const statusElement = document.getElementById('game-status');
const scoreElement = document.getElementById('score');
const accuracyElement = document.getElementById('accuracy');
const levelElement = document.getElementById('level');
const crosshairElement = document.getElementById('crosshair');

const leftButton = document.getElementById('left-action');
const rightButton = document.getElementById('right-action');
const fullscreenButton = document.getElementById('fullscreen-btn');
const centerButton = document.getElementById('center-btn');

// Текущее положение телефона становится «прямо вперёд»
centerButton.addEventListener('click', () => {
  gyroBase = null;
  aimCamera(0, 0);
});

// ======================================
// ПАУЗА
// ======================================

const pauseButton = document.getElementById('pause-btn');
const pauseOverlay = document.getElementById('pause-overlay');

let paused = false;
// Игровое время: на паузе не идёт, поэтому мишени замирают на месте
let gameTime = 0;
let statusBeforePause = '';

function setPaused(value) {
  if (paused === value) return;
  paused = value;

  pauseButton.textContent = paused ? '▶' : '⏸';
  pauseOverlay.classList.toggle('visible', paused);

  if (paused) {
    statusBeforePause = statusElement.textContent;
    statusElement.textContent = 'ПАУЗА';
    audio?.context.suspend();
  } else {
    statusElement.textContent = statusBeforePause;
    audio?.context.resume();
  }
}

pauseButton.addEventListener('click', () => setPaused(!paused));
pauseOverlay.addEventListener('click', () => setPaused(false));

window.addEventListener('keydown', (event) => {
  if (event.key.toLowerCase() === 'p' || event.key === 'з') setPaused(!paused);
});

// Ушли на другой экран или свернули браузер — пауза и тишина
document.addEventListener('visibilitychange', () => {
  if (document.hidden) setPaused(true);
});

// Счёт
let score = 0;
let shots = 0;
let hits = 0;

// Обработка нажатий
function handleAction(event) {
  event.preventDefault();

  const button = event.currentTarget;

  shoot();

  button.classList.add('active');

  setTimeout(() => {
    button.classList.remove('active');
  }, 150);
}

leftButton.addEventListener('pointerdown', handleAction);
rightButton.addEventListener('pointerdown', handleAction);

// Управление с клавиатуры
const keyboardButtons = {
  ' ': leftButton,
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

  shoot();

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
      // На Android можно закрепить альбомную ориентацию; iOS не умеет — игнорируем
      screen.orientation?.lock?.('landscape').catch(() => {});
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

// ======================================
// УРОВНИ СЛОЖНОСТИ
// ======================================

const POINTS_PER_LEVEL = 500;
const MAX_LEVEL = 10;

let level = 1;

function levelForScore(points) {
  return Math.min(MAX_LEVEL, 1 + Math.floor(points / POINTS_PER_LEVEL));
}

// Уровни 1–3 — одна мишень, 4–6 — две, с 7-го — три
function targetCountForLevel(lvl) {
  return Math.min(3, 1 + Math.floor((lvl - 1) / 3));
}

// ======================================
// МИШЕНИ
// ======================================

// Общие геометрии и материалы для всех мишеней
const bodyGeometry = new THREE.SphereGeometry(0.6, 16, 12);
const bodyMaterial = new THREE.MeshStandardMaterial({ color: 0xff8800 });
const wingGeometry = new THREE.BoxGeometry(3, 0.12, 0.7);
const wingMaterial = new THREE.MeshStandardMaterial({ color: 0x333333 });
const tailGeometry = new THREE.BoxGeometry(0.15, 0.7, 0.5);

function createTarget() {
  const target = new THREE.Group();

  target.add(new THREE.Mesh(bodyGeometry, bodyMaterial));
  target.add(new THREE.Mesh(wingGeometry, wingMaterial));

  const tail = new THREE.Mesh(tailGeometry, wingMaterial);
  tail.position.z = 0.8;
  target.add(tail);

  // Параметры полёта: меняются при каждом появлении
  target.userData.flight = {
    start: new THREE.Vector3(),
    end: new THREE.Vector3(),
    side: new THREE.Vector3(),
    duration: 1,
    startTime: 0,
    weaveAmp: 0,
    weaveFreq: 0,
    climbAmp: 0,
    climbFreq: 0,
    surge: 0,
    phase: 0
  };

  // Скрытая мишень ждёт этого момента (секунды)
  target.userData.respawnAt = 0;
  target.visible = false;

  scene.add(target);
  return target;
}

const targets = [];

const rand = (min, max) => min + Math.random() * (max - min);
const deg = THREE.MathUtils.degToRad;

// Точка в направлении azimuth (как поворот камеры: + это влево) на расстоянии distance
function pointAt(vector, azimuth, distance, height) {
  return vector.set(-Math.sin(azimuth) * distance, height, -Math.cos(azimuth) * distance);
}

function respawnTarget(target, time) {
  const flight = target.userData.flight;
  // С каждым уровнем мишени быстрее и дальше
  const speedBoost = 1 + (level - 1) * 0.15;
  const extraDistance = (level - 1) * 4;

  // Появляемся сбоку, за краем экрана относительно того, куда сейчас смотрит прицел
  const halfFov = Math.atan(Math.tan(deg(camera.fov / 2)) * camera.aspect);
  let side = Math.random() < 0.5 ? 1 : -1;
  const offset = halfFov + deg(rand(6, 15));
  if (Math.abs(camera.rotation.y + side * offset) > deg(85)) side = -side;
  const startAzimuth = THREE.MathUtils.clamp(camera.rotation.y + side * offset, -deg(85), deg(85));

  // Пролетаем через сектор прицеливания и уходим вдаль на другую сторону
  const startDistance = rand(25, 45) + extraDistance;
  pointAt(flight.start, startAzimuth, startDistance, rand(2, 9));
  pointAt(flight.end, -side * deg(rand(10, 50)), startDistance * rand(2, 3), rand(5, 20));

  // Горизонтальное направление «вбок» от линии полёта — для виляний
  flight.side.subVectors(flight.end, flight.start).setY(0).normalize();
  flight.side.set(-flight.side.z, 0, flight.side.x);

  const speed = rand(8, 14) * speedBoost;
  flight.duration = flight.start.distanceTo(flight.end) / speed;

  // Случайные виляния, набор высоты и рывки скорости
  flight.weaveAmp = rand(1, 5);
  flight.weaveFreq = rand(0.2, 0.7);
  flight.climbAmp = rand(0.5, 3);
  flight.climbFreq = rand(0.3, 0.9);
  flight.surge = rand(-0.07, 0.07);
  flight.phase = Math.random() * Math.PI * 2;

  flight.startTime = time;
  target.visible = true;
}

const previousPosition = new THREE.Vector3();
const flightDirection = new THREE.Vector3();

function moveTarget(target, time) {
  const flight = target.userData.flight;
  const t = time - flight.startTime;
  const linear = t / flight.duration;

  // Улетела вдаль — пропадает и появится снова в другом месте
  if (linear >= 1) {
    target.visible = false;
    target.userData.respawnAt = time + rand(0.3, 1);
    return;
  }

  // Неравномерная скорость: |surge| · 2π < 1, поэтому мишень не летит назад
  const u = linear + flight.surge * Math.sin(linear * Math.PI * 2);
  const weave = Math.sin(t * flight.weaveFreq * Math.PI * 2 + flight.phase);

  previousPosition.copy(target.position);

  target.position
    .lerpVectors(flight.start, flight.end, u)
    .addScaledVector(flight.side, weave * flight.weaveAmp);
  target.position.y += Math.sin(t * flight.climbFreq * Math.PI * 2 + flight.phase) * flight.climbAmp;

  // Нос по направлению полёта (хвост модели смотрит в +Z), крен на вилянии
  flightDirection.subVectors(target.position, previousPosition);
  if (t > 0 && flightDirection.lengthSq() > 1e-8) {
    target.lookAt(previousPosition.sub(flightDirection));
    target.rotateZ(-weave * 0.4);
  }
}

// Добавляет мишени до нужного количества для уровня
function syncTargetCount(time) {
  while (targets.length < targetCountForLevel(level)) {
    const target = createTarget();
    // Новые мишени появляются с небольшим разбросом
    target.userData.respawnAt = time + targets.length * 0.4;
    targets.push(target);
  }
}

syncTargetCount(0);

// ======================================
// СТРЕЛЬБА
// ======================================

// Радиус зоны попадания вокруг центра мишени
// (чуть больше корпуса, чтобы крылья тоже считались)
const HIT_RADIUS = 1.4;

const raycaster = new THREE.Raycaster();
const screenCenter = new THREE.Vector2(0, 0);

function shoot() {
  if (paused) return;

  shots++;

  // Вспышка прицела
  crosshairElement.classList.remove('fire');
  void crosshairElement.offsetWidth;
  crosshairElement.classList.add('fire');

  raycaster.setFromCamera(screenCenter, camera);

  // Ближайшая к камере мишень на линии прицела
  let hitTarget = null;

  for (const target of targets) {
    if (!target.visible) continue;
    if (raycaster.ray.distanceToPoint(target.position) >= HIT_RADIUS) continue;

    if (!hitTarget ||
        target.position.distanceTo(camera.position) <
        hitTarget.position.distanceTo(camera.position)) {
      hitTarget = target;
    }
  }

  if (hitTarget) {
    hits++;
    score += 100;
    statusElement.textContent = 'ПОПАДАНИЕ!';

    spawnExplosion(hitTarget.position);
    hitTarget.visible = false;
    hitTarget.userData.respawnAt = gameTime + 1;

    const newLevel = levelForScore(score);

    if (newLevel !== level) {
      level = newLevel;
      levelElement.textContent = level;
      statusElement.textContent = `УРОВЕНЬ ${level}!`;
      syncTargetCount(gameTime);
    }
  } else {
    statusElement.textContent = 'ПРОМАХ';
  }

  scoreElement.textContent = score;
  accuracyElement.textContent = `${hits} / ${shots}`;
}

// ======================================
// ЗВУК МИШЕНЕЙ
// ======================================

// У каждой мишени свой гул: чем ближе она к игроку, тем громче,
// чем ближе к прицелу, тем выше; слева/справа слышно, с какой стороны она летит.
let audio = null;

// Браузер разрешает звук только после касания или нажатия клавиши
function enableAudio() {
  if (audio) {
    if (!paused) audio.context.resume();
    return;
  }

  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) return;

  const context = new AudioContextClass();
  // Мягче «пила»: срезаем верхние частоты
  const filter = context.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 900;
  filter.connect(context.destination);

  audio = { context, output: filter };
}

window.addEventListener('pointerdown', enableAudio);
window.addEventListener('keydown', enableAudio);
window.addEventListener('touchend', enableAudio);

function createVoice() {
  const { context, output } = audio;

  const oscillator = context.createOscillator();
  oscillator.type = 'sawtooth';

  const gain = context.createGain();
  gain.gain.value = 0;

  const panner = context.createStereoPanner
    ? context.createStereoPanner()
    : null;

  oscillator.connect(gain);
  if (panner) {
    gain.connect(panner);
    panner.connect(output);
  } else {
    gain.connect(output);
  }

  oscillator.start();
  return { oscillator, gain, panner };
}

const toTarget = new THREE.Vector3();
const SOUND_RANGE = THREE.MathUtils.degToRad(90);

function updateTargetSounds() {
  if (!audio) return;

  const now = audio.context.currentTime;

  for (const target of targets) {
    const voice = target.userData.voice ??= createVoice();

    if (!target.visible) {
      voice.gain.gain.setTargetAtTime(0, now, 0.05);
      continue;
    }

    // Направление на мишень в осях камеры: прицел смотрит в -Z
    toTarget.copy(target.position).applyMatrix4(camera.matrixWorldInverse);
    const distance = toTarget.length();
    const angle = Math.acos(THREE.MathUtils.clamp(-toTarget.z / distance, -1, 1));

    // 1 — мишень прямо в прицеле, 0 — в 90° от него и дальше
    const closeness = Math.max(0, 1 - angle / SOUND_RANGE);

    // Громкость — от расстояния до игрока: близко громко, вдали едва слышно.
    // Около прицела ещё немного громче.
    const nearness = Math.min(1, (20 / distance) ** 1.5);
    const volume = 0.3 * nearness * (0.5 + 0.5 * closeness);

    voice.gain.gain.setTargetAtTime(volume, now, 0.05);
    voice.oscillator.frequency.setTargetAtTime(80 + 220 * closeness, now, 0.05);
    voice.panner?.pan.setTargetAtTime(
      THREE.MathUtils.clamp(toTarget.x / distance, -1, 1), now, 0.05
    );
  }
}

// ======================================
// ВЗРЫВ
// ======================================

const EXPLOSION_TIME = 0.8;
const particleGeometry = new THREE.SphereGeometry(0.25, 6, 4);
const explosions = [];

function spawnExplosion(position) {
  const material = new THREE.MeshBasicMaterial({
    color: 0xffaa22,
    transparent: true
  });

  const group = new THREE.Group();
  group.position.copy(position);

  for (let i = 0; i < 24; i++) {
    const particle = new THREE.Mesh(particleGeometry, material);

    particle.userData.velocity = new THREE.Vector3(
      Math.random() * 2 - 1,
      Math.random() * 2 - 1,
      Math.random() * 2 - 1
    ).normalize().multiplyScalar(4 + Math.random() * 6);

    group.add(particle);
  }

  scene.add(group);
  explosions.push({ group, material, age: 0 });
}

function updateExplosions(delta) {
  for (let i = explosions.length - 1; i >= 0; i--) {
    const explosion = explosions[i];
    explosion.age += delta;

    const progress = explosion.age / EXPLOSION_TIME;

    if (progress >= 1) {
      scene.remove(explosion.group);
      explosion.material.dispose();
      explosions.splice(i, 1);
      continue;
    }

    for (const particle of explosion.group.children) {
      particle.position.addScaledVector(
        particle.userData.velocity,
        delta
      );
    }

    explosion.material.opacity = 1 - progress;
    explosion.material.color.setHSL(0.1 * (1 - progress), 1, 0.55);
  }
}

// Анимация
const timer = new THREE.Timer();
timer.connect(document);

function animate(timestamp) {
  requestAnimationFrame(animate);

  timer.update(timestamp);

  const delta = timer.getDelta();

  if (paused) {
    renderer.render(scene, camera);
    return;
  }

  gameTime += delta;
  const time = gameTime;

  updateCameraAim(delta);

  for (const target of targets) {
    if (!target.visible && time >= target.userData.respawnAt) {
      respawnTarget(target, time);
    }

    if (target.visible) moveTarget(target, time);
  }

  updateExplosions(delta);
  updateTargetSounds();

  renderer.render(scene, camera);
}

requestAnimationFrame(animate);

// Адаптация под размер экрана
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();

  renderer.setSize(window.innerWidth, window.innerHeight);

  renderer.setPixelRatio(
    Math.min(window.devicePixelRatio, 2)
  );
});
