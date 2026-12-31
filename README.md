# Tabwerk

Opens Game Boy, Game Boy Color and Game Boy Advance files, lists the songs, and writes them as sheet music and guitar tab. Also opens MIDI, MusicXML and Guitar Pro. No games or game music are included.

## Put it on GitHub Pages
Upload every file in this folder to the top level of the repository, then turn on Pages (Settings, Pages, deploy from branch). On the phone, open the page in Chrome or Brave and choose Install or Add to Home screen.

When you change a file, change VERSION in `sw.js` too.

## Files
- `roms.js` finds and decodes songs: Pokemon Gen 1, Pokemon Gen 2, and the GBA MusicPlayer2000 (Sappy) engine
- `gb.js` Game Boy emulator that logs the sound chip, and the .gbs player
- `listen.js` turns that log into notes, tempo and loops
- `score.js` note values, key, bar lines, fingering, MIDI and MusicXML
- `player.js` audio
- `names.js` descriptive song labels for the Pokemon games
- `app.js`, `index.html` the interface

## Third-party parts
- alphaTab 1.10.0, Mozilla Public License 2.0, https://github.com/CoderLine/alphaTab (unmodified)
- Bravura music font and Archivo typeface, SIL Open Font License 1.1

The parsers were written from published descriptions of the formats. No GPL code was copied.
