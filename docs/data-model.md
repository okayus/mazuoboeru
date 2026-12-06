# データモデル

Cloudflare D1（SQLite）前提。マルチユーザーの公開サービス。
クイズは公開、個人の成績・復習リストは本人のみ。採点はサーバー権威。

## エンティティ概観

```
user 1───* oauth_account   (認証手段: Google / GitHub)
user 1───* api_token       (PAT: CLI / AI エージェント用)
user 1───* session         (Cookie ベースの Web 認証状態)
user 1───* quiz            (作者)
quiz 1───* question
question 1───* choice      (多肢選択の選択肢)
quiz *───* tag             (quiz_tags)
user *───* question        (review_list で多対多＝復習リスト / 旧 favorite を置換)
user 1───* answer          (回答＝挑戦・ドリル共通の単一フラット記録・ADR-0013)
user 1───* report          (通報)
```

> ⚠️ MVP では `credential`（Passkey/WebAuthn）テーブルは作らない（[ADR-0001](adr/0001-auth-via-oauth-and-pat.md)）。Phase 2 で追加検討。

## テーブル定義（案）

### user
| カラム | 型 | 備考 |
| --- | --- | --- |
| id | text (uuid) | PK |
| display_name | text | **公開**。一意推奨 |
| email | text? | **非公開** PII。OAuth/通知用 |
| role | text | `user` / `moderator` / `admin` |
| created_at | integer | epoch ms |
| status | text | `active` / `suspended`（モデレーション） |

### oauth_account（MVP の認証手段）
| カラム | 型 | 備考 |
| --- | --- | --- |
| provider | text | `google` / `github` |
| provider_account_id | text | IdP 側の安定 ID（email ではなく sub / id） |
| user_id | text | FK → user |
| created_at | integer | |
|  |  | PK = (provider, provider_account_id) |

- 同一 verified email で別プロバイダから初回ログインしたら、**既存 user に自動リンク**（[ADR-0001](adr/0001-auth-via-oauth-and-pat.md)）。
- email scope は **必須**。`user.email` は初回サインインで取得して保存、以降変更可。

### api_token（PAT: CLI / AI エージェント用）
| カラム | 型 | 備考 |
| --- | --- | --- |
| id | text | PK（公開可、トークン本体ではない） |
| user_id | text | FK → user |
| name | text | ユーザがつけたラベル（例: "claude-laptop"） |
| token_hash | text | sha256(token + project pepper)。**平文は保存しない**。発行直後にだけ画面表示 |
| scopes | text (JSON) | 例: `["quiz:write","quiz:read"]`。MVP は固定セット |
| created_at | integer | |
| last_used_at | integer? | |
| expires_at | integer? | 任意の期限 |
| revoked_at | integer? | 失効時刻（NULL なら有効） |

- 認証ミドルウェアは `Authorization: Bearer <token>` を受け、`token_hash` 一致＋ `revoked_at IS NULL` ＋ `expires_at` 未経過で通す。
- 失効/ローテーションは Web 設定画面から実施。
- **トークン形式（2026-06-12 グリル確定）**: `mzo_pat_<base64url(32 ランダムバイト)>`。先頭の `mzo_pat_` プレフィックスで secret scanning（GitHub push protection 等）が検出でき、ログ上の識別も容易。`token_hash = sha256(token + pepper)`、**pepper は Worker Secret**（コードに置かない）。平文は発行直後の画面表示のみ。**既定は無期限**（`expires_at` は任意。AI エージェントの常用・量産向け）で、失効はいつでも設定画面から（`revoked_at`）。`scopes` は MVP 固定セット `["quiz:read","quiz:write"]`。

### credential（Passkey, Phase 2 候補）
- MVP では作らない。Phase 2 で Google ログイン後の追加導線として再評価する場合、kokemusu と同形（`id` / `user_id` / `public_key` / `counter` / `transports` / `label` / `created_at`）で導入。

