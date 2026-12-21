# Publishing a Tool

To publish a Tool in Moss it needs to be referenced from two web2-hosted JSON files:

1. A **Tool list** &mdash; published by a developer collective, listing the Tools they maintain and their versions.
2. A **Curation list** &mdash; published by a curator, picking which Tools (from one or more Tool lists) to recommend to users.

A user adds a curation list URL to the Library in Moss, and Moss fetches the curation list, then fetches each referenced Tool list, and displays the curated Tools.

If your Tool has settings that must be chosen when it is added to a group, declare them as [install options](./tool-install-options.md) in its `weave.config.json`.

## The Tool List

A Tool list is a JSON document published at a stable URL. It describes a developer collective and the Tools they maintain. Its shape is defined by the `DeveloperCollectiveToolList` type in `@theweave/moss-types`:

```typescript
import { defineDevCollectiveToolList } from '@theweave/moss-types';

export default defineDevCollectiveToolList({
  developerCollective: {
    id: 'my-collective', // MUST NOT change once published
    name: 'My Developer Collective',
    description: '...',
    contact: { website: '...', email: '...' },
    icon: 'data:image/png;base64,...',
  },
  tools: [
    {
      id: 'my-tool', // MUST NOT change once published
      versionBranch: '0.2', // MUST NOT change once published; all versions in a branch share one happ
      title: 'My Tool',
      subtitle: '...',
      description: '## Overview\n\n...\n\n## Features\n\n- ...',
      icon: 'data:image/png;base64,...',
      tags: [],
      versions: [
        {
          version: '0.2.0',
          url: 'https://.../my-tool-0.2.0.webhapp',
          hashes: { webhappSha256: '...', happSha256: '...', uiSha256: '...' },
          changelog: '...',
          releasedAt: 1700000000000,
        },
      ],
    },
  ],
});
```

Compute the three hashes with the Weave CLI, because Moss compares them with its own computation when a group member installs the Tool:

```bash
weave hash-webhapp <version> <path or URL of the .webhapp>
```

A `versionBranch` groups versions that can talk to each other: every version in a branch must keep the same `happSha256`. A build with a new DNA, such as a rebuild for a new Holochain version, goes under a new `versionBranch` in a new entry with the same `id`. See [Versions and Upgrading](./versions).

### Optional fields for My Moss

Two optional fields on a Tool entry tell Moss how the Tool relates to the My Moss page:

- `crossGroupView`: set it to `true` if the Tool shows one view of all of a user's installs of it on My Moss. Use the same value as `crossGroupView` in the Tool's `weave.config.json`. Moss reads the list before a Tool is installed, so the list must carry this value too. The Library marks such a Tool with the tag "Unified view available".
- `global`: set it for a Tool that has one public network for everyone, such as a public lobby. A user adds a global Tool to My Moss, not to a group. Give the public network seed as `global.networkSeed`.

```typescript
{
  id: 'my-lobby',
  versionBranch: '0.1',
  crossGroupView: true,
  global: { networkSeed: 'my-lobby-public-0.1' },
  // title, subtitle, description, icon, tags, versions as above
}
```

Every version in a `versionBranch` joins the network with the same `global.networkSeed`. If the DNA changes, put the new build in a new entry with a new `versionBranch`. That entry can have a new seed. Do not change the seed of a published entry, because users who installed it stay on the old network.

Moss 0.16 accepts the `global` field but cannot add a Tool to My Moss yet.

Once generated to JSON, host this file at a stable URL.

## The Curation List

A curation list points at one or more Tool lists and picks which Tools to surface. Its shape is defined by the `ToolCurations` type:

```typescript
import { defineCurationLists } from '@theweave/moss-types';

export default defineCurationLists({
  curator: {
    name: 'My Curator',
    description: '...',
    contact: { website: '...', email: '...' },
    icon: 'data:image/png;base64,...',
  },
  curationLists: {
    default: {
      name: 'Default',
      description: 'Recommended Tools',
      tags: [],
      tools: [
        {
          toolListUrl: 'https://my-collective.example.com/tool-list.json',
          toolId: 'my-tool',
          versionBranch: '0.2',
          tags: [],
        },
      ],
    },
  },
});
```

Generate this to JSON and host it at a stable URL.

A curation list can also offer color themes, in its optional field `themes`. See [Publishing a Theme](./publishing-a-theme).

### Reference example

The Lightningrod Labs curation list is open source and is a working example of both the Tool list and curation list patterns, including the build pipeline that generates the JSON files:

[https://github.com/lightningrodlabs/weave-tool-curation](https://github.com/lightningrodlabs/weave-tool-curation)

You can fork that repo as a starting point for your own curation list. The lists are kept per Moss version line; the `0.16/` folder holds the lists that Moss 0.16 reads, and its README describes the required shape of the `description` and `changelog` fields.

## Adding a Curation List to Moss

Once your curation list is hosted, anyone can add it to the Library in Moss:

1. In Moss, open the **Library**.
2. Click **Sources**.
3. Paste the URL of the curation list JSON and click **Add List**.

The Tools in that curation list will then appear in the Library and can be installed into groups.

## Get Your Tool on the LRL Curation List

Want your Tool to be discoverable by everyone using the default Moss curation list? Open a pull request against the Lightningrod Labs curation repo to add your Tool:

[https://github.com/lightningrodlabs/weave-tool-curation](https://github.com/lightningrodlabs/weave-tool-curation)

Your Tool list URL must already be hosted and stable. The PR adds an entry to the LRL curation list pointing at your Tool, and once merged it will appear in the Library for any Moss user with the LRL list installed (which is the default).
