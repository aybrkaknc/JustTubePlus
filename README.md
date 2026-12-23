<a id="readme-top"></a>

[![Stargazers][stars-shield]][stars-url]
[![Forks][forks-shield]][forks-url]
[![Issues][issues-shield]][issues-url]
[![GPL-3.0 License][license-shield]][license-url]

<br />
<div align="center">
  <a href="https://github.com/aybrkaknc/JustTubePlus">
    <img src="extension/icons/icon-128.png" alt="Logo" width="96" height="96">
  </a>

  <h3 align="center">JustTubePlus</h3>

  <p align="center">
    A calmer YouTube with the player tools you miss.
    <br />
    English | <a href="README.tr.md">Türkçe</a>
    <br />
    <br />
    <a href="https://github.com/aybrkaknc/JustTubePlus/issues/new">Report Bug</a>
    &middot;
    <a href="https://github.com/aybrkaknc/JustTubePlus/issues/new">Request Feature</a>
  </p>
</div>

<details>
  <summary>Table of Contents</summary>
  <ol>
    <li>
      <a href="#about-the-project">About The Project</a>
      <ul>
        <li><a href="#features">Features</a></li>
        <li><a href="#built-with">Built With</a></li>
      </ul>
    </li>
    <li>
      <a href="#getting-started">Getting Started</a>
      <ul>
        <li><a href="#prerequisites">Prerequisites</a></li>
        <li><a href="#installation">Installation</a></li>
      </ul>
    </li>
    <li><a href="#usage">Usage</a></li>
    <li><a href="#roadmap">Roadmap</a></li>
    <li><a href="#contributing">Contributing</a></li>
    <li><a href="#license">License</a></li>
    <li><a href="#contact">Contact</a></li>
    <li><a href="#acknowledgments">Acknowledgments</a></li>
  </ol>
</details>

## About The Project

