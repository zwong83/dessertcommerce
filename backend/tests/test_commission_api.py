from conftest import API
from test_api_contract import COMMISSIONS, _assert_json_contract


def test_commission_ledger_permissions(db):
    with db.transaction() as conn:
        access = conn.execute("""
            SELECT has_table_privilege('sales_person','INSERT') AS create_person,
                has_table_privilege('commission_statement','DELETE') AS delete_statement,
                has_column_privilege('commission_statement','snapshot','UPDATE') AS rewrite,
                has_table_privilege('sweetcommerce_worker','sales_person','SELECT') AS worker
        """).fetchone()
        assert access == {"create_person": True, "delete_statement": False, "rewrite": False, "worker": False}


def test_commission_access_and_lifecycle(client, sign_in):
    team = API + "/admin/commissions"
    personal = API + "/commissions"
    people = team + "/people"
    assert client.get(team).status_code == 401
    _, merchant = sign_in("ADMIN")
    _, sales = sign_in()
    _, customer = sign_in()
    assert client.get(personal, headers=customer).status_code == 403
    assert client.get(team, headers=sales).status_code == 403
    assert client.get(team + "?month=2030-13", headers=merchant).status_code == 422
    payload = {"displayName": "Mei", "code": "MEI26", "rateBps": 500, "month": "2030-01"}
    assert client.post(people, headers=customer, json=payload).status_code == 403
    missing_csrf = {k: v for k, v in merchant.items() if k != "X-CSRF-Token"}
    assert client.post(people, headers=missing_csrf, json=payload).status_code == 403
    invite = client.post(people, headers=merchant, json=payload)
    assert invite.status_code == 200, invite.text
    _assert_json_contract(invite, "createSalesPerson", COMMISSIONS)
    person_id, token = invite.json()["id"], invite.json()["token"]
    join = personal + "/join"
    assert client.post(join, headers=sales, json={"token": token}).status_code == 200
    assert client.post(join, headers=customer, json={"token": token}).status_code >= 400
    assert client.get(personal, headers=customer, params={"personId": person_id}).status_code == 403
    public = client.get(personal + "/referral?code=MEI26", headers=customer)
    assert public.json() == {"displayName": "Mei", "code": "MEI26"}
    _assert_json_contract(public, "lookupSalesReferral", COMMISSIONS)
    _assert_json_contract(client.get(team, headers=merchant), "teamCommissions", COMMISSIONS)
    membership = client.get(personal + "/membership", headers=sales)
    _assert_json_contract(membership, "mySalesMembership", COMMISSIONS)
    assert membership.json()["active"]
    report = client.get(personal, headers=sales)
    assert report.status_code == 200, report.text
    _assert_json_contract(report, "myCommissions", COMMISSIONS)
    assert token not in report.text
    [person] = report.json()["people"]
    assert person["id"] == person_id
    assert person["statement"]["rateBps"] == 500
    assert len(person["trend"]) == 6
    path = people + "/" + person_id
    assert client.post(path + "/rates", headers=sales, json={}).status_code == 403
    assert client.post(path + "/active", headers=merchant,
                       json={"active": False, "version": person["version"]}).status_code == 200
    assert client.get(personal, headers=sales).status_code == 403
    assert not client.get(personal + "/membership", headers=sales).json()["active"]
    assert client.get(personal + "/referral?code=MEI26", headers=customer).status_code == 422
