'use strict';

const { ObjectId } = require('mongodb');
const { getDb, getBucket } = require('./db');
const auth = require('./auth');

const MAX_AUDIO_BYTES = (Number(process.env.MAX_AUDIO_MB) || 4) * 1024 * 1024; // Vercel caps request bodies at ~4.5 MB
const MAX_JSON_BYTES = 2 * 1024 * 1024;
const MAX_SONGS = 200;
const ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function send(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

// ---------- request bodies ----------
// On Vercel, req.body may already be parsed; locally we read the stream ourselves.

function platformBody(req) {
  try { return req.body; } catch (error) { throw httpError(400, 'Request body could not be read.'); }
}

function readStream(req, limit) {
  return new Promise((resolve, reject) => {
    if (req.readableEnded) return reject(httpError(400, 'Request body was already consumed.'));
    const chunks = [];
    let size = 0;
    let tooBig = false;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) { tooBig = true; chunks.length = 0; } else if (!tooBig) chunks.push(chunk);
    });
    req.on('end', () => (tooBig ? reject(httpError(413, 'That file is too large.')) : resolve(Buffer.concat(chunks))));
    req.on('error', reject);
  });
}

async function rawBody(req, limit) {
  const parsed = platformBody(req);
  if (Buffer.isBuffer(parsed)) {
    if (parsed.length > limit) throw httpError(413, 'That file is too large.');
    return parsed;
  }
  if (typeof parsed === 'string') return Buffer.from(parsed);
  if (parsed && typeof parsed === 'object') return Buffer.from(JSON.stringify(parsed));
  return readStream(req, limit);
}

async function readJson(req) {
  const parsed = platformBody(req);
  if (parsed && typeof parsed === 'object' && !Buffer.isBuffer(parsed)) return parsed;
  const raw = await rawBody(req, MAX_JSON_BYTES);
  if (!raw.length) return {};
  try { return JSON.parse(raw.toString('utf8')); } catch (error) { throw httpError(400, 'Request body must be valid JSON.'); }
}

// ---------- cleaning and shaping data ----------

function text(value, max) {
  return String(value == null ? '' : value).trim().slice(0, max);
}

function number(value, min, max) {
  const n = Number(value);
  return Number.isFinite(n) && n >= min && n <= max ? n : '';
}

function cleanEmail(value) {
  const email = text(value, 200).toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : '';
}

function cleanSongs(raw, audioById) {
  const seen = new Set();
  const songs = [];
  (Array.isArray(raw) ? raw : []).slice(0, MAX_SONGS).forEach((item, index) => {
    const s = item && typeof item === 'object' ? item : {};
    const title = text(s.title, 80);
    if (!title) return;
    let id = ID_PATTERN.test(String(s.id)) ? String(s.id) : 'song-' + Date.now() + '-' + index;
    if (seen.has(id)) id = 'song-' + Date.now() + '-' + index;
    seen.add(id);
    const song = {
      id,
      title,
      key: text(s.key, 12),
      bpm: number(s.bpm, 30, 300),
      duration: number(s.duration, 1, 30),
      format: text(s.format, 120),
      lyrics: text(s.lyrics, 20000),
      chords: text(s.chords, 10000)
    };
    // Audio is only ever changed through the /api/audio routes, never by the setlist payload.
    if (audioById[id]) song.audio = audioById[id];
    songs.push(song);
  });
  return songs;
}

function publicUser(user) {
  return { id: String(user._id), name: user.name, email: user.email };
}

function publicSetlist(setlist) {
  return {
    name: setlist.name,
    songs: (setlist.songs || []).map((song) => ({
      id: song.id,
      title: song.title,
      key: song.key,
      bpm: song.bpm,
      duration: song.duration,
      format: song.format,
      lyrics: song.lyrics,
      chords: song.chords,
      audioName: song.audio ? song.audio.name : '',
      audioVersion: song.audio ? song.audio.fileId : ''
    }))
  };
}

async function requireUser(req) {
  const uid = auth.getUserId(req);
  if (!uid) throw httpError(401, 'Sign in to continue.');
  return { db: await getDb(), userId: new ObjectId(uid) };
}

function removeFile(bucket, fileId) {
  return bucket.delete(new ObjectId(fileId)).catch(() => {});
}

// ---------- account routes ----------

