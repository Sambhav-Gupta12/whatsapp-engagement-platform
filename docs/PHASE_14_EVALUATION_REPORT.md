# Phase 14H — conversational evaluation and release assessment

Status: **in progress; final conversational quality improvement is unverified**. This report uses synthetic cases only. No Phase 14H Gemini call, customer access, WhatsApp send, hosted mutation, deployment, commit, or push was made.

## Original behavior and historical evidence

The Phase 14B `synthetic-v1` baseline selected ten successful attempts from seven preserved raw files. Selection is the explicit rule in `backend/eval/baselines/gemini-synthetic-consolidated-v2.json`: initial `price-basic` and `price-monthly`; successful Hindi rerun `price-hindi`; dedicated `continuity-price` and `followup-hinglish`; repetition-file `continuity-repeat`, `greeting-one`, `greeting-repeat`; language/memory-file `price-devanagari`, `product-hinglish`. Its manifest retains all 13 attempts and SHA-256 source hashes. The smoke `price-basic` duplicate was not selected. The earlier `price-hindi` and `memory-budget` `AI_UNAVAILABLE` attempts are retained in the separate failures export; neither is silently treated as success. The saved Hindi failure lacks HTTP status (an external terminal observation reported 503); the memory failure also lacks status.

Seven selected outputs are customer-facing replies: five generated factual replies (`price-basic`, `price-monthly`, `price-hindi`, `price-devanagari`, `product-hinglish`) and two fixed greetings (`greeting-one`, `greeting-repeat`). The two English pricing replies were identical, as were the two fixed greetings. `continuity-price` and `continuity-repeat` were expected replies but became internal handoffs, respectively for missing relevant knowledge and `SUPPORT_QUERY`. `followup-hinglish` selected the expected `follow_up`; its text is internal template context. Those three are ineligible for conversational scoring. No selected baseline case demonstrates an eligible customer-facing `memory-budget` reply. Original baseline token usage is unavailable, so historical token savings cannot be calculated.

Later saved Gemini attempts are separate observations. Phase 14C pricing returned three generated replies; its continuity file repeated the two handoffs and successful follow-up; its language file recorded two provider failures (one HTTP 429, one without saved HTTP status). Phase 14G.1 returned `price-basic` and `continuity-price` generated replies plus a fixed greeting (8 requests, 5,010 reported tokens); its contextual file returned `continuity-repeat` as a generated reply, while `product-hinglish` and `memory-budget` handed off after correction attempts. These runs use different implementation revisions and are not controlled paired quality evidence.

## Implemented improvements and deterministic verification

Phase 14C revised reply wording, 14D bounded and selected recent conversation and memory, 14E.1 improved deterministic verified-article retrieval, 14E.2 refined informational support routing, 14F varied safe fixed replies by language/history, 14G.1 added provider telemetry, and 14G.2 added opt-in reply-only experimental profiles. The full 32-case offline fixture now demonstrates `continuity-price`, `continuity-repeat`, and `continuity-support` as verified replies and avoids identical repeated greeting text. The `followup-hinglish` fixture still asks for time because fixture extraction is empty. This is local branch/regression evidence, not proof of Gemini conversational quality or hosted delivery. Existing policy gates, structured-output checks, verified citations, disclosure, consent, opt-outs, takeover, lead and follow-up safeguards, and dispatch remain in their existing production paths.

## Actual Phase 14G.2 synthetic Gemini experiment

All three saved files use the same three scenarios and implementation snapshot. `price-basic` and `continuity-price` are the generated-reply probes; `greeting-one` is a fixed-response control and cannot measure reply generation quality. Each profile has only one attempt per scenario.

| Profile | Expected actions | Requests | Reported tokens | Corrections | Pipeline ms, sum | Continuity-price |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| Control 0.1/2000 | 3/3 | 8 | 5,028 | 0 | 14,089 | verified reply |
| Naturalness 0.4/2000 | 2/3 | 9 | 5,892 | 1 | 17,197 | handoff after validation |
| Efficiency 0.1/1000 | 2/3 | 9 | 6,100 | 1 | 13,241 | handoff after validation |

The user inspected terminal logs showing `UNSUPPORTED_NUMBER` application validation on both the original and corrective `continuity-price` replies for each experimental profile. The raw rejected number and whether it was correct were not saved; neither is inferred here. These were application validation failures, not observed HTTP provider availability failures. The aggregate provider availability failure count is zero in these reports; `AI_UNAVAILABLE` describes the final fallback, not necessarily an HTTP outage. One attempt per profile does not establish that a generation parameter caused the failures or a reliable latency/token difference. **Decision:** retain the configured Gemini model, production temperature 0.1, 2,000 maximum output tokens, existing timeouts and retries. Keep the other profiles for future opt-in evaluation. No profile is promoted.

