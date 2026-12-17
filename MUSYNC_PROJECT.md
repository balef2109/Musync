# Musync — Project Documentation

> **Project status:** Early testing with a small group  
> **Last documented:** December 16, 2026  
> **Local project path:** `~/Projects/musync`

Musync is a personal music-library web app intended to provide a clean, modern listening experience for MP3 files stored on a Synology NAS. The product direction is a familiar, Google Music–style interface: browse a personal collection, find music quickly, play tracks, organize playlists, and access the library locally and remotely.

This document records the product direction, technical decisions, development environment, work completed, known issues, and a practical continuation plan. It distinguishes confirmed setup work from features that are goals or still need verification.

---

## 1. Product vision

Build a polished, responsive web-based music player for a personal MP3 collection, with the NAS acting as the long-term music storage location.

### Product principles

- **Personal library first:** Musync is designed around music files the user owns and stores, rather than a streaming-service catalogue.
- **Simple and familiar:** Prioritize a clear library, obvious playback controls, and straightforward navigation.
- **Fast discovery:** Search, browse, shuffle, and favorites should make a large collection easy to use.
- **User-controlled organization:** Users should be able to create and manage playlists without changing the underlying files.
- **Works across locations:** The longer-term goal is to use the same library at home and while away from home.
- **Room to grow:** Keep the architecture open to additional import sources and metadata improvements, without allowing future features to complicate the core player.

## 2. Planned user experience and features

The following is the intended product scope. Items are not necessarily implemented yet; check the status table in Section 5.

### Music library

- Read MP3 files from a configured music folder or NAS-backed library.
- Support a collection stored in one folder as well as music organized into subfolders.
- Display available track metadata, such as title, artist, album, and duration.
- Display album artwork when embedded artwork or a suitable image file is available.
- Provide useful empty, loading, and error states when the library cannot be read.

### Playback

- Play and pause tracks.
- Skip to the previous or next track.
- Seek within a track and show playback progress.
- Display the current track and its artwork.
- Support shuffle.
- Keep playback controls accessible while browsing the library.

### Organization

- Create playlists.
- Add tracks to playlists.
- Remove tracks from playlists.
- Browse and play a playlist.
- Mark tracks as favorites and view the favorites collection.
- Remove or hide tracks from the app's library view where appropriate, without accidentally deleting source files.

### Discovery and navigation

- Search the music collection.
- Browse the library and playlists.
- Provide a clear navigation sidebar rather than relying on a crowded single-page layout.
- Make the interface responsive for desktop and smaller screens.

### Longer-term capabilities

- Connect the library to the Synology NAS.
- Support access from outside the home network using a secure remote-access arrangement.
- Explore YouTube-based importing or ripping as a separate future feature, subject to applicable copyright, platform terms, and local law.
- Consider richer metadata editing, additional formats, and other library-management features after the core experience is reliable.

---

## 3. Technology and development environment

The following reflects the environment recorded during development. Recheck installed versions if the project has since changed.

| Area | Recorded choice |
|---|---|
| App framework | React |
| Language | TypeScript |
| Build tool / dev server | Vite |
| Styling | Tailwind CSS v4 |
| Tailwind integration | `@tailwindcss/vite` |
| Icons | `lucide-react` |
| Linting choice | Oxlint |
| Runtime | Node.js `v26.8.2` |
| Package manager | npm `11.19.1` |
| Vite version | `8.3.8` |
| Project directory | `~/Projects/musync` |

### Development server

The Vite server initially used port `5173`. When that port was occupied, Vite automatically switched to `5174`.

Use the URL printed by the terminal when starting the server; do not assume the port will always be the same.

### Start the project

From the project directory:

```bash
cd ~/Projects/musync
npm install
npm run dev
```

Open the local URL printed by Vite.

To inspect the available scripts:

```bash
npm run
```

The exact scripts are defined in `package.json`.

---

## 4. Recorded development work

The following work was recorded in the project setup and design conversations.

### Project foundation

- A local project was established at `~/Projects/musync`.
- The project uses a React + TypeScript + Vite development setup.
- Tailwind CSS v4 was installed and integrated using `@tailwindcss/vite`.
- `lucide-react` was installed for interface icons.
- Oxlint was selected during setup.
- The Vite development server was run locally. It used port `5173` initially and switched to `5174` when the first port was unavailable.

### Interface direction

- The target experience was described as a sleek, personal music platform similar in spirit to Google Music.
- The app is intended to support a single mixed MP3 folder as well as a more organized folder structure.
- Album artwork and persistent playback controls are part of the desired experience.
- The interface needs a proper sidebar. During review, the user explicitly reported that the sidebar was missing.
- The user also reported that the interface felt cluttered and that search showed “no results.” These are outstanding issues, not confirmed fixes.

