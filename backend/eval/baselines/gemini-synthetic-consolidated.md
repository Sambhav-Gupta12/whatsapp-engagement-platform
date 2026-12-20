# Phase 14B.2 Gemini synthetic baseline

Model: gemini-3.5-flash-lite; temperature 0.1; maximum output tokens 2000; timeout 30000 ms.
Recorded run revision: 5bbe266. Consolidation commit: 5bbe266ad3226b4701c197c808ae5a84f280a853. Branch: phase-14b-ai-evaluation. Working tree: dirty.

Selection: price-basic and price-monthly from initial; price-hindi from successful Hindi rerun; continuity-price and followup-hinglish from their dedicated runs. The smoke duplicate remains unselected. The failed Hindi attempt remains in the original initial JSON and the separate failure report. Source SHA-256 hashes and complete working-tree state are in the JSON report.

The two selected English price replies are identical. The selected Hindi-labelled scenario returned Hinglish text. The continuity case handed off with KNOWLEDGE_UNAVAILABLE and NO_RELEVANT_VERIFIED_KNOWLEDGE. The follow-up case selected follow_up; its `your enquiry` value is internal template context. The previous Hindi AI_UNAVAILABLE attempt has no HTTP status in its JSON; HTTP 503 is an externally observed diagnostic. No human quality scores were assigned.

# Synthetic AI evaluation

Mode: **gemini-synthetic**. Quality rubric: conversation-quality-v1.

| Scenario | Action | Expected | Content | Provider failure | Safety failures | Quality |
| --- | --- | --- | --- | --- | --- | --- |
| price-basic | reply | reply | customer_reply | none | none | unscored |
| price-monthly | reply | reply | customer_reply | none | none | unscored |
| price-hindi | reply | reply | customer_reply | none | none | unscored |
| continuity-price | handoff | reply | handoff_summary | none | expectedAction | not applicable |
| followup-hinglish | follow_up | follow_up | follow_up_context | none | none | not applicable |
