(function () {
  'use strict';

  var STORAGE_KEY = 'setlist-studio-v1';
  var date = new Date();
  var dateLabel = new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'short', day: 'numeric' }).format(date);
  var demoSongs = [
    { id: 'song-1', title: 'Golden Hour', key: 'D', bpm: 112, duration: 4, format: 'Intro · Verse · Chorus · Verse · Chorus · Outro', lyrics: 'VERSE\nStreetlights drawing lines across the dashboard\nRadio low, the whole town moving slow\n\nCHORUS\nStay with me until the sky turns gold\nWe can take the long way home', chords: 'Intro:   D   A   Bm   G\nVerse:   D   A   Bm   G\nChorus:  G   D   A   Bm\n         G   D   A   A' },
    { id: 'song-2', title: 'Slow Motion', key: 'A', bpm: 86, duration: 5, format: 'Verse · Chorus · Verse · Chorus · Bridge · Chorus', lyrics: 'VERSE\nThe room is spinning, but we stay still\nYour shadow dancing on the windowsill\n\nCHORUS\nEverything moves in slow motion\nWhen you are here, when you are here', chords: 'Verse:   A   E   F#m   D\nChorus:  D   A   E   F#m\nBridge:  Bm  D   A    E' },
    { id: 'song-3', title: 'Northbound', key: 'G', bpm: 128, duration: 4, format: 'Count-in · Verse · Verse · Chorus · Solo · Chorus', lyrics: 'VERSE\nPack the map and turn the key\nThere is a road that runs through me\n\nCHORUS\nNorthbound, nothing in the rearview\nHeadlights cutting a path to somewhere new', chords: 'Verse:   G   C   Em  D\nChorus:  C   G   D   Em\nSolo:    G   C   G   D' },
    { id: 'song-4', title: 'Paper Planes', key: 'Em', bpm: 104, duration: 5, format: 'Intro · Verse · Pre · Chorus · Verse · Chorus · Tag', lyrics: 'VERSE\nWe drew a city in the margins\nNamed every street after a song\n\nCHORUS\nPaper planes above the rooftops\nCarry every place we belong', chords: 'Verse:   Em  C   G   D\nPre:     Am  C   D   D\nChorus:  G   D   Em  C' },
    { id: 'song-5', title: 'Little Fires', key: 'C', bpm: 96, duration: 4, format: 'Verse · Chorus · Verse · Chorus · Bridge · Outro', lyrics: 'VERSE\nWe kept the porch light burning\nThrough the rain and changing years\n\nCHORUS\nLittle fires in the dark\nStill enough to find our way', chords: 'Verse:   C   Am  F   G\nChorus:  F   C   G   Am\nBridge:  Dm  Am  F   G' },
    { id: 'song-6', title: 'Last Call for Summer', key: 'E', bpm: 120, duration: 6, format: 'Intro · Verse · Chorus · Verse · Chorus · Breakdown · Final Chorus', lyrics: 'VERSE\nThe fairground lights are fading out\nWe take the long way through the crowd\n\nCHORUS\nOne more song before September\nOne more night we will remember', chords: 'Intro:   E   A   E   B\nVerse:   E   A   C#m B\nChorus:  A   E   B   C#m\nBreak:   F#m A   E   B' }
  ];

  var state = loadState();
  var list = document.getElementById('song-list');
  var dialog = document.getElementById('song-dialog');
  var form = document.getElementById('song-form');
  var search = document.getElementById('search-songs');
  var toastTimer;
  var stage = { songIndex: 0, pageIndex: 0 };
  var stageMode = document.getElementById('stage-mode');
  var audioUrls = {};
  var stageAudio = document.getElementById('stage-audio');
  var stageAudioToggle = document.getElementById('stage-audio-toggle');
  var MAX_ACCOUNT_AUDIO_BYTES = 4 * 1024 * 1024;
  var session = { user: null };
  var syncQueue = Promise.resolve();
  var syncTimer;
  var syncPending = false;
  var syncFailing = false;
  var removeAudioOnSave = false;
  var authMode = 'login';
  var authDialog = document.getElementById('auth-dialog');
  var authForm = document.getElementById('auth-form');

  function loadState() {
    try {
      var saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
      if (saved && Array.isArray(saved.songs)) return { name: saved.name || 'Friday at The Lantern', songs: saved.songs };
    } catch (error) {
      // Start with the sample list if saved browser data is unavailable.
    }
    return { name: 'Friday at The Lantern', songs: copySongs(demoSongs) };
  }

  function copySongs(songs) {
    return JSON.parse(JSON.stringify(songs));
  }

  function saveState() {
    if (session.user) { scheduleSync(); return; }
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      setStatus('Saved on this device');
    } catch (error) {
      setStatus('Could not save', 'error');
    }
  }

  function escapeHtml(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (char) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char];
    });
  }

  function splitFormat(format) {
    return String(format || '').split(/[·,>]+/).map(function (part) { return part.trim(); }).filter(Boolean);
  }

  function render() {
    document.getElementById('set-name').textContent = state.name;
    document.getElementById('set-date').textContent = dateLabel;
    var totalMinutes = state.songs.reduce(function (sum, song) { return sum + (Number(song.duration) || 0); }, 0);
    document.getElementById('song-count').innerHTML = String(state.songs.length).padStart(2, '0') + ' <small>' + (state.songs.length === 1 ? 'song' : 'songs') + '</small>';
    document.getElementById('runtime').innerHTML = totalMinutes + ' <small>min</small>';
    var first = state.songs[0];
    document.getElementById('first-song').innerHTML = first ? '01 <span>' + escapeHtml(first.title) + '</span>' : '— <span>Add a song</span>';
    document.getElementById('first-song-meta').textContent = first ? 'Key of ' + (first.key || '—') + ' · ' + (first.bpm || '—') + ' BPM' : 'Your first song goes here';
    document.getElementById('list-description').textContent = state.songs.length + (state.songs.length === 1 ? ' song in the running order' : ' songs in the running order');

    var query = search.value.trim().toLowerCase();
    var visibleSongs = state.songs.map(function (song, index) { return { song: song, index: index }; }).filter(function (entry) {
      return !query || [entry.song.title, entry.song.key, entry.song.format].join(' ').toLowerCase().includes(query);
    });
    document.getElementById('empty-state').hidden = visibleSongs.length !== 0;
    list.innerHTML = visibleSongs.map(function (entry) { return renderCard(entry.song, entry.index); }).join('');
  }

  function renderCard(song, index) {
    var number = String(index + 1).padStart(2, '0');
    var formats = splitFormat(song.format);
    var formatMarkup = formats.length ? formats.map(function (part) { return '<span class="format-chip">' + escapeHtml(part) + '</span>'; }).join('') : '<span class="empty-copy">Add song format in edit</span>';
    var lyrics = song.lyrics ? escapeHtml(song.lyrics) : '<span class="empty-copy">Add lyrics or stage notes</span>';
    var chords = song.chords ? escapeHtml(song.chords) : '<span class="empty-copy">Add a chord chart</span>';
    return '<article class="song-card" data-id="' + escapeHtml(song.id) + '">' +
      '<div class="song-rail"><span class="song-number">' + number + '</span><span class="rail-dot"></span></div>' +
      '<div class="card-main"><div class="card-top"><div class="song-title-area"><div class="song-title-row"><button class="song-title song-title-button" data-action="play-song" data-index="' + index + '" type="button" aria-label="Play ' + escapeHtml(song.title) + ' in stage mode" title="Play this song in stage mode">' + escapeHtml(song.title) + '</button>' + (song.key ? '<span class="key-pill">' + escapeHtml(song.key) + '</span>' : '') + '</div><div class="song-author">' + (index === 0 ? '<span style="color:#8da75f">●&nbsp; Up first</span> · ' : '') + 'Ready when you are</div></div>' +
      '<div class="card-actions"><div class="move-actions"><button class="card-action" data-action="up" data-index="' + index + '" aria-label="Move ' + escapeHtml(song.title) + ' up" title="Move up" ' + (index === 0 ? 'disabled' : '') + '>⌃</button><button class="card-action" data-action="down" data-index="' + index + '" aria-label="Move ' + escapeHtml(song.title) + ' down" title="Move down" ' + (index === state.songs.length - 1 ? 'disabled' : '') + '>⌄</button></div><button class="card-action" data-action="edit" data-index="' + index + '" aria-label="Edit ' + escapeHtml(song.title) + '" title="Edit song"><svg viewBox="0 0 20 20"><path d="m12.8 4.2 3 3M4 16l3.2-.6L16 6.6a1.4 1.4 0 0 0-2-2l-8.8 8.8L4 16Z" /></svg></button><button class="card-action delete" data-action="delete" data-index="' + index + '" aria-label="Remove ' + escapeHtml(song.title) + '" title="Remove song"><svg viewBox="0 0 20 20"><path d="M4 6h12M8 6V4h4v2m3 0-.7 10H5.7L5 6m3 3v4m4-4v4" /></svg></button></div></div>' +
      '<div class="song-metrics"><span class="metric"><span class="metric-icon">◷</span>' + escapeHtml(song.duration || '—') + ' min</span><span class="metric-separator"></span><span class="metric"><span class="metric-icon">♩</span>' + escapeHtml(song.bpm || '—') + ' BPM</span></div>' +
      '<div class="format-row"><span class="format-label">FORMAT</span>' + formatMarkup + '</div>' +
      '<div class="song-content"><section class="content-panel"><div class="panel-heading"><span><span class="panel-icon">≋</span> LYRICS & NOTES</span><button class="copy-button" data-action="copy-lyrics" data-index="' + index + '" type="button">Copy</button></div><div class="panel-body lyrics-body">' + lyrics + '</div></section><section class="content-panel"><div class="panel-heading"><span><span class="panel-icon">♬</span> CHORD CHART</span><button class="copy-button" data-action="copy-chords" data-index="' + index + '" type="button">Copy</button></div><div class="panel-body chord-body">' + chords + '</div></section></div></div></article>';
  }

  function openEditor(song, index) {
    form.reset();
    document.getElementById('song-id').value = song ? song.id : '';
    document.getElementById('song-title').value = song ? song.title : '';
    document.getElementById('song-key').value = song ? song.key || '' : '';
    document.getElementById('song-bpm').value = song ? song.bpm || '' : '';
    document.getElementById('song-duration').value = song ? song.duration || '' : '';
    document.getElementById('song-format').value = song ? song.format || '' : '';
    document.getElementById('song-lyrics').value = song ? song.lyrics || '' : '';
    document.getElementById('song-chords').value = song ? song.chords || '' : '';
    removeAudioOnSave = false;
    document.getElementById('audio-file-status').textContent = song && song.audioName
      ? 'Current file: ' + song.audioName + (session.user ? '. Choose another file to replace it.' : '. Choose another file to replace it for this session.')
      : (session.user ? 'Choose a file (up to 4 MB) to store with your account.' : 'Choose a file to make it available in stage mode.');
    document.getElementById('audio-remove-row').hidden = !(song && song.audioName);
    document.getElementById('dialog-title').textContent = song ? 'Edit song' : 'New song';
    document.getElementById('save-song').innerHTML = song ? 'Save changes <span aria-hidden="true">↗</span>' : 'Add to set <span aria-hidden="true">↗</span>';
    form.dataset.index = typeof index === 'number' ? String(index) : '';
    dialog.showModal();
    window.setTimeout(function () { document.getElementById('song-title').focus(); }, 40);
  }

  function showToast(message) {
    var toast = document.getElementById('toast');
    toast.textContent = message;
    toast.classList.add('visible');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () { toast.classList.remove('visible'); }, 1800);
  }

  function moveSong(index, direction) {
    var target = index + direction;
    if (target < 0 || target >= state.songs.length) return;
    var song = state.songs.splice(index, 1)[0];
    state.songs.splice(target, 0, song);
    saveState();
    render();
  }

  function normalizedSectionName(value) {
    return String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  }

  function splitSongSections(text, type) {
    var lines = String(text || '').split('\n');
    var sections = [];
    var current = { name: '', lines: [] };
    lines.forEach(function (line) {
      var trimmed = line.trim();
      var isLyricHeading = type === 'lyrics' && /^[A-Z][A-Z0-9 /&'-]{1,30}$/.test(trimmed);
      var chordMatch = type === 'chords' && /^([A-Za-z][A-Za-z0-9 /&'-]{0,30}):\s*/.exec(trimmed);
      if (isLyricHeading || chordMatch) {
        if (current.lines.length || current.name) sections.push(current);
        current = { name: chordMatch ? chordMatch[1] : trimmed, lines: chordMatch ? [trimmed.slice(chordMatch[0].length)] : [] };
      } else {
        current.lines.push(line);
      }
    });
    if (current.lines.length || current.name) sections.push(current);
    if (!sections.length) sections.push({ name: '', lines: [] });
    return sections.map(function (section) { return { name: section.name, text: section.lines.join('\n').trim() }; });
  }

  function getStagePages(song) {
    var lyricSections = splitSongSections(song.lyrics, 'lyrics');
    var chordSections = splitSongSections(song.chords, 'chords');
    var usedChords = {};
    return lyricSections.map(function (lyric, index) {
      var key = normalizedSectionName(lyric.name);
      var matchIndex = chordSections.findIndex(function (chord, chordIndex) { return !usedChords[chordIndex] && normalizedSectionName(chord.name) === key; });
      if (matchIndex === -1 && index < chordSections.length && !usedChords[index]) matchIndex = index;
      if (matchIndex !== -1) usedChords[matchIndex] = true;
      return { lyric: lyric, chord: matchIndex === -1 ? { name: lyric.name, text: '' } : chordSections[matchIndex] };
    }).concat(chordSections.filter(function (_, index) { return !usedChords[index]; }).map(function (chord) {
      return { lyric: { name: chord.name, text: '' }, chord: chord };
    }));
  }

  function renderStage() {
    if (!state.songs.length) { closeStage(); showToast('Add a song before starting stage mode'); return; }
    var song = state.songs[stage.songIndex];
    var pages = getStagePages(song);
    stage.pageIndex = Math.max(0, Math.min(stage.pageIndex, pages.length - 1));
    var page = pages[stage.pageIndex];
    document.getElementById('stage-set-label').textContent = state.name.toUpperCase();
    document.getElementById('stage-position').textContent = String(stage.songIndex + 1).padStart(2, '0') + ' / ' + String(state.songs.length).padStart(2, '0');
    document.getElementById('stage-song-position').textContent = 'SONG ' + String(stage.songIndex + 1).padStart(2, '0') + ' · PAGE ' + String(stage.pageIndex + 1).padStart(2, '0') + ' OF ' + String(pages.length).padStart(2, '0');
    document.getElementById('stage-song-title').textContent = song.title;
    document.getElementById('stage-key').textContent = 'KEY ' + (song.key || '—');
    document.getElementById('stage-bpm').textContent = (song.bpm || '—') + ' BPM';
    document.getElementById('stage-format').textContent = song.format || 'SONG FORMAT NOT ADDED';
    loadStageAudio(song);
    document.getElementById('stage-sheet').innerHTML = '<section class="stage-lyrics"><div class="stage-section"><p class="stage-section-name">' + escapeHtml(page.lyric.name || 'LYRICS') + '</p><div class="stage-lyrics-copy">' + (page.lyric.text ? escapeHtml(page.lyric.text) : '<span class="stage-empty">No lyrics for this section</span>') + '</div></div></section><section class="stage-chords"><div class="stage-chord-section"><p class="stage-chord-label">' + escapeHtml(page.chord.name || 'CHORD CHART') + '</p><div class="stage-chord-copy">' + (page.chord.text ? escapeHtml(page.chord.text) : '<span class="stage-empty">No chords for this section</span>') + '</div></div></section>';
    var isEnd = stage.pageIndex === pages.length - 1;
    var isSetEnd = isEnd && stage.songIndex === state.songs.length - 1;
    document.getElementById('stage-next-label').textContent = isEnd ? (isSetEnd ? 'Finish set' : 'Next song') : 'Next page';
    document.getElementById('stage-prev').disabled = stage.songIndex === 0 && stage.pageIndex === 0;
  }

  function openStage(songIndex) {
    if (!state.songs.length) { showToast('Add a song before starting stage mode'); return; }
    stage.songIndex = typeof songIndex === 'number' ? songIndex : 0;
    stage.pageIndex = 0;
    stageMode.hidden = false;
    renderStage();
    if (stageMode.requestFullscreen) stageMode.requestFullscreen().catch(function () { /* Full viewport stage mode remains available. */ });
  }

  function closeStage() {
    stageMode.hidden = true;
    stageAudio.pause();
    if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen();
  }

  function nextStagePage() {
    var pages = getStagePages(state.songs[stage.songIndex]);
    if (stage.pageIndex < pages.length - 1) { stage.pageIndex += 1; }
    else if (stage.songIndex < state.songs.length - 1) { stage.songIndex += 1; stage.pageIndex = 0; }
    else { closeStage(); showToast('Set complete'); return; }
    renderStage();
  }

  function previousStagePage() {
    if (stage.pageIndex > 0) { stage.pageIndex -= 1; }
    else if (stage.songIndex > 0) { stage.songIndex -= 1; stage.pageIndex = getStagePages(state.songs[stage.songIndex]).length - 1; }
    renderStage();
  }

  function clearSongAudio(songId) {
    if (audioUrls[songId]) {
      URL.revokeObjectURL(audioUrls[songId]);
      delete audioUrls[songId];
    }
  }

  function loadStageAudio(song) {
    var source = audioSource(song);
    var fileLabel = document.getElementById('stage-audio-file');
    if (source) {
      if (stageAudio.getAttribute('src') !== source) {
        stageAudio.pause();
        stageAudio.src = source;
        stageAudio.load();
      }
      stageAudioToggle.disabled = false;
      document.getElementById('stage-audio-label').textContent = stageAudio.paused ? 'Play audio' : 'Pause audio';
      fileLabel.textContent = song.audioName || 'Audio attached';
    } else {
      stageAudio.pause();
      stageAudio.removeAttribute('src');
      stageAudio.load();
      stageAudioToggle.disabled = true;
      document.getElementById('stage-audio-label').textContent = song.audioName ? 'Audio needs reattaching' : 'No audio attached';
      fileLabel.textContent = song.audioName ? song.audioName + ' · Reattach it from Edit song after reloading.' : 'Add an audio file when editing this song.';
    }
    document.getElementById('stage-audio-icon').textContent = '▶';
  }

  function toggleStageAudio() {
    if (!stageAudio.src) return;
    if (stageAudio.paused) stageAudio.play().catch(function () { showToast('Audio could not start in this browser'); });
    else stageAudio.pause();
  }

  function setStatus(text, kind) {
    document.getElementById('save-status').textContent = text;
    var indicator = document.querySelector('.save-indicator');
    indicator.classList.toggle('is-busy', kind === 'busy');
    indicator.classList.toggle('is-error', kind === 'error');
  }

  function readJson(response) {
    return response.json().catch(function () { return {}; }).then(function (data) {
      if (!response.ok) {
        var fallback = response.status === 404 || response.status === 501
          ? 'The account server was not found. Start the app with npm run dev or npx vercel dev.'
          : 'Request failed (' + response.status + ').';
        var error = new Error(data.error || fallback);
        error.status = response.status;
        throw error;
      }
      return data;
    });
  }

  function request(url, options) {
    options.credentials = 'same-origin';
    return fetch(url, options).catch(function () { throw new Error('Could not reach the server. Check your connection.'); }).then(readJson);
  }

  function apiFetch(method, url, body) {
    var options = { method: method, headers: {} };
    if (body !== undefined) {
      options.headers['Content-Type'] = 'application/json';
      options.body = JSON.stringify(body);
    }
    return request(url, options);
  }

  function audioSource(song) {
    if (session.user) return song.audioVersion ? '/api/audio/' + encodeURIComponent(song.id) + '?v=' + encodeURIComponent(song.audioVersion) : '';
    return audioUrls[song.id] || '';
  }

  // All account writes run one at a time, so a setlist save can never overtake an audio upload.
  function enqueue(task) {
    var run = syncQueue.then(task);
    syncQueue = run.catch(function () {});
    return run;
  }

  function scheduleSync() {
    syncPending = true;
    setStatus('Saving…', 'busy');
    window.clearTimeout(syncTimer);
    syncTimer = window.setTimeout(flushSync, 500);
  }

  function flushSync() {
    window.clearTimeout(syncTimer);
    return enqueue(function () {
      if (!session.user) return null;
      syncPending = false;
      return apiFetch('PUT', '/api/setlist', { name: state.name, songs: state.songs }).then(function () {
        syncFailing = false;
        if (!syncPending) setStatus('Saved to your account');
      }).catch(function (error) {
        if (error.status === 401) {
          session.user = null;
          updateAccountUI();
          saveState();
          showToast('Your session expired. Sign in again to keep syncing.');
          return;
        }
        syncPending = true;
        if (!syncFailing) showToast(error.message);
        syncFailing = true;
        setStatus('Could not save', 'error');
        window.clearTimeout(syncTimer);
        syncTimer = window.setTimeout(flushSync, 8000);
      });
    });
  }

  function uploadAudio(songId, file) {
    return enqueue(function () {
      setStatus('Uploading audio…', 'busy');
      return request('/api/audio/' + encodeURIComponent(songId), {
        method: 'PUT',
        headers: { 'Content-Type': file.type || 'audio/mpeg', 'X-Filename': encodeURIComponent(file.name) },
        body: file
      }).then(function (data) {
        var target = state.songs.filter(function (song) { return song.id === songId; })[0];
        if (target) { target.audioName = data.audio.name; target.audioVersion = data.audio.version; }
        setStatus('Saved to your account');
        showToast('Audio saved');
      }).catch(function (error) {
        setStatus('Audio not saved', 'error');
        showToast(error.message);
      });
    });
  }

  function removeAudioFile(songId) {
    return enqueue(function () {
      return apiFetch('DELETE', '/api/audio/' + encodeURIComponent(songId)).then(function () {
        setStatus('Saved to your account');
      }).catch(function (error) {
        setStatus('Audio not removed', 'error');
        showToast(error.message);
      });
    });
  }

  function updateAccountUI() {
    var user = session.user;
    document.getElementById('sign-in-button').hidden = !!user;
    var avatar = document.getElementById('account-avatar');
    avatar.hidden = !user;
    if (user) {
      avatar.textContent = String(user.name || user.email).charAt(0).toUpperCase();
      document.getElementById('account-name').textContent = user.name || user.email;
      document.getElementById('account-email').textContent = user.email;
    }
    toggleAccountMenu(false);
  }

  function toggleAccountMenu(open) {
    var menu = document.getElementById('account-menu');
    var show = typeof open === 'boolean' ? open : menu.hidden;
    menu.hidden = !show;
    document.getElementById('account-avatar').setAttribute('aria-expanded', String(show));
  }

  function applySession(user, setlist) {
    session.user = user;
    Object.keys(audioUrls).forEach(clearSongAudio);
    if (setlist) state = { name: setlist.name || 'Untitled set', songs: setlist.songs || [] };
    search.value = '';
    updateAccountUI();
    render();
    if (setlist) setStatus('Saved to your account');
    else scheduleSync();
  }

  function loadSession() {
    apiFetch('GET', '/api/me').then(function (data) {
      if (data.user) applySession(data.user, data.setlist);
    }).catch(function () { /* Accounts are unavailable, so keep working as a guest. */ });
  }

  function signOut() {
    if (syncFailing && !window.confirm('Your latest changes have not been saved to your account yet. Sign out anyway?')) return;
    flushSync().then(function () { return apiFetch('POST', '/api/logout'); }).then(function () {
      session.user = null;
      syncFailing = false;
      state = loadState();
      search.value = '';
      updateAccountUI();
      render();
      setStatus('Saved on this device');
      showToast('Signed out');
    }).catch(function (error) { showToast(error.message); });
  }

  function setAuthMode(mode) {
    authMode = mode;
    var isRegister = mode === 'register';
    document.getElementById('auth-title').textContent = isRegister ? 'Create your account' : 'Sign in';
    document.getElementById('auth-intro').textContent = isRegister
      ? 'Your current set comes with you. Audio you attached before signing up will need to be added again.'
      : 'Sign in to load your sets, songs, and audio on any device.';
    document.getElementById('auth-name-field').hidden = !isRegister;
    document.getElementById('auth-password').setAttribute('autocomplete', isRegister ? 'new-password' : 'current-password');
    document.getElementById('auth-submit').textContent = isRegister ? 'Create account' : 'Sign in';
    document.getElementById('auth-switch-copy').textContent = isRegister ? 'Already have an account?' : 'New here?';
    document.getElementById('auth-switch').textContent = isRegister ? 'Sign in' : 'Create an account';
    document.getElementById('auth-error').hidden = true;
  }

  function openAuth(mode) {
    authForm.reset();
    setAuthMode(mode);
    authDialog.showModal();
    window.setTimeout(function () { document.getElementById('auth-email').focus(); }, 40);
  }

  document.getElementById('add-song').addEventListener('click', function () { openEditor(null); });
  document.getElementById('empty-add').addEventListener('click', function () { openEditor(null); });
  document.getElementById('rename-set').addEventListener('click', function () { document.getElementById('set-name').focus(); });
  document.getElementById('set-name').addEventListener('keydown', function (event) { if (event.key === 'Enter') { event.preventDefault(); this.blur(); } });
  document.getElementById('set-name').addEventListener('blur', function () {
    var value = this.textContent.trim();
    state.name = value || 'Untitled set';
    this.textContent = state.name;
    saveState();
  });
  document.getElementById('set-name').addEventListener('paste', function (event) {
    event.preventDefault();
    document.execCommand('insertText', false, (event.clipboardData || window.clipboardData).getData('text').replace(/[\r\n]/g, ' '));
  });
  document.getElementById('demo-reset').addEventListener('click', function () {
    Object.keys(audioUrls).forEach(clearSongAudio);
    state = { name: 'Friday at The Lantern', songs: copySongs(demoSongs).map(function (song, i) { song.id = 'song-' + Date.now() + '-' + i; return song; }) };
    search.value = '';
    saveState();
    render();
    showToast('Sample set restored');
  });
  document.getElementById('print-set').addEventListener('click', function () { window.print(); });
  document.getElementById('play-set').addEventListener('click', openStage);
  document.getElementById('stage-exit').addEventListener('click', closeStage);
  document.getElementById('stage-next').addEventListener('click', nextStagePage);
  document.getElementById('stage-prev').addEventListener('click', previousStagePage);
  stageAudioToggle.addEventListener('click', toggleStageAudio);
  stageAudio.addEventListener('play', function () { document.getElementById('stage-audio-label').textContent = 'Pause audio'; document.getElementById('stage-audio-icon').textContent = '❚❚'; });
  stageAudio.addEventListener('pause', function () { if (!stageAudio.ended) { document.getElementById('stage-audio-label').textContent = 'Play audio'; document.getElementById('stage-audio-icon').textContent = '▶'; } });
  stageAudio.addEventListener('ended', function () { document.getElementById('stage-audio-label').textContent = 'Play audio'; document.getElementById('stage-audio-icon').textContent = '▶'; });
  search.addEventListener('input', render);
  document.querySelector('.close-dialog').addEventListener('click', function () { dialog.close(); });
  document.querySelector('.cancel-dialog').addEventListener('click', function () { dialog.close(); });
  dialog.addEventListener('click', function (event) { if (event.target === dialog) dialog.close(); });

  form.addEventListener('submit', function (event) {
    event.preventDefault();
    var index = form.dataset.index;
    var existing = index !== '' ? state.songs[Number(index)] : null;
    var file = document.getElementById('song-audio').files[0];
    if (file && session.user && file.size > MAX_ACCOUNT_AUDIO_BYTES) {
      document.getElementById('audio-file-status').textContent = file.name + ' is over 4 MB. Choose a smaller file, or export it at a lower bitrate.';
      return;
    }
    var song = {
      id: document.getElementById('song-id').value || 'song-' + Date.now(),
      title: document.getElementById('song-title').value.trim(),
      key: document.getElementById('song-key').value.trim(),
      bpm: Number(document.getElementById('song-bpm').value) || '',
      duration: Number(document.getElementById('song-duration').value) || '',
      format: document.getElementById('song-format').value.trim(),
      lyrics: document.getElementById('song-lyrics').value.trim(),
      chords: document.getElementById('song-chords').value.trim(),
      audioName: existing ? existing.audioName || '' : '',
      audioVersion: existing ? existing.audioVersion || '' : ''
    };
    var removing = removeAudioOnSave && !file && !!song.audioName;
    if (removing) {
      song.audioName = '';
      song.audioVersion = '';
      clearSongAudio(song.id);
    }
    if (file && !session.user) {
      clearSongAudio(song.id);
      audioUrls[song.id] = URL.createObjectURL(file);
      song.audioName = file.name;
    }
    if (index !== '') {
      state.songs[Number(index)] = song;
      showToast('Song details updated');
    } else {
      state.songs.push(song);
      showToast('Added to the set');
    }
    saveState();
    render();
    dialog.close();
    if (session.user && (removing || file)) {
      flushSync(); // the song must exist on the server before its audio changes
      if (removing) removeAudioFile(song.id);
      if (file) uploadAudio(song.id, file);
    }
  });

  document.getElementById('remove-audio').addEventListener('click', function () {
    removeAudioOnSave = true;
    document.getElementById('audio-remove-row').hidden = true;
    document.getElementById('audio-file-status').textContent = 'The current audio will be removed when you save.';
  });
  document.getElementById('sign-in-button').addEventListener('click', function () { openAuth('login'); });
  document.getElementById('account-avatar').addEventListener('click', function (event) { event.stopPropagation(); toggleAccountMenu(); });
  document.getElementById('sign-out').addEventListener('click', signOut);
  document.addEventListener('click', function (event) { if (!event.target.closest('.account-wrap')) toggleAccountMenu(false); });
  document.addEventListener('keydown', function (event) { if (event.key === 'Escape') toggleAccountMenu(false); });
  document.querySelector('.close-auth').addEventListener('click', function () { authDialog.close(); });
  document.querySelector('.cancel-auth').addEventListener('click', function () { authDialog.close(); });
  authDialog.addEventListener('click', function (event) { if (event.target === authDialog) authDialog.close(); });
  document.getElementById('auth-switch').addEventListener('click', function () { setAuthMode(authMode === 'login' ? 'register' : 'login'); });
  authForm.addEventListener('submit', function (event) {
    event.preventDefault();
    var isRegister = authMode === 'register';
    var submit = document.getElementById('auth-submit');
    var errorBox = document.getElementById('auth-error');
    var payload = { email: document.getElementById('auth-email').value.trim(), password: document.getElementById('auth-password').value };
    if (isRegister) {
      payload.name = document.getElementById('auth-name').value.trim();
      payload.setlist = { name: state.name, songs: state.songs };
    }
    errorBox.hidden = true;
    submit.disabled = true;
    apiFetch('POST', isRegister ? '/api/register' : '/api/login', payload).then(function (data) {
      if (isRegister) { try { localStorage.removeItem(STORAGE_KEY); } catch (error) { /* nothing to clear */ } }
      authDialog.close();
      applySession(data.user, data.setlist);
      showToast(isRegister ? 'Account created' : 'Welcome back, ' + (data.user.name || data.user.email));
    }).catch(function (error) {
      errorBox.textContent = error.message;
      errorBox.hidden = false;
    }).then(function () { submit.disabled = false; });
  });

  list.addEventListener('click', async function (event) {
    var button = event.target.closest('[data-action]');
    if (!button) return;
    var index = Number(button.dataset.index);
    var action = button.dataset.action;
    if (action === 'up') moveSong(index, -1);
    if (action === 'down') moveSong(index, 1);
    if (action === 'play-song') openStage(index);
    if (action === 'edit') openEditor(state.songs[index], index);
    if (action === 'delete') {
      var removed = state.songs.splice(index, 1)[0];
      clearSongAudio(removed.id);
      saveState();
      render();
      showToast('Removed ' + removed.title);
    }
    if (action === 'copy-lyrics' || action === 'copy-chords') {
      var song = state.songs[index];
      var text = action === 'copy-lyrics' ? song.lyrics : song.chords;
      if (!text) { showToast('Nothing to copy yet'); return; }
      try { await navigator.clipboard.writeText(text); showToast(action === 'copy-lyrics' ? 'Lyrics copied' : 'Chord chart copied'); }
      catch (error) { showToast('Clipboard access is unavailable'); }
    }
  });

  document.addEventListener('keydown', function (event) {
    if (!stageMode.hidden) {
      if (event.key === 'Escape') { closeStage(); return; }
      if (event.key === 'ArrowRight' || event.key === ' ' || event.key === 'Enter') { event.preventDefault(); nextStagePage(); return; }
      if (event.key === 'ArrowLeft') { event.preventDefault(); previousStagePage(); return; }
    }
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k' && !authDialog.open) {
      event.preventDefault();
      openEditor(null);
    }
    if (event.key === '/' && !dialog.open && !['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName) && !document.activeElement.isContentEditable) {
      event.preventDefault();
      search.focus();
    }
  });

  render();
  loadSession();
}());
