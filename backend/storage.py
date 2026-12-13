import boto3
import uuid
import re

BUCKET_NAME = "productflow-documents-pinar"

s3 = boto3.client("s3", region_name="eu-north-1")


def document_name(key):
    if not isinstance(key, str):
        return None
    match = re.fullmatch(r"documents/[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}-([^/\\\x00-\x1f]+)", key)
    return match.group(1) if match else None


def list_documents():
    pages = s3.get_paginator("list_objects_v2").paginate(Bucket=BUCKET_NAME, Prefix="documents/")
    for page in pages:
        for obj in page.get("Contents", []):
            name = document_name(obj["Key"])
            if name:
                yield {"key": obj["Key"], "name": name, "size": obj["Size"],
                       "uploadedAt": obj["LastModified"].isoformat()}


def get_document(key):
    if not document_name(key):
        raise ValueError("Invalid document")
    return s3.get_object(Bucket=BUCKET_NAME, Key=key)["Body"].read()

def upload_document(filename, content):
    key = f"documents/{uuid.uuid4()}-{filename}"
    if not document_name(key) or len(key.encode()) > 1024:
        raise ValueError("Invalid filename")

    s3.put_object(
        Bucket=BUCKET_NAME,
        Key=key,
        Body=content
    )

    return key
