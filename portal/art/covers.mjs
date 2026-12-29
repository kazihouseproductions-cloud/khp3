import sharp from "sharp";
import { fileURLToPath } from "node:url";
process.chdir(fileURLToPath(new URL("../media/", import.meta.url)));
let seed = 2100;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const rep = (n, fn) => Array.from({ length: n }, (_, i) => fn(i)).join("");
const grad = (id, ...colors) =>
  '<linearGradient id="' +
  id +
  '" x2="0" y2="1">' +
  colors
    .map(
      (c, i) =>
        '<stop offset="' +
        i / (colors.length - 1) +
        '" stop-color="#' +
        c +
        '"/>',
    )
    .join("") +
  "</linearGradient>";
const path = (d, c, o = 1) => `<path d="${d}" fill="${c}" opacity="${o}"/>`;
const circle = (x, y, r, c) =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/>`;
async function write(name, defs, svg) {
  const buffer = Buffer.from(
    `<svg width="1500" height="600" viewBox="0 0 1000 400" xmlns="http://www.w3.org/2000/svg"><defs>${defs}<filter id="blur"><feGaussianBlur stdDeviation="7"/></filter></defs>${svg}</svg>`,
  );
  const { data, info } = await sharp(buffer)
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  for (let i = 0; i < data.length; i += 3) {
    let g = (rnd() - 0.5) * 13;
    for (let j = i; j < i + 3; j++)
      data[j] = Math.min(255, Math.max(0, data[j] + g));
  }
  await sharp(data, { raw: info })
    .jpeg({ quality: 93 })
    .toFile(name + ".jpg");
}
function palm(x, y, k, c) {
  return (
    `<g transform="translate(${x},${y}) scale(${k})">` +
    path("M-5 0Q8 -90 -21 -147 Q12 -97 6 0Z", c) +
    rep(
      14,
      (i) =>
        `<g transform="translate(-20,-145) rotate(${i * 22 - 42}) scale(${0.5 + rnd() * 0.6},${i % 2 ? 1 : -1})">` +
        path(
          "M0 0Q49 -36 76 20 Q60 6 50 4 L47 -2 L47 4 L36 -2 L33 -7 L33 -2 Q16 -7 0 4",
          c,
        ) +
        "</g>",
    ) +
    "</g>"
  );
}
function temple(x, y, k, c) {
  return (
    `<g transform="translate(${x},${y}) scale(${k})">` +
    path(
      "M-46 0v-40h-5v-6h8v-5h5v-10h-4v-5q37 -11 39 -73l3 -27 3 27q2 62 39 73v5h-4v10h5v5h8v6h-5v40",
      c,
    ) +
    circle(0, -143, 5, c) +
    path("M0 -165l28 6 -28 6", c) +
    rep(4, (i) =>
      path("M" + (-36 + i * 20) + " 0v-24q7 -16 13 0v24", "#ffca80", 0.65),
    ) +
    "</g>"
  );
}
await write(
  "mayapur",
  grad("sky", "ee885b", "ffc575", "ffdf8b") + grad("river", "f7ad61", "ab5652"),
  path("M0 0h1000v400H0Z", "url(#sky)") +
    circle(595, 169, 82, "#fff4be") +
    rep(21, (i) =>
      path(
        `M${rnd() * 1000} ${rnd() * 175}q32 -9 65 -3l${rnd() * 185} 5h-260`,
        "#ffe9ac",
        0.3,
      ),
    ) +
    path(
      "M0 148Q102 104 232 163T506 194T823 147T1000 130V290H0Z",
      "#e18352",
      0.6,
    ) +
    temple(694, 262, 0.64, "#c36843") +
    temple(765, 260, 1, "#a75236") +
    temple(831, 262, 0.75, "#a75236") +
    temple(890, 270, 0.56, "#a75236") +
    rep(85, (i) =>
      circle(i * 12, 254 + rnd() * 11, rnd() * 19 + 5, "#ac573c"),
    ) +
    path("M0 266h1000v134H0Z", "url(#river)") +
    rep(160, (i) =>
      path(
        `M${rnd() * 1000} ${267 + rnd() * 132}h${rnd() * 88}l-60 2`,
        "#ffc67d",
        0.66,
      ),
    ) +
    rep(40, (i) =>
      path(
        `M${548 + rnd() * 65} ${265 + i * 3.5}h${rnd() * 86}l-42 3h-40`,
        "#fff2aa",
        0.86,
      ),
    ) +
    palm(942, 265, 1.2, "#793638") +
    palm(900, 265, 0.77, "#793638") +
    palm(352, 272, 0.62, "#914537") +
    path("M0 154 Q135 142 229 219T467 276L0 318Z", "#733738") +
    rep(30, (i) => circle(9 * i, 203 + i * 2, rnd() * 27 + 12, "#733738")) +
    palm(206, 260, 1.35, "#542e32") +
    palm(287, 264, 0.93, "#542e32") +
    palm(101, 280, 1.73, "#542e32") +
    path("M0 198Q160 201 295 291L0 373ZM1000 215L814 286H1000Z", "#442935") +
    path(
      "M404 311q62 18 134 -4q-14 22 -109 19Z M471 311v-48l-41 45zM481 307v-35l23 30Z",
      "#542438",
    ) +
    rep(9, (i) =>
      path(
        `M${355 + rnd() * 238} ${69 + rnd() * 76}q8 -2 12 5q4 -8 14 -8q-10 4 -14 12q-4 -6 -12 -9`,
        "#793d34",
      ),
    ) +
    path("M0 344 Q189 304 409 400H0ZM1000 310Q819 320 700 400h300Z", "#2e2330"),
);
await write(
  "stage",
  grad("space", "121536", "402977", "bc5692") +
    grad("beam", "e1dfff", "a883ff", "4a36af") +
    grad("floor", "843578", "191637", "100e23"),
  path("M0 0H1000V400H0Z", "url(#space)") +
    rep(220, (i) =>
      circle(rnd() * 1000, rnd() * 307, rnd() * 1.35, "#bcb5ec"),
    ) +
    rep(
      7,
      (i) =>
        `<g stroke="#${i % 2 ? "cc8afb" : "ff95b0"}" stroke-width="4" fill="none" opacity="${1 - i * 0.1}"><path d="M${326 - i * 35} 315v-51a${174 + i * 35} ${174 + i * 35} 0 0 1 ${348 + i * 70} 0v51"/></g>`,
    ) +
    path("M0 298H1000V400H0Z", "url(#floor)") +
    rep(
      8,
      (i) =>
        path(
          `M${330 - i * 23} ${295 + i * 10}h${340 + i * 46}v10h-${340 + i * 46}Z`,
          "#271443",
        ) +
        path(
          `M${330 - i * 23} ${295 + i * 10}h${340 + i * 46}v2h-${340 + i * 46}Z`,
          "#e7a5fb",
        ),
    ) +
    rep(
      2,
      (j) =>
        `<g transform="translate(${j * 1000},0) scale(${1 - j * 2},1)">` +
        rep(
          4,
          (i) =>
            path(
              `M${57 + i * 58} 0h12L${325 + i * 74} 318H${150 + i * 74}Z`,
              "url(#beam)",
              0.35,
            ) + circle(64 + i * 58, 2, 7, "#ffffff"),
        ) +
        path("M0 0H170Q164 186 51 225L140 400H0Z", "#1d112f") +
        rep(9, (i) =>
          path(
            `M${i * 20} 0q-17 166 -${i * 16} 221q${i * 15} -49 ${i * 16} -221`,
            "#5a204b",
          ),
        ) +
        "</g>",
    ) +
    '<g filter="url(#blur)">' +
    path("M476 0H524L632 300H362Z", "#ffdaaf", 0.42) +
    "</g>" +
    circle(497, 211, 10, "#160e28") +
    path(
      "M488 224q10 -5 18 0l29 51 -27 -18 10 37h-47l18 -41 -34 -23 28 8Z",
      "#180e29",
    ) +
    rep(48, (i) =>
      circle(22 * i, 395 + rnd() * 30, rnd() * 15 + 13, "#0f1021"),
    ),
);
await sharp("hero.png")
  .resize(588)
  .toBuffer()
  .then(async (input) =>
    sharp(
      Buffer.from(
        '<svg width="1000" height="400" xmlns="http://www.w3.org/2000/svg"><defs>' +
          grad("wall", "426e71", "a3c8b4") +
          '</defs><rect width="1000" height="400" fill="url(#wall)"/><g opacity=".19" fill="#d4ffcc"><circle cx="188" cy="107" r="78"/><circle cx="92" cy="208" r="57"/><circle cx="774" cy="280" r="91"/><circle cx="845" cy="34" r="118"/></g></svg>',
      ),
    )
      .composite([{ input, left: 207, top: 18 }])
      .jpeg({ quality: 95 })
      .toFile("alif.jpg"),
  );
