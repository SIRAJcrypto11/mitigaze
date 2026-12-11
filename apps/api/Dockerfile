FROM python:3.13-slim
WORKDIR /app
RUN pip install --no-cache-dir fastapi "uvicorn[standard]" asyncpg httpx "redis>=5" pyjwt cryptography pywebpush py-vapid numpy scipy scikit-image shapely pydantic-settings email-validator
COPY mitigaze_api ./mitigaze_api
COPY migrations ./migrations
COPY seed ./seed
EXPOSE 8000
CMD ["sh", "-c", "python -m mitigaze_api.migrate && python seed/seed.py && uvicorn mitigaze_api.main:app --host 0.0.0.0 --port 8000 --proxy-headers"]
