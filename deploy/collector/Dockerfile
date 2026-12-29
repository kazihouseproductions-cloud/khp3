FROM python:3.12-slim-bookworm
WORKDIR /opt/collector
COPY requirements.txt .
RUN pip install --no-cache-dir --require-hashes -r requirements.txt
COPY collector.py .
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
USER 1000:1000
CMD ["python","collector.py"]