async function register(req, res) {
  const body = await readJson(req);
  const email = cleanEmail(body.email);
  const password = String(body.password || '');
  if (!email) throw httpError(400, 'Enter a valid email address.');
  if (password.length < 8) throw httpError(400, 'Use a password with at least 8 characters.');
  if (password.length > 200) throw httpError(400, 'That password is too long.');
  const name = text(body.name, 60) || email.split('@')[0];
  const db = await getDb();
  const now = new Date();
  let userId;
  try {
    const result = await db.collection('users').insertOne({ email, name, passwordHash: await auth.hashPassword(password), createdAt: now });
    userId = result.insertedId;
  } catch (error) {
    if (error && error.code === 11000) throw httpError(409, 'An account with that email already exists. Try signing in.');
    throw error;
  }
  const incoming = body.setlist && typeof body.setlist === 'object' ? body.setlist : {};
  const setlist = { userId, name: text(incoming.name, 80) || 'My set', songs: cleanSongs(incoming.songs, {}), createdAt: now, updatedAt: now };
  await db.collection('setlists').insertOne(setlist);
  res.setHeader('Set-Cookie', auth.sessionCookie(req, userId));
  send(res, 201, { user: publicUser({ _id: userId, name, email }), setlist: publicSetlist(setlist) });
}

async function login(req, res) {
  const body = await readJson(req);
  const email = cleanEmail(body.email);
  const password = String(body.password || '');
  const db = await getDb();
  const user = email ? await db.collection('users').findOne({ email }) : null;
  if (!user || !(await auth.verifyPassword(password, user.passwordHash))) throw httpError(401, 'Incorrect email or password.');
  const setlist = await db.collection('setlists').findOne({ userId: user._id });
  res.setHeader('Set-Cookie', auth.sessionCookie(req, user._id));
  send(res, 200, { user: publicUser(user), setlist: setlist ? publicSetlist(setlist) : null });
}

async function logout(req, res) {
  res.setHeader('Set-Cookie', auth.clearCookie(req));
  send(res, 200, { ok: true });
}

async function me(req, res) {
  const uid = auth.getUserId(req);
  if (!uid) return send(res, 200, { user: null });
  const db = await getDb();
  const user = await db.collection('users').findOne({ _id: new ObjectId(uid) });
  if (!user) {
    res.setHeader('Set-Cookie', auth.clearCookie(req));
    return send(res, 200, { user: null });
  }
  const setlist = await db.collection('setlists').findOne({ userId: user._id });
  send(res, 200, { user: publicUser(user), setlist: setlist ? publicSetlist(setlist) : null });
}

// ---------- setlist route ----------

async function getSetlist(req, res) {
  const { db, userId } = await requireUser(req);
  const setlist = await db.collection('setlists').findOne({ userId });
  send(res, 200, { setlist: setlist ? publicSetlist(setlist) : null });
}

async function saveSetlist(req, res) {
  const { db, userId } = await requireUser(req);
  const body = await readJson(req);
  const setlists = db.collection('setlists');
  const existing = await setlists.findOne({ userId });
  const audioById = {};
  ((existing && existing.songs) || []).forEach((song) => { if (song.audio) audioById[song.id] = song.audio; });
  const songs = cleanSongs(body.songs, audioById);
  const kept = new Set(songs.map((song) => song.id));
  const orphaned = Object.keys(audioById).filter((id) => !kept.has(id)).map((id) => audioById[id]);
  const now = new Date();
  await setlists.updateOne(
    { userId },
    { $set: { name: text(body.name, 80) || 'Untitled set', songs, updatedAt: now }, $setOnInsert: { createdAt: now } },
    { upsert: true }
  );
  const bucket = getBucket(db);
  await Promise.all(orphaned.map((audio) => removeFile(bucket, audio.fileId)));
  send(res, 200, { ok: true });
}

// ---------- audio routes ----------

async function findAudio(db, userId, songId) {
  const doc = await db.collection('setlists').findOne(
    { userId, 'songs.id': songId },
    { projection: { songs: { $elemMatch: { id: songId } } } }
  );
  return doc && doc.songs && doc.songs[0] ? doc.songs[0].audio || null : null;
}

