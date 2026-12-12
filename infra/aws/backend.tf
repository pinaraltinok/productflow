terraform {
  backend "azurerm" {
    resource_group_name  = "productflow-tfstate-rg"
    storage_account_name = "productflowtfstatepinar"
    container_name       = "tfstate"
    key                  = "aws.tfstate"
    use_azuread_auth     = true
  }
}