// Assemble the demo video from the recorder's frames + narration.
// Usage: node scripts/record/assemble.mjs
// Reads demo/run-log.json (scenes + frame timestamps) and demo/audio/seg*.mp3.
// Writes demo/hometasks-solana-demo-en.mp4 (H.264 + AAC, burned-in EN subs)
// and   demo/hometasks-solana-demo-en.srt (matching subtitles).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execSync, spawnSync } from 'node:child_process';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const DEMO = path.join(ROOT, 'demo');
const FRAMES = path.join(DEMO, 'frames');
const AUDIO = path.join(DEMO, 'audio');
const LOG = JSON.parse(fs.readFileSync(path.join(DEMO, 'run-log.json'), 'utf8'));
const OUT_MP4 = path.join(DEMO, 'hometasks-solana-demo-en.mp4');
const OUT_SRT = path.join(DEMO, 'hometasks-solana-demo-en.srt');
const CONCAT = path.join(DEMO, 'concat.txt');

const SEGMENTS = [
  { id: 's1', file: 'seg1.mp3', text: 'HomeTasks turns household chores into Solana rewards. This is our demo family on Solana devnet: five members, each with their own test wallet. No real money here — everything runs on test SOL.' },
  { id: 's2', file: 'seg2.mp3', text: 'Mom funds the family pot with one hundred reais. The app mints HTUSD, a demo token that stands in for USDC, and sends it to the pot wallet. Both steps are real transactions on devnet, and you can check each one on Solscan.' },
  { id: 's3', file: 'seg3.mp3', text: 'Mom creates a chore: wash the pots and pans, ten reais. Her daughter claims it, does the work, and uploads a before photo and an after photo as proof. Only the person who funded the task can approve it — and the payment is instant.' },
  { id: 's4', file: 'seg4.mp3', text: 'Ninety percent goes to whoever did the work, ten percent to the house pot. And the daughter earns experience points and climbs the family leaderboard.' },
  { id: 's5', file: 'seg5.mp3', text: 'Each character becomes an NFT on devnet, and every finished chore earns a collectible achievement badge — also an NFT, with its own Solscan link.' },
  { id: 's6', file: 'seg6.mp3', text: 'The money earned can be put to work in Solana DeFi options — simulated in this demo, no real protocol involved. And everything is recorded in the history, with links to the blockchain. HomeTasks: chore done, reward in the wallet.' },
];

function ffprobeDuration(file) {
  const out = execSync(`ffprobe -v error -show_entries format=duration -of csv=p=0 ${JSON.stringify(file)}`, { encoding: 'utf8' });
  return parseFloat(out.trim());
}
function srtTime(sec) {
  const ms = Math.round(sec * 1000);
  const h = String(Math.floor(ms / 3600000)).padStart(2, '0');
  const m = String(Math.floor((ms % 3600000) / 60000)).padStart(2, '0');
  const s = String(Math.floor((ms % 60000) / 1000)).padStart(2, '0');
  const r = String(ms % 1000).padStart(3, '0');
  return `${h}:${m}:${s},${r}`;
}
// Split text into cues of at most 2 lines x 42 chars.
function splitCues(text) {
  const words = text.split(' ');
  const lines = [];
  let line = '';
  for (const w of words) {
    if ((line + ' ' + w).trim().length > 42 && line) { lines.push(line.trim()); line = w; }
    else line = (line + ' ' + w).trim();
  }
  if (line) lines.push(line);
  const cues = [];
  for (let i = 0; i < lines.length; i += 2) cues.push(lines.slice(i, i + 2).join('\n'));
  return cues;
}

const total = LOG.totalSeconds;
const scenes = Object.fromEntries(LOG.scenes.map((s) => [s.id, s.start]));
const OFFSET = 0.8; // narration starts 0.8s into each scene

// --- SRT ---
const cues = [];
for (const seg of SEGMENTS) {
  const dur = ffprobeDuration(path.join(AUDIO, seg.file));
  seg.duration = dur;
  const start = scenes[seg.id] + OFFSET;
  const parts = splitCues(seg.text);
  const per = dur / parts.length;
  parts.forEach((text, i) => {
    cues.push({ start: start + i * per, end: Math.min(start + (i + 1) * per - 0.08, total), text });
  });
  console.log(`${seg.id}: audio ${dur.toFixed(2)}s, scene starts ${scenes[seg.id]}s, ${parts.length} cues`);
}
cues.sort((a, b) => a.start - b.start);
const srt = cues.map((c, i) => `${i + 1}\n${srtTime(c.start)} --> ${srtTime(c.end)}\n${c.text}\n`).join('\n');
fs.writeFileSync(OUT_SRT, srt);
console.log(`wrote ${OUT_SRT} (${cues.length} cues)`);

// --- concat list with real per-frame durations ---
const ft = LOG.frameTimes;
const lines = [];
for (let i = 0; i < ft.length; i++) {
  const f = ft[i];
  const next = ft[i + 1];
  let dur = next ? next.at - f.at : total - f.at;
  if (dur <= 0.005) continue; // drop near-duplicate frames
  // No cap: during static holds the screencast emits few frames, so a
  // single frame may legitimately span many seconds — capping it would
  // silently shorten the video.
  lines.push(`file '${path.join(FRAMES, `f${String(f.idx).padStart(5, '0')}.jpg`)}'`);
  lines.push(`duration ${dur.toFixed(3)}`);
}
// concat demuxer: repeat the last file (its duration comes from the repeat)
const lastFile = path.join(FRAMES, `f${String(ft[ft.length - 1].idx).padStart(5, '0')}.jpg`);
lines.push(`file '${lastFile}'`);
fs.writeFileSync(CONCAT, lines.join('\n') + '\n');
console.log(`concat: ${ft.length} frames, video length ${total}s`);

// --- ffmpeg: video + mixed narration + burned-in subs ---
const delayFilters = SEGMENTS.map((seg, i) => {
  const delayMs = Math.round((scenes[seg.id] + OFFSET) * 1000);
  return `[${i + 1}:a]adelay=${delayMs}|${delayMs}[a${i}]`;
}).join(';');
const amix = SEGMENTS.map((_, i) => `[a${i}]`).join('') + `amix=inputs=${SEGMENTS.length}:normalize=0,apad[aout]`;
const videoChain = `[0:v]fps=30,scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2,subtitles=${OUT_SRT.replace(/:/g, '\\:')}:force_style='FontName=DejaVu Sans,FontSize=20,PrimaryColour=&HFFFFFF&,OutlineColour=&H000000&,BorderStyle=1,Outline=2,Alignment=2,MarginV=16'[vout]`;
const filterComplex = `${videoChain};${delayFilters};${amix}`;
const args = [
  '-y',
  '-f', 'concat', '-safe', '0', '-i', CONCAT,
  ...SEGMENTS.flatMap((seg) => ['-i', path.join(AUDIO, seg.file)]),
  '-filter_complex', filterComplex,
  '-map', '[vout]', '-map', '[aout]',
  '-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-pix_fmt', 'yuv420p',
  '-r', '30',
  '-c:a', 'aac', '-b:a', '128k',
  '-t', String(total),
  '-movflags', '+faststart',
  OUT_MP4,
];
console.log('running ffmpeg…');
const res = spawnSync('ffmpeg', args, { stdio: 'inherit' });
if (res.status !== 0) {
  console.error('ffmpeg failed with status', res.status);
  process.exit(1);
}
console.log('wrote', OUT_MP4);
