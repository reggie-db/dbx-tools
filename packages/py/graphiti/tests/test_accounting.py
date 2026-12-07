"""Use real Graphiti/OpenAI clients with an in-memory HTTPX transport, never paid models."""

import asyncio
from contextlib import asynccontextmanager
from dataclasses import asdict, dataclass

import httpx
import pytest
from dbx_tools.graphiti import (
    AccountingAdmissionError,
    AccountingSettlementError,
    RequestTracker,
)
from dbx_tools.graphiti.accounting import AccountingTransport
from dbx_tools.graphiti.runtime import (
    GraphitiRuntime,
    _AccountedEmbedder,
    _AccountedReranker,
    _GraphitiOpenAIGenericClient,
)
from graphiti_core.embedder.openai import OpenAIEmbedderConfig
from graphiti_core.llm_client.client import LLMClient
from graphiti_core.llm_client.config import LLMConfig
from graphiti_core.prompts.models import Message
from openai import AsyncOpenAI
from tenacity import wait_none


@dataclass(frozen=True)
class Permit:
    id: str


class Observer:
    def __init__(self):
        self.intents = []
        self.outcomes = []
        self.deny = False
        self.fail_settle = False
        self.settling = asyncio.Event()
        self.release_settlement = asyncio.Event()
        self.release_settlement.set()

    async def admit(self, intent):
        self.intents.append(intent)
        if self.deny:
            raise ValueError("budget exhausted")
        return Permit(intent.request_id)

    async def settle(self, permit, outcome):
        self.settling.set()
        await self.release_settlement.wait()
        self.outcomes.append((permit, outcome))
        assert permit.id == outcome.intent.request_id
        if self.fail_settle:
            raise ValueError("ledger unavailable")


def chat_response(content='{"ok": true}', *, usage=None, rerank=False):
    return httpx.Response(
        200,
        json={
            "id": "completion",
            "object": "chat.completion",
            "created": 0,
            "model": "fixture",
            "choices": [
                {
                    "index": 0,
                    "finish_reason": "stop",
                    "message": {"role": "assistant", "content": content},
                    "logprobs": {
                        "content": [
                            {
                                "token": "True",
                                "logprob": -0.1,
                                "top_logprobs": [{"token": "True", "logprob": -0.1}],
                            }
                        ]
                    }
                    if rerank
                    else None,
                }
            ],
            **({"usage": usage} if usage is not None else {}),
        },
    )


@asynccontextmanager
async def clients(handler, observer=None):
    observer = observer or Observer()
    tracker = RequestTracker(observer)
    http = httpx.AsyncClient(
        transport=AccountingTransport(
            httpx.AsyncClient(transport=httpx.MockTransport(handler)), tracker
        )
    )
    sdk = AsyncOpenAI(
        api_key="fixture", base_url="https://model.invalid/v1", http_client=http, max_retries=0
    )
    llm = _GraphitiOpenAIGenericClient(
        config=LLMConfig(model="fixture", api_key="fixture"), client=sdk
    )
    embedder = _AccountedEmbedder(
        config=OpenAIEmbedderConfig(embedding_model="embedding", embedding_dim=2), client=sdk
    )
    reranker = _AccountedReranker(config=LLMConfig(model="fixture", api_key="fixture"), client=sdk)
    for adapter in (llm, embedder, reranker):
        adapter.request_tracker = tracker
    try:
        yield observer, tracker, llm, embedder, reranker
    finally:
        await tracker.close()
        await http.aclose()


def messages():
    return [
        Message(role="system", content="private source"),
        Message(role="user", content="private document"),
    ]


async def test_native_parse_retry_has_distinct_permits_and_observed_usage(monkeypatch):
    responses = iter([chat_response("invalid-json", usage={"prompt_tokens": 3}), chat_response()])
    monkeypatch.setattr(LLMClient._generate_response_with_retry.retry, "wait", wait_none())
    async with clients(lambda request: next(responses)) as (observer, tracker, llm, *_):
        assert await llm.generate_response(
            messages(), group_id="realm", prompt_name="entities"
        ) == {"ok": True}
        await tracker.wait_idle()
        assert len(observer.intents) == len(observer.outcomes) == 2
        first, second = [outcome for _, outcome in observer.outcomes]
        assert first.status == "failure" and first.provider_status == "succeeded"
        assert first.usage.input_tokens == 3 and first.usage.output_tokens is None
        assert first.intent.operation_id == second.intent.operation_id
        assert [intent.attempt_number for intent in observer.intents] == [1, 2]
        assert second.status == "success" and second.usage is None
        assert "private" not in str([asdict(intent) for intent in observer.intents])
        assert first.intent.prompt_name == "entities" and first.intent.group_id == "realm"


async def test_provider_rate_limit_is_separately_admitted_native_retry(monkeypatch):
    responses = iter(
        [
            httpx.Response(429, json={"error": {"message": "busy", "type": "rate_limit"}}),
            chat_response(),
        ]
    )
    monkeypatch.setattr(LLMClient._generate_response_with_retry.retry, "wait", wait_none())
    async with clients(lambda request: next(responses)) as (observer, _, llm, *_):
        await llm.generate_response(messages())
        assert len(observer.outcomes) == 2
        assert observer.outcomes[0][1].provider_status == "failed"


