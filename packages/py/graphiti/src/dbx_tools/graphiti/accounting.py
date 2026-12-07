"""Process-local admission, settlement, and drainage of Graphiti model attempts."""

from __future__ import annotations

import asyncio
import inspect
import json
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import AsyncExitStack, asynccontextmanager
from contextvars import ContextVar
from dataclasses import dataclass, field
from functools import wraps
from typing import Literal, ParamSpec, Protocol, TypeVar
from uuid import uuid4

import httpx

RequestKind = Literal["llm", "embedding", "reranker"]
_ProviderStatus = Literal["succeeded", "failed", "unobserved"]
_RequestStatus = Literal["success", "failure", "cancelled", "indeterminate"]
_Parameters = ParamSpec("_Parameters")
_Result = TypeVar("_Result")


@dataclass(frozen=True)
class RequestIntent:
    """Policy metadata only: never prompt/document content, inputs, or credentials."""

    operation_id: str
    request_id: str
    kind: RequestKind
    attempt_number: int
    model: str
    route: str
    prompt_name: str | None = None
    group_id: str | None = None
    item_count: int | None = None
    max_output_tokens: int | None = None


class RequestPermit(Protocol):
    """Caller-owned reservation; retain its identity for ledger reconciliation."""

    @property
    def id(self) -> str:
        """Return the ledger reservation identity used during settlement."""
        ...


@dataclass(frozen=True)
class RequestUsage:
    """Observed provider counts; absent/partial values are unknown, not zero."""

    input_tokens: int | None = None
    output_tokens: int | None = None
    total_tokens: int | None = None
    cached_input_tokens: int | None = None


@dataclass(frozen=True)
class RequestOutcome:
    """Provider completion is separate from native parsing/application success."""

    intent: RequestIntent
    status: _RequestStatus
    provider_status: _ProviderStatus
    usage: RequestUsage | None
    error: BaseException | None = None


class RequestAccountant(Protocol):
    """A consumer's budget ledger; these callbacks never cross Node bindings."""

    async def admit(self, intent: RequestIntent) -> RequestPermit:
        """Reserve capacity before an individual provider request is sent."""
        ...

    async def settle(self, permit: RequestPermit, outcome: RequestOutcome) -> None:
        """Reconcile a reservation with the observed request outcome and usage."""
        ...


class AccountingAdmissionError(RuntimeError):
    """Admission failed before transport; not a retryable provider error."""


class AccountingSettlementError(RuntimeError):
    """An admitted request ran but settlement failed; never automatically repeat spend."""

    def __init__(self, permit: RequestPermit) -> None:
        self.permit = permit
        super().__init__(f"Model request settlement failed for permit {permit.id!r}")


@dataclass(eq=False)
class _Operation:
    kind: RequestKind
    prompt_name: str | None = None
    group_id: str | None = None
    id: str = field(default_factory=lambda: str(uuid4()))
    sequence: int = 0
    stopped: bool = False


@dataclass
class _Attempt:
    intent: RequestIntent
    permit: RequestPermit
    provider_status: _ProviderStatus = "unobserved"
    usage: RequestUsage | None = None
    started: bool = False
    error: BaseException | None = None


@dataclass(eq=False)
class _Phase:
    operation: _Operation
    attempts: list[_Attempt] = field(default_factory=list)
    transports: set[asyncio.Task] = field(default_factory=set)
    admission_error: Exception | None = None
    closed: bool = False


_OPERATION: ContextVar[_Operation | None] = ContextVar(
    "graphiti_accounting_operation", default=None
)
_PHASE: ContextVar[_Phase | None] = ContextVar("graphiti_accounting_phase", default=None)


async def _drain(task: asyncio.Future[_Result], operation: _Operation) -> bool:
    cancelled = False
    while not task.done():
        try:
            await asyncio.shield(task)
        except asyncio.CancelledError:
            operation.stopped = True
            cancelled = True
    return cancelled


async def _drain_native(result: Awaitable[_Result]) -> _Result:
    native = asyncio.ensure_future(result)
    try:
        return await asyncio.shield(native)
    except asyncio.CancelledError:
        phase = _PHASE.get()
        assert phase is not None
        phase.operation.stopped = True
        for task in list(phase.transports):
            task.cancel()
        await _drain(asyncio.gather(native, return_exceptions=True), phase.operation)
        raise


