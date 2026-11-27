import { cp, mkdir } from "node:fs/promises";
import { resolve, join } from "node:path";

const destination = resolve("desktop/public");
await mkdir(destination, { recursive: true });
for (const asset of [
  "fonts",
  "wishlist",
  "ja.svg",
  "github.svg",
  "tmdb.svg",
  "tick.svg",
  "favicon.ico",
])
  await cp(resolve("public", asset), join(destination, asset), {
    recursive: true,
  });