### Build/debugging history

A Vite/Oxc parser error was reported in `src/App.tsx`:

```text
[plugin:vite:oxc] Transform failed with 1 error:

[PARSE_ERROR] Unexpected token
src/App.tsx:338:3
```

The error pointed at a closing parenthesis on line 338. This suggests a syntax or JSX/TSX structure problem immediately before that location, but the exact cause should be diagnosed from the current source rather than assumed.

A browser/form warning was also reported:

```text
A form field element has neither an `id` nor a `name` attribute.
```

Form controls should have stable, meaningful `id` and/or `name` attributes, especially if they are intended to participate in browser form behavior or accessibility relationships.

**Important:** These are historical reports. Inspect the current project and run it before assuming either issue still exists.

---

## 5. Feature status

This table intentionally separates known setup work from features whose implementation has not been verified in the available project history.

| Feature / area | Status | Notes |
|---|---|---|
| React + TypeScript + Vite, Tailwind CSS v4 | Working | Linted with ESLint, tested with Vitest |
| Sidebar, search, album and artist pages | Working | ⌘K / Ctrl K focuses search |
| Search results | Working | Suggestions drop down while typing; Return opens Songs, Albums and Artists tabs for the whole library |
| Search filters | Working | Stars, favorites, genre, release year, mood, speed and date added, from the button in the search bar |
| Playback, shuffle, repeat, queue | Working | Playback stays in the list a song was started from; shuffle plays each song once per round |
| MP3 import, tag editing, artwork | Working | Edits change only the edited tags and keep the rest of the file's tags |
| Favorites | Working | |
| Playlists | Working | Create, rename, delete, add, remove, reorder, import and export |
| Queue management | Working | Reorder, remove, clear; kept after a reload, separately for each person |
| Lyrics | Working | Toggled on over the artwork in Now Playing; search LRCLIB on request, save, and follow along when the lyrics have times |
| Ratings | Working | Stars in the Rating column and Now Playing; sort and filter. Personal to each person with the server |
| Deleting songs | Working | With the server: hide (default), or the owner can delete the file. Without it: deleted right after confirming |
| Musync server | Working, not yet run on a NAS | Accounts, folder scanning, streaming, per-person data. Tested on a Mac; the Docker image has not been built yet |
| Writing edits to files | Working, MP3 only | Off by default; the owner turns it on in Settings. Needs a writable music folder |
| Permissions | Working | The owner looks after the shared library. People with their own folder import, edit and delete there only. Checked on the server for every request, in `server/src/roots.ts` and `library.ts` |
| Personal music folders | Working on a Mac, not tried on a NAS | The NAS `homes` folder is mounted; the owner matches each person with a profile, and they pick the folder in it |
| Password recovery | Working | One-time reset codes, the owner's recovery key, or `reset-code.txt` in the `app` folder |
| Hidden songs | Working | Review and restore one, several or all in Settings |
| Library cleanup | Working | Duplicates, missing details and mixed-up names; logic in `src/lib/cleanup.ts` |
| Smart playlists | Working | Rules are saved and the songs are worked out in the app, in `src/lib/smart.ts` |
| Automatic speed, key, energy and genre | Working | Measured on the server for MP3, FLAC and WAV; genre lookup is off until the owner allows it. Never changes files |
| Music folder | Working, not tried on a NAS | The owner can change the folder in `compose.yaml` from Import music; needs a rebuild to take effect |
| Home | Working | Last song, recent songs, moods, recently added, most played, and a choice of random picks, old favorites or most skipped; a welcome screen with ways to add music while the library is empty |
| Mood mixes | Working | Only songs that fit, from mood, genre, energy, speed, key and year; no filler; a click on Home plays one at once, with an offer to save it as a playlist |
| Phone layout | Built, not tried on a real phone | Tabs along the bottom, a small player, every control on Now Playing |
| Connect a phone by QR code | Built, not tried on a real phone | One-time code in `server/src/auth.ts`, screen in `src/components/ConnectPhone.tsx` |
| iPhone and iPad app | Works in the simulator | `apps/ios`: a native window around the server's own pages. Not yet tried on a real device. Paused on the lock screen for about 10 seconds, iPadOS puts the app to sleep and its player disappears |
| Android app | Working | `apps/android`: the same idea in Kotlin, with its own playback service, so the lock screen player stays. Installed and working on the owner's phone on December 16, 2026. Signed with this Mac's debug key: friends need a build with a real key |
| Lock-screen controls | Built, not tried on a real phone | Media Session, in `src/hooks/useMediaSession.ts` |
| Home-screen install | Built, not tried on a real phone | No offline listening |
| Secure remote access | Guide written, not tried | Tailscale, in `docs/phone.md` |
| YouTube importing | Dropped | Decided December 15, 2026 |

