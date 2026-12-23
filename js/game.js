(function () {
  "use strict";

  var STEP = 1 / 60;
  var TAU = Math.PI * 2;
  var BEST_KEY = "nyxolt.best";
  var BEST_WAVE_KEY = "nyxolt.bestWave";
  var MUTE_KEY = "nyxolt.mute";
  var CRAFT_KEY = "nyxolt.craft";
  var FRAME_WAVE = 5;

  var canvas = document.getElementById("game");
  var ctx = canvas.getContext("2d");
  var hud = document.getElementById("hud");
  var screens = {
    title: document.getElementById("screen-title"),
    pause: document.getElementById("screen-pause"),
    upgrade: document.getElementById("screen-upgrade"),
    over: document.getElementById("screen-over")
  };

  var viewW = 1600;
  var viewH = 1000;
  var dpr = 1;

  var keys = Object.create(null);
  var mouse = { x: 800, y: 500, active: false, inside: false };

  var mode = "title";
  var demo = false;
  var demoFrozen = false;
  var seed = 1;
  var rng = mulberry32(1);

  var player = null;
  var enemies = [];
  var pickups = [];
  var spawnQueue = [];
  var bullets = makePool(420, makeBullet);
  var bolts = makePool(140, makeBolt);
  var particles = makePool(760, makeParticle);
  var popups = makePool(64, makePopup);

  var wave = 1;
  var wavesCleared = 0;
  var score = 0;
  var best = readBest();
  var bestWave = readBestWave();
  var craft = readCraft();
  var combo = 0;
  var comboTimer = 0;
  var runTime = 0;
  var fireCd = 0;
  var waveBanner = 0;
  var betweenTimer = 0;
  var hitstop = 0;
  var trauma = 0;
  var shakeT = 0;
  var hurtFlash = 0;
  var pendingAdvance = false;
  var pendingLevels = 0;
  var upgradeChoices = [];
  var muted = readMute();
  var xp = 0;
  var level = 1;
  var xpNeed = xpNeedFor(1);

  var mods = defaultMods();

  NyxoltAudio.setMuted(muted);
  syncMuteButton();

  function defaultMods() {
    return {
      fireRate: 1,
      pierce: 0,
      shield: 0,
      maxShield: 0,
      speed: 1,
      dashCd: 1,
      damage: 1,
      spread: 0,
      magnet: 1
    };
  }

  function xpNeedFor(lv) {
    return 5 + lv * 3;
  }

  function isBossWave(n) {
    return n > 0 && n % 3 === 0;
  }

  function mulberry32(a) {
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function rand(a, b) {
    return a + rng() * (b - a);
  }

  function irand(a, b) {
    return (a + Math.floor(rng() * (b - a + 1)));
  }

  function clamp(v, a, b) {
    return Math.max(a, Math.min(b, v));
  }

  function len(x, y) {
    return Math.hypot(x, y);
  }

  function norm(x, y) {
    var l = Math.hypot(x, y) || 1;
    return { x: x / l, y: y / l };
  }

  function makePool(n, factory) {
    var items = [];
    for (var i = 0; i < n; i++) items.push(factory());
    return {
      items: items,
      acquire: function () {
        for (var i = 0; i < items.length; i++) {
          if (!items[i].alive) {
            items[i].alive = true;
            return items[i];
          }
        }
        return null;
      },
      clear: function () {
        for (var i = 0; i < items.length; i++) items[i].alive = false;
      }
    };
  }

  function makeBullet() {
    return { alive: false, x: 0, y: 0, vx: 0, vy: 0, life: 0, pierce: 0, hit: null, dmg: 1 };
  }

  function makeBolt() {
    return { alive: false, x: 0, y: 0, vx: 0, vy: 0, life: 0, r: 8, spin: 0 };
  }

  function makeParticle() {
    return {
      alive: false, x: 0, y: 0, vx: 0, vy: 0, life: 0, max: 1,
      size: 2, kind: 0, rot: 0, vr: 0, w: 1
    };
  }

  function makePopup() {
    return { alive: false, x: 0, y: 0, vy: 0, life: 0, text: "" };
  }

  function makePlayer() {
    return {
      x: viewW * 0.5,
      y: viewH * 0.52,
      vx: 0,
      vy: 0,
      angle: -Math.PI / 2,
      r: 22,
      hp: 5,
      maxHp: 5,
      iframes: 0,
      dashT: 0,
      dashCd: 0,
      dashMax: 1.12,
      dashDx: 0,
      dashDy: -1,
      flash: 0
    };
  }

  function readBest() {
    try {
      return parseInt(localStorage.getItem(BEST_KEY) || "0", 10) || 0;
    } catch (e) {
      return 0;
    }
  }

  function writeBest(v) {
    try {
      localStorage.setItem(BEST_KEY, String(v));
    } catch (e) {}
  }

  function readBestWave() {
    try {
      return parseInt(localStorage.getItem(BEST_WAVE_KEY) || "0", 10) || 0;
    } catch (e) {
      return 0;
    }
  }

  function writeBestWave(v) {
    try {
      localStorage.setItem(BEST_WAVE_KEY, String(v));
    } catch (e) {}
  }

  function frameReady() {
    return bestWave >= FRAME_WAVE;
  }

  function readCraft() {
    try {
      var v = parseInt(localStorage.getItem(CRAFT_KEY) || "0", 10) || 0;
      return v === 1 ? 1 : 0;
    } catch (e) {
      return 0;
    }
  }

  function writeCraft(v) {
    try {
      localStorage.setItem(CRAFT_KEY, String(v));
    } catch (e) {}
  }

  function readMute() {
    try {
      return localStorage.getItem(MUTE_KEY) === "1";
    } catch (e) {
      return false;
    }
  }

  function writeMute(v) {
    try {
      localStorage.setItem(MUTE_KEY, v ? "1" : "0");
    } catch (e) {}
  }

  function rememberScore() {
    if (demo) return;
    if (score > best) {
      best = score;
      writeBest(best);
    }
  }

  function rememberWave(n) {
    if (demo) return;
    if (n > bestWave) {
      bestWave = n;
      writeBestWave(bestWave);
    }
  }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    viewW = window.innerWidth;
    viewH = window.innerHeight;
    canvas.width = Math.floor(viewW * dpr);
    canvas.height = Math.floor(viewH * dpr);
    canvas.style.width = viewW + "px";
    canvas.style.height = viewH + "px";
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (player) {
      player.x = clamp(player.x, 36, viewW - 36);
      player.y = clamp(player.y, 96, viewH - 44);
    }
  }

  function showScreen(name) {
    Object.keys(screens).forEach(function (key) {
      var el = screens[key];
      var on = key === name;
      el.classList.toggle("hidden", !on);
      el.hidden = !on;
    });
    var playingHud = mode === "play" || mode === "pause" || mode === "upgrade" || mode === "over";
    hud.classList.toggle("hidden", !playingHud || mode === "title");
    hud.setAttribute("aria-hidden", playingHud && mode !== "title" ? "false" : "true");
  }

  function formatTime(t) {
    var s = Math.max(0, Math.floor(t));
    var m = Math.floor(s / 60);
    var r = s % 60;
    return String(m).padStart(2, "0") + ":" + String(r).padStart(2, "0");
  }

  function pad2(n) {
    return String(n).padStart(2, "0");
  }

  function syncMuteButton() {
    var btn = document.getElementById("btn-mute");
    btn.textContent = muted ? "Sound off" : "Sound on";
    btn.setAttribute("aria-pressed", muted ? "true" : "false");
  }

  function setMuted(v) {
    muted = !!v;
    NyxoltAudio.setMuted(muted);
    writeMute(muted);
    syncMuteButton();
  }

  function syncCraftButtons() {
    var wrap = document.getElementById("craft-pick");
    var ready = frameReady();
    wrap.classList.toggle("hidden", !ready);
    wrap.hidden = !ready;
    if (!ready) craft = 0;
    var needle = document.getElementById("btn-craft-needle");
    var frame = document.getElementById("btn-craft-frame");
    needle.setAttribute("aria-pressed", craft === 0 ? "true" : "false");
    frame.setAttribute("aria-pressed", craft === 1 ? "true" : "false");
  }

  function setCraft(v) {
    if (v === 1 && !frameReady()) return;
    craft = v === 1 ? 1 : 0;
    writeCraft(craft);
    syncCraftButtons();
  }

  function updateHud() {
    document.getElementById("hud-score").textContent = String(score);
    document.getElementById("hud-wave").textContent = pad2(wave);
    document.getElementById("hud-time").textContent = formatTime(runTime);
    var mult = comboMultiplier();
    document.getElementById("hud-combo").textContent = "x" + mult;
    document.getElementById("hud-level").textContent = pad2(level);
    var ratio = xpNeed > 0 ? clamp(xp / xpNeed, 0, 1) : 0;
    document.getElementById("hud-xp-fill").style.width = Math.round(ratio * 100) + "%";
    document.getElementById("hud-xp").setAttribute("aria-valuenow", String(Math.round(ratio * 100)));
    document.getElementById("hud-xp-text").textContent = xp + " / " + xpNeed;
    var dashReady = player ? player.dashCd <= 0 : true;
    document.getElementById("hud-dash").textContent = !player
      ? "RDY"
      : dashReady
        ? "RDY"
        : player.dashCd.toFixed(1);
    var pips = document.getElementById("hud-pips");
    pips.innerHTML = "";
    if (!player) return;
    for (var i = 0; i < player.maxHp; i++) {
      var pip = document.createElement("span");
      pip.className = "pip" + (i < player.hp ? " on" : "");
      pips.appendChild(pip);
    }
    for (var s = 0; s < mods.maxShield; s++) {
      var sh = document.createElement("span");
      sh.className = "pip shield" + (s < mods.shield ? " on" : "");
      pips.appendChild(sh);
    }
  }

  function comboMultiplier() {
    if (combo <= 1) return 1;
    return Math.min(8, 1 + Math.floor((combo - 1) / 3));
  }

  function addTrauma(v) {
    trauma = clamp(trauma + v, 0, 1);
  }

  function burst(x, y, n, speed, life, kind) {
    for (var i = 0; i < n; i++) {
      var p = particles.acquire();
      if (!p) break;
      var a = rand(0, TAU);
      var sp = rand(speed * 0.25, speed);
      p.x = x;
      p.y = y;
      p.vx = Math.cos(a) * sp;
      p.vy = Math.sin(a) * sp;
      p.life = life * rand(0.6, 1);
      p.max = p.life;
      p.size = kind === 1 ? rand(12, 24) : rand(3.4, 7.2);
      if (demo) p.size *= 1.25;
      p.kind = kind;
      p.rot = rand(0, TAU);
      p.vr = rand(-8, 8);
      p.w = rand(1.2, 2);
    }
  }

  function popup(x, y, text) {
    var p = popups.acquire();
    if (!p) return;
    p.x = x;
    p.y = y;
    p.vy = -36;
    p.life = 0.85;
    p.text = text;
  }

  var UPGRADES = [
    {
      id: "rate",
      name: "Rapid fire",
      body: "Shots leave the craft more often.",
      stat: "Fire rate +18%",
      apply: function () { mods.fireRate *= 1.18; }
    },
    {
      id: "pierce",
      name: "Pierce",
      body: "Each shot passes through one extra hostile.",
      stat: "Pierce +1",
      apply: function () { mods.pierce += 1; }
    },
    {
      id: "shield",
      name: "Shield",
      body: "A ring absorbs the next hit that would land.",
      stat: "Shield +1",
      apply: function () {
        mods.maxShield += 1;
        mods.shield += 1;
      }
    },
    {
      id: "speed",
      name: "Thrusters",
      body: "The craft covers ground faster.",
      stat: "Move speed +12%",
      apply: function () { mods.speed *= 1.12; }
    },
    {
      id: "dash",
      name: "Coolant",
      body: "Dash returns sooner after each burst.",
      stat: "Dash cooldown -14%",
      apply: function () { mods.dashCd *= 0.86; }
    },
    {
      id: "damage",
      name: "Hard shot",
      body: "Each hit removes more hull from a hostile.",
      stat: "Damage +1",
      apply: function () { mods.damage += 1; }
    },
    {
      id: "spread",
      name: "Split barrel",
      body: "A second shot leaves at a narrow angle.",
      stat: "Extra shot",
      apply: function () { mods.spread = Math.min(2, mods.spread + 1); }
    },
    {
      id: "magnet",
      name: "Pull",
      body: "Shards drift toward the craft from farther away.",
      stat: "Pickup range +28%",
      apply: function () { mods.magnet *= 1.28; }
    },
    {
      id: "repair",
      name: "Repair",
      body: "Restore one health pip, up to the starting five.",
      stat: "Health +1",
      apply: function () {
        if (player) player.hp = Math.min(player.maxHp, player.hp + 1);
      }
    }
  ];

  function pickUpgrades() {
    var pool = UPGRADES.slice();
    if (player && player.hp >= player.maxHp) {
      pool = pool.filter(function (u) { return u.id !== "repair"; });
    }
    var picks = [];
    while (picks.length < 3 && pool.length) {
      var i = irand(0, pool.length - 1);
      picks.push(pool.splice(i, 1)[0]);
    }
    return picks;
  }

  function renderUpgradeCards() {
    var root = document.getElementById("upgrade-cards");
    root.innerHTML = "";
    upgradeChoices.forEach(function (u, i) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "card";
      btn.setAttribute("role", "listitem");
      btn.innerHTML =
        '<span class="idx">0' + (i + 1) + "</span>" +
        "<h3>" + u.name + "</h3>" +
        "<p>" + u.body + "</p>" +
        '<span class="stat">' + u.stat + "</span>";
      btn.addEventListener("click", function () {
        chooseUpgrade(i);
      });
      root.appendChild(btn);
    });
    var first = root.querySelector("button");
    if (first) first.focus();
  }

  function hideUpgradeScreen() {
    screens.upgrade.classList.add("hidden");
    screens.upgrade.hidden = true;
  }

  function chooseUpgrade(i) {
    if (mode !== "upgrade") return;
    var u = upgradeChoices[i];
    if (!u) return;
    u.apply();
    NyxoltAudio.pickup();
    NyxoltAudio.ui();
    pendingLevels = Math.max(0, pendingLevels - 1);
    if (pendingLevels > 0) {
      offerUpgrade();
      return;
    }
    if (spawnQueue.length === 0 && livingEnemies() === 0) {
      startWave(wave + 1);
      return;
    }
    mode = "play";
    hideUpgradeScreen();
    hud.classList.remove("hidden");
    hud.setAttribute("aria-hidden", "false");
    updateHud();
  }

  function enemySpec(type, waveN) {
    var w = waveN;
    if (type === "drifter") {
      return { type: type, r: 26, hp: 1, speed: 74 + w * 3.2, score: 100, sides: 6 };
    }
    if (type === "splitter") {
      return { type: type, r: 34, hp: 3, speed: 50 + w * 1.6, score: 250, sides: 4 };
    }
    if (type === "shard") {
      return { type: type, r: 18, hp: 1, speed: 98 + w * 2, score: 60, sides: 4 };
    }
    if (type === "dasher") {
      return { type: type, r: 24, hp: 2, speed: 62 + w * 1.8, score: 180, sides: 3 };
    }
    if (type === "boss") {
      return { type: type, r: 64, hp: 34 + w * 8, speed: 30 + w * 1.1, score: 2500, sides: 8 };
    }
    return { type: "orbiter", r: 30, hp: 2, speed: 58 + w * 1.4, score: 220, sides: 0 };
  }

  function spawnEnemy(type, x, y, waveN) {
    var spec = enemySpec(type, waveN);
    var e = {
      alive: true,
      type: spec.type,
      x: x,
      y: y,
      vx: 0,
      vy: 0,
      r: spec.r,
      hp: spec.hp,
      maxHp: spec.hp,
      speed: spec.speed,
      score: spec.score,
      flash: 0,
      angle: rand(0, TAU),
      spin: type === "boss" ? 0.55 : rand(-1.4, 1.4),
      phase: rand(0, TAU),
      state: "seek",
      timer: type === "dasher" ? rand(0.6, 1.3) : type === "orbiter" ? rand(1.8, 2.8) : type === "boss" ? 1.4 : 0,
      dashDx: 0,
      dashDy: 0,
      orbitCx: x,
      orbitCy: y,
      orbitR: rand(90, 150),
      telegraph: 0,
      pendingRing: 0
    };
    enemies.push(e);
    return e;
  }

  function edgePoint() {
    var side = irand(0, 3);
    var m = 28;
    if (side === 0) return { x: rand(m, viewW - m), y: -36 };
    if (side === 1) return { x: viewW + 36, y: rand(100, viewH - 28) };
    if (side === 2) return { x: rand(m, viewW - m), y: viewH + 36 };
    return { x: -36, y: rand(100, viewH - 28) };
  }

  function queueWave(n) {
    spawnQueue = [];
    var t = 0.28;
    var bossWave = isBossWave(n);
    var drifters = bossWave ? 12 + n : 14 + n * 4;
    var splitters = n >= 2 ? 2 + Math.floor((n - 2) / 2) : 0;
    var dashers = n >= 3 ? 2 + Math.floor((n - 3) / 2) : 0;
    var orbiters = n >= 4 ? 2 + Math.floor((n - 4) / 2) : 0;
    if (bossWave) {
      splitters = Math.max(1, Math.floor(splitters * 0.6));
      dashers = Math.max(1, Math.floor(dashers * 0.6));
      orbiters = Math.max(1, Math.floor(orbiters * 0.6));
      spawnQueue.push({ t: 0.7, type: "boss", x: viewW * 0.5, y: -70 });
    }
    var i;
    var gap = Math.max(0.1, 0.28 - n * 0.012);
    for (i = 0; i < drifters; i++) {
      spawnQueue.push({ t: t, type: "drifter" });
      t += gap;
    }
    for (i = 0; i < splitters; i++) {
      spawnQueue.push({ t: t, type: "splitter" });
      t += 0.38;
    }
    for (i = 0; i < dashers; i++) {
      spawnQueue.push({ t: t, type: "dasher" });
      t += 0.34;
    }
    for (i = 0; i < orbiters; i++) {
      spawnQueue.push({ t: t, type: "orbiter" });
      t += 0.4;
    }
  }

  function startWave(n) {
    wave = n;
    pendingAdvance = false;
    mode = "play";
    showScreen(null);
    screens.title.classList.add("hidden");
    screens.pause.classList.add("hidden");
    screens.pause.hidden = true;
    hideUpgradeScreen();
    screens.over.classList.add("hidden");
    screens.over.hidden = true;
    hud.classList.remove("hidden");
    hud.setAttribute("aria-hidden", "false");
    queueWave(n);
    waveBanner = 1.35;
    betweenTimer = 0;
    NyxoltAudio.wave();
    if (isBossWave(n)) NyxoltAudio.boss();
    updateHud();
  }

  function resetRun(startWaveN) {
    rng = mulberry32(seed);
    player = makePlayer();
    enemies = [];
    pickups = [];
    spawnQueue = [];
    bullets.clear();
    bolts.clear();
    particles.clear();
    popups.clear();
    wave = startWaveN || 1;
    wavesCleared = Math.max(0, wave - 1);
    score = 0;
    combo = 0;
    comboTimer = 0;
    runTime = 0;
    fireCd = 0;
    hitstop = 0;
    trauma = 0;
    hurtFlash = 0;
    mods = defaultMods();
    pendingAdvance = false;
    pendingLevels = 0;
    xp = 0;
    level = 1;
    xpNeed = xpNeedFor(1);
    startWave(wave);
  }

  function titleBestText() {
    if (best <= 0 && bestWave <= 0) return "No best score yet";
    var line = "Best score  " + best;
    if (bestWave > 0) line += "    Best wave  " + pad2(bestWave);
    if (frameReady()) line += "    Frame outline ready";
    else line += "    Frame outline at wave " + pad2(FRAME_WAVE);
    return line;
  }

  function goTitle() {
    mode = "title";
    demoFrozen = false;
    player = makePlayer();
    enemies = [];
    pickups = [];
    spawnQueue = [];
    bullets.clear();
    bolts.clear();
    particles.clear();
    popups.clear();
    showScreen("title");
    hud.classList.add("hidden");
    hud.setAttribute("aria-hidden", "true");
    document.getElementById("title-best").textContent = titleBestText();
    syncCraftButtons();
    document.getElementById("btn-start").focus();
    seedAmbient();
  }

  var ambient = [];
  function seedAmbient() {
    ambient = [];
    var local = mulberry32(11);
    for (var i = 0; i < 18; i++) {
      ambient.push({
        x: local() * viewW,
        y: local() * viewH,
        r: 12 + local() * 22,
        a: local() * TAU,
        s: 8 + local() * 18,
        kind: i % 5
      });
    }
  }

  function nearestEnemy() {
    var bestE = null;
    var bestD = Infinity;
    for (var i = 0; i < enemies.length; i++) {
      var e = enemies[i];
      if (!e.alive) continue;
      var d = len(e.x - player.x, e.y - player.y);
      if (d < bestD) {
        bestD = d;
        bestE = e;
      }
    }
    return bestE;
  }

  function livingBoss() {
    for (var i = 0; i < enemies.length; i++) {
      if (enemies[i].alive && enemies[i].type === "boss") return enemies[i];
    }
    return null;
  }

  function aimAngle() {
    if (mouse.active) {
      return Math.atan2(mouse.y - player.y, mouse.x - player.x);
    }
    var t = nearestEnemy();
    if (t) return Math.atan2(t.y - player.y, t.x - player.x);
    return player.angle;
  }

  function fire() {
    var base = aimAngle();
    var shots = 1 + mods.spread;
    var spread = 0.12;
    for (var i = 0; i < shots; i++) {
      var offset = shots === 1 ? 0 : (i - (shots - 1) / 2) * spread;
      var a = base + offset;
      var b = bullets.acquire();
      if (!b) break;
      b.x = player.x + Math.cos(a) * 28;
      b.y = player.y + Math.sin(a) * 28;
      b.vx = Math.cos(a) * 640;
      b.vy = Math.sin(a) * 640;
      b.life = 1.05;
      b.pierce = mods.pierce;
      b.hit = [];
      b.dmg = mods.damage;
    }
    NyxoltAudio.shoot();
  }

  function spawnBolt(x, y, angle, speed) {
    var b = bolts.acquire();
    if (!b) return;
    b.x = x;
    b.y = y;
    b.vx = Math.cos(angle) * speed;
    b.vy = Math.sin(angle) * speed;
    b.life = 3.4;
    b.r = 8;
    b.spin = rand(-4, 4);
  }

  function fireBossRing(e, count, offset) {
    var speed = e.hp < e.maxHp * 0.5 ? 230 : 190;
    for (var i = 0; i < count; i++) {
      spawnBolt(e.x, e.y, e.angle + offset + (i / count) * TAU, speed);
    }
    burst(e.x, e.y, 10, 180, 0.28, 1);
  }

  function tryDash() {
    if (!player || player.dashCd > 0 || player.dashT > 0) return;
    var ix = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
    var iy = (keys.KeyS || keys.ArrowDown ? 1 : 0) - (keys.KeyW || keys.ArrowUp ? 1 : 0);
    var d = ix || iy ? norm(ix, iy) : { x: Math.cos(player.angle), y: Math.sin(player.angle) };
    player.dashDx = d.x;
    player.dashDy = d.y;
    player.dashT = 0.13;
    player.dashCd = player.dashMax * mods.dashCd;
    player.iframes = Math.max(player.iframes, 0.16);
    burst(player.x, player.y, 12, 220, 0.3, 1);
    NyxoltAudio.dash();
    addTrauma(0.12);
  }

  function hurtPlayer() {
    if (player.iframes > 0 || player.dashT > 0) return;
    if (mods.shield > 0) {
      mods.shield -= 1;
      player.iframes = 0.7;
      player.flash = 0.12;
      burst(player.x, player.y, 16, 240, 0.35, 0);
      NyxoltAudio.hit();
      addTrauma(0.22);
      updateHud();
      return;
    }
    player.hp -= 1;
    player.iframes = 0.9;
    player.flash = 0.16;
    hurtFlash = 0.12;
    combo = 0;
    comboTimer = 0;
    burst(player.x, player.y, 20, 260, 0.42, 0);
    NyxoltAudio.hurt();
    addTrauma(0.38);
    updateHud();
    if (player.hp <= 0) endRun();
  }

  function dropPickup(x, y, kind, value) {
    pickups.push({
      x: x,
      y: y,
      vx: rand(-30, 30),
      vy: rand(-30, 30),
      kind: kind,
      value: value || 1,
      life: kind === "xp" ? 14 : 8,
      r: kind === "xp" ? 9 : 10,
      bob: rand(0, TAU)
    });
  }

  function addXp(amount) {
    xp += amount;
    var gained = 0;
    while (xp >= xpNeed) {
      xp -= xpNeed;
      level += 1;
      xpNeed = xpNeedFor(level);
      pendingLevels += 1;
      gained += 1;
    }
    if (gained && !demo) NyxoltAudio.level();
  }

  function killEnemy(e, scored) {
    e.alive = false;
    var big = e.type === "splitter" || e.type === "orbiter" || e.type === "boss";
    burst(e.x, e.y, e.type === "boss" ? 42 : big ? 28 : 16, e.type === "boss" ? 340 : big ? 300 : 230, big ? 0.55 : 0.38, 0);
    burst(e.x, e.y, e.type === "boss" ? 16 : big ? 10 : 6, 190, 0.32, 1);
    if (scored) {
      combo += 1;
      comboTimer = 1.55;
      var gained = e.score * comboMultiplier();
      score += gained;
      popup(e.x, e.y - 14, "+" + gained);
      rememberScore();
    }
    if (e.type === "boss") {
      hitstop = Math.max(hitstop, 0.12);
      NyxoltAudio.bigKill();
      addTrauma(0.72);
      rememberWave(wave);
    } else if (big) {
      hitstop = Math.max(hitstop, 0.055);
      NyxoltAudio.bigKill();
      addTrauma(0.28);
    } else {
      NyxoltAudio.kill();
      addTrauma(0.12);
    }
    if (e.type === "splitter") {
      for (var i = 0; i < 2; i++) {
        var a = e.angle + (i === 0 ? 0.7 : -0.7);
        spawnEnemy("shard", e.x + Math.cos(a) * 22, e.y + Math.sin(a) * 22, wave);
      }
    }
    var drops = e.type === "boss" ? 12 : e.type === "splitter" || e.type === "orbiter" ? 2 : e.type === "shard" ? (rng() < 0.55 ? 1 : 0) : 1;
    for (var d = 0; d < drops; d++) {
      dropPickup(e.x + rand(-16, 16), e.y + rand(-16, 16), "xp", e.type === "boss" ? 2 : 1);
    }
    if ((e.type === "splitter" || e.type === "orbiter") && rng() < 0.18) {
      dropPickup(e.x, e.y, player.hp < player.maxHp && rng() < 0.55 ? "heal" : "shield", 1);
    }
    updateHud();
  }

  function endRun() {
    mode = "over";
    rememberScore();
    rememberWave(wavesCleared);
    document.getElementById("over-score").textContent = String(score);
    document.getElementById("over-best").textContent = String(best);
    document.getElementById("over-waves").textContent = String(wavesCleared);
    document.getElementById("over-best-wave").textContent = String(bestWave);
    document.getElementById("over-time").textContent = formatTime(runTime);
    var note = document.getElementById("over-note");
    if (frameReady()) {
      note.hidden = false;
      note.textContent = "Frame outline is ready on the title screen.";
    } else {
      note.hidden = true;
      note.textContent = "";
    }
    showScreen("over");
    updateHud();
    NyxoltAudio.over();
    document.getElementById("btn-restart").focus();
  }

  function offerUpgrade() {
    mode = "upgrade";
    upgradeChoices = pickUpgrades();
    document.getElementById("upgrade-kicker").textContent = "Level " + pad2(level);
    document.getElementById("upgrade-title").textContent = "Choose an upgrade";
    document.getElementById("upgrade-lede").textContent = "Pick one. Play resumes as soon as you confirm.";
    renderUpgradeCards();
    showScreen("upgrade");
    updateHud();
  }

  function livingEnemies() {
    var n = 0;
    for (var i = 0; i < enemies.length; i++) if (enemies[i].alive) n++;
    return n;
  }

  function updatePlayer(dt) {
    var ix = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
    var iy = (keys.KeyS || keys.ArrowDown ? 1 : 0) - (keys.KeyW || keys.ArrowUp ? 1 : 0);
    if (demo && !demoFrozen) demoControl();
    if (demo) {
      ix = demoMove.x;
      iy = demoMove.y;
    }
    var wish = ix || iy ? norm(ix, iy) : { x: 0, y: 0 };
    var speed = 256 * mods.speed;
    if (player.dashT > 0) {
      player.vx = player.dashDx * 820;
      player.vy = player.dashDy * 820;
      player.dashT -= dt;
    } else {
      var ax = wish.x * speed;
      var ay = wish.y * speed;
      player.vx += (ax - player.vx) * Math.min(1, 18 * dt);
      player.vy += (ay - player.vy) * Math.min(1, 18 * dt);
    }
    player.x = clamp(player.x + player.vx * dt, 32, viewW - 32);
    player.y = clamp(player.y + player.vy * dt, 108, viewH - 40);
    player.angle = aimAngle();
    if (player.dashCd > 0) player.dashCd = Math.max(0, player.dashCd - dt);
    if (player.iframes > 0) player.iframes -= dt;
    if (player.flash > 0) player.flash -= dt;

    fireCd -= dt;
    var canFire = livingEnemies() > 0 || spawnQueue.length > 0;
    if (canFire && fireCd <= 0 && mode === "play") {
      fire();
      fireCd = 0.11 / mods.fireRate;
    }
  }

  var demoMove = { x: 0, y: 0 };
  function demoControl() {
    var threat = nearestEnemy();
    demoMove.x = 0;
    demoMove.y = 0;
    if (!threat) {
      mouse.active = false;
      return;
    }
    mouse.active = true;
    mouse.x = threat.x;
    mouse.y = threat.y;
    var dx = player.x - threat.x;
    var dy = player.y - threat.y;
    var d = len(dx, dy);
    if (d < 180) {
      var n = norm(dx, dy);
      demoMove.x = n.x;
      demoMove.y = n.y;
      if (player.dashCd <= 0 && d < 90) tryDash();
    } else if (d > 320) {
      var t = norm(threat.x - player.x, threat.y - player.y);
      demoMove.x = t.x * 0.4;
      demoMove.y = t.y * 0.4;
    } else {
      demoMove.x = -dy / (d || 1);
      demoMove.y = dx / (d || 1);
    }
    if (player.x < 100) demoMove.x = 1;
    if (player.x > viewW - 100) demoMove.x = -1;
    if (player.y < 170) demoMove.y = 1;
    if (player.y > viewH - 100) demoMove.y = -1;
  }

  function updateBoss(e, dt, nx, ny) {
    var enraged = e.hp < e.maxHp * 0.5;
    e.timer -= dt;
    if (e.pendingRing > 0) {
      e.pendingRing -= dt;
      if (e.pendingRing <= 0) fireBossRing(e, enraged ? 14 : 10, Math.PI / 10);
    }
    if (e.state === "seek") {
      e.vx = nx * e.speed * (enraged ? 1.35 : 1);
      e.vy = ny * e.speed * (enraged ? 1.35 : 1);
      e.telegraph = 0;
      if (e.timer <= 0) {
        e.state = "wind";
        e.timer = 0.55;
        e.vx = 0;
        e.vy = 0;
      }
    } else {
      e.vx *= 0.82;
      e.vy *= 0.82;
      e.telegraph = 1 - e.timer / 0.55;
      if (e.timer <= 0) {
        fireBossRing(e, enraged ? 14 : 10, 0);
        if (enraged) e.pendingRing = 0.28;
        e.state = "seek";
        e.timer = enraged ? 1.45 : 2.15;
        e.telegraph = 0;
      }
    }
  }

  function updateEnemies(dt) {
    for (var i = enemies.length - 1; i >= 0; i--) {
      var e = enemies[i];
      if (!e.alive) {
        enemies.splice(i, 1);
        continue;
      }
      if (e.flash > 0) e.flash -= dt;
      e.phase += dt;
      e.angle += e.spin * dt;
      var dx = player.x - e.x;
      var dy = player.y - e.y;
      var d = len(dx, dy) || 1;
      var nx = dx / d;
      var ny = dy / d;

      if (e.type === "drifter" || e.type === "shard") {
        var wob = Math.sin(e.phase * 3.1) * 0.35;
        e.vx = (nx + -ny * wob) * e.speed;
        e.vy = (ny + nx * wob) * e.speed;
      } else if (e.type === "splitter") {
        e.vx = nx * e.speed;
        e.vy = ny * e.speed;
      } else if (e.type === "dasher") {
        e.timer -= dt;
        if (e.state === "seek") {
          e.vx = nx * e.speed;
          e.vy = ny * e.speed;
          if (e.timer <= 0 && d < 380) {
            e.state = "wind";
            e.timer = 0.42;
            e.dashDx = nx;
            e.dashDy = ny;
            e.vx = 0;
            e.vy = 0;
          }
        } else if (e.state === "wind") {
          e.vx *= 0.8;
          e.vy *= 0.8;
          e.telegraph = 1 - e.timer / 0.42;
          if (e.timer <= 0) {
            e.state = "dash";
            e.timer = 0.2;
            e.dashDx = (player.x - e.x) / (len(player.x - e.x, player.y - e.y) || 1);
            e.dashDy = (player.y - e.y) / (len(player.x - e.x, player.y - e.y) || 1);
          }
        } else {
          e.vx = e.dashDx * 480;
          e.vy = e.dashDy * 480;
          if (e.timer <= 0) {
            e.state = "seek";
            e.timer = rand(0.9, 1.5);
            e.telegraph = 0;
          }
        }
      } else if (e.type === "orbiter") {
        e.timer -= dt;
        if (e.state === "seek") {
          e.orbitCx += (player.x - e.orbitCx) * 0.6 * dt;
          e.orbitCy += (player.y - e.orbitCy) * 0.6 * dt;
          e.angle += 2.1 * dt;
          var tx = e.orbitCx + Math.cos(e.angle) * e.orbitR;
          var ty = e.orbitCy + Math.sin(e.angle) * e.orbitR;
          e.vx = (tx - e.x) * 3.2;
          e.vy = (ty - e.y) * 3.2;
          if (e.timer <= 0) {
            e.state = "collapse";
            e.timer = 0.7;
          }
        } else {
          e.vx = nx * (e.speed + 90);
          e.vy = ny * (e.speed + 90);
          if (e.timer <= 0) {
            e.state = "seek";
            e.timer = rand(2.0, 3.0);
            e.orbitR = rand(90, 160);
          }
        }
      } else if (e.type === "boss") {
        updateBoss(e, dt, nx, ny);
      }

      e.x += e.vx * dt;
      e.y += e.vy * dt;

      if (d < e.r + player.r - 1) hurtPlayer();

      for (var b = 0; b < bullets.items.length; b++) {
        var shot = bullets.items[b];
        if (!shot.alive) continue;
        if (shot.hit.indexOf(e) !== -1) continue;
        if (len(shot.x - e.x, shot.y - e.y) < e.r + 5) {
          shot.hit.push(e);
          e.hp -= shot.dmg;
          e.flash = 0.1;
          burst(shot.x, shot.y, 6, 150, 0.2, 0);
          NyxoltAudio.hit();
          if (shot.pierce > 0) shot.pierce -= 1;
          else shot.alive = false;
          if (e.hp <= 0) {
            killEnemy(e, true);
            break;
          }
        }
      }
    }
  }

  function updateBullets(dt) {
    for (var i = 0; i < bullets.items.length; i++) {
      var b = bullets.items[i];
      if (!b.alive) continue;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.life -= dt;
      if (b.life <= 0 || b.x < -30 || b.y < -30 || b.x > viewW + 30 || b.y > viewH + 30) {
        b.alive = false;
      }
    }
  }

  function updateBolts(dt) {
    for (var i = 0; i < bolts.items.length; i++) {
      var b = bolts.items[i];
      if (!b.alive) continue;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.spin += dt * 6;
      b.life -= dt;
      if (b.life <= 0 || b.x < -40 || b.y < -40 || b.x > viewW + 40 || b.y > viewH + 40) {
        b.alive = false;
        continue;
      }
      if (len(b.x - player.x, b.y - player.y) < b.r + player.r - 2) {
        b.alive = false;
        burst(b.x, b.y, 8, 160, 0.22, 0);
        hurtPlayer();
      }
    }
  }

  function updateParticles(dt) {
    for (var i = 0; i < particles.items.length; i++) {
      var p = particles.items[i];
      if (!p.alive) continue;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.96;
      p.vy *= 0.96;
      p.rot += p.vr * dt;
      p.life -= dt;
      if (p.life <= 0) p.alive = false;
    }
    for (var j = 0; j < popups.items.length; j++) {
      var u = popups.items[j];
      if (!u.alive) continue;
      u.y += u.vy * dt;
      u.life -= dt;
      if (u.life <= 0) u.alive = false;
    }
  }

  function updatePickups(dt) {
    var magnet = 150 * mods.magnet;
    for (var i = pickups.length - 1; i >= 0; i--) {
      var p = pickups[i];
      p.life -= dt;
      p.bob += dt * 4;
      if (p.life <= 0) {
        pickups.splice(i, 1);
        continue;
      }
      var dx = player.x - p.x;
      var dy = player.y - p.y;
      var d = len(dx, dy) || 1;
      if (p.kind === "xp" && d < magnet) {
        var pull = 220 + (1 - d / magnet) * 260;
        p.vx += (dx / d) * pull * dt;
        p.vy += (dy / d) * pull * dt;
      }
      p.vx *= 0.9;
      p.vy *= 0.9;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (d < p.r + player.r + 8) {
        if (p.kind === "heal") {
          player.hp = Math.min(player.maxHp, player.hp + 1);
          popup(p.x, p.y, "+HP");
        } else if (p.kind === "shield") {
          mods.maxShield = Math.max(mods.maxShield, mods.shield + 1);
          mods.shield += 1;
          popup(p.x, p.y, "+SH");
        } else {
          addXp(p.value);
          popup(p.x, p.y, "+" + p.value);
        }
        NyxoltAudio.pickup();
        burst(p.x, p.y, 8, 140, 0.22, 0);
        pickups.splice(i, 1);
        updateHud();
      }
    }
  }

  function updateSpawns(dt) {
    for (var i = spawnQueue.length - 1; i >= 0; i--) {
      spawnQueue[i].t -= dt;
      if (spawnQueue[i].t <= 0) {
        var item = spawnQueue[i];
        var pt = item.x != null ? { x: item.x, y: item.y } : edgePoint();
        spawnEnemy(item.type, pt.x, pt.y, wave);
        spawnQueue.splice(i, 1);
      }
    }
  }

  function update(dt) {
    if (mode === "title") {
      updateAmbient(dt);
      updateParticles(dt);
      return;
    }
    if (mode !== "play") {
      updateParticles(dt);
      return;
    }
    if (demoFrozen) return;

    if (hitstop > 0) {
      hitstop -= dt;
      trauma = Math.max(0, trauma - 1.4 * dt);
      return;
    }

    runTime += dt;
    if (waveBanner > 0) waveBanner -= dt;
    if (comboTimer > 0) {
      comboTimer -= dt;
      if (comboTimer <= 0) combo = 0;
    }
    if (hurtFlash > 0) hurtFlash -= dt;
    trauma = Math.max(0, trauma - 1.35 * dt);
    shakeT += dt * 28;

    updateSpawns(dt);
    updatePlayer(dt);
    updateEnemies(dt);
    updateBullets(dt);
    updateBolts(dt);
    updatePickups(dt);
    updateParticles(dt);

    if (!demo && pendingLevels > 0) {
      offerUpgrade();
      updateHud();
      return;
    }

    if (!pendingAdvance && spawnQueue.length === 0 && livingEnemies() === 0) {
      pendingAdvance = true;
      betweenTimer = 0.85;
      wavesCleared = wave;
      rememberWave(wave);
    }
    if (pendingAdvance) {
      betweenTimer -= dt;
      if (betweenTimer <= 0) startWave(wave + 1);
    }
    updateHud();
  }

  function updateAmbient(dt) {
    for (var i = 0; i < ambient.length; i++) {
      var a = ambient[i];
      a.x += Math.cos(a.a) * a.s * dt;
      a.y += Math.sin(a.a) * a.s * dt;
      a.a += dt * 0.15;
      if (a.x < -50) a.x = viewW + 50;
      if (a.x > viewW + 50) a.x = -50;
      if (a.y < -50) a.y = viewH + 50;
      if (a.y > viewH + 50) a.y = -50;
    }
  }

  function drawGrid() {
    ctx.save();
    ctx.strokeStyle = "#1b1b1b";
    ctx.lineWidth = 1;
    var step = 48;
    var x;
    var y;
    ctx.beginPath();
    for (x = 0.5; x < viewW; x += step) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, viewH);
    }
    for (y = 0.5; y < viewH; y += step) {
      ctx.moveTo(0, y);
      ctx.lineTo(viewW, y);
    }
    ctx.stroke();
    ctx.strokeStyle = "#2a2a2a";
    ctx.beginPath();
    for (x = 0.5; x < viewW; x += step * 4) {
      for (y = 0.5; y < viewH; y += step * 4) {
        ctx.moveTo(x - 4, y);
        ctx.lineTo(x + 4, y);
        ctx.moveTo(x, y - 4);
        ctx.lineTo(x, y + 4);
      }
    }
    ctx.stroke();
    ctx.restore();
  }

  function drawPoly(x, y, r, sides, rot, fill, stroke, lw) {
    ctx.beginPath();
    for (var i = 0; i < sides; i++) {
      var a = rot + (i / sides) * TAU - Math.PI / 2;
      var px = x + Math.cos(a) * r;
      var py = y + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lw || 1.25;
      ctx.stroke();
    }
  }

  function drawPlayer() {
    if (!player) return;
    var s = player.r / 14;
    ctx.save();
    ctx.translate(player.x, player.y);
    ctx.rotate(player.angle);
    if (player.iframes > 0 && Math.floor(player.iframes * 16) % 2 === 0) {
      ctx.globalAlpha = 0.35;
    }
    if (craft === 1) {
      ctx.beginPath();
      ctx.moveTo(28 * s * 0.72, 0);
      ctx.lineTo(0, 16 * s * 0.72);
      ctx.lineTo(-18 * s * 0.72, 0);
      ctx.lineTo(0, -16 * s * 0.72);
      ctx.closePath();
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(18 * s, 0);
    ctx.lineTo(-11 * s, 10 * s);
    ctx.lineTo(-5 * s, 0);
    ctx.lineTo(-11 * s, -10 * s);
    ctx.closePath();
    ctx.fillStyle = player.flash > 0 ? "#ffffff" : "#f2f2f2";
    ctx.fill();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(6 * s, 0);
    ctx.lineTo(-3 * s, 3 * s);
    ctx.lineTo(-1 * s, 0);
    ctx.lineTo(-3 * s, -3 * s);
    ctx.closePath();
    ctx.fillStyle = "#000000";
    ctx.fill();
    ctx.restore();

    var dashRatio = player.dashCd <= 0 ? 1 : 1 - player.dashCd / (player.dashMax * mods.dashCd);
    ctx.beginPath();
    ctx.arc(player.x, player.y, player.r + 12, -Math.PI / 2, -Math.PI / 2 + TAU * dashRatio);
    ctx.strokeStyle = dashRatio >= 1 ? "#ffffff" : "#8a8a8a";
    ctx.lineWidth = 1.4;
    ctx.stroke();

    if (mods.shield > 0) {
      ctx.beginPath();
      ctx.arc(player.x, player.y, player.r + 18, 0, TAU);
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 4]);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  function drawEnemy(e) {
    ctx.save();
    var flash = e.flash > 0;
    if (e.type === "drifter") {
      drawPoly(e.x, e.y, e.r, 6, e.angle, flash ? "#ffffff" : "#2a2a2a", flash ? "#ffffff" : "#9a9a9a", 1.5);
    } else if (e.type === "splitter") {
      ctx.translate(e.x, e.y);
      ctx.rotate(e.angle * 0.4);
      ctx.fillStyle = flash ? "#ffffff" : "#141414";
      ctx.strokeStyle = flash ? "#ffffff" : "#e0e0e0";
      ctx.lineWidth = 2.2;
      ctx.fillRect(-e.r, -e.r, e.r * 2, e.r * 2);
      ctx.strokeRect(-e.r, -e.r, e.r * 2, e.r * 2);
      ctx.strokeStyle = "#8a8a8a";
      ctx.lineWidth = 1.2;
      ctx.strokeRect(-e.r * 0.4, -e.r * 0.4, e.r * 0.8, e.r * 0.8);
    } else if (e.type === "shard") {
      ctx.translate(e.x, e.y);
      ctx.rotate(e.angle);
      ctx.fillStyle = flash ? "#ffffff" : "#1a1a1a";
      ctx.strokeStyle = "#cfcfcf";
      ctx.lineWidth = 1.4;
      ctx.fillRect(-e.r, -e.r, e.r * 2, e.r * 2);
      ctx.strokeRect(-e.r, -e.r, e.r * 2, e.r * 2);
    } else if (e.type === "dasher") {
      ctx.translate(e.x, e.y);
      var face = Math.atan2(e.vy, e.vx);
      if (e.state === "wind") face = Math.atan2(e.dashDy, e.dashDx);
      ctx.rotate(face);
      ctx.beginPath();
      ctx.moveTo(e.r + 6, 0);
      ctx.lineTo(-e.r, e.r * 0.75);
      ctx.lineTo(-e.r * 0.35, 0);
      ctx.lineTo(-e.r, -e.r * 0.75);
      ctx.closePath();
      ctx.fillStyle = flash ? "#ffffff" : "#101010";
      ctx.fill();
      ctx.strokeStyle = e.state === "wind" ? "#ffffff" : "#f0f0f0";
      ctx.lineWidth = e.state === "wind" ? 2.2 : 1.6;
      ctx.stroke();
      if (e.state === "wind") {
        ctx.beginPath();
        ctx.moveTo(e.r + 10, 0);
        ctx.lineTo(e.r + 34 + e.telegraph * 22, 0);
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }
    } else if (e.type === "boss") {
      drawPoly(e.x, e.y, e.r, 8, e.angle, flash ? "#ffffff" : "#0a0a0a", flash ? "#ffffff" : "#ffffff", e.state === "wind" ? 3.2 : 2.4);
      drawPoly(e.x, e.y, e.r * 0.62, 8, -e.angle * 1.4, null, "#c8c8c8", 1.4);
      ctx.save();
      ctx.translate(e.x, e.y);
      ctx.rotate(e.angle * 0.8);
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(-12, -12, 24, 24);
      ctx.restore();
      ctx.beginPath();
      ctx.arc(e.x, e.y, 5, 0, TAU);
      ctx.fillStyle = "#ffffff";
      ctx.fill();
      if (e.state === "wind") {
        ctx.beginPath();
        ctx.arc(e.x, e.y, e.r + 10 + e.telegraph * 28, 0, TAU);
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }
    } else {
      ctx.beginPath();
      ctx.arc(e.x, e.y, e.r, 0, TAU);
      ctx.strokeStyle = flash ? "#ffffff" : "#d0d0d0";
      ctx.lineWidth = e.state === "collapse" ? 2.4 : 1.7;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(e.x, e.y, 4.2, 0, TAU);
      ctx.fillStyle = "#ffffff";
      ctx.fill();
      for (var i = 0; i < 3; i++) {
        var a = e.angle + (i / 3) * TAU;
        ctx.beginPath();
        ctx.moveTo(e.x + Math.cos(a) * (e.r - 1), e.y + Math.sin(a) * (e.r - 1));
        ctx.lineTo(e.x + Math.cos(a) * (e.r + 7), e.y + Math.sin(a) * (e.r + 7));
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  function drawBossBar() {
    var boss = livingBoss();
    if (!boss || mode === "title") return;
    var w = 320;
    var h = 8;
    var x = (viewW - w) * 0.5;
    var y = 126;
    ctx.fillStyle = "#000000";
    ctx.fillRect(viewW * 0.5 - 36, y - 26, 72, 14);
    ctx.fillStyle = "#8a8a8a";
    ctx.font = "11px -apple-system, SF Pro, Inter, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("WARDEN", viewW * 0.5, y - 14);
    ctx.strokeStyle = "#262626";
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, w, h);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(x + 1, y + 1, (w - 2) * clamp(boss.hp / boss.maxHp, 0, 1), h - 2);
  }

  function drawWorld() {
    var i;
    drawGrid();

    if (mode === "title") {
      for (i = 0; i < ambient.length; i++) {
        var a = ambient[i];
        ctx.globalAlpha = 0.35;
        if (a.kind === 0) drawPoly(a.x, a.y, a.r, 6, a.a, "#1a1a1a", "#3a3a3a", 1);
        else if (a.kind === 1) {
          ctx.strokeStyle = "#3a3a3a";
          ctx.strokeRect(a.x - a.r, a.y - a.r, a.r * 2, a.r * 2);
        } else if (a.kind === 2) {
          ctx.beginPath();
          ctx.arc(a.x, a.y, a.r, 0, TAU);
          ctx.strokeStyle = "#3a3a3a";
          ctx.stroke();
        } else if (a.kind === 3) {
          drawPoly(a.x, a.y, a.r, 3, a.a, "#141414", "#4a4a4a", 1);
        } else {
          drawPoly(a.x, a.y, a.r, 8, a.a, null, "#3a3a3a", 1.2);
        }
        ctx.globalAlpha = 1;
      }
    }

    for (i = 0; i < pickups.length; i++) {
      var pk = pickups[i];
      ctx.save();
      ctx.translate(pk.x, pk.y + Math.sin(pk.bob) * 2);
      ctx.rotate(pk.kind === "xp" ? runTime * 1.8 : runTime * 1.4);
      ctx.strokeStyle = "#ffffff";
      ctx.fillStyle = "#ffffff";
      ctx.lineWidth = 1.4;
      if (pk.kind === "heal") {
        ctx.beginPath();
        ctx.moveTo(-6, 0);
        ctx.lineTo(6, 0);
        ctx.moveTo(0, -6);
        ctx.lineTo(0, 6);
        ctx.stroke();
      } else if (pk.kind === "shield") {
        ctx.beginPath();
        ctx.arc(0, 0, 7, 0, TAU);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.moveTo(0, -pk.r);
        ctx.lineTo(pk.r * 0.72, 0);
        ctx.lineTo(0, pk.r);
        ctx.lineTo(-pk.r * 0.72, 0);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    for (i = 0; i < bullets.items.length; i++) {
      var b = bullets.items[i];
      if (!b.alive) continue;
      var ang = Math.atan2(b.vy, b.vx);
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(ang);
      ctx.strokeStyle = "rgba(255,255,255,0.38)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-42, 0);
      ctx.lineTo(-8, 0);
      ctx.stroke();
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(-9, -2, 18, 4);
      ctx.restore();
    }

    for (i = 0; i < bolts.items.length; i++) {
      var bolt = bolts.items[i];
      if (!bolt.alive) continue;
      ctx.save();
      ctx.translate(bolt.x, bolt.y);
      ctx.rotate(bolt.spin);
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, -bolt.r);
      ctx.lineTo(bolt.r, 0);
      ctx.lineTo(0, bolt.r);
      ctx.lineTo(-bolt.r, 0);
      ctx.closePath();
      ctx.stroke();
      ctx.restore();
    }

    for (i = 0; i < enemies.length; i++) {
      if (enemies[i].alive) drawEnemy(enemies[i]);
    }

    if (mode !== "title") drawPlayer();

    for (i = 0; i < particles.items.length; i++) {
      var p = particles.items[i];
      if (!p.alive) continue;
      var alpha = clamp(p.life / p.max, 0, 1);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.strokeStyle = "#ffffff";
      ctx.fillStyle = "#ffffff";
      if (p.kind === 1) {
        ctx.lineWidth = p.w;
        ctx.beginPath();
        ctx.moveTo(-p.size * 0.5, 0);
        ctx.lineTo(p.size * 0.5, 0);
        ctx.stroke();
      } else {
        ctx.fillRect(-p.size * 0.5, -p.size * 0.5, p.size, p.size);
      }
      ctx.restore();
    }

    ctx.font = "600 16px ui-monospace, SF Mono, Menlo, monospace";
    ctx.textAlign = "center";
    ctx.lineWidth = 3;
    for (i = 0; i < popups.items.length; i++) {
      var u = popups.items[i];
      if (!u.alive) continue;
      ctx.globalAlpha = clamp(u.life / 0.85, 0, 1);
      ctx.strokeStyle = "#000000";
      ctx.fillStyle = "#ffffff";
      ctx.strokeText(u.text, u.x, u.y);
      ctx.fillText(u.text, u.x, u.y);
      ctx.globalAlpha = 1;
    }

    if (waveBanner > 0 && mode === "play") {
      ctx.globalAlpha = clamp(waveBanner / 0.4, 0, 1);
      ctx.fillStyle = "#ffffff";
      ctx.font = "560 28px -apple-system, SF Pro, Inter, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(isBossWave(wave) ? "Warden  " + pad2(wave) : "Wave " + pad2(wave), viewW * 0.5, viewH * 0.2);
      ctx.globalAlpha = 1;
    }

    drawBossBar();
  }

  function render() {
    try {
      renderFrame();
    } catch (err) {
      document.documentElement.dataset.renderError = String(err && err.message ? err.message : err);
    }
  }

  function renderFrame() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = "#000000";
    ctx.fillRect(0, 0, viewW, viewH);

    var shake = trauma * trauma;
    var ox = 0;
    var oy = 0;
    if (shake > 0 && !(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches)) {
      ox = (Math.sin(shakeT * 1.7) * 5 + Math.sin(shakeT * 2.6) * 2) * shake;
      oy = (Math.cos(shakeT * 1.9) * 4 + Math.sin(shakeT * 3.1) * 2) * shake;
    }
    ctx.save();
    ctx.translate(ox, oy);
    drawWorld();
    ctx.restore();

    if (hurtFlash > 0) {
      ctx.fillStyle = "rgba(255,255,255," + (hurtFlash * 0.18) + ")";
      ctx.fillRect(0, 0, viewW, viewH);
    }
  }

  function startFromTitle() {
    NyxoltAudio.unlock();
    NyxoltAudio.ui();
    seed = (Date.now() % 100000) + 1;
    resetRun(1);
  }

  function pauseGame() {
    if (mode !== "play") return;
    mode = "pause";
    showScreen("pause");
    document.getElementById("btn-resume").focus();
  }

  function resumeGame() {
    if (mode !== "pause") return;
    mode = "play";
    screens.pause.classList.add("hidden");
    screens.pause.hidden = true;
    canvas.focus();
  }

  function onKey(e, down) {
    keys[e.code] = down;
    if (!down) return;
    if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].indexOf(e.code) !== -1) {
      e.preventDefault();
    }
    NyxoltAudio.unlock();

    if (e.code === "KeyM") {
      setMuted(!muted);
      return;
    }

    if (mode === "title" && (e.code === "Enter" || e.code === "Space")) {
      e.preventDefault();
      startFromTitle();
      return;
    }
    if (mode === "play") {
      if (e.code === "Escape" || e.code === "KeyP") pauseGame();
      if (e.code === "Space") tryDash();
      return;
    }
    if (mode === "pause") {
      if (e.code === "Escape" || e.code === "KeyP" || e.code === "Enter") resumeGame();
      return;
    }
    if (mode === "upgrade") {
      if (e.code === "Digit1" || e.code === "Numpad1") chooseUpgrade(0);
      if (e.code === "Digit2" || e.code === "Numpad2") chooseUpgrade(1);
      if (e.code === "Digit3" || e.code === "Numpad3") chooseUpgrade(2);
      if (e.code === "ArrowRight" || e.code === "ArrowLeft") {
        var cards = document.querySelectorAll("#upgrade-cards .card");
        if (!cards.length) return;
        var idx = 0;
        for (var c = 0; c < cards.length; c++) if (cards[c] === document.activeElement) idx = c;
        idx = e.code === "ArrowRight" ? (idx + 1) % cards.length : (idx + cards.length - 1) % cards.length;
        cards[idx].focus();
      }
      if (e.code === "Enter") {
        var focused = document.activeElement;
        var list = document.querySelectorAll("#upgrade-cards .card");
        for (var k = 0; k < list.length; k++) {
          if (list[k] === focused) chooseUpgrade(k);
        }
      }
      return;
    }
    if (mode === "over" && (e.code === "Enter" || e.code === "KeyR" || e.code === "Space")) {
      e.preventDefault();
      seed = (Date.now() % 100000) + 3;
      resetRun(1);
    }
  }

  function bindUi() {
    document.getElementById("btn-start").addEventListener("click", startFromTitle);
    document.getElementById("btn-resume").addEventListener("click", resumeGame);
    document.getElementById("btn-pause-restart").addEventListener("click", function () {
      seed = (Date.now() % 100000) + 5;
      resetRun(1);
    });
    document.getElementById("btn-pause-title").addEventListener("click", goTitle);
    document.getElementById("btn-restart").addEventListener("click", function () {
      seed = (Date.now() % 100000) + 7;
      resetRun(1);
    });
    document.getElementById("btn-over-title").addEventListener("click", goTitle);
    document.getElementById("btn-mute").addEventListener("click", function () {
      NyxoltAudio.unlock();
      setMuted(!muted);
    });
    document.getElementById("btn-craft-needle").addEventListener("click", function () {
      NyxoltAudio.ui();
      setCraft(0);
    });
    document.getElementById("btn-craft-frame").addEventListener("click", function () {
      NyxoltAudio.ui();
      setCraft(1);
    });

    window.addEventListener("keydown", function (e) { onKey(e, true); });
    window.addEventListener("keyup", function (e) { onKey(e, false); });
    window.addEventListener("blur", function () {
      keys = Object.create(null);
      if (mode === "play" && !demo) pauseGame();
    });
    window.addEventListener("resize", resize);

    canvas.addEventListener("mousemove", function (e) {
      var rect = canvas.getBoundingClientRect();
      mouse.x = e.clientX - rect.left;
      mouse.y = e.clientY - rect.top;
      mouse.active = true;
      mouse.inside = true;
    });
    canvas.addEventListener("mouseleave", function () {
      mouse.inside = false;
    });
    canvas.addEventListener("mousedown", function () {
      NyxoltAudio.unlock();
      mouse.active = true;
    });
  }

  function runSelfTest() {
    var lines = [];
    function check(name, ok) {
      lines.push((ok ? "PASS" : "FAIL") + " " + name);
    }
    var pool = makePool(3, makeBullet);
    var a = pool.acquire();
    var b = pool.acquire();
    var c = pool.acquire();
    var d = pool.acquire();
    check("pool fills", !!(a && b && c));
    check("pool caps", d === null);
    a.alive = false;
    check("pool reuse", pool.acquire() === a);

    combo = 1;
    check("combo x1", comboMultiplier() === 1);
    combo = 4;
    check("combo x2", comboMultiplier() === 2);
    combo = 10;
    check("combo x4", comboMultiplier() === 4);
    combo = 0;

    var spec = enemySpec("splitter", 3);
    check("splitter hp", spec.hp === 3);
    check("format time", formatTime(75) === "01:15");
    check("xp need lv1", xpNeedFor(1) === 8);
    check("xp need lv4", xpNeedFor(4) === 17);
    check("boss wave 3", isBossWave(3) === true);
    check("boss wave 4", isBossWave(4) === false);
    check("boss radius", enemySpec("boss", 3).r === 64);
    check("drifter larger", enemySpec("drifter", 1).r >= 24);
    check("three upgrades", pickUpgrades().length === 3);

    var savedXp = xp;
    var savedLevel = level;
    var savedNeed = xpNeed;
    var savedPending = pendingLevels;
    xp = 0;
    level = 1;
    xpNeed = xpNeedFor(1);
    pendingLevels = 0;
    addXp(8);
    check("level up at 8", level === 2 && pendingLevels === 1 && xp === 0);
    xp = savedXp;
    level = savedLevel;
    xpNeed = savedNeed;
    pendingLevels = savedPending;

    var failed = lines.filter(function (l) { return l.indexOf("FAIL") === 0; }).length;
    var el = document.getElementById("selftest");
    el.hidden = false;
    el.classList.remove("hidden");
    el.textContent = (failed ? "SELFTEST FAIL " : "SELFTEST PASS ") + lines.join(" | ");
    document.title = failed ? "Nyxolt selftest fail" : "Nyxolt selftest pass";
    document.documentElement.dataset.selftest = failed ? "fail" : "pass";
  }

  function placeDemoCast() {
    enemies = [];
    spawnQueue = [];
    bolts.clear();
    var cast = [
      ["drifter", 0.12, 0.22],
      ["drifter", 0.22, 0.16],
      ["drifter", 0.78, 0.18],
      ["drifter", 0.90, 0.28],
      ["drifter", 0.08, 0.48],
      ["drifter", 0.14, 0.70],
      ["drifter", 0.30, 0.84],
      ["drifter", 0.52, 0.88],
      ["drifter", 0.70, 0.82],
      ["drifter", 0.88, 0.68],
      ["drifter", 0.94, 0.48],
      ["drifter", 0.40, 0.18],
      ["splitter", 0.24, 0.62],
      ["splitter", 0.76, 0.74],
      ["splitter", 0.62, 0.22],
      ["dasher", 0.34, 0.30],
      ["dasher", 0.68, 0.36],
      ["dasher", 0.46, 0.78],
      ["orbiter", 0.28, 0.44],
      ["orbiter", 0.82, 0.42],
      ["orbiter", 0.58, 0.68],
      ["shard", 0.36, 0.58],
      ["shard", 0.64, 0.54],
      ["drifter", 0.18, 0.36],
      ["drifter", 0.84, 0.58],
      ["drifter", 0.48, 0.14],
      ["drifter", 0.08, 0.86],
      ["drifter", 0.92, 0.84],
      ["splitter", 0.12, 0.28],
      ["dasher", 0.86, 0.16],
      ["orbiter", 0.18, 0.78],
      ["drifter", 0.26, 0.92],
      ["drifter", 0.44, 0.94],
      ["drifter", 0.62, 0.92],
      ["drifter", 0.80, 0.90],
      ["splitter", 0.50, 0.74],
      ["dasher", 0.90, 0.78],
      ["orbiter", 0.72, 0.58],
      ["shard", 0.54, 0.64],
      ["boss", 0.70, 0.30]
    ];
    cast.forEach(function (row) {
      spawnEnemy(row[0], viewW * row[1], viewH * row[2], wave);
    });
    var boss = livingBoss();
    if (boss) {
      boss.hp = Math.round(boss.maxHp * 0.62);
      boss.state = "wind";
      boss.timer = 0.28;
      boss.telegraph = 0.5;
    }
  }

  function leaveDemoShots() {
    var shots = [
      [0.50, 0.50, 0.70, 0.30],
      [0.54, 0.48, 0.28, 0.44],
      [0.52, 0.52, 0.62, 0.68],
      [0.48, 0.50, 0.34, 0.30],
      [0.56, 0.46, 0.82, 0.42],
      [0.46, 0.54, 0.24, 0.62],
      [0.58, 0.50, 0.76, 0.74],
      [0.50, 0.46, 0.58, 0.22],
      [0.60, 0.44, 0.86, 0.16],
      [0.44, 0.52, 0.12, 0.28],
      [0.42, 0.58, 0.18, 0.78],
      [0.62, 0.54, 0.88, 0.68],
      [0.54, 0.58, 0.70, 0.82],
      [0.46, 0.48, 0.22, 0.16],
      [0.52, 0.42, 0.48, 0.14],
      [0.58, 0.56, 0.84, 0.58],
      [0.62, 0.40, 0.78, 0.18],
      [0.40, 0.60, 0.26, 0.92],
      [0.48, 0.64, 0.44, 0.94],
      [0.54, 0.66, 0.62, 0.92],
      [0.60, 0.62, 0.80, 0.90],
      [0.64, 0.58, 0.90, 0.78],
      [0.50, 0.60, 0.50, 0.74],
      [0.56, 0.50, 0.72, 0.58]
    ];
    shots.forEach(function (s, idx) {
      var b = bullets.acquire();
      if (!b) return;
      var t = 0.28 + (idx % 5) * 0.12;
      var x0 = viewW * s[0];
      var y0 = viewH * s[1];
      var x1 = viewW * s[2];
      var y1 = viewH * s[3];
      var d = norm(x1 - x0, y1 - y0);
      b.x = x0 + (x1 - x0) * t;
      b.y = y0 + (y1 - y0) * t;
      b.vx = d.x * 640;
      b.vy = d.y * 640;
      b.life = 0.9;
      b.pierce = 0;
      b.hit = [];
      b.dmg = 1;
    });
    var rings = [
      [0.70, 0.30, 0.0],
      [0.70, 0.30, 0.7],
      [0.70, 0.30, 1.4],
      [0.70, 0.30, 2.1],
      [0.70, 0.30, 2.8],
      [0.70, 0.30, 3.5],
      [0.70, 0.30, 4.2],
      [0.70, 0.30, 4.9]
    ];
    rings.forEach(function (r, i) {
      spawnBolt(viewW * r[0] + Math.cos(r[2]) * (38 + i * 6), viewH * r[1] + Math.sin(r[2]) * (38 + i * 6), r[2], 190);
    });
  }

  function placeDemoPickups() {
    pickups = [];
    var spots = [
      [0.40, 0.48], [0.54, 0.46], [0.42, 0.64], [0.58, 0.60],
      [0.33, 0.52], [0.61, 0.50], [0.50, 0.70], [0.36, 0.38],
      [0.66, 0.58], [0.47, 0.40], [0.28, 0.70], [0.74, 0.66],
      [0.22, 0.42], [0.80, 0.50], [0.46, 0.82], [0.64, 0.80]
    ];
    spots.forEach(function (s, i) {
      dropPickup(viewW * s[0], viewH * s[1], i === 9 ? "heal" : "xp", 1);
    });
  }

  function setupDemo() {
    demo = true;
    seed = 19;
    mouse.active = true;
    resetRun(6);
    player.x = viewW * 0.46;
    player.y = viewH * 0.54;
    player.hp = 4;
    mods.spread = 1;
    placeDemoCast();
    var frames = 60 * 2;
    for (var i = 0; i < frames; i++) update(STEP);
    player.x = viewW * 0.46;
    player.y = viewH * 0.56;
    player.vx = 0;
    player.vy = 0;
    player.hp = 4;
    player.iframes = 0;
    placeDemoCast();
    bullets.clear();
    particles.clear();
    popups.clear();
    leaveDemoShots();
    placeDemoPickups();
    combo = 10;
    comboTimer = 1.4;
    score = Math.max(score, 8640);
    level = 5;
    xp = 9;
    xpNeed = xpNeedFor(5);
    pendingLevels = 0;
    waveBanner = 0;
    burst(player.x + 86, player.y - 42, 40, 300, 1.8, 0);
    burst(player.x + 86, player.y - 42, 18, 220, 1.8, 1);
    burst(player.x - 110, player.y + 56, 26, 250, 1.8, 0);
    burst(player.x + 140, player.y + 24, 18, 210, 1.8, 1);
    burst(viewW * 0.76, viewH * 0.74, 16, 190, 1.8, 0);
    burst(viewW * 0.70, viewH * 0.30, 22, 240, 1.8, 1);
    burst(viewW * 0.24, viewH * 0.62, 18, 210, 1.8, 0);
    burst(viewW * 0.82, viewH * 0.58, 14, 180, 1.8, 1);
    burst(viewW * 0.50, viewH * 0.78, 16, 200, 1.8, 0);
    popup(player.x + 92, player.y - 58, "+400");
    popup(player.x - 108, player.y + 32, "+180");
    popup(viewW * 0.70, viewH * 0.22, "+2500");
    popup(viewW * 0.24, viewH * 0.58, "+250");
    popup(viewW * 0.78, viewH * 0.70, "+220");
    demoFrozen = true;
    updateHud();
    render();
    document.documentElement.dataset.demo = "ready";
  }

  function loop(now) {
    if (!loop.last) loop.last = now;
    var dt = (now - loop.last) / 1000;
    loop.last = now;
    if (dt > 0.1) dt = 0.1;
    loop.acc = (loop.acc || 0) + dt;
    while (loop.acc >= STEP) {
      update(STEP);
      loop.acc -= STEP;
    }
    render();
    requestAnimationFrame(loop);
  }

  window.addEventListener("error", function (ev) {
    document.documentElement.dataset.bootError = ev.message || "error";
  });

  function boot() {
    resize();
    bindUi();
    var params = new URLSearchParams(window.location.search);
    if (params.get("selftest") === "1") runSelfTest();
    if (params.get("demo") === "1") {
      setupDemo();
    } else if (params.get("demo") === "upgrade") {
      setupDemo();
      pendingLevels = 1;
      offerUpgrade();
    } else if (params.get("demo") === "pause") {
      demo = true;
      seed = 19;
      setupDemo();
      demoFrozen = false;
      pauseGame();
    } else if (params.get("demo") === "over") {
      demo = true;
      seed = 19;
      resetRun(3);
      score = 8640;
      wavesCleared = 5;
      runTime = 96;
      if (player) player.hp = 0;
      endRun();
    } else {
      goTitle();
      render();
    }
    document.documentElement.dataset.ready = "1";
    requestAnimationFrame(loop);
  }

  canvas.tabIndex = 0;
  boot();
})();
