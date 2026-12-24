// Web 画面を順に開いて、注釈付きのスクリーンショットと動画(webm)を保存する。ログインが必要なら config の login で行う。
// 使い方: node capture.js <config.json>
//
// 動画は「画面の表示が終わってから次の画面へ移るまで」の区間だけを録ってつなぐ(chrome.js の createRecorder)。
// ログイン画面やページ読み込み中の白い画面は入らない。帯(何を見る画面か)と枠・吹き出しは最初のコマから表示されている。
// actions(画面での操作)があるページは、帯を出した状態で録画を始め、操作の様子 → 枠・吹き出しの順に録る。
//
// config.json の例(証跡取得モード):
// {
//   "label": "after",                       // before / after など。出力ファイル名の接頭辞。before→「修正前」、after→「修正後」の帯になる
//   "baseUrl": "http://localhost:3000",     // pages[].url / login.url が "/" で始まるときの接頭辞
//   "outDir": "/tmp/evidence",              // 出力先(リポジトリの外の一時ディレクトリにすること)
//   "port": 9330,                           // CDP ポート(同時実行する場合はずらす)
//   "video": true,                          // 動画を録るか(省略時 true)
//   "videoPerPage": true,                   // 通しの動画({label}.webm)に加えて、画面ごとの動画({label}_{name}.webm)も書き出す(省略時 false)。
//                                           // 修正前・修正後の同じ画面を compose-video.js で「修正前 → 修正後」の1本につなぎ、修正対象ごとの動画にするため
//   "apiRewrite": { "from": "https://localhost:8888/", "to": "https://localhost:8889/" },  // API の向き先を差し替える(省略可。
//                                           // 修正後の API を worktree の検証用コンテナで立てたときに、画面はそのまま修正後を撮る)
//   "fulfill": [ { "url": "https://example.com/assets/app.js", "path": "/tmp/app.js" } ],  // 指定した URL の応答を手元のファイルに
//                                           // 差し替える(省略可。contentType は拡張子から決まる。差し替えた内容は証跡の説明に書く)
//   "block": [ { "url": "https://api.example.com/**", "methods": ["POST"], "allow": "getStatus" } ],  // 書き込みの通信を止める(省略可)。
//                                           // url は Playwright の route の glob。methods の既定は POST・PUT・PATCH・DELETE。allow(正規表現)に
//                                           // 当たる URL は止めない。共有の環境で、保存の前の検証だけを撮るときの安全策。止めた通信は結果の blocked に出る
//                                           // "fromPage": "<pages[].name>" を書くと、その画面を撮り始めてから効く(block・fail で使える。
//                                           // 正常な画面 → 読み込み直したら取得に失敗した画面、のように 1 本の中で切り替えるため)
//   "rewrite": [ { "url": "**/graphql**", "methods": ["POST"], "bodyMatch": "fetchItems", "script": "/tmp/rewrite.js" } ],  // 指定した通信の
//                                           // 応答(JSON)を書き換えて返す(省略可)。bodyMatch(正規表現)は送る本文に当たるものだけに絞る。script は
//                                           // module.exports = (json, { url, body }) => 書き換えた json。環境に無い状態(0 件・エラーの値など)を、
//                                           // 共有の環境に書き込まずに画面に出すため。書き換えたことと中身は、帯の前提と証跡の説明に必ず書く
//   "fail": [ { "url": "**/graphql**", "methods": ["POST"], "bodyMatch": "fetchItem[\\s\\S]*item-2", "status": 400 } ],  // 指定した通信を
//                                           // 送らずに、status(既定 500)の応答で失敗させる(省略可)。bodyMatch(正規表現)は送る本文に当たるものだけに絞る。
//                                           // body を書くとその JSON を応答の本文にする。途中の 1 件だけが失敗したときの画面(エラーの表示・後始末)を、
//                                           // 共有の環境を壊さずに撮るため。失敗させたことと対象は、帯の前提と証跡の説明に必ず書く。失敗させた通信は結果の failed に出る
//                                           // body の代わりに "script" を書くと、module.exports = ({ url, body }) => 応答の JSON を呼んで作る(送る内容を映した応答や、呼ぶたびに
//                                           // 違う ID を返すため)。"status": 200 と合わせれば、保存の通信を送らずに「保存できた」画面を撮れる。rewrite と同じファイルを
//                                           // 指せば状態を共有でき、保存したことにした行を一覧の応答に足せる
//                                           // "headers" を書くと応答のヘッダーに足す。画面と別のドメインの API(まだ環境に入っていない API など)を差し替えるときは
//                                           // { "access-control-allow-origin": "*" } を書く(無いとブラウザが応答を読めない)
//                                           // script の応答に "$status": 503 を入れると、その呼び出しだけ status を変えられる(途中から失敗する通信など)
//   "delay": [ { "url": "https://auth.example.com/oauth2/token", "ms": 3000, "methods": ["POST"] } ],  // 指定した通信を、送る前に ms だけ
//                                           // 待たせる(省略可。methods を省くとすべて)。トークンの更新・API の応答が遅いときの画面を撮るため。
//                                           // アプリ側に時間切れ(タイムアウト)があれば、それより短くする。遅らせたことは証跡の説明に書く
//   "ignoreHTTPSErrors": true,              // 開発サーバーの自己署名証明書を通すか(省略時 true。localhost 以外を撮るなら false 推奨)
//   "profile": "<Chrome のプロファイルのディレクトリ>", // ログイン済みのプロファイルで撮る(省略時は使い捨て)。GitHub の Actions のログなど、
//                                           // ログインしないと見られない画面に使う。github-attach.js login のプロファイルを指定できる
//   "viewport": { "width": 1400, "height": 900 },
//   "banner": { "text": "修正後", "color": "green" },  // 帯の札(省略時は label と labels から決める。null で札なし)
//   "labels": { "before": { "text": "Before", "color": "red" } },  // label → 帯の札の対応を足す・変える(省略可)
//   "bannerPos": "auto",                    // 帯の位置(動画)。auto(既定)は上端に出し、注釈・前提・操作する場所が帯に隠れるなら
//                                           // 下端へ移す。top / bottom で固定する。pages[].bannerPos で画面ごとにも指定できる
//   "hold": 4000,                           // 1画面を見せる時間(ms)。枠・吹き出しを出してから暗転までの長さ。pages[].hold で画面ごとにも指定できる。
//                                           // 吹き出しの文字数から決まる「読める長さ」(readableMs。3〜8 秒)より短い値は、その長さに延ばす
//   "webauthn": true,                       // WebAuthn(パスキー)の仮想の認証器(CDP の WebAuthn.addVirtualAuthenticator)をつないでから開く(省略可)。
//                                           // true で ctap2・internal・常駐鍵・本人確認ありの認証器。オブジェクトなら addVirtualAuthenticator の options に重ねる。
//                                           // 本物の認証器が無い headless Chrome でパスキーの登録・ログインを撮るため。actions の { "webauthnReset": true } で
//                                           // 今の認証器を外して新しい認証器につなぎ直す(同じ認証器では、登録済みとして 2 つ目の登録を断られるため)
//   "shotAt": 300,                          // スクショを撮る時点(枠・吹き出しを出してからの ms。既定は hold と同じ)。操作の直後の状態を
//                                           // 撮りたいときに早める。撮った後も動画は hold の残りだけ枠・吹き出しを見せてから暗転する。pages[].shotAt も可
//   "login": {                              // 省略するとログインしない
//     "url": "/login",
//     "actions": [ { "fill": ["input[name=user]", "testuser"] }, { "fill": ["input[type=password]", "${env:APP_PASSWORD}"] },
//                  { "click": "button[type=submit]" } ],
//     "waitUrlNot": "/login",               // この文字列を含まない URL に移ったらログイン完了(省略時は actions の後に networkidle を待つ)
//     "waitText": "ホーム"                  // ログイン後の画面に出る文字(省略可)。出るまで待つ
//   },
//   // fill の値に "${env:名前}" と書くと、実行時に環境変数の値に置き換える。パスワードは config に直接書かず、この形で渡す
//   "pages": [
//     {
//       "name": "out-of-stock",              // 出力ファイル名(英数字・ハイフン)
//       "url": "/items/123",
//       "waitFor": "span.stock",             // 表示完了の目印(省略可。要素が存在すればよく、空でもよい)
//       "prepare": "<式>",                    // 録画を始める前(録らない区間)にページで実行する式(省略可)。サインイン中のメールアドレスなど、
//                                           // 動画に映したくないものを隠すのに使う。config の "prepare" は全ページに効く(ページの分より先に実行)。
//                                           // 操作で画面が読み込み直されたときも、録画を止めたまま実行し直す
//       "read": ["span.stock"],              // innerText を標準出力に出す要素(省略可)。期待値の判定に使う
//       "title": "在庫ゼロの商品（商品コード A-100）",     // 帯の見出し
//       "caption": "在庫が「0」と表示されることを確認",   // 帯の一文(何を見る画面か)
//       "banner": { "text": "修正前・修正不要", "color": "green" }, // 帯の札をこのページだけ変える(省略時は label の札)。
//                                           // 修正前でも、変更がないことを確かめるケースは「修正不要」と分かる札にする
//       "premise": { "target": "input[name=q]", "note": "在庫が 0 件の商品" },
//                                           // 前提条件(どういうデータか)。actions の最初から検索の間だけ枠と吹き出しで出し、
//                                           // actions の { "clearPremise": true } か、actions の終わりで消す(動画のみ。スクショには出さない)
//                                           // 検索結果・モーダルなど画面が変わるたびに、actions の { "premise": … } で
//                                           // 前提が満たされていること(対象のデータが見えている/見えていない)を示し直す
//       "annotate": [ { "target": "span.stock", "color": "green", "note": "「0」と表示される", "pos": "below" } ],
//       "clip": [ "main" ],                  // スクショに必ず含める範囲(省略時は注釈と対象だけ)
//       "actions": [ { "click": "セレクタ" }, { "fill": ["セレクタ", "値"] }, { "hover": "セレクタ" }, { "press": "Escape" },
//                    // click に "force": true を付けると、押せない(disabled)ボタンも押せるようになるのを待たずに押す(押しても何も起きないことを見せる)
//                    // fill に "instant": true を付けると 1 文字ずつ打たずに一度に入れる(上限の文字数を試す長い値など)
//                    { "blur": "セレクタ" }, { "waitEnabled": "セレクタ" }, { "waitText": "表示を待つ文字列" },
//                    { "waitUrl": "/items/" }, { "waitUrlNot": "/login" }, { "waitFor": "セレクタ" }, { "wait": 1000 },
//                    // 待ち(waitEnabled / waitText / waitUrl / waitUrlNot / waitFor)の上限は既定 60 秒。裏で走るジョブの終わりを待つなど、
//                    //   もっと掛かる待ちは "timeout": 300000 のように ms で延ばす
//                    { "select": ["select のセレクタ", "選択肢の value"] },
//                    { "upload": ["input[type=file]", "ファイルのパス"], "at": "ファイルを選ぶボタン(省略可)" },
//                    { "eval": "document.title" }, { "scrollY": 400 | "bottom" }, { "goBack": true },
//                    { "scrollTo": "セレクタ" } ]      // scrollTo はカーソルを動かさずにその要素まで画面を送る(既定は画面の中ほど。
//                    //   "block": "start", "offset": 150 で要素の上端を画面の上から 150px に置く)
//                    // { "premise": { "target": "table tr", "text": "A-100", "note": "在庫 0 件の商品が一覧に<b>表示されている</b>" } }
//                    //   … その時点の画面で前提を枠と吹き出しで示す(配列で複数可。"hold" ms 見せる。既定は読める長さ 3〜5 秒)
//                    // 「何秒で変わるか」を測るときは、click に "timer" を付けて画面右上のタイマーを始め、{ "waitTimer": {} } で止まるのを待つ:
//                    //   { "click": "button.apply", "timer": { "label": "反映から鍵が外れるまで",
//                    //     "until": { "selector": "td.e", "state": "notText", "value": "未入力条件あり" } } }, { "waitTimer": { "minMs": 0 } }
//                    //   until.state は gone / present / text / notText。until.selector は CSS セレクタ。whileVisible(CSS)を付けると、
//                    //   その要素が画面に映っている間だけ判定する。タイマーが動いている間は録画を止めない(cut もスクショもしない)
//                    // 画面の読み込みを待つだけの区間は "cut": true を付けると、その操作の待ち(wait*)の間を録画から詰める
//                    // (例: { "click": "a.next", "waitText": "検索結果", "cut": true })。暗転などは挟まずにつなぐ
//     }
//   ]
// }
//
// 注釈の書式は annotate.js 冒頭のコメント参照。動画なし("video": false。注釈モード)のときは apply で描いて撮る。
// url は "/..."(baseUrl 基準)のほか "https://..." や "file:///<一時ディレクトリ>/xxx.html"(csv2html.js の表など)も指定できる。
// annotate / notes が無いページは、highlight(赤 outline)・fullPage の従来形式で撮る。
const fs = require("fs");
const path = require("path");
const { launchChrome, createRecorder, sleep } = require("./chrome");

