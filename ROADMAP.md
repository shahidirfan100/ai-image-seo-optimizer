# AI Image SEO Optimizer roadmap

## WordPress.org priorities for 12 December 2026

GitHub readme stable tag **1.3.1**. A matching WordPress.org page could not be verified. Confirm the approved slug and contributor account before publishing or recording install counts.

Target shops that want to use their own provider account and keep editorial control. Identify exactly what leaves the site before the first request.

### Alternatives a user might consider

| Directory listing | Documented workflow | Active installs |
| --- | --- | --- |
| [Listing](https://wordpress.org/plugins/alttext-ai/) | AltText.ai analyzes uploads and generates alt text automatically. | 20,000+ |
| [Listing](https://wordpress.org/plugins/auto-image-attributes-from-filename-with-bulk-updater/) | Auto Image Attributes derives several fields from filenames and supports bulk updates. | 100,000+ |

These are published descriptions and rounded install bands observed on the review date. They do not measure search position or comparative performance.

### Next two decisions

1. **First release check** — Document account requirements, pricing responsibility and data sent to each provider. Test missing keys, disabled processing and provider failure with local mocks. Require zero unintended sends.
2. **Next milestone** — Run a 50-image editorial review with a caption rubric. Record edits, retries and cost per accepted result. Require exact restoration of original fields and unchanged existing URLs.

### Listing experiment

- **Proposed short description** — Generate alt text with your OpenRouter or NVIDIA key. Keep existing descriptions and skip decorative images.
- **First screenshot** — Use three product images with existing, missing and deliberately empty alt text. Show the provider choice and restore action.
- **FAQ to answer** — Which image details go to my provider, and how can I restore a caption?

After the listing is verified, record the first 20 WordPress.org results for “WordPress alt text with my own API key” in the same locale each week for eight weeks. Record absence as outside the first 20. Keep the slug fixed. Compare four weeks before and after the description change, log release dates and track the public install band. Treat 10+ active installs as a planning target, not a prediction. If visibility improves without a band change, observe five first-time users attempting the pictured task before adding features.

## Pre-release browser and security gate (December 2026)

- The WordPress browser QA workflow is required before a release. It runs official Plugin Check, PHP lint, version/readme parity and installs a clean plugin ZIP on minimum WordPress 6.2 / PHP 8.0 and current WordPress 7.2 / PHP 8.5. It checks Chromium's DevTools console, network response errors and uncaught exceptions, layout at 1440/782/375 px, keyboard navigation, WCAG accessibility checks, browser timing, PHP debug messages and deactivation cleanup.
- Use local synthetic provider responses and synthetic images only: missing/invalid configuration, settings save-and-test, key masking/retention, queue processing, decorative image skip, explicit regeneration and restoration, unchanged file URL, frontend ALT sync and admin asset isolation. Do not send images or secrets to OpenRouter/NVIDIA from CI.
- Media mutations require the attachment's own `edit_post` capability in addition to upload permission. Regression coverage exercises a lower-privilege author and confirms that bulk processing cannot modify another user's images.
- Evidence is uploaded, including screenshots, traces, PHP logs and browser diagnostics. Actual inference quality, production performance and the WordPress.org publication status remain separate release checks.

Evidence: the 28 December 2026 run [52346565488](https://github.com/shahidirfan100/ai-image-seo-optimizer/actions/runs/52346565488) passed both browser lanes after the accessibility and fixture corrections. Each lane checked 27 views at 1440/782/375px; no overflow or browser/axe faults, no PHP debug failure. The maximum isolated page-load timings were 99.5 ms (WP 6.2/PHP 8.0) and 380.1 ms (WP 7.2/PHP 8.5). These are fixture measurements, not production benchmarks. The readme's Tested up to value now reflects the verified WordPress 7.2 run; Plugin Check must still pass the updated revision.