### session
| カラム | 型 | 備考 |
| --- | --- | --- |
| id | text | PK（Cookie 格納） |
| user_id | text | FK |
| expires_at | integer | |
| created_at / last_seen_at | integer | アイドルタイムアウト |

### quiz（必ず公開）
| カラム | 型 | 備考 |
| --- | --- | --- |
| id | text (uuid) | PK |
| author_id | text | FK → user |
| title | text | |
| description | text? | Markdown（表示時サニタイズ） |
| status | text | CHECK 制約で `draft` / `published` / `hidden` の3値固定 |
| created_at / updated_at | integer | |
| published_at | integer? | 初回 `published` 遷移時刻 |
| deleted_at | integer? | ソフトデリート |

> 「必ず公開」= 非公開オプションなし。`status` は `draft` → `published` の **不可逆遷移**、違反時のみモデレータが `hidden` に。`private` は持たない。公開クエリは常に `status='published' AND deleted_at IS NULL` で絞る（[ADR-0002](adr/0002-publish-flow-and-edit-rules.md)）。

### question
| カラム | 型 | 備考 |
| --- | --- | --- |
| id | text | PK |
| quiz_id | text | FK → quiz |
| type | text | CHECK制約で `mcq_single` / `mcq_multi` / `short`（[ADR-0012](adr/0012-short-answer-grading-normalization.md)・2026-06-21 実装）。`boolean` / `cloze` は今後の候補。**編集で変更不可**（変えるなら retire → 新設問＝[ADR-0014](adr/0014-published-quiz-editing-and-question-retirement.md)） |
| status | text | CHECK制約で `active` / `retired`（[ADR-0014](adr/0014-published-quiz-editing-and-question-retirement.md)・migration 0011）。`retired`＝公開済みクイズから作者が外した設問（**不可逆**・[CONTEXT.md](../CONTEXT.md) Retired）。提示系 read（公開射影・ドリル・review_list join・採点受付）は `active` で絞り、履歴系 read（ダッシュボード）は絞らない |
| prompt | text | 設問文（Markdown、サニタイズ） |
| explanation | text? | 解説（**採点後に開示**） |
| answer | text? | `short` の許容解 JSON `{"accept":[生文字列,...]}`（[ADR-0012](adr/0012-short-answer-grading-normalization.md)）。mcq は NULL。挑戦前は公開射影に出さない。`cloze` 化時は `{"blanks":[{"accept":[...]}]}` へ拡張 |
| position | integer | 並び順 |

### choice（多肢選択の選択肢）
| カラム | 型 | 備考 |
| --- | --- | --- |
| id | text | PK |
| question_id | text | FK → question（**NO ACTION**＝[ADR-0012](adr/0012-short-answer-grading-normalization.md) で CASCADE から降格。`question` は設問形式追加のたび rebuild されるため。choice の削除はアプリ側 `replaceDraftContent` が明示） |
| text | text | 選択肢文 |
| is_correct | integer (bool) | **クライアントに挑戦前は渡さない** |
| position | integer | |

