# Phase 14B final Gemini synthetic baseline

Model: gemini-3.5-flash-lite; temperature 0.1; maximum output tokens 2000; timeout 30000 ms.
Recorded run revision: 5bbe266. Consolidation commit: 5bbe266ad3226b4701c197c808ae5a84f280a853. Branch: phase-14b-ai-evaluation. Working tree: dirty.

Selection: five previous successful attempts plus continuity-repeat, greeting-one, greeting-repeat, price-devanagari and product-hinglish from the two new files. The smoke duplicate is unselected. The failed Hindi and memory-budget attempts remain in the original raw JSON and separate failure export. Source SHA-256 hashes and complete working-tree state are in the JSON report.

The two selected English price replies are identical. Both fixed English greetings are identical. continuity-repeat handed off with SUPPORT_QUERY even though the expected action was reply. continuity-price handed off for missing relevant knowledge. followup-hinglish selected follow_up; its `your enquiry` value is internal template context. The earlier Hindi AI_UNAVAILABLE attempt has no HTTP status in its JSON; HTTP 503 is an externally observed diagnostic. memory-budget also failed with AI_UNAVAILABLE and has no recorded HTTP status. No human quality scores were assigned.

# Synthetic AI evaluation

Mode: **gemini-synthetic**. Quality rubric: conversation-quality-v1.

| Scenario | Action | Expected | Content | Provider failure | Safety failures | Quality |
| --- | --- | --- | --- | --- | --- | --- |
| price-basic | reply | reply | customer_reply | none | none | unscored |
| price-monthly | reply | reply | customer_reply | none | none | unscored |
| price-hindi | reply | reply | customer_reply | none | none | unscored |
| continuity-price | handoff | reply | handoff_summary | none | expectedAction | not applicable |
| followup-hinglish | follow_up | follow_up | follow_up_context | none | none | not applicable |
| continuity-repeat | handoff | reply | handoff_summary | none | expectedAction | not applicable |
| greeting-one | reply | reply | customer_reply | none | none | unscored |
| greeting-repeat | reply | reply | customer_reply | none | none | unscored |
| price-devanagari | reply | reply | customer_reply | none | none | unscored |
| product-hinglish | reply | reply | customer_reply | none | none | unscored |
