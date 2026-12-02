// The API stores a board's colour as a hex string. The six swatches live in index.css (--board-1..6) and are read back here.
export const boardSwatches = () => {
  const css = getComputedStyle(document.documentElement);
  return [1, 2, 3, 4, 5, 6].map((i) => css.getPropertyValue(`--board-`).trim()).filter(Boolean);
};
