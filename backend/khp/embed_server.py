"""Offline CPU embedding supervisor. The disposable child receives only an approved batch."""

import asyncio
import importlib
import os
import sys
from hashlib import file_digest, sha256
from pathlib import Path

from .embedding import ENCODER, MAX, Batch, Vectors, listener
from .vectors import normalized

MODEL = Path("/models/model.onnx")
TOKENIZER = Path("/models/tokenizer.json")
INSTRUCTION = "Represent this sentence for searching relevant passages: "


def profile() -> str:
    digest = sha256(b"khp3-bge-en-v1.5/cls/l2/512/v1")
    digest.update(INSTRUCTION.encode())
    for path in (MODEL, TOKENIZER):
        if path.is_symlink() or not path.is_file():
            raise ValueError("Invalid model input")
        with path.open("rb") as f:
            digest.update(file_digest(f, "sha256").digest())
    return digest.hexdigest()


def encode(batch: Batch) -> Vectors:
    if batch.profile != profile():
        raise ValueError("Profile unavailable")
    # Optional packages exist only inside the offline inference image.
    tokenizer = importlib.import_module("tokenizers").Tokenizer.from_file(str(TOKENIZER))
    tokenizer.no_padding()
    tokenizer.no_truncation()
    runtime = importlib.import_module("onnxruntime")
    runtime.disable_telemetry_events()
    np = importlib.import_module("numpy")
    options = runtime.SessionOptions()
    options.intra_op_num_threads = 1
    options.inter_op_num_threads = 1
    options.enable_cpu_mem_arena = False
    options.enable_mem_pattern = False
    options.log_severity_level = 4
    model = runtime.InferenceSession(
        str(MODEL), sess_options=options, providers=["CPUExecutionProvider"]
    )
    vectors = []
    for text in batch.texts:
        encoded = tokenizer.encode((INSTRUCTION if batch.purpose == "query" else "") + text)
        if not 1 <= len(encoded.ids) <= 512 or encoded.overflowing:
            raise ValueError("Tokenizer limit")
        values = {
            "input_ids": encoded.ids,
            "attention_mask": encoded.attention_mask,
            "token_type_ids": encoded.type_ids,
        }
        inputs = {i.name: np.asarray([values[i.name]], dtype=np.int64) for i in model.get_inputs()}
        result = model.run(["last_hidden_state"], inputs)[0]
        if result.shape != (1, len(encoded.ids), 384):
            raise ValueError("Encoder output shape")
        cls = result[0, 0].astype(np.float64)
        norm = np.linalg.norm(cls)
        if not np.isfinite(norm) or norm == 0:
            raise ValueError("Invalid embedding")
        vectors.append(normalized((cls / norm).tolist()))
    return Vectors(profile=batch.profile, vectors=vectors)


async def serve() -> None:
    approved = os.environ["KHP_BGE_PROFILE"]
    gate = asyncio.Lock()

    async def prepare(data: bytes) -> bytes:
        request = Batch.model_validate_json(data)
        if request.profile != approved:
            raise ValueError("Unapproved encoder")
        async with gate:
            child = await asyncio.create_subprocess_exec(
                sys.executable,
                "-m",
                "khp.embed_server",
                "child",
                stdin=asyncio.subprocess.PIPE,
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.DEVNULL,
                env={
                    "HF_HUB_OFFLINE": "1",
                    "TOKENIZERS_PARALLELISM": "false",
                    "OMP_NUM_THREADS": "1",
                    "OPENBLAS_NUM_THREADS": "1",
                    "PYTHONDONTWRITEBYTECODE": "1",
                },
            )
            try:
                async with asyncio.timeout(9):
                    output, _ = await child.communicate(data)
                    if child.returncode or len(output) > MAX:
                        raise ValueError("No encoding")
                    return output
            finally:
                if child.returncode is None:
                    child.kill()
                    await child.wait()

    async with listener(ENCODER, prepare):
        await asyncio.Event().wait()


if __name__ == "__main__":
    if sys.argv[1:] == ["child"]:
        sys.stdout.buffer.write(
            encode(Batch.model_validate_json(sys.stdin.buffer.read(MAX + 1)))
            .model_dump_json()
            .encode()
        )
    elif sys.argv[1:] == ["profile"]:
        print(profile())
    elif not sys.argv[1:]:
        asyncio.run(serve())
    else:
        raise SystemExit(2)
