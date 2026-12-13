# Hearth: Mention Popup, Pasted Images, File Sharing

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** In the Hearth (formerly the Foyer), a member can pick a person from an `@` popup, paste an image, and offer a file that others download only if they accept it.

**Architecture:** The input row moves out of `foyer-stream.ts` into its own element. Images travel inside the existing chat message. A file travels as a small offer in a chat message. The bytes then go to each accepting member in chunks, over the group's arbitrary remote-signal channel that peer Tool transfer already uses. No zome changes.

**Tech Stack:** TypeScript, LitElement, Shoelace, Holochain remote signals, IndexedDB, vitest, `@lit/localize`.

**Spec:** None. The requirements are Eric's request of 2026-12-13, restated here.

1. Typing `@` opens a popup to select a member, like Vines.
2. A pasted image is scaled to a reasonable size and sent.
3. The dictate button becomes a menu that also offers "Send file". Receivers see an offer. Bytes move only after a receiver accepts, in signal chunks, with a progress bar in place. When the sender is offline, the file cannot be received.

Tasks 2, 3 and 4–5 are independent features. Each can ship alone after Task 1.

## Decisions to review

| Decision                                                 | Reason                                                                         |
| -------------------------------------------------------- | ------------------------------------------------------------------------------ |
| The popup lists online members only                      | Offline members never receive the message                                      |
| A pasted image waits above the input until Send          | You can add text, or remove a wrong paste                                      |
| Images: longest side 1280 px, at most 300 KB             | Every online member receives the bytes without being asked                     |
| An animated GIF becomes a still image                    | Scaling goes through a canvas                                                  |
| Files: at most 100 MB                                    | The receiver assembles the file in memory                                      |
| The sender sees no download progress                     | Not requested; can come later                                                  |
| A file stays available while the sender's window is open | A reload loses access to the file, so receivers then see "No longer available" |

## Global Constraints

- Branch `feat/foyer-history`, or a branch stacked on it. Target `main`.
- Visible text says "Hearth". Internal names keep `foyer`. Never rename the `foyer` zome or role.
- No changes under `dnas/`.
- An older Moss must still show something readable for a message with an attachment.
- Moss-authored UI strings go through `msg()` and are translated in all eight XLIFF files, then `npx lit-localize build` in `src/renderer`.
- Colors come from `src/renderer/src/theme/tokens.css`; `yarn check:colors` must pass.
- Hover text is an `sl-tooltip`. Icon-only buttons have an `aria-label`.
- Comments explain intent, never earlier behavior. No new `any`. No attribution lines in commits.
- Before each commit: `yarn typecheck:web`, `yarn test:unit`, `yarn check:colors`, and `npx prettier --check` on the changed files. The two `lanBeacon/socket` tests fail only inside the Bash sandbox.

## Review Focus

- Adding a Tool replaces every `GroupStore`. A file offered before that must still be downloadable after it (Task 4, `FileShares` test; Task 5, two-agent check).
- A peer sends a hostile attachment, such as an SVG data URL, a huge image, or a file name with `../` or right-to-left override characters. It is dropped or cleaned, never rendered raw (Task 3 and Task 4, `parseAttachment`).
- Enter while the popup is open picks the member and does not send; Enter that confirms an IME composition does neither (Task 2).
- Nicknames with spaces, and one nickname that starts another: `@Anna` must not notify Ann (Task 2, `mentions`).
- The sender goes offline in the middle of a transfer: the progress bar ends in an error with Retry, not a permanent spinner (Task 4, stalled transfer test).

---

### Task 1: Move the input row into `foyer-input`

`foyer-stream.ts` is over 900 lines, and every feature here adds to the input.

**Files:**

- Create: `src/renderer/src/groups/elements/foyer-input.ts`
- Modify: `src/renderer/src/groups/elements/foyer-stream.ts`

**Interfaces:**

- Produces: element `<foyer-input>`, with `focusInput(): void`, dispatching `CustomEvent<FoyerDraft>('foyer-send')`, where `export type FoyerDraft = { text: string }`.