const BANNERS = { before: { text: "修正前", color: "red" }, after: { text: "修正後", color: "green" } };

// "${env:NAME}" を環境変数の値に置き換える(パスワードを config ファイルに残さないため)。未設定ならエラーにする
function resolveValue(v) {
  return String(v).replace(/\$\{env:([A-Za-z_][A-Za-z0-9_]*)\}/g, (_, name) => {
    if (process.env[name] === undefined) throw new Error(`環境変数 ${name} が設定されていません`);
    return process.env[name];
  });
}

const toUrl = (base, u) => (/^(https?|file):/.test(u) ? u : (base || "").replace(/\/$/, "") + u);

// 定期的に取りに行く画面は networkidle にならないので、load で開いてから networkidle は短く待つだけにする
// (表示の完了は pages[].waitFor / actions の waitText で待つ)
async function gotoSettled(page, url) {
  await page.goto(url, { waitUntil: "load", timeout: 120000 });
  await page.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => {});
}

async function login(page, base, { url, actions, waitUrlNot, waitText }) {
  // ログインの URL にトークンが入るとき(ログインリンクなど)は "${env:名前}" で渡せる
  await gotoSettled(page, toUrl(base, resolveValue(url)));
  await runActions(page, actions);
  if (waitUrlNot) await page.waitForURL((u) => !u.href.includes(waitUrlNot), { timeout: 60000 });
  // ログイン後の画面の目印(省略可)。認可コードの交換などで戻ってから時間がかかるアプリ向け
  if (waitText) await page.getByText(waitText).first().waitFor({ timeout: 300000 });
  await page.waitForLoadState("networkidle").catch(() => {});
  await sleep(1500);
}

