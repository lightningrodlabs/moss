import { memoryStorage } from './storage';
import { storageSuite } from './storage-suite';

storageSuite('memory', async () => {
  const clock = { now: 1_000_000 };
  return { storage: memoryStorage(() => clock.now), clock };
});
