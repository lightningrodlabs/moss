import { defineConfig } from './cli/defineConfig';

// Three groups that each hold an instance of the example Tool, to try its
// cross-group view and the group sidebar marks that follow it.
export default defineConfig({
  toolCurations: [],
  groups: [
    {
      name: 'Tennis Club',
      networkSeed: 'cross-group-tennis-8f2a',
      icon: { type: 'filesystem', path: './example/ui/tennis_club.png' },
      creatingAgent: { agentIdx: 1, agentProfile: { nickname: 'Gaston' } },
      joiningAgents: [],
      tools: [
        {
          name: 'Example Applet Hot Reload',
          instanceName: 'Example (Tennis Club)',
          registeringAgent: 1,
          joiningAgents: [],
        },
      ],
    },
    {
      name: 'Chess Club',
      networkSeed: 'cross-group-chess-3c71',
      icon: { type: 'filesystem', path: './example/ui/gaston.jpeg' },
      creatingAgent: { agentIdx: 1, agentProfile: { nickname: 'Gaston' } },
      joiningAgents: [],
      tools: [
        {
          name: 'Example Applet Hot Reload',
          instanceName: 'Example (Chess Club)',
          registeringAgent: 1,
          joiningAgents: [],
        },
      ],
    },
    {
      name: 'Garden Club',
      networkSeed: 'cross-group-garden-d94e',
      icon: { type: 'filesystem', path: './example/ui/marsupilami.jpeg' },
      creatingAgent: { agentIdx: 1, agentProfile: { nickname: 'Gaston' } },
      joiningAgents: [],
      tools: [
        {
          name: 'Example Applet Hot Reload',
          instanceName: 'Example (Garden Club)',
          registeringAgent: 1,
          joiningAgents: [],
        },
      ],
    },
  ],
  tools: [
    {
      name: 'Example Applet Hot Reload',
      subtitle: 'Just an Example',
      description: 'Just an example applet to show the various affordances of Moss',
      icon: { type: 'filesystem', path: './example/ui/icon.png' },
      source: {
        type: 'localhost',
        happPath: './example/workdir/example-applet.happ',
        uiPort: 8888,
      },
    },
  ],
});