// 動画では、クリック・入力する場所へカーソルを動かして波紋を出し、入力は1文字ずつ打つ(操作の様子が分かるように)
async function pointAt(page, loc) {
  const box = await loc.boundingBox();
  if (!box) return;
  // クリックで開いたメニューの項目など、操作する場所が後から帯の下に出ることがあるので、動かす前に帯をよける
  await page.evaluate((b) => window.__annot.avoid([b]), box);
  await page.evaluate(([x, y]) => window.__annot.cursorTo(x, y), [box.x + box.width / 2, box.y + box.height / 2]);
  await page.evaluate(() => window.__annot.clickMark());
}
// 仮想の認証器(config.webauthn)。webauthnReset で、つなぎ直すために今の認証器の ID を持っておく
const DEFAULT_AUTHENTICATOR = {
  protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true,
  isUserVerified: true, automaticPresenceSimulation: true,
};
const webauthn = { cdp: null, options: null, id: null };
async function connectAuthenticator() {
  if (webauthn.id) await webauthn.cdp.send("WebAuthn.removeVirtualAuthenticator", { authenticatorId: webauthn.id });
  ({ authenticatorId: webauthn.id } = await webauthn.cdp.send("WebAuthn.addVirtualAuthenticator", { options: webauthn.options }));
}
async function setupWebauthn(context, page, spec) {
  webauthn.cdp = await context.newCDPSession(page);
  webauthn.options = { ...DEFAULT_AUTHENTICATOR, ...(typeof spec === "object" ? spec : {}) };
  await webauthn.cdp.send("WebAuthn.enable");
  await connectAuthenticator();
}

