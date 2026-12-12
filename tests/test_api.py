import os
import requests

BASE_URL = os.getenv(
    "API_URL",
    "https://productflow-api-pinar.azurewebsites.net/api"
)


def test_list_tasks():
    response = requests.get(f"{BASE_URL}/tasks", timeout=30)
    assert response.status_code == 200
    assert isinstance(response.json(), list)


def test_task_lifecycle():
    response = requests.post(
        f"{BASE_URL}/tasks",
        json={"title": "Automated Test", "priority": "Medium"},
        timeout=30
    )
    assert response.status_code == 201
    task_id = response.json()["id"]

    try:
        response = requests.patch(
            f"{BASE_URL}/tasks/{task_id}",
            json={"status": "In Progress"},
            timeout=30
        )
        assert response.status_code == 200

        response = requests.get(f"{BASE_URL}/tasks", timeout=30)
        assert response.status_code == 200
        assert any(
            task["id"] == task_id
            and task["status"] == "In Progress"
            for task in response.json()
        )
    finally:
        response = requests.delete(
            f"{BASE_URL}/tasks/{task_id}", timeout=30
        )
        assert response.status_code in (200, 204)


def test_upload_document():
    response = requests.post(
        f"{BASE_URL}/documents",
        files={"file": ("automated-test.txt", b"ProductFlow test")},
        timeout=30
    )
    assert response.status_code == 201
    assert "key" in response.json()