#!/usr/bin/env node
/**
 * Best-effort `prisma generate` used as the package `postinstall` hook.
 *
 * Database features are strictly optional in this app (guest mode is fully
 * functional without a database), so a failure to generate the Prisma client
 * must never break `npm install` or the production build.
 */
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';

const binary = path.join(
  process.cwd(),
  'node_modules',
  '.bin',
  process.platform === 'win32' ? 'prisma.cmd' : 'prisma',
);

if (!existsSync(binary)) {
  console.warn('[prisma] CLI not installed — skipping client generation.');
  process.exit(0);
}

const result = spawnSync(binary, ['generate'], { stdio: 'inherit' });

if (result.status !== 0) {
  console.warn(
    '\n[prisma] Client generation failed. The app will run in guest-only mode ' +
      '(Google sign-in and database-backed watchlists disabled).\n',
  );
}

process.exit(0);
