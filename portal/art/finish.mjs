import sharp from "sharp";
import { execFileSync } from "node:child_process";
import ffmpeg from "ffmpeg-static";
import { fileURLToPath } from "node:url";
import { existsSync } from "node:fs";
process.chdir(fileURLToPath(new URL("../media/", import.meta.url)));
const bg = (a, b, extra = "") =>
  Buffer.from(
    `<svg width="1200" height="740" xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="g" x2=".9" y2="1"><stop stop-color="#${a}"/><stop offset="1" stop-color="#${b}"/></linearGradient><pattern id="lines" width="40" height="40" patternUnits="userSpaceOnUse"><path d="M0 40V0H40" fill="none" stroke="#345675" stroke-opacity=".23" stroke-width="1.6"/></pattern></defs><rect width="1200" height="740" fill="url(#g)"/>${extra}</svg>`,
  );
const pic = async (
  name,
  width = 960,
  left = (1200 - width) / 2,
  top = 740 - Math.round(width * 0.66),
) => ({
  input: await sharp(name + ".png")
    .resize(width)
    .toBuffer(),
  left,
  top,
});
await sharp(bg("a3c7c8", "376575"))
  .composite([await pic("hero", 1000)])
  .jpeg({ quality: 93 })
  .toFile("portrait.jpg");
await sharp(
  bg(
    "cbd5df",
    "7e91a8",
    '<rect width="1200" height="740" fill="url(#lines)"/>',
  ),
)
  .composite([await pic("clay", 995, 88, 83)])
  .jpeg({ quality: 94 })
  .toFile("study.jpg");
await sharp(bg("fde1b5", "bf623d"))
  .composite([await pic("frame000", 1020)])
  .jpeg({ quality: 94 })
  .toFile("cover.jpg");
const linework = async (name, x, y, w) => {
  const { data, info } = await sharp(name + ".png")
    .resize(w)
    .flatten({ background: "white" })
    .greyscale()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const channels = Buffer.alloc(data.length * 4);
  for (let i = 0; i < data.length; i++) {
    const strength =
      Math.abs(data[i] - data[i + 2]) + Math.abs(data[i] - data[i + w * 2]);
    channels.set(
      [60, 40, 31, Math.min(230, strength * 2 + (255 - data[i]) * 0.23)],
      4 * i,
    );
  }
  return {
    input: await sharp(channels, {
      raw: { width: w, height: info.height, channels: 4 },
    })
      .png()
      .toBuffer(),
    left: x,
    top: y,
  };
};
await sharp(
  bg(
    "fcf6e9",
    "eedbba",
    `<g stroke="#ac9979" stroke-width="1">${[195, 345, 417, 550].map((y) => '<path d="M40 ' + y + 'h1120"/>').join("")}</g><g font-family="Arial" font-weight="bold" letter-spacing="5" font-size="22" fill="#866346"><text x="42" y="65">ALIF    /    CHARACTER STUDY</text><text x="1010" y="65">SHEET 02</text></g>`,
  ),
)
  .composite([
    await linework("front", -145, 112, 920),
    await linework("side", 475, 112, 920),
  ])
  .jpeg({ quality: 95 })
  .toFile("sheet.jpg");
for (const n of ["portrait", "study", "sheet", "cover"])
  for (let w of [360, 720])
    await sharp(n + ".jpg")
      .resize(w)
      .jpeg({ quality: 82 })
      .toFile(n + w + ".jpg");
if (existsSync("frame071.png"))
  execFileSync(ffmpeg, [
    "-loglevel",
    "error",
    "-y",
    "-f",
    "lavfi",
    "-i",
    "color=c=0xd99366:s=720x480:r=24:d=3",
    "-framerate",
    "24",
    "-i",
    "frame%03d.png",
    "-filter_complex",
    "[0][1]overlay=shortest=1,format=yuv420p",
    "-c:v",
    "libx264",
    "-movflags",
    "+faststart",
    "spin.mp4",
  ]);