- [ ] **Step 1:** Move `.send-controls`, its CSS, `_msgInput`, the `ResizeObserver` stacking logic, `disabled`, the key handling and `appendDictation` into `FoyerInput`. After it dispatches `foyer-send`, the element clears itself and keeps focus.
- [ ] **Step 2:** Render `<foyer-input @foyer-send=...>` in `foyer-stream`. `sendMessage` becomes `sendDraft(draft: FoyerDraft): Promise<void>`.
- [ ] **Step 3:** Measure in the browser harness (esbuild bundle plus Playwright, real `FoyerStore`, fake client). At widths 200, 320 and 500 px, and with one-line and five-line text, the rects of the textarea and Send button equal those before the move.
- [ ] **Step 4:** Commit: `refactor(hearth): give the message input its own element`

---

### Task 2: Mention popup

**Files:**

- Create: `src/renderer/src/groups/elements/foyer-mentions.ts`, `foyer-mentions.test.ts`
- Modify: `foyer-input.ts`, `foyer-stream.ts` (passes the members), `src/renderer/src/groups/foyer.ts` (notification match)

**Interfaces:**

- Produces:

```ts
export type MentionMember = { agent: AgentPubKeyB64; nickname: string };
/** The text between an `@` and the caret, or undefined when no mention is being typed. */
export function mentionQuery(
  text: string,
  caret: number,
): { start: number; query: string } | undefined;
export function mentionCandidates(query: string, members: MentionMember[]): MentionMember[];
export function insertMention(
  text: string,
  caret: number,
  start: number,
  nickname: string,
): { text: string; caret: number };
export function mentions(text: string, nickname: string): boolean;
```

- `foyer-input` gains the property `members: MentionMember[]`.

- [ ] **Step 1: Write the failing tests**

```ts
// mentionQuery: the `@` must start the text or follow whitespace
expect(mentionQuery('hi @an', 6)).toEqual({ start: 3, query: 'an' });
expect(mentionQuery('@', 1)).toEqual({ start: 0, query: '' });
expect(mentionQuery('me@an', 5)).toBeUndefined();
expect(mentionQuery('@an\nx', 5)).toBeUndefined();
expect(mentionQuery('hi @an there', 6)).toEqual({ start: 3, query: 'an' });
// mentionCandidates: start of the nickname or of any word in it, any case,
// sorted by nickname, at most 8
expect(names(mentionCandidates('le', [annaLee, ben]))).toEqual(['Anna Lee']);
expect(names(mentionCandidates('anna l', [annaLee, ben]))).toEqual(['Anna Lee']);
expect(mentionCandidates('zz', [annaLee, ben])).toEqual([]);
// insertMention replaces the query, keeps the rest and adds one space
expect(insertMention('hi @an there', 6, 3, 'Anna Lee')).toEqual({
  text: 'hi @Anna Lee there',
  caret: 13,
});
expect(insertMention('@an', 3, 0, 'Ann')).toEqual({ text: '@Ann ', caret: 5 });
// mentions: whole nickname only
expect(mentions('hey @ANN!', 'Ann')).toBe(true);
expect(mentions('hey @Anna', 'Ann')).toBe(false);
expect(mentions('hey @Élodie', 'Élodie')).toBe(true);
expect(mentions('@undefined', '')).toBe(false);
```

