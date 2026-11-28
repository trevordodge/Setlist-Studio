# Setlist Studio

A live-performance friendly setlist app for keeping song order, lyrics, chord charts, BPM, keys, song structure, and playback audio together. It is best used for organizing a setlist between band members, allowing seamless transitions between songs and information. Users can play along to the song or use it to organize performances. Use it as a guest (saved in your browser) or create an account to keep everything in MongoDB and open it on any device.

## Run locally

You need Node 18+ and a MongoDB database (a free [MongoDB Atlas](https://www.mongodb.com/atlas) cluster works). In Atlas, create a database user and, under **Network Access**, allow your IP address.

```sh
npm install
cp .env.example .env.local      # then fill in MONGODB_URI and SESSION_SECRET
npm run dev
```

Open [http://localhost:4173](http://localhost:4173). Don't use `python3 -m http.server`: it can't run the account API.

| Variable | Purpose |
| --- | --- |
| `MONGODB_URI` | Atlas connection string |
| `SESSION_SECRET` | Random 32+ character string that signs login cookies. Generate one with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` |
| `MONGODB_DB` | Optional database name (default `setlist-studio`) |
| `MAX_AUDIO_MB` | Optional audio upload limit (default 4, which is also Vercel's request-size ceiling) |


## How accounts work

- `users` collection: email (unique), name, scrypt-hashed password.
- `setlists` collection: one document per user holding the set name and every song with all its details.
- `audio.files` / `audio.chunks` (GridFS): audio files, each tied to one user and one song.
- Login uses a signed, HTTP-only cookie that lasts 30 days. Every API call checks that the data belongs to the signed-in user.
- Guests keep working exactly as before. Creating an account moves the current set into it.

## Using the app

- Add songs with the title, key, BPM, length, format, lyrics, and chord chart fields.
- Click a song's title to open **Play set** on that song. **Next page** and **Next song** carry on through the rest of the set.
- Reorder with the up and down controls; edit, remove, search, or copy lyrics and chords.
- **Play set** starts stage mode at song one. Space, Enter, and the arrow keys work hands-free.
- This is the intended use for the app. When playing live or practicing, use **Play set** to play along to the songs with active information.
- In **Edit song**, attach an audio file for stage mode. Signed in, it is stored with your account (up to 4 MB). As a guest, it only lasts for the current session.
- Rename the set by clicking its title. **Print** gives a paper copy and **Reset demo** restores the sample set.
