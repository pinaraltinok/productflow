import base64
from functools import wraps

import azure.functions as func
import json
import uuid
import hashlib
from urllib.parse import quote
from storage import upload_document, list_documents, get_document, document_name
from database import container
from azure.cosmos.exceptions import CosmosResourceNotFoundError

app = func.FunctionApp(http_auth_level=func.AuthLevel.ANONYMOUS)


def response(data, status=200):
    return func.HttpResponse(
        json.dumps(data),
        status_code=status,
        mimetype="application/json"
    )


def require_user_scope(handler):
    @wraps(handler)
    def authorized(req):
        # Only trust this header behind mandatory Azure App Service Authentication.
        try:
            encoded = req.headers.get("X-MS-CLIENT-PRINCIPAL", "")
            principal = json.loads(base64.b64decode(encoded, validate=True))
        except (ValueError, RecursionError):
            return response({"error": "Invalid identity"}, 401)

        if not isinstance(principal, dict) or principal.get("auth_typ") != "aad":
            return response({"error": "Entra sign-in required"}, 401)

        claims = principal.get("claims")
        scope_types = ("scp", "http://schemas.microsoft.com/identity/claims/scope")
        if not isinstance(claims, list) or not any(
            isinstance(claim, dict)
            and claim.get("typ") in scope_types
            and isinstance(claim.get("val"), str)
            and "access_as_user" in claim["val"].split()
            for claim in claims
        ):
            return response({"error": "Missing access_as_user scope"}, 403)
        return handler(req)

    return authorized


def read_record(record_id):
    try:
        if str(uuid.UUID(str(record_id))) != record_id:
            return None
        return container.read_item(item=record_id, partition_key=record_id)
    except (CosmosResourceNotFoundError, ValueError):
        return None


def valid_target(target, kinds):
    if target is None:
        return True
    record = read_record(target)
    return bool(record and record.get("kind", "task") in kinds)


def records(query):
    return list(container.query_items(query=query, enable_cross_partition_query=True))


@app.route(route="projects", methods=["GET", "POST"])
@require_user_scope
def projects(req: func.HttpRequest):
    if req.method == "GET":
        return response(records("SELECT c.id, c.name FROM c WHERE c.kind = 'project'"))
    try:
        body = req.get_json()
    except ValueError:
        return response({"error": "Invalid JSON"}, 400)
    name = body.get("name") if isinstance(body, dict) else None
    if not isinstance(name, str) or not 1 <= len(name.strip()) <= 100:
        return response({"error": "Provide a project name up to 100 characters."}, 400)
    project = {"id": str(uuid.uuid4()), "kind": "project", "name": name.strip()}
    container.create_item(body=project)
    return response(project, 201)


@app.route(route="tasks", methods=["GET", "POST"])
@require_user_scope
def manage_tasks(req: func.HttpRequest):
    if req.method == "GET":
        tasks = list(container.query_items(
            query="SELECT c.id, c.title, c.priority, c.status, c.projectId FROM c "
                  "WHERE NOT IS_DEFINED(c.kind) OR c.kind = 'task'",
            enable_cross_partition_query=True
        ))
        return response(tasks)

    try:
        body = req.get_json()
    except ValueError:
        return response({"error": "Invalid JSON"}, 400)

    if not isinstance(body, dict):
        return response({"error": "Invalid body"}, 400)

    title = body.get("title", "")
    priority = body.get("priority", "Medium")

    if not isinstance(title, str) or not title.strip():
        return response({"error": "Title is required"}, 400)

    if priority not in ["Low", "Medium", "High"]:
        return response({"error": "Invalid priority"}, 400)

    if not valid_target(body.get("projectId"), {"project"}):
        return response({"error": "Project not found"}, 404)

    task = {
        "kind": "task",
        "projectId": body.get("projectId"),
        "id": str(uuid.uuid4()),
        "title": title.strip(),
        "priority": priority,
        "status": "To Do"
    }

    container.create_item(body=task)

    return response(task, 201)


