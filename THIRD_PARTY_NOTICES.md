# Third-Party Notices

CLIPFORGE AI is an original implementation written for Next.js (App Router), Supabase, and a standalone Python worker. Certain architectural patterns and prompt structures were inspired by or adapted from the following MIT-licensed open-source repositories.

No code was copied from:
- `mutonby/openshorts/cloud/` (commercial license — strictly excluded)
- `FujiwaraChoki/supoclip` (noncommercial license — referenced for general UI inspiration only; zero code copied)

---

## 1. mutonby/openshorts (MIT License — excluding `cloud/`)
- Repository: https://github.com/mutonby/openshorts
- Reference usage: Worker pipeline architecture (FFmpeg audio extraction, `faster-whisper` word-level timestamps, pluggable Gemini/OpenAI-compatible LLM moment selection, face-tracked 9:16 reframing approach, and burned-in styled captions).

```
MIT License

Copyright (c) mutonby/openshorts contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

---

## 2. Andreaswt/ai-podcast-clipper-saas (MIT License)
- Repository: https://github.com/Andreaswt/ai-podcast-clipper-saas
- Reference usage: SaaS dashboard structure, upload-to-clips flow, credit balance and deduction pattern, and background job workflow concepts (re-implemented using Supabase Auth, Supabase Storage, and a Supabase Postgres `jobs` queue + Python worker instead of Auth.js, S3, Inngest, and Modal).

```
MIT License

Copyright (c) Andreaswt/ai-podcast-clipper-saas contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

---

## 3. Anil-matcha/AI-Youtube-Shorts-Generator (MIT License)
- Repository: https://github.com/Anil-matcha/AI-Youtube-Shorts-Generator
- Reference usage: Highlight-selection virality criteria framework (hooks, emotional peaks, opinion bombs, revelations, conflict, quotables) and structured JSON output design (`start`, `end`, `title`, `hook_sentence`, `viral_score`, `reason`).

```
MIT License

Copyright (c) Anil-matcha/AI-Youtube-Shorts-Generator contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