### tag / quiz_tags（タグはフラット・関連は導出）
- tag: `id` / `name`（表示名）/ `name_key`（識別キー＝NFKC・trim・空白畳み・小文字。**一意**）/ `created_at`。"Docker"/"docker" は1タグに統合し表示は "Docker" を保つ（`worker/domain/tag.ts`）。タグは**クイズ単位メタデータ**（軽微編集＝[ADR-0002](adr/0002-publish-flow-and-edit-rules.md)で published でも編集可）。**最大30/クイズ**・1〜30字。**タグはフラット＝他のタグへの参照を持たない**（[ADR-0016](adr/0016-flat-tags-related-tags-derived-from-quizzes.md)。ADR-0007 の `tag_edge`＝上位下位タクソノミは migration 0012 で DROP 済み）。
- quiz_tags: `(quiz_id, tag_id)` PK＝**authored タグのみ**（作者が付けた分）。`quiz_id` は quiz 集合体としてカスケード（ソフト削除運用なので発火は Phase 4 のハード削除時のみ）、`tag_id` は NO ACTION。**draft でも書かれる**ので、タグ単位の公開集計（件数・関連）は必ず `quiz` の公開フィルタに join する。
- **Related Tags（関連タグ・導出・非保存）**: 選択中のタグ（1 個以上）をすべて持つ**公開中の**クイズに一緒に付いている選択外のタグと、その件数（[CONTEXT.md](../CONTEXT.md)）。純粋関数は `packages/core`（`@mazuoboeru/core`: `groupTags`／`itemsWithAllTags`／`relatedTagCounts`）にあり、worker は公開クイズの `(quiz_id, tag_id)` 対応表だけを渡す（`publishedQuizTagRows`）。公開タイムライン `GET /api/public/quizzes?tags=a&tags=b` は AND 完全一致（正規化キー）。一覧は grouped subquery（パラメータは選択タグ数ぶん＝D1 の 100 上限に依存しない）、`related` は対応表から導出（選択なし＝全タグの件数＝人気一覧）。**タグ探索グラフ**（`#/tags`・2026-08-21 実装）は同じ対応表を `GET /api/public/tag-graph`（`{tags:[{id,name}], quizzes:[{id,title,tagIds}]}`＝公開クイズのみ・新しい順・50 件上限なし・タグ無しクイズは含まない）で受け取り、クライアントで同じ純粋関数（`tagGraph`＝ノード件数＋共起エッジ `cooccurrenceEdges`・`itemsWithAllTags`）により導出する。draft／hidden にしか付いていないタグは対応表に現れない（件数は存在シグナル）。

### review_list（復習リスト / "my hot list"・[[CONTEXT.md]] Review List）
| カラム | 型 | 備考 |
| --- | --- | --- |
| user_id | text | FK → user（CASCADE・本人所有） |
| question_id | text | FK → question（**NO ACTION**＝[ADR-0012](adr/0012-short-answer-grading-normalization.md) で CASCADE から降格。`question` rebuild で巻き込まれないため。孤児行は読み時に絞る） |
| created_at | integer | epoch ms。一覧の並び（新しい順）に使う |
|  |  | PK = (user_id, question_id) |

- **設問単位**の私的プール（旧 favorite＝クイズ単位を置換＝[ADR-0008](adr/0008-review-list-manual-pool.md)）。登録はクイズ単位一括（**追加時点の設問をスナップショットで insert**）でも設問単位でもよく、卒業（覚えた）は設問単位で外す。一覧（"my hot list"）とドリルは、設問の属する quiz が `status='published' AND deleted_at IS NULL` のものに絞る（非公開化された設問は自然に落ちる）。

### answer（回答＝挑戦・ドリル共通の単一フラット記録・[[CONTEXT.md]] Answer）
| カラム | 型 | 備考 |
| --- | --- | --- |
| id | text | PK |
| user_id | text | FK → user（CASCADE） |
| question_id | text | FK → question（**NO ACTION**＝履歴は設問編集・rebuild に影響されない） |
| is_correct | integer (bool) | サーバー採点（純関数 `gradeQuestion`）。**書き込み後不変** |
| answered_at | integer | epoch ms。索引 (user_id, answered_at) でストリーク／活動量 |

- 本サービスが永続化する回答の**唯一のテーブル**（[ADR-0013](adr/0013-retire-attempt-unify-answers.md)）。旧 `review_answer` をリネームし旧 `attempt_answer` を移行統合（migration 0009→0010）。**追記専用**＝同一設問への再回答は別の新しい行（一意制約なし）。`response`（提出内容）・由来（挑戦／ドリル）・「1回ぶんの括り（attempt）」・「完了」は持たない。
- **invariant**: `answer.is_correct` は**書き込み後に変更しない**。クイズ編集（重大変更を含む）でも触らない（根拠は**履歴の自立性**＝回答時点の事実を保存し後の編集に影響されないため。不正防止ではない＝[ADR-0010](adr/0010-server-side-grading-rationale.md)。[ADR-0002](adr/0002-publish-flow-and-edit-rules.md)）。
- 「挑戦」（クイズ単位 [[Drill]]）・「ドリル」（Review List）双方の回答がここに入る。クイズ別集計は answer→question→quiz で導出（グルーピング行なし）。ストリーク／活動量は「`answer` のある JST 日／回答」で数える（[ADR-0006](adr/0006-dashboard-aggregation-semantics.md)）。

