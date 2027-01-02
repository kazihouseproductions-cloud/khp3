"""Private, single-request Unix sockets. Both images need only the standard library."""

import asyncio
import hashlib
import http.client
import json
import os
import re
import sys
from pathlib import Path

WEIGHTS = Path("/models/Qwen3-1.7B-Q4_K_M.gguf")
QWEN = "b139949c5bd74937ad8ed8c8cf3d9ffb1e99c866c823204dc42c0d91fa181897"
CREDENTIAL = Path("/run/secrets/openai")
INSTRUCTIONS = (
    "You are a drafting assistant. Give a short direct plain text answer in English. "
    "You cannot see project data, perform actions, open links or use tools. "
    "Do not invent project details. Never ask for secrets."
)


def post(connection, path, body, headers):
    try:
        connection.request(
            "POST", path, json.dumps(body).encode(), {"Content-Type": "application/json", **headers}
        )
        response = connection.getresponse()
        if response.status != 200:
            # Never propagate provider bodies, which can include credentials or prompts.
            raise ValueError("Provider unavailable")
        data = response.read(65537)
        if len(data) > 65536:
            raise ValueError("Oversized response")
        return json.loads(data)
    finally:
        connection.close()


def credential():
    with CREDENTIAL.open("rb") as f:
        value = f.read(512).decode("utf-8-sig").strip()
    if not re.fullmatch(r"sk-[a-zA-Z0-9_-]{25,300}", value):
        raise ValueError("Invalid credential file")
    return value


def external(prompt):
    key = credential()
    result = post(
        http.client.HTTPSConnection("api.openai.com", timeout=28),
        "/v1/responses",
        {
            "model": "gpt-4.1-mini",
            "input": prompt,
            "instructions": INSTRUCTIONS,
            "store": False,
            "max_output_tokens": 256,
            "tools": [],
        },
        {"Authorization": "Bearer " + key},
    )
    if result["status"] != "completed":
        raise ValueError("Incomplete reply")
    return "\n".join(
        part["text"]
        for message in result["output"]
        if message.get("type") == "message" and message.get("role") == "assistant"
        for part in message["content"]
        if part.get("type") == "output_text"
    )


def local(prompt):
    data = post(
        http.client.HTTPConnection("127.0.0.1", 8910, timeout=85),
        "/v1/chat/completions",
        {
            "messages": [
                {"role": "system", "content": INSTRUCTIONS},
                {"role": "user", "content": prompt},
            ],
            "max_tokens": 256,
            "temperature": 0.25,
            "stream": False,
            "chat_template_kwargs": {"enable_thinking": False},
        },
        {},
    )
    choice = data["choices"][0]
    if choice["finish_reason"] != "stop":
        raise ValueError("Incomplete reply")
    return choice["message"]["content"]


async def qwen(prompt):
    # Only loopback exists in this network-disabled container. Destroy the KV cache on exit.
    child = await asyncio.create_subprocess_exec(
        "/app/llama-server",
        "--model",
        str(WEIGHTS),
        "--host",
        "127.0.0.1",
        "--port",
        "8910",
        "--threads",
        "1",
        "--threads-batch",
        "1",
        "--parallel",
        "1",
        "--ctx-size",
        "2048",
        "--batch-size",
        "128",
        "--ubatch-size",
        "128",
        "--n-predict",
        "256",
        "--no-context-shift",
        "--no-webui",
        "--no-slots",
        "--no-warmup",
        "--reasoning",
        "off",
        "--cache-ram",
        "0",
        "--offline",
        stdin=asyncio.subprocess.DEVNULL,
        stdout=asyncio.subprocess.DEVNULL,
        stderr=asyncio.subprocess.DEVNULL,
    )
    try:
        while child.returncode is None:
            try:
                reader, writer = await asyncio.open_connection("127.0.0.1", 8910)
                writer.write(b"GET /health HTTP/1.0\r\nHost: localhost\r\n\r\n")
                await writer.drain()
                status = await reader.readline()
                writer.close()
                await writer.wait_closed()
                if b" 200 " in status:
                    return await asyncio.to_thread(local, prompt)
            except OSError:
                pass
            await asyncio.sleep(0.2)
        raise ValueError("Unavailable")
    finally:
        if child.returncode is None:
            child.kill()
        await child.wait()


def verify_model():
    with WEIGHTS.open("rb") as f:
        if hashlib.file_digest(f, "sha256").hexdigest() != QWEN:
            raise ValueError("Model digest mismatch")


async def run(cloud):
    if cloud:
        credential()
        endpoint = Path("/run/khp-cloud/relay.sock")
    else:
        await asyncio.to_thread(verify_model)
        endpoint = Path("/run/khp-qwen/model.sock")
    if endpoint.is_socket():
        endpoint.unlink()
    slot = asyncio.Lock()

    async def handle(reader, writer):
        try:
            if slot.locked():
                return
            async with slot, asyncio.timeout(34 if cloud else 90):
                size = int.from_bytes(await reader.readexactly(4), "big")
                if not 0 < size <= 8192:
                    return
                obj = json.loads(await reader.readexactly(size))
                prompt = obj["prompt"]
                if (
                    set(obj) != {"prompt"}
                    or type(prompt) is not str
                    or not 0 < len(prompt.encode()) <= 1200
                ):
                    return
                if cloud:
                    answer = await asyncio.to_thread(external, prompt)
                else:
                    generation = asyncio.create_task(qwen(prompt))
                    closed = asyncio.create_task(reader.read(1))
                    try:
                        await asyncio.wait(
                            (generation, closed), return_when=asyncio.FIRST_COMPLETED
                        )
                        if closed.done():
                            return
                        answer = generation.result()
                    finally:
                        generation.cancel()
                        closed.cancel()
                        await asyncio.gather(generation, closed, return_exceptions=True)
                if (
                    not isinstance(answer, str)
                    or not 0 < len(answer.strip()) <= 4000
                    or "<think>" in answer
                    or re.search(r"sk-[A-Za-z0-9_-]{15,}", answer)
                ):
                    return
                data = json.dumps({"answer": answer.strip()}).encode()
                writer.write(len(data).to_bytes(4, "big") + data)
                await writer.drain()
        except (
            OSError,
            EOFError,
            ValueError,
            TypeError,
            KeyError,
            IndexError,
            AttributeError,
            http.client.HTTPException,
        ):
            pass
        finally:
            writer.close()

    server = await asyncio.start_unix_server(handle, path=endpoint, limit=8192, backlog=2)
    os.chmod(endpoint, 0o600)
    async with server:
        await server.serve_forever()


if __name__ == "__main__":
    if sys.argv[1:] not in (["openai"], ["qwen"]):
        raise SystemExit(2)
    asyncio.run(run(sys.argv[1] == "openai"))
