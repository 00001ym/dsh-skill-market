#!/usr/bin/env node
/**
 * Cross-platform replacement for upstream scripts/bundle-artifact.sh.
 * Builds the project in the current directory with Vite and folds JS/CSS into
 * one self-contained bundle.html using html-inline.
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const cwd = process.cwd();
const isWindows = process.platform === 'win32';
if (!fs.existsSync(path.join(cwd, 'package.json')) || !fs.existsSync(path.join(cwd, 'index.html'))) {
  console.error('Run this script from a project directory containing package.json and index.html.');
  process.exit(2);
}
function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd,
    stdio: options.capture ? ['ignore', 'pipe', 'pipe'] : 'inherit',
    encoding: 'utf8',
    shell: isWindows,
    env: process.env,
    maxBuffer: 256 * 1024 * 1024,
  });
  if (result.error) throw result.error;
  if (options.capture && result.stderr) process.stderr.write(result.stderr);
  if (result.status !== 0) throw new Error(`${command} ${args.join(' ')} exited with ${result.status}`);
  return result;
}

try {
  console.log('Adding html-inline (dev dependency)...');
  run('pnpm', ['add', '-D', 'html-inline@^1.2.0'], { capture: true });
  fs.rmSync(path.join(cwd, 'dist'), { recursive: true, force: true });
  fs.rmSync(path.join(cwd, 'bundle.html'), { force: true });
  console.log('Building with Vite...');
  run('pnpm', ['exec', 'vite', 'build'], { capture: true });
  const built = path.join(cwd, 'dist', 'index.html');
  if (!fs.existsSync(built)) throw new Error('Vite did not produce dist/index.html');
  const inlined = run('pnpm', ['exec', 'html-inline', built], { capture: true });
  const html = String(inlined.stdout || '');
  if (!/<html[\s>]/i.test(html)) throw new Error('html-inline output does not look like an HTML document');
  if (/<script\b[^>]*\bsrc\s*=/i.test(html)) throw new Error('Bundle still contains an external <script src=...> reference');
  if (/<link\b[^>]*\brel=["']stylesheet["'][^>]*\bhref\s*=/i.test(html)) {
    throw new Error('Bundle still contains an external stylesheet link');
  }
  const out = path.join(cwd, 'bundle.html');
  fs.writeFileSync(out, html, 'utf8');
  const bytes = Buffer.byteLength(html);
  console.log(`\nCreated ${out} (${(bytes / 1024).toFixed(1)} KiB)`);
  console.log('This is a self-contained local HTML file. Deliver it with DSH\'s present tool or attach the file.');
  console.log('Note: assets referenced by absolute public/ URLs are not inlined; import assets from src/ instead.');
} catch (error) {
  console.error(`\nBundling failed: ${error.message}`);
  process.exit(1);
}
