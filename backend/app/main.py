from fastapi import FastAPI, Depends
from .core import access
from contextlib import asynccontextmanager


@asynccontextmanager
async def lifespan(app):
    investigator.recover()
    yield


app = FastAPI(
    lifespan=lifespan,
    dependencies=[Depends(access.authorize)],
    title="Plantwise",
    description="Historical simulation • Asia/Kolkata • INR",
)
from .api.routes import router

app.include_router(access.router)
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
from .api import live
app.include_router(live.router)

from .api import production_plan
app.include_router(production_plan.router)
