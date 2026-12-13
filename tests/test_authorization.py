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
            (api.projects, "GET"), (api.projects, "POST"),
            (api.upload_file, "GET"), (api.upload_file, "PATCH"),
            (api.download, "GET"),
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

class WorkspaceTests(unittest.TestCase):
    def setUp(self):
        from types import SimpleNamespace
        with patch("boto3.client"):
            from backend import storage
        self.storage = storage
        self.db = Mock()
        self.s3 = Mock()
        self.records = {}
        self.db.create_item.side_effect = self.save
        self.db.upsert_item.side_effect = self.save
        self.db.read_item.side_effect = lambda item, partition_key: self.records[item]
        self.db.query_items.side_effect = lambda query, **kw: [
            row for row in self.records.values() if row["kind"] == "link"
        ]
        self.principal = identity("scp", "access_as_user")
        self.req = SimpleNamespace(headers={"X-MS-CLIENT-PRINCIPAL": self.principal})
        mocks = [
            patch.object(api, "container", self.db),
            patch.object(storage, "s3", self.s3),
            patch.multiple(api, **{k: getattr(storage, k) for k in
                                   ("document_name", "list_documents", "get_document", "upload_document")})
        ]
        for p in mocks:
            p.start()
            self.addCleanup(p.stop)

    def save(self, body):
        self.records[body["id"]] = body

    def call(self, route, method, body=None, expected=200):
        self.req.method = method
        self.req.get_json = lambda: body
        result = route(self.req)
        self.assertEqual(result.status_code, expected)
        return json.loads(result.get_body())

    def test_document_lifecycle(self):
        from datetime import datetime, timezone
        from io import BytesIO
        project = self.call(api.projects, "POST", {"name": "Demo"}, 201)
        task = self.call(api.manage_tasks, "POST", {
            "title": "Test", "projectId": project["id"]
        }, 201)
        self.req.route_params = {"id": project["id"]}
        self.call(api.manage_task, "DELETE", expected=404)
        self.db.delete_item.assert_not_called()
        self.req.form = {"targetId": task["id"]}
        file = BytesIO(b"test")
        file.filename = "demo.txt"
        self.req.files = {"file": file}
        key = self.call(api.upload_file, "POST", expected=201)["key"]
        self.s3.put_object.assert_called_once_with(
            Bucket=self.storage.BUCKET_NAME, Key=key, Body=b"test")
        old = "documents/00000000-0000-0000-0000-000000000001-demo.txt"
        self.s3.get_paginator.return_value.paginate.return_value = [
            {"Contents": [{"Key": k, "LastModified": datetime.now(timezone.utc), "Size": 4}]}
            for k in (old, key)
        ]
        def links():
            return {d["key"]: d["targetId"] for d in self.call(api.upload_file, "GET")}
        self.assertEqual(links(), {old: None, key: task["id"]})
        for target in (project["id"], task["id"], None):
            self.call(api.upload_file, "PATCH", {"key": old, "targetId": target})
            self.assertEqual(links()[old], target)
        self.req.params = {"key": old}
        self.s3.get_object.return_value = {"Body": BytesIO(b"data")}
        self.assertEqual(api.download(self.req).get_body(), b"data")

    def test_invalid_inputs(self):
        self.call(api.projects, "POST", {"name": "  "}, 400)
        self.call(api.manage_tasks, "POST", {"title": "Test", "projectId": "bad"}, 404)
        self.req.params = {"key": "private/test.txt"}
        self.call(api.download, "GET", expected=400)
        self.call(api.upload_file, "PATCH", {"key": "documents/../bad", "targetId": None}, 400)
        self.s3.get_object.assert_not_called()
        self.db.upsert_item.assert_not_called()
