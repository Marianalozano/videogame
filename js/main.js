/*****************************************************************************************
 * Bottle Pop · Canvas Game
 * ---------------------------------------------------------------------------------------
 * Juego de puntería con botellas que entran por los lados del canvas, se “mecen”
 * suavemente y el jugador debe “tronarlas” con un clic. Incluye:
 * - Sistema de niveles con progresión de dificultad.
 * - Pausa entre niveles con cuenta regresiva.
 * - HUD con progreso, puntuación, aciertos y fallos.
 * - Overlays (banner, game over, pantalla de inicio).
 * - Decoración del suelo (dunas + botellas tiradas) para mejor UX.
 *
 * NOTA: Este archivo no requiere cambios en el HTML siempre que existan los IDs usados.
 ******************************************************************************************/

/* ============================= Canvas & HUD (referencias DOM) ============================= */
const canvas = document.getElementById("canvas");
const ctx = canvas.getContext("2d");
const W = canvas.width, H = canvas.height;

const scoreBadge = document.getElementById("scoreBadge");
const hitsBadge  = document.getElementById("hitsBadge");
const missBadge  = document.getElementById("missBadge");
const ammoBadge  = document.getElementById("ammoBadge");
const mouseBadge = document.getElementById("mouseBadge");
const restartBtn = document.getElementById("restartBtn");

const progressFill  = document.getElementById("progressFill");
const progressLabel = document.getElementById("progressLabel");

const startOverlay = document.getElementById("startOverlay");
const startBtn     = document.getElementById("startBtn");

/* --- Crea el badge de nivel si no está en el HTML (defensivo) --- */
let levelBadge = document.getElementById("levelBadge");
if (!levelBadge) {
  levelBadge = document.createElement("span");
  levelBadge.id = "levelBadge";
  levelBadge.className = "badge badge-pink me-1";
  scoreBadge.parentElement.insertBefore(levelBadge, scoreBadge);
}

/* ===================================== Configuración base ===================================== */
/** Paleta de colores para las botellas */
const COLORS = ["#9b5de5", "#00C853", "#ff006e", "#ffbe0b", "#00b4d8"];

/** Amplitud del vaivén vertical de las botellas (px) */
const BOB_AMPLITUDE = 10;

/** Y de la tarima de cajas (en % de la altura del canvas) */
const CRATE_Y = H * 0.42;

/** Gravedad en partículas (px/s^2) */
const GRAVITY = 600;

/** Número de fragmentos de vidrio por botella rota */
const SHARD_COUNT = 14;

/** Tamaño de la mira en px */
const CROSSHAIR_SIZE = 14;

/** Dibuja o no la pistola decorativa */
const GUN_SHOW = true;

/* =========================== Progresión de niveles y dificultad =========================== */
const LEVEL_MAX = 20;

/* Velocidad horizontal base de botellas (px/s) y progresión por nivel */
const SPEED_MIN_PPS = 35;
const SPEED_MAX_PPS = 70;
const SPEED_INC_PER_LEVEL = 0.10;   // +10% por nivel
const SPEED_HARDCAP_PPS   = 160;    // tope de seguridad

/* Frecuencia de spawn por nivel (ms) */
const SPAWN_BASE_MS = 1400;
const SPAWN_DEC_PER_LEVEL = 40;
const SPAWN_MIN_MS = 900;

/* Límite de botellas simultáneas en pantalla */
const MAX_BOTTLES_BASE = 3;
const MAX_BOTTLES_INC  = 1;
const MAX_BOTTLES_CAP  = 8;

/** Objetivo por nivel: 10, 11, 12, ... */
const targetForLevel = lvl => 9 + lvl;

/* ========================================= Estado ========================================= */
let bottles = [];  // botellas activas
let shards  = [];  // fragmentos de vidrio
let popups  = [];  // popups flotantes (“+10”, “fallo”, etc.)

let score = 0;     // puntaje total
let misses = 0;    // fallos (clic sin botella o botella que se escapa)

let running = false;        // el juego corre (true) o está pausado (false)
let gameOver = false;       // fin de juego bloqueante
let gameOverMsg = "";       // mensaje de fin de juego

let level = 1;              // nivel actual
let hitsThisLevel = 0;      // aciertos del nivel actual

// Control de spawns por nivel
let spawnEveryMs, maxBottles;
let lastSpawn = performance.now();
let spawnedThisLevel = 0;

