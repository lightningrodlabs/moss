# Light/dark mode: color inventory

Snapshot of the literal colors in `src/renderer` and `libs/elements/src` at `900c14c4` (2026-12-10).
See [light-dark-mode.md](light-dark-mode.md) for the plan that uses it.

The scan reads CSS declarations and SVG attributes for `color`, `background`, `border*`, `outline`, `box-shadow`, `fill` and `stroke`.
It does not read colors that JavaScript builds at run time, colors inside image files, or `var()` references.
Phase 0 of the plan replaces this snapshot with a script.

## Literal values, by use count

| Value | Uses | Files | Properties |
|---|---|---|---|
| `white` | 118 | 48 | color 78, background 31, fill 5, border 3, stroke 1 |
| `black` | 69 | 30 | color 40, background 8, border 8, box-shadow 7, fill 6 |
| `#fff` | 54 | 13 | color 26, background 21, border 4, fill 2, stroke 1 |
| `#151a11` | 23 | 5 | color 14, fill 5, background 4 |
| `#666` | 16 | 5 | color 15, border 1 |
| `#7461eb` | 14 | 3 | background 8, border 4, fill 2 |
| `#e0eed5` | 14 | 9 | background 12, color 2 |
| `#000` | 11 | 3 | color 9, background 2 |
| `#ffffff` | 11 | 4 | color 7, background 4 |
| `#2e7d32` | 8 | 3 | stroke 4, color 2, fill 2 |
| `#ddd` | 7 | 6 | border 7 |
| `#6b6b6b` | 6 | 6 | box-shadow 4, stroke 1, color 1 |
| `#89d6aa` | 6 | 4 | color 4, border 2 |
| `#999` | 6 | 3 | color 4, border 2 |
| `#9d90f7` | 6 | 2 | color 4, background 2 |
| `gray` | 6 | 6 | background 3, color 2, border 1 |
| `#142510` | 5 | 4 | color 4, background 1 |
| `#224b21` | 5 | 2 | background 5 |
| `#c44` | 5 | 1 | color 5 |
| `#ccc` | 5 | 5 | border 3, background 2 |
| `#f5f5f5` | 5 | 5 | background 5 |
| `blue` | 5 | 3 | color 4, background 1 |
| `rgba(0,0,0,0.3)` | 5 | 5 | box-shadow 2, background 2, color 1 |
| `#444` | 4 | 3 | color 3, border 1 |
| `#51ed18` | 4 | 1 | border 2, box-shadow 1, background 1 |
| `#555` | 4 | 3 | color 4 |
| `#8595bf` | 4 | 1 | border 3, background 1 |
| `#aaa` | 4 | 4 | border 2, color 2 |
| `#e4e4e4` | 4 | 4 | background 4 |
| `#e5e5e5` | 4 | 1 | border 2, background 2 |
| `#e7eec4` | 4 | 3 | color 4 |
| `#f5f5f3` | 4 | 4 | background 4 |
| `green` | 4 | 2 | border 2, background 2 |
| `red` | 4 | 4 | color 2, background 2 |
| `rgba(21,26,17,0.6)` | 4 | 2 | color 4 |
| `#1cb4ef` | 3 | 2 | outline 3 |
| `#2eb2d7` | 3 | 3 | background 3 |
| `#324d47` | 3 | 3 | color 3 |
| `#4caf50` | 3 | 2 | color 1, background 1, border 1 |
| `#6200ea` | 3 | 2 | color 3 |
| `#778355` | 3 | 2 | border 3 |
| `#7fd3eb` | 3 | 3 | background 3 |
| `#888` | 3 | 2 | color 3 |
| `#8a8a8a` | 3 | 2 | stroke 3 |
| `#e65100` | 3 | 3 | background 3 |
| `#e6eeff` | 3 | 2 | background 3 |
| `#eff7ea` | 3 | 2 | background 3 |
| `#f4f4f4` | 3 | 1 | background 3 |
| `#ffaaaa` | 3 | 3 | background 3 |
| `orange` | 3 | 3 | outline 3 |
| `rgba(0,0,0,0.15)` | 3 | 3 | box-shadow 3 |
| `rgba(0,0,0,0.2)` | 3 | 2 | background 2, border 1 |
| `rgba(0,0,0,0.4)` | 3 | 3 | color 2, background 1 |
| `rgba(0,0,0,0.6)` | 3 | 3 | color 2, background 1 |
| `rgba(0,0,0,0.8)` | 3 | 3 | background 3 |
| `rgba(21,26,17,0.5)` | 3 | 1 | background 2, border 1 |
| `rgba(255,255,255,0.1)` | 3 | 3 | background 3 |
| `#03004c` | 2 | 1 | border 2 |
| `#07cd07` | 2 | 2 | color 2 |
| `#102520` | 2 | 1 | background 1, border 1 |
| `#283c70` | 2 | 1 | background 1, color 1 |
| `#345d9c41` | 2 | 1 | background 2 |
| `#3a3530` | 2 | 1 | color 2 |
| `#3a622d` | 2 | 2 | box-shadow 1, background 1 |
| `#455b36` | 2 | 1 | background 2 |
| `#4b97ee` | 2 | 1 | background 2 |
| `#607c02` | 2 | 1 | border 1, background 1 |
| `#689d19` | 2 | 1 | background 2 |
| `#7461eb33` | 2 | 1 | background 2 |
| `#87d11a4f` | 2 | 2 | background 2 |
| `#8b3a3a` | 2 | 1 | border 1, color 1 |
| `#97b6ff5e` | 2 | 1 | box-shadow 1, background 1 |
| `#9c27b0` | 2 | 1 | color 2 |
| `#9fb0ff` | 2 | 1 | background 2 |
| `#a00101` | 2 | 1 | color 2 |
| `#a1f374` | 2 | 2 | background 2 |
| `#a86f00` | 2 | 2 | color 1, fill 1 |
| `#b000007c` | 2 | 2 | background 2 |
| `#bac9af` | 2 | 2 | background 1, fill 1 |
| `#c33` | 2 | 1 | border 1, color 1 |
| `#c35c1d` | 2 | 2 | color 2 |
| `#c62828` | 2 | 2 | color 1, fill 1 |
| `#c8ffaa` | 2 | 2 | background 2 |
| `#dbdbdb` | 2 | 2 | background 2 |
| `#dbe755` | 2 | 1 | background 1, border 1 |
| `#e6e3fc` | 2 | 1 | color 2 |
| `#eee` | 2 | 1 | border 2 |
| `#f0f0f0` | 2 | 1 | background 2 |
| `#f4fed6` | 2 | 2 | background 2 |
| `#ff9800` | 2 | 1 | color 2 |
| `#ffffff84` | 2 | 2 | background 2 |
| `rgb(0,0,0,0.2)` | 2 | 2 | background 2 |
| `rgba(0,0,0,0.04)` | 2 | 2 | background 2 |
| `rgba(0,0,0,0.05)` | 2 | 2 | background 2 |
| `rgba(0,0,0,0.06)` | 2 | 2 | background 2 |
| `rgba(0,0,0,0.08)` | 2 | 2 | background 2 |
| `rgba(0,0,0,0.1)` | 2 | 2 | background 2 |
| `rgba(0,0,0,0.12)` | 2 | 2 | background 1, border 1 |
| `rgba(0,0,0,0.35)` | 2 | 1 | background 1, box-shadow 1 |
| `rgba(0,0,0,0.40)` | 2 | 1 | color 2 |
| `rgba(116,97,235,0.3)` | 2 | 2 | background 2 |
| `rgba(137,214,188,0.3)` | 2 | 2 | background 2 |
| `rgba(21,26,17,0.1)` | 2 | 1 | background 2 |
| `rgba(21,26,17,0.3)` | 2 | 2 | border 1, box-shadow 1 |
| `rgba(21,26,17,0.7)` | 2 | 1 | background 2 |
| `rgba(255,255,255,0.3)` | 2 | 2 | background 1, color 1 |
| `rgba(255,255,255,0.5)` | 2 | 2 | border 1, background 1 |
| `rgba(255,255,255,0.7)` | 2 | 2 | background 2 |
| `rgba(255,255,255,0.8)` | 2 | 1 | background 2 |
| `#0000001f` | 1 | 1 | box-shadow 1 |
| `#000000a9` | 1 | 1 | background 1 |
| `#000723` | 1 | 1 | background 1 |
| `#002c1d` | 1 | 1 | background 1 |
| `#00346e` | 1 | 1 | background 1 |
| `#00b728` | 1 | 1 | background 1 |
| `#00bcd4` | 1 | 1 | color 1 |
| `#00ff2a` | 1 | 1 | background 1 |
| `#042007b4` | 1 | 1 | box-shadow 1 |
| `#08230e` | 1 | 1 | color 1 |
| `#111` | 1 | 1 | color 1 |
| `#145cae` | 1 | 1 | background 1 |
| `#193423de` | 1 | 1 | background 1 |
| `#1a1a2e` | 1 | 1 | background 1 |
| `#1c251e` | 1 | 1 | background 1 |
| `#1e3300` | 1 | 1 | background 1 |
| `#1e3b25` | 1 | 1 | background 1 |
| `#203923` | 1 | 1 | background 1 |
| `#2196f3` | 1 | 1 | color 1 |
| `#232d53` | 1 | 1 | background 1 |
| `#24ee09` | 1 | 1 | color 1 |
| `#2a2a2a` | 1 | 1 | border 1 |
| `#2c3a1c` | 1 | 1 | background 1 |
| `#2c4a25` | 1 | 1 | color 1 |
| `#2e1a1a` | 1 | 1 | background 1 |
| `#324d4781` | 1 | 1 | background 1 |
| `#334128` | 1 | 1 | border 1 |
| `#355dfa` | 1 | 1 | background 1 |
| `#388e3c` | 1 | 1 | background 1 |
| `#3a528f` | 1 | 1 | background 1 |
| `#3a5a3c` | 1 | 1 | background 1 |
| `#3f3f46` | 1 | 1 | color 1 |
| `#44d944` | 1 | 1 | background 1 |
| `#4c461b` | 1 | 1 | background 1 |
| `#4c6a3961` | 1 | 1 | background 1 |
| `#4c8cf5` | 1 | 1 | color 1 |
| `#525252` | 1 | 1 | box-shadow 1 |
| `#527a22` | 1 | 1 | background 1 |
| `#5804a8` | 1 | 1 | box-shadow 1 |
| `#588121` | 1 | 1 | background 1 |
| `#5a5550` | 1 | 1 | color 1 |
| `#616161` | 1 | 1 | background 1 |
| `#664d03` | 1 | 1 | color 1 |
| `#757575` | 1 | 1 | background 1 |
| `#7a0000` | 1 | 1 | color 1 |
| `#7a7a7a` | 1 | 1 | background 1 |
| `#7d7438` | 1 | 1 | color 1 |
| `#808080` | 1 | 1 | box-shadow 1 |
| `#856404` | 1 | 1 | color 1 |
| `#858381` | 1 | 1 | color 1 |
| `#990606` | 1 | 1 | background 1 |
| `#9a9a9a` | 1 | 1 | border 1 |
| `#9b7429` | 1 | 1 | background 1 |
| `#9cb0e1` | 1 | 1 | background 1 |
| `#9fa9c1` | 1 | 1 | background 1 |
| `#a5a5a5` | 1 | 1 | background 1 |
| `#a9ea03a2` | 1 | 1 | background 1 |
| `#aa4444` | 1 | 1 | border 1 |
| `#ababab` | 1 | 1 | box-shadow 1 |
| `#b00` | 1 | 1 | color 1 |
| `#b0b0b0` | 1 | 1 | color 1 |
| `#b1bedf` | 1 | 1 | background 1 |
| `#b23a3a` | 1 | 1 | background 1 |
| `#b70000` | 1 | 1 | background 1 |
| `#b7962b` | 1 | 1 | background 1 |
| `#bf0000` | 1 | 1 | color 1 |
| `#c0392b` | 1 | 1 | background 1 |
| `#c2f2c1` | 1 | 1 | color 1 |
| `#c3ffc7` | 1 | 1 | color 1 |
| `#c7e0c0` | 1 | 1 | background 1 |
| `#c8a96e` | 1 | 1 | border 1 |
| `#cdcdcd` | 1 | 1 | background 1 |
| `#d1d1d1` | 1 | 1 | background 1 |
| `#d3f37479` | 1 | 1 | background 1 |
| `#d4dfcf` | 1 | 1 | background 1 |
| `#d9d9d9` | 1 | 1 | background 1 |
| `#e0e0e0` | 1 | 1 | background 1 |
| `#e1eed2` | 1 | 1 | color 1 |
| `#e1eed4` | 1 | 1 | color 1 |
| `#e3e3e3` | 1 | 1 | border 1 |
| `#e3efd4` | 1 | 1 | background 1 |
| `#e4e4e7` | 1 | 1 | background 1 |
| `#e4f3e5` | 1 | 1 | background 1 |
| `#e7eeff` | 1 | 1 | background 1 |
| `#e91e63` | 1 | 1 | color 1 |
| `#eaabab` | 1 | 1 | background 1 |
| `#eacbff83` | 1 | 1 | background 1 |
| `#ed3c3c` | 1 | 1 | background 1 |
| `#f0f4ff` | 1 | 1 | background 1 |
| `#f0f59d` | 1 | 1 | background 1 |
| `#f2ffd8` | 1 | 1 | background 1 |
| `#f44336` | 1 | 1 | color 1 |
| `#f57373` | 1 | 1 | background 1 |
| `#fbffe7` | 1 | 1 | background 1 |
| `#fcd200` | 1 | 1 | background 1 |
| `#fcee2d` | 1 | 1 | background 1 |
| `#fee` | 1 | 1 | background 1 |
| `#ff0000` | 1 | 1 | background 1 |
| `#ff5722` | 1 | 1 | color 1 |
| `#ff8888` | 1 | 1 | color 1 |
| `#ffcc00` | 1 | 1 | background 1 |
| `#ffdbdb` | 1 | 1 | background 1 |
| `#ffdede` | 1 | 1 | background 1 |
| `#fff3cd` | 1 | 1 | background 1 |
| `#fff8e1` | 1 | 1 | background 1 |
| `#ffff` | 1 | 1 | background 1 |
| `#ffffff00` | 1 | 1 | background 1 |
| `#ffffff40` | 1 | 1 | background 1 |
| `grey` | 1 | 1 | color 1 |
| `rgb(102,157,90)` | 1 | 1 | background 1 |
| `rgb(127,111,82)` | 1 | 1 | background 1 |
| `rgb(178,200,90)` | 1 | 1 | background 1 |
| `rgb(200,208,224)` | 1 | 1 | background 1 |
| `rgba(0,0,0,0.07)` | 1 | 1 | border 1 |
| `rgba(0,0,0,0.25)` | 1 | 1 | box-shadow 1 |
| `rgba(0,0,0,0.32)` | 1 | 1 | box-shadow 1 |
| `rgba(0,0,0,0.5)` | 1 | 1 | color 1 |
| `rgba(0,0,0,0.75)` | 1 | 1 | background 1 |
| `rgba(1,1,1,16%)` | 1 | 1 | background 1 |
| `rgba(116,97,235,0)` | 1 | 1 | background 1 |
| `rgba(119,131,85,0.2)` | 1 | 1 | background 1 |
| `rgba(194,253,86,0.3)` | 1 | 1 | background 1 |
| `rgba(21,26,17,0.05)` | 1 | 1 | background 1 |
| `rgba(21,26,17,0.2)` | 1 | 1 | background 1 |
| `rgba(21,26,17,0.4)` | 1 | 1 | color 1 |
| `rgba(21,26,17,0.8)` | 1 | 1 | color 1 |
| `rgba(22,35,17,1.0)` | 1 | 1 | background 1 |
| `rgba(224,238,213,1)` | 1 | 1 | color 1 |
| `rgba(255,255,255,0.2)` | 1 | 1 | border 1 |
| `rgba(255,255,255,0.4)` | 1 | 1 | background 1 |
| `rgba(50,77,71,0.1)` | 1 | 1 | background 1 |
| `rgba(50,77,71,0.2)` | 1 | 1 | background 1 |
| `rgba(50,77,71,1)` | 1 | 1 | color 1 |
| `rgba(57,67,51,1)` | 1 | 1 | background 1 |
| `rgba(76,175,80,0.1)` | 1 | 1 | background 1 |
| `rgba(84,109,69,1)` | 1 | 1 | background 1 |
| `rgba(96,124,4,.50)` | 1 | 1 | border 1 |
| `rgba(96,124,4,1.0)` | 1 | 1 | background 1 |
| `yellow` | 1 | 1 | background 1 |