> ⚠️ **`review_state`（SM-2: ease/interval/due_at）は当面作らない**。復習は手動の `review_list`＋通知駆動スペーシングで実現し、在庫スケジューラを持たない（[ADR-0008](adr/0008-review-list-manual-pool.md)）。将来アルゴリズム的 SRS が要れば別 ADR で `review_state` を再開する。

### report（通報・モデレーション）
| カラム | 型 | 備考 |
| --- | --- | --- |
| id | text | PK |
| reporter_id | text | FK → user |
| target_type | text | `quiz` / `question` / `user` |
| target_id | text | |
| reason_category | text | `spam` / `sexual` / `violence` / `copyright` / `other` |
| reason_text | text? | 自由記述（最大 500 文字） |
| status | text | `open` / `actioned` / `dismissed` |
| created_at | integer | |

- レート制限: 1ユーザ **10件/日** （`cloudflare-workers-bot-scan-defense` で実装）。
- MVP は管理画面なし: 通報は `wrangler d1 execute` で SELECT 確認、`status='hidden'` への更新もコマンド。Phase 2 で Discord 通知、Phase 4 で admin UI。

## 集計（発見・ダッシュボード用）

- 人気クイズ: 回答のあった distinct user 数など `answer`→question→quiz の集計（頻出ならキャッシュ／事前集計テーブル `quiz_stats` 化）。※旧「`favorite` 数」は Review List 化（設問単位・私的）で公開人気指標には使わない。Attempt 引退で「完了 Attempt のみ数える」は撤回（[ADR-0013](adr/0013-retire-attempt-unify-answers.md)・[ADR-0006](adr/0006-dashboard-aggregation-semantics.md) addendum）。
- 本人の学習（私的ダッシュボード）: 全体／タグ別／**クイズ別**／設問別の正答率・ストリーク・活動量を、すべて単一の `answer` から導出（回答単位・活動量フレーム＝[ADR-0006](adr/0006-dashboard-aggregation-semantics.md)）。クイズ別・タグ別は answer→question→quiz の read 時 join で軸を導く（グルーピング行なし）。`GET /api/dashboard` は（JST 暦日 × クイズ）ごとの正解数・回答数の事実表を 1 回返し、日別・タグ別・クイズ別・期間別はクライアントが導く（ADR-0006 追記 2026-12-06）。設問別は挑戦中の画面が別に読む。
- いずれも **公開はクイズ単位の集計まで**。個人の成績・回答履歴は本人のみ。

## インデックス（目安）

- `quiz(status, deleted_at, created_at)` ── 公開タイムライン・新着（`status='published' AND deleted_at IS NULL` で絞る）。
- `quiz(author_id)` ── 作者ページ。
- `question(quiz_id, position)` / `choice(question_id, position)`。
- `quiz_tags(tag_id)` ── タグ別の絞り込み（`quiz_id` は PK のプレフィックスが兼ねるので別索引は作らない）。
- `answer(user_id, answered_at)` ── 本人の全回答（挑戦・ドリル共通）。ストリーク／活動量／各正答率軸（全体・タグ別・クイズ別・設問別）の源（[ADR-0013](adr/0013-retire-attempt-unify-answers.md)・[ADR-0006](adr/0006-dashboard-aggregation-semantics.md)）。
- `session(expires_at)` ── 期限切れ掃除。
- `oauth_account(user_id)` ── 「私のリンク済みプロバイダ」表示。
- `api_token(token_hash)` ── PAT 認証時のホットパス（unique）。`api_token(user_id, revoked_at)` ── 管理画面用。
- `report(status, created_at)` ── 通報 triage（手動運用）。
