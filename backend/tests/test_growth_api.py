from conftest import API
from test_api_contract import COMMISSIONS, _assert_json_contract


def test_sales_growth_scoped_targets_and_comparisons(client, sign_in):
    personal = API + "/commissions/growth"
    admin = API + "/admin/commissions"
    team = admin + "/growth"
    assert client.get(team).status_code == 401
    _, merchant = sign_in("ADMIN")
    _, sales = sign_in()
    _, customer = sign_in()
    assert client.get(team, headers=sales).status_code == 403
    assert client.get(personal, headers=customer).status_code == 403
    for code in ("OTHER26", "MEI26"):
        invited = client.post(admin + "/people", headers=merchant, json={
            "displayName": code, "code": code, "rateBps": 500, "month": "2029-01",
        }).json()
    assert client.post(API + "/commissions/join", headers=sales, json={"token": invited["token"]}).status_code == 200
    person = admin + "/people/" + invited["id"]
    target = person + "/targets"
    body = {"version": 2, "amountMinor": 120000, "month": "2029-11"}
    assert client.post(target, headers=sales, json=body).status_code == 403
    no_csrf = {k: v for k, v in merchant.items() if k != "X-CSRF-Token"}
    assert client.post(target, headers=no_csrf, json=body).status_code == 403
    result = client.post(target, headers=merchant, json=body)
    assert result.status_code == 200, result.text
    _assert_json_contract(result, "setSalesTarget", COMMISSIONS)
    assert client.post(target, headers=merchant, json=body).status_code == 409
    for path, headers, operation, size in [
        (personal, sales, "mySalesGrowth", 1), (team, merchant, "teamSalesGrowth", 2),
    ]:
        report = client.get(path + "?interval=month&comparison=adjacent", headers=headers)
        assert report.status_code == 200, report.text
        _assert_json_contract(report, operation, COMMISSIONS)
        assert len(report.json()["people"]) == size
        assert report.headers["cache-control"] == "no-store"
        assert report.json()["from"] == "2029-12-01"
        assert "paymentReference" not in report.text
        if size == 1:
            assert "OTHER26" not in report.text
            assert report.json()["people"][0]["totals"]["targetMinor"] == 120000
    assert client.get(personal + "?interval=day&interval=week", headers=sales).status_code == 422
    assert client.get(personal + "?personId=other", headers=sales).status_code == 422
    assert client.post(person + "/active", headers=merchant, json={"version": 3, "active": False}).status_code == 200
    assert client.get(personal, headers=sales).status_code == 403
