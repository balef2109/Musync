# Musync on your phone and away from home

## At home

Open `http://YOUR-NAS-ADDRESS:3737` on a phone that is on your Wi-Fi, and sign in.

### Sign in with a QR code

1. On your computer, open Musync and go to **Settings → Connect a phone**.
2. Check the address. It has to be one the phone can open: your NAS address at home, or the Tailscale address if you also listen away from home.
3. Press **Show code**, scan it with the phone's camera, open the link and press **Connect**.

Each code works once, for 5 minutes, and signs the phone in as you. A friend should sign in to their own account first and show their own code.

## Away from home, with Tailscale

Tailscale makes a private, encrypted connection between your own devices. Nothing is opened to the internet, and you do not change your router.

1. **On the NAS:** Tailscale advises against the version in Synology's Package Center, because it is out of date. Follow [Tailscale's Synology guide](https://tailscale.com/kb/1131/synology) to download the package for your model, then choose **Package Center → Manual Install**.
2. Open Tailscale on the NAS and sign in. Tailscale creates a free account if you do not have one.
3. **On the phone:** install the Tailscale app, sign in to the same account and switch it on.
4. In the Tailscale app, find your NAS and copy its address, which starts with `100.`. Open `http://THAT-ADDRESS:3737` in the phone's browser.

This address works at home too, so it is the one to put on your home screen. Tailscale has to stay on while you listen.

If the page does not open and the Synology firewall is on, allow the source `100.64.0.0` with subnet mask `255.192.0.0` in **Control Panel → Security → Firewall**.

**Do not forward port 3737 on your router, and do not use Tailscale Funnel.** Both put Musync on the public internet.

### Friends

A friend installs Tailscale with their own account, and you [share only the NAS](https://tailscale.com/kb/1084/sharing) with them. Sharing gives them a way to reach the NAS, not only Musync, so limit them to port 3737 in Tailscale's access controls. Then add them in Musync under **Settings → People**.

## The iPhone and iPad app

The app scans the QR code, finds Musync on your Wi-Fi, keeps you signed in, and uses whichever address works. It needs iOS 17 or iPadOS 17 or later, and a Musync from 15 December 2026 or later on the NAS.

### Install it from your Mac

1. Open `apps/ios/Musync.xcodeproj` in Xcode.
2. In **Xcode → Settings → Accounts**, add your Apple account. A free one works.
3. Select the **Musync** project, then the **Musync** target, then **Signing & Capabilities**. Choose your team. If Xcode says the bundle identifier is taken, change it to something of your own.
4. Connect the iPhone or iPad with a cable, unlock it and trust the Mac. Choose it at the top of the Xcode window.
5. On the iPhone or iPad, turn on **Settings → Privacy & Security → Developer Mode**. It restarts.
6. Press **Run** in Xcode. The first time, it may ask you to trust the developer in **Settings → General → VPN & Device Management**.

With a free Apple account the app stops opening after 7 days. Press **Run** again to renew it. Sharing it with friends needs Apple's paid developer program.

### Connect it

1. On your computer, open Musync, then **Settings → Connect a phone → Show code**.
2. In the app, press **Scan code**. Allow the camera and the local network when asked.

To listen away from home, add your Tailscale address in the app under **Settings → Server settings**.

If you pause on the lock screen and the player disappears after a while, open the app to carry on.

The screens come from your server, so updating Musync on the NAS updates them in the app too.

## The Android app

It does what the iPhone and iPad app does, and keeps its player on the lock screen for 30 minutes after you pause. It needs Android 10 or later, and a Musync from 15 December 2026 or later on the NAS.

### Install it

1. Copy `musync-android.apk` from the project folder to the phone: with a USB cable, through Google Drive, or any other way you trust.
2. On the phone, open the file. Android asks whether that app may install unknown apps: allow it, go back and press **Install**. If Play Protect asks, choose to install anyway. It asks because the app does not come from the Play Store.
3. Afterwards you can turn **Install unknown apps** off again.

A newer version installs over the old one in the same way and keeps you signed in. It has to be built on the same Mac, because the Mac's own key signs it.

### Connect it

1. On your computer, open Musync, then **Settings → Connect a phone → Show code**.
2. In the app, press **Scan code** and allow the camera.

To listen away from home, add your Tailscale address in the app under **Settings → Server settings**.

- Songs you download go to the phone's **Downloads** folder.
- Swiping the app away from the recent apps stops the music.
- If the music stops by itself with the screen off, set Musync to **Unrestricted** in the phone's battery settings for the app. Some brands stop apps to save power.

### Build it

With Android Studio installed and set up, run this in `apps/android`:

```bash
JAVA_HOME="/Applications/Android Studio.app/Contents/jbr/Contents/Home" ANDROID_HOME=~/Library/Android/sdk ./gradlew assembleRelease
```

The app is then in `app/build/outputs/apk/release/app-release.apk`.

## Put Musync on the home screen

- **iPhone:** open Musync in Safari, press Share, then **Add to Home Screen**. The app keeps its own sign-in, so sign in once more when you first open it.
- **Android:** open Musync in Chrome, then **⋮ → Add to Home screen**. With a plain `http` address it opens in a browser tab. To open it full screen like an app, use the secure address below.

### A secure address (optional)

1. In Tailscale's admin console, open **DNS**, then turn on **MagicDNS** and **HTTPS Certificates**. The name of your NAS is then listed publicly, so rename it first if it says something private. Your music stays private.
2. Connect to the NAS over SSH and run `sudo tailscale serve --bg 3737`.
3. Open the `https://….ts.net` address it shows.

## What to expect

- The lock screen shows the song and its cover, with play, pause, next, previous and a position slider.
- The volume is set with the phone's own buttons.
- Musync streams your original files, so listening on mobile data uses as much data as the files are large.
- There is no offline listening yet.
