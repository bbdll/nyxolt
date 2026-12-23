(function (global) {
  "use strict";

  var ctx = null;
  var master = null;
  var muted = false;
  var unlocked = false;

  function ensure() {
    if (ctx) return ctx;
    var AC = global.AudioContext || global.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.22;
    master.connect(ctx.destination);
    return ctx;
  }

  function unlock() {
    var audio = ensure();
    if (!audio) return;
    if (audio.state === "suspended") {
      audio.resume().catch(function () {});
    }
    unlocked = true;
  }

  function envGain(duration, peak) {
    var g = ctx.createGain();
    var now = ctx.currentTime;
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(peak, now + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    g.connect(master);
    return g;
  }

  function tone(freq, duration, type, peak, slide) {
    if (!ensure() || muted || !unlocked) return;
    var osc = ctx.createOscillator();
    var g = envGain(duration, peak);
    osc.type = type || "square";
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    if (slide) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, slide), ctx.currentTime + duration);
    }
    osc.connect(g);
    osc.start();
    osc.stop(ctx.currentTime + duration + 0.02);
  }

  function noise(duration, peak, hpFreq) {
    if (!ensure() || muted || !unlocked) return;
    var length = Math.max(1, Math.floor(ctx.sampleRate * duration));
    var buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    var data = buffer.getChannelData(0);
    for (var i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    var src = ctx.createBufferSource();
    src.buffer = buffer;
    var filter = ctx.createBiquadFilter();
    filter.type = "highpass";
    filter.frequency.value = hpFreq || 800;
    var g = envGain(duration, peak);
    src.connect(filter);
    filter.connect(g);
    src.start();
  }

  var api = {
    unlock: unlock,
    setMuted: function (value) {
      muted = !!value;
      if (master) master.gain.value = muted ? 0 : 0.22;
    },
    isMuted: function () {
      return muted;
    },
    shoot: function () {
      tone(920, 0.045, "square", 0.18, 640);
    },
    hit: function () {
      noise(0.05, 0.22, 1200);
      tone(180, 0.06, "triangle", 0.16, 90);
    },
    kill: function () {
      tone(420, 0.09, "square", 0.16, 140);
      noise(0.08, 0.18, 600);
    },
    bigKill: function () {
      tone(260, 0.14, "sawtooth", 0.14, 70);
      noise(0.12, 0.22, 400);
    },
    dash: function () {
      noise(0.1, 0.2, 500);
      tone(240, 0.08, "triangle", 0.12, 520);
    },
    hurt: function () {
      tone(140, 0.16, "square", 0.2, 70);
    },
    wave: function () {
      tone(330, 0.1, "square", 0.14);
      setTimeout(function () {
        tone(495, 0.12, "square", 0.14);
      }, 90);
    },
    ui: function () {
      tone(640, 0.04, "square", 0.1);
    },
    pickup: function () {
      tone(520, 0.07, "triangle", 0.14, 780);
    },
    level: function () {
      tone(392, 0.08, "square", 0.13);
      setTimeout(function () {
        tone(523, 0.1, "square", 0.13);
      }, 70);
      setTimeout(function () {
        tone(659, 0.12, "square", 0.12);
      }, 150);
    },
    boss: function () {
      tone(110, 0.22, "sawtooth", 0.16, 70);
      noise(0.16, 0.18, 280);
    },
    over: function () {
      tone(220, 0.28, "sawtooth", 0.16, 60);
    }
  };

  global.NyxoltAudio = api;
})(window);
