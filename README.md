# Explorer — local field research workspace

Explorer runs at http://127.0.0.1:48765. This is a functioning local draft with source and fixture verification; browser and physical-phone acceptance remain open. See [PC and phone setup](REMOTE-ACCESS.md) for the responsive app, desktop launcher, private HTTPS gateway and current activation limits.

## Start and stop

Use the saved project's Start Explorer.cmd / Stop Explorer.cmd launchers, or run Start-Explorer.ps1 / Stop-Explorer.ps1 here. The start command checks its own workspace before using port48765, starts Node in a hidden background process and opens the dashboard. Start-Explorer.ps1 -NoBrowser skips opening another tab. Stop waits for active requests to drain and the workspace writer lock to be released. A pending shutdown is reported without force-stopping shared services. The desktop launcher pins this workspace’s port/data/export paths and ignores ambient test overrides. Node24+ is required; no npm dependencies or scheduled service are installed.

All code, user data, photos, recovery copies, logs and exports are under G:/AI/Documents/Codex/2026-11-18/explorer/app. The saved C: project is preserved as the launch location.

## What is implemented

The light field guide provides a persistent mineral/material selector, searchable source records, locality dossiers, a georeferenced USGS regional basemap, separate longer-trip references and a 28-row fluorite archive inventory. The final merged research catalog has24 areas,38 records and73 source IDs. Registry size does not mean every source or page was fully inspected. Source coverage reports exactly what was read, imported and still missing. Seven historical claim records retain distinct location, county and federal dates.

Expeditions/calendar, inventory with photos/provenance, field effort including no-finds, expenses/revenue, market comparables, cost worksheets, claim preparation/packet/receipt tracking, method-specific tool kits and a cyberdeck construction notebook persist locally. All actual user records start empty. Candidate hardware remains unselected/unpriced/untested until recorded; simulated or historical location samples do not establish live GNSS.

The Quest board derives its map, objectives, matching plans and area observations from those same records. It keeps held and unlocated leads blocked and distinguishes target/material goal from observations across all targets. Expedition plans record an exact site/search footprint, planned activity, activity-specific permission and stop conditions; ready hand-excavation plans require those fields. Legacy plans retain their original data and show missing quest checks. Recorded checks are user notes, not independently verified permission. District anchors never become excavation coordinates.

The four commercial comparisons and five published sale reports are research context. One upcoming estimate remains a non-sale control. Asking prices, reported sale totals, seller net, hypothetical scenarios and the real cash ledger remain separate.

Claims prepares local drafts and official portal handoffs; no signature, government filing or payment is performed. Packet review is tied to exact document bytes. Reconfirm dated rules/fees for the actual transaction. Recordation alone does not establish validity, access or commercial collecting rights.

## Data and exports

Data lives in data/state.json. Valid saves/imports retain a prior recovery snapshot in data/backups. Sources & backups exports full JSON including photos; import is validated before atomic replacement. Keep backups private. Do not hand-edit active state; stop before maintenance.

Trip packs contain embedded regional map bytes, evidence/citations, trip details, all linked field kits with quantity units/notes, optional earlier observations/specimens/photos, and a standalone field-log form. Transfer the saved HTML, open it on the intended device and test with networking disabled. Original source links need internet. Local inference works without internet while the installed Ollama runtime is available on this PC. This release has no detailed offline route/parcel/claim map and no verified search polygon.

## Local research assistant and how it works

Explorer uses your existing Ollama 0.40.16 and local qwen3.5:9b Q4 model on the Windows Ryzen 7 7700X / RTX 4070 12 GB / 32 GB workstation. Open Ollama if it is not running, start Explorer, then choose Research desk and Refresh connection. Requesting a record answer loads the model on demand. No new inference service, model download, subscription or paid API is required. Electricity and existing hardware resources are still used. This describes Explorer; Codex/ChatGPT itself remains a separate service under your account plan.

local-ai.config.json pins the installed model digest and the literal loopback endpoint http://127.0.0.1:11434. Explorer rejects remote addresses, cloud model metadata, changed model identity, redirects and request-level provider overrides. It has no API credential loading or remote fallback. Do not replace the digest merely to clear a warning: verify that replacement weights are local first. Model files predate this task and physically remain at C:/Users/Braeden/.ollama/models; all new Explorer code/data/logs/exports are on G:. No migration of unrelated installed models was performed.

Requests contain up to12 ranked public locality record excerpts, their source identities, your question and the displayed planning profile. Private claimant records, photos, field journals and the financial ledger are excluded. Qwen selects allowed record IDs, a question intent and next-check IDs; it cannot supply prose, dates, rights or profit assertions. The server constructs accepted answers from the full selected catalog records and maintained decision templates. Exact claim identities, numbered comparisons, typed event dates and original date precision are preserved. A wrong neighboring claim cannot replace a named claim. Missing identities produce an explicit unanswered result.

Evidence cards distinguish historical paraphrases, publication/event dates, original source links and Explorer's editorial review limits. Every topical answer identifies missing current rights, commercial authority, route, specimen quality, recoverability, profit, exact location and method evidence. Model selection can still be imperfect and the saved catalog can be incomplete or wrong: original-document review remains necessary. Earlier model-written drafts are explicitly labeled as unverified attribution. No live web search occurs. Existing evidence briefs and exports work when the model is unavailable.

