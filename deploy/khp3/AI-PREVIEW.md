# Connected AI preview

This is a private Docker Desktop exercise with fictional tasks and a separate seven-day vector certificate and tokens. Keep the generated directory under a private account. Use only synthetic data. Keep the key file separate from model folders, images and source control. The fresh database has a synthetic password blocklist, no production files and no virus definitions. Do not use this exercise for uploads, real employees, devices or public service.

## Using the preview

Open http://localhost:4385/#/MyTasks and use the username and password from the local login.txt created by the first test. Choose **Project assistant**. **Project facts** uses live authorized records and optional local BGE suggestions. Try “Which scene needs precipitation?” after indexing Cloud Parade. Select a citation to recheck the task against current access. **Draft an idea** starts on Qwen. For a new draft, try “Give me three names for a cartoon cloud.” Each request is independent. Changing models clears the draft and previous reply.

Only an administrator on this PC preview can select **OpenAI**. Pressing **Send to OpenAI** uses paid API credits. The isolated relay submits a fixed instruction and the text the administrator chooses to send. It never attaches a task, prior turn, profile, project ID, file, password or session. Filtering blocks some obvious sensitive patterns. It cannot reliably detect confidential material in free text. Keep all test prompts fictional. The relay calls the [Responses API](https://developers.openai.com/api/docs/guides/text) using [GPT-4.1 mini](https://developers.openai.com/api/docs/models/gpt-4.1-mini) with store disabled, no tools and a 256-token output limit. [Provider data controls](https://developers.openai.com/api/docs/guides/your-data) still apply. Closing a panel suppresses late display. It cannot recall a submitted prompt or cancel an incurred charge.

The single API process admits one request per provider at a time, at most six per minute and 30 OpenAI or 120 Qwen calls per hour across the preview. Its request IDs and counters are volatile. A restart resets them. Set an appropriate provider budget separately. There is no provider fallback. The API, worker and database use isolated networks. Model containers have no network. A read-only Unix socket mount connects the API to the opt-in cloud relay. Only the relay receives the key file. Nginx publishes 127.0.0.1:4385 and restricts the host header. Use localhost with a browser supporting secure cookies on loopback. No cookie flags are relaxed.

## Model manifest

| Resource | Revision and provenance | File SHA-256 |
| --- | --- | --- |
| [BGE small English v1.5](https://huggingface.co/BAAI/bge-small-en-v1.5/tree/5c38ec7c405ec4b44b94cc5a9bb96e735b38267a) | BAAI, MIT, 5c38ec7c405ec4b44b94cc5a9bb96e735b38267a, onnx/model.onnx | 828e1496d7fabb79cfa4dcd84fa38625c0d3d21da474a00f08db0f559940cf35 |
| BGE tokenizer | Same revision, tokenizer.json, verified upstream blob ID and pinned bytes | d241a60d5e8f04cc1b2b3e9ef7a4921b27bf526d9f6050ab90f9267a1f9e5c66 |
| [Qwen3-1.7B](https://huggingface.co/Qwen/Qwen3-1.7B) | [Unsloth GGUF](https://huggingface.co/unsloth/Qwen3-1.7B-GGUF/tree/d7f544eead698dbd1f15126ef60b45a1e1933222), Apache 2.0, d7f544eead698dbd1f15126ef60b45a1e1933222, Q4_K_M with built-in tokenizer | b139949c5bd74937ad8ed8c8cf3d9ffb1e99c866c823204dc42c0d91fa181897 |
| [llama.cpp server](https://github.com/ggml-org/llama.cpp) | CPU image pinned by digest in Dockerfile. MIT. One thread, 2048 context, one sequence, non-thinking, 256 output tokens, no web UI. | 32ba20005892c83df1b9f609a27b5ccf58aa45e2f7539694a95c7dc971548461 |

The [encoder](../../backend/khp/embed_server.py) uses ONNX Runtime CPU 1.22.1 with CLS pooling, L2 normalization, a fixed query instruction and 512-token limit. The profile hash is 6c34bc20d828cd02ae8e5485b586db946c4a9832b5cfcef2438bd84539a7ca86. Use bge/model.onnx, bge/tokenizer.json and qwen/Qwen3-1.7B-Q4_K_M.gguf under a model-only root. Verification checks the upstream files. It does not independently reproduce the third-party quantization. Review rights and enforce the NAS release gates before broader distribution.

## Reproduce on a fresh PC

Use a Linux Docker Desktop context named desktop-linux, Python 3.12, OpenSSL and the repository root. Supply absolute paths in the PowerShell variables. The working directory for this new preview must not already exist. Never pass the actual API credential on the command line. The final OpenAI test is optional and incurs usage.

```powershell
foreach ($target in "portal","worker","embedding","qwen","cloud_preview") {
    docker --context desktop-linux build --target $target -f deploy/khp3/Dockerfile -t ("khp3-preview-" + $target + ":local") .
    if ($LASTEXITCODE) { throw "Image build failed" }
}
python backend/tests/private_preview.py $Preview $Models $KeyFile
python backend/tests/preview_probe.py $Preview first seed qwen
python backend/tests/preview_probe.py $Preview search
python backend/tests/preview_probe.py $Preview openai
```

The launcher generates isolated service credentials and a single-use account. Use first and seed only once. The probe verifies port ownership, rotates that synthetic password and writes the new login to the private directory. Indexing can take a minute. The PC test declares a 3072 MiB floor to exercise the busy checks. Never reuse that test value for a NAS. To pause or resume the same preview, retain the folder, original key file and models.

```powershell
docker --context desktop-linux compose -f "$Preview/compose.json" stop
docker --context desktop-linux compose -f "$Preview/compose.json" up -d --wait
```

## Evidence and NAS preparation

The 1 January 2027 Windows Docker Desktop check produced 384-dimensional query vectors and ranked the relevant synthetic passage first. A real authenticated lookup returned the rainstorm task first among three suggestions. One short prompt took 16.31 seconds on Qwen and 4.22 seconds on OpenAI. The cgroup peaks were 2,116,259,840 bytes for Qwen and 303,259,648 bytes for BGE. These single samples describe the development PC only. Independent quality review, NAS capacity and image safety qualification remain open.

Build an offline kit with `python backend/tests/nas_kit.py $NewFolder $Models` after the local exercise. The script uses dedicated tags for the seven selected images. It verifies the model files, checks archive tags, rejects a cloud configuration, validates Compose and emits the manifest. Only the contents of that new directory are intended for private staging. Follow [NAS-STAGE](NAS-STAGE.md). No production routing or Synology changes occur during packaging.
