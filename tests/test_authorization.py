import base64
import json
import sys
import unittest
from unittest.mock import Mock, patch

import azure.functions as func

with patch.dict(sys.modules, {"database": Mock(), "storage": Mock()}):
    from backend import function_app as api


def identity(kind, value, provider="aad"):
    principal = {"auth_typ": provider, "claims": [{"typ": kind, "val": value}]}
    return base64.b64encode(json.dumps(principal).encode()).decode()


def request(method, principal):
    headers = {"X-MS-CLIENT-PRINCIPAL": principal} if principal else {}
    return func.HttpRequest(method, "https://localhost/api/tasks", headers=headers,
                            route_params={"id": "1"}, body=b"{}")


class AuthorizationTests(unittest.TestCase):
    def test_rejections_before_storage_access(self):
        routes = [
            (api.manage_tasks, "GET"), (api.manage_tasks, "POST"),
            (api.manage_task, "PATCH"), (api.manage_task, "DELETE"),
            (api.upload_file, "POST"),
        ]
        with patch.object(api, "container") as db, patch.object(api, "upload_document") as upload:
            for route, method in routes:
                for principal, expected in [
                    (None, 401), ("invalid!", 401), ("bnVsbA==", 401),
                    (identity("scp", "access_as_user", "github"), 401),
                    (identity("roles", "access_as_user"), 403),
                    (identity("scp", "access_as_user_extra"), 403),
                    (identity("scp", None), 403),
                ]:
                    with self.subTest(method=method, route=route, expected=expected):
                        self.assertEqual(route(request(method, principal)).status_code, expected)
            self.assertFalse(db.mock_calls)
            upload.assert_not_called()

    def test_delegated_scope(self):
        with patch.object(api, "container") as db:
            db.query_items.return_value = []
            for kind in ("scp", "http://schemas.microsoft.com/identity/claims/scope"):
                principal = identity(kind, "read access_as_user")
                result = api.manage_tasks(request("GET", principal))
                self.assertEqual(result.status_code, 200)
            self.assertEqual(db.query_items.call_count, 2)
