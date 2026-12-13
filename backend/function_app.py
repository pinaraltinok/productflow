import base64
from functools import wraps

import azure.functions as func
import json
import uuid
from storage import upload_document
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


@app.route(route="tasks", methods=["GET", "POST"])
@require_user_scope
def manage_tasks(req: func.HttpRequest):
    if req.method == "GET":
        tasks = list(container.query_items(
            query="SELECT c.id, c.title, c.priority, c.status FROM c",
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

    task = {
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

    try:
        task = container.read_item(
            item=task_id,
            partition_key=task_id
        )
    except CosmosResourceNotFoundError:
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

    status = body.get("status")

    if status not in ["To Do", "In Progress", "Testing", "Done"]:
        return response({"error": "Invalid status"}, 400)

    container.patch_item(
        item=task_id,
        partition_key=task_id,
        patch_operations=[
            {"op": "set", "path": "/status", "value": status}
        ]
    )

    return response({
        "id": task["id"],
        "title": task["title"],
        "priority": task["priority"],
        "status": status
    })

@app.route(route="documents", methods=["POST"])
@require_user_scope
def upload_file(req: func.HttpRequest) -> func.HttpResponse:
    try:
        file = req.files.get("file")

        if not file or not file.filename:
            return func.HttpResponse(
                "File is required",
                status_code=400
            )

        key = upload_document(file.filename, file.read())

        return func.HttpResponse(
            json.dumps({"key": key}),
            status_code=201,
            mimetype="application/json"
        )

    except Exception:
        return func.HttpResponse(
            "Upload failed",
            status_code=500
        )
