import boto3
import uuid

BUCKET_NAME = "productflow-documents-pinar"

s3 = boto3.client("s3", region_name="eu-north-1")

def upload_document(filename, content):
    key = f"documents/{uuid.uuid4()}-{filename}"

    s3.put_object(
        Bucket=BUCKET_NAME,
        Key=key,
        Body=content
    )

    return key