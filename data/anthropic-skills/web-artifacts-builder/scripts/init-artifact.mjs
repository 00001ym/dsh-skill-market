#!/usr/bin/env node
/**
 * Cross-platform replacement for upstream scripts/init-artifact.sh.
 * Scaffolds a React 18 + TypeScript + Vite + Tailwind + shadcn/ui project.
 * Usage: node init-artifact.mjs <project-name>
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const here = path.dirname(fileURLToPath(import.meta.url));
const name = process.argv[2] || '';
if (!/^[a-z0-9][a-z0-9._-]*$/i.test(name) || name === '.' || name === '..') {
  console.error('Usage: node init-artifact.mjs <project-name>');
  process.exit(2);
}
const root = path.resolve(process.cwd(), name);
if (fs.existsSync(root) && fs.readdirSync(root).length > 0) {
  console.error(`Refusing to overwrite non-empty directory: ${root}`);
  process.exit(2);
}
const isWindows = process.platform === 'win32';
function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: root,
    stdio: options.capture ? ['ignore', 'pipe', 'pipe'] : 'inherit',
    encoding: 'utf8',
    shell: isWindows,
    env: process.env,
    maxBuffer: 128 * 1024 * 1024,
  });
  if (result.error) throw result.error;
  if (result.status !== 0 && !options.allowFailure) {
    throw new Error(`${command} ${args.join(' ')} exited with ${result.status}`);
  }
  return result;
}

const version = run('pnpm', ['--version'], { capture: true , allowFailure: true });
if (version.status !== 0) {
  console.error('pnpm is required. Install it with: npm install -g pnpm');
  process.exit(1);
}
const pnpmMajor = Number.parseInt(String(version.stdout || '').trim().split('.')[0], 10) || 0;

const dependencies = {
  '@hookform/resolvers': '^3.9.1',
  '@radix-ui/react-accordion': 'latest',
  '@radix-ui/react-aspect-ratio': 'latest',
  '@radix-ui/react-avatar': 'latest',
  '@radix-ui/react-checkbox': 'latest',
  '@radix-ui/react-collapsible': 'latest',
  '@radix-ui/react-context-menu': 'latest',
  '@radix-ui/react-dialog': 'latest',
  '@radix-ui/react-dropdown-menu': 'latest',
  '@radix-ui/react-hover-card': 'latest',
  '@radix-ui/react-label': 'latest',
  '@radix-ui/react-menubar': 'latest',
  '@radix-ui/react-navigation-menu': 'latest',
  '@radix-ui/react-popover': 'latest',
  '@radix-ui/react-progress': 'latest',
  '@radix-ui/react-radio-group': 'latest',
  '@radix-ui/react-scroll-area': 'latest',
  '@radix-ui/react-select': 'latest',
  '@radix-ui/react-separator': 'latest',
  '@radix-ui/react-slider': 'latest',
  '@radix-ui/react-slot': 'latest',
  '@radix-ui/react-switch': 'latest',
  '@radix-ui/react-tabs': 'latest',
  '@radix-ui/react-toast': 'latest',
  '@radix-ui/react-toggle': 'latest',
  '@radix-ui/react-toggle-group': 'latest',
  '@radix-ui/react-tooltip': 'latest',
  'class-variance-authority': '^0.7.1',
  'clsx': '^2.1.1',
  'cmdk': '^1.1.1',
  'date-fns': '^4.1.0',
  'embla-carousel-react': '^8.5.1',
  'lucide-react': '^0.468.0',
  'next-themes': '^0.4.4',
  'react': '^18.3.1',
  'react-day-picker': '9.11.0',
  'react-dom': '^18.3.1',
  'react-hook-form': '^7.54.2',
  'react-resizable-panels': '2.1.9',
  'sonner': '^1.7.4',
  'tailwind-merge': '^2.6.0',
  'tailwindcss-animate': '^1.0.7',
  'vaul': '^1.1.2',
  'zod': '^3.24.1',
};
const devDependencies = {
  '@types/node': '^22.10.2',
  '@types/react': '^18.3.18',
  '@types/react-dom': '^18.3.5',
  '@vitejs/plugin-react': '^4.3.4',
  'autoprefixer': '^10.4.20',
  'postcss': '^8.4.49',
  'tailwindcss': '^3.4.17',
  'typescript': '~5.6.2',
  'vite': '^5.4.11',
};
try {
  fs.mkdirSync(path.join(root, 'src', 'lib'), { recursive: true });
  fs.mkdirSync(path.join(root, 'src', 'components', 'ui'), { recursive: true });
  const pkg = {
    name: name.toLowerCase(),
    private: true,
    version: '0.0.0',
    type: 'module',
    scripts: { dev: 'vite', build: 'tsc -b && vite build', preview: 'vite preview' },
    dependencies,
    devDependencies,
  };
  fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify(pkg, null, 2) + '\n');
  if (pnpmMajor >= 10) {
    const allow = pnpmMajor >= 11 ? { allowBuilds: { esbuild: true } } : { onlyBuiltDependencies: ['esbuild'] };
    fs.writeFileSync(path.join(root, 'pnpm-workspace.yaml'), Object.entries(allow)
      .map(([key, value]) => key === 'allowBuilds' ? `allowBuilds:\n  esbuild: ${value.esbuild}` : `onlyBuiltDependencies:\n  - ${value[0]}`).join('\n') + '\n');
  }
  fs.writeFileSync(path.join(root, 'index.html'), `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${name.replace(/[<>&]/g, '')}</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
`);
  fs.writeFileSync(path.join(root, 'vite.config.ts'), `import path from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  resolve: { alias: { '@': path.resolve(__dirname, './src') } },
  build: {
    assetsInlineLimit: 100000000,
    cssCodeSplit: false,
    rollupOptions: { output: { inlineDynamicImports: true } },
  },
});
`);
  fs.writeFileSync(path.join(root, 'tsconfig.json'), JSON.stringify({
    compilerOptions: {
      target: 'ES2020', useDefineForClassFields: true, lib: ['ES2020', 'DOM', 'DOM.Iterable'], module: 'ESNext',
      skipLibCheck: true, moduleResolution: 'bundler', allowImportingTsExtensions: true, resolveJsonModule: true,
      isolatedModules: true, noEmit: true, jsx: 'react-jsx', strict: true, baseUrl: '.', paths: { '@/*': ['./src/*'] },
    },
    include: ['src'],
  }, null, 2) + '\n');
  fs.writeFileSync(path.join(root, 'src', 'vite-env.d.ts'), '/// <reference types="vite/client" />\n');
  fs.writeFileSync(path.join(root, 'src', 'main.tsx'), `import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
`);
  fs.writeFileSync(path.join(root, 'src', 'App.tsx'), `import { Button } from '@/components/ui/button';

export default function App() {
  return (
    <main className="min-h-screen bg-background text-foreground">
      <section className="mx-auto flex max-w-3xl flex-col gap-6 px-6 py-20">
        <p className="text-sm font-medium uppercase tracking-[0.2em] text-muted-foreground">New artifact</p>
        <h1 className="text-4xl font-semibold tracking-tight">Build something worth using.</h1>
        <p className="max-w-xl text-muted-foreground">
          Edit <code className="font-mono text-foreground">src/App.tsx</code>, then bundle the app into one self-contained HTML file.
        </p>
        <div><Button>Start here</Button></div>
      </section>
    </main>
  );
}
`);
  fs.writeFileSync(path.join(root, 'src', 'index.css'), `@tailwind base;
@tailwind components;
@tailwind utilities;

@layer base {
  :root {
    --background: 0 0% 100%;
    --foreground: 240 10% 4%;
    --card: 0 0% 100%;
    --card-foreground: 240 10% 4%;
    --popover: 0 0% 100%;
    --popover-foreground: 240 10% 4%;
    --primary: 240 6% 10%;
    --primary-foreground: 0 0% 98%;
    --secondary: 240 5% 96%;
    --secondary-foreground: 240 6% 10%;
    --muted: 240 5% 96%;
    --muted-foreground: 240 4% 46%;
    --accent: 240 5% 96%;
    --accent-foreground: 240 6% 10%;
    --destructive: 0 84% 60%;
    --destructive-foreground: 0 0% 98%;
    --border: 240 6% 90%;
    --input: 240 6% 90%;
    --ring: 240 5% 65%;
    --radius: 0.5rem;
  }
  .dark {
    --background: 240 10% 4%;
    --foreground: 0 0% 98%;
    --card: 240 10% 4%;
    --card-foreground: 0 0% 98%;
    --popover: 240 10% 4%;
    --popover-foreground: 0 0% 98%;
    --primary: 0 0% 98%;
    --primary-foreground: 240 6% 10%;
    --secondary: 240 4% 16%;
    --secondary-foreground: 0 0% 98%;
    --muted: 240 4% 16%;
    --muted-foreground: 240 5% 65%;
    --accent: 240 4% 16%;
    --accent-foreground: 0 0% 98%;
    --destructive: 0 63% 31%;
    --destructive-foreground: 0 0% 98%;
    --border: 240 4% 16%;
    --input: 240 4% 16%;
    --ring: 240 5% 84%;
  }
  * { @apply border-border; }
  body { @apply bg-background text-foreground antialiased; }
}
`);
  fs.writeFileSync(path.join(root, 'tailwind.config.js'), `import tailwindcssAnimate from 'tailwindcss-animate';

/** @type {import('tailwindcss').Config} */
export default {
  darkMode: ['class'],
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        border: 'hsl(var(--border))', input: 'hsl(var(--input))', ring: 'hsl(var(--ring))',
        background: 'hsl(var(--background))', foreground: 'hsl(var(--foreground))',
        primary: { DEFAULT: 'hsl(var(--primary))', foreground: 'hsl(var(--primary-foreground))' },
        secondary: { DEFAULT: 'hsl(var(--secondary))', foreground: 'hsl(var(--secondary-foreground))' },
        destructive: { DEFAULT: 'hsl(var(--destructive))', foreground: 'hsl(var(--destructive-foreground))' },
        muted: { DEFAULT: 'hsl(var(--muted))', foreground: 'hsl(var(--muted-foreground))' },
        accent: { DEFAULT: 'hsl(var(--accent))', foreground: 'hsl(var(--accent-foreground))' },
        popover: { DEFAULT: 'hsl(var(--popover))', foreground: 'hsl(var(--popover-foreground))' },
        card: { DEFAULT: 'hsl(var(--card))', foreground: 'hsl(var(--card-foreground))' },
      },
      borderRadius: { lg: 'var(--radius)', md: 'calc(var(--radius) - 2px)', sm: 'calc(var(--radius) - 4px)' },
    },
  },
  plugins: [tailwindcssAnimate],
};
`);
  fs.writeFileSync(path.join(root, 'postcss.config.js'), `export default { plugins: { tailwindcss: {}, autoprefixer: {} } };\n`);
  fs.writeFileSync(path.join(root, 'components.json'), JSON.stringify({
    $schema: 'https://ui.shadcn.com/schema.json', style: 'new-york', rsc: false, tsx: true,
    tailwind: { config: 'tailwind.config.js', css: 'src/index.css', baseColor: 'zinc', cssVariables: true, prefix: '' },
    aliases: { components: '@/components', utils: '@/lib/utils', ui: '@/components/ui', lib: '@/lib', hooks: '@/hooks' },
  }, null, 2) + '\n');
  const tarball = path.join(here, 'shadcn-components.tar.gz');
  if (!fs.existsSync(tarball)) throw new Error(`Missing bundled components archive: ${tarball}`);
  const tar = run('tar', ['-xzf', tarball, '-C', path.join(root, 'src')], { capture: true });
  if (tar.status !== 0) throw new Error(`tar failed: ${String(tar.stderr || '').trim()}`);
  console.log('Installing dependencies with pnpm (this may take a few minutes)...');
  run('pnpm', ['install']);
  console.log(`\nProject ready at ${root}`);
  console.log('Next: edit src/App.tsx, then run bundle-artifact.mjs from that project directory.');
} catch (error) {
  console.error(`\nInitialization failed: ${error.message}`);
  console.error('If this left a partial project folder, inspect it and remove it manually before retrying.');
  process.exit(1);
}
