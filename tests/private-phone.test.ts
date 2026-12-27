import assert from "node:assert/strict";
import test from "node:test";
import { phoneOrigin } from "../scripts/private-phone";

test("phone URL uses the connected device's stable DNS name", () => {
  const Self = { DNSName: "dessert.lan-example.ts.net." };
  assert.equal(phoneOrigin({ BackendState: "Running", Self }), "https://dessert.lan-example.ts.net:8443");
  assert.throws(() => phoneOrigin({ BackendState: "Stopped", Self }));
  for (const DNSName of ["", "localhost", "example.com", "pc.lan.ts.net.evil.test", "user@pc.lan.ts.net"]) {
    assert.throws(() => phoneOrigin({ BackendState: "Running", Self: { DNSName } }));
  }
});
