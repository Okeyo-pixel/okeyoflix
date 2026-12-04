/** Tiny dark placeholder used as `blurDataURL` for remote posters/backdrops (no extra fetch). */
export const BLUR_DATA_URL =
  "data:image/svg+xml;base64," +
  btoa(
    '<svg xmlns="http://www.w3.org/2000/svg" width="8" height="12"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2F3040"/><stop offset="1" stop-color="#22232E"/></linearGradient></defs><rect width="8" height="12" fill="url(#g)"/></svg>',
  );