// Pausa entre niveles (5s)
const BETWEEN_LEVEL_MS = 5000;
let betweenLevels = false;
let nextLevelAt = 0;

// Ratón
let mx = 0, my = 0, mouseInside = false;

/* ===================================== Utilidades generales ===================================== */
/**
 * Restringe v al rango [a, b].
 */
function clamp(v, a, b){ return Math.max(a, Math.min(b, v)); }

/** Aleatorio float en [min, max) */
function rand(min, max){ return Math.random()*(max-min)+min; }

/** Aleatorio entero en [min, max] */
function irand(min, max){ return Math.floor(rand(min, max+1)); }

/** Multiplicador de velocidad por nivel (1, 1.1, 1.2, …) */
function speedMul(lvl){ return 1 + (lvl - 1) * SPEED_INC_PER_LEVEL; }

/** Recalcula parámetros dependientes del nivel (spawn y simultáneas) */
function updateSpawnParams(){
  spawnEveryMs = clamp(SPAWN_BASE_MS - (level - 1) * SPAWN_DEC_PER_LEVEL, SPAWN_MIN_MS, SPAWN_BASE_MS);
  maxBottles  = clamp(MAX_BOTTLES_BASE + (level - 1) * MAX_BOTTLES_INC, MAX_BOTTLES_BASE, MAX_BOTTLES_CAP);
}

/* ====================================== Fin de juego ====================================== */
/**
 * Marca el fin del juego y detiene lógicas (el render prosigue para mostrar overlays).
 * @param {string} msg Mensaje mostrado en el overlay de Game Over.
 */
function endGame(msg="❌ Juego terminado: se te escapó una botella"){
  if (gameOver) return;
  running = false;
  betweenLevels = false;
  gameOver = true;
  gameOverMsg = msg;
}

/* =================================== Escenario (decorado) =================================== */
/** Dibuja la fila de cajas de madera (tarima) */
function drawCrates(){
  const y = CRATE_Y;
  ctx.save();
  for (let i=0; i<8; i++){
    const x = 30 + i * 100;
    ctx.fillStyle = "#c29a75";
    ctx.strokeStyle = "#8f6b4b";
    ctx.lineWidth = 2;
    ctx.fillRect(x, y, 90, 42);
    ctx.strokeRect(x, y, 90, 42);
    ctx.beginPath();
    ctx.moveTo(x, y+14); ctx.lineTo(x+90, y+14);
    ctx.moveTo(x, y+28); ctx.lineTo(x+90, y+28);
    ctx.stroke();
  }
  ctx.restore();
}

/** Pistola decorativa (no funcional) */
function drawGun(){
  if(!GUN_SHOW) return;
  ctx.save();
  ctx.translate(80, H-50);
  ctx.fillStyle = "#333";
  ctx.strokeStyle = "#111";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-10,-10); ctx.lineTo(40,-10); ctx.lineTo(50, -22);
  ctx.lineTo(85,-22); ctx.lineTo(85,-10); ctx.lineTo(52,-10);
  ctx.lineTo(45, 10); ctx.lineTo(5, 10); ctx.closePath();
  ctx.fill(); ctx.stroke();
  ctx.restore();
}

/** Dibuja la mira en la posición del puntero */
function drawCrosshair(){
  if(!mouseInside) return;
  ctx.save();
  ctx.translate(mx, my);
  ctx.strokeStyle = "#111827";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0,0, CROSSHAIR_SIZE, 0, Math.PI*2);
  ctx.moveTo(-CROSSHAIR_SIZE-4,0); ctx.lineTo(CROSSHAIR_SIZE+4,0);
  ctx.moveTo(0,-CROSSHAIR_SIZE-4); ctx.lineTo(0,CROSSHAIR_SIZE+4);
  ctx.stroke();
  ctx.restore();
}

/* ========================= Decoración del suelo (arena y botellas) ========================= */
const SAND_Y = Math.floor(H * 0.64); // línea donde inicia la arena (coincide con fondo del canvas)
let groundProps = null;               // caché de elementos decorativos

