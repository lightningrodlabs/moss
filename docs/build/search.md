# Making Your Tool Searchable

Moss has one search field for all Tools. When a user types in it, Moss asks every running Tool for items that match, and shows all hits in one list. Your Tool answers through a function that you pass to `WeaveClient.connect`.

`AppletServices` has two members for this:

| Member         | Called by          | Returns                                                             |
| -------------- | ------------------ | ------------------------------------------------------------------- |
| `searchAssets` | Moss 0.16 or later | Hits with a name, an icon, the matching text and the time of change |
| `search`       | All Moss versions  | A list of WALs                                                      |

A WAL (Weave Asset Locator) is the address of one item of a Tool. If your Tool has `searchAssets`, Moss 0.16 does not call `search`. Keep `search` if your Tool also supports an earlier Moss version. If your Tool has only `search`, Moss sends one `getAssetInfo` request for each hit, shows no matching text, and puts the hits last in the list.

## Implement `searchAssets`

In this example, `findNotes` stands for the code of your Tool that finds the items. It returns the most recent items first.

```ts
import { snippetAround, WeaveClient, type SearchAssetsFn } from '@theweave/api';

const searchAssets: SearchAssetsFn = async (
  appletClient,
  appletHash,
  weaveServices,
  searchFilter,
  options,
) => {
  const notes = await findNotes(appletClient, searchFilter);
  return notes.slice(0, options.limit).map((note) => {
    const snippet = snippetAround(note.text, searchFilter);
    return {
      wal: { hrl: [note.dnaHash, note.actionHash] },
      assetInfo: { name: note.title, icon_src: noteIcon },
      matches: snippet ? [{ snippet }] : undefined,
      // A Holochain action timestamp counts microseconds.
      lastModified: note.actionTimestamp / 1000,
    };
  });
};

const weaveClient = await WeaveClient.connect({
  creatables,
  getAssetInfo,
  search,
  searchAssets,
});
```

Return one hit for each item, not one hit for each match. Moss keeps one hit for each WAL.

A hit has these fields:

| Field          | Required | Content                                                           |
| -------------- | -------- | ----------------------------------------------------------------- |
| `wal`          | Yes      | The WAL of the item itself, without the position of the match     |
| `assetInfo`    | Yes      | The `name` and `icon_src` of the item                             |
| `matches`      | No       | The places in the content of the item where the text matched      |
| `matchCount`   | No       | The total number of matches, if it is more than `matches` holds   |
| `lastModified` | No       | The time of the last change, in milliseconds since the Unix epoch |

## Show the matching text

Each entry of `matches` describes one place where the text matched. Omit `matches` if only the name matched.

| Field         | Required | Content                                                                       |
| ------------- | -------- | ----------------------------------------------------------------------------- |
| `snippet`     | Yes      | The matching text in `match`, with the text around it in `before` and `after` |
| `label`       | No       | Where the match is, for example `'Comment'`                                   |
| `timestamp`   | No       | The time that part was written, in milliseconds since the Unix epoch          |
| `openContext` | No       | What your Tool needs to show the match                                        |

[`snippetAround(text, searchFilter)`](/api-reference/api/api.snippetaround) makes a snippet for the first match in a text and ignores case. It returns `undefined` if the text does not contain the filter.

Put the best match first. Moss shows the snippet of the first match below the name of the item. If the item has more matches, Moss shows their number, for example "+3 more".

## Open the item at the match

When the user opens a hit, Moss opens the WAL of the item. If the first match has an `openContext`, Moss sets it as the `context` of that WAL. Your Tool reads it in its asset view:

```ts
if (weaveClient.renderInfo.type === 'applet-view') {
  const { view } = weaveClient.renderInfo;
  if (view.type === 'asset') {
    const context = view.wal.context as { offset?: number } | undefined;
    if (context?.offset !== undefined) scrollTo(context.offset);
  }
}
```

Put the position of a match into `openContext`, not into `wal.context`. If the user copies the hit to the Pocket, Moss copies `wal` without the `openContext`. The Pocket then holds the item, not one position in it.

## Set the time of each hit

Moss lists the hits of all Tools together, the most recent first. The time of a hit is the newest of its `lastModified` and the `timestamp` values of its matches. A hit with no time comes after all hits that have one.

- Set at least `lastModified` on each hit.
- Set `timestamp` if the parts of an item have their own times, such as the messages of a chat thread.
- Divide a Holochain action timestamp by 1000, because it counts microseconds. Moss treats a time in the future as the current time, so a wrong unit puts old items at the top.

## Limits

Moss passes two limits in `options`. Use these values and not fixed numbers, because they can change.

| Option             | Value in Moss 0.16 | Meaning                                   |
| ------------------ | ------------------ | ----------------------------------------- |
| `limit`            | 50                 | The largest number of hits from one Tool  |
| `maxMatchesPerHit` | 5                  | The largest number of matches for one hit |

If more items match than `limit` allows, return the most recent ones, most recent first. If your Tool searches more than one cell, sort the items of all cells before you apply the limit.

Moss shortens long text. It keeps 30 characters of `before`, 120 of `match`, 80 of `after` and 80 of `label`.

## Speed and errors

Moss searches when the filter has two or more characters, and sends a new request after each change of the filter. Make sure that your Tool can answer several requests in a short time. Moss waits 20 seconds for an answer.

Moss keeps the hits of earlier searches and shows them until your Tool answers. If your Tool throws an error or gives no answer in time, the kept hits stay in the list.

## Test your search

1. Run your Tool with the `weave` CLI, as described in [Configure CLI](./configure-cli).
2. Create some items in your Tool.
3. Type two or more characters of an item in the search field of Moss.
4. Open the developer tools of the Moss window and read the console.

When all Tools answered, Moss writes a report to the console. It has one line for each Tool, the slowest first:

```
search "needle"
  Forum (uhCkk...)  ok  42ms  3 results
  Notes (uhCkk...)  timeout  20001ms  0 results  ...
```

The result of a Tool is one of these:

- `ok`: the Tool answered.
- `error`: the search function threw an error. The error text is at the end of the line.
- `timeout`: the Tool gave no answer in 20 seconds.
- `no-host`: the Tool had no running view that Moss can ask.

The [example Tool](https://github.com/lightningrodlabs/moss/blob/main/example/ui/index.html) implements both functions.
