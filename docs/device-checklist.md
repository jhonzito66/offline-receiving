# Device checklist

Checks made by hand in the running app, because the automated tests do not cover native screens, keyboards or a real loss
of network. "Pass" means that the result was seen on the screen and, where it matters, in PostgreSQL. "Failed, then fixed" means that the case was tried
again in the running app after the fix, and passed.

- **iOS**: debug build, iPhone 17 Pro simulator, iOS 26.5, 2026-12-29
- **Android**: release build, Pixel 7 emulator, Android 15, 2026-12-29
- **Expo Go**: version 58 on the same two, started with the commands of the README, 2026-12-29
- **Server**: the API and PostgreSQL in Docker on the same computer
- **Input**: real taps and key events sent by the AI agent, not by a person

## iOS simulator

| Check | Result |
| --- | --- |
| Open a delivery, add boxes by typing, sync, review, close with differences | Pass. The server shows the delivery as closed with differences |
| Camera permission: the system question shows our reason | Pass. After "Allow" the screen says "No camera available", because the simulator has none |
| API stopped, 4 boxes added, app force closed and opened again | Pass. All 4 are still pending, and the bar says that they are safe on the phone |
| API started again, "Sync now" | Pass. 3 accepted, 1 rejected |
| The same box received in another delivery meanwhile (a second API client, not a second phone) | Pass. Rejected with "Already received in D-1003 on 29 Dec at 19:42" and what to do |
| The delivery is closed elsewhere while this phone has 2 pending boxes | Pass. Both are rejected with "The delivery was closed before this scan arrived" |
| The confirmation dialog: "Go back" changes nothing, "Close with differences" closes | Pass |
| Swipe back from the left edge | Pass |
| Largest accessibility text on delivery detail and scan | Pass. Nothing cut off. On delivery detail the main buttons come before the list |
| Landscape on the scan screen, normal and largest text | Pass |
| A code and Return typed very fast, as a barcode reader does | **Failed, then fixed** in PR 16: the last character was lost |
| A second code typed after a refused one | **Failed, then fixed** in PR 16: the two codes were joined |
| A box added while online | **Failed, then fixed**: the mark was a blank square, without the check of the other screens |
| The same box received in this same delivery by another phone | **Failed, then fixed**: the app asked to set aside a box that was already counted |
| The same, but the other phone also closed the delivery before this one synced | **Failed, then fixed**: the same wrong instruction. Found by a review, not in the app |
| Largest text: what a screen reader gets for a result and for the counts | **Failed, then fixed**: parts were joined, as in "2 of 6 received1 rejected" |
| Landscape on delivery detail | **Failed, then fixed**: the main buttons were below the whole list |

## Android emulator

The emulator has a virtual camera in a virtual room. The label was an image on the wall of that room.

| Check | Result |
| --- | --- |
| Camera permission, then reading a label with the camera, straight and from the side | Pass. The box was saved and synced |
| Moving the camera past a label | **Failed, then fixed**: `BOX-000101` was sometimes read as `BOT0000101`, which has the same check digit, and the app said "Set this box aside". Now a code that is not on the list must be the only one read for half a second. After that: no wrong answer in 14 passes and 9 holds at the worst spot. A first fix, two equal reads, still failed in 2 of 13 passes |
| A label that belongs to another delivery | Pass. Refused with "Not on this packing list" |
| Airplane mode on, 3 boxes added, app force closed and opened again | Pass. All 3 are still pending |
| Airplane mode off, without touching the app | Pass. It synced by itself: 2 accepted, 1 rejected, because another delivery had received the box |
| Review, the confirmation dialog, the system back key, close with differences | Pass. The server shows the delivery as closed with differences |
| The Enter key of the screen keyboard adds the box and keeps the keyboard open | Pass |
| Text at 200%, in dark mode, on deliveries, delivery detail and scan | Pass. Nothing cut off |
| Landscape on delivery detail and scan | Pass |

## Expo Go, and a conflict between two installs

The simulator and the emulator were used one after the other, because one computer ran both.

| Check | Result |
| --- | --- |
| `npm run mobile -- --ios` and `-- --android` open the app in Expo Go | Pass |
| iOS: API stopped, `BOX-000101` and `BOX-000104` added in `D-1001`, the simulator shut down | Pass. Both were still there after the restart |
| Android: the camera reads the label of `BOX-000104` in `D-1003` | Pass. Saved and synced |
| Android: airplane mode on, one box added, airplane mode off | Pass. It synced by itself in a few seconds |
| iOS opened again | Pass. `BOX-000101` accepted. `BOX-000104` rejected with "Already received in D-1003 on 29 December at 21:39", which the Android app had done |

Shaking the phone opens the developer menu of Expo Go. It is not part of this app.

## Not checked

- A real phone: a real camera and paper label, vibration, leaving Wi-Fi range, use with one hand
- VoiceOver and TalkBack. Only the text that iOS exposes to them was read
- Two phones that sync in the same second. The automated tests cover this on the server

## Known limits

- If a label that is not on the list is in the picture together with another label, it gets no answer. Aim at one label.
- Two codes sent by a reader with no pause between them are joined. The result is refused on the screen; scan again.
- The sync bar keeps counting the rejected scans of closed deliveries.