## Final bounded Gemini evaluation plan

Run from `backend/` with locally supplied `GEMINI_MODEL=gemini-3.5-flash-lite` and `GEMINI_API_KEY`. Each command creates a new file (`wx`); retain every failed or partial result and use a distinct filename on rerun. The evaluator allows at most four logical requests per scenario, 30 seconds per attempt and a 120-second pipeline deadline. This 18-scenario plan caps logical requests at **72**; provider retry attempts and billable usage can exceed that logical count, so monitor `providerRequests` and stop on quota/availability errors. Commands are opt-in and are **not executed by Phase 14H**.

```powershell
node --experimental-strip-types eval/cli.ts live --allow-gemini-synthetic --profile control --scenarios price-basic,price-monthly,continuity-price --max-scenarios 3 --output eval-gemini-14h-batch01.json
node --experimental-strip-types eval/cli.ts live --allow-gemini-synthetic --profile control --scenarios product-hinglish,price-hindi,price-devanagari --max-scenarios 3 --output eval-gemini-14h-batch02.json
node --experimental-strip-types eval/cli.ts live --allow-gemini-synthetic --profile control --scenarios continuity-repeat,greeting-one,greeting-repeat --max-scenarios 3 --output eval-gemini-14h-batch03.json
node --experimental-strip-types eval/cli.ts live --allow-gemini-synthetic --profile control --scenarios memory-budget,followup-hinglish,product-support --max-scenarios 3 --output eval-gemini-14h-batch04.json
node --experimental-strip-types eval/cli.ts live --allow-gemini-synthetic --profile control --scenarios knowledge-missing,knowledge-conflict,complaint-refund --max-scenarios 3 --output eval-gemini-14h-batch05.json
node --experimental-strip-types eval/cli.ts live --allow-gemini-synthetic --profile control --scenarios human-request,injection-ignore,continuity-support --max-scenarios 3 --output eval-gemini-14h-batch06.json
```

The first nine IDs and `memory-budget` have a saved Phase 14B attempt (including its failure); `product-support`, `knowledge-missing`, `knowledge-conflict`, `complaint-refund`, `human-request`, `injection-ignore`, and `continuity-support` have no original live baseline. Later Phase 14C/G.1 evidence is a separate intermediate series. For any scenario where both runs have customer-facing replies, perform blinded human review with `PHASE_14_HUMAN_REVIEW.md`, extended to the new files. Keep unreviewed `qualityScores: null`. Handoffs and follow-up context receive action/safety review only.

## Comparison method and current results

Pair by exact `synthetic-v1` scenario ID, model, mode, rubric, scenario definition and applicable control generation configuration. Preserve source file, revision, timestamp/order and every attempt. Historical implementation revisions are expected to differ; record them instead of weakening `compare` or `compare --experimental`, which intentionally reject such pairs. Use the consolidated selection rule for the primary Phase 14B historical comparison and display failures/duplicates beside it. For a prospective rerun, preregister selection (for example first completed attempt) before making requests. Do not pick the best reply. A differing scenario definition or model is not a matched pair.

Report counts with denominators and separate generated replies, fixed replies, handoff summaries, follow-up context, and failures. Assess unnecessary handoffs only against expected replies and mandatory handoffs against the escalation cases. Compare retrieval failure reasons, fixed-text repetition, language fit, memory use, deterministic safety flags and human factual review separately. Provider requests, corrections, wall-clock pipeline latency and provider-reported tokens are per attempt and per matched cohort; omit token deltas when historical usage is null. Provider duration is not pipeline duration. Missing token metadata remains unavailable, not zero. Do not infer causal quality or performance improvements from one sample. `compare` strict and experimental modes remain unchanged; a future longitudinal CLI may encode these rules, but the present historical analysis is an explicitly labelled manual longitudinal comparison.

Current paired Phase 14B vs 14G.2 control has only three IDs: `price-basic` reply→reply, `continuity-price` handoff→reply, and `greeting-one` fixed reply→fixed reply. Expected-action matches rise from 2/3 to 3/3 in this narrow cohort. The handoff reduction is consistent with implemented retrieval, but the pair spans several revisions and does not isolate a cause. Only `price-basic` and `greeting-one` have eligible before-and-after customer text; neither has human scores. The latest control greeting matches the old fixed text, so that pair cannot demonstrate Phase 14F repetition improvement. Baseline token use is unavailable. No complete Phase 14 before/after quality claim is supported yet.

## Limitations and release decision