*Verified in the running app on December 15, 2026, at the end of phase 3. The sections below were written earlier and may describe older problems.*

Update this table as features are tested and completed. A feature should be marked complete only after it works in the running app.

---

## 6. Known issues and immediate priorities

### Priority 1 — Establish a clean, understandable layout

The interface was described as cluttered, and the sidebar was reported missing.

Recommended direction:

- Use a persistent left sidebar on desktop.
- Put primary navigation in the sidebar: Home, Library, Favorites, and Playlists.
- Keep the main content area focused on the selected view.
- Use a persistent bottom playback bar for the current track and playback controls.
- Avoid duplicating navigation and playback actions in multiple places.
- On smaller screens, collapse the sidebar into a compact navigation pattern.

### Priority 2 — Make search reliable

The user reported that search returned “no results.”

Investigate:

1. Whether the music library is actually populated.
2. Whether search is reading the same track collection displayed by the library.
3. Whether the search input updates state correctly.
4. Whether matching handles missing metadata and differences in capitalization.
5. Whether the search is filtering the correct fields (for example title, artist, and album).
6. Whether an empty or failed library load is being presented misleadingly as “no results.”

A useful search should be case-insensitive and should not fail just because a track is missing an artist or album tag.

### Priority 3 — Verify the current build

From the project root:

```bash
npm install
npm run
npm run dev
```

Then use the scripts shown by `npm run` to run the available build and lint checks. Resolve any current TypeScript, TSX, or lint errors before adding more features.

For the historical parser error, inspect the JSX/TSX structure around the reported line and the matching opening elements. Do not fix it by blindly deleting a parenthesis.

### Priority 4 — Confirm the music-file architecture

Before building deeper library features, decide how the browser app will receive music files and metadata.

A normal browser app cannot freely browse arbitrary folders on a NAS or read a user's filesystem without an explicit supported mechanism. A NAS-hosted collection will need a deliberate serving/API approach, authentication, and a secure remote-access design.

Keep these concerns separate:

- **Storage:** Where the MP3 files live.
- **Library service:** How the app discovers files and reads metadata.
- **Playback delivery:** How the browser receives audio bytes.
- **Frontend:** How the user browses and plays the collection.

This separation will make it easier to develop locally before connecting the real NAS.

---

## 7. Suggested architecture

This is a recommended direction, not a claim about the current implementation.

### Frontend

The React app should handle:

- Navigation and page layout.
- Library, playlist, and favorites views.
- Search and filtering.
- Current-track state and playback controls.
- Rendering artwork and metadata.
- Communicating with a library service.

Keep reusable interface pieces separate, for example:

- `Sidebar`
- `MainLayout`
- `MusicLibrary`
- `TrackList`
- `AlbumArtwork`
- `SearchBar`
- `PlayerBar`
- `PlaylistView`
- `FavoritesView`

Adapt names and file placement to the existing codebase rather than creating duplicate components.

### Audio playback

A single shared audio-player instance is generally preferable to creating a new audio element for every track row. The player state should be available to the interface so the current track, progress, play/pause state, and queue stay in sync.

### Library service

For NAS integration, consider a small backend or NAS-hosted service that can:

- Scan configured music directories.
- Read ID3 metadata.
- Locate embedded or external artwork.
- Return a structured library response.
- Stream or securely serve audio files.
- Manage playlists and favorites, if those are stored server-side.

The service should expose only approved library paths. It should not accept arbitrary filesystem paths from the browser.

### Data persistence

Decide deliberately where user-created data lives:

- Playlists.
- Favorites.
- Playback preferences.
- Recently played tracks.
- Queue state, if it should persist.

For a first local MVP, browser storage may be sufficient for some preferences. For multi-device use, server-side persistence will likely be more appropriate.

---

## 8. NAS and remote-access considerations

The long-term goal is to play the collection stored on a Synology NAS both at home and remotely.

Before exposing the app outside the home network:

- Prefer a secure, authenticated access method.
- Use HTTPS for remote access.
- Do not expose an unauthenticated file share or broad NAS filesystem access to the public internet.
- Restrict the music service to the intended music directory.
- Use accounts and permissions with the minimum access required.
- Consider a VPN or a well-configured secure reverse proxy/tunnel.
- Test streaming behavior on mobile networks and slower connections.

