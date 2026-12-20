"""Reads models.yaml and builds the adapters. Enforces the egress rule in code."""

import ipaddress
import uuid
from functools import lru_cache
from typing import Literal
from urllib.parse import urlparse

import yaml
from pydantic import BaseModel

from app.config import get_settings
from app.providers.anthropic_adapter import AnthropicChat
from app.providers.base import ChatModel, Embedder, ProviderError, Reranker
from app.providers.bedrock_adapter import BedrockChat
from app.providers.cohere_rerank import CohereReranker
from app.providers.local_rerank import LocalReranker
from app.providers.ollama_adapter import OllamaChat, OllamaEmbedder
from app.providers.openai_adapter import OpenAIChat, OpenAIEmbedder
from app.providers.rerank import LLMReranker
from app.services import runtime

# openai_compatible is not here: it is a server you name (vLLM, LM Studio, a gateway), and the
# egress check looks at its address instead.
CLOUD_PROVIDERS = {"openai", "anthropic", "cohere", "bedrock"}


DEFAULT_LOCAL_RERANKER = "Xenova/ms-marco-MiniLM-L-6-v2"  # about 80 MB


class ChatCfg(BaseModel):
    provider: Literal["openai", "openai_compatible", "anthropic", "bedrock", "ollama"]
    model: str
    base_url: str | None = None


class EmbedCfg(BaseModel):
    provider: Literal["openai", "openai_compatible", "ollama"]
    model: str
    dims: int
    base_url: str | None = None


class RerankCfg(BaseModel):
    provider: Literal["llm", "local", "cohere"] = "llm"
    model: str | None = None  # local and cohere only; each has a default


class EgressCfg(BaseModel):
    allow_cloud: bool = False
    log_payloads: bool = False


class ModelsConfig(BaseModel):
    chat: ChatCfg
    embed: EmbedCfg
    rerank: RerankCfg = RerankCfg()
    vision: ChatCfg | None = None
    egress: EgressCfg = EgressCfg()


def _is_private(base_url: str | None) -> bool:
    if not base_url:
        return False
    host = urlparse(base_url).hostname or ""
    if host in {"localhost", "ollama", "host.docker.internal"}:
        return True
    try:
        return ipaddress.ip_address(host).is_private
    except ValueError:
        return False


def check_egress(cfg: ModelsConfig) -> None:
    """Refuse to start any adapter that would send data outside, unless the admin allowed it."""
    if cfg.egress.allow_cloud:
        return
    for name, part in (("chat", cfg.chat), ("embed", cfg.embed), ("vision", cfg.vision)):
        if part is None:
            continue
        if part.provider in CLOUD_PROVIDERS or not _is_private(part.base_url):
            raise ProviderError(
                f"egress.allow_cloud is false but {name} uses {part.provider}"
                f" at {part.base_url or 'a public endpoint'}"
            )
    if cfg.rerank.provider == "cohere":  # the other rerankers run here or use the chat model
        raise ProviderError("egress.allow_cloud is false but rerank uses cohere")


@lru_cache
def load_config() -> ModelsConfig:
    with open(get_settings().models_config, encoding="utf-8") as f:
        cfg = ModelsConfig.model_validate(yaml.safe_load(f))
    check_egress(cfg)
    if cfg.embed.dims != get_settings().embed_dims:
        raise ProviderError(
            f"models.yaml embed.dims={cfg.embed.dims} but EMBED_DIMS={get_settings().embed_dims}"
        )
    return cfg


def effective_config(ws: uuid.UUID | None, override: dict | None = None) -> ModelsConfig:
    """models.yaml with one workspace's Settings page choices laid on top.

    `override` tries choices unsaved (then `ws` is not read for choices).
    """
    cfg = load_config().model_copy(deep=True)
    data = runtime.stored_data(ws) if override is None else override
    for name in ("chat", "vision"):
        if pick := data.get(name):
            current = getattr(cfg, name)
            same = current is not None and current.provider == pick["provider"]
            # A pick without an address keeps the one in models.yaml, if the provider is the same.
            base_url = pick.get("base_url") or (current.base_url if same else None)
            setattr(
                cfg,
                name,
                ChatCfg(provider=pick["provider"], model=pick["model"], base_url=base_url),
            )
    if pick := data.get("rerank"):
        cfg.rerank = RerankCfg(**pick)
    if pick := data.get("embed"):
        # The size stays what models.yaml and EMBED_DIMS say: the column and the index are that
        # size (Q13). A larger model is asked for vectors of that size instead (D56).
        same = cfg.embed.provider == pick["provider"]
        base_url = pick.get("base_url") or (cfg.embed.base_url if same else None)
        cfg.embed = EmbedCfg(
            provider=pick["provider"], model=pick["model"], dims=cfg.embed.dims, base_url=base_url
        )
    for name in ("chat", "vision"):
        part = getattr(cfg, name)
        if part is not None and part.provider == "openai_compatible" and not part.base_url:
            raise ProviderError(f"{name}: an OpenAI-compatible server needs an address")
    check_egress(cfg)
    return cfg


# Every getter below takes the workspace id first: it decides whose saved choices and keys are used.


def build_chat(part: ChatCfg, ws: uuid.UUID | None, fast: bool = False) -> ChatModel:
    effort = "minimal" if fast else None  # see OpenAIChat: less thinking, quicker first word
    if part.provider == "openai":
        return OpenAIChat(part.model, runtime.secret("openai", ws), part.base_url, effort)
    if part.provider == "openai_compatible":
        if not part.base_url:
            raise ProviderError("openai_compatible needs a base URL")
        return OpenAIChat(part.model, runtime.secret("openai", ws), part.base_url)
    if part.provider == "anthropic":
        return AnthropicChat(part.model, runtime.secret("anthropic", ws))
    if part.provider == "bedrock":
        return BedrockChat(part.model, get_settings().aws_region)
    return OllamaChat(part.model, part.base_url or "http://ollama:11434")


def get_chat(
    ws: uuid.UUID | None, cfg: ModelsConfig | None = None, fast: bool = False
) -> ChatModel:
    """`fast` is for conversation: the same model, asked to think less before it answers."""
    return build_chat((cfg or effective_config(ws)).chat, ws, fast)


def get_vision(ws: uuid.UUID | None, cfg: ModelsConfig | None = None) -> ChatModel:
    """The model that reads figures. `vision:` if set, otherwise the chat model."""
    cfg = cfg or effective_config(ws)
    return build_chat(cfg.vision or cfg.chat, ws)


def get_embedder(ws: uuid.UUID | None, cfg: ModelsConfig | None = None) -> Embedder:
    e = (cfg or effective_config(ws)).embed  # chosen on the Settings page, else models.yaml (D56)
    if e.provider in ("openai", "openai_compatible"):
        return OpenAIEmbedder(e.model, e.dims, runtime.secret("openai", ws), e.base_url)
    return OllamaEmbedder(e.model, e.dims, e.base_url or "http://ollama:11434")


def get_reranker(ws: uuid.UUID | None, cfg: ModelsConfig | None = None) -> Reranker:
    cfg, s = cfg or effective_config(ws), get_settings()
    r = cfg.rerank
    if r.provider == "local":
        return LocalReranker(r.model or DEFAULT_LOCAL_RERANKER, s.model_cache_dir or None)
    if r.provider == "cohere":
        return CohereReranker(r.model or "rerank-v3.5", runtime.secret("cohere", ws))
    return LLMReranker(get_chat(ws, cfg))
