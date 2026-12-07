"use strict";
const fs = require("node:fs");
const vm = require("node:vm");
const html = fs.readFileSync("www/index.html", "utf8");
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
if (scripts.length !== 1) throw new Error(`Expected one inline application script; found ${scripts.length}`);
new vm.Script(scripts[0][1], { filename: "www/index.html:inline-script" });

const declaredIds = new Set([...html.matchAll(/\\bid=["']([^"']+)["']/g)].map((match) => match[1]));
const referencedIds = new Set();
for (const match of html.matchAll(/document\\.getElementById\\(["']([^"']+)["']\\)|\\$\\(["']#([A-Za-z][\\w-]*)["']\\)/g)) {
  referencedIds.add(match[1] || match[2]);
}
const missingIds = [...referencedIds].filter((id) => !declaredIds.has(id)).sort();
if (missingIds.length) {
  throw new Error(`Inline app references missing DOM ids: ${missingIds.join(", ")}`);
}
console.log("Inline HTML JavaScript syntax and static DOM id references are valid.");
