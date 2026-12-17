# Install Musync on a Synology NAS

You need a Synology that can run **Container Manager** (DSM 7.2 or later).

1. **Make the package.** On your computer, run `npm install`, then `npm run package:nas`. This creates `musync-nas.zip`, which is ready to run; the NAS does not build anything.
2. **Upload it.** In File Station, upload the zip to the `docker` shared folder and extract it there. You get `docker/musync` with `compose.yaml` and `app` inside.
3. **Check the user.** Musync runs as user `1026`, usually the first account created on a Synology. To check yours, run `id your-name` over SSH, and change `PUID` and `PGID` in `compose.yaml` if they differ. That user needs read access to your music folder.
4. **Create the project.** In Container Manager, open **Project → Create**, choose `docker/musync` and use the existing `compose.yaml`.
5. **Point it at your music.** In the editor, change `/volume1/music` to your music folder and keep `:/music:ro`. For a USB drive, File Station shows `/usbshare1/...`, but the path to use here is normally `/volumeUSB1/usbshare/...`. Put quotes around the whole line if the path has spaces. Then finish. The first start downloads Node, about 70 MB.
6. **Create your account right away.** Open `http://your-nas-address:3737`. The first person to open a new Musync becomes its owner.

Musync then scans your music and checks for changes every hour. The owner can also scan from **Settings**.

## Good to know

- **Your files are safe.** With `:ro`, Musync cannot change or delete music. Tag and artwork edits are kept in its own database.
- **Allowing changes to your files:** remove `:ro` from the music line and build the project again. The user in `PUID` also needs write permission for the folder. Back up your music first. This gives the owner, and nobody else:
  - **Import music.** Songs go into a `Musync uploads` folder and never replace a file.
  - **Delete from the NAS**, next to Hide. It erases the file and skips the recycle bin.
  - **Also write my edits into the music files**, in Settings. Off until you turn it on, and for MP3 files only.
- **Changing the music folder from Musync:** remove the `#` in front of `- ./compose.yaml:/config/compose.yaml` and build the project again. The owner can then open **Import music**, enter the folder and choose **Save to YAML**. Only the music line changes, and it takes effect after you stop the project and choose **Action → Build**. If the folder does not exist, the project will not start until you correct the line in Container Manager. This gives Musync permission to change its own `compose.yaml`, so use a strong owner password. Without it, **Import music** gives you the line to paste in.
- **Automatic details:** after a scan, Musync listens to each new song once to work out its speed, key and energy. A big library can take hours the first time; it runs at low priority and rests between songs, and continues after a restart. **Settings** shows how many are left. **Find missing genres online** is separate and off until you turn it on.
- **Do not forward port 3737 on your router.** The connection is not encrypted. To listen away from home, follow [Musync on your phone](phone.md).
- **Backups:** stop the project, connect over SSH and run `sudo docker cp musync:/data ./musync-backup`. This copies accounts, playlists, edits and covers.
- **Updating:** stop the project, **delete** the `app` folder, extract the new package, then start the project again. Delete it first: extracting over the old folder can skip files that already exist, which leaves the old version running. Keep your `compose.yaml`, unless the new version's notes say it changed. Do not delete the `musync-data` volume; it holds your accounts and playlists.
- **Songs missing or a scan problem?** Open **Settings** in Musync, then the container's log. The cause is usually the folder path or the user's permissions.

## Let people use music from their own NAS profile

On a Synology NAS, each person's profile is their home folder, inside the shared folder `homes`. You connect `homes` once. After that, people pick their own music folder in Musync.

**Once, by the owner:**

1. In DSM, open **Control Panel → User & Group → Advanced** and check that **Enable user home service** is on.
2. The NAS user in `PUID` needs to open those home folders: read permission to play music, and write permission to import, edit tags or delete. In File Station you can give this on just the music folder in someone's home, as long as the user can also open the folders above it.
3. Add this line to `compose.yaml` below the music line. Change `volume1` if `homes` is on another volume:

   ```yaml
   - /volume1/homes:/people
   ```

4. In Container Manager, open **Project → musync**, stop it, then choose **Action → Build**.

**For each person:**

1. The owner adds them under **Settings → People**, chooses **Music from their own NAS profile**, and picks their profile. This match is what keeps people out of each other's folders, so choose carefully.
2. The person signs in to Musync and picks the music folder in their profile. They can change it later under **Settings → Your music folder**.

Musync uses its own password, not the NAS one. In Musync, a person only sees folders inside their own profile. The owner sees the names of the profiles, but not what is in them. Connecting `homes` does let the Musync program itself reach every home folder its NAS user has permission for.

If someone has no NAS account, the owner can create a folder for them in the same window. To keep Musync away from `homes` altogether, connect a separate folder instead, such as `/volume1/music-people`, with one folder per person in it.

## Forgotten passwords

- **Someone else’s:** under **Settings → People**, press the key button beside their name and give them the code privately.
- **Your own:** on the sign-in page choose **Forgot your password?** and enter your recovery key. Make a key under **Settings → Recovery key** if you don’t have one yet.
- **Your own, without the key:** in File Station, open Musync’s `app` folder and add a plain text file named `reset-code.txt` containing a phrase of at least 12 characters that only you know. Enter that phrase as the code. It works once; delete the file afterwards. The NAS user in `PUID` must be able to read the file.

## Before an update changes the database

The first start after such an update saves a copy as `musync-before-version-N.db` in Musync’s data storage, beside `musync.db`.