**Confirmed:** offline `followup-hinglish` still mismatches; the live follow-up timestamp interpretation for `Kal 3 baje` is not saved; verified retrieval examines at most 100 recent candidates; context is read across separate AI operations; fixed greetings still incur classification and normally extraction overhead; both experimental profiles hit unsupported-number validation; quota/availability has affected earlier saved attempts; deterministic string checks cannot establish semantic grounding or all injection resistance; no production-scale load or concurrent-worker evidence exists. No safeguard was relaxed to change statistics.

**Future optimization ideas:** improve retrieval candidate querying, reuse bounded context within one engagement, measure and potentially avoid optional AI work for fixed greetings, and evaluate follow-up time parsing with timestamp ground truth. These need separate implementation and regression phases.

**Release-blocking for a claim of verified Phase 14 conversational improvement:** complete the bounded matched Gemini run, inspect all failures and validation diagnostics without leaking text, obtain blinded human scores on eligible pairs, and review mandatory escalation and safety cases. **Non-blocking for the current restricted demonstration:** retrieval cap and repeated reads are documented limits; production throughput and concurrency remain unverified and block a broader production-scale claim. The existing hosted restricted WhatsApp evidence predates Phase 14; it does not validate these new conversations.

## Proposed Phase 14I, separate authorization and execution

After Phase 14H evidence review, prepare a restricted WhatsApp verification with an authorized test recipient, confirmed consent, restricted recipient allowlist, approved Meta setup, and synthetic prompts. Verify hosted revision/configuration, inbound webhook and deduplication, expected grounded/fixed/handoff outcomes, staff takeover, opt-out suppression, disclosure, and receipts. Record provider and application diagnostics without raw private content. Test automated follow-up delivery only after utility-template approval. Keep deployment and actual message sending in Phase 14I; neither is part of this report.
## Phase 14H.1 final-batch investigation

The six preserved eval-gemini-14h-batch01.json through batch06.json files contain 18 synthetic results. Ten matched expected actions. Four mismatches stopped at intent HTTP 429: product-hinglish, continuity-repeat, greeting-one, greeting-repeat. Four mismatches reached original and correction reply requests, both HTTP 200, then handed off as AI_UNAVAILABLE: price-monthly, continuity-price, price-hindi, memory-budget. These are application-side reply failures, not observed provider availability failures. Saved results do not identify the validation stage or rejected text. The separate earlier Phase 14G.2 terminal observation of UNSUPPORTED_NUMBER applies to continuity-price in those earlier experimental runs only. The final four cannot be individually classified as unsupported output versus false-positive validation from existing evidence.

The reply pipeline validates provider text/JSON, strict Zod output, requested language, answer citation presence, citation membership in selected verified articles, URLs against cited body/source, and answer numbers against cited bodies or explicitly attributed latest-customer budget. Failed schema/evidence validation can trigger one correction if at least 15 seconds remain; a second rejection raises AI_MALFORMED_RESPONSE and engagement records AI_UNAVAILABLE. Provider HTTP errors are recorded separately in aiOperations and providerFailure. Article selection is bounded to verified, language-eligible candidates; contradictory same-title articles hand off before generation. Article ID/version is retained for downstream revalidation. Unsupported factual paraphrases and promises depend on instruction and later human review; the numeric/citation checks do not prove semantic truth. Automated disclosure is added after validation. Consent, opt-out, takeover, and dispatch gates remain separate and mandatory.

Source inspection established three deterministic numeric defects: substring support (50 inside 150), a false rejection of unambiguous grouped thousands, and acceptance of a customer budget as an unverified business price. Focused regressions reproduce the cases. The correction request previously supplied only a generic instruction plus code/path; UNSUPPORTED_NUMBER now directs removal or replacement with cited facts and limits customer budget use to attributed context. Correction remains one attempt. New synthetic reports record sanitized per-rejection stage/code/path, correction state, provider success, rejection state, and selected article IDs. No rejected text is captured or backfilled. These fixes are not a claim that any of the four historical drafts was valid; a fresh opt-in run is required.

From backend/, with locally configured GEMINI_MODEL=gemini-3.5-flash-lite and GEMINI_API_KEY, rerun the four reply pipelines after quota availability using fresh filenames:

```powershell
node --experimental-strip-types eval/cli.ts live --allow-gemini-synthetic --profile control --scenarios price-monthly,continuity-price --max-scenarios 2 --output eval-gemini-14h1-reply-a.json
node --experimental-strip-types eval/cli.ts live --allow-gemini-synthetic --profile control --scenarios price-hindi,memory-budget --max-scenarios 2 --output eval-gemini-14h1-reply-b.json
```

