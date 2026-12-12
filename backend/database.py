from azure.cosmos import CosmosClient
from azure.identity import DefaultAzureCredential

credential = DefaultAzureCredential()

client = CosmosClient(
    url="https://productflow-cosmos-pinar.documents.azure.com:443/",
    credential=credential
)

database = client.get_database_client("productflow")
container = database.get_container_client("tasks")