def _request_intent(operation: _Operation, request: httpx.Request) -> RequestIntent:
    body = json.loads(request.content)
    operation.sequence += 1
    inputs = body.get("input")
    count = None
    if operation.kind == "reranker":
        count = 1
    elif operation.kind == "embedding":
        count = (
            len(inputs)
            if isinstance(inputs, list) and (not inputs or not isinstance(inputs[0], int))
            else 1
        )
    return RequestIntent(
        operation_id=operation.id,
        request_id=str(uuid4()),
        kind=operation.kind,
        attempt_number=operation.sequence,
        model=body["model"],
        route=str(request.url.copy_with(username=None, password=None, query=None, fragment=None)),
        prompt_name=operation.prompt_name,
        group_id=operation.group_id,
        item_count=count,
        max_output_tokens=body.get("max_completion_tokens", body.get("max_tokens")),
    )


class RequestTracker:
    """Tracks admission through settlement and exposes local, awaitable quiescence."""

    def __init__(self, accountant: RequestAccountant) -> None:
        self.accountant = accountant
        self._phases: set[_Phase] = set()
        self._operations: set[_Operation] = set()
        self._owners: set[asyncio.Task] = set()
        self._idle = asyncio.Event()
        self._idle.set()
        self._closing = False

    async def wait_idle(self) -> None:
        """Wait until operations, transports, and settlement callbacks have drained."""
        await self._idle.wait()

    @property
    def closed(self) -> bool:
        """Whether shutdown has stopped new admissions permanently for this tracker."""
        return self._closing

    async def close(self) -> None:
        """Block future admissions, cancel active operations, and drain before HTTP closes."""
        self._closing = True
        for operation in self._operations:
            operation.stopped = True
        current = asyncio.current_task()
        owners = [task for task in self._owners if task is not current]
        for task in owners:
            task.cancel()
        results = await asyncio.gather(*owners, return_exceptions=True)
        await self.wait_idle()
        for result in results:
            if isinstance(result, AccountingSettlementError):
                raise result

    @asynccontextmanager
    async def operation(
        self, kind: RequestKind, *, prompt_name: str | None = None, group_id: str | None = None
    ) -> AsyncIterator[None]:
        """Correlate native model work and stop its admissions when the scope ends."""
        if self._closing:
            raise AccountingAdmissionError("Model request tracker is closing")
        operation = _Operation(kind=kind, prompt_name=prompt_name, group_id=group_id)
        token = _OPERATION.set(operation)
        self._operations.add(operation)
        owner = asyncio.current_task()
        assert owner is not None
        self._owners.add(owner)
        self._idle.clear()
        try:
            yield
        finally:
            operation.stopped = True
            _OPERATION.reset(token)
            self._operations.remove(operation)
            self._owners.discard(owner)
            self._update_idle()

    @asynccontextmanager
    async def phase(self) -> AsyncIterator[None]:
        """Track one native parsing phase and drain settlement before it exits."""
        operation = _OPERATION.get()
        if operation is None:
            raise RuntimeError("Accounted model phase requires an operation")
        phase = _Phase(operation)
        token = _PHASE.set(phase)
        self._phases.add(phase)
        failure = None
        try:
            yield
        except BaseException as error:
            failure = error
            raise
        finally:
            try:
                await self._close_phase(phase, failure)
            finally:
                _PHASE.reset(token)
                self._phases.remove(phase)
                self._update_idle()

    async def _close_phase(self, phase: _Phase, failure: BaseException | None) -> None:
        phase.closed = True
        if failure is not None:
            phase.operation.stopped = isinstance(failure, asyncio.CancelledError)
        cleanup = asyncio.create_task(self._finish(phase, failure))
        cancelled = await _drain(cleanup, phase.operation)
        cleanup.result()
        if phase.admission_error is not None:
            raise AccountingAdmissionError(
                "Model request admission failed"
            ) from phase.admission_error
        if cancelled:
            raise asyncio.CancelledError

    async def _finish(self, phase: _Phase, failure: BaseException | None) -> None:
        for task in list(phase.transports):
            task.cancel()
        if phase.transports:
            await asyncio.gather(*list(phase.transports), return_exceptions=True)
        outcomes = []
        for attempt in phase.attempts:
            error = attempt.error or failure
            status: _RequestStatus
            if isinstance(error, asyncio.CancelledError):
                status = (
                    "indeterminate"
                    if attempt.started and attempt.provider_status == "unobserved"
                    else "cancelled"
                )
            else:
                status = "failure" if error is not None else "success"
            outcome = RequestOutcome(
                intent=attempt.intent,
                status=status,
                provider_status=attempt.provider_status,
                usage=attempt.usage,
                error=error,
            )
            outcomes.append(outcome)
        results = await asyncio.gather(
            *(
                self.accountant.settle(attempt.permit, outcome)
                for attempt, outcome in zip(phase.attempts, outcomes, strict=True)
            ),
            return_exceptions=True,
        )
        for attempt, result in zip(phase.attempts, results, strict=True):
            if isinstance(result, BaseException):
                raise AccountingSettlementError(attempt.permit) from result

    def _update_idle(self) -> None:
        if not self._phases and not self._operations:
            self._idle.set()

    async def _admit(self, phase: _Phase, intent: RequestIntent) -> _Attempt:
        try:
            permit = await self.accountant.admit(intent)
        except asyncio.CancelledError:
            raise
        except Exception as error:
            phase.admission_error = error
            raise
        attempt = _Attempt(intent, permit)
        phase.attempts.append(attempt)
        return attempt

    async def send(
        self, send: Callable[[httpx.Request], Awaitable[httpx.Response]], request: httpx.Request
    ) -> httpx.Response:
        """Admit and observe one HTTP attempt within the active native phase."""
        phase = _PHASE.get()
        if phase is None:
            raise AccountingAdmissionError(
                "Model transport called outside an accounted Graphiti operation"
            )
        operation = phase.operation
        if self._closing or operation.stopped or phase.closed:
            raise AccountingAdmissionError("Model operation stopped; no further admission allowed")
        intent = _request_intent(operation, request)
        task = asyncio.current_task()
        assert task is not None
        phase.transports.add(task)
        attempt = None
        try:
            attempt = await self._admit(phase, intent)
            if operation.stopped or self._closing:
                raise asyncio.CancelledError
            attempt.started = True
            response = await send(request)
            attempt.provider_status = "succeeded" if response.is_success else "failed"
            try:
                await response.aread()
                attempt.usage = _response_usage(response)
            except BaseException:
                await response.aclose()
                raise
            return response
        except BaseException as error:
            if attempt is not None:
                attempt.error = error
            raise
        finally:
            phase.transports.remove(task)


