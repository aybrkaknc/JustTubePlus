<p align="center"><img src="extension/icons/icon-128.png" alt="JustTubePlus" width="96" height="96"></p>
<h1 align="center">JustTubePlus</h1>
<p align="center">A calmer YouTube with the player tools you miss.<br>
English | <a href="README.tr.md">Türkçe</a></p>

## About

JustTubePlus is a browser extension based on [JustTube](https://github.com/TheCatzi/JustTube) by Catzi. It keeps JustTube's minimal look and adds playback controls and player tools.

## Features

**Calm interface**
- Flat, minimal design; hide Shorts, Mixes, AI features, promos and any part of the watch page
- Search-only Home, or open Subscriptions instead of Home
- Search results as a grid and dislike counts
- Ad blocking with uBlock Origin's YouTube rules; ads that get through are muted and dimmed
- Dark mode shades and your own CSS

**Community and comments**
- SponsorBlock: skip, ask about, or only mark sponsors, intros, self-promotion, subscribe reminders and outros (off until you turn it on)
- Comment search with highlighting, filters for timestamped comments, questions, the channel owner and pinned ones; long comments open by themselves
- Show or hide the chapter list

**Playback**
- Block autoplay, keep the next video from starting, one video at a time across tabs
- Starting volume, volume boost, mouse wheel for volume and speed
- Starting speed and quality; separate quality for full screen and playlists
- H.264 at 30 fps for older computers
- Glance: short videos (under 20 minutes by default) open in a window over the page and play at once; pointing at a thumbnail starts a muted preview that carries on, with sound, from the same second when you click. Or choose "Key and click": hold a key (Alt by default) while clicking any video.

**Player tools** (in the player's ⚙ menu)
- Screenshot, A-B loop, flip, lights off, wide player, picture in picture, pop-up window
- Volume boost and picture filters, reverse playlist
- Watch history kept in your browser: watched marks, resume where you left off, Watched and Watch later buttons on thumbnails
- Download with yt-dlp instead of YouTube's Download: MP4 or MP3, quality, Turkish and English subtitles. Windows only; the panel gives you a setup file or PowerShell commands for the helper. Whole playlists too, and clips are saved the same way once the helper is set up. Download only what you have the right to.
- Fonts: your own computer's fonts, size and weight for titles, channel names, views, descriptions and comments, with a mark for Turkish letters
- Block list: muted words, blocked channels and categories, hidden videos, and a Reset recommendations button
- Clips: save up to 3 minutes of a video as MP4, or only its audio. Recorded in your browser, so saving takes as long as the clip. Make sure you may copy what you record.
- Keyboard shortcuts

English and Turkish interface, a first-time setup, and no analytics or tracking.

## Install

1. Download or clone this repository.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and choose the `extension` folder.

Built for Chrome, Edge and Brave. Firefox may work, but the new features are not tested there.

## Development

Translations live in `scripts/i18n.py`. After changing any text, run:

```bash
python scripts/i18n.py
```

No ad blocker catches everything. When ads start getting through, update the rules and reload the extension:

```bash
node scripts/update_adblock.mjs
```

`scripts/package.sh` builds zip files into `dist/`.

## License

JustTubePlus is free software under the GNU General Public License v3.0. See [LICENSE](LICENSE).

It is built on JustTube, © 2026 Catzi, released under the MIT License. Catzi's notice and license text are kept in [LICENSE-JustTube-MIT](LICENSE-JustTube-MIT).

## Acknowledgments

- [JustTube](https://github.com/TheCatzi/JustTube) by Catzi
- [uBlock Origin](https://github.com/gorhill/uBlock) by Raymond Hill and [uAssets](https://github.com/uBlockOrigin/uAssets) (GPL-3.0): ad blocking code and rules
- [Return YouTube Dislike](https://returnyoutubedislike.com/)
- [SponsorBlock](https://sponsor.ajay.app/) segment data (CC BY-NC-SA 4.0), with attribution to its contributors
- [Inter](https://rsms.me/inter/)

Not affiliated with YouTube or Google.
