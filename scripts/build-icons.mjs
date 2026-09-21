import { writeFile } from "node:fs/promises";
import sharp from "sharp";

const svg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024">
  <g fill="#c4502a">
    <path d="M268 108h176v700H268z"/>
    <circle cx="536" cy="348" r="240"/>
    <path d="M268 800h176l-68 108a20 20 0 0 1-40 0L268 800z"/>
  </g>
</svg>`);

const png = await sharp(svg, { density: 384 }).resize(1024, 1024).png().toBuffer();
await writeFile("src-tauri/icons/icon-source.png", png);
await sharp(png).resize(32, 32).png().toFile("public/probe-icon.png");
await sharp(png).resize(256, 256).png().toFile("src/app/icon.png");
console.log("wrote Probe mark");