- [ ] **Step 2:** Run `npx vitest run src/renderer/src/groups/elements/foyer-mentions`. Expected: FAIL, module not found.
- [ ] **Step 3:** Implement the four functions. `mentions` treats a following Unicode letter or number (`/[\p{L}\p{N}]/u`) as part of a longer name. Rerun: PASS.
- [ ] **Step 4:** In `foyer.ts`, replace the `includes('@' + myNickName)` test with `mentions(...)`. A member without a profile is never mentioned.
- [ ] **Step 5:** In `foyer-stream`, build `members` from `groupStore.allProfiles` and `peerStatuses()`. Include status other than `offline`, and exclude yourself and members without a profile.
- [ ] **Step 6:** In `foyer-input`, render the popup as a `role="listbox"` directly above the textarea, each row an `agent-avatar` (size 20) and the nickname. It opens when `mentionQuery` returns a value and there is at least one candidate. Up and Down move, Enter and Tab select, Escape closes until the next `@`, and a click selects. Use `mousedown` with `preventDefault` so the textarea keeps focus. Ignore keys while `e.isComposing`. Set `aria-activedescendant` on the native textarea.
- [ ] **Step 7:** Check in the harness with three members: `@a` then Enter inserts the name and sends nothing; a second Enter sends; Escape then Enter sends the literal text. At 200 px wide, the popup rect lies inside the Hearth panel.
- [ ] **Step 8:** Translate new strings, then commit: `feat(hearth): select a member to mention from a popup`

---

### Task 3: Paste images

**Files:**

- Create: `src/renderer/src/groups/foyer-attachment.ts`, `foyer-attachment.test.ts`, `src/renderer/src/groups/foyer-image-store.ts`, `src/renderer/src/groups/elements/scale-image.ts`, `scale-image.test.ts`
- Modify: `stream.ts`, `foyer.ts`, `foyer-history.ts`, `foyer-history-storage.ts`, `foyer-input.ts`, `foyer-stream.ts`

**Interfaces:**

- Produces:

```ts
// foyer-attachment.ts
export type ImageAttachment = { kind: 'image'; dataUrl: string; width: number; height: number };
export type Attachment = ImageAttachment; // Task 4 adds FileOffer
export const MAX_IMAGE_DATA_URL_LENGTH = 500_000;
/** Returns undefined for anything malformed; peers are not trusted. */
export function parseAttachment(value: unknown): Attachment | undefined;
/** Message text that an older Moss shows when the sender wrote none. */
export function fallbackText(attachment: Attachment): string; // '[image]'

// scale-image.ts
export const MAX_IMAGE_SIDE = 1280;
export const MAX_IMAGE_BYTES = 300_000;
export function fitWithin(
  width: number,
  height: number,
  max: number,
): { width: number; height: number };
export async function scaleImage(blob: Blob): Promise<ImageAttachment>;

// foyer-image-store.ts
export interface FoyerImageStore {
  put(group: DnaHashB64, created: number, image: ImageAttachment): Promise<void>;
  get(group: DnaHashB64, created: number): Promise<ImageAttachment | undefined>;
  keepOnly(group: DnaHashB64, created: number[]): Promise<void>;
}
export function indexedDbImageStore(): FoyerImageStore;
```

- `Msg` becomes `{ created: number; text: string; attachment?: Attachment }`.
- `FoyerDraft` becomes `{ text: string; attachment?: Attachment }`.
- `StoredFoyer` messages gain `hasImage?: true`. The image itself goes to IndexedDB, because `localStorage` holds about 5 MB for all Moss settings together.

- [ ] **Step 1: Write the failing tests**

```ts
const ok = { kind: 'image', dataUrl: 'data:image/webp;base64,AAAA', width: 10, height: 5 };
expect(parseAttachment(ok)).toEqual(ok);
expect(parseAttachment({ ...ok, dataUrl: 'data:image/svg+xml;base64,AAAA' })).toBeUndefined();
expect(parseAttachment({ ...ok, dataUrl: 'https://example.org/x.png' })).toBeUndefined();
expect(
  parseAttachment({ ...ok, dataUrl: 'data:image/png;base64,' + 'A'.repeat(500_000) }),
).toBeUndefined();
expect(parseAttachment({ ...ok, width: -1 })).toBeUndefined();
expect(parseAttachment({ kind: 'other' })).toBeUndefined();
expect(fitWithin(4000, 3000, 1280)).toEqual({ width: 1280, height: 960 });
expect(fitWithin(300, 200, 1280)).toEqual({ width: 300, height: 200 });
expect(fitWithin(5000, 2, 1280)).toEqual({ width: 1280, height: 1 });
```

In `foyer-history.test.ts`, with an in-memory `FoyerImageStore`:

