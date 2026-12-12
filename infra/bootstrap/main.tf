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

resource "azurerm_resource_group" "state" {
  name     = "productflow-tfstate-rg"
  location = "Sweden Central"
}

resource "azurerm_storage_account" "state" {
  name                            = "productflowtfstatepinar"
  resource_group_name             = azurerm_resource_group.state.name
  location                        = azurerm_resource_group.state.location
  account_tier                    = "Standard"
  account_replication_type        = "LRS"
  allow_nested_items_to_be_public = false
}

resource "azurerm_storage_container" "state" {
  name                  = "tfstate"
  storage_account_id    = azurerm_storage_account.state.id
  container_access_type = "private"
}