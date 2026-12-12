// rec/extract.mjs — ดึงเฟรมภาพอัดจอตาม cuts.js ไปไว้ที่ footage/frames/<ช็อต>/<ท่อน>_NNNN.jpg
import { CUTS, FOOT_FPS, pieceFrames } from '../cuts.js';
import { execFileSync } from 'node:child_process'; import fs from 'node:fs'; import path from 'node:path';
import { HERE } from './browser.mjs';
const F = path.join(HERE, 'footage');
for (const [id, ps] of Object.entries(CUTS)) {
  const dir = path.join(F, 'frames', id); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  ps.forEach((p, i) => {
    const [cx, cy, cw, ch] = p.crop, n = pieceFrames(p);
    const vf = `crop=${cw}:${ch}:${cx}:${cy},scale=1600:900:flags=lanczos`;
    const args = p.speed === 0
      ? ['-ss', String(p.s), '-i', p.file, '-frames:v', '1', '-vf', vf]
      : ['-ss', String(p.s), '-t', String(p.d * p.speed + 0.3), '-i', p.file, '-vf', `setpts=(PTS-STARTPTS)/${p.speed},fps=${FOOT_FPS},${vf}`, '-frames:v', String(n)];
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...args, '-q:v', '3', path.join('frames', id, `${i}_%04d.jpg`)], { cwd: F });
    const got = fs.readdirSync(dir).filter(f => f.startsWith(i + '_')).length;
    console.log(id, i, 'frames', got, '/', p.speed === 0 ? 1 : n);
  });
}
