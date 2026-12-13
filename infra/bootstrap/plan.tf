resource "azurerm_user_assigned_identity" "plan" {
  name                = "productflow-github-plan"
  resource_group_name = azurerm_resource_group.state.name
  location            = azurerm_resource_group.state.location
}

resource "azurerm_federated_identity_credential" "plan" {
  name      = "github-plan"
  parent_id = azurerm_user_assigned_identity.plan.id
  issuer    = "https://token.actions.githubusercontent.com"
  audience  = ["api://AzureADTokenExchange"]
  subject   = "repo:pinaraltinok@114340758/productflow@1493889721:environment:terraform-plan"
}

resource "azurerm_role_assignment" "plan_state" {
  scope                = "${azurerm_storage_account.state.id}/blobServices/default/containers/${azurerm_storage_container.state.name}"
  role_definition_name = "Storage Blob Data Reader"
  principal_id         = azurerm_user_assigned_identity.plan.principal_id
  principal_type       = "ServicePrincipal"
}

output "azure_plan_client_id" {
  value = azurerm_user_assigned_identity.plan.client_id
}
