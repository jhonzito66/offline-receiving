# 01 - MVP: design guide

How the four screens look, speak and move. Behavior comes from `spec.md`, file ownership from `tasks.md`. If this file
disagrees with `spec.md`, the spec wins. Known tensions are listed in [Conflicts](#conflicts-and-open-points).

## Direction

**Black print on a white label. Color appears only when a box has a state.** Buttons, frames and text are ink on
paper, like a thermal shipping label, so the only hues on screen mean pending, synced, rejected or needs attention.
Each delivery is drawn as a row of cells, one per box. A cell is empty, half filled when the scan is saved on the phone,
and full when the server has accepted it. That row appears on three of the four screens and is the app's identity.

**The scene**: an operator at arm's length from the phone, one hand on a box, sun on the dock or a dim aisle. They look
for under a second. Every screen must answer "was it saved?" and "what do I do now?" in that glance.

**We avoid**: accent colors on buttons, gradients, shadows, glass, cards inside cards, progress rings, pill badges,
decorative barcodes, hazard stripes, illustrations, celebration effects, toasts that disappear before they are read,
and red for being offline. Offline is a normal working state, not a fault.

## Tokens

All tokens live in `apps/mobile/src/theme.ts`. Components never contain a raw color. The theme follows the system
setting; there is no switch in the app.

### Color

| Token | Light | Dark | Use |
|---|---|---|---|
| `canvas` | `#EEF1F0` | `#0C1110` | Screen background |
| `surface` | `#FFFFFF` | `#171E1C` | Header, rows, label, footer |
| `ink` | `#101615` | `#F1F5F4` | Text, label frame, primary button, offline bar |
| `inkMuted` | `#4A5553` | `#AAB6B3` | Secondary text, pressed primary button |
| `onInk` | `#FFFFFF` | `#101615` | Text on `ink` or `inkMuted` |
| `outline` | `#6A7573` | `#84918E` | Input and secondary control borders, empty cell |
| `rule` | `#C5CDCB` | `#36413E` | Row dividers only. Never the only sign of a control |
| `pending` | `#1D4FB8` | `#9DBBFF` | Saved on this phone, not confirmed |
| `synced` | `#0B6B43` | `#7FD6A8` | Accepted by the server |
| `rejected` | `#B3211B` | `#FF9C94` | Refused by the server, or not saved |
| `attention` | `#7A4B00` | `#F2C063` | Paperwork difference, sync failure |
| `attentionTint` | `#FBEBC8` | `#3F2E0C` | Background for `attention` text |
| `onStatus` | `#FFFFFF` | `#0C1110` | Check mark on a `synced` fill |

The scan result panel uses the same solid fills in both themes, with white text, so its meaning never shifts:
`panelSaved` `#1D4FB8`, `panelNotice` `#7A4B00`, `panelStop` `#B3211B`, `onPanel` `#FFFFFF`.

Contrast, computed with the WCAG 2 relative luminance formula and rounded down. Text needs 4.5, borders and marks 3.

| Pair | Light | Dark |
|---|---|---|
| `ink` on `surface` / `canvas` | 18.29 / 16.09 | 15.42 / 17.31 |
| `inkMuted` on `surface` / `canvas` | 7.73 / 6.80 | 8.11 / 9.11 |
| `onInk` on `ink` / `inkMuted` | 18.29 / 7.73 | 16.64 / 8.75 |
| `outline` on `surface` / `canvas` | 4.76 / 4.19 | 5.18 / 5.82 |
| `pending` on `surface` | 7.33 | 8.86 |
| `synced` on `surface` | 6.56 | 9.75 |
| `rejected` on `surface` | 6.66 | 8.42 |
| `attention` on `attentionTint` | 6.28 | 7.77 |
| `ink` / `inkMuted` on `attentionTint` | 15.52 / 6.56 | 11.88 / 6.25 |
| `onStatus` on `synced` | 6.56 | 10.95 |
| `onPanel` on saved / notice / stop | 7.33 / 7.41 / 6.66 | same |
| `rule` on `surface` (decorative) | 1.61 | 1.60 |

### Status: shape, word, then color

One drawn mark, `BoxMark`, made from plain `View`s. No icon package and no Unicode symbols. It is a square with a 2 dp
border and 3 dp radius. The same geometry, stretched, is the cell in the box strip.

| State | Word | Shape | Color |
|---|---|---|---|
| Not received | `Not received` | Empty outline | `outline`, word in `inkMuted` |
| Pending | `Pending` | Bottom half filled | `pending` |
| Synced | `Synced` | Full, with a check at 20 dp and larger | Mark `synced`, word in `inkMuted` |
| Received elsewhere | `Received` | Same as synced | Same as synced |
| Rejected | `Rejected` | Outline with a solid bar across the middle third | `rejected` |

Finished work is quiet on purpose: "Synced" is muted so that pending and rejected stand out.

### Type

System fonts (San Francisco, Roboto). Nothing to load, familiar on each platform, and every script and weight works
offline. Character comes from weight and from the code treatment below, not from a bundled face.

| Token | Size / line | Weight | Use |
|---|---|---|---|
| `code` | 34 / 40 | 400, tail 800 | Barcode in the scan result |
| `count` | 28 / 34 | 800 | "4 of 6 received" |
| `heading` | 20 / 26 | 700 | Supplier in a list, section, result title, primary scan button |
| `body` | 17 / 24 | 400 | Messages, weights |
| `strong` | 17 / 24 | 700 | Button text, product, next step |
| `small` | 15 / 20 | 400 or 600 | Secondary line, status word. **Nothing is smaller than 15** |

- **Codes**: the last three characters are weight 800, the rest 400: BOX-000**104**. Operators match a label by its
  ending. Use nested `Text`, and give the parent the whole code as its accessibility label.
- Numbers use `fontVariant: ['tabular-nums']`. Weights in columns are right-aligned.
- Sentence case everywhere. No all-caps, no letter spacing.
- Weights always show three decimals ("12.500 kg"), because one gram is a difference. Convert only in one formatter.
- Times are device-local, 24-hour: "09:12" today, "28 Dec, 09:12" otherwise. A sentence uses "29 Dec at 09:20", with
  non-breaking spaces inside the day and after "at", so a line breaks only before "at".

### Space, shape, targets

- Spacing: 4, 8, 12, 16, 24. Screen margin 16. Inside a group 4 to 8, between groups 24.
- Radius: 3 cells, 4 label frame and tints, 8 buttons and inputs. Borders: 2 for controls and the label, 1 for rules.
- No elevation. Layers are separated by `surface` on `canvas` and by rules.

| Target | Minimum height |
|---|---|
| Any control | 48 dp, and 8 dp from its neighbor |
| Standard button | 56 dp |
| Code input and "Add box" | 64 dp |
| "Scan boxes", and the close action | 72 dp |

Heights are minimums. Text may always make a control taller.

### Motion

React Native's own `Animated`. Motion shows a state change and nothing else.

| What | Timing | Reduced motion |
|---|---|---|
| Button press | Immediate change to `inkMuted`, or `canvas` for secondary. `rule` for a row | Same |
| Scan result panel | Appears at once. Confirmation never waits for animation | Same |
| Cell fill, on a state change only | 240 ms, ease-out cubic, `scaleY` from the bottom | Changes at once |
| Several cells settling | 60 ms apart, left to right, all started within 600 ms | All at once |
| Navigation | Platform default | Platform default |

Read the setting from `AccessibilityInfo.isReduceMotionEnabled()` and its change event. Cells do not animate when a
screen first appears. Text and announcements use the stored state immediately; only the fill is delayed.

### Vibration

Use `Vibration` from React Native, which needs no new package. Vibrate for a scan result only, never for navigation or
sync. The pattern argument means different things on each platform, so branch on `Platform.OS`.

| Result | Android | iOS |
|---|---|---|
| Saved | `vibrate(60)`: one short pulse | `vibrate()`: one pulse of fixed length |
| Refused or not saved | `vibrate([0, 180, 120, 180])`: two long pulses | `vibrate([0, 600])`: intended as two pulses |

Not verified on a device. The Expo Haptics page says the iOS Taptic Engine does nothing while the camera is active;
whether this older API is also silenced must be checked in T16. The panel and announcement must be enough without it.

## Components

All are made in T11, in `apps/mobile/src/components/`. T12 to T14 only compose them.

### Button

| Variant | Look | Use |
|---|---|---|
| Primary | `ink` fill, `onInk` text | One per screen |
| Secondary | `surface` fill, 2 dp `ink` border | Everything else |

- **Pressed**: immediate color change. **Busy**: text changes ("Closing"), width stays, presses are ignored,
  `accessibilityState={{ busy: true, disabled: true }}`.
- **Unavailable**: `canvas` fill, `outline` border, `inkMuted` text, `disabled` state, and always a sentence above it
  saying why. Never lower the opacity.
- Text wraps. It is never truncated or shrunk.

### Status label

`BoxMark` at 20 dp, 8 dp gap, status word in `small` 600. Not pressable, no background, so it does not look like a
button. The mark is hidden from the screen reader and the word is read.

### Box strip

One cell per box, in packing list order, equal widths, 4 dp gap, full width. Height 32 on Delivery, 20 on Scan, 16 on
Deliveries.

- Cell precedence: received by the server, then pending, then rejected, then not received. The strip shows what is in
  stock; the "Needs attention" list shows every rejected scan and what to do.
- **More than 20 boxes**: one segment per state with width proportional to its count, minimum 12 dp, same shapes, in the
  order received, pending, rejected, not received.
- The strip is one image to a screen reader and is hidden, because the summary text beside it carries the same facts.
- **Summary text**: "2 of 6 received", then only the counts that are not zero: "3 pending · 1 rejected · 1 not
  received". Deliveries and Scan leave out "not received", because the empty cells and the total already say it. A pending
  scan is never counted as received. The pending and rejected counts are 600 in their status color, and "not received"
  is regular in `inkMuted`.

### Sync bar

Directly under the header on Deliveries, Delivery and Review. Minimum height 105, which fits a failure with
pending scans, so the page does not jump when the state changes. Text on the left, centered vertically; "Sync now"
(48 dp) on the right, left out when the build has no server address. "Last sync" always starts its own line. The bar
stays in place while the list scrolls, except with large text or on a short screen. Counts use a non-breaking space, so
a number never ends a line without its word.

The bar is never a live region. When a sync the user started ends, the app announces the final bar text once. On
Delivery, the settled scans come first, in the same announcement.

Use the first row that applies. Text in brackets appears only when the count is not zero.

| State | Line 1 (`strong`) | Below (`small`) | Look |
|---|---|---|---|
| Sending | `Sending 3 scans` | `Last sync 09:12` | `surface` |
| Refreshing, nothing pending | `Checking for updates` | `Last sync 09:12` | `surface` |
| Offline | `Offline` [` · 3 pending`] [` · 1 rejected`] | `Saved on this phone. Last sync 09:12`. With nothing pending: `You can keep scanning. Last sync 09:12` | **`ink` fill, `onInk` text and button border** |
| Sync failed | `Sync failed` [` · 3 pending`] [` · 1 rejected`] | Cause from the table below, then `Last sync 09:12` | `attentionTint`, `ink` text |
| Online with work left | `Online · 3 pending` [` · 1 rejected`] | `Last sync 09:12` | `surface` |
| Online and clear | `Online` [` · 1 rejected`] | `All scans synced. Last sync 09:31`. With a rejection: `Last sync 09:31` | `surface` |

- Before the first success, replace "Last sync …" with `Not synced yet`. Before any download, the offline text
  is only `Not synced yet`, because the operator cannot scan.
- "Offline" means the phone has no network connection. A connected phone that cannot reach the API is "Sync failed".
- "Sync now" stays available offline, since the network status can be wrong. While a sync runs it shows `Syncing` and
  ignores presses.
- The bar reports, the row explains. It is not a link.

| Cause | Copy |
|---|---|
| Timeout | `The server did not answer.` |
| Cannot connect | `Cannot reach the server.` |
| 401 | `This app is not allowed to sync. Tell your supervisor.` |
| 400 | `The server could not read the request. Tell your supervisor.` |
| 500 | `The server had a problem.` |
| Unreadable or incomplete answer | `The server's answer was incomplete.` |

When scans are pending, follow the cause with `Your scans are safe on this phone.` No countdown to the next attempt.

### Box row

Left: code (`body`), then product and weight (`small`, `inkMuted`). Right, aligned to the first line: status label.
Minimum height 64, padding 14 by 16, 1 dp rule below. Not pressable, no chevron.

A rejected row adds a full-width block under both columns: the reason in `body`, then the next step in `strong`.
A "Received" row adds `Not scanned on this phone` in `small`. A box scanned again after a rejection shows its new state,
plus `Earlier scan rejected: <reason>` in `small`, so the rejection never disappears.

| Reason | Copy |
|---|---|
| `already_received` | `Already received in D-1001 on 29 Dec at 09:20.` |
| `not_on_packing_list` | `The server does not have this box on this packing list.` |
| `delivery_closed` | `The delivery was closed before this scan arrived.` |
| `invalid_scan` | `The server could not read this scan.` |
| Next step | `Set this box aside and tell your supervisor.` |
| Next step for a box that this delivery already counts | `It is already counted in this delivery.` |

### Difference row

Product name (`strong`). A full-width `attentionTint` line with the finding in `attention` 600. Then two rows, "Invoice"
and "Packing list", with right-aligned weights. Say the direction in words; never show a bare plus or minus.

| Result | Finding |
|---|---|
| `weight_mismatch` | `Packing list is 0.500 kg lighter` or `… heavier` |
| `missing_on_packing_list` | `Only on the invoice`, and "Not listed" as the packing list weight |
| `missing_on_invoice` | `Only on the packing list`, and "Not listed" as the invoice weight |
| `match` | No tint. One line: product, weight, and `Match` with the full `BoxMark` |

### Message

One component for empty, error and confirmation blocks: heading, one or two sentences, at most one button, left-aligned
on `surface`. Errors stay until the state changes or the action is tried again.

A failed close is the exception: a block above the reason and button in the Review footer, with `attentionTint` fill,
radius 4, `ink` text and the first sentence in 700.

The one interrupting dialog is the native `Alert`, used only to confirm closing with differences.

### Scan result panel

Full width, minimum height 124, solid panel color, 16 dp padding. Title (`heading`), code (`code`), detail (`body`). It
stays until the next result, but a saved scan follows its status after a sync. Its space is reserved from the start, so
nothing below it moves. Left of the title and code, a 44 dp `BoxMark` in `onPanel` tells the tones apart without color:
half filled for pending, full with a check for synced, barred for stop, none for the others. From a font scale of 1.3
the code goes below the mark and the title, to have the full width. What the operator must do is in 700, after the detail.

| Tone | When |
|---|---|
| Ready: `surface`, `ink` text | Nothing scanned yet |
| Saved: `panelSaved` | The write has finished |
| Notice: `panelNotice` | Refused, and nothing needs doing |
| Stop: `panelStop` | Refused, not saved or rejected by the server. The operator must act, or read why a box is already counted |

### Viewfinder and manual entry

- Camera fills the width and takes all the height the rest of the screen leaves, at least 160. This keeps manual entry
  at the bottom, near the thumb, on tall phones. One static guide, 78% wide, at most 360, and
  about 3:1 like a Code 128 label: 3 dp white border with a 1 dp black line outside, so it shows on any background. No
  corner brackets and no moving laser line. The area is black (`guideEdge`) until the picture appears.
- The guide helps aiming but does not limit the reading area. The copy therefore asks for one label.
- After a result, ignore the same code until it has been out of view for 1.5 seconds. A different code on the
  packing list is answered at its second read, and any other code when it is the only one read for half a second, because
  a moving label can be misread. In the 1.5 seconds after a stop result it waits: a listed label still in view is
  answered after that. A label that is not on the list gets no answer while another label is read too: aim at one label.
- Below: visible label "Box code", input with placeholder "BOX-000000", and "Add box" beside it. Characters keyboard,
  automatic capitals, no autocorrect, return key submits, and on an empty field
  closes the keyboard. Trim spaces before checking. A typed code that does not match exactly is matched without case.
- "Add box" is secondary while "Allow camera" or "Open Settings" is on screen.
- Saved clears the input and keeps the keyboard open for the next code. Refused keeps the text and selects it.

## Screens

Native stack header on every screen: title, system back button, back gesture. Respect safe areas on all edges.
Platform exception: iOS 26 draws the back button as round glass. It stays, because operators know it from other apps.

### 1. Deliveries

Order: what the phone knows (sync bar), then work to do. Open deliveries first by expected date, then closed ones
under the heading "Closed".

```
+--------------------------------------+
| Deliveries                           |
|######################################|  offline: solid ink
|# Offline · 3 pending                #|
|# Saved on this phone.    [Sync now] #|
|# Last sync 09:12                    #|
|######################################|
| Northpine Foods                 Open |
| D-1003 · Expected 29 Dec             |
| [▄▄][▄▄][▄▄][██][██][  ]             |
| 2 of 6 received · 3 pending          |
|--------------------------------------|
| Harbor Mill Co.                 Open |
| D-1002 · Expected 29 Dec             |
| [██][██][██][██][==][  ][  ]         |
| 4 of 7 received · 1 rejected         |
+--------------------------------------+
```

Supplier names and box counts here are placeholders; the seed decides them. The whole row is the target (at least 72 dp).

| State | Shown |
|---|---|
| Reading the phone's database | Nothing for 200 ms, then `Loading deliveries` |
| First download | `Downloading deliveries` with the system activity indicator |
| First launch, no signal | **Connect once to get started** / `This phone has no deliveries yet. Connect to Wi-Fi or mobile data to download them. After that, you can receive boxes offline.` / [Try again] |
| First download failed | **Deliveries not downloaded** / cause from the sync table / [Try again] |
| Server has none | **No deliveries** / `There is nothing to receive right now. New deliveries appear after a sync.` |
| Local database failed | **Cannot read saved deliveries** / `Close the app and open it again. Do not uninstall it, or unsent scans will be lost.` |
| Release build without an API address | **No server address** / `This build was made without EXPO_PUBLIC_API_URL. Tell your supervisor.` No "Sync now" button |
| Filled, offline, failed, closed | List stays visible. The bar and the row say the rest |

**Screen reader**: title, sync bar text, Sync now, rows. Each row is one button: "Northpine Foods, D-1003, open,
expected 29 December. 2 of 6 received, 3 pending."

### 2. Delivery

Order: progress, then problems, then boxes, with actions fixed at the bottom under the thumb. The delivery block is the
only framed object on the screen. It is the label.

```
+--------------------------------------+
| <  D-1003                            |
| Online · 1 rejected       [Sync now] |
| Last sync 09:31                      |
| +----------------------------------+ |
| | Northpine Foods                  | |
| | 4 of 6 received                  | |
| | [██][██][==][██][██][  ]         | |
| | 1 rejected · 1 not received      | |
| +----------------------------------+ |
| Needs attention                      |
| BOX-000104              [=] Rejected |
| Rice 10 kg · 10.000 kg               |
| Already received in D-1001 on ...    |
| Set this box aside and tell your ... |
| Boxes                                |
| BOX-000301                [✓] Synced |
| ...                                  |
|--------------------------------------|
| [ Review    ] [     Scan boxes     ] |
| [ and close ] [                    ] |
+--------------------------------------+
```

- A box whose latest scan is rejected appears once, under "Needs attention". Everything else stays in packing list
  order, so a row does not move under the operator's eyes when it syncs.
- Footer: both 72 dp high, widths 2 to 3. When every box is received, "Review and close" becomes primary and "Scan
  boxes" secondary. They do not swap places.

| State | Shown |
|---|---|
| Loading | `Loading delivery` after 200 ms |
| Not in local data | **Delivery not found** / `It is not on this phone. Sync to check for it.` |
| No boxes on the packing list | `This packing list has no boxes.` Review stays available |
| Offline, pending, synced, rejected, received | Bar, strip and rows as defined above |
| Closed | Count line becomes `Closed on 29 Dec at 10:05`, with `Closed with differences` below if true. The small line then starts with the count: `5 of 6 received · 2 rejected`. The footer has one secondary button, `See review`. Pending and rejected scans stay visible |

**Screen reader**: title, sync bar, supplier and summary, "Needs attention" heading, rejected rows, "Boxes" heading,
rows, footer. A row reads as one item: "BOX-000104. Rice 10 kilograms. Rejected. Already received in D-1001… Set this
box aside and tell your supervisor." When a sync finishes here, announce once: `2 scans synced. 1 rejected.`

### 3. Scan

Order follows the hands: aim at the top, answer in the middle, manual entry at the bottom.

```
+--------------------------------------+
| <  Scan D-1003                       |
|            (camera)                  |
|      +----------------------+        |
|      |                      |        |
|      +----------------------+        |
|######################################|
|# Saved. Pending                     #|
|# BOX-000104                         #|
|# Rice 10 kg · 10.000 kg             #|
|######################################|
| [▄▄][▄▄][▄▄][██][██][  ]             |
| 2 of 6 received · 3 pending          |
| Box code                             |
| [ BOX-000000         ] [  Add box  ] |
+--------------------------------------+
```

There is no scan button: the camera reads as soon as the screen opens. There is no sync bar either (see the spec), so
"Pending" in the panel and the strip carry that job. The wording is the same online and offline: a scan is always saved
and pending first. If a sync settles it while it is still on the panel, the panel says so. A newer result is never
replaced by an earlier scan's answer: the strip and Delivery show that one.

| Result | Tone | Title | Detail |
|---|---|---|---|
| Ready | Ready | `Point the camera at one box label` | `Or type the code below.` |
| Ready, while typing or without a working camera | Ready | `Type a box code` | `It is printed on the box label.` |
| Saved | Saved | `Saved. Pending` | Code, then product and weight |
| Saved, then accepted by the server | Saved | `Saved. Synced` | Same |
| Saved, then rejected by the server | Stop | `Rejected` | Code, the reason and the next step from the Delivery table. Announced, no vibration |
| Empty code, with "Add box" | Notice | `No code entered` | `Type the code printed on the box label.` |
| Scanned here for this delivery | Notice | `Already scanned` | Code, `You do not need to scan it again.` |
| Scanned here for another delivery | Stop | `Already scanned for D-1001` | Code, `Set this box aside and tell your supervisor.` |
| Received, by the last download | Notice | `Already received` | Code, `Received on 29 Dec at 09:20.` |
| Received in another delivery, by the last download | Stop | `Already received in D-1001` | Code, `Set this box aside and tell your supervisor.` |
| Not on this list | Stop | `Not on this packing list` | Code, `Set this box aside and tell your supervisor.` Typed: `Check the code. If it is right, set this box aside and tell your supervisor.` |
| Delivery closed | Stop | `Delivery closed` | Code, `No more boxes can be added. Set this box aside and tell your supervisor.` |
| Write failed | Stop | `Not saved` | Code, `The phone could not save this box. Move the camera away, then scan it again. If this repeats, tell your supervisor.` Typed: `Try again.` in place of the second sentence |

| Camera state | In the camera area. The manual field works in all but the last |
|---|---|
| Permission not asked | **Scan with the camera** / `Allow camera access, or type codes below.` / [Allow camera] |
| Denied, can ask again | Same as above |
| Denied, cannot ask again | **Camera is off for this app** / `Turn it on in Settings, or type codes below.` / [Open Settings] |
| No camera, or it failed to start | **No camera available** / `Type codes below.` |
| Delivery closed | **Delivery closed** / `No more boxes can be added.` The camera and the input go. The strip and the last result stay |

- **Loading** and **Delivery not found**: as on Delivery.
- **Keyboard open**: the camera area collapses to zero height but stays mounted. The panel and the input must both be
  visible above the keyboard on a 360 x 640 dp screen, so with little room the strip and summary are hidden. If there is
  still no room for both, as with large text, the top of the result shows after each code, and the input comes back with
  the next key or touch.
- **Back to the camera**: return on an empty field, a drag, or a tap outside the field. When there is room, also a
  secondary 48 dp button, `Use camera`, above the panel.
- **Screen reader**: title, camera area, result panel, summary, input, "Add box", as on screen. The camera is labelled
  "Camera. Point it at one box label." Announce each result once with `AccessibilityInfo.announceForAccessibility`:
  "Saved. Pending. BOX-000104. Rice 10 kilograms, 10.000 kilograms." Do not also make the panel a live
  region, or it is read twice.

### 4. Review and close

Order: what disagrees, what is missing, other rejected boxes, what is pending, what matches, and the decision at the bottom with its reason.

```
+--------------------------------------+
| <  Review D-1002                     |
| Online                               |
| All scans synced.         [Sync now] |
| Last sync 09:31                      |
| 3 products differ                    |
| Rice 10 kg                           |
| ░Packing list is 0.500 kg lighter░░░ |
| Invoice                    40.000 kg |
| Packing list               39.500 kg |
| ...                                  |
| 1 box not received                   |
| BOX-000207        [ ] Not received   |
| 4 products match                     |
| Black beans 5 kg   5.000 kg [✓] Match|
|--------------------------------------|
| 3 products differ. 1 box not received|
| [       Close with differences     ] |
+--------------------------------------+
```

- With no differences the boxes come first, and `Invoice and packing list match` is the heading of the matching rows.
- Pending boxes have their own section, `3 boxes pending`, and are left out of the "not received" heading. The dialog
  and the sentence above the button count every box the server has not received, and say how many of them were rejected:
  `3 boxes not received (1 rejected).`
- A rejected box that is not missing (received by another phone, or no longer listed) is under `Needs attention`.
- With none missing, `All boxes received`. With an empty packing list, `This packing list has no boxes.` instead.
- Headings use correct singular and plural.

A failed close adds its own block above the sentence, which keeps saying why closing is unavailable or what differs.

| State | Above the button | Button |
|---|---|---|
| No differences, all received | `Everything matches. All boxes received.` | `Close delivery`. Closes directly |
| Differences or missing boxes | `3 products differ. 1 box not received.` | `Close with differences`. Opens the dialog |
| Scans pending | `Closing waits for 3 pending scans.` Offline, add `Connect to send them.` | Unavailable |
| Offline, nothing pending | `Connect to close this delivery. The comparison works offline.` | Unavailable |
| Closing | Unchanged, even if the connection drops | `Closing`, busy |
| 409 from the server | `Not closed. The server found differences this phone did not show. Check the list and try again.` Stay busy until the refresh ends, then use the "differences" row whatever the local result. If the phone still finds none, no sentence | `Close with differences` |
| Connection lost during close, or an unreadable answer | `Not confirmed. The delivery may already be closed. It is safe to try again.` Without the last sentence while closing is unavailable. Once a later sync finds the delivery open: `Not closed.` and the cause | Same as before |
| Other error | `Not closed.` and the cause from the sync table | Same as before |
| Closed | `Closed on 29 Dec at 10:05` (`heading`) and, if true, `Closed with differences` | None |

**Dialog**: title `Close D-1002 with differences?`, text `3 products differ. 1 box was not received. A closed delivery
cannot be reopened.`, buttons `Go back` and `Close with differences`.

On success, stay on the screen, show the closed state and announce "Delivery D-1002 closed." If the answer was lost,
announce it once when a sync shows that the delivery closed. A failure is announced too. **Loading** and **Delivery
not found**: as on Delivery. **Screen reader**: title, sync bar, sections as headings with their rows, reason, button.
A difference reads "Rice 10 kilograms. Packing list is 0.500 kilograms lighter. Invoice 40.000 kilograms. Packing list
39.500 kilograms."

### Largest system font

iOS Body grows from 17 to 53 pt at the largest accessibility size, so rows must reflow, not shrink. Never set
`allowFontScaling={false}` or `maxFontSizeMultiplier` on content.

From a font scale of **1.3** (`useWindowDimensions().fontScale`):
- Sync bar, rows, weights and footers stack in one column. "Sync now" and "Add box" become full width.
- The status label moves under the product line, and ` · ` separators become line breaks.

From **1.6**, or when the window height divided by the font scale is under **500**, as in landscape: the sync bar and
footers scroll with the content. On Delivery the actions then come right after the label, before the boxes. From 1.6 the camera area is 160 dp, whatever the height. Scan is always
inside a scroll view, which also covers landscape. Cells and marks do not scale; the words beside them do.

### One-handed reach

Primary actions are in the bottom 25% of the screen and wide enough for either thumb. Only reading, back and "Sync now"
are at the top, and automatic sync means "Sync now" is rarely needed. No action depends on a swipe or long press.

## Signature moment: the ink sets

Scans made offline sit as half-filled cells. When signal returns they fill to the top from left to right, and one stops
as a red bar. It explains the whole project without a caption.

**Setup**: `D-1003` open on the phone, two boxes already received, and the box it shares with `D-1001` still free. After
the phone goes offline, a second client receives that shared box in `D-1001`. The seed needs at least five boxes in
`D-1003`.

| Time | On screen |
|---|---|
| 0.0 s | Delivery, offline. Solid ink bar: `Offline`. "2 of 6 received". Tap "Scan boxes" |
| 1.5 s | Scan. First code. Blue panel `Saved. Pending`, and a cell rises to half |
| 3.0 s | Second code, second cell |
| 4.5 s | Third code, the shared box. Third cell. Nothing hints at the conflict, because the phone cannot know |
| 6.0 s | Back to Delivery. Bar: `Offline · 3 pending`. Hold for one second |
| 7.5 s | Network returns. The bar turns from ink to white: `Sending 3 scans` |
| Result applied | Cells 1 and 2 rise to full, 60 ms apart, 240 ms each. Cell 3 becomes the red bar at its turn |
| Same instant | "4 of 6 received", bar `Online · 1 rejected`, and the rejected row appears with its reason |
| +2.5 s | Hold on the final frame, then loop |

Record the real app and real sync. Trimming waiting time is fine; staging the result is not. No sound, confetti or
success screen: the filled label is the reward. Choose the final frame as the README poster.

## References

Studied on 2026-12-29 from public pages, for principles only. No code, asset, palette or layout was copied. "Measured"
means computed styles read in a headless browser; everything else is what the page says or shows.

| Reference | Observed | Why it works | What we take |
|---|---|---|---|
| [Scandit: Scanning at scale](https://www.scandit.com/blog/scanning-at-scale-ux-insights/) and [SparkScan](https://docs.scandit.com/sdks/ios/sparkscan/intro/) | Three stated rules: large touch area, help with aiming, unmissable feedback by sight, sound and touch. A 150 ms pause after feedback stopped users saying it "scans too fast" | Attention is on the box, not the phone | Solid full-width result panel that stays, vibration, continuous scanning, 72 dp action |
| [Google Open Health Stack: offline and sync](https://developers.google.com/open-health-stack/design/offline-sync-guideline) | The offline example is grey and the red one is marked wrong. Failure is pale yellow. Last sync time and "Sync now" sit together. Retry countdowns are discouraged | Health workers offline all day should not feel at fault | Offline has its own neutral look, failure a different one. Reassure, show last sync, no countdown |
| [web.dev: offline UX](https://web.dev/articles/offline-ux-design-guidelines) | Advises combining words, icons and color, and says non-technical audiences often misunderstand "offline" | A connection word alone does not say whether work is safe | The bar pairs "Offline" with the count and "Saved on this phone" |
| [ODK Collect: filling forms](https://docs.getodk.org/collect-filling-forms/) | The button says "Send" online with automatic sending, otherwise "Finalize". Finalized forms wait under "Ready to send" | Words describe where the record really is | Pending and Synced are separate, and "Saved" never implies "sent" |
| [GOV.UK: task list](https://design-system.service.gov.uk/components/task-list/) and [tag](https://design-system.service.gov.uk/components/tag/) | Measured at 390 px: 19 px text; "Incomplete" has a blue tint, "Completed" has no background. Their notes say this draws attention to what remains, and that users tried to press button-like statuses | Done items stop competing with open ones | Muted "Synced", sentence case, status labels that do not look pressable |
| Apple HIG: [accessibility](https://developer.apple.com/design/human-interface-guidelines/accessibility), [haptics](https://developer.apple.com/design/human-interface-guidelines/playing-haptics), [typography](https://developer.apple.com/design/human-interface-guidelines/typography) | 44 pt default control size, 4.5:1 for text up to 17 pt, shape as well as color, a haptic must keep one meaning, Body reaches 53 pt | The platform's users already know these rules | Shape plus word plus color, two distinct vibrations, reflow at large text |
| Material 3: [structure](https://m3.material.io/foundations/designing/structure), [snackbar](https://m3.material.io/components/snackbar/guidelines) | 48 x 48 dp targets (about 9 mm), 8 dp apart, larger for a wider range of users. Snackbar text must also be available inline | A brief message is easily missed | 48 dp floor, 64 to 72 dp for gloves, results stay in the page |

The box strip, the half-fill mark, the ink bar for offline and the weighted code ending are our own decisions. The 64 and
72 dp sizes are judgments too: no published glove-specific minimum was found, so T16 must test them.

## Conflicts and open points

| # | Point | Proposal |
|---|---|---|
| 1 | **Dark theme on Android needs `expo-system-ui`**, which `plan.md` does not list. The Expo docs say the setting is ignored without it in development builds | Add it in T02, which owns the lockfile, and set `userInterfaceStyle: 'automatic'` in `app.config.ts`. Otherwise Android stays light |
| 2 | Vibration may be silent on iOS while the camera runs | Check in T16. If silent, record it as a known limit |
| 3 | `tasks.md` T14 puts matches before missing boxes. This guide puts missing boxes first, because they need action | Accept, or swap two sections |
| 4 | The sign of the difference in grams is not defined | T03 defines it as packing list minus invoice. Screens turn it into "lighter" or "heavier" |
| 5 | `GET /deliveries` returns each box's `receivedAt`, but a barcode can be on two lists | Match on delivery and barcode. Otherwise the shared box looks received in both deliveries |
| 6 | One rejection rule covers a box scanned on this phone for any delivery, but the copy differs | `db.ts` (T09) returns the other delivery's ID with the refusal |
| 7 | Hiding "Scan boxes" on a closed delivery makes the "Delivery closed" refusal rare | Scan hides the input too once the phone knows. The refusal is left for a code sent just before that, and is checked by a unit test |
| 8 | A flashlight button and a scan sound would help in dim, noisy places. The spec has neither | Not added. The owner may decide after T16 |
| 9 | In dark mode the offline bar is a large, almost white area, which may be too bright in a dim aisle | Judge it on a phone in T16 |

**Data the screens need** from T03, T08, T09 and T10: product name, expected date, closing time and "closed with
differences" flag, rejection detail (time and delivery), last sync time, and a sync error *category*, not just text.

## Checklist for T17

**First look**
- [ ] At arm's length, a stranger can say within a second whether the last box was saved.
- [ ] The only hues on screen belong to a state. Buttons are ink.
- [ ] Each screen has one primary action and one obvious first thing to read.
- [ ] Nothing from "We avoid" has appeared.

**States**
- [ ] Every row of every state table has a screenshot, in light and dark.
- [ ] Offline, sync failed and rejected cannot be mistaken for each other in greyscale.
- [ ] Pending scans are never counted as received, and never disappear.
- [ ] "Saved" appears only after the write. A forced write failure shows "Not saved".
- [ ] Copy matches this file, including singular and plural.

**Size and reach**
- [ ] Every target is at least 48 dp, "Add box" 64, main actions 72, with 8 dp between neighbors.
- [ ] At 360 x 640 dp with the keyboard open, the result and the input are both visible.
- [ ] Largest iOS accessibility size and Android 200%: nothing is cut off, overlapping or unreachable.
- [ ] Landscape, display cutout, gesture bar and Android back all work.
- [ ] The main path works with the left thumb alone, the right thumb alone, and gloves [phone].

**Access**
- [ ] VoiceOver and TalkBack follow the order given for each screen [phone].
- [ ] Each scan result is announced once, including two identical refusals in a row [phone].
- [ ] Marks and the strip are not focusable. Rows read as one item. Sections are headings.
- [ ] Text contrast was sampled from screenshots and matches the table.

**Motion and touch**
- [ ] Fills animate only on a change, never on first display. Reduced motion shows the final state at once.
- [ ] Saved and refused feel different without looking, on Android and iOS, with the camera on [phone].
- [ ] The signature sequence plays from a real sync, and its text is correct from the first frame.
