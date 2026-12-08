(function (global) {
  'use strict';

  var STORAGE_KEY = 'pulseboard:v1:state';
  var SCHEMA_VERSION = 1;
  var VALID_TIMER_STATUSES = ['idle', 'active', 'paused', 'completed'];
  var VALID_PRESETS = [15, 25, 50];
  var VALID_PULSE_STATUSES = ['Deep Focus', 'Available', 'In Review', 'Away'];

  function getTodayISO() {
    var now = new Date();
    var year = now.getFullYear();
    var month = String(now.getMonth() + 1).padStart(2, '0');
    var day = String(now.getDate()).padStart(2, '0');
    return year + '-' + month + '-' + day;
  }

  function cloneSeedTeammates(now) {
    return [
      {
        id: 'tm-maya',
        name: 'Maya Chen',
        initials: 'MC',
        role: 'Product Manager',
        status: 'Available',
        headline: 'Finalizing v1 PRD',
        updatedAt: now - 4 * 60 * 1000
      },
      {
        id: 'tm-liam',
        name: 'Liam Brooks',
        initials: 'LB',
        role: 'Software Engineer',
        status: 'Deep Focus',
        headline: 'LocalStorage model',
        updatedAt: now - 12 * 60 * 1000
      },
      {
        id: 'tm-sofia',
        name: 'Sofia Rossi',
        initials: 'SR',
        role: 'Product Designer',
        status: 'In Review',
        headline: 'Checking AA tokens',
        updatedAt: now - 2 * 60 * 1000
      },
      {
        id: 'tm-noah',
        name: 'Noah Kim',
        initials: 'NK',
        role: 'QA Engineer',
        status: 'Away',
        headline: 'Lunch break',
        updatedAt: now - 28 * 60 * 1000
      }
    ];
  }

  function createSeedState() {
    var now = Date.now();
    return {
      version: SCHEMA_VERSION,
      priorities: [
        {
          id: 'pri-1',
          title: 'Finalize API schema',
          completed: true,
          order: 0,
          createdAt: now - 90 * 60 * 1000
        },
        {
          id: 'pri-2',
          title: 'Review dashboard tokens',
          completed: false,
          order: 1,
          createdAt: now - 60 * 60 * 1000
        },
        {
          id: 'pri-3',
          title: 'Prep QA smoke checklist',
          completed: false,
          order: 2,
          createdAt: now - 30 * 60 * 1000
        }
      ],
      focusSession: {
        status: 'idle',
        presetMinutes: 25,
        remainingMs: 25 * 60 * 1000,
        targetEndTime: null,
        linkedPriorityId: 'pri-2',
        completedSessionsToday: 2,
        completedDate: getTodayISO(),
        autoSyncPulse: true
      },
      userPulse: {
        status: 'Available',
        headline: 'Reviewing dashboard tokens',
        updatedAt: now - 3 * 60 * 1000
      },
      teammates: cloneSeedTeammates(now)
    };
  }

  function isPlainObject(val) {
    return typeof val === 'object' && val !== null && !Array.isArray(val);
  }

  function validateState(raw) {
    if (!isPlainObject(raw)) return null;
    if (!Array.isArray(raw.priorities)) return null;
    if (!isPlainObject(raw.focusSession)) return null;
    if (!isPlainObject(raw.userPulse)) return null;
    if (!Array.isArray(raw.teammates)) return null;

    var priorities = [];
    for (var i = 0; i < raw.priorities.length; i++) {
      var item = raw.priorities[i];
      if (!isPlainObject(item)) return null;
      if (typeof item.id !== 'string' || !item.id) return null;
      if (typeof item.title !== 'string' || !item.title.trim()) return null;
      if (typeof item.completed !== 'boolean') return null;
      priorities.push({
        id: item.id,
        title: item.title.trim(),
        completed: item.completed,
        order: typeof item.order === 'number' && isFinite(item.order) ? item.order : i,
        createdAt: typeof item.createdAt === 'number' && isFinite(item.createdAt) ? item.createdAt : Date.now()
      });
    }

    var fs = raw.focusSession;
    if (VALID_TIMER_STATUSES.indexOf(fs.status) === -1) return null;
    if (VALID_PRESETS.indexOf(fs.presetMinutes) === -1) return null;
    if (typeof fs.remainingMs !== 'number' || !isFinite(fs.remainingMs) || fs.remainingMs < 0) return null;
    if (fs.targetEndTime !== null && (typeof fs.targetEndTime !== 'number' || !isFinite(fs.targetEndTime))) return null;
    if (fs.linkedPriorityId !== null && typeof fs.linkedPriorityId !== 'string') return null;
    if (typeof fs.completedSessionsToday !== 'number' || !isFinite(fs.completedSessionsToday) || fs.completedSessionsToday < 0) {
      return null;
    }

    var today = getTodayISO();
    var completedDate = typeof fs.completedDate === 'string' && fs.completedDate ? fs.completedDate : today;
    var completedSessionsToday = completedDate === today ? Math.floor(fs.completedSessionsToday) : 0;

    // Ensure linkedPriorityId still points to an existing priority
    var linkedId = fs.linkedPriorityId;
    if (linkedId !== null) {
      var foundLinked = priorities.some(function (p) { return p.id === linkedId; });
      if (!foundLinked) linkedId = null;
    }

    var up = raw.userPulse;
    if (VALID_PULSE_STATUSES.indexOf(up.status) === -1) return null;
    if (typeof up.headline !== 'string') return null;

    var teammates = [];
    for (var j = 0; j < raw.teammates.length; j++) {
      var tm = raw.teammates[j];
      if (!isPlainObject(tm)) return null;
      if (typeof tm.id !== 'string' || typeof tm.name !== 'string' || typeof tm.initials !== 'string') return null;
      if (VALID_PULSE_STATUSES.indexOf(tm.status) === -1) return null;
      teammates.push({
        id: tm.id,
        name: tm.name,
        initials: tm.initials,
        role: typeof tm.role === 'string' ? tm.role : '',
        status: tm.status,
        headline: typeof tm.headline === 'string' ? tm.headline : '',
        updatedAt: typeof tm.updatedAt === 'number' && isFinite(tm.updatedAt) ? tm.updatedAt : Date.now()
      });
    }

    return {
      version: SCHEMA_VERSION,
      priorities: priorities,
      focusSession: {
        status: fs.status,
        presetMinutes: fs.presetMinutes,
        remainingMs: fs.remainingMs,
        targetEndTime: fs.targetEndTime,
        linkedPriorityId: linkedId,
        completedSessionsToday: completedSessionsToday,
        completedDate: today,
        autoSyncPulse: typeof fs.autoSyncPulse === 'boolean' ? fs.autoSyncPulse : true
      },
      userPulse: {
        status: up.status,
        headline: up.headline,
        updatedAt: typeof up.updatedAt === 'number' && isFinite(up.updatedAt) ? up.updatedAt : Date.now()
      },
      teammates: teammates
    };
  }

  function safeGetItem(key) {
    try {
      return { ok: true, value: global.localStorage.getItem(key) };
    } catch (_err) {
      return { ok: false, value: null };
    }
  }

  function safeSetItem(key, value) {
    try {
      global.localStorage.setItem(key, value);
      return true;
    } catch (_err) {
      return false;
    }
  }

  function load() {
    var read = safeGetItem(STORAGE_KEY);
    if (!read.ok) {
      return {
        state: createSeedState(),
        recoveredFromCorruption: false,
        storageAvailable: false
      };
    }

    if (read.value === null) {
      var initial = createSeedState();
      var wrote = safeSetItem(STORAGE_KEY, JSON.stringify(initial));
      return {
        state: initial,
        recoveredFromCorruption: false,
        storageAvailable: wrote
      };
    }

    try {
      var parsed = JSON.parse(read.value);
      var validated = validateState(parsed);
      if (!validated) {
        var recovered = createSeedState();
        var savedRecovered = safeSetItem(STORAGE_KEY, JSON.stringify(recovered));
        return {
          state: recovered,
          recoveredFromCorruption: true,
          storageAvailable: savedRecovered
        };
      }
      return {
        state: validated,
        recoveredFromCorruption: false,
        storageAvailable: true
      };
    } catch (_parseErr) {
      var fallback = createSeedState();
      var savedFallback = safeSetItem(STORAGE_KEY, JSON.stringify(fallback));
      return {
        state: fallback,
        recoveredFromCorruption: true,
        storageAvailable: savedFallback
      };
    }
  }

  function save(state) {
    try {
      return safeSetItem(STORAGE_KEY, JSON.stringify(state));
    } catch (_err) {
      return false;
    }
  }

  function reset() {
    var fresh = createSeedState();
    save(fresh);
    return fresh;
  }

  global.PulseBoardStorage = {
    STORAGE_KEY: STORAGE_KEY,
    VALID_PULSE_STATUSES: VALID_PULSE_STATUSES,
    VALID_PRESETS: VALID_PRESETS,
    getTodayISO: getTodayISO,
    createSeedState: createSeedState,
    load: load,
    save: save,
    reset: reset
  };
})(window);
