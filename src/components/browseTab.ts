// The Browse tab's button was tapped while Browse was already showing (D66). The tab layout
// reports it; Browse decides what to do (go home, or scroll up when already home).

const listeners = new Set<() => void>();

export function onBrowseTabPress(l: () => void): () => void {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

export function browseTabPressed(): void {
  listeners.forEach((l) => {
    try {
      l();
    } catch (e) {
      console.warn('browse tab', e);
    }
  });
}