async function runActions(page, actions, { cursor, recorder, beforeResume } = {}) {
  for (const a of actions || []) {
    if (a.webauthnReset) {
      if (!webauthn.cdp) throw new Error('webauthnReset には config の "webauthn" が要ります');
      await connectAuthenticator();
    }
    // "cut": true の操作は、待ち(wait*)の間だけ録画を止めて詰める。画面の読み込みを待つだけの区間は見せる必要がないため。
    // 暗転などは挟まず、待つ前のコマと待った後のコマをそのままつなぐ
    const cut = Boolean(a.cut && recorder);
    // 画面外の要素まで画面を送る(カーソルは動かさない)。近づくまで描画されない一覧で、下の要素を出すのに使う
    // (Playwright の scrollIntoViewIfNeeded は開いているダイアログを閉じてしまう画面があるので、ブラウザ標準の scrollIntoView で送る)
    // block: "start" と offset(px)で、要素の上端を画面の上から offset の位置に置ける(既定は画面の中ほど)
    if (a.scrollTo) {
      await page.locator(a.scrollTo).first().evaluate((e, { block, offset }) => {
        e.scrollIntoView({ block });
        if (!offset) return;
        for (let p = e.parentElement; p; p = p.parentElement) {
          if (p.scrollHeight > p.clientHeight && /(auto|scroll)/.test(getComputedStyle(p).overflowY)) { p.scrollBy(0, -offset); return; }
        }
        scrollBy(0, -offset);
      }, { block: a.block || "center", offset: a.offset || 0 });
    }
    if (a.click) {
      const loc = page.locator(a.click).first();
      if (cursor) await pointAt(page, loc);
      // "timer" を付けたクリックは、押す直前に画面右上のタイマーを始める(画面が until の状態になった瞬間に止まる)
      if (a.timer) await page.evaluate((o) => window.__annot.startTimer(o), a.timer);
      // "force": true は、押せない(disabled)ボタンでも押せるようになるのを待たずにその位置を押す(押しても何も起きないことを見せる)
      await loc.click(a.force ? { force: true } : undefined);
    }
    if (a.fill) {
      const loc = page.locator(a.fill[0]).first();
      // "instant": true は 1 文字ずつ打たずに一度に入れる(上限の文字数を試す長い文字列など、打つ様子を見せなくてよい値)
      if (cursor && a.instant) {
        await pointAt(page, loc);
        await loc.fill(resolveValue(a.fill[1]));
      } else if (cursor) {
        await pointAt(page, loc);
        await loc.fill("");
        await loc.pressSequentially(resolveValue(a.fill[1]), { delay: 120 });
      } else {
        await loc.fill(resolveValue(a.fill[1]));
      }
    }
    // select 要素の選択肢を値で選ぶ(例: { "select": ["select[name=semester_id]", "97"] })
    if (a.select) {
      const loc = page.locator(a.select[0]).first();
      if (cursor) await pointAt(page, loc);
      await loc.selectOption(String(a.select[1]));
    }
    // ファイルを選ぶ(例: { "upload": ["input[type=file]", "/tmp/edited.csv"], "at": "text=\"ファイルを選ぶ\"" })。
    // headless ではファイル選択のダイアログを操作できないので、入力欄へ直接ファイルを入れる。at があれば、カーソルをそのボタンへ動かして見せる
    if (a.upload) {
      if (cursor && a.at) await pointAt(page, page.locator(a.at).first());
      await page.locator(a.upload[0]).first().setInputFiles(resolveValue(a.upload[1]));
    }
    // ツールチップのようにマウスを重ねている間だけ出る表示に使う。この後の枠・吹き出し・撮影の間も重ねたまま
    if (a.hover) {
      const loc = page.locator(a.hover).first();
      await loc.scrollIntoViewIfNeeded();
      if (cursor) await pointAt(page, loc);
      await loc.hover();
    }
    if (a.press) await page.keyboard.press(a.press);
    // ページの中で JS を動かす(撮影用の目印を足す・状態を表示するなど)。アプリの挙動は変えない使い方に留める
    if (a.eval) await page.evaluate(a.eval);
    // 縦の位置で画面を送る。"bottom" で一番下まで
    if (a.scrollY !== undefined) await page.evaluate((y) => window.scrollTo(0, y === "bottom" ? document.documentElement.scrollHeight : y), a.scrollY);
    if (a.goBack) await page.goBack();
    if (a.blur) await page.locator(a.blur).first().blur();
    // タイマーが止まるまで待つ(minMs を付けると、タイマーを始めてからその時間がたつまでは待つ)。この待ちは cut しない
    if (a.waitTimer) await waitTimerDone(page, a.waitTimer.minMs ?? 0);
    if (cut && !a.waitTimer) await recorder.pause();
    // blur でバリデーションが走ってからボタンが活性化する画面などで使う
    if (a.waitEnabled) await page.waitForFunction((sel) => { const b = document.querySelector(sel); return b && !b.disabled; }, a.waitEnabled, { timeout: a.timeout ?? 60000 });
    if (a.waitText) await page.getByText(a.waitText).first().waitFor({ timeout: a.timeout ?? 60000 });
    if (a.waitUrl) await page.waitForURL((u) => u.href.includes(a.waitUrl), { timeout: a.timeout ?? 60000 });
    if (a.waitUrlNot) await page.waitForURL((u) => !u.href.includes(a.waitUrlNot), { timeout: a.timeout ?? 60000 });
    if (a.waitFor) await page.waitForSelector(a.waitFor, { state: "attached", timeout: a.timeout ?? 60000 });
    if (a.wait) await sleep(a.wait);
    if (cut && !a.waitTimer) {
      // 画面が移って帯・カーソルが消えていれば、録画を再開する前に出し直す
      if (beforeResume) await beforeResume();
      await recorder.resume();
    }
    if (a.clearPremise) await page.evaluate(() => window.__annot?.clearPremise());
    // 画面が変わって前提のデータが見えたところで、前提が満たされていることを枠と吹き出しで示し、読める長さだけ見せる。
    // 前の前提は消える(この前提は次の premise か clearPremise、actions の終わりで消える)
    if (a.premise) {
      const { missing, fit } = await page.evaluate((pr) => window.__annot.showPremise(pr), a.premise);
      if (missing.length) throw new Error(`前提の対象が見つかりません: ${missing.join(" / ")}`);
      reportFit("操作の途中の前提", fit);
      const ps = Array.isArray(a.premise) ? a.premise : [a.premise];
      await sleep(a.hold ?? readableMs({ annotate: ps }));
    }
  }
}

