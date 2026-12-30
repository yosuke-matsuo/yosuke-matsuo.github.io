# yosuke-matsuo.github.io の作業ルール

松尾洋介（九州医療科学大学 薬化学講座）の研究者ページと HRMS Calc。GitHub Pages（main ブランチのルート、ビルドなし）で公開。

## 進め方
- 説明・報告は日本語。時刻は日本時間（JST）だけで書く。
- main には直接 push しない。ブランチで作業し、プルリクエストを通して main に入れる。
- 変更をコミット・push したら、確認を待たずにプルリクエストまで作成する（ブランチのプルリクエストが Merge 済みなら、最新の main からやり直して新しいプルリクエストにする）。説明には変更内容とテスト結果を書く。
- プルリクエストはドラフトにしない。CI がすべて成功し、Codex のコードレビューとセキュリティレビューが最新のコミットで終わり、未解決の指摘がなく、main と衝突していなければ、持ち主の確認を待たずに Merge する（Merge commit）。Merge 後は main の中身がテストしたものと同じことを確かめて、持ち主に報告する。持ち主が「Merge しないで」と言ったプルリクエストは Merge しない。
- プルリクエストは Codex が自動でレビューする。作成済みのプルリクエストに追加で push したときは「@codex review」とコメントして再レビューを依頼する。Codex の指摘はコードで妥当か確かめ、妥当なものは修正し、各指摘に対応内容を返信する。
- PR・コミットメッセージに claude.ai のセッションなど Claude の特定のページへのリンクを付けない。
- 変更後は _dev/tests のテストを実行し、結果（実行できなかったテストを含む）を報告する。確認していないことを確認済みと書かない。
- 記述の根拠・数値・文献情報が手元で確かめられないときは、必要に応じてウェブ上の情報（公式マニュアル、原著、PubMed などのデータベース）を調べ、確かめた出典と確かめられなかった点を報告する。
- 持ち主に「今やるべきこと」を聞かれたら、持ち主に頼んでいること（データの用意、判断）も含めて、残っている作業をすべて挙げる。
- 持ち主へのお願いには、今すぐできることだけを入れる。
- ツールを別のリポジトリ（GitHub の Release と Zenodo の DOI）でリリースする前に、持ち主が別のモデルで外部レビューを受ける。報告の指摘をコードで確かめ、妥当なものを直してから Release を作る（Release の作成は持ち主の承認のあと）。レビューの依頼文には、結果を 1 つの zip（報告の Markdown、再現する入力のファイル、あれば修正案のパッチ）にまとめて返すよう書く。リリース用のコピーは `python3 _dev/release_tool.py <ツール> <出力先> <版> <日付>` で作り、README・CITATION.cff の元は _dev/release/<ツール>/ に置く。

