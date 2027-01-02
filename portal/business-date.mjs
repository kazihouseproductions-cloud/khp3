export const day = (d = Date.now()) =>
  new Date(+d + 21600000).toISOString().slice(0, 10);
export const offset = (n) => day(Date.now() + 86400000 * n);
