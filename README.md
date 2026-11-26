# Setlist Studio

A small, stage-friendly setlist app for keeping song order, lyrics, chord charts, BPM, keys, and song structure together. It is a static site with no build step or account needed. Changes are saved in the browser's local storage on the device where you edit them.

## Run locally

Open `index.html` in a browser. For a local web server, open a terminal in this folder and run:

```sh
python3 -m http.server 4173
```

Then visit [http://localhost:4173](http://localhost:4173).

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
- Rename the set by clicking its title. Use **Print** for a paper copy and **Reset demo** to restore the sample set.
- The sample lyrics are original demo text. Your browser's saved setlist stays on that device and is not synced to Vercel or shared between devices.
# Setlist-Studio
