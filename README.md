<h1 align="center"><img src="docs/images/banner.png" alt="Musync" width="100%"></h1>

Musync is a music player for the songs you own. It runs on your own NAS or computer, streams your files to any browser on your network, and keeps your playlists, ratings and edits in one place. There is no subscription, and your music stays with you.

Made for a Synology NAS, it also runs on a Mac or any computer with Node.js 26. It is still in early testing.

<img src="docs/images/home.png" alt="The Home page, with a song to continue, moods to play and recently added music" width="100%">

## What it does

- **Play your library:** songs, albums and artists, with a queue, shuffle, repeat and lyrics. It plays the formats your browser can, such as MP3, FLAC and WAV.
- **Find things fast:** suggestions as you type, plus filters for genre, year, rating, mood and speed.
- **Build playlists:** by hand, with smart playlists that fill themselves from rules, or from mood mixes on the Home page.
- **Fix your details:** edit titles, artwork and lyrics, look up missing details, and clean up duplicates and mixed-up names.
- **Share it at home:** everyone has their own sign-in, favorites and playlists, and can link music from their own NAS profile that only they see in Musync.
- **Take it with you:** works on phones and tablets, with companion apps for Android, iPhone and iPad, and away from home through [Tailscale](https://tailscale.com/download). The iPhone and iPad app has only been tried in a simulator.

## Take a look

| Songs | Albums |
| --- | --- |
| <img src="docs/images/songs.png" alt="The song list with covers, ratings and favorites"> | <img src="docs/images/albums.png" alt="The album covers in the library"> |

**Smart playlists** fill themselves from the rules you choose:

<img src="docs/images/smart-playlist.png" alt="Choosing the rules for a smart playlist" width="100%">

**On your phone:**

<p align="center">
  <img src="docs/images/phone-home.png" alt="Home on a phone" width="30%">
  <img src="docs/images/phone-songs.png" alt="The song list on a phone" width="30%">
  <img src="docs/images/phone-now.png" alt="Now Playing on a phone" width="30%">
</p>

The artists, songs and covers in these pictures are made up.

## Install

You need [Node.js 26](https://nodejs.org) or later and [Git](https://git-scm.com) on your computer. Start by downloading Musync:

```bash
git clone https://github.com/balef2109/Musync.git
cd Musync
npm install
```

### On a Synology NAS

You need DSM 7.2 or later with **Container Manager**. Make the package on your computer:

```bash
npm run package:nas
```

This creates `musync-nas.zip`. Then:

1. In File Station, upload the zip to the `docker` shared folder and extract it there.
2. In Container Manager, choose **Project → Create**, pick `docker/musync` and use the `compose.yaml` inside.
3. Change `/volume1/music` to your music folder, and check that `PUID` is a NAS user who can read it.
4. Finish, then open `http://YOUR-NAS-ADDRESS:3737` right away. The first person to open it becomes the owner.

The [full Synology guide](docs/synology.md) covers USB drives, importing music, personal folders, backups and updates. The package needs the `zip` command, which macOS and most Linux systems have. On Windows, use WSL.

### On a computer

```bash
npm run build
MUSYNC_MUSIC_DIR=/path/to/your/music npm start --workspace server
```

Open `http://localhost:3737` and create the owner account. Musync runs until you stop it with Ctrl+C. Your accounts and playlists are kept in the `data` folder, so back that up.

Other settings: `MUSYNC_DATA_DIR`, `MUSYNC_PEOPLE_DIR` (one folder per person, see below), `MUSYNC_PORT`, `MUSYNC_HOST` and `MUSYNC_SCAN_MINUTES` (0 turns off the hourly scan).

### On your phone

Open the same address in your phone's browser, or use the companion app. [Musync on your phone](docs/phone.md) covers both, and how to listen away from home.

**Do not open port 3737 to the internet.** The connection is not encrypted. Use Tailscale instead.

## Without the server: connect a library from the browser

Musync runs in the browser, so it cannot scan a NAS folder directly. Host a `library.json` manifest on the NAS and use **Connect NAS** to add its URL. The manifest should list playable media URLs:

```json
{
  "tracks": [
    {
      "title": "Song title",
      "artist": "Artist",
      "album": "Album",
      "duration": 213,
      "cover": "https://nas.example.com/music/cover.jpg",
      "url": "https://nas.example.com/music/song.mp3"
    }
  ]
}
```

The manifest and audio URLs need to be reachable by the browser. Use HTTPS and configure the NAS web server to allow cross-origin requests from the Musync site. The manifest URL and synced track list are saved in this browser. Audio playback depends on the NAS serving audio files with browser-compatible range requests and MIME types.

For two-way continuity, configure a custom API base URL in **Connect NAS**. Musync then reads `GET /library.json`, uploads audio and tags as multipart form data to `POST /tracks`, and removes NAS files through `DELETE /tracks/:id`. The upload form includes `file`, `title`, `artist`, `album`, `duration`, and available year, genre, track/disc number, composer, and embedded cover art fields. The upload endpoint must return JSON in the form `{ "id": "track-id", "url": "https://nas.example.com/music/song.mp3" }`. The library response should have a `tracks` array with each track's `id`, `title`, `artist`, `album`, `duration`, `cover`, and `url`. An optional Bearer token can be entered in the connection dialog; it is kept for the current browser session. Configure API CORS to allow the Musync site. Local imports upload automatically once the custom API has been connected; selected local songs can also be uploaded from the bulk action bar.

Playlist import/export uses this same JSON shape with a playlist `name` and `tracks` array. Local file imports are available from **Import music**.

## MP3 tags and artwork

On import, Musync reads common ID3v2 and ID3v1 fields (title, artist, album, year, genre, track/disc numbers, composer) and embedded ID3v2 cover images. Imported files and their edited details are stored in this browser's IndexedDB. Use a song's **Edit details & artwork** menu to update those details, search MusicBrainz/Cover Art Archive, or upload an image. Saving edits writes supported fields and embedded artwork into the MP3 held in the browser; **Download tagged MP3** exports that updated file. Tracks without tags can use their filename as the starting title. Previously imported files need to be imported again for their embedded tags to be read.

Select songs in a list and choose **Find missing metadata** to look up confident MusicBrainz recording matches and fill only blank or placeholder fields. Local MP3 files are updated with the discovered ID3 tags when possible. Bulk scans run one lookup at a time to respect MusicBrainz request limits.

In **Edit song**, search the album artwork and pick an album, then press **See metadata** to see that album’s details. **Use album art** and **Use metadata** copy them to the song’s tags, and **Save changes** keeps them. The Lyrics tab searches LRCLIB; times in the lyrics are hidden while you edit and kept in the file.

## Automatic details and mood mixes

The Musync server works out the speed (BPM), key and energy of MP3, FLAC and WAV songs by listening to about 90 seconds of each one. This happens on the server after a scan, one song at a time, and nothing is sent anywhere.

The owner can also turn on **Settings → Find missing genres online**. This sends the title and artist of songs without a useful genre to MusicBrainz. It starts off.

Both only fill gaps. A file's own tags and the owner's edits always come first, and music files are never changed. Speed can come out at half or double the real one, and key is a best guess; type over either in **Edit details & artwork → Details**.

Mood mixes use the mood tag, genre, energy, speed, key and year, and contain only songs that fit. Without the server there is nothing to measure the sound, so mixes rely on tags alone.

## People and their music

Everyone has their own sign-in, favorites, ratings, playlists and hidden songs. Under **Settings → People** the owner chooses which music each person can use:

- **The shared library.** They can play, rate and hide its songs. Only the owner can change or delete them.
- **Their own NAS profile**, with or without the shared library. The owner matches them with a profile once, and they pick the music folder in it themselves. They can import, edit and delete songs in that folder only. Nobody else can see or play those songs through Musync, including the owner. Anyone with access to the NAS itself can still open the files.

Removing a person deletes their account and everything Musync kept for them, but never their music files. To set up the folders, see [Install on a Synology NAS](docs/synology.md).

**Forgotten passwords.** The owner creates a one-time code under **Settings → People**, valid for 24 hours, and the person enters it under **Forgot your password?** The owner uses their recovery key instead, or a file on the NAS if the key is lost too. Resetting a password signs out every device.

**Hidden songs** are listed under **Settings → Hidden songs**, where you can bring back one, several or all of them.

## Library cleanup and smart playlists

**Settings → Clean up library** finds duplicates, songs with missing details, and artists, albums or genres spelled in different ways. Nothing changes until you choose it. Keeping one copy of a duplicate moves favorites, ratings, plays and playlist places to it; the other copies are hidden, or deleted if you choose that.

A smart playlist fills itself from rules: the search filters, how often and how recently you played a song, an order and a maximum length. Make one from **New playlist → Make one that fills itself**, or filter your songs and choose **Save as smart playlist**.

## Development

Run `npm install` and `npm run dev` to start the local app. Run `npm test` for the tests, and `npm run build` and `npm run lint` before sharing changes.

- `src/App.tsx` holds the library and connects the views.
- `src/components/` holds the interface pieces.
- `src/hooks/` holds playback, listening history, artist photos and artwork search.
- `src/lib/` holds logic without interface code: MP3 tags, play order, storage and metadata lookups. Its tests sit beside it.

- `server/` holds the Musync server. While developing, run it with `npm run server` and the app with `MUSYNC_SERVER=http://localhost:3737 npm run dev`.

A new library starts empty. **Try sample songs** adds a few SoundHelix tracks.

## Brand

<img src="public/favicon.svg" alt="The Musync logo: sound bars on an orange square" width="72">

- **Logo:** [SVG](public/favicon.svg) and [PNG](public/icon-512.png)
- **Colors:** orange `#f08053`, ink `#171310` and black `#101010`
- **Fonts:** [Space Grotesk](https://fonts.google.com/specimen/Space+Grotesk) for headings and [DM Sans](https://fonts.google.com/specimen/DM+Sans) for everything else