## 必ず守ること
- google53ef92aca7338314.html（Search Console の確認ファイル）は削除・変更しない。
- 未発表のデータは載せない。メールアドレスは画像（images/email.png）だけで表示し、文字・リンクにしない。
- リポジトリ・PR（説明・コメント）・コミットメッセージはすべて公開され、push した内容は履歴に残る。未発表のデータ、投稿前の原稿、共同研究者とのやり取り、個人情報（メールアドレスなど）、ユーザーが貼り付けた資料の原文は、ファイル・PR・コミットに書かない（PR には変更の要約と結論だけを書く）。
- 開発用のファイルやメモは _dev/ か .claude/ に置く（GitHub Pages で公開されない）。ルートに README や .md を置かない。.nojekyll は追加しない。
- 依頼に必要のない変更（特に研究内容・業績のページ）はしない。デザイン・配色・簡潔な文章を保ち、装飾や冗長な説明を増やさない。
- 文章・画面を直すときは、科学的な正確性を最優先する。日本語・英語とも、生成AIらしい書き方、冗長な説明、念押しだけの否定文を書かない。基準には [minorun365/unslop-ai-app](https://github.com/minorun365/unslop-ai-app) の skills/app-ui-design と tools/check-ui.mjs も使う。
- 英語は綴りも日付もアメリカ式で書く（例：Last updated: November 29, 2026）。

## 個人ページ（index / research / publications / tools / 404、Gaussian入門 gaussian/）
- 日本語のページが元。英語は文字だけの要素なら data-ja・data-en 属性、リンクなどを含む文は <template data-lang="en"> に入れた <span data-lang="en" hidden>（初期 HTML の本文は日本語だけにする）。
- Gaussian入門（gaussian/）は Gaussian の計算の基礎・計算条件・エラー対応と計算化学ソフトのページ。未公開のソフトへの言及と実例ファイルへのリンクは載せない。
- 英語版 en/*.html（index・research・publications・tools）と en/gaussian/*.html は `python3 _dev/build_en.py` で日本語のページから作る。手で編集しない。個人ページを変更したら実行する（テストで一致を確認）。日英のページは hreflang で対にし、言語ボタンはもう一方のページへ移る。?lang= の古いリンクも対応するページへ移す。404 はページ内で切り替える。
- 外部リンクは target="_blank" rel="noopener noreferrer"。
- 個人ページ（404 を含む）を変更したら、styles.css・app.js の版番号（?v=日付-番号）を全ページで同じ新しい値にする。最終更新日は内容を変えたページだけ、sitemap.xml の lastmod を更新してから `python3 _dev/set_footer_dates.py` でフッターに反映する（版番号だけの変更では日付を変えない。404 はサイトマップにないのでフッターを直接直す。テストで確認）。
- 業績ページの画像は width・height に実寸、先頭以外は loading="lazy"、decoding="async"。画像の文字が読めなくなる圧縮はしない。
- 画面の作り（[anthropics/skills の frontend-design](https://github.com/anthropics/skills/blob/main/skills/frontend-design/SKILL.md) のうちこのサイトに合う部分）：
  - 番号・罫線・枠・ラベルは内容の構造を表すときだけ使う（番号は手順や年表など順番のある内容だけ）。中身が1行の節に大きな見出しと余白を付けない。
  - 日本語の本文は1行45字程度まで（styles.css の max-width: 45em）。表・図・カードは除く。
  - 見出しの一部の語だけの強調、すべて大文字のラベル、見出しの上の小さなラベル、リンク文字の末尾の「→」、自動で動く演出、全カードへのホバー演出は加えない。
  - スマートフォン幅（390px）で横にはみ出さない、キーボード操作のフォーカスが見える、動きを減らす設定に従う。見た目を変えたらデスクトップとスマートフォン幅のスクリーンショットで確かめる。

## HRMS Calc（hrms-calc/）
- ブラウザー内で完結する静的ツール。入力内容を外部に送信する処理を加えない。「計算はすべてブラウザー内で行い、入力した内容はどこにも送信しません。」をページ内（ツールの下、計算方法の前）に残す。
- 構造の名前の規則は、見つかった書き方を 1 つずつ加えず、titles.js の量の名前・単位・状態の表（QUANTITY_WORDS、ENERGY_UNIT など）に加える。新しい規則は、同じ役割の規則をまとめられないかを先に確かめる。
- 文字列は text.js の strings（ja と en の両方）。日本語版 hrms-calc/index.html と英語版 hrms-calc/en/index.html は、`node _dev/build_hrms_en.mjs` で文字列を HTML に書き込んで作る（英語版は手で編集しない）。index.html か text.js を変更したら実行する（テストで一致を確認）。言語ボタンはもう一方のページへ移り、「#」以降の入力値も引き継ぐ。?lang= の古いリンクも対応するページへ移す。
- hrms-calc のファイルを変更したら、読み込み先に付けている版番号（?v=日付-番号）を全ファイルで同じ新しい値に更新する（古いファイルがブラウザーに残って新旧が混ざるのを防ぐ。テストで確認）。
- JS（core.js・si.js・app.js・worker.js・text.js など）は、不具合や分かりにくさを確かめたうえで、適切な修正なら直してよい。直したら、再現した入力をテストに加える。
- 論文記載チェック（si.js の checkText）の読み取りを変える変更では、_dev/hrms-bench の run.mjs で前の版と同じ試料（Coord3D と共通）で比べ、判定が変わった記載を確かめ、results.tsv に記録して、読み取れた率を前回と並べて報告する（方法は _dev/coord3d-notes.txt）。
- データの値（constants.js：NIST の最も存在比の高い同位体の質量、電子質量 0.0005485799090441 Da = CODATA 2022。isotopes.js：NIST の存在比。atomic-weights.js：CIAAW の標準原子量の簡略値）は、出典の原表と照合した根拠がある場合だけ変更する。
- m/z = (Σ nᵢmᵢ − z·mₑ)/|z|。電子の質量の説明と Christmann, Org. Lett. 2025, 27, 4–7（https://doi.org/10.1021/acs.orglett.4c03458）へのリンクを残す。
- 表記：入力欄以外の分子式は原子数を下付き、イオンの電荷は上付き、m/z の m と z はイタリック（text.js の rich() を使う）。<option> は Unicode の上付き・下付き文字。
- 論文・SI用の記載文は J. Org. Chem.（ACS）の投稿規定の例の書式で、イオン化法は省略：HRMS m/z: [M + Na]+ Calcd for C6H12O6Na 203.0526; Found 203.0524.
- MIT License は hrms-calc のコードだけに適用する。

## Coord3D（coord3d/）
- 論文の SI などからコピーした直交座標を貼り付けて、3D 表示・保存するブラウザー内のツール。貼り付けた内容・開いたファイルを外部に送信する処理、外部のホストから読み込むスクリプト・画像を加えない。「処理はすべてブラウザー内で行い、貼り付けた内容や開いたファイルはどこにも送信しません。」をページ内に残す。
- 読み取りは parse.js（行ごとの読み取り。処理は段階ごとに tokens.js 数と元素記号、titles.js 見出しと名前の文法、pieces.js 分子としてのまとまり、runon.js 改行のない文、blocks.js 離れてコピーされた列、tables.js 横に並んだ表、structures.js 構造の区切り、names.js 構造の名前に分ける）と formats.js（MOL・SDF・MOL2・PDB・CIF・CML・cube・fchk・Molden などの形式ごとの読み取り）。どちらもページに依存しない関数。確認は analyze.js、結合次数の推定は bondorder.js、書き出しは export.js、元素の配色と PNG の解像度の記録は figure.js、画面は app.js。読み取りを変えたら、合成した試料と期待値の組を _dev/tests/coord3d.test.mjs に加える。実際の論文の SI の文はリポジトリに入れない。
- 文字列は text.js の strings（ja と en の両方）。coord3d/index.html と coord3d/en/index.html は `node _dev/build_coord3d_en.mjs` で作る（英語版は手で編集しない）。
- coord3d のファイルを変更したら、版番号（?v=日付-番号）を全ファイルで同じ新しい値にする（テストで確認）。
- 3Dmol.js は coord3d/vendor/ に同梱した版を使い、CDN から読まない。更新するときは _dev/coord3d-notes.txt の確認をやり直す。
- 結合次数と形式電荷は bondorder.js で、距離から決めた結合と電荷・多重度から推定する（3D表示と MOL・SDF・MOL2 の保存に使う）。推定できない構造（開殻、対象外の元素、多重結合が原子の配置に合わないものなど）は理由を出して、これらの形式では保存しない。推定を変えたら _dev/tests/coord3d.test.mjs と _dev/tests/coord3d_bondorder_check.py で確かめる（方法と確認は _dev/coord3d-notes.txt）。MOL・SDF の読み込みは原子と座標だけを使う（ファイルの結合表と形式電荷は推定結果の照合だけに使い、矛盾するときはこれらの形式で保存しない）。
- 読み取りの精度を上げる変更では、_dev/coord3d-bench の run.mjs で前の版と同じ試料で比べ、results.tsv に記録して、読み取れた率（合成の試料の一致率、実際の SI の原子の読み取り率と疑わしい構造の数）を前回と並べて報告する（方法は _dev/coord3d-notes.txt）。
- 持ち主が会話に貼った座標（原文のまま）と渡したファイル、確認のために集めた SI は、その作業のうちに、試料を置いている Google Drive の非公開フォルダーへ保存する（前回までにないものだけを日付の付いた名前でまとめ、復元方法と中身の説明を添える）。リポジトリには入れず、Drive のリンクや ID も書かない。
- CIF は対称操作を展開しない（非対称単位だけを読み、そのことを画面に出す。分率座標で、水素以外の原子が化学式（_chemical_formula_sum）より少ないときは、分子の一部である可能性を知らせる）。
- データの値（elements.js の共有結合半径・Bohr 半径、atomic-weights.js）は、出典と照合した根拠がある場合だけ変更する。
- MIT License は coord3d のコード（vendor/ を除く）に適用する。

## Snap2CDXML（snap2cdxml/）
- 構造式の画像を CDXML・MOL に変換するブラウザー内のツール。貼り付けた画像を外部に送信する処理、外部のホストから読み込むスクリプト・画像を加えない。「画像の認識はすべてブラウザー内で行い、貼り付けた画像はどこにも送信しません。」をページ内に残す（英語ページでは同じ内容の英文）。
- snap2cdxml/en/index.html は英語ページ。日本語ページと同じ assets/ を使い、ビルドに含まれるものをそのまま置く。
- snap2cdxml/ は手で編集せず、開発元で作ったビルドから `python3 _dev/snap2cdxml_publish.py <ビルド> <版番号>` で作る（モデルを 50 MB 未満の2ファイルに分け、版番号を付ける。engine.js が2つのグラフの SHA-256 を照合する）。開発用の試験画像（論文から切り出したもの）はリポジトリに入れない。
- 認識モデル MolParser-Mobile-V2 は CC BY-NC-SA 4.0。出典と licenses/ の表示を残す。
- tools.html とサイトマップに載せるまでは noindex のままにする。
