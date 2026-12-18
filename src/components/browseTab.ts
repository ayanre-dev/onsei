// A tab's button was tapped while that tab was already showing (D66, D76). The tab layout reports
// it; the screen decides what to do (Browse goes home or scrolls up; Home makes a new mix).

function signal(name: string) {
  const listeners = new Set<() => void>();
  return {
    on(l: () => void): () => void {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
    fire(): void {
      listeners.forEach((l) => {
        try {
          l();
        } catch (e) {
          console.warn(name, e);
        }
      });
    },
  };
}

const browse = signal('browse tab');
const homeTab = signal('home tab');
export const onBrowseTabPress = browse.on;
export const browseTabPressed = browse.fire;
export const onHomeTabPress = homeTab.on;
export const homeTabPressed = homeTab.fire;
