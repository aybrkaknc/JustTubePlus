# Session summary

Last updated: 2026-12-12. Version 2.2.1. Last commit before this summary: `6269c3c`.

## Done

| Commit | What |
| --- | --- |
| `8ecf806` | Watch history: watched marks, resume where you left off |
| `3b5b756` | Per-part fonts, thumbnail sound and subtitle buttons, icon-only Clip button |
| `8969607` | Downloads, phase 1: yt-dlp through a small helper |
| `40dc77a` | Downloads, phase 2: queue, notifications, download list, thumbnail button |
| `6c1acbb` | Downloads, phase 3: quick clips, fit to 10 MB, whole playlists |
| `34011d7` | Block list (words, channels, categories, hidden videos) and a Reset recommendations button |
| `3503610`, `fe4fb53` | Shorter setting descriptions; previews only for important settings, none animated |
| `16f83fa` | SponsorBlock, comment search and filters, chapter list switch |
| `597d13d` | Clip, Download and Save in the player bar; Share, Thanks and Report beside Like and removable; like ratio bar inside the pill; arrow on Subscribe (Block channel); tidy description with foldable extras |
| `e7ff5e0` | Description extras: compact sliding rows, channel first, Video details folds too |
| `bb7b2a2` | Settings page regrouped; setup wizard rewritten |
| `cf571f6`, `d12a319` | "Complete setup" in the wizard; compact one-page popup |
| `aa1fd4a` | Popup: the Hide parts map fits the menu height |
| `04c2cb6` | Block channel in the bell menu and the Collaborators dialog |
| `8bbbee6` | Release 1.3.0 (Chrome zip on GitHub Releases) |
| `9026bf4` | Subscribe is a rounded square; own More / Less button for the description (top right, slides open and closed as one piece); Like and Dislike without the ratio bar |
| `36f05e3` | Like / Dislike: the chosen side fills the whole pair (green or red), press again to take it back (`vote-fill.js`) |
| `308521f` | Settings as its own card with icon tabs; three separate cards (Settings, menu, Hide parts); fixes for the settings button and the live chat tab |
| 1.4.1 | Cards are a shade off the page so gaps show; the toolbar window uses the same cards |
| 1.6.0 | Glance overhaul: Right / N and Left / B go to the next or previous card (the arrows replace the player's seek while the window is open, not pinned), bar with channel, views and date, Watch later, Block channel, Pin (small draggable window in the corner that stays while you browse), end card (Replay, Next), Ad tag, Tab kept inside the window, watch history recorded from Glance (`JustTubeHistory.record`), starts at `glanceVolume` (default 50) instead of muted. Durations are cached per video (`lengths`) because the hover preview hides the badge, which made a click open the page instead of Glance |
| 1.5.0 | Glance (`glance.js`, `glance-bridge.js`, `glance.css`): short videos (under 20 min by default) open in a window over the page and play at once, in a hidden copy of the watch page that loads at idle (YouTube refuses /embed inside youtube.com); poster and a ring until the first picture; wheel changes volume and Ctrl+wheel speed when that setting is on; Automatic / Key and click / Off; videos that can't play open normally. Also an "Open in full page" button in the toolbar settings card |

## Download card (1.9.0)

`content/tray.js` + `styles/tray.css`: bottom-left card for all downloads (running, waiting, finished, failed), a pill when minimised. It uses `JustTubeDownload.jobs/reveal/retry/connect`; `background.js` takes `reveal` and `retry` by job ID only.

## Video menu (1.9.0)

`menuHideNotInterested`, `menuHideDontRecommend`, `menuHideShare`, `menuHideReport` (default on; Settings > Clean up) mark YouTube's rows with `data-jt-menu-off` in `blocklist.js:syncMenu` (matched by English or Turkish text). With the download button on, YouTube's Download row in a card menu is replaced by ours (`JustTubeDownload.start`, the last chosen format). `replaceFeedback` now only means our Hide / Block also send YouTube's feedback. Not in the setup wizard.

## Page types (1.8.0)

"Add to feed" is in every card menu for subscribed channels and in every "Subscribed" menu (also channel lists). `kit.channelOf` returns the page's channel (`page: true`) for link-less cards on a channel page. Blocked words and channels also apply on channel, topic and hashtag pages; "Hide watched" on Subscriptions, channel, topic and hashtag pages; low-view hiding on topic and hashtag pages. History and playlists are left alone on purpose.

## Feeds (1.7.0)

`shared/feeds.js` (store, `storage.local.feeds`) and `content/feeds.js` (bar, filter, dialog, picker) on `ytd-browse[page-subtype="subscriptions"]`. Cards are hidden with `data-jt-feed-on` (`declutter.css`); after `LOAD_LIMIT` loads with no new match the continuation is hidden behind "Load more". Subscriptions come from `youtubei/v1/browse` `FEchannels`, with page cards and the sidebar as fallback. Not tried signed in.

## Settings page

11 sections in 4 sidebar groups: Pages (Home and feeds, Video page, Appearance), Playback (Player, Ads and sponsors, Watch history, Downloads), Filters (Blocked, Clean up), Other (Shortcuts, Backup and reset). Each section is split into titled cards (`.card` + `.card-title`). A "Setup" card at the top of Backup and reset starts the wizard again.

Full page and panel share one page model (`showTab` in `options.js`): one section at a time (`.is-active`), address `#id` in the full page, a page slides in from the side you moved toward, Previous / Next buttons at the end. A sliding highlight (`.nav-ind`) marks the chosen sidebar item. The cards of a page sit in balanced columns (`balance`, `split`): as many as fit (a column is at least 420 px, content up to 1600 px wide), the split with the smallest height difference that keeps the card order closest; it runs on resize, page change and search. While searching, every section with a match is shown stacked (`.searching`), and a card with no match is hidden. `current()` (scroll position) is used only then.

## Setup wizard (`extension/welcome/`)

- Full page, 9 steps (the Downloads step is skipped off Windows): Welcome, Look, Home, Video page, Player, Ads and sponsors, Downloads and clips, Privacy, All set.
- `welcome.html` was generated from the rows of the settings page (preview drawings removed); the controls save through `ui/controls.js`.
- Packages (`presets.js`): Recommended = the defaults of every setting the wizard asks about; Plain = ad blocking, Shorts / topic filters / AI hidden, extras hidden, SponsorBlock and Clip/Download off, Glance only with a key held; Custom. The Look page asks for the font (Space Grotesk, Inter, YouTube's) and the Player page for Glance (mode, volume); keep new features in `welcome.html`, `help.js` and `MANAGED` in `presets.js`. Choosing a ready package applies it and turns the first page's Next into "Complete setup". A change made by hand turns the package into Custom.
- Right panel (`help.js`): what the setting under the pointer does and what each choice changes.
- `helper.js`: checks the download helper over the `jt:download` port and hands out the setup file.
- Progress is kept in `storage.local` (`wizardStep`, `wizardPack`).

## Popup (`extension/popup/`)

- Six quick switches (Ad blocking, SponsorBlock, Minimal video, Comment tools, Clips and downloads, Hide Shorts), Videos per row, Quality, Speed, a "This video" card, a package picker, Hide parts of YouTube, Settings, the wizard button.
- Three separate cards, each with its own border and corners and a 10 px gap: Settings (left), the menu (338 px), Hide parts of YouTube (right). Card colour is a shade off the page (`--card-bg`, `--backdrop` in `popup.css`) so the gaps show on YouTube's dark page.
- In YouTube's panel (`header-button.js`) the iframe is see-through (its `color-scheme` matches the page) and both side cards can be open. In the toolbar window nothing is see-through (a backdrop shows in the gaps) and the window is at most 800 px wide, so opening one side card closes the other; Settings is 430 px there.
- Settings opens `options.html?panel=1` in an iframe: an icon bar on the left (52 px, opens over the content on hover and closes when you pick a section), one section at a time on the right. Width is 440 to 553 px, from the window width (`header-button.js` sends it, `popup.js` sets `--settings-w`). The wheel stays inside the panel (`overscroll-behavior`, and `popup.js` stops it over the menu).
- Height stays under the browser's 600 px limit (457 px, 501 px with the video card, at most 529 px with the first-open note).
- For "This video" the content script answers `jt:page-info`, `jt:block-channel` and `jt:hide-video` (`content/blocklist.js`).
- The map column uses `zoom: 0.75` so it does not make the menu taller.
- After an extension update, tabs that were already open run the old script; the ⚙ button then shows a "reload" box instead of doing nothing (`header-button.js`).

## Watch page buttons

- `content/actions.js`: the Share / Thanks / Report buttons press the real button, or open the ⋮ menu without showing it (`html[data-jt-silent]`) and click its row. Save moves into the player bar; YouTube's own Save button is put, unseen, under ours for the click.
- `content/fold.js` and `styles/description.css`: description extras are shown, folded (default) or hidden.
- `kit.js`: `placeInBar` and `placeOverVideo`; panels open inside the player and events such as `keydown` do not reach it.
- SponsorBlock only asks `sponsor.ajay.app/api/skipSegments/<4 characters>` (`background.js`); the video ID never leaves.

## How downloads are built

- `extension/helper/host.ps1`: the native messaging helper `com.justtubeplus.helper` (Windows PowerShell 5.1). Commands: `check`, `setup`, `download`, `reveal`.
- `extension/helper/setup.ps1`: installs the helper. Installs only the missing tools (yt-dlp, ffmpeg, deno) with winget.
- `extension/background.js`: the download queue (two at a time), notifications, the setup file and command.
- `extension/content/download.js`: the Download button and panel, "Download all", hiding YouTube's own download items.
- `extension/content/clip.js`: with the helper ready, a clip is downloaded by yt-dlp; otherwise the old MediaRecorder recording runs.

`$HelperVersion` in `host.ps1` must equal `HELPER_VERSION` in `download.js` and `welcome/helper.js` (3 now).

## Development notes

- UI text is written in English; the Turkish is in `scripts/i18n.py`. After new text run `PYTHONIOENCODING=utf-8 python scripts/i18n.py`; it lists missing translations. If one English text means two things (for example "Start", "More"), write a different text for each: the first translation in the dictionary wins.
- Check: `node check.js <extension folder>` (manifest, locale files, settings schema agree).
- PowerShell unwraps a one-item array. In the helper, use `@(...)` when joining arrays.
- On in-page navigation the URL changes before the player does. Ask the player for the video ID (`justtube:ask-video`).
- The thumbnail button bar has `pointer-events: none`; clicks are matched by position so the preview does not stop.
- When editing files with Python, mind `\n` and `\b` inside strings: write a double backslash, or use the Edit tool.
- Testing: headless Edge with a temporary profile and `--load-extension`, driven over CDP. Real YouTube videos play in headless Edge; signing in is not possible.

## Not tested

- Real Firefox.
- Signed in: blocking and unsubscribing a channel, the Subscribe arrow when subscribed, the filled Save icon, the Thanks button, the Pinned comment filter, the underline of the comment box while typing.
- SponsorBlock end to end on a real sponsored video (edge cases of the skip notice).
- The real toolbar popup and the ⚙ panel on YouTube with the three cards (tried as a page on localhost with a fake `chrome` API; the browser tool cannot take screenshots while the panel is open). Light theme cards.
- Like / Dislike fill with a real vote (tried by changing `aria-pressed`); the thumb wobble.
- The Download button on a live stream; the wheel staying inside the panel.
- The wizard installing the download helper for real.
- How the notification looks and showing the file when it is clicked.
- A playlist with a video that cannot be downloaded.
- The old MediaRecorder clip recording after phase 3.
- Setup by pasting the long "With commands" command.
- Thumbnail previews on a channel page.
- The wizard layout in a narrow window.

## Known small issues

- The "Clip button" row in the settings still says "up to 3 minutes". That is not true while the helper is installed.
- The "How this content was made" part of a description was not checked on a video with an AI notice.
- The "Hide live chat" row left the settings page; the setting itself is still in the schema.

## Glance (1.9.1)

"Not available" from the player only opens the page if it lasts 8 s (the ad blocker reloads the player and it plays a few seconds later). Muting happens only if nothing plays for 6 s.

## Playlist window (1.10.0)

`content/playlist-data.js` + `content/playlists.js` + `styles/playlists.css`, on `/feed/playlists`, channel pages and `/results`; setting `playlistGlance`. Videos play in Glance (`JustTubeGlance.open(info, source, name, back)`) with the list beside the picture and "Back to list". `content/glance-comments.js` reads the first ten comments once a video plays and posts yours. Date sorting is saved on the list by YouTube (manual order is kept).

Not tested live: posting a comment, unliking from Liked videos, moving to another list, real downloads. In scripted tests a click inside the window was sometimes lost until the mouse left the panel; cause unknown.

## Channel pages (1.12.0)

`content/channel-header.js` + `styles/channel.css` (setting `channelLayout`); tabs are named by address in `content/channel-page.js` (`data-jt-tab`) and hidden by `channelHide*` settings.

Header numbers come from `/about` (`aboutChannelViewModel`); "Channel info" opens YouTube's own window (1.13.0).

Header redesign (1.13.0): spacing 8/12/16/24/32px on one content column, controls 36px, heading-style tabs with a red underline and light (`styles/channel.css`); "Half watched" replaces the "Oldest" sort chip.

Channel search (1.14.0): `syncField` / `syncSearch` in `content/channel-header.js`; YouTube's own renderers are re-laid out in `styles/channel.css`.
Theme (1.15.0): setting `theme` (system/light/dark); `content/content.js` `wantDark`; extension pages via `shared/theme.js`; dark shade in `ui/ui.css`.
Own boxes (1.16.0): number box (`numberBox`) and themed select list in `ui/controls.js` + `ui/ui.css`; in-page checkboxes in `download.css` and `blocklist.css`.
Subscriptions tools (1.17.0): `content/subs-view.js` + `styles/subs.css`, setting `subscriptionTools`; only marks YouTube's cards (CSS order, hidden, day heading). Unread = videos appearing above known ones, kept in storage.local `subsUnread`.

## Watch later page (2.4.0)

`content/watch-later.js` + `styles/watch-later.css`, setting `watchLaterTools`: totals, search and "Clear watched" (in the playlist window), "Manage", one click removal with Undo, Glance with the list beside it. "Clear watched" now removes (after a question) instead of selecting. `content/playlist-empty.js`: "Remove all" there and in the playlist window; asks, waits 10 s with Undo, then sends; not in Liked videos. Not tested: a removal YouTube accepts from this page, drag to reorder with `content-visibility` on the cards.

## Liked videos page (2.5.0)

`content/watch-later.js` now runs on `list=WL` and `list=LL`, same header and row. LL has "Remove all likes" (`playlist-empty.js`, one `like/removelike` per video, with a counter; never run live) and no thumbnail removal. Its cards are `yt-lockup-view-model`. "Clear watched" (not tried live) would remove likes.