- `restores a message with its image after a reload`
- `shows the fallback text when the image is missing from the store`
- `removes the image when its message expires`
- `the JSON written to storage contains no data URL`

- [ ] **Step 2:** Run both test files. Expected: FAIL.
- [ ] **Step 3:** Implement. Accept only `image/webp`, `image/png` and `image/jpeg`. `scaleImage` uses `createImageBitmap` and a canvas, encodes WebP at quality 0.85, lowers quality by 0.1 to a minimum of 0.45, and then halves the dimensions until the blob is at most `MAX_IMAGE_BYTES`. Do not reuse `resizeAndExportImg`, which is fixed at 300 px.
- [ ] **Step 4:** In the `FoyerStore` signal handler, replace `payload.attachment` with the result of `parseAttachment` before `addMessageToStream`. A restored message gets its image when `get` resolves.
- [ ] **Step 5:** Delete images in `removeFoyerHistory` and `removeExpiredFoyerHistories`, so that leaving a group and the 24-hour limit cover them too.
- [ ] **Step 6:** In `foyer-input`, handle `paste`. If the clipboard has plain text, leave the default paste alone, because office programs put both text and a picture on the clipboard. Otherwise take the first `image/*` file, call `preventDefault`, scale it and show a 64 px preview with a Remove button. Send is enabled with an image and no text. If scaling fails, call `notifyError(msg('This image cannot be read'))`.
- [ ] **Step 7:** In `foyer-stream`, render the image at `max-width: 100%; max-height: 240px`, with `width` and `height` set so the stream does not jump. A click opens it at full size in an `sl-dialog`. Hide the text when it equals `fallbackText(attachment)`.
- [ ] **Step 8:** Check in the harness: paste a 4000×3000 PNG. The message sent is at most 420 KB as JSON, the image fits the panel at 200 px, and it returns after a page reload.
- [ ] **Step 9:** Translate, then commit: `feat(hearth): paste images into a message`

---

### Task 4: File transfer protocol

**Files:**

- Create: `src/renderer/src/groups/file-transfer/types.ts`, `file-shares.ts`, `file-shares.test.ts`, `download.ts`, `download.test.ts`
- Create: `src/renderer/src/groups/chunked-download.ts` (extracted)
- Modify: `src/renderer/src/groups/tool-transfer/requester.ts`, `foyer-attachment.ts`, `foyer-attachment.test.ts`, `shared/group-client/src/types.ts`, `group-store.ts`, `moss-store.ts`

**Interfaces:**

- Produces:

```ts
// foyer-attachment.ts
export type FileOffer = {
  kind: 'file';
  fileId: string;
  name: string;
  size: number;
  sha256: string;
};
export type Attachment = ImageAttachment | FileOffer;
export const MAX_FILE_BYTES = 100 * 1024 * 1024;

// shared/group-client/src/types.ts; GroupRemoteSignal gains
// { type: 'file-transfer'; payload: FileTransferMessage }
export type FileTransferMessage =
  | { kind: 'chunk-request'; transferId: string; fileId: string; from: AgentPubKey; index: number }
  | { kind: 'chunk'; transferId: string; index: number; bytes: Uint8Array }
  | { kind: 'unavailable'; transferId: string };

// file-transfer/types.ts
export const FILE_CHUNK_SIZE = 128 * 1024;
export interface FileTransferTransport {
  send(to: AgentPubKey, message: FileTransferMessage): Promise<void>;
  onMessage(listener: (message: FileTransferMessage) => void): () => void;
}

// chunked-download.ts: the worker loop of requestToolFromPeer, made generic
export function downloadChunks(o: {
  totalSize: number;
  chunkSize: number;
  window: number;
  signal?: AbortSignal;
  fetchChunk(index: number): Promise<Uint8Array>;
  onProgress(done: number, total: number): void;
}): Promise<Uint8Array>;

// file-shares.ts: one per group, owned by MossStore
export class FileShares {
  offer(file: File): Promise<FileOffer>; // throws when size > MAX_FILE_BYTES
  has(fileId: string): boolean;
  answer(message: FileTransferMessage, transport: FileTransferTransport): Promise<void>;
}

// download.ts
export type DownloadOptions = { chunkTimeoutMs: number; chunkAttempts: number; window: number };
export const DEFAULT_DOWNLOAD_OPTIONS = { chunkTimeoutMs: 30_000, chunkAttempts: 2, window: 4 };
export class FileUnavailableError extends Error {}
export function downloadFile(
  transport: FileTransferTransport,
  me: AgentPubKey,
  sender: AgentPubKey,
  offer: FileOffer,
  onProgress: (done: number, total: number) => void,
  signal: AbortSignal,
  options?: DownloadOptions,
): Promise<Uint8Array>;
```