The NAS integration should be a distinct milestone after local playback and library behavior are stable.

---

## 9. Proposed development roadmap

### Milestone 1 — Stabilize the current app

- [ ] Inspect the current repository and identify the actual implemented components.
- [ ] Confirm the app starts without errors.
- [ ] Run the available build and lint checks.
- [ ] Resolve any current parser or TypeScript errors.
- [ ] Establish a clean layout with a working sidebar.
- [ ] Make the main navigation predictable and uncluttered.

### Milestone 2 — Build the local music experience

- [ ] Load a representative set of MP3 files.
- [ ] Display track title, artist, album, and duration when available.
- [ ] Handle missing or incomplete metadata.
- [ ] Display album artwork where available.
- [ ] Implement reliable search.
- [ ] Implement play, pause, next, previous, and seek.
- [ ] Add shuffle.
- [ ] Keep the playback bar available while navigating.

### Milestone 3 — Personal organization

- [ ] Add and remove favorites.
- [ ] Create playlists.
- [ ] Add and remove playlist tracks.
- [ ] Play a playlist.
- [ ] Persist playlists and favorites.
- [ ] Ensure removing a track from the app does not delete the original MP3 accidentally.

### Milestone 4 — NAS library

- [ ] Choose the NAS-to-app serving architecture.
- [ ] Configure a dedicated music-library location.
- [ ] Implement file scanning and metadata extraction.
- [ ] Implement artwork discovery.
- [ ] Implement secure audio streaming.
- [ ] Test library refresh and missing-file behavior.

### Milestone 5 — Remote access and polish

- [ ] Choose and configure secure remote access.
- [ ] Add authentication and appropriate permissions.
- [ ] Test on desktop and mobile.
- [ ] Improve loading, empty, and error states.
- [ ] Test large libraries and long playback sessions.
- [ ] Document backup and recovery for playlists and user data.

### Milestone 6 — Optional import integrations

- [ ] Evaluate whether YouTube-related importing belongs in the product.
- [ ] Review applicable platform terms, copyright, and local legal requirements.
- [ ] Keep any permitted import workflow separate from core playback and library management.

---

## 10. Working conventions

To keep development manageable:

1. **Inspect before replacing.** Review existing files and components before rewriting them.
2. **Make focused changes.** Prefer small, testable improvements over large rewrites.
3. **Preserve working behavior.** Do not remove existing functionality while improving layout or styling.
4. **Verify each milestone.** Run the app and test the affected behavior after changes.
5. **Separate implemented from planned.** Update this document when a feature is genuinely working.
6. **Avoid premature NAS complexity.** Make the local app experience reliable before introducing remote networking.
7. **Protect source files.** Library-management actions should not delete or modify original MP3s unless the user explicitly chooses that behavior.

---

## 11. Current project facts and items to verify

### Known from development history

- Project directory: `~/Projects/musync`
- Node.js: `v26.8.2`
- npm: `11.19.1`
- Vite: `8.3.8`
- React and TypeScript project
- Tailwind CSS v4 with `@tailwindcss/vite`
- `lucide-react`
- Oxlint selected
- Vite used port `5173`, then automatically selected `5174` when needed
- The app is intended to work with a personal MP3 collection, ultimately stored on a Synology NAS

### Verify directly in the repository

- [ ] Current `package.json` scripts and dependency versions.
- [ ] Current source structure under `src/`.
- [ ] Whether the historical `App.tsx` parser error remains.
- [ ] Whether the form-field `id`/`name` warning remains.
- [ ] Which UI components are currently implemented.
- [ ] Whether any audio playback or metadata parsing is already functional.
- [ ] Whether the current search issue has been resolved.
- [ ] Whether any NAS access or backend code exists.

---

## 12. Definition of a successful MVP

The first useful version of Musync should let the user:

1. Open the app and see a clearly organized music library.
2. Search for a track and get reliable results.
3. Play a track and control playback without leaving the current view.
4. See track information and album artwork when available.
5. Shuffle the collection.
6. Favorite tracks.
7. Create playlists and manage their contents.
8. Return later without losing their playlists or favorites.

The MVP does not need YouTube importing, advanced recommendation features, or a complex social layer. Reliable playback and a pleasant experience with the user's own collection are the priorities.

---

*This document is a project handoff based on the development history available in ChatGPT as of November 21, 2026. It is not a live repository audit. Verify the current source code and runtime before treating any feature as implemented.*