class AccountingTransport(httpx.AsyncBaseTransport):
    """HTTPX's public transport extension, with semantic context from native clients."""

    def __init__(self, client: httpx.AsyncClient, tracker: RequestTracker) -> None:
        self.client = client
        self.tracker = tracker

    async def handle_async_request(self, request: httpx.Request) -> httpx.Response:
        """Dispatch the HTTPX request through the active accounting tracker."""
        return await self.tracker.send(self._send, request)

    async def _send(self, request: httpx.Request) -> httpx.Response:
        return await self.client.send(request, stream=True)

    async def aclose(self) -> None:
        """Close the inner HTTP client and its owned connection pool."""
        await self.client.aclose()


def _response_usage(response: httpx.Response) -> RequestUsage | None:
    try:
        payload = response.json()
    except (ValueError, UnicodeDecodeError):
        return None
    usage = payload.get("usage") if isinstance(payload, dict) else None
    if not isinstance(usage, dict):
        return None

    def tokens(*names: str) -> int | None:
        for name in names:
            count = usage.get(name)
            if isinstance(count, int) and not isinstance(count, bool) and count >= 0:
                return count
        return None

    details = usage.get("prompt_tokens_details") or usage.get("input_tokens_details")
    cached = details.get("cached_tokens") if isinstance(details, dict) else None
    return RequestUsage(
        input_tokens=tokens("prompt_tokens", "input_tokens"),
        output_tokens=tokens("completion_tokens", "output_tokens"),
        total_tokens=tokens("total_tokens"),
        cached_input_tokens=cached
        if isinstance(cached, int) and not isinstance(cached, bool) and cached >= 0
        else None,
    )


def accounted(
    kind: RequestKind,
    *,
    operation: bool = True,
    phase: bool = True,
    drain_native: bool = False,
) -> Callable[
    [Callable[_Parameters, Awaitable[_Result]]], Callable[_Parameters, Awaitable[_Result]]
]:
    """Preserve native method signatures and behavior, adding only accounting scopes."""

    def decorate(
        method: Callable[_Parameters, Awaitable[_Result]],
    ) -> Callable[_Parameters, Awaitable[_Result]]:
        signature = inspect.signature(method)

        @wraps(method)
        async def call(*args: _Parameters.args, **kwargs: _Parameters.kwargs) -> _Result:
            tracker = args[0].request_tracker
            if tracker is None:
                return await method(*args, **kwargs)
            async with AsyncExitStack() as stack:
                if operation:
                    arguments = signature.bind(*args, **kwargs).arguments
                    await stack.enter_async_context(
                        tracker.operation(
                            kind,
                            prompt_name=arguments.get("prompt_name"),
                            group_id=arguments.get("group_id"),
                        )
                    )
                if phase:
                    await stack.enter_async_context(tracker.phase())
                if drain_native:
                    return await _drain_native(method(*args, **kwargs))
                return await method(*args, **kwargs)

        return call

    return decorate