async function putAudio(req, res, songId) {
  const { db, userId } = await requireUser(req);
  const type = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
  if (!/^audio\//.test(type)) throw httpError(415, 'Choose an audio file (MP3, WAV, M4A, or similar).');
  const data = await rawBody(req, MAX_AUDIO_BYTES);
  if (!data.length) throw httpError(400, 'That file is empty.');
  let name = '';
  try { name = decodeURIComponent(String(req.headers['x-filename'] || '')); } catch (error) { name = ''; }
  name = text(name, 120) || 'audio';

  const setlists = db.collection('setlists');
  const songExists = await setlists.findOne({ userId, 'songs.id': songId }, { projection: { _id: 1 } });
  if (!songExists) throw httpError(404, 'Save the song before attaching audio.');
  const previous = await findAudio(db, userId, songId);

  const bucket = getBucket(db);
  const upload = bucket.openUploadStream(name, { metadata: { userId: String(userId), songId, contentType: type } });
  await new Promise((resolve, reject) => {
    upload.once('error', reject);
    upload.once('finish', resolve);
    upload.end(data);
  });
  const audio = { fileId: String(upload.id), name, type, size: data.length };
  const result = await setlists.updateOne({ userId, 'songs.id': songId }, { $set: { 'songs.$.audio': audio } });
  if (!result.matchedCount) {
    await removeFile(bucket, audio.fileId);
    throw httpError(404, 'Save the song before attaching audio.');
  }
  if (previous) await removeFile(bucket, previous.fileId);
  send(res, 200, { audio: { name, size: data.length, version: audio.fileId } });
}

async function getAudio(req, res, songId) {
  const { db, userId } = await requireUser(req);
  const audio = await findAudio(db, userId, songId);
  if (!audio) throw httpError(404, 'No audio is attached to this song.');
  const size = audio.size;
  let start = 0;
  let end = size - 1;
  let status = 200;
  const range = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range || ''));
  if (range && (range[1] || range[2])) {
    if (range[1] === '') {
      start = Math.max(0, size - Number(range[2]));
    } else {
      start = Number(range[1]);
      if (range[2]) end = Math.min(Number(range[2]), size - 1);
    }
    if (start > end || start >= size) {
      res.statusCode = 416;
      res.setHeader('Content-Range', 'bytes */' + size);
      return res.end();
    }
    status = 206;
  }
  const headers = {
    'Content-Type': audio.type,
    'Content-Length': end - start + 1,
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'private, max-age=86400',
    'X-Content-Type-Options': 'nosniff'
  };
  if (status === 206) headers['Content-Range'] = 'bytes ' + start + '-' + end + '/' + size;
  res.writeHead(status, headers);
  const stream = getBucket(db).openDownloadStream(new ObjectId(audio.fileId), { start, end: end + 1 });
  stream.on('error', () => res.destroy());
  stream.pipe(res);
}

async function deleteAudio(req, res, songId) {
  const { db, userId } = await requireUser(req);
  const previous = await findAudio(db, userId, songId);
  if (previous) {
    await db.collection('setlists').updateOne({ userId, 'songs.id': songId }, { $unset: { 'songs.$.audio': '' } });
    await removeFile(getBucket(db), previous.fileId);
  }
  send(res, 200, { ok: true });
}

// ---------- dispatcher ----------

module.exports = async function handler(req, res) {
  try {
    const url = new URL(req.url, 'http://localhost');
    const parts = url.pathname.split('/').filter(Boolean).slice(1).map(decodeURIComponent); // drop "api"
    const route = parts[0] || '';
    const method = req.method;

    if (route === 'me') return method === 'GET' ? await me(req, res) : send(res, 405, { error: 'Use GET.' });
    if (route === 'register') return method === 'POST' ? await register(req, res) : send(res, 405, { error: 'Use POST.' });
    if (route === 'login') return method === 'POST' ? await login(req, res) : send(res, 405, { error: 'Use POST.' });
    if (route === 'logout') return method === 'POST' ? await logout(req, res) : send(res, 405, { error: 'Use POST.' });
    if (route === 'setlist') {
      if (method === 'GET') return await getSetlist(req, res);
      if (method === 'PUT') return await saveSetlist(req, res);
      return send(res, 405, { error: 'Use GET or PUT.' });
    }
    if (route === 'audio' && parts[1]) {
      if (!ID_PATTERN.test(parts[1])) throw httpError(400, 'Invalid song id.');
      if (method === 'GET') return await getAudio(req, res, parts[1]);
      if (method === 'PUT') return await putAudio(req, res, parts[1]);
      if (method === 'DELETE') return await deleteAudio(req, res, parts[1]);
      return send(res, 405, { error: 'Use GET, PUT, or DELETE.' });
    }
    throw httpError(404, 'Not found.');
  } catch (error) {
    if (error && error.status) return send(res, error.status, { error: error.message });
    console.error(error);
    if (error && /^Mongo/.test(error.name || '')) {
      return send(res, 503, { error: 'The database is unavailable. Check MONGODB_URI, and that your IP is allowed under Network Access in MongoDB Atlas.' });
    }
    return send(res, 500, { error: 'Something went wrong on the server.' });
  }
};
