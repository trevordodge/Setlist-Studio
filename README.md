# Setlist Studio

A small, stage-friendly setlist app for keeping song order, lyrics, chord charts, BPM, keys, and song structure together. It is a static site with no build step or account needed. Changes are saved in the browser's local storage on the device where you edit them.

## Run locally

The Gemini Music Coach needs the local Node server so it can securely call the server-side API. Open a terminal in this folder and run:

```sh
npm run dev
```

Then visit [http://localhost:4173](http://localhost:4173).

If port 4173 is already in use, stop the earlier static server first. `python3 -m http.server` can display the app but cannot run the Gemini endpoint, so Music Coach requests will fail there.

## Deploy a demo on Vercel

For a Git based demo, commit this folder to a Git repository, import that repository into Vercel, and choose **Other** as the framework preset. Leave the build command blank; this plain HTML/CSS/JavaScript site does not need a build step. You can also deploy from this folder with the Vercel CLI:

```sh
npx vercel
```

## Using the app

- Add songs with the title, key, BPM, length, format, lyrics, and chord chart fields.
- Reorder a set with the up and down controls on each song.
- Edit or remove songs, search the list, or copy lyrics and chords.
- Use **Play set** for full-screen stage mode. It starts at song one and keeps the lyric section and its chord section together. **Next page** advances through a song, then becomes **Next song** at the end; Space, Enter, and the arrow keys also work hands-free from a music stand.
- In **Edit song**, choose an audio file to make a playback button appear for that song in stage mode. Audio stays on the device and is available for the current browser session; reattach it after a page reload.
- Open **Music coach** to ask Gemini about time signature, BPM, key, improvisation scales, chord targets, or performance dynamics. On Vercel, add `GEMINI_API_KEY` in the project’s Environment Variables using the same value kept in your local `.env` file. The key is sent only from the server endpoint and never to the browser.
- Rename the set by clicking its title. Use **Print** for a paper copy and **Reset demo** to restore the sample set.
- The sample lyrics are original demo text. Your browser's saved setlist stays on that device and is not synced to Vercel or shared between devices.
# Setlist-Studio
