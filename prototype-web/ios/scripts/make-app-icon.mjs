import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Resvg } from "@resvg/resvg-js";
import pngjs from "pngjs";

const { PNG } = pngjs;
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
const pieceSvg = fs.readFileSync(
  path.resolve(root, "..", "public", "pieces", "bN.svg"),
  "utf8"
);

// Keep only the drawing commands from the 45×45 piece, then scale it.
const inner = pieceSvg
  .replace(/^[\s\S]*?<svg[^>]*>/, "")
  .replace(/<\/svg>\s*$/, "")
  .replace(/<style[\s\S]*?<\/style>/g, "");

function markSvg(size, withBackground) {
  const scale = (size * 0.56) / 45;
  const offset = (size - 45 * scale) / 2;
  const background = withBackground
    ? `
      <defs>
        <linearGradient id="green" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#79eab0"/>
          <stop offset="1" stop-color="#41c98b"/>
        </linearGradient>
        <radialGradient id="glow" cx="0.5" cy="0.3" r="0.7">
          <stop offset="0" stop-color="#1d3a2d"/>
          <stop offset="1" stop-color="#080c0f"/>
        </radialGradient>
      </defs>
      <rect width="${size}" height="${size}" fill="url(#glow)"/>
      <rect x="${size * 0.12}" y="${size * 0.12}" width="${size * 0.76}" height="${size * 0.76}"
            rx="${size * 0.18}" fill="url(#green)" stroke="#8df2bd" stroke-opacity="0.5"
            stroke-width="${size * 0.004}"/>
      <rect x="${size * 0.14}" y="${size * 0.14}" width="${size * 0.72}" height="${size * 0.72}"
            rx="${size * 0.16}" fill="none" stroke="#ffffff" stroke-opacity="0.18"
            stroke-width="${size * 0.003}"/>`
    : `
      <defs>
        <linearGradient id="green" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#79eab0"/>
          <stop offset="1" stop-color="#41c98b"/>
        </linearGradient>
      </defs>
      <rect x="${size * 0.06}" y="${size * 0.06}" width="${size * 0.88}" height="${size * 0.88}"
            rx="${size * 0.2}" fill="url(#green)"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
    ${background}
    <g transform="translate(${offset} ${offset}) scale(${scale})" opacity="0.92">
      ${inner}
    </g>
  </svg>`;
}

function render(svg, size, opaque) {
  const resvg = new Resvg(svg, {
    fitTo: { mode: "width", value: size },
    background: opaque ? "#080c0f" : "rgba(0,0,0,0)",
  });
  const rendered = resvg.render();
  const png = PNG.sync.read(Buffer.from(rendered.asPng()));
  // App Store icons must be opaque and have no alpha channel. pngjs keeps an
  // RGBA buffer by default, so ask the encoder for a true RGB PNG.
  if (opaque) return PNG.sync.write(png, { colorType: 2, inputColorType: 6 });
  return PNG.sync.write(png);
}

const resources = path.join(root, "ChessCoach", "Resources");
const appIconDir = path.join(resources, "Assets.xcassets", "AppIcon.appiconset");
const logoDir = path.join(resources, "Assets.xcassets", "Logo.imageset");
fs.mkdirSync(appIconDir, { recursive: true });
fs.mkdirSync(logoDir, { recursive: true });

fs.writeFileSync(path.join(appIconDir, "AppIcon-1024.png"), render(markSvg(1024, true), 1024, true));
fs.writeFileSync(path.join(logoDir, "Logo.png"), render(markSvg(96, true), 96, false));
fs.writeFileSync(path.join(logoDir, "Logo@2x.png"), render(markSvg(192, true), 192, false));
fs.writeFileSync(path.join(logoDir, "Logo@3x.png"), render(markSvg(288, true), 288, false));

fs.writeFileSync(
  path.join(appIconDir, "Contents.json"),
  JSON.stringify(
    {
      images: [
        {
          filename: "AppIcon-1024.png",
          idiom: "universal",
          platform: "ios",
          size: "1024x1024",
        },
      ],
      info: { author: "xcode", version: 1 },
    },
    null,
    2
  )
);
fs.writeFileSync(
  path.join(logoDir, "Contents.json"),
  JSON.stringify(
    {
      images: [
        { filename: "Logo.png", idiom: "universal", scale: "1x" },
        { filename: "Logo@2x.png", idiom: "universal", scale: "2x" },
        { filename: "Logo@3x.png", idiom: "universal", scale: "3x" },
      ],
      info: { author: "xcode", version: 1 },
    },
    null,
    2
  )
);
console.log("App icon and logo generated in", resources);
