import re
from http import HTTPStatus

from fastapi import APIRouter, Request
from starlette.concurrency import run_in_threadpool

from sweetcommerce.enums.identity import Role
from ..capacity.domain import uuid
from ..capacity.infrastructure import CapacityCommand
from . import domain
from ..http import read_object, require_session, validation


def router(service, identity, origin):
    routes = APIRouter()

    @routes.post("/events", status_code=HTTPStatus.CREATED)
    async def submit_event(request: Request):
        actor = await run_in_threadpool(require_session, request, identity, origin, Role.CUSTOMER, write=True)
        body = await read_object(request, domain.REQUEST_FIELDS + domain.OPTIONAL_REQUEST_FIELDS)
        return await run_in_threadpool(service.submit_event_request, actor, body, _context(request))

    @routes.get("/events")
    def list_events(request: Request):
        actor = require_session(request, identity, origin, Role.CUSTOMER)
        limit = request.query_params.get("limit", "25")
        if not re.fullmatch(r"[0-9]{1,3}", limit):
            raise validation("Use a page size from 1 to 100.")
        return service.list_own_events(actor, int(limit), request.query_params.get("cursor"))

    @routes.get("/events/{event_id}")
    def own_event(request: Request, event_id: str):
        return service.get_own_event(require_session(request, identity, origin, Role.CUSTOMER), event_id)

    @routes.get("/admin/events/{event_id}")
    def merchant_event(request: Request, event_id: str):
        return service.get_merchant_event(require_session(request, identity, origin, Role.ADMIN), event_id)

    async def mutate(request, event_id, method, fields, role):
        actor = await run_in_threadpool(require_session, request, identity, origin, role, write=True)
        expected = domain.revision(request.headers.get("if-match"))
        body = await read_object(request, fields)
        return await run_in_threadpool(method, actor, event_id, body, expected, _context(request))

    @routes.post("/admin/events/{event_id}/quotes")
    async def issue_quote(request: Request, event_id: str):
        return await mutate(request, event_id, service.issue_event_quote, domain.QUOTE_FIELDS + domain.QUOTE_BILLING_FIELDS, Role.ADMIN)

    @routes.post("/events/{event_id}/accept-quote")
    async def accept_quote(request: Request, event_id: str):
        return await mutate(request, event_id, service.accept_event_quote, domain.ACCEPT_FIELDS, Role.CUSTOMER)

    @routes.post("/events/{event_id}/cancel")
    async def cancel_event(request: Request, event_id: str):
        return await mutate(request, event_id, service.cancel_event_request, ("noTransferSent",), Role.CUSTOMER)

    @routes.post("/admin/events/{event_id}/actions")
    async def change_booking(request: Request, event_id: str):
        return await mutate(request, event_id, service.change_event_booking, domain.ACTION_FIELDS, Role.ADMIN)

    @routes.post("/admin/events/{event_id}/reschedule")
    async def reschedule_booking(request: Request, event_id: str):
        return await mutate(request, event_id, service.reschedule_event_booking, domain.RESCHEDULE_FIELDS, Role.ADMIN)

    return routes


def _context(request):
    return CapacityCommand(uuid(request.headers.get("idempotency-key")), request.state.request_id)
