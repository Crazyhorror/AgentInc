#!/usr/bin/env node
'use strict';

var assert = require('node:assert/strict');
var fs = require('node:fs');
var path = require('node:path');
var vm = require('node:vm');

var ROOT = path.resolve(__dirname, '..');
var passed = 0;
var failed = 0;

function runTest(name, fn) {
  try {
    fn();
    console.log('PASS:', name);
    passed += 1;
  } catch (err) {
    console.error('FAIL:', name);
    console.error('  ', err && err.stack ? err.stack : err);
    failed += 1;
  }
}

function createMockStorage(options) {
  var opts = options || {};
  var store = Object.create(null);
  if (opts.initial) {
    Object.keys(opts.initial).forEach(function (k) {
      store[k] = opts.initial[k];
    });
  }
  return {
    getItem: function (key) {
      if (opts.throwOnGet) throw new Error('SecurityError: storage disabled');
      return Object.prototype.hasOwnProperty.call(store, key) ? store[key] : null;
    },
    setItem: function (key, value) {
      if (opts.throwOnSet) throw new Error('QuotaExceededError');
      store[key] = String(value);
    },
    _dump: function () {
      return store;
    }
  };
}

function loadStorageModule(localStorageMock) {
  var code = fs.readFileSync(path.join(ROOT, 'src/storage.js'), 'utf8');
  var sandbox = {
    window: {},
    localStorage: localStorageMock,
    Date: Date,
    JSON: JSON,
    Math: Math,
    String: String,
    Array: Array,
    Object: Object,
    isFinite: isFinite
  };
  sandbox.window.localStorage = localStorageMock;
  vm.runInNewContext(code, sandbox, { filename: 'src/storage.js' });
  return sandbox.window.PulseBoardStorage;
}

// 1. Storage Seed & Round-Trip Tests
runTest('storage: fresh load initializes seed state and persists it', function () {
  var mockLs = createMockStorage();
  var Storage = loadStorageModule(mockLs);
  var res = Storage.load();

  assert.equal(res.recoveredFromCorruption, false);
  assert.equal(res.storageAvailable, true);
  assert.equal(res.state.version, 1);
  assert.equal(res.state.priorities.length, 3);
  assert.equal(res.state.teammates.length, 4);
  assert.equal(res.state.focusSession.status, 'idle');
  assert.equal(res.state.focusSession.presetMinutes, 25);
  assert.equal(res.state.userPulse.status, 'Available');
  assert.ok(mockLs.getItem(Storage.STORAGE_KEY), 'seed state written to localStorage');
});

runTest('storage: save and load round-trip preserves modifications', function () {
  var mockLs = createMockStorage();
  var Storage = loadStorageModule(mockLs);
  var initial = Storage.load().state;

  initial.priorities[1].completed = true;
  initial.userPulse.status = 'Deep Focus';
  initial.userPulse.headline = 'Running smoke suite';
  initial.focusSession.presetMinutes = 50;
  initial.focusSession.remainingMs = 50 * 60 * 1000;

  assert.equal(Storage.save(initial), true);

  var reloaded = Storage.load();
  assert.equal(reloaded.recoveredFromCorruption, false);
  assert.equal(reloaded.state.priorities[1].completed, true);
  assert.equal(reloaded.state.userPulse.status, 'Deep Focus');
  assert.equal(reloaded.state.userPulse.headline, 'Running smoke suite');
  assert.equal(reloaded.state.focusSession.presetMinutes, 50);
});

// 2. Corrupted & Invalid Payload Recovery Tests
runTest('storage: recovers safely from malformed JSON', function () {
  var mockLs = createMockStorage({
    initial: { 'pulseboard:v1:state': '{bad_json' }
  });
  var Storage = loadStorageModule(mockLs);
  var res = Storage.load();

  assert.equal(res.recoveredFromCorruption, true);
  assert.equal(res.storageAvailable, true);
  assert.equal(res.state.priorities.length, 3);
  assert.equal(res.state.focusSession.status, 'idle');
});

runTest('storage: recovers safely from non-object JSON roots', function () {
  ['null', '[]', '"hello"', '42'].forEach(function (payload) {
    var mockLs = createMockStorage({
      initial: { 'pulseboard:v1:state': payload }
    });
    var Storage = loadStorageModule(mockLs);
    var res = Storage.load();
    assert.equal(res.recoveredFromCorruption, true, 'expected recovery for ' + payload);
    assert.equal(res.state.teammates.length, 4);
  });
});

