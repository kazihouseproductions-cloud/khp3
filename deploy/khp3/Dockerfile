FROM node:24-bookworm-slim AS web
WORKDIR /build
COPY package.json package-lock.json ./
RUN npm ci --include=optional --no-audit --no-fund
COPY portal ./portal
COPY scripts/portal-connected.mjs ./scripts/
RUN node scripts/portal-connected.mjs

FROM python:3.12-slim-bookworm AS runtime
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 KHP_STORAGE=/storage
WORKDIR /srv
COPY backend/requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt && groupadd -g 12003 khp && useradd -M -u 12003 -g khp khp
RUN install -d -m 0700 -o 12003 -g 12003 /storage/parts /storage/objects

FROM runtime AS portal
RUN install -d -m 0700 -o 12003 -g 12003 /run/khp-search /run/khp-dialog /run/khp-cloud
COPY backend/khp ./khp
COPY backend/alembic.ini ./
COPY backend/migrations ./migrations
COPY --from=web /build/backend/static ./static
USER 12003:12003
CMD ["python","-m","khp.serve"]

FROM runtime AS worker
ARG FFMPEG_VERSION=7:5.1.9-0+deb12u1
RUN apt-get update && apt-get install -y --no-install-recommends clamav "ffmpeg=$FFMPEG_VERSION" && rm -rf /var/lib/apt/lists/*
RUN install -d -m 0700 -o 12003 -g 12003 /run/khp-search /run/khp-dialog /run/khp-qwen
COPY backend/khp ./khp
USER 12003:12003
CMD ["python","-m","khp.worker"]

FROM runtime AS embedding_base
RUN pip install --no-cache-dir --only-binary=:all: numpy==2.2.6 onnxruntime==1.22.1 tokenizers==0.21.4 && \
    install -d -m 0700 -o 12003 -g 12003 /run/khp-embed
ENV HF_HUB_OFFLINE=1 TOKENIZERS_PARALLELISM=false OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1

FROM embedding_base AS embedding
COPY backend/khp ./khp
USER 12003:12003
CMD ["python","-m","khp.embed_server"]

FROM embedding_base AS embedding_test
RUN pip install --no-cache-dir --only-binary=:all: onnx==1.18.0
COPY backend/khp ./khp
USER 12003:12003

FROM ghcr.io/ggml-org/llama.cpp@sha256:32ba20005892c83df1b9f609a27b5ccf58aa45e2f7539694a95c7dc971548461 AS qwen
USER root
RUN install -d -m 0700 -o 12003 -g 12003 /run/khp-qwen
COPY deploy/khp3/inference.py /inference.py
USER 12003:12003
ENTRYPOINT ["/usr/bin/python3","-B","/inference.py","qwen"]

FROM python:3.12-slim-bookworm AS cloud_preview
RUN install -d -m 0700 -o 12003 -g 12003 /run/khp-cloud
COPY deploy/khp3/inference.py /inference.py
USER 12003:12003
ENTRYPOINT ["python","-B","/inference.py","openai"]

FROM portal AS collector
USER root
COPY deploy/collector/requirements.txt /tmp/driver.txt
RUN grep -E '^(pyzk|future)==' /tmp/driver.txt > /tmp/reader.txt && \
    pip install --no-cache-dir --require-hashes --no-deps -r /tmp/reader.txt && \
    python -c "from zk import ZK, const; assert const.CMD_ATTLOG_RRQ == 13" && \
    install -d -m 0700 -o 12003 -g 12003 /spool
USER 12003:12003
CMD ["python","-m","khp.collector"]