/** Genera elementos decorativos aleatorios (solo 1 vez) */
function initGroundDecor() {
  const count = irand(8, 12); // botellas tiradas
  const items = [];
  for (let i = 0; i < count; i++) {
    const x = rand(60, W - 60);
    const y = rand(SAND_Y + 30, H - 30);
    const rot = rand(-0.8, 0.8);
    const scale = rand(0.8, 1.25);
    const col = COLORS[irand(0, COLORS.length - 1)];
    items.push({ x, y, rot, scale, col });
  }
  groundProps = { items };
}

/** Dunas suaves y sombra de la tarima para volumen */
function drawDunes() {
  // Dunas
  const n = 3;
  for (let i = 0; i < n; i++) {
    const y0 = SAND_Y + 18 + i * 26;
    ctx.save();
    const g = ctx.createLinearGradient(0, y0 - 8, 0, y0 + 28);
    g.addColorStop(0, "rgba(0,0,0,0.05)");
    g.addColorStop(1, "rgba(0,0,0,0.00)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, y0);
    const humps = 5, seg = W / humps;
    for (let k = 0; k <= humps; k++) {
      const x = k * seg;
      const amp = 10 + i * 3;
      const y = y0 + Math.sin((k + i * 0.7) * 1.2) * amp;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(W, H);
    ctx.lineTo(0, H);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  // Sombra bajo tarima
  ctx.save();
  const g2 = ctx.createLinearGradient(0, SAND_Y, 0, SAND_Y + 40);
  g2.addColorStop(0, "rgba(0,0,0,0.15)");
  g2.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g2;
  ctx.fillRect(0, SAND_Y, W, 40);
  ctx.restore();
}

/** Dibuja una botella tirada (decorativa) con pequeña sombra y fragmentos */
function drawLyingBottle(x, y, rot, scale, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.scale(scale, scale);

  // Sombra tipo elipse
  ctx.fillStyle = "rgba(0,0,0,0.18)";
  ctx.beginPath();
  ctx.ellipse(0, 8, 30, 8, 0, 0, Math.PI * 2);
  ctx.fill();

  // Cuerpo elíptico (aplastado)
  const w = 26, h = 14;
  const grad = ctx.createLinearGradient(-w, 0, w, 0);
  grad.addColorStop(0, color);
  grad.addColorStop(1, "#ffffff");
  ctx.fillStyle = grad;
  ctx.strokeStyle = "#2b2b2b88";
  ctx.lineWidth = 1;

  ctx.beginPath();
  ctx.ellipse(0, 0, w, h, 0, 0, Math.PI * 2);
  ctx.fill(); ctx.stroke();

  // Cuello y corcho
  ctx.beginPath();
  ctx.rect(w - 8, -4, 12, 8);
  ctx.fill(); ctx.stroke();
  ctx.fillStyle = "#222";
  ctx.fillRect(w + 4, -3, 5, 6);

  // Etiqueta
  ctx.fillStyle = "#222";
  ctx.fillRect(-10, -6, 20, 12);

  ctx.restore();

  // Pequeños fragmentos alrededor
  for (let i = 0; i < 3; i++) {
    const ang = rand(0, Math.PI * 2);
    const r = rand(10, 26);
    const sx = x + Math.cos(ang) * r;
    const sy = y + Math.sin(ang) * r + rand(-2, 6);
    ctx.save();
    ctx.fillStyle = color + "88";
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(sx + rand(3, 7), sy + rand(-1, 2));
    ctx.lineTo(sx + rand(-2, 3), sy + rand(3, 7));
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}

/** Orquesta la decoración inferior (dunas + botellas + brillos) */
function drawGroundDecor() {
  if (!groundProps) initGroundDecor();
  drawDunes();
  for (const it of groundProps.items) {
    drawLyingBottle(it.x, it.y, it.rot, it.scale, it.col);
  }
  // Brillos sutiles en la arena
  ctx.save();
  ctx.globalAlpha = 0.25;
  ctx.fillStyle = "#fff";
  for (let i = 0; i < 40; i++) {
    const x = rand(10, W - 10);
    const y = rand(SAND_Y + 12, H - 8);
    ctx.fillRect(x, y, 1.2, 1.2);
  }
  ctx.restore();
}

/* ======================================== Botellas ======================================== */
/**
 * Representa una botella en movimiento horizontal con vaivén.
 */
class Bottle {
  /**
   * @param {"L"|"R"} side L = nace a la izquierda y va a la derecha; R = al revés.
   */
  constructor(side){
    const baseY = CRATE_Y - 18;            // altura sobre la tarima
    this.color = COLORS[irand(0, COLORS.length-1)];
    this.scale = rand(0.9, 1.18);
    this.w = 24 * this.scale;
    this.h = 68 * this.scale;
    this.y0 = baseY;
    this.t = 0;                            // tiempo acumulado (ms) para el vaivén

    // Velocidad en px/s escalada por nivel
    const mul = speedMul(level);
    const min = SPEED_MIN_PPS * mul;
    const max = SPEED_MAX_PPS * mul;
    const speedPps = clamp(rand(min, max), -SPEED_HARDCAP_PPS, SPEED_HARDCAP_PPS);

    // Posición inicial y dirección
    if (side === "L"){
      this.x = -this.w - rand(30, 80);
      this.vx = +speedPps;
    } else {
      this.x = W + this.w + rand(30, 80);
      this.vx = -speedPps;
    }
    this.y = this.y0;
    this.dead = false;

    // Path2D para colisiones precisas y bbox como respaldo
    this.hitPath = new Path2D();
    this.bbox = {x:0,y:0,w:0,h:0};

    // Marca si alguna vez estuvo dentro del canvas (para contar escape)
    this.entered = false;
  }

  /** Construye la silueta de la botella en el Path2D y actualiza bbox */
  buildPath(p){
    const x = this.x, y = this.y;
    const w = this.w, h = this.h;

    p.moveTo(x - w/2, y);
    p.quadraticCurveTo(x - w/2, y - h*0.15, x - w*0.35, y - h*0.28);
    p.lineTo(x - w*0.30, y - h*0.62);
    p.lineTo(x - w*0.14, y - h*0.80);
    p.lineTo(x - w*0.14, y - h*0.92);
    p.lineTo(x + w*0.14, y - h*0.92);
    p.lineTo(x + w*0.14, y - h*0.80);
    p.lineTo(x + w*0.30, y - h*0.62);
    p.lineTo(x + w*0.35, y - h*0.28);
    p.quadraticCurveTo(x + w/2, y - h*0.15, x + w/2, y);
    p.closePath();

    // corcho
    p.moveTo(x - w*0.11, y - h*0.96);
    p.lineTo(x + w*0.11, y - h*0.96);
    p.lineTo(x + w*0.08, y - h*1.06);
    p.lineTo(x - w*0.08, y - h*1.06);
    p.closePath();

    // bounding box auxiliar
    this.bbox.x = x - w*0.55;
    this.bbox.y = y - h*1.08;
    this.bbox.w = w*1.10;
    this.bbox.h = h*1.15;
  }

  /**
   * Avanza el estado de la botella en dtMs milisegundos (time-based).
   */
  update(dtMs){
    const dt = dtMs / 1000;
    this.t += dtMs;

    // Movimiento horizontal + vaivén vertical
    this.x += this.vx * dt;
    this.y = this.y0 - Math.sin(this.t * 0.006) * BOB_AMPLITUDE;

    // Marca “entró” cuando ya es visible dentro del canvas
    if (!this.entered && this.x > -this.w && this.x < W + this.w) this.entered = true;

    // Actualiza path y bbox
    this.hitPath = new Path2D();
    this.buildPath(this.hitPath);

    // Escape por izquierda/derecha con margen; sólo cuenta si ya fue visible
    const leftEscape  = this.x < -this.w - 60;
    const rightEscape = this.x > W + this.w + 60;
    if (this.entered && (leftEscape || rightEscape) && !this.dead) {
      this.dead = true;
      misses++;
      endGame("❌ Juego terminado: se te escapó una botella");
    }
  }

  /** Dibuja la botella con un leve resalte si el mouse está encima */
  draw(ctx){
    const hovered = ctx.isPointInPath(this.hitPath, mx, my) || ctx.isPointInStroke(this.hitPath, mx, my);
    if (hovered) {
      ctx.save();
      ctx.shadowColor = this.color + "88";
      ctx.shadowBlur = 10;
      ctx.fill(this.hitPath);
      ctx.restore();
    }

    const grad = ctx.createLinearGradient(this.x, this.y - this.h, this.x, this.y);
    grad.addColorStop(0, "#ffffff");
    grad.addColorStop(0.12, this.color);
    grad.addColorStop(1, this.color);

    ctx.fillStyle = grad;
    ctx.strokeStyle = "#2b2b2b88";
    ctx.lineWidth = 1.5;
    ctx.fill(this.hitPath, "nonzero");
    ctx.stroke(this.hitPath);

    // Etiqueta frontal (solo estética)
    ctx.fillStyle = "#222";
    const labW = this.w*0.55, labH = this.h*0.22;
    ctx.fillRect(this.x - labW/2, this.y - this.h*0.55, labW, labH);
  }

  /** Colisión: verdadero si (px,py) cae dentro de la silueta/borde o, de respaldo, bbox */
  containsPoint(px, py){
    if (ctx.isPointInPath(this.hitPath, px, py)) return true;
    if (ctx.isPointInStroke(this.hitPath, px, py)) return true;
    const b = this.bbox;
    return (px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h);
  }
}

/* ============================== Partículas (vidrio y popups) ============================== */
/** Fragmento de vidrio animado (time-based) */
class Shard {
  constructor(x, y, baseColor){
    this.x = x; this.y = y;
    const ang = rand(0, Math.PI*2);
    const speed = rand(40, 120);
    this.vx = Math.cos(ang)*speed;
    this.vy = Math.sin(ang)*speed - 90;
    this.life = irand(550, 1000);
    this.age = 0;
    this.rotation = rand(0, Math.PI*2);
    this.vr = rand(-2.0, 2.0);
    this.color = baseColor + "AA";
    this.w = rand(3, 8);
    this.h = rand(5, 12);
  }
  update(dtMs){
    const dt = dtMs/1000;
    this.age += dtMs;
    this.vy += GRAVITY * dt;
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.rotation += this.vr * dt;
  }
  draw(ctx){
    const a = Math.max(0, 1 - this.age/this.life);
    if (a <= 0) return;
    ctx.save();
    ctx.globalAlpha = a;
    ctx.translate(this.x, this.y);
    ctx.rotate(this.rotation);
    ctx.fillStyle = this.color;
    ctx.beginPath();
    ctx.moveTo(-this.w/2, -this.h/2);
    ctx.lineTo(this.w/2, -this.h/2);
    ctx.lineTo(this.w/2, this.h/2);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  get dead(){ return this.age >= this.life; }
}

/** Popup de texto flotante (ej. “+10”, “fallo”) */
class Popup {
  constructor(x,y,text,color="#111827"){
    this.x=x; this.y=y; this.text=text; this.color=color;
    this.life=900; this.age=0;
  }
  update(dt){ this.age+=dt; this.y-=dt*0.04; }
  draw(ctx){
    const a = Math.max(0, 1 - this.age/this.life);
    if (a<=0) return;
    ctx.save();
    ctx.globalAlpha = a;
    ctx.fillStyle = this.color;
    ctx.font = "bold 14px system-ui, -apple-system, Segoe UI, Roboto, Arial";
    ctx.textAlign="center"; ctx.textBaseline="middle";
    ctx.fillText(this.text, this.x, this.y);
    ctx.restore();
  }
  get dead(){ return this.age>=this.life; }
}

/* ===================================== HUD y progreso ===================================== */
/** Actualiza la barra y texto de progreso del nivel */
function updateProgress(){
  const goal = targetForLevel(level);
  const pct = Math.round((hitsThisLevel/goal)*100);
  progressFill.style.width = `${pct}%`;
  progressLabel.textContent = `${pct}% · ${hitsThisLevel}/${goal}`;
}

/** Refresca todos los indicadores del HUD */
function updateHUD(){
  levelBadge.textContent = `Nivel: ${level}`;
  scoreBadge.textContent = `Puntaje: ${score}`;
  const goal = targetForLevel(level);
  hitsBadge.textContent  = `Aciertos: ${hitsThisLevel}/${goal}`;
  missBadge.textContent  = `Fallos: ${misses}`;
  ammoBadge.textContent  = `Balas: ∞`;
  mouseBadge.textContent = `Mira: (${mouseInside ? mx : 0}, ${mouseInside ? my : 0})`;
  updateProgress();
}

/* ============================ Entrada de usuario (puntero) ============================ */
canvas.style.touchAction = "none"; // evita scroll/zoom por gestos en móviles

canvas.addEventListener("pointermove", (e)=>{
  const r = canvas.getBoundingClientRect();
  mx = Math.round(e.clientX - r.left);
  my = Math.round(e.clientY - r.top);
  mouseInside = true;
  updateHUD();
});

canvas.addEventListener("pointerleave", ()=>{
  mouseInside = false; mx = my = 0; updateHUD();
});

/** Disparo: destruye una sola botella por clic si se acierta a su Path2D */
canvas.addEventListener("pointerdown", (e)=>{
  if (!running || e.button !== 0) return;
  e.preventDefault();
  const r = canvas.getBoundingClientRect();
  const x = Math.round(e.clientX - r.left);
  const y = Math.round(e.clientY - r.top);

  let hit = false;
  for (let i = bottles.length - 1; i >= 0; i--){
    const b = bottles[i];
    if (!b.dead && b.containsPoint(x, y)){
      hit = true;
      b.dead = true;
      hitsThisLevel++;
      score += 10;
      for (let k=0; k<SHARD_COUNT; k++) shards.push(new Shard(b.x, b.y - b.h*0.6, b.color));
      popups.push(new Popup(b.x, b.y - b.h*0.9, "+10", "#db2777"));
      break; // solo una por clic
    }
  }
  if (!hit) { misses++; popups.push(new Popup(x,y,"fallo","#8b5e7a")); }
  updateHUD();
});

canvas.addEventListener("contextmenu", e => e.preventDefault()); // bloquea menú contextual
restartBtn.addEventListener("click", ()=>{ startOverlay.style.display="flex"; running=false; });

/* ================================== Control de niveles ================================== */
/**
 * Si se cumplieron las condiciones (todas las botellas del nivel generadas, todas
 * destruidas y sin vivas), programa la transición al siguiente nivel con espera.
 */
function tryStartBetweenLevels(){
  if (betweenLevels || !running) return;
  const goal = targetForLevel(level);
  const allSpawned = (spawnedThisLevel >= goal);
  const noAlive = bottles.every(b => b.dead);

  if (allSpawned && hitsThisLevel >= goal && noAlive) {
    if (level >= LEVEL_MAX) { endGame("🎉 ¡Ganaste! Nivel máximo"); return; }
    betweenLevels = true;
    nextLevelAt = performance.now() + BETWEEN_LEVEL_MS;
  }
}

/** Inicializa parámetros y UI de un nivel concreto */
function startLevel(lvl){
  level = lvl;
  hitsThisLevel = 0;
  spawnedThisLevel = 0;
  betweenLevels = false;
  lastSpawn = performance.now();
  updateSpawnParams();
  updateHUD();
  showBanner(`Nivel ${level} — Objetivo: ${targetForLevel(level)} botellas`);
}

/** Reinicio total (estado fresco) y arranca en nivel 1 */
function hardReset(){
  score = 0; misses = 0;
  bottles = []; shards = []; popups = [];
  gameOver = false; gameOverMsg = "";
  betweenLevels = false;
  startLevel(1);
  running = true;
}

/* ===================================== Bucle principal ===================================== */
let lastTs = performance.now();

/** Bucle de animación: un único requestAnimationFrame centraliza toda la lógica/render */
function tick(now = performance.now()){
  const dtMs = now - lastTs; lastTs = now;

  // Fondo y escenario
  ctx.clearRect(0,0,W,H);
  drawCrates();
  drawGroundDecor();

  // Spawns (si el juego corre y no estamos en transición)
  if (running && !betweenLevels) {
    const goal = targetForLevel(level);
    if (spawnedThisLevel < goal &&
        bottles.filter(b=>!b.dead).length < maxBottles &&
        now - lastSpawn > spawnEveryMs) {
      lastSpawn = now;
      const side = Math.random() < 0.5 ? "L" : "R";
      bottles.push(new Bottle(side));
      spawnedThisLevel++;
    }
  }

  // Actualización de entidades (time-based)
  if (running) {
    for (const b of bottles) b.update(dtMs);
    for (const s of shards)  s.update(dtMs);
    for (const p of popups)  p.update(dtMs);
  }

  // Dibujo de entidades
  for (const b of bottles) if(!b.dead) b.draw(ctx);
  shards = shards.filter(s => !s.dead);
  for (const s of shards) s.draw(ctx);
  popups = popups.filter(p => !p.dead);
  for (const p of popups) p.draw(ctx);

  drawGun();
  drawCrosshair();

  // Limpieza de botellas muertas (optimización)
  bottles = bottles.filter(b => !b.dead);

  // Flujo de niveles
  tryStartBetweenLevels();
  if (betweenLevels) {
    const remaining = Math.max(0, Math.ceil((nextLevelAt - now)/1000));
    drawBetweenLevelsOverlay(remaining);
    if (now >= nextLevelAt) startLevel(level + 1);
  }

  // Overlays
  drawBanner();
  drawGameOverOverlay();

  requestAnimationFrame(tick);
}

/* ========================================= Overlays ========================================= */
let bannerT = 0, bannerMsg = "", bannerVisible = false;

/** Lanza un banner temporal superior con fade-in/out */
function showBanner(msg){
  bannerMsg = msg; bannerT = performance.now(); bannerVisible = true;
}

/** Render del banner temporal */
function drawBanner(){
  if (!bannerVisible) return;
  const now = performance.now(), D = 1400, elapsed = now - bannerT;
  if (elapsed > D){ bannerVisible = false; return; }
  const alpha = elapsed < 220 ? elapsed/220 : elapsed > D-220 ? (D - elapsed)/220 : 1;
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  const w = 360, h = 40, x = (W - w)/2, y = 14;
  ctx.fillStyle = "#111827";
  ctx.strokeStyle = "rgba(255,255,255,.25)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect ? ctx.roundRect(x,y,w,h,10) : ctx.rect(x,y,w,h);
  ctx.fill(); ctx.stroke();
  ctx.fillStyle = "#fff";
  ctx.font = "bold 14px system-ui, -apple-system, Segoe UI, Roboto, Arial";
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillText(bannerMsg, x + w/2, y + h/2);
  ctx.restore();
}

/** Pantalla semitransparente de Game Over con mensaje */
function drawGameOverOverlay(){
  if (!gameOver) return;
  ctx.save();
  ctx.fillStyle = "rgba(0,0,0,0.38)";
  ctx.fillRect(0,0,W,H);
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 28px system-ui, -apple-system, Segoe UI, Roboto, Arial";
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillText(gameOverMsg || "❌ Juego terminado: se te escapó una botella", W/2, H/2);
  ctx.font = "16px system-ui, -apple-system, Segoe UI, Roboto, Arial";
  ctx.fillText("Pulsa Reiniciar o Comenzar para intentarlo de nuevo", W/2, H/2 + 34);
  ctx.restore();
}

/** Overlay durante la pausa entre niveles con cuenta atrás */
function drawBetweenLevelsOverlay(remainingSec){
  ctx.save();
  ctx.fillStyle = "rgba(17,24,39,0.35)";
  ctx.fillRect(0,0,W,H);
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 26px system-ui, -apple-system, Segoe UI, Roboto, Arial";
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillText(`Nivel ${level+1} en ${remainingSec}…`, W/2, H/2);
  ctx.font = "16px system-ui, -apple-system, Segoe UI, Roboto, Arial";
  ctx.fillText(`Objetivo: ${targetForLevel(level+1)} botellas`, W/2, H/2 + 30);
  ctx.restore();
}

/* ------------------------ Polyfill roundRect (compatibilidad) ------------------------ */
if (!CanvasRenderingContext2D.prototype.roundRect){
  CanvasRenderingContext2D.prototype.roundRect = function(x,y,w,h,r=10){
    this.beginPath();
    this.moveTo(x+r,y);
    this.arcTo(x+w,y,x+w,y+h,r);
    this.arcTo(x+w,y+h,x,y+h,r);
    this.arcTo(x,y+h,x,y,r);
    this.arcTo(x,y,x+w,y,r);
    this.closePath();
  };
}

/* ======================================= Inicio / Reset ======================================= */
/** Inicializa y prepara el nivel 1 (sin arrancar automáticamente si está el overlay) */
function init(){
  score = 0; misses = 0;
  bottles = []; shards = []; popups = [];
  gameOver = false; gameOverMsg = "";
  betweenLevels = false;
  startLevel(1);
}

/* Botón “Comenzar”: cierra overlay, inicia estado y arranca el bucle en modo running */
startBtn.addEventListener("click", ()=>{
  startOverlay.style.display = "none";
  init(); running = true;
});

/* Botón “Reiniciar”: muestra overlay de inicio para volver a jugar */
restartBtn.addEventListener("click", ()=>{
  startOverlay.style.display = "flex";
});

/* Arranca el bucle de animación */
requestAnimationFrame(tick);
