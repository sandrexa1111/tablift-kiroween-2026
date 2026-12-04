# Runtime provider research

Checked December 2, 2026. Model access for TABLIFT is configured separately from the Kiro development account.

| Provider | Finding |
| --- | --- |
| Google Gemini | The Developer API model ID is `gemini-4-neon`. The standard tier lists US$3 input and US$15 output per million tokens, including thinking tokens in output. The free tier does not include Neon. Account entitlement, exact quota and coverage require an authorized Cloud Project. |
| Anthropic Claude | Claude inference uses the separate Anthropic Messages API and API billing. This workspace has no confirmed API entitlement or budget. |
| Local inference | Ollama runs on loopback with local model weights. Experiments use public or controlled data and require no cloud credentials. |

For a public Gemini API client in the EEA, UK or Switzerland, Google requires Paid Services. Quotas and prices depend on the provider and account. Cloud tests require separate provider and cost authorization. [Google models](https://aistudio.google.com/docs/models#gemini-4) · [Google pricing](https://aistudio.google.com/docs/pricing#gemini-4-neon) · [Rate limits](https://aistudio.google.com/docs/rate-limits) · [Google API terms](https://aistudio.google.com/docs/terms) · [Anthropic pricing](https://platform.claude.com/docs/en/about-claude/pricing)


The V4 experiment uses actual local `qwen3.5:4b` and `qwen3.5:9b` models. An approved Ollama scope can opt into `provider.ollamaReasoning` for larger repair requests. The controller displays the configured mode, records actual model calls and token totals, and uses the structured final response. The reasoning trace is not retained. [Ollama reasoning controls](https://docs.ollama.com/capabilities/thinking) · [Qwen 3.5 9B listing](https://ollama.com/library/qwen3.5:9b)

On December 4 the local runtime reported `qwen3.5:9b` and `qwen3.5:4b`. The workspace had no configured Google, Gemini or Anthropic API credential. The stronger already-installed 9B model was used for external repairs, and the 4B model remains the Workshop fallback. No new provider subscription, model download or billable API usage was incurred during this sprint.