// 画面右上のタイマーが止まるのを待つ。タイマーが無ければすぐ戻る
async function waitTimerDone(page, minMs) {
  await page.waitForFunction((min) => {
    const s = window.__annot?.timerState?.();
    return !s || (s.done && s.elapsed >= min);
  }, minMs, { timeout: 60000, polling: 100 });
}

// 枠・吹き出しが録画に映る範囲(画面)からはみ出したときの annotate.js の始末(fitView の結果)を知らせ、ページの結果に残す。
// 送った・移しただけなら読めるが、off(収まらない吹き出し)があると動画で読めないので、文を短くするなどして撮り直す
let fitLog = [];
function reportFit(where, fit) {
  if (!fit || !(fit.scrolled || fit.moved || fit.off)) return;
  fitLog.push({ where, ...fit });
  const done = [fit.scrolled && `画面を ${fit.scrolled}px 送った`, fit.moved && `吹き出し ${fit.moved} 個を画面の中へ移した`].filter(Boolean).join("・");
  if (done) console.error(`${where}: 枠・吹き出しが画面からはみ出すので、${done}`);
  if (fit.off) console.error(`${where}: ※ 吹き出し ${fit.off} 個が画面に収まらず、動画では読めない(文を短くする・width を広げる・pos を変える)`);
}

// 吹き出し・説明を読み切るのに要る時間(ms)。日本語を 1 秒に 10 文字ほど読む前提で、目を移す時間を足す。
// 帯の一文は操作の間ずっと出ていて読まれているので数えない。長くしすぎると、止まった画面が続いてフリーズして見える
function readableMs({ annotate, notes }) {
  const text = [...(annotate || []).map((a) => a.note), ...(notes || []).map((n) => n.html)]
    .filter(Boolean).join("").replace(/<[^>]*>/g, "");
  return Math.min(5000, Math.max(3000, 1500 + text.length * 100));
}

