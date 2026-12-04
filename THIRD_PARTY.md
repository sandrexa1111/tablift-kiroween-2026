# Third-party notices

TABLIFT locally serves Geist Sans and Geist Mono 1.9.2 from Vercel. The fonts are distributed under the SIL Open Font License 1.1. The license text accompanies the font files. [Upstream font](https://vercel.com/font) · [Bundled license](apps/web/public/Geist-OFL.txt)

CodeOrbit is maintained by LET’S COOK — THE FOUNDRY and distributed under the MIT license. TABLIFT includes its license and a minimal local patch for the verified case. The upstream application remains a separate checkout. [Case and license](docs/cases/codeorbit)

Development and verification use Playwright, Chromium, Vite, TypeScript, tsx, fast-check, Zod and axe-core. Versions are locked in `package-lock.json`. Their upstream license notices ship with their packages. axe-core is MPL-2.0 and is used in evaluation and workspace QA.

The recorded local mission used Ollama with the Qwen3.5 4B model. Model weights and the Ollama executable are separate installations and are absent from this repository. [Ollama model details](https://ollama.com/library/qwen3.5:4b)

The competition demo uses Piper's `en_US-kristin-medium` voice trained on public-domain LibriVox recordings. TABLIFT authored the narration and recorded the app footage. [Voice model card](https://huggingface.co/rhasspy/piper-voices/blob/main/en/en_US/kristin/medium/MODEL_CARD)
