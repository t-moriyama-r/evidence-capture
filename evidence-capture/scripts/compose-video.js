// 修正前・修正後の画面ごとの動画(capture.js の "videoPerPage": true で出る {label}_{name}.webm)を、
// 修正対象ごとに「修正前 → 修正後」の 1 本({name}_video_{動画名}.webm)につなぐ。
// 修正前・修正後を別々の通しの動画にすると、レビュアーが 2 本の中から同じ場面を探して見比べることになるため、
// 修正対象ごとに前後を続けて見せる。帯(修正前 / 修正後)は各画面の頭に入っているので、つなぎ目の目印になる。
// 使い方: node compose-video.js <config.json>
//
// config.json の例:
// {
//   "outDir": "/tmp/evidence",              // capture.js と同じ出力先(相対パスはここから)
//   "name": "ISSUE-123",                    // 出力ファイル名の接頭辞(英数字・ハイフン)
//   "videos": [
//     { "name": "out-of-stock",             // 修正対象の名前(出力 ISSUE-123_video_out-of-stock.webm)
//       "before": ["before_list.webm", "before_detail.webm"],  // 修正前に見せる画面の動画(この順につなぐ)
//       "after": ["after_list.webm", "after_detail.webm"] },   // 修正後に見せる画面の動画
//     { "name": "new-button", "before": [], "after": ["after_new.webm"] }  // 修正後にしかない画面は after だけでよい
//   ]
// }
// 画面名だけ("list")を書いたときは {before|after}_{画面名}.webm とみなす。
// つなぐ動画は同じ設定(同じ viewport)で撮ったものにすること。中身を作り直さずに(-c copy)つなぐため、大きさが違うと失敗する。
// 出力は webm。GitHub に貼るときは github-attach.js mp4 で mp4 にする。
// つなぐのには ffmpeg-static(github-attach.js の mp4 と同じ。%LOCALAPPDATA%/evidence-capture/tools など)を使う。
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");
const { dataDir } = require("./chrome");

const cfg = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
const outDir = cfg.outDir;
// Playwright 同梱の ffmpeg には動画をつなぐ機能(concat)が無いので、mp4 への変換(github-attach.js)と同じ ffmpeg-static を使う
const TOOLS = dataDir("evidence-capture/tools");
let exe;
try {
  exe = require(path.join(TOOLS, "node_modules", "ffmpeg-static"));
} catch {
  throw new Error(`動画をつなぐ ffmpeg がありません。次を実行してから再実行してください:
  npm install --prefix "${TOOLS}" ffmpeg-static@5.3.0`);
}
const resolve = (label, v) => path.resolve(outDir, v.endsWith(".webm") ? v : `${label}_${v}.webm`);

const results = [];
for (const v of cfg.videos) {
  const files = [...(v.before || []).map((f) => resolve("before", f)), ...(v.after || []).map((f) => resolve("after", f))];
  if (!files.length) throw new Error(`${v.name}: before / after のどちらにも動画がありません`);
  const missing = files.filter((f) => !fs.existsSync(f));
  if (missing.length) throw new Error(`${v.name}: 動画が見つかりません: ${missing.join(" / ")}`);
  const dest = path.join(outDir, `${cfg.name}_video_${v.name}.webm`);
  // concat デマルチプレクサに渡す一覧(パスの ' は '\'' に置き換える)
  const list = path.join(os.tmpdir(), `compose-video-${process.pid}-${v.name}.txt`);
  fs.writeFileSync(list, files.map((f) => `file '${f.replace(/\\/g, "/").replace(/'/g, "'\\''")}'`).join("\n") + "\n");
  const r = spawnSync(exe, ["-hide_banner", "-loglevel", "error", "-y", "-f", "concat", "-safe", "0", "-i", list, "-c", "copy", dest], { encoding: "utf8" });
  fs.rmSync(list, { force: true });
  if (r.status !== 0) throw new Error(`${v.name}: ffmpeg: ${r.stderr}`);
  results.push({ name: v.name, video: dest, parts: files.map((f) => path.basename(f)) });
}
console.log(JSON.stringify(results, null, 2));
