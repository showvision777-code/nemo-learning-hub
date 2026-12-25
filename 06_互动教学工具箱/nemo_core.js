/* NEMO 秘密学习基地 · 统一数据中台、语音引擎、单词本、护眼计时、双人打分与谷歌网盘存档引擎 v2.1 */
(function (global) {
  var KEYS = {
    VOCAB: "nemo_vocab_bank_v2",
    FEEDBACK: "nemo_feedback_v2",
    MEDALS: "nemo_medals_v2",
    SETTINGS: "nemo_settings_v2",
    DIRTY: "nemo_unsaved_dirty_v2"
  };

  var cloudOnline = false;
  var syncTimer = null;

  function safeRead(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) {
      return fallback;
    }
  }

  function safeWrite(key, val) {
    try {
      localStorage.setItem(key, JSON.stringify(val));
      return true;
    } catch (e) {
      return false;
    }
  }

  function markDirty() {
    try { localStorage.setItem(KEYS.DIRTY, "1"); } catch (e) {}
    updateSyncStatusUI();
    scheduleCloudSave();
  }

  function clearDirty() {
    try { localStorage.setItem(KEYS.DIRTY, "0"); } catch (e) {}
    updateSyncStatusUI();
  }

  function isDirty() {
    try { return localStorage.getItem(KEYS.DIRTY) === "1"; } catch (e) { return false; }
  }

  // ===== 0. Public Web PIN Gate (8889) =====
  var PIN_AUTH_KEY = "nemo_pin_unlocked_v1";
  // Salted FNV-1a hash of "nemo_cv18_8889" so PIN isn't stored as raw plaintext
  var PIN_HASH_TARGET = "7dc4251d";
  function hashPin(code) {
    var str = "nemo_cv18_" + String(code || "");
    var h = 2166136261;
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(16);
  }

  function isPublicHosted() {
    var proto = global.location.protocol;
    var host = global.location.hostname || "";
    if (proto === "file:") return false;
    if (/^(localhost|127\.0\.0\.1)$/i.test(host)) return false;
    return true;
  }

  function enforcePinGate(forceShow) {
    if (!forceShow && !isPublicHosted()) return;
    try {
      if (!forceShow && localStorage.getItem(PIN_AUTH_KEY) === PIN_HASH_TARGET) return;
    } catch (e) {}

    if (document.getElementById("nemoPinGate")) return;
    var gate = document.createElement("div");
    gate.className = "nemo-pin-gate";
    gate.id = "nemoPinGate";
    gate.innerHTML =
      '<div class="pin-card">' +
        '<div style="font-size:40px; margin-bottom:6px;">⚓</div>' +
        '<h2 style="font-size:23px; color:#16325C; margin-bottom:6px;">NEMO 秘密学习基地</h2>' +
        '<p style="font-size:15px; color:#52637A;">家庭专属访问保护，请输入 4 位通行验证码</p>' +
        '<div class="pin-dots" id="pinDots">' +
          '<div class="pin-dot"></div><div class="pin-dot"></div><div class="pin-dot"></div><div class="pin-dot"></div>' +
        '</div>' +
        '<div id="pinErr" style="min-height:22px; font-size:14.5px; font-weight:700; color:#DC2626;"></div>' +
        '<div class="pin-pad" id="pinPad">' +
          '<button type="button" class="pin-key" data-k="1">1</button>' +
          '<button type="button" class="pin-key" data-k="2">2</button>' +
          '<button type="button" class="pin-key" data-k="3">3</button>' +
          '<button type="button" class="pin-key" data-k="4">4</button>' +
          '<button type="button" class="pin-key" data-k="5">5</button>' +
          '<button type="button" class="pin-key" data-k="6">6</button>' +
          '<button type="button" class="pin-key" data-k="7">7</button>' +
          '<button type="button" class="pin-key" data-k="8">8</button>' +
          '<button type="button" class="pin-key" data-k="9">9</button>' +
          '<button type="button" class="pin-key key-del" data-k="del">删除</button>' +
          '<button type="button" class="pin-key" data-k="0">0</button>' +
          '<button type="button" class="pin-key key-ok" data-k="ok">进入</button>' +
        '</div>' +
      '</div>';
    document.body.appendChild(gate);

    var entered = "";
    function drawDots() {
      var dots = gate.querySelectorAll(".pin-dot");
      for (var i = 0; i < 4; i++) {
        dots[i].textContent = i < entered.length ? "●" : "";
        dots[i].classList.toggle("filled", i < entered.length);
      }
    }
    function tryUnlock() {
      if (hashPin(entered) === PIN_HASH_TARGET) {
        try { localStorage.setItem(PIN_AUTH_KEY, PIN_HASH_TARGET); } catch (e) {}
        document.removeEventListener("keydown", onKey);
        gate.remove();
        fanfare();
        toast("⚓ 验证通过！欢迎回到 NEMO 秘密基地！");
      } else {
        tone(220, 0.16, "sawtooth");
        gate.querySelector("#pinErr").textContent = "验证码不对哦，请重新输入！";
        entered = "";
        drawDots();
      }
    }
    function press(k) {
      gate.querySelector("#pinErr").textContent = "";
      if (k === "del") {
        entered = entered.slice(0, -1);
        drawDots();
      } else if (k === "ok") {
        tryUnlock();
      } else if (/^\d$/.test(k) && entered.length < 4) {
        entered += k;
        tone(520, 0.05);
        drawDots();
        if (entered.length === 4) setTimeout(tryUnlock, 140);
      }
    }
    function onKey(e) {
      if (e.key >= "0" && e.key <= "9") press(e.key);
      else if (e.key === "Backspace") press("del");
      else if (e.key === "Enter") press("ok");
    }
    document.addEventListener("keydown", onKey);
    gate.querySelectorAll(".pin-key").forEach(function (btn) {
      btn.addEventListener("click", function () { press(btn.getAttribute("data-k")); });
    });
  }

  // Trigger PIN Gate immediately once DOM is ready when hosted publicly
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", function () { enforcePinGate(false); });
  } else {
    enforcePinGate(false);
  }

  // ===== 1. Settings (Rate & Accent) =====
  var settings = safeRead(KEYS.SETTINGS, { rate: 0.75, lang: "en-GB" });

  // ===== 2. Speech Synthesis & Web Audio SFX =====
  var voices = [];
  function loadVoices() {
    if (!global.speechSynthesis) return;
    voices = global.speechSynthesis.getVoices() || [];
  }
  loadVoices();
  if (global.speechSynthesis && global.speechSynthesis.onvoiceschanged !== undefined) {
    global.speechSynthesis.onvoiceschanged = loadVoices;
  }

  function pickVoice(lang) {
    if (!voices.length) loadVoices();
    var p = (lang || "en-GB").toLowerCase();
    var exact = voices.filter(function (v) { return (v.lang || "").toLowerCase().indexOf(p) === 0; });
    var nat = exact.filter(function (v) { return /natural|online|google|libby|sonia|aria|jenny|ryan/i.test(v.name); });
    if (nat.length) return nat[0];
    if (exact.length) return exact[0];
    var anyEn = voices.filter(function (v) { return /^en/i.test(v.lang || ""); });
    return anyEn.length ? anyEn[0] : null;
  }

  function speak(text, onEnd) {
    if (!global.speechSynthesis || !text) { if (onEnd) onEnd(); return; }
    try {
      global.speechSynthesis.cancel();
      var u = new SpeechSynthesisUtterance(text);
      u.lang = settings.lang;
      u.rate = settings.rate;
      var v = pickVoice(settings.lang);
      if (v) u.voice = v;
      if (onEnd) u.onend = onEnd;
      global.speechSynthesis.speak(u);
    } catch (e) { if (onEnd) onEnd(); }
  }

  var audioCtx = null;
  function tone(freq, dur, type) {
    try {
      if (!audioCtx) audioCtx = new (global.AudioContext || global.webkitAudioContext)();
      var o = audioCtx.createOscillator();
      var g = audioCtx.createGain();
      o.type = type || "triangle";
      o.frequency.value = freq;
      g.gain.setValueAtTime(0.11, audioCtx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + (dur || 0.12));
      o.connect(g); g.connect(audioCtx.destination);
      o.start(); o.stop(audioCtx.currentTime + (dur || 0.12));
    } catch (e) {}
  }

  function fanfare() {
    [523, 659, 784, 1046].forEach(function (f, i) {
      setTimeout(function () { tone(f, 0.22, "triangle"); }, i * 105);
    });
  }

  // ===== 3. Toast Helper =====
  var toastEl = null;
  var toastTimer = null;
  function toast(msg) {
    if (!toastEl) {
      toastEl = document.createElement("div");
      toastEl.className = "nemo-toast";
      document.body.appendChild(toastEl);
    }
    toastEl.textContent = msg;
    toastEl.classList.add("show");
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove("show"); }, 2600);
  }

  // ===== 4. Unified Vocabulary Bank =====
  var STARTER_WORDS = [
    { word: "flight deck", cn: "飞行甲板", ipa: "/flaɪt dek/", tip: "flight(飞行) + deck(甲板)", example: "A jet takes off from the flat flight deck.", cat: "航母战机" },
    { word: "catapult", cn: "电磁弹射器 / 投石机", ipa: "/ˈkætəpʌlt/", tip: "ca·ta·pult，古代攻城投石机 → 福建舰电磁弹射器！", example: "The Fujian carrier uses a strong catapult.", cat: "航母战机" },
    { word: "radar", cn: "雷达", ipa: "/ˈreɪdɑː/", tip: "R-A-D-A-R 正反拼写一模一样的回文词！", example: "The radar spots planes far away in the sky.", cat: "航母战机" },
    { word: "island", cn: "舰岛 / 岛屿", ipa: "/ˈaɪlənd/", tip: "注意 s 不发音！甲板上的指挥小岛。", example: "Captains watch the sea from the tall island.", cat: "航母战机" },
    { word: "hangar", cn: "机库", ipa: "/ˈhæŋə/", tip: "han·gar，航母肚子里的巨型飞机车库。", example: "Many planes rest safely inside the big hangar.", cat: "航母战机" },
    { word: "carrier", cn: "航空母舰", ipa: "/ˈkæriə/", tip: "carry(搭载) + er = 搭载战机的海上巨人。", example: "Number 18 is China's newest aircraft carrier.", cat: "航母战机" },
    { word: "stealth", cn: "隐身", ipa: "/stelθ/", tip: "steal(悄悄潜行) + th → 躲过敌方雷达！", example: "Stealth planes hide from enemy radar.", cat: "航母战机" },
    { word: "canard", cn: "鸭翼（前置小机翼）", ipa: "/kəˈnɑːd/", tip: "法语原意“小鸭子”，歼-20 灵活转弯的秘密！", example: "The small front canards help the jet turn fast.", cat: "航母战机" },
    { word: "cockpit", cn: "驾驶座舱", ipa: "/ˈkɒkpɪt/", tip: "cock + pit，飞行员坐的透明高科技舱室。", example: "The pilot sits inside the bright glass cockpit.", cat: "航母战机" },
    { word: "missile", cn: "导弹", ipa: "/ˈmɪsaɪl/", tip: "词根 miss = 发送/发射。", example: "The J-20 hides its missiles inside its body.", cat: "航母战机" },
    { word: "excavator", cn: "挖掘机", ipa: "/ˈekskəveɪtə/", tip: "ex(向外) + cav(cave山洞!) + ator(机器)！", example: "The yellow excavator digs a deep tunnel.", cat: "工程机械" },
    { word: "compass", cn: "指南针 / 司南", ipa: "/ˈkʌmpəs/", tip: "明朝郑和下西洋靠它横渡大洋！", example: "Chinese ships had a compass instead of radar.", cat: "侦探历史" },
    { word: "mystery", cn: "谜案 / 神秘事件", ipa: "/ˈmɪstri/", tip: "机长侦探最爱的词：I smell a mystery!", example: "Hmm, I smell a mystery on the flight deck!", cat: "侦探历史" },
    { word: "astronaut", cn: "宇航员", ipa: "/ˈæstrənɔːt/", tip: "astro(星星) + naut(水手) = 在星海航行的水手！", example: "The astronaut floats outside the space station.", cat: "天宫航天" },
    { word: "solar panel", cn: "太阳能电池板", ipa: "/ˈsəʊlə ˈpænl/", tip: "solar(太阳的) + panel(面板)，空间站的电力翅膀！", example: "Giant solar panels give power to Tiangong.", cat: "天宫航天" },
    { word: "submarine", cn: "潜水艇", ipa: "/ˌsʌbməˈriːn/", tip: "sub(在下面) + marine(大海) = 潜入海底的船！", example: "A submarine dives deep under the blue ocean.", cat: "词根工厂" },
    { word: "telescope", cn: "望远镜", ipa: "/ˈtelɪskəʊp/", tip: "tele(远距离) + scope(看) = 看向远方的神器！", example: "Nemo watches Mars through a big telescope.", cat: "词根工厂" },
    { word: "autopilot", cn: "自动驾驶", ipa: "/ˈɔːtəʊpaɪlət/", tip: "auto(自己/自动) + pilot(飞行员)！", example: "The smart airplane turns on its autopilot.", cat: "词根工厂" }
  ];

  function getVocabMap() {
    return safeRead(KEYS.VOCAB, {});
  }

  function recordWord(entry, silent) {
    if (!entry || !entry.word) return;
    var key = entry.word.trim().toLowerCase();
    var skip = { "a":1,"an":1,"the":1,"i":1,"in":1,"on":1,"to":1,"of":1,"is":1,"it":1,"and":1,"or":1,"no":1,"we":1,"you":1,"my":1,"by":1,"at":1,"1":1,"2":1,"3":1,"18":1 };
    if (skip[key] && !entry.force) return;

    var bank = getVocabMap();
    var now = new Date().toISOString().slice(0, 10);
    if (!bank[key]) {
      bank[key] = {
        word: entry.word.trim(),
        cn: entry.cn || "",
        ipa: entry.ipa || "",
        tip: entry.tip || "",
        example: entry.example || "",
        cat: entry.cat || "探索收集",
        seen: 1,
        mastery: 0,
        lastSeen: now
      };
      if (!silent) toast("📥 已收入 NEMO 单词本：" + entry.word.trim());
    } else {
      bank[key].seen = (bank[key].seen || 0) + 1;
      bank[key].lastSeen = now;
      if (entry.cn && !bank[key].cn) bank[key].cn = entry.cn;
      if (entry.ipa && !bank[key].ipa) bank[key].ipa = entry.ipa;
      if (entry.tip && (!bank[key].tip || entry.tip.length > bank[key].tip.length)) bank[key].tip = entry.tip;
      if (entry.example && !bank[key].example) bank[key].example = entry.example;
      if (entry.cat && bank[key].cat === "探索收集") bank[key].cat = entry.cat;
    }
    safeWrite(KEYS.VOCAB, bank);
    updateVocabBadges();
    markDirty();
  }

  function setWordMastery(wordKey, level) {
    var bank = getVocabMap();
    var k = wordKey.trim().toLowerCase();
    if (bank[k]) {
      bank[k].mastery = level;
      bank[k].lastSeen = new Date().toISOString().slice(0, 10);
      safeWrite(KEYS.VOCAB, bank);
      markDirty();
    }
  }

  function seedStarterWords() {
    STARTER_WORDS.forEach(function (w) { recordWord(w, true); });
    return getVocabList();
  }

  function getVocabList() {
    var bank = getVocabMap();
    return Object.keys(bank).map(function (k) { return bank[k]; }).sort(function (a, b) {
      return (a.mastery - b.mastery) || ((b.seen || 0) - (a.seen || 0));
    });
  }

  function updateVocabBadges() {
    var count = Object.keys(getVocabMap()).length;
    document.querySelectorAll(".js-vocab-count").forEach(function (el) {
      el.textContent = count;
    });
  }

  // ===== 5. Medals =====
  function getMedals() {
    var m = safeRead(KEYS.MEDALS, {});
    try {
      if (localStorage.getItem("nemo_medal_a") === "1") m["mod_a"] = true;
      if (localStorage.getItem("nemo_medal_b") === "1") m["mod_b"] = true;
      if (localStorage.getItem("nemo_medal_c") === "1") m["mod_c"] = true;
    } catch (e) {}
    return m;
  }

  function awardMedal(modId, label) {
    var m = getMedals();
    var first = !m[modId];
    m[modId] = true;
    safeWrite(KEYS.MEDALS, m);
    markDirty();
    if (first && label) toast("🏆 解锁新勋章：" + label);
  }

  // ===== 6. Unified Dual Feedback & Rating System =====
  var MODULE_META = {
    "mod_a": "英语套组1 · 中国航母与战机图鉴拆解",
    "mod_b": "英语套组2 · 机长侦探第1集：失踪的雷达芯片",
    "mod_d": "英语套组3 · 天宫空间站互动选择冒险书",
    "mod_e": "英语套组4 · 超级词根与拼读造词工厂",
    "mod_h": "英语套组5 · 超级汽车与高铁时态变形器",
    "mod_i": "英语套组6 · 机长侦探第2集：复兴号高铁谜案",
    "mod_c": "数学套组1 · 思维实验室与航母调度",
    "mod_f": "数学套组2 · 舰队空间几何与一笔画工程",
    "mod_j": "数学套组3 · 密码破译、数列与概率直觉实验",
    "mod_k": "科学AI套组 · 航母浮力、战机升力与训练雷达AI",
    "mod_g": "语文历史1 · 古代黑科技与AI抓虫思辨",
    "mod_l": "语文历史2 · 东西方时空对照与成语策略破案",
    "mod_vocab": "统一中心 · 单词总库与闪卡连线竞技场"
  };

  function getAllFeedback() {
    return safeRead(KEYS.FEEDBACK, {});
  }

  function saveFeedback(modId, data) {
    var all = getAllFeedback();
    data.updatedAt = new Date().toLocaleString("zh-CN", { hour12: false });
    data.moduleName = MODULE_META[modId] || modId;
    all[modId] = data;
    safeWrite(KEYS.FEEDBACK, all);
    markDirty();
  }

  // ===== 7. Google Drive Archive Export / Smart Merge Import / Local Auto-Sync =====
  function buildArchiveObject() {
    return {
      version: "2.1",
      owner: "NEMO",
      savedAt: new Date().toLocaleString("zh-CN", { hour12: false }),
      vocab: getVocabMap(),
      feedback: getAllFeedback(),
      medals: getMedals(),
      settings: settings
    };
  }

  function mergeArchiveObject(incoming) {
    if (!incoming || typeof incoming !== "object") return false;
    // Merge vocab (keep max mastery, max seen, richest metadata)
    var localV = getVocabMap();
    var inV = incoming.vocab || {};
    Object.keys(inV).forEach(function (k) {
      var a = localV[k];
      var b = inV[k];
      if (!a) {
        localV[k] = b;
      } else {
        localV[k] = {
          word: a.word || b.word,
          cn: a.cn || b.cn || "",
          ipa: a.ipa || b.ipa || "",
          tip: (a.tip && a.tip.length >= (b.tip || "").length) ? a.tip : (b.tip || a.tip || ""),
          example: a.example || b.example || "",
          cat: (a.cat && a.cat !== "探索收集") ? a.cat : (b.cat || a.cat || "探索收集"),
          seen: Math.max(a.seen || 0, b.seen || 0),
          mastery: Math.max(a.mastery || 0, b.mastery || 0),
          lastSeen: (a.lastSeen || "") >= (b.lastSeen || "") ? (a.lastSeen || "") : (b.lastSeen || "")
        };
      }
    });
    safeWrite(KEYS.VOCAB, localV);

    // Merge medals (union)
    var localM = getMedals();
    var inM = incoming.medals || {};
    Object.keys(inM).forEach(function (k) {
      if (inM[k]) localM[k] = true;
    });
    safeWrite(KEYS.MEDALS, localM);

    // Merge feedback (keep latest updatedAt)
    var localF = getAllFeedback();
    var inF = incoming.feedback || {};
    Object.keys(inF).forEach(function (k) {
      if (!localF[k] || (inF[k].updatedAt || "") >= (localF[k].updatedAt || "")) {
        localF[k] = inF[k];
      }
    });
    safeWrite(KEYS.FEEDBACK, localF);

    if (incoming.settings) {
      settings = incoming.settings;
      safeWrite(KEYS.SETTINGS, settings);
    }
    updateVocabBadges();
    return true;
  }

  function exportArchiveJson() {
    var payload = JSON.stringify(buildArchiveObject(), null, 2);
    // Try native Save-As picker first (when available on localhost/HTTPS)
    if (typeof global.showSaveFilePicker === "function" && global.location.protocol !== "file:") {
      global.showSaveFilePicker({
        suggestedName: "NEMO_进度存档.json",
        types: [{ description: "NEMO 谷歌网盘进度存档 (.json)", accept: { "application/json": [".json"] } }]
      }).then(function (handle) {
        return handle.createWritable().then(function (w) {
          return w.write(payload).then(function () { return w.close(); });
        });
      }).then(function () {
        clearDirty();
        fanfare();
        toast("☁️ 已直接保存 NEMO_进度存档.json 到谷歌网盘！");
      }).catch(function (err) {
        if (err && err.name !== "AbortError") fallbackDownloadJson(payload);
      });
      return;
    }
    fallbackDownloadJson(payload);
  }

  function fallbackDownloadJson(payload) {
    var blob = new Blob([payload], { type: "application/json;charset=utf-8" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = "NEMO_进度存档.json";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    clearDirty();
    fanfare();
    toast("☁️ 已导出 NEMO_进度存档.json！存入【NEMO_云端进度存档】文件夹即同步谷歌网盘！");
  }

  function importArchiveFile(file, onDone) {
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function (e) {
      try {
        var obj = JSON.parse(e.target.result);
        if (!obj || typeof obj !== "object" || (!obj.vocab && !obj.feedback && !obj.medals)) {
          toast("❌ 这不是有效的 NEMO 进度存档文件哦！");
          return;
        }
        mergeArchiveObject(obj);
        clearDirty();
        scheduleCloudSave();
        fanfare();
        toast("✅ 已从谷歌网盘存档合并恢复全部单词、勋章与评分！");
        if (onDone) onDone(obj);
      } catch (err) {
        toast("❌ 读取存档失败，请确认选择的是 NEMO_进度存档.json");
      }
    };
    reader.readAsText(file, "utf-8");
  }

  // Real-time Auto-Sync with local_sync_server.js when launched via .bat (http://127.0.0.1:3818)
  function isLocalServerMode() {
    return /^https?:$/.test(global.location.protocol) && /^(localhost|127\.0\.0\.1)$/i.test(global.location.hostname);
  }

  function pushToLocalServer(silent) {
    if (!cloudOnline) return;
    try {
      fetch("/api/save", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          archive: buildArchiveObject(),
          markdown: buildMarkdownReport()
        })
      }).then(function (res) {
        if (res.ok) {
          clearDirty();
          if (!silent) toast("☁️ 已自动直写谷歌网盘存档！");
        }
      }).catch(function () {});
    } catch (e) {}
  }

  function scheduleCloudSave() {
    if (!cloudOnline) return;
    if (syncTimer) clearTimeout(syncTimer);
    syncTimer = setTimeout(function () { pushToLocalServer(true); }, 450);
  }

  function probeCloudSync(onSynced) {
    if (!isLocalServerMode()) {
      cloudOnline = false;
      updateSyncStatusUI();
      if (onSynced) onSynced(false);
      return;
    }
    fetch("/api/load", { cache: "no-store" })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (data) {
        cloudOnline = true;
        if (data && (data.vocab || data.feedback || data.medals)) {
          mergeArchiveObject(data);
        }
        // Push merged state back so disk & browser stay 100% identical
        pushToLocalServer(true);
        updateSyncStatusUI();
        if (onSynced) onSynced(true);
      })
      .catch(function () {
        cloudOnline = false;
        updateSyncStatusUI();
        if (onSynced) onSynced(false);
      });
  }

  function updateSyncStatusUI() {
    document.querySelectorAll(".js-sync-pill").forEach(function (el) {
      if (cloudOnline) {
        el.textContent = "☁️ 谷歌网盘实时自动保存中";
        el.style.background = "#E6F7F0";
        el.style.color = "#0D5942";
        el.style.borderColor = "#86EFAC";
      } else if (isDirty()) {
        el.textContent = "⚠️ 有新进度尚未备份到谷歌网盘";
        el.style.background = "#FEF3C7";
        el.style.color = "#92400E";
        el.style.borderColor = "#FCD34D";
      } else {
        el.textContent = "📁 纯网页模式 · 可一键保存存档到谷歌网盘";
        el.style.background = "#EFF6FF";
        el.style.color = "#1E40AF";
        el.style.borderColor = "#BFDBFE";
      }
    });
  }

  // ===== 8. Mount Dual Rating Widget =====
  function mountRatingWidget(containerId, modId) {
    var host = document.getElementById(containerId);
    if (!host) return;
    var existing = getAllFeedback()[modId] || {
      kidMood: "", kidDiff: "", kidWishes: [],
      parentInterest: 0, parentEffect: 0, focusMinutes: 15, parentNote: ""
    };

    var moods = [
      { v: "超好玩(5分)", label: "🔥🔥 超好玩" },
      { v: "不错喜欢(4分)", label: "😊 挺喜欢" },
      { v: "一般般(3分)", label: "😐 一般般" },
      { v: "有点无聊(2分)", label: "😴 有点无聊" }
    ];
    var diffs = ["太简单", "刚刚好", "有点难"];
    var wishes = ["更多航母战机", "更多侦探破案", "挖掘机和汽车", "太空火箭", "历史大战", "更难的数学"];

    host.innerHTML =
      '<section class="nemo-rating-card no-print">' +
        '<div class="rating-head">' +
          '<h3>⭐ 本套内容双人打分卡（打分自动汇总，给 AI 下一轮升级用！）</h3>' +
          '<span class="rating-saved-pill' + (existing.updatedAt ? ' show' : '') + '" id="rateSavedPill">✅ 已保存于 ' + (existing.updatedAt || '') + '</span>' +
        '</div>' +
        '<div class="rating-cols">' +
          '<div class="rate-box kid-box">' +
            '<h4>🧑‍✈️ 首席测试官 NEMO 打分</h4>' +
            '<div style="font-size:14px; color:#7C4400; font-weight:700; margin-bottom:6px;">1. 这一套好玩吗？</div>' +
            '<div class="mood-row" id="rwMoods"></div>' +
            '<div style="font-size:14px; color:#7C4400; font-weight:700; margin-bottom:6px;">2. 你觉得难度怎么样？</div>' +
            '<div class="diff-row" id="rwDiffs"></div>' +
            '<div style="font-size:14px; color:#7C4400; font-weight:700; margin-bottom:6px;">3. 下次最想看什么主题？（可多选）</div>' +
            '<div class="wish-row" id="rwWishes"></div>' +
          '</div>' +
          '<div class="rate-box">' +
            '<h4>👨‍👩‍👦 爸爸 / 妈妈观察评估</h4>' +
            '<div class="parent-input-row"><span>兴趣吸引度：</span><div class="star-row" id="rwStarInt" style="margin:0;"></div></div>' +
            '<div class="parent-input-row"><span>实际学习效果：</span><div class="star-row" id="rwStarEff" style="margin:0;"></div></div>' +
            '<div class="parent-input-row"><span>孩子主动专注时长：</span><input type="number" id="rwFocusMin" min="1" max="90" value="' + (existing.focusMinutes || 15) + '"> <span>分钟</span></div>' +
            '<textarea class="parent-note" id="rwParentNote" placeholder="记录观察：哪一个画面或互动最吸引他？哪里卡住了？词汇难度/语速需要调高还是调低？"></textarea>' +
          '</div>' +
        '</div>' +
        '<div style="margin-top:16px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">' +
          '<span class="js-sync-pill" style="font-size:13.5px; font-weight:700; padding:5px 12px; border-radius:999px; border:1.5px solid #BFDBFE;">📁 检测网盘同步状态...</span>' +
          '<div style="display:flex; gap:10px; flex-wrap:wrap;">' +
            '<button type="button" class="btn-outline" id="rwBackupJsonBtn">☁️ 手动导出网盘存档 (.json)</button>' +
            '<button type="button" class="btn-primary green" id="rwSaveBtn">💾 保存本套评分反馈</button>' +
          '</div>' +
        '</div>' +
      '</section>';

    var state = {
      kidMood: existing.kidMood || "",
      kidDiff: existing.kidDiff || "",
      kidWishes: Array.isArray(existing.kidWishes) ? existing.kidWishes.slice() : [],
      parentInterest: existing.parentInterest || 0,
      parentEffect: existing.parentEffect || 0,
      focusMinutes: existing.focusMinutes || 15,
      parentNote: existing.parentNote || ""
    };

    document.getElementById("rwParentNote").value = state.parentNote;

    var moodBox = document.getElementById("rwMoods");
    moods.forEach(function (m) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "rate-chip" + (state.kidMood === m.v ? " selected" : "");
      b.textContent = m.label;
      b.addEventListener("click", function () {
        state.kidMood = m.v;
        moodBox.querySelectorAll(".rate-chip").forEach(function (x) { x.classList.remove("selected"); });
        b.classList.add("selected");
        tone(560, 0.08);
      });
      moodBox.appendChild(b);
    });

    var diffBox = document.getElementById("rwDiffs");
    diffs.forEach(function (d) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "rate-chip" + (state.kidDiff === d ? " selected" : "");
      b.textContent = d;
      b.addEventListener("click", function () {
        state.kidDiff = d;
        diffBox.querySelectorAll(".rate-chip").forEach(function (x) { x.classList.remove("selected"); });
        b.classList.add("selected");
        tone(520, 0.08);
      });
      diffBox.appendChild(b);
    });

    var wishBox = document.getElementById("rwWishes");
    wishes.forEach(function (w) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "rate-chip" + (state.kidWishes.indexOf(w) >= 0 ? " selected" : "");
      b.textContent = w;
      b.addEventListener("click", function () {
        var idx = state.kidWishes.indexOf(w);
        if (idx >= 0) { state.kidWishes.splice(idx, 1); b.classList.remove("selected"); }
        else { state.kidWishes.push(w); b.classList.add("selected"); }
        tone(600, 0.06);
      });
      wishBox.appendChild(b);
    });

    function buildStars(elId, key) {
      var box = document.getElementById(elId);
      function draw() {
        box.innerHTML = "";
        for (var i = 1; i <= 5; i++) {
          (function (val) {
            var s = document.createElement("button");
            s.type = "button";
            s.className = "star-btn" + (val <= state[key] ? " lit" : "");
            s.textContent = "★";
            s.addEventListener("click", function () {
              state[key] = val;
              draw();
              tone(440 + val * 60, 0.07);
            });
            box.appendChild(s);
          })(i);
        }
      }
      draw();
    }
    buildStars("rwStarInt", "parentInterest");
    buildStars("rwStarEff", "parentEffect");

    document.getElementById("rwSaveBtn").addEventListener("click", function () {
      state.focusMinutes = parseInt(document.getElementById("rwFocusMin").value, 10) || 15;
      state.parentNote = document.getElementById("rwParentNote").value.trim();
      saveFeedback(modId, state);
      var pill = document.getElementById("rateSavedPill");
      pill.textContent = "✅ 已保存于 " + state.updatedAt;
      pill.classList.add("show");
      fanfare();
      toast(cloudOnline ? "☁️ 评分已自动直写谷歌网盘！" : "✅ 评分已保存！换电脑前记得点左侧“导出网盘存档”哦");
    });

    document.getElementById("rwBackupJsonBtn").addEventListener("click", function () {
      state.focusMinutes = parseInt(document.getElementById("rwFocusMin").value, 10) || 15;
      state.parentNote = document.getElementById("rwParentNote").value.trim();
      saveFeedback(modId, state);
      exportArchiveJson();
    });

    updateSyncStatusUI();
  }

  // ===== 9. Export Markdown Report =====
  function buildMarkdownReport() {
    var fb = getAllFeedback();
    var vocab = getVocabList();
    var medals = getMedals();
    var mastered = vocab.filter(function (w) { return w.mastery === 2; }).length;
    var lines = [];
    lines.push("# NEMO 学习基地 · 试测评分与单词掌握反馈报告");
    lines.push("");
    lines.push("- **导出时间**：" + new Date().toLocaleString("zh-CN", { hour12: false }));
    lines.push("- **已解锁勋章数**：" + Object.keys(medals).filter(function (k) { return medals[k]; }).length);
    lines.push("- **单词总库累计**：" + vocab.length + " 词（已掌握 " + mastered + " 词 / 巩固中 " + (vocab.length - mastered) + " 词）");
    lines.push("");
    lines.push("## 一、各模块双人评分反馈");
    lines.push("");
    var fbKeys = Object.keys(fb);
    if (!fbKeys.length) {
      lines.push("（暂无模块评分记录，可在任意模块页面底部填写打分卡后重新导出。）");
    } else {
      fbKeys.forEach(function (k) {
        var r = fb[k];
        lines.push("### " + (r.moduleName || k));
        lines.push("- **NEMO 感受**：" + (r.kidMood || "未选") + " ｜ **难度评价**：" + (r.kidDiff || "未选"));
        lines.push("- **NEMO 下期许愿**：" + ((r.kidWishes && r.kidWishes.length) ? r.kidWishes.join("、") : "未选"));
        lines.push("- **家长打分**：兴趣度 " + (r.parentInterest || 0) + "/5 ★ ｜ 效果 " + (r.parentEffect || 0) + "/5 ★ ｜ 专注时长约 " + (r.focusMinutes || "-") + " 分钟");
        lines.push("- **家长观察笔记**：" + (r.parentNote || "无"));
        lines.push("- **记录时间**：" + (r.updatedAt || ""));
        lines.push("");
      });
    }
    lines.push("## 二、单词总库当前状态");
    lines.push("");
    lines.push("| 单词 | 中文 | 分类 | 遇到次数 | 掌握状态 |");
    lines.push("| :--- | :--- | :--- | :---: | :---: |");
    vocab.forEach(function (w) {
      var st = w.mastery === 2 ? "已掌握" : (w.mastery === 1 ? "熟悉中" : "新收录");
      lines.push("| " + w.word + " | " + (w.cn || "-") + " | " + (w.cat || "-") + " | " + (w.seen || 1) + " | " + st + " |");
    });
    return lines.join("\n");
  }

  function downloadMarkdownReport() {
    var md = buildMarkdownReport();
    var blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = "NEMO_最新学习与打分反馈_" + new Date().toISOString().slice(0, 10) + ".md";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    toast("💾 已下载 Markdown 报告！拖入文件夹或发给 AI 即可迭代！");
  }

  // ===== 10. Top Controls & 15-Min Eye-Care Timer =====
  function initTopControls() {
    probeCloudSync();

    document.querySelectorAll("[data-rate]").forEach(function (btn) {
      var r = parseFloat(btn.getAttribute("data-rate"));
      btn.classList.toggle("active", Math.abs(r - settings.rate) < 0.02);
      btn.addEventListener("click", function () {
        settings.rate = r;
        safeWrite(KEYS.SETTINGS, settings);
        scheduleCloudSave();
        document.querySelectorAll("[data-rate]").forEach(function (b) { b.classList.remove("active"); });
        btn.classList.add("active");
        speak("Ready");
      });
    });

    document.querySelectorAll("[data-lang]").forEach(function (btn) {
      var l = btn.getAttribute("data-lang");
      btn.classList.toggle("active", l === settings.lang);
      btn.addEventListener("click", function () {
        settings.lang = l;
        safeWrite(KEYS.SETTINGS, settings);
        scheduleCloudSave();
        document.querySelectorAll("[data-lang]").forEach(function (b) { b.classList.remove("active"); });
        btn.classList.add("active");
        speak("Captain Nemo");
      });
    });

    var tp = document.getElementById("timerPill");
    if (tp) {
      var mask = document.createElement("div");
      mask.className = "nemo-modal-mask";
      mask.id = "nemoEyeModal";
      mask.innerHTML =
        '<div class="nemo-modal-box">' +
          '<h3 style="font-size:24px; color:#16325C;">👁️ 鹰眼护眼任务时间到！</h3>' +
          '<p style="font-size:16.5px; color:#52637A; margin-top:8px;">已经专注学习满 15 分钟啦！请 NEMO 站起来望向窗外 <strong>6 米以外的远方</strong>，让眼睛放松 20 秒！</p>' +
          '<div class="nemo-rest-sec" id="nemoRestSec">20 秒</div>' +
          '<button class="btn-primary green" id="nemoStartRest" type="button">开始 20 秒远眺倒计时</button>' +
          '<div style="margin-top:12px;"><button class="btn-outline" id="nemoSkipRest" type="button" style="border-color:#CBD5E1; color:#64748B;">继续使用（家长确认）</button></div>' +
        '</div>';
      document.body.appendChild(mask);

      var secs = 0, alerted = false;
      setInterval(function () {
        secs++;
        var m = Math.floor(secs / 60), s = secs % 60;
        tp.textContent = "👁️ 护眼 " + (m < 10 ? "0" : "") + m + ":" + (s < 10 ? "0" : "") + s + " / 15:00";
        if (secs >= 900 && !alerted) {
          alerted = true;
          mask.classList.add("show");
        }
      }, 1000);

      var rt = null;
      mask.querySelector("#nemoStartRest").addEventListener("click", function () {
        var left = 20;
        var secEl = mask.querySelector("#nemoRestSec");
        this.disabled = true;
        this.textContent = "远眺护眼中...";
        if (rt) clearInterval(rt);
        rt = setInterval(function () {
          left--;
          secEl.textContent = left + " 秒";
          if (left <= 0) {
            clearInterval(rt);
            fanfare();
            secEl.textContent = "⭐ 鹰眼满血恢复！";
            setTimeout(function () { mask.classList.remove("show"); }, 1200);
          }
        }, 1000);
      });
      mask.querySelector("#nemoSkipRest").addEventListener("click", function () {
        mask.classList.remove("show");
      });
    }

    updateVocabBadges();
  }

  global.NemoCore = {
    speak: speak,
    tone: tone,
    fanfare: fanfare,
    toast: toast,
    recordWord: recordWord,
    setWordMastery: setWordMastery,
    getVocabList: getVocabList,
    getVocabMap: getVocabMap,
    seedStarterWords: seedStarterWords,
    STARTER_WORDS: STARTER_WORDS,
    getMedals: getMedals,
    awardMedal: awardMedal,
    getAllFeedback: getAllFeedback,
    saveFeedback: saveFeedback,
    mountRatingWidget: mountRatingWidget,
    buildMarkdownReport: buildMarkdownReport,
    downloadMarkdownReport: downloadMarkdownReport,
    exportArchiveJson: exportArchiveJson,
    importArchiveFile: importArchiveFile,
    probeCloudSync: probeCloudSync,
    initTopControls: initTopControls,
    enforcePinGate: enforcePinGate,
    MODULE_META: MODULE_META
  };
})(window);
