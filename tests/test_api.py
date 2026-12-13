import os
import pytest
import requests

BASE_URL = os.getenv(
    "API_URL",
    "https://productflow-api-pinar.azurewebsites.net/api"
)


@pytest.mark.parametrize("headers", [{}, {"Authorization": "Bearer invalid"}])
def test_rejects_unauthorized_requests(headers):
    response = requests.get(f"{BASE_URL}/tasks", headers=headers, timeout=30, allow_redirects=False)
    assert response.status_code == 401


@pytest.fixture
def api():
    token = os.getenv("PRODUCTFLOW_ACCESS_TOKEN")
    if not token:
        pytest.skip("Requires a short-lived delegated ProductFlow access token")
    with requests.Session() as session:
        session.headers["Authorization"] = f"Bearer {token}"
        yield session


def test_list_tasks(api):
    response = api.get(f"{BASE_URL}/tasks", timeout=30)
    assert response.status_code == 200
    assert isinstance(response.json(), list)


def test_task_lifecycle(api):
    response = api.post(
        f"{BASE_URL}/tasks",
        json={"title": "Automated Test", "priority": "Medium"},
        timeout=30
    )
    assert response.status_code == 201
    task_id = response.json()["id"]

    try:
        response = api.patch(
            f"{BASE_URL}/tasks/{task_id}",
            json={"status": "In Progress"},
            timeout=30
        )
        assert response.status_code == 200

        response = api.get(f"{BASE_URL}/tasks", timeout=30)
        assert response.status_code == 200
        assert any(
            task["id"] == task_id
            and task["status"] == "In Progress"
            for task in response.json()
        )
    finally:
        response = api.delete(
            f"{BASE_URL}/tasks/{task_id}", timeout=30
        )
        assert response.status_code in (200, 204)


def test_upload_document(api):
    response = api.post(
        f"{BASE_URL}/documents",
        files={"file": ("automated-test.txt", b"ProductFlow test")},
        timeout=30
    )
    assert response.status_code == 201
    assert "key" in response.json()
