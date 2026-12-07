"use strict";
const fs = require("node:fs");
const vm = require("node:vm");
const html = fs.readFileSync("www/index.html", "utf8");
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
if (scripts.length !== 1) throw new Error(`Expected one inline application script; found ${scripts.length}`);
new vm.Script(scripts[0][1], { filename: "www/index.html:inline-script" });
console.log("Inline HTML JavaScript syntax is valid.");