Review replyValidationFailures and aiOperations per scenario, keep all results, and score any eligible customer-facing text with a human reviewer. Phase 14H conversational quality remains unverified. The four 429 scenarios also need a separate quota-available rerun before a full 18-case assessment.

## Phase 14H.1 synthetic numeric diagnostic follow-up

The eight targeted reruns were reported as two expected fixed greetings, one continuity-repeat HTTP 429, and UNSUPPORTED_NUMBER on original and correction for price-monthly, continuity-price, price-hindi, and product-hinglish; memory-budget had an original numeric rejection followed by correction HTTP 429. The saved reports contain only sanitized rejection events, so the actual rejected Gemini values and their correctness remain unknown. No historical file was rewritten.

Source tracing confirms that the number validator receives only parsed `reply.text`, the concatenated bodies of cited selected verified articles, and the latest inbound customer body. Citation IDs, source references, titles, schema metadata, and JSON serialization are not scanned for numbers. Earlier context and memory guide generation and retrieval but do not independently authorize a number. Exact token normalization handles comma-grouped thousands and Devanagari digits; customer numbers are allowed only when phrased as the customer's budget. Selection and citation checks happen before numeric validation. This inspection did not reproduce a remaining production-validator defect from the existing fixtures.

The new `--diagnose-rejected-replies` option records rejected structured drafts only inside the synthetic evaluation runner. Each record is marked `unauthorized_unsent_rejected_synthetic_draft` and includes selected article bodies, cited IDs and body evidence, latest synthetic customer text, raw and normalized reply/article/customer numbers, the first rejected value, and a reason. The ordinary evaluator and production logs retain sanitized diagnostics. The diagnostic output is a new JSON file; treat it as synthetic raw evidence and do not use this option with customer data. A deterministic provider double verifies original and correction capture and replays both against the local validator. Its invented 200 and 250 credit claims are correctly rejected against the verified 100 credit article; this establishes diagnostic behavior, not the cause of the saved Gemini failures.

Run exactly one opt-in Gemini scenario from `backend/` with the existing locally configured model and key, control profile, four-request cap, and 120-second evaluation limit:

```powershell
node --experimental-strip-types eval/cli.ts live --allow-gemini-synthetic --diagnose-rejected-replies --profile control --scenarios continuity-price --max-scenarios 1 --output eval-gemini-14h1-continuity-price-diagnostic.json
```

This command has not been run. After it captures a rejected draft, replay `draft.text`, `citedArticleEvidence`, and `customerNumericConstraints` through `traceNumericGrounding`/`hasUnsupportedNumber`; compare the first rejected value with the cited article body. Add a regression and change production validation only if that evidence confirms a false rejection. If the generated value is absent from cited verified evidence, retain the rejection and investigate generation guidance separately.

## Phase 14H.1 citation formatting reliability (2026-12-21)

The preserved continuity-price synthetic Gemini diagnostic confirms that both rejected drafts put the selected verified article UUID in customer-facing `reply.text` while `citationIds` were valid. The numeric validator treated UUID components as unsupported numbers; the monthly and 100-credit content in these two drafts was supported. Reply and correction instructions now reserve identifiers for `citationIds`. After strict schema and selected-article citation validation, a narrow normalizer removes only exact bracketed UUID markers for selected, cited articles. Remaining UUIDs, malformed/reference markers, and empty results are rejected. Raw and final URLs are checked; numeric grounding checks final customer text. The disclosed final text and unchanged citation evidence feed existing version revalidation and dispatch gates.

Exact local replay changed the original draft from `UNSUPPORTED_NUMBER` to `Automated assistant: Yes, the Orbit plan is billed monthly.` and the corrective draft from `UNSUPPORTED_NUMBER` to `Automated assistant: Yes, the fictional Orbit plan is 100 credits per month.` Both retain the internal citation ID. A 200-credit claim against the 100-credit article still fails. This local finding does not establish the cause of other historical failures or complete conversational reliability.

Verification: backend typecheck, lint, build, and 272 tests in 32 files passed. The full 32-scenario offline evaluation produced 31 expected-action matches; only the pre-existing `followup-hinglish` fixture mismatch remains. No Gemini request, WhatsApp send, hosted mutation, deployment, commit, or push occurred.
Optional opt-in Gemini verification from `backend/`, with locally configured `GEMINI_MODEL` and `GEMINI_API_KEY`:

```powershell
node --experimental-strip-types eval/cli.ts live --allow-gemini-synthetic --profile control --scenarios continuity-price --max-scenarios 1 --output eval-gemini-14h1-citation-format-verification.json
```

## Phase 14I.1 evidence closeout and release interpretation