async def test_admission_failure_is_fail_closed_and_not_retried():
    calls = []
    observer = Observer()
    observer.deny = True
    async with clients(lambda request: calls.append(request), observer) as (_, _, llm, *_):
        with pytest.raises(AccountingAdmissionError):
            await llm.generate_response(messages())
        assert len(observer.intents) == 1
        assert not calls and not observer.outcomes


async def test_settlement_failure_does_not_trigger_provider_retry():
    calls = []
    observer = Observer()
    observer.fail_settle = True

    def handler(request):
        calls.append(request)
        return chat_response()

    async with clients(handler, observer) as (_, tracker, llm, *_):
        with pytest.raises(AccountingSettlementError) as raised:
            await llm.generate_response(messages())
        await tracker.wait_idle()
        assert len(calls) == len(observer.outcomes) == 1
        assert raised.value.permit.id == observer.intents[0].request_id


async def test_batch_embedding_unknown_usage_and_native_vector_slicing():
    async with clients(
        lambda request: httpx.Response(
            200,
            json={
                "object": "list",
                "model": "embedding",
                "data": [
                    {"object": "embedding", "index": index, "embedding": [0.1, 0.2, 0.3]}
                    for index in range(2)
                ],
            },
        )
    ) as (observer, _, _, embedder, _):
        assert await embedder.create_batch(["private one", "private two"]) == [
            [0.1, 0.2],
            [0.1, 0.2],
        ]
        assert len(observer.outcomes) == 1
        assert observer.intents[0].item_count == 2
        assert observer.intents[0].kind == "embedding"
        assert observer.outcomes[0][1].usage is None


async def test_reranker_correlates_out_of_order_passage_requests():
    started = asyncio.Event()
    release = asyncio.Event()
    order = []

    async def handler(request):
        import json

        content = json.loads(request.content)["messages"][1]["content"]
        if "passage-first" in content:
            started.set()
            await release.wait()
            order.append("first")
        else:
            await started.wait()
            order.append("second")
            release.set()
        return chat_response(rerank=True, usage={"prompt_tokens": len(order)})

    async with clients(handler) as (observer, tracker, _, _, reranker):
        assert len(await reranker.rank("private query", ["passage-first", "passage-second"])) == 2
        await tracker.wait_idle()
        assert order == ["second", "first"]
        assert len(observer.outcomes) == 2
        assert len({intent.request_id for intent in observer.intents}) == 2
        assert len({intent.operation_id for intent in observer.intents}) == 1
        assert all(
            intent.kind == "reranker" and intent.item_count == 1 for intent in observer.intents
        )
        assert [outcome.usage.input_tokens for _, outcome in observer.outcomes] == [2, 1]


@pytest.mark.parametrize("repeated_cancel", [False, True])
async def test_cancellation_stops_queued_admission_and_idle_waits_for_settlement(
    monkeypatch, repeated_cancel
):
    from graphiti_core import helpers

    monkeypatch.setattr(helpers, "SEMAPHORE_LIMIT", 1)
    started = asyncio.Event()
    observer = Observer()
    observer.release_settlement.clear()

    async def handler(request):
        started.set()
        await asyncio.Event().wait()

    async with clients(handler, observer) as (_, tracker, _, _, reranker):
        running = asyncio.create_task(reranker.rank("query", ["one", "two", "three"]))
        await started.wait()
        running.cancel()
        await observer.settling.wait()
        idle = asyncio.create_task(tracker.wait_idle())
        await asyncio.sleep(0)
        assert not idle.done()
        assert len(observer.intents) == 1
        if repeated_cancel:
            running.cancel()
            await asyncio.sleep(0)
            assert not running.done()
        observer.release_settlement.set()
        with pytest.raises(asyncio.CancelledError):
            await running
        await idle
        outcome = observer.outcomes[0][1]
        assert outcome.status == "indeterminate"
        assert outcome.provider_status == "unobserved" and outcome.usage is None


@pytest.mark.parametrize("fail_settle", [False, True])
async def test_runtime_shutdown_waits_before_closing_shared_http(fail_settle):
    started = asyncio.Event()
    closed = []
    observer = Observer()
    observer.fail_settle = fail_settle
    observer.release_settlement.clear()

    async def handler(request):
        started.set()
        await asyncio.Event().wait()

    async with clients(handler, observer) as (_, tracker, llm, *_):
        runtime = GraphitiRuntime({}, accountant=observer)
        runtime.request_tracker = tracker
        from types import SimpleNamespace

        async def close():
            assert len(observer.outcomes) == 1
            closed.append("http")

        runtime.clients = SimpleNamespace(http=SimpleNamespace(aclose=close))
        running = asyncio.create_task(llm.generate_response(messages()))
        await started.wait()
        closing = asyncio.create_task(runtime.close())
        await observer.settling.wait()
        assert not closed
        observer.release_settlement.set()
        if fail_settle:
            with pytest.raises(AccountingSettlementError):
                await closing
        else:
            await closing
        with pytest.raises(AccountingSettlementError if fail_settle else asyncio.CancelledError):
            await running
        assert closed == ["http"]
