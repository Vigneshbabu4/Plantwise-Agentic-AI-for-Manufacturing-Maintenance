from fastapi import FastAPI
from contextlib import asynccontextmanager


@asynccontextmanager
async def lifespan(app):
    investigator.recover()
    yield


app = FastAPI(
    lifespan=lifespan,
    title="Plantwise",
    description="Historical simulation • Asia/Kolkata • INR",
)
from .api.routes import router

app.include_router(router)
from .services import planning

app.include_router(planning.router)
from .agents import investigator

app.include_router(investigator.router)
from .services import knowledge

app.include_router(knowledge.router)
from .api import review

app.include_router(review.router)
from .api import updates

app.include_router(updates.router)
from .api import chat

app.include_router(chat.router)
