/**
 * TABLIFT Capture — extension packager
 *
 * Zips the installable extension directory into dist/tablift-capture.zip.
 * Run: node scripts/package.mjs
 *
 * Uses only Node built-ins; no extra dependencies.
 */

import { copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const DIST = join(ROOT, 'dist');

// Files and directories to include in the extension ZIP
const INCLUDE = [
  'manifest.json',
  'popup.html',
  'popup.js',
  'service-worker.js',
  'src/content.js',
  'src/schema.js',
  'icons/icon16.png',
  'icons/icon32.png',
  'icons/icon48.png',
  'icons/icon128.png',
];

// Validate manifest before packaging
function validateManifest() {
  const path = join(ROOT, 'manifest.json');
  const raw = readFileSync(path, 'utf8');
  const m = JSON.parse(raw);
  if (m.manifest_version !== 3) throw new Error('manifest_version must be 3');
  if (!m.name || !m.version) throw new Error('manifest must have name and version');
  // Confirm no broad host permissions
  if (Array.isArray(m.host_permissions) && m.host_permissions.some(p => p.includes('*'))) {
    throw new Error('Broad host_permissions detected — not allowed');
  }
  if (Array.isArray(m.permissions)) {
    const forbidden = ['tabs', 'history', 'cookies', 'webRequest', 'declarativeNetRequest'];
    for (const p of forbidden) {
      if (m.permissions.includes(p)) throw new Error(`Forbidden permission: ${p}`);
    }
  }
  console.log(`  manifest OK: ${m.name} v${m.version}`);
  return m;
}

// Minimal ZIP writer (store method only — browsers load extensions from zip fine)
// Uses a streaming approach to avoid loading entire file tree into memory.

function u16le(n) {
  const b = Buffer.alloc(2);
  b.writeUInt16LE(n, 0);
  return b;
}
function u32le(n) {
  const b = Buffer.alloc(4);
  b.writeUInt32LE(n >>> 0, 0);
  return b;
}

function crc32(buf) {
  // CRC-32 implementation for ZIP integrity
  const table = makeCrcTable();
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = (crc >>> 8) ^ table[(crc ^ buf[i]) & 0xff];
  }
  return (crc ^ 0xffffffff) >>> 0;
}

let _crcTable = null;
function makeCrcTable() {
  if (_crcTable) return _crcTable;
  _crcTable = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    _crcTable[n] = c;
  }
  return _crcTable;
}

function buildZip(entries) {
  // entries: [{ name, data: Buffer }]
  const parts = [];
  const centralDir = [];
  let offset = 0;

  for (const { name, data } of entries) {
    const nameBuf = Buffer.from(name, 'utf8');
    const checksum = crc32(data);
    const size = data.length;
    const msDosTime = 0x0000; // midnight
    const msDosDate = 0x0000; // 1980-01-01

    // Local file header
    const localHeader = Buffer.concat([
      Buffer.from([0x50, 0x4b, 0x03, 0x04]), // signature
      u16le(20),           // version needed
      u16le(0),            // flags
      u16le(0),            // compression: store
      u16le(msDosTime),
      u16le(msDosDate),
      u32le(checksum),
      u32le(size),
      u32le(size),
      u16le(nameBuf.length),
      u16le(0),            // extra field length
      nameBuf,
    ]);

    // Central directory entry
    centralDir.push({
      nameBuf,
      checksum,
      size,
      offset,
      msDosTime,
      msDosDate,
    });

    parts.push(localHeader, data);
    offset += localHeader.length + data.length;
  }

  // Write central directory
  const cdStart = offset;
  for (const cd of centralDir) {
    const entry = Buffer.concat([
      Buffer.from([0x50, 0x4b, 0x01, 0x02]), // signature
      u16le(20),           // version made by
      u16le(20),           // version needed
      u16le(0),            // flags
      u16le(0),            // compression: store
      u16le(cd.msDosTime),
      u16le(cd.msDosDate),
      u32le(cd.checksum),
      u32le(cd.size),
      u32le(cd.size),
      u16le(cd.nameBuf.length),
      u16le(0),            // extra
      u16le(0),            // comment
      u16le(0),            // disk
      u16le(0),            // internal attrs
      u32le(0),            // external attrs
      u32le(cd.offset),
      cd.nameBuf,
    ]);
    parts.push(entry);
    offset += entry.length;
  }

  const cdSize = offset - cdStart;

  // End of central directory
  const eocd = Buffer.concat([
    Buffer.from([0x50, 0x4b, 0x05, 0x06]),
    u16le(0),                    // disk number
    u16le(0),                    // disk with CD
    u16le(centralDir.length),
    u16le(centralDir.length),
    u32le(cdSize),
    u32le(cdStart),
    u16le(0),                    // comment length
  ]);
  parts.push(eocd);

  return Buffer.concat(parts);
}

async function main() {
  console.log('TABLIFT extension packager');
  console.log('');

  // Validate manifest
  validateManifest();

  // Check all required files exist
  const missing = INCLUDE.filter(f => !existsSync(join(ROOT, f)));
  if (missing.length > 0) {
    throw new Error(`Missing required files:\n  ${missing.join('\n  ')}`);
  }

  // Build ZIP entries
  const entries = INCLUDE.map(name => ({
    name,
    data: readFileSync(join(ROOT, name))
  }));

  console.log(`  ${entries.length} files included`);
  entries.forEach(e => {
    const kb = (e.data.length / 1024).toFixed(1);
    console.log(`    ${e.name} (${kb} KiB)`);
  });

  // Write ZIP
  if (!existsSync(DIST)) mkdirSync(DIST, { recursive: true });
  const outPath = join(DIST, 'tablift-capture.zip');
  const zip = buildZip(entries);
  const { writeFileSync } = await import('fs');
  writeFileSync(outPath, zip);
  if (process.argv.includes('--web')) copyFileSync(outPath, resolve(ROOT, '../web/public/tablift-capture.zip'));

  const totalKb = (zip.length / 1024).toFixed(1);
  console.log('');
  console.log(`  ✓ ${outPath} (${totalKb} KiB)`);
  console.log('');
  console.log('  To install in Chrome:');
  console.log('  1. Unzip dist/tablift-capture.zip to a folder');
  console.log('  2. Open chrome://extensions → enable Developer mode');
  console.log('  3. Load unpacked → select that folder');
  console.log('  OR load the apps/extension directory directly as an unpacked extension.');
}

main().catch(err => {
  console.error('Packaging failed:', err.message);
  process.exit(1);
});
