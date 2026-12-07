# Alphabet Arcade v1.5

Upload app.js, index.html, style.css, sw.js, words.js, Pictures/, and this README to the current repository root. Leave your existing Audio/ and Icons/ folders and manifest.webmanifest in place. The update also supports lowercase audio/ and icons/. Reload online before testing in Airplane Mode. No leaderboard data is erased by this update; keep the same published URL.

Pictures only has 21 bundled clues and no playback in either mode. The full word bank remains available with sound. Ranked picture-only scores are shown by checking Pictures-only scores.

The app plays existing recorded clips at 0.90x with no added amplification or EQ. Web Audio playback-rate adjustment also slightly lowers pitch. The app cannot undo processing in an existing MP3. If using the earlier already-slowed audio bundle and the pace is too slow, set CLIP_RATE in app.js to 1.0 and bump the cache version in sw.js.

Visual in this file was generated with Microsoft Copilot. Cup, mug, fan, and sun illustrations were generated with Microsoft Copilot. Other bundled pictograms are adapted from Font Awesome Free, by Fonticons, Inc. (CC BY 4.0); see Pictures/FONT-AWESOME-LICENSE.txt.

# Alphabet Arcade v1.3

Changes from v1.2:
- All 111 word clips re-recorded: slower speech, softer trimming so ending sounds (t, p, g) aren't cut off,
  a short pause before each word so speakers and Bluetooth don't clip the first sound, and even volume.
- Test Sound moved into a collapsed "Sound check" section below Start Round.

Upload: replace index.html, style.css, app.js, sw.js, words.js, and the whole audio/ folder.
Footer should read "Offline ready | Alphabet Arcade v1.3".

Credits: Visual in this file was generated with Microsoft Copilot (app icon). Word clues use device emoji.
Spoken clips were synthesized with Kokoro (af_heart, US English).


# Alphabet Arcade v1.1

Changes from v1: word audio now plays through Web Audio (unlocked on each tap) instead of an
HTML audio element, which is what iPad Safari was blocking. Clips are re-encoded as 44.1 kHz MP3.
If a clip still cannot play, the iPad's built-in voice says the word and a yellow note explains why.
A Test Sound button is on the setup screen. The offline cache is bumped to v1.1.0 and an installed
copy reloads itself into the new version the first time it opens online.

Upload every file and folder here to the Alphabet Arcade GitHub Pages repository, replacing the old
ones (including the whole audio/ folder). Footer should read "Offline ready | Alphabet Arcade v1.1".


# Alphabet Arcade v1

A standalone, installable spelling game for GitHub Pages. No account, server, microphone, or Internet connection is required to play once the offline setup is complete. There are 111 short-vowel CVC prompts, each with a bundled spoken clip and a picture clue made from device emoji/pictograms. Audio is synthesized US English. Picture clues may look slightly different on different devices; the audio is the authoritative prompt.

## Publish and install

1. Extract the ZIP. Keep the files and folders together. Upload the extracted contents to the root of a **separate** GitHub repository for Alphabet Arcade so Math Arcade is not overwritten.
2. In that repository, open **Settings > Pages**. For **Source**, choose **Deploy from a branch**, select `main` and `/(root)`, then **Save**. Wait for the Pages site link to appear.
3. Open that link in Safari on the iPhone or iPad. Wait for **Ready offline · V1** at the bottom of the setup screen.
4. In Safari, tap **Share > Add to Home Screen**, then open Alphabet Arcade from its new icon while still online. Confirm the offline-ready message there, too.
5. Close the app, switch on Airplane Mode (and confirm Wi-Fi is off), reopen the app from the home screen and try both modes. Tap **Hear Again** to check audio.

Opening the extracted `index.html` directly is not the installed or offline-ready test. The browser needs a secure web origin, such as a GitHub Pages URL, for its service worker. For a computer-only local test, serve the folder on localhost.

## Play and scoring

- **Type the Word** uses the device keyboard. **Pick the Spelling** has four shuffled options, with near spellings preferred. Tap **Hear Again** to replay the word.
- Choose all vowels or a short-vowel group and type any whole number up to the number of words available. No prompts repeat during a round.
- With **Hard Miss**, the first wrong answer is final. **Allow One Retry** gives one more attempt. Enable **Pause timer on wrong answers** to exclude time spent on wrong-answer feedback. Correct-answer feedback is always excluded.
- The on-device leaderboard mixes round lengths (at least 10 questions), ranks by first-try accuracy and then counted time per word, and compares matching modes, vowel groups, retry rules, and pause settings. A retry recovery is shown separately. Use **Save leaderboard as picture** to keep an image of the visible rankings.

## Files and credits

`index.html`, `style.css`, and `app.js` are the game. `words.js` defines the vocabulary and picture clues, `audio/` contains the bundled speech, `icons/` contains the app icons, and the manifest and service worker provide installation and offline play. Scores and settings are stored locally by the browser. For updates, change the cache version in `sw.js` and keep assets together. The game has no telemetry or remote dependencies.

Visual in this file was generated with Microsoft Copilot. This credit applies to the app icon; the word clues use the device's emoji/pictogram font. Spoken clips were synthesized using Kokoro ONNX.


Credits: Visual in this file was generated with Microsoft Copilot (app icon). Word clues use device
emoji. Spoken clips were synthesized with Kokoro (US English).

