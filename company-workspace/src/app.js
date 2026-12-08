(function (global) {
  'use strict';

  var Storage = global.PulseBoardStorage;
  var state = null;
  var tickIntervalId = null;
  var relativeTimeIntervalId = null;
  var savedIndicatorTimeoutId = null;
  var editingPriorityId = null;
  var cancelEditOnBlur = false;

  // DOM References
  var els = {};

  function cacheDom() {
    els.recoveryBanner = document.getElementById('recovery-banner');
    els.dismissRecoveryBtn = document.getElementById('dismiss-recovery-btn');
    els.storageWarningBanner = document.getElementById('storage-warning-banner');
    els.dismissStorageBtn = document.getElementById('dismiss-storage-btn');

    els.headerMeta = document.getElementById('header-meta');
    els.headerPulseBadge = document.getElementById('header-pulse-badge');
    els.resetDemoBtn = document.getElementById('reset-demo-btn');
    els.resetDemoConfirm = document.getElementById('reset-demo-confirm');
    els.resetConfirmYes = document.getElementById('reset-confirm-yes');
    els.resetConfirmCancel = document.getElementById('reset-confirm-cancel');

    els.timerCard = document.getElementById('timer-card');
    els.timerStateBadge = document.getElementById('timer-state-badge');
    els.timerStateText = document.getElementById('timer-state-text');
    els.presetBtns = Array.prototype.slice.call(document.querySelectorAll('.pb-preset-btn'));
    els.timerDisplay = document.getElementById('timer-display');
    els.timerProgress = document.getElementById('timer-progress');
    els.timerProgressFill = document.getElementById('timer-progress-fill');
    els.timerPrioritySelect = document.getElementById('timer-priority-select');
    els.timerCompleteBanner = document.getElementById('timer-complete-banner');
    els.timerCompleteText = document.getElementById('timer-complete-text');
    els.markLinkedDoneBtn = document.getElementById('mark-linked-done-btn');
    els.timerPrimaryBtn = document.getElementById('timer-primary-btn');
    els.timerResetBtn = document.getElementById('timer-reset-btn');
    els.autoSyncCheckbox = document.getElementById('auto-sync-checkbox');

    els.prioritiesCountBadge = document.getElementById('priorities-count-badge');
    els.prioritiesCelebrateBanner = document.getElementById('priorities-celebrate-banner');
    els.prioritiesEmptyState = document.getElementById('priorities-empty-state');
    els.prioritiesList = document.getElementById('priorities-list');
    els.addPriorityForm = document.getElementById('add-priority-form');
    els.addPriorityInput = document.getElementById('add-priority-input');
    els.prioritiesCapNote = document.getElementById('priorities-cap-note');

    els.pulseTeamCount = document.getElementById('pulse-team-count');
    els.pulseCheckinForm = document.getElementById('pulse-checkin-form');
    els.myPulseStatus = document.getElementById('my-pulse-status');
    els.myPulseHeadline = document.getElementById('my-pulse-headline');
    els.myPulseSaved = document.getElementById('my-pulse-saved');
    els.teammatesGrid = document.getElementById('teammates-grid');

    els.timerLiveRegion = document.getElementById('timer-live-region');
    els.appLiveRegion = document.getElementById('app-live-region');
  }

  function announce(regionEl, message) {
    if (!regionEl) return;
    regionEl.textContent = '';
    global.requestAnimationFrame(function () {
      regionEl.textContent = message;
    });
  }

  function persist() {
    var ok = Storage.save(state);
    if (!ok && els.storageWarningBanner) {
      els.storageWarningBanner.hidden = false;
    }
  }

  function formatDateHeader() {
    try {
      return new Intl.DateTimeFormat(undefined, {
        weekday: 'short',
        month: 'short',
        day: 'numeric'
      }).format(new Date());
    } catch (_err) {
      return Storage.getTodayISO();
    }
  }

  function formatDuration(ms) {
    var safeMs = Math.max(0, ms);
    var totalSeconds = Math.ceil(safeMs / 1000);
    var minutes = Math.floor(totalSeconds / 60);
    var seconds = totalSeconds % 60;
    return String(minutes).padStart(2, '0') + ':' + String(seconds).padStart(2, '0');
  }

  function formatRelativeTime(timestamp) {
    if (typeof timestamp !== 'number' || !isFinite(timestamp)) return 'just now';
    var diffMs = Math.max(0, Date.now() - timestamp);
    var mins = Math.floor(diffMs / 60000);
    if (mins < 1) return 'just now';
    if (mins < 60) return mins + 'm ago';
    var hours = Math.floor(mins / 60);
    if (hours < 24) return hours + 'h ago';
    var days = Math.floor(hours / 24);
    return days + 'd ago';
  }

  function getCurrentRemainingMs() {
    var fs = state.focusSession;
    if (fs.status === 'active' && typeof fs.targetEndTime === 'number') {
      return Math.max(0, fs.targetEndTime - Date.now());
    }
    return Math.max(0, fs.remainingMs);
  }

  function getLinkedPriority() {
    var id = state.focusSession.linkedPriorityId;
    if (!id) return null;
    for (var i = 0; i < state.priorities.length; i++) {
      if (state.priorities[i].id === id) return state.priorities[i];
    }
    return null;
  }

  function stopTickInterval() {
    if (tickIntervalId !== null) {
      global.clearInterval(tickIntervalId);
      tickIntervalId = null;
    }
  }

  function startTickInterval() {
    stopTickInterval();
    tickIntervalId = global.setInterval(handleTick, 250);
  }

  function handleTick() {
    if (state.focusSession.status !== 'active') {
      stopTickInterval();
      return;
    }
    var remaining = getCurrentRemainingMs();
    if (remaining <= 0) {
      completeFocusSession(true);
    } else {
      renderTimerClockOnly(remaining);
    }
  }

  function completeFocusSession(shouldAnnounce) {
    stopTickInterval();
    var fs = state.focusSession;
    var today = Storage.getTodayISO();
    if (fs.completedDate !== today) {
      fs.completedDate = today;
      fs.completedSessionsToday = 0;
    }
    fs.status = 'completed';
    fs.remainingMs = 0;
    fs.targetEndTime = null;
    fs.completedSessionsToday += 1;

    if (fs.autoSyncPulse) {
      state.userPulse.status = 'Available';
      state.userPulse.headline = 'Finished focus session';
      state.userPulse.updatedAt = Date.now();
    }

    persist();
    renderAll();
    if (shouldAnnounce) {
      announce(els.timerLiveRegion, 'Focus session complete. Session ' + fs.completedSessionsToday + ' logged today.');
    }
  }

  function startTimer() {
    var fs = state.focusSession;
    var baseMs = fs.status === 'completed' || fs.remainingMs <= 0
      ? fs.presetMinutes * 60 * 1000
      : fs.remainingMs;

    fs.status = 'active';
    fs.remainingMs = baseMs;
    fs.targetEndTime = Date.now() + baseMs;

    if (fs.autoSyncPulse) {
      var linked = getLinkedPriority();
      state.userPulse.status = 'Deep Focus';
      state.userPulse.headline = linked ? linked.title : 'Deep focus session';
      state.userPulse.updatedAt = Date.now();
    }

    persist();
    startTickInterval();
    renderAll();
    announce(els.timerLiveRegion, 'Focus session started for ' + fs.presetMinutes + ' minutes.');
  }

  function pauseTimer() {
    var fs = state.focusSession;
    if (fs.status !== 'active') return;
    fs.remainingMs = getCurrentRemainingMs();
    fs.targetEndTime = null;
    fs.status = 'paused';
    stopTickInterval();
    persist();
    renderAll();
    announce(els.timerLiveRegion, 'Focus session paused.');
  }

  function resumeTimer() {
    var fs = state.focusSession;
    if (fs.status !== 'paused') return;
    fs.targetEndTime = Date.now() + fs.remainingMs;
    fs.status = 'active';
    persist();
    startTickInterval();
    renderAll();
    announce(els.timerLiveRegion, 'Focus session resumed.');
  }

  function resetTimer() {
    var fs = state.focusSession;
    stopTickInterval();
    fs.status = 'idle';
    fs.remainingMs = fs.presetMinutes * 60 * 1000;
    fs.targetEndTime = null;
    persist();
    renderAll();
    announce(els.timerLiveRegion, 'Focus timer reset to ' + fs.presetMinutes + ' minutes.');
  }

  function selectPreset(minutes) {
    var fs = state.focusSession;
    if (fs.status === 'active' || fs.status === 'paused') return;
    fs.presetMinutes = minutes;
    fs.status = 'idle';
    fs.remainingMs = minutes * 60 * 1000;
    fs.targetEndTime = null;
    persist();
    renderAll();
    announce(els.timerLiveRegion, 'Timer preset set to ' + minutes + ' minutes.');
  }

  // Priorities CRUD
  function addPriority(rawTitle) {
    var title = String(rawTitle || '').trim();
    if (!title || state.priorities.length >= 3) return;

    state.priorities.push({
      id: 'pri-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
      title: title,
      completed: false,
      order: state.priorities.length,
      createdAt: Date.now()
    });

    els.addPriorityInput.value = '';
    persist();
    renderAll();
    announce(els.appLiveRegion, 'Priority added: ' + title);
  }

  function togglePriority(id) {
    for (var i = 0; i < state.priorities.length; i++) {
      if (state.priorities[i].id === id) {
        state.priorities[i].completed = !state.priorities[i].completed;
        var msg = state.priorities[i].completed ? 'Priority marked complete' : 'Priority marked incomplete';
        persist();
        renderAll();
        announce(els.appLiveRegion, msg);
        return;
      }
    }
  }

  function deletePriority(id) {
    state.priorities = state.priorities.filter(function (p) { return p.id !== id; });
    for (var i = 0; i < state.priorities.length; i++) {
      state.priorities[i].order = i;
    }
    if (state.focusSession.linkedPriorityId === id) {
      state.focusSession.linkedPriorityId = null;
    }
    if (editingPriorityId === id) {
      editingPriorityId = null;
    }
    persist();
    renderAll();
    announce(els.appLiveRegion, 'Priority deleted.');
  }

  function movePriority(index, delta, directionLabel) {
    var target = index + delta;
    if (target < 0 || target >= state.priorities.length) return;
    var temp = state.priorities[index];
    state.priorities[index] = state.priorities[target];
    state.priorities[target] = temp;
    for (var i = 0; i < state.priorities.length; i++) {
      state.priorities[i].order = i;
    }
    persist();
    renderAll();

    // Restore focus to the moved button for keyboard accessibility
    var selector = '.pb-priority-item[data-id="' + temp.id + '"] button[data-dir="' + directionLabel + '"]';
    var btn = els.prioritiesList.querySelector(selector);
    if (btn) btn.focus();
    announce(els.appLiveRegion, 'Moved priority to slot ' + (target + 1));
  }

  function saveInlineEdit(id, newTitle) {
    var trimmed = String(newTitle || '').trim();
    editingPriorityId = null;
    if (trimmed) {
      for (var i = 0; i < state.priorities.length; i++) {
        if (state.priorities[i].id === id) {
          state.priorities[i].title = trimmed;
          break;
        }
      }
      persist();
      announce(els.appLiveRegion, 'Priority updated.');
    }
    renderAll();
  }

  // Rendering
  function renderHeader() {
    var count = state.focusSession.completedSessionsToday;
    var sessionWord = count === 1 ? 'session' : 'sessions';
    els.headerMeta.textContent = formatDateHeader() + '  •  ' + count + ' ' + sessionWord + ' today';

    var status = state.userPulse.status;
    els.headerPulseBadge.setAttribute('data-status', status);
    els.headerPulseBadge.querySelector('.pb-status-label').textContent = status;
  }

  function renderTimerClockOnly(remainingMs) {
    var totalMs = state.focusSession.presetMinutes * 60 * 1000;
    var pct = totalMs > 0 ? Math.min(100, Math.max(0, Math.round(((totalMs - remainingMs) / totalMs) * 100))) : 0;
    els.timerDisplay.textContent = formatDuration(remainingMs);
    els.timerProgress.setAttribute('aria-valuenow', String(pct));
    els.timerProgressFill.style.width = pct + '%';
  }

  function renderTimer() {
    var fs = state.focusSession;
    var remainingMs = getCurrentRemainingMs();

    els.timerCard.setAttribute('data-state', fs.status);

    var badgeMap = {
      idle: { status: 'Away', label: 'Idle' },
      active: { status: 'Deep Focus', label: 'Focusing' },
      paused: { status: 'In Review', label: 'Paused' },
      completed: { status: 'Available', label: 'Session Complete' }
    };
    var badge = badgeMap[fs.status] || badgeMap.idle;
    els.timerStateBadge.setAttribute('data-status', badge.status);
    els.timerStateText.textContent = badge.label;

    var presetsLocked = fs.status === 'active' || fs.status === 'paused';
    els.presetBtns.forEach(function (btn) {
      var val = Number(btn.getAttribute('data-preset'));
      btn.setAttribute('aria-checked', val === fs.presetMinutes ? 'true' : 'false');
      btn.disabled = presetsLocked;
    });

    renderTimerClockOnly(remainingMs);

    // Linked priority select
    var currentLinked = fs.linkedPriorityId || '';
    els.timerPrioritySelect.innerHTML = '';
    var noneOpt = document.createElement('option');
    noneOpt.value = '';
    noneOpt.textContent = 'None (Unlinked focus)';
    els.timerPrioritySelect.appendChild(noneOpt);

    state.priorities.forEach(function (p, idx) {
      var opt = document.createElement('option');
      opt.value = p.id;
      opt.textContent = (idx + 1) + '. ' + p.title + (p.completed ? ' (Done)' : '');
      els.timerPrioritySelect.appendChild(opt);
    });
    els.timerPrioritySelect.value = currentLinked;

    // Completion banner
    if (fs.status === 'completed') {
      els.timerCompleteBanner.hidden = false;
      els.timerCompleteText.textContent = '\u2713 Session #' + fs.completedSessionsToday + ' logged today!';
      var linked = getLinkedPriority();
      if (linked && !linked.completed) {
        els.markLinkedDoneBtn.hidden = false;
        els.markLinkedDoneBtn.textContent = '\u2713 Mark "' + linked.title + '" done';
      } else {
        els.markLinkedDoneBtn.hidden = true;
      }
    } else {
      els.timerCompleteBanner.hidden = true;
    }

    // Primary & Reset buttons
    els.timerPrimaryBtn.className = 'pb-btn pb-btn-lg ' + (fs.status === 'active' ? 'pb-btn-soft' : 'pb-btn-primary');
    if (fs.status === 'idle') {
      els.timerPrimaryBtn.innerHTML = '&#9654; Start Focus <kbd class="pb-kbd" aria-hidden="true">Space</kbd>';
    } else if (fs.status === 'active') {
      els.timerPrimaryBtn.innerHTML = '&#9208; Pause <kbd class="pb-kbd" aria-hidden="true">Space</kbd>';
    } else if (fs.status === 'paused') {
      els.timerPrimaryBtn.innerHTML = '&#9654; Resume <kbd class="pb-kbd" aria-hidden="true">Space</kbd>';
    } else {
      els.timerPrimaryBtn.innerHTML = '&#9654; Start Another (' + fs.presetMinutes + 'm)';
    }

    var isAtFullIdle = fs.status === 'idle' && remainingMs === fs.presetMinutes * 60 * 1000;
    els.timerResetBtn.disabled = isAtFullIdle;
    els.timerResetBtn.innerHTML = fs.status === 'completed'
      ? '&#8634; Done / Idle'
      : '&#8634; Reset <kbd class="pb-kbd" aria-hidden="true">R</kbd>';

    els.autoSyncCheckbox.checked = fs.autoSyncPulse;
  }

  function renderPriorities() {
    var list = state.priorities;
    var total = list.length;
    var doneCount = list.filter(function (p) { return p.completed; }).length;

    if (total === 3 && doneCount === 3) {
      els.prioritiesCountBadge.textContent = '\u2713 3 / 3 Done';
      els.prioritiesCountBadge.classList.add('is-complete');
      els.prioritiesCelebrateBanner.hidden = false;
    } else {
      els.prioritiesCountBadge.textContent = doneCount + ' / ' + total;
      els.prioritiesCountBadge.classList.remove('is-complete');
      els.prioritiesCelebrateBanner.hidden = true;
    }

    els.prioritiesEmptyState.hidden = total > 0;
    els.addPriorityForm.hidden = total >= 3;
    els.prioritiesCapNote.hidden = total < 3;

    els.prioritiesList.innerHTML = '';
    list.forEach(function (item, idx) {
      var li = document.createElement('li');
      li.className = 'pb-priority-item';
      li.setAttribute('data-id', item.id);
      if (item.completed) li.classList.add('is-completed');
      if (state.focusSession.linkedPriorityId === item.id) li.classList.add('is-linked');

      var mainRow = document.createElement('div');
      mainRow.className = 'pb-priority-main';

      var checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.className = 'pb-priority-check';
      checkbox.checked = item.completed;
      checkbox.setAttribute('aria-label', 'Mark "' + item.title + '" complete');
      checkbox.addEventListener('change', function () {
        togglePriority(item.id);
      });

      var rank = document.createElement('span');
      rank.className = 'pb-priority-rank pb-tabular';
      rank.textContent = String(idx + 1);
      rank.setAttribute('aria-hidden', 'true');

      mainRow.appendChild(checkbox);
      mainRow.appendChild(rank);

      if (editingPriorityId === item.id) {
        var editInput = document.createElement('input');
        editInput.type = 'text';
        editInput.className = 'pb-input pb-priority-edit-input';
        editInput.maxLength = 140;
        editInput.value = item.title;
        editInput.setAttribute('aria-label', 'Edit priority title');

        editInput.addEventListener('keydown', function (e) {
          if (e.key === 'Enter') {
            e.preventDefault();
            cancelEditOnBlur = false;
            saveInlineEdit(item.id, editInput.value);
          } else if (e.key === 'Escape') {
            e.preventDefault();
            cancelEditOnBlur = true;
            editingPriorityId = null;
            renderAll();
          }
        });

        editInput.addEventListener('blur', function () {
          if (cancelEditOnBlur) {
            cancelEditOnBlur = false;
            return;
          }
          saveInlineEdit(item.id, editInput.value);
        });

        mainRow.appendChild(editInput);
        global.requestAnimationFrame(function () {
          editInput.focus();
          editInput.select();
        });
      } else {
        var titleBtn = document.createElement('button');
        titleBtn.type = 'button';
        titleBtn.className = 'pb-priority-title-btn';
        titleBtn.textContent = item.title;
        titleBtn.title = 'Click to edit';
        titleBtn.addEventListener('click', function () {
          editingPriorityId = item.id;
          renderAll();
        });
        mainRow.appendChild(titleBtn);
      }

      var actions = document.createElement('div');
      actions.className = 'pb-priority-actions';

      var isLinked = state.focusSession.linkedPriorityId === item.id;
      var linkBtn = document.createElement('button');
      linkBtn.type = 'button';
      linkBtn.className = 'pb-icon-btn' + (isLinked ? ' is-active' : '');
      linkBtn.textContent = isLinked ? 'Linked' : 'Focus';
      linkBtn.setAttribute('aria-pressed', isLinked ? 'true' : 'false');
      linkBtn.setAttribute('aria-label', (isLinked ? 'Unlink "' : 'Link "') + item.title + '" from Focus Timer');
      linkBtn.addEventListener('click', function () {
        state.focusSession.linkedPriorityId = isLinked ? null : item.id;
        persist();
        renderAll();
      });

      var upBtn = document.createElement('button');
      upBtn.type = 'button';
      upBtn.className = 'pb-icon-btn';
      upBtn.setAttribute('data-dir', 'up');
      upBtn.textContent = '\u2191';
      upBtn.disabled = idx === 0;
      upBtn.setAttribute('aria-label', 'Move priority ' + (idx + 1) + ' up');
      upBtn.addEventListener('click', function () {
        movePriority(idx, -1, 'up');
      });

      var downBtn = document.createElement('button');
      downBtn.type = 'button';
      downBtn.className = 'pb-icon-btn';
      downBtn.setAttribute('data-dir', 'down');
      downBtn.textContent = '\u2193';
      downBtn.disabled = idx === list.length - 1;
      downBtn.setAttribute('aria-label', 'Move priority ' + (idx + 1) + ' down');
      downBtn.addEventListener('click', function () {
        movePriority(idx, 1, 'down');
      });

      var editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'pb-icon-btn';
      editBtn.textContent = '\u270E';
      editBtn.setAttribute('aria-label', 'Edit "' + item.title + '"');
      editBtn.addEventListener('click', function () {
        editingPriorityId = item.id;
        renderAll();
      });

      var deleteBtn = document.createElement('button');
      deleteBtn.type = 'button';
      deleteBtn.className = 'pb-icon-btn is-danger';
      deleteBtn.textContent = '\u2715';
      deleteBtn.setAttribute('aria-label', 'Delete "' + item.title + '"');
      deleteBtn.addEventListener('click', function () {
        deletePriority(item.id);
      });

      actions.appendChild(linkBtn);
      actions.appendChild(upBtn);
      actions.appendChild(downBtn);
      actions.appendChild(editBtn);
      actions.appendChild(deleteBtn);

      li.appendChild(mainRow);
      li.appendChild(actions);
      els.prioritiesList.appendChild(li);
    });
  }

  function renderTeamPulse() {
    els.myPulseStatus.value = state.userPulse.status;
    if (document.activeElement !== els.myPulseHeadline) {
      els.myPulseHeadline.value = state.userPulse.headline;
    }

    var teammates = state.teammates;
    els.pulseTeamCount.textContent = teammates.length + (teammates.length === 1 ? ' teammate' : ' teammates');

    els.teammatesGrid.innerHTML = '';
    teammates.forEach(function (tm) {
      var card = document.createElement('article');
      card.className = 'pb-teammate-card';

      var top = document.createElement('div');
      top.className = 'pb-teammate-top';

      var avatar = document.createElement('span');
      avatar.className = 'pb-avatar';
      avatar.setAttribute('aria-hidden', 'true');
      avatar.textContent = tm.initials;

      var meta = document.createElement('div');
      meta.className = 'pb-teammate-meta';

      var nameEl = document.createElement('span');
      nameEl.className = 'pb-teammate-name';
      nameEl.textContent = tm.name;

      var roleEl = document.createElement('span');
      roleEl.className = 'pb-teammate-role';
      roleEl.textContent = tm.role;

      meta.appendChild(nameEl);
      meta.appendChild(roleEl);
      top.appendChild(avatar);
      top.appendChild(meta);

      var pill = document.createElement('span');
      pill.className = 'pb-status-pill';
      pill.setAttribute('data-status', tm.status);
      pill.style.alignSelf = 'flex-start';

      var dot = document.createElement('span');
      dot.className = 'pb-status-dot';
      dot.setAttribute('aria-hidden', 'true');

      var statusText = document.createElement('span');
      statusText.textContent = tm.status;

      pill.appendChild(dot);
      pill.appendChild(statusText);

      var headline = document.createElement('p');
      headline.className = 'pb-teammate-headline';
      if (tm.headline && tm.headline.trim()) {
        headline.textContent = tm.headline.trim();
      } else {
        headline.classList.add('is-empty');
        headline.textContent = 'No focus note set';
      }

      var timeEl = document.createElement('span');
      timeEl.className = 'pb-teammate-time pb-tabular';
      timeEl.textContent = formatRelativeTime(tm.updatedAt);

      card.appendChild(top);
      card.appendChild(pill);
      card.appendChild(headline);
      card.appendChild(timeEl);
      els.teammatesGrid.appendChild(card);
    });
  }

  function renderAll() {
    renderHeader();
    renderTimer();
    renderPriorities();
    renderTeamPulse();
  }

  function saveUserPulse(showSavedFeedback) {
    state.userPulse.status = els.myPulseStatus.value;
    state.userPulse.headline = els.myPulseHeadline.value.trim();
    state.userPulse.updatedAt = Date.now();
    persist();
    renderHeader();

    if (showSavedFeedback) {
      els.myPulseSaved.textContent = 'Saved';
      if (savedIndicatorTimeoutId !== null) {
        global.clearTimeout(savedIndicatorTimeoutId);
      }
      savedIndicatorTimeoutId = global.setTimeout(function () {
        els.myPulseSaved.textContent = '';
      }, 1500);
    }
    announce(els.appLiveRegion, 'Status updated to ' + state.userPulse.status);
  }

  function bindEvents() {
    els.dismissRecoveryBtn.addEventListener('click', function () {
      els.recoveryBanner.hidden = true;
    });

    els.dismissStorageBtn.addEventListener('click', function () {
      els.storageWarningBanner.hidden = true;
    });

    // 2-step Demo Reset
    els.resetDemoBtn.addEventListener('click', function () {
      els.resetDemoConfirm.hidden = false;
      els.resetDemoBtn.hidden = true;
      els.resetConfirmYes.focus();
    });

    els.resetConfirmCancel.addEventListener('click', function () {
      els.resetDemoConfirm.hidden = true;
      els.resetDemoBtn.hidden = false;
      els.resetDemoBtn.focus();
    });

    els.resetDemoConfirm.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        e.preventDefault();
        els.resetDemoConfirm.hidden = true;
        els.resetDemoBtn.hidden = false;
        els.resetDemoBtn.focus();
      }
    });

    els.resetConfirmYes.addEventListener('click', function () {
      stopTickInterval();
      editingPriorityId = null;
      state = Storage.reset();
      els.resetDemoConfirm.hidden = true;
      els.resetDemoBtn.hidden = false;
      els.recoveryBanner.hidden = true;
      renderAll();
      els.resetDemoBtn.focus();
      announce(els.appLiveRegion, 'Demo data restored.');
    });

    // Timer presets
    els.presetBtns.forEach(function (btn, idx) {
      btn.addEventListener('click', function () {
        selectPreset(Number(btn.getAttribute('data-preset')));
      });
      btn.addEventListener('keydown', function (e) {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
        e.preventDefault();
        var nextIdx = e.key === 'ArrowRight'
          ? (idx + 1) % els.presetBtns.length
          : (idx - 1 + els.presetBtns.length) % els.presetBtns.length;
        var nextBtn = els.presetBtns[nextIdx];
        if (!nextBtn.disabled) {
          selectPreset(Number(nextBtn.getAttribute('data-preset')));
          nextBtn.focus();
        }
      });
    });

    // Timer primary & reset
    els.timerPrimaryBtn.addEventListener('click', function () {
      var st = state.focusSession.status;
      if (st === 'idle' || st === 'completed') {
        startTimer();
      } else if (st === 'active') {
        pauseTimer();
      } else if (st === 'paused') {
        resumeTimer();
      }
    });

    els.timerResetBtn.addEventListener('click', resetTimer);

    els.timerPrioritySelect.addEventListener('change', function () {
      state.focusSession.linkedPriorityId = els.timerPrioritySelect.value || null;
      persist();
      renderPriorities();
    });

    els.autoSyncCheckbox.addEventListener('change', function () {
      state.focusSession.autoSyncPulse = els.autoSyncCheckbox.checked;
      persist();
    });

    els.markLinkedDoneBtn.addEventListener('click', function () {
      var linked = getLinkedPriority();
      if (linked && !linked.completed) {
        togglePriority(linked.id);
      }
    });

    // Priorities form
    els.addPriorityForm.addEventListener('submit', function (e) {
      e.preventDefault();
      addPriority(els.addPriorityInput.value);
    });

    // Team Pulse Check-In
    els.pulseCheckinForm.addEventListener('submit', function (e) {
      e.preventDefault();
      saveUserPulse(true);
    });

    els.myPulseStatus.addEventListener('change', function () {
      saveUserPulse(true);
    });

    // Tab visibility / drift guard
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden && state && state.focusSession.status === 'active') {
        handleTick();
      }
    });

    // Global keyboard shortcuts (Space = Start/Pause/Resume, R = Reset)
    document.addEventListener('keydown', function (e) {
      var tag = document.activeElement ? document.activeElement.tagName : '';
      var isTyping = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
      if (isTyping || e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.code === 'Space' && tag !== 'BUTTON' && tag !== 'A') {
        e.preventDefault();
        var st = state.focusSession.status;
        if (st === 'idle' || st === 'completed') startTimer();
        else if (st === 'active') pauseTimer();
        else if (st === 'paused') resumeTimer();
      } else if ((e.key === 'r' || e.key === 'R') && !els.timerResetBtn.disabled) {
        e.preventDefault();
        resetTimer();
      }
    });
  }

  function init() {
    cacheDom();
    var loadResult = Storage.load();
    state = loadResult.state;

    if (loadResult.recoveredFromCorruption) {
      els.recoveryBanner.hidden = false;
    }
    if (!loadResult.storageAvailable) {
      els.storageWarningBanner.hidden = false;
    }

    bindEvents();

    // Resume active timer across page reload using wall-clock targetEndTime
    if (state.focusSession.status === 'active') {
      var remaining = getCurrentRemainingMs();
      if (remaining <= 0) {
        completeFocusSession(false);
      } else {
        state.focusSession.remainingMs = remaining;
        startTickInterval();
      }
    }

    renderAll();

    relativeTimeIntervalId = global.setInterval(function () {
      renderTeamPulse();
    }, 60000);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(window);
