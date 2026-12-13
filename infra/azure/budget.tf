variable "budget_email" {
  description = "Azure budget recipient. Set via TF_VAR_budget_email or an ignored local .auto.tfvars file."
  type        = string
  sensitive   = true
}

resource "azurerm_consumption_budget_subscription" "productflow" {
  name            = "productflow-monthly"
  subscription_id = "/subscriptions/${data.azurerm_client_config.current.subscription_id}"
  amount          = 5
  time_grain      = "Monthly"

  time_period {
    start_date = "2026-12-01T00:00:00Z"
  }

  dynamic "notification" {
    for_each = {
      actual_85    = { type = "Actual", threshold = 85 }
      actual_100   = { type = "Actual", threshold = 100 }
      forecast_100 = { type = "Forecasted", threshold = 100 }
    }
    content {
      enabled        = true
      operator       = "GreaterThanOrEqualTo"
      threshold      = notification.value.threshold
      threshold_type = notification.value.type
      contact_emails = [var.budget_email]
    }
  }
}