// 帯を出した時点で画面にある、見せる対象(注釈・前提の対象と、操作する場所)の位置(ビューポート座標)。
// 録画を始める前に帯をよけておき、録画の途中で帯が動くことを減らす。まだ出ていない要素は、描いたとき・操作するときによける
async function targetBoxes(page, p) {
  const specs = [...(p.annotate || []), ...[].concat(p.premise || []), ...(p.actions || []).flatMap((a) => [].concat(a.premise || []))].map((a) => ({ target: a.target, text: a.text }));
  const boxes = await page.evaluate((ts) => ts.flatMap((t) => {
    try {
      const r = window.__annot.find(t.target, t.text)?.getBoundingClientRect();
      return r ? [{ x: r.x, y: r.y, width: r.width, height: r.height }] : [];
    } catch {
      return [];
    }
  }), specs);
  for (const sel of (p.actions || []).flatMap((a) => [a.click, a.fill?.[0], a.hover, a.upload && a.at]).filter(Boolean)) {
    const box = await page.locator(sel).first().boundingBox({ timeout: 1000 }).catch(() => null);
    if (box) boxes.push(box);
  }
  return boxes;
}

async function readTexts(page, sels) {
  const read = {};
  for (const sel of sels || []) {
    const loc = page.locator(sel).first();
    read[sel] = (await loc.count()) ? (await loc.innerText()).trim() : null;
  }
  return read;
}

// clip はデバイスピクセルで解釈されるため、devicePixelRatio が 1 でない環境でもずれないよう換算して撮る
async function clipShot(page, shot, { clip, dpr }) {
  const scaled = clip && { x: clip.x * dpr, y: clip.y * dpr, width: clip.width * dpr, height: clip.height * dpr };
  await page.screenshot({ path: shot, ...(scaled ? { clip: scaled, fullPage: true } : {}), scale: "css" });
}

