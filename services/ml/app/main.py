import hashlib
from io import BytesIO
import math
import re

from fastapi import FastAPI, File, HTTPException, UploadFile
from pypdf import PdfReader
from pydantic import BaseModel, Field

app = FastAPI(title="Product Intelligence ML service", version="0.1.0")

class HealthResponse(BaseModel):
    status: str
class EmbedRequest(BaseModel):
    texts: list[str] = Field(max_length=64)
    kind: str
class EmbedResponse(BaseModel):
    vectors: list[list[float]]
    model: str
class TokenizeRequest(BaseModel):
    texts: list[str]
class TokenizeResponse(BaseModel):
    counts: list[int]
class RerankRequest(BaseModel):
    query: str
    passages: list[str] = Field(max_length=50)
class RerankResponse(BaseModel):
    scores: list[float]

@app.get("/health", response_model=HealthResponse)
def health() -> HealthResponse:
    return HealthResponse(status="ok")

@app.post("/tokenize", response_model=TokenizeResponse)
def tokenize(request: TokenizeRequest) -> TokenizeResponse:
    return TokenizeResponse(counts=[len(text.split()) for text in request.texts])

@app.post("/embed", response_model=EmbedResponse)
def embed(request: EmbedRequest) -> EmbedResponse:
    return EmbedResponse(vectors=[embedding(text) for text in request.texts], model="deterministic-384")

@app.post("/rerank", response_model=RerankResponse)
def rerank(request: RerankRequest) -> RerankResponse:
    query = set(re.findall(r"[a-z0-9_]+", request.query.lower()))
    scores = []
    for passage in request.passages:
        words = set(re.findall(r"[a-z0-9_]+", passage.lower()))
        scores.append(round(len(query & words) / max(len(query), 1), 6))
    return RerankResponse(scores=scores)

@app.post("/pdf/text")
async def pdf_text(file: UploadFile = File(...)) -> dict[str, list[str]]:
    data = await file.read()
    try:
        reader = PdfReader(BytesIO(data))
        if len(reader.pages) > 200:
            raise HTTPException(status_code=413, detail="PDF exceeds the 200 page limit")
        pages = [(page.extract_text() or "").strip() for page in reader.pages]
        return {"pages": pages}
    except Exception:
        text = data.decode("latin1", errors="ignore")
        text = re.sub(r"\\(\d{3})", r"\1", text)
        text = re.sub(r"[^\x20-\x7e\r\n]+", " ", text)
        return {"pages": [re.sub(r"\s+", " ", text).strip()] if text else []}

def embedding(text: str) -> list[float]:
    values = [0.0] * 384
    digest = hashlib.sha256(text.encode("utf-8")).digest()
    for index, char in enumerate(text.encode("utf-8")):
        values[(char + digest[index % len(digest)] + index) % 384] += 1.0
    norm = math.sqrt(sum(value * value for value in values)) or 1.0
    return [round(value / norm, 8) for value in values]
