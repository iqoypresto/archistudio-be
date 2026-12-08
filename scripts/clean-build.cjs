const fs = require("node:fs");
const path = require("node:path");

const repositoryRoot = fs.realpathSync(path.resolve(__dirname, ".."));
const buildDirectory = path.resolve(repositoryRoot, "dist");
if (path.dirname(buildDirectory) !== repositoryRoot || path.basename(buildDirectory) !== "dist") {
  throw new Error("Clean ditolak: target berada di luar direktori build repository.");
}
if (fs.existsSync(buildDirectory) && fs.lstatSync(buildDirectory).isSymbolicLink()) {
  throw new Error("Clean ditolak: direktori build merupakan symbolic link.");
}
fs.rmSync(buildDirectory, { recursive: true, force: true });
