"""Network-isolated synthetic tokenizer and ONNX lookup graph. No BGE weights."""

import asyncio
import os
from contextlib import suppress

import numpy as np
from onnx import TensorProto, helper, numpy_helper, save
from tokenizers import Tokenizer, models, pre_tokenizers

from khp import embed_server
from khp.embedding import ENCODER, Batch, Vectors, call
from khp.vectors import normalized


def fixture():
    tokens = Tokenizer(
        models.WordLevel({"[UNK]": 0, "quiet": 1, "Represent": 2}, unk_token="[UNK]")
    )
    tokens.pre_tokenizer = pre_tokenizers.Whitespace()
    tokens.save(str(embed_server.TOKENIZER))
    weights = np.eye(3, 384, dtype=np.float32)
    graph = helper.make_graph(
        [helper.make_node("Gather", ["words", "input_ids"], ["last_hidden_state"], axis=0)],
        "synthetic",
        [helper.make_tensor_value_info("input_ids", TensorProto.INT64, [1, "tokens"])],
        [helper.make_tensor_value_info("last_hidden_state", TensorProto.FLOAT, [1, "tokens", 384])],
        [numpy_helper.from_array(weights, "words")],
    )
    model = helper.make_model(graph, opset_imports=[helper.make_opsetid("", 16)])
    model.ir_version = 9
    save(model, embed_server.MODEL)


async def run():
    fixture()
    profile = embed_server.profile()
    os.environ["KHP_BGE_PROFILE"] = profile
    task = asyncio.create_task(embed_server.serve())
    try:
        while not ENCODER.is_socket():
            if task.done():
                await task
            await asyncio.sleep(0.01)
        for purpose, idx in (("passage", 1), ("query", 2)):
            reply = await call(
                ENCODER, Batch(profile=profile, purpose=purpose, texts=["quiet room"]), Vectors
            )
            assert normalized(reply.vectors[0])[idx] == 1.0
        for key, value in (("f" * 64, "quiet"), (profile, "a " * 520)):
            try:
                await call(ENCODER, Batch(profile=key, purpose="query", texts=[value]), Vectors)
            except EOFError:
                continue
            raise AssertionError("Input was unexpectedly accepted")
        print("CPU ONNX socket, query prefix, normalized CLS, digest and length rejection passed.")
    finally:
        task.cancel()
        with suppress(asyncio.CancelledError):
            await task


if __name__ == "__main__":
    asyncio.run(run())
