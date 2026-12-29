from fastapi import FastAPI
from fastapi.responses import HTMLResponse
from pydantic import BaseModel, Field
from dotenv import load_dotenv
import anthropic
import os
from typing import Literal

load_dotenv()

app = FastAPI()
client = anthropic.Anthropic(api_key=os.getenv("ANTHROPIC_API_KEY"))

# Claude에 보내는 최근 메시지 수. 홀수여야 첫 메시지가 user가 된다
MAX_HISTORY = 19

class ChatMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str

# 대화 기록은 서버에 두지 않는다. 각 브라우저가 자기 대화를 보낸다
class ChatRequest(BaseModel):
    messages: list[ChatMessage] = Field(min_length=1)

@app.get("/", response_class=HTMLResponse)
async def root():
    with open("public/index.html", "r", encoding="utf-8") as f:
        return f.read()

@app.post("/chat")
def chat(req: ChatRequest):
    response = client.messages.create(
        model="claude-haiku-4-5-20251001",
        max_tokens=1024,
        system="답변은 간결하게 3줄 이내로 해. 불필요한 나열은 하지 마.",
        messages=[m.model_dump() for m in req.messages[-MAX_HISTORY:]]
    )
    
    return {"reply": response.content[0].text}