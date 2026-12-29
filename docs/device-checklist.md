# Device checklist

Checks made by hand in the running app, because the automated tests do not cover native screens, keyboards or a real loss
of network. "Pass" means that the result was seen on the screen and, where it matters, in PostgreSQL. "Failed, then fixed" means that the case was tried
again in the running app after the fix, and passed.

- **Build**: debug, with the API and PostgreSQL in Docker on the same computer
- **iOS**: iPhone 17 Pro simulator, iOS 26.5, 2026-12-29
- **Input**: real taps and key events sent to the simulator by the AI agent, not by a person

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

## Not checked

- Android, in an emulator or on a phone
- A real phone: camera reading, vibration, airplane mode, leaving Wi-Fi range, use with one hand
- VoiceOver and TalkBack. Only the text that iOS exposes to them was read
- Two phones at the same time: the second one was always an API client

## Known limits

- Two codes sent by a reader with no pause between them are joined. The result is refused on the screen; scan again.
- The sync bar keeps counting the rejected scans of closed deliveries.