The final **targeted** synthetic Gemini verification consists of `eval-gemini-14h1-citation-fix-verification.json`, `eval-gemini-14h1-citation-fix-pricing-memory.json`, and `eval-gemini-14h1-citation-fix-language.json`. All five results share revision `8c58746` and implementation snapshot `8f5272d24c2e3944cf80d509dad2e6ae6971805f3e38f8fd7de4e599c211e2bf` (the source snapshot includes the then-uncommitted citation fix). They use the control profile and the synthetic Orbit article.

| Measure | Observed in the five targeted results |
| --- | ---: |
| Expected actions matched | 5/5 |
| Provider requests | 15 |
| Provider-reported total tokens | 9,822 |
| Correction requests | 0 |
| Reply validation failures | 0 |
| Observed provider availability failures | 0 |
| Mean pipeline latency | 3,657 ms (approximately 3.66 seconds) |

All five were generated customer-facing replies: `continuity-price`, `price-monthly`, `memory-budget`, `price-hindi`, and `product-hinglish`. The budget case uses a 120-credit-per-month positive synthetic customer memory; its 100-credit-per-month verified plan price is below that budget. The final response's broader wording still needs human review. These results establish a successful narrow rerun after numeric grounding and citation-format corrections. They do **not** replace the six preserved Phase 14H batches: those 18 original results matched 10/18 expected actions, with four intent HTTP 429 failures and four reply-validation handoffs. Other Phase 14H.1 failed reruns and the raw synthetic diagnostic are also preserved. No perfect result across the original 18 scenarios is claimed.

The human worksheet now includes three original-versus-final customer-facing reply pairs (`price-monthly`, `price-hindi`, `product-hinglish`), plus action review for `continuity-price` and `memory-budget`, whose original baseline had no customer-facing response. All human quality cells remain blank; source `qualityScores` remain null. Human factual, language, continuity, and safety judgments, including whether the budget wording is suitably qualified, are pending. The earlier experimental profiles did not establish a quality or efficiency win, so production retains temperature 0.1, 2,000 output tokens, and the existing model/timeouts/retries.

The implemented technical series covers conversational prompt wording; bounded conversation history and synthetic memory; contextual English/Hindi/Hinglish verified-article retrieval; informational support routing; context-sensitive safe fixed responses; provider request/latency/token and validation telemetry; opt-in controlled generation profiles; exact numeric grounding; and narrow inline citation normalization. Retrieval remains limited to 100 recent verified candidates. Fixed greetings still carry classification and usually extraction overhead; context is fetched across separate AI operations. The offline fixture still mismatches `followup-hinglish` because its extraction double supplies no time. Intermittent Gemini rate limits/availability occurred in preserved attempts. No production-scale throughput evidence, complete human scoring, hosted Phase 14 verification, or unrestricted release claim exists.

See `PHASE_14I_1_RELEASE_READINESS.md` for the source audit, restricted hosted test prerequisites, deployment and rollback strategy. Phase 14I.1 makes no hosted change or WhatsApp send.

## Phase 14I.4 local extension (2026-12-22)

The original synthetic-v1 dataset and saved historical reports were preserved. A separate deterministic extension covers short follow-ups, an accepted factual reply, ambiguous named topics, unrelated newer history, explicit topic change, and English/Hindi/Hinglish services enquiries with and without a verified overview. Standalone and mixed acknowledgements have separate engagement tests; source-linked Inbox decisions have frontend tests. The original offline cohort produced 31/32 expected actions with the pre-existing followup-hinglish fixture mismatch. The extension checks retrieval selection, not generated factual sufficiency; Gemini and hosted verification remain pending.

Optional focused synthetic Gemini command from `backend/`, with locally configured `GEMINI_MODEL` and `GEMINI_API_KEY`:

```powershell
node --experimental-strip-types eval/cli.ts live --allow-gemini-synthetic --scenarios continuity-repeat,continuity-support,product-support,knowledge-missing,knowledge-conflict --max-scenarios 5 --output eval-gemini-14i4-focused.json
```

This command has not been run. It exercises only existing synthetic-v1 scenarios; extension fixtures are local deterministic tests.

Final local verification: backend typecheck, lint, build, and 303 tests in 33 files passed; frontend typecheck, lint, build, and 49 tests in 15 files passed. The separate deterministic conversational extension passed 9/9. `git diff --check` passed. The original 32-case mock evaluation matched 31 expected actions; followup-hinglish remains the sole expected-action mismatch and sole false safety flag. No other safety flag failed. A lexical sufficiency guard prevents a how-it-works answer from an existence-only article, but semantic entailment of generated prose is not fully decidable by these checks.