[![JustTubePlus Screen Shot][product-screenshot]](https://github.com/aybrkaknc/JustTubePlus)

JustTubePlus is a browser extension based on [JustTube](https://github.com/TheCatzi/JustTube) by Catzi. It keeps JustTube's minimal look and adds playback controls and player tools.

English and Turkish interface, a first-time setup, and no analytics or tracking.

### Features

**Calm interface**
- Flat, minimal design; hide Shorts, Mixes, AI features, promos, memberships and watched videos
- Search-only Home, or open Subscriptions instead of Home
- Search results as a grid and dislike counts
- Ad blocking with uBlock Origin's YouTube rules; ads that get through are muted and dimmed
- Theme (system, light or dark, apart from Windows), dark mode shades and your own CSS
- A video's ⋮ menu without Not interested, Don't recommend channel, Share and Report (each a setting)

**Feeds**
- Your own feeds at the top of Subscriptions, like Reddit's custom feeds: each is a set of channels and shows only their videos, Shorts and posts
- Subscriptions tools: a Filter menu (newest, oldest, most viewed, shortest, channel name; only unwatched, only unread, short videos, hide Shorts), a compact one-video-a-line view with day headings and Mark all as watched, a line of your channels' pictures with unread counts that go down only as you watch, a searchable list of all of them, and Open all to play a channel's unread videos in Glance. Channel line, unread counts, default view and sort, and Shorts have their own settings. Sorting and filtering apply to the videos loaded so far.
- Drag chips to reorder, a dot marks new videos, and add channels from the edit dialog, any video's menu or a "Subscribed" menu (channel page, video page, channel list)

**Community and comments**
- SponsorBlock: skip, ask about, or only mark sponsors, intros, self-promotion, subscribe reminders and outros (off until you turn it on)
- Comment search with highlighting, filters for timestamped comments, questions, the channel owner and pinned ones; long comments open by themselves
- Show or hide the chapter list

**Playback**
- Block autoplay, keep the next video from starting, one video at a time across tabs
- Starting volume, volume boost, mouse wheel for volume and speed
- Starting speed and quality; separate quality for full screen and playlists
- H.264 at 30 fps for older computers
- Glance: short videos (under 20 minutes by default) open in a window over the page and play at once; pointing at a thumbnail starts a muted preview that carries on, with sound, from the same second when you click. Or choose "Key and click": hold a key (Alt by default) while clicking any video. It starts at a volume you set (50% by default). Inside the window, go to the next or previous video with the arrow keys (or N and B), add it to Watch later, block its channel, or pin it to a corner (P) and keep watching while you browse. When the video ends you get Replay and the next video, and what you watch is saved to your watch history. Once a video plays, its first ten comments are ready behind "Show comments", or in the Comments tab when a list is beside the video, and you can write one there. A video, like or comment clicked in the bell's menu opens here too, the comment first and highlighted. A video opened from a playlist has "Back to list".
- Channel pages: a short header with subscribers, videos, views and join year (description and links under "Channel info" in the Subscribe menu), Hide watched, Half watched and Play all above Videos and Live, and the Home, Posts, Store and Shorts tabs left off (each a setting; without Home, channels open on Videos).
- Channel search: a field in the tab bar; results show playlists first, then videos in a grid, with the word marked, All / Videos / Lists, Hide watched, Half watched and Play all.
- Playlist window: on the Playlists page, on channel pages and in search results, a list opens in a grid over the page (clicking its thumbnail opens it too), with watched videos marked. Watch its videos in the same window with the list beside the picture, search, remove or move several at once (Shift+click picks a range, Clear watched removes the watched ones and Remove all every one, after asking), drag to reorder, sort by date added, rename, change who can see it, and download.
- Watch later page: total length and watched count, search, Clear watched, Remove all (Undo for 10 seconds), Manage, one click removal with Undo, and a Glance with the list beside the video. The Liked videos page has the same, with Remove all likes and without one click removal.
- Subscribed channels page: a compact grid, a ✕ on each channel to leave it (Undo for a few seconds), and "Unsubscribe from all" after a question. A "Recently subscribed" order, from the dates the extension has seen since it started keeping them.
- Frame and sidebar: the top bar and sidebar are one frame around the page, with no divider lines; pointing at the icon bar widens it over the page (can be turned off).

**Player tools** (in the player's gear menu)
- Screenshot, A-B loop, flip, lights off, wide player, picture in picture, pop-up window
- Volume boost and picture filters, reverse playlist
- Watch history kept in your browser: watched marks, resume where you left off, Watched and Watch later buttons on thumbnails (watched videos do not preview)
- Download with yt-dlp instead of YouTube's Download: MP4 or MP3, quality, Turkish and English subtitles. Windows only; the panel gives you a setup file or PowerShell commands for the helper. The panel shows progress, speed and time left. Whole playlists too, and clips are saved the same way once the helper is set up. Download only what you have the right to.
- Fonts: your own computer's fonts, size and weight for titles, channel names, views, descriptions and comments, with a mark for Turkish letters
- Block list: muted words, blocked channels and categories, hidden videos, and a Reset recommendations button
- Clips: save up to 3 minutes of a video as MP4, or only its audio. Recorded in your browser, so saving takes as long as the clip. Make sure you may copy what you record.
- Keyboard shortcuts

<p align="right">(<a href="#readme-top">back to top</a>)</p>

### Built With

* [![JavaScript][JavaScript.com]][JavaScript-url]
* [![Python][Python.org]][Python-url]
* [![Node.js][Node.js]][Node-url]

<p align="right">(<a href="#readme-top">back to top</a>)</p>

## Getting Started

To get a local copy up and running follow these steps.

### Prerequisites

* A Chromium browser: Chrome, Edge or Brave. Firefox may work, but the new features are not tested there.
* Python, only to rebuild translations
* Node.js, only to update the ad blocking rules

### Installation

1. Download the Chrome zip from the [latest release](https://github.com/aybrkaknc/JustTubePlus/releases/latest) and unzip it, or clone the repo
   ```sh
   git clone https://github.com/aybrkaknc/JustTubePlus.git
   ```
2. Open `chrome://extensions` and turn on **Developer mode**
3. Click **Load unpacked** and choose the unzipped folder, or `extension` in the clone

<p align="right">(<a href="#readme-top">back to top</a>)</p>

## Usage

Translations live in `scripts/i18n.py`. After changing any text, run:

```sh
python scripts/i18n.py
```

No ad blocker catches everything. When ads start getting through, update the rules and reload the extension:

```sh
node scripts/update_adblock.mjs
```

`scripts/package.sh` builds zip files into `dist/`.

<p align="right">(<a href="#readme-top">back to top</a>)</p>

## Roadmap

See the [open issues](https://github.com/aybrkaknc/JustTubePlus/issues) for a list of proposed features (and known issues).

<p align="right">(<a href="#readme-top">back to top</a>)</p>

## Contributing

Contributions are what make the open source community such an amazing place to learn, inspire, and create. Any contributions you make are **greatly appreciated**.

If you have a suggestion that would make this better, please fork the repo and create a pull request. You can also simply open an issue with the tag "enhancement".

1. Fork the Project
2. Create your Feature Branch (`git checkout -b feature/AmazingFeature`)
3. Commit your Changes (`git commit -m 'Add some AmazingFeature'`)
4. Push to the Branch (`git push origin feature/AmazingFeature`)
5. Open a Pull Request

<p align="right">(<a href="#readme-top">back to top</a>)</p>

## License

JustTubePlus is free software under the GNU General Public License v3.0. See [LICENSE](LICENSE).

It is built on JustTube, © 2026 Catzi, released under the MIT License. Catzi's notice and license text are kept in [LICENSE-JustTube-MIT](LICENSE-JustTube-MIT).

<p align="right">(<a href="#readme-top">back to top</a>)</p>

## Contact

Project Link: [https://github.com/aybrkaknc/JustTubePlus](https://github.com/aybrkaknc/JustTubePlus)

<p align="right">(<a href="#readme-top">back to top</a>)</p>

## Acknowledgments

* [JustTube](https://github.com/TheCatzi/JustTube) by Catzi
* [uBlock Origin](https://github.com/gorhill/uBlock) by Raymond Hill and [uAssets](https://github.com/uBlockOrigin/uAssets) (GPL-3.0): ad blocking code and rules
* [Return YouTube Dislike](https://returnyoutubedislike.com/)
* [SponsorBlock](https://sponsor.ajay.app/) segment data (CC BY-NC-SA 4.0), with attribution to its contributors
* [Inter](https://rsms.me/inter/), [Bricolage Grotesque](https://github.com/ateliertriay/bricolage) and [Space Grotesk](https://github.com/floriankarsten/space-grotesk) (OFL-1.1): fonts

Not affiliated with YouTube or Google.

<p align="right">(<a href="#readme-top">back to top</a>)</p>

[forks-shield]: https://img.shields.io/github/forks/aybrkaknc/JustTubePlus.svg?style=for-the-badge
[forks-url]: https://github.com/aybrkaknc/JustTubePlus/network/members
[stars-shield]: https://img.shields.io/github/stars/aybrkaknc/JustTubePlus.svg?style=for-the-badge
[stars-url]: https://github.com/aybrkaknc/JustTubePlus/stargazers
[issues-shield]: https://img.shields.io/github/issues/aybrkaknc/JustTubePlus.svg?style=for-the-badge
[issues-url]: https://github.com/aybrkaknc/JustTubePlus/issues
[license-shield]: https://img.shields.io/github/license/aybrkaknc/JustTubePlus.svg?style=for-the-badge
[license-url]: https://github.com/aybrkaknc/JustTubePlus/blob/main/LICENSE
[product-screenshot]: images/video-player.png
[JavaScript.com]: https://img.shields.io/badge/JavaScript-323330?style=for-the-badge&logo=javascript&logoColor=F7DF1E
[JavaScript-url]: https://developer.mozilla.org/docs/Web/JavaScript
[Python.org]: https://img.shields.io/badge/Python-3776AB?style=for-the-badge&logo=python&logoColor=white
[Python-url]: https://www.python.org/
[Node.js]: https://img.shields.io/badge/Node.js-339933?style=for-the-badge&logo=nodedotjs&logoColor=white
[Node-url]: https://nodejs.org/