@app.route(route="tasks/{id}", methods=["PATCH", "DELETE"])
@require_user_scope
def manage_task(req: func.HttpRequest):
    task_id = req.route_params.get("id")

    task = read_record(task_id)
    if not task or task.get("kind", "task") != "task":
        return response({"error": "Task not found"}, 404)

    if req.method == "DELETE":
        container.delete_item(
            item=task_id,
            partition_key=task_id
        )
        return response({"message": "Task deleted"})

    try:
        body = req.get_json()
    except ValueError:
        return response({"error": "Invalid JSON"}, 400)

    if not isinstance(body, dict):
        return response({"error": "Invalid body"}, 400)

    updates = []
    if "status" in body:
        if body["status"] not in ["To Do", "In Progress", "Testing", "Done"]:
            return response({"error": "Invalid status"}, 400)
        updates.append({"op": "set", "path": "/status", "value": body["status"]})
    if "projectId" in body:
        if not valid_target(body["projectId"], {"project"}):
            return response({"error": "Project not found"}, 404)
        updates.append({"op": "set", "path": "/projectId", "value": body["projectId"]})
    if not updates:
        return response({"error": "Missing changes"}, 400)
    saved = container.patch_item(item=task_id, partition_key=task_id, patch_operations=updates)
    return response({k: saved.get(k) for k in ("id", "title", "priority", "status", "projectId")})


def save_link(key, target):
    container.upsert_item(body={
        "id": "link-" + hashlib.sha256(key.encode()).hexdigest(),
        "kind": "link", "key": key, "targetId": target
    })


@app.route(route="documents", methods=["GET", "POST", "PATCH"])
@require_user_scope
def upload_file(req: func.HttpRequest) -> func.HttpResponse:
    if req.method == "GET":
        try:
            links = {r["key"]: r["targetId"] for r in records(
                """SELECT c["key"], c.targetId FROM c WHERE c.kind = 'link'""")}
            docs = [dict(doc, targetId=links.get(doc["key"])) for doc in list_documents()]
            return response(sorted(docs, key=lambda doc: doc["uploadedAt"], reverse=True))
        except Exception:
            return response({"error": "Could not load documents."}, 502)

    if req.method == "PATCH":
        try:
            body = req.get_json()
        except ValueError:
            return response({"error": "Invalid JSON"}, 400)
        if not isinstance(body, dict) or "targetId" not in body or not document_name(body.get("key")):
            return response({"error": "Invalid document link"}, 400)
        if not valid_target(body["targetId"], {"project", "task"}):
            return response({"error": "Link target not found"}, 404)
        save_link(body["key"], body["targetId"])
        return response({"targetId": body["targetId"]})

    file = req.files.get("file")
    if not file or not file.filename:
        return response({"error": "File is required"}, 400)
    target = req.form.get("targetId") or None
    if not valid_target(target, {"project", "task"}):
        return response({"error": "Link target not found"}, 404)
    try:
        key = upload_document(file.filename, file.read())
    except ValueError:
        return response({"error": "Invalid filename"}, 400)
    except Exception:
        return response({"error": "Upload failed"}, 502)
    if target:
        try:
            save_link(key, target)
        except Exception:
            return response({"key": key, "linkFailed": True}, 201)
    return response({"key": key}, 201)


@app.route(route="documents/download", methods=["GET"])
@require_user_scope
def download(req: func.HttpRequest):
    key = req.params.get("key")
    name = document_name(key)
    if not name:
        return response({"error": "Invalid document"}, 400)
    try:
        content = get_document(key)
    except Exception:
        return response({"error": "Download unavailable"}, 502)
    return func.HttpResponse(content, mimetype="application/octet-stream", headers={
        "Content-Disposition": "attachment; filename*=UTF-8''" + quote(name, safe=""),
        "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff"
    })