- `MossStore.fileShares(groupDnaHash: DnaHash): FileShares` returns the same object for a group for the life of the window.
- `GroupStore.fileTransfer: FileTransferTransport`.

Why this channel: group signals carry raw bytes, while the foyer zome takes only a string, which adds a third to every chunk. Group signals do not prove who sent them. The offer does, because it arrives through the foyer zome with a verified sender and carries the SHA-256 that the result must match.

- [ ] **Step 1:** Extract `downloadChunks` from `requestToolFromPeer`. `npx vitest run src/renderer/src/groups/tool-transfer` still passes with its tests unchanged.
- [ ] **Step 2: Write the failing tests** with two ends joined by an in-memory transport:
  - `transfers a file of 3.5 chunks and reports progress 1/4 to 4/4`
  - `transfers an empty file`
  - `sends no chunk before one is requested`
  - `rejects a result whose sha256 differs from the offer`
  - `asks again for a chunk that was lost`
  - `fails when the sender stops answering` (short `chunkTimeoutMs`)
  - `fails at once with FileUnavailableError when the sender no longer has the file`
  - `answers unavailable when the file changed or was deleted on disk` (a `File` whose `slice().arrayBuffer()` rejects)
  - `stops requesting chunks after abort`
  - `keeps answering through a second transport` (the group store was replaced)
  - `ignores an index outside the file`
  - `refuses to offer a file over 100 MB`
  - `parseAttachment` rejects an offer with a negative, fractional or oversized `size`, or a `sha256` that is not 64 hex digits
  - `parseAttachment` cleans a name: `'../../a\u202egnp.exe'` becomes `'agnp.exe'`, an empty name becomes `'file'`, and a name is cut to 200 characters with its extension kept
- [ ] **Step 3:** Run `npx vitest run src/renderer/src/groups`. Expected: the new tests FAIL.
- [ ] **Step 4:** Implement. `fallbackText` for a file is `[file: <name>]`. `FileShares` keeps the `File` object and reads each chunk with `file.slice`, so an offered file is not held in memory. Hash with `crypto.subtle.digest`.
- [ ] **Step 5:** In `GroupStore`, route `file-transfer` signals to the listeners, and to `mossStore.fileShares(groupDnaHash).answer(...)` for `chunk-request`.
- [ ] **Step 6:** Tests PASS. Commit: `feat(hearth): transfer files between members in signal chunks`

---

### Task 5: Attach menu and file offers

**Files:**

- Create: `src/renderer/src/groups/elements/foyer-attach-menu.ts`, `foyer-file-offer.ts`, `src/renderer/src/groups/file-transfer/file-downloads.ts`, `file-downloads.test.ts`
- Create: `src/renderer/src/asr/dictation-controller.ts`
- Delete: `src/renderer/src/asr/dictation-button.ts` (only the Hearth uses it)
- Modify: `foyer-input.ts`, `foyer-stream.ts`, `group-store.ts`, `tests/e2e/screenshots/README.md`

**Interfaces:**

- Consumes: `FileShares`, `downloadFile`, `FileUnavailableError`, `FileOffer` from Task 4; `FoyerDraft` from Task 3.
- Produces:

