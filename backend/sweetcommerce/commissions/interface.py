from fastapi import APIRouter, Request
from starlette.concurrency import run_in_threadpool

from ..enums.identity import Role
from ..http import read_object, require_session
from ..values import field_uuid
from ..problems import validation
from . import staff, statements, targets


def router(service, identity, origin):
    routes = APIRouter()
    person = "/admin/commissions/people/{person_id}"

    def growth(request: Request, role: Role):
        actor = require_session(request, identity, origin, role)
        query = request.query_params
        if len(query.multi_items()) != len(query):
            raise validation("Choose one value for each sales filter.")
        return service.sales_growth(actor, dict(query), admin=role == Role.ADMIN)

    @routes.get("/commissions/growth", operation_id="mySalesGrowth")
    def personal_growth(request: Request):
        return growth(request, Role.CUSTOMER)

    @routes.get("/admin/commissions/growth", operation_id="teamSalesGrowth")
    def team_growth(request: Request):
        return growth(request, Role.ADMIN)

    @routes.get("/commissions/membership", operation_id="mySalesMembership")
    def membership(request: Request):
        return service.membership(require_session(request, identity, origin, Role.CUSTOMER))

    @routes.get("/commissions/referral", operation_id="lookupSalesReferral")
    def referral(request: Request):
        actor = require_session(request, identity, origin, Role.CUSTOMER)
        return service.lookup(actor, request.query_params.get("code"))

    @routes.get("/commissions", operation_id="myCommissions")
    def mine(request: Request):
        actor = require_session(request, identity, origin, Role.CUSTOMER)
        return service.report(actor, request.query_params.get("month"), admin=False)

    @routes.get("/admin/commissions", operation_id="teamCommissions")
    def team(request: Request):
        actor = require_session(request, identity, origin, Role.ADMIN)
        return service.report(actor, request.query_params.get("month"), admin=True)

    async def change(request, action, fields, person_id=None, *, role=Role.ADMIN):
        actor = await run_in_threadpool(require_session, request, identity, origin, role, write=True)
        body = await read_object(request, fields, limit=4096)
        args = (field_uuid(person_id, "the salesperson"), body) if person_id is not None else (body,)
        return await run_in_threadpool(service.change, action, actor, *args)

    @routes.post("/commissions/join", operation_id="joinSalesTeam")
    async def join(request: Request):
        return await change(request, staff.join, ("token",), role=Role.CUSTOMER)

    @routes.post("/admin/commissions/people", operation_id="createSalesPerson")
    async def create_person(request: Request):
        return await change(request, staff.create_person, ("displayName", "code", "month", "rateBps"))

    @routes.post(person + "/invite", operation_id="refreshSalesInvite")
    async def invite(request: Request, person_id: str):
        return await change(request, staff.invite, ("version",), person_id)

    @routes.post(person + "/active", operation_id="toggleSalesPerson")
    async def active(request: Request, person_id: str):
        return await change(request, staff.set_active, ("active", "version"), person_id)

    @routes.post(person + "/targets", operation_id="setSalesTarget")
    async def target(request: Request, person_id: str):
        return await change(request, targets.save_target, ("month", "amountMinor", "version"), person_id)

    @routes.post(person + "/rates", operation_id="setCommissionRate")
    async def rates(request: Request, person_id: str):
        return await change(request, statements.save_rate, ("month", "rateBps", "version"), person_id)

    @routes.post(person + "/approve", operation_id="approveCommission")
    async def approve(request: Request, person_id: str):
        return await change(request, statements.approve, ("month", "reviewToken"), person_id)

    @routes.post(person + "/pay", operation_id="recordCommissionPayment")
    async def pay(request: Request, person_id: str):
        return await change(request, statements.pay, ("month", "paymentReference"), person_id)

    return routes
