// Only single byte ranges are supported. Ignore other units and multipart
// requests. A valid single range outside this representation returns 416.
export function byteRange(header, size) {
  const m = header?.match(/^bytes=(\d*)-(\d*)$/i);
  if (!m || (!m[1] && !m[2])) return { status: 200, start: 0, end: size - 1 };
  const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
  const end = m[1] && m[2] ? Math.min(size - 1, Number(m[2])) : size - 1;
  if (start > end) return { status: 416, range: "bytes */" + size };
  return { status: 206, start, end, range: "bytes " + start + "-" + end + "/" + size };
}

export function publicOrigin(value = "https://portal.synology.me") {
  const url = new URL(value);
  if (url.protocol !== "https:" || url.origin !== value || url.port ||
      !/^[a-z0-9.-]+$/.test(url.hostname))
    throw Error("PORTAL_ORIGIN must be an exact HTTPS origin on port 443.");
  return url.origin;
}