runTest('storage: recovers safely from invalid focusSession or priority schema', function () {
  var badState = {
    version: 1,
    priorities: [{ id: 'p1', title: '   ', completed: false }],
    focusSession: {
      status: 'bogus',
      presetMinutes: 99,
      remainingMs: -5,
      targetEndTime: null,
      linkedPriorityId: null,
      completedSessionsToday: 0
    },
    userPulse: { status: 'Available', headline: '' },
    teammates: []
  };
  var mockLs = createMockStorage({
    initial: { 'pulseboard:v1:state': JSON.stringify(badState) }
  });
  var Storage = loadStorageModule(mockLs);
  var res = Storage.load();

  assert.equal(res.recoveredFromCorruption, true);
  assert.equal(res.state.priorities.length, 3);
  assert.equal(res.state.focusSession.presetMinutes, 25);
});

runTest('storage: sanitizes dangling linkedPriorityId and rolls over stale date count', function () {
  var StorageTmp = loadStorageModule(createMockStorage());
  var state = StorageTmp.createSeedState();
  state.focusSession.linkedPriorityId = 'non-existent-id';
  state.focusSession.completedDate = '1999-01-01';
  state.focusSession.completedSessionsToday = 7;

  var mockLs = createMockStorage({
    initial: { 'pulseboard:v1:state': JSON.stringify(state) }
  });
  var Storage = loadStorageModule(mockLs);
  var res = Storage.load();

  assert.equal(res.recoveredFromCorruption, false);
  assert.equal(res.state.focusSession.linkedPriorityId, null);
  assert.equal(res.state.focusSession.completedSessionsToday, 0);
  assert.equal(res.state.focusSession.completedDate, Storage.getTodayISO());
});

// 3. Storage Unavailable & Reset Tests
runTest('storage: degrades gracefully when localStorage throws', function () {
  var mockLs = createMockStorage({ throwOnGet: true, throwOnSet: true });
  var Storage = loadStorageModule(mockLs);
  var res = Storage.load();

  assert.equal(res.storageAvailable, false);
  assert.equal(res.recoveredFromCorruption, false);
  assert.equal(res.state.priorities.length, 3);
  assert.equal(Storage.save(res.state), false);
});

runTest('storage: reset() restores fresh seed state', function () {
  var mockLs = createMockStorage();
  var Storage = loadStorageModule(mockLs);
  var state = Storage.load().state;
  state.priorities = [];
  Storage.save(state);

  var resetState = Storage.reset();
  assert.equal(resetState.priorities.length, 3);
  assert.equal(Storage.load().state.priorities.length, 3);
});

// 4. Prototype HTML / CSS / JS Invariants
runTest('prototype: required files exist and src/app.js parses cleanly', function () {
  var requiredFiles = [
    'index.html',
    'design/tokens.css',
    'styles/app.css',
    'src/storage.js',
    'src/app.js',
    'qa/test-plan.md'
  ];
  requiredFiles.forEach(function (relPath) {
    assert.equal(fs.existsSync(path.join(ROOT, relPath)), true, 'Missing ' + relPath);
  });

  var appCode = fs.readFileSync(path.join(ROOT, 'src/app.js'), 'utf8');
  new vm.Script(appCode, { filename: 'src/app.js' });
});

runTest('prototype: index.html includes core asset links, IDs, and ARIA regions', function () {
  var html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  var expectedSubstrings = [
    'href="design/tokens.css"',
    'href="styles/app.css"',
    'src="src/storage.js"',
    'src="src/app.js"',
    'id="recovery-banner"',
    'id="storage-warning-banner"',
    'id="reset-demo-btn"',
    'id="reset-demo-confirm"',
    'id="timer-card"',
    'id="timer-display"',
    'id="timer-primary-btn"',
    'id="timer-reset-btn"',
    'id="timer-priority-select"',
    'id="priorities-list"',
    'id="add-priority-form"',
    'id="add-priority-input"',
    'id="pulse-checkin-form"',
    'id="my-pulse-status"',
    'id="my-pulse-headline"',
    'id="teammates-grid"',
    'id="timer-live-region"',
    'id="app-live-region"'
  ];
  expectedSubstrings.forEach(function (needle) {
    assert.ok(html.indexOf(needle) !== -1, 'index.html missing ' + needle);
  });
});

console.log('\nSmoke test summary: ' + passed + ' passed, ' + failed + ' failed.');
if (failed > 0) {
  process.exit(1);
}
