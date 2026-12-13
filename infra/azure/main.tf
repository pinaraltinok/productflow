terraform {
  required_providers {
    azurerm = {
      source  = "hashicorp/azurerm"
      version = "~> 4.0"
    }
  }
}

provider "azurerm" {
  features {}
  subscription_id = "6ddd8050-c098-4a34-bdf3-f7d200ab63c3"
}

resource "azurerm_resource_group" "app" {
  name     = "productflow-app-rg"
  location = "Sweden Central"
}

resource "azurerm_cosmosdb_account" "db" {
  name                = "productflow-cosmos-pinar"
  location            = azurerm_resource_group.app.location
  resource_group_name = azurerm_resource_group.app.name
  offer_type          = "Standard"
  kind                = "GlobalDocumentDB"
  free_tier_enabled   = true

  consistency_policy {
    consistency_level = "Session"
  }

  geo_location {
    location          = azurerm_resource_group.app.location
    failover_priority = 0
  }
}

resource "azurerm_cosmosdb_sql_database" "db" {
  name                = "productflow"
  resource_group_name = azurerm_resource_group.app.name
  account_name        = azurerm_cosmosdb_account.db.name
  throughput          = 400
}

resource "azurerm_cosmosdb_sql_container" "tasks" {
  name                = "tasks"
  resource_group_name = azurerm_resource_group.app.name
  account_name        = azurerm_cosmosdb_account.db.name
  database_name       = azurerm_cosmosdb_sql_database.db.name
  partition_key_paths = ["/id"]
}
data "azurerm_client_config" "current" {}

resource "azurerm_cosmosdb_sql_role_assignment" "developer" {
  resource_group_name = azurerm_resource_group.app.name
  account_name        = azurerm_cosmosdb_account.db.name

  role_definition_id = "${azurerm_cosmosdb_account.db.id}/sqlRoleDefinitions/00000000-0000-0000-0000-000000000002"

  principal_id = data.azurerm_client_config.current.object_id
  scope        = azurerm_cosmosdb_account.db.id
}
resource "azurerm_storage_account" "functions" {
  name                            = "productflowfuncpinar"
  resource_group_name             = azurerm_resource_group.app.name
  location                        = azurerm_resource_group.app.location
  account_tier                    = "Standard"
  account_replication_type        = "LRS"
  allow_nested_items_to_be_public = false
}
resource "azurerm_service_plan" "functions" {
  name                = "productflow-functions-plan"
  resource_group_name = azurerm_resource_group.app.name
  location            = azurerm_resource_group.app.location
  os_type             = "Linux"
  sku_name            = "Y1"
}
resource "azurerm_linux_function_app" "backend" {
  name                        = "productflow-api-pinar"
  resource_group_name         = azurerm_resource_group.app.name
  location                    = azurerm_resource_group.app.location
  service_plan_id             = azurerm_service_plan.functions.id
  storage_key_vault_secret_id = "https://productflow-kv-pinar.vault.azure.net/secrets/azure-storage-connection-string/"

  https_only = true
  app_settings = {
    AWS_DEFAULT_REGION    = "eu-north-1"
    AWS_ACCESS_KEY_ID     = "@Microsoft.KeyVault(SecretUri=https://productflow-kv-pinar.vault.azure.net/secrets/aws-access-key-id/)"
    AWS_SECRET_ACCESS_KEY = "@Microsoft.KeyVault(SecretUri=https://productflow-kv-pinar.vault.azure.net/secrets/aws-secret-access-key/)"
  }
  lifecycle {
    ignore_changes = [app_settings]
  }

  identity {
    type = "SystemAssigned"
  }

  site_config {
    application_stack {
      python_version = "3.12"
    }

    cors {
      allowed_origins = [
        "http://localhost:5173",
        "https://productflowwebpinar.z1.web.core.windows.net"
      ]
    }
  }
}
resource "azurerm_cosmosdb_sql_role_assignment" "backend" {
  resource_group_name = azurerm_resource_group.app.name
  account_name        = azurerm_cosmosdb_account.db.name

  role_definition_id = "${azurerm_cosmosdb_account.db.id}/sqlRoleDefinitions/00000000-0000-0000-0000-000000000002"

  principal_id = azurerm_linux_function_app.backend.identity[0].principal_id
  scope        = azurerm_cosmosdb_account.db.id
}
resource "azurerm_storage_account" "frontend" {
  name                            = "productflowwebpinar"
  resource_group_name             = azurerm_resource_group.app.name
  location                        = azurerm_resource_group.app.location
  account_tier                    = "Standard"
  account_replication_type        = "LRS"
  allow_nested_items_to_be_public = false
}

resource "azurerm_storage_account_static_website" "frontend" {
  storage_account_id = azurerm_storage_account.frontend.id
  index_document     = "index.html"
  error_404_document = "index.html"
}

output "frontend_url" {
  value = azurerm_storage_account.frontend.primary_web_endpoint
}
resource "azurerm_key_vault" "secrets" {
  name                = "productflow-kv-pinar"
  location            = azurerm_resource_group.app.location
  resource_group_name = azurerm_resource_group.app.name
  tenant_id           = data.azurerm_client_config.current.tenant_id
  sku_name            = "standard"

  rbac_authorization_enabled = true
  soft_delete_retention_days = 7
}

resource "azurerm_role_assignment" "vault_admin" {
  scope                = azurerm_key_vault.secrets.id
  role_definition_name = "Key Vault Secrets Officer"
  principal_id         = data.azurerm_client_config.current.object_id
}

resource "azurerm_role_assignment" "vault_backend" {
  scope                = azurerm_key_vault.secrets.id
  role_definition_name = "Key Vault Secrets User"
  principal_id         = azurerm_linux_function_app.backend.identity[0].principal_id
}
resource "azurerm_role_assignment" "functions_storage" {
  scope                = azurerm_storage_account.functions.id
  role_definition_name = "Storage Blob Data Owner"
  principal_id         = azurerm_linux_function_app.backend.identity[0].principal_id
}