async function main() {
  const config = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
  const { label, outDir, pages, baseUrl } = config;
  const viewport = config.viewport || { width: 1400, height: 900 };
  const recordVideo = config.video !== false;
  const hold = config.hold ?? 4000;
  const bannerSpec = config.banner === undefined ? { ...BANNERS, ...config.labels }[label] : config.banner;

  fs.mkdirSync(outDir, { recursive: true });
  const ignoreHTTPSErrors = config.ignoreHTTPSErrors !== false;
  const chrome = await launchChrome({ port: config.port || 9330, viewport, ignoreCertErrors: ignoreHTTPSErrors, profile: config.profile });
  const results = [];
  try {
    // 注釈の切り抜き座標(CSS ピクセル)と画像の座標を一致させる
    // profile を使うときは、そのログイン状態(Cookie)を持つ既定のコンテキストで開く。新しいコンテキストには Cookie が無い
    const context = config.profile
      ? chrome.browser.contexts()[0]
      : await chrome.newContext({ ignoreHTTPSErrors, viewport, deviceScaleFactor: 1 });
    // 画面はそのままで API だけ別のコンテナに向ける(修正後の API を別ポートで立てて撮る場合)
    if (config.apiRewrite) {
      const { from, to } = config.apiRewrite;
      await context.route(`${from}**`, (route) => route.continue({ url: route.request().url().replace(from, to) }));
    }
    // 配信されるファイルを手元のファイルに差し替える(本番相当のサイトで、画面の一部の動きだけを止めて撮る場合など)
    for (const { url, path: file } of config.fulfill || []) {
      await context.route(url, (route) => route.fulfill({ path: file }));
    }
    // 指定した通信を、送る前に ms だけ待たせる(遅い回線・混んだ API の再現)。待たせた通信は標準エラーに出す
    for (const rule of config.delay || []) {
      const methods = rule.methods ? rule.methods.map((m) => m.toUpperCase()) : null;
      await context.route(rule.url, async (route) => {
        const req = route.request();
        if (methods && !methods.includes(req.method())) return route.fallback();
        console.error(`delayed ${rule.ms}ms: ${req.method()} ${req.url().slice(0, 200)}`);
        await new Promise((resolve) => setTimeout(resolve, rule.ms));
        return route.fallback();
      });
    }
    // 指定した通信の応答(JSON)を、手元のスクリプトで書き換えてから画面に返す。書き換えた通信は標準エラーと結果の JSON に出す
    const rewritten = [];
    for (const rule of config.rewrite || []) {
      const methods = rule.methods ? rule.methods.map((m) => m.toUpperCase()) : null;
      const bodyMatch = rule.bodyMatch ? new RegExp(rule.bodyMatch) : null;
      const transform = require(path.resolve(rule.script));
      await context.route(rule.url, async (route) => {
        const req = route.request();
        if (methods && !methods.includes(req.method())) return route.fallback();
        const body = req.postData() || "";
        if (bodyMatch && !bodyMatch.test(body)) return route.fallback();
        const response = await route.fetch();
        const json = await response.json();
        const entry = `${req.method()} ${req.url().slice(0, 120)} ${(bodyMatch && body.match(bodyMatch)?.[0]) || ""}`;
        rewritten.push(entry);
        console.error(`rewritten: ${entry}`);
        return route.fulfill({ response, json: transform(json, { url: req.url(), body }) });
      });
    }
    // "fromPage" を書いた block / fail は、その名前の画面を撮り始めるまで効かせない(正常な画面 → 通信が失敗した画面、を 1 本で撮るため)
    const startedPages = new Set();
    const isActive = (rule) => !rule.fromPage || startedPages.has(rule.fromPage);
    // 指定した通信を失敗させる(途中の 1 件が失敗したときの画面を撮るため)。失敗させた通信は標準エラーと結果の JSON に出す
    const failed = [];
    for (const rule of config.fail || []) {
      const methods = rule.methods ? rule.methods.map((m) => m.toUpperCase()) : null;
      const bodyMatch = rule.bodyMatch ? new RegExp(rule.bodyMatch) : null;
      const respond = rule.script ? require(path.resolve(rule.script)) : null;
      await context.route(rule.url, (route) => {
        const req = route.request();
        if (methods && !methods.includes(req.method())) return route.fallback();
        const body = req.postData() || "";
        if (!isActive(rule) || (bodyMatch && !bodyMatch.test(body))) return route.fallback();
        const entry = `${req.method()} ${req.url().slice(0, 120)} ${(bodyMatch && body.match(bodyMatch)?.[0].slice(0, 120)) || ""}`;
        failed.push(entry);
        console.error(`failed: ${entry}`);
        const json = respond ? respond({ url: req.url(), body }) : rule.body || { message: "failed by capture.js" };
        const status = json?.$status || rule.status || 500;
        return route.fulfill({ status, contentType: "application/json", headers: rule.headers, body: JSON.stringify(json, (key, value) => (key === "$status" ? undefined : value)) });
      });
    }
    // 共有の環境で撮るときに、書き込みの通信を送らずに止める。止めた通信は標準エラーと結果の JSON に出す
    const blocked = [];
    for (const rule of config.block || []) {
      const methods = (rule.methods || ["POST", "PUT", "PATCH", "DELETE"]).map((m) => m.toUpperCase());
      const allow = rule.allow ? new RegExp(rule.allow) : null;
      await context.route(rule.url, (route) => {
        const req = route.request();
        if (!isActive(rule) || !methods.includes(req.method()) || (allow && allow.test(req.url()))) return route.fallback();
        const entry = `${req.method()} ${req.url().slice(0, 200)}`;
        blocked.push(entry);
        console.error(`blocked: ${entry}`);
        return route.abort("blockedbyclient");
      });
    }
    const page = await context.newPage();
    if (config.profile) await page.setViewportSize(viewport);
    // 注釈は addScriptTag で注入するので、CSP でインラインのスクリプトを禁じているサイト(GitHub など)でも描けるようにする
    await (await context.newCDPSession(page)).send("Page.setBypassCSP", { enabled: true });
    if (config.webauthn) await setupWebauthn(context, page, config.webauthn);
    const recorder = recordVideo ? await createRecorder(page, viewport) : null;
    if (config.login) await login(page, baseUrl, config.login);

    for (const [index, p] of pages.entries()) {
      if (recorder) recorder.setPage(p.name);
      startedPages.add(p.name);
      // url を省略したページは、今の画面から actions の操作で続ける(画面上の操作で別の画面へ移る様子を録る場合)
      if (p.url) {
        await gotoSettled(page, toUrl(baseUrl, p.url));
        // 修正前は「空欄」が事象のことが多く、空の要素は visible 扱いにならないため、存在だけを待つ
        if (p.waitFor) await page.waitForSelector(p.waitFor, { state: "attached", timeout: 60000 });
        // 非同期描画の完了を待つ
        await sleep(p.settle ?? 2000);
      }

      // 録画を始める前に、映したくないもの(サインイン中のメールアドレスなど)を隠す。録らない区間で行うので、どのコマにも出ない
      const prepare = async () => {
        for (const code of [config.prepare, p.prepare].filter(Boolean)) await page.evaluate(code);
      };
      await prepare();

      const shot = path.join(outDir, `${label}_${p.name}.png`);
      const annotated = Boolean(p.annotate || p.notes);
      const inject = () => page.addScriptTag({ path: path.join(__dirname, "annotate.js") });
      if (annotated || recordVideo) await inject();
      const spec = {
        title: p.title, caption: p.caption, annotate: p.annotate, notes: p.notes, clip: p.clip,
        numbered: p.numbered, spotlight: p.spotlight,
      };
      const banner = { banner: p.banner === undefined ? bannerSpec : p.banner, pos: p.bannerPos ?? config.bannerPos ?? "auto" };

      if (recordVideo) {
        // 観点(画面)ごとに: 暗転から明けて帯がスライドイン → (操作があればカーソル付きで操作) → 枠・吹き出し → 暗転
        // 帯(何を見る画面か)と枠・吹き出しは、操作がなければ明けた時点で表示されている
        // 最初の画面は暗転させない(動画の最初のコマがサムネイルになるため、枠・吹き出しのある画面から始める)。
        // 帯のスライドインは最初の画面にも入れ、何を目的にした確認かへ視線を誘導する
        const drawAnnotations = async () => {
          if (!annotated) return;
          const { missing, fit } = await page.evaluate((s) => window.__annot.draw(s), spec);
          if (missing.length) throw new Error(`${p.name}: 注釈の対象が見つかりません: ${missing.join(" / ")}`);
          reportFit(p.name, fit);
        };
        if (annotated || p.title || p.caption) await page.evaluate(([s, o]) => window.__annot.showBanner(s, o), [spec, banner]);
        if (!p.actions?.length) await drawAnnotations();
        await page.evaluate((bs) => window.__annot.avoid(bs, { instant: true }), await targetBoxes(page, p));
        await page.evaluate((cover) => window.__annot.prepareEnter({ cover }), index > 0);
        await recorder.resume();
        await page.evaluate(() => window.__annot.enter());
        if (p.actions?.length) {
          await sleep(300);
          if (p.premise) {
            const { missing, fit } = await page.evaluate((pr) => window.__annot.showPremise(pr), p.premise);
            if (missing.length) throw new Error(`${p.name}: 前提の対象が見つかりません: ${missing.join(" / ")}`);
            reportFit(`${p.name}(前提)`, fit);
            await sleep(p.premise.hold ?? 3000);
          }
          // 操作で画面が再読み込みされた場合はヘルパーを入れ直す
          const reinject = async () => {
            if (await page.evaluate(() => Boolean(window.__annot))) return;
            await prepare();
            await inject();
            await page.evaluate(([s, o]) => window.__annot.showBanner(s, o), [spec, { ...banner, keepEdge: true }]);
          };
          await runActions(page, p.actions, { cursor: true, recorder, beforeResume: reinject });
          await page.evaluate(() => window.__annot?.clearPremise());
          await reinject();
          await page.evaluate(() => window.__annot.hideCursor());
          await sleep(500);
          await drawAnnotations();
        }
        if (annotated) await page.evaluate(() => window.__annot.pulse());
        else await page.evaluate((sels) => sels.forEach((sel) => document.querySelectorAll(sel).forEach((el) => { el.style.outline = "3px solid red"; })), p.highlight || []);
        // 枠・吹き出しを見せる長さは、文字を読み切れる長さを下回らせない(短いと読めないまま暗転して動画として失敗する)。
        // スクショを早いタイミングで撮りたいとき(操作の直後の状態を撮る等)は shotAt で撮る時点だけを早め、動画は見せ続ける
        const showFor = Math.max(p.hold ?? hold, readableMs(spec));
        if (showFor > (p.hold ?? hold)) console.error(`${p.name}: hold を ${p.hold ?? hold}ms から ${showFor}ms に延ばしました(文字を読む時間)`);
        const shotAt = Math.min(p.shotAt ?? config.shotAt ?? showFor, showFor);
        await sleep(shotAt);
        // タイマーで時間を測っている間は録画を止めない(止めた区間は動画から詰まり、実際の経過時間と合わなくなる)
        await waitTimerDone(page, 0);
        await recorder.pause();
        // スクショ(帯を切り抜き範囲に寄せる)は録画を止めている間に撮り、暗転だけを録る
        const read = await readTexts(page, p.read);
        if (annotated) {
          await clipShot(page, shot, await page.evaluate(() => window.__annot.shot()));
          await page.evaluate(() => window.__annot.undock());
        } else {
          await page.screenshot({ path: shot, fullPage: Boolean(p.fullPage) });
        }
        await recorder.resume();
        await sleep(showFor - shotAt);
        // 最後の画面は暗転させずに終える(読める長さは showFor で見せ終わっているので、それ以上は止まった画面を足さない)
        if (index < pages.length - 1) await page.evaluate(() => window.__annot.leave());
        await recorder.pause();
        results.push({ name: p.name, url: page.url(), screenshot: shot, read, ...(fitLog.length ? { fit: fitLog } : {}) });
        fitLog = [];
        continue;
      }

      await runActions(page, p.actions);
      const read = await readTexts(page, p.read);
      if (annotated) {
        const res = await page.evaluate((s) => window.__annot.apply(s), spec);
        if (res.missing.length) throw new Error(`${p.name}: 注釈の対象が見つかりません: ${res.missing.join(" / ")}`);
        await clipShot(page, shot, res);
      } else {
        await page.evaluate((sels) => {
          for (const sel of sels) {
            document.querySelectorAll(sel).forEach((el) => { el.style.outline = "3px solid red"; });
          }
        }, p.highlight || []);
        await page.screenshot({ path: shot, fullPage: Boolean(p.fullPage) });
      }
      results.push({ name: p.name, url: page.url(), screenshot: shot, read });
    }
    if (blocked.length) results.push({ blocked });
    if (failed.length) results.push({ failed });
    if (rewritten.length) results.push({ rewritten });
    if (recorder && config.videoPerPage) results.push({ pageVideos: await recorder.savePages(outDir, label) });
    if (recorder) results.push({ video: await recorder.save(path.join(outDir, `${label}.webm`)) });
  } finally {
    await chrome.close();
  }
  console.log(JSON.stringify({ label, results }, null, 2));
}

main().catch((e) => {
  console.error(e.message || e);
  process.exit(1);
});
