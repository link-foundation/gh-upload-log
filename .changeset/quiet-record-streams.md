---
'gh-upload-file': patch
---

Bound sanitizer memory in streaming and temporary-file uploads. Replace logical records larger than 1 MiB with a verified redaction marker and continue scanning the log.