## Literal colors per file

| File | Literal colors |
|---|---|
| `src/renderer/src/self/home/welcome-view/welcome-view.ts` | 124 |
| `src/renderer/src/shared-styles.ts` | 35 |
| `src/renderer/src/app/debugging-panel/debugging-panel.ts` | 33 |
| `src/renderer/src/app/main-dashboard.ts` | 31 |
| `src/renderer/src/groups/elements/foyer-stream.ts` | 27 |
| `src/renderer/src/groups/elements/dashboard-styles.ts` | 26 |
| `src/renderer/src/splashscreen.ts` | 21 |
| `src/renderer/src/tool-library/elements/curation-list-manager.ts` | 19 |
| `src/renderer/src/app/navigation/group-area-sidebar.ts` | 19 |
| `src/renderer/src/groups/elements/group-home.ts` | 18 |
| `src/renderer/src/tool-library/tool-library.ts` | 14 |
| `src/renderer/src/self/home/activity-view/activity-view.ts` | 14 |
| `src/renderer/src/groups/elements/settings/danger-zone.ts` | 14 |
| `src/renderer/src/app/design-feedback/area-selector.ts` | 14 |
| `src/renderer/src/app/debugging-panel/app-debugging-details.ts` | 13 |
| `libs/elements/src/elements/wal-embed.ts` | 13 |
| `src/renderer/src/layout/views/asset-view.ts` | 12 |
| `src/renderer/src/groups/elements/group-peers-status.ts` | 11 |
| `src/renderer/src/assets/assets-graph/assets-graph.ts` | 11 |
| `src/renderer/src/ui/icons.ts` | 9 |
| `src/renderer/src/moss-app.ts` | 9 |
| `src/renderer/src/groups/elements/sync-status-visuals.ts` | 9 |
| `src/renderer/src/assets/pocket/wal-created-element.ts` | 9 |
| `src/renderer/src/tool-library/elements/installable-tools.ts` | 8 |
| `src/renderer/src/self/home/welcome-view/elements/notification-card.ts` | 8 |
| `src/renderer/src/self/home/activity-view/activity-asset.ts` | 8 |
| `src/renderer/src/assets/pocket/wal-element.ts` | 8 |
| `src/renderer/src/self/settings/danger-zone-settings.ts` | 7 |
| `src/renderer/src/self/home/welcome-view/elements/feed-element.ts` | 7 |
| `src/renderer/src/groups/elements/sync-mesh-icon.ts` | 7 |
| `src/renderer/src/assets/pocket/draggable-pocket.ts` | 7 |
| `src/renderer/src/applets/elements/applet-settings-card.ts` | 7 |
| `src/renderer/src/about.ts` | 7 |
| `src/renderer/src/assets/pocket/pocket-drop.ts` | 6 |
| `src/renderer/src/assets/asset-tags/tag-selection-dialog.ts` | 6 |
| `src/renderer/src/applets/elements/base-applet-settings-card.ts` | 6 |
| `src/renderer/src/app/debugging-panel/state-dump.ts` | 6 |
| `src/renderer/src/app/debugging-panel/dht-op-detail.ts` | 6 |
| `libs/elements/src/elements/select-asset-menu.ts` | 6 |
| `src/renderer/src/screenarea.ts` | 5 |
| `src/renderer/src/groups/elements/sync-radar-icon.ts` | 5 |
| `src/renderer/src/assets/pocket/overlay-pocket.ts` | 5 |
| `src/renderer/src/app/navigation/applet-sidebar-button.ts` | 5 |
| `src/renderer/src/ui/moss-select-avatar.ts` | 4 |
| `src/renderer/src/ui/moss-select-avatar-fancy.ts` | 4 |
| `src/renderer/src/self/settings/services/service-styles.ts` | 4 |
| `src/renderer/src/self/home/activity-view/notification-asset.ts` | 4 |
| `src/renderer/src/groups/elements/groups-for-tool.ts` | 4 |
| `src/renderer/src/groups/elements/applet-detail-card.ts` | 4 |
| `src/renderer/src/assets/pocket/wal-pocket.ts` | 4 |
| `src/renderer/src/assets/pocket/pocket-search.ts` | 4 |
| `src/renderer/src/asr/dictation-button.ts` | 4 |
| `src/renderer/src/app/navigation/groups-sidebar.ts` | 4 |
| `src/renderer/src/app/design-feedback/feedback-issue-card-styles.ts` | 4 |
| `src/renderer/src/ui/info-about-styles.ts` | 3 |
| `src/renderer/src/self/profile/moss-create-profile.ts` | 3 |
| `src/renderer/src/selectmediasource.ts` | 3 |
| `src/renderer/src/groups/elements/members/agent-permission-button.ts` | 3 |
| `src/renderer/src/groups/elements/invite/select-group.ts` | 3 |
| `src/renderer/src/groups/elements/group-applets.ts` | 3 |
| `src/renderer/src/audio-sources/audio-source-chips.ts` | 3 |
| `src/renderer/src/assets/pocket/search-result-element.ts` | 3 |
| `src/renderer/src/assets/pocket/pocket.ts` | 3 |
| `src/renderer/src/app/navigation/sidebar-button.ts` | 3 |
| `src/renderer/src/app/navigation/group-sidebar-button.ts` | 3 |
| `src/renderer/src/app/debugging-panel/cell-details.ts` | 3 |
| `libs/elements/src/elements/wal-to-pocket.ts` | 3 |
| `libs/elements/src/elements/share-wal.ts` | 3 |
| `src/renderer/src/ui/moss-dialog.ts` | 2 |
| `src/renderer/src/tool-library/libraryStyles.ts` | 2 |
| `src/renderer/src/tool-library/elements/library-tool-details.ts` | 2 |
| `src/renderer/src/tool-library/elements/install-tool-dialog.ts` | 2 |
| `src/renderer/src/groups/elements/settings/tool-settings-styles.ts` | 2 |
| `src/renderer/src/groups/elements/invite/local-network-invite.ts` | 2 |
| `src/renderer/src/groups/elements/group-container.ts` | 2 |
| `src/renderer/src/applets/elements/applet-logo.ts` | 2 |
| `src/renderer/src/applets/elements/applet-logo-raw.ts` | 2 |
| `src/renderer/src/app/dialogs/local-network-join.ts` | 2 |
| `src/renderer/src/app/design-feedback/feedback-dialog.ts` | 2 |
| `src/renderer/src/app/design-feedback/design-feedback-controller.ts` | 2 |
| `src/renderer/about.html` | 2 |
| `src/renderer/src/walwindow.ts` | 1 |
| `src/renderer/src/ui/tab-group.ts` | 1 |
| `src/renderer/src/ui/language-picker.ts` | 1 |
| `src/renderer/src/ui/copy-hash.ts` | 1 |
| `src/renderer/src/tool-library/elements/install-tool-duplicate-warning.ts` | 1 |
| `src/renderer/src/self/settings/services/asr-model-list.ts` | 1 |
| `src/renderer/src/self/settings/notification-settings.ts` | 1 |
| `src/renderer/src/self/settings/moss-settings.ts` | 1 |
| `src/renderer/src/self/settings/language-settings.ts` | 1 |
| `src/renderer/src/layout/views/view-frame.ts` | 1 |
| `src/renderer/src/groups/elements/settings/inactive-tools.ts` | 1 |
| `src/renderer/src/groups/elements/groups-for-applet.ts` | 1 |
| `src/renderer/src/groups/elements/group-logo.ts` | 1 |
| `src/renderer/src/groups/elements/entry-title.ts` | 1 |
| `src/renderer/src/groups/elements/dashboard-tile-utils.test.ts` | 1 |
| `src/renderer/src/custom-views/elements/edit-custom-view.ts` | 1 |
| `src/renderer/src/app/design-feedback/feedback-history.ts` | 1 |
| `src/renderer/splashscreen.html` | 1 |
| `src/renderer/selectmediasource.html` | 1 |
| `src/renderer/index.html` | 1 |
