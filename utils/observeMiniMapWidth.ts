/** Keep measuring the mini map through its stable outer element on web. */
export function observeMiniMapWidth(root: HTMLElement, update: (width: number) => void): () => void {
  const measure = () => {
    const map = root.querySelector<HTMLElement>('[data-testid="minimap-map"]');
    const width = Math.round(map?.offsetWidth || root.offsetWidth);
    if (width > 0) update(width);
  };
  measure();
  const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
  observer?.observe(root);
  window.addEventListener('resize', measure);
  return () => {
    observer?.disconnect();
    window.removeEventListener('resize', measure);
  };
}
