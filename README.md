# Tabwerk

Opens Game Boy, Game Boy Color and Game Boy Advance files, lists the songs, and writes them as sheet music and guitar tab. Also opens MIDI, MusicXML and Guitar Pro. No games or game music are included.

## Put it on GitHub Pages
Upload every file in this folder to the top level of the repository, then turn on Pages (Settings, Pages, deploy from branch). On the phone, open the page in Chrome or Brave and choose Install or Add to Home screen.

When you change a file, change VERSION in `sw.js` too.

## Files
- `roms.js` finds and decodes songs: Pokemon Gen 1, Pokemon Gen 2, and the GBA MusicPlayer2000 (Sappy) engine
- `gb.js` Game Boy emulator that logs the sound chip, and the .gbs player
- `listen.js` turns that log into notes, tempo and loops
- `score.js` note values, key, bar lines, fingering (with the Optimize pass), the one-guitar arranger, MIDI and MusicXML
- `player.js` audio, made in `player-worker.js` on its own thread so drawing the score cannot interrupt it
- `names.js` descriptive song labels for the Pokemon games
- `titles.js` song titles for GBA games, by song number
- `games.js` game names, so a file is recognised by its code or checksum
- `lookup.js` searches public GitHub projects for song titles
- `app.js`, `index.html` the interface

## Third-party parts
- alphaTab 1.10.0, Mozilla Public License 2.0, https://github.com/CoderLine/alphaTab (unmodified)
- Bravura music font and Archivo typeface, SIL Open Font License 1.1

- Game names from the No-Intro lists in libretro-database
- GBA song titles from the playlists of VGMusicStudio and agbplay (LGPL-3.0), and from labels in the pret, zeldaret, SAT-R, metroidret, FireEmblemUniverse and katam disassembly projects

The parsers were written from published descriptions of the formats. No GPL code was copied.
