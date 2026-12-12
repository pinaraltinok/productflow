import json
from urllib.parse import unquote_plus

def lambda_handler(event, context):
    files = []

    for record in event.get("Records", []):
        bucket = record["s3"]["bucket"]["name"]
        filename = unquote_plus(record["s3"]["object"]["key"])
        size = record["s3"]["object"]["size"]

        file_info = {
            "bucket": bucket,
            "filename": filename,
            "size": size
        }

        files.append(file_info)
        print(json.dumps(file_info))

    return {
        "statusCode": 200,
        "body": json.dumps({
            "message": "Files processed",
            "files": files
        })
    }