```ts
export type DownloadState =
  | { state: 'offered' }
  | { state: 'downloading'; done: number; total: number }
  | { state: 'done'; bytes: Uint8Array }
  | { state: 'failed'; reason: 'interrupted' | 'unavailable' };
// One per GroupStore, so progress survives moving to another view and back.
export class FileDownloads {
  state(fileId: string): Readable<DownloadState>;
  accept(sender: AgentPubKey, offer: FileOffer): Promise<void>;
  cancel(fileId: string): void;
  cleanup(): void;
}
// dictation-controller.ts: the logic of MossDictationButton as a ReactiveController
export class DictationController implements ReactiveController {
  available: boolean;
  state: DictationState;
  toggle(): void;
}
```

- [ ] **Step 1: Write the failing tests** for `FileDownloads`:
  - `goes from offered to downloading to done`
  - `ignores a second accept while downloading`
  - `returns to offered after cancel`
  - `is failed/interrupted on a timeout and can be accepted again`
  - `is failed/unavailable when the sender no longer has the file`
  - `cleanup aborts running downloads`
- [ ] **Step 2:** Implement `FileDownloads`. Tests PASS.
- [ ] **Step 3:** Move the dictation logic into `DictationController`, including the stop when the view is hidden and the Transcription switch listener.
- [ ] **Step 4:** Build `foyer-attach-menu`: an `sl-dropdown` (`placement="top-end" hoist`) with a `mdiPlus` trigger labeled "Add to message", and the items "Send file" and "Dictate a message". The second item exists only while dictation is available. While dictation runs, the trigger is the pulsing stop button, so one click ends it. The trigger keeps the old button's size.
- [ ] **Step 5:** "Send file" opens a hidden `<input type="file">`. The chosen file shows as a chip (name, size, Remove) above the input. Send calls `fileShares.offer(file)` and sends the offer. A file over the limit calls `notifyError(msg('Files can be at most 100 MB'))`. One message carries one attachment, so choosing a file replaces a pasted image, and the reverse.
- [ ] **Step 6:** Build `foyer-file-offer` with properties `offer`, `sender`, `isMine`, `senderOnline`:

```
 report.pdf                 report.pdf                report.pdf
 2.4 MB                     ▓▓▓▓▓▓░░░░░░  48%         2.4 MB · Received
 [ Accept ]                 [ Cancel ]                [ Save ]
```

- Sender offline, or the group store replaced during a download: no progress bar, "Sender is offline" or "Interrupted", and Accept or Retry, disabled while the sender is offline.
- `unavailable`: "No longer available", with no button.
- Own offer: "Available while Moss is open", or "No longer shared" when `fileShares.has(fileId)` is false.
- A long name is shortened in the middle, so the extension is always visible.
- [ ] **Step 7:** When a download is done, save with an `<a download>` on a blob URL, then revoke the URL. Electron shows its own save dialog. Never open the file. "Save" repeats this while the bytes are in memory.
- [ ] **Step 8:** Check in the harness with two linked stores: each card state at 200 px and 320 px has `scrollWidth === clientWidth`.
- [ ] **Step 9:** Translate, then commit: `feat(hearth): offer files that members can accept`

---

### Task 6: Check with two real agents

Run `yarn tool-dev-example` (two agents). Record the result of each check in the PR.

- [ ] Reload agent 1 while agent 2 sends a message. It arrives, and no "You were away" line appears. (This is also the open check for the history work.)
- [ ] Mention agent 1 from the popup. Agent 1 gets the mention notification.
- [ ] Paste a screenshot. It appears for both agents and is still there after each reloads.
- [ ] Send a 20 MB file. No bytes move before Accept. The bar advances, the save dialog opens, and the saved file has the same SHA-256. Record the time taken.
- [ ] While that transfer runs, send chat messages both ways. They arrive without a noticeable delay, and neither agent shows as offline. If they do lag, lower `window` to 2.
- [ ] Offer a file, add a Tool on the sender, then accept. The download works.
- [ ] Quit the sender during a transfer. The receiver sees "Interrupted" in about one minute or less.
- [ ] Send a file and an image to a Moss of the previous release. It shows `[file: …]` and `[image]` and keeps working.