Limits: one Explorer inference request at a time, 8,192-token context, 700 generated tokens, 120-second deadline, no thinking output, five-minute requested keep-alive. Ollama is shared with other apps, so Explorer does not stop it or force-unload their models. Closing Explorer stops its own server only. First model load can take substantially longer than warm requests. Error or rejected outputs are not saved; the app never automatically retries them.

The dashboard's How Explorer works section explains the evidence-to-trip workflow, local runtime status, model and data locations, ranking, citations, backups and the checks that still require you. Runtime loaded/exercised status is live; exercised means an accepted request in the current Explorer server process.

One explicitly approved OpenAI test occurred before the local-only change: 5,206 input and 140 output tokens, estimated standard API usage $0.0045345. Whether that used free API credits or paid balance was not checked. The local credential file was subsequently deleted and the paid integration removed. The remote key was not revoked or reused by this replacement. No further OpenAI API requests were made. Historical evidence is retained in outputs/api-connection-check.json.

The tested profile is upstream_instruct: thinking disabled, temperature0.7, top_p0.8, top_k20, min_p0, presence_penalty1.5 and repeat_penalty1. This is a task-tested configuration, not a claim that9B beats every other model. Initial calibration scored8/8 versus5/8 for temperature0; a bounded thinking trial failed to finish all five attempted answers within its1800-token budget and was stopped. Revised calibration passed16/16 across two rounds. The first24-question holdout found12 failures; those failures drove general routing, exact-identity and mandatory-uncertainty fixes and remain recorded.

An independently authored fresh16-question set passed16/16 on its first blind run (mean1,180ms while loaded). Independent review then found an Oxford-comma claim-list edge case. After that fix, the final deployed build passed24/24 development regression questions (mean1,112ms) and16/16 challenge replay questions (mean1,045ms). Replays are not new blind evidence. These small sequential, warm/cached tests validate recorded questions and source consistency, not universal accuracy, future income or collecting rights. Detailed evidence and corrected arithmetic medians are in outputs/research-quality-measurements.json. The record engine has282 assertions; the original13 isolated suites passed at that stage. The expanded suite now includes mobile, desktop shortcut and private HTTPS checks; run the current suite for fresh evidence.

Upstream model guidance: [Qwen3.5-9B model card](https://huggingface.co/Qwen/Qwen3.5-9B). Upstream runtime references: [Ollama chat API](https://docs.ollama.com/api/chat), [model metadata](https://docs.ollama.com/api-reference/show-model-details), [loaded models](https://docs.ollama.com/api/ps).

## Verification and open acceptance

Run npm test (or node tests/run.mjs) for the isolated suite. Tests use memory or contained temporary work directories, never live claims/specimens/transaction ledgers. Source import deliberately requires completed upstream research gates. The original independent review resolved seven concrete findings; see outputs/independent-critical-review.md. The local-only replacement review found and resolved one missing-date context issue; see outputs/local-ai-review.md. The earlier local-only scope has10 historical accepted gates. The research reliability scope adds independent evaluation, enforced record answers and a final review in outputs/research-quality-review.md; all10 research-quality gates pass after independent review and aggregate verification (0 unmet,0 abandoned), recorded in .unlazy/research-quality/. Original browser/device acceptance remains open.

The chosen Chrome connection currently reports `Browser is not available: chrome`. The user authorized in-app preview testing, but that browser still fails its saved-permission check before page access. No security bypass was attempted. Screenshots, visual/responsive/keyboard checks, real control flows and copied-pack network-disabled operation remain unverified. The desktop GPU/model has been exercised for local inference. Cyberdeck construction, battery endurance, physical field deployment and external GNSS remain untested. Source/controller fixtures are not presented as those checks.

On November 20, the deployed local model passed the existing 16-case challenge replay again with unchanged workspace records: median 1,167 ms, mean 1,677 ms, maximum 8,891 ms including a 7,176 ms first model load. This is a fixed regression set, not a new blind evaluation. The same review cycle corrected failed filter/cost saves, malformed specimen imports, expired-session draft loss, delayed authentication failures and one-phone removal affecting the other phone. New quest and persistence tests are isolated from production.

See .unlazy/release/PLAN.md and GATES.md for exact remaining acceptance. Meteorite research is a later phase after geology.

## Fresh source checkout

Use Node24+ and PowerShell7 on Windows. No npm install is needed. Run `node tests/run.mjs` for contained fixtures, then `Start-Explorer.ps1` for the local app. The current user's Desktop and Start menu shortcuts can be created with `scripts/Install-Explorer-Shortcut.ps1`.

Copy `local-ai.config.example.json` to ignored `local-ai.config.json` only after verifying your installed local Ollama model and digest. The example describes this machine's tested model; it is not proof that a fresh machine has those weights. No API key is needed. The source includes the public research datasets and basemap. Private records and generated local review artifacts (`data/`, `outputs/`, `.unlazy/`) are intentionally excluded; historical evidence links in this README refer to the original local workspace, not files shipped in the source clone.
The Windows regression runner contains22 suites. The two historical research provenance files are bundled as immutable test fixtures and verified against their recorded hashes, so a source checkout does not need files outside the repository. They contain source research/planning context and no field observations; private runtime records remain excluded.
