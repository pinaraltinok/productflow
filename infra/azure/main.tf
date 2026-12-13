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

variable "developer_object_id" {
  description = "Original developer's Entra object ID. Required when planning as a CI identity."
  type        = string
  default     = null
}

locals {
  developer_object_id = coalesce(var.developer_object_id, data.azurerm_client_config.current.object_id)
}

resource "azurerm_cosmosdb_sql_role_assignment" "developer" {
  resource_group_name = azurerm_resource_group.app.name
  account_name        = azurerm_cosmosdb_account.db.name

  role_definition_id = "${azurerm_cosmosdb_account.db.id}/sqlRoleDefinitions/00000000-0000-0000-0000-000000000002"

  principal_id = local.developer_object_id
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

  auth_settings_v2 {
    auth_enabled           = true
    runtime_version        = "~1"
    require_authentication = true
    unauthenticated_action = "Return401"
    require_https          = true

    active_directory_v2 {
      client_id                  = "b050dfac-fa62-43f9-ba7e-8276c78bb87f"
      tenant_auth_endpoint       = "https://login.microsoftonline.com/652e4331-69ed-462d-b7ee-a2c935fc565b/v2.0"
      client_secret_setting_name = "MICROSOFT_PROVIDER_AUTHENTICATION_SECRET"
      allowed_applications       = ["32c87646-4e27-4b21-9ff2-e9f1c88dd4c4"]
    }

    login {
      token_store_enabled = false
    }
  }

  sticky_settings {
    app_setting_names = ["MICROSOFT_PROVIDER_AUTHENTICATION_SECRET"]
  }

  app_settings = {
    AzureWebJobsDashboard                    = "@Microsoft.KeyVault(SecretUri=https://productflow-kv-pinar.vault.azure.net/secrets/azure-storage-connection-string/)"
    MICROSOFT_PROVIDER_AUTHENTICATION_SECRET = "@Microsoft.KeyVault(SecretUri=https://productflow-kv-pinar.vault.azure.net/secrets/microsoft-provider-authentication-secret/)"
    WEBSITE_AUTH_AAD_ALLOWED_TENANTS         = data.azurerm_client_config.current.tenant_id
    AWS_DEFAULT_REGION                       = "eu-north-1"
    AWS_ACCESS_KEY_ID                        = "@Microsoft.KeyVault(SecretUri=https://productflow-kv-pinar.vault.azure.net/secrets/aws-access-key-id/)"
    AWS_SECRET_ACCESS_KEY                    = "@Microsoft.KeyVault(SecretUri=https://productflow-kv-pinar.vault.azure.net/secrets/aws-secret-access-key/)"
  }
  lifecycle {
    # Azure returns empty blocks for unused providers. Keep Entra (active_directory_v2) managed.
    ignore_changes = [
      # AzureRM omits this legacy setting on refresh. Verify it via Azure configreferences.
      app_settings["AzureWebJobsDashboard"],
      app_settings["WEBSITE_ENABLE_SYNC_UPDATE_SITE"],
      auth_settings_v2[0].apple_v2,
      auth_settings_v2[0].facebook_v2,
      auth_settings_v2[0].github_v2,
      auth_settings_v2[0].google_v2,
      auth_settings_v2[0].microsoft_v2,
      auth_settings_v2[0].twitter_v2,
    ]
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

variable "deployment_principal_id" {
  description = "Entra service principal object ID for the main GitHub deployment workflow."
  type        = string
  default     = "5f46d10a-3940-469e-81cd-2c09854bfe59"
}

resource "azurerm_role_assignment" "frontend_deploy" {
  scope                = "${azurerm_storage_account.frontend.id}/blobServices/default/containers/$web"
  role_definition_name = "Storage Blob Data Contributor"
  principal_id         = var.deployment_principal_id
  principal_type       = "ServicePrincipal"

  depends_on = [azurerm_storage_account_static_website.frontend]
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
  principal_id         = local.developer_object_id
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
