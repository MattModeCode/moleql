#!/usr/bin/env node

/**
 * Setup sidecar Python environment.
 *
 * Creates sidecar/.venv with Python 3.12 and installs rdkit + pytest.
 * Idempotent: safe to re-run.
 */

import { execSync } from "child_process";
import { existsSync } from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.dirname(__dirname);
const sidecarRoot = path.join(projectRoot, "sidecar");
const venvPath = path.join(sidecarRoot, ".venv");
const pythonExe = path.join(venvPath, "bin", "python");

console.log("Setting up MoleQL sidecar Python environment...");
console.log(`Project root: ${projectRoot}`);
console.log(`Sidecar root: ${sidecarRoot}`);
console.log(`Virtual env: ${venvPath}`);

// Check if uv is installed.
let uvPath;
try {
  uvPath = execSync("which uv", { encoding: "utf8" }).trim();
  if (!uvPath) {
    throw new Error("uv not found in PATH");
  }
} catch {
  console.error(
    "Error: uv is required but not installed.\n" +
      "Install it with: pip install uv\n" +
      "Or see: https://docs.astral.sh/uv/getting-started/",
  );
  process.exit(1);
}

console.log(`Using uv at: ${uvPath}`);

// Create venv if it doesn't exist.
if (!existsSync(venvPath)) {
  console.log("\nCreating virtual environment...");
  try {
    execSync(`${uvPath} venv --python 3.12 "${venvPath}"`, {
      stdio: "inherit",
    });
  } catch (error) {
    console.error("Failed to create virtual environment:", error);
    process.exit(1);
  }
} else {
  console.log("Virtual environment already exists.");
}

// Install dependencies.
console.log("\nInstalling dependencies...");
const deps = ["rdkit==2024.03.1", "pytest>=8.0.0"];

try {
  for (const dep of deps) {
    console.log(`Installing ${dep}...`);
    execSync(
      `${uvPath} pip install --python "${pythonExe}" "${dep}"`,
      {
        stdio: "inherit",
      },
    );
  }
} catch (error) {
  console.error("Failed to install dependencies:", error);
  process.exit(1);
}

console.log("\nSetup complete!");
console.log(`\nTo activate the environment, run:`);
console.log(`  source ${venvPath}/bin/activate`);
console.log(`\nTo run tests:`);
console.log(`  ${pythonExe} -m pytest sidecar -q`);
