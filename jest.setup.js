// Tests may never touch the network (CLAUDE.md rule 8). Inject a mock fetch instead.
global.fetch = () => {
  throw new Error('Live network access in tests is forbidden');
};
